/**
 * A load apply function's write-function gate (`Lower.LoadApply.survivingQuery`) on PostgreSQL 19:
 * - When a batch is empty (`rows: []`), zero rows enter staging and zero documents fail validation
 *   (`cardinality(oDocs) = 0`), so `a__` MUST call `w__` (executing any `OnceALoad` change inside it).
 * - When a batch is non-empty and ALL staged documents are refused (by the domain prepass or by a fixpoint loop law),
 *   `a__` MUST skip `w__`, leaving zero `OnceALoad` effects.
 * - When a mixed batch refuses some documents while at least one staged document settles, `a__` MUST call `w__` over
 *   the surviving rows (and execute `OnceALoad`).
 *
 * Oracle: the specification for `Lower.LoadApply` and per-call write equivalence on empty, valid, all-refused and
 * mixed batches.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database, Template } from "@bjornpagen/testing/resources"
import { regex } from "arkregex"
import { Array as Arr, Effect, FileSystem } from "effect"
import {
	asSuperuser,
	dropRoles,
	grizzle,
	jsonOf,
	node,
	type Printed,
	printedJson
} from "#test/pg/cli/cli.fixtures.ts"
import { installable, query, superuser } from "#test/pg/load/load.fixtures.ts"

/**
 * The CPU a worker may spend building an empty template database for the apply-gate tests.
 *
 * @limitKind provisional
 * @owner the set-based load's PostgreSQL tests (test/pg/load)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const emptyDb = Template.database({
	declaredIn: import.meta,
	name: "load-apply-gate-empty",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const APPLY_FN = regex('CREATE FUNCTION "__grizzle__Guarded"\\.(a__[a-z0-9]+)\\(')
const ROWS_STAGE = regex(
	'^CREATE UNLOGGED TABLE "__grizzle__Guarded"\\.(st__[a-z0-9]+) \\(.*?"release" text',
	"m"
)

const guardedObjects = (ddl: string): Readonly<{ applyFn: string; stageTable: string }> => {
	const applyFn = APPLY_FN.exec(ddl)?.[1]
	const stageTable = ROWS_STAGE.exec(ddl)?.[1]
	if (applyFn === undefined || stageTable === undefined) {
		throw new Error("guarded.ddl.sql states no apply function or rows stage table")
	}
	return { applyFn, stageTable }
}

/**
 * Root Guarded's `commit` load (`load-guarded/guarded.ddl.sql`) writes `Ended` (`OnceALoad`) and `Rows` under a live
 * `Claim`: an empty batch (`rows: []`) with a live claim runs `w__` and writes `Ended`; a non-empty batch writes both
 * `Ended` and `Rows`; an empty batch with a non-matching holder writes neither.
 */
