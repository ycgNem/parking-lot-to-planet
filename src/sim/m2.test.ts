import { describe, expect, it } from "vitest";
import { D } from "../core/num";
import { BALANCE } from "../data/balance";
import { ACHIEVEMENTS, ANIMALS, CHAINS, FUNCTIONS, REGIONS, SEED_UPGRADES, SITES } from "../data/content";
import {
  ACHIEVEMENT_IDS,
  ANIMAL_IDS,
  CHAIN_IDS,
  REGION_IDS,
  ROLE_IDS,
  SEED_UPGRADE_IDS,
  SITE_IDS,
  type Requirement,
  type SeedUpgradeId,
  type SiteId,
} from "../data/types";
import { achievementProgress } from "./achievements";
import {
  assignHabitat,
  buyOrganism,
  buySeedUpgrade,
  canAssign,
  claimArrival,
  handover,
  rerollDraft,
  seedUpgradeBlocker,
  soilCost,
  sweep,
  upgradeSoil,
} from "./actions";
import { animalCapacity, chainLit, roleLit, rolePopulation } from "./foodweb";
import { resolve } from "./modifiers";
import { computeRates } from "./rates";
import { createGame, createRun, cultivarPool, type GameState } from "./state";
import { advance, requirementProgress, step } from "./step";

/** A run on any site with every patch open, no draft waiting and plenty of Biomass. */
function onSite(siteId: SiteId, upgrades: SeedUpgradeId[] = []): GameState {
  const state = createGame(7, 0);
  state.meta.handovers = 5;
  for (const id of upgrades) state.meta.seedBank[id] = true;
  state.run = createRun(siteId, state.meta, state.rng);
  state.run.draft = null;
  for (const patch of state.run.patches) {
    patch.open = true;
    patch.rubble = 0;
  }
  state.run.biomass = D(1e15);
  return state;
}

function grown(state: GameState, index: number, habitat: "meadow" | "woodland" | "wetland" | "compost", soil = 0): void {
  assignHabitat(state, index, habitat);
  const patch = state.run.patches[index]!;
  patch.soil = soil;
  patch.maturity = 1;
}

