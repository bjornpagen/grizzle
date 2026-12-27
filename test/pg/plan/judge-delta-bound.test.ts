/**
 * Every write judge (`j__*`) stays O(k log n) in table size and never runs a whole-table scan, verified by executing
 * the installed write and judge functions directly on stock PostgreSQL 19 under BOTH `planAdvice: "on"` (with
 * `pg_plan_advice.feedback_warnings = on`) AND `planAdvice: "off"` (matching Metis's production configuration), and
 * `auto_explain` (`log_nested_statements = on`, `log_format = json`):
 *
 * 1. Wide (>8-relation) denial constraint (`FirstVisitBound`, 9 probed tables + delta `PartStretch`): wide-region
 *    fencing under `PinSeeding` never lays an unpinned whole-table CTE; every CTE/subplan processes at most `k` rows.
 * 2. Wide (>8-relation) denial constraint with unindexed `expiresAt > transactionTimestamp` (`WideNowLaw` over
 *    `NowSession[k = 0, expiresAt > now()] ⋈ R1..R8 ⋈ Ev`): bare `transactionTimestamp` never counts as a pin;
 *    `NowSession` is probed via an index scan driven from the delta chain (`Actual Rows * Actual Loops <= k`).
 * 3. Constant-filtered derived `Let` inside nested `NOT EXISTS` (`AssignedApproved`: `Assigned ▷ ApprovedItem`, where
 *    `ItemDoc = Doc[root = 0]` is shared by `ApprovedItem` and nested `BadItem = ItemDoc ⋈ BadFlag[code = 1]`):
 *    `Opt.GroupPush` pushes the correlation pin into `ApprovedItem`, `BadItem`, and `ItemDoc`; `BadFlag` is populated
 *    so the nested antijoin runs at both scales and rejects flagged items.
 * 4. Constant-keyed lookup chain beside a batch write (`TransferCap`: `Transfer ⋈ Config[id = 1] ⋈ Tier[id = c.tier]`
 *    where `t.amount > tr.cap`): compiles cleanly under the ONE unified `accessPinLevel` rule (never ICE) and stays
 *    bounded across `k = 1, 10, 100`.
 * 5. Constant-keyed lateral aggregate (`LatCap`: `LatEv ⋈ Config[id = 1] ⋈ LatCapAgg[id = c.tier]` where
 *    `LatCapAgg = GROUP BY id max(cap)` over `LatPool`): measured live on PostgreSQL 19 across all `(scale, k)` rungs
 *    under both `planAdvice: "on"` and `planAdvice: "off"`.
 * 6. Trigram `Contains` with proven 3-alnum needle (`TrgmAlnumLaw`: `TrgmEv(tag: ^[a-zA-Z0-9]{3,20}$) ⋈ TrgmDoc`):
 *    measured live on PostgreSQL 19 across all `(scale, k)` rungs alongside a direct non-alphanumeric (`'!!!'`) vs
 *    3-alphanumeric (`'z00'`) GIN scan comparison proving `'!!!'` scans the entire table while `'z00'` uses <= 16 buffers.
 * 7. Scale-ladder probe budget (`auto_explain` JSON `EXPLAIN (ANALYZE, BUFFERS)` of the installed `j__*` statements
 *    across `n = 16,000` and `n = 100,000` rows (6.25x growth) and `k = 1, 10, 100`):
 *    - `probesPerRow` is derived programmatically from each constraint's schema description;
 *    - EVERY rung's budget `k * P * (btreeHeight(n) + 1) + 20` is asserted STRICTLY SMALLER than a measured whole-table
 *      heap scan of that law's probed table at the same scale `n` (~3,200 pages at 16k, ~20,000 pages at 100k);
 *    - shared buffers scale sub-linearly across 6.25x table growth (`buffers(k, 100k) <= 2 * buffers(k, 16k) + 24`);
 *    - zero `Seq Scan` nodes, every `CTE Scan` `Actual Rows <= k`, zero `pg_plan_advice` feedback warnings under
 *      `planAdvice: "on"`, and exact SQLSTATE `23514` on violating writes across every law.
 * 8. Public `@bjornpagen/grizzle-schema` boundary matrix (`wholeTableLawRefusedNotIce`): verifies tagged `GZ0409` vs
 *    `generated` vs `GZ0090` across ungrouped aggregate, constant PK `EXISTS`, constant-keyed chain, constant-keyed
 *    lateral, non-key lookup off constant row, composite access (`needs = PinConst` + own dynamic key using composite
 *    `(status, tenant, id)` PK without a single-column `tenant` secondary index), constant-outer `FencedTestSide`
 *    lateral with shared `PinEnv`, range-only join refusal, write guards (`.where` non-row-field vs `u.guard`),
 *    `derivedRelationKeyed` unpinned `PrimaryKeyOf`, and trigram `Contains` needles (refusing plain text,
 *    `char_length >= 2`, `char_length >= 3`, `^.{3,64}$`, `^!{3,10}$`, `^\w{3,20}$`, `^_{3,10}$`, and `^a!{2,10}$`
 *    with `GZ0409` naming `3 consecutive ASCII alphanumeric`, while admitting `^[a-zA-Z0-9]{3,20}$`).
 *
 * Oracle: stock PostgreSQL 19 `auto_explain` JSON plan trees and shared buffer counts of the installed `j__*`
 * statements, measured whole-table scan buffer counts at each scale, `pg_plan_advice.feedback_warnings`, and
 * accepting/refusing write executions on each constraint.
 */

import { requestLine } from "@bjornpagen/grizzle-engine/protocol"
import * as g from "@bjornpagen/grizzle-schema"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { encodeInput } from "@bjornpagen/grizzle-schema/wire"
import { isArray, isNumber, isObject, type Json, readJson } from "@bjornpagen/grizzle-text/json"
import { assert, defined } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { regex } from "arkregex"
import { Array as Arr, Effect, FileSystem, Option, Path, String as Str } from "effect"
import type * as Pg from "pg"
import { exchange } from "#cli/engine.ts"
import {
	begin,
	caseEngine,
	client,
	dropRoles,
	installed,
	projectOf,
	query,
	readRole,
	rowArraySql,
	rowParamSpec
} from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind measured
 * @evidence the empty template of test/pg/plan/write-advice.test.ts, built under the same budget.
 * @scope one template build of an empty database on one member
 */
const templateBudgetMillis = 30_000

/**
 * Small scale of the two-point ladder proving O(log n) probe cost while keeping every rung's budget (including
 * `k = 100`) strictly smaller than a whole-table scan of the padded 16k-row table (~3,200 heap pages).
 *
 * @limitKind derived
 * @owner judge-no-whole-table-4 (test/pg/plan/judge-delta-bound.test.ts)
 * @unit rows per base table
 * @scope scale-ladder baseline rung
 * @decision 16,000 inline 1,500-byte rows occupy ~3,200 heap pages (~5 rows/page), strictly exceeding k=100's 2,720 budget
 */
const smallScaleRows = 16_000

/**
 * Large scale (6.25x small scale) of the two-point ladder proving O(log n) probe cost stays flat while a whole-table
 * heap scan grows 6.25x (~20,000 heap pages, ~5.5x larger than k=100's budget).
 *
 * @limitKind derived
 * @owner judge-no-whole-table-4 (test/pg/plan/judge-delta-bound.test.ts)
 * @unit rows per base table
 * @scope scale-ladder upper rung (6.25x growth over smallScaleRows)
 * @decision 100,000 inline 1,500-byte rows occupy ~20,000 heap pages (~5.5x k=100's budget) while O(log n) probes grow by <= 1 B-tree level
 */
const largeScaleRows = 100_000

/**
 * Inline payload width (bytes) for padded probed tables: below PostgreSQL's ~2,000-byte TOAST threshold so tuples stay
 * uncompressed inline at ~5 rows per 8 KiB heap page.
 *
 * @limitKind derived
 * @owner judge-no-whole-table-4 (test/pg/plan/judge-delta-bound.test.ts)
 * @unit ASCII bytes per padded row
 * @scope inline row sizing in judgeBoundInput and populateScale
 * @decision 1,500 bytes stays strictly below TOAST_TUPLE_THRESHOLD (~2,000 B), giving ~5 tuples per 8 KiB page
 */
const padBytes = 1_500

/**
 * Conservative B-tree fanout per 8 KiB PostgreSQL index page for narrow int8 composite keys.
 *
 * @limitKind derived
 * @owner judge-no-whole-table-4 (test/pg/plan/judge-delta-bound.test.ts)
 * @unit index tuples per 8 KiB B-tree page
 * @scope B-tree height estimate `ceil(log_128(n))` for O(k log n) buffer ceiling
 * @decision narrow int8 keys fit >180 tuples/page; fanout 128 gives h(16k)=2, h(100k)=3
 */
const btreeFanout = 128

/**
 * Per-probe constant overhead pages beyond B-tree descent height (1 heap or visibility-map fetch per probe).
 *
 * @limitKind derived
 * @owner judge-no-whole-table-4 (test/pg/plan/judge-delta-bound.test.ts)
 * @unit PostgreSQL shared buffer hits per probed relation per delta row
 * @scope B-tree probe cost model `k * P * (btreeHeight(n) + perProbeOverhead) + baseBufferOverhead`
 * @decision accounts for 1 heap/VM page per index probe while keeping k=100 strictly below a whole-table scan
 */
const perProbeOverhead = 1

/**
 * Fixed per-statement buffer overhead independent of `k` and `n` (root/catalog/CTE startup).
 *
 * @limitKind derived
 * @owner judge-no-whole-table-4 (test/pg/plan/judge-delta-bound.test.ts)
 * @unit PostgreSQL shared buffer hits
 * @scope constant term in O(k log n) judge buffer ceiling
 * @decision covers small fixed startup buffers so `k = 1` does not flake while still rejecting any whole-table scan
 */
const baseBufferOverhead = 20

/**
 * Maximum growth factor allowed for shared buffers across a 6.25x table-size increase (16k -> 100k) at fixed `k`.
 *
 * @limitKind derived
 * @owner judge-no-whole-table-4 (test/pg/plan/judge-delta-bound.test.ts)
 * @unit dimensionless ratio `buffers(k, 100k) / buffers(k, 16k)`
 * @scope O(log n) scale-invariance check across 6.25x table growth
 * @decision `btreeHeight(100k)/btreeHeight(16k) = 3/2 = 1.5`; ceiling 2x (+ 24 slack) rejects any O(n) 6.25x scan growth
 */
const maxScaleGrowthFactor = 2

/**
 * Additive slack on the 6.25x scale-invariance buffer check for small `k`.
 *
 * @limitKind derived
 * @owner judge-no-whole-table-4 (test/pg/plan/judge-delta-bound.test.ts)
 * @unit PostgreSQL shared buffer hits
 * @scope additive slack on `buffers(k, 100k) <= maxScaleGrowthFactor * buffers(k, 16k) + scaleGrowthSlack`
 * @decision absorbs one extra B-tree level across ~9 probes at `k = 1` while keeping 6.25x O(n) scans rejected
 */
const scaleGrowthSlack = 24

/** Single-row delta batch size for scalar-parameter write checks (`TrgmAlnumLaw`). */
const singleDeltaSizes: ReadonlyArray<number> = [1]

/** Delta batch sizes exercised at both 16k and 100k rows to bound work as a function of `k` and `log n`. */
const deltaSizes = [1, 10, 100] as const

const btreeHeight = (n: number): number =>
	Math.max(1, Math.ceil(Math.log(Math.max(n, 2)) / Math.log(btreeFanout)))

/** Derived O(k log n) shared buffer ceiling for a judge probing `probesPerRow` tables per delta row at table size `n`. */
const judgeBufferBudget = (k: number, n: number, probesPerRow: number): number =>
	k * probesPerRow * (btreeHeight(n) + perProbeOverhead) + baseBufferOverhead

