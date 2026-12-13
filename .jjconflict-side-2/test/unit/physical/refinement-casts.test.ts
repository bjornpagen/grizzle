/**
 * A cast of a stored column to a domain whose CHECK every value of the column's own type meets keeps the column's value
 * and raises nothing (sql/uncast.ts), so a read sought at the cast column is sought at the column: the catalog judges
 * which domain holds which (physical/access/catalog.ts catalogOver `domainContains`), a domain its own and its
 * ancestors' along its chain (ir/scalar.ts subsumes), and of two text refinements, the one whose language within its
 * bound holds the other's within its own (check/refinement/index.ts guarantees). A union's column of two text arms is
 * typed at the outer one's refinement (check/refinement/index.ts combine), so the inner arm's column is cast to it: metis's
 * Author and Child, a child of 64 bytes of `^.+$` and one of 69 bytes of `^.*$`, whose union's read at a child was
 * refused UnrepresentableKey where the catalog judged only the chain, the inner arm's request keyed by the cast.
 *
 * The box: nine text refinements, of lowercase letters or any characters, one or more or any, of no bound or within 8
 * or 16 UTF-8 bytes, the wildcard none of them, and Slug, a declared domain over lowercase letters of no bound, each the
 * type of one field of T.
 *
 * Oracle: a model of the box's languages (refinement-casts.fixtures.ts holds): a refinement's values are a refinement's
 * whose pattern's language holds its own and whose bound holds its bound, each of the box's patterns of members of every
 * byte length to its bound; Slug's are its own and its base's; a refinement's no declared domain's.
 */
import { assert, defined } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option } from "effect"
import { keysInOrder } from "#compiler/sql/requests.ts"
import { keyTermText } from "#compiler/sql/requests.ts"
import { succeeded } from "#test/support/assert.ts"
import { servedInstallation } from "#test/support/compiled-served.ts"
import {
	armsGen,
	catalogHolds,
	holds,
	pairGen,
	unionOf
} from "#test/unit/physical/refinement-casts.fixtures.ts"

/** The kill of the catalog that judges a domain's chain alone, as it did. */
const chainAlone = {
	file: "packages/engine/src/physical/access/catalog.ts",
	original: "\t\t\t\t(subsumes(supType, subType) || guarantees(subType, supType, law.patterns))\n",
	replacement: "\t\t\t\tsubsumes(supType, subType)\n",
	why: "A text refinement holds no other's values: a union's inner arm's column, cast to the outer arm's refinement, is sought at the cast, which no index holds, and the read is refused UnrepresentableKey, metis's Author and Child."
} as const

/**
 * The catalog judges a domain to hold another's values exactly where the model does: it is the other or the other's
 * ancestor, or both are text refinements, the other's language within its bound inside its own within its bound.
 *
 * Budget: every ordered pair of the box's ten domains, 100 cases over one compile.
 */
export const aDomainHoldsAnothersValuesExactlyWhereItIsAnAncestorOrItsRefinementHoldsTheOthers =
	property.exhaust(finite(pairGen), {
		needs: {},
		situations: [],
		check: () => (p) =>
			Effect.sync(() => {
				assert.equal(
					catalogHolds(p),
					holds(p.sup, p.sub),
					`${p.sup}'s domain holds every value of ${p.sub}'s as the model says`
				)
			}),
		oracle: {
			kind: "specification",
			name: "a model of the box's languages within their bounds and Slug's chain"
		},
		box: "every ordered pair of nine text refinements, of lowercase letters or any characters, one or more or any, of no bound or within 8 or 16 bytes, and Slug, a declared domain over lowercase letters",
		kept: [],
		kills: [
			chainAlone,
			{
				file: "packages/engine/src/physical/access/catalog.ts",
				original:
					"\t\t\t\t(subsumes(supType, subType) || guarantees(subType, supType, law.patterns))\n",
				replacement: "\t\t\t\tguarantees(subType, supType, law.patterns)\n",
				why: "A declared domain is no value of its base's refinement: a cast of a Slug column to its base keeps the column's values, and judged to raise, it is kept."
			},
			{
				file: "packages/engine/src/physical/access/catalog.ts",
				original:
					"\t\t\t\t(subsumes(supType, subType) || guarantees(subType, supType, law.patterns))\n",
				replacement:
					"\t\t\t\t(subsumes(supType, subType) || guarantees(supType, subType, law.patterns))\n",
				why: "The inner refinement is judged to hold the outer's values: a cast of a column of any characters within 16 bytes to the refinement of one or more within 8 is dropped, and the values it refuses are read as its own."
			}
		]
	})

/**
 * A read of a union of two text arms, the outer one's refinement holding the inner one's, at a child its parameter
 * names, is served by an equality lookup of each arm's relation at its child, whichever arm the union reads first.
 *
 * Budget: every pair of the box's refinements of a byte bound one of which holds the other, 15, each union's arms in
 * either order, a served compile of each.
 */
export const aUnionOfTwoTextArmsIsSoughtAtEachArmsColumnWhereTheOuterRefinementHoldsTheInner =
	property.exhaust(finite(armsGen), {
		needs: {},
		situations: [],
		check: () => (arms) =>
			Effect.sync(() => {
				const { Top, program } = unionOf(arms)
				const served = succeeded(
					servedInstallation(Top, { p: program }),
					`the read of a union of ${arms.inner} and ${arms.outer}`
				)
				for (const arm of ["A", "B"]) {
					const request = defined(
						Arr.findFirst(served.requests, (r) => r.relation === arm).pipe(Option.getOrUndefined),
						`${arm}'s request`
					)
					assert.equal(request.use, "equality lookup", `${arm} is sought by equality`)
					assert.deepEqual(
						Arr.map(keysInOrder(request.keys), (k) => keyTermText(k.column)),
						["child"],
						`${arm} is sought at its child`
					)
				}
			}),
		oracle: {
			kind: "specification",
			name: "each arm's relation sought by equality at its child"
		},
		box: "two arms, each a relation of a child of one of the box's text refinements of a byte bound, the outer one's holding the inner one's, in either order",
		kept: [],
		kills: [chainAlone]
	})
