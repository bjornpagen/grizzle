/**
 * Fenced existence tests over 0-column truth-heading inner sides on stock PostgreSQL 19 under
 * `EXPLAIN (COSTS OFF, GENERIC_PLAN, PLAN_ADVICE)` and `pg_plan_advice.feedback_warnings = on`:
 *
 * - `finalPartDirect` / `hasPriorDirect`: direct antijoin and semijoin over an aggregating query (`priorParts`,
 *   matching `finalParts -> antijoin(priorParts)` -> `truthHeading` `fencedStatement` projecting `1 AS c__0`);
 * - `finalOrZeroDirect`: disjunction combining an empty-heading fenced antijoin with a scalar predicate (`armBelow` at
 *   depth 1 and `FencedTest.planAt` replanning across split arms);
 * - `notLatestPart`: antijoin over an ordered `take(1)` set-bound query (`latestPart` -> `truthHeading`
 *   `fencedStatement`);
 * - `nonNearestScope`: antijoin over a `GroupBy` aggregating a 2-arm union (`nearestScope` over `refScopes` =
 *   `Member ∪ Section`, matching `attemptsInForce -> antijoin(nearestAttempts)` and
 *   `inForceOr -> antijoin(nearestSettings)`).
 *
 * Oracle: second implementation in JavaScript evaluating the relational algebra directly over the seeded tuples, plus
 * PostgreSQL 19 `EXPLAIN (COSTS OFF, GENERIC_PLAN, PLAN_ADVICE)` and `pg_plan_advice` feedback warnings (100% matched
 * supplied items, zero unadvised planned relations, zero feedback warnings across custom and generic plans).
 */

import * as g from "@bjornpagen/grizzle-schema"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { encodeInput } from "@bjornpagen/grizzle-schema/wire"
import { isArray, isObject, type Json, readJson } from "@bjornpagen/grizzle-text/json"
import { assert, defined } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { regex } from "arkregex"
import { Array as Arr, Effect, FileSystem, String as Str } from "effect"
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
	name: "fenced-empty-existence",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "FencedEmpty"

const shortText = g.str.bytes(64)

const NO_GATHER = regex("NO_GATHER\\(([^)]+)\\)")

interface SessionTuple {
	readonly id: bigint
	readonly pkg: string
	readonly path: string
}

interface PartTuple {
	readonly pkg: string
	readonly path: string
	readonly start: bigint
}

interface ScopedTuple {
	readonly pkg: string
	readonly path: string
	readonly start: bigint
	readonly scope: bigint
}

const seedSessions: ReadonlyArray<SessionTuple> = [
	{ id: 1n, pkg: "p1", path: "t1" },
	{ id: 2n, pkg: "p2", path: "t2" },
	{ id: 3n, pkg: "p3", path: "t3" }
]

const seedParts: ReadonlyArray<PartTuple> = [
	{ pkg: "p1", path: "t1", start: 0n },
	{ pkg: "p1", path: "t1", start: 10n },
	{ pkg: "p1", path: "t1", start: 20n },
	{ pkg: "p2", path: "t2", start: 5n }
]

const seedMembers: ReadonlyArray<ScopedTuple> = [
	{ pkg: "p1", path: "t1", start: 0n, scope: 1n },
	{ pkg: "p1", path: "t1", start: 0n, scope: 3n },
	{ pkg: "p1", path: "t1", start: 10n, scope: 2n },
	{ pkg: "p2", path: "t2", start: 5n, scope: 4n }
]

const seedSections: ReadonlyArray<ScopedTuple> = [
	{ pkg: "p1", path: "t1", start: 10n, scope: 5n },
	{ pkg: "p2", path: "t2", start: 5n, scope: 1n }
]

/** JavaScript relational-algebra oracle for `priorParts`. */
const oraclePriorParts = (
	parts: ReadonlyArray<PartTuple>
): ReadonlyArray<{
	readonly pkg: string
	readonly path: string
	readonly part: bigint
	readonly prior: bigint
}> => {
	const groups = new Map<
		string,
		{ readonly pkg: string; readonly path: string; readonly part: bigint; prior: bigint }
	>()
	for (const later of parts) {
		for (const earlier of parts) {
			if (
				earlier.pkg !== later.pkg ||
				earlier.path !== later.path ||
				earlier.start >= later.start
			) {
				continue
			}
			const key = `${later.pkg}\0${later.path}\0${String(later.start)}`
			const cur = groups.get(key)
			if (cur === undefined) {
				groups.set(key, {
					pkg: later.pkg,
					path: later.path,
					part: later.start,
					prior: earlier.start
				})
			} else if (earlier.start > cur.prior) {
				cur.prior = earlier.start
			}
		}
	}
	return Arr.fromIterable(groups.values())
}

