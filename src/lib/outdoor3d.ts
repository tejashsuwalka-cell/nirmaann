import * as THREE from "three";
import type { FurnitureItem } from "./layout-types";
import { FURNITURE_SIZE, OFFSET_X, OFFSET_Z } from "./geometry";
import type { Outside, RoofType, Scenery } from "./settings";

// Everything outside and on top of the house: stairs, roofs, the dressed front, gardens, roads, trees and the sky.
// Sizes are in plan px (20 px = 1 m); the caller scales the group. Nothing here is downloaded.

const mat = (color: string, roughness = 0.8, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
function put<T extends THREE.Object3D>(o: T, x: number, y: number, z: number, shadow = true) {
  o.position.set(x, y, z);
  if (o instanceof THREE.Mesh) { o.castShadow = shadow; o.receiveShadow = true; }
  return o;
}
const box = (w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0, shadow = true) => put(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m), x, y, z, shadow);
const cyl = (rt: number, rb: number, h: number, m: THREE.Material, x = 0, y = 0, z = 0, seg = 12) => put(new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m), x, y, z);
/** Many copies of one shape drawn in a single call, so a full garden costs about as much as one tree. */
function scatter(geometry: THREE.BufferGeometry, material: THREE.Material, spots: { x: number; y: number; z: number; s: number; turn?: number; sy?: number }[]) {
  const mesh = new THREE.InstancedMesh(geometry, material, spots.length), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  spots.forEach((p, i) => mesh.setMatrixAt(i, m.compose(new THREE.Vector3(p.x, p.y, p.z), q.setFromAxisAngle(up, p.turn ?? 0), new THREE.Vector3(p.s, p.s * (p.sy ?? 1), p.s))));
  mesh.castShadow = true; mesh.receiveShadow = true;
  return mesh;
}
const seeded = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/** Height of one storey's flight, floor to floor. */
export const FLIGHT = 57;
/** A straight flight climbing from its front (+z) to its back (-z), with a handrail. */
export function buildStairs(rise = FLIGHT) {
  const g = new THREE.Group(), { w, d } = FURNITURE_SIZE.stairs, steps = 12, run = d / steps, up = rise / steps;
  const tread = new THREE.MeshStandardMaterial({ color: "#b08a5c", roughness: 0.5 }), body = mat("#ebe8e2", 0.85), steel = mat("#22262a", 0.4, 0.6);
  for (let i = 0; i < steps; i++) {
    const z = d / 2 - run * (i + 0.5), top = up * (i + 1);
    g.add(box(w - 1, top - 1, run, body, 0, (top - 1) / 2, z));
    g.add(box(w, 1, run + 0.8, tread, 0, top - 0.5, z + 0.4));
  }
  const slope = Math.atan2(rise, d), length = Math.hypot(rise, d);
  for (const side of [-1, 1]) {
    const rail = box(0.9, 0.9, length, steel, side * (w / 2 - 0.8), rise / 2 + 19, 0);
    rail.rotation.x = slope; g.add(rail);
    for (let i = 1; i < steps; i += 3) g.add(box(0.6, 18, 0.6, steel, side * (w / 2 - 0.8), up * (i + 1) + 9, d / 2 - run * (i + 0.5)));
  }
  return g;
}

/** A rectangle with rectangular holes, laid flat: used for floors and roofs that stairs pass through. */
export function slabShape(minX: number, minY: number, maxX: number, maxY: number, holes: FurnitureItem[]) {
  const shape = new THREE.Shape([new THREE.Vector2(minX, minY), new THREE.Vector2(maxX, minY), new THREE.Vector2(maxX, maxY), new THREE.Vector2(minX, maxY)]);
  for (const h of holes) {
    const size = FURNITURE_SIZE[h.type], w = (size.w * h.scale) / 2 + 1, d = (size.d * h.scale) / 2, a = (h.rotation * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a);
    const corner = (lx: number, ly: number) => new THREE.Vector2(h.x - OFFSET_X + lx * cos - ly * sin, h.y - OFFSET_Z + lx * sin + ly * cos);
    const pts = [corner(-w, -d), corner(w, -d), corner(w, d), corner(-w, d)];
    if (pts.every(p => p.x > minX + 1 && p.x < maxX - 1 && p.y > minY + 1 && p.y < maxY - 1)) shape.holes.push(new THREE.Path(pts.reverse()));
  }
  return shape;
}

