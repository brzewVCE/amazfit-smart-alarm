# Store inspiration & competitive notes

**Purpose:** the closest published twin of this app in the official Zepp OS App Store,
what it does well, what is worth borrowing, and the line we do not cross.

Sourced from the public store mirror **Zepp Explorer** (`https://ze.mmk.pw`, code:
`code.mmk.pw/zepp/explorer`), not from the Zepp app. Re-pull with `scripts/fetch_inspo.sh`
(or `npm run inspo`).

Data caveats, learned the hard way:

- The mirror is community-run, needs an Amazfit account on the backend, and can lag ~1 day or
  be offline. It is not an official Zepp endpoint.
- Its `/info/{device}/{app}/latest` returns the **oldest** indexed release, not the newest.
  `fetch_inspo.sh` works around this by re-querying with the highest version from
  `knownVersions`.
- The store `appId` is **162366**; `1100448` (the number in the README heading) is the
  `builtinId`. Both identify the same app.
- Screenshots are the publisher's own store assets, kept here for reference only. Do not ship
  them, do not fork their look 1:1.

---

## 1. The twin: AlarmZone

| Field | Value |
| --- | --- |
| Name | **AlarmZone** |
| Publisher | `marcdoria` (publisher id 2440) |
| Store `appId` | **162366** (builtinId 1100448) |
| Category | Lifestyle |
| Latest version | 1.0.2, released **2026-04-18** (first seen 2026-02-28) |
| Price | free 14-day trial, then **$5.99 one-time unlock** |
| Package size | 219 KB, `minZeppVersion 3.0` |
| Accent colour | `rgb(121, 59, 35)` → rendered as orange `#F2570E`-ish |
| Device targets | 15 (Active 2, Bip 5/6, GTR 3, GTR 4 LE, GTS 4, T-Rex 2/3/Ultra 2, Cheetah/Pro, Balance 3, Active 3 Premium, Cheetah 2 Pro) |
| Store brief | "Wake up with missions that force you up." |

Their store description, verbatim:

> AlarmZone is the ultimate wake-up app that ensures you actually get out of bed. Unlike
> regular alarms, AlarmZone requires you to complete a mission before the alarm stops.
> MISSIONS: Math - Solve problems to wake your mind / Active - Stay moving for a set
> duration / Shake - Vigorously shake your watch. FEATURES: Customizable difficulty levels /
> Repeating alarms (Daily, Weekdays, Weekends, Custom) / Vibration alerts / Safety Timeout
> (1-hour Exit, Watch-off Detection, Emergency Swipe). Try free for 14 days, then unlock
> forever for $5.99.

Their 1.0.2 changelog matters to us: **"Improved 'Action Mission' to utilize Steps API"** —
they moved their movement mission onto the step sensor, i.e. they now overlap with our
Zombie Walk.

Screenshots (local copies, pulled 2026-10-06):

| | | |
| --- | --- | --- |
| ![edit](inspo/alarmzone/s1.png) | ![math](inspo/alarmzone/s2.png) | ![active](inspo/alarmzone/s3.png) |
| alarm editor | Math mission | Active mission |
| ![shake](inspo/alarmzone/s4.png) | ![list](inspo/alarmzone/s5.png) | ![icon](inspo/alarmzone/icon.png) |
| Shake mission | alarm list | store icon |

## 2. Design language worth stealing

Concrete, from the screenshots, mapped to our own code:

1. **One accent, used loudly.** Pure black canvas, grey pills, and a single orange for
   everything actionable (OK key, Buzz ON, + Add Alarm, mission title). Our theme is mint
   `COLOR.primary = 0x3ddc97` used more timidly. Their contrast reads instantly at 06:00
   with half-open eyes — that is the whole product.
2. **Uppercase mission headline** (`STAY ACTIVE!`, `SHAKE IT!`) as the first line of the ring
   screen, in the accent colour, above a plain-language instruction. Zero ambiguity while
   groggy.
3. **Giant progress number.** `2/30s` and `Remaining Shakes: 10` are the largest text on the
   screen. Our Zombie Walk shows a duration; a huge `12/30 steps` would read better.
4. **Green = success, orange = in progress** on the Active mission (`Activity detected! Keep
   moving!` in green). Cheap, very effective feedback loop.
5. **3-column numeric keypad with `C` and accent `OK`.** Standard, thumb-friendly, built from
   plain `BUTTON` widgets — exactly the stack we already use.
6. **`1/3` attempt counter top-left, target value top-right** on the mission screen. Tells the
   sleepy user how much is left without a second screen.
7. **Alarm list row = one grey card with `7:30 AM` big + `Active (60s) • Daily` small in the
   accent colour.** One line of metadata, dot-separated. Our list is more verbose.
8. **Full-width pill progress bar** under the mission header on the editor screen — visual
   confirmation of the configured mission before saving.
9. **Native `TIME_PICKER` with arrow steppers and an AM/PM pill** — same widget we use, so the
   editor looks "system", which lowers review friction.

