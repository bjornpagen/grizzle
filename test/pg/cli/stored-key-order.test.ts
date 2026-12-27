/**
 * Stored-relation maintenance (`Plan.Catalogue.maintenanceReady`) across every primary-key declaration order on stock
 * PostgreSQL 19:
 *
 * - All six permutations of a 3-attribute same-typed primary key `(a, b, c)` over `Active = Entry ▷ Blocked`
 *   (materialized as a stored table for its ordered limited read `dueActive`) are drafted, generated, and installed
 *   through the public CLI into one template database.
 * - Across generated sequences of `addEntry`, `updEntry`, `dropEntry`, `addBlock`, and `dropBlock` writes (including
 *   adversarial symmetric-key pairs where both a key `k` and its permutation exist, and live-row updates where
 *   `DeleteRemoved` must delete zero rows in `pg_stat_xact_user_tables`), stored `Active` must equal both its
 *   definition recomputed from scratch on PostgreSQL 19 and the independent JavaScript relational oracle after every
 *   write.
 * - A stored relation with a heterogeneous unsorted key `(k2: int4, k1: text)` (declared PK order `(k2, k1)` vs sorted
 *   heading order `(k1, k2)`) must draft, migrate, and maintain cleanly rather than failing type-checking inside
 *   `restrictTo`.
 *
 * Oracle: direct logical recomputation of `Entry ▷ Blocked` on PostgreSQL 19 and an independent JavaScript model.
 *
 * Features: perm ABC, perm ACB, perm BAC, perm BCA, perm CAB, perm CBA, symmetric-key removal, live-row update.
 */

import * as g from "@bjornpagen/grizzle-schema"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { encodeInput } from "@bjornpagen/grizzle-schema/wire"
import { assert, defined } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { aimed, array, element, finite, type Gen, int } from "@bjornpagen/testing/gen"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Database, Template, type TemplateDatabase } from "@bjornpagen/testing/resources"
import { regex } from "arkregex"
import { Array as Arr, Effect, FileSystem, Option, Order, Stream, String as Str } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import type * as Pg from "pg"
import {
	asSuperuser,
	begin,
	client,
	dropRoles,
	grizzle,
	projectOf,
	query,
	readRole,
	rowArraySql,
	rowParamSpec,
	rows
} from "#test/pg/cli/cli.fixtures.ts"
import { repoRoot } from "#test/support/files.ts"

/**
 * The CPU one template build of all six 3-attribute key-permutation installations may take.
 *
 * @limitKind provisional
 * @owner the stored-relation key-order test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of six small key-permutation schemas on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 120_000

/**
 * The CPU one empty-database template build may take for the heterogeneous key-order test.
 *
 * @limitKind provisional
 * @owner the stored-relation key-order test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const emptyBudgetMillis = 30_000

type KeyAttr = "a" | "b" | "c"
type PermName = "ABC" | "ACB" | "BAC" | "BCA" | "CAB" | "CBA"

interface PermSpec {
	readonly name: PermName
	readonly order: readonly [KeyAttr, KeyAttr, KeyAttr]
	readonly root: string
}

const perms: ReadonlyArray<PermSpec> = [
	{ name: "ABC", order: ["a", "b", "c"], root: "KeyPermABC" },
	{ name: "ACB", order: ["a", "c", "b"], root: "KeyPermACB" },
	{ name: "BAC", order: ["b", "a", "c"], root: "KeyPermBAC" },
	{ name: "BCA", order: ["b", "c", "a"], root: "KeyPermBCA" },
	{ name: "CAB", order: ["c", "a", "b"], root: "KeyPermCAB" },
	{ name: "CBA", order: ["c", "b", "a"], root: "KeyPermCBA" }
]

const permByName = (name: PermName): PermSpec =>
	defined(
		Arr.findFirst(perms, (p) => p.name === name).pipe(Option.getOrUndefined),
		`permutation ${name}`
	)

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

/** The CLI driver over pre-described `.desc` inputs using the checkout's built compiler. */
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

