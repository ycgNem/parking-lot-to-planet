import { describe, expect, it } from "vitest";
import { D } from "../core/num";
import { BALANCE } from "../data/balance";
import { ANIMALS, CULTIVARS, FUNCTIONS, ORGANISMS, PERKS, REGIONS, SITES } from "../data/content";
import { ORGANISM_IDS, PERK_IDS, type HabitatId, type PerkId, type SiteId } from "../data/types";
import { achievementProgress } from "./achievements";
import {
  buyPerk,
  buySeedUpgrade,
  canAssign,
  connectWatershed,
  handover,
  nestingCandidates,
  perkBlocker,
  plantBlocker,
  regionAnimals,
  regionHabitats,
  regionUnlocked,
  siteUnlocked,
  sweep,
} from "./actions";
import { resolve } from "./modifiers";
import { computeRates } from "./rates";
import { createGame, createRun, cultivarPool, organismGrows, organismUnlocked, type GameState } from "./state";
import { requirementProgress, routeClosed, step } from "./step";

const DRY: SiteId[] = REGIONS.dryland.sites;
const URBAN: SiteId[] = REGIONS.urban.sites;

/** A game one Watershed in, on a Dry Country site, with no draft waiting. */
function dry(siteId: SiteId = "gravelPit", perks: PerkId[] = []): GameState {
  const state = createGame(7, 0);
  state.meta.watersheds = 1;
  state.meta.handovers = 12;
  state.meta.regionHandovers.urban = 12;
  for (const id of perks) state.meta.perks[id] = true;
  state.run = createRun(siteId, state.meta, state.rng);
  state.run.draft = null;
  return state;
}

/** Opens every patch and lays out the given habitats, each at `soil` and fully grown. */
function lay(state: GameState, habitats: HabitatId[], soil = 0, maturity = 1): void {
  state.run.patches.forEach((patch, index) => {
    patch.open = true;
    patch.rubble = 0;
    patch.toxin = 0;
    patch.habitat = habitats[index] ?? null;
    patch.soil = patch.habitat ? soil : 0;
    patch.maturity = patch.habitat ? maturity : 0;
  });
}

describe("the Dry Country", () => {
  it("opens with the first Watershed connected, not before", () => {
    const state = createGame(1, 0);
    expect(regionUnlocked(state.meta, "dryland")).toBe(false);
    expect(regionUnlocked(state.meta, "dryland", true)).toBe(true);
    expect(siteUnlocked(state, "gravelPit")).toBe(false);
  });

  it("is where a Watershed can begin once the city is connected", () => {
    const state = createGame(1, 0);
    state.meta.handovers = 5;
    state.meta.regionHandovers.urban = 5;
    for (const siteId of URBAN) {
      state.run = createRun(siteId, state.meta, state.rng);
      state.run.draft = null;
      state.run.functions.selfSustaining = true;
      state.run.totalBiomass = D(100).pow(1 / BALANCE.seedExponent).mul(BALANCE.seedDivisor);
      expect(handover(state, "parkingLot")).not.toBeNull();
    }
    expect(connectWatershed(state, "dryland")).toBeGreaterThan(0);
    expect(state.run.siteId).toBe("gravelPit");
    expect(siteUnlocked(state, "gravelPit")).toBe(true);
    // Only the region being restored can be played; its later sites open with its own Handovers.
    expect(siteUnlocked(state, "parkingLot")).toBe(false);
    expect(siteUnlocked(state, "mesa")).toBe(false);
  });

  it("gets a fifth of the rain and has no dry floor, whatever the Seed Bank holds", () => {
    const state = dry();
    state.meta.seedBank.dewCollectors = true;
    const mods = resolve(state.meta, state.run);
    expect(mods.mult("rain")).toBeCloseTo(0.2);
    lay(state, ["meadow"]);
    state.run.organisms.wildflower = 500;
    state.run.water = 0;
    const rates = computeRates(state);
    expect(rates.waterDemand).toBeGreaterThan(rates.waterInflow * 20);
    expect(rates.waterEfficiency).toBeCloseTo(rates.waterInflow / rates.waterDemand);
    expect(rates.waterEfficiency).toBeLessThan(0.05);

    const city = createGame(7, 0);
    expect(resolve(city.meta, city.run).mult("rain")).toBe(1);
    lay(city, ["meadow"]);
    city.run.organisms.wildflower = 500;
    city.run.water = 0;
    expect(computeRates(city).waterEfficiency).toBeCloseTo(BALANCE.dormantFloor);
  });

  it("makes water a budget: a thirsty plant past what the water feeds adds nothing", () => {
    const state = dry();
    lay(state, ["meadow"]);
    state.run.organisms.wildflower = 200;
    state.run.water = 0;
    const before = computeRates(state).biomassPerSec;
    state.run.organisms.wildflower = 400;
    const after = computeRates(state).biomassPerSec;
    expect(after.toNumber()).toBeCloseTo(before.toNumber(), 6);
    // Scrub never drinks.
    lay(state, ["meadow", "scrub"]);
    state.run.organisms.sagebrush = 50;
    expect(computeRates(state).biomassPerSec.toNumber()).toBeGreaterThan(after.toNumber() * 2);
  });

  it("cannot strand a run: every site has rain, starting water, and plants that never drink", () => {
    for (const siteId of DRY) {
      const state = createGame(3, 0);
      state.meta.watersheds = 1;
      state.run = createRun(siteId, state.meta, state.rng);
      expect(state.run.water, siteId).toBeGreaterThan(0);
      // Sweeping always clears ground, however hard it is.
      const rubble = state.run.patches[0]!.rubble;
      sweep(state, 5);
      expect(state.run.patches[0]!.open || state.run.patches[0]!.rubble < rubble, siteId).toBe(true);
      expect(resolve(state.meta, state.run).mult("sweepPower"), siteId).toBeGreaterThan(0);
      expect(plantBlocker(state.run, "lichen"), siteId).toBeNull();
      state.run.water = 0;
      // Rain falls on whatever ground is open. Dry, and with nothing but a thirsty plant, the site still grows.
      state.run.patches[0]!.open = true;
      expect(computeRates(state).waterInflow, siteId).toBeGreaterThan(0);
      state.run.patches[0]!.habitat = "meadow";
      state.run.organisms.grass = 50;
      expect(computeRates(state).biomassPerSec.toNumber(), siteId).toBeGreaterThan(0);
    }
  });
});

