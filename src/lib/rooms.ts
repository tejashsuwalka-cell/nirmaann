import type { FurnitureType, Layout } from "./layout-types";
import { CANVAS_H, CANVAS_W, GRID_SIZE, distanceToSegment } from "./geometry";
import { distanceToWall, isCurved, wallPoints } from "./arcs";

/** An enclosed space found between the walls. Area is the clear floor inside the wall faces, in m². */
export interface Room { id: number; name: string; area: number; /** A point inside the room, in canvas px, for its label and for stepping in. */ x: number; y: number }
export interface RoomPlan { rooms: Room[]; /** Total clear floor of all rooms, m². */ area: number; /** The room a canvas point lies in, if any. */ at: (x: number, y: number) => Room | null }

const CELL = 2, PAD = 4;
const COLS = Math.ceil(CANVAS_W / CELL) + PAD * 2, ROWS = Math.ceil(CANVAS_H / CELL) + PAD * 2;
const MIN_AREA = 1;
/** Which furnishing decides what a room is called, most telling first. */
const NAMING: [FurnitureType, string][] = [["car", "Garage"], ["toilet", "Bathroom"], ["kitchen", "Kitchen"], ["bed", "Bedroom"], ["dining", "Dining"], ["sofa", "Living room"], ["tv_unit", "Living room"], ["desk", "Study"], ["basin", "Bathroom"], ["armchair", "Lounge"], ["wardrobe", "Dressing"]];

const cache = new WeakMap<Layout, RoomPlan>();

/** Finds the rooms of a floor by filling the space the walls close off. Gaps in the walls let a space leak outside, so it is not counted. */
export function detectRooms(layout: Layout): RoomPlan {
  const hit = cache.get(layout);
  if (hit) return hit;
  const grid = new Int32Array(COLS * ROWS); // 0 = open, -1 = wall, -2 = outside, >0 = room id
  // Cells are centred on even px, so the faces of a standard wall drawn on the grid fall exactly on cell edges.
  const col = (x: number) => Math.round(x / CELL) + PAD, row = (y: number) => Math.round(y / CELL) + PAD;
  for (const w of layout.walls) {
    const pts = wallPoints(w, 24), half = Math.max(1, w.thickness / 2);
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      if (!a || !b) continue;
      const c0 = Math.max(0, col(Math.min(a.x, b.x) - half)), c1 = Math.min(COLS - 1, col(Math.max(a.x, b.x) + half));
      const r0 = Math.max(0, row(Math.min(a.y, b.y) - half)), r1 = Math.min(ROWS - 1, row(Math.max(a.y, b.y) + half));
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
        if (distanceToSegment((c - PAD) * CELL, (r - PAD) * CELL, a.x, a.y, b.x, b.y) < half) grid[r * COLS + c] = -1;
      }
    }
  }
  const stack: number[] = [];
  const fill = (start: number, value: number) => {
    let count = 0, sx = 0, sy = 0;
    grid[start] = value; stack.push(start);
    while (stack.length) {
      const i = stack.pop() ?? 0, c = i % COLS, r = (i - c) / COLS;
      count++; sx += c; sy += r;
      if (c > 0 && grid[i - 1] === 0) { grid[i - 1] = value; stack.push(i - 1); }
      if (c < COLS - 1 && grid[i + 1] === 0) { grid[i + 1] = value; stack.push(i + 1); }
      if (r > 0 && grid[i - COLS] === 0) { grid[i - COLS] = value; stack.push(i - COLS); }
      if (r < ROWS - 1 && grid[i + COLS] === 0) { grid[i + COLS] = value; stack.push(i + COLS); }
    }
    return { count, cx: sx / count, cy: sy / count };
  };
  fill(0, -2);
  const found: (Room & { key: number })[] = [];
  let next = 1;
  for (let i = 0; i < grid.length; i++) {
    if (grid[i] !== 0) continue;
    const key = next++, { count, cx, cy } = fill(i, key);
    const area = (count * CELL * CELL) / (GRID_SIZE * GRID_SIZE);
    if (area < MIN_AREA) continue;
    // The centre of an L-shaped room can fall outside it; use the nearest floor of the room instead.
    let bx = cx, by = cy, best = Infinity;
    if (grid[Math.round(cy) * COLS + Math.round(cx)] !== key) {
      for (let j = i; j < grid.length; j++) if (grid[j] === key) { const c = j % COLS, r = (j - c) / COLS, d = (c - cx) ** 2 + (r - cy) ** 2; if (d < best) { best = d; bx = c; by = r; } }
    }
    found.push({ key, id: 0, name: "", area, x: (bx - PAD) * CELL, y: (by - PAD) * CELL });
  }
  const keyAt = (x: number, y: number) => { const c = col(x), r = row(y); return c < 0 || r < 0 || c >= COLS || r >= ROWS ? 0 : grid[r * COLS + c] ?? 0; };
  found.sort((a, b) => b.area - a.area);
  const kinds = new Map<number, Set<FurnitureType>>();
  for (const f of layout.furniture) { const k = keyAt(f.x, f.y); if (k > 0) kinds.set(k, (kinds.get(k) ?? new Set()).add(f.type)); }
  const base = found.map(r => NAMING.find(([type]) => kinds.get(r.key)?.has(type))?.[1] ?? "Room");
  const totals = new Map<string, number>(), seen = new Map<string, number>();
  for (const n of base) totals.set(n, (totals.get(n) ?? 0) + 1);
  const rooms = found.map((r, i) => {
    const n = base[i] ?? "Room", order = (seen.get(n) ?? 0) + 1;
    seen.set(n, order);
    return { ...r, id: i + 1, name: (totals.get(n) ?? 0) > 1 ? `${n} ${order}` : n };
  });
  const byKey = new Map(rooms.map(r => [r.key, r]));
  const plan: RoomPlan = { rooms, area: rooms.reduce((s, r) => s + r.area, 0), at: (x, y) => byKey.get(keyAt(x, y)) ?? null };
  cache.set(layout, plan);
  return plan;
}

/** Whether a person can stand at this canvas point: clear of every wall, except where a hinged door lets them through. */
export function canStand(layout: Layout, x: number, y: number, body = 5) {
  for (const w of layout.walls) {
    const reach = w.thickness / 2 + body;
    if (isCurved(w)) { if (distanceToWall(x, y, w) < reach) return false; continue; }
    const dx = w.x2 - w.x1, dy = w.y2 - w.y1, len = Math.hypot(dx, dy);
    if (len < 1) continue;
    const along = ((x - w.x1) * dx + (y - w.y1) * dy) / len, t = Math.max(0, Math.min(len, along));
    if (Math.hypot(x - (w.x1 + (dx * t) / len), y - (w.y1 + (dy * t) / len)) >= reach) continue;
    const through = layout.doors.some(d => d.wallId === w.id && d.kind !== "garage" && Math.abs(((d.x - w.x1) * dx + (d.y - w.y1) * dy) / len - along) < d.width / 2 - 3);
    if (!through) return false;
  }
  return true;
}
