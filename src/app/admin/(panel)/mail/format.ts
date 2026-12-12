/** Small pure helpers shared by the mail screens (server and client). */
import type { Mail, MailCategory } from "@/lib/types";
import type { Tone } from "../ui";

export const categoryLabel: Record<MailCategory, string> = {
  reservation: "Rezerwacja",
  order: "Zamówienie",
  catering: "Catering",
  event: "Impreza",
  complaint: "Reklamacja",
  job: "Praca",
  supplier: "Dostawca",
  spam: "Spam",
  other: "Inne",
};
export const categoryTone: Record<MailCategory, Tone> = { reservation: "info", order: "info", catering: "info", event: "info", complaint: "bad", job: "muted", supplier: "muted", spam: "muted", other: "muted" };

/** incoming mail that still waits for the owner's decision */
export const isWaiting = (m: Mail) => m.direction === "in" && (m.status === "new" || m.status === "summarised");

export function statusBadge(m: Mail): { label: string; tone: Tone } {
  switch (m.status) {
    case "new":
      return { label: "Nowa — czytam…", tone: "accent" };
    case "summarised":
      return { label: "Czeka na odpowiedź", tone: "accent" };
    case "replied":
      return { label: "Odpowiedziano", tone: "ok" };
    case "ignored":
      return { label: "Bez odpowiedzi", tone: "muted" };
    case "sent":
      return { label: "Wysłane", tone: "ok" };
    case "failed":
      return { label: "Nie wyszło — błąd", tone: "bad" };
    case "logged":
      return { label: "Tylko zapisane — nie wyszło", tone: "warn" };
  }
}

const TEMPLATE: [RegExp, string][] = [
  [/^auto_reply$/, "Autoodpowiedź"],
  [/^reply$/, "Odpowiedź"],
  [/^order/, "Zamówienie"],
  [/^reservation_reminder$/, "Przypomnienie"],
  [/^reservation/, "Rezerwacja"],
  [/^review/, "Opinia"],
  [/^tip/, "Napiwek"],
  [/^owner|^notify|^admin/, "Powiadomienie"],
];
/** outgoing template name → what kind of message it was */
export const templateLabel = (template?: string) => (template ? (TEMPLATE.find(([re]) => re.test(template))?.[1] ?? template.replace(/_/g, " ")) : "Wiadomość");

const fmtDay = new Intl.DateTimeFormat("pl-PL", { timeZone: "Europe/Warsaw", day: "numeric", month: "short" });
const fmtTime = new Intl.DateTimeFormat("pl-PL", { timeZone: "Europe/Warsaw", hour: "2-digit", minute: "2-digit" });
const fmtKey = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Warsaw" });

/** "17:20" today, "wczoraj", otherwise "12 gru" */
export function when(iso: string, now = new Date()): string {
  const at = new Date(iso);
  if (fmtKey.format(at) === fmtKey.format(now)) return fmtTime.format(at);
  if (fmtKey.format(at) === fmtKey.format(new Date(now.getTime() - 86400_000))) return "wczoraj";
  return fmtDay.format(at);
}
/** "12 gru, 17:20" */
export const whenFull = (iso: string) => `${fmtDay.format(new Date(iso))}, ${fmtTime.format(new Date(iso))}`;

export const initials = (name: string) =>
  name
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .trim()
    .split(/\s+/)
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase() || "@";
