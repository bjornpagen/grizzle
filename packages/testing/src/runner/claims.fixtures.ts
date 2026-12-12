import { regex } from "arkregex"
import {
	Array as Arr,
	Deferred,
	Effect,
	Fiber,
	Option,
	Order,
	Record as Rec,
	Stream,
	String as Str
} from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import { element, finite } from "#gen.ts"
import { waitingOn } from "#live.ts"
import { consumerIn, type Layout, manifestOf, ran } from "#runner/consumer.fixtures.ts"
import { REUSE_PLAIN_IMPORT_BUDGET, REUSE_PLAIN_RUN_BUDGET } from "#runner/reuse.fixtures.ts"

/**
 * What the sharing property (claims.test.ts) runs: a consumer package holding the library as a workspace link, in a
 * git repository with its lockfile, so its verdicts are keyed, whose one property `toolchain-test run` runs in two runs
 * started at once in the one checkout, at one key. The first case its check runs, in whichever run, makes
 * test/started (exclusively, so only one case of all makes it) and holds until the case releases it (releasedIn); the case releases it
 * the release once either run says it waits on a concurrent run's claim, or once either run ends. Its property either
 * passes or fails.
 */

/** Whether the consumer's property passes. */
const OUTCOMES = ["passes", "fails"] as const

type Outcome = (typeof OUTCOMES)[number]

/** Both outcomes, drawn whole: a finite space, which the property exhausts. */
export const sharedOutcomes = finite((source): Outcome => source.draw(element(OUTCOMES)))

/** The consumer's layout: the library linked, in a git repository with its lockfile, as reuse.fixtures.ts's. */
const layout: Layout = { library: "link", git: true, lockfile: true, typescript: true }

/** The remote the consumer names, so its verdicts are its own repository's. */
const REMOTE = "https://consumer.invalid/claims.git"

/** The plain runner config, its budgets the reuse property's plain consumer's (reuse.fixtures.ts), whose module imports alike. */
const CONFIG = `import { defineRunner, noMutation } from "@bjornpagen/testing/runner"\nimport { Layer } from "effect"\n\nexport default defineRunner({ budget: { run: ${String(REUSE_PLAIN_RUN_BUDGET)}, modules: ${String(REUSE_PLAIN_IMPORT_BUDGET)} }, include: ["test/*.test.ts"], smallStack: [], conditions: [], environment: [], layer: Layer.empty, mutation: noMutation })\n`

/**
 * The consumer's property, passing or failing as `outcome` says: the first case of all (the one that makes started,
 * exclusively, writing its worker's process id there) holds until its worker is sent SIGUSR2 (releasedIn). It waits on
 * a signal, never on a file or a socket, so it reads nothing that changes while it runs and observes nothing past its
 * key: a pass it keeps answers for its key.
 */
const moduleOf = (outcome: Outcome): string =>
	`import { writeFileSync } from "node:fs"\nimport { Effect } from "effect"\nimport { int } from "@bjornpagen/testing/gen"\nimport { property } from "@bjornpagen/testing/property"\n\nconst at = (name: string) => new URL(\`./\${name}\`, import.meta.url)\n\nconst heldIfFirst = Effect.callback<void>((resume) => {\n\tconst go = () => resume(Effect.void)\n\tprocess.once("SIGUSR2", go)\n\ttry {\n\t\twriteFileSync(at("started"), String(process.pid), { flag: "wx" })\n\t} catch {\n\t\tprocess.removeListener("SIGUSR2", go)\n\t\tresume(Effect.void)\n\t}\n})\n\nexport const shared = property.explore(int(0, 9), {\n\tneeds: {},\n\tsituations: [],\n\tcheck: () => (n) =>\n\t\theldIfFirst.pipe(Effect.andThen(${outcome === "passes" ? "n >= 0" : "n < 0"} ? Effect.void : Effect.die("it fails"))),\n\toracle: { kind: "specification", name: "${outcome === "passes" ? "never fails" : "always fails"}" },\n\tkept: [],\n\tkills: []\n})\n`

