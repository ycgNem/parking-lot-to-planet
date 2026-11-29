import { nextRandom } from "../core/rng";
import { BALANCE } from "../data/balance";
import { ANIMALS, ARRIVALS, CHALLENGES, FUNCTIONS, HABITATS, ORGANISMS, ROLES, SITES } from "../data/content";
import {
  ANIMAL_IDS,
  ARRIVAL_IDS,
  FUNCTION_IDS,
  ORGANISM_IDS,
  type AchievementId,
  type AnimalId,
  type ArrivalId,
  type ChallengeId,
  type FunctionId,
  type HabitatId,
  type Requirement,
  type SiteId,
} from "../data/types";
import type { Decimal } from "../core/num";
import { earnAchievements } from "./achievements";
import {
  applySitePlan,
  autoBuy,
  autoDraft,
  autoSoil,
  canHandover,
  claimArrival,
  clearRubble,
  handover,
  nestingCandidates,
  nextSiteFor,
  scheduleArrival,
  seedsForHandover,
  type ClaimResult,
} from "./actions";
import { animalCapacity, pointsFrom, roleLit, rolePopulation, speciesPresent } from "./foodweb";
import type { Resolved } from "./modifiers";
import { computeRates, IDLE, type Env, type Rates } from "./rates";
import { bannedHabitats, organismGrows, type GameState, type RunState } from "./state";

/** Things that happened during a step that the UI may want to celebrate. */
export interface StepEvents {
  functionsEarned: FunctionId[];
  patchesOpened: number[];
  /** Patches whose contamination was just cleaned away. */
  patchesCleaned: number[];
  arrivalSpawned: ArrivalId | null;
  /** An Arrival that was about to leave and was caught automatically. */
  arrivalCaught: ClaimResult | null;
  animalsArrived: AnimalId[];
  achievementsEarned: AchievementId[];
  /** A site the Stewards handed over during this step. */
  handedOver: { siteId: SiteId; seeds: Decimal; next: SiteId } | null;
  /** A Hard Ground attempt won for the first time during this step. */
  challengeWon: ChallengeId | null;
}

export interface RequirementProgress {
  label: string;
  current: number;
  target: number;
  met: boolean;
  /** For "any of": every route, so the UI can show the ones not being followed. */
  options?: RequirementProgress[];
  /** For "all of": each part of the route. */
  parts?: RequirementProgress[];
}

function share(progress: RequirementProgress): number {
  if (progress.met) return 1;
  return progress.target > 0 ? Math.min(1, progress.current / progress.target) : 0;
}

/** A route that needs something this site cannot give: a habitat it bans, or a plant of another region. */
export function routeClosed(req: Requirement, siteId: SiteId, alsoBanned: readonly HabitatId[] = []): boolean {
  const banned = [...SITES[siteId].bannedHabitats, ...alsoBanned];
  if (req.kind === "siteBans") return !banned.includes(req.habitat);
  if (req.kind === "patch") return banned.includes(req.habitat);
  if (req.kind === "organism") return !organismGrows(siteId, req.id);
  if (req.kind === "allOf") return req.parts.some((part) => routeClosed(part, siteId, alsoBanned));
  return false;
}

