/** What the property of exists-marks.test.ts reads: its schema, its reads and its stored states. */
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Logic } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import {
	derived,
	login,
	relation,
	role,
	schema,
	unit,
	wholeEntriesOf
} from "#compiler/public/schema.ts"
import { workload } from "#compiler/public/workload.ts"
import { migratedOnceTemplate } from "#test/support/installed.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"

/**
 * Sittings, each keyed by its child and number; the sittings whose limit is stretched (metis's SittingExtended); and
 * each child's notes by kind. Each read asks of every sitting whether a fact of another relation holds at it, a total
 * bool, the flag metis stated as a two-rule derived relation (SittingStretch, a sitting's `extended`): in the head as a
 * value, once or twice in one head and inside a conditional, uncorrelated, and as a filter and its negation.
 */
export const marksAt = (name: string) => {
	const Sitting = relation("Sitting", { child: int4, number: int4 }, ["child", "number"])
	const Extended = relation("Extended", { child: int4, number: int4 }, ["child", "number"])
	const Note = relation("Note", { child: int4, kind: int4 }, ["child", "kind"])
	const content = schema(name, [Sitting, Extended, Note], [unit("Child", { child: int4 })])
	/**
	 * Each sitting and whether it is stretched, a derived relation in the child's unit (metis's SittingStretch, one rule
	 * where it held two), stored and kept at each sitting a write of Sitting or Extended touches.
	 */
	const Stretch = derived(
		"Stretch",
		query(content).rule((r) => {
			const { child, number } = v(Sitting, "sitting")
			return r
				.match(Sitting, { child, number })
				.find({ child, number, extended: r.exists(Extended, { child, number }) })
		})
	)
	const base = schema.extend([content], `${name}_1`, [Stretch], [])
	/** Each sitting and its stretch, read through the derived relation. */
	const stretched = query(base).rule((r) => {
		const { child, number, extended } = v(Stretch, "stretch")
		return r.match(Stretch, { child, number, extended }).find({ child, number, extended })
	})
	/** Each sitting, whether it is stretched, and whether its child holds a note of kind 1. */
	const marked = query(base).rule((r) => {
		const { child, number } = v(Sitting, "sitting")
		return r.match(Sitting, { child, number }).find({
			child,
			number,
			extended: r.exists(Extended, { child, number }),
			noted: r.exists(Note, { child, kind: 1 })
		})
	})
	/** Each sitting, its number where it is stretched and its child where not, beside the same existence again. */
	const picked = query(base).rule((r) => {
		const { child, number } = v(Sitting, "sitting")
		return r.match(Sitting, { child, number }).find({
			child,
			number,
			pick: Logic.cond(r.exists(Extended, { child, number }), number, child),
			extended: r.exists(Extended, { child, number })
		})
	})
	/** Each sitting, beside whether any child holds a note of kind 2, an existence that reads no sitting. */
	const anyNote = query(base).rule((r) => {
		const { child, number } = v(Sitting, "sitting")
		return r
			.match(Sitting, { child, number })
			.find({ child, number, any: r.exists(Note, { kind: 2 }) })
	})
	/** The stretched sittings: the existence as a filter. */
	const kept = query(base).rule((r) => {
		const { child, number } = v(Sitting, "sitting")
		return r
			.match(Sitting, { child, number })
			.where(r.exists(Extended, { child, number }))
			.find({ child, number })
	})
	/** The sittings stretched or of child 2: the existence inside a disjunction, a mark the filter reads. */
	const either = query(base).rule((r) => {
		const { child, number } = v(Sitting, "sitting")
		return r
			.match(Sitting, { child, number })
			.where(Logic.or([r.exists(Extended, { child, number }), Logic.eq(child, 2)]))
			.find({ child, number })
	})
	/** The sittings not stretched or of child 2: the negation inside a disjunction, its existence's mark negated. */
	const neither = query(base).rule((r) => {
		const { child, number } = v(Sitting, "sitting")
		return r
			.match(Sitting, { child, number })
			.where(Logic.or([r.not(Extended, { child, number }), Logic.eq(child, 2)]))
			.find({ child, number })
	})
	/** The sittings not stretched: the existence's negation as a filter. */
	const dropped = query(base).rule((r) => {
		const { child, number } = v(Sitting, "sitting")
		return r
			.match(Sitting, { child, number })
			.where(Logic.not(r.exists(Extended, { child, number })))
			.find({ child, number })
	})
	/** The stretched sittings, read through the derived relation at its mark true. */
	const stretchedOnly = query(base).rule((r) => {
		const { child, number } = v(Stretch, "stretch")
		return r.match(Stretch, { child, number, extended: true }).find({ child, number })
	})
	/** The sittings not stretched, read through the derived relation at its mark false. */
	const unstretched = query(base).rule((r) => {
		const { child, number } = v(Stretch, "stretch")
		return r.match(Stretch, { child, number, extended: false }).find({ child, number })
	})
	/** Each sitting, read through the derived relation, its mark read by nothing. */
	const sittingsOnly = query(base).rule((r) => {
		const { child, number } = v(Stretch, "stretch")
		return r.match(Stretch, { child, number }).find({ child, number })
	})
	/** The sittings not stretched, by r.not: the Description `dropped`'s Logic.not of the existence is. */
	const droppedByNot = query(base).rule((r) => {
		const { child, number } = v(Sitting, "sitting")
		return r
			.match(Sitting, { child, number })
			.where(r.not(Extended, { child, number }))
			.find({ child, number })
	})
	const reader = role(base, "reader", wholeEntriesOf(base), { writes: {}, contexts: [], scope: {} })
	return {
		Sitting,
		Extended,
		Note,
		negations: { dropped, droppedByNot },
		login: login(base, "marks", [reader], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: [
				workload(reader, {
					marked,
					picked,
					anyNote,
					kept,
					either,
					neither,
					dropped,
					stretched,
					stretchedOnly,
					unstretched,
					sittingsOnly
				})
			]
		}),
		reader,
		base
	}
}

