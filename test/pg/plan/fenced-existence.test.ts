/**
 * Fenced existence tests over 0-column truth-heading inner sides and locally-closed `cenv`-reading shared tests on
 * stock PostgreSQL 19 under `pg_plan_advice.feedback_warnings = on`:
 *
 * - `finalPartDirect` / `hasPriorDirect`: direct antijoin and semijoin over an aggregating query (`priorParts`, exact
 *   Metis `finalParts` shape -> `truthHeading` `fencedStatement` projecting `1 AS c__0`);
 * - `finalOrZeroDirect`: disjunction combining an empty-heading fenced antijoin with a scalar predicate (`armBelow` at
 *   depth 1 + `FencedTest.planAt` replanning across split arms);
 * - `notLatestPart`: antijoin over an ordered `take(1)` set-bound query (`latestPart` -> `truthHeading` `fencedStatement`);
 * - `sessionSummary` with nested `FacetUnion` child `status` (exact Metis `controlOf` shape): each arm reads a
 *   multi-arm derived relation (`PartLabel`, `UncorrelatedSide` reading enclosing `cenv` via `False :: rm`) and tests a
 *   multi-atom query (`endedFinal`, itself containing a nested empty-heading `fencedStatement` over `priorParts`)
 *   correlated solely to the parent row (`cenv`) -> deduplicated once per parent row as a locally-closed `SharedTest`
 *   CTE inside the child's `LATERAL (WITH ...)`.
 *
 * Oracle: hand-evaluated relational algebra over the seeded rows, plus PostgreSQL 19 `pg_plan_advice` feedback
 * (`pgpa_planner_feedback_warning`: zero unmatched or failed advice items across both custom and generic plans).
 */

import {
	isArray,
	itemsOf,
	type Json,
	member as memberAt,
	parseJson
} from "@bjornpagen/grizzle-oracle/json"
import * as g from "@bjornpagen/grizzle-schema"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { encodeInput } from "@bjornpagen/grizzle-schema/wire"
import { assert, defined } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Option, String as Str } from "effect"
import {
	asSuperuser,
	begin,
	client,
	dropRoles,
	installed,
	node,
	projectOf,
	query,
	readRole
} from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind measured
 * @evidence the empty template of test/pg/plan/write-advice.test.ts, built under the same budget.
 * @scope one template build of an empty database on one member
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "fenced-existence",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "FencedEx"

const shortText = g.str.bytes(64)

