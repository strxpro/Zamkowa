import { db } from "@/lib/db";
import type { Driver } from "@/lib/types";

/** The personal link is the driver's only credential: an unknown or switched-off token is a 404. */
export async function driverByToken(token: string): Promise<Driver | undefined> {
  if (!token || token.length < 8) return undefined;
  return db.find("drivers", (d) => d.token === token && d.active);
}

export const notFound = () => Response.json({ error: "Ten link kierowcy nie działa." }, { status: 404 });
export const bad = (error: string, status = 409) => Response.json({ error }, { status });

export type Ctx = { params: Promise<{ token: string }> };

/** Body of a driver action: always names the order. */
export async function orderIdOf(req: Request): Promise<{ orderId: string; body: Record<string, unknown> } | null> {
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const orderId = body && typeof body.orderId === "string" ? body.orderId : "";
  return orderId && body ? { orderId, body } : null;
}
