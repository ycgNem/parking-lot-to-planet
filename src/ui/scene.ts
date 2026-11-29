import { ANIMALS, SITES } from "../data/content";
import { ANIMAL_IDS, type AnimalId, type HabitatId, type OrganismId } from "../data/types";
import type { GameState, Patch } from "../sim/state";
import type { Assets, ImageKey } from "./assets";
import {
  arrivalRect,
  GROUND_Y,
  PATCH_SPRITE_H,
  PATCH_W,
  PAVEMENT_RISE,
  PAVEMENT_TOP,
  patchLayout,
  SCENE_H,
  SCENE_W,
} from "./layout";

export interface SceneInput {
  state: GameState;
  selected: number | null;
  /** Seconds since page load, for animation. */
  time: number;
  reducedMotion: boolean;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: string;
}

const CREAM = "#f2ead3";
const YELLOW = "#e8c547";
const RAIN = "#57a3c4";
const EDGE = "#1c1410";
const DUST = ["#74777f", "#a9aaae", "#4a4d57", "#8f6a43"];
const LEAF = ["#62a544", "#9ccf5a", "#d3e88a", "#3a7a3a"];
const SPARK = ["#f2ead3", "#e8c547", "#d3e88a"];

/** Horizontal positions, inside a 40px patch, for small sprites. Chosen to look scattered. */
const SLOTS = [1, 21, 11, 26, 6, 16, 23, 3, 13];

/**
 * How each species moves. Motion is drawn here, never as generated frames (ART section 6).
 * `height` is how far above the ground it keeps: fliers hover there, perchers sit there.
 * Every animal sprite faces right, and is mirrored when it travels left.
 */
type Motion = "walk" | "hop" | "hover" | "swoop" | "perch" | "roam";
const ANIMAL_MOTION: Record<AnimalId, { motion: Motion; height: number; speed: number }> = {
  bees: { motion: "hover", height: 22, speed: 1.3 },
  moths: { motion: "hover", height: 34, speed: 0.8 },
  woodlice: { motion: "walk", height: 0, speed: 0.22 },
  beetles: { motion: "walk", height: 0, speed: 0.35 },
  snails: { motion: "walk", height: 0, speed: 0.08 },
  sparrows: { motion: "hop", height: 0, speed: 0.5 },
  squirrels: { motion: "hop", height: 0, speed: 0.6 },
  rabbits: { motion: "hop", height: 0, speed: 0.4 },
  geese: { motion: "walk", height: 0, speed: 0.15 },
  swallows: { motion: "swoop", height: 50, speed: 0.55 },
  bats: { motion: "swoop", height: 58, speed: 0.4 },
  frogs: { motion: "hop", height: 0, speed: 0.25 },
  fox: { motion: "roam", height: 0, speed: 0.12 },
  owl: { motion: "perch", height: 36, speed: 0 },
  heron: { motion: "perch", height: 0, speed: 0 },
  hawkMoths: { motion: "hover", height: 26, speed: 1.1 },
  darklings: { motion: "walk", height: 0, speed: 0.3 },
  quail: { motion: "walk", height: 0, speed: 0.45 },
  jackrabbits: { motion: "hop", height: 0, speed: 0.55 },
  lizards: { motion: "walk", height: 0, speed: 0.6 },
  coyote: { motion: "roam", height: 0, speed: 0.14 },
};

/** Sprites shown for a population: one once it arrives, more as it grows. */
function herd(population: number): number {
  if (population >= 10) return 3;
  if (population >= 5) return 2;
  return population > 0 ? 1 : 0;
}

export function soilTier(level: number): number {
  if (level <= 0) return 0;
  if (level <= 2) return 1;
  if (level <= 5) return 2;
  if (level <= 8) return 3;
  return 4;
}

export function stageOf(habitat: HabitatId, maturity: number): 1 | 2 | 3 {
  const [low, high] = habitat === "woodland" ? [0.3, 0.75] : [0.35, 0.85];
  if (maturity < low) return 1;
  return maturity < high ? 2 : 3;
}

