/**
 * GRADE's cases through the public command line, owned by the lanes that build it: three installations, qti, metis
 * and analytics, each its own consumer of the packed grizzle (test/e2e/consumer/grade-<key>-a, and -b for its next
 * version), generated, drafted and migrated by `grizzle` into ONE PostgreSQL 19 database, and their programs called as
 * the applications call them. Every case runs the real CLI and reads the database it left; until the CLI answers, a
 * case is red with the CLI's own output. The ambiguous root is a fresh qti install into a database whose v1 qti history
 * stands uncrossed (two roots of key qti); the lost response is a committed migrate run again; the populated collision
 * has qti crossed (the crossing's own case is cross-populated) and metis installed fresh beside it.
 */

import { DevtoolFailure } from "@bjornpagen/devtools/devtool"
import { writeJson } from "@bjornpagen/grizzle-text/json"
import { regex } from "arkregex"
import { Array as Arr, Effect, Fiber, FileSystem, String as Str } from "effect"
import {
	answerOf,
	basePhases,
	type Consumer,
	exec,
	fail,
	generate,
	grizzle,
	installConsumer,
	migrationWritten,
	oneLine,
	type Services,
	succeed
} from "#test/e2e/harness.ts"
import { type Context, type GradeCase, type Owner } from "#test/grade/cases.ts"
import { crossAll, crossingCases } from "#test/grade/crossing.ts"
import { withV1 } from "#test/grade/mechanics.ts"
import { scalar, session, show, timed } from "#test/grade/pg.ts"

/** The three installation keys (GRZ-2349) and their two versions, each a train of its own. */
const keys = ["qti", "metis", "analytics"] as const
type Key = (typeof keys)[number]
type Version = "a" | "b"

/** How long `grizzle migrate` may wait on its installation's migration lock (the harness's derived bound). */
const lockWait = "30"

const dirOf = (ctx: Context, key: Key, v: Version): string => `${ctx.run.dir}/consumer-${key}-${v}`
const consumer = (ctx: Context, key: Key, v: Version, database: string): Consumer => ({
	dir: dirOf(ctx, key, v),
	database
})
const databaseOf = (ctx: Context, tag: string): string => `grizzle_grade_${ctx.run.key}_${tag}`

/** The consumer templates of `key` at `v`: A's files, then B's over them; qti's schema is CONSUMER-QTI's fixture. */
const templatesOf = (ctx: Context, key: Key, v: Version): ReadonlyArray<string> => [
	...(key === "qti" ? [`${ctx.run.repo}/test/fixtures/consumers/qti`] : []),
	`${ctx.run.repo}/test/e2e/consumer/grade-${key}-a`,
	...(v === "b" ? [`${ctx.run.repo}/test/e2e/consumer/grade-${key}-b`] : [])
]

/** `grizzle migrate grizzle.config.ts --lock-wait 30` in `c`, with its exit and output. */
const migrateRan = (ctx: Context, phase: string, c: Consumer) =>
	grizzle(ctx.run, phase, c, ["migrate", "grizzle.config.ts", "--lock-wait", lockWait])

const migrateOk = (ctx: Context, phase: string, c: Consumer) =>
	Effect.filterOrElse(
		migrateRan(ctx, phase, c),
		(r) => r.exit === 0,
		(r) =>
			fail(
				`grizzle migrate in ${c.dir} ended ${r.exit}: ${Str.slice(0, 400)(oneLine(`${r.stderr}\n${r.stdout}`))}`
			)
	)

/** A typed refusal's code as the command line prints it. */
const gzCode = regex("GZ\\d{3,4}")

/** Requires `grizzle migrate` in `c` to be refused (exit 1) with a typed GZ code, answering the code. */
const migrateRefused = (ctx: Context, phase: string, c: Consumer, what: string) =>
	Effect.flatMap(migrateRan(ctx, phase, c), (r) => {
		const text = `${r.stderr}\n${r.stdout}`
		const code = gzCode.exec(text)
		return r.exit === 1 && code !== null
			? Effect.succeed(`${what} refused ${code[0]}`)
			: fail(
					`${what} should be refused (exit 1, a GZ code); it ended ${r.exit}: ${Str.slice(0, 300)(oneLine(text))}`
				)
	})

