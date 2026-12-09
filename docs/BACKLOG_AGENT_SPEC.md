# Backlog agenta — audyt i specyfikacja (2026-11-11, rev 4)

Baseline: commit `2bfa990`, 319/319 testów `npm test`, 35 plików niezacommitowanych
(animacja Zombie Walk + docs). Plan `.cursor/plans/zepp_os_ui_redesign_2dc4f5d4.plan.md`
nadal oznacza krok 5 jako `pending`, mimo że kod animacji jest w working tree.

Legenda: **DONE** = działa i jest w kodzie; **PARTIAL** = część ścieżek gotowa;
**MISSING** = brak kodu; **OUT** = poza tym repo.

## 0. Decyzje z rozmowy

- Widget: czas do następnego alarmu + lista włączonych alarmów. Tylko na urządzeniach
  ze wsparciem SecondaryWidget; Bip Max bez widgetu (akceptowane).
- Rutyna: **osobne menu od alarmów**, przełączane zakładkami `[ Alarms ] [ Routine ]`.
  W Routine: praca zdalna → rozciąganie + oczy.
- Limity: **blokada zapisu** nieosiągalnej konfiguracji (bez cichego clampowania).
- Tekst: wystarczy skalowanie rozdzielczościowe + ellipsis; bez in-app „Large text”.
- Klawiatura: obecna klawiatura czasu jest gotowa — **nie zmieniać wyglądu ani zachowania**.
- VNC: **nie dotyczy tego repo** — przeniesione do `../zeppos-simulator-mcp`
  (`docs/VNC-UPGRADE.md`).

## 1. Stan: zrobione / zostało

### 1.1 Zrobione

| Element | Dowód |
|---|---|
| Design w stylu Zepp OS (paleta, karty, nagłówki) | `docs/ZEPP_OS_AESTHETICS.md`, `ui/theme.js` |
| Ikona 248×248 dla wszystkich targetów | `assets/*/icon.png`, commit `2364bb2` |
| Suwak on/off na liście alarmów | `page/index.page.js:217-289` |
| Usunięte nazwy podmenu (Set Time / New Alarm) | `page/edit.page.js` |
| Pozycjonowanie round/square (helpery) | `ui/layout.js` |
| Animacja Zombie Walk (`IMG_ANIM`, 4 klatki) | `captcha/progressive-base.js:318-340`, `captcha/strategies/zombie.js:101-110`; **uncommitted** |
| Testy jednostkowe | 319/319 `npm test` |

### 1.2 Zostało

| Priorytet | Element | Status |
|---|---|---|
| P0 | Commit animacji (plan: krok 5 już `completed`) | uncommitted |
| P0 | Scroll reset na `page/index.page.js` | MISSING |
| P0 | Nagłówek next alarm + „No active alarms” | MISSING |
| P1 | Zakładki `Alarms / Routine` | MISSING |
| P1 | Wspólne edytory Typ A/B + blokada limitów | PARTIAL |
| P1 | Rutyna Remote work (oczy + rozciąganie) | MISSING |
| P2 | Widget (poza Bip Max) | MISSING |
| P2 | Wibracje (sceny + `Action[]` 3.6+) | MISSING |
| P2 | Treningi przez `Workout.getHistory()` | MISSING |
| P3 | Powiadomienia zamiast blokady (jeśli API pozwala) | MISSING |
| OUT | VNC | osobne repo |

### 1.3 Pokrycie testów (2026-11-11)

`npm test` + `NODE_V8_COVERAGE` + `c8 report`:

| Metryka | Wynik |
|---|---|
| Statements | 82.75% (5035/6084) |
| Branches | 60.55% (502/829) |
| Functions | 76.19% (192/252) |
| Lines | 82.75% (5035/6084) |

Najsłabsze obszary: `captcha/strategies/jumping.js` 30.76%, `zombie.js` 39.24%,
`none.js` 50%; `page/ring.page.js` 82.2%; `page/diag.page.js` 80.91%.
Reszta modułów ≥ 92% statements. Pełny raport: `docs/TEST_COVERAGE.md`.

### 1.4 Wymuszenie testów manualnych (roadmapa)

- `AGENTS.md` — Definition of Done: `npm test` + `docs/MANUAL_TEST_CHECKLIST.md`
  ze screenshotami.
