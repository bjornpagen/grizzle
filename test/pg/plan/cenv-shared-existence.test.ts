/**
 * Locally-closed `cenv`-only nested existence tests, `cenv`-only `DJoin DInner` materialized CTEs, and
 * `isMaterializedCteScan` advice soundness on stock PostgreSQL 19 under `pg_plan_advice`:
 *
 * - `sessionSummary.status` (multi-arm `FacetUnion` child): each arm reads a 2-arm derived relation (`PartLabel`) and
 *   tests a multi-atom query with a nested antijoin (`endedFinal`) correlated solely to the parent row (`sess.id`),
 *   deduplicated once per parent row as a locally-closed shared CTE inside the child's `LATERAL (WITH ...)`;
 * - `sessionSummary.times`: joins `Part` (`start <> cap`) against a `cenv`-only aggregating query (`maxCap` over the
 *   2-arm union `rawCaps`, pushed by `GroupPush` into a `cenv`-only `DJoin DInner` -> `UncorrelatedSide`
 *   `MaterializedCte` via `False :: rm`) under a `cenv`-only `antijoin(stretched)`, placing the bare `MaterializedCte`
 *   scan on the inner side of a nested loop (`NESTED_LOOP_PLAIN`, proving `isMaterializedCteScan` suppresses
 *   `NESTED_LOOP_MATERIALIZE` over `MaterializedCte` which PostgreSQL 19 `pg_plan_advice` marks `"matched, failed"`);
 * - `sessionSummary.guarded`: reads `Part` under `or(antijoin(stretched), start = 0)` with `take(10)`, exercising
 *   `closedBelow` at depth 2 (`Drop (Drop ThinId)`) inside a nested `LATERAL` child.
 *
 * Oracle: a second implementation in JavaScript evaluating the exact relational algebra over the seeded rows, plus
 * PostgreSQL 19 `EXPLAIN (COSTS OFF, GENERIC_PLAN, PLAN_ADVICE)` and `pg_plan_advice.feedback_warnings = on`
 * (100% matched advice items, zero warnings across custom and generic plans).
 */

import { isArray, isObject } from "@bjornpagen/grizzle-oracle/json"
import * as g from "@bjornpagen/grizzle-schema"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { encodeInput } from "@bjornpagen/grizzle-schema/wire"
import { assert, defined } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { finite } from "@bjornpagen/testing/gen"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { regex } from "arkregex"
import { Array as Arr, Effect, FileSystem, Order, String as Str } from "effect"
import {
	asSuperuser,
	begin,
	client,
	dropRoles,
	generatedReads,
	installed,
	jsonOf,
	node,
	type Printed,
	printedJson,
	projectOf,
	query,
	readRole
} from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind measured
 * @owner the cenv-shared-existence test (test/pg/plan)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @evidence the empty template of test/pg/plan/write-advice.test.ts, built under the same budget.
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "cenv-shared-existence",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "CenvShared"
const shortText = g.str.bytes(64)
const NO_GATHER = regex("NO_GATHER\\(([^)]+)\\)")

interface SessionRow {
	readonly id: bigint
	readonly pkg: string
	readonly path: string
}

interface PartRow {
	readonly pkg: string
	readonly path: string
	readonly start: bigint
}

interface PartEndRow {
	readonly id: bigint
	readonly part: bigint
}

interface PartNoteRow {
	readonly pkg: string
	readonly path: string
	readonly start: bigint
	readonly label: string
}

interface PartLimitRow {
	readonly pkg: string
	readonly path: string
	readonly cap: bigint
}

interface StretchRow {
	readonly id: bigint
	readonly note: string
}

interface SeedData {
	readonly sessions: ReadonlyArray<SessionRow>
	readonly parts: ReadonlyArray<PartRow>
	readonly ends: ReadonlyArray<PartEndRow>
	readonly notes: ReadonlyArray<PartNoteRow>
	readonly limits: ReadonlyArray<PartLimitRow>
	readonly stretches: ReadonlyArray<StretchRow>
}

