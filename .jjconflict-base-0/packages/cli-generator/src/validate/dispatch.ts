import { jsonText, type Json } from "@bjornpagen/grizzle-text/utf8"
import { regex } from "arkregex"
import { Data, Effect, Option } from "effect"
import type { DocumentUri } from "#model/brands.ts"
import { documentScope, makeDiagnostic, plainAdvice } from "#model/diagnostic.ts"
import type { Diagnostic } from "#model/diagnostic.ts"
import { declaredOpenapi, patchVersion, specSectionUrl } from "#model/spec-section.ts"
import type { SpecLine } from "#model/spec-section.ts"

/**
 * What a document declares of its version where it declares no supported one: no `openapi` string, or one naming a
 * line other than 3.0, 3.1 or 3.2.
 */
type Unsupported =
	| { readonly kind: "undeclared" }
	| { readonly kind: "unsupported"; readonly openapi: string }

/**
 * The document has no `openapi` string, or names a line other than 3.0, 3.1 or 3.2 (`declared`). A run reports it as
 * the `DOC-02` refusal `versionRefusal` builds.
 */
export class UnsupportedOpenApiVersion extends Data.TaggedError("UnsupportedOpenApiVersion")<{
	readonly declared: Unsupported
}> {}

/**
 * The dated official schema each line validates against (design 3.2): `schema-base` for 3.1 and
 * 3.2, because the plain schema validates no Schema Object.
 */
export const schemaUri: Readonly<Record<SpecLine, string>> = {
	"3.0": "https://spec.openapis.org/oas/3.0/schema/2024-10-18",
	"3.1": "https://spec.openapis.org/oas/3.1/schema-base/2026-08-03",
	"3.2": "https://spec.openapis.org/oas/3.2/schema-base/2026-08-30"
}

const linePattern = regex("^(?<line>3\\.[012])\\.[0-9]+$", "u")

const lineOfVersion = (openapi: string): Option.Option<SpecLine> =>
	Option.fromUndefinedOr(linePattern.exec(openapi)?.groups.line)

/**
 * The version a document declares, parsed once at the boundary: the line its `openapi` major.minor
 * selects, and the `openapi` string itself, which every diagnostic about the document cites.
 */
export interface DeclaredVersion {
	readonly line: SpecLine
	readonly openapi: string
}

/**
 * Parses the document's `openapi` member into its line and value, or refuses a document that
 * declares no supported line.
 */
export const versionOf = (
	document: Json
): Effect.Effect<DeclaredVersion, UnsupportedOpenApiVersion> =>
	Option.match(declaredOpenapi(document), {
		onNone: () => Effect.fail(new UnsupportedOpenApiVersion({ declared: { kind: "undeclared" } })),
		onSome: (openapi) =>
			Option.match(lineOfVersion(openapi), {
				onNone: () =>
					Effect.fail(
						new UnsupportedOpenApiVersion({ declared: { kind: "unsupported", openapi } })
					),
				onSome: (line) => Effect.succeed<DeclaredVersion>({ line, openapi })
			})
	})

const knownLine = regex("^(?<line>3\\.[012])(?![0-9])", "u")

const declare = "Declare a 3.0.x, 3.1.x or 3.2.x version."

/**
 * `DOC-02` (design 8.1): the document-scope refusal at `/openapi` for an `openapi` value that names
 * no supported line. The section is the value's own line when its major.minor is one (`3.1`), and
 * the 3.2.1 text otherwise.
 */
export const versionRefusal = (
	error: UnsupportedOpenApiVersion,
	document: DocumentUri
): Effect.Effect<Diagnostic> => {
	const { declared } = error
	const line: SpecLine =
		declared.kind === "unsupported"
			? (knownLine.exec(declared.openapi)?.groups.line ?? "3.2")
			: "3.2"

	return makeDiagnostic({
		advice: plainAdvice,
		code: declared.kind === "undeclared" ? "DOC-02/missing-version" : "DOC-02/unsupported-version",
		document,
		element: "openapi",
		message:
			declared.kind === "undeclared"
				? `The document declares no openapi version. ${declare}`
				: `The openapi version ${jsonText(declared.openapi)} is not supported. ${declare}`,
		openapi: declared.kind === "undeclared" ? patchVersion[line] : declared.openapi,
		pointer: "/openapi",
		related: [],
		scope: documentScope,
		severity: "refusal",
		specSection: specSectionUrl(line, "oas-version")
	})
}
