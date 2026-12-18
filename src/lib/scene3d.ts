import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { Door, FurnitureItem, Layout, WindowItem } from "./layout-types";
import { FURNITURE_SIZE, GRID_SIZE, OFFSET_X, OFFSET_Z, nearestWall } from "./geometry";
import { windowBounds } from './window-geometry';
import { isCurved, wallPoints } from './arcs';
import type { SunPosition } from './sun';
import { doorMirror } from './door-geometry';
import { storeyElevations } from './storey-geometry';
import { canStand, detectRooms } from './rooms';
import { mainEntrance } from './rules';
import { DEFAULT_OUTSIDE, type Outside } from './settings';
import { LOOKS, buildCastle, buildFront, buildGrounds, buildRoof, buildSky, buildStairs, slabShape, type Entrance } from './outdoor3d';

export type MaterialPreset = "oak" | "concrete" | "glass" | "sage" | "brick" | "plaster";
export type FloorPreset = "oak" | "walnut" | "tile" | "terrazzo";
export const FLOOR_PRESETS: Record<FloorPreset, { label: string }> = {
  oak: { label: "Natural oak" }, walnut: { label: "Walnut planks" }, tile: { label: "Stone tiles" }, terrazzo: { label: "Terrazzo" },
};
function surfaceColor(token: string) {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new THREE.Color();
  ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue(token).trim();
  ctx.fillRect(0, 0, 1, 1);
  const pixel = ctx.getImageData(0, 0, 1, 1).data;
  return new THREE.Color().setRGB((pixel[0] ?? 0) / 255, (pixel[1] ?? 0) / 255, (pixel[2] ?? 0) / 255, THREE.SRGBColorSpace);
}
export const MATERIAL_PRESETS: Record<MaterialPreset, { label: string; color: string; metalness: number; roughness: number; transmission: number; ior?: number }> = {
  oak: { label: "Minimal White (Oak)", color: "#f4f2ee", metalness: 0, roughness: 0.88, transmission: 0 },
  concrete: { label: "Polished Concrete", color: "#c9cbcc", metalness: 0.05, roughness: 0.62, transmission: 0 },
  glass: { label: "Architectural Glass", color: "#93c5fd", metalness: 0.1, roughness: 0.1, transmission: 0.85, ior: 1.5 },
  sage: { label: "Sage paint", color: "", metalness: 0, roughness: 0.85, transmission: 0 },
  brick: { label: "Terracotta brick", color: "", metalness: 0, roughness: 0.95, transmission: 0 },
  plaster: { label: "Soft plaster", color: "", metalness: 0, roughness: 0.9, transmission: 0 },
};

const WALL_H = 56;
const DOOR_H = 44;
const PX = 1 / GRID_SIZE;

// Surface detail is painted once into small canvases and reused by every model, so nothing is downloaded.
type Paint = (ctx: CanvasRenderingContext2D, size: number, rand: () => number) => void;
const sharedTextures = new Map<string, THREE.CanvasTexture>();
function surface(key: string, size: number, paint: Paint, repeat = 1, colour = true) {
  const hit = sharedTextures.get(key);
  if (hit) return hit;
  const canvas = document.createElement("canvas"); canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  if (ctx) paint(ctx, size, rand);
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); t.anisotropy = 4;
  if (colour) t.colorSpace = THREE.SRGBColorSpace;
  t.userData["shared"] = true;
  sharedTextures.set(key, t);
  return t;
}
const speckle: Paint = (ctx, size, rand) => {
  const img = ctx.createImageData(size, size);
  for (let i = 0; i < img.data.length; i += 4) { const v = 150 + rand() * 90; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255; }
  ctx.putImageData(img, 0, 0);
};
const weave: Paint = (ctx, size, rand) => {
  for (let y = 0; y < size; y += 4) for (let x = 0; x < size; x += 4) {
    const v = ((x + y) / 4) % 2 ? 150 : 205; const n = v + rand() * 40 - 20;
    ctx.fillStyle = `rgb(${n},${n},${n})`; ctx.fillRect(x, y, 4, 4);
  }
};
const woodGrain: Paint = (ctx, size, rand) => {
  ctx.fillStyle = "#f3f0ec"; ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 90; i++) {
    const y = rand() * size, h = 0.6 + rand() * 2.2;
    ctx.fillStyle = `rgba(70,45,25,${0.04 + rand() * 0.12})`;
    ctx.fillRect(0, y, size, h);
  }
  for (let i = 0; i < 5; i++) { ctx.strokeStyle = "rgba(60,38,20,0.12)"; ctx.lineWidth = 1.2; ctx.beginPath(); const y = rand() * size; ctx.moveTo(0, y); ctx.bezierCurveTo(size / 3, y + 9, size * 0.66, y - 9, size, y); ctx.stroke(); }
};
const brickwork: Paint = (ctx, size, rand) => {
  ctx.fillStyle = "#cfc6b8"; ctx.fillRect(0, 0, size, size);
  const bw = size / 4, bh = size / 12;
  for (let r = 0; r < 12; r++) for (let c = -1; c < 4; c++) {
    const l = 44 + rand() * 12, s = 42 + rand() * 14, h = 14 + rand() * 8;
    ctx.fillStyle = `hsl(${h},${s}%,${l}%)`;
    ctx.fillRect(c * bw + (r % 2) * bw / 2 + 1.5, r * bh + 1.5, bw - 3, bh - 3);
  }
  for (let i = 0; i < 900; i++) { ctx.fillStyle = `rgba(40,20,10,${rand() * 0.1})`; ctx.fillRect(rand() * size, rand() * size, 2, 2); }
};
const fabricBump = () => surface("weave", 128, weave, 7, false);
const plasterBump = () => surface("speckle", 128, speckle, 1, false);
const woodMap = () => surface("wood", 256, woodGrain, 1);

const std = (color: string, roughness = 0.6, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
const cloth = (color: string) => new THREE.MeshStandardMaterial({ color, roughness: 0.96, bumpMap: fabricBump(), bumpScale: 1.4 });
const timber = (color: string, roughness = 0.5) => new THREE.MeshStandardMaterial({ color, roughness, map: woodMap() });

function lit<T extends THREE.Mesh>(m: T, x: number, y: number, z: number) {
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
  return m;
}
const box = (w: number, h: number, d: number, mat: THREE.Material, x = 0, y = 0, z = 0) => lit(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat), x, y, z);
/** A box with softened edges, for upholstery and anything a hand would touch. */
const soft = (w: number, h: number, d: number, mat: THREE.Material, x = 0, y = 0, z = 0, r = 1) =>
  lit(new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.01, h / 2.01, d / 2.01)), mat), x, y, z);
const cyl = (rt: number, rb: number, h: number, mat: THREE.Material, x = 0, y = 0, z = 0, seg = 24) => lit(new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat), x, y, z);
/** A wall block whose surface pattern keeps its real size and lines up along the wall. */
function wallBox(w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, along = 0, up = 0) {
  const g = new THREE.BoxGeometry(w, h, d), uv = g.getAttribute("uv"), TILE = 20;
  const faces: [number, number][] = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let i = 0; i < uv.count; i++) {
    const [a, b] = faces[i >> 2] ?? [w, h];
    uv.setXY(i, (along + uv.getX(i) * a) / TILE, (up + uv.getY(i) * b) / TILE);
  }
  return lit(new THREE.Mesh(g, mat), x, y, z);
}

function wallMaterial(p: MaterialPreset) {
  const c = MATERIAL_PRESETS[p];
  if (c.transmission > 0) return new THREE.MeshPhysicalMaterial({ color: c.color, metalness: c.metalness, roughness: c.roughness, transmission: c.transmission, ior: c.ior ?? 1.5, thickness: 4, transparent: true, opacity: 0.92 });
  if (p === "brick") return new THREE.MeshStandardMaterial({ map: surface("brick", 256, brickwork), roughness: c.roughness, bumpMap: plasterBump(), bumpScale: 0.6 });
  return new THREE.MeshStandardMaterial({ color: c.color || surfaceColor(`--surface-wall-${p}`), metalness: c.metalness, roughness: c.roughness, bumpMap: plasterBump(), bumpScale: p === "concrete" ? 0.25 : 0.45 });
}

