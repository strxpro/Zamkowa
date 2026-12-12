import { db } from "@/lib/db";
import { fill } from "@/lib/dict";
import { reserve } from "@/lib/dict/reserve";
import { isLocale } from "@/lib/i18n";
import { abs } from "@/lib/site";
import { instant } from "@/lib/util";

export const dynamic = "force-dynamic";

/** 2026-12-14T17:00:00.000Z → 20261214T170000Z */
const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
/** RFC 5545 text escaping */
const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/([,;])/g, "\\$1");

/** GET /api/reservations/<token>/ics — the visit as a calendar file ("Dodaj do kalendarza"). */
export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const r = token.length >= 12 ? await db.find("reservations", (x) => x.token === token) : undefined;
  if (!r) return new Response("Not found", { status: 404 });
  const lang = new URL(request.url).searchParams.get("lang");
  const d = reserve[isLocale(lang) ? lang : r.locale].manage.ics;
  const s = await db.settings();
  const start = instant(r.date, r.time);
  const end = new Date(start.getTime() + r.durationMin * 60000);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Zamkowa Skoczow//Rezerwacje//PL",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${r.id}@zamkowa`,
    `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${stamp(start)}`,
    `DTEND:${stamp(end)}`,
    `SUMMARY:${esc(fill(d.summary, { n: r.guests }))}`,
    `LOCATION:${esc(`${s.name}, ${s.contact.street}, ${s.contact.postal} ${s.contact.city}`)}`,
    `DESCRIPTION:${esc(fill(d.description, { code: r.code, url: abs(`/r/${r.token}`) }))}`,
    `URL:${abs(`/r/${r.token}`)}`,
    `STATUS:${r.status === "cancelled" || r.status === "no_show" ? "CANCELLED" : r.status === "pending" ? "TENTATIVE" : "CONFIRMED"}`,
    "BEGIN:VALARM",
    "TRIGGER:-PT2H",
    "ACTION:DISPLAY",
    `DESCRIPTION:${esc(fill(d.summary, { n: r.guests }))}`,
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return new Response(lines.join("\r\n") + "\r\n", {
    headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": `attachment; filename="zamkowa-${r.code}.ics"`, "Cache-Control": "no-store" },
  });
}
