import { describe, expect, it } from "vitest";
import { D } from "../core/num";
import { BALANCE } from "../data/balance";
import { PERKS, REGIONS, SITES } from "../data/content";
import { PERK_IDS, SEED_UPGRADE_IDS, SITE_IDS, type PerkId, type SiteId } from "../data/types";
import { deserialize, serialize } from "../save/save";
import {
  applySitePlan,
  assignHabitat,
  autoDraft,
  autoSoil,
  buyPerk,
  canConnect,
  chooseCultivars,
  connectWatershed,
  handover,
  linksForConnect,
  nextSiteFor,
  perkBlocker,
  reachedSites,
  savePlan,
  seedsForHandover,
  setHeirloom,
  siteStanding,
  siteUnlocked,
  linkSeedMult,
  seedsForStanding,
  standingOf,
} from "./actions";
import { resolve } from "./modifiers";
import { createGame, createRun, SAVE_VERSION, type GameState } from "./state";
import { step } from "./step";

/** A game several Handovers in, on `siteId`, with no draft waiting and the listed corridors built. */
function onSite(siteId: SiteId, perks: PerkId[] = []): GameState {
  const state = createGame(11, 0);
  state.meta.handovers = 5;
  state.meta.regionHandovers.urban = 5;
  for (const id of perks) state.meta.perks[id] = true;
  state.run = createRun(siteId, state.meta, state.rng);
  state.run.draft = null;
  return state;
}

const URBAN: SiteId[] = REGIONS.urban.sites;

/** Makes the run ready to hand over for exactly `seeds` Seeds (before any multiplier). */
function finish(state: GameState, seeds: number): void {
  state.run.functions.selfSustaining = true;
  state.run.totalBiomass = D(seeds).pow(1 / BALANCE.seedExponent).mul(BALANCE.seedDivisor).mul(1.0001);
}

/** Hands over each Urban site in turn for the given Seeds, ending on the Parking Lot. */
function restoreAll(state: GameState, seeds: Partial<Record<SiteId, number>>): void {
  for (const siteId of URBAN) {
    state.run = createRun(siteId, state.meta, state.rng);
    state.run.draft = null;
    finish(state, seeds[siteId] ?? 1);
    expect(handover(state, "parkingLot")).not.toBeNull();
  }
}

const EVEN: Partial<Record<SiteId, number>> = { parkingLot: 150, canal: 150, rooftop: 2000, brownfield: 40, railYard: 9 };

describe("the Ledger", () => {
  it("keeps one entry per site type, with the best of each", () => {
    const state = onSite("canal");
    state.run.time = 900;
    finish(state, 50);
    handover(state, "canal");
    state.run.draft = null;
    state.run.time = 300;
    finish(state, 20);
    handover(state, "parkingLot");
    expect(state.meta.ledger).toHaveLength(1);
    const entry = state.meta.ledger[0]!;
    expect(entry.count).toBe(2);
    expect(entry.seeds.toNumber()).toBe(50);
    expect(entry.seconds).toBe(300);
    expect(state.meta.handovers).toBe(7);
    expect(state.meta.regionHandovers.urban).toBe(7);
  });

  it("records statistics, a capped history and the layout as the site's plan", () => {
    const state = onSite("parkingLot");
    for (let i = 0; i < BALANCE.historyLength + 5; i++) {
      state.run.draft = null;
      state.run.patches[0]!.open = true;
      assignHabitat(state, 0, i % 2 === 0 ? "meadow" : "compost");
      state.run.time = 100 + i;
      finish(state, 10 + i);
      handover(state, "parkingLot");
    }
    const stats = state.meta.stats.parkingLot;
    expect(stats.runs).toBe(BALANCE.historyLength + 5);
    expect(stats.fastest).toBe(100);
    expect(stats.bestSeeds.toNumber()).toBe(10 + BALANCE.historyLength + 4);
    expect(stats.bestLayout[0]).toBe("meadow");
    expect(state.meta.history).toHaveLength(BALANCE.historyLength);
    expect(state.meta.history.at(-1)!.seeds.toNumber()).toBe(10 + BALANCE.historyLength + 4);
    expect(state.meta.automation.plans.parkingLot?.[0]).toBe("meadow");
  });

  it("remembers which plants a site was handed over with", () => {
    const state = onSite("canal");
    state.run.organisms.reeds = 12;
    state.run.organisms.moss = 3;
    finish(state, 30);
    handover(state, "parkingLot");
    expect(state.meta.automation.planted.canal).toEqual(["moss", "reeds"]);
  });
});

