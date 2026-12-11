import { GRID_SIZE } from "./geometry";

export type Units = "m" | "ft";
const INCH = 0.0254;

/** 3.6576 m -> "3.66 m" or 12'-0" (nearest inch). */
export function formatMetres(m: number, units: Units, digits = 2) {
  if (units === "m") return `${m.toFixed(digits)} m`;
  const total = Math.round(Math.abs(m) / INCH);
  return `${m < 0 ? "-" : ""}${Math.floor(total / 12)}'-${total % 12}"`;
}
export const formatLength = (px: number, units: Units, digits = 2) => formatMetres(px / GRID_SIZE, units, digits);
export const formatArea = (m2: number, units: Units) => units === "m" ? `${m2.toFixed(1)} m²` : `${Math.round(m2 * 10.7639)} sq ft`;

/** Reads what a person types: "3.6", "3.6 m", 12'6", "12 6", "12-6", "12.5 ft", 9". Returns metres. */
export function parseLength(text: string, units: Units): number | null {
  const t = text.trim().toLowerCase();
  if (!t) return null;
  if (units === "m") {
    const n = Number(t.replace(/\s*m$/, ""));
    return Number.isFinite(n) ? n : null;
  }
  const sign = t.startsWith("-") ? -1 : 1;
  const body = t.replace(/^-/, "").replace(/feet|foot|ft/g, "'").replace(/inches|inch|in/g, '"').trim();
  const onlyInches = /^(\d+(?:\.\d+)?)\s*"$/.exec(body);
  if (onlyInches) return sign * Number(onlyInches[1]) * INCH;
  const m = /^(\d+(?:\.\d+)?)\s*'?\s*[-\s]?\s*(?:(\d+(?:\.\d+)?)\s*"?)?$/.exec(body);
  if (!m) return null;
  return sign * (Number(m[1]) * 12 + Number(m[2] ?? 0)) * INCH;
}