/** JavaScript relational-algebra oracle for `latestPart`. */
const oracleLatestPart = (
	parts: ReadonlyArray<PartTuple>,
	pkg: string,
	path: string
): ReadonlyArray<bigint> => {
	const matching = Arr.filter(parts, (p) => p.pkg === pkg && p.path === path)
	if (matching.length === 0) {
		return []
	}
	let best = defined(matching[0], "at least one part").start
	for (const p of matching) {
		if (p.start > best) {
			best = p.start
		}
	}
	return [best]
}

/** JavaScript relational-algebra oracle for `nearestScope` (`max(scope)` over `Member ∪ Section`). */
const oracleNearestScope = (
	members: ReadonlyArray<ScopedTuple>,
	sections: ReadonlyArray<ScopedTuple>
): ReadonlyArray<ScopedTuple> => {
	const groups = new Map<
		string,
		{ readonly pkg: string; readonly path: string; readonly start: bigint; scope: bigint }
	>()
	for (const row of [...members, ...sections]) {
		const key = `${row.pkg}\0${row.path}\0${String(row.start)}`
		const cur = groups.get(key)
		if (cur === undefined) {
			groups.set(key, { pkg: row.pkg, path: row.path, start: row.start, scope: row.scope })
		} else if (row.scope > cur.scope) {
			cur.scope = row.scope
		}
	}
	return Arr.fromIterable(groups.values())
}

const oracleFinalPartDirect = (id: bigint): ReadonlyArray<string> => {
	const priors = oraclePriorParts(seedParts)
	const out: Array<string> = []
	for (const s of seedSessions) {
		if (s.id !== id) {
			continue
		}
		for (const p of seedParts) {
			if (p.pkg !== s.pkg || p.path !== s.path) {
				continue
			}
			const hasNext = Arr.some(
				priors,
				(pr) => pr.pkg === p.pkg && pr.path === p.path && pr.prior === p.start
			)
			if (!hasNext) {
				out.push(String(p.start))
			}
		}
	}
	return out
}

const oracleHasPriorDirect = (id: bigint): ReadonlyArray<string> => {
	const priors = oraclePriorParts(seedParts)
	const out: Array<string> = []
	for (const s of seedSessions) {
		if (s.id !== id) {
			continue
		}
		for (const p of seedParts) {
			if (p.pkg !== s.pkg || p.path !== s.path) {
				continue
			}
			const hasNext = Arr.some(
				priors,
				(pr) => pr.pkg === p.pkg && pr.path === p.path && pr.prior === p.start
			)
			if (hasNext) {
				out.push(String(p.start))
			}
		}
	}
	return out
}

const oracleFinalOrZeroDirect = (id: bigint): ReadonlyArray<string> => {
	const priors = oraclePriorParts(seedParts)
	const out: Array<string> = []
	for (const s of seedSessions) {
		if (s.id !== id) {
			continue
		}
		for (const p of seedParts) {
			if (p.pkg !== s.pkg || p.path !== s.path) {
				continue
			}
			const hasNext = Arr.some(
				priors,
				(pr) => pr.pkg === p.pkg && pr.path === p.path && pr.prior === p.start
			)
			if (!hasNext || p.start === 0n) {
				out.push(String(p.start))
			}
		}
	}
	return out
}

const oracleNotLatestPart = (pkg: string, path: string): ReadonlyArray<string> => {
	const latest = oracleLatestPart(seedParts, pkg, path)
	const out: Array<string> = []
	for (const p of seedParts) {
		if (p.pkg !== pkg || p.path !== path) {
			continue
		}
		if (!Arr.some(latest, (s) => s === p.start)) {
			out.push(String(p.start))
		}
	}
	return out
}

