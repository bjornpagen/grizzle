import { exact, set, structuralHash } from "@bjornpagen/testing/oracle"
import { Array as Arr, Formatter, Option, Order } from "effect"
import type { TransientTag } from "#compiler/core/errors.ts"
import type { LawId } from "#compiler/core/ids.ts"

export const relationNames = [
	"Item",
	"Note",
	"Code",
	"Room",
	"Ref",
	"Zed",
	"Badge",
	"Gate",
	"Claim",
	"Seat"
] as const
export type Rel = (typeof relationNames)[number]

export type Fact = ReadonlyArray<string>

/** Each relation's columns, the order its facts hold them in; Room's range is its lower and upper bound. */
export const columnsOf: Readonly<Record<Rel, ReadonlyArray<string>>> = {
	Item: ["id", "label"],
	Note: ["id", "label"],
	Code: ["id", "code"],
	Room: ["room", "start", "end", "label"],
	Ref: ["id", "item"],
	Zed: ["id"],
	Badge: ["id", "code"],
	Gate: ["id"],
	Claim: ["id", "holder"],
	Seat: ["id", "holder"]
}

/** Each relation's primary key, by column position: what a put displaces. */
const primaryKeyOf: Readonly<Record<Rel, ReadonlyArray<number>>> = {
	Item: [0],
	Note: [0],
	Code: [0],
	Room: [0, 1, 2],
	Ref: [0],
	Zed: [0],
	Badge: [0],
	Gate: [0],
	Claim: [0],
	Seat: [0]
}

export type State = Readonly<Record<Rel, ReadonlyArray<Fact>>>

export const emptyState: State = {
	Item: [],
	Note: [],
	Code: [],
	Room: [],
	Ref: [],
	Zed: [],
	Badge: [],
	Gate: [],
	Claim: [],
	Seat: []
}

/**
 * The relations the schedule schema races (support.ts, race(Claim) and race(Seat)): an insertion at a key a stored
 * fact holds meets that fact and adds nothing, never refused for differing from it.
 */
const raced: ReadonlySet<Rel> = new Set<Rel>(["Claim", "Seat"])

/** A law, by its meaning. */
export type LawSpec =
	| {
			readonly kind: "unique"
			readonly law: LawId
			readonly relation: Rel
			readonly columns: ReadonlyArray<number>
	  }
	| { readonly kind: "rangeKey"; readonly law: LawId; readonly relation: Rel }
	| {
			readonly kind: "contained"
			readonly law: LawId
			readonly from: Rel
			readonly column: number
			readonly to: Rel
			readonly target: number
	  }

/** A fact's identity among its relation's facts: its cells, which hold no U+0001. */
const identity = (fact: Fact): string => Arr.join(fact, "\u0001")

const project = (fact: Fact, columns: ReadonlyArray<number>): string =>
	identity(Arr.map(columns, (c) => fact[c] ?? ""))

const withFacts = (state: State, relation: Rel, facts: ReadonlyArray<Fact>): State => ({
	...state,
	[relation]: facts
})

const sameFacts = (a: ReadonlyArray<Fact>, b: ReadonlyArray<Fact>): boolean =>
	Option.isNone(set(structuralHash, exact)(a, b))

const sameState = (a: State, b: State): boolean =>
	Arr.every(relationNames, (r) => sameFacts(a[r], b[r]))

const stateKey = (state: State): string =>
	Arr.join(
		Arr.map(
			relationNames,
			(r) => `${r}:${Arr.join(Arr.sort(Arr.map(state[r], identity), Order.String), "\u0002")}`
		),
		"\u0003"
	)

const rangeOverlap = (a: Fact, b: Fact): boolean =>
	a[0] === b[0] && Number(a[1]) < Number(b[2]) && Number(b[1]) < Number(a[2])

/** Whether `fact`, beside `others`, breaks `law`. */
const breaksWith = (
	law: LawSpec,
	relation: Rel,
	fact: Fact,
	others: ReadonlyArray<Fact>
): boolean => {
	switch (law.kind) {
		case "unique":
			return (
				law.relation === relation &&
				Arr.some(others, (o) => project(o, law.columns) === project(fact, law.columns))
			)
		case "rangeKey":
			return law.relation === relation && Arr.some(others, (o) => rangeOverlap(o, fact))
		case "contained":
			return false
	}
}

/** Whether `law` is `relation`'s primary key's: a unique law over exactly its key's columns, or its range key. */
const primaryKeyLaw = (law: LawSpec, relation: Rel): boolean =>
	law.kind === "unique"
		? law.relation === relation &&
			law.columns.length === primaryKeyOf[relation].length &&
			Arr.every(law.columns, (c, i) => c === primaryKeyOf[relation][i])
		: law.kind === "rangeKey" && law.relation === relation

