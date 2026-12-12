/** GET /api/admin/backup → the whole database as one JSON file (Ustawienia → Konto → "Pobierz kopię danych"). */
import { isAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { local } from "@/lib/util";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await isAdmin())) return Response.json({ error: "Zaloguj się do panelu." }, { status: 401 });
  const data = await db.dump();
  const now = local();
  const name = `zamkowa-kopia-${now.date}-${now.time.replace(":", "")}.json`;
  return new Response(JSON.stringify(data, null, 1), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "no-store",
    },
  });
}
