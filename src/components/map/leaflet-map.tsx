"use client";
/**
 * The Leaflet map itself — browser only; import <LiveMap> from "@/components/map" instead (it loads
 * this file lazily with ssr: false). Everything is drawn from props: markers are inline-SVG
 * divIcons, colours come from the design tokens (map.css). The streets are the site's own basemap
 * (basemap.ts: one static vector file, painted in the house colours); under it sits a faint grid
 * layer, which is what the guest sees while the file loads or when it cannot be read.
 */
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import "./map.css";
import { useEffect, useRef, useState } from "react";
import { haversine } from "@/lib/util";
import { MAP_BOUNDS, MAP_MAX_ZOOM, MAP_MIN_ZOOM, createBasemap } from "./basemap";
import { bearing, turn, type LatLng, type Route } from "./geometry";

export type MapTone = "wine" | "plum" | "forest" | "saffron";
export type FitTarget = "restaurant" | "customer" | "driver" | "route" | "zones" | "stops" | "drivers";

export type LiveMapProps = {
  className?: string;
  /** where the map looks before anything is fitted */
  center: LatLng;
  zoom?: number;
  restaurant?: LatLng | null;
  /** the guest's door; with `pick` the pin can be dragged and set by tapping the map */
  customer?: LatLng | null;
  /** one moving driver: glides between updates, the arrow turns with the heading */
  driver?: (LatLng & { heading?: number }) | null;
  /** panel: every driver at once */
  drivers?: (LatLng & { id: string; label: string; dim?: boolean })[];
  /** panel: doors of the open deliveries */
  stops?: (LatLng & { id: string; label: string; tone?: MapTone })[];
  /** the line to drive (bold) */
  route?: Route | null;
  /** a fainter dotted line under it (the whole planned trip) */
  trail?: Route | null;
  /** delivery rings around the restaurant */
  zones?: { radiusKm: number }[];
  /** index of the ring the address falls into, or "out" when it is beyond the last one */
  activeZone?: number | "out";
  pick?: boolean;
  onPick?: (p: LatLng) => void;
  /** what to keep in view (default: everything that is drawn); [] leaves the view alone */
  fitTo?: FitTarget[];
  /** extra pixels to keep clear when fitting (e.g. under a card that floats over the map) */
  pad?: { top?: number; right?: number; bottom?: number; left?: number };
  /** re-fit when the driver nears the edge of the view or the scene shrinks */
  follow?: boolean;
  /** change this number to fly to the customer pin (after an address search or "use my location") */
  focusKey?: number;
  /** ms the driver marker takes to glide to a new position (0 = jump) */
  glideMs?: number;
  labels?: { restaurant?: string; customer?: string; driver?: string };
  zoomControl?: boolean;
  wheelZoom?: boolean;
  /** a picture of the map: it cannot be dragged or zoomed, so a finger on it scrolls the page */
  still?: boolean;
};

/** Faint grid under the basemap: it pans and zooms with the map and disappears behind painted tiles. */
class GridFallback extends L.GridLayer {
  createTile(): HTMLElement {
    const tile = document.createElement("div");
    tile.className = "zk-grid-tile";
    return tile;
  }
}

const DROP = "M20 49C20 49 3 33.5 3 19a17 17 0 0 1 34 0c0 14.5-17 30-17 30Z";
const GLYPH = {
  // a castle tower with battlements and a gate
  tower: '<path d="M12 28V12.5h3.6v3h3v-3h2.8v3h3v-3H28V28Z" fill="var(--c-paper)"/><path d="M18 28v-4.5a2 2 0 0 1 4 0V28Z" fill="currentColor"/>',
  house: '<path d="M10.5 19.6 20 11.5l9.5 8.1-1.5 1.7-1-.9V28h-4.6v-5.4h-4.8V28H13v-7.6l-1 .9Z" fill="var(--c-paper)"/>',
  dot: '<circle cx="20" cy="19" r="6.5" fill="var(--c-paper)"/>',
};
/** the light of the site comes from the upper left: one soft glint on that shoulder of every pin */
const GLINT = '<path d="M8.6 17.2A11.6 11.6 0 0 1 17.4 7.7" fill="none" stroke="var(--c-paper)" stroke-opacity="0.34" stroke-width="2.2" stroke-linecap="round"/>';

