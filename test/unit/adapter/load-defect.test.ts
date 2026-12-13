/**
 * A load's statement the server refused fails the load by what its SQLSTATE means (adapter/load/run.ts
 * refusedStatement): 22030, a jsonb_object_agg_unique over two rows of one key, which a load's rule check raises only
 * where an invariant of its construction breaks (load/visible.ts rowAt over a side of at most one row a key), a defect
 * naming the statement (LoadDefect `broken`), never a document's refusal; an admission's refusal the load file stale
 * (LoadStale); every other the apply failed whole (LoadFailed).
 *
 * Box: every SQLSTATE grizzle names (core/sqlstate.ts sqlstates), refused at each kind of a load's statement.
 * Oracle: specification, the meaning of each SQLSTATE at a load's statement.
 */
import { assert, nonEmpty } from "@bjornpagen/testing/assert"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, Record as Rec } from "effect"
import { refusedStatement, type Sent } from "#adapter/load/run.ts"
import { oneShotStatement } from "#adapter/wire/batch.ts"
import { type Sqlstate, sqlstates } from "#compiler/plan/runtime.ts"
import { nothingReported, serverError } from "#test/support/server-error.ts"
import { testSql } from "#test/support/sql.ts"

type Situation = "a broken invariant" | "a stale load file" | "an apply failed whole"

/** A refusal: the SQLSTATE the server raised and the step of the statement it refused. */
interface Refused {
	readonly sqlstate: Sqlstate
	readonly step: Sent["step"]
}

/** Every SQLSTATE grizzle names, at a guard, a check, a stratum, a refill or the admission. */
const refusedGen: Gen<Refused> = (source) => ({
	sqlstate: source.draw(element(nonEmpty(Rec.values(sqlstates), "the SQLSTATEs grizzle names"))),
	step: source.draw(element(["guard", "check", "stratum", "refill", "admit"] as const))
})

export const aLoadStatementsBrokenInvariantIsADefectNamingItNeverARefusal = property.exhaust(
	finite(refusedGen),
	{
		needs: {},
		box: "every SQLSTATE grizzle names, refused at a guard, a check, a stratum, a refill or the admission",
		situations: ["a broken invariant", "a stale load file", "an apply failed whole"],
		check: (_needs, c: Case<Situation>) => (refused) =>
			Effect.sync(() => {
				const sent: Sent = {
					query: oneShotStatement(testSql("SELECT 1"), []),
					step: refused.step,
					read: { kind: "none" }
				}
				const failed = refusedStatement(
					sent,
					serverError({ ...nothingReported, sqlstate: refused.sqlstate }),
					{ verdicts: [], applies: [] }
				)
				if (refused.sqlstate === sqlstates.duplicateJsonObjectKeyValue) {
					c.note("a broken invariant")
					assert.ok(
						failed._tag === "LoadDefect" && failed.reason.kind === "broken",
						"a 22030 is a defect of the load's construction"
					)
					assert.equal(failed.reason.statement, "SELECT 1", "the defect names the statement")
				} else if (refused.step === "admit") {
					c.note("a stale load file")
					assert.equal(failed._tag, "LoadStale")
				} else {
					c.note("an apply failed whole")
					assert.equal(failed._tag, "LoadFailed")
				}
			}),
		oracle: { kind: "specification", name: "the meaning of each SQLSTATE at a load's statement" },
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/load/run.ts",
				original:
					"const brokenInvariants: ReadonlyArray<Sqlstate> = [sqlstates.duplicateJsonObjectKeyValue]",
				replacement: "const brokenInvariants: ReadonlyArray<Sqlstate> = []",
				why: "A rule check's 22030 read as the apply failed: a broken invariant of the load's construction reported as a server refusal of the apply, never named as grizzle's defect."
			}
		]
	}
)
