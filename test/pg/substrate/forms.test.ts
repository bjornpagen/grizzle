/**
 * The forms a grizzle case's database takes (test/support/substrate/substrate.ts): a clone of an installed template a
 * case (Substrate.fresh), and one owner transaction a case on the worker's own clone (Substrate.rolledBack). Each case
 * writes into what it was given and requires to find what its form promises: the template's installation and no row an
 * earlier case wrote, every login of the installation logging in with the credentials the case derives from the
 * member's owner password. A case that holds several fresh clones at once and a full pool's sessions beside them holds
 * every connection within its worker's budget, which each substrate widens by its own sessions. A case that turns
 * pg_stat_statements on in its fresh clone leaves none of the clone's entries once it is released.
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite, int } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Order, Scope } from "effect"
import { Db } from "#adapter/public/db.ts"
import { quoteIdent, quoteString } from "#compiler/core/text.ts"
import {
	immutableTriggerName,
	immutableTruncateTriggerName
} from "#compiler/physical/ddl/immutable.ts"
import {
	databaseOid,
	entriesOf,
	loggedIn,
	secondWorkTemplate,
	servedTemplate,
	servedWorld,
	heldWorkTemplates,
	olderSessions,
	oneOfCase,
	plannedIn,
	plannedOnceTemplate,
	trackingFeature,
	type TrackingFeature,
	trackingGen,
	trackingStatements,
	workTemplate,
	writtenAccounts
} from "#test/pg/substrate/forms.fixtures.ts"
import { pgCluster } from "#test/support/env.ts"
import { Account, Work } from "#test/support/fixtures/api/work.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { Served } from "#test/support/served-db.ts"
import { testPoolMax } from "#test/support/substrate/connections.ts"
import { connect } from "#test/support/substrate/session.ts"
import { baseSubstrate, Substrate } from "#test/support/substrate/substrate.ts"
import { withLayer } from "#test/support/with-layer.ts"

/** A case's own clone of an installed template holds its installation, no earlier case's rows, and its logins. */
export const freshInstalled = property.exhaust(finite(int(1, 4)), {
	needs: { work: Substrate.fresh(workTemplate) },
	situations: [],
	check:
		({ work }) =>
		(rows) =>
			Effect.gen(function* () {
				const { substrate, value } = yield* work
				yield* writtenAccounts(substrate.admin, value.installed, rows)
				yield* loggedIn(substrate, value.installed)
			}),
	oracle: { kind: "specification", name: "a case's clone holds its template's installation alone" },
	box: "every count of rows a case writes, one to four",
	kept: [],
	kills: [
		{
			file: "packages/engine/src/physical/install/compile.ts",
			original: "\t\tconst level = owned.levels[login.base.levels.length - 1]",
			replacement: "\t\tconst level = owned.levels[login.base.levels.length - 2]",
			why: "Operator mutant (bound) at packages/engine/src/physical/install/compile.ts:341 in admittedSettings: `1` becomes `2`; the property fails (lane CATCH, grizzle 0baff5d6)."
		}
	]
})

/**
 * A worker plans an installed template once, what it builds and what each case over a clone of it is bound by alike
 * (substrate.ts installTemplate, its plan memoized), where the worker that built a template planned it twice: once for
 * its build and once more to bind its cases, a compile of the whole installation each time. The template is one this
 * process alone opens, whose plan is a number it draws (forms.fixtures.ts plannedOnceTemplate), so its worker builds
 * it, and a case reads the number its clone holds beside the one it is bound by.
 */
export const aWorkerPlansATemplateOnceForItsBuildAndEveryCase = property.exhaust(
	finite(int(1, 2)),
	{
		needs: { planned: Substrate.fresh(plannedOnceTemplate) },
		situations: [],
		check:
			({ planned }) =>
			() =>
				Effect.gen(function* () {
					const { substrate, value } = yield* planned
					const installed = yield* plannedIn(substrate)
					assert.equal(
						installed,
						value,
						"the plan the template's build installed is the plan the worker binds its cases by"
					)
				}),
		oracle: {
			kind: "specification",
			name: "one plan a template a worker, its build's and its cases'"
		},
		box: "a worker's first and second case over its clone",
		kept: [],
		kills: [
			{
				file: "test/support/substrate/substrate.ts",
				original: "\t\t\t\t\tconst { digest, plan } = yield* planned\n",
				replacement:
					"\t\t\t\t\tconst { digest, plan } = yield* Effect.flatMap(templateDigest(database), (digest) => Effect.map(needFailedBy(spec.name, spec.plan(templateNames(digest))), (plan) => ({ digest, plan })))\n",
				why: "The build plans the template again rather than reading the worker's plan, so the worker that builds it plans it twice."
			}
		]
	}
)

