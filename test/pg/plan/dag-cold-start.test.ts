/**
 * Linear O(D + R) SQL generation, zero-warning PG19 plan advice, and empty-delta judge guarding for DAG-shaped write
 * programs on stock PostgreSQL 19 under `pg_plan_advice.feedback_warnings = on`:
 *
 * 1. Metis-presence-shape 5-put DAG (`openVisit -> openPart (2 arms + PriorPart) -> latestWindows -> signReadings ->
 *    staleReadings -> presenceReadings -> signWindows (3 arms) -> presenceClocks (5 arms) / presenceStretches ->
 *    beacon` writing 5 relations in one stratum, plus set-wise denial `PartStretchInClock` lowering to a `j__*` judge):
 *    - `beacon`'s `w__*` function body stays within linear byte / `TestPart` / `SELECT` budgets (baseline before the
 *      fix was 1,418,478 B, 1,581 `TestPart` refs, 3,500 `SELECT`s, 764 ms cold 1st call);
 *    - `beacon` guards its split-read `j__*` judge and replay checks with `IF cardinality(p__...) > 0 THEN`;
 *    - cold first call (empty `PartStretch` delta) and warm follow-up calls (both same window and new window writing a
 *      `PartStretch` row) succeed with zero `pg_plan_advice` feedback warnings and exact oracle rows;
 *    - a violating `PartStretch` write enters the guarded `j__*` judge and raises SQLSTATE 23514 naming
 *      `PartStretchInClock`.
 * 2. Parameterized multi-arm diamond DAG (`d = 2, 4, 8`, `2^d` unfolded paths) compiled with `planAdvice: "on"`:
 *    - emitted `w__*` function bytes grow linearly across `d = 2 -> 4 -> 8`, scanning `"Item"` at most twice (never
 *      `2^d`) and omitting unread `"secret"` columns;
 *    - depth-8 `writeDag` executes on PG19 cold and warm sessions with zero advice warnings and exact oracle rows.
 *
 * Oracle: hand-evaluated relational algebra over seeded rows, PostgreSQL 19 `pg_plan_advice.feedback_warnings`, and
 * deterministic linear-growth SQL/AST budgets.
 */

import { requestLine } from "@bjornpagen/grizzle-engine/protocol"
import * as g from "@bjornpagen/grizzle-schema"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { encodeInput } from "@bjornpagen/grizzle-schema/wire"
import { assert, defined } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { aimed, array, element, finite, type Gen, int } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import {
	Database,
	type PgMember,
	Template,
	type TemplateDatabase
} from "@bjornpagen/testing/resources"
import { regex } from "arkregex"
import { Array as Arr, Effect, FileSystem, Option, Order, String as Str } from "effect"
import type * as Pg from "pg"
import { type Engine, exchange } from "#cli/engine.ts"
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
import { openResidentEngine } from "#test/support/engine.ts"
import { repoRoot } from "#test/support/files.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind measured
 * @evidence the empty template of test/pg/plan/write-advice.test.ts, built under the same budget.
 * @scope one template build of an empty database on one member
 */
const templateBudgetMillis = 30_000

/**
 * Maximum emitted PL/pgSQL function size in bytes for the 5-put Metis-presence-shape DAG (`beacon`).
 *
 * @limitKind measured
 * @owner linear DAG query hoisting (test/pg/plan/dag-cold-start.test.ts)
 * @unit bytes of the emitted `w__*` function source (`prosrc`)
 * @scope `DagPresence.beacon` compiled with `planAdvice: "on"`
 * @evidence 72,614 B after Pillar 1 + Pillar 2A + Pillar 3 vs 1,418,478 B before on `29ed52b861` (19.5x smaller)
 * @observed 2026-12-26
 * @environment metis-box, arm64 Linux, PG19
 * @decision generous linear ceiling (~1.65x measured), more than 11x below the exponential baseline
 * @revalidate presence DAG schema gains new branches or writes
 */
const maxPresenceFnBytes = 120_000

/**
 * Maximum `"TestPart"` table references in `beacon`'s emitted `w__*` function source.
 *
 * @limitKind measured
 * @owner linear DAG query hoisting (test/pg/plan/dag-cold-start.test.ts)
 * @unit occurrences of `"TestPart"` in `prosrc`
 * @scope `DagPresence.beacon` compiled with `planAdvice: "on"`
 * @evidence 40 occurrences after fix vs 1,581 occurrences before on `29ed52b861` (39.5x fewer)
 * @observed 2026-12-26
 * @environment metis-box, arm64 Linux, PG19
 * @decision 1.5x measured linear count, 26x below exponential baseline
 * @revalidate presence DAG schema changes
 */
const maxPresenceTestPartRefs = 60

/**
 * Maximum `SELECT ` occurrences in `beacon`'s emitted `w__*` function source.
 *
 * @limitKind measured
 * @owner linear DAG query hoisting (test/pg/plan/dag-cold-start.test.ts)
 * @unit occurrences of `SELECT ` in `prosrc`
 * @scope `DagPresence.beacon` compiled with `planAdvice: "on"`
 * @evidence 187 occurrences after fix vs 3,500 occurrences before on `29ed52b861` (18.7x fewer)
 * @observed 2026-12-26
 * @environment metis-box, arm64 Linux, PG19
 * @decision ~1.4x measured linear count, 13x below exponential baseline
 * @revalidate presence DAG schema changes
 */
const maxPresenceSelects = 260

/**
 * Maximum emitted `w__*` DDL statement length in bytes for a depth-8 multi-arm diamond DAG (256 unfolded paths).
 *
 * @limitKind measured
 * @owner linear DAG query hoisting (test/pg/plan/dag-cold-start.test.ts)
 * @unit bytes of the depth-8 `writeDag` `CREATE FUNCTION` DDL
 * @scope `DagDiamond.writeDag` at depth 8 compiled with `planAdvice: "on"`
 * @evidence linear O(d) hoisting emits ~12 KB at depth 8 (vs > 500 KB exponential)
 * @observed 2026-12-26
 * @environment metis-box, arm64 Linux, PG19
 * @decision generous linear bound for 8 shared CTE layers plus write checks and advice
 * @revalidate diamond DAG test shape changes
 */
const maxDiamond8FnBytes = 35_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "dag-cold-start",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const presenceRoot = "DagPresence"
const diamondRoot = "DagDiamond"
const shortText = g.str.bytes(64)

const countSubstr = (needle: string, haystack: string): number =>
	needle === "" ? 0 : Str.split(haystack, needle).length - 1