const oracleNonNearestScope = (id: bigint): ReadonlyArray<string> => {
	const nearest = oracleNearestScope(seedMembers, seedSections)
	const out: Array<string> = []
	for (const s of seedSessions) {
		if (s.id !== id) {
			continue
		}
		for (const m of seedMembers) {
			if (m.pkg !== s.pkg || m.path !== s.path) {
				continue
			}
			const isNearest = Arr.some(
				nearest,
				(n) => n.pkg === m.pkg && n.path === m.path && n.start === m.start && n.scope === m.scope
			)
			if (!isNearest) {
				out.push(`${String(m.start)}:${String(m.scope)}`)
			}
		}
	}
	return out
}

/** Builds the canonical compile input exercising 0-column truth-heading fenced existence tests. */
const fencedEmptyInput = (checkoutRoot: string): string => {
	const Session = g.relation("Session", { id: g.int8, pkg: shortText, path: shortText }, (r) => [
		r.id
	])
	const Part = g.relation("Part", { pkg: shortText, path: shortText, start: g.int8 }, (r) => [
		r.pkg,
		r.path,
		r.start
	])
	const Member = g.relation(
		"Member",
		{ pkg: shortText, path: shortText, start: g.int8, scope: g.int8 },
		(r) => [r.pkg, r.path, r.start, r.scope]
	)
	const Section = g.relation(
		"Section",
		{ pkg: shortText, path: shortText, start: g.int8, scope: g.int8 },
		(r) => [r.pkg, r.path, r.start, r.scope]
	)

	const FencedEmpty = g.schema(root, [Session, Part, Member, Section], [])

	const partPlaces = g.query("partPlaces", FencedEmpty).rule((r) => {
		const { pkg, path, start } = r.vars({ part: Part }).part
		return r.atom(Part, { pkg, path, start }).project({ pkg, path, start })
	})

	const priorParts = g.query("priorParts", FencedEmpty).rule((r) => {
		const { pkg, path, start: part } = r.vars({ later: partPlaces.bind({}) }).later
		const { start: before } = r.vars({ earlier: partPlaces.bind({}) }).earlier
		return r
			.atom(partPlaces.bind({}), { pkg, path, start: part })
			.atom(partPlaces.bind({}), { pkg, path, start: before })
			.select(g.lt(before, part))
			.project({ pkg, path, part, prior: r.max(before) })
	})

	const latestPart = g
		.query("latestPart", FencedEmpty)
		.params({ pPkg: shortText, pPath: shortText })
		.rule((r, p) => {
			const { start } = r.vars({ part: Part }).part
			return r.atom(Part, { pkg: p.pPkg, path: p.pPath, start }).project({ start })
		})
		.orderBy((h) => [g.desc(h.start)])
		.take(1)

	const refScopes = g
		.query("refScopes", FencedEmpty)
		.rule((r) => {
			const { pkg, path, start, scope } = r.vars({ mem: Member }).mem
			return r.atom(Member, { pkg, path, start, scope }).project({ pkg, path, start, scope })
		})
		.rule((r) => {
			const { pkg, path, start, scope } = r.vars({ sec: Section }).sec
			return r.atom(Section, { pkg, path, start, scope }).project({ pkg, path, start, scope })
		})

	const nearestScope = g.query("nearestScope", FencedEmpty).rule((r) => {
		const { pkg, path, start, scope } = r.vars({ ref: refScopes.bind({}) }).ref
		return r
			.atom(refScopes.bind({}), { pkg, path, start, scope })
			.project({ pkg, path, start, scope: r.max(scope) })
	})

	const finalPartDirect = g
		.query("finalPartDirect", FencedEmpty)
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
		.query("hasPriorDirect", FencedEmpty)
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
		.query("finalOrZeroDirect", FencedEmpty)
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
		.query("notLatestPart", FencedEmpty)
		.params({ pkg: shortText, path: shortText })
		.rule((r, p) => {
			const { start } = r.vars({ part: Part }).part
			return r
				.atom(Part, { pkg: p.pkg, path: p.path, start })
				.select(r.antijoin(latestPart.bind({ pPkg: p.pkg, pPath: p.path }), { start }))
				.project({ part: start })
		})

	const nonNearestScope = g
		.query("nonNearestScope", FencedEmpty)
		.params({ id: g.int8 })
		.rule((r, p) => {
			const { pkg, path } = r.vars({ sess: Session }).sess
			const { start, scope } = r.vars({ mem: Member }).mem
			return r
				.atom(Session, { id: p.id, pkg, path })
				.atom(Member, { pkg, path, start, scope })
				.select(r.antijoin(nearestScope.bind({}), { pkg, path, start, scope }))
				.project({ start, scope })
		})

	const seed = g.updateProgram(
		"seed",
		FencedEmpty,
		g.call,
		g
			.transition(FencedEmpty)
			.params({
				sessions: g.tuplesOf(Session),
				parts: g.tuplesOf(Part),
				members: g.tuplesOf(Member),
				sections: g.tuplesOf(Section)
			})
			.changes((u, p) => [
				u.insert(Session, p.sessions),
				u.insert(Part, p.parts),
				u.insert(Member, p.members),
				u.insert(Section, p.sections)
			]),
		[],
		[],
		() => []
	)

	const reader = g.principal(
		"reader",
		FencedEmpty,
		[],
		[finalPartDirect, hasPriorDirect, finalOrZeroDirect, notLatestPart, nonNearestScope],
		[seed],
		[],
		[],
		[
			g.policy(Session, g.allTuples),
			g.policy(Part, g.allTuples),
			g.policy(Member, g.allTuples),
			g.policy(Section, g.allTuples)
		],
		[],
		[]
	)
	const app = g.loginRole("app", FencedEmpty, [reader], 4, 1_000)

	const module = `${root}.schema.ts`
	const described = descOf(checkoutRoot, [
		{ module, export: root, value: FencedEmpty },
		{ module, export: "partPlaces", value: partPlaces },
		{ module, export: "priorParts", value: priorParts },
		{ module, export: "latestPart", value: latestPart },
		{ module, export: "refScopes", value: refScopes },
		{ module, export: "nearestScope", value: nearestScope },
		{ module, export: "finalPartDirect", value: finalPartDirect },
		{ module, export: "hasPriorDirect", value: hasPriorDirect },
		{ module, export: "finalOrZeroDirect", value: finalOrZeroDirect },
		{ module, export: "notLatestPart", value: notLatestPart },
		{ module, export: "nonNearestScope", value: nonNearestScope },
		{ module, export: "seed", value: seed },
		{ module, export: "reader", value: reader },
		{ module, export: "app", value: app }
	])
	assert.ok(
		described.kind === "described",
		`the fenced-empty-existence schema is described: ${JSON.stringify(described)}`
	)
	const [input] = described.inputs
	const written = encodeInput(defined(input, "one installation"))
	return written.kind === "text" ? written.text : assert.fail(written.refusal.message)
}

