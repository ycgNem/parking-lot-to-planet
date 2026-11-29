// Headless balance check: scripted players run the real simulation and print a timeline.
//
//   npm run balance              every campaign below
//   npm run balance -- Dry       only campaigns whose name starts with "Dry"
//   npm run balance -- openings  every opening on every site, from the same mid-game position
//   npm run balance -- watershed [links] [hours] [region]
//                                a whole Watershed by hand, Connect, then two more in `region` (urban
//                                or dryland), each left to the Stewards once its sites have plans
//   npm run balance -- dry       the first Dry Country Watershed, run by run
//   npm run balance -- vault [region]
//                                what one more cultivar from the Seed Vault is worth on each kind of site
//   npm run balance -- challenges [n] [name]
//                                every Hard Ground attempt: the known solution, the site's usual
//                                build, and n other layouts with every pair of cultivars
//   npm run balance -- search [n] [region]
//                                n patch layouts on every site of a region, best and worst
//   npm run balance -- hold [min] what a finished site pays if it is not handed over yet
//
// Compare the printed times with the pacing targets in docs/MILESTONES.md.
import { formatDuration, formatNumber } from "../src/core/num";
import { BALANCE } from "../src/data/balance";
import {
  ANIMALS,
  CHAINS,
  CHALLENGES,
  CULTIVARS,
  FUNCTIONS,
  ORGANISMS,
  PERKS,
  REGIONS,
  ROLES,
  SEED_UPGRADES,
  SITES,
} from "../src/data/content";
import {
  CHAIN_IDS,
  CHALLENGE_IDS,
  FUNCTION_IDS,
  HABITAT_IDS,
  ORGANISM_IDS,
  REGION_IDS,
  ROLE_IDS,
  SEED_UPGRADE_IDS,
  SITE_IDS,
  type ChainId,
  type CultivarId,
  type HabitatId,
  type OrganismId,
  type ChallengeId,
  type PerkId,
  type RegionId,
  type Requirement,
  type RoleId,
  type SeedUpgradeId,
  type SiteId,
} from "../src/data/types";
import {
  assignHabitat,
  buyOrganism,
  buyPerk,
  buySeedUpgrade,
  canAssign,
  canConnect,
  chooseCultivars,
  claimArrival,
  beginChallenge,
  connectWatershed,
  currentRegion,
  handover,
  linksForConnect,
  nextSiteFor,
  organismCost,
  plantBlocker,
  seedsForHandover,
  siteStanding,
  siteUnlocked,
  soilBlocker,
  soilCost,
  sweep,
  upgradeSoil,
} from "../src/sim/actions";
import { chainLit, roleLit, speciesPresent } from "../src/sim/foodweb";
import { computeRates, growsWith, type Env } from "../src/sim/rates";
import { resolve } from "../src/sim/modifiers";
import { bannedHabitats, createGame, cultivarPool, organismUnlocked, type GameState } from "../src/sim/state";
import { deserialize, serialize } from "../src/save/save";
import { step } from "../src/sim/step";

interface PatchPlan {
  habitat: HabitatId;
  /** Convert to woodland once the run reaches this many seconds. */
  woodlandAt?: number;
}

interface Strategy {
  name: string;
  /** Patch by patch. Sites with fewer patches use the start of the list; a banned habitat becomes meadow. */
  plan: PatchPlan[];
  /** Overrides `plan` on particular sites. */
  sitePlans?: Partial<Record<SiteId, PatchPlan[]>>;
  /** Sweep units per second while the player is sweeping. */
  sweepRate: number;
  /** Seconds of the run during which the player actively sweeps. */
  sweepUntil: number;
  /** Chance of catching each Arrival. */
  catchRate: number;
  /** The bot buys a plant a Function or a growing habitat needs once it costs less than this share of its bank. */
  eager: number;
  /** A careful player: never buys a thirsty plant that would push demand past inflow. */
  keepWaterPositive?: boolean;
}

const ACTIVE: Env = { active: true };
const DT = 0.5;
const LIMIT = 4 * 3600;
let quiet = false;

function log(state: GameState, message: string): void {
  if (!quiet) console.log(`  ${formatDuration(state.run.time).padStart(8)}  ${message}`);
}

function say(message: string): void {
  if (!quiet) console.log(message);
}

/** Plants the bot should push toward because a Function or a growing habitat needs them. */
function organismTargets(state: GameState): Set<OrganismId> {
  const run = state.run;
  const wanted = new Set<OrganismId>();
  const banned = bannedHabitats(run);
  /** A route is open if the site allows its habitats and its plants can be planted right now. */
  const open = (req: Requirement): boolean => {
    if (req.kind === "patch") return !banned.includes(req.habitat);
    if (req.kind === "siteBans") return banned.includes(req.habitat);
    if (req.kind === "organism") return organismUnlocked(state.meta, req.id) && !plantBlocker(run, req.id);
    if (req.kind === "allOf") return req.parts.every(open);
    if (req.kind === "anyOf") return req.options.some(open);
    return true;
  };
  const visit = (req: Requirement): void => {
    if (req.kind === "anyOf") {
      // Hedge: work toward every route that is open, as a player unsure of the faster one would.
      req.options.filter(open).forEach(visit);
    } else if (req.kind === "allOf") {
      req.parts.forEach(visit);
    } else if (req.kind === "organism") {
      if (run.organisms[req.id] < req.count) wanted.add(req.id);
    } else if (req.kind === "points") {
      // Several plants can fill the role: push whichever is cheapest per point right now.
      let best: { id: OrganismId; price: number } | null = null;
      let points = 0;
      for (const source of req.from) {
        if (!("organism" in source)) continue;
        points += run.organisms[source.organism] * source.per;
        if (!organismUnlocked(state.meta, source.organism) || plantBlocker(run, source.organism)) continue;
        const price = organismCost(source.organism, run.organisms[source.organism], 1).toNumber() / source.per;
        if (!best || price < best.price) best = { id: source.organism, price };
      }
      if (points < req.target && best) wanted.add(best.id);
    }
  };
  for (const id of FUNCTION_IDS) {
    if (!run.functions[id]) FUNCTIONS[id].requirements.forEach(visit);
  }
  // Habitats that mature only as fast as they are planted.
  for (const id of HABITAT_IDS) {
    const needs = growsWith(run.siteId, id);
    if (!needs || !organismUnlocked(state.meta, needs.organism)) continue;
    const growing = run.patches.filter((patch) => patch.open && patch.habitat === id);
    if (growing.some((patch) => patch.maturity < 1) && run.organisms[needs.organism] < needs.count * growing.length) {
      wanted.add(needs.organism);
    }
  }
  return wanted;
}

