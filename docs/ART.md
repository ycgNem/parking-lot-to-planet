# Art Bible and PixelLab Pipeline

All art and audio is generated with **PixelLab**. Nothing is hand-drawn and nothing comes from another generator. **Art is real from the first milestone: there is no graybox stage and no placeholder art.** A feature is built against its generated sprites, not against rectangles.

The list of assets to make lives in [`art/manifest.json`](../art/manifest.json). This document is the rules; the manifest is the work queue.

---

## 1. Look

Cozy, readable, a little melancholy at the start and lush by the end. Closer to Rusty's Retirement than to a retro platformer.

- **Side view**, flat-on. No perspective, no isometric.
- **Selective dark outline**: 1 px, in the darkest shade of the object's own ramp, never pure black.
- **Three-step shading** per material. Light from the top left.
- **No anti-aliasing, no gradients.** Dithering only inside soil.
- **Medium detail.** A sprite must read at 1× scale.
- The world starts barren and ends green. **Green is progress**: barren assets have no green in them at all, but they are sunny, not gray. A barren site has a blue sky, cream and ochre walls, old paint and rust, and pale ochre fill underground; gray is kept for asphalt, concrete and gravel. A first screen of gray on gray reads as dead rather than as waiting (a player said so), so the colour comes from the sky, the city and the ground, and the green arrives with the player's plants.

---

## 2. Palette

Fixed. Pass these hex values as the `palette` on every tool that accepts one. `src/style.css` mirrors them for the UI.

| Ramp | Colors |
|---|---|
| Asphalt | `#1b1c22` `#2e3038` `#4a4d57` `#74777f` `#a9aaae` `#d9d6cc` |
| Soil | `#2a1d16` `#4a3222` `#6b4a2f` `#8f6a43` `#b99564` |
| Green | `#16301f` `#23512c` `#3a7a3a` `#62a544` `#9ccf5a` `#d3e88a` |
| Water and sky | `#1d3550` `#2f6690` `#57a3c4` `#a6dbe6` |
| Accents | `#e8c547` yellow · `#d9643a` rust · `#c9457a` magenta · `#f2ead3` cream |

Habitat identity colors, also used in the UI: Meadow `#9ccf5a`, Woodland `#23512c`, Wetland `#57a3c4`, Compost `#8f6a43`.

---

## 3. Scene geometry

The scene is a **256×144** canvas, scaled by whole numbers only. PixelLab's best image tool tops out at 256 px a side, so the scene is sized to what one generated backdrop can fill. `src/ui/layout.ts` holds the same numbers.

```
y=0   ┌────────────────────────────────────────────────┐
      │ backdrop (sky, wall, fence): one 256×144 image  │
y=24  │ ┌─────┬─────┬─────┬─────┬─────┬─────┐           │
      │ │patch│patch│patch│patch│patch│patch│  40×64 each, above ground
y=88  ├─┴─────┴─────┴─────┴─────┴─────┴─────┴───────────┤  ground line
      │ │soil │soil │soil │soil │soil │soil │  40×56 each, cutaway
y=144 └────────────────────────────────────────────────┘
      x=8                                   x=248
```

- Six patches, 40 px wide, starting at x=8. The 8 px margins continue the neighbouring soil tile.
- Other patch counts use the same sprites (`patchLayout` in `src/ui/layout.ts`). **Four** (Rooftop) are centred from x=48, with the roof showing either side and a 1 px dark edge on the planter. **Eight** (Rail Yard) are drawn in 32 px columns edge to edge: ground and soil sprites are cropped to the column, and patch sprites keep their full 40 px and overlap their neighbours by 4 px a side.
- Backdrops have a dead-flat ground line at y=88 and plain earth below it.
- Each site has its own ground in three states of wear (`intact`, `cracked`, `broken`): pavement, `roof`, `slab` and `track`.
- Pavement sprites are 40×16, drawn at y=80. Their top 5 rows are empty, so the slab surface is at y=85 and rubble stands on it.
- Organism overlays and patch sprites are bottom-anchored on y=88.
- Draw order: backdrop → soil → underground overlays → pavement and rubble, or patch sprite → organism overlays → buffs (soak, swarm, rain) → selection and Tend markers → Arrival → particles.
- Alternate soil columns are mirrored so neighbours on the same tier do not visibly repeat.

Every canvas dimension must be a **multiple of 4** (a PixelLab requirement).

