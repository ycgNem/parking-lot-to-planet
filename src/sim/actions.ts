import { D, Decimal } from "../core/num";
import { nextRandom, pickDistinct } from "../core/rng";
import { BALANCE } from "../data/balance";
import { ANIMALS, CHALLENGES, CULTIVARS, HABITATS, ORGANISMS, PERKS, REGIONS, SEED_UPGRADES, SITES } from "../data/content";
import {
  ANIMAL_IDS,
  FUNCTION_IDS,
  HABITAT_IDS,
  ORGANISM_IDS,
  PERK_IDS,
  SEED_UPGRADE_IDS,
  type AnimalId,
  type ArrivalId,
  type ChallengeId,
  type CultivarId,
  type HabitatId,
  type OrganismId,
  type PerkId,
  type RegionId,
  type SeedUpgradeId,
  type SiteId,
} from "../data/types";
import { animalCapacity, speciesPresent } from "./foodweb";
import { resolve, type Resolved } from "./modifiers";
import { computeRates, IDLE, soilCostAt, type Env } from "./rates";
import {
  bannedHabitats,
  createRun,
  cultivarPool,
  vaulted,
  organismGrows,
  organismUnlocked,
  type GameState,
  type Layout,
  type MetaState,
  type RunState,
} from "./state";

// ---------------------------------------------------------------- organisms

/** Cost of buying `count` more units when `owned` are already held. */
export function organismCost(id: OrganismId, owned: number, count: number): Decimal {
  const r = BALANCE.costGrowth;
  const first = D(ORGANISMS[id].baseCost).mul(Decimal.pow(r, owned));
  return first.mul(Decimal.pow(r, count).sub(1)).div(r - 1);
}

/** How many units `biomass` can pay for. */
export function maxAffordable(id: OrganismId, owned: number, biomass: Decimal): number {
  const r = BALANCE.costGrowth;
  const first = D(ORGANISMS[id].baseCost).mul(Decimal.pow(r, owned));
  const ratio = biomass.mul(r - 1).div(first).add(1);
  const count = Math.floor(ratio.log10() / Math.log10(r) + 1e-9);
  return Math.max(0, count);
}

/** Why an organism cannot be bought right now, or null if it can be planted. */
export function plantBlocker(run: RunState, id: OrganismId): string | null {
  if (!organismGrows(run.siteId, id)) return `Does not grow on a ${SITES[run.siteId].name}`;
  if (run.challenge && CHALLENGES[run.challenge].noPlants?.includes(id)) return "Not in this attempt";
  const habitat = ORGANISMS[id].habitat;
  if (!habitat) return null;
  if (run.patches.some((patch) => patch.open && patch.habitat === habitat)) return null;
  return `Needs a ${HABITATS[habitat].name} patch`;
}

/** Buys up to `count` units ("max" for as many as affordable). Returns how many were bought. */
export function buyOrganism(state: GameState, id: OrganismId, count: number | "max"): number {
  const run = state.run;
  if (!organismUnlocked(state.meta, id) || plantBlocker(run, id)) return 0;
  const owned = run.organisms[id];
  const affordable = maxAffordable(id, owned, run.biomass);
  const amount = count === "max" ? affordable : Math.min(count, affordable);
  if (amount <= 0 || (count !== "max" && amount < count)) return 0;
  run.biomass = Decimal.max(0, run.biomass.sub(organismCost(id, owned, amount)));
  run.organisms[id] = owned + amount;
  return amount;
}

/**
 * Automation's purchase: as many units as fit in a fixed share of the Biomass in hand, so it never
 * drains the player. Returns how many were bought.
 */
export function autoBuy(state: GameState, id: OrganismId): number {
  const run = state.run;
  if (!organismUnlocked(state.meta, id) || plantBlocker(run, id)) return 0;
  const budget = run.biomass.mul(BALANCE.autoPlantShare);
  const amount = maxAffordable(id, run.organisms[id], budget);
  return amount > 0 ? buyOrganism(state, id, amount) : 0;
}

