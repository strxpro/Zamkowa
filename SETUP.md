# Z demo na produkcję

Demo działa bez żadnych kont. Żeby strona przyjmowała prawdziwe zamówienia, potrzebuje kilku kluczy —
każdy to osobny, krótki krok. Kolejność poniżej jest tą, w której warto je robić. Wszystkie nazwy
zmiennych i ich opisy są w [.env.example](.env.example); co jest już podłączone, a czego brakuje,
pokazuje panel → **Połączenia** (`/admin/connect`).

Zasada: **kluczy nie wkleja się do kodu, czatu ani maila** — tylko do ustawień serwera
(Vercel → Settings → Environment Variables) albo lokalnie do pliku `.env.local`.

## Co trzeba mieć

| Do czego | Usługa | Koszt na start |
| --- | --- | --- |
| Hosting strony | Vercel (albo dowolny serwer z Node 20+) | darmowy plan |
| Baza danych i zdjęcia | Supabase | darmowy plan |
| Asystent i powiadomienia | Telegram + klucz AI (Groq lub Gemini) | darmowe |
| E-maile do gości | Resend + domena restauracji | darmowy plan |
| Płatność kartą / BLIK | Stripe | prowizja od transakcji |
| Przypomnienia o stałych porach | GitHub Actions (jest w repozytorium) | darmowe |

## 1. Hosting

1. Vercel → **Add New → Project** → wybierz repozytorium `Zamkowa`. Ustawień budowania nie trzeba zmieniać.
2. W **Environment Variables** wpisz na początek trzy rzeczy:
   - `NEXT_PUBLIC_SITE_URL` — adres strony, np. `https://zamkowaskoczow.pl` (bez ukośnika na końcu),
   - `ADMIN_PASSWORD` — hasło do panelu,
   - `ADMIN_SECRET` — losowy ciąg min. 16 znaków (np. wynik `openssl rand -hex 32`).
3. **Deploy**. Bez `ADMIN_PASSWORD` do panelu na opublikowanej stronie nie da się zalogować — hasło
   `demo` działa wyłącznie lokalnie.

## 2. Baza danych (konieczna na Vercelu)

Bez Supabase dane są w pliku `.data/db.json`. Na własnym komputerze to wystarcza, ale serwery
Vercela nie mają trwałego dysku: zamówienia i zmiany menu znikałyby po każdym uśpieniu serwera.
Do tego każda część strony ma tam własną kopię danych: zamówienie przyjęte przez kasę nie pojawi się
w panelu. Strona śledzenia radzi sobie sama (dopytuje serwer, który przyjął zamówienie), ale to tylko
na pokaz — prawdziwa restauracja potrzebuje bazy.

1. supabase.com → nowy projekt → **SQL Editor** → wklej cały plik [supabase/schema.sql](supabase/schema.sql) → **Run**.
2. Z **Project Settings → API** przepisz do ustawień serwera `SUPABASE_URL` i `SUPABASE_SERVICE_ROLE_KEY`
   (klucz „service_role”, nie „anon”).
3. Żeby przenieść kartę dań i ustawienia: te same dwie wartości wpisz lokalnie do `.env.local`
   i uruchom `npm run db:push`. Jeśli wolisz zacząć bez przykładowych gości: najpierw
   `npm run db:reset -- --empty`, potem `npm run db:push`.
4. Opublikuj stronę ponownie.

Baza ma włączone Row Level Security bez żadnej publicznej reguły — przeglądarka gościa nigdy z nią
nie rozmawia, robi to tylko serwer.

## 3. Telegram i AI

Opis krok po kroku jest w [TELEGRAM.md](TELEGRAM.md). W skrócie: `TELEGRAM_BOT_TOKEN` (od @BotFather),
`ADMIN_TELEGRAM_ID` (bot poda go po `/id`), `GROQ_API_KEY` (rozumienie poleceń i głosówek), a potem
panel → Połączenia → **„Zarejestruj webhook”**.

Bez klucza AI bot obsługuje przyciski i komendy (`/dzis`, `/zamowienia`, `/rezerwacje`, `/menu`),
ale nie rozumie poleceń własnymi słowami ani głosówek.

## 4. E-maile

