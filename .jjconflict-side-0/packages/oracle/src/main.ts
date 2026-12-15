import {
	Array as Arr,
	Clock,
	Console,
	DateTime,
	Effect,
	FileSystem,
	Option,
	String as Str
} from "effect"
import { chainRun, type Link } from "#oracle/chain.ts"
import { candidateCommit, grizzleCheckout, tools } from "#oracle/checkouts.ts"
import { type Chain, corpus, describe, type Entry } from "#oracle/corpus.ts"
import { clusterName, holdCluster } from "#oracle/databases.ts"
import { EntryAwaiting, OracleError, RunBroken, UsageRefused } from "#oracle/errors.ts"
import { type Home, runOf } from "#oracle/home.ts"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import { prepareImported } from "#oracle/import/candidate.ts"
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import { prepareImported } from "#oracle/import/candidate.ts"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import { prepareImported } from "#oracle/import/candidate.ts"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import { prepareImported } from "#oracle/import/candidate.ts"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import { auditDriver, auditSection, importConfig } from "#oracle/import/run.ts"
import { isObject, parseJson } from "#oracle/json.ts"
import {
	type Side,
	type PreparedConfig,
	sideOf,
	prepareConsumer,
	prepareFixture,
	prepareGenerated
} from "#oracle/prepare.ts"
import { referenceCommit } from "#oracle/reference.ts"
import {
	type CandidateOutcome,
	candidateOutcomeOf,
	type Counted,
	exitStatusOf,
	report,
	runKindOf
} from "#oracle/report.ts"
import {
	commandsOf,
	compareRuns,
	compileConfig,
	type ConfigRun,
	type ConfigVerdict
} from "#oracle/tier1.ts"
import {
	crossVerified,
	openPair,
	plansAsserted,
	restoreHistory,
	workloadRun
} from "#oracle/tier2.ts"

/** A run's stamp: the UTC timestamp it started, to the second, as a path segment, before its process's id. */
const stampNow = DateTime.now.pipe(
	Effect.map(DateTime.formatIso),
	Effect.map(Str.slice(0, 19)),
	Effect.map(Str.replaceAll("-", "")),
	Effect.map(Str.replaceAll(":", ""))
)

/** The reference: main's frozen compiler at its pinned commit, its checkout laid out and installed. */
const referenceSide = (home: Home) =>
	Effect.flatMap(grizzleCheckout(home, referenceCommit), (checkout) =>
		sideOf("reference", referenceCommit, checkout)
	)

