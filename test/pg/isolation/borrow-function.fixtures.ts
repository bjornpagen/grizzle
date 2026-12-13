/** What the property of borrow-function.test.ts reads: its calls of the borrow function, and the run of one. */

import { boolean, type Gen, int, map, uniqueArray } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import { keyPrefix } from "#compiler/core/certificate.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { borrowFunctionDdl, borrowFunctionName } from "#compiler/write/borrow/function.ts"
import { world } from "#test/pg/isolation/borrows.fixtures.ts"
import { pgCluster } from "#test/support/env.ts"
import type { Installed } from "#test/support/install-migrate.ts"
import { openActors } from "#test/support/schedules/actors.ts"
import { exploreEnv } from "#test/support/schedules/interleave.ts"
import type { ScheduleOutcome } from "#test/support/schedules/types.ts"
import { openSession } from "#test/support/substrate/session.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** One lock a call hands the borrow function: its id, a key's of one of two kinds, and whether it is taken exclusive. */
interface FunctionLock {
	readonly id: bigint
	readonly exclusive: boolean
}

/** A call of the borrow function: its locks, in the order of its arrays, none a borrow's that found no key. */
type FunctionCall = ReadonlyArray<FunctionLock>

export type FunctionFeature =
	| "empty arrays"
	| "one lock"
	| "several locks"
	| "a lock taken shared"
	| "a lock taken exclusive"
	| "keys of two kinds"

/** The kind of a key's id: its class field alone (write/borrow/lock.ts kindOfId). */
const kindOf = (id: bigint): bigint => BigInt.asIntN(64, id & -(2n ** 48n))

/**
 * A call: zero to five distinct keys of the kinds of classes 1 and 2, each a key's id (core/certificate.ts keyPrefix)
 * over a drawn digest, shared or exclusive, in the order a borrow statement hands them: by kind, each kind's rank its
 * class here, then by id.
 */
export const functionCalls: Gen<FunctionCall> = map(
	uniqueArray(
		int(0, 2_001),
		(n) =>
			map(boolean, (exclusive) => ({
				id: keyPrefix(1 + (n % 2)) | BigInt(Math.floor(n / 2)),
				exclusive
			})),
		{ min: 0, max: 5 }
	),
	(locks) =>
		Arr.sort(locks, (a: FunctionLock, b: FunctionLock): -1 | 0 | 1 =>
			a.id < b.id ? -1 : a.id > b.id ? 1 : 0
		)
)

const featuresOf = (call: FunctionCall): ReadonlyArray<FunctionFeature> => [
	...(call.length === 0 ? (["empty arrays"] as const) : []),
	...(call.length === 1 ? (["one lock"] as const) : []),
	...(call.length > 1 ? (["several locks"] as const) : []),
	...(Arr.some(call, (l) => !l.exclusive) ? (["a lock taken shared"] as const) : []),
	...(Arr.some(call, (l) => l.exclusive) ? (["a lock taken exclusive"] as const) : []),
	...(new Set(Arr.map(call, (l) => kindOf(l.id))).size > 1 ? (["keys of two kinds"] as const) : [])
]

/** The call's arguments as SQL: its ids' and its modes' arrays, each typed, and a reserve of none. */
const argumentsSql = (call: FunctionCall): string =>
	`'{${Arr.join(
		Arr.map(call, (l) => String(l.id)),
		","
	)}}'::pg_catalog.int8[], '{${Arr.join(
		Arr.map(call, (l) => String(l.exclusive)),
		","
	)}}'::pg_catalog.bool[], 0::pg_catalog.int8`

/** The advisory locks a backend holds, granted, each `<id> <mode>`, by id. */
const heldSql = `SELECT (CASE WHEN l.objsubid = 2 THEN l.objid::pg_catalog.int8 << 48 ELSE (l.classid::pg_catalog.int8 << 32) | l.objid::pg_catalog.int8 END)::pg_catalog.text || ' ' || l.mode FROM pg_catalog.pg_locks AS l WHERE l.pid = $1::pg_catalog.int4 AND l.locktype = 'advisory' AND l.granted ORDER BY (CASE WHEN l.objsubid = 2 THEN l.objid::pg_catalog.int8 << 48 ELSE (l.classid::pg_catalog.int8 << 32) | l.objid::pg_catalog.int8 END)`

