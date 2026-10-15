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
    status: completed
  - id: captcha-walking-animation
    content: "Krok 5: Dodanie animacji czynności chodu (IMG_ANIM) w wyzwaniu Zombie Walk"
    status: pending
isProject: false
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
