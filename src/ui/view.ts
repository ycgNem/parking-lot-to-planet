import { formatDuration, formatPercent } from "../core/num";
import { BALANCE } from "../data/balance";
import {
  CHALLENGES, CHAINS, CULTIVARS, FUNCTIONS, HABITATS, ORGANISMS, SITES } from "../data/content";
import {
  ACHIEVEMENT_IDS,
  FUNCTION_IDS,
  ORGANISM_IDS,
  type FunctionId,
  type HabitatId,
  type OrganismId,
} from "../data/types";
import {
  challengeStatus,
  canAssign,
  canConnect,
  canHandover,
  maxAffordable,
  organismCost,
  plantBlocker,
  regionHabitats,
  soilBlocker,
  soilCost,
} from "../sim/actions";
import { litChains } from "../sim/foodweb";
import { achievementCount, restoredSiteTypes } from "../sim/modifiers";
import { maturityFactor } from "../sim/rates";
import { bannedHabitats, organismGrows, organismUnlocked, type Patch } from "../sim/state";
import { requirementProgress } from "../sim/step";
import { el, icon, setAttr, setClass, setHidden, setText } from "./dom";

/** Room kept under the scene for the patch panel: the habitat picker and the patch strip. */
const PATCH_PANEL_ROOM = 262;

/** Things on the page the tutorial can point at. */
export type Anchor = "biomass" | "functions" | "handover" | "strip" | `shop:${OrganismId}` | `habitat:${HabitatId}`;
import type { BuyAmount, Game, Tone } from "./game";
import { patchAt, SCENE_H, SCENE_W, type Rect } from "./layout";
import type { Modals } from "./modals";
import { bottleneckAdvice, groundName, organismEffect, plantsMissing, requirementLines } from "./text";

interface ShopRow {
  row: HTMLButtonElement;
  count: HTMLElement;
  effect: HTMLElement;
  cost: HTMLElement;
  amount: HTMLElement;
}

interface FunctionRow {
  row: HTMLElement;
  /** Holds one line per thing still to do; rebuilt when `signature` changes. */
  reqs: HTMLElement;
  signature: string;
}

/** Builds the whole page once and returns functions that keep it in sync with the game. */
export class View {
  readonly canvas: HTMLCanvasElement;
  private readonly sceneWrap: HTMLElement;
  private readonly floats: HTMLElement;
  private readonly toasts: HTMLElement;
  private scale = 3;

  // Left
  private readonly biomass = el("div", { class: "hero-number" });
  private readonly biomassRate = el("div", { class: "hero-rate" });
  private readonly nutrients = el("b");
  private readonly nutrientRate = el("span", { class: "muted" });
  private readonly waterFill = el("div", { class: "bar-fill water" });
  private readonly waterText = el("span");
  private readonly waterRate = el("span", { class: "muted" });
  private readonly adviceBox = el("div", { class: "advice" });
  private readonly adviceTitle = el("b");
  private readonly adviceText = el("span");
  private readonly chips = el("div", { class: "chips" });
  private readonly functionRows = new Map<FunctionId, FunctionRow>();

  // Top
  private readonly siteName = el("b");
  private readonly siteRule = el("span", { class: "muted" });
  private readonly runTime = el("span", { class: "muted" });
  private readonly seedsChip = el("span", { class: "seeds-chip" });
  private readonly handoverButton: HTMLButtonElement;
  private readonly seedBankButton: HTMLButtonElement;
  private readonly ledgerButton: HTMLButtonElement;
  private readonly foodWebButton: HTMLButtonElement;
  private readonly achievementsButton: HTMLButtonElement;
  private readonly watershedButton: HTMLButtonElement;
  private readonly automationButton: HTMLButtonElement;
  private readonly hardGroundButton: HTMLButtonElement;
  private readonly linksChip = el("span", { class: "seeds-chip links-chip" });

  // Right
  private readonly shopRows = new Map<OrganismId, ShopRow>();
  private readonly teaser = el("div", { class: "shop-teaser muted" });
  private readonly amountButtons = new Map<BuyAmount, HTMLButtonElement>();

  // Patch panel: the selected patch above, a card for every patch below.
  private readonly patchPanel = el("section", { class: "panel patch-panel" });
  private readonly patchDetail = el("div", { class: "patch-detail" });
  private readonly patchStrip = el("div", { class: "patch-strip" });
  private patchSignature = "";
  private patchLive: (() => void) | null = null;
  private stripSignature = "";
  private stripLive: (() => void) | null = null;

  private readonly layoutEl: HTMLElement;
  private readonly heroEl: HTMLElement;
  private readonly functionsHead = el("h3", { text: "Ecosystem Functions" });