- `docs/MANUAL_TEST_CHECKLIST.md` — ekrany, oczekiwane wyniki, macierz urządzeń.
- Planowany `npm run verify:sim` — kontener → build → flash → smoke → screenshot.
  **Jeszcze nie istnieje**; najpierw fix obrazu Docker (patrz §1.5).
- Brak screenshotu = brak weryfikacji; agent nie może zgłosić „działa” bez dowodu.

### 1.5 Docker: co trzeba zmienić

- Obraz `zeppos-sim` nie zawiera `mtools`; `scripts/sync_to_emulator.py` pada na
  `mmd`/`mcopy` (exit 127). Fix: dodać `mtools` do `deploy/Dockerfile` w
  `../zeppos-simulator-mcp`.
- Pierwszy `docker compose build` potrafi nie widzieć pakietów mimo sprawnego
  `apt-get update`; ponowny build po pullu `ubuntu:24.04` przechodzi.
- Kolejność manualna: `docker compose up -d` → `npm run build` →
  `python3 scripts/sync_to_emulator.py active` → `npm run smoke:container` →
  `npx tsx scripts/shot.ts`.
- Szczegóły: `../zeppos-simulator-mcp/docs/DOCKER-IMAGE-FIXES.md`.
- VNC: `../zeppos-simulator-mcp/docs/VNC-UPGRADE.md`.

## 2. Status listy (audyt)

| # | Element | Status | Dowód / uwagi |
|---|---|---|---|
| 1 | Wpisywanie wartości | PARTIAL | Klawiatura 3×4 tylko dla godziny/minuty: `page/edit.page.js:338-517`. Kroki/jumpy/timeout nadal `±` steppery: `page/edit.page.js:900-1050`. |
| 2 | Design na bazie Zepp OS | DONE | Paleta/karty/nagłówki: `docs/ZEPP_OS_AESTHETICS.md`, `ui/theme.js`, `page/index.page.js`. |
| 3 | Ikona w stylu Zepp OS | DONE | `assets/*/icon.png` — 248×248 RGBA, wszystkie targety; commit `2364bb2`. |
| 4 | Animacja czynności w CAPTCHA | DONE (uncommitted) | `IMG_ANIM` + 4 klatki: `captcha/progressive-base.js:318-340`, `captcha/strategies/zombie.js:101-110`, `assets/*/anim/walk_0..3.png`. |
| 5 | Skalowanie z tekstem | PARTIAL | Wszystkie `text_size` przez `px()` (skala rozdzielczości). Brak ellipsis/`getTextLayout`. Systemowego font scale nie ma w API. |
| 6 | Dopasowanie do wszystkich UI | PARTIAL | 7 targetów w `app.json`; weryfikacja tylko Active 390×450 + Balance 480×480. Emulator obsługuje też bip5 320×380 (`scripts/sync_to_emulator.py:15-33`). |
| 7 | Pozycjonowanie kwadrat/okrąg/rozdzielczości | PARTIAL | `ui/layout.js` ma helpery, ale mieszanie `px()` z wymiarami z `getDeviceInfo()` podwójnie skaluje geometrię (patrz §7.3). |
| 8 | Normalizacja okien zmiany numerów | PARTIAL | Typ A (chipy) dla Smart/Snooze, Typ B (klawiatura) dla czasu. CAPTCHA nadal trzecim wzorcem `±`. |
| 9 | Okna startujące na dole | PARTIAL | `scrollTo({y:0})` w edit/diag: `page/edit.page.js:147-155`, `page/diag.page.js:74-82`. `page/index.page.js` nie resetuje scrolla po powrocie z edycji. |
| 10 | Animacje CAPTCHA i nowy widok | PARTIAL | Animacja jest; hub łańcucha jest (`page/edit.page.js:729-1090`, `page/ring.page.js:360-470`). „Nowy widok” bez definicji. |
| 11 | Włączanie budzików suwakiem | DONE | `SLIDE_SWITCH` + pill/knob: `page/index.page.js:217-289`. |
| 12 | Lista budzików jak systemowa | PARTIAL | Karty czas/dni/switch, sort po godzinie: `page/index.page.js:129-292`. Brak nagłówka „next alarm”. |
| 13 | Info u góry: ile do następnego / brak aktywnych | MISSING | Brak nagłówka. Empty state tylko gdy `alarms.length === 0` (`page/index.page.js:92-127`). |
| 14 | Usunięcie nazwy podmenu | DONE | Brak „Set Time”/„New Alarm”; zostają tylko etykiety parametrów. |
| 15 | Definiowanie wibracji | MISSING | Tylko sceny `VIBRATOR_SCENE_TIMER/CALL`: `page/ring.page.js:267-310`. |
| 16 | Definiowanie rutyny porannej | MISSING | Brak pól modelu i UI. |
| 17 | Nowe rutyny (Lymphatic jumps itd.) | PARTIAL | `jumping` istnieje jako CAPTCHA (`captcha/strategies/jumping.js`), nie jako rutyna. |
| 18 | Widget | MISSING | `app.json` nie ma modułu `secondary-widget`. |
| 19 | Rutyna codzienna (ruch + dzienny budzik) | MISSING | Brak kodu. |
| 20 | Limity / walidacja konfiguracji | MISSING | `saveAndExit()` bez walidacji (`page/edit.page.js:643-661`). |
| 21 | Addon do treningów zaliczający treningi | MISSING | Brak kodu i źródła danych. |
| 22 | Zablokowany ekran z progressem → powiadomienie | MISSING / niejasne | `ring.page.js` jest pełnoekranowy; brak `@zos/notification`. |
| 23 | Nowsze VNC (Rust, camofox) | OUT | Przeniesione do `../zeppos-simulator-mcp/docs/VNC-UPGRADE.md`. |
| 24 | Przypomnienia: wzrok, biurko, trening | SUPERSEDED | Rutyna 20/20/20 jest osobną apką `../zepp-eye-break`; nie implementować jako zakładki Routine. |