const seedData: SeedData = {
	sessions: [
		{ id: 1n, pkg: "p1", path: "t1" },
		{ id: 2n, pkg: "p1", path: "t1" },
		{ id: 3n, pkg: "p2", path: "t2" },
		{ id: 4n, pkg: "p1", path: "t1" }
	],
	parts: [
		{ pkg: "p1", path: "t1", start: 0n },
		{ pkg: "p1", path: "t1", start: 10n },
		{ pkg: "p1", path: "t1", start: 20n },
		{ pkg: "p2", path: "t2", start: 5n }
	],
	ends: [
		{ id: 1n, part: 20n },
		{ id: 2n, part: 10n },
		{ id: 4n, part: 20n }
	],
	notes: [{ pkg: "p1", path: "t1", start: 10n, label: "mid" }],
	limits: [
		{ pkg: "p1", path: "t1", cap: 20n },
		{ pkg: "p2", path: "t2", cap: 10n }
	],
	stretches: [{ id: 4n, note: "extended" }]
}

interface OracleSessionResult {
	readonly statusTags: ReadonlyArray<string>
	readonly ordered: Printed
}

/** JavaScript relational-algebra oracle for `sessionSummary(id)` over `data`. */
const oracleSummary = (data: SeedData, id: bigint): OracleSessionResult => {
	const matchingSessions = Arr.filter(data.sessions, (s) => s.id === id)
	const session = defined(matchingSessions[0], `session ${id}`)
	const hasLaterPart = (pkg: string, path: string, start: bigint): boolean =>
		Arr.some(data.parts, (p) => p.pkg === pkg && p.path === path && p.start > start)
	const isEndedFinal = (sid: bigint): boolean =>
		Arr.some(data.sessions, (s) => {
			if (s.id !== sid) {
				return false
			}
			return Arr.some(
				data.parts,
				(p) =>
					p.pkg === s.pkg &&
					p.path === s.path &&
					Arr.some(data.ends, (e) => e.id === s.id && e.part === p.start) &&
					!hasLaterPart(p.pkg, p.path, p.start)
			)
		})
	const isStretched = (sid: bigint): boolean =>
		Arr.some(data.sessions, (s) => s.id === sid && Arr.some(data.stretches, (st) => st.id === s.id))
	const partLabelsFor = (pkg: string, path: string) => {
		const noted = Arr.filter(data.notes, (n) => n.pkg === pkg && n.path === path)
		const unnoted = Arr.map(
			Arr.filter(
				data.parts,
				(p) => p.pkg === pkg && p.path === path && !Arr.some(noted, (n) => n.start === p.start)
			),
			(p) => ({ start: p.start, label: "default" })
		)
		return [...Arr.map(noted, (n) => ({ start: n.start, label: n.label })), ...unnoted]
	}
	const maxCapFor = (pkg: string, path: string): ReadonlyArray<bigint> => {
		const raw = [
			...Arr.map(
				Arr.filter(data.limits, (l) => l.pkg === pkg && l.path === path),
				(l) => l.cap
			),
			...Arr.map(
				Arr.filter(data.notes, (n) => n.pkg === pkg && n.path === path),
				(n) => n.start
			)
		]
		if (raw.length === 0) {
			return []
		}
		const first = defined(raw[0], "first cap")
		return [Arr.reduce(raw, first, (best, cur) => (cur > best ? cur : best))]
	}
	const ended = isEndedFinal(session.id)
	const stretched = isStretched(session.id)
	const statusTags = Arr.map(
		partLabelsFor(session.pkg, session.path),
		(row) => `${row.start.toString()}/${row.label}/${String(ended)}`
	)
	const caps = maxCapFor(session.pkg, session.path)
	const sessParts = Arr.filter(data.parts, (p) => p.pkg === session.pkg && p.path === session.path)
	const timesPairs = stretched
		? []
		: Arr.flatMap(sessParts, (p) =>
				Arr.flatMap(caps, (cap) => (p.start !== cap ? [{ start: p.start, cap }] : []))
			)
	const timesOrder = Order.combine(
		Order.mapInput(
			Order.BigInt,
			(row: { readonly start: bigint; readonly cap: bigint }) => row.start
		),
		Order.mapInput(Order.BigInt, (row: { readonly start: bigint; readonly cap: bigint }) => row.cap)
	)
	const timesSorted = Arr.sort(timesPairs, timesOrder)
	const times: ReadonlyArray<Printed> = Arr.map(timesSorted, (row) => ({
		start: row.start.toString(),
		cap: row.cap.toString()
	}))
	const guardedOrder = Order.mapInput(Order.BigInt, (p: PartRow) => p.start)
	const guardedParts = Arr.sort(
		Arr.filter(sessParts, (p) => !stretched || p.start === 0n),
		guardedOrder
	)
	const guarded: ReadonlyArray<Printed> = Arr.map(guardedParts, (p) => ({
		start: p.start.toString()
	}))
	return {
		statusTags,
		ordered: {
			id: session.id.toString(),
			pkg: session.pkg,
			path: session.path,
			times,
			guarded
		}
	}
}