// ------------------------------------------------------------------ patches

export type AssignResult = "ok" | "closed" | "same" | "locked" | "banned";

export function canAssign(run: RunState, index: number, habitat: HabitatId): AssignResult {
  const patch = run.patches[index];
  if (!patch || !patch.open) return "closed";
  if (patch.habitat === habitat) return "same";
  if (patch.habitat && HABITATS[patch.habitat].oneWay) return "locked";
  if (bannedHabitats(run).includes(habitat)) return "banned";
  return "ok";
}

/**
 * Sets a patch's habitat. Changing an existing habitat resets its maturity, and its soil too unless
 * an upgrade keeps it.
 */
export function assignHabitat(state: GameState, index: number, habitat: HabitatId): AssignResult {
  const result = canAssign(state.run, index, habitat);
  if (result !== "ok") return result;
  const patch = state.run.patches[index];
  if (!patch) return "closed";
  const mods = resolve(state.meta, state.run);
  const kept = patch.habitat && mods.param("keepSoil") > 0 ? patch.soil : 0;
  patch.habitat = habitat;
  patch.soil = Math.max(kept, mods.param("startSoil"));
  patch.maturity = 0;
  return "ok";
}

export function soilCost(state: GameState, index: number): Decimal {
  const level = state.run.patches[index]?.soil ?? 0;
  return soilCostAt(level, resolve(state.meta, state.run));
}

/** Why a patch's soil cannot be improved, whatever the player can afford; null if it can. */
export function soilBlocker(run: RunState, index: number): string | null {
  const patch = run.patches[index];
  if (!patch || !patch.open || !patch.habitat) return "No habitat here yet";
  if (patch.toxin > 0) return "Poisoned: it must be cleaned first";
  return null;
}

export function upgradeSoil(state: GameState, index: number): boolean {
  const patch = state.run.patches[index];
  if (!patch || soilBlocker(state.run, index)) return false;
  const cost = soilCost(state, index);
  if (state.run.nutrients.lt(cost)) return false;
  state.run.nutrients = state.run.nutrients.sub(cost);
  patch.soil += 1;
  return true;
}

export function setTended(state: GameState, index: number | null): void {
  const patch = index === null ? null : state.run.patches[index];
  state.run.tended = patch && patch.open && patch.habitat ? index : null;
}

// ----------------------------------------------------------------- sweeping

/** Removes rubble from the next closed patch. Returns the index of a patch it opened, if any. */
export function clearRubble(run: RunState, power: number): number | null {
  if (power <= 0) return null;
  const index = run.patches.findIndex((patch) => !patch.open);
  const patch = run.patches[index];
  if (!patch) return null;
  patch.rubble -= power;
  if (patch.rubble > 0) return null;
  patch.rubble = 0;
  patch.open = true;
  return index;
}

export interface SweepResult {
  gained: Decimal;
  opened: number | null;
}

/**
 * The player's sweep. `units` is roughly "strokes"; the UI decides how drags map to units.
 * Weeds come out of the rubble, so Biomass is paid only for rubble actually removed: once every
 * patch is open there is nothing left to sweep.
 */
export function sweep(state: GameState, units: number): SweepResult {
  const run = state.run;
  const power = units * resolve(state.meta, run).mult("sweepPower");
  const target = run.patches.find((patch) => !patch.open);
  if (power <= 0 || !target) return { gained: D(0), opened: null };
  const removed = Math.min(power, target.rubble);
  const perSecond = computeRates(state, IDLE).biomassPerSec;
  const perUnit = Decimal.max(1, perSecond.mul(BALANCE.sweepWeedSeconds));
  const gained = perUnit.mul(removed);
  run.biomass = run.biomass.add(gained);
  run.totalBiomass = run.totalBiomass.add(gained);
  state.meta.lifetimeBiomass = state.meta.lifetimeBiomass.add(gained);
  return { gained, opened: clearRubble(run, power) };
}

// ----------------------------------------------------------------- arrivals

