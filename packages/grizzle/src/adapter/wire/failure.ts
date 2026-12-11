import * as Predicate from "effect/Predicate"
import { type ReportedText, ServerError, unsaid } from "#adapter/errors/failures.ts"
import type { PgDatabaseError } from "#adapter/types/driver.ts"
import { Sqlstate } from "#compiler/plan/runtime.ts"

/**
 * An ErrorResponse as grizzle keeps it: the server's error, refused, after which the session goes on, or terminated,
 * after which the server ends the session (FATAL, PANIC).
 */
export type ServerAnswer =
	| { readonly _tag: "refused"; readonly error: ServerError }
	| { readonly _tag: "terminated"; readonly error: ServerError }

/** A field of pg's DatabaseError as the ErrorResponse said it: its text, or unsaid where pg holds none. */
const saidOf = (field: unknown): ReportedText =>
	Predicate.isString(field) ? { _tag: "Said", text: field } : unsaid

/** The severities after which the server closes the session. */
const fatalSeverities: ReadonlySet<string> = new Set(["FATAL", "PANIC"])

/**
 * The driver's DatabaseError read, once, into ServerError's one constructor, as the server gave it (its SQLSTATE,
 * message, routine, DETAIL, HINT, CONTEXT and identity fields, an empty one naming nothing), refused or terminated by its severity, or
 * undefined when it carries no SQLSTATE. The outcome mapping (key-law map, DETAIL codec, transient failures) belongs
 * to the operation that ran the statement.
 */
export const serverFailure = (error: PgDatabaseError): ServerAnswer | undefined => {
	const code = Predicate.isString(error.code) ? Sqlstate.parse(error.code) : undefined
	if (code === undefined) {
		return undefined
	}
	const kept = new ServerError({
		sqlstate: code,
		message: error.message,
		routine: saidOf(error.routine),
		constraint: saidOf(error.constraint),
		schema: saidOf(error.schema),
		table: saidOf(error.table),
		column: saidOf(error.column),
		dataType: saidOf(error.dataType),
		detail: saidOf(error.detail),
		hint: saidOf(error.hint),
		where: saidOf(error.where)
	})
	return Predicate.isString(error.severity) && fatalSeverities.has(error.severity)
		? { _tag: "terminated", error: kept }
		: { _tag: "refused", error: kept }
}