/** Builds the canonical compile input exercising locally-closed `cenv` shared tests and `cenv`-only `DJoin DInner`. */
const cenvSharedInput = (checkoutRoot: string): string => {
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
	const PartLimit = g.relation(
		"PartLimit",
		{ pkg: shortText, path: shortText, cap: g.int8 },
		(r) => [r.pkg, r.path]
	)
	const Stretch = g.relation("Stretch", { id: g.int8, note: shortText }, (r) => [r.id])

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

	const CenvShared = g.schema(
		root,
		[Session, Part, PartEnd, PartNote, PartLimit, Stretch, PartLabel],
		[]
	)

	const rawCaps = g
		.query("rawCaps", CenvShared)
		.rule((r) => {
			const { pkg, path, cap } = r.vars({ lim: PartLimit }).lim
			return r.atom(PartLimit, { pkg, path, cap }).project({ pkg, path, cap })
		})
		.rule((r) => {
			const { pkg, path, start, label } = r.vars({ noted: PartNote }).noted
			return r.atom(PartNote, { pkg, path, start, label }).project({ pkg, path, cap: start })
		})

	const maxCap = g.query("maxCap", CenvShared).rule((r) => {
		const { pkg, path, cap } = r.vars({ band: rawCaps.bind({}) }).band
		return r.atom(rawCaps.bind({}), { pkg, path, cap }).project({ pkg, path, cap: r.max(cap) })
	})

	const laterPart = g.query("laterPart", CenvShared).rule((r) => {
		const { pkg, path, start } = r.vars({ earlier: Part }).earlier
		const { start: later } = r.vars({ following: Part }).following
		return r
			.atom(Part, { pkg, path, start })
			.atom(Part, { pkg, path, start: later })
			.select(g.lt(start, later))
			.project({ pkg, path, start })
	})

	const endedFinal = g.query("endedFinal", CenvShared).rule((r) => {
		const { id, pkg, path } = r.vars({ sess: Session }).sess
		const { start } = r.vars({ part: Part }).part
		return r
			.atom(Session, { id, pkg, path })
			.atom(Part, { pkg, path, start })
			.atom(PartEnd, { id, part: start })
			.select(r.antijoin(laterPart.bind({}), { pkg, path, start }))
			.project({ id })
	})

	const stretched = g.query("stretched", CenvShared).rule((r) => {
		const { id, pkg, path } = r.vars({ sess: Session }).sess
		const { note } = r.vars({ st: Stretch }).st
		return r.atom(Session, { id, pkg, path }).atom(Stretch, { id, note }).project({ id })
	})

	const sessionSummary = g
		.query("sessionSummary", CenvShared)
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
						}),
				times: (c, sess) =>
					c
						.rule((r) => {
							const { start } = r.vars({ part: Part }).part
							const { cap } = r.vars({ band: maxCap.bind({}) }).band
							return r
								.atom(Part, { pkg: sess.pkg, path: sess.path, start })
								.atom(maxCap.bind({}), { pkg: sess.pkg, path: sess.path, cap })
								.select(g.ne(start, cap))
								.select(r.antijoin(stretched.bind({}), { id: sess.id }))
								.project({ start, cap })
						})
						.orderBy((h) => [g.asc(h.start), g.asc(h.cap)])
						.take(10),
				guarded: (c, sess) =>
					c
						.rule((r) => {
							const { start } = r.vars({ part: Part }).part
							return r
								.atom(Part, { pkg: sess.pkg, path: sess.path, start })
								.select(g.or(r.antijoin(stretched.bind({}), { id: sess.id }), g.eq(start, 0n)))
								.project({ start })
						})
						.orderBy((h) => [g.asc(h.start)])
						.take(10)
			},
			g.many
		)

	const seed = g.updateProgram(
		"seed",
		CenvShared,
		g.call,
		g
			.transition(CenvShared)
			.params({
				sessions: g.tuplesOf(Session),
				parts: g.tuplesOf(Part),
				ends: g.tuplesOf(PartEnd),
				notes: g.tuplesOf(PartNote),
				limits: g.tuplesOf(PartLimit),
				stretches: g.tuplesOf(Stretch)
			})
			.changes((u, p) => [
				u.insert(Session, p.sessions),
				u.insert(Part, p.parts),
				u.insert(PartEnd, p.ends),
				u.insert(PartNote, p.notes),
				u.insert(PartLimit, p.limits),
				u.insert(Stretch, p.stretches)
			]),
		[],
		[],
		() => []
	)

	const reader = g.principal(
		"reader",
		CenvShared,
		[],
		[sessionSummary],
		[seed],
		[],
		[],
		[
			g.policy(Session, g.allTuples),
			g.policy(Part, g.allTuples),
			g.policy(PartEnd, g.allTuples),
			g.policy(PartNote, g.allTuples),
			g.policy(PartLimit, g.allTuples),
			g.policy(Stretch, g.allTuples)
		],
		[],
		[]
	)
	const app = g.loginRole("app", CenvShared, [reader], 4, 1_000)

	const module = `${root}.schema.ts`
	const described = descOf(checkoutRoot, [
		{ module, export: root, value: CenvShared },
		{ module, export: "rawCaps", value: rawCaps },
		{ module, export: "maxCap", value: maxCap },
		{ module, export: "laterPart", value: laterPart },
		{ module, export: "endedFinal", value: endedFinal },
		{ module, export: "stretched", value: stretched },
		{ module, export: "sessionSummary", value: sessionSummary },
		{ module, export: "seed", value: seed },
		{ module, export: "reader", value: reader },
		{ module, export: "app", value: app }
	])
	assert.ok(
		described.kind === "described",
		`the cenv-shared schema is described: ${JSON.stringify(described)}`
	)
	const [input] = described.inputs
	const written = encodeInput(defined(input, "one installation"))
	return written.kind === "text" ? written.text : assert.fail(written.refusal.message)
}

