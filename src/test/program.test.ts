import { describe, expect, it } from "vitest";
import { cleanProgram, describeHouse, programText, programToFloors, type Program } from "@/lib/program";
import { checkHouse } from "@/lib/rules";
import { detectRooms } from "@/lib/rooms";

const twoBhk: Program = { roof: "flat", floors: [{ rooms: [
  { k: "living", x: 0, y: 0, w: 6, h: 5 }, { k: "kitchen", x: 6, y: 0, w: 4, h: 5 }, { k: "bedroom", x: 0, y: 5, w: 4, h: 4 },
  { k: "bathroom", x: 4, y: 5, w: 2, h: 4 }, { k: "bedroom", x: 6, y: 5, w: 4, h: 4 },
] }] };
const flaws = (floors: ReturnType<typeof programToFloors>["floors"], roof: Program["roof"] = "flat") => checkHouse(floors, { roof }).filter(i => i.severity === "flaw").map(i => i.message);

describe("AI house description", () => {
  it("draws a finished house from a five-room description", () => {
    const { floors } = programToFloors(twoBhk), layout = floors[0]!;
    expect(detectRooms(layout).rooms.map(r => r.name).sort()).toEqual(["Bathroom", "Bedroom 1", "Bedroom 2", "Kitchen", "Living room"]);
    expect(layout.doors.length).toBeGreaterThanOrEqual(5);
    expect(layout.windows.length).toBeGreaterThanOrEqual(4);
    expect(flaws(floors)).toEqual([]);
  });
  it("gives a garage a garage door and a car, and a second floor its stairs", () => {
    const p: Program = { roof: "terrace", floors: [{ rooms: [{ k: "living", x: 0, y: 0, w: 7, h: 6 }, { k: "garage", x: 7, y: 0, w: 4, h: 6 }] }, { rooms: [{ k: "bedroom", x: 0, y: 0, w: 7, h: 6 }] }] };
    const { floors } = programToFloors(p);
    expect(floors[0]?.doors.filter(d => d.kind === "garage")).toHaveLength(1);
    expect(floors[0]?.furniture.some(f => f.type === "car")).toBe(true);
    expect(floors.map(f => f.furniture.filter(x => x.type === "stairs").length)).toEqual([1, 1]);
    expect(flaws(floors, "terrace")).toEqual([]);
  });
  it("reads a drawn house back as the same description", () => {
    const { floors } = programToFloors(twoBhk), read = describeHouse(floors);
    expect(read?.program.floors[0]?.rooms.slice().sort((a, b) => a.y - b.y || a.x - b.x)).toEqual(twoBhk.floors[0]?.rooms);
    expect(programText(twoBhk).length).toBeLessThan(160);
  });
  it("keeps untouched rooms exactly as they were when one room is edited", () => {
    const first = programToFloors(twoBhk), read = describeHouse(first.floors)!;
    const next: Program = { ...read.program, floors: [{ rooms: [...read.program.floors[0]!.rooms.filter(r => r.k !== "kitchen"), { k: "kitchen", x: 6, y: 0, w: 5, h: 5 }] }] };
    const edited = programToFloors(next, { ...read, floors: first.floors });
    const sofa = (l: typeof first.floors) => l[0]?.furniture.find(f => f.type === "sofa");
    expect(sofa(edited.floors)).toEqual(sofa(first.floors));
    expect(detectRooms(edited.floors[0]!).rooms).toHaveLength(5);
    expect(flaws(edited.floors)).toEqual([]);
  });
  it("drops rooms the answer got wrong and refuses an empty answer", () => {
    expect(cleanProgram({ floors: [{ rooms: [{ k: "spaceship", x: 0, y: 0, w: 4, h: 4 }, { k: "living", x: 2, y: 2, w: 5, h: 4 }, { k: "bedroom", x: 0, y: 0, w: 0.5, h: 4 }] }], roof: "dome" })).toEqual({ floors: [{ rooms: [{ k: "living", x: 0, y: 0, w: 5, h: 4 }] }], roof: "flat" });
    expect(cleanProgram({ floors: [] })).toBeNull();
    expect(cleanProgram("nonsense")).toBeNull();
  });
});