/** Sets the wait until the next Arrival. Wildflowers and `arrivalRate` shorten it. */
export function scheduleArrival(state: GameState, mods: Resolved): void {
  const run = state.run;
  const flowerBonus = Math.min(BALANCE.arrivalFlowerCap, run.organisms.wildflower * BALANCE.arrivalFlowerBonus);
  const rate = (1 + flowerBonus) * mods.mult("arrivalRate");
  const jitter = BALANCE.arrivalJitterMin + BALANCE.arrivalJitterSpread * nextRandom(state.rng);
  run.nextArrival = run.time + (BALANCE.arrivalInterval * jitter) / rate;
}

/** Species a Nesting Pair could bring: not here yet, and not ruled out for this run. */
export function nestingCandidates(run: RunState, mods: Resolved): AnimalId[] {
  // Only animals whose home can exist on this kind of site.
  const banned = bannedHabitats(run);
  return ANIMAL_IDS.filter(
    (id) => run.animals[id] <= 0 && mods.mult(`animal.${ANIMALS[id].role}`) > 0 && !banned.includes(ANIMALS[id].home),
  );
}

export interface ClaimResult {
  id: ArrivalId;
  biomass: Decimal;
  soaked: number | null;
  /** The species a Nesting Pair brought. */
  animal: AnimalId | null;
  /** How many species a Migration topped up. */
  species: number;
}

/** Claims the Arrival in the scene. `patch` is the patch under it, used by Rainstorm. */
export function claimArrival(state: GameState, patch: number | null, env: Env = IDLE): ClaimResult | null {
  const run = state.run;
  const arrival = run.arrival;
  if (!arrival) return null;
  run.arrival = null;
  state.meta.arrivalsClaimed += 1;
  state.meta.seen.arrivals[arrival.id] = true;
  const result: ClaimResult = { id: arrival.id, biomass: D(0), soaked: null, animal: null, species: 0 };
  const mods = resolve(state.meta, run);

  let kind = arrival.id;
  if (kind === "nesting") {
    const candidates = nestingCandidates(run, mods);
    const animal = pickDistinct(state.rng, candidates, 1)[0];
    if (animal) {
      run.settled.push(animal);
      run.animals[animal] = BALANCE.animalArrive;
      result.animal = animal;
    } else {
      // Every species is already here: the pair joins the ones that are.
      kind = "migration";
    }
  }

  if (kind === "seedDrift") {
    const rates = computeRates(state, env);
    result.biomass = Decimal.max(BALANCE.seedDriftMinimum, rates.biomassPerSec.mul(BALANCE.seedDriftSeconds));
    run.biomass = run.biomass.add(result.biomass);
    run.totalBiomass = run.totalBiomass.add(result.biomass);
    state.meta.lifetimeBiomass = state.meta.lifetimeBiomass.add(result.biomass);
  } else if (kind === "rainstorm") {
    run.buffs.push({ kind: "rain", expires: run.time + BALANCE.rainSeconds, patch: null });
    const target = patch === null ? undefined : run.patches[patch];
    if (patch !== null && target && target.open && target.habitat) {
      run.buffs.push({ kind: "soak", expires: run.time + BALANCE.soakSeconds, patch });
      result.soaked = patch;
    }
    run.water = computeRates(state, env).waterCap;
  } else if (kind === "pollinatorSwarm") {
    run.buffs.push({ kind: "swarm", expires: run.time + BALANCE.swarmSeconds, patch: null });
  } else if (kind === "migration") {
    // Prey first, so a predator's capacity already counts the animals that just flew in.
    for (const id of speciesPresent(run)) {
      const capacity = animalCapacity(run, id, mods.mult(`animal.${ANIMALS[id].role}`));
      if (capacity > run.animals[id]) {
        run.animals[id] = capacity;
        result.species += 1;
      }
    }
  }
  scheduleArrival(state, resolve(state.meta, run));
  return result;
}

// ----------------------------------------------------------------- prestige

