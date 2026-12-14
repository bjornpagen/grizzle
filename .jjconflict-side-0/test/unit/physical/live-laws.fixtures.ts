/** What live-laws.test.ts reads: its space, its schemas, and the reads of Change the judge's statements make. */

import * as Result from "@bjornpagen/grizzle-text/base/result"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Option } from "effect"
import { silentPhases } from "#compiler/core/phase.ts"
import { installOptions } from "#compiler/physical/install/compile.ts"
import { installBasis } from "#compiler/physical/install/plan.ts"
import { installationOver } from "#compiler/program/install.ts"
import { Logic, Num } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { check, derived, relation, schema, unit } from "#compiler/public/schema.ts"
import { noServedReach } from "#compiler/schema/reach.ts"
import type { FromItem, FromSource } from "#compiler/sql/ast.ts"
import { inertVisitor, visitSelect } from "#compiler/sql/transform.ts"
import { succeeded } from "#test/support/assert.ts"
import type { FixtureSchema } from "#test/support/compile.ts"
import { judgedStatementsOf } from "#test/support/judge.ts"
import { testKey } from "#test/support/kernel/key.ts"
import { owning } from "#test/support/policy.ts"
import { tableOfSource } from "#test/support/sql.ts"

/** One case: the number of checks over Step, a live derived relation no other relation reads. */
export interface Laws {
	readonly laws: 1 | 3 | 6
}

export const lawsGen: Gen<Laws> = (s) => ({ laws: s.draw(element<Laws["laws"]>([1, 3, 6])) })

export type Reached = "one law" | "three laws" | "six laws"

/** A document's changes, each at its number, naming the change before it (`prior`), under the unit of the document. */
const Change = relation("Change", { doc: int4, n: int4, prior: int4, v: int4 }, ["doc", "n"])

const Base = schema("live_laws", [Change], [unit("Document", { doc: int4 }, "keyed")])

/** Each change beside the one before it: Timeback's ChangeStep, a DocumentChange joined to its predecessor. */
const Step = derived(
	"Step",
	query(Base).rule((r) => {
		const { doc, n, prior, v: value } = v(Change, "c")
		const { v: before } = v(Change, "p")
		return r
			.match(Change, { doc, n, prior, v: value })
			.match(Change, { doc, n: prior, v: before })
			.find({ doc, n, value, before })
	})
)

/** The case's schema: Step, and `laws` checks over it, each of its own value. */
const schemaOf = (c: Laws): FixtureSchema =>
	schema.extend(
		[Base],
		"live_laws_1",
		[Step],
		Array.from({ length: c.laws }, (_, i) =>
			check(`Rises${i + 1}`, Step, (s) => Logic.ne(s.value, Num.add(s.before, i + 1)))
		)
	)

/** The reads of Change's table a FROM of `statement` names, at any depth. */
const changeReadsOf = (statement: Parameters<typeof visitSelect>[0]): number => {
	let reads = 0
	const source = (s: FromSource): void => {
		if (tableOfSource(s)?.name === "change") {
			reads += 1
		}
	}
	const item = (it: FromItem): void => {
		if (it.kind === "joins") {
			source(it.first)
			for (const step of it.steps) {
				source(step.source)
			}
			return
		}
		source(it)
	}
	visitSelect(statement, { ...inertVisitor, fromItem: item })
	return reads
}

/**
 * The reads of Change's table every rule statement the judge runs of the laws over Step makes, and its guard's, at any
 * depth: under an installation that serves no program (noServedReach), so Step, read by its laws alone over an open
 * unit, is live (analysis/derived/storage.ts, `unserved`) and each law is judged on its definition.
 */
export const changeReads = (c: Laws): number => {
	const owned = owning(schemaOf(c))
	const options = installOptions(owned, testKey, "pinned")
	const installation = succeeded(
		Result.flatMap(installBasis(owned, options.codes, noServedReach), (basis) =>
			installationOver(basis, options, silentPhases)
		)
	)
	return Arr.reduce(judgedStatementsOf(installation), 0, (sum, s) =>
		Option.match(s.guard, {
			onNone: () => sum + changeReadsOf(s.query),
			onSome: (guard) => sum + changeReadsOf(s.query) + changeReadsOf(guard.query)
		})
	)
}
