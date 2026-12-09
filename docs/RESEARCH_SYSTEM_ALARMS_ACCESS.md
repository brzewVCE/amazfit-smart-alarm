# Badanie możliwości odczytu systemowych budzików w Zepp OS (1.0 – 4.x)

Data badania: 2026-10-22  
Środowisko docelowe: Zepp OS (wersje API_LEVEL 1.0, 2.0, 2.1, 3.0, 3.5, 3.6, 4.0, 4.2+)  
Badana platforma: Amazfit / Zepp Health (Mini Programs & Watchfaces)

---

## 1. Bezpośrednia odpowiedź (Executive Summary)

### **Odpowiedź: NIE (Brak technicznej możliwości)**

Aplikacje firm trzecich (third-party Mini Programs) działające na systemie Zepp OS **nie mają żadnej możliwości odczytania godzin ani konfiguracji systemowych budzików** (alarmów ustawionych przez użytkownika we wbudowanej aplikacji zegarka Amazfit).

### Kluczowe ustalenia architektoniczne:
1. **Izolacja modułu `@zos/alarm`:** Moduł ten nie zarządza budzikami systemowymi, lecz jest mechanizmem **planowania wybudzeń aplikacji (RTC Timed Wake-up)**.
2. **Zakres `getAllAlarms()`:** Metoda zwraca wyłącznie listę identyfikatorów timerów zarejestrowanych przez **daną (bieżącą) aplikację** (`for the current Mini Program`). Co więcej, zwraca jedynie tablicę liczb `number[]` bez żadnych informacji o dacie czy godzinie.
3. **Brak alternatywnych API:** Żaden moduł systemowy (`@zos/settings`, `@zos/sensor`, `@zos/notification`, `@zos/app`, `@zos/fs`) nie udostępnia odczytu harmonogramu budzików systemowych.
4. **Brak uprawnień w `app.json`:** Jedynym uprawnieniem związanym z alarmami jest `device:os.alarm`, które uprawnia wyłącznie do rejestrowania własnych timerów wybudzających aplikację. W Zepp OS nie istnieje uprawnienie do odczytu danych systemowego budzika.
5. **Jednokierunkowy skok do UI budzika:** Jedyne powiązanie z systemowym budzikiem to możliwość otwarcia jego interfejsu za pomocą `@zos/router.launchApp({ appId: SYSTEM_APP_ALARM, native: true })`, co nie zwraca żadnych danych do aplikacji wywołującej.

---

## 2. Analiza modułu `@zos/alarm`

### 2.1. Czym w rzeczywistości jest `@zos/alarm`?
Mimo nazwy sugerującej budzik, `@zos/alarm` w Zepp OS nie jest interfejsem do aplikacji zegarowej. Jest to odpowiednik androidowego `AlarmManager` – niskopoziomowy mechanizm zegara czasu rzeczywistego (RTC), który budzi proces Mini Programu lub uruchamia wskazaną stronę (`url`) albo usługę w tle (`App Service`) o zadanym czasie.

W starszych wersjach systemu (Zepp OS 1.0 / 2.0) funkcjonalność ta była realizowana przez `hmApp.alarmNew(option)` i `hmApp.alarmCancel(alarmID)`.

### 2.2. Analiza `getAllAlarms()`