function buildSofa() {
  const g = new THREE.Group();
  const { w, d } = FURNITURE_SIZE.sofa;
  const fabric = cloth("#aaa399"), cushion = cloth("#bdb6ab"), accent = cloth("#6f7c73"), leg = std("#1d1d1f", 0.4, 0.6);
  for (const [x, z] of [[-w / 2 + 2.5, -d / 2 + 2.5], [w / 2 - 2.5, -d / 2 + 2.5], [-w / 2 + 2.5, d / 2 - 2.5], [w / 2 - 2.5, d / 2 - 2.5]] as const) g.add(cyl(0.45, 0.35, 2.6, leg, x, 1.3, z, 10));
  g.add(soft(w, 3.6, d, fabric, 0, 4.3, 0, 1.2));
  g.add(soft(w - 7, 9.5, 3.6, fabric, 0, 10.4, -d / 2 + 1.8, 1.5));
  for (const s of [-1, 1]) g.add(soft(3.9, 8.6, d, fabric, s * (w / 2 - 1.95), 7, 0, 1.7));
  const cw = (w - 8) / 3;
  for (let i = 0; i < 3; i++) {
    const x = -w / 2 + 4 + cw / 2 + i * cw;
    g.add(soft(cw - 0.3, 3.3, d - 5.6, cushion, x, 7.5, 1.7, 1.3));
    const back = soft(cw - 0.6, 7.2, 2.8, cushion, x, 12.2, -d / 2 + 4.9, 1.3);
    back.rotation.x = -0.14;
    g.add(back);
  }
  const pillow = soft(5.6, 5.6, 2, accent, -w / 2 + 7.4, 11.6, -d / 2 + 7.6, 0.9);
  pillow.rotation.set(-0.3, 0.35, 0.1);
  g.add(pillow);
  return g;
}
function buildBed() {
  const g = new THREE.Group();
  const { w, d } = FURNITURE_SIZE.bed;
  const wood = timber("#b08a62"), linen = cloth("#e4dfd5"), white = cloth("#f5f3ef"), head = cloth("#8f8b84"), throwMat = cloth("#7c867d");
  for (const [x, z] of [[-w / 2 + 1.5, -d / 2 + 1.5], [w / 2 - 1.5, -d / 2 + 1.5], [-w / 2 + 1.5, d / 2 - 1.5], [w / 2 - 1.5, d / 2 - 1.5]] as const) g.add(box(1.6, 2.6, 1.6, wood, x, 1.3, z));
  g.add(box(w, 2.6, d, wood, 0, 3.8, 0));
  g.add(soft(w + 1, 17, 2.4, head, 0, 10.6, -d / 2 + 1.2, 1.1));
  g.add(soft(w - 1.6, 4.6, d - 3.8, white, 0, 7.3, 1, 1.5));
  g.add(soft(w - 1, 1.9, d * 0.62, linen, 0, 9.6, d / 2 - d * 0.31 - 0.6, 0.9));
  g.add(soft(w - 0.7, 1, 7.5, throwMat, 0, 10.5, d / 2 - 6.5, 0.45));
  for (const s of [-1, 1]) {
    const pillow = soft(w / 2 - 3.2, 2.7, 7.2, white, s * w / 4, 10.5, -d / 2 + 7.4, 1.3);
    pillow.rotation.x = -0.16;
    g.add(pillow);
  }
  return g;
}
function buildPlant() {
  const g = new THREE.Group();
  const pot = std("#e7e3dc", 0.55), soil = std("#2d241c", 1), stem = std("#5a4632", 0.8);
  const greens = [std("#35603a", 0.55), std("#4c7a45", 0.6), std("#2c5233", 0.5)];
  g.add(cyl(4.6, 3.3, 8.4, pot, 0, 4.2, 0, 32));
  g.add(cyl(4.75, 4.6, 0.7, pot, 0, 8.3, 0, 32));
  g.add(cyl(4.1, 4.1, 0.3, soil, 0, 8.5, 0, 24));
  g.add(cyl(0.3, 0.5, 15, stem, 0, 15.5, 0, 8));
  const leaf = new THREE.SphereGeometry(1, 10, 6);
  for (let i = 0; i < 17; i++) {
    const a = i * 2.399, tier = i / 16, reach = 1.4 + (1 - tier) * 4.6;
    const m = lit(new THREE.Mesh(leaf, greens[i % 3] ?? stem), Math.cos(a) * reach, 11 + tier * 13.5, Math.sin(a) * reach);
    m.scale.set(1.5 + (1 - tier) * 0.9, 0.14, 3 + (1 - tier) * 1.6);
    m.rotation.set(-0.15 - tier * 0.85, Math.PI / 2 - a, 0, "YXZ");
    g.add(m);
  }
  return g;
}
function buildTv() {
  const g = new THREE.Group();
  const { w, d } = FURNITURE_SIZE.tv_unit;
  const cab = timber("#6b4a33"), metal = std("#1a1b1d", 0.35, 0.7);
  for (const [x, z] of [[-w / 2 + 2, -d / 2 + 1.8], [w / 2 - 2, -d / 2 + 1.8], [-w / 2 + 2, d / 2 - 1.8], [w / 2 - 2, d / 2 - 1.8]] as const) g.add(cyl(0.4, 0.3, 3, metal, x, 1.5, z, 10));
  g.add(soft(w, 6.2, d - 1, cab, 0, 6.1, 0, 0.35));
  for (const x of [-w / 3, 0, w / 3]) g.add(box(0.12, 5.4, 0.1, metal, x + w / 6, 6.1, (d - 1) / 2));
  const sw = w * 0.86, sh = sw * 0.5625;
  g.add(soft(9, 0.4, 4, metal, 0, 9.4, -1, 0.15));
  g.add(box(1.4, 1.4, 0.6, metal, 0, 10.2, -1.2));
  g.add(soft(sw, sh, 0.7, metal, 0, 10.8 + sh / 2, -1, 0.25));
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(sw - 0.6, sh - 0.6), new THREE.MeshStandardMaterial({ color: "#06080b", roughness: 0.08, metalness: 0.85 }));
  screen.position.set(0, 10.8 + sh / 2, -0.63);
  g.add(screen);
  return g;
}
/** A saloon car seen as a real object: painted body, dark glass, wheels and lamps. The nose points along +x. */
function buildCar() {
  const g = new THREE.Group();
  const { d: W } = FURNITURE_SIZE.car;
  const paint = new THREE.MeshPhysicalMaterial({ color: "#7d858c", metalness: 0.55, roughness: 0.42, clearcoat: 0.8, clearcoatRoughness: 0.15 });
  const glass = std("#1b242b", 0.1, 0.6), tyre = std("#141516", 0.92), rim = std("#c8cbcf", 0.28, 1), dark = std("#17181a", 0.7, 0.2);
  const extrude = (points: [number, number][], width: number, bevel: number, mat: THREE.Material) => {
    const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
    const geo = new THREE.ExtrudeGeometry(shape, { depth: width - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.7, bevelSegments: 3, curveSegments: 4 });
    geo.translate(0, 0, -(width - bevel * 2) / 2);
    return lit(new THREE.Mesh(geo, mat), 0, 0, 0);
  };
  g.add(extrude([[-40, 6.5], [40, 6.5], [42, 7.6], [42.8, 10], [42.4, 12.4], [40, 14], [34, 15.2], [24, 16.3], [15, 17], [-29, 17.4], [-36, 17], [-40.6, 15.8], [-42.4, 13.4], [-42.8, 10.5], [-42, 7.8]], W, 2.2, paint));
  g.add(extrude([[15, 17.2], [9.5, 22.6], [5.5, 25.6], [2, 26.6], [-17, 26.6], [-21, 25.8], [-26.5, 22], [-31, 17.6]], W - 7, 1.2, glass));
  g.add(soft(23, 1.4, W - 8.4, paint, -7.5, 27.2, 0, 0.7));
  g.add(box(1.5, 9.4, W - 5.6, paint, -8.5, 22, 0));
  for (const x of [-27, 27]) for (const s of [-1, 1]) {
    const z = s * (W / 2 - 1.7);
    const arch = cyl(7.5, 7.5, 0.3, dark, x, 7.2, s * (W / 2 - 0.02), 28); arch.rotation.x = Math.PI / 2; g.add(arch);
    const wheel = cyl(6.3, 6.3, 4.6, tyre, x, 6.3, z, 28); wheel.rotation.x = Math.PI / 2; g.add(wheel);
    const hub = cyl(3.9, 3.9, 4.8, rim, x, 6.3, z, 20); hub.rotation.x = Math.PI / 2; g.add(hub);
  }
  const lamp = new THREE.MeshStandardMaterial({ color: "#f6f3ea", emissive: "#fff3d6", emissiveIntensity: 0.5, roughness: 0.2 });
  const tail = new THREE.MeshStandardMaterial({ color: "#7a1418", emissive: "#a01318", emissiveIntensity: 0.45, roughness: 0.3 });
  for (const s of [-1, 1]) {
    g.add(soft(1.4, 2, 7, lamp, 43.4, 11.6, s * 10.6, 0.5));
    g.add(soft(1.4, 2.2, 7.5, tail, -43.4, 13.2, s * 10.4, 0.5));
    g.add(soft(1.8, 1.5, 2.8, paint, 11, 18.4, s * (W / 2 + 0.9), 0.5));
  }
  g.add(box(0.6, 2.4, 15, dark, 43.9, 8.8, 0));
  return g;
}
const ceramic = () => std("#f4f3f0", 0.22);
const blackMetal = () => std("#1b1c1e", 0.4, 0.65);
function buildRug() {
  const g = new THREE.Group();
  const { w, d } = FURNITURE_SIZE.rug;
  const outer = soft(w, 0.5, d, cloth("#b3aa9b"), 0, 0.36, 0, 0.24), inner = soft(w - 8, 0.5, d - 8, cloth("#cfc8bb"), 0, 0.5, 0, 0.24);
  outer.castShadow = inner.castShadow = false;
  g.add(outer, inner);
  return g;
}
/** A dining chair facing +z. */
function chair(seat: THREE.Material, leg: THREE.Material) {
  const c = new THREE.Group();
  c.add(soft(7.4, 1.6, 7.4, seat, 0, 9, 0, 0.7));
  const back = soft(7.4, 9, 1.3, seat, 0, 14.6, -3.3, 0.6);
  back.rotation.x = -0.1;
  c.add(back);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) c.add(cyl(0.32, 0.26, 8.4, leg, sx * 3, 4.2, sz * 3, 8));
  return c;
}
function buildDining() {
  const g = new THREE.Group();
  const { w, d } = FURNITURE_SIZE.dining;
  const oak = timber("#b8946a", 0.45), fabric = cloth("#8d8a82"), leg = blackMetal();
  g.add(soft(32, 1.3, 18, oak, 0, 15, 0, 0.5));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(box(1.5, 14.4, 1.5, oak, sx * 14, 7.2, sz * 7));
  const seats: [number, number, number][] = [[-7, -d / 2 + 4, 0], [7, -d / 2 + 4, 0], [-7, d / 2 - 4, Math.PI], [7, d / 2 - 4, Math.PI], [-w / 2 + 4, 0, Math.PI / 2], [w / 2 - 4, 0, -Math.PI / 2]];
  for (const [x, z, turn] of seats) { const c = chair(fabric, leg); c.position.set(x, 0, z); c.rotation.y = turn; g.add(c); }
  g.add(cyl(3.2, 1.8, 1.6, ceramic(), 0, 16.4, 0, 24));
  return g;
}
function buildKitchen() {
  const g = new THREE.Group();
  const { w, d } = FURNITURE_SIZE.kitchen;
  const front = std("#e6e2da", 0.6), stone = std("#2a2c2e", 0.3, 0.1), steel = std("#c9ccd0", 0.25, 1), dark = std("#101113", 0.12, 0.6);
  g.add(box(w - 1, 2, d - 2.5, dark, 0, 1, -0.6));
  g.add(box(w, 15, d - 1, front, 0, 9.5, 0));
  g.add(soft(w + 0.8, 1.3, d + 0.6, stone, 0, 17.6, 0.2, 0.3));
  const doors = 5, dw = w / doors;
  for (let i = 1; i < doors; i++) g.add(box(0.18, 14.2, 0.2, dark, -w / 2 + i * dw, 9.5, (d - 1) / 2));
  for (let i = 0; i < doors; i++) g.add(box(dw * 0.5, 0.35, 0.5, steel, -w / 2 + (i + 0.5) * dw, 15.6, (d - 1) / 2 + 0.3));
  g.add(box(12, 0.5, 7, steel, -w / 2 + 14, 18.1, 0.6));
  g.add(box(10.6, 0.7, 5.6, dark, -w / 2 + 14, 18.2, 0.6));
  g.add(cyl(0.35, 0.35, 5, steel, -w / 2 + 14, 20.6, -3.6, 10));
  const spout = cyl(0.3, 0.3, 3.4, steel, -w / 2 + 14, 23, -2, 10); spout.rotation.x = Math.PI / 2; g.add(spout);
  g.add(box(12, 0.25, 9.5, dark, w / 2 - 14, 18.3, 0.2));
  for (const [x, z] of [[-3, -2.4], [3, -2.4], [-3, 2.6], [3, 2.6]] as const) g.add(cyl(1.7, 1.7, 0.12, std("#3a3c3f", 0.3, 0.5), w / 2 - 14 + x, 18.46, z + 0.2, 20));
  return g;
}
function buildWardrobe() {
  const g = new THREE.Group();
  const { w, d } = FURNITURE_SIZE.wardrobe;
  const body = timber("#c9baa3", 0.55), gap = std("#3b342c", 0.8), steel = std("#c9ccd0", 0.28, 1);
  g.add(box(w - 1, 1.6, d - 2, gap, 0, 0.8, -0.5));
  g.add(soft(w, 42.4, d, body, 0, 22.8, 0, 0.3));
  for (const x of [-w / 4, 0, w / 4]) g.add(box(0.2, 41.6, 0.2, gap, x, 22.8, d / 2));
  for (const x of [-w / 4 - 1.6, -1.6, 1.6, w / 4 + 1.6]) g.add(cyl(0.3, 0.3, 7, steel, x, 22, d / 2 + 0.5, 8));
  return g;
}
function buildLamp() {
  const g = new THREE.Group();
  const metal = blackMetal();
  g.add(cyl(2.6, 2.8, 0.6, metal, 0, 0.3, 0, 24));
  g.add(cyl(0.25, 0.25, 27, metal, 0, 14, 0, 8));
  const shade = new THREE.Mesh(new THREE.CylinderGeometry(2.9, 4, 6, 24, 1, true), new THREE.MeshStandardMaterial({ color: "#f1e6d2", emissive: "#ffd39a", emissiveIntensity: 0.85, roughness: 0.9, side: THREE.DoubleSide }));
  shade.position.y = 29;
  g.add(shade);
  g.userData["glow"] = 29;
  return g;
}
function buildArmchair() {
  const g = new THREE.Group();
  const { w, d } = FURNITURE_SIZE.armchair;
  const fabric = cloth("#8a8f88"), cushion = cloth("#9ea39b"), leg = std("#6b4a33", 0.5);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(cyl(0.5, 0.35, 3, leg, sx * (w / 2 - 2), 1.5, sz * (d / 2 - 2), 10));
  g.add(soft(w, 3.4, d, fabric, 0, 4.6, 0, 1.2));
  g.add(soft(w - 6, 9, 3.6, fabric, 0, 10.2, -d / 2 + 1.8, 1.5));
  for (const s of [-1, 1]) g.add(soft(3.4, 7.4, d, fabric, s * (w / 2 - 1.7), 7.4, 0, 1.5));
  g.add(soft(w - 7.4, 3.2, d - 5, cushion, 0, 7.6, 1.6, 1.3));
  const back = soft(w - 7.6, 7, 2.6, cushion, 0, 12, -d / 2 + 4.8, 1.2); back.rotation.x = -0.16; g.add(back);
  return g;
}
function buildCoffeeTable() {
  const g = new THREE.Group();
  const { w, d } = FURNITURE_SIZE.coffee_table;
  const top = timber("#6b4a33", 0.4), leg = blackMetal();
  g.add(soft(w, 1.1, d, top, 0, 7.6, 0, 0.4));
  g.add(soft(w - 3, 0.6, d - 3, top, 0, 3, 0, 0.25));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(box(0.6, 7.2, 0.6, leg, sx * (w / 2 - 1.2), 3.6, sz * (d / 2 - 1.2)));
  g.add(soft(5.5, 0.7, 4, std("#d9d4ca", 0.8), -4, 8.5, 0.5, 0.2));
  g.add(soft(4.8, 0.6, 3.6, std("#5f6b66", 0.8), -4.2, 9.15, 0.4, 0.2));
  g.add(cyl(1, 1.5, 3.4, ceramic(), 5, 9.85, -1, 20));
  return g;
}
function buildDesk() {
  const g = new THREE.Group();
  const { w, d } = FURNITURE_SIZE.desk;
  const oak = timber("#b8946a", 0.45), leg = blackMetal(), fabric = cloth("#4b4f52"), dark = std("#0c0d0f", 0.15, 0.7);
  const z = -d / 2 + 6;
  g.add(soft(w, 1.1, 12, oak, 0, 14.6, z, 0.4));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(box(0.8, 14, 0.8, leg, sx * (w / 2 - 1.4), 7, z + sz * 4.6));
  g.add(box(7, 0.25, 4.8, std("#b9bcc0", 0.35, 0.9), 0, 15.3, z + 1));
  const screen = box(7, 4.6, 0.2, dark, 0, 17.5, z - 1.9); screen.rotation.x = -0.2; g.add(screen);
  // Task chair, turned toward the desk.
  const cz = d / 2 - 5.5;
  g.add(cyl(3.6, 3.6, 0.5, leg, 0, 0.9, cz, 5));
  g.add(cyl(0.45, 0.45, 7.6, leg, 0, 4.6, cz, 10));
  g.add(soft(8, 1.6, 8, fabric, 0, 9.2, cz, 0.7));
  const back = soft(7.6, 8.6, 1.3, fabric, 0, 15, cz + 3.6, 0.6); back.rotation.x = 0.12; g.add(back);
  return g;
}
function buildToilet() {
  const g = new THREE.Group();
  const { d } = FURNITURE_SIZE.toilet;
  const white = ceramic();
  g.add(soft(8, 7.4, 3.8, white, 0, 12.2, -d / 2 + 1.9, 0.6));
  g.add(soft(8.3, 0.6, 4.1, white, 0, 16.1, -d / 2 + 1.9, 0.25));
  const bowl = cyl(3.7, 2.7, 8, white, 0, 4, 1.4, 28); bowl.scale.z = 1.3; g.add(bowl);
  const seat = cyl(3.9, 3.9, 0.7, white, 0, 8.3, 1.4, 28); seat.scale.z = 1.3; g.add(seat);
  g.add(cyl(0.7, 0.7, 0.3, std("#c9ccd0", 0.25, 1), 0, 16.5, -d / 2 + 1.9, 16));
  return g;
}
function buildBasin() {
  const g = new THREE.Group();
  const { w, d } = FURNITURE_SIZE.basin;
  const wood = timber("#8a6a4c", 0.5), top = std("#eeece7", 0.3), steel = std("#c9ccd0", 0.25, 1);
  g.add(soft(w, 10, d - 0.6, wood, 0, 11, 0, 0.3));
  g.add(box(0.15, 9.2, 0.2, std("#3b2d20", 0.8), 0, 11, (d - 0.6) / 2));
  g.add(soft(w + 0.6, 0.9, d + 0.4, top, 0, 16.5, 0.1, 0.25));
  const bowl = cyl(3.9, 2.9, 2.4, ceramic(), 0, 18.1, 0.6, 28); bowl.scale.z = 0.8; g.add(bowl);
  g.add(cyl(0.3, 0.3, 4.2, steel, 0, 19, -3.4, 10));
  const spout = cyl(0.26, 0.26, 2.6, steel, 0, 21, -2.2, 10); spout.rotation.x = Math.PI / 2; g.add(spout);
  const mirror = new THREE.Mesh(new THREE.BoxGeometry(w - 3, 15, 0.3), new THREE.MeshStandardMaterial({ color: "#dfe6ea", roughness: 0.04, metalness: 1 }));
  mirror.position.set(0, 33, -d / 2 + 0.2);
  g.add(mirror);
  g.add(box(w - 2.4, 15.6, 0.2, blackMetal(), 0, 33, -d / 2 + 0.05));
  return g;
}
const FURN_BUILDERS = { sofa: buildSofa, bed: buildBed, plant: buildPlant, tv_unit: buildTv, car: buildCar, rug: buildRug, dining: buildDining, kitchen: buildKitchen, wardrobe: buildWardrobe, lamp: buildLamp, armchair: buildArmchair, coffee_table: buildCoffeeTable, desk: buildDesk, toilet: buildToilet, basin: buildBasin, stairs: () => buildStairs() };