/** Builds the canonical compile input exercising empty-heading fenced tests and locally-closed `cenv` shared tests. */
const fencedInput = (checkoutRoot: string): string => {
	const Session = g.relation("Session", { id: g.int8, pkg: shortText, path: shortText }, (r) => [
		r.id
	])
	const Part = g.relation("Part", { pkg: shortText, path: shortText, start: g.int8 }, (r) => [
		r.pkg,
		r.path,
		r.start
	])
	const PartEnd = g.relation("PartEnd", { id: g.int8, part: g.int8 }, (r) => [r.id, r.part])
	const PartNote = g.relation(
		"PartNote",
		{ pkg: shortText, path: shortText, start: g.int8, label: shortText },
		(r) => [r.pkg, r.path, r.start]
	)
	const PartLabel = g
		.derivedRelation("PartLabel", (r) => {
			const { pkg, path, start, label } = r.vars({ noted: PartNote }).noted
			return r.atom(PartNote, { pkg, path, start, label }).project({ pkg, path, start, label })
		})
		.rule((r) => {
			const { pkg, path, start } = r.vars({ unnoted: Part }).unnoted
			return r
				.atom(Part, { pkg, path, start })
				.select(r.antijoin(PartNote, { pkg, path, start }))
				.project({ pkg, path, start, label: shortText.of("default") })
		})

	const FencedEx = g.schema(root, [Session, Part, PartEnd, PartNote, PartLabel], [])

	const partPlaces = g.query("partPlaces", FencedEx).rule((r) => {
		const { pkg, path, start } = r.vars({ part: Part }).part
		return r.atom(Part, { pkg, path, start }).project({ pkg, path, start })
	})

	const priorParts = g.query("priorParts", FencedEx).rule((r) => {
		const { pkg, path, start: part } = r.vars({ later: partPlaces.bind({}) }).later
		const { start: before } = r.vars({ earlier: partPlaces.bind({}) }).earlier
		return r
			.atom(partPlaces.bind({}), { pkg, path, start: part })
			.atom(partPlaces.bind({}), { pkg, path, start: before })
			.select(g.lt(before, part))
			.project({ pkg, path, part, prior: r.max(before) })
	})

	const latestPart = g
		.query("latestPart", FencedEx)
		.params({ pPkg: shortText, pPath: shortText })
		.rule((r, p) => {
			const { start } = r.vars({ part: Part }).part
			return r.atom(Part, { pkg: p.pPkg, path: p.pPath, start }).project({ start })
		})
		.orderBy((h) => [g.desc(h.start)])
		.take(1)

	const endedFinal = g.query("endedFinal", FencedEx).rule((r) => {
		const { id, pkg, path } = r.vars({ sess: Session }).sess
		const { start } = r.vars({ part: Part }).part
		return r
			.atom(Session, { id, pkg, path })
			.atom(Part, { pkg, path, start })
			.atom(PartEnd, { id, part: start })
			.select(r.antijoin(priorParts.bind({}), { pkg, path, prior: start }))
			.project({ id })
	})

	const finalPartDirect = g
		.query("finalPartDirect", FencedEx)
		.params({ id: g.int8 })
		.rule((r, p) => {
			const { pkg, path } = r.vars({ sess: Session }).sess
			const { start } = r.vars({ part: Part }).part
			return r
				.atom(Session, { id: p.id, pkg, path })
				.atom(Part, { pkg, path, start })
				.select(r.antijoin(priorParts.bind({}), { pkg, path, prior: start }))
				.project({ part: start })
		})

	const hasPriorDirect = g
		.query("hasPriorDirect", FencedEx)
		.params({ id: g.int8 })
		.rule((r, p) => {
			const { pkg, path } = r.vars({ sess: Session }).sess
			const { start } = r.vars({ part: Part }).part
			return r
				.atom(Session, { id: p.id, pkg, path })
				.atom(Part, { pkg, path, start })
				.select(r.semijoin(priorParts.bind({}), { pkg, path, prior: start }))
				.project({ part: start })
		})

	const finalOrZeroDirect = g
		.query("finalOrZeroDirect", FencedEx)
		.params({ id: g.int8 })
		.rule((r, p) => {
			const { pkg, path } = r.vars({ sess: Session }).sess
			const { start } = r.vars({ part: Part }).part
			return r
				.atom(Session, { id: p.id, pkg, path })
				.atom(Part, { pkg, path, start })
				.select(g.or(r.antijoin(priorParts.bind({}), { pkg, path, prior: start }), g.eq(start, 0n)))
				.project({ part: start })
		})

	const notLatestPart = g
		.query("notLatestPart", FencedEx)
		.params({ pkg: shortText, path: shortText })
		.rule((r, p) => {
			const { start } = r.vars({ part: Part }).part
			return r
				.atom(Part, { pkg: p.pkg, path: p.path, start })
				.select(r.antijoin(latestPart.bind({ pPkg: p.pkg, pPath: p.path }), { start }))
				.project({ part: start })
		})

	const sessionSummary = g
		.query("sessionSummary", FencedEx)
		.params({ id: g.int8 })
		.rule((r, p) => {
			const { pkg, path } = r.vars({ sess: Session }).sess
			return r.atom(Session, { id: p.id, pkg, path }).project({ id: p.id, pkg, path })
		})
		.nest(
			{
				status: (c, sess) =>
					c
						.rule((r) => {
							const { start, label } = r.vars({ lbl: PartLabel }).lbl
							return r
								.atom(PartLabel, { pkg: sess.pkg, path: sess.path, start, label })
								.select(r.semijoin(endedFinal.bind({}), { id: sess.id }))
								.project({ start, label, ended: g.bool.of(true) })
						})
						.rule((r) => {
							const { start, label } = r.vars({ lbl: PartLabel }).lbl
							return r
								.atom(PartLabel, { pkg: sess.pkg, path: sess.path, start, label })
								.select(r.antijoin(endedFinal.bind({}), { id: sess.id }))
								.project({ start, label, ended: g.bool.of(false) })
						})
						.orderBy((h) => [g.asc(h.start), g.asc(h.label), g.asc(h.ended)])
			},
			g.many
		)

	const seed = g.updateProgram(
		"seed",
		FencedEx,
		g.call,
		g
			.transition(FencedEx)
			.params({
				sessions: g.tuplesOf(Session),
				parts: g.tuplesOf(Part),
				ends: g.tuplesOf(PartEnd),
				notes: g.tuplesOf(PartNote)
			})
			.changes((u, p) => [
				u.insert(Session, p.sessions),
				u.insert(Part, p.parts),
				u.insert(PartEnd, p.ends),
				u.insert(PartNote, p.notes)
			]),
		[],
		[],
		() => []
	)

	const reader = g.principal(
		"reader",
		FencedEx,
		[],
		[finalPartDirect, hasPriorDirect, finalOrZeroDirect, notLatestPart, sessionSummary],
		[seed],
		[],
		[],
		[
			g.policy(Session, g.allTuples),
			g.policy(Part, g.allTuples),
			g.policy(PartEnd, g.allTuples),
			g.policy(PartNote, g.allTuples)
		],
		[],
		[]
	)
	const app = g.loginRole("app", FencedEx, [reader], 4, 1_000)

	const module = `${root}.schema.ts`
	const described = descOf(checkoutRoot, [
		{ module, export: root, value: FencedEx },
		{ module, export: "partPlaces", value: partPlaces },
		{ module, export: "priorParts", value: priorParts },
		{ module, export: "latestPart", value: latestPart },
		{ module, export: "endedFinal", value: endedFinal },
		{ module, export: "finalPartDirect", value: finalPartDirect },
		{ module, export: "hasPriorDirect", value: hasPriorDirect },
		{ module, export: "finalOrZeroDirect", value: finalOrZeroDirect },
		{ module, export: "notLatestPart", value: notLatestPart },
		{ module, export: "sessionSummary", value: sessionSummary },
		{ module, export: "seed", value: seed },
		{ module, export: "reader", value: reader },
		{ module, export: "app", value: app }
	])
	assert.ok(
		described.kind === "described",
		`the fenced-existence schema is described: ${JSON.stringify(described)}`
	)
	const [input] = described.inputs
	const written = encodeInput(defined(input, "one installation"))
	return written.kind === "text" ? written.text : assert.fail(written.refusal.message)
}

