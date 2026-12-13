import { Icon } from "@/components/ui/icon";
import { Card, SectionTitle } from "../ui";
import { CopyButton } from "./parts";

/**
 * The API reference for whoever services the till. One data structure feeds both the readable
 * page and the plain-text version behind "Skopiuj całą dokumentację" (to paste into an e-mail).
 * The real API key and secret are never printed here: examples use KLUCZ_API / SEKRET.
 */
type Endpoint = { method: "GET" | "POST"; path: string; title: string; text: string; body?: string; response: string };

const endpoints: Endpoint[] = [
  {
    method: "GET",
    path: "/ping",
    title: "Test połączenia",
    text: "Sprawdza klucz. Działa także wtedy, gdy integracja jest jeszcze wyłączona w panelu (pole enabled mówi, czy reszta API już odpowiada).",
    response: `{ "ok": true, "name": "Zamkowa", "time": "2026-01-31T17:04:11.000Z", "enabled": true }`,
  },
  {
    method: "GET",
    path: "/menu",
    title: "Menu",
    text: "Kategorie i pozycje z naszymi identyfikatorami, polskimi nazwami, cenami w groszach i dostępnością. Pozycja z wariantami (np. rozmiary pizzy) ma ceny w variants.",
    response: `{
  "categories": [{ "id": "pizza", "name": "Pizza", "order": 1, "hidden": false }],
  "items": [{
    "id": "margherita", "categoryId": "pizza", "name": "Margherita", "price": 3200,
    "variants": [{ "id": "30", "name": "ø 30 cm", "price": 3200 }, { "id": "40", "name": "ø 40 cm", "price": 4400 }],
    "available": true, "orderable": true, "updatedAt": "2026-01-30T09:12:00.000Z"
  }]
}`,
  },
  {
    method: "POST",
    path: "/menu",
    title: "Zmiana cen i dostępności",
    text: "Każda zmiana wskazuje pozycję przez itemId (pewniejsze) albo name (polska nazwa, bez względu na wielkość liter). variantId — gdy cena dotyczy wariantu. price w groszach. Jeśli w panelu włączone jest „Zmiany z kasy czekają na potwierdzenie” (albo cena zmienia się o ponad połowę), odpowiedź ma kod 202 i status pending: właściciel dostaje jedno pytanie w panelu i na Telegramie, a zmiana wchodzi po jego ✅. Zmiany, których nie udało się dopasować, wracają w skipped.",
    body: `{ "changes": [
  { "itemId": "margherita", "variantId": "30", "price": 3400 },
  { "name": "Lasagne", "available": false }
] }`,
    response: `// zastosowane od razu
{ "ok": true, "status": "applied", "summary": "Margherita ø 30 cm: 32,00 zł → 34,00 zł; Lasagne: niedostępna", "skipped": [] }
// czeka na właściciela (HTTP 202)
{ "ok": true, "status": "pending", "eventId": "…", "summary": "…", "skipped": [] }`,
  },
  {
    method: "GET",
    path: "/tables",
    title: "Stoliki",
    text: "Wszystkie stoliki ze stanem na żywo. status ustawia obsługa albo kasa (free, occupied, blocked). availability to to, co widzi gość: free, soon (rezerwacja w ciągu 90 min), taken, blocked. current i next to rezerwacje na tym stoliku dziś.",
    response: `{
  "time": "2026-01-31T17:04:11.000Z",
  "tables": [{
    "id": "t5", "label": "5", "seats": 4, "zone": "Sala główna",
    "status": "occupied", "until": "2026-01-31T18:30:00.000Z", "note": "Z ulicy · 3 os.",
    "availability": "taken",
    "current": null,
    "next": { "id": "…", "code": "ZK-4821", "time": "19:30", "end": "21:30", "guests": 4, "name": "Kowalska", "status": "confirmed" }
  }]
}`,
  },
  {
    method: "POST",
    path: "/tables",
    title: "Zmiana stanu stolików",
    text: "Otwarcie i zamknięcie rachunku w kasie = occupied i free. Stolik wskazuje label (numer, którego używa obsługa) albo id. until jest opcjonalne: data ISO 8601 albo godzina HH:mm czasu polskiego; occupied bez until trwa jedną standardową wizytę. Stan stolika stosujemy od razu, bez potwierdzenia — strona rezerwacji, ekran obsługi i panel widzą go w kilka sekund. free zamyka też wizytę z rezerwacji, która siedziała przy tym stoliku.",
    body: `{ "tables": [
  { "label": "5", "status": "occupied", "until": "19:30", "note": "rachunek 1042" },
  { "label": "7", "status": "free" }
] }`,
    response: `{ "ok": true, "applied": 2, "summary": "stolik 5: zajęty do 19:30; stolik 7: wolny", "skipped": [] }`,
  },
  {
    method: "GET",
    path: "/reservations?date=2026-01-31",
    title: "Rezerwacje z dnia",
    text: "Bez parametru date — dzisiejsze. Statusy: pending (czeka na potwierdzenie), confirmed, seated (goście przy stoliku), completed, cancelled, no_show.",
    response: `{
  "date": "2026-01-31",
  "reservations": [{
    "id": "…", "code": "ZK-4821", "date": "2026-01-31", "time": "19:30", "durationMin": 120, "guests": 4,
    "tableIds": ["t5"], "tables": ["5"], "name": "Kowalska", "phone": "+48600100200",
    "note": null, "occasion": "urodziny", "status": "confirmed", "source": "web", "createdAt": "2026-01-29T10:00:00.000Z"
  }]
}`,
  },
  {
    method: "POST",
    path: "/reservations",
    title: "Nowa rezerwacja z kasy",
    text: "Zapisuje rezerwację (źródło „kasa”), od razu potwierdzoną. tables jest opcjonalne — bez niego sami dobierzemy najmniejszy pasujący wolny stolik. Gdy termin jest zajęty: 409 z kodem taken albo full. force: true zapisuje mimo zajętości i poza godzinami otwarcia.",
    body: `{ "date": "2026-02-14", "time": "19:00", "guests": 2, "name": "Nowak", "phone": "600100200", "note": "przy oknie", "tables": ["3"] }`,
    response: `{ "ok": true, "reservation": { "id": "…", "code": "ZK-5512", "status": "confirmed", "tables": ["3"], "…": "jak w GET" } }`,
  },
  {
    method: "POST",
    path: "/reservations/ZK-4821/status",
    title: "Status rezerwacji",
    text: "W adresie id albo kod rezerwacji. seated oznacza stoliki jako zajęte, completed / cancelled / no_show je zwalnia. Gość dostaje e-mail przy potwierdzeniu i odwołaniu.",
    body: `{ "status": "seated" }`,
    response: `{ "ok": true, "id": "…", "code": "ZK-4821", "status": "seated" }`,
  },
  {
    method: "GET",
    path: "/orders?since=2026-01-31T10:00:00Z&status=new,accepted",
    title: "Zamówienia online",
    text: "Zamówienia utworzone od since (domyślnie: ostatnie 24 godziny), opcjonalnie tylko w podanych statusach: new, accepted, preparing, ready, on_the_way, delivered, picked_up, cancelled. Kwoty w groszach. Pizza pół na pół to jedna linia: itemId i halfId wskazują obie pizze, variantId rozmiar, a name mówi to słowami („½ Fungi + ½ Roma ø 40 cm”); cena to cena droższej połowy. Żeby nie pytać w kółko, lepiej odbierać webhook order.created.",
    response: `{
  "time": "2026-01-31T17:04:11.000Z",
  "orders": [{
    "id": "…", "code": "Z-318", "type": "delivery", "status": "new",
    "lines": [{ "itemId": "margherita", "variantId": "30", "name": "Margherita ø 30 cm", "qty": 2, "unitPrice": 3200, "note": "bez oregano" }],
    "subtotal": 6400, "deliveryFee": 800, "packagingFee": 200, "tip": 0, "total": 7400,
    "payment": { "method": "cash", "status": "unpaid" },
    "customer": { "name": "Jan", "phone": "+48600100200" },
    "address": { "street": "Bielska 14/3", "city": "Skoczów", "postal": "43-430", "note": "domofon 3" },
    "when": "asap", "note": null, "promisedAt": null,
    "createdAt": "2026-01-31T17:01:00.000Z", "updatedAt": "2026-01-31T17:01:00.000Z"
  }]
}`,
  },
  {
    method: "POST",
    path: "/orders/Z-318/status",
    title: "Status zamówienia",
    text: "W adresie id albo kod zamówienia. Dozwolone przejścia: new → accepted → preparing → ready → on_the_way → delivered (dostawa) albo ready → picked_up (odbiór); cancelled z każdego otwartego stanu. etaMin (1–240) przy accepted ustawia obiecany czas — gość widzi go na stronie śledzenia. Niedozwolone przejście: 409 not_applied.",
    body: `{ "status": "accepted", "etaMin": 35 }`,
    response: `{ "ok": true, "id": "…", "code": "Z-318", "status": "accepted", "promisedAt": "2026-01-31T17:39:00.000Z" }`,
  },
];