/** Builds the Metis-presence-shape 5-put DAG compile input with a set-wise `j__*` denial over `PartStretch`. */
const presenceInput = (checkoutRoot: string): string => {
	const StageGroup = g.lockGroup("StageGroup", { stage: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)
	const Sitting = g.relation("Sitting", { stage: g.int8, pkg: shortText, path: shortText }, (r) => [
		r.stage
	])
	const TestPart = g.relation(
		"TestPart",
		{ pkg: shortText, path: shortText, start: g.int8 },
		(r) => [r.pkg, r.path, r.start]
	)
	const TestVisit = g.relation("TestVisit", { stage: g.int8, k: g.int8, at: g.int8 }, (r) => [
		r.stage,
		r.k
	])
	const TestSuspension = g.relation("TestSuspension", { stage: g.int8, k: g.int8 }, (r) => [
		r.stage,
		r.k
	])
	const PartEnd = g.relation("PartEnd", { stage: g.int8, part: g.int8, at: g.int8 }, (r) => [
		r.stage,
		r.part
	])
	const Presence = g.mutable(
		StageGroup,
		"Presence",
		{
			stage: g.int8,
			n: g.int8,
			k: g.int8,
			startAt: g.int8,
			endAt: g.int8,
			priorEnd: g.int8,
			priorK: g.int8,
			began: g.int8
		},
		(r) => [r.stage, r.n]
	)
	const PresenceLatest = g.mutable(
		StageGroup,
		"PresenceLatest",
		{ stage: g.int8, n: g.int8, k: g.int8 },
		(r) => [r.stage]
	)
	const PresenceSessionLast = g.mutable(
		StageGroup,
		"PresenceSessionLast",
		{ stage: g.int8, k: g.int8, n: g.int8 },
		(r) => [r.stage, r.k]
	)
	const PartClock = g.mutable(
		StageGroup,
		"PartClock",
		{
			stage: g.int8,
			part: g.int8,
			n: g.int8,
			window: g.int8,
			banked: g.int8,
			startAt: g.int8,
			endAt: g.int8
		},
		(r) => [r.stage, r.part]
	)
	const PartStretch = g.relation(
		"PartStretch",
		{
			stage: g.int8,
			part: g.int8,
			n: g.int8,
			window: g.int8,
			before: g.int8,
			startAt: g.int8,
			endAt: g.int8
		},
		(r) => [r.stage, r.part, r.n]
	)
	const PartRunOut = g.relation("PartRunOut", { stage: g.int8, part: g.int8 }, (r) => [
		r.stage,
		r.part
	])
	const PriorPart = g.derivedRelation("PriorPart", (r) => {
		const { pkg, path: p, start: part } = r.vars({ later: TestPart }).later
		const { start: before } = r.vars({ earlier: TestPart }).earlier
		return r
			.atom(TestPart, { pkg, path: p, start: part })
			.atom(TestPart, { pkg, path: p, start: before })
			.select(g.lt(before, part))
			.project({ pkg, path: p, part, prior: r.max(before) })
	})

	const PartStretchInClock = g.denialConstraint("PartStretchInClock", g.hidden, (r) => {
		const { stage, part, n } = r.vars({ ps: PartStretch }).ps
		return r
			.atom(PartStretch, { stage, part, n })
			.select(r.antijoin(PartClock, { stage, part }))
			.project({ stage, part, n })
	})

	const S = g.schema(
		presenceRoot,
		[
			Sitting,
			TestPart,
			TestVisit,
			TestSuspension,
			PartEnd,
			Presence,
			PresenceLatest,
			PresenceSessionLast,
			PartClock,
			PartStretch,
			PartRunOut,
			PriorPart
		],
		[StageGroup, PartStretchInClock]
	)

	const priorParts = g.query("priorParts", S).rule((r) => {
		const { pkg, path: p, start: part } = r.vars({ later: TestPart }).later
		const { start: before } = r.vars({ earlier: TestPart }).earlier
		return r
			.atom(TestPart, { pkg, path: p, start: part })
			.atom(TestPart, { pkg, path: p, start: before })
			.select(g.lt(before, part))
			.project({ pkg, path: p, part, prior: r.max(before) })
	})

	const finalParts = g.query("finalParts", S).rule((r) => {
		const { pkg, path: p, start: part } = r.vars({ tp: TestPart }).tp
		return r
			.atom(TestPart, { pkg, path: p, start: part })
			.select(r.antijoin(priorParts.bind({}), { pkg, path: p, prior: part }))
			.project({ pkg, path: p, part })
	})

	const sittingEnds = g.query("sittingEnds", S).rule((r) => {
		const { stage, part } = r.vars({ pe: PartEnd }).pe
		const { pkg, path: p } = r.vars({ s: Sitting }).s
		return r
			.atom(PartEnd, { stage, part })
			.atom(Sitting, { stage, pkg, path: p })
			.atom(finalParts.bind({}), { pkg, path: p, part })
			.project({ stage })
	})

	const sittingHeading = { stage: g.int8 }

	const openVisit = g
		.query("openVisit", S)
		.params({ sittings: g.relationParam(sittingHeading) })
		.rule((r, p) => {
			const { stage } = r.vars({ s: p.sittings }).s
			const { k } = r.vars({ v: TestVisit }).v
			return r
				.atom(p.sittings, { stage })
				.atom(TestVisit, { stage, k })
				.select(
					g.and(
						r.antijoin(TestSuspension, { stage, k }),
						r.antijoin(sittingEnds.bind({}), { stage })
					)
				)
				.project({ k, stage })
		})

	const openPart = g
		.query("openPart", S)
		.over([openVisit], {})
		.rule((r, _p, [open]) => {
			const { stage } = r.vars({ ov: open }).ov
			const { pkg, path: p } = r.vars({ s: Sitting }).s
			const { start: part } = r.vars({ tp: TestPart }).tp
			const { at: start } = r.vars({ tv: TestVisit }).tv
			return r
				.atom(open, { stage })
				.atom(Sitting, { stage, pkg, path: p })
				.atom(TestPart, { pkg, path: p, start: part })
				.atom(TestVisit, { stage, k: 0n, at: start })
				.select(
					g.and(r.antijoin(PriorPart, { pkg, path: p, part }), r.antijoin(PartEnd, { stage, part }))
				)
				.project({ part, stage, start })
		})
		.rule((r, _p, [open]) => {
			const { stage } = r.vars({ ov: open }).ov
			const { pkg, path: p } = r.vars({ s: Sitting }).s
			const { part, prior } = r.vars({ pp: PriorPart }).pp
			const { at: start } = r.vars({ pe: PartEnd }).pe
			return r
				.atom(open, { stage })
				.atom(Sitting, { stage, pkg, path: p })
				.atom(PriorPart, { pkg, path: p, part, prior })
				.atom(PartEnd, { stage, part: prior, at: start })
				.select(r.antijoin(PartEnd, { stage, part }))
				.project({ part, stage, start })
		})

	const latestWindows = g
		.query("latestWindows", S)
		.params({ sittings: g.relationParam(sittingHeading) })
		.rule((r, p) => {
			const { stage } = r.vars({ s: p.sittings }).s
			const { n } = r.vars({ pl: PresenceLatest }).pl
			const { k, startAt, endAt, priorEnd, priorK } = r.vars({ pr: Presence }).pr
			return r
				.atom(p.sittings, { stage })
				.atom(PresenceLatest, { stage, n })
				.atom(Presence, { stage, n, k, startAt, endAt, priorEnd, priorK })
				.project({ endAt, k, n, priorEnd, priorK, stage, startAt })
		})

	const signReadings = g
		.query("signReadings", S)
		.over([openPart, openVisit], { nowAt: g.int8 })
		.rule((r, p, [open, visit]) => {
			const { stage, part, start } = r.vars({ op: open }).op
			const { k } = r.vars({ ov: visit }).ov
			const { at: began } = r.vars({ tv: TestVisit }).tv
			return r
				.atom(open, { part, stage, start })
				.atom(visit, { k, stage })
				.atom(TestVisit, { stage, k, at: began })
				.project({ k, part, reading: g.greatest(p.nowAt, start, began), stage, start })
		})

	const staleReadings = g
		.query("staleReadings", S)
		.over([signReadings, latestWindows], {})
		.rule((r, _p, [signed, latest]) => {
			const { stage, reading } = r.vars({ sr: signed }).sr
			const { endAt } = r.vars({ lw: latest }).lw
			return r
				.atom(signed, { reading, stage })
				.atom(latest, { endAt, stage })
				.select(g.gt(endAt, reading))
				.project({ stage })
		})

	const presenceReadings = g
		.query("presenceReadings", S)
		.over([signReadings, staleReadings], {})
		.rule((r, _p, [signed, stale]) => {
			const { stage, k, part, reading, start } = r.vars({ sr: signed }).sr
			return r
				.atom(signed, { k, part, reading, stage, start })
				.select(r.antijoin(stale, { stage }))
				.project({ k, part, reading, stage, start })
		})

	const signWindows = g
		.query("signWindows", S)
		.over([presenceReadings, latestWindows], {})
		.rule((r, _p, [readings, latest]) => {
			const { stage, k, reading } = r.vars({ gr: readings }).gr
			const { startAt, endAt, n, priorEnd, priorK } = r.vars({ gw: latest }).gw
			const { at: began } = r.vars({ gv: TestVisit }).gv
			return r
				.atom(readings, { k, reading, stage })
				.atom(latest, { startAt, endAt, k, n, priorEnd, priorK, stage })
				.atom(TestVisit, { stage, k, at: began })
				.select(g.gt(g.add(endAt, 1000n), reading))
				.project({ began, endAt: g.add(reading, 1n), k, n, priorEnd, priorK, stage, startAt })
		})
		.rule((r, _p, [readings, latest]) => {
			const { stage, k, reading } = r.vars({ nr: readings }).nr
			const { endAt, k: latestK, n } = r.vars({ na: latest }).na
			const { at: began } = r.vars({ nv: TestVisit }).nv
			return r
				.atom(readings, { k, reading, stage })
				.atom(latest, { endAt, k: latestK, n, stage })
				.atom(TestVisit, { stage, k, at: began })
				.select(g.or(g.ne(latestK, k), g.le(g.add(endAt, 1000n), reading)))
				.project({
					began,
					endAt: g.add(reading, 1n),
					k,
					n: g.add(n, 1n),
					priorEnd: endAt,
					priorK: latestK,
					stage,
					startAt: reading
				})
		})
		.rule((r, _p, [readings]) => {
			const { stage, k, reading } = r.vars({ fr: readings }).fr
			const { at: began } = r.vars({ fv: TestVisit }).fv
			return r
				.atom(readings, { k, reading, stage })
				.atom(TestVisit, { stage, k, at: began })
				.select(r.antijoin(PresenceLatest, { stage }))
				.project({
					began,
					endAt: g.add(reading, 1n),
					k,
					n: g.int8.of(0n),
					priorEnd: reading,
					priorK: k,
					stage,
					startAt: reading
				})
		})

	const presenceClocks = g
		.query("presenceClocks", S)
		.over([signWindows, presenceReadings], {})
		.rule((r, _p, [windows, readings]) => {
			const { stage, n, startAt, endAt } = r.vars({ ow: windows }).ow
			const { part, start: partStart } = r.vars({ op: readings }).op
			const lo = g.greatest(startAt, partStart)
			return r
				.atom(windows, { endAt, n, stage, startAt })
				.atom(readings, { part, stage, start: partStart })
				.select(g.and(r.antijoin(PartClock, { part, stage }), g.lt(lo, endAt)))
				.project({
					banked: g.int8.of(0n),
					endAt,
					n: g.int8.of(0n),
					part,
					stage,
					startAt: lo,
					window: n
				})
		})
		.rule((r, _p, [windows, readings]) => {
			const { stage, n: window, endAt } = r.vars({ ew: windows }).ew
			const { part } = r.vars({ ep: readings }).ep
			const { banked, startAt, endAt: prevEnd, n } = r.vars({ ec: PartClock }).ec
			return r
				.atom(windows, { endAt, n: window, stage })
				.atom(readings, { part, stage })
				.atom(PartClock, { banked, endAt: prevEnd, n, part, stage, startAt, window })
				.select(g.and(g.gt(endAt, prevEnd), g.lt(startAt, endAt)))
				.project({ banked, endAt, n, part, stage, startAt, window })
		})
		.rule((r, _p, [windows, readings]) => {
			const { stage, n: window, startAt, endAt } = r.vars({ rw: windows }).rw
			const { part } = r.vars({ rp: readings }).rp
			const { banked, startAt: ps, endAt: pe, n, window: was } = r.vars({ rc: PartClock }).rc
			return r
				.atom(windows, { endAt, n: window, stage, startAt })
				.atom(readings, { part, stage })
				.atom(PartClock, { banked, endAt: pe, n, part, stage, startAt: ps, window: was })
				.select(
					g.and(g.ne(was, window), r.antijoin(PartRunOut, { part, stage }), g.lt(startAt, endAt))
				)
				.project({
					banked: g.add(banked, g.sub(pe, ps)),
					endAt,
					n: g.add(n, 1n),
					part,
					stage,
					startAt,
					window
				})
		})
		.rule((r, _p, [windows]) => {
			const { stage, n: window, endAt } = r.vars({ cw: windows }).cw
			const { part, banked, startAt, endAt: prevEnd, n } = r.vars({ cc: PartClock }).cc
			const { at: stop } = r.vars({ cs: PartEnd }).cs
			const hi = g.least(endAt, g.add(stop, 1n))
			return r
				.atom(windows, { endAt, n: window, stage })
				.atom(PartClock, { banked, endAt: prevEnd, n, part, stage, startAt, window })
				.atom(PartEnd, { at: stop, part, stage })
				.select(g.and(g.lt(prevEnd, hi), g.lt(startAt, hi)))
				.project({ banked, endAt: hi, n, part, stage, startAt, window })
		})
		.rule((r, _p, [windows]) => {
			const { stage, n: window, startAt, endAt } = r.vars({ nw: windows }).nw
			const { part, at: stop } = r.vars({ ns: PartEnd }).ns
			const hi = g.least(endAt, g.add(stop, 1n))
			return r
				.atom(windows, { endAt, n: window, stage, startAt })
				.atom(PartEnd, { at: stop, part, stage })
				.select(g.and(r.antijoin(PartClock, { part, stage }), g.lt(startAt, hi)))
				.project({
					banked: g.int8.of(0n),
					endAt: hi,
					n: g.int8.of(0n),
					part,
					stage,
					startAt,
					window
				})
		})

	const presenceStretches = g
		.query("presenceStretches", S)
		.over([signWindows, presenceReadings], {})
		.rule((r, _p, [windows, readings]) => {
			const { stage, n: window } = r.vars({ bw: windows }).bw
			const { part } = r.vars({ bp: readings }).bp
			const { banked, startAt, endAt, n, window: was } = r.vars({ bc: PartClock }).bc
			return r
				.atom(windows, { n: window, stage })
				.atom(readings, { part, stage })
				.atom(PartClock, { banked, endAt, n, part, stage, startAt, window: was })
				.select(g.and(g.ne(was, window), r.antijoin(PartRunOut, { part, stage })))
				.project({ before: banked, endAt, n, part, stage, startAt, window: was })
		})

	const beacon = g.updateProgram(
		"beacon",
		S,
		g.call,
		g
			.transition(S)
			.over([signWindows, presenceClocks, presenceStretches], {})
			.changes((u, _p, [windows, clocks, stretches]) => [
				u.put(Presence, (r) => {
					const row = r.vars({ w: windows }).w
					return r.atom(windows, row).select(g.lt(row.startAt, row.endAt)).project(row)
				}),
				u.put(PresenceLatest, (r) => {
					const { stage, k, n } = r.vars({ w: windows }).w
					return r.atom(windows, { k, n, stage }).project({ k, n, stage })
				}),
				u.put(PresenceSessionLast, (r) => {
					const { stage, k, n } = r.vars({ w: windows }).w
					return r.atom(windows, { k, n, stage }).project({ k, n, stage })
				}),
				u.put(PartClock, (r) => {
					const row = r.vars({ c: clocks }).c
					return r.atom(clocks, row).project(row)
				}),
				u.insert(PartStretch, (r) => {
					const row = r.vars({ st: stretches }).st
					return r.atom(stretches, row).project(row)
				})
			]),
		[],
		[],
		() => []
	)

	const seed = g.updateProgram(
		"seed",
		S,
		g.call,
		g
			.transition(S)
			.params({
				sittings: g.tuplesOf(Sitting),
				parts: g.tuplesOf(TestPart),
				visits: g.tuplesOf(TestVisit)
			})
			.changes((u, p) => [
				u.insert(Sitting, p.sittings),
				u.insert(TestPart, p.parts),
				u.insert(TestVisit, p.visits)
			]),
		[],
		[],
		() => []
	)

	const badStretch = g.updateProgram(
		"badStretch",
		S,
		g.call,
		g
			.transition(S)
			.params({ stretches: g.tuplesOf(PartStretch) })
			.changes((u, p) => [u.insert(PartStretch, p.stretches)]),
		[],
		[],
		() => []
	)

	const learner = g.principal(
		"learner",
		S,
		[],
		[],
		[seed, beacon, badStretch],
		[],
		[],
		[
			g.policy(Sitting, g.allTuples),
			g.policy(TestPart, g.allTuples),
			g.policy(TestVisit, g.allTuples),
			g.policy(TestSuspension, g.allTuples),
			g.policy(PartEnd, g.allTuples),
			g.policy(Presence, g.allTuples),
			g.policy(PresenceLatest, g.allTuples),
			g.policy(PresenceSessionLast, g.allTuples),
			g.policy(PartClock, g.allTuples),
			g.policy(PartStretch, g.allTuples),
			g.policy(PartRunOut, g.allTuples)
		],
		[],
		[]
	)
	const app = g.loginRole("app", S, [learner], 4, 1_000)
	const module = `${presenceRoot}.schema.ts`
	const described = descOf(checkoutRoot, [
		{ module, export: presenceRoot, value: S },
		{ module, export: "StageGroup", value: StageGroup },
		{ module, export: "PartStretchInClock", value: PartStretchInClock },
		{ module, export: "priorParts", value: priorParts },
		{ module, export: "finalParts", value: finalParts },
		{ module, export: "sittingEnds", value: sittingEnds },
		{ module, export: "openVisit", value: openVisit },
		{ module, export: "openPart", value: openPart },
		{ module, export: "latestWindows", value: latestWindows },
		{ module, export: "signReadings", value: signReadings },
		{ module, export: "staleReadings", value: staleReadings },
		{ module, export: "presenceReadings", value: presenceReadings },
		{ module, export: "signWindows", value: signWindows },
		{ module, export: "presenceClocks", value: presenceClocks },
		{ module, export: "presenceStretches", value: presenceStretches },
		{ module, export: "seed", value: seed },
		{ module, export: "beacon", value: beacon },
		{ module, export: "badStretch", value: badStretch },
		{ module, export: "learner", value: learner },
		{ module, export: "app", value: app }
	])
	assert.ok(described.kind === "described", "presence DAG schema is described")
	const [input] = described.inputs
	const written = encodeInput(defined(input, "one presence installation"))
	return written.kind === "text" ? written.text : assert.fail(written.refusal.message)
}

/** Builds a depth-2, depth-4, or depth-8 multi-arm diamond DAG compile input with unread `secret` column. */
const diamondInput = (checkoutRoot: string, depth: 2 | 4 | 8): string => {
	const OutGroup = g.lockGroup("OutGroup", { id: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)
	const Item = g.relation("Item", { id: g.int8, val: g.int8, secret: g.int8 }, (r) => [r.id])
	const Out = g.mutable(OutGroup, "Out", { id: g.int8, val: g.int8 }, (r) => [r.id])
	const S = g.schema(diamondRoot, [Item, Out], [OutGroup])

	const q0 = g
		.query("q0", S)
		.params({ k: g.int8 })
		.rule((r, p) => {
			const { val, secret } = r.vars({ it: Item }).it
			return r.atom(Item, { id: p.k, val, secret }).project({ id: p.k, val, secret })
		})

	const q1 = g
		.query("q1", S)
		.over([q0], {})
		.rule((r, _p, [src]) => {
			const { id, val } = r.vars({ a: src }).a
			return r.atom(src, { id, val }).select(g.ge(val, 1n)).project({ id, val })
		})
		.rule((r, _p, [src]) => {
			const { id, val } = r.vars({ b: src }).b
			return r.atom(src, { id, val }).select(g.lt(val, 1n)).project({ id, val })
		})

	const q2 = g
		.query("q2", S)
		.over([q1], {})
		.rule((r, _p, [src]) => {
			const { id, val } = r.vars({ a: src }).a
			return r.atom(src, { id, val }).select(g.ge(val, 2n)).project({ id, val })
		})
		.rule((r, _p, [src]) => {
			const { id, val } = r.vars({ b: src }).b
			return r.atom(src, { id, val }).select(g.lt(val, 2n)).project({ id, val })
		})

	const q3 = g
		.query("q3", S)
		.over([q2], {})
		.rule((r, _p, [src]) => {
			const { id, val } = r.vars({ a: src }).a
			return r.atom(src, { id, val }).select(g.ge(val, 3n)).project({ id, val })
		})
		.rule((r, _p, [src]) => {
			const { id, val } = r.vars({ b: src }).b
			return r.atom(src, { id, val }).select(g.lt(val, 3n)).project({ id, val })
		})

	const q4 = g
		.query("q4", S)
		.over([q3], {})
		.rule((r, _p, [src]) => {
			const { id, val } = r.vars({ a: src }).a
			return r.atom(src, { id, val }).select(g.ge(val, 4n)).project({ id, val })
		})
		.rule((r, _p, [src]) => {
			const { id, val } = r.vars({ b: src }).b
			return r.atom(src, { id, val }).select(g.lt(val, 4n)).project({ id, val })
		})

	const q5 = g
		.query("q5", S)
		.over([q4], {})
		.rule((r, _p, [src]) => {
			const { id, val } = r.vars({ a: src }).a
			return r.atom(src, { id, val }).select(g.ge(val, 5n)).project({ id, val })
		})
		.rule((r, _p, [src]) => {
			const { id, val } = r.vars({ b: src }).b
			return r.atom(src, { id, val }).select(g.lt(val, 5n)).project({ id, val })
		})

	const q6 = g
		.query("q6", S)
		.over([q5], {})
		.rule((r, _p, [src]) => {
			const { id, val } = r.vars({ a: src }).a
			return r.atom(src, { id, val }).select(g.ge(val, 6n)).project({ id, val })
		})
		.rule((r, _p, [src]) => {
			const { id, val } = r.vars({ b: src }).b
			return r.atom(src, { id, val }).select(g.lt(val, 6n)).project({ id, val })
		})

	const q7 = g
		.query("q7", S)
		.over([q6], {})
		.rule((r, _p, [src]) => {
			const { id, val } = r.vars({ a: src }).a
			return r.atom(src, { id, val }).select(g.ge(val, 7n)).project({ id, val })
		})
		.rule((r, _p, [src]) => {
			const { id, val } = r.vars({ b: src }).b
			return r.atom(src, { id, val }).select(g.lt(val, 7n)).project({ id, val })
		})

	const q8 = g
		.query("q8", S)
		.over([q7], {})
		.rule((r, _p, [src]) => {
			const { id, val } = r.vars({ a: src }).a
			return r.atom(src, { id, val }).select(g.ge(val, 8n)).project({ id, val })
		})
		.rule((r, _p, [src]) => {
			const { id, val } = r.vars({ b: src }).b
			return r.atom(src, { id, val }).select(g.lt(val, 8n)).project({ id, val })
		})

	const readDag =
		depth === 2
			? g
					.query("readDag", S)
					.over([q2], {})
					.rule((r, _p, [src]) => {
						const { id, val } = r.vars({ t: src }).t
						return r.atom(src, { id, val }).project({ id, val })
					})
			: depth === 4
				? g
						.query("readDag", S)
						.over([q4], {})
						.rule((r, _p, [src]) => {
							const { id, val } = r.vars({ t: src }).t
							return r.atom(src, { id, val }).project({ id, val })
						})
				: g
						.query("readDag", S)
						.over([q8], {})
						.rule((r, _p, [src]) => {
							const { id, val } = r.vars({ t: src }).t
							return r.atom(src, { id, val }).project({ id, val })
						})

	const writeDag = g.updateProgram(
		"writeDag",
		S,
		g.call,
		depth === 2
			? g
					.transition(S)
					.over([q2], {})
					.changes((u, _p, [src]) => [
						u.put(Out, (r) => {
							const { id, val } = r.vars({ t: src }).t
							return r.atom(src, { id, val }).project({ id, val })
						})
					])
			: depth === 4
				? g
						.transition(S)
						.over([q4], {})
						.changes((u, _p, [src]) => [
							u.put(Out, (r) => {
								const { id, val } = r.vars({ t: src }).t
								return r.atom(src, { id, val }).project({ id, val })
							})
						])
				: g
						.transition(S)
						.over([q8], {})
						.changes((u, _p, [src]) => [
							u.put(Out, (r) => {
								const { id, val } = r.vars({ t: src }).t
								return r.atom(src, { id, val }).project({ id, val })
							})
						]),
		[],
		[],
		() => []
	)

	const seedItems = g.updateProgram(
		"seedItems",
		S,
		g.call,
		g
			.transition(S)
			.params({ items: g.tuplesOf(Item) })
			.changes((u, p) => [u.insert(Item, p.items)]),
		[],
		[],
		() => []
	)

	const user = g.principal(
		"user",
		S,
		[],
		[readDag],
		[seedItems, writeDag],
		[],
		[],
		[g.policy(Item, g.allTuples), g.policy(Out, g.allTuples)],
		[],
		[]
	)
	const app = g.loginRole("app", S, [user], 4, 1_000)
	const module = `${diamondRoot}.schema.ts`
	const described = descOf(checkoutRoot, [
		{ module, export: diamondRoot, value: S },
		{ module, export: "OutGroup", value: OutGroup },
		{ module, export: "q0", value: q0 },
		{ module, export: "q1", value: q1 },
		{ module, export: "q2", value: q2 },
		...(depth >= 4
			? [
					{ module, export: "q3", value: q3 },
					{ module, export: "q4", value: q4 }
				]
			: []),
		...(depth >= 8
			? [
					{ module, export: "q5", value: q5 },
					{ module, export: "q6", value: q6 },
					{ module, export: "q7", value: q7 },
					{ module, export: "q8", value: q8 }
				]
			: []),
		{ module, export: "readDag", value: readDag },
		{ module, export: "seedItems", value: seedItems },
		{ module, export: "writeDag", value: writeDag },
		{ module, export: "user", value: user },
		{ module, export: "app", value: app }
	])
	assert.ok(
		described.kind === "described",
		`diamond depth ${String(depth)} is described: ${JSON.stringify(described)}`
	)
	const [input] = described.inputs
	const written = encodeInput(defined(input, `diamond ${String(depth)} installation`))
	return written.kind === "text" ? written.text : assert.fail(written.refusal.message)
}

/** Compiles one input via `engine` with `planAdvice: "on"` and returns `writeDag` DDL. */
const compileWriteDagSql = (engine: Engine, input: string) =>
	Effect.gen(function* () {
		const req = requestLine({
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
			authorization: { contract: false, renames: [], drops: [], fills: [], reshapes: [] }
		})
		const ans = yield* exchange(engine, req)
		assert.equal(ans.kind, "migrations", `engine failed: ${JSON.stringify(ans)}`)
		if (ans.kind !== "migrations") {
			return assert.fail("unreachable")
		}
		const [draft] = ans.migrations
		const change = defined(draft, "one diamond migration").change
		assert.equal(change.kind, "folder", "fresh installation emits a migration folder")
		if (change.kind !== "folder") {
			return assert.fail("unreachable")
		}
		const writeFnFile = defined(
			Arr.findFirst(change.files, (f) =>
				Str.includes('INSERT INTO "DagDiamond"."Out"')(f.text)
			).pipe(Option.getOrUndefined),
			"writeDag function SQL file"
		)
		return writeFnFile.text
	})

const writeFnByPredicate = (
	admin: Pg.Client,
	rootName: string,
	predicateSql: string,
	label: string
) =>
	Effect.map(
		query(
			admin,
			`SELECT format('%I.%I', n.nspname, p.proname) FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = '__grizzle__${rootName}' AND p.proname LIKE 'w\\_\\_%' AND ${predicateSql}`
		),
		(names) => {
			assert.equal(names.length, 1, `expected one write function for ${label}`)
			return defined(Arr.head(names).pipe(Option.getOrUndefined), label)
		}
	)

const sourceOf = (admin: Pg.Client, fn: string) =>
	Effect.map(
		query(admin, `SELECT prosrc FROM pg_catalog.pg_proc WHERE oid = '${fn}'::regproc`),
		(rows) => defined(Arr.head(rows).pipe(Option.getOrUndefined), fn)
	)

/** Calls a write function across cold (fresh connection) and warm calls under `feedback_warnings = on`. */
const callWithZeroWarnings = (
	member: PgMember,
	database: string,
	role: string,
	admin: Pg.Client,
	fn: string,
	callArgLists: ReadonlyArray<string>
) =>
	Effect.gen(function* () {
		const session = yield* client(member, database)
		const warnings: Array<string> = []
		session.on("notice", (n) => {
			warnings.push(`${n.message ?? ""}: ${n.detail ?? ""}`)
		})
		for (const args of callArgLists) {
			yield* begin(session, role)
			yield* query(session, "SET LOCAL pg_plan_advice.feedback_warnings = on")
			yield* query(session, `SELECT ${fn}(${args})`)
			yield* query(session, "COMMIT")
		}
		assert.deepEqual(
			warnings,
			[],
			`${fn}: zero pg_plan_advice feedback warnings across cold and warm calls.\nSOURCE:\n${yield* sourceOf(admin, fn)}`
		)
	})

/** Extracts `<sqlstate>:<constraint>` from a rejected `pg` query error without type assertions. */
const pgErrorTag = (err: unknown): string => {
	if (typeof err !== "object" || err === null) {
		return String(err)
	}
	const code = "code" in err && typeof err.code === "string" ? err.code : ""
	const constraint = "constraint" in err && typeof err.constraint === "string" ? err.constraint : ""
	return `${code}:${constraint}`
}

const runPresence = (checkoutRoot: string, member: PgMember, database: string) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const { dir, descs } = yield* projectOf(checkoutRoot, [
			[presenceRoot, presenceInput(checkoutRoot)]
		])
		const config = `${dir}/grizzle.config.ts`
		const text = yield* fs.readFileString(config)
		yield* fs.writeFileString(config, Str.replace('planAdvice: "off"', 'planAdvice: "on"')(text))
		const admin = yield* client(member, database)
		yield* query(
			admin,
			`ALTER DATABASE "${database}" SET session_preload_libraries = 'pg_plan_advice'`
		)
		yield* installed(checkoutRoot, dir, descs, member, database)
		const role = yield* readRole(admin, presenceRoot)

		const seedFn = yield* writeFnByPredicate(
			admin,
			presenceRoot,
			`p.prosrc LIKE '%INSERT INTO "DagPresence"."Sitting"%'`,
			"seed"
		)
		const beaconFn = yield* writeFnByPredicate(
			admin,
			presenceRoot,
			`p.prosrc LIKE '%INSERT INTO "DagPresence"."PartClock"%'`,
			"beacon"
		)
		const badStretchFn = yield* writeFnByPredicate(
			admin,
			presenceRoot,
			`p.prosrc LIKE '%INSERT INTO "DagPresence"."PartStretch"%' AND p.prosrc NOT LIKE '%INSERT INTO "DagPresence"."PartClock"%'`,
			"badStretch"
		)

		const beaconSrc = yield* sourceOf(admin, beaconFn)
		assert.ok(
			beaconSrc.length < maxPresenceFnBytes,
			`beacon prosrc (${String(beaconSrc.length)} B) must stay below ${String(maxPresenceFnBytes)} B`
		)
		const testPartCount = countSubstr('"TestPart"', beaconSrc)
		assert.ok(
			testPartCount < maxPresenceTestPartRefs,
			`beacon TestPart refs (${String(testPartCount)}) must stay below ${String(maxPresenceTestPartRefs)}`
		)
		const selectCount = countSubstr("SELECT ", beaconSrc)
		assert.ok(
			selectCount < maxPresenceSelects,
			`beacon SELECT count (${String(selectCount)}) must stay below ${String(maxPresenceSelects)}`
		)
		assert.ok(
			Str.includes("IF cardinality(p__")(beaconSrc) &&
				Str.includes("PartStretchInClock")(beaconSrc),
			"beacon must guard split-read commit-time j__* judges with IF cardinality(p__...) > 0"
		)

		const seedSpecRows = yield* query(
			admin,
			`SELECT pg_catalog.format_type(t.oid, NULL) FROM pg_catalog.pg_proc p CROSS JOIN unnest(p.proargtypes) WITH ORDINALITY AS u(ty, ord) JOIN pg_catalog.pg_type t ON t.oid = u.ty WHERE p.oid = '${seedFn}'::regproc ORDER BY u.ord`
		)
		const typeOf = (idx: number) =>
			Str.replace("[]", "")(defined(seedSpecRows[idx], `seed arg ${String(idx)}`))
		const seedCall = Arr.join(
			[
				`ARRAY[ROW('t1', 'p1', 0::int8)::${typeOf(0)}, ROW('t1', 'p1', 10::int8)::${typeOf(0)}]`,
				`ARRAY[ROW('t1', 'p1', 1::int8)::${typeOf(1)}]`,
				`ARRAY[ROW(100::int8, 0::int8, 1::int8)::${typeOf(2)}]`
			],
			", "
		)
		yield* callWithZeroWarnings(member, database, role, admin, seedFn, [seedCall])

		const beaconArgTypes = yield* query(
			admin,
			`SELECT pg_catalog.format_type(t.oid, NULL) FROM pg_catalog.pg_proc p CROSS JOIN unnest(p.proargtypes) WITH ORDINALITY AS u(ty, ord) JOIN pg_catalog.pg_type t ON t.oid = u.ty WHERE p.oid = '${beaconFn}'::regproc ORDER BY u.ord`
		)
		const sittingsElemType = Str.replace(
			"[]",
			""
		)(defined(beaconArgTypes[1], "beacon sittings arg type"))
		const sittingsArg = `ARRAY[ROW(1::int8)::${sittingsElemType}]`
		yield* callWithZeroWarnings(member, database, role, admin, beaconFn, [
			`500::int8, ${sittingsArg}`,
			`600::int8, ${sittingsArg}`,
			`2000::int8, ${sittingsArg}`
		])

		const presences = yield* query(
			admin,
			`SELECT stage || ':' || n || ':' || startAt || ':' || endAt FROM (SELECT "stage" AS stage, "n" AS n, "startAt" AS startAt, "endAt" AS endAt FROM "${presenceRoot}"."Presence" ORDER BY "stage", "n") AS q`
		)
		assert.deepEqual(
			presences,
			["1:0:500:601", "1:1:2000:2001"],
			"Presence windows match oracle across cold + warm beacon calls"
		)
		const stretches = yield* query(
			admin,
			`SELECT stage || ':' || part || ':' || n || ':' || startAt || ':' || endAt FROM (SELECT "stage" AS stage, "part" AS part, "n" AS n, "startAt" AS startAt, "endAt" AS endAt FROM "${presenceRoot}"."PartStretch" ORDER BY "stage", "part", "n") AS q`
		)
		assert.deepEqual(
			stretches,
			["1:0:0:500:601"],
			"PartStretch closed stretch matches oracle and passed guarded j__* judge"
		)

		const badSpec = yield* rowParamSpec(admin, badStretchFn)
		const badArg = rowArraySql(badSpec, [
			{ before: "0", endAt: "10", n: "0", part: "0", stage: "99", startAt: "5", window: "0" }
		])
		const badSession = yield* client(member, database)
		yield* begin(badSession, role)
		const errTag = yield* Effect.tryPromise({
			try: () => badSession.query(`SELECT ${badStretchFn}(${badArg})`),
			catch: (e) => pgErrorTag(e)
		}).pipe(
			Effect.match({
				onFailure: (tag) => tag,
				onSuccess: () => "NO_ERROR"
			})
		)
		yield* query(badSession, "ROLLBACK")
		assert.equal(
			errTag,
			"23514:PartStretchInClock",
			"violating PartStretch must raise 23514 PartStretchInClock"
		)
	})

