# Milestones

Build order from empty project to release. Mechanics are specified in [DESIGN.md](DESIGN.md); art in [ART.md](ART.md).

**How these are sized.** Each milestone is a large, complete chunk meant for long working sessions, not a small increment. A milestone includes its systems, its PixelLab art, its audio, its polish and its balance pass. **Art is real from M1 onward: there is no graybox stage and no placeholder art at any point.**

Work on one milestone at a time, and finish all of it: every checkbox and every "done when" line.

| # | Milestone | Delivers | Status |
|---|---|---|---|
| M0 | Project setup | Toolchain, docs, art plan | **Done** |
| M1 | First slice | The full core loop on two sites, fully arted, with prestige 1 working | **Built.** Needs a human play-test |
| M2 | Urban region and Food Web | Five site types, deep Seed Bank, animals and role chains | **Built.** Needs a human play-test |
| M3 | Watershed | Prestige 2, automation, a second region, Vault, challenges, Codex | **Built.** Needs a human play-test |
| M4 | Planet | Three more regions, prestige 3, ending, postgame | |
| M5 | Release | Store builds, balance tooling, accessibility, demo | |

---

## M0 — Project setup (done)

- Vite + TypeScript (`strict`) + Vitest; `break_infinity.js` installed for big numbers.
- Folder layout for `src/` and `public/assets/`.
- Design, milestones, art bible and the M1 asset manifest.

---

## M1 — First slice

**Goal:** a finished-looking, finished-feeling game from first sweep to second Handover. Something you would show someone.

**The slice:** Parking Lot from first sweep to Handover, the cultivar draft, a full second run on Drained Canal, and the Seed Bank and Ledger carrying progress between them.

### Art first

- [x] Generate style anchor candidates and choose one (ART.md §4). Candidate 1 was chosen; the user handed that decision over.
- [x] Generate every `M1` entry in `art/manifest.json` (74 assets: backdrops, patches, soil, pavement, organisms, Arrivals, icons, UI kit, sound, music). Review each in the scene; update `status` and `pixellabId`.

### Foundation (`src/core`, `src/save`)

- [x] `Decimal` helpers and number formatting (1.23K, 4.56M, then scientific), with a notation setting.
- [x] Fixed-timestep loop: 10 simulation ticks per second, rendering decoupled.
- [x] Seeded RNG stored in the save.
- [x] Versioned save with a migration table; autosave every 30 s; export and import as a string; hard reset.
- [x] Offline progress: the real `step`, in coarse chunks, capped at 8 hours, with a "while you were away" summary.

### Data (`src/data`): all content is data, typed, with no logic

- [x] Organisms: the seven in DESIGN §5.
- [x] Habitats: the four in DESIGN §4.
- [x] Functions: the five in DESIGN §8.
- [x] Sites: Parking Lot and Drained Canal.
- [x] Cultivars: the eight in DESIGN §10.
- [x] Arrivals: the three in DESIGN §9.
- [x] Seed Bank: the first eight permanent upgrades, all rule-changing.
- [x] `balance.ts`: every tunable constant in one file.

### Simulation (`src/sim`): pure functions, no DOM, fully unit-tested

- [x] `GameState` types: `meta` (survives Handover) and `run` (does not).
- [x] Modifier system: collect `{ stat, mult }` from site, cultivars, Functions, Seeds and Seed Bank into one resolved set.
- [x] `computeRates(state)`: biomass, litter, nutrients, water, plus a **breakdown by source** and the **bottleneck**.
- [x] `step(state, dt)`: applies rates, advances maturity, handles the water pool running dry mid-step, latches Functions.
- [x] Actions: buy organism (×1, ×10, max), assign habitat, level soil, sweep, tend, claim Arrival, hand over, draft, buy Seed Bank upgrade.

### Scene (`src/ui`): canvas, 256×144, integer-scaled

