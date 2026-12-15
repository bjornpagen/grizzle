/**
 * The blind hub's installation for test/pg/watch/hub: the two functions exactly as Grizzle.Watch.Hub prints them (the
 * watch test's `print-hub`: their parameters, OUT columns and bodies over the e2e watches, itemsByTag routed by tag and
 * copies whole, in the root `Web`), installed as the admin install does, SECURITY DEFINER of the internals role, the
 * hub's login holding EXECUTE on them alone. Its tables are the ones the bodies name: the change tables
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
 * `"__grizzle__Web"."ch__Web__Tag"(__xact, "tag")` and `"ch__Web__Item"(__xact)`, and the floor
=======
 * `"__grizzle__Web"."ch__Web__Tag"(__xact, "tag")` and `"ch__Web__Item"(__xact)`, each keyed on all its columns, and the floor
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
 * `"__grizzle__Web"."ch__Web__Tag"(__xact, "tag")` and `"ch__Web__Item"(__xact)`, each keyed on all its columns, and the floor
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
 * `"__grizzle__Web"."ch__Web__Tag"(__xact, "tag")` and `"ch__Web__Item"(__xact)`, each keyed on all its columns, and the floor
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * `"__grizzle__Web".installation("watchFloor")`.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, Stream, String as Str } from "effect"
import { ChildProcess } from "effect/process"

/** One printed hub function: its parameters, its OUT columns (none for a void one) and its body. */
interface PrintedFunction {
	readonly params: string
	readonly out: string
	readonly body: string
}

const schema = `"__grizzle__Web"`

/** The roles, tables and the two functions of the hub over `database`'s cluster-unique role names. */
export const hubSetup = (
	database: string,
	poll: PrintedFunction,
	gc: PrintedFunction
): ReadonlyArray<string> => {
	const internals = `"${database}_internals"`
	const hub = `"${database}_hub"`
	const pollSignature = `${schema}.watch_poll(${poll.params}${poll.out === "" ? "" : `, ${poll.out}`})`
	return [
		`CREATE ROLE ${internals} NOLOGIN`,
		`CREATE ROLE ${hub} LOGIN`,
		`CREATE SCHEMA ${schema} AUTHORIZATION ${internals}`,
		`REVOKE ALL ON SCHEMA ${schema} FROM PUBLIC`,
		`CREATE TABLE ${schema}.installation ("watchFloor" xid8 NOT NULL)`,
		`INSERT INTO ${schema}.installation ("watchFloor") VALUES (pg_current_xact_id())`,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
		`CREATE TABLE ${schema}."ch__Web__Tag" (__xact xid8 NOT NULL, "tag" text NOT NULL)`,
		`CREATE INDEX "ch__Web__Tag__xid" ON ${schema}."ch__Web__Tag" (__xact)`,
		`CREATE TABLE ${schema}."ch__Web__Item" (__xact xid8 NOT NULL)`,
		`CREATE INDEX "ch__Web__Item__xid" ON ${schema}."ch__Web__Item" (__xact)`,
=======
		`CREATE TABLE ${schema}."ch__Web__Tag" (__xact xid8 NOT NULL, "tag" text NOT NULL, PRIMARY KEY (__xact, "tag"))`,
		`CREATE TABLE ${schema}."ch__Web__Item" (__xact xid8 NOT NULL, PRIMARY KEY (__xact))`,
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
		`CREATE TABLE ${schema}."ch__Web__Tag" (__xact xid8 NOT NULL, "tag" text NOT NULL, PRIMARY KEY (__xact, "tag"))`,
		`CREATE TABLE ${schema}."ch__Web__Item" (__xact xid8 NOT NULL, PRIMARY KEY (__xact))`,
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
		`CREATE TABLE ${schema}."ch__Web__Tag" (__xact xid8 NOT NULL, "tag" text NOT NULL, PRIMARY KEY (__xact, "tag"))`,
		`CREATE TABLE ${schema}."ch__Web__Item" (__xact xid8 NOT NULL, PRIMARY KEY (__xact))`,
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		`ALTER TABLE ${schema}.installation OWNER TO ${internals}`,
		`CREATE VIEW ${schema}.call_gate AS SELECT FROM ${schema}.installation WHERE false`,
		`ALTER VIEW ${schema}.call_gate OWNER TO ${internals}`,
		`ALTER TABLE ${schema}."ch__Web__Tag" OWNER TO ${internals}`,
		`ALTER TABLE ${schema}."ch__Web__Item" OWNER TO ${internals}`,
		`CREATE FUNCTION ${pollSignature} LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog BEGIN ATOMIC ${poll.body}; END`,
		`CREATE FUNCTION ${schema}.watch_gc(${gc.params}) RETURNS void LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog BEGIN ATOMIC ${gc.body}; END`,
		`ALTER FUNCTION ${schema}.watch_poll OWNER TO ${internals}`,
		`ALTER FUNCTION ${schema}.watch_gc OWNER TO ${internals}`,
		`REVOKE ALL ON FUNCTION ${schema}.watch_poll FROM PUBLIC`,
		`REVOKE ALL ON FUNCTION ${schema}.watch_gc FROM PUBLIC`,
		`GRANT USAGE ON SCHEMA ${schema} TO ${hub}`,
		`GRANT EXECUTE ON FUNCTION ${schema}.watch_poll TO ${hub}`,
		`GRANT EXECUTE ON FUNCTION ${schema}.watch_gc TO ${hub}`,
		`GRANT SELECT ON ${schema}.call_gate TO ${hub}`
	]
}

