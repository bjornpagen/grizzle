/**
 * drawn(type) takes a domain over an integer exactly where the domain holds 0 and each number below any it holds (ir/desc.ts
 * isDrawnType): a family draws a fresh owner's count and a first member's place at 0, and each next one past the
 * last, so a domain that left out 0, or a number below one it holds, would be refused by its own CHECK at a write every
 * family makes, a schema no write fills. The box, exhausted: a domain over int4 whose predicate is one comparison of
 * VALUE with a literal (ge, gt, le, lt, eq, ne) or a BETWEEN of two, or the conjunction of two such, each literal one
 * of -1, 0, 1 and 5. The oracle restates the rule over the numbers 0 … 6, which every literal lies within.
 *
 * Features: the domain admitted or refused.
 */

import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { drawnTypes } from "#compiler/scalar/natural.ts"
import { throwsRefused } from "#test/support/assert.ts"
import {
	caseText,
	countsFromZero,
	drawnDomainGen,
	drawnOf
} from "#test/unit/schema/drawn-domains.fixtures.ts"

type DrawnFeature = "admitted" | "refused"

/** drawn(type) of a domain over an integer is admitted exactly where the domain holds 0 and each number below any it holds. */
export const aDrawnDomainHoldsZeroAndEachNumberBelowAnyItHolds = property.exhaust(
	finite(drawnDomainGen),
	{
		needs: {},
		situations: ["admitted", "refused"] satisfies ReadonlyArray<DrawnFeature>,
		check: (_, k: Case<DrawnFeature>) => (c) =>
			Effect.sync(() => {
				if (countsFromZero(c)) {
					k.note("admitted")
					assert.equal(drawnOf(c).writing, "drawn", `drawn(${caseText(c)})`)
					return
				}
				k.note("refused")
				const { reason } = throwsRefused(() => drawnOf(c), "Refused", caseText(c))
				assert.equal(reason.refusal, drawnTypes, `drawn(${caseText(c)})'s refusal`)
			}),
		oracle: {
			kind: "specification",
			name: "a drawn domain holds 0 and each number below any it holds, over the numbers 0 to 6"
		},
		box: "a domain over int4 of one comparison or BETWEEN of VALUE with the literals -1, 0, 1 and 5, or the conjunction of two",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/desc.ts",
				original:
					"\t\t\t\t(desc.predicate === undefined || holdsFromZero(desc.predicate)) && countsFromZero(desc.base)\n",
				replacement: "\t\t\t\tcountsFromZero(desc.base)\n",
				why: "Any domain over an integer is drawn: drawn(domain ge(5)) is admitted, and every family over it is refused by the domain's CHECK at the first owner's count 0."
			},
			{
				file: "packages/engine/src/ir/desc.ts",
				original: "\t\t\treturn { low: unbounded, high: unbounded, excluded: [c] }\n",
				replacement: "\t\t\treturn { low: unbounded, high: unbounded, excluded: [] }\n",
				why: "A domain that leaves out one number past 0 is drawn: drawn(domain ne(1)) is admitted, and a family's second member's place is refused by its CHECK."
			}
		]
	}
)
