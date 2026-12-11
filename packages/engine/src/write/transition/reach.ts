import {
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import { unitRelations } from "#compiler/write/delete/unit.ts"
import type { FamilyAt, FamilyNode, RowChanges } from "#compiler/write/frontend/schedule.ts"
import type {
	ChosenAction,
	ChosenStratum,
	ChosenTargets,
	PutChoice
} from "#compiler/write/put/choose.ts"

/**
 * A transition of an open relation a law reads, over a call's state before (R0) and after (R1), its rows the primary key
 * partition of the netted delta: entered(R), the rows at keys R0 holds none at and R1 holds one; step(R), the pairs of
 * rows at one key R0 and R1 both hold that differ at some field; exited(R), the rows at keys R0 holds one at and R1
 * none. The schema states them of an open relation keyed by scalars alone (schema/own.ts closedTransition,
 * rangeTransition), so a put at a key writes the one row of that key.
 */
export type Transition = "entered" | "step" | "exited"

/** A law over one transition of a relation: the transition and the relation whose rows it reads. */
export interface TransitionLaw {
	readonly transition: Transition
	readonly relation: string
}

/**
 * A write of a flight, as its plan runs it: one of a stratum's actions, a put with its choice, or one of its family
 * statements (write/frontend/schedule.ts FamilyAt), which writes the rows of relations no action of its names: an
 * owner's counts and ends, a member's rows it re-places or redraws, a rider's drawn columns, and a unit's every row.
 */
export type FlightWrite =
	| { readonly kind: "action"; readonly stratum: number; readonly action: ChosenAction }
	| { readonly kind: "family"; readonly stratum: number; readonly family: FamilyAt }

/**
 * Why a write of R's rows makes no row of a transition of R, by the statements it lowers to:
 * - `insertsOnly`: an insertion, which changes no stored row (an insertion at a key a row holds meets an equal row or
 *   is refused; a race relation's keeps the row held, ir/law.ts Inserts) and removes none;
 * - `deletesOnly`: a deletion, which adds no key and changes no row it leaves;
 * - `storedKeys`: an UPDATE ... FROM of a put whose every row carries a stored fact's key (write/put/proof.ts
 *   existingKeysProofOver), which adds no key;
 * - `setsNothing`: a put that sets no field over a stored row (insertHalf, an owner's put with no payload), which
 *   changes no row;
 * - `keysKept`: a put, whose statements remove no key they do not write again: an ON CONFLICT DO UPDATE or UPDATE at its
 *   scalar key, a displacing deletion followed by the insert at the same key of every fact it displaces (a scalar key's
 *   candidateKey split, an owner's re-placement), or a family statement re-placing a put's member row at its key;
 * - `inPlace`: a family statement that rewrites rows in place, an owner's counts and ends, a rider's drawn columns, a
 *   refill's redraw, adding and removing no key.
 */
export type Unreached =
	| "insertsOnly"
	| "deletesOnly"
	| "storedKeys"
	| "setsNothing"
	| "keysKept"
	| "inPlace"

/** What one write does to each transition of one relation it writes rows of: reaches it, or why not. */
type Effect = { readonly [T in Transition]: "reaches" | Unreached }

/** A write of R's rows that makes no row of the law's transition, and why, once per way it writes them. */
export interface Untouched {
	readonly write: FlightWrite
	readonly why: NonEmptyReadonlyArray<Unreached>
}

/**
 * Whether a flight can make a row of a law's transition (transitionReach): `vacuous`, every write of the relation's rows
 * making none, each with why (none where the flight writes no row of it), so the law emits nothing for the flight;
 * or `reachable`, by every write that may make one, in plan order.
 */
export type Reach =
	| { readonly kind: "vacuous"; readonly writes: ReadonlyArray<Untouched> }
	| { readonly kind: "reachable"; readonly by: NonEmptyReadonlyArray<FlightWrite> }

/** A put's effect on its relation, by the statement chosen for it (write/put/choose.ts PutChoice). */
const putEffect = (choice: PutChoice): Effect => {
	switch (choice.target) {
		case "onConflictDoUpdate":
			return { entered: "reaches", step: "reaches", exited: "keysKept" }
		case "updateFrom":
			return { entered: "storedKeys", step: "reaches", exited: "keysKept" }
		case "insertHalf":
			return { entered: "reaches", step: "setsNothing", exited: "keysKept" }
		case "deleteThenInsert":
		case "uniqueSplit":
			return {
				entered: "reaches",
				step: "reaches",
				exited: choice.reason === "rangeKey" ? "reaches" : "keysKept"
			}
		case "ownerPut":
			return {
				entered: "reaches",
				step: choice.payload.kind === "none" ? "setsNothing" : "reaches",
				exited: "keysKept"
			}
	}
}

/** An action's effect on `relation`, undefined where it writes no row of it: an action writes its own relation's rows
 * alone, every other row its family statements'. */
const actionEffect = (action: ChosenAction, relation: string): Effect | undefined => {
	if (action.relation !== relation) {
		return undefined
	}
	switch (action.op) {
		case "insert":
			return { entered: "reaches", step: "insertsOnly", exited: "insertsOnly" }
		case "delete":
			return { entered: "deletesOnly", step: "deletesOnly", exited: "reaches" }
		case "put":
			return putEffect(action.choice)
	}
}

/** The effect of a statement that rewrites rows of a relation in place at some column. */
const inPlace: Effect = { entered: "inPlace", step: "reaches", exited: "inPlace" }

/** Whether a family statement's change of rows `changes` rewrites a row of `relation`. */
const rewrites = (changes: ReadonlyArray<RowChanges>, relation: string): boolean =>
	changes.some((c) => c.relation === relation && isNonEmpty(c.changes))

/**
 * Each effect of a family statement on `relation`, one per way it writes its rows:
 * - a unit removal removes every row of its units, each root's and every relation's below it;
 * - an additions statement that appends inserts its members' rows, among them, where its stratum puts the relation
 *   (`puts`), a stored one a put moves and its removals deleted, which may differ from the row it held (a step), and
 *   rewrites its owners' and riders' rows in place;
 * - a removals statement deletes its member's rows its stratum deletes (an exit), deletes and re-places at their keys
 *   those its stratum puts (an entry where a put names a key no row held), redraws the rest in place, and rewrites its
 *   owners', its riders' and the rows of the relations its refills draw from (`refilledFrom`) in place.
 */
const familyEffects = (
	node: FamilyNode,
	relation: string,
	puts: boolean
): ReadonlyArray<Effect> => {
	switch (node.kind) {
		case "unit":
			return unitRelations(node.units, node.below).some((r) => r.name === relation)
				? [{ entered: "deletesOnly", step: "deletesOnly", exited: "reaches" }]
				: []
		case "additions": {
			const appended: ReadonlyArray<Effect> =
				node.appends === "rows" && node.members.includes(relation)
					? [{ entered: "reaches", step: puts ? "reaches" : "insertsOnly", exited: "insertsOnly" }]
					: []
			const riders = node.appends === "rows" ? node.riders : []
			return [...appended, ...(rewrites([...node.owners, ...riders], relation) ? [inPlace] : [])]
		}
		case "removals": {
			const own: ReadonlyArray<Effect> =
				node.member === relation
					? [
							{
								entered: node.edits.includes("put") ? "reaches" : "inPlace",
								step: "reaches",
								exited: node.edits.includes("delete") ? "reaches" : "keysKept"
							}
						]
					: []
			return [
				...own,
				...(rewrites([...node.owners, ...node.riders], relation) ||
				node.refilledFrom.includes(relation)
					? [inPlace]
					: [])
			]
		}
	}
}

/** Every write of a flight, in plan order: each stratum's actions, each family statement before the action its `at`
 * counts up to, the rest after the last. */
const flightWrites = (chosen: ChosenTargets): ReadonlyArray<FlightWrite> =>
	chosen.strata.flatMap((s, stratum) => {
		const familiesAt = (i: number): ReadonlyArray<FlightWrite> =>
			s.family.filter((f) => f.at === i).map((family) => ({ kind: "family", stratum, family }))
		return [
			...s.actions.flatMap((action, i): ReadonlyArray<FlightWrite> => [
				...familiesAt(i),
				{ kind: "action", stratum, action }
			]),
			...s.family
				.filter((f) => f.at >= s.actions.length)
				.map((family): FlightWrite => ({ kind: "family", stratum, family }))
		]
	})

/** Whether a stratum puts stored rows of `relation`: by an action, or by a family's removals, which deletes a put
 * member's stored rows for its additions to place again. */
const movesStored = (stratum: ChosenStratum, relation: string): boolean =>
	stratum.actions.some((a) => a.op === "put" && a.relation === relation) ||
	stratum.family.some(
		(f) => f.node.kind === "removals" && f.node.member === relation && f.node.edits.includes("put")
	)

/** The effects of one write on `relation`, none where it writes no row of it. */
const effectsOf = (
	chosen: ChosenTargets,
	write: FlightWrite,
	relation: string
): ReadonlyArray<Effect> => {
	if (write.kind === "action") {
		const effect = actionEffect(write.action, relation)
		return effect === undefined ? [] : [effect]
	}
	const stratum = chosen.strata[write.stratum]
	return familyEffects(
		write.family.node,
		relation,
		stratum !== undefined && movesStored(stratum, relation)
	)
}

/**
 * Whether the flight of a write whose put targets are `chosen` (write/put/choose.ts ChosenTargets, the restated ones
 * where the optimized artifact lowers it, write/schedule/plan.ts RestatedTargets) can make a row of `law`'s transition:
 * proved vacuous from the key effects of the statements each write lowers to, where none of its writes of the
 * relation's rows can (`Unreached`), else reachable by each write that may. A transition reads the netted change of
 * the whole call, so a write that may make a row of it makes the law due, whatever another write leaves.
 */
export const transitionReach = (chosen: ChosenTargets, law: TransitionLaw): Reach => {
	const written = flightWrites(chosen).flatMap((write) => {
		const effects = effectsOf(chosen, write, law.relation)
		return isNonEmpty(effects) ? [{ write, effects }] : []
	})
	const reaching = (t: Transition) =>
		written.filter(({ effects }) => effects.some((e) => e[t] === "reaches"))
	const entering = reaching("entered")
	const exiting = reaching("exited")
	/** A step's pair is a row the call removes and one it adds at the same key: a write that changes a row, or a write
	 * that removes one and another that adds one, whose keys may meet. */
	const paired = isNonEmpty(entering) && isNonEmpty(exiting) ? [...entering, ...exiting] : []
	const by =
		law.transition === "step"
			? written.filter((w) => w.effects.some((e) => e.step === "reaches") || paired.includes(w))
			: law.transition === "entered"
				? entering
				: exiting
	if (isNonEmpty(by)) {
		return { kind: "reachable", by: mapNonEmpty(by, (w) => w.write) }
	}
	return {
		kind: "vacuous",
		writes: written.flatMap(({ write, effects }): ReadonlyArray<Untouched> => {
			const why = effects.flatMap((e): ReadonlyArray<Unreached> => {
				const touch = e[law.transition]
				return touch === "reaches" ? [] : [touch]
			})
			return isNonEmpty(why) ? [{ write, why }] : []
		})
	}
}