interface AdvisedSpec {
	readonly label: string
	readonly text: string
	readonly advice: string
	readonly values: ReadonlyArray<string | ReadonlyArray<string>>
}

const findLineIndex = (
	lines: ReadonlyArray<string>,
	predicate: (line: string) => boolean
): number => {
	for (let i = 0; i < lines.length; i++) {
		if (predicate(defined(lines[i], `lines[${i}]`))) {
			return i
		}
	}
	return -1
}

/**
 * Verifies a prepared statement with both `EXPLAIN (COSTS OFF, GENERIC_PLAN, PLAN_ADVICE)` (100% matched advice items,
 * nothing PostgreSQL planned unadvised) and 7 executions under `pg_plan_advice.feedback_warnings = on` (custom plans
 * 1-5 and generic plans 6-7, zero feedback warnings).
 */
const verifyAdvisedStatement = (
	member: PgMember,
	database: string,
	role: string,
	spec: AdvisedSpec
) =>
	Effect.gen(function* () {
		assert.ok(Str.includes("INDEX")(spec.advice), `${spec.label} carries index-scan advice`)
		assert.ok(
			!Str.includes("SEQ_SCAN(")(spec.advice),
			`${spec.label} advises no SEQ_SCAN: ${spec.advice}`
		)
		const session = yield* client(member, database)
		const warnings: Array<string> = []
		session.on("notice", (n) => {
			warnings.push(`${n.message ?? ""}: ${n.detail ?? ""}`)
		})

		yield* begin(session, role)
		yield* query(session, "SET LOCAL pg_plan_advice.feedback_warnings = on")
		yield* Effect.promise(() =>
			session.query("SELECT pg_catalog.set_config('pg_plan_advice.advice', $1, true)", [
				spec.advice
			])
		)
		const explained = yield* Effect.promise(() =>
			session.query({
				text: `EXPLAIN (COSTS OFF, GENERIC_PLAN, PLAN_ADVICE) ${spec.text}`,
				rowMode: "array"
			})
		)
		yield* query(session, "COMMIT")

		const lines = Arr.map(explained.rows, (r: ReadonlyArray<unknown>) => String(r[0]))
		const supplied = Arr.filter(lines, Str.includes("/*"))
		assert.ok(
			supplied.length > 0,
			`${spec.label} is planned under its advice:\n${Arr.join(lines, "\n")}`
		)
		assert.ok(
			Arr.every(supplied, (l) => Str.includes("/* matched */")(l)),
			`${spec.label}: every advice item matched, none failed:\n${Arr.join(lines, "\n")}`
		)
		const generatedAt = findLineIndex(lines, Str.includes("Generated Plan Advice"))
		assert.ok(
			generatedAt >= 0,
			`${spec.label}: PostgreSQL states the plan's advice:\n${Arr.join(lines, "\n")}`
		)
		const generatedText = Arr.join(Arr.map(Arr.drop(lines, generatedAt + 1), Str.trim), " ")
		const planned = NO_GATHER.exec(generatedText)
		if (planned !== null) {
			const suppliedText = Arr.join(Arr.map(supplied, Str.trim), " ")
			assert.ok(
				Arr.every(
					Arr.filter(Str.split(" ")(planned[1]), (w) => w !== "" && w !== '"*RESULT*"'),
					(w) => Str.includes(`NO_GATHER(${w})`)(suppliedText)
				),
				`${spec.label}: nothing PostgreSQL planned is unadvised:\n${Arr.join(lines, "\n")}`
			)
		}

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
			`${spec.label}: zero pg_plan_advice feedback warnings across custom and generic plans.\nSQL: ${spec.text}\nADVICE: ${spec.advice}`
		)
	})

