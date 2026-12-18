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
const FURN_BUILDERS = { sofa: buildSofa, bed: buildBed, plant: buildPlant, tv_unit: buildTv, car: buildCar };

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
  g.add(box(w - 0.6, DOOR_H - 0.4, 2, oak, 0, DOOR_H / 2, 0));
  g.add(box(w * 0.7, 15, 2.5, inset, 0, 12, 0));
  g.add(box(w * 0.7, 15, 2.5, inset, 0, 31, 0));
  for (const s of [1, -1]) {
    const lever = cyl(0.4, 0.4, 5, steel, w / 2 - 6, 22, s * 2.2, 10);
    lever.rotation.z = Math.PI / 2;
    g.add(lever);
    g.add(cyl(1, 1, 0.6, steel, w / 2 - 4, 22, s * 1.4, 12).rotateX(Math.PI / 2));
  }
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
  const glass = new THREE.MeshStandardMaterial({ color: "#cfe1ea", roughness: 0.04, metalness: 0.2, transparent: true, opacity: 0.3, depthWrite: false });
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

export function buildLayoutGroup(layout: Layout, preset: MaterialPreset, floorPreset: FloorPreset = "oak") {
  const root = new THREE.Group();
  root.scale.setScalar(PX);
  const wallMat = wallMaterial(preset);

  // Bounds for floor
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const extend = (x: number, y: number) => { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); };
  layout.walls.forEach((w) => wallPoints(w, 12).forEach((p) => extend(p.x, p.y)));
  layout.furniture.forEach((f) => extend(f.x, f.y));
  if (!isFinite(minX)) { minX = 260; maxX = 460; minY = 160; maxY = 360; }

  const texture = floorPreset === "oak" || floorPreset === "walnut" ? floorTexture().clone() : patternedFloor(floorPreset);
  const tile = floorPreset === "tile" ? 48 : 80;
  texture.repeat.set((maxX - minX + 20) / tile, (maxY - minY + 20) / tile);
  // The floor is a finished slab with a visible edge, so the building sits on something solid.
  const edge = std("#d9d6d0", 0.9);
  const floor = new THREE.Mesh(new THREE.BoxGeometry(maxX - minX + 20, 3, maxY - minY + 20), [edge, edge, new THREE.MeshStandardMaterial({ map: texture, color: floorPreset === "walnut" ? surfaceColor('--surface-floor-walnut') : new THREE.Color(), roughness: floorPreset === "tile" ? 0.45 : 0.62 }), edge, edge, edge]);
  floor.position.set((minX + maxX) / 2 - OFFSET_X, -1.4, (minY + maxY) / 2 - OFFSET_Z);
  floor.receiveShadow = true; floor.castShadow = true;
  root.add(floor);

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

  for (const f of layout.furniture) {
    const g = FURN_BUILDERS[f.type]();
    g.position.set(f.x - OFFSET_X, 0, f.y - OFFSET_Z);
    g.rotation.y = -(f.rotation * Math.PI) / 180;
    g.scale.setScalar(f.scale);
    root.add(g);
  }
  return { root, center: new THREE.Vector3(((minX + maxX) / 2 - OFFSET_X) * PX, 0, ((minY + maxY) / 2 - OFFSET_Z) * PX), radius: (Math.hypot(maxX - minX, maxY - minY) / 2) * PX };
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
  dispose: () => void;
}

