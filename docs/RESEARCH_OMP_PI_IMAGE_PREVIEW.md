# Research: Terminal Image & SVG Preview in pi / omp (@earendil-works/pi-coding-agent)

**Date:** 2026-10-22  
**Target Architecture:** `@earendil-works/pi-coding-agent` (v1.0.0), `@earendil-works/pi-tui` (v1.0.0), `omp` (v18.10.4)  
**Environment:** Linux x64, Node v22.22.3, Bun runtime  

---

## 1. Executive Summary

- **Built-in Support:** `pi` / `@earendil-works/pi-coding-agent` **already contains built-in terminal inline image rendering** powered by `@earendil-works/pi-tui`. It supports:
  - **Kitty Graphics Protocol** (`\x1b_G...`): Auto-detected on Kitty, Ghostty, WezTerm, Warp.
  - **iTerm2 Inline Images Protocol** (`\x1b]1337;File=...`): Auto-detected on iTerm2.
  - Formats supported natively: **PNG, JPEG, GIF, WebP, BMP**.
  - Non-PNG raster images are dynamically converted to PNG in-memory via `@silvia-odwyer/photon-node` (WebAssembly) before transmission over Kitty protocol.
- **SVG Status:** **SVG is NOT rendered as an image out of the box.**
  - `mime.js` sniffs binary headers for raster formats only; `.svg` files return `null` and are read as plain XML text.
  - Neither `pi-tui` nor terminal graphics protocols natively parse arbitrary vector SVG markup.
  - Rasterization (via ImageMagick `convert`, `@resvg/resvg-js`, or `sharp`) is required before sending SVG to the image renderer.
