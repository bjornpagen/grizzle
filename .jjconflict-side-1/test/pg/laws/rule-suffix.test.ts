/**
 * A rule whose probe seeks a suffix it holds fixed reads by the B-tree on its text's suffix key (sql/suffix.ts, the
 * binding's suffix-key range, sql/bind.ts RangedKey, physical/indexes/coverage.ts KeyTerm `suffix`): edullm's Media type in miniature, the references that end with a
 * forbidden suffix (rule-suffix.fixtures.ts Ending), a check refusing one of kind 1. A forbidden suffix inserted is
 * judged by a probe of its side of news that reads Ref by the suffix it holds, the suffix test's subject Ref's target:
 * the judged read states the key's range in place of the test, and the installation holds the B-tree its request asks
 * for, so PostgreSQL seeks it where it read every reference.
 *
 * - **Locality:** each case draws 250 to 400 keys and one of them, and 600 to 900 keys more; each key a reference of
 *   kind 1 at `f<k>.x<k>` and one of kind 0 at `g<k>.z<k>`. Forbidding `.z<k>` is judged, lawful, in a transaction of
 *   its own rolled back, the judged statements over Forbidden's side of news explained while it holds the row: the rows
 *   they read, as EXPLAIN ANALYZE counts them, are the same beside every key as beside the first, and once SET
 *   CONSTRAINTS ALL IMMEDIATE has run the judge the transaction has read no relation whole, no sequential scan of any
 *   but the catalogs, as PostgreSQL counts them within the transaction (pg_stat_xact_all_tables), each statement run
 *   under its routine's advice, and the plan laws hold over those routines (test/support/advice.ts), the range the
 *   index condition of Ref's read. A probe that read every reference would read more rows beside more keys and scan
 *   Ref whole. The judge reads its log and each judged table's rows only at the tuple ids of its transaction's own
 *   rows, each read and each delete a TID scan its advice fixes, and the measurement reads the log only by the judge's own claim (test/support/judge.ts nettedValue),
 *   so the log is never scanned whole, which a read of one transaction's rows beside every other writer's would be.
 *   Every transaction grizzle sends is READ COMMITTED (test/support/advice.ts heldTransaction), which takes no
 *   predicate lock, so a scan's cost is its pages, never an SIRead lock.
 * - **Seek:** each case draws up to twelve targets and up to six suffixes, each a target's tail or drawn apart, over the
 *   code points the range turns on (the sentinel, the edges of UTF-8's sequences, U+D7FF and U+E000, the first astral
 *   code point, U+10FFFE and U+10FFFF): the range, as a judged read states it with the suffix a parameter, and the
 *   suffix test find exactly the references the host's endsWith does, and under the advice that reads Ref by the
 *   B-tree on the key the range is that Index Scan's index condition, never its filter.
 */
