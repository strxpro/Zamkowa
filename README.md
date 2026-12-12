# Zamkowa — strona, zamówienia, rezerwacje, napiwki i asystent na Telegramie

Jedna aplikacja dla Restauracji Zamkowa (ul. Zamkowa 5, Skoczów): strona w trzech językach
(polski, angielski, włoski), zamawianie online ze śledzeniem kierowcy, rezerwacja stolika na planie
sali, opinie, karty napiwków QR / NFC, panel właściciela, który na telefonie działa jak aplikacja,
asystent głosowy na Telegramie i podpięcie pod ekrany / POS.

To jest **gotowe demo**: uruchamia się bez żadnych kont i kluczy, z prawdziwą kartą dań ze strony
zamkowaskoczow.pl i przykładowymi danymi (oznaczonymi jako „przykład”). Przejście na produkcję to
wpisanie kluczy — opis w [SETUP.md](SETUP.md).

## Start

```bash
npm install
npm run dev        # http://localhost:3200
```

Panel: http://localhost:3200/admin — hasło w wersji demo: `demo`.

Bez bazy danych wszystko zapisuje się w pliku `.data/db.json` (tworzy się sam przy pierwszym
uruchomieniu). `npm run db:reset` przywraca stan startowy.

## Co obejrzeć

| Co | Adres |
| --- | --- |
| Strona główna (pl / en / it) | `/pl`, `/en`, `/it` |
| Menu z koszykiem | `/pl/menu` |
| Zamówienie z dostawą lub odbiorem | `/pl/zamow` |
| Rezerwacja z wyborem stolika | `/pl/rezerwacja` |
| Opinie | `/pl/opinie` |
| Śledzenie zamówienia (przykład „w drodze”) | `/track/demo-zamowienie-3` |
| Aplikacja kierowcy | `/driver/demo-kierowca-marek` |
| Karty napiwków | `/t/ola`, `/t/sala`, `/t/zespol` |
| Ekran dla obsługi (sala + kuchnia) | `/screen/demo-ekran` |
| Panel właściciela | `/admin` (hasło `demo`) |

## Co jest w środku

**Strona**
- Hero z neonem z logo na ceglanej ścianie, „dziś polecamy” — inne danie każdego dnia (albo wybór
  właściciela), karuzela na cały tydzień.
- Sceny 3D z Blendera sterowane przewijaniem: pizza składa się warstwa po warstwie, a zamek obraca
  się i znika przy historii nazwy. 132 rendery dań i scen, skrypty w `scripts/blender/`.
- Menu: 12 kategorii, 114 pozycji z cenami z obecnej strony, warianty (ø 30 / ø 40, mała / duża,
  solo / zestaw), wyszukiwarka, dodawanie do koszyka jednym stuknięciem.
- Plan sali na żywo na stronie głównej, zapowiedź śledzenia dostawy, galeria wnętrza, opinie,
  godziny z podświetlonym dniem.
- Trzy języki, przełącznik w nagłówku; język dobiera się sam do urządzenia.
- Telefon przede wszystkim: dolny pasek z „Zadzwoń / Stolik / Zamów”, duże przyciski, duża typografia.

**Zamówienia**
- Koszyk → adres → płatność kartą albo gotówką. Ceny, opłata za dowóz, opakowania i dostępność
  liczy serwer.
- Strefy dowozu z cennika restauracji (Skoczów gratis, dalej 5–12 zł), minimalna kwota, godziny.
- Kierowca dostaje link do swojej aplikacji: lista kursów, trasa do klienta, przycisk „Start”.
  Od „Start” klient widzi kierowcę na mapie i czas dojazdu.
- E-maile do gościa: „mamy zamówienie”, przyjęcie z godziną, „jedzie do Ciebie”, a po dostawie
  podziękowanie z prośbą o opinię.

**Rezerwacje**
- Dzień → godzina → stolik na planie sali. Od razu widać, co wolne; jest uwaga, że stan może się
  zmienić albo stolik może się chwilę spóźnić.
- Potwierdzenie i przypomnienie e-mailem, link do odwołania.
- Edytor planu sali w panelu, stan stolików na żywo (wolny / zajęty / zablokowany).

**Opinie**
- 1–3 gwiazdki: opinia zostaje w bazie, gość widzi „wysłane”, publikacja dopiero po zatwierdzeniu
  przez właściciela. Wyżej: opinia pojawia się na stronie, a gość dostaje zaproszenie do Google.
- Przycisk „Opinie w Google” widoczny dla wszystkich; bez Google Cloud.
- Oba progi (od ilu gwiazdek publikacja od razu, od ilu zaproszenie do Google) ustawia się w panelu.

**Napiwki**
- Karty z kodem QR / NFC: dla jednej osoby, z podziałem procentowym albo „cały zespół po równo”.
- Każda karta ma własny adres i wygląd; w panelu widać saldo i wypłaty.

**Panel właściciela** (`/admin`)
- Pulpit dnia, zamówienia, kierowcy, rezerwacje, plan sali, menu (ceny, zdjęcia, dostępność),
  opinie, napiwki, poczta, integracje, ustawienia.
- Na telefonie: dolna nawigacja, arkusze zamiast okien, można dodać do ekranu głównego.

