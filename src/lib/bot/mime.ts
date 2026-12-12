import "server-only";

/**
 * A small RFC 822 / MIME reader for incoming e-mail that arrives raw (a Cloudflare Email Worker can
 * forward `message.raw` without any library). It pulls out the headers and the first text/plain and
 * text/html parts; attachments are skipped. Not a full MIME implementation — just what a restaurant
 * inbox needs: multipart nesting, base64 / quoted-printable, charsets, encoded-word headers.
 */
export type ParsedMail = { headers: Record<string, string>; text: string; html?: string };

/** bytes kept one-per-char, so nothing is lost before we know the charset */
const toBinary = (raw: Uint8Array | string) => (typeof raw === "string" ? Buffer.from(raw, "utf8").toString("latin1") : Buffer.from(raw).toString("latin1"));

function decode(bytes: Buffer, charset = "utf-8"): string {
  try {
    return new TextDecoder(charset.trim().toLowerCase() || "utf-8").decode(bytes);
  } catch {
    return new TextDecoder("utf-8").decode(bytes);
  }
}

const qp = (s: string) =>
  Buffer.from(
    s.replace(/=\r?\n/g, "").replace(/=([0-9A-Fa-f]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16))),
    "latin1",
  );

/** "=?UTF-8?B?…?=" and "=?iso-8859-2?Q?…?=" inside header values */
function decodeWords(value: string): string {
  const joined = value.replace(/(\?=)\s+(=\?)/g, "$1$2");
  const out = joined.replace(/=\?([^?]+)\?([bBqQ])\?([^?]*)\?=/g, (_, charset: string, enc: string, data: string) =>
    decode(enc.toLowerCase() === "b" ? Buffer.from(data, "base64") : qp(data.replace(/_/g, " ")), charset),
  );
  // raw 8-bit header bytes (no encoded words): read them as UTF-8
  return out === joined && /[\x80-\xff]/.test(out) ? Buffer.from(out, "latin1").toString("utf8") : out;
}

function splitHead(bin: string): { headers: Record<string, string>; body: string } {
  const m = bin.match(/\r?\n\r?\n/);
  const head = m ? bin.slice(0, m.index) : bin;
  const body = m ? bin.slice(m.index! + m[0].length) : "";
  const headers: Record<string, string> = {};
  for (const line of head.replace(/\r?\n[ \t]+/g, " ").split(/\r?\n/)) {
    const i = line.indexOf(":");
    if (i < 1) continue;
    const name = line.slice(0, i).trim().toLowerCase();
    if (!(name in headers)) headers[name] = decodeWords(line.slice(i + 1).trim());
  }
  return { headers, body };
}

/** `boundary="abc"` / `charset=utf-8` out of a Content-Type value */
function param(header: string | undefined, name: string): string | undefined {
  const m = header?.match(new RegExp(`${name}\\s*=\\s*(?:"([^"]*)"|([^;\\s]+))`, "i"));
  return m ? (m[1] ?? m[2]) : undefined;
}

function walk(bin: string, found: { text?: string; html?: string }, depth = 0) {
  const { headers, body } = splitHead(bin);
  const type = (headers["content-type"] ?? "text/plain").toLowerCase();
  if (type.startsWith("multipart/")) {
    const boundary = param(headers["content-type"], "boundary");
    if (!boundary || depth > 6) return;
    for (const part of body.split(`--${boundary}`).slice(1)) {
      if (part.startsWith("--")) break;
      walk(part.replace(/^\r?\n/, ""), found, depth + 1);
    }
    return;
  }
  if (/attachment/i.test(headers["content-disposition"] ?? "")) return;
  const isHtml = type.startsWith("text/html");
  if (!isHtml && !type.startsWith("text/plain")) return;
  if (isHtml ? found.html !== undefined : found.text !== undefined) return;
  const enc = (headers["content-transfer-encoding"] ?? "").toLowerCase();
  const bytes = enc === "base64" ? Buffer.from(body.replace(/\s+/g, ""), "base64") : enc === "quoted-printable" ? qp(body) : Buffer.from(body, "latin1");
  const value = decode(bytes, param(headers["content-type"], "charset")).replace(/\r\n/g, "\n").trim();
  if (isHtml) found.html = value;
  else found.text = value;
}

export function parseRfc822(raw: Uint8Array | string): ParsedMail {
  const bin = toBinary(raw);
  const found: { text?: string; html?: string } = {};
  walk(bin, found);
  return { headers: splitHead(bin).headers, text: found.text ?? (found.html ? htmlToText(found.html) : ""), html: found.html };
}

/** Readable text out of an HTML e-mail (good enough for a summary and for the panel). */
export function htmlToText(html: string): string {
  return html
    .replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|tr|h\d|li|table|blockquote)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
