import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	extendNonEmpty,
	isNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import type { StoredRelationName } from "#compiler/core/ids.ts"
import type { LawField } from "#compiler/ir/law.ts"
import type { RelNode } from "#compiler/ir/rel.ts"
import { type StratumAt, strataAt } from "#compiler/ir/stratum.ts"
import type { Action, PutAction } from "#compiler/ir/write.ts"
import type { PrimaryKeyObject } from "#compiler/laws/model/uniques.ts"
import { type RowLayout, rowLayout } from "#compiler/write/family/statements.ts"
import {
	type ActionInfo,
	type Counterpart,
	type HeldCheck,
	type MemberCheck,
	type OutsideWrite,
	type WriteStratum,
	stratumIn,
	type WriteFrontend
} from "#compiler/write/frontend/compile.ts"
import { type FamilyAt, foldedPut } from "#compiler/write/frontend/schedule.ts"
import { inPlaceOf, movingFields, payloadOf } from "#compiler/write/frontend/targets.ts"
import { existingKeysProofOver } from "#compiler/write/put/proof.ts"
import { restrictionOf, type Whole } from "#compiler/write/stored.ts"

/** Why a put displaces occupants by deletion before its insert half or its split (see `choosePutTargets`): a key
 * holding a range, whose put removes every occupant of its scalars at another range overlapping its own, which no
 * ON CONFLICT arbitrates, or a scalar key whose rows may move a unique value. */
type PairReason = "rangeKey" | "candidateKey"

/** What an update in place may assume of its relation, proved where its choice is made: the payload its UPDATE sets,
 * every field outside the primary key, at least one (the relation is no pure set). */
export interface InPlace {
	readonly payload: NonEmptyReadonlyArray<LawField>
}

/** A primary key compared for equality, which an ON CONFLICT DO UPDATE's arbiter is: never a range key, an exclusion
 * constraint it takes not (see `choosePutTargets`). */
export type KeyArbiter = Extract<PrimaryKeyObject, { readonly kind: "key" }>

/** The statement chosen for one put, with what it was proved over: the ON CONFLICT DO UPDATE of a scalar key, which
 * updates in place every occupant its fact differs from and inserts every fact no row holds, or an UPDATE ... FROM, each
 * in place; the insert half alone, for a put that sets no field over a stored row; the split of a put whose rows may
 * move a unique value (uniqueSplit); or the displacing deletion and the insert half, for a reason, its deletion
 * comparing each occupant at `differing` (write/delete/exact.ts). */
export type PutChoice = {
	readonly stratum: StratumAt
	readonly action: number
	readonly relation: StoredRelationName
} & (
	| {
			readonly target: "deleteThenInsert"
			readonly reason: PairReason
			readonly differing: NonEmptyReadonlyArray<LawField>
	  }
	| { readonly target: "insertHalf"; readonly reason: "nothingSet" }
	| {
			readonly target: "onConflictDoUpdate"
			readonly reason: "scalarKey"
			readonly inPlace: InPlace
			readonly arbiter: KeyArbiter
			/** Its write's restricting, proved to hold no membership (write/stored.ts Whole): an ON CONFLICT DO UPDATE meets
			 * every occupant at its key, so a write held to an entry's or its claims' membership never takes it. */
			readonly whole: Whole
	  }
	| {
			/** An UPDATE ... FROM, then the insert half, of a scalar put held to a membership (write/stored.ts Restriction
			 * `held`): its UPDATE updates only the occupants the membership holds, and its insert half refuses the
			 * arbiter key's law at every other occupant it meets (write/insert/protocol.ts), where an upsert would update
			 * it. */
			readonly target: "updateThenInsert"
			readonly reason: "held"
			readonly inPlace: InPlace
	  }
	| {
			/** An UPDATE ... FROM alone: of a whole put existingKeysProof proves every row of carries a stored fact's key
			 * (`existingKeys`), or of an update's put (`heldKeys`), whose statement refuses each row at a key its relation
			 * holds no row at itself, the update's held check folded into it (write/put/statement.ts buildUpdateFrom). */
			readonly target: "updateFrom"
			readonly reason: "existingKeys" | "heldKeys"
			readonly inPlace: InPlace
	  }
	| {
			readonly target: "uniqueSplit"
			readonly reason: PairReason
			readonly inPlace: InPlace
			/** The fields at which an occupant at a fact's key is displaced: a range key's range, whose occupant at another
			 * range overlapping the fact's is another fact at the key, and the payload fields that decide a unique object's
			 * value outside the key (`movingFields`), each one a fact carries: a row whose value differs at one moves it. */
			readonly moved: NonEmptyReadonlyArray<LawField>
	  }
	| {
			/** A put of a mutable owner: a closed relation's facts are never changed, and a closed owner's put is refused by
			 * the front end, so the relation every ownerPut writes holds UPDATE and DELETE for its writer. */
			readonly target: "ownerPut"
			readonly reason: "owner"
			/** Which of its statements writes the payload its facts carry over a stored row (`OwnerPayload`). */
			readonly payload: OwnerPayload
	  }
)

