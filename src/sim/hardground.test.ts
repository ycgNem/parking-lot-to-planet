import { describe, expect, it } from "vitest";
import { BALANCE } from "../data/balance";
import { ACHIEVEMENTS, CHALLENGES, CODEX_SETS, CULTIVARS, REGIONS, SITES } from "../data/content";
import {
  CHALLENGE_IDS,
  CODEX_SET_IDS,
  CULTIVAR_IDS,
  PERK_IDS,
  SEED_UPGRADE_IDS,
  SITE_IDS,
  type ChallengeId,
  type CultivarId,
  type SiteId,
} from "../data/types";
import { deserialize, serialize } from "../save/save";
import { achievementProgress } from "./achievements";
import {
  beginChallenge,
  canAssign,
  canHandover,
  challengeBlocker,
  challengeStatus,
  chooseCultivars,
  connectWatershed,
  handover,
  leaveChallenge,
  loadoutBlocker,
  plantBlocker,
  restartChallenge,
  toggleLoadout,
  vaultSlots,
  vaultedCultivars,
} from "./actions";
import { codexSetDone, codexSetProgress, resolve } from "./modifiers";
import { bannedHabitats, createGame, createRun, organismGrows, vaulted, type GameState } from "./state";
import { step } from "./step";

/** A game one Watershed in, with both regions open and every kind of site handed over once. */
function veteran(siteId: SiteId = "parkingLot"): GameState {
  const state = createGame(11, 0);
  state.meta.watersheds = 1;
  state.meta.handovers = 20;
  state.meta.regionHandovers.urban = 10;
  state.meta.regionHandovers.dryland = 10;
  for (const id of SITE_IDS) state.meta.stats[id].runs = 1;
  state.run = createRun(siteId, state.meta, state.rng);
  state.run.draft = null;
  return state;
}

/** Hands the current site over with the given cultivars growing on it. */
function handOverWith(state: GameState, cultivars: CultivarId[], next: SiteId = "parkingLot"): void {
  state.run.draft = null;
  state.run.cultivars = [...cultivars];
  state.run.functions.selfSustaining = true;
  expect(handover(state, next)).not.toBeNull();
}

function vault(state: GameState, ...ids: CultivarId[]): void {
  for (const id of ids) state.meta.cultivarRuns[id] = BALANCE.vaultRuns;
}

describe("the Seed Vault", () => {
  it("keeps a cultivar once it has been grown through three Handovers", () => {
    const state = veteran();
    for (let i = 1; i <= BALANCE.vaultRuns; i++) {
      expect(vaulted(state.meta, "flashMeadow")).toBe(false);
      handOverWith(state, ["flashMeadow"]);
      expect(state.meta.cultivarRuns.flashMeadow).toBe(i);
    }
    expect(vaulted(state.meta, "flashMeadow")).toBe(true);
    expect(vaultedCultivars(state.meta)).toEqual(["flashMeadow"]);
    expect(state.meta.cultivarRuns.heavyCanopy).toBe(0);
  });

  it("gives each kind of site one slot, and says why a cultivar cannot go in", () => {
    const state = veteran();
    expect(vaultSlots(state)).toBe(BALANCE.vaultSlots);
    expect(loadoutBlocker(state, "parkingLot", "flashMeadow")).toMatch(/Handovers first/);
    expect(toggleLoadout(state, "parkingLot", "flashMeadow")).toBe(false);
    vault(state, "flashMeadow", "heavyCanopy", "silverSage");
    expect(toggleLoadout(state, "parkingLot", "flashMeadow")).toBe(true);
    expect(state.meta.loadouts.parkingLot).toEqual(["flashMeadow"]);
    expect(loadoutBlocker(state, "parkingLot", "heavyCanopy")).toBe("No free slot");
    // Another kind of site has its own slot.
    expect(toggleLoadout(state, "brownfield", "heavyCanopy")).toBe(true);
    // A cultivar of a plant that does not grow there is refused.
    expect(organismGrows("parkingLot", CULTIVARS.silverSage.icon)).toBe(false);
    expect(loadoutBlocker(state, "railYard", "silverSage")).toMatch(/does not grow/);
    // Taking one out frees the slot.
    expect(toggleLoadout(state, "parkingLot", "flashMeadow")).toBe(true);
    expect(state.meta.loadouts.parkingLot).toEqual([]);
    expect(toggleLoadout(state, "parkingLot", "heavyCanopy")).toBe(true);
  });

  it("starts that kind of site with the cultivar, on top of the draft", () => {
    const state = veteran();
    vault(state, "flashMeadow");
    toggleLoadout(state, "brownfield", "flashMeadow");
    const there = createRun("brownfield", state.meta, state.rng);
    expect(there.cultivars).toEqual(["flashMeadow"]);
    expect(there.draft?.offers).not.toContain("flashMeadow");
    expect(there.draft?.picks).toBe(resolve(state.meta, null).param("draftPicks"));
    // Only there.
    expect(createRun("parkingLot", state.meta, state.rng).cultivars).toEqual([]);
  });

  it("holds more once Hard Ground has won a slot, and never more than the slots allow", () => {
    const state = veteran();
    vault(state, "flashMeadow", "heavyCanopy");
    state.meta.challenges.hedgerow = true;
    expect(vaultSlots(state)).toBe(BALANCE.vaultSlots + 1);
    expect(toggleLoadout(state, "railYard", "flashMeadow")).toBe(true);
    expect(toggleLoadout(state, "railYard", "heavyCanopy")).toBe(true);
    expect(createRun("railYard", state.meta, state.rng).cultivars).toEqual(["flashMeadow", "heavyCanopy"]);
    // A loadout longer than the slots (an edited save, say) is cut to fit.
    state.meta.challenges.hedgerow = false;
    expect(createRun("railYard", state.meta, state.rng).cultivars).toEqual(["flashMeadow"]);
  });

  it("is where the Seed Saver achievements count from", () => {
    const state = veteran();
    expect(achievementProgress(state, ACHIEVEMENTS.seedSaver.test).met).toBe(false);
    vault(state, "flashMeadow");
    expect(achievementProgress(state, ACHIEVEMENTS.seedSaver.test).met).toBe(true);
    expect(achievementProgress(state, ACHIEVEMENTS.seedLibrary.test).met).toBe(false);
    vault(state, ...CULTIVAR_IDS.slice(0, 10));
    expect(achievementProgress(state, ACHIEVEMENTS.seedLibrary.test).met).toBe(true);
  });
});