/**
 * The relations whose primary key no law states: a unique law over exactly its key's columns, or Room's range key. A
 * write's meaning refuses a second fact at one key only by its key's law, so a model missing one would accept an
 * insertion PostgreSQL refuses.
 */
const unkeyedRelations = (laws: ReadonlyArray<LawSpec>): ReadonlyArray<Rel> =>
	Arr.filter(relationNames, (relation) => !Arr.some(laws, (law) => primaryKeyLaw(law, relation)))

/** The laws a state breaks. */
const violated = (laws: ReadonlyArray<LawSpec>, state: State): ReadonlyArray<LawSpec> =>
	Arr.filter(laws, (law) => {
		switch (law.kind) {
			case "unique":
			case "rangeKey": {
				const facts = state[law.relation]
				return Arr.some(facts, (f, i) => breaksWith(law, law.relation, f, facts.slice(i + 1)))
			}
			case "contained": {
				const targets = new Set(Arr.map(state[law.to], (f) => f[law.target]))
				return Arr.some(state[law.from], (f) => !targets.has(f[law.column]))
			}
		}
	})

/**
 * A member of a grizzle ChangeSet, as the race draws it:
 * - enumerated: facts given as values, inserted, deleted or put;
 * - move: a put of Note's fact at `id` with `label`, described over Note itself (UPDATE ... FROM);
 * - copied: a put into Note of the Item fact at `id`, described over Item, which nothing proves in place.
 */
export type Member =
	| {
			readonly kind: "enumerated"
			readonly op: "insert" | "delete" | "put"
			readonly relation: Rel
			readonly facts: ReadonlyArray<Fact>
	  }
	| { readonly kind: "move"; readonly id: string; readonly label: string }
	| { readonly kind: "copied"; readonly id: string }

/** A grizzle ChangeSet: its strata in order, each one add-wins transition. */
export interface GrizzleOp {
	readonly strata: ReadonlyArray<ReadonlyArray<Member>>
}

const at = (relation: Rel, facts: ReadonlyArray<Fact>, key: Fact): ReadonlyArray<Fact> =>
	Arr.filter(facts, (f) => project(f, primaryKeyOf[relation]) === identity(key))

const keyOf = (relation: Rel, fact: Fact): Fact =>
	Arr.map(primaryKeyOf[relation], (c) => fact[c] ?? "")

/**
 * The stored facts of `relation` a put's fact collides with at the primary key: those at its key, or, at Room's key,
 * which holds its range, those of its room whose range overlaps its own, which the key's WITHOUT OVERLAPS refuses beside it
 * (write/delete/exact.ts collidingAtKey).
 */
const collidingAt = (relation: Rel, facts: ReadonlyArray<Fact>, fact: Fact): ReadonlyArray<Fact> =>
	relation === "Room"
		? Arr.filter(facts, (f) => rangeOverlap(f, fact))
		: at(relation, facts, keyOf(relation, fact))

/** What an enumerated member deletes from `state` and adds to it: a put deletes the facts its facts collide with. */
const enumeratedEffect = (
	state: State,
	member: Extract<Member, { readonly kind: "enumerated" }>
): {
	readonly relation: Rel
	readonly deleted: ReadonlyArray<Fact>
	readonly added: ReadonlyArray<Fact>
} => {
	switch (member.op) {
		case "insert":
			return { relation: member.relation, deleted: [], added: member.facts }
		case "delete":
			return { relation: member.relation, deleted: member.facts, added: [] }
		case "put":
			return {
				relation: member.relation,
				deleted: Arr.flatMap(member.facts, (f) =>
					collidingAt(member.relation, state[member.relation], f)
				),
				added: member.facts
			}
	}
}

/** What a member deletes from `state` and adds to it, by relation. */
const effectOf = (
	state: State,
	member: Member
): {
	readonly relation: Rel
	readonly deleted: ReadonlyArray<Fact>
	readonly added: ReadonlyArray<Fact>
} => {
	switch (member.kind) {
		case "enumerated":
			return enumeratedEffect(state, member)
		case "move": {
			const held = at("Note", state.Note, [member.id])
			return {
				relation: "Note",
				deleted: held,
				added: held.length === 0 ? [] : [[member.id, member.label]]
			}
		}
		case "copied": {
			const source = at("Item", state.Item, [member.id])
			return {
				relation: "Note",
				deleted: Arr.flatMap(source, (f) => at("Note", state.Note, [f[0] ?? ""])),
				added: source
			}
		}
	}
}

