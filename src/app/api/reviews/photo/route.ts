import { discardReviewPhoto, PHOTO_MAX_BYTES, PHOTOS_PER_DAY, sniffPhoto, storeReviewPhoto, underLimit, visitorKey } from "@/lib/reviews";
import { local } from "@/lib/util";

const fail = (error: "file" | "size" | "type" | "limit" | "store", status: number) => Response.json({ error }, { status });

/** Reads the request body, giving up as soon as it grows past `max` bytes (a missing or false Content-Length changes nothing). */
async function readBody(req: Request, max: number): Promise<Uint8Array<ArrayBuffer> | null> {
  if (!req.body) return new Uint8Array(0);
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.byteLength;
  }
  return out;
}

/**
 * POST multipart/form-data { file } → { url }: the one picture a guest attaches to a review
 * (components/reviews/flow.tsx shrinks it to a JPEG of at most 1600 px before sending).
 * Nothing the browser says is trusted: the size is counted here, the type is read from the file's
 * first bytes (JPEG, PNG or WebP only) and the stored name is ours. The answer is the address the
 * review POST takes as `photo`; nothing shows the picture until a published review carries it.
 * Errors: 400 { error: "file" } · 413 { error: "size" } · 415 { error: "type" } ·
 *         429 { error: "limit" } (pictures per visitor and day) · 500 { error: "store" }.
 */
export async function POST(req: Request) {
  // multipart framing adds a few hundred bytes around the file
  const room = PHOTO_MAX_BYTES + 16 * 1024;
  if (Number(req.headers.get("content-length") ?? 0) > room) return fail("size", 413);
  const body = await readBody(req, room).catch(() => new Uint8Array(0));
  if (!body) return fail("size", 413);

  let file: FormDataEntryValue | null;
  try {
    file = (await new Response(body, { headers: { "Content-Type": req.headers.get("content-type") ?? "" } }).formData()).get("file");
  } catch {
    return fail("file", 400);
  }
  if (!(file instanceof File) || file.size === 0) return fail("file", 400);
  if (file.size > PHOTO_MAX_BYTES) return fail("size", 413);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = sniffPhoto(bytes);
  if (!type) return fail("type", 415);

  if (!(await underLimit(`rl:review-photo:${local().date}:${visitorKey(req.headers)}`, PHOTOS_PER_DAY))) return fail("limit", 429);
  try {
    return Response.json({ url: await storeReviewPhoto(bytes, type) });
  } catch (e) {
    console.error("[reviews] photo upload", e);
    return fail("store", 500);
  }
}

/**
 * DELETE { url } → { ok: true }: the guest took the picture off the form (or picked another one)
 * before sending. Only a picture no review carries yet can be removed this way, and only by someone
 * who knows its address, which until then is the browser that uploaded it.
 */
export async function DELETE(req: Request) {
  const body = (await req.json().catch(() => null)) as { url?: unknown } | null;
  await discardReviewPhoto(body?.url).catch(() => false);
  return Response.json({ ok: true });
}
