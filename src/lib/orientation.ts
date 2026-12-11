import type { Layout } from "./layout-types";
import { nearestWall } from "./geometry";

const NAMES = ["North", "North-East", "East", "South-East", "South", "South-West", "West", "North-West"] as const;
export type Direction = (typeof NAMES)[number];
export const directionName = (bearing: number): Direction => NAMES[Math.round((((bearing % 360) + 360) % 360) / 45) % 8] ?? "North";

/** Compass bearing of a direction drawn on the plan. `north` = degrees the plan's north is turned clockwise from the top of the sheet. */
export const bearingOf = (dx: number, dy: number, north: number) => (((Math.atan2(dx, -dy) * 180) / Math.PI - north) % 360 + 360) % 360;

/** Which way the first door faces: outward from the plan through its wall. */
export function entranceFacing(layout: Pick<Layout, "walls" | "doors">, north: number): Direction | null {
  const door = layout.doors[0];
  if (!door || !layout.walls.length) return null;
  const xs = layout.walls.flatMap(w => [w.x1, w.x2]), ys = layout.walls.flatMap(w => [w.y1, w.y2]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const s = nearestWall(door.x, door.y, layout.walls, door.wallId);
  let dx = door.x - cx, dy = door.y - cy;
  if (s) {
    const nx = -Math.sin(s.angle), ny = Math.cos(s.angle), out = nx * dx + ny * dy >= 0 ? 1 : -1;
    dx = nx * out; dy = ny * out;
  }
  return directionName(bearingOf(dx, dy, north));
}
