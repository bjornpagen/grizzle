/**
 * A page's window is a keyset take of its driver alone, a part for each row of the values the call reads of its prefix,
 * merged, the rest of its rows read once per window row at the driver's key (lower/shapes/page/driver.ts): where every
 * other occurrence of the rows' region is exactly one per driver row, by a key and a containment, a guard, or read
 * before the driver by a chain from the call's values sharing no class with the others (a value set: the email's
 * users, or the right side of an existence test of the driver's classes, where the existence pass leaves them one),
 * every filter fixes a driver column or a class of that chain, compares the order's first free column (an
 * interval) or reads statement values alone, the completed order reads the driver's columns and the rows hold its key,
 * the first `size` rows past an anchor are the rows of the driver's first `size` past it, merged over the parts
 * (W = D ⋉_K merge_k^O { take_k^O(σ_{prefix = s ∧ c ∈ I ∧ seek}(R)) : s ∈ S }), which an index of the prefix's columns
 * then the order reads in order (physical/access/extract.ts drivenSeek), a mixed-direction seek one seek for each run
 * of keys of one direction, each its own index range, concatenated in the order (page/seek.ts seekRanges). Before, metis's coach dashboard window (coachAssignments, answered(paged(...))) was a
 * join of every sitting's status, assignment and test under ORDER BY number DESC LIMIT $size, which a generic plan's
 * estimate answered with a hash join and a sort of every sitting, 256k pages a window of 50 rows; a status tab had no
 * index of its status, so a rare status read every newer sitting first.
 *
 * On PostgreSQL 19, a ledger in small (page-keys.fixtures.ts): learners' sittings with their events, their statuses
 * stored under the learner's unit, gradings and waiting positions, marks and emails; an operator granted teaching,
 * signed in by the claims; a few learners and then a hundred or so more, each newer than any before, every table stood
 * in a pg_class state (test/support/advice.ts PgClassState: never vacuumed, counted empty, analyzed, skewed, large).
 * The window is paged as a served Db of the ledger's full world pages it, its role's compile for a page under the
 * advice its served record ships (advice.ts servedPageRead).
 *
 * Oracle: a second implementation, the page oracle's baseline (test/support/conservative.ts conservativePage), read
 * under the store's own statistics, analyzed, and cost-chosen: the oracle of the rows alone, each part's the same, the
 * windows of every start at an anchor drawn from the unpaged read; the rule's verdict, the coach dashboard's windows
 * driven and the grade's, the email's and the marked windows not; the plan laws over the page's five variants
 * (advice.ts lawsHold: Laws 1 to 3, the advice its record ships the advice its plans carry); its budget, each scan of
 * the window's plan within the pages that plan gives (advice.ts budgetOfPlan); each seek of a window past an anchor
 * counted, its take's entries those of its index range alone, none a filter or a join's filter comparing a column with
 * the anchor's boundary discards (page-keys.fixtures.ts seeksPastTheirRanges); and a bound on a driven window's plan
 * under its advice, the generic plan every session grizzle opens runs at any values: its scans read at most three times
 * the rows its parts deliver and the rows of the ledger's closed relations for it and for each row of its body, and an
 * offset's skipped entries, and the operator's account once, beside a few learners
 * and beside many, in every pg_class state, which stands for the optimized window's read alone
 * (test/support/advice.ts apart); and a law of a driven window's plan shape, from every start: it sorts nothing above
 * its LATERAL read of D, the merged driver rows already in the window's order (page-keys.fixtures.ts drivenReads, a
 * plan read under EXPLAIN, no golden).
 *
 * And a window of one tab of the coach dashboard as metis's coachDashboard (packages/ops/src/coach.ts) in the form its
 * driver reads, over a stored DashboardEntry, in AlphaTest's order: scored, graded and assigned descending, a seek of
 * mixed directions, two seeks each its own index range (page/seek.ts), about ten facts a row; its
 * sitting's status read as an attachment, or joined in its body where the status's key and each assignment's
 * containment in the statuses state one status a sitting (METIS-STAFF's ruling), each driven; and one student's tab by
 * an email, as metis's coachDashboardOf restated (the entry carrying its user, the email's users read by the email),
 * driven by a part for each of the email's users, merged, and at the user's own grade, which the test binds as well,
 * not driven, nor where each row shows the email and the user's cohort; nor the tab of one cohort's users, which no
 * chain from the call reads, the grades keyed by their user alone. And den's queue (law L4): one kind's steps
 * available now, the earliest first, its driver's interval the order's first column at most now, driven, and past a
 * step, a comparison of the order's second column, not driven; and the steps available now of every kind one worker
 * serves, a part for each kind, merged, driven: beside many learners each kind holds hundreds of available steps, so a
 * part read past the window's size, or parts cut unmerged, shows. And a window joining each sitting's marks, several a
 * sitting, each with its tag's definitions, several a tag, not driven.
 *
 * Features: each driven window from each start, each refused window, each driven window over rows it holds, each
 * stored view holding rows, beside a few learners and many, with every table in each pg_class state.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	drivenWindows,
	type PageFeature,
	pageSpace,
	pageTemplate,
	refusedWindows,
	runPage,
	starts,
	stoodApart,
	storedViews
} from "#test/pg/lower-shapes/page-keys.fixtures.ts"
import { type PgClassState, pgClassStates } from "#test/support/advice.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * Every driven window from every start, every refused window, each driven window over rows it holds and each stored
 * view holding rows (no run of empty reads alone passes), beside a few learners and many, in each pg_class state.
 */