export const aGuardedLoadRunsItsWriteFunctionOnAnEmptyBatch = property.exhaust(
	finite((source) =>
		source.draw(
			element(["empty batch live claim, non-empty batch live claim, empty batch stale holder"])
		)
	),
	{
		needs: { db: Database.fresh(emptyDb), checkout: Checkout.dir },
		situations: [],
		check:
			({ db, checkout }) =>
			() =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const fs = yield* FileSystem.FileSystem
						const ddl = yield* Effect.orDie(
							fs.readFileString(
								`${checkoutRoot}/compiler/test/lower/golden/load-guarded/guarded.ddl.sql`
							)
						)
						const { applyFn, stageTable } = guardedObjects(ddl)
						const clone = yield* db
						const client = yield* superuser(clone.member, clone.name)
						yield* Effect.promise(() => client.query(installable(ddl)))
						yield* query(
							client,
							`INSERT INTO "Guarded"."Claim" ("holder", "task", "until") VALUES ('h1', 't-empty', now() + interval '1 hour'), ('h1', 't-rows', now() + interval '1 hour'), ('h1', 't-stale', now() + interval '1 hour')`,
							[]
						)
						yield* query(client, "BEGIN ISOLATION LEVEL READ COMMITTED", [])
						yield* query(client, `SET LOCAL ROLE "r__Guarded__committer"`, [])
						yield* query(client, `SET LOCAL grizzle_r.claims = '{}'`, [])
						const emptyRefused = yield* query(
							client,
							`SELECT * FROM "__grizzle__Guarded".${applyFn}($1::text, $2::text)`,
							["h1", "t-empty"]
						)
						yield* query(client, "COMMIT", [])
						assert.equal(emptyRefused.rows.length, 0, "empty batch refuses zero documents")

						yield* query(client, "BEGIN ISOLATION LEVEL READ COMMITTED", [])
						yield* query(client, `SET LOCAL ROLE "r__Guarded__committer"`, [])
						yield* query(client, `SET LOCAL grizzle_r.claims = '{}'`, [])
						yield* query(
							client,
							`INSERT INTO "__grizzle__Guarded".${stageTable} (__o, __document, __settled, "release", "standard") VALUES (1, 1, false, 'v1', 's1'), (2, 1, false, 'v1', 's2')`,
							[]
						)
						const rowsRefused = yield* query(
							client,
							`SELECT * FROM "__grizzle__Guarded".${applyFn}($1::text, $2::text)`,
							["h1", "t-rows"]
						)
						yield* query(client, "COMMIT", [])
						assert.equal(rowsRefused.rows.length, 0, "valid non-empty batch refuses zero documents")

						yield* query(client, "BEGIN ISOLATION LEVEL READ COMMITTED", [])
						yield* query(client, `SET LOCAL ROLE "r__Guarded__committer"`, [])
						yield* query(client, `SET LOCAL grizzle_r.claims = '{}'`, [])
						const staleRefused = yield* query(
							client,
							`SELECT * FROM "__grizzle__Guarded".${applyFn}($1::text, $2::text)`,
							["h2", "t-stale"]
						)
						yield* query(client, "COMMIT", [])
						assert.equal(staleRefused.rows.length, 0, "stale empty batch refuses zero documents")

						const ended = yield* query<{ task: string; holder: string }>(
							client,
							`SELECT "task", "holder" FROM "Guarded"."Ended" ORDER BY "task"`,
							[]
						)
						const rows = yield* query<{ release: string; standard: string }>(
							client,
							`SELECT "release", "standard" FROM "Guarded"."Rows" ORDER BY "release", "standard"`,
							[]
						)
						assert.deepEqual(
							ended.rows,
							[
								{ task: "t-empty", holder: "h1" },
								{ task: "t-rows", holder: "h1" }
							],
							"empty batch and non-empty batch with live claim both write Ended; stale holder writes nothing"
						)
						assert.deepEqual(
							rows.rows,
							[
								{ release: "v1", standard: "s1" },
								{ release: "v1", standard: "s2" }
							],
							"only the non-empty batch's rows are stored"
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "Lower.LoadApply.survivingQuery: empty batch (zero refused) runs w__ and executes OnceALoad changes"
		},
		box: "root Guarded's commit load on empty live, non-empty live, and empty stale batches on PostgreSQL 19",
		kept: [],
		kills: [
			{
				file: "compiler/test/lower/golden/load-guarded/guarded.ddl.sql",
				original:
					'WHERE EXISTS (SELECT 1 WHERE pg_catalog.cardinality(l__69) = 0 UNION ALL SELECT 1 FROM "__grizzle__Guarded".st__6hjkhngrhu3xxqcqjjg65sg2hhxfdgbgy3dy2bojmb7jy5g6idjq',
				replacement:
					'WHERE EXISTS (SELECT 1 FROM "__grizzle__Guarded".st__6hjkhngrhu3xxqcqjjg65sg2hhxfdgbgy3dy2bojmb7jy5g6idjq',
				why: "An apply function gated on settled staged rows alone skips w__ on an empty batch (rows: []), leaving Ended unwritten."
			}
		]
	}
)

const gateRoot = "GateLoad"

const gateConfig = Arr.join(
	[
		`import type * as gConfig from "@bjornpagen/grizzle"`,
		`export default {`,
		`  modules: ["gate.schema.ts"],`,
		`  planAdvice: "off",`,
		`  installer: "bootstrapSuperuser",`,
		`  retirements: []`,
		`} satisfies gConfig.Config`
	],
	"\n"
)

