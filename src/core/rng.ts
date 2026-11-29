/** Holder for a mulberry32 seed. Lives in the save so randomness is reproducible. */
export interface RngState {
  seed: number;
}

/** Advances the generator and returns a float in [0, 1). */
export function nextRandom(rng: RngState): number {
  rng.seed = (rng.seed + 0x6d2b79f5) | 0;
  let t = rng.seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Picks `count` distinct items in random order. */
export function pickDistinct<T>(rng: RngState, items: readonly T[], count: number): T[] {
  const pool = [...items];
  const out: T[] = [];
  while (out.length < count && pool.length > 0) {
    const index = Math.floor(nextRandom(rng) * pool.length);
    const [item] = pool.splice(index, 1);
    if (item !== undefined) out.push(item);
  }
  return out;
}
