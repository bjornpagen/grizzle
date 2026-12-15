/**
 * A law a migration adds is held over the rows the database already holds, run as the command line runs it (the
 * checkout's bin over the engine the Idris gate built, a fresh database of stock PostgreSQL 19, as the bootstrap
 * superuser), over the checks fixture (test/fixtures/next-checks: qti-pie's pulls and subjects, each owner's count an
 * accumulator). Its first generation lacks the law `PullDone_tests_held` (a closed pull's stated tests are its pull's
 * stored count), which no FOREIGN KEY checks; its second adds it. A write's commit probe holds such a law over the rows
 * the write moves, so the rows written before the law are held by the folder that adds it (Lower.LawCheck, one
 * anti-join per law, Ddl.Alter CheckLaw):
 *
 * 1. the folder adding the law checks that law alone, never the laws the committed generation already held, and its
 *    check, run over every store of three keys (343: each key without a pull, or with a pull of 0 or 1 tests, open or
 *    closed stating 0 or 1), refuses (23514) exactly the stores where a closed pull states other tests than its pull holds;
 * 2. a stored row breaking it refuses the migration, naming the law (23514), and the history stays at the first
 *    generation;
 * 3. the row repaired, the same folder migrates.
 *
 * Oracle: the specification, Migrate.Draft's new laws and Lower.LawCheck.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Option, String as Str } from "effect"
import * as Pg from "pg"
import { asSuperuser, copied, dropRoles, grizzle, rows } from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the law migration test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "law-migration",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "CheckPulls"
const law = "PullDone_tests_held"

/** The law's declaration in the fixture's schema, which the first generation leaves out. */
const declared = `		g.inclusion(
			"PullDone_tests_held",
			g.hidden,
			g.on(PullDone, (d) => [d.store, d.source, d.tests]),
			g.on(Pull, (p) => [p.store, p.source, p.tests])
		),
`

/** A key of Pull and PullDone, its store and source. */
const keys: ReadonlyArray<readonly [string, number]> = [
	["s", 1],
	["s", 2],
	["t", 1]
]

/** What one key holds: no pull, or a pull of `tests` and a closed pull stating `done` tests or none. */
type Held =
	| { readonly kind: "none" }
	| {
			readonly kind: "pull"
			readonly tests: number
			readonly done: { readonly kind: "open" } | { readonly kind: "closed"; readonly tests: number }
	  }

const heldAt: ReadonlyArray<Held> = [
	{ kind: "none" },
	...Arr.flatMap([0, 1], (tests): ReadonlyArray<Held> => [
		{ kind: "pull", tests, done: { kind: "open" } },
		{ kind: "pull", tests, done: { kind: "closed", tests: 0 } },
		{ kind: "pull", tests, done: { kind: "closed", tests: 1 } }
	])
]

/** Every store of the three keys: each key's 7 states, 343 stores. */
const stores: ReadonlyArray<ReadonlyArray<Held>> = Arr.flatMap(heldAt, (a) =>
	Arr.flatMap(heldAt, (b) => Arr.map(heldAt, (c) => [a, b, c]))
)

/** A store as text: each key's pull's tests and its closed pull's, or `-`. */
const shown = (store: ReadonlyArray<Held>): string =>
	Arr.join(
		Arr.map(store, (h) =>
			h.kind === "none"
				? "-"
				: `${String(h.tests)}/${h.done.kind === "open" ? "open" : String(h.done.tests)}`
		),
		" "
	)

/** The model: the law breaks where a closed pull states other tests than its pull holds. */
const breaks = (store: ReadonlyArray<Held>): boolean =>
	Arr.some(store, (h) => h.kind === "pull" && h.done.kind === "closed" && h.done.tests !== h.tests)

/** A store's rows, as the statements writing them. */
const writes = (store: ReadonlyArray<Held>): ReadonlyArray<string> =>
	Arr.flatMap(Arr.zip(keys, store), ([[s, n], h]: readonly [readonly [string, number], Held]) =>
		h.kind === "none"
			? []
			: [
					`INSERT INTO "Checks"."Pull" (kind, registry, source, store, tests) VALUES (0, decode(repeat('ab', 32), 'hex'), ${String(n)}, '${s}', ${String(h.tests)})`,
					...(h.done.kind === "closed"
						? [
								`INSERT INTO "Checks"."PullDone" (refused, source, store, tests) VALUES (0, ${String(n)}, '${s}', ${String(h.done.tests)})`
							]
						: [])
				]
	)

/**
 * The drafted check run over every store in a transaction rolled back: the SQLSTATE it ends with (23514 refused, or
 * none), one session, so a store is the session's own and nothing of it is ever committed.
 */
