import { assert } from "@bjornpagen/testing/assert"
/**
 * Planned queries per action bounded by the compile: one call of a program makes at most as many pg_stat_statements
 * entries as plannedQueriesOf states for its member (adapter/public/compile.ts, engine plan/planned.ts), at each user it
 * runs as and each level, its stand-ups among it, included: a session's first call by the first form, its reap window's
 * read and its seal among it, and a later call on the same session by the warm form, the hot path's budget; each by its
 * outcome, a call that succeeds by the success bound, which allows for no RAISE and no refusal's statements, a read's
 * first call exactly, and a refused one by the refused bound. A test that measures a call by
 * pg_stat_statements, resetting it before the call, sizes pg_stat_statements.max by the bound and loses no entry: qti-pie's
 * work budget bounded it by lexing its migrations' PL/pgSQL, 411,162 entries over its result composition, about 200 MB
 * of shared memory, nearly all an over-count.
 *
 * The bound is the call's statements, each as the user that runs it, and every query PostgreSQL plans behind them, read
 * off the installation's own statements (physical/planned/graph.ts): each function body the call reaches, a trigger's
 * for its event, each referential action, each queries' identity the jumble's. It is loose by what a call may plan and
 * this one did not: the RAISE options of the one refusal a call may meet, a judge's TRUNCATE of a delta past the pages
 * its emptying keeps, a branch over rows a call did not write, the forms a single statement's batched executions may
 * send, a ROLLBACK and a refusal's diagnosis; and by queries PostgreSQL jumbles alike that the graph names apart.
 *
 * Each case: a drawn schema and workload (planned-queries.fixtures.ts), installed as generate drafts and serves it, each
 * call on a brand-new backend, then again on the same session, each after pg_stat_statements_reset of the case's
 * database: reads, a lawful insert of every
 * member, an insert a rule over a query refuses where one holds, and a put and a delete of each mutable member.
 *
 * Oracle: PostgreSQL's pg_stat_statements, track all and track_planning on, every entry of the case's database a call
 * made, by its user and its level.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Number as Num } from "effect"
import {
	measured,
	type PlannedFeature,
	planGen
} from "#test/pg/plan-bounds/planned-queries.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** One call makes no more pg_stat_statements entries, at any user and level, than its member's planned bound: a
 * session's first call its first form's, a later call on the same session its warm form's, the hot path's budget. */