interface PreparedSpec {
	readonly label: string
	readonly text: string
	readonly advice: string
	readonly values: ReadonlyArray<string | ReadonlyArray<string>>
}

const textMember = (value: Json, key: string): string => {
	const found = Option.getOrUndefined(memberAt(value, key))
	assert.ok(typeof found === "string", `expected string member ${key}`)
	return found
}

const boolMember = (value: Json, key: string): boolean => {
	const found = Option.getOrUndefined(memberAt(value, key))
	assert.ok(typeof found === "boolean", `expected boolean member ${key}`)
	return found
}

const arrayMember = (value: Json, key: string): ReadonlyArray<Json> =>
	itemsOf(defined(Option.getOrUndefined(memberAt(value, key)), `member ${key}`))

const partRows = (rootJson: Json, key: string): ReadonlyArray<string> =>
	Arr.map(arrayMember(rootJson, key), (row) => textMember(row, "part"))

const summaryStatusTags = (rootJson: Json, key: string): ReadonlyArray<string> => {
	const rows = arrayMember(rootJson, key)
	const first = defined(rows[0], `${key}[0]`)
	return Arr.map(
		arrayMember(first, "status"),
		(row) =>
			`${textMember(row, "start")}/${textMember(row, "label")}/${String(boolMember(row, "ended"))}`
	)
}

const specParamValue = (value: Json): string | ReadonlyArray<string> => {
	if (typeof value === "string") {
		return value
	}
	assert.ok(isArray(value), "expected string or string[] parameter value")
	return Arr.map(value.items, (item) => {
		assert.ok(typeof item === "string", "expected string inside array parameter")
		return item
	})
}

const preparedSpecs = (rootJson: Json): ReadonlyArray<PreparedSpec> =>
	Arr.map(arrayMember(rootJson, "specs"), (item) => ({
		label: textMember(item, "label"),
		text: textMember(item, "text"),
		advice: textMember(item, "advice"),
		values: Arr.map(arrayMember(item, "values"), specParamValue)
	}))

