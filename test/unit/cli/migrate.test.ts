/**
 * `grizzle migrate new` and `grizzle plan` against a stand-in engine that keeps the protocol of
 * packages/engine/src/protocol.ts: a first draft writes its folder and snapshot, an unchanged schema drafts nothing and
 * keeps the folder byte for byte, a refused authorization entry prints at its argument, and a plan prints each
 * installation's verdict, refusing exactly as a draft does and when a generation retires.
 *
 * Oracle: the specification, packages/engine/src/protocol.ts and packages/cli/src/migrate.ts.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { boolean, element, finite, int } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import {
	composed,
	drafted,
	drafts,
	type Planned,
	planned,
	plans,
	refusedDraft,
	windowAdvised,
	type WindowAdvisorySituation
} from "#test/unit/cli/migrate.fixtures.ts"

/** Only a layer without its own migration history can become another root's base. */
export const aCommittedRootSurvivesComposition = property.exhaust(
	finite((s) => ({
		pinned: s.draw(boolean),
		shape: s.draw(element(["separate", "direct", "transitive"] as const))
	})),
	{
		needs: {},
		situations: [],
		check:
			() =>
			({ pinned, shape }) =>
				composed(pinned, shape),
		oracle: { kind: "specification", name: "packages/cli/src/installations.ts installationsOf" },
		box: "empty or committed history, then a separate schema, direct base or transitive base",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/installations.ts",
				original: "Arr.isReadonlyArrayNonEmpty(prior)",
				replacement: "false",
				why: "A new top would silently start a fresh history over a committed installation."
			}
		]
	}
)

/** A draft writes its folder whole once, never rewrites it, and a refused entry prints at its argument. */
export const aDraftWritesItsFolderOnceAndARefusedEntryPrintsAtItsArgument = property.exhaust(
	finite(drafts),
	{
		needs: {},
		situations: [
			"a first draft",
			"a misplaced snapshot",
			"a gap",
			"a restamp without SQL",
			"a draft with nothing changed",
			"a drop naming nothing",
			"a draft beside a misnamed folder",
			"a draft beside a repeated ordinal"
		] satisfies ReadonlyArray<
			Reached<
				| "a first draft"
				| "a misplaced snapshot"
				| "a gap"
				| "a restamp without SQL"
				| "a draft with nothing changed"
				| "a drop naming nothing"
				| "a draft beside a misnamed folder"
				| "a draft beside a repeated ordinal"
			>
		>,
		check: (_, c) => (d) => drafted(d, c),
		oracle: { kind: "specification", name: "packages/cli/src/migrate.ts migrateNew" },
		box: "a first draft, unchanged or restamped, intact, missing or misplaced snapshots, a refused authorization entry, and a draft beside a misnamed or repeated folder",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/installations.ts",
				original: "Arr.get(folders, folders.length - 2)",
				replacement: "Arr.get(folders, 0)",
				why: "An installation's first generation is no longer the previous one after its third folder."
			},
			{
				file: "packages/text/src/protocol.ts",
				original: '`{"kind":"following","previous":${h.previous},"snapshot":${h.snapshot}}`',
				replacement: '`{"kind":"following","previous":${h.snapshot},"snapshot":${h.snapshot}}`',
				why: "A predecessor cannot be recovered by repeating the current snapshot."
			},
			{
				file: "packages/cli/src/installations.ts",
				original: "generation.ordinal !== index",
				replacement: "false",
				why: "A misplaced snapshot reuses an earlier generation's ordinal."
			},
			{
				file: "packages/cli/src/migrate.ts",
				original: '\t\t\tif (m.change.kind === "unchanged") {\n',
				replacement: "\t\t\tif (false) {\n",
				why: "A draft that writes an unchanged installation's folder anyway."
			},
			{
				file: "packages/cli/src/installations.ts",
				original: '\t\t!Str.startsWith("0")(digits) &&\n',
				replacement: "\t\ttrue &&\n",
				why: "01_a and 1_b both read as folder 1: a leading zero names an ordinal another folder holds."
			},
			{
				file: "packages/cli/src/installations.ts",
				original: "\t\t\tif (held !== undefined) {\n",
				replacement: "\t\t\tif (false) {\n",
				why: "Two folders of one ordinal: the history applies one and never the other."
			}
		]
	}
)

