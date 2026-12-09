/** What the properties of message.test.ts read: its spaces, models and helpers. */

import {
	aimed,
	type Aimed,
	array,
	constant,
	element,
	type Gen,
	int,
	map,
	option,
	weighted,
	steeredAt,
	type Steered
} from "@bjornpagen/testing/gen"
import { matching } from "@bjornpagen/testing/pattern"
import { regex } from "arkregex"
import { Array as Arr, Data, Option, String as Str } from "effect"
import {
	type Artifact,
	CompileError,
	malformedArtifact,
	prose,
	type ProseTag
} from "#compiler/core/errors.ts"
import { SourceLoc } from "#compiler/core/loc.ts"

/** A tagged failure whose message is empty, and a server error it may be caused by. */
class Server extends Data.TaggedError("Server")<{
	readonly sqlstate: string
	readonly constraint: string | undefined
}> {}

/** A tagged failure with no field at all, which a plain rendering would show as `new Error("")`. */
class Released extends Data.TaggedError("Released") {}

export class Statement extends Data.TaggedError("Statement")<{
	readonly stage: string
	readonly file: string
	readonly line: number
	readonly cause: unknown
	/** A record holding an error, as a ReadError's `raised` holds its acquisition's cause. */
	readonly raised: { readonly cause: unknown }
}> {}

/** Words a report prints as they are, so a field's value is found in it as drawn. */
const word = matching(regex("^[a-z][a-z0-9]{3,9}$"))

/** The error a failure is caused by, as data: a tagged one with fields, a fieldless one, a plain Error, or none. */
type InnerSketch =
	| { readonly kind: "tagged"; readonly sqlstate: string; readonly constraint: string | undefined }
	| { readonly kind: "fieldless" }
	| { readonly kind: "error"; readonly text: string }
	| { readonly kind: "none" }

/** The error an inner sketch stands for, made afresh. */
export const innerOf = (inner: InnerSketch): unknown => {
	switch (inner.kind) {
		case "tagged":
			return new Server({ sqlstate: inner.sqlstate, constraint: inner.constraint })
		case "fieldless":
			return new Released()
		case "error":
			return new Error(inner.text)
		case "none":
			return undefined
	}
}

/** The text a report must state of an inner error. */
export const innerStated = (inner: InnerSketch): ReadonlyArray<string> => {
	switch (inner.kind) {
		case "tagged":
			return [
				"Server",
				inner.sqlstate,
				...(inner.constraint === undefined ? [] : [inner.constraint])
			]
		case "fieldless":
			return ["Released"]
		case "error":
			return [inner.text]
		case "none":
			return []
	}
}

/** Where the inner error sits: the failure's cause, or a field's record. */
type At = "the chain" | "a field"

interface TaggedSketch {
	readonly stage: string
	readonly file: string
	readonly line: number
	readonly inner: InnerSketch
	readonly at: At
}

/** What the tagged-failure property requires: each kind of cause, and an inner error in the chain and in a field. */
export type TaggedFeature = `caused: ${InnerSketch["kind"]}` | `inner in ${At}`

/** An inner error sketch of `kind`. */
const innerOfKind = (kind: InnerSketch["kind"]): Gen<InnerSketch> => {
	switch (kind) {
		case "tagged":
			return (source) => ({
				kind: "tagged",
				sqlstate: source.draw(matching(regex("^[0-9A-Z]{5}$"))),
				constraint: Option.getOrUndefined(source.draw(option(word)))
			})
		case "fieldless":
			return constant<InnerSketch>({ kind: "fieldless" })
		case "error":
			return map(word, (text): InnerSketch => ({ kind: "error", text }))
		case "none":
			return constant<InnerSketch>({ kind: "none" })
	}
}

const innerGen: Gen<InnerSketch> = weighted<InnerSketch>([
	[1, innerOfKind("tagged")],
	[1, innerOfKind("fieldless")],
	[1, innerOfKind("error")],
	[1, innerOfKind("none")]
])

/** A tagged failure whose cause `inner` draws, sitting where `at` draws. */
const taggedOf =
	(inner: Gen<InnerSketch>, at: Gen<At>): Gen<TaggedSketch> =>
	(source) => ({
		stage: source.draw(word),
		file: source.draw(word),
		line: source.draw(int(-1000, 1000)),
		inner: source.draw(inner),
		at: source.draw(at)
	})

