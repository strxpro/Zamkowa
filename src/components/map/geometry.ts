/**
 * Route geometry — pure, shared by the server (ETA after every GPS fix), the tracking page
 * (remaining route, smooth marker) and the driver app (simulated drive).
 * A route is a polyline of [lat, lng] pairs, as stored in `order.delivery.route`.
 */
import { haversine } from "@/lib/util";

export type LatLng = { lat: number; lng: number };
export type Route = [number, number][];

/** Without a routing service: roads are about a third longer than the straight line … */
export const DETOUR = 1.35;
/** … and a delivery car averages this in a small town. */
export const AVG_KMH = 32;

const pt = (p: [number, number]): LatLng => ({ lat: p[0], lng: p[1] });

/** A route we drew ourselves (two points) rather than one that follows the streets. */
export const isStraight = (route: Route | undefined | null) => !route || route.length <= 2;

export function routeLength(route: Route): number {
  let m = 0;
  for (let i = 1; i < route.length; i++) m += haversine(pt(route[i - 1]), pt(route[i]));
  return m;
}

/** Compass bearing from a to b in degrees (0 = north, 90 = east). */
export function bearing(a: LatLng, b: LatLng): number {
  const rad = Math.PI / 180;
  const y = Math.sin((b.lng - a.lng) * rad) * Math.cos(b.lat * rad);
  const x = Math.cos(a.lat * rad) * Math.sin(b.lat * rad) - Math.sin(a.lat * rad) * Math.cos(b.lat * rad) * Math.cos((b.lng - a.lng) * rad);
  return (Math.atan2(y, x) / rad + 360) % 360;
}

/** Minutes to drive `metres` of road at the town average. */
export const minutesFor = (metres: number) => (metres < 40 ? 0 : Math.max(1, Math.ceil(metres / ((AVG_KMH * 1000) / 60))));

/** No routing service: a straight line, with the distance stretched to what roads usually add. */
export function straightRoute(from: LatLng, to: LatLng): { route: Route; distanceM: number; durationMin: number } {
  const distanceM = Math.round(haversine(from, to) * DETOUR);
  return { route: [[from.lat, from.lng], [to.lat, to.lng]], distanceM, durationMin: minutesFor(distanceM) };
}

/**
 * Closest point of the route to `p`: which segment, how far along it (0–1), how far off the route
 * the position is, and how many metres of route are left from there.
 */
export function project(route: Route, p: LatLng): { index: number; t: number; point: LatLng; offM: number; leftM: number } {
  if (route.length === 0) return { index: 0, t: 0, point: p, offM: 0, leftM: 0 };
  if (route.length === 1) return { index: 0, t: 0, point: pt(route[0]), offM: haversine(p, pt(route[0])), leftM: 0 };
  // flat-earth metres around the position are exact enough for a few kilometres
  const kx = 111320 * Math.cos((p.lat * Math.PI) / 180);
  const ky = 110540;
  let best = { index: 0, t: 0, d2: Infinity };
  for (let i = 0; i < route.length - 1; i++) {
    const ax = (route[i][1] - p.lng) * kx;
    const ay = (route[i][0] - p.lat) * ky;
    const bx = (route[i + 1][1] - p.lng) * kx;
    const by = (route[i + 1][0] - p.lat) * ky;
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.min(1, Math.max(0, -(ax * dx + ay * dy) / len2));
    const cx = ax + dx * t;
    const cy = ay + dy * t;
    const d2 = cx * cx + cy * cy;
    if (d2 < best.d2) best = { index: i, t, d2 };
  }
  const a = route[best.index];
  const b = route[best.index + 1];
  const point = { lat: a[0] + (b[0] - a[0]) * best.t, lng: a[1] + (b[1] - a[1]) * best.t };
  let leftM = haversine(point, pt(b));
  for (let i = best.index + 2; i < route.length; i++) leftM += haversine(pt(route[i - 1]), pt(route[i]));
  return { index: best.index, t: best.t, point, offM: Math.sqrt(best.d2), leftM };
}

/** The part of the route still ahead of `p` (starts at the driver's own position). */
export function remainingRoute(route: Route, p: LatLng): Route {
  if (route.length < 2) return route;
  const pr = project(route, p);
  return [[p.lat, p.lng], [pr.point.lat, pr.point.lng], ...route.slice(pr.index + 1)];
}

/** Metres of road left from `p` to the end of the route (stretched when the route is only a straight line). */
export function metresLeft(route: Route | undefined | null, p: LatLng, destination?: LatLng): number {
  if (!route || route.length < 2) return destination ? Math.round(haversine(p, destination) * DETOUR) : 0;
  const pr = project(route, p);
  // far off the drawn route (a different street, a detour): trust the straight line to the door instead
  if (pr.offM > 250 && destination) return Math.round(haversine(p, destination) * DETOUR);
  return Math.round((pr.leftM + pr.offM) * (isStraight(route) ? DETOUR : 1));
}

/** Position `metres` from the start of the route, with the direction of travel there. */
export function pointAlong(route: Route, metres: number): LatLng & { heading: number; done: boolean } {
  if (route.length === 0) return { lat: 0, lng: 0, heading: 0, done: true };
  let left = Math.max(0, metres);
  for (let i = 1; i < route.length; i++) {
    const a = pt(route[i - 1]);
    const b = pt(route[i]);
    const seg = haversine(a, b);
    if (left <= seg && seg > 0) {
      const t = left / seg;
      return { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t, heading: bearing(a, b), done: false };
    }
    left -= seg;
  }
  const last = pt(route[route.length - 1]);
  const prev = pt(route[Math.max(0, route.length - 2)]);
  return { ...last, heading: bearing(prev, last), done: true };
}

/** Shortest way to turn from one heading to another (so the marker never spins the long way round). */
export function turn(from: number, to: number): number {
  const d = ((((to - from) % 360) + 540) % 360) - 180;
  return from + d;
}
