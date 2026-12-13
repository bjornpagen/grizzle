import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Result } from "effect"
import { parseSnapshot } from "#adapter/boundary/snapshot.ts"
import { check } from "#cli/check.ts"
/**
 * The derived runtime facts snapshot.json records and the report manifest.json records beside the snapshot, outside its
 * fingerprint and under its seal, are held to the compile: `grizzle check` refuses facts that are not the ones the
 * schemas compile to, and `grizzle generate` writes both files again with them, drafting no folder and leaving the
 * fingerprint as it was.
 *
 * A case takes the committed directory of one schema's first draft and makes the facts one of its files records stale
 * (Staling), every way a member's own reading meets, sealed again over the pair as a generate of another compile seals
 * it: the `derived` member or the `report` removed; each of their members left out alone, and every one of them; or
 * every derived member kept and the closed facts holding one of a relation the schema does not declare beside their
 * own. Each member is read apart from every other, so the members left out together reach no reading one left out alone
 * does not, and the space is linear in the members (derived.fixtures.ts Staling). The oracle is the first draft itself:
 * check finds exactly the one stale-facts finding; generate exits 0, writes no folder, and writes snapshot.json and
 * manifest.json back to the very bytes the first draft wrote; and check then passes. DbLayer.make's parse refuses a
 * snapshot.json that does not record every fact the layer reads as a MalformedArtifact at `derived` naming the fix,
 * never a crash, and reads one that records them all, whatever its report, which it never reads.
 *
 * Oracle: the first draft itself, its snapshot.json and manifest.json, which generate must write back.
 *
 * Features: the derived member removed, a member left out, every member left out, a foreign fact beside every member,
 * the report removed, a report member left out, and every report member left out.
 */
import { silentPhases } from "#compiler/core/phase.ts"

import { assert, defined, unorderedEqual } from "@bjornpagen/testing/assert"
import { manifestFileName, snapshotFileName } from "#compiler/deploy/snapshot/types.ts"
import { succeeded } from "#test/support/assert.ts"
import { chunked } from "#test/support/chunked.ts"
import { cliOver, configName, resolvedConfig, workspace } from "#test/support/pg/cli/support.ts"
import { snapshotJson } from "#test/support/snapshot-json.ts"
import {
	baseNeed,
	config,
	recordsEvery,
	schemaDir,
	type Situation,
	situationsOf,
	staled,
	stalingGen
} from "#test/unit/cli/derived.fixtures.ts"

/** Derived runtime facts and the report: check refuses stale facts of either file, and generate writes both files back with the compile's, drafting no folder. */
export const derivedRuntimeFactsCheckRefusesStaleDerivedFactsAndGenerateWritesSnapshotJsonBackWithTheCompilesDraftingNoFolder =
	property.exhaust(finite(stalingGen), {
		box: "a snapshot.json whose derived member is removed, or which leaves out one of the members the draft records or every one, or whose closed facts hold one of a relation the schema lacks beside every member, and a manifest.json whose report is removed or leaves out one of its members or both, each sealed again",
		needs: { baseNeed },
		situations: [
			"the derived member removed",
			"a member left out",
			"every member left out",
			"a foreign fact beside every member",
			"the report removed",
			"a report member left out",
			"every report member left out"
		] satisfies ReadonlyArray<Reached<Situation>>,
		check:
			({ baseNeed }, c: Case<Situation>) =>
			(staling) =>
				Effect.gen(function* () {
					const { fs, base, snapshot, manifest, entries } = yield* baseNeed
					Arr.forEach(situationsOf(staling), (situation) => c.note(situation))
					const ws = yield* workspace("derived-planted")
					yield* fs.copy(base, ws, { overwrite: true })
					const snapshotFile = `${ws}/${schemaDir}/${snapshotFileName}`
					const manifestFile = `${ws}/${schemaDir}/${manifestFileName}`
					const stale = staled({ snapshot, manifest }, staling)
					yield* fs.writeFileString(snapshotFile, stale.snapshot)
					yield* fs.writeFileString(manifestFile, stale.manifest)
					const served = parseSnapshot(snapshotJson(chunked(stale.snapshot)), 0)
					if (recordsEvery(staling)) {
						assert.ok(
							Result.isSuccess(served),
							`DbLayer.make's parse reads facts that record every member: ${Formatter.format(served)}`
						)
					} else {
						assert.ok(
							Result.isFailure(served) &&
								served.failure.reason._tag === "MalformedArtifact" &&
								served.failure.reason.at[0] === "derived",
							`DbLayer.make's parse refuses ${Formatter.format(staling)} by name: ${Formatter.format(served)}`
						)
					}
					const refused = yield* cliOver(ws, config, ["check", configName])
					assert.equal(refused.code, 1, refused.stdout)
					const read = yield* resolvedConfig(config, `${ws}/${configName}`)
					const resolved = succeeded(read)
					const [checked] = yield* check(resolved, ws, silentPhases)
					assert.deepEqual(
						Arr.map(defined(checked, "the schema's check").findings, (f) => f.kind),
						["derivedFacts"],
						Formatter.format(staling)
					)
					const regenerated = yield* cliOver(ws, config, ["generate", configName])
					assert.equal(regenerated.code, 0, regenerated.stderr)
					const after = yield* fs.readDirectory(`${ws}/${schemaDir}`)
					unorderedEqual(after, entries, "generate drafts no folder")
					const rewritten = yield* fs.readFileString(snapshotFile)
					assert.equal(rewritten, snapshot, "snapshot.json is the draft's again")
					const resealed = yield* fs.readFileString(manifestFile)
					assert.equal(resealed, manifest, "manifest.json is the draft's again")
					const passed = yield* cliOver(ws, config, ["check", configName])
					assert.equal(passed.code, 0, passed.stderr)
				}),
		oracle: {
			kind: "specification",
			name: "the first draft's own snapshot.json and manifest.json, which generate writes back"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/deploy/snapshot/served.ts",
				original: "\tif (!isRecord(planned)) {\n",
				replacement: "\tif (planned === null) {\n",
				why: "DbLayer.make's parse reads a snapshot.json that records no planned queries: the one member left out alone is a case of its own, which no subset of members another case leaves out stands for."
			},
			{
				file: "packages/engine/src/deploy/snapshot/build.ts",
				original: "\tcanonicalEquals(recorded.derived, derivedForm(computed.derived, asValues)) &&",
				replacement:
					"\t(recorded.derived === undefined || canonicalEquals(recorded.derived, derivedForm(computed.derived, asValues))) &&",
				why: "A snapshot.json that records no derived member holds the compile's facts."
			},
			{
				file: "packages/engine/src/deploy/snapshot/build.ts",
				original: "\tcanonicalEquals(recorded.report, reportForm(computed.report))",
				replacement:
					"\t(recorded.report === undefined || canonicalEquals(recorded.report, reportForm(computed.report)))",
				why: "A manifest.json that records no report holds the compile's."
			},
			{
				file: "packages/engine/src/core/canonical.ts",
				original: '\t\tif (!value.startsWith("~")) {\n\t\t\treturn value\n\t\t}',
				replacement: "\t\t{}",
				why: 'Operator mutant (guard) at packages/engine/src/core/canonical.ts:1427 in <module>: `if (!value.startsWith("~")) {\n\t\t\treturn value\n\t\t}` becomes `{}`; the property fails (lane CATCH, grizzle 0baff5d6).'
			}
		]
	})