/** The hub's teardown: its schema and both roles (roles are the cluster's, the database is the test's). */
export const hubTeardown = (database: string): ReadonlyArray<string> => [
	`DROP SCHEMA ${schema} CASCADE`,
	`DROP ROLE "${database}_hub"`,
	`DROP ROLE "${database}_internals"`
]

/** The hub's login of the installation in `database`. */
export const hubLogin = (database: string): string => `${database}_hub`

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
const watchTest = new URL(
	"../../../compiler/test/build/tools/grizzle-watch-test",
	import.meta.url
).pathname
=======
const watchTest = new URL("../../../compiler/test/build/tools/grizzle-watch-test", import.meta.url)
	.pathname
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
const watchTest = new URL("../../../compiler/test/build/tools/grizzle-watch-test", import.meta.url)
	.pathname
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
const watchTest = new URL("../../../compiler/test/build/tools/grizzle-watch-test", import.meta.url)
	.pathname
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
const watchTestDirectory = new URL("../../../compiler/ir/test", import.meta.url).pathname

/**
 * The hub's two functions and its call gate (Grizzle.CallGate, the lock each round takes right after BEGIN) as the watch
 * test prints them.
 */
export const printedHub = Effect.scoped(
	Effect.gen(function* () {
		const handle = yield* ChildProcess.make(watchTest, ["print-hub"], { cwd: watchTestDirectory })
		const text = yield* handle.stdout.pipe(Stream.decodeText(), Stream.mkString)
		const exit = yield* handle.exitCode
		assert.equal(Number(exit), 0, `the watch test printed no hub: ${text}`)
		const lines = Arr.filter(Str.split(text, "\n"), Str.isNonEmpty)
		const fnOf = (name: string): PrintedFunction => {
			const line = Arr.findFirst(lines, Str.startsWith(`${name}\t`))
			if (line._tag === "None") {
				return assert.fail(`no printed ${name}`)
			}
			const [, params, out, body] = Str.split(line.value, "\t")
			return { params: params ?? "", out: out ?? "", body: body ?? "" }
		}
		const gate = Arr.findFirst(lines, Str.startsWith("gate\t"))
		if (gate._tag === "None") {
			return assert.fail("no printed gate")
		}
		const [, utility] = Str.split(gate.value, "\t")
		return { poll: fnOf("poll"), gc: fnOf("gc"), callGate: { utility: utility ?? "" } }
	})
).pipe(Effect.orDie)