  private chipSignature = "";
  private sweepFloat = { at: 0 };

  constructor(
    root: HTMLElement,
    private readonly game: Game,
    private readonly modals: Modals,
  ) {
    this.canvas = el("canvas", { class: "scene" });
    this.floats = el("div", { class: "floats" });
    this.sceneWrap = el("div", { class: "scene-wrap" }, this.canvas, this.floats);
    this.toasts = el("div", { class: "toasts" });

    this.handoverButton = el("button", {
      class: "btn",
      text: "Handover",
      title: "Hand the finished site over for Seeds and start the next one. Opens once the site is Self-sustaining.",
      onclick: () => modals.showHandover(),
    });
    this.seedBankButton = el("button", {
      class: "btn",
      text: "Seed Bank",
      title: "Spend Seeds on permanent upgrades that change the rules of every run.",
      onclick: () => modals.showSeedBank(),
    });
    this.ledgerButton = el("button", {
      class: "btn",
      text: "Ledger",
      title: "Every site you have handed over, and the permanent bonus each one gives.",
      onclick: () => modals.showLedger(),
    });

    this.watershedButton = el("button", {
      class: "btn",
      text: "Watershed",
      title: "Join the five kinds of site into one Watershed for Links, and build corridors with them.",
      onclick: () => modals.showWatershed(),
    });
    this.automationButton = el("button", {
      class: "btn",
      text: "Automation",
      title: "What plants itself, what is laid out, levelled and handed over for you, and the rules each follows.",
      onclick: () => modals.showAutomation(),
    });

    this.hardGroundButton = el("button", {
      class: "btn",
      text: "Hard Ground",
      title: "Kinds of site replayed from nothing under one hard rule. Each one won changes a rule for good.",
      onclick: () => modals.showHardGround(),
    });

    this.foodWebButton = el("button", {
      class: "btn",
      text: "Food Web",
      title: "The animals that have arrived, the roles they fill, and the chains those roles make.",
      onclick: () => modals.showFoodWeb(),
    });
    this.achievementsButton = el("button", {
      class: "btn",
      title: "Achievements, and the Codex of everything you have met. Every 10 achievements double all Biomass.",
      onclick: () => modals.showAchievements(),
    });

    const top = el(
      "header",
      { class: "topbar" },
      el("div", { class: "top-site" }, this.siteName, this.siteRule, this.runTime),
      el(
        "div",
        { class: "row" },
        this.seedsChip,
        this.linksChip,
        this.handoverButton,
        this.seedBankButton,
        this.ledgerButton,
        this.watershedButton,
        this.automationButton,
        this.hardGroundButton,
        this.foodWebButton,
        this.achievementsButton,
        el("button", {
          class: "btn",
          text: "Breakdown",
          title: "Where every number comes from: each plant, each multiplier, each limit.",
          onclick: () => modals.showBreakdown(),
        }),
        el("button", { class: "btn", text: "Settings", onclick: () => modals.showSettings() }),
      ),
    );

    this.heroEl = el(
      "div",
      { class: "hero", title: "Everything alive on the site. Plants make it; you spend it on more plants." },
      el("div", { class: "hero-label" }, icon("icons/res_biomass.png", 32), el("span", { text: "Biomass" })),
      this.biomass,
      this.biomassRate,
    );
    this.patchPanel.append(this.patchDetail, this.patchStrip);
    this.layoutEl = el(
      "main",
      { class: "layout" },
      this.buildLeft(),
      el("div", { class: "center" }, this.sceneWrap, this.patchPanel),
      this.buildRight(),
    );
    root.replaceChildren(top, this.layoutEl, this.toasts);

    this.bindScene();
    window.addEventListener("resize", () => this.fitScene());
    // The top bar wraps onto a second line late in the game, which changes the room left for the scene.
    if (typeof ResizeObserver !== "undefined") new ResizeObserver(() => this.fitScene()).observe(this.layoutEl);
    this.fitScene();
  }

  // ----------------------------------------------------------------- left

