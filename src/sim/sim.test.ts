import { describe, expect, it } from "vitest";
import { D } from "../core/num";
import { BALANCE } from "../data/balance";
import {
  assignHabitat,
  buyOrganism,
  buySeedUpgrade,
  canAssign,
  chooseCultivars,
  claimArrival,
  handover,
  maxAffordable,
  organismCost,
  seedsForHandover,
  soilCost,
  sweep,
  upgradeSoil,
} from "./actions";
import { HABITATS } from "../data/content";
import { CULTIVAR_IDS } from "../data/types";
import { computeRates } from "./rates";
import { createGame, type GameState } from "./state";
import { advance, step } from "./step";

/** A game with patch 0 open and assigned, and plenty of Biomass. */
function started(habitat: "meadow" | "woodland" | "wetland" | "compost" = "meadow"): GameState {
  const state = createGame(7, 0);
  sweep(state, BALANCE.rubble[0]);
  assignHabitat(state, 0, habitat);
  state.run.biomass = D(1e12);
  return state;
}

function openAll(state: GameState): void {
  for (const patch of state.run.patches) {
    patch.open = true;
    patch.rubble = 0;
  }
}

describe("opening", () => {
  it("starts closed and opens the first patch by sweeping", () => {
    const state = createGame(1, 0);
    expect(computeRates(state).bottleneck.kind).toBe("sweep");
    const result = sweep(state, BALANCE.rubble[0]);
    expect(result.opened).toBe(0);
    expect(state.run.biomass.toNumber()).toBe(BALANCE.rubble[0]);
    expect(computeRates(state).bottleneck).toEqual({ kind: "assign", patch: 0 });
  });

  it("will not plant without a habitat for it", () => {
    const state = createGame(1, 0);
    state.run.biomass = D(1000);
    expect(buyOrganism(state, "grass", 1)).toBe(0);
    sweep(state, 100);
    assignHabitat(state, 0, "meadow");
    expect(buyOrganism(state, "grass", 1)).toBe(1);
    expect(buyOrganism(state, "trees", 1)).toBe(0);
  });
});

describe("sweeping", () => {
  it("pays only for rubble actually removed", () => {
    const state = createGame(1, 0);
    // The first patch has 8 rubble: a huge sweep still turns up only 8 units of weeds.
    const result = sweep(state, 1000);
    expect(result.opened).toBe(0);
    expect(result.gained.toNumber()).toBe(BALANCE.rubble[0]);
  });

  it("pays nothing once every patch is open", () => {
    const state = started();
    openAll(state);
    state.run.organisms.grass = 100;
    const before = state.run.biomass;
    const result = sweep(state, 50);
    expect(result.gained.toNumber()).toBe(0);
    expect(result.opened).toBeNull();
    expect(state.run.biomass.eq(before)).toBe(true);
  });

  it("is never switched off entirely: no cultivar can leave a run with no way to open ground", () => {
    for (const id of CULTIVAR_IDS) {
      const state = createGame(1, 0);
      state.run.cultivars = [id];
      let opened: number | null = null;
      for (let i = 0; i < 1000 && opened === null; i++) opened = sweep(state, 1).opened;
      expect(opened, id).toBe(0);
    }
  });
});

describe("costs", () => {
  it("prices a batch as the sum of its units", () => {
    const one = organismCost("grass", 0, 1).toNumber();
    const two = organismCost("grass", 1, 1).toNumber();
    expect(organismCost("grass", 0, 2).toNumber()).toBeCloseTo(one + two, 6);
  });

  it("buys exactly what is affordable", () => {
    const state = started();
    state.run.biomass = organismCost("grass", 0, 7);
    expect(maxAffordable("grass", 0, state.run.biomass)).toBe(7);
    expect(buyOrganism(state, "grass", "max")).toBe(7);
    expect(state.run.biomass.toNumber()).toBeCloseTo(0, 6);
  });

  it("refuses a fixed batch it cannot fully pay for", () => {
    const state = started();
    state.run.biomass = organismCost("grass", 0, 9);
    expect(buyOrganism(state, "grass", 10)).toBe(0);
    expect(state.run.organisms.grass).toBe(0);
  });
});