/** A tagged failure reaching `feature` on every draw: a cause of its kind, or a plain Error cause where it names. */
const taggedAim = (feature: TaggedFeature): Gen<TaggedSketch> => {
	switch (feature) {
		case "caused: tagged":
			return taggedOf(innerOfKind("tagged"), element<At>(["the chain", "a field"]))
		case "caused: fieldless":
			return taggedOf(innerOfKind("fieldless"), element<At>(["the chain", "a field"]))
		case "caused: error":
			return taggedOf(innerOfKind("error"), element<At>(["the chain", "a field"]))
		case "caused: none":
			return taggedOf(innerOfKind("none"), element<At>(["the chain", "a field"]))
		case "inner in the chain":
			return taggedOf(innerOfKind("error"), constant<At>("the chain"))
		case "inner in a field":
			return taggedOf(innerOfKind("error"), constant<At>("a field"))
	}
}

/**
 * The tagged-failure property's space: every sketch, and a steered case whose turn aims at a pending situation drawn at
 * it (taggedAim), so the steered phase reaches every situation in at most as many cases as there are.
 */
export const taggedSpace: Aimed<TaggedSketch, TaggedFeature> = aimed(
	taggedOf(innerGen, element<At>(["the chain", "a field"])),
	{
		"caused: tagged": taggedAim("caused: tagged"),
		"caused: fieldless": taggedAim("caused: fieldless"),
		"caused: error": taggedAim("caused: error"),
		"caused: none": taggedAim("caused: none"),
		"inner in the chain": taggedAim("inner in the chain"),
		"inner in a field": taggedAim("inner in a field")
	}
)

/**
 * What a case ended with that carries no message: a value that is no Error, an Error whose message is empty, or one such
 * Error that forges CompileError's tag, `_tag: "CompileError"` with no reason, which is no CompileError.
 */
type End =
	| { readonly kind: "undefined" }
	| { readonly kind: "text"; readonly value: string }
	| { readonly kind: "object"; readonly value: { readonly n: number; readonly w: string } }
	| { readonly kind: "empty Error"; readonly code: string }
	| { readonly kind: "forged CompileError"; readonly code: string }

/** An end of `kind`. */
const endOfKind = (kind: End["kind"]): Gen<End> => {
	switch (kind) {
		case "undefined":
			return constant<End>({ kind: "undefined" })
		case "text":
			return map(word, (value): End => ({ kind: "text", value }))
		case "object":
			return (source): End => ({
				kind: "object",
				value: { n: source.draw(int(-(2 ** 31), 2 ** 31 - 1)), w: source.draw(word) }
			})
		case "empty Error":
			return map(word, (code): End => ({ kind: "empty Error", code }))
		case "forged CompileError":
			return map(word, (code): End => ({ kind: "forged CompileError", code }))
	}
}

const endGen: Gen<End> = weighted<End>([
	[1, endOfKind("undefined")],
	[1, endOfKind("text")],
	[1, endOfKind("object")],
	[1, endOfKind("empty Error")],
	[1, endOfKind("forged CompileError")]
])

/** What the end property requires: each kind of end. */
export type EndFeature = `ended with ${End["kind"]}`

const endKinds = [
	"undefined",
	"text",
	"object",
	"empty Error",
	"forged CompileError"
] as const satisfies ReadonlyArray<End["kind"]>

export const endSituations = Arr.map(endKinds, (kind) => `ended with ${kind}` as const)

/**
 * The end property's space: every end, and a steered case whose turn aims at a pending situation drawn at it, an end
 * of that kind, so the steered phase reaches every situation in at most as many cases as there are.
 */
export const endSpace: Steered<End, EndFeature> = steeredAt(endGen, {
	"ended with undefined": endOfKind("undefined"),
	"ended with text": endOfKind("text"),
	"ended with object": endOfKind("object"),
	"ended with empty Error": endOfKind("empty Error"),
	"ended with forged CompileError": endOfKind("forged CompileError")
})

/** A path into a value: words and indices. */
const pathGen: Gen<ReadonlyArray<string | number>> = array(
	weighted<string | number>([
		[1, word],
		[1, int(0, 9)]
	]),
	{
		min: 0,
		max: 3
	}
)

/** A location: a word for its label and a path. */
const locGen: Gen<SourceLoc> = (source) => SourceLoc(source.draw(word), source.draw(pathGen))

