import type { FurnitureItem, FurnitureType, Layout, Wall } from "./layout-types";
import { DOOR_WIDTH, FURNITURE_LABEL, FURNITURE_SIZE, WINDOW_WIDTH, nearestWall, uid } from "./geometry";
import { openingPosition } from "./editing";
import { isCurved } from "./arcs";
import { detectRooms, type Room, type RoomPlan } from "./rooms";
import { bearingOf, directionName } from "./orientation";
import type { RoofType } from "./settings";

/** One thing about the house that breaks a real-life rule. A flaw makes the house look unfinished; advice is a nicety. */
export interface Issue { rule: string; floor: number; message: string; severity: "flaw" | "advice"; /** Whether auto-fix can repair it without a decision from the owner. */ fixable: boolean }
export interface RuleOptions { north?: number | undefined; roof?: RoofType | undefined }
export interface FixResult { floors: Layout[]; changes: string[]; remaining: Issue[] }

/** Furnishings that belong against a wall, back first. */
const BACKED: FurnitureType[] = ["bed", "wardrobe", "kitchen", "tv_unit", "toilet", "basin", "stairs"];
const MIN_AREA: [string, number][] = [["Bedroom", 7], ["Bathroom", 2]];
const NEEDS_WINDOW = ["Bedroom", "Living room", "Kitchen"];
const label = (f: FurnitureItem) => FURNITURE_LABEL[f.type].toLowerCase();
const kind = (room: Room) => room.name.replace(/ \d+$/, "");
const where = (floors: Layout[], i: number) => (floors.length > 1 ? ` (${i === 0 ? "ground floor" : `floor ${i}`})` : "");

/** Points covering an item's footprint, close enough together that no wall can slip between them. */
function footprint(f: FurnitureItem, inset = 0): { x: number; y: number }[] {
  const size = FURNITURE_SIZE[f.type], w = Math.max(1, size.w * f.scale - inset * 2), d = Math.max(1, size.d * f.scale - inset * 2);
  const a = (f.rotation * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a), nx = Math.max(1, Math.ceil(w / 6)), ny = Math.max(1, Math.ceil(d / 6)), out = [];
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) {
    const lx = -w / 2 + (w * i) / nx, ly = -d / 2 + (d * j) / ny;
    out.push({ x: f.x + lx * cos - ly * sin, y: f.y + lx * sin + ly * cos });
  }
  return out;
}
/** Whether a point lies on an item, with `grow` px of margin. */
function covers(f: FurnitureItem, x: number, y: number, grow = 0) {
  const { w, d } = FURNITURE_SIZE[f.type], a = (-f.rotation * Math.PI) / 180, dx = x - f.x, dy = y - f.y;
  return Math.abs(dx * Math.cos(a) - dy * Math.sin(a)) <= (w * f.scale) / 2 + grow && Math.abs(dx * Math.sin(a) + dy * Math.cos(a)) <= (d * f.scale) / 2 + grow;
}
const overlaps = (a: FurnitureItem, b: FurnitureItem) => footprint(a, 1).some(p => covers(b, p.x, p.y, -1)) || footprint(b, 1).some(p => covers(a, p.x, p.y, -1));
const onWall = (layout: Layout, x: number, y: number) => layout.walls.some(w => { const s = nearestWall(x, y, [w]); return !!s && s.dist < w.thickness / 2; });

