import { callerIp, searchAddress, throttle } from "@/lib/geo";

/** Address → coordinates (Nominatim behind our own cache). `offline: true` = the guest sets the pin by hand. */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams.get("q") ?? "";
  if (!throttle(`search:${callerIp(req)}`, 30, 60_000)) return Response.json({ results: [], offline: false, error: "rate_limited" }, { status: 429 });
  return Response.json(await searchAddress(q));
}
