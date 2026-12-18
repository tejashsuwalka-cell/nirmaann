import type { FurnitureItem, FurnitureType, Layout, Wall } from "./layout-types";
import { CANVAS_H, CANVAS_W, GARAGE_WIDTH, GRID_SIZE, WALL_THICKNESS, uid } from "./geometry";
import { openingPosition } from "./editing";
import { isCurved } from "./arcs";
import { detectRooms } from "./rooms";
import { fixHouse } from "./rules";
import { ROOFS, type RoofType } from "./settings";

/** The short description of a house the AI writes: rooms as rectangles in metres. NIRMAAN draws everything else from it. */
export const ROOM_KINDS = ["living", "bedroom", "kitchen", "dining", "bathroom", "garage", "study", "hall"] as const;
export type RoomKind = (typeof ROOM_KINDS)[number];
export interface ProgramRoom { k: RoomKind; x: number; y: number; w: number; h: number }
export interface Program { floors: { rooms: ProgramRoom[] }[]; roof: RoofType }

/** Largest house the drawing area holds, in metres. */
export const MAX_W = 32, MAX_H = 22, MAX_FLOORS = 4, MAX_ROOMS = 14;
const KIND_OF: Record<string, RoomKind> = { "Living room": "living", Lounge: "living", Bedroom: "bedroom", Kitchen: "kitchen", Dining: "dining", Bathroom: "bathroom", Garage: "garage", Study: "study", Dressing: "bedroom" };
const half = (v: number) => Math.round(v * 2) / 2;

/** Keeps only what is usable from an AI answer: known room kinds, sensible sizes, inside the drawing area. */
export function cleanProgram(raw: unknown): Program | null {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const floors = (Array.isArray(r["floors"]) ? r["floors"] : []).slice(0, MAX_FLOORS).map(f => {
    const list = f && typeof f === "object" && Array.isArray((f as Record<string, unknown>)["rooms"]) ? ((f as Record<string, unknown>)["rooms"] as unknown[]) : [];
    return { rooms: list.slice(0, MAX_ROOMS).flatMap(item => {
      const o = (item && typeof item === "object" ? item : {}) as Record<string, unknown>, n = (key: string) => (typeof o[key] === "number" && Number.isFinite(o[key]) ? half(o[key] as number) : NaN);
      const k = ROOM_KINDS.find(kind => kind === o["k"]), x = n("x"), y = n("y"), w = n("w"), h = n("h");
      return k && [x, y, w, h].every(Number.isFinite) && w >= 1.5 && h >= 1.5 ? [{ k, x, y, w, h }] : [];
    }) };
  }).filter(f => f.rooms.length);
  if (!floors.length) return null;
  const all = floors.flatMap(f => f.rooms), minX = Math.min(...all.map(q => q.x)), minY = Math.min(...all.map(q => q.y));
  for (const q of all) { q.x -= minX; q.y -= minY; }
  for (const f of floors) f.rooms = f.rooms.filter(q => q.x + q.w <= MAX_W && q.y + q.h <= MAX_H);
  const kept = floors.filter(f => f.rooms.length);
  const roof = typeof r["roof"] === "string" && r["roof"] in ROOFS ? (r["roof"] as RoofType) : "flat";
  return kept.length ? { floors: kept, roof } : null;
}

const same = (a: ProgramRoom, b: ProgramRoom) => a.k === b.k && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;

/** Reads a drawn house back into the short description, so the AI can be told what exists in a few words. Null when the plan has slanted or curved walls. */
export function describeHouse(floors: Layout[]): { program: Program; origin: { x: number; y: number } } | null {
  if (floors.some(l => l.walls.some(w => isCurved(w) || (Math.abs(w.x1 - w.x2) > 1 && Math.abs(w.y1 - w.y2) > 1)))) return null;
  const xs = floors.flatMap(l => l.walls.flatMap(w => [w.x1, w.x2])), ys = floors.flatMap(l => l.walls.flatMap(w => [w.y1, w.y2]));
  if (!xs.length) return null;
  const origin = { x: Math.min(...xs), y: Math.min(...ys) };
  const program: Program = { roof: "flat", floors: floors.map(layout => {
    const plan = detectRooms(layout), boxes = new Map<number, [number, number, number, number]>();
    for (let x = origin.x; x <= Math.max(...xs); x += 2) for (let y = origin.y; y <= Math.max(...ys); y += 2) {
      const room = plan.at(x, y);
      if (!room) continue;
      const b = boxes.get(room.id);
      if (b) { b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); } else boxes.set(room.id, [x, y, x, y]);
    }
    const m = (v: number) => half(v / GRID_SIZE);
    return { rooms: plan.rooms.flatMap(room => {
      const b = boxes.get(room.id);
      return b ? [{ k: KIND_OF[room.name.replace(/ \d+$/, "")] ?? "hall", x: m(b[0] - origin.x - 8), y: m(b[1] - origin.y - 8), w: Math.max(1.5, m(b[2] - b[0] + 16)), h: Math.max(1.5, m(b[3] - b[1] + 16)) }] : [];
    }) };
  }) };
  return { program, origin };
}

