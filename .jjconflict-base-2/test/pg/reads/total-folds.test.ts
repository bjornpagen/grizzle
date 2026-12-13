/**
 * A count or a sum of an attachment's child rows at its parent's key is total (ir/rel.ts FoldOver): on PostgreSQL 19,
 * one row at every parent, delivered as the bare child, its identity where the parent has no child row: a count 0, a
 * sum of integers 0, of amounts 0 minor units and of floats -0, IEEE 754's sum of none. Each read's child folds C at
 * the parent's k: a count, a count under a filter, a sum of each, a count beside a sum, a count beside the parent's k,
 * a count beside a closed relation of no row, an input proved empty, and one under a filter beside the parent's k; a
 * count beside the parent's k under a filter on that k (equal to 2, at least 2), which a parent fails, its count 0; and,
 * stated an array, a union of two such counts, each beside its arm's literal, whose arm over the empty input is still
 * one row; and the same rows in D, keyed by i before k, a count, two sums and a count beside the parent's k, each a fold
 * no key prefix binds at k, so every k's group is derived at once and joined to the parents, each parent with none given
 * the identities (lower/shapes/attach pipelinedAttachment `whole`).
 *
 * - Property: every read delivers exactly the model's parents, each with exactly the model's one child.
 * - Oracle: the folds restated over the facts on the host, each parent's rows of C at its k, none its identities.
 * - Features: a parent with no child row, one with several, one whose rows the filter drops, and a child of no parent.
 */

import { defined, unorderedEqual } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Record as Rec } from "effect"
import type { CallDeadline } from "#adapter/deadline.ts"
import { Db } from "#adapter/public/db.ts"
import type { CallError } from "#compiler/live/index.ts"
import { Money } from "#compiler/public/fields.ts"
import {
	type Delivered,
	expected,
	factsGen,
	featuresOf,
	type Read,
	reads,
	storedOf,
	type TotalFeature,
	TotalFolds,
	totalInstall,
	totalTemplate
} from "#test/pg/reads/total-folds.fixtures.ts"
import { listedRows } from "#test/support/calls.ts"
import { bounded } from "#test/support/deadline.ts"
import { openedIn } from "#test/support/pg/reads/support.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"
import { withLayer } from "#test/support/with-layer.ts"

/** A delivered cell as text: an amount its minor units, a float -0 apart from 0, any other value as it prints. */
const cellText = (cell: unknown): string =>
	cell instanceof Money
		? String(cell.minorUnits)
		: typeof cell === "number" && Object.is(cell, -0)
			? "-0"
			: String(cell)

/** The head fields a read's child may deliver. */
const childFields = ["k", "n", "s"] as const

/** A delivered child record's cells: each head field it holds, by its name. */
const cellsOf = (child: unknown): Readonly<Record<string, unknown>> =>
	typeof child === "object" && child !== null
		? Rec.fromEntries(
				Arr.flatMap(childFields, (f) =>
					Reflect.has(child, f) ? [[f, Reflect.get(child, f)] as const] : []
				)
			)
		: {}

/** A field of an array's element. */
const fieldOf = (e: unknown, name: string): unknown =>
	typeof e === "object" && e !== null ? Reflect.get(e, name) : undefined

/**
 * A delivered parent: its k, and its child's cells as text: the bare record its "one" delivery states, or an array's
 * elements, each its count by its arm.
 */
const deliveredOf = (row: Readonly<Record<string, unknown>>): readonly [number, Delivered] => {
	const child = row["n"]
	return [
		Number(row["k"]),
		Arr.isArray(child)
			? Rec.fromEntries(
					Arr.map(
						child,
						(e: unknown) => [cellText(fieldOf(e, "arm")), cellText(fieldOf(e, "n"))] as const
					)
				)
			: Rec.map(cellsOf(child), cellText)
	]
}

