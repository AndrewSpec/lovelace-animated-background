# Animowane tło Extended dla Home Assistant

**Animated Background Extended dla Home Assistant**: wtyczka do
dashboardów Lovelace z lokalnymi filmami, kadrami pierwszej klatki, rendererem
canvas i opcjonalnym animowanym tłem pogodowym Cielo (bez plików wideo).
Zachowuje znaną składnię konfiguracji `animated_background:`. Dwa szczegóły
renderera wideo są najważniejsze na tabletach:

- **Brak wielkiego znaku PLAY na Androidzie.** Wideo tła nie jest już widocznym
  elementem `<video>`, więc WebView nie ma gdzie narysować swojej nakładki.
- **Kadr zamiast czerni.** Pierwsza klatka wideo jest raz renderowana,
  zapisywana w przeglądarce i pokazywana od razu przy każdym kolejnym
  uruchomieniu. Właściwy film włącza się dopiero, gdy jest gotowy.

![Animowane tło wideo za dashboardem Home Assistant](docs/images/dashboard-preview.png)

*Zrzut z prawdziwej instancji Home Assistant z ukrytego dashboardu testowego;
ukryto osobiste elementy paska bocznego i imiona. Klip to lokalne wideo Flixel.*

Filmy leżą na hoście Home Assistant (`/config/www/animated-background`) i są
serwowane z `/local/...`. Cotygodniowa automatyzacja odświeża je, więc
przeglądarka nie pobiera ich ponownie z internetu.

Ta gałąź zawiera wydanie **2.0.0-beta.2** integracji Lovelace. Zmiany opisuje
[CHANGELOG.md](CHANGELOG.md), a historię projektu i korektę opisu wersji 1.6.0
znajdziesz w [NOTICE.md](NOTICE.md).

## Co nowego w 2.0

Wersja **2.0.0-beta.2** to przepisana integracja Lovelace, która zachowuje
dotychczasową konfigurację `animated_background:` i cache mediów:

- Wykrywanie dashboardu, reguły widoków/grup/użytkowników/urządzeń i wybór sceny
  są sterowane zdarzeniami i czyste; renderer nie stylizuje już całego
  dokumentu, aby pokazać kadr.
- Każda sesja wideo ma własny dekoder i callbacki klatek. Ten sam dekoder tworzy
  kadr pierwszej klatki, także dla starszych filmów w cache, które nie miały
  podglądu.
- Trwające pobierania są współdzielone między sesjami, a pasujący kadr jest
  pokazywany dopiero po wybraniu sceny przez dashboard.
- `display_user_agent` wypisuje identyfikator przeglądarki w konsoli, gdy
  debugowanie jest włączone.
- Cielo nadal jest opcjonalnym animowanym niebem (`renderer: cielo`). W trybie
  `auto` tablety dotykowe zaczynają od `lite`, a watchdog może zejść do
  nieruchomej klatki. Udokumentowano obie lokalne zmiany `lite` i dołączone
  licencje MIT.
- Dotychczasowa konfiguracja wideo, cache i filtry widoków/grup działają dalej.
  To beta: przed stabilnym wydaniem sprawdź dashboardy po aktualizacji.

## Co dodaje ta implementacja

Wtyczka obsługuje konfigurację
`animated_background:`: wybór widoku dashboardu, mapowanie stanów, filtry
użytkowników/urządzeń i odświeżanie. Zamiast ramki iframe z widocznym
`<video>` (która rysuje na Androidzie duży znak PLAY) używa ukrytego
dekodera, renderera canvas oraz własnego potoku kadrów i filmów:

1. **Kadr jest przypisany do URL-a filmu.** Start dashboardu w innym stanie (albo
   po podmianie pliku przez automatyzację) pokazuje pasujący kadr, a nie losową
   starą klatkę.
