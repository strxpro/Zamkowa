import type { Database, Mail, Order, Reservation, Review, Settings, Tip } from "../types";
import { addDays, local } from "../util";
import { decor, floorSize, tables, zones } from "./floor";
import { categories, items } from "./menu";
import { drivers, staff, tipCards } from "./people";

/** Facts published by the restaurant (zamkowaskoczow.pl) — edit everything in the panel → Ustawienia. */
export function seedSettings(): Settings {
  return {
    name: "Zamkowa",
    tagline: {
      pl: "Pizza, makarony i burgery przy ulicy, która pamięta zamek.",
      en: "Pizza, pasta and burgers on the street that remembers a castle.",
      it: "Pizza, pasta e hamburger nella via che ricorda un castello.",
    },
    about: {
      pl: "Zamkowa to miejsce na mapie Skoczowa z pięknym i nowoczesnym wystrojem. Powstało na bazie doświadczeń z naszym poprzednim lokalem – „Telepizzerią”. Znajdziesz nas obok Galerii Pledan, przy ulicy Zamkowej 5.",
      en: "Zamkowa is a modern, good-looking spot on the map of Skoczów, built on everything we learned at our previous place, “Telepizzeria”. You will find us next to Galeria Pledan, at ulica Zamkowa 5.",
      it: "Zamkowa è un locale moderno e curato nel cuore di Skoczów, nato dall'esperienza del nostro locale precedente, la “Telepizzeria”. Ci trovi accanto alla Galeria Pledan, in ulica Zamkowa 5.",
    },
    contact: {
      phone: "+48 530 454 063",
      phone2: "33 853 07 40",
      email: "info@zamkowaskoczow.pl",
      street: "ul. Zamkowa 5",
      postal: "43-430",
      city: "Skoczów",
      lat: 49.802002,
      lng: 18.789327,
      mapsUrl: "https://www.google.com/maps/search/?api=1&query=Pizzeria+Zamkowa%2C+Zamkowa+5%2C+Skocz%C3%B3w",
      // replace with the profile's own "write a review" link (Google Business → Poproś o opinie)
      googleReviewUrl: "https://www.google.com/maps/search/?api=1&query=Pizzeria+Zamkowa%2C+Zamkowa+5%2C+Skocz%C3%B3w",
      facebook: "https://www.facebook.com/Zamkowa-102587217955559/",
    },
    hours: [
      { day: 1, open: "10:00", close: "22:00" },
      { day: 2, open: "10:00", close: "22:00" },
      { day: 3, open: "10:00", close: "22:00" },
      { day: 4, open: "10:00", close: "22:00" },
      { day: 5, open: "10:00", close: "23:00" },
      { day: 6, open: "10:00", close: "23:00" },
      { day: 0, open: "12:00", close: "22:00" },
    ],
    specialDays: [],
    notice: { active: false, tone: "info", text: { pl: "", en: "", it: "" } },
    delivery: {
      enabled: true,
      paused: false,
      delayMin: 0,
      prepMin: 30,
      // "Dowóz na terenie Skoczowa gratis", further out by distance, no delivery beyond 6,6 km
      zones: [
        { id: "z0", name: "Skoczów", radiusKm: 1.6, fee: 0, minOrder: 3000, etaMin: 15 },
        { id: "z2", name: "do ok. 2 km", radiusKm: 2.5, fee: 500, minOrder: 3000, etaMin: 20 },
        { id: "z3", name: "do ok. 3 km", radiusKm: 3.5, fee: 700, minOrder: 3000, etaMin: 25 },
        { id: "z4", name: "do ok. 4 km", radiusKm: 4.5, fee: 800, minOrder: 3000, etaMin: 28 },
        { id: "z5", name: "do ok. 5 km", radiusKm: 5.5, fee: 1000, minOrder: 3000, etaMin: 32 },
        { id: "z6", name: "do 6,6 km", radiusKm: 6.6, fee: 1200, minOrder: 3000, etaMin: 36 },
      ],
      freeFrom: 0,
      payments: ["cash", "card_on_delivery", "online"],
      lastOrderTime: "21:30",
    },
    pickup: { enabled: true, prepMin: 25 },
    reservations: { enabled: true, slotMin: 15, durationMin: 120, maxGuests: 12, leadMin: 60, maxDaysAhead: 60, autoConfirm: true, delayMin: 0, reminderHours: 3 },
    reviews: { publishMinStars: 4, googleMinStars: 4 },
    daily: { mode: "auto" },
    tips: {
      presets: [500, 1000, 2000, 5000],
      thanks: { pl: "Dziękujemy! Napiwek trafia prosto do zespołu.", en: "Thank you! Your tip goes straight to the team.", it: "Grazie! La mancia va direttamente al team." },
    },
    floor: { ...floorSize, zones, decor },
    integrations: {
      screenToken: "demo-ekran",
      pos: { enabled: false, provider: "", apiKey: "demo-pos-key", webhookUrl: "", secret: "demo-pos-secret", requireConfirm: true },
    },
    texts: {},
    updatedAt: new Date().toISOString(),
  };
}

