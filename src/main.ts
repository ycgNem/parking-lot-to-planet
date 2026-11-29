import "@fontsource/pixelify-sans/latin-400.css";
import "@fontsource/pixelify-sans/latin-500.css";
import "@fontsource/pixelify-sans/latin-600.css";
import "@fontsource/pixelify-sans/latin-700.css";
import "./style.css";

import { startLoop } from "./core/loop";
import { BALANCE } from "./data/balance";
import { SITES } from "./data/content";
import { loadGame, type SaveStore } from "./save/save";
import { litChains } from "./sim/foodweb";
import { Ambient } from "./ui/ambient";
import { loadAssets } from "./ui/assets";
import { AudioPlayer } from "./ui/audio";
import { Game } from "./ui/game";
import { Modals } from "./ui/modals";
import { Scene } from "./ui/scene";
import { Tutorial } from "./ui/tutorial";
import { View } from "./ui/view";

const AUTOSAVE_SECONDS = 30;
/** A gap this long (a hidden tab, a sleeping laptop) gets the "while you were away" summary. */
const AWAY_REPORT_SECONDS = 60;
const PANEL_REFRESH_SECONDS = 0.1;

/** localStorage can throw (private mode, blocked storage); fall back to memory so the game still runs. */
function openStore(): SaveStore {
  try {
    const probe = "parking-lot-to-planet/probe";
    window.localStorage.setItem(probe, "1");
    window.localStorage.removeItem(probe);
    return window.localStorage;
  } catch {
    const memory = new Map<string, string>();
    return {
      getItem: (key) => memory.get(key) ?? null,
      setItem: (key, value) => void memory.set(key, value),
      removeItem: (key) => void memory.delete(key),
    };
  }
}

async function main(): Promise<void> {
  const app = document.querySelector<HTMLDivElement>("#app");
  if (!app) throw new Error("#app root element is missing from index.html");

  const store = openStore();
  const loaded = loadGame(store, Date.now(), Math.floor(Math.random() * 2 ** 31));
  const audio = new AudioPlayer();

  // The view and modals need the game, and the game's hooks need the view: bind late.
  let view: View | null = null;
  let modals: Modals | null = null;
  const game = new Game(loaded.state, store, audio, {
    toast: (text, tone) => view?.toast(text, tone),
    float: (text, x, y) => view?.float(text, x, y),
    runChanged: () => modals?.ensureDraft(),
  });

  const report = game.applyOffline(Date.now());
  const assets = await loadAssets();

  modals = new Modals(document.body, game);
  view = new View(app, game, modals);
  const scene = new Scene(view.canvas, assets);
  const ambientCanvas = document.createElement("canvas");
  ambientCanvas.className = "ambient";
  ambientCanvas.setAttribute("aria-hidden", "true");
  document.body.prepend(ambientCanvas);
  const ambient = new Ambient(ambientCanvas, assets);
  const dialogsForTutorial = modals;
  const tutorial = new Tutorial(game, view, () => dialogsForTutorial.isOpen);
  game.scene = scene;

  // Dev builds expose the controller for play-testing from the console.
  if (import.meta.env.DEV) (window as unknown as { game: Game }).game = game;

  // "Here" means the page is on screen: a window left visible on a second monitor still counts.
  const isActive = (): boolean => !document.hidden;
  game.env.active = isActive();

  if (loaded.recovered) view.toast("Your save was damaged. Restored the backup.", "warn");
  if (report) modals.showOffline(report);
  else modals.ensureDraft();

  let sinceSave = 0;
  /** 0 to 1: how far the music has moved to the wild theme, which plays while a food chain is complete. */
  let wild = 0;
  /** 0 to 1: how far the music has moved from the city's themes to the Dry Country's. */
  let dry = SITES[game.state.run.siteId].region === "dryland" ? 1 : 0;
  let sincePanels = PANEL_REFRESH_SECONDS;
  const ui = view;
  const dialogs = modals;

  startLoop(
    {
      tick: (dt) => {
        game.env.active = isActive();
        game.tick(dt);
      },
      catchUp: (seconds) => {
        const away = game.catchUp(seconds);
        if (seconds >= AWAY_REPORT_SECONDS && !dialogs.isOpen) dialogs.showOffline(away);
      },
      frame: (time, dt) => {
        scene.draw(
          { state: game.state, selected: game.selected, time, reducedMotion: game.state.settings.reducedMotion },
          dt,
        );
        audio.setLife(scene.lifeLevel);
        ambient.draw(SITES[game.state.run.siteId].backdrop, scene.lifeLevel);
        tutorial.update();
        const wildTarget = litChains(game.state.run).length > 0 ? 1 : 0;
        wild += (wildTarget - wild) * Math.min(1, dt * 0.4);
        if (Math.abs(wildTarget - wild) < 0.005) wild = wildTarget;
        audio.setWild(wild);
        const dryTarget = SITES[game.state.run.siteId].region === "dryland" ? 1 : 0;
        dry += (dryTarget - dry) * Math.min(1, dt * 0.4);
        if (Math.abs(dryTarget - dry) < 0.005) dry = dryTarget;
        audio.setDry(dry);
        audio.update();
        sincePanels += dt;
        if (sincePanels >= PANEL_REFRESH_SECONDS) {
          sincePanels = 0;
          ui.update();
          dialogs.update();
          if (!dialogs.isOpen) dialogs.ensureDraft();
        }
        sinceSave += dt;
        if (sinceSave >= AUTOSAVE_SECONDS) {
          sinceSave = 0;
          game.save();
        }
      },
    },
    BALANCE.tickSeconds,
  );

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) game.save();
  });
  window.addEventListener("beforeunload", () => game.save());
  // Browsers only allow sound after a real gesture, and which events count differs between mouse,
  // touch and keyboard, so every kind of gesture tries until the music is actually playing.
  for (const type of ["pointerdown", "pointerup", "keydown"] as const) {
    window.addEventListener(type, () => audio.unlock());
  }
}

void main();
