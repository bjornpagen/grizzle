import { nominal } from "#compiler/core/brand.ts"

declare const stratumAtBrand: unique symbol

/**
 * A stratum of a write by its position among the ChangeSet's occupied strata: the stratum its statements run in, by
 * which the IR's strata, the slot groups, edits, nested writes and refills, the schedule's steps and the statements a
 * refusal is judged at are numbered. A ChangeSet drops its empty strata, so a stratum's index among the ChangeSet's own
 * strata, which only a member slot's spelled name carries, is no StratumAt.
 */
export type StratumAt = number & { readonly [stratumAtBrand]: true }

const at = nominal<number, StratumAt>()

/** Each of a write's occupied strata, in order, with its position: the one place a StratumAt is made. */
export const strataAt = <T>(strata: ReadonlyArray<T>): ReadonlyArray<readonly [StratumAt, T]> =>
	strata.map((stratum, i) => [at(i), stratum] as const)

declare const actionAtBrand: unique symbol

/**
 * A write action by its position among its stratum's actions (ir.strata[stratum].actions): the action a write
 * statement or a single statement's part realizes, by which a refused statement's actions are read. A part's tag, its
 * place among its statement's parts, is no ActionAt.
 */
export type ActionAt = number & { readonly [actionAtBrand]: true }

const actionAt = nominal<number, ActionAt>()

/** Each of a stratum's actions, in order, with its position: the one place an ActionAt is made. */
export const actionsAt = <T>(actions: ReadonlyArray<T>): ReadonlyArray<readonly [ActionAt, T]> =>
	actions.map((action, i) => [actionAt(i), action] as const)