describe("Hard Ground", () => {
  it("opens with the first Watershed, one kind of site at a time", () => {
    const state = createGame(3, 0);
    expect(challengeBlocker(state, "rootbound")).toMatch(/Watershed/);
    state.meta.watersheds = 1;
    expect(challengeBlocker(state, "rootbound")).toMatch(/Hand over a Parking Lot/);
    state.meta.stats.parkingLot.runs = 1;
    expect(challengeBlocker(state, "rootbound")).toBeNull();
    // The Dry Country's attempts wait for the Dry Country.
    state.meta.stats.gravelPit.runs = 1;
    state.meta.watersheds = 0;
    expect(challengeBlocker(state, "longDry")).not.toBeNull();
  });

  it("sets the site aside and starts from nothing, with a fixed offer", () => {
    for (const id of CHALLENGE_IDS) {
      const state = veteran("brownfield");
      state.run.time = 432;
      const before = state.run;
      expect(beginChallenge(state, id), id).toBe(true);
      const def = CHALLENGES[id];
      expect(state.parked).toBe(before);
      expect(state.run.challenge).toBe(id);
      expect(state.run.siteId).toBe(def.site);
      expect(state.run.time).toBe(0);
      expect(state.run.draft).toEqual({ offers: def.offers, picks: BALANCE.challengePicks, rerolls: 0 });
      expect(state.run.cultivars).toEqual([]);
      // No second attempt on top of the first.
      expect(challengeBlocker(state, id)).toMatch(/attempt you are in/);
      // Everything on offer grows there, and so does the plant it changes.
      for (const offer of def.offers) expect(organismGrows(def.site, CULTIVARS[offer].icon), `${id}: ${offer}`).toBe(true);
      expect(def.offers.length).toBeGreaterThan(BALANCE.challengePicks);
      expect(chooseCultivars(state, def.offers.slice(0, BALANCE.challengePicks))).toBe(true);
      expect(state.run.cultivars).toEqual(def.offers.slice(0, BALANCE.challengePicks));
    }
  });

  it("is played with the kit and nothing else you own", () => {
    const stats = ["biomass", "seeds", "nutrients", "sweepPower", "waterCap", "rain", "soilCost"] as const;
    const params = ["startOpenPatches", "draftPicks", "baseWaterCap", "start.grass"] as const;
    for (const id of CHALLENGE_IDS) {
      const poor = veteran();
      const rich = veteran();
      for (const upgrade of SEED_UPGRADE_IDS) rich.meta.seedBank[upgrade] = true;
      for (const perk of PERK_IDS) rich.meta.perks[perk] = true;
      for (const other of CHALLENGE_IDS) rich.meta.challenges[other] = true;
      for (const cultivar of CULTIVAR_IDS) rich.meta.cultivarRuns[cultivar] = 9;
      rich.meta.loadouts[CHALLENGES[id].site] = [CHALLENGES[id].offers[0]!];
      rich.meta.links = 500;
      beginChallenge(poor, id);
      beginChallenge(rich, id);
      const a = resolve(poor.meta, poor.run);
      const b = resolve(rich.meta, rich.run);
      for (const stat of stats) expect(b.mult(stat), `${id} ${stat}`).toBe(a.mult(stat));
      for (const param of params) expect(b.param(param), `${id} ${param}`).toBe(a.param(param));
      expect(rich.run.cultivars).toEqual([]);
      expect(rich.run.patches.filter((patch) => patch.open).length).toBe(poor.run.patches.filter((patch) => patch.open).length);
      // Every line of the breakdown says where it comes from.
      for (const line of b.lines) {
        expect(line.source, id).not.toMatch(/^(Seed Bank|Corridor|Links|Achievements|Codex|Ledger)/);
      }
      expect(b.lines.some((line) => line.source === `Hard Ground: ${CHALLENGES[id].name}`) || CHALLENGES[id].effects.length === 0).toBe(true);
    }
  });

  it("closes what the rule closes", () => {
    const hedge = veteran();
    beginChallenge(hedge, "hedgerow");
    hedge.run.draft = null;
    hedge.run.patches[0]!.open = true;
    expect(bannedHabitats(hedge.run)).toContain("woodland");
    expect(canAssign(hedge.run, 0, "woodland")).not.toBe("ok");
    expect(canAssign(hedge.run, 0, "meadow")).toBe("ok");
    expect(plantBlocker(hedge.run, "trees")).not.toBeNull();

    const range = veteran();
    beginChallenge(range, "openRange");
    range.run.patches[0]!.open = true;
    expect(canAssign(range.run, 0, "scrub")).not.toBe("ok");
    expect(plantBlocker(range.run, "sagebrush")).not.toBeNull();

    const marsh = veteran();
    beginChallenge(marsh, "sedgeMarsh");
    expect(plantBlocker(marsh.run, "reeds")).toBe("Not in this attempt");
    expect(plantBlocker(marsh.run, "sedges")).not.toBe("Not in this attempt");

    const burn = veteran();
    beginChallenge(burn, "secondBurn");
    expect(plantBlocker(burn.run, "wildflower")).toBe("Not in this attempt");
  });

  it("never strands the attempt: sweeping still works and there is water to start with", () => {
    for (const id of CHALLENGE_IDS) {
      const state = veteran();
      beginChallenge(state, id);
      const mods = resolve(state.meta, state.run);
      expect(mods.mult("sweepPower"), id).toBeGreaterThan(0);
      expect(state.run.water, id).toBeGreaterThan(0);
    }
  });

  it("is won the moment the site sustains itself inside the time allowed", () => {
    const state = veteran();
    beginChallenge(state, "rootbound");
    state.run.draft = null;
    expect(challengeStatus(state)).toBe("running");
    state.run.time = CHALLENGES.rootbound.par - 5;
    state.run.functions.selfSustaining = true;
    const events = step(state, 0.1);
    expect(events.challengeWon).toBe("rootbound");
    expect(state.meta.challenges.rootbound).toBe(true);
    expect(challengeStatus(state)).toBe("won");
    expect(achievementProgress(state, ACHIEVEMENTS.hardGround.test).met).toBe(true);
    // Said once.
    expect(step(state, 0.1).challengeWon).toBeNull();
    // An attempt is never handed over: it pays no Seeds and counts as no Handover.
    expect(canHandover(state)).toBe(false);
    expect(handover(state, "parkingLot")).toBeNull();
  });

  it("is not won late, and can be started over", () => {
    const state = veteran();
    beginChallenge(state, "rootbound");
    state.run.draft = null;
    state.run.time = CHALLENGES.rootbound.par + 1;
    state.run.functions.selfSustaining = true;
    expect(step(state, 0.1).challengeWon).toBeNull();
    expect(state.meta.challenges.rootbound).toBe(false);
    expect(challengeStatus(state)).toBe("late");
    const parked = state.parked;
    expect(restartChallenge(state)).toBe(true);
    expect(state.run.challenge).toBe("rootbound");
    expect(state.run.time).toBe(0);
    expect(state.run.functions.selfSustaining).toBe(false);
    expect(state.parked).toBe(parked);
    expect(challengeStatus(state)).toBe("running");
  });

  it("gives the site back exactly as it was left", () => {
    const state = veteran("canal");
    state.run.time = 777;
    state.run.organisms.grass = 42;
    const before = state.run;
    const handovers = state.meta.handovers;
    beginChallenge(state, "deepShade");
    for (let i = 0; i < 50; i++) step(state, 1);
    expect(before.time).toBe(777);
    expect(leaveChallenge(state)).toBe(true);
    expect(state.run).toBe(before);
    expect(state.run.organisms.grass).toBe(42);
    expect(state.parked).toBeNull();
    expect(state.meta.handovers).toBe(handovers);
    expect(leaveChallenge(state)).toBe(false);
    expect(restartChallenge(state)).toBe(false);
  });

  it("cannot be used to Connect a Watershed", () => {
    const state = veteran();
    for (const siteId of REGIONS.urban.sites) {
      state.meta.ledger.push({ ...ledgerEntry(state), siteId });
    }
    beginChallenge(state, "rootbound");
    expect(connectWatershed(state, "urban")).toBeNull();
    leaveChallenge(state);
    expect(connectWatershed(state, "urban")).not.toBeNull();
  });

  it("pays its reward everywhere but inside an attempt", () => {
    const state = veteran();
    const base = resolve(state.meta, null).mult("waterCap");
    state.meta.challenges.stormCountry = true;
    expect(resolve(state.meta, null).mult("waterCap")).toBe(base * 2);
    expect(resolve(state.meta, state.run).lines.some((line) => line.source === "Hard Ground: Storm Country")).toBe(true);
    const bare = veteran();
    beginChallenge(bare, "rootbound");
    beginChallenge(state, "rootbound");
    expect(resolve(state.meta, state.run).mult("waterCap")).toBe(resolve(bare.meta, bare.run).mult("waterCap"));
  });

  it("has ten attempts, each with a kit, an offer, a reward and a way through", () => {
    expect(CHALLENGE_IDS.length).toBe(10);
    const sites = new Set<SiteId>();
    for (const id of CHALLENGE_IDS) {
      const def: (typeof CHALLENGES)[ChallengeId] = CHALLENGES[id];
      sites.add(def.site);
      expect(def.id).toBe(id);
      expect(def.kit.length).toBeGreaterThan(0);
      expect(def.reward.length).toBeGreaterThan(0);
      expect(def.hint.length).toBeGreaterThan(20);
      expect(def.rewardText.length).toBeGreaterThan(10);
      expect(new Set(def.offers).size).toBe(def.offers.length);
      for (const habitat of def.bans ?? []) expect(SITES[def.site].bannedHabitats).not.toContain(habitat);
    }
    // Spread across both regions.
    expect(sites.size).toBeGreaterThanOrEqual(8);
  });
});

