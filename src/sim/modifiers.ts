import { BALANCE } from "../data/balance";
import {
  CHAINS,
  CHALLENGES,
  CODEX_SETS,
  CULTIVARS,
  FUNCTIONS,
  PERKS,
  REGIONS,
  ROLES,
  SEED_UPGRADES,
  SITES,
} from "../data/content";
import {
  ACHIEVEMENT_IDS,
  CHAIN_IDS,
  CHALLENGE_IDS,
  CODEX_SET_IDS,
  FUNCTION_IDS,
  PERK_IDS,
  ROLE_IDS,
  SEED_UPGRADE_IDS,
  type ChallengeId,
  type CodexSetDef,
  type Effect,
  type Param,
  type SiteId,
  type Stat,
} from "../data/types";
import { chainLit, roleLit } from "./foodweb";
import type { MetaState, RunState } from "./state";

export interface SourceLine {
  source: string;
  effect: Effect;
}

export interface Resolved {
  /** Product of every multiplier on this stat; 1 if none. */
  mult(stat: Stat): number;
  /** Base value plus every addition to this parameter. */
  param(param: Param): number;
  lines: SourceLine[];
}

/** Parameters that do not start at zero. */
const PARAM_BASE: Partial<Record<Param, number>> = {
  draftPicks: BALANCE.draftPicks,
  draftOffers: BALANCE.draftOffers,
  offlineCapHours: BALANCE.offlineCapHours,
  baseWaterCap: BALANCE.baseWaterCap,
  dormantFloor: BALANCE.dormantFloor,
  vaultSlots: BALANCE.vaultSlots,
};

/** How much of a Codex set has been met. */
export function codexSetProgress(meta: MetaState, set: CodexSetDef): { seen: number; total: number } {
  let seen = 0;
  let total = 0;
  const tally = <K extends string>(ids: readonly K[] | undefined, known: Record<K, boolean>): void => {
    for (const id of ids ?? []) {
      total += 1;
      if (known[id]) seen += 1;
    }
  };
  tally(set.organisms, meta.seen.organisms);
  tally(set.animals, meta.seen.animals);
  tally(set.arrivals, meta.seen.arrivals);
  tally(set.cultivars, meta.seen.cultivars);
  return { seen, total };
}

export function codexSetDone(meta: MetaState, set: CodexSetDef): boolean {
  const { seen, total } = codexSetProgress(meta, set);
  return total > 0 && seen >= total;
}

/** Site types in the Ledger, each counted once. */
export function restoredSiteTypes(meta: MetaState): SiteId[] {
  return [...new Set(meta.ledger.map((entry) => entry.siteId))];
}

export function achievementCount(meta: MetaState): number {
  let count = 0;
  for (const id of ACHIEVEMENT_IDS) if (meta.achievements[id]) count += 1;
  return count;
}

/**
 * Every active effect with the thing that grants it. This is the only place effects are gathered.
 * A Hard Ground attempt is played from nothing: its own kit and rule, and none of what the player owns.
 * `challenge` is for the moment before a run exists.
 */
export function collectEffects(
  meta: MetaState,
  run: RunState | null,
  challenge: ChallengeId | null = null,
): SourceLine[] {
  const lines: SourceLine[] = [];
  const add = (source: string, effects: readonly Effect[]): void => {
    for (const effect of effects) lines.push({ source, effect });
  };
  const attempt = run?.challenge ?? challenge;
  if (attempt) {
    const def = CHALLENGES[attempt];
    for (const id of def.kit) add(`Kit: ${SEED_UPGRADES[id].name}`, SEED_UPGRADES[id].effects);
    add(`Hard Ground: ${def.name}`, def.effects);
    if (run) addRun(run, add);
    return lines;
  }

  const seeds = meta.seedsTotal.toNumber();
  if (seeds > 0) add("Seeds", [{ stat: "biomass", mult: 1 + BALANCE.seedBonus * seeds }]);

  const medals = achievementCount(meta);
  const medalSteps = Math.floor(medals / BALANCE.achievementStep);
  if (medalSteps > 0) {
    add(`Achievements (${medals})`, [{ stat: "biomass", mult: BALANCE.achievementMult ** medalSteps }]);
  }

  if (meta.linksTotal > 0) {
    add(`Links (${meta.linksTotal})`, [{ stat: "seeds", mult: 1 + BALANCE.linkSeedBonus * meta.linksTotal }]);
  }
  for (const id of PERK_IDS) {
    if (meta.perks[id]) add(`Corridor: ${PERKS[id].name}`, PERKS[id].effects);
  }

  for (const siteId of restoredSiteTypes(meta)) {
    const site = SITES[siteId];
    add(`Ledger: ${site.name}`, [{ stat: "biomass", mult: BALANCE.ledgerMult }, ...site.ledgerEffects]);
  }

  for (const id of SEED_UPGRADE_IDS) {
    if (meta.seedBank[id]) add(`Seed Bank: ${SEED_UPGRADES[id].name}`, SEED_UPGRADES[id].effects);
  }
  for (const id of CHALLENGE_IDS) {
    if (meta.challenges[id]) add(`Hard Ground: ${CHALLENGES[id].name}`, CHALLENGES[id].reward);
  }
  for (const id of CODEX_SET_IDS) {
    if (codexSetDone(meta, CODEX_SETS[id])) add(`Codex: ${CODEX_SETS[id].name}`, CODEX_SETS[id].effects);
  }

  if (run) addRun(run, add);
  return lines;
}

/** What the run itself adds: its region and site, its cultivars, Functions and animals. */
function addRun(run: RunState, add: (source: string, effects: readonly Effect[]) => void): void {
  {
    const region = REGIONS[SITES[run.siteId].region];
    add(`Region: ${region.name}`, region.effects);
    add(`Site: ${SITES[run.siteId].name}`, SITES[run.siteId].effects);
    for (const id of run.cultivars) add(`Cultivar: ${CULTIVARS[id].name}`, CULTIVARS[id].effects);
    for (const id of FUNCTION_IDS) {
      if (run.functions[id]) add(`Function: ${FUNCTIONS[id].name}`, FUNCTIONS[id].effects);
    }
    for (const id of ROLE_IDS) {
      if (roleLit(run, id)) add(`Food Web: ${ROLES[id].name}`, ROLES[id].effects);
    }
    for (const id of CHAIN_IDS) {
      if (chainLit(run, id)) add(`Food Web: ${CHAINS[id].name}`, CHAINS[id].effects);
    }
    if (run.buffs.some((buff) => buff.kind === "swarm")) {
      add("Pollinator Swarm", [{ stat: "biomass.meadow", mult: BALANCE.swarmMult }]);
    }
  }
}

export function resolve(meta: MetaState, run: RunState | null, challenge: ChallengeId | null = null): Resolved {
  const lines = collectEffects(meta, run, challenge);
  const mults = new Map<Stat, number>();
  const params = new Map<Param, number>();
  for (const { effect } of lines) {
    if ("stat" in effect) mults.set(effect.stat, (mults.get(effect.stat) ?? 1) * effect.mult);
    else params.set(effect.param, (params.get(effect.param) ?? 0) + effect.add);
  }
  return {
    mult: (stat) => mults.get(stat) ?? 1,
    param: (param) => (PARAM_BASE[param] ?? 0) + (params.get(param) ?? 0),
    lines,
  };
}
