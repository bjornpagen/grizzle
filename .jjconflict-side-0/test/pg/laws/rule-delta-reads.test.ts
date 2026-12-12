/**
 * A COMMIT's judge makes the selections a delta's reads take in one pass over the delta's rows for each column they fix,
 * however many rules select its rows, and each read reads the rows its selection admits, never the whole delta
 * (physical/ddl/deltas.ts selectionsMade, headed): a statement's conjuncts over a delta read's own columns and constants
 * move into the read's selection, an array its part makes once for every statement that reads it, the selections that
 * fix one column to two values or more made by one pass grouped by that column. So the rows a COMMIT's judge reads of a
 * delta grow with the rows each rule constrains and with the columns the rules fix, never with the rules times the
 * delta. edullm's giant pattern package's COMMIT read Node's delta whole for each of 92 statements that kept one kind's
 * nodes, 23.3 million rows, 23.3 s, and Attribute's for each of 134 that kept one name's, 31.6 million rows (s18 at
 * 39989d602). A stored relation's upkeep reads its deltas so too: each statement of it reads, of each delta, the rows its
 * conditions select, where edullm's upkeeps read Node's news whole, 7.1 s of their own time at a COMMIT (STORED-CONTENT,
 * g9mb).
 *
 * A delta two parts of the judge read is claimed from its captures' settings and netted once, in one statement of its
 * table's netting (physical/ddl/rules.ts addRules's nettings), and each part reads it off the netted setting the netting
 * sets: a COMMIT's nettings are the deltas it read, never the parts times the deltas, where each part claimed and netted
 * each delta it read again, a giant package's Node delta once at each of 11 strata.
 *
 * On PostgreSQL 19, over T, a document's rows each of a kind, three stored relations each of T's rows of one kind with a
 * check over it, Kept, U's rows of one kind, stored at the document's unit, and Paired, T's rows of kind 1 beside Kind1's
 * facts, a level up, so its upkeep's part, a stratum above, reads T's delta too (rule-delta-reads.fixtures.ts Paired):
 * each case writes up to 24 rows of each of the three judged kinds and of two kinds no rule reads, the same lawful rows
 * into U, and maybe one breaking row, in one transaction, and runs the judge.
 *
 * Oracle: PostgreSQL's statement statistics (pg_stat_statements, track all, in the case's database alone), each
 * statement that reads T's delta's rows counted with its calls: one netting where the write put a row of T, none where
 * it put none, though two parts read it; three passes over it past its captures' at most, each capture's lock ids of
 * its own rows, its netting, the first part's one pass grouped by kind and Paired's part's one selection; and each stored relation's rows: Kind1, Kind2 and Kind3 each a row of each of
 * T's rows of its kind, Paired one of each of T's rows of kind 1, Kept one of each of U's rows of the kept kind; a
 * breaking row is refused exactly where a rule reads its kind.
 *
 * Features: rows of a kind no rule reads in the delta, two judged kinds holding rows, a judged kind holding no row, a
 * breaking row of a judged kind refused and one of a kind no rule reads committed; an upkeep whose selection holds rows
 * beside rows it does not select, and one whose selection holds no written row.
 */