/** Seeds this run would pay out if handed over now. */
export function seedsForHandover(state: GameState): Decimal {
  const mods = resolve(state.meta, state.run);
  return state.run.totalBiomass.div(BALANCE.seedDivisor).pow(BALANCE.seedExponent).mul(mods.mult("seeds")).floor();
}

/** Habitats that at least one kind of site in a region can grow. */
export function regionHabitats(region: RegionId): HabitatId[] {
  return HABITAT_IDS.filter((id) => REGIONS[region].sites.some((siteId) => !SITES[siteId].bannedHabitats.includes(id)));
}

/** Animals that can live somewhere in a region: those whose home habitat grows there. */
export function regionAnimals(region: RegionId): AnimalId[] {
  const habitats = regionHabitats(region);
  return ANIMAL_IDS.filter((id) => habitats.includes(ANIMALS[id].home));
}

/** The region being restored: a Watershed is one region at a time. */
export function currentRegion(state: GameState): RegionId {
  return SITES[state.run.siteId].region;
}

/** Whether a site can be chosen for the next run. Only sites of the region being restored can. */
export function siteUnlocked(state: GameState, siteId: SiteId, afterHandover = false): boolean {
  const site = SITES[siteId];
  if (site.region !== currentRegion(state)) return false;
  return state.meta.regionHandovers[site.region] + (afterHandover ? 1 : 0) >= site.unlockHandovers;
}

/** A Hard Ground attempt is never handed over: it is won or left, and the site it stood in for waits. */
export function canHandover(state: GameState): boolean {
  return state.run.functions.selfSustaining && !state.run.challenge;
}

export function layoutOf(run: RunState): Layout {
  return run.patches.map((patch) => patch.habitat);
}

/** Hands the site over and starts a new run on `nextSite`. Returns the Seeds earned, or null. */
export function handover(state: GameState, nextSite: SiteId): Decimal | null {
  if (!canHandover(state) || !siteUnlocked(state, nextSite, true)) return null;
  const seeds = seedsForHandover(state);
  const meta = state.meta;
  const run = state.run;
  const layout = layoutOf(run);
  meta.seeds = meta.seeds.add(seeds);
  meta.seedsTotal = meta.seedsTotal.add(seeds);

  const entry = meta.ledger.find((item) => item.siteId === run.siteId);
  if (entry) {
    entry.biomass = Decimal.max(entry.biomass, run.totalBiomass);
    entry.seeds = Decimal.max(entry.seeds, seeds);
    entry.seconds = Math.min(entry.seconds, run.time);
    entry.count += 1;
  } else {
    meta.ledger.push({ siteId: run.siteId, biomass: run.totalBiomass, seeds, seconds: run.time, count: 1 });
  }

  const stats = meta.stats[run.siteId];
  stats.runs += 1;
  stats.fastest = stats.fastest > 0 ? Math.min(stats.fastest, run.time) : run.time;
  if (seeds.gte(stats.bestSeeds)) {
    stats.bestSeeds = seeds;
    stats.bestLayout = layout;
  }
  meta.history.push({ siteId: run.siteId, seconds: run.time, seeds, layout, cultivars: [...run.cultivars] });
  if (meta.history.length > BALANCE.historyLength) meta.history.splice(0, meta.history.length - BALANCE.historyLength);
  meta.automation.plans[run.siteId] = layout;
  meta.automation.planted[run.siteId] = ORGANISM_IDS.filter((id) => run.organisms[id] > 0);
  for (const id of run.cultivars) meta.cultivarRuns[id] += 1;

  meta.handovers += 1;
  meta.regionHandovers[SITES[run.siteId].region] += 1;
  state.run = createRun(nextSite, meta, state.rng);
  return seeds;
}

/** Resolves the cultivar draft at the start of a run. An Heirloom already growing is kept. */
export function chooseCultivars(state: GameState, picks: CultivarId[]): boolean {
  const run = state.run;
  const draft = run.draft;
  if (!draft) return false;
  const unique = [...new Set(picks)];
  const needed = Math.min(draft.picks, draft.offers.length);
  if (unique.length !== needed || !unique.every((id) => draft.offers.includes(id))) return false;
  run.cultivars = [...run.cultivars.filter((id) => !unique.includes(id)), ...unique];
  run.draft = null;
  if (!run.challenge) state.meta.automation.picks[run.siteId] = unique;
  return true;
}

