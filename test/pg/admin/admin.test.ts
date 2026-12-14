/**
 * An installation's internals (compiler/ddl Grizzle.Migrate.Admin and Grizzle.Migrate.AdminFunctions) on stock
 * PostgreSQL 19, every statement as the gate's build of compiler/ddl/test/grizzle-ddl-admin prints it (`sql Shop`): the
 * internals tables and their foreign keys installed on a fresh database (its printed text the checkout's
 * compiler/ddl/test/golden/admin.Shop.sql, which the gate's run of grizzle-ddl-admin holds equal to the print), the internals functions stated from their
 * specs as their printer states them, the lock run as itself and every other statement with its parameters, as `grizzle
 * migrate` runs them. No row is written by hand: install writes the installation's row, accept the accepted contracts,
 * lease_binding each lease, drain ends one, and the state moves only through transition.
 *
 * - Every wrong-state move (a fence of no row or of a migrating installation, serveRetry or rollback of a ready one,
 *   serveFromReady of a migrating one) raises GZ002 and its folder's transaction commits nothing: its table, its
 *   generation and its receipts are gone.
 * - Bjorn's recovery sequence: A, a zero-file restamp C, a committed fence, a folder failing 23505; the installation
 *   reads Migrating, and only a rollback or the fixed retry leaves it.
 * - Registration and migration in both orders: a lease registered during a folder waits for its COMMIT, then stands
 *   when its contract is still accepted, and is refused (GZ001, its write rolled back) when the folder stopped
 *   accepting it; `live` read under the lock is every lease.
 *
 * Oracle: the internals' rules as Grizzle.Migrate.Admin's and AdminFunctions' specs state them.
 *
 * Features: the internals tables, the history statements, the internals functions.
 */

import { assert } from "@bjornpagen/testing/assert"
import { awaitFact } from "@bjornpagen/testing/fact"
import { element, finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Deferred, Effect, Fiber, FileSystem, Option, String as Str } from "effect"
import * as Pg from "pg"

/**
 * What `grizzle-ddl-admin sql Shop` prints, as the checkout holds it: the gate's run of grizzle-ddl-admin fails when the
 * file is not exactly its output.
 */
const golden = new URL("../../../compiler/ddl/test/golden/admin.Shop.sql", import.meta.url).pathname

/** What the printer prints: the DDL, each statement by name, the lock, and each internals function's create. */
interface Printed {
	readonly ddl: ReadonlyArray<string>
	readonly statements: ReadonlyMap<string, string>
	readonly lock: string
	readonly roles: ReadonlyArray<string>
	readonly functions: ReadonlyArray<string>
}

const printed: Effect.Effect<Printed, never, FileSystem.FileSystem> = Effect.gen(function* () {
	const fs = yield* FileSystem.FileSystem
	const stdout = yield* Effect.orDie(fs.readFileString(golden))
	const lines = Str.split(stdout, "\n")
	const cut = lines.indexOf("-- statements")
	assert.ok(cut > 0, `${golden} holds no statements`)
	const statements = new Map<string, string>()
	const functions: Array<string> = []
	let lock = ""
	for (const line of Arr.drop(lines, cut + 1)) {
		const fields = Str.split(line, "\t")
		const [name, , text] = fields
		if (line === "") {
			continue
		}
		if (name === "fn") {
			functions.push(functionSql(fields))
		} else if (name === "lock") {
			lock = text ?? ""
		} else {
			statements.set(name, text ?? "")
		}
	}
	assert.ok(lock !== "", `${golden} holds no lock`)
	const ddl = Arr.take(lines, cut)
	const roles = Arr.flatMap(ddl, (line): ReadonlyArray<string> => {
		const head = 'CREATE ROLE "'
		if (!Str.startsWith(head)(line)) {
			return []
		}
		const rest = Str.slice(head.length)(line)
		return [Str.slice(0, Str.indexOf('"')(rest).pipe(Option.getOrElse(() => 0)))(rest)]
	})
	return { ddl, statements, lock, roles, functions }
})

const schema = '"__grizzle__Shop"'

/**
 * An internals function from its printed spec, as its printer states it: an answer a SQL function; a fenced one
 * PL/pgSQL, its write first, raising its code under its constraint when its guard answers no row; a moved one raising
 * when its update moved no row.
 */