describe("habitats and soil", () => {
  it("doubles a patch's contribution per soil level", () => {
    const state = started();
    state.run.patches[0]!.maturity = 1;
    buyOrganism(state, "grass", 10);
    const before = computeRates(state).biomassPerSec.toNumber();
    state.run.nutrients = soilCost(state, 0);
    expect(upgradeSoil(state, 0)).toBe(true);
    expect(computeRates(state).biomassPerSec.toNumber()).toBeCloseTo(before * 2, 6);
    expect(upgradeSoil(state, 0)).toBe(false);
  });

  it("resets soil and maturity when a patch is reassigned", () => {
    const state = started();
    const patch = state.run.patches[0]!;
    patch.soil = 3;
    patch.maturity = 1;
    expect(assignHabitat(state, 0, "wetland")).toBe("ok");
    expect(patch.soil).toBe(0);
    expect(patch.maturity).toBe(0);
  });

  it("locks woodland for the run", () => {
    const state = started("woodland");
    expect(canAssign(state.run, 0, "meadow")).toBe("locked");
    expect(assignHabitat(state, 0, "meadow")).toBe("locked");
  });

  it("matures woodland only as fast as it is planted", () => {
    const state = started("woodland");
    advance(state, 600);
    expect(state.run.patches[0]!.maturity).toBe(0);
    state.run.organisms.trees = 5; // half of what one woodland patch needs
    advance(state, 600);
    expect(state.run.patches[0]!.maturity).toBeCloseTo(600 / HABITATS.woodland.matureSeconds / 2, 3);
  });

  it("matures woodland slowly on its own curve", () => {
    const state = started("woodland");
    state.run.organisms.trees = 10;
    advance(state, HABITATS.woodland.matureSeconds / 2);
    const half = computeRates(state).habitatMult.woodland;
    expect(half).toBeCloseTo(BALANCE.woodlandPeak * 0.25, 1);
    advance(state, HABITATS.woodland.matureSeconds / 2);
    expect(computeRates(state).habitatMult.woodland).toBeCloseTo(BALANCE.woodlandPeak, 3);
  });
});

describe("water", () => {
  it("runs plants at full strength while the pool has water", () => {
    const state = started();
    buyOrganism(state, "grass", 100);
    expect(computeRates(state).waterEfficiency).toBe(1);
  });

  it("slows thirsty plants once the pool is empty, never below the dormant floor", () => {
    const state = started();
    state.run.patches[0]!.maturity = 1;
    state.run.organisms.grass = 100; // demand 2/s against rain 1/s
    state.run.water = 0;
    expect(computeRates(state).waterEfficiency).toBeCloseTo(0.5, 6);
    state.run.organisms.grass = 100000;
    expect(computeRates(state).waterEfficiency).toBe(BALANCE.dormantFloor);
  });

  it("handles the pool running dry part-way through a long step", () => {
    const state = started();
    state.run.patches[0]!.maturity = 1;
    state.run.organisms.grass = 100;
    state.run.water = 10; // net -1/s, so dry after 10s
    const perSec = computeRates(state).grossThirsty.toNumber();
    const before = state.run.totalBiomass.toNumber();
    step(state, 20);
    const grown = state.run.totalBiomass.toNumber() - before;
    expect(grown).toBeCloseTo(perSec * 10 + perSec * 0.5 * 10, 4);
    expect(state.run.water).toBe(0);
  });

  it("moss reduces demand and reeds add inflow", () => {
    const state = started("wetland");
    openAll(state);
    assignHabitat(state, 1, "meadow");
    state.run.organisms.grass = 100;
    const base = computeRates(state);
    state.run.organisms.moss = 25;
    expect(computeRates(state).waterDemand).toBeCloseTo(base.waterDemand / 2, 6);
    state.run.organisms.reeds = 10;
    expect(computeRates(state).waterInflow).toBeGreaterThan(base.waterInflow);
  });

  it("makes plants in richer soil drink more, and richer soil soak up more rain", () => {
    const state = started();
    state.run.patches[0]!.maturity = 1;
    state.run.organisms.wildflower = 50;
    const poor = computeRates(state);
    state.run.patches[0]!.soil = 3;
    const rich = computeRates(state);
    expect(rich.waterDemand).toBeCloseTo(poor.waterDemand * BALANCE.soilMultPerLevel ** 3, 6);
    expect(rich.waterRain).toBeCloseTo(poor.waterRain * BALANCE.soilMultPerLevel ** 3, 6);
    expect(rich.waterCap).toBeGreaterThan(poor.waterCap);
  });

  it("does not let Tend or a soak raise thirst", () => {
    const state = started();
    state.run.patches[0]!.maturity = 1;
    state.run.organisms.wildflower = 50;
    const base = computeRates(state, { active: true }).waterDemand;
    state.run.tended = 0;
    state.run.buffs.push({ kind: "soak", expires: 1e9, patch: 0 });
    expect(computeRates(state, { active: true }).waterDemand).toBeCloseTo(base, 6);
  });

  it("keeps the starting pool until there is ground to hold it", () => {
    const state = createGame(1, 0);
    const before = state.run.water;
    expect(before).toBeGreaterThan(0);
    for (let i = 0; i < 50; i++) step(state, 0.1);
    expect(state.run.water).toBe(before);
  });

  it("never rains on the canal", () => {
    const state = started();
    state.run.siteId = "canal";
    expect(computeRates(state).waterInflow).toBe(0);
  });
});

