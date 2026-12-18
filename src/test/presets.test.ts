import { describe, expect, it } from "vitest";
import { HOUSE_PRESETS, buildPreset } from "@/lib/presets";
import { checkHouse } from "@/lib/rules";
import { detectRooms } from "@/lib/rooms";
import { CANVAS_H, CANVAS_W } from "@/lib/geometry";

describe("ready-made houses", () => {
  for (const preset of HOUSE_PRESETS.filter(p => p.program)) it(`${preset.name} is a finished, furnished house on every floor`, () => {
    const floors = buildPreset(preset), program = preset.program!;
    expect(floors).toHaveLength(program.floors.length);
    const flaws = checkHouse(floors, { roof: preset.outside.roof }).filter(i => i.severity === "flaw").map(i => i.message);
    expect(flaws).toEqual([]);
    floors.forEach((layout, i) => {
      expect(detectRooms(layout).rooms).toHaveLength(program.floors[i]!.rooms.length);
      expect(layout.furniture.filter(f => f.type === "stairs")).toHaveLength(i < floors.length - 1 || preset.outside.roof === "terrace" ? 1 : 0);
      expect(layout.furniture.length).toBeGreaterThan(program.floors[i]!.rooms.length);
      for (const w of layout.walls) { expect(Math.min(w.x1, w.x2)).toBeGreaterThanOrEqual(0); expect(Math.max(w.x1, w.x2)).toBeLessThanOrEqual(CANVAS_W); expect(Math.max(w.y1, w.y2)).toBeLessThanOrEqual(CANVAS_H); }
    });
  });
  it("offers at least four whole houses beside the sample room", () => {
    expect(HOUSE_PRESETS.filter(p => p.program).length).toBeGreaterThanOrEqual(4);
  });
});
