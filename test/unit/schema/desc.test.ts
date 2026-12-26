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
 * - Absent elements: a description holding undefined where an element of a sequence or of a set goes is refused at that
 *   element, not written without it.
 *
 * Oracle: the specification, desc.ts's wire rules, for the canonical text; the fixtures' own source lines for spans.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import {
	type Absence,
	absences,
	absentElementsAreRefused,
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
			"a key naming another relation's field",
			"a binding naming no attribute",
			"a call missing an argument",
			"a constraint its layer lists",
			"a relation no layer lists",
			"a relation two layers list"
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

/** A description holding nothing where an array's element goes is refused, at that element. */
export const aDescriptionHoldingNothingWhereAnElementGoesIsRefusedAtThatElement = property.exhaust(
	finite(absences),
	{
		needs: {},
		situations: [
			"an absent element of a sequence",
			"an absent element of a set"
		] satisfies ReadonlyArray<Reached<Absence>>,
		check: (_, c) => (a) => absentElementsAreRefused(a, c),
		oracle: {
			kind: "specification",
			name: "desc.ts wire rules: every element is a value of its shape"
		},
		box: "undefined after the last element of the schemas sequence and of a schema's bases set",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/wire.ts",
				original: "\t\tconst w = write(item, i)\n",
				replacement:
					"\t\tif (item === undefined) {\n\t\t\ti += 1\n\t\t\tcontinue\n\t\t}\n\t\tconst w = write(item, i)\n",
				why: "A writer that skips an absent element writes the array without it: the description encodes."
			}
		]
	}
)
