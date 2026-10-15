---
name: Zepp OS UI Redesign & Architecture
overview: "Kompleksowy redesign UI na wzór natywnego Zepp OS: przełączniki suwakowe na liście budzików, 2 zunifikowane typy edycji (klawiatura numeryczna + selektor dyskretny), eliminacja przycisków Back na rzecz gestu swipe, naprawa scrolla (start na dole), nowa wektorowa ikona Zepp OS oraz animacja chodu w Captcha."
todos:
  - id: fix-scroll-and-swipe-back
    content: Naprawa pozycji przewijania (scrollTo 0) oraz usuniecie przyciskow Back na rzecz onGesture(GESTURE_RIGHT)
    status: completed
  - id: native-alarm-list-switches
    content: Przebudowa listy budzików w index.page.js na wzór systemowy z widget.SLIDE_SWITCH i przewijaniem
    status: completed
  - id: normalized-number-and-preset-editors
    content: Normalizacja edycji parametrów do 2 typów - Typ A (selektor dyskretny) i Typ B (klawiatura numeryczna)
    status: completed
  - id: zepp-os-vector-icon
    content: Zmiana ikony aplikacji na styl Zepp OS (okrąg 248x248px z gradientem i wektorowym obrysem budzika)
    status: completed
  - id: captcha-walking-animation
    content: Dodanie animacji czynności chodu (IMG_ANIM / dynamiczny pierścień postępu) w wyzwaniu Zombie Walk
    status: pending
  - id: responsive-layout-verification
    content: Weryfikacja responsywności i geometrii na ekranach okrągłych i prostokątnych w emulatorze
    status: pending
isProject: false
---

# Plan Redesignu UI Zepp OS

Plan wdrożenia zgodny ze specyfikacją [docs/ZEPP_OS_AESTHETICS.md](docs/ZEPP_OS_AESTHETICS.md) oraz analizą natywnych zachowań Zepp OS 2.x/3.x w emulatorze.

Uzgodnione decyzje:
- **Zarządzanie stanem przewijania:** Silnik Zepp OS zachowuje offset widoku (`scrollY`) pomiędzy przełączeniami trybów; wymagany twardy reset `scrollTo({ y: 0, animated: false })` przy każdej zmianie trybu w [page/edit.page.js](page/edit.page.js).
- **Nawigacja bez przycisków na ekranie:** Całkowite usunięcie przycisków `< Back` z widoków. Powrót realizowany natywnym gestem przesunięcia palcem w prawo (`GESTURE_RIGHT` w `@zos/interaction.onGesture`) oraz fizycznym przyciskiem zegarka.
- **Lista budzików jak w systemie:** Kafelki listy w [page/index.page.js](page/index.page.js) zawierają dużą godzinę, podtytuł powtórzeń/trybu oraz niezależny przełącznik `widget.SLIDE_SWITCH` umożliwiający bezpośrednie włączanie/wyłączanie budzika bez wchodzenia w edycję.
- **Normalizacja edycji do 2 typów:** Zastąpienie klikania `+`/`-` dwoma wzorcami:
  - *Typ A (Selektor dyskretny):* Pionowa lista radio dla wartości ze stałej puli (Snooze, Okno Smart Wake, Wybór Captcha).
  - *Typ B (Klawiatura numeryczna):* Zunifikowany Digit Pad 3×4 z dużym podglądem edytowanej wartości dla godzin/minut i kroków.
- **Nowa ikona aplikacji:** Zgodna z wytycznymi Zepp OS (idealne koło 248×248px z marginesem 4px, gradient cyjan/błękit, wektorowy piktogram budzika).
- **Captcha z animacją chodu:** Wdrożenie sekwencji klatek lub płynnego wskaźnika akcji w [captcha/progressive-base.js](captcha/progressive-base.js) zamiast samego tekstu.
- **Procedura walidacji:** Każdy krok wdrażany pojedynczo, po czym uruchamiani są dwaj subagenci: Clean Code reviewer (weryfikacja `naming-guardrail`) oraz Security & Stability reviewer.

