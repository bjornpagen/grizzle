/**
 * `grizzle migrate --ready line|file:<path>` (cli/args.ts readyOf): when the run goes once its offline work is done
 * (adapter/migrate/apply.ts Ready). A line without the flag goes at once, `immediate`, stated only at the parse; `line`
 * goes at a line on standard input; `file:<path>`, a path not empty, as given, at that file; any other value is refused
 * at the flag, before the configuration is read.
 *
 * Property, against the specification stated as a checker sharing no code with the parser.
 *
 * Space: lines without the flag, and values `line`, `file:` before a short path (empty included), and near misses.
 *
 * Features: immediate, line, file, refused.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { type ReadyFeature, readyLineCase, readyLineGen } from "#test/unit/cli/ready.fixtures.ts"

/** Migrate's ready flag goes at a line or a file it names, refuses any other value, and without it goes at once. */
export const migratesReadyFlagGoesAtALineOrAFileItNamesRefusesAnyOtherValueAndWithoutItGoesAtOnce =
	property.explore(readyLineGen, {
		needs: {},
		budget: { floor: 64, steered: 0 },
		situations: ["immediate", "line", "file", "refused"] satisfies ReadonlyArray<
			Reached<ReadyFeature>
		>,
		check: (_, c: Case<ReadyFeature>) => (line) => readyLineCase(line, c),
		oracle: { kind: "specification", name: "--ready's grammar, stated as a checker" },
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/cli/args.ts",
				original: '\t\tonNone: () => Result.succeed<Ready>({ kind: "immediate" }),',
				replacement: '\t\tonNone: () => Result.succeed<Ready>({ kind: "line" }),',
				why: "A run without the flag waits for a line no one writes: the absent flag states a default other than immediate."
			},
			{
				file: "packages/grizzle/src/cli/args.ts",
				original: "\t\t\treturn Str.isNonEmpty(path)",
				replacement: "\t\t\treturn Str.startsWith(readyFilePrefix)(value)",
				why: "`file:` with no path is read as a file of the empty path."
			}
		]
	})