/** Redraws the cultivars on offer, if the run has a redraw left. */
export function rerollDraft(state: GameState): boolean {
  const draft = state.run.draft;
  if (!draft || draft.rerolls <= 0) return false;
  const mods = resolve(state.meta, state.run);
  // Prefer cultivars that were not just shown, when there are enough of them.
  const pool = cultivarPool(state.meta, mods, state.run.siteId).filter((id) => !state.run.cultivars.includes(id));
  const unseen = pool.filter((id) => !draft.offers.includes(id));
  const count = mods.param("draftOffers");
  const offers = pickDistinct(state.rng, unseen, count);
  if (offers.length < count) offers.push(...pickDistinct(state.rng, draft.offers, count - offers.length));
  draft.offers = offers;
  draft.rerolls -= 1;
  return true;
}

/** Why a Seed Bank upgrade cannot be bought, or null if it can. */
export function seedUpgradeBlocker(state: GameState, id: SeedUpgradeId): string | null {
  const def = SEED_UPGRADES[id];
  if (state.meta.seedBank[id]) return "Owned";
  if (def.requires && !state.meta.seedBank[def.requires]) return `Needs ${SEED_UPGRADES[def.requires].name}`;
  if (state.meta.seeds.lt(def.cost)) return "Not enough Seeds";
  return null;
}

export function buySeedUpgrade(state: GameState, id: SeedUpgradeId): boolean {
  const meta = state.meta;
  if (seedUpgradeBlocker(state, id)) return false;
  const before = resolve(meta, state.run);
  meta.seeds = meta.seeds.sub(SEED_UPGRADES[id].cost);
  meta.seedBank[id] = true;

  // Upgrades act at once: a head start bought mid-run is granted to the run in progress.
  const after = resolve(meta, state.run);
  const run = state.run;
  const openTo = after.param("startOpenPatches");
  if (openTo > before.param("startOpenPatches")) {
    run.patches.forEach((patch, index) => {
      if (index < openTo && !patch.open) {
        patch.open = true;
        patch.rubble = 0;
      }
    });
  }
  for (const organism of ORGANISM_IDS) {
    const param = `start.${organism}` as const;
    if (!organismGrows(run.siteId, organism) || !organismUnlocked(meta, organism)) continue;
    run.organisms[organism] += Math.max(0, after.param(param) - before.param(param));
  }
  const startSoil = after.param("startSoil");
  if (startSoil > before.param("startSoil")) {
    for (const patch of run.patches) {
      if (patch.open && patch.habitat) patch.soil = Math.max(patch.soil, startSoil);
    }
  }
  const draft = run.draft;
  if (draft) {
    draft.picks = after.param("draftPicks");
    draft.rerolls += Math.max(0, after.param("draftRerolls") - before.param("draftRerolls"));
    const wanted = after.param("draftOffers");
    if (wanted > draft.offers.length) {
      const unseen = cultivarPool(meta, after, state.run.siteId).filter(
        (offer) => !draft.offers.includes(offer) && !run.cultivars.includes(offer),
      );
      draft.offers.push(...pickDistinct(state.rng, unseen, wanted - draft.offers.length));
    }
  }
  return true;
}

// ---------------------------------------------------------------- watershed

/**
 * A site's Standing: one for the first Seed a Handover there pays, and one more each time the best
 * single Handover doubles.
 */
export function standingOf(seeds: Decimal): number {
  if (seeds.lt(1)) return 0;
  return 1 + Math.floor(seeds.log10() / Math.log10(BALANCE.standingBase) + 1e-9);
}

/** The Seeds one Handover has to pay for a site to reach `standing`. */
export function seedsForStanding(standing: number): Decimal {
  return D(BALANCE.standingBase).pow(Math.max(0, standing - 1));
}

