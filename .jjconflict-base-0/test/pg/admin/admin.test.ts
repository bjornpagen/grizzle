/**
 * An installation's internals (compiler/ddl Grizzle.Migrate.Admin and Grizzle.Migrate.AdminFunctions) on stock
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
 * PostgreSQL 19, every statement as the gate's build of compiler/ddl/test/grizzle-ddl-admin prints it (`sql Shop`): the
 * internals tables and their foreign keys installed on a fresh database (its printed text the checkout's
 * compiler/ddl/test/golden/admin.Shop.sql, which the gate's run of grizzle-ddl-admin holds equal to the print), the internals functions stated from their
 * specs as their printer states them, the lock run as itself and every other statement with its parameters, as `grizzle
 * migrate` runs them. No row is written by hand: install writes the installation's row, contract and member each
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * PostgreSQL 19, every statement as the gate's build of compiler/ddl/test/grizzle-ddl-admin prints it (`sql Shop`):
 * every object of the internals installed on a fresh database as an installation creates them, its tables, foreign
 * keys, grants and functions (SECURITY DEFINER, owned by the internals role, EXECUTE to the login), its printed text
 * the checkout's compiler/ddl/test/golden/admin.Shop.sql, which the gate's run of grizzle-ddl-admin holds equal to the
 * print; the lock run as itself and every other statement with its parameters, as `grizzle migrate` runs them. No row
 * is written by hand: install writes the installation's row and the cache probe's, contract and member each
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * installation contract (the printed fixtures, ids as grizzle derives them), accept the accepted ones, lease_binding
 * each lease as the login itself, drain ends one, and the state moves only through transition.
 *
 * - Membership: the fence, the lease and the diagnosis check the calling login (session_user) with its member, so a
 *   member an accepted contract holds for another login, or another role's session, is refused (GZ001); a folder that
 *   returns to a prior contract is a generation of its own (A, C, D, A); ids and members are 32 bytes (23514).
 * - The id's framing: PostgreSQL's sha256 over int8send frames is grizzle's framed digest for every printed vector.
 * - Every wrong-state move (a fence of no row or of a migrating installation, serveRetry or rollback of a ready one,
 *   serveFromReady of a migrating one) raises GZ002 and its folder's transaction commits nothing: its table, its
 *   generation and its receipts are gone.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
 * - The cache probe: the login reads the counter install wrote, cache_probe_bump moves it, and the login may read that
 *   column alone; record_plan_verdict keeps one verdict per mode and statement, the latest.
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
 * - The cache probe: the login reads the counter install wrote, cache_probe_bump moves it, and the login may read that
 *   column alone; record_plan_verdict keeps one verdict per mode and statement, the latest.
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
 * - The cache probe: the login reads the counter install wrote, cache_probe_bump moves it, and the login may read that
 *   column alone; record_plan_verdict keeps one verdict per mode and statement, the latest.
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
 * - The cache probe: the login reads the counter install wrote, cache_probe_bump moves it, and the login may read that
 *   column alone; record_plan_verdict keeps one verdict per mode and statement, the latest.
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
import {
	Array as Arr,
	Deferred,
	Effect,
	Fiber,
	FileSystem,
	Option,
	Order,
	String as Str
} from "effect"
import * as Pg from "pg"

/**
 * What `grizzle-ddl-admin sql Shop` prints, as the checkout holds it: the gate's run of grizzle-ddl-admin fails when the
 * file is not exactly its output.
 */
const golden = new URL("../../../compiler/ddl/test/golden/admin.Shop.sql", import.meta.url).pathname

/** One installation contract of the test's, by label: its id and its one member's login and member, each hex. */
interface Fixture {
	readonly id: string
	readonly login: string
	readonly member: string
}

/** One vector of the contract id's framing: its parts and the digest grizzle computes, each hex. */
interface Vector {
	readonly label: string
	readonly parts: ReadonlyArray<string>
	readonly digest: string
}