## 3. Platforma — co realnie wolno (zweryfikowane w docs)

| Mechanizm | API_LEVEL | Ograniczenia | Wniosek |
|---|---|---|---|
| `@zos/notification` | 3.0 | permission `device:os.notification`; `actions` wymagane; akcja otwiera page albo app service; `vibrate` 0–5 | Rutyna 20/20/20 jest wykonalna. |
| App Service | 3.0 | brak UI i timerów; single execution 600 ms; może `@zos/alarm.set` | Używać jako „sender” powiadomień i ogniwo łańcucha. |
| SecondaryWidget | 2.0 | brak scrolla, gestów i klawiszy; tylko click; max 5 widgetów | Widget tylko info + tap do apki. |
| Workout Extension | 3.6 | osobny appId; tylko T-Rex 3 / Cheetah / T-Rex Ultra / Falcon | **Nie działa na Bip Max / Active / Rome / Milan.** |
| `Workout` sensor | 3.0 | permission `data:user.hd.workout`; `getHistory()` (startTime, duration) | Fallback: wykryj trening dnia bez wtyczki. |
| `Vibrator` | 2.0 / 3.6 | sceny od 2.0; własne sekwencje (`Action[]`) od 3.6 | Na targetach 3.6+ można definiować wzór. |
| `getTextLayout` | 2.0 | mierzy szerokość/wysokość tekstu | Podstawa ellipsis i dynamicznych wysokości. |
| `getSystemInfo` | 2.1 | tylko `osVersion`, `firmwareVersion`, `minAPI` | **Brak systemowego font scale.** |

### 3.1 Dopasowanie targetów

| Target | Urządzenie | API | SecondaryWidget |
|---|---|---|---|
| `bip_max` | Bip Max 432×514 | 4.4 | **NO** |
| `active` | Active 390×450 | 3.6 | YES |
| `rome` / `romew` | Active 2 Square 390×450 | 4.2 | YES |
| `milan` / `milanw` | Active 2 Round 466×466 | 4.2 | YES |
| `balance` | Balance 480×480 | 3.7 | YES |

Wniosek: widget działa na 6/7 targetów, **nie na Bip Max**. `app.json` ma
`runtime.apiVersion.minVersion: "2.0"`, mimo że kod używa API 3.0+ (`@zos/alarm`) —
do podniesienia do `3.6` (wibracje `Action[]`, `Workout`).

## 4. Nawigacja: zakładki Alarm / Routine

Decyzja: **dwa równorzędne menu na jednym ekranie** (`page/index.page.js`),
przełączane segmentem u góry:

```
[ Alarms ] [ Routine ]
```

- `Alarms`: nagłówek next alarm, lista budzików, FAB `+`.
- `Routine`: karty rutyn, FAB `Edit` (albo brak FAB — karty są klikalne).
- Stan zakładki w `page` state; domyślnie `Alarms`.
- Bez gestów przełączania (scroll i swipe w prawo są zajęte); tylko tap.
- Wysokość segmentu 44 px, szerokość z `getCenteredBounds`, na okrągłych
  ekranach zwężona do bezpiecznej cięciwy.