  private buildLeft(): HTMLElement {
    const functions = el("div", { class: "functions" });
    for (const id of FUNCTION_IDS) {
      const def = FUNCTIONS[id];
      const reqs = el("div", { class: "reqs" });
      const row = el(
        "div",
        { class: "function", title: `${def.name}: ${def.blurb}. Once earned it stays for the rest of the run.` },
        icon(`icons/fn_${id === "selfSustaining" ? "self_sustaining" : id}.png`, 32),
        el(
          "div",
          { class: "grow" },
          el("div", { class: "function-head" }, el("b", { text: def.name }), el("span", { class: "up", text: def.blurb })),
          reqs,
        ),
      );
      functions.append(row);
      this.functionRows.set(id, { row, reqs, signature: "" });
    }

    this.adviceBox.append(this.adviceTitle, this.adviceText);
    return el(
      "aside",
      { class: "panel left" },
      this.heroEl,
      el(
        "div",
        {
          class: "resource",
          title: "Made when Fungi break down the litter plants drop. Spent on soil, which doubles a patch each level.",
        },
        icon("icons/res_nutrients.png", 32),
        el("div", { class: "grow" }, el("span", { class: "muted", text: "Nutrients" }), this.nutrients),
        this.nutrientRate,
      ),
      el(
        "div",
        {
          class: "resource",
          title: "Rain and Reeds fill the ground; thirsty plants drink it. When it runs dry, thirsty plants slow down but never die.",
        },
        icon("icons/res_water.png", 32),
        el(
          "div",
          { class: "grow" },
          el("div", { class: "row between" }, el("span", { class: "muted", text: "Water" }), this.waterText),
          el("div", { class: "bar" }, this.waterFill),
        ),
      ),
      el("div", { class: "resource-foot" }, this.waterRate),
      this.adviceBox,
      this.chips,
      this.functionsHead,
      functions,
    );
  }

  // ---------------------------------------------------------------- right

  private buildRight(): HTMLElement {
    const amounts = el("div", { class: "segmented" });
    for (const amount of [1, 10, "max"] as const) {
      const button = el("button", {
        class: "seg",
        text: amount === "max" ? "Max" : `×${amount}`,
        onclick: () => {
          this.game.buyAmount = amount;
        },
      });
      this.amountButtons.set(amount, button);
      amounts.append(button);
    }
    const list = el("div", { class: "shop" });
    for (const id of ORGANISM_IDS) {
      const def = ORGANISMS[id];
      const count = el("span", { class: "shop-count" });
      const effect = el("span", { class: "shop-effect" });
      const cost = el("b", { class: "shop-cost" });
      const amount = el("span", { class: "shop-amount muted" });
      const row = el(
        "button",
        { class: "shop-row", title: def.blurb, onclick: () => this.game.buy(id) },
        icon(`icons/org_${id}.png`, 48),
        el("div", { class: "grow" }, el("div", { class: "row between" }, el("b", { text: def.name }), count), effect),
        el("div", { class: "shop-price" }, cost, amount),
      );
      list.append(row);
      this.shopRows.set(id, { row, count, effect, cost, amount });
    }
    list.append(this.teaser);
    return el(
      "aside",
      { class: "panel right" },
      el("div", { class: "row between" }, el("h3", { text: "Plant" }), amounts),
      list,
    );
  }

  // ---------------------------------------------------------------- scene

  /**
   * Sizes the scene to the room the layout leaves, keeping enough under it for the patch panel. A
   * whole-number scale keeps every pixel the same size, so it is used unless it would leave a lot of
   * the room empty; then the scale goes up in quarter steps instead.
   */
  private fitScene(): void {
    const center = this.sceneWrap.parentElement;
    if (!center) return;
    const frame = 6;
    const style = getComputedStyle(this.layoutEl);
    const padding = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
    const width = center.clientWidth - frame;
    // Measured from the window, not the layout: on a narrow screen the layout grows with its content.
    const top = this.layoutEl.getBoundingClientRect().top + window.scrollY;
    const height = window.innerHeight - top - padding - PATCH_PANEL_ROOM - frame;
    const fit = Math.min(width / SCENE_W, height / SCENE_H);
    const whole = Math.floor(fit);
    const scale = whole >= 2 && whole / fit >= 0.88 ? whole : Math.floor(fit * 4) / 4;
    this.scale = Math.max(2, scale);
    this.sceneWrap.style.width = `${SCENE_W * this.scale}px`;
    this.sceneWrap.style.height = `${SCENE_H * this.scale}px`;
    this.patchPanel.style.width = `${SCENE_W * this.scale + frame}px`;
  }

  /** Where a rectangle of the scene (in scene pixels) is on the page. */
  sceneBox(rect: Rect): DOMRect {
    const box = this.canvas.getBoundingClientRect();
    const k = box.width / SCENE_W;
    return new DOMRect(box.left + rect.x * k, box.top + rect.y * k, rect.w * k, rect.h * k);
  }

  /** An element the tutorial can point at, or null when it is not on the page right now. */
  anchor(name: Anchor): HTMLElement | null {
    if (name === "biomass") return this.heroEl;
    if (name === "functions") return this.functionsHead;
    if (name === "handover") return this.handoverButton.hidden ? null : this.handoverButton;
    if (name === "strip") return this.patchStrip;
    if (name.startsWith("shop:")) return this.shopRows.get(name.slice(5) as OrganismId)?.row ?? null;
    return this.patchDetail.querySelector<HTMLElement>(`[data-habitat="${name.slice(8)}"]`);
  }

