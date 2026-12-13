import {
	concatNonEmpty,
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import type { TransitionDesc, TransitionKind } from "#compiler/ir/desc.ts"
import type { LawField, RelationInfo } from "#compiler/ir/law.ts"
import { unitRelations } from "#compiler/write/delete/unit.ts"
import type { FamilyAt, FamilyNode, RowChanges } from "#compiler/write/frontend/schedule.ts"
import type {
	ChosenAction,
	ChosenStratum,
	ChosenTargets,
	OwnerPayload,
	PutChoice
} from "#compiler/write/put/choose.ts"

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
 *   existingKeysProofOver), which adds no key; or any write of an update's facts, every key of which its held check
 *   proves its relation holds before its stratum, which writes the relation by no other member and inserts none of its
 *   rows (write/frontend/compile.ts HeldCheck);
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

/**
 * The fields a write's change of a row at its key may change (`Stepped`), each field a generated one reads among them:
 * `fields`, those named, every other field keeping its value; or `every`, any of them, a row its statement deletes and
 * inserts again at its key, or a family statement redraws.
 */
export type Stepped =
	| { readonly kind: "fields"; readonly fields: NonEmptyReadonlyArray<string> }
	| { readonly kind: "every" }

/**
 * What one write does to each transition of one relation it writes rows of: enters or exits a key or not, and changes a
 * row at its key, at the fields it may change (`Stepped`), or not, each with why not (`Unreached`). The three partition
 * the call's net change of the relation, so what a write can change of it is what it reaches of them
 * (write/schedule/due.ts).
 */
export interface Effect {
	readonly entered: "reaches" | Unreached
	readonly step: Stepped | Unreached
	readonly exited: "reaches" | Unreached
}

/** Any field of a row: a step whose fields no statement bounds. */
const everyField: Stepped = { kind: "every" }

/** Whether an effect reaches transition `t`: an entry or an exit, or a step at any field. */
const reaches = (effect: Effect, t: TransitionKind): boolean => {
	const touch = effect[t]
	return typeof touch !== "string" || touch === "reaches"
}

/** Why an effect does not reach transition `t`, none where it does. */
const unreached = (effect: Effect, t: TransitionKind): ReadonlyArray<Unreached> => {
	const touch = effect[t]
	return typeof touch !== "string" || touch === "reaches" ? [] : [touch]
}

/**
 * The fields of `relation` a statement setting `set` over a stored row changes: those, and every generated field whose
 * generation reads one of them (ir/law.ts GenerationWriting `reads`), which PostgreSQL computes again. A generation reads
 * no generated field, so one pass finds them.
 */
const setting = (relation: RelationInfo, set: NonEmptyReadonlyArray<LawField>): Stepped => {
	const names = new Set(set.map((f) => f.name))
	return {
		kind: "fields",
		fields: [
			...mapNonEmpty(set, (f) => f.name),
			...relation.heading.flatMap((f) =>
				f.writing.kind === "generated" &&
				!names.has(f.name) &&
				f.writing.reads.some((r) => names.has(r.name))
					? [f.name]
					: []
			)
		]
	}
}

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

/**
 * A put's effect on its relation `relation`, by the statement chosen for it (write/put/choose.ts PutChoice): its steps at
 * the fields it sets over a stored row, a displacing deletion's at those it compares the occupant at, and an owner's
 * whose payload its family additions write (`recount`) at any.
 */
