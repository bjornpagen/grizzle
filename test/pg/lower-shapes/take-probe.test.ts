/**
 * A take(k) has one form, the probe (lower/shapes/take takeShape): each parent's evaluation reads its input ORDER BY
 * the take's completed order LIMIT k, an index on the correlation columns then that order serving it by one descent and
 * k entries, once a distinct parent however many rows carry it (an attachment's child at each of its parent keys or
 * beside their set, which holds each once, lower/optimize/cte-policy attachmentRead; a take a rule binds of at most one
 * row at the key set of the parents its rows carry, joined back to the rows at each, lower/shapes/region keySetOf, and
 * one of more rows memoized at its rows' values, sql/ast.ts Lateral `perValue`), so n parents read n × (h + k + 1)
 * pages of an index of height h at most (each descent's h pages, at most one leaf more for its k entries, k heap pages
 * for its rows), whatever the relation's size. The form over every group at once (DISTINCT ON, row_number) and the
 * parent count that chose it are gone: choosing it needs the relation's size, a number no compile knows.
 *
 * On PostgreSQL 19, parents each with a few children more than k, a few read beside a few hundred no read reaches, or
 * a few, every one read, a fold's heads.
 *
 * An attachment's child is read once a parent key by construction, LATERAL at each row of its parent keys' set, which
 * holds each once (lower/shapes/attach pipelinedAttachment): a take of a fold too, attached to a fold's heads, its
 * level no condition of the keys and the take beside its LATERAL query's own, so nothing but a cache of PostgreSQL's (a
 * Memoize, a bet on its statistics and its cache's size) could stand between its keys and their takes, and none does.
 *
 * Oracle: a bound, the read's scans of the children read at most n × (h + k + 1) pages, n the distinct parents read, h
 * the probed index's height (pageinspect bt_metap), k the take; a count, each scan of the children runs n times, once a
 * take's evaluation; a plan shape, every take read under no Memoize but a rule's of k = 3; and a second implementation,
 * the bound read's rows PostgreSQL's own take LATERAL to each row of the parameter.
 *
 * Features: the take as an attachment's child, at each parent key and beside its parent keys, and bound to a relation
 * parameter's facts (`bind`); a take of a fold attached to a fold's heads; k = 1 and k = 3; one parent and several;
 * each parent carried by several rows of the parameter.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	type ProbeFeature,
	probeGen,
	runFoldedTake,
	runTakeProbe,
	type StoredFeature,
	storedGen,
	takeProbeTemplate
} from "#test/pg/lower-shapes/take-probe.fixtures.ts"
import { pgClassStates } from "#test/support/advice.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * A take read per parent reads at most n × (h + k + 1) pages: one descent of the index on its correlation columns and
 * its order for each distinct parent, however many rows carry it, and its k entries and rows; each scan of the children
 * runs once a distinct parent, under no Memoize but a rule's take of k = 3; a take bound to a relation parameter's rows
 * delivers each row beside its parent's k best children.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const aTakeReadsEachParentByOneDescentAndItsKRows = property.explore(probeGen, {
	needs: { stored: Substrate.rolledBack(takeProbeTemplate) },
	situations: [
		"an attachment's child at each parent key",
		"an attachment's child beside its parent keys",
		"bound to a relation parameter's facts",
		"k = 1",
		"k = 3",
		"one parent",
		"several parents",
		"each parent carried by several rows",
		...Arr.map(pgClassStates, (s) => `with every table ${s}` as const)
	] satisfies ReadonlyArray<Reached<ProbeFeature>>,
	check:
		({ stored }, c) =>
		(drawn) =>
			Effect.gen(function* () {
				const { connection, cluster, database, value } = yield* stored
				yield* runTakeProbe(value.installed, { connection, cluster, database }, drawn, c)
			}),
	oracle: {
		kind: "universal",
		name: "bound: the read's scans of the children read at most n × (h + k + 1) pages, n the distinct parents read, h the probed index's height, k the take, beside a few hundred parents no read reaches; each runs n times, under no Memoize but a rule's take of k = 3; the bound read's rows PostgreSQL's own take at each row"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/lower/shapes/take/index.ts",
			original: '\t\t\tlimit: orderedLimit("take seek", orderBy, cx.boundExpr(node.bound))\n',
			replacement: "\t\t\tlimit: undefined\n",
			why: "The take reads its every input row: each parent's probe reads all of its children, at least k + 2, each on a heap page of its own, past n × (h + k + 1)."
		},
		{
			file: "packages/engine/src/lower/conservative/context.ts",
			original:
				'\t\treturn lateral && this.#outerColumns(node).every((e) => hasCapability(e.type, "hashing"))\n\t\t\t? "perValue"\n\t\t\t: lateral\n',
			replacement: "\t\treturn lateral\n",
			why: "A correlated take is read again for each row before it: a parent carried by several rows of the parameter is probed once a row, its k entries and rows read as many times, past n × (h + k + 1) for n distinct parents."
		},
		{
			file: "packages/engine/src/lower/shapes/region/index.ts",
			original: "\treturn [...bound, ...correlated.values()]\n",
			replacement: "\treturn bound\n",
			why: "A rule's take of k = 1 keys no key set at the parent its correlation reads: fenced, it is read LATERAL once a value of each row's parent, a Memoize between the rows and their takes."
		},
		{
			file: "packages/engine/src/lower/shapes/region/index.ts",
			original:
				"\t\t\t...correlationOf(region, step.occurrence).flatMap((v) => (v === undefined ? [] : [v]))\n",
			replacement: "",
			why: "A rule's take of k = 1, which binds no column, holds one key for each evaluation of its region: read in place, fenced, once a value of each row's parent, a Memoize between the rows and their takes."
		},
		{
			file: "packages/engine/src/lower/shapes/region/index.ts",
			original: ": readAt(env, source, equalities, (node, at) => cx.sourceAs(node, at, true))",
			replacement:
				": readAt(env, source, equalities, (node, at) => cx.sourcePerValue(node, at, true))",
			why: "A key set's take is read LATERAL once a value of its key, though the key set holds each once: a Memoize between the keys and their takes."
		},
		{
			file: "packages/engine/src/lower/shapes/region/index.ts",
			original: "\t\t\tpending = keySet.keys.flatMap((k) =>\n",
			replacement: "\t\t\tpending = keySet.keys.slice(keySet.keys.length).flatMap((k) =>\n",
			why: "A key set's takes are joined back to no row: a rule's take of k = 1 delivers every row of the parameter beside every parent's best child, not its own parent's."
		},
		{
			file: "packages/engine/src/lower/conservative/keys.ts",
			original: '\tproof.kind === "proved"\n\t\t? provedCore("certified", targets, from, where)\n',
			replacement: '\ttrue\n\t\t? provedCore("certified", targets, from, where)\n',
			why: "A key set reads its rows as they are, unproved: the attachment's parent keys repeat a parent carried by several rows of the parameter, and its child's take is evaluated once a row, its scan of the children run past n times for n distinct parents."
		}
	]
})

/**
 * An attachment's take of a fold, attached to a fold's heads, is read once each parent key under no Memoize: each scan
 * of the children runs n times, n the parents read, and no cache stands between the keys and their takes.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const anAttachmentsTakeIsReadOnceAParentKeyUnderNoMemoize = property.explore(storedGen, {
	needs: { stored: Substrate.rolledBack(takeProbeTemplate) },
	situations: [
		"k = 1",
		"k = 3",
		"one parent",
		"several parents",
		...Arr.map(pgClassStates, (s) => `with every table ${s}` as const)
	] satisfies ReadonlyArray<Reached<StoredFeature>>,
	check:
		({ stored }, c) =>
		(drawn) =>
			Effect.gen(function* () {
				const { connection, value } = yield* stored
				yield* runFoldedTake(value.installed, connection, drawn, c)
			}),
	oracle: {
		kind: "universal",
		name: "a count and a plan shape: the read's scans of the children each run n times, n the parents read, under no Memoize"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/lower/conservative/context.ts",
			original: "\t\treturn this.#sourceOf(node, env, lateral, (query) => query)\n",
			replacement:
				"\t\treturn this.#sourceOf(node, env, this.#lateralOf(node, lateral), (query) => query)\n",
			why: "An attachment's child beside its parent keys is read LATERAL at their values as a rule's read is, once a value (perValue): PostgreSQL memoizes the fold's take, a Memoize between the keys and their takes, though each key is a fold's head, read once."
		}
	]
})