/** A Ledger entry shaped like the ones a Handover writes. */
function ledgerEntry(state: GameState): GameState["meta"]["ledger"][number] {
  const probe = veteran();
  probe.run.functions.selfSustaining = true;
  handover(probe, "parkingLot");
  const entry = probe.meta.ledger[probe.meta.ledger.length - 1];
  if (!entry) throw new Error("no ledger entry");
  void state;
  return entry;
}

describe("the Codex", () => {
  it("records what grows, arrives and is drafted, for good", () => {
    const state = veteran();
    expect(state.meta.seen.organisms.grass).toBe(false);
    state.run.organisms.grass = 1;
    state.run.animals.bees = 1;
    state.run.cultivars = ["flashMeadow"];
    step(state, 0.1);
    expect(state.meta.seen.organisms.grass).toBe(true);
    expect(state.meta.seen.animals.bees).toBe(true);
    expect(state.meta.seen.cultivars.flashMeadow).toBe(true);
    expect(state.meta.seen.organisms.trees).toBe(false);
    expect(codexSetProgress(state.meta, CODEX_SETS.cityPlants).seen).toBe(1);
  });

  it("covers every plant, animal, arrival and cultivar exactly once", () => {
    const count = (key: "organisms" | "animals" | "arrivals" | "cultivars"): number =>
      CODEX_SET_IDS.reduce((sum, id) => sum + (CODEX_SETS[id][key]?.length ?? 0), 0);
    const state = createGame(1, 0);
    expect(count("organisms")).toBe(Object.keys(state.meta.seen.organisms).length);
    expect(count("animals")).toBe(Object.keys(state.meta.seen.animals).length);
    expect(count("arrivals")).toBe(Object.keys(state.meta.seen.arrivals).length);
    expect(count("cultivars")).toBe(CULTIVAR_IDS.length);
  });

  it("changes a rule when a set is complete, and not before", () => {
    const state = veteran();
    const set = CODEX_SETS.dryPlants;
    const base = resolve(state.meta, null).mult("biomass.scrub");
    const plants = set.organisms ?? [];
    for (const id of plants.slice(1)) state.meta.seen.organisms[id] = true;
    expect(codexSetDone(state.meta, set)).toBe(false);
    expect(resolve(state.meta, null).mult("biomass.scrub")).toBe(base);
    expect(achievementProgress(state, ACHIEVEMENTS.naturalist.test).met).toBe(false);
    state.meta.seen.organisms[plants[0]!] = true;
    expect(codexSetDone(state.meta, set)).toBe(true);
    expect(resolve(state.meta, null).mult("biomass.scrub")).toBe(base * 2);
    expect(resolve(state.meta, null).lines.some((line) => line.source === `Codex: ${set.name}`)).toBe(true);
    expect(achievementProgress(state, ACHIEVEMENTS.naturalist.test).met).toBe(true);
  });
});

