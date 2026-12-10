/**
 * What the properties of report.test.ts read: the run a generation report records (accepted servers, diagnostics of
 * either severity at every scope, input documents and the digests of their contents, renames and the generator's
 * version), and the report design 8.1 makes of it.
 */

import { array, element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, Option, String as Str } from "effect"
import type { Digest } from "effect/crypto"
import { fixedDocumentUri } from "#model/brands.ts"
import {
	diagnosticScopes,
	diagnosticSeverities,
	documentScope,
	elementScope,
	makeDiagnostic,
	plainAdvice,
	scopeName
} from "#model/diagnostic.ts"
import type {
	Diagnostic,
	DiagnosticInput,
	DiagnosticOperation,
	DiagnosticScope,
	ScopeName
} from "#model/diagnostic.ts"
import { sha256Hex } from "#model/digest.ts"
import { formatPointer } from "#model/pointer.ts"
import type { GenerationReportInput } from "#report/index.ts"

/** A diagnostic of a run: its severity and scope, and the row it is coded under. */
type DiagnosticSketch = Readonly<{
	severity: Diagnostic["severity"]
	scope: ScopeName
	code: string
}>

const CODES = [
	"PRM-27/compound-nested",
	"PRM-19/ignored-header",
	"DOC-1/unsupported-version"
] as const

const diagnosticGen: Gen<DiagnosticSketch> = (source) => ({
	severity: source.draw(element(diagnosticSeverities)),
	scope: source.draw(element(diagnosticScopes)),
	code: source.draw(element(CODES))
})

/** The operation a sketch's operation and field scopes stand in. */
const sketchOperation: DiagnosticOperation = { _tag: "routed", method: "GET", path: "/x" }

/** The scope a sketch's scope name stands for: an operation's and a field's at the sketch's operation. */
const scopeOfName = (name: ScopeName): DiagnosticScope => {
	switch (name) {
		case "document":
			return documentScope
		case "operation":
			return { _tag: "operation", operation: sketchOperation }
		case "element":
			return elementScope
		case "field":
			return { _tag: "field", operation: sketchOperation, wire: "a" }
	}
}

/** A scope's members in the printed report: its name, the sketch's operation where it stands in one, a field's wire. */
const scopeMembers = (scope: DiagnosticScope) => {
	const operation = { method: sketchOperation.method, path: sketchOperation.path }

	switch (scope._tag) {
		case "operation":
			return { operation, scope: "operation" }
		case "field":
			return { operation, scope: "field", wire: "a" }
		case "document":
		case "element":
		case "operationElement":
		case "wireElement":
		case "sharedWireElement":
		case "sharedField":
			return { scope: scopeName(scope) }
	}
}

/** The diagnostic a sketch stands for, made as the generator makes one. */
const diagnosticOf = (sketch: DiagnosticSketch, place: number): Effect.Effect<Diagnostic> => {
	const fields: DiagnosticInput = {
		advice: plainAdvice,
		code: sketch.code,
		document: fixedDocumentUri("file:///spec.json"),
		element: "Parameter style deepObject",
		message: `diagnostic ${String(place)}`,
		openapi: "3.0.3",
		pointer: formatPointer(["paths", "/x", "get", String(place)]),
		related: [],
		scope: scopeOfName(sketch.scope),
		severity: sketch.severity,
		specSection: fixedDocumentUri("https://spec.openapis.org/oas/v3.0.4.html#style-values")
	}
	return makeDiagnostic(fields)
}

/** One run a report records. */
type RunSketch = Readonly<{
	servers: ReadonlyArray<string>
	diagnostics: ReadonlyArray<DiagnosticSketch>
	inputs: ReadonlyArray<Readonly<{ document: string; content: string }>>
	renames: ReadonlyArray<Readonly<{ from: string; to: string }>>
	version: string
}>

/** Runs of up to four diagnostics, three inputs, two servers and two renames, in any order. */
export const runSpace: Gen<RunSketch> = (source) => ({
	servers: source.draw(
		array(element(["https://api.example.com", "https://eu.example.com/v2"]), { min: 0, max: 2 })
	),
	diagnostics: source.draw(array(diagnosticGen, { min: 0, max: 4 })),
	inputs: source.draw(
		array(
			(inner) => ({
				document: inner.draw(
					element(["file:///spec.json", "file:///other.json", "file:///config.json"])
				),
				content: inner.draw(element(["{}", "openapi: 3.1.0", ""]))
			}),
			{ min: 1, max: 3 }
		)
	),
	renames: source.draw(
		array(
			(inner) => ({
				from: inner.draw(element(["list", "get"])),
				to: inner.draw(element(["list-2", "get-2"]))
			}),
			{ min: 0, max: 2 }
		)
	),
	version: source.draw(element(["0.1.0", "1.0.0-rc.1"]))
})

