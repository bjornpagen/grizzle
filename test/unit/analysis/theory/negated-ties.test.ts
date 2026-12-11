/**
 * A witness's classes hold in every violation through it, ties into a negated union included (analysis/theory/query.ts
 * WitnessBuilder `built`, Link): an instance of an arm read with every other arm of its definition, a negation's or a
 * containment's target's, takes the class of each term it is tied to and never equates two terms of the scope that
 * reads it. A union arm stating its two fields with one variable, S(x) at (x, x), negated at R's (p, q), tied p and q
 * through x as one class, so the witness held R's two fields equal, though R(1, 2) with no fact of the union at (1, 2)
 * is a violation: a borrow verdict reading that class could take a lock on p as holding a row keyed by q. And an
 * instance's variable no tie reaches is quantified inside the negation (no value of it delivers the fact), so it holds
 * no one value in a violation and takes no class (Scopes `read`): one class of b in a negation of A(p, b) and V(b) or
 * W(b) held W's row at the key of a deleted V's, though with R(0), A(0, 1), A(0, 2), V(1) and W(2) two calls deleting
 * V(1) and W(2) are each lawful alone and break the rule together.
 *
 * The box: R(p, q) and a union of one or two arms, each S(x) at (x, x), or T(y, z, e) and E(e) at (y, z); the check
 * that no R holds where the union does not at (p, q), or R's containment in the union at (p, q).
 *
 * Oracle: the specification. The one witness's row R holds two classes; S's field takes r's class, the first term its
 * variable is tied to; T's t and u take r's and w's; T's v and E's e take none.
 *
 * Features: a check and a containment; an arm stating two fields with one variable, one stating them apart, two arms;
 * a variable quantified inside the union.
 */

import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { type Feature, judged, tiesGen } from "#test/unit/analysis/theory/negated-ties.fixtures.ts"

/**
 * A negated union's arm equates nothing of the scope that negates it, whatever its head states, and a variable it
 * quantifies takes no class.
 */
export const aNegatedUnionsArmTiesItsVariablesToTheNegatedTermsAndEquatesNoTwoOfThem =
	property.exhaust(finite(tiesGen), {
		needs: {},
		situations: [
			"a check",
			"a containment",
			"an arm stating two fields with one variable",
			"an arm stating them apart",
			"two arms",
			"a variable quantified inside the union"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (ties) => Effect.sync(() => judged(ties, c.note)),
		oracle: {
			kind: "specification",
			name: "R's two fields two classes; each union arm's variable the class of the first term it is tied to, a quantified one none"
		},
		box: "R(p, q) and a union of one or two arms, S(x) at (x, x) or T(y, z, e) and E(e) at (y, z), negated by a check's arm at (p, q) or R's containment in it",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/theory/query.ts",
				original:
					"\t\t\tif (parent.has(inner) || size.has(inner) || root === inner) {\n\t\t\t\tcontinue\n\t\t\t}\n\t\t\tparent.set(inner, root)\n",
				replacement:
					"\t\t\tif (root === find(inner)) {\n\t\t\t\tcontinue\n\t\t\t}\n\t\t\tparent.set(find(inner), root)\n",
				why: "A tie equates as a chosen rule's link does: S's x tied to p and to q joins their classes, and R's two fields stand in one class; the property fails at an arm stating two fields with one variable."
			},
			{
				file: "packages/engine/src/analysis/theory/query.ts",
				original: "\t\t\t\t\treturn this.#scopes.readVar(root)\n",
				replacement: "\t\t\t\t\treturn root.length < 0\n",
				why: "A variable quantified inside the union takes a class as the negating arm's do: T's v and E's e share e's class, held one value; the property fails at an arm stating its fields apart."
			}
		]
	})
