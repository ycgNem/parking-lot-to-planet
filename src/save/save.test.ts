import { describe, expect, it } from "vitest";
import { D, formatNumber } from "../core/num";
import { BALANCE } from "../data/balance";
import { SITES } from "../data/content";
import { assignHabitat, sweep } from "../sim/actions";
import { createGame, SAVE_VERSION } from "../sim/state";
import { advance } from "../sim/step";
import {
  applyOffline,
  BACKUP_KEY,
  deserialize,
  exportSave,
  importSave,
  loadGame,
  MIGRATIONS,
  SAVE_KEY,
  saveGame,
  serialize,
  simulateAway,
  type SaveStore,
} from "./save";

function memoryStore(): SaveStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  };
}

function played() {
  const state = createGame(42, 1000);
  sweep(state, 500);
  assignHabitat(state, 0, "meadow");
  state.run.organisms.grass = 30;
  state.run.biomass = D("1.5e40");
  state.meta.seedsTotal = D(12);
  advance(state, 120);
  return state;
}

describe("save", () => {
  it("round-trips a played game exactly", () => {
    const state = played();
    const copy = deserialize(serialize(state), 1000);
    expect(serialize(copy)).toBe(serialize(state));
    expect(copy.run.biomass.gt("1e40")).toBe(true);
    expect(copy.run.patches[0]?.habitat).toBe("meadow");
  });

  it("round-trips through the export string", () => {
    const state = played();
    const copy = importSave(exportSave(state), 1000);
    expect(serialize(copy)).toBe(serialize(state));
  });

  it("fills in fields a save does not have yet", () => {
    const raw = JSON.parse(serialize(played())) as Record<string, Record<string, unknown>>;
    delete raw.settings!.reducedMotion;
    delete raw.meta!.arrivalsClaimed;
    const state = deserialize(JSON.stringify(raw), 0);
    expect(state.settings.reducedMotion).toBe(false);
    expect(state.meta.arrivalsClaimed).toBe(0);
  });

  it("loads a save made before an organism existed", () => {
    const raw = JSON.parse(serialize(played())) as { run: { organisms: Record<string, unknown>; functions: Record<string, unknown> } };
    delete raw.run.organisms.trees;
    delete raw.run.functions.canopy;
    const state = deserialize(JSON.stringify(raw), 0);
    expect(state.run.organisms.trees).toBe(0);
    expect(state.run.functions.canopy).toBe(false);
    expect(() => advance(state, 60)).not.toThrow();
  });

  it("repairs wrong types instead of crashing later", () => {
    const broken = [
      { version: SAVE_VERSION },
      { version: SAVE_VERSION, meta: { seeds: 5, ledger: null, seedBank: "yes" } },
      { version: SAVE_VERSION, run: { siteId: "moon", patches: [null, { open: "true", habitat: "lava" }], organisms: { grass: -4 } } },
      { version: SAVE_VERSION, run: { biomass: "lots", buffs: [{ kind: "curse" }], arrival: { id: "ufo" }, tended: 99 } },
      { version: SAVE_VERSION, rng: null, settings: { sfxVolume: 40, notation: 3 }, lastTick: "now" },
    ];
    for (const raw of broken) {
      const state = deserialize(JSON.stringify(raw), 1234);
      expect(state.run.siteId).toBe("parkingLot");
      expect(state.meta.seeds.toNumber()).toBe(0);
      expect(state.meta.ledger).toEqual([]);
      expect(state.run.organisms.grass).toBe(0);
      expect(state.run.patches).toHaveLength(6);
      expect(state.settings.sfxVolume).toBeLessThanOrEqual(1);
      expect(state.lastTick).toBe(1234);
      expect(() => advance(state, 60)).not.toThrow();
      // A repaired save is a normal save from then on.
      expect(serialize(deserialize(serialize(state), 1234))).toBe(serialize(state));
    }
  });

  it("rejects things that are not saves and saves from the future", () => {
    expect(() => deserialize("{}", 0)).toThrow();
    expect(() => deserialize(JSON.stringify({ version: SAVE_VERSION + 1 }), 0)).toThrow(/newer/);
  });

  it("migrates a first-slice save (version 1)", () => {
    type Raw = {
      version: number;
      meta: Record<string, unknown>;
      run: { patches: Record<string, unknown>[]; draft: unknown } & Record<string, unknown>;
    };
    const raw = JSON.parse(serialize(played())) as Raw;
    // Take away everything version 1 did not have.
    raw.version = 1;
    delete raw.meta.achievements;
    delete raw.run.animals;
    delete raw.run.settled;
    for (const patch of raw.run.patches) {
      delete patch.toxin;
      delete patch.toxinMax;
    }
    raw.run.draft = { offers: ["deepRootGrass", "notACultivar"], picks: 2 };

    const state = deserialize(JSON.stringify(raw), 0);
    expect(state.version).toBe(SAVE_VERSION);
    expect(state.run.organisms.grass).toBe(30);
    expect(state.run.patches[0]).toMatchObject({ habitat: "meadow", toxin: 0, toxinMax: 0 });
    expect(state.run.animals.bees).toBe(0);
    expect(state.run.settled).toEqual([]);
    expect(state.run.draft).toEqual({ offers: ["deepRootGrass"], picks: 2, rerolls: 0 });
    expect(state.meta.achievements.firstGreen).toBe(false);
    // What the old save had already done is recognised the first time the game runs.
    advance(state, 1);
    expect(state.meta.achievements.firstGreen).toBe(true);
    expect(serialize(deserialize(serialize(state), 0))).toBe(serialize(state));
  });

  it("turns the tutorial on for a version 3 save still on its first site, and off for one past it", () => {
    const fresh = JSON.parse(serialize(played())) as { version: number; meta: Record<string, unknown>; settings: Record<string, unknown> };
    fresh.version = 3;
    delete fresh.settings.tutorial;
    fresh.meta.handovers = 0;
    expect(deserialize(JSON.stringify(fresh), 0).settings.tutorial).toEqual({ show: true, done: [] });
    fresh.meta.handovers = 4;
    expect(deserialize(JSON.stringify(fresh), 0).settings.tutorial).toEqual({ show: false, done: [] });
  });

  it("keeps the tutorial's progress, and repairs it", () => {
    const state = played();
    state.settings.tutorial = { show: false, done: ["sweep", "meadow"] };
    expect(deserialize(serialize(state), 0).settings.tutorial).toEqual({ show: false, done: ["sweep", "meadow"] });
    const raw = JSON.parse(serialize(state)) as { settings: Record<string, unknown> };
    raw.settings.tutorial = { show: "yes", done: ["sweep", "sweep", 4, "<script>", null] };
    expect(deserialize(JSON.stringify(raw), 0).settings.tutorial).toEqual({ show: true, done: ["sweep"] });
  });

  it("has a migration for every earlier version, and refuses a version without one", () => {
    for (let version = 1; version < SAVE_VERSION; version++) expect(MIGRATIONS[version], String(version)).toBeTypeOf("function");
    expect(() => deserialize(JSON.stringify({ version: 0 }), 0)).toThrow(/migration/);
  });

  it("keeps animals, nests and achievements", () => {
    const state = played();
    state.run.animals.bees = 7.25;
    state.run.settled = ["frogs"];
    state.meta.achievements.thousand = true;
    const copy = deserialize(serialize(state), 1000);
    expect(copy.run.animals.bees).toBe(7.25);
    expect(copy.run.settled).toEqual(["frogs"]);
    expect(copy.meta.achievements.thousand).toBe(true);
    expect(serialize(copy)).toBe(serialize(state));
  });

  it("repairs broken animal and contamination fields", () => {
    const raw = JSON.parse(serialize(played())) as {
      run: { siteId: string; animals: unknown; settled: unknown; patches: Record<string, unknown>[] };
    };
    raw.run.siteId = "brownfield";
    raw.run.animals = { bees: -3, fox: "many" };
    raw.run.settled = ["dragon", "owl", "owl"];
    raw.run.patches[1]!.toxin = "lots";
    const state = deserialize(JSON.stringify(raw), 0);
    expect(state.run.animals.bees).toBe(0);
    expect(state.run.animals.fox).toBe(0);
    expect(state.run.settled).toEqual(["owl"]);
    expect(state.run.patches[1]!.toxin).toBe(SITES.brownfield.toxin * BALANCE.toxinGrowth);
    expect(() => advance(state, 60)).not.toThrow();
  });

  it("keeps a backup and recovers from a corrupt save", () => {
    const store = memoryStore();
    const state = played();
    saveGame(store, state, 2000);
    saveGame(store, state, 3000);
    expect(store.data.has(BACKUP_KEY)).toBe(true);
    store.setItem(SAVE_KEY, "not json");
    const loaded = loadGame(store, 4000, 1);
    expect(loaded.recovered).toBe(true);
    expect(loaded.state.run.organisms.grass).toBe(30);
  });

  it("starts a new game when nothing is stored", () => {
    const loaded = loadGame(memoryStore(), 0, 5);
    expect(loaded.state.run.siteId).toBe("parkingLot");
    expect(loaded.recovered).toBe(false);
  });
});