describe("decomposition", () => {
  it("turns litter into nutrients up to fungi capacity", () => {
    const state = started();
    state.run.patches[0]!.maturity = 1;
    state.run.organisms.grass = 100; // 20 biomass/s, 2 litter/s
    state.run.water = 1e9;
    expect(computeRates(state).bottleneck.kind).toBe("noDecomposers");
    expect(computeRates(state).nutrientsPerSec.toNumber()).toBe(0);
    state.run.organisms.fungi = 2; // capacity 1
    const limited = computeRates(state);
    expect(limited.nutrientsPerSec.toNumber()).toBeCloseTo(1 * BALANCE.nutrientPerLitter, 6);
    state.run.organisms.fungi = 10; // capacity 5, litter 2
    expect(computeRates(state).nutrientsPerSec.toNumber()).toBeCloseTo(2 * BALANCE.nutrientPerLitter, 6);
  });
});

describe("functions", () => {
  it("latches Pollination and keeps it", () => {
    const state = started();
    state.run.organisms.wildflower = 25;
    step(state, 0.1);
    expect(state.run.functions.pollination).toBe(false);
    state.run.patches[0]!.soil = 2;
    const events = step(state, 0.1);
    expect(events.functionsEarned).toContain("pollination");
    state.run.organisms.wildflower = 0;
    step(state, 0.1);
    expect(state.run.functions.pollination).toBe(true);
    expect(computeRates(state).mods.mult("biomass.meadow")).toBe(3);
  });
});

describe("arrivals", () => {
  it("seed drift pays out minutes of growth", () => {
    const state = started();
    state.run.patches[0]!.maturity = 1;
    state.run.organisms.grass = 10;
    state.run.arrival = { id: "seedDrift", spawned: 0, expires: 15, lane: 0.5 };
    const rate = computeRates(state).biomassPerSec.toNumber();
    const result = claimArrival(state, null);
    expect(result?.biomass.toNumber()).toBeCloseTo(Math.max(BALANCE.seedDriftMinimum, rate * BALANCE.seedDriftSeconds), 6);
    expect(state.run.arrival).toBeNull();
  });

  it("wildflowers bring the next one sooner, claimed or not", () => {
    const wait = (flowers: number): number => {
      const state = started();
      state.run.organisms.wildflower = flowers;
      state.run.arrival = { id: "pollinatorSwarm", spawned: 0, expires: 15, lane: 0.5 };
      claimArrival(state, null);
      return state.run.nextArrival - state.run.time;
    };
    const slowest = BALANCE.arrivalInterval * (BALANCE.arrivalJitterMin + BALANCE.arrivalJitterSpread);
    expect(wait(0)).toBeGreaterThanOrEqual(BALANCE.arrivalInterval * BALANCE.arrivalJitterMin);
    expect(wait(1000)).toBeLessThanOrEqual(slowest / (1 + BALANCE.arrivalFlowerCap) + 1e-9);
  });

  it("a rainstorm fills the pool and soaks the patch under it", () => {
    const state = started();
    state.run.patches[0]!.maturity = 1;
    state.run.organisms.grass = 100;
    state.run.water = 0;
    const dry = computeRates(state).biomassPerSec.toNumber();
    state.run.arrival = { id: "rainstorm", spawned: 0, expires: 20, lane: 0.5 };
    expect(claimArrival(state, 0)?.soaked).toBe(0);
    expect(computeRates(state).biomassPerSec.toNumber()).toBeCloseTo(dry * 2 * BALANCE.soakMult, 4);
    advance(state, BALANCE.soakSeconds + 1);
    expect(state.run.buffs).toHaveLength(0);
  });
});