export function requirementProgress(run: RunState, mods: Resolved, req: Requirement): RequirementProgress {
  switch (req.kind) {
    case "organism": {
      const target = req.count + (req.extraParam ? mods.param(req.extraParam) : 0);
      const current = run.organisms[req.id];
      return { label: `${target} ${ORGANISMS[req.id].name}`, current, target, met: current >= target };
    }
    case "points": {
      const target = req.target + (req.extraParam ? mods.param(req.extraParam) : 0);
      const current = pointsFrom(run, req.from);
      return { label: `${target} ${req.label}`, current: Math.min(current, target), target, met: current >= target };
    }
    case "patch": {
      const name = HABITATS[req.habitat].name;
      const patches = run.patches.filter((patch) => patch.open && patch.habitat === req.habitat);
      const soil = req.minSoil ?? 0;
      const ready = patches.filter((patch) => !req.mature || patch.maturity >= 1);
      const bestSoil = Math.max(-1, ...ready.map((patch) => patch.soil));
      const met = bestSoil >= soil;
      const label = `A ${req.mature ? "mature " : ""}${name} patch${soil > 0 ? ` at soil ${soil}` : ""}`;
      if (soil > 0) {
        const shown = Math.max(0, ...patches.map((patch) => patch.soil));
        return { label, current: Math.min(shown, soil), target: soil, met };
      }
      const best = Math.max(0, ...patches.map((patch) => (req.mature ? patch.maturity : 1)));
      return { label, current: best, target: 1, met };
    }
    case "anyOf": {
      // Report the route that is furthest along.
      const options = req.options.map((option) => requirementProgress(run, mods, option));
      // Among the routes this site allows; a route it rules out is never the one being followed.
      let best: RequirementProgress | undefined;
      req.options.forEach((option, index) => {
        const progress = options[index];
        if (!progress || routeClosed(option, run.siteId, challengeBans(run))) return;
        if (!best || share(progress) > share(best)) best = progress;
      });
      best ??= options[0];
      if (!best) return { label: "", current: 0, target: 1, met: false, options };
      return { ...best, options };
    }
    case "allOf": {
      const parts = req.parts.map((part) => requirementProgress(run, mods, part));
      return {
        label: parts.map((part) => part.label).join(" + "),
        current: parts.reduce((sum, part) => sum + share(part), 0),
        target: parts.length,
        met: parts.every((part) => part.met),
        parts,
      };
    }
    case "role": {
      const target = BALANCE.roleThreshold;
      const current = rolePopulation(run, req.role);
      return {
        label: `${ROLES[req.role].name} filled`,
        current: Math.min(current, target),
        target,
        met: roleLit(run, req.role),
      };
    }
    case "siteBans": {
      const met = bannedHabitats(run).includes(req.habitat);
      return { label: `No ${HABITATS[req.habitat].name} can grow here`, current: met ? 1 : 0, target: 1, met };
    }
    case "functions": {
      const done = req.ids.filter((id) => run.functions[id]).length;
      return { label: "All four Functions", current: done, target: req.ids.length, met: done === req.ids.length };
    }
  }
}

function latchFunctions(run: RunState, mods: Resolved, events: StepEvents): void {
  for (const id of FUNCTION_IDS) {
    if (run.functions[id]) continue;
    if (FUNCTIONS[id].requirements.every((req) => requirementProgress(run, mods, req).met)) {
      run.functions[id] = true;
      events.functionsEarned.push(id);
    }
  }
}

/** Arrives any species the site now suits, and grows the ones already here. Populations never fall. */
function stepAnimals(run: RunState, mods: Resolved, dt: number, events: StepEvents): void {
  if (mods.param("wildlife") <= 0) return;
  const closed = 1 - Math.exp(-BALANCE.animalGrowth * mods.mult("animalGrowth") * dt);
  for (const id of ANIMAL_IDS) {
    const def = ANIMALS[id];
    const roleMult = mods.mult(`animal.${def.role}`);
    if (run.animals[id] <= 0) {
      if (roleMult <= 0) continue;
      if (!def.arrives.every((req) => requirementProgress(run, mods, req).met)) continue;
      run.animals[id] = BALANCE.animalArrive;
      events.animalsArrived.push(id);
    }
    const capacity = animalCapacity(run, id, roleMult);
    if (capacity > run.animals[id]) run.animals[id] += (capacity - run.animals[id]) * closed;
  }
}