export const aCallMakesNoMoreStatementEntriesThanItsPlannedBound = property.exhaust(
	finite(planGen),
	{
		box: "one to three members, each mutable or not and every one past the first a child or not, with no join or a join checked or not",
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"a rule over a query judged",
			"a refused write",
			"a mutable fact put",
			"a referenced row deleted",
			"a stored join kept",
			"a read",
			"a paged read"
		] satisfies ReadonlyArray<Reached<PlannedFeature>>,
		check:
			({ substrate }, c: Case<PlannedFeature>) =>
			(s) =>
				Effect.gen(function* () {
					const calls = yield* measured(s, c.note)
					for (const call of calls) {
						const bound = call.bound
						assert.ok(
							bound.kind === "bounded",
							`${call.program} is bounded: ${Formatter.format(bound)}`
						)
						for (const [made, outcomes, which] of [
							[call.first, bound.first, "a session's first call"],
							[call.warm, bound.warm, "a warm call"]
						] as const) {
							const entries = outcomes[made.outcome]
							const form = `${which} that ${made.outcome === "succeeds" ? "succeeds" : "is refused"}`
							const total = Num.sumAll(made.entries.values())
							const texts = Arr.join(made.texts, "; ")
							assert.ok(
								total <= entries.queries,
								`${call.program}, ${form}, made ${String(total)} entries past its bound ${String(entries.queries)}: ${texts}`
							)
							/**
							 * The call as it ran: a read's bound, which writes nothing and sends its one text, a paged
							 * read's its window's; a write's count of the writes it made and the texts its own statements
							 * sent (realizedQueriesOf), its frame's and what the graph reaches counted by grizzle, a refused
							 * call's to its refusal, as PostgreSQL's ErrorResponse names it: its count is its entries, total
							 * and at every user and level, so the graph decides every branch the call met.
							 */
							const realized = made.realized
							assert.ok(realized.kind === "counted", `${call.program} is counted as it ran`)
							const exact = realized.entries
							assert.ok(
								total === exact.queries,
								`${call.program}, ${form}, made ${String(total)} entries where its count as it ran is ${String(exact.queries)}: DEBUGLEVELS ${JSON.stringify([...made.entries])} vs ${JSON.stringify(exact.by)} :: ${texts}`
							)
							for (const user of ["login", "role", "owner"] as const) {
								for (const level of ["top", "nested"] as const) {
									const at = made.entries.get(`${user} ${level}`) ?? 0
									assert.ok(
										at <= entries.by[user][level],
										`${call.program}, ${form}, made ${String(at)} entries as the ${user} at the ${level} level, past its bound ${String(entries.by[user][level])}: ${texts}`
									)
									assert.ok(
										at === exact.by[user][level],
										`${call.program}, ${form}, made ${String(at)} entries as the ${user} at the ${level} level where its count as it ran is ${String(exact.by[user][level])}: ${texts}`
									)
								}
							}
						}
					}
				}).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "postgresql",
			name: "pg_stat_statements, track all and track_planning on, every entry of the case's database one call on a brand-new backend made after its reset, by user and level"
		},
		show: Formatter.format,
		kept: [
			{
				token: ReplayToken(
					"test/pg/plan-bounds/planned-queries.test.ts#aCallMakesNoMoreStatementEntriesThanItsPlannedBound:-:0.0.0"
				),
				reason:
					"a read's first call that succeeds made 12 entries where its count as it ran was 13: the walk counted the snapshot guard's verdict query, which the entry runs only to refuse (deploy/ledger/ledger.ts plannedEntry; main 52a502be through d75e0a0d)",
				since: "2026-12-11"
			},
			{
				token: ReplayToken(
					"test/pg/plan-bounds/planned-queries.test.ts#aCallMakesNoMoreStatementEntriesThanItsPlannedBound:-:0.0.1.1"
				),
				reason:
					"insertAll's first call that succeeds made 30 entries where its count as it ran was 32, 6 as the owner at the top level where 8 were counted: the walk took the rule judge's nested-firing branch (`IF pg_trigger_depth() > 1`, its marker's INSERT and DELETE, 383dcc40), which a judge a call's COMMIT fires never runs",
				since: "2026-12-11"
			},
			{
				token: ReplayToken(
					"test/pg/plan-bounds/planned-queries.test.ts#aCallMakesNoMoreStatementEntriesThanItsPlannedBound:-:1.1.0.1.0"
				),
				reason:
					"insertAll's first call that succeeds, a child member a rule over a query reads, made 16 entries where its count as it ran was 17: the row probe's recheck (`IF FOUND THEN IF EXISTS`) ran only where its candidates query found a row, the data's answer, which no realization carries; the recheck is now part of the probe's one query (physical/ddl/rules.ts violation)",
				since: "2026-12-11"
			}
		],
		kills: [
			{
				file: "packages/engine/src/program/planned.ts",
				original: "\t\tthis.#began(step, user, unit)\n\t\tif (!this.stopped) {\n",
				replacement: "\t\tthis.#began(step, user, unit)\n\t\tif (true) {\n",
				why: "A statement a refusal stopped inside counts its execution: pg_stat_statements stores an entry's call only as its executor ends (pgss_ExecutorEnd), so the refused insert's judge, its part's PERFORM and its upkeep's INSERT, each in progress as the CHECK refuses, make no entry, which the count as it ran then holds past its entries (the kept case 0.0.1.1's refused insertAll)."
			},
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original:
					'\t\t\t\t\t\t? violation(\n\t\t\t\t\t\t\t\tcompiled.statement,\n\t\t\t\t\t\t\t\tstanding(defined(ofNews, "a block of news takes a selection of news"))\n\t\t\t\t\t\t\t)\n\t\t\t\t\t\t: compiled.statement,\n\t\t\t\t\t[raise]\n',
				replacement:
					'\t\t\t\t\t\t? compiled.statement\n\t\t\t\t\t\t: compiled.statement,\n\t\t\t\t\tside === "added"\n\t\t\t\t\t\t? [{ kind: "if", branches: [{ condition: standing(defined(ofNews, "a block of news takes a selection of news")), body: [raise] }], else: [] }]\n\t\t\t\t\t\t: [raise]\n',
				why: "The row probe's recheck stands apart again, an IF run only where its candidates query found a row: a session's first insert of a child member, which finds none, makes one entry fewer than its count as it ran (the kept case 1.1.0.1.0)."
			},
			{
				file: "packages/engine/src/physical/planned/graph.ts",
				original: '\t\trunner.fires === "deferred" &&\n',
				replacement: '\t\trunner.fires === "immediate" &&\n',
				why: "A deferred trigger's test of its own depth goes undecided: the walk counts the rule judge's nested-firing branch, two entries no COMMIT makes (the kept case 0.0.1.1)."
			},
			{
				file: "packages/engine/src/program/planned.ts",
				original:
					'\t\tw.refusal(plannedOf(new ReachOf().statement(session.prologue.refusal).reach(), noPins), "role")\n',
				replacement:
					'\t\tconst refusalReach = plannedOf(new ReachOf().statement(session.prologue.refusal).reach(), noPins)\n\t\tw.reach(refusalReach, "role", false, refusalReach, "all")\n',
				why: "The guard's call, which the entry runs only to refuse, is walked as reached by every call: a read's first call that succeeds is counted one entry more than it made (the kept case)."
			},
			{
				file: "packages/engine/src/physical/planned/graph.ts",
				original: '\t\t\town.kind === "frame" || reads.field\n',
				replacement: "\t\t\ttrue\n",
				why: "Every query that reads a variable is keyed by its function's whole frame, where PostgreSQL jumbles each variable by its datum number and type: two tables' captures' alike log INSERTs, one query id, are counted as two, past an insert of two members' exact count as it ran."
			},
			{
				file: "packages/engine/src/physical/planned/graph.ts",
				original: 'new Set([\n\t"ctid",\n',
				replacement: 'new Set([\n\t"__no_system_column",\n',
				why: "A relation read by its tuple id alone keeps its name, where PostgreSQL jumbles it by its alias: two tables' rows' clearings, one query id, are counted as two, past an insert of two members' exact count as it ran."
			},
			{
				file: "packages/engine/src/physical/planned/graph.ts",
				original: "\t\t\t? tag < condition.right.value.value\n",
				replacement: "\t\t\t? undefined\n",
				why: "The judge's dispatch over a walked tag decides none of its tests, so each tag's walk reaches every table's leaf: a table the call never wrote is cleared, past a write of one member's exact count as it ran beside another the judge reads."
			},
			{
				file: "packages/engine/src/physical/planned/graph.ts",
				original: "\t\t\twalked: walkOutline(\n\t\t\t\toutline,\n",
				replacement: '\t\t\twalked: (shape.kind === "capture" ? (_o: unknown, _r: unknown, _d: unknown) => ({ steps: [] }) : walkOutline)(\n\t\t\t\toutline,\n',
				why: "The rule judge's captures plan nothing: every capture's query of the rows its statement wrote, its log of them and its move of the arm, leaves the count, and a write of a captured table makes more entries as the installation's owner than its bound."
			},
			{
				file: "packages/engine/src/program/planned.ts",
				original: "\t\t\tif (may !== false) {\n",
				replacement: "\t\t\tif (may === true) {\n",
				why: "A branch the judge's deltas guard is walked only where its test surely holds, which no write makes it: the judge's parts and probes and the captures' logging leave the bound, and a write of a judged table makes more entries as the owner than its bound."
			},
			{
				file: "packages/engine/src/program/planned.ts",
				original: "\t\t\t\treturn firing >= when.atLeast\n",
				replacement: "\t\t\t\treturn true\n",
				why: "A capture's every place among its transaction's firings is one it reaches: its log chaining's branches for a second and a later firing are counted for a call that fires it once, past the exact count of a write of one member over a stored join."
			},
			{
				file: "packages/engine/src/program/planned.ts",
				original:
					'\t\tconst guards: Guards = !trigger.capture ? "all" : rows ? (this.firings += 1) : "none"\n',
				replacement:
					'\t\tconst guards: Guards = !trigger.capture ? "all" : rows ? (this.firings += 1) : "all"\n',
				why: "A capture fired by a write of no row takes its delta's guard as though its event wrote rows: an upsert's insert, which met its row stored and updated it, logs nothing, yet its count as it ran counts the insert branch's log, one owner entry past the put's exact count."
			},
			{
				file: "packages/engine/src/program/planned.ts",
				original: '\t\t\t\t\twhen.side === "added" ? ["insert", "update"] : ["delete", "update"]\n',
				replacement: '\t\t\t\t\t["insert", "update", "delete"]\n',
				why: "A part's netted delta holds rows of either side wherever its table was written: a delete's netting leaves no added row standing, yet a part's rule or upkeep over the added side is counted, past a delete's exact count as it ran."
			},
			{
				file: "packages/engine/src/program/planned.ts",
				original:
					'\t\tconst guards: Guards = !trigger.capture ? "all" : rows ? (this.firings += 1) : "none"\n',
				replacement:
					'\t\tconst guards: Guards = !trigger.capture ? "all" : rows ? "all" : "none"\n',
				why: "Each capture takes every place among the transaction's firings: the second capture's chaining of a slot without a head is counted of the first too, past an insert of two members' exact count as it ran."
			},
			{
				file: "packages/engine/src/physical/planned/graph.ts",
				original: '\t\treturn table === undefined ? undefined : { kind: "written", table }\n',
				replacement: "\t\treturn undefined\n",
				why: "A part's test of a table's tag among the transaction's is decided by nothing: the netting of a table the call never wrote is counted, past a write of one member's exact count as it ran beside another the judge reads."
			},
			{
				file: "packages/engine/src/physical/planned/graph.ts",
				original: "const executed = (e: Expr): boolean => holdsSubquery(e)\n",
				replacement: "const executed = (_: Expr): boolean => true\n",
				why: "Every PL/pgSQL expression counted as a query a call runs: a simple expression, the guard's test of its verdict among them, runs outside the executor and makes no call, so a read's bound counts entries it never makes, past its exact count."
			},
			{
				file: "packages/engine/src/program/planned.ts",
				original: "(first ? sessionFrame.length + preparedLoginFrame.length : 0)",
				replacement: "(first ? sessionFrame.length : 0) + preparedLoginFrame.length",
				why: "A warm call's fence counted: a prepared utility statement makes a call at its first run in a session alone, so a warm read's bound counts one entry as the login it never makes, past its exact count."
			},
			{
				file: "packages/engine/src/program/planned.ts",
				original: `const sessionFrame = [queryStatement("the reap window's read"), queryStatement("the seal")] as const`,
				replacement: `const sessionFrame = [queryStatement("the reap window's read")] as const`,
				why: "A session's first call's frame counts no seal: its first call sends it as the login beside its reap window's read, one top-level entry past its bound, which a read's, sending no ROLLBACK, holds exactly."
			},
			{
				file: "packages/engine/src/program/planned.ts",
				original: "\t\t\t\t: 0)\n",
				replacement: '\t\t\t\t\t: level === "nested" && met.size > 0 ? -1 : 0)\n',
				why: "A successful call makes one nested query more than its bound counts: a read's first call, which its bound holds exactly, is past it at the level its bodies' queries run, where a RAISE's options allowed for in the success bound hid it."
			},
			{
				file: "packages/engine/src/program/planned.ts",
				original: '\t\t\tw.reach(sealReach, "login", false, sealReach, "all", noUnit)\n',
				replacement: "",
				why: "The seal's body plans nothing: its read of the backend's start, its INSERT of the session's row and its test of the secret are three entries as the installation's owner, past a session's first call's bound."
			},
			{
				file: "packages/engine/src/program/planned.ts",
				original: '\t\tw.reach(prologueReach, "role", false, prologueReach, "all", noUnit)\n',
				replacement:
					'\t\tif (of === "first") {\n\t\t\tw.reach(prologueReach, "role", false, prologueReach, "all", noUnit)\n\t\t}\n',
				why: "A warm call's prologue plans nothing: the claims entry's check of the session's secret and its setting of the claims, which every transaction runs, are two entries as the installation's owner past the warm bound, the hot path's budget."
			},
			{
				file: "packages/engine/src/program/planned.ts",
				original: '\t\t\ttop: frame.role + texts + reached("role", "top"),\n',
				replacement: '\t\t\ttop: frame.role + reached("role", "top"),\n',
				why: "A call's own texts leave its top-level entries as its role: its bound and its count as it ran count fewer entries than each read's and write's statements make. The count as it ran took the role's top-level entries from the measurement itself until grizzle computed them, so this mutant survived."
			},
			{
				file: "packages/engine/src/program/planned.ts",
				original: '\treturn { frame: { kind: "read" }, texts: 1, reach: reach.reach(), pins }\n',
				replacement:
					'\treturn { frame: { kind: "read" }, texts: statements.length, reach: reach.reach(), pins }\n',
				why: "A paged read charged a text for every window's statement, where a call sends one window's: its bound counts entries its call never makes, past the exact count of a read that succeeds."
			}
		]
	}
)