const gateSchema = Arr.join(
	[
		`import * as g from "@bjornpagen/grizzle/schema"`,
		`const Name = g.str.bytes(64)`,
		`const Label = g.refinement("Label", g.str.matchingWithin(g.regex("^[a-z]+$"), 8))`,
		`const Claim = g.relation("Claim", { run: Name }, (c) => [c.run])`,
		`const Audit = g.relation("Audit", { run: Name }, (a) => [a.run])`,
		`const Parent = g.relation("Parent", { id: Name }, (p) => [p.id])`,
		`const Child = g.relation("Child", { id: Name, parent: Name, label: Label }, (c) => [c.id])`,
		`const childParent = g.inclusion("childParent", g.hidden, g.on(Child, (c) => [c.parent]), g.on(Parent, (p) => [p.id]))`,
		`export const ${gateRoot} = g.schema("${gateRoot}", [Claim, Audit, Parent, Child], [childParent])`,
		`export const seed = g.updateProgram(`,
		`  "seed",`,
		`  ${gateRoot},`,
		`  g.call,`,
		`  g.transition(${gateRoot}).params({ claims: g.tuplesOf(Claim), parents: g.tuplesOf(Parent) }).changes((u, p) => [u.insert(Claim, p.claims), u.insert(Parent, p.parents)]),`,
		`  [],`,
		`  [],`,
		`  () => []`,
		`)`,
		`export const recordLoad = g.updateProgram(`,
		`  "recordLoad",`,
		`  ${gateRoot},`,
		`  g.load,`,
		`  g.transition(${gateRoot}).params({ run: Name, rows: g.tuplesOf(Child) }).changes((u, p) => [`,
		`    u.insert(Audit, (r) => r.atom(Claim, { run: p.run }).project({ run: p.run })),`,
		`    u.insert(Child, p.rows)`,
		`  ]),`,
		`  [],`,
		`  [],`,
		`  () => []`,
		`)`,
		`export const Loader = g.principal(`,
		`  "loader",`,
		`  ${gateRoot},`,
		`  [],`,
		`  [],`,
		`  [seed, recordLoad],`,
		`  [],`,
		`  [],`,
		`  [g.policy(Claim, g.allTuples), g.policy(Audit, g.allTuples), g.policy(Parent, g.allTuples), g.policy(Child, g.allTuples)],`,
		`  [],`,
		`  []`,
		`)`,
		`export const loaders = g.loginRole("loaders", ${gateRoot}, [Loader], 8, 10_000)`
	],
	"\n"
)

const gateApp = Arr.join(
	[
		`import { Effect } from "effect"`,
		`import pg from "pg"`,
		`import * as G from "@bjornpagen/grizzle/run"`,
		`import * as T from "./gate.schema.g.js"`,
		`const layer = G.NodeDb.layer({ login: T.loaders, deploymentId: "apply-gate", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } })`,
		`const run = (op) => Effect.runPromise(Effect.result(op.pipe(G.Deadline.within("60 seconds"), Effect.provide(layer))))`,
		`const who = G.principal(T.loaders.roles.loader, {})`,
		`const docTags = (r) => r._tag === "Success" && r.success.tag === "committed" ? r.success.documents.map((d) => d.tag === "Refused" ? "Refused:" + d.refusal._tag : d.tag) : [r._tag === "Success" ? "other" : r.failure._tag]`,
		`const seeded = await run(G.write(T.seed, { claims: [{ run: "empty" }, { run: "valid" }, { run: "prepass-refused" }, { run: "fk-refused" }, { run: "mixed" }], parents: [{ id: "p1" }] }, who))`,
		`const emptyRes = await run(G.load(T.recordLoad, { run: "empty" }, [{ rows: [] }], who))`,
		`const validRes = await run(G.load(T.recordLoad, { run: "valid" }, [{ rows: [{ id: "c1", parent: "p1", label: "ok" }] }], who))`,
		`const prepassRes = await run(G.load(T.recordLoad, { run: "prepass-refused" }, [{ rows: [{ id: "c2", parent: "p1", label: "BAD" }] }], who))`,
		`const fkRes = await run(G.load(T.recordLoad, { run: "fk-refused" }, [{ rows: [{ id: "c3", parent: "missing", label: "ok" }] }], who))`,
		`const mixedRes = await run(G.load(T.recordLoad, { run: "mixed" }, [{ rows: [{ id: "c4", parent: "p1", label: "BAD" }] }, { rows: [{ id: "c5", parent: "p1", label: "good" }] }], who))`,
		`const db = new pg.Client()`,
		`await db.connect()`,
		`const audits = (await db.query('SELECT run FROM "${gateRoot}"."Audit" ORDER BY run')).rows.map((r) => r.run)`,
		`const children = (await db.query('SELECT id, parent, label FROM "${gateRoot}"."Child" ORDER BY id')).rows`,
		`await db.end()`,
		`console.log(JSON.stringify({ seeded: seeded._tag, empty: docTags(emptyRes), valid: docTags(validRes), prepass: docTags(prepassRes), fk: docTags(fkRes), mixed: docTags(mixedRes), audits, children }))`
	],
	"\n"
)