- **Wychodzące** (potwierdzenia, przypomnienia): `RESEND_API_KEY` i `NOTIFY_FROM` na domenie
  potwierdzonej w Resend. Bez klucza e-maile nie wychodzą — są tylko zapisywane w panelu → Poczta → Wysłane.
- **Przychodzące** (streszczenia i propozycje odpowiedzi): `MAIL_INBOUND_SECRET` i przekierowanie
  skrzynki restauracji — opis w TELEGRAM.md, rozdział „Poczta”.

## 5. Płatności kartą i BLIK-iem

1. Stripe → Developers → API keys → `STRIPE_SECRET_KEY`. Od tej chwili „Karta online” przy zamówieniu
   i napiwki prowadzą na prawdziwą stronę płatności Stripe.
2. Napiwki potwierdzają się webhookiem: Stripe → Developers → Webhooks → adres
   `https://twoja-domena.pl/api/tips/webhook`, zdarzenie `checkout.session.completed`; sekret
   (`whsec_…`) wpisz jako `STRIPE_WEBHOOK_SECRET`. Zamówienia potwierdzają się same po powrocie gościa
   ze strony płatności.
3. Zrób jedną płatność testową kluczem testowym Stripe, zanim wpiszesz klucz produkcyjny.

Gotówka i „karta przy odbiorze” działają bez Stripe.

## 6. Zegar

Przypomnienia o rezerwacjach, ponaglenia „nikt nie przyjął zamówienia” i raporty dnia wysyła strona,
gdy co 10 minut ktoś zapuka pod `/api/cron/tick`. Robi to gotowy plik `.github/workflows/clock.yml` —
wystarczy w GitHubie (Settings → Secrets and variables → Actions) dodać `SITE_URL` i `CRON_SECRET`,
a tę samą wartość `CRON_SECRET` wpisać w ustawieniach serwera.

## 7. Kasa / POS i ekrany

Panel → **Integracje**. Ekran dla obsługi (sala + kuchnia) działa od razu pod tajnym linkiem.
Kasa dostaje własny klucz i dokumentację z tej strony panelu; zmiany menu i godzin trafiają do niej
dopiero po dodatkowym potwierdzeniu.

## Lista przed startem

- [ ] `NEXT_PUBLIC_SITE_URL` ustawiony **przed** drukowaniem kart napiwków i kodów QR (adres jest w kodzie).
- [ ] Panel → Ustawienia → Dane demo → **„Usuń dane demo”**.
- [ ] Karta dań: ceny z listy „Do potwierdzenia” w README, alergeny, zdjęcia dań.
- [ ] Plan sali narysowany w panelu → Sala (obecny układ jest przykładowy).
- [ ] Godziny, strefy i ceny dowozu, minimalna kwota zamówienia.
- [ ] Panel → Opinie → reguły: link do opinii Google (teraz jest wyszukiwanie w Mapach), progi gwiazdek.
- [ ] Regulamin i polityka prywatności: dane firmy (nazwa, NIP, adres) i przegląd prawnika — teksty są wzorem.
- [ ] Obsługa i karty napiwków: prawdziwe osoby, podziały, wydruk kart.
- [ ] Kierowcy: prawdziwe osoby, każdy dostaje swój link (panel → Kierowcy).
- [ ] Jedno zamówienie próbne od początku do końca: strona → panel → kierowca → śledzenie.

## Czego nie dało się sprawdzić w demo

Te części są napisane i przetestowane „na sucho”, ale nie przeszły próby z prawdziwą usługą, bo
wymagają kluczy albo sprzętu, których w demo nie ma. Każdą warto sprawdzić raz po podłączeniu:

- prawdziwa płatność Stripe (karta, BLIK) i webhook napiwków,
- prawdziwy bot w Telegramie, rozumienie poleceń przez AI i rozpoznawanie głosówek,
- wysyłka e-maili przez Resend i odbiór poczty przychodzącej,
- zapis kart NFC z telefonu (działa tylko w Chrome na Androidzie),
- GPS w telefonie kierowcy w trasie (w demo pozycję podawała przeglądarka testowa),
- wyszukiwarka adresów i wyznaczanie trasy po ulicach (OpenStreetMap) — w środowisku testowym te
  serwery były niedostępne, działał wybór adresu pinezką i trasa w linii prostej,
- baza Supabase z prawdziwym projektem (schemat sprawdzony na zwykłym PostgreSQL),
- podłączenie konkretnego programu kasowego.