type Fault = "wall" | "outside" | "overlap" | "door" | null;
/** What, if anything, is wrong with where an item stands. `others` are the things it must not sit on. */
function fault(layout: Layout, plan: RoomPlan, f: FurnitureItem, others: FurnitureItem[]): Fault {
  const pts = footprint(f);
  if (plan.rooms.length) {
    const rooms = pts.map(p => plan.at(p.x, p.y)), first = rooms[0] ?? null;
    if (f.type === "car" && rooms.every(r => !r)) { if (pts.some(p => onWall(layout, p.x, p.y))) return "wall"; }
    else if (rooms.some(r => r !== first)) return "wall";
    else if (!first) return pts.some(p => onWall(layout, p.x, p.y)) ? "wall" : "outside";
  } else if (pts.some(p => onWall(layout, p.x, p.y))) return "wall";
  if (f.type === "rug") return null;
  if (layout.doors.some(d => d.kind !== "garage" && pts.some(p => Math.hypot(p.x - d.x, p.y - d.y) < d.width * 0.55))) return "door";
  return others.some(o => o.id !== f.id && o.type !== "rug" && overlaps(f, o)) ? "overlap" : null;
}

/** The nearest place an item can properly stand, keeping to its own room; null when nothing fits. */
function spot(layout: Layout, plan: RoomPlan, f: FurnitureItem, others: FurnitureItem[]): FurnitureItem | null {
  if (!fault(layout, plan, f, others)) return f;
  let room = plan.at(f.x, f.y);
  if (!room && plan.rooms.length && f.type !== "car") room = [...plan.rooms].sort((a, b) => Math.hypot(a.x - f.x, a.y - f.y) - Math.hypot(b.x - f.x, b.y - f.y))[0] ?? null;
  const start = room && !plan.at(f.x, f.y) ? { x: room.x, y: room.y } : { x: f.x, y: f.y };
  for (let r = 0; r <= 220; r += 5) {
    const steps = r === 0 ? 1 : Math.ceil((2 * Math.PI * r) / 6);
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2, x = Math.round(start.x + Math.cos(a) * r), y = Math.round(start.y + Math.sin(a) * r);
      if (room && plan.at(x, y) !== room) continue;
      for (const rotation of [f.rotation, (f.rotation + 90) % 360]) {
        const next = { ...f, x, y, rotation };
        if (!fault(layout, plan, next, others)) return next;
      }
    }
  }
  return null;
}

/** Where a newly dropped or dragged furnishing may stand: itself when fine, the nearest valid place, or null when there is none. */
export function settleFurniture(layout: Layout, item: FurnitureItem): FurnitureItem | null {
  const rest = layout.furniture.filter(f => f.id !== item.id);
  return spot({ ...layout, furniture: rest }, detectRooms(layout), item, rest);
}

/** Gap between the back of an item and the nearest wall face, and the pose that would close it. */
function backing(layout: Layout, f: FurnitureItem) {
  const depth = FURNITURE_SIZE[f.type].d * f.scale, a = (f.rotation * Math.PI) / 180;
  const bx = f.x + Math.sin(a) * (depth / 2), by = f.y - Math.cos(a) * (depth / 2);
  const walls = layout.walls.filter(w => !isCurved(w)), back = nearestWall(bx, by, walls), s = nearestWall(f.x, f.y, walls);
  if (!back || !s) return null;
  const gap = back.dist - back.wall.thickness / 2;
  let nx = f.x - s.projX, ny = f.y - s.projY; const n = Math.hypot(nx, ny);
  if (n < 0.5) return { gap, pose: null };
  nx /= n; ny /= n;
  const reach = s.wall.thickness / 2 + depth / 2 + 1;
  return { gap, pose: { ...f, x: Math.round(s.projX + nx * reach), y: Math.round(s.projY + ny * reach), rotation: ((Math.round((Math.atan2(-nx, ny) * 180) / Math.PI / 15) * 15) % 360 + 360) % 360 } };
}

