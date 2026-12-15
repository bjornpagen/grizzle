/**
 * Claim-bound writes under a scope, end to end on stock PostgreSQL 19: each schema drafted, generated and migrated by
 * the command line with the engine the Idris gate built, then its programs called as each principal's read role with its
 * claims set, as the runtime calls them. The shape of qti-pie's learner puts (Presence, PresenceLatest, PartClock,
 * CatTestOutcomeLatest: keyed by the learner `child` under the Learner lock group):
 *
 * - "direct" (scoped-writes.schema.ts, `g.scope(LearnerId, Session, "sub")`): a learner's put inserts its own row, and a
 *   second put of the key replaces it; another learner's put of the same stage writes that learner's own row and leaves
 *   the first's untouched; a submit, `g.sequential(g.parallel(answer, close), presence, grades)`, commits whole:
 *   answers, close, presence and grade together; and not at all when its last stratum fails (a grade past 100 breaks
 *   Grade's tuple constraint, 23514): no answer, close or presence of it stands; a seat at another learner's desk is
 *   admitted by seatAtDesk, whose probe reads desks outside the learner's scope (the installation's law judge reads
 *   them; the learner's roles hold no grant on Desk), and a seat at no desk is refused 23514 under the law's name,
 *   never 42501; the learner's role inserts no row directly (42501);
 * - "through ClerkAccount" (scoped-writes-mapped.schema.ts, `g.scopeThrough(LearnerId, Clerk, "sub", ClerkAccount, ...)`):
 *   a grader's put inserts and replaces its clerk's learner's rows and leaves every other learner's; a grader whose clerk
 *   maps to no learner writes nothing; its read of Grade answers its learner's rows alone, and the mapped binding
 *   `child = ANY (ARRAY (SELECT person FROM ClerkAccount WHERE clerk = claim))` plans as one InitPlan per statement, an
 *   index scan of ClerkAccount by its key, never a SubPlan per row; the grader's role inserts no row directly (42501).
 *
 * - "parameter of the scope" (scoped-writes-param.schema.ts): a scoped learner's program whose input carries `child`,
 *   a LearnerId, is refused at compile (GZ0719 ParameterOfScope), and nothing is installed.
 *
 * No program takes the learner as a parameter: a caller cannot state another learner's row, so nothing is filtered at
 * run time.
 *
 * Oracle: the specification (Access.ReadWrite: a keyed change's old image proved by its key's pins, its new image by
 * its written pins), PostgreSQL's row security and privileges over the generated policies, its EXPLAIN of the generic
 * plan, and the seeded rows.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { property, ReplayToken } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Option, Schema, String as Str } from "effect"
import * as Pg from "pg"
import { asSuperuser, dropRoles, grizzle } from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind measured
 * @evidence the empty template of test/pg/cli/apply.test.ts, built under the same budget.
 * @scope one template build of an empty database on one member
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "scoped-writes",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

/** A client of the database as the cluster's superuser, every cell its text, ended with the scope. */
const client = (member: PgMember, database: string) =>
	Effect.acquireRelease(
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

/** A statement's rows, each its cells joined by `|`. */
const query = (c: Pg.Client, sql: string) =>
	Effect.map(
		Effect.promise(() => c.query({ text: sql, rowMode: "array" })),
		(r) => Arr.map(r.rows, (row: ReadonlyArray<unknown>) => Arr.join(Arr.map(row, String), "|"))
	)

/** A statement's SQLSTATE: the code it fails with, or "ok". */
const stateOf = (c: Pg.Client, sql: string) =>
	Effect.promise(() =>
		c.query(sql).then(
			() => "ok",
			(e: unknown) =>
				typeof e === "object" && e !== null && "code" in e ? String(e.code) : "unknown"
		)
	)

/**
 * The write program of `arity` array arguments, schema-qualified: takeSeat takes 1 (seats), presence 2 (stages), grade 4 (scores, stages)
 * and submit 9 (answers, closes, scores, stages), so each program's function is the one of its arity. Its arguments are
 * its relation parameters in name order, each one array per attribute in name order.
 */
const writeFunction = (c: Pg.Client, root: string, arity: number) =>
	Effect.map(
		query(
			c,
			`SELECT format('%I.%I', n.nspname, p.proname) FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = '__grizzle__${root}' AND p.proname LIKE 'w\\_\\_%' AND p.pronargs = ${arity}`
		),
		(names) => {
			assert.equal(
				names.length,
				1,
				`one write program of ${arity} arguments: ${Arr.join(names, ", ")}`
			)
			return defined(Arr.head(names).pipe(Option.getOrUndefined), `the write program of ${arity}`)
		}
	)

/** The read role of `principal` in the installation `root`, the role a call runs as. */
const readRole = (root: string, principal: string) => `r__${root}__${principal}`

/** A transaction begun as `principal`'s read role of `root` with `claims` set, as the runtime begins a call. */
const begun = (c: Pg.Client, root: string, principal: string, claims: string) =>
	Effect.andThen(
		query(c, "BEGIN"),
		Effect.andThen(
			query(c, `SET LOCAL ROLE "${readRole(root, principal)}"`),
			query(c, `SELECT set_config('grizzle_r.claims', '${claims}', true)`)
		)
	)

/**
 * One call of `sql` as the principal's read role with `claims` set: committed when it succeeds, rolled back otherwise;
 * its SQLSTATE.
 */
const call = (
	member: PgMember,
	database: string,
	root: string,
	principal: string,
	claims: string,
	sql: string
) =>
	Effect.scoped(
		Effect.gen(function* () {
			const c = yield* client(member, database)
			yield* begun(c, root, principal, claims)
			const state = yield* stateOf(c, sql)
			yield* stateOf(c, state === "ok" ? "COMMIT" : "ROLLBACK")
			return state
		})
	)

/**
 * `sql` run directly as `principal`'s writer role of `root` with `claims` set as the writer reads them, rolled back:
 * its SQLSTATE. The writer role holds the privileges its programs need, so what refuses a row there is its row security.
 */
const asWriter = (
	member: PgMember,
	database: string,
	root: string,
	principal: string,
	claims: string,
	sql: string
) =>
	Effect.scoped(
		Effect.gen(function* () {
			const c = yield* client(member, database)
			yield* query(c, "BEGIN")
			yield* query(c, `SET LOCAL ROLE "w__${root}__${principal}"`)
			yield* query(c, `SELECT set_config('grizzle_w.claims', '${claims}', true)`)
			const state = yield* stateOf(c, sql)
			yield* stateOf(c, "ROLLBACK")
			return state
		})
	)

/** A failure's SQLSTATE and the name of the constraint it reports, `<code>|<constraint>`; "ok" when it succeeds. */
const failureOf = (c: Pg.Client, sql: string) =>
	Effect.promise(() =>
		c.query(sql).then(
			() => "ok",
			(e: unknown) =>
				typeof e === "object" && e !== null && "code" in e
					? `${String(e.code)}|${"constraint" in e ? String(e.constraint) : ""}`
					: "unknown"
		)
	)

/** One call as the learner's read role of Scoped with `claims` set, committed or rolled back: `failureOf` its statement. */
const callFailure = (member: PgMember, database: string, claims: string, sql: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const c = yield* client(member, database)
			yield* begun(c, "Scoped", "learner", claims)
			const answered = yield* failureOf(c, sql)
			yield* stateOf(c, answered === "ok" ? "COMMIT" : "ROLLBACK")
			return answered
		})
	)

