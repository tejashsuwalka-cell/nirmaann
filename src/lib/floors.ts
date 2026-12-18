import type { FurnitureType, Layout } from "./layout-types";
import { CANVAS_H, CANVAS_W, GRID_SIZE, WALL_THICKNESS, DOOR_WIDTH, FURNITURE_SIZE, GARAGE_WIDTH, WINDOW_WIDTH, nearestWall, uid } from "./geometry";
import { openingPosition } from "./editing";

export interface Floor { id: string; name: string; layout: Layout }

export const floorName = (i: number) => (i === 0 ? "Ground floor" : `Floor ${i}`);

/** Scanned plan in metres (origin anywhere) -> canvas layout centred on the drawing area. */
export interface ScannedPlan {
  walls: { x1: number; y1: number; x2: number; y2: number; thickness: number }[];
  doors: { x: number; y: number; width: number; /** "garage" for a vehicle door. */ kind?: string | undefined }[];
  windows: { x: number; y: number; width: number }[];
  /** Things standing in the rooms: centre point, and degrees turned clockwise from the type's resting direction. */
  furniture?: { type: string; x: number; y: number; rotation: number }[] | undefined;
}

export function planToLayout(plan: ScannedPlan): Layout {
  const pts = plan.walls.flatMap(w => [[w.x1, w.y1], [w.x2, w.y2]]);
  if (!pts.length) return { walls: [], doors: [], windows: [], furniture: [] };
  const xs = pts.map(p => p[0]!), ys = pts.map(p => p[1]!);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  // Fit inside the canvas if the plan is larger than it at 1 grid = 1 m.
  const fit = Math.min(1, (CANVAS_W - 80) / ((maxX - minX) * GRID_SIZE || 1), (CANVAS_H - 80) / ((maxY - minY) * GRID_SIZE || 1));
  const s = GRID_SIZE * fit;
  const ox = CANVAS_W / 2 - ((minX + maxX) / 2) * s, oy = CANVAS_H / 2 - ((minY + maxY) / 2) * s;
  const r = (v: number) => Math.round(v * 2) / 2;
  const walls = plan.walls
    .map(w => ({ id: uid("wall"), x1: r(w.x1 * s + ox), y1: r(w.y1 * s + oy), x2: r(w.x2 * s + ox), y2: r(w.y2 * s + oy), thickness: Math.max(6, Math.min(30, (w.thickness || 0.2) * GRID_SIZE)) || WALL_THICKNESS, height: 56 }))
    .filter(w => Math.hypot(w.x2 - w.x1, w.y2 - w.y1) >= 5);
  const accepted: Layout = { walls, doors: [], windows: [], furniture: [] };
  const attach = (o: { x: number; y: number; width: number }, fallback: number) => {
    const n = nearestWall(o.x * s + ox, o.y * s + oy, walls);
    if (!n || n.dist > 30) return null;
    // A wide opening on a short wall is narrowed to fit rather than lost.
    const room = Math.hypot(n.wall.x2 - n.wall.x1, n.wall.y2 - n.wall.y1) - 10;
    const width = Math.max(16, Math.min((o.width || fallback / GRID_SIZE) * s, room));
    const position = openingPosition(accepted, n.projX, n.projY, width, undefined, n.wall.id);
    return position ? { id: uid("o"), ...position, width } : null;
  };
  for (const d of plan.doors) {
    const garage = d.kind === "garage", door = attach(d, garage ? GARAGE_WIDTH : DOOR_WIDTH);
    if (door) accepted.doors.push(garage ? { ...door, kind: "garage" } : { ...door, swing: "left" });
  }
  for (const w of plan.windows) { const window = attach(w, WINDOW_WIDTH); if (window) accepted.windows.push({ ...window, height: 26, sillHeight: 18 }); }
  for (const f of plan.furniture ?? []) {
    if (!(f.type in FURNITURE_SIZE) || !Number.isFinite(f.x) || !Number.isFinite(f.y)) continue;
    const x = f.x * s + ox, y = f.y * s + oy;
    // Anything the reader placed well outside the building is a misreading.
    if (x < minX * s + ox - 60 || x > maxX * s + ox + 60 || y < minY * s + oy - 60 || y > maxY * s + oy + 60) continue;
    const turn = Number.isFinite(f.rotation) ? f.rotation : 0;
    accepted.furniture.push({ id: uid("f"), type: f.type as FurnitureType, x: r(x), y: r(y), rotation: ((Math.round(turn / 15) * 15) % 360 + 360) % 360, scale: Math.max(0.5, fit) });
  }
  return accepted;
}
