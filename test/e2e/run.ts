/**
 * The customer's path, end to end, as named phases (the e2e harness):
 *
 *   node test/e2e/run.ts <run directory> <status directory>
 *
 * It builds and packs the engine, packs the published packages as a customer resolves them, installs them into a
 * fresh consumer directory outside the repository (no workspace, no path aliases: only the tarballs), writes the
 * consumer's schema, configuration and program (test/e2e/consumer/v1), generates, holds the intentional compile
 * refusal, applies the migration to a fresh PostgreSQL 19 database, type-checks the consumer's import of the generated
 * module, and runs a read, a write, the read again and a write its key refuses. Then, over that populated installation,
 * it moves the schema to version 2 (test/e2e/consumer/v2), generates and migrates again, and holds that every row
 * survived and both versions' programs answer. A second consumer, Blueprint Builder's (test/e2e/consumer/blueprint over
 * test/fixtures/consumers/blueprint/standards.schema.ts, the schema its consumer owner restated), installs into a
 * database of its own, loads and cuts over a release, and reads currentRelease as a builder of attested claims.
 *
 * Every phase is distinct. A phase runs when every phase it needs passed. Otherwise it is "not reached", naming the
 * failed phase it needed. A phase that runs either passes or fails with its exact error (its command's own output),
 * never a skip. Each phase's full output is in the run directory's logs/<phase>.log. The verdicts go to
 * <status directory>/status.txt, and to status-<commit>.txt beside it. The run exits 0 when every phase passed, else 1,
 * and writes its verdict last, to <run directory>/verdict: "pass" when every phase passed, "fail" otherwise, then the
 * count; scripts/e2e.sh answers by that file alone.
 */

import { DevtoolFailure } from "@bjornpagen/devtools/devtool"
import { runDevtool } from "@bjornpagen/devtools/run"
import {
	Array as Arr,
	Cause,
	Config,
	Console,
	Deferred,
	Effect,
	FileSystem,
	Path,
	String as Str
} from "effect"
import { blueprintPhases } from "#test/e2e/blueprint.ts"
import {
	basePhases,
	exec,
	fail,
	oneLine,
	type Phase,
	repository,
	type Run
} from "#test/e2e/harness.ts"
import { shopPhases } from "#test/e2e/shop.ts"

/** A phase's verdict: passed with what it observed, failed with its exact error, or never run for a failed need. */
type Outcome =
	| { readonly tag: "Passed"; readonly detail: string }
	| { readonly tag: "Failed"; readonly detail: string }
	| { readonly tag: "NotReached"; readonly need: string }

/** Every phase of a run, in the order it reports: the base, then each consumer's table. */
const phasesOf = (run: Run): ReadonlyArray<Phase> => [
	...basePhases(run),
	...shopPhases(run),
	...blueprintPhases(run)
]

/**
 * The phase table's own fault, before any phase runs: a name twice, or a need that names no earlier phase. A phase
 * may need only what ran before it, so a need is never silently unmet.
 */
const tableFault = (phases: ReadonlyArray<Phase>): string | undefined => {
	const seen = new Set<string>()
	for (const phase of phases) {
		if (seen.has(phase.name)) {
			return `the phase ${phase.name} is declared twice`
		}
		const unknown = Arr.filter(phase.needs, (n) => !seen.has(n))
		if (Arr.isArrayNonEmpty(unknown)) {
			return `the phase ${phase.name} needs ${Arr.join(unknown, ", ")}, no earlier phase`
		}
		seen.add(phase.name)
	}
	return undefined
}
/** A verdict's status line. */
const statusLine = (phase: Phase, outcome: Outcome): string => {
	const name = phase.name
	switch (outcome.tag) {
		case "Passed":
			return `PASS        ${name}  ${outcome.detail}`
		case "Failed":
			return `${phase.setup ? "SETUP-FAIL " : "FAIL       "} ${name}  ${outcome.detail}`
		case "NotReached":
			return `NOT-REACHED ${name}  needs ${outcome.need}, which did not pass`
	}
}

