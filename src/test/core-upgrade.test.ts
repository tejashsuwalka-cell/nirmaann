import { describe, expect, it } from "vitest";
import { formatLength, formatMetres, formatArea, parseLength } from "@/lib/units";
import { wallLength, wallPoints, distanceToWall } from "@/lib/arcs";
import { recognise, morphFrames } from "@/lib/sketch";
import { solarPosition } from "@/lib/sun";
import { directionName, entranceFacing } from "@/lib/orientation";
import { normalizeSettings } from "@/lib/settings";
import { presetLayout } from "@/lib/geometry";
import { openingPosition } from "@/lib/editing";
import { runAudit } from "@/lib/audit";
import { blueprintSvg } from "@/lib/blueprint-export";

const circle = (cx: number, cy: number, r: number, wobble = 0) => Array.from({ length: 60 }, (_, i) => { const a = (i / 58) * Math.PI * 2, k = r + Math.sin(i * 1.7) * wobble; return { x: cx + Math.cos(a) * k, y: cy + Math.sin(a) * k }; });
const along = (pts: [number, number][], per = 12) => pts.slice(1).flatMap(([x, y], i) => { const [px, py] = pts[i]!; return Array.from({ length: per }, (_, k) => ({ x: px + ((x - px) * k) / per + Math.sin(k) * 2, y: py + ((y - py) * k) / per + Math.cos(k) * 2 })); });

describe("feet and inches", () => {
  it("shows 12 ft as 12'-0\" and keeps metres at two decimals", () => { expect(formatMetres(3.6576, "ft")).toBe(`12'-0"`); expect(formatMetres(3.6576, "m")).toBe("3.66 m"); });
  it("carries 11.6 inches up to the next foot", () => { expect(formatMetres(0.3048 * 9 + 0.0254 * 11.6, "ft")).toBe(`10'-0"`); });
  it("converts a 4 m wall on the grid", () => { expect(formatLength(80, "ft")).toBe(`13'-1"`); expect(formatLength(80, "m", 1)).toBe("4.0 m"); });
  it("reads the ways people type feet and inches", () => {
    for (const t of [`12'6"`, "12' 6", "12-6", "12 6", "12ft 6in", "12.5"]) expect(parseLength(t, "ft")).toBeCloseTo(3.81, 5);
    expect(parseLength(`9"`, "ft")).toBeCloseTo(0.2286, 5);
    expect(parseLength("3.6 m", "m")).toBe(3.6);
    expect(parseLength("abc", "ft")).toBeNull();
  });
  it("shows area in square feet", () => { expect(formatArea(100, "ft")).toBe("1076 sq ft"); expect(formatArea(100, "m")).toBe("100.0 m²"); });
});

describe("curved walls", () => {
  const half = { x1: 0, y1: 0, x2: 100, y2: 0, curve: 50 };
  it("measures a half circle along the curve, not the straight line", () => { expect(wallLength(half)).toBeCloseTo(Math.PI * 50, 3); expect(wallLength({ ...half, curve: 0 })).toBe(100); });
  it("starts and ends exactly on the wall ends and bulges to the given side", () => {
    const p = wallPoints(half, 8);
    expect(p[0]).toEqual({ x: 0, y: 0 }); expect(p[8]).toEqual({ x: 100, y: 0 });
    expect(p[4]!.x).toBeCloseTo(50, 5); expect(p[4]!.y).toBeCloseTo(50, 5);
  });
  it("selects a curved wall on its curve, not on its straight line", () => { expect(distanceToWall(50, 50, half)).toBeLessThan(1); expect(distanceToWall(50, 0, half)).toBeGreaterThan(40); });
  it("does not place doors or windows on a curved wall", () => {
    const l = presetLayout(); l.doors = []; l.windows = []; l.walls = l.walls.map(w => w.id === "wall_preset_1" ? { ...w, curve: 40 } : w);
    expect(openingPosition(l, 360, 140, 40)).toBeNull();
  });
});