function doorFrame(g: THREE.Group, w: number, T: number) {
  const trim = std("#efede8", 0.5);
  g.add(box(2, DOOR_H + 2, T + 2, trim, -w / 2 - 1, (DOOR_H + 2) / 2, 0));
  g.add(box(2, DOOR_H + 2, T + 2, trim, w / 2 + 1, (DOOR_H + 2) / 2, 0));
  g.add(box(w + 4, 2, T + 2, trim, 0, DOOR_H + 1, 0));
}
function buildDoor(door: Door, T: number) {
  const g = new THREE.Group();
  const w = door.width;
  g.scale.x = doorMirror(door.swing);
  const oak = timber("#a67c52", 0.5), inset = timber("#96704a", 0.55);
  const steel = new THREE.MeshStandardMaterial({ color: "#c9ccd0", metalness: 1, roughness: 0.28 });
  doorFrame(g, w, T);
  // The leaf hangs on its hinge edge so it can stand open while someone walks through.
  const leaf = new THREE.Group();
  leaf.position.x = -w / 2; leaf.userData["leaf"] = true;
  leaf.add(box(w - 0.6, DOOR_H - 0.4, 2, oak, w / 2, DOOR_H / 2, 0));
  leaf.add(box(w * 0.7, 15, 2.5, inset, w / 2, 12, 0));
  leaf.add(box(w * 0.7, 15, 2.5, inset, w / 2, 31, 0));
  for (const s of [1, -1]) {
    const lever = cyl(0.4, 0.4, 5, steel, w - 6, 22, s * 2.2, 10);
    lever.rotation.z = Math.PI / 2;
    leaf.add(lever);
    leaf.add(cyl(1, 1, 0.6, steel, w - 4, 22, s * 1.4, 12).rotateX(Math.PI / 2));
  }
  g.add(leaf);
  return g;
}
/** A sectional overhead garage door: four ribbed panels, a row of small lights in the top one. */
function buildGarageDoor(door: Door, T: number) {
  const g = new THREE.Group();
  const w = door.width, ph = DOOR_H / 4;
  const panel = std("#4a4f55", 0.5, 0.35), rib = std("#3d4247", 0.5, 0.35), glass = std("#0f151a", 0.08, 0.85), steel = std("#c9ccd0", 0.28, 1);
  doorFrame(g, w, T);
  for (let i = 0; i < 4; i++) {
    g.add(box(w - 0.6, ph - 0.5, 1.6, panel, 0, ph * (i + 0.5), 0));
    if (i < 3) g.add(box(w - 2.4, 0.5, 2, rib, 0, ph * (i + 0.5), 0));
  }
  const lights = Math.max(2, Math.round(w / 14)), lw = (w - 4) / lights;
  for (let i = 0; i < lights; i++) g.add(box(lw - 2, ph * 0.48, 2, glass, -w / 2 + 2 + lw * (i + 0.5), ph * 3.5, 0));
  g.add(box(6, 0.7, 2.6, steel, 0, ph * 0.45, 0));
  return g;
}
function buildWindow(win: WindowItem, T: number, wallHeight = WALL_H) {
  const g = new THREE.Group();
  const { sill, top, height: h } = windowBounds(win, wallHeight);
  const w = Math.max(4, win.width);
  const stone = std("#d8d5cf", 0.85), frame = std("#23272b", 0.45, 0.4);
  // Plain see-through glass that mirrors the room light: it needs no second drawing pass, so turning stays smooth.
  const glass = new THREE.MeshStandardMaterial({ name: "glass", color: "#cfe1ea", emissive: "#ffd9a0", emissiveIntensity: 0, roughness: 0.04, metalness: 0.2, transparent: true, opacity: 0.3, depthWrite: false });
  g.add(box(w + 6, 2, T + 6, stone, 0, sill - 1, 0));
  g.add(box(w, 1.6, T, frame, 0, top - 0.8, 0));
  g.add(box(w, 1.2, T, frame, 0, sill + 0.6, 0));
  g.add(box(1.6, h, T, frame, -w / 2 + 0.8, sill + h / 2, 0));
  g.add(box(1.6, h, T, frame, w / 2 - 0.8, sill + h / 2, 0));
  const pane = new THREE.Mesh(new THREE.BoxGeometry(w - 3, h - 2.6, 0.6), glass);
  pane.position.set(0, sill + h / 2, 0);
  g.add(pane);
  g.add(box(0.8, h - 2, 1.2, frame, 0, sill + h / 2, 0));
  g.add(box(w - 2, 0.8, 1.2, frame, 0, sill + h / 2, 0));
  return g;
}