**Telegram**
- Właściciel mówi albo pisze do bota: „dodaj pizzę…”, „podnieś cenę…”, „dziś zamykamy o 20”,
  „odpowiedz na opinię…”. Zmiany są na stronie od razu — bez wdrażania.
- Nowe zamówienia, rezerwacje i opinie przychodzą z przyciskami (przyjmij / odrzuć / gotowe…).
- Poczta: streszczenie wiadomości i gotowa propozycja odpowiedzi do zatwierdzenia.
- Szczegóły: [TELEGRAM.md](TELEGRAM.md).

**Ekrany i POS**
- Własny ekran sali i kuchni pod tajnym adresem (`/screen/<token>`) — na tablet albo telewizor.
- API i webhooki z podpisem dla zewnętrznego programu (stan stolików na żywo, zamówienia, menu).
- Zmiana menu lub godzin z panelu albo z Telegrama trafia do POS dopiero po dodatkowym ✅.

## Do potwierdzenia przez restaurację

Zebrane w jednym miejscu, żeby nic nie udawało pewnego:

- **Dane firmy** (nazwa, NIP) do regulaminu i polityki prywatności — teraz są wzorem.
- **Link do opinii Google** i ewentualna ocena pokazywana przy przycisku (wpisuje się ręcznie w panelu).
- **Facebook**: na obecnej stronie stopka prowadzi jeszcze do profilu „Telepizzeria”.
- **Ceny do sprawdzenia**: wino czerwone (na stronie „115 zł” — przyjęte 15 zł), Coca-Cola 0,5 l
  i 0,85 l (przyjęte 8 zł i 12 zł), pisownia kilku nazw. Lista: `toConfirm` w `src/lib/seed/menu.ts`.
- **Minimalna kwota zamówienia**: na stronie raz 30 zł, raz 25 zł — przyjęte 30 zł.
- **Plan sali**: przykładowy układ 19 stolików. Prawdziwy rysuje się w panelu w kilka minut.
- **Alergeny**: obecna strona ich nie podaje, więc niczego nie zmyślaliśmy — jest informacja
  „zapytaj obsługę”. Pola na alergeny są gotowe w panelu.
- **Historia zamku**: tekst jest ogólny, bez dat — do dopisania, jeśli chcecie.

## Uczciwe uwagi

- **Zdjęcia**: na obecnej stronie nie ma zdjęć dań, a wnętrza to wizualizacje. Dania są więc
  rysowane (wektor z listy składników) i renderowane w 3D; wnętrza podpisane jako wizualizacje.
  Prawdziwe zdjęcie wgrywa się w panelu albo wysyła botowi — zastępuje rysunek.
- **Opinie a prawo**: wstrzymywanie słabszych ocen działa tak, jak było w zamówieniu, ale warto
  wiedzieć o dwóch rzeczach. Polskie przepisy konsumenckie wymagają informowania, jak sklep
  postępuje z opiniami, a zasady Google nie pozwalają zapraszać do oceny tylko zadowolonych gości.
  Dlatego przycisk Google widzi każdy, zasady publikacji są opisane w regulaminie, a oba progi można
  w panelu ustawić na 1 gwiazdkę (wtedy publikuje się wszystko i każdy dostaje zaproszenie).
  To nie jest porada prawna — przed startem warto zapytać prawnika.
- **Wypłaty napiwków**: system liczy, komu ile się należy i prowadzi rejestr wypłat. Automatyczny
  przelew na konto pracownika wymaga konta Stripe Connect (albo zwykłego przelewu z rejestru).
- **POS**: nie wiemy, jakiego programu używa restauracja, więc integracja jest uniwersalna
  (podpisane API + webhooki + własny ekran). Podłączenie konkretnego programu to mały adapter.
- **Postać**: Rive nie ma narzędzia wiersza poleceń, więc rycerz jest animowany w SVG
  (nastroje: czeka, cieszy się, wstydzi, „ups”, macha, śpi). Plik `.riv` można podmienić później.
- **Mapy**: kafelki OpenStreetMap, wyszukiwarka adresów i trasa po ulicach korzystają z publicznych
  serwerów OpenStreetMap. W środowisku, w którym powstało demo, były niedostępne, więc tej części
  nie udało się zobaczyć na żywo — sprawdzone jest wskazanie adresu pinezką i trasa w linii prostej.
- **Płatność kartą** w demo jest symulowana, dopóki nie ma klucza Stripe.
- **Co było testowane**: cała ścieżka zamówienia (strona → panel → kierowca → śledzenie na żywo →
  dostarczone → e-maile), rezerwacja ze stolikiem, opinie, napiwki, panel na telefonie i komputerze,
  komendy bota, build produkcyjny. Czego nie dało się sprawdzić bez kluczy (Stripe, Telegram, AI,
  wysyłka e-maili, NFC, Supabase) — lista na końcu [SETUP.md](SETUP.md).

## Dla programisty

Stack: Next.js 16 (App Router), React 19, Tailwind 4, `motion`, GSAP, Lenis, zod, Leaflet.
Konwencje, kontrakt danych i system wyglądu: [CLAUDE.md](CLAUDE.md).

```
npm run dev         serwer deweloperski (port 3200)
npm run typecheck   kontrola typów
npm run build       wersja produkcyjna
npm run db:reset    stan startowy danych demo
npm run db:push     przeniesienie danych do Supabase
npm run bot:dev     bot Telegrama lokalnie (long polling)
```
