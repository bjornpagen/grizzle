import { regex } from "arkregex"
import { Array as Arr, Console, Effect, FileSystem, Order, String as Str } from "effect"
import type { Entry } from "#oracle/corpus.ts"
import type { Side } from "#oracle/prepare.ts"
import { classify, unbound } from "#oracle/register.ts"

/**
 * What a run proves (the directive's distinctions, kept in every report): a release run, a v2 candidate
 * against the v1 reference at another commit over a consumer's real configurations; a harness control, any run whose
 * candidate is not such a v2 (a v1 compiler, or the reference itself), which proves the harness and nothing of v2; a
 * boundary probe, a v2 candidate over a package the oracle synthesizes (the fixture, the generated programs), which
 * proves nothing of a consumer.
 */
export type RunKind = "release" | "harness control" | "boundary probe"

/** A run's kind: a release only when every condition of one holds. */
export const runKindOf = (reference: Side, candidate: Side, entry: Entry): RunKind => {
	if (reference.cli !== "v1" || candidate.cli !== "v2" || reference.commit === candidate.commit) {
		return "harness control"
	}
	switch (entry.source.kind) {
		case "consumer":
		case "chain":
		case "handover":
			return "release"
		case "fixture":
		case "generated":
			return "boundary probe"
	}
}

/**
 * What one of the candidate's own commands came to, read once from its exit status and output: admitted (status 0),
 * unsupported (a refusal naming GZ0090, NotImplemented, with every code it names), refused (its codes, sorted), or
 * failed naming no code.
 */
export type CandidateOutcome =
	| { readonly kind: "admitted" }
	| { readonly kind: "unsupported"; readonly codes: ReadonlyArray<string> }
	| { readonly kind: "refused"; readonly codes: readonly [string, ...Array<string>] }
	| { readonly kind: "failedUncoded"; readonly status: number }

/** A refusal code standing as a word of its own, never inside a path or a longer token. */
const codePattern = regex.as("(?<![A-Za-z0-9/._-])GZ[0-9]{4}(?![A-Za-z0-9/._-])", "g")

/** A candidate command's outcome from its status and output. */
export const candidateOutcomeOf = (status: number, output: string): CandidateOutcome => {
	if (status === 0) {
		return { kind: "admitted" }
	}
	const codes = Arr.sort(
		Arr.dedupe(Arr.map(Arr.fromIterable(Str.matchAll(codePattern)(output)), (m) => m[0])),
		Order.String
	)
	if (Arr.contains(codes, "GZ0090")) {
		return { kind: "unsupported", codes }
	}
	return Arr.isReadonlyArrayNonEmpty(codes)
		? { kind: "refused", codes }
		: { kind: "failedUncoded", status }
}

/**
 * What one configuration of a run came to: compared, with the candidate's commands on it (none where the run ended
 * before the candidate ran) and the differences; a setup failure; or skipped (one side lacks it).
 */
export type Outcome =
	| {
			readonly kind: "compared"
			readonly candidate: ReadonlyArray<CandidateOutcome>
			readonly differences: ReadonlyArray<string>
	  }
	| { readonly kind: "setupFailure"; readonly detail: string }
	| { readonly kind: "skipped"; readonly why: string }

export interface Counted {
	readonly label: string
	readonly outcome: Outcome
}

/** A run's verdict, one of a closed set. */
export type Verdict =
	| "release pass"
	| "control pass"
	| "probe pass"
	| "setup failure"
	| "no candidate"
	| "incomplete"
	| "diff"

/** Whether a compared configuration passes: the candidate ran on it, every command admitted, and no bug differs. */
const configurationPasses = (outcome: Outcome): boolean =>
	outcome.kind === "compared" &&
	Arr.isReadonlyArrayNonEmpty(outcome.candidate) &&
	Arr.every(outcome.candidate, (c) => c.kind === "admitted") &&
	Arr.every(Arr.map(outcome.differences, classify), (c) => c.kind !== "bug")

/**
 * A run's verdict from its kind and its configurations alone: a setup failure anywhere is a setup failure; a run where
 * the candidate ran on no configuration is no candidate; one that skipped a configuration is incomplete; one
 * where any configuration fails is a diff; else the pass its kind names. Only a release pass is a release's success.
 */
export const verdictOf = (kind: RunKind, configs: ReadonlyArray<Counted>): Verdict => {
	if (Arr.some(configs, (c) => c.outcome.kind === "setupFailure")) {
		return "setup failure"
	}
	const ran = Arr.some(
		configs,
		(c) => c.outcome.kind === "compared" && Arr.isReadonlyArrayNonEmpty(c.outcome.candidate)
	)
	if (!ran) {
		return "no candidate"
	}
	if (Arr.some(configs, (c) => c.outcome.kind === "skipped")) {
		return "incomplete"
	}
	if (!Arr.every(configs, (c: Counted) => configurationPasses(c.outcome))) {
		return "diff"
	}
	switch (kind) {
		case "release":
			return "release pass"
		case "harness control":
			return "control pass"
		case "boundary probe":
			return "probe pass"
	}
}

