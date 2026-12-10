/**
 * A generated field's rule, as the checked schema applies it (check/generated.ts, analysis/schema.ts), and where a closed
 * read may stand, judged by the specification turned into a checker (testing doctrine, rule 3): `expectedOfGraph`,
 * `expectedOfInputs`, `expectedOfLevels` and `expectedOfPosition` state the rule again over each case's own shape,
 * sharing no code with the checker they judge.
 *
 * The law is "admitted iff no generated field reads a generated field" (PostgreSQL: "A generation expression cannot
 * reference another generated column", doc/src/sgml/ddl.sgml). A refusal is GeneratedRefused {at, relation, field,
 * rule}, checked in this order:
 * 1. each generated field in field-name order (code units): first `notRowLocal {input}`, the first input beyond its row
 *    in the order its description states it (pre-order), then `readsGenerated {read}`, the least generated field it
 *    reads in code units, itself included;
 * 2. only then the typing, least field first: `type {declared, expression}` where the expression's type is not the
 *    declared one (OPEN-U4 (a)).
 * A closed read of a closed relation declared above the field's level is MalformedDescription at the field. A query's
 * closed read is total wherever it stands: at a key its relation may lack it is PartialOperation, and at a held key it
 * is a value of its type in a rule's filter, a head, a binding, an aggregate and a producer alike. Every assertion reads the refusal's structured fields and its location's path, never its text.
 *
 * The boxes, each exhausted (rule 9):
 * - **Read graphs:** a caller-written key and up to three fields, each written by its caller (a boolean) or generated
 *   from any subset of them, declared of its expression's type (boolean) or another (integer): every graph over at
 *   most four fields, 5,000 cases. Self-reads, 2-cycles, 3-cycles and acyclic chains are named features, all refused
 *   alike at the least generated field that reads one, naming the least one it reads.
 * - **Inputs beyond the row:** two fields, each written or generated from up to two items in order, an item a read of
 *   either field, one of the five inputs beyond a row, or a parameter nested one level down: 5,476 cases. The relational
 *   negation holds a variable among its bindings, so a walk that visits a node's operands before the node answers the
 *   variable; the nested parameter before a shallow input tells pre-order from breadth-first.
 * - **Levels:** the reading relation and the closed relations each at the root level or its extension, read by C.at or
 *   C.row, bare or under an operation: 16 cases.
 * - **Query positions:** C.at and C.row in a filter, a head, a binding, an aggregate and a producer, K holding a row
 *   at every handle of Q or at x alone: 20 cases.
 *
 * The fields are declared in the order b, Z, a, whose code-unit order is Z, a, b and whose locale order is a, b, Z,
 * and a field's reads are stated in declaration order, so declaration order, locale order and "the first read stated"
 * each answer another field than the rule does.
 *
 * Features: self-reads, 2-cycles, 3-cycles and acyclic chains; each input beyond a row, pre-order against
 * breadth-first; each level of a closed read; each place a query states a term.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, Formatter } from "effect"
import { refused, succeeded } from "#test/support/assert.ts"
import { checkAuthored, checking, checkOptions } from "#test/support/policy.ts"
import {
	expectedOfGraph,
	expectedOfInputs,
	expectedOfLevels,
	type GraphFeature,
	graphFeature,
	graphGen,
	graphSchema,
	type InputFeature,
	inputFeatures,
	inputsGen,
	inputsSchema,
	judged,
	levelGen,
	levelSchema,
	type Position,
	positionGen,
	expectedOfPosition,
	positionQuery,
	positions,
	positionsSchema
} from "#test/unit/check/derived.fixtures.ts"

/** A generated field's rule and where a closed read stands admits a relation exactly when no generated field reads a generated field, refusing at the least edge, and types only then. */
export const aGeneratedFieldsRuleAndWhereAClosedReadStandsAdmitsARelationExactlyWhenNoGeneratedFieldReadsAGeneratedFieldRefusingAtTheLeastEdgeAndTypesOnlyThen =
	property.exhaust(finite(graphGen), {
		needs: {},
		situations: [
			"a self-read",
			"a 2-cycle",
			"a 3-cycle",
			"an acyclic chain",
			"a type refused",
			"admitted"
		] satisfies ReadonlyArray<Reached<GraphFeature>>,
		check: (_, c: Case<GraphFeature>) => (graph) =>
			Effect.sync(() => {
				judged(graphSchema(graph), expectedOfGraph(graph), Formatter.format(graph))
				c.note(graphFeature(graph))
			}),
		oracle: {
			kind: "specification",
			name: "the generated-field rule restated over the graph (expectedOfGraph)"
		},
		box: "every read graph over a caller-written key and up to three fields, each written or generated from any subset of them, of its expression's type or another",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/check/generated.ts",
				original: "\tconst reads = exprFieldReads(expr).toSorted(compareStrings)",
				replacement: "\tconst reads = exprFieldReads(expr).toSorted((a, b) => a.localeCompare(b))",
				why: "A generated field's reads ordered by locale (check/generated.ts); the read graphs property fails."
			},
			{
				file: "packages/engine/src/check/generated.ts",
				original: "\tconst read = reads.find(generated)",
				replacement: "\tconst read = reads.findLast(generated)",
				why: "The least generated field a field reads is passed over for the greatest (check/generated.ts); the read graphs property fails."
			}
		]
	})

