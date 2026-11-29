import { D, Decimal } from "../core/num";
import { BALANCE } from "../data/balance";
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
  type SiteId,
} from "../data/types";
import { resolve } from "../sim/modifiers";
import { advance } from "../sim/step";
import {
  createGame,
  createMeta,
  createRun,
  SAVE_VERSION,
  type ActiveArrival,
  type Automation,
  type Buff,
  type Draft,
  type GameState,
  type Layout,
  type LedgerEntry,
  type MetaState,
  type RunRecord,
  type RunState,
  type Settings,
  type TutorialSettings,
} from "../sim/state";

export const SAVE_KEY = "parking-lot-to-planet/save";
export const BACKUP_KEY = "parking-lot-to-planet/backup";

/** Where saves live. `localStorage` satisfies this; tests pass a Map-backed fake. */
export interface SaveStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

type Json = Record<string, unknown>;

/** Steps that upgrade a raw save from version N to N + 1. Add one whenever the saved shape changes. */
export const MIGRATIONS: Record<number, (raw: Json) => Json> = { 1: migrateV1, 2: migrateV2, 3: migrateV3 };

/** Version 1 (the first slice) had no contamination, animals, cultivar redraws or achievements. */
function migrateV1(raw: Json): Json {
  const run: Json = isObject(raw.run) ? { ...raw.run } : {};
  if (Array.isArray(run.patches)) {
    run.patches = run.patches.map((patch: unknown) => (isObject(patch) ? { ...patch, toxin: 0, toxinMax: 0 } : patch));
  }
  if (isObject(run.draft)) run.draft = { ...run.draft, rerolls: 0 };
  run.animals = {};
  run.settled = [];
  const meta: Json = isObject(raw.meta) ? { ...raw.meta } : {};
  meta.achievements = {};
  return { ...raw, version: 2, meta, run };
}

/**
 * Version 2 kept one Ledger entry per Handover and had no regions. Version 3 keeps one entry per site
 * type with a count, and counts Handovers per region. Every Handover before it was in the Urban region.
 */
function migrateV2(raw: Json): Json {
  const meta: Json = isObject(raw.meta) ? { ...raw.meta } : {};
  const ledger = Array.isArray(meta.ledger) ? meta.ledger.filter(isObject) : [];
  meta.ledger = ledger.map((entry) => ({ ...entry, count: 1 }));
  const handovers = typeof meta.handovers === "number" ? meta.handovers : ledger.length;
  meta.regionHandovers = { urban: handovers };
  return { ...raw, version: 3, meta };
}

/**
 * Version 4 added the first-run tutorial. A player who has already handed a site over knows the
 * basics, so it starts switched off for them and on for anyone still on their first site.
 */
function migrateV3(raw: Json): Json {
  const meta = isObject(raw.meta) ? raw.meta : {};
  const handovers = typeof meta.handovers === "number" ? meta.handovers : 0;
  const settings: Json = isObject(raw.settings) ? { ...raw.settings } : {};
  settings.tutorial = { show: handovers === 0, done: [] };
  return { ...raw, version: 4, settings };
}

/** Turns a state into a JSON string. Decimals are stored as tagged strings so they can be revived. */
export function serialize(state: GameState): string {
  const tag = (value: unknown): unknown => {
    if (value && typeof value === "object") {
      if ("mantissa" in value && "exponent" in value) return { $d: (value as Decimal).toString() };
      if (Array.isArray(value)) return value.map(tag);
      const out: Json = {};
      for (const [key, inner] of Object.entries(value)) out[key] = tag(inner);
      return out;
    }
    return value;
  };
  return JSON.stringify(tag(state));
}

function revive(value: unknown): unknown {
  if (value && typeof value === "object") {
    if (Array.isArray(value)) return value.map(revive);
    const obj = value as Json;
    if (typeof obj.$d === "string" && Object.keys(obj).length === 1) return D(obj.$d);
    const out: Json = {};
    for (const [key, inner] of Object.entries(obj)) out[key] = revive(inner);
    return out;
  }
  return value;
}

// A save is untrusted input: it may be old, hand-edited or cut short. Every field is checked, and
// anything missing or of the wrong type falls back to what a fresh game would have, so a save made
// before a new organism, upgrade or field existed still loads.