/** The candidate: the commit a revision names, its checkout laid out and installed. */
const candidateSide = (home: Home, revision: string) =>
	Effect.flatMap(candidateCommit(home, revision), (commit) =>
		Effect.flatMap(grizzleCheckout(home, commit), (checkout) =>
			sideOf("candidate", commit, checkout)
		)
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

/** Every configuration of an entry prepared for a side, in the run's directory. */
const prepareEntry = Effect.fn("prepareEntry")(function* (
	home: Home,
	run: string,
	side: Side,
	entry: Entry,
	referenceCheckout: string
) {
	const source = entry.source
	switch (source.kind) {
		case "fixture":
			return yield* prepareFixture(run, side, entry.name, source, referenceCheckout)
		case "consumer": {
			const scripts = yield* tools(home)
			return yield* prepareConsumer(home, run, side, source, scripts)
		}
		case "chain": {
			const scripts = yield* tools(home)
			const last = Arr.lastNonEmpty(source.links)
			return yield* prepareConsumer(
				home,
				run,
				side,
				{ kind: "consumer", consumer: source.consumer, commit: last.consumer },
				scripts
			)
		}
		case "generated":
			return yield* prepareGenerated(run, side, entry.name, source)
		case "handover":
			return yield* new OracleError({
				reason: new EntryAwaiting({ entry: entry.name, awaiting: source.awaiting })
			})
	}
})

/** The two sides of a run. */
interface Sides {
	readonly reference: Side
	readonly candidate: Side
}

/** Both sides' prepared configurations of an entry, for a run. */
const prepareBoth = Effect.fn("prepareBoth")(function* (
	home: Home,
	run: string,
	entry: Entry,
	sides: Sides
) {
	const fs = yield* FileSystem.FileSystem
	yield* fs.makeDirectory(run, { recursive: true })
	const { reference, candidate } = sides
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
	if (candidate.cli === "v2") {
		const r = yield* prepareEntry(home, run, reference, entry, reference.checkout)
		const c = yield* prepareImported(run, candidate, r)
		return { reference, candidate, r, c }
	}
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
	const [r, c] = yield* Effect.all(
		[
			prepareEntry(home, run, reference, entry, reference.checkout),
			prepareEntry(home, run, candidate, entry, reference.checkout)
		],
		{ concurrency: 2 }
	)
	return { reference, candidate, r, c }
})

const flag = (differs: boolean, what: string): ReadonlyArray<string> => (differs ? [what] : [])

/** What differs in a configuration's tier-1 verdict, a line each; none where it passes. */
const tier1Differences = (verdict: ConfigVerdict): ReadonlyArray<string> => {
	if (verdict.kind === "oneSided") {
		return [`only the ${verdict.side} holds this configuration`]
	}
	const fresh = verdict.fresh
	return [
		...verdict.failed,
		...flag(fresh.command.status, "fresh draft's status"),
		...flag(fresh.command.stdout, "fresh draft's stdout"),
		...flag(fresh.command.stderr, "fresh draft's stderr"),
		...Arr.map(fresh.files.differ, (path) => `fresh ${path} differs`),
		...Arr.map(fresh.files.onlyReference, (path) => `fresh ${path} only the reference's`),
		...Arr.map(fresh.files.onlyCandidate, (path) => `fresh ${path} only the candidate's`),
		...historyParts(verdict.history)
	]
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
				...flag(history.check.stderr, "check's stderr"),
				...flag(history.generate.status, "history generate's status"),
				...flag(history.generate.stdout, "history generate's stdout"),
				...flag(history.generate.stderr, "history generate's stderr"),
				...Arr.map(history.files.differ, (path) => `history ${path} differs`),
				...Arr.map(history.files.onlyReference, (path) => `history ${path} only the reference's`),
				...Arr.map(history.files.onlyCandidate, (path) => `history ${path} only the candidate's`)
			]
	}
}

/** Tier 1 of one entry: both sides prepared and every configuration compiled, fresh and over its history, compared. */
const tier1 = Effect.fn("tier1")(function* (home: Home, sides: Sides, stamp: string, entry: Entry) {
	const run = runOf(home, stamp, "tier1", entry.name)
	const kind = runKindOf(sides.reference, sides.candidate, entry)
	const header = [
		`tier1 ${entry.name}: reference ${sides.reference.commit}, candidate ${sides.candidate.commit}`
	]
	const prepared = yield* Effect.result(prepareBoth(home, run, entry, sides))
	if (prepared._tag === "Failure") {
		const verdict = yield* report(run, kind, header, [
			{
				label: `${entry.name} (preparation; its configurations are unknown)`,
				outcome: { kind: "setupFailure", detail: prepared.failure.message }
			}
		])
		return exitStatusOf(verdict)
	}
	const both = prepared.success
	const [r, c] = yield* Effect.all(
		[
			Effect.forEach(both.r, (config) => compileConfig(run, both.reference, config)),
			Effect.forEach(both.c, (config) => compileConfig(run, both.candidate, config))
		],
		{ concurrency: 2 }
	)
	const verdicts = yield* compareRuns(r, c)
	const candidateOf = (label: string): ReadonlyArray<CandidateOutcome> =>
		Arr.flatMap(c, (ran: ConfigRun) =>
			ran.label === label
				? Arr.map(commandsOf(ran), (command) =>
						candidateOutcomeOf(command.status, `${command.stdout}\n${command.stderr}`)
					)
				: []
		)
	const outcome = yield* report(
		run,
		kind,
		header,
		Arr.map(verdicts, (verdict): Counted => ({
			label: verdict.label,
			outcome:
				verdict.kind === "oneSided"
					? { kind: "skipped", why: `only the ${verdict.side} holds this configuration` }
					: {
							kind: "compared",
							candidate: candidateOf(verdict.label),
							differences: tier1Differences(verdict)
						}
		}))
	)
	return exitStatusOf(outcome)
})