/** A pin that stands on the map: restaurant, the guest's door, a stop. Its shadow lies on the ground to the lower right. */
function dropIcon(cls: string, glyph: keyof typeof GLYPH, scale = 1, tone?: MapTone) {
  const w = Math.round(40 * scale);
  const h = Math.round(50 * scale);
  return L.divIcon({
    className: "zk-pin",
    iconSize: [w, h],
    iconAnchor: [w / 2, h - 1],
    tooltipAnchor: [0, 2],
    html: `<div class="zk-m ${cls}"${tone ? ` data-tone="${tone}"` : ""}><span class="zk-shade"></span><svg viewBox="0 0 40 50" width="${w}" height="${h}" aria-hidden="true"><path d="${DROP}" fill="currentColor" stroke="var(--c-paper)" stroke-width="2.5"/>${GLINT}${GLYPH[glyph]}</svg></div>`,
  });
}

/** The delivery car seen from above, nose up; `--h` on the marker turns it (and its shadow) to the heading. */
const CAR =
  '<rect x="3" y="2" width="22" height="44" rx="9" fill="currentColor" stroke="var(--c-paper)" stroke-width="2.5"/>' +
  '<path d="M7.6 16.4c0-2.5 2.9-4.2 6.4-4.2s6.4 1.7 6.4 4.2l-1 4.4H8.6Z" fill="var(--c-paper)"/>' +
  '<path d="M8.8 33.4h10.4l.9 2.9c0 1.7-2.7 2.7-6.1 2.7s-6.1-1-6.1-2.7Z" fill="var(--c-paper)" fill-opacity="0.82"/>' +
  '<rect x="9.8" y="23.2" width="8.4" height="7.6" rx="1.6" class="zk-car-box"/>' +
  '<circle cx="8.3" cy="5.6" r="1.5" class="zk-car-lamp"/><circle cx="19.7" cy="5.6" r="1.5" class="zk-car-lamp"/>';

function driverIcon(dim = false, size = 56) {
  const h = Math.round(size * 0.8);
  const w = Math.round((h * 28) / 48);
  return L.divIcon({
    className: "zk-pin",
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    tooltipAnchor: [0, size / 2 - 2],
    html: `<div class="zk-m zk-m-driver${dim ? " is-dim" : ""}" style="--car-w:${w}px;--car-h:${h}px"><span class="zk-ring"></span><span class="zk-car-shade"></span><svg class="zk-car" viewBox="0 0 28 48" width="${w}" height="${h}" aria-hidden="true">${CAR}</svg></div>`,
  });
}

/** The name under a marker, in the marker's own colour. */
const tip = (marker: L.Marker, label: string | undefined, who: "rest" | "you" | "car" | "stop", tone?: MapTone) =>
  label ? marker.bindTooltip(label, { permanent: true, direction: "bottom", className: `zk-tip zk-tip-${who}${tone ? ` zk-tone-${tone}` : ""}`, opacity: 1 }) : marker;
/** Turns the car of a driver marker to a compass heading. */
const point = (marker: L.Marker, heading: number) => marker.getElement()?.querySelector<HTMLElement>(".zk-m-driver")?.style.setProperty("--h", `${heading}deg`);
const routeKey = (r?: Route | null) => (r && r.length ? `${r.length}:${r[0][0].toFixed(5)},${r[0][1].toFixed(5)}:${r[r.length - 1][0].toFixed(5)},${r[r.length - 1][1].toFixed(5)}` : "");
const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

type Glide = { marker: L.Marker; from: LatLng; to: LatLng; cur: LatLng; start: number; ms: number; raf: number; heading: number };

