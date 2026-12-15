/**
 * The schema description's wire form and the TypeScript API's boundary (packages/schema/src/desc.ts).
 *
 * - Round trip: the compile input of the fixture schema modules (an example schema, update program,
 *   principal, policies, MCP endpoint and den flow) reads back as itself, byte for byte, and is the same text and digest
 *   whatever order the modules list their exports in.
 * - Spans: a value's span is the file and line of the call that built it; a malformed value (a key or a binding naming
 *   no attribute) is refused there with its code.
 * - Refusals: every text that is no canonical compile input (whitespace, members or sets out of order, a duplicate, an
 *   unknown kind, a member missing or extra, a string not NFC, a fraction, another version, a span past the last
 *   node) is refused with its code.
 *
 * Oracle: the specification, desc.ts's wire rules, for the canonical text; the fixtures' own source lines for spans.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import {
	malformedTextsAreRefused,
	moduleSets,
	type Mutation,
	mutations,
	type RoundTripSituation,
	roundTrips,
	type SpanCase,
	spanCases,
	spansAreTheCallsLines
} from "#test/unit/schema/desc.fixtures.ts"

/** A compile input reads back as itself, and the order of a module's exports is no part of it. */
export const aCompileInputReadsBackAsItselfAndTheOrderOfAModulesExportsIsNoPartOfIt =
	property.exhaust(finite(moduleSets), {
		needs: {},
		situations: [
			"the exports listed in reverse",
			"a den flow",
			"a layer over two bases"
		] satisfies ReadonlyArray<Reached<RoundTripSituation>>,
		check: (_, c) => (m) => roundTrips(m, c),
		oracle: {
			kind: "specification",
			name: "desc.ts wire rules: one canonical text, read back byte for byte"
		},
		box: "the fixture modules (qti, qti with its flow, a layer over two bases), in declared and reversed order",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/wire.ts",
				original: "const sorted = written.texts.toSorted(compareCodePoints)",
				replacement: "const sorted = written.texts",
				why: "A set written in the order it was built: the reversed listing writes another text."
			}
		]
	})

/** A value's span is the line of the call that built it, and a malformed value is refused there. */
export const aValuesSpanIsTheLineOfTheCallThatBuiltItAndAMalformedValueIsRefusedThere =
	property.exhaust(finite(spanCases), {
		needs: {},
		situations: [
			"a relation",
			"a query's atom",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			"a key naming no field",
			"a binding naming no field",
			"a call missing an argument",
			"a constraint exported in an array",
			"a relation exported only in an array",
			"a relation exported in an array and by name"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			"a key naming another relation's field",
			"a binding naming no attribute",
			"a call missing an argument",
			"a constraint its layer lists",
			"a relation no layer lists",
			"a relation two layers list"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		] satisfies ReadonlyArray<Reached<SpanCase>>,
		check: (_, c) => (kind) => spansAreTheCallsLines(kind, c),
		oracle: { kind: "specification", name: "the fixture's own source lines, read from the file" },
		box: "every span case",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/span.ts",
				original: '!file.startsWith("node:") && !pathOf(file).startsWith(ownDir)',
				replacement: '!file.startsWith("node:")',
				why: "A span taken at the package's own frame names packages/schema/src, not the author's line."
			}
		]
	})

/** Every text that is no canonical compile input is refused, with its code. */
export const everyTextThatIsNoCanonicalCompileInputIsRefusedWithItsCode = property.exhaust(
	finite(mutations),
	{
		needs: {},
		situations: [
			"whitespace",
			"members out of order",
			"a set out of order",
			"a duplicate set element",
			"an unknown kind",
			"a missing member",
			"an extra member",
			"a string not NFC",
			"a fraction",
			"another version",
			"a span past the last node"
		] satisfies ReadonlyArray<Reached<Mutation>>,
		check: (_, c) => (m) => malformedTextsAreRefused(m, c),
		oracle: { kind: "specification", name: "desc.ts, Reading" },
		box: "every mutation",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/wire.ts",
				original: '\tif (v.normalize("NFC") !== v) {',
				replacement: "\tif (false) {",
				why: "A reader that skips the NFC check accepts a decomposed string."
			}
		]
	}
)
