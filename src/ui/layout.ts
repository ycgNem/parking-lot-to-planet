import type { ActiveArrival } from "../sim/state";

// Scene geometry, in logical pixels. docs/ART.md section 3 describes the same layout.
export const SCENE_W = 256;
export const SCENE_H = 144;
export const GROUND_Y = 88;
/** Width of a patch sprite. A site with more patches than fit draws them in narrower columns. */
export const PATCH_W = 40;
export const PATCH_SPRITE_H = 64;
export const SOIL_H = 56;
export const PAVEMENT_H = 16;
/** A pavement sprite is drawn this far above the ground line; its top 5 rows are empty. */
export const PAVEMENT_RISE = 8;
/** Scene y of the top surface of a pavement slab, where rubble sits. */
export const PAVEMENT_TOP = GROUND_Y - PAVEMENT_RISE + 5;

export interface PatchLayout {
  /** Left edge of the first column. */
  x0: number;
  /** Width of one column: a full sprite where they fit, narrower on a wide site. */
  step: number;
}

/** The row of patches is centred; eight patches fill the scene edge to edge in 32px columns. */
export function patchLayout(patchCount: number): PatchLayout {
  const step = patchCount * PATCH_W <= SCENE_W ? PATCH_W : Math.floor(SCENE_W / Math.max(1, patchCount));
  return { x0: Math.floor((SCENE_W - patchCount * step) / 2), step };
}

/** Left edge of a patch's column. */
export function patchX(index: number, patchCount: number): number {
  const { x0, step } = patchLayout(patchCount);
  return x0 + index * step;
}

/** Horizontal centre of a patch's column. */
export function patchCentre(index: number, patchCount: number): number {
  const { x0, step } = patchLayout(patchCount);
  return x0 + index * step + step / 2;
}

/** Index of the patch column under a logical x, or null if outside the row. */
export function patchAt(x: number, patchCount: number): number | null {
  const { x0, step } = patchLayout(patchCount);
  const index = Math.floor((x - x0) / step);
  return index >= 0 && index < patchCount ? index : null;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const ARRIVAL_SIZE = {
  seedDrift: { w: 16, h: 16 },
  rainstorm: { w: 64, h: 32 },
  pollinatorSwarm: { w: 32, h: 32 },
  migration: { w: 32, h: 32 },
  nesting: { w: 16, h: 16 },
} as const;

/** Where an Arrival is drawn at a given run time. Shared by the renderer and click hit-testing. */
export function arrivalRect(arrival: ActiveArrival, runTime: number): Rect {
  const size = ARRIVAL_SIZE[arrival.id];
  const p = Math.min(1, Math.max(0, (runTime - arrival.spawned) / (arrival.expires - arrival.spawned)));
  switch (arrival.id) {
    case "seedDrift":
      return {
        x: Math.round(-size.w + p * (SCENE_W + size.w)),
        y: Math.round(18 + arrival.lane * 30 + Math.sin(p * 12) * 6),
        ...size,
      };
    case "rainstorm":
      return { x: Math.round(-size.w + p * (SCENE_W + size.w)), y: Math.round(2 + arrival.lane * 6), ...size };
    case "migration":
      // A flock crossing the sky from left to right, the way its sprite faces.
      return {
        x: Math.round(-size.w + p * (SCENE_W + size.w)),
        y: Math.round(4 + arrival.lane * 14 + Math.sin(p * 9) * 4),
        ...size,
      };
    case "nesting":
      // A nest carried on the wind, sinking toward the ground.
      return {
        x: Math.round(40 + arrival.lane * 170 + Math.sin(p * 16) * 10),
        y: Math.round(20 + p * 36),
        ...size,
      };
    case "pollinatorSwarm":
      return {
        x: Math.round(30 + arrival.lane * 160 + Math.sin(p * 20) * 12),
        y: Math.round(34 + Math.cos(p * 14) * 8),
        ...size,
      };
  }
}
