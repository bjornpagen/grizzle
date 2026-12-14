/**
 * `grizzle migrate` (packages/cli/src/apply.ts), run as the command line runs it (bin.ts from the checkout, its
 * PostgreSQL environment naming a fresh database of stock PostgreSQL 19), over gate one's QTI project
 * (test/fixtures/next-gate) and the folders and snapshots grizzle generated for it (test/fixtures/apply: release a,
 * 254 files and its version 2 snapshot; release b, a restamp, its snapshot alone; the admin module's history
 * statements), in one sequence:
 *
 * - a fresh installation of a (no internals yet, so no lock): every file run whole, one receipt each numbered 0 to 253,
 *   generation 0 under a's contract, Ready under the snapshot's advice mode; and its repeat, a no-op;
 * - b's snapshot with its empty folder lost, as git keeps none: refused at once, the history untouched;
 * - b's folder (its restamp, given one no-op file of the test's so its receipt is numbered after a's) refused while a
 *   deployment leases a member no contract b accepts holds (GZ0918, naming it), and applied once only a lease the old
 *   contract still holds stands (generation 1, both contracts accepted, its receipt 254); its repeat a no-op;
 * - a repeat over a database the snapshot does not state (its advice mode and accepted contracts changed) refused,
 *   naming both, and a no-op once restored;
 * - a stored generation out of its numbering, and a committed file changed after it was applied, each refused.
 *
 * Oracle: the specification, apply.ts's JSDoc.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Stream, String as Str } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import * as Pg from "pg"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the apply test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "apply",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

/** The installation's root and its internals' schema, as the fixtures' generation names them. */
const root = "TimebackLists"
const internals = `"__grizzle__${root}"`

/** a's contract, b's, and the reader's member a's contract holds. */
const contractA = "5b7919af5b4d0289c10e3a6f60d3550c90235bd14be6870b54c91888f2136c64"
const contractB = "428cbefb6bee947978e1fab750ffd7d9fcd12035af45a7628193276b3ed5d134"
const readerA = "bd279f7cd861106c7c4f3bb8e98f1d435942a83f4d583ddb8eedbad9bbdb31fc"
const reader = `l__${root}__timeback_reader_app`

/** A member no contract holds. */
const stray = "00000000000000000000000000000000000000000000000000000000000000ff"

const config = (member: PgMember, database: string): Pg.ClientConfig => ({
	host: member.socket,
	port: member.port,
	user: bootstrapSuperuser(),
	database,
	types: { getTypeParser: () => (text: string) => text }
})

/** Each row's cells joined by `|`, of a statement run as the superuser on the database. */
const rows = (member: PgMember, database: string, sql: string) =>
	Effect.scoped(
		Effect.acquireRelease(
			Effect.promise(() => {
				const client = new Pg.Client(config(member, database))
				return client.connect().then(() => client)
			}),
			(client) => Effect.promise(() => client.end())
		).pipe(
			Effect.flatMap((client) =>
				Effect.promise(() => client.query({ text: sql, rowMode: "array" }))
			),
			Effect.map((result) =>
				Arr.map(result.rows, (row: ReadonlyArray<unknown>) =>
					Arr.join(
						Arr.map(row, (c) => String(c)),
						"|"
					)
				)
			)
		)
	)

/**
 * The roles an installation of the root creates, dropped where they stand (a role is the cluster's): what each owns or
 * is granted in the case's database dropped first, the one database they hold anything in.
 */
const dropRoles = (member: PgMember, database: string) =>
	Effect.flatMap(
		rows(
			member,
			database,
			`SELECT rolname FROM pg_catalog.pg_roles WHERE rolname LIKE '%${root}%'`
		),
		(roles) =>
			Effect.forEach(
				roles,
				(role) =>
					Effect.andThen(
						rows(member, database, `DROP OWNED BY "${role}" CASCADE`),
						rows(member, database, `DROP ROLE "${role}"`)
					),
				{ discard: true }
			)
	)

/** What one run of the command line answered: its exit status and every line it printed, out then err. */
interface Ran {
	readonly status: number
	readonly lines: ReadonlyArray<string>
}

/** A file's text written at `to`, a file of the case's own: the checkout's are read-only. */
const copied = Effect.fn("copied")(function* (from: string, to: string) {
	const fs = yield* FileSystem.FileSystem
	const text = yield* fs.readFileString(from)
	yield* fs.writeFileString(to, text)
})