describe("urban sites", () => {
  it("unlock one after another", () => {
    for (const region of REGION_IDS) {
      expect(REGIONS[region].sites.map((id) => SITES[id].unlockHandovers)).toEqual([0, 1, 2, 3, 4]);
    }
    expect(REGION_IDS.flatMap((region) => REGIONS[region].sites)).toEqual([...SITE_IDS]);
  });

  it("the rooftop is small, bans woodland and favours meadow", () => {
    const state = onSite("rooftop");
    expect(state.run.patches).toHaveLength(4);
    expect(canAssign(state.run, 0, "woodland")).toBe("banned");
    expect(computeRates(state).mods.mult("biomass.meadow")).toBe(3);
  });

  it("the rooftop reaches Canopy with shrubs on rich meadow soil", () => {
    const state = onSite("rooftop");
    grown(state, 0, "meadow", 8);
    state.run.organisms.shrubs = 49;
    step(state, 0.1);
    expect(state.run.functions.canopy).toBe(false);
    state.run.organisms.shrubs = 50;
    step(state, 0.1);
    expect(state.run.functions.canopy).toBe(true);
    expect(computeRates(state).mods.mult("biomass.shrubs")).toBe(5);
  });

  it("Canopy takes one whole route, not half of each", () => {
    // Trees with deep meadow soil is neither route: the woodland still has to grow.
    const state = onSite("parkingLot");
    grown(state, 0, "meadow", 8);
    assignHabitat(state, 1, "woodland");
    state.run.organisms.trees = 10;
    step(state, 0.1);
    expect(state.run.functions.canopy).toBe(false);
    const progress = requirementProgress(state.run, resolve(state.meta, state.run), FUNCTIONS.canopy.requirements[0]!);
    expect(progress.options).toHaveLength(3);
    expect(progress.met).toBe(false);
    // Nor do shrubs stand in for trees where a woodland could grow.
    state.run.organisms.shrubs = 50;
    step(state, 0.1);
    expect(state.run.functions.canopy).toBe(false);
    state.run.patches[1]!.maturity = 1;
    step(state, 0.1);
    expect(state.run.functions.canopy).toBe(true);
  });

  it("a rooftop meadow takes 20 minutes to settle, and only while shrubs anchor it", () => {
    const state = onSite("rooftop");
    assignHabitat(state, 0, "meadow");
    advance(state, 600);
    expect(state.run.patches[0]!.maturity).toBe(0);
    expect(computeRates(state).bottleneck.kind).not.toBe("none");
    state.run.organisms.shrubs = 25;
    advance(state, 600);
    expect(state.run.patches[0]!.maturity).toBeCloseTo(0.5, 2);
    // A second meadow shares the same shrubs, so both settle at half speed.
    assignHabitat(state, 1, "meadow");
    advance(state, 600);
    expect(state.run.patches[0]!.maturity).toBeCloseTo(0.75, 2);
    expect(state.run.patches[1]!.maturity).toBeCloseTo(0.25, 2);
  });

  it("the rail yard's ballast clears fast", () => {
    const state = createGame(1, 0);
    state.meta.handovers = 4;
    state.run = createRun("railYard", state.meta, state.rng);
    expect(state.run.patches.map((patch) => patch.rubbleMax)).toEqual(SITES.railYard.rubble);
    expect(createRun("parkingLot", state.meta, state.rng).patches.map((patch) => patch.rubbleMax)).toEqual(BALANCE.rubble);
  });

  it("the rail yard is long and its soil is dear", () => {
    const state = onSite("railYard");
    expect(state.run.patches).toHaveLength(8);
    assignHabitat(state, 0, "meadow");
    expect(soilCost(state, 0).toNumber()).toBe(BALANCE.soilBaseCost * 25);
  });

  it("every site can reach every Function", () => {
    // Each requirement must be something the site allows: no Function may need a banned habitat.
    for (const siteId of SITE_IDS) {
      const banned = SITES[siteId].bannedHabitats;
      const reachable = (req: Requirement): boolean => {
        if (req.kind === "patch") return !banned.includes(req.habitat);
        if (req.kind === "siteBans") return banned.includes(req.habitat);
        if (req.kind === "anyOf") return req.options.some(reachable);
        if (req.kind === "allOf") return req.parts.every(reachable);
        return true;
      };
      for (const def of Object.values(FUNCTIONS)) {
        expect(def.requirements.every(reachable), `${def.name} on ${siteId}`).toBe(true);
      }
    }
  });
});

describe("the brownfield", () => {
  it("starts with more poison in each patch", () => {
    const state = onSite("brownfield");
    const toxins = state.run.patches.map((patch) => patch.toxin);
    expect(toxins[0]).toBe(SITES.brownfield.toxin);
    expect(toxins[1]).toBe(SITES.brownfield.toxin * BALANCE.toxinGrowth);
    expect(onSite("parkingLot").run.patches.every((patch) => patch.toxin === 0)).toBe(true);
  });

  it("refuses soil until the patch is clean, and says so", () => {
    const state = onSite("brownfield");
    state.run.patches.forEach((_, index) => assignHabitat(state, index, "meadow"));
    state.run.organisms.grass = 10;
    state.run.nutrients = D(1e6);
    expect(upgradeSoil(state, 0)).toBe(false);
    expect(computeRates(state).bottleneck.kind).toBe("contaminated");

    state.run.organisms.lichen = 10;
    const rate = computeRates(state).cleanupPerSec;
    expect(rate).toBeCloseTo(3, 6);
    const events = step(state, SITES.brownfield.toxin / rate + 1);
    expect(events.patchesCleaned).toEqual([0]);
    expect(state.run.patches[0]!.toxin).toBe(0);
    // What was left over went into the next patch.
    expect(state.run.patches[1]!.toxin).toBeLessThan(state.run.patches[1]!.toxinMax);
    expect(upgradeSoil(state, 0)).toBe(true);
  });

  it("cleans faster with a compost bed", () => {
    const state = onSite("brownfield");
    state.run.organisms.fungi = 10;
    const bare = computeRates(state).cleanupPerSec;
    grown(state, 1, "compost");
    expect(computeRates(state).cleanupPerSec).toBeCloseTo(bare * (1 + BALANCE.compostFactor), 6);
  });

  it("cannot strand a run: lichen needs no patch and cleans on its own", () => {
    const state = createGame(3, 0);
    state.meta.handovers = 3;
    state.run = createRun("brownfield", state.meta, state.rng);
    state.run.draft = null;
    sweep(state, BALANCE.rubble[0]);
    state.run.biomass = D(1e6);
    expect(buyOrganism(state, "lichen", 20)).toBe(20);
    advance(state, SITES.brownfield.toxin / (20 * 0.3) + 60);
    expect(state.run.patches[0]!.toxin).toBe(0);
  });
});

