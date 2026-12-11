import type { Wall } from "./layout-types";

export interface Pt { x: number; y: number }
type Seg = Pick<Wall, "x1" | "y1" | "x2" | "y2" | "curve">;

const chord = (w: Seg) => Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
export const isCurved = (w: Seg) => Math.abs(w.curve ?? 0) >= 0.5 && chord(w) > 0;
/** A wall can bulge at most into a half circle. */
export const clampCurve = (w: Seg, curve: number) => { const h = chord(w) / 2; return Math.max(-h, Math.min(h, curve)); };

function arc(w: Seg) {
  const L = chord(w), h = L / 2, c = clampCurve(w, w.curve ?? 0), s = Math.abs(c), sign = c < 0 ? -1 : 1;
  const R = (h * h + s * s) / (2 * s), phi = Math.asin(Math.min(1, h / R));
  const nx = (-(w.y2 - w.y1) / L) * sign, ny = ((w.x2 - w.x1) / L) * sign;
  const mx = (w.x1 + w.x2) / 2, my = (w.y1 + w.y2) / 2;
  return { R, phi, nx, ny, cx: mx + nx * (s - R), cy: my + ny * (s - R) };
}

/** Points along the wall centre line: two for a straight wall, a smooth run for a curved one. */
export function wallPoints(w: Seg, segments = 24): Pt[] {
  if (!isCurved(w)) return [{ x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 }];
  const { R, phi, nx, ny, cx, cy } = arc(w);
  const base = Math.atan2(ny, nx), pts: Pt[] = [];
  for (let i = 0; i <= segments; i++) { const a = base - phi + (2 * phi * i) / segments; pts.push({ x: cx + R * Math.cos(a), y: cy + R * Math.sin(a) }); }
  const first = pts[0];
  if (first && Math.hypot(first.x - w.x1, first.y - w.y1) > Math.hypot(first.x - w.x2, first.y - w.y2)) pts.reverse();
  pts[0] = { x: w.x1, y: w.y1 }; pts[pts.length - 1] = { x: w.x2, y: w.y2 };
  return pts;
}

export function wallLength(w: Seg) {
  if (!isCurved(w)) return chord(w);
  const { R, phi } = arc(w);
  return 2 * R * phi;
}

/** Where to hang the wall's label: the middle of the line or the top of the curve. */
export function wallMid(w: Seg): Pt {
  const mx = (w.x1 + w.x2) / 2, my = (w.y1 + w.y2) / 2;
  if (!isCurved(w)) return { x: mx, y: my };
  const L = chord(w), c = clampCurve(w, w.curve ?? 0);
  return { x: mx + (-(w.y2 - w.y1) / L) * c, y: my + ((w.x2 - w.x1) / L) * c };
}

export function distanceToWall(px: number, py: number, w: Seg) {
  const pts = wallPoints(w, 16);
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    if (!a || !b) continue;
    const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
    const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / l2));
    best = Math.min(best, Math.hypot(px - (a.x + t * dx), py - (a.y + t * dy)));
  }
  return best;
}