- **Sixel & Chafa Status:**
  - **Sixel** is **NOT supported natively** in `pi-tui`. Its DCS sequences (`\x1b P ... \x1b\`) are not recognized by `pi-tui`'s `isImageLine()` or `ansiCodeLength()`, causing line-width calculation errors and TUI redraw glitching if emitted raw into standard component trees.
  - **Chafa / ANSI Half-Block Art** (`▀` with 24-bit truecolor foreground/background) **is fully feasible and safe** within `pi-tui`. As proven by the built-in Doom extension (`doom-overlay/doom-component.ts`), 24-bit ANSI CSI color sequences (`\x1b[38;2;...m`) are properly parsed by `pi-tui` and respect cell widths without crashing the layout engine.
- **Clarification on `omp images`:**
  - `omp images` is **NOT** a terminal rendering feature.
  - It manages the **multimodal image publication / blob broker** subsystem (`provider-files`, `tailscale`, `cloudflared`, `litterbox`) used to host or upload images when sending requests to remote LLM APIs (OpenAI, Anthropic, Google) to avoid large base64 token bloat.
- **Existing Extensions:**
  - Community extensions exist: `@gregjohnso/pi-imgview` (`show_image` tool + `/imgcat`, `/imgshow` slash commands), `pi-image-preview` (RielJ; Kitty previews above editor with tmux support), and `@kyaulabs/pi-images` (Sixel/Kitty graphics).

---

## 2. Primary Source Codebase Inspection

Investigation conducted on the local bundle and dependencies at:
`/home/przemek/.local/share/pi-node/node-v22.22.3-linux-x64/lib/node_modules/@earendil-works/pi-coding-agent/`

### 2.1 The Rendering Pipeline (`@earendil-works/pi-tui`)

File: `node_modules/@earendil-works/pi-tui/dist/terminal-image.js`

1. **Capability Detection (`detectCapabilities`):**
   ```ts
   if (process.env.KITTY_WINDOW_ID || termProgram === "kitty") return { images: "kitty", trueColor: true, hyperlinks: true };
   if (termProgram === "ghostty" || term.includes("ghostty") || process.env.GHOSTTY_RESOURCES_DIR) return { images: "kitty", trueColor: true, hyperlinks: true };
   if (process.env.WEZTERM_PANE || termProgram === "wezterm") return { images: "kitty", trueColor: true, hyperlinks: true };
   if (termProgram === "warpterminal" || process.env.WARP_SESSION_ID || process.env.WARP_TERMINAL_SESSION_UUID) return { images: "kitty", trueColor: true, hyperlinks: true };
   if (process.env.ITERM_SESSION_ID || termProgram === "iterm.app") return { images: "iterm2", trueColor: true, hyperlinks: true };
   ```
   Can be explicitly configured in `~/.pi/agent/settings.json` or environment variables:
   - `PI_IMAGE_PROTOCOL=kitty|iterm2|none|auto`
   - `settings.json`: `"terminal": { "images": "kitty" | "iterm2" | "auto" | false, "showImages": true, "imageWidthCells": 60 }`

2. **Protocol Formatting:**
   - **Kitty Graphics Protocol:** Encoded in 4096-byte chunks using APC escape sequences:  
     `\x1b_Ga=T,f=100,q=2,c=<cols>,r=<rows>,i=<id>,m=1;<base64>\x1b\`
   - **iTerm2 Protocol:** Encoded using OSC 1337 escape sequences:  
     `\x1b]1337;File=inline=1;size=<bytes>;width=<cols>;height=auto:<base64>\x07`

3. **Line Layout & Terminal Width Safety:**
   File: `node_modules/@earendil-works/pi-tui/dist/tui-main-screen.js:468`
   ```js
   const isImage = isImageLine(line);
   if (!isImage && visibleWidth(line) > width) {
       // Throws error: "Rendered line exceeds terminal width"
   }
   ```
   `isImageLine(line)` checks for `KITTY_PREFIX` (`\x1b_G`) and `ITERM2_PREFIX` (`\x1b]1337;File=`). This explicitly protects Kitty and iTerm2 escape strings from character truncation or crashes.

### 2.2 Image Format Sniffing & Conversion

File: `dist/utils/mime.js`
```js
export function detectSupportedImageMimeType(buffer) {
    if (startsWith(buffer, [0xff, 0xd8, 0xff])) return "image/jpeg";
    if (startsWith(buffer, PNG_SIGNATURE)) return "image/png";
    if (startsWithAscii(buffer, 0, "GIF87a") || startsWithAscii(buffer, 0, "GIF89a")) return "image/gif";
    if (startsWithAscii(buffer, 0, "RIFF") && startsWithAscii(buffer, 8, "WEBP")) return "image/webp";
    if (startsWithAscii(buffer, 0, "BM") && isBmp(buffer)) return "image/bmp";
    return null;
}
```
*Note:* SVG is absent from this sniffer.

File: `dist/utils/image-convert.js`
- Uses `@silvia-odwyer/photon-node` (Rust WebAssembly) to convert non-PNG raster formats into standard PNG buffers (`image.get_bytes()`) before sending to Kitty graphics.
- Photon does not support vector SVG files.

### 2.3 Tool Execution Display Component

File: `dist/modes/interactive/components/tool-execution.js:297-316`
When any tool execution returns content blocks of type `"image"`:
```ts
const imageBlocks = this.result.content.filter((c) => c.type === "image");
const caps = getCapabilities();
for (let i = 0; i < imageBlocks.length; i++) {
    const img = imageBlocks[i];
    if (caps.images && this.showImages && img.data && img.mimeType) {
        const imageComponent = new Image(imageData, imageMimeType, {
            fallbackColor: (s) => theme.fg("toolOutput", s)
        }, { maxWidthCells: this.imageWidthCells });
        this.addChild(imageComponent);
    }
}
```
If `caps.images` is null or `showImages: false`, `render-utils.js:getTextOutput()` falls back to text:
`[Image: /path/to/image [image/png] 800x600]` (with OSC 8 clickable file hyperlink if supported).

---

## 3. Dissecting `omp images` vs Terminal Rendering

The command `omp images` in the compiled binary (`/home/przemek/.local/bin/omp`) is frequently confused with image viewing.

Running `omp images status --json`:
```json
{
  "action": "status",
  "enabled": false,
  "backends": ["provider-files", "tailscale", "cloudflared", "litterbox"],
  "providerFiles": {
    "indexPath": ".../blobs/provider-files-index-bc8d5dc2abb95d5.json",
    "entries": 0,
    "bytes": 0,
    "providers": { "openai": 0, "anthropic": 0, "google": 0 }
  },
  "savings": {
    "journalPath": ".../blobs/image-savings-bc8d5dc2abb95d5.jsonl",
    "inlineBytes": 0,
    "savedBytes": 0
  }
}
```
Inspection of binary strings in `/home/przemek/.local/bin/omp`:
- Points to `packages/coding-agent/src/blob-broker/provider-files-anthropic.ts` and `https://litterbox.catbox.moe/resources/internals/api.php`.
- **Conclusion:** `omp images` is an **upstream image hosting/broker service**. It offloads binary image payloads from LLM context prompts into external URLs or provider file stores to save prompt context and token budget. It has **no relation to terminal display**.

