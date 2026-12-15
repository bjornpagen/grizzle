/**
 * `grizzle generate` and `grizzle check` against a stand-in engine that keeps the exchange packages/engine/src/protocol.ts states.
 *
 * - generate writes the engine's answer and check then reports nothing; every way a generated file goes stale (deleted,
 *   edited, a stray one, a recorded one already gone) is refused by check, naming the file; generate puts the files
 *   back. A file generate does not own at an answered path, and a path through a symbolic link, are refused by both
 *   before any file is touched.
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
			"a recorded file no longer answered",
			"a vendored copy generate never wrote",
			"a recorded file already gone",
			"an answered file generate does not own",
			"an answered file behind a symbolic link"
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
			},
			{
				file: "packages/cli/src/generate.ts",
				original: "\t\t\tif (f.path !== manifestFile && !recorded.has(f.path)) {",
				replacement: "\t\t\tif (false) {",
				why: "A generate that takes over any answered file overwrites one it never wrote."
			},
			{
				file: "packages/cli/src/generate.ts",
				original: "\t\tif (real !== path.join(root, prefix)) {",
				replacement: "\t\tif (false) {",
				why: "A generate that follows a symbolic link writes outside the project."
			},
			{
				file: "packages/cli/src/generate.ts",
				original: '\t\t\tif (present) {\n\t\t\t\tfound.push({ kind: "delete", path: p })',
				replacement: '\t\t\tif (true) {\n\t\t\t\tfound.push({ kind: "delete", path: p })',
				why: "A check that reports a recorded file already gone names a file no one can delete."
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			},
			{
				file: "packages/cli/src/generate.ts",
				original: "\t\t\tfiles.push({ path: `publications/",
				replacement: "\t\t\tvoid ({ path: `publications/",
				why: "A generate that drops the publications leaves an importer nothing to pin (GAP-PUBPIN)."
			},
			{
				file: "packages/cli/src/generate.ts",
				original: "\t\t\tif (!inputs.has(p.root)) {",
				replacement: "\t\t\tif (false) {",
				why: "Publications of a root no installation holds are written as if the project published them."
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
