import type { Layout } from "./layout-types";
import { entranceFacing } from "./orientation";
import { checkHouse } from "./rules";
import { detectRooms } from "./rooms";

export interface AuditResult { score: number; passed: boolean; warnings: string[]; suggestions: string[]; tips: string[] }

export const VASTU_TIPS = [
  "Vastu: place the main entrance on the North, East or North-East side to welcome light and positive energy.",
  "Vastu: keep the master bedroom in the South-West for stability.",
  "Vastu: favour large windows on the North and East walls for morning sunlight.",
  "Plan tip: keep at least 0.9m clear walking paths between furniture.",
];

/** An enclosure needs a connected, non-zero-area cycle, not just a wall count. */
export function hasEnclosure(walls: Layout["walls"]): boolean {
  const points = new Map<string, { x: number; y: number }>();
  const edges = new Map<string, Set<string>>();
  const key = (x: number, y: number) => `${Math.round(x)},${Math.round(y)}`;
  for (const w of walls) {
    const a = key(w.x1, w.y1), b = key(w.x2, w.y2);
    if (a === b) continue;
    points.set(a, { x: w.x1, y: w.y1 }); points.set(b, { x: w.x2, y: w.y2 });
    if (!edges.has(a)) edges.set(a, new Set());
    if (!edges.has(b)) edges.set(b, new Set());
    edges.get(a)?.add(b); edges.get(b)?.add(a);
  }
  const seen = new Set<string>(), path: string[] = [];
  const visit = (node: string, parent: string | null): boolean => {
    const index = path.indexOf(node);
    if (index >= 0) {
      const loop = path.slice(index).map(k => points.get(k)!);
      const area = loop.reduce((sum, p, i) => { const q = loop[(i + 1) % loop.length]!; return sum + p.x * q.y - q.x * p.y; }, 0);
      return loop.length >= 3 && Math.abs(area) > 1;
    }
    if (seen.has(node)) return false;
    seen.add(node); path.push(node);
    for (const next of edges.get(node) ?? []) if (next !== parent && visit(next, node)) return true;
    path.pop(); return false;
  };
  for (const node of edges.keys()) if (visit(node, null)) return true;
  return false;
}

/** `north` = degrees the plan's north is turned clockwise from the top of the sheet. */
export function runAudit(layout: Pick<Layout, "walls" | "doors" | "windows"> & Partial<Pick<Layout, "furniture">>, north = 0): AuditResult {
  const { walls, doors, windows } = layout;
  const warnings: string[] = [];
  const suggestions: string[] = [];
  if (walls.length === 0 && doors.length === 0 && windows.length === 0) {
    return {
      score: 0, passed: false,
      warnings: ["Empty layout: No walls, doors, or windows provided in the layout."],
      suggestions: ["Start by drafting the perimeter walls of your room with the Wall tool."],
      tips: VASTU_TIPS,
    };
  }
  let score = 100;
  const full: Layout = { walls, doors, windows, furniture: layout.furniture ?? [] };
  if (walls.length < 4 || !(hasEnclosure(walls) || detectRooms(full).rooms.length > 0)) { score -= 25; warnings.push("Incomplete enclosure: Connect at least 4 perimeter walls into a closed room."); }
  if (doors.length === 0) { score -= 25; warnings.push("No access point: Layout requires at least 1 ingress door."); }
  if (windows.length === 0) { score -= 15; warnings.push("No natural light: Layout has no fenestration."); }
  else suggestions.push(`Good natural lighting: Layout contains ${windows.length} window(s).`);
  const facing = entranceFacing(layout, north);
  if (facing) suggestions.push(["North", "East", "North-East"].includes(facing) ? `Main entrance faces ${facing} — favourable in Vastu.` : `Main entrance faces ${facing}. Vastu favours a North, East or North-East entrance.`);
  // The house rules: flaws need fixing before the plan passes; advice is listed as a suggestion.
  const covered = new Set(['entrance']);
  for (const issue of checkHouse([full], { north })) { if (covered.has(issue.rule) && doors.length === 0) continue; const text = `${issue.message}.${issue.fixable ? ' Fix my plan can repair this.' : ''}`; if (issue.severity === 'flaw') { if (!warnings.includes(text)) warnings.push(text); } else if (!suggestions.includes(text)) suggestions.push(text); }
  score = Math.max(0, Math.min(100, score));
  return { score, passed: score >= 70 && warnings.length === 0, warnings, suggestions, tips: VASTU_TIPS };
}
