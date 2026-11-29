import { ORGANISMS } from "../data/content";
import { FUNCTION_IDS } from "../data/types";
import { canHandover, maxAffordable, organismCost } from "../sim/actions";
import { el, setClass, setText } from "./dom";
import type { Game } from "./game";
import { arrivalRect, GROUND_Y, patchLayout, PAVEMENT_TOP } from "./layout";
import type { Anchor, View } from "./view";

/** Which side of its target the bubble sits on. It flips to the other side when there is no room. */
type Side = "above" | "below" | "left" | "right";

interface Target {
  box: DOMRect;
  side: Side;
  /** Shows a finger sweeping back and forth across the target. */
  sweep?: boolean;
  /** The element itself, so it can be scrolled into view. */
  node?: HTMLElement;
}

interface Shown {
  text: string;
  target: Target | null;
}

interface Step {
  id: string;
  /** Main steps are numbered and come in order; the others are tips that wait for their moment. */
  main: boolean;
  /** A tip only shows while this holds. */
  when?: (game: Game) => boolean;
  /** True once the player has done what the step asks. It is then recorded and never shown again. */
  done: (game: Game) => boolean;
  /** What the bubble says and points at, worked out every frame. Null hides it for now. */
  show: (game: Game, view: View) => Shown | null;
  /** A button that finishes the step, for steps that only explain. */
  ack?: string;
}

/** The scene box over the rubble of the next patch still to be swept, or null when none is left. */
function rubbleBox(game: Game, view: View): DOMRect | null {
  const patches = game.state.run.patches;
  const next = patches.findIndex((patch) => !patch.open);
  if (next < 0) return null;
  const { x0, step } = patchLayout(patches.length);
  return view.sceneBox({ x: x0 + next * step, y: PAVEMENT_TOP - 18, w: step, h: 26 });
}

/** The scene box over a whole patch column, from the canopy to just under the ground. */
function patchBox(game: Game, view: View, index: number): DOMRect {
  const { x0, step } = patchLayout(game.state.run.patches.length);
  return view.sceneBox({ x: x0 + index * step, y: 24, w: step, h: GROUND_Y - 16 });
}

function anchorBox(view: View, name: Anchor, side: Side): Target | null {
  const node = view.anchor(name);
  if (!node) return null;
  const box = node.getBoundingClientRect();
  return box.width > 0 && box.height > 0 ? { box, side, node } : null;
}