/** A count or a sum of each parent's child rows is one child at every parent, its identity where the parent has none. */
export const aCountOrASumOfEachParentsChildRowsIsOneChildAtEveryParentItsIdentityWhereTheParentHasNone =
	property.explore(factsGen, {
		needs: { fixture: Substrate.fresh(totalTemplate) },
		situations: [
			"a parent with no child row",
			"a parent with several child rows",
			"a parent whose rows the filter drops",
			"a child of no parent"
		] satisfies ReadonlyArray<Reached<TotalFeature>>,
		check:
			({ fixture }, c: Case<TotalFeature>) =>
			(facts) =>
				Effect.flatMap(fixture, (taken) =>
					Effect.provideService(
						Effect.gen(function* () {
							const o = yield* openedIn(
								TotalFolds,
								{
									P: Arr.map(facts.parents, (k) => ({ k })),
									C: Arr.map(facts.children, storedOf),
									D: Arr.map(facts.children, storedOf)
								},
								totalInstall,
								taken
							)
							return yield* Effect.gen(function* () {
								const db = yield* Db.open(o.served.login.roles.app, {})
								/** A read's rows, each a record whatever the read: every read delivers a parent and its child. */
								const rowsOf = (
									read: Read
								): Effect.Effect<
									Iterable<Readonly<Record<string, unknown>>>,
									CallError<never>,
									CallDeadline
								> => defined(db.workload[read], `the read ${read}`).once()
								for (const read of reads) {
									const rows = yield* listedRows(rowsOf(read))
									unorderedEqual(
										Arr.map(rows, deliveredOf),
										expected(read, facts),
										`${read}: each parent with its one child, over ${Formatter.format(facts)}`
									)
								}
								c.noteAll(featuresOf(facts))
							}).pipe(Effect.scoped, withLayer(o.served.layer))
						}).pipe(Effect.scoped),
						Substrate,
						taken.substrate
					)
				).pipe(bounded),
		oracle: {
			kind: "specification",
			name: "the folds restated over the facts on the host: each parent's rows of C at its k, none its identities"
		},
		kept: [
			{
				token: ReplayToken(
					"test/pg/reads/total-folds.test.ts#aCountOrASumOfEachParentsChildRowsIsOneChildAtEveryParentItsIdentityWhereTheParentHasNone:f.0:3.0"
				),
				reason:
					"emptiedFiltered, a count of C's rows beside None's under x >= 1 beside the parent's k: the simplifier replaced the region under the filter by a closed relation of no row, and the total fold read its k from it, no longer the parent's, beside its count with no GROUP BY, which PostgreSQL refused (42803); red at main cc1e8bac, where a total fold read its keys off its input region's correlated variables",
				since: "2026-12-10"
			}
		],
		kills: [
			{
				file: "packages/engine/src/lower/conservative/group/index.ts",
				original: '\t\tcase "total":\n\t\t\treturn { rows: "oneRow", groupBy: [] }\n',
				replacement:
					'\t\tcase "total":\n\t\t\treturn { rows: "grouped", groupBy: node.keys.map((k) => columnIn(read.keys, k)) }\n',
				why: "A total fold grouped by its keys (groupingOf) is a row only where its input has one: a parent with no child row has none, where its one child is delivered."
			},
			{
				file: "packages/engine/src/lower/conservative/group/index.ts",
				original: '\t\t? { kind: "coalesce", args: [value, foldIdentity(cx, node, column)] }\n',
				replacement: "\t\t? value\n",
				why: "A total fold's sum over no row is NULL without its identity (foldedValue): a parent with no child row delivers no sum of x, of f or of m."
			},
			{
				file: "packages/engine/src/ir/rel.ts",
				original: '\t\t\treturn n.over.kind === "total" ? free : every([n.input])\n',
				replacement: "\t\t\treturn every([n.input])\n",
				why: "A total fold over an input proved empty is emptied with it (emptiedBy): the united read's second rule, a count of C's rows beside None's, 0 at every parent, is an arm the union drops."
			},
			{
				file: "packages/engine/src/lower/conservative/group/index.ts",
				original: "\t\t\tkeys: new Map(keys.map((k) => [k.column, k.value])),\n",
				replacement: "\t\t\tkeys: input.map,\n",
				why: "A total fold's keys read from its input, not their outer values (GroupRead keys): its select reads the child's k beside its count with no GROUP BY, which PostgreSQL refuses (42803)."
			},
			{
				file: "packages/engine/src/ir/rel.ts",
				original:
					'\t\t: n.kind === "Group" && n.over.kind === "total"\n\t\t\t? n.over.keys\n\t\t\t: []\n',
				replacement: "\t\t: []\n",
				why: "A total fold's keys no correlation of it (correlationOf): its outer values read the parent from a scope the DAG's scope rule does not give it, and no key is fixed at an evaluation, so every attachment proves an array."
			},
			{
				file: "packages/engine/src/logical/props.ts",
				original:
					'\t\t\t\t\t\t\tinput.card === "one" || (reading.kind === "Group" && reading.over.kind === "total"),\n',
				replacement: '\t\t\t\t\t\t\tinput.card === "one",\n',
				why: "A total fold is no row per evaluation the analysis proves: every attachment proves an array, which each read's stated one is refused under."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\t\t\t!aggregatesAll(b) &&\n",
				replacement: '\t\t\t\t!b.targets.some((t) => overRowsOf(t.expr) === "aggregate") &&\n',
				why: "An arm aggregating under a coalesce is proved empty by its empty input (emptyArm): the count beside None's, coalesce(sum(...), 0) over no row, loses its part, and every parent its one child."
			},
			{
				file: "packages/engine/src/lower/shapes/attach/index.ts",
				original:
					'\t\tquery: namedQuery(select(unionAll("disjoint", [found, missing])), filledColumns)\n',
				replacement:
					'\t\tquery: namedQuery(select(unionAll("disjoint", [found])), filledColumns)\n',
				why: "A total fold derived whole is its groups alone (filledGroups): a parent with no group of D has no child, where its one child is its identities."
			},
			{
				file: "packages/engine/src/lower/shapes/attach/index.ts",
				original:
					"\t\t\t\t\t\t\t\t\ttotal.keys.map((k) => ({ column: k.column, value: columnIn(keys.map, k.parent) }))\n",
				replacement: "\t\t\t\t\t\t\t\t\t[]\n",
				why: "A total fold derived whole gives its identities at a parent key whatever groups there are (filledGroups): no parent key is missing once a group stands, so every parent with a group of D gets its identities too, or none does."
			},
			{
				file: "packages/engine/src/lower/shapes/attach/index.ts",
				original:
					"\t\t\t\t\t\tparent === undefined ? foldIdentity(cx, total.fold, h) : columnIn(missingKeys, parent)\n",
				replacement:
					"\t\t\t\t\t\tparent === undefined ? lit.int(1, types.integer) : columnIn(missingKeys, parent)\n",
				why: "A total fold derived whole gives a parent with no group a value other than its identity (filledGroups): its count of D is 1 there, where it is 0."
			},
			{
				file: "packages/engine/src/ir/monoid.ts",
				original: '\t\t\treturn [{ kind: "floatSpecial", value: "-0" }]\n',
				replacement: "\t\t\treturn []\n",
				why: "A float's sum with no identity is no total fold: its child is proved an array, which the read of f's sum, stated one, is refused under."
			}
		]
	})
