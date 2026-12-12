/** Browser side of the photo upload: shrink what the phone camera made, then POST it to /api/admin/upload. */

const MAX_SIDE = 1600;

/**
 * Phone photos are 3–10 MB; a menu thumbnail needs a fraction of that. Photos are re-encoded as
 * JPEG (≤ 1600 px); PNG / WebP (possibly with a transparent background) only when they are huge,
 * and only if the browser can write WebP. Anything that cannot be decoded goes up untouched.
 */
async function shrink(file: File): Promise<File> {
  try {
    if (!/^image\/(jpeg|png|webp|heic|heif)$/.test(file.type) && file.type !== "") return file;
    const flat = !/^image\/(png|webp)$/.test(file.type);
    if (!flat && file.size < 1_500_000) return file;
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && flat && file.size < 600_000 && file.type === "image/jpeg") return file;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const type = flat ? "image/jpeg" : "image/webp";
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.86));
    if (!blob || blob.type !== type || blob.size >= file.size) return file;
    const name = `${file.name.replace(/\.[^.]+$/, "") || "zdjecie"}.${flat ? "jpg" : "webp"}`;
    return new File([blob], name, { type });
  } catch {
    return file;
  }
}

/** Uploads a picture and returns its public URL. Throws an Error with a Polish message the owner can read. */
export async function uploadImage(file: File, folder = "dishes"): Promise<string> {
  const body = new FormData();
  body.set("file", await shrink(file));
  body.set("folder", folder);
  let res: Response;
  try {
    res = await fetch("/api/admin/upload", { method: "POST", body });
  } catch {
    throw new Error("Nie udało się wysłać zdjęcia. Sprawdź internet i spróbuj jeszcze raz.");
  }
  const json = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
  if (!res.ok || !json.url) throw new Error(json.error || "Nie udało się zapisać zdjęcia.");
  return json.url;
}
