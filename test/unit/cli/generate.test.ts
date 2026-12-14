/**
 * `grizzle generate` and `grizzle check` against a stand-in engine that keeps the exchange packages/engine/src/protocol.ts states.
 *
 * - generate writes the engine's answer and check then reports nothing; every way a generated file goes stale (deleted,
 *   edited, a stray one) is refused by check, naming the file; generate puts the files back.
 * - A refusal at a node of the desc is reported at the line of the TypeScript call that built it, and nothing is
 *   written.
 * - Every answer line that breaks the protocol is refused.
 *
 * Oracle: the specification, packages/engine/src/protocol.ts; the fixture module's own source lines for spans.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import {
	generateThenCheck,
	type Malformed,
	malformations,
	malformedAnswersAreRefused,
	refusalAtItsLine,
	refusedAts,
	type TamperSituation,
	tampers
} from "#test/unit/cli/generate.fixtures.ts"

/** generate writes what check accepts, and check refuses every stale generated file until generate runs again. */
export const generateWritesWhatCheckAcceptsAndCheckRefusesEveryStaleFile = property.exhaust(
	finite(tampers),
	{
		needs: {},
		situations: [
			"a deleted output",
			"an edited output",
			"a stray generated file"
		] satisfies ReadonlyArray<Reached<TamperSituation>>,
		check: (_, c) => (t) => generateThenCheck(t, c),
		oracle: {
			kind: "specification",
			name: "packages/engine/src/protocol.ts and packages/cli/src/generate.ts: the answer's files, and what the command line owns"
		},
		box: "every way a generated file differs from the answer, and none",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/generate.ts",
				original: "\t\t\tif (onDisk !== f.text) {",
				replacement: "\t\t\tif (false) {",
				why: "A check that never compares texts passes an edited output."
			}
		]
	}
)

/** An engine refusal is reported at the line of the call that built its node, and nothing is written. */
export const anEngineRefusalIsReportedAtTheLineOfTheCallThatBuiltItsNode = property.exhaust(
	finite(refusedAts),
	{
		needs: {},
		situations: ["Item", "Tag"] satisfies ReadonlyArray<Reached<"Item" | "Tag">>,
		check: (_, c) => (name) => {
			c.note(name)
			return refusalAtItsLine(name)
		},
		oracle: {
			kind: "specification",
			name: "the fixture module's own source lines, read from the file"
		},
		box: "each relation of the fixture module",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/locate.ts",
				original: "\t\t\tif (span !== undefined) {",
				replacement: "\t\t\tif (span !== undefined && at === -2) {",
				why: "A locator that never stops at a spanned node reports every refusal at the configuration."
			}
		]
	}
)

/** Every answer line that breaks the protocol is refused. */
export const everyAnswerLineThatBreaksTheProtocolIsRefused = property.exhaust(
	finite(malformations),
	{
		needs: {},
		situations: [
			"whitespace",
			"members out of order",
			"modules out of order",
			"an extra member",
			"an unknown kind",
			"another format",
			"no refusal",
			"a malformed code"
		] satisfies ReadonlyArray<Reached<Malformed>>,
		check: (_, c) => (m) => malformedAnswersAreRefused(m, c),
		oracle: { kind: "specification", name: "packages/engine/src/protocol.ts, The answer" },
		box: "every malformation",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/protocol.ts",
				original: "\treturn canonicalJson(parsed.value) === text\n",
				replacement: "\treturn true\n",
				why: "A reader that skips the canonical check reads whitespace and unsorted members."
			}
		]
	}
)