const freshDb = (ctx: Context, phase: string, database: string) =>
	Effect.gen(function* () {
		yield* succeed(ctx.run, phase, { side: "repository" }, "dropdb", [
			"-h",
			ctx.server.socket,
			"--if-exists",
			"--force",
			database
		])
		yield* succeed(ctx.run, phase, { side: "repository" }, "createdb", [
			"-h",
			ctx.server.socket,
			database
		])
	})

const dropDb = (ctx: Context, phase: string, database: string) =>
	Effect.ignore(
		exec(ctx.run, phase, { side: "repository" }, "dropdb", [
			"-h",
			ctx.server.socket,
			"--if-exists",
			"--force",
			database
		])
	)

/** A fresh database of the case's own for `body`, dropped after. */
const withDb = <A>(
	ctx: Context,
	phase: string,
	tag: string,
	body: (database: string) => Effect.Effect<A, DevtoolFailure, Services>
) => {
	const database = databaseOf(ctx, tag)
	return Effect.flatMap(freshDb(ctx, phase, database), () => body(database)).pipe(
		Effect.ensuring(dropDb(ctx, phase, database))
	)
}

/** Superuser rows of `database`. */
const query = (ctx: Context, database: string, text: string, values: ReadonlyArray<unknown>) =>
	Effect.scoped(
		Effect.gen(function* () {
			const s = yield* session(ctx.server, database, ctx.server.superuser)
			return yield* s.rows(text, values)
		})
	)

/**
 * One installation's catalog and private state as text: its schemas (key_<level>), their relations and columns, and
 * its __grizzle_<key> tables' rows, so two reads compare equal exactly when nothing of the installation moved.
 */
const installationState = (ctx: Context, database: string, key: Key) =>
	Effect.gen(function* () {
		const catalog = yield* query(
			ctx,
			database,
			`SELECT coalesce(string_agg(format('%s.%s.%s:%s', n.nspname, c.relname, a.attname, format_type(a.atttypid, a.atttypmod)), ',' ORDER BY 1), '')
			 FROM pg_namespace n JOIN pg_class c ON c.relnamespace = n.oid JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0
			 WHERE starts_with(n.nspname, $1) OR n.nspname = $2`,
			[`${key}_`, `__grizzle_${key}`]
		)
		const history = yield* query(
			ctx,
			database,
			"SELECT CASE WHEN to_regclass($1) IS NULL THEN 'none' ELSE 'present' END",
			[`__grizzle_${key}.migration_history`]
		)
		const historyRows =
			scalar(history) === "present"
				? yield* query(
						ctx,
						database,
						`SELECT string_agg(xmin::text || ':' || h::text, '|' ORDER BY h::text) FROM __grizzle_${key}.migration_history h`,
						[]
					)
				: [["none"]]
		const rows = scalar(historyRows)
		return `${scalar(catalog)}#${rows}`
	})

/** The installation rows of `key`: its declared key, state and history length, or what is missing. */
const installed = (ctx: Context, database: string, key: Key) =>
	Effect.gen(function* () {
		const thereRows = yield* query(ctx, database, "SELECT to_regclass($1) IS NOT NULL", [
			`__grizzle_${key}.installation`
		])
		const there = scalar(thereRows)
		if (there !== "true") {
			return yield* fail(`no __grizzle_${key}.installation in ${database}`)
		}
		const row = yield* query(
			ctx,
			database,
			`SELECT i.key, i.state, (SELECT count(*) FROM __grizzle_${key}.migration_history) FROM __grizzle_${key}.installation i`,
			[]
		)
		const [k, state, history] = row[0] ?? []
		return k === key && state === "serving"
			? Number(history)
			: yield* fail(`__grizzle_${key}.installation is ${show(row)}, not key ${key} serving`)
	})

/** Migrates every key at version A into `database`. */
const allAtA = (ctx: Context, phase: string, database: string) =>
	Effect.forEach(keys, (k) => migrateOk(ctx, phase, consumer(ctx, k, "a", database)), {
		discard: true
	})

/** The files under `dir`, by their path inside it, with their text: a draft's `before`. */
const migrationFiles = (dir: string) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const io = (e: { readonly message: string }) => DevtoolFailure.make({ detail: e.message })
		const entries = yield* fs.readDirectory(dir, { recursive: true }).pipe(Effect.mapError(io))
		const files: Array<readonly [string, string]> = []
		for (const entry of [...entries].sort()) {
			const info = yield* fs.stat(`${dir}/${entry}`).pipe(Effect.mapError(io))
			if (info.type === "File") {
				files.push([
					entry,
					yield* fs.readFileString(`${dir}/${entry}`).pipe(Effect.mapError(io))
				] as const)
			}
		}
		return files
	})