/** The marks' schema installed once per member through its generated migration, each case's clone of it. */
export const marksTemplate = migratedOnceTemplate({
	declaredIn: import.meta,
	name: "exists marks",
	stored: ["Stretch"],
	live: [],
	options: {
		label: "marks",
		first: (name) => {
			const marks = marksAt(name)
			return { schema: marks.base, logins: [marks.login] }
		},
		later: [],
		apply: { kind: "noPlaceholders" },
		declared: () => noDeclarations
	}
})

/** A pair of a relation's two integer fields, as stored. */
export type Pair = readonly [number, number]

/** The stored states a case reads. */
export type StoredLabel = "none" | "some" | "all" | "stray" | "no sitting"

/** What a case stores: the sittings, the stretched sittings (some of no sitting) and the children's notes by kind. */
interface Stored {
	readonly label: StoredLabel
	readonly sittings: ReadonlyArray<Pair>
	readonly extended: ReadonlyArray<Pair>
	readonly notes: ReadonlyArray<Pair>
}

const three: ReadonlyArray<Pair> = [
	[1, 1],
	[1, 2],
	[2, 1]
]

/** Each case's stored state: no fact any existence reads, some, every one, facts of no sitting, and no sitting. */
export const storedGen: Gen<Stored> = element([
	{ label: "none", sittings: three, extended: [], notes: [] },
	{ label: "some", sittings: three, extended: [[1, 2]], notes: [[2, 1]] },
	{
		label: "all",
		sittings: three,
		extended: three,
		notes: [
			[1, 1],
			[2, 1],
			[2, 2]
		]
	},
	{ label: "stray", sittings: three, extended: [[3, 3]], notes: [[1, 2]] },
	{ label: "no sitting", sittings: [], extended: [[1, 1]], notes: [[1, 2]] }
] as const)
