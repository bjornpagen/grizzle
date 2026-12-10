/**
 * What the property of members.test.ts reads: an entry whose one component schema references a schema in one other
 * document of the set, that member's `openapi` as drawn, and what the front end makes of the pair.
 */

import { jsonText } from "@bjornpagen/grizzle-text/utf8"
import type { Json } from "@bjornpagen/grizzle-text/utf8"
import { element, type FiniteSpace, finite } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect } from "effect"
import { frontEnd } from "#generate.ts"
import type { DocumentSet } from "#load/document-set.ts"
import { fixedDocumentUri } from "#model/brands.ts"
import { scopeName } from "#model/diagnostic.ts"
import { sha256Hex } from "#model/digest.ts"

/**
 * The member's `openapi`: none (a fragment), a version of a supported line, a version no supported line names, or a
 * supported version over a document its line refuses (no `info`).
 */
export type MemberCase =
	| Readonly<{ kind: "fragment" }>
	| Readonly<{ kind: "supported"; openapi: "3.0.3" | "3.1.1" | "3.2.0" }>
	| Readonly<{ kind: "unsupported"; openapi: "2.0" | "3.3.0" | "4.0.0" }>
	| Readonly<{ kind: "invalid"; openapi: "3.1.1" }>

/** Every member case once. */
export const memberCases: FiniteSpace<MemberCase> = finite((s) =>
	s.draw(
		element<MemberCase>([
			{ kind: "fragment" },
			{ kind: "supported", openapi: "3.0.3" },
			{ kind: "supported", openapi: "3.1.1" },
			{ kind: "supported", openapi: "3.2.0" },
			{ kind: "unsupported", openapi: "2.0" },
			{ kind: "unsupported", openapi: "3.3.0" },
			{ kind: "unsupported", openapi: "4.0.0" },
			{ kind: "invalid", openapi: "3.1.1" }
		])
	)
)

const entryUri = fixedDocumentUri("https://example.com/openapi.json")

const memberUri = fixedDocumentUri("https://example.com/member.json")

const schemas: Json = { schemas: { B: { type: "string" } } }

/** The member's value: its components, with `openapi`, `info` and `paths` as the case gives them. */
const memberValue = (c: MemberCase): Json => {
	switch (c.kind) {
		case "fragment":
			return { components: schemas }
		case "supported":
		case "unsupported":
			return {
				components: schemas,
				info: { title: "m", version: "1" },
				openapi: c.openapi,
				paths: {}
			}
		case "invalid":
			return { components: schemas, openapi: c.openapi, paths: {} }
	}
}

const entryText = jsonText({
	components: { schemas: { A: { $ref: `${memberUri}#/components/schemas/B` } } },
	info: { title: "t", version: "1" },
	openapi: "3.1.1",
	paths: {}
})

/** What the front end gives: resolved, or refused with each document refusal's code and document. */
type Outcome =
	| Readonly<{ kind: "resolved" }>
	| Readonly<{
			kind: "refused"
			refusals: ReadonlyArray<Readonly<{ code: string; document: string }>>
	  }>

/**
 * The outcome design 3.3 gives: a fragment and an OpenAPI member of a supported line resolve; a member whose `openapi`
 * names no supported line is refused `DOC-02/unsupported-version` at its own document, never read under the entry's
 * line; a member its own line's schema refuses is refused at its document (the code is the validator's).
 */
export const expectedOf = (c: MemberCase): Outcome => {
	switch (c.kind) {
		case "fragment":
		case "supported":
			return { kind: "resolved" }
		case "unsupported":
			return {
				kind: "refused",
				refusals: [{ code: "DOC-02/unsupported-version", document: memberUri }]
			}
		case "invalid":
			return { kind: "refused", refusals: [{ code: "a validation refusal", document: memberUri }] }
	}
}

/** The front end over the entry and the case's member, its refusals read as the expectation states them. */
export const actualOf = (c: MemberCase) =>
	Effect.gen(function* () {
		const value = memberValue(c)
		const text = jsonText(value)
		const documents: DocumentSet = {
			documents: new Map([
				[
					memberUri,
					{
						document: memberUri,
						format: "json",
						path: "/member.json",
						sha256: yield* sha256Hex(new TextEncoder().encode(text)),
						value
					}
				]
			])
		}
		const front = yield* frontEnd(entryUri, new TextEncoder().encode(entryText), documents, [])
		const outcome: Outcome =
			front.kind === "resolved"
				? { kind: "resolved" }
				: {
						kind: "refused",
						refusals: Arr.flatMap(front.diagnostics, (diagnostic) =>
							diagnostic.severity === "refusal" && scopeName(diagnostic.scope) === "document"
								? [
										{
											code:
												c.kind === "invalid" && diagnostic.code !== "DOC-02/unsupported-version"
													? "a validation refusal"
													: diagnostic.code,
											document: String(diagnostic.document)
										}
									]
								: []
						)
					}
		return outcome
	})
