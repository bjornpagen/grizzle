/**
 * A bind entry's typed constant is a value of the type the entry states wherever the imported parameter is used
 * (check/checker.ts StatedConstant): it is parsed at that type where the entry is read (Checker #bindValue), so a
 * constant outside the type's language is refused there, for DomainLiteral at the entry, whether the import compares the
 * parameter with a column, fixes a column by it, negates by it or delivers it in its head; each use still admits it at
 * its own type (boundConstant). A compared, fixed or negated use, whose type is wider than the stated one, admitted a
 * constant the head refused.
 *
 * The box: an import whose parameter p, of the text refinement Any (every text), is used at each site (Site), bound to
 * Type.literal(Short, value), Short the texts of at most four code points, for constants of none, four, five and eight.
 * Oracle: Short's language, stated here: a case is refused for DomainLiteral at p's bind entry exactly when its constant
 * is longer than four code points, and admitted otherwise.
 *
 * Features: each site; admitted; refused.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { box, type Site, verdictOf } from "#test/unit/check/bound-constants.fixtures.ts"

type Feature = Site | "admitted" | "refused"

/** A typed bind constant is refused at its entry exactly where the type it states does not hold it, at every use. */
export const aTypedBindConstantIsAValueOfItsStatedTypeAtEveryUse = property.exhaust(
	finite((source) => source.draw(element(box))),
	{
		needs: {},
		situations: [
			"compared",
			"fixed",
			"negated",
			"in the head",
			"admitted",
			"refused"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check:
			(_, c: Case<Feature>) =>
			([site, value]) =>
				Effect.sync(() => {
					c.note(site)
					const outside = value.length > 4
					c.note(outside ? "refused" : "admitted")
					assert.equal(
						verdictOf(site, value),
						outside ? "DomainLiteral at bind.p" : "admitted",
						`p ${site}, bound to Short's "${value}"`
					)
				}),
		oracle: { kind: "specification", name: "Short's language: texts of at most four code points" },
		box: "an import using p at each site, p bound to Short constants of none, four, five and eight code points",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/check/checker.ts",
				original: '\tliteral: schema.literal(value, type, loc, patterns, "stored")\n})',
				replacement: '\tliteral: { kind: "text", value: String(value) }\n})',
				why: "A bind entry's constant is held unparsed at the type it states, so a compared, fixed or negated use admits it at its own, wider type: Short's abcde is admitted where p meets a column."
			}
		]
	}
)