/** One stratum: S' = (S \ D) ∪ A, relation by relation, a raced relation's A less the facts at keys S \ D holds. */
const applyStratum = (state: State, members: ReadonlyArray<Member>): State => {
	const effects = Arr.map(members, (m) => effectOf(state, m))
	let next = state
	for (const relation of relationNames) {
		const atRelation = Arr.filter(effects, (e) => e.relation === relation)
		const deleted = new Set(Arr.flatMap(atRelation, (e) => Arr.map(e.deleted, identity)))
		const added = Arr.flatMap(atRelation, (e) => e.added)
		if (deleted.size === 0 && added.length === 0) {
			continue
		}
		const kept = Arr.filter(state[relation], (f) => !deleted.has(identity(f)))
		const seen = new Set(Arr.map(kept, identity))
		const held = new Set(Arr.map(kept, (f) => project(f, primaryKeyOf[relation])))
		/** A raced relation's fact at a key a kept fact holds meets that fact: it adds nothing. */
		const unseen = Arr.filter(
			added,
			(f) =>
				!seen.has(identity(f)) &&
				!(raced.has(relation) && held.has(project(f, primaryKeyOf[relation])))
		)
		/** Each added fact not kept already, once: two facts of one identity are one fact. */
		const fresh = [...new Map(Arr.map(unseen, (f) => [identity(f), f] as const)).values()]
		next = withFacts(next, relation, [...kept, ...fresh])
	}
	return next
}

/**
 * A grizzle write at a state: applied, with whether it changed the state, or refused by these laws. Keys are checked at
 * each stratum's end, the deferred containment at the end of the last. A deletion names its fact exactly, so two facts
 * one stratum deletes at one key are no refusal: at most one of them is stored, and deleting the other changes nothing
 * (docs/reads-and-writes.md "A relation's rows are a set").
 */
type GrizzleMeaning =
	| { readonly kind: "applied"; readonly changed: boolean; readonly state: State }
	| { readonly kind: "refused"; readonly laws: ReadonlyArray<LawId> }

const grizzleMeaning = (
	laws: ReadonlyArray<LawSpec>,
	state: State,
	op: GrizzleOp
): GrizzleMeaning => {
	let next = state
	for (const stratum of op.strata) {
		next = applyStratum(next, stratum)
		const broken = Arr.filter(violated(laws, next), (l) => l.kind !== "contained")
		if (broken.length > 0) {
			return { kind: "refused", laws: Arr.map(broken, (l) => l.law) }
		}
	}
	const deferred = violated(laws, next)
	if (deferred.length > 0) {
		return { kind: "refused", laws: Arr.map(deferred, (l) => l.law) }
	}
	return { kind: "applied", changed: !sameState(next, state), state: next }
}

/** An operation's range on the run's event clock. */
export interface Range {
	readonly start: number
	readonly end: number
}

/**
 * What a grizzle write's calls did: the TransientFailure reasons its refused calls carried, in order, then the answer.
 * The caller calls again after every TransientFailure until a call answers (untilAnswered), so a write ends answered or
 * failed otherwise, never refused.
 */
export type GrizzleAnswer =
	| { readonly kind: "accepted" | "unchanged" }
	| { readonly kind: "refused"; readonly law: LawId }
	| { readonly kind: "failed"; readonly what: string }

/** A served write as the run recorded it: its ChangeSet, its session, its range, and what its calls did. */
export interface Observed {
	readonly label: string
	readonly session: string
	readonly op: GrizzleOp
	readonly range: Range
	readonly refused: ReadonlyArray<TransientTag>
	readonly answer: GrizzleAnswer
}

/**
 * The TransientFailure reasons a grizzle write's shape allows, each from a concurrent transaction: a deadlock for any
 * write; an unseen occupant, a fact committed at a key after its insert's snapshot, for a write that inserts, an
 * insertion, a put or a copy; and a conflict at a key a put deleted for a put.
 */
const allowedReasons = (op: GrizzleOp): ReadonlySet<TransientTag> => {
	const members = op.strata.flat()
	const reasons = new Set<TransientTag>(["Deadlock"])
	if (Arr.some(members, (m) => m.kind !== "enumerated" || m.op !== "delete")) {
		reasons.add("UnseenOccupant")
	}
	if (Arr.some(members, (m) => (m.kind === "enumerated" && m.op === "put") || m.kind === "move")) {
		reasons.add("PutTargetConflict")
	}
	return reasons
}

const overlaps = (a: Range, b: Range): boolean => a.start < b.end && b.start < a.end

const describeObserved = (o: Observed): string =>
	`${o.label} on ${o.session} [${o.range.start}, ${o.range.end}]`