const verdicts = (member: PgMember, database: string, check: string) =>
	Effect.acquireUseRelease(
		Effect.promise(() => {
			const client = new Pg.Client({
				host: member.socket,
				port: member.port,
				user: bootstrapSuperuser(),
				database
			})
			return client.connect().then(() => client)
		}),
		(client) =>
			Effect.forEach(stores, (store) =>
				Effect.promise(() =>
					Arr.reduce(
						[
							`BEGIN`,
							`DELETE FROM "Checks"."PullDone"`,
							`DELETE FROM "Checks"."Pull"`,
							...writes(store)
						],
						Promise.resolve(),
						(before, sql) => before.then(() => client.query(sql)).then(() => undefined)
					)
						.then(() => client.query(check))
						.then(
							() => "none",
							(e: unknown) => (e instanceof Pg.DatabaseError ? String(e.code) : "no server error")
						)
						.then((state) => client.query("ROLLBACK").then(() => ({ store, state })))
				)
			),
		(client) => Effect.promise(() => client.end())
	)

const sequence = (checkoutRoot: string, member: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-law-" })
			const fixture = `${checkoutRoot}/test/fixtures/next-checks`
			yield* fs.makeDirectory(`${dir}/checks`)
			yield* copied(`${fixture}/grizzle.config.ts`, `${dir}/grizzle.config.ts`)
			yield* copied(`${fixture}/checks/CheckPulls.schema.ts`, `${dir}/checks/CheckPulls.schema.ts`)
			const full = yield* fs.readFileString(`${fixture}/checks/Checks.schema.ts`)
			assert.ok(Str.includes(declared)(full), "the fixture declares the law as this test states it")
			yield* fs.writeFileString(`${dir}/checks/Checks.schema.ts`, Str.replace(declared, "")(full))
			yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
			const q = (sql: string) => rows(member, database, sql)
			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
			const ok = (argv: ReadonlyArray<string>) =>
				Effect.map(run(argv), (r) =>
					assert.equal(r.status, 0, `${Arr.join(argv, " ")}: ${Arr.join(r.lines, "; ")}`)
				)
			const migrate = ["migrate", "grizzle.config.ts", "--lock-wait", "2"]
			yield* ok(["generate", "grizzle.config.ts"])
			yield* ok(["migrate", "new", "grizzle.config.ts", "init"])
			yield* ok(migrate)

			yield* q(
				`INSERT INTO "Checks"."Pull" (kind, registry, source, store, tests) VALUES (0, decode(repeat('ab', 32), 'hex'), 1, 's', 0)`
			)
			yield* q(
				`INSERT INTO "Checks"."PullDone" (refused, source, store, tests) VALUES (0, 1, 's', 5)`
			)

			yield* fs.writeFileString(`${dir}/checks/Checks.schema.ts`, full)
			yield* ok(["generate", "grizzle.config.ts"])
			yield* ok(["migrate", "new", "grizzle.config.ts", "law"])
			const folders = yield* fs.readDirectory(`${dir}/migrations/${root}`)
			const folder = Option.getOrElse(Arr.findFirst(folders, Str.startsWith("2_")), () =>
				assert.fail("migrate new wrote the law's folder")
			)
			const files = Arr.filter(
				yield* fs.readDirectory(`${dir}/migrations/${root}/${folder}`),
				Str.endsWith(".sql")
			)
			const texts = yield* Effect.forEach(files, (f) =>
				fs.readFileString(`${dir}/migrations/${root}/${folder}/${f}`)
			)
			const checks = Arr.filter(texts, Str.startsWith("DO "))
			assert.equal(checks.length, 1, `one law checked: ${Arr.join(checks, "\n")}`)
			assert.ok(
				Arr.every(checks, Str.includes(law)),
				`the check names the law: ${Arr.join(checks, "\n")}`
			)

			const judged = yield* verdicts(member, database, checks[0] ?? "")
			for (const { store, state } of judged) {
				assert.equal(state, breaks(store) ? "23514" : "none", `the check over ${shown(store)}`)
			}

			const refused = yield* run(migrate)
			assert.ok(
				refused.status !== 0 &&
					Arr.some(refused.lines, Str.includes("23514")) &&
					Arr.some(refused.lines, Str.includes(law)),
				`a stored row breaking the law refuses the migration: ${String(refused.status)} ${Arr.join(refused.lines, "; ")}`
			)
			const generations = () => q(`SELECT count(*) FROM "__grizzle__${root}".generation`)
			assert.deepEqual(
				yield* generations(),
				["1"],
				"the refused folder leaves the first generation"
			)

			yield* q(`UPDATE "Checks"."PullDone" SET tests = 0`)
			yield* ok(migrate)
			assert.deepEqual(yield* generations(), ["2"], "the repaired rows migrate")
		})
	)

export const aMigrationHoldsTheLawsItAddsOverStoredRows = property.exhaust(
	finite(() => "law"),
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
						const drop = dropRoles(clone.member, clone.name, root)
						yield* drop
						yield* sequence(checkoutRoot, clone.member, clone.name).pipe(Effect.ensuring(drop))
					})
				),
		oracle: {
			kind: "specification",
			name: "Migrate.Draft's new laws, each held by Lower.LawCheck over stored rows"
		},
		box: "the checks fixture's PullDone_tests_held added over a stored row breaking it, then repaired, on a fresh database",
		kept: [],
		kills: []
	}
)
