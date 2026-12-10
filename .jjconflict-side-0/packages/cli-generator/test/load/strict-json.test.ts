/**
 * The strict JSON loader against an oracle that reads the same document from the tree it was rendered from: a generated
 * document, written with generated whitespace and escapes, loads as its own value, and when it breaks a rule the loader
 * refuses it with the code, pointer and position the oracle derives from the tree and the rendering. The rules, in the
 * loader's order: UTF-8; then JSON syntax; then, in document order, a repeated key (compared after unescaping) and an
 * unsafe number literal at a `default`, `enum` or `const` site (never inside `example`/`examples`, never as a name under
 * a name map such as `properties` or `webhooks`). No size, depth or count refuses a document: it is its own user's. A
 * document's YAML twin is judged as its JSON text is: it loads as the same value, or is refused for the same unsafe
 * number at the same pointer.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { Option } from "effect"
import {
	actual,
	documentGen,
	expected,
	type Feature,
	featuresOf,
	render,
	twinActual,
	twinExpected,
	type TwinFeature,
	twinFeatures
} from "#test/load/strict-json.fixtures.ts"

/**
 * A generated document loads as its own value or is refused exactly as its tree says. Its budget is the count its suite stated
 * before the conversion: 600 independent cases, and up to 2000 steered while a situation is unreached.
 */
export const strictJson = property.explore(documentGen, {
	needs: {},
	situations: [
		"loaded",
		"invalid syntax",
		"not UTF-8",
		"a repeated key",
		"an unsafe number at a data site",
		"an unsafe number under an example",
		"a byte order mark",
		"a multi-byte character before a finding"
	] satisfies ReadonlyArray<Reached<Feature>>,
	check: (_, k: Case<Feature>) => (doc) =>
		Effect.gen(function* () {
			const rendered = render(doc)
			const want = expected(doc, rendered)
			const got = yield* actual(doc, rendered)
			k.noteAll(featuresOf(doc, rendered, want))
			assert.deepEqual(got, want)
		}),
	oracle: {
		kind: "second-implementation",
		name: "the document's value, or the refusal's code, pointer and position, derived from the tree it was rendered from"
	},
	kept: [],
	budget: { floor: 150, steered: 2000 },
	kills: [
		{
			file: "packages/cli-generator/src/load/json.ts",
			original: 'top.key = Str.includes("\\\\")(raw) ? unescapeKey(raw) : raw',
			replacement: "top.key = raw",
			why: "Keys are compared before unescaping, so a key repeated under another escape spelling is not refused as a duplicate (and one escaped alike is); the property fails."
		},
		{
			file: "packages/cli-generator/src/load/json.ts",
			original: "formatPointer(Arr.map(frames, (frame) =>",
			replacement: "formatPointer(Arr.map(Arr.dropRight(frames, 1), (frame) =>",
			why: "A finding's pointer names the parent object instead of the member, so a repeated key or an unsafe number is reported one level up; the property fails."
		},
		{
			file: "packages/cli-generator/src/load/numbers.ts",
			original: 'case "nameMap":\n\t\t\treturn "schema"\n',
			replacement: 'case "nameMap":\n',
			why: "valueContext reads every key under a name map such as `properties` as a keyword, so a property named `default`, `enum` or `const` makes its schema a data site and its number literals unsafe; the property fails."
		},
		{
			file: "packages/cli-generator/src/load/numbers.ts",
			original: "const value = Math.abs(Number(token))",
			replacement: "const value = Math.abs(Math.trunc(Number(token)))",
			why: "isUnsafeNumber reads only a literal's integer part, so a decimal at a data site is judged against the wrong double; the property fails."
		},
		{
			file: "packages/cli-generator/src/load/json.ts",
			original: "column: codePointCount(Arr.lastNonEmpty(lines)) + 1,",
			replacement: "column: Arr.lastNonEmpty(lines).length + 1,",
			why: "A finding's column counts UTF-16 units, not code points, so a finding after an astral character on its line is placed one column too far; the property fails."
		},
		{
			file: "packages/cli-generator/src/load/json.ts",
			original: "\tstate.frames.push(",
			replacement: "\tvoid (",
			why: "An opened object or array pushes no frame, so its members are read in the enclosing container's context; the property fails (CATCH's evidence, mutant 531cb6ed1f)."
		}
	]
})

/**
 * A document's YAML twin, its tree in YAML flow style, loads as the JSON text does: the same value, or the same unsafe
 * number refused at the same pointer, under a name map (`webhooks` among them) as under a keyword. Documents whose JSON
 * refusal is their syntax, encoding or a repeated key are no twin's: YAML's parser judges those first.
 */
export const yamlTwinJudgedAlike = property.explore(documentGen, {
	needs: {},
	situations: ["a twin loaded", "a twin refused for an unsafe number"] satisfies ReadonlyArray<
		Reached<TwinFeature>
	>,
	check: (_, k: Case<TwinFeature>) => (doc) =>
		Effect.gen(function* () {
			const want = twinExpected(doc, render(doc))
			k.noteAll(twinFeatures(want))
			const got = yield* twinActual(doc)
			if (Option.isSome(want)) {
				assert.deepEqual(got, want)
			}
		}),
	oracle: {
		kind: "second-implementation",
		name: "the JSON loader's verdict on the same tree, its value or its unsafe number's code and pointer"
	},
	kept: [],
	budget: { floor: 150, steered: 2000 },
	kills: [
		{
			file: "packages/cli-generator/src/load/yaml.ts",
			original: "} else if (Predicate.isNumber(value) && isUnsafeData(node, mode)) {",
			replacement: "} else if (false) {",
			why: "The YAML loader never judges a number's literal, so a YAML twin keeps the rounded double of an unsafe number its JSON text is refused for; the property fails."
		},
		{
			file: "packages/cli-generator/src/load/yaml.ts",
			original: "child(pair.value, memberMode(mode, key))",
			replacement: "child(pair.value, mode)",
			why: "A YAML member's value is read in its object's mode, never its key's, so no number is ever at a data site; the property fails."
		}
	]
})