const runDiamond = (checkoutRoot: string, member: PgMember, database: string) =>
	Effect.gen(function* () {
		const engine = yield* caseEngine(checkoutRoot)
		const d2 = yield* compileWriteDagSql(engine, diamondInput(checkoutRoot, 2))
		const d4 = yield* compileWriteDagSql(engine, diamondInput(checkoutRoot, 4))
		const d8 = yield* compileWriteDagSql(engine, diamondInput(checkoutRoot, 8))

		assert.ok(
			d8.length < maxDiamond8FnBytes,
			`depth-8 diamond writeDag (${String(d8.length)} B) must stay below ${String(maxDiamond8FnBytes)} B`
		)
		const delta24 = d4.length - d2.length
		const delta48 = d8.length - d4.length
		assert.ok(
			delta48 <= 3 * Math.max(delta24, 1) + 2048,
			`non-linear diamond growth d=2->4->8: d2=${String(d2.length)} d4=${String(d4.length)} d8=${String(d8.length)}`
		)
		assert.ok(
			countSubstr('"Item"', d8) <= 2,
			`depth-8 diamond writeDag scanned Item ${String(countSubstr('"Item"', d8))} times (expected <= 2)`
		)
		assert.ok(!Str.includes('"secret"')(d8), "hoisted QueryLet must not emit unread secret column")

		const fs = yield* FileSystem.FileSystem
		const { dir, descs } = yield* projectOf(checkoutRoot, [
			[diamondRoot, diamondInput(checkoutRoot, 8)]
		])
		const config = `${dir}/grizzle.config.ts`
		const text = yield* fs.readFileString(config)
		yield* fs.writeFileString(config, Str.replace('planAdvice: "off"', 'planAdvice: "on"')(text))
		const admin = yield* client(member, database)
		yield* query(
			admin,
			`ALTER DATABASE "${database}" SET session_preload_libraries = 'pg_plan_advice'`
		)
		yield* installed(checkoutRoot, dir, descs, member, database)
		const role = yield* readRole(admin, diamondRoot)

		const seedFn = yield* writeFnByPredicate(
			admin,
			diamondRoot,
			`p.prosrc LIKE '%INSERT INTO "DagDiamond"."Item"%'`,
			"seedItems"
		)
		const writeFn = yield* writeFnByPredicate(
			admin,
			diamondRoot,
			`p.prosrc LIKE '%INSERT INTO "DagDiamond"."Out"%'`,
			"writeDag"
		)
		const seedSpec = yield* rowParamSpec(admin, seedFn)
		const seedArg = rowArraySql(seedSpec, [
			{ id: "7", secret: "999", val: "42" },
			{ id: "8", secret: "888", val: "3" }
		])
		yield* callWithZeroWarnings(member, database, role, admin, seedFn, [seedArg])
		yield* callWithZeroWarnings(member, database, role, admin, writeFn, [
			"7::int8",
			"8::int8",
			"7::int8"
		])

		const written = yield* query(
			admin,
			`SELECT "id" || ':' || "val" FROM "${diamondRoot}"."Out" ORDER BY "id"`
		)
		assert.deepEqual(written, ["7:42", "8:3"], "depth-8 diamond writeDag rows match oracle")
	})

/** DAG-shaped write functions stay strictly linear O(D + R), match PG19 plan advice, and guard empty-delta judges. */
export const dagWritesStayLinearAndMatchAdviceOnPostgres = property.exhaust(
	finite((source) => source.draw(element(["presence", "diamond"] as const))),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [],
		check:
			({ db, checkout }) =>
			(which) =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const clone = yield* db
						if (which === "presence") {
							yield* runPresence(checkoutRoot, clone.member, clone.name).pipe(
								Effect.ensuring(dropRoles(clone.member, clone.name, presenceRoot))
							)
						} else {
							yield* runDiamond(checkoutRoot, clone.member, clone.name).pipe(
								Effect.ensuring(dropRoles(clone.member, clone.name, diamondRoot))
							)
						}
					})
				),
		oracle: {
			kind: "specification",
			name: "linear O(D + R) SQL/AST budgets, JavaScript row oracle, and PostgreSQL 19 pg_plan_advice feedback_warnings"
		},
		box: "Metis-presence-shape 5-put DAG with guarded j__* judge and depth-2/4/8 multi-arm diamond DAG on PostgreSQL 19",
		kept: [],
		kills: []
	}
)

const CREATE_ROLE_RE = regex('^CREATE ROLE "([^"]+)"')

const makeInstallable = (sql: string): string =>
	Arr.join(
		Arr.map(Str.split(sql, "\n"), (line) => {
			const m = CREATE_ROLE_RE.exec(line)
			if (m === null) {
				return line
			}
			const role = defined(m[1], "role name")
			return `DO $role$ BEGIN IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = '${role}') THEN ${line} END IF; END $role$;`
		}),
		"\n"
	)

interface CompiledRead {
	readonly text: string
	readonly advice: string
}

interface CompiledBundle {
	readonly migrationFiles: ReadonlyArray<string>
	readonly generatedJs: string
}

/** Parses one JSON-encoded double-quoted JS string literal starting at `quoteStart`. */
const readQuotedLiteral = (src: string, quoteStart: number): string => {
	assert.equal(src[quoteStart], '"', `expected opening quote at ${String(quoteStart)}`)
	let i = quoteStart + 1
	while (i < src.length) {
		const ch = src[i]
		if (ch === "\\") {
			i += 2
			continue
		}
		if (ch === '"') {
			const parsed: unknown = JSON.parse(Str.slice(quoteStart, i + 1)(src))
			assert.ok(typeof parsed === "string", "parsed JS string literal")
			return parsed
		}
		i += 1
	}
	return assert.fail(`unterminated string literal at ${String(quoteStart)}`)
}

const findAfter = (src: string, needle: string, from: number, label: string): number =>
	Str.indexOf(needle)(Str.slice(from)(src)).pipe(
		Option.map((offset) => from + offset),
		Option.getOrElse(() => assert.fail(`generated JS missing ${label}`))
	)

/** Extracts `{ text, advice }` for a named Read export from `grizzle generate` JS output. */
const extractReadStmt = (js: string, queryName: string): CompiledRead => {
	const start = findAfter(js, `tag: "Read", name: "${queryName}",`, 0, `Read "${queryName}"`)
	const stmtIdx = findAfter(js, "statement: {", start, `statement for Read "${queryName}"`)
	const textKey = 'text: "'
	const textIdx = findAfter(js, textKey, stmtIdx, `text for Read "${queryName}"`)
	const text = readQuotedLiteral(js, textIdx + textKey.length - 1)
	const adviceKey = 'advice: "'
	const adviceIdx = findAfter(js, adviceKey, textIdx, `advice for Read "${queryName}"`)
	const advice = readQuotedLiteral(js, adviceIdx + adviceKey.length - 1)
	return { text, advice }
}

/** Extracts `{ text, advice }` for a named nested child of a Read export from `grizzle generate` JS output. */
const extractChildStmt = (js: string, queryName: string, childName: string): CompiledRead => {
	const start = findAfter(js, `tag: "Read", name: "${queryName}",`, 0, `Read "${queryName}"`)
	const childIdx = findAfter(
		js,
		`{ name: "${childName}", prepared: { statement: {`,
		start,
		`child "${childName}" of Read "${queryName}"`
	)
	const textKey = 'text: "'
	const textIdx = findAfter(js, textKey, childIdx, `text for child "${childName}"`)
	const text = readQuotedLiteral(js, textIdx + textKey.length - 1)
	const adviceKey = 'advice: "'
	const adviceIdx = findAfter(js, adviceKey, textIdx, `advice for child "${childName}"`)
	const advice = readQuotedLiteral(js, adviceIdx + adviceKey.length - 1)
	return { text, advice }
}

