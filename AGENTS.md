# Agent rules — amazfit-smart-alarm

These rules are mandatory for every agent working in this repository.

## Definition of Done

A change is NOT done until all of the following pass:

1. `npm test` — all unit checks pass.
2. `docs/MANUAL_TEST_CHECKLIST.md` — every applicable screen was exercised on
   the required devices, with screenshots saved under `artifacts/sim/<device>/`.

No screenshot = not verified. Do not claim "works on device" without evidence.

> Planned automation: `npm run verify:sim` (container → build → flash → smoke →
> screenshot). It does not exist yet; until it does, run the checklist manually.

## Simulator is Docker-only

- Use the `zeppos-sim` container from `../zeppos-simulator-mcp`.
- Never drive the host X11 display.
- If the container is not running, start it:
  ```bash
  cd ../zeppos-simulator-mcp
  docker compose up -d
  ```
- If the container cannot start, STOP and report the exact error. Do not mark
  the task done and do not fall back to unit tests as "proof".
- Known blocker: the current `zeppos-sim` image lacks `mtools`, so
  `scripts/sync_to_emulator.py` fails at `mmd`/`mcopy`. See
  `../zeppos-simulator-mcp/docs/DOCKER-IMAGE-FIXES.md`.

## Required commands

```bash
npm test
npm run build
python3 scripts/sync_to_emulator.py active   # after the mtools fix
cd ../zeppos-simulator-mcp && npm run smoke:container
DISPLAY=127.0.0.1:800 npx tsx scripts/shot.ts
```

## Manual checklist

Read and execute `docs/MANUAL_TEST_CHECKLIST.md`. Minimum devices:

- `active` (390×450, square) — always.
- `balance` (480×480, round) — always.
- `bip5` (320×380, square) — any layout or text change.

Bip Max has no simulator cache here; mark it unverified and say why.

## Evidence format

Final report MUST include:

- device(s) tested,
- screenshot paths (`artifacts/sim/...`),
- checklist items that failed or were skipped,
- exact command output for `npm test`.

## Scope guards

- UI copy is 100% English.
- Do not add system-alarm access; it does not exist on Zepp OS.
- Do not build around Workout Extension; it is unsupported on these targets.
- Do not change the time keypad visuals/behaviour.
- VNC work belongs to `../zeppos-simulator-mcp`, not this repo.
