/** What the property of security-documents.test.ts reads: a 3.2 security requirement naming a scheme `key` of the entry or of another document of the set, by name or by URI. */

import type { Json } from "@bjornpagen/grizzle-text/utf8"
import { constant, type Gen, oneOf } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, Option } from "effect"
import { checkSpecText } from "#check/index.ts"
import { fixedDocumentUri } from "#model/brands.ts"
import { normalize } from "#normalize/index.ts"
import {
	authorConfigOf,
	configUri,
	documentAt,
	entryText,
	resolvedAt
} from "#test/support/normalizing.ts"

/** A document of the set: the entry, or `keys.json` beside it. */
type Home = "entry" | "member"

/**
 * How the requirement names the scheme: its component name; a fragment; a relative reference naming the document
 * that holds it; or an absolute URI of that document.
 */
type Form = "name" | "fragment" | "relative" | "absolute"

/** Where the requirement is listed: the root's `security`, the operation's, or the author config's requirement. */
type At = "root" | "operation" | "author"

/**
 * A requirement in the list `at`, naming by `form` the scheme `key` of `home`; `both` when the other document holds a
 * scheme `key` too. The entry's `key` is http bearer, the member's an apiKey header.
 */
export type SchemeSketch = Readonly<{
	home: Home
	form: Form
	both: boolean
	at: At
}>

const memberText = "file:///spec/keys.json"

const fileOf = (home: Home): string => (home === "entry" ? "openapi.json" : "keys.json")

const uriOf = (home: Home): string => (home === "entry" ? entryText : memberText)

const pointer = "/components/securitySchemes/key"

/** Every home, form and list, the other document holding a `key` or not. */
export const schemeSpace: Gen<SchemeSketch> = (source) => ({
	home: oneOf([constant<Home>("entry"), constant<Home>("member")])(source),
	form: oneOf([
		constant<Form>("name"),
		constant<Form>("fragment"),
		constant<Form>("relative"),
		constant<Form>("absolute")
	])(source),
	both: oneOf([constant(false), constant(true)])(source),
	at: oneOf([constant<At>("root"), constant<At>("operation"), constant<At>("author")])(source)
})

/** The requirement name the sketch writes. */
const nameOf = (sketch: SchemeSketch): string => {
	switch (sketch.form) {
		case "name":
			return "key"
		case "fragment":
			return `#${pointer}`
		case "relative":
			return `${fileOf(sketch.home)}#${pointer}`
		case "absolute":
			return `${uriOf(sketch.home)}#${pointer}`
	}
}

/** Whether `home` holds a scheme `key`. */
const holds = (sketch: SchemeSketch, home: Home): boolean => sketch.home === home || sketch.both

/** The list: the requirement, and an anonymous alternative that stays when the requirement is dropped. */
const listOf = (sketch: SchemeSketch): Json => [{ [nameOf(sketch)]: [] }, {}]

const entryOf = (sketch: SchemeSketch): Json =>
	documentAt("3.2", {
		...(holds(sketch, "entry")
			? { components: { securitySchemes: { key: { scheme: "bearer", type: "http" } } } }
			: {}),
		...(sketch.at === "root" ? { security: listOf(sketch) } : {}),
		paths: {
			"/a": {
				get: {
					...(sketch.at === "operation" ? { security: listOf(sketch) } : {}),
					responses: { "200": { description: "ok" } }
				}
			}
		}
	})

const memberOf = (sketch: SchemeSketch): Json =>
	holds(sketch, "member")
		? { components: { securitySchemes: { key: { in: "header", name: "X-Key", type: "apiKey" } } } }
		: {}

/** A scheme as the model states it: its name, the document and pointer it stands at, and its type. */
type SchemeModel = readonly [name: string, document: string, pointer: string, type: string]

/** The diagnostic codes, each with its document; the schemes; and the operation's alternatives, each its schemes. */
export type SchemesModel = Readonly<{
	codes: ReadonlyArray<readonly [code: string, document: string]>
	schemes: ReadonlyArray<SchemeModel>
	alternatives: Option.Option<ReadonlyArray<ReadonlyArray<string>>>
}>

/** The scheme the requirement names: a name or a fragment the entry's `key`, a reference the `key` of its document. */
const targetOf = (sketch: SchemeSketch): Option.Option<Home> => {
	switch (sketch.form) {
		case "name":
		case "fragment":
			return holds(sketch, "entry") ? Option.some("entry") : Option.none()
		case "relative":
		case "absolute":
			return Option.some(sketch.home)
	}
}

/**
 * A 3.2 requirement name is an entry component name, else a URI reference resolved against the entry's base to a
 * Security Scheme Object of any document of the set (OpenAPI 3.2, Security Requirement Object). The entry's schemes
 * are modelled by name; a scheme of another document a requirement reaches follows them, named `key` unless the entry
 * declares a `key`, then by the URI as written. The operation uses it; a name that reaches nothing is SEC-10 at check
 * (SEC-10/undeclared-scheme at normalize for the author's requirement, which check never reads), and its alternative
 * is dropped, the anonymous one kept.
 */
export const schemesExpected = (sketch: SchemeSketch): SchemesModel => {
	const declared: ReadonlyArray<SchemeModel> = holds(sketch, "entry")
		? [["key", entryText, pointer, "http"]]
		: []
	const target = targetOf(sketch)
	const reached = Option.filter(target, (home) => home === "member")
	const named = holds(sketch, "entry") ? nameOf(sketch) : "key"
	const unresolved: ReadonlyArray<readonly [string, string]> =
		sketch.at === "author"
			? [["SEC-10/undeclared-scheme", configUri]]
			: [["SEC-10/unresolved-scheme", entryText]]

	return {
		codes: Option.isNone(target) ? unresolved : [],
		schemes: [
			...declared,
			...Option.match(reached, {
				onNone: () => [],
				onSome: (): ReadonlyArray<SchemeModel> => [[named, memberText, pointer, "apiKey"]]
			})
		],
		alternatives: Option.some([
			...Option.match(target, {
				onNone: () => [],
				onSome: (home) => [[home === "member" ? named : "key"]]
			}),
			[]
		])
	}
}

/** Check's findings and normalize's diagnostics, the schemes it models and the operation's alternatives. */
export const schemesActual = (sketch: SchemeSketch) =>
	Effect.gen(function* () {
		const resolution = yield* resolvedAt("3.2", entryOf(sketch), [
			{ document: fixedDocumentUri(memberText), kind: "fragment" as const, value: memberOf(sketch) }
		])
		const findings = yield* checkSpecText(resolution)
		const config = yield* authorConfigOf(
			sketch.at === "author"
				? { security: { add: { requirement: listOf(sketch), schemes: {} } } }
				: {}
		)
		const { api, diagnostics } = yield* normalize(resolution, {
			checkFindings: findings,
			config,
			configDocument: configUri
		})
		const model: SchemesModel = {
			codes: Arr.map([...findings, ...diagnostics], (each) => [each.code, each.document] as const),
			schemes: Arr.map(api.securitySchemes, (scheme): SchemeModel => [
				scheme.name,
				scheme.origin.document,
				scheme.origin.pointer,
				scheme.kind.type
			]),
			alternatives: Option.map(Arr.head(api.operations), (operation) =>
				Arr.map(operation.security.alternatives, (alternative) =>
					Arr.map(alternative.uses, (use) => use.scheme)
				)
			)
		}
		return model
	})
