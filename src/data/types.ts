// Shapes of all game content. Content is data only: no functions live in src/data.

export const HABITAT_IDS = ["meadow", "woodland", "wetland", "compost", "scrub"] as const;
export type HabitatId = (typeof HABITAT_IDS)[number];

export const ORGANISM_IDS = [
  "grass",
  "lichen",
  "moss",
  "wildflower",
  "fungi",
  "reeds",
  "worms",
  "sedges",
  "shrubs",
  "trees",
  "ferns",
  "biocrust",
  "sagebrush",
  "succulents",
  "mesquite",
] as const;
export type OrganismId = (typeof ORGANISM_IDS)[number];

export const FUNCTION_IDS = ["pollination", "decomposition", "retention", "canopy", "selfSustaining"] as const;
export type FunctionId = (typeof FUNCTION_IDS)[number];

export const SITE_IDS = ["parkingLot", "canal", "rooftop", "brownfield", "railYard", "gravelPit", "dryWash", "saltFlat", "burnScar", "mesa"] as const;
export type SiteId = (typeof SITE_IDS)[number];

/** A region is five site types restored together and then joined into one Watershed. */
export const REGION_IDS = ["urban", "dryland"] as const;
export type RegionId = (typeof REGION_IDS)[number];

/** Corridor perks, bought with Links. Each sits on a link between two site types of a region. */
export const PERK_IDS = [
  "sitePlans",
  "soilCrew",
  "heirloom",
  "stewards",
  "standingMeadow",
  "wetGround",
  "openCountry",
  "oldRoots",
  "groundwork",
  "cisterns",
  "nurseryStock",
  "tradeWinds",
  "seedExchange",
  "rangeland",
  "livingSoil",
  "standingCrew",
] as const;
export type PerkId = (typeof PERK_IDS)[number];

export const CULTIVAR_IDS = [
  "deepRootGrass",
  "nightBloomers",
  "mastYearOaks",
  "mycorrhizalMat",
  "floodplainReeds",
  "cushionMoss",
  "leafDropMaples",
  "runnerRoots",
  "thicketShrubs",
  "treeFerns",
  "tussockSedges",
  "reindeerLichen",
  "droughtStock",
  "flashMeadow",
  "heavyCanopy",
  "waterHyacinth",
  "galeSeeds",
  "stormChasers",
  "wormCastings",
  "nectarTrail",
  "silverSage",
  "barrelCactus",
  "honeyMesquite",
  "dewCrust",
  "creosoteRing",
  "superbloom",
] as const;
export type CultivarId = (typeof CULTIVAR_IDS)[number];

export const ARRIVAL_IDS = ["seedDrift", "rainstorm", "pollinatorSwarm", "migration", "nesting"] as const;
export type ArrivalId = (typeof ARRIVAL_IDS)[number];

export const SEED_UPGRADE_IDS = [
  "headStart",
  "starterStand",
  "deepRoots",
  "longSleep",
  "nurseLogs",
  "rainBarrels",
  "thirdPick",
  "selfSeeding",
  "openGround",
  "seedTrays",
  "topsoil",
  "perennials",
  "deepSleep",
  "tendedAway",
  "oldGrowth",
  "dewCollectors",
  "widerOffer",
  "secondLook",
  "gardener",
  "wildlife",
  "wildlifeCorridor",
  "catchers",
] as const;
export type SeedUpgradeId = (typeof SEED_UPGRADE_IDS)[number];

/** Hard Ground: a site type replayed from nothing under one hard rule. */
export const CHALLENGE_IDS = [
  "rootbound",
  "hardpan",
  "stormCountry",
  "deepShade",
  "hedgerow",
  "sedgeMarsh",
  "longDry",
  "openRange",
  "heatwave",
  "secondBurn",
] as const;
export type ChallengeId = (typeof CHALLENGE_IDS)[number];
/** Codex sets: collections of things met, each with a permanent bonus when complete. */
export const CODEX_SET_IDS = ["cityPlants", "cityAnimals", "cityCultivars", "arrivals", "dryPlants", "dryAnimals", "dryCultivars"] as const;
export type CodexSetId = (typeof CODEX_SET_IDS)[number];
export const ROLE_IDS = ["pollinator", "detritivore", "seedDisperser", "grazer", "insectivore", "apex"] as const;
export type RoleId = (typeof ROLE_IDS)[number];

