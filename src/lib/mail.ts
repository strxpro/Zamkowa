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

/**
 * Headlines in the site's poster face, in capitals: Anton where the reader has it, else the tall
 * condensed blacks mail apps do have (Impact on Windows and macOS, Helvetica Neue Condensed Black
 * on iPhone, Roboto Condensed on Android). No web font is fetched: mail stays free of third parties.
 */
const head = "Anton,Impact,'HelveticaNeue-CondensedBlack','Helvetica Neue Condensed Black','Arial Narrow Bold',sans-serif-condensed,'Arial Black',sans-serif";
/** the face above, set the way .display is on the site */
const poster = (px: number, line: string) => `font-family:${head};font-weight:400;font-size:${px}px;line-height:${line};text-transform:uppercase;letter-spacing:.01em`;
const sans = "-apple-system,BlinkMacSystemFont,'Segoe UI','Helvetica Neue',Arial,sans-serif";

export const p = (text: string) => `<p style="margin:0 0 14px">${text}</p>`;
/** big button: a rounded rectangle like the site's (--r-btn), not a pill */
export const cta = (label: string, href: string) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" align="center" style="margin:22px auto 6px"><tr><td style="border-radius:15px;background:#be1622"><a href="${esc(href)}" style="display:inline-block;padding:16px 30px;font:600 16px/1 ${sans};color:#ffffff;text-decoration:none;border-radius:15px">${esc(label)}</a></td></tr></table>`;
/** label → value table (order lines, reservation details) */
export const rows = (list: [string, string][]) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:18px 0;border-top:1px solid #eadfcb">${list
    .map(([k, v]) => `<tr><td style="padding:11px 0;border-bottom:1px solid #eadfcb;font:400 14px/1.4 ${sans};color:#6c5d55;text-align:left;vertical-align:top">${esc(k)}</td><td style="padding:11px 0 11px 14px;border-bottom:1px solid #eadfcb;font:600 15px/1.4 ${sans};color:#1a1317;text-align:right">${v}</td></tr>`)
    .join("")}</table>`;
export const small = (text: string) => `<p style="margin:16px 0 0;font:400 13px/1.5 ${sans};color:#6c5d55">${text}</p>`;
/**
 * Five big stars, each its own link (`href(n)` → the page that opens with n stars picked).
 * Cells of a fifth of a 300 px row: 45 px wide on the narrowest phone, a thumb's width.
 */
export const stars = (href: (n: number) => string, label: (n: number) => string) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" align="center" style="width:100%;max-width:300px;margin:6px auto 0"><tr>${[1, 2, 3, 4, 5]
    .map((n) => `<td width="20%" align="center" style="padding:0"><a href="${esc(href(n))}" title="${esc(label(n))}" aria-label="${esc(label(n))}" style="display:block;padding:4px 0 8px;font:400 44px/1 Arial,'Segoe UI Symbol',sans-serif;mso-line-height-rule:exactly;color:#be1622;text-decoration:none">&#9733;</a></td>`)
    .join("")}</tr></table>`;

/**
 * Branded card: cream paper, the logo's red "Z" seal, a poster title in capitals, a navy rule. Tables + inline styles
 * only, so it looks the same in Gmail, Apple Mail and Outlook.
 */
export function branded(title: string, bodyHtml: string, footer: string) {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"></head>
<body style="margin:0;padding:0;background:#f6efe2;-webkit-font-smoothing:antialiased">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6efe2"><tr><td align="center" style="padding:36px 14px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
    <tr><td align="center" style="padding:0 0 20px">
      <a href="${abs("/")}" style="text-decoration:none"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td align="center" valign="middle" width="60" height="60" style="width:60px;height:60px;border-radius:30px 30px 10px 10px;background:#be1622;color:#ffffff;${poster(32, "60px")};text-align:center">Z</td></tr></table></a>
    </td></tr>
    <tr><td style="background:#fffaf1;border-radius:24px;padding:40px 34px 32px;box-shadow:0 30px 70px -44px rgba(26,19,23,.4)">
      <div style="text-align:center;${poster(34, "1.04")};color:#1a1314">${esc(title)}</div>
      <div style="width:44px;height:4px;margin:20px auto 24px;background:#312783;border-radius:2px;line-height:4px;font-size:0">&nbsp;</div>
      <div style="font:400 16px/1.6 ${sans};color:#2c2227;text-align:center">${bodyHtml}</div>
    </td></tr>
    <tr><td align="center" style="padding:24px 10px 0;font:400 13px/1.6 ${sans};color:#6c5d55">
      <div style="${poster(22, "1.2")};color:#1a1314">Zamkowa</div>
      <div style="margin-top:6px">${esc(footer)}</div>
    </td></tr>
  </table>
</td></tr></table></body></html>`;
}