const events: { type: string; when: string; data: string }[] = [
  { type: "order.created", when: "gość złożył zamówienie online", data: `{ "id", "code", "type", "status", "lines": [{ "itemId", "variantId", "halfId", "name", "qty", "unitPrice", "note" }], "subtotal", "deliveryFee", "total", "payment", "customer": { "name", "phone" }, … }` },
  { type: "order.status", when: "zamówienie zmieniło status (panel, ekran obsługi, kierowca, Telegram, kasa)", data: `{ "id", "code", "status", "prev", "promisedAt", "driverId" }` },
  { type: "reservation.created", when: "nowa rezerwacja (strona, telefon, Telegram, kasa)", data: `{ "id", "code", "date", "time", "guests", "tableIds", "name", "phone", "status", … }` },
  { type: "reservation.status", when: "rezerwacja potwierdzona, posadzona, zakończona, odwołana…", data: `jak wyżej + "prev"` },
  { type: "table.status", when: "obsługa zmieniła stan stolika na ekranie albo w panelu", data: `{ "id": "t5", "label": "5", "status": "occupied", "until": "…" | null, "note": "…" | null }` },
  { type: "menu.changed, menu.price, menu.availability, menu.item, menu.item.removed", when: "właściciel zmienił menu w panelu albo głosem przez Telegram — wysyłane dopiero po jego dodatkowym ✅ (o ile nie wyłączył tego potwierdzenia)", data: `pozycje z id, nazwą, ceną w groszach, dostępnością` },
  { type: "hours.changed, hours.special", when: "zmiana godzin otwarcia albo dni specjalnych — także po ✅", data: `{ "hours": [{ "day": 0–6, "open": "HH:mm", "close": "HH:mm", "closed" }], "specialDays": […] }` },
  { type: "test.ping", when: "przycisk „Wyślij testowe zdarzenie” w panelu", data: `{ "message", "restaurant" }` },
];

