import { BALANCE } from "../data/balance";
import { ANIMALS, CHAINS } from "../data/content";
import {
  ANIMAL_IDS,
  CHAIN_IDS,
  type AnimalId,
  type ChainId,
  type PointSource,
  type RoleId,
} from "../data/types";
import type { RunState } from "./state";

// The Food Web. Animals are not bought: each species arrives once the site suits it, never leaves,
// and grows toward what the site can feed. Enough animals in a role fill it; three filled roles in
// a row make a chain. Everything here is read from the run, so modifiers can depend on it.

/** Animals of every species in a role. */
export function rolePopulation(run: RunState, role: RoleId): number {
  let total = 0;
  for (const id of ANIMAL_IDS) {
    if (ANIMALS[id].role === role) total += run.animals[id];
  }
  return total;
}

export function roleLit(run: RunState, role: RoleId): boolean {
  return rolePopulation(run, role) >= BALANCE.roleThreshold;
}

export function chainLit(run: RunState, chain: ChainId): boolean {
  return CHAINS[chain].roles.every((role) => roleLit(run, role));
}

export function litChains(run: RunState): ChainId[] {
  return CHAIN_IDS.filter((id) => chainLit(run, id));
}

/** Species that have arrived. */
export function speciesPresent(run: RunState): AnimalId[] {
  return ANIMAL_IDS.filter((id) => run.animals[id] > 0);
}

/** Adds up a list of sources: so many points per plant, or per animal of a role. */
export function pointsFrom(run: RunState, sources: readonly PointSource[]): number {
  let total = 0;
  for (const source of sources) {
    const count = "organism" in source ? run.organisms[source.organism] : rolePopulation(run, source.role);
    total += count * source.per;
  }
  return total;
}

export function animalFood(run: RunState, id: AnimalId): number {
  return pointsFrom(run, ANIMALS[id].eats);
}

/**
 * How many of a species the site can feed. Food counts by its logarithm, so ten times the plants
 * feed a fixed number more animals. `roleMult` is the `animal.<role>` stat.
 */
export function animalCapacity(run: RunState, id: AnimalId, roleMult: number): number {
  const fed = BALANCE.animalCapPerLog * Math.log10(1 + animalFood(run, id));
  const nested = run.settled.includes(id) ? BALANCE.nestCapacity : 0;
  return Math.max(fed, nested) * roleMult;
}