/** Describes one installation `perm.root` whose stored relation `Active` declares PK in `perm.order`. */
const permSchemaInput = (checkoutRoot: string, perm: PermSpec): string => {
	const [k0, k1, k2] = perm.order
	const Keys = g.lockGroup(
		"Keys",
		{ a: g.int4, b: g.int4, c: g.int4 },
		g.anyFirstInsert,
		g.keyed,
		g.kept
	)
	const Entry = g.mutable(
		Keys,
		"Entry",
		{ a: g.int4, b: g.int4, c: g.int4, payload: g.int4 },
		(t) => [t.a, t.b, t.c]
	)
	const Blocked = g.mutable(Keys, "Blocked", { a: g.int4, b: g.int4, c: g.int4 }, (t) => [
		t.a,
		t.b,
		t.c
	])
	const Active = g.derivedRelationKeyed(
		"Active",
		(r) => {
			const { a, b, c, payload } = r.vars({ e: Entry }).e
			return r
				.atom(Entry, { a, b, c, payload })
				.select(r.antijoin(Blocked, { a, b, c }))
				.project({ a, b, c, payload })
		},
		(t) => [t[k0], t[k1], t[k2]]
	)
	const Layer = g.schema(perm.root, [Entry, Blocked, Active], [Keys])
	const dueActive = g
		.query("dueActive", Layer)
		.rule((r) => {
			const { x } = r.vars({ x: Active })
			return r
				.atom(Active, { a: x.a, b: x.b, c: x.c, payload: x.payload })
				.project({ a: x.a, b: x.b, c: x.c, payload: x.payload })
		})
		.orderBy((h) => [g.asc(h.payload), g.asc(h.a), g.asc(h.b), g.asc(h.c)])
		.take(10)
	const addEntry = g.updateProgram(
		"addEntry",
		Layer,
		g.call,
		g
			.transition(Layer)
			.params({ rows: g.tuplesOf(Entry) })
			.changes((u, p) => [u.insert(Entry, p.rows)]),
		[],
		[],
		() => []
	)
	const updEntry = g.updateProgram(
		"updEntry",
		Layer,
		g.call,
		g
			.transition(Layer)
			.params({ rows: g.tuplesOf(Entry) })
			.changes((u, p) => [u.update(Entry, p.rows)]),
		[],
		[],
		() => []
	)
	const dropEntry = g.updateProgram(
		"dropEntry",
		Layer,
		g.call,
		g
			.transition(Layer)
			.params({ keys: g.keysOf(Entry) })
			.changes((u, p) => [u.delete(Entry, p.keys)]),
		[],
		[],
		() => []
	)
	const addBlock = g.updateProgram(
		"addBlock",
		Layer,
		g.call,
		g
			.transition(Layer)
			.params({ rows: g.tuplesOf(Blocked) })
			.changes((u, p) => [u.insert(Blocked, p.rows)]),
		[],
		[],
		() => []
	)
	const dropBlock = g.updateProgram(
		"dropBlock",
		Layer,
		g.call,
		g
			.transition(Layer)
			.params({ keys: g.keysOf(Blocked) })
			.changes((u, p) => [u.delete(Blocked, p.keys)]),
		[],
		[],
		() => []
	)
	const worker = g.principal(
		"worker",
		Layer,
		[],
		[dueActive],
		[addEntry, updEntry, dropEntry, addBlock, dropBlock],
		[],
		[],
		[g.policy(Entry, g.allTuples), g.policy(Blocked, g.allTuples), g.policy(Active, g.allTuples)],
		[],
		[]
	)
	const app = g.loginRole("app", Layer, [worker], 4, 10_000)
	const mod = `${perm.root}.schema.ts`
	const described = descOf(checkoutRoot, [
		{ module: mod, export: perm.root, value: Layer },
		{ module: mod, export: "Keys", value: Keys },
		{ module: mod, export: "Entry", value: Entry },
		{ module: mod, export: "Blocked", value: Blocked },
		{ module: mod, export: "Active", value: Active },
		{ module: mod, export: "dueActive", value: dueActive },
		{ module: mod, export: "addEntry", value: addEntry },
		{ module: mod, export: "updEntry", value: updEntry },
		{ module: mod, export: "dropEntry", value: dropEntry },
		{ module: mod, export: "addBlock", value: addBlock },
		{ module: mod, export: "dropBlock", value: dropBlock },
		{ module: mod, export: "worker", value: worker },
		{ module: mod, export: "app", value: app }
	])
	assert.ok(
		described.kind === "described",
		`${perm.root} describes cleanly: ${
			described.kind === "refused"
				? Arr.join(
						Arr.map(described.refusals, (r) => `${r.code} ${r.message}`),
						"; "
					)
				: ""
		}`
	)
	const first = Option.getOrElse(Arr.head(described.inputs), () => assert.fail("one input"))
	const encoded = encodeInput(first)
	return encoded.kind === "text" ? encoded.text : assert.fail(encoded.refusal.message)
}

