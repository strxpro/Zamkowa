import type { Driver, Staff, TipCard } from "../types";

/**
 * DEMO people. They exist so the tip cards, the driver app and the panel can be tried at once —
 * replace them in the panel (Napiwki → Zespół, Dostawy → Kierowcy) before going live.
 */
export const staff: Staff[] = [
  { id: "s-ola", name: "Ola", role: { pl: "Kelnerka", en: "Waitress", it: "Cameriera" }, accent: "wine", active: true, payout: { method: "blik", value: "" } },
  { id: "s-kuba", name: "Kuba", role: { pl: "Kelner", en: "Waiter", it: "Cameriere" }, accent: "forest", active: true, payout: { method: "blik", value: "" } },
  { id: "s-magda", name: "Magda", role: { pl: "Barmanka", en: "Bartender", it: "Barista" }, accent: "plum", active: true, payout: { method: "blik", value: "" } },
  { id: "s-kuchnia", name: "Kuchnia", role: { pl: "Zespół kuchni", en: "The kitchen team", it: "La brigata di cucina" }, accent: "saffron", active: true, payout: { method: "cash" } },
];

const at = "2026-01-01T10:00:00.000Z";
export const tipCards: TipCard[] = [
  { id: "c-ola", code: "ola", label: "Ola — wizytówka osobista", mode: "person", staffIds: ["s-ola"], design: "wine", active: true, scans: 0, createdAt: at },
  { id: "c-kuba", code: "kuba", label: "Kuba — wizytówka osobista", mode: "person", staffIds: ["s-kuba"], design: "ink", active: true, scans: 0, createdAt: at },
  { id: "c-sala", code: "sala", label: "Sala + kuchnia (60 / 40)", mode: "split", staffIds: ["s-ola", "s-kuba", "s-kuchnia"], weights: { "s-ola": 30, "s-kuba": 30, "s-kuchnia": 40 }, design: "cream", active: true, scans: 0, createdAt: at },
  { id: "c-zespol", code: "zespol", label: "Cały zespół po równo", mode: "pool", staffIds: [], design: "ink", active: true, scans: 0, createdAt: at },
];

export const drivers: Driver[] = [
  { id: "d-marek", name: "Marek", phone: "+48 600 000 001", token: "demo-kierowca-marek", vehicle: "Škoda Fabia", active: true },
  { id: "d-ania", name: "Ania", phone: "+48 600 000 002", token: "demo-kierowca-ania", vehicle: "skuter", active: true },
];