export const ANIMAL_IDS = [
  "bees",
  "moths",
  "woodlice",
  "beetles",
  "snails",
  "sparrows",
  "squirrels",
  "rabbits",
  "geese",
  "swallows",
  "bats",
  "frogs",
  "fox",
  "owl",
  "heron",
  "hawkMoths",
  "darklings",
  "quail",
  "jackrabbits",
  "lizards",
  "coyote",
] as const;
export type AnimalId = (typeof ANIMAL_IDS)[number];

export const CHAIN_IDS = ["bloom", "rot", "forest"] as const;
export type ChainId = (typeof CHAIN_IDS)[number];

export const ACHIEVEMENT_IDS = [
  "firstGreen",
  "thousand",
  "million",
  "billion",
  "trillion",
  "quadrillion",
  "lifetime",
  "lawn",
  "inBloom",
  "mycelial",
  "grove",
  "carpet",
  "reedbed",
  "hedgerow",
  "understory",
  "tussocks",
  "pioneer",
  "topsoil",
  "deepEarth",
  "loam",
  "buzzing",
  "rotting",
  "holding",
  "shaded",
  "handedOver",
  "fiveSites",
  "tenSites",
  "steward",
  "surveyor",
  "urbanRenewal",
  "seedHoard",
  "seedVault",
  "tinkerer",
  "collector",
  "fullBank",
  "fastHands",
  "blitz",
  "skyWatcher",
  "stormEye",
  "firstVisitor",
  "menagerie",
  "fullHouse",
  "topOfTheChain",
  "linked",
  "wholeWeb",
  "connected",
  "threeWatersheds",
  "linkHoard",
  "networked",
  "fullNetwork",
  "dryCountry",
  "saltOfTheEarth",
  "highGround",
  "sageSea",
  "cactusGarden",
  "hardGround",
  "noSoftGround",
  "seedSaver",
  "seedLibrary",
  "naturalist",
] as const;
export type AchievementId = (typeof ACHIEVEMENT_IDS)[number];

/** A multiplier target. Every numeric effect in the game goes through one of these. */
export type Stat =
  | "biomass"
  | `biomass.${HabitatId}`
  | `biomass.${OrganismId}`
  | `litter.${OrganismId}`
  | "thirst"
  | `thirst.${OrganismId}`
  | "nutrients"
  | "decomp"
  | "wormYield"
  | "mossEffect"
  | "rain"
  | "capture"
  | `capture.${OrganismId}`
  | "waterCap"
  | `maturity.${HabitatId}`
  | "soilCost"
  | "sweepPower"
  | "autoClear"
  | "arrivalRate"
  | `arrival.${ArrivalId}`
  | "cleanup"
  | `animal.${RoleId}`
  | "animalGrowth"
  | "seeds";

/** An additive rule parameter, for effects that are not multipliers. */
export type Param =
  | "pollinationFlowers"
  | "startOpenPatches"
  | `start.${OrganismId}`
  | "startSoil"
  | "keepSoil"
  | "draftPicks"
  | "draftOffers"
  | "draftRerolls"
  | "offlineCapHours"
  | "baseWaterCap"
  | "dormantFloor"
  | "autoPlant"
  | "autoBuy"
  | "autoClaim"
  | "tendAway"
  | "selfGrow"
  | "wildlife"
  | "sitePlans"
  | "autoSoil"
  | "autoHandover"
  | "keepCultivar"
  | "vaultSlots"
  | `startFunction.${FunctionId}`;

export type Effect = { stat: Stat; mult: number } | { param: Param; add: number };

export interface OrganismDef {
  id: OrganismId;
  name: string;
  /** Habitat whose patches multiply this organism, and which must exist to buy it. */
  habitat: HabitatId | null;
  baseCost: number;
  /** Biomass per second per unit, before multipliers. */
  biomass: number;
  /** Share of its own biomass output shed as litter. */
  litter: number;
  /** Water per second per unit. */
  thirst: number;
  /** Litter processed per second per unit. */
  decomp: number;
  /**
   * Water captured per second per unit, in proportion to the habitat it grows in. A plant with no
   * habitat catches in proportion to all the open ground, as rain does.
   */
  capture: number;
  /** Rubble cleared per second per unit, by roots. */
  roots: number;
  /** Contamination cleaned per second per unit, on sites that have any. Compost beds multiply it. */
  cleanup: number;
  /** Shown in the shop once this much Biomass has been grown this run. */
  revealAt: number;
  /** Handovers needed before it can be grown at all. */
  unlockHandovers: number;
  /** If set, `unlockHandovers` counts Handovers in this region and not all of them. */
  unlockRegion?: RegionId;
  /** The regions it grows in. Everywhere, if absent. */
  regions?: RegionId[];
  /** Water each unit holds, scaled like capture by the habitat it grows in. Adds to the water cap. */
  storage?: number;
  blurb: string;
}