describe("new plants", () => {
  it("stay locked until enough sites are handed over", () => {
    const state = createGame(1, 0);
    state.run.biomass = D(1e9);
    expect(buyOrganism(state, "lichen", 1)).toBe(0);
    state.meta.handovers = 1;
    expect(buyOrganism(state, "lichen", 1)).toBe(1);
  });

  it("fill a Function's role alongside the original plant", () => {
    const state = onSite("parkingLot");
    const blooms = FUNCTIONS.pollination.requirements[0]!;
    const mods = resolve(state.meta, state.run);
    state.run.organisms.wildflower = 10;
    state.run.organisms.shrubs = 29;
    expect(requirementProgress(state.run, mods, blooms).met).toBe(false);
    state.run.organisms.shrubs = 30;
    expect(requirementProgress(state.run, mods, blooms).met).toBe(true);

    const cover = FUNCTIONS.retention.requirements[0]!;
    state.run.organisms.moss = 20;
    state.run.organisms.lichen = 20;
    expect(requirementProgress(state.run, mods, cover).met).toBe(true);
  });

  it("sedges catch water in proportion to their meadow", () => {
    const state = onSite("parkingLot");
    grown(state, 0, "meadow", 2);
    state.run.organisms.sedges = 10;
    expect(computeRates(state).waterCapture).toBeCloseTo(10 * 0.1 * 4, 6);
    state.run.cultivars = ["tussockSedges"];
    grown(state, 1, "wetland");
    state.run.organisms.reeds = 10;
    expect(computeRates(state).waterCapture).toBeCloseTo(10 * 0.1 * 4 * 10, 6);
  });

  it("offers a cultivar only once its plant and its system exist", () => {
    const state = createGame(1, 0);
    state.meta.handovers = 1;
    const early = cultivarPool(state.meta, resolve(state.meta, null), "parkingLot");
    expect(early).toContain("reindeerLichen");
    expect(early).not.toContain("thicketShrubs");
    expect(early).not.toContain("treeFerns");
    expect(early).not.toContain("nectarTrail");
    state.meta.handovers = 4;
    state.meta.seedBank.wildlife = true;
    const late = cultivarPool(state.meta, resolve(state.meta, null), "parkingLot");
    expect(late).toEqual(expect.arrayContaining(["thicketShrubs", "treeFerns", "nectarTrail"]));
  });
});

