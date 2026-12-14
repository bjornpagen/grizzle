import { Array as Arr, Clock, Effect, FileSystem, String as Str } from "effect"
import { planClean, type Question } from "#oracle/commands.ts"
import { faults, schedules, stress } from "#oracle/concurrency.ts"
import { contracts } from "#oracle/contracts.ts"
import {
	askOn,
	createDatabase,
	type Database,
	databaseConfigText,
	databaseName,
	databaseOf,
	type Held,
	linesDiff,
	lockWaitSeconds,
	otherConfig,
	ownConfig,
	psql
} from "#oracle/databases.ts"
import { planAssertions } from "#oracle/explain.ts"
import type { Home } from "#oracle/home.ts"
import type { Json } from "#oracle/json.ts"
import type { PreparedConfig } from "#oracle/prepare.ts"
import { quoted, shell } from "#oracle/process.ts"
import { serve } from "#oracle/serve.ts"
import { catalogSql, digestStatementsSql, stampWindowAround } from "#oracle/sql.ts"
import { dropMigrations } from "#oracle/tier1.ts"
import { routesIn } from "#oracle/workload/routes.ts"
import { runWorkload, workload } from "#oracle/workload/run.ts"

/**
 * A pair of databases open for checks: each side's held configuration, each database's address, and each side's migrate of
 * its own database, whose failure every check reports first.
 */
interface Pair {
	readonly run: string
	readonly account: string
	readonly reference: Held
	readonly candidate: Held
	readonly r: Database
	readonly c: Database
	readonly migrated: ReadonlyArray<string>
}

/**
 * Opens a pair of databases: each cluster's database made, loading pg_plan_advice in every session (plan advice
 * On, as PostgreSQL 19 serves it), each side's configurations over its own database and over
 * the other's written, and each side's migrate of its own database run.
 */
export const openPair = Effect.fn("openPair")(function* (
	home: Home,
	account: string,
	run: string,
	reference: Held,
	candidate: Held
) {
	const fs = yield* FileSystem.FileSystem
	const r = yield* databaseOf(home, reference.cluster)
	const c = yield* databaseOf(home, candidate.cluster)
	yield* createDatabase(r, account, run)
	yield* createDatabase(c, account, run)
	for (const [held, own, other] of [
		[reference, r, c],
		[candidate, c, r]
	] as const) {
		yield* fs.writeFileString(
			`${held.config.dir}/${ownConfig}`,
			databaseConfigText(held.side, held.config, own, account)
		)
		yield* fs.writeFileString(
			`${held.config.dir}/${otherConfig}`,
			databaseConfigText(held.side, held.config, other, account)
		)
	}
	const migrate: Question = { kind: "migrate", lockWaitSeconds }
	const mr = yield* askOn(reference, ownConfig, migrate, run)
	const mc = yield* askOn(candidate, ownConfig, migrate, run)
	const migrated = [
		...(mr.status === 0
			? []
			: [`the reference's migrate ended with status ${String(mr.status)}: ${Str.trim(mr.stderr)}`]),
		...(mc.status === 0
			? []
			: [`the candidate's migrate ended with status ${String(mc.status)}: ${Str.trim(mc.stderr)}`])
	]
	const pair: Pair = { run, account, reference, candidate, r, c, migrated }
	return pair
})

/**
 * The two databases' catalogs compared fact by fact, and their whole-database state digests table by table; an install of no
 * relation compares nothing and fails.
 */
const catalogAndState = Effect.fn("catalogAndState")(function* (pair: Pair) {
	const fs = yield* FileSystem.FileSystem
	const digestFile = `${pair.run}/oracle-digest.sql`
	const millis = yield* Clock.currentTimeMillis
	const now = BigInt(millis) * 1000n
	yield* fs.writeFileString(digestFile, `${digestStatementsSql(stampWindowAround(now))}\n`)
	const read = (database: Database, args: ReadonlyArray<string>) =>
		psql(database, pair.account, databaseName, args, pair.run)
	const catalogR = yield* read(pair.r, ["-c", catalogSql])
	const catalogC = yield* read(pair.c, ["-c", catalogSql])
	const stateR = yield* read(pair.r, ["-f", digestFile])
	const stateC = yield* read(pair.c, ["-f", digestFile])
	const catalog = linesDiff(catalogR.stdout, catalogC.stdout)
	const state = linesDiff(stateR.stdout, stateC.stdout)
	const relations = Arr.filter(Str.split(catalogR.stdout, "\n"), Str.startsWith("relation ")).length
	return [
		...(relations === 0 ? ["the reference's database holds no relation"] : []),
		...Arr.map(catalog.onlyReference, (line) => `catalog only the reference's: ${line}`),
		...Arr.map(catalog.onlyCandidate, (line) => `catalog only the candidate's: ${line}`),
		...Arr.map(state.onlyReference, (line) => `state only the reference's: ${line}`),
		...Arr.map(state.onlyCandidate, (line) => `state only the candidate's: ${line}`)
	]
})

