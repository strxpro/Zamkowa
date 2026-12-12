import type { FloorDecor, FloorZone, Table } from "../types";

/**
 * DEMO floor plan in plan units (1 unit ≈ 10 cm): the real room layout is not public, so this one
 * only shows how the booking screen works. Redraw it in the panel → Sala before going live.
 */
export const floorSize = { width: 1000, height: 640 };

export const zones: FloorZone[] = [
  { id: "sala", name: { pl: "Sala główna", en: "Main room", it: "Sala principale" }, accent: "wine" },
  { id: "okno", name: { pl: "Przy oknach", en: "By the windows", it: "Vicino alle finestre" }, accent: "saffron" },
  { id: "boczna", name: { pl: "Sala boczna", en: "Side room", it: "Sala laterale" }, accent: "forest" },
  { id: "ogrod", name: { pl: "Ogródek", en: "Garden", it: "Giardino" }, accent: "tomato" },
];

const tb = (label: string, zoneId: string, shape: Table["shape"], seats: number, x: number, y: number, w: number, h: number, extra: Partial<Table> = {}): Table => ({
  id: `t${label}`,
  label,
  seats,
  minSeats: seats >= 6 ? 4 : seats >= 4 ? 2 : 1,
  zoneId,
  shape,
  x,
  y,
  w,
  h,
  active: true,
  live: "free",
  ...extra,
});

export const tables: Table[] = [
  // by the windows (top wall)
  tb("1", "okno", "square", 2, 70, 60, 70, 70),
  tb("2", "okno", "square", 2, 190, 60, 70, 70),
  tb("3", "okno", "rect", 4, 310, 55, 110, 80),
  tb("4", "okno", "rect", 4, 470, 55, 110, 80),
  // main room
  tb("5", "sala", "round", 4, 90, 220, 96, 96),
  tb("6", "sala", "round", 4, 250, 220, 96, 96),
  tb("7", "sala", "rect", 6, 410, 225, 150, 86),
  tb("8", "sala", "round", 5, 110, 390, 104, 104),
  tb("9", "sala", "rect", 8, 280, 400, 200, 90),
  tb("10", "sala", "booth", 4, 60, 540, 130, 70),
  tb("11", "sala", "booth", 4, 220, 540, 130, 70),
  tb("12", "sala", "booth", 4, 380, 540, 130, 70),
  // side room
  tb("14", "boczna", "round", 2, 680, 70, 76, 76),
  tb("15", "boczna", "round", 2, 800, 70, 76, 76),
  tb("16", "boczna", "rect", 6, 690, 200, 170, 86),
  tb("17", "boczna", "rect", 10, 670, 340, 240, 96),
  // garden
  tb("20", "ogrod", "round", 4, 660, 500, 90, 90),
  tb("21", "ogrod", "round", 4, 780, 500, 90, 90),
  tb("22", "ogrod", "square", 2, 900, 510, 66, 66),
];

export const decor: FloorDecor[] = [
  { id: "d-wall", kind: "wall", x: 610, y: 20, w: 12, h: 430 },
  { id: "d-wall2", kind: "wall", x: 610, y: 460, w: 370, h: 12 },
  { id: "d-bar", kind: "bar", x: 520, y: 390, w: 70, h: 200, text: { pl: "Bar", en: "Bar", it: "Bar" } },
  { id: "d-door", kind: "door", x: 20, y: 300, w: 14, h: 90, text: { pl: "Wejście", en: "Entrance", it: "Ingresso" } },
  { id: "d-win1", kind: "window", x: 60, y: 14, w: 210, h: 10 },
  { id: "d-win2", kind: "window", x: 310, y: 14, w: 270, h: 10 },
  { id: "d-plant1", kind: "plant", x: 560, y: 150, w: 36, h: 36 },
  { id: "d-plant2", kind: "plant", x: 630, y: 590, w: 36, h: 36 },
  { id: "d-plant3", kind: "plant", x: 950, y: 600, w: 36, h: 36 },
];