/** A consumer program's command, its JSON answer. */
const program = (ctx: Context, phase: string, c: Consumer, args: ReadonlyArray<string>) =>
	Effect.flatMap(
		succeed(ctx.run, phase, { side: "consumer", ...c }, "node", ["main.ts", ...args]),
		(ran) => answerOf(ran, args[0] ?? "")
	)

const cli = (
	name: string,
	owner: Owner,
	needs: ReadonlyArray<string>,
	body: Effect.Effect<string, DevtoolFailure, Services>
): GradeCase => ({ name, owner, setup: false, needs, body })

/** Every key's consumer installed, generated and drafted at both versions: the CLI's setup cases. */
const setupCases = (ctx: Context): ReadonlyArray<GradeCase> => [
	...Arr.map(basePhases(ctx.run, `${process.platform}-${process.arch}`), (p): GradeCase => ({
		...p,
		owner: "C-MAIN+NEXT-TOOLS"
	})),
	...Arr.flatMap(keys, (k) =>
		Arr.flatMap(["a", "b"] as const, (v): ReadonlyArray<GradeCase> => [
			{
				name: `install-${k}-${v}`,
				owner: "C-MAIN+NEXT-TOOLS",
				setup: true,
				needs: ["pack"],
				body: installConsumer(
					ctx.run,
					`install-${k}-${v}`,
					consumer(ctx, k, v, "postgres"),
					templatesOf(ctx, k, v)
				)
			},
			{
				name: `generate-${k}-${v}`,
				owner: "C-MAIN+NEXT-TOOLS",
				setup: false,
				needs: [`install-${k}-${v}`, ...(v === "b" ? [`drafted-${k}-a`] : [])],
				body: generate(ctx.run, `generate-${k}-${v}`, consumer(ctx, k, v, "postgres"))
			},
			{
				name: `drafted-${k}-${v}`,
				owner: "C-MAIN+NEXT-TOOLS",
				setup: false,
				needs: [`generate-${k}-${v}`],
				body: Effect.gen(function* () {
					const c = consumer(ctx, k, v, "postgres")
					if (v === "b") {
						yield* succeed(ctx.run, `drafted-${k}-b`, { side: "repository" }, "cp", [
							"-a",
							`${dirOf(ctx, k, "a")}/migrations`,
							`${c.dir}/`
						])
					}
					const before = v === "a" ? [] : yield* migrationFiles(`${c.dir}/migrations`)
					const written = yield* migrationWritten(
						ctx.run,
						`drafted-${k}-${v}`,
						c,
						v === "a" ? "init" : "next",
						before
					)
					return written.detail
				})
			}
		])
	)
]

const readyNeeds = (versions: ReadonlyArray<Version>): ReadonlyArray<string> =>
	Arr.flatMap(keys, (k) => Arr.map(versions, (v) => `drafted-${k}-${v}`))

/** The eight previous/next vectors: each key at A or B, every combination, from all three at A. */
const vectors: ReadonlyArray<ReadonlyArray<Key>> = Arr.map([0, 1, 2, 3, 4, 5, 6, 7], (bits) =>
	Arr.filter(keys, (_, i) => (bits & (1 << i)) !== 0)
)

/** metis mid-migration: its history held exclusively by another transaction. */
const metisMidMigration = "LOCK TABLE __grizzle_metis.migration_history IN ACCESS EXCLUSIVE MODE"

/** An object metis's next version would create, already standing, made by no history. */
const foreignSitting = "CREATE SCHEMA metis_sitting; CREATE TABLE metis_sitting.seat(x int)"

/** Metadata-only drift: metis's recorded contract no longer the one its history holds. */
const metisContractDrift = "UPDATE __grizzle_metis.installation SET contract = '\\x00'"