const clientProgram = Arr.join(
	[
		`import { Effect } from "effect"`,
		`import * as G from "@bjornpagen/grizzle/run"`,
		`import * as T from "./CenvShared.schema.g.js"`,
		`const call = (op) => Effect.runPromise(Effect.result(op).pipe(G.Deadline.within("20 seconds"), Effect.provide(G.NodeDb.layer({ login: T.app, deploymentId: "cenv-shared", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } }))))`,
		`const p = G.principal(T.app.roles.reader, {})`,
		`const w = await call(G.write(T.seed, {`,
		`  sessions: [{ id: 1n, pkg: "p1", path: "t1" }, { id: 2n, pkg: "p1", path: "t1" }, { id: 3n, pkg: "p2", path: "t2" }, { id: 4n, pkg: "p1", path: "t1" }],`,
		`  parts: [`,
		`    { pkg: "p1", path: "t1", start: 0n },`,
		`    { pkg: "p1", path: "t1", start: 10n },`,
		`    { pkg: "p1", path: "t1", start: 20n },`,
		`    { pkg: "p2", path: "t2", start: 5n }`,
		`  ],`,
		`  ends: [{ id: 1n, part: 20n }, { id: 2n, part: 10n }, { id: 4n, part: 20n }],`,
		`  notes: [{ pkg: "p1", path: "t1", start: 10n, label: "mid" }],`,
		`  limits: [{ pkg: "p1", path: "t1", cap: 20n }, { pkg: "p2", path: "t2", cap: 10n }],`,
		`  stretches: [{ id: 4n, note: "extended" }]`,
		`}, p))`,
		`const ok = (r) => r._tag === "Success" ? r.success : r._tag`,
		`const pack = (rows) => {`,
		`  const [row] = rows`,
		`  return {`,
		`    ordered: {`,
		`      id: row.id.toString(),`,
		`      pkg: row.pkg,`,
		`      path: row.path,`,
		`      times: row.times.map((x) => ({ start: x.start.toString(), cap: x.cap.toString() })),`,
		`      guarded: row.guarded.map((x) => ({ start: x.start.toString() }))`,
		`    },`,
		`    statusTags: row.status.map((x) => \`\${x.start.toString()}/\${x.label}/\${String(x.ended)}\`)`,
		`  }`,
		`}`,
		`const s1 = pack(ok(await call(G.read(T.sessionSummary, { id: 1n }, p))))`,
		`const s2 = pack(ok(await call(G.read(T.sessionSummary, { id: 2n }, p))))`,
		`const s3 = pack(ok(await call(G.read(T.sessionSummary, { id: 3n }, p))))`,
		`const s4 = pack(ok(await call(G.read(T.sessionSummary, { id: 4n }, p))))`,
		`console.log(JSON.stringify({ write: w._tag, ordered: { s1: s1.ordered, s2: s2.ordered, s3: s3.ordered, s4: s4.ordered }, statusTags: { s1: s1.statusTags, s2: s2.statusTags, s3: s3.statusTags, s4: s4.statusTags } }))`
	],
	"\n"
)

