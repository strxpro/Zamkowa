import { isAdmin } from "@/lib/auth";
import { storeUpload } from "@/lib/db";

const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/avif": "avif", "image/gif": "gif" };
const FOLDERS = new Set(["dishes", "staff", "misc"]);
const MAX_BYTES = 12 * 1024 * 1024;

/** The real picture type, read from the file's first bytes (the name and the declared type can lie). */
function sniff(b: Uint8Array): string | null {
  const ascii = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x89 && ascii(1, 4) === "PNG") return "image/png";
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp";
  if (ascii(0, 4) === "GIF8") return "image/gif";
  if (ascii(4, 8) === "ftyp" && /^avi[fs]$/.test(ascii(8, 12))) return "image/avif";
  return null;
}

/**
 * POST multipart/form-data { file, folder? } → { url }. Photos taken in the panel (dish pictures…).
 * Only pictures are accepted (no SVG: it can carry scripts); the browser shrinks them before sending.
 */
export async function POST(request: Request) {
  if (!(await isAdmin())) return Response.json({ error: "Sesja wygasła. Zaloguj się ponownie." }, { status: 401 });
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return Response.json({ error: "Nie udało się odczytać pliku." }, { status: 400 });
  }
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return Response.json({ error: "Nie wybrano zdjęcia." }, { status: 400 });
  if (file.size > MAX_BYTES) return Response.json({ error: "To zdjęcie jest za duże (najwyżej 12 MB)." }, { status: 413 });
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = sniff(bytes);
  if (!type) return Response.json({ error: "To nie wygląda na zdjęcie. Wybierz plik JPG, PNG albo WebP." }, { status: 415 });
  const folder = String(form.get("folder") ?? "dishes");
  // the stored name always ends with the extension of the real type, whatever the phone called the file
  const base = (file.name || "zdjecie").replace(/\.[^.]*$/, "") || "zdjecie";
  const named = new File([bytes], `${base}.${EXT[type]}`, { type });
  try {
    const url = await storeUpload(named, FOLDERS.has(folder) ? folder : "misc");
    return Response.json({ url });
  } catch (e) {
    console.error("[upload]", e);
    return Response.json({ error: "Nie udało się zapisać zdjęcia. Spróbuj jeszcze raz." }, { status: 500 });
  }
}