export interface HabitatDef {
  id: HabitatId;
  name: string;
  color: string;
  /** Seconds to reach full maturity. */
  matureSeconds: number;
  /** "woodland" is the slow 8*m^2 curve; "standard" is 0.25 + 0.75m. */
  curve: "standard" | "woodland";
  /** Cannot be reassigned for the rest of the run. */
  oneWay: boolean;
  /**
   * The habitat matures only as fast as it is planted: it needs `count` of this organism per patch
   * of the habitat to grow at full speed, and grows proportionally slower with fewer.
   */
  growsWith?: { organism: OrganismId; count: number };
  blurb: string;
}

/** Something that counts toward a points requirement or feeds an animal. */
export type PointSource = { organism: OrganismId; per: number } | { role: RoleId; per: number };

export type Requirement =
  | { kind: "organism"; id: OrganismId; count: number; extraParam?: Param }
  /** A role several things can fill: each source adds `per` points per unit (or per animal of a role). */
  | { kind: "points"; label: string; target: number; extraParam?: Param; from: PointSource[] }
  | { kind: "patch"; habitat: HabitatId; minSoil?: number; mature?: boolean }
  /** Met when any one option is met. */
  | { kind: "anyOf"; options: Requirement[] }
  /** Met when every part is met: one whole route inside an `anyOf`. */
  | { kind: "allOf"; parts: Requirement[] }
  /** The Food Web role is filled. */
  | { kind: "role"; role: RoleId }
  /** Met only on a site that cannot grow this habitat: opens a route that exists to replace it. */
  | { kind: "siteBans"; habitat: HabitatId }
  | { kind: "functions"; ids: FunctionId[] };

export interface FunctionDef {
  id: FunctionId;
  name: string;
  blurb: string;
  requirements: Requirement[];
  effects: Effect[];
}

export interface SiteDef {
  id: SiteId;
  name: string;
  region: RegionId;
  blurb: string;
  rule: string;
  patchCount: number;
  /** Handovers in its region needed before this site can be chosen. */
  unlockHandovers: number;
  bannedHabitats: HabitatId[];
  /** Which set of ground sprites covers closed patches. */
  ground: "pavement" | "roof" | "slab" | "track" | "gravel" | "sand" | "salt" | "ash" | "rock";
  /** Contamination on the first patch, in cleanup units; 0 for a clean site. Later patches hold more. */
  toxin: number;
  /** Sweep units to open each patch, if this site's ground differs from the usual. */
  rubble?: readonly number[];
  /** Habitats that, on this site, mature only as fast as they are planted. Adds to the habitat's own rule. */
  growsWith?: Partial<Record<HabitatId, { organism: OrganismId; count: number }>>;
  /** Rule changes while playing this site. */
  effects: Effect[];
  /** Permanent bonus once this site type is in the Ledger. */
  ledgerEffects: Effect[];
  ledgerBonus: string;
  backdrop: string;
}

export interface RegionDef {
  id: RegionId;
  name: string;
  blurb: string;
  /** Its five site types, in the order they open. */
  sites: SiteId[];
  /** Where every Watershed in this region starts, and the node its corridors grow from. */
  root: SiteId;
  /** Watersheds that must have been connected before this region can be played. */
  unlockWatersheds: number;
  /** What sets the region apart, in the player's words. Empty for the first region. */
  rule: string;
  /** What to do when plants run short of water here, if the usual advice does not apply. */
  waterAdvice?: string;
  /** Rule changes on every site of the region. */
  effects: Effect[];
}

export interface PerkDef {
  id: PerkId;
  name: string;
  blurb: string;
  /** Links. */
  cost: number;
  region: RegionId;
  /** The two site types its corridor joins. It can be built once either end is reached. */
  between: [SiteId, SiteId];
  /** Seed Bank upgrades that are no longer lost when a Watershed is connected. */
  keeps?: SeedUpgradeId[];
  effects: Effect[];
}