const curl = (base: string, e: Endpoint) =>
  e.method === "GET"
    ? `curl -H "x-api-key: KLUCZ_API" "${base}${e.path}"`
    : `curl -X POST "${base}${e.path}" \\\n  -H "x-api-key: KLUCZ_API" -H "Content-Type: application/json" \\\n  -d '${(e.body ?? "{}").replace(/\s*\n\s*/g, " ")}'`;

const signedCurl = (base: string) => `BODY='{"tables":[{"label":"5","status":"occupied"}]}'
SIG=$(printf '%s' "$BODY" | openssl dgst -sha256 -hmac "SEKRET" | sed 's/^.* //')
curl -X POST "${base}/tables" \\
  -H "x-api-key: KLUCZ_API" -H "x-signature: $SIG" -H "Content-Type: application/json" \\
  -d "$BODY"`;

const verify = `// Node.js — sprawdzenie podpisu przychodzącego webhooka
const crypto = require("crypto");
function verify(rawBody, signatureHeader, secret) {
  const expected = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
  const a = Buffer.from(expected), b = Buffer.from(signatureHeader || "");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
// rawBody = dokładnie te bajty, które przyszły (przed JSON.parse)`;

const webhookSample = `POST <adres webhooka kasy>
Content-Type: application/json
x-source: zamkowa
x-signature: 5f1c…e9   (hex HMAC-SHA256(SEKRET, surowe body))

{ "type": "order.created", "at": "2026-01-31T17:01:02.000Z", "data": { "id": "…", "code": "Z-318", "…": "…" } }`;

const rules = (base: string) => [
  `Adres bazowy: ${base}`,
  "Każde wywołanie ma nagłówek x-api-key z kluczem z panelu (Integracje → Kasa / POS). Zły albo brak klucza: 401 unauthorized. Integracja wyłączona w panelu: 403 pos_disabled (odpowiada tylko /ping).",
  "Podpis (zalecany przy POST): nagłówek x-signature = hex(HMAC-SHA256(SEKRET, surowe body)). Jeśli nagłówek jest wysłany i się nie zgadza: 403 bad_signature. Dopuszczamy też postać sha256=<hex>.",
  "Format: JSON w UTF-8. Kwoty to liczby całkowite w groszach (3200 = 32,00 zł). Daty YYYY-MM-DD i godziny HH:mm są w czasie polskim; pola kończące się na At to ISO 8601 w UTC.",
  "Błędy: { \"error\": \"kod\", \"message\": \"opis po polsku\" }. Kody: 400 bad_request / bad_json, 401 unauthorized, 403 pos_disabled / bad_signature, 404 not_found, 409 not_applied / taken / full, 422 no_valid_changes i inne opisane w message.",
  "Każde wywołanie zapisujemy w dzienniku w panelu (odczyty zbiorczo, raz na godzinę), więc właściciel widzi, co kasa zrobiła.",
];

