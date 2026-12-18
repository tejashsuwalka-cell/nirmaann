import { describe, expect, it } from "vitest";
import { planToLayout } from "@/lib/floors";
import { blueprintSvg } from "@/lib/blueprint-export";
import { storeyElevations } from "@/lib/storey-geometry";
import { emptyLayout } from "@/lib/layout-types";

describe("scanned plan conversion", () => {
  it("keeps 1 grid = 1 m for a 10 m wall", () => {
    const l = planToLayout({ walls: [{ x1: 0, y1: 0, x2: 10, y2: 0, thickness: 0.2 }], doors: [], windows: [] });
    expect(Math.hypot(l.walls[0]!.x2 - l.walls[0]!.x1, l.walls[0]!.y2 - l.walls[0]!.y1)).toBe(200);
  });
  it("drops doors far from any wall", () => {
    const l = planToLayout({ walls: [{ x1: 0, y1: 0, x2: 10, y2: 0, thickness: 0.2 }], doors: [{ x: 5, y: 8, width: 0.9 }], windows: [] });
    expect(l.doors).toHaveLength(0);
  });
  it("drops overlapping imported openings instead of accepting an invalid plan", () => {
    const l = planToLayout({ walls: [{ x1: 0, y1: 0, x2: 10, y2: 0, thickness: 0.2 }], doors: [{ x: 5, y: 0, width: 1 }], windows: [{ x: 5, y: 0, width: 1 }] });
    expect(l.doors).toHaveLength(1); expect(l.windows).toHaveLength(0);
  });
  it("moves an imported opening clear of the wall end", () => {
    const l = planToLayout({ walls: [{ x1: 0, y1: 0, x2: 10, y2: 0, thickness: 0.2 }], doors: [{ x: 0, y: 0, width: 1 }], windows: [] });
    expect(l.doors[0]!.x - l.walls[0]!.x1).toBe(14);
  });
  it("draws a garage opening as a garage door and keeps the parked car", () => {
    const l = planToLayout({
      walls: [{ x1: 0, y1: 0, x2: 6, y2: 0, thickness: 0.2 }, { x1: 6, y1: 0, x2: 6, y2: 6, thickness: 0.2 }, { x1: 6, y1: 6, x2: 0, y2: 6, thickness: 0.2 }, { x1: 0, y1: 6, x2: 0, y2: 0, thickness: 0.2 }],
      doors: [{ x: 3, y: 6, width: 2.6, kind: "garage" }, { x: 0, y: 3, width: 0.9, kind: "door" }], windows: [],
      furniture: [{ type: "car", x: 3, y: 3, rotation: 92 }, { type: "piano", x: 1, y: 1, rotation: 0 }, { type: "sofa", x: 80, y: 3, rotation: 0 }],
    });
    expect(l.doors.map(d => d.kind)).toEqual(["garage", undefined]);
    expect(l.doors[0]!.width).toBe(52);
    expect(l.furniture).toHaveLength(1);
    expect(l.furniture[0]).toMatchObject({ type: "car", rotation: 90, scale: 1 });
  });
  it("narrows a garage door that is wider than its wall", () => {
    const l = planToLayout({ walls: [{ x1: 0, y1: 0, x2: 3, y2: 0, thickness: 0.2 }], doors: [{ x: 1.5, y: 0, width: 5, kind: "garage" }], windows: [] });
    expect(l.doors[0]).toMatchObject({ kind: "garage", width: 50 });
  });
});
describe("storey geometry", () => {
  it("clears different wall heights on adjacent floors", () => {
    const floor = (height: number) => ({ ...emptyLayout(), walls: [{ id: "w", x1: 0, y1: 0, x2: 100, y2: 0, thickness: 14, height }] });
    expect(storeyElevations([floor(100), floor(46), floor(56)])).toEqual([0, 101, 148]);
  });
  it("uses the standard height for an empty floor", () => {
    expect(storeyElevations([emptyLayout(), emptyLayout()])).toEqual([0, 57]);
  });
});
describe("blueprint export", () => {
  it("labels a 4 m wall as 4.00 m", () => {
    const { svg } = blueprintSvg({ walls: [{ id: "a", x1: 0, y1: 0, x2: 80, y2: 0, thickness: 14 }], doors: [], windows: [], furniture: [] }, { title: "T", floor: "Ground floor", date: "x" }, { paper: "#fff", ink: "#000", faint: "#eee" });
    expect(svg).toContain("4.00 m");
  });
  it("rotates vertical dimensions away from the wall so the full length stays legible", () => {
    const { svg } = blueprintSvg({ walls: [{ id: "a", x1: 0, y1: 0, x2: 0, y2: 240, thickness: 14 }], doors: [], windows: [], furniture: [] }, { title: "T", floor: "Ground", date: "x" }, { paper: "white", ink: "black", faint: "gray" });
    expect(svg).toContain('transform="rotate(90 ');
    expect(svg).toContain("12.00 m");
  });
  it("draws a garage door as an overhead door, not a swing", () => {
    const sheet = (kind?: "garage") => blueprintSvg({ walls: [{ id: "a", x1: 0, y1: 0, x2: 240, y2: 0, thickness: 14 }], doors: [{ id: "d", wallId: "a", x: 120, y: 0, width: 60, ...(kind ? { kind } : {}) }], windows: [], furniture: [] }, { title: "T", floor: "Ground", date: "x" }, { paper: "white", ink: "black", faint: "gray" }).svg;
    expect(sheet("garage")).toContain('stroke-dasharray="5 4"');
    expect(sheet("garage")).not.toContain(" A60 60 ");
    expect(sheet()).toContain(" A60 60 ");
  });
  it("shows cars and furniture on the downloaded sheet, turned as drawn", () => {
    const { svg } = blueprintSvg({ walls: [{ id: "a", x1: 0, y1: 0, x2: 240, y2: 0, thickness: 14 }], doors: [], windows: [], furniture: [{ id: "c", type: "car", x: 100, y: 80, rotation: 90, scale: 1 }, { id: "s", type: "sofa", x: 40, y: 40, rotation: 0, scale: 1 }] }, { title: "T", floor: "Ground", date: "x" }, { paper: "white", ink: "black", faint: "gray" });
    expect(svg).toMatch(/data-item="car" transform="translate\([\d. ]+\) rotate\(90\) scale\(1\)"/);
    expect(svg).toContain('data-item="sofa"');
  });
  it("gives curved dimensions a paper backing so wall ink cannot hide them", () => {
    const { svg } = blueprintSvg({ walls: [{ id: "a", x1: 0, y1: 0, x2: 240, y2: 0, thickness: 14, curve: 20 }], doors: [], windows: [], furniture: [] }, { title: "T", floor: "Ground", date: "x" }, { paper: "white", ink: "black", faint: "gray" });
    expect(svg).toContain('height="14" fill="white"/><text');
  });
});
