/**
 * The due-set box's schema, writes and oracle (test/unit/write/due-set.test.ts).
 */
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { Logic, Text } from "#compiler/public/compute.ts"
import { bool, domain, drawn, generated, int8, natural } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import {
	check,
	contained,
	counted,
	derived,
	empty,
	entered,
	exited,
	fin,
	key,
	mutable,
	on,
	relation,
	schema,
	step,
	unit
} from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { changeSetOver as ChangeSet } from "#compiler/write/changeset/value.ts"

/** A sign's last: a short text. */
const Last = str.bytes(8)

const childKey = Symbol("Child")
const Child = domain(childKey, "Child", int8)

const Sitting = relation("Sitting", { child: Child, n: drawn(natural) }, ["child"])
/** A sign: its last, and whether it is late, its last negative, which PostgreSQL generates from it. */
const Sign = relation.generated(
	"Sign",
	{ child: Child, at: natural, last: Last },
	["child", "at"],
	(r) => ({ late: generated(bool, Text.startsWith(r.last, "-")) })
)
const Mark = relation("Mark", { child: Child, at: natural }, ["child", "at"])

/** Sitting (child | n), counting its Marks (child, at), and Sign (child, at | last), all mutable in the unit Learner;
 * a sign never turning late or back over its steps (Steady), beside Sign kept, which a step law needs, a sign entering
 * never late (Fresh), at most one sign entering a child (Once), and a Mark entering only past place 0 (Placed). */
const Base = schema(
	"Due",
	[Sitting, Sign, Mark],
	[
		unit("Learner", { child: Child }, "keyed"),
		counted(on(Mark, "child"), fin(Sitting, "n")),
		mutable(Sitting),
		mutable(Sign),
		mutable(Mark),
		check("Steady", step(Sign), (s) => Logic.eq(s.new_late, s.old_late)),
		empty("SignsKept", exited(Sign)),
		check("Fresh", entered(Sign), (s) => Logic.not(s.late)),
		key(on(entered(Sign), "child")),
		check("Placed", entered(Mark), (m) => Logic.ge(m.at, 1n))
	]
)

/** A sign's place in its sitting: Sign's key beside a Sitting of its child, read at Sign's child and at alone. */
const SignAt = derived(
	"SignAt",
	query(Base).rule((r) => {
		const { child, at } = v(Sign, "s")
		return r.match(Sign, { child, at }).match(Sitting, { child }).find({ child, at })
	})
)
/** A late sign's child in its sitting: read at Sign's child and late, which its last generates. */
const SignLast = derived(
	"SignLast",
	query(Base).rule((r) => {
		const { child } = v(Sign, "s")
		return r.match(Sign, { child, late: true }).match(Sitting, { child }).find({ child })
	})
)
/** A sitting's count: read at Sitting's child and n. */
const Counted = derived(
	"Counted",
	query(Base).rule((r) => {
		const { child, n } = v(Sitting, "s")
		return r.match(Sitting, { child, n }).find({ child, at: n })
	})
)

/** The box: Base, and each derived relation held in Mark or Sitting, a rule over a query judged at COMMIT. */
export const Box = schema.extend(
	[Base],
	"Due_1",
	[SignAt, SignLast, Counted],
	[
		contained(on(SignAt, "child", "at"), on(Mark, "child", "at")),
		contained(on(SignLast, "child"), on(Sitting, "child")),
		contained(on(Counted, "child", "at"), on(Mark, "child", "at"))
	]
)

const writes = [
	"insert Sign",
	"put Sign",
	"update Sign",
	"put Sitting",
	"update Sitting",
	"delete Sitting",
	"insert Mark",
	"put Mark",
	"update Mark",
	"delete Mark"
] as const
type Write = (typeof writes)[number]

/** The box's rule parts: the three containments, by their derived relation, Mark's family axis into Sitting (Owner),
 * and the four laws over transitions; the box's laws of Sign and Mark kept are no rule part, no write of the box
 * judging one at COMMIT. */
export const rules = [
	"SignAt",
	"SignLast",
	"Counted",
	"Owner",
	"Steady",
	"Fresh",
	"Once",
	"Placed"
] as const
export type RuleName = (typeof rules)[number]