const putEffect = (choice: PutChoice, relation: RelationInfo): Effect => {
	switch (choice.target) {
		case "onConflictDoUpdate":
			return {
				entered: "reaches",
				step: setting(relation, choice.inPlace.payload),
				exited: "keysKept"
			}
		case "updateFrom":
			return {
				entered: "storedKeys",
				step: setting(relation, choice.inPlace.payload),
				exited: "keysKept"
			}
		case "insertHalf":
			return { entered: "reaches", step: "setsNothing", exited: "keysKept" }
		case "deleteThenInsert":
			return {
				entered: "reaches",
				step: setting(relation, choice.differing),
				exited: choice.reason === "rangeKey" ? "reaches" : "keysKept"
			}
		case "uniqueSplit":
			return {
				entered: "reaches",
				step: setting(relation, concatNonEmpty(choice.inPlace.payload, choice.moved)),
				exited: choice.reason === "rangeKey" ? "reaches" : "keysKept"
			}
		case "ownerPut":
			return { entered: "reaches", step: ownerStep(relation, choice.payload), exited: "keysKept" }
	}
}

/** An owner put's step (write/put/choose.ts OwnerPayload): none where it sets nothing, the fields its payload sets, and
 * any where its family additions write the payload with its counts. */
const ownerStep = (relation: RelationInfo, payload: OwnerPayload): Effect["step"] => {
	switch (payload.kind) {
		case "none":
			return "setsNothing"
		case "inPlace":
			return setting(relation, payload.inPlace.payload)
		case "replaced":
			return setting(relation, concatNonEmpty(payload.inPlace.payload, payload.moved))
		case "recount":
			return everyField
	}
}

/** What an entry `touch` is where a held check proves the write adds no key (`held`): `storedKeys`, an update's, whose
 * every key its relation holds before its stratum, which writes the relation by no other member
 * (write/frontend/compile.ts HeldCheck). */
const enteredBy = (touch: Effect["entered"], held: boolean): Effect["entered"] =>
	held && touch === "reaches" ? "storedKeys" : touch

/** An action's effect on `relation`, undefined where it writes no row of it: an action writes its own relation's rows
 * alone, every other row its family statements'. A put a held check covers (`held`) enters no key, whatever its
 * statements. */
const actionEffect = (
	action: ChosenAction,
	relation: string,
	held: boolean
): Effect | undefined => {
	if (action.relation !== relation) {
		return undefined
	}
	switch (action.op) {
		case "insert":
			return { entered: "reaches", step: "insertsOnly", exited: "insertsOnly" }
		case "delete":
			return { entered: "deletesOnly", step: "deletesOnly", exited: "reaches" }
		case "put": {
			const effect = putEffect(action.choice, action.info.relation)
			return { ...effect, entered: enteredBy(effect.entered, held) }
		}
	}
}

/** The effect of a statement that rewrites rows of a relation in place, at `step`. */
const inPlace = (step: Stepped): Effect => ({ entered: "inPlace", step, exited: "inPlace" })

/** The effect of a family statement's changes of rows `changes` on `relation`'s rows, at the columns it changes of
 * them, generated ones among them (write/frontend/schedule.ts RowChanges): none where it changes none. */
const rewrites = (changes: ReadonlyArray<RowChanges>, relation: string): ReadonlyArray<Effect> => {
	const columns = [...new Set(changes.flatMap((c) => (c.relation === relation ? c.changes : [])))]
	return isNonEmpty(columns) ? [inPlace({ kind: "fields", fields: columns })] : []
}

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
	puts: boolean,
	held: boolean
): ReadonlyArray<Effect> => {
	switch (node.kind) {
		case "unit":
			return unitRelations(node.units, node.below).some((r) => r.name === relation)
				? [{ entered: "deletesOnly", step: "deletesOnly", exited: "reaches" }]
				: []
		case "additions": {
			const appended: ReadonlyArray<Effect> =
				node.appends === "rows" && node.members.includes(relation)
					? [
							{
								entered: enteredBy("reaches", held),
								step: puts ? everyField : "insertsOnly",
								exited: "insertsOnly"
							}
						]
					: []
			const riders = node.appends === "rows" ? node.riders : []
			return [...appended, ...rewrites([...node.owners, ...riders], relation)]
		}
		case "removals": {
			const own: ReadonlyArray<Effect> =
				node.member === relation
					? [
							{
								entered: enteredBy(node.edits.includes("put") ? "reaches" : "inPlace", held),
								step: everyField,
								exited: node.edits.includes("delete") ? "reaches" : "keysKept"
							}
						]
					: []
			return [
				...own,
				...rewrites([...node.owners, ...node.riders], relation),
				...(node.refilledFrom.includes(relation) ? [inPlace(everyField)] : [])
			]
		}
	}
}