function patternedFloor(preset: "tile" | "terrazzo") {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const css = getComputedStyle(document.documentElement);
    ctx.fillStyle = css.getPropertyValue('--surface-floor-stone').trim(); ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = css.getPropertyValue('--surface-floor-grout').trim();
    if (preset === 'tile') { for (let i = 0; i < 256; i += 128) { ctx.fillRect(i, 0, 2, 256); ctx.fillRect(0, i, 256, 2); } }
    else for (let i = 0; i < 500; i++) { const x = (i * 73) % 256, y = (i * 131) % 256; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 3 + i % 4, y + 2); ctx.lineTo(x + 1, y + 5); ctx.fill(); }
  }
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace; texture.wrapS = texture.wrapT = THREE.RepeatWrapping; return texture;
}

let floorTex: THREE.CanvasTexture | null = null;
function floorTexture() {
  if (floorTex) return floorTex;
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const x = c.getContext("2d");
  if (!x) return new THREE.CanvasTexture(c);
  const tones = ["#d9bf9a", "#d1b48c", "#dec6a3", "#cbab82", "#d6bb94", "#c9a97f"];
  let seed = 11;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  x.fillStyle = "#8e7353"; x.fillRect(0, 0, 512, 512);
  for (let r = 0; r < 16; r++) {
    const off = Math.floor(rand() * 256);
    for (let i = -1; i < 3; i++) {
      const px = off + i * 256, py = r * 32;
      x.fillStyle = tones[Math.floor(rand() * tones.length)] ?? "#d9bf9a";
      x.fillRect(px, py, 255, 31);
      for (let k = 0; k < 9; k++) { x.fillStyle = `rgba(95,62,30,${0.03 + rand() * 0.07})`; x.fillRect(px, py + rand() * 30, 255, 0.6 + rand() * 1.4); }
      if (px + 255 > 512) { x.fillStyle = tones[Math.floor(rand() * tones.length)] ?? "#d9bf9a"; x.fillRect(px - 512, py, 255, 31); }
    }
  }
  floorTex = new THREE.CanvasTexture(c);
  floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping;
  floorTex.colorSpace = THREE.SRGBColorSpace; floorTex.anisotropy = 4;
  return floorTex;
}

