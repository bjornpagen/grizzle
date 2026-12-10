/**
 * The transition-reach box's schema, writes and oracle (test/unit/write/transition-reach.test.ts).
 */
import { element, type Gen } from "@bjornpagen/testing/gen"
import type { TransitionKind } from "#compiler/ir/desc.ts"
import { domain, drawn, int4, int8, natural } from "#compiler/public/fields.ts"
import { counted, fin, mutable, on, relation, schema, unit } from "#compiler/public/schema.ts"
import { queryOver as query, varsOver as v } from "#compiler/query/build/query.ts"
import type { RuleValue } from "#compiler/query/build/rule.ts"
import { changeSetOver as ChangeSet } from "#compiler/write/changeset/value.ts"
import type { Unreached } from "#compiler/write/transition/reach.ts"

const childKey = Symbol("Child")
const Child = domain(childKey, "Child", int8)

const Sitting = relation("Sitting", { child: Child, n: drawn(natural) }, ["child"])
const Sign = relation("Sign", { child: Child, at: int4, last: int4 }, ["child", "at"])
const Mark = relation("Mark", { child: Child, at: int4 }, ["child", "at"])

/** Sitting (child | n), counting its Marks (child, at), and Sign (child, at | last), all mutable in the unit Learner. */
export const Box = schema(
	"Reach",
	[Sitting, Sign, Mark],
	[
		unit("Learner", { child: Child }, "keyed"),
		counted(on(Mark, "child"), fin(Sitting, "n")),
		mutable(Sitting),
		mutable(Sign),
		mutable(Mark)
	]
)

const relations = ["Sitting", "Sign", "Mark"] as const
type Relation = (typeof relations)[number]
const transitions = ["entered", "step", "exited"] as const satisfies ReadonlyArray<TransitionKind>