import { assert, defined } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { property, type Case, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import {
	footprintBeside,
	localityGen,
	RELATIONS,
	runSeek,
	type SeekFeature,
	seekGen,
	suffixTemplate
} from "#test/pg/laws/rule-suffix.fixtures.ts"
import { seatIn } from "#test/support/pg/fin/installed.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * Read the same rows beside hundreds more references, and no relation whole, when a suffix is forbidden.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const aForbiddenSuffixIsJudgedByASeekOfItsReferencesBesideAnyNumberOfOthersAndReadsNoRelationWhole =
	property.explore(localityGen, {
		needs: { fresh: Substrate.fresh(suffixTemplate) },
		situations: ["measured"] satisfies ReadonlyArray<Reached<"measured">>,
		check:
			({ fresh }, c: Case<"measured">) =>
			(l) =>
				fresh.pipe(
					Effect.flatMap((taken) =>
						Effect.provideService(
							Effect.gen(function* () {
								const seat = yield* seatIn(taken, RELATIONS, "rule_suffix")
								const where = Formatter.format(l)
								const before = yield* footprintBeside(seat, l.key, 1, l.before)
								const after = yield* footprintBeside(seat, l.key, l.before + 1, l.after)
								assert.ok(
									Arr.some(before.rows, (n) => n > 0),
									`${where}: a probe reads a reference`
								)
								assert.deepEqual(
									after.rows,
									before.rows,
									`${where}: each probe reads the same rows`
								)
								assert.deepEqual(
									[...before.wholes, ...after.wholes],
									[],
									`${where}: no relation read whole`
								)
								c.note("measured")
							}),
							Substrate,
							taken.substrate
						)
					),
					Effect.scoped
				),
		oracle: {
			kind: "universal",
			name: "invariance: the judge of a forbidden suffix reads the same rows, and no relation whole, whatever other references are stored"
		},
		show: Formatter.format,
		budget: { floor: 2, steered: 0 },
		kept: [
			{
				token: ReplayToken(
					"test/pg/laws/rule-suffix.test.ts#aForbiddenSuffixIsJudgedByASeekOfItsReferencesBesideAnyNumberOfOthersAndReadsNoRelationWhole:-:0.0.0"
				),
				reason:
					"the floor case that caught the harness reading the judge's log whole (test/support/judge.ts nettedValue's unadvised read of every row, a Seq Scan under a predicate lock on the whole relation), which held an SIRead lock on __judge_deltas the judge never takes, until the harness read the log by the judge's own claim under its advice",
				since: "2026-11-28"
			}
		],
		kills: [
			{
				file: "packages/engine/src/sql/advice.ts",
				original: "return [`TID_SCAN(",
				replacement: "return [`SEQ_SCAN(",
				why: "A read at tuple ids is advised whole: the judge's walk of its log and the read of its netted rows each scan the log whole, every other writer's captures with its own, so the transaction reads __judge_log whole."
			},
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original: "body: [deletedAtTids(table, variable(judgeNames.cleared))]",
				replacement:
					'body: [{ kind: "modify", statement: { kind: "delete", with: { kind: "none" }, table, alias: "r1", using: [], where: { kind: "equalsAny", expr: col("r1", "ctid"), array: variable(judgeNames.cleared), schema: undefined }, returning: [] } }]',
				why: "A judged table's clearing function deletes its rows by ctid = ANY of its tuple ids, which the binder reads as no TID condition, so it is bound and advised whole: every judge scans the table's rows whole, every other writer's with its own."
			},
			{
				file: "packages/engine/src/sql/suffix.ts",
				original:
					"\t\treturn origin !== undefined && suffixed.has(origin) ? suffixRange(test.text, test.suffix) : e\n",
				replacement: "\t\treturn e\n",
				why: "The suffix test read as it was lowered, right(target, char_length(suffix)) = suffix, which no index condition reads: the probe scans every reference, reads more rows beside more keys and Ref whole."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					'\treturn of?.table === alias ? { kind: "suffix", column: of.column } : undefined\n',
				replacement: "\treturn undefined\n",
				why: "The binding reads no range of a suffix key: the judged read of Ref is a scan its plan states and its advice forces, its suffix range a filter, so the probe reads every reference, more rows beside more keys, and Ref whole."
			},
			{
				file: "packages/engine/src/sql/suffix.ts",
				original: "\tconst test = suffixTestOf(heldTrue(e))\n",
				replacement: "\tconst test = suffixTestOf(e)\n",
				why: "A suffix test held equal to true is read as that equality: its range stands as `(range) = true`, one operand of an equality, which no index condition reads, so Ref is scanned at every probe."
			}
		]
	})

/**
 * Find exactly the references the suffix test finds through the B-tree on the key, over the code points the range
 * turns on.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const aSuffixKeysRangeFindsExactlyTheReferencesTheSuffixTestFindsThroughTheBTreeOnTheKey =
	property.explore(seekGen, {
		needs: { fresh: Substrate.fresh(suffixTemplate) },
		situations: [
			"a suffix some target ends with",
			"a suffix no target ends with",
			"an empty suffix",
			"a suffix of U+10FFFF alone",
			"an astral suffix"
		] satisfies ReadonlyArray<Reached<SeekFeature>>,
		check:
			({ fresh }, c: Case<SeekFeature>) =>
			(seek) =>
				fresh.pipe(
					Effect.flatMap((taken) =>
						Effect.provideService(
							Effect.gen(function* () {
								const seat = yield* seatIn(taken, RELATIONS, "rule_suffix")
								yield* runSeek(seat, defined(seek, "a seek case"), (f) => c.note(f))
							}),
							Substrate,
							taken.substrate
						)
					),
					Effect.scoped
				),
		oracle: {
			kind: "postgresql",
			name: "the suffix test, right(target, char_length(suffix)) = suffix, and the host's endsWith, over the stored references"
		},
		show: Formatter.format,
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/suffix.ts",
				original:
					'\tbinary("||", call("chr", [lit.int(1, types.integer)]), call("reverse", [text]))\n',
				replacement: '\tcall("reverse", [text])\n',
				why: "A key with no sentinel: a suffix of U+10FFFF alone has no text above its keys, and its bound, the empty prefix raised, is U+0001, below them, so PostgreSQL finds no reference that ends with it."
			}
		]
	})