/** Compiles one permutation schema via the CLI and returns its ordered migration SQL texts. */
const compilePerm = (perm: PermSpec) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const { dir, descs } = yield* projectOf(repoRoot, [
			[perm.root, permSchemaInput(repoRoot, perm)]
		])
		yield* fs.writeFileString(
			`${dir}/grizzle.config.ts`,
			`export default { modules: ["${perm.root}.schema.ts"], planAdvice: "on", installer: "bootstrapSuperuser", retirements: [] }\n`
		)
		const driver = describedDriver(repoRoot, descs)
		for (const argv of [
			["migrate", "new", "grizzle.config.ts", "init"],
			["generate", "grizzle.config.ts"]
		]) {
			const ran = yield* runNode(dir, driver, argv)
			assert.equal(
				ran.status,
				0,
				`${perm.root} grizzle ${Arr.join(argv, " ")}: ${Arr.join(ran.lines, "; ")}`
			)
		}
		const initDir = `${dir}/migrations/${perm.root}/1_init`
		const entries = yield* fs.readDirectory(initDir)
		const sqlFiles = Arr.sort(
			Arr.filter(entries, (name) => SQL_FILE.test(name)),
			Order.String
		)
		return yield* Effect.forEach(sqlFiles, (name) => fs.readFileString(`${initDir}/${name}`))
	})

const keyPermTemplate = Template.database({
	declaredIn: import.meta,
	name: "stored-key-order",
	content: "all six 3-attribute key-order permutations of Active = Entry antijoin Blocked",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: (target: TemplateDatabase) =>
		Effect.gen(function* () {
			const admin = yield* client(target.member, target.name)
			for (const perm of perms) {
				const migrationSql = yield* compilePerm(perm)
				for (const sql of migrationSql) {
					yield* Effect.promise(() => admin.query(installable(sql)))
				}
				const stored = yield* query(
					admin,
					`SELECT tablename FROM pg_catalog.pg_tables WHERE schemaname = '${perm.root}' AND tablename = 'Active'`
				)
				assert.deepEqual(stored, ["Active"], `${perm.root}.Active is materialized as a table`)
			}
		}).pipe(Effect.scoped, Effect.orDie)
})

const empty = Template.database({
	declaredIn: import.meta,
	name: "stored-key-order-het",
	content: "an empty database for the heterogeneous key-order test",
	from: Template.cluster,
	budget: emptyBudgetMillis,
	build: () => Effect.void
})

type WriteKind = "addEntry" | "updEntry" | "dropEntry" | "addBlock" | "dropBlock"

interface WriteStep {
	readonly kind: WriteKind
	readonly a: number
	readonly b: number
	readonly c: number
	readonly payload: number
}

interface PermWorkload {
	readonly perm: PermName
	readonly steps: ReadonlyArray<WriteStep>
}

type Feature =
	| "perm ABC"
	| "perm ACB"
	| "perm BAC"
	| "perm BCA"
	| "perm CAB"
	| "perm CBA"
	| "symmetric-key removal"
	| "live-row update"

const permNameGen: Gen<PermName> = element(["ABC", "ACB", "BAC", "BCA", "CAB", "CBA"] as const)
const writeKindGen: Gen<WriteKind> = element([
	"addEntry",
	"updEntry",
	"dropEntry",
	"addBlock",
	"dropBlock"
] as const)

const stepGen: Gen<WriteStep> = (s) => ({
	kind: s.draw(writeKindGen),
	a: s.draw(int(1, 3)),
	b: s.draw(int(1, 3)),
	c: s.draw(int(1, 3)),
	payload: s.draw(int(1, 9))
})

const workloadGen: Gen<PermWorkload> = (s) => ({
	perm: s.draw(permNameGen),
	steps: s.draw(array(stepGen, { min: 2, max: 10 }))
})

