import { formatDuration, formatNumber, formatPercent, type Notation } from "../core/num";
import { BALANCE } from "../data/balance";
import { ANIMALS, ARRIVALS, HABITATS, ORGANISMS, REGIONS, ROLES, SITES } from "../data/content";
import type { Effect, HabitatId, OrganismId, Requirement, RoleId, SiteId } from "../data/types";
import type { ClaimResult } from "../sim/actions";
import { growsWith, type Bottleneck, type Rates } from "../sim/rates";
import type { GameState } from "../sim/state";
import { routeClosed, type RequirementProgress } from "../sim/step";

export interface Advice {
  title: string;
  advice: string;
  tone: "guide" | "warn" | "good";
}

/** The one-line "what is holding me back" message. */
export function bottleneckAdvice(bottleneck: Bottleneck, state: GameState, rates: Rates): Advice {
  switch (bottleneck.kind) {
    case "sweep":
      return {
        title: "Clear the ground",
        advice: "Hold and drag across the ground to sweep the rubble away.",
        tone: "guide",
      };
    case "assign":
      return {
        title: `Patch ${bottleneck.patch + 1} is open`,
        advice: "Click it and choose a habitat. A Meadow is the place to start.",
        tone: "guide",
      };
    case "plant":
      return { title: "Nothing is growing yet", advice: "Plant Pioneer Grass from the list on the right.", tone: "guide" };
    case "homeless":
      return {
        title: `${ORGANISMS[bottleneck.organism].name} has nowhere to grow`,
        advice: `Make a patch a ${HABITATS[bottleneck.habitat].name} or they produce nothing.`,
        tone: "warn",
      };
    case "water":
      return {
        title: `Water: plants at ${formatPercent(bottleneck.efficiency)}`,
        advice:
          REGIONS[SITES[state.run.siteId].region].waterAdvice ??
          (rates.waterRain > 0
            ? "Richer soil grows thirstier plants. Plant Moss, grow Reeds in a Wetland and level its soil, or catch a Rainstorm."
            : rates.waterCapture > 0
              ? "No rain falls here. Reeds are the only water: plant more, level the Wetland's soil, and add Moss."
              : "No rain falls here. Make a Wetland and plant Reeds before anything thirsty."),
        tone: "warn",
      };
    case "contaminated":
      return {
        title: `Patch ${bottleneck.patch + 1} is poisoned`,
        advice:
          rates.cleanupPerSec > 0
            ? `Its soil cannot be improved until it is clean: about ${formatDuration(bottleneck.seconds)} to go. More Fungi, Worms or Lichen clean faster, and a Compost Bed multiplies them.`
            : "Its soil cannot be improved until it is clean. Fungi, Worms and Lichen clean poisoned ground.",
        tone: "warn",
      };
    case "noDecomposers":
      return {
        title: "Litter is going to waste",
        advice: "Fungi turn fallen litter into Nutrients, which level up soil.",
        tone: "warn",
      };
    case "decomposition":
      return {
        title: `Decomposition: ${formatPercent(bottleneck.processed)} of litter used`,
        advice: "More Fungi, or turn a patch into a Compost Bed.",
        tone: "warn",
      };
    case "maturing": {
      const def = HABITATS[bottleneck.habitat];
      const title = `${def.name} ${formatPercent(bottleneck.maturity)} grown`;
      const missing = plantsMissing(state, bottleneck.habitat);
      const needs = growsWith(state.run.siteId, bottleneck.habitat);
      if (needs && missing > 0) {
        const plant = ORGANISMS[needs.organism].name;
        return {
          title,
          advice:
            rates.planted[bottleneck.habitat] <= 0
              ? `It will not grow until ${plant} are planted in it.`
              : `Growing at ${formatPercent(rates.planted[bottleneck.habitat])} speed. Plant ${missing} more ${plant} for full speed.`,
          tone: "warn",
        };
      }
      const speed = rates.growth[bottleneck.habitat];
      const left = speed > 0 ? (1 - bottleneck.maturity) / speed : 0;
      return { title, advice: `It strengthens as it matures. About ${formatDuration(left)} to go.`, tone: "good" };
    }
    case "none":
      return { title: "Nothing is holding you back", advice: "Plant more and level up your soil.", tone: "good" };
  }
}

/** How many more of its plant a habitat needs before it matures at full speed. */
export function plantsMissing(state: GameState, habitat: HabitatId): number {
  const needs = growsWith(state.run.siteId, habitat);
  if (!needs) return 0;
  const patches = state.run.patches.filter((patch) => patch.open && patch.habitat === habitat).length;
  return Math.max(0, needs.count * Math.max(1, patches) - state.run.organisms[needs.organism]);
}