function planFor(strategy: Strategy, state: GameState, index: number): HabitatId | null {
  const run = state.run;
  const plan = (strategy.sitePlans?.[run.siteId] ?? strategy.plan)[index];
  if (!plan) return null;
  const want: HabitatId = plan.woodlandAt !== undefined && run.time >= plan.woodlandAt ? "woodland" : plan.habitat;
  return bannedHabitats(run).includes(want) ? "meadow" : want;
}

/** One decision pass: the bot buys the best thing it can afford, repeatedly. */
function act(state: GameState, strategy: Strategy): void {
  const run = state.run;

  // Habitats
  run.patches.forEach((patch, index) => {
    const want = planFor(strategy, state, index);
    if (!patch.open || !want) return;
    if (patch.habitat !== want && canAssign(run, index, want) === "ok") {
      assignHabitat(state, index, want);
      log(state, `patch ${index + 1} -> ${want}`);
    }
  });

  const poisoned = run.patches.some((patch) => patch.open && patch.toxin > 0);
  for (let guard = 0; guard < 200; guard++) {
    const rates = computeRates(state, ACTIVE);
    const base = rates.biomassPerSec.toNumber();
    const targets = organismTargets(state);
    let best: { id: OrganismId; score: number } | null = null;
    for (const id of ORGANISM_IDS) {
      if (!organismUnlocked(state.meta, id) || plantBlocker(run, id)) continue;
      const cost = organismCost(id, run.organisms[id], 1);
      if (cost.gt(run.biomass)) continue;
      const costN = cost.toNumber();
      run.organisms[id] += 1;
      const after = computeRates(state, ACTIVE);
      run.organisms[id] -= 1;
      if (
        strategy.keepWaterPositive &&
        ORGANISMS[id].thirst > 0 &&
        after.waterDemand > after.waterInflow &&
        after.waterDemand > rates.waterDemand
      ) {
        continue;
      }
      let score = (after.biomassPerSec.toNumber() - base) / costN;
      const nutrientGain = after.nutrientsPerSec.toNumber() - rates.nutrientsPerSec.toNumber();
      score += (nutrientGain * 2) / costN;
      // Poisoned ground: cleaning twice as fast is worth about half again the site's growth.
      if (poisoned) {
        const gain = (after.cleanupPerSec - rates.cleanupPerSec) / Math.max(1, rates.cleanupPerSec);
        score += (0.5 * Math.max(base, 1) * gain) / costN;
      }
      // Work toward Function thresholds once they are cheap relative to the bank.
      if (targets.has(id) && costN < run.biomass.toNumber() * strategy.eager) score += 1e6 / costN;
      if (score > 0 && (!best || score > best.score)) best = { id, score };
    }
    if (!best) break;
    buyOrganism(state, best.id, 1);
  }

  // Soil: buy the cheapest level that is allowed.
  for (let guard = 0; guard < 50; guard++) {
    let pick: { index: number; cost: number } | null = null;
    run.patches.forEach((_, index) => {
      if (soilBlocker(run, index)) return;
      const cost = soilCost(state, index);
      if (cost.gt(run.nutrients)) return;
      if (!pick || cost.toNumber() < pick.cost) pick = { index, cost: cost.toNumber() };
    });
    if (!pick) break;
    upgradeSoil(state, (pick as { index: number }).index);
  }
}

interface RunResult {
  seconds: number;
  finished: boolean;
  roles: RoleId[];
  chains: ChainId[];
}

function playRun(state: GameState, strategy: Strategy, limit: number = LIMIT): RunResult {
  const run = () => state.run;
  let rngState = 12345;
  const chance = (): number => {
    rngState = (rngState * 1103515245 + 12345) & 0x7fffffff;
    return rngState / 0x7fffffff;
  };
  let nextAct = 0;
  let firstAuto: number | null = null;
  let thirsty = 0;
  let wasted = 0;
  let driest = 1;
  const rolesLit = new Set<RoleId>();
  const chainsLit = new Set<ChainId>();
  const result = (finished: boolean): RunResult => {
    say(`  first root-opened patch at ${firstAuto === null ? "never" : formatDuration(firstAuto)}`);
    say(
      `  water short for ${formatDuration(thirsty)} (worst ${Math.round(driest * 100)}%); litter going unprocessed for ${formatDuration(wasted)}`,
    );
    const animals = speciesPresent(run());
    if (animals.length > 0) {
      say(`  animals: ${animals.map((id) => `${ANIMALS[id].name} ${Math.floor(run().animals[id])}`).join(", ")}`);
    }
    return { seconds: run().time, finished, roles: [...rolesLit], chains: [...chainsLit] };
  };

  while (run().time < limit) {
    if (run().time < strategy.sweepUntil) {
      const before = run().patches.filter((patch) => patch.open).length;
      sweep(state, strategy.sweepRate * DT);
      if (run().patches.filter((patch) => patch.open).length > before) {
        log(state, `patch ${before + 1} opened by sweeping`);
      }
    }
    if (run().time >= nextAct) {
      act(state, strategy);
      nextAct = run().time + 3;
    }
    const events = step(state, DT, ACTIVE);
    const now = computeRates(state, ACTIVE);
    if (now.waterEfficiency < 0.999) thirsty += DT;
    driest = Math.min(driest, now.waterEfficiency);
    if (now.bottleneck.kind === "decomposition" || now.bottleneck.kind === "noDecomposers") wasted += DT;
    for (const index of events.patchesOpened) {
      if (firstAuto === null) firstAuto = run().time;
      log(state, `patch ${index + 1} opened by roots`);
    }
    for (const index of events.patchesCleaned) log(state, `patch ${index + 1} cleaned`);
    for (const id of events.animalsArrived) log(state, `${ANIMALS[id].name} arrived`);
    for (const id of ROLE_IDS) {
      if (!rolesLit.has(id) && roleLit(run(), id)) {
        rolesLit.add(id);
        log(state, `ROLE ${ROLES[id].name} filled`);
      }
    }
    for (const id of CHAIN_IDS) {
      if (!chainsLit.has(id) && chainLit(run(), id)) {
        chainsLit.add(id);
        log(state, `CHAIN ${CHAINS[id].name} complete`);
      }
    }
    for (const id of events.functionsEarned) {
      const rates = computeRates(state, ACTIVE);
      log(state, `FUNCTION ${FUNCTIONS[id].name}  (${formatNumber(rates.biomassPerSec)}/s, total ${formatNumber(run().totalBiomass)})`);
    }
    if (run().arrival && chance() < strategy.catchRate * DT) {
      const under = run().patches.findIndex((patch) => patch.open && patch.habitat === "meadow");
      claimArrival(state, under >= 0 ? under : null, ACTIVE);
    }
    if (run().functions.selfSustaining) return result(true);
    if (Math.floor(run().time) % 600 === 0 && Math.floor(run().time - DT) % 600 !== 0) {
      const rates = computeRates(state, ACTIVE);
      const counts = ORGANISM_IDS.filter((id) => run().organisms[id] > 0)
        .map((id) => `${ORGANISMS[id].name.split(" ").pop()}:${run().organisms[id]}`)
        .join(" ");
      const soil = run()
        .patches.map((patch) =>
          patch.open ? `${(patch.habitat ?? "-").slice(0, 2)}${patch.soil}${patch.toxin > 0 ? "!" : ""}` : "x",
        )
        .join(" ");
      log(state, `${formatNumber(rates.biomassPerSec)}/s  nut ${formatNumber(rates.nutrientsPerSec)}/s  water ${Math.round(rates.waterEfficiency * 100)}% (${formatNumber(rates.waterInflow)}/${formatNumber(rates.waterDemand)})  litter used ${rates.litterPerSec.gt(0) ? Math.min(100, Math.round(rates.decompCapacity.div(rates.litterPerSec).toNumber() * 100)) : 100}%  [${soil}]  ${counts}`);
    }
  }
  return result(false);
}