const empty = Template.database({
	declaredIn: import.meta,
	name: "judge-delta-bound",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

/** Schema exercising wide (>8-rel) judges, wide `expiresAt > now()`, nested antijoin `BadFlag`, constant-keyed chain `TransferCap`, constant-keyed lateral `LatCap`, and 3-alnum trigram `TrgmAlnumLaw`. */
const judgeBoundInput = (checkoutRoot: string, rootName: string): string => {
	const TestSession = g.relation(
		"TestSession",
		{ child: g.int8, stage: g.int8, pkg: g.int8, path: g.int8 },
		(r) => [r.child, r.stage]
	)
	const TestVisit = g.relation(
		"TestVisit",
		{ child: g.int8, stage: g.int8, k: g.int8, at: g.int8, pad: g.str.bytes(1600) },
		(r) => [r.child, r.stage, r.k]
	)
	const TestPart = g.relation(
		"TestPart",
		{ pkg: g.int8, path: g.int8, start: g.int8, mode: g.int8 },
		(r) => [r.pkg, r.path, r.start]
	)
	const TestMember = g.relation(
		"TestMember",
		{ pkg: g.int8, path: g.int8, part: g.int8, item: g.int8 },
		(r) => [r.pkg, r.path, r.item]
	)
	const Presence = g.relation(
		"Presence",
		{ child: g.int8, stage: g.int8, n: g.int8, hi: g.int8 },
		(r) => [r.child, r.stage, r.n]
	)
	const PartEnd = g.relation(
		"PartEnd",
		{ child: g.int8, stage: g.int8, part: g.int8, at: g.int8 },
		(r) => [r.child, r.stage, r.part]
	)
	const PartStretch = g.relation(
		"PartStretch",
		{ child: g.int8, stage: g.int8, part: g.int8, n: g.int8, win: g.int8 },
		(r) => [r.child, r.stage, r.part, r.n]
	)
	const TestPresented = g.relation(
		"TestPresented",
		{ child: g.int8, stage: g.int8, item: g.int8, at: g.int8 },
		(r) => [r.child, r.stage, r.item]
	)
	const PartBudget = g.relation(
		"PartBudget",
		{ child: g.int8, stage: g.int8, part: g.int8, lim: g.int8 },
		(r) => [r.child, r.stage, r.part]
	)
	const PartCheck = g.relation(
		"PartCheck",
		{ child: g.int8, stage: g.int8, part: g.int8, tag: g.int8 },
		(r) => [r.child, r.stage, r.part]
	)

	const FirstVisitBound = g.denialConstraint("FirstVisitBound", g.hidden, (r) => {
		const { child, stage, pkg, path: p } = r.vars({ ts: TestSession }).ts
		const { at: visitAt } = r.vars({ tv: TestVisit }).tv
		const { start: part } = r.vars({ tp: TestPart }).tp
		const { item } = r.vars({ tm: TestMember }).tm
		const { hi } = r.vars({ pr: Presence }).pr
		const { at: endAt } = r.vars({ pe: PartEnd }).pe
		const { win } = r.vars({ ps: PartStretch }).ps
		const { at: presAt } = r.vars({ px: TestPresented }).px
		const { lim } = r.vars({ pb: PartBudget }).pb
		return r
			.atom(TestVisit, { child, stage, k: 0n, at: visitAt })
			.atom(TestSession, { child, stage, pkg, path: p })
			.atom(TestPart, { pkg, path: p, start: part, mode: 1n })
			.atom(TestMember, { pkg, path: p, part, item })
			.atom(Presence, { child, stage, n: 0n, hi })
			.atom(PartEnd, { child, stage, part, at: endAt })
			.atom(PartStretch, { child, stage, part, n: 0n, win })
			.atom(TestPresented, { child, stage, item, at: presAt })
			.atom(PartBudget, { child, stage, part, lim })
			.atom(PartCheck, { child, stage, part, tag: 1n })
			.select(g.gt(win, g.add(visitAt, lim)))
			.select(g.ge(hi, endAt))
			.select(g.ge(presAt, visitAt))
			.project({ child, stage, part, win })
	})

	const Doc = g.relation(
		"Doc",
		{ pkg: g.int8, path: g.int8, root: g.int8, pad: g.str.bytes(1600) },
		(r) => [r.pkg, r.path]
	)
	const Verdict = g.relation("Verdict", { pkg: g.int8, path: g.int8, ok: g.int8 }, (r) => [
		r.pkg,
		r.path
	])
	const BadFlag = g.relation("BadFlag", { pkg: g.int8, path: g.int8, code: g.int8 }, (r) => [
		r.pkg,
		r.path,
		r.code
	])
	const Assigned = g.relation("Assigned", { child: g.int8, pkg: g.int8, path: g.int8 }, (r) => [
		r.child,
		r.pkg,
		r.path
	])

	const ItemDoc = g.derivedRelation("ItemDoc", (r) => {
		const { pkg, path: p, pad } = r.vars({ d: Doc }).d
		return r
			.atom(Doc, { pkg, path: p, root: 0n, pad })
			.select(g.ge(g.octetLength(pad), g.int4.of(0n)))
			.project({ pkg, path: p })
	})

	const BadItem = g.derivedRelation("BadItem", (r) => {
		const { pkg, path: p } = r.vars({ d: ItemDoc }).d
		return r
			.atom(ItemDoc, { pkg, path: p })
			.atom(BadFlag, { pkg, path: p, code: 1n })
			.project({ pkg, path: p })
	})

	const ApprovedItem = g.derivedRelation("ApprovedItem", (r) => {
		const { pkg, path: p } = r.vars({ d: ItemDoc }).d
		return r
			.atom(ItemDoc, { pkg, path: p })
			.atom(Verdict, { pkg, path: p, ok: 1n })
			.select(r.antijoin(BadItem, { pkg, path: p }))
			.project({ pkg, path: p })
	})

	const AssignedApproved = g.denialConstraint("AssignedApproved", g.hidden, (r) => {
		const { child, pkg, path: p } = r.vars({ a: Assigned }).a
		return r
			.atom(Assigned, { child, pkg, path: p })
			.select(r.antijoin(ApprovedItem, { pkg, path: p }))
			.project({ child, pkg, path: p })
	})

	const NowSession = g.relation(
		"NowSession",
		{ k: g.int8, sid: g.int8, uid: g.int8, expiresAt: g.timestamp, pad: g.str.bytes(1600) },
		(r) => [r.k, r.sid]
	)
	const R1 = g.relation("R1", { sid: g.int8, a1: g.int8 }, (r) => [r.sid])
	const R2 = g.relation("R2", { a1: g.int8, a2: g.int8 }, (r) => [r.a1])
	const R3 = g.relation("R3", { a2: g.int8, a3: g.int8 }, (r) => [r.a2])
	const R4 = g.relation("R4", { a3: g.int8, a4: g.int8 }, (r) => [r.a3])
	const R5 = g.relation("R5", { a4: g.int8, a5: g.int8 }, (r) => [r.a4])
	const R6 = g.relation("R6", { a5: g.int8, a6: g.int8 }, (r) => [r.a5])
	const R7 = g.relation("R7", { a6: g.int8, a7: g.int8 }, (r) => [r.a6])
	const R8 = g.relation("R8", { a7: g.int8, a8: g.int8 }, (r) => [r.a7])
	const Ev = g.relation("Ev", { a8: g.int8, eid: g.int8, tag: g.int8 }, (r) => [r.a8, r.eid])

	const WideNowLaw = g.denialConstraint("WideNowLaw", g.hidden, (r) => {
		const { sid, uid, expiresAt } = r.vars({ s: NowSession }).s
		const { a1 } = r.vars({ r1: R1 }).r1
		const { a2 } = r.vars({ r2: R2 }).r2
		const { a3 } = r.vars({ r3: R3 }).r3
		const { a4 } = r.vars({ r4: R4 }).r4
		const { a5 } = r.vars({ r5: R5 }).r5
		const { a6 } = r.vars({ r6: R6 }).r6
		const { a7 } = r.vars({ r7: R7 }).r7
		const { a8 } = r.vars({ r8: R8 }).r8
		const { eid, tag } = r.vars({ e: Ev }).e
		return r
			.atom(NowSession, { k: 0n, sid, uid, expiresAt })
			.atom(R1, { sid, a1 })
			.atom(R2, { a1, a2 })
			.atom(R3, { a2, a3 })
			.atom(R4, { a3, a4 })
			.atom(R5, { a4, a5 })
			.atom(R6, { a5, a6 })
			.atom(R7, { a6, a7 })
			.atom(R8, { a7, a8 })
			.atom(Ev, { a8, eid, tag })
			.select(g.gt(expiresAt, g.transactionTimestamp))
			.select(g.gt(tag, 0n))
			.project({ eid, uid })
	})

	const Config = g.relation("Config", { id: g.int8, tier: g.int8 }, (r) => [r.id])
	const Tier = g.relation("Tier", { id: g.int8, cap: g.int8, pad: g.str.bytes(1600) }, (r) => [
		r.id
	])
	const Transfer = g.relation("Transfer", { id: g.int8, amount: g.int8 }, (r) => [r.id])

	const TransferCap = g.denialConstraint("TransferCap", g.hidden, (r) => {
		const { id, amount } = r.vars({ t: Transfer }).t
		const { tier } = r.vars({ c: Config }).c
		const { cap } = r.vars({ tr: Tier }).tr
		return r
			.atom(Transfer, { id, amount })
			.atom(Config, { id: 1n, tier })
			.atom(Tier, { id: tier, cap })
			.select(g.gt(amount, cap))
			.project({ id })
	})

	const LatPool = g.relation(
		"LatPool",
		{ id: g.int8, seq: g.int8, cap: g.int8, pad: g.str.bytes(1600) },
		(r) => [r.id, r.seq]
	)
	const LatEv = g.relation("LatEv", { id: g.int8, amount: g.int8 }, (r) => [r.id])
	const LatCapAgg = g.derivedRelation("LatCapAgg", (r) => {
		const { id, cap } = r.vars({ lp: LatPool }).lp
		return r.atom(LatPool, { id, cap }).project({ id, maxCap: r.max(cap) })
	})
	const LatCap = g.denialConstraint("LatCap", g.hidden, (r) => {
		const { id, amount } = r.vars({ e: LatEv }).e
		const { tier } = r.vars({ c: Config }).c
		const { maxCap } = r.vars({ lc: LatCapAgg }).lc
		return r
			.atom(LatEv, { id, amount })
			.atom(Config, { id: 1n, tier })
			.atom(LatCapAgg, { id: tier, maxCap })
			.select(g.gt(amount, maxCap))
			.project({ id })
	})

	const AlnumTag = g.refinement("AlnumTag", g.str.matching(g.regex("^[a-zA-Z0-9]{3,20}$")))
	const TrgmDoc = g.relation(
		"TrgmDoc",
		{ id: g.int8, body: g.str.bytes(256), pad: g.str.bytes(1600) },
		(r) => [r.id]
	)
	const TrgmEv = g.relation("TrgmEv", { id: g.int8, tag: AlnumTag }, (r) => [r.id])
	const TrgmAlnumLaw = g.denialConstraint("TrgmAlnumLaw", g.hidden, (r) => {
		const { id, tag } = r.vars({ e: TrgmEv }).e
		const { id: did, body } = r.vars({ d: TrgmDoc }).d
		return r
			.atom(TrgmEv, { id, tag })
			.atom(TrgmDoc, { id: did, body })
			.select(g.contains(body, tag))
			.project({ id })
	})

	const S = g.schema(
		rootName,
		[
			TestSession,
			TestVisit,
			TestPart,
			TestMember,
			Presence,
			PartEnd,
			PartStretch,
			TestPresented,
			PartBudget,
			PartCheck,
			Doc,
			Verdict,
			BadFlag,
			Assigned,
			ItemDoc,
			BadItem,
			ApprovedItem,
			NowSession,
			R1,
			R2,
			R3,
			R4,
			R5,
			R6,
			R7,
			R8,
			Ev,
			Config,
			Tier,
			Transfer,
			LatPool,
			LatEv,
			LatCapAgg,
			TrgmDoc,
			TrgmEv
		],
		[FirstVisitBound, AssignedApproved, WideNowLaw, TransferCap, LatCap, TrgmAlnumLaw]
	)

	const recordStretch = g.updateProgram(
		"recordStretch",
		S,
		g.call,
		g
			.transition(S)
			.params({ rows: g.tuplesOf(PartStretch) })
			.changes((u, p) => [u.insert(PartStretch, p.rows)]),
		[],
		[],
		() => []
	)

	const assignDoc = g.updateProgram(
		"assignDoc",
		S,
		g.call,
		g
			.transition(S)
			.params({ rows: g.tuplesOf(Assigned) })
			.changes((u, p) => [u.insert(Assigned, p.rows)]),
		[],
		[],
		() => []
	)

	const recordEv = g.updateProgram(
		"recordEv",
		S,
		g.call,
		g
			.transition(S)
			.params({ rows: g.tuplesOf(Ev) })
			.changes((u, p) => [u.insert(Ev, p.rows)]),
		[],
		[],
		() => []
	)

	const recordTransfer = g.updateProgram(
		"recordTransfer",
		S,
		g.call,
		g
			.transition(S)
			.params({ rows: g.tuplesOf(Transfer) })
			.changes((u, p) => [u.insert(Transfer, p.rows)]),
		[],
		[],
		() => []
	)

	const recordLatEv = g.updateProgram(
		"recordLatEv",
		S,
		g.call,
		g
			.transition(S)
			.params({ rows: g.tuplesOf(LatEv) })
			.changes((u, p) => [u.insert(LatEv, p.rows)]),
		[],
		[],
		() => []
	)

	const recordTrgmEv = g.updateProgram(
		"recordTrgmEv",
		S,
		g.call,
		g
			.transition(S)
			.params({ id: g.int8, tag: AlnumTag })
			.changes((u, p) => [u.insert(TrgmEv, (r) => r.project({ id: p.id, tag: p.tag }))]),
		[],
		[],
		() => []
	)

	const user = g.principal(
		"user",
		S,
		[],
		[],
		[recordStretch, assignDoc, recordEv, recordTransfer, recordLatEv, recordTrgmEv],
		[],
		[],
		[
			g.policy(PartStretch, g.allTuples),
			g.policy(Assigned, g.allTuples),
			g.policy(Ev, g.allTuples),
			g.policy(Transfer, g.allTuples),
			g.policy(LatEv, g.allTuples),
			g.policy(TrgmEv, g.allTuples)
		],
		[],
		[]
	)
	const app = g.loginRole("app", S, [user], 4, 1_000)
	const module = `${rootName}.schema.ts`
	const described = descOf(checkoutRoot, [
		{ module, export: rootName, value: S },
		{ module, export: "AlnumTag", value: AlnumTag },
		{ module, export: "recordStretch", value: recordStretch },
		{ module, export: "assignDoc", value: assignDoc },
		{ module, export: "recordEv", value: recordEv },
		{ module, export: "recordTransfer", value: recordTransfer },
		{ module, export: "recordLatEv", value: recordLatEv },
		{ module, export: "recordTrgmEv", value: recordTrgmEv },
		{ module, export: "user", value: user },
		{ module, export: "app", value: app }
	])
	assert.ok(described.kind === "described", "the JudgeBound schema is described")
	const [input] = described.inputs
	const written = encodeInput(defined(input, "one installation"))
	return written.kind === "text" ? written.text : assert.fail(written.refusal.message)
}

/** Encodes a single-installation schema from its exports for public API compile probes. */
const encodeApiSchema = (
	checkoutRoot: string,
	label: string,
	exportsList: Parameters<typeof descOf>[1]
): string => {
	const described = descOf(checkoutRoot, exportsList)
	assert.ok(described.kind === "described", `${label} schema is described`)
	const [input] = described.inputs
	const written = encodeInput(defined(input, `${label} installation`))
	return written.kind === "text" ? written.text : assert.fail(written.refusal.message)
}

/** Boundary shapes exercised through the public `@bjornpagen/grizzle-schema` API. */
const boundaryShapes = [
	"ungroupedSum",
	"constPkExists",
	"constKeyChain",
	"constLateral",
	"constNonKeyOffConst",
	"item2CompositeOk",
	"item3ConstLateralOk",
	"rangeOnlyRefused",
	"guardConstRefused",
	"uGuardConstOk",
	"derivedKeyUnpinned",
	"trigramShortRefused",
	"trigramLen2Refused",
	"trigramLen3Refused",
	"trigramDot3Refused",
	"trigramBang3Refused",
	"trigramWord3Refused",
	"trigramUnderscore3Refused",
	"trigramA2BangRefused",
	"trigramAlnum3Ok"
] as const

type BoundaryShape = (typeof boundaryShapes)[number]

/** Builds the encoded description for one public `@bjornpagen/grizzle-schema` boundary shape. */
const boundaryInputFor = (checkoutRoot: string, shape: BoundaryShape): string => {
	switch (shape) {
		case "ungroupedSum": {
			const Account = g.relation("Account", { kind: g.int8, id: g.int8, balance: g.int8 }, (r) => [
				r.kind,
				r.id
			])
			const Transfer = g.relation("Transfer", { id: g.int8, amount: g.int8 }, (r) => [r.id])
			const KindTotal = g.derivedRelation("KindTotal", (r) => {
				const { balance } = r.vars({ a: Account }).a
				return r.atom(Account, { kind: 1n, balance }).project({ total: r.sum(balance) })
			})
			const TotalCap = g.denialConstraint("TotalCap", g.disclosed, (r) => {
				const { id, amount } = r.vars({ t: Transfer }).t
				const { total } = r.vars({ kt: KindTotal }).kt
				return r
					.atom(Transfer, { id, amount })
					.atom(KindTotal, { total })
					.select(g.gt(g.add(total, g.cast(g.integral, amount)), g.integral.of(1_000n)))
					.project({ id })
			})
			const S = g.schema("LawUngroupedApi", [Account, Transfer, KindTotal], [TotalCap])
			const addTransfer = g.updateProgram(
				"addTransfer",
				S,
				g.call,
				g
					.transition(S)
					.params({ rows: g.tuplesOf(Transfer) })
					.changes((u, p) => [u.insert(Transfer, p.rows)]),
				[],
				[],
				() => []
			)
			const writer = g.principal(
				"writer",
				S,
				[],
				[],
				[addTransfer],
				[],
				[],
				[g.policy(Transfer, g.allTuples)],
				[],
				[]
			)
			const app = g.loginRole("app", S, [writer], 4, 1_000)
			const module = "LawUngroupedApi.schema.ts"
			return encodeApiSchema(checkoutRoot, shape, [
				{ module, export: "LawUngroupedApi", value: S },
				{ module, export: "addTransfer", value: addTransfer },
				{ module, export: "writer", value: writer },
				{ module, export: "app", value: app }
			])
		}
		case "constPkExists": {
			const Config = g.relation("Config", { id: g.int8, frozen: g.bool }, (r) => [r.id])
			const Ev = g.relation("Ev", { id: g.int8 }, (r) => [r.id])
			const NoFrozenPk = g.denialConstraint("NoFrozenPk", g.disclosed, (r) => {
				const { id } = r.vars({ e: Ev }).e
				return r
					.atom(Ev, { id })
					.select(r.semijoin(Config, { id: 1n, frozen: true }))
					.project({ id })
			})
			const S = g.schema("ConstPkExistsApi", [Config, Ev], [NoFrozenPk])
			const addEv = g.updateProgram(
				"addEv",
				S,
				g.call,
				g
					.transition(S)
					.params({ rows: g.tuplesOf(Ev) })
					.changes((u, p) => [u.insert(Ev, p.rows)]),
				[],
				[],
				() => []
			)
			const writer = g.principal(
				"writer",
				S,
				[],
				[],
				[addEv],
				[],
				[],
				[g.policy(Ev, g.allTuples)],
				[],
				[]
			)
			const app = g.loginRole("app", S, [writer], 4, 1_000)
			const module = "ConstPkExistsApi.schema.ts"
			return encodeApiSchema(checkoutRoot, shape, [
				{ module, export: "ConstPkExistsApi", value: S },
				{ module, export: "addEv", value: addEv },
				{ module, export: "writer", value: writer },
				{ module, export: "app", value: app }
			])
		}
		case "constKeyChain": {
			const Config = g.relation("Config", { id: g.int8, tier: g.int8 }, (r) => [r.id])
			const Tier = g.relation("Tier", { id: g.int8, cap: g.int8 }, (r) => [r.id])
			const Transfer = g.relation("Transfer", { id: g.int8, amount: g.int8 }, (r) => [r.id])
			const TransferCap = g.denialConstraint("TransferCap", g.disclosed, (r) => {
				const { id, amount } = r.vars({ t: Transfer }).t
				const { tier } = r.vars({ c: Config }).c
				const { cap } = r.vars({ tr: Tier }).tr
				return r
					.atom(Transfer, { id, amount })
					.atom(Config, { id: 1n, tier })
					.atom(Tier, { id: tier, cap })
					.select(g.gt(amount, cap))
					.project({ id })
			})
			const S = g.schema("ConstKeyChainApi", [Config, Tier, Transfer], [TransferCap])
			const addTransfer = g.updateProgram(
				"addTransfer",
				S,
				g.call,
				g
					.transition(S)
					.params({ rows: g.tuplesOf(Transfer) })
					.changes((u, p) => [u.insert(Transfer, p.rows)]),
				[],
				[],
				() => []
			)
			const writer = g.principal(
				"writer",
				S,
				[],
				[],
				[addTransfer],
				[],
				[],
				[g.policy(Transfer, g.allTuples)],
				[],
				[]
			)
			const app = g.loginRole("app", S, [writer], 4, 1_000)
			const module = "ConstKeyChainApi.schema.ts"
			return encodeApiSchema(checkoutRoot, shape, [
				{ module, export: "ConstKeyChainApi", value: S },
				{ module, export: "addTransfer", value: addTransfer },
				{ module, export: "writer", value: writer },
				{ module, export: "app", value: app }
			])
		}
		case "constLateral": {
			const Config = g.relation("Config", { id: g.int8, tid: g.int8 }, (r) => [r.id])
			const T = g.relation("T", { id: g.int8, cap: g.int8 }, (r) => [r.id])
			const Ev = g.relation("Ev", { id: g.int8, amount: g.int8 }, (r) => [r.id])
			const TCap = g.derivedRelation("TCap", (r) => {
				const { id, cap } = r.vars({ t: T }).t
				return r.atom(T, { id, cap }).project({ id, maxCap: r.max(cap) })
			})
			const LatCap = g.denialConstraint("LatCap", g.disclosed, (r) => {
				const { id, amount } = r.vars({ e: Ev }).e
				const { tid } = r.vars({ c: Config }).c
				const { maxCap } = r.vars({ tc: TCap }).tc
				return r
					.atom(Ev, { id, amount })
					.atom(Config, { id: 1n, tid })
					.atom(TCap, { id: tid, maxCap })
					.select(g.gt(amount, maxCap))
					.project({ id })
			})
			const S = g.schema("ConstLateralApi", [Config, T, Ev, TCap], [LatCap])
			const addEv = g.updateProgram(
				"addEv",
				S,
				g.call,
				g
					.transition(S)
					.params({ rows: g.tuplesOf(Ev) })
					.changes((u, p) => [u.insert(Ev, p.rows)]),
				[],
				[],
				() => []
			)
			const writer = g.principal(
				"writer",
				S,
				[],
				[],
				[addEv],
				[],
				[],
				[g.policy(Ev, g.allTuples)],
				[],
				[]
			)
			const app = g.loginRole("app", S, [writer], 4, 1_000)
			const module = "ConstLateralApi.schema.ts"
			return encodeApiSchema(checkoutRoot, shape, [
				{ module, export: "ConstLateralApi", value: S },
				{ module, export: "addEv", value: addEv },
				{ module, export: "writer", value: writer },
				{ module, export: "app", value: app }
			])
		}
		case "constNonKeyOffConst": {
			const Config = g.relation("Config", { id: g.int8, status: g.int8 }, (r) => [r.id])
			const Orders = g.relation("Orders", { status: g.int8, id: g.int8, cap: g.int8 }, (r) => [
				r.status,
				r.id
			])
			const Transfer = g.relation("Transfer", { id: g.int8, amount: g.int8 }, (r) => [r.id])
			const NonKeyOffConst = g.denialConstraint("NonKeyOffConst", g.disclosed, (r) => {
				const { id, amount } = r.vars({ t: Transfer }).t
				const { status } = r.vars({ c: Config }).c
				const { cap } = r.vars({ o: Orders }).o
				return r
					.atom(Transfer, { id, amount })
					.atom(Config, { id: 1n, status })
					.atom(Orders, { status, cap })
					.select(g.gt(amount, cap))
					.project({ id })
			})
			const S = g.schema("ConstNonKeyApi", [Config, Orders, Transfer], [NonKeyOffConst])
			const addTransfer = g.updateProgram(
				"addTransfer",
				S,
				g.call,
				g
					.transition(S)
					.params({ rows: g.tuplesOf(Transfer) })
					.changes((u, p) => [u.insert(Transfer, p.rows)]),
				[],
				[],
				() => []
			)
			const writer = g.principal(
				"writer",
				S,
				[],
				[],
				[addTransfer],
				[],
				[],
				[g.policy(Transfer, g.allTuples)],
				[],
				[]
			)
			const app = g.loginRole("app", S, [writer], 4, 1_000)
			const module = "ConstNonKeyApi.schema.ts"
			return encodeApiSchema(checkoutRoot, shape, [
				{ module, export: "ConstNonKeyApi", value: S },
				{ module, export: "addTransfer", value: addTransfer },
				{ module, export: "writer", value: writer },
				{ module, export: "app", value: app }
			])
		}
		case "guardConstRefused": {
			const Config = g.relation("Config", { id: g.int8, open: g.bool }, (r) => [r.id])
			const Ev = g.relation("Ev", { id: g.int8 }, (r) => [r.id])
			const S = g.schema("GuardConstRefusedApi", [Config, Ev], [])
			const addEv = g.updateProgram(
				"addEv",
				S,
				g.call,
				g
					.transition(S)
					.params({ rows: g.tuplesOf(Ev) })
					.changes((u, p) => [
						u.insert(Ev, p.rows).where((_row, j) => j.semijoin(Config, { open: true }))
					]),
				[],
				[],
				() => []
			)
			const writer = g.principal(
				"writer",
				S,
				[],
				[],
				[addEv],
				[],
				[],
				[g.policy(Ev, g.allTuples), g.policy(Config, g.allTuples)],
				[],
				[]
			)
			const app = g.loginRole("app", S, [writer], 4, 1_000)
			const module = "GuardConstRefusedApi.schema.ts"
			return encodeApiSchema(checkoutRoot, shape, [
				{ module, export: "GuardConstRefusedApi", value: S },
				{ module, export: "addEv", value: addEv },
				{ module, export: "writer", value: writer },
				{ module, export: "app", value: app }
			])
		}
		case "uGuardConstOk": {
			const Config = g.relation("Config", { id: g.int8, open: g.bool }, (r) => [r.id])
			const Ev = g.relation("Ev", { id: g.int8 }, (r) => [r.id])
			const S = g.schema("UGuardConstOkApi", [Config, Ev], [])
			const addEv = g.updateProgram(
				"addEv",
				S,
				g.call,
				g
					.transition(S)
					.params({ rows: g.tuplesOf(Ev) })
					.changes((u, p) => [
						u.guard((r) => r.select(r.semijoin(Config, { open: true }))).insert(Ev, p.rows)
					]),
				[],
				[],
				() => []
			)
			const writer = g.principal(
				"writer",
				S,
				[],
				[],
				[addEv],
				[],
				[],
				[g.policy(Ev, g.allTuples), g.policy(Config, g.allTuples)],
				[],
				[]
			)
			const app = g.loginRole("app", S, [writer], 4, 1_000)
			const module = "UGuardConstOkApi.schema.ts"
			return encodeApiSchema(checkoutRoot, shape, [
				{ module, export: "UGuardConstOkApi", value: S },
				{ module, export: "addEv", value: addEv },
				{ module, export: "writer", value: writer },
				{ module, export: "app", value: app }
			])
		}
		case "derivedKeyUnpinned": {
			const Account = g.relation("Account", { kind: g.int8, id: g.int8, balance: g.int8 }, (r) => [
				r.kind,
				r.id
			])
			const Ev = g.relation("Ev", { id: g.int8, k: g.int8 }, (r) => [r.id])
			const DerivedWithKey = g.derivedRelationKeyed(
				"DerivedWithKey",
				(r) => {
					const { k } = r.vars({ e: Ev }).e
					const { balance } = r.vars({ a: Account }).a
					return r.atom(Ev, { k }).atom(Account, { kind: 1n, balance }).project({ k, balance })
				},
				(r) => [r.k]
			)
			const S = g.schema("DerivedKeyUnpApi", [Account, Ev, DerivedWithKey], [])
			const addEv = g.updateProgram(
				"addEv",
				S,
				g.call,
				g
					.transition(S)
					.params({ rows: g.tuplesOf(Ev) })
					.changes((u, p) => [u.insert(Ev, p.rows)]),
				[],
				[],
				() => []
			)
			const writer = g.principal(
				"writer",
				S,
				[],
				[],
				[addEv],
				[],
				[],
				[g.policy(Ev, g.allTuples)],
				[],
				[]
			)
			const app = g.loginRole("app", S, [writer], 4, 1_000)
			const module = "DerivedKeyUnpApi.schema.ts"
			return encodeApiSchema(checkoutRoot, shape, [
				{ module, export: "DerivedKeyUnpApi", value: S },
				{ module, export: "addEv", value: addEv },
				{ module, export: "writer", value: writer },
				{ module, export: "app", value: app }
			])
		}
		case "item2CompositeOk": {
			const Config = g.relation("Config", { id: g.int8, status: g.int8 }, (r) => [r.id])
			const Attempt = g.relation("Attempt", { status: g.int8, tenant: g.int8, id: g.int8 }, (r) => [
				r.status,
				r.tenant,
				r.id
			])
			const Ev = g.relation("Ev", { tenant: g.int8, id: g.int8 }, (r) => [r.tenant, r.id])
			const CompositeLaw = g.denialConstraint("CompositeLaw", g.disclosed, (r) => {
				const { tenant, id } = r.vars({ e: Ev }).e
				const { status } = r.vars({ c: Config }).c
				return r
					.atom(Ev, { tenant, id })
					.atom(Config, { id: 1n, status })
					.select(r.semijoin(Attempt, { status, tenant }))
					.project({ id })
			})
			const S = g.schema("Item2CompositeApi", [Config, Attempt, Ev], [CompositeLaw])
			const addEv = g.updateProgram(
				"addEv",
				S,
				g.call,
				g
					.transition(S)
					.params({ tenant: g.int8, id: g.int8 })
					.changes((u, p) => [u.insert(Ev, (r) => r.project({ tenant: p.tenant, id: p.id }))]),
				[],
				[],
				() => []
			)
			const writer = g.principal(
				"writer",
				S,
				[],
				[],
				[addEv],
				[],
				[],
				[g.policy(Ev, g.allTuples)],
				[],
				[]
			)
			const app = g.loginRole("app", S, [writer], 4, 1_000)
			const module = "Item2CompositeApi.schema.ts"
			return encodeApiSchema(checkoutRoot, shape, [
				{ module, export: "Item2CompositeApi", value: S },
				{ module, export: "addEv", value: addEv },
				{ module, export: "writer", value: writer },
				{ module, export: "app", value: app }
			])
		}
		case "item3ConstLateralOk": {
			const Config = g.relation("Config", { id: g.int8, status: g.int8 }, (r) => [r.id])
			const Ev = g.relation("Ev", { id: g.int8, lim: g.int8 }, (r) => [r.id])
			const R1 = g.relation("R1", { id: g.int8, nxt: g.int8 }, (r) => [r.id])
			const R2 = g.relation("R2", { id: g.int8, nxt: g.int8 }, (r) => [r.id])
			const R3 = g.relation("R3", { id: g.int8, nxt: g.int8 }, (r) => [r.id])
			const R4 = g.relation("R4", { id: g.int8, nxt: g.int8 }, (r) => [r.id])
			const R5 = g.relation("R5", { id: g.int8, nxt: g.int8 }, (r) => [r.id])
			const R6 = g.relation("R6", { id: g.int8, nxt: g.int8 }, (r) => [r.id])
			const T = g.relation("T", { ev: g.int8, id: g.int8, v: g.int8 }, (r) => [r.ev, r.id])
			const T2 = g.relation("T2", { status: g.int8, id: g.int8, nxt: g.int8 }, (r) => [
				r.status,
				r.id
			])
			const TGroup = g.derivedRelation("TGroup", (r) => {
				const { ev, v } = r.vars({ t: T }).t
				return r.atom(T, { ev, v }).project({ ev, mx: r.max(v) })
			})
			const CheckLat = g.derivedRelation("CheckLat", (r) => {
				const { status, nxt: n0 } = r.vars({ t2: T2 }).t2
				const { nxt: n1 } = r.vars({ r1: R1 }).r1
				const { nxt: n2 } = r.vars({ r2: R2 }).r2
				const { nxt: n3 } = r.vars({ r3: R3 }).r3
				const { nxt: n4 } = r.vars({ r4: R4 }).r4
				const { nxt: n5 } = r.vars({ r5: R5 }).r5
				const { nxt: n6 } = r.vars({ r6: R6 }).r6
				const { lim } = r.vars({ e: Ev }).e
				const { mx } = r.vars({ tg: TGroup }).tg
				return r
					.atom(T2, { status, nxt: n0 })
					.atom(R1, { id: n0, nxt: n1 })
					.atom(R2, { id: n1, nxt: n2 })
					.atom(R3, { id: n2, nxt: n3 })
					.atom(R4, { id: n3, nxt: n4 })
					.atom(R5, { id: n4, nxt: n5 })
					.atom(R6, { id: n5, nxt: n6 })
					.atom(Ev, { id: n6, lim })
					.atom(TGroup, { ev: n6, mx })
					.select(g.gt(mx, lim))
					.project({ status })
			})
			const LatEnvLaw = g.denialConstraint("LatEnvLaw", g.disclosed, (r) => {
				const { status } = r.vars({ c: Config }).c
				return r
					.atom(Config, { id: 1n, status })
					.select(r.semijoin(CheckLat, { status }))
					.project({ status })
			})
			const S = g.schema(
				"Item3ConstLatApi",
				[Config, Ev, R1, R2, R3, R4, R5, R6, T, T2, TGroup, CheckLat],
				[LatEnvLaw]
			)
			const addEv = g.updateProgram(
				"addEv",
				S,
				g.call,
				g
					.transition(S)
					.params({ rows: g.tuplesOf(Ev) })
					.changes((u, p) => [u.insert(Ev, p.rows)]),
				[],
				[],
				() => []
			)
			const writer = g.principal(
				"writer",
				S,
				[],
				[],
				[addEv],
				[],
				[],
				[g.policy(Ev, g.allTuples)],
				[],
				[]
			)
			const app = g.loginRole("app", S, [writer], 4, 1_000)
			const module = "Item3ConstLatApi.schema.ts"
			return encodeApiSchema(checkoutRoot, shape, [
				{ module, export: "Item3ConstLatApi", value: S },
				{ module, export: "addEv", value: addEv },
				{ module, export: "writer", value: writer },
				{ module, export: "app", value: app }
			])
		}
		case "rangeOnlyRefused": {
			const Hold = g.relation("Hold", { status: g.int8, start: g.int8, id: g.int8 }, (r) => [
				r.status,
				r.start,
				r.id
			])
			const Ev = g.relation("Ev", { id: g.int8, at: g.int8 }, (r) => [r.id])
			const RangeOnlyLaw = g.denialConstraint("RangeOnlyLaw", g.disclosed, (r) => {
				const { id, at } = r.vars({ e: Ev }).e
				const { start } = r.vars({ h: Hold }).h
				return r
					.atom(Ev, { id, at })
					.atom(Hold, { status: 1n, start })
					.select(g.le(start, at))
					.project({ id })
			})
			const S = g.schema("RangeOnlyApi", [Hold, Ev], [RangeOnlyLaw])
			const addEv = g.updateProgram(
				"addEv",
				S,
				g.call,
				g
					.transition(S)
					.params({ rows: g.tuplesOf(Ev) })
					.changes((u, p) => [u.insert(Ev, p.rows)]),
				[],
				[],
				() => []
			)
			const writer = g.principal(
				"writer",
				S,
				[],
				[],
				[addEv],
				[],
				[],
				[g.policy(Ev, g.allTuples)],
				[],
				[]
			)
			const app = g.loginRole("app", S, [writer], 4, 1_000)
			const module = "RangeOnlyApi.schema.ts"
			return encodeApiSchema(checkoutRoot, shape, [
				{ module, export: "RangeOnlyApi", value: S },
				{ module, export: "addEv", value: addEv },
				{ module, export: "writer", value: writer },
				{ module, export: "app", value: app }
			])
		}
		case "trigramShortRefused":
		case "trigramLen2Refused":
		case "trigramLen3Refused":
		case "trigramDot3Refused":
		case "trigramBang3Refused":
		case "trigramWord3Refused":
		case "trigramUnderscore3Refused":
		case "trigramA2BangRefused":
		case "trigramAlnum3Ok": {
			const Tag =
				shape === "trigramShortRefused"
					? g.refinement("Tag", g.str.bytes(64))
					: shape === "trigramLen2Refused"
						? g.checkedRefinement("Tag", g.str.bytes(64), (v) =>
								g.ge(g.charLength(v), g.int4.of(2n))
							)
						: shape === "trigramLen3Refused"
							? g.checkedRefinement("Tag", g.str.bytes(64), (v) =>
									g.ge(g.charLength(v), g.int4.of(3n))
								)
							: shape === "trigramDot3Refused"
								? g.refinement("Tag", g.str.matching(g.regex("^.{3,64}$")))
								: shape === "trigramBang3Refused"
									? g.refinement("Tag", g.str.matching(g.regex("^!{3,10}$")))
									: shape === "trigramWord3Refused"
										? g.refinement("Tag", g.str.matching(g.regex("^\\w{3,20}$")))
										: shape === "trigramUnderscore3Refused"
											? g.refinement("Tag", g.str.matching(g.regex("^_{3,10}$")))
											: shape === "trigramA2BangRefused"
												? g.refinement("Tag", g.str.matching(g.regex("^a!{2,10}$")))
												: g.refinement("Tag", g.str.matching(g.regex("^[a-zA-Z0-9]{3,20}$")))
			const Doc = g.relation("Doc", { id: g.int8, body: g.str.bytes(256) }, (r) => [r.id])
			const Ev = g.relation("Ev", { id: g.int8, tag: Tag }, (r) => [r.id])
			const TrgmLaw = g.denialConstraint("TrgmLaw", g.disclosed, (r) => {
				const { id, tag } = r.vars({ e: Ev }).e
				const { id: did, body } = r.vars({ d: Doc }).d
				return r
					.atom(Ev, { id, tag })
					.atom(Doc, { id: did, body })
					.select(g.contains(body, tag))
					.project({ id })
			})
			const schemaName = `Trgm_${shape}`
			const S = g.schema(schemaName, [Doc, Ev], [TrgmLaw])
			const addEv = g.updateProgram(
				"addEv",
				S,
				g.call,
				g
					.transition(S)
					.params({ id: g.int8, tag: Tag })
					.changes((u, p) => [u.insert(Ev, (r) => r.project({ id: p.id, tag: p.tag }))]),
				[],
				[],
				() => []
			)
			const writer = g.principal(
				"writer",
				S,
				[],
				[],
				[addEv],
				[],
				[],
				[g.policy(Ev, g.allTuples)],
				[],
				[]
			)
			const app = g.loginRole("app", S, [writer], 4, 1_000)
			const module = `${schemaName}.schema.ts`
			return encodeApiSchema(checkoutRoot, shape, [
				{ module, export: schemaName, value: S },
				{ module, export: "Tag", value: Tag },
				{ module, export: "addEv", value: addEv },
				{ module, export: "writer", value: writer },
				{ module, export: "app", value: app }
			])
		}
	}
}

const seqScanAdviceRe = regex("\\bSEQ_SCAN\\(")

/** Extracts `"code:constraint"` from a node-postgres error without unsafe casts. */
const pgErrorTag = (e: unknown): string => {
	if (typeof e !== "object" || e === null) {
		return "NON_OBJECT"
	}
	const code = "code" in e && typeof e.code === "string" ? e.code : ""
	const constraint = "constraint" in e && typeof e.constraint === "string" ? e.constraint : ""
	return `${code}:${constraint}`
}

/** Reads a named member from a parsed JSON object. */
const jGet = (v: Json, key: string): Json | undefined =>
	isObject(v) ? v.members.get(key) : undefined

/** Reads a string member from a parsed JSON object. */
const jStr = (v: Json, key: string): string => {
	const m = jGet(v, key)
	return m !== undefined && typeof m === "string" ? m : ""
}

/** Reads a numeric member from a parsed JSON object. */
const jNum = (v: Json, key: string): number => {
	const m = jGet(v, key)
	return m !== undefined && isNumber(m) ? Number(m.text) : 0
}

/**
 * Derives `probesPerRow` directly from the encoded schema description: expands derived relations referenced by
 * `constraintName`'s violation rules (including `semijoin`/`antijoin` selections) and counts non-delta base-table
 * atoms. Zero hand-set per-law probe counts.
 */
const deriveProbesPerRow = (
	encodedDesc: string,
	constraintName: string,
	deltaTable: string
): number => {
	const parsed = readJson(encodedDesc)
	assert.ok(parsed.tag === "Read", "schema description must parse as JSON")
	const desc = defined(jGet(parsed.value, "description"), "description object")
	const schemas = jGet(desc, "schemas")
	assert.ok(schemas !== undefined && isArray(schemas), "schemas array")
	const schema = defined(schemas.items[0], "first schema")
	const relsVal = jGet(schema, "relations")
	const derivedBodies = new Map<string, Json>()
	if (relsVal !== undefined && isArray(relsVal)) {
		for (const r of relsVal.items) {
			const name = jStr(r, "name")
			const def = jGet(r, "definition")
			if (def !== undefined && jStr(def, "kind") === "derived") {
				const body = jGet(def, "body")
				if (body !== undefined) {
					derivedBodies.set(name, body)
				}
			}
		}
	}
	const countExpr = (e: Json, seen: ReadonlySet<string>): number => {
		const k = jStr(e, "kind")
		if (k === "semijoin" || k === "antijoin") {
			const src = jGet(e, "source")
			if (src !== undefined && jStr(src, "kind") === "relation") {
				return countRelRef(jStr(src, "name"), seen)
			}
			return 0
		}
		const args = jGet(e, "args")
		if (args !== undefined && isArray(args)) {
			return Arr.reduce(args.items, 0, (acc, a) => acc + countExpr(a, seen))
		}
		return 0
	}
	const countBody = (body: Json, seen: ReadonlySet<string>): number => {
		const arms = jGet(body, "arms")
		if (arms === undefined || !isArray(arms)) {
			return 0
		}
		let total = 0
		for (const arm of arms.items) {
			const atoms = jGet(arm, "atoms")
			if (atoms !== undefined && isArray(atoms)) {
				for (const atom of atoms.items) {
					const src = jGet(atom, "source")
					if (src !== undefined && jStr(src, "kind") === "relation") {
						total += countRelRef(jStr(src, "name"), seen)
					}
				}
			}
			const sel = jGet(arm, "selection")
			if (sel !== undefined && isArray(sel)) {
				for (const s of sel.items) {
					total += countExpr(s, seen)
				}
			}
		}
		return total
	}
	const countRelRef = (name: string, seen: ReadonlySet<string>): number => {
		const body = derivedBodies.get(name)
		if (body !== undefined) {
			if (seen.has(name)) {
				return 0
			}
			const next = new Set(seen)
			next.add(name)
			return countBody(body, next)
		}
		return name === deltaTable ? 0 : 1
	}
	const constraintsVal = jGet(schema, "constraints")
	assert.ok(constraintsVal !== undefined && isArray(constraintsVal), "constraints array")
	const found = Arr.findFirst(constraintsVal.items, (c) => jStr(c, "name") === constraintName)
	assert.ok(Option.isSome(found), `constraint ${constraintName} not found in schema`)
	if (Option.isNone(found)) {
		return assert.fail("unreachable")
	}
	const rule = defined(jGet(found.value, "rule"), `${constraintName}.rule`)
	const violations = defined(jGet(rule, "violations"), `${constraintName}.rule.violations`)
	const count = countBody(violations, new Set())
	assert.ok(count >= 1, `derived probesPerRow for ${constraintName} must be >= 1, got ${count}`)
	return count
}

/** Structural summary extracted from a PostgreSQL 19 `auto_explain` JSON plan tree. */
interface PlanMetrics {
	readonly queryText: string
	readonly totalBuffers: number
	readonly hasSeqScan: boolean
	readonly maxCteRows: number
	readonly relationScans: ReadonlyArray<{
		readonly relation: string
		readonly nodeType: string
		readonly totalRows: number
	}>
}

/** Parses one `auto_explain` JSON plan node tree without `JSON.parse` or regex SQL extraction. */
const parseAutoExplainPlan = (payload: string): Option.Option<PlanMetrics> => {
	const idx = Str.indexOf("{")(payload)
	if (Option.isNone(idx)) {
		return Option.none()
	}
	const read = readJson(Str.slice(idx.value)(payload))
	if (read.tag !== "Read") {
		return Option.none()
	}
	const queryText = jStr(read.value, "Query Text")
	const plan = jGet(read.value, "Plan")
	if (plan === undefined || !isObject(plan)) {
		return Option.none()
	}
	const totalBuffers = jNum(plan, "Shared Hit Blocks") + jNum(plan, "Shared Read Blocks")
	let hasSeqScan = false
	let maxCteRows = 0
	const relationScans: Array<{
		readonly relation: string
		readonly nodeType: string
		readonly totalRows: number
	}> = []
	const walk = (node: Json): void => {
		const nodeType = jStr(node, "Node Type")
		const rows = jNum(node, "Actual Rows")
		const loops = jNum(node, "Actual Loops")
		if (nodeType === "Seq Scan") {
			hasSeqScan = true
		}
		if (nodeType === "CTE Scan" && rows > maxCteRows) {
			maxCteRows = rows
		}
		const rel = jStr(node, "Relation Name")
		if (rel !== "") {
			relationScans.push({ relation: rel, nodeType, totalRows: rows * loops })
		}
		const children = jGet(node, "Plans")
		if (children !== undefined && isArray(children)) {
			for (const child of children.items) {
				walk(child)
			}
		}
	}
	walk(plan)
	return Option.some({ queryText, totalBuffers, hasSeqScan, maxCteRows, relationScans })
}

/** Measures the exact shared buffers of one whole-table heap scan of `"${rootName}"."${table}"` on PG19 (reading the unindexed `pad` column so PostgreSQL cannot bypass the heap via an index-only count). */
const measureWholeTableScanBuffers = (admin: Pg.Client, rootName: string, table: string) =>
	Effect.gen(function* () {
		const lines = yield* query(
			admin,
			`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) SELECT sum(octet_length(pad)) FROM "${rootName}"."${table}"`
		)
		const read = readJson(Arr.join(lines, "\n"))
		assert.ok(read.tag === "Read" && isArray(read.value), `whole-scan EXPLAIN JSON for ${table}`)
		const top = defined(read.value.items[0], `EXPLAIN root item for ${table}`)
		const plan = defined(jGet(top, "Plan"), `EXPLAIN Plan for ${table}`)
		return jNum(plan, "Shared Hit Blocks") + jNum(plan, "Shared Read Blocks")
	})

/** Bulk-loads rows `fromId..toId` into every base table (including padded tables and `BadFlag`) and runs `ANALYZE`. */
const populateScale = (admin: Pg.Client, rootName: string, fromId: number, toId: number) =>
	Effect.gen(function* () {
		const sqls = [
			`INSERT INTO "${rootName}"."TestSession"(child, stage, pkg, path) SELECT g, 1, g, 1 FROM generate_series(${fromId}, ${toId}) g`,
			`INSERT INTO "${rootName}"."TestVisit"(child, stage, k, at, pad) SELECT g, 1, 0, 100, repeat('a', ${padBytes}) FROM generate_series(${fromId}, ${toId}) g`,
			`INSERT INTO "${rootName}"."TestPart"(pkg, path, start, mode) SELECT g, 1, g, 1 FROM generate_series(${fromId}, ${toId}) g`,
			`INSERT INTO "${rootName}"."TestMember"(pkg, path, part, item) SELECT g, 1, g, 1 FROM generate_series(${fromId}, ${toId}) g`,
			`INSERT INTO "${rootName}"."Presence"(child, stage, n, hi) SELECT g, 1, 0, 500 FROM generate_series(${fromId}, ${toId}) g`,
			`INSERT INTO "${rootName}"."PartEnd"(child, stage, part, at) SELECT g, 1, g, 200 FROM generate_series(${fromId}, ${toId}) g`,
			`INSERT INTO "${rootName}"."TestPresented"(child, stage, item, at) SELECT g, 1, 1, 150 FROM generate_series(${fromId}, ${toId}) g`,
			`INSERT INTO "${rootName}"."PartBudget"(child, stage, part, lim) SELECT g, 1, g, 1000 FROM generate_series(${fromId}, ${toId}) g`,
			`INSERT INTO "${rootName}"."PartCheck"(child, stage, part, tag) SELECT g, 1, g, 1 FROM generate_series(${fromId}, ${toId}) g`,
			`INSERT INTO "${rootName}"."Doc"(pkg, path, root, pad) SELECT g, 1, 0, repeat('a', ${padBytes}) FROM generate_series(${fromId}, ${toId}) g`,
			`INSERT INTO "${rootName}"."Verdict"(pkg, path, ok) SELECT g, 1, 1 FROM generate_series(${fromId}, ${toId}) g`,
			`INSERT INTO "${rootName}"."BadFlag"(pkg, path, code) SELECT g, 1, 2 FROM generate_series(${fromId}, ${toId}) g`,
			`INSERT INTO "${rootName}"."NowSession"(k, sid, uid, "expiresAt", pad) SELECT 0, g, g, timestamp '2000-01-01 00:00:00', repeat('a', ${padBytes}) FROM generate_series(${fromId}, ${toId}) g`,
			`INSERT INTO "${rootName}"."R1"(sid, a1) SELECT g, g FROM generate_series(${fromId}, ${toId}) g`,
			`INSERT INTO "${rootName}"."R2"(a1, a2) SELECT g, g FROM generate_series(${fromId}, ${toId}) g`,
			`INSERT INTO "${rootName}"."R3"(a2, a3) SELECT g, g FROM generate_series(${fromId}, ${toId}) g`,
			`INSERT INTO "${rootName}"."R4"(a3, a4) SELECT g, g FROM generate_series(${fromId}, ${toId}) g`,
			`INSERT INTO "${rootName}"."R5"(a4, a5) SELECT g, g FROM generate_series(${fromId}, ${toId}) g`,
			`INSERT INTO "${rootName}"."R6"(a5, a6) SELECT g, g FROM generate_series(${fromId}, ${toId}) g`,
			`INSERT INTO "${rootName}"."R7"(a6, a7) SELECT g, g FROM generate_series(${fromId}, ${toId}) g`,
			`INSERT INTO "${rootName}"."R8"(a7, a8) SELECT g, g FROM generate_series(${fromId}, ${toId}) g`,
			`INSERT INTO "${rootName}"."Config"(id, tier) SELECT g, g FROM generate_series(${fromId}, ${toId}) g`,
			`INSERT INTO "${rootName}"."Tier"(id, cap, pad) SELECT g, 1000, repeat('a', ${padBytes}) FROM generate_series(${fromId}, ${toId}) g`,
			`INSERT INTO "${rootName}"."LatPool"(id, seq, cap, pad) SELECT g, 1, 1000, repeat('a', ${padBytes}) FROM generate_series(${fromId}, ${toId}) g`,
			`INSERT INTO "${rootName}"."TrgmDoc"(id, body, pad) SELECT g, 'doc' || lpad(g::text, 7, '0') || 'item', repeat('a', ${padBytes}) FROM generate_series(${fromId}, ${toId}) g`
		]
		for (const s of sqls) {
			yield* query(admin, s)
		}
		yield* query(admin, "VACUUM ANALYZE")
	})

const runCase = (
	checkoutRoot: string,
	member: PgMember,
	database: string,
	rootName: string,
	targetChild: number,
	planAdvice: "on" | "off"
) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const encodedInput = judgeBoundInput(checkoutRoot, rootName)
		const { dir, descs } = yield* projectOf(checkoutRoot, [[rootName, encodedInput]])
		const config = `${dir}/grizzle.config.ts`
		const text = yield* fs.readFileString(config)
		yield* fs.writeFileString(
			config,
			Str.replace('planAdvice: "off"', `planAdvice: "${planAdvice}"`)(text)
		)
		const admin = yield* client(member, database)
		if (planAdvice === "on") {
			yield* query(
				admin,
				`ALTER DATABASE "${database}" SET session_preload_libraries = 'pg_plan_advice'`
			)
		}
		yield* installed(checkoutRoot, dir, descs, member, database)
		const role = yield* readRole(admin, rootName)

		const judgeRows = yield* query(
			admin,
			`SELECT p.proname, p.prosrc FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = '__grizzle__${rootName}' AND p.proname LIKE 'j\\_\\_%' ORDER BY p.proname`
		)
		assert.ok(judgeRows.length >= 6, `expected at least 6 judge functions, got ${judgeRows.length}`)
		for (const row of judgeRows) {
			const sep = defined(Str.indexOf("|")(row).pipe(Option.getOrUndefined), "judge row delimiter")
			const jname = Str.slice(0, sep)(row)
			const prosrc = Str.slice(sep + 1)(row)
			if (planAdvice === "on") {
				assert.ok(
					Str.includes("pg_plan_advice.advice")(prosrc),
					`judge ${jname} must carry pg_plan_advice.advice under planAdvice: "on":\n${prosrc}`
				)
				assert.ok(!seqScanAdviceRe.test(prosrc), `judge ${jname} advises SEQ_SCAN:\n${prosrc}`)
			}
		}

		const findWriteFn = (targetTable: string) =>
			Effect.map(
				query(
					admin,
					`SELECT format('%I.%I', n.nspname, p.proname) FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = '__grizzle__${rootName}' AND p.proname LIKE 'w\\_\\_%' AND p.prosrc LIKE '%INSERT INTO "${rootName}"."${targetTable}"%'`
				),
				(rows) =>
					defined(Arr.head(rows).pipe(Option.getOrUndefined), `${targetTable} write function`)
			)

		const stretchW = yield* findWriteFn("PartStretch")
		const assignW = yield* findWriteFn("Assigned")
		const evW = yield* findWriteFn("Ev")
		const transferW = yield* findWriteFn("Transfer")
		const latEvW = yield* findWriteFn("LatEv")
		const trgmEvW = yield* findWriteFn("TrgmEv")

		const stretchSpec = yield* rowParamSpec(admin, stretchW)
		const assignSpec = yield* rowParamSpec(admin, assignW)
		const evSpec = yield* rowParamSpec(admin, evW)
		const transferSpec = yield* rowParamSpec(admin, transferW)
		const latEvSpec = yield* rowParamSpec(admin, latEvW)

		const makeStretchBatch = (k: number): string =>
			rowArraySql(
				stretchSpec,
				Array.from({ length: k }, (_, j) => {
					const id = targetChild + j
					return { child: String(id), stage: "1", part: String(id), n: "0", win: "500" }
				})
			)
		const makeAssignBatch = (k: number): string =>
			rowArraySql(
				assignSpec,
				Array.from({ length: k }, (_, j) => {
					const id = targetChild + j
					return { child: String(id), pkg: String(id), path: "1" }
				})
			)
		const makeEvBatch = (k: number): string =>
			rowArraySql(
				evSpec,
				Array.from({ length: k }, (_, j) => {
					const id = targetChild + j
					return { a8: String(id), eid: String(id), tag: "1" }
				})
			)
		const makeTransferBatch = (k: number): string =>
			rowArraySql(
				transferSpec,
				Array.from({ length: k }, (_, j) => {
					const id = targetChild + j
					return { id: String(id), amount: "500" }
				})
			)
		const makeLatEvBatch = (k: number): string =>
			rowArraySql(
				latEvSpec,
				Array.from({ length: k }, (_, j) => {
					const id = targetChild + j
					return { id: String(id), amount: "500" }
				})
			)
		const makeTrgmEvArgs = (id: number, tag: string): string =>
			`${String(id)}::int8, '${tag}'::"${rootName}"."AlnumTag"`

		/**
		 * Executes the installed write function (invoking its installed `j__*` judge directly inside PostgreSQL 19)
		 * under `auto_explain` JSON logging, capturing the exact executed plan and buffer counts of the installed
		 * judge statement and any `pg_plan_advice.feedback_warnings` notices, then rolling back.
		 */
		const observeInstalledJudge = (
			writeFn: string,
			batchArg: string,
			primaryTable: string,
			label: string
		) =>
			Effect.gen(function* () {
				const session = yield* client(member, database)
				const explainPlans: Array<PlanMetrics> = []
				const feedbackWarnings: Array<string> = []
				session.on("notice", (n) => {
					const msg = n.message ?? ""
					if (Str.includes("plan:")(msg)) {
						const parsed = parseAutoExplainPlan(msg)
						if (Option.isSome(parsed)) {
							explainPlans.push(parsed.value)
						}
					} else if (msg !== "") {
						feedbackWarnings.push(`${msg}: ${n.detail ?? ""}`)
					}
				})
				yield* query(session, "BEGIN")
				yield* query(session, "LOAD 'auto_explain'")
				yield* query(session, "SET LOCAL client_min_messages = notice")
				yield* query(session, "SET LOCAL auto_explain.log_min_duration = 0")
				yield* query(session, "SET LOCAL auto_explain.log_analyze = on")
				yield* query(session, "SET LOCAL auto_explain.log_buffers = on")
				yield* query(session, "SET LOCAL auto_explain.log_nested_statements = on")
				yield* query(session, "SET LOCAL auto_explain.log_format = json")
				yield* query(session, "SET LOCAL auto_explain.log_level = notice")
				if (planAdvice === "on") {
					yield* query(session, "SET LOCAL pg_plan_advice.feedback_warnings = on")
				}
				yield* query(session, "SELECT pg_catalog.set_config('grizzle_r.claims', '{}', true)")
				yield* query(session, `SET LOCAL ROLE "${role}"`)
				yield* query(session, `SELECT ${writeFn}(${batchArg})`)
				yield* query(session, "ROLLBACK")
				if (planAdvice === "on") {
					assert.deepEqual(
						feedbackWarnings,
						[],
						`${label}: unexpected pg_plan_advice feedback warnings`
					)
				}
				const matched = Arr.filter(
					explainPlans,
					(p) =>
						Str.includes("coalesce(array_agg(")(p.queryText) &&
						Str.includes(`"${rootName}"."${primaryTable}"`)(p.queryText)
				)
				assert.equal(
					matched.length,
					1,
					`${label}: expected exactly 1 installed judge execution touching ${primaryTable}, observed ${matched.length}`
				)
				return defined(matched[0], `${label}: matched installed judge plan`)
			})

		const lawSpecs = [
			{
				name: "FirstVisitBound",
				writeFn: stretchW,
				deltaTable: "PartStretch",
				primaryTable: "TestVisit",
				probesPerRow: deriveProbesPerRow(encodedInput, "FirstVisitBound", "PartStretch"),
				batch: makeStretchBatch
			},
			{
				name: "AssignedApproved",
				writeFn: assignW,
				deltaTable: "Assigned",
				primaryTable: "Doc",
				probesPerRow: deriveProbesPerRow(encodedInput, "AssignedApproved", "Assigned"),
				batch: makeAssignBatch
			},
			{
				name: "WideNowLaw",
				writeFn: evW,
				deltaTable: "Ev",
				primaryTable: "NowSession",
				probesPerRow: deriveProbesPerRow(encodedInput, "WideNowLaw", "Ev"),
				batch: makeEvBatch
			},
			{
				name: "TransferCap",
				writeFn: transferW,
				deltaTable: "Transfer",
				primaryTable: "Tier",
				probesPerRow: deriveProbesPerRow(encodedInput, "TransferCap", "Transfer"),
				batch: makeTransferBatch
			},
			{
				name: "LatCap",
				writeFn: latEvW,
				deltaTable: "LatEv",
				primaryTable: "LatPool",
				probesPerRow: deriveProbesPerRow(encodedInput, "LatCap", "LatEv"),
				batch: makeLatEvBatch
			},
			{
				name: "TrgmAlnumLaw",
				writeFn: trgmEvW,
				deltaTable: "TrgmEv",
				primaryTable: "TrgmDoc",
				probesPerRow: deriveProbesPerRow(encodedInput, "TrgmAlnumLaw", "TrgmEv"),
				batch: () => makeTrgmEvArgs(targetChild, "z00"),
				ks: singleDeltaSizes
			}
		] as const

		yield* populateScale(admin, rootName, 1, smallScaleRows)
		const smallWholeScans = new Map<string, number>()
		for (const law of lawSpecs) {
			smallWholeScans.set(
				law.primaryTable,
				yield* measureWholeTableScanBuffers(admin, rootName, law.primaryTable)
			)
		}
		const smallResults = new Map<string, number>()
		for (const law of lawSpecs) {
			const wholeScanBuf = defined(
				smallWholeScans.get(law.primaryTable),
				`16k whole-scan buffers for ${law.primaryTable}`
			)
			const ks = "ks" in law ? law.ks : deltaSizes
			for (const k of ks) {
				const label = `${law.name}@16k(k=${k},${planAdvice})`
				const metrics = yield* observeInstalledJudge(
					law.writeFn,
					law.batch(k),
					law.primaryTable,
					label
				)
				const budget = judgeBufferBudget(k, smallScaleRows, law.probesPerRow)
				assert.ok(
					budget < wholeScanBuf,
					`${label}: budget ${budget} must stay strictly below whole-table scan of ${law.primaryTable} (${wholeScanBuf} buffers)`
				)
				assert.ok(!metrics.hasSeqScan, `${label}: unexpected Seq Scan in installed judge plan`)
				assert.ok(
					metrics.maxCteRows <= k,
					`${label}: CTE Scan returned ${metrics.maxCteRows} rows (max k=${k})`
				)
				assert.ok(
					metrics.totalBuffers <= budget,
					`${label}: buffers ${metrics.totalBuffers} exceeded O(k log n) ceiling ${budget} (whole scan=${wholeScanBuf})`
				)
				if (law.name === "WideNowLaw") {
					const sessScans = Arr.filter(metrics.relationScans, (s) => s.relation === "NowSession")
					assert.ok(
						sessScans.length >= 1 &&
							Arr.every(
								sessScans,
								(s) =>
									(s.nodeType === "Index Scan" || s.nodeType === "Index Only Scan") &&
									s.totalRows <= k
							),
						`${label}: NowSession must be probed via index scan with totalRows <= ${k}, got: ${JSON.stringify(sessScans)}`
					)
				}
				smallResults.set(`${law.name}:${k}`, metrics.totalBuffers)
			}
		}

		yield* populateScale(admin, rootName, smallScaleRows + 1, largeScaleRows)
		const largeWholeScans = new Map<string, number>()
		for (const law of lawSpecs) {
			largeWholeScans.set(
				law.primaryTable,
				yield* measureWholeTableScanBuffers(admin, rootName, law.primaryTable)
			)
		}
		for (const law of lawSpecs) {
			const wholeScanBuf = defined(
				largeWholeScans.get(law.primaryTable),
				`100k whole-scan buffers for ${law.primaryTable}`
			)
			const ks = "ks" in law ? law.ks : deltaSizes
			for (const k of ks) {
				const label = `${law.name}@100k(k=${k},${planAdvice})`
				const metrics = yield* observeInstalledJudge(
					law.writeFn,
					law.batch(k),
					law.primaryTable,
					label
				)
				const budget = judgeBufferBudget(k, largeScaleRows, law.probesPerRow)
				assert.ok(
					budget < wholeScanBuf,
					`${label}: budget ${budget} must stay strictly below whole-table scan of ${law.primaryTable} (${wholeScanBuf} buffers)`
				)
				assert.ok(!metrics.hasSeqScan, `${label}: unexpected Seq Scan in installed judge plan`)
				assert.ok(
					metrics.maxCteRows <= k,
					`${label}: CTE Scan returned ${metrics.maxCteRows} rows (max k=${k})`
				)
				assert.ok(
					metrics.totalBuffers <= budget,
					`${label}: buffers ${metrics.totalBuffers} exceeded O(k log n) ceiling ${budget} (whole scan=${wholeScanBuf})`
				)
				const smallBuf = defined(
					smallResults.get(`${law.name}:${k}`),
					`baseline 16k buffer count for ${law.name}:${k}`
				)
				const scaleCeiling = smallBuf * maxScaleGrowthFactor + scaleGrowthSlack
				assert.ok(
					metrics.totalBuffers <= scaleCeiling,
					`${label}: buffers grew from ${smallBuf} (16k) to ${metrics.totalBuffers} (100k), exceeding O(log n) ceiling ${scaleCeiling}`
				)
			}
		}

		const session = yield* client(member, database)
		const warnings: Array<string> = []
		session.on("notice", (n) => {
			warnings.push(`${n.message ?? ""}: ${n.detail ?? ""}`)
		})

		const setAdviceFeedback = (s: Pg.Client) =>
			planAdvice === "on"
				? query(s, "SET LOCAL pg_plan_advice.feedback_warnings = on")
				: Effect.void

		yield* begin(session, role)
		yield* setAdviceFeedback(session)
		yield* query(session, `SELECT ${stretchW}(${makeStretchBatch(1)})`)
		yield* query(session, "COMMIT")

		yield* begin(session, role)
		yield* setAdviceFeedback(session)
		yield* query(session, `SELECT ${assignW}(${makeAssignBatch(1)})`)
		yield* query(session, "COMMIT")

		yield* begin(session, role)
		yield* setAdviceFeedback(session)
		yield* query(session, `SELECT ${evW}(${makeEvBatch(1)})`)
		yield* query(session, "COMMIT")

		yield* begin(session, role)
		yield* setAdviceFeedback(session)
		yield* query(session, `SELECT ${transferW}(${makeTransferBatch(1)})`)
		yield* query(session, "COMMIT")

		yield* begin(session, role)
		yield* setAdviceFeedback(session)
		yield* query(session, `SELECT ${latEvW}(${makeLatEvBatch(1)})`)
		yield* query(session, "COMMIT")

		yield* begin(session, role)
		yield* setAdviceFeedback(session)
		yield* query(session, `SELECT ${trgmEvW}(${makeTrgmEvArgs(targetChild, "z00")})`)
		yield* query(session, "COMMIT")

		/**
		 * Runs `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)` on `sqlText` and returns total shared buffers, used to contrast
		 * a non-alphanumeric trigram needle (`'!!!'`, scanning the whole 100k table) with a 3-alnum needle (`'z00'`).
		 */
		const explainQueryBuffers = (sqlText: string) =>
			Effect.gen(function* () {
				const lines = yield* query(admin, `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${sqlText}`)
				const read = readJson(Arr.join(lines, "\n"))
				assert.ok(read.tag === "Read" && isArray(read.value), `EXPLAIN JSON for ${sqlText}`)
				const top = defined(read.value.items[0], `EXPLAIN root item for ${sqlText}`)
				const plan = defined(jGet(top, "Plan"), `EXPLAIN Plan for ${sqlText}`)
				return jNum(plan, "Shared Hit Blocks") + jNum(plan, "Shared Read Blocks")
			})
		const trgmWholeScanBuf = defined(
			largeWholeScans.get("TrgmDoc"),
			"100k whole-scan buffers for TrgmDoc"
		)
		const nonAlnumBuf = yield* explainQueryBuffers(
			`SELECT id FROM "${rootName}"."TrgmDoc" WHERE body LIKE '%!!!%'`
		)
		const alnumBuf = yield* explainQueryBuffers(
			`SELECT id FROM "${rootName}"."TrgmDoc" WHERE body LIKE '%z00%'`
		)
		assert.ok(
			nonAlnumBuf >= trgmWholeScanBuf,
			`non-alnum trigram needle '!!!' must scan whole 100k TrgmDoc (>= ${trgmWholeScanBuf} buffers), got ${nonAlnumBuf}`
		)
		assert.ok(
			alnumBuf <= 16,
			`3-alnum trigram needle 'z00' must stay point-bounded (<= 16 buffers), got ${alnumBuf}`
		)

		const runRefused = (writeFn: string, argSql: string) =>
			Effect.gen(function* () {
				yield* begin(session, role)
				yield* setAdviceFeedback(session)
				const tag = yield* Effect.tryPromise({
					try: () => session.query(`SELECT ${writeFn}(${argSql})`),
					catch: (e) => pgErrorTag(e)
				}).pipe(
					Effect.match({
						onFailure: (errTag) => errTag,
						onSuccess: () => "NO_ERROR"
					})
				)
				yield* query(session, "ROLLBACK")
				return tag
			})

		const badStretch = rowArraySql(stretchSpec, [
			{
				child: String(targetChild + 1),
				stage: "1",
				part: String(targetChild + 1),
				n: "0",
				win: "2000"
			}
		])
		assert.equal(
			yield* runRefused(stretchW, badStretch),
			"23514:FirstVisitBound",
			"violating PartStretch must be refused by FirstVisitBound"
		)

		const badAssignMissing = rowArraySql(assignSpec, [
			{ child: String(targetChild), pkg: "999999999", path: "1" }
		])
		assert.equal(
			yield* runRefused(assignW, badAssignMissing),
			"23514:AssignedApproved",
			"unapproved Assigned must be refused by AssignedApproved"
		)

		yield* query(
			admin,
			`INSERT INTO "${rootName}"."BadFlag"(pkg, path, code) VALUES (${targetChild + 2}, 1, 1)`
		)
		const badAssignFlagged = rowArraySql(assignSpec, [
			{ child: String(targetChild + 2), pkg: String(targetChild + 2), path: "1" }
		])
		assert.equal(
			yield* runRefused(assignW, badAssignFlagged),
			"23514:AssignedApproved",
			"Assigned whose Doc+Verdict exist but BadFlag(code=1) disqualifies it via nested antijoin BadItem must be refused"
		)

		yield* query(
			admin,
			`UPDATE "${rootName}"."NowSession" SET "expiresAt" = timestamp '2099-01-01 00:00:00' WHERE k = 0 AND sid = ${targetChild + 1}`
		)
		const badEv = rowArraySql(evSpec, [
			{ a8: String(targetChild + 1), eid: String(targetChild + 1), tag: "1" }
		])
		assert.equal(
			yield* runRefused(evW, badEv),
			"23514:WideNowLaw",
			"violating Ev must be refused by WideNowLaw"
		)

		const badTransfer = rowArraySql(transferSpec, [{ id: String(targetChild + 1), amount: "1500" }])
		assert.equal(
			yield* runRefused(transferW, badTransfer),
			"23514:TransferCap",
			"violating Transfer (amount > Tier.cap via Config[id=1]) must be refused by TransferCap"
		)

		const badLatEv = rowArraySql(latEvSpec, [{ id: String(targetChild + 1), amount: "1500" }])
		assert.equal(
			yield* runRefused(latEvW, badLatEv),
			"23514:LatCap",
			"violating LatEv (amount > LatCapAgg.maxCap via Config[id=1] lateral) must be refused by LatCap"
		)

		const badTrgmEv = makeTrgmEvArgs(targetChild + 1, "doc0000001")
		assert.equal(
			yield* runRefused(trgmEvW, badTrgmEv),
			"23514:TrgmAlnumLaw",
			"violating TrgmEv (matching TrgmDoc body via 3-alnum trigram) must be refused by TrgmAlnumLaw"
		)

		if (planAdvice === "on") {
			assert.deepEqual(
				warnings,
				[],
				"zero pg_plan_advice feedback warnings across all judge executions"
			)
		}
	})

