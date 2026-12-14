/**
 * A Db's calls across a transition of its installation end typed, each by the evidence the session reads, on
 * PostgreSQL 19 (adapter/wire/batch.ts fenceReading, transitionOf; adapter/wire/pool.ts sealTransition): a session that
 * meets its fence's ledger, or its seal's internals schema, refused over the catalog reads the installation's apply lock
 * (adapter/migrate/apply-lock.ts applyLockHeldRead) and is StaleSnapshot Migrating only where a migration holds it; the
 * same refusal with no migration in flight is the server's own, never a transition; and a fence refused NOWAIT by a
 * migration holding the ledger is one StaleSnapshot Migrating for the whole round trip, never the 25P02 the pipeline's
 * later statements answer.
 *
 * A case serves a read first, so its pool holds a session sealed before the transition, then puts the installation
 * through its situation (fence-crossing.fixtures.ts fenceSituations) from a side session as the migration identity,
 * calls a read and a write, and restores the installation, after which a read is served again.
 *
 * Oracle (specification): fenceSituations' outcomes (expectedOf): a migration's evidence, its apply lock or its hold of
 * the ledger, is `stale` `migrating`; no evidence is the server's refusal, `failed`; no call answers a 25P02.
 *
 * Box, exhausted: the three situations.
 */

import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, Formatter, Result } from "effect"
import { quoteIdent } from "#compiler/core/text.ts"
import { ledgerStatements } from "#compiler/deploy/ledger/ledger.ts"
import type { CallError } from "#compiler/live/index.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { advisoryKey } from "#compiler/sql/catalog.ts"
import { printObjectName } from "#compiler/sql/print.ts"
import {
	expectedOf,
	FenceCrossed,
	fenceCrossedInstall,
	fenceCrossedTemplate,
	type FenceSituation,
	fenceSituations,
	Item
} from "#test/pg/migrate/fence-crossing.fixtures.ts"
import { readOnce, writeOnce } from "#test/support/calls.ts"
import { bounded } from "#test/support/deadline.ts"
import { openedIn } from "#test/support/pg/reads/support.ts"
import { member, withServedDb } from "#test/support/served-db.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"

/** A call's end as the oracle reads it: served, or its CallError's tag with a stale refusal's cause. */
const endOf = <A>(
	answered: Result.Result<A, CallError>
): { readonly end: string; readonly message: string } => {
	if (Result.isSuccess(answered)) {
		return { end: "served", message: "served" }
	}
	const failure = answered.failure
	return {
		end: failure._tag === "stale" ? `stale ${Formatter.format(failure.reason)}` : failure._tag,
		message: failure.message
	}
}

