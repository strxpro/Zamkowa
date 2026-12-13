/**
 * The basemap: the streets around the restaurant, drawn in the site's own colours.
 *
 * The data is one static file, `public/media/map/skoczow-1.pmtiles`: OpenStreetMap vector tiles in the
 * Protomaps schema, cut out of the planet build for the delivery area (zoom 9 to 15, the further from
 * the restaurant the coarser; see README.md next to it). The browser reads it with HTTP range
 * requests and `protomaps-leaflet` paints it on canvas tiles, so no tile server is involved.
 *
 * Browser only (it is imported by leaflet-map.tsx, which is loaded with ssr: false).
 */
import L from "leaflet";
import {
  CenteredTextSymbolizer,
  CircleSymbolizer,
  GeomType,
  GroupSymbolizer,
  LineSymbolizer,
  OffsetTextSymbolizer,
  PmtilesSource,
  PolygonSymbolizer,
  TextPlacements,
  TileCache,
  View,
  leafletLayer,
  type Feature,
  type Label,
  type LabelRule,
  type LabelSymbolizer,
  type Layout,
  type PaintRule,
  type TileSource,
  type Zxy,
} from "protomaps-leaflet";

/** A new cut of the map gets a new name: the file is cached for a day by its address. */
export const MAP_FILE = "/media/map/skoczow-1.pmtiles";
/** What the file holds at its coarsest useful level: the view never leaves this box. */
export const MAP_BOUNDS: [[number, number], [number, number]] = [
  [49.38237, 18.28125],
  [50.06419, 19.33594],
];
export const MAP_MIN_ZOOM = 10;
export const MAP_MAX_ZOOM = 19;
/** deepest and shallowest tiles in the file */
const DATA_MAX = 15;
const DATA_MIN = 6;

export const MAP_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> &middot; <a href="https://protomaps.com" target="_blank" rel="noreferrer">Protomaps</a>';

type Tile = Map<string, Feature[]>;

/**
 * The file is detailed near the restaurant and coarse further out. Where a tile is missing this
 * source hands out the nearest ancestor that exists, enlarged to fit, so the edge of the detailed
 * area is a loss of detail and never a hole.
 */
class Pyramid implements TileSource {
  private readonly parents = new Map<string, Promise<Tile>>();

  constructor(private readonly inner: TileSource) {}

  async get(c: Zxy, tileSize: number): Promise<Tile> {
    const own = await this.inner.get(c, tileSize);
    if (own.size > 0) return own;
    for (let up = 1; c.z - up >= DATA_MIN; up++) {
      const p = { z: c.z - up, x: c.x >> up, y: c.y >> up };
      const data = await this.parent(p, tileSize);
      if (data.size > 0) return enlarge(data, up, c.x - (p.x << up), c.y - (p.y << up), tileSize);
    }
    return own;
  }

  private parent(p: Zxy, tileSize: number): Promise<Tile> {
    const key = `${p.z}/${p.x}/${p.y}`;
    let hit = this.parents.get(key);
    if (!hit) {
      hit = this.inner.get(p, tileSize).catch(() => new Map<string, Feature[]>());
      this.parents.set(key, hit);
      if (this.parents.size > 24) {
        const oldest = this.parents.keys().next().value;
        if (oldest !== undefined) this.parents.delete(oldest);
      }
    }
    return hit;
  }
}

