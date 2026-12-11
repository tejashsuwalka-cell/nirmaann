import type { Wall } from "./layout-types";
import { wallPoints, type Pt } from "./arcs";
import { WALL_THICKNESS } from "./geometry";

export type SketchKind = "line" | "arc" | "rect" | "circle" | "polygon" | "polyline";
export interface SketchResult { kind: SketchKind; closed: boolean; walls: Omit<Wall, "id">[]; /** The tidy outline the rough stroke settles into. */ outline: Pt[] }

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
const pathLength = (p: Pt[]) => p.reduce((sum, q, i) => sum + (i ? dist(q, p[i - 1] ?? q) : 0), 0);
const wall = (a: Pt, b: Pt, curve?: number): Omit<Wall, "id"> => ({ x1: a.x, y1: a.y, x2: b.x, y2: b.y, thickness: WALL_THICKNESS, height: 56, ...(curve ? { curve } : {}) });

function offLine(p: Pt, a: Pt, b: Pt) {
  const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy);
  return l === 0 ? dist(p, a) : ((p.x - a.x) * -dy + (p.y - a.y) * dx) / l; // signed
}

/** Keep only the real corners of a rough stroke. */
function simplify(p: Pt[], eps: number): Pt[] {
  const a = p[0], b = p[p.length - 1];
  if (!a || !b || p.length < 3) return p;
  let worst = 0, at = 0;
  for (let i = 1; i < p.length - 1; i++) { const q = p[i]; if (!q) continue; const d = dist(a, b) < 1 ? dist(q, a) : Math.abs(offLine(q, a, b)); if (d > worst) { worst = d; at = i; } }
  if (worst <= eps) return [a, b];
  return [...simplify(p.slice(0, at + 1), eps).slice(0, -1), ...simplify(p.slice(at), eps)];
}

function area(p: Pt[]) {
  let s = 0;
  for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; if (a && b) s += a.x * b.y - b.x * a.y; }
  return s / 2;
}

export function resample(p: Pt[], n: number): Pt[] {
  const total = pathLength(p), out: Pt[] = [];
  const first = p[0];
  if (!first) return out;
  if (total === 0) return Array.from({ length: n }, () => first);
  let i = 1, walked = 0;
  for (let k = 0; k < n; k++) {
    const target = (total * k) / (n - 1);
    while (i < p.length - 1 && walked + dist(p[i - 1] ?? first, p[i] ?? first) < target) { walked += dist(p[i - 1] ?? first, p[i] ?? first); i++; }
    const a = p[i - 1] ?? first, b = p[i] ?? a, seg = dist(a, b), t = seg === 0 ? 0 : Math.min(1, (target - walked) / seg);
    out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  }
  return out;
}

/**
 * Turn a freehand stroke into tidy walls: a straight line, a curve, a box, a circle or a many-sided shape.
 * `snap` places a corner on the grid (or an existing wall end). Returns null when the stroke is too small or too wild.
 */
