/**
 * The stages a write run's sessions made (lane COPY-PROOF): every session's COPY stage is a temporary table named
 * `grizzle_s_<digest of format, rank and heading>` (write/program/stages.ts), in that session's own temporary schema,
 * made once by the session's first flight that copies into it and kept for the session's life. So the stages a session
 * ever holds are a subset of the installation's (heading, rank) pairs, each made once: a session holds at most as many
 * stages as the installation has pairs, whatever its calls, and never makes one twice (its oid stays the one it was made
 * with). The census reads every session's stages from pg_class as the owner, outside every session of the Db.
 */
import { Array as Arr, Effect } from "effect"
import type { SqlError } from "#test/support/pg.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * One stage as the census reads it: its session's temporary schema, its name, its oid, and the bytes of its heap on disk
 * (pg_relation_size), 0 once a commit emptied it (ON COMMIT DELETE ROWS truncates it in place), past 0 while it holds
 * the rows, live or dead, of a flight that did not commit.
 */
interface CensusStage {
	readonly schema: string
	readonly name: string
	readonly oid: string
	readonly bytes: number
}

/** Every session's stages in the database, read as the owner. */
export const stageCensus: Effect.Effect<
	ReadonlyArray<CensusStage>,
	SqlError,
	Substrate
> = Effect.gen(function* () {
	const s = yield* Substrate
	const [answer] = yield* s.admin.exchange([
		{
			sql: `SELECT n.nspname::text, c.relname::text, c.oid::text, pg_catalog.pg_relation_size(c.oid)::text FROM pg_catalog.pg_class AS c JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace WHERE c.relpersistence = 't' AND c.relkind = 'r' AND c.relname LIKE 'grizzle\\_s\\_%' ORDER BY 1, 2`,
			params: []
		}
	])
	const { rows } = yield* Effect.fromResult(answer)
	return Arr.map(rows, ([schema, name, oid, bytes]) => ({
		schema: String(schema),
		name: String(name),
		oid: String(oid),
		bytes: Number(bytes)
	}))
})

/**
 * The installation's stages: every stage name its writes' programs read, and how many (heading, rank) pairs they reach,
 * counted from each program's stages apart from their names: a stage's heading its columns as its CREATE TABLE lists
 * them, its rank its place among the program's stages of that heading (write/program/stages.ts ranks them so).
 */
export interface InstallationStages {
	readonly names: ReadonlySet<string>
	readonly pairs: number
}

/** The installation's stages (InstallationStages) of its programs' stages, each program's in the order its pass gives. */
export const installationStagesOf = (
	programs: ReadonlyArray<ReadonlyArray<{ readonly name: string; readonly heading: string }>>
): InstallationStages => {
	const pairs = new Set<string>()
	for (const stages of programs) {
		const ranks = new Map<string, number>()
		for (const stage of stages) {
			const k = ranks.get(stage.heading) ?? 0
			ranks.set(stage.heading, k + 1)
			pairs.add(`${String(k)}\n${stage.heading}`)
		}
	}
	return {
		names: new Set(Arr.flatMap(programs, (stages) => Arr.map(stages, (s) => s.name))),
		pairs: pairs.size
	}
}

/**
 * Every stage the run's censuses have seen, by its session's temporary schema and its name, with the oid it was made
 * with: a run's whole history, so a stage dropped in one case and made again in a later one is seen.
 */
type StageLedger = Map<string, string>

/**
 * What a run's staged readings carry from case to case on its one Db: the stages its censuses saw (StageLedger), and
 * whether its last staged call did not commit, which the next one, on a session that may hold its rows, runs after.
 */
export interface StagedRun {
	readonly ledger: StageLedger
	uncommitted: boolean
}

/** A run's staged state before its first case. */
export const freshStagedRun = (): StagedRun => ({ ledger: new Map(), uncommitted: false })

/**
 * What the census `now` shows wrong against the installation's stages and the run's ledger, which it then brings up to
 * `now`: an installation whose (heading, rank) pairs are not one stage name each; a stage of no write of the
 * installation; a session holding more stages than the installation has pairs; a stage a session made again, its oid
 * another than the ledger's; and a stage the ledger holds that `now` lacks, dropped where a session keeps its stages for
 * its life. The Db's sessions live as long as the run (withTarget), so a temporary schema stands for one session
 * throughout; a session the pool replaced after a failure shows here too, beside that failure.
 */
export const censusProblems = (
	installation: InstallationStages,
	ledger: StageLedger,
	now: ReadonlyArray<CensusStage>
): ReadonlyArray<string> => {
	const problems: Array<string> = []
	if (installation.names.size !== installation.pairs) {
		problems.push(
			`the installation's ${installation.pairs} (heading, rank) pairs are ${installation.names.size} stage names`
		)
	}
	const seen = new Set<string>()
	const bySession = new Map<string, number>()
	for (const s of now) {
		const at = `${s.schema}.${s.name}`
		seen.add(at)
		if (!installation.names.has(s.name)) {
			problems.push(
				`${s.schema} holds the stage ${s.name}, which no write of the installation reads`
			)
		}
		bySession.set(s.schema, (bySession.get(s.schema) ?? 0) + 1)
		const was = ledger.get(at)
		if (was !== undefined && was !== s.oid) {
			problems.push(`${s.schema} made the stage ${s.name} again (oid ${was}, now ${s.oid})`)
		}
		ledger.set(at, s.oid)
	}
	for (const at of ledger.keys()) {
		if (!seen.has(at)) {
			problems.push(`the stage ${at} was dropped`)
			ledger.delete(at)
		}
	}
	for (const [schema, count] of bySession) {
		if (count > installation.pairs) {
			problems.push(
				`${schema} holds ${count} stages, past the installation's ${installation.pairs} (heading, rank) pairs`
			)
		}
	}
	return problems
}

/** Whether some session of the census `now` holds every stage of the installation, one of each (heading, rank) pair. */
export const holdsEveryPair = (
	installation: InstallationStages,
	now: ReadonlyArray<CensusStage>
): boolean => {
	const bySession = new Map<string, Set<string>>()
	for (const s of now) {
		bySession.getOrInsertComputed(s.schema, () => new Set()).add(s.name)
	}
	return (
		installation.pairs > 0 &&
		Arr.some([...bySession.values()], (held) =>
			Arr.every([...installation.names], (name) => held.has(name))
		)
	)
}

/**
 * What a census right after a flight that committed shows wrong: a stage holding rows, live or dead. One session runs
 * every reading of a run, each after the one before ended (wire/pool.ts hands a lease the idle session released last),
 * and a flight that commits leaves every stage of its session empty: those an earlier flight of the session filled and
 * did not commit, which the session empties before the flight's BEGIN (wire/session.ts `ahead`), and its own, which its
 * COMMIT truncates (ON COMMIT DELETE ROWS). So no stage holds a byte after any committed flight, staged or bound.
 */
export const emptiedProblems = (after: ReadonlyArray<CensusStage>): ReadonlyArray<string> =>
	Arr.flatMap(after, (s) =>
		s.bytes > 0
			? [`${s.schema}.${s.name} holds ${String(s.bytes)} bytes after a flight that committed`]
			: []
	)