### 4.1 Zawartość zakładki Routine

1. **Remote work** — toggle `Remote today`, godziny pracy, `Eyes 20/20/20`,
   `Stretch 60 min`.
2. **Morning routine** — opcjonalna: woda, rozciąganie, Lymphatic jumps;
   lista kroków z enable/duration/target.
3. **Training** — status „Workout detected today” z `Workout.getHistory()`.

Kolejność: Remote work pierwsze, Morning routine drugie (faza późniejsza).

## 5. Rutyna zdalna — spec

> **SUPERSEDED (2026-11-30).** The remote-work / 20-20-20 routine is implemented
> as a separate internal app: `../zepp-eye-break` (alarm-style full-screen page,
> no notifications, fixed grid, native completion alarm). Do not implement this
> section as a Routine tab in Smart Alarm. Keep it as historical context only.

### 5.1 Model

Nowy moduł `routine/` (całkowicie poza `alarm/`), storage key `routine_settings`:

```js
{
  enabled: true,
  workDays: 0b0011111,        // Mon-Fri bitmask
  startHour: 9, startMinute: 0,
  endHour: 17, endMinute: 0,
  remoteToday: false,         // jednodniowy override
  remoteTodayDate: '2026-11-11',
  eyeIntervalMin: 20,
  eyeRestSec: 20,
  stretchIntervalMin: 60,
  stretchDurationSec: 60,
  stretchPreset: 'stretch',   // stretch | squats | jumping_jacks
  morningRoutine: {
    enabled: false,
    steps: [
      { type: 'water', durationSec: 30, enabled: true },
      { type: 'stretch', durationSec: 60, enabled: true },
      { type: 'jumping', target: 30, enabled: false }
    ]
  }
}
```

### 5.2 Scheduler (niezależny od alarmów)

Łańcuch jednorazowych `@zos/alarm` (bateria) zamiast ciągłego App Service:

1. O `startTime` alarm otwiera `app-service/routine_tick`.
2. `routine_tick` wysyła `notify()` i planuje kolejny alarm za
   `min(eyeIntervalMin, stretchIntervalMin)`.
3. Po `endTime` łańcuch się kończy; następny start planowany na kolejny dzień roboczy.
4. `reconcileRoutine()` przy otwarciu apki odtwarza brakujące ogniwo
   (analogicznie do `scheduler.reconcileTimers()`).

Fallback: ciągły App Service z `Time.onPerMinute`, jeśli łańcuch alarmów okaże się
zawodny. Wymaga `device:os.bg_service` i zgody użytkownika.

### 5.3 Powiadomienia

- Eye rest: title „Eye rest”, content „Look 20 ft away for 20 s”,
  actions: `[{ text: 'Start 20s', file: 'page/eye-rest.page' }, { text: 'Skip', file: 'app-service/routine_skip' }]`,
  `vibrate: 4` (gentle).
- Stretch: title „Stretch”, content „60 s stretching”, actions: `Start` / `Skip`,
  `vibrate: 5`.
- Gdy oba interwały wypadają w tej samej minucie: stretch ma priorytet,
  eye rest przesuwa się o 1 min.
- Powiadomienie zignorowane = brak blokady; następny tick leci zgodnie z planem.

### 5.4 Ekrany

- `page/eye-rest.page`: duże „20”, tekst „Look 20 ft away”, animacja/oko + pasek
  postępu; „Done” aktywne po 20 s; auto-close po 25 s; gest wstecz dozwolony
  (to nie alarm).
- `page/stretch.page`: timer 60 s + preset (stretch / squats / jumping jacks);
  „Done” po timerze; opcjonalnie licznik powtórzeń z `Step`.
- `page/routine.page` (jeśli osobna strona) lub sekcja w `page/index.page.js`:
  ustawienia Remote work + Morning routine.

### 5.5 Treningi — bez Workout Extension

Workout Extension nie wspiera targetów (patrz §3). Zamiast wtyczki:

- `training/index.js`: `hasWorkoutToday(minDurationMin)` czyta `Workout.getHistory()`
  i sprawdza `startTime` w dzisiejszym dniu oraz `duration >= min`.
- Jeśli trening zaliczony: dzienny reminder ruchu oznaczony jako done; opcjonalnie
  może zastąpić CAPTCHA przy alarmie (decyzja: tylko dzienny reminder).