describe("Standing and Links", () => {
  it("counts one Standing for the first Seed and one more for every doubling of a site's best Handover", () => {
    expect([0, 1, 2, 3, 4, 1023, 1024, 1e6].map((seeds) => standingOf(D(seeds)))).toEqual([0, 1, 2, 2, 3, 10, 11, 20]);
    expect([1, 2, 11].map((standing) => seedsForStanding(standing).toNumber())).toEqual([1, 2, 1024]);
  });

  it("adds the Standing of the five sites into Links", () => {
    const state = onSite("parkingLot");
    restoreAll(state, EVEN);
    expect(URBAN.map((id) => siteStanding(state.meta, id))).toEqual([8, 8, 11, 6, 4]);
    expect(linksForConnect(state.meta, "urban")).toBe(37);
  });

  it("can only connect once every site type is restored", () => {
    const state = onSite("parkingLot");
    finish(state, 100);
    handover(state, "canal");
    expect(canConnect(state)).toBe(false);
    expect(connectWatershed(state, "urban")).toBeNull();
    restoreAll(state, EVEN);
    expect(canConnect(state)).toBe(true);
  });

  it("gives up Seeds, the Seed Bank and the Ledger for Links, and keeps the rest", () => {
    const state = onSite("parkingLot");
    restoreAll(state, EVEN);
    state.meta.seedBank.headStart = true;
    state.meta.seedBank.oldGrowth = true;
    state.meta.achievements.handedOver = true;
    state.meta.perks.sitePlans = true;
    const handovers = state.meta.handovers;
    expect(connectWatershed(state, "urban")).toBe(37);
    const meta = state.meta;
    expect(meta.links).toBe(37);
    expect(meta.linksTotal).toBe(37);
    expect(meta.watersheds).toBe(1);
    // A new Watershed begins with a few Seeds for every Link ever earned.
    expect(meta.seeds.toNumber()).toBe(37 * BALANCE.connectSeedsPerLink);
    expect(meta.seedsTotal.toNumber()).toBe(0);
    expect(meta.ledger).toEqual([]);
    expect(SEED_UPGRADE_IDS.some((id) => meta.seedBank[id])).toBe(false);
    expect(meta.achievements.handedOver).toBe(true);
    expect(meta.perks.sitePlans).toBe(true);
    expect(meta.handovers).toBe(handovers);
    expect(meta.stats.rooftop.bestSeeds.toNumber()).toBe(2000);
    expect(state.run.siteId).toBe(REGIONS.urban.root);
    expect(state.run.time).toBe(0);
  });

  it("multiplies Seeds for every Link ever earned, spent or not", () => {
    const state = onSite("parkingLot");
    state.meta.linksTotal = 8;
    state.meta.links = 0;
    expect(resolve(state.meta, state.run).mult("seeds")).toBe(1 + 8 * BALANCE.linkSeedBonus);
    expect(linkSeedMult(8)).toBe(3);
    finish(state, 20);
    expect(seedsForHandover(state).toNumber()).toBe(60);
  });

  it("opens every Urban site from the start of the next Watershed", () => {
    const state = onSite("parkingLot");
    restoreAll(state, EVEN);
    connectWatershed(state, "urban");
    expect(URBAN.every((id) => siteUnlocked(state, id))).toBe(true);
  });
});