function plainText(base: string): string {
  const out: string[] = ["ZAMKOWA — API DLA KASY / POS", "", ...rules(base).map((r) => `- ${r}`), "", "WYWOŁANIA (kasa → Zamkowa)", ""];
  for (const e of endpoints) {
    out.push(`${e.method} ${e.path} — ${e.title}`, e.text, "", curl(base, e), "", "Odpowiedź:", e.response, "");
  }
  out.push("PRZYKŁAD Z PODPISEM", signedCurl(base), "", "WEBHOOKI (Zamkowa → kasa)", "Wysyłamy POST na adres webhooka wpisany w panelu. Oczekujemy odpowiedzi 2xx w ciągu 8 sekund; nie ponawiamy — nieudane wysyłki widać w dzienniku.", "", webhookSample, "");
  for (const ev of events) out.push(`${ev.type} — ${ev.when}`, `data: ${ev.data}`, "");
  out.push("Zmiany statusu zamówień i rezerwacji zrobione przez samą kasę (przez API) także wracają webhookiem — można je rozpoznać po id i zignorować. Stanu stolików ustawionego przez kasę nie odsyłamy.", "", verify);
  return out.join("\n");
}

function Code({ children, copy = true }: { children: string; copy?: boolean }) {
  return (
    <div className="flex items-start gap-2">
      <pre className="no-scrollbar min-w-0 flex-1 overflow-x-auto rounded-2xl bg-fg/[0.06] p-3.5 text-[0.82rem] leading-relaxed">
        <code>{children}</code>
      </pre>
      {copy && <CopyButton text={children} label="Kopiuj" icon className="mt-1 shrink-0" />}
    </div>
  );
}

export function PosDocs({ base }: { base: string }) {
  return (
    <Card>
      <SectionTitle action={<CopyButton text={plainText(base)} label="Skopiuj całą dokumentację" />}>Dokumentacja dla serwisanta kasy</SectionTitle>
      <p className="text-muted">
        Prześlij serwisantowi tę stronę (albo skopiuj ją jednym przyciskiem) razem z kluczem API i sekretem z sekcji „Kasa / POS”. To zwykłe HTTP + JSON: zadziała z każdą kasą, która umie wysłać zapytanie albo przyjąć webhook.
      </p>

      <ul className="mt-4 space-y-2">
        {rules(base).map((r) => (
          <li key={r} className="flex gap-2.5">
            <Icon name="check" size={18} className="mt-1 shrink-0 text-accent" />
            <span className="[overflow-wrap:anywhere]">{r}</span>
          </li>
        ))}
      </ul>

      <h3 className="display mt-7 text-xl">Wywołania: kasa → Zamkowa</h3>
      <div className="mt-3 space-y-3">
        {endpoints.map((e) => (
          <details key={e.method + e.path} className="group rounded-3xl border border-line p-3.5 open:bg-fg/[0.02]">
            <summary className="flex min-h-11 cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 [&::-webkit-details-marker]:hidden">
              <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${e.method === "GET" ? "bg-plum/12 text-plum" : "bg-wine/12 text-wine"}`}>{e.method}</span>
              <code className="font-semibold [overflow-wrap:anywhere]">/api/pos{e.path}</code>
              <span className="text-muted">{e.title}</span>
              <Icon name="chevron" size={18} className="ml-auto rotate-90 transition-transform group-open:-rotate-90" />
            </summary>
            <div className="mt-3 space-y-3">
              <p>{e.text}</p>
              <Code>{curl(base, e)}</Code>
              <p className="label">Odpowiedź</p>
              <Code copy={false}>{e.response}</Code>
            </div>
          </details>
        ))}
      </div>

      <h3 className="display mt-7 text-xl">Przykład z podpisem</h3>
      <div className="mt-3">
        <Code>{signedCurl(base)}</Code>
      </div>

      <h3 className="display mt-7 text-xl">Webhooki: Zamkowa → kasa</h3>
      <p className="mt-2 text-muted">Wysyłamy POST na adres webhooka wpisany wyżej. Oczekujemy odpowiedzi 2xx w ciągu 8 sekund; nie ponawiamy — nieudane wysyłki widać w dzienniku.</p>
      <div className="mt-3">
        <Code copy={false}>{webhookSample}</Code>
      </div>
      <div className="mt-3 divide-y divide-line rounded-3xl border border-line">
        {events.map((ev) => (
          <div key={ev.type} className="p-3.5">
            <code className="font-semibold [overflow-wrap:anywhere]">{ev.type}</code>
            <p className="mt-0.5 text-muted">{ev.when}</p>
            <p className="mt-1 text-[0.82rem] [overflow-wrap:anywhere]">
              <code>{ev.data}</code>
            </p>
          </div>
        ))}
      </div>
      <p className="mt-3 text-muted">Zmiany statusu zamówień i rezerwacji zrobione przez samą kasę (przez API) także wracają webhookiem — można je rozpoznać po id i zignorować. Stanu stolików ustawionego przez kasę nie odsyłamy.</p>
      <div className="mt-3">
        <Code>{verify}</Code>
      </div>
    </Card>
  );
}
