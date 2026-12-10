/**
 * A 3.2 security requirement name (OpenAPI 3.2, Security Requirement Object; design 6.5): an entry component name,
 * else a URI reference resolved against the entry's base to a Security Scheme Object of any document of the set,
 * a component or not. Check reports a name that reaches nothing (SEC-10); normalize models any other scheme a
 * requirement reaches, of another document or of the entry outside its components, beside the entry's components,
 * named by its component name where it is one and that is free and by the URI as written otherwise, and the operation
 * uses it, from the root's list, the operation's or the author config's requirement.
 *
 * Oracle: the Security Requirement Object's name rule and design 6.5's scheme model, applied to the drawn set.
 */
import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	schemeSpace,
	schemesActual,
	schemesExpected
} from "#test/normalize/security-documents.fixtures.ts"

/** A requirement reaches the scheme its name names, in the entry or another document of the set, and uses it. */
export const securityDocuments = property.exhaust(finite(schemeSpace), {
	box: "a 3.2 requirement in the root's list, the operation's or the author config's, naming by name, fragment, relative or absolute URI a scheme of the entry or of another document, a component or at /x-keys/key, that document alone holding it there or both",
	needs: {},
	situations: [],
	check: () => (sketch) =>
		Effect.gen(function* () {
			const actual = yield* schemesActual(sketch)
			assert.deepEqual(actual, schemesExpected(sketch))
		}),
	oracle: {
		kind: "specification",
		name: "the Security Requirement Object's name rule and design 6.5's scheme model, applied to the drawn set"
	},
	kept: [],
	kills: [
		{
			file: "packages/cli-generator/src/normalize/security.ts",
			original: "if (taken.has(name) || Option.isNone(key) || Option.isNone(tokens)) {",
			replacement:
				"if (taken.has(name) || Option.isNone(key) || Option.isNone(tokens) || (key.value.document === resolution.document && componentToken(key.value) === undefined)) {",
			why: "A URI to a scheme of the entry outside its components is left unmodelled, as before, so normalize refuses it SEC-10/undeclared-scheme and drops its alternative; the property fails."
		},
		{
			file: "packages/cli-generator/src/resolve/index.ts",
			original: "? componentByUri(resolution, resolution.document, name)",
			replacement:
				"? Option.filter(componentByUri(resolution, resolution.document, name), (key) => key.document === resolution.document)",
			why: "A requirement URI reaches the entry alone, so a scheme of another document is SEC-10 and its alternative dropped; the property fails."
		},
		{
			file: "packages/cli-generator/src/normalize/security.ts",
			original: "const resolved = exact ? name : (schemes.byUri.get(name) ?? name)",
			replacement: "const resolved = name",
			why: "A requirement URI is read as a scheme name, so it names no declared scheme and its alternative is dropped; the property fails."
		},
		{
			file: "packages/cli-generator/src/normalize/security.ts",
			original: "(own !== undefined && !used.has(own) ? own : name)",
			replacement: "(own ?? name)",
			why: "A scheme of another document takes its component name though the entry declares it, so the requirement uses the entry's scheme; the property fails."
		},
		{
			file: "packages/cli-generator/src/normalize/security.ts",
			original: "if (key.value.document === resolution.document && own !== undefined) {",
			replacement:
				"if (key.value.document === resolution.document && own !== undefined && own.length < 0) {",
			why: "An entry component a URI names is modelled a second time under the URI, so the schemes list it twice; the property fails."
		},
		{
			file: "packages/cli-generator/src/normalize/security.ts",
			original: "...Arr.flatMap(operations, (operation) => namesOf(operation.node)),",
			replacement: "",
			why: "An operation's requirement names are never read, so a scheme of another document only it names is not modelled; the property fails."
		},
		{
			file: "packages/cli-generator/src/normalize/security.ts",
			original: "...namesOf(resolution.value),",
			replacement: "",
			why: "The root's requirement names are never read, so a scheme of another document only it names is not modelled; the property fails."
		},
		{
			file: "packages/cli-generator/src/normalize/security.ts",
			original: "...Arr.flatMap(author.config.security?.add?.requirement ?? [], Record.keys)",
			replacement: "",
			why: "The author config's requirement names are never read, so a URI it names is undeclared; the property fails."
		}
	]
})