/** The few words sent to the AI for an edit: one line per floor, one short entry per room. */
export const programText = (p: Program) => p.floors.map((f, i) => `F${i}: ${f.rooms.map(r => `${r.k} ${r.x},${r.y} ${r.w}x${r.h}`).join("; ")}`).join("\n") + `\nroof: ${p.roof}`;

/** Furniture each kind of room starts with, placed against its walls. */
function furnish(r: ProgramRoom, x0: number, y0: number, x1: number, y1: number): FurnitureItem[] {
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, w = x1 - x0, h = y1 - y0;
  const f = (type: FurnitureType, x: number, y: number, rotation = 0): FurnitureItem => ({ id: uid("f"), type, x: Math.round(x), y: Math.round(y), rotation, scale: 1 });
  switch (r.k) {
    // Grand rooms (wider than about 8 m) get a second group of furniture, so they never look empty.
    case "living": return [f("rug", cx, y1 - 42), f("sofa", cx, y1 - 10, 180), f("coffee_table", cx, y1 - 36), f("tv_unit", cx, y0 + 6), ...(w > 110 ? [f("armchair", x0 + 14, cy), f("lamp", x1 - 8, y1 - 8)] : []), f("plant", x0 + 10, y0 + 10), ...(w > 150 ? [f("armchair", x1 - 14, cy, 180), f("plant", x1 - 10, y0 + 10), f("lamp", x0 + 8, y1 - 8)] : []), ...(w > 230 ? [f("sofa", cx - w / 3, y1 - 10, 180), f("sofa", cx + w / 3, y1 - 10, 180)] : [])];
    case "bedroom": return [f("bed", cx, y0 + 22), ...(h > 80 ? [f("wardrobe", w > 90 ? x0 + 24 : cx, y1 - 7, 180)] : []), ...(w > 100 ? [f("lamp", x1 - 8, y0 + 8)] : []), ...(w > 140 && h > 140 ? [f("rug", cx, y0 + 70), f("armchair", x1 - 14, y1 - 14, 180), f("desk", x1 - 18, cy, 90)] : [])];
    case "kitchen": return [f("kitchen", w > 66 ? x0 + 32 : cx, y0 + 7.5), ...(w > 100 && h > 90 ? [f("dining", cx, y1 - 28)] : []), ...(w > 130 ? [f("kitchen", x1 - 32, y0 + 7.5)] : [])];
    case "dining": return w > 230 ? [f("dining", cx - w / 4, cy), f("dining", cx + w / 4, cy), f("rug", cx, cy), f("plant", x1 - 10, y0 + 10), f("plant", x0 + 10, y0 + 10), f("lamp", x1 - 8, y1 - 8)] : [f("dining", cx, cy), f("plant", x1 - 10, y0 + 10)];
    case "bathroom": return [f("toilet", x0 + 10, y0 + 8), f("basin", x1 - 12, y0 + 6), ...(w > 80 && h > 80 ? [f("plant", x1 - 10, y1 - 10)] : [])];
    case "garage": return [f("car", cx, cy, w >= h ? 0 : 90)];
    case "study": return [f("desk", cx, y0 + 12), f("plant", x1 - 10, y1 - 10), ...(w > 80 && h > 100 ? [f("wardrobe", cx, y1 - 7, 180), f("armchair", x0 + 14, cy)] : [])];
    case "hall": return w > 70 && h > 70 ? [f("rug", cx, cy), f("plant", x0 + 10, y0 + 10), ...(w > 150 || h > 150 ? [f("lamp", x1 - 8, y1 - 8), f("armchair", x1 - 14, cy, 180)] : [])] : [];
    default: return [];
  }
}