function spawnArrival(state: GameState, rates: Rates): ArrivalId {
  const run = state.run;
  const wildlife = rates.mods.param("wildlife") > 0;
  // How likely each kind is. A site or cultivar can change the odds, or rule a kind out, with `arrival.<id>`.
  const weight = (id: ArrivalId): number => ARRIVALS[id].weight * rates.mods.mult(`arrival.${id}`);
  const eligible = ARRIVAL_IDS.filter((id) => {
    if (weight(id) <= 0) return false;
    if (id === "rainstorm") return rates.waterDemand > 0;
    if (id === "pollinatorSwarm") return rates.habitatMult.meadow > 0 && run.organisms.wildflower > 0;
    if (id === "migration") return wildlife && speciesPresent(run).length > 0;
    if (id === "nesting") return wildlife && nestingCandidates(run, rates.mods).length > 0;
    return true;
  });
  const total = eligible.reduce((sum, id) => sum + weight(id), 0);
  let roll = nextRandom(state.rng) * total;
  // If every kind has been ruled out, the wind still brings something.
  let chosen: ArrivalId = eligible[0] ?? "seedDrift";
  for (const id of eligible) {
    roll -= weight(id);
    if (roll < 0) {
      chosen = id;
      break;
    }
  }
  run.arrival = {
    id: chosen,
    spawned: run.time,
    expires: run.time + ARRIVALS[chosen].lifetime,
    lane: nextRandom(state.rng),
  };
  return chosen;
}

/**
 * Advances the simulation by `dt` seconds. Mutates `state`.
 * The same function runs live ticks (dt = 0.1) and offline chunks (dt up to tens of seconds).
 */