/** A transition's calls end as its evidence says: Migrating only with a migration's evidence, the server's own otherwise, never a 25P02. */
export const aDbsCallsAcrossATransitionEndTypedByTheEvidenceTheSessionReadsAndNeverAs25P02 =
	property.exhaust(
		finite((source) => source.draw(element(fenceSituations))),
		{
			needs: { fixture: Substrate.fresh(fenceCrossedTemplate) },
			situations: fenceSituations,
			box: "a Db's read and write while a migration holds the apply lock with the login's USAGE revoked, while the USAGE is revoked with no migration, and while a migration holds the ledger",
			check:
				({ fixture }, c: Case<FenceSituation>) =>
				(situation: FenceSituation) =>
					fixture.pipe(
						Effect.flatMap((taken) =>
							Effect.provideService(
								Effect.gen(function* () {
									c.note(situation)
									const substrate = yield* Substrate
									const o = yield* openedIn(FenceCrossed, {}, fenceCrossedInstall, taken)
									const internals = o.installed.installation.names.schema
									const login = quoteIdent(o.installed.as(o.server).role)
									const ledger = ledgerStatements(internals)
									assert.ok(ledger.ok, "the ledger's statements compile")
									const ledgerName = printObjectName(ledger.value.ledger)
									const applyKey = `${String(advisoryKey({ kind: "apply", key: o.installed.key }))}::bigint`
									const side = yield* substrate.session({ ...ownerSession(), label: "migration" })
									/** The situation's transition, as a migration makes it, and its undoing. */
									const transition: Record<
										FenceSituation,
										{
											readonly make: ReadonlyArray<string>
											readonly undo: ReadonlyArray<string>
										}
									> = {
										"a migration holds the apply lock, the login's USAGE revoked": {
											make: [
												`SELECT pg_catalog.pg_advisory_lock(${applyKey})`,
												`REVOKE USAGE ON SCHEMA ${quoteIdent(internals)} FROM ${login}`
											],
											undo: [
												`GRANT USAGE ON SCHEMA ${quoteIdent(internals)} TO ${login}`,
												`SELECT pg_catalog.pg_advisory_unlock(${applyKey})`
											]
										},
										"the login's USAGE revoked, no migration": {
											make: [`REVOKE USAGE ON SCHEMA ${quoteIdent(internals)} FROM ${login}`],
											undo: [`GRANT USAGE ON SCHEMA ${quoteIdent(internals)} TO ${login}`]
										},
										"a migration holds the ledger": {
											make: ["BEGIN", `LOCK TABLE ${ledgerName} IN ACCESS EXCLUSIVE MODE`],
											undo: ["ROLLBACK"]
										}
									}
									const ends = yield* withServedDb(
										o.installed,
										o.server.roles.app,
										{},
										({ serve }) =>
											Effect.gen(function* () {
												const served = yield* serve({
													items: fenceCrossedInstall.programs.items,
													add: ChangeSet.empty(FenceCrossed).insert(Item, [])
												})
												const read = readOnce(member(served, "items"))
												const write = writeOnce(member(served, "add"))
												const calls = Effect.all([
													Effect.result(read({ params: {}, facts: {} })),
													Effect.result(
														write({ params: {}, facts: { insert: { Item: [{ id: 1n }] } } })
													)
												])
												const first = yield* Effect.result(read({ params: {}, facts: {} }))
												for (const statement of transition[situation].make) {
													yield* side.query(statement, [])
												}
												const [readAnswer, writeAnswer] = yield* calls
												for (const statement of transition[situation].undo) {
													yield* side.query(statement, [])
												}
												const last = yield* Effect.result(read({ params: {}, facts: {} }))
												return {
													before: endOf(first).end,
													during: [endOf(readAnswer), endOf(writeAnswer)],
													after: endOf(last).end
												}
											})
									)
									assert.equal(ends.before, "served", `${situation}: a read is served before it`)
									for (const { end, message } of ends.during) {
										assert.ok(
											!/25P02|current transaction is aborted/.test(message),
											`${situation}: no call answers a 25P02: ${end}: ${message}`
										)
										assert.equal(
											end,
											expectedOf[situation] === "migrating"
												? `stale ${Formatter.format({ _tag: "migrating" })}`
												: "failed",
											`${situation}: each call is ${expectedOf[situation]}: ${message}`
										)
									}
									assert.equal(ends.after, "served", `${situation}: restored, a read is served`)
								}),
								Substrate,
								taken.substrate
							)
						),
						Effect.scoped,
						bounded
					),
			oracle: {
				kind: "specification",
				name: "a refusal over the catalog is a transition only by a migration's evidence, its apply lock or its hold of the ledger; no call answers a 25P02"
			},
			kept: [],
			kills: [
				{
					file: "packages/grizzle/src/adapter/wire/batch.ts",
					original: '\t\t\t\t? Option.some({ kind: "lockHeld" })\n',
					replacement: "\t\t\t\t? Option.none()\n",
					why: "The apply lock read proves nothing: a crossing in flight reaches the client as the server's raw permission refusal."
				},
				{
					file: "packages/grizzle/src/adapter/wire/batch.ts",
					original:
						"\t\t\t\t: Option.none()\n\t\t}),\n\t\tEffect.catchIf(isApartFailure, () => Effect.succeedNone)\n",
					replacement:
						'\t\t\t\t: Option.some({ kind: "lockHeld" })\n\t\t}),\n\t\tEffect.catchIf(isApartFailure, () => Effect.succeedNone)\n',
					why: "Every refusal over the catalog is read as a migration in flight: a grant missing outside any migration is hidden as Migrating."
				},
				{
					file: "packages/grizzle/src/adapter/wire/batch.ts",
					original:
						'\t\t\t\tcase "evidence":\n\t\t\t\t\treturn { kind: "stale", evidence: { kind: "lockHeld" } }\n',
					replacement: '\t\t\t\tcase "evidence":\n\t\t\t\t\treturn { kind: "server" }\n',
					why: "The fence's own 55P03 is no evidence: a migration holding the ledger reaches the client as the server's lock refusal."
				}
			]
		}
	)