/** Extracts the schema-qualified `w__*` function name for a named Write export from `grizzle generate` JS output. */
const extractWriteFn = (js: string, writeName: string): string => {
	const start = findAfter(js, `tag: "Write", name: "${writeName}",`, 0, `Write "${writeName}"`)
	const textKey = 'text: "'
	const textIdx = findAfter(js, textKey, start, `call SQL for Write "${writeName}"`)
	const callSql = readQuotedLiteral(js, textIdx + textKey.length - 1)
	const fromPrefix = "SELECT * FROM "
	const fromIdx = findAfter(callSql, fromPrefix, 0, `SELECT * FROM in "${writeName}": ${callSql}`)
	const parenIdx = findAfter(
		callSql,
		"(",
		fromIdx + fromPrefix.length,
		`'(' in "${writeName}": ${callSql}`
	)
	return Str.slice(fromIdx + fromPrefix.length, parenIdx)(callSql)
}

/** Compiles one installation through `engine` (`migrateNew` + `generate` with `planAdvice: "on"`). */
const compileFullWith = (engine: Engine, input: string) =>
	Effect.gen(function* () {
		const installedSpec = {
			input,
			history: { kind: "fresh" as const },
			planAdvice: "on" as const,
			installer: "bootstrapSuperuser" as const
		}
		const migAns = yield* exchange(
			engine,
			requestLine({
				kind: "migrateNew",
				installations: [
					{
						installed: installedSpec,
						folder: "1_init",
						retirePredecessor: { kind: "none" },
						steps: []
					}
				],
				authorization: { contract: false, renames: [], drops: [], fills: [], reshapes: [] }
			})
		)
		assert.equal(migAns.kind, "migrations", `migrateNew failed: ${JSON.stringify(migAns)}`)
		if (migAns.kind !== "migrations") {
			return assert.fail("unreachable")
		}
		const [draft] = migAns.migrations
		const change = defined(draft, "one migration").change
		assert.equal(change.kind, "folder", "expected fresh migration folder")
		if (change.kind !== "folder") {
			return assert.fail("unreachable")
		}
		const migrationFiles = Arr.map(
			Arr.sort(
				change.files,
				Order.mapInput(Order.String, (f: { readonly path: string }) => f.path)
			),
			(f) => f.text
		)

		const genAns = yield* exchange(
			engine,
			requestLine({ kind: "generate", installations: [installedSpec] })
		)
		assert.equal(genAns.kind, "generated", `generate failed: ${JSON.stringify(genAns)}`)
		if (genAns.kind !== "generated") {
			return assert.fail("unreachable")
		}
		const mod = defined(genAns.modules[0], "one generated module")
		return { migrationFiles, generatedJs: mod.js } satisfies CompiledBundle
	})

const compileFull = (checkoutRoot: string, input: string) =>
	openResidentEngine(`${checkoutRoot}/compiler/build/exec/grizzle-compile`, []).pipe(
		Effect.flatMap((resident) => compileFullWith(resident.engine, input)),
		Effect.scoped
	)

const installBundle = (admin: Pg.Client, database: string, bundle: CompiledBundle) =>
	Effect.gen(function* () {
		yield* query(
			admin,
			`ALTER DATABASE "${database}" SET session_preload_libraries = 'pg_plan_advice'`
		)
		for (const sql of bundle.migrationFiles) {
			yield* Effect.promise(() => admin.query(makeInstallable(sql)))
		}
	})

/** Executes one compiled Read under `role`, `claimsJson`, and `pg_plan_advice.feedback_warnings = on`. */
const execReadChecked = (
	session: Pg.Client,
	role: string,
	claimsJson: string,
	label: string,
	stmt: CompiledRead,
	values: ReadonlyArray<string | ReadonlyArray<string>>
) =>
	Effect.gen(function* () {
		const warnings: Array<string> = []
		const onNotice = (n: {
			readonly message: string | undefined
			readonly detail: string | undefined
		}) => {
			warnings.push(`${n.message ?? ""}: ${n.detail ?? ""}`)
		}
		session.on("notice", onNotice)
		return yield* Effect.gen(function* () {
			yield* query(session, "BEGIN")
			yield* query(session, `SET LOCAL ROLE "${role}"`)
			yield* Effect.promise(() =>
				session.query("SELECT pg_catalog.set_config('grizzle_r.claims', $1, true)", [claimsJson])
			)
			yield* query(session, "SET LOCAL pg_plan_advice.feedback_warnings = on")
			yield* Effect.promise(() =>
				session.query("SELECT pg_catalog.set_config('pg_plan_advice.advice', $1, true)", [
					stmt.advice
				])
			)
			const res = yield* Effect.promise(() =>
				session.query({ text: stmt.text, values: [...values], rowMode: "array" })
			)
			yield* query(session, "COMMIT")
			assert.deepEqual(
				warnings,
				[],
				`${label}: zero pg_plan_advice warnings.\nSQL: ${stmt.text}\nADVICE: ${stmt.advice}`
			)
			const out: ReadonlyArray<string> = Arr.sort(
				Arr.map(res.rows, (row) => Arr.join(Arr.map(row, String), ":")),
				Order.String
			)
			return out
		}).pipe(
			Effect.ensuring(
				Effect.sync(() => {
					session.off("notice", onNotice)
				})
			)
		)
	})

/** Executes one compiled Read expecting a PG error SQLSTATE (rolls back cleanly). */
const execReadError = (
	session: Pg.Client,
	role: string,
	claimsJson: string,
	stmt: CompiledRead,
	values: ReadonlyArray<string | ReadonlyArray<string>>
) =>
	Effect.gen(function* () {
		yield* query(session, "BEGIN")
		yield* query(session, `SET LOCAL ROLE "${role}"`)
		yield* Effect.promise(() =>
			session.query("SELECT pg_catalog.set_config('grizzle_r.claims', $1, true)", [claimsJson])
		)
		yield* Effect.promise(() =>
			session.query("SELECT pg_catalog.set_config('pg_plan_advice.advice', $1, true)", [
				stmt.advice
			])
		)
		const tag = yield* Effect.tryPromise({
			try: () => session.query({ text: stmt.text, values: [...values], rowMode: "array" }),
			catch: (e) => pgErrorTag(e)
		}).pipe(
			Effect.match({
				onFailure: (t) => t,
				onSuccess: () => "NO_ERROR"
			})
		)
		yield* query(session, "ROLLBACK")
		return tag
	})

const raiseRoot = "DagRaise"

/** Schema for Item 32: `qDiv(k)` projecting `a / b` beside pure control `qPure(k)`. */
const raiseSafetyInput = (checkoutRoot: string): string => {
	const T = g.relation("T", { grp: g.int8, id: g.int8, a: g.int8, b: g.int8 }, (r) => [r.grp, r.id])
	const S = g.schema(raiseRoot, [T], [])

	const qDiv = g
		.query("qDiv", S)
		.params({ k: g.int8 })
		.rule((r, p) => {
			const { id, a, b } = r.vars({ row: T }).row
			return r.atom(T, { grp: p.k, id, a, b }).project({ id, r: g.div(a, b) })
		})

	const qPure = g
		.query("qPure", S)
		.params({ k: g.int8 })
		.rule((r, p) => {
			const { id, a, b } = r.vars({ row: T }).row
			return r.atom(T, { grp: p.k, id, a, b }).project({ id, r: a })
		})

	const pickDiv = g
		.query("pickDiv", S)
		.over([qDiv], { i: g.int8, j: g.int8 })
		.rule((r, p, [qd]) => {
			const { r: q } = r.vars({ x: qd }).x
			return r.atom(qd, { id: p.i, r: q }).project({ id: p.i, r: q })
		})
		.rule((r, p, [qd]) => {
			const { r: q } = r.vars({ x: qd }).x
			return r.atom(qd, { id: p.j, r: q }).project({ id: p.j, r: q })
		})

	const pickPure = g
		.query("pickPure", S)
		.over([qPure], { i: g.int8, j: g.int8 })
		.rule((r, p, [qp]) => {
			const { r: q } = r.vars({ x: qp }).x
			return r.atom(qp, { id: p.i, r: q }).project({ id: p.i, r: q })
		})
		.rule((r, p, [qp]) => {
			const { r: q } = r.vars({ x: qp }).x
			return r.atom(qp, { id: p.j, r: q }).project({ id: p.j, r: q })
		})

	const appUser = g.principal(
		"appUser",
		S,
		[],
		[pickDiv, pickPure],
		[],
		[],
		[],
		[g.policy(T, g.allTuples)],
		[],
		[]
	)
	const app = g.loginRole("app", S, [appUser], 4, 1_000)

	const module = `${raiseRoot}.schema.ts`
	const described = descOf(checkoutRoot, [
		{ module, export: raiseRoot, value: S },
		{ module, export: "qDiv", value: qDiv },
		{ module, export: "qPure", value: qPure },
		{ module, export: "pickDiv", value: pickDiv },
		{ module, export: "pickPure", value: pickPure },
		{ module, export: "appUser", value: appUser },
		{ module, export: "app", value: app }
	])
	assert.ok(described.kind === "described", "DagRaise schema describes cleanly")
	const [input] = described.inputs
	const written = encodeInput(defined(input, "DagRaise installation"))
	return written.kind === "text" ? written.text : assert.fail(written.refusal.message)
}

const rlsRoot = "DagRls"

/** Schema for Item 33: claim-bound `Doc` read through unpinned raising `qDiv(k)` vs pure `qPure(k)`. */
const rlsErrorChannelInput = (checkoutRoot: string): string => {
	const UserId = g.refinement("UserId", g.str.bytes(64))
	const Sess = g.claims("Sess", { user: UserId }, g.fromToken)
	const Doc = g.relation("Doc", { grp: g.int8, owner: UserId, id: g.int8, body: g.int8 }, (r) => [
		r.grp,
		r.owner,
		r.id
	])
	const S = g.schema(rlsRoot, [Doc], [Sess])

	const qDiv = g
		.query("qDiv", S)
		.params({ k: g.int8 })
		.rule((r, p) => {
			const { id, owner, body } = r.vars({ d: Doc }).d
			return r
				.atom(Doc, { grp: p.k, owner, id, body })
				.project({ id, owner, x: g.div(g.int8.of(100n), body) })
		})

	const qPure = g
		.query("qPure", S)
		.params({ k: g.int8 })
		.rule((r, p) => {
			const { id, owner, body } = r.vars({ d: Doc }).d
			return r.atom(Doc, { grp: p.k, owner, id, body }).project({ id, owner, body })
		})

	const readDiv = g
		.query("readDiv", S)
		.over([qDiv], { i: g.int8, j: g.int8 })
		.rule((r, p, [qd]) => {
			const { x } = r.vars({ q: qd }).q
			return r.atom(qd, { id: p.i, owner: Sess.claim.user, x }).project({ id: p.i, x })
		})
		.rule((r, p, [qd]) => {
			const { x } = r.vars({ q: qd }).q
			return r.atom(qd, { id: p.j, owner: Sess.claim.user, x }).project({ id: p.j, x })
		})

	const readPure = g
		.query("readPure", S)
		.over([qPure], { i: g.int8, j: g.int8 })
		.rule((r, p, [qp]) => {
			const { body } = r.vars({ q: qp }).q
			return r.atom(qp, { id: p.i, owner: Sess.claim.user, body }).project({ id: p.i, body })
		})
		.rule((r, p, [qp]) => {
			const { body } = r.vars({ q: qp }).q
			return r.atom(qp, { id: p.j, owner: Sess.claim.user, body }).project({ id: p.j, body })
		})

	const reader = g.principal(
		"reader",
		S,
		[Sess],
		[readDiv, readPure],
		[],
		[],
		[],
		[
			g.policy(
				Doc,
				g.tuplesWhere((d) => g.eq(d.owner, Sess.claim.user))
			)
		],
		[],
		[]
	)
	const app = g.loginRole("app", S, [reader], 4, 1_000)

	const module = `${rlsRoot}.schema.ts`
	const described = descOf(checkoutRoot, [
		{ module, export: rlsRoot, value: S },
		{ module, export: "UserId", value: UserId },
		{ module, export: "Sess", value: Sess },
		{ module, export: "qDiv", value: qDiv },
		{ module, export: "qPure", value: qPure },
		{ module, export: "readDiv", value: readDiv },
		{ module, export: "readPure", value: readPure },
		{ module, export: "reader", value: reader },
		{ module, export: "app", value: app }
	])
	assert.ok(described.kind === "described", "DagRls schema describes cleanly")
	const [input] = described.inputs
	const written = encodeInput(defined(input, "DagRls installation"))
	return written.kind === "text" ? written.text : assert.fail(written.refusal.message)
}

const runRaiseSafety = (checkoutRoot: string, member: PgMember, database: string) =>
	Effect.gen(function* () {
		const bundle = yield* compileFull(checkoutRoot, raiseSafetyInput(checkoutRoot))
		const pickDiv = extractReadStmt(bundle.generatedJs, "pickDiv")
		const pickPure = extractReadStmt(bundle.generatedJs, "pickPure")

		const admin = yield* client(member, database)
		yield* installBundle(admin, database, bundle)
		yield* query(
			admin,
			`INSERT INTO "${raiseRoot}"."T" ("grp", "id", "a", "b") VALUES (1, 10, 100, 5), (1, 20, 60, 3), (1, 30, 1, 0)`
		)
		const role = `r__${raiseRoot}__appUser`
		const session = yield* client(member, database)

		const rows = yield* execReadChecked(session, role, "{}", "pickDiv(1,10,20)", pickDiv, [
			"10",
			"20",
			"1"
		])
		assert.deepEqual(
			rows,
			["10:20", "20:20"],
			"pickDiv skips unselected b = 0 row and returns exact quotients"
		)

		const divZeroErr = yield* execReadError(session, role, "{}", pickDiv, ["10", "30", "1"])
		assert.equal(divZeroErr, "22012:", "selecting id = 30 with b = 0 raises 22012")

		const pureRows = yield* execReadChecked(session, role, "{}", "pickPure(1,10,20)", pickPure, [
			"10",
			"20",
			"1"
		])
		assert.deepEqual(pureRows, ["10:100", "20:60"], "pickPure hoisted CTE returns exact rows")

		assert.ok(
			!Str.includes("MATERIALIZED")(pickDiv.text),
			`pickDiv must NOT hoist partial a / b into a MATERIALIZED CTE: ${pickDiv.text}`
		)
		assert.ok(
			Str.includes("MATERIALIZED")(pickPure.text),
			`pickPure control MUST hoist into a MATERIALIZED CTE: ${pickPure.text}`
		)
	})

const runRlsErrorChannel = (checkoutRoot: string, member: PgMember, database: string) =>
	Effect.gen(function* () {
		const bundle = yield* compileFull(checkoutRoot, rlsErrorChannelInput(checkoutRoot))
		const readDiv = extractReadStmt(bundle.generatedJs, "readDiv")
		const readPure = extractReadStmt(bundle.generatedJs, "readPure")
		assert.ok(
			!Str.includes("MATERIALIZED")(readDiv.text),
			`readDiv must NOT hoist raising 100 / body into a MATERIALIZED CTE: ${readDiv.text}`
		)
		assert.ok(
			Str.includes("MATERIALIZED")(readPure.text),
			`readPure control MUST hoist into a MATERIALIZED CTE: ${readPure.text}`
		)

		const admin = yield* client(member, database)
		yield* installBundle(admin, database, bundle)
		yield* query(
			admin,
			`INSERT INTO "${rlsRoot}"."Doc" ("grp", "owner", "id", "body") VALUES (1, 'alice', 1, 0), (1, 'alice', 2, 0), (1, 'bob', 1, 5), (1, 'bob', 3, 0)`
		)
		const role = `r__${rlsRoot}__reader`
		const bobClaims = '{"Sess__user":"bob"}'
		const aliceClaims = '{"Sess__user":"alice"}'
		const session = yield* client(member, database)

		const bobDiv = yield* execReadChecked(session, role, bobClaims, "readDiv(bob,1,2)", readDiv, [
			"1",
			"2",
			"1"
		])
		assert.deepEqual(bobDiv, ["1:20"], "Bob reads own safe row with zero error-channel leak")

		const bobEmpty = yield* execReadChecked(
			session,
			role,
			bobClaims,
			"readDiv(bob,2,99)",
			readDiv,
			["2", "99", "1"]
		)
		assert.deepEqual(bobEmpty, [], "hidden Alice row with body = 0 leaks no error to Bob")

		const bobPure = yield* execReadChecked(
			session,
			role,
			bobClaims,
			"readPure(bob,1,2)",
			readPure,
			["1", "2", "1"]
		)
		assert.deepEqual(bobPure, ["5:1"], "hoisted pure helper respects Bob RLS + claim pin")
		const alicePure = yield* execReadChecked(
			session,
			role,
			aliceClaims,
			"readPure(alice,1,2)",
			readPure,
			["1", "2", "1"]
		)
		assert.deepEqual(
			alicePure,
			["0:1", "0:2"],
			"hoisted pure helper respects Alice RLS + claim pin"
		)

		const aliceErr = yield* execReadError(session, role, aliceClaims, readDiv, ["1", "2", "1"])
		assert.equal(aliceErr, "22012:", "Alice's own selected body = 0 row raises 22012")
	})

