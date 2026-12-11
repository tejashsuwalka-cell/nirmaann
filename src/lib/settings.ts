import type { Units } from "./units";

export interface ProjectSettings { units: Units; /** Degrees the plan's north is turned clockwise from the top of the sheet. */ north: number; city: string; latitude: number }
export const DEFAULT_SETTINGS: ProjectSettings = { units: "m", north: 0, city: "Kota", latitude: 25.2 };

export function normalizeSettings(raw: unknown): ProjectSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const num = (v: unknown, fallback: number, min: number, max: number) => typeof v === "number" && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fallback;
  return {
    units: r["units"] === "ft" ? "ft" : "m",
    north: ((num(r["north"], 0, -3600, 3600) % 360) + 360) % 360,
    city: typeof r["city"] === "string" ? r["city"] : DEFAULT_SETTINGS.city,
    latitude: num(r["latitude"], DEFAULT_SETTINGS.latitude, -66, 66),
  };
}