const functionSql = (f: ReadonlyArray<string>): string => {
	const [, name = "", params = "", result = "", kind = ""] = f
	const head = `CREATE FUNCTION ${schema}.${name}(${params}) RETURNS ${result}`
	const tail = " SECURITY DEFINER SET search_path = pg_catalog AS $f$ "
	if (kind === "answer") {
		return `${head} LANGUAGE sql STABLE${tail}${f[5] ?? ""} $f$`
	}
	const raise = `RAISE EXCEPTION USING ERRCODE = '${f[5] ?? ""}', CONSTRAINT = '${f[6] ?? ""}', MESSAGE = '${name} refused';`
	if (kind === "fenced") {
		const write = f[8] ?? ""
		const body = write === "" ? "" : `${write};`
		return `${head} LANGUAGE plpgsql ${write === "" ? "STABLE" : "VOLATILE"}${tail}BEGIN ${body} IF NOT EXISTS (${f[7] ?? ""}) THEN ${raise} END IF; RETURN true; END $f$`
	}
	return `${head} LANGUAGE plpgsql VOLATILE${tail}BEGIN ${f[7] ?? ""}; IF NOT FOUND THEN ${raise} END IF; RETURN true; END $f$`
}

/**
 * The CPU a worker may spend opening the empty template the test's database clones.
 *
 * @limitKind provisional
 * @owner the internals' test (test/pg/admin)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "internals",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const superuser = (member: PgMember, database: string): Pg.ClientConfig => ({
	host: member.socket,
	port: member.port,
	user: bootstrapSuperuser(),
	database,
	types: { getTypeParser: () => (text: string) => text }
})

const session = (member: PgMember, database: string) =>
	Effect.acquireRelease(
		Effect.promise(() => {
			const client = new Pg.Client(superuser(member, database))
			return client.connect().then(() => client)
		}),
		(client) => Effect.promise(() => client.end())
	)

/** A role other than the installer that grants the login CONNECT, so the printed revoke meets an entry it did not make. */
const grantor = "gz_admin_connect_grantor"

/**
 * The roles the installation creates and the other grantor, dropped where they stand (a role is the cluster's, not a
 * database's).
 */
const dropRoles = (p: Printed, member: PgMember, database: string) =>
	Effect.scoped(
		session(member, database).pipe(
			Effect.flatMap((admin) =>
				Effect.forEach(
					[...p.roles, grantor],
					(role) => ran(admin, `DROP ROLE IF EXISTS "${role}"`, []),
					{
						discard: true
					}
				)
			)
		)
	)

/** Whether `user` connects to `database`: `connects`, or the SQLSTATE the server refused it with. */
const connectsAs = (member: PgMember, database: string, user: string): Effect.Effect<string> =>
	Effect.promise(() => {
		const client = new Pg.Client({ ...superuser(member, database), user })
		return client.connect().then(
			() => client.end().then(() => "connects"),
			(error: unknown) => `fails ${codeOf(error)}`
		)
	})

/** What a statement did: its rows (each row's cells joined by `|`), or its SQLSTATE. */
type Done =
	| { readonly kind: "rows"; readonly rows: ReadonlyArray<string> }
	| { readonly kind: "failed"; readonly sqlstate: string }

const codeOf = (error: unknown): string =>
	typeof error === "object" && error !== null && "code" in error && typeof error.code === "string"
		? error.code
		: `not a server error: ${String(error)}`

const ran = (client: Pg.Client, sql: string, values: ReadonlyArray<unknown>): Effect.Effect<Done> =>
	Effect.promise(() =>
		client.query({ text: sql, values: [...values], rowMode: "array" }).then(
			(result): Done => ({
				kind: "rows",
				rows: Arr.map(result.rows, (row: ReadonlyArray<unknown>) =>
					Arr.join(
						Arr.map(row, (c) => String(c)),
						"|"
					)
				)
			}),
			(error: unknown): Done => ({ kind: "failed", sqlstate: codeOf(error) })
		)
	)

const shown = (done: Done): string =>
	done.kind === "failed" ? `fails ${done.sqlstate}` : Arr.join(done.rows, ",")