interface Run { wall: Wall; from: number; to: number; a: Room | null; b: Room | null; nx: number; ny: number }
/** The rooms on either side of a straight wall at a distance along it. */
function sides(plan: RoomPlan, w: Wall, along: number) {
  const len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1) || 1, ux = (w.x2 - w.x1) / len, uy = (w.y2 - w.y1) / len, off = w.thickness / 2 + 5;
  const x = w.x1 + ux * along, y = w.y1 + uy * along;
  return { a: plan.at(x - uy * off, y + ux * off), b: plan.at(x + uy * off, y - ux * off), nx: -uy, ny: ux };
}
/** Stretches of wall that keep the same two spaces on either side. */
function runs(layout: Layout, plan: RoomPlan): Run[] {
  const out: Run[] = [];
  for (const wall of layout.walls) {
    if (isCurved(wall)) continue;
    const len = Math.hypot(wall.x2 - wall.x1, wall.y2 - wall.y1);
    let current: Run | null = null;
    for (let t = 8; t <= len - 8; t += 4) {
      const s = sides(plan, wall, t);
      if (current && current.a === s.a && current.b === s.b) { current.to = t; continue; }
      current = { wall, from: t, to: t, ...s };
      out.push(current);
    }
  }
  return out.filter(r => r.a !== r.b);
}
/** Cut an opening in the best stretch of wall that `score` likes; returns its position or null. */
function place(layout: Layout, plan: RoomPlan, width: number, score: (r: Run) => number) {
  const ranked = runs(layout, plan).map(r => ({ r, s: score(r) })).filter(c => c.s > 0 && c.r.to - c.r.from >= width + 4).sort((p, q) => q.s - p.s || (q.r.to - q.r.from) - (p.r.to - p.r.from));
  for (const { r } of ranked) for (const k of [0.5, 0.3, 0.7, 0.2, 0.8, 0.12, 0.88]) {
    const t = r.from + (r.to - r.from) * k, len = Math.hypot(r.wall.x2 - r.wall.x1, r.wall.y2 - r.wall.y1);
    const at = openingPosition(layout, r.wall.x1 + ((r.wall.x2 - r.wall.x1) * t) / len, r.wall.y1 + ((r.wall.y2 - r.wall.y1) * t) / len, width, undefined, r.wall.id);
    if (at) return at;
  }
  return null;
}
/** Which spaces each opening joins. */
function joins(layout: Layout, plan: RoomPlan, o: { x: number; y: number; wallId?: string | undefined }) {
  const s = nearestWall(o.x, o.y, layout.walls.filter(w => !isCurved(w)), o.wallId);
  return s && s.dist < 30 ? sides(plan, s.wall, s.along) : null;
}
/** Rooms a person can reach from outside through doors. */
function reachable(layout: Layout, plan: RoomPlan, from: (Room | null)[] = [null]) {
  const links = layout.doors.map(d => joins(layout, plan, d)).filter(j => !!j), seen = new Set<Room | null>(from);
  for (let grew = true; grew;) { grew = false; for (const l of links) if (seen.has(l.a) !== seen.has(l.b)) { seen.add(l.a); seen.add(l.b); grew = true; } }
  return seen;
}
const hasEntrance = (layout: Layout, plan: RoomPlan) => layout.doors.some(d => { if (d.kind === "garage") return false; const j = joins(layout, plan, d); return !!j && (!j.a) !== (!j.b); });
/** The door people come in by: its place on the wall and the direction that points out of the house. */
export function mainEntrance(layout: Layout): { x: number; y: number; nx: number; ny: number; width: number } | null {
  const plan = detectRooms(layout);
  for (const d of layout.doors) {
    if (d.kind === "garage") continue;
    const j = joins(layout, plan, d);
    if (j && (!j.a) !== (!j.b)) { const out = j.a ? -1 : 1; return { x: d.x, y: d.y, nx: j.nx * out, ny: j.ny * out, width: d.width }; }
  }
  return null;
}
const stairs = (layout: Layout | undefined) => layout?.furniture.filter(f => f.type === "stairs") ?? [];
/** Where people arrive on a floor: from outside on the ground, by the stairs (or failing that the largest room) upstairs. */
function arrivals(below: Layout | undefined, floor: number, plan: RoomPlan): (Room | null)[] {
  if (floor === 0) return [null];
  const landings = stairs(below).map(f => plan.at(f.x, f.y)).filter(r => !!r);
  return landings.length ? landings : [plan.rooms[0] ?? null];
}
/** Storeys that must have a flight leading up from them. */
const needsStairs = (floors: Layout[], i: number, roof?: RoofType) => i < floors.length - 1 || (roof === "terrace" && (floors[i]?.walls.length ?? 0) > 0);