const deltaBoundCases = [
	{ targetChild: 1, planAdvice: "on" as const },
	{ targetChild: 500, planAdvice: "off" as const }
] as const

/**
 * Every installed write judge stays delta-bound (`O(k log n)` shared buffers strictly below whole-table scan at EVERY
 * `(law, scale, k)` rung including `k = 100`, 0 `Seq Scan`, `CTE Scan <= k`, 0 advice warnings under `planAdvice: "on"`,
 * and verified live under BOTH `planAdvice: "on"` AND `planAdvice: "off"` across `FirstVisitBound`, `AssignedApproved`,
 * `WideNowLaw`, `TransferCap`, `LatCap` constant-keyed lateral, and `TrgmAlnumLaw` 3-alnum trigram).
 */
export const judgeStaysDeltaBoundAtScale = property.exhaust(
	finite((source) => source.draw(element(deltaBoundCases))),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [],
		check:
			({ db, checkout }) =>
			({ targetChild, planAdvice }) =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const clone = yield* db
						const rootName = planAdvice === "on" ? "JudgeBoundOn" : "JudgeBoundOff"
						yield* runCase(
							checkoutRoot,
							clone.member,
							clone.name,
							rootName,
							targetChild,
							planAdvice
						).pipe(Effect.ensuring(dropRoles(clone.member, clone.name, rootName)))
					})
				),
		oracle: {
			kind: "specification",
			name: "installed PG19 auto_explain JSON plans and shared buffers across k=1,10,100 and 16k -> 100k rows strictly below whole-table scan under planAdvice on and off"
		},
		box: "10-relation FirstVisitBound, WideNowLaw (expiresAt>now()), nested-antijoin AssignedApproved (with BadFlag), TransferCap (const-key chain), LatCap (const-key lateral), and TrgmAlnumLaw (3-alnum trigram + non-alnum contrast) across k=1,10,100, 16k -> 100k rows, planAdvice on and off",
		kept: [],
		kills: [
			{
				file: "compiler/src/Grizzle/Plan/Enumerate.idr",
				original:
					"reachedFor (PinSeeding env) fenceLvl rg c prov = pinReachedWith env fenceLvl rg c prov",
				replacement: "reachedFor (PinSeeding _) _ rg c prov = reachedWith rg c prov",
				why: "Replacing PinSeeding reachability with DefaultSeeding's allows wide-region partitioning to materialize unpinned whole-table CTEs, failing FirstVisitBound/WideNowLaw."
			},
			{
				file: "packages/schema/src/rule.ts",
				original:
					'antijoin: (source, bindings) => readingAs(joined("antijoin", source, bindings)),',
				replacement:
					'antijoin: (source, bindings) => readingAs(joined("semijoin", source, bindings)),',
				why: "Lowering antijoin as semijoin inverts AssignedApproved and BadItem, caught by the live valid/violating and BadFlag write checks."
			}
		]
	}
)