/** Runs a prepared statement seven times (custom plans 1-5 and generic plans 6+) with `feedback_warnings = on`. */
const checkAdvisedSql = (member: PgMember, database: string, role: string, spec: PreparedSpec) =>
	Effect.gen(function* () {
		const session = yield* client(member, database)
		const warnings: Array<string> = []
		session.on("notice", (n) => {
			warnings.push(`${n.message ?? ""}: ${n.detail ?? ""}`)
		})
		const stmtName = `adv_${spec.label}`
		for (let i = 0; i < 7; i++) {
			yield* begin(session, role)
			yield* query(session, "SET LOCAL pg_plan_advice.feedback_warnings = on")
			yield* Effect.promise(() =>
				session.query("SELECT pg_catalog.set_config('pg_plan_advice.advice', $1, true)", [
					spec.advice
				])
			)
			yield* Effect.promise(() =>
				session.query({ name: stmtName, text: spec.text, values: [...spec.values] })
			)
			yield* query(session, "COMMIT")
		}
		assert.deepEqual(
			warnings,
			[],
			`${spec.label}: every pg_plan_advice item must match with zero warnings.\nSQL: ${spec.text}\nADVICE: ${spec.advice}`
		)
	})

const clientProgram = Arr.join(
	[
		`import { Effect } from "effect"`,
		`import * as G from "@bjornpagen/grizzle/run"`,
		`import * as T from "./FencedEx.schema.g.js"`,
		`const call = (op) => Effect.runPromise(Effect.result(op).pipe(G.Deadline.within("20 seconds"), Effect.provide(G.NodeDb.layer({ login: T.app, deploymentId: "fenced-ex", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } }))))`,
		`const p = G.principal(T.app.roles.reader, {})`,
		`const w = await call(G.write(T.seed, {`,
		`  sessions: [{ id: 1n, pkg: "p1", path: "t1" }, { id: 2n, pkg: "p1", path: "t1" }, { id: 3n, pkg: "p2", path: "t2" }],`,
		`  parts: [`,
		`    { pkg: "p1", path: "t1", start: 0n },`,
		`    { pkg: "p1", path: "t1", start: 10n },`,
		`    { pkg: "p1", path: "t1", start: 20n },`,
		`    { pkg: "p2", path: "t2", start: 5n }`,
		`  ],`,
		`  ends: [{ id: 1n, part: 20n }, { id: 2n, part: 10n }],`,
		`  notes: [{ pkg: "p1", path: "t1", start: 10n, label: "mid" }]`,
		`}, p))`,
		`const ok = (r) => r._tag === "Success" ? r.success : r._tag`,
		`const fp1 = ok(await call(G.read(T.finalPartDirect, { id: 1n }, p)))`,
		`const fp3 = ok(await call(G.read(T.finalPartDirect, { id: 3n }, p)))`,
		`const hp1 = ok(await call(G.read(T.hasPriorDirect, { id: 1n }, p)))`,
		`const hp3 = ok(await call(G.read(T.hasPriorDirect, { id: 3n }, p)))`,
		`const fz1 = ok(await call(G.read(T.finalOrZeroDirect, { id: 1n }, p)))`,
		`const fz3 = ok(await call(G.read(T.finalOrZeroDirect, { id: 3n }, p)))`,
		`const nl1 = ok(await call(G.read(T.notLatestPart, { pkg: "p1", path: "t1" }, p)))`,
		`const nl2 = ok(await call(G.read(T.notLatestPart, { pkg: "p2", path: "t2" }, p)))`,
		`const sum1 = ok(await call(G.read(T.sessionSummary, { id: 1n }, p)))`,
		`const sum2 = ok(await call(G.read(T.sessionSummary, { id: 2n }, p)))`,
		`const sum3 = ok(await call(G.read(T.sessionSummary, { id: 3n }, p)))`,
		`const specs = [`,
		`  { label: "finalPartDirect", text: T.finalPartDirect.prepared.statement.text, advice: T.finalPartDirect.prepared.statement.advice, values: ["1"] },`,
		`  { label: "hasPriorDirect", text: T.hasPriorDirect.prepared.statement.text, advice: T.hasPriorDirect.prepared.statement.advice, values: ["1"] },`,
		`  { label: "finalOrZeroDirect", text: T.finalOrZeroDirect.prepared.statement.text, advice: T.finalOrZeroDirect.prepared.statement.advice, values: ["1"] },`,
		`  { label: "notLatestPart", text: T.notLatestPart.prepared.statement.text, advice: T.notLatestPart.prepared.statement.advice, values: ["t1", "p1"] },`,
		`  { label: "sessionSummary_root", text: T.sessionSummary.prepared.statement.text, advice: T.sessionSummary.prepared.statement.advice, values: ["1"] },`,
		`  { label: "sessionSummary_status", text: T.sessionSummary.children[0].prepared.statement.text, advice: T.sessionSummary.children[0].prepared.statement.advice, values: [["1"], ["t1"], ["p1"]] }`,
		`]`,
		`console.log(JSON.stringify({ write: w._tag, fp1, fp3, hp1, hp3, fz1, fz3, nl1, nl2, sum1, sum2, sum3, specs }, (_, v) => typeof v === "bigint" ? v.toString() : v))`
	],
	"\n"
)

