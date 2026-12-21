# Animowane niebo Cielo — opis parametrów

Cielo to opcjonalny renderer tła sterowany pogodą. Rysuje panoramiczne niebo
WebGL za dashboardem i podąża za encją `weather.*` z Home Assistant: stanem
pogody, zachmurzeniem, opadami, wiatrem, temperaturą, wilgotnością, pozycją
słońca/księżyca i zegarem. Nie rysuje karty prognozy i nie wymaga `state_url`,
`default_url` ani plików wideo.

Galeria poniżej jest nagrana z testowego dashboardu **Cielo Preview**
(`cielo-preview`) na prawdziwej instancji Home Assistant. Pogoda i zegar były
ustawiane dla każdego klipu; karty są ukryte, a mała etykieta jest dodawana
tylko podczas nagrywania. Szczegóły w sekcji [Jak nagrywano](#jak-nagrywano).

## Włącz Cielo

### Z dodatku (bez YAML)

Otwórz panel dodatku **Animated Background** → **Dashboard settings** → wybierz
dashboard w trybie storage → ustaw **Renderer** na **Cielo** → wskaż encję
pogody i opcjonalnie jakość, scenerię, intensywności, efekty i profile
urządzeń → **Save to dashboard** → odśwież Lovelace.

Dodatek sam zapisze blok `animated_background:`, zachowa ukryte klucze, zrobi
kopię dashboardu i zgłosi konflikt, gdy w międzyczasie coś się zmieni. Dashboardy
w trybie YAML są tam tylko do odczytu; użyj **Copy YAML block**.

### Odpowiednik YAML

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

`renderer` przyjmuje `video` (domyślnie) albo `cielo`. Bez poprawnej encji
`weather.*` niebo zostanie usunięte; dashboard nie zostanie z uszkodzoną kartą.

## Parametry

| Klucz | Dozwolone wartości | Domyślnie | Co zmienia |
| --- | --- | --- | --- |
| `entity` | encja `weather.*` | — | Stan pogody, chmury, opady, wiatr, temperaturę, wilgotność i pozycję słońca/księżyca |
| `quality` | `auto`, `lite`, `low`, `medium`, `high`, `cinema` | `auto` | Skalę renderu, kroki shadera, limit FPS i liczbę warstw efektów |
| `animations` | `true`, `false` | `true` | `false` rysuje jedną pełną nieruchomą klatkę nieba |
| `parallax` | `true`, `false` | `true` | Ruch głębi od kursora; niedostępny w rendererze tła |
| `scenery` | `mountains`, `hills`, `none`, `lake`, `coast`, `dunes`, `forest`, `city`, `arctic`, `canyon`, `savanna` | `mountains` | Warstwy sylwetek i powierzchnię pierwszego planu |
| `rain_intensity` | `auto`, `off`, `light`, `medium`, `heavy` | `auto` | Ogranicza deszcz z pogody i liczbę warstw deszczu |
| `snow_intensity` | `auto`, `off`, `light`, `medium`, `heavy` | `auto` | Ogranicza śnieg i jego warstwy |
| `hail_intensity` | `auto`, `off`, `light`, `medium`, `heavy` | `auto` | Ogranicza grad (maksymalnie dwie warstwy) |
| `max_fps` | `1`–`60` | zależnie od jakości | Limit klatek wybranej jakości |
| `aurora` | `auto`, `off`, `light`, `medium`, `heavy` | `auto` | Zorze na mroźną, bezchmurną noc |
| `puddles` | `auto`, `off`, `light`, `medium`, `heavy` | `auto` | Mokre odbicia po deszczu |
| `mist` | `auto`, `off`, `light`, `medium`, `heavy` | `auto` | Niska mgła |
| `meteors` | `auto`, `off` | `auto` | Spadające gwiazdy na bezchmurnym niebie |
| `rainbow` | `auto`, `off` | `auto` | Tęcza przy niskim słońcu i deszczu; Jest subtelna, bo mokra pogoda podnosi też zachmurzenie |
| `halo` | `auto`, `off` | `auto` | Halo słoneczne/księżycowe w cienkiej chmurze lub mgle |
| `birds` | `auto`, `off` | `auto` | Sylwetki ptaków za dnia |
| `window_drops` | `auto`, `off` | `off` | Krople deszczu na „szybie” |
| `season` | `auto`, `off`, `spring`, `summer`, `autumn`, `winter` | `auto` | Liście, czapy śnieżne, szron i barwę sezonu wg daty i półkuli |
| `wind_effects` | `auto`, `off` | `auto` | Silniejszy ruch chmur i roślinności przy wietrze |
| `snow_cover` | `auto`, `off` | `auto` | Śnieg na ziemi i scenerii |
| `heat_shimmer` | `auto`, `off` | `auto` | Falujące powietrze przy horyzoncie w gorącym słońcu |

Efekty automatyczne pojawiają się tylko wtedy, gdy pogoda, pozycja słońca i
temperatura są wiarygodne. Poziom ogranicza automatyczną ilość; `off` usuwa
efekt. Galeria wymusza poziom albo odpowiednią scenerię, żeby parametr był
widoczny w krótkim klipie.

### Poziomy jakości

| Tier | Skala wewnętrzna | Kroki shadera | Limit FPS | Warstwy efektów | Uwagi |
| --- | --- | --- | --- | --- | --- |
| `lite` | 0.25 | 12 | 15 fps | 1 | Start tabletu dotykowego; ćwierć rozdzielczości |
| `low` | 0.34 | 16 | 24 fps | 2 | Najtańszy płynny tier |
| `medium` | 0.5 | 26 | 30 fps | 3 | Pół rozdzielczości |
| `high` | 0.72 | 40 | 60 fps | 4 | Domyślny desktop, gdy `auto` pozwala |
| `cinema` | 1 | 48 | 30 fps | 5 | Wymaga WebGL2 i renderera sprzętowego; dodaje teksturę chmur i światła |

`auto` dostosowuje się do urządzenia. Na tabletach dotykowych zaczyna od `lite`;
w przeglądarce z renderowaniem programowym schodzi do nieruchomej klatki. Po
starcie ma 12 s rozgrzewki, zanim watchdog obniży jakość, i ponawia animację po
20 s, jeśli nadal wróciła do nieruchomej klatki. Przypięty tier wyłącza ten
mechanizm.

## Galeria

### Scenerie

Wszystkie jedenaście wartości `scenery`, w kolejności: mountains, hills, none,
lake, coast, dunes, forest, city, arctic, canyon, savanna. Pogoda: częściowe
zachmurzenie, dzień.

![Galeria parametru scenery Cielo](images/cielo/scenery.gif)

### Efekty

Każdy klip poniżej ustawia jeden efekt jawnie, żeby parametr był widoczny;
normalnie zostaw `auto`, chyba że chcesz wymusić albo wyłączyć efekt.

**Aurora** — `aurora: heavy` na arktycznej bezchmurnej nocy. Przyjmuje
`auto|off|light|medium|heavy`; druga kurtyna wymaga jakości wyższej niż `lite`.

![Cielo aurora heavy](images/cielo/effect-aurora.gif)

**Meteory** — `meteors: auto` na bezchmurnym niebie. Przyjmuje `auto|off`;
dodatkowe warstwy meteorów pojawiają się na `high` i `cinema`.

![Cielo meteors](images/cielo/effect-meteors.gif)

**Tęcza** — `rainbow: auto` przy niskim słońcu i deszczu. Mokra pogoda podnosi
zachmurzenie, więc tęcza jest celowo subtelna i najłatwiej ją dostrzec w
przerwach między chmurami.

![Cielo rainbow](images/cielo/effect-rainbow.gif)

**Halo** — `halo: auto` w cienkiej chmurze. Przyjmuje `auto|off`.

![Cielo halo](images/cielo/effect-halo.gif)

**Ptaki** — `birds: auto` w słoneczny dzień. Przyjmuje `auto|off`.

![Cielo birds](images/cielo/effect-birds.gif)

**Kałuże** — `puddles: heavy` w deszczowej scenerii miasta. Przyjmuje
`auto|off|light|medium|heavy`.

![Cielo puddles heavy](images/cielo/effect-puddles.gif)

**Krople na szybie** — `window_drops: auto` w deszczowym lesie. Domyślnie `off`;
przyjmuje `auto|off`.

![Cielo window drops](images/cielo/effect-window-drops.gif)

**Mgła** — `mist: heavy` we mgle. Przyjmuje `auto|off|light|medium|heavy`.

![Cielo mist heavy](images/cielo/effect-mist.gif)

**Pory roku** — cztery wymuszone pory w lesie: wiosna, lato, jesień, zima.
Przyjmuje `auto|off|spring|summer|autumn|winter`.

![Galeria pór roku Cielo](images/cielo/effect-season.gif)

**Efekt wiatru** — `wind_effects: auto` przy silnym wietrze na sawannie.
Przyjmuje `auto|off`.

![Cielo wind effects](images/cielo/effect-wind.gif)

**Pokrywa śnieżna** — `snow_cover: auto` w śnieżnym krajobrazie wzgórz.
Przyjmuje `auto|off`.

![Cielo snow cover](images/cielo/effect-snow-cover.gif)

**Falujące powietrze** — `heat_shimmer: auto` w gorącym słońcu w kanionie.
Przyjmuje `auto|off`.

![Cielo heat shimmer](images/cielo/effect-heat-shimmer.gif)

### Intensywność opadów

Każdy klip przechodzi przez `off`, `light`, `medium`, `heavy`. Poziom ogranicza
zarówno ilość cząstek, jak i liczbę ocenianych warstw.

**Deszcz**

![Cielo rain intensity](images/cielo/intensity-rain.gif)

**Śnieg**

![Cielo snow intensity](images/cielo/intensity-snow.gif)

**Grad**

![Cielo hail intensity](images/cielo/intensity-hail.gif)

### Jakość

Ta sama nocna scena (wzgórza, zorza heavy, meteory, parallax wyłączony) w
jakościach `lite`, `low`, `medium`, `high` i `cinema`. Niższe tiery zmniejszają
rozdzielczość, kroki shadera i warstwy efektów; `cinema` dodaje przebieg tekstury
chmur i światła, jeśli jest obsługiwany.

> W tym nagraniu przeglądarka używa programowego WebGL, więc żądany
> `cinema` spada do `high`. Na obsługiwanej przeglądarce z GPU/WebGL2 `cinema`
> rysuje dodatkowe przejścia chmur i światła.

![Galeria jakości Cielo](images/cielo/quality.gif)

## Jak nagrywano

- **Testowy dashboard:** `Cielo Preview` (`cielo-preview`), ukryty w pasku
  bocznym, z jednym widokiem `cielo`. Osobny dashboard testowy, niezależny od
  głównego dashboardu i od dashboardu testowego wideo.
- **Deterministyczny stan:** skrypt nagrywający wstrzykuje do sesji przeglądarki
  stałą pogodę i zegar dla każdego klipu. Na obrazie nie ma osobistych encji ani
  imion; karty Lovelace są ukryte, żeby niebo wypełniło kadr.
- **Etykiety:** etykieta w rogu to nakładka skryptu nagrywającego, a nie element
  UI Cielo.
- **Format:** GIF 640×360, 5 fps, paleta 96 kolorów. Niska liczba klatek wynika
  z programowego WebGL na maszynie nagrywającej, nie z Cielo. Oczekiwania dla
  prawdziwych urządzeń opisuje tabela jakości.
- **Ponowne nagranie:** zainstaluj zależności Node (albo użyj środowiska build),
  potem uruchom:

  ```bash
  HA_URL=http://homeassistant.local:8123 \
  HA_TOKEN_FILE=../.ha-credentials/access-token \
  CIELO_ENTITY=weather.home \
  node tools/capture-cielo-gifs.mjs
  ```

  Skrypt tworzy ukryty dashboard `cielo-preview`, gdy go brakuje, a potem
  aktualizuje jego widok demonstracyjny i nagrywa klipy do `docs/images/cielo/`.
  Wymaga tokena administratora z prawem edycji dashboardów i zostawia
  `cielo-preview` do wglądu. Ustaw `ONLY=scenery`, żeby nagrać tylko galerię
  scenerii, `ONLY=effect-meteors` dla jednego klipu, albo `STILL=1`, żeby
  zapisać statyczne PNG do diagnostyki.

Szczegóły dodatku są w [ADDON.md](ADDON.md), a różnice względem oryginalnej
wtyczki i zmiany 2.0 w [DIFFERENCES.pl.md](DIFFERENCES.pl.md).
