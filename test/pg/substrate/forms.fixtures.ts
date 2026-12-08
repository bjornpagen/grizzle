import { assert } from "@bjornpagen/testing/assert"
import { boolean, element, type Gen, int } from "@bjornpagen/testing/gen"
import { type Need, WorkerIndex } from "@bjornpagen/testing/property"
import { Array as Arr, type Context, Effect, Random } from "effect"
import { quoteIdent } from "#compiler/core/text.ts"
import { query, v } from "#compiler/public/query.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { fixtureNeedBudget, templateNeedBudget } from "#test/support/budgets.ts"
import { Account, Work, type WorkNamed, workWorlds } from "#test/support/fixtures/api/work.ts"
import { generatedTemplate, type Installed, type Version } from "#test/support/install-migrate.ts"
import { rebuild } from "#test/support/installed.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import type { PgConnection, SqlError } from "#test/support/pg.ts"
import {
	claimsOfNoFact,
	installTemplate,
	roleSession,
	Substrate,
	type SubstrateShape,
	type SubstrateTemplate,
	worldSession
} from "#test/support/substrate/substrate.ts"
import { fullWorld } from "#test/support/worlds.ts"

/** Work rebuilt under the allocated name `name` (installed.ts rebuild) with its server login over it. */
const workVersion = (name: string): Version => {
	const named = rebuild(Work, name)
	return { schema: named, logins: [workWorlds(named).server] }
}

/**
 * Work installed through its first migration with its server login (test/support/fixtures/api/work.ts): the template the
 * forms' properties clone, built once per member.
 */
export const workTemplate = generatedTemplate({
	declaredIn: import.meta,
	name: "work",
	content: { schema: "Work", logins: ["server"], ambient: "ordinary" },
	build: workVersion,
	ambient: ordinarySession
})

/**
 * Work installed once more as a template of its own, `copy` apart from workTemplate's and every other copy's content: a
 * template of the closed sets the oneOf and budget properties draw from.
 */
const workCopyTemplate = (copy: string) =>
	generatedTemplate({
		declaredIn: import.meta,
		name: `work, ${copy}`,
		content: { schema: "Work", logins: ["server"], ambient: "ordinary", copy },
		build: workVersion,
		ambient: ordinarySession
	})

/** The second of the closed set of templates oneOfTemplates draws from. */
export const secondWorkTemplate = workCopyTemplate("second")

/**
 * Work's templates a case of the budget property holds at once, each its own fresh clone (forms.test.ts
 * aCaseOfFreshSubstratesAndAFullPoolStaysWithinItsBudget): four templates apart, so a case takes four needs apart.
 */
export const heldWorkTemplates = {
	first: workTemplate,
	second: secondWorkTemplate,
	third: workCopyTemplate("third"),
	fourth: workCopyTemplate("fourth")
} as const

/**
 * The worker a case runs in (WorkerIndex), as a need: the run's workers, which its member's connections are shared
 * among (test/support/substrate/connections.ts workerConnections).
 */
export const caseWorker: Need<Context.Service.Shape<typeof WorkerIndex>> = {
	key: "grizzle forms worker",
	budget: fixtureNeedBudget,
	runNeeds: [],
	open: Effect.map(WorkerIndex, Effect.succeed)
}

/** The keys of the closed set of templates the oneOf property draws a case's from. */
const templateKeys = ["first", "second"] as const

/** A oneOf case: the template it draws among templateKeys, and the rows it writes. */
export const oneOfCase: Gen<readonly [(typeof templateKeys)[number], number]> = (source) => [
	source.draw(element(templateKeys)),
	source.draw(int(1, 4))
]

/** Every account, by id and name, over `installed`: the read the served login's workload holds (servedTemplate). */
const everyAccount = (installed: WorkNamed<string>) =>
	query(installed).rule((r) => {
		const { id, name } = v(Account, "account")
		return r.match(Account, { id, name }).find({ id, name })
	})

/** Work's full world over the schema it is given (test/support/worlds.ts fullWorld), its login reading every account. */
export const servedWorld = (installed: WorkNamed<string>) =>
	fullWorld(installed, { accounts: everyAccount(installed) }, [])

