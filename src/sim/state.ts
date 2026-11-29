import { D, type Decimal, type Notation } from "../core/num";
import { pickDistinct, type RngState } from "../core/rng";
import { BALANCE } from "../data/balance";
import { CHALLENGES, CULTIVARS, ORGANISMS, SITES } from "../data/content";
import {
  ACHIEVEMENT_IDS,
  ANIMAL_IDS,
  ARRIVAL_IDS,
  CHALLENGE_IDS,
  CULTIVAR_IDS,
  FUNCTION_IDS,
  HABITAT_IDS,
  ORGANISM_IDS,
  PERK_IDS,
  REGION_IDS,
  SEED_UPGRADE_IDS,
  SITE_IDS,
  type AchievementId,
  type AnimalId,
  type ArrivalId,
  type ChallengeId,
  type CultivarId,
  type FunctionId,
  type HabitatId,
  type OrganismId,
  type PerkId,
  type RegionId,
  type SeedUpgradeId,
  type SiteId,
} from "../data/types";
import { resolve, type Resolved } from "./modifiers";

export const SAVE_VERSION = 4;

export interface Patch {
  open: boolean;
  /** Sweep units left before this patch opens. */
  rubble: number;
  /** Sweep units it started with, for drawing progress. */
  rubbleMax: number;
  habitat: HabitatId | null;
  soil: number;
  /** 0 to 1. */
  maturity: number;
  /** Contamination left to clean. While any is left, the patch's soil cannot be improved. */
  toxin: number;
  /** Contamination it started with, for drawing progress. */
  toxinMax: number;
}

export type BuffKind = "rain" | "soak" | "swarm";

export interface Buff {
  kind: BuffKind;
  /** Run time at which it ends. */
  expires: number;
  patch: number | null;
}

export interface ActiveArrival {
  id: ArrivalId;
  spawned: number;
  expires: number;
  /** 0 to 1, a random placement the renderer may use. */
  lane: number;
}

export interface Draft {
  offers: CultivarId[];
  picks: number;
  /** Times the offers may still be redrawn. */
  rerolls: number;
}

/** Everything that resets on Handover. */
export interface RunState {
  siteId: SiteId;
  biomass: Decimal;
  nutrients: Decimal;
  water: number;
  /** All Biomass grown this run, spent or not. */
  totalBiomass: Decimal;
  organisms: Record<OrganismId, number>;
  patches: Patch[];
  functions: Record<FunctionId, boolean>;
  cultivars: CultivarId[];
  /** Seconds of simulated time this run. */
  time: number;
  tended: number | null;
  buffs: Buff[];
  arrival: ActiveArrival | null;
  nextArrival: number;
  draft: Draft | null;
  /** Population of each species; 0 until it arrives. Fractional while growing. */
  animals: Record<AnimalId, number>;
  /** Species brought in by a Nesting Pair, which the site feeds whatever grows there. */
  settled: AnimalId[];
  /** The Hard Ground attempt this run is, if it is one. */
  challenge: ChallengeId | null;
}

/** One restored site type, in this Watershed. Handing the same type over again improves the entry. */
export interface LedgerEntry {
  siteId: SiteId;
  /** Most Biomass one run there has grown. */
  biomass: Decimal;
  /** Most Seeds one Handover there has paid. Sets the site's Standing. */
  seeds: Decimal;
  /** The fastest Handover there. */
  seconds: number;
  /** Handovers of this site type. */
  count: number;
}

/** The habitat on each patch, in order. */
export type Layout = (HabitatId | null)[];

/** One finished run, for the run history. */
export interface RunRecord {
  siteId: SiteId;
  seconds: number;
  seeds: Decimal;
  layout: Layout;
  cultivars: CultivarId[];
}

/** What a site type has ever managed, across every Watershed. */
export interface SiteStats {
  runs: number;
  bestSeeds: Decimal;
  /** Seconds of the fastest Handover; 0 if there has been none. */
  fastest: number;
  /** The layout of the run that paid `bestSeeds`. */
  bestLayout: Layout;
}

export type NextSiteRule = "same" | "rotate" | "weakest";

/** The player's automation rules. Each only does anything once the upgrade behind it is owned. */
export interface Automation {
  /** Plants the Gardener and Self-Seeding may buy. */
  plant: Record<OrganismId, boolean>;
  soilOn: boolean;
  /** Habitats the Soil Crew may spend Nutrients on. */
  soil: Record<HabitatId, boolean>;
  plansOn: boolean;
  /** The layout to lay out again on each site type. */
  plans: Partial<Record<SiteId, Layout>>;
  /** The plants each site type was last handed over with, which the Gardener may start on its own there. */
  planted: Partial<Record<SiteId, OrganismId[]>>;
  handoverOn: boolean;
  /** The Stewards wait until a Handover would pay at least this many Seeds. */
  handoverMinSeeds: number;
  nextSite: NextSiteRule;
  /** The cultivars last drafted on each site type, which the Stewards draft again when offered. */
  picks: Partial<Record<SiteId, CultivarId[]>>;
}

