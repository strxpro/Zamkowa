/**
 * Every shape stored in the database. All collections are plain JSON documents with a string `id`
 * (see lib/db.ts). Money is ALWAYS an integer number of grosze (1 zł = 100): 2490 = 24,90 zł.
 * Dates: `date` = "YYYY-MM-DD", `time` = "HH:mm" (both restaurant-local, Europe/Warsaw);
 * anything ending in `At` is an ISO timestamp (UTC).
 */
import type { L10n, Locale } from "./i18n";

/* ───────────────────────────── menu ───────────────────────────── */

export const itemTags = ["bestseller", "new", "regional", "vegetarian", "vegan", "spicy", "kids", "gluten_free"] as const;
export type ItemTag = (typeof itemTags)[number];

/** Accent colours of the design system (globals.css `--c-*`). */
export const accents = ["wine", "saffron", "forest", "tomato", "plum", "ink"] as const;
export type Accent = (typeof accents)[number];

export type MenuCategory = {
  id: string;
  slug: string;
  name: L10n;
  note?: L10n;
  accent: Accent;
  order: number;
  hidden?: boolean;
};

export type MenuVariant = { id: string; label: L10n; price: number; /** overrides the item's packaging charge for this size */ packaging?: number };

/**
 * One of the things a guest picks when ordering a dish: the flavour of a sauce, the vegetable of a
 * "vegetable topping". `part` is the topping layer it is drawn with on a pizza (a key of
 * PIZZA_TOPPINGS in lib/parts.ts), so a picked topping lands on the pizza in the options sheet.
 */
export type MenuChoice = { id: string; name: L10n; part?: string };

/** What the vector illustration of a dish is drawn from (components/site/dish-art.tsx) when there is no photo. */
export type DishArt = {
  kind: "pizza" | "pasta" | "burger" | "pita" | "salad" | "kids" | "fries" | "cold" | "hot" | "beer" | "wine" | "spirit";
  /** pizza only: what is under the cheese */
  base?: "tomato" | "rose" | "pesto" | "oil" | "white";
  /** pizza only: topping keys in the order they are scattered */
  toppings?: string[];
};

export type MenuItem = {
  id: string;
  categoryId: string;
  name: L10n;
  description: L10n;
  /** grosze; when `variants` exist this is the lowest variant price */
  price: number;
  variants?: MenuVariant[];
  /** "350 g", "32 cm", "0,3 l" */
  size?: string;
  /** EU allergen numbers 1–14 */
  allergens?: number[];
  tags?: ItemTag[];
  /** the 3D picture: "/media/3d/pizza/roma.webp" (a pizza without one is stacked from `art` on the fly) */
  image?: string;
  /** a real photograph (uploaded in the panel, or a stock one): shown instead of the 3D picture */
  photo?: string;
  art?: DishArt;
  /** false = "chwilowo niedostępne" (shown greyed out, cannot be ordered) */
  available: boolean;
  /** can be ordered online for delivery / pickup */
  orderable: boolean;
  /** packaging charged per piece on delivery / takeaway orders, grosze (pizza box, container) */
  packaging?: number;
  /** may be drawn as the dish of the day */
  featured?: boolean;
  /** the guest picks one of these when ordering it (a sauce: which one); none picked = an older basket line */
  choices?: MenuChoice[];
  /**
   * a topping, not a dish: it is picked on a dish of these categories (["pizza"]) in the options sheet and
   * priced into that dish's line, in the size of that dish (components/order/pricing.ts → extraVariant)
   */
  extraFor?: string[];
  /** offered beside a dish of these categories in its options sheet, as a line of its own (a sauce next to a pizza) */
  sideFor?: string[];
  order: number;
  updatedAt: string;
};

/* ───────────────────────── tables & reservations ───────────────────────── */

export type TableShape = "round" | "square" | "rect" | "booth";
/** live state set by staff / the POS; "free" tables can still be reserved for a later hour */
export type TableLive = "free" | "occupied" | "blocked";

export type Table = {
  id: string;
  /** what staff call it: "1", "12", "T3" */
  label: string;
  seats: number;
  minSeats?: number;
  zoneId: string;
  shape: TableShape;
  /** position and size on the floor plan, in plan units (settings.floor.width × height) */
  x: number;
  y: number;
  w: number;
  h: number;
  rotation?: number;
  active: boolean;
  live: TableLive;
  /** when the current live state is expected to end (ISO) */
  liveUntil?: string;
  liveNote?: string;
};

