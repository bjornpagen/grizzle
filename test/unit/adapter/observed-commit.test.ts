/**
 * A committing transaction of the login (wire/batch.ts runObservedCommit, a migration file's) sends its COMMIT only once
 * every statement of it was seen answered, in a flight of its own: a client that dies after its statements' flight was
 * written, before it read their answers, has sent no COMMIT, so its transaction commits nothing, and the call is
 * ConnectionLost, a known rollback, never CommitLost. A client that lives commits once, its COMMIT the server's last read
 * Query, after every statement's Sync.
 *
 * Each case runs a transaction of one to three statements against a server on the loopback that answers every query as
 * PostgreSQL answers one that returns no rows (flight-bound.fixtures.ts historied), which either answers throughout or,
 * as it answers the BEGIN, shuts the write side of the client's socket (`opened`), so the client's next write fails
 * before any byte of it leaves.
 *
 * Oracle (specification): PostgreSQL's protocol: a COMMIT the server never read commits nothing, and a backend idle in a
 * transaction rolls it back when its connection drops.
 *
 * Box, exhausted: the client living or dying between its flights, and one to three statements.
 */

import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Cause, Effect, Exit, Option } from "effect"
import { type Committing, oneShotStatement, runObservedCommit } from "#adapter/wire/batch.ts"
import { testSql } from "#test/support/sql.ts"
import { historied } from "#test/unit/adapter/flight-bound.fixtures.ts"

const fates = ["the client lives", "the client dies between its flights"] as const
type Fate = (typeof fates)[number]

const write: Committing = { access: "readWrite", snapshot: "statement", end: "COMMIT" }

/** A committing transaction of the login sends COMMIT only once its statements answered: a dead client commits nothing. */
export const aCommittingTransactionSendsItsCOMMITOnlyOnceItsStatementsAnsweredSoAClientThatDiesBeforeItCommitsNothing =
	property.exhaust(
		finite(
			(source) => [source.draw(element(fates)), source.draw(element([1, 2, 3] as const))] as const
		),
		{
			needs: {},
			situations: fates,
			check:
				(_, c: Case<Fate>) =>
				([fate, count]) =>
					Effect.scoped(
						Effect.gen(function* () {
							c.note(fate)
							const { session, server, mark } = yield* historied
							server.resetAt = fate === "the client lives" ? "never" : "opened"
							const statements = Arr.makeBy(count, (i) =>
								oneShotStatement(testSql(`SELECT ${String(i)}`), [])
							)
							const exit = yield* Effect.exit(runObservedCommit(session, statements, write))
							const queries = Arr.filter(server.read.slice(mark), (m) => m.type === "Q")
							if (fate === "the client lives") {
								assert.ok(Exit.isSuccess(exit), `${fate}: the transaction commits`)
								assert.equal(server.committed, 1, `${fate}: one COMMIT ran`)
								const last = server.read.at(-1)
								assert.ok(
									last?.type === "Q" && last.text === "COMMIT",
									`${fate}: COMMIT is the last message the server read, after every statement's Sync`
								)
								return
							}
							assert.equal(
								server.committed,
								0,
								`${fate}: the server never read a COMMIT (${Arr.join(
									Arr.map(queries, (q) => q.text),
									", "
								)})`
							)
							const failure = Exit.isFailure(exit)
								? Cause.findErrorOption(exit.cause)
								: Option.none()
							assert.ok(
								Option.isSome(failure) && failure.value._tag === "ConnectionLost",
								`${fate}: the call is ConnectionLost, a known rollback, not ${Exit.isFailure(exit) ? Cause.pretty(exit.cause) : "a commit"}`
							)
						})
					),
			oracle: {
				kind: "specification",
				name: "a COMMIT the server never read commits nothing; a backend idle in a transaction rolls it back as its connection drops"
			},
			box: "the client living or dying between its flights, over one to three statements",
			kept: [],
			kills: [
				{
					file: "packages/grizzle/src/adapter/wire/batch.ts",
					original:
						"export const runObservedCommit = (\n\tsession: Session,\n\tstatements: ReadonlyArray<BatchStatement>,\n\ttransaction: Committing\n): Effect.Effect<ReadonlyArray<BatchOutcome>, AlongsideFailure | BatchFailure> =>\n\tEffect.flatMap(\n\t\trunOpened(\n\t\t\tsession,\n\t\t\t[],\n\t\t\tasLogin,\n\t\t\tstatements,\n\t\t\t(_, first): Result.Result<SecondFlight<ReadonlyArray<BatchOutcome>>, never> =>\n\t\t\t\tResult.succeed({ statements: [], value: first }),\n\t\t\ttransaction,\n\t\t\tunbounded\n\t\t),\n\t\t(ran) =>\n\t\t\tran.framed.pipe(\n\t\t\t\tResult.flatMap((continued) => continued.made),\n\t\t\t\tResult.flatMap((made) => Result.map(made.second, () => made.value)),\n\t\t\t\tEffect.fromResult\n\t\t\t)\n\t)\n",
					replacement:
						"export const runObservedCommit = (\n\tsession: Session,\n\tstatements: ReadonlyArray<BatchStatement>,\n\ttransaction: Committing\n): Effect.Effect<ReadonlyArray<BatchOutcome>, AlongsideFailure | BatchFailure> =>\n\trunTransaction(session, statements, transaction)\n",
					why: "COMMIT rides the statements' flight: a client killed after writing it has its transaction committed by the backend, unobserved."
				}
			]
		}
	)
