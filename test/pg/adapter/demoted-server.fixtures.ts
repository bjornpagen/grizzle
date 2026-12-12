/** What demoted-server.test.ts reads: a Db write refused 25006 on a pooled session, then a write on the pool. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Cause, Effect, Exit, Option } from "effect"
import { nothingImmediate, oneShotStatement, writeFrame } from "#adapter/wire/batch.ts"
import type { SessionState } from "#adapter/wire/session.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { noAdvice } from "#compiler/sql/advice.ts"
import { framedNow, leaseOf } from "#test/support/deadline.ts"
import { fenceSql, prologueIn } from "#test/support/flight/model.ts"
import {
	backendPidOf,
	defaultPool,
	poolFor,
	roleDefaults,
	substrateLogin
} from "#test/support/pg/adapter/support.ts"
import { sealText, sessionFunctionsSql } from "#test/support/session-seal.ts"
import { testSql } from "#test/support/sql.ts"
import { freshSchema, Substrate } from "#test/support/substrate/substrate.ts"

/** How many statements the refused write runs before its insert: none, or one that runs. */
type Lead = "alone" | "after a read"

export const leads: Gen<Lead> = (source) => source.draw(element<Lead>(["alone", "after a read"]))

export type DemotedFeature = `a write refused 25006 ${Lead}`

/**
 * A case on a fresh clone: its schema fenced for a login of its own, a table `t (k)` the login writes, and a pool of one
 * session of the login, its session sealed by a first write. A trigger on `t` then refuses every insert 25006
 * (read_only_sql_transaction), as a node a failover left read-only refuses every write of a session sealed before it
 * was demoted (a new session there is refused at its seal, which writes); a lease writes k = 1, which it refuses. Then
 * the trigger is dropped, as the writer takes writes, and a second lease writes k = 2.
 *
 * What holds: the refused write fails as the server's refusal of its statement, 25006, and committed nothing; its
 * session is not open once its lease ended, so its pool never hands it on (wire/batch.ts demotedServer); the second
 * write lands on a session of its own, another backend, and commits.
 */
export const runDemoted = (lead: Lead, c: Case<DemotedFeature>) =>
	Effect.gen(function* () {
		const s = yield* Substrate
		const raw = yield* s.schema(freshSchema)
		const login = yield* substrateLogin(raw, "pooled", roleDefaults)
		const fence = fenceSql(raw, login.role)
		for (const { sql, params } of fence.slice(
			0,
			fence.length - sessionFunctionsSql(raw, [login.role]).length
		)) {
			yield* s.admin.query(sql, params)
		}
		const schema = quoteIdent(raw)
		const table = `${schema}."t"`
		const role = quoteIdent(login.role)
		yield* s.admin.query(`CREATE TABLE ${table} ("k" int4 PRIMARY KEY)`, [])
		yield* s.admin.query(`GRANT SELECT, INSERT ON ${table} TO ${role}`, [])
		yield* s.admin.query(
			`CREATE FUNCTION ${schema}."demoted"() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN RAISE EXCEPTION 'cannot execute INSERT in a read-only transaction' USING ERRCODE = 'read_only_sql_transaction'; END$$`,
			[]
		)
		const pool = yield* poolFor(login, {
			...defaultPool,
			seal: sealText(raw),
			pool: { kind: "kept", max: 1 }
		})
		const frame = writeFrame(prologueIn(raw), nothingImmediate, noAdvice)
		const insert = (k: number) =>
			oneShotStatement(testSql(`INSERT INTO ${table} ("k") VALUES (${String(k)})`), [])
		const read = oneShotStatement(testSql(`SELECT count(*)::text FROM ${table}`), [])
		/** The pool's one session, sealed by a write that commits nothing: k = 0, rolled back. */
		const sealed = leaseOf(pool).pipe(
			Effect.flatMap((session) =>
				framedNow(session, { ...frame, immediate: nothingImmediate, end: "ROLLBACK" }, [insert(0)])
			),
			Effect.scoped
		)
		yield* sealed
		yield* s.admin.query(
			`CREATE TRIGGER "demoted" BEFORE INSERT ON ${table} FOR EACH ROW EXECUTE FUNCTION ${schema}."demoted"()`,
			[]
		)
		const refused = yield* leaseOf(pool).pipe(
			Effect.flatMap((session) =>
				Effect.gen(function* () {
					const pid = yield* backendPidOf(session)
					const exit = yield* Effect.exit(
						framedNow(session, frame, lead === "alone" ? [insert(1)] : [read, insert(1)])
					)
					return { pid, exit, state: (): SessionState => session.state() }
				})
			),
			Effect.scoped
		)
		const failure = Exit.isFailure(refused.exit)
			? Cause.findErrorOption(refused.exit.cause)
			: Option.none()
		assert.ok(
			Option.exists(failure, (f) => f._tag === "BatchRefused" && f.failure.sqlstate === "25006"),
			`a write on a read-only node is refused 25006: ${Exit.isFailure(refused.exit) ? Cause.pretty(refused.exit.cause) : "it committed"}`
		)
		assert.notEqual(
			refused.state(),
			"open",
			"the refused write's session is retired, never handed back to its pool"
		)
		yield* s.admin.query(`DROP TRIGGER "demoted" ON ${table}`, [])
		const next = yield* leaseOf(pool).pipe(
			Effect.flatMap((session) =>
				Effect.gen(function* () {
					const pid = yield* backendPidOf(session)
					const exit = yield* Effect.exit(framedNow(session, frame, [insert(2)]))
					return { pid, exit }
				})
			),
			Effect.scoped
		)
		assert.ok(
			Exit.isSuccess(next.exit) && next.pid !== refused.pid,
			`the next write lands on a session of its own and commits: ${Exit.isFailure(next.exit) ? Cause.pretty(next.exit.cause) : "on the refused write's backend"}`
		)
		const rows = yield* s.admin.queryValues(`SELECT "k"::text FROM ${table} ORDER BY "k"`, [])
		assert.deepEqual(rows, [["2"]], "the refused write committed nothing, the next one its row")
		c.note(`a write refused 25006 ${lead}`)
	})
