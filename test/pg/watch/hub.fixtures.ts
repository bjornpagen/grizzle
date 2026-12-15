/**
 * The blind hub's installation for test/pg/watch/hub: the two functions exactly as Grizzle.Watch.Hub prints them (the
 * watch test's `print-hub`: their parameters, OUT columns and bodies over the e2e watches, itemsByTag routed by tag and
 * copies whole, in the root `Web`), installed as the admin install does, SECURITY DEFINER of the internals role, the
 * hub's login holding EXECUTE on them alone. Its tables are the ones the bodies name: the change tables
 * `"__grizzle__Web"."ch__Web__Tag"(__xact, "tag")` and `"ch__Web__Item"(__xact)`, each keyed on all its columns, and the floor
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
		`CREATE TABLE ${schema}."ch__Web__Tag" (__xact xid8 NOT NULL, "tag" text NOT NULL, PRIMARY KEY (__xact, "tag"))`,
		`CREATE TABLE ${schema}."ch__Web__Item" (__xact xid8 NOT NULL, PRIMARY KEY (__xact))`,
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

<<<<<<< 537d4cc755565a5df2e40be62878332ab78a4c3c
<<<<<<< beeeb7d72d04ccf9300f0b8bf165022e1c31b3e2
const watchTest = new URL("../../../compiler/test/build/tools/grizzle-watch-test", import.meta.url)
	.pathname
=======
const watchTest = new URL(
	"../../../compiler/test/build/tools/ir/grizzle-watch-test",
	import.meta.url
).pathname
<<<<<<< a1bf98ddf84faa9291886a40a9ccc64af4766843
>>>>>>> 6e62e0025493a6712eeb83c7b2fc5d1bc16ffe2d
=======
const watchTest = new URL("../../../compiler/test/build/tools/grizzle-watch-test", import.meta.url)
	.pathname
>>>>>>> 58730ba2ab61ee1553d9feacaf814429e94ea39c
const watchTestDirectory = new URL("../../../compiler/ir/test", import.meta.url).pathname
=======
const watchTestDirectory = new URL("../../../compiler/test/ir", import.meta.url).pathname
>>>>>>> 1d352205edeebcaf57a7bb43ebfeb96df7de88d9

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