/* ───────────────────────── demo rows ─────────────────────────
   Clearly marked sample data so every screen has something to show. One click removes it:
   panel → Ustawienia → "Usuń dane demo" (or `npm run db:reset -- --empty`). */

const iso = (minsFromNow: number) => new Date(Date.now() + minsFromNow * 60000).toISOString();

function demoReservations(): Reservation[] {
  const today = local().date;
  const mk = (i: number, r: Partial<Reservation>): Reservation => ({
    id: `demo-res-${i}`,
    code: `ZK-90${i}`,
    token: `demo-rezerwacja-${i}`,
    date: today,
    time: "18:00",
    durationMin: 120,
    guests: 2,
    tableIds: [],
    name: "Gość (demo)",
    phone: "+48 600 000 000",
    locale: "pl",
    status: "confirmed",
    source: "web",
    demo: true,
    createdAt: iso(-600 + i),
    updatedAt: iso(-600 + i),
    ...r,
  });
  return [
    mk(1, { time: "18:00", guests: 4, tableIds: ["t3"], name: "Anna (demo)", occasion: "urodziny", note: "Prosimy stolik przy oknie i świeczkę do deseru." }),
    mk(2, { time: "19:30", guests: 2, tableIds: ["t1"], name: "Marco (demo)", locale: "it", email: "marco@example.com" }),
    mk(3, { time: "20:00", guests: 8, tableIds: ["t9"], name: "Firma Alfa (demo)", status: "pending", note: "Spotkanie firmowe, faktura." }),
    mk(4, { date: addDays(today, 1), time: "13:00", guests: 5, tableIds: ["t8"], name: "Rodzina Nowak (demo)", source: "phone" }),
    mk(5, { date: addDays(today, 2), time: "17:30", guests: 2, tableIds: ["t14"], name: "Emily (demo)", locale: "en" }),
  ];
}