describe("corridors", () => {
  it("each join two different sites of their region", () => {
    for (const id of PERK_IDS) {
      const perk = PERKS[id];
      const sites = REGIONS[perk.region].sites;
      expect(perk.between[0]).not.toBe(perk.between[1]);
      expect(sites).toContain(perk.between[0]);
      expect(sites).toContain(perk.between[1]);
      expect(perk.cost).toBeGreaterThan(0);
    }
  });

  it("can all be reached from the root", () => {
    const state = onSite("parkingLot");
    for (const id of PERK_IDS) state.meta.perks[id] = true;
    expect(reachedSites(state.meta, "urban").sort()).toEqual([...REGIONS.urban.sites].sort());
  });

  it("grow outward from the root: a corridor needs one end reached", () => {
    const state = onSite("parkingLot");
    state.meta.links = 100;
    expect(perkBlocker(state, "stewards")).toContain("first");
    expect(buyPerk(state, "stewards")).toBe(false);
    expect(buyPerk(state, "sitePlans")).toBe(true);
    expect(reachedSites(state.meta, "urban").sort()).toEqual(["canal", "parkingLot"]);
    expect(buyPerk(state, "stewards")).toBe(true);
    expect(state.meta.links).toBe(100 - PERKS.sitePlans.cost - PERKS.stewards.cost);
    expect(perkBlocker(state, "stewards")).toBe("Built");
  });

  it("cost Links", () => {
    const state = onSite("parkingLot");
    state.meta.links = PERKS.soilCrew.cost - 1;
    expect(perkBlocker(state, "soilCrew")).toBe("Not enough Links");
    state.meta.links += 1;
    expect(buyPerk(state, "soilCrew")).toBe(true);
    expect(state.meta.links).toBe(0);
  });

  it("Old Roots keeps Nurse Logs and Old Growth through a Watershed", () => {
    const state = onSite("parkingLot", ["oldRoots"]);
    restoreAll(state, EVEN);
    state.meta.seedBank.nurseLogs = true;
    state.meta.seedBank.oldGrowth = true;
    state.meta.seedBank.gardener = true;
    connectWatershed(state, "urban");
    expect(state.meta.seedBank.nurseLogs).toBe(true);
    expect(state.meta.seedBank.oldGrowth).toBe(true);
    expect(state.meta.seedBank.gardener).toBe(false);
  });

  it("Standing Meadow and Wet Ground start a site with their Function, and act at once when built", () => {
    const state = onSite("parkingLot");
    state.meta.links = 100;
    expect(state.run.functions.pollination).toBe(false);
    buyPerk(state, "sitePlans");
    buyPerk(state, "standingMeadow");
    expect(state.run.functions.pollination).toBe(true);
    expect(resolve(state.meta, state.run).mult("biomass.meadow")).toBe(3);
    buyPerk(state, "wetGround");
    const next = createRun("canal", state.meta, state.rng);
    expect(next.functions.pollination).toBe(true);
    expect(next.functions.retention).toBe(true);
    expect(next.functions.decomposition).toBe(false);
    expect(next.functions.selfSustaining).toBe(false);
  });

  it("Open Country doubles what a site feeds", () => {
    const state = onSite("parkingLot", ["openCountry"]);
    expect(resolve(state.meta, state.run).mult("animal.apex")).toBe(2);
    expect(resolve(state.meta, state.run).mult("animal.pollinator")).toBe(2);
  });
});

describe("Heirloom", () => {
  it("carries one growing cultivar to the next site, on top of the draft", () => {
    const state = onSite("parkingLot", ["heirloom"]);
    state.run.cultivars = ["deepRootGrass", "cushionMoss"];
    expect(setHeirloom(state, "mastYearOaks")).toBe(false);
    expect(setHeirloom(state, "deepRootGrass")).toBe(true);
    finish(state, 30);
    handover(state, "canal");
    expect(state.run.cultivars).toEqual(["deepRootGrass"]);
    const draft = state.run.draft!;
    expect(draft.offers).not.toContain("deepRootGrass");
    const picks = draft.offers.slice(0, draft.picks);
    expect(chooseCultivars(state, picks)).toBe(true);
    expect(state.run.cultivars).toEqual(["deepRootGrass", ...picks]);
  });

  it("does nothing without the corridor", () => {
    const state = onSite("parkingLot");
    state.run.cultivars = ["deepRootGrass"];
    expect(setHeirloom(state, "deepRootGrass")).toBe(false);
    state.meta.heirloom = "deepRootGrass";
    expect(createRun("canal", state.meta, state.rng).cultivars).toEqual([]);
  });
});