/** What a player buys first: shorter runs, then the Food Web, then comfort, then whatever is affordable. */
const SEED_ORDER: SeedUpgradeId[] = [
  "nurseLogs",
  "headStart",
  "starterStand",
  "wildlife",
  "seedTrays",
  "openGround",
  "deepRoots",
  "topsoil",
  "rainBarrels",
  "wildlifeCorridor",
  ...SEED_UPGRADE_IDS,
];

function spendSeeds(state: GameState): void {
  for (let pass = 0; pass < 3; pass++) {
    for (const id of SEED_ORDER) {
      if (buySeedUpgrade(state, id)) say(`  bought ${SEED_UPGRADES[id].name}`);
    }
  }
}

/**
 * A sensible player's draft: skip a cultivar whose downside lands on a habitat this layout leans on,
 * or whose upside needs a habitat the site bans. Otherwise take them in the order offered.
 */
function draftPicks(state: GameState, strategy: Strategy): CultivarId[] {
  const draft = state.run.draft;
  if (!draft) return [];
  const site = SITES[state.run.siteId];
  const plan = (strategy.sitePlans?.[state.run.siteId] ?? strategy.plan).slice(0, site.patchCount);
  const uses = (habitat: HabitatId): boolean =>
    !site.bannedHabitats.includes(habitat) && plan.some((p) => p.habitat === habitat || (habitat === "woodland" && p.woodlandAt !== undefined));
  const penalty = (id: CultivarId): number => {
    let score = 0;
    for (const effect of CULTIVARS[id].effects) {
      if (!("stat" in effect)) continue;
      const [group, target] = effect.stat.split(".");
      const habitat = HABITAT_IDS.find((h) => h === target);
      if (group === "biomass" && habitat) {
        if (effect.mult < 1 && uses(habitat)) score += 2;
        if (effect.mult > 1 && !uses(habitat)) score += 2;
      }
      if (effect.stat === "biomass" && effect.mult < 1) score += 1;
      // Runs end on a habitat's clock, so anything that slows one costs the whole run.
      if (group === "maturity" && effect.mult < 1) score += 3;
      if (group === "capture" && effect.mult < 1 && site.id === "canal") score += 2;
    }
    return score;
  };
  const ranked = [...draft.offers].sort((a, b) => penalty(a) - penalty(b));
  return ranked.slice(0, draft.picks);
}

/** `fixedDraft` overrides what the draft offers, so two strategies can be compared on the same cultivars. */
function playCampaign(strategy: Strategy, sites: SiteId[], fixedDraft?: CultivarId[]): void {
  console.log(`\n=== ${strategy.name} ===`);
  const state = createGame(99, 0);
  const summary: string[] = [];
  for (const [runIndex, site] of sites.entries()) {
    console.log(`\n-- run ${runIndex + 1}: ${state.run.siteId}`);
    if (state.run.draft) {
      if (fixedDraft) state.run.draft.offers = [...fixedDraft];
      const picks = draftPicks(state, strategy);
      chooseCultivars(state, picks);
      console.log(`  drafted ${picks.join(", ")}`);
    }
    const result = playRun(state, strategy);
    const seeds = seedsForHandover(state);
    console.log(
      `  ${result.finished ? "SELF-SUSTAINING" : "TIMED OUT"} at ${formatDuration(result.seconds)}; total ${formatNumber(state.run.totalBiomass)}; seeds ${formatNumber(seeds)}`,
    );
    summary.push(
      `${site} ${result.finished ? formatDuration(result.seconds) : "TIMED OUT"}${result.chains.length > 0 ? ` (${result.chains.join("+")})` : ""}`,
    );
    if (!result.finished) break;
    const next = sites[runIndex + 1] ?? site;
    if (handover(state, next) === null) {
      console.log(`  could not hand over to ${next}`);
      break;
    }
    spendSeeds(state);
  }
  console.log(`\n  summary: ${summary.join("  |  ")}`);
  const medals = Object.values(state.meta.achievements).filter(Boolean).length;
  console.log(`  achievements ${medals}; seeds earned ${formatNumber(state.meta.seedsTotal)}`);
}

const BALANCED: Strategy = {
  name: "Balanced: 2 meadow, compost, wetland, late woodland x2",
  plan: [
    { habitat: "meadow" },
    { habitat: "compost" },
    { habitat: "wetland" },
    { habitat: "meadow" },
    { habitat: "woodland" },
    { habitat: "meadow", woodlandAt: 1500 },
    { habitat: "meadow" },
    { habitat: "woodland" },
  ],
  sweepRate: 6,
  sweepUntil: 300,
  catchRate: 0.1,
  eager: 0.25,
};

