/**
 * Unsatisfiable `FacetUnion` arms and inlined disjunctions over unions with dead arms on stock PostgreSQL 19:
 * - `unlimitedParts`: joins `Session` with 2-arm `attemptsInForce` (`Part.maxAttempts` vs `DefaultPart` literal `1n`)
 *   filtered by `maxAttempts = 0n`, dropping the dead arm (`1n = 0n`) and emitting a standalone `SELECT DISTINCT`
 *   statement preserving set deduplication across duplicate projected labels;
 * - `orderedUnlimitedParts`: ordered 2-arm union with one dead arm, emitting a standalone ordered statement (`ORDER BY`)
 *   with no `UNION` and no reference to `DefaultPart`;
 * - `sessionHasUnlimited`: inlined semijoin disjunction over `attemptsInForce(maxAttempts = 0n)`, eliminating the dead
 *   arm (`MustExist` over empty) and emitting one `EXISTS` without `UNION` or `DefaultPart`;
 * - `sessionNoUnlimited`: inlined antijoin over `attemptsInForce(maxAttempts = 0n)`, eliminating the tautological dead
 *   test (`MustNotExist` over empty) and emitting one `NOT EXISTS` without `DefaultPart`;
 * - `multiLiveWithDead`: 3-arm union with 2 live arms (`Part`, `ExtraPart`) and 1 dead arm (`DefaultPart`), emitting a
 *   2-arm ordered `UNION` omitting `DefaultPart`;
 * - `allDeadParts`: fail-closed negative control whose every arm is unsatisfiable (`1n = 0n`), refused `GZ0090`.
 *
 * Verifies generated SQL shape, exact result rows against a JavaScript oracle across populated and empty sessions, and
 * 100% matched `EXPLAIN (COSTS OFF, GENERIC_PLAN, PLAN_ADVICE)` with nothing unadvised on PostgreSQL 19.
 *
 * Oracle: a second implementation, each read's rows computed in JavaScript from the inserted fixture tuples, and
 * PostgreSQL 19's `EXPLAIN (COSTS OFF, GENERIC_PLAN, PLAN_ADVICE)` feedback.
 */

