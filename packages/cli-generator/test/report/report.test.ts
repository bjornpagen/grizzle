import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
/**
 * The generation report (report/index.ts, design 8.1): a run's report, printed and read back, is the report design 8.1
 * makes of the run, its servers, inputs and their digests in the order given, its version, and its
 * refusals and notices split by severity, each in the order given, its top-level keys printed sorted.
 */
import { assertThat, isSortedBy } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, Order, Result } from "effect"
import { Digest } from "effect/crypto"
import { makeGenerationReport, printGenerationReport } from "#report/index.ts"
import { type InvalidJsonText, parseJson } from "#runtime/json.ts"
import {
	expectedReport,
	reportEntry,
	inputOf,
	type RunFeature,
	runFeatures,
	runSpace,
	topLevelKeys
} from "#test/report/report.fixtures.ts"
import { digestService } from "#test/support/digest.ts"

/** A run's report, printed and read back, is the one design 8.1 makes of the run. */
export const reportBytes = property.explore(runSpace, {
	needs: { digest: digestService },
	situations: [
		"a refusal",
		"a notice",
		"refusals and notices interleaved",
		"two inputs",
		"no server"
	] satisfies ReadonlyArray<Reached<RunFeature>>,
	check: (resources, k: Case<RunFeature>) => (run) =>
		Effect.gen(function* () {
			k.noteAll(runFeatures(run))
			const digest = yield* resources.digest
			const { input, diagnostics } = yield* Effect.provideService(
				inputOf(run),
				Digest.Digest,
				digest
			)
			const text = printGenerationReport(makeGenerationReport(input), reportEntry)
			const keys = topLevelKeys(text)
			assertThat(keys, isSortedBy(Order.String))
			assert.deepEqual<Result.Result<unknown, InvalidJsonText>>(
				parseJson(text),
				Result.succeed(expectedReport(input, diagnostics))
			)
		}),
	oracle: {
		kind: "specification",
		name: "design 8.1's report of the run: diagnostics split by severity in the order given, every other field as given"
	},
	kept: [],
	kills: [
		{
			file: "packages/cli-generator/src/report/index.ts",
			original: "refusals: Arr.filter(input.diagnostics, isRefusal),",
			replacement: "refusals: input.diagnostics,",
			why: "A notice is listed among the refusals; the property fails."
		},
		{
			file: "packages/cli-generator/src/report/index.ts",
			original: "notices: Arr.filter(input.diagnostics, (diagnostic) => !isRefusal(diagnostic)),",
			replacement: "notices: Arr.filter(input.diagnostics, isRefusal),",
			why: "The refusals are listed as the notices and the notices are lost; the property fails."
		},
		{
			file: "packages/cli-generator/src/report/index.ts",
			original: "inputs: input.inputs,",
			replacement: "inputs: Arr.reverse(input.inputs),",
			why: "The inputs are recorded out of document order, so a digest stands beside another document; the property fails."
		},
		{
			file: "packages/cli-generator/src/report/index.ts",
			original: "authorSuppliedSchemes: report.authorSuppliedSchemes,",
			replacement:
				"...(Arr.isReadonlyArrayNonEmpty(report.authorSuppliedSchemes) ? { authorSuppliedSchemes: report.authorSuppliedSchemes } : {}),",
			why: "A report whose config adds no scheme leaves authorSuppliedSchemes out of its file, unlike nonStandard and skipped; the property fails."
		}
	]
})