---

## 4. Existing Ecosystem Plugins

| Package / Repository | Author | Mechanism | Features |
|---|---|---|---|
| **`@gregjohnso/pi-imgview`** | Greg Johnson | Tool (`show_image`) + Commands (`/imgcat`, `/imgshow`, `/imgboth`) | Renders local/remote image URLs inline via `pi-tui` (iTerm2/Kitty), or opens in browser. |
| **`pi-image-preview`** | RielJ | Editor Widget (`aboveEditor`) | Detects image paths in the input prompt / clipboard (Ctrl+V) and renders inline thumbnails with tmux Unicode placeholder (`U=1`) support. |
| **`pi-image-view`** | AlchemistKLK | Editor Hook / Attachment Handler | Replaces long pasted image paths with clean `[Image #N]` tokens, sends compact 480px thumbnails to LLM, and renders previews. |
| **`@kyaulabs/pi-images`** | KYAU Labs | Low-level graphic extension | Adds SIXEL encoding support and Kitty chunk reassembly. |
| **`pi-antigravity`** | Rahul Arya (bundled) | Tool (`generate_image`) | Generates images via Gemini/Google OAuth and returns `{ type: "image", data, mimeType }`, triggering native inline TUI display. |

---

## 5. Architectural Blueprint: Authoring a Custom Image/SVG Extension

Because `pi` loads TypeScript extensions directly via `jiti` without a compile step, an extension can be added immediately into `~/.pi/agent/extensions/` or project-local `.pi/extensions/`.

There are two primary design patterns for image and SVG terminal preview:

### Pattern A: Native Kitty/iTerm2 Rasterizer for SVG & Images

This approach leverages the existing, highly-optimized `Image` component in `@earendil-works/pi-tui`.

1. **How it works:**
   - Registers a tool (e.g. `preview_image` or wrapping `read`) or slash command (`/preview <path>`).
   - If the file is SVG: rasterizes the SVG to a PNG buffer using an available headless renderer:
     - Embedded CLI: ImageMagick `/usr/bin/convert svg:- -resize 800x png:-` (already installed on system).
     - Headless library: `@resvg/resvg-js` or `sharp`.
   - Returns `{ content: [{ type: "image", data: base64Png, mimeType: "image/png" }] }`.
   - `pi-tui` automatically renders it via Kitty or iTerm2 protocol.