/** Adversarial workload inserting `(1,2,3)` and all its non-identity permutations, then removing `(1,2,3)`. */
const symmetricRemovalSteps = (viaBlock: boolean): ReadonlyArray<WriteStep> => [
	{ kind: "addEntry", a: 1, b: 2, c: 3, payload: 1 },
	{ kind: "addEntry", a: 1, b: 3, c: 2, payload: 2 },
	{ kind: "addEntry", a: 2, b: 1, c: 3, payload: 3 },
	{ kind: "addEntry", a: 2, b: 3, c: 1, payload: 4 },
	{ kind: "addEntry", a: 3, b: 1, c: 2, payload: 5 },
	{ kind: "addEntry", a: 3, b: 2, c: 1, payload: 6 },
	{ kind: viaBlock ? "addBlock" : "dropEntry", a: 1, b: 2, c: 3, payload: 1 }
]

const aimedWorkload = aimed<PermWorkload, Feature>(workloadGen, {
	"perm ABC": (s) => ({
		perm: "ABC",
		steps: symmetricRemovalSteps(s.draw(element([false, true])))
	}),
	"perm ACB": (s) => ({
		perm: "ACB",
		steps: symmetricRemovalSteps(s.draw(element([false, true])))
	}),
	"perm BAC": (s) => ({
		perm: "BAC",
		steps: symmetricRemovalSteps(s.draw(element([false, true])))
	}),
	"perm BCA": (s) => ({
		perm: "BCA",
		steps: symmetricRemovalSteps(s.draw(element([false, true])))
	}),
	"perm CAB": (s) => ({
		perm: "CAB",
		steps: symmetricRemovalSteps(s.draw(element([false, true])))
	}),
	"perm CBA": (s) => ({
		perm: "CBA",
		steps: symmetricRemovalSteps(s.draw(element([false, true])))
	}),
	"symmetric-key removal": (s) => ({
		perm: s.draw(element(["ACB", "BAC", "BCA", "CAB", "CBA"] as const)),
		steps: symmetricRemovalSteps(s.draw(element([false, true])))
	}),
	"live-row update": (s) => ({
		perm: s.draw(element(["ACB", "BAC", "BCA", "CAB", "CBA"] as const)),
		steps: [
			{ kind: "addEntry", a: 1, b: 2, c: 3, payload: 1 },
			{ kind: "updEntry", a: 1, b: 2, c: 3, payload: 7 }
		]
	})
})

/** Looks up the installed write function matching `dmlMarker` inside `root`'s internals schema. */
const writeFnOf = (pg: Pg.Client, root: string, dmlMarker: string) =>
	Effect.map(
		query(
			pg,
			`SELECT format('%I.%I', n.nspname, p.proname) FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname LIKE '%${root}' AND n.nspname <> '${root}' AND position('pg_current_xact_id' in p.prosrc) > 0 AND position('${dmlMarker}' in p.prosrc) > 0`
		),
		(found) => defined(Arr.head(found).pipe(Option.getOrUndefined), `${root}: ${dmlMarker}`)
	)

const keyOf = (a: number, b: number, c: number): string => `${a}|${b}|${c}`

const hasSymmetricRemoval = (steps: ReadonlyArray<WriteStep>): boolean => {
	const present = new Set<string>()
	for (const s of steps) {
		const k = keyOf(s.a, s.b, s.c)
		if (s.kind === "addEntry") {
			present.add(k)
		} else if ((s.kind === "dropEntry" || s.kind === "addBlock") && present.has(k)) {
			const distinct = s.a !== s.b || s.b !== s.c
			const hasSibling = Arr.some(
				[
					keyOf(s.a, s.c, s.b),
					keyOf(s.b, s.a, s.c),
					keyOf(s.b, s.c, s.a),
					keyOf(s.c, s.a, s.b),
					keyOf(s.c, s.b, s.a)
				],
				(other) => other !== k && present.has(other)
			)
			if (distinct && hasSibling) {
				return true
			}
		}
	}
	return false
}

/**
 * Across all six permutations of a 3-attribute same-typed primary key `(a, b, c)`, every generated
 * write sequence keeps stored `Active` identical to `Entry ▷ Blocked` recomputed from scratch and
 * to the JavaScript model, and updating a live unblocked row deletes zero rows from `Active`.
 */
