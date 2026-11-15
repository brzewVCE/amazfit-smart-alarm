---
name: Zepp OS UI Redesign & Architecture
overview: "Kompleksowy redesign UI na wzór natywnego Zepp OS: przełączniki suwakowe na liście budzików, 2 zunifikowane typy edycji (klawiatura numeryczna + selektor dyskretny), eliminacja przycisków Back na rzecz gestu swipe, naprawa scrolla (start na dole), nowa wektorowa ikona Zepp OS, bezpośrednia synchronizacja z norflash.bin symulatora QEMU oraz dopasowanie wizualne do wzorca z preview.html."
todos:
  - id: fix-scroll-and-swipe-back
    content: "Krok 1: Naprawa pozycji przewijania (scrollTo 0) oraz usuniecie przyciskow Back na rzecz onGesture(GESTURE_RIGHT)"
    status: completed
  - id: native-alarm-list-switches
    content: "Krok 2: Przebudowa listy budzików w index.page.js na wzór systemowy z widget.SLIDE_SWITCH i przewijaniem"
    status: completed
  - id: normalized-number-and-preset-editors
    content: "Krok 3: Normalizacja edycji parametrów do 2 typów - Typ A (selektor dyskretny) i Typ B (klawiatura numeryczna)"
    status: completed
  - id: zepp-os-vector-icon
    content: "Krok 4: Zmiana ikony aplikacji na styl Zepp OS (okrąg 248x248px z gradientem i wektorowym obrysem budzika)"
    status: completed
  - id: simulator-norflash-sync
    content: "Krok 6: Bezpośrednie wgrywanie do norflash.bin i obsługa symulatora QEMU (Active 390x450 + Balance 480x480)"
    status: completed
  - id: responsive-layout-verification
    content: "Krok 7: Dopasowanie responsywne geometrii i bezpiecznych obszarów"
    status: completed
  - id: index-list-clean-styling
    content: "Krok 8: Ekran główny - czysty nagłówek, dwuwierszowe karty z zebra striping, dev menu na dole"
    status: completed
  - id: edit-headers-and-single-save
    content: "Krok 9: Ekran edycji - usunięcie nagłówków sekcji, pojedynczy Save na dole, naprawiony klikalny FAB (+)"
    status: completed
  - id: ring-screen-viewport-and-centering
    content: "Krok 10: Ekran dzwonienia alarmu - wyśrodkowanie, dopasowanie rozmiarów, eliminacja scrollowania (brak overflow)"
    status: completed
  - id: captcha-screen-progress-and-viewport
    content: "Krok 11: Ekran CAPTCHA - eliminacja scrolla, naprawa paska postępu (progress bar) i proporcji"
    status: completed
  - id: time-picker-numpad-cleanup
    content: "Krok 12: Ekran wyboru czasu - klawiatura z ⌫ i OK, bez Cancel/Confirm i bez tytułu"
    status: completed
  - id: dev-menu-remove-back-buttons
    content: "Krok 13: Dev Menu - usunięcie < Back oraz Back to top"
  - id: smart-wake-snooze-chips
    content: "Krok 14: Smart Wake & Snooze - siatka chipów 5-30 min, duży odczyt, weryfikacja w symulatorze przez MCP"
    status: completed
  - id: time-picker-backspace-icon
    content: "Krok 15: Klawiatura czasu - wektorowa ikona backspace zamiast tekstu DEL"
    status: completed
  - id: captcha-hub-and-chaining
    content: "Krok 16: Menu CAPTCHA Hub - architektura łańcucha wyzwań, reordering stosem, 2 parametry na wyzwanie"
    status: completed
  - id: dev-menu-centering-and-header-cleanup
    content: "Krok 17: Dev Menu - wyśrodkowanie przycisków (getCenteredBounds) i usunięcie nagłówka"
    status: completed
  - id: captcha-walking-animation
    content: "Krok 5: Dodanie animacji czynności chodu (IMG_ANIM) w wyzwaniu Zombie Walk"
    status: completed
---

# Plan Redesignu UI Zepp OS & Postęp Waterfall

## Ukończone Kroki
- [x] **Krok 1 (Nawigacja i Scroll):** Usunięto `< Back` na rzecz `GESTURE_RIGHT`, dodano `scrollTo({ y: 0 })`. Commit `52ab858`.
- [x] **Krok 2 (Lista Budzików z Przełącznikiem):** Wdrożono `SCROLL_MODE_FREE` i architekturę `SLIDE_SWITCH`. Commit `18e4931`.
- [x] **Krok 3 (Znormalizowane Edytory Typ A i Typ B):** Wdrożono listę radio i klawiaturę 3×4 z podglądem `[HH] : [MM]`. Commit `4463bfc`.
- [x] **Krok 4 (Wektorowa Ikona Zepp OS):** Wygenerowano kołowe ikony 248×248 dla wszystkich celów. Commit `2364bb2`.
- [x] **Krok 6 (Symulator QEMU i Bezpośredni Flash norflash.bin):** Narzędzie `scripts/sync_to_emulator.py`. Commit `45aee39`.
- [x] **Krok 7 (Dopasowanie Responsywne Ekranów):** Pełne wyśrodkowanie na kole i prostokącie. Commit `0ead83c`.
- [x] **Krok 8 (Ekran Główny):** Czysty nagłówek, dwuwierszowe karty, zebra striping, dev menu na dole. Commit `438ba59`.
- [x] **Krok 9 (Ekran Edycji i FAB):** Usunięcie nagłówków sekcji, jeden Save na dole, FAB (+) na najwyższej warstwie Z-index z optycznie wycentrowanym plusem i obsługą `CLICK_DOWN`. Commit `ef50595`.