```typescript
// ~/.pi/agent/extensions/svg-preview.ts
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "@earendil-works/pi-ai";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const execFileAsync = promisify(execFile);

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "preview_image",
    label: "Preview Image / SVG",
    description: "Render an image or SVG file directly in the terminal interface.",
    parameters: Type.Object({
      path: Type.String({ description: "Relative or absolute path to the image or SVG file." }),
      maxWidth: Type.Optional(Type.Number({ description: "Max width in pixels (default: 800)" })),
    }),
    async execute(_callId, { path, maxWidth = 800 }, _signal, _onUpdate, ctx) {
      const fullPath = resolve(ctx.cwd, path);
      if (fullPath.endsWith(".svg")) {
        // Rasterize SVG -> PNG via ImageMagick
        const { stdout } = await execFileAsync("convert", [
          "-background", "none",
          "-resize", `${maxWidth}x`,
          fullPath,
          "png:-",
        ], { encoding: "buffer", maxBuffer: 10 * 1024 * 1024 });

        return {
          content: [
            { type: "text", text: `Rendered SVG preview for ${path}` },
            { type: "image", data: stdout.toString("base64"), mimeType: "image/png" },
          ],
          details: { path, format: "svg" },
        };
      }

      // Standard raster images
      const buffer = await readFile(fullPath);
      const ext = fullPath.split(".").pop()?.toLowerCase();
      const mime = ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg";

      return {
        content: [
          { type: "text", text: `Previewing ${path}` },
          { type: "image", data: buffer.toString("base64"), mimeType: mime },
        ],
        details: { path, format: ext },
      };
    },
  });
}
```

### Pattern B: Universal ANSI TrueColor Half-Block Renderer (Chafa / Doom Style)

For environments where Kitty and iTerm2 are unavailable (standard VS Code terminal, basic SSH sessions, Alacritty, or tmux without passthrough):

1. **How it works:**
   - Uses half-block characters (`▀`, Unicode `U+2580`) where the foreground color colors the upper half cell and the background color colors the lower half cell:
     `\x1b[38;2;R1;G1;B1m\x1b[48;2;R2;G2;B2m▀\x1b[0m`
   - Alternatively invokes `chafa --format=symbols --size=<cols>x<rows> <file>`.
   - Each cell character has a `visibleWidth` of exactly `1`.
   - Returns a `Text` component from `@earendil-works/pi-tui`.
   - Works across **any** truecolor-capable terminal emulator.

```typescript
// Half-block custom renderer concept (patterned after pi's doom-component.ts)
import { Component, Text } from "@earendil-works/pi-tui";

export function renderAnsiHalfBlocks(rgba: Uint8Array, width: number, height: number, cols: number): string[] {
  const rows = Math.floor(height / (width / cols) / 2);
  const lines: string[] = [];
  const scaleX = width / cols;
  const scaleY = height / (rows * 2);

  for (let r = 0; r < rows; r++) {
    let line = "";
    const y1 = Math.floor(r * 2 * scaleY);
    const y2 = Math.floor((r * 2 + 1) * scaleY);
    for (let c = 0; c < cols; c++) {
      const x = Math.floor(c * scaleX);
      const i1 = (y1 * width + x) * 4;
      const i2 = (y2 * width + x) * 4;
      line += `\x1b[38;2;${rgba[i1]};${rgba[i1+1]};${rgba[i1+2]}m\x1b[48;2;${rgba[i2]};${rgba[i2+1]};${rgba[i2+2]}m▀`;
    }
    line += "\x1b[0m";
    lines.push(line);
  }
  return lines;
}
```

---

## 6. Actionable Recommendations

1. **For Immediate Image Viewing (Existing Tools):**
   - Ensure a compatible terminal is used: **Kitty**, **Ghostty**, **WezTerm**, or **iTerm2**.
   - If using `tmux`, ensure `set -g allow-passthrough on` is enabled in `~/.tmux.conf`.
   - Verify `terminal.images` is not disabled in `~/.pi/agent/settings.json`.
   - For ad-hoc display, install `@gregjohnso/pi-imgview`:
     ```bash
     pi install npm:@gregjohnso/pi-imgview
     ```
2. **For SVG Previewing:**
   - Install an SVG rasterizing extension using Pattern A. Because ImageMagick `convert` is already installed on the host workstation (`/usr/bin/convert`), an extension can immediately convert `.svg` -> `.png` buffers and return them as `{ type: "image", data, mimeType: "image/png" }`.
3. **For Non-Kitty / Headless / SSH Terminals:**
   - Install `chafa` (`sudo apt install chafa`) and use an extension utilizing Pattern B to render universal ANSI half-blocks directly into the TUI transcript.
