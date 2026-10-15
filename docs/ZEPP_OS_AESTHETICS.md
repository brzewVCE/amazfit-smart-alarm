# Zepp OS UI & Aesthetics Specification

Standard estetyczny i wytyczne projektowe oparte na analizie natywnego systemu Zepp OS (v2.x / v3.x) za pomocą `zeppos-simulator-mcp` oraz oficjalnej dokumentacji designu Zepp OS.

---

## 1. Architektura ekranu i nawigacja

| Element | Wymaganie Zepp OS | Obecny stan w projekcie | Decyzja projektowa |
|---|---|---|---|
| **Pasek górny (Header)** | Tytuł po lewej (`#8E8E93`, 24–28px) + Zegar systemowy po prawej (`#8E8E93`, 24–28px). Na ekranach okrągłych tytuł wycentrowany. | Sztuczny przycisk `< Back` (110x52px) obok obciętego tytułu. | **Usunięcie przycisku `< Back`**. Wprowadzenie natywnego `TitleBar` (tytuł + czas). |
| **Powrót (Back gesture)** | Gest przesunięcia od lewej krawędzi w prawo (`GESTURE_RIGHT` w `@zos/interaction.onGesture`) oraz fizyczny przycisk wstecz. | Wymóg klikania w przycisk `< Back`. Podmenu przeładowują całą stronę bez obsługi gestu. | **Obsługa `onGesture`**: gest powrotu zamyka podmenu lub wywołuje `back()`. |
| **Pasek przewijania** | Dyskretna pionowa szara kreska (szer. 2-3px, zaokrąglona) przy prawej krawędzi. | Brak lub domyślny natywny. | Pozostawienie natywnego scrollbara systemu. |

---

## 2. Paleta kolorów (AMOLED Black)

```
Background:  0x000000  (100% czerń AMOLED, brak szarych pełnych teł)
Cards/Rows:  0x1C1C1E  (Podstawowe tło kafelków i elementów listy)
Cards Press: 0x2C2C2E  (-28.6% jasności przy wciśnięciu)
Border:      0x3A3A3C  (Cienkie separatory, gdzie niezbędne)
Primary:     0x0986D4  (Niebieski akcent Zepp OS) LUB 0x3DDC97 (Alarm Green/Teal)
Text Title:  0x8E8E93  (Muted/subdued dla nagłówków i opisów)
Text Main:   0xFFFFFF  (100% biel dla głównych wartości)
Danger:      0xEF5350  (Czerwień dla kasowania)
```

---

## 3. Typografia i hierarchia tekstowa

1. **Large Metrics (np. czas alarmu, licznik kroków):** `font_size: 56–64px`, DIN/Bold, wycentrowany, kolor biały (`0xFFFFFF`).
2. **List Item Main Text:** `font_size: 32–36px`, bold biały (`0xFFFFFF`).
3. **List Item Subtitle / Description:** `font_size: 22–24px`, kolor `0x8E8E93`.
4. **Header Title / Clock:** `font_size: 24–26px`, kolor `0x8E8E93`.
5. **Skalowanie i zawijanie:** użycie `getTextLayout()` z `@zos/ui` do dynamicznego wyliczania wysokości wierszy i bezpiecznego dodawania wielokropka `...` bez obcinania znaków.

---

## 4. Wprowadzanie wartości (Digit / Time Input)

W Zepp OS nie używa się przycisków `+` / `-` do ustawiania godziny:
- **Metoda podstawowa:** 3-kolumnowa klawiatura numeryczna (Digit Input Grid: 1-9, Backspace, 0, OK) o stałym bezpiecznym rozmiarze z powiększeniem aktywnego kafelka o 1.26x.
- **Metoda rolkowa (Drum Selector):** Rolka pionowa reagująca na gesty góra/dół oraz koronkę zegarka (`onDigitalCrown`), z podświetleniem zaznaczonej wartości.

---

## 5. Ikony i zasoby graficzne

- **Ikona aplikacji (`icon.png`):**
  - Kształt: idealne koło o rozmiarze docelowym (240x240px + 4px przezroczysty margines = 248x248px).
  - Tło: gradient zgodny z Zepp OS (głęboki błękit / turkus).
  - Piktogram: wektorowy, minimalistyczny obrys budzika ze wskazówkami w kolorze białym.
  - Zakaz: brak poszarpanych pikseli, brak przezroczystych wycięć wewnątrz koła.
- **Ikony wewnątrz aplikacji:** 40x40px lub 52x52px z przezroczystym marginesem 2px.