export interface CultivarDef {
  id: CultivarId;
  name: string;
  upside: string;
  downside: string;
  /** The plant it is about. It is only offered once that plant is unlocked. */
  icon: OrganismId;
  /** Only offered while this parameter is above zero. */
  needsParam?: Param;
  effects: Effect[];
}

export interface ArrivalDef {
  id: ArrivalId;
  name: string;
  blurb: string;
  /** Seconds it stays in the scene. */
  lifetime: number;
  weight: number;
}

export interface SeedUpgradeDef {
  id: SeedUpgradeId;
  name: string;
  blurb: string;
  cost: number;
  /** Must be owned first. */
  requires?: SeedUpgradeId;
  /** The row of the Seed Bank it sits in. */
  branch: SeedBranch;
  effects: Effect[];
}

export const SEED_BRANCHES = ["arrival", "ground", "water", "woodland", "rest", "draft", "automation", "wildlife"] as const;
export type SeedBranch = (typeof SEED_BRANCHES)[number];

export interface RoleDef {
  id: RoleId;
  name: string;
  /** What a filled role does, in the player's words. */
  blurb: string;
  effects: Effect[];
}

export interface AnimalDef {
  id: AnimalId;
  name: string;
  role: RoleId;
  /** The habitat it lives in; it is drawn there. */
  home: HabitatId;
  /** All must hold for it to arrive. It never leaves. */
  arrives: Requirement[];
  /** Its population grows toward a capacity set by the log of this much food. */
  eats: PointSource[];
  blurb: string;
}

export interface ChainDef {
  id: ChainId;
  name: string;
  /** Three roles joined by "is eaten by" links, in order. */
  roles: [RoleId, RoleId, RoleId];
  blurb: string;
  effects: Effect[];
}

export type AchievementTest =
  | { kind: "runBiomass"; amount: number }
  | { kind: "lifetimeBiomass"; amount: number }
  | { kind: "organism"; id: OrganismId; count: number }
  | { kind: "soil"; level: number }
  | { kind: "function"; id: FunctionId }
  | { kind: "handovers"; count: number }
  | { kind: "siteTypes"; count: number }
  | { kind: "seeds"; count: number }
  | { kind: "upgrades"; count: number }
  | { kind: "arrivals"; count: number }
  | { kind: "animals"; count: number }
  | { kind: "role"; role: RoleId }
  | { kind: "chains"; count: number }
  | { kind: "watersheds"; count: number }
  /** This kind of site has been handed over at least once, in any Watershed. */
  | { kind: "restored"; site: SiteId }
  /** Links earned in total. */
  | { kind: "links"; count: number }
  /** Corridor perks owned. */
  | { kind: "perks"; count: number }
  /** Hard Ground attempts won. */
  | { kind: "challenges"; count: number }
  /** Cultivars kept in the Seed Vault. */
  | { kind: "vaulted"; count: number }
  /** Codex sets completed. */
  | { kind: "codexSets"; count: number }
  /** A site handed over in this many seconds or fewer. */
  | { kind: "speed"; seconds: number };

export interface AchievementDef {
  id: AchievementId;
  name: string;
  blurb: string;
  test: AchievementTest;
}

/** A Hard Ground attempt: one site type, played from nothing with a fixed kit, under one hard rule. */
export interface ChallengeDef {
  id: ChallengeId;
  name: string;
  site: SiteId;
  blurb: string;
  /** The rule, in the player's words. */
  rule: string;
  /** The rule itself, and whatever the attempt starts with. */
  effects: Effect[];
  /** Habitats that cannot be made during the attempt, on top of the site's own. */
  bans?: HabitatId[];
  /** Plants that cannot be bought during the attempt. */
  noPlants?: OrganismId[];
  /** Seed Bank upgrades the attempt is played with. Nothing else the player owns counts. */
  kit: SeedUpgradeId[];
  /** The cultivars on offer, the same every attempt. */
  offers: CultivarId[];
  /** Seconds in which the site must become self-sustaining. 0 for no limit. */
  par: number;
  /** One way through, shown on request. */
  hint: string;
  rewardText: string;
  /** Permanent, on every site, from the first win. */
  reward: Effect[];
}

export interface CodexSetDef {
  id: CodexSetId;
  name: string;
  organisms?: OrganismId[];
  animals?: AnimalId[];
  arrivals?: ArrivalId[];
  cultivars?: CultivarId[];
  bonus: string;
  effects: Effect[];
}