const FOREST: Strategy = {
  name: "Forest rush: early woodland x3",
  plan: [
    { habitat: "meadow" },
    { habitat: "woodland" },
    { habitat: "compost" },
    { habitat: "wetland" },
    { habitat: "woodland" },
    { habitat: "woodland" },
    { habitat: "woodland" },
    { habitat: "meadow" },
  ],
  sweepRate: 6,
  sweepUntil: 300,
  catchRate: 0.1,
  eager: 0.6,
};

const MEADOW: Strategy = {
  name: "Meadow wide: 3 meadow, compost, wetland, one woodland",
  plan: [
    { habitat: "meadow" },
    { habitat: "meadow" },
    { habitat: "compost" },
    { habitat: "wetland" },
    { habitat: "meadow" },
    { habitat: "woodland" },
    { habitat: "meadow" },
    { habitat: "meadow" },
  ],
  sweepRate: 6,
  sweepUntil: 300,
  catchRate: 0.1,
  eager: 0.25,
};

const IDLE_PLAYER: Strategy = {
  ...BALANCED,
  name: "Mostly idle: balanced layout, one minute of sweeping, no Arrivals",
  sweepUntil: 60,
  catchRate: 0,
};

const WETLAND_FIRST: Strategy = {
  ...BALANCED,
  name: "Water-wise: wetland on patch 2, never plants past what the water supports",
  plan: [
    { habitat: "meadow" },
    { habitat: "wetland" },
    { habitat: "compost" },
    { habitat: "meadow" },
    { habitat: "woodland" },
    { habitat: "meadow", woodlandAt: 1500 },
    { habitat: "meadow" },
    { habitat: "woodland" },
  ],
  keepWaterPositive: true,
};

const DRY_START: Strategy = {
  ...BALANCED,
  name: "Dry start: the wetland goes on the last patch",
  plan: [
    { habitat: "meadow" },
    { habitat: "compost" },
    { habitat: "meadow" },
    { habitat: "woodland" },
    { habitat: "meadow", woodlandAt: 1500 },
    { habitat: "wetland" },
    { habitat: "meadow" },
    { habitat: "woodland" },
  ],
  sitePlans: {
    rooftop: [{ habitat: "meadow" }, { habitat: "compost" }, { habitat: "meadow" }, { habitat: "wetland" }],
  },
};

/** Turns "MCFW" letters into a plan: Meadow, Compost, Forest (woodland), Wetland. */
function layout(letters: string): PatchPlan[] {
  const habitat: Record<string, HabitatId> = { M: "meadow", C: "compost", F: "woodland", W: "wetland", S: "scrub" };
  return [...letters].map((letter) => ({ habitat: habitat[letter] ?? "meadow" }));
}

// The best layout the `search` mode found on each site (150 layouts a site, 36 on the Rooftop),
// padded to eight patches. `openings` plays all five on every site to show how far apart they are.
const LOT_BEST: Strategy = { ...BALANCED, name: "Lot: compost and woodland early, wetland last", plan: layout("MCFFCWCF") };
const CANAL_BEST: Strategy = { ...BALANCED, name: "Canal: wetland by the third patch", plan: layout("CMWFFCCF") };
const ROOF_BEST: Strategy = { ...BALANCED, name: "Roof: one meadow, two compost beds", plan: layout("MCCWFFCF") };
const BROWN_BEST: Strategy = { ...BALANCED, name: "Brown: compost first, three beds", plan: layout("CMFWCCFC") };
const RAIL_BEST: Strategy = { ...BALANCED, name: "Rail: three woodlands first", plan: layout("FFFMCCWC") };

/** A player who learns each site: the layout the `search` mode found best there. */
const TOUR: Strategy = {
  ...BALANCED,
  name: "Tour: every Urban site in order, with each site's own opening",
  sitePlans: {
    parkingLot: LOT_BEST.plan,
    canal: CANAL_BEST.plan,
    rooftop: ROOF_BEST.plan,
    brownfield: BROWN_BEST.plan,
    railYard: RAIL_BEST.plan,
  },
};

// Dry Country. Scrub does what woodland does in the city, and nothing in it drinks.
const DRY_SCRUB: Strategy = { ...BALANCED, name: "Dry: scrub first, one meadow", plan: layout("SCMSSCSC") };
const DRY_MEADOW: Strategy = { ...BALANCED, name: "Dry: meadow first, as in the city", plan: layout("MCSMSCMS") };
const DRY_TOUR: Strategy = {
  ...DRY_SCRUB,
  name: "Dry tour: every Dry Country site in order, with each site's own opening",
  sitePlans: {
    gravelPit: layout("MSCSCC"),
    dryWash: layout("WCMCSM"),
    saltFlat: layout("CMSSCSCS"),
    burnScar: layout("CMSMCC"),
    mesa: layout("CMCS"),
  },
};
const DRY_OPENINGS: Strategy[] = [DRY_SCRUB, DRY_MEADOW];

function tourFor(state: GameState): Strategy {
  return currentRegion(state) === "dryland" ? DRY_TOUR : TOUR;
}

const OPENINGS: Strategy[] = [LOT_BEST, CANAL_BEST, ROOF_BEST, BROWN_BEST, RAIL_BEST, BALANCED, MEADOW, DRY_START];

/**
 * Every opening on every site, each from the position a player first meets that site in: the Tour
 * is played up to the site, and every opening then starts from that same save with the same
 * cultivars. Runs here end on a timer (a woodland or a rooftop meadow has to grow), so openings are
 * ranked by Seeds earned per minute, which is what a player is really choosing between.
 */
