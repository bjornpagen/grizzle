/**
 * Nested children reading parent rows under a union, a grouping, or a fence on stock PostgreSQL 19
 * (test/fixtures/nest-below-top): `student` (single-row param parent with multi-arm union child ordered desc), and
 * `cohortStudents` (multiple parent rows with a multi-arm union child, an overlapping deduplicated UNION child where
 * multiple parents share the same cohort tags, and an unkeyed min child). Verifies BOTH returned nested rows against
 * a JavaScript oracle AND `EXPLAIN (COSTS OFF, GENERIC_PLAN, PLAN_ADVICE)` for every child statement under its
 * generated `pg_plan_advice` (every advice item matched, nothing PostgreSQL planned unadvised).
 *
 * Oracle: a second implementation, the rows computed in JavaScript from the inserted fixtures.
 */

import { readCanonical } from "@bjornpagen/grizzle-engine/protocol"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { regex } from "arkregex"
import { Array as Arr, Effect, FileSystem, Option, Predicate, String as Str } from "effect"
import * as Pg from "pg"
import {
	asSuperuser,
	copied,
	dropRoles,
	grizzle,
	jsonOf,
	node,
	type Printed,
	printedJson,
	rows
} from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the nest-below-top test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "nest-below-top",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "NestBelowTop"
const topRoot = "Views"

const STRING_LITERAL = regex('"(?:\\\\.|[^"\\\\])*"')
const NO_GATHER = regex("NO_GATHER\\(([^)]+)\\)")

/** Every `{ text: "...", advice: "..." }` pair in `source` (root and nested children alike). */
const allStatements = (
	source: string
): ReadonlyArray<{ readonly text: string; readonly advice: string }> => {
	const out: Array<{ readonly text: string; readonly advice: string }> = []
	let rest = source
	for (;;) {
		const tAt = Str.indexOf("text: ")(rest)
		if (Option.isNone(tAt)) {
			break
		}
		const afterText = Str.slice(tAt.value + 6)(rest)
		const tLit = STRING_LITERAL.exec(afterText)
		if (tLit === null) {
			break
		}
		const tVal = readCanonical(tLit[0])
		const afterTLit = Str.slice(tLit[0].length)(afterText)
		const aAt = Str.indexOf("advice: ")(afterTLit)
		if (Option.isNone(aAt)) {
			break
		}
		const afterAdvice = Str.slice(aAt.value + 8)(afterTLit)
		const aLit = STRING_LITERAL.exec(afterAdvice)
		if (aLit === null) {
			break
		}
		const aVal = readCanonical(aLit[0])
		if (
			tVal.kind === "read" &&
			Predicate.isString(tVal.value) &&
			aVal.kind === "read" &&
			Predicate.isString(aVal.value)
		) {
			out.push({ text: tVal.value, advice: aVal.value })
		}
		rest = Str.slice(aLit[0].length)(afterAdvice)
	}
	return out
}

const verifyAdvised = (client: Pg.Client, label: string, text: string, advice: string) =>
	Effect.gen(function* () {
		yield* Effect.promise(() =>
			client.query({
				text: "SELECT pg_catalog.set_config('pg_plan_advice.advice', $1, false)",
				values: [advice]
			})
		)
		const explained = yield* Effect.promise(() =>
			client.query({
				text: `EXPLAIN (COSTS OFF, GENERIC_PLAN, PLAN_ADVICE) ${text}`,
				rowMode: "array"
			})
		)
		const lines = Arr.map(explained.rows, (r: ReadonlyArray<unknown>) => String(r[0]))
		const supplied = Arr.filter(lines, Str.includes("/*"))
		assert.ok(
			supplied.length > 0 || advice === "",
			`${label} is planned under its advice: ${Arr.join(lines, "\n")}`
		)
		assert.ok(
			Arr.every(supplied, (l) => Str.includes("/* matched */")(l)),
			`${label}: every advice item matched, none failed: ${Arr.join(lines, "\n")}`
		)
		const generatedAt = Arr.findFirstIndex(lines, Str.includes("Generated Plan Advice"))
		assert.ok(generatedAt._tag === "Some", `${label}: PostgreSQL states the plan's advice`)
		const generatedText = Arr.join(Arr.map(Arr.drop(lines, generatedAt.value + 1), Str.trim), " ")
		const planned = NO_GATHER.exec(generatedText)
		if (planned !== null && advice !== "") {
			const suppliedText = Arr.join(Arr.map(supplied, Str.trim), " ")
			assert.ok(
				Arr.every(
					Arr.filter(Str.split(" ")(planned[1]), (w) => w !== "" && w !== '"*RESULT*"'),
					(w) => Str.includes(`NO_GATHER(${w})`)(suppliedText)
				),
				`${label}: nothing PostgreSQL planned is unadvised: ${Arr.join(lines, "\n")}`
			)
		}
	})

const expected: Printed = {
	alice: [
		{
			student: "alice",
			assignments: [
				{ number: "3", title: "math-3", status: "COMPLETED" },
				{ number: "2", title: "math-2", status: "IN_PROGRESS" },
				{ number: "1", title: "math-1", status: "ASSIGNED" }
			]
		}
	],
	cohort: [
		{
			cohort: "c1",
			student: "alice",
			flagged: [
				{ number: "3", title: "math-3" },
				{ number: "2", title: "math-2" }
			],
			eventKinds: [
				{ kind: "start", events: "2" },
				{ kind: "submit", events: "1" }
			],
			tags: [{ tag: "alpha" }, { tag: "beta" }, { tag: "shared" }],
			firstEvent: [{ earliest: "10" }]
		},
		{
			cohort: "c1",
			student: "bob",
			flagged: [],
			eventKinds: [],
			tags: [{ tag: "alpha" }, { tag: "beta" }, { tag: "shared" }],
			firstEvent: []
		},
		{
			cohort: "c1",
			student: "carol",
			flagged: [],
			eventKinds: [],
			tags: [{ tag: "alpha" }, { tag: "beta" }, { tag: "shared" }],
			firstEvent: []
		}
	]
}