```mermaid
flowchart TD
  subgraph Navigation["1. Nawigacja i Scroll"]
    G[onGesture GESTURE_RIGHT] -->|Swipe Right| Back[Powrot / Zamkniecie Podmenu]
    S[scrollTo y=0] -->|Reset Viewport| Top[Start od gory strony]
  end

  subgraph AlarmList["2. Lista Budzikow (System Look)"]
    Card[Kafelek Budzika] --> Time[Duza Godzina + Dni]
    Card --> Switch[widget.SLIDE_SWITCH]
    Switch -->|Toggle| Scheduler[scheduler.js / storage]
  end

  subgraph Editors["3. Znormalizowane Edytory"]
    TypeA[Typ A: Selektor Dyskretny] -->|Radio List| Presets[Snooze / Smart Window]
    TypeB[Typ B: Digit Pad 3x4] -->|Numeryczne| TimeSteps[Godzina, Minuta, Kroki]
  end

  subgraph CaptchaVisual["4. Captcha i Estetyka"]
    Anim[widget.IMG_ANIM] --> Walk[Animacja Chodu]
    Icon[Nowa Ikona Zepp OS] --> Circle[248x248 Gradient]
  end
```

---

## 1. Naprawa pozycji przewijania (scrollTo 0) oraz usunięcie przycisków Back

W [page/edit.page.js](page/edit.page.js):
- Zaimportować `scrollTo` z `@zos/page`.
- Wprowadzić funkcję `setMode(nextMode)`:
  - Resetuje `scrollTo({ y: 0, animated: false })`.
  - Przypisuje `this.state.mode = nextMode`.
  - Wywołuje `this.render()`.
- W `renderHeader(y, title)`:
  - Usunąć tworzenie widgetu `widget.BUTTON` z tekstem `'< Back'`.
  - Wyrenderować natywny pasek nagłówka: tytuł sekcji (`#8E8E93`, rozmiar 24–28px) oraz aktualny zegar systemowy po prawej stronie.
- W `onInit()` i `onDestroy()`:
  - Zarejestrować `onGesture` z `@zos/interaction`:
  ```js
  onGesture({
    callback: (event) => {
      if (event === GESTURE_RIGHT) {
        if (this.state.mode !== 'settings') {
          this.setMode('settings')
          return true
        }
        back()
        return true
      }
      return false
    }
  })
  ```
  - Zwolnić listener przez `offGesture()` w `onDestroy()`.

---

## 2. Przebudowa listy budzików w index.page.js na wzór systemowy

W [page/index.page.js](page/index.page.js):
- Włączyć swobodne przewijanie: `setScrollMode({ mode: SCROLL_MODE_FREE })`.
- Dla każdego budzika wyrenderować natywny kafelek systemowy:
  1. Tło wiersza `widget.FILL_RECT` (`COLOR.surface`, zaokrąglenie 16px).
  2. Klikalny obszar kafelka otwierający edycję: `push({ url: 'page/edit.page', params: 'id=' + alarm.id })`.
  3. Czas alarmu `widget.TEXT`: duża czcionka 40–44px, pogrubiona, kolor biały (`0xFFFFFF`).
  4. Podtytuł `widget.TEXT`: dni tygodnia oraz znacznik `· Smart Wake`, kolor szary (`#8E8E93`, 22–24px).
  5. Suwak `widget.SLIDE_SWITCH`: po prawej stronie kafelka (x: 290–300px), ze stanem `checked: alarm.enabled`.
  6. Obsługa zdarzenia `checked_change_func`:
     - Bezpośrednia zmiana `alarm.enabled = checked`.
     - Zapis do bazy `upsertAlarm(alarm)`.
     - Uzbrojenie lub odwołanie timerów (`scheduleAlarm(alarm)` / `cancelNative(alarm)`).
- Płynne skalowanie dla ekranów okrągłych i prostokątnych za pomocą `getCenteredBounds()`.

---

## 3. Normalizacja edycji parametrów do 2 typów (Typ A i Typ B)

W [page/edit.page.js](page/edit.page.js) oraz [ui/index.js](ui/index.js):
- **Typ A: Selektor dyskretny (Discrete Preset Picker):**
  - Ujednolicona funkcja `renderPresetPicker({ title, options, selectedValue, onSelect })`.
  - Opcje jako pionowe kafelki z okrągłym wskaźnikiem radio (aktywny `#0986D4`, nieaktywny `#333333`).
  - Wykorzystana w: menu Snooze, menu Smart Wake Window, menu wyboru typu Captcha.
