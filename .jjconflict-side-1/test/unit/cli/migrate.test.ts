/**
 * `grizzle migrate new` and `grizzle plan` against a stand-in engine that keeps the protocol of
 * packages/engine/src/protocol.ts: a first draft writes its folder and snapshot, an unchanged schema drafts nothing and
 * keeps the folder byte for byte, a refused authorization entry prints at its argument, and a plan that drops is
 * breaking.
 *
 * Oracle: the specification, packages/engine/src/protocol.ts and packages/cli/src/migrate.ts.
 */

import type { Reached } from "@bjornpagen/testing/features"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { drafted, drafts, planned, plans } from "#test/unit/cli/migrate.fixtures.ts"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import { boolean, element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import {
	composed,
	drafted,
	drafts,
	planned,
	plans,
	refusedDraft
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

/** A draft writes its folder whole once, never rewrites it, and a refused entry prints at its argument. */
export const aDraftWritesItsFolderOnceAndARefusedEntryPrintsAtItsArgument = property.exhaust(
	finite(drafts),
	{
		needs: {},
		situations: [
			"a first draft",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			"a draft with nothing changed",
			"a drop naming nothing"
		] satisfies ReadonlyArray<
			Reached<"a first draft" | "a draft with nothing changed" | "a drop naming nothing">
		>,
		check: (_, c) => (d) => drafted(d, c),
		oracle: { kind: "specification", name: "packages/cli/src/migrate.ts migrateNew" },
		box: "a first draft, an unchanged second one, and a refused authorization entry",
		kept: [],
		kills: [
			{
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
				file: "packages/engine/src/protocol.ts",
				original: "h.previous",
				replacement: "h.snapshot",
				why: "A predecessor cannot be recovered by repeating the current snapshot."
			},
			{
				file: "packages/cli/src/installations.ts",
				original: "generation.ordinal !== index",
				replacement: "false",
				why: "A misplaced snapshot reuses an earlier generation's ordinal."
			},
			{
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
				file: "packages/cli/src/migrate.ts",
				original: '\t\t\tif (m.change.kind === "unchanged") {\n',
				replacement: "\t\t\tif (false) {\n",
				why: "A draft that writes an unchanged installation's folder anyway."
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

/** A plan with nothing dropped passes; one that drops is breaking. */
export const aPlanThatDropsIsBreaking = property.exhaust(finite(plans), {
	needs: {},
	situations: ["nothing dropped", "a drop"] satisfies ReadonlyArray<
		Reached<"nothing dropped" | "a drop">
	>,
	check: (_, c) => (p) => planned(p, c),
	oracle: { kind: "specification", name: "packages/cli/src/migrate.ts plan" },
	box: "a plan with and without a drop",
	kept: [],
	kills: [
		{
			file: "packages/cli/src/migrate.ts",
			original: "\t\tif (b !== undefined) {\n",
			replacement: "\t\tif (false) {\n",
			why: "A plan that passes a breaking verdict."
		}
	]
})