const roofTiles = () => mat("#9a4f3c", 0.8), thatch = () => mat("#b79a5e", 1), concrete = () => mat("#d6d3cd", 0.9);
/** The roof over a rectangle of plan (already offset to model coordinates), sitting at height `top`. */
export function buildRoof(type: RoofType, minX: number, minY: number, maxX: number, maxY: number, top: number, holes: FurnitureItem[] = []) {
  const g = new THREE.Group();
  g.userData["roof"] = true;
  const cx = (minX + maxX) / 2, cz = (minY + maxY) / 2, w = maxX - minX, d = maxY - minY;
  if (type === "flat" || type === "terrace") {
    const o = 8, slab = new THREE.Mesh(new THREE.ExtrudeGeometry(slabShape(minX - o, minY - o, maxX + o, maxY + o, type === "terrace" ? holes : []), { depth: 4, bevelEnabled: false }), type === "terrace" ? mat("#c9b8a2", 0.7) : concrete());
    slab.rotation.x = Math.PI / 2; g.add(put(slab, 0, top + 4, 0));
    const h = type === "terrace" ? 20 : 6, wall = mat("#ecebe7", 0.9), cap = mat("#cfccc6", 0.8);
    for (const [x, z, bw, bd] of [[cx, minY - o + 2, w + o * 2, 4], [cx, maxY + o - 2, w + o * 2, 4], [minX - o + 2, cz, 4, d + o * 2 - 8], [maxX + o - 2, cz, 4, d + o * 2 - 8]] as const) {
      g.add(box(bw, h, bd, wall, x, top + 4 + h / 2, z));
      if (type === "terrace") g.add(box(bw + 1.5, 1.2, bd + 1.5, cap, x, top + 4 + h + 0.6, z, false));
    }
    return g;
  }
  const o = type === "hut" ? 18 : 12, x0 = minX - o, x1 = maxX + o, z0 = minY - o, z1 = maxY + o, along = w >= d;
  const span = (along ? d : w) + o * 2, long = (along ? w : d) + o * 2, height = span * (type === "hut" ? 0.62 : type === "hip" ? 0.36 : 0.42);
  // The ridge runs the long way; a gable keeps it full length, a hip or hut draws it in from both ends.
  const inset = type === "gable" ? 0 : Math.min(long / 2, span / 2), y0 = top + 1, y1 = top + 1 + height;
  const r0 = along ? [x0 + inset, y1, cz] : [cx, y1, z0 + inset], r1 = along ? [x1 - inset, y1, cz] : [cx, y1, z1 - inset];
  const c = [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]];
  const tri = (a: number[], b: number[], cc: number[]) => [...a, ...b, ...cc];
  const quad = (a: number[], b: number[], cc: number[], dd: number[]) => [...tri(a, b, cc), ...tri(a, cc, dd)];
  const [c0, c1, c2, c3] = c as [number[], number[], number[], number[]];
  const slopes = along ? [...quad(c0, r0, r1, c1), ...quad(c2, r1, r0, c3)] : [...quad(c1, r0, r1, c2), ...quad(c3, r1, r0, c0)];
  const ends = along ? [...tri(c3, r0, c0), ...tri(c1, r1, c2)] : [...tri(c0, r0, c1), ...tri(c2, r1, c3)];
  const mesh = (points: number[], m: THREE.Material) => { const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(points, 3)); geo.computeVertexNormals(); const out = new THREE.Mesh(geo, m); out.castShadow = true; out.receiveShadow = true; (m as THREE.MeshStandardMaterial).side = THREE.DoubleSide; return out; };
  g.add(mesh(slopes, type === "hut" ? thatch() : roofTiles()));
  g.add(mesh(ends, type === "gable" ? mat("#ecebe7", 0.9) : type === "hut" ? thatch() : roofTiles()));
  g.add(box(w + o * 2, 1.4, d + o * 2, type === "hut" ? thatch() : mat("#6f3a2c", 0.8), cx, y0 - 0.2, cz));
  if (type !== "hut") { const ridge = along ? box(long - inset * 2 + 2, 2, 3, mat("#7d4031", 0.7), cx, y1 + 0.4, cz) : box(3, 2, long - inset * 2 + 2, mat("#7d4031", 0.7), cx, y1 + 0.4, cz); g.add(ridge); }
  return g;
}