### What the code animates

Nothing is animated by the generator. Motion is done in the renderer, which keeps every frame on-model and costs no generations:

- **Sway**: plant sprites are drawn row by row with a small sideways sine offset that grows toward the top.
- **Growth**: each habitat has three stage sprites. A patch shows the lower of its maturity stage and its population stage, so it never looks more grown than what is planted in it.
- **Density**: small organism sprites are added at 1, 10, 25, 50 and 100 owned.
- **Backdrop**: the barren and alive versions cross-fade as Functions are earned and patches mature. The music cross-fades with it.
- **Particles**: dust, leaves and sparks are single palette pixels.
- **Poison**: on the Brownfield, `under_toxin` is drawn over the soil column and fades as the patch is cleaned.
- **Animals**: one sprite per species, drawn facing right and mirrored when it turns. A species shows one sprite on arrival, two at 5 animals and three at 10. Each has a motion in `ANIMAL_MOTION` (`src/ui/scene.ts`): bees and moths hover, swallows and bats swoop, woodlice, beetles, snails and geese walk, sparrows, squirrels, rabbits and frogs hop, the fox roams, and the owl and heron perch. An animal keeps to patches of its home habitat when the site has one.
- **Music**: a third track, `music_wild`, fades in over the other two while any food chain is complete.

---

## 4. Pipeline

### Step 1: the style anchor

Everything depends on one approved image, `art/anchor/style_anchor.png` (48×64): a slice of the game showing cracked asphalt, a grass tuft, a flower and a soil cutaway. Four candidates were generated and candidate 1 was chosen; the others are kept in `art/anchor/candidates/`.

A style image must fit inside the output canvas, so the anchor is cropped to each sprite size: `anchor_40x56.png`, `anchor_40x16.png`, `anchor_32.png` and `anchor_16.png`. The manifest names which crop each asset uses.

### Step 2: generate

| Need | Tool | Notes |
|---|---|---|
| Every image | `create_image_pro_flash` | Pass the anchor crop as the style image, the 25-colour palette, and the manifest's `stylePrefix` plus the asset's prompt. Up to 256 px a side. 5 generations up to 96 px, 6 up to 208, 9 up to 256. |
| A variant of an existing image (alive backdrop from barren, cracked pavement from intact, later growth stages) | `edit_image_pro_flash` | Keeps composition and identity. The manifest marks these with `editOf`. |
| Transparent sprites that come back with a background | `remove_background` | Then palette-snap. |
| Sound effects | `create_sound_effect` | WAV. |
| Music | `create_music` then `make_music_loop` | Instrumental MP3. The loop tool returns loop points rather than a trimmed file; they are recorded in `src/ui/audio.ts`. |

Do not use the object, state or animation tools for scene art: they cost more per asset and are not needed, since the renderer does the animation.

Before the first call to any tool in a batch, read its current limits and price with `search_help(tool="<name>")`. It is free.

### Step 3: check and record

Every image goes through mechanical checks before it is accepted (`art/tools/artkit.py`): exact size, palette colours only, no semi-transparent pixels, opaque where it must be, and bottom-anchored sprites touching their bottom edge. Then it is reviewed by eye on an upscaled contact sheet and in a scene mock (`art/tools/mock.py`, output in `art/preview/`).

For each finished asset: save it to the `file` path in the manifest, set `status` to `done` and store the PixelLab id in `pixellabId`. `art/generated.json` keeps the attempt count and review notes for each asset; rejected attempts are kept in `art/attempts/`.

Statuses: `todo` → `done` (reviewed in the scene) or `weak` (shipped, worth another attempt).

### Cost control

