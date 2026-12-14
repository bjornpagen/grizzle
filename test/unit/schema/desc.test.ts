/**
 * The schema description's wire form and the TypeScript API's boundary (packages/schema/src/desc.ts).
 *
 * - Round trip: the compile input of the fixture schema modules (an example schema, update program,
 *   principal, policies, MCP endpoint and den flow) reads back as itself, byte for byte, and is the same text and digest
 *   whatever order the modules list their exports in.
 * - Spans: a value's span is the file and line of the call that built it; a malformed value (a key or a binding naming
 *   no attribute, a union whose arms project other attributes or state one parameter with two types) is refused there
 *   with its code, as is a query read binding a parameter the query lacks. A union of QTI's is one rules node of one
 *   rule per arm, a parameter both arms state one parameter; a query read by an atom is a query source binding each
 *   parameter the query takes.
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
		situations: ["the exports listed in reverse", "a den flow"] satisfies ReadonlyArray<
			Reached<RoundTripSituation>
		>,
		check: (_, c) => (m) => roundTrips(m, c),
		oracle: {
			kind: "specification",
			name: "desc.ts wire rules: one canonical text, read back byte for byte"
		},
		box: "the fixture modules, with and without the flow module, in declared and reversed order",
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
			"a key naming no field",
			"a binding naming no field",
			"a call missing an argument",
			"a union of rules",
			"a union's arms projecting other attributes",
			"a union's parameter stated with other types",
			"a query read by an atom",
			"a query read binding a parameter it lacks"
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
			},
			{
				file: "packages/schema/src/query.ts",
				original: "before !== undefined && !same(before, p),",
				replacement: "before !== undefined,",
				why: "A parameter each arm of a union states is refused as declared twice."
			},
			{
				file: "packages/schema/src/query.ts",
				original: "!sameAttributes(head.attributes, r.attributes)",
				replacement: "false",
				why: "A union whose arms project other attributes is described, not refused."
			},
			{
				file: "packages/schema/src/query.ts",
				original: "if (isBoundQuery(r)) {",
				replacement: "if (false) {",
				why: "An atom over a bound query reads it as a relation of no heading."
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
