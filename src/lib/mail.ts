import "server-only";
import { db } from "./db";
import type { Locale } from "./i18n";
import { abs } from "./site";
import type { Mail } from "./types";
import { uid } from "./util";

/**
 * Outgoing e-mail. Three ways to send, the first configured one wins:
 *   RESEND_API_KEY (+ NOTIFY_FROM on a verified domain)  → Resend HTTP API
 *   MAIL_WEBHOOK_URL (+ MAIL_WEBHOOK_SECRET)             → a Make.com scenario that sends from Gmail
 *   nothing                                              → the message is only LOGGED
 * Every message — sent, failed or only logged — is stored in the `mails` collection, so the panel
 * (Poczta → Wysłane) always shows what guests received. In the demo nothing leaves the server.
 */
export const mailReady = () => !!(process.env.RESEND_API_KEY || process.env.MAIL_WEBHOOK_URL);
/** the restaurant's own inbox: replies from guests go there */
export const ownerEmail = async () => process.env.NOTIFY_EMAIL || (await db.settings()).contact.email;

export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

async function deliver(opts: { to: string; subject: string; html: string; replyTo?: string }): Promise<"sent" | "failed" | "logged"> {
  const key = process.env.RESEND_API_KEY;
  try {
    if (key) {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: process.env.NOTIFY_FROM ?? "Zamkowa <onboarding@resend.dev>", to: [opts.to], reply_to: opts.replyTo, subject: opts.subject, html: opts.html }),
        signal: AbortSignal.timeout(12_000),
      });
      return res.ok ? "sent" : "failed";
    }
    if (process.env.MAIL_WEBHOOK_URL) {
      const res = await fetch(process.env.MAIL_WEBHOOK_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(process.env.MAIL_WEBHOOK_SECRET ? { "x-mail-secret": process.env.MAIL_WEBHOOK_SECRET } : {}) },
        body: JSON.stringify({ to: opts.to, subject: opts.subject, html: opts.html, replyTo: opts.replyTo ?? "", fromName: "Zamkowa", secret: process.env.MAIL_WEBHOOK_SECRET ?? "" }),
        signal: AbortSignal.timeout(12_000),
      });
      return res.ok ? "sent" : "failed";
    }
  } catch {
    return "failed";
  }
  return "logged";
}

export type SendOpts = {
  to: string;
  subject: string;
  /** inner HTML of the card (use the helpers below) */
  body: string;
  title: string;
  locale?: Locale;
  template?: string;
  related?: Mail["related"];
  replyToId?: string;
  /** plain-text version stored in the log (defaults to the body with tags stripped) */
  text?: string;
};

/** Send (or log) one branded e-mail and store it. Never throws. */
export async function sendMail(o: SendOpts): Promise<Mail> {
  const settings = await db.settings();
  const html = branded(o.title, o.body, `${settings.name} · ${settings.contact.street}, ${settings.contact.postal} ${settings.contact.city} · ${settings.contact.phone}`);
  const from = await ownerEmail();
  const status = o.to ? await deliver({ to: o.to, subject: o.subject, html, replyTo: from }) : "failed";
  const mail: Mail = {
    id: uid(),
    direction: "out",
    from,
    to: o.to,
    subject: o.subject,
    text: o.text ?? o.body.replace(/<br\s*\/?>/g, "\n").replace(/<\/(p|div|tr|h\d)>/g, "\n").replace(/<[^>]+>/g, "").replace(/\n{3,}/g, "\n\n").trim(),
    html,
    at: new Date().toISOString(),
    status,
    template: o.template,
    related: o.related,
    replyToId: o.replyToId,
    locale: o.locale,
  };
  await db.save("mails", mail).catch((e) => console.error("[mail] log", e));
  return mail;
}

/* ───────────────────────── template pieces ───────────────────────── */

const head = "'Bricolage Grotesque','Arial Black','Helvetica Neue',Arial,sans-serif";
const sans = "-apple-system,BlinkMacSystemFont,'Segoe UI','Helvetica Neue',Arial,sans-serif";

export const p = (text: string) => `<p style="margin:0 0 14px">${text}</p>`;
/** big button */
export const cta = (label: string, href: string) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" align="center" style="margin:22px auto 6px"><tr><td style="border-radius:999px;background:#6e1b2e"><a href="${esc(href)}" style="display:inline-block;padding:15px 30px;font:600 16px/1 ${sans};color:#fbf2e4;text-decoration:none;border-radius:999px">${esc(label)}</a></td></tr></table>`;
/** label → value table (order lines, reservation details) */
export const rows = (list: [string, string][]) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:18px 0;border-top:1px solid #eadfcb">${list
    .map(([k, v]) => `<tr><td style="padding:11px 0;border-bottom:1px solid #eadfcb;font:400 14px/1.4 ${sans};color:#6c5d55;text-align:left;vertical-align:top">${esc(k)}</td><td style="padding:11px 0 11px 14px;border-bottom:1px solid #eadfcb;font:600 15px/1.4 ${sans};color:#1a1317;text-align:right">${v}</td></tr>`)
    .join("")}</table>`;
export const small = (text: string) => `<p style="margin:16px 0 0;font:400 13px/1.5 ${sans};color:#6c5d55">${text}</p>`;

/**
 * Branded card: cream paper, a wine "Z" seal, a heavy sans title, saffron rule. Tables + inline styles
 * only, so it looks the same in Gmail, Apple Mail and Outlook.
 */
export function branded(title: string, bodyHtml: string, footer: string) {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"></head>
<body style="margin:0;padding:0;background:#f6efe2;-webkit-font-smoothing:antialiased">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6efe2"><tr><td align="center" style="padding:36px 14px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
    <tr><td align="center" style="padding:0 0 20px">
      <a href="${abs("/")}" style="text-decoration:none"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td align="center" valign="middle" width="60" height="60" style="width:60px;height:60px;border-radius:30px 30px 10px 10px;background:#6e1b2e;color:#f6efe2;font:800 30px/60px ${head};text-align:center">Z</td></tr></table></a>
    </td></tr>
    <tr><td style="background:#fffaf1;border-radius:28px;padding:40px 34px 32px;box-shadow:0 30px 70px -44px rgba(26,19,23,.4)">
      <div style="text-align:center;font:800 30px/1.08 ${head};color:#1a1317;letter-spacing:-.03em">${esc(title)}</div>
      <div style="width:44px;height:3px;margin:20px auto 24px;background:#e9a83a;border-radius:3px;line-height:3px;font-size:0">&nbsp;</div>
      <div style="font:400 16px/1.6 ${sans};color:#2c2227;text-align:center">${bodyHtml}</div>
    </td></tr>
    <tr><td align="center" style="padding:24px 10px 0;font:400 13px/1.6 ${sans};color:#6c5d55">
      <div style="font:800 20px/1.2 ${head};color:#1a1317">Zamkowa</div>
      <div style="margin-top:6px">${esc(footer)}</div>
    </td></tr>
  </table>
</td></tr></table></body></html>`;
}
