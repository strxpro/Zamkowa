import "server-only";
/**
 * Finding an address (Nominatim) and a driving route (OSRM) — both public OpenStreetMap services,
 * called from the server only, cached for a day and never required: when one of them does not
 * answer within 4 s the guest sets a pin on the map by hand and the route becomes a straight line
 * with the time estimated from the distance (components/map/geometry.ts).
 */
import { minutesFor, straightRoute, type LatLng, type Route } from "@/components/map/geometry";
import { db, kv } from "./db";
import { haversine } from "./util";

const UA = "zamkowa-site";
const DAY = 86400_000;
const TIMEOUT = 4000;

/** After a failed call the service is skipped for a minute, so a dead connection costs 4 s once, not on every request. */
const downUntil: Record<string, number> = {};

async function getJson<T>(service: "nominatim" | "osrm", url: string): Promise<T | null> {
  if ((downUntil[service] ?? 0) > Date.now()) return null;
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" }, signal: AbortSignal.timeout(TIMEOUT), cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as T;
  } catch (e) {
    downUntil[service] = Date.now() + 60_000;
    console.warn(`[geo] ${service} unreachable:`, (e as Error).message);
    return null;
  }
}

/** Per-caller brake for the proxy endpoints (in memory: good enough to stop a loop or a scraper). */
const hits = new Map<string, { n: number; start: number }>();
export function throttle(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const cur = hits.get(key);
  if (!cur || now - cur.start > windowMs) {
    if (hits.size > 5000) hits.clear();
    hits.set(key, { n: 1, start: now });
    return true;
  }
  cur.n++;
  return cur.n <= limit;
}
export const callerIp = (req: Request) => req.headers.get("x-forwarded-for")?.split(",")[0].trim() || req.headers.get("x-real-ip") || "local";

/* ───────────────────────────── address search ───────────────────────────── */

export type GeoHit = { label: string; street?: string; city?: string; postal?: string; lat: number; lng: number; distanceM: number };

type NominatimRow = {
  lat: string;
  lon: string;
  display_name: string;
  address?: { road?: string; pedestrian?: string; house_number?: string; city?: string; town?: string; village?: string; hamlet?: string; suburb?: string; postcode?: string };
};

/** Polite use of the public server: at most one upstream search a second, whoever is asking. */
let lastSearch = 0;

export async function searchAddress(q: string): Promise<{ results: GeoHit[]; offline: boolean }> {
  const query = q.trim().replace(/\s+/g, " ").slice(0, 120);
  if (query.length < 3) return { results: [], offline: false };
  const key = `geo:s:${query.toLowerCase()}`;
  const cached = await kv.get<{ at: number; results: GeoHit[] }>(key).catch(() => null);
  if (cached && Date.now() - cached.at < DAY) return { results: cached.results, offline: false };

  const { contact } = await db.settings();
  // prefer hits around the restaurant (about 15 km each way); results outside are still allowed
  const dLat = 0.14;
  const dLng = 0.21;
  const viewbox = [contact.lng - dLng, contact.lat + dLat, contact.lng + dLng, contact.lat - dLat].map((n) => n.toFixed(4)).join(",");
  const wait = lastSearch + 1000 - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastSearch = Date.now();
  const rows = await getJson<NominatimRow[]>("nominatim", `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=pl&limit=5&addressdetails=1&viewbox=${viewbox}&q=${encodeURIComponent(query)}`);
  if (!rows) return { results: [], offline: true };

  const results = rows
    .map((r): GeoHit | null => {
      const lat = Number(r.lat);
      const lng = Number(r.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
      const a = r.address ?? {};
      const road = a.road ?? a.pedestrian;
      const city = a.city ?? a.town ?? a.village ?? a.hamlet ?? a.suburb;
      const street = road ? `${road}${a.house_number ? ` ${a.house_number}` : ""}` : undefined;
      const label = street && city ? `${street}, ${city}` : r.display_name.split(",").slice(0, 3).join(",");
      return { label, street, city, postal: a.postcode, lat, lng, distanceM: Math.round(haversine(contact, { lat, lng })) };
    })
    .filter((x): x is GeoHit => x !== null)
    .sort((a, b) => a.distanceM - b.distanceM);
  await kv.set(key, { at: Date.now(), results }).catch(() => {});
  return { results, offline: false };
}

/* ───────────────────────────── driving route ───────────────────────────── */

export type RouteResult = { route: Route; distanceM: number; durationMin: number; /** "osrm" follows the streets, "line" is our own straight-line estimate */ source: "osrm" | "line" };

type OsrmAnswer = { code: string; routes?: { distance: number; duration: number; geometry: { coordinates: [number, number][] } }[] };

/** Keep stored routes small: a few hundred points draw a town-sized trip perfectly. */
function thin(route: Route, max = 300): Route {
  if (route.length <= max) return route;
  const step = (route.length - 1) / (max - 1);
  return Array.from({ length: max }, (_, i) => route[Math.round(i * step)]);
}

export async function routeBetween(from: LatLng, to: LatLng): Promise<RouteResult> {
  const r = (n: number) => n.toFixed(4);
  const key = `geo:r:${r(from.lat)},${r(from.lng)};${r(to.lat)},${r(to.lng)}`;
  const cached = await kv.get<{ at: number; result: RouteResult }>(key).catch(() => null);
  if (cached && Date.now() - cached.at < DAY) return cached.result;

  const data = await getJson<OsrmAnswer>("osrm", `https://router.project-osrm.org/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson`);
  const best = data?.code === "Ok" ? data.routes?.[0] : undefined;
  const coords = best?.geometry?.coordinates ?? [];
  if (!best || coords.length < 2) return { ...straightRoute(from, to), source: "line" };

  const result: RouteResult = {
    route: thin(coords.map(([lng, lat]) => [Number(lat.toFixed(6)), Number(lng.toFixed(6))] as [number, number])),
    distanceM: Math.round(best.distance),
    // OSRM assumes empty roads; never promise less than our own town average would
    durationMin: Math.max(Math.ceil(best.duration / 60), minutesFor(best.distance)),
    source: "osrm",
  };
  await kv.set(key, { at: Date.now(), result }).catch(() => {});
  return result;
}

/** "49.80195,18.78942" → { lat, lng } (undefined when it is not a coordinate pair) */
export function parseLatLng(raw: string | null | undefined): LatLng | undefined {
  const m = raw?.match(/^\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$/);
  if (!m) return undefined;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : undefined;
}