export function recognise(stroke: Pt[], snap: (p: Pt) => Pt = p => p): SketchResult | null {
  const first = stroke[0], last = stroke[stroke.length - 1];
  if (!first || !last || stroke.length < 4) return null;
  const length = pathLength(stroke);
  if (length < 30) return null;
  const xs = stroke.map(p => p.x), ys = stroke.map(p => p.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const closed = length > 90 && dist(first, last) < Math.max(28, length * 0.15);

  if (closed) {
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
    const radii = stroke.map(p => dist(p, { x: cx, y: cy })), mean = radii.reduce((a, b) => a + b, 0) / radii.length;
    const spread = Math.sqrt(radii.reduce((a, r) => a + (r - mean) ** 2, 0) / radii.length) / mean;
    const fill = Math.abs(area(stroke)) / ((maxX - minX) * (maxY - minY) || 1);
    if (spread < 0.09 && fill < 0.88) {
      const c = snap({ x: cx, y: cy }), edge = snap({ x: c.x + mean, y: c.y }), r = Math.max(10, edge.x - c.x || mean);
      const q = [{ x: c.x + r, y: c.y }, { x: c.x, y: c.y + r }, { x: c.x - r, y: c.y }, { x: c.x, y: c.y - r }];
      const bulge = r * (1 - Math.SQRT1_2);
      const walls = q.map((a, i) => {
        const b = q[(i + 1) % 4] ?? a, nx = -(b.y - a.y), ny = b.x - a.x;
        const outward = nx * ((a.x + b.x) / 2 - c.x) + ny * ((a.y + b.y) / 2 - c.y) >= 0 ? 1 : -1;
        return wall(a, b, bulge * outward);
      });
      return { kind: "circle", closed: true, walls, outline: walls.flatMap((w, i) => wallPoints(w, 12).slice(i ? 1 : 0)) };
    }
    if (fill > 0.8) {
      const a = snap({ x: minX, y: minY }), b = snap({ x: maxX, y: maxY });
      if (b.x - a.x < 10 || b.y - a.y < 10) return null;
      const c = [a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }];
      return { kind: "rect", closed: true, walls: c.map((p, i) => wall(p, c[(i + 1) % 4] ?? p)), outline: [...c, a] };
    }
    let corners = simplify([...stroke, first], Math.max(10, length * 0.04)).slice(0, -1);
    // The pen's starting point is rarely a real corner; drop it when it sits on a straight side.
    const s = corners[0], next = corners[1], prev = corners[corners.length - 1];
    if (s && next && prev && corners.length > 3 && Math.abs(offLine(s, prev, next)) < Math.max(10, length * 0.04)) corners = corners.slice(1);
    corners = corners.map(snap).filter((p, i, all) => dist(p, all[(i + 1) % all.length] ?? p) > 5 || all.length === 1);
    if (corners.length < 3 || corners.length > 8) return null;
    const start = corners[0];
    return { kind: "polygon", closed: true, walls: corners.map((p, i) => wall(p, corners[(i + 1) % corners.length] ?? p)), outline: start ? [...corners, start] : corners };
  }

  const span = dist(first, last);
  let apex = 0;
  for (const p of stroke) { const d = offLine(p, first, last); if (Math.abs(d) > Math.abs(apex)) apex = d; }
  if (span > 20 && Math.abs(apex) / span < 0.07) {
    // Straighten to the nearest 45° when the hand was clearly aiming for it.
    let b = last;
    const angle = Math.atan2(last.y - first.y, last.x - first.x), step = Math.PI / 4, near = Math.round(angle / step) * step;
    if (Math.abs(angle - near) < 0.14) b = { x: first.x + Math.cos(near) * span, y: first.y + Math.sin(near) * span };
    const a = snap(first); b = snap(b);
    if (dist(a, b) < 5) return null;
    return { kind: "line", closed: false, walls: [wall(a, b)], outline: [a, b] };
  }
  if (span > 20) {
    const a = snap(first), b = snap(last), h = dist(a, b) / 2;
    if (h >= 5) {
      const curve = Math.max(-h, Math.min(h, apex)), w = wall(a, b, curve), pts = wallPoints(w, 24);
      // Accept the curve only when the stroke really follows one smooth arc.
      const error = stroke.reduce((sum, p) => sum + Math.min(...pts.map(q => dist(p, q))), 0) / stroke.length;
      if (error < Math.max(8, length * 0.05)) return { kind: "arc", closed: false, walls: [w], outline: pts };
    }
  }
  const corners = simplify(stroke, Math.max(10, length * 0.04)).map(snap).filter((p, i, all) => i === 0 || dist(p, all[i - 1] ?? p) > 5);
  if (corners.length < 2 || corners.length > 9) return null;
  return { kind: "polyline", closed: false, walls: corners.slice(1).map((p, i) => wall(corners[i] ?? p, p)), outline: corners };
}

/** Matching point lists for animating the rough stroke into the tidy outline. */
export function morphFrames(stroke: Pt[], result: SketchResult, n = 72): { from: Pt[]; to: Pt[] } {
  const from = resample(stroke, n);
  let to = resample(result.outline, n);
  if (result.closed) {
    to = to.slice(0, -1);
    if (Math.sign(area(from)) !== Math.sign(area(to))) to.reverse();
    const start = from[0];
    let at = 0;
    if (start) to.forEach((p, i) => { if (dist(p, start) < dist(to[at] ?? p, start)) at = i; });
    to = [...to.slice(at), ...to.slice(0, at)];
    const head = to[0];
    if (head) to.push(head);
  } else {
    const a = from[0], b = to[0], c = to[to.length - 1];
    if (a && b && c && dist(a, c) < dist(a, b)) to.reverse();
  }
  return { from, to };
}
