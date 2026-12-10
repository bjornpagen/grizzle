import { jsonText } from "@bjornpagen/grizzle-text/utf8"
import { Array as Arr, Effect, Option, String as Str } from "effect"
import type { DocumentUri } from "#model/brands.ts"
import { documentScope, elementScope, makeDiagnostic, plainAdvice } from "#model/diagnostic.ts"
import type { Diagnostic } from "#model/diagnostic.ts"
import { specSectionUrl } from "#model/spec-section.ts"
import type { SpecLine } from "#model/spec-section.ts"
import type { ErrorGroup, ErrorUnit } from "#validate/locations.ts"

/**
 * One place where an official schema rejects what the text allows (design 10.4 D-OC1), as a
 * notice cites it. Keyed by inventory row and diagnostic code; `research` names the provenance
 * ids, which are not keys.
 */
interface DisagreementText {
	readonly anchor: string
	readonly code: string
	readonly element: string
	readonly research: readonly string[]
	readonly row: string
	readonly text: string
}

/**
 * A disagreement the validator's errors show: the lines it holds on, and the instance and schema
 * keyword at which the schema rejects it.
 */
export interface Disagreement extends DisagreementText {
	readonly lines: readonly SpecLine[]
	readonly match: {
		readonly instance: (tokens: readonly string[]) => boolean
		readonly keywordLocationSuffix: string
	}
}

/**
 * The disagreement the 3.1 dialect id rewrite stands for (SCH-01): the rewrite removes the schema
 * error before validation, so no error shows it and it has no match.
 */
export const dialectRewrite: DisagreementText = {
	anchor: "json-schema-keywords",
	code: "SCH-01/dialect-base-id",
	element: "$schema",
	research: ["3443e76d D2", "a02cf45b D-1"],
	row: "SCH-01",
	text: "the OAS dialect id is https://spec.openapis.org/oas/3.1/dialect/base"
}

const tail = (tokens: readonly string[], offset: number): string | undefined =>
	tokens[tokens.length - offset]

/**
 * The known-disagreement table the validator's errors are matched against. `VAL-01` is the
 * umbrella row and has no entry of its own; SCH-01 is `dialectRewrite`, and `DOC-05` and `VAL-03`
 * meet D2 only through its rewrite, so they have none either.
 */
const knownDisagreements: readonly Disagreement[] = [
	{
		anchor: "oas-version",
		code: "DOC-02/patch-digits",
		element: "openapi",
		lines: ["3.0"],
		match: {
			instance: (tokens) => tokens.length === 1 && tokens[0] === "openapi",
			keywordLocationSuffix: "#/properties/openapi/pattern"
		},
		research: ["3443e76d D5"],
		row: "DOC-02",
		text: "any 3.0.x patch version is allowed"
	},
	{
		anchor: "oas-self",
		code: "DOC-03/self-fragment",
		element: "$self",
		lines: ["3.2"],
		match: {
			instance: (tokens) => tokens.length === 1 && tokens[0] === "$self",
			keywordLocationSuffix: "#/properties/$self/pattern"
		},
		research: ["3443e76d D7"],
		row: "DOC-03",
		text: "$self is a URI reference and does not forbid a fragment"
	},
	{
		anchor: "link-parameters",
		code: "LNK-04/non-string-parameter",
		element: "Link parameters",
		lines: ["3.1", "3.2"],
		match: {
			instance: (tokens) => tail(tokens, 2) === "parameters" && tail(tokens, 4) === "links",
			keywordLocationSuffix: "#/$defs/map-of-strings/additionalProperties/type"
		},
		research: ["a02cf45b D-2"],
		row: "LNK-04",
		text: "a Link parameter value may be any constant or runtime expression"
	},
	{
		anchor: "parameter-allow-reserved",
		code: "PRM-35/allow-reserved-outside-query",
		element: "allowReserved",
		lines: ["3.1"],
		match: {
			instance: (tokens) => tail(tokens, 1) === "allowReserved",
			keywordLocationSuffix: "#/$defs/parameter/unevaluatedProperties"
		},
		research: ["3443e76d D14"],
		row: "PRM-35",
		text: "allowReserved only applies to query parameters and is not forbidden elsewhere"
	}
]

/**
 * Finds the entry that explains every deepest error of a group, or none.
 */
export const matchDisagreement = (line: SpecLine, group: ErrorGroup): Option.Option<Disagreement> =>
	Arr.findFirst(
		knownDisagreements,
		({ lines, match }) =>
			Arr.contains(lines, line) &&
			match.instance(group.tokens) &&
			Arr.every(group.deepest, (unit) =>
				Str.endsWith(match.keywordLocationSuffix)(unit.absoluteKeywordLocation)
			)
	)

/**
 * The document a validation diagnostic is about: its URI, the line it is validated on, and the
 * `openapi` value it declares.
 */
export interface Where {
	readonly document: DocumentUri
	readonly line: SpecLine
	readonly openapi: string
}

/**
 * A notice citing both sides: the text, and the schema keyword location that rejected it.
 */
export const noticeFor = (
	entry: DisagreementText,
	where: Where,
	pointer: string,
	schemaSide: string
): Effect.Effect<Diagnostic> =>
	makeDiagnostic({
		advice: plainAdvice,
		code: entry.code,
		document: where.document,
		element: entry.element,
		message: `The text says ${jsonText(entry.text)}; ${schemaSide} (${Arr.join(entry.research, ", ")}). Accepted per the text.`,
		openapi: where.openapi,
		pointer,
		related: [],
		scope: elementScope,
		severity: "notice",
		specSection: specSectionUrl(where.line, entry.anchor)
	})

/**
 * A document refusal: a schema error no table entry explains.
 */
export interface Refusal {
	readonly context: readonly ErrorUnit[]
	readonly diagnostic: Diagnostic
	readonly keywordLocation: string
}

const refusalRows: Readonly<Record<SpecLine, { readonly anchor: string; readonly row: string }>> = {
	"3.0": { anchor: "schema-0", row: "VAL-02" },
	"3.1": { anchor: "schema-0", row: "VAL-03" },
	"3.2": { anchor: "objects-and-fields", row: "VAL-04" }
}

/**
 * The document refusal for a schema error group no table entry explains.
 */
export const refusalFor = (where: Where, group: ErrorGroup): Effect.Effect<Refusal> => {
	const { anchor, row } = refusalRows[where.line]
	const locations = Arr.map(group.deepest, (unit) => unit.absoluteKeywordLocation)

	return makeDiagnostic({
		advice: plainAdvice,
		code: `${row}/schema-invalid`,
		document: where.document,
		element: "OpenAPI document",
		message: `The official schema rejects the value at this pointer: ${jsonText(locations)}.`,
		openapi: where.openapi,
		pointer: group.pointer,
		related: [],
		scope: documentScope,
		severity: "refusal",
		specSection: specSectionUrl(where.line, anchor)
	}).pipe(
		Effect.map((diagnostic) => ({
			context: group.context,
			diagnostic,
			keywordLocation: Arr.headNonEmpty(locations)
		}))
	)
}