describe("food web", () => {
  const cap = (food: number): number => BALANCE.animalCapPerLog * Math.log10(1 + food);

  it("is well formed", () => {
    for (const id of ROLE_IDS) {
      // Every role has at least two species, so no single habitat owns it.
      expect(ANIMAL_IDS.filter((animal) => ANIMALS[animal].role === id).length, id).toBeGreaterThanOrEqual(2);
    }
    for (const id of CHAIN_IDS) expect(new Set(CHAINS[id].roles).size).toBe(3);
  });

  it("stays empty without the Wildlife upgrade", () => {
    const state = onSite("parkingLot");
    grown(state, 0, "meadow");
    state.run.organisms.wildflower = 40;
    advance(state, 120);
    expect(rolePopulation(state.run, "pollinator")).toBe(0);
  });

  it("brings a species in when the site suits it, and grows it toward what the site feeds", () => {
    const state = onSite("parkingLot", ["wildlife"]);
    grown(state, 0, "meadow");
    state.run.organisms.wildflower = 24;
    expect(step(state, 0.1).animalsArrived).toEqual([]);
    state.run.organisms.wildflower = 25;
    expect(step(state, 0.1).animalsArrived).toEqual(["bees"]);
    expect(state.run.animals.bees).toBeGreaterThanOrEqual(BALANCE.animalArrive);

    const capacity = animalCapacity(state.run, "bees", 1);
    expect(capacity).toBeCloseTo(cap(25), 6);
    advance(state, 900);
    expect(state.run.animals.bees).toBeGreaterThan(capacity * 0.99);
    expect(state.run.animals.bees).toBeLessThanOrEqual(capacity);
  });

  it("never loses animals, even when their food goes", () => {
    const state = onSite("parkingLot", ["wildlife"]);
    state.run.organisms.wildflower = 100;
    advance(state, 900);
    const before = state.run.animals.bees;
    expect(before).toBeGreaterThan(BALANCE.animalArrive);
    state.run.organisms.wildflower = 0;
    advance(state, 900);
    expect(state.run.animals.bees).toBe(before);
  });

  it("fills a role sooner with two species than with more of one", () => {
    // Food counts by its logarithm, so the same plants feed more animals when split between species.
    const one = cap(40);
    const two = cap(20) * 2;
    expect(one).toBeLessThan(BALANCE.roleThreshold);
    expect(two).toBeGreaterThan(BALANCE.roleThreshold);
  });

  it("a filled role pays out, and three in a row make a chain", () => {
    const state = onSite("parkingLot", ["wildlife"]);
    state.run.animals.bees = BALANCE.roleThreshold - 1;
    expect(roleLit(state.run, "pollinator")).toBe(false);
    state.run.animals.moths = 1;
    expect(roleLit(state.run, "pollinator")).toBe(true);
    expect(computeRates(state).mods.mult("biomass.wildflower")).toBe(3);

    state.run.animals.swallows = BALANCE.roleThreshold;
    expect(chainLit(state.run, "bloom")).toBe(false);
    state.run.animals.fox = BALANCE.roleThreshold;
    expect(chainLit(state.run, "bloom")).toBe(true);
    expect(computeRates(state).mods.mult("biomass.meadow")).toBe(10);
    // Insectivores ×2 and apex ×3 on everything.
    expect(computeRates(state).mods.mult("biomass")).toBe(6);
  });

  it("a predator arrives only once its prey role is filled and its habitat is ready", () => {
    const state = onSite("parkingLot", ["wildlife"]);
    grown(state, 0, "meadow", 6);
    state.run.organisms.grass = 60;
    step(state, 0.1);
    expect(state.run.animals.rabbits).toBeGreaterThan(0);
    advance(state, 600);
    expect(roleLit(state.run, "grazer")).toBe(false);
    expect(state.run.animals.fox).toBe(0);
    // A second grazer fills the role.
    grown(state, 1, "wetland", 3);
    state.run.organisms.reeds = 60;
    advance(state, 900);
    expect(state.run.animals.geese).toBeGreaterThan(0);
    expect(roleLit(state.run, "grazer")).toBe(true);
    expect(state.run.animals.fox).toBeGreaterThan(0);
  });

  it("Nectar Trail feeds ten times the pollinators and keeps grazers away", () => {
    const state = onSite("parkingLot", ["wildlife"]);
    grown(state, 0, "meadow", 3);
    state.run.cultivars = ["nectarTrail"];
    state.run.organisms.wildflower = 25;
    state.run.organisms.grass = 200;
    advance(state, 60);
    expect(state.run.animals.bees).toBeGreaterThan(0);
    expect(state.run.animals.rabbits).toBe(0);
    const mods = resolve(state.meta, state.run);
    expect(animalCapacity(state.run, "bees", mods.mult("animal.pollinator"))).toBeCloseTo(10 * cap(25), 6);
  });

  it("a Migration fills every species present; a Nesting Pair brings a new one", () => {
    const state = onSite("parkingLot", ["wildlife"]);
    state.run.organisms.wildflower = 25;
    step(state, 0.1);
    state.run.arrival = { id: "migration", spawned: 0, expires: 20, lane: 0.5 };
    expect(claimArrival(state, null)?.species).toBe(1);
    expect(state.run.animals.bees).toBeCloseTo(animalCapacity(state.run, "bees", 1), 6);

    state.run.arrival = { id: "nesting", spawned: 0, expires: 20, lane: 0.5 };
    const nested = claimArrival(state, null)?.animal;
    expect(nested).toBeTruthy();
    expect(nested).not.toBe("bees");
    expect(state.run.settled).toEqual([nested]);
    expect(state.run.animals[nested!]).toBe(BALANCE.animalArrive);
    expect(animalCapacity(state.run, nested!, 1)).toBeGreaterThanOrEqual(BALANCE.nestCapacity);
  });
});