/** Every way the house breaks the rules, floor by floor. */
export function checkHouse(floors: Layout[], opts: RuleOptions = {}): Issue[] {
  const issues: Issue[] = [];
  floors.forEach((layout, floor) => {
    const plan = detectRooms(layout), at = where(floors, floor);
    const add = (rule: string, message: string, severity: Issue["severity"] = "flaw", fixable = true) => issues.push({ rule, floor, message: message + at, severity, fixable });
    const seenWalls = new Set<string>();
    for (const w of layout.walls) {
      const key = [[Math.round(w.x1), Math.round(w.y1)].join(), [Math.round(w.x2), Math.round(w.y2)].join()].sort().join("|");
      if (Math.hypot(w.x2 - w.x1, w.y2 - w.y1) < 5 || seenWalls.has(key)) add("stray-wall", "A leftover or duplicate wall should be removed");
      seenWalls.add(key);
    }
    if (looseEnds(layout).some(e => e.target)) add("open-boundary", "A wall stops just short of the wall next to it, leaving a gap");
    for (const o of [...layout.doors, ...layout.windows]) if (layout.walls.length && !openingPosition(layout, o.x, o.y, o.width, o.id, o.wallId)) add("opening-fit", `A ${"swing" in o || "kind" in o ? "door" : "window"} does not fit its wall or overlaps another opening`);
    if (plan.rooms.length) {
      if (floor === 0 && !hasEntrance(layout, plan)) add("entrance", "The house has no main entrance door");
      const open = reachable(layout, plan, arrivals(floors[floor - 1], floor, plan));
      for (const room of plan.rooms) if (!open.has(room)) add("room-door", `${room.name} has no door you can reach it through`);
      const lit = new Set(layout.windows.flatMap(w => { const j = joins(layout, plan, w); return j ? [j.a, j.b] : []; }));
      for (const room of plan.rooms) {
        if (NEEDS_WINDOW.includes(kind(room)) && !lit.has(room) && runs(layout, plan).some(r => (r.a === room && !r.b) || (r.b === room && !r.a))) add("room-window", `${room.name} has no window`);
        const min = MIN_AREA.find(([n]) => n === kind(room));
        if (min && room.area < min[1]) add("room-size", `${room.name} is smaller than ${min[1]} m²`, "advice", false);
      }
      const garages = new Set(layout.doors.filter(d => d.kind === "garage").flatMap(d => { const j = joins(layout, plan, d); return j ? [j.a, j.b] : []; }));
      for (const f of layout.furniture) { const room = plan.at(f.x, f.y); if (f.type === "car" && room && !garages.has(room)) add("car", `A car stands in ${room.name}, which has no garage door`, "flaw", false); }
    }
    const blockers = [...layout.furniture, ...stairs(floors[floor - 1])];
    for (const f of layout.furniture) {
      const why = fault(layout, plan, f, blockers);
      if (why) add(`furniture-${why}`, why === "wall" ? `The ${label(f)} sits on a wall` : why === "outside" ? `The ${label(f)} is outside the house` : why === "door" ? `The ${label(f)} blocks a door` : `The ${label(f)} overlaps something else`);
      else if (BACKED.includes(f.type)) { const b = backing(layout, f); if (b && b.gap > 10) add("backing", `The ${label(f)} should stand with its back against a wall`, "advice"); }
    }
    if (needsStairs(floors, floor, opts.roof) && !stairs(layout).length && layout.walls.length) add("stairs", floor < floors.length - 1 ? "There are no stairs to the floor above" : "There are no stairs up to the terrace");
    const below = floors[floor - 1];
    if (below?.walls.length) {
      const xs = below.walls.flatMap(w => [w.x1, w.x2]), ys = below.walls.flatMap(w => [w.y1, w.y2]), out = (x: number, y: number) => x < Math.min(...xs) - 12 || x > Math.max(...xs) + 12 || y < Math.min(...ys) - 12 || y > Math.max(...ys) + 12;
      if (layout.walls.some(w => out(w.x1, w.y1) || out(w.x2, w.y2))) add("overhang", "Some walls stand beyond the floor below, with nothing to carry them", "flaw", false);
    }
  });
  return issues;
}

