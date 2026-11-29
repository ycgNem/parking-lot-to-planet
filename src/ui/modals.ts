import { formatDuration, formatPercent } from "../core/num";
import { BALANCE } from "../data/balance";
import {
  ACHIEVEMENTS,
  ANIMALS,
  CHAINS,
  CULTIVARS,
  HABITATS,
  ORGANISMS,
  PERKS,
  REGIONS,
  ROLE_LINKS,
  ROLES,
  SEED_UPGRADES,
  SITES,
  ARRIVALS,
  CHALLENGES,
  CODEX_SETS,
} from "../data/content";
import {
  ACHIEVEMENT_IDS,
  CHAIN_IDS,
  CHALLENGE_IDS,
  CODEX_SET_IDS,
  CULTIVAR_IDS,
  HABITAT_IDS,
  ORGANISM_IDS,
  PERK_IDS,
  REGION_IDS,
  ROLE_IDS,
  SEED_BRANCHES,
  SEED_UPGRADE_IDS,
  SITE_IDS,
  type AnimalId,
  type ArrivalId,
  type ChallengeId,
  type CultivarId,
  type RegionId,
  type RoleId,
  type SeedBranch,
  type SeedUpgradeId,
  type SiteId,
} from "../data/types";
import type { OfflineReport } from "../save/save";
import { achievementProgress } from "../sim/achievements";
import {
  canConnect,
  canHandover,
  challengeBlocker,
  challengeStatus,
  currentRegion,
  linksForConnect,
  loadoutBlocker,
  vaultSlots,
  perkBlocker,
  reachedSites,
  regionAnimals,
  regionHabitats,
  regionUnlocked,
  seedsForHandover,
  seedUpgradeBlocker,
  siteUnlocked,
  linkSeedMult,
  seedsAfterConnect,
  seedsForStanding,
  standingOf,
} from "../sim/actions";
import { animalCapacity, chainLit, roleLit, rolePopulation, speciesPresent } from "../sim/foodweb";
import { achievementCount, codexSetDone, codexSetProgress, restoredSiteTypes } from "../sim/modifiers";
import { bannedHabitats, organismUnlocked, vaulted, type Layout, type NextSiteRule } from "../sim/state";
import { requirementProgress } from "../sim/step";
import { el, icon, sprite } from "./dom";
import type { Game } from "./game";
import { effectText, requirementLines } from "./text";

/** The Seed Bank's rows, in the order they are shown. */
const BRANCH_NAME: Record<SeedBranch, string> = {
  arrival: "Arriving",
  ground: "Ground",
  water: "Water",
  woodland: "Woodland",
  rest: "Rest",
  draft: "Cultivars",
  automation: "Automation",
  wildlife: "Wildlife",
};

/** Where each role sits in the Food Web drawing, in its own pixels. Prey on the left, predators on the right. */
const WEB = { width: 660, height: 300, node: { w: 190, h: 84 } } as const;
const WEB_POSITION: Record<RoleId, { x: number; y: number }> = {
  pollinator: { x: 0, y: 0 },
  detritivore: { x: 0, y: 108 },
  grazer: { x: 0, y: 216 },
  seedDisperser: { x: 235, y: 0 },
  insectivore: { x: 235, y: 108 },
  apex: { x: 470, y: 162 },
};

function roleIcon(role: RoleId): string {
  return `icons/role_${role === "seedDisperser" ? "seed_disperser" : role}.png`;
}

/** The sprite each Arrival is drawn with in the scene, and the whole-number scale that fits it in a list. */
const ARRIVAL_SPRITES: Record<ArrivalId, { file: string; scale: number }> = {
  seedDrift: { file: "arrivals/seed_drift.png", scale: 2 },
  rainstorm: { file: "arrivals/rain_cloud.png", scale: 1 },
  pollinatorSwarm: { file: "arrivals/pollinator_swarm.png", scale: 1 },
  migration: { file: "arrivals/migration.png", scale: 1 },
  nesting: { file: "arrivals/nesting.png", scale: 2 },
};