export interface Entrance { /** Door centre in model coordinates. */ x: number; z: number; /** Unit direction pointing out of the house. */ nx: number; nz: number; width: number }
const DOOR_H = 44;
/** The dressed entrance. Built facing +z with the door at the origin; the caller turns it to the door. */
/** `shift` is how far the middle of the front wall lies from the door, so wide pieces sit on the wall rather than on the door. */
export function buildFront(style: Outside["front"], reach: number, height = DOOR_H + 12, storeys = 1, shift = 0) {
  const g = new THREE.Group();
  if (style === "plain") return g;
  const stone = mat("#cfcbc3", 0.85), white = mat("#f1efea", 0.7), dark = mat("#26292c", 0.5, 0.4), wood = mat("#9c7248", 0.55);
  if (style === "portico") {
    // Columns the full height of the house under a triangular pediment, on broad steps.
    const wide = Math.min(220, Math.max(120, reach * 0.4)), deep = 52, n = wide > 170 ? 6 : 4, top = height + 2;
    g.add(box(wide + 12, 3, deep, stone, 0, 0.2, 7 + deep / 2));
    for (let i = 1; i <= 3; i++) g.add(box(wide + 12 - i * 4, 1.2, 8, stone, 0, 1.2 - i * 0.9, 7 + deep + i * 6));
    for (let i = 0; i < n; i++) { const x = -wide / 2 + 8 + ((wide - 16) * i) / (n - 1); g.add(cyl(3.2, 3.8, top - 2, white, x, top / 2 + 0.7, 7 + deep - 8, 24)); g.add(box(10, 2.4, 10, white, x, 2.9, 7 + deep - 8)); g.add(box(9, 2, 9, white, x, top - 0.6, 7 + deep - 8)); }
    g.add(box(wide + 8, 7, deep + 2, white, 0, top + 3.5, 7 + deep / 2));
    const tri = new THREE.Shape(); tri.moveTo(-wide / 2 - 8, 0); tri.lineTo(wide / 2 + 8, 0); tri.lineTo(0, wide * 0.17); tri.closePath();
    g.add(put(new THREE.Mesh(new THREE.ExtrudeGeometry(tri, { depth: deep + 4, bevelEnabled: false }), white), 0, top + 7, 6));
    return g;
  }
  if (style === "balconies") {
    // A canopy over the door and a glass-railed balcony at every upper floor.
    const wide = Math.max(90, reach - 30), glass = new THREE.MeshStandardMaterial({ color: "#bcd6e2", roughness: 0.1, metalness: 0.2, transparent: true, opacity: 0.4 }), step = height / Math.max(1, storeys);
    g.add(box(110, 2.4, 44, dark, 0, DOOR_H + 9, 29));
    for (const s of [-1, 1]) g.add(box(2, DOOR_H + 9, 2, dark, s * 52, (DOOR_H + 9) / 2, 48));
    g.add(box(110, 2.4, 40, stone, 0, 0.2, 27));
    for (let i = 1; i < storeys; i++) {
      const y = step * i, out = 26 + (i % 2) * 8;
      g.add(box(wide, 3, out, stone, shift, y, 7 + out / 2));
      g.add(box(wide, 16, 0.8, glass, shift, y + 9.5, 7 + out - 1, false));
      for (const s of [-1, 1]) g.add(box(0.8, 16, out - 2, glass, shift + s * (wide / 2 - 0.4), y + 9.5, 7 + out / 2, false));
      g.add(box(wide, 1, 1.4, dark, shift, y + 18, 7 + out - 1, false));
    }
    return g;
  }
  if (style === "castle") {
    // A gatehouse: two square turrets with battlements and an arch over the door.
    const tall = Math.min(height, DOOR_H + 60) + 30, rock = mat("#a9a59c", 0.95);
    for (const s of [-1, 1]) {
      g.add(box(26, tall, 30, rock, s * 44, tall / 2, 20));
      for (const [mx, mz] of [[-9, -11], [9, -11], [-9, 11], [9, 11], [0, 11]] as const) g.add(box(7, 7, 7, rock, s * 44 + mx, tall + 3.5, 20 + mz));
      g.add(box(3, 14, 1, dark, s * 44, tall * 0.55, 35.4, false));
    }
    g.add(box(62, 16, 22, rock, 0, DOOR_H + 20, 18));
    for (const x of [-22, -7, 7, 22]) g.add(box(7, 6, 7, rock, x, DOOR_H + 31, 25));
    g.add(box(70, 2, 44, stone, 0, 0.2, 29));
    return g;
  }
  const wide = style === "veranda" ? Math.min(220, Math.max(110, reach)) : style === "porch" ? 84 : 96, deep = style === "veranda" ? 46 : 38;
  g.add(box(wide, 3, deep, stone, 0, 0.2, 7 + deep / 2));
  g.add(box(Math.min(wide, 70), 1.6, 9, stone, 0, -0.5, 7 + deep + 4.5));
  if (style === "porch") {
    for (const s of [-1, 1]) { g.add(cyl(2.6, 3, DOOR_H + 9, white, s * (wide / 2 - 6), (DOOR_H + 9) / 2 + 1.7, 7 + deep - 6, 20)); g.add(box(8, 2, 8, white, s * (wide / 2 - 6), 2.6, 7 + deep - 6)); }
    g.add(box(wide + 6, 5, deep + 4, white, 0, DOOR_H + 13.5, 7 + deep / 2));
    g.add(box(wide + 10, 1.6, deep + 8, stone, 0, DOOR_H + 16.8, 7 + deep / 2));
  } else if (style === "veranda") {
    const posts = Math.max(3, Math.round(wide / 55) + 1);
    for (let i = 0; i < posts; i++) g.add(box(3, DOOR_H + 6, 3, wood, -wide / 2 + 4 + ((wide - 8) * i) / (posts - 1), (DOOR_H + 6) / 2 + 1.7, 7 + deep - 4));
    const roof = box(wide + 10, 2, deep + 12, mat("#8c4a39", 0.8), 0, DOOR_H + 12, 7 + deep / 2 + 2);
    roof.rotation.x = 0.16; g.add(roof);
    for (const s of [-1, 1]) { const from = s * 24, to = s * (wide / 2 - 4); g.add(box(Math.abs(to - from), 1, 1, wood, (from + to) / 2, 16, 7 + deep - 4)); for (let x = from; Math.abs(x) < Math.abs(to); x += s * 6) g.add(box(0.8, 14, 0.8, wood, x, 9, 7 + deep - 4, false)); }
  } else {
    g.add(box(wide, 2.4, deep + 6, dark, 8, DOOR_H + 9, 7 + (deep + 6) / 2));
    g.add(box(2, DOOR_H + 9, 2, dark, wide / 2 + 6, (DOOR_H + 9) / 2, 7 + deep));
    for (let i = 0; i < 9; i++) g.add(box(2.2, DOOR_H + 6, 2.4, wood, -30 - i * 4.6, (DOOR_H + 6) / 2 + 1, 8.4));
    const glow = new THREE.MeshStandardMaterial({ color: "#fff1d6", emissive: "#ffd9a0", emissiveIntensity: 1.5, roughness: 0.5 });
    g.add(box(3, 7, 1.6, glow, 30, 34, 8, false));
  }
  return g;
}

