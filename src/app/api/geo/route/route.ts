import { callerIp, parseLatLng, routeBetween, throttle } from "@/lib/geo";

/** Driving route between two points (OSRM behind our cache; a straight-line estimate when it is unreachable). */
export async function GET(req: Request) {
  const p = new URL(req.url).searchParams;
  const from = parseLatLng(p.get("from"));
  const to = parseLatLng(p.get("to"));
  if (!from || !to) return Response.json({ error: "from and to must be lat,lng" }, { status: 400 });
  if (!throttle(`route:${callerIp(req)}`, 40, 60_000)) return Response.json({ error: "rate_limited" }, { status: 429 });
  return Response.json(await routeBetween(from, to));
}