describe("what grows where", () => {
  it("keeps city plants out of the Dry Country and dry plants out of the city", () => {
    for (const id of ["moss", "sedges", "trees", "ferns"] as const) expect(organismGrows("gravelPit", id), id).toBe(false);
    for (const id of ["biocrust", "sagebrush", "succulents", "mesquite"] as const) {
      expect(organismGrows("parkingLot", id), id).toBe(false);
      for (const siteId of DRY) expect(organismGrows(siteId, id), `${id} on ${siteId}`).toBe(true);
    }
    for (const id of ["grass", "lichen", "wildflower", "fungi", "worms", "shrubs"] as const) {
      expect(organismGrows("gravelPit", id), id).toBe(true);
    }
  });

  it("does not let a plant grow where its habitat is banned", () => {
    expect(organismGrows("gravelPit", "reeds")).toBe(false);
    expect(organismGrows("dryWash", "reeds")).toBe(true);
    const state = dry("gravelPit");
    expect(plantBlocker(state.run, "reeds")).toMatch(/Does not grow/);
    expect(plantBlocker(state.run, "moss")).toMatch(/Does not grow/);
  });

  it("offers only cultivars of plants the site can grow", () => {
    for (const siteId of [...DRY, ...URBAN]) {
      const state = dry(siteId);
      state.meta.regionHandovers.dryland = 5;
      for (const id of cultivarPool(state.meta, resolve(state.meta, state.run), siteId)) {
        expect(organismGrows(siteId, CULTIVARS[id].icon), `${id} on ${siteId}`).toBe(true);
      }
    }
    const state = dry();
    expect(cultivarPool(state.meta, resolve(state.meta, state.run), "gravelPit")).toContain("silverSage");
    expect(cultivarPool(state.meta, resolve(state.meta, state.run), "parkingLot")).not.toContain("silverSage");
  });

  it("starts a site only with plants that grow there", () => {
    const state = dry("gravelPit", ["nurseryStock"]);
    expect(state.run.organisms.moss).toBe(0);
    expect(state.run.organisms.reeds).toBe(0);
    expect(state.run.organisms.trees).toBe(0);
    expect(state.run.organisms.lichen).toBe(10);
    expect(state.run.organisms.sagebrush).toBe(10);
    // Mesquite is still locked, so none of it either.
    expect(state.run.organisms.mesquite).toBe(0);
  });

  it("a Seed Bank upgrade bought mid-run does not plant what cannot grow", () => {
    const state = dry("gravelPit");
    state.meta.seeds = D(1e9);
    for (const id of ["headStart", "starterStand", "seedTrays"] as const) {
      state.meta.seedBank[id] = false;
    }
    const grass = state.run.organisms.grass;
    // Buy whatever leads up to Seed Trays; any of these may refuse if already owned.
    for (const id of ["headStart", "starterStand", "seedTrays"] as const) buySeedUpgrade(state, id);
    expect(state.meta.seedBank.seedTrays).toBe(true);
    expect(state.run.organisms.moss).toBe(0);
    expect(state.run.organisms.grass).toBeGreaterThan(grass);
  });

  it("unlocks Mesquite with Handovers made in the Dry Country", () => {
    const state = dry();
    expect(ORGANISMS.mesquite.unlockRegion).toBe("dryland");
    expect(organismUnlocked(state.meta, "mesquite")).toBe(false);
    state.meta.regionHandovers.dryland = ORGANISMS.mesquite.unlockHandovers;
    expect(organismUnlocked(state.meta, "mesquite")).toBe(true);
  });

  it("offers Scrub only in the Dry Country, and Wetland there only at the Dry Wash", () => {
    expect(regionHabitats("urban")).not.toContain("scrub");
    expect(regionHabitats("dryland")).toContain("scrub");
    expect(regionHabitats("dryland")).not.toContain("woodland");
    const pit = dry("gravelPit");
    lay(pit, []);
    expect(canAssign(pit.run, 0, "scrub")).toBe("ok");
    expect(canAssign(pit.run, 0, "wetland")).not.toBe("ok");
    expect(canAssign(pit.run, 0, "woodland")).not.toBe("ok");
    const wash = dry("dryWash");
    lay(wash, []);
    expect(canAssign(wash.run, 0, "wetland")).toBe("ok");
  });

  it("brings only animals whose home can exist on the site", () => {
    const pit = dry("gravelPit");
    const here = nestingCandidates(pit.run, resolve(pit.meta, pit.run));
    for (const id of here) expect(SITES.gravelPit.bannedHabitats, id).not.toContain(ANIMALS[id].home);
    expect(here).not.toContain("snails");
    expect(here).toContain("quail");
    const wash = dry("dryWash");
    expect(nestingCandidates(wash.run, resolve(wash.meta, wash.run))).toContain("snails");
    expect(regionAnimals("urban")).not.toContain("coyote");
    expect(regionAnimals("dryland")).toContain("coyote");
  });
});