export const storedRelationMaintenanceHoldsAcrossAllKeyPermutations = property.explore(
	aimedWorkload,
	{
		needs: { db: Database.fresh(keyPermTemplate) },
		check:
			({ db }, c: Case<Feature>) =>
			(workload: PermWorkload) =>
				Effect.scoped(
					Effect.gen(function* () {
						c.note(`perm ${workload.perm}`)
						if (hasSymmetricRemoval(workload.steps)) {
							c.note("symmetric-key removal")
						}
						const spec = permByName(workload.perm)
						const clone = yield* db
						const pg = yield* client(clone.member, clone.name)
						const role = yield* readRole(pg, spec.root)
						const fns = {
							addEntry: yield* writeFnOf(pg, spec.root, `INSERT INTO "${spec.root}"."Entry"`),
							updEntry: yield* writeFnOf(pg, spec.root, `UPDATE "${spec.root}"."Entry"`),
							dropEntry: yield* writeFnOf(pg, spec.root, `DELETE FROM "${spec.root}"."Entry"`),
							addBlock: yield* writeFnOf(pg, spec.root, `INSERT INTO "${spec.root}"."Blocked"`),
							dropBlock: yield* writeFnOf(pg, spec.root, `DELETE FROM "${spec.root}"."Blocked"`)
						} as const
						const specs = {
							addEntry: yield* rowParamSpec(pg, fns.addEntry),
							updEntry: yield* rowParamSpec(pg, fns.updEntry),
							dropEntry: yield* rowParamSpec(pg, fns.dropEntry),
							addBlock: yield* rowParamSpec(pg, fns.addBlock),
							dropBlock: yield* rowParamSpec(pg, fns.dropBlock)
						} as const

						const entries = new Map<string, number>()
						const blocked = new Set<string>()

						for (const step of workload.steps) {
							const k = keyOf(step.a, step.b, step.c)
							let valid = false
							let checkZeroDelete = false
							if (step.kind === "addEntry") {
								const prev = entries.get(k)
								if (prev === undefined || prev === step.payload) {
									valid = true
									entries.set(k, step.payload)
								}
							} else if (step.kind === "updEntry") {
								if (entries.has(k)) {
									valid = true
									checkZeroDelete = !blocked.has(k)
									entries.set(k, step.payload)
									if (checkZeroDelete) {
										c.note("live-row update")
									}
								}
							} else if (step.kind === "dropEntry") {
								if (entries.has(k)) {
									valid = true
									entries.delete(k)
								}
							} else if (step.kind === "addBlock") {
								valid = true
								blocked.add(k)
							} else {
								if (blocked.has(k)) {
									valid = true
									blocked.delete(k)
								}
							}
							if (!valid) {
								continue
							}

							const row =
								step.kind === "addEntry" || step.kind === "updEntry"
									? {
											a: `${step.a}::int4`,
											b: `${step.b}::int4`,
											c: `${step.c}::int4`,
											payload: `${step.payload}::int4`
										}
									: { a: `${step.a}::int4`, b: `${step.b}::int4`, c: `${step.c}::int4` }
							const arg = rowArraySql(specs[step.kind], [row])

							yield* begin(pg, role)
							let beforeDeletes = "0"
							if (checkZeroDelete) {
								const beforeRows = yield* query(
									pg,
									`SELECT pg_catalog.pg_stat_get_xact_tuples_deleted('"${spec.root}"."Active"'::regclass)`
								)
								beforeDeletes = defined(
									Arr.head(beforeRows).pipe(Option.getOrUndefined),
									"xact tuples deleted before"
								)
							}
							yield* query(pg, `SELECT ${fns[step.kind]}(${arg})`)
							let afterDeletes = "0"
							if (checkZeroDelete) {
								const afterRows = yield* query(
									pg,
									`SELECT pg_catalog.pg_stat_get_xact_tuples_deleted('"${spec.root}"."Active"'::regclass)`
								)
								afterDeletes = defined(
									Arr.head(afterRows).pipe(Option.getOrUndefined),
									"xact tuples deleted after"
								)
							}
							yield* query(pg, "COMMIT")

							if (checkZeroDelete) {
								assert.equal(
									BigInt(afterDeletes) - BigInt(beforeDeletes),
									0n,
									`${spec.root} updEntry on live (${step.a},${step.b},${step.c}) must not delete from Active`
								)
							}

							const storedRows = yield* query(
								pg,
								`SELECT "a", "b", "c", "payload" FROM "${spec.root}"."Active"`
							)
							const definitionRows = yield* query(
								pg,
								`SELECT e."a", e."b", e."c", e."payload" FROM "${spec.root}"."Entry" e WHERE NOT EXISTS (SELECT 1 FROM "${spec.root}"."Blocked" bl WHERE bl."a" = e."a" AND bl."b" = e."b" AND bl."c" = e."c")`
							)
							const jsOracleRows = Arr.flatMap(Array.from(entries.entries()), ([ek, payload]) =>
								blocked.has(ek) ? [] : [`${ek}|${payload}`]
							)
							assertThat(
								storedRows,
								multisetOf(definitionRows),
								`${spec.root} stored Active matches recomputed definition after ${step.kind}(${step.a},${step.b},${step.c})`
							)
							assertThat(
								storedRows,
								multisetOf(jsOracleRows),
								`${spec.root} stored Active matches JS oracle after ${step.kind}(${step.a},${step.b},${step.c})`
							)
						}
					})
				),
		oracle: {
			kind: "second-implementation",
			name: "Entry antijoin Blocked recomputed on PostgreSQL 19 and JavaScript relational model"
		},
		kept: [],
		kills: []
	}
)