---

## Nowo Zdefiniowane Kroki (Priorytet Alarm & CAPTCHA)

### Krok 10: Ekran Dzwonienia Alarmu (`ui/skins/classic.js` / `page/ring.page.js`)
* **Eliminacja scrolla:** Usunięcie `DESIGN_HEIGHT = 514` w tle i ograniczenie wysokości do `getDevice().height` (450 px na Active).
* **Wyśrodkowanie i bezpieczne strefy:** Pozycjonowanie zegara, komunikatu i przycisków za pomocą `getCenteredBounds` w pionie i poziomie.
* **Kompaktowe proporcje:** Zegar 64 px zamiast 80 px, przyciski Snooze i Dismiss o wysokości 60 px mieszczące się w bezpiecznym oknie `y = 260–340 px` (bez ucinania na dolnej ramce).

### Krok 11: Ekran Wyzwania CAPTCHA (`captcha/progressive-base.js`)
* **Eliminacja scrolla:** Dopasowanie canvasu do wysokości ekranu bez overflow (całość w 400 px).
* **Naprawa paska postępu (progress bar):** Usunięcie zniekształceń `FILL_RECT`, poprawna reprezentacja 0% (brak sztucznego klocka przy starcie), czytelny tor i wypełnienie.

### Krok 12: Ekran Wyboru Czasu (`page/edit.page.js`)
* Usunięcie nagłówka `Set Time`, usunięcie przycisków `Cancel` i `Confirm`.
* Zamiana klawisza `C` na `⌫`, klawisz `OK` zatwierdza czas i wraca do edycji, swipe w prawo anuluje.

### Krok 13: Dev Menu (`page/diag.page.js`)
* Usunięcie ekranowego przycisku `< Back` (powrót gestem i przyciskiem fizycznym).
* Usunięcie przycisku `Back to top`.

### Krok 14: Ekrany Smart Wake & Snooze (`page/edit.page.js`)
* **Eliminacja stepperów:** Usunięcie zbędnych przycisków `+5 / -5`.
* **Główny odczyt:** Duży wskaźnik wartości (`40-48px`, zielony `#3ddc97`, np. `20 min` / `10 min`).
* **Siatka chipów 2×3:** Przyciski szybkiego wyboru `5 min`, `10 min`, `15 min`, `20 min`, `25 min`, `30 min` (maksymalnie 30 min).
* **Czysty układ:** Pojedynczy przycisk `Done` na dole, gest `GESTURE_RIGHT` do anulowania, 100% angielskie napisy.
* **Weryfikacja symulatora MCP:** Wgranie do symulatora, nawigacja do ekranów Smart Wake i Snooze, zrzut ekranu `screencap.png` potwierdzający brak overflow i ucięć.

### Krok 15: Klawiatura Czasu - Wektorowa Ikona Backspace (`page/edit.page.js`, `assets/icons/backspace.png`)
* Zamiana napisu `DEL` na wektorową ikonę klawisza powrotu (etykieta w kształcie proporczyka z krzyżykiem `×`).


### Krok 17: Dev Menu - Wyśrodkowanie i Czysty Układ (`page/diag.page.js`)
* **Usunięcie nagłówka:** Usunięcie tytułu `Dev Menu & Logs` (nawigacja bez zbędnych tytułów).
* **Wyśrodkowanie elementów:** Zastąpienie sztywnych `x: 16, w: 358` przez `getCenteredBounds` lub wycentrowane karty, eliminujące asymetryczne marginesy na okrągłych i prostokątnych ekranach.
* **Weryfikacja symulatora MCP:** Potwierdzenie zrzutem ekranu wyśrodkowania na Active i Balance.
## Krok 5 — Weryfikacja runtime Zombie mode + animacje (2026-11-15)

Cel: potwierdzić w symulatorze QEMU, że Zombie Walk renderuje `IMG_ANIM`
(4 klatki `walk_*`, 4 fps) i że układ nie overflowuje na Active 390×450
oraz Bip 5 320×380.

Acceptance:
- `npm test` — 319/319.
- Zrzut ekranu ring page w trybie Zombie: widget animacji widoczny, kolejne
  klatki różnią się (dowód: różne SHA lub różne piksele).
- Dolny element (snooze) w granicach ekranu; brak uciętego nagłówka.
- Dual audit: Clean Code + Security & Stability; findings naprawione przed raportem.

### Krok 16: CAPTCHA Hub i Łańcuch Wielu Wyzwań (`page/edit.page.js`, `page/ring.page.js`, `captcha/registry.js`)
* **Wielokrotne wyzwania:** Możliwość włączenia więcej niż jednego wyzwania sekwencyjnie (np. Zombie Walk ➔ Podskoki).
* **Menu wyzwań:** Dedykowane podmenu z kartami wyzwań, przełącznikami i uchwytami `☰` do zmiany kolejności.
* **2 parametry numeryczne:** Cel (kroki/podskoki) oraz limit czasu dla każdego wyzwania.