describe("saving the Vault, an attempt and the Codex", () => {
  it("round-trips an attempt with the site set aside", () => {
    const state = veteran("canal");
    state.run.time = 300;
    vault(state, "flashMeadow");
    toggleLoadout(state, "canal", "flashMeadow");
    state.meta.seen.arrivals.rainstorm = true;
    state.meta.challenges.hardpan = true;
    beginChallenge(state, "rootbound");
    const loaded = deserialize(serialize(state), 0);
    expect(serialize(loaded)).toBe(serialize(state));
    expect(loaded.run.challenge).toBe("rootbound");
    expect(loaded.parked?.siteId).toBe("canal");
    expect(loaded.parked?.time).toBe(300);
    expect(loaded.meta.loadouts.canal).toEqual(["flashMeadow"]);
    expect(loaded.meta.challenges.hardpan).toBe(true);
    expect(leaveChallenge(loaded)).toBe(true);
    expect(loaded.run.siteId).toBe("canal");
  });

  it("repairs what an old or edited save gets wrong", () => {
    const state = veteran();
    const raw = JSON.parse(serialize(state)) as { meta: Record<string, unknown>; run: Record<string, unknown>; parked: unknown };
    raw.meta.loadouts = { parkingLot: ["nope", "flashMeadow", 7], nowhere: ["flashMeadow"], canal: "x" };
    raw.meta.cultivarRuns = { flashMeadow: -3, heavyCanopy: 2.9, nope: 4 };
    raw.meta.challenges = { rootbound: "yes", hardpan: true };
    raw.meta.seen = { organisms: { grass: 1, moss: true }, animals: null };
    raw.run.challenge = "notAnAttempt";
    // A site set aside with no attempt in progress is not kept.
    raw.parked = JSON.parse(serialize(state)).run;
    const loaded = deserialize(JSON.stringify(raw), 0);
    expect(loaded.meta.loadouts).toEqual({ parkingLot: ["flashMeadow"] });
    expect(loaded.meta.cultivarRuns.flashMeadow).toBe(0);
    expect(loaded.meta.cultivarRuns.heavyCanopy).toBe(2);
    expect(loaded.meta.challenges.rootbound).toBe(false);
    expect(loaded.meta.challenges.hardpan).toBe(true);
    expect(loaded.meta.seen.organisms.grass).toBe(false);
    expect(loaded.meta.seen.organisms.moss).toBe(true);
    expect(loaded.meta.seen.animals.bees).toBe(false);
    expect(loaded.run.challenge).toBeNull();
    expect(loaded.parked).toBeNull();
  });

  it("loads a save from before any of it existed", () => {
    const state = veteran();
    const raw = JSON.parse(serialize(state)) as { meta: Record<string, unknown>; run: Record<string, unknown>; parked?: unknown };
    delete raw.meta.loadouts;
    delete raw.meta.cultivarRuns;
    delete raw.meta.challenges;
    delete raw.meta.seen;
    delete raw.run.challenge;
    delete raw.parked;
    const loaded = deserialize(JSON.stringify(raw), 0);
    expect(loaded.meta.loadouts).toEqual({});
    expect(loaded.meta.cultivarRuns.flashMeadow).toBe(0);
    expect(loaded.meta.challenges.rootbound).toBe(false);
    expect(loaded.meta.seen.cultivars.flashMeadow).toBe(false);
    expect(loaded.run.challenge).toBeNull();
    expect(loaded.parked).toBeNull();
  });
});
