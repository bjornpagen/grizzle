/**
 * A write's outcome held to a model's verdict over one relation's laws (pg/closed/absent, pg/closed/constant-texts):
 * accepted where the row is lawful, and otherwise refused by the law the relation holds, its check, its selection's
 * containment or key, or its generated field, never a domain's or a pattern's domain, and never a defect.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Array as Arr, Formatter, Result } from "effect"
import type { WriteOutcome } from "#compiler/live/index.ts"
import type { Law } from "#compiler/public/changeset.ts"
import type { WriteAnswer } from "#test/support/calls.ts"
import { refusedLaws } from "#test/support/refused.ts"

/** Whether a law is the one `relation` holds: its check, its selection's containment or key, or its generated field. */
const namesLaw = (law: Law, relation: string): boolean => {
	switch (law.kind) {
		case "check":
		case "generated":
			return law.relation === relation
		case "contained":
			return law.from.relation === relation
		case "key":
			return law.side.relation === relation
		case "primaryKey":
		case "coverage":
		case "family":
		case "tree":
		case "above":
		case "fold":
		case "domain":
		case "pattern":
		case "variant":
		case "sealed":
			return false
	}
}

/** What a refusal of an unlawful write names: exactly one law, or any number of laws, each `relation`'s. */
type RefusedBy = "one law" | "its laws"

/**
 * Holds a write's outcome to the model's verdict: accepted where the row is lawful, and otherwise refused naming only
 * laws `relation` holds (`namesLaw`), one law alone where `by` is "one law", never a defect.
 */
export const lawVerdict = (
	applied: Result.Result<WriteAnswer<WriteOutcome<unknown, string>>, unknown>,
	relation: string,
	lawful: boolean,
	where: string,
	by: RefusedBy
): void => {
	if (!Result.isSuccess(applied)) {
		return assert.fail(
			`${where}: the write is an outcome, not ${Formatter.format(applied.failure)}`
		)
	}
	const outcome = applied.success
	if (lawful) {
		return assert.equal(outcome._tag, "accepted", `${where} is lawful`)
	}
	if (outcome._tag !== "refused") {
		return assert.fail(`${where} is unlawful, so refused, not ${outcome._tag}`)
	}
	switch (by) {
		case "one law":
			assert.equal(refusedLaws(outcome.refused).length, 1, `${where} breaks one law`)
			break
		case "its laws":
			break
	}
	assert.ok(
		Arr.every(refusedLaws(outcome.refused), (law) => namesLaw(law, relation)),
		`${where} is refused by ${relation}'s law, not ${Formatter.format(refusedLaws(outcome.refused))}`
	)
}
