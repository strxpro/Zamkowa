import { after } from "next/server";
import { allowed, bearer, isDev } from "@/lib/bot/guard";
import { parseInbound, processMail, receiveMail } from "@/lib/bot/mailbox";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_BYTES = 8 * 1024 * 1024;

/**
 * Incoming e-mail, from whatever forwards the restaurant's mailbox here (TELEGRAM.md shows three
 * ways: a Cloudflare Email Worker, a Make.com scenario, Resend inbound).
 *
 * Accepts JSON `{ from, to, subject, text, html?, messageId? }` (and the shapes of the common
 * providers), form posts (Mailgun, SendGrid) and a raw message (`Content-Type: message/rfc822`,
 * or JSON `{ raw }`). Guarded by MAIL_INBOUND_SECRET: header `x-mail-secret`, `Authorization:
 * Bearer …`, `?key=…` or a `secret` field in the body. Open in development when the secret is not set.
 *
 * Answers as soon as the message is stored; the summary, the draft and the Telegram card follow.
 * Development only: `?wait=1` waits for them and returns the result.
 */
export async function POST(req: Request) {
  const url = new URL(req.url);
  const type = (req.headers.get("content-type") ?? "").toLowerCase();

  let body: unknown;
  try {
    const bytes = new Uint8Array(await req.arrayBuffer());
    if (bytes.byteLength > MAX_BYTES) return Response.json({ ok: false, error: "too large" }, { status: 413 });
    if (type.includes("json")) body = JSON.parse(new TextDecoder().decode(bytes));
    else if (type.includes("form")) {
      // Mailgun / SendGrid post form fields (attachments are ignored)
      const form = await new Response(bytes, { headers: { "content-type": type } }).formData();
      body = Object.fromEntries([...form.entries()].filter((e): e is [string, string] => typeof e[1] === "string"));
    } else body = { raw: bytes };
  } catch {
    return Response.json({ ok: false, error: "unreadable body" }, { status: 400 });
  }

  const inBody = body && typeof body === "object" && typeof (body as { secret?: unknown }).secret === "string" ? (body as { secret: string }).secret : undefined;
  if (!allowed(process.env.MAIL_INBOUND_SECRET, req.headers.get("x-mail-secret"), bearer(req), url.searchParams.get("key"), url.searchParams.get("secret"), inBody)) {
    return Response.json({ ok: false, error: "forbidden" }, { status: 401 });
  }

  const inbound = parseInbound(body);
  if (!inbound) return Response.json({ ok: false, error: "no sender or no content" }, { status: 422 });

  try {
    const { mail, duplicate } = await receiveMail(inbound);
    if (duplicate) return Response.json({ ok: true, id: mail.id, duplicate: true });
    if (isDev() && url.searchParams.get("wait") === "1") {
      const done = await processMail(mail.id, { automatic: inbound.automatic });
      return Response.json({ ok: true, id: mail.id, status: done?.status, category: done?.category, summary: done?.summary, draft: done?.draft ?? null });
    }
    after(() => processMail(mail.id, { automatic: inbound.automatic }).catch((e) => console.error("[mail] process", e)));
    return Response.json({ ok: true, id: mail.id });
  } catch (e) {
    console.error("[mail] inbound", e);
    return Response.json({ ok: false, error: "could not store the message" }, { status: 500 });
  }
}