/** Why a write's refused calls or failure have no cause the run shows, or undefined. */
const causeProblem = (o: Observed, concurrent: boolean): string | undefined => {
	const allowed = allowedReasons(o.op)
	for (const reason of o.refused) {
		if (!allowed.has(reason)) {
			return `${describeObserved(o)} was refused with ${reason}, which its shape never meets`
		}
		if (!concurrent) {
			return `${describeObserved(o)} was refused with ${reason}, which nothing in the run explains`
		}
	}
	return o.answer.kind === "failed" ? `${describeObserved(o)} failed: ${o.answer.what}` : undefined
}

/**
 * Why a run is not serializable as the model means it: a write the model does not do at its place, or a refusal or a
 * failure the run does not explain (Refused), or no serial order of the writes that explains them all (NoSerialOrder),
 * each with its reason; the tags are the interleaving judgment's own.
 */
export type RunProblem = { readonly tag: "Refused" | "NoSerialOrder"; readonly why: string }

/**
 * The serial model of the write races: a host meaning of every grizzle ChangeSet a race draws over the schedule schema,
 * and the judge of one run against it.
 *
 * Every write is a served call, run READ COMMITTED under the borrows its flight takes, which order it after every write
 * it conflicts with, so PostgreSQL commits only histories some serial order explains; a race's blocker writes nothing
 * and is no write here. The judge searches for one: an order of the writes that respects real time (a write that
 * finished before another began comes first), in which each write does exactly what it did (accepted exactly when the
 * model changes the state, unchanged exactly when it does not, refused by a law among those the model breaks there),
 * and the last state is the committed state read back. A call refused with a TransientFailure is called again until it
 * answers (untilAnswered); each such refusal needs a cause the run shows, a reason the write's shape allows and a
 * concurrent write overlapping it in real time, and a write that failed otherwise has none. The model never reads a
 * src rule: its laws are the declarations' meaning (a key's columns unique, a range key's ranges disjoint per scalar, a
 * containment's values present), and its ChangeSet meaning is add-wins, S' = (S \ D) ∪ A per stratum, with a put
 * deleting the facts at its keys.
 *
 * A fact is its columns' text, in the relation's column order; a state holds each relation's facts as a set.
 *
 * Why the run is not serializable as the model means it, or undefined (see the header).
 */
export const judgeRun = (
	laws: ReadonlyArray<LawSpec>,
	initial: State,
	observed: ReadonlyArray<Observed>,
	final: State
): RunProblem | undefined => {
	const unkeyed = unkeyedRelations(laws)
	if (Arr.isReadonlyArrayNonEmpty(unkeyed)) {
		throw new Error(
			`the schedule model states no law for the primary key of ${Arr.join(unkeyed, ", ")}: without it the model would accept a second fact at one key, which the key refuses`
		)
	}
	for (const o of observed) {
		const concurrent = Arr.some(
			observed,
			(p) => p.session !== o.session && overlaps(p.range, o.range)
		)
		const problem = causeProblem(o, concurrent)
		if (problem !== undefined) {
			return { tag: "Refused", why: problem }
		}
	}
	/** The state after `o` at `state`, or undefined when the model does not do there what `o` did. */
	const step = (o: Observed, state: State): State | undefined => {
		const meant = grizzleMeaning(laws, state, o.op)
		switch (o.answer.kind) {
			case "accepted":
			case "unchanged":
				return meant.kind === "applied" && meant.changed === (o.answer.kind === "accepted")
					? meant.state
					: undefined
			case "refused":
				return meant.kind === "refused" && meant.laws.includes(o.answer.law) ? state : undefined
			case "failed":
				return undefined
		}
	}
	const failed = new Set<string>()
	const search = (done: ReadonlySet<number>, state: State): boolean => {
		if (done.size === observed.length) {
			return sameState(state, final)
		}
		const key = `${Arr.join(Arr.map(Arr.sort(done, Order.Number), String), ",")}|${stateKey(state)}`
		if (failed.has(key)) {
			return false
		}
		for (const [i, o] of observed.entries()) {
			if (done.has(i)) {
				continue
			}
			if (Arr.some(observed, (p, j) => !done.has(j) && j !== i && p.range.end < o.range.start)) {
				continue
			}
			const next = step(o, state)
			if (next !== undefined && search(new Set([...done, i]), next)) {
				return true
			}
		}
		failed.add(key)
		return false
	}
	if (search(new Set(), initial)) {
		return undefined
	}
	return {
		tag: "NoSerialOrder",
		why: `no serial order of ${Arr.join(Arr.map(observed, describeObserved), ", ")} explains the run: ${Arr.join(
			Arr.map(observed, (o) => `${o.label} ${Formatter.format(o.answer)}`),
			"; "
		)}`
	}
}
