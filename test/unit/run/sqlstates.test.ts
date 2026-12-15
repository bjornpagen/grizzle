/**
 * packages/run's SQLSTATE vocabulary holds every code grizzle's SQL raises, by the compiler's own roster
 * (compiler/ir/test/golden/sqlstates.tsv, which the Idris gate prints from Sql.Ast's SqlState): each row's code is
 * SqlStateCode's under the condition's name (unique_violation is UniqueViolation), and the codes a generated program's
 * refusal names are exactly the roster's refusal rows.
 *
 * Oracle: the compiler's roster, compiler/ir/test/golden/sqlstates.tsv.
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Record as Rec, String as Str } from "effect"
import { callClassOf } from "#run/run.ts"
import { refusalSqlStates, SqlStateCode } from "#run/sqlstate.ts"
import { fileText, joinPath, repoRoot } from "#test/support/files.ts"

/** One row of the roster: a code, its condition's name, and whether a refusal names it. */
interface RosterRow {
	readonly code: string
	readonly condition: string
	readonly refusal: boolean
}

/** The roster's rows, its header dropped. */
const roster: Effect.Effect<ReadonlyArray<RosterRow>> = Effect.map(
	fileText(joinPath(repoRoot, "compiler/ir/test/golden/sqlstates.tsv")),
	(text) =>
		Arr.map(Arr.drop(Arr.filter(Str.split(text, "\n"), Str.isNonEmpty), 1), (line) => {
			const [code, condition = "", refusal = ""] = Str.split(line, "\t")
			return { code, condition, refusal: refusal === "yes" }
		})
)

/** A condition's name as SqlStateCode keys it: unique_violation is UniqueViolation. */
const keyOf = (condition: string): string =>
	Arr.join(Arr.map(Str.split(condition, "_"), Str.capitalize), "")

/** The one roster the compiler prints. */
const rosters = ["the compiler's roster"] as const

/** Every roster code is SqlStateCode's under its condition's name; RefusalSqlState is the roster's refusal rows. */
export const everyCodeGrizzlesSqlRaisesIsTheRuntimesUnderItsConditionsName = property.exhaust(
	finite((source) => source.draw(element(rosters))),
	{
		box: "every row of compiler/ir/test/golden/sqlstates.tsv",
		needs: {},
		situations: rosters satisfies ReadonlyArray<Reached<(typeof rosters)[number]>>,
		check: (_, c: Case<(typeof rosters)[number]>) => (r) =>
			Effect.gen(function* () {
				c.note(r)
				const rows = yield* roster
				assert.equal(Arr.isReadonlyArrayNonEmpty(rows), true, "the roster names codes")
				const named: ReadonlyMap<string, string> = new Map(Rec.toEntries(SqlStateCode))
				const refusals: ReadonlyArray<string> = refusalSqlStates
				for (const row of rows) {
					assert.equal(named.get(keyOf(row.condition)), row.code, `${row.condition} is ${row.code}`)
				}
				assertThat(
					refusals,
					multisetOf(
						Arr.map(
							Arr.filter(rows, (row) => row.refusal),
							(row) => row.code
						)
					),
					"a refusal names exactly the roster's refusal codes"
				)
			}),
		oracle: { kind: "specification", name: "compiler/ir/test/golden/sqlstates.tsv" },
		kept: [],
		kills: [
			{
				file: "packages/run/src/sqlstate.ts",
				original: '\tReadCommittedRequired: "25Z01",\n',
				replacement: '\tReadCommittedRequired: "25Z02",\n',
				why: "The READ COMMITTED guard's 25Z01 reads as an unnamed server code: the runtime names a code grizzle's SQL never raises."
			},
			{
				file: "packages/run/src/sqlstate.ts",
				original: "\tSqlStateCode.ExclusionViolation,\n",
				replacement: "",
				why: "A temporal key's exclusion violation (23P01) is no refusal a generated program can name."
			}
		]
	}
)

/**
 * A deadlock is its own class, and no other code is: a call that meets 40P01 has broken the lock plan's proof
 * (Analysis.Robust's DeadlockFree), which the runtime answers as a defect, never as an integrity refusal, a deadline or
 * a server's error a caller retries.
 */
export const onlyADeadlockIsADeadlock = property.exhaust(
	finite((source) =>
		source.draw(element([SqlStateCode.DeadlockDetected, ...Rec.values(SqlStateCode)]))
	),
	{
		box: "callClassOf over every SQLSTATE the runtime names",
		needs: {},
		situations: [],
		check: () => (code) =>
			Effect.sync(() => {
				assert.equal(
					callClassOf({ tag: code }) === "Deadlock",
					code === SqlStateCode.DeadlockDetected,
					`${code} is a deadlock exactly when it is 40P01`
				)
			}),
		oracle: { kind: "specification", name: "PostgreSQL 19's Appendix A: 40P01 deadlock_detected" },
		kept: [],
		kills: [
			{
				file: "packages/run/src/run.ts",
				original: '\t\tcase SqlStateCode.DeadlockDetected:\n\t\t\treturn "Deadlock"\n',
				replacement: '\t\tcase SqlStateCode.DeadlockDetected:\n\t\t\treturn "Server"\n',
				why: "A deadlock would read as the server's own error, a retry-safe Unavailable, hiding a broken lock plan."
			}
		]
	}
)