/** An animal's sprite file. Ids are camelCase; files are snake_case. */
function animalSprite(id: AnimalId): string {
  return `animals/${id.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`)}.png`;
}

function siteIcon(site: SiteId): string {
  return `icons/site_${SITES[site].backdrop}.png`;
}

/** Where a region's five sites sit in the Watershed drawing, in its own pixels: the root on top. */
const NET = { width: 640, height: 300, node: { w: 170, h: 66 } } as const;
const NET_POSITION = [
  { x: 235, y: 0 },
  { x: 0, y: 112 },
  { x: 470, y: 112 },
  { x: 90, y: 234 },
  { x: 380, y: 234 },
] as const;

const NEXT_SITE_RULES: { rule: NextSiteRule; name: string; hint: string }[] = [
  { rule: "weakest", name: "Weakest site", hint: "Go wherever the best Handover is lowest. Raises every site's Standing in turn." },
  { rule: "rotate", name: "Round the region", hint: "Take each kind of site in order." },
  { rule: "same", name: "Stay here", hint: "Restore the same kind of site again." },
];

/** A patch layout as a row of small habitat icons. */
function layoutIcons(layout: Layout): HTMLElement {
  const row = el("span", { class: "layout-icons" });
  for (const habitat of layout) {
    row.append(
      habitat
        ? icon(`icons/hab_${habitat}.png`, 20, HABITATS[habitat].name)
        : el("span", { class: "layout-empty", title: "No habitat" }),
    );
  }
  return row;
}

/** An on/off switch drawn as a button. */
function toggle(label: string, on: boolean, flip: () => void, title?: string): HTMLButtonElement {
  return el("button", {
    class: `btn btn-small toggle ${on ? "on" : ""}`,
    text: `${label}: ${on ? "on" : "off"}`,
    title,
    "aria-pressed": on ? "true" : "false",
    onclick: flip,
  });
}

interface OpenOptions {
  /** Re-render about once a second while open. */
  live?: boolean;
  /** Cannot be dismissed without completing it. */
  locked?: boolean;
  /** Runs once when the dialog goes away, however that happens: a button, Escape, or another dialog replacing it. */
  onClose?: () => void;
}

export class Modals {
  private readonly overlay: HTMLElement;
  private readonly panel: HTMLElement;
  private readonly title: HTMLElement;
  private readonly body: HTMLElement;
  private readonly closeButton: HTMLButtonElement;
  private build: (() => HTMLElement) | null = null;
  private options: OpenOptions = {};
  private lastRender = 0;
  /** A press is in progress inside the dialog: rebuilding now would swallow the click. */
  private pressing = false;
  /** The open dialog is the cultivar draft, which closes itself if the draft is resolved elsewhere. */
  private draftOpen = false;
  /** The region whose network the Watershed dialog shows; null for the one being restored. */
  private watershedView: RegionId | null = null;
  /** The region the next Watershed will be in; null for the same one again. */
  private connectNext: RegionId | null = null;
  /** Which half of the Seed Bank dialog is showing. */
  private seedTab: "bank" | "vault" = "bank";
  /** The site type whose Vault loadout is being edited; null for the one being restored. */
  private vaultSite: SiteId | null = null;
  private almanacTab: "medals" | "codex" = "medals";
  /** Hard Ground attempts whose hint has been asked for. */
  private readonly hints = new Set<ChallengeId>();

  constructor(
    root: HTMLElement,
    private readonly game: Game,
  ) {
    this.title = el("h2", { class: "modal-title" });
    this.closeButton = el("button", { class: "btn btn-small", text: "Close", onclick: () => this.close() });
    this.body = el("div", { class: "modal-body" });
    this.panel = el(
      "div",
      { class: "modal panel", role: "dialog", "aria-modal": "true" },
      el("header", { class: "modal-head" }, this.title, this.closeButton),
      this.body,
    );
    this.overlay = el("div", { class: "modal-overlay", hidden: true }, this.panel);
    this.overlay.addEventListener("pointerdown", (event) => {
      if (event.target === this.overlay && !this.options.locked) this.close();
    });
    window.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && this.isOpen && !this.options.locked) this.close();
    });
    this.panel.addEventListener("pointerdown", () => {
      this.pressing = true;
    });
    for (const type of ["pointerup", "pointercancel", "blur"] as const) {
      window.addEventListener(type, () => {
        this.pressing = false;
      });
    }
    root.append(this.overlay);
  }

  get isOpen(): boolean {
    return !this.overlay.hidden;
  }

  open(title: string, build: () => HTMLElement, options: OpenOptions = {}): void {
    const replaced = this.options.onClose;
    this.build = build;
    this.options = options;
    this.draftOpen = false;
    replaced?.();
    this.title.textContent = title;
    this.closeButton.hidden = options.locked === true;
    this.overlay.hidden = false;
    this.rerender();
  }

  close(): void {
    const closed = this.options.onClose;
    this.overlay.hidden = true;
    this.build = null;
    this.options = {};
    this.body.replaceChildren();
    closed?.();
  }

  rerender(): void {
    if (!this.build) return;
    const scroll = this.body.scrollTop;
    this.body.replaceChildren(this.build());
    this.body.scrollTop = scroll;
    this.lastRender = performance.now();
  }

  /** Called on the UI tick; refreshes live modals without rebuilding under the pointer too often. */
  update(): void {
    // The Stewards may have drafted while the dialog was up: it must never be left open and empty.
    if (this.isOpen && this.draftOpen && !this.game.state.run.draft) this.close();
    if (!this.isOpen || !this.options.live || this.pressing) return;
    if (performance.now() - this.lastRender > 1000) this.rerender();
  }

  /** If the run has a pending draft, opens it. */
  ensureDraft(): void {
    if (this.game.state.run.draft && !this.isOpen && !this.game.stewardsActive) this.showDraft();
  }

  // ------------------------------------------------------------- confirm

  confirm(title: string, message: string, yes: string, danger = false): Promise<boolean> {
    return new Promise((resolve) => {
      // Closing any other way (Escape, a click outside) counts as Cancel.
      let answer = false;
      const build = (): HTMLElement =>
        el(
          "div",
          { class: "stack" },
          el("p", { text: message }),
          el(
            "div",
            { class: "row end" },
            el("button", {
              class: "btn",
              text: "Cancel",
              onclick: () => this.close(),
            }),
            el("button", {
              class: danger ? "btn btn-danger" : "btn btn-green",
              text: yes,
              onclick: () => {
                answer = true;
                this.close();
              },
            }),
          ),
        );
      this.open(title, build, { onClose: () => resolve(answer) });
    });
  }

  // ------------------------------------------------------------ handover

  showHandover(): void {
    let choice: SiteId | null = null;
    this.open(
      "Hand Over the Site",
      () => {
        const game = this.game;
        const state = game.state;
        const ready = canHandover(state);
        const seeds = seedsForHandover(state);
        const restored = restoredSiteTypes(state.meta);
        const box = el("div", { class: "stack" });
        box.append(
          el("p", {
            text: ready
              ? "This site sustains itself now. Hand it to permanent stewardship, bank your Seeds, and take the method somewhere harder."
              : "A site can be handed over once it is Self-sustaining: all four Ecosystem Functions online.",
          }),
          el(
            "div",
            { class: "stat-grid" },
            el("div", { class: "stat" }, el("span", { class: "stat-label", text: "Seeds earned" }), el("b", { text: game.fmt(seeds) })),
            el("div", { class: "stat" }, el("span", { class: "stat-label", text: "Grown this run" }), el("b", { text: game.fmt(state.run.totalBiomass) })),
            el("div", { class: "stat" }, el("span", { class: "stat-label", text: "Time on site" }), el("b", { text: formatDuration(state.run.time) })),
          ),
          el("p", {
            class: "muted",
            text: `Each Seed gives +${formatPercent(BALANCE.seedBonus)} Biomass forever and can be spent in the Seed Bank. Your plants, soil, patches and animals stay behind.`,
          }),
          el("h3", { text: "Next site" }),
        );
        const sites = el("div", { class: "card-row" });
        const regionSites = REGIONS[currentRegion(state)].sites;
        for (const id of regionSites) {
          const site = SITES[id];
          const unlocked = siteUnlocked(state, id, true);
          // Suggest somewhere new: a site type not yet in the Ledger adds a permanent bonus.
          const fresh = !restored.includes(id) && id !== state.run.siteId;
          if (choice === null && unlocked && fresh) choice = id;
          const more = site.unlockHandovers - (state.meta.regionHandovers[site.region] + 1);
          const card = el(
            "button",
            {
              class: `card ${choice === id ? "selected" : ""}`,
              disabled: !unlocked,
              onclick: () => {
                choice = id;
                this.rerender();
              },
            },
            el("div", { class: "row" }, icon(siteIcon(id), 48), el("b", { text: site.name })),
            el("span", { text: site.blurb }),
            unlocked
              ? el("span", { class: "rule", text: site.rule })
              : el("span", { class: "down", text: `Opens after ${more} more ${more === 1 ? "Handover" : "Handovers"}` }),
            el("span", {
              class: restored.includes(id) || id === state.run.siteId ? "muted" : "up",
              text: restored.includes(id)
                ? `Already in the Ledger: ${site.ledgerBonus}`
                : id === state.run.siteId
                  ? `Joins the Ledger with this Handover: ${site.ledgerBonus}`
                  : `New to the Ledger: Biomass ×${BALANCE.ledgerMult}, ${site.ledgerBonus}`,
            }),
          );
          sites.append(card);
        }
        if (choice === null) {
          choice = regionSites.find((id) => id !== state.run.siteId && siteUnlocked(state, id, true)) ?? state.run.siteId;
        }
        box.append(sites);
        if (game.rates.mods.param("keepCultivar") > 0) {
          const kept = state.meta.heirloom;
          const row = el("div", { class: "row wrap" });
          for (const id of state.run.cultivars) {
            row.append(
              el("button", {
                class: `btn btn-small toggle ${kept === id ? "on" : ""}`,
                text: CULTIVARS[id].name,
                title: `${CULTIVARS[id].upside}. ${CULTIVARS[id].downside}.`,
                onclick: () => {
                  game.heirloom(kept === id ? null : id);
                  this.rerender();
                },
              }),
            );
          }
          box.append(
            el("h3", { text: "Heirloom" }),
            el("p", {
              class: "muted",
              text:
                state.run.cultivars.length === 0
                  ? "No cultivar is growing here to carry on."
                  : kept
                    ? `${CULTIVARS[kept].name} goes with you to every site until you choose another. It does not use up a draft pick.`
                    : "Choose one cultivar growing here to take to every site from now on. It does not use up a draft pick.",
            }),
            row,
          );
        }
        box.append(
          el(
            "div",
            { class: "row end" },
            el("button", {
              class: "btn btn-green btn-big",
              text: ready ? "Hand over" : "Not yet self-sustaining",
              disabled: !ready,
              onclick: () => {
                if (!choice) return;
                this.close();
                game.handOver(choice);
              },
            }),
          ),
        );
        return box;
      },
      { live: true },
    );
  }

  // --------------------------------------------------------------- draft

  showDraft(): void {
    const picked = new Set<CultivarId>();
    const attempt = this.game.state.run.challenge ? CHALLENGES[this.game.state.run.challenge] : null;
    this.open(
      attempt ? `Hard Ground: ${attempt.name}` : `Arriving at ${SITES[this.game.state.run.siteId].name}`,
      () => {
        const draft = this.game.state.run.draft;
        const box = el("div", { class: "stack" });
        if (!draft) return box;
        const needed = Math.min(draft.picks, draft.offers.length);
        box.append(
          el("p", { class: "rule", text: SITES[this.game.state.run.siteId].rule }),
          ...(attempt ? [el("p", { class: "rule", text: attempt.rule })] : []),
          el("p", {
            text: attempt
              ? `Choose ${needed} of these. The offer is the same every time you try, so the choice is part of the answer.${attempt.par > 0 ? ` The site must be Self-sustaining inside ${formatDuration(attempt.par)}.` : ""}`
              : `Choose ${needed} cultivars from the seed bank for this site. Each is a big strength with a real cost, and lasts until the next Handover.`,
          }),
        );
        const cards = el("div", { class: "card-row" });
        for (const id of draft.offers) {
          const def = CULTIVARS[id];
          cards.append(
            el(
              "button",
              {
                class: `card ${picked.has(id) ? "selected" : ""}`,
                onclick: () => {
                  if (picked.has(id)) picked.delete(id);
                  else if (picked.size < needed) picked.add(id);
                  this.rerender();
                },
              },
              icon(`icons/org_${def.icon}.png`, 64),
              el("b", { text: def.name }),
              el("span", { class: "up", text: def.upside }),
              el("span", { class: "down", text: def.downside }),
            ),
          );
        }
        box.append(
          cards,
          el(
            "div",
            { class: "row end" },
            draft.rerolls > 0
              ? el("button", {
                  class: "btn",
                  text: draft.rerolls === 1 ? "Redraw the offer" : `Redraw the offer (${draft.rerolls} left)`,
                  title: "Second Look: put these back and draw a fresh set. Once per site.",
                  onclick: () => {
                    if (!this.game.reroll()) return;
                    picked.clear();
                    this.rerender();
                  },
                })
              : null,
            el("span", { class: "muted", text: `${picked.size} of ${needed} chosen` }),
            el("button", {
              class: "btn btn-green btn-big",
              text: "Begin restoration",
              disabled: picked.size !== needed,
              onclick: () => {
                if (this.game.draft([...picked])) this.close();
              },
            }),
          ),
        );
        return box;
      },
      { locked: true },
    );
    this.draftOpen = true;
  }

  // ----------------------------------------------------------- seed bank

  showSeedBank(): void {
    this.open("Seed Bank", () => {
      const game = this.game;
      const meta = game.state.meta;
      const box = el("div", { class: "stack" });
      // The Vault appears once a cultivar has been grown through a Handover.
      if (CULTIVAR_IDS.some((id) => meta.cultivarRuns[id] > 0)) {
        const kept = CULTIVAR_IDS.filter((id) => vaulted(meta, id)).length;
        const tab = (name: "bank" | "vault", text: string): HTMLButtonElement =>
          el("button", {
            class: `btn btn-small toggle ${this.seedTab === name ? "on" : ""}`,
            text,
            onclick: () => {
              this.seedTab = name;
              this.rerender();
            },
          });
        box.append(el("div", { class: "row wrap" }, tab("bank", "Seed Bank"), tab("vault", `Seed Vault (${kept} kept)`)));
        if (this.seedTab === "vault") {
          box.append(this.buildVault());
          return box;
        }
      }
      box.append(
        el(
          "div",
          { class: "row" },
          icon("icons/res_seeds.png", 32),
          el("b", { class: "big", text: `${game.fmt(meta.seeds)} Seeds to spend` }),
        ),
        el("p", {
          class: "muted",
          text: `${game.fmt(meta.seedsTotal)} earned in total: Biomass ×${game.fmt(1 + BALANCE.seedBonus * meta.seedsTotal.toNumber())}. Spending Seeds never reduces that bonus. Upgrades are permanent and take effect at once. Each row grows from left to right.`,
        }),
      );
      const tree = el("div", { class: "branches" });
      for (const branch of SEED_BRANCHES) {
        // Within a row, an upgrade comes after the one it needs.
        const ordered: SeedUpgradeId[] = [];
        const place = (id: SeedUpgradeId): void => {
          if (ordered.includes(id)) return;
          const needs = SEED_UPGRADES[id].requires;
          if (needs && SEED_UPGRADES[needs].branch === branch) place(needs);
          ordered.push(id);
        };
        for (const id of SEED_UPGRADE_IDS) if (SEED_UPGRADES[id].branch === branch) place(id);
        if (ordered.length === 0) continue;
        const nodes = el("div", { class: "branch-nodes" });
        for (const id of ordered) {
          const def = SEED_UPGRADES[id];
          const owned = meta.seedBank[id];
          const blocker = seedUpgradeBlocker(game.state, id);
          const waiting = def.requires !== undefined && !meta.seedBank[def.requires];
          nodes.append(
            el(
              "button",
              {
                class: `node ${owned ? "owned" : ""} ${waiting ? "waiting" : ""}`,
                disabled: blocker !== null,
                title: def.effects.map(effectText).join(" · "),
                onclick: () => {
                  game.buyUpgrade(id);
                  this.rerender();
                },
              },
              def.requires ? el("span", { class: "node-after", text: `after ${SEED_UPGRADES[def.requires].name}` }) : null,
              el("b", { text: def.name }),
              el("span", { text: def.blurb }),
              el("span", {
                class: `node-cost ${owned ? "up" : blocker && !waiting ? "down" : ""}`,
                text: owned ? "Owned" : `${def.cost} Seeds`,
              }),
            ),
          );
        }
        tree.append(el("div", { class: "branch" }, el("h3", { text: BRANCH_NAME[branch] }), nodes));
      }
      box.append(tree);
      return box;
    });
  }

  // -------------------------------------------------------------- ledger

  showLedger(): void {
    this.open("Ledger", () => {
      const game = this.game;
      const meta = game.state.meta;
      const box = el("div", { class: "stack" });
      if (meta.ledger.length === 0) {
        box.append(el("p", { text: "No sites restored yet. The first one you hand over will be recorded here." }));
        return box;
      }
      const restored = restoredSiteTypes(meta);
      const known = SITE_IDS.filter((id) => regionUnlocked(meta, SITES[id].region) && SITES[id].region === currentRegion(game.state));
      box.append(el("h3", { text: `Permanent bonuses: ${restored.length} of ${known.length} kinds of site` }));
      const bonuses = el("div", { class: "list" });
      for (const id of known) {
        const has = restored.includes(id);
        bonuses.append(
          el(
            "div",
            { class: `list-row ${has ? "owned" : "missing"}` },
            icon(siteIcon(id), 32),
            el("b", { text: SITES[id].name }),
            el("span", {
              class: "grow",
              text: has ? `Biomass ×${BALANCE.ledgerMult}, ${SITES[id].ledgerBonus}` : `Not restored yet. It would give Biomass ×${BALANCE.ledgerMult}, ${SITES[id].ledgerBonus}`,
            }),
          ),
        );
      }
      box.append(bonuses, el("h3", { text: "Restored in this Watershed" }));
      const list = el("div", { class: "list" });
      for (const entry of meta.ledger) {
        list.append(
          el(
            "div",
            { class: "list-row" },
            icon(siteIcon(entry.siteId), 32),
            el("b", { text: entry.count > 1 ? `${SITES[entry.siteId].name} ×${entry.count}` : SITES[entry.siteId].name }),
            el("span", {
              class: "grow",
              text: `Most grown ${game.fmt(entry.biomass)} · fastest ${formatDuration(entry.seconds)}`,
            }),
            el("span", { class: "tag good", text: `Best ${game.fmt(entry.seeds)} Seeds` }),
          ),
        );
      }
      box.append(list);
      this.appendRecords(box);
      return box;
    });
  }

  /** All-time records for each kind of site, and the most recent runs. */
  private appendRecords(box: HTMLElement): void {
    const game = this.game;
    const meta = game.state.meta;
    const played = SITE_IDS.filter((id) => meta.stats[id].runs > 0);
    if (played.length === 0) return;
    box.append(el("h3", { text: "Records" }));
    const records = el("div", { class: "list" });
    for (const id of played) {
      const stats = meta.stats[id];
      records.append(
        el(
          "div",
          { class: "list-row" },
          icon(siteIcon(id), 32),
          el("b", { text: SITES[id].name }),
          el("span", {
            class: "grow",
            text: `${stats.runs} ${stats.runs === 1 ? "run" : "runs"} · fastest ${formatDuration(stats.fastest)} · best ${game.fmt(stats.bestSeeds)} Seeds with`,
          }),
          layoutIcons(stats.bestLayout),
        ),
      );
    }
    box.append(records);
    if (meta.history.length === 0) return;
    box.append(el("h3", { text: "Recent runs" }));
    const history = el("div", { class: "list" });
    for (const run of [...meta.history].reverse()) {
      const perMinute = run.seconds > 0 ? run.seeds.div(run.seconds / 60) : run.seeds;
      history.append(
        el(
          "div",
          { class: "list-row" },
          icon(siteIcon(run.siteId), 32),
          el("b", { text: SITES[run.siteId].name }),
          el("span", {
            class: "grow",
            text: `${formatDuration(run.seconds)} · ${game.fmt(perMinute)} Seeds a minute${run.cultivars.length > 0 ? ` · ${run.cultivars.map((id) => CULTIVARS[id].name).join(", ")}` : ""}`,
          }),
          layoutIcons(run.layout),
          el("span", { class: "tag good", text: `+${game.fmt(run.seeds)} Seeds` }),
        ),
      );
    }
    box.append(history);
  }

  // ----------------------------------------------------------- watershed

  showWatershed(): void {
    this.open(
      "Watershed",
      () => {
        const game = this.game;
        const state = game.state;
        const meta = state.meta;
        const here: RegionId = currentRegion(state);
        const home = REGIONS[here];
        const region: RegionId = this.watershedView ?? here;
        const def = REGIONS[region];
        const reached = reachedSites(meta, region);
        const box = el("div", { class: "stack" });
        box.append(
          el(
            "div",
            { class: "row" },
            icon("icons/res_links.png", 32),
            el("b", { class: "big", text: `${meta.links} ${meta.links === 1 ? "Link" : "Links"} to spend` }),
          ),
          el("p", {
            class: "muted",
            text:
              meta.linksTotal > 0
                ? `${meta.linksTotal} earned in total: every Handover pays ×${game.fmt(linkSeedMult(meta.linksTotal))} Seeds. Spending Links never reduces that. Corridors are permanent.`
                : `Restore all five kinds of ${def.name} site, then connect them into one Watershed. That gives up your Seeds, Seed Bank and Ledger for Links, which build the corridors below and multiply the Seeds of every Handover after.`,
          }),
        );

        // Regions: every one has its own five sites and its own corridors. Links are shared.
        if (meta.watersheds > 0 || meta.linksTotal > 0 || REGION_IDS.some((id) => id !== here && regionUnlocked(meta, id))) {
          const tabs = el("div", { class: "row wrap" });
          for (const id of REGION_IDS) {
            const open = regionUnlocked(meta, id);
            tabs.append(
              el("button", {
                class: `toggle ${id === region ? "on" : ""}`,
                text: id === here ? `${REGIONS[id].name} (here)` : REGIONS[id].name,
                disabled: !open,
                title: open ? REGIONS[id].blurb : "Connect a Watershed to reach it",
                onclick: () => {
                  this.watershedView = id;
                  this.rerender();
                },
              }),
            );
          }
          box.append(tabs);
          box.append(el("p", { class: "muted", text: def.rule ? `${def.blurb} ${def.rule}` : def.blurb }));
        }

        // The network: five sites, and a line for every corridor.
        const web = el("div", { class: "web" });
        web.style.width = `${NET.width}px`;
        web.style.height = `${NET.height}px`;
        const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("class", "web-lines");
        svg.setAttribute("viewBox", `0 0 ${NET.width} ${NET.height}`);
        const centre = (siteId: SiteId): { x: number; y: number } => {
          const at = NET_POSITION[def.sites.indexOf(siteId)] ?? NET_POSITION[0];
          return { x: at.x + NET.node.w / 2, y: at.y + NET.node.h / 2 };
        };
        for (const id of PERK_IDS) {
          const perk = PERKS[id];
          if (perk.region !== region) continue;
          const from = centre(perk.between[0]);
          const to = centre(perk.between[1]);
          const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
          line.setAttribute("x1", String(from.x));
          line.setAttribute("y1", String(from.y));
          line.setAttribute("x2", String(to.x));
          line.setAttribute("y2", String(to.y));
          if (meta.perks[id]) line.setAttribute("class", "lit");
          svg.append(line);
        }
        web.append(svg);
        def.sites.forEach((siteId, index) => {
          const at = NET_POSITION[index] ?? NET_POSITION[0];
          const entry = meta.ledger.find((item) => item.siteId === siteId);
          const standing = entry ? standingOf(entry.seeds) : 0;
          const node = el(
            "div",
            { class: `web-node ${reached.includes(siteId) ? "lit" : ""}` },
            icon(siteIcon(siteId), 32),
            el(
              "div",
              { class: "grow" },
              el("b", { text: SITES[siteId].name }),
              el("span", {
                class: entry ? "up" : "muted",
                text: entry ? `Best ${game.fmt(entry.seeds)} Seeds` : "Not restored yet",
              }),
              el("span", { class: "muted", text: `Standing ${standing}` }),
            ),
          );
          node.style.left = `${at.x}px`;
          node.style.top = `${at.y}px`;
          node.style.width = `${NET.node.w}px`;
          node.style.minHeight = `${NET.node.h}px`;
          web.append(node);
        });
        box.append(el("div", { class: "web-scroll" }, web));

        // Corridors
        box.append(
          el("h3", { text: "Corridors" }),
          el("p", {
            class: "muted",
            text: `Each corridor joins two kinds of site and changes a rule for good. They grow outward from the ${SITES[def.root].name}: a corridor can be built once one of its ends is reached.`,
          }),
        );
        const corridors = el("div", { class: "branch-nodes" });
        for (const id of PERK_IDS) {
          const perk = PERKS[id];
          if (perk.region !== region) continue;
          const owned = meta.perks[id];
          const blocker = perkBlocker(state, id);
          const [a, b] = perk.between;
          const waiting = !owned && !reached.includes(a) && !reached.includes(b);
          corridors.append(
            el(
              "button",
              {
                class: `node ${owned ? "owned" : ""} ${waiting ? "waiting" : ""}`,
                disabled: blocker !== null,
                title: blocker && !owned ? blocker : perk.effects.map(effectText).join(" · "),
                onclick: () => {
                  game.buildCorridor(id);
                  this.rerender();
                },
              },
              el("span", { class: "node-after", text: `${SITES[a].name} to ${SITES[b].name}` }),
              el("b", { text: perk.name }),
              el("span", { text: perk.blurb }),
              el("span", {
                class: `node-cost ${owned ? "up" : blocker && !waiting ? "down" : ""}`,
                text: owned ? "Built" : `${perk.cost} Links`,
              }),
            ),
          );
        }
        box.append(corridors);

        // Connect
        const ready = canConnect(state);
        const links = linksForConnect(meta, here);
        const restored = home.sites.filter((siteId) => meta.ledger.some((entry) => entry.siteId === siteId)).length;
        const choices = REGION_IDS.filter((id) => regionUnlocked(meta, id, true));
        const next: RegionId = this.connectNext && choices.includes(this.connectNext) ? this.connectNext : here;
        box.append(el("h3", { text: "Connect the Watershed" }));
        const standings = el("div", { class: "list" });
        for (const siteId of home.sites) {
          const entry = meta.ledger.find((item) => item.siteId === siteId);
          const standing = entry ? standingOf(entry.seeds) : 0;
          const next = seedsForStanding(standing + 1);
          standings.append(
            el(
              "div",
              { class: `list-row ${entry ? "owned" : "missing"}` },
              icon(siteIcon(siteId), 32),
              el("b", { text: SITES[siteId].name }),
              el("span", {
                class: "grow",
                text: entry
                  ? `Best ${game.fmt(entry.seeds)} Seeds · next at ${game.fmt(next)}`
                  : "Not restored in this Watershed yet.",
              }),
              el("span", { class: `tag ${standing > 0 ? "good" : ""}`, text: `${standing} ${standing === 1 ? "Link" : "Links"}` }),
            ),
          );
        }
        const after = linkSeedMult(meta.linksTotal + links);
        const stock = seedsAfterConnect(meta.linksTotal + links);
        box.append(
          el("p", {
            text: ready
              ? `Connecting now pays ${links} ${links === 1 ? "Link" : "Links"}. Each site gives one Link for its first Seed, and one more every time its best single Handover doubles.`
              : `${restored} of ${home.sites.length} kinds of ${home.name} site restored. All ${home.sites.length} must be in the Ledger before they can be connected.`,
          }),
          standings,
          el("p", {
            class: "muted",
            text: `Connecting gives up your Seeds, the Seed Bank, the Ledger and the site you are on. Links, corridors, achievements, records and unlocked plants are kept, and every kind of site you have unlocked stays open. You would begin with ${game.fmt(stock)} Seeds, and Handovers would pay ×${game.fmt(after)} Seeds.`,
          }),
        );
        // Where the next Watershed is. The first Connect opens the second region.
        if (choices.length > 1) {
          const picker = el("div", { class: "row wrap" }, el("b", { text: "The next Watershed:" }));
          for (const id of choices) {
            picker.append(
              el("button", {
                class: `toggle ${id === next ? "on" : ""}`,
                text: regionUnlocked(meta, id) ? REGIONS[id].name : `${REGIONS[id].name} (new)`,
                title: REGIONS[id].blurb,
                onclick: () => {
                  this.connectNext = id;
                  this.rerender();
                },
              }),
            );
          }
          box.append(picker);
          if (REGIONS[next].rule) box.append(el("p", { class: "muted", text: `${REGIONS[next].name}: ${REGIONS[next].rule}` }));
        }
        box.append(
          el(
            "div",
            { class: "row end" },
            el("button", {
              class: "btn btn-green btn-big",
              text: !ready ? "Not every site is restored" : links <= 0 ? "No Links to earn yet" : `Connect for ${links} ${links === 1 ? "Link" : "Links"}`,
              disabled: !ready || links <= 0,
              onclick: () => {
                void this.confirm(
                  "Connect the Watershed?",
                  `You will earn ${links} ${links === 1 ? "Link" : "Links"} and start again at the ${SITES[REGIONS[next].root].name} with ${game.fmt(stock)} Seeds, an empty Seed Bank and an empty Ledger. This cannot be undone.`,
                  "Connect",
                ).then((yes) => {
                  if (yes) {
                    this.watershedView = null;
                    this.connectNext = null;
                    game.connect(next);
                  }
                  else this.showWatershed();
                });
              },
            }),
          ),
        );
        return box;
      },
      { live: true },
    );
  }

  // ---------------------------------------------------------- automation

  showAutomation(): void {
    this.open("Automation", () => {
      const game = this.game;
      const state = game.state;
      const auto = state.meta.automation;
      const mods = game.rates.mods;
      const run = state.run;
      const box = el("div", { class: "stack" });
      const again = (change: () => void) => (): void => {
        change();
        game.refresh();
        this.rerender();
      };
      const locked = (name: string, where: string): HTMLElement =>
        el("p", { class: "muted", text: `${name}: not yet. ${where}` });

      // Planting
      box.append(el("h3", { text: "Planting" }));
      const gardener = mods.param("autoBuy") > 0;
      if (gardener || mods.param("autoPlant") > 0) {
        box.append(
          el("p", {
            class: "muted",
            text: gardener
              ? "The Gardener plants more of whatever already grows on the site, spending a little of the Biomass in hand on each. Switch a plant off to keep it at the number you chose."
              : "Self-Seeding plants Pioneer Grass, spending a little of the Biomass in hand.",
          }),
        );
        const plants = el("div", { class: "row wrap" });
        for (const id of ORGANISM_IDS) {
          if (!gardener && id !== "grass") continue;
          if (!organismUnlocked(state.meta, id)) continue;
          plants.append(toggle(ORGANISMS[id].name, auto.plant[id], again(() => (auto.plant[id] = !auto.plant[id]))));
        }
        box.append(plants);
      } else {
        box.append(locked("Self-Seeding and the Gardener", "They are in the Seed Bank."));
      }

      // Layout
      box.append(el("h3", { text: "Site Plans" }));
      if (mods.param("sitePlans") > 0) {
        const plan = auto.plans[run.siteId];
        box.append(
          el("p", {
            class: "muted",
            text: "Each kind of site keeps the layout it was last handed over with, and lays it out again as patches open. A patch you set yourself is left alone.",
          }),
          el(
            "div",
            { class: "row wrap" },
            toggle("Site Plans", auto.plansOn, again(() => (auto.plansOn = !auto.plansOn))),
            el("span", { text: `Plan for the ${SITES[run.siteId].name}:` }),
            plan && plan.some((habitat) => habitat) ? layoutIcons(plan) : el("span", { class: "muted", text: "none yet" }),
            el("button", {
              class: "btn btn-small",
              text: "Use the layout as it is now",
              onclick: () => {
                game.rememberLayout();
                this.rerender();
              },
            }),
          ),
        );
      } else {
        box.append(locked("Site Plans", "A corridor in the Watershed."));
      }

      // Soil
      box.append(el("h3", { text: "Soil Crew" }));
      if (mods.param("autoSoil") > 0) {
        const habitats = el("div", { class: "row wrap" });
        habitats.append(toggle("Soil Crew", auto.soilOn, again(() => (auto.soilOn = !auto.soilOn))));
        const grown = HABITAT_IDS.filter((id) =>
          REGION_IDS.some((region) => regionUnlocked(state.meta, region) && regionHabitats(region).includes(id)),
        );
        for (const id of grown) {
          habitats.append(toggle(HABITATS[id].name, auto.soil[id], again(() => (auto.soil[id] = !auto.soil[id]))));
        }
        box.append(
          el("p", {
            class: "muted",
            text: "Spends Nutrients on soil as they come in, always on the shallowest patch of a habitat it is allowed to work on.",
          }),
          habitats,
        );
      } else {
        box.append(locked("Soil Crew", "A corridor in the Watershed."));
      }

      // Handover
      box.append(el("h3", { text: "Stewards" }));
      if (mods.param("autoHandover") > 0) {
        const seedsInput = el("input", {
          class: "input",
          type: "number",
          min: "0",
          step: "1",
          value: String(auto.handoverMinSeeds),
          "aria-label": "Least Seeds for a Handover",
        });
        seedsInput.addEventListener("change", () => {
          const value = Number(seedsInput.value);
          auto.handoverMinSeeds = Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
          this.rerender();
        });
        const rules = el("div", { class: "row wrap" });
        for (const { rule, name, hint } of NEXT_SITE_RULES) {
          rules.append(
            el("button", {
              class: `btn btn-small toggle ${auto.nextSite === rule ? "on" : ""}`,
              text: name,
              title: hint,
              onclick: again(() => (auto.nextSite = rule)),
            }),
          );
        }
        box.append(
          el("p", {
            class: "muted",
            text: "Hand a site over as soon as it is Self-sustaining, choose the next one, and draft the cultivars you last drafted there (or the first on offer). They keep working while you are away.",
          }),
          el(
            "div",
            { class: "row wrap" },
            toggle("Stewards", auto.handoverOn, again(() => (auto.handoverOn = !auto.handoverOn))),
            el("span", { text: "Wait for at least" }),
            seedsInput,
            el("span", { text: "Seeds" }),
          ),
          el("div", { class: "row wrap" }, el("span", { text: "Then go to:" }), rules),
        );
        if (auto.handoverOn && auto.handoverMinSeeds > 0 && run.functions.selfSustaining) {
          box.append(
            el("p", {
              class: "rule",
              text: `This site is ready and would pay ${game.fmt(seedsForHandover(state))} Seeds. The Stewards are waiting for ${game.fmt(auto.handoverMinSeeds)}.`,
            }),
          );
        }
      } else {
        box.append(locked("Stewards", "A corridor in the Watershed."));
      }
      return box;
    });
  }

  // ------------------------------------------------------------ food web

  showFoodWeb(): void {
    this.open(
      "Food Web",
      () => {
        const game = this.game;
        const run = game.state.run;
        const mods = game.rates.mods;
        const box = el("div", { class: "stack" });
        const here = speciesPresent(run).length;
        const locals = regionAnimals(SITES[run.siteId].region);
        box.append(
          el("p", {
            text: `Animals are not bought. Each species arrives once the site suits it, never leaves, and grows toward what the site can feed. ${BALANCE.roleThreshold} animals fill a role; three filled roles in a row make a chain.`,
          }),
          el("p", { class: "muted", text: `${here} of ${locals.length} species here. Animals stay with the site at Handover.` }),
        );

        // The web itself: roles as boxes, "is eaten by" as lines running left to right.
        const ns = "http://www.w3.org/2000/svg";
        const svg = document.createElementNS(ns, "svg");
        svg.setAttribute("viewBox", `0 0 ${WEB.width} ${WEB.height}`);
        svg.setAttribute("class", "web-lines");
        for (const [prey, predator] of ROLE_LINKS) {
          const from = WEB_POSITION[prey];
          const to = WEB_POSITION[predator];
          const line = document.createElementNS(ns, "line");
          line.setAttribute("x1", String(from.x + WEB.node.w));
          line.setAttribute("y1", String(from.y + WEB.node.h / 2));
          line.setAttribute("x2", String(to.x));
          line.setAttribute("y2", String(to.y + WEB.node.h / 2));
          const both = roleLit(run, prey) && roleLit(run, predator);
          line.setAttribute("class", both ? "lit" : "");
          svg.append(line);
        }
        const web = el("div", { class: "web" });
        web.style.width = `${WEB.width}px`;
        web.style.height = `${WEB.height}px`;
        web.append(svg);
        for (const role of ROLE_IDS) {
          const def = ROLES[role];
          const position = WEB_POSITION[role];
          const population = Math.floor(rolePopulation(run, role));
          const lit = roleLit(run, role);
          const node = el(
            "div",
            { class: `web-node ${lit ? "lit" : ""}`, title: lit ? `${def.name} are filled: ${def.blurb}` : `Fill it for ${def.blurb}` },
            icon(roleIcon(role), 32),
            el(
              "div",
              { class: "grow" },
              el("b", { text: def.name }),
              el("span", { class: lit ? "up" : "muted", text: def.blurb }),
              el("span", { class: "muted", text: lit ? `${population} animals` : `${population} of ${BALANCE.roleThreshold} animals` }),
            ),
          );
          node.style.left = `${position.x}px`;
          node.style.top = `${position.y}px`;
          node.style.width = `${WEB.node.w}px`;
          node.style.height = `${WEB.node.h}px`;
          web.append(node);
        }
        box.append(el("div", { class: "web-scroll" }, web));

        box.append(el("h3", { text: "Chains" }));
        const chains = el("div", { class: "list" });
        for (const id of CHAIN_IDS) {
          const def = CHAINS[id];
          const filled = def.roles.filter((role) => roleLit(run, role)).length;
          const lit = chainLit(run, id);
          chains.append(
            el(
              "div",
              { class: `list-row ${lit ? "owned" : ""}` },
              el("div", { class: "row chain-icons" }, ...def.roles.map((role) => icon(roleIcon(role), 32, ROLES[role].name))),
              el(
                "div",
                { class: "grow" },
                el("b", { text: `${def.name}: ${def.blurb}` }),
                el("span", { text: def.roles.map((role) => ROLES[role].name).join(" → ") }),
              ),
              el("span", { class: `tag ${lit ? "good" : ""}`, text: lit ? "Complete" : `${filled} of 3 roles` }),
            ),
          );
        }
        box.append(chains);

        box.append(el("h3", { text: "Species" }));
        const species = el("div", { class: "list" });
        for (const role of ROLE_IDS) {
          for (const id of locals) {
            const def = ANIMALS[id];
            if (def.role !== role) continue;
            const population = run.animals[id];
            const roleMult = mods.mult(`animal.${role}`);
            let status: string;
            if (population > 0) {
              const capacity = animalCapacity(run, id, roleMult);
              status = `${Math.floor(population)} here · the site can feed ${Math.floor(capacity)}`;
            } else if (roleMult <= 0) {
              status = "Cannot live on this site";
            } else {
              const needs = def.arrives.flatMap((req) => requirementLines(req, requirementProgress(run, mods, req), run.siteId, bannedHabitats(run)));
              status = `Arrives with ${needs
                .filter((line) => !line.alt)
                .map((line) => (line.met ? `${line.label} ✓` : `${line.label} (${line.value})`))
                .join(", ")}`;
            }
            species.append(
              el(
                "div",
                { class: `list-row ${population > 0 ? "owned" : ""}`, title: def.blurb },
                el("div", { class: "sprite-box" }, sprite(animalSprite(id), 2)),
                el(
                  "div",
                  { class: "grow" },
                  el("b", { text: def.name }),
                  el("span", { text: `${ROLES[role].name} · lives in the ${HABITATS[def.home].name} · ${status}` }),
                ),
              ),
            );
          }
        }
        box.append(species);
        return box;
      },
      { live: true },
    );
  }

  // -------------------------------------------------------- achievements

  showAchievements(): void {
    this.open(
      "Almanac",
      () => {
        const game = this.game;
        const meta = game.state.meta;
        const earned = achievementCount(meta);
        const step = BALANCE.achievementStep;
        const doubled = Math.floor(earned / step);
        const next = (doubled + 1) * step;
        const box = el("div", { class: "stack" });
        const sets = CODEX_SET_IDS.filter((id) => codexSetDone(meta, CODEX_SETS[id])).length;
        const tab = (name: "medals" | "codex", text: string): HTMLButtonElement =>
          el("button", {
            class: `btn btn-small toggle ${this.almanacTab === name ? "on" : ""}`,
            text,
            onclick: () => {
              this.almanacTab = name;
              this.rerender();
            },
          });
        box.append(
          el(
            "div",
            { class: "row wrap" },
            tab("medals", `Achievements ${earned}/${ACHIEVEMENT_IDS.length}`),
            tab("codex", `Codex ${sets}/${CODEX_SET_IDS.length} sets`),
          ),
        );
        if (this.almanacTab === "codex") {
          box.append(this.buildCodex());
          return box;
        }
        box.append(
          el("p", {
            text: `${earned} of ${ACHIEVEMENT_IDS.length} earned: all Biomass ×${game.fmt(BALANCE.achievementMult ** doubled)}. Every ${step} multiply it by ${BALANCE.achievementMult} again, for good.${
              next <= ACHIEVEMENT_IDS.length ? ` ${next - earned} more to the next.` : ""
            }`,
          }),
        );
        const grid = el("div", { class: "medals" });
        for (const id of ACHIEVEMENT_IDS) {
          const def = ACHIEVEMENTS[id];
          const has = meta.achievements[id];
          let progress = "";
          if (!has) {
            const p = achievementProgress(game.state, def.test);
            progress = p.target > 1 ? `${game.fmt(p.current)} / ${game.fmt(p.target)}` : "";
          }
          grid.append(
            el(
              "div",
              { class: `medal ${has ? "earned" : ""}` },
              icon(has ? "icons/medal.png" : "icons/medal_locked.png", 32),
              el(
                "div",
                { class: "grow" },
                el("b", { text: def.name }),
                el("span", { text: def.blurb }),
                progress ? el("span", { class: "muted", text: progress }) : null,
              ),
            ),
          );
        }
        box.append(grid);
        return box;
      },
      { live: true },
    );
  }

  /** The Seed Vault: cultivars kept for good, and which of them each kind of site starts with. */
  private buildVault(): HTMLElement {
    const game = this.game;
    const { meta, run } = game.state;
    const box = el("div", { class: "stack" });
    const slots = vaultSlots(game.state);
    box.append(
      el("p", {
        class: "muted",
        text: `A cultivar grown through ${BALANCE.vaultRuns} Handovers is kept here for good. Each kind of site may start with ${slots === 1 ? "one of them" : `${slots} of them`}, on top of the draft, from the next time you arrive there. Hard Ground can win more slots.`,
      }),
    );
    const sites = SITE_IDS.filter((id) => regionUnlocked(meta, SITES[id].region));
    const chosen: SiteId = this.vaultSite && sites.includes(this.vaultSite) ? this.vaultSite : (game.state.parked ?? run).siteId;
    const tabs = el("div", { class: "row wrap" });
    for (const id of sites) {
      const count = (meta.loadouts[id] ?? []).length;
      tabs.append(
        el("button", {
          class: `btn btn-small toggle ${id === chosen ? "on" : ""}`,
          text: count > 0 ? `${SITES[id].name} (${count})` : SITES[id].name,
          title: SITES[id].rule,
          onclick: () => {
            this.vaultSite = id;
            this.rerender();
          },
        }),
      );
    }
    box.append(tabs);
    const current = meta.loadouts[chosen] ?? [];
    box.append(
      el("h3", { text: `${SITES[chosen].name}: ${current.length} of ${slots} ${slots === 1 ? "slot" : "slots"} filled` }),
      el("p", { class: "rule", text: SITES[chosen].rule }),
    );
    // Kept cultivars first, then the ones on their way, nearest first.
    const known = CULTIVAR_IDS.filter((id) => meta.cultivarRuns[id] > 0).sort(
      (a, b) => Math.min(BALANCE.vaultRuns, meta.cultivarRuns[b]) - Math.min(BALANCE.vaultRuns, meta.cultivarRuns[a]),
    );
    if (known.length === 0) {
      box.append(el("p", { class: "muted", text: "Nothing yet. Hand a site over with a cultivar growing on it to begin." }));
      return box;
    }
    const cards = el("div", { class: "card-row" });
    for (const id of known) {
      const def = CULTIVARS[id];
      const runs = meta.cultivarRuns[id];
      const kept = vaulted(meta, id);
      const selected = current.includes(id);
      const blocker = selected ? null : loadoutBlocker(game.state, chosen, id);
      cards.append(
        el(
          "button",
          {
            class: `card ${selected ? "selected" : ""}`,
            disabled: blocker !== null,
            title: blocker ?? (selected ? "Take it out of this site's start" : "Start this kind of site with it"),
            onclick: () => {
              game.loadout(chosen, id);
              this.rerender();
            },
          },
          icon(`icons/org_${def.icon}.png`, 48),
          el("b", { text: def.name }),
          el("span", { class: "up", text: def.upside }),
          el("span", { class: "down", text: def.downside }),
          el("span", {
            class: "muted",
            text: selected ? "Starts here" : kept ? (blocker ?? "In the Vault") : `${runs} of ${BALANCE.vaultRuns} Handovers`,
          }),
        ),
      );
    }
    box.append(cards);
    return box;
  }

  // --------------------------------------------------------- hard ground

  showHardGround(): void {
    this.open(
      "Hard Ground",
      () => {
        const game = this.game;
        const { meta, run } = game.state;
        const box = el("div", { class: "stack" });
        const won = CHALLENGE_IDS.filter((id) => meta.challenges[id]).length;
        box.append(
          el("p", {
            text: `${won} of ${CHALLENGE_IDS.length} won. Each attempt is a kind of site played from nothing, under one hard rule: a fixed kit from the Seed Bank, a fixed offer of cultivars, and nothing else you own. Nothing is lost by trying. The site you are on waits exactly as you leave it, and an attempt can be started over as often as you like. Winning one changes a rule for good.`,
          }),
        );
        if (run.challenge) {
          const def = CHALLENGES[run.challenge];
          const status = challengeStatus(game.state);
          const back = game.state.parked ? SITES[game.state.parked.siteId].name : SITES[REGIONS.urban.root].name;
          const line =
            status === "won"
              ? `Won. ${def.rewardText}`
              : status === "late"
                ? `Out of time: ${formatDuration(run.time)} gone, ${formatDuration(def.par)} allowed. Start over with another build, or come back later.`
                : def.par > 0
                  ? `${formatDuration(run.time)} gone of ${formatDuration(def.par)}. The site must be Self-sustaining by then.`
                  : `${formatDuration(run.time)} gone. No time limit: make the site Self-sustaining.`;
          box.append(
            el(
              "div",
              { class: `callout ${status === "won" ? "good" : status === "late" ? "bad" : ""}` },
              el("b", { text: `In progress: ${def.name} at the ${SITES[def.site].name}` }),
              el("p", { class: "rule", text: def.rule }),
              el("p", { text: line }),
              el(
                "div",
                { class: "row end" },
                el("button", {
                  class: "btn",
                  text: "Start over",
                  onclick: () => {
                    game.restartAttempt();
                    this.close();
                  },
                }),
                el("button", {
                  class: `btn ${status === "won" ? "btn-green btn-big" : ""}`,
                  text: `Return to the ${back}`,
                  onclick: () => {
                    game.leaveAttempt();
                    this.close();
                  },
                }),
              ),
            ),
          );
        }
        const list = el("div", { class: "list" });
        for (const id of CHALLENGE_IDS) {
          const def = CHALLENGES[id];
          const done = meta.challenges[id];
          const blocker = challengeBlocker(game.state, id);
          const hinted = this.hints.has(id);
          list.append(
            el(
              "div",
              { class: `list-row attempt ${done ? "owned" : ""}` },
              icon(siteIcon(def.site), 48, SITES[def.site].name),
              el(
                "div",
                { class: "grow" },
                el("b", { text: `${def.name} · ${SITES[def.site].name}${done ? " · won" : ""}` }),
                el("span", { class: "muted", text: def.blurb }),
                el("span", { class: "rule", text: def.rule }),
                el("span", {
                  text: `${def.par > 0 ? `Self-sustaining inside ${formatDuration(def.par)}` : "No time limit"} · Offer: ${def.offers.map((offer) => CULTIVARS[offer].name).join(", ")}`,
                }),
                el("span", { class: "up", text: `${done ? "Yours" : "Reward"}: ${def.rewardText}` }),
                hinted ? el("span", { class: "muted", text: `One way through: ${def.hint}` }) : null,
              ),
              el(
                "div",
                { class: "stack" },
                el("button", {
                  class: `btn ${done ? "" : "btn-green"}`,
                  text: done ? "Play again" : "Begin",
                  disabled: blocker !== null,
                  title: blocker ?? `Kit: ${def.kit.map((upgrade) => SEED_UPGRADES[upgrade].name).join(", ")}`,
                  onclick: () => {
                    if (game.beginAttempt(id)) this.close();
                  },
                }),
                el("button", {
                  class: "btn btn-small",
                  text: hinted ? "Hide the hint" : "A way through",
                  onclick: () => {
                    if (hinted) this.hints.delete(id);
                    else this.hints.add(id);
                    this.rerender();
                  },
                }),
                blocker && !run.challenge ? el("span", { class: "muted", text: blocker }) : null,
              ),
            ),
          );
        }
        box.append(list);
        return box;
      },
      { live: true },
    );
  }

  /** The Codex: everything met, in sets. A finished set changes a rule for good. */
  private buildCodex(): HTMLElement {
    const meta = this.game.state.meta;
    const box = el("div", { class: "stack" });
    const done = CODEX_SET_IDS.filter((id) => codexSetDone(meta, CODEX_SETS[id])).length;
    box.append(
      el("p", {
        text: `${done} of ${CODEX_SET_IDS.length} sets complete. Everything that has ever grown, arrived or been drafted on one of your sites is kept here, through every Watershed. A complete set changes a rule for good.`,
      }),
    );
    for (const setId of CODEX_SET_IDS) {
      const set = CODEX_SETS[setId];
      const { seen, total } = codexSetProgress(meta, set);
      const complete = seen >= total;
      box.append(
        el(
          "div",
          { class: "row" },
          el("h3", { text: `${set.name}: ${seen} of ${total}` }),
          el("span", { class: complete ? "up" : "muted", text: complete ? `Complete: ${set.bonus}` : `When complete: ${set.bonus}` }),
        ),
      );
      const grid = el("div", { class: "medals" });
      const entry = (known: boolean, image: HTMLElement, name: string, text: string): void => {
        grid.append(
          el(
            "div",
            { class: `medal ${known ? "earned" : "unmet"}` },
            el("div", { class: "sprite-box" }, known ? image : el("span", { class: "muted", text: "?" })),
            el("div", { class: "grow" }, el("b", { text: known ? name : "Not yet met" }), known ? el("span", { text }) : null),
          ),
        );
      };
      for (const id of set.organisms ?? []) {
        entry(meta.seen.organisms[id], icon(`icons/org_${id}.png`, 32), ORGANISMS[id].name, ORGANISMS[id].blurb);
      }
      for (const id of set.animals ?? []) {
        const def = ANIMALS[id];
        entry(meta.seen.animals[id], sprite(animalSprite(id), 2), def.name, `${ROLES[def.role].name}. ${def.blurb}`);
      }
      for (const id of set.arrivals ?? []) {
        entry(meta.seen.arrivals[id], sprite(ARRIVAL_SPRITES[id].file, ARRIVAL_SPRITES[id].scale), ARRIVALS[id].name, ARRIVALS[id].blurb);
      }
      for (const id of set.cultivars ?? []) {
        const def = CULTIVARS[id];
        entry(meta.seen.cultivars[id], icon(`icons/org_${def.icon}.png`, 32), def.name, `${def.upside}. ${def.downside}.`);
      }
      box.append(grid);
    }
    return box;
  }

  // ----------------------------------------------------------- breakdown

  showBreakdown(): void {
    this.open(
      "Production Breakdown",
      () => {
        const game = this.game;
        const rates = game.rates;
        const run = game.state.run;
        const box = el("div", { class: "stack" });
        const table = (rows: [string, string, string?][]): HTMLElement => {
          const t = el("div", { class: "table" });
          for (const [a, b, c] of rows) {
            t.append(el("span", { text: a }), el("b", { text: b }), el("span", { class: "muted", text: c ?? "" }));
          }
          return t;
        };

        const total = rates.biomassPerSec;
        box.append(el("h3", { text: `Biomass: ${game.fmt(total)}/s` }));
        box.append(
          table(
            ORGANISM_IDS.filter((id) => run.organisms[id] > 0 && ORGANISMS[id].biomass > 0).map((id) => {
              const net = rates.byOrganism[id].net;
              const share = total.gt(0) ? net.div(total).toNumber() : 0;
              return [`${ORGANISMS[id].name} ×${run.organisms[id]}`, `${game.fmt(net)}/s`, formatPercent(share)];
            }),
          ),
        );

        box.append(el("h3", { text: "Habitats" }));
        box.append(
          table(
            regionHabitats(SITES[run.siteId].region).map((id) => {
              const patches = run.patches.filter((patch) => patch.open && patch.habitat === id);
              const detail = patches.map((patch) => `soil ${patch.soil}, ${formatPercent(patch.maturity)} grown`).join(" · ");
              const value = id === "compost" ? `×${game.fmt(rates.decompMult)} decomposition` : `×${game.fmt(rates.habitatMult[id])}`;
              return [`${HABITATS[id].name} (${patches.length})`, value, detail];
            }),
          ),
        );

        box.append(el("h3", { text: "Water" }));
        box.append(
          table([
            ["Stored", `${game.fmt(run.water)} / ${game.fmt(rates.waterCap)}`],
            ["Rain soaking in", `${game.fmt(rates.waterRain)}/s`, "more with every soil level on the site"],
            ["Reeds and Sedges capture", `${game.fmt(rates.waterCapture)}/s`, rates.raining ? "Rainstorm: the pool stays full" : "scales with their habitat"],
            ["Plants drink", `${game.fmt(rates.waterDemand)}/s`, `richer soil is thirstier; Moss divides it by ${rates.mossHold.toFixed(2)}`],
            ["Thirsty plants at", formatPercent(rates.waterEfficiency), rates.waterEfficiency < 1 ? "pool is empty" : ""],
          ]),
        );

        box.append(el("h3", { text: `Nutrients: ${game.fmt(rates.nutrientsPerSec)}/s` }));
        box.append(
          table([
            ["Litter falling", `${game.fmt(rates.litterPerSec)}/s`],
            ["Fungi can process", `${game.fmt(rates.decompCapacity)}/s`],
            ["Nutrients per litter", rates.nutrientYield.toFixed(2)],
          ]),
        );

        if (SITES[run.siteId].toxin > 0) {
          const poisoned = run.patches.filter((patch) => patch.toxin > 0).length;
          box.append(el("h3", { text: "Poisoned ground" }));
          box.append(
            table([
              ["Patches still poisoned", `${poisoned} of ${run.patches.length}`, "soil cannot be improved until a patch is clean"],
              ["Cleaning", `${game.fmt(rates.cleanupPerSec)}/s`, "Fungi, Worms and Lichen; a Compost Bed multiplies them"],
            ]),
          );
        }

        if (rates.mods.param("wildlife") > 0) {
          box.append(el("h3", { text: "Food Web" }));
          box.append(
            table([
              ["Species here", `${speciesPresent(run).length} of ${regionAnimals(SITES[run.siteId].region).length}`],
              ["Roles filled", `${ROLE_IDS.filter((role) => roleLit(run, role)).length} of ${ROLE_IDS.length}`, `${BALANCE.roleThreshold} animals fill a role`],
              ["Chains complete", `${CHAIN_IDS.filter((id) => chainLit(run, id)).length} of ${CHAIN_IDS.length}`],
            ]),
          );
        }

        box.append(el("h3", { text: "Active effects" }));
        const effects: [string, string, string?][] = rates.mods.lines.map((line) => [line.source, effectText(line.effect)]);
        // Boosts on a single patch are not site-wide modifiers, but they still belong in the list.
        if (run.tended !== null && game.env.active) effects.push(["Tending", `Patch ${run.tended + 1} ×${BALANCE.tendMult}`]);
        for (const buff of run.buffs) {
          if (buff.kind !== "soak" || buff.patch === null) continue;
          const left = formatDuration(Math.max(0, buff.expires - run.time));
          effects.push(["Rainstorm soak", `Patch ${buff.patch + 1} ×${BALANCE.soakMult}`, `${left} left`]);
        }
        if (effects.length === 0) box.append(el("p", { class: "muted", text: "None yet." }));
        else box.append(table(effects));
        return box;
      },
      { live: true },
    );
  }

  // ------------------------------------------------------------- offline

  showOffline(report: OfflineReport): void {
    this.open("While You Were Away", () => {
      const game = this.game;
      return el(
        "div",
        { class: "stack" },
        el("p", { text: `The site kept growing for ${formatDuration(report.seconds)}.` }),
        el(
          "div",
          { class: "stat-grid" },
          el("div", { class: "stat" }, el("span", { class: "stat-label", text: "Biomass grown" }), el("b", { text: `+${game.fmt(report.biomass)}` })),
          el("div", { class: "stat" }, el("span", { class: "stat-label", text: "Nutrients made" }), el("b", { text: `+${game.fmt(report.nutrients)}` })),
        ),
        report.capped
          ? el("p", { class: "muted", text: "Offline progress reached its limit. The Seed Bank can extend it." })
          : null,
        el("div", { class: "row end" }, el("button", { class: "btn btn-green", text: "Back to work", onclick: () => this.close() })),
      );
    });
  }

  // ------------------------------------------------------------ settings

  showSettings(): void {
    this.open("Settings", () => {
      const game = this.game;
      const settings = game.state.settings;
      const slider = (label: string, value: number, set: (v: number) => void): HTMLElement => {
        const input = el("input", { type: "range", min: "0", max: "1", step: "0.05", value: String(value) });
        input.addEventListener("input", () => {
          set(Number(input.value));
          game.applySettings();
        });
        return el("label", { class: "field" }, el("span", { text: label }), input);
      };
      const notation = el(
        "select",
        {},
        el("option", { value: "short", text: "Short (1.23M)" }),
        el("option", { value: "scientific", text: "Scientific (1.23e6)" }),
      );
      notation.value = settings.notation;
      notation.addEventListener("change", () => {
        settings.notation = notation.value === "scientific" ? "scientific" : "short";
      });
      const motion = el("input", { type: "checkbox" });
      motion.checked = settings.reducedMotion;
      motion.addEventListener("change", () => {
        settings.reducedMotion = motion.checked;
        game.applySettings();
      });

      const hints = el("input", { type: "checkbox" });
      hints.checked = settings.tutorial.show;
      hints.addEventListener("change", () => {
        settings.tutorial.show = hints.checked;
      });

      const saveText = el("textarea", { rows: "3", placeholder: "Paste a save here to import it", spellcheck: "false" });
      const status = el("span", { class: "muted" });
      return el(
        "div",
        { class: "stack" },
        slider("Sound effects", settings.sfxVolume, (v) => (settings.sfxVolume = v)),
        slider("Music", settings.musicVolume, (v) => (settings.musicVolume = v)),
        el("label", { class: "field" }, el("span", { text: "Numbers" }), notation),
        el("label", { class: "field" }, el("span", { text: "Reduced motion" }), motion),
        el("label", { class: "field" }, el("span", { text: "Tutorial hints" }), hints),
        el(
          "div",
          { class: "row" },
          el("button", {
            class: "btn",
            text: "Start the tutorial over",
            title: "Shows every hint again, from the first one.",
            onclick: () => {
              settings.tutorial = { show: true, done: [] };
              hints.checked = true;
              this.close();
            },
          }),
        ),
        el("h3", { text: "Save" }),
        el("p", { class: "muted", text: "The game saves itself every 30 seconds and when you leave." }),
        saveText,
        el(
          "div",
          { class: "row" },
          el("button", {
            class: "btn",
            text: "Export",
            onclick: () => {
              saveText.value = game.exportString();
              saveText.select();
              void navigator.clipboard?.writeText(saveText.value).catch(() => undefined);
              status.textContent = "Save text is in the box and copied.";
            },
          }),
          el("button", {
            class: "btn",
            text: "Import",
            onclick: () => {
              if (!saveText.value.trim()) {
                status.textContent = "Paste a save first.";
                return;
              }
              if (game.importString(saveText.value)) this.close();
              else status.textContent = "That is not a valid save.";
            },
          }),
          el("button", {
            class: "btn",
            text: "Save now",
            onclick: () => {
              game.save();
              status.textContent = "Saved.";
            },
          }),
          status,
        ),
        el(
          "div",
          { class: "row end" },
          el("button", {
            class: "btn btn-danger",
            text: "Erase everything",
            onclick: () => {
              void this.confirm(
                "Erase everything?",
                "This deletes your save, Seeds and Ledger and starts over from an empty parking lot. It cannot be undone.",
                "Erase",
                true,
              ).then((yes) => {
                if (yes) game.hardReset();
              });
            },
          }),
        ),
      );
    });
  }
}
