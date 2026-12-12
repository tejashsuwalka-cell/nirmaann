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
  it("gives curved dimensions a paper backing so wall ink cannot hide them", () => {
    const { svg } = blueprintSvg({ walls: [{ id: "a", x1: 0, y1: 0, x2: 240, y2: 0, thickness: 14, curve: 20 }], doors: [], windows: [], furniture: [] }, { title: "T", floor: "Ground", date: "x" }, { paper: "white", ink: "black", faint: "gray" });
    expect(svg).toContain('height="14" fill="white"/><text');
  });
});