export const writes = [
	"insert Sign",
	"put Sign",
	"put Sign's own facts",
	"delete Sign",
	"delete Sign, then insert it",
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

interface ReachCase {
	readonly write: Write
	readonly relation: Relation
	readonly transition: TransitionKind
}

/** A law of the box over one write: the write, the relation and the transition, each drawn. */
export const caseGen: Gen<ReachCase> = (source) => ({
	write: source.draw(element(writes)),
	relation: source.draw(element(relations)),
	transition: source.draw(element(transitions))
})

export type Situation = `${Write} ${"reachable" | "vacuous"}`

const sign = Object.freeze({ child: 1n, at: 2, last: 3 })

/** The ChangeSet of a write of the box. */
export const changeSetOf = (write: Write) => {
	const empty = ChangeSet.empty(Box)
	switch (write) {
		case "insert Sign":
			return empty.insert(Sign, [sign])
		case "put Sign":
			return empty.put(Sign, [sign])
		case "put Sign's own facts":
			return empty.put(
				Sign,
				query(Box).rule((r: RuleValue) => {
					const { child, at, last } = v(Sign, "stored")
					return r.match(Sign, { child, at, last }).find({ child, at, last: 1 })
				})
			)
		case "delete Sign":
			return empty.delete(Sign, [sign])
		case "delete Sign, then insert it":
			return ChangeSet.sequence(
				empty.delete(Sign, [sign]),
				empty.insert(Sign, [{ ...sign, last: 4 }])
			)
		case "update Sign":
			return empty.update(Sign, [sign])
		case "put Sitting":
			return empty.put(Sitting, [{ child: 1n }])
		case "update Sitting":
			return empty.update(Sitting, [{ child: 1n }])
		case "delete Sitting":
			return empty.delete(Sitting, [{ child: 1n }])
		case "insert Mark":
			return empty.insert(Mark, [{ child: 1n, at: 2 }])
		case "put Mark":
			return empty.put(Mark, [{ child: 1n, at: 2 }])
		case "update Mark":
			return empty.update(Mark, [{ child: 1n, at: 2 }])
		case "delete Mark":
			return empty.delete(Mark, [{ child: 1n, at: 2 }])
	}
}

/** A write of a flight as the oracle names it: an action, or a family statement by its kind. */
export type Writer = "action" | "additions" | "removals" | "unit"

/** A law's transition under a write: reached by its writers, or vacuous, with the reasons its writes of the relation's
 * rows make no row of it, none where it writes none. */
export type Expected =
	| { readonly kind: "reachable"; readonly by: ReadonlyArray<Writer> }
	| { readonly kind: "vacuous"; readonly why: ReadonlyArray<Unreached> }

/**
 * What the rule says of a law's transition under a write, restated over the box.
 * - An insertion of Sign enters a key and changes and removes none; a deletion removes one and adds and changes none.
 * - A put of Sign's enumerated fact, an ON CONFLICT DO UPDATE, enters and changes a row and keeps every key; a put of
 *   Sign's own facts, every key a stored fact's, an UPDATE ... FROM, adds no key.
 * - A delete of Sign, then an insert of it at the same key in a later stratum, removes a row and adds one whose keys
 *   may meet, so each reaches the step their pair may make.
 * - A put of Sitting, an owner whose facts carry nothing beside its key, enters one and sets nothing over a stored row.
 * - A delete of Sitting is the unit's removal, which removes its row and every Mark nested under it.
 * - A write of Mark is its family's statements': its insertion the additions, which insert only and rewrite Sitting's
 *   count in place; its deletion the removals, which remove its row, redraw the rest of the group in place and rewrite
 *   Sitting's count in place; its put the removals, which delete the stored row at its key, entering one where none
 *   was, and the additions, which place it again, moved or new, both rewriting Sitting's count in place.
 * - An update is its put, whose every key its held check proves held before its stratum (write/frontend/compile.ts
 *   HeldCheck): it enters no key (`storedKeys`) whatever statements write it, and steps and exits as its put does.
 */
export const expectedOf = (c: ReachCase): Expected => {
	type Side = ReadonlyArray<Writer> | { readonly why: ReadonlyArray<Unreached> }
	const of = (entered: Side, step: Side, exited: Side): Expected => {
		const side = { entered, step, exited }[c.transition]
		return "why" in side ? { kind: "vacuous", why: side.why } : { kind: "reachable", by: side }
	}
	const not = (...why: ReadonlyArray<Unreached>): Side => ({ why })
	const unwritten = of(not(), not(), not())
	switch (c.write) {
		case "insert Sign":
			return c.relation === "Sign"
				? of(["action"], not("insertsOnly"), not("insertsOnly"))
				: unwritten
		case "put Sign":
			return c.relation === "Sign" ? of(["action"], ["action"], not("keysKept")) : unwritten
		case "put Sign's own facts":
			return c.relation === "Sign" ? of(not("storedKeys"), ["action"], not("keysKept")) : unwritten
		case "delete Sign":
			return c.relation === "Sign"
				? of(not("deletesOnly"), not("deletesOnly"), ["action"])
				: unwritten
		case "delete Sign, then insert it":
			return c.relation === "Sign" ? of(["action"], ["action"], ["action"]) : unwritten
		case "update Sign":
			return c.relation === "Sign" ? of(not("storedKeys"), ["action"], not("keysKept")) : unwritten
		case "put Sitting":
			return c.relation === "Sitting"
				? of(["action"], not("setsNothing"), not("keysKept"))
				: unwritten
		case "update Sitting":
			return c.relation === "Sitting"
				? of(not("storedKeys"), not("setsNothing"), not("keysKept"))
				: unwritten
		case "delete Sitting":
			return c.relation === "Sign"
				? unwritten
				: of(not("deletesOnly"), not("deletesOnly"), ["unit"])
		case "insert Mark":
			return c.relation === "Mark"
				? of(["additions"], not("insertsOnly"), not("insertsOnly"))
				: c.relation === "Sitting"
					? of(not("inPlace"), ["additions"], not("inPlace"))
					: unwritten
		case "put Mark":
			return c.relation === "Mark"
				? of(["additions", "removals"], ["additions", "removals"], not("insertsOnly", "keysKept"))
				: c.relation === "Sitting"
					? of(not("inPlace"), ["additions", "removals"], not("inPlace"))
					: unwritten
		case "update Mark":
			return c.relation === "Mark"
				? of(not("storedKeys"), ["additions", "removals"], not("insertsOnly", "keysKept"))
				: c.relation === "Sitting"
					? of(not("inPlace"), ["additions", "removals"], not("inPlace"))
					: unwritten
		case "delete Mark":
			return c.relation === "Mark"
				? of(not("inPlace"), ["removals"], ["removals"])
				: c.relation === "Sitting"
					? of(not("inPlace"), ["removals"], not("inPlace"))
					: unwritten
	}
}
