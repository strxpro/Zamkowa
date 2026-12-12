# Asystent Zamkowej w Telegramie

Piszesz albo nagrywasz głosówkę — strona zmienia się od ręki, bez programisty i bez ponownego
publikowania. Ten sam asystent czyta pocztę restauracji, streszcza ją i podsuwa gotowe odpowiedzi,
a o stałych porach sam przypomina o tym, co ważne.

Spis treści: [Podłączenie](#1-podłączenie-5-minut) · [Jak rozmawiać](#2-jak-rozmawiać) ·
[Przyciski](#3-przyciski-pod-powiadomieniami) · [Komendy](#4-komendy) · [Poczta](#5-poczta) ·
[Zegar](#6-zegar-przypomnienia-i-raporty) · [Gdy coś nie działa](#7-gdy-coś-nie-działa)

---

## 1. Podłączenie (5 minut)

Wszystkie ustawienia wpisujesz w jednym miejscu: lokalnie w pliku `.env.local` (wzór: `.env.example`),
a na opublikowanej stronie w ustawieniach serwera (np. Vercel → Settings → Environment Variables).
Po każdej zmianie na serwerze opublikuj stronę ponownie.

1. **Załóż bota.** W Telegramie napisz do **@BotFather** → `/newbot` → podaj nazwę (np. „Zamkowa
   asystent”) i login kończący się na `bot`. Dostaniesz token — wklej go jako `TELEGRAM_BOT_TOKEN`.
2. **Powiedz botowi, kim jesteś.** Otwórz swojego bota, naciśnij **Start** i wyślij `/id`. Odpowie
   numerem rozmowy — wklej go jako `ADMIN_TELEGRAM_ID`. Kilka osób (np. Ty i kierowniczka sali):
   numery po przecinku. Każdy inny dostanie tylko uprzejmą odmowę ze swoim numerem.
3. **Dodaj klucz AI.** Najprościej darmowy **Groq**: console.groq.com → API Keys → wklej jako
   `GROQ_API_KEY`. Ten sam klucz rozpoznaje głosówki. Bez klucza bot obsługuje przyciski i komendy,
   ale nie rozumie poleceń pisanych własnymi słowami.
4. **Włącz odbieranie wiadomości.**
   - Opublikowana strona: panel → **Połączenia** → **„Zarejestruj webhook”** (albo `npm run bot:webhook`).
   - Na swoim komputerze: `npm run dev:all` — uruchamia stronę i bota razem. (Jeśli strona już działa:
     `npm run bot:dev` w drugim oknie.) Po takich próbach kliknij „Zarejestruj webhook” jeszcze raz,
     bo tryb lokalny wyłącza webhook.
5. **Sprawdź.** Panel → Połączenia → **„Wyślij testową wiadomość na Telegram”**. Potem napisz do bota `/start`.

Na tej samej stronie panelu jest lista wszystkiego, co podłączone (zielona kropka) i czego brakuje
(żółta kropka + jedna linijka, co zrobić), oraz **symulator**: wpisujesz zdanie i widzisz odpowiedź
asystenta i plan zmian bez Telegrama.

---

## 2. Jak rozmawiać

Mów normalnie, jak do kierownika zmiany. Nie musisz znać żadnych formułek.

| Chcesz… | Powiedz albo napisz |
| --- | --- |
| zmienić cenę | „Margherita trzydziestka na 34, czterdziestka na 50” · „Wszystkie burgery o 2 zł w górę” |
| wyłączyć / włączyć danie | „Nie ma dziś carbonary” · „Carbonara wróciła” |
| poprawić opis, nazwę, oznaczenia | „W Capricciosie dopisz karczochy” · „Oznacz Mexicanę jako ostrą” |
| dodać / usunąć danie | „Dodaj do makaronów tagliatelle z truflą za 46 zł” · „Usuń z karty pizzę z gruszką” |
| ustawić danie dnia | „Dziś polecamy Prosciutto” |
| zmienić zdjęcie dania | wyślij zdjęcie z podpisem „to jest Capricciosa” (bez podpisu bot zapyta, do czego je wstawić) |
| zmienić godziny | „W poniedziałki otwieramy o 11” · „Jutro zamykamy o 18, mamy imprezę” · „W Wigilię nieczynne” |
| powiesić baner na stronie | „Baner: kuchnia dziś do 20:00” · „Zdejmij baner” |
| wstrzymać dostawy | „Wstrzymaj dostawy, kierowca wraca za godzinę” · „Wznów dostawy” · „Dolicz 20 minut do dostaw” |
| wyłączyć rezerwacje online | „Wyłącz rezerwacje online” |
| zmienić tekst na stronie | „Zmień hasło na stronie głównej na: Pizza pod zamkiem” |
| zająć się zamówieniem | „Przyjmij 318 na 45 minut” · „318 gotowe” · „Co mamy otwarte?” |
| zaznaczyć stolik | „Stolik 5 zajęty na półtorej godziny” · „Stolik 5 wolny” |
| wpisać rezerwację z telefonu | „Rezerwacja na sobotę, 19:00, 6 osób, Kowalski, 600 100 200” |
| potwierdzić / odwołać rezerwację | „Potwierdź ZK-4821” · „Odwołaj rezerwację Kowalskiego” |
| odpowiedzieć na opinię | „Odpowiedz na opinię pani Anny: dziękujemy i zapraszamy ponownie” · „Opublikuj tę opinię” |
| zapytać o dzień | „Ile dziś zamówień?” · „Kto ma rezerwację na 19?” · „Ile napiwków do wypłaty?” |

### Najpierw plan, potem ✅

Zanim cokolwiek zmieni w **menu, godzinach, tekstach, banerze, opiniach albo wyśle e-mail**, asystent
pokazuje krótki plan i trzy przyciski:

- **✅ Zrób** — wprowadza zmianę, strona jest zaktualizowana od razu (po polsku, angielsku i włosku);
- **✏️ Popraw** — mówisz, co inaczej, i dostajesz nowy plan;
- **❌ Anuluj** — nic się nie zmienia.

Po zmianie pojawia się **↩️ Cofnij** (to samo co `/cofnij`): przywraca stan sprzed ostatniej zmiany, do 24 godzin.
Nie cofa się tylko tego, o czym gość już wie: statusów zamówień i rezerwacji oraz wysłanych e-maili.

**Od razu, bez pytania** robi tylko zwykłe operacje dnia: status zamówienia („318 gotowe”),
stan stolika, listy. Anulowanie zamówienia albo rezerwacji zawsze wymaga potwierdzenia.

Jeśli do strony podłączona jest kasa (POS), zmiana menu lub godzin trafi do niej dopiero po
jeszcze jednym ✅ — bot zapyta o to osobno.

### Głosówki

Po nagraniu bot najpierw pokaże kursywą, co usłyszał. Jeśli przekręcił nazwę dania albo liczbę —
po prostu kliknij ❌ albo ✏️ i powiedz jeszcze raz. Nazwy dań i numery zamówień zna z karty, więc
zwykle trafia.

---

## 3. Przyciski pod powiadomieniami

Każde powiadomienie ma przyciski — nie trzeba nic pisać.

- **Nowe zamówienie** → ✅ Przyjmij → wybierasz czas (30 / 45 / 60 / 90 min) → klient od razu widzi
  godzinę na swoim ekranie. Potem kolejno: 👨‍🍳 W kuchni → 🍽 Gotowe → 🛵 W drodze → 🏁 Dostarczone
  (przy odbiorze osobistym: 🥡 Odebrane). ❌ Odrzuć pyta jeszcze raz, zanim anuluje.
- **Rezerwacja** → ✅ Potwierdź / ❌ Odmów; w dniu wizyty 🪑 Są przy stoliku / 🚫 Nie przyszli,
  a na koniec ✅ Wyszli — zwolnij stolik.
- **Opinia** → ✅ Opublikuj / 🙈 Ukryj / 💬 Odpowiedz. Po „Odpowiedz” następna wiadomość (tekst albo
  głosówka) staje się odpowiedzią; ✨ **Wygładź** poprawi ją językowo, zanim trafi na stronę.
- **E-mail** → ✉️ Wyślij odpowiedź / ✏️ Popraw / 🗄 Bez odpowiedzi (więcej niżej).
- **Kasa** → ✅ Wyślij / ❌ Nie wysyłaj.

Wiadomość po kliknięciu zmienia się i pokazuje wynik, więc zawsze widać, co zostało zrobione.

---

## 4. Komendy

| Komenda | Co robi |
| --- | --- |
| `/dzis` | dzień w skrócie: zamówienia i obrót, rezerwacje, co czeka na decyzję, napiwki |
| `/zamowienia` | otwarte zamówienia, każde z przyciskami następnego kroku |
| `/rezerwacje` | rezerwacje na dziś i jutro, prośby czekające na potwierdzenie |
| `/menu` | karta z cenami, wyłączone dania oznaczone 🚫 |
| `/cofnij` | cofa ostatnią zmianę (do 24 godzin) |
| `/id` | numer tej rozmowy (do `ADMIN_TELEGRAM_ID`) |
| `/pomoc` | przykłady poleceń |

---

## 5. Poczta

### Jak to działa

1. E-mail do restauracji trafia na stronę (jak go przekierować — niżej).
2. AI pisze **streszczenie w dwóch zdaniach**, rozpoznaje temat (rezerwacja, zamówienie, catering,
   impreza, reklamacja, praca, dostawca, spam) i przygotowuje **odpowiedź w języku nadawcy**, opartą
   tylko na faktach ze strony: godzinach, adresie, dostawie, karcie. Niczego nie obiecuje na własną rękę.
3. Dostajesz to na Telegramie z przyciskami:
   - **✉️ Wyślij odpowiedź** — wychodzi w szablonie Zamkowej;
   - **✏️ Popraw** — następna wiadomość lub głosówka to wskazówki („napisz, że sala jest wolna,
     zadatek 200 zł”) albo cała odpowiedź; dostajesz nową wersję do akceptacji;
   - **🗄 Bez odpowiedzi** — sprawa zamknięta.
4. To samo widać w panelu → **Poczta**: skrzynka (nieodczytane na górze), cała wiadomość, propozycja
   w polu do edycji i przyciski **Wyślij / Zaproponuj ponownie / Bez odpowiedzi**. Zakładka
   **Wysłane** pokazuje każdy e-mail, który wysłała strona; plakietka „Tylko zapisane — nie wyszło”
   oznacza, że poczta wychodząca nie jest jeszcze podłączona. Zakładka **Test** wpuszcza przykładową
   wiadomość, żeby zobaczyć całą drogę.

### Autoodpowiedzi (opcjonalnie)

Ustaw `MAIL_AUTOREPLY=1`, a na **proste pytania** (godziny, adres, dowóz, menu, jak zarezerwować)
asystent odpisze sam i od razu da Ci znać na Telegramie, co wysłał. Nigdy nie odpowiada sam na
reklamacje, podania o pracę i oferty dostawców, na automaty (`no-reply`, newslettery, zwrotki),
ani dwa razy w ciągu doby na ten sam adres. Bez tego ustawienia każda odpowiedź czeka na Twoje ✅.

### Poczta wychodząca

Żeby e-maile naprawdę wychodziły, dodaj `RESEND_API_KEY` (resend.com, darmowe 3000 wiadomości
miesięcznie) i `NOTIFY_FROM`, np. `Zamkowa <kontakt@twoja-domena.pl>` (domena potwierdzona w Resend).
Alternatywa: `MAIL_WEBHOOK_URL` — własny scenariusz Make.com, który wysyła z Gmaila.

### Jak przekierować pocztę restauracji na stronę

Strona przyjmuje pocztę pod adresem **`https://twoja-domena.pl/api/mail/inbound`**. Ustaw
`MAIL_INBOUND_SECRET` (dowolny długi ciąg) — każde wywołanie musi go podać w nagłówku
`x-mail-secret` albo w adresie jako `?key=…`. Wybierz jeden z trzech sposobów.

**A. Cloudflare Email Routing (darmowe, gdy domena jest w Cloudflare).**
Email → Email Routing → Email Workers → Create. Wklej kod poniżej, w ustawieniach workera dodaj
zmienne `INBOUND_URL`, `MAIL_INBOUND_SECRET` i (jeśli chcesz kopię w zwykłej skrzynce) `FORWARD_TO`.
Potem w Routing rules skieruj adres restauracji na tego workera.

```js
export default {
  async email(message, env) {
    // the whole message, as it arrived
    const raw = await new Response(message.raw).arrayBuffer();
    await fetch(env.INBOUND_URL, {
      method: "POST",
      headers: { "content-type": "message/rfc822", "x-mail-secret": env.MAIL_INBOUND_SECRET },
      body: raw,
    });
    // keep a copy in the normal mailbox (the address must be verified in Email Routing)
    if (env.FORWARD_TO) await message.forward(env.FORWARD_TO);
  },
};
```

**B. Make.com (gdy poczta jest w Gmailu lub na zwykłym IMAP).**
Scenariusz z dwóch klocków: **Gmail → Watch emails** (albo **Email → Watch emails** dla IMAP)
→ **HTTP → Make a request**:
- URL: `https://twoja-domena.pl/api/mail/inbound`, Method: `POST`
- Headers: `x-mail-secret` = Twój `MAIL_INBOUND_SECRET`
- Body type: Raw, Content type: JSON. W miejsca w nawiasach wstaw (kliknięciem) pola z pierwszego klocka:

```json
{
  "from": "(nazwa nadawcy) <(adres nadawcy)>",
  "to": "(adres odbiorcy)",
  "subject": "(temat)",
  "text": "(treść jako tekst)",
  "html": "(treść HTML — niekoniecznie)",
  "messageId": "(Message-ID)"
}
```

Uruchamiaj scenariusz co 15 minut (darmowy plan na to pozwala).

**C. Resend Inbound.**
Resend → Receiving → dodaj domenę odbiorczą → Webhooks → zdarzenie `email.received` na adres
`https://twoja-domena.pl/api/mail/inbound?key=TWÓJ_SEKRET`. Treść wiadomości strona dociąga sama
kluczem `RESEND_API_KEY`.

Każdy inny system też zadziała, jeśli wyśle `POST` z polami `from`, `subject`, `text` (JSON albo
formularz — tak robią Mailgun i SendGrid) albo całą surową wiadomość (`Content-Type: message/rfc822`).
Ta sama wiadomość wysłana dwa razy zapisze się raz.

---

## 6. Zegar (przypomnienia i raporty)

Zegar to jeden adres — **`/api/cron/tick`** — który ktoś musi „puknąć” co 10 minut. Wtedy strona:

- wysyła gościom **przypomnienie o rezerwacji** (tyle godzin wcześniej, ile ustawisz w panelu);
- pyta Cię o **rezerwację spóźnioną 30 minut** (🪑 Są przy stoliku / 🚫 Nie przyszli);
- głośno przypomina o **zamówieniu, którego nikt nie przyjął przez 4 minuty**;
- zwalnia stoliki i zdejmuje baner, gdy minie ich czas;
- ok. **9:30** wysyła poranny przegląd (rezerwacje, dzień specjalny, co wyłączone w karcie);
- ok. **21:45** wysyła raport dnia (zamówienia, obrót, średni rachunek, dostawa i odbiór, rezerwacje
  dziś i lista na jutro, nowe opinie, napiwki, e-maile bez odpowiedzi).

Pukanie dwa razy niczego nie wysyła podwójnie. Ustaw `CRON_SECRET` (dowolny długi ciąg) i wybierz, kto puka:

- **GitHub Actions** — plik `.github/workflows/clock.yml` już jest w projekcie. W repozytorium:
  Settings → Secrets and variables → Actions → dodaj `SITE_URL` (adres strony) i `CRON_SECRET`.
- **Vercel Cron** — w `vercel.json`: `{ "crons": [{ "path": "/api/cron/tick", "schedule": "*/10 * * * *" }] }`.
  Vercel sam dołącza `CRON_SECRET`. (W darmowym planie zegar może chodzić tylko raz dziennie —
  wtedy lepszy jest GitHub albo cron-job.org.)
- **cron-job.org** albo inny pinger — adres `https://twoja-domena.pl/api/cron/tick?key=TWÓJ_SEKRET`, co 10 minut.

Kiedy zegar ostatnio tyknął, widać w panelu → Połączenia; jest tam też przycisk „Uruchom zegar teraz”.
Dodatkowo każda Twoja wiadomość do bota puka w zegar, jeśli ten stał dłużej niż kwadrans.

---

## 7. Gdy coś nie działa

| Objaw | Co zrobić |
| --- | --- |
| Bot milczy | Panel → Połączenia. Najczęściej: brak webhooka (kliknij „Zarejestruj webhook”) albo zmieniony token. |
| Bot odpowiada „to prywatny asystent…” | Twojego numeru nie ma w `ADMIN_TELEGRAM_ID`. Wyślij `/id`, wklej numer, opublikuj stronę ponownie. |
| „Nie mam jeszcze klucza AI” | Dodaj `GROQ_API_KEY`. Przyciski i komendy działają i bez niego. |
| „AI teraz nie odpowiada” | Darmowe serwisy bywają zajęte — spróbuj za chwilę. Drugi klucz (np. `GEMINI_API_KEY`) daje zapas. |
| Głosówka nie działa | Potrzebny `GROQ_API_KEY` (albo `OPENAI_API_KEY`). |
| Zmiana wyszła po polsku we wszystkich językach | Tłumaczenie akurat nie odpowiedziało. Powtórz polecenie albo popraw tekst w panelu. |
| E-maile „Tylko zapisane — nie wyszło” | Brak `RESEND_API_KEY` / `NOTIFY_FROM`. |
| Nie przychodzą raporty ani przypomnienia | Zegar nie tyka — patrz punkt 6. |
| Lokalnie bot działa, a na serwerze nie (albo odwrotnie) | Tryb lokalny (`npm run bot:dev`) wyłącza webhook. Po próbach kliknij „Zarejestruj webhook”. |

### Bezpieczeństwo w dwóch zdaniach

Z botem rozmawiają tylko numery z `ADMIN_TELEGRAM_ID`, a Telegram podpisuje każdą wiadomość sekretem
(powstaje sam z tokenu bota; możesz podać własny w `TELEGRAM_WEBHOOK_SECRET`). Na opublikowanej
stronie zegar i poczta przychodząca działają wyłącznie z ustawionymi `CRON_SECRET` i
`MAIL_INBOUND_SECRET` — bez nich te adresy odmawiają.