export function step(state: GameState, dt: number, env: Env = IDLE): StepEvents {
  const events: StepEvents = {
    functionsEarned: [],
    patchesOpened: [],
    patchesCleaned: [],
    arrivalSpawned: null,
    arrivalCaught: null,
    animalsArrived: [],
    achievementsEarned: [],
    handedOver: null,
    challengeWon: null,
  };
  if (dt <= 0) return events;
  const run = state.run;
  const rates = computeRates(state, env);
  const mods = rates.mods;

  // Water: the pool may run dry part-way through the step. Until a patch is open there is no ground
  // to hold or lose water, so the pool the run started with is left alone.
  let efficiency = 1;
  if (rates.waterCap <= 0) {
    // Nothing to do.
  } else if (rates.raining) {
    run.water = rates.waterCap;
  } else {
    const net = rates.waterInflow - rates.waterDemand;
    if (net >= 0) {
      run.water = Math.min(rates.waterCap, run.water + net * dt);
    } else {
      const timeToEmpty = run.water / -net;
      if (timeToEmpty >= dt) {
        run.water += net * dt;
      } else {
        efficiency = (timeToEmpty + (dt - timeToEmpty) * rates.dryEfficiency) / dt;
        run.water = 0;
      }
    }
    run.water = Math.max(0, Math.min(run.water, rates.waterCap));
  }

  // Production
  const biomass = rates.grossFree.add(rates.grossThirsty.mul(efficiency)).mul(dt);
  const litter = rates.litterFree.add(rates.litterThirsty.mul(efficiency));
  const processed = litter.lt(rates.decompCapacity) ? litter : rates.decompCapacity;
  run.biomass = run.biomass.add(biomass);
  run.totalBiomass = run.totalBiomass.add(biomass);
  state.meta.lifetimeBiomass = state.meta.lifetimeBiomass.add(biomass);
  run.nutrients = run.nutrients.add(processed.mul(rates.nutrientYield).mul(dt));

  // Succession
  for (const patch of run.patches) {
    if (!patch.open || !patch.habitat || patch.maturity >= 1) continue;
    patch.maturity = Math.min(1, patch.maturity + rates.growth[patch.habitat] * dt);
  }

  // Roots break pavement
  let roots = 0;
  for (const id of ORGANISM_IDS) roots += run.organisms[id] * ORGANISMS[id].roots;
  const opened = clearRubble(run, roots * mods.mult("autoClear") * dt);
  if (opened !== null) events.patchesOpened.push(opened);

  // Cleaning poisoned ground, one open patch at a time, in order
  let cleanup = rates.cleanupPerSec * dt;
  for (let index = 0; cleanup > 0 && index < run.patches.length; index++) {
    const patch = run.patches[index];
    if (!patch || !patch.open || patch.toxin <= 0) continue;
    const removed = Math.min(cleanup, patch.toxin);
    patch.toxin -= removed;
    cleanup -= removed;
    if (patch.toxin <= 0) {
      patch.toxin = 0;
      events.patchesCleaned.push(index);
    }
  }

  // Corridor automation: lay the site out, draft, and keep the soil moving.
  const auto = state.meta.automation;
  const stewards = mods.param("autoHandover") > 0 && auto.handoverOn;
  if (mods.param("sitePlans") > 0 && auto.plansOn) applySitePlan(state);
  if (stewards && run.draft) autoDraft(state);
  if (mods.param("autoSoil") > 0 && auto.soilOn) autoSoil(state, mods);

  // Automation. Self-seeding plants grass; the Gardener plants more of whatever already grows here,
  // but never adds a thirsty plant to a site that is short of water.
  // With Site Plans, the Gardener also starts the plants this kind of site was last handed over with.
  const gardener = mods.param("autoBuy") > 0;
  const selfSeeding = mods.param("autoPlant") > 0 && rates.habitatMult.meadow > 0;
  const planned = mods.param("sitePlans") > 0 && auto.plansOn ? (auto.planted[run.siteId] ?? []) : [];
  if (gardener || selfSeeding) {
    for (const id of ORGANISM_IDS) {
      const wanted =
        (gardener && (run.organisms[id] > 0 || planned.includes(id))) || (selfSeeding && id === "grass");
      if (!wanted || !auto.plant[id]) continue;
      if (ORGANISMS[id].thirst > 0 && id !== "grass" && rates.waterEfficiency < 1) continue;
      autoBuy(state, id);
    }
  }

  stepAnimals(run, mods, dt, events);

  run.time += dt;
  run.buffs = run.buffs.filter((buff) => buff.expires > run.time);

  // Arrivals only come while someone is there to see them.
  if (run.arrival && run.arrival.expires <= run.time) {
    if (mods.param("autoClaim") > 0) {
      events.arrivalCaught = claimArrival(state, run.tended, env);
    } else {
      run.arrival = null;
      scheduleArrival(state, mods);
    }
  }
  if (!run.arrival && run.time >= run.nextArrival) {
    if (env.active && rates.biomassPerSec.gt(0)) events.arrivalSpawned = spawnArrival(state, rates);
    else run.nextArrival = run.time + BALANCE.arrivalInterval * BALANCE.arrivalRetryShare;
  }

  latchFunctions(run, mods, events);
  markSeen(state);
  // A Hard Ground attempt is won the moment the site sustains itself inside the time allowed.
  if (run.challenge && run.functions.selfSustaining && !state.meta.challenges[run.challenge]) {
    const par = CHALLENGES[run.challenge].par;
    if (par <= 0 || run.time <= par) {
      state.meta.challenges[run.challenge] = true;
      events.challengeWon = run.challenge;
    }
  }
  events.achievementsEarned = earnAchievements(state);

  // Stewards hand a finished site over. This replaces the run, so it is the last thing a step does.
  if (stewards && canHandover(state) && seedsForHandover(state).gte(auto.handoverMinSeeds)) {
    const siteId = run.siteId;
    const next = nextSiteFor(state);
    const seeds = handover(state, next);
    if (seeds) events.handedOver = { siteId, seeds, next };
  }
  return events;
}

function challengeBans(run: RunState): readonly HabitatId[] {
  return (run.challenge ? CHALLENGES[run.challenge].bans : undefined) ?? [];
}

/** Notes every plant, animal and cultivar on the site for the Codex. */
function markSeen(state: GameState): void {
  const { run, meta } = state;
  for (const id of ORGANISM_IDS) if (run.organisms[id] > 0) meta.seen.organisms[id] = true;
  for (const id of ANIMAL_IDS) if (run.animals[id] > 0) meta.seen.animals[id] = true;
  for (const id of run.cultivars) meta.seen.cultivars[id] = true;
}

/** Advances by a long span using at most `maxSteps` equal chunks. */
export function advance(
  state: GameState,
  seconds: number,
  env: Env = IDLE,
  maxSteps: number = BALANCE.offlineMaxSteps,
): void {
  if (seconds <= 0) return;
  const steps = Math.max(1, Math.min(maxSteps, Math.ceil(seconds / BALANCE.tickSeconds)));
  const dt = seconds / steps;
  for (let i = 0; i < steps; i++) step(state, dt, env);
}