## 3. Feature matrix

| Capability | AlarmZone | amazfit-smart-alarm (ours) |
| --- | --- | --- |
| Alarm CRUD, weekday repeat | yes | yes |
| Native time picker | yes | yes |
| **Wake window driven by health signal** | **no** | **yes — HR delta vs resting HR, 10/20/30 min** |
| Physical challenge to dismiss | yes — Active via Steps API, Shake | yes — Zombie Walk (10–200 steps, progressive) |
| Cognitive challenge to dismiss | yes — Math | no |
| Snooze | not stated | yes (9 min) |
| Anti-abandonment | Safety Timeout 1 h exit, watch-off detection, emergency swipe | onKey / onGesture guards + watchdog relaunch |
| Difficulty levels | yes | steps + window size only |
| Offline / no account | yes | yes |
| Diagnostics for the dev | unknown | QR flight-recorder export, timer self-healing |
| Price | $5.99 | free / MIT |
| Bip Max support | no | yes |

Net: **nobody in the store combines a health-signal wake window with a dismissal challenge.**
Their breadth (3 mission types, difficulty levels, paid unlock) beats our depth on the
challenge side; our HR window and Bip Max target beat theirs.

## 4. Borrow list, ranked

Effort assumes the existing `captcha/` strategy registry and `ui/skins/` theme system.

1. **Math mission as a second CAPTCHA strategy** — ~2 h. New `captcha/strategies/math.js`
   implementing the same interface as `zombie.js`, registered in `captcha/registry.js`, plus a
   picker row on `page/edit.page.js`. Gives users who cannot walk (shared bed, downstairs
   noise) a silent dismissal path. This is their strongest idea and the biggest gap in ours.
2. **Huge progress readout on the ring screen** — ~30 min. In `ui/skins/classic.js`, bump the
   challenge counter to the largest font and colour it `COLOR.primary` while in progress,
   `COLOR.danger` when time is running out.
3. **Uppercase headline per challenge** — ~15 min. One string per strategy
   (`WALK IT OFF!`, `SOLVE TO WAKE!`) rendered by the skin.
4. **Attempt/target counter in the corners** — ~30 min. `1/3` style: attempts used vs allowed,
   ties into the existing timeout logic.
5. **Compact list row** `07:30 · Smart 20m · Zombie 30` — ~45 min in `page/index.page.js`.
   One line per alarm, accent colour for the mode, grey for the rest.
6. **Difficulty presets** (Easy / Normal / Brutal mapping to steps + window + timeout) — ~1 h,
   mostly defaults in `alarm/model.js`. Marketing-friendly, trivial to implement.
7. **Watch-off detection as a safety valve** — unknown cost, needs `@zos/sensor/Wear` polling
   during the ring screen; their "Safety Timeout" naming is worth adopting regardless
   (frame anti-exit as *safety*, not as *trap*).

Skip for now: paid unlock / trial gating (MIT project), Shake mission (overlaps Active, more
sensor tuning for less gain).

## 5. Do not copy

- The name **AlarmZone**, their icon (gear + clock), their screenshots, their store text.
- Their `.zip` package. It is publicly downloadable from `store-cdn.zepp.com`; we do not
  unpack, read, or port it. Concepts and layout ideas are fair game, code and assets are not.
- Their exact wording ("Wake up with missions that force you up", "Safety Timeout" is
  generic enough to reuse as a *concept*, but write our own sentence).
- Colour: keep our mint identity. Copying the orange would make us look like the clone.

## 6. Positioning for our own store listing

Draft bullets, written to be explicitly non-overlapping:

- **Wakes you when you are actually surfacing** — heart-rate wake window, not a fixed minute.
- **Stays in bed? It keeps ringing** — you must walk the set number of steps to silence it.
- **Silent mode** — math challenge for when walking or shaking is not an option. *(after item 4.1)*
- **Works on Bip Max, Active 2 (square & round), Rome, Milan.**
- **Free and open source.** No trial, no unlock, no account.
- Known limitation to state up front, or support will eat us alive: native Sleep Mode / DND
  suppresses third-party alarms (see README §"Zepp OS Sleep Mode & DND Behavior").

## 7. Other store neighbours (checked 2026-10-06, same mirror)

| App | appId | What it actually is |
| --- | --- | --- |
| Smart Wakeup (thao.daohuu) | 163593 | plain alarm CRUD, "smart" only in the name; 14 devices incl. Active 2 |
| Hourly alarm (SashaCX75) | 124108 | repeating hourly alarm, Utilities, ships for Bip Max |
| Mr WakeUp (Rafa) | 131954 | sleep-disorder oriented, Band 7 only, 2024 |
| Notify for GClock (matteo) | 106245 | bridges phone Google Clock alarms |

Nothing in the store uses a heart-rate wake window. That is our moat; the challenge UX is the
part we are behind on.