/** Once `file` exists: watched for (inotify), never polled. */
const createdAt = (file: string): Effect.Effect<void> =>
	Effect.callback<void>((resume) => {
		const fs = process.getBuiltinModule("node:fs")
		const path = process.getBuiltinModule("node:path")
		const watcher = fs.watch(path.dirname(file), () => {
			if (fs.existsSync(file)) {
				watcher.close()
				resume(Effect.void)
			}
		})
		if (fs.existsSync(file)) {
			watcher.close()
			resume(Effect.void)
		}
		return Effect.sync(() => watcher.close())
	})

/**
 * The release of the consumer at `consumer`'s holding case (moduleOf): once the case has begun (test/started is
 * there), its worker, whose process id started holds, is sent SIGUSR2; a worker already gone holds nothing.
 */
const releasedIn = (consumer: string): Effect.Effect<void> =>
	Effect.andThen(
		createdAt(`${consumer}/test/started`),
		Effect.sync(() => {
			const pid = Number(
				process.getBuiltinModule("node:fs").readFileSync(`${consumer}/test/started`, "utf8")
			)
			try {
				process.kill(pid, "SIGUSR2")
			} catch {
				return
			}
		})
	)

/** The summary line a run ends on: `<n> properties: <c> cached, <r> run (...)`. */
const SUMMARY = regex("([0-9]+) propert(?:y|ies): ([0-9]+) cached, ([0-9]+) run")

/**
 * How one run went: whether it passed, how many properties it answered cached and ran, and how many times it said it
 * waited on a concurrent run's claim.
 */
type Run = Readonly<{ passed: boolean; cached: number; ran: number; waited: number }>

/** How the two runs went: each run's (Run), the one that did not wait first. */
type Shared = Readonly<{ runs: ReadonlyArray<Option.Option<Run>> }>

/** The line a run says when it waits on a concurrent run's claim (runner/cli.ts admittedBy). */
const WAITING = ": WAITING: "

/**
 * `toolchain-test run` of the `selected` properties (every one where it names none) in the consumer at `directory`, as
 * reuse.fixtures.ts unitIn runs it (a unit of its own, git looking no higher, the case's cache and states homes), on
 * `workers` workers (a worker for every two cores of its CPU allowance), its standard output read as it goes: each
 * line is `heard`, and `ended` is completed when it ends; the run gives its exit code and its output.
 */
const runStreamed = (
	directory: string,
	env: Readonly<Record<string, string>>,
	workers: number,
	selected: ReadonlyArray<string>,
	heard: (line: string) => Effect.Effect<void>,
	ended: Deferred.Deferred<void>
) =>
	Effect.scoped(
		Effect.gen(function* () {
			const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
			const handle = yield* spawner.spawn(
				ChildProcess.make(
					"systemd-run",
					[
						"--user",
						"--quiet",
						"--wait",
						"--pipe",
						"--collect",
						`--working-directory=${directory}`,
						...Arr.flatMap(
							Rec.toEntries({
								...env,
								GIT_CEILING_DIRECTORIES: Arr.join(Arr.initNonEmpty(Str.split("/")(directory)), "/"),
								TOOLCHAIN_CPU_ALLOWANCE: String(2 * workers)
							}),
							([name, value]) => ["-E", `${name}=${value}`]
						),
						"--",
						process.execPath,
						"--disable-warning=ExperimentalWarning",
						"vendor/testing/src/runner/cli-entry.ts",
						"run",
						...selected
					],
					{ cwd: directory, stdin: "ignore" }
				)
			)
			const lines: Array<string> = []
			yield* handle.stdout.pipe(
				Stream.decodeText,
				Stream.splitLines,
				Stream.runForEach((line) =>
					Effect.sync(() => lines.push(line)).pipe(Effect.andThen(heard(line)))
				)
			)
			const exitCode = yield* handle.exitCode
			yield* Deferred.succeed(ended, undefined)
			return { exitCode, stdout: Arr.join(lines, "\n") }
		})
	).pipe(waitingOn("a consumer's run in a unit of its own"))