/**
 * Which statement writes the payload an owner's put sets over a stored row (frontend/targets.ts inPlaceOf):
 * - `none`: none, its facts carrying nothing outside its key, or nothing its role's query entry lets it set;
 * - `inPlace`: its own UPDATE, before its insert protocol's put half, the recount of its families a later statement's;
 * - `replaced`: where a row may move a unique value (`moved`, targets.ts movingFields), the re-placement of every stored
 *   row whose moved fields differ from its fact's first, one statement that deletes those rows and inserts them again
 *   with the fact's payload and every other stored column as it was (write/put/statement.ts buildReplace), so a swap of
 *   unique values between two owners meets no row of the other holding its value, and an owner axis, immediate, finds
 *   each owner's key again at the statement's end; then its own UPDATE of the rest, before its put half;
 * - `recount`: the one family additions that recounts the owner in its stratum, in the same write as its counts and ends
 *   (frontend/schedule.ts FoldedPut), so the row is written once, with its final value, and a check over the payload and
 *   a count never meets it holding the one changed and not the other.
 */
export type OwnerPayload =
	| { readonly kind: "none" }
	| { readonly kind: "inPlace"; readonly inPlace: InPlace }
	| {
			readonly kind: "replaced"
			readonly inPlace: InPlace
			readonly moved: NonEmptyReadonlyArray<LawField>
			/** The owner's row as its table stores it (write/family/statements.ts RowLayout), every column the
			 * re-placement inserts again: its key, every field but a generated one, and the law columns its families draw on
			 * it, each but the payload's as the stored row holds it. */
			readonly layout: RowLayout
	  }
	| { readonly kind: "recount" }

/** Whether a held check of a stratum covers `relation`'s puts, an update's. */
const heldIn = (held: ReadonlyArray<HeldCheck>, relation: string): boolean =>
	held.some((h) => h.relation.name === relation)

/** Whether a relation owns a family, whose count and ends grizzle draws on the owner's row. */
const ownsFamily = (frontend: WriteFrontend, relation: string): boolean =>
	frontend.laws.families.some((f) => f.owner.name === relation)

/** An action of a stratum as its statements are planned: the front end's action with its information, and for a put the
 * statement chosen for it. */
export type ChosenAction =
	| Exclude<Action<ActionInfo>, PutAction<ActionInfo>>
	| (PutAction<ActionInfo> & { readonly choice: PutChoice })

/** A stratum of the WriteIR as its statements are planned: its actions in order, each put with its choice, the
 * additions it refuses outright, and the prechecks of the facts only its family statements write. */
export interface ChosenStratum {
	readonly actions: ReadonlyArray<ChosenAction>
	readonly outside: ReadonlyArray<OutsideWrite>
	/** The held checks of its updates (write/frontend/compile.ts HeldCheck), which prove each put they cover adds no
	 * key. */
	readonly held: ReadonlyArray<HeldCheck>
	readonly checks: ReadonlyArray<MemberCheck>
	/** Where each of the stratum's family statements runs among its actions (frontend/schedule.ts FamilyAt). */
	readonly family: ReadonlyArray<FamilyAt>
}

export interface ChosenTargets {
	/** Every stratum of the WriteIR, in order. */
	readonly strata: ReadonlyArray<ChosenStratum>
	/** Every put's choice, in stratum and action order. */
	readonly choices: ReadonlyArray<PutChoice>
}

