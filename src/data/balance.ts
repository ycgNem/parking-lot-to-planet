// Every tunable number in the game. Nothing else may hard-code a balance value.
// Tune with `npm run balance`, which plays scripted runs against these numbers.

export const BALANCE = {
  /** Simulation tick length in seconds. */
  tickSeconds: 0.1,

  // Purchases
  costGrowth: 1.15,
  soilBaseCost: 20,
  soilCostGrowth: 6,
  soilMultPerLevel: 2,

  // Habitats
  compostFactor: 8,
  woodlandPeak: 8,
  youngFactor: 0.25,

  // Water
  baseRain: 1,
  baseWaterCap: 100,
  wetlandCap: 400,
  dormantFloor: 0.1,
  mossFactor: 0.04,

  // Contamination (Brownfield)
  /** Each patch holds this many times the contamination of the one before it. */
  toxinGrowth: 4,

  // Decomposition
  nutrientPerLitter: 0.3,
  wormYield: 0.05,

  // Rubble and sweeping
  /** Sweep units needed to open each patch, in order. Later patches repeat the last value. */
  rubble: [8, 60, 300, 1500, 5000, 8000],
  /** Each unit of rubble swept away turns up weeds: at least 1 Biomass, or this many seconds of production. */
  sweepWeedSeconds: 0.05,
  /** Scene pixels of dragging that make one sweep unit. */
  sweepPixelsPerUnit: 40,
  /** A broom only moves so fast: the most sweep units a second of dragging can count for. */
  sweepMaxPerSecond: 10,

  // Arrivals
  arrivalInterval: 150,
  arrivalFirst: 75,
  /** Each wait is the interval times a random factor from `arrivalJitterMin` to `arrivalJitterMin + arrivalJitterSpread`. */
  arrivalJitterMin: 0.7,
  arrivalJitterSpread: 0.6,
  /** With nobody there to see one, check again after this share of the interval. */
  arrivalRetryShare: 0.25,
  /** Each Wildflower shortens the wait by this much, up to `arrivalFlowerCap` (1 = twice as often). */
  arrivalFlowerBonus: 0.02,
  arrivalFlowerCap: 1,
  seedDriftSeconds: 240,
  seedDriftMinimum: 25,
  rainSeconds: 60,
  /** A Rainstorm refills an empty pool in this many seconds. */
  rainFillSeconds: 20,
  soakMult: 7,
  soakSeconds: 77,
  swarmMult: 7,
  swarmSeconds: 30,

  // Tending
  tendMult: 2,

  // Prestige
  /** Seeds for a Handover: (Biomass grown / seedDivisor) ^ seedExponent. */
  seedDivisor: 1e6,
  seedExponent: 0.25,
  seedBonus: 0.1,
  ledgerMult: 1.5,
  draftOffers: 5,
  draftPicks: 2,

  // Watershed
  /** A site's Standing is 1 for its first Seed, and 1 more each time its best Handover grows by this factor. */
  standingBase: 2,
  /** Every Link ever earned adds this much to the multiplier on Seeds. */
  linkSeedBonus: 0.25,
  /** A new Watershed begins with this many Seeds for every Link ever earned. */
  connectSeedsPerLink: 2,
  /** Finished runs kept in the run history. */
  historyLength: 20,
  /** The Soil Crew buys at most this many soil levels in one step. */
  autoSoilPerStep: 5,

  // Automation
  /** Self-seeding and the Gardener spend at most this share of the Biomass in hand on each plant. */
  autoPlantShare: 0.05,

  // Food Web
  /** Capacity of a species is this times log10(1 + its food). */
  animalCapPerLog: 4,
  /** Share of the gap to capacity closed each second. */
  animalGrowth: 1 / 90,
  /** How many animals a species arrives with. */
  animalArrive: 2,
  /** Animals of a role needed for the role to count as filled. */
  roleThreshold: 10,
  /** A species that nested in is guaranteed at least this capacity. */
  nestCapacity: 6,

  // Achievements
  /** Handovers a cultivar must be grown through before it is kept in the Seed Vault. */
  vaultRuns: 3,
  /** Vault cultivars a site may be started with, before rewards add more. */
  vaultSlots: 1,
  /** Cultivars picked from a Hard Ground attempt's fixed offer. */
  challengePicks: 2,
  /** Every `achievementStep` achievements multiply all Biomass by `achievementMult`. */
  achievementStep: 10,
  achievementMult: 2,

  // Offline
  offlineCapHours: 8,
  offlineMinSeconds: 5,
  offlineMaxSteps: 2000,
} as const;