/** A statement that must complete: its rows. */
const rows = (client: Pg.Client, sql: string, values: ReadonlyArray<unknown>, what: string) =>
	Effect.map(ran(client, sql, values), (done) => {
		assert.ok(done.kind === "rows", `${what}: ${shown(done)}`)
		return done.rows
	})

/** Whether the backend `pid` waits on a lock. */
const waits = (observer: Pg.Client, pid: string, what: string): Effect.Effect<void> =>
	awaitFact(
		ran(
			observer,
			`SELECT (wait_event_type = 'Lock')::text FROM pg_stat_activity WHERE pid = ${pid}`,
			[]
		).pipe(
			Effect.map((d) =>
				d.kind === "rows" && d.rows[0] === "true" ? Option.some(true) : Option.none()
			)
		)
	).pipe(Effect.map((seen) => assert.ok(seen, `${what} waits`)))

const pidOf = (client: Pg.Client) =>
	Effect.map(ran(client, "SELECT pg_backend_pid()::text", []), (d) =>
		d.kind === "rows" ? (d.rows[0] ?? "") : ""
	)

/** One folder: its statements inside one transaction, the outcome its COMMIT (or first failure) reached. */
interface Folder {
	readonly move: "install" | "serveFromReady" | "serveRetry"
	readonly ordinal: number
	readonly folder: string
	readonly contract: string
	readonly accepted: ReadonlyArray<string>
	readonly receipts: ReadonlyArray<readonly [number, string, number]>
	readonly ddl: ReadonlyArray<string>
}

const checkInstallation = (p: Printed) => (client: Pg.Client) =>
	Effect.gen(function* () {
		const state = yield* rows(client, stmt(p, "installation"), [], "the installation")
		const accepted = yield* rows(client, stmt(p, "accepted"), [], "the accepted contracts")
		return `${Arr.join(
			Arr.map(state, (s) => Str.split(s, "|")[0]),
			""
		)}|{${Arr.join(accepted, ",")}}`
	})

const stmt = (p: Printed, name: string): string => {
	const text = p.statements.get(name)
	assert.ok(text !== undefined, `${golden} holds no ${name}`)
	return text
}

/** A folder's statements in order; the first that fails names the folder's SQLSTATE, and its transaction rolls back. */
const folderOn = <R>(
	p: Printed,
	client: Pg.Client,
	f: Folder,
	during: Effect.Effect<void, never, R>
) =>
	Effect.gen(function* () {
		const moves: Array<readonly [string, ReadonlyArray<unknown>]> = [
			["BEGIN", []],
			[p.lock, []],
			[stmt(p, "generation"), [f.ordinal, f.folder, f.contract]],
			...Arr.map(f.ddl, (d): readonly [string, ReadonlyArray<unknown>] => [d, []]),
			...Arr.map(f.receipts, ([o, file, byte]): readonly [string, ReadonlyArray<unknown>] => [
				stmt(p, "receipt"),
				[o, f.folder, file, Buffer.from([byte])]
			]),
			...(f.move === "install"
				? [[stmt(p, "install"), ["Off"]] as const]
				: [[stmt(p, f.move), []] as const, [stmt(p, "adviceMode"), ["Off"]] as const]),
			[stmt(p, "withdraw"), []],
			...Arr.map(f.accepted, (c): readonly [string, ReadonlyArray<unknown>] => [
				stmt(p, "accept"),
				[c]
			])
		]
		for (const [sql, values] of moves) {
			const done = yield* ran(client, sql, values)
			if (done.kind === "failed") {
				yield* ran(client, "ROLLBACK", [])
				return done.sqlstate
			}
		}
		yield* during
		const committed = yield* ran(client, "COMMIT", [])
		return committed.kind === "failed" ? committed.sqlstate : "committed"
	})

const fn = (client: Pg.Client, call: string) =>
	Effect.map(ran(client, `SELECT ${schema}.${call}`, []), shown)

/** What a statement did, shown: its rows joined by `,`, or `fails <SQLSTATE>`. */
const sh = (client: Pg.Client, sql: string, values: ReadonlyArray<unknown>) =>
	Effect.map(ran(client, sql, values), shown)

/** That an effect's answer is the one wanted. */
const is = <R>(
	answer: Effect.Effect<string, never, R>,
	want: string,
	what: string
): Effect.Effect<void, never, R> => Effect.map(answer, (got) => assert.equal(got, want, what))