export type ReservationStatus = "pending" | "confirmed" | "seated" | "completed" | "cancelled" | "no_show";
export const reservationStatuses: ReservationStatus[] = ["pending", "confirmed", "seated", "completed", "cancelled", "no_show"];

export type Reservation = {
  id: string;
  /** short human code, e.g. "ZK-4821" */
  code: string;
  /** secret for the guest's manage / cancel link */
  token: string;
  date: string;
  time: string;
  durationMin: number;
  guests: number;
  tableIds: string[];
  name: string;
  phone: string;
  email?: string;
  note?: string;
  occasion?: string;
  locale: Locale;
  status: ReservationStatus;
  source: "web" | "admin" | "phone" | "telegram" | "pos";
  remindedAt?: string;
  /** sample row from the seed (panel → Ustawienia → "Usuń dane demo") */
  demo?: boolean;
  createdAt: string;
  updatedAt: string;
};

/* ───────────────────────────── orders ───────────────────────────── */

export type OrderStatus = "new" | "accepted" | "preparing" | "ready" | "on_the_way" | "delivered" | "picked_up" | "cancelled";
export const orderStatuses: OrderStatus[] = ["new", "accepted", "preparing", "ready", "on_the_way", "delivered", "picked_up", "cancelled"];
export type PaymentMethod = "cash" | "card_on_delivery" | "online";

export type OrderLine = {
  itemId: string;
  variantId?: string;
  /** half-and-half pizza: the pizza on the other half (same size; `itemId` is the smaller id of the two) */
  halfId?: string;
  /** the picked choice of the dish (MenuItem.choices) */
  choice?: string;
  /** toppings priced into this line: "itemId:choiceId" (or "itemId" for a topping without choices) */
  extras?: string[];
  /** snapshot of the Polish name (+ variant, + choice and toppings) at order time */
  name: string;
  qty: number;
  /** the dish and its toppings, one piece */
  unitPrice: number;
  note?: string;
};

export type OrderAddress = {
  street: string;
  city: string;
  postal?: string;
  /** floor, intercom code, "dzwonić do bramy" */
  note?: string;
  lat?: number;
  lng?: number;
};

export type Order = {
  id: string;
  /** short human code, e.g. "Z-318" */
  code: string;
  /** secret of the public tracking link /track/<token> */
  token: string;
  type: "delivery" | "pickup";
  lines: OrderLine[];
  subtotal: number;
  deliveryFee: number;
  /** sum of the items' packaging charges (already included in `total`) */
  packagingFee?: number;
  tip: number;
  total: number;
  payment: { method: PaymentMethod; status: "unpaid" | "paid" | "refunded"; provider?: string; ref?: string };
  customer: { name: string; phone: string; email?: string };
  address?: OrderAddress;
  /** "asap" or an ISO timestamp the guest asked for */
  when: string;
  note?: string;
  locale: Locale;
  status: OrderStatus;
  history: { status: OrderStatus; at: string; by?: string }[];
  driverId?: string;
  /** promised delivery / pickup time (ISO); moves when the kitchen or the driver updates it */
  promisedAt?: string;
  /** live delivery state, written by the driver's phone */
  delivery?: {
    startedAt?: string;
    lat?: number;
    lng?: number;
    heading?: number;
    speed?: number;
    updatedAt?: string;
    /** minutes left and metres left, recomputed on every position update */
    etaMin?: number;
    distanceM?: number;
    /** route polyline [lat, lng][] from the routing service (may be missing → straight line) */
    route?: [number, number][];
    deliveredAt?: string;
    cashCollected?: boolean;
  };
  /**
   * The "Czy smakowało?" e-mail (lib/followup.ts), decided once per order: "sent" (also only logged
   * or failed: see the mails), "rated" (the guest had already rated it), "late" (its moment passed).
   */
  followup?: { at: string; result: "sent" | "rated" | "late" };
  demo?: boolean;
  createdAt: string;
  updatedAt: string;
};

export type Driver = {
  id: string;
  name: string;
  phone: string;
  /** secret of the personal link /driver/<token> */
  token: string;
  vehicle?: string;
  active: boolean;
  lat?: number;
  lng?: number;
  lastSeenAt?: string;
};

/* ───────────────────────────── reviews ───────────────────────────── */