/**
 * Work drafted and served as `grizzle generate` does, with its full world's server login (servedWorld), which Served.of
 * serves over each case's clone.
 */
export const servedTemplate = generatedTemplate({
	declaredIn: import.meta,
	name: "work served",
	content: { schema: "Work", logins: ["server of the full world, reading every account"] },
	build: (name) => {
		const named = rebuild(Work, name)
		return { schema: named, logins: [servedWorld(named).server] }
	},
	ambient: ordinarySession
})

/** How many accounts `connection` reads in the installation. */
const accounts = (
	connection: PgConnection,
	installed: Installed
): Effect.Effect<number, SqlError> =>
	Effect.map(
		connection.queryValues(`SELECT count(*)::int4 FROM ${namesOf(installed).table(Account)}`, []),
		(rows) => Number(rows[0]?.[0])
	)

/**
 * `rows` accounts written into the installation on `connection`, which finds none before: the case's clone holds the
 * template's installation and no row an earlier case wrote.
 */
export const writtenAccounts = (
	connection: PgConnection,
	installed: Installed,
	rows: number
): Effect.Effect<void, SqlError> =>
	Effect.gen(function* () {
		const names = namesOf(installed)
		const before = yield* accounts(connection, installed)
		assert.equal(before, 0, "the clone holds no account")
		yield* connection.query(
			`INSERT INTO ${names.table(Account)} (${names.column(Account, "id")}, ${names.column(Account, "name")}) SELECT pg_catalog.gen_random_uuid(), 'account ' || n::text FROM pg_catalog.generate_series(1, $1::int4) AS n`,
			[rows]
		)
		const after = yield* accounts(connection, installed)
		assert.equal(after, rows, "the case's accounts")
	})

/**
 * Every login of the template's installation logs in on the case's clone with the credentials the case derives, the
 * owner login among them, and takes on a world role.
 */
export const loggedIn = (
	substrate: SubstrateShape,
	installed: Installed
): Effect.Effect<void, SqlError> =>
	Effect.gen(function* () {
		const worlds = workWorlds(Work)
		const server = yield* substrate.session(roleSession(installed.as(worlds.server)))
		yield* server.query("SELECT 1", [])
		const owner = yield* substrate.session(roleSession(installed.ambientOwner.credentials))
		yield* owner.query("SELECT 1", [])
		const reader = yield* substrate.session(
			worldSession(installed.world(worlds.reader), claimsOfNoFact)
		)
		const [[role] = []] = yield* reader.values("SELECT current_user::text", [])
		assert.equal(role, installed.role(worlds.reader), "the reader's session acts as its world role")
	}).pipe(Effect.scoped)

/**
 * How many sessions of the clone `connection` reads began before its own: the clone's held session, which resets it
 * after each case, and no other, when the case runs on a session of its own (substrate.ts caseSession); none when the
 * case runs on the held session itself, the clone's oldest.
 */
export const olderSessions = (connection: PgConnection): Effect.Effect<number, SqlError> =>
	Effect.map(
		connection.queryValues(
			"SELECT pg_catalog.count(*)::pg_catalog.int4 FROM pg_catalog.pg_stat_activity AS a WHERE a.datname = pg_catalog.current_database() AND a.backend_start < (SELECT o.backend_start FROM pg_catalog.pg_stat_activity AS o WHERE o.pid = pg_catalog.pg_backend_pid())",
			[]
		),
		(rows) => Number(rows[0]?.[0])
	)

/**
 * A template whose plan is a number it draws (Random.next, which two runs of a plan draw alike with chance 2^-52),
 * which its build installs as the one row of `public.planned_once` and each case is bound by: a case reads its clone's
 * row (plannedIn), the number of the plan its build installed, beside the one it is bound by, which are one number
 * exactly when the build and the cases read one plan. Its content is its process's id and start, which no other process
 * shares, so no member holds a build of it before this process opens it, and the worker that opens it builds it.
 */