/** Choosing each put's statement.
 *
 * The write front end records what each put does (`PutAction`); this module chooses the statement that
 * realizes it, with what only the whole ChangeSet and its DAG can show, and returns every action of every stratum with
 * each put's choice beside it. These rules are where a put's target is decided, once. None of these targets is
 * exposed.
 *
 * A put of a mutable relation that owns a family is ownerPut: an UPDATE ... FROM of the fields its
 * facts carry (`payloadOf`), none for an owner whose facts carry nothing outside its key, then the insert protocol's
 * put half for every fact no row holds, its counts at 0 and its ends at their starts (insert/statement.ts startOf).
 * Its families are left as they are, so it never deletes a stored owner, which would trip every
 * member's owner axis, whatever its key's kind, a WITHOUT OVERLAPS key included, through a role's query entry too: its
 * UPDATE sets only the entry's free head fields (frontend/targets.ts inPlaceOf), and its precheck runs before it, so a
 * fact outside the entry or at the key of a fact outside it is refused before the UPDATE meets the policy. Where its stratum's family additions write that payload with the counts and ends they recount
 * (frontend/schedule.ts FoldedPut), it has no UPDATE (`OwnerPayload` `recount`): its precheck and put half alone, the
 * put half comparing a stored row as the stratum found it. The front end refuses a put of an immutable owner.
 *
 * Every other put (the front end refuses a put of an immutable relation) never deletes the occupant at its fact's key to
 * replace it: a put of an existing key is an UPDATE of the fields that differ, so a row whose indexed columns stay is
 * updated in place, heap-only where its page has room, with no new index entry, no dead tuple of its key and no deferred
 * reference to it checked again, and a put of a new key inserts. By its relation's primary key:
 *
 * - A scalar key: the one ON CONFLICT DO UPDATE (onConflictDoUpdate) whatever its input, an array, a relation parameter,
 *   a described member or a carrier, and whatever it writes, its relation whole or a role's query entry. It updates in
 *   place, at its arbiter, every occupant its fact differs from at a field it sets, inserts every fact no row holds, and
 *   returns the occupant each row displaced (RETURNING old), so its rows are its Z-set change, both sides of the
 *   relation's delta made by one statement. Through a query entry it sets only the entry's free head fields
 *   (frontend/targets.ts inPlaceOf), those the role holds column UPDATE on, its precheck before it: a fact outside the
 *   entry or at the key of an occupant outside it is refused before any write, and an occupant committed outside it after
 *   the precheck meets the arbiter's row-security conflict check, as it would a DO SELECT's (PostgreSQL 19
 *   nodeModifyTable.c ExecOnConflictUpdate, ExecOnConflictSelect). A put that sets no field, of a pure set or through an
 *   entry fixing every field it carries, has no occupant to change: an occupant at its key equals its fact, so its insert
 *   half alone (insertHalf) meets it as an exact repeat. Where existingKeysProof proves every row of a described put
 *   carries a stored fact's key, in a stratum that deletes nothing of the relation, or a held check of its stratum
 *   refuses every row whose key the relation does not hold (an update's, write/frontend/compile.ts HeldCheck, in a
 *   stratum that writes the relation by no other member), the put is an UPDATE ... FROM alone (updateFrom), which tries
 *   no insert: an earlier deletion of a key in the same stratum would leave the UPDATE no row
 *   to update, where the put's definition inserts its member (S' = (S \ D) ∪ A).
 * - A key holding a range, an exclusion constraint, which no ON CONFLICT DO UPDATE accepts as its arbiter (42P10 for
 *   the inferred form, and only DO NOTHING by name): its fact collides with each occupant of its scalars whose range
 *   overlaps its own, which the key's WITHOUT OVERLAPS refuses beside it. An occupant at its range is the fact's own key,
 *   updated in place like a scalar key's; one at another overlapping range is another fact, displaced. So it is split
 *   (uniqueSplit, rangeKey) as a move is, its range a moved field: its displacing deletion removes each occupant whose
 *   range, or a moved field, differs from its fact's (write/delete/exact.ts collidingAtKey), then UPDATE ... FROM updates
 *   in place, at the whole key, every occupant whose payload differs, heap-only where its page has room, and the insert
 *   half inserts each fact no row holds, so a put of a range key holds its fact over every point of its range and an
 *   existing key's put deletes nothing. Where it sets no field, or a read-back reads the relation's delta, its displacing
 *   deletion of every occupant that differs at its range or a field it carries and its insert half (deleteThenInsert,
 *   rangeKey), as a move's.
 *
 * A move: a relation carrying a non-deferrable UNIQUE constraint or index with a field outside the primary key, a
 * declared candidate key, a key over a selected side, or a WITHOUT OVERLAPS or temporal uniqueness, checks it at each
 * row of an UPDATE, so one statement that moves a unique value from one fact to another, such as two puts swapping two
 * codes or two workers, raises 23505 although the final state is lawful. The law model, not the declared keys alone,
 * says which objects are installed. An object whose columns all lie in the primary key never conflicts on a swap of its
 * values: two facts it could collide on share their primary key. A key over a selected side whose selection reads a
 * field outside the primary key still reaches outside it, even when every field it compares lies in the key: at most
 * one active Duty per worker, key(on(select(Duty, active), worker)) over the primary key (worker, task), meets the
 * update that makes (w, 1) active while (w, 2), made inactive by the same statement, is still active. Only a row whose
 * value differs at a payload field that decides such an object's value outside the key, one it reads or one a generated
 * field it reads is computed from (`movingFields`), can move one, and through a query entry such a field is a keyed
 * head field the role holds no UPDATE on (schema/entry.ts HeadStanding). So a put whose rows may move one is split
 * (uniqueSplit): its displacing deletion removes each occupant whose such field differs from its fact's, the move's own
 * rows, deleted before any is inserted again, then UPDATE ... FROM updates in place every occupant that stays, and the
 * insert half inserts each fact no row holds, the moved rows' and the new keys'. A row that keeps its unique values
 * takes no part in a swap, and a swap or a true collision lies among the moved rows. Where existingKeysProof proves
 * every row carries a stored fact's key and, from that same fact, every such field, a described put in a stratum that
 * deletes nothing of the relation, no value moves. The split is the displacing deletion and the insert half alone
 * (deleteThenInsert, candidateKey) where it sets no field, every field that may differ a moved one, and where a
 * read-back reads the relation's delta: the split's delta is its statements', the update's and the insert half's added
 * rows, and a read-back reads the rows of one statement (write/schedule/plan.ts ReadBackCrossesStatements), as the
 * pair's added rows are its insert's.
 *
 * A put beside a deletion of its relation's facts in a scope whose keys its input lacks, a scoped replace, is no target
 * of its own: the deletion is its own statement, a keyed read of the scope (write/delete/exact.ts), and the put is the
 * statement the rules here choose, so the replace reads the scope's rows and the input's keys,
 * O((|input| + |scope|) log n), never every row of the relation, which one MERGE whose WHEN NOT MATCHED BY SOURCE
 * absorbed the deletion read whole, PostgreSQL planning it as a FULL join. */