export type RunFeature =
	| "a refusal"
	| "a notice"
	| "refusals and notices interleaved"
	| "two inputs"
	| "a rename"
	| "no server"

export const runFeatures = (run: RunSketch): ReadonlyArray<RunFeature> => {
	const when = (holds: boolean, feature: RunFeature): ReadonlyArray<RunFeature> =>
		holds ? [feature] : []
	const severities = Arr.map(run.diagnostics, (sketch) => sketch.severity)
	return [
		...when(Arr.contains(severities, "refusal"), "a refusal"),
		...when(Arr.contains(severities, "notice"), "a notice"),
		...when(
			Arr.some(
				severities,
				(severity, index) =>
					severity === "notice" && Arr.contains(Arr.drop(severities, index + 1), "refusal")
			),
			"refusals and notices interleaved"
		),
		...when(run.inputs.length > 1, "two inputs"),
		...when(Arr.isReadonlyArrayNonEmpty(run.renames), "a rename"),
		...when(Arr.isReadonlyArrayEmpty(run.servers), "no server")
	]
}

/** What a run tells the report, its diagnostics and digests made as the generator makes them. */
export const inputOf = (
	run: RunSketch
): Effect.Effect<
	Readonly<{ input: GenerationReportInput; diagnostics: ReadonlyArray<Diagnostic> }>,
	never,
	Digest.Digest
> =>
	Effect.gen(function* () {
		const diagnostics = yield* Effect.forEach(run.diagnostics, diagnosticOf)
		const inputs = yield* Effect.forEach(run.inputs, ({ document, content }) =>
			Effect.map(sha256Hex(content), (sha256) => ({ document: fixedDocumentUri(document), sha256 }))
		)
		return {
			diagnostics,
			input: {
				acceptedServers: run.servers,
				commandNames: [],
				diagnostics,
				inputs,
				nonStandard: [],
				renames: Arr.map(run.renames, ({ from, to }) => ({
					from,
					pointer: formatPointer(["paths", "/x", from]),
					to
				})),
				schemes: [],
				skipped: [],
				version: run.version
			}
		}
	})

/** The entry document the report names every document against (report/index.ts printGenerationReport). */
export const reportEntry = fixedDocumentUri("file:///spec.json")

/**
 * A document's name in the printed report: every document a run draws sits beside the entry, in the root folder, so
 * its label is its file name alone, with no scheme and no host path.
 */
const labelOf = (document: string): string => Str.replace("file:///", "")(document)

/**
 * Design 8.1's report of a run as its text prints it: its servers, inputs in the order given, version and renames as
 * given, its refusals and its notices each in the order given, every document named by its label (labelOf), each
 * diagnostic its members alone since it states no hint or related origin, its scope by its name, an operation's and a
 * field's with the sketch's operation and a field's with its wire name, and no command,
 * non-standard element, skipped operation or added scheme, which the run has none of.
 */
export const expectedReport = (
	input: GenerationReportInput,
	diagnostics: ReadonlyArray<Diagnostic>
) => {
	const labelled = (diagnostic: Diagnostic) => ({
		code: diagnostic.code,
		document: labelOf(diagnostic.document),
		element: diagnostic.element,
		message: diagnostic.message,
		openapi: diagnostic.openapi,
		pointer: diagnostic.pointer,
		row: diagnostic.row,
		...scopeMembers(diagnostic.scope),
		severity: diagnostic.severity,
		specSection: diagnostic.specSection
	})
	return {
		acceptedServers: input.acceptedServers,
		commandNames: [],
		generator: { version: input.version },
		inputs: Arr.map(input.inputs, (entry) => ({ ...entry, document: labelOf(entry.document) })),
		nonStandard: [],
		notices: Arr.map(
			Arr.filter(diagnostics, (diagnostic) => diagnostic.severity === "notice"),
			labelled
		),
		refusals: Arr.map(
			Arr.filter(diagnostics, (diagnostic) => diagnostic.severity === "refusal"),
			labelled
		),
		renames: input.renames,
		skipped: []
	}
}

/** The keys of the printed report's top-level object, in the order its text lists them: each line indented once. */
export const topLevelKeys = (text: string): ReadonlyArray<string> =>
	Arr.flatMap(Str.split("\n")(text), (line) =>
		Str.startsWith('  "')(line) ? Option.toArray(Arr.get(Str.split('"')(line), 1)) : []
	)
