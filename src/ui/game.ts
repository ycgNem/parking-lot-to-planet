import { formatNumber, type Decimal } from "../core/num";
import { BALANCE } from "../data/balance";
import {
  CHALLENGES,
  ACHIEVEMENTS,
  ANIMALS,
  ARRIVALS,
  FUNCTIONS,
  HABITATS,
  ORGANISMS,
  PERKS,
  REGIONS,
  ROLES,
  SEED_UPGRADES,
  SITES,
} from "../data/content";
import type {
  ChallengeId,
  CultivarId,
  HabitatId,
  OrganismId,
  PerkId,
  RegionId,
  SeedUpgradeId,
  SiteId,
} from "../data/types";
import {
  applyOffline,
  exportSave,
  importSave,
  saveGame,
  simulateAway,
  wipeSave,
  type OfflineReport,
  type SaveStore,
} from "../save/save";
import {
  assignHabitat,
  buyOrganism,
  buyPerk,
  buySeedUpgrade,
  chooseCultivars,
  claimArrival,
  connectWatershed,
  handover,
  rerollDraft,
  savePlan,
  setHeirloom,
  setTended,
  sweep,
  upgradeSoil,
  type AssignResult,
  type ClaimResult,
  beginChallenge,
  leaveChallenge,
  restartChallenge,
  toggleLoadout,
} from "../sim/actions";
import { litChains } from "../sim/foodweb";
import { computeRates, type Env, type Rates } from "../sim/rates";
import { createGame, type GameState } from "../sim/state";
import { step } from "../sim/step";
import type { AudioPlayer } from "./audio";
import { arrivalRect, GROUND_Y, patchAt, patchCentre, SCENE_W } from "./layout";
import type { Scene } from "./scene";
import { claimText } from "./text";

export type BuyAmount = 1 | 10 | "max";
export type Tone = "good" | "warn" | "info";

export interface GameHooks {
  toast(text: string, tone: Tone): void;
  /** A number floating up from a point in the scene (logical pixels). */
  float(text: string, x: number, y: number): void;
  /** The run was replaced (handover, import, reset): rebuild anything keyed to it. */
  runChanged(): void;
}

/** Owns the live state and turns player intent into simulation calls plus feedback. */
export class Game {
  rates: Rates;
  readonly env: Env = { active: true };
  selected: number | null = null;
  buyAmount: BuyAmount = 1;
  scene: Scene | null = null;
  private sweepCarry = 0;
  /** Sweep units the broom can still do right now; refills at `sweepMaxPerSecond`. */
  private sweepBudget: number = BALANCE.sweepMaxPerSecond;
  private sweepBudgetAt = 0;
  /** Whole food chains on the run being watched, to notice a new one. */
  private chainsLit = 0;
  private chainsSite: GameState["run"] | null = null;

  constructor(
    public state: GameState,
    private readonly store: SaveStore,
    readonly audio: AudioPlayer,
    private readonly hooks: GameHooks,
  ) {
    this.rates = computeRates(state, this.env);
    this.applySettings();
    this.selectWaiting();
  }

  /** Selects an open patch that still has no habitat, so the choice is on screen without a click. */
  private selectWaiting(): void {
    const waiting = this.state.run.patches.findIndex((patch) => patch.open && !patch.habitat);
    this.selected = waiting >= 0 ? waiting : null;
  }

  get notation() {
    return this.state.settings.notation;
  }

  fmt(value: Decimal | number): string {
    return formatNumber(value, this.notation);
  }

  refresh(): void {
    this.rates = computeRates(this.state, this.env);
  }

  // --------------------------------------------------------------- time