const learnerA = '{"Session__sub":"learner-a"}'
const learnerB = '{"Session__sub":"learner-b"}'
const clerkOfA = '{"Clerk__sub":"clerk-a"}'
const clerkOfNone = '{"Clerk__sub":"clerk-none"}'

/** A text array literal of `xs`. */
const texts = (xs: ReadonlyArray<string>) =>
	`ARRAY[${Arr.join(
		Arr.map(xs, (x) => `'${x}'`),
		", "
	)}]::text[]`
/** An int8 array literal of `xs`. */
const int8s = (xs: ReadonlyArray<number>) => `ARRAY[${Arr.join(Arr.map(xs, String), ", ")}]::int8[]`

/** A plan node of EXPLAIN (FORMAT JSON), as PostgreSQL writes it: a JSON object. */
type PlanNode = Readonly<Record<string, unknown>>

const isNode = (x: unknown): x is PlanNode => typeof x === "object" && x !== null && !Arr.isArray(x)

const JsonValue = Schema.fromJsonString(Schema.Unknown)

/** A node's text field `key`, or the empty text where the node states none (PostgreSQL omits a field it has no value for). */
const fieldOf = (n: PlanNode, key: string): string => {
	const v = n[key]
	return typeof v === "string" ? v : ""
}

/** Every node of a plan, the root first. */
const nodesOf = (n: PlanNode): ReadonlyArray<PlanNode> => {
	const children = n["Plans"]
	return [n, ...(Arr.isArray(children) ? Arr.flatMap(Arr.filter(children, isNode), nodesOf) : [])]
}

