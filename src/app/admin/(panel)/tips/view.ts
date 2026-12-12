/**
 * Shapes the tips screen passes from the server page to its client parts, plus the small pure
 * helpers both sides use. No server imports here.
 */
import type { Accent, Payout, Staff, TipCard } from "@/lib/types";

export type PayMethod = Payout["method"];
export const METHOD_LABEL: Record<PayMethod, string> = { blik: "BLIK", account: "Przelew", cash: "Gotówka" };
export const MODE_LABEL: Record<TipCard["mode"], string> = { person: "Osoba", split: "Podział", pool: "Wspólna pula" };
export const DESIGN_LABEL: Record<TipCard["design"], string> = { ink: "Grafit", cream: "Krem", wine: "Czerwień" };

export type PersonView = {
  id: string;
  name: string;
  role: { pl: string; en: string; it: string };
  avatar?: string;
  accent: Accent;
  active: boolean;
  payout: Staff["payout"];
  /** grosze still owed (open shares) and how many tips they come from */
  owed: number;
  open: number;
  /** part of `owed` that comes from simulated tips */
  demo: number;
  /** has shares or payouts: can be switched off, not removed */
  history: boolean;
};

export type CardView = {
  id: string;
  code: string;
  label: string;
  mode: TipCard["mode"];
  staffIds: string[];
  weights: Record<string, number>;
  design: TipCard["design"];
  active: boolean;
  scans: number;
  collected: number;
  count: number;
  /** absolute link printed in the QR code and written to the NFC tag */
  url: string;
  /** who a tip left now would go to, with whole percentages */
  recipients: { id: string; name: string; percent: number }[];
};

export type TipView = {
  id: string;
  amount: number;
  fee: number;
  at: string;
  card: string;
  rating?: number;
  message?: string;
  method: "blik" | "card" | "demo";
  demo: boolean;
  shares: { name: string; amount: number; paid: boolean }[];
};

export type PayoutView = { id: string; name: string; amount: number; method: PayMethod; note?: string; at: string; tips: number };

/** "BLIK · 600 100 200", "Przelew · PL61 …", "Gotówka" */
export function payoutLine(p: Staff["payout"]): string {
  return p.value ? `${METHOD_LABEL[p.method]} · ${p.value}` : METHOD_LABEL[p.method];
}

/**
 * Whole percentages that add up to 100 — the same rule the money follows (lib/tips.ts `splitExact`):
 * round every part down, give what is left to the largest part.
 */
export function percents(weights: number[]): number[] {
  const w = weights.map((x) => Math.max(0, Math.round(x * 1000)));
  const sum = w.reduce((a, b) => a + b, 0);
  if (!w.length || sum <= 0) return w.map(() => 0);
  const parts = w.map((x) => Math.floor((100 * x) / sum));
  const rest = 100 - parts.reduce((a, b) => a + b, 0);
  let top = 0;
  for (let i = 1; i < parts.length; i++) if (parts[i] > parts[top]) top = i;
  parts[top] += rest;
  return parts;
}

/** The split in plain words: "Ola 30% · Kuba 30% · Kuchnia 40%", "po równo: Ola, Kuba", "Ola". */
export function splitWords(mode: TipCard["mode"], recipients: { name: string; percent: number }[]): string {
  if (!recipients.length) return "";
  if (mode === "person") return recipients[0].name;
  if (mode === "pool") return `po równo: ${recipients.map((r) => r.name).join(", ")}`;
  return recipients.map((r) => `${r.name} ${r.percent}%`).join(" · ");
}

const DAY = new Intl.DateTimeFormat("pl-PL", { timeZone: "Europe/Warsaw", day: "numeric", month: "short" });
const TIME = new Intl.DateTimeFormat("pl-PL", { timeZone: "Europe/Warsaw", hour: "2-digit", minute: "2-digit" });
/** "12 gru, 18:57" in restaurant time */
export const when = (iso: string) => `${DAY.format(new Date(iso))}, ${TIME.format(new Date(iso))}`;

/** A link to this very computer (dev address): fine for trying things out, useless on a printed card. */
export const isLocalLink = (url: string) => /^https?:\/\/(localhost|127\.|0\.0\.0\.0|\[::1\])/i.test(url);