/** What every Handover's Seeds are multiplied by for `links` Links ever earned. */
export function linkSeedMult(links: number): number {
  return 1 + BALANCE.linkSeedBonus * links;
}

/** The Seeds a new Watershed begins with. */
export function seedsAfterConnect(linksTotal: number): Decimal {
  return D(BALANCE.connectSeedsPerLink * linksTotal);
}

export function siteStanding(meta: MetaState, siteId: SiteId): number {
  const entry = meta.ledger.find((item) => item.siteId === siteId);
  return entry ? standingOf(entry.seeds) : 0;
}

/** Links a region would pay if its Watershed were connected now: the Standing of its five sites, added up. */
export function linksForConnect(meta: MetaState, region: RegionId): number {
  let links = 0;
  for (const siteId of REGIONS[region].sites) links += siteStanding(meta, siteId);
  return links;
}

/** A Watershed can be connected once every site type of the region being restored is in the Ledger. */
export function canConnect(state: GameState): boolean {
  const restored = new Set(state.meta.ledger.map((entry) => entry.siteId));
  return REGIONS[currentRegion(state)].sites.every((siteId) => restored.has(siteId));
}

export function regionUnlocked(meta: MetaState, region: RegionId, afterConnect = false): boolean {
  return meta.watersheds + (afterConnect ? 1 : 0) >= REGIONS[region].unlockWatersheds;
}

/**
 * Connects the Watershed: Seeds, the Seed Bank and the Ledger are given up for Links, and a new
 * Watershed begins at the root site of `nextRegion` with a few Seeds for every Link ever earned.
 * Returns the Links earned, or null.
 */
export function connectWatershed(state: GameState, nextRegion: RegionId): number | null {
  if (state.run.challenge || !canConnect(state) || !regionUnlocked(state.meta, nextRegion, true)) return null;
  const meta = state.meta;
  const links = linksForConnect(meta, currentRegion(state));
  meta.links += links;
  meta.linksTotal += links;
  meta.watersheds += 1;
  meta.seeds = seedsAfterConnect(meta.linksTotal);
  meta.seedsTotal = D(0);
  meta.ledger = [];
  const kept = new Set<SeedUpgradeId>();
  for (const id of PERK_IDS) {
    if (meta.perks[id]) for (const upgrade of PERKS[id].keeps ?? []) kept.add(upgrade);
  }
  for (const id of SEED_UPGRADE_IDS) meta.seedBank[id] = meta.seedBank[id] && kept.has(id);
  state.run = createRun(REGIONS[nextRegion].root, meta, state.rng);
  return links;
}

/** Site types a region's corridors have reached: its root, and everything joined to it by a built corridor. */
export function reachedSites(meta: MetaState, region: RegionId): SiteId[] {
  const reached = new Set<SiteId>([REGIONS[region].root]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const id of PERK_IDS) {
      const perk = PERKS[id];
      if (!meta.perks[id] || perk.region !== region) continue;
      const [a, b] = perk.between;
      if (reached.has(a) !== reached.has(b)) {
        reached.add(a);
        reached.add(b);
        grew = true;
      }
    }
  }
  return [...reached];
}

/** Why a corridor cannot be built, or null if it can. */
export function perkBlocker(state: GameState, id: PerkId): string | null {
  const meta = state.meta;
  const perk = PERKS[id];
  if (meta.perks[id]) return "Built";
  if (!regionUnlocked(meta, perk.region)) return `Connect a Watershed to reach ${REGIONS[perk.region].name}`;
  const reached = reachedSites(meta, perk.region);
  const [a, b] = perk.between;
  if (!reached.includes(a) && !reached.includes(b)) {
    return `Build a corridor to ${SITES[a].name} or ${SITES[b].name} first`;
  }
  if (meta.links < perk.cost) return "Not enough Links";
  return null;
}