  tick(dt: number): void {
    const events = step(this.state, dt, this.env);
    for (const index of events.patchesOpened) this.patchOpened(index, "Roots broke through");
    for (const id of events.functionsEarned) {
      const def = FUNCTIONS[id];
      this.hooks.toast(`${def.name} online: ${def.blurb}`, "good");
      this.scene?.celebrate();
      this.audio.play("function");
    }
    if (events.arrivalSpawned) {
      this.audio.play("arrival", { volume: 0.7 });
      this.hooks.toast(`${ARRIVALS[events.arrivalSpawned].name}! Click it in the scene.`, "info");
    }
    if (events.arrivalCaught) this.claimed(events.arrivalCaught, SCENE_W / 2, 40, "Caught for you. ");
    for (const index of events.patchesCleaned) {
      this.audio.play("soil", { rate: 1.3 });
      this.scene?.burst(this.centre(index), GROUND_Y + 12, "spark", 24);
      this.hooks.toast(`Patch ${index + 1} is clean. Its soil can be improved now.`, "good");
    }
    for (const id of events.animalsArrived) {
      const def = ANIMALS[id];
      this.audio.play("animal", { rate: 0.9 + Math.random() * 0.3 });
      this.hooks.toast(`${def.name} arrived: ${ROLES[def.role].name}. ${def.blurb}`, "good");
    }
    if (events.achievementsEarned.length > 0) {
      this.audio.play("achievement");
      const names = events.achievementsEarned.map((id) => ACHIEVEMENTS[id].name);
      this.hooks.toast(
        names.length === 1 ? `Achievement: ${names[0]}` : `${names.length} achievements: ${names.slice(0, 3).join(", ")}${names.length > 3 ? " and more" : ""}`,
        "good",
      );
    }
    if (events.challengeWon) {
      const won = CHALLENGES[events.challengeWon];
      this.scene?.celebrate();
      this.audio.play("handover", { rate: 1.15 });
      this.hooks.toast(`Hard Ground won: ${won.name}. ${won.rewardText}`, "good");
      this.save();
    }
    if (events.handedOver) {
      const { siteId, seeds, next } = events.handedOver;
      this.audio.play("handover", { volume: 0.6 });
      this.selectWaiting();
      this.hooks.toast(
        `Stewards handed over the ${SITES[siteId].name}: +${this.fmt(seeds)} Seeds. Next: ${SITES[next].name}`,
        "good",
      );
      this.save();
      this.hooks.runChanged();
    }
    // A food chain completing is a big moment, like a Function coming online.
    const chains = litChains(this.state.run).length;
    if (chains > this.chainsLit && this.chainsSite === this.state.run) {
      this.scene?.celebrate();
      this.audio.play("function", { rate: 1.2 });
    }
    this.chainsLit = chains;
    this.chainsSite = this.state.run;
    this.refresh();
  }

  /** Scene x of the middle of a patch on the current site. */
  private centre(index: number): number {
    return patchCentre(index, this.state.run.patches.length);
  }

  /** The tab was hidden or stalled: simulate the gap as time away, with the same limit as closing the page. */
  catchUp(seconds: number): OfflineReport {
    const report = simulateAway(this.state, seconds);
    this.refresh();
    return report;
  }

  applyOffline(now: number): OfflineReport | null {
    const report = applyOffline(this.state, now);
    this.refresh();
    return report;
  }

  // ------------------------------------------------------------ actions

  buy(id: OrganismId): void {
    const bought = buyOrganism(this.state, id, this.buyAmount);
    if (bought <= 0) return;
    this.audio.play("buy", { rate: 0.9 + Math.random() * 0.25 });
    const habitat = ORGANISMS[id].habitat;
    const patches = this.state.run.patches
      .map((patch, index) => ({ patch, index }))
      .filter(({ patch }) => patch.open && (habitat ? patch.habitat === habitat : patch.habitat !== null));
    const spot = patches[Math.floor(Math.random() * patches.length)];
    if (spot) {
      const x = this.centre(spot.index);
      this.scene?.burst(x, GROUND_Y - 6, "leaf", Math.min(24, 6 + bought * 2));
      this.hooks.float(`+${bought} ${ORGANISMS[id].name}`, x, GROUND_Y - 24);
    }
    this.refresh();
  }

  assign(index: number, habitat: HabitatId): AssignResult {
    const result = assignHabitat(this.state, index, habitat);
    if (result === "ok") {
      this.audio.play("soil", { rate: 0.8 });
      this.scene?.burst(this.centre(index), GROUND_Y - 4, "leaf", 16);
      this.hooks.toast(`Patch ${index + 1} is now a ${HABITATS[habitat].name}`, "info");
      this.refresh();
    }
    return result;
  }

  levelSoil(index: number): void {
    if (!upgradeSoil(this.state, index)) return;
    this.audio.play("soil");
    this.scene?.burst(this.centre(index), GROUND_Y + 10, "spark", 18);
    this.hooks.float("Soil +1", this.centre(index), GROUND_Y + 4);
    this.refresh();
  }

  toggleTend(index: number): void {
    setTended(this.state, this.state.run.tended === index ? null : index);
    this.refresh();
  }

