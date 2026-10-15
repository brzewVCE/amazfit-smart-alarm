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
  - id: html-visualizer-style-cleanup
    content: "Krok 8: Dopasowanie wizualne do preview.html, usunięcie duplikatów nagłówków i zbędnych przycisków (Waterfall)"
    status: in_progress
  - id: captcha-walking-animation
    content: "Krok 5: Dodanie animacji czynności chodu (IMG_ANIM) w wyzwaniu Zombie Walk"
    status: pending
isProject: false
---

# Plan Redesignu UI Zepp OS & Postęp Waterfall

## Stan Wdrożenia (Przed Kompaktowaniem)

### Ukończone Kroki
- [x] **Krok 1 (Nawigacja i Scroll):** Usunięto `< Back` na rzecz `GESTURE_RIGHT`, dodano `scrollTo({ y: 0 })` przy przełączaniu trybów. Commit `52ab858`.
- [x] **Krok 2 (Lista Budzików z Przełącznikiem):** Wdrożono `SCROLL_MODE_FREE` i architekturę `SLIDE_SWITCH`. Commit `18e4931`.
- [x] **Krok 3 (Znormalizowane Edytory Typ A i Typ B):** Wdrożono listę radio i klawiaturę 3×4 z podglądem `[HH] : [MM]`. Commit `4463bfc`.
- [x] **Krok 4 (Wektorowa Ikona Zepp OS):** Wygenerowano kołowe ikony 248×248 dla wszystkich celów. Commit `2364bb2`.
- [x] **Krok 6 (Symulator QEMU i Bezpośredni Flash norflash.bin):**
  - Zbadano przyczynę braku aplikacji w QEMU (pusty katalog `/DATA/JS_APPS` w firmware ROM oraz błędy `ECONNRESET` portu 7833).
  - Wdrożono narzędzie `scripts/sync_to_emulator.py` zapisujące paczkę przez `mtools` (`mtools_lower_case=1`) bezpośrednio do partycji FAT16 w `norflash.bin`.
  - Dopasowano docelowe architektury CPU (`active` -> APOLLO, `balance` -> NXP). Commit `45aee39`.
- [x] **Krok 7 (Dopasowanie Responsywne Ekranów):**
  - Dynamiczny odczyt wymiarów ekranu przez `getDevice()` w `ui/layout.js`.
  - Pełne wyśrodkowanie na kole (Balance 480×480) i prostokącie (Active 390×450). Commit `0ead83c`.

---

## Aktywny Krok 8: Dopasowanie Wizualne do HTML i Czysty Minimalizm

Krok uruchomiony w odpowiedzi na uwagi użytkownika dot. stylistyki z `scripts/preview.html`:

### 1. Ekran Główny (`page/index.page.js`)
* **Usunięcie podwójnego tytułu:** Usunięcie widgetu tekstu `Smart Alarm` pod paskiem stanu (na zegarku system renderuje natywny status bar z nazwą aplikacji i czasem).
* **Usunięcie górnego Dev Menu:** Usunięcie przycisku `⚙ Dev Menu` z górnego paska (przycisk dev menu już znajduje się na samym dole listy alarmów).
* **Układ karty alarmu (wzór `preview.html`):** 
  - Duża, wyrazista godzina (36–38 px bold) u góry karty.
  - Pod godziną mniejszy tekst (18–20 px dim) z dniami tygodnia i trybem (`Mon Wed Fri · Smart`).
  - Z prawej strony karty wbudowany wektorowy suwak ON/OFF (zielona pigułka `#3ddc97` z białym okrągłym pokrętłem `#ffffff` dla ON, ciemnoszara `#3a3a3c` dla OFF).
* **Naprzemienne tła alarmów (zebra striping):** Różnicowanie tła kart (`#1c1c1e` vs `#26262e` w zależności od indeksu).

### 2. Ekran Edycji Alarmu (`page/edit.page.js`)
* **Usunięcie nagłówków sekcji:** Całkowite usunięcie tekstu `Edit Alarm` / `New Alarm` oraz nagłówków podmenu (`Wake Mode`, `Snooze`, `CAPTCHA Menu`).
* **Jeden przycisk zapisu:** Usunięcie górnego zdublowanego przycisku `Save` i pozostawienie wyłącznie jednego głównego `Save` na dole formularza.
* **Czysty start od góry:** Formularz zaczyna się bezpośrednio od pigułki czasu `[HH:MM]`.

### 3. Ekran Wyboru Czasu (`page/edit.page.js` - `renderTimePicker`)
* **Usunięcie nagłówka i zbędnych akcji:** Usunięcie napisu `Set Time` oraz dolnych przycisków `Cancel` i `Confirm`.
* **Backspace zamiast `C`:** Zamiana klawisza `C` na symbol usuwania `⌫`.
* **Przycisk `OK` jako jedyne zatwierdzenie:** Klawisz `OK` na klawiaturze 3×4 bezpośrednio zatwierdza wybraną godzinę i minutę (`commitTimeSelection()`) i wraca do widoku edycji.
* **Anulowanie gestem:** Powrót do edycji bez zapisu realizowany wyłącznie natywnym gestem przesunięcia w prawo (`GESTURE_RIGHT`).

### 4. Ekran Narzędzi Deweloperskich (`page/diag.page.js`)
* **Usunięcie przycisku `< Back`:** Zgodnie ze standardem Zepp OS powrót realizowany wyłącznie sprzętowym klawiszem zegarka i gestem `GESTURE_RIGHT`.
* **Usunięcie przycisku `Back to top`:** Usunięcie sztucznego przycisku przewijania do góry (użytkownik przewija natywnie dotykiem lub koronką).

---

## Procedura Jakościowa (Waterfall Dual Audit)
Każdy krok musi przejść:
1. `npm test` (250/250 testów zielonych).
2. Audyt **CleanCodeReviewer** (`naming-guardrail`, brak martwego kodu, zwięzłość).
3. Audyt **SecurityReviewer** (100% widgetów w `WidgetTracker`, zero wycieków, bezpieczne usuwanie listenerów).
4. Weryfikację na symulatorze QEMU (`npm run sim:flash` + `npm run sim:shot`).
5. Jawne zatwierdzenie użytkownika przed commitowaniem.