2. **Kadr jest zapisywany przy starcie, nie tylko w środku odtwarzania.** Ramka
   jest przechwytywana od razu po wczytaniu filmu; losowe próbkowanie w trakcie
   odtwarzania zostało usunięte. Kadr jest zapisywany z URL-em i znacznikiem
   `:selected`.
3. **Zapisany kadr jest używany tylko dla filmu, który jest naprawdę wybrany.**
   Niepasujący kadr nie daje już starej klatki, a czarne tło jest widoczne tylko
   do momentu przywrócenia właściwego kadru.
4. **Brak `crossOrigin` przy wczytywaniu kadru.** Filmy z `/local` są
   same-origin; żądanie ich w trybie `no-cors` było zbędnym szumem.
5. **Natywny `<video>` ma 1x1, jest ukryty i bez kontrolek.** Widoczny element
   wideo w WebView Androida dostaje nakładkę PLAY; tutaj element służy tylko jako
   dekoder.
6. **Cache jest zarządzany lokalnie.** Wpisy CacheStorage są przycinane do
   `max_entries` (domyślnie 32), a mapa kadrów do 3 wpisów, więc cache nie
   rośnie bez końca.
7. **Opcjonalne animowane niebo Cielo.** `renderer: cielo` rysuje pogodowe tło
   (deszcz, śnieg, chmury, słońce/księżyc, pora dnia) na podstawie encji
   `weather.*` zamiast odtwarzać wideo. Cielo Weather Card 0.1.4 (MIT) jest
   dołączone wyłącznie jako tło: bez UI karty pogody, bez panelu prognozy i bez
   osobnego resource'a. Domyślnym rendererem nadal jest wideo.

Klucze konfiguracji, takie jak `entity`, `state_url`, filmy zależne od stanu,
`video_cache` i `transparent_panel`, zachowują swoje pierwotne znaczenie dla
zgodności.

### Zachowanie integracji

Kadr pojawia się po wybraniu tła, nie na ekranie startowym całej aplikacji.
Przy włączonym debugowaniu opcja `display_user_agent` wypisuje identyfikator
przeglądarki w konsoli. Filtr użytkowników w widoku lub grupie zastępuje obie
listy użytkowników z dashboardu. Tak samo działa osobny filtr urządzeń.
Oba warunki muszą być spełnione. W obrębie filtra wykluczenia mają pierwszeństwo,
a pusta lista dozwolonych nie dopuszcza nikogo.

## Wymagania

- Home Assistant OS lub Supervised (dodatek potrzebuje katalogu konfiguracji).
- Dodatek **Animated Background Extended Installer** do instalacji bez terminala
  (zalecane) albo **Terminal & SSH** dla instalatora z linii poleceń.
- Tablety z Androidem działają; poprawka PLAY była tworzona pod WebView Lenovo
  TB125FU używanego w salonie.
- Może być załadowany tylko jeden skrypt Animated Background. Jeśli HACS
  zainstalował oryginalną integrację/wtyczkę, usuń tamten resource albo nie
  dodawaj tego.

## Instalacja bez terminala (zalecana)

To najkrótsza droga i **nie wymaga** długotrwałego tokena ani wklejania komendy.

### 1. Dodaj frontend

Użyj plakietki Marketplace poniżej (albo HACS w starszych instalacjach).
Instaluje wtyczkę dashboardu i sama dodaje zasób Lovelace.