---

## 6. Animacja czynności w Captcha (Zombie Walk)

- Zastąpienie statycznego tekstu krokomierza płynną pętlą animacji.
- Wykorzystanie widgetu `widget.IMG_ANIM` z serią klatek marszu (4-8 klatek) lub pulsującego wskaźnika akcji z dynamicznym pierścieniem postępu (`widget.ARC_PROGRESS`).

---

## 7. Responsywność: ekrany okrągłe vs prostokątne

| Ekran | Modele | Rozdzielczość | Strategia rozmieszczenia |
|---|---|---|---|
| **Okrągły (Round)** | Amazfit Balance, GTR 4 | 480×480, 466×466 | Zwężone marginesy górne i dolne (cięcie cięciwą okręgu). Klawiatury i kafelki zawężone do bezpiecznej strefy `safeWidth(y)`. Tytuł wycentrowany. |
| **Prostokątny (Rect)** | Amazfit Active, GTS 4 | 390×450 | Tytuł po lewej, zegar po prawej. Kafelki o pełnej szerokości z marginesem 16–20px. |
| **Kwadrat/Kompakt** | Amazfit Bip 5 | 320×380 | Przeskalowanie `px()` względem bazowej rozdzielczości, zmniejszenie rozmiaru fontów o 10–15%. |

---

## 8. Normalizacja okien edycji wartości (2 zunifikowane typy)

Wszystkie modyfikacje parametrów w aplikacji zostają sprowadzone do dokładnie dwóch powtarzalnych wzorców UX:

### Typ A: Selektor dyskretny (Preset Picker / Radio List)
- **Zastosowanie:** Wartości zdefiniowane ze skończonej listy (Snooze: 5, 10, 15, 20, 30 min; Smart Wake Window: wyłączone, 10, 15, 20, 30, 45, 60 min; Typ wybudzania Captcha).
- **Układ:**
  - Tytuł sekcji w pasku nagłówka (`#8E8E93`).
  - Lista pionowa kafelków `COLOR.surface` z zaokrągleniem 16px.
  - Po lewej: radio button (okrąg 36px, aktywny `#0986D4` z białym środkiem, nieaktywny `#333333`).
  - Po prawej: czytelny opis wartości (`32px` biały).
  - Kliknięcie natychmiast wybiera opcję i wraca do widoku głównego (lub zaznacza i umożliwia powrót swipe'em).

### Typ B: Klawiatura wprowadzania liczbowego (Unified Numeric Pad)
- **Zastosowanie:** Konkretne wartości liczbowe o płynnym zakresie (Godzina 0–23, Minuta 0–59, Liczba kroków Zombie Walk 10–200, Czas limitu sekundy).
- **Układ:**
  - Góra: Duży cyfrowy wyświetlacz edytowanej wartości (`56px`, biały na czarnym tle) z zaznaczeniem aktywnego pola (np. podświetlenie edytowanej godziny/minuty).
  - Środek: Zunifikowana klawiatura 3×4 o stałych proporcjach:
    `[ 1 ] [ 2 ] [ 3 ]`
    `[ 4 ] [ 5 ] [ 6 ]`
    `[ 7 ] [ 8 ] [ 9 ]`
    `[ C ] [ 0 ] [ OK]`
  - Dół: Opcjonalne szybkie przyciski delta (`+5`, `+10`, `-5`) dla wartości takich jak kroki.
  - Działanie: Wprowadzanie bezpośrednie, przycisk `OK` zatwierdza, swipe w prawo anuluje/cofa.

---

## 9. Rozwiązanie błędu startu ekranu na samym dole (Scroll Position)

- **Przyczyna źródłowa:** W Zepp OS przełączenie trybu podstrony (`mode = 'captcha'`, `mode = 'time'`) w ramach tej samej instancji strony zachowuje aktualny stan przewinięcia (`scrollY`). Jeśli użytkownik kliknął kafelek na dole listy ustawień (np. przy `y=500px`), nowo wyrenderowane widżety podmenu wyświetlały się z offsetem `y=500px`, przez co ekran zaczynał się na samym dole.
- **Wymagana poprawka:**
  1. Import `scrollTo` z `@zos/page`.
  2. Przy każdej zmianie trybu (`this.state.mode = ...`) oraz wewnątrz `render()` obowiązkowe wywołanie `scrollTo({ y: 0, animated: false })`.
  3. Wyczyszczenie i przeliczenie wysokości kontenera przed renderowaniem nowych widżetów.
