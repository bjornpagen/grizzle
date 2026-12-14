/**
 * The oracle's reporter (packages/oracle/src/report.ts): its verdict, and each candidate command's outcome.
 *
 * - Property: over drawn runs (a kind; each configuration compared with its candidate commands and differences,
 *   skipped, or failed in setup), the verdict is a release pass exactly when the run is a release, the candidate ran,
 *   every configuration was compared, every candidate command was admitted and no difference is a bug; a run where the
 *   candidate ran nowhere is no candidate; and only a release pass exits 0. Oracle: the specification, the directive's
 *   release-gate rules (a suite that prepared no candidates cannot report success; a reference-against-reference run is
 *   a harness control only).
 * - Property: over drawn commands, each comes to one class: admitted at status 0; unsupported where its output names
 *   GZ0090 as a word; refused by its codes, sorted; else failed naming no code, a code inside a path or a longer
 *   token never counting. Oracle: the specification, the outcome's own definition, each command built to fall in one.
 *
 * Features: none.
 */

import {
	candidateOutcomeOf,
	type CandidateOutcome,
	type Counted,
	exitStatusOf,
	type RunKind,
	verdictOf
} from "@bjornpagen/grizzle-oracle/report"
import { assert } from "@bjornpagen/testing/assert"
import { array, finite, type Gen, int } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"

const kinds: ReadonlyArray<RunKind> = ["release", "harness control", "boundary probe"]

/** A drawn configuration: compared (its commands admitted or not, its differences none or a bug), skipped or failed. */
type Drawn =
	| { readonly kind: "compared"; readonly commands: ReadonlyArray<boolean>; readonly bug: boolean }
	| { readonly kind: "skipped" }
	| { readonly kind: "setupFailure" }

const drawnGen: Gen<Drawn> = (source) => {
	switch (source.draw(int(0, 5))) {
		case 0:
			return { kind: "skipped" }
		case 1:
			return { kind: "setupFailure" }
		default:
			return {
				kind: "compared",
				commands: source.draw(array((s) => s.draw(int(0, 3)) > 0, { min: 0, max: 3 })),
				bug: source.draw(int(0, 3)) === 0
			}
	}
}

const countedOf = (d: Drawn, i: number): Counted => {
	const label = `c${String(i)}`
	switch (d.kind) {
		case "skipped":
			return { label, outcome: { kind: "skipped", why: "one side" } }
		case "setupFailure":
			return { label, outcome: { kind: "setupFailure", detail: "broke" } }
		case "compared":
			return {
				label,
				outcome: {
					kind: "compared",
					candidate: Arr.map(d.commands, (ok): CandidateOutcome =>
						ok ? { kind: "admitted" } : { kind: "failedUncoded", status: 1 }
					),
					differences: d.bug ? ["fresh 1_x/02-structure.sql differs"] : []
				}
			}
	}
}

const runGen: Gen<{ readonly kind: RunKind; readonly configs: ReadonlyArray<Drawn> }> = (
	source
) => ({
	kind: kinds[source.draw(int(0, kinds.length - 1))] ?? "release",
	configs: source.draw(array(drawnGen, { min: 0, max: 4 }))
})

/** A run is a release pass exactly when everything a release needs held; only that exits 0. */
export const onlyACompleteReleaseOfAnAdmittedCandidatePasses = property.explore(runGen, {
	needs: {},
	situations: [],
	check: () => (k) =>
		Effect.sync(() => {
			const verdict = verdictOf(k.kind, Arr.map(k.configs, countedOf))
			const ran = Arr.some(k.configs, (d) => d.kind === "compared" && d.commands.length > 0)
			const allPass = Arr.every(
				k.configs,
				(d) =>
					d.kind === "compared" &&
					d.commands.length > 0 &&
					Arr.every(d.commands, (ok) => ok) &&
					!d.bug
			)
			assert.equal(verdict === "release pass", k.kind === "release" && ran && allPass)
			if (!ran && !Arr.some(k.configs, (d) => d.kind === "setupFailure")) {
				assert.equal(verdict, "no candidate")
			}
			assert.equal(exitStatusOf(verdict) === 0, verdict === "release pass")
		}),
	oracle: { kind: "specification", name: "the directive's release-gate rules" },
	kept: [],
	kills: [
		{
			file: "packages/oracle/src/report.ts",
			original: '\tArr.every(outcome.candidate, (c) => c.kind === "admitted") &&',
			replacement: "\ttrue &&",
			why: "A configuration whose candidate refused or failed passes when nothing else differs."
		},
		{
			file: "packages/oracle/src/report.ts",
			original: "\tif (!ran) {",
			replacement: "\tif (ran && !ran) {",
			why: "A run where the candidate never ran reports a pass."
		},
		{
			file: "packages/oracle/src/report.ts",
			original: '\t\tcase "harness control":\n\t\t\treturn "control pass"',
			replacement: '\t\tcase "harness control":\n\t\t\treturn "release pass"',
			why: "A reference-against-reference run passes as a release."
		}
	]
})

/** A drawn command's class. */
type Command = "admitted" | "unsupported" | "refused" | "uncoded" | "pathed"

const commandKinds: ReadonlyArray<Command> = [
	"admitted",
	"unsupported",
	"refused",
	"uncoded",
	"pathed"
]

const commandOf = (c: Command): { readonly status: number; readonly output: string } => {
	switch (c) {
		case "admitted":
			return { status: 0, output: "wrote 3 files" }
		case "unsupported":
			return { status: 1, output: "GZ0401 x\nGZ0090 a derived relation" }
		case "refused":
			return { status: 1, output: "error GZ0302 at $.x; GZ0104 there" }
		case "uncoded":
			return { status: 1, output: "Segmentation fault" }
		case "pathed":
			return { status: 1, output: "cannot read /tmp/GZ0090/schema.ts nor GZ00901" }
	}
}

/** Each command comes to its one class. */
export const eachCommandComesToItsClass = property.exhaust(
	finite((source) => commandKinds[source.draw(int(0, commandKinds.length - 1))] ?? "admitted"),
	{
		box: "every class of command, one built output each",
		needs: {},
		situations: [],
		check: () => (c: Command) =>
			Effect.sync(() => {
				const { status, output } = commandOf(c)
				const outcome = candidateOutcomeOf(status, output)
				switch (c) {
					case "admitted":
						assert.deepEqual(outcome, { kind: "admitted" })
						break
					case "unsupported":
						assert.deepEqual(outcome, { kind: "unsupported", codes: ["GZ0090", "GZ0401"] })
						break
					case "refused":
						assert.deepEqual(outcome, { kind: "refused", codes: ["GZ0104", "GZ0302"] })
						break
					case "uncoded":
					case "pathed":
						assert.deepEqual(outcome, { kind: "failedUncoded", status: 1 })
						break
				}
			}),
		oracle: {
			kind: "specification",
			name: "the outcome's classes, each command built to fall in one"
		},
		kept: [],
		kills: [
			{
				file: "packages/oracle/src/report.ts",
				original: '\tif (Arr.contains(codes, "GZ0090")) {',
				replacement: '\tif (Arr.contains(codes, "GZ9999")) {',
				why: "An unsupported construct counts as a refusal, so the stub punch list reads as authors' errors."
			}
		]
	}
)