function compareOpenings(): void {
  quiet = true;
  console.log("");
  console.log("=== Openings: minutes to hand over / Seeds earned, from the save the Tour reaches each site with ===");
  console.log("");
  console.log("site".padEnd(12) + OPENINGS.map((s) => (s.name.split(":")[0] ?? "").padStart(15)).join(""));
  const tour = createGame(99, 0);
  const sites: SiteId[] = ["parkingLot", "canal", "rooftop", "brownfield", "railYard"];
  for (const [index, siteId] of sites.entries()) {
    const snapshot = serialize(tour);
    const picks = draftPicks(tour, TOUR);
    const results = OPENINGS.map((strategy) => {
      const state = deserialize(snapshot, 0);
      if (state.run.draft) chooseCultivars(state, picks);
      const result = playRun(state, strategy);
      // Unrounded, so a run that ends just short of the next Seed is not ranked a whole Seed down.
      const seeds = state.run.totalBiomass.div(BALANCE.seedDivisor).pow(BALANCE.seedExponent).toNumber();
      const minutes = result.seconds / 60;
      return { minutes, seeds, finished: result.finished, rate: result.finished ? seeds / minutes : 0 };
    });
    const best = Math.max(...results.map((r) => r.rate));
    const cells = results.map((r) => {
      const text = r.finished ? `${r.minutes.toFixed(1)}m / ${r.seeds < 100 ? r.seeds.toFixed(1) : Math.round(r.seeds)}` : "never";
      return (r.rate === best ? `*${text}` : text).padStart(15);
    });
    console.log(siteId.padEnd(12) + cells.join(""));

    // Carry the Tour itself forward to the next site.
    if (tour.run.draft) chooseCultivars(tour, picks);
    const played = playRun(tour, TOUR);
    const next = sites[index + 1];
    if (!played.finished || !next || handover(tour, next) === null) break;
    spendSeeds(tour);
  }
  quiet = false;
}

const LETTER: Record<HabitatId, string> = { meadow: "M", compost: "C", wetland: "W", woodland: "F", scrub: "S" };

/**
 * Looks for each site's best layout without assuming one: plays a sample of every way to lay the
 * patches out (all of them, where a site is small enough) and lists the best by Seeds per minute.
 */
/** A save at the start of the first Dry Country Watershed, reached the way the Tour reaches it. */
function dryStart(): GameState {
  const before = quiet;
  quiet = true;
  const state = createGame(99, 0);
  const log = console.log;
  console.log = () => {};
  playWatershedByHand(state, 50, 40);
  connectWatershed(state, "dryland");
  buyCorridors(state);
  spendSeeds(state);
  console.log = log;
  quiet = before;
  return state;
}

function searchLayouts(sample: number, region: RegionId): void {
  quiet = true;
  let seed = 12345;
  const random = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  const tour = region === "dryland" ? dryStart() : createGame(99, 0);
  quiet = true;
  const carry = tourFor(tour);
  const openings = region === "dryland" ? DRY_OPENINGS : OPENINGS;
  const sites: SiteId[] = REGIONS[region].sites;
  for (const [index, siteId] of sites.entries()) {
    const site = SITES[siteId];
    const allowed = HABITAT_IDS.filter((id) => !site.bannedHabitats.includes(id));
    const layouts = new Map<string, HabitatId[]>();
    const total = allowed.length ** site.patchCount;
    const add = (layout: HabitatId[]): void => {
      if (allowed.every((id) => layout.includes(id))) layouts.set(layout.map((id) => LETTER[id]).join(""), layout);
    };
    if (total <= sample * 3) {
      for (let n = 0; n < total; n++) {
        add(Array.from({ length: site.patchCount }, (_, i) => allowed[Math.floor(n / allowed.length ** i) % allowed.length]!));
      }
    } else {
      for (const strategy of openings) add(strategy.plan.slice(0, site.patchCount).map((entry) => entry.habitat));
      for (let tries = 0; layouts.size < sample && tries < sample * 20; tries++) {
        add(Array.from({ length: site.patchCount }, () => allowed[Math.floor(random() * allowed.length)]!));
      }
    }
    const snapshot = serialize(tour);
    const picks = draftPicks(tour, carry);
    const results = [...layouts].map(([name, layout]) => {
      const state = deserialize(snapshot, 0);
      if (state.run.draft) chooseCultivars(state, picks);
      const strategy: Strategy = { ...BALANCED, name, plan: layout.map((habitat) => ({ habitat })), sitePlans: {} };
      const result = playRun(state, strategy);
      const seeds = state.run.totalBiomass.div(BALANCE.seedDivisor).pow(BALANCE.seedExponent).toNumber();
      const minutes = result.seconds / 60;
      return { name, layout, minutes, seeds, rate: result.finished ? seeds / minutes : 0 };
    });
    results.sort((a, b) => b.rate - a.rate);
    const finished = results.filter((r) => r.rate > 0);
    console.log("");
    console.log(`=== ${site.name}: ${results.length} layouts, ${finished.length} finish ===`);
    for (const r of finished.slice(0, 8)) {
      console.log(`  ${r.name}  ${r.minutes.toFixed(1)}m  ${r.seeds < 100 ? r.seeds.toFixed(1) : Math.round(r.seeds)} seeds  ${r.rate.toFixed(2)}/min`);
    }
    const worst = finished[finished.length - 1];
    if (worst) console.log(`  worst: ${worst.name}  ${worst.minutes.toFixed(1)}m  ${worst.rate.toFixed(2)}/min`);
    // What the best fifth have in common: how many of each habitat, and what goes on the first two patches.
    const top = finished.slice(0, Math.max(1, Math.ceil(finished.length / 5)));
    const counts = allowed.map((id) => `${LETTER[id]} ${(top.reduce((sum, r) => sum + r.layout.filter((h) => h === id).length, 0) / top.length).toFixed(1)}`);
    const firsts = allowed.map((id) => `${LETTER[id]} ${Math.round((100 * top.filter((r) => r.layout[0] === id).length) / top.length)}%`);
    const seconds = allowed.map((id) => `${LETTER[id]} ${Math.round((100 * top.filter((r) => r.layout[1] === id).length) / top.length)}%`);
    console.log(`  best fifth: patches of each ${counts.join(", ")} | first patch ${firsts.join(", ")} | second patch ${seconds.join(", ")}`);

    if (tour.run.draft) chooseCultivars(tour, picks);
    const played = playRun(tour, carry);
    const next = sites[index + 1];
    if (!played.finished) console.log(`  the tour's own layout did not finish the ${site.name}`);
    if (!played.finished || !next || handover(tour, next) === null) break;
    spendSeeds(tour);
  }
  quiet = false;
}

/** Corridors in the order a player after automation would build them. */
const PERK_ORDER: PerkId[] = [
  "sitePlans",
  "stewards",
  "soilCrew",
  "oldRoots",
  "heirloom",
  "standingMeadow",
  "wetGround",
  "openCountry",
  // Dry Country, once it is reached.
  "groundwork",
  "nurseryStock",
  "cisterns",
  "tradeWinds",
  "rangeland",
  "seedExchange",
  "standingCrew",
  "livingSoil",
];

