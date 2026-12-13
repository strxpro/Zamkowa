"use server";
/**
 * Server actions of the settings screen. One action per card ("Zapisz" saves only that card), each
 * starts with `requireAdmin()`, validates everything again on the server and answers in plain Polish.
 */
import { after } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { weekGroups } from "@/lib/hours";
import { same, type L10n } from "@/lib/i18n";
import { posQueue } from "@/lib/pos";
import type { DayHours, DeliveryZone, PaymentMethod, Settings } from "@/lib/types";
import { local } from "@/lib/util";
import { aiKeyed, translatePl } from "../translate";
import { demoCollections, removeDemoRows, restoreSeed, type DemoCollection } from "./demo-ops";
import { defaultTexts, placeholders } from "./texts-data";

export type Result = { ok: string } | { error: string };

const firstIssue = (error: z.ZodError) => error.issues[0]?.message ?? "Sprawdź wpisane dane.";
const timeRe = /^([01]\d|2[0-3]):[0-5]\d$/;
const dateRe = /^\d{4}-\d{2}-\d{2}$/;

/* ───────────────────────── contact ───────────────────────── */

export type ContactInput = {
  name: string;
  phone: string;
  phone2: string;
  email: string;
  street: string;
  postal: string;
  city: string;
  lat: number;
  lng: number;
  mapsUrl: string;
  facebook: string;
  instagram: string;
  tiktok: string;
  tripadvisor: string;
};

const phoneRe = /^\+?[\d\s()-]{9,24}$/;
const contactSchema = z.object({
  name: z.string().trim().min(1, "Wpisz nazwę restauracji.").max(60, "Nazwa jest za długa."),
  phone: z.string().trim().regex(phoneRe, "Sprawdź główny numer telefonu."),
  phone2: z.string().trim().max(24, "Drugi numer telefonu jest za długi."),
  email: z.string().trim().regex(/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/, "Sprawdź adres e-mail."),
  street: z.string().trim().min(1, "Wpisz ulicę i numer.").max(80, "Adres jest za długi."),
  postal: z.string().trim().regex(/^\d{2}-\d{3}$/, "Kod pocztowy wygląda tak: 43-430."),
  city: z.string().trim().min(1, "Wpisz miejscowość.").max(60, "Nazwa miejscowości jest za długa."),
  lat: z.number("Szerokość geograficzna to liczba, np. 49,8020.").min(-90, "Szerokość geograficzna jest poza zakresem.").max(90, "Szerokość geograficzna jest poza zakresem."),
  lng: z.number("Długość geograficzna to liczba, np. 18,7893.").min(-180, "Długość geograficzna jest poza zakresem.").max(180, "Długość geograficzna jest poza zakresem."),
  mapsUrl: z.string().trim().max(500, "Link do map jest za długi."),
  facebook: z.string().trim().max(300, "Link do Facebooka jest za długi."),
  instagram: z.string().trim().max(300, "Link do Instagrama jest za długi."),
  tiktok: z.string().trim().max(300, "Link do TikToka jest za długi."),
  tripadvisor: z.string().trim().max(300, "Link do Tripadvisora jest za długi."),
});

/** "" stays empty; "facebook.com/zamkowa" gets https://; anything that is not a web address → null. */
function webAddress(raw: string): string | null {
  if (!raw) return "";
  const text = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    return new URL(text).hostname.includes(".") ? text : null;
  } catch {
    return null;
  }
}

export async function saveContact(raw: ContactInput): Promise<Result> {
  await requireAdmin();
  const parsed = contactSchema.safeParse(raw);
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const v = parsed.data;
  if (v.phone2 && !phoneRe.test(v.phone2)) return { error: "Sprawdź drugi numer telefonu." };

  const links = { mapsUrl: webAddress(v.mapsUrl), facebook: webAddress(v.facebook), instagram: webAddress(v.instagram), tiktok: webAddress(v.tiktok), tripadvisor: webAddress(v.tripadvisor) };
  const names: Record<keyof typeof links, string> = { mapsUrl: "do Map Google", facebook: "do Facebooka", instagram: "do Instagrama", tiktok: "do TikToka", tripadvisor: "do Tripadvisora" };
  for (const key of Object.keys(links) as (keyof typeof links)[]) if (links[key] === null) return { error: `Link ${names[key]} nie wygląda na adres strony.` };

  await db.updateSettings((s) => {
    s.name = v.name;
    const c = s.contact;
    c.phone = v.phone;
    c.email = v.email;
    c.street = v.street;
    c.postal = v.postal;
    c.city = v.city;
    c.lat = Math.round(v.lat * 1e6) / 1e6;
    c.lng = Math.round(v.lng * 1e6) / 1e6;
    // without an own link the pin itself is the link
    c.mapsUrl = links.mapsUrl || `https://www.google.com/maps/search/?api=1&query=${c.lat},${c.lng}`;
    if (v.phone2) c.phone2 = v.phone2;
    else delete c.phone2;
    for (const key of ["facebook", "instagram", "tiktok", "tripadvisor"] as const) {
      const link = links[key];
      if (link) c[key] = link;
      else delete c[key];
    }
  });
  return { ok: "Dane kontaktowe zapisane" };
}