const STEPS: Step[] = [
  {
    id: "sweep",
    main: true,
    done: (game) => game.state.run.patches.some((patch) => patch.open),
    show: (game, view) => {
      const box = rubbleBox(game, view);
      return box
        ? { text: "Hold and drag across the rubble to sweep it away. There is ground under there.", target: { box, side: "above", sweep: true } }
        : null;
    },
  },
  {
    id: "meadow",
    main: true,
    done: (game) => game.state.run.patches.some((patch) => patch.habitat !== null),
    show: (game, view) => {
      const run = game.state.run;
      const waiting = run.patches.findIndex((patch) => patch.open && !patch.habitat);
      if (waiting < 0) return null;
      if (game.selected === waiting) {
        const button = anchorBox(view, "habitat:meadow", "above");
        if (button) return { text: "Cleared! Make it a Meadow: grass and flowers grow there.", target: button };
      }
      return { text: "Click the patch you cleared.", target: { box: patchBox(game, view, waiting), side: "below" } };
    },
  },
  {
    id: "grass",
    main: true,
    done: (game) => game.state.run.organisms.grass >= 1,
    show: (game, view) => {
      const run = game.state.run;
      const cost = organismCost("grass", run.organisms.grass, 1);
      // The same test the shop uses, so the hint and the shop agree on a cost that is a hair over 10.
      if (maxAffordable("grass", run.organisms.grass, run.biomass) >= 1) {
        const row = anchorBox(view, "shop:grass", "left");
        return { text: `Plant ${ORGANISMS.grass.name} in your Meadow.`, target: row };
      }
      const box = rubbleBox(game, view);
      if (box) {
        return {
          text: `Keep sweeping: the weeds in the rubble are Biomass. ${ORGANISMS.grass.name} costs ${game.fmt(cost)}.`,
          target: { box, side: "above", sweep: true },
        };
      }
      return { text: `${ORGANISMS.grass.name} costs ${game.fmt(cost)} Biomass.`, target: anchorBox(view, "biomass", "right") };
    },
  },
  {
    id: "grow",
    main: true,
    ack: "Got it",
    done: (game) => game.state.run.organisms.grass >= 5,
    show: (_game, view) => ({
      text: "Plants grow Biomass by themselves, even while you are away. Spend it on more plants; new kinds appear as the site grows.",
      target: anchorBox(view, "biomass", "right"),
    }),
  },
  {
    id: "goal",
    main: true,
    ack: "Let's go",
    done: (game) => FUNCTION_IDS.some((id) => id !== "selfSustaining" && game.state.run.functions[id]),
    show: (_game, view) => ({
      text: "The goal: earn these four Ecosystem Functions. Then the site looks after itself, and you hand it over for Seeds.",
      target: anchorBox(view, "functions", "right"),
    }),
  },
  {
    id: "arrival",
    main: false,
    when: (game) => game.state.run.arrival !== null,
    done: (game) => Object.values(game.state.meta.seen.arrivals).some(Boolean),
    show: (game, view) => {
      const run = game.state.run;
      if (!run.arrival) return null;
      return {
        text: "Something drifted in! Click it before it goes.",
        target: { box: view.sceneBox(arrivalRect(run.arrival, run.time)), side: "below" },
      };
    },
  },
  {
    id: "handover",
    main: false,
    when: (game) => canHandover(game.state),
    done: (game) => game.state.meta.handovers > 0,
    show: (_game, view) => ({
      text: "The site looks after itself now. Hand it over for Seeds: they buy upgrades for every site after this one.",
      target: anchorBox(view, "handover", "below"),
    }),
  },
];

const MAIN = STEPS.filter((step) => step.main);

/** The first-run hints: one bubble at a time, pointing at the next thing to do. */
export class Tutorial {
  private readonly layer = el("div", { class: "coach", "aria-live": "polite" });
  private readonly ring = el("div", { class: "coach-ring" });
  private readonly finger = el("div", { class: "coach-finger" });
  private readonly bubble = el("div", { class: "coach-bubble", role: "status" });
  private readonly text = el("p", { class: "coach-text" });
  private readonly count = el("span", { class: "coach-count" });
  private readonly ackButton = el("button", { class: "btn btn-green coach-ack" });
  private current: Step | null = null;
  /** The last step shown, so a target out of view is scrolled to once, not every frame. */
  private lastShown = "";

  constructor(
    private readonly game: Game,
    private readonly view: View,
    private readonly blocked: () => boolean,
  ) {
    this.ring.append(this.finger);
    this.ackButton.addEventListener("click", () => {
      if (this.current) this.finish(this.current.id);
    });
    const skip = el("button", {
      class: "coach-skip",
      text: "Skip tutorial",
      title: "Turn these hints off. Settings can turn them back on.",
      onclick: () => {
        this.game.state.settings.tutorial.show = false;
        this.hide();
      },
    });
    this.bubble.append(this.text, el("div", { class: "coach-foot" }, this.count, skip, this.ackButton));
    this.layer.append(this.ring, this.bubble);
    document.body.append(this.layer);
    this.hide();
  }

