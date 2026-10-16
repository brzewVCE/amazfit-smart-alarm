# Smart Alarm UI Redesign — Feedback & Implementation Summary

**Date:** 2026-10-16  
**Status:** Ready for Context Compaction & Next Implementation Phase  
**Reference Visualizer:** `scripts/preview.html` (`file:///home/przemek/Github/amazfit-smart-alarm/scripts/preview.html`)

---

## 1. Project & Git Baseline

- **Current Git Commits:**
  - `848fe5a` — *feat(ui): complete waterfall steps 10-13 (ring, captcha, keypad, dev menu, edit switch fix)*
  - `8dd6ff6` — *docs(plan): mark steps 10-13 completed*
- **Test Suite:** 279/279 tests passing (`npm test`).
- **Simulator & Tooling:** Direct norflash syncing (`scripts/sync_to_emulator.py`) for Amazfit Active (390×450) and Amazfit Balance (480×480).

---

## 2. User Feedback & Agreed Design Decisions

### A. Language Standard (Strict)
- **100% English:** All UI copy, labels, button texts, hints, code symbols, comments, and diagnostic logs must be in English. No Polish in production screens or preview screens.

### B. Time Picker (`page/edit.page.js`) — Backspace Icon
- **Replace text `DEL`:** Replace literal text `DEL` on the 3×4 digit pad with a vector backspace keycap icon matching the user's reference image (pentagon tag pointing left with an inner `×` cutout).
- **Architecture:** Pre-render as 24×24px PNG asset in `assets/icons/backspace.png` or vector path, rendered on the lower-left button of the 3×4 numpad.

### C. Smart Wake & Snooze Menus
- **Eliminate redundant `+5 / -5` steppers:** Since all options are visible at once, redundant stepper buttons are removed.
- **Top Readout:** Large, prominent metric display (`40–48px` green `#3ddc97`, e.g. `20 min` / `10 min`).
- **2×3 Grid of Touch Chips:** Clean cards (`14px` border radius): `5 min`, `10 min`, `15 min`, `20 min`, `25 min`, `30 min` (capped at 30 min max, inspired by Sleep as Android).
- **Navigation:** Native toggle switch on top card, bottom `Done` button, swipe right (`GESTURE_RIGHT`) to cancel.

### D. CAPTCHA Hub & Multi-Challenge Chaining
- **Future-Proof Extensibility:** The architecture must allow multiple challenges enabled simultaneously in a sequential chain (e.g. `Zombie Walk` + `Lymphatic Hops`).
- **Dedicated Menu Structure:**
  - **Challenge Cards:** Each challenge is a distinct Zepp OS card (`#1C1C1E` surface, `18px` radius).
  - **Two Numeric Steppers per Challenge:**
    1. **Target count:** `[-5]` `[ 30 steps / hops ]` `[ +5 ]`
    2. **Timeout limit:** `[-30s]` `[ 3:00 min ]` `[ +30s ]`
  - **Stack Reordering:**
    - Each card displays its order rank (`#1`, `#2`) and a clean burger handle `☰` on the right.
    - **Zepp OS Runtime Constraint:** Zepp OS `@zos/ui` lacks HTML5 drag-and-drop. In `SCROLL_MODE_FREE`, dragging fingers vertically is intercepted by the system scroll layer.
    - **Watch UX Implementation:** Tapping the `☰` handle swaps/cycles the challenge position in the stack (`#1 ⇄ #2`).
  - **Dynamic Chain Summary:** Bottom summary card dynamically displays the execution chain, e.g.:  
    `Sequence: 1. Zombie Walk (30 steps) ➔ 2. Lymphatic Hops (20 hops)`

---

## 3. Plan for Implementation (Waterfall Steps)

1. **Step 14 (Smart Wake & Snooze Redesign):**
   - Replace radio lists with 2×3 chip grid (5–30 min, step 5 min).
   - English labels throughout.
2. **Step 15 (Keypad Backspace Icon):**
   - Add backspace icon asset and wire into 3×4 numpad.
3. **Step 16 (CAPTCHA Hub & Chaining Architecture):**
   - Build multi-challenge sequential chaining runner in `page/ring.page.js` and `captcha/registry.js`.
   - Implement dedicated reorderable CAPTCHA menu in `page/edit.page.js`.
   - Add `Lymphatic Hops` strategy skeleton.
4. **Step 5 (Zombie Walk Walking Animation):**
   - Integrate `widget.IMG_ANIM` walking silhouette frames into `captcha/strategies/zombie.js`.