/** An entry's claims as JSON values; a text that is no JSON object refuses the entry, naming it. */
const claimsOf = (entry: Entry) =>
	Effect.forEach(entry.claims, (text) => {
		const read = parseJson(text)
		return Option.isSome(read) && isObject(read.value)
			? Effect.succeed(read.value)
			: Effect.fail(
					new OracleError({
						reason: new RunBroken({
							detail: `corpus entry ${entry.name} states claims that are no JSON object: ${text}`
						})
					})
				)
	}).pipe(
		Effect.filterOrFail(
			Arr.isReadonlyArrayNonEmpty,
			() =>
				new OracleError({
					reason: new RunBroken({ detail: `corpus entry ${entry.name} states no claims` })
				})
		)
	)

/**
 * Tier 2 of a historical chain: each link's consumer prepared at its own grizzle commit (each a reference side, v1),
 * the candidate prepared at the last link's consumer commit, and, a configuration of the last link at a time, the
 * chain run over clusters of its own (chain.ts chainRun): its differences, and its audit of each migrate's locks and
 * rewrites, which the report lists apart.
 */
const tier2Chain = Effect.fn("tier2Chain")(function* (
	home: Home,
	sides: Sides,
	account: string,
	stamp: string,
	entry: Entry,
	source: Chain
) {
	const fs = yield* FileSystem.FileSystem
	const run = runOf(home, stamp, "tier2", entry.name)
	yield* fs.makeDirectory(run, { recursive: true })
	const scripts = yield* tools(home)
	const prepared = yield* Effect.forEach(source.links, (link, at) =>
		Effect.gen(function* () {
			const checkout = yield* grizzleCheckout(home, link.grizzle)
			const side = yield* sideOf("reference", link.grizzle, checkout)
			const linkRun = `${run}/link-${String(at)}`
			const configs = yield* prepareConsumer(
				home,
				linkRun,
				side,
				{ kind: "consumer", consumer: source.consumer, commit: link.consumer },
				scripts
			)
			return Arr.map(configs, (config): Link => ({ side, config, run: linkRun }))
		})
	)
	const last = Arr.lastNonEmpty(source.links)
	const candidateRun = `${run}/candidate-link`
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	const candidateConfigs = yield* prepareConsumer(
		home,
		candidateRun,
		sides.candidate,
		{ kind: "consumer", consumer: source.consumer, commit: last.consumer },
		scripts
	)
	const claims = yield* claimsOf(entry)
	const lastConfigs = Option.getOrElse(Arr.last(prepared), (): ReadonlyArray<Link> => [])
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	const lastConfigs = Option.getOrElse(Arr.last(prepared), (): ReadonlyArray<Link> => [])
	const candidateConfigs =
		sides.candidate.cli === "v2"
			? yield* prepareImported(
					candidateRun,
					sides.candidate,
					Arr.map(lastConfigs, (link) => link.config)
				)
			: yield* prepareConsumer(
					home,
					candidateRun,
					sides.candidate,
					{ kind: "consumer", consumer: source.consumer, commit: last.consumer },
					scripts
				)
	const claims = yield* claimsOf(entry)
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
	const audits: Array<string> = []
	const configs = yield* Effect.forEach(lastConfigs, (lastLink, index) =>
		Effect.scoped(
			Effect.gen(function* () {
				const label = lastLink.config.label
				const links = Arr.flatMap(prepared, (atLink) =>
					Arr.filter(atLink, (link) => link.config.label === label)
				)
				const candidate = Arr.findFirst(candidateConfigs, (config) => config.label === label)
				if (
					links.length !== prepared.length ||
					Option.isNone(candidate) ||
					!Arr.isReadonlyArrayNonEmpty(links)
				) {
					const skipped: Counted = {
						label,
						outcome: {
							kind: "skipped",
							why: "the configuration is missing at a link of the chain or at the candidate"
						}
					}
					return skipped
				}
				const ran = yield* chainRun(
					home,
					account,
					run,
					stamp,
					entry.name,
					index,
					links,
					{ side: sides.candidate, config: candidate.value, run: candidateRun },
					claims,
					entry.seed
				)
				for (const line of ran.audit) {
					audits.push(`${label}: ${line}`)
				}
				const compared: Counted = {
					label,
					outcome: {
						kind: "compared",
						candidate: Arr.map(ran.candidateRan, (command) =>
							candidateOutcomeOf(command.status, command.output)
						),
						differences: ran.differences
					}
				}
				return compared
			})
		)
	)
	const verdict = yield* report(
		run,
		runKindOf(sides.reference, sides.candidate, entry),
		[
			`tier2 ${entry.name} (chain): reference ${sides.reference.commit}, candidate ${sides.candidate.commit}`
		],
		configs
	)
	yield* fs.writeFileString(`${run}/audit.txt`, `${Arr.join(audits, "\n")}\n`)
	return exitStatusOf(verdict)
})

