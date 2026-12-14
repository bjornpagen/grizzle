/**
 * A write whose COMMIT's answer never came is settled before its call learns anything of it
 * (packages/grizzle/src/adapter/wire/batch.ts settledCommit): by the xid the flight read right before its COMMIT
 * (xidStep), its session's Settle deciding the rest (wire/settle.ts).
 *
 * Each case: a write of one statement on a scripted session (test/support/flight/scripted.ts) whose connection is lost
 * before its COMMIT answers, its xid read answering an xid, no row, or nothing (the connection lost at it), and its
 * Settle a stub answering the case's settlement and recording the doubt it was handed:
 *
 * - an xid, settled `committed`: the write answers its statements' outcomes;
 * - an xid, settled `rolledBack`: ConnectionLost, a known rollback;
 * - an xid, settled inDoubt `ended`: CommitLost, standing `ended`;
 * - no row: the transaction wrote nothing, so its COMMIT commits nothing: the outcomes, and no settle;
 * - nothing: the doubt is `unseen`, settled inDoubt `ended`: CommitLost.
 *
 * Oracle: the specification, the write's exit and the doubt the Settle was handed (the session's pid, and the xid).
 * Box, exhausted: the five. Features: each.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Cause, Effect, Exit, Option } from "effect"
import { nothingImmediate, oneShotStatement, writeFrame } from "#adapter/wire/batch.ts"
import type { CommitDoubt, Settlement } from "#adapter/wire/session.ts"
import { xidRead } from "#compiler/plan/runtime.ts"
import { noAdvice } from "#compiler/sql/advice.ts"
import { framedNow } from "#test/support/deadline.ts"
import { flightPrologue } from "#test/support/flight/model.ts"
import {
	answeringScript,
	immediateDelivery,
	rows,
	scriptedBackendPid,
	scriptedSession,
	sentSql,
	type StatementAnswer
} from "#test/support/flight/scripted.ts"
import { testSql } from "#test/support/sql.ts"

const settles = [
	"xid committed",
	"xid rolled back",
	"xid in doubt",
	"no xid",
	"xid unseen"
] as const
type Settled = (typeof settles)[number]

type SettleFeature = `settled ${Settled}`

/** The xid every case's flight reads, where it reads one. */
const flightXid = "742"

/** What the case's xid read answers. */
const xidAnswer = (settled: Settled): StatementAnswer => {
	switch (settled) {
		case "xid committed":
		case "xid rolled back":
		case "xid in doubt":
			return rows([[flightXid]])
		case "no xid":
			return rows([])
		case "xid unseen":
			return { _tag: "lose" }
	}
}

/** What the case's Settle answers. */
const settlementOf = (settled: Settled): Settlement => {
	switch (settled) {
		case "xid committed":
			return { _tag: "committed" }
		case "xid rolled back":
			return { _tag: "rolledBack" }
		case "xid in doubt":
		case "no xid":
		case "xid unseen":
			return { _tag: "inDoubt", standing: { _tag: "ended" } }
	}
}

/** The tag a write's exit ends with: success, or its failure's tag. */
const endOf = <A, E extends { readonly _tag: string }>(exit: Exit.Exit<A, E>): string =>
	Exit.isSuccess(exit)
		? "success"
		: exit.cause.pipe(
				Cause.findErrorOption,
				Option.match({
					onNone: () => Cause.pretty(exit.cause),
					onSome: (failure) => failure._tag
				})
			)

/** A write whose COMMIT went unanswered ends as its settle says, and is settled only where its transaction wrote. */
export const aWriteWhoseCommitWentUnansweredEndsAsItsSettleProves = property.exhaust(
	finite((source) => source.draw(element<Settled>(settles))),
	{
		needs: {},
		situations: [
			"settled xid committed",
			"settled xid rolled back",
			"settled xid in doubt",
			"settled no xid",
			"settled xid unseen"
		] satisfies ReadonlyArray<Reached<SettleFeature>>,
		check: (_, c: Case<SettleFeature>) => (settled) =>
			Effect.gen(function* () {
				c.note(`settled ${settled}`)
				const doubts: Array<CommitDoubt> = []
				const scripted = scriptedSession(
					{
						...answeringScript,
						statement: (query) =>
							sentSql(query) === xidRead.sql
								? xidAnswer(settled)
								: answeringScript.statement(query),
						commit: () => "lose"
					},
					immediateDelivery
				)
				const session = {
					...scripted,
					settle: (doubt: CommitDoubt) =>
						Effect.sync(() => {
							doubts.push(doubt)
							return settlementOf(settled)
						})
				}
				const exit = yield* Effect.exit(
					framedNow(session, writeFrame(flightPrologue, nothingImmediate, noAdvice), [
						oneShotStatement(testSql("SELECT 'a write'::text"), [])
					])
				)
				const expected: { readonly [S in Settled]: string } = {
					"xid committed": "success",
					"xid rolled back": "ConnectionLost",
					"xid in doubt": "CommitLost",
					"no xid": "success",
					"xid unseen": "CommitLost"
				}
				assert.equal(
					endOf(exit),
					expected[settled],
					`a write whose COMMIT went unanswered, ${settled}`
				)
				const handed: { readonly [S in Settled]: ReadonlyArray<CommitDoubt> } = {
					"xid committed": [
						{ backendPid: scriptedBackendPid, xid: { _tag: "assigned", xid: flightXid } }
					],
					"xid rolled back": [
						{ backendPid: scriptedBackendPid, xid: { _tag: "assigned", xid: flightXid } }
					],
					"xid in doubt": [
						{ backendPid: scriptedBackendPid, xid: { _tag: "assigned", xid: flightXid } }
					],
					"no xid": [],
					"xid unseen": [{ backendPid: scriptedBackendPid, xid: { _tag: "unseen" } }]
				}
				assert.deepEqual<ReadonlyArray<CommitDoubt>>(
					doubts,
					handed[settled],
					`the doubt the settle was handed, ${settled}`
				)
			}),
		oracle: {
			kind: "specification",
			name: "the write's end and the doubt its Settle was handed, by what its xid read answered and what the Settle proved"
		},
		box: "a write of one statement whose COMMIT's answer is lost, its xid read answering an xid, no row or nothing, its Settle proving each fate",
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/wire/batch.ts",
				original: '\tif (seen._tag === "unassigned") {\n\t\treturn outcomes\n\t}\n',
				replacement: "",
				why: "A transaction that wrote nothing is settled as if it had: a doubt with no xid to settle, so a write that changed nothing reads as of unknown fate."
			},
			{
				file: "packages/grizzle/src/adapter/wire/batch.ts",
				original:
					'\t\t\t\treturn Effect.fail(new ConnectionLost({ ended: { by: "transport" } }))\n',
				replacement:
					"\t\t\t\treturn Effect.fail(new CommitLost({ why: doubted.why, standing: unsettledDoubt }))\n",
				why: "A COMMIT its settle proved rolled back reads as of unknown fate: the caller reads back a write grizzle knows never committed, never retrying it at once."
			},
			{
				file: "packages/grizzle/src/adapter/wire/batch.ts",
				original: "\t\tcommitting: ends(carried) && committing(transaction)\n",
				replacement: "\t\tcommitting: ends(carried) && !committing(transaction)\n",
				why: "A committing flight reads no xid before its COMMIT: every doubt is unseen, and no settle can prove a fate."
			}
		]
	}
)
