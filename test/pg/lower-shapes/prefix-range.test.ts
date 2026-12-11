/**
 * A key set whose keys are every key of a stored relation at a coarser prefix is read once a prefix, as a range: the
 * nodes a read holds of a document are every node of it, so the document's attributes, keyed by the node and a
 * predecessor, are one range of the attributes' key, read once and joined to the nodes in memory, where read at each
 * node's key the read descends the attributes' index once for each node. metis's sitting read its 34 served items'
 * 1,462 nodes and then their attributes, element types and namespaces at each node's key, 1,462 descents each, 7.9k
 * of its 12.7k pages (lower/optimize/cte-policy prefixOver, lower/shapes/region chainedSelect `keyset`, lower/shapes/attach pipelinedAttachment).
 * The range is sought at the values the read's restriction holds, the served document's package and path, as the nodes
 * are, and not at its key set's columns, which hold them too (lower/shapes/region siteEqualities).
 *
 * On PostgreSQL 19, a sitting's served documents beside others no sitting serves, each of a few nodes and then of a
 * hundred more, each node with its attributes.
 *
 * Oracle: a bound, the read descends the attributes' indexes at most once for each served document, however many
 * nodes each holds, in any pg_class state, under its advice and under none (a database without pg_plan_advice); and in one region, where the nodes and the attributes are sought, the
 * attributes sought at the package and path the nodes are, never at a key set's column, and read once a served
 * document with no key set: the served document fixes the whole prefix, so a key set of it holds one key, a CTE, an
 * Aggregate and a DISTINCT over every attribute read (lower/shapes/region keyedApart, onceSite).
 *
 * Features: the attributes in one region with the nodes, and attached to each node (metis's form); one document and
 * several; each pg_class state.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { property, ReplayToken } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type PrefixFeature,
	prefixGen,
	prefixRangeTemplate,
	runPrefixRange
} from "#test/pg/lower-shapes/prefix-range.fixtures.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** A sitting's content reads each served document's attributes once, however many nodes the document holds. */
export const aKeySetOfEveryKeyAtAPrefixIsReadOnceAPrefixAsARange = property.explore(prefixGen, {
	needs: { stored: Substrate.rolledBack(prefixRangeTemplate) },
	situations: [
		"in one region",
		"attached to each node",
		"one document",
		"several documents",
		"its tables never vacuumed",
		"its tables counted empty",
		"its tables analyzed",
		"its tables skewed",
		"its tables large"
	] satisfies ReadonlyArray<Reached<PrefixFeature>>,
	check:
		({ stored }, c) =>
		(drawn) =>
			Effect.gen(function* () {
				const { connection, value } = yield* stored
				yield* runPrefixRange(value.installed, connection, drawn, c)
			}),
	oracle: {
		kind: "universal",
		name: "bound: the read descends the attributes' indexes at most once for each served document, at a few nodes a document and at a hundred more, in any pg_class state; in one region it seeks the attributes at the package and path it seeks the nodes at, and holds no key set of them (no Aggregate or Unique); under its advice and under none"
	},
	kept: [
		{
			token: ReplayToken(
				"test/pg/lower-shapes/prefix-range.test.ts#aKeySetOfEveryKeyAtAPrefixIsReadOnceAPrefixAsARange:1ff.1:0.5.2.2.6.1o.0"
			),
			reason:
				"CHAIN-CROSS-APART's census, red at every main from cf90f02c to 26452216: six documents in one region, never vacuumed. The plan sought the attributes at (r13.package = r1.package) AND (r13.path = r1.path), the served document's, as it sought the nodes, but the oracle's plan-text match read a column only under a quoted alias (\"ATTRIBUTE\".package), as aliases were when it was written, so it read no equality of the bare r13 and reported the attributes sought at no package and no path. It reads a bare alias too",
			since: "2026-12-11"
		}
	],
	kills: [
		{
			file: "packages/engine/src/lower/optimize/cte-policy/index.ts",
			original: "\treturn properKeyPrefix(whole.base, whole.at) &&\n",
			replacement: "\treturn false &&\n",
			why: "No read is taken at a prefix its rows before hold whole: in one region and attached to each node alike, each node's attributes are read at the node's key, one descent of the attributes' index for each node of each served document."
		},
		{
			file: "packages/engine/src/lower/shapes/region/index.ts",
			original: "\treturn keys.filter((k) => !fixed.has(k))\n",
			replacement: "\treturn keys\n",
			why: "A key set keys the columns the restriction fixes: in one region the attributes are read at a key set of the served document's package and path, one key, its rows before it and the key set held as CTEs, an Aggregate and a DISTINCT over every attribute it reads."
		},
		{
			file: "packages/engine/src/lower/shapes/region/index.ts",
			original:
				'\t\tholding.ctes.add({ name, materialized: "MATERIALIZED", query: rows.item.query })\n\t\treturn {\n\t\t\t...rows,\n\t\t\titem: definedRefAs(definedCte(name, rows.columns, rows.item.query), rows.alias)\n\t\t}\n',
			replacement: "\t\tvoid name\n\t\treturn rows\n",
			why: "A once step's site is a LATERAL derived table, not a CTE: the region's term joining the attributes to each node's start is taken into its fence, so the attributes are sought again for each node, one descent each, past the bound of one a served document."
		}
	]
})