describe("freehand shape recognition", () => {
  it("turns a wobbly stroke into one straight wall", () => { const r = recognise(along([[100, 100], [300, 108]])); expect(r?.kind).toBe("line"); expect(r?.walls).toHaveLength(1); expect(r?.walls[0]?.y2).toBeCloseTo(r?.walls[0]?.y1 ?? 0, 5); });
  it("turns a rough box into four walls", () => { const r = recognise(along([[100, 100], [300, 104], [296, 240], [104, 236], [102, 104]])); expect(r?.kind).toBe("rect"); expect(r?.walls).toHaveLength(4); });
  it("turns a rough circle into a round wall", () => { const r = recognise(circle(300, 250, 80, 4)); expect(r?.kind).toBe("circle"); expect(r?.walls.every(w => Math.abs(w.curve ?? 0) > 1)).toBe(true); });
  it("turns a bowed stroke into one curved wall", () => { const pts = Array.from({ length: 30 }, (_, i) => { const a = Math.PI * (i / 29); return { x: 200 - Math.cos(a) * 100, y: 300 - Math.sin(a) * 60 }; }); const r = recognise(pts); expect(r?.kind).toBe("arc"); expect(Math.abs(r?.walls[0]?.curve ?? 0)).toBeGreaterThan(40); });
  it("turns a rough triangle into three walls", () => { const r = recognise(along([[200, 100], [320, 300], [80, 300], [198, 104]])); expect(r?.kind).toBe("polygon"); expect(r?.walls).toHaveLength(3); });
  it("places corners with the given snapping", () => { const r = recognise(along([[103, 97], [297, 104], [296, 243], [104, 236], [102, 99]]), p => ({ x: Math.round(p.x / 20) * 20, y: Math.round(p.y / 20) * 20 })); expect(r?.walls[0]).toMatchObject({ x1: 100, y1: 100, x2: 300, y2: 100 }); });
  it("ignores a tiny scribble", () => { expect(recognise([{ x: 1, y: 1 }, { x: 3, y: 2 }, { x: 4, y: 4 }, { x: 5, y: 5 }])).toBeNull(); });
  it("gives the animation matching start and end points", () => { const s = circle(300, 250, 80, 4), r = recognise(s)!; const { from, to } = morphFrames(s, r, 40); expect(from).toHaveLength(40); expect(to).toHaveLength(40); expect(Math.hypot(from[0]!.x - to[0]!.x, from[0]!.y - to[0]!.y)).toBeLessThan(20); });
});

describe("sunlight", () => {
  it("puts the equinox noon sun due south at 90° minus latitude", () => { const s = solarPosition(25, 80, 12); expect(s.azimuth).toBeCloseTo(180, 0); expect(s.elevation).toBeCloseTo(65, 0); });
  it("rises in the east and sets in the west", () => { expect(solarPosition(25, 80, 7).azimuth).toBeLessThan(120); expect(solarPosition(25, 80, 17).azimuth).toBeGreaterThan(240); });
  it("is below the horizon at midnight", () => { expect(solarPosition(25, 172, 0).elevation).toBeLessThan(0); });
});

describe("plot direction", () => {
  it("names the eight directions", () => { expect(directionName(0)).toBe("North"); expect(directionName(44)).toBe("North-East"); expect(directionName(359)).toBe("North"); expect(directionName(225)).toBe("South-West"); });
  it("reads the sample room's door as south-facing, and north-facing once the plot is turned half way", () => { expect(entranceFacing(presetLayout(), 0)).toBe("South"); expect(entranceFacing(presetLayout(), 180)).toBe("North"); });
  it("tells the audit which way the entrance faces without changing the score", () => {
    const south = runAudit(presetLayout(), 0), north = runAudit(presetLayout(), 180);
    expect(south.score).toBe(north.score);
    expect(south.suggestions.join(" ")).toContain("faces South"); expect(north.suggestions.join(" ")).toContain("faces North");
  });
  it("falls back to safe project settings", () => { expect(normalizeSettings(null)).toEqual({ units: "m", north: 0, city: "Kota", latitude: 25.2, outside: { roof: "flat", scenery: "studio", garden: "none", trees: "none", road: false, front: "plain" } }); expect(normalizeSettings({ units: "ft", north: 370 }).north).toBe(10); });
});

describe("blueprint sheet", () => {
  const one = { walls: [{ id: "a", x1: 0, y1: 0, x2: 80, y2: 0, thickness: 14 }], doors: [], windows: [], furniture: [] };
  const paper = { paper: "#fff", ink: "#000", faint: "#eee" };
  it("prints lengths in feet and inches when asked", () => { expect(blueprintSvg(one, { title: "T", floor: "Ground floor", date: "x", units: "ft" }, paper).svg).toContain(`13'-1&quot;`); });
  it("turns the north arrow with the plot and prints the business name", () => { const { svg } = blueprintSvg(one, { title: "T", floor: "Ground floor", date: "x", north: 30, brand: { name: "Sharma Construction" } }, paper); expect(svg).toContain("rotate(30"); expect(svg).toContain("Sharma Construction"); });
});