/**
 * The generic plan of `sql` as the grader's read role of Mapped with a clerk's claims set: prepared, planned under
 * force_generic_plan (the plan every call of a prepared statement takes), and explained as JSON.
 */
const genericPlan = (member: PgMember, database: string, sql: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const c = yield* client(member, database)
			yield* begun(c, "Mapped", "grader", clerkOfA)
			yield* query(c, "SET LOCAL plan_cache_mode = force_generic_plan")
			yield* query(c, `PREPARE planned AS ${sql}`)
			const [text] = yield* query(c, "EXPLAIN (FORMAT JSON) EXECUTE planned")
			yield* query(c, "ROLLBACK")
			const parsed = yield* Schema.decodeEffect(JsonValue)(text ?? "")
			assert.ok(Arr.isArray(parsed), "EXPLAIN answers a JSON array")
			const [first] = parsed
			const top = isNode(first) ? first["Plan"] : undefined
			assert.ok(isNode(top), "EXPLAIN answers one plan")
			return top
		})
	)

/**
 * The mapped scope binding's plan contract: `child = ANY (ARRAY (SELECT person FROM ClerkAccount WHERE clerk = claim))`
 * is one InitPlan per statement, an index scan of ClerkAccount by its key, never a SubPlan run per row of Grade, and
 * ClerkAccount never scanned whole.
 */
const assertOneMappingProbe = (plan: PlanNode) => {
	const nodes = nodesOf(plan)
	const initPlans = Arr.filter(nodes, (n) => fieldOf(n, "Parent Relationship") === "InitPlan")
	assert.equal(initPlans.length, 1, "the mapping is one InitPlan per statement")
	assert.deepEqual(
		Arr.map(
			Arr.filter(nodes, (n) => fieldOf(n, "Parent Relationship") === "SubPlan"),
			(n) => fieldOf(n, "Node Type")
		),
		[],
		"no SubPlan runs per row"
	)
	const mappingScans = Arr.filter(nodes, (n) => fieldOf(n, "Relation Name") === "ClerkAccount")
	assert.deepEqual(
		Arr.map(mappingScans, (n) => fieldOf(n, "Node Type")),
		["Index Scan"],
		"ClerkAccount is read once, by an index scan of its key"
	)
	const [init] = initPlans
	assert.ok(
		init !== undefined &&
			Arr.some(nodesOf(init), (n) => fieldOf(n, "Relation Name") === "ClerkAccount"),
		"the index scan of ClerkAccount is the InitPlan's"
	)
}

/** The project of `module` (a file of test/pg/claims): the schema, a configuration naming it, the checkout's packages. */
const projectOf = (checkoutRoot: string, module: string) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-scoped-writes-" })
		const schema = yield* fs.readFileString(`${checkoutRoot}/test/pg/claims/${module}`)
		yield* fs.writeFileString(`${dir}/${module}`, schema)
		yield* fs.writeFileString(
			`${dir}/grizzle.config.ts`,
			`export default { modules: ["${module}"], planAdvice: "off", installer: "bootstrapSuperuser", retirements: [] }\n`
		)
		yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
		return dir
	})

