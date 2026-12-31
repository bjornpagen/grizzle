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
	type AtomicGenerateSituation,
	atomicGenerateSpace,
	type Committed,
	checkAtomicGenerate,
	checkedOverCommitted,
	checkEngineIdentityAgreement,
	checkRefusesUndrafted,
	committeds,
	type EngineAgreementSituation,
	engineAgreementSpace,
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
				file: "packages/cli/src/installations.ts",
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
		"premature head retirement on clean bundle",
		"multi-installation one undrafted",
		"corrupted or missing committed snapshot"
	] satisfies ReadonlyArray<Reached<UndraftedSituation>>,
	check: (_, c) => (u) => checkRefusesUndrafted(u, c),
	oracle: {
		kind: "specification",
		name: "packages/cli/src/generate.ts check and verifyDrafted (GZ0937)"
	},
	box: "fresh project with zero folders, schema changed without draft, planAdvice changed without draft, declared retirement undrafted, multi-installation bundle undrafted, retirement scoping, premature retirement, and corrupted or missing snapshots",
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

/**
 * `grizzle generate` and `grizzle check` refuse an engine answer whose `reports/<root>/build.json` is omitted,
 * malformed, or carries a `build.engine` differing from the resolved engine artifact's declared identity (`GZ0920`,
 * exit 70) before writing any file, closing the non-converging state between manifest `identity` and `build.engine`.
 */