import { property, ReplayToken } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type DeltaReadsFeature,
	pairedTemplate,
	runWrites,
	writesGen
} from "#test/pg/laws/rule-delta-reads.fixtures.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * A COMMIT's judge nets a delta once, however many parts read it, passes over it once for the column its
 * selections fix, and each selection holds the rows it admits, never the whole delta.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const aCommitsJudgePassesOverADeltaOnceForTheColumnItsSelectionsFixAndEachSelectionHoldsTheRowsItAdmits =
	property.explore(writesGen, {
		needs: { selection: Substrate.fresh(pairedTemplate) },
		situations: [
			"rows of a kind no rule reads in the delta",
			"two judged kinds holding rows",
			"a judged kind holding no row",
			"a breaking row of a judged kind refused",
			"a breaking row of a kind no rule reads committed",
			"an upkeep whose selection holds rows beside rows it does not select",
			"an upkeep whose selection holds no written row"
		] satisfies ReadonlyArray<DeltaReadsFeature>,
		check:
			({ selection }, c) =>
			(drawn) =>
				Effect.gen(function* () {
					const installed = yield* selection
					yield* runWrites(installed, drawn, c)
				}),
		oracle: {
			kind: "postgresql",
			name: "the case database's statement statistics, each statement reading T's delta's rows with its calls: one netting though two parts read it, three passes past the captures' lock ids at most, the netting, one grouped by kind and Paired's selection; and each stored relation's rows, Kind1 to Kind3 each T's rows of its kind, Paired T's of kind 1, Kept U's rows of the kept kind; a breaking row refused exactly where a rule reads its kind"
		},
		kept: [
			{
				token: ReplayToken(
					"test/pg/laws/rule-delta-reads.test.ts#aCommitsJudgePassesOverADeltaOnceForTheColumnItsSelectionsFixAndEachSelectionHoldsTheRowsItAdmits:7f.0:0.0.0.0.1.0"
				),
				reason:
					"one row of a kind no rule reads: since 6184c708 T's netting claimed its captures' rows into its variable in a statement of its own and netted the variable in the next, five passes over T's delta where one capture's lock ids, the netting, the grouped pass and Paired's selection are four; the netting now reads the captured rows itself (deltas.ts CapturedRows)",
				since: "2026-12-11"
			}
		],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original:
					'\t\t\treturn side.side === "added"\n\t\t\t\t? netted(b.schema, t.relation, side, capturedAt(weights))\n',
				replacement:
					'\t\t\treturn side.side === "added"\n\t\t\t\t? { kind: "if", branches: [{ condition: lit.bool(true), body: [capturedRows(b.schema, side.delta, capturedAt(weights)), netted(b.schema, t.relation, side, { from: [{ kind: "function", call: call("unnest", [{ kind: "plVar", name: side.delta.name }]), alias: "r1", columns: { kind: "named", names: [], ordinality: false }, lateral: false, rows: "operand" }], where: lit.bool(true) })] }], else: [] }\n',
				why: "The netting claims T's news into its variable in a statement of its own and nets the variable in the next, two passes over the rows one statement reads: five passes over T's delta past a capture's one; the property fails."
			},
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original:
					"\t\t...(isNonEmpty(markedDue) ? [eachTag(variable(judgeNames.walked), markedDue)] : [])\n",
				replacement:
					"\t\t...(isNonEmpty(markedDue) ? [eachTag(variable(judgeNames.tags), markedDue)] : [])\n",
				why: "Each walk dispatches every tag the judge walked, its own and every earlier walk's, so T's netting runs again after each stratum whose upkeeps write a judged table, netting T's delta again at each: more than one netting of T's delta; the property fails."
			},
			{
				file: "packages/engine/src/physical/ddl/deltas.ts",
				original:
					"\tconst grouped = [...families.values()].filter((members) => valuesOf(members).size >= 2)",
				replacement:
					"\tconst grouped = [...families.values()].filter((members) => valuesOf(members).size >= 99)",
				why: "Each selection is a pass of its own over T's delta, each of the three rules' reading every row the write put, as each of the giant package's 92 statements over Node did: five passes over the delta past its captures'; the property fails."
			},
			{
				file: "packages/engine/src/physical/ddl/deltas.ts",
				original:
					'\t\t\t\t\t\t[isIn(col("r1", column), [first0.values[0], ...ws.map((w) => w.values[0])])]\n',
				replacement: "\t\t\t\t\t\t[]\n",
				why: "The grouped pass groups every row, so a row of a kind no rule reads makes a group no WHEN of the CASE lists, and its CASE_NOT_FOUND refuses a lawful write; the property fails."
			}
		]
	})