/** How a run went, off its exit code and output (Run), none where it printed no summary. */
const runOf = ({ exitCode, stdout }: Readonly<{ exitCode: number; stdout: string }>) =>
	Option.map(Option.fromNullishOr(SUMMARY.exec(stdout)), (found): Run => ({
		passed: exitCode === 0,
		cached: Number(found[2]),
		ran: Number(found[3]),
		waited: Arr.filter(Str.split("\n")(stdout), Str.includes(WAITING)).length
	}))

/**
 * Writes the consumer for `outcome` into `directory` from the checkout whose testing package is at `library`
 * (Checkout.dir, so a kill's mutant is in it), starts two runs of it at once, gives the release once either says it
 * waits or either ends, and gives how both went (Shared).
 */
export const sharedOf = (directory: string, library: string, outcome: Outcome) =>
	Effect.gen(function* () {
		const env = { XDG_CACHE_HOME: `${directory}/cache`, XDG_STATE_HOME: `${directory}/state` }
		const consumer = `${directory}/consumer`
		yield* consumerIn(consumer, layout, library, [
			["package.json", manifestOf(layout)],
			["test.config.ts", CONFIG],
			["test/shared.test.ts", moduleOf(outcome)]
		])
		yield* ran(consumer, "git", ["remote", "add", "origin", REMOTE], {})
		const said = yield* Deferred.make<void>()
		const waits = (line: string) =>
			Str.includes(WAITING)(line) ? Deferred.succeed(said, undefined) : Effect.void
		const both = yield* Effect.forkChild(
			Effect.all(
				[
					runStreamed(consumer, env, 1, [], waits, said),
					runStreamed(consumer, env, 1, [], waits, said)
				],
				{ concurrency: "unbounded" }
			)
		)
		yield* Deferred.await(said)
		yield* releasedIn(consumer)
		const [first, second] = yield* Fiber.join(both)
		const shared: Shared = {
			runs: Arr.sort(
				[runOf(first), runOf(second)],
				Order.mapInput(Order.Number, (run: Option.Option<Run>) =>
					Option.match(run, { onNone: () => 2, onSome: (one) => (one.waited > 0 ? 1 : 0) })
				)
			)
		}
		return shared
	})

/**
 * How the two runs must go, by the specification. A passing property: exactly one run ran its search to its end, the
 * one that claimed its key, and passed; the other said once that it waited on that claim (its own search stopped where
 * it had begun, no more than its first unit sent), then answered the property from the pass the first kept. A failing
 * property: the run that claimed its key ran it and failed; the other waited once, found no pass at the key once the
 * claim was released, and ran it itself in its next round, failing too: both ran it.
 */
export const expectedSharedOf = (outcome: Outcome): Shared => {
	switch (outcome) {
		case "passes":
			return {
				runs: [
					Option.some({ passed: true, cached: 0, ran: 1, waited: 0 }),
					Option.some({ passed: true, cached: 1, ran: 0, waited: 1 })
				]
			}
		case "fails":
			return {
				runs: [
					Option.some({ passed: false, cached: 0, ran: 1, waited: 0 }),
					Option.some({ passed: false, cached: 0, ran: 1, waited: 1 })
				]
			}
	}
}

/**
 * What the claim-span property (claims.test.ts) runs: a consumer, as the sharing property's, of two properties, `held`,
 * whose first case holds until the case releases it, and `quick`, which passes or fails at once as the case's outcome
 * says. The long run runs both, on two workers, so the held case holding one leaves the other to quick; the short run
 * runs quick alone on as many, its workers' environment the long run's, so its key for quick is the long run's; it is
 * started once the long run says quick's verdict, and the release is given once the short run says it waits on a
 * concurrent run's claim, or once it ends.
 */
