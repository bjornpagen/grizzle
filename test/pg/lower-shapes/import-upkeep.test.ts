/**
 * A founded stored relation's upkeep is one INSERT of its definition read at the units the founding write wrote, each
 * read keyed by them, and removes nothing (analysis/theory/unit.ts FoundedForm): no stored row stands at a unit before
 * the write that founds it. Its definition reads every derivation it imports at those units (lower/shapes/share/keys.ts
 * KeyAnalysis, magic sets): the closed import a rule reads beside its region is computed at the region's keys, never
 * whole. And its region holds the units of the occurrences no witness proves (analysis/theory/unit.ts `proofsOf`): a
 * node a founding write gives Node opens a fact of Named joined to Node only beside a name the write gave Named, whose
 * rows lie within Node's, so the region reads the names' places alone. pantry's ForwardBranchRule's upkeep read its
 * targets, a closed import of the nodes of one kind, by a sequential scan of every package's nodes at each publish: 69
 * pages at 0 packages beside the published one, 399 at 20, 1,405 at 80 (UNITKEY's measurement on the QTI copy); and a
 * one-document publish ran 175 founded upkeeps' removals, 8,990 probes that found nothing, and StructureNode's and its
 * like's INSERTs probed Named at each of the document's 409 nodes, 818 probes each that found nothing (PUBLISHPERF on
 * qti-pie kb3-on-repin 796c77a3, grizzle ce3bc4fa). The bound, from first principles: a founding write's upkeep derives
 * its package's rows once, each read a seek of the written keys, O(n log N) for the package's n rows a definition's
 * region holds, however many packages the store holds, and no statement over a unit no stored row stands at.
 *
 * On PostgreSQL 19 (import-upkeep.fixtures.ts): a few packages or a few hundred, written and judged, the tables stood in
 * each pg_class state (test/support/advice.ts PgClassState), then one founded, and each upkeep explained over its deltas
 * under the advice it carries.
 *
 * Oracle: the bound, each founded upkeep one statement; Forward's reads at most four times the founded package's nodes,
 * Structure's at most twice its names, in every pg_class state, under no planner setting.
 *
 * Features: a founding beside a few packages and beside hundreds.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { property, ReplayToken } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type ImportUpkeepFeature,
	importUpkeepGen,
	importUpkeepTemplate,
	runImportUpkeep
} from "#test/pg/lower-shapes/import-upkeep.fixtures.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * A founding write's upkeep of a stored relation is one INSERT, reading a closed import at the founded package's nodes
 * alone and a join at the places of its names alone, however many packages stand beside it.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const anUpkeepReadsAClosedImportAtTheUnitsItsWriteWrote = property.explore(importUpkeepGen, {
	needs: { stored: Substrate.rolledBack(importUpkeepTemplate) },
	situations: ["beside a few packages", "beside hundreds of packages"] satisfies ReadonlyArray<
		Reached<ImportUpkeepFeature>
	>,
	check:
		({ stored }, c) =>
		(drawn) =>
			Effect.gen(function* () {
				const { connection, bare, value } = yield* stored
				yield* runImportUpkeep(value, connection, bare, drawn, c)
			}),
	oracle: {
		kind: "universal",
		name: "the bound: each founded upkeep is one statement, Forward's reading at most four times the founded package's nodes and Structure's at most twice its names, beside a few packages and a few hundred, under no planner setting"
	},
	kept: [
		{
			token: ReplayToken(
				"test/pg/lower-shapes/import-upkeep.test.ts#anUpkeepReadsAClosedImportAtTheUnitsItsWriteWrote:3.0:0.0.0.0"
			),
			reason:
				"A founding write beside 1,370 packages: the upkeep's DELETE of Forward's stale rows at their tuple ids, r1.ctid = ANY (ARRAY(...)), PostgreSQL planned as a Seq Scan of Forward's table filtered by the array, whose length it guesses, all 1,370 rows read against the bound of 12 (the founded package's 3 nodes) (SEALED-P4 at c112ddb3); a founded upkeep now removes nothing (PUBLISHPERF)",
			since: "2026-11-27"
		}
	],
	kills: [
		{
			file: "packages/engine/src/analysis/theory/upkeep.ts",
			original: '\t\t\treturn storedUpkeep(u.name, u.typed, u.facts, u.loc, "founded")\n',
			replacement: '\t\t\treturn storedUpkeep(u.name, u.typed, u.facts, u.loc, "unit")\n',
			why: "A founded upkeep kept by the unit form: each founding write's upkeep removes the stale rows at its units before it inserts, a second statement whose probes of the stored relation's key at every unit find nothing, pantry's 8,990 probes at a one-document publish."
		},
		{
			file: "packages/engine/src/analysis/theory/unit.ts",
			original:
				'\t\t\tif (side === "removed" ? closed || withdrawn.has(place) : proofs.has(place)) {\n',
			replacement:
				'\t\t\tif (side === "removed" ? closed || withdrawn.has(place) : reading.kind === "rule" && proofs.has(place)) {\n',
			why: "An upkeep's region reads the units of every occurrence a witness proves: Structure's reads the places of every node the founding write gave Node, Named probed at each, where the names' places alone hold its facts."
		},
		{
			file: "test/pg/lower-shapes/import-upkeep.fixtures.ts",
			original: '\t\t\tyield* bare.query("ROLLBACK TO SAVEPOINT the_founding", [])\n',
			replacement: "",
			why: "Forward's founded upkeep explained after Structure's in one savepoint: the judge statements Structure's explanation ran stand, Forward's INSERT among them, so Forward's is explained a second time over the same deltas, which the judge never runs, and its stored rows stand before it."
		},
		{
			file: "packages/engine/src/physical/ddl/rules.ts",
			original: '\t\t\tadditions: insertingRows(unitRows(form), "fresh")\n',
			replacement: '\t\t\tadditions: insertingRows(unitRows(form), "held")\n',
			why: "A founded upkeep's INSERT withholds each row by a probe of the stored relation's key, which at a fresh unit no stored row stands at finds nothing: Structure's upkeep reads 2 rows by 3 index descents, past twice the founded package's names."
		}
	]
})