const gateExpected: Printed = {
	seeded: "Success",
	empty: ["Applied"],
	valid: ["Applied"],
	prepass: ["Refused:DomainRefused"],
	fk: ["Refused:Refused"],
	mixed: ["Refused:DomainRefused", "Applied"],
	audits: ["empty", "mixed", "valid"],
	children: [
		{ id: "c1", parent: "p1", label: "ok" },
		{ id: "c5", parent: "p1", label: "good" }
	]
}

/**
 * End-to-end PG 19 verification of `Lower.LoadApply.survivingQuery` with a `OnceALoad` insert (`Audit`), a domain
 * prepass check (`Label`), and a loop FK law (`childParent`):
 * - empty batch (`rows: []`): `w__` runs -> `Audit` records `"empty"`;
 * - valid batch: `w__` runs -> `Audit` records `"valid"` and `Child` stores `"c1"`;
 * - all-refused by prepass (`label: "BAD"`): `w__` is skipped -> `Audit` does NOT record `"prepass-refused"`;
 * - all-refused by loop FK (`parent: "missing"`): `w__` is skipped -> `Audit` does NOT record `"fk-refused"`;
 * - mixed batch (doc 1 refused, doc 2 valid): `w__` runs -> `Audit` records `"mixed"` and `Child` stores `"c5"`.
 */
export const onceALoadRunsOnEmptyValidAndMixedBatchesAndSkipsWhenAllRefused = property.exhaust(
	finite((source) =>
		source.draw(element(["empty, valid, prepass-refused, fk-refused, and mixed load batches"]))
	),
	{
		needs: { db: Database.fresh(emptyDb), checkout: Checkout.dir },
		situations: [],
		check:
			({ db, checkout }) =>
			() =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const clone = yield* db
						yield* dropRoles(clone.member, clone.name, gateRoot)
						yield* Effect.scoped(
							Effect.gen(function* () {
								const fs = yield* FileSystem.FileSystem
								const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-apply-gate-" })
								yield* fs.writeFileString(`${dir}/grizzle.config.ts`, gateConfig)
								yield* fs.writeFileString(`${dir}/gate.schema.ts`, gateSchema)
								yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
								const cli = (argv: ReadonlyArray<string>) =>
									grizzle(checkoutRoot, dir, argv, clone.member, clone.name, asSuperuser)
								const generated = yield* cli(["generate", "grizzle.config.ts"])
								assert.equal(generated.status, 0, `generate: ${Arr.join(generated.lines, "; ")}`)
								const drafted = yield* cli(["migrate", "new", "grizzle.config.ts", "init"])
								assert.equal(drafted.status, 0, `migrate new: ${Arr.join(drafted.lines, "; ")}`)
								const applied = yield* cli(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
								assert.equal(applied.status, 0, `migrate: ${Arr.join(applied.lines, "; ")}`)
								const answered = yield* node(
									dir,
									gateApp,
									[],
									clone.member,
									clone.name,
									asSuperuser
								)
								assert.equal(answered.status, 0, `the app: ${Arr.join(answered.lines, "; ")}`)
								assert.deepEqual(
									printedJson(answered),
									jsonOf(gateExpected),
									"empty, valid, and mixed batches run w__ (writing Audit); all-refused prepass and FK batches skip w__"
								)
							})
						).pipe(Effect.ensuring(dropRoles(clone.member, clone.name, gateRoot)))
					})
				),
		oracle: {
			kind: "specification",
			name: "Lower.LoadApply.survivingQuery: runs w__ iff zero refused or >=1 settled staged row"
		},
		box: "generated g.load with OnceALoad Audit, domain prepass Label, and FK childParent across all 5 batch classes on PostgreSQL 19",
		kept: [],
		kills: []
	}
)
