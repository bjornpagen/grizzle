import { Array as Arr, Console, DateTime, Effect, FileSystem, Option, String as Str } from "effect"
import { corpus, describe, type Entry } from "#oracle/corpus.ts"
import { EntryAwaiting, OracleError, UsageRefused } from "#oracle/errors.ts"
import { type Home, runOf } from "#oracle/home.ts"
import { quoted, shell, step } from "#oracle/process.ts"
import { referenceCommit } from "#oracle/reference.ts"
import { type Side, type StagedConfig, stageConsumer, stageFixture } from "#oracle/stage.ts"
import { compareRuns, compileConfig, type ConfigVerdict, passes } from "#oracle/tier1.ts"
import {
	clusterName,
	compareTwins,
	restoreHistory,
	twinDiffs,
	type TwinVerdict
} from "#oracle/tier2.ts"
import { candidateCommit, grizzleTree, tools } from "#oracle/trees.ts"

/** A run's stamp: the UTC instant it started, to the second, as a path segment, before its process's id. */
const stampNow = DateTime.now.pipe(
	Effect.map(DateTime.formatIso),
	Effect.map(Str.slice(0, 19)),
	Effect.map(Str.replaceAll("-", "")),
	Effect.map(Str.replaceAll(":", ""))
)

/** The reference: main's frozen compiler at its pinned commit, its tree laid out and installed. */
const referenceSide = (home: Home) =>
	Effect.map(grizzleTree(home, referenceCommit), (tree): Side => ({
		role: "reference",
		commit: referenceCommit,
		tree
	}))

/** The candidate: this checkout's HEAD commit, its tree laid out and installed. */
const candidateSide = (home: Home) =>
	Effect.flatMap(candidateCommit(home), (commit) =>
		Effect.map(grizzleTree(home, commit), (tree): Side => ({ role: "candidate", commit, tree }))
	)

const entryNamed = (name: string) => {
	const found = Arr.findFirst(corpus, (entry) => entry.name === name)
	return found._tag === "Some"
		? Effect.succeed(found.value)
		: Effect.fail(
				new OracleError({
					reason: new UsageRefused({
						detail: `no corpus entry ${name}: ${Arr.join(
							Arr.map(corpus, (entry) => entry.name),
							", "
						)}`
					})
				})
			)
}

/** Every configuration of an entry staged for a side, in the run's directory. */
const stageEntry = Effect.fn("stageEntry")(function* (
	home: Home,
	run: string,
	side: Side,
	entry: Entry,
	referenceTree: string
) {
	const source = entry.source
	switch (source.kind) {
		case "fixture":
			return yield* stageFixture(run, side, entry.name, source, referenceTree)
		case "consumer": {
			const scripts = yield* tools(home)
			return yield* stageConsumer(home, run, side, source, scripts)
		}
		case "handover":
			return yield* new OracleError({
				reason: new EntryAwaiting({ entry: entry.name, awaiting: source.awaiting })
			})
	}
})

/** Both sides' staged configurations of an entry, for a run. */
const stageBoth = Effect.fn("stageBoth")(function* (home: Home, run: string, entry: Entry) {
	const fs = yield* FileSystem.FileSystem
	yield* fs.makeDirectory(run, { recursive: true })
	const reference = yield* referenceSide(home)
	const candidate = yield* candidateSide(home)
	const [r, c] = yield* Effect.all(
		[
			stageEntry(home, run, reference, entry, reference.tree),
			stageEntry(home, run, candidate, entry, reference.tree)
		],
		{ concurrency: 2 }
	)
	return { reference, candidate, r, c }
})

const flag = (differs: boolean, what: string): ReadonlyArray<string> => (differs ? [what] : [])

/** A tier-1 verdict's line: PASS, or DIFF and what differs. */
const tier1Line = (verdict: ConfigVerdict): string => {
	if (verdict.kind === "oneSided") {
		return `DIFF ${verdict.label}: only the ${verdict.side} holds this configuration`
	}
	if (passes(verdict)) {
		return `PASS ${verdict.label}`
	}
	const fresh = verdict.fresh
	const parts = [
		...verdict.failed,
		...flag(fresh.command.status, "fresh generate's status"),
		...flag(fresh.command.stdout, "fresh generate's stdout"),
		...Arr.map(fresh.tree.differ, (path) => `fresh ${path} differs`),
		...Arr.map(fresh.tree.onlyReference, (path) => `fresh ${path} only the reference's`),
		...Arr.map(fresh.tree.onlyCandidate, (path) => `fresh ${path} only the candidate's`)
	]
	return `DIFF ${verdict.label}: ${Arr.join([...parts, ...historyParts(verdict.history)], "; ")}`
}

