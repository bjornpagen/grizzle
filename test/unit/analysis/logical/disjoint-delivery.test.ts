/**
 * An attachment whose child is a union of rules no two of which hold at once of one parent row delivers at most one
 * child, an Option (logical/attach.ts, logical/props.ts unionProps): qti-pie's FX-LEDGER, ledger's endedBy and left.
 * Two rules exclude each other where both read one row of a relation at its key, at the parent's fields, fixing a field
 * of it to different literals (ir/keys.ts KeyedSeparation); and where one reads a row of a source, a relation's rows or
 * a query's, at the parent's fields, and the other negates that source there (ir/keys.ts AbsentSeparation).
 *
 * The box, exhausted, over one schema of R(k, flag) keyed by k, S(k) keyed by k and the query Q of R's rows whose flag
 * is true: a parent of R's keys, and its child of two rules, each at the parent's k and delivering a literal of its
 * own: R's row fixing flag true beside R's row fixing it false; R's row fixing flag true twice; S's row beside R's row
 * where S holds none; Q's row beside R's row where Q holds none; Q's row beside R's row where another query of the same
 * rows holds none; and R's row twice.
 *
 * Oracle: the rule restated, a specification: an Option exactly where the two rules exclude each other, by a key fixing
 * a field apart or by a negation of the very source the other reads; an array else.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option } from "effect"
import { topoOrder } from "#compiler/ir/dag.ts"
import type { NodeOf, RelNode } from "#compiler/ir/rel.ts"
import { bool, int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import { succeeded } from "#test/support/assert.ts"
import { compileTemplate, testCompile } from "#test/support/compile.ts"

const R = relation("R", { k: int4, flag: bool }, ["k"])
const S = relation("S", { k: int4 }, ["k"])
const Disjoint = schema("Disjoint", [R, S], [])

/** R's rows whose flag is true, a query of R's keys. */
const flagged = query(Disjoint).rule((r) => {
	const { k } = v(R, "flagged")
	return r.match(R, { k, flag: true }).find({ k })
})
/** The same rows, written again: another query, which no rule reads as Q. */
const flaggedAgain = query(Disjoint).rule((r) => {
	const { k } = v(R, "again")
	return r.match(R, { k, flag: true }).find({ k })
})

/** The child's two rules, each at the parent's k (see the header). */
const children = [
	"keyed apart",
	"keyed alike",
	"negated relation",
	"negated query",
	"negated another query",
	"twice"
] as const
type Child = (typeof children)[number]

/** Whether a child's two rules exclude each other, so it is at most one per parent: the rule restated. */
const excludes = (c: Child): boolean =>
	c === "keyed apart" || c === "negated relation" || c === "negated query"

/** The parent, R's keys, with the case's child attached as an Option. */
const attached = (c: Child) =>
	query(Disjoint)
		.rule((r) => {
			const { k } = v(R, "parent")
			return r.match(R, { k }).find({ k })
		})
		.attach(
			"x",
			(p) => {
				const child = query(Disjoint)
				switch (c) {
					case "keyed apart":
						return child
							.rule((r) => r.match(R, { k: p.k, flag: true }).find({ x: 1 }))
							.rule((r) => r.match(R, { k: p.k, flag: false }).find({ x: 2 }))
					case "keyed alike":
						return child
							.rule((r) => r.match(R, { k: p.k, flag: true }).find({ x: 1 }))
							.rule((r) => r.match(R, { k: p.k, flag: true }).find({ x: 2 }))
					case "negated relation":
						return child
							.rule((r) => r.match(S, { k: p.k }).find({ x: 1 }))
							.rule((r) =>
								r
									.match(R, { k: p.k })
									.where(r.not(S, { k: p.k }))
									.find({ x: 2 })
							)
					case "negated query":
						return child
							.rule((r) => r.match(flagged, { k: p.k }).find({ x: 1 }))
							.rule((r) =>
								r
									.match(R, { k: p.k })
									.where(r.not(flagged, { k: p.k }))
									.find({ x: 2 })
							)
					case "negated another query":
						return child
							.rule((r) => r.match(flagged, { k: p.k }).find({ x: 1 }))
							.rule((r) =>
								r
									.match(R, { k: p.k })
									.where(r.not(flaggedAgain, { k: p.k }))
									.find({ x: 2 })
							)
					case "twice":
						return child
							.rule((r) => r.match(R, { k: p.k }).find({ x: 1 }))
							.rule((r) => r.match(R, { k: p.k }).find({ x: 2 }))
				}
			},
			"array"
		)

/** The delivery the analysis proves of the case's attachment. */
const deliveredOf = (c: Child): string => {
	const template = succeeded(
		compileTemplate(attached(c), undefined, testCompile),
		"the case compiles"
	)
	return defined(
		Option.getOrUndefined(
			Arr.findFirst(
				topoOrder(template.analyzed),
				(n: RelNode): n is NodeOf<"Attach"> => n.kind === "Attach" && n.name === "x"
			)
		),
		"the attachment"
	).delivered
}

/** An attachment's child of two rules that exclude each other delivers at most one child, and no other does. */
export const aChildOfTwoRulesThatExcludeEachOtherDeliversAtMostOneChild = property.exhaust(
	finite((s) => s.draw(element<Child>(children))),
	{
		needs: {},
		situations: [
			"keyed apart",
			"keyed alike",
			"negated relation",
			"negated query",
			"negated another query",
			"twice"
		] satisfies ReadonlyArray<Reached<Child>>,
		check: (_, k: Case<Child>) => (c) =>
			Effect.sync(() => {
				assert.equal(
					deliveredOf(c),
					excludes(c) ? "option" : "array",
					`${c}: an Option exactly where the two rules exclude each other`
				)
				k.note(c)
			}),
		oracle: {
			kind: "specification",
			name: "the rule restated: an Option exactly where the child's two rules read one row of a relation at its key fixing a field apart, or one reads a source the other negates at the parent's fields"
		},
		box: "a parent of R's keys and a child of two rules at its k: R keyed apart or alike by flag, S beside its negation, a query beside its negation or another query's, R twice",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/logical/absence.ts",
				original:
					'\t\treturn constants.length === 0 ? { kind: "node", node: read.id } : undefined\n',
				replacement: "\t\treturn undefined\n",
				why: "A query's rows no source an absence reads: ledger's endedBy, an end by time drawn from endedByTime beside the writer's ends where it holds none, an array, so the types' Option of it is refused (qti-pie FX-LEDGER)."
			}
		]
	}
)