const run = (checkoutRoot: string, member: PgMember, database: string) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const { dir, descs } = yield* projectOf(checkoutRoot, [[root, cenvSharedInput(checkoutRoot)]])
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

		const readMap = yield* generatedReads(
			dir,
			`${root}.schema.g.js`,
			["sessionSummary"],
			member,
			database
		)
		const summaryRead = readMap("sessionSummary")
		assert.equal(summaryRead.children.length, 3, "sessionSummary exposes status, times, guarded")
		const statusChild = defined(summaryRead.children[0], "status child")
		const timesChild = defined(summaryRead.children[1], "times child")
		const guardedChild = defined(summaryRead.children[2], "guarded child")

		assert.ok(
			Str.includes("JOIN LATERAL (WITH ")(timesChild.statement.text),
			`times child keeps cenv-only shared CTE and MaterializedCte inside LATERAL WITH: ${timesChild.statement.text}`
		)
		assert.ok(
			!Str.includes("NESTED_LOOP_MATERIALIZE(")(timesChild.statement.advice),
			`times child must not advise NESTED_LOOP_MATERIALIZE over MaterializedCte: ${timesChild.statement.advice}`
		)

		const specs: ReadonlyArray<AdvisedSpec> = [
			{
				label: "sessionSummary_root",
				text: summaryRead.statement.text,
				advice: summaryRead.statement.advice,
				values: ["1"]
			},
			{
				label: "sessionSummary_status",
				text: statusChild.statement.text,
				advice: statusChild.statement.advice,
				values: [["1"], ["t1"], ["p1"]]
			},
			{
				label: "sessionSummary_times",
				text: timesChild.statement.text,
				advice: timesChild.statement.advice,
				values: [["1"], ["t1"], ["p1"]]
			},
			{
				label: "sessionSummary_guarded",
				text: guardedChild.statement.text,
				advice: guardedChild.statement.advice,
				values: [["1"], ["t1"], ["p1"]]
			}
		]
		for (const spec of specs) {
			yield* verifyAdvisedStatement(member, database, role, spec)
		}

		const answered = yield* node(dir, clientProgram, [], member, database, asSuperuser)
		assert.equal(answered.status, 0, `client failed: ${Arr.join(answered.lines, "\n")}`)
		const payload = printedJson(answered)
		assert.ok(isObject(payload), "client printed a JSON object")
		assert.equal(payload.members.get("write"), "Success", "seed write succeeds")

		const o1 = oracleSummary(seedData, 1n)
		const o2 = oracleSummary(seedData, 2n)
		const o3 = oracleSummary(seedData, 3n)
		const o4 = oracleSummary(seedData, 4n)
		assert.deepEqual(
			defined(payload.members.get("ordered"), "ordered member"),
			jsonOf({ s1: o1.ordered, s2: o2.ordered, s3: o3.ordered, s4: o4.ordered }),
			"ordered times and guarded nested children match the JS oracle"
		)

		const tagsObj = defined(payload.members.get("statusTags"), "statusTags member")
		assert.ok(isObject(tagsObj), "statusTags is a JSON object")
		const readTags = (key: string): ReadonlyArray<string> => {
			const arr = defined(tagsObj.members.get(key), `statusTags.${key}`)
			assert.ok(isArray(arr), `statusTags.${key} is an array`)
			return Arr.map(arr.items, (item) => {
				assert.ok(typeof item === "string", `statusTags.${key} item is string`)
				return item
			})
		}
		assertThat(readTags("s1"), multisetOf(o1.statusTags))
		assertThat(readTags("s2"), multisetOf(o2.statusTags))
		assertThat(readTags("s3"), multisetOf(o3.statusTags))
		assertThat(readTags("s4"), multisetOf(o4.statusTags))
	})

/** Locally-closed `cenv` shared tests and `cenv`-only `DJoin DInner` CTEs match oracle and PG 19 plan advice. */
export const cenvSharedExistenceAndMaterializedCteMatchOracleAndAdvice = property.exhaust(
	finite(() => "cenv-shared-existence"),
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
			kind: "second-implementation",
			name: "JavaScript relational algebra oracle and PostgreSQL 19 EXPLAIN (COSTS OFF, GENERIC_PLAN, PLAN_ADVICE) + feedback_warnings"
		},
		box: "nested cenv-only shared existence tests (sideUnder, FacetUnion dedup, closedBelow) and cenv-only DJoin DInner MaterializedCte joins on PostgreSQL 19",
		kept: [],
		kills: []
	}
)