- [x] Asset loader and sprite renderer with the draw order in ART §3.
- [x] Scene reflects state: pavement cracks by rubble cleared; patch sprite by habitat and maturity; soil cutaway by soil level; underground overlays for roots, mycelium and worms; organism overlays at 1, 10, 25, 50 and 100 owned.
- [x] Backdrop cross-fades from barren to alive as Functions are earned.
- [x] Idle animation: grass, flowers, reeds and canopy sway (done in the renderer, not as generated frames).
- [x] Sweep: hold and drag, debris scatters under the cursor, sound pitched by speed.
- [x] Arrivals appear in the scene with their effects (rain, swarm, drifting seed).

### Panels (`src/ui`): DOM, skinned with the UI kit

- [x] Three-column layout from DESIGN §2.
- [x] Resource panel with rates and the bottleneck line.
- [x] Shop with icon, cost, owned count, and what one more unit would add.
- [x] Patch panel: habitat picker (with a confirm on reset, and a stronger one for woodland), soil button, maturity bar, Tend toggle.
- [x] Functions tab showing progress toward each requirement.
- [x] Handover screen: Seeds to be gained, then the five-card draft.
- [x] Seed Bank tab and Ledger tab.
- [x] Production breakdown popover; tooltips everywhere.
- [x] Settings: volume, number notation, reduced motion.

### Feel

- [x] Number pop on purchase, patch flash on soil level, a full-scene moment for each Function, a proper Handover sequence.
- [x] All eight sound effects wired; two music loops (barren, alive) that cross-fade with the backdrop.

### Balance

- [x] Tune `balance.ts` against the pacing targets below, on both sites.

### Done when

Ticked lines were measured. `npm run balance` plays scripted strategies close to optimally; the numbers below are from it unless they say otherwise. Unticked lines need a person and are the play-test list.

- [x] A new player reaches first automation (roots clearing rubble) inside **5 minutes**. Roots open a patch at 58 seconds.
- [ ] First Handover lands between **45 and 60 minutes** without a guide; the second run takes 20 to 30. The bot takes 39 to 51 minutes playing actively and 57 mostly idle; the second run takes 22 to 26. A person without a guide should land in the target, but nobody has played it yet.
- [x] On Parking Lot, at least **two clearly different patch layouts** finish within 15% of each other. Wetland-last 39 min, three early woodlands 41 min, balanced 44 min.
- [ ] The woodland conversion is a real question: testers disagree about when to do it. The bot finds early and late woodland within 7% of each other, which is the precondition; whether people disagree needs people.
- [x] Drained Canal forces a different opening from Parking Lot. The Parking Lot's fastest opening (wetland last) takes 51 minutes on the Canal, against 22 for wetland-first.
- [x] Closing the tab for an hour and returning gives a result within 5% of leaving it open. Covered by a test; a hidden tab goes through the same path.
- [x] Every sprite and sound came from PixelLab and matches the anchor. Nothing is placeholder.
- [ ] A 20-second capture of minutes 0 to 10 makes the transformation obvious with no caption. Not recorded. Screenshots of the barren and grown site are in `art/preview/`.
- [x] 60 fps on a mid-range laptop with all six patches mature. Drawing the fully grown scene costs 0.4 ms a frame and a simulation tick 0.07 ms, against a 16.7 ms budget. Measured on the development machine only.
- [x] `npm run typecheck` and `npm test` pass; the simulation has tests for rates, water, maturity, Functions, Handover, Seed Bank and save migration. 46 tests.
- [ ] Three full runs played start to finish, and the loop is fun. If it is not, change the loop here before M2. A scripted player has driven the whole loop in the browser (sweep, habitats, Functions, Handover, draft, Canal, Seed Bank); no person has.

### Changed during the build

The design moved where the first build showed a problem. DESIGN.md has the current rules.

- **Water scales with soil.** Demand, rain and storage all grow with soil level. Before, water stopped mattering a few minutes in.
- **Woodland grows only as fast as it is planted** (10 Trees per patch for full speed). Before, converting at minute one was always right.
- **Seed Bank upgrades act at once**, including on the run in progress.
- **Sweeping pays only for rubble removed**, at up to 10 units a second, and stops when the last patch opens. Before, scrubbing the scene paid forever.
- **The Drained Canal gets no Rainstorms.** With them, the site could be played exactly like the Parking Lot.
- **Runner Roots weakens sweeping instead of disabling it.** Disabled sweeping could leave a run with no way to open its first patch.
- **Arrivals come up to twice as often with Wildflowers** (was three times), and claiming one no longer resets that bonus.
- **A hidden tab counts as time away**, with the same limit and summary as closing the page.