const metisPinRoot = "DagMetisPin"
const letPinHoleRoot = "DagLetPinHole"
const letPinConstRoot = "DagLetPinConst"
const letPinNoPolicyRoot = "DagLetPinNoPol"

/** Metis-shape schema: unbound `.bind({})` aggregating raising let pushed by GroupPush into a nested child. */
const metisPinShapeInput = (checkoutRoot: string): string => {
	const UserId = g.refinement("UserId", g.str.bytes(64))
	const Sess = g.claims("Sess", { user: UserId }, g.fromToken)
	const Session = g.relation("Session", { owner: UserId, id: g.int8 }, (r) => [r.owner, r.id])
	const Doc = g.relation("Doc", { owner: UserId, id: g.int8, seq: g.int8, body: g.int8 }, (r) => [
		r.owner,
		r.id,
		r.seq
	])
	const S = g.schema(metisPinRoot, [Session, Doc], [Sess])

	const docScore = g.query("docScore", S).rule((r) => {
		const { id, owner, body } = r.vars({ d: Doc }).d
		return r
			.atom(Doc, { owner, id, body })
			.project({ id, owner, x: r.max(g.div(g.int8.of(100n), body)) })
	})

	const readSession = g
		.query("readSession", S)
		.params({ i: g.int8 })
		.rule((r, p) =>
			r
				.atom(Session, { owner: Sess.claim.user, id: p.i })
				.project({ id: p.i, owner: Sess.claim.user })
		)
		.nest(
			{
				scores: (c, sess) =>
					c.rule((r) => {
						const { x } = r.vars({ q: docScore.bind({}) }).q
						return r.atom(docScore.bind({}), { owner: sess.owner, id: sess.id, x }).project({ x })
					})
			},
			g.many
		)

	const reader = g.principal(
		"reader",
		S,
		[Sess],
		[readSession],
		[],
		[],
		[],
		[
			g.policy(
				Session,
				g.tuplesWhere((s) => g.eq(s.owner, Sess.claim.user))
			),
			g.policy(
				Doc,
				g.tuplesWhere((d) => g.eq(d.owner, Sess.claim.user))
			)
		],
		[],
		[]
	)
	const app = g.loginRole("app", S, [reader], 4, 1_000)

	const module = `${metisPinRoot}.schema.ts`
	const described = descOf(checkoutRoot, [
		{ module, export: metisPinRoot, value: S },
		{ module, export: "UserId", value: UserId },
		{ module, export: "Sess", value: Sess },
		{ module, export: "docScore", value: docScore },
		{ module, export: "readSession", value: readSession },
		{ module, export: "reader", value: reader },
		{ module, export: "app", value: app }
	])
	assert.ok(described.kind === "described", "DagMetisPin schema describes cleanly")
	const [input] = described.inputs
	const written = encodeInput(defined(input, "DagMetisPin installation"))
	return written.kind === "text" ? written.text : assert.fail(written.refusal.message)
}

/** Restored constant-bounded raising `.bind({})` let (`grp = 1`) beside the parameter case: GroupPush pushes `owner` and `id` inside the MATERIALIZED CTE for both read and write. */
const letPinConstInput = (checkoutRoot: string): string => {
	const UserId = g.refinement("UserId", g.str.bytes(64))
	const Sess = g.claims("Sess", { user: UserId }, g.fromToken)
	const Doc = g.relation(
		"Doc",
		{ grp: g.int8, owner: UserId, id: g.int8, seq: g.int8, body: g.int8 },
		(r) => [r.grp, r.owner, r.id, r.seq]
	)
	const Audit = g.relation("Audit", { owner: UserId, id: g.int8, score: g.int8 }, (r) => [
		r.owner,
		r.id
	])
	const S = g.schema(letPinConstRoot, [Doc, Audit], [Sess])

	const qDiv = g.query("qDiv", S).rule((r) => {
		const { id, owner, body } = r.vars({ d: Doc }).d
		return r
			.atom(Doc, { grp: g.int8.of(1n), owner, id, body })
			.project({ id, owner, x: r.max(g.div(g.int8.of(100n), body)) })
	})

	const readDiv = g
		.query("readDiv", S)
		.params({ i: g.int8 })
		.rule((r, p) => {
			const { x } = r.vars({ q: qDiv.bind({}) }).q
			return r.atom(qDiv.bind({}), { id: p.i, owner: Sess.claim.user, x }).project({ id: p.i, x })
		})

	const writeDiv = g.updateProgram(
		"writeDiv",
		S,
		g.call,
		g
			.transition(S)
			.params({ i: g.int8 })
			.changes((u, p) => [
				u.insert(Audit, (r) => {
					const { x } = r.vars({ q: qDiv.bind({}) }).q
					return r
						.atom(qDiv.bind({}), { id: p.i, owner: Sess.claim.user, x })
						.project({ owner: Sess.claim.user, id: p.i, score: x })
				})
			]),
		[],
		[],
		() => []
	)

	const reader = g.principal(
		"reader",
		S,
		[Sess],
		[readDiv],
		[writeDiv],
		[],
		[],
		[
			g.policy(
				Doc,
				g.tuplesWhere((d) => g.eq(d.owner, Sess.claim.user))
			),
			g.policy(
				Audit,
				g.tuplesWhere((a) => g.eq(a.owner, Sess.claim.user))
			)
		],
		[],
		[]
	)
	const app = g.loginRole("app", S, [reader], 4, 1_000)

	const module = `${letPinConstRoot}.schema.ts`
	const described = descOf(checkoutRoot, [
		{ module, export: letPinConstRoot, value: S },
		{ module, export: "UserId", value: UserId },
		{ module, export: "Sess", value: Sess },
		{ module, export: "qDiv", value: qDiv },
		{ module, export: "readDiv", value: readDiv },
		{ module, export: "writeDiv", value: writeDiv },
		{ module, export: "reader", value: reader },
		{ module, export: "app", value: app }
	])
	assert.ok(described.kind === "described", "DagLetPinConst schema describes cleanly")
	const [input] = described.inputs
	const written = encodeInput(defined(input, "DagLetPinConst installation"))
	return written.kind === "text" ? written.text : assert.fail(written.refusal.message)
}

/** Constant `grp = 1` raising `.bind({})` let served to a principal whose policy (`grp = Sess.team`) is NOT pushed into the bound: refused `GZ0701`. */
const letPinConstDiffPolInput = (checkoutRoot: string): string => {
	const UserId = g.refinement("UserId", g.str.bytes(64))
	const Sess = g.claims("Sess", { user: UserId, team: g.int8 }, g.fromToken)
	const Doc = g.relation(
		"Doc",
		{ grp: g.int8, owner: UserId, id: g.int8, seq: g.int8, body: g.int8 },
		(r) => [r.grp, r.owner, r.id, r.seq]
	)
	const S = g.schema("DagLetPinConstDiffPol", [Doc], [Sess])

	const qDiv = g.query("qDiv", S).rule((r) => {
		const { id, owner, body } = r.vars({ d: Doc }).d
		return r
			.atom(Doc, { grp: g.int8.of(1n), owner, id, body })
			.project({ id, owner, x: r.max(g.div(g.int8.of(100n), body)) })
	})

	const readDiv = g
		.query("readDiv", S)
		.params({ i: g.int8 })
		.rule((r, p) => {
			const { x } = r.vars({ q: qDiv.bind({}) }).q
			return r.atom(qDiv.bind({}), { id: p.i, owner: Sess.claim.user, x }).project({ id: p.i, x })
		})

	const teamReader = g.principal(
		"teamReader",
		S,
		[Sess],
		[readDiv],
		[],
		[],
		[],
		[
			g.policy(
				Doc,
				g.tuplesWhere((d) => g.eq(d.grp, Sess.claim.team))
			)
		],
		[],
		[]
	)
	const app = g.loginRole("app", S, [teamReader], 4, 1_000)

	const module = "DagLetPinConstDiffPol.schema.ts"
	const described = descOf(checkoutRoot, [
		{ module, export: "DagLetPinConstDiffPol", value: S },
		{ module, export: "UserId", value: UserId },
		{ module, export: "Sess", value: Sess },
		{ module, export: "qDiv", value: qDiv },
		{ module, export: "readDiv", value: readDiv },
		{ module, export: "teamReader", value: teamReader },
		{ module, export: "app", value: app }
	])
	assert.ok(described.kind === "described", "DagLetPinConstDiffPol schema describes cleanly")
	const [input] = described.inputs
	const written = encodeInput(defined(input, "DagLetPinConstDiffPol installation"))
	return written.kind === "text" ? written.text : assert.fail(written.refusal.message)
}

/** No-policy table with a raising bound (`max(100 / body)`) over `grp = 1`, exercised on both read and write. */
const letPinNoPolicyInput = (checkoutRoot: string): string => {
	const UserId = g.refinement("UserId", g.str.bytes(64))
	const Doc = g.relation(
		"Doc",
		{ grp: g.int8, owner: UserId, id: g.int8, seq: g.int8, body: g.int8 },
		(r) => [r.grp, r.owner, r.id, r.seq]
	)
	const Audit = g.relation("Audit", { id: g.int8, score: g.int8 }, (r) => [r.id])
	const S = g.schema(letPinNoPolicyRoot, [Doc, Audit], [])

	const qDiv = g.query("qDiv", S).rule((r) => {
		const { id, owner, body } = r.vars({ d: Doc }).d
		return r
			.atom(Doc, { grp: g.int8.of(1n), owner, id, body })
			.project({ id, owner, x: r.max(g.div(g.int8.of(100n), body)) })
	})

	const readDiv = g
		.query("readDiv", S)
		.params({ i: g.int8 })
		.rule((r, p) => {
			const { x } = r.vars({ q: qDiv.bind({}) }).q
			return r.atom(qDiv.bind({}), { id: p.i, x }).project({ id: p.i, x })
		})

	const writeDiv = g.updateProgram(
		"writeDiv",
		S,
		g.call,
		g
			.transition(S)
			.params({ i: g.int8 })
			.changes((u, p) => [
				u.insert(Audit, (r) => {
					const { x } = r.vars({ q: qDiv.bind({}) }).q
					return r.atom(qDiv.bind({}), { id: p.i, x }).project({ id: p.i, score: x })
				})
			]),
		[],
		[],
		() => []
	)

	const user = g.principal(
		"user",
		S,
		[],
		[readDiv],
		[writeDiv],
		[],
		[],
		[g.policy(Doc, g.allTuples), g.policy(Audit, g.allTuples)],
		[],
		[]
	)
	const app = g.loginRole("app", S, [user], 4, 1_000)

	const module = `${letPinNoPolicyRoot}.schema.ts`
	const described = descOf(checkoutRoot, [
		{ module, export: letPinNoPolicyRoot, value: S },
		{ module, export: "UserId", value: UserId },
		{ module, export: "qDiv", value: qDiv },
		{ module, export: "readDiv", value: readDiv },
		{ module, export: "writeDiv", value: writeDiv },
		{ module, export: "user", value: user },
		{ module, export: "app", value: app }
	])
	assert.ok(described.kind === "described", "DagLetPinNoPol schema describes cleanly")
	const [input] = described.inputs
	const written = encodeInput(defined(input, "DagLetPinNoPol installation"))
	return written.kind === "text" ? written.text : assert.fail(written.refusal.message)
}

/** Hole schema: parameter-bounded raising let left unpinned by GroupPush, pinned by claim only outside. */
const letPinHoleInput = (checkoutRoot: string): string => {
	const UserId = g.refinement("UserId", g.str.bytes(64))
	const Sess = g.claims("Sess", { user: UserId }, g.fromToken)
	const Doc = g.relation(
		"Doc",
		{ grp: g.int8, owner: UserId, id: g.int8, seq: g.int8, body: g.int8 },
		(r) => [r.grp, r.owner, r.id, r.seq]
	)
	const S = g.schema(letPinHoleRoot, [Doc], [Sess])

	const qDiv = g
		.query("qDiv", S)
		.params({ k: g.int8 })
		.rule((r, p) => {
			const { id, owner, body } = r.vars({ d: Doc }).d
			return r
				.atom(Doc, { grp: p.k, owner, id, body })
				.project({ id, owner, x: r.max(g.div(g.int8.of(100n), body)) })
		})

	const readDiv = g
		.query("readDiv", S)
		.over([qDiv], { i: g.int8 })
		.rule((r, p, [qd]) => {
			const { x } = r.vars({ q: qd }).q
			return r.atom(qd, { id: p.i, owner: Sess.claim.user, x }).project({ id: p.i, x })
		})

	const reader = g.principal(
		"reader",
		S,
		[Sess],
		[readDiv],
		[],
		[],
		[],
		[
			g.policy(
				Doc,
				g.tuplesWhere((d) => g.eq(d.owner, Sess.claim.user))
			)
		],
		[],
		[]
	)
	const app = g.loginRole("app", S, [reader], 4, 1_000)

	const module = `${letPinHoleRoot}.schema.ts`
	const described = descOf(checkoutRoot, [
		{ module, export: letPinHoleRoot, value: S },
		{ module, export: "UserId", value: UserId },
		{ module, export: "Sess", value: Sess },
		{ module, export: "qDiv", value: qDiv },
		{ module, export: "readDiv", value: readDiv },
		{ module, export: "reader", value: reader },
		{ module, export: "app", value: app }
	])
	assert.ok(described.kind === "described", "DagLetPinHole schema describes cleanly")
	const [input] = described.inputs
	const written = encodeInput(defined(input, "DagLetPinHole installation"))
	return written.kind === "text" ? written.text : assert.fail(written.refusal.message)
}

