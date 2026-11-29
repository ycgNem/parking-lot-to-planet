import { assetUrl } from "./dom";

/** Every image the scene draws. Paths are relative to public/assets and match art/manifest.json. */
const IMAGE_PATHS = {
  bg_parking_lot_barren: "backdrops/parking_lot_barren.png",
  bg_parking_lot_alive: "backdrops/parking_lot_alive.png",
  bg_canal_barren: "backdrops/canal_barren.png",
  bg_canal_alive: "backdrops/canal_alive.png",
  bg_rooftop_barren: "backdrops/rooftop_barren.png",
  bg_rooftop_alive: "backdrops/rooftop_alive.png",
  bg_brownfield_barren: "backdrops/brownfield_barren.png",
  bg_brownfield_alive: "backdrops/brownfield_alive.png",
  bg_rail_yard_barren: "backdrops/rail_yard_barren.png",
  bg_rail_yard_alive: "backdrops/rail_yard_alive.png",
  bg_gravel_pit_barren: "backdrops/gravel_pit_barren.png",
  bg_gravel_pit_alive: "backdrops/gravel_pit_alive.png",
  bg_dry_wash_barren: "backdrops/dry_wash_barren.png",
  bg_dry_wash_alive: "backdrops/dry_wash_alive.png",
  bg_salt_flat_barren: "backdrops/salt_flat_barren.png",
  bg_salt_flat_alive: "backdrops/salt_flat_alive.png",
  bg_burn_scar_barren: "backdrops/burn_scar_barren.png",
  bg_burn_scar_alive: "backdrops/burn_scar_alive.png",
  bg_mesa_barren: "backdrops/mesa_barren.png",
  bg_mesa_alive: "backdrops/mesa_alive.png",
  soil_0: "soil/soil_0.png",
  soil_1: "soil/soil_1.png",
  soil_2: "soil/soil_2.png",
  soil_3: "soil/soil_3.png",
  soil_4: "soil/soil_4.png",
  under_roots: "soil/overlay_roots.png",
  under_mycelium: "soil/overlay_mycelium.png",
  under_worms: "soil/overlay_worms.png",
  under_toxin: "soil/overlay_toxin.png",
  patch_bare: "patches/bare.png",
  patch_meadow_1: "patches/meadow_1.png",
  patch_meadow_2: "patches/meadow_2.png",
  patch_meadow_3: "patches/meadow_3.png",
  patch_woodland_1: "patches/woodland_1.png",
  patch_woodland_2: "patches/woodland_2.png",
  patch_woodland_3: "patches/woodland_3.png",
  patch_wetland_1: "patches/wetland_1.png",
  patch_wetland_2: "patches/wetland_2.png",
  patch_wetland_3: "patches/wetland_3.png",
  patch_compost_1: "patches/compost_1.png",
  patch_compost_2: "patches/compost_2.png",
  patch_compost_3: "patches/compost_3.png",
  patch_scrub_1: "patches/scrub_1.png",
  patch_scrub_2: "patches/scrub_2.png",
  patch_scrub_3: "patches/scrub_3.png",
  pavement_intact: "ground/pavement_intact.png",
  pavement_cracked: "ground/pavement_cracked.png",
  pavement_broken: "ground/pavement_broken.png",
  roof_intact: "ground/roof_intact.png",
  roof_cracked: "ground/roof_cracked.png",
  roof_broken: "ground/roof_broken.png",
  slab_intact: "ground/slab_intact.png",
  slab_cracked: "ground/slab_cracked.png",
  slab_broken: "ground/slab_broken.png",
  track_intact: "ground/track_intact.png",
  track_cracked: "ground/track_cracked.png",
  track_broken: "ground/track_broken.png",
  gravel_intact: "ground/gravel_intact.png",
  gravel_cracked: "ground/gravel_cracked.png",
  gravel_broken: "ground/gravel_broken.png",
  sand_intact: "ground/sand_intact.png",
  sand_cracked: "ground/sand_cracked.png",
  sand_broken: "ground/sand_broken.png",
  salt_intact: "ground/salt_intact.png",
  salt_cracked: "ground/salt_cracked.png",
  salt_broken: "ground/salt_broken.png",
  ash_intact: "ground/ash_intact.png",
  ash_cracked: "ground/ash_cracked.png",
  ash_broken: "ground/ash_broken.png",
  rock_intact: "ground/rock_intact.png",
  rock_cracked: "ground/rock_cracked.png",
  rock_broken: "ground/rock_broken.png",
  rubble_a: "ground/rubble_a.png",
  rubble_b: "ground/rubble_b.png",
  rubble_c: "ground/rubble_c.png",
  org_grass: "organisms/grass.png",
  org_wildflower: "organisms/wildflower.png",
  org_wildflower_b: "organisms/wildflower_b.png",
  org_moss: "organisms/moss.png",
  org_fungi: "organisms/fungi.png",
  org_reeds: "organisms/reeds.png",
  org_sapling: "organisms/sapling.png",
  org_lichen: "organisms/lichen.png",
  org_sedge: "organisms/sedge.png",
  org_shrub: "organisms/shrub.png",
  org_fern: "organisms/fern.png",
  org_biocrust: "organisms/biocrust.png",
  org_sagebrush: "organisms/sagebrush.png",
  org_succulent: "organisms/succulent.png",
  org_mesquite: "organisms/mesquite.png",
  animal_bees: "animals/bees.png",
  animal_moths: "animals/moths.png",
  animal_woodlice: "animals/woodlice.png",
  animal_beetles: "animals/beetles.png",
  animal_snails: "animals/snails.png",
  animal_sparrows: "animals/sparrows.png",
  animal_squirrels: "animals/squirrels.png",
  animal_rabbits: "animals/rabbits.png",
  animal_geese: "animals/geese.png",
  animal_swallows: "animals/swallows.png",
  animal_bats: "animals/bats.png",
  animal_frogs: "animals/frogs.png",
  animal_fox: "animals/fox.png",
  animal_owl: "animals/owl.png",
  animal_heron: "animals/heron.png",
  animal_hawkMoths: "animals/hawk_moths.png",
  animal_darklings: "animals/darklings.png",
  animal_quail: "animals/quail.png",
  animal_jackrabbits: "animals/jackrabbits.png",
  animal_lizards: "animals/lizards.png",
  animal_coyote: "animals/coyote.png",
  arrival_seedDrift: "arrivals/seed_drift.png",
  arrival_rainstorm: "arrivals/rain_cloud.png",
  arrival_pollinatorSwarm: "arrivals/pollinator_swarm.png",
  arrival_migration: "arrivals/migration.png",
  arrival_nesting: "arrivals/nesting.png",
} as const;

export type ImageKey = keyof typeof IMAGE_PATHS;

export class Assets {
  private readonly images = new Map<ImageKey, HTMLImageElement>();

  get(key: ImageKey): HTMLImageElement | undefined {
    return this.images.get(key);
  }

  set(key: ImageKey, image: HTMLImageElement): void {
    this.images.set(key, image);
  }

  get count(): number {
    return this.images.size;
  }
}

function loadImage(path: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = assetUrl(path);
  });
}

/** Loads every scene image. A missing file is skipped, never fatal. */
export async function loadAssets(): Promise<Assets> {
  const assets = new Assets();
  const entries = Object.entries(IMAGE_PATHS) as [ImageKey, string][];
  await Promise.all(
    entries.map(async ([key, path]) => {
      const image = await loadImage(path);
      if (image) assets.set(key, image);
    }),
  );
  return assets;
}