describe("dry water", () => {
  it("Succulents hold water in proportion to the scrub they grow in", () => {
    const state = dry();
    lay(state, ["scrub"]);
    const bare = computeRates(state).waterCap;
    state.run.organisms.succulents = 50;
    const rates = computeRates(state);
    expect(rates.waterStored).toBeCloseTo(50 * (ORGANISMS.succulents.storage ?? 0) * rates.habitatMult.scrub);
    expect(rates.waterCap).toBeGreaterThan(bare);
  });

  it("Biocrust catches dew over all the open ground, more as the soil deepens", () => {
    const state = dry();
    lay(state, ["meadow", "scrub"]);
    state.run.organisms.biocrust = 100;
    const shallow = computeRates(state);
    expect(shallow.waterCapture).toBeCloseTo(100 * ORGANISMS.biocrust.capture * shallow.soilSponge);
    lay(state, ["meadow", "scrub"], 4);
    const deep = computeRates(state);
    expect(deep.waterCapture).toBeGreaterThan(shallow.waterCapture * 4);
  });

  it("no dry site is without rain, and the Dry Wash holds five times the water", () => {
    for (const siteId of DRY) {
      const state = dry(siteId);
      expect(resolve(state.meta, state.run).mult("rain"), siteId).toBeGreaterThan(0);
    }
    const wash = dry("dryWash");
    expect(resolve(wash.meta, wash.run).mult("waterCap")).toBe(5);
  });
});