const runLetPinPostOpt = (checkoutRoot: string, member: PgMember, database: string) =>
	Effect.gen(function* () {
		const engine = yield* caseEngine(checkoutRoot)
		const holeAns = yield* exchange(
			engine,
			requestLine({
				kind: "generate",
				installations: [
					{
						input: letPinHoleInput(checkoutRoot),
						history: { kind: "fresh" },
						planAdvice: "on",
						installer: "bootstrapSuperuser"
					}
				]
			})
		)
		assert.equal(
			holeAns.kind,
			"refused",
			`unpinned raising materialized let must be refused GZ0701, got: ${JSON.stringify(holeAns)}`
		)
		if (holeAns.kind !== "refused") {
			return assert.fail("unreachable")
		}
		assert.ok(
			Arr.some(
				holeAns.refusals,
				(r) =>
					r.code === "GZ0701" &&
					Str.includes("Doc")(r.message) &&
					Str.includes("state the pin inside the bound itself")(r.message)
			),
			`expected GZ0701 naming Doc and bound pin fix, got: ${JSON.stringify(holeAns.refusals)}`
		)

		const bundle = yield* compileFullWith(engine, metisPinShapeInput(checkoutRoot))
		const readRoot = extractReadStmt(bundle.generatedJs, "readSession")
		const readScores = extractChildStmt(bundle.generatedJs, "readSession", "scores")
		assert.ok(
			Str.includes("MATERIALIZED")(readScores.text),
			`Metis-shape child must keep its MATERIALIZED CTE: ${readScores.text}`
		)

		const admin = yield* client(member, database)
		yield* installBundle(admin, database, bundle)
		yield* query(
			admin,
			`INSERT INTO "${metisPinRoot}"."Session" ("owner", "id") VALUES ('alice', 1), ('bob', 1)`
		)
		yield* query(
			admin,
			`INSERT INTO "${metisPinRoot}"."Doc" ("owner", "id", "seq", "body") VALUES ('alice', 1, 1, 0), ('alice', 2, 1, 0), ('bob', 1, 1, 5), ('bob', 1, 2, 4)`
		)
		const role = `r__${metisPinRoot}__reader`
		const bobClaims = '{"Sess__user":"bob"}'
		const charlieClaims = '{"Sess__user":"charlie"}'
		const aliceClaims = '{"Sess__user":"alice"}'
		const session = yield* client(member, database)

		const bobSessions = yield* execReadChecked(
			session,
			role,
			bobClaims,
			"metisPin.readSession(bob)",
			readRoot,
			["1"]
		)
		assert.deepEqual(bobSessions, ["1:bob"], "Bob sees own session")

		const bobScores = yield* execReadChecked(
			session,
			role,
			bobClaims,
			"metisPin.scores(bob)",
			readScores,
			[["1"], ["bob"]]
		)
		assert.deepEqual(
			bobScores,
			["1:25"],
			"Bob gets exact max(100/body) with poison Alice body=0 outside view and 0 advice warnings"
		)

		const charlieSessions = yield* execReadChecked(
			session,
			role,
			charlieClaims,
			"metisPin.readSession(charlie)",
			readRoot,
			["1"]
		)
		assert.deepEqual(charlieSessions, [], "Charlie with nothing in view gets 0 sessions")

		const charlieScores = yield* execReadChecked(
			session,
			role,
			charlieClaims,
			"metisPin.scores(charlie)",
			readScores,
			[["1"], ["charlie"]]
		)
		assert.deepEqual(
			charlieScores,
			[],
			"Charlie with nothing in view gets 0 scores and 0 errors with poison Alice body=0 row"
		)

		yield* query(admin, "BEGIN")
		yield* Effect.promise(() =>
			admin.query("SELECT pg_catalog.set_config('grizzle_r.claims', $1, true)", [bobClaims])
		)
		const noRlsBob = yield* Effect.promise(() =>
			admin.query({ text: readScores.text, values: [["1"], ["bob"]], rowMode: "array" })
		)
		yield* query(admin, "COMMIT")
		assert.deepEqual(
			Arr.map(noRlsBob.rows, (row) => Arr.join(Arr.map(row, String), ":")),
			["1:25"],
			"Metis-shape CTE pins owner inside its own body: zero 22012 even without RLS"
		)

		const aliceErr = yield* execReadError(session, role, aliceClaims, readScores, [
			["1"],
			["alice"]
		])
		assert.equal(aliceErr, "22012:", "Alice's own body = 0 row raises 22012 for Alice")

		const extractFirstMatCte = (sql: string): string => {
			const hdr = regex("WITH q__\\d+ AS MATERIALIZED \\(").exec(sql)
			const start = defined(
				hdr === null ? undefined : hdr.index + hdr[0].length,
				`expected MATERIALIZED CTE in ${sql}`
			)
			let k = start
			let depth = 1
			while (depth > 0 && k < sql.length) {
				const ch = sql[k]
				if (ch === "(") {
					depth += 1
				} else if (ch === ")") {
					depth -= 1
				}
				k += 1
			}
			return Str.slice(start, k - 1)(sql)
		}

		const constBundle = yield* compileFull(checkoutRoot, letPinConstInput(checkoutRoot))
		const diffPolAns = yield* exchange(
			engine,
			requestLine({
				kind: "generate",
				installations: [
					{
						input: letPinConstDiffPolInput(checkoutRoot),
						history: { kind: "fresh" },
						planAdvice: "on",
						installer: "bootstrapSuperuser"
					}
				]
			})
		)
		assert.equal(
			diffPolAns.kind,
			"refused",
			`constant grp=1 raising let served to a principal whose policy is not pushed must still refuse GZ0701, got: ${JSON.stringify(diffPolAns)}`
		)
		if (diffPolAns.kind !== "refused") {
			return assert.fail("unreachable")
		}
		assert.ok(
			Arr.some(
				diffPolAns.refusals,
				(r) =>
					r.code === "GZ0701" &&
					Str.includes("Doc")(r.message) &&
					Str.includes("grp = Sess.team")(r.message)
			),
			`expected GZ0701 naming Doc and grp = Sess.team for unpushed teamReader policy on grp=1, got: ${JSON.stringify(diffPolAns.refusals)}`
		)
		const constReadDiv = extractReadStmt(constBundle.generatedJs, "readDiv")
		const cteBody = extractFirstMatCte(constReadDiv.text)
		assert.ok(
			Str.includes(`g__0."grp" = 1::int8`)(cteBody) &&
				Str.includes(`g__0."id" = $1::int8`)(cteBody) &&
				Str.includes(`g__0."owner" = "__grizzle__${letPinConstRoot}"."cr__Sess__user"()`)(cteBody),
			`constant grp=1 MATERIALIZED CTE must contain grp=1, id=$1, and policy owner=cr__Sess__user() inside the block itself: ${cteBody}`
		)

		yield* installBundle(admin, database, constBundle)
		yield* query(
			admin,
			`INSERT INTO "${letPinConstRoot}"."Doc" ("grp", "owner", "id", "seq", "body") VALUES (1, 'alice', 1, 1, 0), (1, 'alice', 2, 1, 0), (1, 'bob', 1, 1, 5)`
		)
		const constRole = `r__${letPinConstRoot}__reader`
		const constBob = yield* execReadChecked(
			session,
			constRole,
			bobClaims,
			"letPinConst.readDiv(bob)",
			constReadDiv,
			["1"]
		)
		assert.deepEqual(
			constBob,
			["1:20"],
			"constant grp=1 readDiv returns Bob's exact max(100/body) with hidden poison Alice row"
		)
		const constCharlie = yield* execReadChecked(
			session,
			constRole,
			charlieClaims,
			"letPinConst.readDiv(charlie)",
			constReadDiv,
			["1"]
		)
		assert.deepEqual(
			constCharlie,
			[],
			"constant grp=1 readDiv returns [] for Charlie with hidden poison Alice row"
		)
		yield* query(admin, "BEGIN")
		yield* Effect.promise(() =>
			admin.query("SELECT pg_catalog.set_config('grizzle_r.claims', $1, true)", [bobClaims])
		)
		const noRlsConstBob = yield* Effect.promise(() =>
			admin.query({ text: constReadDiv.text, values: ["1"], rowMode: "array" })
		)
		yield* query(admin, "COMMIT")
		assert.deepEqual(
			Arr.map(noRlsConstBob.rows, (row) => Arr.join(Arr.map(row, String), ":")),
			["1:20"],
			"constant grp=1 MATERIALIZED CTE pins owner inside its own block: hidden poison row cannot raise 22012 even without RLS"
		)
		const constAliceErr = yield* execReadError(session, constRole, aliceClaims, constReadDiv, ["1"])
		assert.equal(
			constAliceErr,
			"22012:",
			"Alice's own body = 0 row raises 22012 in constant grp=1 readDiv"
		)

		const constWriteFn = defined(
			Arr.head(
				yield* query(
					admin,
					`SELECT format('%I.%I', n.nspname, p.proname) FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = '__grizzle__${letPinConstRoot}' AND p.proname LIKE 'w\\_\\_%'`
				)
			).pipe(Option.getOrUndefined),
			"owner-policy constant writeDiv function"
		)
		const constWriteSrc = defined(
			Arr.head(
				yield* query(
					admin,
					`SELECT p.prosrc FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = '__grizzle__${letPinConstRoot}' AND p.proname LIKE 'w\\_\\_%'`
				)
			).pipe(Option.getOrUndefined),
			"owner-policy constant writeDiv prosrc"
		)
		const constWriteCte = extractFirstMatCte(constWriteSrc)
		assert.ok(
			Str.includes(`g__0."grp" = 1::int8`)(constWriteCte) &&
				Str.includes(`g__0."id" = $1`)(constWriteCte) &&
				Str.includes(`g__0."owner" = "__grizzle__${letPinConstRoot}"."cw__Sess__user"()`)(
					constWriteCte
				),
			`owner-policy constant writeDiv MATERIALIZED CTE must pin grp=1, id=$1, and owner=cw__Sess__user() inside the block itself: ${constWriteCte}`
		)
		const runConstWrite = (claims: string, id: number) =>
			Effect.gen(function* () {
				yield* begin(session, constRole)
				yield* query(session, "SET LOCAL pg_plan_advice.feedback_warnings = on")
				yield* Effect.promise(() =>
					session.query("SELECT pg_catalog.set_config('grizzle_r.claims', $1, true)", [claims])
				)
				const res = yield* Effect.tryPromise({
					try: () => session.query(`SELECT ${constWriteFn}(${String(id)}::int8)`),
					catch: (e) => {
						const rec = typeof e === "object" && e !== null ? e : {}
						const code = "code" in rec && typeof rec.code === "string" ? rec.code : ""
						const constraint =
							"constraint" in rec && typeof rec.constraint === "string" ? rec.constraint : ""
						return `${code}:${constraint}`
					}
				}).pipe(
					Effect.match({
						onFailure: (tag) => ({ ok: false as const, tag }),
						onSuccess: () => ({ ok: true as const, tag: "" })
					})
				)
				if (res.ok) {
					yield* query(session, "COMMIT")
				} else {
					yield* query(session, "ROLLBACK")
				}
				return res
			})
		const bobWriteRes = yield* runConstWrite(bobClaims, 1)
		assert.equal(
			bobWriteRes.ok,
			true,
			`owner-policy constant writeDiv(1) for Bob must commit with hidden Alice poison row, got: ${bobWriteRes.tag}`
		)
		const charlieWriteRes = yield* runConstWrite(charlieClaims, 1)
		assert.equal(
			charlieWriteRes.ok,
			true,
			`owner-policy constant writeDiv(1) for Charlie must commit 0 rows with hidden Alice poison row, got: ${charlieWriteRes.tag}`
		)
		const constAuditRows = yield* query(
			admin,
			`SELECT "owner", "id", "score" FROM "${letPinConstRoot}"."Audit" ORDER BY "owner", "id"`
		)
		assert.deepEqual(
			constAuditRows,
			["bob|1|20"],
			"owner-policy constant writeDiv commits exact Audit row for Bob and 0 rows for Charlie"
		)
		const aliceWriteRes = yield* runConstWrite(aliceClaims, 1)
		assert.equal(
			aliceWriteRes.tag,
			"22012:",
			"owner-policy constant writeDiv(1) for Alice must raise 22012 on Alice's own poison row"
		)

		const noPolBundle = yield* compileFull(checkoutRoot, letPinNoPolicyInput(checkoutRoot))
		const noPolReadDiv = extractReadStmt(noPolBundle.generatedJs, "readDiv")
		const noPolCteBody = extractFirstMatCte(noPolReadDiv.text)
		assert.ok(
			Str.includes(`g__0."grp" = 1::int8`)(noPolCteBody) &&
				Str.includes(`g__0."id" = $1::int8`)(noPolCteBody),
			`no-policy constant grp=1 CTE must push id=$1 into its own WHERE: ${noPolCteBody}`
		)

		yield* installBundle(admin, database, noPolBundle)
		yield* query(
			admin,
			`INSERT INTO "${letPinNoPolicyRoot}"."Doc" ("grp", "owner", "id", "seq", "body") VALUES (1, 'other', 999, 1, 0), (1, 'bob', 1, 1, 5)`
		)
		const noPolRole = `r__${letPinNoPolicyRoot}__user`
		const noPolRows = yield* execReadChecked(
			session,
			noPolRole,
			"{}",
			"noPolicyConst.readDiv(1)",
			noPolReadDiv,
			["1"]
		)
		assert.deepEqual(
			noPolRows,
			["1:20"],
			"no-policy raising bound over grp=1 skips unrelated poison id=999 row and returns exact quotient"
		)
		const noPolReadPoison = yield* execReadError(session, noPolRole, "{}", noPolReadDiv, ["999"])
		assert.equal(
			noPolReadPoison,
			"22012:",
			"selecting poison id=999 still raises 22012 on no-policy table"
		)

		const writeFnName = defined(
			Arr.head(
				yield* query(
					admin,
					`SELECT format('%I.%I', n.nspname, p.proname) FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = '__grizzle__${letPinNoPolicyRoot}' AND p.proname LIKE 'w\\_\\_%'`
				)
			).pipe(Option.getOrUndefined),
			"no-policy writeDiv function"
		)
		yield* begin(session, noPolRole)
		yield* query(session, `SELECT ${writeFnName}(1::int8)`)
		yield* query(session, "COMMIT")
		const auditRows = yield* query(
			admin,
			`SELECT "id", "score" FROM "${letPinNoPolicyRoot}"."Audit" ORDER BY "id"`
		)
		assert.deepEqual(
			auditRows,
			["1|20"],
			"no-policy raising writeDiv(1) commits without raising 22012 from unrelated id=999 row"
		)

		yield* begin(session, noPolRole)
		const writePoisonErr = yield* Effect.tryPromise({
			try: () => session.query(`SELECT ${writeFnName}(999::int8)`),
			catch: (e) => {
				const rec = typeof e === "object" && e !== null ? e : {}
				const code = "code" in rec && typeof rec.code === "string" ? rec.code : ""
				const constraint =
					"constraint" in rec && typeof rec.constraint === "string" ? rec.constraint : ""
				return `${code}:${constraint}`
			}
		}).pipe(
			Effect.match({
				onFailure: (tag) => tag,
				onSuccess: () => "NO_ERROR"
			})
		)
		yield* query(session, "ROLLBACK")
		assert.equal(writePoisonErr, "22012:", "no-policy writeDiv(999) still raises 22012")
	})

/** Item 32 (raise-safety on `a / b`), Item 33 (RLS error channel), and post-Opt materialized Let pin enforcement. */
export const dagHoistRaiseSafetyAndRlsOnPostgres = property.exhaust(
	finite((source) =>
		source.draw(element(["raise-safety", "rls-error-channel", "let-pin-post-opt"] as const))
	),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [],
		check:
			({ db, checkout }) =>
			(which) =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const clone = yield* db
						if (which === "raise-safety") {
							yield* runRaiseSafety(checkoutRoot, clone.member, clone.name).pipe(
								Effect.ensuring(dropRoles(clone.member, clone.name, raiseRoot))
							)
						} else if (which === "rls-error-channel") {
							yield* runRlsErrorChannel(checkoutRoot, clone.member, clone.name).pipe(
								Effect.ensuring(dropRoles(clone.member, clone.name, rlsRoot))
							)
						} else {
							yield* runLetPinPostOpt(checkoutRoot, clone.member, clone.name).pipe(
								Effect.ensuring(dropRoles(clone.member, clone.name, metisPinRoot)),
								Effect.ensuring(dropRoles(clone.member, clone.name, letPinConstRoot)),
								Effect.ensuring(dropRoles(clone.member, clone.name, letPinNoPolicyRoot))
							)
						}
					})
				),
		oracle: {
			kind: "specification",
			name: "partial a / b non-hoisting, restricted-principal RLS hidden-row safety, and post-Opt materialized Let pin enforcement on PG19"
		},
		box: "Raise-safety gate (`a / b`), claim-bound RLS principal isolation, and post-Opt materialized Let pin (Metis shape + GZ0701 hole) on PG19",
		kept: [],
		kills: []
	}
)

const diffRoot = "DagDiff"

/**
 * Schema for Item 34: 7 hoisted vs unhoisted reference pairs covering semijoin, antijoin,
 * aggregating caller (`candNeedsFull`), 2-subset narrowing, existence-only caller, correlated
 * EXISTS inside UNION arms, and multi-change multi-stratum write.
 */