/** The project a case migrates: gate one's configuration and schemas, and a's folder and snapshot committed. */
const projectAt = Effect.fn("projectAt")(function* (checkoutRoot: string, dir: string) {
	const fs = yield* FileSystem.FileSystem
	const gate = `${checkoutRoot}/test/fixtures/next-gate`
	yield* fs.copy(`${gate}/qti`, `${dir}/qti`)
	yield* copied(`${gate}/grizzle.config.ts`, `${dir}/grizzle.config.ts`)
	yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
	const history = yield* fs.readFileString(`${checkoutRoot}/test/fixtures/apply/history.json`)
	yield* fs.makeDirectory(`${dir}/admin`)
	yield* fs.writeFileString(
		`${dir}/admin/${root}.ts`,
		`export const admin = { format: "grizzle.admin", version: 1, root: "${root}", internals: "__grizzle__${root}", history: ${history} }\n`
	)
	const folders = `${dir}/migrations/${root}`
	yield* fs.makeDirectory(`${folders}/1_init`, { recursive: true })
	const sql = `${checkoutRoot}/test/fixtures/apply/a/sql`
	for (const file of yield* fs.readDirectory(sql)) {
		yield* copied(`${sql}/${file}`, `${folders}/1_init/${file}`)
	}
	yield* copied(`${checkoutRoot}/test/fixtures/apply/a/snapshot.json`, `${folders}/snapshot.json`)
	return folders
})

/**
 * `grizzle migrate grizzle.config.ts --lock-wait 2`, the checkout's bin.ts run by this process's own Node, in `dir`,
 * against the database: its environment exactly the member's PostgreSQL variables and nothing of the run's, so the case
 * runs alike from a shell, a unit or a worker.
 */
const migrate = (checkoutRoot: string, dir: string, member: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
			const handle = yield* spawner.spawn(
				ChildProcess.make(
					process.execPath,
					[
						`${checkoutRoot}/packages/cli/src/bin.ts`,
						"migrate",
						"grizzle.config.ts",
						"--lock-wait",
						"2"
					],
					{
						cwd: dir,
						extendEnv: false,
						env: {
							PGHOST: member.socket,
							PGPORT: String(member.port),
							PGUSER: bootstrapSuperuser(),
							PGDATABASE: database
						},
						stdin: "ignore"
					}
				)
			)
			const [out, err, status] = yield* Effect.all(
				[
					handle.stdout.pipe(Stream.decodeText, Stream.mkString),
					handle.stderr.pipe(Stream.decodeText, Stream.mkString),
					handle.exitCode
				],
				{ concurrency: "unbounded" }
			)
			const ran: Ran = {
				status: Number(status),
				lines: Arr.filter(Str.split(`${out}${err}`, "\n"), Str.isNonEmpty)
			}
			return ran
		})
	)