/** What differs in a configuration's committed history between the sides. */
const historyParts = (
	history: Extract<ConfigVerdict, { readonly kind: "compared" }>["history"]
): ReadonlyArray<string> => {
	switch (history.kind) {
		case "none":
			return []
		case "oneSided":
			return ["only one side found a committed history"]
		case "committed":
			return [
				...flag(history.check.status, "check's status"),
				...flag(history.check.stdout, "check's stdout"),
				...flag(history.generate.status, "history generate's status"),
				...flag(history.generate.stdout, "history generate's stdout"),
				...Arr.map(history.tree.differ, (path) => `history ${path} differs`),
				...Arr.map(history.tree.onlyReference, (path) => `history ${path} only the reference's`),
				...Arr.map(history.tree.onlyCandidate, (path) => `history ${path} only the candidate's`)
			]
	}
}

/**
 * Writes a run's report, `report.txt` in its directory (its header, a line a configuration naming everything that
 * differs, the verdict), beside the outputs it compared, and prints it; whether every configuration passed.
 */
const report = Effect.fn("report")(function* (
	run: string,
	header: ReadonlyArray<string>,
	lines: ReadonlyArray<string>,
	passed: boolean
) {
	const fs = yield* FileSystem.FileSystem
	const summary = Arr.join(
		[...header, ...lines, passed ? "verdict: PASS" : "verdict: DIFF", `report: ${run}/report.txt`],
		"\n"
	)
	yield* fs.writeFileString(`${run}/report.txt`, `${summary}\n`)
	yield* Console.log(summary)
	return passed
})

/** Tier 1 of one entry: both sides staged and every configuration compiled, fresh and over its history, compared. */
const tier1 = Effect.fn("tier1")(function* (home: Home, stamp: string, entry: Entry) {
	const run = runOf(home, stamp, "tier1", entry.name)
	const staged = yield* stageBoth(home, run, entry)
	const [r, c] = yield* Effect.all(
		[
			Effect.forEach(staged.r, (config) => compileConfig(run, staged.reference, config)),
			Effect.forEach(staged.c, (config) => compileConfig(run, staged.candidate, config))
		],
		{ concurrency: 2 }
	)
	const verdicts = yield* compareRuns(r, c)
	return yield* report(
		run,
		[
			`tier1 ${entry.name}: reference ${staged.reference.commit}, candidate ${staged.candidate.commit}`
		],
		Arr.map(verdicts, tier1Line),
		verdicts.length > 0 && Arr.every(verdicts, passes)
	)
})

/**
 * A side's twin cluster, held for the scope: a unit of grizzle's slice runs pg-held over a holder that marks the
 * cluster up and waits; when the scope closes, however it closes, the unit is stopped, which ends the hold and stops
 * the cluster, and the cluster's data directory is removed, so no twin outlives its run.
 */
const holdCluster = (home: Home, run: string, cluster: string) =>
	Effect.acquireRelease(
		Effect.andThen(
			step(
				`hold ${cluster}`,
				"systemd-run",
				[
					"--user",
					"--quiet",
					"--collect",
					"--slice=grizzle.slice",
					"-u",
					cluster,
					`--working-directory=${run}`,
					"--",
					`${home.user}/.local/libexec/metis-box/pg-held`,
					cluster,
					"--",
					"/bin/bash",
					"-c",
					`echo up > ${quoted(`${run}/${cluster}.up`)} && exec sleep infinity`
				],
				{ cwd: run, env: {} }
			),
			shell(
				`wait for ${cluster}`,
				`until [ -e ${quoted(`${run}/${cluster}.up`)} ]; do
	systemctl --user is-active -q ${quoted(cluster)} || { echo "${cluster} ended before its cluster came up" >&2; exit 1; }
	inotifywait -q -q -t 5 -e create ${quoted(run)} || true
done`,
				{ cwd: run, env: {} }
			)
		),
		() =>
			Effect.ignore(
				shell(
					`release ${cluster}`,
					`systemctl --user stop ${quoted(cluster)} || true
rm -rf ${quoted(`${home.user}/.local/var/postgres/${cluster}`)}`,
					{ cwd: run, env: {} }
				)
			)
	)

/** A tier-2 outcome's line. */
const tier2Line = (outcome: TwinOutcome): string => {
	if (outcome.kind === "oneSided") {
		return `DIFF ${outcome.label}: only the ${outcome.side} holds this configuration`
	}
	const diffs = twinDiffs(outcome.verdict)
	return diffs.length === 0
		? `PASS ${outcome.verdict.label}`
		: `DIFF ${outcome.verdict.label}: ${Arr.join(diffs, "; ")}`
}

/** A configuration's tier-2 outcome: its twins compared, or held by one side alone. */
type TwinOutcome =
	| { readonly kind: "compared"; readonly verdict: TwinVerdict }
	| { readonly kind: "oneSided"; readonly label: string; readonly side: Side["role"] }

const twinOutcomePasses = (outcome: TwinOutcome): boolean =>
	outcome.kind === "compared" && twinDiffs(outcome.verdict).length === 0

/**
 * Tier 2 of one entry: both sides staged and compiled as tier 1 compiles them, each configuration's committed history
 * restored where it has one (else each side's own fresh draft stands), then, a configuration at a time, a twin cluster
 * of each side's held and the twins compared.
 */