const hetRoot = "HetKeyOrder"

const hetConfigText = `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["het-key.schema.ts"],
	planAdvice: "on",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
`

const hetSchemaText = `import * as g from "@bjornpagen/grizzle/schema"

const Label = g.str.bytes(32)
const HetGroup = g.lockGroup("Het", { k2: g.int4, k1: Label }, g.anyFirstInsert, g.keyed, g.kept)

export const HetEntry = g.mutable(
	HetGroup,
	"HetEntry",
	{ k1: Label, k2: g.int4, payload: g.int4 },
	(t) => [t.k2, t.k1]
)

export const HetBlocked = g.mutable(
	HetGroup,
	"HetBlocked",
	{ k1: Label, k2: g.int4 },
	(t) => [t.k2, t.k1]
)

export const HetActive = g.derivedRelationKeyed(
	"HetActive",
	(r) => {
		const { k1, k2, payload } = r.vars({ e: HetEntry }).e
		return r
			.atom(HetEntry, { k1, k2, payload })
			.select(r.antijoin(HetBlocked, { k1, k2 }))
			.project({ k1, k2, payload })
	},
	(t) => [t.k2, t.k1]
)

export const HetKeyOrder = g.schema("HetKeyOrder", [HetEntry, HetBlocked, HetActive], [HetGroup])

export const dueHetActive = g
	.query("dueHetActive", HetKeyOrder)
	.rule((r) => {
		const { x } = r.vars({ x: HetActive })
		return r
			.atom(HetActive, { k1: x.k1, k2: x.k2, payload: x.payload })
			.project({ k1: x.k1, k2: x.k2, payload: x.payload })
	})
	.orderBy((h) => [g.asc(h.payload), g.asc(h.k2), g.asc(h.k1)])
	.take(10)

export const addHetEntry = g.updateProgram(
	"addHetEntry",
	HetKeyOrder,
	g.call,
	g
		.transition(HetKeyOrder)
		.params({ rows: g.tuplesOf(HetEntry) })
		.changes((u, p) => [u.insert(HetEntry, p.rows)]),
	[],
	[],
	() => []
)

export const dropHetEntry = g.updateProgram(
	"dropHetEntry",
	HetKeyOrder,
	g.call,
	g
		.transition(HetKeyOrder)
		.params({ keys: g.keysOf(HetEntry) })
		.changes((u, p) => [u.delete(HetEntry, p.keys)]),
	[],
	[],
	() => []
)

export const addHetBlock = g.updateProgram(
	"addHetBlock",
	HetKeyOrder,
	g.call,
	g
		.transition(HetKeyOrder)
		.params({ rows: g.tuplesOf(HetBlocked) })
		.changes((u, p) => [u.insert(HetBlocked, p.rows)]),
	[],
	[],
	() => []
)

const allRels = [HetEntry, HetBlocked, HetActive] as const

export const het_worker = g.principal(
	"het_worker",
	HetKeyOrder,
	[],
	[dueHetActive],
	[addHetEntry, dropHetEntry, addHetBlock],
	[],
	[],
	allRels.map((rel) => g.policy(rel, g.allTuples)),
	[],
	[]
)

export const het_app = g.loginRole("het_app", HetKeyOrder, [het_worker], 4, 10_000)
`

/**
 * A stored derived relation whose heterogeneous primary key `(k2: int4, k1: text)` is declared in
 * non-alphabetical order compiles, migrates, and maintains accurately on PostgreSQL 19.
 */