describe("handover", () => {
  function finished(): GameState {
    const state = started();
    state.run.functions.selfSustaining = true;
    state.run.totalBiomass = D(BALANCE.seedDivisor).mul(10 ** (1 / BALANCE.seedExponent)); // -> 10 seeds
    return state;
  }

  it("is refused until the site is self-sustaining", () => {
    const state = started();
    expect(handover(state, "canal")).toBeNull();
  });

  it("pays seeds, records the ledger and starts a fresh run with a draft", () => {
    const state = finished();
    expect(seedsForHandover(state).toNumber()).toBe(10);
    expect(handover(state, "canal")?.toNumber()).toBe(10);
    expect(state.meta.seedsTotal.toNumber()).toBe(10);
    expect(state.meta.ledger).toHaveLength(1);
    expect(state.run.siteId).toBe("canal");
    expect(state.run.biomass.toNumber()).toBe(0);
    expect(state.run.draft?.offers).toHaveLength(BALANCE.draftOffers);
    const mods = computeRates(state).mods;
    expect(mods.mult("biomass")).toBeCloseTo((1 + 10 * BALANCE.seedBonus) * BALANCE.ledgerMult, 6);
  });

  it("drafts exactly the allowed number of offered cultivars", () => {
    const state = finished();
    handover(state, "canal");
    const offers = state.run.draft!.offers;
    expect(chooseCultivars(state, [offers[0]!])).toBe(false);
    expect(chooseCultivars(state, [offers[0]!, offers[0]!])).toBe(false);
    expect(chooseCultivars(state, [offers[0]!, offers[1]!])).toBe(true);
    expect(state.run.cultivars).toHaveLength(2);
    expect(state.run.draft).toBeNull();
  });

  it("applies Seed Bank upgrades to the next run", () => {
    const state = finished();
    handover(state, "parkingLot");
    expect(buySeedUpgrade(state, "headStart")).toBe(true);
    expect(buySeedUpgrade(state, "headStart")).toBe(false);
    expect(buySeedUpgrade(state, "starterStand")).toBe(true);
    // Bought mid-run, they are granted to the run in progress as well.
    expect(state.run.patches.filter((patch) => patch.open)).toHaveLength(2);
    expect(state.run.organisms.grass).toBe(10);
    state.run.functions.selfSustaining = true;
    handover(state, "parkingLot");
    expect(state.run.patches.filter((patch) => patch.open)).toHaveLength(2);
    expect(state.run.organisms.grass).toBe(10);
  });

  it("counts each site type once in the ledger bonus", () => {
    const state = finished();
    handover(state, "parkingLot");
    state.run.functions.selfSustaining = true;
    handover(state, "parkingLot");
    const ledgerLines = computeRates(state).mods.lines.filter((line) => line.source.startsWith("Ledger"));
    expect(ledgerLines.filter((line) => "stat" in line.effect && line.effect.stat === "biomass")).toHaveLength(1);
  });
});

describe("offline equivalence", () => {
  it("a coarse hour matches a fine-grained hour within 5%", () => {
    const build = (): GameState => {
      const state = started();
      openAll(state);
      assignHabitat(state, 1, "woodland");
      assignHabitat(state, 2, "wetland");
      assignHabitat(state, 3, "compost");
      Object.assign(state.run.organisms, { grass: 80, moss: 5, wildflower: 20, fungi: 10, reeds: 4, worms: 3, trees: 6 });
      state.run.water = 50;
      state.run.biomass = D(0);
      state.run.totalBiomass = D(0);
      return state;
    };
    const fine = build();
    for (let i = 0; i < 36000; i++) step(fine, 0.1);
    const coarse = build();
    advance(coarse, 3600, undefined, 200);
    const ratio = coarse.run.totalBiomass.div(fine.run.totalBiomass).toNumber();
    expect(ratio).toBeGreaterThan(0.95);
    expect(ratio).toBeLessThan(1.05);
    const nutrientRatio = coarse.run.nutrients.div(fine.run.nutrients).toNumber();
    expect(nutrientRatio).toBeGreaterThan(0.95);
    expect(nutrientRatio).toBeLessThan(1.05);
  });
});
