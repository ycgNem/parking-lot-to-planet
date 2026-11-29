# Parking Lot to Planet

A single-screen 2D incremental game. Read these before changing anything:

- `docs/DESIGN.md` — mechanics, formulas, prestige layers. The source of truth for what the game is.
- `docs/MILESTONES.md` — build order, in five large milestones.
- `docs/ART.md` and `art/manifest.json` — art rules and the PixelLab work queue.

**Status:** M1, M2 and M3 are built: the full loop on five Urban sites and five in the Dry Country, 15 plants, 26 cultivars, a 22-upgrade Seed Bank, the Food Web (21 animals, three chains), the Watershed layer (Standing, Links, 16 corridors, automation, run records), the Seed Vault, ten Hard Ground attempts, the Codex, 60 achievements, 183 assets, saves and offline progress. It has been tested by script and by a balance bot, not yet by a person; the open items are listed under each milestone's "Done when" and "Still open". Next is M4, starting from the Planet-layer review in DESIGN §12.

## Scope

- **Milestones are large on purpose.** They are sized for long sessions. Take on a whole milestone and finish every checkbox and "done when" line; do not split it into smaller deliverables or stop at a partial hand-off.
- **Art is real from M1. There is no graybox stage and no placeholder art, ever.** Generate a feature's sprites before or alongside building it.
- One milestone at a time, in order.

## Commands

- `npm run dev` — dev server
- `npm run typecheck` — `tsc --noEmit`
- `npm test` — Vitest
- `npm run build` — typecheck, then production build to `dist/`
- `npm run balance` — a headless bot plays scripted strategies and prints the pacing of each run. Run it after any change to `balance.ts`, content or the simulation. Modes (the header of `tools/balance.ts` lists them all):
  - `-- Dry` runs only the strategies whose name starts with "Dry"; `-- openings` plays every opening on every site.
  - `-- search [n] [dryland]` plays n patch layouts per site and prints the best and worst.
  - `-- watershed [links] [hours] [dryland]` plays three Watersheds, the later two unattended; `-- hold` measures a finished site that is held; `-- dry` plays the five Dry Country sites in order.
  - `-- challenges [n] [name]` plays every Hard Ground attempt: its known way through, the site's usual build, and n other layouts with every pair of cultivars. Run it after changing an attempt, the kit or anything it leans on, and keep `SOLUTIONS` in `tools/balance.ts` and each attempt's `hint` and `par` in step with what it finds.
  - `-- vault [dryland]` measures what one more cultivar from the Seed Vault is worth on each kind of site.

## Stack

TypeScript (`strict`), Vite, Vitest. Canvas 2D for the scene, plain DOM for panels: no UI framework. `break_infinity.js` (`Decimal`) for Biomass, Nutrients and every prestige currency.

## Layout

```
src/core/   Decimal helpers, number formatting, fixed-timestep loop, seeded RNG
src/data/   Content as typed data: organisms, habitats, functions, sites, cultivars, balance constants
src/sim/    Pure simulation: state types, modifiers, computeRates, step, actions
src/save/   Versioned save, migrations, export/import, offline progress
src/ui/     DOM panels and the canvas scene renderer
tools/      balance.ts, the headless balance bot
public/assets/  Generated art and audio, by category
art/        manifest.json (work queue), generated.json (review notes), anchor/ (style images), tools/ (checks and mock-ups)
```

## Rules

1. **`src/sim` and `src/data` never touch the DOM**, timers, `Date.now()` or `Math.random()`. Time and randomness are passed in. This keeps the simulation testable and lets offline progress reuse it.
2. **Content is data.** A new organism, site, cultivar or upgrade is a new entry in `src/data`, not new logic. If adding content needs a code change, the system is missing a modifier stat: add the stat.
3. **Every effect is a modifier** `{ stat, mult }`. No system gets special-case maths in `computeRates`.
4. **Tunable numbers live in `src/data/balance.ts`** and nowhere else.
5. **Fixed timestep.** The simulation advances in fixed ticks; rendering is decoupled. Offline progress calls the same `step` with larger chunks.
6. **Saves are versioned.** Any change to the saved shape bumps the version and adds a migration with a test.
7. **`Decimal` in, `Decimal` out** for unbounded values. Water is a plain `number`.
8. **Show the reason.** Any new limit or multiplier must appear in the production breakdown and, if it can be the binding constraint, in the bottleneck line.
9. **Design pillars are in DESIGN §1.** In particular: no small-percentage effects, and nothing ever dies.
10. **A save is untrusted input.** `src/save/save.ts` checks every field on load and falls back to a fresh value, so a save from before a new organism or field existed still loads. A new saved field needs a line there.
11. **Nothing may leave a run stuck.** No effect can switch sweeping off entirely, and a site with no rain still starts with water. If a rule could strand a new run, it is wrong.
12. **A Hard Ground attempt is played from nothing.** Inside one, `collectEffects` uses only the attempt's kit and rule: nothing the player owns may leak in, or the attempt stops being the same puzzle for everyone. A new permanent bonus goes in the ordinary branch of `collectEffects`, never the attempt's.

## Art

- All art and audio comes from PixelLab. Do not hand-draw, use another generator, or use placeholders.
- The style anchor is chosen (`art/anchor/style_anchor.png`, ART §4). Every image is generated against it or one of its crops. The user has said art may be redone freely when it is not right.
- Generating the current milestone's manifest entries is part of the milestone. Check `get_balance` before a batch and report the cost after; stop and ask only if a batch would exceed the remaining subscription generations or need paid credits.
- Update `status` and `pixellabId` in `art/manifest.json` as assets are made.
- Motion is done in the renderer (sway, growth stages, particles), not with generated animation frames.