/** A fresh database of its own for `run`, made from template0 beside `database` and dropped after. */
const onDatabase = <A>(member: PgMember, database: string, own: string, run: Effect.Effect<A>) =>
	Effect.scoped(
		session(member, database).pipe(
			Effect.flatMap((admin) => ran(admin, `CREATE DATABASE "${own}" TEMPLATE template0`, []))
		)
	).pipe(
		Effect.map((done) => assert.ok(done.kind === "rows", `a database ${own}: ${shown(done)}`)),
		Effect.andThen(run),
		Effect.ensuring(
			Effect.scoped(
				session(member, database).pipe(
					Effect.flatMap((admin) => ran(admin, `DROP DATABASE "${own}" WITH (FORCE)`, []))
				)
			)
		)
	)

const installed = (p: Printed, client: Pg.Client) =>
	Effect.forEach([...p.ddl, ...p.functions], (sql) => rows(client, sql, [], `install: ${sql}`), {
		discard: true
	})

const tables = (client: Pg.Client, name: string) =>
	Effect.map(
		rows(client, "SELECT count(*)::text FROM pg_tables WHERE tablename = $1", [name], name),
		(r) => r[0] ?? ""
	)

const generations = (p: Printed, client: Pg.Client) =>
	Effect.map(rows(client, stmt(p, "generations"), [], "generations"), (r) =>
		Arr.map(r, (g) => Str.split(g, "|")[1] ?? "")
	)

const leases = (p: Printed, client: Pg.Client) => rows(client, stmt(p, "live"), [], "live")