export default function LeafletMap(props: LiveMapProps) {
  const { className = "", center, zoom = 14, restaurant, customer, driver, drivers, stops, route, trail, zones, activeZone, pick = false, fitTo, pad, follow = false, focusKey, glideMs = 1000, labels, zoomControl = false, wheelZoom = false, still = false } = props;
  const el = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<L.Map | null>(null);
  const onPick = useRef(props.onPick);
  const glide = useRef<Glide | null>(null);
  const userMovedAt = useRef(0);
  const fitted = useRef(false);
  const scene = useRef<{ restaurant?: LatLng | null; customer?: LatLng | null; route?: Route | null; zones?: { radiusKm: number }[]; stops?: LatLng[]; drivers?: LatLng[]; fitTo?: FitTarget[]; pad?: LiveMapProps["pad"] }>({});

  useEffect(() => {
    onPick.current = props.onPick;
  });
  // the newest scene, for fitting from event handlers and animation frames
  useEffect(() => {
    scene.current = { restaurant, customer, route, zones, stops, drivers, fitTo, pad };
  });

  /* ── the map itself (once) ── */
  useEffect(() => {
    if (!el.current) return;
    const calm = reducedMotion();
    const m = L.map(el.current, {
      center: [center.lat, center.lng],
      zoom,
      // the basemap is a cut-out of the region: the view stays inside it
      minZoom: MAP_MIN_ZOOM,
      maxZoom: MAP_MAX_ZOOM,
      maxBounds: MAP_BOUNDS,
      maxBoundsViscosity: 0.85,
      zoomControl: false,
      scrollWheelZoom: wheelZoom && !still,
      dragging: !still,
      touchZoom: !still,
      doubleClickZoom: !still,
      boxZoom: !still,
      keyboard: !still,
      zoomSnap: 0.25,
      attributionControl: true,
      worldCopyJump: false,
      zoomAnimation: !calm,
      fadeAnimation: !calm,
      markerZoomAnimation: !calm,
    });
    m.attributionControl.setPrefix(false);
    if (zoomControl) L.control.zoom({ position: "topright", zoomInTitle: "+", zoomOutTitle: "−" }).addTo(m);
    new GridFallback({ zIndex: 1, tileSize: 256 }).addTo(m);
    let gone = false;
    // the restaurant does not move: the names of the basemap are laid out around its pin
    void createBasemap(el.current, restaurant ? [restaurant] : []).then((layer) => {
      if (layer && !gone) layer.addTo(m);
    });
    m.on("dragstart", () => {
      userMovedAt.current = Date.now();
    });
    const ro = new ResizeObserver(() => m.invalidateSize({ animate: false }));
    ro.observe(el.current);
    fitted.current = false;
    setMap(m);
    return () => {
      gone = true;
      ro.disconnect();
      m.remove();
      setMap(null);
    };
    // the initial view only: later changes arrive through the effects below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Bounds of what should stay in view (undefined = nothing to fit). */
  const boundsOf = (m: L.Map): L.LatLngBounds | undefined => {
    const s = scene.current;
    const want = (t: FitTarget) => !s.fitTo || s.fitTo.includes(t);
    const pts: L.LatLngExpression[] = [];
    if (want("restaurant") && s.restaurant) pts.push([s.restaurant.lat, s.restaurant.lng]);
    if (want("customer") && s.customer) pts.push([s.customer.lat, s.customer.lng]);
    if (want("driver") && glide.current) pts.push([glide.current.to.lat, glide.current.to.lng]);
    if (want("route") && s.route) for (const p of s.route) pts.push(p);
    if (want("stops") && s.stops) for (const p of s.stops) pts.push([p.lat, p.lng]);
    if (want("drivers") && s.drivers) for (const p of s.drivers) pts.push([p.lat, p.lng]);
    let b = pts.length ? L.latLngBounds(pts) : undefined;
    if (want("zones") && s.restaurant && s.zones?.length) {
      const r = Math.max(...s.zones.map((z) => z.radiusKm)) * 1000;
      const ring = L.latLng(s.restaurant.lat, s.restaurant.lng).toBounds(r * 2);
      b = b ? b.extend(ring) : ring;
    }
    void m;
    return b && b.isValid() ? b : undefined;
  };

  const fit = (m: L.Map, animate: boolean) => {
    const b = boundsOf(m);
    if (!b) return;
    const size = m.getSize();
    if (!size.x || !size.y) return;
    const edge = Math.round(Math.min(size.x, size.y) * 0.14) + 14;
    const extra = scene.current.pad ?? {};
    if (b.getNorthEast().equals(b.getSouthWest())) m.setView(b.getCenter(), Math.max(m.getZoom(), 15), { animate });
    else {
      const tl: [number, number] = [edge + (extra.left ?? 0), edge + 8 + (extra.top ?? 0)];
      const br: [number, number] = [edge + (extra.right ?? 0), edge + (extra.bottom ?? 0)];
      // the basemap is painted for whole zoom levels and stretched in between: half-way is where its
      // lettering is at its smallest, so a fit never stops there
      const best = m.getBoundsZoom(b, false, L.point(tl[0] + br[0], tl[1] + br[1]));
      const snug = Math.abs((best % 1) - 0.5) < 0.01 ? best - 0.25 : best;
      m.fitBounds(b, { paddingTopLeft: tl, paddingBottomRight: br, maxZoom: Math.min(16.25, snug), animate });
    }
    fitted.current = true;
  };

  /* ── tap / drag to set the pin ── */
  useEffect(() => {
    if (!map || !pick) return;
    const click = (e: L.LeafletMouseEvent) => onPick.current?.({ lat: e.latlng.lat, lng: e.latlng.lng });
    map.on("click", click);
    const box = map.getContainer();
    box.style.cursor = "crosshair";
    return () => {
      map.off("click", click);
      box.style.cursor = "";
    };
  }, [map, pick]);

  /* ── restaurant ── */
  const rLat = restaurant?.lat;
  const rLng = restaurant?.lng;
  useEffect(() => {
    if (!map || rLat === undefined || rLng === undefined) return;
    const m = tip(L.marker([rLat, rLng], { icon: dropIcon("zk-m-rest", "tower"), interactive: false, keyboard: false, zIndexOffset: 200 }), labels?.restaurant, "rest").addTo(map);
    return () => {
      m.remove();
    };
  }, [map, rLat, rLng, labels?.restaurant]);

  /* ── delivery rings ── */
  const zonesKey = zones?.map((z) => z.radiusKm).join(",") ?? "";
  useEffect(() => {
    if (!map || rLat === undefined || rLng === undefined || !zonesKey) return;
    const rings = zonesKey.split(",").map((km, i) => L.circle([rLat, rLng], { radius: Number(km) * 1000, interactive: false, className: `zk-zone${activeZone === i ? " zk-zone-on" : ""}${activeZone === "out" ? " zk-zone-out" : ""}` }).addTo(map));
    return () => {
      for (const r of rings) r.remove();
    };
  }, [map, rLat, rLng, zonesKey, activeZone]);

  /* ── lines ── */
  const trailK = routeKey(trail);
  useEffect(() => {
    if (!map || !trail || trail.length < 2) return;
    const line = L.polyline(trail, { className: "zk-trail", interactive: false }).addTo(map);
    return () => {
      line.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, trailK]);

  const routeK = routeKey(route);
  useEffect(() => {
    if (!map || !route || route.length < 2) return;
    const casing = L.polyline(route, { className: "zk-route-case", interactive: false }).addTo(map);
    const line = L.polyline(route, { className: "zk-route", interactive: false }).addTo(map);
    return () => {
      casing.remove();
      line.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, routeK]);

  /* ── the guest's pin ── */
  const cLat = customer?.lat;
  const cLng = customer?.lng;
  useEffect(() => {
    if (!map || cLat === undefined || cLng === undefined) return;
    const m = tip(L.marker([cLat, cLng], { icon: dropIcon(`zk-m-you${pick ? " is-pick" : ""}`, "house", pick ? 1.15 : 1), draggable: pick, interactive: pick, keyboard: false, autoPan: true, zIndexOffset: 400 }), labels?.customer, "you").addTo(map);
    if (pick) {
      m.on("dragstart", () => {
        userMovedAt.current = Date.now();
      });
      m.on("dragend", () => {
        const p = m.getLatLng();
        onPick.current?.({ lat: p.lat, lng: p.lng });
      });
    }
    return () => {
      m.remove();
    };
  }, [map, cLat, cLng, pick, labels?.customer]);

  /* ── panel: stops and drivers ── */
  const stopsKey = stops?.map((s) => `${s.id}:${s.lat.toFixed(5)},${s.lng.toFixed(5)}:${s.label}:${s.tone ?? ""}`).join("|") ?? "";
  useEffect(() => {
    if (!map || !stops?.length) return;
    const ms = stops.map((s) => tip(L.marker([s.lat, s.lng], { icon: dropIcon("zk-m-stop", "dot", 0.85, s.tone), interactive: false, keyboard: false, zIndexOffset: 300 }), s.label, "stop", s.tone).addTo(map));
    return () => {
      for (const m of ms) m.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, stopsKey]);

  const driversKey = drivers?.map((d) => `${d.id}:${d.lat.toFixed(5)},${d.lng.toFixed(5)}:${d.label}:${d.dim ? 1 : 0}`).join("|") ?? "";
  useEffect(() => {
    if (!map || !drivers?.length) return;
    const ms = drivers.map((d) => tip(L.marker([d.lat, d.lng], { icon: driverIcon(d.dim, 44), interactive: false, keyboard: false, zIndexOffset: d.dim ? 500 : 900 }), d.label, "car").addTo(map));
    return () => {
      for (const m of ms) m.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, driversKey]);

  /* ── the moving driver ── */
  const hasDriver = Boolean(driver);
  const dLat = driver?.lat;
  const dLng = driver?.lng;
  const dHeading = driver?.heading;
  useEffect(() => {
    if (!map || !hasDriver || dLat === undefined || dLng === undefined) return;
    const start = { lat: dLat, lng: dLng };
    const marker = tip(L.marker([start.lat, start.lng], { icon: driverIcon(), interactive: false, keyboard: false, zIndexOffset: 1000 }), labels?.driver, "car").addTo(map);
    glide.current = { marker, from: start, to: start, cur: start, start: 0, ms: 0, raf: 0, heading: dHeading ?? 0 };
    point(marker, glide.current.heading);
    return () => {
      if (glide.current) cancelAnimationFrame(glide.current.raf);
      marker.remove();
      glide.current = null;
    };
    // created once per driver; positions arrive through the next effect
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, hasDriver, labels?.driver]);

  useEffect(() => {
    const g = glide.current;
    if (!map || !g || dLat === undefined || dLng === undefined) return;
    const to = { lat: dLat, lng: dLng };
    const moved = haversine(g.cur, to);
    // the arrow: the phone's own heading, or the direction of the last move
    const target = typeof dHeading === "number" ? dHeading : moved > 4 ? bearing(g.cur, to) : g.heading;
    g.heading = turn(g.heading, target);
    point(g.marker, g.heading);

    cancelAnimationFrame(g.raf);
    g.from = g.cur;
    g.to = to;
    if (glideMs <= 0 || moved > 900 || moved < 0.5 || reducedMotion()) {
      g.cur = to;
      g.marker.setLatLng([to.lat, to.lng]);
    } else {
      g.start = performance.now();
      g.ms = glideMs;
      const step = (now: number) => {
        const t = Math.min(1, (now - g.start) / g.ms);
        g.cur = { lat: g.from.lat + (g.to.lat - g.from.lat) * t, lng: g.from.lng + (g.to.lng - g.from.lng) * t };
        g.marker.setLatLng([g.cur.lat, g.cur.lng]);
        if (t < 1) g.raf = requestAnimationFrame(step);
      };
      g.raf = requestAnimationFrame(step);
    }

    // keep the trip in view: refit when the driver nears the edge or the scene got much smaller than the view
    if (follow && fitted.current && Date.now() - userMovedAt.current > 20_000) {
      const b = boundsOf(map);
      if (b) {
        const view = map.getBounds();
        const span = (x: L.LatLngBounds) => x.getNorthEast().distanceTo(x.getSouthWest());
        if (!view.pad(-0.12).contains(b) || (span(b) < span(view) * 0.3 && map.getZoom() < 16)) fit(map, true);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, dLat, dLng, dHeading, glideMs, follow]);

  /* ── view ── */
  // while the guest is placing the pin the view must not jump back to "everything" on every tap
  const fitKey = [fitTo?.join("+") ?? "all", rLat, rLng, pick ? "pick" : cLat?.toFixed(4), pick ? "" : cLng?.toFixed(4), routeK, zonesKey, hasDriver, stopsKey.length, driversKey.length].join("|");
  useEffect(() => {
    if (!map || (fitTo && fitTo.length === 0)) return;
    // one frame later: the scene ref and the container size are up to date
    const id = requestAnimationFrame(() => fit(map, fitted.current && !reducedMotion()));
    return () => cancelAnimationFrame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, fitKey]);

  useEffect(() => {
    if (!map || focusKey === undefined || cLat === undefined || cLng === undefined) return;
    // after the fit of the same render, so the close-up wins
    const id = setTimeout(() => map.setView([cLat, cLng], Math.max(map.getZoom(), 15.5), { animate: !reducedMotion() }), 80);
    return () => clearTimeout(id);
    // only when the parent asks for it
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, focusKey]);

  return (
    <div className={`zk-map ${className}`}>
      <div ref={el} className="h-full w-full" />
    </div>
  );
}