/**
 * Tier 2 of one entry: both sides prepared and compiled as tier 1 compiles them, each configuration's committed history
 * restored where it has one (else each side's own fresh draft stands); then, a configuration at a time, a cluster
 * of each side's held and the pair opened (each side migrating its own), the entry's workload run on both over
 * their test hosts, their catalogs and states compared after it, and each side's drift and plan checked over the
 * other's database.
 */
const tier2 = Effect.fn("tier2")(function* (
	home: Home,
	sides: Sides,
	account: string,
	stamp: string,
	entry: Entry
) {
	if (entry.source.kind === "chain") {
		const chained = yield* Effect.result(
			tier2Chain(home, sides, account, stamp, entry, entry.source)
		)
		if (chained._tag === "Success") {
			return chained.success
		}
		const fs = yield* FileSystem.FileSystem
		const run = runOf(home, stamp, "tier2", entry.name)
		yield* fs.makeDirectory(run, { recursive: true })
		const verdict = yield* report(
			run,
			runKindOf(sides.reference, sides.candidate, entry),
			[
				`tier2 ${entry.name} (chain): reference ${sides.reference.commit}, candidate ${sides.candidate.commit}`
			],
			[
				{
					label: `${entry.name} (the chain broke; its configurations are unknown)`,
					outcome: { kind: "setupFailure", detail: chained.failure.message }
				}
			]
		)
		return exitStatusOf(verdict)
	}
	const run = runOf(home, stamp, "tier2", entry.name)
	const kind = runKindOf(sides.reference, sides.candidate, entry)
	const header = [
		`tier2 ${entry.name}: reference ${sides.reference.commit}, candidate ${sides.candidate.commit}`
	]
	const attempt = yield* Effect.result(prepareBoth(home, run, entry, sides))
	if (attempt._tag === "Failure") {
		const verdict = yield* report(run, kind, header, [
			{
				label: `${entry.name} (preparation; its configurations are unknown)`,
				outcome: { kind: "setupFailure", detail: attempt.failure.message }
			}
		])
		return exitStatusOf(verdict)
	}
	const prepared = attempt.success
	const compiled = (side: Side, configs: ReadonlyArray<PreparedConfig>) =>
		Effect.forEach(configs, (config) =>
			Effect.flatMap(compileConfig(run, side, config), (ran) =>
				Effect.as(restoreHistory(config, ran.out), { config, out: ran.out, ran })
			)
		)
	const outR = yield* compiled(prepared.reference, prepared.r)
	const outC = yield* compiled(prepared.candidate, prepared.c)
	const audits: Array<string> = []
	const compared = yield* Effect.forEach(outR, (reference, index) =>
		Effect.scoped(
			Effect.gen(function* () {
				const found = Arr.findFirst(outC, (c) => c.config.label === reference.config.label)
				if (Option.isNone(found)) {
					const skipped: Counted = {
						label: reference.config.label,
						outcome: { kind: "skipped", why: "only the reference holds this configuration" }
					}
					return skipped
				}
				const referenceCluster = clusterName(stamp, entry.name, index, "reference")
				const candidateCluster = clusterName(stamp, entry.name, index, "candidate")
				yield* holdCluster(home, run, referenceCluster)
				yield* holdCluster(home, run, candidateCluster)
				const pair = yield* openPair(
					home,
					account,
					run,
					{
						side: prepared.reference,
						config: reference.config,
						cluster: referenceCluster,
						out: reference.out
					},
					{
						side: prepared.candidate,
						config: found.value.config,
						cluster: candidateCluster,
						out: found.value.out
					}
				)
				const candidateRan = Arr.map(commandsOf(found.value.ran), (command) =>
					candidateOutcomeOf(command.status, `${command.stdout}\n${command.stderr}`)
				)
				if (pair.migrated.length > 0) {
					const migrated: Counted = {
						label: reference.config.label,
						outcome: {
							kind: "compared",
							candidate: candidateRan,
							differences: [
								...pair.migrated,
								"the workload never ran: a side's migrate did not install the configuration"
							]
						}
					}
					return migrated
				}
				const claims = yield* claimsOf(entry)
				const since = `@${String(Math.floor((yield* Clock.currentTimeMillis) / 1000))}`
				const work = yield* workloadRun(pair, claims, entry.seed)
				const plans = yield* plansAsserted(pair, since)
				for (const line of [...work.audit, ...plans.audit]) {
					audits.push(`${reference.config.label}: ${line}`)
				}
				const cross = yield* crossVerified(pair)
				const ran: Counted = {
					label: reference.config.label,
					outcome: {
						kind: "compared",
						candidate: candidateRan,
						differences: [...work.differences, ...plans.differences, ...cross]
					}
				}
				return ran
			})
		)
	)
	const candidateOnly = Arr.flatMap(prepared.c, (config): ReadonlyArray<Counted> =>
		Arr.some(prepared.r, (r) => r.label === config.label)
			? []
			: [
					{
						label: config.label,
						outcome: { kind: "skipped", why: "only the candidate holds this configuration" }
					}
				]
	)
	const verdict = yield* report(run, kind, header, [...compared, ...candidateOnly])
	const fs = yield* FileSystem.FileSystem
	yield* fs.writeFileString(`${run}/audit.txt`, `${Arr.join(audits, "\n")}\n`)
	return exitStatusOf(verdict)
})