/**
 * Every statement one call runs as its role at the top level is one statementsOf gives its member, its frame's aside:
 * a call that succeeds, a session's first and a later one, runs each by the query id of a statement of one of its
 * member's ways (adapter/public/compile.ts statementsOf), or its login's prologue, or COMMIT, a SET CONSTRAINTS
 * IMMEDIATE, a utility statement, by its text; and every other statement statementsOf gives is one PostgreSQL prepares
 * and plans, its EXPLAIN stating its query id. A paged read's ways are its windows', each the one statement a call of
 * that window sends (adapter page/execute.ts windowStatement), no whole read of its query among them. So a budget
 * that plans or counts what a call sends reads statementsOf and misses no statement: its read's, its stratum's writes
 * and fills, its borrow and guard, its read-backs and its SET CONSTRAINTS IMMEDIATE.
 */
export const aCallRunsAsItsRoleOnlyTheStatementsStatementsOfGivesItsMember = property.exhaust(
	finite(planGen),
	{
		box: "one to three members, each mutable or not and every one past the first a child or not, with no join or a join checked or not",
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"a rule over a query judged",
			"a mutable fact put",
			"a stored join kept",
			"a read",
			"a paged read"
		] satisfies ReadonlyArray<Reached<PlannedFeature>>,
		check:
			({ substrate }, c: Case<PlannedFeature>) =>
			(s) =>
				Effect.gen(function* () {
					const calls = yield* measured(s, c.note)
					for (const call of calls) {
						const stated = new Set([call.frame.enter, ...Arr.flatMap(call.ways, (w) => w.queryIds)])
						assert.ok(
							!stated.has(undefined),
							`${call.program}'s every statement is planned with a query id`
						)
						if (call.program === "page0") {
							assert.ok(
								Arr.every(call.ways, (w) => w.way.call.kind === "page"),
								`${call.program}'s every way is a window's, the one statement a call of it sends: ${Arr.join(
									Arr.map(call.ways, (w) => w.way.call.kind),
									", "
								)}`
							)
						}
						for (const made of [call.first, call.warm]) {
							if (made.outcome !== "succeeds") {
								continue
							}
							for (const ran of made.asRole) {
								assert.ok(
									ran.query === call.frame.commit ||
										stated.has(ran.queryId) ||
										stated.has(ran.query),
									`${call.program} ran as its role a statement statementsOf does not give it: ${ran.query}`
								)
							}
						}
					}
				}).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "postgresql",
			name: "pg_stat_statements, every top-level entry of the call's role one call on a brand-new backend and a later one made after its reset, by query id, and the query identifier EXPLAIN (VERBOSE) of an EXECUTE gives each statement statementsOf gives, prepared"
		},
		show: Formatter.format,
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/statements.ts",
				original:
					'\t...(change.program.immediate.kind === "set"\n\t\t? [sent(change.program.immediate.text, "immediate")]\n\t\t: [])\n',
				replacement: "",
				why: "A ChangeSet's SET CONSTRAINTS IMMEDIATE left out of its statements: an insert of a member whose foreign key to the first is deferred runs it as its role before COMMIT, a statement statementsOf no longer gives."
			},
			{
				file: "packages/engine/src/program/statements.ts",
				original: "\t...change.program.statements.map(writeStatement),\n",
				replacement:
					'\t...change.program.statements.filter((s) => s.kind === "parted").map(writeStatement),\n',
				why: "A ChangeSet's whole statements left out, its single statements alone given: its write actions', borrow's and fills' statements run as its role and statementsOf no longer gives them."
			},
			{
				file: "packages/engine/src/program/statements.ts",
				original: '\t\t\t\tcall: { kind: "page", window },\n',
				replacement:
					'\t\t\t\tcall: window === "first" ? { kind: "read" } : { kind: "page", window },\n',
				why: "A paged read's ways list a whole read of its query beside its windows, a way no call of it runs: a budget reading statementsOf plans and counts a call it never makes."
			}
		]
	}
)