function demoOrders(): Order[] {
  const base = (i: number, o: Partial<Order>): Order => {
    const lines = o.lines ?? [];
    const subtotal = lines.reduce((s, l) => s + l.unitPrice * l.qty, 0);
    const deliveryFee = o.deliveryFee ?? 0;
    const created = iso(-(o.status === "delivered" ? 180 : 30) + i);
    return {
      id: `demo-ord-${i}`,
      code: `Z-9${i}0`,
      token: `demo-zamowienie-${i}`,
      type: "delivery",
      lines,
      subtotal,
      deliveryFee,
      tip: 0,
      total: subtotal + deliveryFee,
      payment: { method: "cash", status: "unpaid" },
      customer: { name: "Klient (demo)", phone: "+48 600 000 000" },
      when: "asap",
      locale: "pl",
      status: "new",
      history: [{ status: "new", at: created }],
      demo: true,
      createdAt: created,
      updatedAt: created,
      ...o,
    };
  };
  // a short drive across Skoczów for the live-tracking demo (/track/demo-zamowienie-3)
  const route: [number, number][] = [
    [49.80195, 18.78942],
    [49.80105, 18.78995],
    [49.80012, 18.79102],
    [49.79921, 18.7916],
    [49.79812, 18.79204],
    [49.79705, 18.79296],
    [49.79602, 18.79418],
    [49.79511, 18.79532],
    [49.79428, 18.79603],
    [49.79352, 18.79655],
  ];
  return [
    base(1, {
      lines: [
        { itemId: "pizza-prosciutto", variantId: "b", name: "Prosciutto ø 40 cm", qty: 1, unitPrice: 6900 },
        { itemId: "cola-085", name: "Coca-Cola 0,85 l", qty: 1, unitPrice: 1200 },
      ],
      customer: { name: "Kasia (demo)", phone: "+48 600 000 011", email: "kasia@example.com" },
      address: { street: "ul. Bielska 14/3", city: "Skoczów", postal: "43-430", note: "domofon 3", lat: 49.8046, lng: 18.7952 },
      payment: { method: "card_on_delivery", status: "unpaid" },
      promisedAt: iso(40),
    }),
    base(2, {
      type: "pickup",
      status: "preparing",
      lines: [
        { itemId: "burger-zbojnicki", variantId: "b", name: "Zbójnicki — zestaw z frytkami", qty: 2, unitPrice: 4800 },
        { itemId: "salatka-grecka", name: "Sałatka grecka", qty: 1, unitPrice: 3700 },
      ],
      customer: { name: "Tomek (demo)", phone: "+48 600 000 012" },
      promisedAt: iso(15),
      history: [
        { status: "new", at: iso(-22) },
        { status: "accepted", at: iso(-20) },
        { status: "preparing", at: iso(-18) },
      ],
    }),
    base(3, {
      status: "on_the_way",
      driverId: "d-marek",
      lines: [
        { itemId: "pizza-zamkowa-1", variantId: "a", name: "Zamkowa I ø 30 cm", qty: 1, unitPrice: 4100 },
        { itemId: "makaron-krewetki", variantId: "b", name: "Makaron z krewetkami — duża", qty: 1, unitPrice: 5100 },
      ],
      customer: { name: "Paweł (demo)", phone: "+48 600 000 013", email: "pawel@example.com" },
      address: { street: "ul. Górecka 12", city: "Skoczów", postal: "43-430", lat: 49.79352, lng: 18.79655 },
      payment: { method: "online", status: "paid", provider: "demo" },
      promisedAt: iso(9),
      history: [
        { status: "new", at: iso(-41) },
        { status: "accepted", at: iso(-39) },
        { status: "preparing", at: iso(-37) },
        { status: "ready", at: iso(-9) },
        { status: "on_the_way", at: iso(-4) },
      ],
      delivery: { startedAt: iso(-4), lat: 49.79921, lng: 18.7916, updatedAt: iso(0), etaMin: 6, distanceM: 780, route },
    }),
    base(4, {
      status: "delivered",
      driverId: "d-ania",
      lines: [{ itemId: "pizza-capricciosa", variantId: "b", name: "Capriciossa ø 40 cm", qty: 2, unitPrice: 5700 }],
      customer: { name: "Ola (demo)", phone: "+48 600 000 014" },
      address: { street: "ul. Mickiewicza 8", city: "Skoczów", postal: "43-430", lat: 49.7998, lng: 18.7865 },
      payment: { method: "cash", status: "paid" },
      history: [
        { status: "new", at: iso(-180) },
        { status: "accepted", at: iso(-178) },
        { status: "on_the_way", at: iso(-140) },
        { status: "delivered", at: iso(-128) },
      ],
      delivery: { startedAt: iso(-140), deliveredAt: iso(-128), cashCollected: true },
    }),
  ];
}

