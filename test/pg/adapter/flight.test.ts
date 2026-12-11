import type { Reached } from "@bjornpagen/testing/features"
import { steeredAtList } from "@bjornpagen/testing/gen"
import { exact } from "@bjornpagen/testing/oracle"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Fiber, Formatter, Option } from "effect"
import { oneShotStatement } from "#adapter/wire/batch.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import {
	asSet,
	expressible,
	type ScriptedFeature,
	situations,
	space,
	sqlOver,
	unsettledAlone,
	writing,
	flightAims
} from "#test/pg/adapter/flight.fixtures.ts"
import { caseGen } from "#test/support/flight/cases.ts"
import type { Interruption } from "#test/support/flight/drive.ts"
import {
	callAnswers,
	callOf,
	fenceSql,
	type FlightCase,
	interruptionPoint,
	layoutOf,
	type Observation,
	observed,
	prologueIn,
	callStatements
} from "#test/support/flight/model.ts"
import { observationsOf, runScripted } from "#test/support/flight/run.ts"
import { runAlone } from "#test/support/pg.ts"
import { until } from "#test/support/pg/adapter/support.ts"
import { sealSession } from "#test/support/session-seal.ts"
import { testSql } from "#test/support/sql.ts"
import { clearRows, tablesGroup } from "#test/support/substrate/replace.ts"
import { freshSchema, Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"
import { backendCount, queriesSent, tappedSession } from "#test/support/wire-tap.ts"

/**
 * The scripted session against PostgreSQL observes what the server observes for every flight and interruption point the server can be made to show.
 *
 * Its pre-conversion budget: runs 25, coverage cases 200 (test/pg/adapter/flight.test.ts at 991e0f9ab).
 */
export const theScriptedSessionAgainstPostgreSQLObservesWhatTheServerObservesForEveryFlightAndInterruptionPointTheServerCanBeMadeToShow =
	property.explore(steeredAtList(caseGen(space), flightAims), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: situations satisfies ReadonlyArray<Reached<ScriptedFeature>>,
		check:
			({ substrate }, cx: Case<ScriptedFeature>) =>
			(sketch) =>
				Effect.provideServiceEffect(
					Effect.gen(function* () {
						const s = yield* Substrate
						const raw = yield* s.schema(freshSchema)
						const schema = quoteIdent(raw)
						for (const { sql, params } of fenceSql(raw, s.owner.role)) {
							yield* s.admin.query(sql, params)
						}
						const prologue = prologueIn(raw)
						yield* s.admin.query(`CREATE TABLE ${schema}."p" ("k" int4 PRIMARY KEY)`, [])
						yield* s.admin.query(`INSERT INTO ${schema}."p" ("k") VALUES (1)`, [])
						yield* s.admin.query(
							`CREATE TABLE ${schema}."t" ("label" text PRIMARY KEY, "ref" int4 NOT NULL REFERENCES ${schema}."p" DEFERRABLE INITIALLY DEFERRED)`,
							[]
						)
						yield* s.admin.query(
							`CREATE FUNCTION ${schema}."refuse"(code text) RETURNS text LANGUAGE plpgsql AS $$BEGIN RAISE EXCEPTION USING ERRCODE = code; END$$`,
							[]
						)
						/**
						 * A hold (flight.fixtures.ts sqlOver) as the scripted session's: it runs until a CancelRequest stops it,
						 * sleeping without end, and first says so on its own session, a NoticeResponse written ahead of the sleep
						 * behind every answer the server made before it, so the tap reads the server standing at the hold off
						 * the session's own stream (onServer's quiescent), every earlier answer recorded.
						 */
						const hold = `CREATE FUNCTION ${schema}."hold"(label text) RETURNS text LANGUAGE plpgsql AS $$BEGIN RAISE NOTICE 'hold'; PERFORM pg_catalog.pg_sleep('infinity'); RETURN label; END$$`
						yield* s.admin.query(hold, [])
						const table = `${schema}."t"`
						/**
						 * The case on a real session, held and interrupted where the scripted run was (drive.ts Interruption): its
						 * gate holds once the run's delivered answers have reached the client, and the interruption comes once the
						 * server is quiescent, in a hold, or reading from the client with every query the client sent answered,
						 * which it always comes to, so the wait ends whatever the product sent. There the real pair must stand as
						 * the scripted one did: the client sent the queries the scripted client had, over every flight, and the
						 * server answered those the scripted server had made. A count the client never sends (layoutOf's, both
						 * flights of an alongside call, where its end waits for a first flight the gate holds) is a red, never a
						 * wait.
						 *
						 * The call is the scope's, and the gate opens as the scope closes, before the call is interrupted and the
						 * session closed: a red that ends the scope while the gate holds and the server sits in a hold reports
						 * itself, the call's interruption cancelling the hold and reading its answers, where the session's close
						 * waited on a server that never reads its Terminate (census 7, f86afe8f3, a red judged hung). No
						 * CancelRequest's connection outlives the call.
						 */
						const onServer = (c: FlightCase, interruption: Interruption) =>
							Effect.scoped(
								Effect.gen(function* () {
									const sqlOf = sqlOver(schema, c)
									yield* clearRows(s.admin, tablesGroup([table]))
									const tapped = yield* tappedSession({
										cluster: s.cluster,
										database: s.database,
										role: s.owner.role,
										password: s.owner.password
									})
									const session = yield* sealSession(tapped.session, raw)
									const backend = yield* runAlone(
										session,
										oneShotStatement(testSql("SELECT pg_catalog.pg_backend_pid()::text"), [])
									)
									const pid = Number(backend.rows[0]?.[0])
									const mark = tapped.mark()
									if (interruption.at !== undefined) {
										tapped.gate.hold(interruption.at, { kind: "type", type: "Z" })
									}
									const fiber = yield* Effect.forkScoped(
										callOf(session, c.call, callStatements(c.call, sqlOf), prologue)
									)
									yield* Effect.addFinalizer(() =>
										Effect.sync(() => {
											tapped.gate.release()
										})
									)
									if (interruption.at !== undefined) {
										const held = yield* tapped.gate.holding.pipe(
											Effect.as(true),
											Effect.raceFirst(fiber.pipe(Fiber.await, Effect.as(false)))
										)
										if (held) {
											/**
											 * Whether the server is quiescent: in a hold, which the window shows by the hold's notice, behind
											 * every answer the server made before it on the same stream; or reading from the client with
											 * every query the client sent answered. Its wait is read before the traffic, so every query the
											 * client had sent by then is in the window its answers are counted against. A hold is never read
											 * off the server's wait (PgSleep), which another connection reports while the answers made
											 * before it may not have reached the tap yet: the window counted fewer than the server made
											 * (census 7, the server standing at 2 answers made of the scripted 4).
											 */
											const quiescent = Effect.gen(function* () {
												const rows = yield* s.admin.queryValues(
													"SELECT coalesce(wait_event::text, '') FROM pg_catalog.pg_stat_activity WHERE pid = $1::int4",
													[pid]
												)
												const waiting = rows[0]?.[0]
												const window = tapped.since(mark)
												return (
													backendCount(window, "N") > 0 ||
													(waiting === "ClientRead" &&
														backendCount(window, "Z") === queriesSent(window))
												)
											})
											yield* until(quiescent)
											const window = tapped.since(mark)
											const standing = {
												sent: queriesSent(window),
												made: backendCount(window, "Z")
											}
											const scripted = { sent: interruption.sent, made: interruption.made }
											const difference = exact.diff(scripted, standing)
											if (Option.isSome(difference)) {
												return yield* Effect.die(
													new Error(
														`the server stands unlike the scripted session after ${interruption.at} answers of the call's ${layoutOf(c.call).length} queries: ${difference.value}\nserver ${Formatter.format(standing)}, scripted ${Formatter.format(scripted)}`
													)
												)
											}
											/**
											 * The fork starts at once, so the call has taken the interruption when it returns: a call that
											 * cancels has retired its session, and the gate holds until its CancelRequest has reached the
											 * server, or the interruption has ended, when the call has nothing left to send; any other
											 * awaits the drain, with nothing to send.
											 */
											const interrupting = yield* Effect.forkChild(Fiber.interrupt(fiber), {
												startImmediately: true
											})
											const cancelling = session.state()
											if (cancelling === "retired" || cancelling === "ended") {
												yield* until(
													Effect.sync(
														() =>
															tapped.cancelsEnded() > 0 || interrupting.pollUnsafe() !== undefined
													)
												)
											}
											tapped.gate.release()
											yield* Fiber.join(interrupting)
										}
									}
									const exit = yield* Fiber.await(fiber)
									yield* until(Effect.sync(() => tapped.cancelsEnded() === tapped.cancels()))
									const committed = yield* s.admin.queryValues(
										`SELECT "label" FROM ${table} ORDER BY "label"`,
										[]
									)
									return observed(
										exit,
										Arr.map(committed, ([label]) => String(label)),
										session.state() !== "open",
										tapped.cancels()
									)
								})
							)
						/**
						 * One timing of a case on both sides: the server must agree with the scripted session, every field exact.
						 *
						 * A call that completed before k answers is the uninterrupted run; one that blocked before them is the run
						 * of a smaller k.
						 */
						const compare = (c: FlightCase, k: number | undefined, cx: Case<ScriptedFeature>) =>
							Effect.gen(function* () {
								const sqlOf = sqlOver(schema, c)
								const writes = writing(c)
								const run = runScripted(c, { interruptAfter: k }, sqlOf)
								const observations = observationsOf(c, run)
								if (observations === undefined) {
									return { blocked: true, at: undefined }
								}
								const scripted: Observation = asSet({
									...observations.run,
									committed: Arr.filter(observations.run.committed, (label) => writes.has(label))
								})
								const at = observations.interruption.at
								if (k !== undefined && (at === undefined || at < k)) {
									return { blocked: false, at }
								}
								const serverRows = yield* onServer(c, observations.interruption)
								const unsettled = unsettledAlone(
									c,
									callAnswers(c.call, run.session.flights(), observations.interruption).delivered,
									observations.interruption,
									scripted.cancelled
								)
								const settled = (o: Observation): Observation => ({
									...o,
									committed: Arr.filter(o.committed, (label) => !unsettled.has(label))
								})
								const server = settled(asSet(serverRows))
								const judged = settled(scripted)
								const difference = exact.diff(judged, server)
								if (Option.isSome(difference)) {
									return yield* Effect.die(
										new Error(
											`server disagrees with scripted: ${difference.value}\nserver ${Formatter.format(server)}, scripted ${Formatter.format(judged)}\ninterrupted after ${k ?? "no"} answers`
										)
									)
								}
								cx.note(`call ${c.call.kind} ${c.call.frame}`)
								const point = interruptionPoint(
									c.call,
									callAnswers(c.call, run.session.flights(), observations.interruption).delivered,
									observations.interruption
								)
								if (point !== "none") {
									cx.note(`interrupted ${point}`)
								}
								if (point !== "none" && scripted.committed.length > 0) {
									cx.note("committed after an interruption")
								}
								if (scripted.cancelled) {
									cx.note("cancel sent")
								}
								if (scripted.ending.kind === "failure") {
									cx.note(`ending ${scripted.ending.failure.tag}`)
								}
								return { blocked: false, at }
							})
						const resolved = expressible(sketch)
						const c = resolved

						yield* compare(c, undefined, cx)
						for (let k = 0; ; k++) {
							const ran = yield* compare(c, k, cx)
							if (ran.blocked || ran.at === undefined || ran.at < k) {
								return
							}
						}
					}),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				),
		oracle: {
			kind: "postgresql",
			name: "a real session interrupted at each answer, against the scripted session"
		},
		budget: { floor: 7, steered: 200 },
		kept: [
			{
				token: ReplayToken(
					"test/pg/adapter/flight.test.ts#theScriptedSessionAgainstPostgreSQLObservesWhatTheServerObservesForEveryFlightAndInterruptionPointTheServerCanBeMadeToShow:-:2.0.0.0.2.1.3.0.1.0"
				),
				reason:
					"census 7 at f86afe8f3, judged hung: a read's flight [rows s0, hold s1, rows s2] held after 1 answer read the server quiescent by its backend's wait, PgSleep, before the answers it made ahead of the hold reached the tap, so the window stood at 2 answers made against the scripted 4; the red's scope closed with the gate holding and the session's close waited on the backend's pg_sleep(60). A hold is read off its own notice now, and the gate opens as the scope closes (2 of 4 and 1 of 8 concurrent replays hung before)",
				since: "2026-11-30"
			}
		],
		kills: [
			{
				file: "test/pg/adapter/flight.test.ts",
				original:
					"\t\t\t\t\t\t\t\t\t\t\tconst scripted = { sent: interruption.sent, made: interruption.made }",
				replacement:
					"\t\t\t\t\t\t\t\t\t\t\tconst scripted = { sent: layoutOf(c.call).length, made: interruption.made }",
				why: "The server check expects every query of the call's layout sent at the interruption, an alongside call's end among them, where runAlongside sends its end in a second flight only once the client has read the first, which the gate holds: the count the wait for the server hung on before (bafa0de1c), now a red at the server's standing."
			}
		]
	})
