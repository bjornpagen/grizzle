/**
 * URI reference resolution (packages/text/src/uri.ts resolveReference), RFC 3986 §5.2: the target of a reference read
 * against a base.
 *
 * - Property: over drawn bases (a scheme, an authority or none, a path of drawn segments, a query or none, the RFC's
 *   own example base among them) and drawn references (each of the five components stated or not, a path of `.`,
 *   `..`, empty and named segments, absolute or relative), resolveReference gives the oracle's target. Oracle: a second
 *   implementation, the RFC's text read by other means: Appendix B's own regular expression splits each reference into
 *   its components, §5.2.4's rules A to E rewrite the path by their own patterns over its input buffer, and §5.2.2 and
 *   §5.3 transform and recompose the components.
 *
 * - Property: over the same drawn bases and references, percent-encoded dots among their segments (`%2E`, which is no
 *   dot segment), resolveWithin answers Within exactly when no `..` of the path the resolution walks climbs past its
 *   root, its target then resolveReference's and the oracle's, and AboveBase otherwise, by the count of such climbs.
 *   Oracle: a depth over the walked path's segments, read apart from §5.2.4's rules (oracle/evaluate/uri.ts climbsOf).
 *
 * - Property: over drawn percent-encoded paths (literals, escapes of one- to four-octet UTF-8 in either case, and, half
 *   the time, one refused token: ill-formed octets, an escape run broken by a literal, an escaped `/` or U+0000, a
 *   segment of dots written `%2E`, a stray `%`), decodedPath gives the oracle's decoded path, undefined where it gives
 *   none. Oracle: a second implementation, patterns over the whole text for the refusals and the strict UTF-8 reader
 *   over every octet the text writes (oracle/evaluate/uri.ts decodedPathOf).
 *
 * Features: a reference with a scheme, with an authority, with an empty path, with an absolute path, a relative path,
 * a dot segment, a `..` past the root, an undefined query against a base's, the RFC's example base, a percent-encoded
 * dot, a `..` after an empty segment a walked relative path's leading dot segments stand before (`g:.//..`).
 */

import { decodedPath, resolveReference, resolveWithin } from "@bjornpagen/grizzle-text/uri"
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, Option } from "effect"
import { climbsOf, decodedPathOf, resolvedReference } from "#test/support/oracle/evaluate/uri.ts"
import {
	drawnPathFeatures,
	type PathFeature,
	encodedPathGen,
	pathTextOf,
	referenceCaseGen,
	type UriFeature
} from "#test/support/unit/text/uri.fixtures.ts"

/** resolveReference gives every drawn reference's target against every drawn base as RFC 3986 §5.2 defines it. */
export const resolveReferenceGivesEveryDrawnReferencesTargetAsRFC3986Defines = property.explore(
	referenceCaseGen,
	{
		needs: {},
		situations: [
			"a reference with a scheme",
			"a reference with an authority",
			"a reference with an empty path",
			"a reference with an absolute path",
			"a reference with a relative path",
			"a dot segment",
			"a .. past the root",
			"an undefined query against a base's",
			"the RFC's example base",
			"a percent-encoded dot"
		] satisfies ReadonlyArray<Reached<UriFeature>>,
		check:
			(_, c: Case<UriFeature>) =>
			({ base, reference, features }) =>
				Effect.sync(() => {
					for (const feature of features) {
						c.note(feature)
					}
					assert.equal(
						resolveReference(base, reference),
						resolvedReference(base, reference),
						`${reference} against ${base}`
					)
				}),
		oracle: {
			kind: "second-implementation",
			name: "RFC 3986 read by other means: Appendix B's expression, §5.2.4's rules as patterns, §5.2.2 and §5.3"
		},
		kept: [],
		kills: [
			{
				file: "packages/text/src/uri.ts",
				original: '\tconst path = walked(r.path.startsWith("/") ? r.path : merge(b, r.path))',
				replacement:
					'\tconst path = { path: r.path.startsWith("/") ? r.path : merge(b, r.path), climbed: 0 }',
				why: "A relative reference's dot segments are left in its target's path; a reference of `.` or `..` resolves to a path that still holds them."
			}
		]
	}
)