function standings(state: GameState): string {
  const region = currentRegion(state);
  const parts = REGIONS[region].sites.map((id) => `${SITES[id].name.split(" ").pop()} ${siteStanding(state.meta, id)}`);
  return `${parts.join(", ")} = ${linksForConnect(state.meta, region)} Links`;
}

function buyCorridors(state: GameState): void {
  for (let pass = 0; pass < 3; pass++) {
    for (const id of PERK_ORDER) {
      if (buyPerk(state, id)) console.log(`  built ${PERKS[id].name} (${PERKS[id].cost}); ${state.meta.links} Links left`);
    }
  }
}

/**
 * One Watershed played by hand, the way the Tour plays: each new site type as it opens, then the
 * weakest site again and again, until the Standing adds up to `target` Links. Returns seconds played.
 */
function playWatershedByHand(state: GameState, target: number, maxRuns: number): number {
  let clock = 0;
  const region = currentRegion(state);
  const tour = tourFor(state);
  for (let runs = 1; runs <= maxRuns; runs++) {
    if (state.run.draft) chooseCultivars(state, draftPicks(state, tour));
    const siteId = state.run.siteId;
    const result = playRun(state, tour);
    if (!result.finished) {
      console.log(`  run ${runs}: ${siteId} TIMED OUT`);
      return clock + result.seconds;
    }
    clock += result.seconds;
    const seeds = seedsForHandover(state);
    const restored = new Set<SiteId>([...state.meta.ledger.map((entry) => entry.siteId), siteId]);
    const fresh = REGIONS[region].sites.find((id) => !restored.has(id) && siteUnlocked(state, id, true));
    handover(state, fresh ?? nextSiteFor(state));
    quiet = false;
    spendSeeds(state);
    quiet = true;
    console.log(
      `  run ${String(runs).padStart(2)}  ${siteId.padEnd(10)} ${formatDuration(result.seconds).padStart(8)}  +${formatNumber(seeds).padStart(6)} Seeds  at ${formatDuration(clock).padStart(9)}  ${standings(state)}`,
    );
    if (canConnect(state) && linksForConnect(state.meta, region) >= target) break;
  }
  return clock;
}

/**
 * Nobody at the keyboard: the Stewards, Site Plans, the Soil Crew and the Gardener run the sites.
 * The player looks in every `checkIn` seconds to spend Seeds. Returns the seconds that passed.
 */
function playUnattended(state: GameState, seconds: number, checkIn: number): number {
  state.meta.automation.handoverOn = true;
  let clock = 0;
  let nextCheck = checkIn;
  let handovers = 0;
  let runSeconds = 0;
  let shortest = Infinity;
  let longest = 0;
  while (clock < seconds) {
    const events = step(state, DT, ACTIVE);
    clock += DT;
    runSeconds += DT;
    if (events.handedOver) {
      handovers += 1;
      shortest = Math.min(shortest, runSeconds);
      longest = Math.max(longest, runSeconds);
      if (handovers <= 12 || handovers % 25 === 0) {
        console.log(
          `  handover ${String(handovers).padStart(3)}  ${events.handedOver.siteId.padEnd(10)} ${formatDuration(runSeconds).padStart(8)}  +${formatNumber(events.handedOver.seeds).padStart(6)} Seeds  at ${formatDuration(clock).padStart(9)}  ${standings(state)}`,
        );
      }
      runSeconds = 0;
    }
    if (runSeconds > 2 * 3600) {
      const rates = computeRates(state, ACTIVE);
      const run = state.run;
      console.log(
        `  STALLED on ${run.siteId} after ${formatDuration(runSeconds)}: ${run.patches.filter((patch) => patch.open).length} patches open, ${formatNumber(rates.biomassPerSec)}/s, bottleneck ${rates.bottleneck.kind}, missing ${FUNCTION_IDS.filter((id) => !run.functions[id]).join(" ")}`,
      );
      break;
    }
    if (clock >= nextCheck) {
      nextCheck += checkIn;
      spendSeeds(state);
    }
  }
  console.log(
    `  ${handovers} handovers in ${formatDuration(clock)}; shortest ${formatDuration(shortest)}, longest ${formatDuration(longest)}; ${standings(state)}`,
  );
  state.meta.automation.handoverOn = false;
  return clock;
}

/**
 * The second prestige, end to end: a Watershed by hand, Connect at `target` Links, the corridors,
 * the Seed Bank bought back by hand, then `hours` with only the Stewards playing. Three times over.
 */
function playWatersheds(target: number, hours: number, later: RegionId): void {
  quiet = true;
  const state = createGame(99, 0);
  let clock = 0;
  for (let watershed = 1; watershed <= 3; watershed++) {
    console.log(`\n=== Watershed ${watershed}: ${REGIONS[currentRegion(state)].name} ===`);
    if (watershed === 1) {
      console.log(`-- by hand, until the Standing adds up to ${target} Links`);
      clock += playWatershedByHand(state, target, 40);
    } else {
      // A kind of site has to be played by hand once before the Stewards have a plan for it.
      const planned = (): boolean => REGIONS[currentRegion(state)].sites.every((id) => state.meta.automation.plans[id]);
      console.log("-- by hand until the Gardener is bought back and every site has a plan");
      for (let runs = 0; runs < 12 && !(state.meta.seedBank.gardener && planned()); runs++) {
        clock += playWatershedByHand(state, 9999, 1);
      }
      console.log(`-- unattended for ${hours} h, Seeds spent every 30 minutes`);
      clock += playUnattended(state, hours * 3600, 1800);
      if (!canConnect(state)) {
        console.log("  not every site type was restored: finishing by hand");
        clock += playWatershedByHand(state, 0, 10);
      }
    }
    const links = connectWatershed(state, later);
    console.log(`  CONNECTED at ${formatDuration(clock)} for ${links} Links (total ever ${state.meta.linksTotal})`);
    if (links === null) break;
    buyCorridors(state);
    console.log(`  begins with ${formatNumber(state.meta.seeds)} Seeds`);
    quiet = false;
    spendSeeds(state);
    quiet = true;
  }
  quiet = false;
}

/**
 * Does staying on a finished site pay? The Tour is played to a full Seed Bank, then one more site is
 * held past Self-sustaining, and the Seeds a Handover would pay are printed every five minutes.
 */
