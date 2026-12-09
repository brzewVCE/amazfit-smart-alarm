# Manual simulator test checklist

Mandatory for every UI change. Unit tests (`npm test`) are not enough: they mock
`@zos/ui` and cannot catch layout, clipping, touch-target or round-screen issues.

## 0. Preconditions

> Known blocker: the current `zeppos-sim` image lacks `mtools`, so
> `scripts/sync_to_emulator.py` fails at `mmd`/`mcopy`. Until the image is fixed
> (see `../zeppos-simulator-mcp/docs/DOCKER-IMAGE-FIXES.md`), use the MCP
> `app_install` path with the extracted `.zpk`, or apply the documented Dockerfile
> fix first.

1. Simulator container is running:
   ```bash
   cd ../zeppos-simulator-mcp
   docker compose up -d
   ```
2. Build the app:
   ```bash
   cd ../amazfit-smart-alarm
   npm run build
   ```
3. Flash the chosen device and restart QEMU:
   ```bash
   python3 scripts/sync_to_emulator.py active   # or balance / bip5
   ```
4. Smoke check:
   ```bash
   cd ../zeppos-simulator-mcp
   npm run smoke:container
   ```
5. Screenshot helper:
   ```bash
   DISPLAY=127.0.0.1:800 npx tsx scripts/shot.ts
   ```
6. Tap/key helper:
   ```bash
   DISPLAY=127.0.0.1:800 npx tsx scripts/input.ts tap 195 225
   DISPLAY=127.0.0.1:800 npx tsx scripts/input.ts key home
   ```

Save every screenshot as:

```
artifacts/sim/<device>/<NN>-<screen>.png
```

Example: `artifacts/sim/active/03-time-keypad.png`.

## 1. Devices

| Device | Resolution | Shape | Required |
|---|---|---|---|
| `active` | 390×450 | square | always |
| `balance` | 480×480 | round | always |
| `bip5` | 320×380 | square | layout/text changes |

Bip Max (432×514) has no simulator cache in this setup; verify on device or mark
as unverified.

## 1.5 Known pitfall — `designWidth` must equal the panel width

`px()` scales by `deviceWidth / designWidth` from `app.json`. A target whose
platforms are 390×450 but whose `designWidth` is 432 renders every screen 10%
smaller and left of centre, while the simulator (build with the matching
`designWidth`) looks correct. `rome` and `romew` are the Amazfit Active 2
Square targets and must stay at `designWidth: 390`; `test/run.mjs` §22 guards
this. Screenshots in `artifacts/sim/active/` were taken with 390.

## 2. Screens and expected results

### 01 — Home, empty

- `+ New alarm` row is the first item, fully inside the screen and tappable.
- Text: `No alarms yet.` below it.
- `Dev Menu & Logs (vX.Y.Z)` button visible, no missing-glyph box.
- No clipped text on round screen.

### 02 — Edit, new alarm

- Large time `HH:MM`.
- Rows: `Alarm enabled`, weekday row, `Wake Mode`, `Snooze`, `CAPTCHA`.
- `Save` at the bottom.
- No `Delete Alarm` for a new alarm.
- No `Set Time` / `New Alarm` header.
- No overflow; the last row is reachable without blind scrolling.

### 03 — Time keypad

- `HH : MM` display with active field highlighted.
- The `HH : MM` block is centred: equal left and right margins on 390×450
  hardware (this is what `designWidth` drift breaks — see §0.5).
- Quick presets `:00 :15 :30 :45`.
- 3×4 keypad: `1-9`, backspace icon, `0`, `OK`.
- No `Cancel` / `Confirm` / title.
- `OK` returns to settings with the chosen time.
- Swipe right cancels back to settings.

### 04 — CAPTCHA hub

- Cards: `Zombie Walk`, `Jumping` (or `Lymphatic Hops` when renamed).
- Each card: switch, order arrows, target stepper, timeout stepper.
- `Done` at the bottom.
- Disabling all challenges results in `CAPTCHA: None` on the settings screen.

### 05 — Smart Wake

- Large readout, e.g. `20 min`.
- 2×3 chips: `5 10 15 20 25 30 min`.
- No `+5 / -5` steppers.
- `Done` returns to settings.

### 06 — Snooze

- Large readout, e.g. `10 min`.
- 2×3 chips: `5 10 15 20 25 30 min`.
- Toggle off shows the explanatory text.
- `Done` returns to settings.

### 07 — Home, populated

- `+ New alarm` row stays above the cards; nothing overlaps a card.
- Dragging anywhere on a card — including over the `HH:MM` text and the days
  summary — scrolls the list and must NOT open the alarm.
- Tapping the card text or its background opens that alarm.
- Card shows `HH:MM`, days summary, switch.
- Toggling the switch changes the card state and persists after leaving/re-entering.
- (After Phase 1) header shows `Next alarm in Xh Ym` or `No active alarms`.

### 08 — Ring

- Full-screen time, wake message, `Snooze` and `Dismiss`.
- `home` and `back` keys do not exit; swipe right does not exit.
- Vibration starts (or the simulator reports the vibrator call).
- `Snooze` re-arms and exits; `Dismiss` with CAPTCHA starts the challenge.

### 09 — Zombie Walk

- Title `ZOMBIE WALK`, subtitle, walking animation (`IMG_ANIM`), counter `0 / N`.
- Progress bar starts empty and fills with steps.
- Timer counts down.
- `Snooze` button visible.
- Mock steps (`watch_set_steps` or `scripts/input.ts` equivalent) advance the counter.
- Completion shows `✓ AWAKE!` and exits.

### 10 — Jumping

- Same structure as Zombie Walk, with jumps counter and animation.
- Completion shows `✓ AWAKE!`.

### 12 — Widget

Add it first: Settings → Preferences → Widget → `+` → **Smart Alarm** → `✓`
(the ✓ is required, leaving the screen without it discards the choice), then
swipe left from the watchface.

- Header `NEXT ALARM` with a countdown (`21h 6m`, `48m`, `<1m`, `now`), never blank.
- `+ New alarm` row opens a fresh alarm editor.
- Up to 4 rows `HH:MM · days`; enabled rows are larger (70px, 24px text) and
  come first ordered by next fire time, then disabled rows compact (42px, 19px
  text) by clock time; overflow shows `+N more` and opens the list.
- Edit an alarm in the app (change its time and toggle it), return to the
  widget: the new time and enabled state appear immediately. The widget must
  never show the pre-edit time or restore it when its pill is tapped.
- Tapping a row opens that alarm; tapping its pill toggles it on the spot and the
  countdown follows immediately (`No active alarm` when everything is off).
- Tapping the countdown opens the alarm list.
- No scrolling — by design, widgets cannot scroll.
- A blank page with the date and a gear is the system placeholder: the widget
  crashed. The usual cause is importing a barrel (`../alarm`, `../ui`) that pulls
  `@zos/sensor` / `@zos/settings`; the widget may only import leaf modules.

### 11 — Dev Menu

- Version, timer status, `Test Vibrator`, `Clear Logs`, `Export QR`.
- No `< Back` button; back gesture/button works.
- QR view fits the screen.

## 3. Pass criteria

- No widget extends outside the screen or under the round bezel.
- No text is clipped; long labels use ellipsis or wrap.
- Every interactive element is at least 44×44 actual px.
- No screen starts scrolled to the bottom.
- No double-scaled geometry (full-width elements actually fill the width).
- All taps in this checklist produce a visible state change.

## 4. Evidence

Final report MUST list:

- device(s) tested,
- screenshot paths,
- any screen marked unverified and why.

No screenshot = not verified.