/**
 * One owner transaction a case on the worker's own clone, rolled back after it, so the next finds no row of it, and
 * holding no transaction id until the case writes: a logical slot's making waits for every transaction holding one
 * (substrate.ts transactionBegan), so a case's transaction holds one only once its own write assigns it.
 */
/**
 * A case that holds `count` fresh clones at once, each of a template of its own and so a need of its own (a case's
 * need is one value however often it takes it), each its own substrate, and a full pool's sessions on one of them
 * (testPoolMax, one for each CPU of the run's allowance), on a worker that holds `held` clones of its own across its
 * cases (Substrate.rolledBack, each its reset connection open until the worker ends), holds every connection within its
 * worker's budget: each substrate widens the budget by its own sessions for its life (substrate.ts substrateHeld), and
 * each held clone by its reset connection for its life (substrate.ts heldTransactions), so the budget is what the
 * worker holds, its held clones' connections, its case's substrates' sessions and one pool, at any count and any width,
 * where one pool and one substrate's sessions were the whole budget and a case of five fresh databases under a 16-CPU
 * allowance asked past it (lowering and rule-seeding under grizzle.slice's quota, 2026-11-24), and the held clones of the
 * properties a warm worker readied before asked past it in the full suite (2026-12-07, ConnectionBudgetExhausted at 68).
 */
export const aCaseOfFreshSubstratesAndAFullPoolStaysWithinItsBudget = property.exhaust(
	finite((source): readonly [number, number] => [source.draw(int(1, 4)), source.draw(int(0, 4))]),
	{
		needs: {
			first: Substrate.fresh(heldWorkTemplates.first),
			second: Substrate.fresh(heldWorkTemplates.second),
			third: Substrate.fresh(heldWorkTemplates.third),
			fourth: Substrate.fresh(heldWorkTemplates.fourth),
			firstHeld: Substrate.rolledBack(heldWorkTemplates.first),
			secondHeld: Substrate.rolledBack(heldWorkTemplates.second),
			thirdHeld: Substrate.rolledBack(heldWorkTemplates.third),
			fourthHeld: Substrate.rolledBack(heldWorkTemplates.fourth)
		},
		situations: [],
		check:
			({ first, second, third, fourth, firstHeld, secondHeld, thirdHeld, fourthHeld }) =>
			([count, held]) =>
				Effect.gen(function* () {
					yield* Effect.forEach(
						Arr.take([firstHeld, secondHeld, thirdHeld, fourthHeld], held),
						(need) => Effect.scoped(Effect.asVoid(need)),
						{ discard: true }
					)
					const taken = yield* Effect.forEach(
						Arr.take([second, third, fourth], count - 1),
						(need) => need
					)
					const own = yield* first
					const { substrate } = Arr.lastNonEmpty(Arr.prepend(taken, own))
					const pool = yield* Effect.forEach(
						Array.from({ length: testPoolMax }, (_, at) => at),
						(at) =>
							connect(substrate.cluster, {
								database: substrate.database,
								credentials: substrate.owner,
								label: `pool ${at}`
							}),
						{ concurrency: "unbounded" }
					)
					const answered = yield* Effect.forEach(
						pool,
						(session) => session.queryValues("SELECT 1", []),
						{ concurrency: "unbounded" }
					)
					assert.deepEqual(answered.length, testPoolMax)
				}),
		oracle: {
			kind: "specification",
			name: "a case holding any count of fresh substrates at once and a full pool beside them, on a worker holding any count of clones of its own, opens every connection it asks for, its worker's budget granting each held clone's connection, each substrate's sessions and one pool"
		},
		box: "every count of fresh clones a case holds at once beside a full pool, one to four, each of a template of its own, by every count of clones its worker holds across its cases, none to four",
		kept: [],
		kills: [
			{
				file: "test/support/substrate/substrate.ts",
				original: "\tcluster.budget.widened(substrateConnections)\n",
				replacement: "\tEffect.void\n",
				why: "A worker's budget is one pool and a few sessions whatever its case holds, sized by the CPUs alone, so a case of several fresh substrates asks past it under a narrow allowance (lowering and rule-seeding under grizzle.slice's 16-CPU quota, 2026-11-24: ConnectionBudgetExhausted at 18); the property fails, its pool's sessions refused."
			},
			{
				file: "test/support/substrate/substrate.ts",
				original: "\t\t\t\t\tyield* cluster.budget.widened(heldCloneConnections)\n",
				replacement: "",
				why: "A worker's held clones draw their reset connections from the budget its cases are granted, as before: a warm worker holding the clones of the properties it readied leaves a case's full pool fewer than it was sized for (the full suite, 2026-12-07: ConnectionBudgetExhausted at 68 on this property's first case); the property fails at three held clones or more."
			}
		]
	}
)