/** How the case's flight is asked whether a statement decides a part: never, by the first statement of the write
 * that makes it due wherever it is asked, or as its compile asks (write/schedule/due.ts rowLocal): a law over
 * transitions one row breaks by itself, by a put whose one statement returns that transition's rows. */
const decisions = ["never", "first", "rowLocal"] as const
export type Decision = (typeof decisions)[number]

interface DueCase {
	readonly write: Write
	readonly rule: RuleName
	readonly decision: Decision
}

export const caseGen: Gen<DueCase> = (source) => ({
	write: source.draw(element(writes)),
	rule: source.draw(element(rules)),
	decision: source.draw(element(decisions))
})

const sign = Object.freeze({ child: 1n, at: 2n, last: "3" })

/** The ChangeSet of a write of the box. */
export const changeSetOf = (write: Write) => {
	const none = ChangeSet.empty(Box)
	switch (write) {
		case "insert Sign":
			return none.insert(Sign, [sign])
		case "put Sign":
			return none.put(Sign, [sign])
		case "update Sign":
			return none.update(Sign, [sign])
		case "put Sitting":
			return none.put(Sitting, [{ child: 1n }])
		case "update Sitting":
			return none.update(Sitting, [{ child: 1n }])
		case "delete Sitting":
			return none.delete(Sitting, [{ child: 1n }])
		case "insert Mark":
			return none.insert(Mark, [{ child: 1n, at: 2n }])
		case "put Mark":
			return none.put(Mark, [{ child: 1n, at: 2n }])
		case "update Mark":
			return none.update(Mark, [{ child: 1n, at: 2n }])
		case "delete Mark":
			return none.delete(Mark, [{ child: 1n, at: 2n }])
	}
}

/** A write of a flight as the oracle names it: an action, or a family statement by its kind. */
export type Writer = "action" | "additions" | "removals" | "unit"

type Relation = "Sitting" | "Sign" | "Mark"

/** What one writer does to one relation's rows: adds rows at keys none held, removes rows, and changes rows at their
 * keys at the fields named, or at any (`every`), or none (`[]`). */
interface Change {
	readonly writer: Writer
	readonly relation: Relation
	readonly added: boolean
	readonly removed: boolean
	readonly step: ReadonlyArray<string> | "every"
}

const change = (
	writer: Writer,
	relation: Relation,
	added: boolean,
	removed: boolean,
	step: Change["step"]
): Change => ({ writer, relation, added, removed, step })

/**
 * What each write changes, restated over the box (the transition-reach box's rule, at fields):
 * - an insertion of Sign adds rows; a put of Sign, an ON CONFLICT DO UPDATE, adds rows and
 *   changes last and the late it generates; an update of Sign, an UPDATE ... FROM at keys its held check proves held,
 *   changes them alone; Sign
 *   is kept, so no write deletes it;
 * - a put of Sitting, an owner whose facts carry nothing beside its key, adds rows and sets nothing; its update
 *   changes nothing; its delete is the unit's removal, removing Sitting's row and every Mark under it;
 * - a write of Mark is its family's: the insertion the additions, adding rows and recounting Sitting's n; the deletion
 *   the removals, removing rows, redrawing the rest at any field and recounting n; a put or an update both, the
 *   removals deleting the stored rows its puts move and the additions placing them again, each at any field of Mark
 *   and recounting n, the put's additions adding rows where none was.
 */
const changesOf = (write: Write): ReadonlyArray<Change> => {
	switch (write) {
		case "insert Sign":
			return [change("action", "Sign", true, false, [])]
		case "put Sign":
			return [change("action", "Sign", true, false, ["last", "late"])]
		case "update Sign":
			return [change("action", "Sign", false, false, ["last", "late"])]
		case "put Sitting":
			return [change("action", "Sitting", true, false, [])]
		case "update Sitting":
			return []
		case "delete Sitting":
			return [change("unit", "Sitting", false, true, []), change("unit", "Mark", false, true, [])]
		case "insert Mark":
			return [
				change("additions", "Mark", true, false, []),
				change("additions", "Sitting", false, false, ["n"])
			]
		case "put Mark":
			return [
				change("removals", "Mark", true, false, "every"),
				change("removals", "Sitting", false, false, ["n"]),
				change("additions", "Mark", true, false, "every"),
				change("additions", "Sitting", false, false, ["n"])
			]
		case "update Mark":
			return [
				change("removals", "Mark", false, false, "every"),
				change("removals", "Sitting", false, false, ["n"]),
				change("additions", "Mark", false, false, "every"),
				change("additions", "Sitting", false, false, ["n"])
			]
		case "delete Mark":
			return [
				change("removals", "Mark", false, true, "every"),
				change("removals", "Sitting", false, false, ["n"])
			]
	}
}

