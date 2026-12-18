import type { Units } from "./units";

/** How the top of the building is finished. */
export const ROOFS = { flat: "Flat roof", terrace: "Open terrace", gable: "Sloped roof", hip: "Hip roof", hut: "Thatched hut" } as const;
/** The surroundings and time of day shown around the house in the 3D preview. */
export const SCENERIES = { studio: "Studio", sunrise: "Sunrise", midday: "Midday", sunset: "Sunset", night: "Night", beach: "Beach", garden: "Garden", hills: "Hills" } as const;
export const GARDENS = { none: "No garden", lawn: "Lawn", flowers: "Flower beds", zen: "Gravel & stone", paved: "Paved court" } as const;
export const TREES = { none: "No trees", few: "A few trees", many: "Many trees" } as const;
/** How the entrance side of the house is dressed. */
export const FRONTS = { plain: "Plain front", porch: "Porch with columns", veranda: "Covered veranda", modern: "Modern canopy & slats", portico: "Grand portico & pediment", balconies: "Glass balconies on every floor", castle: "Castle towers & battlements" } as const;
export type RoofType = keyof typeof ROOFS;
export type Scenery = keyof typeof SCENERIES;
export type Garden = keyof typeof GARDENS;
export type Trees = keyof typeof TREES;
export type Front = keyof typeof FRONTS;
/** Everything around and on top of the house; it changes the 3D preview only, never the plan. */
export interface Outside { roof: RoofType; scenery: Scenery; garden: Garden; trees: Trees; road: boolean; front: Front }
export const DEFAULT_OUTSIDE: Outside = { roof: "flat", scenery: "studio", garden: "none", trees: "none", road: false, front: "plain" };

export interface ProjectSettings { units: Units; /** Degrees the plan's north is turned clockwise from the top of the sheet. */ north: number; city: string; latitude: number; outside: Outside }
export const DEFAULT_SETTINGS: ProjectSettings = { units: "m", north: 0, city: "Kota", latitude: 25.2, outside: DEFAULT_OUTSIDE };

const pick = <T extends string>(v: unknown, options: Record<T, string>, fallback: T): T => (typeof v === "string" && v in options ? (v as T) : fallback);
export function normalizeOutside(raw: unknown): Outside {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return { roof: pick(o["roof"], ROOFS, "flat"), scenery: pick(o["scenery"], SCENERIES, "studio"), garden: pick(o["garden"], GARDENS, "none"), trees: pick(o["trees"], TREES, "none"), road: o["road"] === true, front: pick(o["front"], FRONTS, "plain") };
}
export function normalizeSettings(raw: unknown): ProjectSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const num = (v: unknown, fallback: number, min: number, max: number) => typeof v === "number" && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fallback;
  return {
    units: r["units"] === "ft" ? "ft" : "m",
    north: ((num(r["north"], 0, -3600, 3600) % 360) + 360) % 360,
    city: typeof r["city"] === "string" ? r["city"] : DEFAULT_SETTINGS.city,
    latitude: num(r["latitude"], DEFAULT_SETTINGS.latitude, -66, 66),
    outside: normalizeOutside(r["outside"]),
  };
}