/** Draws the described house: shared walls, garage doors and starting furniture, then the house rules add doors, windows and stairs. `previous` keeps the rooms that did not change exactly as the owner left them. */
export function programToFloors(program: Program, previous?: { program: Program; origin: { x: number; y: number }; floors: Layout[] }, north = 0): { floors: Layout[]; changes: string[] } {
  const all = program.floors.flatMap(f => f.rooms), W = Math.max(...all.map(r => r.x + r.w)), H = Math.max(...all.map(r => r.y + r.h));
  const snap = (v: number) => Math.round(v / 10) * 10;
  const origin = previous?.origin ?? { x: snap((CANVAS_W - W * GRID_SIZE) / 2), y: snap((CANVAS_H - H * GRID_SIZE) / 2) };
  // A house that grew may no longer fit where the old one stood.
  if (origin.x + W * GRID_SIZE > CANVAS_W - 10) origin.x = Math.max(10, snap(CANVAS_W - 10 - W * GRID_SIZE));
  if (origin.y + H * GRID_SIZE > CANVAS_H - 10) origin.y = Math.max(10, snap(CANVAS_H - 10 - H * GRID_SIZE));
  const moved = !!previous && (origin.x !== previous.origin.x || origin.y !== previous.origin.y);
  const floors = program.floors.map((floor, level) => {
    const px = (r: ProgramRoom) => ({ x0: origin.x + r.x * GRID_SIZE, y0: origin.y + r.y * GRID_SIZE, x1: origin.x + (r.x + r.w) * GRID_SIZE, y1: origin.y + (r.y + r.h) * GRID_SIZE });
    // Every room edge becomes wall; edges two rooms share are drawn once.
    const lines = new Map<string, [number, number][]>();
    const edge = (key: string, a: number, b: number) => lines.set(key, [...(lines.get(key) ?? []), [a, b]]);
    for (const r of floor.rooms) { const b = px(r); edge(`h${b.y0}`, b.x0, b.x1); edge(`h${b.y1}`, b.x0, b.x1); edge(`v${b.x0}`, b.y0, b.y1); edge(`v${b.x1}`, b.y0, b.y1); }
    const walls: Wall[] = [];
    for (const [key, spans] of lines) {
      const at = Number(key.slice(1)), merged: [number, number][] = [];
      for (const s of spans.sort((p, q) => p[0] - q[0])) { const last = merged.at(-1); if (last && s[0] <= last[1]) last[1] = Math.max(last[1], s[1]); else merged.push([s[0], s[1]]); }
      for (const [a, b] of merged) walls.push(key[0] === "h" ? { id: uid("wall"), x1: a, y1: at, x2: b, y2: at, thickness: WALL_THICKNESS, height: 56 } : { id: uid("wall"), x1: at, y1: a, x2: at, y2: b, thickness: WALL_THICKNESS, height: 56 });
    }
    const layout: Layout = { walls, doors: [], windows: [], furniture: [] };
    const old = moved ? undefined : previous?.floors[level], before = moved ? [] : previous?.program.floors[level]?.rooms ?? [];
    if (old) {
      for (const d of old.doors) { const p = openingPosition(layout, d.x, d.y, d.width); if (p && Math.hypot(p.x - d.x, p.y - d.y) < 2) layout.doors.push({ ...d, ...p }); }
      for (const w of old.windows) { const p = openingPosition(layout, w.x, w.y, w.width); if (p && Math.hypot(p.x - w.x, p.y - w.y) < 2) layout.windows.push({ ...w, ...p }); }
    }
    for (const r of floor.rooms) {
      const b = px(r), kept = before.some(q => same(q, r));
      if (kept && old) { layout.furniture.push(...old.furniture.filter(f => f.x > b.x0 && f.x < b.x1 && f.y > b.y0 && f.y < b.y1)); continue; }
      layout.furniture.push(...furnish(r, b.x0 + 7, b.y0 + 7, b.x1 - 7, b.y1 - 7));
      if (r.k !== "garage") continue;
      // The garage door goes in the widest side that faces outside.
      const touching = (x: number, y: number) => floor.rooms.some(q => q !== r && x > origin.x + q.x * GRID_SIZE && x < origin.x + (q.x + q.w) * GRID_SIZE && y > origin.y + q.y * GRID_SIZE && y < origin.y + (q.y + q.h) * GRID_SIZE);
      const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
      const sides = ([[cx, b.y1, r.w, 0, 12], [cx, b.y0, r.w, 0, -12], [b.x1, cy, r.h, 12, 0], [b.x0, cy, r.h, -12, 0]] as const).filter(([x, y, , dx, dy]) => !touching(x + dx, y + dy)).sort((p, q) => (r.w >= r.h ? 1 : -1) * (p[2] - q[2]));
      for (const [x, y, len] of sides) {
        const width = Math.min(GARAGE_WIDTH * 1.2, len * GRID_SIZE - 24), p = width >= 40 ? openingPosition(layout, x, y, width) : null;
        if (p) { layout.doors.push({ id: uid("door"), ...p, width, kind: "garage" }); break; }
      }
    }
    return layout;
  });
  return fixHouse(floors, { north, roof: program.roof });
}