---

## M2 — Urban region and Food Web

**Goal:** prestige 1 becomes a complete game on its own, and the interconnected-systems layer goes in.

### Sites and progression

- [x] Sites: Rooftop, Brownfield, Rail Yard (rules in DESIGN §10), each with a backdrop pair and site-specific ground art in three states of wear.
- [x] Site mechanics: variable patch count (4, 6, 8), habitat bans, per-site planting rules, and the Brownfield's poison: a meter on every patch, cleaned by decomposers.
- [x] Site picker at Handover: five cards with the rule, the Ledger bonus and whether the type is already restored.
- [x] Seed Bank grown to 22 upgrades in eight branches.
- [x] Ledger bonuses specific to each site type.
- [x] Cultivar pool grown to 20.
- [x] Organisms: shrubs, ferns, sedges, lichen. Each fills an existing role in a new way, and each unlocks with a Handover.
- [x] Achievements (45) and the first limited auto-buyer (the Gardener; Catchers claims missed Arrivals).
- [x] Offline cap upgrades: 24 and 72 hours, and Standing Orders.

### Food Web

- [x] Animal populations that arrive on conditions and grow toward a carrying capacity (DESIGN §13).
- [x] Roles: pollinator, detritivore, seed disperser, grazer, insectivore, apex. Two or three species per role, 15 animals.
- [x] Food Web dialog: role graph with lit nodes, the three chains, and every species with its population or what it is waiting for.
- [x] Animals visible in the scene as small sprites moved by the renderer.
- [x] Functions reworked to accept animal roles: pollinators count toward Pollination, detritivores toward Decomposition.
- [x] New Arrivals tied to animals: Migration and Nesting Pair.

### Art and audio

- [x] Write this milestone's entries into the manifest, then generate them. 58 assets: 3 backdrop pairs, 9 ground pieces and the poison overlay, 4 organisms with icons, 15 animals, role, site, medal and Seed Bank icons, 2 Arrivals, 2 sound effects and a third music layer. 676 generations, no paid credits.

### Done when

Ticked lines were measured with `npm run balance`, as in M1. Unticked lines need a person, or are not fully met; each says which.

- [ ] Each of the five site types has a different best opening. **Partly met.** `npm run balance -- search` plays 150 layouts per site and the best one differs on every site (Lot `MCFFCW`, Canal `CMWFFC`, Rooftop `MCCW`, Brownfield `CMFWCC`, Rail Yard `FFFMCCWC`). But the top handful on each site are within a few percent of each other, and one site's best layout does nearly as well on its neighbours. What the sites do reliably is punish the wrong opening (figures in DESIGN §10, "What the layout decides"). The cause is structural: runs end on the woodland clock and Seeds are a quarter power of Biomass. Three stronger site multipliers were tried and changed no winner, so they were taken out again. M3 takes this up: the Watershed should reward what a site was built to, not only that it was finished.
- [ ] Runs 2 to 5 take 20 to 30 minutes each; a first pass through all five Urban sites takes 2 to 3 hours. The bot takes 21, 21, 18 and 18 minutes and 2 hours 4 minutes in all, at the fast edge; a person will be slower, and nobody has played it. (This line used to say 4 to 6 hours, which did not agree with its own first half: 45 to 60 minutes plus four runs of 20 to 30 is 2 to 3 hours.)
- [x] No Seed Bank upgrade is a plain percentage. All 22 change a rule or are ×2 and up.
- [ ] A player can explain from the Food Web graph alone why a chain is or isn't lit. The dialog shows each role's count out of 10, which role each chain is missing, and what every absent species is waiting for. Whether that is enough needs a person.
- [x] At least three distinct chains are viable; none is mandatory. The tour completes all three on the Brownfield and again on the Parking Lot; every site can be handed over with Wildlife never bought.
- [x] Animals never require babysitting and never die off. Populations only rise, and they arrive and grow offline. Covered by tests.
- [x] `npm run typecheck`, `npm test` (88 tests) and `npm run build` pass. Saves are at version 2, with a migration from version 1 and a test for it.

