/**
 * Per-written-key semijoin/antijoin disjointness (GZ0606) on stock PostgreSQL 19, end to end through
 * `grizzle migrate new`, `grizzle generate`, and the installed write function:
 *
 * - A two-branch `u.put` into `Head(doc, phase)` partitions mixed batches per written key (`doc`):
 *   branch 0 requires `antijoin(p.returned, { doc })` and puts `phase = 1`, branch 1 requires
 *   `semijoin(p.returned, { doc })` and puts `phase = 2`.
 * - Every drawn batch of keys across cleared-only, returned-only, overlapping (in both `cleared` and
 *   `returned`), untouched checking, and already-settled rows commits with zero `23505` and matches
 *   the JavaScript oracle exactly.
 * - Negative controls: flipping branch 0's `antijoin` to `semijoin` is refused at compile time with
 *   `GZ0606`, and mutating the installed PostgreSQL write function's `NOT EXISTS` to `EXISTS` raises
 *   SQLSTATE `23505` (primary key violation) on an overlapping key.
 *
 * Oracle: a second implementation, computing the expected `Head` rows in JavaScript over the drawn
 * seed and batch inputs.
 *
 * Features: cleared only, returned only, overlap in both, untouched checking, already settled.
 */

import * as g from "@bjornpagen/grizzle-schema"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { encodeInput } from "@bjornpagen/grizzle-schema/wire"
import { assert } from "@bjornpagen/testing/assert"
import { aimed, array, boolean, element, finite, type Gen, int } from "@bjornpagen/testing/gen"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Database, Template, type TemplateDatabase } from "@bjornpagen/testing/resources"
import { regex } from "arkregex"
import { Array as Arr, Effect, FileSystem, Option, Order, Stream, String as Str } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import {
	begin,
	client,
	projectOf,
	query,
	readRole,
	rowArraySql,
	rowParamSpec,
	stateOf,
	writeFunction
} from "#test/pg/cli/cli.fixtures.ts"
import { repoRoot } from "#test/support/files.ts"

/**
 * The CPU one template build of root PerKeyBranches's installation may take.
 *
 * @limitKind provisional
 * @owner the per-key branches test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of PerKeyBranches's migration DDL on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 60_000

const root = "PerKeyBranches"
const brokenRoot = "PerKeyOverlap"

const CREATE_ROLE = regex('^CREATE ROLE "([^"]+)"')
const SQL_FILE = regex("^\\d+\\.sql$")

/** Makes `CREATE ROLE` idempotent so standing cluster-wide roles never fail a template rebuild. */
const installable = (sql: string): string =>
	Arr.join(
		Arr.map(Str.split(sql, "\n"), (line) => {
			const role = CREATE_ROLE.exec(line)?.[1]
			return role === undefined
				? line
				: `DO $role$ BEGIN IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = '${role}') THEN ${line} END IF; END $role$;`
		}),
		"\n"
	)

/** Runs an ES module snippet in `dir` with an empty environment. */
const runNode = (dir: string, program: string, argv: ReadonlyArray<string>) =>
	Effect.scoped(
		Effect.gen(function* () {
			const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
			const handle = yield* spawner.spawn(
				ChildProcess.make(process.execPath, ["--input-type=module", "-e", program, "--", ...argv], {
					cwd: dir,
					extendEnv: false,
					env: {},
					stdin: "ignore"
				})
			)
			const [out, err, status] = yield* Effect.all(
				[
					handle.stdout.pipe(Stream.decodeText, Stream.mkString),
					handle.stderr.pipe(Stream.decodeText, Stream.mkString),
					handle.exitCode
				],
				{ concurrency: "unbounded" }
			)
			return {
				status: Number(status),
				lines: Arr.filter(Str.split(`${out}${err}`, "\n"), Str.isNonEmpty)
			}
		})
	)

/** The command line driver over pre-described `.desc` inputs, running the checkout's built compiler. */
const describedDriver = (checkoutRoot: string, descs: ReadonlyArray<string>): string =>
	Arr.join(
		[
			`import { readFileSync } from "node:fs"`,
			`import * as NodeServices from "@effect/platform-node/NodeServices"`,
			`import { Effect } from "effect"`,
			`import { decodeInput } from "${checkoutRoot}/packages/schema/src/wire.ts"`,
			`import { spawnEngine } from "${checkoutRoot}/packages/cli/src/engine.ts"`,
			`import { runCliWith } from "${checkoutRoot}/packages/cli/src/main.ts"`,
			`import { describedProject } from "${checkoutRoot}/packages/cli/src/project.ts"`,
			`const executable = "${checkoutRoot}/compiler/build/exec/grizzle-compile"`,
			`const described = [${Arr.join(
				Arr.map(descs, (d) => `"${d}"`),
				", "
			)}].map((file) => { const text = readFileSync(file, "utf8"); const decoded = decodeInput(text); if (decoded.kind !== "decoded") throw new Error(file + ": " + decoded.refusal.message); return { input: decoded.input, text } })`,
			`process.exitCode = await Effect.runPromise(runCliWith(process.argv.slice(1), process.cwd(), Effect.succeed(spawnEngine(executable, [])), (file) => describedProject(file, described)).pipe(Effect.provide(NodeServices.layer)))`
		],
		"\n"
	)