export function createViewer(container: HTMLElement, opts: { autoRotate?: boolean | undefined; enableZoom?: boolean | undefined; onReady?: (() => void) | undefined; /** Called when the camera turns: its angle around the model in degrees. */ onTurn?: ((degrees: number) => void) | undefined } = {}): Viewer {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.96;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);
  container.appendChild(renderer.domElement);
  renderer.domElement.style.display = "block";
  renderer.domElement.style.width = "100%";
  renderer.domElement.style.height = "100%";

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const environment = new RoomEnvironment();
  const environmentTarget = pmrem.fromScene(environment, 0.04);
  scene.environment = environmentTarget.texture;
  environment.dispose();
  scene.environmentIntensity = 0.5;

  scene.add(new THREE.HemisphereLight(0xffffff, 0xb8ab99, 0.26));
  const sun = new THREE.DirectionalLight(0xfff1dc, 2.6);
  sun.position.set(10, 18, 8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = sun.shadow.camera.bottom = -14;
  sun.shadow.camera.right = sun.shadow.camera.top = 14;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
  sun.shadow.radius = 4;
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xc7d2fe, 0.45);
  fill.position.set(-10, 8, -6);
  scene.add(fill);

  const groundShade = new THREE.ShadowMaterial({ opacity: 0.2 });
  const ground = new THREE.Mesh(new THREE.CircleGeometry(40, 64), groundShade);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 500);
  camera.position.set(14, 12, 14);
  const controls = new OrbitControls(camera, renderer.domElement);
  // A viewer people explore owns its gestures (one finger turns, two fingers zoom); a decorative one lets the page scroll.
  renderer.domElement.style.touchAction = (opts.enableZoom ?? true) ? "none" : "pan-y";
  const pageScroll = (event: WheelEvent) => {
    if (!event.ctrlKey && !event.metaKey) event.stopImmediatePropagation();
  };
  renderer.domElement.addEventListener("wheel", pageScroll, { capture: true, passive: true });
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
  const parallax = { x: 0, y: 0 };
  const focus = new THREE.Vector3();
  let reach = 8, study: { sun: SunPosition; north: number } | null = null, turned = NaN;
  let goal: number | null = null, framed = false;
  const offset = new THREE.Vector3();
  controls.addEventListener("start", () => { goal = null; });
  /** Frame the model around its centre; `keepAngle` keeps the direction the person is looking from. */
  const fit = (keepAngle: boolean) => {
    const verticalFov = THREE.MathUtils.degToRad(camera.fov);
    const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * camera.aspect);
    const d = reach / Math.sin(Math.min(verticalFov, horizontalFov) / 2) * 1.2;
    controls.maxDistance = Math.max(60, d * 2);
    if (keepAngle) offset.copy(camera.position).sub(controls.target).normalize(); else offset.set(0.75, 0.7, 0.85).normalize();
    controls.target.copy(focus);
    camera.position.copy(focus).addScaledVector(offset, d * 1.33);
    goal = null;
  };
  const light = () => {
    sun.target.position.copy(focus); sun.target.updateMatrixWorld();
    const span = Math.max(14, reach * 1.6);
    sun.shadow.camera.left = sun.shadow.camera.bottom = -span; sun.shadow.camera.right = sun.shadow.camera.top = span;
    sun.shadow.camera.far = span * 8; sun.shadow.camera.updateProjectionMatrix();
    if (!study) { sun.position.set(focus.x + 10, 18, focus.z + 8); sun.intensity = 2.6; sun.color.set(0xfff1dc); fill.intensity = 0.45; groundShade.opacity = 0.2; return; }
    const el = THREE.MathUtils.degToRad(Math.max(study.sun.elevation, 1)), az = THREE.MathUtils.degToRad(study.sun.azimuth + study.north), d = span * 2.5;
    sun.position.set(focus.x + Math.cos(el) * Math.sin(az) * d, Math.sin(el) * d, focus.z - Math.cos(el) * Math.cos(az) * d);
    const day = THREE.MathUtils.clamp(study.sun.elevation / 12, 0, 1), high = THREE.MathUtils.clamp(study.sun.elevation / 45, 0, 1);
    sun.intensity = 3 * day; sun.color.set(0xff9a4d).lerp(new THREE.Color(0xfff7ea), high);
    fill.intensity = 0.15 + 0.25 * day; groundShade.opacity = 0.1 + 0.25 * day;
  };

  const resize = () => {
    const w = container.clientWidth || 1, h = container.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();

  let raf = 0, ready = false;
  const loop = () => {
    raf = requestAnimationFrame(loop);
    pivot.rotation.y += (parallax.x * 0.25 - pivot.rotation.y) * 0.05;
    pivot.rotation.x += (parallax.y * 0.08 - pivot.rotation.x) * 0.05;
    if (goal !== null) {
      offset.copy(camera.position).sub(controls.target);
      const length = offset.length(), next = length + (goal - length) * 0.2;
      camera.position.copy(controls.target).addScaledVector(offset, next / length);
      if (Math.abs(goal - next) < 0.01) goal = null;
    }
    controls.update();
    if (opts.onTurn) { const a = Math.round(THREE.MathUtils.radToDeg(controls.getAzimuthalAngle()) * 2) / 2; if (a !== turned) { turned = a; opts.onTurn(a); } }
    renderer.render(scene, camera);
    if (!ready && content) { ready = true; opts.onReady?.(); }
  };
  loop();

  return {
    setLayout(layout, preset, refit = false, floorPreset = "oak", stack) {
      if (content) { pivot.remove(content); disposeTree(content); }
      let root: THREE.Group, center: THREE.Vector3, radius: number;
      if (stack && stack.length > 1) {
        // Stack every floor one storey apart so the whole building is visible.
        const all = new THREE.Group(); const box3 = new THREE.Box3();
        const elevations = storeyElevations(stack, WALL_H);
        stack.forEach((l, i) => { const b = buildLayoutGroup(l, preset, floorPreset); b.root.position.y = (elevations[i] ?? 0) * PX; all.add(b.root); });
        box3.setFromObject(all); const size = box3.getSize(new THREE.Vector3());
        root = all; center = box3.getCenter(new THREE.Vector3()); radius = size.length() / 2;
      } else ({ root, center, radius } = buildLayoutGroup(layout, preset, floorPreset));
      content = root;
      pivot.add(root);
      const moved = center.clone().sub(focus);
      focus.copy(center); reach = Math.max(radius, 2); light();
      if (refit) fit(framed);
      // Follow the model when its centre shifts, so turning always stays around the house.
      else { controls.target.add(moved); camera.position.add(moved); }
      framed = true;
    },
    zoomBy(factor) {
      const current = goal ?? camera.position.distanceTo(controls.target);
      goal = THREE.MathUtils.clamp(current * factor, controls.minDistance, controls.maxDistance);
    },
    resetView() { fit(false); },
    setAutoRotate(on) { controls.autoRotate = on; },
    setParallax(x, y) { parallax.x = x; parallax.y = y; },
    setSun(position, north) { study = position ? { sun: position, north } : null; light(); },
    dispose() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      controls.dispose();
      renderer.domElement.removeEventListener("wheel", pageScroll, true);
      if (content) disposeTree(content);
      environmentTarget.dispose();
      disposeTree(ground);
      pmrem.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
