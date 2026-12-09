/**
 * A stored count is kept by its count's form (analysis/theory/upkeep.ts countedOf, CountedForm; physical/ddl/rules.ts
 * upkeepBlock): each group's stored count moved by the rows a write added and removed there, its group inserted where
 * the write gave it its first row, held at zero where its zero arm's relation holds a row of it, and deleted where its
 * last row and its zero arm's row are gone, so its upkeep reads each written row once and its group's one stored row,
 * never a recount of the group. The judge reads what a write removed as the rows the transaction found and left absent
 * (physical/ddl/deltas.ts nettedRemoved), a row it put and took again, or took and put back, no removal, so a count
 * taken down by such a row stays its rows' count.
 *
 * The box (counted.fixtures.ts): pulls and their tests, open, each test of a kind, in the pull's unit; TestTally, each
 * pull's count of its tests beside 0 at each pull none of whose tests stands, qti-pie's TestTally, its arms telling the
 * pulls apart (ir/keys.ts AbsentSeparation), at the pull's own unit; KindTally, each pull's count of its tests of each
 * kind, at (store, source, kind), a re-kinded test moving from one group to another; KindOneTally, each pull's count of
 * its tests of kind 1, a constant its match binds; LaterTally, of its tests numbered 2 or more, a condition its rule
 * states; KindZeroTally, of its tests of kind 0 at the kind 0 its head fixes.
 *
 * The equality leg: a drawn sequence of transactions of the owner's direct SQL over two pulls of three tests and two
 * kinds, each putting, taking or re-kinding a test, or putting or taking a pull, each committed before the next. The
 * oracle is PostgreSQL's: after each COMMIT, in one read-only snapshot, each count's stored rows and its definition's,
 * the definition evaluated by the conservative lowering, which relies on no evidence (oracle/harness.ts); and each
 * stored row whose count the transaction left as it was stands at the tuple id it stood at, never written again.
 *
 * The budget leg: pull (1, 1) with four or eight tests beside 2,048 other pulls of one test each and 2,048 of none, and
 * a write of one or three rows: tests put in the pull, taken from it, the one test of other pulls taken, holding them at
 * zero, or pulls of no test taken; the counts' upkeeps' work at its COMMIT measured, then sixteen or sixty-four tests
 * added to the pull and the work measured again. The oracle is a bound and invariance, by counted rows, never a clock
 * (bench/harness/explain.ts readWork): each statement does the same work beside few tests of the pull and beside many,
 * and at most three rows of work for each row the write wrote. */

import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type BudgetFeature,
	budgetGen,
	budgetRun,
	budgetTemplate,
	type EqualFeature,
	equalGen,
	equalRun,
	equalTemplate
} from "#test/pg/derived/counted.fixtures.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"

