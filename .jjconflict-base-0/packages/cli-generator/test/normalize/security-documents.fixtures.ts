/** What the property of security-documents.test.ts reads: a 3.2 security requirement naming a scheme `key` of the entry or of another document of the set, by name or by URI, a component or standing elsewhere in its document. */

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

/** Where `key` stands in its document: `/components/securitySchemes/key`, or `/x-keys/key`, no component. */
type Place = "component" | "extension"

/**
 * A requirement in the list `at`, naming by `form` the scheme `key` of `home`, standing at `place`; `both` when the
 * other document holds a scheme `key` there too. The entry's `key` is http bearer, the member's an apiKey header.
 */
export type SchemeSketch = Readonly<{
	home: Home
	form: Form
	place: Place
	both: boolean
	at: At
}>

const memberText = "file:///spec/keys.json"

const fileOf = (home: Home): string => (home === "entry" ? "openapi.json" : "keys.json")

const uriOf = (home: Home): string => (home === "entry" ? entryText : memberText)

const pointerOf = (sketch: SchemeSketch): string =>
	sketch.place === "component" ? "/components/securitySchemes/key" : "/x-keys/key"

/** Every home, form, place and list, the other document holding a `key` or not. */
export const schemeSpace: Gen<SchemeSketch> = (source) => ({
	home: oneOf([constant<Home>("entry"), constant<Home>("member")])(source),
	form: oneOf([
		constant<Form>("name"),
		constant<Form>("fragment"),
		constant<Form>("relative"),
		constant<Form>("absolute")
	])(source),
	place: oneOf([constant<Place>("component"), constant<Place>("extension")])(source),
	both: oneOf([constant(false), constant(true)])(source),
	at: oneOf([constant<At>("root"), constant<At>("operation"), constant<At>("author")])(source)
})

/** The requirement name the sketch writes. */
const nameOf = (sketch: SchemeSketch): string => {
	switch (sketch.form) {
		case "name":
			return "key"
		case "fragment":
			return `#${pointerOf(sketch)}`
		case "relative":
			return `${fileOf(sketch.home)}#${pointerOf(sketch)}`
		case "absolute":
			return `${uriOf(sketch.home)}#${pointerOf(sketch)}`
	}
}

/** Whether `home` holds a scheme `key`. */
const holds = (sketch: SchemeSketch, home: Home): boolean => sketch.home === home || sketch.both

/** The list: the requirement, and an anonymous alternative that stays when the requirement is dropped. */
const listOf = (sketch: SchemeSketch): Json => [{ [nameOf(sketch)]: [] }, {}]

/** The members that place `scheme` as `key` at the sketch's place, when `home` holds it. */
const placed = (sketch: SchemeSketch, home: Home, scheme: Json): Readonly<Record<string, Json>> => {
	if (!holds(sketch, home)) {
		return {}
	}

	return sketch.place === "component"
		? { components: { securitySchemes: { key: scheme } } }
		: { "x-keys": { key: scheme } }
}

const entryOf = (sketch: SchemeSketch): Json =>
	documentAt("3.2", {
		...placed(sketch, "entry", { scheme: "bearer", type: "http" }),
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
	placed(sketch, "member", { in: "header", name: "X-Key", type: "apiKey" })

/** A scheme as the model states it: its name, the document and pointer it stands at, and its type. */
type SchemeModel = readonly [name: string, document: string, pointer: string, type: string]

/** The diagnostic codes, each with its document; the schemes; and the operation's alternatives, each its schemes. */
export type SchemesModel = Readonly<{
	codes: ReadonlyArray<readonly [code: string, document: string]>
	schemes: ReadonlyArray<SchemeModel>
	alternatives: Option.Option<ReadonlyArray<ReadonlyArray<string>>>
}>

/**
 * The scheme the requirement names: a name the entry's component `key`, a fragment the entry's `key` wherever it
 * stands, a reference the `key` of its document.
 */
const targetOf = (sketch: SchemeSketch): Option.Option<Home> => {
	switch (sketch.form) {
		case "name":
			return holds(sketch, "entry") && sketch.place === "component"
				? Option.some("entry")
				: Option.none()
		case "fragment":
			return holds(sketch, "entry") ? Option.some("entry") : Option.none()
		case "relative":
		case "absolute":
			return Option.some(sketch.home)
	}
}

/**
 * A 3.2 requirement name is an entry component name, else a URI reference resolved against the entry's base to a
 * Security Scheme Object of any document of the set, wherever it stands there (OpenAPI 3.2, Security Requirement
 * Object). The entry's components are modelled by name; any other scheme a requirement reaches, of another document
 * or of the entry outside its components, follows them, named `key` when it is a component and the entry declares no
 * `key`, else by the URI as written. The operation uses it; a name that reaches nothing is SEC-10 at check
 * (SEC-10/undeclared-scheme at normalize for the author's requirement, which check never reads), and its alternative
 * is dropped, the anonymous one kept.
 */
export const schemesExpected = (sketch: SchemeSketch): SchemesModel => {
	const component = sketch.place === "component"
	const declared: ReadonlyArray<SchemeModel> =
		holds(sketch, "entry") && component ? [["key", entryText, pointerOf(sketch), "http"]] : []
	const target = targetOf(sketch)
	const reached = Option.filter(target, (home) => home === "member" || !component)
	const named = component && !holds(sketch, "entry") ? "key" : nameOf(sketch)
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
				onSome: (home): ReadonlyArray<SchemeModel> => [
					[named, uriOf(home), pointerOf(sketch), home === "entry" ? "http" : "apiKey"]
				]
			})
		],
		alternatives: Option.some([
			...Option.match(target, {
				onNone: () => [],
				onSome: () => [[Option.isSome(reached) ? named : "key"]]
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