/** Everything that survives Handover. */
export interface MetaState {
  seeds: Decimal;
  seedsTotal: Decimal;
  seedBank: Record<SeedUpgradeId, boolean>;
  ledger: LedgerEntry[];
  handovers: number;
  lifetimeBiomass: Decimal;
  arrivalsClaimed: number;
  achievements: Record<AchievementId, boolean>;
  /** Unspent Links. */
  links: number;
  /** Links ever earned. Each one multiplies Seeds. */
  linksTotal: number;
  /** Watersheds connected. */
  watersheds: number;
  perks: Record<PerkId, boolean>;
  /** Handovers in each region, across every Watershed. Opens that region's sites. */
  regionHandovers: Record<RegionId, number>;
  /** The cultivar carried from site to site, if the Heirloom corridor is built. */
  heirloom: CultivarId | null;
  stats: Record<SiteId, SiteStats>;
  /** The most recent finished runs, newest last. */
  history: RunRecord[];
  automation: Automation;
  /** Hard Ground attempts won. Each gives its reward for good. */
  challenges: Record<ChallengeId, boolean>;
  /** Handovers each cultivar has been grown through. Enough of them and it is kept in the Seed Vault. */
  cultivarRuns: Record<CultivarId, number>;
  /** The Vault cultivars each site type starts with. */
  loadouts: Partial<Record<SiteId, CultivarId[]>>;
  /** Everything ever met, for the Codex. */
  seen: Seen;
}

export interface Seen {
  organisms: Record<OrganismId, boolean>;
  animals: Record<AnimalId, boolean>;
  arrivals: Record<ArrivalId, boolean>;
  cultivars: Record<CultivarId, boolean>;
}

export interface Settings {
  sfxVolume: number;
  musicVolume: number;
  notation: Notation;
  reducedMotion: boolean;
  /** The first-run hints: whether they show, and the ids of the ones already done or dismissed. */
  tutorial: TutorialSettings;
}

export interface TutorialSettings {
  show: boolean;
  done: string[];
}

export interface GameState {
  version: number;
  meta: MetaState;
  run: RunState;
  /** The site set aside while a Hard Ground attempt is played. It waits exactly as it was left. */
  parked: RunState | null;
  rng: RngState;
  /** Wall-clock ms of the last simulated moment; drives offline progress. */
  lastTick: number;
  settings: Settings;
}

function record<K extends string, V>(keys: readonly K[], value: (key: K) => V): Record<K, V> {
  const out = {} as Record<K, V>;
  for (const key of keys) out[key] = value(key);
  return out;
}

export function createAutomation(): Automation {
  return {
    plant: record(ORGANISM_IDS, () => true),
    soilOn: true,
    soil: record(HABITAT_IDS, () => true),
    plansOn: true,
    plans: {},
    planted: {},
    handoverOn: false,
    handoverMinSeeds: 0,
    nextSite: "weakest",
    picks: {},
  };
}

export function createMeta(): MetaState {
  return {
    seeds: D(0),
    seedsTotal: D(0),
    seedBank: record(SEED_UPGRADE_IDS, () => false),
    ledger: [],
    handovers: 0,
    lifetimeBiomass: D(0),
    arrivalsClaimed: 0,
    achievements: record(ACHIEVEMENT_IDS, () => false),
    links: 0,
    linksTotal: 0,
    watersheds: 0,
    perks: record(PERK_IDS, () => false),
    regionHandovers: record(REGION_IDS, () => 0),
    heirloom: null,
    stats: record(SITE_IDS, () => ({ runs: 0, bestSeeds: D(0), fastest: 0, bestLayout: [] })),
    history: [],
    automation: createAutomation(),
    challenges: record(CHALLENGE_IDS, () => false),
    cultivarRuns: record(CULTIVAR_IDS, () => 0),
    loadouts: {},
    seen: {
      organisms: record(ORGANISM_IDS, () => false),
      animals: record(ANIMAL_IDS, () => false),
      arrivals: record(ARRIVAL_IDS, () => false),
      cultivars: record(CULTIVAR_IDS, () => false),
    },
  };
}

export function rubbleFor(index: number, siteId: SiteId = "parkingLot"): number {
  const table = SITES[siteId].rubble ?? BALANCE.rubble;
  return table[Math.min(index, table.length - 1)] ?? 0;
}

/** A plant can be grown once enough sites have been handed over: in its own region, if it belongs to one. */
export function organismUnlocked(meta: MetaState, id: OrganismId): boolean {
  const def = ORGANISMS[id];
  const handovers = def.unlockRegion ? meta.regionHandovers[def.unlockRegion] : meta.handovers;
  return handovers >= def.unlockHandovers;
}

/** Habitats that cannot be made in this run: the site's, and a Hard Ground attempt's on top. */
export function bannedHabitats(run: Pick<RunState, "siteId" | "challenge">): readonly HabitatId[] {
  const site = SITES[run.siteId].bannedHabitats;
  const extra = run.challenge ? CHALLENGES[run.challenge].bans : undefined;
  return extra ? [...site, ...extra] : site;
}