const tier2 = Effect.fn("tier2")(function* (
	home: Home,
	account: string,
	stamp: string,
	entry: Entry
) {
	const run = runOf(home, stamp, "tier2", entry.name)
	const staged = yield* stageBoth(home, run, entry)
	const compiled = (side: Side, configs: ReadonlyArray<StagedConfig>) =>
		Effect.forEach(configs, (config) =>
			Effect.flatMap(compileConfig(run, side, config), (ran) =>
				Effect.as(restoreHistory(config, ran.out), { config, out: ran.out })
			)
		)
	const outR = yield* compiled(staged.reference, staged.r)
	const outC = yield* compiled(staged.candidate, staged.c)
	const outcomes = yield* Effect.forEach(outR, (reference, index) =>
		Effect.scoped(
			Effect.gen(function* () {
				const found = Arr.findFirst(outC, (c) => c.config.label === reference.config.label)
				if (Option.isNone(found)) {
					const oneSided: TwinOutcome = {
						kind: "oneSided",
						label: reference.config.label,
						side: "reference"
					}
					return oneSided
				}
				const candidate = found.value
				const referenceCluster = clusterName(stamp, entry.name, index, "reference")
				const candidateCluster = clusterName(stamp, entry.name, index, "candidate")
				yield* holdCluster(home, run, referenceCluster)
				yield* holdCluster(home, run, candidateCluster)
				const verdict = yield* compareTwins(
					home,
					account,
					run,
					{ config: reference.config, cluster: referenceCluster, out: reference.out },
					{ config: candidate.config, cluster: candidateCluster, out: candidate.out }
				)
				const compared: TwinOutcome = { kind: "compared", verdict }
				return compared
			})
		)
	)
	const candidateOnly = Arr.flatMap(staged.c, (config): ReadonlyArray<TwinOutcome> =>
		Arr.some(staged.r, (r) => r.label === config.label)
			? []
			: [{ kind: "oneSided", label: config.label, side: "candidate" }]
	)
	const all = [...outcomes, ...candidateOnly]
	return yield* report(
		run,
		[
			`tier2 ${entry.name}: reference ${staged.reference.commit}, candidate ${staged.candidate.commit}`
		],
		Arr.map(all, tier2Line),
		all.length > 0 && Arr.every(all, twinOutcomePasses)
	)
})

/** The entries a command names: one by its name, or `all`, every entry whose inputs the oracle holds. */
const entriesOf = (name: string): Effect.Effect<ReadonlyArray<Entry>, OracleError> =>
	name === "all"
		? Effect.succeed(Arr.filter(corpus, (entry) => entry.source.kind !== "handover"))
		: Effect.map(entryNamed(name), Arr.of)

/** Runs a tier over the entries a command names: whether every one passed. */
const overEntries = <E, R>(name: string, each: (entry: Entry) => Effect.Effect<boolean, E, R>) =>
	Effect.flatMap(entriesOf(name), (entries) =>
		Effect.map(Effect.forEach(entries, each), (passed) => Arr.every(passed, (p) => p))
	)

/** A command the oracle's command line names. */
type Command =
	| { readonly kind: "corpus" }
	| { readonly kind: "tree"; readonly side: Side["role"] }
	| { readonly kind: "tier1" | "tier2"; readonly entries: string }

/** Reads a command line: a command and its operand, nothing more. */
const parseCommand = (args: ReadonlyArray<string>): Effect.Effect<Command, OracleError> => {
	const [command, operand] = args
	if (args.length === 1 && command === "corpus") {
		return Effect.succeed({ kind: "corpus" })
	}
	if (
		args.length === 2 &&
		command === "tree" &&
		(operand === "reference" || operand === "candidate")
	) {
		return Effect.succeed({ kind: "tree", side: operand })
	}
	if (args.length === 2 && (command === "tier1" || command === "tier2") && operand !== undefined) {
		return Effect.succeed({ kind: command, entries: operand })
	}
	return Effect.fail(
		new OracleError({
			reason: new UsageRefused({ detail: `not an oracle command: ${Arr.join(args, " ")}` })
		})
	)
}

/** The oracle's command line: its arguments, and the exit status it ends with. */
export const oracle = Effect.fn("oracle")(function* (
	home: Home,
	account: string,
	args: ReadonlyArray<string>
) {
	const command = yield* parseCommand(args)
	const fs = yield* FileSystem.FileSystem
	yield* fs.makeDirectory(home.root, { recursive: true })
	const stamp = `${yield* stampNow}-${String(home.pid)}`
	switch (command.kind) {
		case "corpus":
			yield* Console.log(Arr.join(Arr.map(corpus, describe), "\n"))
			return 0
		case "tree": {
			const side =
				command.side === "reference" ? yield* referenceSide(home) : yield* candidateSide(home)
			yield* Console.log(side.tree)
			return 0
		}
		case "tier1":
			return (yield* overEntries(command.entries, (entry) => tier1(home, stamp, entry))) ? 0 : 1
		case "tier2":
			return (yield* overEntries(command.entries, (entry) => tier2(home, account, stamp, entry)))
				? 0
				: 1
	}
})