describe("offline progress", () => {
  it("ignores short gaps", () => {
    const state = played();
    expect(applyOffline(state, state.lastTick + 2000)).toBeNull();
  });

  it("grows the site and reports it", () => {
    const state = played();
    const before = state.run.totalBiomass;
    const report = applyOffline(state, state.lastTick + 3600_000);
    expect(report?.seconds).toBe(3600);
    expect(report?.capped).toBe(false);
    expect(state.run.totalBiomass.gt(before)).toBe(true);
  });

  it("caps at the offline limit", () => {
    const state = played();
    const report = applyOffline(state, state.lastTick + 100 * 3600_000);
    expect(report?.capped).toBe(true);
    expect(report?.seconds).toBe(8 * 3600);
  });
});

describe("a hidden tab", () => {
  it("gets the same limit as closing the page", () => {
    const state = played();
    const report = simulateAway(state, 72 * 3600);
    expect(report.capped).toBe(true);
    expect(report.seconds).toBe(8 * 3600);
    expect(state.run.time).toBeCloseTo(120 + 8 * 3600, 3);
  });
});

describe("formatNumber", () => {
  it("covers small, suffixed and scientific ranges", () => {
    expect(formatNumber(0)).toBe("0");
    expect(formatNumber(1.5)).toBe("1.5");
    expect(formatNumber(999)).toBe("999");
    expect(formatNumber(1234)).toBe("1.23K");
    expect(formatNumber(4.56e7)).toBe("45.6M");
    expect(formatNumber(999999)).toBe("1.00M");
    expect(formatNumber(D("1.5e40"))).toBe("1.50e40");
    expect(formatNumber(1234, "scientific")).toBe("1.23e3");
  });
});