/** The quarter (sixteenth, …) of an ancestor tile that covers one missing tile, in that tile's own pixels. */
function enlarge(data: Tile, up: number, dx: number, dy: number, size: number): Tile {
  const k = 1 << up;
  const ox = dx * size;
  const oy = dy * size;
  const pad = 96;
  const out: Tile = new Map();
  for (const [name, feats] of data) {
    const kept: Feature[] = [];
    for (const f of feats) {
      const bbox = { minX: f.bbox.minX * k - ox, minY: f.bbox.minY * k - oy, maxX: f.bbox.maxX * k - ox, maxY: f.bbox.maxY * k - oy };
      if (bbox.maxX < -pad || bbox.minX > size + pad || bbox.maxY < -pad || bbox.minY > size + pad) continue;
      // a point belongs to exactly one tile, or its label would be laid out once per neighbour
      if (f.geomType === GeomType.Point && (bbox.minX < 0 || bbox.minX >= size || bbox.minY < 0 || bbox.minY >= size)) continue;
      const geom = f.geom.map((ring) =>
        ring.map((pt) => {
          const q = pt.clone();
          q.x = pt.x * k - ox;
          q.y = pt.y * k - oy;
          return q;
        }),
      );
      kept.push({ props: f.props, bbox, geomType: f.geomType, geom, numVertices: f.numVertices });
    }
    out.set(name, kept);
  }
  return out;
}

/* ── colours: every one is a `--map-*` custom property of map.css ── */
const COLOURS = [
  "land",
  "urban",
  "green",
  "wood",
  "water",
  "plaza",
  "building",
  "building-edge",
  "road",
  "road-edge",
  "road-mid",
  "road-mid-edge",
  "road-main",
  "road-main-edge",
  "path",
  "rail",
  "border",
  "ink",
  "ink-soft",
  "ink-water",
  "halo",
] as const;
type Colour = (typeof COLOURS)[number];
export type MapColours = Record<Colour, string>;

/** Reads the palette as the browser resolved it (tokens, colour mixes and all). */
export function mapColours(box: HTMLElement): MapColours {
  const probe = document.createElement("i");
  probe.style.display = "none";
  box.appendChild(probe);
  const out = {} as MapColours;
  for (const name of COLOURS) {
    probe.style.color = `var(--map-${name})`;
    out[name] = getComputedStyle(probe).color;
  }
  probe.remove();
  return out;
}

const str = (f: Feature | undefined, key: string): string => {
  const v = f?.props[key];
  return typeof v === "string" ? v : "";
};
const num = (f: Feature | undefined, key: string): number => {
  const v = f?.props[key];
  return typeof v === "number" ? v : 0;
};
const kind = (f?: Feature) => str(f, "kind");
const detail = (f?: Feature) => str(f, "kind_detail");

/** Width in CSS pixels by display zoom: straight lines between stops on a doubling scale. */
const grow =
  (stops: [number, number][]) =>
  (z: number): number => {
    if (z <= stops[0][0]) return stops[0][1];
    for (let i = 1; i < stops.length; i++) {
      const [z1, w1] = stops[i];
      if (z <= z1) {
        const [z0, w0] = stops[i - 1];
        const t = (2 ** (z - z0) - 1) / (2 ** (z1 - z0) - 1);
        return w0 + (w1 - w0) * t;
      }
    }
    return stops[stops.length - 1][1];
  };

const URBAN = new Set(["residential", "commercial", "industrial", "retail", "railway", "school", "university", "college", "hospital", "kindergarten", "military"]);
const GREEN = new Set(["park", "meadow", "grassland", "grass", "pitch", "playground", "allotments", "cemetery", "recreation_ground", "garden", "golf_course", "village_green", "scrub", "orchard", "vineyard", "zoo"]);
const WOOD = new Set(["forest", "wood", "nature_reserve", "national_park", "protected_area"]);
const PLAZA = new Set(["pedestrian", "platform", "pier"]);