- **Typ B: Zunifikowany Digit Pad (Unified Numeric Pad):**
  - Ujednolicony komponent `renderNumericKeypad({ title, currentValue, onConfirm, onCancel, maxDigits })`.
  - Wyświetlacz wartości na górze z możliwością przełączania segmentów (np. Godzina vs Minuta).
  - Klawiatura 3×4: przyciski 1-9, C (Clear/Backspace), 0, OK (Confirm).
  - Wykorzystana do ustawiania: godziny/minuty alarmu, liczby kroków w Zombie Walk oraz czasu limitu.

---

## 4. Nowa ikona aplikacji w stylu Zepp OS

W [assets/](assets/) (dla wszystkich folderów targetów: `rome`, `romew`, `milan`, `milanw`, `bip_max`):
- Wygenerowanie i wdrożenie wysokiej jakości okrągłej ikony `icon.png`:
  - Format: PNG 248×248px z przezroczystym marginesem 4px.
  - Tło: subtelny gradient od ciemnego turkusu `#0a3d42` do głębokiego cyjanu `#0986d4`.
  - Piktogram: wektorowy, minimalistyczny obrys budzika ze wskazówkami w kolorze czystej bieli (`#FFFFFF`).
  - Zastąpienie poszarpanych bitmap 96×96.

---

## 5. Animacja czynności w wyzwaniu Captcha (Zombie Walk)

W [captcha/progressive-base.js](captcha/progressive-base.js) i [captcha/strategies/zombie.js](captcha/strategies/zombie.js):
- Zastąpienie statycznego tekstu krokomierza dynamicznym elementem wizualnym.
- Wdrożenie animacji kroków:
  - Zestaw klatek marszu `step_0.png` ... `step_3.png` obsługiwanych przez `widget.IMG_ANIM`, LUB
  - Dynamicznie pulsujący okrąg aktywności z zaokrąglonym wskaźnikiem postępu `widget.ARC_PROGRESS` reagującym na każdy zarejestrowany krok.
- Płynna aktualizacja postępu bez migotania ekranu.

---

## 6. Weryfikacja responsywności i automatyczne testy

- Uruchomienie pełnego zestawu testów jednostkowych i integracyjnych (`npm test`).
- Testy responsywności i geometrii na 3 modelach w `zeppos-simulator-mcp`:
  - `ZEPPOS_DEVICE=balance` (ekran okrągły 480×480)
  - `ZEPPOS_DEVICE=active` (ekran prostokątny 390×450)
  - `ZEPPOS_DEVICE=bip5` (ekran kompaktowy 320×380)
- Sprawdzenie braku obcinania tekstu przez krawędzie okręgu na modelu okrągłym.

---

## Testy

W [test/run.mjs](test/run.mjs):
- Zaktualizować asercje sprawdzające `< Back` na sprawdzanie obsługi `onGesture` i nagłówka.
- Dodać testy jednostkowe dla bezpośredniego przełączania suwakiem na liście budzików (`checked_change_func` w `index.page.js`).
- Dodać testy dla znormalizowanego `Digit Pad` i `Preset Picker`.
- Dodać test weryfikujący wywołanie `scrollTo({ y: 0 })` przy przełączaniu widoków.

---

## Procedura jakościowa (Dwóch Subagentów po każdym kroku)

Po ukończeniu każdego kroku planu:
1. **Subagent Clean Code (`reviewer`):**
   - Audyt nazewnictwa identyfikatorów pod kątem Action + High Context + Low Context (`skill://naming-guardrail`).
   - Weryfikacja braku zakazanych słów (`data`, `temp`, `info`, `item`, `val`).
   - Weryfikacja sufixów kontenerów (`_list`, `_set`, `_map`).
2. **Subagent Bezpieczeństwa i Stabilności (`security-reviewer`):**
   - Weryfikacja wycieków pamięci (rejestracja i wyrejestrowanie `onGesture`, timery, niszczenie widżetów w `onDestroy`).
   - Weryfikacja odporności na błędy runtime przy braku czujników lub nieobsługiwanych gestach.
