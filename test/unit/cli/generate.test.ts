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
 * - check judges generated files alone: it passes over a committed folder whether a draft and an apply take it or
 *   refuse it as unresumable (GZ0934), since no generate repairs a committed folder.
 *
 * Oracle: the specification, packages/engine/src/protocol.ts; the fixture module's own source lines for spans; and
 * packages/cli/src/apply.ts verifyOnlineFolderResumable for what a draft and an apply refuse.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import {
	type Committed,
	checkedOverCommitted,
	checkRefusesUndrafted,
	committeds,
	generateThenCheck,
	type Malformed,
	malformations,
	malformedAnswersAreRefused,
	refusalAtItsLine,
	refusedAts,
	type TamperSituation,
	tampers,
	undraftedCases,
	type UndraftedSituation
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
			},
			{
				file: "packages/cli/src/generate.ts",
				original: "\t\t\tfiles.push({ path: `clients/",
				replacement: "\t\t\tvoid ({ path: `clients/",
				why: "A generate that drops generated clients leaves a consumer with no browser-safe HTTP client."
			},
			{
				file: "packages/cli/src/generate.ts",
				original: "\t\t\tif (!inputs.has(c.root) || !isOwnedSegment(c.login)) {",
				replacement: "\t\t\tif (false) {",
				why: "Clients naming no installation's login are written as if the project declared them."
			}
		]
	}
)

/**
 * check passes over a committed folder a draft and an apply refuse as unresumable (GZ0934), as over one they take:
 * the refusal is theirs, raised where a folder is drafted and where it is applied. A check that raised it would fail
 * on a folder every database has applied, which nothing can then change.
 */
export const checkPassesOverACommittedFolderADraftAndAnApplyRefuse = property.exhaust(
	finite(committeds),
	{
		needs: {},
		situations: [
			"an atomic folder",
			"a guard after a pre-final commit",
			"an uncleared guard in the final transaction",
			"a clear after a pre-final commit",
			"a pre-final statement outside the resumable set",
			"a no-transaction file that builds no index"
		] satisfies ReadonlyArray<Reached<Committed>>,
		check: (_, c) => (f) => checkedOverCommitted(f, c),
		oracle: {
			kind: "specification",
			name: "packages/cli/src/generate.ts check: Stale alone; packages/cli/src/apply.ts verifyOnlineFolderResumable: GZ0934, raised by migrate new and migrate"
		},
		box: "a committed folder a draft and an apply take, and each way they refuse one as unresumable",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/generate.ts",
				original: "\t\tconst found = [\n",
				replacement:
					'\t\tconst folderFiles = yield* FileSystem.FileSystem\n\t\tconst { verifyOnlineFolderResumable } = yield* Effect.promise(() => import("#cli/apply.ts"))\n\t\tfor (const inst of yield* installationsOf(project)) {\n\t\t\tfor (const { folder } of inst.folders) {\n\t\t\t\tconst at = "migrations/" + inst.root + "/" + folder\n\t\t\t\tconst dir = project.root + "/" + at\n\t\t\t\tconst names = yield* folderFiles.readDirectory(dir).pipe(Effect.orDie)\n\t\t\t\tconst sql = yield* Effect.forEach(Arr.sort(Arr.filter(names, Str.endsWith(".sql")), textOrder), (file) => folderFiles.readFileString(dir + "/" + file).pipe(Effect.orDie, Effect.map((text) => ({ file, text }))))\n\t\t\t\tyield* verifyOnlineFolderResumable(at, sql)\n\t\t\t}\n\t\t}\n\t\tconst found = [\n',
				why: "A check that judges each committed folder's resumability refuses a folder no generate repairs."
			},
			{
				file: "packages/cli/src/apply.ts",
				original: '\t\t\t\tif (d.kind === "guardedFirstTxBlock") {\n\t\t\t\t\tif (segIdx > 0) {',
				replacement: '\t\t\t\tif (d.kind === "guardedFirstTxBlock") {\n\t\t\t\t\tif (false) {',
				why: "A verifier that takes a guard after a pre-final commit leaves a draft and an apply nothing to refuse: the folder commits its first files, then stops at the guard on a table that holds a row."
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
				file: "packages/text/src/protocol.ts",
				original:
					"\tconst fault = verifyCanonical(text)\n\tif (fault !== undefined) {\n\t\treturn malformed(fault)\n\t}\n",
				replacement: "\tvoid verifyCanonical(text)\n",
				why: "A reader that skips the canonical check reads whitespace and unsorted members."
			}
		]
	}
)

/** `grizzle check` refuses installations with no drafted folder or whose head snapshot differs from the current schema or settings. */
export const checkRefusesUndraftedInstallations = property.exhaust(finite(undraftedCases), {
	needs: {},
	situations: [
		"no folder yet",
		"schema changed without draft",
		"planAdvice changed without draft",
		"declared retirement undrafted",
		"multi-installation declared retirement with unrelated retirement",
		"multi-installation one undrafted",
		"corrupted or missing committed snapshot"
	] satisfies ReadonlyArray<Reached<UndraftedSituation>>,
	check: (_, c) => (u) => checkRefusesUndrafted(u, c),
	oracle: {
		kind: "specification",
		name: "packages/cli/src/generate.ts check and verifyDrafted (GZ0937)"
	},
	box: "fresh project with zero folders, schema changed without draft, planAdvice changed without draft, declared retirement undrafted, multi-installation bundle undrafted and retirement scoping, and corrupted or missing snapshots",
	kept: [],
	kills: [
		{
			file: "packages/cli/src/generate.ts",
			original: "\t\tyield* verifyDrafted(project, engine, installations)",
			replacement: "\t\tvoid verifyDrafted",
			why: "Skipping verifyDrafted lets undrafted installations pass grizzle check."
		},
		{
			file: "packages/cli/src/generate.ts",
			original: "\t\t\t\tif (Arr.isReadonlyArrayNonEmpty(undrafted)) {",
			replacement: "\t\t\t\tif (undrafted.length < 0 && Arr.isReadonlyArrayNonEmpty(undrafted)) {",
			why: "Ignoring folder changes from migrateNew lets stale committed snapshots pass grizzle check."
		},
		{
			file: "packages/cli/src/generate.ts",
			original:
				'\t\tconst { request } = yield* migrateNewRequestOf(\n\t\t\tproject,\n\t\t\tinstallations,\n\t\t\t"check",',
			replacement:
				'\t\tconst { request } = yield* migrateNewRequestOf(\n\t\t\t{ ...project, retirements: [] },\n\t\t\tinstallations,\n\t\t\t"check",',
			why: "Dropping project.retirements in verifyDrafted lets stale (GZ1017) and unused (GZ1018) retirements pass check and misreports declared undrafted breaking advances as GZ1016."
		}
	]
})