/** Every write of a flight, in plan order: each stratum's actions, each family statement before the action its `at`
 * counts up to, the rest after the last; each one object, which every reader of the flight's writes names it by. */
export const flightWrites = (chosen: ChosenTargets): ReadonlyArray<FlightWrite> =>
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
	const stratum = chosen.strata[write.stratum]
	/** Whether a held check of the write's stratum covers its puts of `relation`, an update's. */
	const held = stratum?.held.some((h) => h.relation.name === relation) === true
	if (write.kind === "action") {
		const effect = actionEffect(write.action, relation, held)
		return effect === undefined ? [] : [effect]
	}
	return familyEffects(
		write.family.node,
		relation,
		stratum !== undefined && movesStored(stratum, relation),
		held
	)
}

/** A write of a flight's rows of one relation, with each effect it has on them, one per way it writes them. */
export interface RelationWrite {
	readonly write: FlightWrite
	readonly effects: NonEmptyReadonlyArray<Effect>
}

/** Every write of `writes`, the flight of `chosen`'s (`flightWrites`), that writes rows of `relation`, in plan order,
 * with its effects on them. */
export const relationWrites = (
	chosen: ChosenTargets,
	writes: ReadonlyArray<FlightWrite>,
	relation: string
): ReadonlyArray<RelationWrite> =>
	writes.flatMap((write) => {
		const effects = effectsOf(chosen, write, relation)
		return isNonEmpty(effects) ? [{ write, effects }] : []
	})

/**
 * Whether the flight of a write whose put targets are `chosen` (write/put/choose.ts ChosenTargets, the restated ones
 * where the optimized artifact lowers it, write/schedule/plan.ts RestatedTargets) can make a row of `law`'s transition:
 * proved vacuous from the key effects of the statements each write lowers to, where none of its writes of the
 * relation's rows can (`Unreached`), else reachable by each write that may. A transition reads the netted change of
 * the whole call, so a write that may make a row of it makes the law due, whatever another write leaves.
 */
export const transitionReach = (chosen: ChosenTargets, law: TransitionDesc): Reach =>
	reachOver(relationWrites(chosen, flightWrites(chosen), law.relation), law.kind)

/** Whether `written`, a flight's writes of a relation's rows (`relationWrites`), can make a row of its transition
 * `kind` (`transitionReach`). */
export const reachOver = (written: ReadonlyArray<RelationWrite>, kind: TransitionKind): Reach => {
	const reaching = (t: TransitionKind) =>
		written.filter(({ effects }) => effects.some((e) => reaches(e, t)))
	const entering = reaching("entered")
	const exiting = reaching("exited")
	/** A step's pair is a row the call removes and one it adds at the same key: a write that changes a row, or a write
	 * that removes one and another that adds one, whose keys may meet. */
	const paired = isNonEmpty(entering) && isNonEmpty(exiting) ? [...entering, ...exiting] : []
	const by =
		kind === "step"
			? written.filter((w) => w.effects.some((e) => reaches(e, "step")) || paired.includes(w))
			: kind === "entered"
				? entering
				: exiting
	if (isNonEmpty(by)) {
		return { kind: "reachable", by: mapNonEmpty(by, (w) => w.write) }
	}
	return {
		kind: "vacuous",
		writes: written.flatMap(({ write, effects }): ReadonlyArray<Untouched> => {
			const why = effects.flatMap((e) => unreached(e, kind))
			return isNonEmpty(why) ? [{ write, why }] : []
		})
	}
}
