/**
 * paged(ordered) parses its ordered query where it is built (program/workload/value.ts pagedMember, program/input.ts
 * parseBuiltQuery): an ordered query that spells a parent variable of an attachment child, which no page reads, is
 * refused there as MalformedDescription, and any other ordered query is admitted, its parse the one its workload reads.
 *
 * The ordered query is Task's ids over Work ordered by id, built inside an attachment's child over the parent's account
 * or at the top level.
 *
 * Oracle: the specification (a pending parent variable is refused by paged() itself; none is admitted).
 *
 * Features: an ordered query inside an attachment child, one at the top level.
 */

import type * as Result from "@bjornpagen/grizzle-text/base/result"
import { defined } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { boolean, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { catchCompileError } from "#compiler/core/canonical.ts"
import type { CompileError } from "#compiler/core/errors.ts"
import { pagedMember } from "#compiler/program/workload/value.ts"
import { param } from "#compiler/public/query.ts"
import { queryOver as query, varsOver as v } from "#compiler/query/build/query.ts"
import type { RuleValue } from "#compiler/query/build/rule.ts"
import { refused, succeeded } from "#test/support/assert.ts"
import { Task, Work } from "#test/support/fixtures/api/work.ts"

/** Where the paged query is built: inside an attachment child, or at the top level. */
type PlaceFeature = "inside an attachment child" | "at the top level"

/** Task's ids at the account `accountOf` states over Work. */
const idsAt = (accountOf: (r: RuleValue) => unknown) =>
	query(Work).rule((r: RuleValue) => {
		const { id } = v(Task, "task")
		return r.match(Task, { id, account: accountOf(r) }).find({ id })
	})

/**
 * paged() of an ordered query, built inside an attachment child over the parent's account (`inside`) or over a
 * top-level account variable, as paged() answers it.
 */
const pagedAt = (inside: boolean) => {
	if (!inside) {
		return catchCompileError(() =>
			pagedMember(idsAt(() => param("account", Task.fields.account)).orderBy(["id", "asc"]))
		)
	}
	const answers: Array<Result.Result<unknown, CompileError>> = []
	query(Work)
		.rule((r: RuleValue) => {
			const { id, account } = v(Task, "task")
			return r.match(Task, { id, account }).find({ id, account })
		})
		.attach(
			"tasks",
			(p: Readonly<Record<string, unknown>>) => {
				const child = idsAt(() => p["account"])
				const ordered = child.orderBy(["id", "asc"])
				answers.push(catchCompileError(() => pagedMember(ordered)))
				return child
			},
			"array"
		)
	return defined(answers[0], "paged() of the attachment child's ordered query")
}

/** paged() refuses an ordered query read inside an attachment child, and admits one at the top level. */
export const pagedRefusesAnOrderedQueryThatSpellsAPendingParentVariableWhereItIsBuilt =
	property.exhaust(finite(boolean), {
		needs: {},
		situations: ["inside an attachment child", "at the top level"] satisfies ReadonlyArray<
			Reached<PlaceFeature>
		>,
		check: (_, c: Case<PlaceFeature>) => (inside) =>
			Effect.sync(() => {
				const answer = pagedAt(inside)
				if (inside) {
					c.note("inside an attachment child")
					refused(answer, "MalformedDescription")
					return
				}
				c.note("at the top level")
				succeeded(answer, "paged() of a top-level ordered query")
			}),
		oracle: {
			kind: "specification",
			name: "paged() refuses a pending parent variable where it is built, and admits any other ordered query"
		},
		box: "an ordered query over Work inside an attachment child over its parent's account, and one at the top level",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/workload/value.ts",
				original: "\tconst input = orThrow(parseBuiltQuery(ordered))\n\tconst value: Paged<O>",
				replacement: "\tconst input = parseBuiltQuery(ordered)\n\tconst value: Paged<O>",
				why: "paged() keeps an ordered query spelling a pending parent variable, the refusal left to its workload's compile."
			}
		]
	})
