# Czym różni się od oryginalnego Animated Background

To repozytorium to wydanie **Extended** wtyczki Animated Background dla Home
Assistant. Klucz dashboardu nadal nazywa się `animated_background:`, więc
istniejącą konfigurację wideo można potraktować jako punkt wyjścia. Zmienia się
sposób instalacji, konfiguracji, renderowania i utrzymania tła.

## W skrócie

| Obszar | Oryginalny Animated Background | Animated Background Extended |
| --- | --- | --- |
| Instalacja | HACS/frontend i ręczna praca w YAML | Frontend plus **dodatek-instalator**, który przygotowuje pliki, automatyzację odświeżania i przykładowe filmy bez terminala i bez wklejania tokena |
| Konfiguracja dashboardu | Ręczna edycja bloku `animated_background:` w YAML | **Dashboard settings** w dodatku edytuje dashboardy w trybie storage przez Home Assistant; zachowuje nieznane klucze, robi kopię i zgłasza konflikt |
| Ustawienia urządzeń | Filtry i konfiguracja filmów na dashboardzie | Nazwane **profile urządzeń** dla encji Browser Mod, grupy Home Assistant albo fragmentu User-Agent, każde z własnym rendererem/ustawieniami Cielo |
| Niebo pogodowe | Brak | Opcjonalne **animowane niebo Cielo** (`renderer: cielo`) rysowane za dashboardem na podstawie encji `weather.*`; bez plików wideo i bez UI karty pogody |
| Wideo w Android WebView | Widoczne wideo/iframe może rysować wbudowaną nakładkę PLAY | Ukryty dekoder 1x1 plus canvas; widoczna powierzchnia nigdy nie jest elementem `<video>` |
| Pierwsza klatka | Mogła startować z czerni albo nieaktualnego kadru | Pierwsza klatka jest przechwytywana przy wczytaniu filmu, zapisywana dla URL-a filmu i od razu pokazywana przy kolejnych startach |
| Cache | Dotychczasowy cache mediów | Wpisy CacheStorage są przycinane do `max_entries`; wpisy kadrów są ograniczone i przypisane do wybranego URL-a |
| Wykrywanie dashboardu | — | Przepisanie 2.0 sterowane zdarzeniami; wybór widoku/grupy/użytkownika/urządzenia jest czysty, a renderer nie stylizuje już całego dokumentu |

Klucze konfiguracji z oryginału zachowują znaczenie: `entity`, `state_url`,
`default_url`, `video_cache`, `refresh_interval`, `refresh_on_update`,
`opacity`, `transparent_panel`, filtry widoków/grup, `included_users` i pozostałe
klucze opisane w projekcie źródłowym.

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

## Co ta implementacja dodaje do potoku wideo

Wtyczka obsługuje `animated_background:`: wybór widoku dashboardu, mapowanie
stanów, filtry użytkowników/urządzeń i odświeżanie. Zamiast ramki iframe z
widocznym `<video>` (która rysuje na Androidzie duży znak PLAY) używa ukrytego
dekodera, renderera canvas oraz własnego potoku kadrów i filmów:

1. **Kadr jest przypisany do URL-a filmu.** Start dashboardu w innym stanie (albo
   po podmianie pliku przez automatyzację) pokazuje pasujący kadr, a nie losową
   starą klatkę.
2. **Kadr jest zapisywany przy starcie, nie tylko w środku odtwarzania.** Ramka
   jest przechwytywana od razu po wczytaniu filmu; losowe próbkowanie w trakcie
   odtwarzania zostało usunięte. Kadr jest zapisywany z URL-em i znacznikiem
   `:selected`.
3. **Zapisany kadr jest używany tylko dla filmu, który jest naprawdę wybrany.**
   Niepasujący kadr nie daje już starej klatki, a czarne tło widać tylko do
   przywrócenia właściwego kadru.
4. **Brak `crossOrigin` przy wczytywaniu kadru.** Filmy z `/local` są
   same-origin; żądanie ich w trybie `no-cors` było zbędnym szumem.
5. **Natywny `<video>` ma 1x1, jest ukryty i bez kontrolek.** Widoczny element
   wideo w Android WebView dostaje nakładkę PLAY; tutaj element służy tylko jako
   dekoder.
6. **Cache jest zarządzany lokalnie.** Wpisy CacheStorage są przycinane do
   `max_entries` (domyślnie 32), a mapa kadrów do 3 wpisów, więc cache nie
   rośnie bez końca.
7. **Opcjonalne animowane niebo Cielo.** `renderer: cielo` rysuje pogodowe tło
   (deszcz, śnieg, chmury, słońce/księżyc, pora dnia) na podstawie encji
   `weather.*` zamiast odtwarzać wideo. Cielo Weather Card 0.1.4 (MIT) jest
   dołączone wyłącznie jako tło: bez UI karty pogody, bez panelu prognozy i bez
   osobnego resource'a. Domyślnym rendererem nadal jest wideo.

## Zachowanie integracji

Kadr pojawia się po wybraniu tła, nie na ekranie startowym całej aplikacji. Przy
włączonym debugowaniu opcja `display_user_agent` wypisuje identyfikator
przeglądarki w konsoli. Filtr użytkowników w widoku lub grupie zastępuje obie
listy użytkowników z dashboardu. Tak samo działa osobny filtr urządzeń. Oba
warunki muszą być spełnione. W obrębie filtra wykluczenia mają pierwszeństwo, a
pusta lista dozwolonych nie dopuszcza nikogo.

## Aktualizacja z oryginalnej wtyczki

- Ładuj **tylko jeden** skrypt Animated Background. Jeśli HACS zainstalował
  oryginalną integrację/wtyczkę, usuń tamten resource przed dodaniem tego.
- **Dodatek-instalator** jest opcjonalny, ale zalecany. Przed zmianą
  `configuration.yaml` i dashboardu robi kopię, a jego ekran **Dashboard
  settings** to konfiguracja bez terminala.
- Dashboardy w trybie storage można edytować w **Dashboard settings**.
  Dashboardy w trybie YAML i wygenerowany automatycznie dashboard domyślny są
  tam tylko do odczytu; użyj **Copy YAML block** i trzymaj je w repozytorium.
- Przed dużą aktualizacją zrób kopię dashboardu. To nadal wydanie
  `2.0.0-beta.2`; po aktualizacji sprawdź sceny wideo, filtry i profile urządzeń
  na każdym tablecie ściennym.

Zobacz [ADDON.md](ADDON.md) (dodatek i konfigurator), [CIELO.pl.md](CIELO.pl.md)
(renderer pogodowy i galeria parametrów) oraz główny [README.pl](../README.pl.md)
(instalacja i rozwiązywanie problemów).
