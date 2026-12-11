/**
 * Every key a program fixes at its parameter is bound to the parameter where its stored relation is read (the
 * constant-column pass, lower/optimize/propagate): a learner's ledger, each relation of the unit Learner keyed by its
 * child first, a refined text as edullm's learner is, which a filter of the parameter spells as plain text, and a box
 * of ChangeSets whose every read and write of one is at the parameter `child`, which reaches the read only through a
 * column that carries it, a query's projection of the parameter, a filter above the join a write navigates, a union
 * whose every arm projects it, a union no arm of which reads it that two readers read at it, a take correlated with a
 * projected row, a node two readers read at it, one of them through a source a filter holds at it, or a delta the
 * change added (its producer, the delta's insert). Each program
 * compiles as a reality write at READ COMMITTED, its write statements in every form and its read-backs.
 *
 * Oracle: specification, read off each statement's AST apart from the compiler (propagate.fixtures.ts unboundOf): every
 * stored read of a unit relation stands in a core whose conditions spell `child = $child`, the placeholder itself
 * through casts, its own or an equality of the core above a derived table carried into each core the table's rows come
 * through, a UNION's every arm among them, and every INSERT into one with ON CONFLICT takes its child from the
 * placeholder, through its own CTEs, as the borrow checker reads both (program/isolation/extract.ts pushedInto).
 */

import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import {
	childReadsOf,
	deliveredParamsOf,
	pairedSent,
	type Program,
	programGen,
	sentOf,
	type Twice,
	twiceGen,
	twiceSent,
	unboundOf
} from "#test/unit/lower/propagate.fixtures.ts"

/** Every key a program fixes at its parameter is bound to it where its stored relation is read. */
export const everyKeyAProgramFixesAtItsParameterIsBoundToItWhereItsStoredRelationIsRead =
	property.exhaust(finite(programGen), {
		box: "a learner's programs over Session, Visit and Mark at the parameter child, each reaching a key through a carried column",
		needs: {},
		situations: [],
		check: (_, k: Case<Program>) => (program) =>
			Effect.sync(() => {
				k.note(program)
				const sent = sentOf(program)
				assert.ok(sent.length > 0, `${program}: the program sends a statement`)
				for (const statement of sent) {
					assert.deepEqual(unboundOf(statement), [], `${program}: every key bound at its read`)
				}
			}),
		oracle: {
			kind: "specification",
			name: "every stored read of a unit relation spells child = $child in its core, and every arbitration of one takes its child from the placeholder"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/optimize/propagate/index.ts",
				original:
					'\t\t: value.kind === "param" && sameScalarType(value.type, enteredType(column))\n',
				replacement: "\t\t: false\n",
				why: "A refined child's parameter, compared as text, stands at no column of the child's type: the write's navigation reads Visit at Session's column, and its insert takes Mark's child from it."
			},
			{
				file: "packages/engine/src/lower/optimize/propagate/index.ts",
				original:
					"\t\t\tsameScalarType(enteredType(baseOf(a.type)), enteredType(baseOf(b.type)))\n",
				replacement: "\t\t\tsameScalarType(a.type, b.type)\n",
				why: "One placeholder read at the child's refined text and at the plain text a filter spells it at is two values: the shared query of every visit, which one rule filters at the parameter and another joins to the sessions a filter holds at it, is kept at no child, and Visit is read over every learner."
			},
			{
				file: "packages/engine/src/lower/optimize/propagate/index.ts",
				original: "\t\t\t\tread.push(ref.node)\n\t\t\t\treturn value\n",
				replacement: "\t\t\t\treturn undefined\n",
				why: "No reference reads the value its column holds: the write's navigation reads Visit LATERAL at the column of Session's step, and its INSERT takes the child from the source's column, where nothing spells the parameter."
			},
			{
				file: "packages/engine/src/lower/optimize/propagate/index.ts",
				original: "\t\t\t\tadded.push(o.source.id)\n",
				replacement: "\t\t\t\treturn o\n",
				why: "No occurrence of a stored relation fixes the key its region holds at the parameter: the read-back joins Visit to the projected rows by the column of their CTE, which binds nothing."
			},
			{
				file: "packages/engine/src/lower/optimize/propagate/index.ts",
				original:
					'\t\tcase "OrderedResult":\n\t\tcase "Union":\n\t\tcase "Intersect":\n\t\tcase "Difference":\n\t\t\treturn edgesOf(node)\n\t\t\t\t.filter((e) => e === input)\n\t\t\t\t.map(() => kept)\n',
				replacement:
					'\t\tcase "OrderedResult":\n\t\tcase "Intersect":\n\t\tcase "Difference":\n\t\t\treturn edgesOf(node)\n\t\t\t\t.filter((e) => e === input)\n\t\t\t\t.map(() => kept)\n\t\tcase "Union":\n\t\t\treturn edgesOf(node)\n\t\t\t\t.filter((e) => e === input)\n\t\t\t\t.map(() => none)\n',
				why: "A union's arm is kept at nothing its readers keep the union at: the pooled read-back's union of every child's visits and sessions, which both its rules read at the parameter, reads Visit and Session at the keys of the rows its readers read it at, a column of their CTE, where each arm read them at the placeholder; no condition of the arm's core or of one above it spells the parameter, and the oracle finds each arm unbound."
			},
			{
				file: "packages/engine/src/write/insert/protocol.ts",
				original: "\t\t\t\t\treturn [not(storedRepeat(w, relation, sought, repeats))]\n",
				replacement: "\t\t\t\t\treturn [not(storedRepeat(w, relation, inCol, repeats))]\n",
				why: "The insert withholds the rows Visit repeats by a probe of Visit at its input CTE's column, which carries the parameter it projects but spells none: the projected program's insert reads Visit at a child no parameter spells."
			},
			{
				file: "packages/engine/src/write/frontend/compile.ts",
				original:
					"\treturn { added: new Map([...sources].filter(([relation]) => !opaque.has(relation))) }\n",
				replacement: "\treturn { added: new Map() }\n",
				why: "A delta holds nothing its relation's inserts hold: the read-back reads Mark at the added visits' columns."
			}
		]
	})

