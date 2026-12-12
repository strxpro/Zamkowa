import { isAdmin } from "@/lib/auth";
import { adminBoard } from "@/lib/orders";

/** Live data of the panel's order board and the drivers' map (polled every few seconds). */
export async function GET() {
  if (!(await isAdmin())) return Response.json({ error: "unauthorized" }, { status: 401 });
  return Response.json(await adminBoard());
}