### Changed during the build

- **Seeds are a quarter power of Biomass**, `(B ÷ 1e6)^0.25`, where M1 used a cube root. With chains and the Ledger, a cube root paid thousands of Seeds by the fifth run and emptied the Seed Bank in an afternoon.
- **The Food Web opens in the Seed Bank** (Wildlife, 25 Seeds). The design had it as a Watershed perk, which would have left this milestone's main system out of reach until M3.
- **Functions are counted in points and can have whole alternative routes.** Canopy's shrub route exists only where woodland is banned. Open everywhere, it was a way round the woodland clock.
- **A Rooftop meadow takes 20 minutes to settle and needs Shrubs to do it.** With no woodland the Rooftop had no clock at all and finished in a few minutes.
- **Brownfield poison is per patch, four times deeper on each one, and cleaned in order.** A single site-wide meter was a wait, not a decision.
- **The Rail Yard's rubble is thin.** Eight patches under Parking Lot rubble never finished opening.
- **Woodland takes 35 minutes** (was 30), which put the first Handover back inside its target after the new plants sped the mid-game up.
- **Every tenth achievement doubles Biomass.** One multiplier per achievement would have been the small percentage the pillars rule out.
- **Old Growth** (400 Seeds) was added as the upgrade that takes runs under five minutes, which is the pacing target for "once automation exists".
- **Plants unlock with Handovers**, one alongside each new site, so the shop grows with the region and never shows eleven rows to a new player.
- **Floodplain Reeds multiplies only Reeds.** It multiplied all capture, so with Tussock Sedges it was ×100.
- **The scene draws four, six or eight patches**: eight in 32-pixel columns edge to edge, four as a planter with the roof showing either side.
- **The Drained Canal's lesson is softer than in M1.** From the same save, a late wetland there now finishes in the same 21 minutes and costs a fifth of the Seeds (16 against 19.7), where M1 measured 51 minutes against 22. It is still the worse opening, but no longer a wall. M1's "Done when" line about the Canal records what was true then.
- Fixed along the way: the top bar could push the page wider than the window, and tall dialogs could not be scrolled.

### Still open

- **No person has played M1 or M2.** Every pacing figure is the bot's.
- Layout choice between sensible openings is weak (first "Done when" line).
- Sound and music were checked for length, loudness and loop points, never by ear.
- `animal_squirrels` is marked `weak` in the manifest: the sprite fills 14×14 of its 16×16 and reads large beside the rabbits.
- Below 900 pixels wide the single-column layout overlaps. It is left for the accessibility and small-screen work in M5.

---

## M3 — Watershed

**Goal:** the layer that turns hours of play into days: a second reset, automation, a new region, and long-term goals for the player who has automated everything.

### Prestige 2

- [x] Watershed dialog: the five-node network diagram, with each site's Standing.
- [x] Connect the Watershed: resets, Links from Standing, confirmation flow.
- [x] Eight corridors: Site Plans, Soil Crew, Stewards, Heirloom, Standing Meadow, Wet Ground, Open Country, Old Roots. (Auto-buy stays in the Seed Bank as the Gardener. The Food Web opened in M2, so the Wildlife corridor became Open Country.)
- [x] Automation dialog with a switch for every rule, a Seed threshold and a next-site rule for the Stewards.
- [x] Run statistics: records for each site, and the last 20 runs with Seeds per minute and layouts.
- [x] `npm run balance -- watershed` plays three Watersheds, the later two unattended; `-- hold` measures what a finished site pays if it is held.

### Second region: Dryland