/** The internals' rules on one database: the moves, the functions, both registration orders. */
const rules = (p: Printed, member: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const c = yield* session(member, database)
			const other = yield* session(member, database)
			const observer = yield* session(member, database)
			const state = checkInstallation(p)
			const folder = (f: Folder) => folderOn(p, c, f, Effect.void)
			const live = Effect.map(leases(p, c), (l) => Arr.join(l, ","))
			yield* is(
				sh(c, `REVOKE CONNECT ON DATABASE "${database}" FROM PUBLIC`, []),
				"",
				"a database whose PUBLIC lost CONNECT"
			)
			yield* is(
				connectsAs(member, database, "l__Shop__web"),
				"fails 28000",
				"before the install no login exists"
			)
			yield* installed(p, c)
			yield* is(sh(c, stmt(p, "connectGrantable"), []), "t", "the installer may grant CONNECT")
			yield* is(
				connectsAs(member, database, "l__Shop__web"),
				"connects",
				"the declared login connects: its CONNECT is granted by name"
			)
			yield* is(
				sh(c, `SELECT has_database_privilege('public', current_database(), 'CONNECT')::text`, []),
				"false",
				"PUBLIC still has no CONNECT"
			)
			yield* is(sh(c, stmt(p, "revokeConnect"), []), "", "the login retired: its CONNECT revoked")
			yield* is(
				connectsAs(member, database, "l__Shop__web"),
				"fails 42501",
				"the retired login cannot connect"
			)
			yield* Effect.forEach(
				[
					`CREATE ROLE "${grantor}"`,
					`GRANT CONNECT ON DATABASE "${database}" TO "${grantor}" WITH GRANT OPTION`,
					`SET ROLE "${grantor}"`,
					`GRANT CONNECT ON DATABASE "${database}" TO "l__Shop__web"`,
					"RESET ROLE"
				],
				(sql) => is(sh(c, sql, []), "", `another role grants the login CONNECT: ${sql}`),
				{ discard: true }
			)
			yield* is(
				sh(c, stmt(p, "revokeConnect"), []),
				"fails 42501",
				"the printed revoke refuses a CONNECT another role granted: its REVOKE removes only its own role's entries"
			)
			yield* is(
				connectsAs(member, database, "l__Shop__web"),
				"connects",
				"the refused revoke changed nothing"
			)
			yield* Effect.forEach(
				[
					`REVOKE CONNECT ON DATABASE "${database}" FROM "l__Shop__web" GRANTED BY "${grantor}"`,
					`REVOKE CONNECT ON DATABASE "${database}" FROM "${grantor}" CASCADE`,
					`DROP ROLE "${grantor}"`
				],
				(sql) => is(sh(c, sql, []), "", `the other role's grant withdrawn: ${sql}`),
				{ discard: true }
			)
			yield* is(
				sh(c, `GRANT CONNECT ON DATABASE "${database}" TO PUBLIC`, []),
				"",
				"PUBLIC granted CONNECT again"
			)
			yield* is(
				sh(c, stmt(p, "revokeConnect"), []),
				"fails 42501",
				"the printed revoke refuses while PUBLIC still lets the login connect"
			)
			yield* is(
				sh(c, `REVOKE CONNECT ON DATABASE "${database}" FROM PUBLIC`, []),
				"",
				"PUBLIC's CONNECT revoked again"
			)
			yield* is(
				sh(c, stmt(p, "fence"), []),
				"fails GZ002",
				"a fence of an installation with no row"
			)
			const f1: Folder = {
				move: "install",
				ordinal: 0,
				folder: "1_init",
				contract: "A",
				accepted: ["A"],
				receipts: [
					[0, "001.sql", 1],
					[1, "002.sql", 2]
				],
				ddl: []
			}
			yield* is(folder(f1), "committed", "folder 1 installs")
			yield* is(
				sh(c, stmt(p, "applied"), []),
				"1_init|001.sql|\\x01,1_init|002.sql|\\x02",
				"receipts in order"
			)
			yield* is(
				sh(c, stmt(p, "install"), ["Off"]),
				"fails 23505",
				"a second install meets the row's key"
			)
			const f2: Folder = {
				move: "serveFromReady",
				ordinal: 1,
				folder: "2_restamp",
				contract: "C",
				accepted: ["A", "C"],
				receipts: [],
				ddl: []
			}
			yield* is(folder(f2), "committed", "the zero-file restamp C")
			yield* is(state(c), "ready|{A,C}", "ready, accepting A and C")
			yield* is(
				sh(c, stmt(p, "accept"), ["Q"]),
				"fails 23503",
				"an accepted contract no generation holds"
			)
			yield* is(
				sh(c, stmt(p, "receipt"), [9, "9_ghost", "x.sql", Buffer.from([9])]),
				"fails 23503",
				"a receipt of no generation"
			)
			yield* is(
				sh(c, stmt(p, "generation"), [2, "3_again", "A"]),
				"fails 23505",
				"a repeated contract"
			)
			yield* is(
				sh(c, `UPDATE ${schema}.installation SET state = 'half'`, []),
				"fails 23514",
				"a state no statement writes"
			)
			yield* is(fn(c, "lease_binding('prior', 'A')"), "t", "a lease of an accepted contract")
			yield* is(fn(c, "lease_binding('restamped', 'C')"), "t", "a lease of the restamp")
			yield* is(fn(c, "lease_binding('restamped', 'C')"), "t", "registering it again")
			yield* is(live, "prior|A,restamped|C", "both leases stand, once each")
			yield* is(sh(c, stmt(p, "drain"), ["prior"]), "", "drain")
			yield* is(live, "restamped|C", "a drain ends the deployment's leases alone")
			yield* is(
				fn(c, "lease_binding('stray', 'Z')"),
				"fails GZ001",
				"a lease of a contract not accepted"
			)
			yield* is(fn(c, "diagnose('Z')"), "NotInstalled", "diagnose: no generation holds it")
			yield* is(fn(c, "diagnose('C')"), "Behind", "diagnose: accepted while ready")
			yield* is(fn(c, "fence('C')"), "t", "the fence passes an accepted contract")
			yield* is(fn(c, "fence('Z')"), "fails GZ001", "the fence refuses one not accepted")
			yield* is(
				Effect.map(
					rows(c, stmt(p, "handshake"), [], "the handshake"),
					(r) =>
						Arr.map(r, (row) => {
							const cells = Str.split(row, "|")
							return `${cells[1] ?? ""}|${String(cells.length)}`
						})[0] ?? ""
				),
				"Off|10",
				"the handshake statement answers its ten facts, the recorded mode Off"
			)
			yield* is(
				Effect.as(
					rows(c, `SET plan_cache_mode = force_custom_plan`, [], "a custom-plan session"),
					""
				),
				"",
				"a session forcing custom plans"
			)
			yield* is(
				Effect.map(
					rows(c, stmt(p, "handshake"), [], "the handshake"),
					(r) => Str.split(r[0] ?? "", "|")[3] ?? ""
				),
				"force_custom_plan",
				"the handshake reads the session's own plan_cache_mode, never the definer's"
			)
			yield* is(sh(c, "RESET plan_cache_mode", []), "", "reset")
			yield* is(sh(other, "BEGIN", []), "", "begin")
			yield* is(sh(other, p.lock, []), "", "the lock")
			yield* is(sh(c, p.lock, []), "fails 25P01", "the lock outside a transaction")
			yield* is(sh(c, "BEGIN", []), "", "begin")
			yield* is(sh(c, p.lock, []), "fails 55P03", "a held lock refuses at once")
			yield* is(sh(c, "ROLLBACK", []), "", "rollback")
			yield* is(sh(other, "COMMIT", []), "", "commit")
			yield* is(sh(c, stmt(p, "fence"), []), "t", "fence: Ready to Migrating")
			yield* is(fn(c, "diagnose('C')"), "Migrating", "diagnose: fenced")
			yield* is(
				fn(c, "fence('C')"),
				"fails GZ001",
				"the fence refuses every binding while migrating"
			)
			const otherPid = yield* pidOf(other)
			const f3: Folder = {
				move: "serveRetry",
				ordinal: 2,
				folder: "3_next",
				contract: "D",
				accepted: ["D"],
				receipts: [],
				ddl: []
			}
			const pendingLease = yield* Deferred.make<Fiber.Fiber<string>>()
			const during = fn(other, "lease_binding('during', 'C')").pipe(
				Effect.forkScoped,
				Effect.flatMap((fiber) => Deferred.succeed(pendingLease, fiber)),
				Effect.andThen(waits(observer, otherPid, "a lease during the folder"))
			)
			yield* is(folderOn(p, c, f3, during), "committed", "folder 3 ends the fence")
			yield* is(
				Deferred.await(pendingLease).pipe(Effect.flatMap(Fiber.join)),
				"fails GZ001",
				"a lease the folder stopped accepting is refused after its COMMIT"
			)
			yield* is(state(c), "ready|{D}", "ready, accepting D")
			yield* is(
				Effect.map(leases(p, c), (l) => String(Arr.some(l, Str.startsWith("during|")))),
				"false",
				"its write is rolled back with it"
			)
			yield* is(fn(c, "diagnose('C')"), "Migrated", "diagnose: applied and no longer accepted")
			yield* is(sh(c, "BEGIN", []), "", "begin")
			yield* is(sh(c, p.lock, []), "", "the lock")
			const pending = yield* Effect.forkScoped(fn(other, "lease_binding('late', 'D')"))
			yield* waits(observer, otherPid, "a lease during the lock")
			yield* is(
				Effect.map(leases(p, c), (l) => String(Arr.some(l, Str.startsWith("late|")))),
				"false",
				"live under the lock"
			)
			yield* is(sh(c, "COMMIT", []), "", "commit")
			yield* is(Fiber.join(pending), "t", "the waiting lease registers after the COMMIT")
			yield* is(
				Effect.map(leases(p, c), (l) => String(Arr.contains(l, "late|D"))),
				"true",
				"and stands"
			)
		})
	)