const diffInput = (checkoutRoot: string): string => {
	const OutGroup = g.lockGroup("OutGroup", { grp: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)
	const Fact = g.relation(
		"Fact",
		{ grp: g.int8, id: g.int8, a: g.int8, b: g.int8, secret: g.int8 },
		(r) => [r.grp, r.id]
	)
	const Probe = g.relation("Probe", { grp: g.int8, id: g.int8, tag: g.int8 }, (r) => [r.grp, r.id])
	const OutA = g.mutable(OutGroup, "OutA", { grp: g.int8, id: g.int8, val: g.int8 }, (r) => [
		r.grp,
		r.id
	])
	const OutB = g.mutable(OutGroup, "OutB", { grp: g.int8, id: g.int8, val: g.int8 }, (r) => [
		r.grp,
		r.id
	])
	const StageLog = g.relation("StageLog", { grp: g.int8, id: g.int8, val: g.int8 }, (r) => [
		r.grp,
		r.id
	])
	const OutAfter = g.mutable(
		OutGroup,
		"OutAfter",
		{ grp: g.int8, id: g.int8, val: g.int8 },
		(r) => [r.grp, r.id]
	)

	const S = g.schema(diffRoot, [Fact, Probe, OutA, OutB, StageLog, OutAfter], [OutGroup])

	const sharedFact = g
		.query("sharedFact", S)
		.params({ k: g.int8 })
		.rule((r, p) => {
			const { id, a, b, secret } = r.vars({ f: Fact }).f
			return r.atom(Fact, { grp: p.k, id, a, b, secret }).project({ id, a, b, secret })
		})

	const sharedFiltered = g
		.query("sharedFiltered", S)
		.over([sharedFact], {})
		.rule((r, _p, [sf]) => {
			const { id, a, b } = r.vars({ f: sf }).f
			return r.atom(sf, { id, a, b }).select(g.ge(a, 2n)).project({ id, a, b })
		})
		.rule((r, _p, [sf]) => {
			const { id, a, b } = r.vars({ f: sf }).f
			return r.atom(sf, { id, a, b }).select(g.ge(b, 2n)).project({ id, a, b })
		})

	const qSemiHoist = g
		.query("qSemiHoist", S)
		.params({ grp: g.int8 })
		.rule((r, p) => {
			const { id, tag } = r.vars({ pr: Probe }).pr
			return r
				.atom(Probe, { grp: p.grp, id, tag })
				.select(g.and(g.ge(tag, 1n), r.semijoin(sharedFact.bind({ k: p.grp }), { id })))
				.project({ id, tag })
		})
		.rule((r, p) => {
			const { id, tag } = r.vars({ pr: Probe }).pr
			return r
				.atom(Probe, { grp: p.grp, id, tag })
				.select(g.and(g.lt(tag, 1n), r.semijoin(sharedFact.bind({ k: p.grp }), { id })))
				.project({ id, tag })
		})

	const qSemiBase = g
		.query("qSemiBase", S)
		.params({ grp: g.int8 })
		.rule((r, p) => {
			const { id, tag } = r.vars({ pr: Probe }).pr
			return r
				.atom(Probe, { grp: p.grp, id, tag })
				.select(g.and(g.ge(tag, 1n), r.semijoin(Fact, { grp: p.grp, id })))
				.project({ id, tag })
		})
		.rule((r, p) => {
			const { id, tag } = r.vars({ pr: Probe }).pr
			return r
				.atom(Probe, { grp: p.grp, id, tag })
				.select(g.and(g.lt(tag, 1n), r.semijoin(Fact, { grp: p.grp, id })))
				.project({ id, tag })
		})

	const qAntiHoist = g
		.query("qAntiHoist", S)
		.params({ grp: g.int8 })
		.rule((r, p) => {
			const { id, tag } = r.vars({ pr: Probe }).pr
			return r
				.atom(Probe, { grp: p.grp, id, tag })
				.select(g.and(g.ge(tag, 1n), r.antijoin(sharedFact.bind({ k: p.grp }), { id })))
				.project({ id, tag })
		})
		.rule((r, p) => {
			const { id, tag } = r.vars({ pr: Probe }).pr
			return r
				.atom(Probe, { grp: p.grp, id, tag })
				.select(g.and(g.lt(tag, 1n), r.antijoin(sharedFact.bind({ k: p.grp }), { id })))
				.project({ id, tag })
		})

	const qAntiBase = g
		.query("qAntiBase", S)
		.params({ k: g.int8 })
		.rule((r, p) => {
			const { id, tag } = r.vars({ pr: Probe }).pr
			return r
				.atom(Probe, { grp: p.k, id, tag })
				.select(g.and(g.ge(tag, 1n), r.antijoin(Fact, { grp: p.k, id })))
				.project({ id, tag })
		})
		.rule((r, p) => {
			const { id, tag } = r.vars({ pr: Probe }).pr
			return r
				.atom(Probe, { grp: p.k, id, tag })
				.select(g.and(g.lt(tag, 1n), r.antijoin(Fact, { grp: p.k, id })))
				.project({ id, tag })
		})

	const qAggHoist = g
		.query("qAggHoist", S)
		.over([sharedFact], {})
		.rule((r, _p, [sf]) => {
			const { a } = r.vars({ f: sf }).f
			return r.atom(sf, { a }).select(r.semijoin(sf, { a })).project({ a, cnt: r.count() })
		})

	const qAggBase = g
		.query("qAggBase", S)
		.params({ k: g.int8 })
		.rule((r, p) => {
			const { a } = r.vars({ f: Fact }).f
			return r.atom(Fact, { grp: p.k, a }).project({ a, cnt: r.count() })
		})

	const qNarrowHoist = g
		.query("qNarrowHoist", S)
		.over([sharedFact], {})
		.rule((r, _p, [sf]) => {
			const { id, a } = r.vars({ f: sf }).f
			return r.atom(sf, { id, a }).project({ id, v: a })
		})
		.rule((r, _p, [sf]) => {
			const { id, b } = r.vars({ f: sf }).f
			return r.atom(sf, { id, b }).project({ id, v: b })
		})

	const qNarrowBase = g
		.query("qNarrowBase", S)
		.params({ k: g.int8 })
		.rule((r, p) => {
			const { id, a } = r.vars({ f: Fact }).f
			return r.atom(Fact, { grp: p.k, id, a }).project({ id, v: a })
		})
		.rule((r, p) => {
			const { id, b } = r.vars({ f: Fact }).f
			return r.atom(Fact, { grp: p.k, id, b }).project({ id, v: b })
		})

	const qExistsHoist = g
		.query("qExistsHoist", S)
		.over([sharedFact], {})
		.rule((r, _p, [sf]) => r.select(r.semijoin(sf, {})).project({ tag: g.int8.of(1n) }))
		.rule((r, _p, [sf]) => r.select(r.antijoin(sf, {})).project({ tag: g.int8.of(2n) }))

	const qExistsBase = g
		.query("qExistsBase", S)
		.params({ k: g.int8 })
		.rule((r, p) => r.select(r.semijoin(Fact, { grp: p.k })).project({ tag: g.int8.of(1n) }))
		.rule((r, p) => r.select(r.antijoin(Fact, { grp: p.k })).project({ tag: g.int8.of(2n) }))

	const qCorrUnionHoist = g
		.query("qCorrUnionHoist", S)
		.params({ grp: g.int8 })
		.rule((r, p) => {
			const { id, tag } = r.vars({ pr: Probe }).pr
			return r
				.atom(Probe, { grp: p.grp, id, tag })
				.select(g.and(g.ge(tag, 1n), r.semijoin(sharedFiltered.bind({ k: p.grp }), { id })))
				.project({ id, tag })
		})
		.rule((r, p) => {
			const { id, tag } = r.vars({ pr: Probe }).pr
			return r
				.atom(Probe, { grp: p.grp, id, tag })
				.select(g.and(g.lt(tag, 1n), r.semijoin(sharedFiltered.bind({ k: p.grp }), { a: tag })))
				.project({ id, tag })
		})

	const qCorrUnionBase = g
		.query("qCorrUnionBase", S)
		.params({ k: g.int8 })
		.rule((r, p) => {
			const { id, tag } = r.vars({ pr: Probe }).pr
			const { a, b } = r.vars({ f: Fact }).f
			return r
				.atom(Probe, { grp: p.k, id, tag })
				.atom(Fact, { grp: p.k, id, a, b })
				.select(g.and(g.ge(tag, 1n), g.or(g.ge(a, 2n), g.ge(b, 2n))))
				.project({ id, tag })
		})
		.rule((r, p) => {
			const { id, tag } = r.vars({ pr: Probe }).pr
			const { b } = r.vars({ f: Fact }).f
			return r
				.atom(Probe, { grp: p.k, id, tag })
				.atom(Fact, { grp: p.k, a: tag, b })
				.select(g.and(g.lt(tag, 1n), g.or(g.ge(tag, 2n), g.ge(b, 2n))))
				.project({ id, tag })
		})

	const hoistStratum0 = g
		.transition(S)
		.over([sharedFact, sharedFiltered], { grp: g.int8 })
		.changes((u, p, [sf, sfilt]) => [
			u.put(OutA, (r) => {
				const { id, a } = r.vars({ x: sfilt }).x
				return r.atom(sfilt, { id, a }).project({ grp: p.grp, id, val: a })
			}),
			u.put(OutB, (r) => {
				const { id, b } = r.vars({ x: sfilt }).x
				return r
					.atom(sfilt, { id, b })
					.select(r.antijoin(sf, { id, b: g.int8.of(0n) }))
					.project({ grp: p.grp, id, val: b })
			}),
			u.insert(StageLog, (r) => {
				const { id, a } = r.vars({ x: sf }).x
				return r
					.atom(sf, { id, a })
					.select(r.semijoin(sf, { id }))
					.project({ grp: p.grp, id, val: a })
			})
		])

	const hoistStratum1 = g
		.transition(S)
		.over([sharedFiltered], { grp: g.int8 })
		.changes((u, p, [sfilt]) => [
			u.put(OutAfter, (r) => {
				const { id, val } = r.vars({ l: StageLog }).l
				const { b } = r.vars({ x: sfilt }).x
				return r
					.atom(StageLog, { grp: p.grp, id, val })
					.atom(sfilt, { id, b })
					.project({ grp: p.grp, id, val: b })
			})
		])

	const wMultiHoist = g.updateProgram(
		"wMultiHoist",
		S,
		g.call,
		g.sequential(hoistStratum0, hoistStratum1),
		[],
		[],
		() => []
	)

	const baseStratum0 = g
		.transition(S)
		.params({ k: g.int8, grp: g.int8 })
		.changes((u, p) => [
			u.put(OutA, (r) => {
				const { id, a, b } = r.vars({ f: Fact }).f
				return r
					.atom(Fact, { grp: p.k, id, a, b })
					.select(g.or(g.ge(a, 2n), g.ge(b, 2n)))
					.project({ grp: p.grp, id, val: a })
			}),
			u.put(OutB, (r) => {
				const { id, a, b } = r.vars({ f: Fact }).f
				return r
					.atom(Fact, { grp: p.k, id, a, b })
					.select(
						g.and(
							g.or(g.ge(a, 2n), g.ge(b, 2n)),
							r.antijoin(Fact, { grp: p.k, id, b: g.int8.of(0n) })
						)
					)
					.project({ grp: p.grp, id, val: b })
			}),
			u.insert(StageLog, (r) => {
				const { id, a } = r.vars({ f: Fact }).f
				return r.atom(Fact, { grp: p.k, id, a }).project({ grp: p.grp, id, val: a })
			})
		])

	const baseStratum1 = g
		.transition(S)
		.params({ k: g.int8, grp: g.int8 })
		.changes((u, p) => [
			u.put(OutAfter, (r) => {
				const { id, val } = r.vars({ l: StageLog }).l
				const { a, b } = r.vars({ f: Fact }).f
				return r
					.atom(StageLog, { grp: p.grp, id, val })
					.atom(Fact, { grp: p.k, id, a, b })
					.select(g.or(g.ge(a, 2n), g.ge(b, 2n)))
					.project({ grp: p.grp, id, val: b })
			})
		])

	const wMultiBase = g.updateProgram(
		"wMultiBase",
		S,
		g.call,
		g.sequential(baseStratum0, baseStratum1),
		[],
		[],
		() => []
	)

	const appUser = g.principal(
		"appUser",
		S,
		[],
		[
			qSemiHoist,
			qSemiBase,
			qAntiHoist,
			qAntiBase,
			qAggHoist,
			qAggBase,
			qNarrowHoist,
			qNarrowBase,
			qExistsHoist,
			qExistsBase,
			qCorrUnionHoist,
			qCorrUnionBase
		],
		[wMultiHoist, wMultiBase],
		[],
		[],
		[
			g.policy(Fact, g.allTuples),
			g.policy(Probe, g.allTuples),
			g.policy(OutA, g.allTuples),
			g.policy(OutB, g.allTuples),
			g.policy(StageLog, g.allTuples),
			g.policy(OutAfter, g.allTuples)
		],
		[],
		[]
	)
	const app = g.loginRole("app", S, [appUser], 4, 1_000)

	const module = `${diffRoot}.schema.ts`
	const described = descOf(checkoutRoot, [
		{ module, export: diffRoot, value: S },
		{ module, export: "OutGroup", value: OutGroup },
		{ module, export: "sharedFact", value: sharedFact },
		{ module, export: "sharedFiltered", value: sharedFiltered },
		{ module, export: "qSemiHoist", value: qSemiHoist },
		{ module, export: "qSemiBase", value: qSemiBase },
		{ module, export: "qAntiHoist", value: qAntiHoist },
		{ module, export: "qAntiBase", value: qAntiBase },
		{ module, export: "qAggHoist", value: qAggHoist },
		{ module, export: "qAggBase", value: qAggBase },
		{ module, export: "qNarrowHoist", value: qNarrowHoist },
		{ module, export: "qNarrowBase", value: qNarrowBase },
		{ module, export: "qExistsHoist", value: qExistsHoist },
		{ module, export: "qExistsBase", value: qExistsBase },
		{ module, export: "qCorrUnionHoist", value: qCorrUnionHoist },
		{ module, export: "qCorrUnionBase", value: qCorrUnionBase },
		{ module, export: "wMultiHoist", value: wMultiHoist },
		{ module, export: "wMultiBase", value: wMultiBase },
		{ module, export: "appUser", value: appUser },
		{ module, export: "app", value: app }
	])
	assert.ok(
		described.kind === "described",
		`DagDiff schema describes cleanly: ${JSON.stringify(described)}`
	)
	const [input] = described.inputs
	const written = encodeInput(defined(input, "DagDiff installation"))
	return written.kind === "text" ? written.text : assert.fail(written.refusal.message)
}

interface DiffFactRow {
	readonly grp: number
	readonly id: number
	readonly a: number
	readonly b: number
	readonly secret: number
}

interface DiffProbeRow {
	readonly grp: number
	readonly id: number
	readonly tag: number
}

interface DiffCase {
	readonly targetGrp: number
	readonly facts: ReadonlyArray<DiffFactRow>
	readonly probes: ReadonlyArray<DiffProbeRow>
}

type DiffSituation =
	| "empty target group"
	| "duplicate a values for agg"
	| "semijoin hit and antijoin hit"
	| "multi-stratum non-empty write"

const dedupByKey = <T>(items: ReadonlyArray<T>, keyOf: (x: T) => string): ReadonlyArray<T> => {
	const seen = new Set<string>()
	const out: Array<T> = []
	for (const x of items) {
		const k = keyOf(x)
		if (!seen.has(k)) {
			seen.add(k)
			out.push(x)
		}
	}
	return out
}

const factRowGen: Gen<DiffFactRow> = (r) => ({
	grp: r.draw(int(1, 2)),
	id: r.draw(int(1, 6)),
	a: r.draw(int(0, 3)),
	b: r.draw(int(0, 3)),
	secret: r.draw(int(100, 999))
})

const probeRowGen: Gen<DiffProbeRow> = (r) => ({
	grp: r.draw(int(1, 2)),
	id: r.draw(int(1, 6)),
	tag: r.draw(int(-1, 3))
})

const rawDiffCaseGen: Gen<DiffCase> = (s) => {
	const targetGrp = s.draw(int(1, 2))
	const facts = dedupByKey(
		s.draw(array(factRowGen, { min: 0, max: 8 })),
		(f) => `${String(f.grp)}:${String(f.id)}`
	)
	const probes = dedupByKey(
		s.draw(array(probeRowGen, { min: 0, max: 6 })),
		(p) => `${String(p.grp)}:${String(p.id)}`
	)
	return { targetGrp, facts, probes }
}

const aimedDiffCase = aimed<DiffCase, DiffSituation>(rawDiffCaseGen, {
	"empty target group": (s) => {
		const base = s.draw(rawDiffCaseGen)
		return {
			targetGrp: 1,
			facts: Arr.filter(base.facts, (f) => f.grp !== 1),
			probes: [{ grp: 1, id: 1, tag: 2 }, ...Arr.filter(base.probes, (p) => p.grp !== 1)]
		}
	},
	"duplicate a values for agg": (s) => {
		const base = s.draw(rawDiffCaseGen)
		const dupFacts: ReadonlyArray<DiffFactRow> = [
			{ grp: 1, id: 1, a: 2, b: 0, secret: 111 },
			{ grp: 1, id: 2, a: 2, b: 3, secret: 222 },
			{ grp: 1, id: 3, a: 0, b: 2, secret: 333 }
		]
		return {
			targetGrp: 1,
			facts: dedupByKey([...dupFacts, ...base.facts], (f) => `${String(f.grp)}:${String(f.id)}`),
			probes: dedupByKey(
				[{ grp: 1, id: 1, tag: 2 }, { grp: 1, id: 5, tag: 0 }, ...base.probes],
				(p) => `${String(p.grp)}:${String(p.id)}`
			)
		}
	},
	"semijoin hit and antijoin hit": (s) => {
		const base = s.draw(rawDiffCaseGen)
		return {
			targetGrp: 1,
			facts: dedupByKey(
				[{ grp: 1, id: 1, a: 3, b: 1, secret: 555 }, ...base.facts],
				(f) => `${String(f.grp)}:${String(f.id)}`
			),
			probes: dedupByKey(
				[
					{ grp: 1, id: 1, tag: 2 },
					{ grp: 1, id: 6, tag: 0 },
					...Arr.filter(base.probes, (p) => !(p.grp === 1 && p.id === 6))
				],
				(p) => `${String(p.grp)}:${String(p.id)}`
			)
		}
	},
	"multi-stratum non-empty write": (s) => {
		const base = s.draw(rawDiffCaseGen)
		return {
			targetGrp: 1,
			facts: dedupByKey(
				[
					{ grp: 1, id: 1, a: 3, b: 0, secret: 701 },
					{ grp: 1, id: 2, a: 1, b: 2, secret: 702 },
					...base.facts
				],
				(f) => `${String(f.grp)}:${String(f.id)}`
			),
			probes: base.probes
		}
	}
})

interface DiffMeta {
	readonly reads: {
		readonly qSemiHoist: CompiledRead
		readonly qSemiBase: CompiledRead
		readonly qAntiHoist: CompiledRead
		readonly qAntiBase: CompiledRead
		readonly qAggHoist: CompiledRead
		readonly qAggBase: CompiledRead
		readonly qNarrowHoist: CompiledRead
		readonly qNarrowBase: CompiledRead
		readonly qExistsHoist: CompiledRead
		readonly qExistsBase: CompiledRead
		readonly qCorrUnionHoist: CompiledRead
		readonly qCorrUnionBase: CompiledRead
	}
	readonly wMultiHoist: string
	readonly wMultiBase: string
}

const buildDiffArtifact = Effect.gen(function* () {
	const bundle = yield* compileFull(repoRoot, diffInput(repoRoot))
	const js = bundle.generatedJs
	const reads = {
		qSemiHoist: extractReadStmt(js, "qSemiHoist"),
		qSemiBase: extractReadStmt(js, "qSemiBase"),
		qAntiHoist: extractReadStmt(js, "qAntiHoist"),
		qAntiBase: extractReadStmt(js, "qAntiBase"),
		qAggHoist: extractReadStmt(js, "qAggHoist"),
		qAggBase: extractReadStmt(js, "qAggBase"),
		qNarrowHoist: extractReadStmt(js, "qNarrowHoist"),
		qNarrowBase: extractReadStmt(js, "qNarrowBase"),
		qExistsHoist: extractReadStmt(js, "qExistsHoist"),
		qExistsBase: extractReadStmt(js, "qExistsBase"),
		qCorrUnionHoist: extractReadStmt(js, "qCorrUnionHoist"),
		qCorrUnionBase: extractReadStmt(js, "qCorrUnionBase")
	}
	assert.ok(Str.includes("MATERIALIZED")(reads.qSemiHoist.text), "qSemiHoist hoisted")
	assert.ok(!Str.includes("MATERIALIZED")(reads.qSemiBase.text), "qSemiBase unhoisted")
	assert.ok(Str.includes("MATERIALIZED")(reads.qAntiHoist.text), "qAntiHoist hoisted")
	assert.ok(!Str.includes("MATERIALIZED")(reads.qAntiBase.text), "qAntiBase unhoisted")
	assert.ok(Str.includes("MATERIALIZED")(reads.qAggHoist.text), "qAggHoist hoisted")
	assert.ok(!Str.includes("MATERIALIZED")(reads.qAggBase.text), "qAggBase unhoisted")
	assert.ok(Str.includes("MATERIALIZED")(reads.qNarrowHoist.text), "qNarrowHoist hoisted")
	assert.ok(!Str.includes('"secret"')(reads.qNarrowHoist.text), "qNarrowHoist omits secret")
	assert.ok(!Str.includes("MATERIALIZED")(reads.qNarrowBase.text), "qNarrowBase unhoisted")
	assert.ok(Str.includes("MATERIALIZED")(reads.qExistsHoist.text), "qExistsHoist hoisted")
	assert.ok(
		!Str.includes('."secret"')(reads.qExistsHoist.text) &&
			!Str.includes('."a"')(reads.qExistsHoist.text) &&
			!Str.includes('."b"')(reads.qExistsHoist.text),
		`qExistsHoist omits unread a, b, secret column reads: ${reads.qExistsHoist.text}`
	)
	assert.ok(!Str.includes("MATERIALIZED")(reads.qExistsBase.text), "qExistsBase unhoisted")
	assert.ok(Str.includes("MATERIALIZED")(reads.qCorrUnionHoist.text), "qCorrUnionHoist hoisted")
	assert.ok(!Str.includes("MATERIALIZED")(reads.qCorrUnionBase.text), "qCorrUnionBase unhoisted")

	const meta: DiffMeta = {
		reads,
		wMultiHoist: extractWriteFn(js, "wMultiHoist"),
		wMultiBase: extractWriteFn(js, "wMultiBase")
	}
	return { bundle, meta }
})

const diffTemplate = Template.database({
	declaredIn: import.meta,
	name: "dag-diff-hoist",
	content: "DagDiff installation with 7 hoisted vs unhoisted query/write pairs and pg_plan_advice",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: (target: TemplateDatabase) =>
		Effect.gen(function* () {
			const { bundle, meta } = yield* buildDiffArtifact
			const admin = yield* client(target.member, target.name)
			yield* installBundle(admin, target.name, bundle)
			yield* query(
				admin,
				`CREATE TABLE public.__dag_diff_meta (name text PRIMARY KEY, sql_text text NOT NULL, advice_text text NOT NULL)`
			)
			const entries: ReadonlyArray<readonly [string, string, string]> = [
				["qSemiHoist", meta.reads.qSemiHoist.text, meta.reads.qSemiHoist.advice],
				["qSemiBase", meta.reads.qSemiBase.text, meta.reads.qSemiBase.advice],
				["qAntiHoist", meta.reads.qAntiHoist.text, meta.reads.qAntiHoist.advice],
				["qAntiBase", meta.reads.qAntiBase.text, meta.reads.qAntiBase.advice],
				["qAggHoist", meta.reads.qAggHoist.text, meta.reads.qAggHoist.advice],
				["qAggBase", meta.reads.qAggBase.text, meta.reads.qAggBase.advice],
				["qNarrowHoist", meta.reads.qNarrowHoist.text, meta.reads.qNarrowHoist.advice],
				["qNarrowBase", meta.reads.qNarrowBase.text, meta.reads.qNarrowBase.advice],
				["qExistsHoist", meta.reads.qExistsHoist.text, meta.reads.qExistsHoist.advice],
				["qExistsBase", meta.reads.qExistsBase.text, meta.reads.qExistsBase.advice],
				["qCorrUnionHoist", meta.reads.qCorrUnionHoist.text, meta.reads.qCorrUnionHoist.advice],
				["qCorrUnionBase", meta.reads.qCorrUnionBase.text, meta.reads.qCorrUnionBase.advice],
				["wMultiHoist", meta.wMultiHoist, ""],
				["wMultiBase", meta.wMultiBase, ""]
			]
			for (const [name, sqlText, adviceText] of entries) {
				yield* Effect.promise(() =>
					admin.query(
						`INSERT INTO public.__dag_diff_meta (name, sql_text, advice_text) VALUES ($1, $2, $3)`,
						[name, sqlText, adviceText]
					)
				)
			}
		}).pipe(Effect.scoped, Effect.orDie)
})

const loadDiffMeta = (admin: Pg.Client) =>
	Effect.gen(function* () {
		const res = yield* Effect.promise(() =>
			admin.query({
				text: `SELECT name, sql_text, advice_text FROM public.__dag_diff_meta`,
				rowMode: "array"
			})
		)
		const byName = new Map<string, CompiledRead>()
		for (const row of res.rows) {
			const name = String(defined(row[0], "meta name"))
			const text = String(defined(row[1], "meta sql_text"))
			const advice = String(defined(row[2], "meta advice_text"))
			byName.set(name, { text, advice })
		}
		const readOf = (k: string): CompiledRead => defined(byName.get(k), `diff meta ${k}`)
		return {
			reads: {
				qSemiHoist: readOf("qSemiHoist"),
				qSemiBase: readOf("qSemiBase"),
				qAntiHoist: readOf("qAntiHoist"),
				qAntiBase: readOf("qAntiBase"),
				qAggHoist: readOf("qAggHoist"),
				qAggBase: readOf("qAggBase"),
				qNarrowHoist: readOf("qNarrowHoist"),
				qNarrowBase: readOf("qNarrowBase"),
				qExistsHoist: readOf("qExistsHoist"),
				qExistsBase: readOf("qExistsBase"),
				qCorrUnionHoist: readOf("qCorrUnionHoist"),
				qCorrUnionBase: readOf("qCorrUnionBase")
			},
			wMultiHoist: readOf("wMultiHoist").text,
			wMultiBase: readOf("wMultiBase").text
		} satisfies DiffMeta
	})

const distinctSorted = (xs: ReadonlyArray<string>): ReadonlyArray<string> =>
	Arr.sort(Arr.fromIterable(new Set(xs)), Order.String)

/** Pure JavaScript relational oracle for all 7 DagDiff shapes on a drawn dataset. */
const jsDiffOracle = (dc: DiffCase) => {
	const fs = Arr.filter(dc.facts, (f) => f.grp === dc.targetGrp)
	const ps = Arr.filter(dc.probes, (p) => p.grp === dc.targetGrp)
	const filtered = Arr.filter(fs, (f) => f.a >= 2 || f.b >= 2)
	const factIds = new Set(Arr.map(fs, (f) => f.id))
	const filteredIds = new Set(Arr.map(filtered, (f) => f.id))
	const filteredAs = new Set(Arr.map(filtered, (f) => f.a))

	const semi = distinctSorted(
		Arr.map(
			Arr.filter(ps, (p) => factIds.has(p.id)),
			(p) => `${String(p.id)}:${String(p.tag)}`
		)
	)
	const anti = distinctSorted(
		Arr.map(
			Arr.filter(ps, (p) => !factIds.has(p.id)),
			(p) => `${String(p.id)}:${String(p.tag)}`
		)
	)
	const countsByA = new Map<number, number>()
	for (const f of fs) {
		countsByA.set(f.a, (countsByA.get(f.a) ?? 0) + 1)
	}
	const agg = distinctSorted(
		Arr.map(Array.from(countsByA.entries()), ([a, cnt]) => `${String(a)}:${String(cnt)}`)
	)
	const narrow = distinctSorted([
		...Arr.map(fs, (f) => `${String(f.id)}:${String(f.a)}`),
		...Arr.map(fs, (f) => `${String(f.id)}:${String(f.b)}`)
	])
	const exists: ReadonlyArray<string> = fs.length > 0 ? ["1"] : ["2"]
	const corrUnion = distinctSorted(
		Arr.map(
			Arr.filter(ps, (p) => (p.tag >= 1 ? filteredIds.has(p.id) : filteredAs.has(p.tag))),
			(p) => `${String(p.id)}:${String(p.tag)}`
		)
	)
	const outA = distinctSorted(
		Arr.map(filtered, (f) => `${String(dc.targetGrp)}:${String(f.id)}:${String(f.a)}`)
	)
	const outB = distinctSorted(
		Arr.map(
			Arr.filter(filtered, (f) => f.b !== 0),
			(f) => `${String(dc.targetGrp)}:${String(f.id)}:${String(f.b)}`
		)
	)
	const stageLog = distinctSorted(
		Arr.map(fs, (f) => `${String(dc.targetGrp)}:${String(f.id)}:${String(f.a)}`)
	)
	const outAfter = distinctSorted(
		Arr.map(filtered, (f) => `${String(dc.targetGrp)}:${String(f.id)}:${String(f.b)}`)
	)
	return { semi, anti, agg, narrow, exists, corrUnion, outA, outB, stageLog, outAfter }
}

const snapshotWriteTables = (admin: Pg.Client) =>
	Effect.gen(function* () {
		const readTbl = (tbl: string) =>
			query(
				admin,
				`SELECT "grp" || ':' || "id" || ':' || "val" FROM "${diffRoot}"."${tbl}" ORDER BY "grp", "id"`
			)
		const outA: ReadonlyArray<string> = yield* readTbl("OutA")
		const outB: ReadonlyArray<string> = yield* readTbl("OutB")
		const stageLog: ReadonlyArray<string> = yield* readTbl("StageLog")
		const outAfter: ReadonlyArray<string> = yield* readTbl("OutAfter")
		return { outA, outB, stageLog, outAfter }
	})

/** Generated-data 3-way differential property: hoisted PG19 === unhoisted PG19 === JS relational oracle across all 7 shapes. */
export const hoistedQueriesMatchUnhoistedAndOracleOnPostgres = property.explore(aimedDiffCase, {
	needs: { db: Database.fresh(diffTemplate) },
	check:
		({ db }, c: Case<DiffSituation>) =>
		(dc: DiffCase) =>
			Effect.scoped(
				Effect.gen(function* () {
					const clone = yield* db
					const admin = yield* client(clone.member, clone.name)
					const compiled = yield* loadDiffMeta(admin)
					const session = yield* client(clone.member, clone.name)
					const role = `r__${diffRoot}__appUser`

					if (dc.facts.length > 0) {
						const vals = Arr.join(
							Arr.map(
								dc.facts,
								(f) =>
									`(${String(f.grp)}, ${String(f.id)}, ${String(f.a)}, ${String(f.b)}, ${String(f.secret)})`
							),
							", "
						)
						yield* query(
							admin,
							`INSERT INTO "${diffRoot}"."Fact" ("grp", "id", "a", "b", "secret") VALUES ${vals}`
						)
					}
					if (dc.probes.length > 0) {
						const vals = Arr.join(
							Arr.map(dc.probes, (p) => `(${String(p.grp)}, ${String(p.id)}, ${String(p.tag)})`),
							", "
						)
						yield* query(
							admin,
							`INSERT INTO "${diffRoot}"."Probe" ("grp", "id", "tag") VALUES ${vals}`
						)
					}

					const oracle = jsDiffOracle(dc)
					const targetFacts = Arr.filter(dc.facts, (f) => f.grp === dc.targetGrp)
					if (targetFacts.length === 0) {
						c.note("empty target group")
					}
					const aSeen = new Set<number>()
					for (const f of targetFacts) {
						if (aSeen.has(f.a)) {
							c.note("duplicate a values for agg")
						}
						aSeen.add(f.a)
					}
					if (oracle.semi.length > 0 && oracle.anti.length > 0) {
						c.note("semijoin hit and antijoin hit")
					}
					if (oracle.outA.length > 0 && oracle.outAfter.length > 0) {
						c.note("multi-stratum non-empty write")
					}

					const kArg = [String(dc.targetGrp)]
					const checkPair = (
						label: string,
						hoist: CompiledRead,
						base: CompiledRead,
						expected: ReadonlyArray<string>
					) =>
						Effect.gen(function* () {
							const gotHoist = yield* execReadChecked(
								session,
								role,
								"{}",
								`${label}.hoist`,
								hoist,
								kArg
							)
							const gotBase = yield* execReadChecked(
								session,
								role,
								"{}",
								`${label}.base`,
								base,
								kArg
							)
							assert.deepEqual(
								gotHoist,
								gotBase,
								`${label}: hoisted PG19 must match unhoisted PG19`
							)
							assert.deepEqual(gotHoist, expected, `${label}: hoisted PG19 must match JS oracle`)
						})

					yield* checkPair(
						"semijoin",
						compiled.reads.qSemiHoist,
						compiled.reads.qSemiBase,
						oracle.semi
					)
					yield* checkPair(
						"antijoin",
						compiled.reads.qAntiHoist,
						compiled.reads.qAntiBase,
						oracle.anti
					)
					yield* checkPair(
						"agg(candNeedsFull)",
						compiled.reads.qAggHoist,
						compiled.reads.qAggBase,
						oracle.agg
					)
					yield* checkPair(
						"narrowing(2-subsets)",
						compiled.reads.qNarrowHoist,
						compiled.reads.qNarrowBase,
						oracle.narrow
					)
					yield* checkPair(
						"existence-only",
						compiled.reads.qExistsHoist,
						compiled.reads.qExistsBase,
						oracle.exists
					)
					yield* checkPair(
						"correlated-exists-union",
						compiled.reads.qCorrUnionHoist,
						compiled.reads.qCorrUnionBase,
						oracle.corrUnion
					)

					const kPairSql = `${String(dc.targetGrp)}::int8, ${String(dc.targetGrp)}::int8`
					yield* callWithZeroWarnings(clone.member, clone.name, role, admin, compiled.wMultiHoist, [
						kPairSql
					])
					const hoistTables = yield* snapshotWriteTables(admin)

					yield* query(
						admin,
						`TRUNCATE "${diffRoot}"."OutA", "${diffRoot}"."OutB", "${diffRoot}"."StageLog", "${diffRoot}"."OutAfter"`
					)
					yield* callWithZeroWarnings(clone.member, clone.name, role, admin, compiled.wMultiBase, [
						kPairSql
					])
					const baseTables = yield* snapshotWriteTables(admin)

					assert.deepEqual(
						hoistTables,
						baseTables,
						"multi-change multi-stratum write: hoisted PG19 must match unhoisted PG19"
					)
					assert.deepEqual(
						hoistTables,
						{
							outA: oracle.outA,
							outB: oracle.outB,
							stageLog: oracle.stageLog,
							outAfter: oracle.outAfter
						},
						"multi-change multi-stratum write: hoisted PG19 must match JS oracle"
					)
				})
			),
	oracle: {
		kind: "second-implementation",
		name: "3-way differential oracle: hoisted PG19 vs unhoisted PG19 reference vs independent JS relational oracle under pg_plan_advice.feedback_warnings = on"
	},
	kept: [],
	kills: []
})
