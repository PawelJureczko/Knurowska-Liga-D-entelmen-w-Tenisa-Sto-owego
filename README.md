# Knurowska Liga Dżentelmenów Tenisa Stołowego

Prywatna liga z rankingiem ELO. React + TypeScript, Cloudflare Workers, D1 i jeden SQLite Durable Object. Interfejs po polsku, projektowany na telefon, instalowany jako PWA.

Adres wdrożenia: [knurowska-liga.jureczko-pawel.workers.dev](https://knurowska-liga.jureczko-pawel.workers.dev). Ranking i wyniki wymagają logowania. Pierwszy administrator zakłada konto przez formularz z prywatnym kluczem uruchomienia, przechowywanym lokalnie poza Gitem.

## Funkcje

- Login i hasło. Tylko administrator zakłada konta. Zawodnik zmienia hasło tymczasowe przy pierwszym logowaniu; administrator może je zresetować.
- Ranking i wyniki dostępne wyłącznie po zalogowaniu. Każdy zawodnik tworzy spotkania i dodaje sety dowolnej pary.
- Sety do 11 z przewagą dwóch punktów, dowolna liczba setów w spotkaniu. Wynik jest sprawdzany również na serwerze.
- Administrator edytuje i anuluje wyniki oraz spotkania. Autor może też cofnąć ostatni zapisany set przez minutę; serwer sprawdza autora, czas oraz kolejność. Anulowanie jest logiczne, a korekty trafiają do dziennika zmian.
- Sesje pokazują proponowaną parę, odpoczywających, kolejną sugerowaną parę oraz bilans, zmiany ELO i wyniki. Podsumowanie można pobrać jako grafikę lub udostępnić, jeśli urządzenie na to pozwala.
- Każdy zalogowany może oznaczyć pauzę uczestnika sesji. Pauza wpływa na podpowiedź pary, ale można ręcznie wybrać dowolnych uczestników. Formularz pokazuje trzy ostatnie sety wybranej pary oraz pozwala zapisać wynik i otworzyć rewanż.
- Terminarz pozwala zalogowanym graczom proponować przyszłe terminy i deklarować obecność. Nie wysyła powiadomień i nie zmienia wyników. Autor lub administrator może anulować propozycję.
- Sesja może opcjonalnie mieć tabelę mini turnieju, wyzwania i oś czasu. Mini turniej sumuje wygrane sety sesji; przy remisie liczy mniej porażek, a potem nazwisko. Każdy set nadal wpływa na ciągły ranking ELO.
- Zawodnik może zmienić własny pseudonim i kolor awatara. Ranking pokazuje rewanż miesiąca; profil zawiera statystyki punktowe.
- Profil pokazuje historię pozycji przeliczoną wśród obecnie aktywnych zawodników. Strona rankingu podsumowuje bieżący tydzień (od poniedziałku) lub miesiąc i pozwala pobrać albo udostępnić grafikę.
- Administrator może ustawić ogłoszenie widoczne po zalogowaniu i pobrać aktualne wyniki do CSV; plik CSV jest przeznaczony do odczytu, a nie przywracania bazy.
- Ciągły ranking ELO, profile, porównanie ELO i bezpośrednich wyników dwóch zawodników, ligowe rekordy i odznaczenia, historia i filtry. Rekordy są obliczane z aktywnych wyników.
- Starsze wyniki automatycznie przeliczają późniejsze ELO. Żądania mają klucze idempotencji, aby ponowienie nie dodawało drugiego seta.
- Eksport danych bez haseł i sesji. Wyłączenie konta lub reset hasła natychmiast unieważnia jego sesje.
- Panel administratora pamięta na danym urządzeniu datę rozpoczęcia pobierania eksportu i przypomina o nim po 30 dniach. Eksport JSON nie jest pełną kopią do automatycznego odtworzenia bazy ani haseł; odtwarzanie D1 wymaga osobnej kopii bazy.

## Uruchomienie lokalne

Wymagany Node.js 24 i npm.

```sh
npm ci
npm run dev
```

Skrypt generuje losowy `SETUP_TOKEN` w ignorowanym pliku `.dev.vars`, buduje aplikację, jeśli nie ma `dist`, stosuje migracje lokalnej bazy i uruchamia Vite (`http://127.0.0.1:5173`) z API na porcie 8787. Przy pierwszym wejściu utwórz administratora, podając klucz z `.dev.vars`. Klucz nie jest hasłem do konta i po utworzeniu administratora nie pozwala zakładać następnych kont.

Lokalna baza jest niezależna od produkcyjnej. Produkcja startuje bez użytkowników, spotkań i wyników. Dane testowe nie są automatycznie publikowane.

## Sprawdzenie

```sh
npm run check
npm test
npm run build
npm run test:integration
```

Testy integracyjne automatycznie uruchamiają osobny lokalny Worker i świeżą bazę, sprawdzają API, a następnie usuwają wyłącznie utworzony przez siebie katalog testowy. Wymagają istniejącego `dist` i pliku `.dev.vars` z lokalnym `SETUP_TOKEN`. Nigdy nie działają na publicznym adresie ani zdalnej bazie. GitHub Actions wykonuje ten sam zestaw.

## Wdrożenie na Cloudflare Free

Potrzebne jest własne konto Cloudflare. Nie włączaj planu Workers Paid. Darmowe plany mają limity; po ich osiągnięciu operacje mogą być blokowane. Sam kod nie aktywuje płatnych usług.

1. Zaloguj CLI i utwórz bazę:

   ```sh
   npx wrangler login
   npx wrangler d1 create league-db
   ```

2. Skopiuj otrzymane `database_id` do `wrangler.jsonc`. Konfiguracja w repozytorium jest już przypięta do bazy ligi na koncie właściciela; przy instalacji na innym koncie użyj własnego ID. W konfiguracji zostaw `new_sqlite_classes`: ten typ Durable Object jest dostępny na Free.

3. Wygeneruj długi losowy klucz uruchomienia i ustaw go jako sekret (CLI prosi o wartość na stdin):

   ```sh
   npx wrangler secret put SETUP_TOKEN
   ```

4. Zastosuj migracje i opublikuj:

   ```sh
   npm run db:remote
   npm run deploy
   ```

5. Otwórz adres HTTPS zwrócony przez Wrangler. Utwórz konto administratora, używając klucza uruchomienia. Następnie dodaj rzeczywistych zawodników w zakładce Zarządzanie. Przekaż im indywidualne hasła tymczasowe poza aplikacją.

6. Po zakończeniu konfiguracji usuń niepotrzebny już sekret:

   ```sh
   npx wrangler secret delete SETUP_TOKEN
   ```

Adres w `workers.dev` jest przeznaczony m.in. do osobistych i hobbystycznych projektów i nie wymaga kupowania domeny. Własną domenę można podłączyć później. Baza jest dostępna wyłącznie przez binding backendu. Hasła i klucze nigdy nie trafiają do repozytorium ani kodu frontendu.

## ELO i kolejność

Wszyscy zaczynają z 1000 punktów, `K = 32`.

```text
E_A = 1 / (1 + 10 ^ ((R_B - R_A) / 400))
M = 1 + min(0.5, (abs(punkty_A - punkty_B) - 2) / 18)
delta_A = 32 * M * (wynik_A - E_A)
delta_B = -delta_A
```

`wynik_A` wynosi 1 dla zwycięstwa, 0 dla porażki. Dla dwóch graczy z 1000 ELO wynik 11:9 daje ±16, 11:5 daje ±19,56, a 11:0 daje ±24. Wynik 14:12 ma taki sam mnożnik jak 11:9. Premia za różnicę jest wariantem uzgodnionym dla tej ligi, nie oficjalnym regulaminem rankingowym.

Spotkania sortujemy po dacie i godzinie rozegrania, a przy remisie po dacie utworzenia i ID. W spotkaniu obowiązuje kolejność dopisywania setów (`position`). Set dopisany do starego spotkania trafia na jego koniec, przed późniejszymi spotkaniami. Jeżeli ważna jest wcześniejsza kolejność, administrator może poprawić dane setów na odpowiednich pozycjach. Daty w bazie zapisujemy w UTC, a formularz i prezentacja korzystają z lokalnej strefy przeglądarki.

Źródłem prawdy są sety, nie zapisane salda punktów. Ranking odtwarzamy na serwerze ze wszystkich aktywnych wyników, dzięki czemu anulowanie i korekta nie pozostawiają nieaktualnego ELO. Jeden Durable Object szereguje operacje ligi. Zapis wyniku, historia zmian i klucz idempotencji trafiają do jednego atomowego batcha D1.

## Hasła i bezpieczeństwo

Hasła: PBKDF2-HMAC-SHA256, 600 000 iteracji, 16 bajtów losowej soli, 32 bajty klucza, wersjonowany format. Biblioteka `@noble/hashes` oblicza KDF w Durable Object, omijając ograniczenie liczby iteracji natywnego PBKDF2 workerd i limit CPU zwykłego Workera. Nie obniżamy liczby iteracji dla dopasowania do Free. Durable Object ma domyślny limit 30 sekund CPU, a na Free osobne limity czasu i liczby żądań.

Sesja ma losowy token 256-bitowy. Baza przechowuje tylko jego SHA-256; cookie jest HttpOnly, SameSite=Strict i Secure na HTTPS. Sesja wygasa po 30 dniach. API nie jest cache'owane, Service Worker nie zapisuje danych ligi. Zmiany wymagają JSON i przechodzą kontrolę Origin. Logowanie ma trwały limit prób dla loginu i IP. Prywatnych danych nie należy przesyłać przez HTTP poza localhost.

Formularz niezapisanego seta jest przechowywany w `sessionStorage` i usuwany po zapisie lub wylogowaniu. Nie ma automatycznej synchronizacji zapisów offline: serwer musi potwierdzić każdy wynik. Nie zapisujemy haseł w pamięci przeglądarki.

## Instalacja na telefonie

Na Androidzie: menu przeglądarki → Zainstaluj aplikację / Dodaj do ekranu głównego. Jeśli przeglądarka udostępnia prompt, panel boczny na komputerze pokazuje przycisk instalacji. Na iPhonie: Safari → Udostępnij → Dodaj do ekranu początkowego. Produkcja musi działać po HTTPS. Ikona to tekstowy monogram nazwy ligi.

## Kopie danych

Eksport JSON w Zarządzaniu służy do archiwizacji i analizy. Nie zawiera haseł ani sesji i nie zastępuje pełnej kopii bazy. Pełny backup:

```sh
npx wrangler d1 export league-db --remote --output .local/league-backup.sql
```

Utwórz wcześniej katalog `.local`. Plik SQL zawiera też hashe haseł, więc przechowuj go prywatnie. Nie commituj kopii. Przywracanie wykonuj najpierw do nowej bazy i zweryfikuj przed przełączeniem `database_id`. D1 Free udostępnia również Time Travel w oknie 7 dni.

## Kalendarium turniejów

Cron od poniedziałku do czwartku o 05:00 UTC sprawdza kolejne grupy źródeł: publiczne wpisy Śląskiego Związku Tenisa Stołowego, Śląskiego TKKF oraz MOSiR-ów w Knurowie, Łaziskach Górnych, Żorach, Mikołowie i Radzionkowie, a także terminarz PingPong.pl (dostępny przez HTTP). Terminarz jest analizowany bez AI; Workers AI analizuje najwyżej dwa nowe lub zmienione wpisy podczas jednego sprawdzenia, a więc łącznie najwyżej osiem w tygodniu. To ograniczony zestaw źródeł i nie obejmuje wszystkich turniejów w województwie. Automatyczna analiza może również pominąć wydarzenie; źródło należy sprawdzić przed wyjazdem. Status ostatniego sprawdzenia widać w kalendarium.

Przycisk udziału informuje pozostałych zalogowanych graczy, ale nie zapisuje do organizatora. Plik ICS zawiera wydarzenie całodniowe: godzinę i zasady zgłoszenia trzeba sprawdzić u organizatora. Workers AI ma darmowy limit dobowy współdzielony z pozostałymi aplikacjami na koncie; po jego przekroczeniu na planie Free kolejne wywołania zakończą się błędem do odnowienia limitu.

## Dokumentacja

- [Decyzje interfejsu](docs/ui-decisions.md)
- [Weryfikacja](docs/verification.md)

Oficjalne limity: [Workers](https://developers.cloudflare.com/workers/platform/pricing/), [D1](https://developers.cloudflare.com/d1/platform/pricing/), [Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/). Limity i dostępność darmowych usług mogą ulec zmianie.
