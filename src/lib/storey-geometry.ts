import type { Layout } from "./layout-types";

/** Elevations in canvas units: each floor clears the tallest wall below it. */
export function storeyElevations(floors: Layout[], fallbackHeight = 56, clearance = 1): number[] {
  let elevation = 0;
  return floors.map(floor => {
    const base = elevation;
    const heights = floor.walls.map(w => w.height ?? fallbackHeight).filter(h => Number.isFinite(h) && h > 0);
    elevation += (heights.length ? Math.max(...heights) : fallbackHeight) + clearance;
    return base;
  });
}