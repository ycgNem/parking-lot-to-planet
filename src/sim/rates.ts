import { D, Decimal } from "../core/num";
import { BALANCE } from "../data/balance";
import { HABITATS, ORGANISMS, SITES } from "../data/content";
import { HABITAT_IDS, ORGANISM_IDS, type HabitatId, type OrganismId, type SiteId } from "../data/types";
import { resolve, type Resolved } from "./modifiers";
import type { GameState, Patch, RunState } from "./state";

/** Things outside the simulation that it needs to know about. */
export interface Env {
  /** The player is present: the game is on screen. Enables Tend and Arrivals. */
  active: boolean;
}

export const IDLE: Env = { active: false };

export type Bottleneck =
  | { kind: "sweep" }
  | { kind: "assign"; patch: number }
  | { kind: "plant" }
  | { kind: "homeless"; organism: OrganismId; habitat: HabitatId }
  | { kind: "water"; efficiency: number }
  /** Nutrients are waiting, but the patch they would go into is still poisoned. */
  | { kind: "contaminated"; patch: number; seconds: number }
  | { kind: "noDecomposers" }
  | { kind: "decomposition"; processed: number }
  | { kind: "maturing"; habitat: HabitatId; maturity: number }
  | { kind: "none" };

export interface OrganismRate {
  /** Biomass per second at full water. */
  gross: Decimal;
  /** Biomass per second right now. */
  net: Decimal;
  /** What one more unit would add at full water. */
  perUnit: Decimal;
}

export interface Rates {
  mods: Resolved;
  habitatMult: Record<HabitatId, number>;
  patchFactor: number[];
  decompMult: number;
  /** Biomass per second from plants that never go dormant. */
  grossFree: Decimal;
  /** Biomass per second from thirsty plants at full water. */
  grossThirsty: Decimal;
  litterFree: Decimal;
  litterThirsty: Decimal;
  decompCapacity: Decimal;
  nutrientYield: number;
  waterCap: number;
  /** How much the open ground soaks up and holds: one for a bare patch, doubling with each soil level. */
  soilSponge: number;
  /** Water held by plants that store it, before `waterCap` multipliers. Part of `waterCap`. */
  waterStored: number;
  /** Rain soaking into open ground, per second. */
  waterRain: number;
  /** Water caught by reeds and sedges, per second. */
  waterCapture: number;
  /** Moss divides the whole site's thirst by this. */
  mossHold: number;
  waterInflow: number;
  waterDemand: number;
  /** Maturity gained per second by a patch of each habitat. */
  growth: Record<HabitatId, number>;
  /** 0 to 1: how fully planted each habitat is, where it needs planting to mature (1 if it does not). */
  planted: Record<HabitatId, number>;
  /** Efficiency of thirsty plants once the pool is empty. */
  dryEfficiency: number;
  /** Efficiency of thirsty plants right now. */
  waterEfficiency: number;
  raining: boolean;
  /** Contamination cleaned per second. */
  cleanupPerSec: number;
  /** The patch being cleaned: the first open one with contamination left. */
  cleaning: number | null;
  biomassPerSec: Decimal;
  litterPerSec: Decimal;
  nutrientsPerSec: Decimal;
  byOrganism: Record<OrganismId, OrganismRate>;
  bottleneck: Bottleneck;
}

export function maturityFactor(habitat: HabitatId, maturity: number): number {
  if (HABITATS[habitat].curve === "woodland") return BALANCE.woodlandPeak * maturity * maturity;
  return BALANCE.youngFactor + (1 - BALANCE.youngFactor) * maturity;
}

/** A patch's own strength from soil and growth, before any temporary boost. Also how hard its plants drink. */
export function patchBase(patch: Patch): number {
  if (!patch.open || !patch.habitat) return 0;
  return BALANCE.soilMultPerLevel ** patch.soil * maturityFactor(patch.habitat, patch.maturity);
}

/** How much one patch contributes to its habitat's multiplier. `tending` is false when nobody is there to tend. */
export function patchContribution(patch: Patch, index: number, run: RunState, tending: boolean): number {
  let factor = patchBase(patch);
  if (factor === 0) return 0;
  if (tending && run.tended === index) factor *= BALANCE.tendMult;
  if (run.buffs.some((buff) => buff.kind === "soak" && buff.patch === index)) factor *= BALANCE.soakMult;
  return factor;
}

/** What the next soil level of a patch costs in Nutrients. */
export function soilCostAt(level: number, mods: Resolved): Decimal {
  return D(BALANCE.soilBaseCost).mul(Decimal.pow(BALANCE.soilCostGrowth, level)).mul(mods.mult("soilCost"));
}