/** `holes` are the flights coming up from the floor below; `pierce` opens this floor's ceiling over its own stairs. */
export function buildLayoutGroup(layout: Layout, preset: MaterialPreset, floorPreset: FloorPreset = "oak", holes: FurnitureItem[] = [], pierce = false) {
  const root = new THREE.Group();
  root.scale.setScalar(PX);
  const wallMat = wallMaterial(preset);
  const skirting = MATERIAL_PRESETS[preset].transmission > 0 ? null : std("#e9e6e0", 0.5);

  // Bounds for floor
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const extend = (x: number, y: number) => { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); };
  layout.walls.forEach((w) => wallPoints(w, 12).forEach((p) => extend(p.x, p.y)));
  layout.furniture.forEach((f) => extend(f.x, f.y));
  if (!isFinite(minX)) { minX = 260; maxX = 460; minY = 160; maxY = 360; }

  const texture = floorPreset === "oak" || floorPreset === "walnut" ? floorTexture().clone() : patternedFloor(floorPreset);
  const tile = floorPreset === "tile" ? 48 : 80;
  const cut = holes.length > 0;
  if (cut) texture.repeat.set(1 / tile, 1 / tile); else texture.repeat.set((maxX - minX + 20) / tile, (maxY - minY + 20) / tile);
  // The floor is a finished slab with a visible edge, so the building sits on something solid.
  const edge = std("#d9d6d0", 0.9);
  const finish = new THREE.MeshStandardMaterial({ map: texture, color: floorPreset === "walnut" ? surfaceColor('--surface-floor-walnut') : new THREE.Color(), roughness: floorPreset === "tile" ? 0.45 : 0.62 });
  const bx0 = minX - 10 - OFFSET_X, bx1 = maxX + 10 - OFFSET_X, bz0 = minY - 10 - OFFSET_Z, bz1 = maxY + 10 - OFFSET_Z;
  // Where a flight arrives from below, the slab is cut open around it.
  const floor = cut ? new THREE.Mesh(new THREE.ExtrudeGeometry(slabShape(bx0, bz0, bx1, bz1, holes), { depth: 3, bevelEnabled: false }), [finish, edge]) : new THREE.Mesh(new THREE.BoxGeometry(maxX - minX + 20, 3, maxY - minY + 20), [edge, edge, finish, edge, edge, edge]);
  if (cut) { floor.rotation.x = Math.PI / 2; floor.position.y = 0.1; } else floor.position.set((minX + maxX) / 2 - OFFSET_X, -1.4, (minY + maxY) / 2 - OFFSET_Z);
  floor.receiveShadow = true; floor.castShadow = true;
  root.add(floor);

  // A ceiling with recessed lights, shown only while someone is walking inside. It lets daylight through so rooms stay bright.
  const top = Math.max(WALL_H, ...layout.walls.map(w => w.height ?? WALL_H));
  const ceiling = new THREE.Group();
  ceiling.visible = false; ceiling.userData["ceiling"] = true;
  const flights = layout.furniture.filter(f => f.type === "stairs");
  const lid = new THREE.Mesh(new THREE.ShapeGeometry(slabShape(bx0, bz0, bx1, bz1, pierce ? flights : [])), new THREE.MeshStandardMaterial({ color: "#f4f2ed", emissive: "#efe9df", emissiveIntensity: 0.5, roughness: 0.95, bumpMap: plasterBump(), bumpScale: 0.3 }));
  // Hung just below the slab of the floor above, so that slab never shows through.
  lid.rotation.x = Math.PI / 2; lid.position.y = top - 3.2;
  ceiling.add(lid);
  const glow = new THREE.MeshStandardMaterial({ color: "#fff4e0", emissive: "#ffe2b8", emissiveIntensity: 1.6, roughness: 0.6 }), rim = std("#d9d6d0", 0.5);
  for (const room of detectRooms(layout).rooms) {
    const side = Math.sqrt(room.area) * GRID_SIZE, n = room.area > 14 ? 2 : 1, gap = side * 0.22;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const x = room.x + (n > 1 ? (i - 0.5) * gap : 0), y = room.y + (n > 1 ? (j - 0.5) * gap : 0);
      if (detectRooms(layout).at(x, y) !== room) continue;
      for (const [r, mat, lift] of [[2.1, rim, 0.36], [1.5, glow, 0.42]] as const) {
        const disc = new THREE.Mesh(new THREE.CircleGeometry(r, 24), mat);
        disc.rotation.x = Math.PI / 2; disc.position.set(x - OFFSET_X, top - 2.9 - lift, y - OFFSET_Z);
        ceiling.add(disc);
      }
    }
  }
  root.add(ceiling);

  // Openings per wall
  type Op = { along: number; hw: number; kind: "door" | "window"; sill: number; top: number };
  const ops = new Map<string, Op[]>();
  const place = (item: Door | WindowItem, kind: "door" | "window") => {
    const s = nearestWall(item.x, item.y, layout.walls, item.wallId);
    const T = s?.wall.thickness ?? 14;
    const grp = kind === "door" ? ((item as Door).kind === "garage" ? buildGarageDoor : buildDoor)(item as Door, T) : buildWindow(item as WindowItem, T, s?.wall.height ?? WALL_H);
    if (s && s.dist < 40) {
      grp.position.set(s.projX - OFFSET_X, 0, s.projY - OFFSET_Z);
      grp.rotation.y = -s.angle;
      const list = ops.get(s.wall.id) ?? [];
      const win = item as WindowItem;
      const { sill, top } = windowBounds(win, s.wall.height ?? WALL_H);
      list.push({ along: s.along, hw: item.width / 2 + (kind === "door" ? 2 : 0), kind, sill, top });
      ops.set(s.wall.id, list);
    } else {
      grp.position.set(item.x - OFFSET_X, 0, item.y - OFFSET_Z);
    }
    root.add(grp);
  };
  layout.doors.forEach((d) => place(d, "door"));
  layout.windows.forEach((w) => place(w, "window"));

  for (const w of layout.walls) {
    const dx = w.x2 - w.x1, dy = w.y2 - w.y1, len = Math.hypot(dx, dy);
    if (len < 1) continue;
    if (isCurved(w)) {
      // A curved wall is a run of short straight pieces that overlap slightly at each joint.
      const pts = wallPoints(w, 28), h = w.height ?? WALL_H;
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i];
        if (!a || !b) continue;
        const m = wallBox(Math.hypot(b.x - a.x, b.y - a.y) + w.thickness * 0.25, h, w.thickness, wallMat, (a.x + b.x) / 2 - OFFSET_X, h / 2, (a.y + b.y) / 2 - OFFSET_Z, i * 7);
        m.rotation.y = -Math.atan2(b.y - a.y, b.x - a.x);
        root.add(m);
      }
      continue;
    }
    const ux = dx / len, uy = dy / len, angle = Math.atan2(dy, dx), T = w.thickness, height = w.height ?? WALL_H;
    const seg = (s0: number, s1: number, y0: number, y1: number, extra = 0) => {
      if (s1 - s0 < 0.5 || y1 - y0 < 0.5) return;
      const left = extra && s0 === 0 ? T / 2 : 0;
      const right = s1 === len ? T / 2 : 0;
      const mid = (s0 - left + s1 + right) / 2;
      const m = wallBox(s1 - s0 + left + right, y1 - y0, T, wallMat, w.x1 + ux * mid - OFFSET_X, (y0 + y1) / 2, w.y1 + uy * mid - OFFSET_Z, s0 - left, y0);
      m.rotation.y = -angle;
      root.add(m);
      // A skirting board finishes the foot of every solid wall.
      if (skirting && y0 === 0) { const b = box(s1 - s0 + left + right, 2.2, T + 1.1, skirting, w.x1 + ux * mid - OFFSET_X, 1.2, w.y1 + uy * mid - OFFSET_Z); b.rotation.y = -angle; b.castShadow = false; root.add(b); }
    };
    const list = (ops.get(w.id) ?? []).sort((a, b) => a.along - b.along);
    let cur = 0;
    for (const o of list) {
      const a = Math.max(cur, o.along - o.hw), b = Math.min(len, o.along + o.hw);
      if (b <= a) continue;
      seg(cur, a, 0, height, cur === 0 ? T : 0);
      if (o.kind === "door") seg(a, b, DOOR_H + 2, height);
      else { seg(a, b, 0, o.sill - 2); seg(a, b, o.top, height); }
      cur = b;
    }
    seg(cur, len, 0, height, cur === 0 ? T : 0);
  }

  const furnishings: THREE.Group[] = [];
  for (const f of layout.furniture) {
    const build = FURN_BUILDERS[f.type];
    if (!build) continue;
    const g = build();
    g.position.set(f.x - OFFSET_X, 0, f.y - OFFSET_Z);
    g.rotation.y = -(f.rotation * Math.PI) / 180;
    g.scale.setScalar(f.scale);
    g.userData["size"] = f.scale;
    // Stairs are part of the structure: they stay when the furniture is taken away.
    if (f.type !== "stairs") furnishings.push(g);
    root.add(g);
  }
  return { root, furnishings, top, flights, bounds: { minX: minX - OFFSET_X, minY: minY - OFFSET_Z, maxX: maxX - OFFSET_X, maxY: maxY - OFFSET_Z }, center: new THREE.Vector3(((minX + maxX) / 2 - OFFSET_X) * PX, 0, ((minY + maxY) / 2 - OFFSET_Z) * PX), radius: (Math.hypot(maxX - minX, maxY - minY) / 2) * PX };
}

function disposeTree(o: THREE.Object3D) {
  o.traverse((c) => {
    const m = c as THREE.Mesh;
    if (m.geometry) m.geometry.dispose();
    const mat = m.material as THREE.Material | THREE.Material[] | undefined;
    for (const x of Array.isArray(mat) ? mat : mat ? [mat] : []) {
      // Shared surface textures stay loaded for the next model.
      if (x instanceof THREE.MeshStandardMaterial && x.map && !x.map.userData["shared"]) x.map.dispose();
      x.dispose();
    }
  });
}

export interface Viewer {
  setLayout: (layout: Layout, preset: MaterialPreset, refit?: boolean, floorPreset?: FloorPreset, stack?: Layout[]) => void;
  setAutoRotate: (on: boolean) => void;
  setParallax: (x: number, y: number) => void;
  /** Light the model from a real sun position; null returns to the studio light. `north` = degrees north is turned clockwise from the top of the plan. */
  setSun: (sun: SunPosition | null, north: number) => void;
  /** Glide the camera nearer (factor < 1) or farther (factor > 1) from the point it turns around. */
  zoomBy: (factor: number) => void;
  /** Frame the whole model again and turn around its centre. */
  resetView: () => void;
  /** Step inside at eye level. `at` is a plan point in canvas px (default: the largest room); `storey` picks the floor of a stacked building. */
  walk: (at?: { x: number; y: number } | null, storey?: number) => void;
  /** Leave the walk and glide back to the outside view. */
  exitWalk: () => void;
  /** Held movement while walking: forward and turn, each from -1 to 1. */
  steer: (forward: number, turn: number) => void;
  /** How far the building is built: 0 = flat plan, 1 = bare structure, 2 = furnished. */
  setStage: (stage: Stage) => void;
  /** The roof, front, garden, road, trees and scenery around the house. `exterior` puts the roof on; off, the house stays open from above. */
  setOutside: (outside: Outside, exterior: boolean) => void;
  dispose: () => void;
}
export type Stage = 0 | 1 | 2;
/** Eye height of a standing person, in metres. */
const EYE = 1.6;
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