/** One class of road: who belongs to it and how wide it is. */
type RoadClass = { test: (f: Feature) => boolean; width: (z: number) => number; fill: Colour; edge: Colour; from: number; edgeFrom: number };
const isLink = (f: Feature) => f.props.is_link === true || detail(f).endsWith("_link");
const ROADS: RoadClass[] = [
  // lowest first: a bigger road is painted over a smaller one where they meet
  { test: (f) => kind(f) === "minor_road" && (detail(f) === "service" || detail(f) === "parking_aisle"), width: grow([[14, 0.5], [16, 1.8], [18, 6], [19, 11]]), fill: "road", edge: "road-edge", from: 15, edgeFrom: 16 },
  { test: (f) => kind(f) === "other", width: grow([[14, 0.8], [16, 3], [18, 9], [19, 16]]), fill: "road", edge: "road-edge", from: 14, edgeFrom: 15 },
  { test: (f) => kind(f) === "minor_road" && detail(f) !== "service" && detail(f) !== "parking_aisle", width: grow([[12, 0.4], [14, 1.4], [16, 4.5], [18, 12], [19, 20]]), fill: "road", edge: "road-edge", from: 12, edgeFrom: 14 },
  { test: (f) => kind(f) === "major_road" && isLink(f), width: grow([[11, 0.5], [14, 1.6], [16, 4.5], [18, 11], [19, 18]]), fill: "road-mid", edge: "road-mid-edge", from: 11, edgeFrom: 13 },
  { test: (f) => kind(f) === "major_road" && !isLink(f) && detail(f) === "tertiary", width: grow([[10, 0.5], [12, 1.1], [14, 2.6], [16, 6.5], [18, 15], [19, 24]]), fill: "road", edge: "road-edge", from: 11, edgeFrom: 12 },
  { test: (f) => kind(f) === "major_road" && !isLink(f) && detail(f) === "secondary", width: grow([[10, 0.8], [12, 1.7], [14, 3.4], [16, 7.5], [18, 17], [19, 27]]), fill: "road-mid", edge: "road-mid-edge", from: 10, edgeFrom: 11 },
  { test: (f) => kind(f) === "major_road" && !isLink(f) && detail(f) === "primary", width: grow([[10, 1.3], [12, 2.4], [14, 4.4], [16, 9], [18, 19], [19, 30]]), fill: "road-main", edge: "road-main-edge", from: 10, edgeFrom: 10 },
  { test: (f) => kind(f) === "highway" && isLink(f), width: grow([[10, 0.6], [14, 2], [16, 5], [18, 12], [19, 19]]), fill: "road-main", edge: "road-main-edge", from: 11, edgeFrom: 12 },
  { test: (f) => (kind(f) === "highway" && !isLink(f)) || (kind(f) === "major_road" && !isLink(f) && detail(f) === "trunk"), width: grow([[10, 1.9], [12, 3.2], [14, 5.6], [16, 11], [18, 22], [19, 34]]), fill: "road-main", edge: "road-main-edge", from: 10, edgeFrom: 10 },
];

