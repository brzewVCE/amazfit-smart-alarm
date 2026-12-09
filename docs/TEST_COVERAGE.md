# Test coverage — 2026-11-11

Measured on commit `2bfa990` + uncommitted Zombie Walk animation.

## How to reproduce

```bash
rm -rf /tmp/asm-cov
NODE_V8_COVERAGE=/tmp/asm-cov npm test
npx --yes c8 report --temp-directory /tmp/asm-cov --reporter=text --reporter=text-summary
```

`test/run.mjs` imports the real `app.js`, `page/*.js`, `alarm/*.js`, `captcha/*.js`,
`ui/*.js` and `utils/*.js` against `@zos/*` mocks. Coverage is V8 statement
coverage, not visual coverage.

## Summary

| Metric | Result |
|---|---|
| Statements | 82.75% (5035/6084) |
| Branches | 60.55% (502/829) |
| Functions | 76.19% (192/252) |
| Lines | 82.75% (5035/6084) |

## Per module

| File | Stmts | Branch | Funcs | Lines |
|---|---|---|---|---|
| `app.js` | 84.21 | 54.54 | 50.00 | 84.21 |
| `alarm/constants.js` | 100 | 100 | 100 | 100 |
| `alarm/diagnostics.js` | 97.50 | 53.12 | 100 | 97.50 |
| `alarm/index.js` | 100 | 100 | 100 | 100 |
| `alarm/model.js` | 92.85 | 79.31 | 100 | 92.85 |
| `alarm/repository.js` | 100 | 87.50 | 100 | 100 |
| `alarm/scheduler.js` | 96.03 | 69.49 | 100 | 96.03 |
| `alarm/smart-wake.js` | 87.50 | 80.00 | 100 | 87.50 |
| `alarm/version.js` | 100 | 100 | 100 | 100 |
| `captcha/base.js` | 88.88 | 80.00 | 40.00 | 88.88 |
| `captcha/index.js` | 100 | 100 | 100 | 100 |
| `captcha/progressive-base.js` | 97.24 | 66.66 | 75.00 | 97.24 |
| `captcha/registry.js` | 94.73 | 66.66 | 100 | 94.73 |
| `captcha/strategies/jumping.js` | 30.76 | 28.00 | 46.15 | 30.76 |
| `captcha/strategies/none.js` | 50.00 | 100 | 16.66 | 50.00 |
| `captcha/strategies/zombie.js` | 39.24 | 35.13 | 55.55 | 39.24 |
| `page/diag.page.js` | 80.91 | 39.39 | 85.71 | 80.91 |
| `page/edit.page.js` | 88.41 | 71.34 | 78.33 | 88.41 |
| `page/index.page.js` | 93.78 | 53.84 | 56.25 | 93.78 |
| `page/ring.page.js` | 82.20 | 48.24 | 95.83 | 82.20 |
| `ui/formatters.js` | 100 | 90.90 | 100 | 100 |
| `ui/index.js` | 100 | 100 | 100 | 100 |
| `ui/layout.js` | 94.24 | 66.66 | 100 | 94.24 |
| `ui/theme.js` | 100 | 100 | 100 | 100 |
| `ui/tracker.js` | 95.45 | 83.33 | 75.00 | 95.45 |
| `ui/skins/base.js` | 89.18 | 100 | 33.33 | 89.18 |
| `ui/skins/classic.js` | 100 | 34.78 | 100 | 100 |
| `ui/skins/index.js` | 100 | 100 | 100 | 100 |
| `ui/skins/registry.js` | 94.28 | 66.66 | 100 | 94.28 |
| `utils/anti-exit.js` | 100 | 78.94 | 100 | 100 |

## Weak spots

1. `captcha/strategies/jumping.js` — 30.76% statements, 28% branches.
   `renderSettings()` and the sensor start path are largely untested.
2. `captcha/strategies/zombie.js` — 39.24% statements, 35.13% branches.
   Same: settings UI and sensor lifecycle.
3. `captcha/strategies/none.js` — 50% statements, 16.66% functions.
   `renderSettings()` is not covered.
4. `page/ring.page.js` — 82.2% statements, 48.24% branches.
   Fallback/error branches are thin.
5. `page/diag.page.js` — 80.91% statements, 39.39% branches.
   QR view and timer-recovery branches are thin.

## Interpretation

- Statement coverage is high because tests import real modules.
- Branch coverage (60.55%) is the real gap: error paths, fallbacks, and
  strategy-specific UI are under-tested.
- Unit tests mock `@zos/ui`, so they cannot prove layout, clipping, round-screen
  safe areas, or touch targets. Those require `docs/MANUAL_TEST_CHECKLIST.md`.