/**
 * A key a filter fixes at two parameters restricts the stored read below it at one of them, alike in either order of its
 * conjuncts: every row `child = $child AND child = $other` keeps holds both, so the filter keeps its input at the least
 * of them (propagate heldValues), never at neither, which reads Visit over every child, nor at the one an order of the
 * conjuncts picks.
 */
export const aKeyAFilterFixesAtTwoParametersRestrictsTheReadsBelowItAlikeInEitherOrderOfItsConjuncts =
	property.exhaust(finite(twiceGen), {
		box: "the shared query of every visit read at the rows a filter fixes the child of at the parameters child and other, its two conjuncts in either order",
		needs: {},
		situations: [],
		check: (_, k: Case<Twice>) => (order) =>
			Effect.sync(() => {
				k.note(order)
				const reads = (o: Twice) => Arr.map(twiceSent(o), childReadsOf)
				assert.ok(
					Arr.some(reads(order), Arr.some(Str.startsWith("visit at "))),
					`${order}: a statement reads Visit at its child by a parameter`
				)
				assert.deepEqual(
					reads(order),
					reads(order === "child first" ? "other first" : "child first"),
					`${order}: each statement's stored reads read at their child by the parameters the other order reads them by`
				)
			}),
		oracle: {
			kind: "specification",
			name: "the read-back's read of Visit at its child by a parameter, and each statement's stored reads of a unit relation read at their child by the same parameters in either order of the filter's conjuncts"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/optimize/propagate/index.ts",
				original:
					"\t\t\tconst least = headNonEmpty(sortNonEmpty(given, mapInput(compareStrings, heldText)))\n",
				replacement: "\t\t\tconst least = headNonEmpty(given)\n",
				why: "A column a filter fixes at two parameters is kept at the one its conjuncts state first: the shared query's Visit is read at `child = $child` where the filter states child first, and at `child = $other` where it states other first."
			}
		]
	})