const projectAt = Effect.fn("projectAt")(function* (checkoutRoot: string, dir: string) {
	const fs = yield* FileSystem.FileSystem
	const fixture = `${checkoutRoot}/test/fixtures/nest-below-top`
	yield* copied(`${fixture}/grizzle.config.ts`, `${dir}/grizzle.config.ts`)
	yield* copied(`${fixture}/nest-below-top.schema.ts`, `${dir}/nest-below-top.schema.ts`)
	yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
})

const clientProgram = Arr.join(
	[
		`import { Effect } from "effect"`,
		`import * as G from "@bjornpagen/grizzle/run"`,
		`import * as T from "./nest-below-top.schema.g.js"`,
		`const call = (op) => Effect.runPromise(Effect.result(op).pipe(G.Deadline.within("20 seconds"), Effect.provide(G.NodeDb.layer({ login: T.readers, deploymentId: "nest-below-top", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } }))))`,
		`const p = G.principal(T.readers.roles.reader, {})`,
		`const alice = await call(G.read(T.student, { student: "alice" }, p))`,
		`const cohort = await call(G.read(T.cohortStudents, { cohort: "c1" }, p))`,
		`const unwrap = (r) => (r._tag === "Success" ? r.success : r._tag)`,
		`console.log(JSON.stringify({ alice: unwrap(alice), cohort: unwrap(cohort) }, (_, v) => (typeof v === "bigint" ? String(v) : v)))`
	],
	"\n"
)

const sequence = (checkoutRoot: string, member: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-nest-below-top-" })
			yield* projectAt(checkoutRoot, dir)
			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
			const generated = yield* run(["generate", "grizzle.config.ts"])
			assert.equal(generated.status, 0, `generate: ${Arr.join(generated.lines, "; ")}`)
			const drafted = yield* run(["migrate", "new", "grizzle.config.ts", "init"])
			assert.equal(drafted.status, 0, `migrate new: ${Arr.join(drafted.lines, "; ")}`)
			const applied = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
			assert.equal(applied.status, 0, `migrate: ${Arr.join(applied.lines, "; ")}`)

			yield* rows(
				member,
				database,
				`INSERT INTO "${root}"."Student" (cohort, student) VALUES ('c1', 'alice'), ('c1', 'bob'), ('c1', 'carol')`
			)
			yield* rows(
				member,
				database,
				`INSERT INTO "${root}"."Assignment" (child, number, title) VALUES ('alice', 1, 'math-1'), ('alice', 2, 'math-2'), ('alice', 3, 'math-3'), ('bob', 5, 'sci-5')`
			)
			yield* rows(
				member,
				database,
				`INSERT INTO "${root}"."SittingEvent" (child, number, step, kind) VALUES ('alice', 2, 10, 'start'), ('alice', 3, 20, 'start'), ('alice', 3, 30, 'submit')`
			)
			yield* rows(
				member,
				database,
				`INSERT INTO "${root}"."TagA" (cohort, tag) VALUES ('c1', 'alpha'), ('c1', 'shared')`
			)
			yield* rows(
				member,
				database,
				`INSERT INTO "${root}"."TagB" (cohort, tag) VALUES ('c1', 'beta'), ('c1', 'shared')`
			)

			const moduleSource = yield* fs.readFileString(`${dir}/nest-below-top.schema.g.js`)
			const stmts = allStatements(moduleSource)
			assert.ok(stmts.length >= 6, `expected root + nested child statements, got ${stmts.length}`)
			const client = yield* Effect.acquireRelease(
				Effect.promise(() => {
					const c = new Pg.Client({
						host: member.socket,
						port: member.port,
						user: bootstrapSuperuser(),
						database,
						types: { getTypeParser: () => (text: string) => text }
					})
					return c.connect().then(() => c)
				}),
				(c) => Effect.promise(() => c.end())
			)
			yield* Effect.promise(() => client.query("LOAD 'pg_plan_advice'"))
			for (let i = 0; i < stmts.length; i++) {
				const s = stmts[i]
				if (s !== undefined) {
					yield* verifyAdvised(client, `stmt[${i}]`, s.text, s.advice)
				}
			}

			const answered = yield* node(dir, clientProgram, [], member, database, asSuperuser)
			assert.equal(answered.status, 0, `the client: ${Arr.join(answered.lines, "; ")}`)
			assert.deepEqual(
				printedJson(answered),
				jsonOf(expected),
				"nested union, deduplicated union, and unkeyed min children answer their exact parent rows in order"
			)
		})
	)

/** Nested children under unions and unkeyed min: generated, advised, migrated and called on PostgreSQL 19. */
export const nestedChildrenBelowTopAnswerTheirParentRowsUnderPlanAdvice = property.exhaust(
	finite((source) =>
		source.draw(element(["multi-arm union, overlapping UNION, and unkeyed min children"]))
	),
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
						yield* dropRoles(clone.member, clone.name, topRoot)
						yield* sequence(checkoutRoot, clone.member, clone.name).pipe(
							Effect.ensuring(dropRoles(clone.member, clone.name, topRoot))
						)
					})
				),
		oracle: {
			kind: "second-implementation",
			name: "nested union, deduplicated union, and unkeyed min results computed in JavaScript from the written rows"
		},
		box: "nested children whose parent rows sit under unions and unkeyed min: generated, plan-advised, applied and called on PostgreSQL 19",
		kept: [],
		kills: []
	}
)
