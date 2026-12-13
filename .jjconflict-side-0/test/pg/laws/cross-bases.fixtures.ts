/** What cross-bases.test.ts reads: its levels, its space and each case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { int4 } from "#compiler/public/fields.ts"
import { contained, on, relation, schema } from "#compiler/public/schema.ts"
import type { Law } from "#compiler/types/changeset/changeset.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { writeAnswerOf, writeOnce } from "#test/support/calls.ts"
import { installGenerated } from "#test/support/install-migrate.ts"
import { refusedLaws } from "#test/support/refused.ts"
import { member, withServedDb } from "#test/support/served-db.ts"
import { fullWorld } from "#test/support/worlds.ts"

/** The root, metis's qti: items, the items a standard covers, enrolments, and each learner's item seen. */
const Item = relation("Item", { item: int4 }, ["item"])
const Topic = relation("Topic", { item: int4 }, ["item"])
const Enrol = relation("Enrol", { learner: int4 }, ["learner"])
const Seen = relation("Seen", { learner: int4, item: int4 }, ["learner", "item"])

/** Standards' own relation: a learner's mark on an item. */
const Mark = relation("Mark", { learner: int4, item: int4 }, ["learner", "item"])

/** Identity's own relation: a learner's badge. */
const Badge = relation("Badge", { learner: int4 }, ["learner"])

/**
 * metis's layout, qti -> {standards, identity} -> blueprint: two levels beside one another over the root, each stating
 * a containment out of the root's Seen, the same shape into a root relation of its own choosing (standards: every item
 * seen is on a topic; identity: every learner who saw one is enrolled), and both that every item seen is an item, one
 * law two levels state;
 * blueprint over both, stating a containment across them, every learner marked holds a badge, Mark standards' and
 * Badge identity's.
 */
const levelsOf = (name: string) => {
	const qti = schema(name, [Item, Topic, Enrol, Seen], [])
	const seenItem = contained(on(Seen, "item"), on(Item, "item"))
	const standards = schema.extend(
		[qti],
		`${name}_1`,
		[Mark],
		[seenItem, contained(on(Seen, "item"), on(Topic, "item"))]
	)
	const identity = schema.extend(
		[qti],
		`${name}_2`,
		[Badge],
		[seenItem, contained(on(Seen, "learner"), on(Enrol, "learner"))]
	)
	const blueprint = schema.extend(
		[standards, identity],
		`${name}_3`,
		[],
		[contained(on(Mark, "learner"), on(Badge, "learner"))]
	)
	return { qti, standards, identity, blueprint }
}

/** Which login writes: one over standards, one over identity, each compiled without the other, or one over blueprint. */
const logins = ["standards", "identity", "blueprint"] as const

/**
 * What one call writes: an item seen, lawful, with no enrolment, on no topic, or with no item; a mark alone; a badge
 * alone; a mark and its learner's badge, the mark first, which blueprint's containment across the two levels would
 * refuse at a statement.
 */
const calls = [
	"seen, lawful",
	"seen, unenrolled",
	"seen, off topic",
	"seen, no item",
	"mark alone",
	"badge alone",
	"mark and badge, mark first"
] as const

export type CrossBasesFeature =
	| "a lawful write accepted"
	| "refused by a law of a level beside the login's"
	| "refused by a law two levels beside one another both state, as the login's own"
	| "refused by a containment across bases, from a level below it"
	| "refused by a containment across bases, at its own level"
	| "a containment across bases met at COMMIT"

/** A case: which login, and what its one call writes. */
interface CrossBases {
	readonly login: (typeof logins)[number]
	readonly call: (typeof calls)[number]
}

/** Whether a login's levels hold every relation a call writes: standards' Mark, identity's Badge, both blueprint's. */
const writable = (c: CrossBases): boolean => {
	switch (c.call) {
		case "seen, lawful":
		case "seen, unenrolled":
		case "seen, off topic":
		case "seen, no item":
			return true
		case "mark alone":
			return c.login !== "identity"
		case "badge alone":
			return c.login !== "standards"
		case "mark and badge, mark first":
			return c.login === "blueprint"
	}
}

export const crossBasesGen: Gen<CrossBases> = (source) => {
	const drawn = { login: source.draw(element(logins)), call: source.draw(element(calls)) }
	return writable(drawn) ? drawn : { login: "blueprint", call: drawn.call }
}

/** The law a refused call is refused by, as its text, and the levels that state it; none for a lawful call. */
const expectedLaw = (
	call: CrossBases["call"]
): { readonly text: string; readonly at: ReadonlyArray<CrossBases["login"]> } | undefined => {
	switch (call) {
		case "seen, lawful":
		case "badge alone":
		case "mark and badge, mark first":
			return undefined
		case "seen, unenrolled":
			return { text: "contained Seen(learner) in Enrol", at: ["identity", "blueprint"] }
		case "seen, off topic":
			return { text: "contained Seen(item) in Topic", at: ["standards", "blueprint"] }
		case "seen, no item":
			return { text: "contained Seen(item) in Item", at: ["standards", "identity", "blueprint"] }
		case "mark alone":
			return { text: "contained Mark(learner) in Badge", at: ["blueprint"] }
	}
}