export const rolledBack = property.exhaust(finite(int(1, 4)), {
	needs: { work: Substrate.rolledBack(workTemplate) },
	situations: [],
	check:
		({ work }) =>
		(rows) =>
			Effect.gen(function* () {
				const { connection, value } = yield* work
				const assigned = yield* connection.queryValues(
					"SELECT pg_catalog.pg_current_xact_id_if_assigned()::text",
					[]
				)
				assert.deepEqual(
					assigned,
					[[null]],
					"a case's transaction holds no transaction id before the case writes"
				)
				const visited = yield* connection.queryValues(
					"SELECT c.relname::text FROM pg_catalog.pg_class AS c WHERE c.relkind = 'r' AND c.relnamespace IN (SELECT oid FROM pg_catalog.pg_namespace WHERE nspname !~ '^pg_' AND nspname <> 'information_schema') AND NOT coalesce('autovacuum_enabled=false' = ANY (c.reloptions), false) ORDER BY 1",
					[]
				)
				assert.deepEqual(
					visited,
					[],
					"every table of a case's clone keeps autovacuum out (substrate.ts autovacuumOff), its sizes the case's alone"
				)
				const guards = yield* connection.queryValues(
					`SELECT g.tgname::text FROM pg_catalog.pg_trigger AS g WHERE g.tgrelid = ${quoteString(namesOf(value.installed).table(Account))}::pg_catalog.regclass AND g.tgname IN (${quoteString(immutableTriggerName)}, ${quoteString(immutableTruncateTriggerName)}) ORDER BY 1`,
					[]
				)
				assert.deepEqual(
					guards,
					Arr.map(
						Arr.sort([immutableTriggerName, immutableTruncateTriggerName], Order.String),
						(name) => [name]
					),
					"the closed table every case writes and the seat empties carries both its guards, the bracket around the seat's TRUNCATE (substrate.ts madeFresh) creating each again"
				)
				yield* writtenAccounts(connection, value.installed, rows)
			}),
	oracle: {
		kind: "specification",
		name: "a rolled-back case leaves its clone as its template, holds no transaction id it did not write for, finds every table of its clone kept from autovacuum, and finds the closed table it writes, which the seat empties after each case, guarded"
	},
	box: "every count of rows a case writes, one to four",
	kept: [],
	kills: [
		{
			file: "test/support/substrate/substrate.ts",
			original: "\t\t\t\t\t\t\t{ sql: autovacuumOff(cloneTables), params: [] },\n",
			replacement: "",
			why: "A clone's tables are left to autovacuum, as before: a VACUUM it starts on a table past its thresholds, every earlier case's rows dead and counted, writes the table's sizes into pg_class in place mid-case, and probe-share's judge read 384 rows at two shares against 192 at one under a 16-worker gate; the property fails, the clone's tables visited."
		},
		{
			file: "test/support/substrate/replace.ts",
			original: "\t\tbracket.before,\n",
			replacement: "",
			why: "The seat's reset TRUNCATEs outside the guard bracket: a closed relation's TRUNCATE guard refuses it (Account, which every case writes), so the clone cannot be reset and the property fails."
		},
		{
			file: "test/support/substrate/replace.ts",
			original: "\t\tbracket.after,\n",
			replacement: "",
			why: "The seat's reset lifts the guards of the closed tables it empties and never creates them again: the next case finds Account unguarded, its rows open to UPDATE, DELETE and TRUNCATE; the property fails."
		},
		{
			file: "test/support/substrate/substrate.ts",
			original:
				"\t\"SELECT pg_catalog.extract('epoch', pg_catalog.transaction_timestamp())::text\"",
			replacement: '\t"SELECT pg_catalog.pg_current_xact_id()::text"',
			why: "A case's transaction is named by its transaction id, read as it begins, as before: every rolled-back case holds one for its whole length, and a logical slot's making waits for it (EVALCOMPILE2's decoder-derivation: the slot's making held up behind rolled-back cases); this property fails."
		},
		{
			file: "packages/engine/src/physical/install/compile.ts",
			original: "\t\tconst level = owned.levels[login.base.levels.length - 1]",
			replacement: "\t\tconst level = owned.levels[login.base.levels.length - 2]",
			why: "Operator mutant (bound) at packages/engine/src/physical/install/compile.ts:341 in admittedSettings: `1` becomes `2`; the property fails (lane CATCH, grizzle 0baff5d6)."
		}
	]
})