/** The plant a habitat needs before it will mature at full speed, on this site; null if it grows on its own. */
export function growsWith(siteId: SiteId, habitat: HabitatId): { organism: OrganismId; count: number } | null {
  return SITES[siteId].growsWith?.[habitat] ?? HABITATS[habitat].growsWith ?? null;
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

function findBottleneck(run: RunState, rates: Omit<Rates, "bottleneck">): Bottleneck {
  if (!run.patches.some((patch) => patch.open)) return { kind: "sweep" };
  const unassigned = run.patches.findIndex((patch) => patch.open && !patch.habitat);
  if (unassigned >= 0) return { kind: "assign", patch: unassigned };

  for (const id of ORGANISM_IDS) {
    const habitat = ORGANISMS[id].habitat;
    if (habitat && run.organisms[id] > 0 && rates.habitatMult[habitat] === 0) {
      return { kind: "homeless", organism: id, habitat };
    }
  }
  if (rates.biomassPerSec.lte(0)) return { kind: "plant" };

  if (rates.waterEfficiency < 0.99) return { kind: "water", efficiency: rates.waterEfficiency };

  // Poisoned ground binds when the Nutrients for the next soil level are already in hand.
  const poisoned = run.patches.findIndex((patch) => patch.open && patch.habitat && patch.toxin > 0);
  const blocked = run.patches[poisoned];
  if (blocked && run.nutrients.gte(soilCostAt(blocked.soil, rates.mods))) {
    let ahead = 0;
    for (let i = 0; i <= poisoned; i++) {
      const patch = run.patches[i];
      if (patch && patch.open) ahead += patch.toxin;
    }
    const seconds = rates.cleanupPerSec > 0 ? ahead / rates.cleanupPerSec : Infinity;
    return { kind: "contaminated", patch: poisoned, seconds };
  }

  if (rates.litterPerSec.gt(0)) {
    if (rates.decompCapacity.lte(0)) return { kind: "noDecomposers" };
    const processed = rates.decompCapacity.div(rates.litterPerSec).toNumber();
    if (processed < 0.9) return { kind: "decomposition", processed };
  }

  // A habitat that is waiting on its plants, or on its own slow clock, is what the run is waiting on.
  for (const id of HABITAT_IDS) {
    if (HABITATS[id].curve !== "woodland" && !growsWith(run.siteId, id)) continue;
    const young = run.patches.find((patch) => patch.open && patch.habitat === id && patch.maturity < 1);
    if (young) return { kind: "maturing", habitat: id, maturity: young.maturity };
  }
  return { kind: "none" };
}

/** Pure: every per-second rate, with the reasons behind it. */
export function computeRates(state: GameState, env: Env = IDLE): Rates {
  const run = state.run;
  const mods = resolve(state.meta, run);

  const tending = env.active || mods.param("tendAway") > 0;
  const habitatMult: Record<HabitatId, number> = { meadow: 0, woodland: 0, wetland: 0, compost: 0, scrub: 0 };
  const patchFactor = run.patches.map((patch, index) => {
    const factor = patchContribution(patch, index, run, tending);
    if (patch.habitat) habitatMult[patch.habitat] += factor;
    return factor;
  });
  const decompMult = 1 + BALANCE.compostFactor * habitatMult.compost;

  // Succession: some habitats only mature as fast as they are planted.
  const selfGrow = mods.param("selfGrow") > 0;
  const growth = {} as Record<HabitatId, number>;
  const planted = {} as Record<HabitatId, number>;
  for (const id of HABITAT_IDS) {
    const def = HABITATS[id];
    const patches = run.patches.filter((patch) => patch.open && patch.habitat === id).length;
    const needs = selfGrow ? null : growsWith(run.siteId, id);
    planted[id] = needs ? clamp(run.organisms[needs.organism] / (needs.count * Math.max(1, patches)), 0, 1) : 1;
    growth[id] = (mods.mult(`maturity.${id}`) / def.matureSeconds) * planted[id];
  }

  // Water. Everything scales with soil: richer ground grows more, so its plants drink more, and it also
  // soaks up and stores more rain. Capture has to keep pace with the patches it feeds, so a plant
  // catches water in proportion to the habitat it grows in.
  const habitatThirst: Record<HabitatId, number> = { meadow: 0, woodland: 0, wetland: 0, compost: 0, scrub: 0 };
  let soilSponge = 0;
  for (const patch of run.patches) {
    if (!patch.open) continue;
    soilSponge += BALANCE.soilMultPerLevel ** patch.soil;
    if (patch.habitat) habitatThirst[patch.habitat] += patchBase(patch);
  }
  // Some plants hold water themselves, in proportion to the habitat they grow in.
  let waterStored = 0;
  for (const id of ORGANISM_IDS) {
    const def = ORGANISMS[id];
    if (!def.storage || run.organisms[id] <= 0) continue;
    waterStored += run.organisms[id] * def.storage * (def.habitat ? habitatMult[def.habitat] : 1);
  }
  const waterCap =
    (mods.param("baseWaterCap") * soilSponge + BALANCE.wetlandCap * habitatMult.wetland + waterStored) *
    mods.mult("waterCap");
  const raining = run.buffs.some((buff) => buff.kind === "rain");
  const mossHold = 1 + BALANCE.mossFactor * run.organisms.moss * mods.mult("mossEffect");
  let demand = 0;
  let capture = 0;
  for (const id of ORGANISM_IDS) {
    const def = ORGANISMS[id];
    const count = run.organisms[id];
    if (count <= 0) continue;
    const strength = def.habitat ? habitatThirst[def.habitat] : 1;
    demand += count * def.thirst * strength * mods.mult(`thirst.${id}`);
    if (def.capture > 0) {
      // A plant with no habitat of its own catches water over all the open ground, as rain does.
      const home = def.habitat ? habitatMult[def.habitat] : soilSponge;
      capture += count * def.capture * home * mods.mult(`capture.${id}`);
    }
  }
  demand = (demand * mods.mult("thirst")) / mossHold;
  const waterRain = BALANCE.baseRain * soilSponge * mods.mult("rain");
  const waterCapture = capture * mods.mult("capture");
  let inflow = waterRain + waterCapture;
  if (raining) inflow = Math.max(inflow, demand + waterCap / BALANCE.rainFillSeconds);
  const dormantFloor = clamp(mods.param("dormantFloor"), 0, 1);
  const dryEfficiency = demand <= 0 ? 1 : clamp(inflow / demand, dormantFloor, 1);
  const waterEfficiency = run.water > 0 || raining ? 1 : dryEfficiency;

  // Biomass and litter
  const globalMult = mods.mult("biomass");
  let grossFree = D(0);
  let grossThirsty = D(0);
  let litterFree = D(0);
  let litterThirsty = D(0);
  const byOrganism = {} as Record<OrganismId, OrganismRate>;
  for (const id of ORGANISM_IDS) {
    const def = ORGANISMS[id];
    const habitat = def.habitat ? habitatMult[def.habitat] : 1;
    const habitatStat = def.habitat ? mods.mult(`biomass.${def.habitat}`) : 1;
    const perUnit = D(def.biomass).mul(habitat).mul(globalMult).mul(habitatStat).mul(mods.mult(`biomass.${id}`));
    const gross = perUnit.mul(run.organisms[id]);
    const litter = gross.mul(def.litter * mods.mult(`litter.${id}`));
    const thirsty = def.thirst > 0;
    if (thirsty) {
      grossThirsty = grossThirsty.add(gross);
      litterThirsty = litterThirsty.add(litter);
    } else {
      grossFree = grossFree.add(gross);
      litterFree = litterFree.add(litter);
    }
    byOrganism[id] = { gross, net: thirsty ? gross.mul(waterEfficiency) : gross, perUnit };
  }

  // Decomposition, and the same workers cleaning poisoned ground
  let fungiCapacity = 0;
  let cleaners = 0;
  for (const id of ORGANISM_IDS) {
    fungiCapacity += run.organisms[id] * ORGANISMS[id].decomp;
    cleaners += run.organisms[id] * ORGANISMS[id].cleanup;
  }
  const decompCapacity = D(fungiCapacity).mul(decompMult).mul(mods.mult("decomp"));
  const nutrientYield =
    BALANCE.nutrientPerLitter *
    (1 + BALANCE.wormYield * run.organisms.worms * mods.mult("wormYield")) * mods.mult("nutrients");
  const cleaning = run.patches.findIndex((patch) => patch.open && patch.toxin > 0);
  const cleanupPerSec = cleaners * decompMult * mods.mult("cleanup");

  const biomassPerSec = grossFree.add(grossThirsty.mul(waterEfficiency));
  const litterPerSec = litterFree.add(litterThirsty.mul(waterEfficiency));
  const processed = litterPerSec.lt(decompCapacity) ? litterPerSec : decompCapacity;
  const nutrientsPerSec = processed.mul(nutrientYield);

  const partial = {
    mods,
    habitatMult,
    patchFactor,
    decompMult,
    grossFree,
    grossThirsty,
    litterFree,
    litterThirsty,
    decompCapacity,
    nutrientYield,
    growth,
    planted,
    waterCap,
    soilSponge,
    waterStored,
    waterRain,
    waterCapture,
    mossHold,
    waterInflow: inflow,
    waterDemand: demand,
    dryEfficiency,
    waterEfficiency,
    raining,
    cleanupPerSec,
    cleaning: cleaning >= 0 ? cleaning : null,
    biomassPerSec,
    litterPerSec,
    nutrientsPerSec,
    byOrganism,
  };
  return { ...partial, bottleneck: findBottleneck(run, partial) };
}