/** `module` drafted, generated and migrated, each step of the command line asserted. */
const installed = (checkoutRoot: string, member: PgMember, database: string, module: string) =>
	Effect.gen(function* () {
		const dir = yield* projectOf(checkoutRoot, module)
		for (const argv of [
			["migrate", "new", "grizzle.config.ts", "init"],
			["generate", "grizzle.config.ts"],
			["migrate", "grizzle.config.ts", "--lock-wait", "2"]
		]) {
			const ran = yield* grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
			assert.equal(ran.status, 0, `grizzle ${Arr.join(argv, " ")}: ${Arr.join(ran.lines, "; ")}`)
		}
	})

/** Each relation's rows of `root`, by `columns`, asserted equal to `want`. */
const storedIn = (
	admin: Pg.Client,
	root: string,
	relations: ReadonlyArray<readonly [string, string]>,
	want: ReadonlyArray<ReadonlyArray<string>>,
	why: string
) =>
	Effect.map(
		Effect.forEach(relations, ([relation, columns]) =>
			query(admin, `SELECT ${columns} FROM "${root}"."${relation}" ORDER BY ${columns}`)
		),
		(got) => assert.deepEqual<ReadonlyArray<ReadonlyArray<string>>>(got, want, why)
	)

/** The direct scope's four learner relations, in order: Answer, Closed, Presence, Grade. */
const learnerRelations = [
	["Answer", "child, stage, item, value"],
	["Closed", "child, stage, n"],
	["Presence", "child, stage, n"],
	["Grade", "child, stage, score"]
] as const