  /** Call every frame: records what the player has done, then shows the step that is next. */
  update(): void {
    const settings = this.game.state.settings.tutorial;
    if (!settings.show) return this.hide();
    for (const step of STEPS) {
      if (!settings.done.includes(step.id) && step.done(this.game)) settings.done.push(step.id);
    }
    const open = STEPS.filter((step) => !settings.done.includes(step.id));
    // A tip whose moment has come goes first (an Arrival does not wait), then the next main step.
    const step = open.find((s) => !s.main && s.when?.(this.game)) ?? open.find((s) => s.main) ?? null;
    if (!step || this.blocked()) return this.hide();
    const shown = step.show(this.game, this.view);
    if (!shown) return this.hide();
    this.current = step;
    if (step.id !== this.lastShown) {
      this.lastShown = step.id;
      const box = shown.target?.box;
      if (box && shown.target?.node && (box.top < 0 || box.bottom > window.innerHeight)) {
        shown.target.node.scrollIntoView({ block: "center", behavior: "smooth" });
      }
    }
    this.render(step, shown);
  }

  private finish(id: string): void {
    const done = this.game.state.settings.tutorial.done;
    if (!done.includes(id)) done.push(id);
    this.game.save();
    this.update();
  }

  private hide(): void {
    this.current = null;
    this.layer.hidden = true;
  }

  private render(step: Step, shown: Shown): void {
    this.layer.hidden = false;
    setText(this.text, shown.text);
    const index = MAIN.indexOf(step);
    setText(this.count, index >= 0 ? `${index + 1} of ${MAIN.length}` : "Tip");
    this.ackButton.hidden = !step.ack;
    if (step.ack) setText(this.ackButton, step.ack);

    const target = shown.target;
    this.ring.hidden = !target;
    setClass(this.ring, "sweeping", target?.sweep === true);
    const pad = 6;
    if (target) {
      const { box } = target;
      Object.assign(this.ring.style, {
        left: `${box.left - pad}px`,
        top: `${box.top - pad}px`,
        width: `${box.width + pad * 2}px`,
        height: `${box.height + pad * 2}px`,
      });
    }
    this.place(target);
  }

  /** Puts the bubble beside its target, on the preferred side if it fits, and keeps it on screen. */
  private place(target: Target | null): void {
    const bubble = this.bubble;
    const w = bubble.offsetWidth;
    const h = bubble.offsetHeight;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const gap = 16;
    const margin = 8;
    if (!target) {
      const scene = this.view.canvas.getBoundingClientRect();
      bubble.className = "coach-bubble";
      bubble.style.left = `${Math.round(scene.left + (scene.width - w) / 2)}px`;
      bubble.style.top = `${Math.round(scene.top + 12)}px`;
      return;
    }
    const box = target.box;
    const fits: Record<Side, boolean> = {
      above: box.top - gap - h >= margin,
      below: box.bottom + gap + h <= vh - margin,
      left: box.left - gap - w >= margin,
      right: box.right + gap + w <= vw - margin,
    };
    const opposite: Record<Side, Side> = { above: "below", below: "above", left: "right", right: "left" };
    const order: Side[] = [target.side, opposite[target.side], "below", "above", "right", "left"];
    const side = order.find((s) => fits[s]) ?? target.side;
    let left: number;
    let top: number;
    if (side === "above" || side === "below") {
      left = box.left + box.width / 2 - w / 2;
      top = side === "above" ? box.top - gap - h : box.bottom + gap;
    } else {
      left = side === "left" ? box.left - gap - w : box.right + gap;
      top = box.top + box.height / 2 - h / 2;
    }
    left = Math.max(margin, Math.min(vw - w - margin, left));
    top = Math.max(margin, Math.min(vh - h - margin, top));
    bubble.className = `coach-bubble side-${side}`;
    bubble.style.left = `${Math.round(left)}px`;
    bubble.style.top = `${Math.round(top)}px`;
    // The arrow points at the middle of the target, wherever clamping moved the bubble.
    const arrowX = Math.max(14, Math.min(w - 14, box.left + box.width / 2 - left));
    const arrowY = Math.max(14, Math.min(h - 14, box.top + box.height / 2 - top));
    bubble.style.setProperty("--arrow-x", `${Math.round(arrowX)}px`);
    bubble.style.setProperty("--arrow-y", `${Math.round(arrowY)}px`);
  }
}
