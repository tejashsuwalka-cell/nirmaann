import { describe, expect, it } from "vitest";
import { canStand, detectRooms } from "@/lib/rooms";
import { planSymbol } from "@/lib/furniture-symbols";
import { blueprintSvg } from "@/lib/blueprint-export";
import { FURNITURE_SIZE } from "@/lib/geometry";
import type { FurnitureType, Layout } from "@/lib/layout-types";

const wall = (id: string, x1: number, y1: number, x2: number, y2: number) => ({ id, x1, y1, x2, y2, thickness: 14 });
// 20 px = 1 m. A box 4 m x 3 m between wall centre lines, so 3.3 m x 2.3 m of clear floor inside 0.7 m of wall.
const box = (): Layout => ({ walls: [wall("n", 200, 200, 280, 200), wall("e", 280, 200, 280, 260), wall("s", 280, 260, 200, 260), wall("w", 200, 260, 200, 200)], doors: [], windows: [], furniture: [] });
const item = (type: FurnitureType, x: number, y: number) => ({ id: `${type}_${x}`, type, x, y, rotation: 0, scale: 1 });

describe("rooms", () => {
  it("measures the clear floor inside the walls of a closed room", () => {
    const { rooms, area } = detectRooms(box());
    expect(rooms).toHaveLength(1);
    expect(rooms[0]?.area).toBeGreaterThan(7.3);
    expect(rooms[0]?.area).toBeLessThan(7.9);
    expect(area).toBe(rooms[0]?.area);
  });
  it("does not count a space the walls leave open", () => {
    const open = box(); open.walls.pop();
    expect(detectRooms(open).rooms).toHaveLength(0);
  });
  it("names rooms from what stands in them and numbers repeats", () => {
    const two: Layout = { ...box(), walls: [...box().walls, wall("n2", 280, 200, 440, 200), wall("e2", 440, 200, 440, 260), wall("s2", 440, 260, 280, 260)], furniture: [item("bed", 240, 230), item("car", 360, 230)] };
    expect(detectRooms(two).rooms.map(r => r.name)).toEqual(["Garage", "Bedroom"]);
    const twins: Layout = { ...two, furniture: [item("bed", 240, 230), item("bed", 360, 230)] };
    expect(detectRooms(twins).rooms.map(r => r.name)).toEqual(["Bedroom 1", "Bedroom 2"]);
    expect(detectRooms(box()).rooms[0]?.name).toBe("Room");
    expect(detectRooms(two).at(240, 230)?.name).toBe("Bedroom");
    expect(detectRooms(two).at(100, 100)).toBeNull();
  });
  it("lets a person stand in a room and pass a hinged door, but not a wall or a garage door", () => {
    const l = box();
    expect(canStand(l, 240, 230)).toBe(true);
    expect(canStand(l, 240, 258)).toBe(false);
    l.doors = [{ id: "d", wallId: "s", x: 240, y: 260, width: 40, swing: "left" }];
    expect(canStand(l, 240, 260)).toBe(true);
    expect(canStand(l, 265, 260)).toBe(false);
    l.doors = [{ id: "d", wallId: "s", x: 240, y: 260, width: 40, kind: "garage" }];
    expect(canStand(l, 240, 260)).toBe(false);
  });
});

describe("furniture library", () => {
  it("has a plan symbol that fits its footprint for every newer furnishing", () => {
    for (const type of ["rug", "dining", "kitchen", "wardrobe", "lamp", "armchair", "coffee_table", "desk", "toilet", "basin"] as const) {
      const parts = planSymbol(type), { w, d } = FURNITURE_SIZE[type];
      expect(parts?.length, type).toBeGreaterThan(0);
      for (const p of parts ?? []) {
        const [x0, x1, y0, y1] = p.kind === "rect" ? [p.x, p.x + p.w, p.y, p.y + p.h] : [p.x - p.r, p.x + p.r, p.y - p.r, p.y + p.r];
        expect(x0, type).toBeGreaterThanOrEqual(-w / 2 - 0.01); expect(x1, type).toBeLessThanOrEqual(w / 2 + 0.01);
        expect(y0, type).toBeGreaterThanOrEqual(-d / 2 - 0.01); expect(y1, type).toBeLessThanOrEqual(d / 2 + 0.01);
      }
    }
  });
  it("prints room names, areas and the newer furnishings on the sheet", () => {
    const { svg } = blueprintSvg({ ...box(), furniture: [item("bed", 240, 225), item("toilet", 215, 245)] }, { title: "T", floor: "Ground", date: "x" }, { paper: "white", ink: "black", faint: "gray" });
    expect(svg).toContain(">BATHROOM<");
    expect(svg).toContain("CLEAR FLOOR 7.");
    expect(svg).toContain('data-item="toilet"');
  });
});
