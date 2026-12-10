import { Effect } from "effect"
import { openedWith } from "#adapter/db/served.ts"
import type { OpenError } from "#adapter/errors/execution.ts"
import type { DbOf, OpenOptions } from "#adapter/types/db.ts"
import type { DbLayerService, ServedRole } from "#adapter/types/layer.ts"
import type { AnyRole } from "#compiler/plan/common.ts"

/**
 * A Db over a moved clock (Db.openMoved): a test's Db whose every reading of the database's clock is exactly the
 * instant the test states for the call, so a time-dependent law (a lease's end, a claim's until, an expiry) is judged
 * and a row is stamped at the instant the test chooses, through the statements a served file runs, and no test sleeps
 * or reads a stamp it did not state. Its login's served file is compiled for a moved clock (adapter/public/compile.ts
 * compileServedMoved): every clocked read and every ChangeSet of it declares the clock's stated instant (engine
 * check/clock.ts clockInstant) and reads each instant as it, its clocked parameters' and its stamps' alike. Its served
 * login, its roles and its layer are of the moved clock (types/layer.ts ServedClock), so a production file, whose
 * programs declare no instant and read the transaction's, is never a moved Db's, and a moved file is no production Db's:
 * Db.openMoved takes a moved file's role alone and Db.open a production file's, in their types and at open, where a
 * token of the other clock's is no token (pool/served.ts readServedRole) and a layer of the other clock's is none.
 *
 * Each call of a clocked read or a change member reads `instant` once, once its input is read at its boundary, and
 * states it as the clock's instant among the call's parameters, the one value every statement of the call binds; its
 * once, its answer and its explains alike (db/handles.ts statedAt, the Db's context's clock). A call states the
 * instant exactly when its program declares it among its parameters, the one place a served file states its clock: an
 * answered read that binds no parameter to the clock compiles under the transaction's clock and declares none, and a
 * key's and a page's program never reads a clock. Every other member's calls are the served Db's own.
 */

/**
 * Db.openMoved(role, options, instant): the Db of `role` opened with `options` as Db.open opens it, over a moved clock
 * (see the header): `instant`, read once at each call of a clocked read or a change, is the instant every reading of
 * the database's clock in the call is, a count of microseconds since the Unix epoch, PostgreSQL's own resolution (a
 * millisecond is 1000n), any instant timestamptz holds, from 4714-11-24 BC to before 294277-01-01, bound in
 * PostgreSQL's own coordinate (db/handles.ts statedAt); an instant timestamptz cannot hold is refused before any
 * statement as the instant's EncodingFailure, `instantRange`, and a stamp before the
 * epoch instant's own law's (never below zero). A test that wants an instant relative to the database's own reads it
 * and states it moved (`now + 3_600_000_000n`).
 * Its role is a role of a served file compiled for a moved clock (compileServedMoved), served by that login's DbLayer.
 */
export const openMoved = <R extends AnyRole, P>(
	role: ServedRole<R, P, "moved">,
	options: OpenOptions<R>,
	instant: Effect.Effect<bigint>
): Effect.Effect<DbOf<R, P>, OpenError, DbLayerService<R, "moved">> =>
	Effect.map(
		openedWith<R, P, "moved">(role, options, { kind: "moved", instant }),
		(opened) => opened.db
	)
