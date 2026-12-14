"use client";

/**
 * What Baszta remembers during one visit (sessionStorage, key `zk_pet`): when it was last offended,
 * how many times, and which line of each list it said last, so it never repeats itself in a row.
 * An offence fades: it sulks for a few minutes (longer each time it was offended in this visit),
 * then makes up once and is its old self again.
 */
const KEY = "zk_pet";
const SULK_MS = 3 * 60_000;
/** this many teases (taps or drags) within TEASE_MS and it has had enough */
export const TEASE_LIMIT = 4;
const TEASE_MS = 15_000;

type Visit = { offendedAt?: number; times?: number; next?: Record<string, number> };

function read(): Visit {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) || "{}") as Visit;
  } catch {
    return {};
  }
}
function write(v: Visit) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(v));
  } catch {
    /* private mode: it forgets, nothing else */
  }
}

/** calm: its usual self; sulky: still offended; makeUp: the offence has just faded (said once) */
export type Temper = "calm" | "sulky" | "makeUp";

export function temper(now = Date.now()): Temper {
  const v = read();
  if (!v.offendedAt) return "calm";
  return now - v.offendedAt < SULK_MS * Math.min(3, v.times ?? 1) ? "sulky" : "makeUp";
}

/** the make-up line was said: the offence is forgiven (the count stays, so the next sulk is longer) */
export function forgive() {
  const v = read();
  delete v.offendedAt;
  write(v);
}

export function offend(now = Date.now()) {
  const v = read();
  write({ ...v, offendedAt: now, times: (v.times ?? 0) + 1 });
}

/** the next line of a list, one after another through the visit */
export function pick(list: readonly string[], key: string): string {
  if (!list.length) return "";
  const v = read();
  const next = v.next ?? {};
  const i = (next[key] ?? 0) % list.length;
  write({ ...v, next: { ...next, [key]: i + 1 } });
  return list[i];
}

/** teases in the last few seconds, shared by both pets of the page */
const teases: number[] = [];
export function tease(now = Date.now()): number {
  teases.push(now);
  while (teases.length && now - teases[0] > TEASE_MS) teases.shift();
  return teases.length;
}
export function calmDown() {
  teases.length = 0;
}

/**
 * The field's own label inside a sentence: "Telefon" → "telefon" in the middle of a line, as it is
 * after a full stop. Labels in capitals (NIP) and a trailing "*" are left alone / dropped.
 */
export function say(template: string, what: string): string {
  const label = what.replace(/\s*\*\s*$/, "").trim();
  const at = template.indexOf("{what}");
  if (at < 0) return template;
  const before = template.slice(0, at).trimEnd();
  const start = !before || /[.!?]$/.test(before);
  const word = !start && label.length > 1 && label[1] === label[1].toLocaleLowerCase() ? label[0].toLocaleLowerCase() + label.slice(1) : label;
  // a label that ends in "?" or "!" needs no full stop after it
  return template.replace("{what}", word).replace(/([?!])\./g, "$1");
}
