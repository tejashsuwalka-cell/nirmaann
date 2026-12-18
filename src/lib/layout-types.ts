export interface Wall { id: string; x1: number; y1: number; x2: number; y2: number; thickness: number; height?: number | undefined; color?: string | undefined; /** Signed bulge of the wall midpoint from its straight line, in px; absent or 0 = straight. */ curve?: number | undefined }
export interface Door { id: string; wallId?: string | undefined; x: number; y: number; width: number; swing?: "left" | "right" | undefined; /** Absent = a hinged door; "garage" = a wide overhead garage door. */ kind?: "garage" | undefined }
export interface WindowItem { id: string; wallId?: string | undefined; x: number; y: number; width: number; height?: number | undefined; sillHeight?: number | undefined }
export type FurnitureType = "sofa" | "bed" | "plant" | "tv_unit" | "car" | "rug" | "dining" | "kitchen" | "wardrobe" | "lamp" | "armchair" | "coffee_table" | "desk" | "toilet" | "basin" | "stairs";
export interface FurnitureItem { id: string; type: FurnitureType; x: number; y: number; rotation: number; scale: number }
export interface Layout { walls: Wall[]; doors: Door[]; windows: WindowItem[]; furniture: FurnitureItem[] }
export const emptyLayout = (): Layout => ({ walls: [], doors: [], windows: [], furniture: [] });