/** A generated field's rule and where a closed read stands refuses each generated field in field-name order at its first input beyond the row in pre-order, before its reads. */
export const aGeneratedFieldsRuleAndWhereAClosedReadStandsRefusesEachGeneratedFieldInFieldNameOrderAtItsFirstInputBeyondTheRowInPreOrderBeforeItsReads =
	property.exhaust(finite(inputsGen), {
		needs: {},
		situations: [
			"beyond the row: var",
			"beyond the row: param",
			"beyond the row: parent",
			"beyond the row: value",
			"beyond the row: absent",
			"a nested input before a shallow one",
			"a read refused before a greater field's input",
			"admitted"
		] satisfies ReadonlyArray<Reached<InputFeature>>,
		check: (_, c: Case<InputFeature>) => (fields) =>
			Effect.sync(() => {
				judged(inputsSchema(fields), expectedOfInputs(fields), Formatter.format(fields))
				for (const feature of inputFeatures(fields)) {
					c.note(feature)
				}
			}),
		oracle: {
			kind: "specification",
			name: "the generated-field rule restated over the items (expectedOfInputs)"
		},
		box: "two fields, each written or generated from up to two items in order: a read of either field, one of the five inputs beyond a row, or a parameter nested one level down",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/core/canonical.ts",
				original: 'this.#close(frame.value, "array")',
				replacement: "{}",
				why: 'Operator mutant b9e6483c98 at packages/engine/src/core/canonical.ts:764 in <module>: `this.#close(frame.value, "array")` becomes `{}`; the property fails (the census, lane TESTPOLICY2).'
			}
		]
	})

/** A generated field's rule and where a closed read stands refuses a generated field's closed read of a closed relation above its level, and admits one at or below it. */
export const aGeneratedFieldsRuleAndWhereAClosedReadStandsRefusesAGeneratedFieldsClosedReadOfAClosedRelationAboveItsLevelAndAdmitsOneAtOrBelowIt =
	property.exhaust(finite(levelGen), {
		needs: {},
		situations: ["above", "at or below"] satisfies ReadonlyArray<Reached<"above" | "at or below">>,
		check: (_, k: Case<"above" | "at or below">) => (c) =>
			Effect.sync(() => {
				judged(levelSchema(c), expectedOfLevels(c), Formatter.format(c))
				k.note(c.closed > c.reader ? "above" : "at or below")
			}),
		oracle: { kind: "specification", name: "the level rule (expectedOfLevels)" },
		box: "the reading relation and the closed relations each at the root level or its extension, read by C.at or C.row, bare or under an operation",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/text/refinement.ts",
				original: "!head.ok",
				replacement: "head.ok",
				why: "Operator mutant f0a4f60831 at packages/engine/src/text/refinement.ts:271 in analyzeEach: `!head.ok` becomes `head.ok`; the property fails (the census, lane TESTPOLICY2)."
			}
		]
	})

/**
 * A generated field's rule and where a closed read stands admits a closed read at a held key wherever a query states a
 * term, as a value of its type, and refuses one at a key its relation may lack wherever it stands.
 */
export const aGeneratedFieldsRuleAndWhereAClosedReadStandsAdmitsAClosedReadAtAHeldKeyWhereverAQueryStatesATermAsAValueOfItsTypeAndRefusesOneAtAKeyItsRelationMayLackWhereverItStands =
	property.exhaust(finite(positionGen), {
		needs: {},
		situations: positions satisfies ReadonlyArray<Reached<Position>>,
		check: (_, k: Case<Position>) => (c) =>
			Effect.sync(() => {
				const why = Formatter.format(c)
				const result = checkAuthored(
					checking(positionsSchema(c)),
					positionQuery(c),
					checkOptions("query")
				)
				const expected = expectedOfPosition(c)
				switch (expected.kind) {
					case "admitted":
						succeeded(result, why)
						break
					case "unheld": {
						const reason = refused(result, "PartialOperation", why).reason
						assert.equal(reason.precondition, "held", why)
						assert.deepEqual(reason.guard, { kind: "has", relation: "K" }, why)
						break
					}
					case "noSum":
						assert.deepEqual(
							refused(result, "UnsupportedOperation", why).reason.capability,
							{ kind: "term", gap: { kind: "nativeAggregate", fn: "sum", type: expected.type } },
							why
						)
						break
					case "notRange":
						assert.deepEqual(
							refused(result, "MalformedDescription", why).reason.what,
							{ kind: "check", fault: { kind: "rangeArgument", fn: "pack", type: expected.type } },
							why
						)
						break
				}
				k.note(c.position)
			}),
		oracle: {
			kind: "specification",
			name: "a closed read is total wherever a query states it, a value of its type at a held key (expectedOfPosition)"
		},
		box: "C.at and C.row at each of the five places a query states a term, K holding every handle of Q or x alone",
		kept: [],
		kills: [
			{
				file: "packages/text/src/regex/categories.generated.ts",
				original: ',\n\t"Cs"',
				replacement: "",
				why: 'Operator mutant 9ce7149535 at packages/text/src/regex/categories.generated.ts:36 in <module>: `,  "Cs"` becomes ``; the property fails (the census, lane TESTPOLICY2).'
			},
			{
				file: "packages/engine/src/scalar/compute/typing.ts",
				original: "\t\tif (!this.heldKey(desc.relation, key, heading)) {\n",
				replacement: "\t\tif (false && !this.heldKey(desc.relation, key, heading)) {\n",
				why: "C.at admitted at any key: K.at(w, q) where K holds x alone compiles in a filter, a head, a binding and an aggregate."
			}
		]
	})