/** What each verdict says in the report. */
const verdictText = (verdict: Verdict): string => {
	switch (verdict) {
		case "release pass":
			return "verdict: PASS"
		case "control pass":
			return "verdict: CONTROL PASS (not a v2 candidate against the v1 reference: proves the harness, not v2)"
		case "probe pass":
			return "verdict: PROBE PASS (a synthesized package: proves the boundary, not a consumer)"
		case "setup failure":
			return "verdict: SETUP FAILURE"
		case "no candidate":
			return "verdict: NO CANDIDATE (the candidate ran on no configuration, so nothing was compared)"
		case "incomplete":
			return "verdict: INCOMPLETE (a configuration was skipped)"
		case "diff":
			return "verdict: DIFF"
	}
}

/** The oracle's exit status for a verdict: 0 for a release pass alone, 3 for a control's or a probe's, 1 otherwise. */
export const exitStatusOf = (verdict: Verdict): number =>
	verdict === "release pass" ? 0 : verdict === "control pass" || verdict === "probe pass" ? 3 : 1

/** Why a candidate command was not admitted, for its configuration's line. */
const notAdmittedText = (c: CandidateOutcome): ReadonlyArray<string> => {
	switch (c.kind) {
		case "admitted":
			return []
		case "failedUncoded":
			return [`the candidate failed with status ${String(c.status)}, naming no code`]
		case "unsupported":
			return [`the candidate met an unsupported construct: ${Arr.join(c.codes, "+")}`]
		case "refused":
			return [`the candidate refused: ${Arr.join(c.codes, "+")}`]
	}
}

/** A configuration's line. */
const lineOf = ({ label, outcome }: Counted): string => {
	switch (outcome.kind) {
		case "setupFailure":
			return `SETUP FAILURE ${label}: ${outcome.detail}`
		case "skipped":
			return `SKIPPED ${label}: ${outcome.why}`
		case "compared": {
			const classified = Arr.map(outcome.differences, classify)
			const bugs = Arr.flatMap(classified, (c) => (c.kind === "bug" ? [c.line] : []))
			const known = Arr.flatMap(classified, (c) =>
				c.kind === "registered" ? [`${c.id}: ${c.line}`] : []
			)
			const ranNot = Arr.isReadonlyArrayNonEmpty(outcome.candidate)
				? []
				: ["the candidate never ran"]
			const failing = [...ranNot, ...Arr.flatMap(outcome.candidate, notAdmittedText), ...bugs]
			return Arr.isReadonlyArrayNonEmpty(failing)
				? `DIFF ${label}: ${Arr.join(failing, "; ")}`
				: Arr.isReadonlyArrayNonEmpty(known)
					? `KNOWN ${label}: ${Arr.join(known, "; ")}`
					: `PASS ${label}`
		}
	}
}

/**
 * Writes a run's report, `report.txt` in its directory, and prints it: its header and kind, a line a configuration, the
 * counts each apart over the denominator (the configurations reported), and the verdict. Its verdict.
 */
export const report = Effect.fn("report")(function* (
	run: string,
	kind: RunKind,
	header: ReadonlyArray<string>,
	configs: ReadonlyArray<Counted>
) {
	const fs = yield* FileSystem.FileSystem
	const verdict = verdictOf(kind, configs)
	const outcomes = Arr.flatMap(configs, (c) =>
		c.outcome.kind === "compared" ? c.outcome.candidate : []
	)
	const refused = new Map<string, number>()
	for (const o of outcomes) {
		if (o.kind === "refused") {
			const reason = Arr.join(o.codes, "+")
			refused.set(reason, (refused.get(reason) ?? 0) + 1)
		}
	}
	const counts = { compared: 0, setupFailure: 0, skipped: 0 }
	for (const c of configs) {
		counts[c.outcome.kind] += 1
	}
	const tally = (k: CandidateOutcome["kind"]) =>
		String(Arr.filter(outcomes, (o) => o.kind === k).length)
	const refusedRows = Arr.fromIterable(refused)
	const summary = Arr.join(
		[
			...header,
			`kind: ${kind}`,
			...Arr.map(configs, lineOf),
			`denominator: ${String(configs.length)} configurations`,
			`compared: ${String(counts.compared)}; setup failures: ${String(counts.setupFailure)}; skipped: ${String(counts.skipped)}`,
			`candidate commands: ${String(outcomes.length)}; admitted ${tally("admitted")}; refused by reason ${
				Arr.isReadonlyArrayNonEmpty(refusedRows)
					? Arr.join(
							Arr.map(refusedRows, ([reason, n]) => `${reason} ${String(n)}`),
							", "
						)
					: "none"
			}; unsupported (GZ0090) ${tally("unsupported")}; failed with no code ${tally("failedUncoded")}`,
			"timeouts: none measured (the oracle sets no deadline of its own; a run that hangs is stopped from outside and writes no report)",
			verdictText(verdict),
			`register: ${String(unbound().length)} rows not yet bound to a difference`,
			`report: ${run}/report.txt`
		],
		"\n"
	)
	yield* fs.writeFileString(`${run}/report.txt`, `${summary}\n`)
	yield* Console.log(summary)
	return verdict
})