/** resolveWithin is Within exactly when no `..` of the walked path climbs past its root, AboveBase by how many do. */
export const resolveWithinIsWithinExactlyWhenNoDotDotOfTheWalkClimbsPastTheBaseAndAboveBaseByHowManyDo =
	property.explore(referenceCaseGen, {
		needs: {},
		situations: [
			"a reference with a relative path",
			"a dot segment",
			"a .. past the root",
			"a percent-encoded dot",
			"a .. after a dot-led empty segment"
		] satisfies ReadonlyArray<Reached<UriFeature>>,
		check:
			(_, c: Case<UriFeature>) =>
			({ base, reference, features }) =>
				Effect.sync(() => {
					for (const feature of features) {
						c.note(feature)
					}
					const climbs = climbsOf(base, reference)
					assert.deepEqual(
						resolveWithin(base, reference),
						climbs === 0
							? { _tag: "Within", target: resolvedReference(base, reference) }
							: { _tag: "AboveBase", climbed: climbs },
						`${reference} within ${base}`
					)
				}),
		oracle: {
			kind: "second-implementation",
			name: "a depth over the walked path's segments, read apart from §5.2.4's rules, and RFC 3986 read by other means"
		},
		kept: [],
		kills: [
			{
				file: "packages/text/src/uri.ts",
				original:
					"\t\tif (depth === 0) {\n\t\t\tclimbed += 1\n\t\t} else {\n\t\t\tdepth -= 1\n\t\t}\n",
				replacement: "\t\tdepth = Math.max(0, depth - 1)\n",
				why: "A `..` past the root is clamped, as the RFC clamps it, and not counted: a reference that climbs above its base resolves Within."
			},
			{
				file: "packages/text/src/uri.ts",
				original: '\t\tif (input.startsWith("/")) {\n\t\t\tdepth += 1\n\t\t}\n',
				replacement: "",
				why: "The empty segment a leading `./` or `../` leaves before a `/` is not passed, so the `..` that steps back up from it, as `.//..` does, is counted a climb past the root and the reference resolves AboveBase."
			}
		]
	})

/** decodedPath gives every drawn path's decoded path, undefined where RFC 3986 gives it none, as the oracle reads it. */
export const decodedPathGivesEveryDrawnPathsDecodedPathAsTheOracleReadsIt = property.explore(
	encodedPathGen,
	{
		needs: {},
		situations: [
			"the empty path",
			"a path decoded",
			"an escape beyond the BMP decoded",
			"an escape run broken by a literal",
			"ill-formed UTF-8 refused",
			"an escaped slash refused",
			"an escaped NUL refused",
			"a written dot segment refused",
			"a stray percent refused"
		] satisfies ReadonlyArray<Reached<PathFeature>>,
		check: (_, c: Case<PathFeature>) => (path) =>
			Effect.sync(() => {
				for (const feature of drawnPathFeatures(path)) {
					c.note(feature)
				}
				const text = pathTextOf(path)
				assert.equal(decodedPath(text), Option.getOrUndefined(decodedPathOf(text)), text)
			}),
		oracle: {
			kind: "second-implementation",
			name: "patterns over the whole text for a stray %, an escaped / and a written dot segment, and the strict UTF-8 reader over every octet the text writes, none where it holds U+0000 (RFC 3986 §2.1, §2.2, §2.5)"
		},
		kept: [],
		kills: [
			{
				file: "packages/text/src/uri.ts",
				original: "\t\tif (octet === 0x00 || octet === 0x2f) {",
				replacement: "\t\tif (octet === 0x00) {",
				why: "An escaped slash stands, so `a%2Fb` decodes to `a/b`, two segments, where the oracle refuses it."
			},
			{
				file: "packages/text/src/uri.ts",
				original: '\treturn literal.length < segment.length && literal.replaceAll(".", "") === ""',
				replacement: '\treturn literal.length < segment.length && literal === ""',
				why: "A segment of a literal dot and a `%2E`, `.%2E`, decodes to the dot segment `..`, where the oracle refuses it."
			},
			{
				file: "packages/text/src/uri.ts",
				original: "\tdigits.length === 2 &&\n\thexDigits.includes(digits.charAt(0)) &&",
				replacement: "\thexDigits.includes(digits.charAt(0)) &&",
				why: "A `%` before one hex digit at the text's end, `%4`, decodes to its octet, where §2.1 gives it none."
			},
			{
				file: "packages/text/src/uri.ts",
				original: "\t\t\tpath += decoded + piece.slice(2)\n\t\t\trun = []\n",
				replacement: "\t\t\tpath += decoded + piece.slice(2)\n",
				why: "A run is not ended by the literal after it, so its escapes are written again with the next run's, the decoded path doubling them."
			}
		]
	}
)