/** A refused law's text: its kind, its relation and fields, and whether a level not the login's states it. */
const lawText = (law: Law): { readonly above: boolean; readonly text: string } => {
	const own = law.kind === "above" ? law.law : law
	const text =
		own.kind === "contained"
			? `contained ${own.from.relation}(${Arr.join(
					Arr.map(own.from.terms, (t) => (t.kind === "field" ? t.field : t.kind)),
					", "
				)}) in ${own.to.relation}`
			: Formatter.format(own)
	return { above: law.kind === "above", text }
}

/**
 * One case on a fresh clone: the four levels installed through their first migration with one login, over standards,
 * identity or blueprint, whose one role writes its levels' relations, and one call. A login over standards or identity
 * is compiled without the other level and blueprint, and meets each of their laws by the foreign key PostgreSQL runs on
 * the root's or its own tables, named `above`; a law both levels beside one another state is its own either way.
 */
export const runCrossBases = (cross: CrossBases, c: Case<CrossBasesFeature>) =>
	Effect.gen(function* () {
		const world = (name: string) => fullWorld(levelsOf(name)[cross.login], {}, [])
		const { installed: done } = yield* installGenerated(
			(name) => ({ schema: levelsOf(name).blueprint, logins: [world(name).server] }),
			{ ambient: ordinarySession, label: "cross_bases" }
		)
		const levels = levelsOf(done.schema)
		/** Learner 1's item 1 seen, beside the item, its topic and the learner's enrolment, each written or not. */
		const seen = (beside: {
			readonly item: boolean
			readonly topic: boolean
			readonly enrol: boolean
		}) => ({
			write: ChangeSet.empty(levels.qti)
				.insert(Item, [])
				.insert(Topic, [])
				.insert(Enrol, [])
				.insert(Seen, []),
			insert: {
				Item: beside.item ? [{ item: 1 }] : [],
				Topic: beside.topic ? [{ item: 1 }] : [],
				Enrol: beside.enrol ? [{ learner: 1 }] : [],
				Seen: [{ learner: 1, item: 1 }]
			}
		})
		const facts = (() => {
			switch (cross.call) {
				case "seen, lawful":
					return seen({ item: true, topic: true, enrol: true })
				case "seen, unenrolled":
					return seen({ item: true, topic: true, enrol: false })
				case "seen, off topic":
					return seen({ item: true, topic: false, enrol: true })
				case "seen, no item":
					return seen({ item: false, topic: true, enrol: true })
				case "mark alone":
					return {
						write: ChangeSet.empty(levels.standards).insert(Mark, []),
						insert: { Mark: [{ learner: 1, item: 1 }] }
					}
				case "badge alone":
					return {
						write: ChangeSet.empty(levels.identity).insert(Badge, []),
						insert: { Badge: [{ learner: 1 }] }
					}
				case "mark and badge, mark first":
					return {
						write: ChangeSet.empty(levels.blueprint).insert(Mark, []).insert(Badge, []),
						insert: { Mark: [{ learner: 1, item: 1 }], Badge: [{ learner: 1 }] }
					}
			}
		})()
		yield* withServedDb(done, world(done.schema).server.roles.app, {}, ({ serve }) =>
			Effect.gen(function* () {
				const served = yield* serve({ write: facts.write })
				const call = writeOnce(member(served, "write"))
				const where = `${cross.call} by the ${cross.login} login`
				const outcome = yield* writeAnswerOf(call({ params: {}, facts: { insert: facts.insert } }))
				const expected = expectedLaw(cross.call)
				if (expected === undefined) {
					assert.equal(
						outcome._tag,
						"accepted",
						`${where} is accepted: ${Formatter.format(outcome)}`
					)
					c.note("a lawful write accepted")
					if (cross.call === "mark and badge, mark first") {
						c.note("a containment across bases met at COMMIT")
					}
					return
				}
				const own = expected.at.includes(cross.login)
				assert.ok("refused" in outcome, `${where} is refused: ${Formatter.format(outcome)}`)
				assert.deepEqual(
					Arr.map(refusedLaws(outcome.refused), lawText),
					[{ above: !own, text: expected.text }],
					`${where} is refused by ${expected.text}, ${own ? "its own level's" : "a level not the login's"}`
				)
				if (cross.call === "mark alone") {
					c.note(
						own
							? "refused by a containment across bases, at its own level"
							: "refused by a containment across bases, from a level below it"
					)
				} else if (!own) {
					c.note("refused by a law of a level beside the login's")
				} else if (cross.call === "seen, no item" && cross.login !== "blueprint") {
					c.note("refused by a law two levels beside one another both state, as the login's own")
				}
			})
		)
	})
