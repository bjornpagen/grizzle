/**
 * How the plan assertions read back the statements a cluster ran (packages/oracle/src/explain.ts statementsOf): from
 * PostgreSQL's log of every statement, as the cluster's journal holds it.
 *
 * - Property: over drawn sequences of statements, each one line or several, each logged as `statement:` or as an
 *   extended-protocol `execute <name>:` with or without a DETAIL line of its parameters, between other log lines, the
 *   statements read back are the statements logged, in order. Oracle: the specification, PostgreSQL's log line format
 *   (a prefix, the severity, two spaces, the message; a message's further lines unprefixed).
 *
 * Features: a statement of several lines, an execute with its parameters, another log line between statements.
 */

import { statementsOf } from "@bjornpagen/grizzle-oracle/explain"
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { array, type Gen, int } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"

type JournalSituation =
	| "a statement of several lines"
	| "an execute with its parameters"
	| "another log line between statements"

interface Logged {
	readonly lines: ReadonlyArray<string>
	readonly execute: boolean
	readonly detail: boolean
	readonly noise: boolean
}

/** A statement's line: a select of a quoted table, as the compiler prints names. */
const lineGen: Gen<string> = (source) =>
	`select "c${String(source.draw(int(0, 9)))}" from "s"."t${String(source.draw(int(0, 9)))}"`

const loggedGen: Gen<Logged> = (source) => ({
	lines: source.draw(array(lineGen, { min: 1, max: 3 })),
	execute: source.draw(int(0, 1)) === 1,
	detail: source.draw(int(0, 1)) === 1,
	noise: source.draw(int(0, 1)) === 1
})

const prefix = "2026-12-13 13:00:50.575 CST [2507537] "

/** The statements read back from a journal are the statements logged, in order. */
export const theStatementsOfAJournalAreTheStatementsLogged = property.explore(
	array(loggedGen, { min: 0, max: 6 }),
	{
		needs: {},
		situations: [
			"a statement of several lines",
			"an execute with its parameters",
			"another log line between statements"
		] satisfies ReadonlyArray<Reached<JournalSituation>>,
		check: (_, c: Case<JournalSituation>) => (logged) =>
			Effect.sync(() => {
				const journal = Arr.flatMap(logged, (entry) => {
					const [first, ...rest] = entry.lines
					if (entry.lines.length > 1) {
						c.note("a statement of several lines")
					}
					if (entry.execute && entry.detail) {
						c.note("an execute with its parameters")
					}
					if (entry.noise) {
						c.note("another log line between statements")
					}
					const head = entry.execute
						? `${prefix}LOG:  execute <unnamed>: ${first ?? ""}`
						: `${prefix}LOG:  statement: ${first ?? ""}`
					return [
						head,
						...Arr.map(rest, (line) => `\t${line}`),
						...(entry.execute && entry.detail ? [`${prefix}DETAIL:  Parameters: $1 = 'x'`] : []),
						...(entry.noise ? [`${prefix}LOG:  checkpoint starting: time`] : [])
					]
				})
				const read = statementsOf(Arr.join(journal, "\n"))
				assert.deepEqual(
					read,
					Arr.map(logged, (entry) =>
						Arr.join(
							Arr.map(entry.lines, (line, i) => (i === 0 ? line : `\t${line}`)),
							"\n"
						)
					)
				)
				assert.ok(Arr.every(read, (statement) => !Str.includes("DETAIL")(statement)))
			}),
		oracle: { kind: "specification", name: "PostgreSQL's log line format" },
		kept: [],
		kills: [
			{
				file: "packages/oracle/src/explain.ts",
				original:
					'\t\t\tout.push({ statement: current.value.text, advice: advice.get(current.value.pid) ?? "" })',
				replacement:
					'\t\t\tout.push({ statement: Str.slice(0, 20)(current.value.text), advice: "" })',
				why: "A statement read back is cut to its first twenty characters, so no statement longer than that reads back whole."
			}
		]
	}
)