const main = Effect.gen(function* () {
	const fs = yield* FileSystem.FileSystem
	const path = yield* Path.Path
	const [dirArg, statusArg, ...rest] = yield* Effect.sync((): ReadonlyArray<string> =>
		process.argv.slice(2)
	)
	if (dirArg === undefined || statusArg === undefined || Arr.isArrayNonEmpty(rest)) {
		return yield* fail(
			"Name the run directory and the status directory: node test/e2e/run.ts <run directory> <status directory>"
		)
	}
	const repo = path.resolve(import.meta.dirname, "..", "..")
	const dir = path.resolve(dirArg)
	const statusDir = path.resolve(statusArg)
	const runtime = yield* Config.String("XDG_RUNTIME_DIR")
	const run: Run = {
		repo,
		dir,
		key: path.basename(dir),
		packs: `${dir}/packs`,
		logs: `${dir}/logs`,
		socket: `${runtime}/postgresql`,
		superuser: yield* Config.String("USER"),
		path: yield* Config.String("PATH"),
		home: yield* Config.String("HOME")
	}
	const io = (detail: string) => (e: { readonly message: string }) =>
		DevtoolFailure.make({ detail: `${detail}: ${e.message}` })
	yield* fs
		.remove(dir, { recursive: true, force: true })
		.pipe(Effect.mapError(io(`${dir} could not be emptied`)))
	yield* Effect.forEach([run.packs, run.logs, statusDir], (d) =>
		fs.makeDirectory(d, { recursive: true }).pipe(Effect.mapError(io(`${d} could not be made`)))
	)
	const head = yield* exec(run, "engine-build", repository, "git", ["log", "-1", "--format=%H %s"])
	const commit = Str.slice(0, 12)(head.stdout)
	const phases = phasesOf(run)
	const fault = tableFault(phases)
	if (fault !== undefined) {
		return yield* fail(`the harness's phase table is malformed: ${fault}`)
	}
	const gates = new Map<string, Deferred.Deferred<Outcome>>()
	for (const phase of phases) {
		gates.set(phase.name, yield* Deferred.make<Outcome>())
	}
	const outcomes = new Map<string, Outcome>()
	yield* Effect.forEach(
		phases,
		(phase) =>
			Effect.gen(function* () {
				const needOutcomes = yield* Effect.forEach(
					phase.needs,
					(need) => {
						const gate = gates.get(need)
						return gate === undefined
							? Effect.succeed<readonly [string, Outcome]>([
									need,
									{ tag: "Failed", detail: `missing phase gate ${need}` }
								])
							: Deferred.await(gate).pipe(
									Effect.map((outcome): readonly [string, Outcome] => [need, outcome])
								)
					},
					{ concurrency: "unbounded" }
				)
				const blocked = Arr.findFirst(needOutcomes, ([, o]) => o.tag !== "Passed")
				const outcome: Outcome =
					blocked._tag === "Some"
						? { tag: "NotReached", need: blocked.value[0] }
						: yield* phase.body.pipe(
								Effect.map((detail): Outcome => ({ tag: "Passed", detail })),
								Effect.catchTag("DevtoolFailure", (e) =>
									Effect.succeed<Outcome>({
										tag: "Failed",
										detail: e.detail
									})
								),
								Effect.catchCause((cause) =>
									Effect.succeed<Outcome>({
										tag: "Failed",
										detail: `a defect, not a phase's failure: ${cause.pipe(Cause.pretty, oneLine)}`
									})
								)
							)
				outcomes.set(phase.name, outcome)
				const ownGate = gates.get(phase.name)
				if (ownGate !== undefined) {
					yield* Deferred.succeed(ownGate, outcome)
				}
				yield* Console.log(statusLine(phase, outcome))
			}),
		{ concurrency: "unbounded" }
	)
	const lines = Arr.map(phases, (phase) =>
		statusLine(
			phase,
			outcomes.get(phase.name) ?? { tag: "Failed", detail: "phase produced no outcome" }
		)
	)
	const count = (tag: Outcome["tag"]) =>
		Arr.filter(phases, (p) => outcomes.get(p.name)?.tag === tag).length
	const passed = count("Passed")
	const setupFailed = Arr.filter(
		phases,
		(p) => p.setup && outcomes.get(p.name)?.tag === "Failed"
	).length
	const text = `grizzle e2e of next ${Str.trim(head.stdout)}\nrun directory ${dir}, logs ${run.logs}\n${Arr.join(lines, "\n")}\n${passed} passed, ${count("Failed")} failed (${setupFailed} of them setup), ${count("NotReached")} not reached, of ${phases.length} phases\n`
	yield* fs
		.writeFileString(`${statusDir}/status-${commit}.txt`, text)
		.pipe(Effect.mapError(io("status")))
	yield* fs.writeFileString(`${statusDir}/status.txt`, text).pipe(Effect.mapError(io("status")))
	const allPassed = passed === phases.length
	yield* fs
		.writeFileString(
			`${dir}/verdict`,
			`${allPassed ? "pass" : "fail"} ${passed} of ${phases.length} phases passed\n`
		)
		.pipe(Effect.mapError(io("verdict")))
	return allPassed ? 0 : 1
})

runDevtool(main)
