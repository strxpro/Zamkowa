import { isAdmin } from "@/lib/auth";
import { loadDashboard } from "@/app/admin/(panel)/dashboard-data";

/** Live data of the Pulpit, polled every 15 s by the dashboard. */
export async function GET() {
  if (!(await isAdmin())) return Response.json({ error: "unauthorized" }, { status: 401 });
  return Response.json(await loadDashboard(), { headers: { "Cache-Control": "no-store" } });
}