/** Wall ends that touch nothing, with the nearby point they were probably meant to reach. */
function looseEnds(layout: Layout) {
  const out: { wall: Wall; end: 1 | 2; target: { x: number; y: number } | null }[] = [];
  for (const wall of layout.walls) {
    if (isCurved(wall)) continue;
    for (const end of [1, 2] as const) {
      const x = end === 1 ? wall.x1 : wall.x2, y = end === 1 ? wall.y1 : wall.y2;
      let joined = false, target: { x: number; y: number } | null = null, best = 24;
      for (const o of layout.walls) {
        if (o === wall) continue;
        const s = nearestWall(x, y, [o]);
        if (!s) continue;
        if (s.dist <= Math.max(1, o.thickness / 2 - 1)) { joined = true; break; }
        for (const p of [{ x: o.x1, y: o.y1 }, { x: o.x2, y: o.y2 }, { x: s.projX, y: s.projY }]) { const d = Math.hypot(p.x - x, p.y - y); if (d < best) { best = d; target = p; } }
      }
      if (!joined) out.push({ wall, end, target });
    }
  }
  return out;
}

/** Repair everything that can be repaired without a decision from the owner, and say what was done. */
export function fixHouse(input: Layout[], opts: RuleOptions = {}): FixResult {
  const changes: string[] = [];
  const floors: Layout[] = [];
  const structure = (source: Layout, floor: number): Layout => {
    let layout: Layout = { walls: [...source.walls], doors: [...source.doors], windows: [...source.windows], furniture: [...source.furniture] };
    const at = where(input, floor), say = (text: string) => changes.push(text + at);
    // Walls: drop leftovers, then close small gaps.
    const seen = new Set<string>(), kept = layout.walls.filter(w => {
      const key = [[Math.round(w.x1), Math.round(w.y1)].join(), [Math.round(w.x2), Math.round(w.y2)].join()].sort().join("|");
      if (Math.hypot(w.x2 - w.x1, w.y2 - w.y1) < 5 || seen.has(key)) return false;
      seen.add(key); return true;
    });
    if (kept.length < layout.walls.length) { const ids = new Set(kept.map(w => w.id)); say(`Removed ${layout.walls.length - kept.length} leftover wall${layout.walls.length - kept.length > 1 ? "s" : ""}`); layout = { ...layout, walls: kept, doors: layout.doors.filter(d => !d.wallId || ids.has(d.wallId)), windows: layout.windows.filter(w => !w.wallId || ids.has(w.wallId)) }; }
    let closed = 0;
    for (let pass = 0; pass < 4; pass++) {
      const end = looseEnds(layout).find(e => e.target);
      if (!end?.target) break;
      const t = end.target;
      layout = { ...layout, walls: layout.walls.map(w => w !== end.wall ? w : end.end === 1 ? { ...w, x1: t.x, y1: t.y } : { ...w, x2: t.x, y2: t.y }) };
      closed++;
    }
    if (closed) say(`Closed ${closed} gap${closed > 1 ? "s" : ""} between walls`);
    // Openings: keep each on its wall, narrowing or dropping the ones that cannot fit.
    const fitted: Layout = { ...layout, doors: [], windows: [] };
    const refit = <T extends { id: string; x: number; y: number; width: number; wallId?: string | undefined }>(o: T, name: string): T | null => {
      for (const width of [o.width, o.width * 0.75, Math.max(16, o.width * 0.5)]) {
        const p = openingPosition(fitted, o.x, o.y, width, o.id, o.wallId) ?? openingPosition(fitted, o.x, o.y, width, o.id);
        if (!p) continue;
        if (width !== o.width || Math.hypot(p.x - o.x, p.y - o.y) > 1) say(`Adjusted a ${name} to fit its wall`);
        return { ...o, ...p, width };
      }
      say(`Removed a ${name} that had no wall to sit in`);
      return null;
    };
    if (layout.walls.length) {
      for (const d of layout.doors) { const r = refit(d, "door"); if (r) fitted.doors.push(r); }
      for (const w of layout.windows) { const r = refit(w, "window"); if (r) fitted.windows.push(r); }
      layout = fitted;
    }
    // Doors and windows the rooms need.
    let plan = detectRooms(layout);
    const door = (score: (r: Run) => number, text: (r: Room | null) => string) => {
      const p = place(layout, plan, DOOR_WIDTH, score);
      if (!p) return false;
      layout = { ...layout, doors: [...layout.doors, { id: uid("door"), ...p, width: DOOR_WIDTH, swing: "left" }] };
      const j = joins(layout, plan, p); say(text(j?.a ?? j?.b ?? null));
      return true;
    };
    if (plan.rooms.length) {
      const big = plan.rooms[0];
      if (floor === 0 && !hasEntrance(layout, plan)) door(r => {
        if ((!r.a) === (!r.b)) return 0;
        const room = r.a ?? r.b, out = r.a ? -1 : 1, facing = directionName(bearingOf(r.nx * out, r.ny * out, opts.north ?? 0));
        return 1 + (["North", "East", "North-East"].includes(facing) ? 2 : 0) + (room && ["Living room", "Room", "Lounge", "Dining"].includes(kind(room)) ? 2 : 0) + (room === big ? 1 : 0) - (room && ["Bathroom", "Garage", "Bedroom"].includes(kind(room)) ? 3 : 0);
      }, () => "Added a main entrance door");
      for (let guard = 0; guard < plan.rooms.length; guard++) {
        const open = reachable(layout, plan, arrivals(floors[floor - 1], floor, plan)), shut = plan.rooms.filter(r => !open.has(r));
        if (!shut.length) break;
        const inner = (r: Run) => (shut.includes(r.a as Room) && r.b && open.has(r.b)) || (shut.includes(r.b as Room) && r.a && open.has(r.a));
        const named = (r: Room | null) => `Added a door to ${shut.find(s => s === r)?.name ?? shut[0]?.name ?? "a room"}`;
        if (door(r => (inner(r) ? 2 : 0), named)) continue;
        // Nothing reachable next door: join two shut rooms, or on the ground open one to outside.
        if (!door(r => ((shut.includes(r.a as Room) || shut.includes(r.b as Room)) && (floor > 0 ? !!r.a && !!r.b : !r.a || !r.b) ? 1 : 0), named)) break;
      }
      const lit = new Set(layout.windows.flatMap(w => { const j = joins(layout, plan, w); return j ? [j.a, j.b] : []; }));
      for (const room of plan.rooms) {
        if (!NEEDS_WINDOW.includes(kind(room)) || lit.has(room)) continue;
        const p = place(layout, plan, WINDOW_WIDTH, r => ((r.a === room && !r.b) || (r.b === room && !r.a) ? 1 : 0)) ?? place(layout, plan, WINDOW_WIDTH * 0.6, r => ((r.a === room && !r.b) || (r.b === room && !r.a) ? 1 : 0));
        if (p) { const fits = openingPosition(layout, p.x, p.y, WINDOW_WIDTH, undefined, p.wallId); layout = { ...layout, windows: [...layout.windows, { id: uid("window"), ...p, width: fits ? WINDOW_WIDTH : WINDOW_WIDTH * 0.6, height: 26, sillHeight: 18 }] }; say(`Added a window to ${room.name}`); }
      }
    }
    return layout;
  };
  // Lowest floor first, so each floor knows the flight coming up from below before its doors and furniture are settled.
  input.forEach((source, floor) => {
    let layout = structure(source, floor);
    const plan = detectRooms(layout), at = where(input, floor), say = (text: string) => changes.push(text + at);
    const placed: FurnitureItem[] = [...stairs(floors[floor - 1])], result: FurnitureItem[] = [];
    const area = (f: FurnitureItem) => FURNITURE_SIZE[f.type].w * FURNITURE_SIZE[f.type].d * f.scale * f.scale;
    const order = [...layout.furniture].sort((a, b) => Number(b.type === "stairs") - Number(a.type === "stairs") || area(b) - area(a));
    for (const item of order) {
      let f = item;
      const why = fault(layout, plan, f, placed);
      if (why) {
        const next = spot(layout, plan, f, placed);
        if (!next) { say(`Removed a ${label(f)} that had no room to stand in`); continue; }
        const room = plan.at(next.x, next.y);
        say(why === "outside" || why === "wall" ? `Moved the ${label(f)} inside ${room ? room.name.toLowerCase() : "the house"}` : why === "door" ? `Moved the ${label(f)} clear of a door` : `Moved the ${label(f)} so it no longer overlaps`);
        f = next;
      }
      if (BACKED.includes(f.type)) {
        const b = backing(layout, f);
        if (b && b.gap > 10 && b.pose && plan.at(b.pose.x, b.pose.y) === plan.at(f.x, f.y) && !fault(layout, plan, b.pose, placed)) { f = b.pose; say(`Stood the ${label(f)} against the wall`); }
      }
      result.push(f); if (f.type !== "rug") placed.push(f);
    }
    layout = { ...layout, furniture: layout.furniture.flatMap(f => { const r = result.find(x => x.id === f.id); return r ? [r] : []; }) };
    if (needsStairs(input, floor, opts.roof) && !stairs(layout).length && plan.rooms.length) {
      const above = input[floor + 1], upper = above ? detectRooms(above) : null;
      let best: FurnitureItem | null = null, bestScore = Infinity;
      for (const room of plan.rooms) {
        if (["Bathroom", "Garage", "Kitchen"].includes(kind(room)) && plan.rooms.length > 1) continue;
        for (let dx = -200; dx <= 200; dx += 10) for (let dy = -200; dy <= 200; dy += 10) for (const rotation of [0, 90, 180, 270]) {
          const f: FurnitureItem = { id: "stairs_try", type: "stairs", x: room.x + dx, y: room.y + dy, rotation, scale: 1 };
          if (plan.at(f.x, f.y) !== room || fault(layout, plan, f, placed)) continue;
          if (upper?.rooms.length && footprint(f).some(p => !upper.at(p.x, p.y))) continue;
          const b = backing(layout, f), side = nearestWall(f.x, f.y, layout.walls);
          const score = (b ? Math.max(0, b.gap) : 50) + (side ? Math.max(0, side.dist - side.wall.thickness / 2 - 10) : 50) + (["Bedroom"].includes(kind(room)) ? 60 : 0) + Math.hypot(dx, dy) * 0.02;
          if (score < bestScore) { bestScore = score; best = f; }
        }
      }
      if (best) { layout = { ...layout, furniture: [...layout.furniture, { ...best, id: uid("stairs") }] }; say(floor < input.length - 1 ? "Added stairs to the floor above" : "Added stairs up to the terrace"); }
    }
    floors[floor] = layout;
  });
  return { floors, changes, remaining: checkHouse(floors, opts) };
}