[![Otwórz ten projekt w Marketplace na swojej instancji Home Assistant.](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=AndrewSpec&repository=lovelace-animated-background&category=plugin)

Trwa zgłoszenie do katalogu Marketplace
([hacs/default#16166](https://github.com/hacs/default/pull/16166)) i czeka na
recenzję. Do czasu scalenia plakietka doda repozytorium jako własne. Po dodaniu
do katalogu wystarczy wpisać **Animated Background Extended**.

### 2. Dodaj dodatek-instalator

[![Otwórz repozytorium dodatków w swojej instancji Home Assistant.](https://my.home-assistant.io/badges/supervisor_add_addon_repository.svg)](https://my.home-assistant.io/redirect/supervisor_add_addon_repository/?repository_url=https%3A%2F%2Fgithub.com%2FAndrewSpec%2Flovelace-animated-background)

1. Otwórz **Ustawienia → Dodatki → Sklep z dodatkami**.
2. Menu z trzema kropkami → **Repozytoria**, dodaj
   `https://github.com/AndrewSpec/lovelace-animated-background` i zamknij.
3. Zainstaluj **Animated Background Extended Installer** i kliknij **Start**.
4. Otwórz **Animated Background** w menu bocznym (panel dodatku) i naciśnij
   **Run setup / repair**.
5. W tym samym panelu użyj sekcji **Dashboard settings**: wybierz dashboard,
   edytuj `animated_background` i naciśnij **Save to dashboard**. Dashboardy w
   trybie storage możesz edytować tutaj; dashboardy w trybie YAML oraz
   wygenerowany automatycznie dashboard domyślny są tylko do odczytu i mają
   zamiast tego przycisk **Copy YAML block**. Po zapisie odśwież Lovelace.

Dodatek działa wewnątrz Home Assistant, więc ma już token API Supervisora i
prawo zapisu do `/config`. Kopiuje pliki pomocnicze, dopisuje
`shell_command.animated_background_update_video` do `configuration.yaml` (z kopią
z datą), tworzy cotygodniową automatyzację i pobiera przykładowe filmy. Token nie
jest nigdzie wklejany.

Ten sam panel może później ponownie pobrać filmy albo naprawić konfigurację.
**Dashboard settings** zachowuje widoki, grupy, filtry i klucze, których nie
pokazuje, tworzy kopię dashboardu przed zapisem i zgłasza konflikt, jeśli
dashboard zmienił się w międzyczasie (naciśnij **Reload** i sprawdź blok).
Pole encji pogody to lista rozwijana z encjami `weather.*` z Home Assistant,
a mapowanie stanów korzysta z listy rozwijanej ze stałą listą stanów pogody z
`addon/assets/weather-states.json`. Jak to działa, opcje i uwagi o
bezpieczeństwie: [`docs/ADDON.md`](docs/ADDON.md).

### 3. Dodaj blok dashboardu

Jeśli **Dashboard settings** zapisał blok za Ciebie, pomiń ten krok. Dla
dashboardów w trybie YAML, instalacji ręcznych albo jeśli wolisz YAML, wklej blok
`animated_background:` z [`haos/lovelace.yaml`](haos/lovelace.yaml) na
**głównym poziomie** surowej konfiguracji dashboardu (nie wewnątrz widoku) i
zmień `entity` na encję, która wybiera film. Odśwież dashboard.

## Instalacja przez terminal (starsza metoda)

Jeśli wolisz Terminal & SSH, komenda jest teraz bezpieczna bez tokena, gdy
dodatek jest obecny. Wykrywa `SUPERVISOR_TOKEN` i woła API Supervisora
bezpośrednio:

```bash
curl -fsSL https://raw.githubusercontent.com/AndrewSpec/lovelace-animated-background/main/install.sh | bash
```

Poza dodatkiem Terminal & SSH (np. zwykła powłoka na hoście HA) podaj token
długotrwały jawnie:

```bash
curl -fsSL https://raw.githubusercontent.com/AndrewSpec/lovelace-animated-background/main/install.sh \
  | bash -s -- --token "$HA_TOKEN"
```

Token wygenerujesz w **Profil → Bezpieczeństwo → Długotrwałe tokeny dostępu**
jako administrator. Jest używany raz i nie jest zapisywany.

Instalator jest idempotentny: kolejne uruchomienie nie dubluje wpisu
`shell_command` i nie pobiera ponownie aktualnych filmów.

| Opcja | Znaczenie |
| --- | --- |
| `--token TOKEN` | Token, gdy `SUPERVISOR_TOKEN` jest niedostępny |
| `--url URL` | Adres Home Assistant (domyślnie `http://homeassistant:8123`) |
| `--no-js` | Pomiń kopiowanie frontendu (Marketplace/HACS) |
| `--no-videos` | Nie pobieraj filmów teraz |
| `--no-yaml` | Nie edytuj `configuration.yaml`; wypisz snippet |
| `--no-rest` | Nie twórz automatyzacji automatycznie |
| `--skip-ha-check` | Pomiń `ha core check` po edycji YAML |
| `--dry-run` | Pokaż, co by się stało, nic nie zapisuj |
| `-y` | Nie pytaj o potwierdzenie |

## HACS (starszy Home Assistant)

[![Otwórz HACS w swojej instancji Home Assistant.](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=AndrewSpec&repository=lovelace-animated-background&category=plugin)

1. Otwórz HACS, z menu z trzema kropkami dodaj
   `https://github.com/AndrewSpec/lovelace-animated-background` jako
   repozytorium własne kategorii **Frontend** (Lovelace).
2. Zainstaluj **Animated Background Extended** i pozwól HACS dodać zasób.
3. Wykonaj [krok 2](#2-dodaj-dodatek-instalator); dodatek instaluje backend i
   nie rusza frontendu zarządzanego przez HACS.

Jeśli HACS dodał zasób, nie dodawaj ręcznego zasobu z kolejnej sekcji.

## Instalacja ręczna

1. Skopiuj `dist/animated-background.js` do
   `/config/www/animated-background/animated-background.js`.
2. Dodaj resource **Ustawienia > Dashboardy > Zasoby**:
   `/local/animated-background/animated-background.js` jako **moduł JavaScript**.
3. Dodaj wpis z
   [`haos/configuration-snippet.yaml`](haos/configuration-snippet.yaml) do
   `configuration.yaml` i przeładuj **Narzędzia deweloperskie > Akcje >
   `shell_command.reload`**.
4. Skopiuj `haos/update_videos.sh` i `haos/sources.json` do
   `/config/animated-background-haos/` i uruchom
   `sh /config/animated-background-haos/update_videos.sh all`.
5. Zaimportuj [`haos/automation.yaml`](haos/automation.yaml) w **Ustawienia >
   Automatyzacje > Importuj** albo wklej w edytorze YAML.
6. Wklej blok `animated_background:` z [`haos/lovelace.yaml`](haos/lovelace.yaml)
   do surowej konfiguracji dashboardu (poziom główny, nie wewnątrz widoku) i
   zmień `entity` na encję, która wybiera film.

## Konfiguracja dashboardu

Konfiguracja znajduje się pod kluczem najwyższego poziomu
`animated_background:` w dashboardzie (surowa konfiguracja), a nie w widoku
ani w karcie. Nie ma integracji ani usługi backendowej:

```yaml
animated_background:
  entity: weather.home
  default_url: /local/animated-background/ypy8bw9fgw1zv2b4htp2.hd.mp4
  transparent_panel: true
  video_cache:
    enabled: true
    refresh_hours: 24
    max_entries: 32
  state_url:
    clear-night: /local/animated-background/<id>.hd.mp4
    cloudy: /local/animated-background/<id>.hd.mp4
```

`entity` wybiera stan; `state_url` mapuje stany na pliki; `default_url` jest
używany dla nieznanych stanów. `transparent_panel: true` ustawia przezroczyste tło nagłówka i paska narzędzi. Blok obsługuje też klucze
`included_users`, `views` i `groups`; ich kształt YAML jest zgodny
z oryginalnym formatem Animated Background.

### Profile urządzeń (tablet, telefon, przeglądarka)

W **Dashboard settings** lista **Device profile** zaczyna się od **Default (all devices)**. Default przechowuje ustawienia najwyższego poziomu i wspólne adresy URL wideo; jest używany przez każde urządzenie bez pasującego profilu. Naciśnij **Add profile**, podaj nazwę oraz opcjonalnie wybierz encję **Device / group** i/lub wpisz **User-Agent match** (np. `iPad` lub `SM-S928B`), a następnie edytuj formularz. Lista urządzeń pochodzi z encji przeglądarek **Browser Mod** oraz grup Home Assistant; grupa pasuje, gdy encja bieżącej przeglądarki Browser Mod jest jej członkiem (także w zagnieżdżonych grupach). Profil zapisuje wszystkie ustawienia dostępne w konfiguratorze (renderer, jakość i efekty Cielo, cache wideo, odświeżanie, flagę enabled, przezroczystość itd.) poza adresami URL wideo, które zawsze zostają w Default. Lista pozwala przełączać i edytować profile; wybór jest zapisywany jako lista `device_profiles` w dashboardzie:

```yaml
animated_background:
  # Ustawienia Default i wspólne default_url / state_url ...
  device_profiles:
    - name: Tablet
      device: group.tablets   # opcjonalnie; albo encja przeglądarki Browser Mod
      match: iPad             # opcjonalnie; nadal używane, gdy brak encji
      settings:
        renderer: cielo
        entity: weather.home
        quality: lite
        max_fps: 24
        animations: false
```

W czasie działania dopasowanie celu profilu sprawdzane jest w kolejności: bezpośrednia encja przeglądarki Browser Mod (najbardziej szczegółowa), członkostwo w skonfigurowanej grupie Home Assistant, a na końcu podciąg `match` (bez rozróżniania wielkości liter) w user agencie przeglądarki (wygrywa najdłuższy). Role są rozwiązywane ze stanów `hass`, a dla Browser Mod z encji przeglądarki udostępnianych przez Browser Mod w bieżącej przeglądarce; jeśli Browser Mod nie jest dostępny lub przeglądarka nie jest w nim zarejestrowana, profil nadal pasuje przez `match`. Urządzenie bez dopasowania używa Default. Pasujący profil to kompletny snapshot: brakujące w `settings` klucze korzystają z domyślnych wartości aplikacji, a nie z Default, natomiast `default_url` i `state_url` zawsze pochodzą z Default. `views`, `groups`, filtry użytkowników/urządzeń ani samo `device_profiles` nie mogą być nadpisywane w profilu. Profil wymaga `device` i/lub `match`; bez żadnego z nich zapis zostanie odrzucony.

### Animowane niebo Cielo zamiast wideo (opcjonalnie)

Ustaw `renderer: cielo` i wskaż `entity` jako encję `weather.*`. Niebo rysuje
się na kanwie WebGL na cały viewport za dashboardem i reaguje na bieżące warunki,
położenie słońca/księżyca oraz porę dnia. Nie potrzebujesz plików wideo ani
wpisów `state_url`:

```yaml
animated_background:
  renderer: cielo
  entity: weather.home
  transparent_panel: true
  quality: auto
  animations: true
  scenery: mountains
  parallax: true
```

- `quality`: `auto` (domyślnie, dopasowuje się do urządzenia), `lite`, `low`,
  `medium`, `high` lub `cinema`. W przeglądarce z renderowaniem software `auto`
  przechodzi w nieruchomą klatkę. Z `auto` tablety dotykowe zaczynają od `lite`
  (ćwierć rozdzielczości, DPR 1x, 12 kroków shadera, 15 fps), a watchdog nadal
  może zejść do nieruchomej klatki, gdy urządzenie nie wyrabia. Po starcie ma
  12 s okresu rozbiegu, żeby chwilowe zacięcia ładowania nie zatrzymały
  animacji; jeśli mimo to przejdzie w nieruchomą klatkę, po 20 s ponawia
  animację. Lepiej zostawić `auto` niż wpinać `lite` na stałe, bo wybrana
  jakość wyłącza ten mechanizm.
  Na słabym tablecie warto też wyłączyć autoodtwarzanie YouTube i zamienić
  stale działające kafle kamer na migawki — kilka równoczesnych dekoderów
  wideo zwykle obciąża urządzenie bardziej niż samo tło.
- `animations: false` rysuje nieruchome niebo; `parallax: false` wyłącza
  parallax za kursorem.
- `scenery`: `mountains`, `hills`, `none`, `lake`, `coast`, `dunes`, `forest`,
  `city`, `arctic`, `canyon` lub `savanna`. Każda scena ma do czterech warstw
  sylwetki i powierzchnię pierwszego planu; pogoda, pora dnia i wybrana pora
  roku barwią warstwy (czapy śnieżne, okna miasta nocą, jesienne liście, zimowy
  szron).
- `rain_intensity`, `snow_intensity`, `hail_intensity`: `auto` (domyślnie,
  zgodnie z pogodą), `off`, `light`, `medium` lub `heavy`. Poziom ogranicza
  intensywność wynikającą z pogody i zmniejsza liczbę warstw cząstek
  rysowanych przez shader (deszcz i śnieg: off 0, light 1, medium 2, heavy 3
  warstwy; grad maksymalnie 2 warstwy). Na wolnym tablecie `light` lub `off`
  dla deszczu to najtańszy sposób odciążenia rysowania bez wpisywania na
  stałe `quality`.
- `max_fps`: ogranicza liczbę klatek wybranego poziomu `quality` (1–60). Brak
  wartości oznacza limit presetu (np. 15 fps dla `lite`). Niższa wartość mniej
  obciąża urządzenie, ale wygląda mniej płynnie.
- Efekty atmosferyczne i sceniczne (wszystkie opcjonalne): `aurora`, `puddles`
  i `mist` przyjmują `auto` (domyślnie), `off`, `light`, `medium` lub `heavy`;
  `meteors`, `rainbow`, `halo`, `birds`, `window_drops` (domyślnie `off`),
  `wind_effects`, `snow_cover` i `heat_shimmer` przyjmują `auto` lub `off`;
  `season` przyjmuje `auto` (domyślnie, z daty i półkuli), `off`, `spring`,
  `summer`, `autumn` lub `winter`. Efekty automatyczne pojawiają się tylko gdy
  pogoda, położenie słońca i temperatura na to pozwalają (zorza w mroźne
  bezchmurne noce, tęcza przy niskim słońcu i deszczu, halo w cienkiej chmurze
  lub mgle, jesienne liście jesienią itd.). Poziom ogranicza automatyczną
  intensywność; `off` całkowicie usuwa efekt. Niższe poziomy `quality` rysują
  mniej efektów, a `animations: false` nadal oddaje jedną kompletną klatkę.
- Klucze wideo (`default_url`, `state_url`, `video_cache`, `refresh_interval`)
  są w tym trybie ignorowane. `transparent_panel`, `opacity` oraz filtry
  widoków/grup/użytkowników/urządzeń nadal działają.
- Gdy encja jest niedostępna albo nie jest typu `weather.*`, tło znika zamiast
  pokazywać zepsutą kartę.

Cielo Weather Card jest dołączone w `vendor/cielo/` (MIT); szczegóły w
`vendor/cielo/NOTICE.md`. Udostępniamy wyłącznie tło, nie kartę pogody. Dawna
konfiguracja wideo działa bez zmian, a powrót to usunięcie `renderer: cielo`
i przywrócenie kluczy wideo. Gotowy przykład jest w
[`haos/lovelace-cielo.yaml`](haos/lovelace-cielo.yaml).

### Cielo w akcji

Nagrane na prawdziwej instancji Home Assistant z ukrytego dashboardu testowego,
z ukrytymi osobistymi elementami paska bocznego. Stan pogody i zegar były
ustawione na potrzeby demonstracji; karty to zwykłe karty Lovelace.

| Częściowe zachmurzenie · dzień · góry | Bezchmurna noc · wzgórza |
| --- | --- |
| ![Cielo: częściowe zachmurzenie w dzień nad górami](docs/images/cielo-day.gif) | ![Cielo: bezchmurna noc nad wzgórzami](docs/images/cielo-night.gif) |
| Ulewny deszcz · góry | Śnieg · wzgórza |
| ![Cielo: ulewny deszcz nad górami](docs/images/cielo-rain.gif) | ![Cielo: śnieg nad wzgórzami](docs/images/cielo-snow.gif) |

## Jak działają lokalne filmy

- Pliki nazywają się `<video-id>.hd.mp4`, gdzie `<video-id>` to 20-znakowy
  identyfikator z `haos/sources.json`.
- Są serwowane pod `/local/animated-background/<video-id>.hd.mp4`.
- `update_videos.sh` pobiera przez `curl --fail --location`, odrzuca pliki
  mniejsze niż 32 bajty i bez boxa `ftyp`, zapisuje do pliku `.part` i zmienia
  nazwę dopiero, gdy zawartość jest poprawna. Nieudane odświeżenie zostawia
  poprzedni plik, więc chwilowy brak internetu nie psuje tła.
- Automatyzacja działa **w każdą niedzielę o 04:15** i sprawdza wszystkie 23
  identyfikatory. Używa `If-Modified-Since`, więc niezmienione pliki zwracają
  304 i nie są pobierane ponownie.
- Po każdym udanym pobraniu, a także przed rozpoczęciem odświeżania,
  `update_videos.sh` atomowo przepisuje
  `www/animated-background/downloaded.txt` z id filmów obecnych na dysku.
  Frontend czyta ten manifest i automatycznie podmienia każdy skonfigurowany
  adres CDN Flixel (`https://cdn.flixel.com/flixel/<id>.hd.mp4`) na
  `/local/animated-background/<id>.hd.mp4`; zapisana konfiguracja dashboardu
  zachowuje pierwotny URL, więc niepobrany film nadal leci z CDN.
- Aby dodać film, dopisz jego id do `sources.json`, uruchom
  `sh /config/animated-background-haos/update_videos.sh <id>` i wskaż lokalny
  URL w karcie.
- W sekcji **Dashboard settings** dodatku dashboard bez skonfigurowanego źródła
  wideo dostaje podpowiedziane domyślne mapowanie z `sources.json`:
  `default_url` oraz `state_url` dla każdego stanu pogody. Adresy i przypisania
  do pogody można dowolnie zmieniać, a **Save** zapisuje dopiero formularz;
  samo otwarcie niczego nie pisze.

## Tablet z Androidem: pierwszy start

Znak PLAY pochodzi z natywnego elementu mediów. Ten plugin go usuwa, ale kadr
istnieje dopiero po pierwszym udanym przechwyceniu klatki:

1. Wymuś zatrzymanie aplikacji **Home Assistant** (nie tylko zamknij).
2. Otwórz dashboard i pozwól filmowi zagrać przez kilka sekund.
3. Odśwież. Kadr powinien pojawić się od razu, a film po chwili.
4. Jeśli po wyczyszczeniu danych WebView kadru brakuje, powtórz krok 2.

Pierwsza klatka jest renderowana do 1920 px jako JPEG (jakość 0.92 lub 0.86,
gdy data URL przekracza 1 mln znaków). Jeden kadr to zwykle 80-200 kB
localStorage; plugin trzyma 3 ostre kadry i 32 filmy w cache, więc rozmiar jest
ograniczony.

## Automatyzacja

To zwykła automatyzacja Home Assistant, więc jest widoczna, edytowalna i ma
ślady:

```yaml
triggers:
  - trigger: time
    at: "04:15:00"
conditions:
  - condition: time
    weekday: [sun]
actions:
  - repeat:
      for_each: [<23 ids>]
      sequence:
        - action: shell_command.animated_background_update_video
          data:
            video_id: "{{ repeat.item }}"
          response_variable: result
        - if:
            - condition: template
              value_template: "{{ result.returncode != 0 }}"
          then:
            - action: system_log.write
              ...
```

Błędy trafiają do **Ustawienia > System > Logi** (logger
`animated_background.download`) i nigdy nie podmieniają działającego pliku.

## Rozwiązywanie problemów

| Objaw | Przyczyna / rozwiązanie |
| --- | --- |
| PLAY nadal jest | Załadowane są dwa skrypty (HACS + ten) albo aplikacja nie została wymuszenie zatrzymana. Sprawdź stronę Zasobów. |
| Czarny ekran na starcie | Nie zapisano jeszcze kadru; otwórz dashboard raz i pozwól filmowi zagrać. |
| 404 dla `/local/animated-background/...` | Filmy nie zostały pobrane albo `/config/www` to nie `/local`. Uruchom downloader i sprawdź `http://<ha>:8123/local/animated-background/<id>.hd.mp4`. |
| Filmy się nie odświeżają | Sprawdź ślad automatyzacji i wpis w Logach `animated_background.download`. Uruchom shell command ręcznie w Narzędziach deweloperskich. |
| Brak usługi `shell_command` | Przeładuj `shell_command` albo zrestartuj Home Assistant. |
| Cache rośnie | `video_cache.max_entries` domyślnie 32; zmniejsz, jeśli tablet ma mało miejsca. |

## Pliki

```
dist/animated-background.js          frontend (resource Lovelace)
haos/install.sh                      instalator wywoływany przez install.sh
haos/update_videos.sh                downloader lokalnych filmów
haos/sources.json                    domyślne id, grupy stanów, 23 id
haos/lovelace.yaml                   przykładowa konfiguracja karty
haos/automation.yaml                 cotygodniowa automatyzacja
haos/configuration-snippet.yaml      wpis shell_command
haos/tests/                          testy instalatora
addon/                               dodatek-instalator (panel ingress)
addon/server.py                      UI dodatku i uruchamianie setupu
addon/settings.py                    klient ustawień dashboardu (WebSocket API)
addon/web/                           frontend ustawień dashboardu
repository.yaml                      repozytorium dodatków Home Assistant
tests/                               testy frontendu (node --test)
install.sh                           jednolinijkowy downloader
```

## Rozwój

```bash
node tools/build.mjs
tools/sync-addon-assets.sh
node --test tests/*.test.cjs
python3 -m unittest discover -s haos/tests -v
python3 -m unittest discover -s addon/tests -v
tools/sync-addon-assets.sh --check
node --check dist/animated-background.js
bash -n haos/install.sh install.sh addon/run.sh
shellcheck haos/install.sh install.sh haos/update_videos.sh addon/run.sh
```

Frontend jest budowany z modułów w `src/` oraz dołączonych modułów
Cielo z `vendor/cielo/` do `dist/animated-background.js` przez
`tools/build.mjs`; przed commitem zmian w `src/` uruchom build. Dodatek kopiuje
ten sam plik przez `tools/sync-addon-assets.sh`.

## Podziękowania i licencja

- Zgodność konfiguracji i inspiracja:
  [Villhellm/lovelace-animated-background](https://github.com/Villhellm/lovelace-animated-background)
  i [rbogdanov/lovelace-animated-background](https://github.com/rbogdanov/lovelace-animated-background).
- Licencja MIT: [LICENSE](LICENSE). Informacje o starszych wersjach: [NOTICE.md](NOTICE.md).
- Cielo Weather Card 0.1.4 (MIT) Fabia Scarparo jest dołączona w
  `vendor/cielo/`; licencja i notice znajdują się w `vendor/cielo/LICENSE`
  i `vendor/cielo/NOTICE.md`.
- Przykładowe filmy są hostowane na CDN flixel i nie są częścią
  tego repozytorium; instalator pobiera je w czasie działania.