/* ───────────────────────── opening hours ───────────────────────── */

export type HoursInput = {
  days: { day: number; open: string; close: string; closed: boolean }[];
  special: { date: string; closed: boolean; open: string; close: string; note: string }[];
};

const inDay = ["w niedzielę", "w poniedziałek", "we wtorek", "w środę", "w czwartek", "w piątek", "w sobotę"];
const shortDay = ["nd", "pn", "wt", "śr", "cz", "pt", "sb"];
const plDate = (date: string) => `${Number(date.slice(8, 10))}.${date.slice(5, 7)}`;

const hoursLine = (settings: Pick<Settings, "hours">) =>
  weekGroups(settings)
    .map((g) => `${shortDay[g.from]}${g.from === g.to ? "" : `–${shortDay[g.to]}`} ${g.closed ? "zamknięte" : `${g.open}–${g.close}`}`)
    .join(", ");

export async function saveHours(raw: HoursInput): Promise<Result> {
  await requireAdmin();
  const days = Array.isArray(raw?.days) ? raw.days : [];
  const special = Array.isArray(raw?.special) ? raw.special : [];
  if (days.length !== 7 || new Set(days.map((d) => d.day)).size !== 7) return { error: "Brakuje któregoś dnia tygodnia. Odśwież stronę i spróbuj jeszcze raz." };

  const hours: DayHours[] = [];
  for (const day of [1, 2, 3, 4, 5, 6, 0] as const) {
    const d = days.find((x) => x.day === day);
    if (!d || !timeRe.test(d.open) || !timeRe.test(d.close)) return { error: `Sprawdź godziny ${inDay[day]}.` };
    if (!d.closed && d.open === d.close) return { error: `Godzina otwarcia i zamknięcia ${inDay[day]} jest taka sama.` };
    hours.push(d.closed ? { day, open: d.open, close: d.close, closed: true } : { day, open: d.open, close: d.close });
  }

  const today = local().date;
  const current = await db.settings();
  const seen = new Set<string>();
  const rows: { date: string; closed: boolean; open: string; close: string; note: string }[] = [];
  for (const s of special.slice(0, 60)) {
    if (!dateRe.test(String(s.date)) || Number.isNaN(Date.parse(`${s.date}T12:00:00Z`))) return { error: "Wybierz datę każdego dnia wyjątkowego." };
    if (s.date < today) continue; // days that have passed drop off the list
    if (seen.has(s.date)) return { error: `Dzień ${plDate(s.date)} jest na liście dwa razy.` };
    seen.add(s.date);
    if (!s.closed) {
      if (!timeRe.test(s.open) || !timeRe.test(s.close)) return { error: `Wpisz godziny na ${plDate(s.date)} albo zaznacz, że jest zamknięte.` };
      if (s.open === s.close) return { error: `Godzina otwarcia i zamknięcia ${plDate(s.date)} jest taka sama.` };
    }
    rows.push({ date: s.date, closed: Boolean(s.closed), open: s.open, close: s.close, note: String(s.note ?? "").trim().slice(0, 120) });
  }
  rows.sort((a, b) => a.date.localeCompare(b.date));

  // notes are written in Polish; only new or changed ones go to the translator
  const fresh: Record<string, string> = {};
  for (const r of rows) {
    const before = current.specialDays.find((d) => d.date === r.date)?.note;
    if (r.note && before?.pl !== r.note) fresh[r.date] = r.note;
  }
  let notes: Record<string, L10n> = {};
  let translated = true;
  if (Object.keys(fresh).length) {
    if (aiKeyed()) ({ texts: notes, translated } = await translatePl(fresh, 15_000));
    else {
      notes = Object.fromEntries(Object.entries(fresh).map(([k, v]) => [k, same(v)]));
      translated = false;
    }
  }

  const specialDays: Settings["specialDays"] = rows.map((r) => {
    const before = current.specialDays.find((d) => d.date === r.date)?.note;
    const note = r.note ? (notes[r.date] ?? before ?? same(r.note)) : undefined;
    return { date: r.date, ...(r.closed ? { closed: true } : { open: r.open, close: r.close }), ...(note ? { note } : {}) };
  });

  await db.updateSettings((s) => {
    s.hours = hours;
    s.specialDays = specialDays;
  });

  const plain = (list: Settings["specialDays"]) => JSON.stringify(list.map((d) => [d.date, d.closed ?? false, d.open ?? "", d.close ?? ""]));
  const weekChanged = hoursLine(current) !== hoursLine({ hours });
  const specialChanged = plain(current.specialDays.filter((d) => d.date >= today)) !== plain(specialDays);
  if (weekChanged || specialChanged) {
    const parts = [
      weekChanged ? `Nowe godziny otwarcia: ${hoursLine({ hours })}` : "",
      specialChanged ? `Dni wyjątkowe: ${specialDays.map((d) => `${plDate(d.date)} ${d.closed ? "zamknięte" : `${d.open}–${d.close}`}`).join(", ") || "brak"}` : "",
    ].filter(Boolean);
    const send = () => posQueue("hours.changed", { hours, specialDays }, parts.join(" · "));
    try {
      after(send);
    } catch {
      void send();
    }
  }
  return { ok: translated ? "Godziny zapisane" : "Godziny zapisane. Dopiski zostały po polsku we wszystkich językach." };
}

