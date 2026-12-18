import type { Layout } from "./layout-types";
import { presetLayout } from "./geometry";
import { programToFloors, type Program, type ProgramRoom, type RoomKind } from "./program";
import { DEFAULT_OUTSIDE, type Outside } from "./settings";

/** A ready-made house: rooms as metre rectangles per floor, plus how it is dressed in the 3D preview. */
export interface HousePreset { id: string; name: string; about: string; /** Wall finish that suits it in 3D. */ finish: "oak" | "concrete" | "plaster" | "brick"; outside: Outside; program: Program | null }

const r = (k: RoomKind, x: number, y: number, w: number, h: number): ProgramRoom => ({ k, x, y, w, h });
const out = (o: Partial<Outside>): Outside => ({ ...DEFAULT_OUTSIDE, ...o });

export const HOUSE_PRESETS: HousePreset[] = [
  { id: "room", name: "Sample room", about: "One furnished room to try the tools on.", finish: "oak", outside: DEFAULT_OUTSIDE, program: null },
  {
    id: "villa", name: "Family villa", about: "Two floors, garage, three bedrooms, sloped roof and a flower garden.", finish: "plaster",
    outside: out({ roof: "gable", front: "veranda", scenery: "garden", garden: "flowers", trees: "few", road: true }),
    program: { roof: "gable", floors: [
      { rooms: [r("garage", 0, 0, 4, 6), r("living", 4, 0, 6, 6), r("kitchen", 10, 0, 4, 6), r("study", 0, 6, 4, 4), r("hall", 4, 6, 3, 4), r("bathroom", 7, 6, 2, 4), r("dining", 9, 6, 5, 4)] },
      { rooms: [r("bedroom", 0, 0, 5, 6), r("bedroom", 5, 0, 5, 6), r("bedroom", 10, 0, 4, 6), r("bathroom", 0, 6, 3, 4), r("hall", 3, 6, 6, 4), r("study", 9, 6, 5, 4)] },
    ] },
  },
  {
    id: "mansion", name: "Presidential mansion", about: "White House style: a wide, symmetrical two-floor residence with a columned porch, state rooms and lawns.", finish: "oak",
    outside: out({ roof: "flat", front: "portico", scenery: "midday", garden: "lawn", trees: "many", road: true }),
    program: { roof: "flat", floors: [
      { rooms: [r("study", 0, 0, 5, 6), r("dining", 5, 0, 6, 6), r("living", 11, 0, 8, 6), r("kitchen", 19, 0, 6, 6), r("garage", 25, 0, 5, 6), r("bedroom", 0, 6, 5, 6), r("bathroom", 5, 6, 3, 6), r("living", 8, 6, 5, 6), r("hall", 13, 6, 4, 6), r("study", 17, 6, 5, 6), r("bathroom", 22, 6, 3, 6), r("bedroom", 25, 6, 5, 6)] },
      { rooms: [r("bedroom", 0, 0, 6, 6), r("study", 6, 0, 6, 6), r("living", 12, 0, 6, 6), r("dining", 18, 0, 6, 6), r("bedroom", 24, 0, 6, 6), r("bedroom", 0, 6, 6, 6), r("bathroom", 6, 6, 3, 6), r("living", 9, 6, 4, 6), r("hall", 13, 6, 4, 6), r("bedroom", 17, 6, 6, 6), r("bathroom", 23, 6, 3, 6), r("bedroom", 26, 6, 4, 6)] },
    ] },
  },
  {
    id: "castle", name: "Hilltop castle", about: "Three floors of stone: great hall, banquet room, tower chambers and a walled roof terrace among the hills.", finish: "concrete",
    outside: out({ roof: "terrace", front: "castle", scenery: "hills", garden: "zen", trees: "many", road: false }),
    program: { roof: "terrace", floors: [
      { rooms: [r("study", 0, 0, 5, 5), r("dining", 5, 0, 14, 5), r("kitchen", 19, 0, 5, 5), r("garage", 0, 5, 5, 8), r("living", 5, 5, 14, 8), r("study", 19, 5, 5, 8), r("bathroom", 0, 13, 5, 5), r("hall", 5, 13, 14, 5), r("bedroom", 19, 13, 5, 5)] },
      { rooms: [r("bedroom", 0, 0, 5, 5), r("living", 5, 0, 14, 5), r("bedroom", 19, 0, 5, 5), r("bathroom", 0, 5, 5, 3), r("study", 0, 8, 5, 5), r("dining", 5, 5, 14, 8), r("bathroom", 19, 5, 5, 3), r("bedroom", 19, 8, 5, 5), r("bedroom", 0, 13, 5, 5), r("hall", 5, 13, 14, 5), r("bedroom", 19, 13, 5, 5)] },
      { rooms: [r("bedroom", 0, 0, 8, 8), r("living", 8, 0, 8, 8), r("bedroom", 16, 0, 8, 8), r("bathroom", 0, 8, 5, 5), r("study", 5, 8, 7, 5), r("dining", 12, 8, 7, 5), r("bathroom", 19, 8, 5, 5), r("bedroom", 0, 13, 5, 5), r("hall", 5, 13, 14, 5), r("bedroom", 19, 13, 5, 5)] },
    ] },
  },
  {
    id: "tower", name: "Sky residence", about: "Antilia style: a four-floor private tower with parking, a lounge floor, guest suites and a family floor under a roof terrace.", finish: "concrete",
    outside: out({ roof: "terrace", front: "balconies", scenery: "sunset", garden: "paved", trees: "few", road: true }),
    program: { roof: "terrace", floors: [
      { rooms: [r("garage", 0, 0, 6, 7), r("garage", 0, 7, 6, 7), r("hall", 6, 0, 5, 14), r("living", 11, 0, 5, 7), r("bathroom", 11, 7, 5, 3), r("study", 11, 10, 5, 4)] },
      { rooms: [r("living", 0, 0, 6, 8), r("dining", 0, 8, 6, 6), r("hall", 6, 0, 5, 14), r("kitchen", 11, 0, 5, 7), r("bathroom", 11, 7, 5, 3), r("study", 11, 10, 5, 4)] },
      { rooms: [r("bedroom", 0, 0, 6, 7), r("bedroom", 0, 7, 6, 7), r("hall", 6, 0, 5, 14), r("bedroom", 11, 0, 5, 7), r("bathroom", 11, 7, 5, 3), r("study", 11, 10, 5, 4)] },
      { rooms: [r("living", 0, 0, 6, 8), r("bedroom", 0, 8, 6, 6), r("hall", 6, 0, 5, 14), r("bedroom", 11, 0, 5, 7), r("bathroom", 11, 7, 5, 3), r("dining", 11, 10, 5, 4)] },
    ] },
  },
];

/** Draws a preset as finished floors: walls, doors, windows, stairs and furniture, already through the house rules. */
export function buildPreset(preset: HousePreset, north = 0): Layout[] {
  return preset.program ? programToFloors(preset.program, undefined, north).floors : [presetLayout()];
}