- **Źródło pierwotne:** [Zepp OS Developers Documentation - getAllAlarms](https://docs.zepp.com/docs/reference/device-app-api/newAPI/alarm/getAllAlarms/) oraz `/llms/@zos-alarm.md`
- **Wymagane API_LEVEL:** 3.0+
- **Wymagane uprawnienie:** `device:os.alarm`
- **Sygnatura:**
  ```ts
  function getAllAlarms(): Array<number>
  ```
- **Dosłowny cytat z oficjalnej specyfikacji:**
  > *"Get an array of all created timers alarmId for the current Mini Program, including timers that support persistence."*

#### Wnioski z analizy `getAllAlarms()`:
1. **App-scoped (izolacja per aplikacja):** Dokumentacja wprost wskazuje: *`for the current Mini Program`*. Funkcja zwraca wyłącznie alarmy wygenerowane przez aplikację, która ją wywołuje.
2. **Brak metadanych:** Zwracana wartość to tablica liczb (`Array<number>`), np. `[1, 2]`. W API Zepp OS nie istnieje metoda pozwalająca odpytać system o właściwości danego identyfikatora (np. brak funkcji typu `getAlarmInfo(id)`). Aplikacja musi sama zapisywać powiązanie `alarmId -> czas/parametry` w pamięci lokalnej (`@zos/storage` / `@zos/fs`).
3. **Brak widoczności alarmów systemowych:** Alarmy ustawione w systemowej aplikacji budzika nie mają swoich reprezentacji w `getAllAlarms()`.

### 2.3. Analiza `set(option)` i `cancel(option)`

- **Źródło pierwotne:** [Zepp OS Developers Documentation - alarm.set](https://docs.zepp.com/docs/reference/device-app-api/newAPI/alarm/set/)
- **Parametry `set(option)`:**
  - `appid`: ID aplikacji docelowej (domyślnie ID bieżącego Mini Programu).
  - `url`: ścieżka do pliku widoku lub usługi w tle (`App Service`), która ma zostać uruchomiona.
  - `time` / `delay`: uniksowy znacznik czasu (w sekundach UTC) lub opóźnienie w sekundach.
  - `store`: flaga trwałości (`boolean`), determinująca czy timer ma przetrwać restart urządzenia.
  - `repeat_type`, `week_days`, `repeat_period`, `repeat_duration`: reguły powtarzania wybudzenia.

Metoda `set()` służy ściśle do harmonogramowania punktów wejścia kodu JS aplikacji. Nie potrafi tworzyć wpisów w systemowej aplikacji budzika (nie pojawiają się one na liście wbudowanych alarmów zegarka).

---

## 3. Badanie pozostałych modułów i API Zepp OS

Przeanalizowano wszystkie publiczne moduły Zepp OS pod kątem ewentualnego dostępu do danych wbudowanego budzika.

| Moduł | Przeznaczenie | Czy daje dostęp do budzika? | Szczegóły analizy |
|---|---|:---:|---|
| **`@zos/settings`** | Ustawienia systemowe urządzenia | **NIE** | Zawiera wyłącznie: `getDateFormat`, `getDistanceUnit`, `getLanguage`, `getSleepTarget`, `getSystemInfo`, `getSystemMode` (DND, tryb uśpienia, kinowy), `getTemperatureUnit`, `getTimeFormat`, `getWeightTarget`, `getWeightUnit`. Brak jakiejkolwiek metody zwracającej stan lub godziny alarmów. |
| **`@zos/sensor`** | Czujniki sprzętowe i zdrowotne | **NIE** | Posiada klasę `Time` (zwraca bieżącą datę/godzinę, format 12/24h) oraz `WorldClock` (odczyt skonfigurowanych miast zegara światowego). Moduł `SystemSounds` zawiera stałą `ALARM` do odtworzenia dźwięku alarmu, ale nie udostępnia harmonogramu. |
| **`@zos/notification`** | Powiadomienia systemowe | **NIE** | Posiada metodę `notify(option)` pozwalającą wysłać powiadomienie z poziomu Mini Programu do centrum powiadomień. Brak API pozwalającego nasłuchiwać lub czytać powiadomienia generowane przez system bądź inne programy. |
| **`@zos/app` & System Events** | Cykl życia i zdarzenia globalne | **NIE** | `System Events` (obsługiwane przez `App Service`) obejmują: zmianę stanu snu (`event:os.health.sleep_status`), anomalię tętna, alert stresu, status założenia zegarka (`wear_status`), włączenie trybu uśpienia (`event:os.system.sleep_mode`) oraz wschody/zachody słońca i księżyca. **Brak zdarzenia wyzwolenia lub zmiany alarmu systemowego.** |
| **`@zos/router`** | Nawigacja i uruchamianie programów | **CZĘŚCIOWO (tylko uruchomienie UI)** | Zawiera stałą `SYSTEM_APP_ALARM` oraz metodę `launchApp({ appId: SYSTEM_APP_ALARM, native: true })`. Pozwala przenieść użytkownika do systemowej aplikacji budzika, jednak nie przekazuje i nie odbiera żadnych danych z powrotem. |
| **`@zos/fs`** | System plików | **NIE** | Dostęp do plików jest zamknięty w piaskownicy (sandbox) per `appId`. Katalog `/data` jest ściśle odizolowany. Wbudowany budzik jest natywną aplikacją napisaną w C/C++ wbudowaną w firmware i nie przechowuje danych w przestrzeni dostępnej dla JS. |
| **`@zos/share-storage`** | Pamięć współdzielona między aplikacjami | **NIE** | Umożliwia wymianę danych klucz-wartość między aplikacjami JS pod warunkiem, że obie aplikacje znają swój `appId` i jawnie publikują dane. Systemowy budzik nie korzysta z tego mechanizmu. |

---

## 4. Analiza uprawnień (`permissions` w `app.json`)

Zgodnie z dokumentacją [API Permission Control](https://docs.zepp.com/docs/guides/framework/device/permission/):
- System uprawnień w Zepp OS bazuje na prefiksach `device:os.*` oraz `data:user.*`.
- Jedyne uprawnienie związane ze słowem *alarm* to:
  ```json
  "permissions": [
    "device:os.alarm"
  ]
  ```
- Uprawnienie `device:os.alarm` jest wymagane wyłącznie do wywołania metod `@zos/alarm.set()`, `@zos/alarm.cancel()` oraz `@zos/alarm.getAllAlarms()`.
- W oficjalnym wykazie uprawnień Zepp OS **nie istnieje** żadne uprawnienie typu `system:alarm.read`, `device:system_alarm` czy `data:system.alarm`.

---

## 5. Studium przypadku: Tarcze zegarka (Watchfaces) i `hmUI.data_type.ALARM_CLOCK`

W dokumentacji widżetów edytowalnych tarcz zegarka ([Editable watchface](https://docs.zepp.com/docs/watchface/api/hmUI/widget/edit_watchface/) oraz [data_type](https://docs.zepp.com/docs/watchface/api/hmUI/widget/data_type/)) pojawia się stała:
```js
hmUI.data_type.ALARM_CLOCK // Format: HH:MM, do 5 znaków
```

### Dlaczego to nie rozwiązuje problemu w aplikacji (Mini Program)?
1. **Renderowanie po stronie firmware'u:** W tarczach zegarka widżety takie jak `TEXT_IMG` przyjmują `type: hmUI.data_type.ALARM_CLOCK`. Silnik graficzny firmware'u odpytuje natywny subsystem i bezpośrednio rysuje na ekranie odpowiednie bitmapy cyfr z `font_array`.
2. **Brak interfejsu programistycznego (brak gettera):** Ani `TEXT_IMG`, ani żaden inny widżet nie udostępnia metody pobierającej wyrenderowany tekst do kodu JavaScript (brak API typu `getText()`). Metoda `getProperty` służy wyłącznie do odczytu współrzędnych i właściwości konfiguracyjnych przekazanych przez developera.
3. **Odmienne środowisko (`appType`):** Tarcza zegarka to `appType: "watchface"`, podczas gdy aplikacja użytkowa to `appType: "app"`. Widżety tarczowe oraz mechanizm `data_type` w tym kontekście nie są dostępne dla zwykłych Mini Programów.

---

## 6. Wnioski i konsekwencje dla aplikacji `amazfit-smart-alarm`

1. **Pełna autonomia bazy budzików:**
   Aplikacja `amazfit-smart-alarm` **musi być w 100% samodzielnym menedżerem alarmów**. Użytkownik musi konfigurować godzinę, dni powtarzania oraz okno inteligentnego budzenia (Smart Wake) bezpośrednio wewnątrz naszej aplikacji.
2. **Brak synchronizacji dwukierunkowej z budzikiem Amazfit:**
   Nie ma technicznej możliwości „podpięcia się” pod budziki ustawione w natywnym menu zegarka lub w aplikacji mobilnej Zepp App (w sekcji Alarms zegarka), aby np. monitorować fazę snu na 30 minut przed nadejściem alarmu systemowego.
3. **Prawidłowa implementacja w projekcie:**
   Obecna architektura projektu (`alarm/model.js`, `alarm/repository.js`, `alarm/scheduler.js`) poprawnie wykorzystuje moduł `@zos/alarm` do celów wybudzania własnego ekranu (`page/ring.page`) za pomocą `alarm.set({ url: 'page/ring.page', time: ... })`. Jest to jedyny oficjalny i wspierany wzorzec tworzenia niezależnego budzika na platformie Zepp OS.

---

## 7. Źródła pierwotne i dokumentacja referencyjna

1. **Oficjalna dokumentacja `@zos/alarm`:**
   - [getAllAlarms](https://docs.zepp.com/docs/reference/device-app-api/newAPI/alarm/getAllAlarms/) – opis zakresu zwracanych timerów (*current Mini Program*).
   - [set](https://docs.zepp.com/docs/reference/device-app-api/newAPI/alarm/set/) – parametry rejestracji timera wybudzającego.
   - [cancel](https://docs.zepp.com/docs/reference/device-app-api/newAPI/alarm/cancel/) – anulowanie timera.
2. **Oficjalny indeks modułów i LLM Reference Zepp OS:**
   - `https://docs.zepp.com/llms.txt` – kompleksowa mapa API Zepp OS.
   - `https://docs.zepp.com/llms/@zos-alarm.md` – skonsolidowana specyfikacja modułu `@zos/alarm`.
   - `https://docs.zepp.com/llms/@zos-settings.md` – wykaz funkcji modułu ustawień systemowych.
   - `https://docs.zepp.com/llms/@zos-router.md` – wykaz stałych aplikacji systemowych (`SYSTEM_APP_ALARM`).
3. **Zarządzanie uprawnieniami i architekturą:**
   - [API Permission Control](https://docs.zepp.com/docs/guides/framework/device/permission/) – zasady przydzielania uprawnień.
   - [Mini Program Configuration app.json](https://docs.zepp.com/docs/reference/app-json/) – specyfikacja pól konfiguracyjnych i uprawnień.
   - [System Events Guide](https://docs.zepp.com/docs/guides/framework/device/system-event/) – katalog zdarzeń systemowych Zepp OS v3+.
   - [File System Guide](https://docs.zepp.com/docs/guides/framework/device/fs/) – zasady izolacji piaskownicy systemu plików.
4. **Starsze wersje API (Zepp OS 1.0 / 2.0):**
   - [hmApp.alarmNew](https://docs.zepp.com/docs/1.0/reference/device-app-api/hmApp/alarm/alarmNew/) – legacy API wybudzeń czasowych.
   - [hmApp.alarmCancel](https://docs.zepp.com/docs/1.0/reference/device-app-api/hmApp/alarm/alarmCancel/) – unieważnianie legacy timerów.
5. **Specyfikacja tarczy zegarka (Watchface data types):**
   - [Editable Watchface Specification](https://docs.zepp.com/docs/watchface/api/hmUI/widget/edit_watchface/)
   - [Watchface data_type Reference](https://docs.zepp.com/docs/watchface/api/hmUI/widget/data_type/)