const situations = [
	...Arr.flatMap(drivenWindows, (w) => Arr.map(starts, (s) => `${w} from ${s}` as const)),
	...refusedWindows,
	...Arr.map(drivenWindows, (w) => `${w} over rows` as const),
	...Arr.map(storedViews, (v) => `${v.name} holds rows` as const),
	"beside a few learners",
	"beside many learners",
	...Arr.map(pgClassStates, (s) => `with every table ${s}` as const)
] as const satisfies ReadonlyArray<Reached<PageFeature>>

/**
 * A window of the coach dashboard reads its own rows alone however many sittings the store holds beside them, equal to
 * the unpaged read's rows from its start, in any pg_class state, planned as the advice it carries: its driver's take by
 * its index, then each row's assignment, test, guard, email, percent and waiting positions at the row's keys.
 *
 * Its budget is the runner's: its 65 situations, 47 of them drawn alike (a driven window from one start, or a refused
 * window from any), and each still pending when the steered phase begins aimed at by a case built at it (pageSpace).
 */
export const aWindowReadsItsDriversTakeAndEachRowAtItsKey = property.explore(pageSpace, {
	needs: { stored: Substrate.rolledBack(pageTemplate) },
	situations,
	check:
		({ stored }, c) =>
		(drawn) =>
			Effect.gen(function* () {
				const clone = yield* stored
				yield* runPage(clone, drawn, c)
			}),
	oracle: {
		kind: "second-implementation",
		name: "the page oracle's baseline (conservativePage), analyzed and cost-chosen, the oracle of the rows alone, each part's the same, at an anchor drawn from the unpaged read; the rule's verdict, the coach dashboard's windows, the tab by an email and den's queue driven and the others not; the plan laws over the page's five variants under the advice its served record ships; the window's budget; each seek past an anchor reading its index range alone; and the bound on a driven window's generic plan under its advice: its scans read at most three times the rows its parts deliver and the rows of the ledger's closed relations for it and for each row of its body, and an offset's skipped entries, and the operator's account once, beside a few learners and beside a hundred or so more, in every pg_class state; and no Sort or Incremental Sort above a driven window's nested loop reading D at its merged driver rows"
	},
	kept: [
		{
			token: ReplayToken(
				"test/pg/lower-shapes/page-keys.test.ts#aWindowReadsItsDriversTakeAndEachRowAtItsKey:-:1a.3.5.a.0.2.2.2n.1.10.1"
			),
			reason:
				"NO-ADVICE-LAW-2's rotating case 578, the queue of a kind before an anchor, available up to a time and steps past one, six rows beside 16 learners, every table counted empty: a page's fenced walk (sql/bind.ts Binder `tableEntry` `walk`) kept its equalities and bounds inside its fence and the steps' range above it, a filter the walk's index had tested as an index condition unfenced; the check read its discards as a seek's past its range. The walk keeps inside its fence every comparison of a column of its index (`walkHeld`)",
			since: "2026-12-12"
		},
		{
			token: ReplayToken(
				"test/pg/lower-shapes/page-keys.test.ts#aWindowReadsItsDriversTakeAndEachRowAtItsKey:1e1fffffff0000.16:1.5.a.4.1.1.1.1.2c.1"
			),
			reason:
				"the coach dashboard's joined window of the tab of every sitting from its last rows, beside 1,040 learners and then 1,184 (1,024 of them the store a case then held beside its own, gone with fill.ts rowsBeside: it replays beside 16 and then 160), every table counted empty: the page oracle's baseline, read under the statistics the case stated (each value its own, when the case was kept), priced the tab's 7,280 entries at one row and rescanned a hash join of every assignment for each, in the window's body and in each of its six attachments (53 million rows a copy, 155 s), and the case hung past the runner's 60 s, where the optimized window read 593 buffers in 9 ms; the baseline reads its learners analyzed, apart from the optimized window's state (test/support/advice.ts apart), its unpaged read 1.8 s and each window 0.6 s under the store's own counts",
			since: "2026-11-27"
		},
		{
			token: ReplayToken(
				"test/pg/lower-shapes/page-keys.test.ts#aWindowReadsItsDriversTakeAndEachRowAtItsKey:-:4.0.0.0.0.0.0.2f.0.0.0"
			),
			reason:
				"every sitting's window at the position 87% of its rows in, of one row, beside 1,030 learners and then 1,090 (1,024 of them the store a case then held beside its own, gone with fill.ts rowsBeside: it replays beside 6 and then 66), every table never vacuumed: judged by the plan PostgreSQL made at the call's position (when the case was kept, under counted statistics and no advice), the driver's take of the position's 2,688 entries read the status table whole, a sequential scan where its index in order serves; the plan its advice carries reads the status index in order, 2,688 entries for any position, then D at the one kept key, a positioned window's bound twice its position past a keyset window's",
			since: "2026-11-27"
		},
		{
			token: ReplayToken(
				"test/pg/lower-shapes/page-keys.test.ts#aWindowReadsItsDriversTakeAndEachRowAtItsKey:7fffffffffffffff.1:0.1.3.5.0.0.d.0.0.3"
			),
			reason:
				"floor case 1, every sitting's window of two rows past the row at 13% of them, beside 9 learners and then 69, every table skewed: the driver's backward Index Scan of the statuses by (number, status DESC) read 9 pages of the 8 its plan gives (one descent of 2, 3 rows), 7 of them heap pages, each key it read holding three versions, two of them a rolled-back load's of the same learners, the baseline's and the first read's, each in a savepoint of its own; the learners loaded once, its rows standing once, it reads 2 index pages and 1 heap page",
			since: "2026-11-28"
		},
		{
			token: ReplayToken(
				"test/pg/lower-shapes/page-keys.test.ts#aWindowReadsItsDriversTakeAndEachRowAtItsKey:1fc000000000.29:0.0.0.0.0.0.0.0.0.0"
			),
			reason:
				"steered case 3, the email window of one row from its first, beside 6 learners and then 66, every table never vacuumed: the plan laws over its after and before variants found its seek of mixed directions, (number DESC, status ASC) past ($2, $3), read as one take of `number <= $2 AND (number < $2 OR number = $2 AND status > $3)`, whose index scan of the statuses by (number, status) bound the number and read it again in its filter (Law 2, v20@r66.number), every entry tying the anchor's number read and discarded; its seeks are two takes, `number = $2 AND status > $3` and then `number < $2`, each its index condition alone",
			since: "2026-11-29"
		},
		{
			token: ReplayToken(
				"test/pg/lower-shapes/page-keys.test.ts#aWindowReadsItsDriversTakeAndEachRowAtItsKey:-:s.0.1.0.0.0.0.1e.1.0.0"
			),
			reason:
				"the tab by an email of two rows before its middle row, beside 6 learners and then 66, every table never vacuumed: a driven window whose seek, AlphaTest's order reversed, is of mixed directions, each part's take its two seeks, each its index range alone; read as one take of their OR, each part's index-only scan of the entries read 4 entries before the boundary and discarded them",
			since: "2026-11-29"
		},
		{
			token: ReplayToken(
				"test/pg/lower-shapes/page-keys.test.ts#aWindowReadsItsDriversTakeAndEachRowAtItsKey:1fc000000000.2c:0.0.0.0.0.0.0.0.0.0"
			),
			reason:
				"den's queue window after a row, of one row, beside 6 learners and then 66, every table never vacuumed: the page's five variant statements share one advice scope, each read the queue's whole view at its top level, its table planned under the view body's alias v9 in each, and INDEX_ONLY_SCAN(v9 …__queue_ix_kind_available_step…) and NO_GATHER(v9) matched in all five (Laws 2 and 3, REDS5's replay on d22d7b27); each now reads the queue's table itself, under an alias of its own",
			since: "2026-11-29"
		},
		{
			token: ReplayToken(
				"test/pg/lower-shapes/page-keys.test.ts#aWindowReadsItsDriversTakeAndEachRowAtItsKey:-:17.1.0.0.0.0.0.0.0.0.0"
			),
			reason:
				"census 4's rotating case 54, the tab by an email at the user's own grade of one row after its first, beside 6 learners and then 66, every table never vacuumed: the check of each seek took every LIMIT's first scan for a seek, the guard's EXISTS an InitPlan first beside the take, so it judged the window's LATERAL probe of UserGrade at its key, LIMIT 1, which reads the user's one row and tests its grade against the test's (one row read, discarded where the grades differ), and never reached the seeks of dashboard_entry, each its index range wholly its index condition; a seek is the scan comparing a column strictly with the anchor's boundary, reached past an InitPlan, and the seeks' OR read as one take reads 5 entries past its range. Since the existence pass leaves the email's users an existence test (lower/optimize/existence, RED-D2 step B), the seek's scan of dashboard_entry tests them in its filter, EXISTS of user_by_email at the entry's user, and discards the 4 entries of other users within its range that the window's LATERAL probe of user_by_email had discarded before as an inner side matching none; the check counted the filter's discards and not the probe's. Both are a condition of the rows' own, so it counts only a filter or a join's filter that compares a column strictly with the boundary",
			since: "2026-11-29"
		},
		{
			token: ReplayToken(
				"test/pg/lower-shapes/page-keys.test.ts#aWindowReadsItsDriversTakeAndEachRowAtItsKey:-:12.0.0.6.5.0.0.2.0.2m.0"
			),
			reason:
				"the worker's queue of every kind it serves before a row, of one row, beside 12 learners and then 166, every table never vacuumed: each kind's part sought its rows past the anchor by one row comparison beside its interval's end, `kind = qw.kind AND available <= $2 AND ROW(available, step, kind) < ROW($4, $5, $6)`, and its index-only scan of the queue by (kind, available, step) read 12 pages of the 11 its plan gives (2 descents of 2, 1 left sibling, 2 rows): a backward nbtree scan starts at the scalar bound `available <= now`, the row comparison only skipping the entries past it, so it read every step available between the anchor and now; a seek's run of several keys is led by no key its own conditions bound on the side the run starts at, so each part's seek is two takes, `available = $4 AND ROW(step, kind) < ROW($5, $6)` and then `available < $4`, each starting at the anchor, merged in order",
			since: "2026-12-07"
		},
		{
			token: ReplayToken(
				"test/pg/lower-shapes/page-keys.test.ts#aWindowReadsItsDriversTakeAndEachRowAtItsKey:-:x.0.0.4.5.0.0.0.1.2o.0"
			),
			reason:
				"the worker's queue of one kind before a row, of one row, beside 10 learners and then 156, every table never vacuumed, found by a fuzz of the property with driverBounds' fields dropped (lane S-LOWER2, rotating 0xba6c3049, case 21): its part seeks past the anchor by `kind = $2 AND available <= $1 AND ROW(available, step) < ROW($4, $5)`, and the window keeps its plan's budget only where the part's own conditions bound the driver's fields, `available` among them, so its seek starts at the anchor; with no field bounded, the part's seek starts at `available <= now` and reads every step between the anchor and now. The kept case of every kind before a row no longer reaches the line",
			since: "2026-12-08"
		}
	],
	kills: [
		{
			file: "packages/engine/src/lower/optimize/dedup/prefix.ts",
			original: "\tif (prefixVars.every((v) => determined.has(v.name))) {\n",
			replacement: "\tif (prefixVars.length < 0) {\n",
			why: "A region whose only repeats are its operator guard's is split into a grouping of its prefix and its keyed tails: the coach dashboard's joined window, its region the driver's, reads a grouping no driver recognizes and stands as it is, every assignment's status and test read for a window of six."
		},
		{
			file: "packages/engine/src/lower/shapes/page/driver.ts",
			original: "\t\t[...fixed, ...ends].flatMap(({ column, sides }) =>\n",
			replacement: "\t\t[].flatMap(({ column, sides }) =>\n",
			why: "No part's own conditions bound the driver's fields: each kind's part of the worker's queue before a row seeks past its anchor by one row comparison of (available, step, kind) beside its interval's end `available <= now`, where a backward nbtree scan starts, and reads every step available between the anchor and now, past its plan's budget."
		},
		{
			file: "test/pg/lower-shapes/page-keys.fixtures.ts",
			original: "\t\t(bounds(m.filter) ? m.rowsRemovedByFilter : 0) +\n",
			replacement: "\t\tm.rowsRemovedByFilter +\n",
			why: "A condition of the rows' own is counted past the seek's range: the tab by an email at the user's own grade, whose seek's scan of the entries tests the email's users in its filter, an existence test, is judged to read the other users' entries within its range past it."
		},
		{
			file: "packages/engine/src/lower/optimize/pipeline.ts",
			original: '\tif (subject.kind !== "page" || root.kind !== "OrderedResult") {\n',
			replacement: "\tif (true) {\n",
			why: "No window is driven: the window is a join of every sitting under ORDER BY and LIMIT, and a status tab's rare status reads every newer sitting first, past the bound beside many learners."
		},
		{
			file: "packages/engine/src/sql/bind.ts",
			original:
				'\t\t\t\t: {\n\t\t\t\t\t\tkind: "ordered",\n\t\t\t\t\t\tfixed: index.fixed,\n\t\t\t\t\t\tleading: index.leading,\n\t\t\t\t\t\torder: [c0, ...cs],\n\t\t\t\t\t\tboundary: index.boundary,\n\t\t\t\t\t\tuse: order.tag.use\n\t\t\t\t\t}\n',
			replacement: "\t\t\t\t: undefined\n",
			why: "A page seek resolves to the first occurrence holding the order's columns, the assignment, whose status is restricted beside it: no index of the status then the number is asked, and the driver's take of a rare status reads every newer sitting's status first."
		},
		{
			file: "packages/engine/src/lower/shapes/page/rows.ts",
			original:
				"rangePredicate(keys, first, seek, cx.names), unskipped)\n\t\t\tif (!isNonEmpty(rest)) {\n",
			replacement: "seekPredicate(keys, seek, cx.names), unskipped)\n\t\t\tif (true) {\n",
			why: "A mixed-direction keyset is one take of its seeks' OR: each part of the tab by an email reads every entry of its user's index range before the boundary and discards it, the OR its scan's filter."
		},
		{
			file: "packages/engine/src/lower/shapes/page/driver.ts",
			original:
				"\tif (![...filterFixed.keys()].every((k) => columnOf.has(k) || chained.has(k))) {\n",
			replacement: "\tif (false) {\n",
			why: "A filter of a column neither the driver nor its value set's chain binds, the test's grade, the test exactly one a sitting, is left out of the driver's take: the take holds sittings of every grade, D at their keys drops the others after the limit, and the window holds fewer rows than the baseline's."
		},
		{
			file: "packages/engine/src/lower/shapes/page/driver.ts",
			original: "\t\t\treturn columnOf.has(k) || fixedValue.has(k) || !afterClasses.has(k)\n",
			replacement: "\t\t\treturn true\n",
			why: "A value set's chain sharing a class with a step of exactly one row is taken for a filter of the driver alone: the student's tab at the user's own grade showing the email and the user's cohort is driven by the email's users and their grades, each part holding entries of every grade, which D at their keys drops after the limit, and the window holds fewer rows than the baseline's."
		},
		{
			file: "packages/engine/src/lower/shapes/page/driver.ts",
			original: "\t\t[...restriction.values()].map((r) => r.column)\n",
			replacement: "\t\tregion.vars.map((v) => v.name)\n",
			why: "A value set is read by a chain no value of the call starts, every variable taken for bound: the email window is driven by every person holding an email, read whole, and the marked window by every marked sitting, past the bound beside many learners."
		},
		{
			file: "packages/engine/src/lower/shapes/page/driver.ts",
			original: "\tconst tested = valueTest === undefined ? undefined : testedValues(valueTest)\n",
			replacement: "\tconst tested = undefined\n",
			why: "An existence test of the driver's class is no value set: the tab by an email's users, which the existence pass leaves a test where the tab reads none of their columns (lower/optimize/existence), test a class no guard binds, so the tab has no driver and stands as it is, a join of every entry under ORDER BY and LIMIT."
		},
		{
			file: "packages/engine/src/lower/shapes/page/driver.ts",
			original: "\t\ttested.fixings.map((f) => f.column)\n",
			replacement: "\t\tregion.vars.map((v) => v.name)\n",
			why: "A tested value set is read by a chain no value of the call starts, every variable taken for bound: the tab of a cohort's users is driven, a part for each user of the cohort, found by reading every grade, where the rule refuses a value set no value of the call reads."
		},
		{
			file: "packages/engine/src/lower/shapes/page/driver.ts",
			original:
				"\tif (first === undefined || !ranges.every((r) => columnOf.get(r.class) === first.column)) {\n",
			replacement: "\tif (first === undefined) {\n",
			why: "A comparison of the order's second column is taken for an end of the first's interval: the queue past a step is driven, its step's comparison read at the available time, and the window's rows are not the baseline's."
		},
		{
			file: "packages/engine/src/lower/shapes/page/compile.ts",
			original: "\t\t...ends\n\t]\n",
			replacement: "\t]\n",
			why: "A part's take reads past its interval: the queue's steps available later than now are taken first from its last row, which D at their keys drops after the limit, and the window holds fewer rows than the baseline's."
		},
		{
			file: "packages/engine/src/lower/shapes/page/rows.ts",
			original: "\t\torderBy: fetchOrder(spec.direction, parts),\n",
			replacement: "",
			why: "The parts' rows are cut at the window's size unmerged: the worker's queue keeps its first kind's steps, not the earliest available of every kind it serves, and the window's rows are not the baseline's."
		},
		{
			file: "packages/engine/src/lower/shapes/page/rows.ts",
			original: '\t\t\treturn offset.kind === "none" ? size : binary("+", offset.count, size)\n',
			replacement: "\t\t\treturn lit.int(1000000000, types.bigint)\n",
			why: "A part is read whole before the merge cuts it: the worker's queue sorts every step available now of each kind it serves, past the bound beside many learners, where one kind's queue, a part the merge's limit reads in order, reads its size alone either way."
		},
		{
			file: "packages/engine/src/lower/shapes/page/driver.ts",
			original: "\t\t\t\t\t\t: facts.containments.flatMap((c) => {\n",
			replacement:
				"\t\t\t\t\t\t: [...facts.containments, ...facts.containments.map((x) => ({ ...x, from: x.to, to: x.from }))].flatMap((c) => {\n",
			why: "A containment is read either way, a person's email in the people taken for every person's email: the email window is driven, its take holds sittings of people with no email, which D at their keys drops after the limit, and it holds fewer rows than the baseline's."
		},
		{
			file: "packages/engine/src/analysis/schema.ts",
			original: "\t\t\t\t\t\t\t\t\t? storedRead(owned, r.name, relation.definition.read)\n",
			replacement: "\t\t\t\t\t\t\t\t\t? relation.definition.read\n",
			why: "A stored view's declared key is no key of its view: the one status a sitting the joined dashboard reads is keyed by the status as well, the page's order is completed by it, no driver's column, and the joined window stands as it is."
		},
		{
			file: "packages/engine/src/analysis/theory/theory.ts",
			original: "\t\t\t\tkeys.push(storedKeyEvidence(d, law.id))\n",
			replacement: "",
			why: "A stored view's declared key is no evidence the catalog resolves: the joined dashboard's status read at the sitting has no key the physical analysis proves, so it is no step of exactly one row and the joined window stands as it is."
		},
		{
			file: "packages/engine/src/analysis/theory/theory.ts",
			original:
				'\t\t\t\tconst contained = stated.kind === "contained" ? viewContainment(stated) : undefined\n',
			replacement: "\t\t\t\tconst contained = undefined\n",
			why: "A containment into a stored view, held by the rule judge, is no existence evidence: no assignment is proven to hold a status, the joined dashboard's status is no step, and the joined window stands as it is."
		},
		{
			file: "packages/engine/src/lower/shapes/page/rows.ts",
			original: "\t\t...spec.driverSpelled.map((c) => [c, columnIn(m.map, c)] as const)\n",
			replacement: "",
			why: "A driven window reads and orders by D's copies of the driver's columns: PostgreSQL cannot see through the LATERAL's OFFSET that they are m's, and sorts the window's rows above its read of D, rows the merge already delivers in the window's order."
		},
		{
			file: "packages/engine/src/program/served.ts",
			original:
				"\treturn [requests.first, requests.after, requests.last, requests.before, requests.at].map(\n",
			replacement:
				"\treturn [requests.first, requests.after, requests.last, requests.before].map(\n",
			why: "A page's served record ships no advice for its positioned window: the transaction it opens holds no item of the `at` variant's statement, which PostgreSQL then plans by its own costs, and the advice in force is not the advice the page's plans carry (Law 1)."
		}
	]
})