function isObject(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function num(value: unknown, fallback: number, min = -Infinity): number {
  return typeof value === "number" && Number.isFinite(value) && value >= min ? value : fallback;
}

function dec(value: unknown, fallback: Decimal): Decimal {
  if (!(value instanceof Decimal)) return fallback;
  return Number.isFinite(value.mantissa) && Number.isFinite(value.exponent) && value.gte(0) ? value : fallback;
}

function oneOf<T extends string>(ids: readonly T[], value: unknown): T | null {
  return typeof value === "string" && (ids as readonly string[]).includes(value) ? (value as T) : null;
}

function listOf<T extends string>(ids: readonly T[], value: unknown): T[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.map((item) => oneOf(ids, item)).filter((item): item is T => item !== null))];
}

function reviveLayout(value: unknown): Layout {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 16).map((item) => oneOf(HABITAT_IDS, item));
}

function flag(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function reviveAutomation(saved: unknown, fresh: Automation): Automation {
  const raw = isObject(saved) ? saved : {};
  const plant = isObject(raw.plant) ? raw.plant : {};
  for (const id of ORGANISM_IDS) fresh.plant[id] = flag(plant[id], true);
  const soil = isObject(raw.soil) ? raw.soil : {};
  for (const id of HABITAT_IDS) fresh.soil[id] = flag(soil[id], true);
  const plans = isObject(raw.plans) ? raw.plans : {};
  const picks = isObject(raw.picks) ? raw.picks : {};
  const planted = isObject(raw.planted) ? raw.planted : {};
  for (const id of SITE_IDS) {
    if (Array.isArray(plans[id])) fresh.plans[id] = reviveLayout(plans[id]);
    if (Array.isArray(planted[id])) fresh.planted[id] = listOf(ORGANISM_IDS, planted[id]);
    if (Array.isArray(picks[id])) fresh.picks[id] = listOf(CULTIVAR_IDS, picks[id]);
  }
  return {
    plant: fresh.plant,
    soilOn: flag(raw.soilOn, fresh.soilOn),
    soil: fresh.soil,
    plansOn: flag(raw.plansOn, fresh.plansOn),
    plans: fresh.plans,
    planted: fresh.planted,
    handoverOn: flag(raw.handoverOn, fresh.handoverOn),
    handoverMinSeeds: num(raw.handoverMinSeeds, 0, 0),
    nextSite: oneOf(["same", "rotate", "weakest"] as const, raw.nextSite) ?? fresh.nextSite,
    picks: fresh.picks,
  };
}

function reviveMeta(saved: unknown): MetaState {
  const raw = isObject(saved) ? saved : {};
  const fresh = createMeta();
  const bank = isObject(raw.seedBank) ? raw.seedBank : {};
  // One entry per site type. A save with several for the same type is merged, best of each.
  const bySite = new Map<SiteId, LedgerEntry>();
  for (const entry of Array.isArray(raw.ledger) ? raw.ledger : []) {
    if (!isObject(entry)) continue;
    const siteId = oneOf(SITE_IDS, entry.siteId);
    if (!siteId) continue;
    const next: LedgerEntry = {
      siteId,
      biomass: dec(entry.biomass, D(0)),
      seeds: dec(entry.seeds, D(0)),
      seconds: num(entry.seconds, 0, 0),
      count: Math.max(1, Math.floor(num(entry.count, 1, 1))),
    };
    const had = bySite.get(siteId);
    if (!had) {
      bySite.set(siteId, next);
    } else {
      had.biomass = Decimal.max(had.biomass, next.biomass);
      had.seeds = Decimal.max(had.seeds, next.seeds);
      had.seconds = Math.min(had.seconds, next.seconds);
      had.count += next.count;
    }
  }
  const ledger = [...bySite.values()];
  const perks = isObject(raw.perks) ? raw.perks : {};
  for (const id of PERK_IDS) fresh.perks[id] = perks[id] === true;
  const handovers = Math.floor(num(raw.handovers, ledger.length, 0));
  const regionHandovers = isObject(raw.regionHandovers) ? raw.regionHandovers : {};
  for (const id of REGION_IDS) {
    fresh.regionHandovers[id] = Math.floor(num(regionHandovers[id], id === "urban" ? handovers : 0, 0));
  }
  const stats = isObject(raw.stats) ? raw.stats : {};
  for (const id of SITE_IDS) {
    const site: unknown = stats[id];
    if (!isObject(site)) continue;
    fresh.stats[id] = {
      runs: Math.floor(num(site.runs, 0, 0)),
      bestSeeds: dec(site.bestSeeds, D(0)),
      fastest: num(site.fastest, 0, 0),
      bestLayout: reviveLayout(site.bestLayout),
    };
  }
  const history: RunRecord[] = [];
  for (const item of Array.isArray(raw.history) ? raw.history.slice(-BALANCE.historyLength) : []) {
    if (!isObject(item)) continue;
    const siteId = oneOf(SITE_IDS, item.siteId);
    if (!siteId) continue;
    history.push({
      siteId,
      seconds: num(item.seconds, 0, 0),
      seeds: dec(item.seeds, D(0)),
      layout: reviveLayout(item.layout),
      cultivars: listOf(CULTIVAR_IDS, item.cultivars),
    });
  }
  for (const id of SEED_UPGRADE_IDS) fresh.seedBank[id] = bank[id] === true;
  const achievements = isObject(raw.achievements) ? raw.achievements : {};
  for (const id of ACHIEVEMENT_IDS) fresh.achievements[id] = achievements[id] === true;
  // Hard Ground, the Seed Vault and the Codex: each id is checked, and anything missing starts blank.
  const challenges = isObject(raw.challenges) ? raw.challenges : {};
  for (const id of CHALLENGE_IDS) fresh.challenges[id] = challenges[id] === true;
  const cultivarRuns = isObject(raw.cultivarRuns) ? raw.cultivarRuns : {};
  for (const id of CULTIVAR_IDS) fresh.cultivarRuns[id] = Math.floor(num(cultivarRuns[id], 0, 0));
  const loadouts = isObject(raw.loadouts) ? raw.loadouts : {};
  for (const id of SITE_IDS) {
    if (Array.isArray(loadouts[id])) fresh.loadouts[id] = listOf(CULTIVAR_IDS, loadouts[id]).slice(0, 8);
  }
  const seen = isObject(raw.seen) ? raw.seen : {};
  const seenOrganisms = isObject(seen.organisms) ? seen.organisms : {};
  for (const id of ORGANISM_IDS) fresh.seen.organisms[id] = seenOrganisms[id] === true;
  const seenAnimals = isObject(seen.animals) ? seen.animals : {};
  for (const id of ANIMAL_IDS) fresh.seen.animals[id] = seenAnimals[id] === true;
  const seenArrivals = isObject(seen.arrivals) ? seen.arrivals : {};
  for (const id of ARRIVAL_IDS) fresh.seen.arrivals[id] = seenArrivals[id] === true;
  const seenCultivars = isObject(seen.cultivars) ? seen.cultivars : {};
  for (const id of CULTIVAR_IDS) fresh.seen.cultivars[id] = seenCultivars[id] === true;
  return {
    seeds: dec(raw.seeds, fresh.seeds),
    seedsTotal: dec(raw.seedsTotal, fresh.seedsTotal),
    seedBank: fresh.seedBank,
    ledger,
    handovers,
    lifetimeBiomass: dec(raw.lifetimeBiomass, fresh.lifetimeBiomass),
    arrivalsClaimed: Math.floor(num(raw.arrivalsClaimed, 0, 0)),
    achievements: fresh.achievements,
    links: Math.floor(num(raw.links, 0, 0)),
    linksTotal: Math.floor(num(raw.linksTotal, 0, 0)),
    watersheds: Math.floor(num(raw.watersheds, 0, 0)),
    perks: fresh.perks,
    regionHandovers: fresh.regionHandovers,
    heirloom: oneOf(CULTIVAR_IDS, raw.heirloom),
    stats: fresh.stats,
    history,
    automation: reviveAutomation(raw.automation, fresh.automation),
    challenges: fresh.challenges,
    cultivarRuns: fresh.cultivarRuns,
    loadouts: fresh.loadouts,
    seen: fresh.seen,
  };
}

function reviveRun(saved: unknown): RunState {
  const raw = isObject(saved) ? saved : {};
  const siteId = oneOf(SITE_IDS, raw.siteId) ?? "parkingLot";
  // A blank run on the same site: no upgrades, no draft. Its values are only fallbacks.
  const fresh = createRun(siteId, createMeta(), { seed: 1 });

  const organisms = isObject(raw.organisms) ? raw.organisms : {};
  for (const id of ORGANISM_IDS) fresh.organisms[id] = Math.floor(num(organisms[id], fresh.organisms[id], 0));
  const functions = isObject(raw.functions) ? raw.functions : {};
  for (const id of FUNCTION_IDS) fresh.functions[id] = functions[id] === true;
  const animals = isObject(raw.animals) ? raw.animals : {};
  for (const id of ANIMAL_IDS) fresh.animals[id] = num(animals[id], 0, 0);

  const savedPatches = Array.isArray(raw.patches) ? raw.patches : [];
  const patches = fresh.patches.map((blank, index) => {
    const patch: unknown = savedPatches[index];
    if (!isObject(patch)) return blank;
    const open = patch.open === true;
    return {
      open,
      rubble: open ? 0 : num(patch.rubble, blank.rubbleMax, 0),
      rubbleMax: num(patch.rubbleMax, blank.rubbleMax, 0),
      habitat: open ? oneOf(HABITAT_IDS, patch.habitat) : null,
      soil: Math.floor(num(patch.soil, 0, 0)),
      maturity: Math.min(1, num(patch.maturity, 0, 0)),
      toxin: num(patch.toxin, blank.toxin, 0),
      toxinMax: num(patch.toxinMax, blank.toxinMax, 0),
    };
  });

  const tended = num(raw.tended, -1, 0);
  const buffs: Buff[] = [];
  for (const buff of Array.isArray(raw.buffs) ? raw.buffs : []) {
    if (!isObject(buff)) continue;
    const kind = oneOf(["rain", "soak", "swarm"] as const, buff.kind);
    if (!kind || typeof buff.expires !== "number") continue;
    const patch = num(buff.patch, -1, 0);
    buffs.push({ kind, expires: buff.expires, patch: patch >= 0 && patch < patches.length ? patch : null });
  }

  let arrival: ActiveArrival | null = null;
  if (isObject(raw.arrival)) {
    const id = oneOf(ARRIVAL_IDS, raw.arrival.id);
    if (id) {
      arrival = {
        id,
        spawned: num(raw.arrival.spawned, 0),
        expires: num(raw.arrival.expires, 0),
        lane: Math.min(1, num(raw.arrival.lane, 0.5, 0)),
      };
    }
  }

  let draft: Draft | null = null;
  if (isObject(raw.draft)) {
    const offers = listOf(CULTIVAR_IDS, raw.draft.offers);
    if (offers.length > 0) {
      draft = {
        offers,
        picks: Math.floor(num(raw.draft.picks, BALANCE.draftPicks, 1)),
        rerolls: Math.floor(num(raw.draft.rerolls, 0, 0)),
      };
    }
  }

  return {
    siteId,
    biomass: dec(raw.biomass, fresh.biomass),
    nutrients: dec(raw.nutrients, fresh.nutrients),
    water: num(raw.water, fresh.water, 0),
    totalBiomass: dec(raw.totalBiomass, fresh.totalBiomass),
    organisms: fresh.organisms,
    patches,
    functions: fresh.functions,
    cultivars: listOf(CULTIVAR_IDS, raw.cultivars),
    time: num(raw.time, 0, 0),
    tended: tended >= 0 && tended < patches.length ? tended : null,
    buffs,
    arrival,
    nextArrival: num(raw.nextArrival, fresh.nextArrival, 0),
    draft,
    animals: fresh.animals,
    settled: listOf(ANIMAL_IDS, raw.settled),
    challenge: oneOf(CHALLENGE_IDS, raw.challenge),
  };
}

function reviveTutorial(saved: unknown, fresh: TutorialSettings): TutorialSettings {
  const raw = isObject(saved) ? saved : {};
  const done = Array.isArray(raw.done)
    ? raw.done.filter((id): id is string => typeof id === "string" && /^[a-zA-Z]{1,24}$/.test(id)).slice(0, 32)
    : [];
  return { show: typeof raw.show === "boolean" ? raw.show : fresh.show, done: [...new Set(done)] };
}

function reviveSettings(saved: unknown, fresh: Settings): Settings {
  const raw = isObject(saved) ? saved : {};
  return {
    sfxVolume: Math.min(1, num(raw.sfxVolume, fresh.sfxVolume, 0)),
    musicVolume: Math.min(1, num(raw.musicVolume, fresh.musicVolume, 0)),
    notation: raw.notation === "scientific" ? "scientific" : "short",
    reducedMotion: typeof raw.reducedMotion === "boolean" ? raw.reducedMotion : fresh.reducedMotion,
    tutorial: reviveTutorial(raw.tutorial, fresh.tutorial),
  };
}

/** Parses a saved string, migrating old versions. Throws if it is not a save at all. */
export function deserialize(text: string, now: number): GameState {
  let raw = JSON.parse(text) as Json;
  if (typeof raw !== "object" || raw === null || typeof raw.version !== "number") {
    throw new Error("Not a Parking Lot to Planet save");
  }
  if (raw.version > SAVE_VERSION) throw new Error("This save is from a newer version of the game");
  while ((raw.version as number) < SAVE_VERSION) {
    const migrate = MIGRATIONS[raw.version as number];
    if (!migrate) throw new Error(`No migration from save version ${String(raw.version)}`);
    raw = migrate(raw);
  }
  const fresh = createGame(1, now);
  const revived = revive(raw) as Json;
  const rng = isObject(revived.rng) ? revived.rng : {};
  const run = reviveRun(revived.run);
  return {
    version: SAVE_VERSION,
    meta: reviveMeta(revived.meta),
    run,
    // A site is only ever set aside for a Hard Ground attempt, and is itself never one.
    parked: run.challenge && isObject(revived.parked) ? { ...reviveRun(revived.parked), challenge: null } : null,
    rng: { seed: Math.trunc(num(rng.seed, fresh.rng.seed)) },
    lastTick: num(revived.lastTick, now),
    settings: reviveSettings(revived.settings, fresh.settings),
  };
}

function toBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(encoded: string): string {
  const binary = atob(encoded.trim());
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export function exportSave(state: GameState): string {
  return toBase64(serialize(state));
}

export function importSave(encoded: string, now: number): GameState {
  return deserialize(fromBase64(encoded), now);
}

export function saveGame(store: SaveStore, state: GameState, now: number): void {
  state.lastTick = now;
  const previous = store.getItem(SAVE_KEY);
  if (previous) store.setItem(BACKUP_KEY, previous);
  store.setItem(SAVE_KEY, serialize(state));
}

/** Loads the save, falling back to the backup slot, then to a new game. */
export function loadGame(store: SaveStore, now: number, seed: number): { state: GameState; recovered: boolean } {
  for (const key of [SAVE_KEY, BACKUP_KEY]) {
    const text = store.getItem(key);
    if (!text) continue;
    try {
      return { state: deserialize(text, now), recovered: key === BACKUP_KEY };
    } catch {
      // Try the next slot.
    }
  }
  return { state: createGame(seed, now), recovered: false };
}

export function wipeSave(store: SaveStore): void {
  store.removeItem(SAVE_KEY);
  store.removeItem(BACKUP_KEY);
}

export interface OfflineReport {
  seconds: number;
  capped: boolean;
  biomass: Decimal;
  nutrients: Decimal;
}

/** Simulates the time since `state.lastTick`. Returns null if too little time has passed to mention. */
export function applyOffline(state: GameState, now: number): OfflineReport | null {
  const elapsed = (now - state.lastTick) / 1000;
  state.lastTick = now;
  if (elapsed < BALANCE.offlineMinSeconds) return null;
  return simulateAway(state, elapsed);
}

/**
 * Simulates `elapsed` seconds with nobody there, up to the offline limit. Closing the page and
 * leaving it hidden in a background tab both go through here, so they are worth the same.
 */
export function simulateAway(state: GameState, elapsed: number): OfflineReport {
  const cap = resolve(state.meta, state.run).param("offlineCapHours") * 3600;
  const seconds = Math.min(elapsed, cap);
  const biomassBefore = state.run.totalBiomass;
  const nutrientsBefore = state.run.nutrients;
  advance(state, seconds);
  return {
    seconds,
    capped: elapsed > cap,
    biomass: state.run.totalBiomass.sub(biomassBefore),
    nutrients: state.run.nutrients.sub(nutrientsBefore),
  };
}