const direct = (checkoutRoot: string, member: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			yield* installed(checkoutRoot, member, database, "scoped-writes.schema.ts")
			const admin = yield* client(member, database)
			const presence = yield* writeFunction(admin, "Scoped", 2)
			const submit = yield* writeFunction(admin, "Scoped", 9)
			const takeSeat = yield* writeFunction(admin, "Scoped", 1)
			const stored = (
				want: readonly [
					ReadonlyArray<string>,
					ReadonlyArray<string>,
					ReadonlyArray<string>,
					ReadonlyArray<string>
				],
				why: string
			) => storedIn(admin, "Scoped", learnerRelations, want, why)
			const calls = (claims: string, sql: string, want: string, why: string) =>
				Effect.map(call(member, database, "Scoped", "learner", claims, sql), (state) =>
					assert.equal(state, want, why)
				)
			const presenceCall = (stage: string, n: number) =>
				`SELECT ${presence}(${int8s([n])}, ${texts([stage])})`
			const submitCall = (stage: string, item: string, n: number, score: number) =>
				`SELECT ${submit}(${texts([item])}, ${texts([stage])}, ${texts(["v"])}, ${int8s([n])}, ${texts([stage])}, ${int8s([score])}, ${texts([stage])}, ${int8s([n])}, ${texts([stage])})`

			// a learner's own put: inserted, then replaced at its key
			yield* calls(learnerA, presenceCall("s1", 1), "ok", "learner a puts s1")
			yield* stored([[], [], ["learner-a|s1|1"], []], "the first put inserts the learner's row")
			yield* calls(learnerA, presenceCall("s1", 2), "ok", "learner a puts s1 again")
			yield* stored([[], [], ["learner-a|s1|2"], []], "the second put replaces the first")
			// another learner's put of the same stage writes its own row; the first learner's stands
			yield* calls(learnerB, presenceCall("s1", 7), "ok", "learner b puts s1")
			yield* stored(
				[[], [], ["learner-a|s1|2", "learner-b|s1|7"], []],
				"each learner's put writes its own row alone"
			)

			// composed: answer and close, then presence, then grades, one call: whole
			const whole = [
				["learner-b|s2|q1|v"],
				["learner-b|s2|5"],
				["learner-a|s1|2", "learner-b|s1|7", "learner-b|s2|5"],
				["learner-b|s2|80"]
			] as const
			yield* calls(learnerB, submitCall("s2", "q1", 5, 80), "ok", "learner b submits s2")
			yield* stored(whole, "a submit writes its answers, close, presence and grade together")
			// ... or nothing: a grade past 100 fails the last stratum, after every earlier one wrote
			yield* calls(
				learnerB,
				submitCall("s3", "q2", 6, 101),
				"23514",
				"a submit whose grade breaks gradeAtMost100 is refused"
			)
			yield* stored(whole, "the refused submit leaves no answer, close, presence or grade")

			// a law whose probe reads every learner's desks: it holds over another learner's desk, which the seated learner's
			// roles cannot read, and breaking it is the law's refusal, never a privilege's
			yield* query(
				admin,
				`INSERT INTO "Scoped"."Desk" (desk, keeper) VALUES ('desk-a', 'learner-a'), ('desk-b', 'learner-b')`
			)
			const foreignKeys = yield* query(
				admin,
				`SELECT conname FROM pg_catalog.pg_constraint WHERE contype = 'f' AND conrelid = '"Scoped"."Seat"'::regclass`
			)
			assert.deepEqual(
				foreignKeys,
				[],
				"seatAtDesk is no native FOREIGN KEY: Desk is mutable, so it is probed at commit"
			)
			const judges = yield* query(
				admin,
				`SELECT count(*) FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = '__grizzle__Scoped' AND p.proname LIKE 'j\\_\\_%' AND pg_catalog.has_function_privilege('w__Scoped__learner', p.oid, 'EXECUTE') AND NOT pg_catalog.has_function_privilege('r__Scoped__learner', p.oid, 'EXECUTE')`
			)
			assert.notDeepEqual(
				judges,
				["0"],
				"the law judge stands, executable by the writer role alone"
			)
			const seatCall = (desk: string) => `SELECT ${takeSeat}(${texts([desk])})`
			const atOthers = yield* callFailure(member, database, learnerA, seatCall("desk-b"))
			assert.equal(
				atOthers,
				"ok",
				"learner a sits at b's desk: the law's probe reads b's desk outside a's scope"
			)
			const atNone = yield* callFailure(member, database, learnerB, seatCall("desk-none"))
			assert.equal(
				atNone,
				"23514|seatAtDesk",
				"learner b sitting at no desk breaks seatAtDesk: 23514 under the law's name, not 42501"
			)
			const seats = yield* query(admin, `SELECT child, desk FROM "Scoped"."Seat" ORDER BY child`)
			assert.deepEqual(seats, ["learner-a|desk-b"], "the refused seat is not taken")

			// the learner's writer role writes its own rows alone: its row security refuses another learner's
			const ownRow = yield* asWriter(
				member,
				database,
				"Scoped",
				"learner",
				learnerA,
				`INSERT INTO "Scoped"."Presence" (child, stage, n) VALUES ('learner-a', 's8', 8)`
			)
			assert.equal(ownRow, "ok", "the learner's writer role inserts its own row")
			const otherRow = yield* asWriter(
				member,
				database,
				"Scoped",
				"learner",
				learnerA,
				`INSERT INTO "Scoped"."Presence" (child, stage, n) VALUES ('learner-b', 's8', 8)`
			)
			assert.equal(otherRow, "42501", "the learner's writer role inserts no other learner's row")

			// outside its programs the learner writes no scoped table
			yield* calls(
				learnerA,
				`INSERT INTO "Scoped"."Presence" (child, stage, n) VALUES ('learner-a', 's9', 9)`,
				"42501",
				"the learner's role inserts no Presence row directly"
			)
		})
	)

/** The mapped scope's two learner relations, in order: Presence, Grade. */
const mappedRelations = [
	["Presence", "child, stage, n"],
	["Grade", "child, stage, score"]
] as const