export const choosePutTargets = (frontend: WriteFrontend): ChosenTargets => {
	const { ir } = frontend
	const existingKeysProof = existingKeysProofOver(frontend)
	/** The relations a read-back reads a delta of, either side, whose put is no split (uniqueSplit). */
	const deltaRead = new Set(
		frontend.deltas.flatMap((d) => (d.kind === "relation" ? [d.relation.name] : []))
	)
	/** A stratum's actions, each put with its choice. */
	const choose = (s: StratumAt, stratum: WriteStratum): Omit<ChosenStratum, "held"> => {
		return Object.freeze({
			outside: stratum.outside,
			checks: stratum.checks,
			family: stratum.family,
			actions: Object.freeze(
				stratum.actions.map((action, a): ChosenAction => {
					if (action.op !== "put") {
						return action
					}
					const { info } = action
					const relation = info.relation
					const place = { stratum: s, action: a, relation: action.relation }
					const chosen = (choice: PutChoice): ChosenAction => Object.freeze({ ...action, choice })
					const payload = payloadOf(relation)
					const others = stratum.actions.flatMap((b, j) =>
						j !== a && b.relation === action.relation ? [{ index: j, action: b }] : []
					)
					const deletions = others.flatMap((o) => (o.action.op === "delete" ? [o] : []))
					const reads = info.reads
					/** The fields of `set` at which a row of the put may move a unique value (targets.ts movingFields): none
					 * where existingKeysProof proves every row carries a stored fact's key and, from that same fact, every
					 * such field, a described put in a stratum that deletes nothing of the relation. */
					const movedOf = (set: ReadonlyArray<LawField>): ReadonlyArray<LawField> => {
						const moved = movingFields(relation, set)
						return isNonEmpty(moved) &&
							(reads.kind === "slot" ||
								deletions.length > 0 ||
								!existingKeysProof(
									reads.node,
									relation,
									moved.map((f) => f.name)
								))
							? moved
							: []
					}
					if (ownsFamily(frontend, relation.name)) {
						const set = inPlaceOf(info.entry, payload)
						const moved = movedOf(set)
						return chosen({
							...place,
							target: "ownerPut",
							reason: "owner",
							payload:
								reads.kind === "slot" &&
								foldedPut(stratum.family, relation.name, reads.slot.slot) !== undefined
									? { kind: "recount" }
									: !isNonEmpty(set)
										? { kind: "none" }
										: isNonEmpty(moved)
											? {
													kind: "replaced",
													inPlace: Object.freeze({ payload: set }),
													moved,
													layout: rowLayout(
														defined(
															frontend.laws.relations.get(relation.name),
															`the owner ${relation.name}'s laws`
														).relation,
														frontend.laws.families
													)
												}
											: { kind: "inPlace", inPlace: Object.freeze({ payload: set }) }
						})
					}
					const arbiter = relation.uniques.arbiter
					const fields = payload.kind === "keyed" ? payload.fields : []
					const set = inPlaceOf(info.entry, payload)
					if (arbiter.kind === "range") {
						const moved = extendNonEmpty([arbiter.range], movedOf(fields))
						return isNonEmpty(set) && !deltaRead.has(action.relation)
							? chosen({
									...place,
									target: "uniqueSplit",
									reason: "rangeKey",
									inPlace: Object.freeze({ payload: set }),
									moved
								})
							: chosen({
									...place,
									target: "deleteThenInsert",
									reason: "rangeKey",
									differing: [arbiter.range, ...fields]
								})
					}
					const moved = movedOf(fields)
					if (isNonEmpty(moved)) {
						return isNonEmpty(set) && !deltaRead.has(action.relation)
							? chosen({
									...place,
									target: "uniqueSplit",
									reason: "candidateKey",
									inPlace: Object.freeze({ payload: set }),
									moved
								})
							: chosen({
									...place,
									target: "deleteThenInsert",
									reason: "candidateKey",
									differing: extendNonEmpty(
										moved,
										set.filter((f) => !moved.includes(f))
									)
								})
					}
					if (!isNonEmpty(set)) {
						return chosen({ ...place, target: "insertHalf", reason: "nothingSet" })
					}
					const inPlace: InPlace = Object.freeze({ payload: set })
					if (heldIn(stratum.held, action.relation)) {
						return chosen({ ...place, target: "updateFrom", reason: "heldKeys", inPlace })
					}
					const restriction = restrictionOf(info)
					switch (restriction.kind) {
						case "held":
							return chosen({ ...place, target: "updateThenInsert", reason: "held", inPlace })
						case "whole":
							return reads.kind === "described" &&
								deletions.length === 0 &&
								existingKeysProof(
									reads.node,
									relation,
									movingFields(relation, set).map((f) => f.name)
								)
								? chosen({ ...place, target: "updateFrom", reason: "existingKeys", inPlace })
								: chosen({
										...place,
										target: "onConflictDoUpdate",
										reason: "scalarKey",
										inPlace,
										arbiter,
										whole: restriction.whole
									})
					}
				})
			)
		})
	}
	/** A stratum with each put's choice, its held checks those no choice folds into its statement (`heldKeys`). */
	const folded = (s: StratumAt, stratum: WriteStratum): ChosenStratum => {
		const chosenStratum = choose(s, stratum)
		const kept = stratum.held.filter(
			(h) =>
				!chosenStratum.actions.some(
					(a) =>
						a.op === "put" &&
						a.relation === h.relation.name &&
						a.choice.target === "updateFrom" &&
						a.choice.reason === "heldKeys"
				)
		)
		return Object.freeze({ ...chosenStratum, held: Object.freeze(kept) })
	}
	const strata = strataAt(ir.strata).map(([s, stratum]): ChosenStratum => folded(s, stratum))
	const choices = strata.flatMap((stratum) =>
		stratum.actions.flatMap((a) => (a.op === "put" ? [a.choice] : []))
	)
	return { strata: Object.freeze(strata), choices: Object.freeze(choices) }
}

/**
 * The chosen targets over another form of the write DAG (`WriteFrontend.restated`): each stratum with the nodes it names
 * read in `restate` (`WriteFrontend.restate`), which holds every node the frontend's queries name (frontend/compile.ts
 * stratumIn), each choice as it was made. A choice names no node.
 */
export const chosenIn = (
	chosen: ChosenTargets,
	restate: ReadonlyMap<RelNode, RelNode>
): ChosenTargets => {
	const at: Counterpart = (node) => defined(restate.get(node), "a node the write's queries name")
	return {
		strata: Object.freeze(chosen.strata.map((stratum) => stratumIn(stratum, at))),
		choices: chosen.choices
	}
}