/** Round corner towers with pointed roofs, and battlements along the top of the walls. `rim` is the top of the parapet, or null under a sloped roof. */
export function buildCastle(minX: number, minY: number, maxX: number, maxY: number, height: number, rim: number | null) {
  const g = new THREE.Group(), rock = mat("#a9a59c", 0.95), slate = mat("#4a566b", 0.7), dark = mat("#26292c", 0.6), r = 30, tall = height + 46;
  for (const [x, z] of [[minX, minY], [maxX, minY], [maxX, maxY], [minX, maxY]] as const) {
    g.add(cyl(r, r + 2, tall, rock, x, tall / 2, z, 28));
    g.add(cyl(r + 4, r + 1, 8, rock, x, tall + 2, z, 28));
    g.add(cyl(0, r + 6, 62, slate, x, tall + 37, z, 28));
    const ox = x === minX ? -1 : 1, oz = z === minY ? -1 : 1;
    for (let y = 40; y < tall - 10; y += 57) { const slit = box(3, 16, 1.2, dark, x + ox * r * 0.72, y, z + oz * r * 0.72, false); slit.rotation.y = Math.atan2(ox, oz); g.add(slit); }
  }
  if (rim !== null) {
    const spots: { x: number; y: number; z: number; s: number; turn?: number }[] = [];
    for (let x = minX + r + 6; x <= maxX - r - 6; x += 16) for (const z of [minY - 6, maxY + 6]) spots.push({ x, y: rim + 3.5, z, s: 1 });
    for (let z = minY + r + 6; z <= maxY - r - 6; z += 16) for (const x of [minX - 6, maxX + 6]) spots.push({ x, y: rim + 3.5, z, s: 1, turn: Math.PI / 2 });
    if (spots.length) g.add(scatter(new THREE.BoxGeometry(9, 7, 5.5), mat("#ecebe7", 0.9), spots));
  }
  return g;
}