- [x] The Dry Country (DESIGN §11): a fifth of the rain and no dry floor, so water is a budget; the Scrub habitat in place of Woodland; four plants, six animals, six cultivars, five site types each with its own rule and Ledger bonus, eight corridors, five achievements. Backdrops and music are in the art batch below.
- [x] `npm run balance -- dry` plays the five sites in order; `-- search [n] dryland` and `-- watershed [links] [hours] dryland` measure layouts and pacing there.

### Long-term systems

- [x] Seed Vault: a cultivar grown through three Handovers is kept; one slot for each kind of site, more from Hard Ground; the Vault tab of the Seed Bank dialog. (Per-site loadouts replaced "two trait slots per species": see "Changed during the build".)
- [x] Hard Ground: ten attempts, each a kind of site played from nothing under one hard rule, with a fixed kit, a fixed offer of cultivars, a time limit, a hint and a rule-changing reward (DESIGN §13).
- [x] Codex: seven sets across both regions, in the Almanac. A complete set changes a rule.
- [x] `npm run balance -- challenges [n] [name]` searches builds for every attempt; `-- vault [region]` measures what one more cultivar is worth on each kind of site.

### Art and audio

- [x] The Dry Country batch, 51 assets for 557 generations: 5 backdrop pairs, 15 ground pieces, the Scrub habitat in three stages, 4 plants with icons, 6 animals, the Scrub, Links and five site icons, and 2 music tracks with loop points, cross-faded with the city's by region. The network diagram, Automation, the Seed Vault, Hard Ground and the Codex are drawn with the existing kit and the site, plant, animal and Arrival sprites, so the separate diagram pieces, trait and challenge icons and Codex frames were not needed and were not made.

### Planning

- [x] **Design review of the Planet layer** (DESIGN §12, "Review after M3"): Climate Shifts become structural rules drawn from Hard Ground, the meters read what a Watershed's sites settled as, the pacing target drops to 25 to 40 hours, and the separate planet states are cut.

### Done when

- [ ] First Connect lands at 3 to 5 hours of play, and later Watersheds take 1 to 2 hours. The bot connects at 1 h 58 min for 53 Links, then 1 h 20 min and 1 h 17 min (DESIGN §11, "Pacing"); the Codex's first set took twenty minutes off the first figure. A person will be slower; nobody has played it. (This line used to say 8 to 12 hours, a figure set before the game existed. Five sites take two hours, and nothing in a sixth hour of Urban sites is new.)
- [x] With full automation a Handover takes about 5 minutes and the player's attention has moved to the network. Unattended, most Handovers take 3½ to 4 minutes and the slowest take 7.
- [ ] Dryland is not Urban with new art: its best builds differ. **Partly met.** The best layouts differ from the city's and from site to site (the Salt Flat puts scrub on three or four of eight patches, the Dry Wash alone digs a wetland, compost is worth more everywhere), its plants and animals are its own, and water runs out for most of a first visit. But as in the city the top handful of layouts on a site are within a few percent of each other (DESIGN §11, "What the layout decides here"). Whether it feels different needs a person.
- [ ] Every challenge has a known solution that needs a build the player would not otherwise use. **Mostly met, by the bot.** All ten have a measured way through with time to spare, and on nine the site's usual build with the bot's usual picks runs out of time. The exception is Storm Country, where the Rooftop's usual layout gets through. On most attempts it is the two cultivars that have to change more than the layout (DESIGN §13, "What the bot found"). The limits come from a bot that never hesitates; nobody has played them.
- [x] Loadouts beat the default in specific sites and lose in others. Heavy Canopy is ×1.80 Seeds a minute at the Rail Yard and ×0.72 at the Parking Lot; Drought Stock ×1.36 at the Rail Yard and ×0.24 on the Rooftop; Creosote Ring ×1.46 on the Salt Flat and ×0.61 in the Dry Wash (DESIGN §13, "Seed Vault").

### Changed during the build