  /** A drag of `distance` logical pixels across the scene at (x, y). */
  sweepDrag(x: number, y: number, distance: number, speed: number): void {
    this.sweepCarry = Math.min(this.sweepCarry + distance / BALANCE.sweepPixelsPerUnit, BALANCE.sweepMaxPerSecond);
    const units = Math.floor(this.sweepCarry);
    if (units <= 0) return;
    this.sweepCarry -= units;
    this.sweepUnits(x, y, units, speed);
  }

  /** A single click on the scene counts as one stroke. */
  sweepClick(x: number, y: number): void {
    this.sweepUnits(x, y, 1, 0);
  }

  /** Takes up to `wanted` units from the broom's budget, so frantic scrubbing is no better than steady sweeping. */
  private takeSweepBudget(wanted: number): number {
    const now = performance.now() / 1000;
    const max = BALANCE.sweepMaxPerSecond;
    this.sweepBudget = Math.min(max, this.sweepBudget + (now - this.sweepBudgetAt) * max);
    this.sweepBudgetAt = now;
    const units = Math.min(wanted, Math.floor(this.sweepBudget));
    this.sweepBudget -= units;
    return units;
  }

  private sweepUnits(x: number, y: number, wanted: number, speed: number): void {
    if (this.rates.mods.mult("sweepPower") <= 0) return;
    // Nothing left under pavement: there is nothing to sweep.
    if (this.state.run.patches.every((patch) => patch.open)) return;
    const units = this.takeSweepBudget(wanted);
    if (units <= 0) return;
    const result = sweep(this.state, units);
    const dustX = result.opened !== null ? this.centre(result.opened) : x;
    this.scene?.burst(dustX, Math.min(y, GROUND_Y - 2), "dust", 2 + Math.min(6, units * 2));
    this.audio.play("sweep", { rate: 0.85 + Math.min(0.6, speed / 900), volume: 0.5, minGap: 0.16 });
    if (result.gained.gt(0)) this.hooks.float(`+${this.fmt(result.gained)}`, x, y - 6);
    if (result.opened !== null) this.patchOpened(result.opened, "Cleared");
    this.refresh();
  }

  private patchOpened(index: number, how: string): void {
    this.audio.play("crack");
    this.scene?.burst(this.centre(index), GROUND_Y - 4, "dust", 40);
    this.hooks.toast(`${how}: patch ${index + 1} is open. Choose its habitat.`, "good");
    if (this.selected === null || !this.state.run.patches[this.selected]?.habitat) this.selected = index;
  }

  /** Tries to claim the Arrival at a scene point. Returns true if the click was used. */
  claimAt(x: number, y: number): boolean {
    const run = this.state.run;
    if (!run.arrival) return false;
    const rect = arrivalRect(run.arrival, run.time);
    const pad = 6;
    if (x < rect.x - pad || x > rect.x + rect.w + pad || y < rect.y - pad || y > rect.y + rect.h + pad) return false;
    const under = patchAt(rect.x + rect.w / 2, run.patches.length);
    const result = claimArrival(this.state, under, this.env);
    if (!result) return false;
    this.claimed(result, rect.x + rect.w / 2, rect.y + rect.h / 2, "");
    this.refresh();
    return true;
  }

  /** Feedback for an Arrival that was claimed at a scene point, by the player or for them. */
  private claimed(result: ClaimResult, x: number, y: number, prefix: string): void {
    this.scene?.burst(x, y, "spark", 30);
    if (result.id === "seedDrift") {
      this.audio.play("arrival");
      this.hooks.float(`+${this.fmt(result.biomass)}`, x, y);
    } else if (result.id === "rainstorm") this.audio.play("rain", { volume: 0.8 });
    else if (result.id === "pollinatorSwarm") this.audio.play("arrival", { rate: 1.3 });
    else this.audio.play("animal");
    this.hooks.toast(prefix + claimText(result, (value) => this.fmt(value)), "good");
  }

  handOver(next: SiteId): Decimal | null {
    const from = SITES[this.state.run.siteId].name;
    const seeds = handover(this.state, next);
    if (!seeds) return null;
    this.audio.play("handover");
    this.selectWaiting();
    this.hooks.toast(`${from} handed to stewardship. +${this.fmt(seeds)} Seeds`, "good");
    this.refresh();
    this.save();
    this.hooks.runChanged();
    return seeds;
  }

  draft(picks: CultivarId[]): boolean {
    const ok = chooseCultivars(this.state, picks);
    if (ok) {
      this.audio.play("soil", { rate: 1.2 });
      this.refresh();
    }
    return ok;
  }