- Permission: `data:user.hd.workout`.
- Liftosaur: dane są po stronie telefonu; mini-program na zegarku ich nie odczyta.
  Integracja z Liftosaur wymagałaby osobnej apki/companion — poza zakresem.

## 6. Limity — spec

Cel: żadna konfiguracja nie może być nieosiągalna w założonym czasie.

### 6.1 Stałe

```js
// alarm/constants.js
export const CHALLENGE_FEASIBILITY = {
  zombie:  { ratePerSec: 2.0, graceSec: 10 }, // 120 kroków/min
  jumping: { ratePerSec: 1.0, graceSec: 10 }, // 60 podskoków/min
}
```

### 6.2 Wzór

```js
maxTarget(type, timeoutSec) =
  Math.floor(Math.max(0, timeoutSec - graceSec) * ratePerSec)
```

Przykłady: 30 s → max 40 kroków (zombie), max 20 podskoków; 100 kroków w 30 s
jest nieosiągalne.

### 6.3 Walidacja — blokada

- Edytor: pokazuje hint „Max 40 steps in 30 s”, ale **nie clampuje** wartości.
- `saveAndExit()`: jeśli którykolwiek aktywny challenge jest nieosiągalny,
  **blokuje zapis**, zostaje na stronie i pokazuje inline error.
- `normalizeAlarm()`: stare rekordy (sprzed walidacji) clampuje przy odczycie
  i loguje `CONFIG_CLAMPED`, żeby nie odtwarzać pętli.
- Zakresy: timeout 30–600 s; target 10–200 (zombie), 5–100 (jumping).
- Brak dodatkowego „escape hatch”: fallback alarmu po timeoucie zostaje.

### 6.4 Testy

- 100/30 → save blocked; 40/30 → save ok; 20 jumps/30 → ok; 100 jumps/30 → blocked;
  200/600 → ok; 10/30 → ok.
- Zapis z nieosiągalnym targetem nie tworzy alarmu i nie zamyka strony.

## 7. Edytory i tekst

### 7.1 Taksonomia edytorów

| Parametr | Typ | Uzasadnienie |
|---|---|---|
| Godzina/minuta alarmu | B (istniejąca klawiatura) | **bez zmian** |
| Start/end pracy | B (ta sama klawiatura) | jak godzina alarmu |
| Kroki / podskoki | B + szybkie chipy ±5 | wartość ciągła + skok |
| Timeout wyzwania | B + chipy ±30 s | wartość ciągła |
| Interwał eye/stretch | B + presety 20/30/60/90 | wartość ciągła |
| Czas eye rest | B + presety 20/30/60 s | wartość ciągła |
| Snooze | A (chipy 5–30) | zbiór skończony |
| Smart window | A (chipy 5–30) | zbiór skończony |
| Dni tygodnia | dedykowany rząd 7 | bitmask |
| Kolejność/włączanie wyzwań | hub CAPTCHA | istnieje |
| Wzór wibracji | A (lista presetów) + preview | zbiór skończony |

### 7.2 Klawiatura — bez zmian

Obecna klawiatura czasu (`page/edit.page.js:338-517`) zostaje bez zmian wizualnych
i behawioralnych. Nowe edytory Typu B **reużywają** jej układ i logikę przez
wyodrębnienie wspólnego renderera; jeśli ekstrakcja grozi regresją, dopuszczalne
jest powtórzenie minimalnej logiki. Acceptance: ekran czasu wygląda i działa
identycznie (test regresyjny).

### 7.3 Skalowanie tekstu i geometrii

Zasada: **dwie przestrzenie współrzędnych**.

1. **Design space** — stałe z makiety (fonty, paddingi, rozmiary przycisków).
   Zawsze `px(value)`.
2. **Device space** — `getDeviceInfo().width/height`, wynik `getCenteredBounds`.
   **Nigdy `px()`** — inaczej podwójne skalowanie.

Obecny błąd: `px(deviceWidth)` i `px(cardX)` tam, gdzie `cardX` pochodzi z
`getDevice().width`. Na Bip Max/Active/Balance `designWidth == actual`, więc
`px()` jest identycznością i błąd jest ukryty; na Active 2 Square (designWidth 432,
actual 390) `px(390) = 352` — pełna szerokość nie wypełnia ekranu.

