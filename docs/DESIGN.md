# Parking Lot to Planet — Game Design

A single-screen incremental about turning dead ground into a living world.
Working title. Every number in this document is a **starting value to tune**, not a balanced one.

References: Cookie Clicker, Revolution Idle, Leaf Blower Revolution, Clicker Heroes, Rusty's Retirement, Roblox rebirth simulators.

---

## 1. Pillars

1. **One number explodes.** Biomass is the hero number and goes to absurd scale. Everything else exists to multiply it.
2. **Decisions are commitments, not purchases.** Buying is always good. The choices that matter are the ones that cost you something else: what a patch becomes, when it changes, what you draft.
3. **Few, large, legible effects.** Synergies are ×3, ×5, ×10. Nothing is +4%. If the player can't feel a choice in the number, it isn't a choice.
4. **The scene is the reward.** Gray lot to living ecosystem, visibly, on one screen.
5. **Nothing dies.** Shortages slow things down. They never destroy progress.

### Not in this game

- A controllable character, a walkable world, 3D, or per-entity simulation.
- Funding, contracts, grants or any money economy.
- Small-percentage tradeoffs.
- Punishment for being away or for missing a timed event.

---

## 2. The screen

One persistent layout. Changing sites swaps the central scene; nothing else moves.

| Area | Content |
|---|---|
| **Top bar** | Site name and rule, run time, Seeds, and buttons for Handover, Seed Bank, Ledger, Food Web (once Wildlife is owned), Achievements, Breakdown and Settings (each opens a dialog). |
| **Center** | The site, drawn as a **side cutaway** at 256×144, as large as the window allows: a whole-number scale where that fills the room, otherwise quarter steps. Sky and backdrop above, the site's patches along the ground line (four, six or eight), soil and roots below. Under it, the **selected patch** (habitat picker, soil level, maturity, Tend) and a **card for every patch** with its habitat, soil and progress; a click selects it. |
| **Left** | Biomass (large), Nutrients, Water bar, per-second rates, the **bottleneck line**, active buffs and cultivars, and the five Ecosystem Functions with progress on every requirement. |
| **Right** | Organism shop: ×1, ×10 or Max. |

Behind the panels the page shows a soft, blurred copy of the site's backdrop, cross-faded from barren to alive with the scene, so the whole screen greens up as the site recovers. Motes of dust and seed fluff drift through the scene's light, joined by pollen once it lives.

**First run.** A short tutorial points at one thing at a time: sweep the rubble, make the patch a Meadow, plant Pioneer Grass, watch Biomass grow, and the goal (the four Functions). Two tips wait for their moment: the first Arrival, and the first Handover. Each step ends when the player does it, so nobody reads ahead; there is a Skip button, and Settings can turn the hints off or start them over. A save from before the tutorial existed gets it only if it has not handed a site over yet.

The side cutaway is deliberate: roots, fungi, worms and canopy are the mechanics, so the view has to show below and above the ground. The scene always shows what you own: a patch only looks as grown as what is planted in it.

---

## 3. Resources

| Resource | Role | Scale |
|---|---|---|
| **Biomass** | Hero number. Buys organisms. | Unbounded (big-number library) |
| **Nutrients** | Made by decomposing litter. Buys soil levels. | Unbounded |
| **Water** | A capped pool. Plants drink from it; rain and reeds refill it. Everything about it scales with the site's soil. | A plain number |

Prestige currencies (Seeds, Links, Strata) are covered in sections 10 to 12.

**Litter is a flow, not a stock.** Plants shed a share of what they grow; decomposers process up to their capacity each second; the processed share becomes Nutrients. Litter is never subtracted from Biomass.

---

## 4. Patches: the main commitment

A site has **six patch slots** (four on the Rooftop, eight in the Rail Yard). All start under pavement and open in order as rubble is cleared.

An open patch is assigned one **habitat**:

| Habitat | What it does | Catch |
|---|---|---|
| **Meadow** | Multiplies grass, wildflowers, sedges and shrubs. Establishes in a minute. | Its flowers and shrubs are thirsty. |
| **Woodland** | Multiplies trees and ferns. A mature woodland patch is worth 8 meadow patches. | Grows only as fast as it is planted. **One-way for the run.** |
| **Wetland** | Stores water and multiplies reeds and the water they capture. | Little biomass. |
| **Compost bed** | Multiplies decomposition (Nutrients). | No biomass at all. |

Rules:

- A habitat's multiplier is the **sum over its patches** of `2^soilLevel × maturityFactor`. More patches is linear; soil is exponential.
- **Reassigning a patch resets its soil level and maturity to zero.**
- **Woodland cannot be reassigned** until the run ends.
- Organisms can only be bought while at least one patch of their habitat exists.

Six slots across four habitats, with soil investment locked into each, is the layout puzzle. Every site type changes the right answer.

### Soil

Each patch has a soil level bought with Nutrients. Each level doubles that patch's contribution.
Cost: `20 × 6^level` Nutrients.

Soil is also the site's sponge. Every level doubles how much rain that patch soaks up and stores, and doubles how much the plants growing in it drink (section 7).

### Succession

Each patch has a maturity from 0 to 1 that fills over time.

| Habitat | Time to mature | Maturity factor |
|---|---|---|
| Meadow | 60 s | `0.25 + 0.75m` |
| Compost bed | 60 s | `0.25 + 0.75m` |
| Wetland | 180 s | `0.25 + 0.75m` |
| Woodland | 2100 s (35 minutes) at full speed | `8 × m²` |

**A woodland matures only as fast as it is planted.** It needs 10 Trees per woodland patch to grow at full speed, grows proportionally slower with fewer, and does not grow at all with none. Assigning a woodland on minute one therefore starts nothing: the clock starts when you divert Biomass into Trees, which are expensive and weak until the woodland matures.

That is the **timing decision**: buy Trees early and the run starves while they grow; buy them late and the run waits on the woodland at the end.

A site can put any habitat on the same footing: a Rooftop meadow only settles while 25 Shrubs per meadow patch anchor it (section 10). The Old Growth upgrade removes the planting requirement everywhere.

---

## 5. Organisms

Bought with Biomass in stands and colonies, never as individuals. Cost grows ×1.15 per purchase.

| Organism | Grows in | Base cost | Biomass/s | Litter share | Thirst | Roots/s | Special |
|---|---|---|---|---|---|---|---|
| Pioneer Grass | Meadow | 10 | 0.2 | 10% | 0.02 | 0.04 | Hardy: barely drinks |
| Lichen | Bare ground | 40 | 0.1 | 0 | 0 | 0.08 | Needs no patch and no water. Cleans poison. Half a Moss toward Retention |
| Moss | Anywhere | 60 | 0 | 0 | 0 | 0 | Site thirst ÷ `(1 + 0.04 × count)` |
| Wildflowers | Meadow | 120 | 1 | 10% | 0.3 | 0.06 | Thirsty. More frequent Arrivals |
| Fungi | Anywhere | 200 | 0 | 0 | 0 | 0 | Decomposes 0.5 litter/s. Cleans poison |
| Reeds | Wetland | 800 | 2 | 5% | 0 | 0.1 | Captures 0.5 water/s |
| Worms | Anywhere | 1,500 | 0 | 0 | 0 | 0.05 | Nutrient yield +5% each (additive). Cleans poison |
| Sedges | Meadow | 4,000 | 3 | 10% | 0 | 0.15 | Never thirsty. Captures 0.1 water/s |
| Shrubs | Meadow | 5,000 | 10 | 20% | 0.6 | 0.3 | Half a bloom toward Pollination. Makes a Canopy where no woodland can grow |
| Ferns | Woodland | 8,000 | 6 | 60% | 0 | 0.2 | Never thirsty. Most of what it grows falls as litter |
| Trees | Woodland | 25,000 | 60 | 10% | 1.0 | 1.0 | A woodland needs 10 per patch to mature at full speed |