export const plannedOnceTemplate: SubstrateTemplate<string> = installTemplate({
	budget: templateNeedBudget,
	declaredIn: import.meta,
	name: "planned once",
	content: { process: `${String(process.pid)} ${String(performance.timeOrigin)}` },
	plan: () => Effect.map(Random.next, String),
	install: (drawn) =>
		Effect.flatMap(Substrate, (substrate) =>
			Effect.andThen(
				substrate.admin.queryValues("CREATE TABLE public.planned_once (drawn text NOT NULL)", []),
				substrate.admin.queryValues("INSERT INTO public.planned_once (drawn) VALUES ($1)", [drawn])
			)
		),
	bind: (drawn) => drawn
})

/** The number of the plan a clone of plannedOnceTemplate's build installed, read on its admin connection. */
export const plannedIn = (substrate: SubstrateShape): Effect.Effect<string, SqlError> =>
	Effect.map(substrate.admin.queryValues("SELECT drawn FROM public.planned_once", []), (rows) =>
		String(rows[0]?.[0])
	)

/** Who turns pg_stat_statements on in a case's clone: the clone, for every session of it, or the owner, for its own. */
const trackers = ["the database", "the owner in the database"] as const

/** The statements a setting that turns pg_stat_statements on counts: top-level ones, or every one. */
const trackedLevels = ["top", "all"] as const

/** How a case of trackedStatementsLeaveWithTheirCase (forms.test.ts) turns pg_stat_statements on in its clone. */
export type Tracking =
	| "untracked"
	| { readonly by: (typeof trackers)[number]; readonly level: (typeof trackedLevels)[number] }

/** What a case of trackedStatementsLeaveWithTheirCase reaches: its Tracking, by whom and at which level. */
export type TrackingFeature =
	| "untracked"
	| `tracked by ${(typeof trackers)[number]} at ${(typeof trackedLevels)[number]}`

/** A case's Tracking: none, or a tracker and a level. */
export const trackingGen: Gen<Tracking> = (source) =>
	source.draw(boolean)
		? { by: source.draw(element(trackers)), level: source.draw(element(trackedLevels)) }
		: "untracked"

/** The feature a case of `tracking` reaches. */
export const trackingFeature = (tracking: Tracking): TrackingFeature =>
	tracking === "untracked" ? "untracked" : `tracked by ${tracking.by} at ${tracking.level}`

/**
 * The statements that turn pg_stat_statements on in `database` by `tracking`, for every session that begins after them
 * there (its own, or the owner's alone): a query id computed for each statement, and statements counted at its level,
 * each a setting the owner may make (pg.config.ts ownerParameters); none where it is untracked.
 */
export const trackingStatements = (database: string, tracking: Tracking): ReadonlyArray<string> =>
	tracking === "untracked"
		? []
		: Arr.map(
				["compute_query_id = 'on'", `pg_stat_statements.track = '${tracking.level}'`],
				(setting) =>
					tracking.by === "the database"
						? `ALTER DATABASE ${quoteIdent(database)} SET ${setting}`
						: `ALTER ROLE CURRENT_USER IN DATABASE ${quoteIdent(database)} SET ${setting}`
			)

/** The oid of the database `admin` is connected to. */
export const databaseOid = (admin: PgConnection): Effect.Effect<string, SqlError> =>
	Effect.map(
		admin.queryValues(
			"SELECT d.oid::pg_catalog.text FROM pg_catalog.pg_database AS d WHERE d.datname = pg_catalog.current_database()",
			[]
		),
		(rows) => String(rows[0]?.[0])
	)

/**
 * The entries pg_stat_statements holds of the database of oid `oid`, read on `statistics`, a session of the owner's
 * database, which alone holds the extension (@bjornpagen/testing/pg spec.ts preloadedLibraries).
 */
export const entriesOf = (statistics: PgConnection, oid: string): Effect.Effect<number, SqlError> =>
	Effect.map(
		statistics.queryValues(
			"SELECT pg_catalog.count(*)::pg_catalog.int4 FROM public.pg_stat_statements AS s WHERE s.dbid = $1::pg_catalog.oid",
			[oid]
		),
		(rows) => Number(rows[0]?.[0])
	)