describe("seed bank tree", () => {
  it("has every upgrade in a branch, with prerequisites that exist and cost less", () => {
    expect(SEED_UPGRADE_IDS).toHaveLength(22);
    for (const id of SEED_UPGRADE_IDS) {
      const def = SEED_UPGRADES[id];
      if (!def.requires) continue;
      expect(SEED_UPGRADES[def.requires].branch, id).toBe(def.branch);
      expect(SEED_UPGRADES[def.requires].cost, id).toBeLessThan(def.cost);
    }
  });

  it("needs the earlier upgrade first", () => {
    const state = createGame(1, 0);
    state.meta.seeds = D(1000);
    expect(seedUpgradeBlocker(state, "openGround")).toMatch(/Head Start/i);
    expect(buySeedUpgrade(state, "openGround")).toBe(false);
    expect(buySeedUpgrade(state, "headStart")).toBe(true);
    expect(buySeedUpgrade(state, "openGround")).toBe(true);
    expect(state.run.patches.filter((patch) => patch.open)).toHaveLength(3);
  });

  it("Seed Trays arrive with flowers and moss, now and on the next site", () => {
    const state = createGame(1, 0);
    state.meta.seeds = D(1000);
    buySeedUpgrade(state, "starterStand");
    buySeedUpgrade(state, "seedTrays");
    expect(state.run.organisms).toMatchObject({ grass: 10, wildflower: 10, moss: 5 });
    state.run.functions.selfSustaining = true;
    handover(state, "canal");
    expect(state.run.organisms).toMatchObject({ grass: 10, wildflower: 10, moss: 5 });
  });

  it("Topsoil starts habitats at soil 1 and Perennials keep soil through a change", () => {
    const state = onSite("parkingLot", ["topsoil"]);
    assignHabitat(state, 0, "meadow");
    expect(state.run.patches[0]!.soil).toBe(1);
    state.run.patches[0]!.soil = 4;
    assignHabitat(state, 0, "wetland");
    expect(state.run.patches[0]!.soil).toBe(1);

    const keeper = onSite("parkingLot", ["topsoil", "perennials"]);
    assignHabitat(keeper, 0, "meadow");
    keeper.run.patches[0]!.soil = 4;
    keeper.run.patches[0]!.maturity = 1;
    assignHabitat(keeper, 0, "wetland");
    expect(keeper.run.patches[0]!.soil).toBe(4);
    expect(keeper.run.patches[0]!.maturity).toBe(0);
  });

  it("Dew Collectors raise the floor thirsty plants fall to", () => {
    const dry = (upgrades: SeedUpgradeId[]): number => {
      const state = onSite("canal", upgrades);
      grown(state, 0, "meadow");
      state.run.organisms.wildflower = 500;
      state.run.water = 0;
      return computeRates(state).waterEfficiency;
    };
    expect(dry([])).toBeCloseTo(BALANCE.dormantFloor, 6);
    expect(dry(["dewCollectors"])).toBeCloseTo(BALANCE.dormantFloor + 0.3, 6);
  });

  it("Wider Offer shows seven cultivars and Second Look redraws them once", () => {
    const state = createGame(5, 0);
    state.meta.handovers = 4;
    state.meta.seedBank.widerOffer = true;
    state.meta.seedBank.secondLook = true;
    state.run = createRun("parkingLot", state.meta, state.rng);
    const first = [...state.run.draft!.offers];
    expect(first).toHaveLength(7);
    expect(rerollDraft(state)).toBe(true);
    expect(state.run.draft!.offers).toHaveLength(7);
    expect(state.run.draft!.offers.every((id) => !first.includes(id))).toBe(true);
    expect(rerollDraft(state)).toBe(false);
  });

  it("the Gardener plants more of what already grows, but nothing thirsty in a drought", () => {
    const state = onSite("parkingLot", ["gardener"]);
    grown(state, 0, "meadow");
    state.run.organisms.wildflower = 5;
    state.run.organisms.moss = 1;
    step(state, 0.1);
    expect(state.run.organisms.wildflower).toBeGreaterThan(5);
    expect(state.run.organisms.moss).toBeGreaterThan(1);
    expect(state.run.organisms.trees).toBe(0);
    // It spends a share of what is in hand, never all of it.
    expect(state.run.biomass.gt(D(1e15).mul(0.5))).toBe(true);

    state.run.water = 0;
    step(state, 0.1);
    expect(computeRates(state).waterEfficiency).toBeLessThan(1);
    const flowers = state.run.organisms.wildflower;
    const moss = state.run.organisms.moss;
    step(state, 0.1);
    expect(state.run.organisms.wildflower).toBe(flowers);
    expect(state.run.organisms.moss).toBeGreaterThan(moss);
  });

  it("Catchers claim an Arrival as it leaves", () => {
    const state = onSite("parkingLot", ["catchers"]);
    grown(state, 0, "meadow");
    state.run.organisms.grass = 50;
    state.run.arrival = { id: "seedDrift", spawned: 0, expires: 0.05, lane: 0.5 };
    const events = step(state, 0.1, { active: true });
    expect(events.arrivalCaught?.id).toBe("seedDrift");
    expect(state.meta.arrivalsClaimed).toBe(1);
    expect(state.run.arrival).toBeNull();

    const without = onSite("parkingLot");
    without.run.arrival = { id: "seedDrift", spawned: 0, expires: 0.05, lane: 0.5 };
    expect(step(without, 0.1, { active: true }).arrivalCaught).toBeNull();
    expect(without.meta.arrivalsClaimed).toBe(0);
  });

  it("Standing Orders keep the tended patch tended while away", () => {
    const rate = (upgrades: SeedUpgradeId[]): number => {
      const state = onSite("parkingLot", upgrades);
      grown(state, 0, "meadow");
      state.run.organisms.grass = 10;
      state.run.tended = 0;
      return computeRates(state).biomassPerSec.toNumber();
    };
    expect(rate(["tendedAway"])).toBeCloseTo(rate([]) * BALANCE.tendMult, 6);
  });

  it("Old Growth matures woodland with no trees in it", () => {
    const state = onSite("parkingLot", ["oldGrowth"]);
    assignHabitat(state, 0, "woodland");
    advance(state, 600);
    expect(state.run.patches[0]!.maturity).toBeGreaterThan(0.3);
  });
});