/**
 * The construct audit of one entry: its reference (v1) configurations prepared, each imported into a v2 compile input
 * (import/desc.ts) and run through the candidate's engine checkers (the audit driver), and `import.txt`, the report, in
 * the run's directory: per configuration, the engine's verdicts and its refusals by kind, then the import's gaps and
 * approximations. An audit reports; it passes or fails nothing.
 */
const importAudit = Effect.fn("importAudit")(function* (
	home: Home,
	sides: Sides,
	stamp: string,
	entry: Entry
) {
	const fs = yield* FileSystem.FileSystem
	const run = runOf(home, stamp, "import", entry.name)
	yield* fs.makeDirectory(run, { recursive: true })
	const driver = yield* auditDriver(home, sides.candidate)
	const configs = yield* prepareEntry(home, run, sides.reference, entry, sides.reference.checkout)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	const audits = yield* Effect.forEach(configs, (config) => importConfig(run, config, driver))
=======
	const perConfig = yield* Effect.forEach(configs, (config) => importConfig(run, config, driver))
	const audits = Arr.flatten(perConfig)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	const perConfig = yield* Effect.forEach(configs, (config) => importConfig(run, config, driver))
	const audits = Arr.flatten(perConfig)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	const perConfig = yield* Effect.forEach(configs, (config) => importConfig(run, config, driver))
	const audits = Arr.flatten(perConfig)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	const perConfig = yield* Effect.forEach(configs, (config) => importConfig(run, config, driver))
	const audits = Arr.flatten(perConfig)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	const lines = [
		`import ${entry.name}: reference ${sides.reference.commit}, engine ${sides.candidate.commit}`,
		...Arr.flatMap(audits, auditSection),
		`report: ${run}/import.txt`
	]
	yield* fs.writeFileString(`${run}/import.txt`, `${Arr.join(lines, "\n")}\n`)
	yield* Console.log(Arr.join(lines, "\n"))
	return 0
})