/** A stored count holds its definition's counts after every COMMIT, whatever its tests gained, lost or moved. */
export const aStoredCountEqualsItsLiveCountAfterEveryCommitOfEveryWriteOfItsGroups =
	property.explore(equalGen, {
		needs: { counted: Substrate.fresh(equalTemplate) },
		situations: [
			"wrote put",
			"wrote take",
			"wrote rekind",
			"wrote pull",
			"wrote unpull",
			"a pull emptied",
			"a pull held at zero",
			"a pull taken at zero",
			"a test moved to another kind",
			"one test written twice in a transaction"
		] satisfies ReadonlyArray<Reached<EqualFeature>>,
		check:
			({ counted }, c) =>
			(drawn) =>
				Effect.flatMap(counted, ({ substrate, value }) =>
					equalRun(drawn, value, c).pipe(Effect.scoped, Effect.provideService(Substrate, substrate))
				),
		oracle: {
			kind: "postgresql",
			name: "PostgreSQL's: each count's stored rows and its definition's, evaluated by the conservative lowering, in one read-only snapshot after each COMMIT, and each stored row a COMMIT left as it was at its tuple id"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original:
					'\t\t\t\t\t\t\ttargetAs(sign === "+" ? n : { kind: "negate", expr: n }, changeColumn)\n',
				replacement: "\t\t\t\t\t\t\ttargetAs(n, changeColumn)\n",
				why: "A group's removed rows added to its change: a pull whose test was taken counts it twice."
			},
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original: '\t\t\t\t\t\t\t\t\t\t? binary("+", col("r1", count), changed)\n',
				replacement: "\t\t\t\t\t\t\t\t\t\t? changed\n",
				why: "A group's count overwritten by its change: a pull of two tests given a third counts one."
			},
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original: '\t\t\t\t\t\tgt(col("r1", count), lit.int(0, types.bigint))\n',
				replacement: "\t\t\t\t\t\tundefined\n",
				why: "Every group the change took put back, those it left at zero too: a pull whose last test of a kind was taken still counts zero at the kind, where KindTally's definition holds no row."
			},
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original: "\t\t\t\t\t\t\t\teq(col(heldAlias, count), lit.int(0, types.bigint))\n",
				replacement: "\t\t\t\t\t\t\t\teq(col(heldAlias, count), lit.int(1, types.bigint))\n",
				why: "The groups the zero arm lost deleted at one, those at zero kept: a pull of no test taken still counts zero, and a pull of one test taken loses the count its test still gives."
			},
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original: '\t\t\t\thaving: binary("<>", sum, lit.int(0, types.bigint))\n',
				replacement: "\t\t\t\thaving: undefined\n",
				why: "A group whose rows a write left as many as they were written again: a re-kinded test rewrites its pull's TestTally row at the count it held, a change every watch of the pull hears."
			},
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original:
					'\t\t\t\t\t\t\t.filter((side) => side.side === "removed" && nettable(t.relation, news, side))\n',
				replacement: '\t\t\t\t\t\t\t.filter((side) => side.side === "removed" && false)\n',
				why: "Olds read as every row a statement found: a test put and taken in one transaction is taken from its pull's count, which it never added to, and a test put and re-kinded moves out of a kind it never stood in."
			},
			{
				file: "packages/engine/src/analysis/theory/upkeep.ts",
				original: "\t\t...rule,\n\t\tvars: [\n",
				replacement: "\t\t...rule,\n\t\twhere: [],\n\t\tvars: [\n",
				why: "A count's condition read at no written row: LaterTally counts every test a write puts or takes, test 1 among them."
			},
			{
				file: "packages/engine/src/analysis/theory/upkeep.ts",
				original: "\t\t\t\t...m.bindings,\n",
				replacement:
					'\t\t\t\t...Object.fromEntries(Object.entries(m.bindings).filter(([, e]) => e.kind === "var")),\n',
				why: "A count's bound constant read at no written row: KindOneTally counts a test of every kind a write puts or takes."
			},
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original: "\t\t\t\t\t...(zeros === undefined ? [] : insertingRows(zeros))\n",
				replacement: "",
				why: "No group the zero arm gains inserted: a pull put with no test holds no count where its definition gives 0."
			},
			{
				file: "packages/engine/src/analysis/theory/upkeep.ts",
				original: "\t\t...(removes(holder)\n",
				replacement: "\t\t...(false\n",
				why: "No group the zero arm gains by a test's removal inserted at zero: a pull whose last test was taken holds no count where its definition gives 0."
			},
			{
				file: "packages/engine/src/analysis/theory/upkeep.ts",
				original: "\t\t\t\t\t\twhere: [zeroHeld(z)]\n",
				replacement: "\t\t\t\t\t\twhere: []\n",
				why: "Each group of a test taken inserted at zero though no pull stands there: a test put with no pull and taken again leaves a count of 0 its definition never derives."
			},
			{
				file: "packages/engine/src/analysis/theory/upkeep.ts",
				original:
					"\t\t\tzero === undefined || !removes(zero.relation) ? undefined : queryOf([lost(zero)], u.loc)\n",
				replacement: "\t\t\tundefined\n",
				why: "No group a removal of the zero arm's row left empty deleted: a pull of no test taken still holds a count of 0 its definition no longer derives."
			},
			{
				file: "packages/engine/src/analysis/theory/upkeep.ts",
				original:
					'\t\tremoved: removes(holder) ? queryOf([over(counting, holder, "removed")], u.loc) : undefined,\n',
				replacement: "\t\tremoved: undefined\n",
				why: "An open relation's removed rows read by no count: a pull whose test was taken still counts it."
			}
		]
	})

/** A count's upkeep at a write reads each written row once and one row of its table per group, however big the group. */
export const aCountsUpkeepReadsEachWrittenRowOnceAndOneStoredRowPerGroupHoweverManyRowsTheGroupHolds =
	property.exhaust(finite(budgetGen), {
		needs: { budget: Substrate.fresh(budgetTemplate) },
		situations: [
			"TestTally's upkeep ran",
			"KindTally's upkeep ran",
			"KindOneTally's upkeep ran",
			"LaterTally's upkeep ran",
			"KindZeroTally's upkeep ran",
			"measured a put",
			"measured a take",
			"measured a empty",
			"measured a unpull"
		] satisfies ReadonlyArray<Reached<BudgetFeature>>,
		check:
			({ budget }, c) =>
			(drawn) =>
				Effect.gen(function* () {
					const { substrate, value } = yield* budget
					const session = yield* substrate.session({ ...ownerSession(), label: "counted budget" })
					yield* budgetRun(value, session, drawn, c)
				}).pipe(Effect.scoped),
		oracle: {
			kind: "universal",
			name: "a bound and invariance: each statement of a count's upkeep at a write's COMMIT does the same work beside a few tests of the written pull and beside many, and at most three rows of work for each row the write wrote"
		},
		box: "four or eight tests of the pull before the write, sixteen or sixty-four added, a write of one or three rows putting tests in the pull, taking some of its tests, or emptying other pulls",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/derived/storage.ts",
				original: "\tif (countedOf(definition, input.known, keys) !== undefined) {\n",
				replacement:
					"\tif (countedOf(definition, input.known, keys) !== undefined && !deltaBounded(unit, input.known, definition)) {\n",
				why: "A count its unit's form bounds kept by that form: KindTally re-derives each kind a write touched, every test of the kind counted again, its INSERT reading the tests the added ones grow."
			},
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original: '\t\t\t\t\twhere: and(atGroups("r1")),\n',
				replacement: '\t\t\t\t\twhere: and([headNonEmpty(atGroups("r1"))]),\n',
				why: "A group's stored row read at its first field alone: the change of a pull's count reads, and takes out, every pull of the store, 2,049 rows a write where one bounds it."
			}
		]
	})
