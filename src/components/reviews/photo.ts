/**
 * Browser side of the picture a guest attaches to a review: make the phone's photo small, send it
 * to /api/reviews/photo, take it back when the guest changes their mind.
 */

const MAX_SIDE = 1600;
const QUALITY = 0.82;

type Decoded = { source: CanvasImageSource; width: number; height: number; done: () => void };

/** Opens whatever the phone handed over, already turned the right way up (EXIF rotation applied). */
async function decode(file: Blob): Promise<Decoded> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    return { source: bitmap, width: bitmap.width, height: bitmap.height, done: () => bitmap.close() };
  } catch {
    // older Safari has no createImageBitmap options; an <img> applies the rotation by itself
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return { source: img, width: img.naturalWidth, height: img.naturalHeight, done: () => URL.revokeObjectURL(url) };
    } catch (e) {
      URL.revokeObjectURL(url);
      throw e;
    }
  }
}

/**
 * A 12 MB camera photo becomes a JPEG of at most 1600 px on the long side (a few hundred kB).
 * Every picture is redrawn, also a small one: what leaves the phone carries no EXIF data
 * (no location, no device name). Throws when the file is not a picture this browser can open.
 */
export async function shrinkPhoto(file: Blob): Promise<Blob> {
  const pic = await decode(file);
  try {
    if (!pic.width || !pic.height) throw new Error("empty");
    const scale = Math.min(1, MAX_SIDE / Math.max(pic.width, pic.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(pic.width * scale));
    canvas.height = Math.max(1, Math.round(pic.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas");
    // JPEG has no transparency: a cut-out PNG gets a white background instead of a black one
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(pic.source, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", QUALITY));
    if (!blob || blob.type !== "image/jpeg") throw new Error("encode");
    return blob;
  } finally {
    pic.done();
  }
}

/** Sends the picture and returns its address; throws Error(code) with the endpoint's code ("limit", "size", …). */
export async function uploadReviewPhoto(photo: Blob, signal?: AbortSignal): Promise<string> {
  const body = new FormData();
  body.set("file", photo, "photo.jpg");
  const res = await fetch("/api/reviews/photo", { method: "POST", body, signal });
  const json = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
  if (!res.ok || !json.url) throw new Error(json.error || "store");
  return json.url;
}

/** Takes an uploaded picture back (the guest removed it or left the page). The server refuses once a review carries it. */
export function discardReviewPhoto(url: string): void {
  void fetch("/api/reviews/photo", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url }), keepalive: true }).catch(() => {});
}