interface PreparedSpec {
	readonly label: string
	readonly text: string
	readonly advice: string
	readonly values: ReadonlyArray<string>
}

const memberOf = (value: Json, key: string): Json => {
	assert.ok(isObject(value), `expected JSON object for member ${key}`)
	return defined(value.members.get(key), `member ${key}`)
}

const textMember = (value: Json, key: string): string => {
	const found = memberOf(value, key)
	assert.ok(typeof found === "string", `expected string member ${key}`)
	return found
}

const arrayMember = (value: Json, key: string): ReadonlyArray<Json> => {
	const found = memberOf(value, key)
	assert.ok(isArray(found), `expected array member ${key}`)
	return found.items
}

const partRows = (rootJson: Json, key: string): ReadonlyArray<string> =>
	Arr.map(arrayMember(rootJson, key), (row) => textMember(row, "part"))

const scopeRows = (rootJson: Json, key: string): ReadonlyArray<string> =>
	Arr.map(
		arrayMember(rootJson, key),
		(row) => `${textMember(row, "start")}:${textMember(row, "scope")}`
	)

const preparedSpecs = (rootJson: Json): ReadonlyArray<PreparedSpec> =>
	Arr.map(arrayMember(rootJson, "specs"), (item) => ({
		label: textMember(item, "label"),
		text: textMember(item, "text"),
		advice: textMember(item, "advice"),
		values: Arr.map(arrayMember(item, "values"), (v) => {
			assert.ok(typeof v === "string", "expected string parameter value")
			return v
		})
	}))

/**
 * Verifies BOTH `EXPLAIN (COSTS OFF, GENERIC_PLAN, PLAN_ADVICE)` (100% matched supplied advice items and zero
 * unadvised planned relations) AND 7 prepared executions (custom plans 1-5 plus generic plans 6-7) under
 * `pg_plan_advice.feedback_warnings = on` (zero feedback warnings).
 */