/**
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
 * What the printer prints: the DDL, each statement by name, the lock, each internals function's create, the test's
 * contracts and the framing's vectors.
=======
 * What the printer prints: the DDL (the login, its CONNECT, and every object of the internals, their functions among
 * them, as an installation creates them), each statement by name, the lock, the test's contracts and the framing's
 * vectors.
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
 * What the printer prints: the DDL (the login, its CONNECT, and every object of the internals, their functions among
 * them, as an installation creates them), each statement by name, the lock, the test's contracts and the framing's
 * vectors.
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
 * What the printer prints: the DDL (the login, its CONNECT, and every object of the internals, their functions among
 * them, as an installation creates them), each statement by name, the lock, the test's contracts and the framing's
 * vectors.
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
 * What the printer prints: the DDL (the login, its CONNECT, and every object of the internals, their functions among
 * them, as an installation creates them), each statement by name, the lock, the test's contracts and the framing's
 * vectors.
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 */
interface Printed {
	readonly ddl: ReadonlyArray<string>
	readonly statements: ReadonlyMap<string, string>
	readonly lock: string
	readonly roles: ReadonlyArray<string>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	readonly functions: ReadonlyArray<string>
=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	readonly fixtures: ReadonlyMap<string, Fixture>
	readonly vectors: ReadonlyArray<Vector>
}