/**
 * A rolled-back case runs on a session of its own (substrate.ts caseSession), younger than the clone's held session,
 * which resets the clone after each case: a session PostgreSQL keeps state in that no DISCARD frees and no rollback
 * undoes (the type cache, the compiled functions of every function a case created and called, and their saved plans),
 * so the held session shared by a worker's cases made each case's statements cost what every case before it left there
 * (per-evaluation's held session, 25 minutes in: 569 MB, a case's statements 611 ms against 42.7 ms on a new session).
 * Each case finds a session of its clone older than its own, the held one, and creates a function and calls it, leaving
 * its session such state.
 */
export const aRolledBackCaseRunsOnASessionOfItsOwn = property.exhaust(finite(int(1, 4)), {
	needs: { work: Substrate.rolledBack(workTemplate) },
	situations: [],
	check:
		({ work }) =>
		(calls) =>
			Effect.gen(function* () {
				const { connection, schema } = yield* work
				const older = yield* olderSessions(connection)
				assert.ok(
					older > 0,
					"the case's session is younger than the clone's held session, so no earlier case of its worker ran on it"
				)
				const allocated = yield* schema("session")
				const name = quoteIdent(allocated)
				yield* connection.query(`CREATE SCHEMA ${name}`, [])
				yield* connection.query(
					`CREATE FUNCTION ${name}.counted(n pg_catalog.int4) RETURNS pg_catalog.int4 LANGUAGE plpgsql AS $f$ BEGIN RETURN n + 1; END $f$`,
					[]
				)
				const answered = yield* connection.queryValues(
					`SELECT ${name}.counted(n) FROM pg_catalog.generate_series(1, ${calls}) AS n ORDER BY 1`,
					[]
				)
				assert.equal(answered.length, calls, "the case calls the function it created once per row")
			}),
	oracle: {
		kind: "specification",
		name: "every rolled-back case runs on a session younger than its clone's held session, which no earlier case ran on"
	},
	box: "every count of calls a case makes of the function it creates, one to four",
	kept: [],
	kills: [
		{
			file: "test/support/substrate/substrate.ts",
			original: "\t\t\t\tconst own = yield* caseSession(held, form)\n",
			replacement: "\t\t\t\tconst own = held.connection\n",
			why: "A worker's rolled-back cases share the clone's one held session, as before: every case after the first runs where the cases before it compiled their functions and cached their types, and per-evaluation's cases cost 14 times their statements' own on such a session; the property fails at the worker's first case, its session the clone's oldest."
		}
	]
})

/**
 * A login served over a case's own clone of a generated template (Served.of): its served layer connects to the clone
 * with the password its template derives, and its workload reads what the case wrote.
 */
export const served = property.exhaust(finite(int(1, 4)), {
	needs: { work: Served.of(servedWorld(Work).server, Substrate.fresh(servedTemplate)) },
	situations: [],
	check:
		({ work }) =>
		(rows) =>
			Effect.gen(function* () {
				const { substrate, installed, fixture } = yield* work
				yield* writtenAccounts(substrate.admin, installed, rows)
				const read = yield* Effect.scoped(
					Effect.gen(function* () {
						const db = yield* Db.open(fixture.login.roles.app, {})
						return yield* db.workload.accounts.once({ params: {}, facts: {} })
					})
				).pipe(withLayer(fixture.layer))
				assert.equal(read.size, rows, "the served login reads the case's accounts")
			}),
	oracle: { kind: "specification", name: "a served login reads its case's own clone" },
	box: "every count of rows a case writes, one to four",
	kept: [],
	kills: [
		{
			file: "packages/engine/src/physical/install/compile.ts",
			original: "\t\t\tb.names.digestDomain,\n\t\t\t...rosters,\n",
			replacement: "\t\t\tb.names.digestDomain,\n",
			why: "The installation's domains held without its rosters' domains and bits domains (physical/install/compile.ts installationOver), which what it installs after them reads; the property fails."
		}
	]
})

/**
 * A case's choice among a closed set of templates (Substrate.oneOf): each key a need of its own, of which a case takes
 * only the one it draws, holding that template's installation and no row of another case's.
 */