import * as g from "@bjornpagen/grizzle-schema"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { encodeInput } from "@bjornpagen/grizzle-schema/wire"
import { assert, defined } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { assertThat, isSortedBy, multisetOf } from "@bjornpagen/testing/matcher"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { regex } from "arkregex"
import { Array as Arr, Effect, FileSystem, String as Str } from "effect"
import type * as Pg from "pg"
import {
	client,
	dropRoles,
	generatedReads,
	grizzleDescribed,
	installed,
	projectOf,
	query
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
	name: "dead-union-arm",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "DeadArm"
const deadOnlyRoot = "AllDead"

const NO_GATHER = regex("NO_GATHER\\(([^)]+)\\)")

interface SessionTuple {
	readonly id: number
	readonly pkg: string
	readonly path: string
}

interface PartTuple {
	readonly pkg: string
	readonly path: string
	readonly start: number
	readonly label: string
	readonly maxAttempts: number
}

interface ExtraPartTuple {
	readonly pkg: string
	readonly path: string
	readonly start: number
	readonly label: string
}

interface DefaultPartTuple {
	readonly pkg: string
	readonly path: string
	readonly start: number
	readonly label: string
}

const sessions: ReadonlyArray<SessionTuple> = [
	{ id: 1, pkg: "math", path: "unit1" },
	{ id: 2, pkg: "math", path: "unit2" },
	{ id: 3, pkg: "sci", path: "unit1" },
	{ id: 4, pkg: "empty", path: "none" }
]

const parts: ReadonlyArray<PartTuple> = [
	{ pkg: "math", path: "unit1", start: 30, label: "zeta", maxAttempts: 0 },
	{ pkg: "math", path: "unit1", start: 10, label: "alpha", maxAttempts: 0 },
	{ pkg: "math", path: "unit1", start: 20, label: "alpha", maxAttempts: 0 },
	{ pkg: "math", path: "unit1", start: 40, label: "limited", maxAttempts: 2 },
	{ pkg: "math", path: "unit2", start: 5, label: "limited-only", maxAttempts: 3 },
	{ pkg: "sci", path: "unit1", start: 7, label: "beta", maxAttempts: 0 }
]

const extraParts: ReadonlyArray<ExtraPartTuple> = [
	{ pkg: "math", path: "unit1", start: 50, label: "alpha" },
	{ pkg: "math", path: "unit1", start: 60, label: "gamma" },
	{ pkg: "math", path: "unit2", start: 8, label: "delta" }
]

const defaultParts: ReadonlyArray<DefaultPartTuple> = [
	{ pkg: "math", path: "unit1", start: 99, label: "default-should-not-appear" },
	{ pkg: "math", path: "unit2", start: 99, label: "default-unit2" },
	{ pkg: "empty", path: "none", start: 1, label: "default-empty" }
]

/** Builds the canonical schema description for the positive dead-union-arm scenarios. */
const positiveInput = (checkoutRoot: string): string => {
	const Session = g.relation(
		"Session",
		{ id: g.int8, pkg: g.str.bytes(64), path: g.str.bytes(64) },
		(t) => [t.id]
	)
	const Part = g.relation(
		"Part",
		{
			pkg: g.str.bytes(64),
			path: g.str.bytes(64),
			start: g.int8,
			label: g.str.bytes(32),
			maxAttempts: g.int8
		},
		(t) => [t.pkg, t.path, t.start]
	)
	const ExtraPart = g.relation(
		"ExtraPart",
		{
			pkg: g.str.bytes(64),
			path: g.str.bytes(64),
			start: g.int8,
			label: g.str.bytes(32)
		},
		(t) => [t.pkg, t.path, t.start]
	)
	const DefaultPart = g.relation(
		"DefaultPart",
		{
			pkg: g.str.bytes(64),
			path: g.str.bytes(64),
			start: g.int8,
			label: g.str.bytes(32)
		},
		(t) => [t.pkg, t.path, t.start]
	)
	const DeadArm = g.schema(root, [Session, Part, ExtraPart, DefaultPart], [])

	const attemptsInForce = g
		.query("attemptsInForce", DeadArm)
		.rule((r) => {
			const { p } = r.vars({ p: Part })
			return r
				.atom(Part, {
					pkg: p.pkg,
					path: p.path,
					start: p.start,
					label: p.label,
					maxAttempts: p.maxAttempts
				})
				.project({
					pkg: p.pkg,
					path: p.path,
					start: p.start,
					label: p.label,
					maxAttempts: p.maxAttempts
				})
		})
		.rule((r) => {
			const { d } = r.vars({ d: DefaultPart })
			return r
				.atom(DefaultPart, { pkg: d.pkg, path: d.path, start: d.start, label: d.label })
				.project({
					pkg: d.pkg,
					path: d.path,
					start: d.start,
					label: d.label,
					maxAttempts: g.int8.of(1n)
				})
		})

	const unlimitedParts = g
		.query("unlimitedParts", DeadArm)
		.params({ id: g.int8 })
		.rule((r, pr) => {
			const { s } = r.vars({ s: Session })
			const aif = attemptsInForce.bind({})
			const { a } = r.vars({ a: aif })
			return r
				.atom(Session, { id: pr.id, pkg: s.pkg, path: s.path })
				.atom(aif, { pkg: s.pkg, path: s.path, label: a.label, maxAttempts: g.int8.of(0n) })
				.project({ label: a.label })
		})

	const orderedUnlimitedParts = g
		.query("orderedUnlimitedParts", DeadArm)
		.params({ id: g.int8 })
		.rule((r, pr) => {
			const { s, p } = r.vars({ s: Session, p: Part })
			return r
				.atom(Session, { id: pr.id, pkg: s.pkg, path: s.path })
				.atom(Part, {
					pkg: s.pkg,
					path: s.path,
					start: p.start,
					label: p.label,
					maxAttempts: 0n
				})
				.project({ start: p.start, label: p.label })
		})
		.rule((r, pr) => {
			const { s, d } = r.vars({ s: Session, d: DefaultPart })
			return r
				.atom(Session, { id: pr.id, pkg: s.pkg, path: s.path })
				.atom(DefaultPart, { pkg: s.pkg, path: s.path, start: d.start, label: d.label })
				.select(g.eq(g.int8.of(1n), 0n))
				.project({ start: d.start, label: d.label })
		})
		.orderBy((h) => [g.asc(h.start)])

	const sessionHasUnlimited = g
		.query("sessionHasUnlimited", DeadArm)
		.params({ id: g.int8 })
		.rule((r, pr) => {
			const { s } = r.vars({ s: Session })
			const aif = attemptsInForce.bind({})
			return r
				.atom(Session, { id: pr.id, pkg: s.pkg, path: s.path })
				.select(r.semijoin(aif, { pkg: s.pkg, path: s.path, maxAttempts: g.int8.of(0n) }))
				.project({ id: pr.id })
		})

	const sessionNoUnlimited = g
		.query("sessionNoUnlimited", DeadArm)
		.params({ id: g.int8 })
		.rule((r, pr) => {
			const { s } = r.vars({ s: Session })
			const aif = attemptsInForce.bind({})
			return r
				.atom(Session, { id: pr.id, pkg: s.pkg, path: s.path })
				.select(r.antijoin(aif, { pkg: s.pkg, path: s.path, maxAttempts: g.int8.of(0n) }))
				.project({ id: pr.id })
		})

	const multiLiveWithDead = g
		.query("multiLiveWithDead", DeadArm)
		.params({ id: g.int8 })
		.rule((r, pr) => {
			const { s, p } = r.vars({ s: Session, p: Part })
			return r
				.atom(Session, { id: pr.id, pkg: s.pkg, path: s.path })
				.atom(Part, { pkg: s.pkg, path: s.path, label: p.label, maxAttempts: 0n })
				.project({ label: p.label })
		})
		.rule((r, pr) => {
			const { s, d } = r.vars({ s: Session, d: DefaultPart })
			return r
				.atom(Session, { id: pr.id, pkg: s.pkg, path: s.path })
				.atom(DefaultPart, { pkg: s.pkg, path: s.path, label: d.label })
				.select(g.eq(g.int8.of(1n), 0n))
				.project({ label: d.label })
		})
		.rule((r, pr) => {
			const { s, e } = r.vars({ s: Session, e: ExtraPart })
			return r
				.atom(Session, { id: pr.id, pkg: s.pkg, path: s.path })
				.atom(ExtraPart, { pkg: s.pkg, path: s.path, label: e.label })
				.project({ label: e.label })
		})
		.orderBy((h) => [g.asc(h.label)])

	const reader = g.principal(
		"reader",
		DeadArm,
		[],
		[
			unlimitedParts,
			orderedUnlimitedParts,
			sessionHasUnlimited,
			sessionNoUnlimited,
			multiLiveWithDead
		],
		[],
		[],
		[],
		[
			g.policy(Session, g.allTuples),
			g.policy(Part, g.allTuples),
			g.policy(ExtraPart, g.allTuples),
			g.policy(DefaultPart, g.allTuples)
		],
		[],
		[]
	)
	const app = g.loginRole("app", DeadArm, [reader], 4, 1_000)
	const module = `${root}.schema.ts`
	const described = descOf(checkoutRoot, [
		{ module, export: root, value: DeadArm },
		{ module, export: "attemptsInForce", value: attemptsInForce },
		{ module, export: "unlimitedParts", value: unlimitedParts },
		{ module, export: "orderedUnlimitedParts", value: orderedUnlimitedParts },
		{ module, export: "sessionHasUnlimited", value: sessionHasUnlimited },
		{ module, export: "sessionNoUnlimited", value: sessionNoUnlimited },
		{ module, export: "multiLiveWithDead", value: multiLiveWithDead },
		{ module, export: "reader", value: reader },
		{ module, export: "app", value: app }
	])
	assert.ok(described.kind === "described", "the positive dead-arm schema is described")
	const [input] = described.inputs
	const written = encodeInput(defined(input, "one installation"))
	return written.kind === "text" ? written.text : assert.fail(written.refusal.message)
}

/** Builds the canonical schema description for the fail-closed all-dead negative control. */
const allDeadInput = (checkoutRoot: string): string => {
	const Session = g.relation(
		"Session",
		{ id: g.int8, pkg: g.str.bytes(64), path: g.str.bytes(64) },
		(t) => [t.id]
	)
	const Part = g.relation(
		"Part",
		{ pkg: g.str.bytes(64), path: g.str.bytes(64), start: g.int8 },
		(t) => [t.pkg, t.path, t.start]
	)
	const DefaultPart = g.relation(
		"DefaultPart",
		{ pkg: g.str.bytes(64), path: g.str.bytes(64), start: g.int8 },
		(t) => [t.pkg, t.path, t.start]
	)
	const AllDead = g.schema(deadOnlyRoot, [Session, Part, DefaultPart], [])
	const allDeadParts = g
		.query("allDeadParts", AllDead)
		.params({ id: g.int8 })
		.rule((r, pr) => {
			const { s, p } = r.vars({ s: Session, p: Part })
			return r
				.atom(Session, { id: pr.id, pkg: s.pkg, path: s.path })
				.atom(Part, { pkg: s.pkg, path: s.path, start: p.start })
				.select(g.eq(g.int8.of(1n), 0n))
				.project({ start: p.start })
		})
		.rule((r, pr) => {
			const { s, d } = r.vars({ s: Session, d: DefaultPart })
			return r
				.atom(Session, { id: pr.id, pkg: s.pkg, path: s.path })
				.atom(DefaultPart, { pkg: s.pkg, path: s.path, start: d.start })
				.select(g.eq(g.int8.of(1n), 0n))
				.project({ start: d.start })
		})
	const reader = g.principal(
		"reader",
		AllDead,
		[],
		[allDeadParts],
		[],
		[],
		[],
		[
			g.policy(Session, g.allTuples),
			g.policy(Part, g.allTuples),
			g.policy(DefaultPart, g.allTuples)
		],
		[],
		[]
	)
	const app = g.loginRole("app", AllDead, [reader], 4, 1_000)
	const module = `${deadOnlyRoot}.schema.ts`
	const described = descOf(checkoutRoot, [
		{ module, export: deadOnlyRoot, value: AllDead },
		{ module, export: "allDeadParts", value: allDeadParts },
		{ module, export: "reader", value: reader },
		{ module, export: "app", value: app }
	])
	assert.ok(described.kind === "described", "the all-dead schema is described")
	const [input] = described.inputs
	const written = encodeInput(defined(input, "one installation"))
	return written.kind === "text" ? written.text : assert.fail(written.refusal.message)
}

/** First line index matching `predicate`, or `-1` when absent. */
const indexOfLine = (
	lines: ReadonlyArray<string>,
	predicate: (line: string) => boolean
): number => {
	for (let i = 0; i < lines.length; i += 1) {
		const line = lines[i]
		if (typeof line === "string" && predicate(line)) {
			return i
		}
	}
	return -1
}

/** Verifies every generated plan advice item matches and nothing PostgreSQL planned is unadvised. */
const verifyAdvised = (c: Pg.Client, label: string, text: string, advice: string) =>
	Effect.gen(function* () {
		yield* Effect.promise(() =>
			c.query({
				text: "SELECT pg_catalog.set_config('pg_plan_advice.advice', $1, false)",
				values: [advice]
			})
		)
		const explained = yield* Effect.promise(() =>
			c.query({
				text: `EXPLAIN (COSTS OFF, GENERIC_PLAN, PLAN_ADVICE) ${text}`,
				rowMode: "array"
			})
		)
		const lines = Arr.map(explained.rows, (r: ReadonlyArray<unknown>) => String(r[0]))
		const supplied = Arr.filter(lines, Str.includes("/*"))
		assert.ok(
			supplied.length > 0 || advice === "",
			`${label} is planned under its advice:\n${Arr.join(lines, "\n")}`
		)
		assert.ok(
			Arr.every(supplied, Str.includes("/* matched */")),
			`${label}: every advice item matched, none failed:\n${Arr.join(lines, "\n")}`
		)
		const generatedIdx = indexOfLine(lines, Str.includes("Generated Plan Advice"))
		assert.ok(generatedIdx >= 0, `${label}: PostgreSQL states the plan's advice`)
		const generatedText = Arr.join(Arr.map(Arr.drop(lines, generatedIdx + 1), Str.trim), " ")
		const planned = NO_GATHER.exec(generatedText)
		if (planned === null || advice === "") {
			return
		}
		const suppliedText = Arr.join(Arr.map(supplied, Str.trim), " ")
		const targets = Arr.filter(
			Str.split(" ")(defined(planned[1], "NO_GATHER targets")),
			(w) => w !== "" && w !== '"*RESULT*"'
		)
		assert.ok(
			Arr.every(targets, (w) => Str.includes(`NO_GATHER(${w})`)(suppliedText)),
			`${label}: nothing PostgreSQL planned is unadvised:\n${Arr.join(lines, "\n")}`
		)
	})

/** Executes a parameterized statement, returning each row's cells joined by `|`. */
const queryParams = (
	c: Pg.Client,
	sql: string,
	values: ReadonlyArray<string>
): Effect.Effect<ReadonlyArray<string>> =>
	Effect.map(
		Effect.promise(() => c.query({ text: sql, values: [...values], rowMode: "array" })),
		(r) => Arr.map(r.rows, (row: ReadonlyArray<unknown>) => Arr.join(Arr.map(row, String), "|"))
	)

/** JavaScript oracle for `unlimitedParts(id)`: distinct labels of `Part` rows with `maxAttempts = 0`. */
const oracleUnlimitedParts = (id: number): ReadonlyArray<string> => {
	const matching = Arr.filter(sessions, (s) => s.id === id)
	const labels = Arr.flatMap(matching, (s) =>
		Arr.map(
			Arr.filter(parts, (p) => p.pkg === s.pkg && p.path === s.path && p.maxAttempts === 0),
			(p) => p.label
		)
	)
	return Arr.dedupe(labels)
}

/** JavaScript oracle for `orderedUnlimitedParts(id)`: `(label|start)` in canonical heading order, sorted ascending by `start`. */
const oracleOrderedUnlimitedParts = (id: number): ReadonlyArray<string> => {
	const matching = Arr.filter(sessions, (s) => s.id === id)
	const rows = Arr.flatMap(matching, (s) =>
		Arr.filter(parts, (p) => p.pkg === s.pkg && p.path === s.path && p.maxAttempts === 0)
	)
	const sorted = [...rows].sort((a, b) => a.start - b.start)
	return Arr.map(sorted, (p) => `${p.label}|${p.start}`)
}

/** JavaScript oracle for `sessionHasUnlimited(id)`: `[String(id)]` iff any unlimited `Part` exists for the session. */
const oracleSessionHasUnlimited = (id: number): ReadonlyArray<string> =>
	oracleUnlimitedParts(id).length > 0 ? [String(id)] : []

/** JavaScript oracle for `sessionNoUnlimited(id)`: `[String(id)]` iff the session exists and has no unlimited `Part`. */
const oracleSessionNoUnlimited = (id: number): ReadonlyArray<string> => {
	const hasSession = Arr.some(sessions, (s) => s.id === id)
	return hasSession && oracleUnlimitedParts(id).length === 0 ? [String(id)] : []
}

/** JavaScript oracle for `multiLiveWithDead(id)`: deduplicated union of unlimited `Part` and `ExtraPart` labels. */
const oracleMultiLiveWithDead = (id: number): ReadonlyArray<string> => {
	const matching = Arr.filter(sessions, (s) => s.id === id)
	const fromParts = Arr.flatMap(matching, (s) =>
		Arr.map(
			Arr.filter(parts, (p) => p.pkg === s.pkg && p.path === s.path && p.maxAttempts === 0),
			(p) => p.label
		)
	)
	const fromExtra = Arr.flatMap(matching, (s) =>
		Arr.map(
			Arr.filter(extraParts, (e) => e.pkg === s.pkg && e.path === s.path),
			(e) => e.label
		)
	)
	return Arr.dedupe([...fromParts, ...fromExtra])
}

const run = (checkoutRoot: string, member: PgMember, database: string) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const { dir, descs } = yield* projectOf(checkoutRoot, [[root, positiveInput(checkoutRoot)]])
		const config = `${dir}/grizzle.config.ts`
		const text = yield* fs.readFileString(config)
		yield* fs.writeFileString(config, Str.replace('planAdvice: "off"', 'planAdvice: "on"')(text))
		yield* installed(checkoutRoot, dir, descs, member, database)

		const admin = yield* client(member, database)
		yield* query(admin, "LOAD 'pg_plan_advice'")
		yield* query(
			admin,
			`INSERT INTO "${root}"."Session" (id, pkg, path) VALUES ${Arr.join(
				Arr.map(sessions, (s) => `(${s.id}, '${s.pkg}', '${s.path}')`),
				", "
			)}`
		)
		yield* query(
			admin,
			`INSERT INTO "${root}"."Part" (pkg, path, start, label, "maxAttempts") VALUES ${Arr.join(
				Arr.map(
					parts,
					(p) => `('${p.pkg}', '${p.path}', ${p.start}, '${p.label}', ${p.maxAttempts})`
				),
				", "
			)}`
		)
		yield* query(
			admin,
			`INSERT INTO "${root}"."ExtraPart" (pkg, path, start, label) VALUES ${Arr.join(
				Arr.map(extraParts, (e) => `('${e.pkg}', '${e.path}', ${e.start}, '${e.label}')`),
				", "
			)}`
		)
		yield* query(
			admin,
			`INSERT INTO "${root}"."DefaultPart" (pkg, path, start, label) VALUES ${Arr.join(
				Arr.map(defaultParts, (d) => `('${d.pkg}', '${d.path}', ${d.start}, '${d.label}')`),
				", "
			)}`
		)

		const readNames: ReadonlyArray<string> = [
			"unlimitedParts",
			"orderedUnlimitedParts",
			"sessionHasUnlimited",
			"sessionNoUnlimited",
			"multiLiveWithDead"
		]
		const read = yield* generatedReads(dir, `${root}.schema.g.js`, readNames, member, database)

		const unlimitedStmt = read("unlimitedParts").statement
		assert.ok(
			Str.includes("SELECT DISTINCT")(unlimitedStmt.text) &&
				!Str.includes("DefaultPart")(unlimitedStmt.text) &&
				!Str.includes("UNION")(unlimitedStmt.text),
			`unlimitedParts emits standalone SELECT DISTINCT without UNION or DefaultPart: ${unlimitedStmt.text}`
		)

		const orderedStmt = read("orderedUnlimitedParts").statement
		assert.ok(
			Str.includes("ORDER BY")(orderedStmt.text) &&
				!Str.includes("UNION")(orderedStmt.text) &&
				!Str.includes("DefaultPart")(orderedStmt.text),
			`orderedUnlimitedParts emits standalone ORDER BY without UNION or DefaultPart: ${orderedStmt.text}`
		)

		const hasStmt = read("sessionHasUnlimited").statement
		assert.ok(
			Str.includes("EXISTS")(hasStmt.text) &&
				!Str.includes("UNION")(hasStmt.text) &&
				!Str.includes("DefaultPart")(hasStmt.text),
			`sessionHasUnlimited drops dead disjunction arm cleanly: ${hasStmt.text}`
		)

		const noStmt = read("sessionNoUnlimited").statement
		assert.ok(
			Str.includes("NOT EXISTS")(noStmt.text) && !Str.includes("DefaultPart")(noStmt.text),
			`sessionNoUnlimited drops dead antijoin test cleanly: ${noStmt.text}`
		)

		const multiStmt = read("multiLiveWithDead").statement
		assert.ok(
			Str.includes("UNION")(multiStmt.text) &&
				Str.includes("ExtraPart")(multiStmt.text) &&
				!Str.includes("DefaultPart")(multiStmt.text),
			`multiLiveWithDead keeps the 2 live arms in a UNION and drops DefaultPart: ${multiStmt.text}`
		)

		for (const name of readNames) {
			const stmt = read(name).statement
			yield* verifyAdvised(admin, name, stmt.text, stmt.advice)
		}

		for (const id of [1, 2, 3, 4, 999]) {
			const param: ReadonlyArray<string> = [String(id)]
			const gotUnlimited = yield* queryParams(admin, unlimitedStmt.text, param)
			assertThat(
				gotUnlimited,
				multisetOf(oracleUnlimitedParts(id)),
				`unlimitedParts(${id}) deduplicates and drops dead arm`
			)
			const gotOrdered = yield* queryParams(admin, orderedStmt.text, param)
			assert.deepEqual(
				gotOrdered,
				oracleOrderedUnlimitedParts(id),
				`orderedUnlimitedParts(${id}) preserves ascending start order`
			)
			const gotHas = yield* queryParams(admin, hasStmt.text, param)
			assert.deepEqual(
				gotHas,
				oracleSessionHasUnlimited(id),
				`sessionHasUnlimited(${id}) matches semijoin oracle`
			)
			const gotNo = yield* queryParams(admin, noStmt.text, param)
			assert.deepEqual(
				gotNo,
				oracleSessionNoUnlimited(id),
				`sessionNoUnlimited(${id}) matches antijoin oracle`
			)
			const gotMulti = yield* queryParams(admin, multiStmt.text, param)
			assertThat(
				gotMulti,
				multisetOf(oracleMultiLiveWithDead(id)),
				`multiLiveWithDead(${id}) matches 2-live-arm deduplicated union oracle`
			)
			assertThat(
				gotMulti,
				isSortedBy(Str.Order),
				`multiLiveWithDead(${id}) preserves ascending label order`
			)
		}

		const deadProject = yield* projectOf(checkoutRoot, [[deadOnlyRoot, allDeadInput(checkoutRoot)]])
		const refused = yield* grizzleDescribed(
			checkoutRoot,
			deadProject.dir,
			deadProject.descs,
			["generate", "grizzle.config.ts"],
			member,
			database
		)
		assert.ok(
			refused.status !== 0 && Str.includes("GZ0090")(Arr.join(refused.lines, "\n")),
			`allDeadParts fails closed with GZ0090: ${Arr.join(refused.lines, "\n")}`
		)
	})

const scenarioNames: readonly [string] = [
	"dead union arms, ordered union, inlined disjunction, antijoin, 3-arm union, and all-dead refusal"
]

/** Dead FacetUnion arms and inlined disjunctions on stock PostgreSQL 19 under pg_plan_advice. */
export const deadUnionArmsPlanAndMatchAdviceOnPostgres = property.exhaust(
	finite((source) => source.draw(element(scenarioNames))),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [],
		check:
			({ db, checkout }) =>
			() =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const clone = yield* db
						yield* dropRoles(clone.member, clone.name, root)
						yield* run(checkoutRoot, clone.member, clone.name).pipe(
							Effect.ensuring(dropRoles(clone.member, clone.name, root))
						)
					})
				),
		oracle: {
			kind: "second-implementation",
			name: "JavaScript row evaluation over fixture tuples and PostgreSQL 19 EXPLAIN (COSTS OFF, GENERIC_PLAN, PLAN_ADVICE)"
		},
		box: "FacetUnion with dead arm (unordered, ordered, 3-arm), inlined semijoin/antijoin disjunction over union with dead arm, and all-dead fail-closed control",
		kept: [],
		kills: []
	}
)