const printed: Effect.Effect<Printed, never, FileSystem.FileSystem> = Effect.gen(function* () {
	const fs = yield* FileSystem.FileSystem
	const stdout = yield* Effect.orDie(fs.readFileString(golden))
	const lines = Str.split(stdout, "\n")
	const cut = lines.indexOf("-- statements")
	assert.ok(cut > 0, `${golden} holds no statements`)
	const statements = new Map<string, string>()
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	const functions: Array<string> = []
=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	const fixtures = new Map<string, Fixture>()
	const vectors: Array<Vector> = []
	let lock = ""
	for (const line of Arr.drop(lines, cut + 1)) {
		const fields = Str.split(line, "\t")
		const [name, , text] = fields
		if (line === "") {
			continue
		}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
		if (name === "fn") {
			functions.push(functionSql(fields))
		} else if (name === "fixture") {
=======
		if (name === "fixture") {
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
		if (name === "fixture") {
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
		if (name === "fixture") {
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
		if (name === "fixture") {
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			const [, label = "", id = "", login = "", member = ""] = fields
			fixtures.set(label, { id, login, member })
		} else if (name === "vector") {
			const [, label = "", parts = "", digest = ""] = fields
			vectors.push({ label, parts: parts === "" ? [] : Str.split(parts, ","), digest })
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	return { ddl, statements, lock, roles, functions, fixtures, vectors }
=======
	return { ddl, statements, lock, roles, fixtures, vectors }
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	return { ddl, statements, lock, roles, fixtures, vectors }
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	return { ddl, statements, lock, roles, fixtures, vectors }
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	return { ddl, statements, lock, roles, fixtures, vectors }
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
})

const schema = '"__grizzle__Shop"'

/**
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
	readonly contract: Label
	readonly accepted: ReadonlyArray<Label>
	readonly receipts: ReadonlyArray<readonly [number, string, number]>
	readonly ddl: ReadonlyArray<string>
}

/** A contract of the test's, by its label in the printed fixtures. */
type Label = "A" | "C" | "D" | "W" | "Q" | "X"

const fixture = (p: Printed, label: Label): Fixture => {
	const f = p.fixtures.get(label)
	assert.ok(f !== undefined, `${golden} holds no contract ${label}`)
	return f
}

/** A contract's id, as its bytes. */
const idOf = (p: Printed, label: Label): Buffer => Buffer.from(fixture(p, label).id, "hex")

/** A contract's one member, as its bytes. */
const memberOf = (p: Printed, label: Label): Buffer => Buffer.from(fixture(p, label).member, "hex")

/** A `bytea` cell as read back (`\\x<hex>`): the label of the contract whose id or member it is. */
const labelOf = (p: Printed, cell: string): string => {
	const hex = Str.slice(2)(cell)
	const found = Arr.findFirst(
		Arr.fromIterable(p.fixtures.entries()),
		([, f]) => f.id === hex || f.member === hex
	)
	return Option.match(found, { onNone: () => cell, onSome: ([label]) => label })
}

const checkInstallation = (p: Printed) => (client: Pg.Client) =>
	Effect.gen(function* () {
		const state = yield* rows(client, stmt(p, "installation"), [], "the installation")
		const accepted = yield* rows(client, stmt(p, "accepted"), [], "the accepted contracts")
		return `${Arr.join(
			Arr.map(state, (s) => Str.split(s, "|")[0]),
			""
		)}|{${Arr.join(
			Arr.sort(
				Arr.map(accepted, (a) => labelOf(p, a)),
				Order.String
			),
			","
		)}}`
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
			...Arr.flatMap(
				Arr.dedupe([f.contract, ...f.accepted]),
				(c): ReadonlyArray<readonly [string, ReadonlyArray<unknown>]> => [
					[stmt(p, "contract"), [idOf(p, c)]],
					[stmt(p, "member"), [idOf(p, c), fixture(p, c).login, memberOf(p, c)]]
				]
			),
			[stmt(p, "generation"), [f.ordinal, f.folder, idOf(p, f.contract)]],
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
				[idOf(p, c)]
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

/** PostgreSQL's SHA-256 over a vector's parts, each framed by int8send of its length: hex. */
const framed = (client: Pg.Client, v: Vector) => {
	const frames = Arr.map(
		v.parts,
		(_, i) => `int8send(octet_length($${String(i + 1)}::bytea)::int8) || $${String(i + 1)}::bytea`
	)
	const bytes = frames.length === 0 ? "''::bytea" : Arr.join(frames, " || ")
	return sh(
		client,
		`SELECT encode(sha256(${bytes}), 'hex')`,
		Arr.map(v.parts, (h) => Buffer.from(h, "hex"))
	)
}

/** An internals function called with its arguments as parameters, by whoever `client` connected as. */
const call = (client: Pg.Client, name: string, values: ReadonlyArray<unknown>) =>
	sh(
		client,
		`SELECT ${schema}.${name}(${Arr.join(
			Arr.map(values, (_, i) => `$${String(i + 1)}`),
			", "
		)})`,
		values
	)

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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
/**
 * The internals installed, and the login's USAGE on their schema, which Migrate.AdminFunctions.internalsObjects grants
 * an installation's logins.
 */
const installed = (p: Printed, client: Pg.Client) =>
	Effect.forEach(
		[...p.ddl, ...p.functions, `GRANT USAGE ON SCHEMA ${schema} TO "l__Shop__web"`],
		(sql) => rows(client, sql, [], `install: ${sql}`),
		{ discard: true }
	)

/** A session as the installation's login, on `database`. */
const loginSession = (member: PgMember, database: string) =>
	Effect.acquireRelease(
		Effect.promise(() => {
			const client = new Pg.Client({ ...superuser(member, database), user: "l__Shop__web" })
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** The internals installed as printed: every object Migrate.AdminFunctions.internalsObjects makes, in its order. */
const installed = (p: Printed, client: Pg.Client) =>
	Effect.forEach(p.ddl, (sql) => rows(client, sql, [], `install: ${sql}`), { discard: true })

/** The installation's web login. */
const web = "l__Shop__web"

/** A session as the login `user`, on `database`. */
const loginSession = (member: PgMember, database: string, user: string) =>
	Effect.acquireRelease(
		Effect.promise(() => {
			const client = new Pg.Client({ ...superuser(member, database), user })
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			return client.connect().then(() => client)
		}),
		(client) => Effect.promise(() => client.end())
	)

const tables = (client: Pg.Client, name: string) =>
	Effect.map(
		rows(client, "SELECT count(*)::text FROM pg_tables WHERE tablename = $1", [name], name),
		(r) => r[0] ?? ""
	)

const generations = (p: Printed, client: Pg.Client) =>
	Effect.map(rows(client, stmt(p, "generations"), [], "generations"), (r) =>
		Arr.map(r, (g) => Str.split(g, "|")[1] ?? "")
	)

/** Every lease, `<deployment>|<its member's label>`, the login another than the web login's named before it. */
const leases = (p: Printed, client: Pg.Client) =>
	Effect.map(rows(client, stmt(p, "live"), [], "live"), (r) =>
		Arr.map(r, (row) => {
			const [deployment, login = "", member = ""] = Str.split(row, "|")
			return `${deployment}|${login === "l__Shop__web" ? "" : `${login}:`}${labelOf(p, member)}`
		})
	)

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
				sh(c, `GRANT CONNECT ON DATABASE "${database}" TO "l__Shop__web"`, []),
				"",
				"the login connects again"
			)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			const w = yield* loginSession(member, database)
			const w2 = yield* loginSession(member, database)
=======
			const w = yield* loginSession(member, database, web)
			const w2 = yield* loginSession(member, database, web)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
			const w = yield* loginSession(member, database, web)
			const w2 = yield* loginSession(member, database, web)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			const w = yield* loginSession(member, database, web)
			const w2 = yield* loginSession(member, database, web)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			const w = yield* loginSession(member, database, web)
			const w2 = yield* loginSession(member, database, web)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			yield* Effect.forEach(
				p.vectors,
				(v) =>
					is(
						framed(c, v),
						v.digest,
						`PostgreSQL's sha256 over int8send frames is grizzle's framed digest (${v.label})`
					),
				{ discard: true }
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
				accepted: ["A", "C", "X"],
				receipts: [],
				ddl: []
			}
			yield* is(folder(f2), "committed", "the zero-file restamp C")
			yield* is(state(c), "ready|{A,C,X}", "ready, accepting A, C and X")
			yield* is(
				Effect.map(rows(c, stmt(p, "members"), [], "members"), (r) =>
					Arr.join(
						Arr.sort(
							Arr.map(r, (row) => {
								const [contract, login = "", member = ""] = Str.split(row, "|")
								return `${labelOf(p, contract)}:${login}:${labelOf(p, member)}`
							}),
							Order.String
						),
						","
					)
				),
				"A:l__Shop__web:A,C:l__Shop__web:C,X:l__Shop__other:X",
				"the members read back under the lock are exactly the accepted contracts', each written once"
			)
			yield* is(
				sh(c, stmt(p, "accept"), [idOf(p, "Q")]),
				"fails 23503",
				"an accepted contract the internals do not hold"
			)
			yield* is(
				sh(c, stmt(p, "contract"), [Buffer.from([1, 2, 3])]),
				"fails 23514",
				"a contract id that is not 32 bytes"
			)
			yield* is(
				sh(c, stmt(p, "receipt"), [9, "9_ghost", "x.sql", Buffer.from([9])]),
				"fails 23503",
				"a receipt of no generation"
			)
			yield* is(
				sh(c, stmt(p, "generation"), [1, "3_again", idOf(p, "A")]),
				"fails 23505",
				"a repeated ordinal"
			)
			yield* is(
				sh(c, stmt(p, "generation"), [2, "2_restamp", idOf(p, "A")]),
				"fails 23505",
				"a repeated folder"
			)

			yield* is(
				sh(c, `UPDATE ${schema}.installation SET state = 'half'`, []),
				"fails 23514",
				"a state no statement writes"
			)
			yield* is(
				call(w, "lease_binding", ["prior", memberOf(p, "A")]),
				"t",
				"a lease of an accepted member"
			)
			yield* is(
				call(w, "lease_binding", ["restamped", memberOf(p, "C")]),
				"t",
				"a lease of the restamp"
			)
			yield* is(
				call(w, "lease_binding", ["restamped", memberOf(p, "C")]),
				"t",
				"registering it again"
			)
			yield* is(
				live,
				"prior|A,restamped|C",
				"both leases stand, once each, under the calling login"
			)
			yield* is(sh(c, stmt(p, "drain"), ["prior"]), "", "drain")
			yield* is(live, "restamped|C", "a drain ends the deployment's leases alone")
			yield* is(
				call(w, "lease_binding", ["stray", memberOf(p, "Q")]),
				"fails GZ001",
				"a lease of a member no accepted contract holds"
			)
			yield* is(
				call(w, "diagnose", [memberOf(p, "Q")]),
				"NotInstalled",
				"diagnose: no generation's contract holds it"
			)
			yield* is(call(w, "diagnose", [memberOf(p, "C")]), "Behind", "diagnose: accepted while ready")
			yield* is(call(w, "fence", [memberOf(p, "C")]), "t", "the fence passes an accepted member")
			yield* is(
				call(w, "fence", [memberOf(p, "Q")]),
				"fails GZ001",
				"the fence refuses one not accepted"
			)
			yield* is(
				call(w, "fence", [memberOf(p, "X")]),
				"fails GZ001",
				"the fence refuses a member an accepted contract holds for another login: it checks session_user"
			)
			yield* is(
				call(c, "fence", [memberOf(p, "C")]),
				"fails GZ001",
				"a session of another role is refused the web login's member"
			)
			yield* is(
				Effect.map(
					rows(c, stmt(p, "handshake"), [], "the handshake"),
					(r) =>
						Arr.map(r, (row) => {
							const cells = Str.split(row, "|")
							return `${cells[1] ?? ""}|${String(cells.length)}`
						})[0] ?? ""
				),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
				"Off|10",
				"the handshake statement answers its ten facts, the recorded mode Off"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				"Off|11",
				"the handshake statement answers its eleven facts, the recorded mode Off"
			)
			yield* is(
				sh(w, stmt(p, "cacheProbeRead"), []),
				"0",
				"the login reads the cache probe install wrote"
			)
			yield* is(sh(w, stmt(p, "cacheProbeBump"), []), "1", "the bump answers the counter it moved")
			yield* is(
				sh(w, stmt(p, "cacheProbeRead"), []),
				"1",
				"read after the bump: an uncached binding answers the new count"
			)
			yield* is(
				sh(w, `SELECT id::text FROM ${schema}.cache_probe`, []),
				"fails 42501",
				"the login may read the counter alone"
			)
			yield* is(
				sh(w, `UPDATE ${schema}.cache_probe SET n = 0`, []),
				"fails 42501",
				"only cache_probe_bump moves the counter"
			)
			yield* is(
				sh(w, stmt(p, "recordVerdict"), ["Off", "s_a", "Held", ["first"]]),
				"t",
				"the login stores a verdict"
			)
			yield* is(
				sh(w, stmt(p, "recordVerdict"), ["Off", "s_a", "Drifted", ["second", "notes"]]),
				"t",
				"a second verdict on the same mode and statement"
			)
			yield* is(
				sh(w, stmt(p, "recordVerdict"), ["On", "s_a", "Held", []]),
				"t",
				"a verdict under the other mode"
			)
			yield* is(
				sh(
					c,
					`SELECT mode, statement, verdict, notes::text FROM ${schema}.plan_verdict ORDER BY mode, statement`,
					[]
				),
				"Off|s_a|Drifted|{second,notes},On|s_a|Held|{}",
				"each mode and statement holds its latest verdict alone"
			)
			yield* is(
				sh(w, `SELECT verdict FROM ${schema}.plan_verdict`, []),
				"fails 42501",
				"the login writes verdicts only through record_plan_verdict"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
			yield* is(call(w, "diagnose", [memberOf(p, "C")]), "Migrating", "diagnose: fenced")
			yield* is(
				call(w, "fence", [memberOf(p, "C")]),
				"fails GZ001",
				"the fence refuses every binding while migrating"
			)
			const otherPid = yield* pidOf(w2)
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
			const during = call(w2, "lease_binding", ["during", memberOf(p, "C")]).pipe(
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
			yield* is(
				call(w, "diagnose", [memberOf(p, "C")]),
				"Migrated",
				"diagnose: applied and no longer accepted"
			)
			yield* is(sh(c, "BEGIN", []), "", "begin")
			yield* is(sh(c, p.lock, []), "", "the lock")
			const pending = yield* Effect.forkScoped(
				call(w2, "lease_binding", ["late", memberOf(p, "D")])
			)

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
			const back: Folder = {
				move: "serveFromReady",
				ordinal: 3,
				folder: "4_back",
				contract: "A",
				accepted: ["A", "D"],
				receipts: [],
				ddl: []
			}
			yield* is(
				folder(back),
				"committed",
				"a folder returning to a prior contract is a generation of its own"
			)
			yield* is(
				Effect.map(rows(c, stmt(p, "generations"), [], "generations"), (r) =>
					Arr.join(
						Arr.map(r, (g) => labelOf(p, Str.split(g, "|")[0])),
						","
					)
				),
				"A,C,D,A",
				"A, C, D and A again, each generation its own"
			)
			yield* is(call(w, "fence", [memberOf(p, "A")]), "t", "A's binding is accepted again")
		})
	)

/** Bjorn's recovery sequence on its own database: only a rollback or the fixed retry leaves a committed Migrating. */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** Each form a call's transaction opens in (packages/run's beginOf): a write, a plain read, a snapshot read. */
const callForms = [
	["READ COMMITTED write", "BEGIN"],
	["plain read", "BEGIN READ ONLY"],
	["REPEATABLE READ read", "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY"]
] as const

/** The forms a watch hub round opens (packages/run hub.ts): a poll's snapshot and a collection's write. */
const hubForms = [
	["hub poll", "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY"],
	["hub collection", "BEGIN"]
] as const

/**
 * The call gate against a retirement for the watch hub, whose login holds USAGE on the internals schema and SELECT on
 * the gate alone (test/pg/watch/hub.fixtures.ts hubSetup), in each form a hub round opens. Admin first: the round's
 * gate waits for the retirement's COMMIT, and the round's snapshot then holds the retirement's transaction as
 * committed. Round first: a round holding the gate makes the retirement's barrier fail at once (55P03).
 */
const hubRound = (
	p: Printed,
	member: PgMember,
	database: string,
	c: Pg.Client,
	observer: Pg.Client,
	accept: (label: Label) => Effect.Effect<unknown>
) =>
	Effect.scoped(
		Effect.gen(function* () {
			const hub = `${database}_hub`
			yield* Effect.acquireRelease(
				Effect.forEach(
					[
						`CREATE ROLE "${hub}" LOGIN`,
						`GRANT USAGE ON SCHEMA ${schema} TO "${hub}"`,
						`GRANT SELECT ON ${schema}.call_gate TO "${hub}"`
					],
					(sql) => rows(c, sql, [], sql),
					{ discard: true }
				),
				() =>
					Effect.forEach(
						[
							`REVOKE ALL ON ${schema}.call_gate FROM "${hub}"`,
							`REVOKE ALL ON SCHEMA ${schema} FROM "${hub}"`,
							`DROP ROLE "${hub}"`
						],
						(sql) => ran(c, sql, []),
						{ discard: true }
					)
			)
			const h = yield* loginSession(member, database, hub)
			const pid = yield* pidOf(h)
			for (const [form, begin] of hubForms) {
				yield* Effect.forEach(
					["BEGIN", stmt(p, "retirementLock"), stmt(p, "withdraw")],
					(sql) => rows(c, sql, [], `${form}: ${sql}`),
					{ discard: true }
				)
				yield* rows(c, stmt(p, "accept"), [idOf(p, "C")], `${form}: accept C`)
				const [retirement] = yield* rows(
					c,
					"SELECT pg_current_xact_id()::text",
					[],
					`${form}: the retirement's xid`
				)
				yield* rows(h, begin, [], `${form}: ${begin}`)
				const gated = yield* Effect.forkScoped(ran(h, stmt(p, "callGate"), []))
				yield* waits(observer, pid, `${form}: the round's gate behind the retirement`)
				yield* rows(c, "COMMIT", [], `${form}: the retirement commits`)
				yield* is(
					gated.pipe(Fiber.join, Effect.map(shown)),
					"",
					`${form}: the gate taken after the retirement commits`
				)
				yield* is(
					sh(h, "SELECT pg_visible_in_snapshot($1::xid8, pg_current_snapshot())::text", [
						retirement
					]),
					"true",
					`${form}: a round gated after the retirement reads in a snapshot that holds it`
				)
				yield* ran(h, "ROLLBACK", [])
				yield* accept("A")
				yield* rows(h, begin, [], `${form}: ${begin}`)
				yield* is(sh(h, stmt(p, "callGate"), []), "", `${form}: the round takes the gate`)
				yield* rows(c, "BEGIN", [], `${form}: BEGIN`)
				yield* is(
					sh(c, stmt(p, "retirementLock"), []),
					"fails 55P03",
					`${form}: the retirement refuses while a round holds the gate`
				)
				yield* ran(c, "ROLLBACK", [])
				yield* ran(h, "ROLLBACK", [])
			}
		})
	)

/**
 * The call gate against a retirement, both ways, in every form a call opens (MG's PG19 race): a call locks the gate
 * right after BEGIN, before any snapshot. Admin first: the retirement holds its barrier, a call's gate waits for its
 * COMMIT, and the call's fence then refuses the retired contract A (GZ001), never answering from a snapshot taken before
 * the retirement. Call first: a call holding the gate makes the retirement's barrier fail at once (55P03). Then the same
 * race for a watch hub round (hubRound).
 */
const gateRace = (p: Printed, member: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const c = yield* session(member, database)
			const observer = yield* session(member, database)
			yield* installed(p, c)
			yield* is(
				folderOn(
					p,
					c,
					{
						move: "install",
						ordinal: 0,
						folder: "1_init",
						contract: "A",
						accepted: ["A", "C"],
						receipts: [],
						ddl: []
					},
					Effect.void
				),
				"committed",
				"A and C accepted"
			)
			const w = yield* loginSession(member, database, web)
			const pid = yield* pidOf(w)
			const accept = (label: Label) =>
				Effect.forEach(["BEGIN", p.lock], (sql) => rows(c, sql, [], sql), {
					discard: true
				}).pipe(
					Effect.andThen(rows(c, stmt(p, "accept"), [idOf(p, label)], "accept")),
					Effect.andThen(rows(c, "COMMIT", [], "COMMIT"))
				)
			for (const [form, begin] of callForms) {
				yield* Effect.forEach(
					["BEGIN", stmt(p, "retirementLock"), stmt(p, "withdraw")],
					(sql) => rows(c, sql, [], `${form}: ${sql}`),
					{ discard: true }
				)
				yield* rows(c, stmt(p, "accept"), [idOf(p, "C")], `${form}: accept C`)
				yield* rows(w, begin, [], `${form}: ${begin}`)
				const gated = yield* Effect.forkScoped(ran(w, stmt(p, "callGate"), []))
				yield* waits(observer, pid, `${form}: the call's gate behind the retirement`)
				yield* rows(c, "COMMIT", [], `${form}: the retirement commits`)
				yield* is(
					gated.pipe(Fiber.join, Effect.map(shown)),
					"",
					`${form}: the gate taken after the retirement commits`
				)
				yield* is(
					call(w, "fence", [memberOf(p, "A")]),
					"fails GZ001",
					`${form}: a call gated after A's retirement is refused A, never answered from an earlier snapshot`
				)
				yield* ran(w, "ROLLBACK", [])
				yield* accept("A")
				yield* rows(w, begin, [], `${form}: ${begin}`)
				yield* is(sh(w, stmt(p, "callGate"), []), "", `${form}: the call takes the gate`)
				yield* rows(c, "BEGIN", [], `${form}: BEGIN`)
				yield* is(
					sh(c, stmt(p, "retirementLock"), []),
					"fails 55P03",
					`${form}: the retirement refuses while a call holds the gate`
				)
				yield* ran(c, "ROLLBACK", [])
				yield* is(call(w, "fence", [memberOf(p, "A")]), "t", `${form}: the call still serves A`)
				yield* ran(w, "ROLLBACK", [])
			}
			yield* hubRound(p, member, database, c, observer, accept)
		})
	)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
					contract: "Q",
					accepted: ["Q"],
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			const w = yield* loginSession(member, database)
=======
			const w = yield* loginSession(member, database, web)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
			const w = yield* loginSession(member, database, web)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			const w = yield* loginSession(member, database, web)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			const w = yield* loginSession(member, database, web)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			yield* is(call(w, "fence", [memberOf(p, "C")]), "fails GZ001", "the fence stays")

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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
						yield* onDatabase(
							clone.member,
							clone.name,
							`${clone.name}_gate`,
							gateRace(p, clone.member, `${clone.name}_gate`)
						).pipe(Effect.ensuring(dropRoles(p, clone.member, clone.name)))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
					})
				),
		oracle: { kind: "specification", name: "Grizzle.Migrate.Admin's and AdminFunctions' specs" },
		box: "the internals of one installation (root Shop) on a fresh database: every state move, the internals functions, both registration orders, and Bjorn's recovery sequence on a database of its own",
		kept: [],
		kills: [
			{
				file: "compiler/ddl/test/golden/admin.Shop.sql",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
				original:
					"WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0))\t",
				replacement: "WHERE g__2.contract = g__1.contract AND (g__2.member = p__0))\t",
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				original: 'callGate\t\tLOCK TABLE "__grizzle__Shop".call_gate IN ACCESS SHARE MODE',
				replacement: "callGate\t\tSHOW server_version",
				why: "A call takes no gate before its snapshot: its fence answers a retired contract from a snapshot taken before the retirement committed."
			},
			{
				file: "compiler/ddl/test/golden/admin.Shop.sql",
				original:
					"WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0))) THEN",
				replacement: "WHERE g__2.contract = g__1.contract AND (g__2.member = p__0))) THEN",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				why: "The fence checks the member alone, not the calling login, so a login passes with a member an accepted contract holds for another login."
			}
		]
	}
)