/** Plants per patch of a habitat needed for its sprite to reach stage 1, 2 and 3. Compost grows nothing. */
const POPULATION_STAGES: Record<HabitatId, readonly [number, number, number] | null> = {
  meadow: [1, 10, 40],
  woodland: [1, 2, 5],
  wetland: [1, 5, 20],
  compost: null,
  scrub: [1, 8, 30],
};

/** 0 (nothing planted here yet) to 3, from how many of the habitat's plants each of its patches holds. */
export function populationStage(habitat: HabitatId, perPatch: number): 0 | 1 | 2 | 3 {
  const steps = POPULATION_STAGES[habitat];
  if (!steps) return 3;
  if (perPatch < steps[0]) return 0;
  if (perPatch < steps[1]) return 1;
  return perPatch < steps[2] ? 2 : 3;
}

/** How many sprites to show for an owned count: 1, 10, 25, 50, 100 each add one. */
function tiers(count: number): number {
  if (count >= 100) return 5;
  if (count >= 50) return 4;
  if (count >= 25) return 3;
  if (count >= 10) return 2;
  return count >= 1 ? 1 : 0;
}

export class Scene {
  private readonly ctx: CanvasRenderingContext2D;
  private particles: Particle[] = [];
  private life = 0;
  private flash = 0;
  private lastStage: (number | null)[] = [];
  /** Left edge of the first patch column and the width of a column, for the site being drawn. */
  private x0 = 8;
  private step = PATCH_W;

  constructor(
    readonly canvas: HTMLCanvasElement,
    private readonly assets: Assets,
  ) {
    canvas.width = SCENE_W;
    canvas.height = SCENE_H;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D is not available");
    ctx.imageSmoothingEnabled = false;
    this.ctx = ctx;
  }

  /** 0 (barren) to 1 (alive): the smoothed value behind the backdrop cross-fade. */
  get lifeLevel(): number {
    return this.life;
  }