const mapped = (checkoutRoot: string, member: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			yield* installed(checkoutRoot, member, database, "scoped-writes-mapped.schema.ts")
			const admin = yield* client(member, database)
			yield* query(
				admin,
				`INSERT INTO "Mapped"."ClerkAccount" (clerk, person) VALUES ('clerk-a', 'learner-a'), ('clerk-b', 'learner-b')`
			)
			yield* query(
				admin,
				`INSERT INTO "Mapped"."Presence" (child, stage, n) VALUES ('learner-b', 's1', 7)`
			)
			yield* query(
				admin,
				`INSERT INTO "Mapped"."Grade" (child, stage, score) VALUES ('learner-b', 's1', 70)`
			)
			const grade = yield* writeFunction(admin, "Mapped", 4)
			const stored = (want: readonly [ReadonlyArray<string>, ReadonlyArray<string>], why: string) =>
				storedIn(admin, "Mapped", mappedRelations, want, why)
			const calls = (claims: string, sql: string, want: string, why: string) =>
				Effect.map(call(member, database, "Mapped", "grader", claims, sql), (state) =>
					assert.equal(state, want, why)
				)
			const gradeCall = (stage: string, n: number, score: number) =>
				`SELECT ${grade}(${int8s([score])}, ${texts([stage])}, ${int8s([n])}, ${texts([stage])})`

			// the grader of a's puts: a's rows, inserted, then replaced; b's stand
			yield* calls(clerkOfA, gradeCall("s1", 1, 50), "ok", "the grader of a grades s1")
			yield* stored(
				[
					["learner-a|s1|1", "learner-b|s1|7"],
					["learner-a|s1|50", "learner-b|s1|70"]
				],
				"the grader's first put inserts its learner's rows"
			)
			yield* calls(clerkOfA, gradeCall("s1", 3, 90), "ok", "the grader of a grades s1 again")
			yield* stored(
				[
					["learner-a|s1|3", "learner-b|s1|7"],
					["learner-a|s1|90", "learner-b|s1|70"]
				],
				"the grader's second put replaces its learner's rows and leaves the other's"
			)
			// a clerk mapped to no learner: its puts reach no learner and write nothing
			yield* calls(clerkOfNone, gradeCall("s2", 4, 50), "ok", "an unmapped clerk's call")
			yield* stored(
				[
					["learner-a|s1|3", "learner-b|s1|7"],
					["learner-a|s1|90", "learner-b|s1|70"]
				],
				"an unmapped clerk writes nothing"
			)

			// its read: its learner's rows alone, the mapping probed once per statement
			const reads = (claims: string) =>
				Effect.scoped(
					Effect.gen(function* () {
						const c = yield* client(member, database)
						yield* begun(c, "Mapped", "grader", claims)
						const rows = yield* query(
							c,
							`SELECT child, stage, score FROM "Mapped"."Grade" ORDER BY child, stage`
						)
						yield* query(c, "ROLLBACK")
						return rows
					})
				)
			const ofA = yield* reads(clerkOfA)
			assert.deepEqual(ofA, ["learner-a|s1|90"], "the grader of a reads a's grades alone")
			const ofNone = yield* reads(clerkOfNone)
			assert.deepEqual(ofNone, [], "an unmapped clerk reads no grade")
			const plan = yield* genericPlan(
				member,
				database,
				`SELECT child, stage, score FROM "Mapped"."Grade"`
			)
			assertOneMappingProbe(plan)

			// the grader's writer role writes its clerk's learner's rows alone
			const mappedRow = yield* asWriter(
				member,
				database,
				"Mapped",
				"grader",
				clerkOfA,
				`INSERT INTO "Mapped"."Presence" (child, stage, n) VALUES ('learner-a', 's8', 8)`
			)
			assert.equal(mappedRow, "ok", "the grader's writer role inserts its learner's row")
			const unmappedRow = yield* asWriter(
				member,
				database,
				"Mapped",
				"grader",
				clerkOfA,
				`INSERT INTO "Mapped"."Presence" (child, stage, n) VALUES ('learner-b', 's8', 8)`
			)
			assert.equal(unmappedRow, "42501", "the grader's writer role inserts no other learner's row")

			// outside its programs the grader writes no scoped table
			yield* calls(
				clerkOfA,
				`INSERT INTO "Mapped"."Presence" (child, stage, n) VALUES ('learner-a', 's9', 9)`,
				"42501",
				"the grader's role inserts no Presence row directly"
			)
		})
	)

/**
 * `module`'s project run through the command line's steps until one fails: that step's lines name `code` and `fault`,
 * and the database holds no installation.
 */