const sequence = (checkoutRoot: string, member: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-apply-" })
			const folders = yield* projectAt(checkoutRoot, dir)
			const q = (sql: string) => rows(member, database, sql)
			const holds = (sql: string, expected: ReadonlyArray<string>, what: string) =>
				Effect.map(q(sql), (got) => assert.deepEqual(got, [...expected], what))
			const m = migrate(checkoutRoot, dir, member, database)
			const a1 = `migrations/${root}/1_init`
			const b2 = `migrations/${root}/2_b`

			const fresh = yield* m
			assert.deepEqual([fresh.status, ...fresh.lines], [0, `${a1} applied`], "a fresh install")
			yield* holds(
				`SELECT count(*), min(ordinal), max(ordinal) FROM ${internals}.migration_history`,
				["254|0|253"],
				"one receipt a file, numbered from the history's first"
			)
			yield* holds(
				`SELECT ordinal, folder, encode(contract, 'hex') FROM ${internals}.generation ORDER BY ordinal`,
				[`0|1_init|${contractA}`],
				"generation 0 under a's contract"
			)
			yield* holds(
				`SELECT state, advice_mode FROM ${internals}.installation`,
				["ready|Off"],
				"Ready under the snapshot's advice mode"
			)
			const repeat = yield* m
			assert.deepEqual([repeat.status, ...repeat.lines], [0, `${a1} already applied`], "a repeat")

			yield* copied(
				`${checkoutRoot}/test/fixtures/apply/b/snapshot.json`,
				`${folders}/snapshot.json`
			)
			const lost = yield* m
			assert.equal(lost.status, 1, "a lost empty folder is refused")
			assert.ok(
				Arr.some(
					lost.lines,
					Str.startsWith(`migrations/${root} GZ0917 the committed snapshot names generation 1`)
				),
				`a lost empty folder is named: ${Arr.join(lost.lines, "; ")}`
			)
			yield* holds(`SELECT count(*) FROM ${internals}.generation`, ["1"], "nothing written")

			yield* fs.makeDirectory(`${folders}/2_b`)
			yield* fs.writeFileString(`${folders}/2_b/001.sql`, "SELECT 1;\n")
			yield* q(
				`INSERT INTO ${internals}.binding_lease VALUES ('dep-old', '${reader}', decode('${readerA}', 'hex')), ('dep-stray', '${reader}', decode('${stray}', 'hex'))`
			)
			const leased = yield* m
			assert.deepEqual(
				[leased.status, ...leased.lines],
				[
					1,
					`${a1} already applied`,
					`${b2} GZ0918 dep-stray still lease bindings no contract the folder accepts holds: each drains first`
				],
				"a lease no accepted contract admits"
			)
			yield* q(`DELETE FROM ${internals}.binding_lease WHERE deployment = 'dep-stray'`)
			const restamp = yield* m
			assert.deepEqual(
				[restamp.status, ...restamp.lines],
				[0, `${a1} already applied`, `${b2} applied`],
				"the restamp, beside a lease a's contract admits"
			)
			yield* holds(
				`SELECT ordinal, folder, encode(contract, 'hex') FROM ${internals}.generation ORDER BY ordinal`,
				[`0|1_init|${contractA}`, `1|2_b|${contractB}`],
				"generation 1 under b's contract"
			)
			yield* holds(
				`SELECT ordinal, file FROM ${internals}.migration_history WHERE folder = '2_b'`,
				["254|001.sql"],
				"a later folder's receipts numbered after every earlier one"
			)
			yield* holds(
				`SELECT encode(contract, 'hex') FROM ${internals}.accepted_contract ORDER BY 1`,
				[contractB, contractA],
				"b's accepted contracts"
			)
			const again = yield* m
			assert.deepEqual(
				[again.status, ...again.lines],
				[0, `${a1} already applied`, `${b2} already applied`],
				"the restamp's repeat"
			)

			yield* q(`UPDATE ${internals}.installation SET advice_mode = 'On'`)
			yield* q(
				`DELETE FROM ${internals}.accepted_contract WHERE contract = decode('${contractA}', 'hex')`
			)
			const unstated = yield* m
			assert.equal(unstated.status, 1, "a database the snapshot does not state is refused")
			assert.ok(
				Arr.some(
					unstated.lines,
					(line) =>
						Str.startsWith(`${b2} GZ0917 applied, but the database differs`)(line) &&
						Str.includes("the accepted contracts are")(line) &&
						Str.includes("the installation is ready under On, not ready under Off")(line)
				),
				`the differences are named: ${Arr.join(unstated.lines, "; ")}`
			)
			yield* q(`UPDATE ${internals}.installation SET advice_mode = 'Off'`)
			yield* q(`INSERT INTO ${internals}.accepted_contract VALUES (decode('${contractA}', 'hex'))`)
			const restored = yield* m
			assert.equal(restored.status, 0, "restored, a no-op")

			yield* q(
				`INSERT INTO ${internals}.generation VALUES (5, '9_stray', decode('${contractA}', 'hex'))`
			)
			const misnumbered = yield* m
			assert.deepEqual(
				[misnumbered.status, ...misnumbered.lines],
				[
					1,
					`${a1} GZ0917 the history's generations are not numbered 0 to 2 in order: the one in position 2 is numbered 5`
				],
				"a stored generation out of its numbering"
			)
			yield* q(`DELETE FROM ${internals}.generation WHERE ordinal = 5`)

			const first = yield* fs.readFileString(`${folders}/1_init/001.sql`)
			yield* fs.writeFileString(`${folders}/1_init/001.sql`, `${first}-- changed\n`)
			const changed = yield* m
			assert.deepEqual(
				[changed.status, ...changed.lines],
				[
					1,
					`${a1} GZ0917 applied with other files than it holds now: its 254 receipts are not its 254 files'`
				],
				"a committed file changed after it was applied"
			)
		})
	)

/** grizzle migrate applies, repeats and refuses as its contract states, on a fresh database of stock PostgreSQL 19. */
export const migrateAppliesEachFolderOnce = property.exhaust(
	finite((source) => source.draw(element(["gate one's a and its restamp b"]))),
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
						yield* dropRoles(clone.member, clone.name)
						yield* sequence(checkoutRoot, clone.member, clone.name).pipe(
							Effect.ensuring(dropRoles(clone.member, clone.name))
						)
					})
				),
		oracle: { kind: "specification", name: "apply.ts's JSDoc: grizzle migrate's contract" },
		box: "gate one's QTI installation on a fresh database: a fresh install, its repeat, a lost empty folder, a stray lease, a restamp and its repeat, a database the snapshot does not state, a misnumbered generation, a changed file",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/apply.ts",
				original: "\t\t\t\tif (BigInt(folders.length) !== stated.ordinal + 1n) {\n",
				replacement: "\t\t\t\tif (false) {\n",
				why: "A folder lost from the committed ones (git keeps no empty folder) is passed over: a database at a reads as already applied while the snapshot names b."
			},
			{
				file: "packages/cli/src/apply.ts",
				original: "\t\t\t\tString(first + n),\n",
				replacement: "\t\t\t\tString(n),\n",
				why: "Each folder numbers its receipts from 0, so a later folder's first receipt collides with the history's first (the history's ordinal is its key)."
			},
			{
				file: "packages/cli/src/apply.ts",
				original: "\t\t\t\t\tyield* holdsStated(db, root, h, at, stated, recorded.rows)\n",
				replacement: "",
				why: "A repeat passes a database whose accepted contracts and advice mode the snapshot does not state as applied."
			},
			{
				file: "packages/cli/src/apply.ts",
				original:
					"\t\t\t\t\tadmitted(login, hexOf(member)) ? Result.failVoid : Result.succeed(deployment)\n",
				replacement: "\t\t\t\t\tResult.failVoid\n",
				why: "A deployment leasing a member no accepted contract holds is left running under contracts that refuse it."
			}
		]
	}
)