function playHold(minutes: number): void {
  quiet = true;
  const state = createGame(99, 0);
  playWatershedByHand(state, 99, 12);
  console.log(`\n=== Holding the ${SITES[state.run.siteId].name} past Self-sustaining ===`);
  if (state.run.draft) chooseCultivars(state, draftPicks(state, TOUR));
  playRun(state, TOUR);
  const report = (): void => {
    const seeds = seedsForHandover(state);
    const perMinute = seeds.toNumber() / (state.run.time / 60);
    console.log(
      `  ${formatDuration(state.run.time).padStart(8)}  ${formatNumber(seeds).padStart(7)} Seeds  ${formatNumber(perMinute).padStart(7)}/min  ${formatNumber(computeRates(state, ACTIVE).biomassPerSec)}/s`,
    );
  };
  report();
  let nextAct = 0;
  let nextReport = Math.ceil(state.run.time / 300) * 300;
  while (state.run.time < minutes * 60) {
    if (state.run.time >= nextAct) {
      act(state, TOUR);
      nextAct = state.run.time + 3;
    }
    step(state, DT, ACTIVE);
    if (state.run.time >= nextReport) {
      report();
      nextReport += 300;
    }
  }
  quiet = false;
}

/** The first Dry Country Watershed, run by run and in full: what is planted, and how short of water it runs. */
function playDryTour(): void {
  const state = dryStart();
  quiet = false;
  console.log(`\n=== ${DRY_TOUR.name} ===`);
  const summary: string[] = [];
  for (const [index, siteId] of REGIONS.dryland.sites.entries()) {
    console.log(`\n-- run ${index + 1}: ${state.run.siteId}`);
    if (state.run.draft) {
      const picks = draftPicks(state, DRY_TOUR);
      chooseCultivars(state, picks);
      console.log(`  drafted ${picks.join(", ")}`);
    }
    const result = playRun(state, DRY_TOUR);
    const seeds = seedsForHandover(state);
    const counts = ORGANISM_IDS.filter((id) => state.run.organisms[id] > 0)
      .map((id) => `${ORGANISMS[id].name.split(" ").pop()}:${state.run.organisms[id]}`)
      .join(" ");
    console.log(`  ${result.finished ? "SELF-SUSTAINING" : "TIMED OUT"} at ${formatDuration(result.seconds)}; seeds ${formatNumber(seeds)}; ${counts}`);
    summary.push(`${siteId} ${result.finished ? formatDuration(result.seconds) : "TIMED OUT"}${result.chains.length > 0 ? ` (${result.chains.join("+")})` : ""}`);
    if (!result.finished) break;
    const next = REGIONS.dryland.sites[index + 1] ?? siteId;
    if (handover(state, next) === null) break;
    spendSeeds(state);
  }
  console.log(`\n  summary: ${summary.join("  |  ")}`);
}

// ------------------------------------------------------------ Hard Ground

/** The known way through each attempt: a layout and the two cultivars to pick. */
const SOLUTIONS: Record<ChallengeId, { plan: string; picks: CultivarId[] }> = {
  rootbound: { plan: "MCFFCW", picks: ["flashMeadow", "deepRootGrass"] },
  hardpan: { plan: "CCMCWFCC", picks: ["wormCastings", "flashMeadow"] },
  stormCountry: { plan: "MCWC", picks: ["stormChasers", "cushionMoss"] },
  deepShade: { plan: "CMFWCC", picks: ["heavyCanopy", "treeFerns"] },
  hedgerow: { plan: "CCCMCCMW", picks: ["thicketShrubs", "flashMeadow"] },
  sedgeMarsh: { plan: "MCMWFC", picks: ["tussockSedges", "deepRootGrass"] },
  longDry: { plan: "CSSCMS", picks: ["silverSage", "creosoteRing"] },
  openRange: { plan: "WMCMWC", picks: ["floodplainReeds", "superbloom"] },
  heatwave: { plan: "SCMS", picks: ["silverSage", "deepRootGrass"] },
  secondBurn: { plan: "SCMSCS", picks: ["barrelCactus", "silverSage"] },
};

/** A save in which every attempt can be begun: one Watershed in, every site handed over once. */
function challengeSave(id: ChallengeId): GameState {
  const state = createGame(99, 0);
  state.meta.watersheds = 1;
  state.meta.handovers = 20;
  for (const region of REGION_IDS) state.meta.regionHandovers[region] = 10;
  for (const site of SITE_IDS) state.meta.stats[site].runs = 1;
  if (!beginChallenge(state, id)) throw new Error(`cannot begin ${id}`);
  return state;
}

/** Plays one attempt with a layout and a pair of cultivars. Returns the seconds it took, or null. */
function playChallenge(id: ChallengeId, letters: string, picks: CultivarId[] | null, limit: number): number | null {
  const state = challengeSave(id);
  const strategy: Strategy = { ...BALANCED, name: letters, plan: layout(letters), sitePlans: {} };
  if (state.run.draft) {
    const chosen = picks ?? draftPicks(state, strategy);
    if (!chooseCultivars(state, chosen)) throw new Error(`bad picks for ${id}: ${chosen.join(", ")}`);
  }
  const result = playRun(state, strategy, limit);
  return result.finished ? result.seconds : null;
}

function pairs<T>(items: T[]): [T, T][] {
  const out: [T, T][] = [];
  for (let a = 0; a < items.length; a++) for (let b = a + 1; b < items.length; b++) out.push([items[a]!, items[b]!]);
  return out;
}

