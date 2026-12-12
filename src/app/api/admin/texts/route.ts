/** GET /api/admin/texts → every text of the public site with its built-in wording (Ustawienia → Teksty na stronie). */
import { isAdmin } from "@/lib/auth";
import { defaultTexts } from "@/app/admin/(panel)/settings/texts-data";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await isAdmin())) return Response.json({ error: "Zaloguj się do panelu." }, { status: 401 });
  return Response.json({ texts: defaultTexts() }, { headers: { "Cache-Control": "no-store" } });
}