/** A side a rule reads a relation at, with the fields it reads there. */
interface Read {
	readonly relation: Relation
	readonly side: "added" | "removed"
	readonly fields: ReadonlyArray<string>
	/** Whether the rule reads the relation itself (`direct`), or a stored relation the judge's upkeep keeps from it at
	 * COMMIT (`upkeep`), which no statement of the flight writes. */
	readonly through: "direct" | "upkeep"
}

/** What a rule part reads: a containment its from side's relations at the fields it reads, on the added side, a stored
 * relation's holders on both sides at the fields its upkeep reads (any change of which changes the stored rows), and
 * its target's key on the removed side; a law over a transition its subject. */
type RuleRead =
	| { readonly kind: "state"; readonly reads: ReadonlyArray<Read> }
	| {
			readonly kind: "transition"
			readonly relation: Relation
			readonly transition: "entered" | "step"
			/** Whether one row of the transition breaks it by itself (`row`), a check's, or only two (`rows`), a key's. */
			readonly broken: "row" | "rows"
	  }

const markRemoved: Read = {
	relation: "Mark",
	side: "removed",
	fields: ["child", "at"],
	through: "direct"
}

/** A stored relation's holder read on both sides at `fields`. */
const held = (relation: Relation, fields: ReadonlyArray<string>): ReadonlyArray<Read> => [
	{ relation, side: "added", fields, through: "upkeep" },
	{ relation, side: "removed", fields, through: "upkeep" }
]

const ruleRead = (rule: RuleName): RuleRead => {
	switch (rule) {
		case "SignAt":
			return {
				kind: "state",
				reads: [...held("Sign", ["child", "at"]), ...held("Sitting", ["child"]), markRemoved]
			}
		case "SignLast":
			return {
				kind: "state",
				reads: [
					...held("Sign", ["child", "late"]),
					...held("Sitting", ["child"]),
					{ relation: "Sitting", side: "removed", fields: ["child"], through: "direct" }
				]
			}
		case "Counted":
			return {
				kind: "state",
				reads: [
					{ relation: "Sitting", side: "added", fields: ["child", "n"], through: "direct" },
					markRemoved
				]
			}
		case "Owner":
			return {
				kind: "state",
				reads: [
					{ relation: "Mark", side: "added", fields: ["child"], through: "direct" },
					{ relation: "Sitting", side: "removed", fields: ["child", "n"], through: "direct" }
				]
			}
		case "Steady":
			return { kind: "transition", relation: "Sign", transition: "step", broken: "row" }
		case "Fresh":
			return { kind: "transition", relation: "Sign", transition: "entered", broken: "row" }
		case "Once":
			return { kind: "transition", relation: "Sign", transition: "entered", broken: "rows" }
		case "Placed":
			return { kind: "transition", relation: "Mark", transition: "entered", broken: "row" }
	}
}

/** A rule part's disposition as the oracle names it. */
export type Expected =
	| { readonly kind: "none" }
	| { readonly kind: "decided"; readonly by: Writer }
	| { readonly kind: "judged"; readonly by: ReadonlyArray<Writer> }

/** Whether a change meets a read: an addition on the added side, a removal on the removed, a change at a field read. */
const meets = (c: Change, read: Read): boolean =>
	c.relation === read.relation &&
	((read.side === "added" ? c.added : c.removed) ||
		c.step === "every" ||
		Arr.some(c.step, (f) => Arr.contains(read.fields, f)))