export function paintRules(c: MapColours, lite: boolean): PaintRule[] {
  const rules: PaintRule[] = [
    { dataLayer: "earth", symbolizer: new PolygonSymbolizer({ fill: c.land }) },
    // far out the file only knows land cover
    { dataLayer: "landcover", maxzoom: 9, symbolizer: new PolygonSymbolizer({ fill: c.wood, opacity: 0.6 }), filter: (_z, f) => kind(f) === "forest" },
    { dataLayer: "landuse", symbolizer: new PolygonSymbolizer({ fill: c.urban }), filter: (_z, f) => URBAN.has(kind(f)) },
    { dataLayer: "landuse", symbolizer: new PolygonSymbolizer({ fill: c.green }), filter: (_z, f) => GREEN.has(kind(f)) },
    { dataLayer: "landuse", symbolizer: new PolygonSymbolizer({ fill: c.wood }), filter: (_z, f) => WOOD.has(kind(f)) },
    { dataLayer: "water", symbolizer: new PolygonSymbolizer({ fill: c.water }), filter: (_z, f) => f.geomType === GeomType.Polygon },
    {
      dataLayer: "water",
      symbolizer: new LineSymbolizer({ color: c.water, width: grow([[10, 1], [13, 2], [16, 5], [19, 14]]), lineCap: "round", lineJoin: "round" }),
      filter: (_z, f) => f.geomType === GeomType.Line && (kind(f) === "river" || kind(f) === "canal"),
    },
    {
      dataLayer: "water",
      minzoom: 13,
      symbolizer: new LineSymbolizer({ color: c.water, width: grow([[13, 0.6], [16, 1.6], [19, 5]]), lineCap: "round", lineJoin: "round" }),
      filter: (_z, f) => f.geomType === GeomType.Line && kind(f) !== "river" && kind(f) !== "canal",
    },
    { dataLayer: "landuse", minzoom: 14, symbolizer: new PolygonSymbolizer({ fill: c.plaza }), filter: (_z, f) => PLAZA.has(kind(f)) },
    // two rules, not one with a width by zoom: the library keeps stroking once a symbolizer has stroked
    { dataLayer: "buildings", minzoom: 14, maxzoom: 16, symbolizer: new PolygonSymbolizer({ fill: c.building, opacity: (z) => (z < 15 ? 0.55 : 1) }), filter: (_z, f) => f.geomType === GeomType.Polygon },
    { dataLayer: "buildings", minzoom: 17, symbolizer: new PolygonSymbolizer({ fill: c.building, stroke: c["building-edge"], width: 0.8 }), filter: (_z, f) => f.geomType === GeomType.Polygon },
    {
      dataLayer: "boundaries",
      symbolizer: new LineSymbolizer({ color: c.border, width: 1.4, dash: [6, 4], dashColor: c.border, dashWidth: 1.4 }),
      filter: (_z, f) => kind(f) === "country",
    },
    {
      dataLayer: "roads",
      minzoom: 11,
      symbolizer: new LineSymbolizer({ color: c.rail, width: grow([[11, 0.7], [14, 1.1], [17, 2], [19, 3]]), dash: [7, 5], dashColor: c.rail, dashWidth: 1.1 }),
      filter: (_z, f) => kind(f) === "rail",
    },
  ];
  if (!lite) {
    rules.push({
      dataLayer: "roads",
      minzoom: 16,
      symbolizer: new LineSymbolizer({ color: c.path, width: 1.2, dash: [3, 3], dashColor: c.path, dashWidth: 1.2 }),
      filter: (_z, f) => kind(f) === "path" && detail(f) !== "crossing" && detail(f) !== "sidewalk",
    });
  }
  // all the edges first, then all the fills: junctions close without seams
  for (const r of ROADS) {
    rules.push({
      dataLayer: "roads",
      minzoom: r.edgeFrom,
      symbolizer: new LineSymbolizer({ color: c[r.edge], width: (z) => r.width(z) + (z >= 15 ? 2.4 : 1.6), lineCap: "round", lineJoin: "round" }),
      filter: (_z, f) => r.test(f),
    });
  }
  for (const r of ROADS) {
    rules.push({
      dataLayer: "roads",
      minzoom: r.from,
      symbolizer: new LineSymbolizer({ color: c[r.fill], width: r.width, lineCap: "round", lineJoin: "round" }),
      filter: (_z, f) => r.test(f),
    });
  }
  return rules;
}

/** The library strokes halos with mitred joins, which grow spikes on letters like M and k. */
const soft = (s: LabelSymbolizer): LabelSymbolizer => ({
  place: (layout, geom, feature) =>
    s.place(layout, geom, feature)?.map((label) => ({
      ...label,
      draw: (ctx, extra) => {
        ctx.lineJoin = "round";
        label.draw(ctx, extra);
      },
    })),
});

const NAME = ["name:pl", "name"];

type Pt = Feature["geom"][number][number];

/**
 * A name along a street or a river. The library's own line label wants a stretch that is straight
 * to within four degrees, which leaves most streets of an old town without a name; this one sets
 * the name straight on any stretch that bends less than about half a letter's height, starting
 * from the middle of the line.
 */
class StreetLabel implements LabelSymbolizer {
  constructor(private readonly o: { props: string[]; font: (z: number) => string; fill: string; halo: string; haloWidth: number; repeat: number; maxChars?: number }) {}