function playChallenges(sample: number, filter: string | undefined): void {
  quiet = true;
  const usual = (site: SiteId): string =>
    ((SITES[site].region === "dryland" ? DRY_TOUR : TOUR).sitePlans?.[site] ?? BALANCED.plan)
      .slice(0, SITES[site].patchCount)
      .map((entry) => LETTER[entry.habitat])
      .join("");
  const show = (seconds: number | null): string => (seconds === null ? "never" : formatDuration(seconds));
  for (const id of CHALLENGE_IDS) {
    if (filter && !id.toLowerCase().startsWith(filter.toLowerCase())) continue;
    const def = CHALLENGES[id];
    const site = SITES[def.site];
    const limit = def.par > 0 ? def.par * 3 : 3600;
    const solution = SOLUTIONS[id];
    console.log(`\n=== ${def.name} (${site.name}): ${def.rule}  Par ${def.par > 0 ? formatDuration(def.par) : "none"} ===`);
    const solved = playChallenge(id, solution.plan, solution.picks, limit);
    console.log(`  solution ${solution.plan} + ${solution.picks.join(", ")}: ${show(solved)}`);
    const plain = usual(def.site);
    const own = playChallenge(id, plain, null, limit);
    console.log(`  the usual build ${plain}, its own picks: ${show(own)}`);
    for (const pick of pairs(def.offers)) {
      console.log(`    ${plain} + ${pick.join(", ")}: ${show(playChallenge(id, plain, pick, limit))}`);
    }
    if (sample <= 0) continue;
    // Other layouts, each with every pair: how much of the space gets through, and what gets through fastest.
    const allowed = HABITAT_IDS.filter((habitat) => !site.bannedHabitats.includes(habitat) && !(def.bans ?? []).includes(habitat));
    let seed = 4242;
    const random = (): number => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed / 0x7fffffff;
    };
    const tried: { name: string; seconds: number | null }[] = [];
    const seen = new Set<string>([solution.plan]);
    for (let guard = 0; guard < sample * 20 && seen.size <= sample; guard++) {
      const letters = Array.from({ length: site.patchCount }, () => LETTER[allowed[Math.floor(random() * allowed.length)]!]).join("");
      if (seen.has(letters)) continue;
      seen.add(letters);
    }
    for (const letters of seen) {
      for (const pick of pairs(def.offers)) {
        tried.push({ name: `${letters} + ${pick.join(", ")}`, seconds: playChallenge(id, letters, pick, limit) });
      }
    }
    const done = tried.filter((entry) => entry.seconds !== null).sort((a, b) => (a.seconds ?? 0) - (b.seconds ?? 0));
    const inside = def.par > 0 ? done.filter((entry) => (entry.seconds ?? 0) <= def.par).length : done.length;
    console.log(`  ${tried.length} builds tried: ${done.length} finish, ${inside} ${def.par > 0 ? "inside par" : "at all"}`);
    for (const entry of done.slice(0, 5)) console.log(`    ${entry.name}: ${show(entry.seconds)}`);
    const slow = done[done.length - 1];
    if (slow) console.log(`    slowest to finish: ${slow.name}: ${show(slow.seconds)}`);
  }
  quiet = false;
}

// -------------------------------------------------------------- Seed Vault

/** Plays each kind of site with the tour's draft, then again with each cultivar added from the Vault. */
function playVault(region: RegionId): void {
  quiet = true;
  const tour = region === "dryland" ? dryStart() : createGame(99, 0);
  quiet = true;
  const carry = tourFor(tour);
  const sites: SiteId[] = REGIONS[region].sites;
  for (const [index, siteId] of sites.entries()) {
    const snapshot = serialize(tour);
    const picks = draftPicks(tour, carry);
    const play = (extra: CultivarId | null): number => {
      const state = deserialize(snapshot, 0);
      if (state.run.draft) chooseCultivars(state, picks);
      if (extra && !state.run.cultivars.includes(extra)) state.run.cultivars.push(extra);
      const result = playRun(state, carry);
      const seeds = state.run.totalBiomass.div(BALANCE.seedDivisor).pow(BALANCE.seedExponent).toNumber();
      return result.finished ? seeds / (result.seconds / 60) : 0;
    };
    const base = play(null);
    const pool = cultivarPool(tour.meta, resolve(tour.meta, null), siteId).filter((id) => !picks.includes(id));
    const rows = pool.map((id) => ({ id, rate: play(id) })).sort((a, b) => b.rate - a.rate);
    console.log("");
    console.log(`=== ${SITES[siteId].name}: ${base.toFixed(2)} Seeds/min with the draft alone (${picks.join(", ") || "no draft"}) ===`);
    for (const row of rows) {
      const ratio = base > 0 ? row.rate / base : 0;
      console.log(`  ${ratio >= 1.15 ? "+" : ratio <= 0.85 ? "-" : " "} ${CULTIVARS[row.id].name.padEnd(18)} ${row.rate > 0 ? `×${ratio.toFixed(2)}` : "does not finish"}`);
    }
    if (tour.run.draft) chooseCultivars(tour, picks);
    const played = playRun(tour, carry);
    const next = sites[index + 1];
    if (!played.finished || !next || handover(tour, next) === null) break;
    spendSeeds(tour);
  }
  quiet = false;
}

const only = process.argv[2];
const SAME_DRAFT: CultivarId[] = ["mycorrhizalMat", "cushionMoss"];
const all: [Strategy, SiteId[], CultivarId[]?][] = [
  [BALANCED, ["parkingLot", "canal", "parkingLot"]],
  [FOREST, ["parkingLot"]],
  [MEADOW, ["parkingLot"]],
  [IDLE_PLAYER, ["parkingLot"]],
  // Compare with Balanced, run for run: does managing water ahead of time pay, and where?
  [WETLAND_FIRST, ["parkingLot", "canal"], SAME_DRAFT],
  // Rain should carry this on the Parking Lot. On the Canal it should be a mistake.
  [DRY_START, ["parkingLot", "canal"], SAME_DRAFT],
  // The whole Urban region: each site as it unlocks, then the Rail Yard, then two more for the Food Web.
  [TOUR, ["parkingLot", "canal", "rooftop", "brownfield", "railYard", "parkingLot", "canal", "rooftop"]],
];
if (only?.toLowerCase() === "vault") {
  playVault(process.argv[3] === "dryland" ? "dryland" : "urban");
} else if (only?.toLowerCase() === "challenges") {
  playChallenges(Number(process.argv[3] ?? 0), process.argv[4]);
} else if (only?.toLowerCase() === "openings") {
  compareOpenings();
} else if (only?.toLowerCase() === "watershed") {
  playWatersheds(Number(process.argv[3] ?? 50), Number(process.argv[4] ?? 1), process.argv[5] === "dryland" ? "dryland" : "urban");
} else if (only?.toLowerCase() === "hold") {
  playHold(Number(process.argv[3] ?? 60));
} else if (only?.toLowerCase() === "dry") {
  playDryTour();
} else if (only?.toLowerCase() === "search") {
  searchLayouts(Number(process.argv[3] ?? 60), process.argv[4] === "dryland" ? "dryland" : "urban");
} else {
  for (const [strategy, sites, draft] of all) {
    if (!only || strategy.name.toLowerCase().startsWith(only.toLowerCase())) playCampaign(strategy, sites, draft);
  }
}
