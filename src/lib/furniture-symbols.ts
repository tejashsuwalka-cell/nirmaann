import type { FurnitureType } from "./layout-types";
import { FURNITURE_SIZE } from "./geometry";

/** One stroke of a plan symbol, centred on the item with its back toward -y. `tone` picks the fill on screen; the printed sheet draws every part as an outline. */
export type SymbolPart = { tone: "body" | "soft" | "dark" | "rug" } & ({ kind: "rect"; x: number; y: number; w: number; h: number; r: number } | { kind: "circle"; x: number; y: number; r: number });

const rect = (tone: SymbolPart["tone"], x: number, y: number, w: number, h: number, r = 1.5): SymbolPart => ({ kind: "rect", tone, x, y, w, h, r });
const dot = (tone: SymbolPart["tone"], x: number, y: number, r: number): SymbolPart => ({ kind: "circle", tone, x, y, r });

/** Plan-view drawing of the newer furnishings, shared by the canvas and the downloaded sheet so they always match. */
export function planSymbol(type: FurnitureType): SymbolPart[] | null {
  const { w, d } = FURNITURE_SIZE[type], l = -w / 2, t = -d / 2;
  switch (type) {
    case "rug": return [rect("rug", l, t, w, d, 2), rect("rug", l + 4, t + 4, w - 8, d - 8, 1)];
    case "dining": return [
      ...[-10, 3].flatMap(x => [rect("soft", x, t, 7, 6, 2), rect("soft", x, d / 2 - 6, 7, 6, 2)]),
      rect("soft", l, -3.5, 6, 7, 2), rect("soft", w / 2 - 6, -3.5, 6, 7, 2), rect("body", -16, -9, 32, 18, 2),
    ];
    case "kitchen": return [
      rect("body", l, t, w, d, 1), rect("dark", l, t, w, 1.6, 0.5), rect("soft", l + 8, -3, 12, 7, 2), dot("dark", l + 14, -4.4, 0.9),
      ...[[-17, -2.4], [-11, -2.4], [-17, 3], [-11, 3]].map(([x, y]) => dot("dark", w / 2 + (x ?? 0), y ?? 0, 1.9)),
    ];
    case "wardrobe": return [rect("body", l, t, w, d, 1), rect("dark", -0.3, t, 0.6, d, 0), rect("dark", -3.2, d / 2 - 2.4, 1.6, 1.6, 0.8), rect("dark", 1.6, d / 2 - 2.4, 1.6, 1.6, 0.8)];
    case "lamp": return [dot("body", 0, 0, w / 2), dot("dark", 0, 0, 1.5)];
    case "armchair": return [rect("body", l, t, w, d, 3), rect("soft", l + 3.5, t + 4.5, w - 7, d - 6, 2), rect("body", l, t, w, 4, 2)];
    case "coffee_table": return [rect("body", l, t, w, d, 2), rect("body", l + 2, t + 2, w - 4, d - 4, 1)];
    case "desk": return [dot("soft", 0, 5.5, 4.6), rect("body", l, t, w, 12, 1), rect("dark", -4, t + 3, 8, 5, 0.6)];
    case "toilet": return [rect("body", l, t, w, 4, 1), rect("body", -3.6, t + 4, 7.2, 10, 3.6), rect("soft", -2.4, t + 5.4, 4.8, 7, 2.4)];
    case "basin": return [rect("body", l, t, w, d, 1), rect("soft", -4.5, -2.4, 9, 6, 3), dot("dark", 0, -3.6, 0.8)];
    case "stairs": return [rect("body", l, t, w, d, 0.5), ...Array.from({ length: 11 }, (_, i) => rect("dark", l, t + 5 * (i + 1) - 0.3, w, 0.6, 0)), rect("dark", -0.4, t + 6, 0.8, d - 12, 0), rect("dark", -3, t + 5, 6, 1.2, 0)];
    default: return null;
  }
}