describe("Functions in the Dry Country", () => {
  const hold = FUNCTIONS.retention.requirements[1]!;
  const canopy = FUNCTIONS.canopy.requirements[0]!;

  it("Retention is held by Succulents on deep scrub soil where no Wetland can be dug", () => {
    const state = dry("gravelPit");
    const mods = resolve(state.meta, state.run);
    lay(state, ["scrub"], 5);
    state.run.organisms.succulents = 29;
    expect(requirementProgress(state.run, mods, hold).met).toBe(false);
    state.run.organisms.succulents = 30;
    expect(requirementProgress(state.run, mods, hold).met).toBe(true);
    // In the city that route is closed: a Wetland can be dug there.
    const city = createGame(7, 0);
    const route = hold.kind === "anyOf" ? hold.options[1]! : hold;
    expect(routeClosed(route, "parkingLot")).toBe(true);
    expect(routeClosed(route, "gravelPit")).toBe(false);
    expect(routeClosed(route, "dryWash")).toBe(true);
    lay(city, ["meadow"], 5);
    expect(requirementProgress(city.run, resolve(city.meta, city.run), hold).met).toBe(false);
  });

  it("Canopy is grown Scrub with Sagebrush, and Biocrust counts as ground cover", () => {
    const state = dry("mesa");
    const mods = resolve(state.meta, state.run);
    lay(state, ["scrub"], 0, 0.5);
    state.run.organisms.sagebrush = 40;
    expect(requirementProgress(state.run, mods, canopy).met).toBe(false);
    lay(state, ["scrub"], 0, 1);
    expect(requirementProgress(state.run, mods, canopy).met).toBe(true);
    // The rooftop's shrub route stays shut where Scrub can grow.
    const shrubs = canopy.kind === "anyOf" ? canopy.options[1]! : canopy;
    expect(routeClosed(shrubs, "mesa")).toBe(true);
    expect(routeClosed(shrubs, "rooftop")).toBe(false);

    const cover = FUNCTIONS.retention.requirements[0]!;
    state.run.organisms.biocrust = 30;
    expect(requirementProgress(state.run, mods, cover).met).toBe(true);
  });

  it("a dry site reaches every Function, the last one included", () => {
    const state = dry("gravelPit");
    lay(state, ["scrub", "compost", "meadow", "scrub", "scrub", "compost"], 12);
    for (const id of ORGANISM_IDS) state.run.organisms[id] = organismGrows("gravelPit", id) ? 200 : 0;
    state.run.biomass = D(1e30);
    state.run.totalBiomass = D(1e30);
    for (let i = 0; i < 40 && !state.run.functions.selfSustaining; i++) step(state, 0.5);
    expect(state.run.functions.retention).toBe(true);
    expect(state.run.functions.canopy).toBe(true);
    expect(state.run.functions.selfSustaining).toBe(true);
  });

  it("Scrub grows only as fast as it is planted", () => {
    const state = dry("gravelPit");
    lay(state, ["scrub"], 0, 0);
    expect(computeRates(state).growth.scrub).toBe(0);
    state.run.organisms.sagebrush = 15;
    expect(computeRates(state).growth.scrub).toBeGreaterThan(0);
  });
});

describe("Dry Country corridors and achievements", () => {
  it("are out of reach until the region is, and grow from the Gravel Pit", () => {
    const state = createGame(1, 0);
    state.meta.links = 9999;
    const dryPerks = PERK_IDS.filter((id) => PERKS[id].region === "dryland");
    expect(dryPerks).toHaveLength(8);
    for (const id of dryPerks) expect(perkBlocker(state, id), id).toMatch(/Connect a Watershed/);
    state.meta.watersheds = 1;
    const open = dryPerks.filter((id) => perkBlocker(state, id) === null);
    expect(open.length).toBeGreaterThan(0);
    for (const id of open) expect(PERKS[id].between).toContain("gravelPit");
    // Every one of them can be reached in the end.
    for (let round = 0; round < 8; round++) for (const id of dryPerks) buyPerk(state, id);
    for (const id of dryPerks) expect(state.meta.perks[id], id).toBe(true);
  });

  it("Groundwork and Standing Crew keep their upgrades through a Watershed", () => {
    expect(PERKS.groundwork.keeps).toEqual(["headStart", "starterStand", "openGround"]);
    expect(PERKS.standingCrew.keeps).toEqual(["gardener", "catchers"]);
  });

  it("Cisterns triples the water a site holds and Rangeland doubles Seeds", () => {
    const plain = dry("gravelPit");
    const built = dry("gravelPit", ["cisterns", "rangeland"]);
    expect(computeRates(built).waterCap).toBeCloseTo(computeRates(plain).waterCap * 3);
    expect(resolve(built.meta, built.run).mult("seeds")).toBeCloseTo(resolve(plain.meta, plain.run).mult("seeds") * 2);
  });

  it("marks the first Gravel Pit, Salt Flat and Mesa handed over", () => {
    const state = dry();
    const test = { kind: "restored", site: "saltFlat" } as const;
    expect(achievementProgress(state, test).met).toBe(false);
    state.meta.stats.saltFlat.runs = 1;
    expect(achievementProgress(state, test).met).toBe(true);
  });
});