export function buyPerk(state: GameState, id: PerkId): boolean {
  if (perkBlocker(state, id)) return false;
  const meta = state.meta;
  meta.links -= PERKS[id].cost;
  meta.perks[id] = true;
  // Corridors act at once, like the Seed Bank: a Function that sites now begin with comes online here too.
  const mods = resolve(meta, state.run);
  for (const fn of FUNCTION_IDS) {
    if (fn !== "selfSustaining" && mods.param(`startFunction.${fn}`) > 0) state.run.functions[fn] = true;
  }
  return true;
}

/** Chooses the cultivar carried to later sites: one growing now, or none. Needs the Heirloom corridor. */
export function setHeirloom(state: GameState, id: CultivarId | null): boolean {
  if (resolve(state.meta, state.run).param("keepCultivar") <= 0) return false;
  if (id !== null && !state.run.cultivars.includes(id)) return false;
  state.meta.heirloom = id;
  return true;
}

// --------------------------------------------------------------- automation

/** Remembers the layout and the plants as they stand as this site type's plan. */
export function savePlan(state: GameState): void {
  const run = state.run;
  state.meta.automation.plans[run.siteId] = layoutOf(run);
  state.meta.automation.planted[run.siteId] = ORGANISM_IDS.filter((id) => run.organisms[id] > 0);
}

/** Site Plans: gives every open, empty patch the habitat the plan has for it. Returns how many it set. */
export function applySitePlan(state: GameState): number {
  const run = state.run;
  const plan = state.meta.automation.plans[run.siteId];
  if (!plan) return 0;
  let set = 0;
  run.patches.forEach((patch, index) => {
    const habitat = plan[index];
    if (!patch.open || patch.habitat || !habitat) return;
    if (assignHabitat(state, index, habitat) === "ok") set += 1;
  });
  return set;
}

/** Soil Crew: buys soil for the shallowest patch it is allowed to work on, while the Nutrients last. */
export function autoSoil(state: GameState, mods: Resolved): number {
  const run = state.run;
  const allowed = state.meta.automation.soil;
  let bought = 0;
  while (bought < BALANCE.autoSoilPerStep) {
    let best = -1;
    run.patches.forEach((patch, index) => {
      if (!patch.habitat || !allowed[patch.habitat] || soilBlocker(run, index)) return;
      const current = run.patches[best];
      if (!current || patch.soil < current.soil) best = index;
    });
    const patch = run.patches[best];
    if (!patch || run.nutrients.lt(soilCostAt(patch.soil, mods))) break;
    if (!upgradeSoil(state, best)) break;
    bought += 1;
  }
  return bought;
}

/** Stewards: drafts what was last drafted on this site type where it is on offer, then the top of the offer. */
export function autoDraft(state: GameState): boolean {
  const run = state.run;
  const draft = run.draft;
  if (!draft) return false;
  const needed = Math.min(draft.picks, draft.offers.length);
  const remembered = (state.meta.automation.picks[run.siteId] ?? []).filter((id) => draft.offers.includes(id));
  const picks = [...new Set([...remembered, ...draft.offers])].slice(0, needed);
  const before = state.meta.automation.picks[run.siteId];
  const done = chooseCultivars(state, picks);
  // What the player chose stays the standing order; a stand-in pick does not replace it.
  if (before) state.meta.automation.picks[run.siteId] = before;
  return done;
}

/** Where the Stewards go next, by the player's rule. Always a site that can be chosen. */
export function nextSiteFor(state: GameState): SiteId {
  const run = state.run;
  const meta = state.meta;
  const open = REGIONS[currentRegion(state)].sites.filter((siteId) => siteUnlocked(state, siteId, true));
  const rule = meta.automation.nextSite;
  if (rule === "same" || open.length === 0) return run.siteId;
  if (rule === "rotate") {
    const at = open.indexOf(run.siteId);
    return open[(at + 1) % open.length] ?? run.siteId;
  }
  // The site with the least to show for itself, counting the Handover about to happen.
  const pending = seedsForHandover(state);
  let weakest = run.siteId;
  let least: Decimal | null = null;
  for (const siteId of open) {
    const entry = meta.ledger.find((item) => item.siteId === siteId);
    let best = entry ? entry.seeds : D(0);
    if (siteId === run.siteId) best = Decimal.max(best, pending);
    if (least === null || best.lt(least)) {
      least = best;
      weakest = siteId;
    }
  }
  return weakest;
}