export type ReviewStatus = "pending" | "published" | "hidden";
export type Review = {
  id: string;
  rating: 1 | 2 | 3 | 4 | 5;
  name: string;
  text: string;
  locale: Locale;
  source: "site" | "order" | "tip" | "qr";
  /** optional e-mail / phone the guest left so the owner can get back to them */
  contact?: string;
  /**
   * public URL of the one picture the guest attached (stored by `storeUpload(file, "reviews")` through
   * POST /api/reviews/photo). Shown on the site only while the review itself is published.
   */
  photo?: string;
  status: ReviewStatus;
  /** the guest was shown the "share it on Google" step */
  googlePrompted?: boolean;
  reply?: { text: string; at: string };
  /** left on the tracking page of this order (its tracking token proved it): id and code of the order */
  orderId?: string;
  orderCode?: string;
  demo?: boolean;
  createdAt: string;
  publishedAt?: string;
};

/* ───────────────────────────── tips ───────────────────────────── */

export type Staff = {
  id: string;
  name: string;
  role: L10n;
  /** uploaded photo or nothing (initials are drawn) */
  avatar?: string;
  accent: Accent;
  active: boolean;
  /** where the owner pays this person out: phone number for BLIK, account number, or cash */
  payout: { method: "blik" | "account" | "cash"; value?: string };
};

export type TipCard = {
  id: string;
  /** short public code in the link /t/<code> — this URL goes into the QR code and the NFC tag */
  code: string;
  label: string;
  /** person = one waiter; split = fixed shares between several people; pool = equal split of everyone active */
  mode: "person" | "split" | "pool";
  staffIds: string[];
  /** split mode: weight per staff id (any positive numbers; normalised to 100 %) */
  weights?: Record<string, number>;
  design: "ink" | "cream" | "wine";
  active: boolean;
  scans: number;
  createdAt: string;
};

export type Tip = {
  id: string;
  cardId: string;
  amount: number;
  /** payment-provider fee kept out of the shares (0 in demo mode) */
  fee: number;
  shares: { staffId: string; amount: number }[];
  message?: string;
  rating?: number;
  payment: { method: "blik" | "card" | "demo"; status: "pending" | "paid" | "failed"; provider?: string; ref?: string };
  payoutId?: string;
  /**
   * A tip left on the tracking page after the order arrived (cardId is then ORDER_TIP_CARD, lib/tips.ts):
   * the order, and the driver who brought it — its one share is the driver's (a driver id, not a staff id).
   * A pickup has no driver: the tip is the team's, shared like the pool card.
   */
  orderId?: string;
  driverId?: string;
  demo?: boolean;
  createdAt: string;
};

export type Payout = {
  id: string;
  staffId: string;
  amount: number;
  tipIds: string[];
  method: "blik" | "account" | "cash";
  note?: string;
  at: string;
};

/* ───────────────────────────── mail ───────────────────────────── */

export type MailCategory = "reservation" | "order" | "catering" | "event" | "complaint" | "job" | "supplier" | "spam" | "other";
export type Mail = {
  id: string;
  direction: "in" | "out";
  from: string;
  to: string;
  subject: string;
  text: string;
  html?: string;
  at: string;
  /** in: new → summarised → replied / ignored · out: sent / failed / logged (no mail provider configured) */
  status: "new" | "summarised" | "replied" | "ignored" | "sent" | "failed" | "logged";
  summary?: string;
  category?: MailCategory;
  /** AI draft of the answer, waiting for ✅ */
  draft?: string;
  replyToId?: string;
  /** what this message belongs to */
  related?: { type: "order" | "reservation" | "review" | "tip"; id: string };
  messageId?: string;
  locale?: Locale;
  /** outgoing template name: "order_confirmed", "reservation_reminder", … */
  template?: string;
  demo?: boolean;
};

/* ─────────────────────── POS / screens integration ─────────────────────── */

export type PosEvent = {
  id: string;
  at: string;
  direction: "in" | "out";
  /** "table.status", "menu.availability", "order.created", "reservation.created", … */
  type: string;
  payload: unknown;
  /** in: applied / waiting for the owner's ✅ / rejected · out: delivered / failed */
  status: "applied" | "pending" | "rejected" | "delivered" | "failed";
  /** one human line for the confirmation prompt: "Margherita 30 cm: 32 zł → 34 zł" */
  summary?: string;
  note?: string;
};

/* ───────────────────────────── settings ───────────────────────────── */

export type DayHours = { day: 0 | 1 | 2 | 3 | 4 | 5 | 6; open: string; close: string; closed?: boolean };

export type DeliveryZone = { id: string; name: string; radiusKm: number; fee: number; minOrder: number; etaMin: number };

