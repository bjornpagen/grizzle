import { Array as Arr, Option, Result } from "effect"
import type { ApplyError } from "#adapter/errors/execution.ts"
import type { ApplyOutcome } from "#adapter/types/db.ts"

/**
 * One flight an attempt's session sent: how many statements it carried besides BEGIN, COMMIT and ROLLBACK, how it ended
 * the transaction, whether the server refused any of its queries, whether its first refusal was at COMMIT (its
 * COMMIT's, or the write's SET CONSTRAINTS ... IMMEDIATE's before it, a deferred constraint's as COMMIT's is: run.ts
 * loggedSession), and whether its COMMIT answered COMMIT.
 */
export interface Flight {
	readonly statements: number
	readonly ends: "COMMIT" | "ROLLBACK" | "kept"
	readonly refused: boolean
	readonly commitRefused: boolean
	readonly committed: boolean
}

/**
 * The two-flight property of a write attempt (run.ts applyWith): the client never decides between COMMIT and ROLLBACK
 * from rows. Every statement of the attempt, its read-backs' attachments included, is sent without waiting for any
 * result, in one flight, and its end alone in a second once every answer of the first came (adapter/wire/batch.ts
 * runCommitting): COMMIT where none was refused, ROLLBACK where PostgreSQL failed one. So a refusal, an abort or a law's
 * violation must come from a statement or the COMMIT that PostgreSQL failed, the client sends no statement after it but
 * the diagnosis of a refusal at COMMIT, and an applied outcome is every statement succeeding, then a COMMIT that
 * committed. The diagnosis (packages/grizzle/src/adapter/apply/run.ts unmatchedWitness) is one flight after an attempt
 * PostgreSQL refused at COMMIT or at its SET CONSTRAINTS ... IMMEDIATE (Flight), ending ROLLBACK, the attempt's outcome
 * a law's refusal: sent whole, it decides nothing from rows either, it commits nothing, and its rows choose only the
 * refusal's witness.
 *
 * Why an attempt's flights show a decision taken from rows (see the header); none when it holds.
 */
export const batchProblems = (
	flights: ReadonlyArray<Flight>,
	result: Result.Result<ApplyOutcome<unknown>, ApplyError>
): ReadonlyArray<string> => {
	const problems: Array<string> = []
	const diagnosed =
		flights.length === 3 &&
		Arr.some(flights.slice(0, 2), (f) => f.commitRefused) &&
		flights[2]?.ends === "ROLLBACK"
	if (diagnosed && !(Result.isSuccess(result) && result.success._tag === "invariant-rejected")) {
		problems.push("a diagnosis flight after a refusal at COMMIT the outcome is no law's refusal of")
	}
	/** The attempt's own flights, its diagnosis aside: its statements', then its end alone. */
	const log = diagnosed ? flights.slice(0, 2) : flights
	if (log.length > 2) {
		problems.push(
			`${log.length} flights, where an attempt is two: its statements', then its end alone`
		)
	}
	const [opening, closing] = log
	if (closing !== undefined && (closing.statements > 0 || closing.ends === "kept")) {
		problems.push("the attempt's second flight is no end alone")
	}
	if (opening !== undefined && closing !== undefined) {
		const ending = opening.refused ? "ROLLBACK" : "COMMIT"
		if (closing.ends !== ending) {
			problems.push(
				`the attempt ended ${closing.ends} where its statements' answers decided ${ending}`
			)
		}
	}
	const firstRefused = Arr.findFirstIndex(log, (f) => f.refused)
	if (Option.exists(firstRefused, (at) => Arr.some(log.slice(at + 1), (f) => f.statements > 0))) {
		problems.push("a statement was sent after a flight PostgreSQL failed")
	}
	const commits = Arr.flatMap(log, (f, i) => (f.ends === "COMMIT" ? [i] : []))
	if (commits.length > 1 || (commits.length === 1 && commits[0] !== log.length - 1)) {
		problems.push("a COMMIT outside the attempt's last flight")
	}
	const last = log[log.length - 1]
	const committed = last?.ends === "COMMIT" && last.committed
	const applied = Result.isSuccess(result) && result.success._tag !== "invariant-rejected"
	if (applied) {
		if (Option.isSome(firstRefused)) {
			problems.push("an applied outcome after a refused query")
		}
		if (!committed && log.length > 0) {
			problems.push("an applied outcome without a COMMIT that committed")
		}
		return problems
	}
	/** A refusal before any SQL sent no flight; any other refusal or abort is PostgreSQL's failure. */
	const refused =
		(Result.isSuccess(result) && result.success._tag === "invariant-rejected") ||
		(Result.isFailure(result) && result.failure._tag === "TransientFailure")
	if (refused && log.length > 0 && Option.isNone(firstRefused)) {
		problems.push(
			`${Result.isSuccess(result) ? "invariant-rejected" : "a TransientFailure"} though every query succeeded: the client decided from rows`
		)
	}
	return problems
}
