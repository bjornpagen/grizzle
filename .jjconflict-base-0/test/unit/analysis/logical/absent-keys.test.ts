/**
 * A union whose one arm's rows an anti-join kept of a complete read of a source, at columns the other arm draws from
 * one row of that source, is keyed by those columns (logical/props.ts unionProps, ir/keys.ts AbsentSeparation;
 * logical/absence.ts): every row of the drawing arm agrees there with a row of the source, every row of the other with
 * none, so no row of one agrees with a row of the other. A source is a stored relation's rows fixing the fields its
 * read fixes to literals, or one node's rows, a query. qti-pie's TestTally is the shape: each pull's count of its tests,
 * beside 0 at each pull none of whose tests stands, keyed by the pull, so it is stored by its count's form
 * (analysis/theory/upkeep.ts countedOf); and ledger's endedBy, an end by time drawn from the query endedByTime beside
 * the writer's ends where it holds none.
 *
 * The box (absent-keys.fixtures.ts), exhausted, over the work model: a count of tasks by account, of every task, of the
 * tasks of one kind by a filter or by a constant of the match, of AutomaticTask's tasks by their task, or of the rows of
 * a query of Task's accounts; beside each account the anti-join of a whole read of Task finds no task at, the same under
 * a projection, of the tasks of one kind alone, of AutomaticTask, of that query, or of its row at one account; either arm
 * first.
 *
 * Oracle: the rule restated (absent-keys.fixtures.ts keyedByAccount), a specification: keyed by the account exactly
 * where the anti-join reads every row of the relation the count draws its account from, at that field, any of its rows
 * counted; else keyed by its whole heading alone. Every proof the analysis gives passes the key kernel (test/support/keys/kernel.ts), which
 * reads the arms' nodes itself; each forgery of its absent separation, the drawing arm swapped or the relation renamed,
 * the kernel refuses; and every node's properties decide as the reference's (test/support/reference-props), each
 * reading its own properties of its inputs.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Order } from "effect"
import { analyzeLogical, checkerEvidence, everyNode } from "#compiler/logical/annotate.ts"
import { succeeded } from "#test/support/assert.ts"
import { KeyKernel } from "#test/support/keys/kernel.ts"
import { validateDag } from "#test/support/oracle/dag-validate.ts"
import {
	type AbsentCase,
	type AbsentFeature,
	absentCaseGen,
	absentDag,
	forgedAbsences,
	keyedByAccount
} from "#test/unit/analysis/logical/absent-keys.fixtures.ts"
import { agreeOn } from "#test/unit/analysis/logical/props-oracle.fixtures.ts"

/** A union whose arms an absence tells apart at columns is keyed by them, and by nothing narrower where none does. */
export const aUnionWhoseArmsAnAbsenceTellsApartIsKeyedByTheColumnsItTellsThemApartAt =
	property.exhaust(finite(absentCaseGen), {
		needs: {},
		situations: [
			"whole right",
			"projected right",
			"filtered right",
			"other right",
			"twice right",
			"query right",
			"one account right",
			"tasks drawn",
			"kind drawn",
			"own drawn",
			"automatic drawn",
			"fixed drawn",
			"query drawn",
			"keyed by the account",
			"keyed by its whole heading"
		] satisfies ReadonlyArray<Reached<AbsentFeature>>,
		check: (_, c: Case<AbsentFeature>) => (drawn) =>
			Effect.sync(() => {
				const { q, union } = absentDag(drawn)
				const what = Formatter.format(drawn)
				const analysis = succeeded(analyzeLogical(q.build(union).dag, checkerEvidence, everyNode))
				validateDag(analysis.dag)
				const props = analysis.props.get(union)
				assert.ok(props !== undefined, "the union's properties, kept")
				const keys = Arr.map(props.keys, (k) => Arr.join(Arr.sort([...k.key], Order.String), ","))
				const keyed = keyedByAccount(drawn)
				assert.deepEqual(
					keys,
					[keyed ? "account" : "account,n"],
					`${what}: the union's one key, its account where an absence tells its arms apart, its whole heading else`
				)
				const kernel = new KeyKernel(analysis.dag, { keyedViews: false })
				const node = analysis.of(union).node
				/** The union of the case `other` and its kernel, where the case's proof is held to it. */
				const elsewhere = (other: AbsentCase) => {
					const built = absentDag(other)
					const there = succeeded(
						analyzeLogical(built.q.build(built.union).dag, checkerEvidence, everyNode)
					)
					return {
						kernel: new KeyKernel(there.dag, { keyedViews: false }),
						node: there.of(built.union).node
					}
				}
				for (const proof of props.keys) {
					assert.deepEqual(
						kernel.check(proof, node),
						[],
						`${what}: the key kernel accepts the union's key`
					)
					for (const forged of forgedAbsences(proof)) {
						assert.ok(
							kernel.check(forged, node).length > 0,
							`${what}: the key kernel refuses a forged absent separation`
						)
					}
					if (keyed) {
						for (const other of [
							{ ...drawn, right: drawn.right === "filtered" ? "whole" : "filtered" },
							{ ...drawn, drawing: drawn.drawing === "automatic" ? "tasks" : "automatic" }
						] satisfies ReadonlyArray<AbsentCase>) {
							const there = elsewhere(other)
							assert.ok(
								there.kernel.check(proof, there.node).length > 0,
								`${what}: the key kernel refuses its absent separation held to ${Formatter.format(other)}, whose arms it does not tell apart`
							)
						}
					}
				}
				agreeOn(analysis.dag, false, () => undefined)
				c.note(`${drawn.right} right`)
				c.note(`${drawn.drawing} drawn`)
				c.note(keyed ? "keyed by the account" : "keyed by its whole heading")
			}),
		oracle: {
			kind: "specification",
			name: "logical/props.ts unionProps: keyed by the columns an absence tells the arms apart at, where one arm's anti-join reads every row of the source the other draws them from; the key kernel and the reference props agree"
		},
		box: "a count of tasks by account (every task, one kind's by a filter or a constant, AutomaticTask's, or a query of Task's accounts) beside the accounts an anti-join of Task (whole, projected, one kind's, paired at two of its fields), of AutomaticTask, of that query or of its row at one account finds none at, either arm first",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/logical/props.ts",
				original: "\t\t\t\tabsentSeparation(at, i, j, a, b) ??\n",
				replacement: "",
				why: "A union told apart by literals alone: qti-pie's TestTally, each pull's count of its tests beside 0 at each pull with none, keyed by its whole heading, so its count is no key of its rows and it stays live, recounted at every close."
			},
			{
				file: "packages/engine/src/logical/absence.ts",
				original: "\t\t\t\t? appendNonEmpty(at, { column, fields: [field] })\n",
				replacement:
					"\t\t\t\t? appendNonEmpty(at, { column, fields: [field] })\n\t\t\t\t: true\n\t\t\t\t? appendNonEmpty(at, { column, fields: [field] })\n",
				why: "An anti-join pairing one left column with two fields states the column twice, a separation of repeated columns no key proof's shape admits (test/unit/check/meaning's form-directed population, seeds 0xd0bea05c and 0x24eb1f1f: an absent separation's columns, \"Bool\" repeating)."
			},
			{
				file: "packages/engine/src/logical/props.ts",
				original:
					"\t\t\t\tread.relation === source.relation &&\n\t\t\t\tsource.fixed.every((f) =>\n",
				replacement: "\t\t\t\tread.relation === source.relation &&\n\t\t\t\t[].every((f) =>\n",
				why: "A read of some of a relation's rows taken as a read of all of them: an anti-join of the tasks of one kind tells the counts of every task apart, and an account with tasks of another kind alone stands in both arms, twice under its claimed key."
			},
			{
				file: "packages/engine/src/logical/absence.ts",
				original:
					'\t\treturn constants.length === 0 ? { kind: "node", node: read.id } : undefined\n',
				replacement: '\t\treturn { kind: "node", node: read.id }\n',
				why: "Some of a query's rows taken as all of them: an anti-join of the query of Task's accounts at one account alone tells a count of its rows apart where it reads none of the rest."
			},
			{
				file: "test/support/reference-props/props.ts",
				original:
					"\t\t\t\tseparation(cs, i, j, a, b) ??\n\t\t\t\tabsentSeparation(cs, i, j, a, b) ??\n",
				replacement: "\t\t\t\tseparation(cs, i, j, a, b) ??\n",
				why: "The reference tells a union's arms apart by literals alone: it keys qti-pie's TestTally by its whole heading where the analysis keys it by the pull, and the two decide apart."
			},
			{
				file: "test/support/keys/kernel.ts",
				original: "\t\t...(excludedAt(excluder, s.source, at)\n",
				replacement: "\t\t...(true\n",
				why: "The kernel takes an absent separation's word for which arm's rows the relation holds none of: a separation naming the drawing arm as the excluding one passes."
			},
			{
				file: "test/support/keys/kernel.ts",
				original: "\t\t...(drawnFrom(drawer, s.source, at)\n",
				replacement: "\t\t...(true\n",
				why: "The kernel takes an absent separation's word for which arm draws its columns from the relation: a count of AutomaticTask's tasks beside the accounts no task stands at passes as told apart, though an automatic task's account may hold no task of Task."
			}
		]
	})