export type FloorZone = { id: string; name: L10n; accent: Accent };
export type FloorDecor = { id: string; kind: "wall" | "bar" | "door" | "window" | "plant" | "fireplace" | "stairs" | "label"; x: number; y: number; w: number; h: number; rotation?: number; text?: L10n };

export type Settings = {
  name: string;
  tagline: L10n;
  about: L10n;
  contact: {
    phone: string;
    phone2?: string;
    email: string;
    street: string;
    postal: string;
    city: string;
    lat: number;
    lng: number;
    mapsUrl: string;
    /** "write a review" link of the Google Business profile */
    googleReviewUrl: string;
    /** shown next to the Google button; edited by hand in the panel (no Google Cloud needed) */
    googleRating?: number;
    googleCount?: number;
    facebook?: string;
    instagram?: string;
    tiktok?: string;
    tripadvisor?: string;
  };
  /** 0 = Sunday … 6 = Saturday */
  hours: DayHours[];
  specialDays: { date: string; closed?: boolean; open?: string; close?: string; note?: L10n }[];
  /** banner on every page: "kuchnia dziś do 20:00", "czas oczekiwania 60 min" */
  notice: { active: boolean; text: L10n; tone: "info" | "warn"; until?: string };
  delivery: {
    enabled: boolean;
    paused: boolean;
    pauseNote?: L10n;
    /** extra minutes added to every promise when the kitchen is busy */
    delayMin: number;
    prepMin: number;
    zones: DeliveryZone[];
    /** grosze; 0 = never free */
    freeFrom: number;
    payments: PaymentMethod[];
    /** last moment an order is accepted, "21:30" */
    lastOrderTime: string;
    /** half-and-half pizzas can be ordered (missing = yes) */
    halves?: boolean;
  };
  pickup: { enabled: boolean; prepMin: number };
  reservations: {
    enabled: boolean;
    /** minutes between bookable start times (15 by default; the panel offers 15 / 30 / 60) */
    slotMin: number;
    durationMin: number;
    maxGuests: number;
    /** earliest bookable time from now, minutes */
    leadMin: number;
    maxDaysAhead: number;
    autoConfirm: boolean;
    /** shown on the booking screen: tables may run late by this many minutes */
    delayMin: number;
    reminderHours: number;
  };
  reviews: {
    /** ratings at or above this are published on the site at once; lower ones wait for the owner */
    publishMinStars: number;
    /** ratings at or above this are invited to repeat the review on Google */
    googleMinStars: number;
  };
  daily: { mode: "auto" | "manual"; itemId?: string; note?: L10n };
  tips: { presets: number[]; thanks: L10n };
  floor: { width: number; height: number; zones: FloorZone[]; decor: FloorDecor[] };
  integrations: {
    /** secret of the staff screen /screen/<token> (floor + kitchen display for a tablet or TV) */
    screenToken: string;
    pos: {
      enabled: boolean;
      provider: string;
      /** key the POS sends in `x-api-key` when it calls /api/pos/* */
      apiKey: string;
      /** where we POST our own events (new order, reservation, menu change); empty = off */
      webhookUrl: string;
      /** HMAC-SHA256 secret for signing both directions (`x-signature`) */
      secret: string;
      /** incoming changes to the menu wait for the owner's ✅ instead of applying at once */
      requireConfirm: boolean;
      /** our own menu / hours changes wait for one more ✅ before they are sent to the POS (default: true) */
      confirmOutgoing?: boolean;
    };
  };
  /** editable site copy: key → text; keys not present fall back to lib/dict */
  texts: Record<string, L10n>;
  updatedAt: string;
};

/* ───────────────────────────── database ───────────────────────────── */

export type Collections = {
  categories: MenuCategory;
  items: MenuItem;
  tables: Table;
  reservations: Reservation;
  orders: Order;
  drivers: Driver;
  reviews: Review;
  staff: Staff;
  tipCards: TipCard;
  tips: Tip;
  payouts: Payout;
  mails: Mail;
  posEvents: PosEvent;
};
export type CollectionName = keyof Collections;
export const collectionNames: CollectionName[] = ["categories", "items", "tables", "reservations", "orders", "drivers", "reviews", "staff", "tipCards", "tips", "payouts", "mails", "posEvents"];

export type Database = { settings: Settings } & { [K in CollectionName]: Collections[K][] };

export type PageView = { at: string; path: string; locale: string; country?: string; device: string; referrer?: string; visitor: string };