export interface Plot { minX: number; minY: number; maxX: number; maxY: number; entrance: Entrance | null }
type TreeKind = "round" | "palm" | "pine";
/** Garden, road, path and trees around the house, on the ground at y = 0. */
export function buildGrounds(o: Outside, plot: Plot) {
  const g = new THREE.Group(), rand = seeded(23);
  const cx = (plot.minX + plot.maxX) / 2, cz = (plot.minY + plot.maxY) / 2, w = plot.maxX - plot.minX, d = plot.maxY - plot.minY;
  const e = plot.entrance, nx = e?.nx ?? 0, nz = e?.nz ?? 1, tx = -nz, tz = nx; // out of the house, and along its front
  const margin = 120, halfOut = (Math.abs(nx) * w + Math.abs(nz) * d) / 2, halfAlong = (Math.abs(tx) * w + Math.abs(tz) * d) / 2;
  const frontAt = halfOut + margin, turn = Math.atan2(nx, nz);
  /** A flat piece laid on the ground in the house's own front/side directions. */
  const lay = (along: number, out: number, sizeAlong: number, sizeOut: number, m: THREE.Material, y = 0.3, h = 0.6) => { const b = box(sizeAlong, h, sizeOut, m, cx + tx * along + nx * out, y, cz + tz * along + nz * out, false); b.rotation.y = turn; g.add(b); return b; };
  const doorAlong = e ? (e.x - cx) * tx + (e.z - cz) * tz : 0;
  if (o.garden !== "none") {
    const ground = { lawn: mat("#7fa35c", 1), flowers: mat("#7fa35c", 1), zen: mat("#d9d2c2", 1), paved: mat("#bdb7ab", 0.85) }[o.garden];
    // Kept just under the floor slab, so the garden never shows through the floor indoors.
    lay(0, 0, halfAlong * 2 + margin * 2, halfOut * 2 + margin * 2, ground, -0.5, 0.5);
    // A path from the door to the edge of the plot.
    const stone = mat(o.garden === "paved" ? "#a39c8f" : "#cbc5b8", 0.9);
    if (o.garden === "zen") for (let s = halfOut + 16; s < frontAt - 8; s += 22) lay(doorAlong + (rand() - 0.5) * 6, s, 26, 14, stone, 0.5, 0.8);
    else lay(doorAlong, halfOut + margin / 2 + 4, 30, margin - 8, stone, 0.45, 0.7);
    if (o.garden === "flowers") {
      const soil = mat("#6b4a34", 1), spots: { x: number; y: number; z: number; s: number }[][] = [[], [], []];
      for (const side of [-1, 1]) {
        const from = doorAlong + side * 26, to = side * (halfAlong - 6), len = Math.abs(to - from);
        if (len < 20) continue;
        lay((from + to) / 2, halfOut + 16, len, 16, soil, 0.7, 1.2);
        for (let i = 0; i < len / 4; i++) { const a = from + side * (2 + rand() * (len - 4)), out = halfOut + 10 + rand() * 12; spots[i % 3]?.push({ x: cx + tx * a + nx * out, y: 2.6 + rand() * 1.6, z: cz + tz * a + nz * out, s: 0.8 + rand() * 0.7 }); }
      }
      ["#e25a7a", "#f2c14e", "#f4f1ea"].forEach((colour, i) => { const list = spots[i]; if (list?.length) g.add(scatter(new THREE.IcosahedronGeometry(1.6, 0), mat(colour, 0.7), list)); });
    }
    if (o.garden === "zen") {
      const rocks = Array.from({ length: 9 }, () => { const a = (rand() - 0.5) * halfAlong * 2.6, out = halfOut + 26 + rand() * (margin - 40); return { x: cx + tx * a + nx * out, y: 2, z: cz + tz * a + nz * out, s: 2 + rand() * 4, turn: rand() * 6, sy: 0.7 }; }).filter(r => Math.abs((r.x - cx) * tx + (r.z - cz) * tz - doorAlong) > 26);
      if (rocks.length) g.add(scatter(new THREE.DodecahedronGeometry(1.6, 0), mat("#8d8a84", 0.95), rocks));
    }
    if (o.garden === "paved") for (const side of [-1, 1]) { const a = doorAlong + side * 34, out = halfOut + 14; g.add(box(12, 9, 12, mat("#8a8378", 0.9), cx + tx * a + nx * out, 4.5, cz + tz * a + nz * out)); g.add(put(new THREE.Mesh(new THREE.IcosahedronGeometry(8, 1), mat("#5d8a4e", 1)), cx + tx * a + nx * out, 14, cz + tz * a + nz * out)); }
    if (o.garden === "lawn" || o.garden === "flowers") {
      // A low hedge along the sides and back.
      const hedge = mat("#4f7a43", 1);
      lay(0, -(halfOut + margin - 5), halfAlong * 2 + margin * 2, 8, hedge, 6, 12).castShadow = true;
      for (const side of [-1, 1]) lay(side * (halfAlong + margin - 5), 0, 8, halfOut * 2 + margin * 2 - 16, hedge, 6, 12).castShadow = true;
    }
  }
  if (o.road) {
    const out = frontAt + 70, length = halfAlong * 2 + margin * 2 + 500;
    lay(0, out, length, 120, mat("#3a3c40", 0.95), 0.25, 0.5);
    for (const side of [-1, 1]) lay(0, out + side * 63, length, 6, mat("#bdbab3", 0.9), 1.2, 2.4);
    for (let a = -length / 2 + 20; a < length / 2; a += 60) lay(a, out, 30, 2.4, mat("#f1efe6", 0.8), 0.6, 0.2);
    // The path or drive carries on to the kerb.
    lay(doorAlong, frontAt + 3, 30, 14, mat("#cbc5b8", 0.9), 0.45, 0.7);
  }
  if (o.trees !== "none") {
    const kind: TreeKind = o.scenery === "beach" ? "palm" : o.scenery === "hills" ? "pine" : "round", count = o.trees === "few" ? 4 : 10;
    const spots: { x: number; y: number; z: number; s: number; turn: number }[] = [];
    for (let i = 0, tries = 0; i < count && tries < 200; tries++) {
      const along = (rand() - 0.5) * (halfAlong * 2 + margin * 2.6), out = (rand() - 0.5) * (halfOut * 2 + margin * 2.4);
      const inside = Math.abs(along) < halfAlong + 64 && Math.abs(out) < halfOut + 64, onPath = out > 0 && Math.abs(along - doorAlong) < 34, onRoad = o.road && out > frontAt - 6;
      const x = cx + tx * along + nx * out, z = cz + tz * along + nz * out;
      if (inside || onPath || onRoad || spots.some(s => Math.hypot(s.x - x, s.z - z) < 60)) continue;
      spots.push({ x, y: 0, z, s: 1.05 + rand() * 0.5, turn: rand() * 6 }); i++;
    }
    if (spots.length) {
      const trunk = new THREE.CylinderGeometry(kind === "palm" ? 2 : 2.6, kind === "palm" ? 3 : 3.6, 1, 8).translate(0, 0.5, 0), bark = mat(kind === "palm" ? "#8a6f52" : "#6b4b34", 0.95);
      const high = kind === "palm" ? 70 : kind === "pine" ? 22 : 34;
      g.add(scatter(trunk, bark, spots.map(s => ({ ...s, sy: high }))));
      const leaf = mat(kind === "pine" ? "#3f6b4a" : kind === "palm" ? "#4f8a4a" : "#5f9450", 1);
      const crown = kind === "pine" ? new THREE.ConeGeometry(17, 58, 8).translate(0, 46, 0) : kind === "palm" ? new THREE.ConeGeometry(30, 14, 7).translate(0, 72, 0) : new THREE.IcosahedronGeometry(22, 1).translate(0, 50, 0);
      g.add(scatter(crown, leaf, spots));
      if (kind === "round") g.add(scatter(new THREE.IcosahedronGeometry(15, 1).translate(11, 62, 5), leaf, spots));
    }
  }
  return g;
}