Zadania:
- Rozdzielić helpery: `designPx()` (px) i `devicePx()` (identity).
- `getCenteredBounds` zwraca device space; callery nie owijają w `px()`.
- Wymiary z `getDeviceInfo()` używać bez `px()`; mieszać jako `width + px(20)`.

Tekst:
- `text_size: px(...)` — poprawne dla design space.
- `getTextLayout(text, { text_size, text_width, wrapped })` do wysokości i ellipsis.
- Jedna linia: zmierz; jeśli szersza niż `w`, zmniejsz font do 0.8×, potem
  obetnij i dodaj „…”.
- Wielolinijkowe: `text_style.WRAP` + `h` z `getTextLayout`.
- Minimalny touch target: 44×44 actual px.
- Bez in-app „Large text” — tylko rozdzielczość + ellipsis.

### 7.4 Macierz testów

| Rozdzielczość | Urządzenie | Kształt |
|---|---|---|
| 320×380 | Bip 5 | square |
| 390×450 | Active / Active 2 Square | square |
| 432×514 | Bip Max | square |
| 466×466 | Active 2 Round | round |
| 480×480 | Balance | round |

Acceptance: brak uciętego tekstu, brak podwójnego skalowania, każdy parametr
edytowany Typem A lub B, testy granic przechodzą.

## 8. Widget — spec

- `app.json`: `module.secondary-widget.widgets[]` z `path: "secondary-widget/index"`,
  `icon`, `name`, `runtime: { type: "js" }`.
- `secondary-widget/index.js`: `SecondaryWidget({ build() { ... } })`.
- Zawartość:
  - Duży countdown: „Next alarm 7h 24m” (z `computeNextTimestamp`).
  - Lista włączonych alarmów: max 3 wiersze `HH:MM` + dni; nadmiar jako „+N more”.
  - Tap w dowolne miejsce → `push({ url: 'page/index.page' })`.
- Brak toggle i scrolla (API widgetu tego nie wspiera).
- Countdown odświeżany `setInterval` tylko w `onResume`, czyszczony w `onPause`.
- Acceptance: widget widoczny na Active/Active 2/Balance; na Bip Max build działa,
  widget się nie pojawia; tap otwiera listę.

## 9. Kolejność dla agenta

**Faza 0 — higiena (15 min)**
- Zacommitować animację Zombie Walk (35 plików) i zaktualizować krok 5 w planie.
- Dodać `scrollTo({y:0})` do `page/index.page.js` przy `onShow`/`render`.
- Podnieść `runtime.apiVersion.minVersion` do `3.6` i dodać permission
  `device:os.notification` + `data:user.hd.workout`.

**Faza 1 — nawigacja i nagłówek (2–3 h)**
- Zakładki `Alarms | Routine`; nagłówek next alarm + „No active alarms”.
- Acceptance: countdown po powrocie z edycji, bez resetu na dół; przełączanie menu.

**Faza 2 — edytory i limity (3–4 h)**
- Wspólny renderer Typu B na bazie istniejącej klawiatury (bez zmian wizualnych).
- Typ A dla snooze/smart/wibracji.
- Walidacja feasibility: blokada zapisu + inline error.
- Acceptance: testy granic, brak nieosiągalnych konfiguracji.

**Faza 3 — rutyna i wibracje (4–6 h)**
- `routine/` model + scheduler + `page/eye-rest.page` + `page/stretch.page`.
- `training/index.js` z `Workout.getHistory()`.
- Wybór wzoru wibracji (sceny + `Action[]` na 3.6+).
- Acceptance: notification action otwiera page; 20 s countdown; trening dnia
  zalicza reminder.

**Faza 4 — widget (2–3 h)**
- `secondary-widget/index.js` + `app.json`; test na Active/Balance; Bip Max no-op.

**Faza 5 — urządzenia (po decyzji)**
- Weryfikacja 320/390/432/466/480.
- VNC: osobne repo `../zeppos-simulator-mcp` (`docs/VNC-UPGRADE.md`).

## 10. Ograniczenia, których nie łamać
- UI copy 100% English (`docs/UI_REDESIGN_SUMMARY_AND_FEEDBACK.md`).
- Brak dostępu do systemowych budzików — `docs/RESEARCH_SYSTEM_ALARMS_ACCESS.md`.
- Sleep Mode/DND systemu wycisza alarmy — nie da się obejść z mini-programu.
- Workout Extension nie wspiera targetów — nie projektować wokół niego.
- Klawiatura czasu: bez zmian.
- VNC nie należy do tego repo.