/** The executions of statements below the top level in the database $1, as pg_stat_statements counts them. */
const nestedSql =
	"SELECT COALESCE(pg_catalog.sum(s.calls), 0)::pg_catalog.text FROM public.pg_stat_statements AS s JOIN pg_catalog.pg_database AS d ON d.oid = s.dbid WHERE d.datname = $1::pg_catalog.text AND NOT s.toplevel"

/**
 * The settings that count, for the case's database alone, every statement a function runs (pg_stat_statements, below
 * the top level too), each the owner's to set: a backend that connects after them counts them.
 */
const counted = ["compute_query_id = 'on'", "pg_stat_statements.track = 'all'"] as const

const okRows = (outcome: ScheduleOutcome, what: string) =>
	outcome._tag === "Ok"
		? Effect.succeed(outcome.rows)
		: Effect.die(new Error(`${what}: ${Formatter.format(outcome)}`))

/** The statements the borrow function's body runs, each once a call: derived from its body, never stated. */
const bodyStatements = ((body) => ("declare" in body ? body.body.length : 1))(
	borrowFunctionDdl("s")[0].body
)

/**
 * Runs `call` on `installed`: a session of the installation's role, connected after the counting settings, calls the
 * borrow function in a transaction, then reads what it holds and what ran in the call, counted from after its BEGIN,
 * whose entry into the role runs statements of its own. Its problems: the advisory locks it holds other than each of
 * the call's kinds' own locks shared and each of its ids at its mode (none at empty arrays), and statements executed
 * below the top level other than its body's own, each once (`bodyStatements`).
 */
export const runFunctionCall = (
	installed: Installed,
	call: FunctionCall,
	c: Case<FunctionFeature>
) =>
	Effect.scoped(
		Effect.gen(function* () {
			for (const f of featuresOf(call)) {
				c.note(f)
			}
			const substrate = yield* Substrate
			for (const setting of counted) {
				yield* substrate.admin.query(
					`ALTER DATABASE ${quoteIdent(substrate.database)} SET ${setting}`,
					[]
				)
			}
			const env = yield* exploreEnv(substrate)
			const statistics = yield* openSession(substrate.cluster, {
				database: pgCluster.owner,
				credentials: substrate.owner,
				label: "statement statistics"
			})
			const nested = Effect.map(statistics.values(nestedSql, [substrate.database]), (rows) =>
				String(rows[0]?.[0])
			)
			const actors = yield* openActors(substrate, {
				caller: { kind: "raw" as const, as: installed.world(world.app) }
			})
			const caller = actors.caller
			yield* caller.perform({ _tag: "Begin" })
			const before = yield* nested
			const called = yield* caller.perform({
				_tag: "Sql",
				sql: `SELECT ${quoteIdent(installed.installation.names.schema)}.${quoteIdent(borrowFunctionName)}(${argumentsSql(call)})::pg_catalog.text`
			})
			yield* okRows(called, "the borrow function's call")
			const heldRows = yield* env.observer.queryValues(heldSql, [caller.pid])
			const held = Arr.map(heldRows, (row) => String(row[0]))
			const after = yield* nested
			yield* caller.perform({ _tag: "Rollback" })
			/** Each kind's own lock shared, then each key at its mode, every kind within the budget of a reserve of none. */
			const expected = Arr.map(
				Arr.sort(
					[
						...Arr.map([...new Set(Arr.map(call, (l) => kindOf(l.id)))], (id) => ({
							id,
							exclusive: false
						})),
						...call
					],
					(a: FunctionLock, b: FunctionLock): -1 | 0 | 1 => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
				),
				(l) => `${l.id} ${l.exclusive ? "ExclusiveLock" : "ShareLock"}`
			)
			const problems = [
				...(Arr.join(held, ", ") === Arr.join(expected, ", ")
					? []
					: [
							`it holds ${Arr.join(held, ", ") || "nothing"}, where it holds ${Arr.join(expected, ", ") || "nothing"}`
						]),
				...(Number(after) - Number(before) === bodyStatements
					? []
					: [
							`statements below the top level ran ${Number(after) - Number(before)} times, where its body runs its ${String(bodyStatements)} statements once each`
						])
			]
			return problems
		})
	)