// ------------------------------------------------------------- Seed Vault

/** How many Vault cultivars a site may start with. */
export function vaultSlots(state: GameState): number {
  return Math.max(0, Math.floor(resolve(state.meta, null).param("vaultSlots")));
}

/** Cultivars kept in the Vault. */
export function vaultedCultivars(meta: MetaState): CultivarId[] {
  return (Object.keys(meta.cultivarRuns) as CultivarId[]).filter((id) => vaulted(meta, id));
}

/** Why a Vault cultivar cannot be added to a site type's loadout, or null if it can. */
export function loadoutBlocker(state: GameState, siteId: SiteId, id: CultivarId): string | null {
  const meta = state.meta;
  if (!vaulted(meta, id)) return `Grow it through ${BALANCE.vaultRuns} Handovers first`;
  if (!organismGrows(siteId, CULTIVARS[id].icon)) return `${ORGANISMS[CULTIVARS[id].icon].name} does not grow on a ${SITES[siteId].name}`;
  const current = meta.loadouts[siteId] ?? [];
  if (current.includes(id)) return null;
  if (current.length >= vaultSlots(state)) return "No free slot";
  return null;
}

/** Adds a Vault cultivar to a site type's loadout, or takes it out. It applies from the next run there. */
export function toggleLoadout(state: GameState, siteId: SiteId, id: CultivarId): boolean {
  const meta = state.meta;
  const current = meta.loadouts[siteId] ?? [];
  if (current.includes(id)) {
    meta.loadouts[siteId] = current.filter((item) => item !== id);
    return true;
  }
  if (loadoutBlocker(state, siteId, id)) return false;
  meta.loadouts[siteId] = [...current, id];
  return true;
}

// ------------------------------------------------------------ Hard Ground

/** Why an attempt cannot be begun, or null if it can. */
export function challengeBlocker(state: GameState, id: ChallengeId): string | null {
  const def = CHALLENGES[id];
  const meta = state.meta;
  if (meta.watersheds < 1) return "Connect a Watershed first";
  if (!regionUnlocked(meta, SITES[def.site].region)) return `Reach the ${REGIONS[SITES[def.site].region].name} first`;
  if (meta.stats[def.site].runs < 1) return `Hand over a ${SITES[def.site].name} first`;
  if (state.run.challenge) return "Finish or leave the attempt you are in";
  return null;
}

/** Sets the current site aside, exactly as it is, and begins an attempt from nothing. */
export function beginChallenge(state: GameState, id: ChallengeId): boolean {
  if (challengeBlocker(state, id)) return false;
  state.parked = state.run;
  state.run = createRun(CHALLENGES[id].site, state.meta, state.rng, id);
  return true;
}

/** Starts the attempt in progress over again. */
export function restartChallenge(state: GameState): boolean {
  const id = state.run.challenge;
  if (!id) return false;
  state.run = createRun(CHALLENGES[id].site, state.meta, state.rng, id);
  return true;
}

/** Leaves the attempt, won or not, and goes back to the site that was set aside. */
export function leaveChallenge(state: GameState): boolean {
  if (!state.run.challenge) return false;
  state.run = state.parked ?? createRun(REGIONS.urban.root, state.meta, state.rng);
  state.parked = null;
  return true;
}

export type ChallengeStatus = "running" | "won" | "late";

/** Where an attempt stands: still against the clock, won, or past its time without sustaining itself. */
export function challengeStatus(state: GameState): ChallengeStatus | null {
  const id = state.run.challenge;
  if (!id) return null;
  if (state.run.functions.selfSustaining && state.meta.challenges[id]) return "won";
  const par = CHALLENGES[id].par;
  return par > 0 && state.run.time > par ? "late" : "running";
}
