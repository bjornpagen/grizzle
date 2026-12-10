import type { PgErrorFields } from "#test/support/substrate/errors.ts"
import type { TextRows } from "#test/support/substrate/substrate.ts"

/**
 * What a direct session does in one step. A transaction begins READ COMMITTED (Begin), or with the modes its own BEGIN
 * states (BeginAs).
 *
 * BeginAs is the BEGIN a Db sends from its served file (served/forms.ts ServedSession `begin`, printed as sql/print.ts
 * prints a begin control): one statement that states the transaction's isolation level and, for a read, READ ONLY,
 * never a BEGIN followed by a SET TRANSACTION, which no client sends. A direct transaction's first
 * move is its BEGIN together with its first statement (schedules/interleave.ts), which is faithful in real time too:
 * PostgreSQL takes a transaction's snapshot at its first statement, not at its BEGIN, so a transaction that commits
 * between the two is visible to it, and its range begins with that statement.
 */
export type DirectAction =
	| { readonly _tag: "Sql"; readonly sql: string }
	| { readonly _tag: "Begin" }
	| { readonly _tag: "BeginAs"; readonly sql: string }
	| { readonly _tag: "Commit" }
	| { readonly _tag: "Rollback" }

/** How a direct transaction begins: READ COMMITTED, or with the modes its BEGIN states (DirectAction). */
export type DirectBegin = Extract<DirectAction, { readonly _tag: "Begin" | "BeginAs" }>

/** A transaction's BEGIN ISOLATION LEVEL READ COMMITTED. */
export const beginReadCommittedAction: DirectBegin = { _tag: "Begin" }

/**
 * What a direct step, an observer check or an explorer move did. A defect or interruption is not an outcome: it ends
 * the schedule as a defect.
 */
export type ScheduleOutcome =
	| { readonly _tag: "Ok"; readonly rows: TextRows; readonly rowCount: number }
	| { readonly _tag: "PgError"; readonly fields: PgErrorFields }
	| { readonly _tag: "RolledBack"; readonly command: string }
	| { readonly _tag: "Failed"; readonly error: unknown }

/** A judgment of one typed result. `shown` renders the result for messages only; it is never compared. */
export type Verdict =
	| { readonly _tag: "Meets"; readonly shown: string }
	| { readonly _tag: "Misses"; readonly shown: string; readonly why: string }

/** What a step must produce, judged on its typed result. */
export type Expectation<A> = (actual: A) => Verdict

/** What a step did: a direct step's or check's outcome, or a move interrupted where it waited on a lock. */
export type StepOutcome = ScheduleOutcome | { readonly _tag: "Interrupted" }