  private toScene(event: PointerEvent): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * SCENE_W,
      y: ((event.clientY - rect.top) / rect.height) * SCENE_H,
    };
  }

  private bindScene(): void {
    let down: { x: number; y: number; moved: number; at: number } | null = null;
    this.canvas.addEventListener("pointerdown", (event) => {
      this.game.audio.unlock();
      // Left button or first finger only: a right-click or second touch is not a sweep.
      if (event.button !== 0 || !event.isPrimary) return;
      const point = this.toScene(event);
      if (this.game.claimAt(point.x, point.y)) return;
      down = { ...point, moved: 0, at: performance.now() };
      this.canvas.setPointerCapture(event.pointerId);
    });
    this.canvas.addEventListener("pointermove", (event) => {
      if (!down || !event.isPrimary) return;
      // The button was let go somewhere we never heard about (a context menu, another window).
      if (event.buttons === 0) {
        down = null;
        return;
      }
      const point = this.toScene(event);
      const distance = Math.hypot(point.x - down.x, point.y - down.y);
      const now = performance.now();
      const speed = distance / Math.max(0.001, (now - down.at) / 1000);
      down.moved += distance;
      down.x = point.x;
      down.y = point.y;
      down.at = now;
      if (down.moved > 3) this.game.sweepDrag(point.x, point.y, distance, speed);
    });
    const release = (event: PointerEvent): void => {
      if (!down || !event.isPrimary) return;
      const wasClick = down.moved <= 3;
      const point = this.toScene(event);
      down = null;
      if (!wasClick) return;
      const index = patchAt(point.x, this.game.state.run.patches.length);
      if (index === null) return;
      this.game.selected = index;
      if (!this.game.state.run.patches[index]?.open) this.game.sweepClick(point.x, point.y);
    };
    this.canvas.addEventListener("pointerup", release);
    for (const type of ["pointercancel", "lostpointercapture"] as const) {
      this.canvas.addEventListener(type, () => {
        down = null;
      });
    }
  }

  /** A short text that floats up from a point in the scene. */
  float(text: string, x: number, y: number): void {
    if (text.startsWith("+") && !text.includes(" ")) {
      // Sweep gains arrive many times a second; show a few, not all.
      const now = performance.now();
      if (now - this.sweepFloat.at < 180) return;
      this.sweepFloat.at = now;
    }
    if (this.floats.childElementCount > 14) this.floats.firstElementChild?.remove();
    const node = el("span", { class: "float", text });
    node.style.left = `${x * this.scale}px`;
    node.style.top = `${y * this.scale}px`;
    node.addEventListener("animationend", () => node.remove());
    this.floats.append(node);
  }

  toast(text: string, tone: Tone): void {
    if (this.toasts.childElementCount > 3) this.toasts.firstElementChild?.remove();
    const node = el("div", { class: `toast ${tone}`, text });
    this.toasts.append(node);
    window.setTimeout(() => node.classList.add("leaving"), 3600);
    window.setTimeout(() => node.remove(), 4200);
  }

  // --------------------------------------------------------------- update

  /** Sync every panel with the game. Called several times a second. */
  update(): void {
    const game = this.game;
    const { state, rates } = game;
    const run = state.run;
    const meta = state.meta;
    const site = SITES[run.siteId];

    // Top bar
    const attempt = run.challenge ? CHALLENGES[run.challenge] : null;
    const status = challengeStatus(state);
    const rule = attempt ? attempt.rule : site.rule;
    setText(this.siteName, attempt ? `${site.name}: ${attempt.name}` : site.name);
    setText(this.siteRule, rule);
    setAttr(this.siteRule, "title", rule);
    setText(
      this.runTime,
      attempt && attempt.par > 0 && status === "running"
        ? `${formatDuration(run.time)} of ${formatDuration(attempt.par)}`
        : formatDuration(run.time),
    );
    setHidden(this.hardGroundButton, meta.watersheds < 1 && !attempt);
    setText(
      this.hardGroundButton,
      status === "won" ? "Hard Ground: won" : status === "late" ? "Hard Ground: out of time" : "Hard Ground",
    );
    setClass(this.hardGroundButton, "btn-green", status === "won");
    setClass(this.hardGroundButton, "pulse", status === "won" || status === "late");
    const prestiged = meta.handovers > 0;
    setHidden(this.seedsChip, !prestiged);
    setText(this.seedsChip, `${game.fmt(meta.seeds)} Seeds`);
    setHidden(this.seedBankButton, !prestiged);
    setHidden(this.ledgerButton, !prestiged);
    setHidden(this.foodWebButton, rates.mods.param("wildlife") <= 0);
    // The Watershed shows itself once the region is most of the way restored.
    const connectable = canConnect(state);
    setHidden(this.watershedButton, attempt !== null || (meta.watersheds <= 0 && restoredSiteTypes(meta).length < 3));
    setClass(this.watershedButton, "pulse", connectable && meta.watersheds <= 0);
    setHidden(this.linksChip, meta.linksTotal <= 0);
    setText(this.linksChip, `${meta.links} ${meta.links === 1 ? "Link" : "Links"}`);
    const mods = rates.mods;
    setHidden(
      this.automationButton,
      mods.param("autoPlant") + mods.param("autoBuy") + mods.param("sitePlans") + mods.param("autoSoil") + mods.param("autoHandover") <= 0,
    );
    setClass(this.automationButton, "btn-green", game.stewardsActive);
    setText(this.achievementsButton, `Almanac ${achievementCount(meta)}/${ACHIEVEMENT_IDS.length}`);
    const ready = canHandover(state);
    setHidden(this.handoverButton, attempt !== null || (!ready && !prestiged && !run.functions.canopy && run.time < 600));
    setClass(this.handoverButton, "btn-green", ready);
    setClass(this.handoverButton, "pulse", ready);

    // Resources
    setText(this.biomass, game.fmt(run.biomass));
    setText(this.biomassRate, `+${game.fmt(rates.biomassPerSec)} per second`);
    setText(this.nutrients, game.fmt(run.nutrients));
    setText(this.nutrientRate, `+${game.fmt(rates.nutrientsPerSec)}/s`);
    const fill = rates.waterCap > 0 ? Math.min(1, run.water / rates.waterCap) : 0;
    this.waterFill.style.width = `${(fill * 100).toFixed(1)}%`;
    setClass(this.waterFill, "low", rates.waterEfficiency < 1);
    setText(this.waterText, `${game.fmt(run.water)} / ${game.fmt(rates.waterCap)}`);
    setText(
      this.waterRate,
      rates.raining
        ? `Rainstorm: the ground is soaked · plants drink ${game.fmt(rates.waterDemand)}/s`
        : `Rain +${game.fmt(rates.waterRain)}/s · captured +${game.fmt(rates.waterCapture)}/s · plants drink ${game.fmt(rates.waterDemand)}/s`,
    );
    setClass(this.waterRate, "down", !rates.raining && rates.waterInflow < rates.waterDemand);

    const advice = bottleneckAdvice(rates.bottleneck, state, rates);
    setText(this.adviceTitle, advice.title);
    setText(this.adviceText, advice.advice);
    this.adviceBox.dataset.tone = advice.tone;

    this.updateChips();
    this.updateFunctions();
    this.updateShop();
    this.updatePatchPanel();
  }

  private updateChips(): void {
    const run = this.game.state.run;
    const parts: { text: string; tone: string }[] = [];
    for (const buff of run.buffs) {
      const left = formatDuration(buff.expires - run.time);
      if (buff.kind === "rain") parts.push({ text: `Rain ${left}`, tone: "water" });
      if (buff.kind === "soak") parts.push({ text: `Patch ${(buff.patch ?? 0) + 1} soaked ×${BALANCE.soakMult} ${left}`, tone: "water" });
      if (buff.kind === "swarm") parts.push({ text: `Swarm: Meadow ×${BALANCE.swarmMult} ${left}`, tone: "good" });
    }
    for (const id of litChains(run)) parts.push({ text: `${CHAINS[id].name}: ${CHAINS[id].blurb}`, tone: "good" });
    for (const id of run.cultivars) {
      parts.push({ text: `${CULTIVARS[id].name}: ${CULTIVARS[id].upside}, ${CULTIVARS[id].downside}`, tone: "cultivar" });
    }
    const signature = parts.map((part) => part.text).join("|");
    if (signature === this.chipSignature) return;
    this.chipSignature = signature;
    this.chips.replaceChildren(...parts.map((part) => el("span", { class: `chip ${part.tone}`, text: part.text })));
  }

  private updateFunctions(): void {
    const { state, rates } = this.game;
    for (const id of FUNCTION_IDS) {
      const entry = this.functionRows.get(id);
      if (!entry) continue;
      const earned = state.run.functions[id];
      setClass(entry.row, "earned", earned);
      if (earned) continue;
      const lines = FUNCTIONS[id].requirements.flatMap((req) =>
        requirementLines(req, requirementProgress(state.run, rates.mods, req), state.run.siteId, bannedHabitats(state.run)),
      );
      const signature = lines.map((line) => `${line.label}=${line.value}`).join("|");
      if (signature === entry.signature) continue;
      entry.signature = signature;
      entry.reqs.replaceChildren(
        ...lines.map((line) =>
          el(
            "div",
            { class: `req ${line.met ? "met" : ""} ${line.alt ? "alt" : ""}`, title: line.hint || undefined },
            el("span", { class: "req-label", text: line.label }),
            el("span", { class: "req-value", text: line.value }),
          ),
        ),
      );
    }
  }

  private updateShop(): void {
    const game = this.game;
    const run = game.state.run;
    for (const [amount, button] of this.amountButtons) setClass(button, "active", game.buyAmount === amount);

    let teaser: OrganismId | null = null;
    for (const id of ORGANISM_IDS) {
      const ui = this.shopRows.get(id);
      if (!ui) continue;
      const def = ORGANISMS[id];
      const owned = run.organisms[id];
      const meta = game.state.meta;
      const unlocked = organismUnlocked(meta, id);
      // After a first Handover every plant of the region is listed, so the ones still locked show what is coming.
      const revealed =
        organismGrows(run.siteId, id) &&
        (owned > 0 || meta.handovers > 0 || (unlocked && run.totalBiomass.gte(def.revealAt)));
      setHidden(ui.row, !revealed);
      setClass(ui.row, "locked", revealed && !unlocked);
      if (!revealed) {
        if (unlocked) teaser ??= id;
        continue;
      }
      if (!unlocked) {
        const more = def.unlockHandovers - (def.unlockRegion ? meta.regionHandovers[def.unlockRegion] : meta.handovers);
        setText(ui.count, "");
        setText(ui.effect, `Hand over ${more} more ${more === 1 ? "site" : "sites"} to grow this`);
        setClass(ui.effect, "blocked", true);
        setText(ui.cost, "");
        setText(ui.amount, "");
        setClass(ui.row, "affordable", false);
        setClass(ui.row, "blocked", true);
        ui.row.disabled = true;
        continue;
      }
      const blocker = plantBlocker(run, id);
      const affordable = maxAffordable(id, owned, run.biomass);
      const amount = game.buyAmount === "max" ? Math.max(1, affordable) : game.buyAmount;
      const cost = organismCost(id, owned, amount);
      const canBuy = !blocker && affordable >= (game.buyAmount === "max" ? 1 : amount);
      setText(ui.count, owned > 0 ? `×${owned}` : "");
      setText(ui.effect, blocker ?? organismEffect(id, game.rates, game.notation));
      setClass(ui.effect, "blocked", blocker !== null);
      setText(ui.cost, game.fmt(cost));
      setText(ui.amount, amount > 1 ? `for ${amount}` : "");
      setClass(ui.row, "affordable", canBuy);
      setClass(ui.row, "blocked", blocker !== null);
      ui.row.disabled = !canBuy;
    }
    setHidden(this.teaser, teaser === null);
    if (teaser) setText(this.teaser, `Something new at ${game.fmt(ORGANISMS[teaser].revealAt)} Biomass grown`);
  }

  // ---------------------------------------------------------- patch panel

  private updatePatchPanel(): void {
    const game = this.game;
    const run = game.state.run;
    const index = game.selected;
    const patch = index === null ? undefined : run.patches[index];
    const allOpen = run.patches.every((p) => p.open);
    const poisoned = patch !== undefined && patch.toxin > 0;
    const signature = `${run.siteId}:${index}:${patch?.open}:${patch?.habitat}:${run.tended === index}:${game.rates.mods.mult("sweepPower")}:${allOpen}:${poisoned}`;
    if (signature !== this.patchSignature) {
      this.patchSignature = signature;
      this.patchLive = this.buildPatchPanel();
    }
    this.patchLive?.();
    const strip = `${run.siteId}:${index}:${run.patches.map((p) => (p.open ? (p.habitat ?? "o") : "c")).join(",")}`;
    if (strip !== this.stripSignature) {
      this.stripSignature = strip;
      this.stripLive = this.buildPatchStrip();
    }
    this.stripLive?.();
  }

  /** A card for every patch on the site: what it is, how far along, and a click to select it. */
  private buildPatchStrip(): () => void {
    const game = this.game;
    const run = game.state.run;
    const next = run.patches.findIndex((p) => !p.open);
    const lives: (() => void)[] = [];
    const cards = run.patches.map((patch, index) => {
      const label = el("span", { class: "patch-card-label" });
      const fill = el("div", { class: `bar-fill ${patch.open ? "growth" : "rubble"}` });
      const habitat = patch.habitat;
      const pic = !patch.open
        ? icon("ground/rubble_a.png", 24)
        : habitat
          ? icon(`icons/hab_${habitat}.png`, 24)
          : el("span", { class: "layout-empty patch-card-empty" });
      const name = patch.open && habitat ? HABITATS[habitat].name : `Patch ${index + 1}`;
      const card = el(
        "button",
        {
          class: `patch-card${game.selected === index ? " selected" : ""}${index === next ? " next" : ""}${patch.open && !habitat ? " waiting" : ""}`,
          title: `Patch ${index + 1}`,
          onclick: () => {
            game.selected = index;
            this.updatePatchPanel();
          },
        },
        pic,
        el("b", { text: name }),
        label,
        el("div", { class: "bar" }, fill),
      );
      lives.push(() => {
        if (!patch.open) {
          const done = patch.rubbleMax > 0 ? 1 - patch.rubble / patch.rubbleMax : 1;
          fill.style.width = `${(done * 100).toFixed(1)}%`;
          setText(label, index === next ? `${formatPercent(done)} swept` : "Under rubble");
        } else if (!habitat) {
          fill.style.width = "0%";
          setText(label, "Choose a habitat");
        } else {
          fill.style.width = `${(patch.maturity * 100).toFixed(1)}%`;
          setText(label, `Soil ${patch.soil} · ${patch.maturity >= 1 ? "mature" : `${formatPercent(patch.maturity)} grown`}`);
        }
      });
      return card;
    });
    this.patchStrip.style.gridTemplateColumns = `repeat(${run.patches.length}, minmax(0, 1fr))`;
    this.patchStrip.replaceChildren(...cards);
    return () => {
      for (const live of lives) live();
    };
  }

  /** Rebuilds the patch panel for the current selection and returns a function that updates its numbers. */
  private buildPatchPanel(): (() => void) | null {
    const game = this.game;
    const run = game.state.run;
    const index = game.selected;
    const panel = this.patchDetail;
    const patch = index === null ? undefined : run.patches[index];

    if (index === null || !patch) {
      panel.replaceChildren(
        el("h3", { text: `${SITES[run.siteId].name}: ${run.patches.length} patches` }),
        el("p", {
          class: "muted",
          text: run.patches.every((patch) => patch.open)
            ? "Click a patch here or in the scene to look after it."
            : "Hold and drag across the ground to sweep the rubble away. Click a patch here or in the scene to look after it.",
        }),
      );
      return null;
    }

    if (!patch.open) {
      const progress = el("div", { class: "bar-fill rubble" });
      const amount = el("span");
      const isNext = run.patches.findIndex((p) => !p.open) === index;
      const canSweep = game.rates.mods.mult("sweepPower") > 0;
      panel.replaceChildren(
        el("div", { class: "row between" }, el("h3", { text: `Patch ${index + 1}: under ${groundName(run.siteId)}` }), amount),
        el("div", { class: "bar" }, progress),
        el("p", {
          class: "muted",
          text:
            (!isNext
              ? "Clear the patches before it first."
              : canSweep
                ? "Hold and drag across the ground to sweep. Roots keep working when you stop."
                : "You cannot sweep this run. Roots break through on their own once something is planted.") +
            (patch.toxin > 0 ? " The soil under it is poisoned." : ""),
        }),
      );
      return () => {
        const done = patch.rubbleMax > 0 ? 1 - patch.rubble / patch.rubbleMax : 1;
        progress.style.width = `${(done * 100).toFixed(1)}%`;
        setText(amount, `${Math.ceil(patch.rubble)} rubble left`);
      };
    }

    // Once a patch has a habitat, changing it is rare: the picker shrinks to a row of names.
    const picker = el("div", { class: patch.habitat ? "habitats compact" : "habitats" });
    // A habitat no site of this region can grow is not offered at all; one this site alone lacks says so.
    for (const id of regionHabitats(SITES[run.siteId].region)) {
      const def = HABITATS[id];
      const state = canAssign(run, index, id);
      const current = patch.habitat === id;
      picker.append(
        el(
          "button",
          {
            class: `habitat ${current ? "current" : ""}`,
            "data-habitat": id,
            title: def.blurb,
            disabled: !current && state !== "ok",
            onclick: () => void this.chooseHabitat(index, id),
          },
          icon(`icons/hab_${id}.png`, 32),
          el("b", { text: def.name }),
          el("span", { class: "muted", text: current ? "Current" : state === "locked" ? "Locked in" : state === "banned" ? "Not here" : def.blurb }),
        ),
      );
    }

    const poison = this.poisonBlock(patch, index);

    if (!patch.habitat) {
      panel.replaceChildren(
        el("h3", { text: `Patch ${index + 1}: cleared ground` }),
        el("p", {
          class: "muted",
          text: "Choose what it becomes. You can change it later.",
          title: "Changing a patch later starts its soil and growth over.",
        }),
        ...(poison ? [poison.node] : []),
        picker,
      );
      return poison?.live ?? null;
    }

    const habitat = patch.habitat;
    const soilLine = el("span");
    const maturityFill = el("div", { class: "bar-fill growth" });
    const maturityText = el("span", { class: "muted" });
    const soilButton = el("button", {
      class: "btn btn-green",
      title: "Each level doubles this patch. Richer soil soaks up and stores more rain, and its plants drink more.",
      onclick: () => game.levelSoil(index),
    });
    const tended = run.tended === index;
    const tendButton = el("button", {
      class: `btn ${tended ? "active" : ""}`,
      text: tended ? "Tending" : "Tend",
      title: `One patch at a time. ×${BALANCE.tendMult} while you are here.`,
      onclick: () => game.toggleTend(index),
    });
    panel.replaceChildren(
      el("div", { class: "row between" }, el("h3", { text: `Patch ${index + 1}: ${HABITATS[habitat].name}` }), soilLine),
      el("div", { class: "row" }, el("div", { class: "bar grow" }, maturityFill), maturityText),
      ...(poison ? [poison.node] : []),
      el("div", { class: "row" }, soilButton, tendButton),
      picker,
    );
    return () => {
      poison?.live();
      const factor = BALANCE.soilMultPerLevel ** patch.soil * maturityFactor(habitat, patch.maturity);
      setText(soilLine, `Soil ${patch.soil} · contributes ×${game.fmt(factor)}`);
      maturityFill.style.width = `${(patch.maturity * 100).toFixed(1)}%`;
      const speed = game.rates.growth[habitat];
      const missing = plantsMissing(game.state, habitat);
      setText(
        maturityText,
        patch.maturity >= 1
          ? "Mature"
          : speed <= 0
            ? "Not growing: nothing planted in it"
            : `${formatPercent(patch.maturity)} grown · ${formatDuration((1 - patch.maturity) / speed)} left${missing > 0 ? ` · ${missing} more to plant for full speed` : ""}`,
      );
      setClass(maturityText, "down", patch.maturity < 1 && missing > 0);
      const cost = soilCost(game.state, index);
      const blocker = soilBlocker(run, index);
      setText(soilButton, blocker ?? `Level soil: ${game.fmt(cost)} Nutrients`);
      soilButton.disabled = blocker !== null || run.nutrients.lt(cost);
    };
  }

  /** The contamination line of the patch panel, for a patch that still has any; null for clean ground. */
  private poisonBlock(patch: Patch, index: number): { node: HTMLElement; live: () => void } | null {
    if (patch.toxin <= 0) return null;
    const game = this.game;
    const fill = el("div", { class: "bar-fill toxin" });
    const text = el("span", { class: "down" });
    const node = el(
      "div",
      {
        class: "row",
        title: "Fungi, Worms and Lichen clean poisoned ground, one patch at a time from the left. A Compost Bed multiplies them.",
      },
      el("div", { class: "bar grow" }, fill),
      text,
    );
    const live = (): void => {
      const rate = game.rates.cleanupPerSec;
      const left = patch.toxinMax > 0 ? patch.toxin / patch.toxinMax : 0;
      fill.style.width = `${(left * 100).toFixed(1)}%`;
      const amount = `Poisoned: ${game.fmt(patch.toxin)} to clean`;
      setText(
        text,
        rate <= 0
          ? `${amount} · plant Fungi, Worms or Lichen`
          : game.rates.cleaning === index
            ? `${amount} · ${formatDuration(patch.toxin / rate)} left`
            : `${amount} · waiting for the patches before it`,
      );
    };
    return { node, live };
  }

  private async chooseHabitat(index: number, habitat: HabitatId): Promise<void> {
    const run = this.game.state.run;
    const patch = run.patches[index];
    if (!patch || patch.habitat === habitat) return;
    const def = HABITATS[habitat];
    if (patch.habitat) {
      const ok = await this.modals.confirm(
        `Turn this ${HABITATS[patch.habitat].name} into a ${def.name}?`,
        `Its soil (level ${patch.soil}) and growth reset to zero.${def.oneWay ? " A Woodland cannot be changed again this run." : ""}`,
        `Make it a ${def.name}`,
      );
      if (!ok) return;
    } else if (def.oneWay) {
      const ok = await this.modals.confirm(
        "Plant a Woodland here?",
        `A Woodland cannot be changed again this run. It grows only as fast as it is planted: with ${HABITATS.woodland.growsWith?.count ?? 10} Trees it matures in about ${formatDuration(HABITATS.woodland.matureSeconds / Math.max(0.01, this.game.rates.mods.mult("maturity.woodland")))}. It starts weak and ends as your strongest patch.`,
        "Plant the Woodland",
      );
      if (!ok) return;
    }
    this.game.assign(index, habitat);
  }
}