/* ───────────────────────── delivery & pickup ───────────────────────── */

export type DeliveryInput = {
  enabled: boolean;
  lastOrderTime: string;
  prepMin: number;
  pickupEnabled: boolean;
  pickupPrepMin: number;
  /** grosze; 0 = never free */
  freeFrom: number;
  /** half-and-half pizzas can be ordered */
  halves: boolean;
  zones: { id?: string; name: string; radiusKm: number; fee: number; minOrder: number; etaMin: number }[];
};

const grosze = (what: string) => z.number(`${what}: wpisz kwotę.`).int(`${what}: wpisz kwotę.`).min(0, `${what} nie może być poniżej zera.`).max(1_000_000, `${what}: ta kwota jest za duża.`);
const minutes = (what: string, min: number) => z.number(`${what}: wpisz liczbę minut.`).int(`${what}: wpisz pełne minuty.`).min(min, `${what}: przynajmniej ${min} min.`).max(240, `${what}: najwyżej 240 min.`);
const deliverySchema = z.object({
  enabled: z.boolean(),
  lastOrderTime: z.string().regex(timeRe, "Wpisz godzinę ostatniego zamówienia, np. 21:30."),
  prepMin: minutes("Czas przygotowania zamówienia z dowozem", 5),
  pickupEnabled: z.boolean(),
  pickupPrepMin: minutes("Czas przygotowania odbioru", 5),
  freeFrom: grosze("Darmowa dostawa"),
  halves: z.boolean(),
  zones: z
    .array(
      z.object({
        id: z.string().max(40).optional(),
        name: z.string().trim().min(1, "Każda strefa potrzebuje nazwy, np. „Skoczów”.").max(40, "Nazwa strefy jest za długa."),
        radiusKm: z.number("Wpisz promień każdej strefy w kilometrach.").min(0.1, "Promień strefy musi być większy od zera.").max(60, "Promień strefy jest za duży."),
        fee: grosze("Cena dowozu"),
        minOrder: grosze("Minimalne zamówienie"),
        etaMin: minutes("Czas dojazdu", 0),
      }),
    )
    .max(12, "Najwyżej 12 stref dowozu."),
});

export async function saveDelivery(raw: DeliveryInput): Promise<Result> {
  await requireAdmin();
  const parsed = deliverySchema.safeParse(raw);
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const v = parsed.data;
  if (v.enabled && !v.zones.length) return { error: "Dodaj przynajmniej jedną strefę dowozu albo wyłącz dowóz." };

  const used = new Set<string>();
  const zones: DeliveryZone[] = v.zones
    .map((z) => ({ ...z, radiusKm: Math.round(z.radiusKm * 10) / 10 }))
    .sort((a, b) => a.radiusKm - b.radiusKm)
    .map((z) => {
      let id = z.id && /^[\w-]{1,24}$/.test(z.id) && !used.has(z.id) ? z.id : "";
      while (!id || used.has(id)) id = `z${Math.random().toString(36).slice(2, 7)}`;
      used.add(id);
      return { id, name: z.name, radiusKm: z.radiusKm, fee: z.fee, minOrder: z.minOrder, etaMin: z.etaMin };
    });
  for (let i = 1; i < zones.length; i++) if (zones[i].radiusKm === zones[i - 1].radiusKm) return { error: `Dwie strefy mają ten sam promień (${String(zones[i].radiusKm).replace(".", ",")} km). Zmień jeden z nich.` };

  await db.updateSettings((s) => {
    s.delivery.enabled = v.enabled;
    s.delivery.lastOrderTime = v.lastOrderTime;
    s.delivery.prepMin = v.prepMin;
    s.delivery.freeFrom = v.freeFrom;
    s.delivery.halves = v.halves;
    s.delivery.zones = zones;
    s.pickup = { ...s.pickup, enabled: v.pickupEnabled, prepMin: v.pickupPrepMin };
  });
  return { ok: "Dostawa i odbiór zapisane" };
}