/** An engine reply that the next command could not read as this folder is refused before any write. */
export const aDraftSnapshotNamesItsInstallationAndGeneration = property.exhaust(
	finite((s) =>
		s.draw(
			element([
				"wrong-format",
				"wrong-version",
				"wrong-root",
				"wrong-description",
				"wrong-header",
				"wrong-generation"
			])
		)
	),
	{
		needs: {},
		situations: [],
		check: () => refusedDraft,
		oracle: { kind: "specification", name: "migrate new publishes only the requested generation" },
		box: "an engine reply with a different snapshot format, version, root, description root or generation",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/installations.ts",
				original: "read.value.root !== root ||",
				replacement: "",
				why: "A snapshot of another installation would be committed under the requested root."
			},
			{
				file: "packages/cli/src/snapshot.ts",
				original: 'if (description.root !== top["root"]) {',
				replacement: "if (false) {",
				why: "A snapshot's header may not name a different installation from its description."
			},
			{
				file: "packages/cli/src/migrate.ts",
				original: '\t\tif (snapshot.kind !== "read") {\n',
				replacement: '\t\tif (snapshot.kind === "malformed") {\n',
				why: "A draft writes a snapshot the next command cannot read as this folder."
			}
		]
	}
)

/** A plan prints the engine's verdict of each installation and exits Breaking exactly when one retires a generation. */
export const aPlanPrintsEachVerdictAndRefusesARetirement = property.exhaust(finite(plans), {
	needs: {},
	situations: [
		"a first generation",
		"a generation beside the committed one",
		"a declared retirement",
		"a refused plan",
		"a stray step root"
	] satisfies ReadonlyArray<Reached<Planned>>,
	check: (_, c) => (p) => planned(p, c),
	oracle: { kind: "specification", name: "packages/cli/src/migrate.ts plan" },
	box: "a plan of a fresh installation, of a committed one with and without a declared retirement, a refused one, and one with a stray --step root",
	kept: [],
	kills: [
		{
			file: "packages/cli/src/migrate.ts",
			original:
				'\t\tconst [b, ...more] = Arr.filter(answer.plans, (p) => p.verdict.kind === "retiring")\n',
			replacement: "\t\tconst [b, ...more] = Arr.filter(answer.plans, () => false)\n",
			why: "A plan that retires a committed generation would exit 0, as one that serves beside it."
		},
		{
			file: "packages/cli/src/migrate.ts",
			original: "\t\t\treturn `${root} serves beside generation ${String(verdict.committed)}`\n",
			replacement: "\t\t\treturn `${root} first generation`\n",
			why: "A plan would not say which committed generation the next one serves beside."
		}
	]
})

/** Both `migrate new` and `plan` emit an open-window advisory on stderr iff accepted contracts reach the threshold. */
export const anOpenWindowAtOrPastThresholdPrintsAContractAdvisory = property.exhaust(
	finite((s) => ({
		acceptedCount: s.draw(int(1, 5)),
		command: s.draw(element(["migrateNew", "plan"] as const))
	})),
	{
		needs: {},
		situations: [
			"migrateNew below threshold",
			"migrateNew at or above threshold",
			"plan below threshold",
			"plan at or above threshold"
		] satisfies ReadonlyArray<Reached<WindowAdvisorySituation>>,
		check: (_, c) => (input) => windowAdvised(input, c),
		oracle: {
			kind: "specification",
			name: "packages/cli/src/migrate.ts openWindowAdvisoryThreshold, openWindowAdvisory, migrateNew and plan"
		},
		box: "(acceptedCount: 1..5) x (command: migrateNew | plan)",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/migrate.ts",
				original: "\tacceptedContracts >= threshold",
				replacement: "\tfalse",
				why: "Open compatibility windows holding 3 or more accepted contracts would emit no --contract advisory."
			}
		]
	}
)