/**
 * A key a filter fixes at two parameters is delivered alike in either order of its conjuncts: the filter holds its
 * child, for a reference read in its place, at a value only where its input and its conjuncts give it one (propagate
 * valuesOf, heldValues), and `child = $child AND child = $other` gives it two beside the one its input holds, which only
 * the order of the conjuncts would pick one of. The read below it, restricted at the least of them, delivers that one in
 * either order.
 */
export const aKeyAFilterFixesAtTwoParametersIsDeliveredAlikeInEitherOrderOfItsConjuncts =
	property.exhaust(finite(twiceGen), {
		box: "the shared query of every visit read at the rows a filter fixes the child of at the parameters child and other, its two conjuncts in either order",
		needs: {},
		situations: [],
		check: (_, k: Case<Twice>) => (order) =>
			Effect.sync(() => {
				k.note(order)
				const delivered = (o: Twice) => Arr.map(twiceSent(o), deliveredParamsOf)
				assert.deepEqual(
					delivered(order),
					delivered(order === "child first" ? "other first" : "child first"),
					`${order}: each statement's columns deliver the parameters the other order's deliver`
				)
			}),
		oracle: {
			kind: "specification",
			name: "each statement's columns, each delivering the same parameter in either order of the filter's conjuncts"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/optimize/propagate/index.ts",
				original: "\treturn heldValues(given, holds)\n",
				replacement: "\treturn new Map(given)\n",
				why: "A column a filter's conjuncts fix at two parameters is held at the one stated last: the read-back delivers its child as `$other` where the filter states child first, and as `$child` where it states other first."
			}
		]
	})

/**
 * A key two sources of a region hold at two parameters restricts the stored read it joins them to at one of them, alike
 * in either order of the sources: every row of the region holds both, a source bound at `$child` beside one bound at
 * `$other`, so the region keeps the read at the least of them (propagate classValues, heldValues), never at neither,
 * which reads Visit at the bound row's columns alone, nor at the one its first source gives.
 */
export const aKeyTwoSourcesHoldAtTwoParametersRestrictsTheReadItJoinsAlikeInEitherOrderOfTheSources =
	property.exhaust(finite(twiceGen), {
		box: "Visit read at the rows two bindings of the child's stages' paths give, one at the parameter child and one at other, in either order",
		needs: {},
		situations: [],
		check: (_, k: Case<Twice>) => (order) =>
			Effect.sync(() => {
				k.note(order)
				const reads = (o: Twice) => Arr.map(pairedSent(o), childReadsOf)
				assert.ok(
					Arr.some(reads(order), Arr.some(Str.startsWith("visit at "))),
					`${order}: a statement reads Visit at its child by a parameter`
				)
				assert.deepEqual(
					reads(order),
					reads(order === "child first" ? "other first" : "child first"),
					`${order}: each statement's stored reads read at their child by the parameters the other order reads them by`
				)
			}),
		oracle: {
			kind: "specification",
			name: "the read-back's read of Visit at its child by a parameter, and each statement's stored reads of a unit relation read at their child by the same parameters in either order of the region's sources"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/optimize/propagate/index.ts",
				original: "\treturn { classOf, values: heldValues(given, holds) }\n",
				replacement: "\treturn { classOf, values: new Map(given.toReversed()) }\n",
				why: "A class two sources hold at two parameters is held at the one its first source gives: the read-back reads Visit at `child = $child` where the source bound at child comes first, and at `child = $other` where the other does."
			},
			{
				file: "packages/engine/src/lower/optimize/propagate/index.ts",
				original:
					'\t\t\treturn holds === "joined" || given.every((other) => sameHeld(other, least))\n',
				replacement: "\t\t\treturn given.every((other) => sameHeld(other, least))\n",
				why: "A class two sources hold at two parameters keeps the read it joins them to at neither: the read-back reads Visit LATERAL at the second binding's columns alone, binding its child to no parameter."
			}
		]
	})