describe("achievements", () => {
  it("has 60, each with a test that starts unmet", () => {
    expect(ACHIEVEMENT_IDS).toHaveLength(60);
    const state = createGame(1, 0);
    for (const id of ACHIEVEMENT_IDS) {
      expect(achievementProgress(state, ACHIEVEMENTS[id].test).met, id).toBe(false);
    }
  });

  it("are earned once and kept through a Handover", () => {
    const state = createGame(7, 0);
    sweep(state, BALANCE.rubble[0]);
    assignHabitat(state, 0, "meadow");
    state.run.biomass = D(100);
    buyOrganism(state, "grass", 1);
    expect(step(state, 0.1).achievementsEarned).toEqual(["firstGreen"]);
    expect(step(state, 0.1).achievementsEarned).toEqual([]);
    state.run.functions.selfSustaining = true;
    handover(state, "parkingLot");
    expect(state.meta.achievements.firstGreen).toBe(true);
    expect(step(state, 0.1).achievementsEarned).toContain("handedOver");
  });

  it("multiply all Biomass for every ten earned", () => {
    const state = createGame(1, 0);
    const mult = (): number => resolve(state.meta, state.run).mult("biomass");
    const step1 = BALANCE.achievementStep;
    for (const id of ACHIEVEMENT_IDS.slice(0, step1 - 1)) state.meta.achievements[id] = true;
    expect(mult()).toBe(1);
    state.meta.achievements[ACHIEVEMENT_IDS[step1 - 1]!] = true;
    expect(mult()).toBe(BALANCE.achievementMult);
    for (const id of ACHIEVEMENT_IDS.slice(0, step1 * 2)) state.meta.achievements[id] = true;
    expect(mult()).toBeCloseTo(BALANCE.achievementMult ** 2, 9);
  });

  it("the speed medals read the Ledger", () => {
    const state = createGame(1, 0);
    state.meta.ledger.push({ siteId: "canal", biomass: D(1), seeds: D(1), seconds: 1100, count: 1 });
    expect(achievementProgress(state, ACHIEVEMENTS.fastHands.test).met).toBe(true);
    expect(achievementProgress(state, ACHIEVEMENTS.blitz.test).met).toBe(false);
  });
});