/** Bjorn's recovery sequence on its own database: only a rollback or the fixed retry leaves a committed Migrating. */
const recovery = (p: Printed, member: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const c = yield* session(member, database)
			const state = checkInstallation(p)
			const folder = (f: Folder) => folderOn(p, c, f, Effect.void)
			const left = (table: string) =>
				Effect.zipWith(tables(c, table), generations(p, c), (t, g) => `${t}|${Arr.join(g, " ")}`)
			yield* installed(p, c)
			yield* is(
				folder({
					move: "install",
					ordinal: 0,
					folder: "1_init",
					contract: "A",
					accepted: ["A"],
					receipts: [[0, "001.sql", 1]],
					ddl: []
				}),
				"committed",
				"A"
			)
			yield* is(
				folder({
					move: "serveFromReady",
					ordinal: 1,
					folder: "2_restamp",
					contract: "C",
					accepted: ["A", "C"],
					receipts: [],
					ddl: []
				}),
				"committed",
				"the zero-file restamp C"
			)
			yield* is(
				folder({
					move: "serveRetry",
					ordinal: 2,
					folder: "3_wrong",
					contract: "W",
					accepted: ["W"],
					receipts: [],
					ddl: ["CREATE TABLE public.wrong_move (x int)"]
				}),
				"GZ002",
				"serveRetry on a ready installation"
			)
			yield* is(left("wrong_move"), "0|1_init 2_restamp", "and nothing of it stands")
			yield* is(sh(c, stmt(p, "rollback"), []), "fails GZ002", "a rollback of a ready installation")
			yield* is(sh(c, stmt(p, "fence"), []), "t", "the fence commits in its own transaction")
			const failing: Folder = {
				move: "serveRetry",
				ordinal: 2,
				folder: "3_next",
				contract: "D",
				accepted: ["C", "D"],
				receipts: [
					[1, "001.sql", 2],
					[2, "001.sql", 3]
				],
				ddl: ["CREATE TABLE public.next_move (x int)"]
			}
			yield* is(folder(failing), "23505", "the failing folder")
			yield* is(state(c), "migrating|{A,C}", "Migrating, not Ready, after the failure")
			yield* is(left("next_move"), "0|1_init 2_restamp", "nothing of the failed folder stands")
			yield* is(sh(c, stmt(p, "fence"), []), "fails GZ002", "a second fence")
			yield* is(
				fn(c, "transition('migrating', 'migrating')"),
				"fails GZ002",
				"migrating to migrating is no edge, whatever a caller passes"
			)
			yield* is(
				folder({
					move: "serveFromReady",
					ordinal: 2,
					folder: "3_other",
					contract: "O",
					accepted: ["O"],
					receipts: [],
					ddl: ["CREATE TABLE public.other_move (x int)"]
				}),
				"GZ002",
				"serveFromReady on a migrating installation"
			)
			yield* is(
				Effect.zipWith(tables(c, "other_move"), state(c), (t, st) => `${t}|${st}`),
				"0|migrating|{A,C}",
				"and it commits nothing"
			)
			yield* is(fn(c, "fence('C')"), "fails GZ001", "the fence stays")
			yield* is(sh(c, stmt(p, "rollback"), []), "t", "rollback: Migrating to Ready")
			yield* is(state(c), "ready|{A,C}", "accepting what it accepted before")
			yield* is(sh(c, stmt(p, "fence"), []), "t", "fenced again")
			yield* is(
				folder({ ...failing, receipts: [[1, "001.sql", 2]] }),
				"committed",
				"the fixed retry"
			)
			yield* is(state(c), "ready|{C,D}", "ends Ready")
			yield* is(
				Effect.zipWith(
					tables(c, "next_move"),
					generations(p, c),
					(t, g) => `${t}|${String(Arr.filter(g, (x) => x === "3_next").length)}`
				),
				"1|1",
				"its table and generation stand once"
			)
		})
	)