Thirst and capture are per unit **at soil 0**; both scale with the patch the plant grows in (section 7). Roots from every organism clear rubble.

Seven are there from the start. Four unlock with Handovers, each alongside a site: **Lichen** after the first (with the Drained Canal), **Shrubs** after the second (with the Rooftop, which cannot be finished without them), **Sedges** after the third (with the Brownfield) and **Ferns** after the fourth (with the Rail Yard). A locked plant is shown in the shop with how many Handovers it is away.

Each of the four does a job an earlier plant does, in a different place: Lichen breaks rubble and holds water with no patch at all; Shrubs are woody growth in a meadow; Sedges capture water in a meadow instead of a wetland; Ferns shed tree-scale litter without drinking.

Each later region has plants of its own, and some of these eleven do not grow there: the Dry Country's four are in section 11. Animals are a separate layer (section 13).

---

## 6. Core formulas

```
patchBase(p)    = 2^soil × maturityFactor
habitatMult(h)  = Σ over patches of habitat h:  patchBase × tend × soak
decompMult      = 1 + 8 × habitatMult(compost)

biomass/s       = Σ organisms: count × base × habitatMult × globalMult × waterEff
litter/s        = Σ organisms: (its biomass/s) × litterShare
decompCapacity  = fungi × 0.5 × decompMult × decomp modifiers
cleanup/s       = (fungi × 0.5 + lichen × 0.3 + worms × 0.2) × decompMult      (poisoned ground only)
nutrients/s     = min(litter/s, decompCapacity) × 0.3 × (1 + 0.05 × worms) × nutrientMult

growth(h)       = maturitySpeed ÷ matureSeconds × min(1, planted ÷ (needed × patches of h))
globalMult      = seedsMult × ledgerMult × achievements × functions × cultivars × site modifiers × Food Web roles and chains
```

Moss and decomposers have no habitat multiplier of their own. Water efficiency applies only to organisms with thirst above zero.

Nutrients are limited by whichever is smaller, litter or decomposition, and the binding side changes during a run: through the meadow phase there is spare fungal capacity, so more plants means more Nutrients; once trees start dropping litter, the fungi and the compost bed have to catch up.

**Everything that changes a number is a modifier**: `{ stat, mult }` or `{ param, add }`. Functions, cultivars, site rules, Ledger bonuses, Seed Bank upgrades, achievements, Food Web roles and chains, and corridor perks are all lists of modifiers merged into one set. No system gets its own special-case maths.

Stats: `biomass`, `biomass.<habitat>`, `biomass.<organism>`, `litter.<organism>`, `thirst`, `thirst.<organism>`, `nutrients`, `decomp`, `wormYield`, `mossEffect`, `rain`, `capture`, `capture.<organism>`, `waterCap`, `maturity.<habitat>`, `soilCost`, `sweepPower`, `autoClear`, `arrivalRate`, `arrival.<arrival>` (how likely each kind is; 0 rules it out), `cleanup`, `animal.<role>` (how many animals of a role the site feeds; 0 keeps them away), `animalGrowth`, `seeds`.

Params: `pollinationFlowers`, `startOpenPatches`, `start.<organism>`, `startSoil`, `keepSoil`, `draftPicks`, `draftOffers`, `draftRerolls`, `offlineCapHours`, `baseWaterCap`, `dormantFloor`, `autoPlant`, `autoBuy`, `autoClaim`, `tendAway`, `selfGrow`, `wildlife`.

---

## 7. Water

```
sponge  = Σ over open patches: 2^soil
cap     = (100 × sponge + 400 × habitatMult(wetland)) × waterCap modifiers
rain    = site rain (Parking Lot: 1.0/s) × sponge
capture = reeds × 0.5 × habitatMult(wetland) + sedges × 0.1 × habitatMult(meadow)
inflow  = rain + capture
demand  = Σ organisms: count × thirst × Σ patchBase of its habitat, ÷ moss factor, × thirst modifiers
```

- While the pool has water, plants run at 100%.
- When it is empty, thirsty plants run at `inflow ÷ demand`, never below **10%** ("dormant"; 40% with Dew Collectors).
- **Everything scales with soil.** Richer ground grows more, so its plants drink more; it also soaks up and stores more rain. Demand rises with the soil of the meadows and woodlands, capture with the soil of the wetland, so the wetland has to keep pace with the patches it feeds. Tend and a Rainstorm soak raise growth without raising thirst.
- Rain alone carries a lot of Pioneer Grass. Wildflowers and Trees are what bring the water problem.
- A run starts with 100 water in the ground, kept until the first patch opens. On a site with no rain, that is all there is until Reeds go in.

An earlier version had demand grow with plant count only. It was readable, but capture grew with wetland soil, so water stopped mattering a few minutes in and never returned, even on the Drained Canal. The balance bot (`npm run balance`) reports how long each run spends short of water so this cannot regress unnoticed.

Water has several fixes with different costs, so "limited by water" never has one answer:

| Fix | Cost |
|---|---|
| Moss | Biomass only. Diminishing returns. |
| Plants that do not drink (Sedges, Ferns, Reeds, Lichen) | Less growth per plant than the thirsty ones beside them. |
| Sedges in a meadow | Capture without giving up a patch, at a fifth of what Reeds manage. |
| Wetland patch + reeds, and levelling its soil | A patch slot, and Nutrients that could have gone to a meadow. |
| Retention (30 Moss and a mature wetland at soil 5) | Halves all thirst for the run. |
| Catching a Rainstorm | Being there. |

---

## 8. Ecosystem Functions

Large, permanent-for-the-run milestones. Once earned they stay on.

| Function | Requirement | Effect |
|---|---|---|
| **Pollination** | 25 **Blooms**, and a meadow patch at soil 2+ | Meadow ×3 |
| **Decomposition** | 40 Fungi, 25 **Soil workers**, and a compost bed at soil 7+ | Nutrients ×3 |
| **Retention** | 30 **Ground cover**, and a mature wetland patch at soil 5+ | Thirst ×0.5 |
| **Canopy** | 10 Trees and a mature woodland patch. Where no woodland can grow: 50 Shrubs and a mature meadow patch at soil 8+ | Woodland ×5, Shrubs ×5 |
| **Self-sustaining** | All four above | Unlocks Handover |

Requirements name **roles and thresholds**, so more than one species can fill them. The bold ones are counted in points:

| Points | From |
|---|---|
| Blooms | Wildflower 1, Shrub ½, each pollinator animal 2 |
| Soil workers | Worm 1, each detritivore animal 1 |
| Ground cover | Moss 1, Lichen ½ |

A Function can also have **whole alternative routes**. Canopy is the first: trees in a grown woodland, or a shrub thicket on deep, settled meadow soil. The second route exists only on a site that bans woodland, so it is a way through the Rooftop and never a shortcut round the woodland clock. The Functions panel spells out the route being followed and lists any other open route under it; a route the site rules out is not shown.

The soil thresholds stagger the four across a run: Pollination lands in the first ten minutes, Retention and Decomposition through the middle, and Canopy last. Canopy is the clock a run finishes on.

---

## 9. Active play

Idle always progresses. Active play is faster and steers the build. Missing anything costs nothing.

"Active" means the game is on screen. A window left visible on a second monitor counts; a hidden tab does not. Time in a hidden tab is treated exactly like time with the game closed: same simulation, same offline limit, same summary on return.

### Sweep

Hold and drag across the scene to clear rubble. No click-spamming: 40 scene pixels of dragging is one sweep unit, and a broom only moves so fast, so at most 10 units count per second. Scrubbing frantically is no better than sweeping steadily. The six patches need 8, 60, 300, 1,500, 5,000 and 8,000 units. (The Rail Yard's eight sit under thin ballast: 8, 30, 80, 150, 250, 400, 600 and 800.)

Sweeping also turns up weeds: `max(1, 0.05 s of production)` Biomass for each unit of rubble removed. The weeds are in the rubble, so the payout stops when the last patch opens, and effects that make sweeping stronger clear rubble sooner without adding to the total.

Roots clear rubble automatically (see the Roots column in section 5), so sweeping fades out naturally: by the fourth patch roots are doing most of the work. The first "my roots are breaking pavement on their own" moment lands inside two minutes. No effect may switch sweeping off completely, because a run with nothing planted has no other way to open ground.

### Arrivals

The golden-cookie layer. The first appears 75 seconds in, then one about every 150 seconds, and each stays 15 to 20 seconds. Every Wildflower shortens the wait by 2%, up to twice as often at 50.

| Arrival | Effect |
|---|---|
| **Seed Drift** | Instant Biomass worth 4 minutes of production (at least 25). |
| **Rainstorm** | The pool refills and stays full for 60 s, and the patch under the cloud is **soaked**: ×7 for 77 s. |
| **Pollinator Swarm** | Meadow ×7 for 30 s. |
| **Migration** | Every animal population jumps straight to what the site can feed. Needs Wildlife and at least one species on the site. |
| **Nesting Pair** | A species that has not arrived yet settles in early, and the site keeps room for 6 of it whatever grows there. Needs Wildlife. |

Seed Drift is the likeliest (weight 3), then Rainstorm, Swarm and Migration (2 each), then Nesting Pair (1). A site or cultivar can change the odds or rule a kind out. With the Catchers upgrade, an Arrival nobody clicks is claimed as it leaves.

### Tend

Mark one patch as tended: ×2 while the game is on screen. Gives an active player something to point at in the mid-game.

---

## 10. Prestige 1: Handover

When a site is **Self-sustaining**, it can be handed to permanent stewardship. You are not burning a forest for points; you are proving the method and taking it somewhere harder.

**You keep:**

- **Seeds.** `floor((runBiomass ÷ 1e6)^0.25)`: about 20 from a first run. Every Seed ever earned gives +10% Biomass. Seeds are also spent in the Seed Bank; spending does not remove the bonus. The quarter power is deliberate: with chains, cultivars and the Ledger a late run grows a million times the Biomass of a first one, and it pays tens of times the Seeds, not thousands.
- **The Ledger.** Each restored site **type** gives ×1.5 Biomass forever plus one bonus of its own (table below). Restoring a type again adds a card and no second bonus, which is what pulls a player through all five.
- **Seed Bank upgrades** and **achievements**.

**You lose:** Biomass, Nutrients, Water, organisms, animals, patches, soil, Functions, cultivars.

At Handover the player picks the next site from the five cards. A card shows the site's rule, what it adds to the Ledger and whether that type is already there; a locked card says how many Handovers away it is.

### The Seed Bank

22 permanent upgrades in eight short branches. Every one changes a rule; none is a plain percentage. They take effect the moment they are bought, including on the run in progress. A first Handover affords two or three of the cheap ones, so the first purchase is a real choice between shorter runs and an easier opening.

| Branch | Upgrades (cost in Seeds; → needs the one before) |
|---|---|
| **Arrival** | Head Start (2): two patches open → Open Ground (40): three. Starter Stand (3): arrive with 10 Pioneer Grass → Seed Trays (30): and 10 Wildflowers and 5 Moss. |
| **Ground** | Deep Roots (5): roots clear rubble 5× faster → Topsoil (60): every new habitat starts at soil 1 → Perennials (200): changing a patch's habitat keeps its soil. |
| **Water** | Rain Barrels (8): the ground stores 6× the water → Dew Collectors (45): thirsty plants never fall below 40%. |
| **Woodland** | Nurse Logs (6): woodland matures twice as fast → Old Growth (400): every habitat matures 5× as fast, and woodland no longer needs Trees to grow. |
| **Rest** | Long Sleep (5): 24 h of offline progress → Deep Sleep (80): 72 h. Long Sleep → Standing Orders (50): the tended patch stays tended while away. |
| **Draft** | Third Pick (20): draft three cultivars → Wider Offer (300): seven on offer instead of five. Second Look (60): redraw the offer once per site. |
| **Automation** | Self-Seeding (30): Pioneer Grass plants itself → Gardener (500): every plant already growing plants itself. Catchers (150): missed Arrivals are caught as they leave. |
| **Wildlife** | Wildlife (25): animals begin to arrive, and the Food Web opens → Wildlife Corridor (120): animals settle in twice as fast. |

The whole tree costs 2,139 Seeds. Self-Seeding and the Gardener spend at most 5% of the Biomass in hand on each plant, so they follow the player's build and never empty the pool. The Gardener is the first, limited auto-buyer: it only repeats what the player has already chosen to grow. Old Growth is the upgrade that turns runs from twenty minutes into four.

### The cultivar draft

At each new site you are offered **five cultivars and pick two**. They last one run and are ×10-scale tradeoffs. A cultivar is only offered once its plant is unlocked.

| Cultivar | Upside | Downside |
|---|---|---|
| Deep-Root Grass | Grass ×10 | Grass thirst ×3 |
| Night Bloomers | Wildflowers ×10 | Pollination needs 50 Blooms |
| Mast-Year Oaks | Trees ×10 | Woodland matures half as fast |
| Mycorrhizal Mat | Decomposition ×10 | Worms do nothing |
| Floodplain Reeds | Reeds capture ×10 | Moss does nothing |
| Cushion Moss | Moss effect ×3 | Meadow ×0.5 |
| Leaf-Drop Maples | Tree litter ×5 | Trees ×0.5 |
| Runner Roots | Auto-clear ×10 | Sweeping 10× weaker |
| Drought Stock | All thirst ×0.1 | All Biomass ×0.3 |
| Flash Meadow | Meadow ×5 | Woodland ×0.2 |
| Heavy Canopy | Woodland ×10 | Meadow ×0.1 |
| Water Hyacinth | Reeds ×10 | Reeds capture ×0.1 |
| Worm Castings | Worms ×10 | Fungi process a fifth as much |
| Gale Seeds | Arrivals 3× as often | No Seed Drift |
| Storm Chasers | Rainstorms 5× as likely | No Pollinator Swarms |
| Reindeer Lichen (Lichen) | Lichen ×100 | Moss does nothing |
| Thicket Shrubs (Shrubs) | Shrubs ×10 | Wildflowers ×0.1 |
| Tussock Sedges (Sedges) | Sedges capture ×10 | Reeds capture nothing |
| Tree Ferns (Ferns) | Ferns ×10 | Trees ×0.2 |
| Nectar Trail (Wildlife) | The site feeds 10× the pollinators | Grazers never settle |

The draft plus the site type is what makes two runs different.

### Site types

Same rules, different constraint. The first region is Urban.

| Site | Opens after | Patches | Rule | In the Ledger |
|---|---|---|---|---|
| **Parking Lot** | The start | 6 | None. | Sweeping ×3 |
| **Drained Canal** | 1 Handover | 6 | No rain and no Rainstorms. Water is what Reeds and Sedges capture, plus the 100 the run starts with. | Water cap ×3 |
| **Rooftop** | 2 | 4 | No woodland. Meadow ×3 in the full sun, but a meadow takes 20 minutes to settle into the gravel, and only while 25 Shrubs per meadow patch anchor it. Canopy comes from the shrub route (section 8). | Arrivals twice as often |
| **Brownfield** | 3 | 6 | The soil is poisoned. A patch's soil cannot be improved until the patch is clean. | Decomposition ×3 |
| **Rail Yard** | 4 | 8 | Thin ballast that clears fast. Soil costs ×25. | Soil costs a fifth as much |

**Brownfield poison.** Patch *i* (counting from 0) holds `50,000 × 4^i` units. Decomposers clean it at `(Fungi × 0.5 + Lichen × 0.3 + Worms × 0.2) × decompMult` per second, one patch at a time, in order. The compost bed multiplies cleaning exactly as it multiplies decomposition, so the answer is a compost bed first and soil on it before anything else, and that bed is the first patch to be clean. Habitats can be assigned and plants grown on poisoned ground; only its soil is locked. The patch panel shows the poison left and the time to clean it, and the bottleneck line names it when Nutrients are waiting on it.

**Each ground type has its own art**: pavement, roofing felt, concrete slab, and track on ballast, each in three states of wear.

### Pacing

**Target:** first Handover in 45 to 60 minutes; the next few in 20 to 30; under 5 minutes once automation exists. Measured with the balance bot (`npm run balance`), which plays close to optimally; a person will be slower.

A full tour, each site played with the best layout the bot found for it:

| Run | Site | Time | |
|---|---|---|---|
| 1 | Parking Lot | 45 min | |
| 2 | Drained Canal | 21 min | |
| 3 | Rooftop | 21 min | |
| 4 | Brownfield | 18 min | All three food chains complete |
| 5 | Rail Yard | 18 min | |
| 6 | Parking Lot | 18 min | Old Growth bought after this |
| 7 | Drained Canal | 3.6 min | |
| 8 | Rooftop | 4 min | |

Five Urban sites take 2 hours 4 minutes of bot play; the tour earns 5,610 Seeds and 43 of the 50 achievements.

First run on the Parking Lot by opening: wetland last 44 min, three early woodlands 46, balanced 49, water-wise 49, three meadows 56, mostly idle 61.

**What the layout decides.** Runs finish on the woodland clock (or the Rooftop's meadow clock), and Seeds are a quarter power of Biomass. So among sensible layouts the *time* barely moves and the *Seeds* move by a few percent; what a site really does is punish the wrong opening. On the Brownfield, three meadows earn 34 Seeds where a compost-led layout earns about 300, and a wetland-first, compost-last layout takes 165 minutes. On the Canal a late wetland costs a fifth of the Seeds (16 against 19.7) and no time at all. `npm run balance -- search` plays 150 layouts per site and finds a different best one for each (Lot `MCFFCW`, Canal `CMWFFC`, Rooftop `MCCW`, Brownfield `CMFWCC`, Rail Yard `FFFMCCWC`), but the top few on every site are within a few percent of each other. This is weaker than the design wants, and it is taken up again in the Watershed layer (section 11), where what a site was *built to* is what counts.

---

## 11. Prestige 2: Watershed

A region is a small **network diagram**: five site nodes joined by corridors. It is a diagram, not a map. A Watershed is one region restored from end to end.

### Standing

Every kind of site has a **Standing** in the current Watershed, set by the most Seeds a single Handover there has paid:

`Standing = 1 + floor(log2(best Seeds))`, and 0 for a site not yet restored.

One for the first Seed, and one more each time the best Handover doubles. A site at 1,000 Seeds stands at 10; the next step is at 1,024.

Standing is why a site is worth doing well and not only finishing. Seeds are a quarter power of Biomass, so each step of Standing is sixteen times the Biomass, and the things that move it are the things the player decides: the opening that suits the site, the draft, the chains, and how long the site is held before it is handed over. A finished site keeps growing. Measured on the Rail Yard with a full Seed Bank, a Handover at the moment of Self-sustaining (3½ minutes) pays 1.04K Seeds; holding to 5 minutes pays 2.00K, 10 minutes 3.11K, 30 minutes 5.58K and an hour 7.49K. Seeds per minute peak at five minutes, so quick Handovers are how the Seed Bank is filled and long ones are how Standing is pushed.

Only the best Handover counts, so a poor run costs nothing.

### Connect

When all five site types of the region are in the Ledger, the player can **Connect the Watershed**.

- **Links earned** = the Standing of the five sites, added up.
- **Given up:** Seeds, the Seed Bank and the Ledger. The run in progress ends.
- **Kept:** Links, corridors, achievements, records and run history, automation settings and site plans, and every plant and site type already unlocked. The whole region is open from the first run of the next Watershed.
- **Every Link ever earned multiplies Seeds:** `Seeds × (1 + 0.25 × Links earned in total)`. Spending Links does not reduce it. The first Connect (about 50 Links) makes this ×13.5.
- **A new Watershed begins with Seeds:** 2 for every Link ever earned. After the first Connect that is about 100, enough to buy the cheap half of the Seed Bank back before the first run. Without it the first run of every Watershed was the very first run of the game over again, 36 minutes of it; with it the run takes 18 and the choice of what to buy back first is the player's.

When to connect is a judgement. Links arrive quickly while each site is restored for the first time, then slowly as best Handovers are beaten, and a Watershed never stops paying a little more.

### Corridors

Links build **corridors**. Each lies between two site types and changes a rule for good. The network grows outward from the region's first site: a corridor can be built once either of its ends has been reached.

| Corridor | Between | Links | Effect |
|---|---|---|---|
| **Site Plans** | Parking Lot, Canal | 8 | Each kind of site remembers its last layout and plants, and lays the patches out again as they open |
| **Soil Crew** | Parking Lot, Rooftop | 12 | Nutrients are spent on soil, shallowest patch first |
| **Heirloom** | Parking Lot, Brownfield | 12 | One cultivar is kept from site to site, on top of the draft |
| **Stewards** | Canal, Rail Yard | 25 | A finished site is handed over, and the next draft picked the way it was last picked |
| **Standing Meadow** | Canal, Rooftop | 15 | Every site begins with Pollination online |
| **Wet Ground** | Rooftop, Brownfield | 15 | Every site begins with Retention online |
| **Open Country** | Brownfield, Rail Yard | 20 | Every site feeds twice the animals |
| **Old Roots** | Rooftop, Rail Yard | 30 | Nurse Logs and Old Growth survive a Connect |

137 Links in all. The first Connect pays for the three automation corridors or for Old Roots and one other, not both.

### Automation

Automation is spread over two layers on purpose. The **Gardener** (Seed Bank) plants more of whatever is growing. The corridors do the rest, and each has its own switch in the Automation dialog.

- **Gardener:** a switch for every plant. With Site Plans it also starts the plants a site type was last handed over with.
- **Site Plans:** applied as patches open. "Remember this layout" saves the site as it stands.
- **Soil Crew:** a switch for each habitat. At most five soil levels a tick, so it never empties the bank in one go.
- **Stewards:** hand over once the site is Self-sustaining and would pay at least a chosen number of Seeds, then go to the same site, the next site in turn, or the weakest site (the default). The Seed threshold is the lever from "Standing" above: at 0 they hand over the moment a site finishes, and raised it makes them hold a site for a better Handover.
- Automation runs inside the simulation step, so it works offline too. Offline time is simulated in coarse steps, so it is somewhat slower there.

Automation never does three things: sweep the first patch open, spend Seeds, or Connect. After a Connect the player comes back for one run, buys Head Start, and the sites then start themselves.

### Records

The Ledger keeps one entry per site type (best Biomass, best Seeds, fastest time, times restored) and, across Watersheds, each site's records and the last 20 runs with their Seeds per minute and layout.

### Regions

Connecting the first Watershed opens the next region. A Watershed is spent in one region, chosen at Connect; each region has its own five site types, species and corridor network, and Links are shared between them. The Watershed dialog has a tab for each region reached. Planned after the Dry Country: River Delta, Boreal and Coast (M4).

### The Dry Country

The second region: quarries, salt pans and burnt hills. Three rules set it apart from the city, and each is a region or site modifier, not special-case code.

1. **A fifth of the rain.**
2. **No dry floor.** In the city a thirsty plant with no water still grows at 10% (40% with Dew Collectors). Here it grows only as far as the water goes, so thirsty plants past what the water can feed add nothing. Dew Collectors does nothing here and says so.
3. **No Woodland; Scrub instead.** Moss, Sedges, Trees and Ferns do not grow, and a Wetland can be dug only at the Dry Wash. A plant whose habitat a site bans is not sold, drafted or started there, and animals whose home cannot exist do not arrive.

**Scrub** is the region's habitat: it matures in 25 minutes, only as fast as it is planted (15 Sagebrush per patch), and nothing that grows in it drinks.

| Plant | Grows in | Base cost | Biomass/s | Special |
|---|---|---|---|---|
| Biocrust | Bare ground | 50 | 0.05 | Catches 0.002 water/s as dew over all the open ground, so it is worth more as soil deepens. Counts toward Retention |
| Sagebrush | Scrub | 300 | 1.5 | Never drinks. Scrub needs 15 per patch to mature |
| Succulents | Scrub | 2,500 | 4 | Never drinks. Each holds 4 water, so a Rainstorm lasts longer. Half a bloom toward Pollination |
| Mesquite | Scrub | 20,000 | 30 | Never drinks. Brings up 0.1 water/s. Unlocks after two Dry Country Handovers |

Grass, Lichen, Wildflowers, Fungi, Worms and Shrubs grow in both regions.

The Functions are the same five, reached by dry routes. A route that cannot be followed on a site is not shown there.

- **Retention**: Biocrust counts as ground cover. Where no Wetland can be dug, water is held by 30 Succulents on scrub soil 5.
- **Canopy**: 40 Sagebrush and a grown Scrub. Canopy multiplies Scrub ×5 as it does Woodland, and so do seed dispersers and the Forest Chain. Nurse Logs and Old Growth speed Scrub as they do Woodland.

| Site | Opens after | Rule | Ledger bonus |
|---|---|---|---|
| Gravel Pit | Connecting | The region's rules and nothing more | Plants catch 3× the water |
| Dry Wash | 1 Handover | Rainstorms 5× as likely, 5× the water held, and a Wetland can be dug | Rainstorms 3× as likely |
| Salt Flat | 2 | Eight patches under a thin crust. Meadow ×0.1, Succulents ×10 | Scrub ×2 |
| Burn Scar | 3 | Wildflowers ×10. Scrub grows back half as fast | Nutrients ×2 |
| Mesa | 4 | Four patches of rock. Sweeping does a tenth; roots and Lichen break rock 10× as fast. Biocrust catches 5× the dew | Roots clear rubble 3× as fast |

Six animals live in Scrub, one for each role: Hawk Moths (pollinators, come to 20 Succulents), Darkling Beetles (detritivores, 40 Biocrust and 10 Fungi), Quail (seed dispersers, 30 Sagebrush and scrub soil 3), Jackrabbits (grazers, 20 Sagebrush and 30 Grass), Lizards (insectivores, a pollinator or detritivore and scrub soil 4) and the Coyote (apex, a grazer or seed disperser and a grown Scrub at soil 6). City animals whose home is a Meadow still arrive, so a dry site can fill a role twice over.

Dry cultivars, offered once their plant is unlocked:

| Cultivar | Upside | Downside |
|---|---|---|
| Silver Sage | Sagebrush ×10 | Grass ×0.2 |
| Barrel Cactus | The site holds 5× the water | Succulents ×0.2 |
| Honey Mesquite | Mesquite ×10 | Scrub matures half as fast |
| Dew Crust | Biocrust catches 10× the dew | Scrub ×0.5 |
| Creosote Ring | Scrub ×5 | Meadow ×0.2 |
| Superbloom | Meadow ×5 | Everything drinks twice as much |

Flash Meadow's cost is Woodland **and Scrub** ×0.2, so it is not free here.

The Dry Country's corridors grow outward from the Gravel Pit and cost 320 Links in all:

| Corridor | Joins | Links | Effect |
|---|---|---|---|
| Cisterns | Gravel Pit, Salt Flat | 20 | Every site holds 3× the water |
| Groundwork | Gravel Pit, Dry Wash | 25 | Head Start, Starter Stand and Open Ground survive Connect |
| Nursery Stock | Gravel Pit, Burn Scar | 30 | Every site begins with 10 of each plant that grows there |
| Trade Winds | Dry Wash, Salt Flat | 30 | Arrivals 3× as often |
| Seed Exchange | Dry Wash, Mesa | 45 | Draft one more cultivar |
| Rangeland | Salt Flat, Burn Scar | 50 | Every Handover pays twice the Seeds |
| Living Soil | Burn Scar, Mesa | 60 | Every site begins with Decomposition online |
| Standing Crew | Salt Flat, Mesa | 60 | The Gardener and Catchers survive Connect |

**What the layout decides here.** `npm run balance -- search 40 dryland` plays 40 layouts on each site from the same save (M = meadow, C = compost, S = scrub, W = wetland):

| Site | Best | Seeds/min | Worst | The best fifth use |
|---|---|---|---|---|
| Gravel Pit | `MSCSCC` | 9.7 | `SSSMCM` 6.6 | 1.9 meadow, 2.5 compost, 1.6 scrub |
| Dry Wash | `WCMCSM` | 25.5 | `SMSWSC` 14.3 | 1.9 meadow, 1.5 wetland, 1.6 compost, 1.0 scrub |
| Salt Flat | `CMSSCSCS` | 38.7 | `CCCCCCSM` 26.0 | 1.8 meadow, 3.0 compost, 3.3 scrub |
| Burn Scar | `CMSMCC` | 339 | `SSSCMS` 243 | 1.6 meadow, 3.0 compost, 1.4 scrub |
| Mesa | `CMCS` | 122 | `SSCM` 101 | 1.1 meadow, 1.9 compost, 1.0 scrub |

The sites differ from one another and from the city: the Salt Flat wants scrub on three or four of its eight patches, the Dry Wash is the only one that digs for water, and the dry sites reward compost more than any city site does, because Biocrust dew scales with soil. As in the city, the top handful of layouts on a site are within a few percent of each other and what a site reliably does is punish the wrong one (a third fewer Seeds a minute). On a first visit, water is short for 8 of the Gravel Pit's 13 minutes and falls to 3%, against 10% at worst in the city.

**Pacing.** `npm run balance -- watershed 50 1 dryland`: the first Dry Country Watershed is connected 1 h 26 min after the city's, for 83 Links (the five sites by hand in 26 minutes, the first of them 13, then an hour left to the Stewards); the next takes 1 h 13 min for 96. Unattended Handovers there take 2½ to 5 minutes, with the odd one at 10. That is close to the pace of a second Urban Watershed (89 Links in 1 h 20 min), so neither region is the better farm.

### Pacing

Measured with `npm run balance -- watershed`. The first Watershed is played by hand; later ones are one run by hand and then left to the Stewards for an hour, with Seeds spent every half hour.

| | Played | Links | Notes |
|---|---|---|---|
| Watershed 1 | 1 h 58 min | 53 | Five sites in 1 h 48 min (36 Links), then three more runs |
| Watershed 2 | 1 h 20 min | 89 | First run 19 min |
| Watershed 3 | 1 h 17 min | 102 | The Urban network is complete here |

An unattended Handover takes 3½ to 7 minutes. Left alone for longer, a Watershed creeps upward by a few Links an hour.

These figures include the Codex. Before it existed the same bot connected at 2 h 17 min for 51 Links, then 1 h 19 min for 83 and 1 h 18 min for 91: the bot's first four sites are unchanged, then "Plants of the city" is complete and doubles all Biomass, which takes about twenty minutes off the first Connect.

The first Connect was planned for 8 to 12 hours. That figure was set before anything was built and does not fit the game that exists: five sites take two hours, and nothing in a sixth hour of Urban sites is new. A person will take perhaps twice the bot's time.

---

## 12. Prestige 3: Planet

Connected watersheds move three **planetary meters**, according to how each region was built:

| Meter | Fed by |
|---|---|
| **Carbon** | Woodland-heavy regions |
| **Water Cycle** | Wetland-heavy regions |
| **Biodiversity** | Distinct species and Functions in the Ledger |

Meter thresholds unlock **Climate Shifts**: global rule changes, with a limited number active at once. They are structural rules, not multipliers (see the review below). Examples: Monsoon (rain arrives only as Rainstorms), Long Summer (no dry floor anywhere; Woodland and Scrub mature three times as fast), Deep Soil (soil costs a tenth, and stops at level 20).

**Epoch** is the third reset: when all three meters pass a threshold, reset every region for **Strata**, which raise the meter ceilings and unlock new planet states (contaminated, desertified, flooded).

**The ending:** all three meters at 100% on the first planet. Postgame is Deep Time: Epoch resets with rising targets.

**Pacing target:** credits at 25 to 40 hours (it was 60 to 100; see the review below).

This layer is the least certain part of the design. It was reviewed at the end of M3, below.

### Review after M3

What two prestige layers and a second region showed, and what it changes here before M4 is built:

1. **Structure changes builds; multipliers do not.** Every attempt to make sites differ with a bigger multiplier failed (M2 tried three and removed them; Hard Ground's Biomass ×50 erased its own rules). What worked was structural: a habitat that cannot be built, a plant that is not there, water as a budget with no dry floor. So **Climate Shifts must be structural rules, not multipliers.** "Monsoon: rain ×10" is replaced by "rain arrives only as Rainstorms"; "Long Summer: thirst ×3" by "no dry floor anywhere". The ten Hard Ground rules are the tested candidates: each has a measured way through and a measured cost of ignoring it, so a Climate Shift can be an attempt's rule made global.
2. **The meters must read what was built, because nothing else does.** A site's layout moves Seeds by a few percent at the top (DESIGN §10 and §11), so Seeds, Standing and Links all reward only that a site was finished well. That is the open item from M2. The meters are the place to close it: each Connect moves them by what its five Ledger sites **settled** as (grown Woodland and Scrub patches for Carbon, Wetland patches and water held for the Water Cycle, distinct plants and animals for Biodiversity). A Watershed is then built *for* something, and the fastest layout is no longer the only right one. Only settled patches count, so a layout cannot be swapped in at the last second.
3. **By this layer nobody is playing sites.** Unattended Handovers take 3 to 5 minutes and a Watershed about 75. The Planet layer's decisions therefore have to be made at the scale the player is actually at: which region the next Watershed is spent in, what it is built for, and which two or three Climate Shifts are running. It needs no new per-site mechanics.
4. **The pacing target was a guess.** "Credits at 60 to 100 hours" was written before the game existed, like the first-Connect figure that was out by a factor of four. On measured pace (one Watershed about every 75 minutes, three regions still to come) the honest target is **25 to 40 hours**, to be measured by the bot in M4 and not padded to reach a number.
5. **A third reset needs things that survive it, from the start.** Connect was only comfortable once corridors kept Seed Bank upgrades (Groundwork, Standing Crew). Epoch resets two or more corridor networks worth hundreds of Links each, so Strata must buy "kept" rules first, and the Vault, the Codex, achievements and Hard Ground rewards are never reset by anything.
6. **Cut:** the "new planet states (contaminated, desertified, flooded)" as separate content. They are Climate Shifts that cannot be switched off, which is what Deep Time needs anyway.

Still open for M4: the meter numbers, how many Climate Shifts may run at once (two is the starting point), and whether Epoch keeps the Ledger.

---

## 13. Endgame systems

### Food Web

Opened by the Wildlife upgrade in the Seed Bank (25 Seeds). Animals are **not bought**. Each species arrives when the site suits it, never leaves, and its population grows toward a carrying capacity:

```
capacity = 4 × log10(1 + food) × animal.<role> modifiers
food     = Σ what it eats: plants × points each, or animals of a prey role × points each
growth   = 1/90 of the gap to capacity each second (twice that with Wildlife Corridor)
```

Food counts by its logarithm, so ten times the plants feed four more animals. Populations never fall: if the food goes, the animals stay and stop growing.

Each species fills one of six **roles**. A role is **filled** when the animals in it, across all its species, number 10 or more. A filled role gives its own effect:

| Role | Species (home) | Arrives when | Effect when filled |
|---|---|---|---|
| **Pollinators** | Bees (meadow) | 25 Wildflowers | Wildflowers ×3, Shrubs ×3 |
| | Moths (woodland) | 10 Ferns | |
| **Detritivores** | Woodlice (compost) | 20 Fungi, compost bed at soil 2 | Decomposition ×3 |
| | Beetles (woodland) | 10 Trees | |
| | Snails (wetland) | 20 Reeds | |
| **Seed dispersers** | Sparrows (meadow) | 10 Shrubs, meadow at soil 4 | Woodland ×3, Shrubs ×3 |
| | Squirrels (woodland) | 10 Trees, a mature woodland | |
| **Grazers** | Rabbits (meadow) | 60 Pioneer Grass, meadow at soil 3 | Pioneer Grass ×5 |
| | Geese (wetland) | 30 Reeds, mature wetland at soil 3 | |
| **Insectivores** | Swallows (meadow) | Pollinators filled, meadow at soil 5 | All Biomass ×2 |
| | Bats (woodland) | Pollinators filled, a mature woodland | |
| | Frogs (wetland) | Pollinators or Detritivores filled, mature wetland at soil 4 | |
| **Apex predators** | Fox (meadow) | Grazers filled, mature meadow at soil 6 | All Biomass ×3 |
| | Owl (woodland) | Seed dispersers filled, mature woodland at soil 3 | |
| | Heron (wetland) | Insectivores filled, mature wetland at soil 6 | |

Plant-eaters eat plants; insectivores and apex predators eat the roles below them, so a predator can only arrive once its prey role is filled, and its capacity follows the prey.

The roles are joined by "is eaten by" links. **Three filled roles along a path make a chain**, and a chain is the large multiplier:

| Chain | Roles | Effect |
|---|---|---|
| **Bloom** | Pollinators → Insectivores → Apex | Meadow ×10 |
| **Rot** | Detritivores → Insectivores → Apex | Nutrients ×10 |
| **Forest** | Pollinators → Seed dispersers → Apex | Woodland ×10 |

Grazers link to Apex but are in no chain: they are the cheapest way to bring a predator in. Every chain ends at an apex predator, and each apex species wants a different deep, mature habitat, so the Food Web turns the patch layout into a question about which chains a site can carry. None is required for a Handover.

The Food Web dialog draws the six roles as a graph: a lit box for a filled role with its count out of 10, solid lines between two filled roles, the three chains with which role each is missing, and every species with its population and capacity, or what it is still waiting for. A player should be able to say from that picture alone why a chain is or is not lit.

Animals are drawn in the scene (one sprite on arrival, two at 5, three at 10), moved by the renderer: bees and moths hover, swallows and bats swoop, rabbits, sparrows, squirrels and frogs hop, the fox roams, the owl and heron stand and wait. The music gains a third layer while any chain is complete.

Animals also count toward Functions (section 8), and two Arrivals belong to them (section 9).

### Seed Vault

A cultivar grown through **three Handovers** is kept in the Vault for good. Each kind of site then has **one slot**: a Vault cultivar put there is grown on every later visit to that kind of site, on top of the draft, and is never also offered in it. Two Hard Ground attempts each add a slot. The Vault is the second tab of the Seed Bank dialog and appears once any cultivar has been through a Handover; a cultivar whose plant does not grow on a site cannot be put there, and the card says so.

The choice is per site because the same cultivar helps one site and hurts the next. `npm run balance -- vault [region]` plays each kind of site with the bot's draft, then again with each other cultivar added (Seeds a minute against the draft alone):

| Cultivar | Helps | Hurts |
|---|---|---|
| Heavy Canopy | Rail Yard ×1.80, Canal ×1.55, Brownfield ×1.56 | Parking Lot ×0.72 |
| Flash Meadow | Rooftop ×2.07, Gravel Pit ×1.85, Brownfield ×1.60 | Parking Lot ×0.84, Canal ×0.85 |
| Drought Stock | Rail Yard ×1.36 | Rooftop ×0.24, Parking Lot ×0.39 |
| Thicket Shrubs | Rooftop ×2.46, Brownfield ×1.81, Burn Scar ×1.72 | |
| Creosote Ring | Salt Flat ×1.46 | Dry Wash ×0.61, Gravel Pit ×0.65 |
| Nectar Trail | Rooftop ×2.44 | Dry Wash ×0.27, Brownfield ×0.41 |
| Gale Seeds | Gravel Pit ×6.47, Rooftop ×2.81 | Salt Flat ×0.81 |

Gale Seeds at the Gravel Pit is out of line with everything else on that table: with a fifth of the rain, three times the Rainstorms is most of the site's water. It is left as found until a person has played the Dry Country.

### Hard Ground

Ten attempts, open from the first Watershed. An attempt is a kind of site you have already handed over, played **from nothing** under one hard rule:

- Nothing you own applies: no Seeds, Seed Bank, achievements, Links, corridors, Ledger, Vault or Codex. Every attempt uses the same fixed **kit** of twelve Seed Bank upgrades (Head Start, Starter Stand, Open Ground, Seed Trays, Deep Roots, Topsoil, Rain Barrels, Nurse Logs, Old Growth, Self-Seeding, the Gardener and Wildlife), so an attempt is the same puzzle for every player and stays the same however far the save has gone.
- The draft is a **fixed offer of four cultivars, choose two**, with no rerolls. The choice is part of the answer.
- The site must be Self-sustaining inside a **time limit**. It is won at that moment; an attempt is never handed over and pays no Seeds.
- The site you were on is set aside exactly as it was and given back when you leave. An attempt can be started over as often as you like, and each one offers a hint ("A way through") for anyone who wants it.
- Winning changes a rule for good. Rewards apply everywhere except inside attempts.

| Attempt | Site | Rule | Offer | Limit | Reward |
|---|---|---|---|---|---|
| Rootbound | Parking Lot | Sweeping does a fiftieth of its work | Runner Roots, Flash Meadow, Deep-Root Grass, Heavy Canopy | 5 min | Every site begins with one more patch open |
| Hardpan | Rail Yard | Soil costs 12× the Nutrients | Worm Castings, Mycorrhizal Mat, Heavy Canopy, Flash Meadow | 20 min | Soil costs half the Nutrients |
| Storm Country | Rooftop | No rain, nothing captures water, no dry floor; Rainstorms 10× as likely | Storm Chasers, Cushion Moss, Thicket Shrubs, Drought Stock | 10 min | Every site holds twice the water |
| Deep Shade | Brownfield | Meadow grows a fiftieth; starts with 10 Ferns | Heavy Canopy, Tree Ferns, Flash Meadow, Night Bloomers | 5 min | Woodland and Scrub grow twice as fast |
| Hedgerow | Rail Yard | No Woodland: the Canopy is 50 Shrubs on settled Meadow soil 8 | Thicket Shrubs, Flash Meadow, Heavy Canopy, Tussock Sedges | 15 min | One more Vault slot |
| Sedge Marsh | Drained Canal | No Reeds | Tussock Sedges, Floodplain Reeds, Cushion Moss, Deep-Root Grass | 12 min | Plants catch twice the water |
| The Long Dry | Gravel Pit | No rain and no Rainstorms | Dew Crust, Silver Sage, Creosote Ring, Barrel Cactus | 7½ min | Twice the rain |
| Open Range | Dry Wash | No Scrub: the Canopy is 50 Shrubs, and Shrubs drink | Thicket Shrubs, Floodplain Reeds, Superbloom, Storm Chasers | 6 min | One more Vault slot |
| Heatwave | Mesa | Everything drinks 10× as much, and no dry floor | Silver Sage, Creosote Ring, Dew Crust, Deep-Root Grass | 13 min | Arrivals twice as often |
| Second Burn | Burn Scar | No Wildflowers | Barrel Cactus, Thicket Shrubs, Silver Sage, Night Bloomers | 6½ min | One more reroll in every draft |

**What the bot found.** `npm run balance -- challenges [n] [name]` plays the known way through each attempt, then the site's usual layout with every pair of cultivars, then *n* random layouts with every pair. With `n` 12 (78 builds an attempt; M = meadow, C = compost, F = woodland, W = wetland, S = scrub):

| Attempt | A way through | Time | The site's usual build, the bot's own picks | Of 78 builds, finish at all |
|---|---|---|---|---|
| Rootbound | `MCFFCW` + Flash Meadow, Deep-Root Grass | 3 min 45 | 5 min 30 | 54 |
| Hardpan | `CCMCWFCC` + Worm Castings, Flash Meadow | 16 min 03 | never | 26 |
| Storm Country | `MCWC` + Storm Chasers, Cushion Moss | 8 min 00 | 8 min 42 | 24 |
| Deep Shade | `CMFWCC` + Heavy Canopy, Tree Ferns | 3 min 48 | 5 min 24 | 48 |
| Hedgerow | `CCCMCCMW` + Thicket Shrubs, Flash Meadow | 12 min 06 | 19 min 48 | 47 |
| Sedge Marsh | `MCMWFC` + Tussock Sedges, Deep-Root Grass | 9 min 33 | 15 min 18 | 29 |
| The Long Dry | `CSSCMS` + Silver Sage, Creosote Ring | 5 min 48 | 10 min 00 | 66 |
| Open Range | `WMCMWC` + Floodplain Reeds, Superbloom | 4 min 33 | 14 min 06 | 66 |
| Heatwave | `SCMS` + Silver Sage, Deep-Root Grass | 11 min 24 | 13 min 12 | 24 |
| Second Burn | `SCMSCS` + Barrel Cactus, Silver Sage | 5 min 00 | 15 min 24 | 66 |

Read honestly:

- Every attempt has a way through with at least a tenth of its limit to spare, and on nine of the ten the site's usual build with the picks the bot would normally make runs out of time. **Storm Country is the exception**: the Rooftop has four patches and no Woodland, so its usual layout is already close to the answer and gets through with 78 seconds in hand.
- **The cultivars decide more than the layout.** On most attempts the usual layout wins if the right two cultivars are chosen; picking wrong costs three to ten times the time (Rootbound with Heavy Canopy: 39 minutes). Layout decides on Hardpan (five patches of Compost or it never finishes), The Long Dry (three patches of Scrub) and Hedgerow.
- Several ways through were not the ones designed. Rootbound was written around Runner Roots; the fastest build ignores it and grows Grass. Open Range was written around Thicket Shrubs; Superbloom beats it. The hints give the bot's answer.
- Second Burn is the gentlest: any build with Silver Sage gets through.
- The limits are set from a bot that never hesitates. A person will be slower, so they may need loosening once someone has played them.
- Multiplying Biomass to shorten attempts was tried (×50, then ×4) and removed: every build then finished on the maturity clock and the rules stopped mattering. Attempts take the 4 to 16 minutes a real run takes with the kit.

### Codex

Everything that has ever grown, arrived or been drafted on one of your sites, kept through every Watershed. It is the second tab of the **Almanac** (the Achievements dialog, renamed). An entry not yet met shows as "?". There are seven sets, and a complete set changes a rule for good:

| Set | Entries | When complete |
|---|---|---|
| Plants of the city | 11 | All Biomass ×2 |
| Animals of the city | 15 | Animals settle in twice as fast |
| City cultivars | 20 | Two more cultivars offered in every draft |
| Arrivals | 5 | Arrivals twice as often |
| Plants of the Dry Country | 4 | Scrub ×2 |
| Animals of the Dry Country | 6 | Nutrients ×2 |
| Dry Country cultivars | 6 | Every Handover pays twice the Seeds |

The cultivar sets are the long ones: a cultivar is met only by drafting it or growing it from the Vault, so they reward taking the offer you would not normally take.

### Achievements

60 of them: Biomass grown, each plant in number, soil depth, each Function, Handovers, site types restored, Seeds, Seed Bank upgrades, fast Handovers, Arrivals caught, the Food Web, the Watershed (Watersheds connected, Links earned, corridors built), the Dry Country (its first Gravel Pit, Salt Flat and Mesa, 100 Sagebrush, 100 Succulents), Hard Ground (one attempt won, all ten), the Seed Vault (one cultivar kept, ten) and the Codex (a set complete). A single achievement gives nothing, because nothing in this game is a small percentage: **every tenth one doubles all Biomass**. The dialog shows progress toward each and how many are left until the next doubling.

### Offline progress

The real simulation, run in coarse steps, respecting water and capacity. Capped at 8 hours; Long Sleep raises the cap to 24 and Deep Sleep to 72. Standing Orders keeps the tended patch tended while away. Animals arrive and grow offline like everything else.

---

## 14. The bottleneck line

One line under the rates, always visible, naming the single thing holding back the most Biomass and the fixes available:

> **Water: plants at 68%.** Richer soil grows thirstier plants. Moss, reeds in a wetland and level its soil, or catch a Rainstorm.
>
> **Decomposition: 40% of litter processed.** More fungi or a compost bed.
>
> **Woodland 12% grown.** Growing at 30% speed. Plant 7 more Trees for full speed.
>
> **Poisoned ground.** Its soil cannot be improved until it is clean: about 4m to go. More Fungi, Worms or Lichen clean faster, and a Compost Bed multiplies them.

A full production breakdown (every multiplier, by source) is one click away. The player should never have to guess why a number is what it is.

---

## 15. Parked ideas

Not planned. Listed so they are not re-proposed by accident.

- **Seasons.** Adds unpredictability to an idle game for little gain.
- **Weather damage or pests.** Conflicts with pillar 5.
- **Multiplayer or leaderboards.** Out of scope until after release.
- **Screen-bottom overlay mode** in the style of Rusty's Retirement. Attractive, but a different product; reconsider after M1.