describe("automation", () => {
  it("Site Plans lays the remembered layout out as patches open", () => {
    const state = onSite("parkingLot", ["sitePlans"]);
    state.meta.automation.plans.parkingLot = ["meadow", "compost", "woodland", null, "wetland", "meadow"];
    state.run.patches[0]!.open = true;
    state.run.patches[1]!.open = true;
    step(state, 0.1);
    expect(state.run.patches.map((patch) => patch.habitat)).toEqual(["meadow", "compost", null, null, null, null]);
    // A patch the player has already set is left alone.
    state.run.patches[2]!.open = true;
    assignHabitat(state, 2, "wetland");
    state.run.patches[4]!.open = true;
    step(state, 0.1);
    expect(state.run.patches[2]!.habitat).toBe("wetland");
    expect(state.run.patches[4]!.habitat).toBe("wetland");
  });

  it("Site Plans can be switched off, needs its corridor, and skips habitats a site bans", () => {
    const off = onSite("parkingLot", ["sitePlans"]);
    off.meta.automation.plans.parkingLot = ["meadow"];
    off.meta.automation.plansOn = false;
    off.run.patches[0]!.open = true;
    step(off, 0.1);
    expect(off.run.patches[0]!.habitat).toBeNull();

    const none = onSite("parkingLot");
    none.meta.automation.plans.parkingLot = ["meadow"];
    none.run.patches[0]!.open = true;
    step(none, 0.1);
    expect(none.run.patches[0]!.habitat).toBeNull();

    const roof = onSite("rooftop", ["sitePlans"]);
    roof.meta.automation.plans.rooftop = ["woodland", "meadow"];
    roof.run.patches[0]!.open = true;
    roof.run.patches[1]!.open = true;
    expect(applySitePlan(roof)).toBe(1);
    expect(roof.run.patches.map((patch) => patch.habitat)).toEqual([null, "meadow", null, null]);
  });

  it("the current layout can be saved as the plan", () => {
    const state = onSite("canal");
    state.run.patches[0]!.open = true;
    assignHabitat(state, 0, "wetland");
    savePlan(state);
    expect(state.meta.automation.plans.canal).toEqual(["wetland", null, null, null, null, null]);
  });

  it("Soil Crew spends Nutrients on the shallowest patch it is allowed to", () => {
    const state = onSite("parkingLot", ["soilCrew"]);
    for (const index of [0, 1, 2]) state.run.patches[index]!.open = true;
    assignHabitat(state, 0, "meadow");
    assignHabitat(state, 1, "compost");
    assignHabitat(state, 2, "wetland");
    state.run.patches[0]!.soil = 2;
    state.meta.automation.soil.wetland = false;
    state.run.nutrients = D(BALANCE.soilBaseCost * (1 + BALANCE.soilCostGrowth));
    const mods = resolve(state.meta, state.run);
    expect(autoSoil(state, mods)).toBe(2);
    expect(state.run.patches.map((patch) => patch.soil).slice(0, 3)).toEqual([2, 2, 0]);
    expect(state.run.nutrients.toNumber()).toBeCloseTo(0, 6);
  });

  it("Soil Crew leaves poisoned ground alone and stops when switched off", () => {
    const state = onSite("brownfield", ["soilCrew"]);
    state.run.patches[0]!.open = true;
    assignHabitat(state, 0, "compost");
    state.run.nutrients = D(1e9);
    step(state, 0.1);
    expect(state.run.patches[0]!.soil).toBe(0);
    state.run.patches[0]!.toxin = 0;
    state.meta.automation.soilOn = false;
    step(state, 0.1);
    expect(state.run.patches[0]!.soil).toBe(0);
    state.meta.automation.soilOn = true;
    step(state, 0.1);
    expect(state.run.patches[0]!.soil).toBeGreaterThan(0);
  });

  it("with Site Plans, the Gardener starts the plants the site was last handed over with", () => {
    const state = onSite("parkingLot", ["sitePlans"]);
    state.meta.seedBank.gardener = true;
    state.meta.automation.plans.parkingLot = ["meadow", "compost"];
    state.meta.automation.planted.parkingLot = ["grass", "fungi", "reeds"];
    state.run.patches[0]!.open = true;
    state.run.patches[1]!.open = true;
    state.run.biomass = D(1e7);
    state.run.organisms.moss = 0;
    step(state, 0.1);
    step(state, 0.1);
    expect(state.run.organisms.grass).toBeGreaterThan(0);
    expect(state.run.organisms.fungi).toBeGreaterThan(0);
    // Reeds are on the plan, but this site has no wetland for them yet. Moss was never on it.
    expect(state.run.organisms.reeds).toBe(0);
    expect(state.run.organisms.moss).toBe(0);

    const without = onSite("parkingLot");
    without.meta.seedBank.gardener = true;
    without.meta.automation.planted.parkingLot = ["fungi"];
    without.run.biomass = D(1e7);
    step(without, 0.1);
    expect(without.run.organisms.fungi).toBe(0);
  });

  it("the Gardener skips plants the player has switched off", () => {
    const state = onSite("parkingLot");
    state.meta.seedBank.gardener = true;
    state.run.patches[0]!.open = true;
    assignHabitat(state, 0, "meadow");
    state.run.organisms.grass = 1;
    state.run.organisms.moss = 1;
    state.run.biomass = D(1e6);
    state.meta.automation.plant.moss = false;
    step(state, 0.1);
    expect(state.run.organisms.grass).toBeGreaterThan(1);
    expect(state.run.organisms.moss).toBe(1);
  });

  it("Stewards hand a finished site over and go to the weakest site", () => {
    const state = onSite("parkingLot", ["stewards"]);
    restoreAll(state, EVEN);
    state.run.draft = null;
    state.meta.automation.handoverOn = true;
    finish(state, 500);
    expect(nextSiteFor(state)).toBe("railYard");
    const events = step(state, 0.1);
    expect(events.handedOver?.siteId).toBe("parkingLot");
    expect(events.handedOver?.next).toBe("railYard");
    expect(state.run.siteId).toBe("railYard");
    expect(siteStanding(state.meta, "parkingLot")).toBe(9);
    // The draft on the new site is picked without being asked.
    step(state, 0.1);
    expect(state.run.draft).toBeNull();
    expect(state.run.cultivars).toHaveLength(BALANCE.draftPicks);
  });

  it("Stewards wait for the Seeds the player asked for, and do nothing when off or unbuilt", () => {
    const state = onSite("parkingLot", ["stewards"]);
    finish(state, 50);
    step(state, 0.1);
    expect(state.run.siteId).toBe("parkingLot");
    expect(state.run.functions.selfSustaining).toBe(true);

    state.meta.automation.handoverOn = true;
    state.meta.automation.handoverMinSeeds = 60;
    expect(step(state, 0.1).handedOver).toBeNull();
    state.meta.automation.handoverMinSeeds = 50;
    expect(step(state, 0.1).handedOver).not.toBeNull();

    const unbuilt = onSite("parkingLot");
    unbuilt.meta.automation.handoverOn = true;
    finish(unbuilt, 50);
    expect(step(unbuilt, 0.1).handedOver).toBeNull();
  });

  it("Stewards can stay on one site or go round the region", () => {
    const state = onSite("canal", ["stewards"]);
    finish(state, 50);
    state.meta.automation.nextSite = "same";
    expect(nextSiteFor(state)).toBe("canal");
    state.meta.automation.nextSite = "rotate";
    expect(nextSiteFor(state)).toBe("rooftop");
    state.run = createRun("railYard", state.meta, state.rng);
    finish(state, 50);
    expect(nextSiteFor(state)).toBe("parkingLot");
  });

  it("the Stewards' draft prefers what the player last drafted there", () => {
    const state = onSite("canal", ["stewards"]);
    state.run.draft = { offers: ["cushionMoss", "galeSeeds", "runnerRoots", "droughtStock"], picks: 2, rerolls: 0 };
    state.meta.automation.picks.canal = ["droughtStock", "mastYearOaks"];
    expect(autoDraft(state)).toBe(true);
    expect(state.run.cultivars).toEqual(["droughtStock", "cushionMoss"]);
    // A stand-in pick does not overwrite the player's standing order.
    expect(state.meta.automation.picks.canal).toEqual(["droughtStock", "mastYearOaks"]);
  });
});

