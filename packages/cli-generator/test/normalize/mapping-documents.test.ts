/**
 * A discriminator's mapping value (OpenAPI 3.0 to 3.2, Discriminator Object; design 3.3): a component name of the
 * entry, else a URI reference resolved against the base of the document that holds the discriminator, into any
 * document of the set, a URI with no fragment naming the whole document. Check reports a discriminator's value that
 * names no Schema Object (DSC-03, DSC-04), an OpenAPI document's root among them, in the entry or the other document
 * that holds it, and the hint labels the branch the mapping reaches after its `$ref` chain.
 *
 * Oracle: the Discriminator Object's mapping rule and design D-OQ9's hint, applied to the drawn set.
 */
import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	mappingActual,
	mappingExpected,
	mappingSpace
} from "#test/normalize/mapping-documents.fixtures.ts"

/**
 * A mapping value in the entry or in another document of the set reaches its target, in either, from the document
 * that holds it, or check reports it in that document; the hint labels the branch it reaches, alias or not, the alias
 * reached by a `$ref` or by the mapping alone.
 */
export const mappingDocuments = property.exhaust(finite(mappingSpace), {
	box: "every line, the discriminator and its branch in the entry, in another document or apart, every form of its value (a whole document among them), to a component or its alias, in mapping or defaultMapping, the alias reached by a $ref or by the mapping alone",
	needs: {},
	situations: [],
	check: () => (sketch) =>
		Effect.gen(function* () {
			const actual = yield* mappingActual(sketch)
			assert.deepEqual(actual, mappingExpected(sketch))
		}),
	oracle: {
		kind: "specification",
		name: "the Discriminator Object's mapping rule and design D-OQ9's hint, applied to the drawn set"
	},
	kept: [],
	kills: [
		{
			file: "packages/cli-generator/src/check/grammar.ts",
			original: "Option.exists(nodeOfKey(resolution, key), isObject)",
			replacement: "Option.exists(nodeAt(resolution.value, key.pointer), isObject)",
			why: "An entry mapping's target in another document is looked up in the entry, so check refuses it as DSC-03 or DSC-04; the property fails."
		},
		{
			file: "packages/cli-generator/src/normalize/bodies.ts",
			original: "Option.match(mappingTarget(resolution, root.document, value), {",
			replacement: "Option.match(mappingTarget(resolution, resolution.document, value), {",
			why: "The hint resolves a mapping value in another document against the entry's base, so the branch it reaches keeps no label; the property fails."
		},
		{
			file: "packages/cli-generator/src/normalize/bodies.ts",
			original: "onSome: (key) => [{ at: keyOf(settle(resolution, key)), label }]",
			replacement: "onSome: (key) => [{ at: keyOf(key), label }]",
			why: "A mapping to an alias of a branch's component labels nothing, the branch reached after its $ref chain; the property fails."
		},
		{
			file: "packages/cli-generator/src/resolve/index.ts",
			original: "Option.fromUndefinedOr(resolution.resources.get(resource))",
			replacement:
				"Option.fromUndefinedOr(resource === resolution.document ? resolution.document : undefined)",
			why: "A URI reference reaches the entry alone, so a mapping into another document of the set resolves nowhere; the property fails."
		},
		{
			file: "packages/cli-generator/src/resolve/index.ts",
			original: 'Option.getOrElse(() => ""),\n\t\t\t\t\tfragmentPointer,',
			replacement: 'Option.getOrElse(() => "#"),\n\t\t\t\t\tfragmentPointer,',
			why: "A URI with no fragment names nothing, so a mapping naming a fragment document whole is refused as DSC-03 or DSC-04; the property fails."
		},
		{
			file: "packages/cli-generator/src/resolve/index.ts",
			original: "(pointer) => pointer !== rootPointer || resolution.fragments.has(document)",
			replacement: "(pointer) => pointer !== rootPointer || true",
			why: "An OpenAPI document's root is taken for a schema, so a mapping naming the entry whole resolves and DSC-03 or DSC-04 is lost; the property fails."
		},
		{
			file: "packages/cli-generator/src/resolve/index.ts",
			original: "this.pushMappingTargets(place, discriminator.value)",
			replacement: "",
			why: "A mapping target no $ref reaches is never walked, so an alias in another document keeps its $ref unresolved and the branch it names keeps no label; the property fails."
		},
		{
			file: "packages/cli-generator/src/resolve/index.ts",
			original: "this.discriminators.push(keyAt(place))",
			replacement: "",
			why: "A discriminator outside the entry is never read by check, so its unresolved mapping value is not DSC-03 or DSC-04 and the hint is kept; the property fails."
		},
		{
			file: "packages/cli-generator/src/check/grammar.ts",
			original: "toDiagnostic(resolution, document, rules[finding.code], finding)",
			replacement: "toDiagnostic(resolution, resolution.document, rules[finding.code], finding)",
			why: "A finding in another document of the set is placed in the entry, so DSC-03 or DSC-04 names the wrong document and the hint is kept; the property fails."
		}
	]
})