/**
 * Public `@bjornpagen/grizzle-schema` boundary matrix: verifies tagged `GZ0409` vs `generated` vs `GZ0090` (never ICE)
 * across ungrouped aggregate, constant PK `EXISTS`, constant-keyed chain, constant-keyed lateral, non-key off constant,
 * composite access (`needs = PinConst` + own dynamic key), constant-outer lateral with shared `PinEnv`, write guards,
 * `derivedRelationKeyed` unpinned `PrimaryKeyOf`, and trigram `Contains` needles (3 consecutive ASCII alphanumerics).
 */
export const wholeTableLawRefusedNotIce = property.exhaust(
	finite((source) => source.draw(element(boundaryShapes))),
	{
		needs: { checkout: Checkout.dir },
		situations: [],
		check:
			({ checkout }) =>
			(shape) =>
				Effect.scoped(
					Effect.gen(function* () {
						const fs = yield* FileSystem.FileSystem
						const path = yield* Path.Path
						const checkoutRoot = yield* checkout
						const directBin = `${checkoutRoot}/compiler/build/exec/grizzle-compile`
						const engineRoot = (yield* fs.exists(directBin))
							? checkoutRoot
							: path.dirname(
									path.dirname(
										yield* fs
											.realPath(`${checkoutRoot}/node_modules/.pnpm`)
											.pipe(Effect.orElseSucceed(() => `${checkoutRoot}/node_modules/.pnpm`))
									)
								)
						const engine = yield* caseEngine(engineRoot)
						const input = boundaryInputFor(checkoutRoot, shape)
						const answer = yield* exchange(
							engine,
							requestLine({
								kind: "generate",
								installations: [
									{
										input,
										history: { kind: "fresh" },
										planAdvice: "on",
										installer: "bootstrapSuperuser"
									}
								]
							})
						)
						const expectRefused = (code: string, mustContain: ReadonlyArray<string>): void => {
							assert.equal(
								answer.kind,
								"refused",
								`${shape} must return tagged refusal ${code}, not ${answer.kind}: ${JSON.stringify(answer)}`
							)
							if (answer.kind !== "refused") {
								return assert.fail("unreachable")
							}
							assert.ok(
								Arr.some(
									answer.refusals,
									(r) =>
										r.code === code && Arr.every(mustContain, (tok) => Str.includes(tok)(r.message))
								),
								`${shape}: expected ${code} naming ${Arr.join(mustContain, ", ")}, got: ${JSON.stringify(answer.refusals)}`
							)
						}
						switch (shape) {
							case "ungroupedSum":
								expectRefused("GZ0409", ["TotalCap", "Account"])
								break
							case "constNonKeyOffConst":
								expectRefused("GZ0409", ["NonKeyOffConst", "Orders"])
								break
							case "guardConstRefused":
								expectRefused("GZ0090", ["guard"])
								break
							case "derivedKeyUnpinned":
								expectRefused("GZ0409", ["DerivedWithKey", "Account"])
								break
							case "rangeOnlyRefused":
								expectRefused("GZ0409", ["RangeOnlyLaw", "Hold"])
								break
							case "trigramShortRefused":
							case "trigramLen2Refused":
							case "trigramLen3Refused":
							case "trigramDot3Refused":
							case "trigramBang3Refused":
							case "trigramWord3Refused":
							case "trigramUnderscore3Refused":
							case "trigramA2BangRefused":
								expectRefused("GZ0409", ["TrgmLaw", "Doc", "3 consecutive ASCII alphanumeric"])
								break
							case "item2CompositeOk":
							case "item3ConstLateralOk": {
								assert.equal(
									answer.kind,
									"generated",
									`${shape} must compile cleanly (never ICE or false refusal): ${JSON.stringify(answer)}`
								)
								const migAns = yield* exchange(
									engine,
									requestLine({
										kind: "migrateNew",
										installations: [
											{
												installed: {
													input,
													history: { kind: "fresh" },
													planAdvice: "on",
													installer: "bootstrapSuperuser"
												},
												folder: "1_init",
												retirePredecessor: { kind: "none" },
												steps: []
											}
										],
										authorization: {
											contract: false,
											renames: [],
											drops: [],
											fills: [],
											reshapes: []
										}
									})
								)
								assert.equal(
									migAns.kind,
									"migrations",
									`${shape}: migrateNew must succeed: ${JSON.stringify(migAns)}`
								)
								if (migAns.kind !== "migrations") {
									return assert.fail("unreachable")
								}
								const draft = defined(migAns.migrations[0], `${shape}: one migration draft`)
								assert.equal(draft.change.kind, "folder", `${shape}: fresh folder change`)
								if (draft.change.kind !== "folder") {
									return assert.fail("unreachable")
								}
								const ddl = Arr.join(
									Arr.map(draft.change.files, (f) => f.text),
									"\n"
								)
								if (shape === "item2CompositeOk") {
									assert.ok(
										!Str.includes('ON "Item2CompositeApi"."Attempt" USING btree ("tenant")')(ddl) &&
											Str.includes("INDEX_ONLY_SCAN(")(ddl),
										`item2CompositeOk must seek Attempt composite primary key (status, tenant), not a single-column tenant index:\n${ddl}`
									)
								} else {
									assert.ok(
										Str.includes('ON "Item3ConstLatApi"."T2" USING btree ("nxt", "status")')(ddl) &&
											Str.includes("LATERAL (")(ddl),
										`item3ConstLateralOk must emit LATERAL under Config[id=1] seeking T2 on (nxt, status):\n${ddl}`
									)
								}
								break
							}
							case "constPkExists":
							case "constKeyChain":
							case "constLateral":
							case "uGuardConstOk":
							case "trigramAlnum3Ok":
								assert.equal(
									answer.kind,
									"generated",
									`${shape} must compile cleanly (never ICE or false refusal): ${JSON.stringify(answer)}`
								)
								break
						}
					})
				),
		oracle: {
			kind: "specification",
			name: "public @bjornpagen/grizzle-schema generate and migrateNew response across all 20 judge-pin boundary shapes (GZ0409 vs GZ0090 vs generated, zero ICE)"
		},
		box: "20 public API boundary shapes: ungrouped sum, const PK EXISTS, const-key chain, const lateral, non-key off const, composite PinConst+own-key seek, const-outer FencedTestSide lateral shared PinEnv, range-only refusal, row guard vs u.guard, derivedRelationKeyed PrimaryKeyOf, and trigram 3-alnum vs non-alnum needles",
		kept: [],
		kills: [
			{
				file: "compiler/src/Grizzle/Plan/Catalogue.idr",
				original: "            refuseAt site (ConstraintCheckReadsWhole target w.path rel reason)",
				replacement: "            Done ()",
				why: "Bypassing checkJudgePin's GZ0409 refusal lets unpinned whole-table constraints compile instead of refusing GZ0409."
			},
			{
				file: "compiler/src/Grizzle/Analysis/Closure.idr",
				original:
					"  if best >= minTrigramAlnumRun then TrigramNeedlePinned else TrigramNeedleUnproven",
				replacement: "  TrigramNeedlePinned",
				why: "Admitting every trigram needle without proving 3 consecutive ASCII alphanumerics lets non-alnum/char_length>=3 needles compile instead of refusing GZ0409."
			},
			{
				file: "compiler/src/Grizzle/Plan/Node.idr",
				original:
					"            PinConst => standalonePinLevel env.outerLevel env.provLevel ScansBounded a.visits a.pin",
				replacement:
					"            PinConst => if isConstantBound a.visits then PinConst else PinUnpinned",
				why: "Ignoring an access's own dynamic key when its needed provider is PinConst classifies Attempt's composite (status, tenant) PK seek as unpinned, falsely refusing item2CompositeOk with GZ0409."
			},
			{
				file: "compiler/src/Grizzle/Plan/Rel.idr",
				original:
					"                PinSeeding _ => andB (not (elem reg seen)) (provHere == ft.plannedProv)",
				replacement: "                PinSeeding _ => not (elem reg seen)",
				why: "Skipping FencedTestSide re-planning under PinConst leaves item3ConstLateralOk planned with PinDyn outer row, materializing unpinned {T2, R1} and failing compilation of a lawful schema."
			}
		]
	}
)