describe("sites and regions", () => {
  it("every site belongs to a region that lists it", () => {
    for (const id of SITE_IDS) expect(REGIONS[SITES[id].region].sites).toContain(id);
  });
});

describe("save version 3", () => {
  it("merges a version 2 Ledger into one entry per site type", () => {
    const state = createGame(3, 0);
    const raw = JSON.parse(serialize(state)) as { version: number; meta: Record<string, unknown> };
    raw.version = 2;
    raw.meta.handovers = 3;
    raw.meta.ledger = [
      { siteId: "parkingLot", biomass: { $d: "1e9" }, seeds: { $d: "12" }, seconds: 2700 },
      { siteId: "canal", biomass: { $d: "1e10" }, seeds: { $d: "20" }, seconds: 1300 },
      { siteId: "parkingLot", biomass: { $d: "1e12" }, seeds: { $d: "55" }, seconds: 1100 },
    ];
    for (const key of ["links", "linksTotal", "watersheds", "perks", "regionHandovers", "heirloom", "stats", "history", "automation"]) {
      delete raw.meta[key];
    }
    const loaded = deserialize(JSON.stringify(raw), 0);
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.meta.ledger).toHaveLength(2);
    const lot = loaded.meta.ledger.find((entry) => entry.siteId === "parkingLot")!;
    expect(lot.count).toBe(2);
    expect(lot.seeds.toNumber()).toBe(55);
    expect(lot.seconds).toBe(1100);
    expect(loaded.meta.regionHandovers.urban).toBe(3);
    expect(loaded.meta.links).toBe(0);
    expect(loaded.meta.automation.nextSite).toBe("weakest");
    expect(siteUnlocked(loaded, "brownfield")).toBe(true);
    expect(siteUnlocked(loaded, "railYard")).toBe(false);
  });

  it("round-trips Links, corridors, statistics and automation rules", () => {
    const state = onSite("parkingLot", ["sitePlans", "heirloom"]);
    restoreAll(state, EVEN);
    connectWatershed(state, "urban");
    state.meta.heirloom = "galeSeeds";
    state.meta.automation.handoverOn = true;
    state.meta.automation.handoverMinSeeds = 250;
    state.meta.automation.nextSite = "rotate";
    state.meta.automation.soil.compost = false;
    state.meta.automation.plant.trees = false;
    state.meta.automation.picks.canal = ["galeSeeds"];
    state.meta.automation.planted.canal = ["reeds", "moss"];
    const loaded = deserialize(serialize(state), 0);
    expect(loaded.meta).toEqual(state.meta);
  });

  it("repairs broken Watershed fields", () => {
    const state = createGame(3, 0);
    const raw = JSON.parse(serialize(state)) as { meta: Record<string, unknown> };
    raw.meta.links = -4;
    raw.meta.perks = "all";
    raw.meta.heirloom = "notACultivar";
    raw.meta.history = [{ siteId: "moon" }, 7, { siteId: "canal", seconds: "fast", layout: ["meadow", "lava"] }];
    raw.meta.automation = { nextSite: "everywhere", plans: { canal: ["wetland", 3] }, handoverMinSeeds: "lots", soil: 1 };
    raw.meta.stats = { canal: { runs: 2.7, bestLayout: "MCF" } };
    const loaded = deserialize(JSON.stringify(raw), 0);
    expect(loaded.meta.links).toBe(0);
    expect(PERK_IDS.some((id) => loaded.meta.perks[id])).toBe(false);
    expect(loaded.meta.heirloom).toBeNull();
    expect(loaded.meta.history).toHaveLength(1);
    expect(loaded.meta.history[0]!.layout).toEqual(["meadow", null]);
    expect(loaded.meta.automation.nextSite).toBe("weakest");
    expect(loaded.meta.automation.plans.canal).toEqual(["wetland", null]);
    expect(loaded.meta.automation.handoverMinSeeds).toBe(0);
    expect(loaded.meta.automation.soil.meadow).toBe(true);
    expect(loaded.meta.stats.canal.runs).toBe(2);
    expect(loaded.meta.stats.canal.bestLayout).toEqual([]);
  });
});