/**
 * A read apart from a state of the case's tables leaves the state as it stood (test/support/advice.ts apart): a few
 * learners stood in each pg_class state, then a read in a savepoint of its own that stores more learners beside them and
 * ANALYZEs every table, as the page oracle's baseline reads the case's rows; after its rollback every table's pg_class
 * counts and its statistics (pg_stats) equal those before it. An ANALYZE writes a table's counts in place (PostgreSQL 19
 * vacuum.c vac_update_relstats), which the rollback leaves, so the never-vacuumed, counted-empty, skewed and large states
 * stood after the baseline's ANALYZE where it left them, until apart restored them.
 *
 * Oracle: the specification, every table's counts and statistics read before and after. The box is exhausted: each
 * pg_class state. Features: each state.
 */
export const aReadApartFromAStateLeavesItAsItStood = property.exhaust(
	finite((s) => s.draw(element<PgClassState>(pgClassStates))),
	{
		needs: { stored: Substrate.rolledBack(pageTemplate) },
		situations: pgClassStates satisfies ReadonlyArray<Reached<PgClassState>>,
		check:
			({ stored }, c) =>
			(state) =>
				Effect.gen(function* () {
					const clone = yield* stored
					c.note(state)
					yield* stoodApart(clone, state)
				}),
		oracle: {
			kind: "specification",
			name: "every table's pg_class counts and statistics (pg_stats), read before and after the read apart"
		},
		box: "each pg_class state",
		kept: [],
		kills: [
			{
				file: "test/support/advice.ts",
				original: "\t\tyield* restoredCounts(bare, saved)\n",
				replacement: "",
				why: "A rollback alone stands the tables apart: the read's ANALYZE leaves its counts in place, a never-vacuumed table counted at its pages and rows after it."
			}
		]
	}
)