/** The internals' rules hold on a fresh database of stock PostgreSQL 19, and Bjorn's recovery sequence on another. */
export const internalsHold = property.exhaust(
	finite((source) =>
		source.draw(element(["the internals' moves, functions and both registration orders"]))
	),
	{
		needs: { db: Database.fresh(empty) },
		situations: [],
		check:
			({ db }) =>
			() =>
				Effect.scoped(
					Effect.gen(function* () {
						const clone = yield* db
						const p = yield* printed
						yield* dropRoles(p, clone.member, clone.name)
						yield* onDatabase(
							clone.member,
							clone.name,
							`${clone.name}_rules`,
							rules(p, clone.member, `${clone.name}_rules`)
						).pipe(Effect.ensuring(dropRoles(p, clone.member, clone.name)))
						yield* onDatabase(
							clone.member,
							clone.name,
							`${clone.name}_recovery`,
							recovery(p, clone.member, `${clone.name}_recovery`)
						).pipe(Effect.ensuring(dropRoles(p, clone.member, clone.name)))
					})
				),
		oracle: { kind: "specification", name: "Grizzle.Migrate.Admin's and AdminFunctions' specs" },
		box: "the internals of one installation (root Shop) on a fresh database: every state move, the internals functions, both registration orders, and Bjorn's recovery sequence on a database of its own",
		kept: [],
		kills: []
	}
)
