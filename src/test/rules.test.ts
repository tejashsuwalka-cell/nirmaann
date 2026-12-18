import { describe, expect, it } from "vitest";
import { checkHouse, fixHouse, settleFurniture } from "@/lib/rules";
import { detectRooms } from "@/lib/rooms";
import type { FurnitureType, Layout } from "@/lib/layout-types";

const wall = (id: string, x1: number, y1: number, x2: number, y2: number) => ({ id, x1, y1, x2, y2, thickness: 14 });
const item = (type: FurnitureType, x: number, y: number, rotation = 0) => ({ id: `${type}_${x}_${y}`, type, x, y, rotation, scale: 1 });
/** Two rooms, 6 m x 5 m each, sharing the wall at x = 320. */
const house = (): Layout => ({ walls: [wall("n", 200, 160, 440, 160), wall("e", 440, 160, 440, 260), wall("s", 440, 260, 200, 260), wall("w", 200, 260, 200, 160), wall("mid", 320, 160, 320, 260)], doors: [], windows: [], furniture: [] });
const rules = (l: Layout[], o = {}) => checkHouse(l, o).map(i => i.rule);

describe("house rules", () => {
  it("gives a house with no doors an entrance and a door into every room", () => {
    expect(rules([house()])).toEqual(expect.arrayContaining(["entrance", "room-door"]));
    const fixed = fixHouse([house()]);
    expect(fixed.floors[0]?.doors).toHaveLength(2);
    expect(fixed.remaining.filter(i => i.severity === "flaw")).toEqual([]);
  });
  it("prefers a north or east wall for the entrance it adds", () => {
    const d = fixHouse([house()]).floors[0]?.doors[0];
    expect(d && (d.y === 160 || d.x === 440)).toBe(true);
  });
  it("adds a window to a bedroom on an outer wall", () => {
    const l = { ...house(), furniture: [item("bed", 380, 190)] };
    expect(rules([l])).toContain("room-window");
    expect(fixHouse([l]).floors[0]?.windows).toHaveLength(1);
  });
  it("moves furniture off a wall and from outside into a room", () => {
    const l = { ...house(), furniture: [item("sofa", 320, 210), item("armchair", 600, 400)] };
    expect(rules([l])).toEqual(expect.arrayContaining(["furniture-wall", "furniture-outside"]));
    const fixed = fixHouse([l]), plan = detectRooms(fixed.floors[0]!);
    expect(fixed.floors[0]?.furniture).toHaveLength(2);
    for (const f of fixed.floors[0]!.furniture) expect(plan.at(f.x, f.y)).not.toBeNull();
    expect(rules(fixed.floors).filter(r => r.startsWith("furniture"))).toEqual([]);
  });
  it("separates furniture that overlaps, but lets a rug lie under it", () => {
    const l = { ...house(), furniture: [item("rug", 260, 210), item("sofa", 260, 210), item("coffee_table", 262, 212)] };
    expect(rules([l]).filter(r => r === "furniture-overlap")).toHaveLength(2);
    expect(rules(fixHouse([l]).floors)).not.toContain("furniture-overlap");
  });
  it("stands a bed against a wall", () => {
    const l = { ...house(), furniture: [item("bed", 380, 215)] };
    expect(rules([l])).toContain("backing");
    expect(rules(fixHouse([l]).floors)).not.toContain("backing");
  });
  it("closes a small gap between walls", () => {
    const l = house(); l.walls[1] = wall("e", 440, 180, 440, 260);
    expect(detectRooms(l).rooms).toHaveLength(1);
    expect(rules([l])).toContain("open-boundary");
    expect(detectRooms(fixHouse([l]).floors[0]!).rooms).toHaveLength(2);
  });
  it("removes duplicate walls", () => {
    const l = house(); l.walls.push(wall("dup", 440, 160, 200, 160));
    expect(fixHouse([l]).floors[0]?.walls).toHaveLength(5);
  });
  it("adds stairs when there is a floor above or an open terrace", () => {
    expect(rules([house(), house()])).toContain("stairs");
    const fixed = fixHouse([house(), house()]);
    expect(fixed.floors[0]?.furniture.filter(f => f.type === "stairs")).toHaveLength(1);
    expect(fixed.floors[1]?.furniture.filter(f => f.type === "stairs")).toHaveLength(0);
    expect(rules(fixed.floors)).not.toContain("stairs");
    expect(rules([house()])).not.toContain("stairs");
    expect(rules([house()], { roof: "terrace" })).toContain("stairs");
  });
  it("reports a car in a room without a garage door and leaves it there", () => {
    const l: Layout = { ...house(), walls: [wall("n", 200, 160, 440, 160), wall("e", 440, 160, 440, 260), wall("s", 440, 260, 200, 260), wall("w", 200, 260, 200, 160)], furniture: [item("car", 320, 210)] };
    const fixed = fixHouse([l]);
    expect(fixed.remaining.map(i => i.rule)).toContain("car");
    expect(fixed.floors[0]?.furniture[0]).toMatchObject({ x: 320, y: 210 });
  });
  it("leaves a finished house untouched", () => {
    const once = fixHouse([{ ...house(), furniture: [item("bed", 380, 215)] }]), twice = fixHouse(once.floors);
    expect(twice.changes).toEqual([]);
    expect(twice.floors).toEqual(once.floors);
  });
  it("snaps a furnishing dropped on a wall to the nearest clear floor", () => {
    const placed = settleFurniture(house(), item("armchair", 320, 210));
    expect(placed && Math.abs(placed.x - 320)).toBeGreaterThan(14);
    expect(settleFurniture(house(), item("armchair", 260, 210))).toMatchObject({ x: 260, y: 210 });
  });
});

describe("upper floors", () => {
  it("reaches upstairs rooms from the stairs, never by a door to outside", () => {
    const fixed = fixHouse([house(), house()]), up = fixed.floors[1]!;
    expect(up.doors).toHaveLength(1);
    expect(up.doors[0]?.x).toBe(320);
    expect(fixed.remaining.filter(i => i.severity === "flaw")).toEqual([]);
  });
});