const verifyAdvisedSql = (member: PgMember, database: string, role: string, spec: PreparedSpec) =>
	Effect.gen(function* () {
		assert.ok(Str.includes("INDEX")(spec.advice), `${spec.label} carries index-scan advice`)
		assert.ok(
			!Str.includes("SEQ_SCAN(")(spec.advice),
			`${spec.label} carries no SEQ_SCAN advice: ${spec.advice}`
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
		let generatedAt = -1
		for (let i = 0; i < lines.length; i += 1) {
			const line = lines[i]
			if (line !== undefined && Str.includes("Generated Plan Advice")(line)) {
				generatedAt = i
				break
			}
		}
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
		for (let i = 0; i < 7; i += 1) {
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
			`${spec.label}: zero pg_plan_advice feedback warnings across EXPLAIN, custom, and generic plans.\nSQL: ${spec.text}\nADVICE: ${spec.advice}`
		)
	})

const clientProgram = Arr.join(
	[
		`import { Effect } from "effect"`,
		`import * as G from "@bjornpagen/grizzle/run"`,
		`import * as T from "./FencedEmpty.schema.g.js"`,
		`const call = (op) => Effect.runPromise(Effect.result(op).pipe(G.Deadline.within("20 seconds"), Effect.provide(G.NodeDb.layer({ login: T.app, deploymentId: "fenced-empty", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } }))))`,
		`const p = G.principal(T.app.roles.reader, {})`,
		`const w = await call(G.write(T.seed, {`,
		`  sessions: [{ id: 1n, pkg: "p1", path: "t1" }, { id: 2n, pkg: "p2", path: "t2" }, { id: 3n, pkg: "p3", path: "t3" }],`,
		`  parts: [`,
		`    { pkg: "p1", path: "t1", start: 0n },`,
		`    { pkg: "p1", path: "t1", start: 10n },`,
		`    { pkg: "p1", path: "t1", start: 20n },`,
		`    { pkg: "p2", path: "t2", start: 5n }`,
		`  ],`,
		`  members: [`,
		`    { pkg: "p1", path: "t1", start: 0n, scope: 1n },`,
		`    { pkg: "p1", path: "t1", start: 0n, scope: 3n },`,
		`    { pkg: "p1", path: "t1", start: 10n, scope: 2n },`,
		`    { pkg: "p2", path: "t2", start: 5n, scope: 4n }`,
		`  ],`,
		`  sections: [`,
		`    { pkg: "p1", path: "t1", start: 10n, scope: 5n },`,
		`    { pkg: "p2", path: "t2", start: 5n, scope: 1n }`,
		`  ]`,
		`}, p))`,
		`const ok = (r) => r._tag === "Success" ? r.success : r._tag`,
		`const fp1 = ok(await call(G.read(T.finalPartDirect, { id: 1n }, p)))`,
		`const fp2 = ok(await call(G.read(T.finalPartDirect, { id: 2n }, p)))`,
		`const fp3 = ok(await call(G.read(T.finalPartDirect, { id: 3n }, p)))`,
		`const hp1 = ok(await call(G.read(T.hasPriorDirect, { id: 1n }, p)))`,
		`const hp2 = ok(await call(G.read(T.hasPriorDirect, { id: 2n }, p)))`,
		`const hp3 = ok(await call(G.read(T.hasPriorDirect, { id: 3n }, p)))`,
		`const fz1 = ok(await call(G.read(T.finalOrZeroDirect, { id: 1n }, p)))`,
		`const fz2 = ok(await call(G.read(T.finalOrZeroDirect, { id: 2n }, p)))`,
		`const fz3 = ok(await call(G.read(T.finalOrZeroDirect, { id: 3n }, p)))`,
		`const nl1 = ok(await call(G.read(T.notLatestPart, { pkg: "p1", path: "t1" }, p)))`,
		`const nl2 = ok(await call(G.read(T.notLatestPart, { pkg: "p2", path: "t2" }, p)))`,
		`const nl3 = ok(await call(G.read(T.notLatestPart, { pkg: "p3", path: "t3" }, p)))`,
		`const ns1 = ok(await call(G.read(T.nonNearestScope, { id: 1n }, p)))`,
		`const ns2 = ok(await call(G.read(T.nonNearestScope, { id: 2n }, p)))`,
		`const ns3 = ok(await call(G.read(T.nonNearestScope, { id: 3n }, p)))`,
		`const specs = [`,
		`  { label: "finalPartDirect", text: T.finalPartDirect.prepared.statement.text, advice: T.finalPartDirect.prepared.statement.advice, values: ["1"] },`,
		`  { label: "hasPriorDirect", text: T.hasPriorDirect.prepared.statement.text, advice: T.hasPriorDirect.prepared.statement.advice, values: ["1"] },`,
		`  { label: "finalOrZeroDirect", text: T.finalOrZeroDirect.prepared.statement.text, advice: T.finalOrZeroDirect.prepared.statement.advice, values: ["1"] },`,
		`  { label: "notLatestPart", text: T.notLatestPart.prepared.statement.text, advice: T.notLatestPart.prepared.statement.advice, values: ["t1", "p1"] },`,
		`  { label: "nonNearestScope", text: T.nonNearestScope.prepared.statement.text, advice: T.nonNearestScope.prepared.statement.advice, values: ["1"] }`,
		`]`,
		`console.log(JSON.stringify({ write: w._tag, fp1, fp2, fp3, hp1, hp2, hp3, fz1, fz2, fz3, nl1, nl2, nl3, ns1, ns2, ns3, specs }, (_, v) => typeof v === "bigint" ? v.toString() : v))`
	],
	"\n"
)

const run = (checkoutRoot: string, member: PgMember, database: string) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const { dir, descs } = yield* projectOf(checkoutRoot, [[root, fencedEmptyInput(checkoutRoot)]])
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
		const payloadLine = defined(answered.lines[answered.lines.length - 1], "client JSON output")
		const decoded = readJson(payloadLine)
		assert.ok(decoded.tag === "Read", `valid JSON output: ${payloadLine}`)
		const parsed = decoded.value

		assert.equal(textMember(parsed, "write"), "Success", "seed write succeeds")
		assertThat(partRows(parsed, "fp1"), multisetOf(oracleFinalPartDirect(1n)))
		assertThat(partRows(parsed, "fp2"), multisetOf(oracleFinalPartDirect(2n)))
		assertThat(partRows(parsed, "fp3"), multisetOf(oracleFinalPartDirect(3n)))
		assertThat(partRows(parsed, "hp1"), multisetOf(oracleHasPriorDirect(1n)))
		assertThat(partRows(parsed, "hp2"), multisetOf(oracleHasPriorDirect(2n)))
		assertThat(partRows(parsed, "hp3"), multisetOf(oracleHasPriorDirect(3n)))
		assertThat(partRows(parsed, "fz1"), multisetOf(oracleFinalOrZeroDirect(1n)))
		assertThat(partRows(parsed, "fz2"), multisetOf(oracleFinalOrZeroDirect(2n)))
		assertThat(partRows(parsed, "fz3"), multisetOf(oracleFinalOrZeroDirect(3n)))
		assertThat(partRows(parsed, "nl1"), multisetOf(oracleNotLatestPart("p1", "t1")))
		assertThat(partRows(parsed, "nl2"), multisetOf(oracleNotLatestPart("p2", "t2")))
		assertThat(partRows(parsed, "nl3"), multisetOf(oracleNotLatestPart("p3", "t3")))
		assertThat(scopeRows(parsed, "ns1"), multisetOf(oracleNonNearestScope(1n)))
		assertThat(scopeRows(parsed, "ns2"), multisetOf(oracleNonNearestScope(2n)))
		assertThat(scopeRows(parsed, "ns3"), multisetOf(oracleNonNearestScope(3n)))

		for (const spec of preparedSpecs(parsed)) {
			yield* verifyAdvisedSql(member, database, role, spec)
		}
	})

/** Empty-heading fenced existence tests execute identically to the JS oracle and match pg_plan_advice on PG19. */
export const fencedEmptyHeadingExistenceMatchesOracleAndAdviceOnPostgres = property.exhaust(
	finite((source) => source.draw(element(["fenced-empty-existence"]))),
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
			name: "JavaScript relational-algebra evaluation and PostgreSQL 19 EXPLAIN (GENERIC_PLAN, PLAN_ADVICE) feedback"
		},
		box: "0-column truth-heading fenced existence tests (aggregating, ordered take(1), disjunction-split, and union-under-GroupBy) installed and executed under pg_plan_advice",
		kept: [],
		kills: []
	}
)