/** The reasons whose one fact is a sentence: the located refusals a builder states in its own words. */
const proseTags: Arr.NonEmptyReadonlyArray<ProseTag> = [
	"MalformedDescription",
	"UnsupportedOperation",
	"UnsupportedLawFamily",
	"MissingDiscriminant",
	"AttachedParentUnbound",
	"AttachedPage",
	"DescribedHeadingMismatch",
	"DomainLiteral"
]

const artifacts: Arr.NonEmptyReadonlyArray<Artifact> = [
	"snapshot",
	"manifest",
	"folder",
	"meta",
	"ledger",
	"canonical",
	"fingerprint"
]

/**
 * A CompileError as data: a located refusal stated as a sentence, a collision of two locations, or an artifact
 * malformed at a path; and the path of a value it is found within, none when it is reported where it was made.
 */
type CompileErrorSketch = (
	| {
			readonly kind: "prose"
			readonly tag: ProseTag
			readonly at: SourceLoc
			readonly text: string
	  }
	| {
			readonly kind: "collision"
			readonly at: SourceLoc
			readonly other: SourceLoc
			readonly identifier: string
	  }
	| {
			readonly kind: "artifact"
			readonly artifact: Artifact
			readonly at: ReadonlyArray<string | number>
			readonly text: string
	  }
) & { readonly within: ReadonlyArray<string | number> }

/** A CompileError sketch of `kind`, found within a value at the path `withinGen` draws. */
const compileErrorOfKind =
	(
		kind: CompileErrorSketch["kind"],
		withinGen: Gen<ReadonlyArray<string | number>>
	): Gen<CompileErrorSketch> =>
	(source) => {
		const within = source.draw(withinGen)
		switch (kind) {
			case "prose":
				return {
					kind: "prose",
					tag: source.draw(element(proseTags)),
					at: source.draw(locGen),
					text: source.draw(word),
					within
				}
			case "collision":
				return {
					kind: "collision",
					at: source.draw(locGen),
					other: source.draw(locGen),
					identifier: source.draw(word),
					within
				}
			case "artifact":
				return {
					kind: "artifact",
					artifact: source.draw(element(artifacts)),
					at: source.draw(pathGen),
					text: source.draw(word),
					within
				}
		}
	}

const compileErrorGen: Gen<CompileErrorSketch> = (source) => {
	const within = source.draw(pathGen)
	return source.draw(
		compileErrorOfKind(
			source.draw(element(["prose", "collision", "artifact"] as const)),
			constant(within)
		)
	)
}

/** What the CompileError property requires: each kind of CompileError, and one found within a value. */
export type CompileErrorFeature = CompileErrorSketch["kind"] | "found within a value"

/** A path of one to three steps: a value an error is found within. */
const withinPathGen: Gen<ReadonlyArray<string | number>> = array(
	weighted<string | number>([
		[1, word],
		[1, int(0, 9)]
	]),
	{ min: 1, max: 3 }
)

/** A CompileError sketch reaching `feature` on every draw: one of its kind, or a prose refusal found within a value. */
const compileErrorAim = (feature: CompileErrorFeature): Gen<CompileErrorSketch> => {
	switch (feature) {
		case "prose":
		case "collision":
		case "artifact":
			return compileErrorOfKind(feature, pathGen)
		case "found within a value":
			return compileErrorOfKind("prose", withinPathGen)
	}
}

/**
 * The CompileError property's space: compileErrorGen, and a steered case whose turn aims at a pending situation drawn
 * at it (compileErrorAim), so the steered phase reaches every situation in at most as many cases as there are.
 */
export const compileErrorSpace: Aimed<CompileErrorSketch, CompileErrorFeature> = aimed(
	compileErrorGen,
	{
		prose: compileErrorAim("prose"),
		collision: compileErrorAim("collision"),
		artifact: compileErrorAim("artifact"),
		"found within a value": compileErrorAim("found within a value")
	}
)

export const compileErrorOf = (k: CompileErrorSketch): CompileError => {
	switch (k.kind) {
		case "prose":
			return CompileError.make(prose(k.tag, k.at, k.text))
		case "collision":
			return CompileError.make({
				_tag: "IdentifierCollision",
				at: k.at,
				other: k.other,
				identifier: k.identifier,
				what: "relation",
				declaration: `relation ${k.identifier}`,
				otherDeclaration: `relation ${Str.capitalize(k.identifier)}`
			})
		case "artifact":
			return malformedArtifact(k.artifact, k.at, k.text)
	}
}