/** The writers of a rule part's reads: every writer of a relation it reads itself, and every writer whose change meets
 * a stored relation's holder, its upkeep's; each with whether a statement of it makes the rows the part reads. */
const writersOf = (
	r: RuleRead,
	changes: ReadonlyArray<Change>
): ReadonlyArray<{ readonly writer: Writer; readonly by: "statement" | "upkeep" }> => {
	const direct: ReadonlyArray<Relation> =
		r.kind === "state"
			? Arr.flatMap(r.reads, (x) => (x.through === "direct" ? [x.relation] : []))
			: [r.relation]
	const upkept = r.kind === "state" ? Arr.filter(r.reads, (x) => x.through === "upkeep") : []
	return [
		...Arr.flatMap(changes, (x) =>
			Arr.contains(direct, x.relation) ? [{ writer: x.writer, by: "statement" as const }] : []
		),
		...Arr.flatMap(changes, (x) =>
			Arr.some(upkept, (u) => meets(x, u)) ? [{ writer: x.writer, by: "upkeep" as const }] : []
		)
	]
}

/** The writers that may make a row of a relation's transition, among `own`, the writes of its rows: an entry by an
 * addition; a step by a change in place, or by an addition and a removal that may meet at a key. */
const transitionWriters = (
	own: ReadonlyArray<Change>,
	transition: "entered" | "step"
): ReadonlyArray<Writer> => {
	if (transition === "entered") {
		return Arr.flatMap(own, (x) => (x.added ? [x.writer] : []))
	}
	const paired = Arr.some(own, (x) => x.added) && Arr.some(own, (x) => x.removed)
	return Arr.flatMap(own, (x) =>
		x.step === "every" || x.step.length > 0 || (paired && (x.added || x.removed)) ? [x.writer] : []
	)
}

/** The transitions of Sign whose rows a write's one statement returns, each with its old fact and its new: a put of
 * Sign's, an ON CONFLICT DO UPDATE, its entries and its steps; an update's, an UPDATE ... FROM, its steps; no other
 * write of the box returns a key's old fact and its new from one statement. */
const returnedBy = (write: Write): ReadonlyArray<"entered" | "step"> => {
	switch (write) {
		case "put Sign":
			return ["entered", "step"]
		case "update Sign":
			return ["step"]
		case "insert Sign":
		case "put Sitting":
		case "update Sitting":
		case "delete Sitting":
		case "insert Mark":
		case "put Mark":
		case "update Mark":
		case "delete Mark":
			return []
	}
}

/** Whether the case's decision decides a part whose one writer is its flight's one writer of what it reads: the first
 * statement always; the compile's where the part is a law over transitions one row breaks and the write's one
 * statement returns that transition's rows. */
const decides = (c: DueCase, read: RuleRead): boolean => {
	switch (c.decision) {
		case "never":
			return false
		case "first":
			return true
		case "rowLocal":
			return (
				read.kind === "transition" &&
				read.broken === "row" &&
				Arr.contains(returnedBy(c.write), read.transition)
			)
	}
}

/**
 * The rule, restated: a state rule part is due by every writer whose change meets a read of it; a law over a transition
 * by every writer that may make a row of it; a due part is decided by its writer's statement where that writer is the
 * flight's one writer of every relation the part reads, none of them a stored relation its upkeep changes at COMMIT,
 * and the case's decision decides it; otherwise judged.
 */
export const expectedOf = (c: DueCase): Expected => {
	const changes = changesOf(c.write)
	const read = ruleRead(c.rule)
	const by = Arr.dedupe(
		read.kind === "state"
			? Arr.flatMap(changes, (x) => (Arr.some(read.reads, (r) => meets(x, r)) ? [x.writer] : []))
			: transitionWriters(
					Arr.filter(changes, (x) => x.relation === read.relation),
					read.transition
				)
	)
	const [first] = by
	if (first === undefined) {
		return { kind: "none" }
	}
	const writes = writersOf(read, changes)
	const writers = Arr.dedupe(Arr.map(writes, (w) => w.writer))
	return decides(c, read) &&
		writers.length === 1 &&
		by.length === 1 &&
		Arr.every(writes, (w) => w.by === "statement")
		? { kind: "decided", by: first }
		: { kind: "judged", by }
}
