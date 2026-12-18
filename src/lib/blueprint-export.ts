import type { Layout } from "./layout-types";
import { FURNITURE_SIZE, GRID_SIZE, nearestWall } from "./geometry";
import { isCurved, wallLength, wallMid, wallPoints } from "./arcs";
import { formatArea, formatLength, type Units } from "./units";
import { doorMirror } from "./door-geometry";
import { planSymbol } from "./furniture-symbols";
import { detectRooms } from "./rooms";

export interface BlueprintColors { paper: string; ink: string; faint: string }
export interface BlueprintBrand { name?: string | undefined; registration?: string | undefined; phone?: string | undefined; logo?: string | null | undefined }
export interface BlueprintMeta { title: string; floor: string; date: string; units?: Units | undefined; /** Degrees north is turned clockwise from the top of the sheet. */ north?: number | undefined; brand?: BlueprintBrand | undefined }

/** Pure SVG drafting sheet: walls, openings, furnishings, dimensions, title block. */
export function blueprintSvg(layout: Layout, meta: BlueprintMeta, c: BlueprintColors) {
  const units = meta.units ?? "m";
  const pts = layout.walls.flatMap(w => wallPoints(w, 16).map(p => [p.x, p.y]));
  const xs = pts.map(p => p[0]!), ys = pts.map(p => p[1]!);
  const minX = pts.length ? Math.min(...xs) : 0, maxX = pts.length ? Math.max(...xs) : 400;
  const minY = pts.length ? Math.min(...ys) : 0, maxY = pts.length ? Math.max(...ys) : 300;
  const pad = 70, W = Math.max(640, maxX - minX + pad * 2), H = maxY - minY + pad * 2 + 90;
  const tx = (x: number) => x - minX + (W - (maxX - minX)) / 2, ty = (y: number) => y - minY + pad;
  const esc = (s: string) => s.replace(/[&<>"]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]!);
  const mono = `font-family="IBM Plex Mono, monospace"`;
  const out: string[] = [];
  for (let x = 0; x <= W; x += GRID_SIZE) out.push(`<line x1="${x}" y1="0" x2="${x}" y2="${H - 90}" stroke="${c.faint}" stroke-width="0.5"/>`);
  for (let y = 0; y <= H - 90; y += GRID_SIZE) out.push(`<line x1="0" y1="${y}" x2="${W}" y2="${y}" stroke="${c.faint}" stroke-width="0.5"/>`);
  for (const w of layout.walls) {
    const text = esc(formatLength(wallLength(w), units));
    if (isCurved(w)) {
      const d = wallPoints(w, 32).map((p, i) => `${i ? "L" : "M"}${tx(p.x).toFixed(1)} ${ty(p.y).toFixed(1)}`).join(" ");
      out.push(`<path d="${d}" fill="none" stroke="${c.ink}" stroke-width="${w.thickness}" stroke-linejoin="round"/>`);
      const m = wallMid(w), ox = m.x - (w.x1 + w.x2) / 2, oy = m.y - (w.y1 + w.y2) / 2, l = Math.hypot(ox, oy) || 1;
      const labelX = tx(m.x) + (ox / l) * 20, labelY = ty(m.y) + (oy / l) * 20 + 3;
      const labelWidth = text.length * 6.5 + 8;
      out.push(`<rect x="${labelX - labelWidth / 2}" y="${labelY - 10}" width="${labelWidth}" height="14" fill="${c.paper}"/><text x="${labelX}" y="${labelY}" fill="${c.ink}" font-size="10" text-anchor="middle" ${mono}>${text}</text>`);
      continue;
    }
    out.push(`<line x1="${tx(w.x1)}" y1="${ty(w.y1)}" x2="${tx(w.x2)}" y2="${ty(w.y2)}" stroke="${c.ink}" stroke-width="${w.thickness}" stroke-linecap="square"/>`);
    const a = Math.atan2(w.y2 - w.y1, w.x2 - w.x1);
    let nx = -Math.sin(a) * 22, ny = Math.cos(a) * 22;
    // Place dimensions on the side facing away from the plan centre.
    const cx = (minX + maxX) / 2 - (w.x1 + w.x2) / 2, cy = (minY + maxY) / 2 - (w.y1 + w.y2) / 2;
    if (nx * cx + ny * cy > 0) { nx = -nx; ny = -ny; }
    const mx = tx((w.x1 + w.x2) / 2) + nx, my = ty((w.y1 + w.y2) / 2) + ny;
    out.push(`<line x1="${tx(w.x1) + nx}" y1="${ty(w.y1) + ny}" x2="${tx(w.x2) + nx}" y2="${ty(w.y2) + ny}" stroke="${c.ink}" stroke-width="0.7"/>`);
    const angle = a * 180 / Math.PI;
    const readable = angle > 90 ? angle - 180 : angle < -90 ? angle + 180 : angle;
    out.push(`<text x="${mx}" y="${my - 3}" transform="rotate(${readable} ${mx} ${my})" fill="${c.ink}" font-size="10" text-anchor="middle" ${mono}>${text}</text>`);
  }
  const opening = (o: { x: number; y: number; width: number; wallId?: string | undefined; swing?: "left" | "right" | undefined; kind?: "garage" | undefined }, kind: "door" | "window") => {
    const s = nearestWall(o.x, o.y, layout.walls, o.wallId);
    const deg = ((s?.angle ?? 0) * 180) / Math.PI, t = (s?.wall.thickness ?? 14) + 2, hw = o.width / 2;
    const body = kind === "window"
      ? `<rect x="${-hw}" y="${-t / 2}" width="${o.width}" height="${t}" fill="${c.paper}" stroke="${c.ink}" stroke-width="1"/><line x1="${-hw}" y1="0" x2="${hw}" y2="0" stroke="${c.ink}"/>`
      : o.kind === "garage" ? `<rect x="${-hw}" y="${-t / 2}" width="${o.width}" height="${t}" fill="${c.paper}"/><rect x="${-hw}" y="-2" width="${o.width}" height="4" fill="none" stroke="${c.ink}" stroke-width="1.2"/><rect x="${-hw}" y="${-Math.min(44, o.width * 0.8)}" width="${o.width}" height="${Math.min(44, o.width * 0.8)}" fill="none" stroke="${c.ink}" stroke-width="0.8" stroke-dasharray="5 4"/>`
      : `<rect x="${-hw}" y="${-t / 2}" width="${o.width}" height="${t}" fill="${c.paper}"/><path d="M${hw} 0 A${o.width} ${o.width} 0 0 0 ${-hw} ${-o.width}" fill="none" stroke="${c.ink}" stroke-width="1" stroke-dasharray="3 2"/><path d="M${-hw} 0 L${-hw} ${-o.width}" fill="none" stroke="${c.ink}" stroke-width="1.5"/>`;
    out.push(`<g transform="translate(${tx(o.x)} ${ty(o.y)}) rotate(${deg}) scale(${kind === "door" && o.kind !== "garage" ? doorMirror(o.swing) : 1} 1)">${body}</g>`);
  };
  layout.windows.forEach(w => opening(w, "window"));
  layout.doors.forEach(d => opening(d, "door"));
  // Furnishings and cars as plain line symbols, matching the plan on screen.
  const plan = detectRooms(layout);
  for (const room of plan.rooms) out.push(`<text data-room="${room.id}" x="${tx(room.x)}" y="${ty(room.y) - 3}" fill="${c.ink}" font-size="8.5" text-anchor="middle" ${mono}>${esc(room.name.toUpperCase())}</text><text x="${tx(room.x)}" y="${ty(room.y) + 8}" fill="${c.ink}" font-size="8.5" text-anchor="middle" ${mono}>${esc(formatArea(room.area, units))}</text>`);
  for (const f of [...layout.furniture].sort((a, b) => Number(b.type === "rug") - Number(a.type === "rug"))) {
    const size = FURNITURE_SIZE[f.type];
    if (!size) continue;
    const { w, d } = size;
    const r = (x: number, y: number, ww: number, hh: number, rx = 2) => `<rect x="${x}" y="${y}" width="${ww}" height="${hh}" rx="${rx}" fill="${c.paper}" stroke="${c.ink}" stroke-width="0.8"/>`;
    const cw = (w - 10) / 3;
    const symbol = planSymbol(f.type);
    const body = symbol ? symbol.map(p => p.kind === "rect" ? `<rect x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" rx="${p.r}" fill="${p.tone === "dark" ? c.ink : c.paper}" stroke="${c.ink}" stroke-width="${p.tone === "dark" ? 0 : 0.8}"/>` : `<circle cx="${p.x}" cy="${p.y}" r="${p.r}" fill="${p.tone === "dark" ? c.ink : c.paper}" stroke="${c.ink}" stroke-width="0.8"/>`).join("")
      : f.type === "sofa" ? r(-w / 2, -d / 2, w, d, 3) + r(-w / 2, -d / 2, w, 5, 1) + [0, 1, 2].map(i => r(-w / 2 + 5 + i * cw, -d / 2 + 5, cw, d - 6.5)).join("")
      : f.type === "bed" ? r(-w / 2, -d / 2, w, d) + r(-w / 2 + 3, -d / 2 + 5, w / 2 - 5, 7) + r(2, -d / 2 + 5, w / 2 - 5, 7) + `<line x1="${-w / 2}" y1="${-d / 2 + 16}" x2="${w / 2}" y2="${-d / 2 + 16}" stroke="${c.ink}" stroke-width="0.8"/>`
      : f.type === "plant" ? `<circle r="${w / 2}" fill="${c.paper}" stroke="${c.ink}" stroke-width="0.8"/><circle r="${w / 5}" fill="none" stroke="${c.ink}" stroke-width="0.8"/>`
      : f.type === "car" ? r(-w / 2, -d / 2, w, d, 9) + r(-w / 2 + 18, -d / 2 + 4, 42, d - 8, 5) + r(-w / 2 + 28, -d / 2 + 6, 22, d - 12, 3)
      : r(-w / 2, -d / 2, w, d, 1) + `<line x1="${-w / 2 + 3}" y1="${-d / 2 + 3}" x2="${w / 2 - 3}" y2="${-d / 2 + 3}" stroke="${c.ink}" stroke-width="1.5"/>`;
    out.push(`<g data-item="${f.type}" transform="translate(${tx(f.x)} ${ty(f.y)}) rotate(${f.rotation}) scale(${f.scale})">${body}</g>`);
  }
  const area = ((maxX - minX) * (maxY - minY)) / (GRID_SIZE * GRID_SIZE);
  const by = H - 80;
  out.push(`<rect x="10" y="${by}" width="${W - 20}" height="70" fill="none" stroke="${c.ink}" stroke-width="1.5"/>`);
  out.push(`<text x="24" y="${by + 26}" fill="${c.ink}" font-size="18" font-family="Georgia, serif">${esc(meta.title)}</text>`);
  out.push(`<text x="24" y="${by + 46}" fill="${c.ink}" font-size="10" ${mono}>${esc(meta.floor.toUpperCase())} · SCALE 1 GRID = ${esc(formatLength(GRID_SIZE, units, 0))}</text>`);
  out.push(`<text x="24" y="${by + 64}" fill="${c.ink}" font-size="10" ${mono}>ENVELOPE ${esc(formatArea(area, units))}${plan.rooms.length ? ` · CLEAR FLOOR ${esc(formatArea(plan.area, units))}` : ""} · ${esc(meta.date)}</text>`);
  // North arrow, turned with the plot.
  out.push(`<g transform="translate(${W - 44} ${by + 36}) rotate(${meta.north ?? 0})"><path d="M0 -20 L7 10 L0 5 L-7 10 Z" fill="${c.ink}"/><text x="0" y="-23" fill="${c.ink}" font-size="11" text-anchor="middle" ${mono}>N</text></g>`);
  const brand = meta.brand, bx = W - 84;
  const name = brand?.name?.trim().slice(0, 34), sub = [brand?.registration?.trim() && `Reg. ${brand.registration.trim()}`, brand?.phone?.trim()].filter(Boolean).join(" · ").slice(0, 44);
  if (name) out.push(`<text x="${bx}" y="${by + 28}" fill="${c.ink}" font-size="12" text-anchor="end" font-family="Georgia, serif">${esc(name)}</text>`);
  if (name && sub) out.push(`<text x="${bx}" y="${by + 43}" fill="${c.ink}" font-size="8.5" text-anchor="end" ${mono}>${esc(sub)}</text>`);
  out.push(`<text x="${bx}" y="${by + (name ? 60 : 40)}" fill="${c.ink}" font-size="9" text-anchor="end" ${mono}>${name ? "DRAWN WITH NIRMAAN" : "NIRMAAN"}</text>`);
  if (name && brand?.logo?.startsWith("data:image/")) out.push(`<image href="${esc(brand.logo)}" x="${bx - 250}" y="${by + 13}" width="44" height="44" preserveAspectRatio="xMidYMid meet"/>`);
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="100%" height="100%" fill="${c.paper}"/>${out.join("")}</svg>`, width: W, height: H, area };
}