export const heterogeneousUnsortedKeyStoredRelationMaintainsCleanly = property.exhaust(
	finite((source) => source.draw(element(["het-unsorted-key"] as const))),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [],
		check:
			({ db, checkout }) =>
			() =>
				Effect.scoped(
					Effect.gen(function* () {
						const clone = yield* db
						const checkoutRoot = yield* checkout
						const fs = yield* FileSystem.FileSystem
						const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-het-key-" })
						yield* fs.writeFileString(`${dir}/grizzle.config.ts`, hetConfigText)
						yield* fs.writeFileString(`${dir}/het-key.schema.ts`, hetSchemaText)
						yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
						yield* Effect.addFinalizer(() =>
							dropRoles(clone.member, clone.name, hetRoot).pipe(Effect.orDie)
						)
						const run = (argv: ReadonlyArray<string>) =>
							grizzle(checkoutRoot, dir, argv, clone.member, clone.name, asSuperuser)
						const drafted = yield* run(["migrate", "new", "grizzle.config.ts", "init"])
						assert.deepEqual(
							[drafted.status, ...drafted.lines],
							[0, `migrations/${hetRoot}/1_init`],
							"heterogeneous unsorted key stored relation drafts cleanly"
						)
						const generated = yield* run(["generate", "grizzle.config.ts"])
						assert.equal(generated.status, 0, `generate: ${Arr.join(generated.lines, "; ")}`)
						const applied = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
						assert.deepEqual(
							[applied.status, ...applied.lines],
							[0, `migrations/${hetRoot}/1_init applied`],
							"heterogeneous unsorted key migration applies"
						)
						const storedTables = yield* rows(
							clone.member,
							clone.name,
							`SELECT tablename FROM pg_catalog.pg_tables WHERE schemaname = '${hetRoot}' AND tablename = 'HetActive'`
						)
						assert.deepEqual(storedTables, ["HetActive"], "HetActive is materialized as a table")

						const pg = yield* client(clone.member, clone.name)
						const role = yield* readRole(pg, hetRoot)
						const addFn = yield* writeFnOf(pg, hetRoot, `INSERT INTO "${hetRoot}"."HetEntry"`)
						const dropFn = yield* writeFnOf(pg, hetRoot, `DELETE FROM "${hetRoot}"."HetEntry"`)
						const blockFn = yield* writeFnOf(pg, hetRoot, `INSERT INTO "${hetRoot}"."HetBlocked"`)
						const addSpec = yield* rowParamSpec(pg, addFn)
						const dropSpec = yield* rowParamSpec(pg, dropFn)
						const blockSpec = yield* rowParamSpec(pg, blockFn)

						yield* begin(pg, role)
						yield* query(
							pg,
							`SELECT ${addFn}(${rowArraySql(addSpec, [
								{ k1: "'alpha'::text", k2: "1::int4", payload: "10::int4" },
								{ k1: "'beta'::text", k2: "2::int4", payload: "20::int4" }
							])})`
						)
						yield* query(pg, "COMMIT")
						assertThat(
							yield* query(pg, `SELECT "k1", "k2", "payload" FROM "${hetRoot}"."HetActive"`),
							multisetOf(["alpha|1|10", "beta|2|20"]),
							"HetActive holds both inserted rows"
						)

						yield* begin(pg, role)
						yield* query(
							pg,
							`SELECT ${blockFn}(${rowArraySql(blockSpec, [{ k1: "'alpha'::text", k2: "1::int4" }])})`
						)
						yield* query(pg, "COMMIT")
						assertThat(
							yield* query(pg, `SELECT "k1", "k2", "payload" FROM "${hetRoot}"."HetActive"`),
							multisetOf(["beta|2|20"]),
							"HetActive removes only the blocked row"
						)

						yield* begin(pg, role)
						yield* query(
							pg,
							`SELECT ${dropFn}(${rowArraySql(dropSpec, [{ k1: "'beta'::text", k2: "2::int4" }])})`
						)
						yield* query(pg, "COMMIT")
						assert.deepEqual(
							yield* query(pg, `SELECT "k1", "k2", "payload" FROM "${hetRoot}"."HetActive"`),
							[],
							"HetActive is empty after deleting remaining entry"
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "HetActive = HetEntry antijoin HetBlocked under declared PK (k2 int4, k1 text)"
		},
		box: "one heterogeneous unsorted-key stored relation drafted, generated, migrated, and written on PostgreSQL 19",
		kept: [],
		kills: []
	}
)