/** A cultivar grown through enough Handovers is kept in the Seed Vault. */
export function vaulted(meta: MetaState, id: CultivarId): boolean {
  return meta.cultivarRuns[id] >= BALANCE.vaultRuns;
}

/** The Vault cultivars a run on this site type starts with: kept, growable there, and no more than the slots. */
export function loadoutFor(meta: MetaState, mods: Resolved, siteId: SiteId): CultivarId[] {
  const slots = Math.max(0, Math.floor(mods.param("vaultSlots")));
  return (meta.loadouts[siteId] ?? [])
    .filter((id) => vaulted(meta, id) && organismGrows(siteId, CULTIVARS[id].icon))
    .slice(0, slots);
}

/** Whether a plant can grow on a kind of site at all: it belongs to the region, and the site allows its habitat. */
export function organismGrows(siteId: SiteId, id: OrganismId): boolean {
  const def = ORGANISMS[id];
  const site = SITES[siteId];
  if (def.regions && !def.regions.includes(site.region)) return false;
  return !def.habitat || !site.bannedHabitats.includes(def.habitat);
}

/**
 * Cultivars that may be offered on a site: the plant each is about must be unlocked and grow in the
 * site's region, and its system must be open.
 */
export function cultivarPool(meta: MetaState, mods: Resolved, siteId: SiteId): CultivarId[] {
  return CULTIVAR_IDS.filter((id) => {
    const def = CULTIVARS[id];
    if (!organismUnlocked(meta, def.icon) || !organismGrows(siteId, def.icon)) return false;
    return !def.needsParam || mods.param(def.needsParam) > 0;
  });
}

/** Builds a fresh run on a site, applying permanent upgrades from `meta`. */
export function createRun(
  siteId: SiteId,
  meta: MetaState,
  rng: RngState,
  challenge: ChallengeId | null = null,
): RunState {
  const site = SITES[siteId];
  const mods = resolve(meta, null, challenge);
  const attempt = challenge ? CHALLENGES[challenge] : null;
  const startOpen = mods.param("startOpenPatches");
  const patches: Patch[] = [];
  for (let i = 0; i < site.patchCount; i++) {
    const open = i < startOpen;
    const rubble = rubbleFor(i, siteId);
    const toxin = site.toxin * BALANCE.toxinGrowth ** i;
    patches.push({
      open,
      rubble: open ? 0 : rubble,
      rubbleMax: rubble,
      habitat: null,
      soil: 0,
      maturity: 0,
      toxin,
      toxinMax: toxin,
    });
  }
  // A site starts with the plants an upgrade gives it, where they can grow at all.
  const organisms = record(ORGANISM_IDS, (id) =>
    organismGrows(siteId, id) && organismUnlocked(meta, id) ? mods.param(`start.${id}`) : 0,
  );

  const hasDraft = meta.handovers > 0 && !attempt;
  const pool = attempt ? [] : cultivarPool(meta, mods, siteId);
  // The Heirloom and the site's Vault cultivars are grown on top of the draft, so they are never also on offer.
  const kept: CultivarId[] =
    hasDraft && mods.param("keepCultivar") > 0 && meta.heirloom && pool.includes(meta.heirloom) ? [meta.heirloom] : [];
  if (!attempt) for (const id of loadoutFor(meta, mods, siteId)) if (!kept.includes(id)) kept.push(id);
  return {
    siteId,
    biomass: D(0),
    nutrients: D(0),
    water: mods.param("baseWaterCap") * mods.mult("waterCap"),
    totalBiomass: D(0),
    organisms,
    patches,
    functions: record(FUNCTION_IDS, (id) => id !== "selfSustaining" && mods.param(`startFunction.${id}`) > 0),
    cultivars: kept,
    time: 0,
    tended: null,
    buffs: [],
    arrival: null,
    nextArrival: BALANCE.arrivalFirst,
    draft: attempt
      ? attempt.offers.length > 0
        ? { offers: [...attempt.offers], picks: BALANCE.challengePicks, rerolls: 0 }
        : null
      : hasDraft
      ? {
          offers: pickDistinct(
            rng,
            pool.filter((id) => !kept.includes(id)),
            mods.param("draftOffers"),
          ),
          picks: mods.param("draftPicks"),
          rerolls: mods.param("draftRerolls"),
        }
      : null,
    animals: record(ANIMAL_IDS, () => 0),
    settled: [],
    challenge,
  };
}

export function createGame(seed: number, now: number): GameState {
  const meta = createMeta();
  const rng: RngState = { seed };
  return {
    version: SAVE_VERSION,
    meta,
    run: createRun("parkingLot", meta, rng),
    parked: null,
    rng,
    lastTick: now,
    settings: {
      sfxVolume: 0.6,
      musicVolume: 0.4,
      notation: "short",
      reducedMotion: false,
      tutorial: { show: true, done: [] },
    },
  };
}
