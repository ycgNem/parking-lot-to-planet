import { ACHIEVEMENTS, CODEX_SETS } from "../data/content";
import {
  ACHIEVEMENT_IDS,
  CHALLENGE_IDS,
  CODEX_SET_IDS,
  CULTIVAR_IDS,
  PERK_IDS,
  SEED_UPGRADE_IDS,
  type AchievementId,
  type AchievementTest,
} from "../data/types";
import { litChains, roleLit, rolePopulation, speciesPresent } from "./foodweb";
import { codexSetDone, restoredSiteTypes } from "./modifiers";
import { vaulted, type GameState } from "./state";
import { BALANCE } from "../data/balance";

export interface AchievementProgress {
  current: number;
  target: number;
  met: boolean;
}

function count(current: number, target: number): AchievementProgress {
  return { current: Math.min(current, target), target, met: current >= target };
}

/** How far along one achievement is. Achievements are permanent, so this is only asked of unearned ones. */
export function achievementProgress(state: GameState, test: AchievementTest): AchievementProgress {
  const { run, meta } = state;
  switch (test.kind) {
    case "runBiomass":
      return count(Math.min(run.totalBiomass.toNumber(), test.amount), test.amount);
    case "lifetimeBiomass":
      return count(Math.min(meta.lifetimeBiomass.toNumber(), test.amount), test.amount);
    case "organism":
      return count(run.organisms[test.id], test.count);
    case "soil":
      return count(Math.max(0, ...run.patches.map((patch) => patch.soil)), test.level);
    case "function":
      return count(run.functions[test.id] ? 1 : 0, 1);
    case "handovers":
      return count(meta.handovers, test.count);
    case "siteTypes":
      return count(restoredSiteTypes(meta).length, test.count);
    case "seeds":
      return count(Math.min(meta.seedsTotal.toNumber(), test.count), test.count);
    case "upgrades":
      return count(SEED_UPGRADE_IDS.filter((id) => meta.seedBank[id]).length, test.count);
    case "arrivals":
      return count(meta.arrivalsClaimed, test.count);
    case "animals":
      return count(speciesPresent(run).length, test.count);
    case "role":
      return roleLit(run, test.role)
        ? count(1, 1)
        : count(Math.min(rolePopulation(run, test.role), BALANCE.roleThreshold - 1), BALANCE.roleThreshold);
    case "chains":
      return count(litChains(run).length, test.count);
    case "watersheds":
      return count(meta.watersheds, test.count);
    case "restored":
      return count(meta.stats[test.site].runs > 0 ? 1 : 0, 1);
    case "links":
      return count(meta.linksTotal, test.count);
    case "perks":
      return count(PERK_IDS.filter((id) => meta.perks[id]).length, test.count);
    case "challenges":
      return count(CHALLENGE_IDS.filter((id) => meta.challenges[id]).length, test.count);
    case "vaulted":
      return count(CULTIVAR_IDS.filter((id) => vaulted(meta, id)).length, test.count);
    case "codexSets":
      return count(CODEX_SET_IDS.filter((id) => codexSetDone(meta, CODEX_SETS[id])).length, test.count);
    case "speed":
      return count(meta.ledger.some((entry) => entry.seconds <= test.seconds) ? 1 : 0, 1);
  }
}

/** Marks every achievement whose test now holds. Returns the ones newly earned. */
export function earnAchievements(state: GameState): AchievementId[] {
  const earned: AchievementId[] = [];
  for (const id of ACHIEVEMENT_IDS) {
    if (state.meta.achievements[id]) continue;
    if (achievementProgress(state, ACHIEVEMENTS[id].test).met) {
      state.meta.achievements[id] = true;
      earned.push(id);
    }
  }
  return earned;
}
