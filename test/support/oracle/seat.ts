import { Array as Arr, Context, Effect, Option } from "effect"
import type { SchemaName } from "#compiler/core/identity.ts"
import { parsedSchemaName } from "#test/support/kernel/naming.ts"
import { messageOf } from "#test/support/message.ts"
import { elementAt } from "#test/support/oracle/pick.ts"
import type { PgConnection, PipelineRefused } from "#test/support/pg.ts"
import { pgErrorFields } from "#test/support/substrate/errors.ts"
import type { RolledBack } from "#test/support/substrate/substrate.ts"

/** A statement of a case's setup, and the stage of the harness's own closed union `S` its refusal is reported under. */
export interface Staged<S extends string> {
	readonly stage: S
	readonly sql: string
}

/** Each statement under one stage. */
export const staged = <S extends string>(
	stage: S,
	statements: ReadonlyArray<string>
): ReadonlyArray<Staged<S>> => Arr.map(statements, (sql) => ({ stage, sql }))

/** A statement PostgreSQL refused: the stage it was staged under, and PostgreSQL's message with the statement. */
export interface Refusal<S extends string> {
	readonly stage: S
	readonly message: string
}

/** A failure of a statement as one line: PostgreSQL's SQLSTATE, message and DETAIL, or the error's own message. */
export const sqlMessage = (error: unknown): string => {
	const fields = pgErrorFields(error)
	if (fields !== undefined) {
		return `${fields.code}: ${fields.message}${Option.match(fields.detail, { onNone: () => "", onSome: (detail) => ` (${detail})` })}`
	}
	return messageOf(error)
}

/**
 * Statements in one flush (PgConnection pipeline), their answers discarded: the first refusal as `failed` reports it,
 * at its statement's stage, with PostgreSQL's message and the statement's text.
 */
export const runStaged = <S extends string, E>(
	session: PgConnection,
	statements: ReadonlyArray<Staged<S>>,
	failed: (refusal: Refusal<S>) => E
): Effect.Effect<void, E> =>
	session.pipeline(Arr.map(statements, (s) => s.sql)).pipe(
		Effect.mapError((refused: PipelineRefused) => {
			const at = elementAt(statements, refused.index, "the refused statement")
			return failed({ stage: at.stage, message: `${sqlMessage(refused.error)}\n${at.sql}` })
		}),
		Effect.asVoid
	)

/** A reading's own statements, at stage "reading": its savepoint, set before it and rolled back to after it. */
const readingOpened = staged("reading", ["SAVEPOINT grizzle_oracle_reading"])

const readingUndone = staged("reading", [
	"ROLLBACK TO SAVEPOINT grizzle_oracle_reading",
	"RELEASE SAVEPOINT grizzle_oracle_reading"
])

/**
 * Where an oracle case runs (runner.ts runOracle and every helper of it): its database, a schema name of the case's
 * own, and one reading of the case, undone after it.
 */
interface OracleSeatShape {
	readonly database: string
	/** A unique schema name under `label`, which no other case takes, parsed by the naming door's rule for schemas. */
	readonly schema: (label: string) => Effect.Effect<SchemaName>
	/**
	 * One reading of the case: `opening` sent in one flush with the savepoint the reading runs under, then `body` on the
	 * reading's session, then the savepoint rolled back to and released, whatever the body ended with. A refusal of the
	 * opening or of the undoing is `failed`'s; an undoing refused after a body that succeeded fails the reading, and
	 * after one that failed joins the body's cause, never dropped.
	 */
	readonly reading: <S extends string, A, E, F>(
		opening: ReadonlyArray<Staged<S>>,
		failed: (refusal: Refusal<S | "reading">) => F,
		body: (session: PgConnection) => Effect.Effect<A, E>
	) => Effect.Effect<A, E | F>
}

export class OracleSeat extends Context.Service<OracleSeat, OracleSeatShape>()(
	"grizzle-workspace/test/support/oracle/seat/OracleSeat"
) {
	/**
	 * An oracle case in the case's one rolled-back transaction on the worker's own clone (Substrate.rolledBack): a
	 * reading runs on the transaction's connection itself (RolledBack `bare`) under a savepoint of its own, rolled back
	 * to after it; a schema name is the transaction's to allocate, and what the case creates under it is rolled back
	 * with the transaction. Nothing a case installs or reads outlives it.
	 */
	static readonly rolledBack = (held: RolledBack<unknown>): OracleSeatShape => ({
		database: held.database,
		schema: (label) => Effect.map(held.schema(label), parsedSchemaName),
		reading: <S extends string, A, E, F>(
			opening: ReadonlyArray<Staged<S>>,
			failed: (refusal: Refusal<S | "reading">) => F,
			body: (session: PgConnection) => Effect.Effect<A, E>
		): Effect.Effect<A, E | F> =>
			Effect.onExit(
				Effect.andThen(
					runStaged<S | "reading", F>(held.bare, [...readingOpened, ...opening], failed),
					body(held.bare)
				),
				() => runStaged<S | "reading", F>(held.bare, readingUndone, failed)
			)
	})
}