export const compileRefusesBuildReportEngineIdentityMismatch = property.exhaust(
	finite(engineAgreementSpace),
	{
		needs: {},
		situations: [
			"matching-identity-passes",
			"mismatched-identity-refused-generate",
			"mismatched-identity-refused-check",
			"malformed-build-report-refused",
			"omitted-build-report-refused",
			"cli-run-generate-passes-engine-identity",
			"cli-run-check-passes-engine-identity",
			"half-unpacked-engine-same-refusal-in-generate-and-ready"
		] satisfies ReadonlyArray<Reached<EngineAgreementSituation>>,
		check: (_, c) => (mode) => checkEngineIdentityAgreement(mode, c),
		oracle: {
			kind: "specification",
			name: "packages/cli/src/generate.ts compile, packages/cli/src/engine.ts classifyTargetDirectory, and packages/cli/src/main.ts runCliWith engine identity agreement (GZ0920)"
		},
		box: "matching identity, mismatched build.engine on generate/check/CLI, malformed build.json, omitted build.json, and half-unpacked target directory across both generate and ready (8 cases)",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/generate.ts",
				original: "\t\t\t\t\t\tif (parsed.report.engine !== expectedEngine.identity) {",
				replacement:
					'\t\t\t\t\t\tif (parsed.report.engine !== expectedEngine.identity && expectedEngine.identity === "") {',
				why: "Skipping build.engine vs expectedEngine.identity check lets generate write reports that ready refuses forever."
			},
			{
				file: "packages/cli/src/generate.ts",
				original:
					'\t\t\t\t\t\tif (parsed.kind === "malformed") {\n\t\t\t\t\t\t\treturn yield* internal(\n\t\t\t\t\t\t\t\t`the engine at ${expectedEngine.at} answered a malformed reports/${r.root}/${r.name}; repack or reinstall the engine at ${expectedEngine.at}`\n\t\t\t\t\t\t\t)\n\t\t\t\t\t\t}',
				replacement:
					'\t\t\t\t\t\tif (parsed.kind === "malformed") {\n\t\t\t\t\t\t\tseenBuildRoots.add(r.root)\n\t\t\t\t\t\t\tcontinue\n\t\t\t\t\t\t}',
				why: "Ignoring malformed build.json reports from the engine lets generate write corrupt reports."
			},
			{
				file: "packages/cli/src/generate.ts",
				original:
					"\t\t\t\t\t\t\treturn yield* internal(\n\t\t\t\t\t\t\t\t`the engine at ${expectedEngine.at} answered a malformed reports/${r.root}/${r.name}; repack or reinstall the engine at ${expectedEngine.at}`\n\t\t\t\t\t\t\t)",
				replacement:
					"\t\t\t\t\t\t\treturn yield* internal(\n\t\t\t\t\t\t\t\t`the engine answered malformed reports/${r.root}/${r.name}: ${parsed.detail}`\n\t\t\t\t\t\t\t)",
				why: "Appending parsed.detail tells a user running grizzle generate to run grizzle generate instead of repacking or reinstalling the engine."
			},
			{
				file: "packages/cli/src/generate.ts",
				original:
					"\t\t\t\t\t\t\treturn yield* internal(\n\t\t\t\t\t\t\t\t`the engine at ${expectedEngine.at} declares identity ${expectedEngine.identity} but answered reports/${r.root}/${r.name} with engine ${parsed.report.engine}; repack or reinstall the engine at ${expectedEngine.at}`\n\t\t\t\t\t\t\t)",
				replacement:
					"\t\t\t\t\t\t\treturn yield* internal(\n\t\t\t\t\t\t\t\t`the engine at ${expectedEngine.at} declares identity ${expectedEngine.identity} but answered reports/${r.root}/${r.name} with engine ${parsed.report.engine}`\n\t\t\t\t\t\t\t)",
				why: "Omitting the repack/reinstall remedy from an engine identity mismatch leaves the operator with no working fix."
			},
			{
				file: "packages/cli/src/generate.ts",
				original:
					"\t\t\t\t\t\t\treturn yield* internal(\n\t\t\t\t\t\t\t\t`the engine at ${expectedEngine.at} omitted reports/${root}/${buildReportName}; repack or reinstall the engine at ${expectedEngine.at}`\n\t\t\t\t\t\t\t)",
				replacement:
					"\t\t\t\t\t\t\treturn yield* internal(\n\t\t\t\t\t\t\t\t`the engine at ${expectedEngine.at} omitted reports/${root}/${buildReportName}`\n\t\t\t\t\t\t\t)",
				why: "Omitting the repack/reinstall remedy from an omitted build report leaves the operator with no working fix."
			},
			{
				file: "packages/cli/src/generate.ts",
				original:
					"\t\t\t\t\tfor (const root of inputs.keys()) {\n\t\t\t\t\t\tif (!seenBuildRoots.has(root)) {",
				replacement:
					'\t\t\t\t\tfor (const root of inputs.keys()) {\n\t\t\t\t\t\tif (!seenBuildRoots.has(root) && expectedEngine.at === "") {',
				why: "Allowing a known engine to omit build.json skips identity agreement entirely."
			},
			{
				file: "packages/cli/src/engine.ts",
				original:
					'\t\tconst state = yield* classifyTargetDirectory(directory, target)\n\t\tif (state.kind === "absent") {\n\t\t\tconst manifestFile = path.join(directory, "engine.json")\n\t\t\treturn yield* fault(`no engine for ${target}: ${manifestFile} is not installed`)\n\t\t}\n\t\tconst { manifest } = state',
				replacement:
					'\t\tconst fs = yield* FileSystem.FileSystem\n\t\tconst manifestFile = path.join(directory, "engine.json")\n\t\tconst text = yield* fs\n\t\t\t.readFileString(manifestFile)\n\t\t\t.pipe(\n\t\t\t\tEffect.mapError(() => fault(`no engine for ${target}: ${manifestFile} is not installed`))\n\t\t\t)\n\t\tconst manifest = yield* parseManifestIn(manifestFile, target, text)',
				why: "Bypassing classifyTargetDirectory in engineIn misreports a half-unpacked target directory as not installed under generate while ready reports holds files without engine.json."
			},
			{
				file: "packages/cli/src/main.ts",
				original:
					'\t\t\tcase "generate": {\n\t\t\t\tconst e = yield* engine.engine\n\t\t\t\tconst expectedEngine = yield* engine.identity\n\t\t\t\tyield* generate(project, e, expectedEngine)\n\t\t\t\tbreak\n\t\t\t}',
				replacement:
					'\t\t\tcase "generate": {\n\t\t\t\tconst e = yield* engine.engine\n\t\t\t\tyield* generate(project, e, { kind: "absent" })\n\t\t\t\tbreak\n\t\t\t}',
				why: "Ignoring engine.identity in runCliWith generate disables manifest vs build.engine agreement."
			},
			{
				file: "packages/cli/src/main.ts",
				original:
					'\t\t\tcase "check": {\n\t\t\t\tconst e = yield* engine.engine\n\t\t\t\tconst expectedEngine = yield* engine.identity\n\t\t\t\tyield* check(project, e, expectedEngine)\n\t\t\t\tbreak\n\t\t\t}',
				replacement:
					'\t\t\tcase "check": {\n\t\t\t\tconst e = yield* engine.engine\n\t\t\t\tyield* check(project, e, { kind: "absent" })\n\t\t\t\tbreak\n\t\t\t}',
				why: "Ignoring engine.identity in runCliWith check disables manifest vs build.engine agreement."
			}
		]
	}
)