export const nextCases = (ctx: Context): ReadonlyArray<GradeCase> => [
	...setupCases(ctx),
	cli(
		"three-installations-one-database",
		"C-MAIN+NEXT-TOOLS",
		readyNeeds(["a"]),
		withDb(ctx, "three-installations-one-database", "three", (db) =>
			Effect.gen(function* () {
				const [, ms] = yield* timed(allAtA(ctx, "three-installations-one-database", db))
				const histories = yield* Effect.forEach(keys, (k) => installed(ctx, db, k))
				const schemas = yield* query(
					ctx,
					db,
					"SELECT nspname FROM pg_namespace WHERE nspname !~ '^(pg_|information_schema|public)' ORDER BY 1",
					[]
				)
				const names = Arr.map(schemas, (r) => String(r[0]))
				const stray = Arr.filter(
					names,
					(n) => !Arr.some(keys, (k) => Str.startsWith(`${k}_`)(n) || n === `__grizzle_${k}`)
				)
				return Arr.isArrayNonEmpty(stray)
					? yield* fail(`schemas outside the three keys' names: ${Arr.join(stray, ", ")}`)
					: `three installs in ${ms} ms, each serving with ${Arr.join(Arr.map(histories, String), "/")} history rows; ${names.length} schemas, all key_<level> or __grizzle_<key>`
			})
		)
	),
	cli(
		"cross-installation-reads-refused",
		"C-MAIN+NEXT-TOOLS",
		readyNeeds(["a"]),
		withDb(ctx, "cross-installation-reads-refused", "xread", (db) =>
			Effect.gen(function* () {
				yield* allAtA(ctx, "cross-installation-reads-refused", db)
				const logins = {
					qti: "timeback_reader_app",
					metis: "metis_app",
					analytics: "analytics_app"
				} as const
				const results = yield* Effect.forEach(keys, (k) =>
					Effect.gen(function* () {
						const login = yield* query(
							ctx,
							db,
							"SELECT rolname FROM pg_roles WHERE rolcanlogin AND rolname LIKE '%' || $1 ORDER BY length(rolname) LIMIT 1",
							[logins[k]]
						)
						if (!Arr.isReadonlyArrayNonEmpty(login)) {
							return yield* fail(`no login role of ${k} ending ${logins[k]}`)
						}
						const role = scalar(login)
						const others = yield* query(
							ctx,
							db,
							`SELECT format('%I.%I', schemaname, tablename) FROM pg_tables
							 WHERE (schemaname LIKE '%\\_%' OR starts_with(schemaname, '__grizzle_'))
							   AND NOT (starts_with(schemaname, $1) OR schemaname = $2) AND schemaname <> 'information_schema' AND NOT starts_with(schemaname, 'pg_')`,
							[`${k}_`, `__grizzle_${k}`]
						)
						const opened = yield* Effect.scoped(
							Effect.gen(function* () {
								const s = yield* session(ctx.server, db, role)
								const open: Array<string> = []
								for (const [t] of others) {
									const r = yield* s.run(`SELECT 1 FROM ${String(t)} LIMIT 1`, [])
									if (!(r.tag === "Refused" && r.code === "42501")) {
										open.push(String(t))
									}
								}
								return open
							})
						)
						return Arr.isArrayNonEmpty(opened)
							? yield* fail(
									`${role} of ${k} reads another installation's ${Arr.join(opened, ", ")}`
								)
							: `${k}: ${others.length} other tables refused 42501`
					})
				)
				return Arr.join(results, "; ")
			})
		)
	),
	cli(
		"roles-and-replication-reviewed",
		"C-MAIN+NEXT-TOOLS",
		readyNeeds(["a"]),
		withDb(ctx, "roles-and-replication-reviewed", "roles", (db) =>
			Effect.gen(function* () {
				yield* allAtA(ctx, "roles-and-replication-reviewed", db)
				const privileged = yield* query(
					ctx,
					db,
					`SELECT DISTINCT r.rolname FROM pg_roles r JOIN information_schema.role_table_grants g ON g.grantee = r.rolname
					 WHERE (r.rolsuper OR r.rolreplication OR r.rolbypassrls OR r.rolcreaterole OR r.rolcreatedb) AND r.rolname <> current_user`,
					[]
				)
				const publicRows = yield* query(
					ctx,
					db,
					"SELECT count(*) FROM information_schema.role_table_grants WHERE grantee = 'PUBLIC' AND table_schema !~ '^(pg_|information_schema)'",
					[]
				)
				const publicGrants = scalar(publicRows)
				const shared = yield* query(
					ctx,
					db,
					`SELECT DISTINCT a.grantee FROM information_schema.role_table_grants a JOIN information_schema.role_table_grants b USING (grantee)
					 WHERE split_part(a.table_schema, '_', 1) <> split_part(b.table_schema, '_', 1)
					   AND a.table_schema !~ '^(pg_|information_schema)' AND b.table_schema !~ '^(pg_|information_schema)'
					   AND a.grantee <> current_user`,
					[]
				)
				const cascadeRows = yield* query(
					ctx,
					db,
					"SELECT count(*) FROM pg_constraint WHERE contype = 'f' AND confdeltype = 'c'",
					[]
				)
				const cascades = scalar(cascadeRows)
				const publicationRows = yield* query(ctx, db, "SELECT count(*) FROM pg_publication", [])
				const publications = scalar(publicationRows)
				const problems = [
					...(Arr.isReadonlyArrayNonEmpty(privileged)
						? [`roles with cluster privileges: ${show(privileged)}`]
						: []),
					...(publicGrants !== "0" ? [`${publicGrants} PUBLIC grants`] : []),
					...(Arr.isReadonlyArrayNonEmpty(shared)
						? [`roles granted across installations: ${show(shared)}`]
						: []),
					...(cascades !== "0" ? [`${cascades} ON DELETE CASCADE foreign keys`] : [])
				]
				return Arr.isArrayNonEmpty(problems)
					? yield* fail(Arr.join(problems, "; "))
					: `no installation role with a cluster privilege, no PUBLIC grant, no role granted across installations, no CASCADE key, ${publications} publications`
			})
		)
	),
	cli(
		"version-vectors",
		"GENERATIONS",
		readyNeeds(["a", "b"]),
		Effect.map(
			Effect.forEach(vectors, (moved, i) =>
				withDb(ctx, "version-vectors", `vec${i}`, (db) =>
					Effect.gen(function* () {
						yield* allAtA(ctx, "version-vectors", db)
						const before = yield* Effect.forEach(keys, (k) => installationState(ctx, db, k))
						const [, ms] = yield* timed(
							Effect.forEach(
								moved,
								(k) => migrateOk(ctx, "version-vectors", consumer(ctx, k, "b", db)),
								{
									discard: true
								}
							)
						)
						const after = yield* Effect.forEach(keys, (k) => installationState(ctx, db, k))
						const wrong = Arr.filter(keys, (k, j) =>
							moved.includes(k) ? before[j] === after[j] : before[j] !== after[j]
						)
						const vector = Arr.join(
							Arr.map(keys, (k) => `${k}=${moved.includes(k) ? "next" : "prev"}`),
							","
						)
						return Arr.isArrayNonEmpty(wrong)
							? yield* fail(
									`vector ${vector}: ${Arr.join(wrong, ", ")} moved when it should not, or stood when it should have`
								)
							: `${vector} ${ms} ms`
					})
				)
			),
			(lines) => `all 8 vectors, each train moved alone: ${Arr.join(lines, "; ")}`
		)
	),
	cli(
		"transition-interleaving",
		"GENERATIONS",
		readyNeeds(["a", "b"]),
		withDb(ctx, "transition-interleaving", "trans", (db) =>
			Effect.scoped(
				Effect.gen(function* () {
					yield* allAtA(ctx, "transition-interleaving", db)
					const holder = yield* session(ctx.server, db, ctx.server.superuser)
					yield* holder.rows("BEGIN", [])
					yield* holder.rows(metisMidMigration, [])
					const [, ms] = yield* migrateOk(
						ctx,
						"transition-interleaving",
						consumer(ctx, "qti", "b", db)
					).pipe(
						Effect.andThen(
							migrateOk(ctx, "transition-interleaving", consumer(ctx, "analytics", "b", db))
						),
						timed
					)
					yield* holder.rows("ROLLBACK", [])
					yield* migrateOk(ctx, "transition-interleaving", consumer(ctx, "metis", "b", db))
					return `qti and analytics moved to next in ${ms} ms while metis's train was held mid-migration; metis moved after`
				})
			)
		)
	),
	cli(
		"failed-interleaving",
		"MIGRATE-GATE",
		readyNeeds(["a", "b"]),
		withDb(ctx, "failed-interleaving", "fail", (db) =>
			Effect.gen(function* () {
				yield* allAtA(ctx, "failed-interleaving", db)
				const metisBefore = yield* installationState(ctx, db, "metis")
				yield* query(ctx, db, foreignSitting, [])
				const refused = yield* migrateRefused(
					ctx,
					"failed-interleaving",
					consumer(ctx, "metis", "b", db),
					"metis's next over a foreign object"
				)
				const metisAfter = yield* installationState(ctx, db, "metis")
				if (Str.split("#")(metisAfter)[1] !== Str.split("#")(metisBefore)[1]) {
					return yield* fail("metis's history moved though its migration was refused")
				}
				yield* migrateOk(ctx, "failed-interleaving", consumer(ctx, "qti", "b", db))
				yield* migrateOk(ctx, "failed-interleaving", consumer(ctx, "analytics", "b", db))
				const states = yield* Effect.forEach(keys, (k) => installed(ctx, db, k))
				return `${refused}; metis's history unmoved; qti and analytics moved after it (history rows ${Arr.join(Arr.map(states, String), "/")})`
			})
		)
	),
	cli(
		"cli-refuse-ambiguous-root",
		"MIGRATE-GATE",
		[...readyNeeds(["a"]), "v1-populated"],
		withV1(ctx, "cli-refuse-ambiguous-root", "nar", (v1) =>
			Effect.gen(function* () {
				const refused = yield* migrateRefused(
					ctx,
					"cli-refuse-ambiguous-root",
					consumer(ctx, "qti", "a", v1.database),
					"a fresh qti beside v1 qti"
				)
				const madeRows = yield* query(
					ctx,
					v1.database,
					"SELECT count(*) FROM pg_namespace WHERE nspname = '__grizzle_qti' OR starts_with(nspname, 'qti_')",
					[]
				)
				const made = scalar(madeRows)
				return made === "0"
					? `${refused}; nothing made`
					: yield* fail(`${made} qti Next schemas made by a refused migrate`)
			})
		)
	),
	cli(
		"cli-refuse-half-present-install",
		"MIGRATE-GATE",
		readyNeeds(["a"]),
		withDb(ctx, "cli-refuse-half-present-install", "nhp", (db) =>
			Effect.gen(function* () {
				yield* query(ctx, db, "CREATE SCHEMA __grizzle_metis", [])
				return yield* migrateRefused(
					ctx,
					"cli-refuse-half-present-install",
					consumer(ctx, "metis", "a", db),
					"metis over a half-present prior install"
				)
			})
		)
	),
	cli(
		"cli-refuse-unaccounted-data",
		"MIGRATE-GATE",
		readyNeeds(["a"]),
		withDb(ctx, "cli-refuse-unaccounted-data", "nud", (db) =>
			Effect.gen(function* () {
				yield* query(
					ctx,
					db,
					"CREATE SCHEMA metis_qti; CREATE TABLE metis_qti.document(package bytea PRIMARY KEY); INSERT INTO metis_qti.document VALUES ('\\x01')",
					[]
				)
				return yield* migrateRefused(
					ctx,
					"cli-refuse-unaccounted-data",
					consumer(ctx, "metis", "a", db),
					"metis over rows no history accounts for"
				)
			})
		)
	),
	cli(
		"metadata-drift-and-lost-response",
		"C-MAIN+NEXT-TOOLS",
		readyNeeds(["a", "b"]),
		withDb(ctx, "metadata-drift-and-lost-response", "drift", (db) =>
			Effect.gen(function* () {
				yield* allAtA(ctx, "metadata-drift-and-lost-response", db)
				yield* migrateOk(ctx, "metadata-drift-and-lost-response", consumer(ctx, "qti", "b", db))
				const once = yield* installationState(ctx, db, "qti")
				yield* migrateOk(ctx, "metadata-drift-and-lost-response", consumer(ctx, "qti", "b", db))
				const twice = yield* installationState(ctx, db, "qti")
				if (once !== twice) {
					return yield* fail("rerunning a committed migrate changed qti's catalog or history")
				}
				yield* query(ctx, db, metisContractDrift, [])
				const others = yield* Effect.forEach(["qti", "analytics"] as const, (k) =>
					installationState(ctx, db, k)
				)
				const refused = yield* migrateRefused(
					ctx,
					"metadata-drift-and-lost-response",
					consumer(ctx, "metis", "b", db),
					"metis after metadata drift"
				)
				const othersAfter = yield* Effect.forEach(["qti", "analytics"] as const, (k) =>
					installationState(ctx, db, k)
				)
				return Arr.join(others, ",") === Arr.join(othersAfter, ",")
					? `the replayed migrate changed nothing; ${refused}; qti and analytics untouched`
					: yield* fail("refusing metis's drift moved another installation")
			})
		)
	),
	cli(
		"populated-collisions-stay-distinct",
		"C-MAIN+NEXT-TOOLS",
		[...readyNeeds(["a"]), "cross-populated"],
		withV1(ctx, "populated-collisions-stay-distinct", "coll", (v1) =>
			Effect.gen(function* () {
				yield* crossAll(ctx, "populated-collisions-stay-distinct", v1)
				const metis = consumer(ctx, "metis", "a", v1.database)
				yield* migrateOk(ctx, "populated-collisions-stay-distinct", metis)
				const pkgRows = yield* query(
					ctx,
					v1.database,
					"SELECT encode(sha256(convert_to('grade package 1', 'UTF8')), 'hex')",
					[]
				)
				const pkg = scalar(pkgRows)
				const qtiBefore = yield* query(
					ctx,
					v1.database,
					"SELECT identifier FROM qti_content.document WHERE package = decode($1, 'hex') AND path = 'items/i1.xml'",
					[pkg]
				)
				const answer = yield* program(ctx, "populated-collisions-stay-distinct", metis, [
					"publish",
					pkg,
					"items/i1.xml",
					"metis-own-item",
					pkg
				])
				const qtiAfter = yield* query(
					ctx,
					v1.database,
					"SELECT identifier FROM qti_content.document WHERE package = decode($1, 'hex') AND path = 'items/i1.xml'",
					[pkg]
				)
				const metisRows = yield* query(
					ctx,
					v1.database,
					"SELECT identifier FROM metis_qti.document",
					[]
				)
				return show(qtiBefore) === show(qtiAfter) && metisRows.length === 1
					? `metis published ${writeJson(answer)} at qti's (package, path); qti_content.document kept ${show(qtiAfter)}, metis_qti.document holds ${show(metisRows)}`
					: yield* fail(
							`the collision did not stay distinct: qti ${show(qtiBefore)} -> ${show(qtiAfter)}, metis ${show(metisRows)}`
						)
			})
		)
	),
	cli(
		"same-key-race-through-runtime",
		"NEXT-RUN",
		readyNeeds(["a"]),
		withDb(ctx, "same-key-race-through-runtime", "nrace", (db) =>
			Effect.gen(function* () {
				yield* allAtA(ctx, "same-key-race-through-runtime", db)
				const metis = consumer(ctx, "metis", "a", db)
				const one = (n: number) =>
					program(ctx, "same-key-race-through-runtime", metis, [
						"rubric",
						"raced",
						"1",
						`writer ${n}`
					])
				const fibers = yield* Effect.forEach([1, 2, 3, 4], (n) => Effect.forkChild(one(n)))
				const answers = yield* Effect.forEach(fibers, Fiber.join)
				const committed = Arr.filter(answers, (a) =>
					Str.includes('"refused":false')(writeJson(a))
				).length
				const rowRows = yield* query(ctx, db, "SELECT count(*) FROM metis_qti.rubric_version", [])
				const rows = scalar(rowRows)
				return committed === 1 && rows === "1"
					? `4 concurrent writers of one key: 1 committed, 3 refused by the key; 1 row`
					: yield* fail(
							`${committed} of 4 same-key writers committed, ${rows} rows: ${Arr.join(Arr.map(answers, writeJson), " ")}`
						)
			})
		)
	),
	cli(
		"first-bind-leases",
		"GENERATIONS",
		readyNeeds(["a"]),
		withDb(ctx, "first-bind-leases", "nbind", (db) =>
			Effect.gen(function* () {
				yield* allAtA(ctx, "first-bind-leases", db)
				const metis = consumer(ctx, "metis", "a", db)
				const beforeRows = yield* query(
					ctx,
					db,
					"SELECT count(*) FROM __grizzle_metis.binding_lease",
					[]
				)
				const before = scalar(beforeRows)
				const answer = yield* program(ctx, "first-bind-leases", metis, ["versions", "nothing-yet"])
				const afterRows = yield* query(
					ctx,
					db,
					"SELECT count(*) FROM __grizzle_metis.binding_lease",
					[]
				)
				const after = scalar(afterRows)
				return Number(after) > Number(before)
					? `the first call answered ${writeJson(answer)} and bound a lease (${before} -> ${after})`
					: yield* fail(`the first call bound no lease (${before} -> ${after})`)
			})
		)
	),
	cli(
		"historical-and-stamped-instants",
		"CLOCK",
		readyNeeds(["a"]),
		withDb(ctx, "historical-and-stamped-instants", "ninst", (db) =>
			Effect.gen(function* () {
				yield* allAtA(ctx, "historical-and-stamped-instants", db)
				const analytics = consumer(ctx, "analytics", "a", db)
				const historical = "2019-03-04 05:06:07.123456"
				const t0Rows = yield* query(ctx, db, "SELECT clock_timestamp()::text", [])
				const t0 = scalar(t0Rows)
				yield* program(ctx, "historical-and-stamped-instants", analytics, [
					"record",
					"1",
					"learner-a",
					"s1",
					"q1",
					"1",
					historical,
					"1"
				])
				yield* program(ctx, "historical-and-stamped-instants", analytics, [
					"record",
					"1",
					"learner-a",
					"s1",
					"q1",
					"2",
					historical,
					"1"
				])
				const t1Rows = yield* query(ctx, db, "SELECT clock_timestamp()::text", [])
				const t1 = scalar(t1Rows)
				const rows = yield* query(
					ctx,
					db,
					`SELECT answered_at::text, recorded_at >= $1::timestamptz AND recorded_at <= $2::timestamptz, recorded_at::text FROM analytics_warehouse.answer ORDER BY occurrence`,
					[t0, t1]
				)
				const exact = Arr.every(rows, (r) => Str.startsWith(historical)(String(r[0])))
				const inWindow = Arr.every(rows, (r) => r[1] === true)
				const ordered = rows.length === 2 && String(rows[0]?.[2]) < String(rows[1]?.[2])
				return exact && inWindow && ordered
					? `the historical timestamp kept exactly; each recorded_at stamped by the database inside its call, later call later (${String(rows[0]?.[2])}, ${String(rows[1]?.[2])})`
					: yield* fail(`instants wrong: ${show(rows)} (window ${t0} .. ${t1})`)
			})
		)
	),
	cli(
		"issued-revision-and-repeated-occurrences",
		"C-MAIN+NEXT-TOOLS",
		[...readyNeeds(["a"]), "cross-populated"],
		withV1(ctx, "issued-revision-and-repeated-occurrences", "irev", (v1) =>
			Effect.gen(function* () {
				yield* crossAll(ctx, "issued-revision-and-repeated-occurrences", v1)
				const analytics = consumer(ctx, "analytics", "a", v1.database)
				yield* migrateOk(ctx, "issued-revision-and-repeated-occurrences", analytics)
				yield* Effect.forEach(
					["1", "2"],
					(occurrence) =>
						program(ctx, "issued-revision-and-repeated-occurrences", analytics, [
							"record",
							"1",
							"learner-a",
							"s1",
							"family-1",
							occurrence,
							"2020-01-02 03:04:05",
							"1"
						]),
					{ discard: true }
				)
				const answer = yield* program(ctx, "issued-revision-and-repeated-occurrences", analytics, [
					"answers",
					"learner-a"
				])
				const rows = yield* query(
					ctx,
					v1.database,
					`SELECT count(*), count(DISTINCT a.occurrence),
					   count(*) FILTER (WHERE a.revision = 1 AND r.body = 'rubric body 1.1'),
					   (SELECT max(version) FROM qti_rubrics.rubric_version WHERE family = 'family-1')
					 FROM analytics_warehouse.answer a JOIN qti_rubrics.rubric_version r ON (r.family, r.version) = (a.question, a.revision)`,
					[]
				)
				const [all, occurrences, issued, latest] = rows[0] ?? []
				return all === "2" && occurrences === "2" && issued === "2"
					? `two occurrences of one question stay two rows, each pinned to revision 1 and reading its issued body after the switch though the latest is ${scalar([[latest]])}; the program answered ${writeJson(answer)}`
					: yield* fail(`issued revisions or occurrences not kept: ${show(rows)}`)
			})
		)
	)
]

/** Every GRADE case through the CLI and the crossing, beside the PostgreSQL cases (mechanics.ts). */
export const throughComponents = (ctx: Context): ReadonlyArray<GradeCase> => [
	...crossingCases(ctx),
	...nextCases(ctx)
]