/** How each scenery lights and colours the world. Sun bearing is measured from the direction the house front faces. */
export interface Look { top: string; horizon: string; ground: string; sun: string; power: number; elevation: number; bearing: number; fill: number; hemisphere: number; exposure: number; glow: number; stars: boolean; sea: boolean; hills: boolean }
const look = (top: string, horizon: string, ground: string, sun: string, power: number, elevation: number, bearing: number, fill: number, hemisphere: number, exposure: number, glow = 0, extra: Partial<Look> = {}): Look => ({ top, horizon, ground, sun, power, elevation, bearing, fill, hemisphere, exposure, glow, stars: false, sea: false, hills: false, ...extra });
export const LOOKS: Record<Exclude<Scenery, "studio">, Look> = {
  sunrise: look("#7fa6d8", "#f7c9a8", "#a8a78c", "#ffc79a", 2.2, 9, 70, 0.3, 0.5, 1.0, 0.5),
  midday: look("#3f86d6", "#cfe4f5", "#a9ad92", "#fff6e6", 3.1, 62, 30, 0.45, 0.6, 0.98),
  sunset: look("#3d4f8a", "#ff9d5c", "#8f8672", "#ff8a45", 2.3, 7, -70, 0.25, 0.42, 1.0, 1),
  night: look("#060b1c", "#1b2646", "#2c3340", "#9db4e6", 0.5, 38, -40, 0.1, 0.16, 1.05, 2.2, { stars: true }),
  beach: look("#2f8fe0", "#d9f0fb", "#e8d7ad", "#fff3d9", 3.2, 52, 40, 0.5, 0.65, 1.0, 0, { sea: true }),
  garden: look("#5a9ae0", "#dcecf6", "#86a868", "#fff4df", 2.9, 46, 35, 0.45, 0.6, 0.98),
  hills: look("#6f9fd0", "#e6eef2", "#8d9f77", "#ffeccd", 2.6, 30, 55, 0.4, 0.55, 0.98, 0, { hills: true }),
};