export const oneOfTemplates = property.exhaust(finite(oneOfCase), {
	needs: Substrate.oneOf({ first: workTemplate, second: secondWorkTemplate }, Substrate.fresh),
	situations: [],
	check:
		(work) =>
		([key, rows]) =>
			Effect.gen(function* () {
				const { substrate, value } = yield* work[key]
				yield* writtenAccounts(substrate.admin, value.installed, rows)
			}),
	oracle: {
		kind: "specification",
		name: "a case takes the one template it draws, as its own clone"
	},
	box: "each of the two templates, with every count of rows a case writes, one to four",
	kept: [],
	kills: [
		{
			file: "packages/engine/src/physical/install/compile.ts",
			original: "\t\tconst level = owned.levels[login.base.levels.length - 1]",
			replacement: "\t\tconst level = owned.levels[login.base.levels.length - 2]",
			why: "Operator mutant (bound) at packages/engine/src/physical/install/compile.ts:341 in admittedSettings: `1` becomes `2`; the property fails (lane CATCH, grizzle 0baff5d6)."
		}
	]
})

/**
 * A case that turns pg_stat_statements on in its fresh clone by a setting of the clone's own leaves no entry of the
 * clone's once it is released: its substrate resets them as the case's scope closes (substrate.ts
 * trackedStatementsReset), where they outlived the clone's drop, and the entries of the clones a worker's cases counted
 * in filled pg_stat_statements.max, which evicted a later case's own (rule-delta-reads.test.ts, lane MIGRATE). Each
 * case turns it on in its clone or not, as the clone's setting or the owner's in it, at either level, runs a statement
 * on a session of the clone's that begins after, finds its clone's statements counted exactly where it turned it on,
 * releases its clone, and finds none of them left.
 */
export const trackedStatementsLeaveWithTheirCase = property.exhaust(finite(trackingGen), {
	needs: { clone: Substrate.fresh(baseSubstrate) },
	situations: [
		"untracked",
		"tracked by the database at top",
		"tracked by the database at all",
		"tracked by the owner in the database at top",
		"tracked by the owner in the database at all"
	] satisfies ReadonlyArray<Reached<TrackingFeature>>,
	check:
		({ clone }, k: Case<TrackingFeature>) =>
		(tracking) =>
			Effect.gen(function* () {
				const outer = yield* Effect.scope
				const { statistics, oid } = yield* Effect.scoped(
					Effect.gen(function* () {
						const { substrate } = yield* clone
						const statistics = yield* Scope.provide(
							connect(substrate.cluster, {
								database: pgCluster.owner,
								credentials: substrate.owner,
								label: "statement statistics"
							}),
							outer
						)
						const oid = yield* databaseOid(substrate.admin)
						for (const sql of trackingStatements(substrate.database, tracking)) {
							yield* substrate.admin.query(sql, [])
						}
						const counted = yield* connect(substrate.cluster, {
							database: substrate.database,
							credentials: substrate.owner,
							label: "counted"
						})
						yield* counted.queryValues("SELECT 1", [])
						const held = yield* entriesOf(statistics, oid)
						assert.equal(
							held > 0,
							tracking !== "untracked",
							`the clone's statements are counted exactly where the case turned pg_stat_statements on: ${held} entries`
						)
						return { statistics, oid }
					})
				)
				const left = yield* entriesOf(statistics, oid)
				assert.equal(left, 0, "no entry of the released clone's is left")
				k.note(trackingFeature(tracking))
			}),
	oracle: {
		kind: "specification",
		name: "a case's clone leaves no statement statistics past the case, whatever setting of the clone's own counted them"
	},
	box: "no tracking, and tracking as the clone's setting or the owner's in it, at top and at all",
	kept: [],
	kills: [
		{
			file: "test/support/substrate/substrate.ts",
			original: "\t\tyield* Effect.addFinalizer(() => trackedStatementsReset(cluster, admin))\n",
			replacement: "",
			why: "A case's substrate leaves the entries pg_stat_statements holds of its clone, as before: they outlive the clone's drop, and a worker's clones' entries filled pg_stat_statements.max and evicted a later case's own (rule-delta-reads, lane MIGRATE, 9 then 10); the property fails at its first tracked case."
		},
		{
			file: "test/support/substrate/substrate.ts",
			original: "s.setdatabase = d.oid AND",
			replacement: "s.setdatabase = d.oid AND s.setrole = 0 AND",
			why: "Only the clone's own setting counts as turning pg_stat_statements on there, not the owner's in it (ALTER ROLE ... IN DATABASE), so a case that turns it on for the owner alone leaves its entries; the property fails."
		},
		{
			file: "test/support/substrate/substrate.ts",
			original: "c.setting <> 'pg_stat_statements.track=none'",
			replacement: "c.setting = 'pg_stat_statements.track=all'",
			why: "Only tracking of every statement counts as turning pg_stat_statements on, not of top-level ones, so a case that counts its top-level statements leaves their entries; the property fails."
		}
	]
})