const heldModule = moduleOf("passes")

/** The quick property: every case passes, or fails, at once. */
const quickModuleOf = (outcome: Outcome): string =>
	`import { Effect } from "effect"\nimport { int } from "@bjornpagen/testing/gen"\nimport { property } from "@bjornpagen/testing/property"\n\nexport const quick = property.explore(int(0, 9), {\n\tneeds: {},\n\tsituations: [],\n\tcheck: () => (n) => (${outcome === "passes" ? "n >= 0" : "n < 0"} ? Effect.void : Effect.die("it fails")),\n\toracle: { kind: "specification", name: "${outcome === "passes" ? "never fails" : "always fails"}" },\n\tkept: [],\n\tkills: []\n})\n`

/**
 * Whether `line` is the long run's verdict line for quick (run.ts runPackage: its label, its verdict and its timeline,
 * report.ts lineOf), never a line it says while it searches (a shrinking failure's smallest case so far).
 */
const saysQuicksVerdict = (line: string): boolean =>
	Str.startsWith("test/quick.test.ts#quick: ")(line) && Str.includes("; queued ")(line)

/**
 * How the long run and the short run went (Run). The release is given only once the short run says it waits or ends,
 * so a short run that waited on nothing ended while the long run's held property still held its claim.
 */
type Spanned = Readonly<{ long: Option.Option<Run>; short: Option.Option<Run> }>

/**
 * Writes the two-property consumer for `outcome` into `directory` from the checkout whose testing package is at
 * `library`, starts the long run of both properties, starts the short run of quick alone once the long run says quick's
 * verdict, gives the release once the short run says it waits or ends, and gives how both went (Spanned).
 */
export const spannedOf = (directory: string, library: string, outcome: Outcome) =>
	Effect.gen(function* () {
		const env = { XDG_CACHE_HOME: `${directory}/cache`, XDG_STATE_HOME: `${directory}/state` }
		const consumer = `${directory}/consumer`
		yield* consumerIn(consumer, layout, library, [
			["package.json", manifestOf(layout)],
			["test.config.ts", CONFIG],
			["test/held.test.ts", heldModule],
			["test/quick.test.ts", quickModuleOf(outcome)]
		])
		yield* ran(consumer, "git", ["remote", "add", "origin", REMOTE], {})
		const quickSaid = yield* Deferred.make<void>()
		const longEnded = yield* Deferred.make<void>()
		const long = yield* Effect.forkChild(
			runStreamed(
				consumer,
				env,
				2,
				[],
				(line) => (saysQuicksVerdict(line) ? Deferred.succeed(quickSaid, undefined) : Effect.void),
				longEnded
			)
		)
		yield* Deferred.await(quickSaid)
		const heard = yield* Deferred.make<void>()
		const short = yield* Effect.forkChild(
			runStreamed(
				consumer,
				env,
				2,
				["test/quick.test.ts"],
				(line) => (Str.includes(WAITING)(line) ? Deferred.succeed(heard, undefined) : Effect.void),
				heard
			)
		)
		yield* Deferred.await(heard)
		yield* releasedIn(consumer)
		const shortRun = yield* Fiber.join(short)
		const longRun = yield* Fiber.join(long)
		const spanned: Spanned = { long: runOf(longRun), short: runOf(shortRun) }
		return spanned
	})

/**
 * How the two runs must go, by the specification. The long run ran both properties, passing exactly where quick passes.
 * The short run, started once the long run said quick's verdict, which a keyed run says only once that verdict is kept
 * and its claim released, waited on nothing, ending while the long run's held property still held its own claim: where
 * quick passes it answered quick from the long run's pass, running nothing; where quick fails, a failure keeps no pass,
 * so it claimed quick's key, free since the long run's quick ended, and ran it itself, failing too.
 */