/** The entries a command names: one by its name, or `all`, every entry whose inputs the oracle holds. */
const entriesOf = (name: string): Effect.Effect<ReadonlyArray<Entry>, OracleError> =>
	name === "all"
		? Effect.succeed(Arr.filter(corpus, (entry) => entry.source.kind !== "handover"))
		: Effect.map(entryNamed(name), Arr.of)

/**
 * Runs a tier over the entries a command names: the exit status of the worst (report.ts exitStatusOf: 0 a release
 * pass, 3 a control's or a probe's, 1 any failure), so a run of several entries passes only when each did.
 */
const overEntries = <E, R>(name: string, each: (entry: Entry) => Effect.Effect<number, E, R>) =>
	Effect.flatMap(entriesOf(name), (entries) =>
		Effect.map(Effect.forEach(entries, each), (statuses) =>
			Arr.some(statuses, (s) => s === 1) ? 1 : Arr.some(statuses, (s) => s === 3) ? 3 : 0
		)
	)

/** A command the oracle's command line names. */
type Command =
	| { readonly kind: "corpus" }
	| { readonly kind: "checkout"; readonly side: "reference" }
	| { readonly kind: "checkout"; readonly side: "candidate"; readonly revision: string }
	| {
			readonly kind: "tier1" | "tier2" | "import"
			readonly entries: string
			readonly revision: string
	  }

/** Reads a command line: a command and its operand, nothing more. */
const parseCommand = (args: ReadonlyArray<string>): Effect.Effect<Command, OracleError> => {
	const [command, operand, revision] = args
	if (args.length === 1 && command === "corpus") {
		return Effect.succeed({ kind: "corpus" })
	}
	if (args.length === 2 && command === "checkout" && operand === "reference") {
		return Effect.succeed({ kind: "checkout", side: "reference" })
	}
	if (
		args.length === 3 &&
		command === "checkout" &&
		operand === "candidate" &&
		revision !== undefined
	) {
		return Effect.succeed({ kind: "checkout", side: "candidate", revision })
	}
	if (
		args.length === 3 &&
		(command === "tier1" || command === "tier2" || command === "import") &&
		operand !== undefined &&
		revision !== undefined
	) {
		return Effect.succeed({ kind: command, entries: operand, revision })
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
		case "checkout": {
			const side =
				command.side === "reference"
					? yield* referenceSide(home)
					: yield* candidateSide(home, command.revision)
			yield* Console.log(side.checkout)
			return 0
		}
		case "tier1":
		case "tier2":
		case "import": {
			const sides: Sides = {
				reference: yield* referenceSide(home),
				candidate: yield* candidateSide(home, command.revision)
			}
			const tier = command.kind
			return yield* overEntries(command.entries, (entry) =>
				tier === "tier1"
					? tier1(home, sides, stamp, entry)
					: tier === "tier2"
						? tier2(home, sides, account, stamp, entry)
						: importAudit(home, sides, stamp, entry)
			)
		}
	}
})