- Generating the current milestone's manifest entries is part of the milestone and needs no separate go-ahead.
- Check `get_balance` before each batch and report the cost after it. Stop and ask only if a batch would exceed the remaining subscription generations or need paid credits.
- Generate the cheapest representative assets first (one patch, one soil tile, one icon) and review them **in the scene** before running the rest.
- If a sprite drifts from the anchor, regenerate it. Do not repaint it and do not accept it.
- M1 cost 627 generations for 74 assets, including the anchor candidates and every retry: about 8.5 per asset.
- M2 cost 676 generations for 58 assets, about 11.7 per asset. Animals are the expensive kind: a 16×16 creature that reads at 1× took two or three attempts on average. 3,010 subscription generations were left afterwards.
- M3's Dry Country batch cost 557 generations for 51 assets (49 images, 2 music tracks), about 10.9 per asset. Ground pieces (145 for 15) and backdrops (144 for 10) were the expensive kinds: a ground edit often lands a row low or drops a layer, and every backdrop pass is 9 generations. Tiny animals took up to five attempts; passing only the wanted ramps as the palette fixed colour drift that prompts could not. Site badges keep their frame only when edited on a white background. 2,453 subscription generations were left afterwards.
- The warm redo of four Urban barren backdrops (Parking Lot, Canal, Rooftop, Rail Yard) and `soil_0`, after a player found the gray first screen dead, cost 114 generations: nine 9-generation Pro Flash edits of the gray backdrops themselves (so each still lines up with its alive version) plus one 9-generation inpaint, four 5-generation `soil_0` attempts, and four 1-generation Pixen edits, all rejected because Pixen moves the ground line or paints letters. Snap these backdrops by Lab distance to the palette without the greens (`artkit.py --snapwarm`): the plain RGB snap turns cream clouds yellow-green and blue sky gray. Copy the shipped rows from y=88 down back in (`--earthfrom=`) so the ground stays exactly what the alive backdrop expects. Then `soil_1` and `soil_2`, still gray underneath, made the tiers read backwards, so they were redone as 5-generation Pro Flash edits of the warm `soil_0` (two each), and one more edit swapped `soil_3`'s gray gravel band for ochre fill: 25 generations, 139 for the whole redo. Editing the tier below keeps the fill identical from tier to tier. 2,314 subscription generations were left afterwards.

---

## 5. Asset conventions

- Files: `public/assets/<category>/<id>.png`, lowercase with underscores.
- Sprites are bottom-anchored: the object's base sits on the bottom edge of its canvas.
- Transparent backgrounds everywhere except backdrops and soil tiles.
- No text baked into any image.
- One object per sprite. Density comes from the renderer placing copies.
- UI frames are 9-sliced with CSS `border-image` at 2× (`src/style.css`): `panel.png` slice 18, `button.png` and `button_green.png` slice 4 4 5 4.
- Animals are 16×16 (the fox 24×16, the heron 16×24), drawn facing right, standing on the bottom edge. A creature should fill about 10 px of its canvas so it reads small beside the plants.
- Sound effects differ widely in loudness as generated. Each has a gain in `src/ui/audio.ts`; adjust it there instead of re-rendering.

---

## 6. What each milestone needs

The manifest lists every M1 asset with its prompt. Later batches are sized here and written into the manifest as the first task of their milestone, because their designs will have changed by then. Every milestone generates its own art as part of the milestone.

| Milestone | Batch | Rough count |
|---|---|---|
| **M1** (done) | Anchor, 2 sites × 2 backdrops, 4 habitats × 3 stages, soil tiers and overlays, pavement, rubble, organism overlays, Arrivals, icons, UI kit, 8 sound effects, 2 music tracks | 74 |
| **M2** (done) | 3 sites × 2 backdrops, 9 ground pieces and the poison overlay, 4 organisms with icons, 15 animals, role, site, medal and Seed Bank icons, 2 Arrivals, 2 sound effects, 1 music track | 58 |
| **M3** | Dry Country batch (done, 51): 5 sites × 2 backdrops, 15 ground pieces, the Scrub habitat in 3 stages, 4 organisms with icons, 6 animals, habitat, Links and site icons, 2 music tracks. The network diagram, Automation, Seed Vault, Hard Ground and Codex screens use the existing kit and sprites, so no separate pieces were made for them | ~90 |
| **M4** | River Delta, Boreal and Coast region sets, planet states, meter art, ending illustrations, regional and ending music | ~210 |
| **M5** | Store capsule, key art, trailer stills | ~10 |

---

## 7. Review checklist

An asset is `done` only when all of these hold:

- [ ] Uses palette colors only.
- [ ] Reads at 1× inside the 256×144 scene, next to its neighbors.
- [ ] Outline and light direction match the anchor.
- [ ] Stages of the same object line up at the base and do not jump.
- [ ] Music loop points are recorded and the seam is clean.
- [ ] Barren assets have no green but are not gray all over (§1); living assets are green.
- [ ] Tiers of one thing read in order: soil darkens and deepens from `soil_0` to `soil_4`, never going grayer on the way.