/** What one unit of an organism does, for the shop row. */
export function organismEffect(id: OrganismId, rates: Rates, notation: Notation): string {
  const def = ORGANISMS[id];
  const per = rates.byOrganism[id].perUnit;
  switch (id) {
    case "moss": {
      return `All plants drink less: thirst ÷${rates.mossHold.toFixed(2)} now`;
    }
    case "lichen":
      return rates.cleaning !== null
        ? `Cleans ${formatNumber(def.cleanup * rates.decompMult * rates.mods.mult("cleanup"), notation)} poison/s each, and breaks rubble`
        : "Breaks rubble. Half a Moss toward Retention";
    case "sedges": {
      const water = def.capture * rates.habitatMult.meadow * rates.mods.mult("capture") * rates.mods.mult("capture.sedges");
      return `+${formatNumber(per, notation)}/s and +${formatNumber(water, notation)} water/s each`;
    }
    case "biocrust": {
      const water = def.capture * rates.soilSponge * rates.mods.mult("capture") * rates.mods.mult("capture.biocrust");
      return `+${formatNumber(water, notation)} water/s each from dew. Counts toward Retention`;
    }
    case "succulents": {
      const held = (def.storage ?? 0) * rates.habitatMult.scrub * rates.mods.mult("waterCap");
      return `+${formatNumber(per, notation)}/s each, and holds ${formatNumber(held, notation)} water`;
    }
    case "mesquite": {
      const water = def.capture * rates.habitatMult.scrub * rates.mods.mult("capture") * rates.mods.mult("capture.mesquite");
      return `+${formatNumber(per, notation)}/s and +${formatNumber(water, notation)} water/s each`;
    }
    case "fungi":
      return `Processes ${formatNumber(def.decomp * rates.decompMult * rates.mods.mult("decomp"), notation)} litter/s each`;
    case "worms":
      return `+${formatPercent(BALANCE.wormYield * rates.mods.mult("wormYield"))} Nutrients per colony`;
    case "reeds": {
      const water = def.capture * rates.habitatMult.wetland * rates.mods.mult("capture") * rates.mods.mult("capture.reeds");
      return `+${formatNumber(per, notation)}/s and +${formatNumber(water, notation)} water/s each`;
    }
    default:
      return `+${formatNumber(per, notation)}/s each`;
  }
}

const STAT_LABEL: Record<string, string> = {
  biomass: "All Biomass",
  nutrients: "Nutrients",
  decomp: "Decomposition",
  thirst: "Thirst",
  wormYield: "Worm yield",
  mossEffect: "Moss effect",
  rain: "Rain",
  capture: "Water capture",
  waterCap: "Water cap",
  soilCost: "Soil cost",
  sweepPower: "Sweep power",
  autoClear: "Root clearing",
  arrivalRate: "Arrival rate",
  seeds: "Seeds",
  cleanup: "Cleaning poisoned soil",
  animalGrowth: "Animals settle in",
};

const PARAM_LABEL: Record<string, string> = {
  pollinationFlowers: "flowers needed for Pollination",
  startOpenPatches: "patches open at the start",
  startSoil: "soil level on every new habitat",
  keepSoil: "soil kept when a patch changes habitat",
  draftPicks: "cultivar picks",
  draftOffers: "cultivars offered",
  draftRerolls: "redraws of the cultivar offer",
  offlineCapHours: "hours of offline progress",
  baseWaterCap: "base water storage",
  dormantFloor: "of full growth kept by thirsty plants when dry",
  autoPlant: "self-seeding grass",
  autoBuy: "self-planting of everything you grow",
  autoClaim: "missed Arrivals caught for you",
  tendAway: "tending while away",
  selfGrow: "woodland and scrub that grow without planting",
  wildlife: "animals arrive",
};

function statName(stat: string): string {
  const [group, target] = stat.split(".");
  if (!target || !group) return STAT_LABEL[stat] ?? stat;
  const name =
    target in ORGANISMS
      ? ORGANISMS[target as OrganismId].name
      : target in HABITATS
        ? HABITATS[target as keyof typeof HABITATS].name
        : target;
  if (group === "animal") return target in ROLES ? ROLES[target as RoleId].name : target;
  if (group === "capture") return `${name} water capture`;
  if (group === "biomass") return name;
  if (group === "litter") return `${name} litter`;
  if (group === "thirst") return `${name} thirst`;
  if (group === "maturity") return `${name} growth speed`;
  if (group === "arrival") return `${target in ARRIVALS ? ARRIVALS[target as keyof typeof ARRIVALS].name : target} chance`;
  return `${name} ${group}`;
}

/** Human-readable form of one effect, e.g. "Meadow ×3". */
export function effectText(effect: Effect): string {
  if ("stat" in effect) {
    const mult = Number.isInteger(effect.mult) ? String(effect.mult) : effect.mult.toFixed(2).replace(/0+$/, "");
    return `${statName(effect.stat)} ×${mult}`;
  }
  if (effect.param.startsWith("start.")) {
    const id = effect.param.slice("start.".length);
    return `+${effect.add} ${id in ORGANISMS ? ORGANISMS[id as OrganismId].name : id} to start with`;
  }
  const amount = effect.param === "dormantFloor" ? formatPercent(effect.add) : String(effect.add);
  return `${effect.add > 0 ? "+" : ""}${amount} ${PARAM_LABEL[effect.param] ?? effect.param}`;
}