/* ───────────────────────── payments ───────────────────────── */

const paymentOrder: PaymentMethod[] = ["cash", "card_on_delivery", "online"];

export async function savePayments(methods: string[]): Promise<Result> {
  await requireAdmin();
  const chosen = paymentOrder.filter((m) => Array.isArray(methods) && methods.includes(m));
  if (!chosen.length) return { error: "Zostaw przynajmniej jeden sposób płatności." };
  await db.updateSettings((s) => {
    s.delivery.payments = chosen;
  });
  return { ok: "Sposoby płatności zapisane" };
}

/* ───────────────────────── site texts ───────────────────────── */

type Three = { pl: string; en: string; it: string };
const three = (v: Three | undefined, max: number): Three => ({ pl: String(v?.pl ?? "").trim().slice(0, max), en: String(v?.en ?? "").trim().slice(0, max), it: String(v?.it ?? "").trim().slice(0, max) });

export async function saveIntro(raw: { tagline: Three; about: Three }): Promise<Result> {
  await requireAdmin();
  const tagline = three(raw?.tagline, 160);
  const about = three(raw?.about, 1200);
  if (!tagline.pl) return { error: "Wpisz hasło po polsku." };
  if (!about.pl) return { error: "Napisz kilka zdań o restauracji po polsku." };
  await db.updateSettings((s) => {
    s.tagline = { pl: tagline.pl, en: tagline.en || tagline.pl, it: tagline.it || tagline.pl };
    s.about = { pl: about.pl, en: about.en || about.pl, it: about.it || about.pl };
  });
  return { ok: "Hasło i opis zapisane" };
}

/** Replace one text of the site. Empty English / Italian keep the built-in wording of that language. */
export async function saveText(key: string, raw: Three): Promise<Result> {
  await requireAdmin();
  const entry = defaultTexts().find((e) => e.key === key);
  if (!entry) return { error: "Tego tekstu nie ma już na stronie. Odśwież listę." };
  const typed = three(raw, 800);
  if (!typed.pl) return { error: "Wpisz nowy tekst albo przywróć domyślny." };
  const value: Three = { pl: typed.pl, en: typed.en || entry.en, it: typed.it || entry.it };

  const needed = placeholders(entry.pl);
  for (const [lang, label] of [["pl", "polskim"], ["en", "angielskim"], ["it", "włoskim"]] as const) {
    const missing = needed.filter((p) => !value[lang].includes(p));
    if (missing.length) return { error: `W tekście ${label} musi zostać ${missing.join(" i ")} — strona wstawia w to miejsce właściwą wartość.` };
  }

  const isDefault = value.pl === entry.pl && value.en === entry.en && value.it === entry.it;
  await db.updateSettings((s) => {
    if (isDefault) delete s.texts[key];
    else s.texts[key] = value;
  });
  return { ok: isDefault ? "To jest tekst domyślny — nic nie zmieniamy" : "Tekst zmieniony na stronie" };
}

export async function resetText(key: string): Promise<Result> {
  await requireAdmin();
  await db.updateSettings((s) => {
    delete s.texts[String(key)];
  });
  return { ok: "Wrócił tekst domyślny" };
}

/* ───────────────────────── demo data ───────────────────────── */

const plural = (n: number, one: string, few: string, many: string) => {
  const d = n % 10;
  const h = n % 100;
  return `${n} ${n === 1 ? one : d >= 2 && d <= 4 && !(h >= 12 && h <= 14) ? few : many}`;
};
const demoWords: Record<DemoCollection, [string, string, string]> = {
  reservations: ["rezerwację", "rezerwacje", "rezerwacji"],
  orders: ["zamówienie", "zamówienia", "zamówień"],
  reviews: ["opinię", "opinie", "opinii"],
  tips: ["napiwek", "napiwki", "napiwków"],
  mails: ["wiadomość", "wiadomości", "wiadomości"],
};

export async function removeDemoData(): Promise<Result> {
  await requireAdmin();
  const removed = await removeDemoRows();
  const parts = demoCollections.filter((name) => removed[name] > 0).map((name) => plural(removed[name], ...demoWords[name]));
  return { ok: parts.length ? `Usunięto: ${parts.join(", ")}` : "Nie było już żadnych danych demo" };
}

export async function restoreStartData(): Promise<Result> {
  await requireAdmin();
  await restoreSeed();
  return { ok: "Przywrócono dane startowe" };
}