- **The first Connect comes at about 2 hours for the bot, not 8 to 12.** The old figure was set before the game existed. Five sites take two hours and a sixth hour of Urban sites has nothing new in it.
- **The Wildlife corridor became Open Country**, because the Food Web already opened in M2.
- **The Dry Country has no dry floor.** A fifth of the rain alone changed nothing, because thirsty plants still grew at 10%. Taking the floor away is what makes water a budget there.
- **Flash Meadow costs Scrub as well as Woodland.** Without that it was free in a region with no Woodland.
- **The Seed Vault is one slot for each kind of site, not two trait slots per species.** Trait slots per species would have been a second draft with no reason to choose differently from site to site. A slot per site asks which cultivar suits *this* site, and the bot shows the answer differs.
- **Hard Ground is played from nothing, with a fixed kit and a fixed offer.** A challenge played with everything the player owns is a different puzzle for every save and gets easier forever. "One patch only", "no sweeping" and "no soil upgrades" from the first list were dropped: the first two can strand a run (rule 11) and the third only makes a run slower.
- **Attempts have time limits.** Without one, every restriction is only a slower run. The limit is what makes the usual build fail.
- **Achievements became the Almanac**, with the Codex as its second tab, and the top bar wraps onto a second line once the late-game buttons no longer fit beside the site's name.

### Still open

- Nobody has played M3. The bot's times are for a player who never hesitates.
- Art marked weak in the manifest: the Hawk Moths read as a small bird as much as a moth, and the Squirrels redo did not beat the original. The two Dry Country music tracks were chosen by level and seam checks and have not been listened to.
- The restored Gravel Pit, Dry Wash and Salt Flat backdrops are very green: they read as land where the water came back more than as a living desert. The Mesa and the Burn Scar keep their own character. Worth a second look by eye.
- Gale Seeds is worth ×6.5 at the Gravel Pit, far more than any other cultivar anywhere.
- Storm Country and Second Burn are the two attempts whose rule asks least of the build.
- As in the city, the top handful of layouts on a Dry Country site are within a few percent of each other. The Planet layer's meters are meant to answer this (DESIGN §12).

---

## M4 — Planet

**Goal:** the rest of the world, an ending, and a postgame for those who want one.

### Regions

- [ ] River Delta, Boreal and Coast: five site types each, with their own rule changes, species, animals, backdrops and music.

### Prestige 3

- [ ] Planet tab: Carbon, Water Cycle and Biodiversity meters; how each region contributes.
- [ ] Climate Shifts with a limited number of active slots.
- [ ] Epoch reset and Strata.
- [ ] Planet states for later Epochs (contaminated, desertified, flooded).

### Ending and postgame

- [ ] The ending sequence and credits.
- [ ] Deep Time postgame with rising targets.

### Art and audio

- [ ] Write and generate this milestone's manifest entries: 15 backdrop pairs, three regional sets of patches, species and animals, planet and meter art, ending illustrations, regional and ending music.

### Done when

- [ ] Credits arrive at 60 to 100 hours.
- [ ] The three meters pull builds in different directions.
- [ ] Each region's best builds differ from every other region's.
- [ ] The postgame has no dead stretch longer than a day without a new unlock.

---

## M5 — Release

### Build

- [ ] Final balance pass with the headless bot (`npm run balance`, in place since M1), extended to every region.
- [ ] Save hardening: corrupt-save recovery, backup slot, cloud saves on Steam.
- [ ] Desktop wrapper for Steam; web build for itch.io.
- [ ] Accessibility: full keyboard play, colorblind-safe habitat colors, scalable UI, reduced motion.
- [ ] Strings extracted for localization.
- [ ] Store page: capsule art, trailer, screenshots.
- [ ] A public demo ending at the first Handover.

### Done when

- [ ] A save from every earlier milestone build loads.
- [ ] No progress-blocking bug in a week of external testing.
- [ ] The demo converts: players who finish it want the next site.

---

## What changes the plan

- **The M1 loop isn't fun** → change the loop in M1. Patch, organism and backdrop art survives most loop changes.
- **One layout dominates** → make the losing habitats stronger rather than nerfing the winner.
- **Players ignore Arrivals or sweeping** → cut or rework them; do not make them mandatory.
- **Art allowance runs short** → reduce maturity stages and variants before reducing sites.