/** What covers a patch that has not been opened yet, on each kind of ground. */
const GROUND_NAME: Record<(typeof SITES)[SiteId]["ground"], string> = {
  pavement: "pavement",
  roof: "roofing felt",
  slab: "a concrete slab",
  track: "ballast and rail",
  gravel: "packed gravel",
  sand: "dry sand",
  salt: "a salt crust",
  ash: "ash and char",
  rock: "bare rock",
};

export function groundName(siteId: SiteId): string {
  return GROUND_NAME[SITES[siteId].ground];
}

/** The toast for an Arrival that was claimed, by hand or by Catchers. */
export function claimText(result: ClaimResult, format: (value: ClaimResult["biomass"]) => string): string {
  switch (result.id) {
    case "seedDrift":
      return `Seed Drift: +${format(result.biomass)} Biomass`;
    case "rainstorm":
      return `Rainstorm: water refilled.${result.soaked !== null ? ` Patch ${result.soaked + 1} soaked: ×${BALANCE.soakMult}.` : ""}`;
    case "pollinatorSwarm":
      return `Pollinator Swarm: Meadow ×${BALANCE.swarmMult} for ${BALANCE.swarmSeconds}s`;
    case "migration":
      return result.species === 1
        ? "Migration: your one species filled out to what the site can feed"
        : `Migration: all ${result.species} species filled out to what the site can feed`;
    case "nesting":
      return result.animal ? `Nesting Pair: ${ANIMALS[result.animal].name} settled in early` : "Nesting Pair";
  }
}

export interface RequirementLine {
  label: string;
  value: string;
  met: boolean;
  /** What counts toward it, where that is not obvious from the label. */
  hint: string;
  /** Another way to meet the same requirement, which is not the one being followed. */
  alt: boolean;
}

function progressValue(progress: RequirementProgress): string {
  if (progress.met) return "✓";
  if (progress.target === 1 && progress.current <= 1) return formatPercent(progress.current);
  return `${Math.floor(Math.min(progress.current, progress.target))}/${progress.target}`;
}

function pointsHint(req: Requirement): string {
  if (req.kind !== "points") return "";
  const each = (per: number): string => (per === 0.5 ? "half a point" : per === 1 ? "1 point" : `${per} points`);
  return req.from
    .map((source) => `${"organism" in source ? ORGANISMS[source.organism].name : ROLES[source.role].name}: ${each(source.per)} each`)
    .join(" · ");
}

/** A route's name, without the parts that only say where it applies. */
function routeLabel(req: Requirement, progress: RequirementProgress): string {
  if (req.kind !== "allOf" || !progress.parts) return progress.label;
  return req.parts
    .map((part, index) => (part.kind === "siteBans" ? "" : (progress.parts?.[index]?.label ?? "")))
    .filter((label) => label !== "")
    .join(" + ");
}

/**
 * The lines a requirement shows in a list: one per thing to do. Where there are several routes, the
 * one furthest along is spelled out and the others follow as single "or" lines.
 */
export function requirementLines(
  req: Requirement,
  progress: RequirementProgress,
  siteId: SiteId,
  /** Habitats a Hard Ground attempt closes on top of the site's own. */
  alsoBanned: readonly HabitatId[] = [],
): RequirementLine[] {
  if (req.kind === "siteBans") return [];
  if (req.kind === "allOf" && progress.parts) {
    const parts = progress.parts;
    return req.parts.flatMap((part, index) => {
      const partProgress = parts[index];
      return partProgress ? requirementLines(part, partProgress, siteId, alsoBanned) : [];
    });
  }
  if (req.kind === "anyOf" && progress.options) {
    const routes = req.options
      .map((option, index) => ({ option, progress: progress.options?.[index] }))
      .filter((route): route is { option: Requirement; progress: RequirementProgress } => route.progress !== undefined)
      // A route that needs something this site cannot give is not shown as a choice.
      .filter((route) => !routeClosed(route.option, siteId, alsoBanned));
    const lead = routes.find((route) => route.progress.label === progress.label) ?? routes[0];
    if (!lead) return [];
    const lines = requirementLines(lead.option, lead.progress, siteId, alsoBanned);
    for (const route of routes) {
      if (route === lead) continue;
      lines.push({
        label: `or ${routeLabel(route.option, route.progress)}`,
        value: route.progress.met ? "✓" : "",
        met: route.progress.met,
        hint: "Another way to earn this. Either one will do.",
        alt: true,
      });
    }
    return lines;
  }
  return [{ label: progress.label, value: progressValue(progress), met: progress.met, hint: pointsHint(req), alt: false }];
}