  /** A puff of particles, e.g. dust under the broom or leaves on a purchase. */
  burst(x: number, y: number, kind: "dust" | "leaf" | "spark", count: number): void {
    const colors = kind === "dust" ? DUST : kind === "leaf" ? LEAF : SPARK;
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI - Math.PI;
      const speed = 12 + Math.random() * 30;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - (kind === "dust" ? 0 : 14),
        life: 0.4 + Math.random() * 0.5,
        color: colors[Math.floor(Math.random() * colors.length)] ?? CREAM,
      });
    }
    if (this.particles.length > 400) this.particles.splice(0, this.particles.length - 400);
  }

  /** A brief full-scene flash for big moments. */
  celebrate(): void {
    this.flash = 1;
  }

  draw(input: SceneInput, dt: number): void {
    const { ctx } = this;
    const { state, time } = input;
    const run = state.run;
    const still = input.reducedMotion;
    const site = SITES[run.siteId];
    const count = run.patches.length;
    const layout = patchLayout(count);
    this.x0 = layout.x0;
    this.step = layout.step;
    const step = layout.step;
    const col = (index: number): number => layout.x0 + index * step;
    /** A full-width sprite is centred on its column, overlapping its neighbours where columns are narrow. */
    const wide = (index: number): number => col(index) - (PATCH_W - step) / 2;

    ctx.clearRect(0, 0, SCENE_W, SCENE_H);
    this.drawBackdrop(state, dt);
    if (!still) this.drawMotes(time);

    const meadows = this.patchesOf(run.patches, "meadow");
    const wetlands = this.patchesOf(run.patches, "wetland");
    const composts = this.patchesOf(run.patches, "compost");
    const woodlands = this.patchesOf(run.patches, "woodland");
    const scrubs = this.patchesOf(run.patches, "scrub");
    const open = run.patches.map((patch, index) => (patch.open ? index : -1)).filter((index) => index >= 0);
    const closed = run.patches.map((patch, index) => (patch.open ? -1 : index)).filter((index) => index >= 0);
    const planted = open.filter((index) => run.patches[index]?.habitat);
    const target = run.patches.findIndex((patch) => !patch.open);
    const byHabitat: Record<HabitatId, number[]> = { meadow: meadows, wetland: wetlands, compost: composts, woodland: woodlands, scrub: scrubs };

    // Plants owned per patch of each habitat: a patch only looks as grown as what is planted in it.
    const org = run.organisms;
    const residents: Record<HabitatId, number> = {
      meadow: (org.grass + org.wildflower + org.sedges + org.shrubs) / Math.max(1, meadows.length),
      woodland: (org.trees + org.ferns) / Math.max(1, woodlands.length),
      wetland: org.reeds / Math.max(1, wetlands.length),
      compost: 0,
      scrub: (org.sagebrush + org.succulents + org.mesquite) / Math.max(1, scrubs.length),
    };

    // Underground. Where the row stops just short of the scene edge, the margins continue its soil;
    // a short row (the Rooftop) sits in the backdrop like a planter instead.
    const last = count - 1;
    const margins = layout.x0 > 0 && layout.x0 <= PATCH_W && step === PATCH_W;
    run.patches.forEach((patch, index) => {
      const key = `soil_${patch.open ? soilTier(patch.soil) : 0}` as ImageKey;
      // Alternate columns are mirrored so neighbours on the same tier do not visibly repeat.
      const flip = index % 2 === 1;
      this.column(key, col(index), GROUND_Y, flip);
      if (margins && index === 0) this.column(key, col(index) - PATCH_W, GROUND_Y, !flip);
      if (margins && index === last) this.column(key, col(index) + PATCH_W, GROUND_Y, !flip);
    });
    if (layout.x0 > PATCH_W) {
      ctx.fillStyle = EDGE;
      ctx.fillRect(layout.x0 - 1, GROUND_Y, 1, SCENE_H - GROUND_Y);
      ctx.fillRect(layout.x0 + count * step, GROUND_Y, 1, SCENE_H - GROUND_Y);
    }
    const rooted = [...meadows, ...woodlands, ...scrubs];
    this.spread(tiers(org.grass + org.shrubs * 2 + org.sagebrush + (org.trees + org.ferns + org.mesquite) * 5), rooted, (index) =>
      this.column("under_roots", col(index), GROUND_Y, index % 2 === 1),
    );
    this.spread(tiers(org.fungi), composts.length > 0 ? [...composts, ...planted] : planted, (index) =>
      this.column("under_mycelium", col(index), GROUND_Y, index % 2 === 1),
    );
    this.spread(tiers(org.worms), planted, (index) => this.column("under_worms", col(index), GROUND_Y, index % 2 === 1));
    // Poison fades out of the ground as it is cleaned.
    run.patches.forEach((patch, index) => {
      if (patch.toxin <= 0 || patch.toxinMax <= 0) return;
      ctx.globalAlpha = 0.3 + 0.7 * Math.min(1, patch.toxin / patch.toxinMax);
      this.column("under_toxin", col(index), GROUND_Y, index % 2 === 1);
      ctx.globalAlpha = 1;
    });

    // Surface
    run.patches.forEach((patch, index) => {
      const y = GROUND_Y - PATCH_SPRITE_H;
      if (!patch.open) {
        const left = patch.rubbleMax > 0 ? patch.rubble / patch.rubbleMax : 1;
        const wear = index !== target || left > 0.66 ? "intact" : left > 0.33 ? "cracked" : "broken";
        this.column(`${site.ground}_${wear}` as ImageKey, col(index), GROUND_Y - PAVEMENT_RISE);
        if (index === target) {
          const piles = Math.ceil(left * 3);
          const rubble: ImageKey[] = ["rubble_a", "rubble_b", "rubble_c"];
          const gap = (step - 16) / 2;
          for (let i = 0; i < piles; i++) {
            this.image(rubble[i] ?? "rubble_a", col(index) + Math.round(i * gap), PAVEMENT_TOP - 16);
          }
        }
        return;
      }
      if (!patch.habitat) {
        this.column("patch_bare", col(index), y);
        this.lastStage[index] = null;
        return;
      }
      // A woodland or scrub that grows with nothing planted in it (Old Growth) is drawn by its age alone.
      const selfGrown =
        (patch.habitat === "woodland" || patch.habitat === "scrub") && residents[patch.habitat] <= 0 && patch.maturity > 0;
      const aged = stageOf(patch.habitat, patch.maturity);
      const stage = selfGrown ? aged : Math.min(aged, populationStage(patch.habitat, residents[patch.habitat]));
      const before = this.lastStage[index];
      if (before !== undefined && before !== null && stage > before) {
        this.burst(col(index) + step / 2, GROUND_Y - 10, "leaf", 14);
      }
      this.lastStage[index] = stage;
      if (stage === 0) {
        this.column("patch_bare", col(index), y);
        return;
      }
      const key = `patch_${patch.habitat}_${stage}` as ImageKey;
      const amp = still || patch.habitat === "compost" ? 0 : 1;
      this.sway(key, wide(index), y, time, index * 1.7, amp);
    });

    // Organisms bought show up as small sprites on patches of their habitat.
    const small = (id: OrganismId, key: ImageKey, where: number[], slotShift: number, alt?: ImageKey, baseY = GROUND_Y): void => {
      let n = 0;
      this.spread(tiers(org[id]), where, (index, nth) => {
        const use = alt && n % 2 === 1 ? alt : key;
        n += 1;
        const img = this.assets.get(use);
        if (!img) return;
        const slot = SLOTS[(nth * 2 + slotShift + index) % SLOTS.length] ?? 0;
        const x = col(index) + Math.min(Math.round((slot * step) / PATCH_W), step - img.width);
        this.sway(use, x, baseY - img.height + 1, time, index + nth * 2.3 + slotShift, still ? 0 : 1);
      });
    };
    // Lichen is the one thing that grows on the sealed ground itself.
    if (closed.length > 0) small("lichen", "org_lichen", closed, 6, undefined, PAVEMENT_TOP);
    else small("lichen", "org_lichen", open, 6);
    small("moss", "org_moss", open, 4);
    // Biocrust, like lichen, lives on whatever ground there is.
    if (closed.length > 0) small("biocrust", "org_biocrust", closed, 2, undefined, PAVEMENT_TOP);
    else small("biocrust", "org_biocrust", open, 2);
    small("mesquite", "org_mesquite", scrubs, 3);
    small("sagebrush", "org_sagebrush", scrubs, 0);
    small("succulents", "org_succulent", scrubs, 5);
    small("fungi", "org_fungi", composts.length > 0 ? composts : planted, 2);
    small("reeds", "org_reeds", wetlands, 1);
    small(
      "trees",
      "org_sapling",
      woodlands.filter((index) => (run.patches[index]?.maturity ?? 1) < 0.3),
      3,
    );
    small("ferns", "org_fern", woodlands, 7);
    small("shrubs", "org_shrub", meadows, 8);
    small("sedges", "org_sedge", meadows, 3);
    small("grass", "org_grass", meadows, 0);
    small("wildflower", "org_wildflower", meadows, 5, "org_wildflower_b");

    this.drawAnimals(run.animals, byHabitat, planted, still ? 0 : time);

    // Buffs
    const soak = run.buffs.find((buff) => buff.kind === "soak");
    if (soak && soak.patch !== null) this.sparkle(col(soak.patch), time, RAIN);
    if (run.buffs.some((buff) => buff.kind === "swarm")) {
      for (const index of meadows) {
        const bob = still ? 0 : Math.round(Math.sin(time * 5 + index) * 2);
        this.image("arrival_pollinatorSwarm", col(index) + (step - 32) / 2, GROUND_Y - 44 + bob);
      }
    }
    if (run.buffs.some((buff) => buff.kind === "rain")) this.rain(time);

    // Selection and tending markers
    if (input.selected !== null && input.selected < count) this.brackets(col(input.selected), 22, step, SCENE_H - 24);
    if (run.tended !== null) {
      const x = Math.round(col(run.tended) + step / 2);
      const bob = still ? 0 : Math.round(Math.sin(time * 3));
      ctx.fillStyle = YELLOW;
      ctx.fillRect(x - 2, 14 + bob, 5, 1);
      ctx.fillRect(x - 1, 15 + bob, 3, 1);
      ctx.fillRect(x, 16 + bob, 1, 1);
    }

    if (run.arrival) {
      const rect = arrivalRect(run.arrival, run.time);
      const fading = run.arrival.expires - run.time < 3 && Math.floor(time * 6) % 2 === 0;
      if (!fading) this.image(`arrival_${run.arrival.id}` as ImageKey, rect.x, rect.y);
      if (Math.random() < 0.3) this.burst(rect.x + rect.w / 2, rect.y + rect.h / 2, "spark", 1);
    }

    this.drawParticles(dt);

    if (this.flash > 0) {
      ctx.globalAlpha = Math.min(0.6, this.flash) * (still ? 0.3 : 1);
      ctx.fillStyle = CREAM;
      ctx.fillRect(0, 0, SCENE_W, SCENE_H);
      ctx.globalAlpha = 1;
      this.flash = Math.max(0, this.flash - dt * 1.5);
    }
  }

  /** Every species that has arrived, moving about the habitat it lives in. `time` is 0 for reduced motion. */
  private drawAnimals(
    animals: Record<AnimalId, number>,
    byHabitat: Record<HabitatId, number[]>,
    planted: number[],
    time: number,
  ): void {
    const { x0, step } = this;
    ANIMAL_IDS.forEach((id, species) => {
      const shown = herd(animals[id]);
      if (shown === 0) return;
      const key = `animal_${id}` as ImageKey;
      const img = this.assets.get(key);
      if (!img) return;
      const home = byHabitat[ANIMALS[id].home];
      const where = home.length > 0 ? home : planted;
      if (where.length === 0) return;
      const { motion, height, speed } = ANIMAL_MOTION[id];
      const rowLeft = x0 + (planted[0] ?? 0) * step;
      const rowRight = x0 + ((planted[planted.length - 1] ?? 0) + 1) * step;
      for (let n = 0; n < shown; n++) {
        const seed = species * 2.39 + n * 4.1;
        const patch = where[(n + species) % where.length] ?? 0;
        const centre = x0 + patch * step + step / 2;
        const reach = Math.max(2, step / 2 - img.width / 2);
        const t = time * speed + seed;
        let x = centre;
        let y = GROUND_Y - img.height + 1;
        let heading = 1;
        switch (motion) {
          case "walk":
            x = centre + Math.sin(t) * reach;
            heading = Math.cos(t);
            break;
          case "hop":
            x = centre + Math.sin(t) * reach;
            heading = Math.cos(t);
            // A hop only while it is actually covering ground.
            if (Math.abs(heading) > 0.25) y -= Math.round(Math.abs(Math.sin(t * 9)) * 3);
            break;
          case "roam": {
            const middle = (rowLeft + rowRight) / 2;
            x = middle + Math.sin(t) * Math.max(4, (rowRight - rowLeft) / 2 - img.width / 2);
            heading = Math.cos(t);
            break;
          }
          case "hover":
            x = centre + Math.sin(t) * 9 + Math.sin(t * 2.7) * 3;
            y = GROUND_Y - height - img.height / 2 + Math.cos(t * 1.3) * 4;
            heading = Math.cos(t) + Math.cos(t * 2.7) * 0.9;
            break;
          case "swoop":
            x = SCENE_W / 2 + Math.sin(t) * (SCENE_W / 2 - 20);
            y = GROUND_Y - height + Math.sin(t * 2 + seed) * 10;
            heading = Math.cos(t);
            break;
          case "perch":
            x = centre + ((n % 2 === 0 ? -1 : 1) * reach) / 2;
            // Away from its own habitat there is nothing to perch on, so it stands on the ground.
            y = GROUND_Y - (home.length > 0 ? height : 0) - img.height + 1;
            heading = n % 2 === 0 ? 1 : -1;
            break;
        }
        this.image(key, x - img.width / 2, y, heading < 0);
      }
    });
  }

  private patchesOf(patches: Patch[], habitat: HabitatId): number[] {
    const out: number[] = [];
    patches.forEach((patch, index) => {
      if (patch.open && patch.habitat === habitat) out.push(index);
    });
    return out;
  }

  /** Deals `count` items round-robin across `where`, calling `place(patchIndex, nthOnThatPatch)`. */
  private spread(count: number, where: number[], place: (index: number, nth: number) => void): void {
    if (where.length === 0) return;
    for (let i = 0; i < count; i++) {
      const index = where[i % where.length];
      if (index !== undefined) place(index, Math.floor(i / where.length));
    }
  }

  private drawBackdrop(state: GameState, dt: number): void {
    const run = state.run;
    const earned = ["pollination", "decomposition", "retention", "canopy"].filter(
      (id) => run.functions[id as keyof typeof run.functions],
    ).length;
    const maturity = run.patches.reduce((sum, patch) => sum + (patch.habitat ? patch.maturity : 0), 0);
    const targetLife = 0.6 * (earned / 4) + 0.4 * (maturity / Math.max(1, run.patches.length));
    this.life += (targetLife - this.life) * Math.min(1, dt * 0.8);
    const base = SITES[run.siteId].backdrop;
    const barren = this.assets.get(`bg_${base}_barren` as ImageKey);
    const alive = this.assets.get(`bg_${base}_alive` as ImageKey);
    const { ctx } = this;
    if (barren) ctx.drawImage(barren, 0, 0);
    else {
      ctx.fillStyle = "#a9aaae";
      ctx.fillRect(0, 0, SCENE_W, GROUND_Y);
      ctx.fillStyle = "#2a1d16";
      ctx.fillRect(0, GROUND_Y, SCENE_W, SCENE_H - GROUND_Y);
    }
    if (alive && this.life > 0.01) {
      ctx.globalAlpha = Math.min(1, this.life);
      ctx.drawImage(alive, 0, 0);
      ctx.globalAlpha = 1;
    }
  }

  private image(key: ImageKey, x: number, y: number, flip = false): void {
    const img = this.assets.get(key);
    if (!img) return;
    if (!flip) {
      this.ctx.drawImage(img, Math.round(x), Math.round(y));
      return;
    }
    this.ctx.save();
    this.ctx.translate(Math.round(x) + img.width, Math.round(y));
    this.ctx.scale(-1, 1);
    this.ctx.drawImage(img, 0, 0);
    this.ctx.restore();
  }

  /**
   * Draws a patch-wide sprite into one column: whole where columns are a full sprite wide, and its
   * middle slice where they are narrower, so ground and soil never spill into the next patch.
   */
  private column(key: ImageKey, x: number, y: number, flip = false): void {
    const img = this.assets.get(key);
    if (!img) return;
    const width = Math.min(this.step, img.width);
    const inset = Math.floor((img.width - width) / 2);
    const { ctx } = this;
    if (!flip) {
      ctx.drawImage(img, inset, 0, width, img.height, Math.round(x), Math.round(y), width, img.height);
      return;
    }
    ctx.save();
    ctx.translate(Math.round(x) + width, Math.round(y));
    ctx.scale(-1, 1);
    ctx.drawImage(img, inset, 0, width, img.height, 0, 0, width, img.height);
    ctx.restore();
  }

  /** Draws a sprite row by row with a sideways sine offset that grows toward the top. */
  private sway(key: ImageKey, x: number, y: number, time: number, phase: number, amplitude: number): void {
    const img = this.assets.get(key);
    if (!img) return;
    if (amplitude <= 0) {
      this.ctx.drawImage(img, Math.round(x), Math.round(y));
      return;
    }
    const h = img.height;
    for (let row = 0; row < h; row++) {
      const lift = 1 - row / h;
      const offset = Math.round(Math.sin(time * 1.4 + phase + row * 0.12) * amplitude * lift * 1.6);
      this.ctx.drawImage(img, 0, row, img.width, 1, Math.round(x) + offset, Math.round(y) + row, img.width, 1);
    }
  }

  private brackets(x: number, y: number, w: number, h: number): void {
    const { ctx } = this;
    ctx.fillStyle = CREAM;
    const arm = 5;
    for (const [cx, dx] of [
      [x, 1],
      [x + w - 1, -1],
    ] as const) {
      for (const [cy, dy] of [
        [y, 1],
        [y + h - 1, -1],
      ] as const) {
        ctx.fillRect(dx > 0 ? cx : cx - arm + 1, cy, arm, 1);
        ctx.fillRect(cx, dy > 0 ? cy : cy - arm + 1, 1, arm);
      }
    }
  }

  private sparkle(x: number, time: number, color: string): void {
    const { ctx } = this;
    ctx.fillStyle = color;
    for (let i = 0; i < 10; i++) {
      const px = x + ((i * 17 + Math.floor(time * 9) * 7) % this.step);
      const py = 30 + ((i * 29 + Math.floor(time * 13) * 11) % 56);
      ctx.fillRect(px, py, 1, 2);
    }
  }

  private rain(time: number): void {
    const { ctx } = this;
    ctx.fillStyle = RAIN;
    for (let i = 0; i < 46; i++) {
      const x = (i * 37 + time * 90) % SCENE_W;
      const y = (i * 53 + time * 260) % GROUND_Y;
      ctx.fillRect(Math.round(x), Math.round(y), 1, 3);
    }
  }

  /**
   * Motes drifting slowly through the light above the ground: dust and seed fluff over barren ground,
   * with pollen joining them as the site comes alive. Each one's path comes from its index and the
   * time, so nothing is stored.
   */
  private drawMotes(time: number): void {
    const { ctx } = this;
    const life = this.life;
    const count = 16 + Math.round(life * 18);
    for (let i = 0; i < count; i++) {
      const phase = i * 7.31;
      const speed = 2 + ((i * 13) % 7);
      const x = Math.round(((i * 53 + time * speed) % (SCENE_W + 20)) - 10);
      const y = Math.round(6 + ((i * 37) % (GROUND_Y - 20)) + Math.sin(time * 0.6 + phase) * 4);
      const twinkle = Math.sin(time * 1.2 + phase * 2);
      if (twinkle < -0.4) continue;
      ctx.globalAlpha = 0.3 + 0.5 * Math.max(0, twinkle);
      ctx.fillStyle = life > 0.3 && i % 3 === 0 ? LEAF[2] ?? CREAM : i % 4 === 1 ? YELLOW : CREAM;
      if (i % 5 === 0) {
        // Seed fluff: a little cross.
        ctx.fillRect(x - 1, y, 3, 1);
        ctx.fillRect(x, y - 1, 1, 3);
      } else {
        ctx.fillRect(x, y, 1, 1);
      }
    }
    ctx.globalAlpha = 1;
  }

  private drawParticles(dt: number): void {
    const { ctx } = this;
    for (const p of this.particles) {
      p.life -= dt;
      p.vy += 90 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.life > 0) {
        ctx.fillStyle = p.color;
        ctx.fillRect(Math.round(p.x), Math.round(p.y), 1, 1);
      }
    }
    this.particles = this.particles.filter((p) => p.life > 0);
  }
}