const refused = (
	checkoutRoot: string,
	member: PgMember,
	database: string,
	module: string,
	code: string,
	fault: string
) =>
	Effect.gen(function* () {
		const dir = yield* projectOf(checkoutRoot, module)
		const lines: Array<string> = []
		let failed = false
		for (const argv of [
			["migrate", "new", "grizzle.config.ts", "init"],
			["generate", "grizzle.config.ts"],
			["migrate", "grizzle.config.ts", "--lock-wait", "2"]
		]) {
			if (!failed) {
				const ran = yield* grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
				failed = ran.status !== 0
				if (failed) lines.push(...ran.lines)
			}
		}
		assert.ok(failed, `${module} is refused`)
		assert.ok(
			Arr.some(lines, (l) => Str.includes(code)(l) && Str.includes(fault)(l)),
			`${module} is refused with ${code} ${fault}: ${Arr.join(lines, "; ")}`
		)
		const admin = yield* client(member, database)
		const namespaces = yield* query(
			admin,
			`SELECT nspname FROM pg_catalog.pg_namespace WHERE nspname LIKE '%grizzle%' ORDER BY 1`
		)
		assert.deepEqual(namespaces, [], `${module} installs nothing`)
	})

const parameterOfScope = (checkoutRoot: string, member: PgMember, database: string) =>
	Effect.scoped(
		refused(
			checkoutRoot,
			member,
			database,
			"scoped-writes-param.schema.ts",
			"GZ0719",
			"takes the parameter `scores`, which reaches `Param.LearnerId`, a refinement its principal is scoped by"
		)
	)

const cases = ["direct", "through ClerkAccount", "parameter of the scope"] as const

const runs = {
	direct,
	"through ClerkAccount": mapped,
	"parameter of the scope": parameterOfScope
} as const
const roots = {
	direct: "Scoped",
	"through ClerkAccount": "Mapped",
	"parameter of the scope": "Param"
} as const

/**
 * Claim-bound puts under a scope, direct and through a mapping: drafted, generated and migrated on stock PostgreSQL
 * 19, each principal's put writing its own learner's rows alone, a composed call committed whole or not at all, and the
 * mapped binding planned as one key probe per statement.
 */
export const aScopedPutWritesItsOwnLearnersRowsAlone = property.exhaust(
	finite((source) => source.draw(element(cases))),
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
						const root = roots[which]
						yield* dropRoles(clone.member, clone.name, root)
						const run = runs[which]
						yield* run(checkoutRoot, clone.member, clone.name).pipe(
							Effect.ensuring(dropRoles(clone.member, clone.name, root))
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "Access.ReadWrite's keyed pins, PostgreSQL's row security over the generated policies and its generic plan, and the seeded rows"
		},
		box: "a learner's puts and composed submit under a direct scope; a grader's puts and read through ClerkAccount",
		kept: [
			{
				token: ReplayToken(
					"test/pg/claims/scoped-writes.test.ts#aScopedPutWritesItsOwnLearnersRowsAlone:-:1"
				),
				reason:
					"the grader's join on LearnerId (ClerkAccount.person = Grade.child) over its scoped rows: refused GZ0090 RaisingTermOverHiddenRow while a refinement's equality was not counted leakproof as its base's (N-GRANTS, 15 Dec); admitted, planned, and reading only its clerk's learner's rows",
				since: "2026-12-15"
			}
		],
		kills: [
			{
				file: "compiler/ddl/src/Grizzle/Ddl/Access.idr",
				original:
					"      ViaClaim => EBinOp OpEq (EUnqualCol (catAttribute cat x.attribute)) (claimOf x)",
				replacement: "      ViaClaim => ELit (LitBool True)",
				why: "A direct scope's row security admits every learner's row: the learner's writer role inserts another learner's Presence."
			},
			{
				file: "compiler/ddl/src/Grizzle/Ddl/Access.idr",
				original:
					"             (BodySingle (MkSelectCore SelectAll (SelectExpr (ECol a (catAttribute cat tgt)) DerivedLabel ::: [])",
				replacement:
					"             (BodySingle (MkSelectCore SelectAll (SelectExpr (ECol a (catAttribute cat src)) DerivedLabel ::: [])",
				why: "A mapped scope's binding compares the learner column with the mapping's source (the clerk), not its target: the grader's own put is refused 42501 (verified). (Dropping the binding's own `WHERE source = claim` is no kill: ClerkAccount's row security, clerk = claim, already restricts the subquery to the claim's row.)"
			}
		]
	}
)