export function createViewer(container: HTMLElement, opts: { autoRotate?: boolean | undefined; enableZoom?: boolean | undefined; onReady?: (() => void) | undefined; /** Called when the camera turns: its angle around the model in degrees. */ onTurn?: ((degrees: number) => void) | undefined; /** Called when a walk inside starts or ends. */ onWalk?: ((walking: boolean) => void) | undefined; /** Let the building rise from its plan the first time it is shown. */ intro?: boolean | undefined } = {}): Viewer {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.96;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);
  container.appendChild(renderer.domElement);
  const canvas = renderer.domElement;
  canvas.style.display = "block";
  canvas.style.width = "100%";
  canvas.style.height = "100%";

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const environment = new RoomEnvironment();
  const environmentTarget = pmrem.fromScene(environment, 0.04);
  scene.environment = environmentTarget.texture;
  environment.dispose();
  scene.environmentIntensity = 0.5;

  const hemi = new THREE.HemisphereLight(0xffffff, 0xb8ab99, 0.26);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1dc, 2.6);
  sun.position.set(10, 18, 8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = sun.shadow.camera.bottom = -14;
  sun.shadow.camera.right = sun.shadow.camera.top = 14;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
  sun.shadow.radius = 4;
  // Shadows are redrawn only when the model or the light changes, not on every turn of the camera.
  sun.shadow.autoUpdate = false;
  scene.add(sun);
  let dirty = 4, shade = true;
  /** Ask for the picture to be drawn again; nothing is drawn while nothing changes. */
  const touch = (frames = 2, shadows = false) => { dirty = Math.max(dirty, frames); if (shadows) shade = true; };
  const fill = new THREE.DirectionalLight(0xc7d2fe, 0.45);
  fill.position.set(-10, 8, -6);
  scene.add(fill);
  // Warm interior light: one that follows the person walking, and two for floor lamps. They stay in the scene at zero strength when unused, so turning them on never stalls the picture.
  const roomLight = new THREE.PointLight(0xffe0b8, 0, 9, 1.5);
  scene.add(roomLight);
  const lampLights = [0, 1].map(() => { const l = new THREE.PointLight(0xffc88a, 0, 5.5, 1.8); scene.add(l); return l; });

  const groundShade = new THREE.ShadowMaterial({ opacity: 0.2 });
  const ground = new THREE.Mesh(new THREE.CircleGeometry(40, 64), groundShade);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.012;
  ground.receiveShadow = true;
  scene.add(ground);
  // The ground and sky seen through the windows while walking inside.
  const yard = new THREE.Mesh(new THREE.CircleGeometry(120, 48), new THREE.MeshStandardMaterial({ color: "#bfc2b6", roughness: 1 }));
  yard.rotation.x = -Math.PI / 2; yard.position.y = -0.2; yard.receiveShadow = true; yard.visible = false;
  scene.add(yard);
  const sky = new THREE.Color("#dde6ee");

  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 1500);
  camera.position.set(14, 12, 14);
  const controls = new OrbitControls(camera, canvas);
  // A viewer people explore owns its gestures (one finger turns, two fingers zoom); a decorative one lets the page scroll.
  canvas.style.touchAction = (opts.enableZoom ?? true) ? "none" : "pan-y";
  const pageScroll = (event: WheelEvent) => {
    if (!event.ctrlKey && !event.metaKey) event.stopImmediatePropagation();
  };
  canvas.addEventListener("wheel", pageScroll, { capture: true, passive: true });
  controls.enableDamping = true;
  controls.autoRotate = !!opts.autoRotate;
  controls.autoRotateSpeed = 1.1;
  controls.minPolarAngle = 0.05;
  controls.maxPolarAngle = Math.PI / 2.1;
  controls.enableZoom = opts.enableZoom ?? true;
  controls.minDistance = 4;
  controls.maxDistance = 60;

  const pivot = new THREE.Group();
  scene.add(pivot);
  let content: THREE.Group | null = null;
  type Storey = { root: THREE.Group; y: number; layout: Layout; furnishings: THREE.Group[]; flights: FurnitureItem[] };
  let storeys: Storey[] = [];
  const parallax = { x: 0, y: 0 };
  const focus = new THREE.Vector3();
  let reach = 8, study: { sun: SunPosition; north: number } | null = null, turned = NaN;
  let goal: number | null = null, framed = false;
  const offset = new THREE.Vector3();
  controls.addEventListener("start", () => { goal = null; });
  controls.addEventListener("change", () => touch());
  // Roof, front, garden and sky.
  let outside: Outside = DEFAULT_OUTSIDE, exterior = false, outdoorKey = "", lastLayout: Parameters<Viewer["setLayout"]> | null = null;
  const outdoor = new THREE.Group(); outdoor.scale.setScalar(PX); pivot.add(outdoor);
  const heavens = new THREE.Group(); scene.add(heavens);
  const frontDirection = new THREE.Vector3(0, 0, 1), sunDirection = new THREE.Vector3(0.5, 0.8, 0.4).normalize();
  const mood = () => (outside.scenery === "studio" ? null : LOOKS[outside.scenery]);

  // Building stage: walls rise from the plan, then the furnishings arrive.
  let stage: Stage = 2, rise = opts.intro ? 0.02 : 1, furnish = opts.intro ? 0 : 1;
  const applyStage = () => {
    let lamp = 0;
    touch(2, true);
    for (const l of lampLights) l.intensity = 0;
    for (const s of storeys) {
      s.root.scale.y = PX * rise; s.root.position.y = s.y * PX * rise;
      for (const g of s.furnishings) {
        const size = (g.userData["size"] as number | undefined) ?? 1;
        g.visible = furnish > 0.02; g.scale.setScalar(Math.max(0.001, size * (0.6 + 0.4 * furnish)));
        g.position.y = (1 - furnish) * 14;
        const glow = g.userData["glow"] as number | undefined, light = lampLights[lamp];
        if (glow && light) { lamp++; light.position.set(g.position.x * PX, s.y * PX + glow * size * PX, g.position.z * PX); light.intensity = 2.4 * furnish; }
      }
    }
  };

  // Walking inside: the camera stands at eye level and turns in place.
  let walking = false, yaw = 0, pitch = 0, level = 0, glide: THREE.Vector3 | null = null;
  const eye = new THREE.Vector3(), drive = { forward: 0, turn: 0 }, look = new THREE.Euler(0, 0, 0, "YXZ");
  const saved = { position: new THREE.Vector3(), target: new THREE.Vector3() };
  let tween: { t: number; seconds: number; p0: THREE.Vector3; q0: THREE.Quaternion; f0: number; p1: THREE.Vector3; q1: THREE.Quaternion; f1: number; done: () => void } | null = null;
  /** A wide interior lens; taller screens open it further so the room still feels as broad. */
  const walkFov = () => camera.aspect >= 1.2 ? 68 : Math.min(92, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(38)) / camera.aspect)));
  const aim = (q: THREE.Quaternion) => q.setFromEuler(look.set(pitch, yaw, 0));
  const facing = (from: THREE.Vector3, to: THREE.Vector3) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(from, to, camera.up));
  const travel = (p1: THREE.Vector3, q1: THREE.Quaternion, f1: number, seconds: number, done: () => void) => {
    controls.enabled = false; goal = null;
    tween = { t: 0, seconds, p0: camera.position.clone(), q0: camera.quaternion.clone(), f0: camera.fov, p1, q1, f1, done };
  };
  const orbitTo = (direction: THREE.Vector3) => {
    const p1 = controls.target.clone().addScaledVector(direction.normalize(), camera.position.distanceTo(controls.target));
    travel(p1, facing(p1, controls.target), 38, 0.9, () => { controls.enabled = true; controls.update(); });
  };
  const storeyAt = (i: number) => storeys[Math.max(0, Math.min(storeys.length - 1, i))];
  const planPoint = (v: THREE.Vector3) => ({ x: v.x / PX + OFFSET_X, y: v.z / PX + OFFSET_Z });
  /** Ceilings, open doors, sky and ground belong to the inside view only. */
  const applyMode = () => {
    const l = mood();
    content?.traverse(o => {
      if (o.userData["ceiling"]) o.visible = walking;
      if (o.userData["roof"]) o.visible = exterior && !walking && stage !== 0;
      if (o.userData["leaf"]) o.rotation.y = walking ? 1.45 : 0;
      // Windows glow from inside in the evening and at night.
      const m = (o as THREE.Mesh).material;
      if (m instanceof THREE.MeshStandardMaterial && m.name === "glass") { m.emissiveIntensity = l && !walking ? l.glow : 0; m.opacity = l && !walking && l.glow > 0 ? 0.3 + Math.min(0.5, l.glow * 0.25) : 0.3; }
    });
    scene.background = walking && !l ? sky : null;
    heavens.visible = !!l;
    yard.visible = walking || !!l; ground.visible = !walking && !l;
    (yard.material as THREE.MeshStandardMaterial).color.set(l ? l.ground : "#bfc2b6");
    roomLight.intensity = walking ? 5.5 : 0;
    renderer.toneMappingExposure = walking ? 1.04 : l ? l.exposure : 0.96;
    touch(3, true);
  };
  /** Rebuild what stands around the house, only when the house outline or the choices changed. */
  const dressOutside = () => {
    const base = storeys[0];
    if (!base || !content) return;
    const box3 = base.root.userData["bounds"] as { minX: number; minY: number; maxX: number; maxY: number } | undefined, door = mainEntrance(base.layout);
    if (!box3) return;
    const entrance: Entrance | null = door ? { x: door.x - OFFSET_X, z: door.y - OFFSET_Z, nx: door.nx, nz: door.ny, width: door.width } : null;
    const crown = storeys.at(-1), height = (crown?.y ?? 0) + ((crown?.root.userData["top"] as number | undefined) ?? WALL_H);
    const key = JSON.stringify([outside, box3, entrance, base.layout.walls.length > 0, height, storeys.length]);
    if (key === outdoorKey) return;
    outdoorKey = key;
    for (const group of [outdoor, heavens]) { for (const child of [...group.children]) { group.remove(child); disposeTree(child); } }
    frontDirection.set(entrance?.nx ?? 0, 0, entrance?.nz ?? 1);
    if (base.layout.walls.length) {
      if (entrance && outside.front !== "plain") {
        const front = buildFront(outside.front, (Math.abs(entrance.nz) * (box3.maxX - box3.minX) + Math.abs(entrance.nx) * (box3.maxY - box3.minY)) - 20, height, storeys.length, ((box3.minX + box3.maxX) / 2 - entrance.x) * entrance.nz - ((box3.minY + box3.maxY) / 2 - entrance.z) * entrance.nx);
        front.position.set(entrance.x, 0, entrance.z); front.rotation.y = Math.atan2(entrance.nx, entrance.nz);
        outdoor.add(front);
      }
      if (outside.front === "castle") outdoor.add(buildCastle(box3.minX, box3.minY, box3.maxX, box3.maxY, height, outside.roof === "terrace" ? height + 24 : outside.roof === "flat" ? height + 10 : null));
      outdoor.add(buildGrounds(outside, { ...box3, entrance }));
    }
    const l = mood();
    if (l) {
      const el = THREE.MathUtils.degToRad(l.elevation), a = THREE.MathUtils.degToRad(l.bearing), fx = frontDirection.x, fz = frontDirection.z;
      sunDirection.set((fx * Math.cos(a) + fz * Math.sin(a)) * Math.cos(el), Math.sin(el), (-fx * Math.sin(a) + fz * Math.cos(a)) * Math.cos(el));
      heavens.add(buildSky(l, sunDirection, frontDirection.clone().negate()));
    }
    touch(3, true);
  };
  const ray = new THREE.Raycaster(), pointer = new THREE.Vector2();
  /** The floor point under a screen position, with the storey it belongs to. */
  const floorUnder = (event: { clientX: number; clientY: number }, only?: number) => {
    if (!content) return null;
    const box = canvas.getBoundingClientRect();
    pointer.set(((event.clientX - box.left) / box.width) * 2 - 1, -((event.clientY - box.top) / box.height) * 2 + 1);
    ray.setFromCamera(pointer, camera);
    const hit = ray.intersectObject(content, true).find(h => { const m = (h.object as THREE.Mesh).material; return h.object.visible && !(m instanceof THREE.Material && m.transparent); });
    if (!hit) return null;
    let index = -1;
    storeys.forEach((s, i) => { if (Math.abs(hit.point.y - s.y * PX) < 0.12) index = i; });
    if (index < 0 || (only !== undefined && index !== only)) return null;
    const s = storeys[index], at = planPoint(hit.point);
    return s && canStand(s.layout, at.x, at.y) ? { point: hit.point, storey: index, at } : null;
  };
  const api: Pick<Viewer, "walk" | "exitWalk"> = {
    walk(at, storey = 0) {
      const s = storeyAt(storey);
      if (!s) return;
      level = storeys.indexOf(s);
      if (stage === 0) stage = 2;
      const room = detectRooms(s.layout).rooms[0];
      const p = at ?? (room ? { x: room.x, y: room.y } : planPoint(focus));
      const stand = new THREE.Vector3((p.x - OFFSET_X) * PX, s.y * PX + EYE, (p.y - OFFSET_Z) * PX);
      if (walking) { glide = stand; return; }
      saved.position.copy(camera.position); saved.target.copy(controls.target);
      // Arrive facing the longer way across the house, level with the horizon.
      const across = new THREE.Vector3(focus.x - stand.x, 0, focus.z - stand.z);
      if (across.lengthSq() < 0.5) across.set(controls.target.x - camera.position.x, 0, controls.target.z - camera.position.z);
      yaw = Math.atan2(-across.x, -across.z); pitch = -0.04;
      walking = true; glide = null; eye.copy(stand); applyMode();
      travel(stand.clone(), aim(new THREE.Quaternion()), walkFov(), 1.1, () => {});
      opts.onWalk?.(true);
    },
    exitWalk() {
      if (!walking) return;
      walking = false; glide = null; drive.forward = drive.turn = 0;
      travel(saved.position.clone(), facing(saved.position, saved.target), 38, 1, () => { applyMode(); controls.target.copy(saved.target); controls.enabled = true; controls.update(); });
      opts.onWalk?.(false);
    },
  };
  // Drag to look around; a tap on the floor walks there; a double click from outside steps in.
  let press: { x: number; y: number; at: number; moved: number } | null = null;
  const down = (e: PointerEvent) => { if (!walking || tween) return; press = { x: e.clientX, y: e.clientY, at: performance.now(), moved: 0 }; canvas.setPointerCapture(e.pointerId); };
  const drag = (e: PointerEvent) => {
    if (!press || !walking) return;
    const dx = e.clientX - press.x, dy = e.clientY - press.y;
    press.x = e.clientX; press.y = e.clientY; press.moved += Math.abs(dx) + Math.abs(dy);
    yaw += dx * 0.0045; pitch = THREE.MathUtils.clamp(pitch + dy * 0.0045, -1.1, 1.1);
  };
  const up = (e: PointerEvent) => {
    const p = press; press = null;
    if (!p || !walking || p.moved > 8 || performance.now() - p.at > 400) return;
    const spot = floorUnder(e, level);
    if (spot) glide = new THREE.Vector3(spot.point.x, eye.y, spot.point.z);
  };
  const stepIn = (e: MouseEvent) => { if (walking || tween) return; const spot = floorUnder(e); if (spot) api.walk(spot.at, spot.storey); };
  const keys = (e: KeyboardEvent) => {
    if (!walking || (e.target as HTMLElement | null)?.closest?.("input,textarea,select,[contenteditable=true]")) return;
    const on = e.type === "keydown" ? 1 : 0;
    if (e.key === "ArrowUp") drive.forward = on; else if (e.key === "ArrowDown") drive.forward = -on;
    else if (e.key === "ArrowLeft") drive.turn = -on; else if (e.key === "ArrowRight") drive.turn = on;
    else { if (e.key === "Escape" && on) api.exitWalk(); return; }
    e.preventDefault();
  };
  canvas.addEventListener("pointerdown", down); canvas.addEventListener("pointermove", drag); canvas.addEventListener("pointerup", up); canvas.addEventListener("pointercancel", up);
  if (opts.enableZoom ?? true) canvas.addEventListener("dblclick", stepIn);
  window.addEventListener("keydown", keys); window.addEventListener("keyup", keys);

  /** Frame the model around its centre; `keepAngle` keeps the direction the person is looking from. */
  const fit = (keepAngle: boolean) => {
    const verticalFov = THREE.MathUtils.degToRad(38);
    const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * camera.aspect);
    const d = reach / Math.sin(Math.min(verticalFov, horizontalFov) / 2) * 1.2;
    controls.maxDistance = Math.max(60, d * 2);
    if (walking || tween) { saved.target.copy(focus); saved.position.copy(focus).addScaledVector(offset.set(0.75, 0.7, 0.85).normalize(), d * 1.33); return; }
    if (keepAngle) offset.copy(camera.position).sub(controls.target).normalize(); else offset.set(0.75, 0.7, 0.85).normalize();
    controls.target.copy(focus);
    // A decorative model fills its frame; one people explore keeps room to turn.
    camera.position.copy(focus).addScaledVector(offset, d * ((opts.enableZoom ?? true) ? 1.33 : 0.95));
    goal = null;
  };
  const light = () => {
    sun.target.position.copy(focus); sun.target.updateMatrixWorld();
    const span = Math.max(14, reach * 1.6);
    sun.shadow.camera.left = sun.shadow.camera.bottom = -span; sun.shadow.camera.right = sun.shadow.camera.top = span;
    sun.shadow.camera.far = span * 8; sun.shadow.camera.updateProjectionMatrix();
    touch(3, true);
    heavens.position.set(focus.x, 0, focus.z);
    const l = mood();
    hemi.intensity = l && !study ? l.hemisphere : 0.26; scene.environmentIntensity = l?.stars ? 0.12 : 0.5;
    if (!study && l) { sun.position.copy(focus).addScaledVector(sunDirection, span * 2.5); sun.intensity = l.power; sun.color.set(l.sun); fill.intensity = l.fill; groundShade.opacity = 0.2; return; }
    if (!study) { sun.position.set(focus.x + 10, 18, focus.z + 8); sun.intensity = 2.6; sun.color.set(0xfff1dc); fill.intensity = 0.45; groundShade.opacity = 0.2; sky.set("#dde6ee"); return; }
    const el = THREE.MathUtils.degToRad(Math.max(study.sun.elevation, 1)), az = THREE.MathUtils.degToRad(study.sun.azimuth + study.north), d = span * 2.5;
    sun.position.set(focus.x + Math.cos(el) * Math.sin(az) * d, Math.sin(el) * d, focus.z - Math.cos(el) * Math.cos(az) * d);
    const day = THREE.MathUtils.clamp(study.sun.elevation / 12, 0, 1), high = THREE.MathUtils.clamp(study.sun.elevation / 45, 0, 1);
    sun.intensity = 3 * day; sun.color.set(0xff9a4d).lerp(new THREE.Color(0xfff7ea), high);
    fill.intensity = 0.15 + 0.25 * day; groundShade.opacity = 0.1 + 0.25 * day;
    sky.set("#1c2230").lerp(new THREE.Color("#f0c9a4"), day).lerp(new THREE.Color("#dde6ee"), high);
  };

  const resize = () => {
    const w = container.clientWidth || 1, h = container.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    if (walking && !tween) camera.fov = walkFov();
    camera.updateProjectionMatrix();
    touch();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();

  let raf = 0, ready = false, last = performance.now();
  const loop = () => {
    raf = requestAnimationFrame(loop);
    const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (Math.abs(parallax.x * 0.25 - pivot.rotation.y) + Math.abs(parallax.y * 0.08 - pivot.rotation.x) > 0.0005) {
      pivot.rotation.y += (parallax.x * 0.25 - pivot.rotation.y) * 0.05;
      pivot.rotation.x += (parallax.y * 0.08 - pivot.rotation.x) * 0.05;
      touch();
    }
    if (tween || walking || goal !== null || controls.autoRotate) touch();
    const riseTo = stage === 0 ? 0.02 : 1, furnishTo = stage === 2 && rise > 0.9 ? 1 : 0;
    if (content && (rise !== riseTo || furnish !== furnishTo)) {
      rise += (riseTo - rise) * Math.min(1, dt * 3.4); furnish += (furnishTo - furnish) * Math.min(1, dt * 5);
      if (Math.abs(rise - riseTo) < 0.004) rise = riseTo;
      if (Math.abs(furnish - furnishTo) < 0.004) furnish = furnishTo;
      applyStage();
    }
    if (tween) {
      tween.t = Math.min(1, tween.t + dt / tween.seconds);
      const k = ease(tween.t);
      camera.position.lerpVectors(tween.p0, tween.p1, k); camera.quaternion.slerpQuaternions(tween.q0, tween.q1, k);
      camera.fov = tween.f0 + (tween.f1 - tween.f0) * k; camera.updateProjectionMatrix();
      if (tween.t >= 1) { const done = tween.done; tween = null; done(); }
    } else if (walking) {
      yaw -= drive.turn * 1.5 * dt;
      const s = storeyAt(level);
      if (drive.forward && s) {
        glide = null;
        const step = drive.forward * 2.3 * dt, nx = eye.x - Math.sin(yaw) * step, nz = eye.z - Math.cos(yaw) * step;
        const free = (x: number, z: number) => canStand(s.layout, x / PX + OFFSET_X, z / PX + OFFSET_Z);
        // Slide along a wall instead of stopping dead against it.
        if (free(nx, nz)) eye.set(nx, eye.y, nz); else if (free(nx, eye.z)) eye.x = nx; else if (free(eye.x, nz)) eye.z = nz;
      }
      // On a flight of stairs the eye rises with the steps, and the walk carries on upstairs.
      let floorY = (s?.y ?? 0) * PX;
      for (const c of [level, level - 1]) {
        const lower = storeys[c], upper = storeys[c + 1];
        if (!lower || !upper || c < 0) continue;
        for (const f of lower.flights) {
          const size = FURNITURE_SIZE.stairs, a = (-f.rotation * Math.PI) / 180, dx = eye.x / PX + OFFSET_X - f.x, dy = eye.z / PX + OFFSET_Z - f.y;
          const lx = (dx * Math.cos(a) - dy * Math.sin(a)) / f.scale, ly = (dx * Math.sin(a) + dy * Math.cos(a)) / f.scale;
          if (Math.abs(lx) > size.w / 2 + 2 || Math.abs(ly) > size.d / 2) continue;
          const t = (size.d / 2 - ly) / size.d;
          floorY = (lower.y + (upper.y - lower.y) * t) * PX; level = t > 0.5 ? c + 1 : c;
        }
      }
      eye.y += (floorY + EYE - eye.y) * Math.min(1, dt * 10);
      if (glide) {
        glide.y = eye.y;
        const gap = offset.copy(glide).sub(eye), far = gap.length(), move = Math.min(far, (2.2 + far * 2.2) * dt);
        if (far < 0.02) { eye.copy(glide); glide = null; } else eye.addScaledVector(gap, move / far);
      }
      camera.position.copy(eye); aim(camera.quaternion);
      roomLight.position.set(eye.x, eye.y + 0.9, eye.z);
    } else {
      if (goal !== null) {
        offset.copy(camera.position).sub(controls.target);
        const length = offset.length(), next = length + (goal - length) * 0.2;
        camera.position.copy(controls.target).addScaledVector(offset, next / length);
        if (Math.abs(goal - next) < 0.01) goal = null;
      }
      controls.update();
    }
    if (opts.onTurn) { const a = Math.round(THREE.MathUtils.radToDeg(walking && !tween ? yaw : controls.getAzimuthalAngle()) * 2) / 2; if (a !== turned) { turned = a; opts.onTurn(a); } }
    if (dirty <= 0) return;
    dirty--;
    if (shade) { sun.shadow.needsUpdate = true; shade = false; }
    renderer.render(scene, camera);
    if (!ready && content) { ready = true; opts.onReady?.(); }
  };
  loop();

  return {
    ...api,
    setLayout(layout, preset, refit = false, floorPreset = "oak", stack) {
      lastLayout = [layout, preset, false, floorPreset, stack];
      if (content) { pivot.remove(content); disposeTree(content); }
      const flightsOf = (l: Layout | undefined) => l?.furniture.filter(f => f.type === "stairs") ?? [];
      let root: THREE.Group, center: THREE.Vector3, radius: number;
      if (stack && stack.length > 1) {
        // Stack every floor one storey apart so the whole building is visible.
        const all = new THREE.Group(); const box3 = new THREE.Box3();
        const elevations = storeyElevations(stack, WALL_H);
        storeys = stack.map((l, i) => { const b = buildLayoutGroup(l, preset, floorPreset, flightsOf(stack[i - 1]), i < stack.length - 1 || outside.roof === "terrace"), y = elevations[i] ?? 0; b.root.position.y = y * PX; b.root.userData["bounds"] = b.bounds; b.root.userData["top"] = b.top; all.add(b.root); return { root: b.root, y, layout: l, furnishings: b.furnishings, flights: b.flights }; });
        box3.setFromObject(all); const size = box3.getSize(new THREE.Vector3());
        root = all; center = box3.getCenter(new THREE.Vector3()); radius = size.length() / 2;
      } else {
        const b = buildLayoutGroup(layout, preset, floorPreset, [], outside.roof === "terrace");
        ({ root, center, radius } = b);
        root.userData["bounds"] = b.bounds; root.userData["top"] = b.top;
        storeys = [{ root, y: 0, layout, furnishings: b.furnishings, flights: b.flights }];
      }
      // The roof sits on the top storey and rises with it.
      const crown = storeys.at(-1), edges = crown?.root.userData["bounds"] as { minX: number; minY: number; maxX: number; maxY: number } | undefined;
      if (crown && edges && crown.layout.walls.length) crown.root.add(buildRoof(outside.roof, edges.minX, edges.minY, edges.maxX, edges.maxY, (crown.root.userData["top"] as number | undefined) ?? WALL_H, crown.flights));
      content = root;
      pivot.add(root);
      dressOutside();
      applyStage(); applyMode();
      level = Math.min(level, storeys.length - 1);
      const moved = center.clone().sub(focus);
      focus.copy(center); reach = Math.max(radius, 2); light(); touch(4, true);
      if (refit) fit(framed);
      // Follow the model when its centre shifts, so turning always stays around the house.
      else if (!walking && !tween) { controls.target.add(moved); camera.position.add(moved); }
      framed = true;
    },
    zoomBy(factor) {
      if (walking || tween) return;
      const current = goal ?? camera.position.distanceTo(controls.target);
      goal = THREE.MathUtils.clamp(current * factor, controls.minDistance, controls.maxDistance);
    },
    resetView() { if (!walking && !tween) fit(false); touch(); },
    steer(forward, turn) { drive.forward = forward; drive.turn = turn; },
    setOutside(next, show) {
      const rebuilt = next.roof !== outside.roof;
      outside = next; exterior = show;
      if (rebuilt && lastLayout) this.setLayout(...lastLayout); else { dressOutside(); applyMode(); }
      light();
    },
    setStage(next) {
      if (next === stage) return;
      const before = stage; stage = next; applyMode();
      if (walking || tween) return;
      if (next === 0) orbitTo(new THREE.Vector3(0, Math.cos(0.07), Math.sin(0.07)));
      else if (before === 0) orbitTo(new THREE.Vector3(0.75, 0.7, 0.85));
    },
    setAutoRotate(on) { controls.autoRotate = on; touch(); },
    setParallax(x, y) { parallax.x = x; parallax.y = y; touch(); },
    setSun(position, north) { study = position ? { sun: position, north } : null; light(); },
    dispose() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      controls.dispose();
      canvas.removeEventListener("wheel", pageScroll, true);
      canvas.removeEventListener("pointerdown", down); canvas.removeEventListener("pointermove", drag); canvas.removeEventListener("pointerup", up); canvas.removeEventListener("pointercancel", up);
      canvas.removeEventListener("dblclick", stepIn);
      window.removeEventListener("keydown", keys); window.removeEventListener("keyup", keys);
      if (content) disposeTree(content);
      disposeTree(outdoor); disposeTree(heavens);
      environmentTarget.dispose();
      disposeTree(ground); disposeTree(yard);
      pmrem.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