export const expectedSpannedOf = (outcome: Outcome): Spanned => {
	switch (outcome) {
		case "passes":
			return {
				long: Option.some({ passed: true, cached: 0, ran: 2, waited: 0 }),
				short: Option.some({ passed: true, cached: 1, ran: 0, waited: 0 })
			}
		case "fails":
			return {
				long: Option.some({ passed: false, cached: 0, ran: 2, waited: 0 }),
				short: Option.some({ passed: false, cached: 0, ran: 1, waited: 0 })
			}
	}
}

/** The queued-claim property's one case, the consumer it writes: a finite space of one, which the property exhausts. */
export const queuedOnce = finite((source) => source.draw(element(["once"] as const)))

/**
 * How a run went as the queued-claim property reads it: whether it passed, how many times it said it waited on a
 * concurrent run's claim, and how many properties it settled, run or answered cached alike.
 */
type Settled = Readonly<{ passed: boolean; waited: number; settled: number }>

/** How the long run and the short run of the queued-claim property went (Settled). */
type Queued = Readonly<{ long: Option.Option<Settled>; short: Option.Option<Settled> }>

/** A run as the queued-claim property reads it (Settled). */
const settledOf = (run: Option.Option<Run>): Option.Option<Settled> =>
	Option.map(run, (one) => ({
		passed: one.passed,
		waited: one.waited,
		settled: one.cached + one.ran
	}))

/**
 * What the queued-claim property (claims.test.ts) runs: the two-property consumer of the claim-span property, quick
 * passing, whose long run runs both on one worker, so while held's first case holds that worker, quick's search waits in
 * the long run's queue; once held's case has begun (test/started), the short run runs quick alone on as many workers;
 * the release is given once the short run says it waits on a concurrent run's claim, or once it ends. It gives how
 * both went (Queued).
 */
export const queuedOf = (directory: string, library: string) =>
	Effect.gen(function* () {
		const env = { XDG_CACHE_HOME: `${directory}/cache`, XDG_STATE_HOME: `${directory}/state` }
		const consumer = `${directory}/consumer`
		yield* consumerIn(consumer, layout, library, [
			["package.json", manifestOf(layout)],
			["test.config.ts", CONFIG],
			["test/held.test.ts", heldModule],
			["test/quick.test.ts", quickModuleOf("passes")]
		])
		yield* ran(consumer, "git", ["remote", "add", "origin", REMOTE], {})
		const longEnded = yield* Deferred.make<void>()
		const long = yield* Effect.forkChild(
			runStreamed(consumer, env, 1, [], () => Effect.void, longEnded)
		)
		yield* createdAt(`${consumer}/test/started`)
		const heard = yield* Deferred.make<void>()
		const short = yield* Effect.forkChild(
			runStreamed(
				consumer,
				env,
				1,
				["test/quick.test.ts"],
				(line) => (Str.includes(WAITING)(line) ? Deferred.succeed(heard, undefined) : Effect.void),
				heard
			)
		)
		yield* Deferred.await(heard)
		yield* releasedIn(consumer)
		const shortRun = yield* Fiber.join(short)
		const longRun = yield* Fiber.join(long)
		const queued: Queued = { long: settledOf(runOf(longRun)), short: settledOf(runOf(shortRun)) }
		return queued
	})

/**
 * How the two runs must go, by the specification: a search waiting in its run's queue holds no claim, so the short run
 * waited on nothing and settled quick, by its own search or from a pass the long run kept, while the long run's held
 * case still held its one worker; the long run passed, settling both, and waited on nothing either, quick's search
 * claiming its key only once a unit of it reached the worker, by then free.
 */
export const expectedQueued: Queued = {
	long: Option.some({ passed: true, waited: 0, settled: 2 }),
	short: Option.some({ passed: true, waited: 0, settled: 1 })
}
