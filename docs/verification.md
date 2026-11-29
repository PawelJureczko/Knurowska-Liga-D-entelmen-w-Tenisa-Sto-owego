# Weryfikacja pierwszej wersji

Sprawdzono 29 listopada 2026 lokalnie w rzeczywistym runtime Cloudflare workerd, z izolowaną bazą D1 i Durable Object. Dane oznaczone „Test:” na zrzutach są wyłącznie lokalnymi fixtures. Produkcja nie ma automatycznego seedowania.

## Wyniki

- TypeScript frontend i backend: PASS (`npm run check`).
- Testy ELO i haseł: PASS, 28 testów (`npm test`).
- Integracja: PASS, 37 sprawdzeń (`npm run test:integration`). Skrypt tworzy świeżą lokalną bazę, uruchamia Worker i usuwa własną bazę po zakończeniu.
- Build produkcyjny: PASS (`npm run build`).
- GitHub Actions: PASS, [pierwsze uruchomienie CI](https://github.com/PawelJureczko/Knurowska-Liga-D-entelmen-w-Tenisa-Sto-owego/actions/runs/46266006019) zakończone sukcesem.
- Instalacja npm: 0 zgłoszonych podatności w momencie instalacji.
- RWD: PASS, wszystkie 5 widoków przy 320, 390, 768 i 1280 px, szerokość dokumentu równa szerokości viewportu w 20 sprawdzeniach.

## API

Testy obejmują: brak dostępu bez logowania, bootstrap tylko raz, błędne hasło, logowanie w runtime, konta zakładane tylko przez admina, zmianę hasła tymczasowego przed dostępem do danych, reset hasła i unieważnianie sesji, natychmiastowe odebranie dostępu, brak możliwości wyłączenia jedynego admina, tworzenie spotkań przez zawodnika, wpis dowolnej pary, odrzucenie gry ze sobą i niedokończonego seta, idempotencję i konflikt klucza, cztery równoczesne wpisy z różnymi pozycjami, CSRF Origin, uprawnienia edycji/anulowania, historyczne ELO obejmujące trzeciego gracza, poprawkę i anulowanie starego seta, anulowanie spotkania, audyt, eksport bez sekretów, `no-store` oraz limit prób logowania.

## Kliknięcia w przeglądarce

| Element | Zaobserwowany rezultat |
| --- | --- |
| Logowanie kontem testowym | Otwiera prywatny ranking |
| Ranking, Spotkania, Wyniki, Moja forma, Zarządzanie | Każdy przycisk otwiera właściwy widok, przełączenie wraca na początek strony |
| Dodaj set | Otwiera dialog z wyborem spotkania, dwóch graczy i punktów |
| Wynik 11:10 | Widoczna walidacja, brak zapisu |
| Wynik 11:9 | Podgląd +16 / -16 dla graczy z 1000 ELO |
| Zapisz i dodaj kolejny | Zapisuje set, czyści punkty i zachowuje parę |
| Zapisz set | Zamyka dialog i aktualizuje ranking oraz ostatnie wyniki |
| Nowe spotkanie | Formularz zapisuje nazwę, datę i miejsce, spotkanie pojawia się na liście |
| Edytuj spotkanie | Zmiana miejsca widoczna po zapisie |
| Szukaj spotkania | Zawęża listę, niepasująca nazwa daje stan pusty |
| Pokaż wyniki / Ukryj wyniki | Rozwija i zwija sety spotkania |
| Edytuj set | Wynik 11:9 zmieniono na 11:8; późniejsza zmiana ELO przeliczyła się z +21,8 na +21,7 |
| Anuluj set, Wróć | Wyświetla konsekwencje anulowania, Wróć zamyka potwierdzenie |
| Filtr zawodnika | Trzeci gracz bez setów daje prawidłowy stan pusty |
| Moja forma | Statystyki, rzeczywisty wykres ELO i bilans bezpośredni |
| Dodaj zawodnika i Reset hasła | Otwierają właściwe formularze |
| Wygeneruj hasło | Wypełnia hasło tymczasowe losowym ciągiem |
| Pokaż historię zmian | Pokazuje ostatnie 100 operacji z autorami |
| Pobierz dane JSON | Przeglądarka pobrała plik `knurowska-liga-2026-11-29.json` |
| Tab w dialogu | Fokus przechodzi na wybór spotkania, widoczny obrys |
| Escape w dialogu | Dialog znika, fokus wraca do Dodaj set |
| Odśwież dane | Zleca odczyt API z sygnalizacją ładowania |

Operacje tworzenia/resetu/zmiany haseł i blokady konta są dodatkowo weryfikowane testami API. W GUI oglądano formularze; nie zmieniano rzeczywistych danych uwierzytelniających właściciela.

## Antislop Delivery Gate

### Hard Gate

- R-02 PASS: wyszukiwanie nie wykazało zakazanego znaku w treści aplikacji.
- R-03 PASS: 20 pomiarów szerokości wszystkich widoków; dialog przy 320 px ma 296 px; brak poziomego overflow.
- R-17 PASS: wszystkie liczby rankingu pochodzą z bazy lub jawnej reguły 1000 ELO.
- R-18 PASS: brak testimonials, fikcyjnych rekomendacji i fotografii ludzi.
- R-23 PASS: kierunek i nawigacja wynikają z ustaleń; nazwa jako tekst i monogram, awatary to inicjały.
- R-24 PASS: pięć pozycji nawigacji ma działające widoki.
- R-25 PASS: 16 par kolorów obliczono wzorem WCAG; np. tekst 14,83:1, opis 6,41:1, przycisk 8,33:1; granica inputu 4,43:1 przekracza wymagane 3:1.
- R-26 PASS: zachowania formularzy, nawigacji, filtrów i eksportu są opisane w tabeli; uprawnienia i skutki zmian obejmują testy API.
- R-27 PASS: zaobserwowano odczyt początkowy, pustą historię, puste filtry i błąd walidacji; awaria API ma ponowienie, formularz zachowuje niezapisany set.
- R-28 PASS: aplikacja nie zawiera FAQ.
- R-32 PASS: natywne kontrolki, widoczny fokus, Tab i Escape sprawdzone w dialogu, fokus wraca do przycisku otwierającego.
- R-33 PASS: zachowania zapisano bezpośrednio w źródłach; formatter zmienia jedynie formatowanie.
- R-34 PASS: dostępny jest jeden, wybrany przez właściciela ciemny motyw.
- R-35 PASS: build, testy runtime i udokumentowane kliknięcia; zrzuty z rzeczywistej aplikacji.
- R-36 PASS: brak wymyślonych twierdzeń o bezpieczeństwie, zgodności i wydajności w UI.
- R-37 PASS: użyto kierunku właściciela i jawnych diali 2/2/1, opisanych w ui-decisions.md.
- R-38 PASS: produkcja bez danych przykładowych; fixtures na zrzutach oznaczone „Test:”.

### Purpose Gate

- R-01, R-04, R-06, R-07, R-08, R-09 PASS: uzasadnienia kolorów, typografii, ikon i motywu stołu zapisano w ui-decisions.md; brak dekoracyjnych strzałek i badge'ów marketingowych.
- R-10, R-12, R-13, R-14 PASS: brak szkła i poświat; cień wyłącznie na dialogu i powiadomieniu; grupowanie wynika z treści, nie z szablonu funkcji.

### Liveliness i jakość

- Liveliness PASS: ENERGY 2 / RHYTHM 2 / MOTION 1, jeden pomarańczowy akcent czynności, sportowa typografia i treść dotycząca wyłącznie ligi.
- C-1 PASS: każda główna decyzja ma uzasadnienie w ui-decisions.md.
- C-2 PASS: akcje UI powiązane z rzeczywistym API, z kontrolą uprawnień na serwerze.
- C-3 PASS: struktura wynika z rankingu, spotkań i setów uzgodnionych z właścicielem.
- C-4 PASS: stany i rozmiary sprawdzone jak wyżej; natywne okna, focus-visible i prefers-reduced-motion.
- C-5 PASS: dane i obrazy pochodzą z działającego lokalnego środowiska, bez udawanej produkcji.
- R-05, R-11, R-15, R-16, R-20, R-21, R-29, R-30, R-31 PASS: wspólne tokeny CSS, dwa promienie elementów/okien, jeden motyw, fonty lokalne i uzasadnienia decyzji.

## Granice weryfikacji

Publikacja na koncie Cloudflare właściciela zakończona sukcesem: [działająca aplikacja](https://knurowska-liga.jureczko-pawel.workers.dev). Zastosowano migrację nowej bazy D1 i uruchomiono SQLite Durable Object. Potwierdzono HTTP 200 strony i API sesji, HTTP 401 prywatnego rankingu bez logowania, `no-store` API, nagłówki CSP i DENY, manifest, ikony PNG oraz Service Worker. Produkcja nie zawiera fixtures. Pierwsze konto administratora zakłada właściciel, samodzielnie wybierając swoje dane uwierzytelniające.

Nie wykonano fizycznej instalacji na iOS/Androidzie. Manifest, ikony PNG, Service Worker i obsługa instalacji są w kodzie. Zachowanie systemowej klawiatury telefonu i instalację PWA należy potwierdzić na urządzeniu. Testy lokalne nie są pomiarem produkcyjnych limitów i opóźnień Cloudflare.

## Podgląd

Zrzuty zawierają wyłącznie lokalne dane testowe:

![Ranking na komputerze](ranking-desktop.jpg)

![Ranking na telefonie](ranking-mobile.jpg)