  place(layout: Layout, geom: Pt[][], feature: Feature): Label[] | undefined {
    let name = "";
    for (const key of this.o.props) {
      const v = feature.props[key];
      if (typeof v === "string" && v) {
        name = v;
        break;
      }
    }
    if (!name || name.length > (this.o.maxChars ?? 36)) return undefined;

    const font = this.o.font(layout.zoom);
    layout.scratch.font = font;
    const m = layout.scratch.measureText(name);
    const w = m.width;
    const h = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
    const repeat = layout.overzoom > 4 ? this.o.repeat * (1 << (layout.overzoom - 4)) : this.o.repeat;
    const bend = Math.max(3, h * 0.6);
    const cell = h * 1.8;
    const { fill, halo, haloWidth } = this.o;
    const labels: Label[] = [];

    for (const line of geom) {
      if (line.length < 2) continue;
      const dist = [0];
      for (let i = 1; i < line.length; i++) dist.push(dist[i - 1] + Math.hypot(line[i].x - line[i - 1].x, line[i].y - line[i - 1].y));
      const total = dist[dist.length - 1];
      if (total < w + h) continue;

      const at = (s: number): Pt => {
        let i = 1;
        while (i < line.length - 1 && dist[i] < s) i++;
        const t = dist[i] === dist[i - 1] ? 0 : (s - dist[i - 1]) / (dist[i] - dist[i - 1]);
        const q = line[i - 1].clone();
        q.x += (line[i].x - line[i - 1].x) * t;
        q.y += (line[i].y - line[i - 1].y) * t;
        return q;
      };
      /** the name fits between s and s + w when the street stays within `bend` of a straight line there */
      const straight = (s: number): [Pt, Pt] | null => {
        const a = at(s);
        const b = at(s + w);
        const chord = Math.hypot(b.x - a.x, b.y - a.y);
        if (chord < w * 0.94) return null;
        for (let i = 1; i < line.length - 1; i++) {
          if (dist[i] <= s || dist[i] >= s + w) continue;
          if (Math.abs((b.x - a.x) * (line[i].y - a.y) - (b.y - a.y) * (line[i].x - a.x)) / chord > bend) return null;
        }
        return [a, b];
      };

      // from the middle outwards, so a street with one name carries it where the eye looks
      const first = h / 2;
      const last = total - w - h / 2;
      const step = Math.max(10, w / 4);
      const starts: number[] = [];
      const mid = (first + last) / 2;
      for (let k = 0; mid - k * step >= first || mid + k * step <= last; k++) {
        if (mid + k * step <= last) starts.push(mid + k * step);
        if (k > 0 && mid - k * step >= first) starts.push(mid - k * step);
      }
      const taken: number[] = [];
      for (const s of starts) {
        if (taken.some((t) => Math.abs(t - s) < w + repeat)) continue;
        const span = straight(s);
        if (!span) continue;
        taken.push(s);
        const [a, b] = span;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const chord = Math.hypot(dx, dy);
        const bboxes = [];
        for (let d = 0; d < chord + cell / 2; d += cell) {
          const x = a.x + (dx * d) / chord;
          const y = a.y + (dy * d) / chord;
          bboxes.push({ minX: x - cell / 2, minY: y - cell / 2, maxX: x + cell / 2, maxY: y + cell / 2 });
        }
        labels.push({
          anchor: a,
          bboxes,
          deduplicationKey: name,
          deduplicationDistance: repeat,
          draw: (ctx) => {
            ctx.globalAlpha = 1;
            ctx.rotate(Math.atan2(dy, dx));
            // always left to right, and centred on the stretch
            if (dx < 0) {
              ctx.scale(-1, -1);
              ctx.translate(-chord, 0);
            }
            ctx.translate((chord - w) / 2, (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
            ctx.font = font;
            ctx.lineJoin = "round";
            ctx.lineWidth = haloWidth;
            ctx.strokeStyle = halo;
            ctx.strokeText(name, 0, 0);
            ctx.fillStyle = fill;
            ctx.fillText(name, 0, 0);
          },
        });
      }
    }
    return labels.length ? labels : undefined;
  }
}
/** landmarks a guest steers by; everything else in the POI layer is noise at this size */
const LANDMARKS = new Set(["station", "townhall", "place_of_worship", "hospital", "school", "university", "museum", "marketplace", "stadium", "castle", "attraction", "cemetery", "park", "fire_station", "police", "post_office"]);

export function labelRules(c: MapColours, family: string, lite: boolean): LabelRule[] {
  const font = (weight: number, size: number) => `${weight} ${size}px ${family}`;
  const place = detail;
  const byRank = (a: Feature["props"], b: Feature["props"]) => (typeof b.population_rank === "number" ? b.population_rank : 0) - (typeof a.population_rank === "number" ? a.population_rank : 0);

  const rules: LabelRule[] = [
    {
      // towns: the names people give when they say where they live
      dataLayer: "places",
      symbolizer: soft(
        new CenteredTextSymbolizer({
          labelProps: NAME,
          fill: c.ink,
          stroke: c.halo,
          width: 2,
          lineHeight: 1.25,
          maxLineChars: 14,
          font: (z, f) => font(700, place(f) === "city" ? (z >= 12 ? 19 : 16) : z >= 14 ? 19 : z >= 12 ? 16.5 : 14),
        }),
      ),
      sort: byRank,
      filter: (_z, f) => kind(f) === "locality" && (place(f) === "city" || place(f) === "town"),
    },
    {
      dataLayer: "places",
      minzoom: 11,
      symbolizer: soft(
        new CenteredTextSymbolizer({
          labelProps: NAME,
          // far out the villages stand back so the towns can be found at a glance
          fill: (z) => (z >= 13 ? c.ink : c["ink-soft"]),
          stroke: c.halo,
          width: 1.8,
          lineHeight: 1.25,
          maxLineChars: 14,
          font: (z) => (z >= 13 ? font(600, z >= 14 ? 14.5 : 13) : font(500, 11.5)),
        }),
      ),
      sort: byRank,
      filter: (_z, f) => kind(f) === "locality" && place(f) === "village",
    },
    {
      // road numbers stand in for names while the streets are still too thin to name
      dataLayer: "roads",
      minzoom: 10,
      maxzoom: 14,
      symbolizer: new StreetLabel({ props: ["ref"], fill: c.ink, halo: c.halo, haloWidth: 3.2, font: () => font(700, 11), repeat: 420, maxChars: 8 }),
      filter: (_z, f) => (kind(f) === "highway" || (kind(f) === "major_road" && (detail(f) === "trunk" || detail(f) === "primary" || detail(f) === "secondary"))) && !isLink(f),
    },
    {
      dataLayer: "water",
      minzoom: 12,
      symbolizer: new StreetLabel({ props: NAME, fill: c["ink-water"], halo: c.halo, haloWidth: 2.6, font: () => font(600, 12), repeat: 520 }),
      filter: (_z, f) => f.geomType === GeomType.Line && kind(f) === "river",
    },
    {
      // parts of town and hamlets, in spaced capitals like the site's small labels
      dataLayer: "places",
      minzoom: 13,
      symbolizer: soft(
        new CenteredTextSymbolizer({
          labelProps: NAME,
          fill: c["ink-soft"],
          stroke: c.halo,
          width: 1.6,
          lineHeight: 1.3,
          maxLineChars: 14,
          letterSpacing: 0.9,
          textTransform: "uppercase",
          font: font(600, 10.5),
        }),
      ),
      filter: (z, f) => (kind(f) === "locality" && place(f) !== "city" && place(f) !== "town" && place(f) !== "village") || (kind(f) === "neighbourhood" && z >= 14),
    },
    {
      dataLayer: "roads",
      minzoom: 14,
      symbolizer: new StreetLabel({ props: NAME, fill: c.ink, halo: c.halo, haloWidth: 3.2, font: (z) => font(600, z >= 16 ? 12.5 : 11.5), repeat: 360 }),
      filter: (_z, f) => kind(f) === "highway" || kind(f) === "major_road",
    },
    {
      dataLayer: "roads",
      minzoom: 16,
      symbolizer: new StreetLabel({ props: NAME, fill: c["ink-soft"], halo: c.halo, haloWidth: 3, font: (z) => font(500, z >= 17 ? 12 : 11), repeat: 320 }),
      filter: (z, f) => (kind(f) === "minor_road" && (z >= 18 || (detail(f) !== "service" && detail(f) !== "parking_aisle"))) || kind(f) === "other",
    },
  ];
  if (lite) return rules;

  rules.push(
    {
      dataLayer: "pois",
      minzoom: 16,
      symbolizer: new GroupSymbolizer([
        new CircleSymbolizer({ radius: 2.6, fill: c["ink-soft"], stroke: c.halo, width: 1.4 }),
        soft(
          new OffsetTextSymbolizer({
            labelProps: NAME,
            fill: c["ink-soft"],
            stroke: c.halo,
            width: 1.6,
            lineHeight: 1.25,
            maxLineChars: 16,
            offsetX: 6,
            offsetY: 5,
            placements: [TextPlacements.E, TextPlacements.W, TextPlacements.S, TextPlacements.N],
            font: font(500, 11),
          }),
        ),
      ]),
      sort: (a, b) => (typeof a.min_zoom === "number" ? a.min_zoom : 99) - (typeof b.min_zoom === "number" ? b.min_zoom : 99),
      filter: (z, f) => LANDMARKS.has(kind(f)) && str(f, "name") !== "" && (z >= 17 || num(f, "min_zoom") <= 15),
    },
    {
      // house numbers, for setting the pin on the right door
      dataLayer: "buildings",
      minzoom: 18,
      symbolizer: new CenteredTextSymbolizer({ labelProps: ["addr_housenumber"], fill: c["ink-soft"], stroke: c.halo, width: 1.2, font: font(500, 10) }),
      filter: (_z, f) => kind(f) === "address",
    },
  );
  return rules;
}

/** What leafletLayer() gives back, as far as this file uses it. */
type VectorLayer = L.GridLayer & { views: Map<string, View>; clearLayout: () => void; rerenderTiles: () => void };

const waitFor = <T,>(p: Promise<T>, ms: number): Promise<"late" | "ok"> =>
  Promise.race([p.then(() => "ok" as const, () => "ok" as const), new Promise<"late">((resolve) => setTimeout(() => resolve("late"), ms))]);

/**
 * Builds the layer for one map. Resolves with null when the file cannot be read (offline, a host
 * without range requests): the caller keeps its plain grid.
 */
export async function createBasemap(box: HTMLElement): Promise<L.GridLayer | null> {
  const source = new PmtilesSource(MAP_FILE, false);
  try {
    await source.p.getHeader();
  } catch {
    return null;
  }

  const lite = document.documentElement.hasAttribute("data-lite");
  const family = getComputedStyle(box).fontFamily || "sans-serif";
  const fonts = Promise.all([500, 600, 700].map((w) => document.fonts.load(`${w} 12px ${family}`, "Skoczów Wisła ąęłńóśźż 52")));
  const inTime = await waitFor(fonts, 1200);

  // protomaps-leaflet builds its layer class on the global Leaflet
  const scope = window as unknown as { L?: typeof L };
  if (!scope.L) scope.L = L;

  const colours = mapColours(box);
  const layer = leafletLayer({
    url: source.p,
    paintRules: paintRules(colours, lite),
    labelRules: labelRules(colours, family, lite),
    backgroundColor: colours.land,
    attribution: MAP_ATTRIBUTION,
    maxDataZoom: DATA_MAX,
    minZoom: MAP_MIN_ZOOM,
    maxZoom: MAP_MAX_ZOOM,
    zIndex: 2,
    keepBuffer: 1,
    updateWhenZooming: false,
    // sharp on a phone without filling its memory with canvases
    devicePixelRatio: Math.min(window.devicePixelRatio || 1, lite ? 1.5 : 2.5),
  }) as unknown as VectorLayer;
  layer.views = new Map([["", new View(new TileCache(new Pyramid(source), 512), DATA_MAX, 1)]]);

  if (inTime === "late") {
    // the letters arrived after the first tiles were lettered in the fallback face
    void fonts.then(
      () => {
        layer.clearLayout();
        layer.rerenderTiles();
      },
      () => undefined,
    );
  }
  return layer;
}