const run = (checkoutRoot: string, member: PgMember, database: string) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const { dir, descs } = yield* projectOf(checkoutRoot, [[root, fencedInput(checkoutRoot)]])
		const config = `${dir}/grizzle.config.ts`
		const text = yield* fs.readFileString(config)
		yield* fs.writeFileString(config, Str.replace('planAdvice: "off"', 'planAdvice: "on"')(text))
		const admin = yield* client(member, database)
		yield* query(
			admin,
			`ALTER DATABASE "${database}" SET session_preload_libraries = 'pg_plan_advice'`
		)
		yield* installed(checkoutRoot, dir, descs, member, database)
		const role = yield* readRole(admin, root)

		const answered = yield* node(dir, clientProgram, [], member, database, asSuperuser)
		assert.equal(answered.status, 0, `client failed: ${Arr.join(answered.lines, "\n")}`)
		const payloadLine = Arr.last(answered.lines).pipe(Option.getOrElse(() => ""))
		const parsed = defined(Option.getOrUndefined(parseJson(payloadLine)), "valid JSON output")

		assert.equal(textMember(parsed, "write"), "Success", "seed write succeeds")
		assert.deepEqual(
			partRows(parsed, "fp1"),
			["20"],
			"finalPartDirect finds the last part of multi-part p1/t1"
		)
		assert.deepEqual(
			partRows(parsed, "fp3"),
			["5"],
			"finalPartDirect finds the sole part of single-part p2/t2"
		)
		assert.deepEqual(
			partRows(parsed, "hp1"),
			["0", "10"],
			"hasPriorDirect finds parts followed by a later part"
		)
		assert.deepEqual(partRows(parsed, "hp3"), [], "hasPriorDirect is empty for single-part p2/t2")
		assert.deepEqual(
			partRows(parsed, "fz1"),
			["0", "20"],
			"finalOrZeroDirect finds start=0 and final part 20"
		)
		assert.deepEqual(partRows(parsed, "fz3"), ["5"], "finalOrZeroDirect finds sole part 5")
		assert.deepEqual(partRows(parsed, "nl1"), ["0", "10"], "notLatestPart excludes latest part 20")
		assert.deepEqual(partRows(parsed, "nl2"), [], "notLatestPart is empty for single-part p2/t2")
		assertThat(
			summaryStatusTags(parsed, "sum1"),
			multisetOf(["0/default/true", "10/mid/true", "20/default/true"])
		)
		assertThat(
			summaryStatusTags(parsed, "sum2"),
			multisetOf(["0/default/false", "10/mid/false", "20/default/false"])
		)
		assertThat(summaryStatusTags(parsed, "sum3"), multisetOf(["5/default/false"]))

		for (const spec of preparedSpecs(parsed)) {
			assert.ok(Str.includes("INDEX")(spec.advice), `${spec.label} carries index-scan advice`)
			yield* checkAdvisedSql(member, database, role, spec)
		}
	})

/** Empty-heading fenced tests and locally-closed `cenv` shared tests execute and match pg_plan_advice on PG19. */
export const fencedExistenceAndLocalSharedTestsMatchAdviceOnPostgres = property.exhaust(
	finite((source) => source.draw(element(["fenced-existence"] as const))),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [],
		check:
			({ db, checkout }) =>
			() =>
				Effect.scoped(
					Effect.gen(function* () {
						const clone = yield* db
						const dir = yield* checkout
						yield* dropRoles(clone.member, clone.name, root)
						yield* run(dir, clone.member, clone.name).pipe(
							Effect.ensuring(dropRoles(clone.member, clone.name, root))
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "hand-evaluated relational algebra and PostgreSQL 19 pg_plan_advice feedback"
		},
		box: "empty-heading fenced tests and locally-closed cenv shared tests installed and executed under pg_plan_advice",
		kept: [],
		kills: []
	}
)
