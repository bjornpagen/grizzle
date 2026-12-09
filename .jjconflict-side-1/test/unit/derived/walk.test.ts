/**
 * What a definition reads and what inputs it needs (schema/walk.ts queryUses) through an import: the import's bound
 * parameters are the binding's, so an importer needs exactly its own parameters, the import's parameters its binding
 * leaves open (every one, when it matches the import itself), and the parameters its binding expressions use; it
 * reads its own relations and the import's.
 *
 * Property: over drawn imports and importers (a schema of two relations of three uuid fields; an import over one of
 * them whose second and third fields are each left free, bound to a variable or to a parameter named from a pool of
 * three; an importer over one of them that matches the import itself or binds each of the import's parameters to a
 * variable, a parameter of its own from the same pool, a literal, or nothing, and perhaps a parameter of its own in
 * a condition), queryUses' inputs and relations are exactly the rule's, each compared as a set.
 *
 * Oracle: the rule above, stated over the sketch (expectedInputs).
 *
 * Features: an input bound to a variable, to an importer's parameter, to a literal, or left open; the import matched
 * itself; an importer's parameter named as an import's; a parameterless importer of a parameterized import.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { queryValueDesc } from "#compiler/query/build/query.ts"
import { inputTexts, queryUses } from "#compiler/schema/walk.ts"
import {
	type BoundInput,
	boundInputGen,
	boundInputsOf,
	expectedInputs,
	featuresOf,
	importBinding,
	importCaseSpace,
	importerOf,
	type ImportFeature,
	nearest,
	type NestedPart,
	nestedPartGen,
	readingIn
} from "#test/unit/derived/walk.fixtures.ts"

/**
 * QueryUses over imports needs exactly the parameters an import's binding leaves open or uses, beside its own, and
 * reads the import's relations.
 *
 * @limitKind derived
 * @derivation floor 50, a quarter of 200, what its suite stated before it became a property
 *   (test/unit/derived/walk.test.ts:195 at 8cad5bce)
 */
export const queryUsesOverImportsNeedsExactlyTheParametersAnImportsBindingLeavesOpenOrUsesBesideItsOwnAndReadsTheImportsRelations =
	property.explore(importCaseSpace, {
		needs: {},
		budget: { floor: 50 },
		check: (_, k: Case<ImportFeature>) => (c) =>
			Effect.sync(() => {
				const desc = defined(queryValueDesc(importerOf(c)), "a query value the builder made")
				const uses = queryUses(desc)
				const inputs = inputTexts(uses.inputs)
				assertThat(inputs, setOf(expectedInputs(c)), "the parameters the importer needs")
				assertThat(
					[...uses.relations],
					setOf(Arr.dedupe([`R${c.imported}`, `R${c.importer}`])),
					"the relations the importer reads, its own and its import's"
				)
				k.noteAll(featuresOf(c, inputs))
			}),
		oracle: {
			kind: "specification",
			name: "an importer's inputs are its own, the import's its binding leaves open, and those its binding expressions use"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/schema/walk.ts",
				original: "\t\t\tif (!boundBy(input, bind)) {\n\t\t\t\tthis.#input(input)\n\t\t\t}\n",
				replacement: "\t\t\tthis.#input(input)\n",
				why: "queryUses keeps every input of a bound import, its bound parameters included."
			}
		]
	})

/**
 * A query reads a nested query alike in every part of it (schema/walk.ts queryUses): a nearest-neighbour search read
 * under the empty bind map in a match, a filter's or the head's negation, a call's rows argument, an import's bind map, a
 * bind map's rows' own bind map, an attachment or an interior stage is a relation it reads, an approximate search of it
 * (which a role's query entry refuses as entryApproximate) and its one closed import.
 */
export const aQueryReadsANestedQueryAlikeInEveryPartOfIt = property.exhaust(finite(nestedPartGen), {
	needs: {},
	situations: [
		"match",
		"negation",
		"headNegation",
		"callRows",
		"bindRows",
		"nestedBindRows",
		"attachment",
		"interior"
	] satisfies ReadonlyArray<Reached<NestedPart>>,
	check: (_, k: Case<NestedPart>) => (part) =>
		Effect.sync(() => {
			k.note(part)
			const uses = queryUses(readingIn(part))
			assert.ok(uses.relations.has("Near"), `${part}: the search's relation is read`)
			assert.ok(uses.approximates, `${part}: the query searches approximately`)
			assert.equal(uses.closedImports.length, 1, `${part}: one closed import`)
			assert.ok(uses.closedImports[0] === nearest, `${part}: the closed import is the search`)
		}),
	oracle: {
		kind: "specification",
		name: "a nested query read under the empty bind map is read, searched and imported closed wherever the query reads it"
	},
	box: "every part of a query a nested query is read in",
	kept: [],
	kills: [
		{
			file: "packages/engine/src/schema/walk.ts",
			original: "\t\tthis.approximates ||= inner.approximates\n",
			replacement: "",
			why: "A search read through an import is no approximate search of its reader's: a role's query entry reading one is admitted."
		},
		{
			file: "packages/engine/src/schema/walk.ts",
			original: "\t\t\tthis.closedImports.add(query)\n",
			replacement: "",
			why: "No import is a closed one: a definition's closed imports are read in place, not through their stored tables."
		}
	]
})

/**
 * A bind map binds an imported query's input only by a term of its kind (schema/walk.ts queryUses inputs): a scalar
 * parameter by a scalar term, a relation parameter by a relation parameter or rows. A binding of the other kind binds
 * nothing of it, so the input stays the importer's, beside the inputs the binding itself reads.
 */
export const aBindMapBindsAnImportsInputOnlyByATermOfItsKind = property.exhaust(
	finite(boundInputGen),
	{
		needs: {},
		situations: [
			"parameter/literal",
			"parameter/relationParam",
			"parameter/rows",
			"relationParameter/literal",
			"relationParameter/relationParam",
			"relationParameter/rows"
		] satisfies ReadonlyArray<Reached<BoundInput>>,
		check: (_, k: Case<BoundInput>) => (form) =>
			Effect.sync(() => {
				k.note(form)
				assertThat(
					inputTexts(queryUses(importBinding(form)).inputs),
					setOf(boundInputsOf(form)),
					`${form}: the importer's inputs`
				)
			}),
		oracle: {
			kind: "specification",
			name: "an input is bound by a binding of its own kind, else open, beside the binding's own inputs"
		},
		box: "a scalar or a relation parameter bound to a literal, a relation parameter or rows",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/schema/walk.ts",
				original:
					'\t\t\treturn term !== undefined && term.kind !== "relationParam" && term.kind !== "rows"\n',
				replacement: "\t\t\treturn term !== undefined\n",
				why: "A relation-valued binding binds a scalar parameter of its name: the importer's input is hidden."
			},
			{
				file: "packages/engine/src/schema/walk.ts",
				original: '\t\t\treturn term?.kind === "relationParam" || term?.kind === "rows"\n',
				replacement: "\t\t\treturn term !== undefined\n",
				why: "A scalar binding binds a relation parameter of its name: the importer's input is hidden."
			}
		]
	}
)