const demoReviews = (): Review[] => [
  { id: "demo-rev-1", rating: 5, name: "Przykład (demo)", text: "To jest przykładowa opinia dodana razem z wersją demo. Zniknie po kliknięciu „Usuń dane demo” — prawdziwe opinie gości pojawią się tutaj po zatwierdzeniu.", locale: "pl", source: "site", status: "published", demo: true, createdAt: iso(-3000), publishedAt: iso(-2990) },
  { id: "demo-rev-2", rating: 4, name: "Example (demo)", text: "Sample review that ships with the demo so you can see how a published opinion and the owner's answer look.", locale: "en", source: "order", status: "published", reply: { text: "Tak wygląda odpowiedź właścicielki — można ją podyktować botowi na Telegramie.", at: iso(-1400) }, demo: true, createdAt: iso(-1500), publishedAt: iso(-1490) },
  { id: "demo-rev-3", rating: 2, name: "Przykład (demo)", text: "Przykładowa niska ocena: trafia tylko do panelu i na Telegram, a na stronie pojawi się dopiero po zatwierdzeniu.", locale: "pl", source: "qr", contact: "gosc@example.com", status: "pending", demo: true, createdAt: iso(-200) },
];

const demoTips = (): Tip[] => [
  { id: "demo-tip-1", cardId: "c-ola", amount: 1000, fee: 0, shares: [{ staffId: "s-ola", amount: 1000 }], message: "Dziękujemy za świetną obsługę! (demo)", rating: 5, payment: { method: "demo", status: "paid" }, demo: true, createdAt: iso(-400) },
  { id: "demo-tip-2", cardId: "c-sala", amount: 2000, fee: 0, shares: [{ staffId: "s-ola", amount: 600 }, { staffId: "s-kuba", amount: 600 }, { staffId: "s-kuchnia", amount: 800 }], payment: { method: "demo", status: "paid" }, demo: true, createdAt: iso(-260) },
  { id: "demo-tip-3", cardId: "c-kuba", amount: 500, fee: 0, shares: [{ staffId: "s-kuba", amount: 500 }], payment: { method: "demo", status: "paid" }, demo: true, createdAt: iso(-90) },
];

const demoMails = (): Mail[] => [
  {
    id: "demo-mail-1",
    direction: "in",
    from: "Jan Przykładowy <jan@example.com>",
    to: "info@zamkowaskoczow.pl",
    subject: "Stolik na sobotę dla 10 osób (demo)",
    text: "Dzień dobry, czy w sobotę około 17:00 znajdzie się stolik dla 10 osób? Świętujemy urodziny. Czy można przynieść własny tort? Pozdrawiam, Jan",
    at: iso(-95),
    status: "summarised",
    category: "reservation",
    summary: "Pyta o stolik dla 10 osób w sobotę ok. 17:00 (urodziny) i o własny tort.",
    draft: "Dzień dobry Panie Janie,\n\ndziękujemy za wiadomość. W sobotę o 17:00 możemy przygotować stół dla 10 osób w sali bocznej. Własny tort jak najbardziej — podamy talerzyki i sztućce.\n\nCzy mam potwierdzić rezerwację na Pana nazwisko?\n\nPozdrawiamy,\nZamkowa",
    locale: "pl",
    demo: true,
  },
  {
    id: "demo-mail-2",
    direction: "in",
    from: "Hurtownia Smak <biuro@example.com>",
    to: "info@zamkowaskoczow.pl",
    subject: "Nowy cennik serów (demo)",
    text: "Szanowni Państwo, w załączniku przesyłamy cennik obowiązujący od przyszłego miesiąca.",
    at: iso(-300),
    status: "summarised",
    category: "supplier",
    summary: "Dostawca przesyła nowy cennik serów — bez pytań, do wiadomości.",
    locale: "pl",
    demo: true,
  },
];

export function seedDatabase(): Database {
  return {
    settings: seedSettings(),
    categories: structuredClone(categories),
    items: structuredClone(items),
    tables: structuredClone(tables),
    reservations: demoReservations(),
    orders: demoOrders(),
    drivers: structuredClone(drivers),
    reviews: demoReviews(),
    staff: structuredClone(staff),
    tipCards: structuredClone(tipCards),
    tips: demoTips(),
    payouts: [],
    mails: demoMails(),
    posEvents: [],
  };
}