  /** Redraws the cultivar offer, if the run has a redraw left. */
  reroll(): boolean {
    if (!rerollDraft(this.state)) return false;
    this.audio.play("buy", { rate: 0.8 });
    return true;
  }

  buyUpgrade(id: SeedUpgradeId): void {
    if (!buySeedUpgrade(this.state, id)) return;
    this.audio.play("soil", { rate: 1.1 });
    this.hooks.toast(`${SEED_UPGRADES[id].name} added to the Seed Bank`, "good");
    this.refresh();
  }

  // -------------------------------------------- Seed Vault and Hard Ground

  loadout(siteId: SiteId, id: CultivarId): boolean {
    if (!toggleLoadout(this.state, siteId, id)) return false;
    this.audio.play("buy", { rate: 1.1 });
    return true;
  }

  /** Sets the site aside and begins a Hard Ground attempt. */
  beginAttempt(id: ChallengeId): boolean {
    const from = SITES[this.state.run.siteId].name;
    if (!beginChallenge(this.state, id)) return false;
    this.audio.play("handover", { rate: 0.85 });
    this.selectWaiting();
    this.hooks.toast(`Hard Ground: ${CHALLENGES[id].name}. The ${from} waits as you left it.`, "info");
    this.refresh();
    this.save();
    this.hooks.runChanged();
    return true;
  }

  restartAttempt(): boolean {
    if (!restartChallenge(this.state)) return false;
    this.selectWaiting();
    this.refresh();
    this.save();
    this.hooks.runChanged();
    return true;
  }

  leaveAttempt(): boolean {
    if (!leaveChallenge(this.state)) return false;
    this.audio.play("soil", { rate: 0.9 });
    this.selectWaiting();
    this.hooks.toast(`Back at the ${SITES[this.state.run.siteId].name}, as you left it.`, "info");
    this.refresh();
    this.save();
    this.hooks.runChanged();
    return true;
  }

  // ---------------------------------------------------------- watershed

  /** Whether the Stewards are running the site: they hand it over and draft without being asked. */
  get stewardsActive(): boolean {
    return this.rates.mods.param("autoHandover") > 0 && this.state.meta.automation.handoverOn;
  }

  connect(next: RegionId): number | null {
    const links = connectWatershed(this.state, next);
    if (links === null) return null;
    this.audio.play("handover", { rate: 0.75 });
    this.audio.play("function", { rate: 0.8 });
    this.selectWaiting();
    this.hooks.toast(`Watershed connected: +${links} Links. A new one begins at the ${SITES[REGIONS[next].root].name}.`, "good");
    this.refresh();
    this.save();
    this.hooks.runChanged();
    return links;
  }

  buildCorridor(id: PerkId): boolean {
    if (!buyPerk(this.state, id)) return false;
    this.audio.play("function", { rate: 1.1 });
    this.hooks.toast(`Corridor built: ${PERKS[id].name}`, "good");
    this.refresh();
    return true;
  }

  heirloom(id: CultivarId | null): boolean {
    return setHeirloom(this.state, id);
  }

  /** Makes the layout as it stands this site type's plan. */
  rememberLayout(): void {
    savePlan(this.state);
    this.audio.play("soil", { rate: 1.2 });
    this.hooks.toast(`Layout saved as the plan for every ${SITES[this.state.run.siteId].name}`, "info");
  }

  // ----------------------------------------------------------- settings

  applySettings(): void {
    const settings = this.state.settings;
    this.audio.setVolumes(settings.sfxVolume, settings.musicVolume);
    document.documentElement.classList.toggle("reduced-motion", settings.reducedMotion);
  }

  // --------------------------------------------------------------- save

  save(): void {
    try {
      saveGame(this.store, this.state, Date.now());
    } catch {
      this.hooks.toast("Could not save: browser storage is unavailable", "warn");
    }
  }

  exportString(): string {
    this.state.lastTick = Date.now();
    return exportSave(this.state);
  }

  importString(text: string): boolean {
    try {
      this.state = importSave(text, Date.now());
    } catch {
      return false;
    }
    this.afterReplace();
    return true;
  }

  hardReset(): void {
    wipeSave(this.store);
    this.state = createGame(Math.floor(Math.random() * 2 ** 31), Date.now());
    this.afterReplace();
  }

  private afterReplace(): void {
    this.selectWaiting();
    this.applySettings();
    this.refresh();
    this.save();
    this.hooks.runChanged();
  }
}