/** Each side's drift and plan over the other side's database, which must find nothing. */
export const crossVerified = Effect.fn("crossVerified")(function* (pair: Pair) {
	const lines: Array<string> = []
	for (const [held, over] of [
		[pair.candidate, "the reference's"],
		[pair.reference, "the candidate's"]
	] as const) {
		const drift = yield* askOn(held, otherConfig, { kind: "drift" }, pair.run)
		const plan = yield* askOn(held, otherConfig, { kind: "plan" }, pair.run)
		if (drift.status !== 0) {
			lines.push(
				`the ${held.side.role}'s drift over ${over} database ended with status ${String(drift.status)}`
			)
		}
		if (!planClean(held.side.cli, plan)) {
			lines.push(
				`the ${held.side.role}'s plan over ${over} database is not clean: ${Str.trim(plan.stdout)}`
			)
		}
	}
	return lines
})

/**
 * The pair's workloads, each side's test host serving its own database for the scope: the workload drawn from the
 * reference's routes run call by call on both, every difference between their answers; then its calls in pairs under
 * barrier schedules (answers and queued lock profiles compared), contention stress on each side, a rolling deploy's
 * stress (the reference's and the candidate's runtimes over the reference's database at once), and pool fault
 * injection. The two databases' catalogs and states are compared right after the workload, whose calls run one at a
 * time in one order on both, so their states must agree; after the concurrent phases they need not (which of two
 * concurrent writes of one clock-stamped key wins is the scheduler's), so those phases compare their own outcomes.
 */
export const workloadRun = Effect.fn("workloadRun")(function* (
	pair: Pair,
	claims: readonly [Json, ...ReadonlyArray<Json>],
	seed: number
) {
	const routes = yield* routesIn(pair.reference.config.migrations)
	if (routes.length === 0) {
		const state = yield* catalogAndState(pair)
		return { differences: state, audit: ["workload: the reference serves no route"] }
	}
	const calls = workload(routes, claims, seed)
	const addresses = {
		reference: {
			socket: pair.r.socket,
			port: pair.r.port,
			database: databaseName,
			user: pair.account
		},
		candidate: {
			socket: pair.c.socket,
			port: pair.c.port,
			database: databaseName,
			user: pair.account
		}
	}
	return yield* Effect.scoped(
		Effect.gen(function* () {
			const r = yield* serve(
				pair.reference.side,
				pair.reference.config,
				ownConfig,
				addresses.reference
			)
			const c = yield* serve(
				pair.candidate.side,
				pair.candidate.config,
				ownConfig,
				addresses.candidate
			)
			const rolling = yield* serve(
				pair.candidate.side,
				pair.candidate.config,
				otherConfig,
				addresses.reference
			)
			const hosts = { reference: r, candidate: c }
			const verdict = yield* runWorkload(calls, r, c)
			const state = yield* catalogAndState(pair)
			const ordered = yield* schedules(calls, addresses, hosts)
			const stressedR = yield* stress("the reference's stress", calls, [r])
			const stressedC = yield* stress("the candidate's stress", calls, [c])
			const deploy = yield* stress("a rolling deploy over the reference's database", calls, [
				r,
				rolling
			])
			const injected = yield* faults(calls, addresses, hosts)
			const contract = yield* contracts(
				routes,
				pair.reference.config.migrations,
				claims,
				seed,
				r,
				c
			)
			const differences = [
				...verdict.differences,
				...state,
				...ordered,
				...stressedR,
				...stressedC,
				...deploy,
				...injected,
				...contract
			]
			const fs = yield* FileSystem.FileSystem
			yield* fs.writeFileString(
				`${pair.reference.out}/workload.txt`,
				`${Arr.join(verdict.log, "\n")}\n`
			)
			return { differences, audit: verdict.reached }
		})
	)
})

/**
 * Restores a configuration's committed migration history where tier 1 kept one (else the side's own fresh draft
 * stands), so the database installs the history as committed.
 */
export const restoreHistory = (config: PreparedConfig, out: string) =>
	shell(
		`restore ${config.label}'s history`,
		`if [ -n "$(ls -A ${quoted(`${out}/committed`)} 2> /dev/null)" ]; then
	${dropMigrations(config)}
	mkdir -p ${quoted(config.migrations)}
	cp -a ${quoted(`${out}/committed`)}/. ${quoted(config.migrations)}/
fi`,
		{ cwd: config.dir, env: {} }
	)

/**
 * The plan assertions of both databases after the workloads (explain.ts): the candidate's violations are differences;
 * the reference's, which v1 may hold and v2 need not reproduce, are its audit.
 */
export const plansAsserted = Effect.fn("plansAsserted")(function* (pair: Pair, since: string) {
	const candidate = yield* planAssertions(
		"candidate",
		pair.candidate.cluster,
		pair.c,
		pair.account,
		pair.run,
		since
	)
	const reference = yield* planAssertions(
		"reference",
		pair.reference.cluster,
		pair.r,
		pair.account,
		pair.run,
		since
	)
	const fs = yield* FileSystem.FileSystem
	yield* fs.writeFileString(
		`${pair.run}/plans-candidate.sql`,
		`${Arr.join(candidate.flagged, "\n\n")}\n`
	)
	yield* fs.writeFileString(
		`${pair.run}/plans-reference.sql`,
		`${Arr.join(reference.flagged, "\n\n")}\n`
	)
	return {
		differences: candidate.violations,
		audit: [
			`plans: the reference's ${String(reference.planned)} statements, the candidate's ${String(candidate.planned)}`,
			...reference.violations
		]
	}
})