/** Describes the two-branch `Head` settle schema; when `samePolarity` is true both branches use semijoin. */
const perKeySchemaInput = (
	checkoutRoot: string,
	schemaName: string,
	samePolarity: boolean
): string => {
	const Docs = g.lockGroup("Docs", { doc: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)
	const Head = g.mutable(Docs, "Head", { doc: g.int8, phase: g.int2 }, (t) => [t.doc])
	const Settled = g.relationParam({ doc: g.int8 })
	const Layer = g.schema(schemaName, [Head], [Docs])
	const settle = g.updateProgram(
		"settle",
		Layer,
		g.call,
		g
			.transition(Layer)
			.params({ cleared: Settled, returned: Settled })
			.changes((u) => [
				u.put(Head, (r, p) => {
					const { doc } = r.vars({ c: p.cleared }).c
					return r
						.atom(p.cleared, { doc })
						.atom(Head, { doc, phase: g.int2.of(0n) })
						.select(
							samePolarity ? r.semijoin(p.returned, { doc }) : r.antijoin(p.returned, { doc })
						)
						.project({ doc, phase: g.int2.of(1n) })
				}),
				u.put(Head, (r, p) => {
					const { doc } = r.vars({ t: p.returned }).t
					return r
						.atom(p.returned, { doc })
						.atom(Head, { doc, phase: g.int2.of(0n) })
						.select(r.semijoin(p.returned, { doc }))
						.project({ doc, phase: g.int2.of(2n) })
				})
			]),
		[],
		[],
		() => []
	)
	const writer = g.principal(
		"writer",
		Layer,
		[],
		[],
		[settle],
		[],
		[],
		[g.policy(Head, g.allTuples)],
		[],
		[]
	)
	const laws_app = g.loginRole("laws_app", Layer, [writer], 4, 10_000)

	const described = descOf(checkoutRoot, [
		{ module: "per-key.schema.ts", export: "Layer", value: Layer },
		{ module: "per-key.schema.ts", export: "settle", value: settle },
		{ module: "per-key.schema.ts", export: "writer", value: writer },
		{ module: "per-key.schema.ts", export: "laws_app", value: laws_app }
	])
	assert.ok(described.kind === "described", "per-key branches schema describes cleanly")
	const first = Option.getOrElse(Arr.head(described.inputs), () => assert.fail("one input"))
	const encoded = encodeInput(first)
	return encoded.kind === "text" ? encoded.text : assert.fail(encoded.refusal.message)
}

/** Compiles PerKeyBranches once, returning its migration SQL files. */
const compilePerKey = Effect.gen(function* () {
	const fs = yield* FileSystem.FileSystem
	const { dir, descs } = yield* projectOf(repoRoot, [
		[root, perKeySchemaInput(repoRoot, root, false)]
	])
	yield* fs.writeFileString(
		`${dir}/grizzle.config.ts`,
		`export default { modules: ["${root}.schema.ts"], planAdvice: "on", installer: "bootstrapSuperuser", retirements: [] }\n`
	)
	const driver = describedDriver(repoRoot, descs)
	for (const argv of [
		["migrate", "new", "grizzle.config.ts", "init"],
		["generate", "grizzle.config.ts"]
	]) {
		const ran = yield* runNode(dir, driver, argv)
		assert.equal(ran.status, 0, `grizzle ${Arr.join(argv, " ")}: ${Arr.join(ran.lines, "; ")}`)
	}
	const initDir = `${dir}/migrations/${root}/1_init`
	const entries = yield* fs.readDirectory(initDir)
	const sqlFiles = Arr.sort(
		Arr.filter(entries, (name) => SQL_FILE.test(name)),
		Order.String
	)
	return yield* Effect.forEach(sqlFiles, (name) => fs.readFileString(`${initDir}/${name}`))
})

const perKeyTemplate = Template.database({
	declaredIn: import.meta,
	name: "per-key-branches",
	content: "PerKeyBranches installation with per-key semijoin/antijoin two-branch Head put",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: (target: TemplateDatabase) =>
		Effect.gen(function* () {
			const migrationSql = yield* compilePerKey
			const admin = yield* client(target.member, target.name)
			for (const sql of migrationSql) {
				yield* Effect.promise(() => admin.query(installable(sql)))
			}
		}).pipe(Effect.scoped, Effect.orDie)
})

type InitialState = "absent" | "checking" | "settled"

/** One document's initial table state and presence in the `cleared` and `returned` call parameters. */
interface DocCase {
	readonly doc: number
	readonly initial: InitialState
	readonly inCleared: boolean
	readonly inReturned: boolean
}

type Feature =
	| "cleared only"
	| "returned only"
	| "overlap in both"
	| "untouched checking"
	| "already settled"

const initialGen: Gen<InitialState> = element(["absent", "checking", "settled"] as const)

const docCaseGen: Gen<DocCase> = (s) => ({
	doc: s.draw(int(1, 24)),
	initial: s.draw(initialGen),
	inCleared: s.draw(boolean),
	inReturned: s.draw(boolean)
})

const dedupByDoc = (items: ReadonlyArray<DocCase>): ReadonlyArray<DocCase> => {
	const seen = new Set<number>()
	const out: Array<DocCase> = []
	for (const item of items) {
		if (!seen.has(item.doc)) {
			seen.add(item.doc)
			out.push(item)
		}
	}
	return out
}

const batchGen: Gen<ReadonlyArray<DocCase>> = (s) =>
	dedupByDoc(s.draw(array(docCaseGen, { min: 1, max: 12 })))

const aimedBatch = aimed<ReadonlyArray<DocCase>, Feature>(batchGen, {
	"cleared only": (s) => [
		{ doc: s.draw(int(1, 24)), initial: "checking", inCleared: true, inReturned: false }
	],
	"returned only": (s) => [
		{ doc: s.draw(int(1, 24)), initial: "checking", inCleared: false, inReturned: true }
	],
	"overlap in both": (s) => [
		{ doc: s.draw(int(1, 24)), initial: "checking", inCleared: true, inReturned: true }
	],
	"untouched checking": (s) => [
		{ doc: s.draw(int(1, 24)), initial: "checking", inCleared: false, inReturned: false }
	],
	"already settled": (s) => [
		{ doc: s.draw(int(1, 24)), initial: "settled", inCleared: true, inReturned: s.draw(boolean) }
	]
})

/** Pure JavaScript oracle for `settle(cleared, returned)` over the seeded `Head` rows. */
const oracleRows = (batch: ReadonlyArray<DocCase>): ReadonlyArray<string> =>
	Arr.flatMap(batch, (d) => {
		if (d.initial === "absent") {
			return []
		}
		if (d.initial === "settled") {
			return [`${d.doc}|1`]
		}
		if (d.inReturned) {
			return [`${d.doc}|2`]
		}
		if (d.inCleared) {
			return [`${d.doc}|1`]
		}
		return [`${d.doc}|0`]
	})

/**
 * Per-key semijoin/antijoin branches settle arbitrary mixed key batches (including keys present in
 * both `cleared` and `returned`) in one statement with zero `23505` conflicts and exact agreement
 * with the JavaScript oracle.
 */
export const perKeyDisjointBranchesSettleMixedBatchesWithoutConflict = property.explore(
	aimedBatch,
	{
		needs: { db: Database.fresh(perKeyTemplate) },
		check:
			({ db }, c: Case<Feature>) =>
			(batch: ReadonlyArray<DocCase>) =>
				Effect.scoped(
					Effect.gen(function* () {
						for (const d of batch) {
							if (d.initial === "checking" && d.inCleared && !d.inReturned) {
								c.note("cleared only")
							} else if (d.initial === "checking" && !d.inCleared && d.inReturned) {
								c.note("returned only")
							} else if (d.initial === "checking" && d.inCleared && d.inReturned) {
								c.note("overlap in both")
							} else if (d.initial === "checking" && !d.inCleared && !d.inReturned) {
								c.note("untouched checking")
							} else if (d.initial === "settled" && (d.inCleared || d.inReturned)) {
								c.note("already settled")
							}
						}

						const clone = yield* db
						const pg = yield* client(clone.member, clone.name)
						const fn = yield* writeFunction(pg, root)
						const spec = yield* rowParamSpec(pg, fn)
						const role = yield* readRole(pg, root)

						const seeded = Arr.flatMap(batch, (d) =>
							d.initial === "absent"
								? []
								: [`(${d.doc}::int8, ${d.initial === "checking" ? 0 : 1}::int2)`]
						)
						if (Arr.isReadonlyArrayNonEmpty(seeded)) {
							yield* query(
								pg,
								`INSERT INTO "${root}"."Head" ("doc", "phase") VALUES ${Arr.join(seeded, ", ")}`
							)
						}

						const clearedArg = rowArraySql(
							spec,
							Arr.flatMap(batch, (d) => (d.inCleared ? [{ doc: `${d.doc}::int8` }] : []))
						)
						const returnedArg = rowArraySql(
							spec,
							Arr.flatMap(batch, (d) => (d.inReturned ? [{ doc: `${d.doc}::int8` }] : []))
						)

						yield* begin(pg, role)
						yield* query(pg, `SELECT ${fn}(${clearedArg}, ${returnedArg})`)
						yield* query(pg, "COMMIT")

						const actual = yield* query(
							pg,
							`SELECT "doc", "phase" FROM "${root}"."Head" ORDER BY "doc"`
						)
						assertThat(
							actual,
							multisetOf(oracleRows(batch)),
							"each key settles in at most one branch with zero 23505"
						)
					})
				),
		oracle: {
			kind: "second-implementation",
			name: "JavaScript transition oracle over Head(doc, phase) for mixed cleared/returned batches"
		},
		kept: [],
		kills: []
	}
)

/**
 * Negative control and kill: flipping branch 0's `antijoin` to `semijoin` is refused `GZ0606` at
 * compile time, and flipping `NOT EXISTS` to `EXISTS` inside the installed PostgreSQL write function
 * causes an overlapping key to raise `23505` (primary key violation) from the write's replay check.
 */
export const flippingAntijoinToSemijoinIsRefusedAtCompileAndHits23505OnPostgres = property.exhaust(
	finite((source) => source.draw(element(["compile GZ0606 and runtime 23505 kill"] as const))),
	{
		needs: { db: Database.fresh(perKeyTemplate) },
		situations: [],
		check:
			({ db }) =>
			() =>
				Effect.scoped(
					Effect.gen(function* () {
						const { dir, descs } = yield* projectOf(repoRoot, [
							[brokenRoot, perKeySchemaInput(repoRoot, brokenRoot, true)]
						])
						const ran = yield* runNode(dir, describedDriver(repoRoot, descs), [
							"migrate",
							"new",
							"grizzle.config.ts",
							"init"
						])
						assert.ok(
							ran.status !== 0 &&
								Arr.some(
									ran.lines,
									(line) => Str.includes("GZ0606")(line) && Str.includes("may write one key")(line)
								),
							`expected GZ0606 refusal when both branches use semijoin, got: ${Arr.join(ran.lines, "; ")}`
						)

						const clone = yield* db
						const pg = yield* client(clone.member, clone.name)
						const fn = yield* writeFunction(pg, root)
						const spec = yield* rowParamSpec(pg, fn)
						const role = yield* readRole(pg, root)

						const pkeyIndexes = yield* query(
							pg,
							`SELECT i.relname FROM pg_catalog.pg_index x JOIN pg_catalog.pg_class i ON i.oid = x.indexrelid JOIN pg_catalog.pg_class t ON t.oid = x.indrelid JOIN pg_catalog.pg_namespace n ON n.oid = t.relnamespace WHERE n.nspname = '${root}' AND t.relname = 'Head' AND x.indisprimary`
						)
						const pkeyIndex = Option.getOrElse(Arr.head(pkeyIndexes), () =>
							assert.fail("installed Head primary key index")
						)
						const defs = yield* query(pg, `SELECT pg_catalog.pg_get_functiondef('${fn}'::regproc)`)
						const def = Option.getOrElse(Arr.head(defs), () =>
							assert.fail("installed write function definition")
						)
						assert.ok(
							Str.includes(`INDEX_SCAN(`)(def) &&
								Str.includes(`"${root}"."${pkeyIndex}"`)(def) &&
								!Str.includes(`SEQ_SCAN(`)(def),
							"write function plans keyed Index Scan on Head's primary key index with no Seq Scan"
						)
						assert.ok(
							Str.includes("WHERE NOT EXISTS (")(def),
							"branch 0 carries its per-key NOT EXISTS guard"
						)

						const mutatedDef = Str.replace("WHERE NOT EXISTS (", "WHERE EXISTS (")(def)
						yield* query(pg, `INSERT INTO "${root}"."Head" ("doc", "phase") VALUES (1, 0)`)
						yield* query(pg, "BEGIN")
						yield* query(pg, mutatedDef)
						yield* query(pg, `SET LOCAL ROLE "${role}"`)
						yield* query(pg, "SELECT set_config('grizzle_r.claims', '{}', true)")
						const overlapArg = rowArraySql(spec, [{ doc: "1::int8" }])
						const code = yield* stateOf(pg, `SELECT ${fn}(${overlapArg}, ${overlapArg})`)
						yield* query(pg, "ROLLBACK")
						assert.equal(
							code,
							"23505",
							"mutating NOT EXISTS to EXISTS hits the replay check with 23505 on an overlapping key"
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "GZ0606 compile refusal and PG19 replay-check 23505 kill"
		},
		box: "compile-time GZ0606 refusal and runtime PG19 23505 replay-check kill",
		kept: [],
		kills: []
	}
)