/**
 * `grizzle generate` compiles before touching disk, stages every output into a unique sibling temporary file,
 * atomically renames outputs and then `grizzle.generated.json`, deletes genuinely stale files strictly at the end,
 * and cleans up temporary files on any failure without leaving missing outputs or premature deletions (G11).
 */
export const generateCompilesFirstReplacesAtomicallyAndDeletesStaleAtEnd = property.exhaust(
	finite(atomicGenerateSpace),
	{
		needs: {},
		situations: [
			"refusal-leaves-existing-outputs-untouched",
			"atomic-sibling-rename-and-stale-deleted-last",
			"write-failure-cleans-up-temps-and-preserves-existing-files",
			"rename-failure-cleans-up-remaining-temps-and-skips-stale-deletes"
		] satisfies ReadonlyArray<Reached<AtomicGenerateSituation>>,
		check: (_, c) => (mode) => checkAtomicGenerate(mode, c),
		oracle: {
			kind: "specification",
			name: "packages/cli/src/generate.ts generate: compile-first, atomic sibling temp + rename, manifest cutover, stale deletes strictly last, temp cleanup on error"
		},
		box: "refused/faulted compile over existing outputs, full update with stale project & beside files, staging write failure, and mid-rename failure (4 cases)",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/generate.ts",
				original:
					"\t\tyield* commitStagedWrites(\n\t\t\tmanifestWrite === undefined ? outputWrites : [...outputWrites, manifestWrite]\n\t\t)\n\t\tfor (const d of staleDeletes) {\n\t\t\tyield* removeAbsolute(d.abs, d.shown)\n\t\t}",
				replacement:
					"\t\tfor (const d of staleDeletes) {\n\t\t\tyield* removeAbsolute(d.abs, d.shown)\n\t\t}\n\t\tyield* commitStagedWrites(\n\t\t\tmanifestWrite === undefined ? outputWrites : [...outputWrites, manifestWrite]\n\t\t)",
				why: "Deleting stale files before staging and renaming outputs breaks concurrent readers and leaves deleted files missing if a write fails."
			},
			{
				file: "packages/cli/src/generate.ts",
				original:
					"\t\tyield* commitStagedWrites(\n\t\t\tmanifestWrite === undefined ? outputWrites : [...outputWrites, manifestWrite]\n\t\t)",
				replacement:
					"\t\tyield* commitStagedWrites(\n\t\t\tmanifestWrite === undefined ? outputWrites : [manifestWrite, ...outputWrites]\n\t\t)",
				why: "Renaming grizzle.generated.json before all output files land exposes a manifest naming files not yet updated on disk."
			},
			{
				file: "packages/cli/src/generate.ts",
				original:
					"\t\t\t\tyield* fs.writeFileString(temporary, w.text).pipe(Effect.mapError(fileFault(w.shown)))\n\t\t\t\tstaged.push({ temporary, abs: w.abs, shown: w.shown })\n\t\t\t}\n\t\t\tfor (const s of staged) {\n\t\t\t\tyield* fs.rename(s.temporary, s.abs).pipe(Effect.mapError(fileFault(s.shown)))\n\t\t\t\tunrenamed.delete(s.temporary)\n\t\t\t}",
				replacement:
					"\t\t\t\tyield* fs.writeFileString(temporary, w.text).pipe(Effect.mapError(fileFault(w.shown)))\n\t\t\t\tyield* fs.rename(temporary, w.abs).pipe(Effect.mapError(fileFault(w.shown)))\n\t\t\t\tunrenamed.delete(temporary)\n\t\t\t}\n\t\t\tvoid staged",
				why: "Renaming each output inline before staging remaining writes leaves a partially updated tree when a later write fails."
			},
			{
				file: "packages/cli/src/generate.ts",
				original:
					"\t\t\tEffect.onError(() =>\n\t\t\t\tEffect.forEach(\n\t\t\t\t\tArr.fromIterable(unrenamed),\n\t\t\t\t\t(temporary) => Effect.ignore(fs.remove(temporary, { force: true })),\n\t\t\t\t\t{ discard: true }\n\t\t\t\t)\n\t\t\t)",
				replacement: "\t\t\tEffect.onError(() => Effect.void)",
				why: "Skipping temporary file cleanup on write or rename failure leaves untracked sibling temp files behind on disk."
			}
		]
	}
)