/** The sky dome, sun or moon, and the far scenery for one look. Centred on the origin in metres; the caller moves it to the house. */
export function buildSky(l: Look, sunDirection: THREE.Vector3, away: THREE.Vector3) {
  const g = new THREE.Group();
  const canvas = document.createElement("canvas"); canvas.width = 4; canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (ctx) { const grad = ctx.createLinearGradient(0, 0, 0, 256); grad.addColorStop(0, l.top); grad.addColorStop(0.46, l.horizon); grad.addColorStop(0.5, l.horizon); grad.addColorStop(1, l.ground); ctx.fillStyle = grad; ctx.fillRect(0, 0, 4, 256); }
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
  g.add(new THREE.Mesh(new THREE.SphereGeometry(420, 32, 24), new THREE.MeshBasicMaterial({ map: texture, side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false })));
  const disc = new THREE.Mesh(new THREE.CircleGeometry(l.stars ? 9 : 14, 32), new THREE.MeshBasicMaterial({ color: l.stars ? "#eef2ff" : l.sun, toneMapped: false, fog: false }));
  disc.position.copy(sunDirection).multiplyScalar(400); disc.lookAt(0, 0, 0); g.add(disc);
  const rand = seeded(5);
  if (l.stars) {
    const pts: number[] = [];
    for (let i = 0; i < 500; i++) { const a = rand() * Math.PI * 2, e = 0.08 + rand() * 1.4; pts.push(Math.cos(a) * Math.cos(e) * 410, Math.sin(e) * 410, Math.sin(a) * Math.cos(e) * 410); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    g.add(new THREE.Points(geo, new THREE.PointsMaterial({ color: "#ffffff", size: 1.6, sizeAttenuation: false, fog: false })));
  }
  if (l.sea) {
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(900, 420), new THREE.MeshStandardMaterial({ color: "#2f8fb5", roughness: 0.18, metalness: 0.25 }));
    sea.rotation.x = -Math.PI / 2; sea.position.copy(away).multiplyScalar(232); sea.position.y = -0.12; sea.rotation.z = -Math.atan2(away.x, away.z); g.add(sea);
    const foam = new THREE.Mesh(new THREE.PlaneGeometry(900, 2.2), new THREE.MeshBasicMaterial({ color: "#f4fbff", toneMapped: false }));
    foam.rotation.x = -Math.PI / 2; foam.position.copy(away).multiplyScalar(22.5); foam.position.y = -0.1; foam.rotation.z = sea.rotation.z; g.add(foam);
  }
  if (l.hills) {
    const spots = Array.from({ length: 22 }, (_, i) => { const a = (i / 22) * Math.PI * 2 + rand() * 0.2, r = 150 + rand() * 90; return { x: Math.cos(a) * r, y: -2, z: Math.sin(a) * r, s: 32 + rand() * 46, sy: 0.45 + rand() * 0.4, turn: rand() * 6 }; });
    const hills = scatter(new THREE.ConeGeometry(1.4, 1, 7).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ color: "#6f8f6a", roughness: 1, flatShading: true }), spots);
    hills.castShadow = false; g.add(hills);
  }
  return g;
}
