/** What the property of founding.test.ts reads: its shape, its box of races, and a race's run through the serial reference. */

import { defined } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, Formatter, String as Str } from "effect"
import { quoteIdent } from "#compiler/core/text.ts"
import { foundingTableOf } from "#compiler/physical/ddl/seal.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { Logic } from "#compiler/public/compute.ts"
import { bool, int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import {
	check,
	contained,
	derived,
	login,
	mutable,
	on,
	relation,
	role,
	schema,
	unit,
	wholeEntriesOf
} from "#compiler/public/schema.ts"
import { workload } from "#compiler/public/workload.ts"
import {
	callStatements,
	type InstalledShape,
	type Shape,
	shapeTemplate,
	writeBegin
} from "#test/pg/isolation/support/race.ts"
import { replaceMigrated } from "#test/support/install-migrate.ts"
import { openActors, textOfValue } from "#test/support/schedules/actors.ts"
import { every, everyRelation, exploreEnv } from "#test/support/schedules/interleave.ts"
import { type Explained, type RaceTxn, runSerialRace } from "#test/support/schedules/serial.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

const Test = relation("Test", { p: int4, ok: bool }, ["p"])
const Member = relation("Member", { p: int4, ip: int4, doc: int4, x: int4 }, ["p", "ip", "doc"])
const Session = relation("Session", { l: int4, s: int4, p: int4 }, ["l", "s"])
const Answer = relation("Answer", { l: int4, ip: int4, doc: int4, n: int4 }, ["l", "ip", "doc"])

/** The package both calls name. */
const p = 1
/** The member's bound the publisher founds, below the learner's answer, so the two calls' rows together break In_time. */
const bound = 4
/** The learner's answer, past the member's bound. */
const answered = 5

/**
 * The shape of qti-pie's ledger catRecord beside its package's founding (deb6e952, borrows.ts foundingBars), under the
 * name `name`: the sealed unit P(p) holds Test(p, ok) and Member(p, ip, doc, x), the base facts the publisher's
 * founding inserts, and Shipped(p), Test's packages that ship, stored there, written at the founding's COMMIT, as
 * DeliveredTest is. A level above, the unit L(l) holds Session(l, s, p), contained at p in Shipped, a containment
 * checked at COMMIT, as CatSectionRequest is in DeliveredTest, and Answer(l, ip, doc, n), mutable. Answered joins a
 * sitting's answers to the package's members, and the law In_time, a check over it, holds each answer at its member's
 * bound. The publisher's `found` inserts the Test and Member its facts hold; the learner's `sit` inserts the Session and
 * puts the Answer its facts hold, the race's at p, the answer past the member's bound. The founding needs no borrow of
 * In_time (the founding proof), and `sit` borrows P shared at its Session's package (takeUpkept), so the two are serial
 * at p.
 */
const foundingShape = (name: string): Shape => {
	const Base = schema(name, [Test, Member], [unit.sealed("P", { p: int4 }, "keyed")])
	/** The packages whose test ships: a filter of Test under P, stored there. */
	const Shipped = derived(
		"Shipped",
		query(Base).rule((r) => {
			const { p: pk } = v(Test, "t")
			return r.match(Test, { p: pk, ok: true }).find({ p: pk })
		})
	)
	const Content = schema.extend(
		[Base],
		`${name}_1`,
		[Shipped, Session, Answer],
		[
			unit("L", { l: int4 }, "keyed"),
			mutable(Answer),
			contained(on(Session, "p"), on(Shipped, "p"))
		]
	)
	/** Each answer of a learner's sitting beside its member's bound, named so In_time's probe sorts before the containment's. */
	const Answered = derived(
		"Answered",
		query(Content).rule((r) => {
			const { l, s, p: pk } = v(Session, "s")
			const { ip, doc, n } = v(Answer, "a")
			const { x } = v(Member, "m")
			return r
				.match(Session, { l, s, p: pk })
				.match(Answer, { l, ip, doc, n })
				.match(Member, { p: pk, ip, doc, x })
				.find({ l, ip, doc, n, x })
		})
	)
	const S = schema.extend(
		[Content],
		`${name}_2`,
		[Answered],
		[check("In_time", Answered, (t) => Logic.le(t.n, t.x))]
	)
	const publisher = role(S, "publisher", wholeEntriesOf(S), {
		writes: { Test: "insert", Member: "insert" },
		contexts: [],
		scope: {}
	})
	const learner = role(S, "learner", wholeEntriesOf(S), {
		writes: { Session: "insert", Answer: "write" },
		contexts: [],
		scope: {}
	})
	return {
		schema: S,
		roles: { publisher, learner },
		login: login(S, "app", [publisher, learner], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: [
				workload(publisher, {
					found: ChangeSet.empty(publisher).insert(Test, []).insert(Member, [])
				}),
				workload(learner, {
					sit: ChangeSet.empty(learner).insert(Session, []).put(Answer, [])
				})
			]
		})
	}
}

/** The founding shape installed once per member as `grizzle generate` drafts and serves it (race.ts shapeTemplate). */
export const foundingTemplate = shapeTemplate(import.meta, "founding", foundingShape)

/**
 * How the race reaches the one window the learner's borrow closes, inside its COMMIT, between its judge's probe of
 * In_time, which reads Member, and its probe of Session's containment, which reads Shipped, each at a snapshot of its
 * own (physical/ddl/rules.ts, rules probed in trigger-name order, Answered's before Session's): `commit`, the two calls
 * alone, each judged at its COMMIT, as a served write is; or `window`, the founding judged at the end of its statements
 * (SET CONSTRAINTS ALL IMMEDIATE, as a direct transaction of its role may), so its upkeep writes Shipped before its
 * COMMIT, beside a third session, the owner's, that locks Shipped ACCESS EXCLUSIVE and rolls back: a learner's
 * containment probe that waits on it waits behind it until the founding has committed, so the founding's COMMIT can
 * stand between the learner's two probes.
 */
const windows = ["commit", "window"] as const
type Window = (typeof windows)[number]

/** A race of the publisher's founding of P at p and the learner's sitting at p, reaching the window as it says. */
interface FoundingRace {
	readonly window: Window
}

/** The box, exhausted: how the race reaches the window. */
export const foundingRaces: Gen<FoundingRace> = (s) => ({ window: s.draw(element(windows)) })

export type FoundingFeature =
	| `reached by ${Window}`
	| "a step that waited on another session's lock"
	| "the founding committed"
	| "the sitting committed"
	| "the sitting refused by its containment"
	| "the sitting refused by In_time"

/**
 * What a run the serial reference explained reached: a step that waited on another session's lock; each call
 * committed; the sitting refused by its containment (23503) or by In_time (23514).
 */
const runFeatures = <A>(explained: Explained<A>): ReadonlyArray<FoundingFeature> => {
	const failed = Arr.flatMap([...explained.ends.values()], (end) =>
		end.kind === "failed" && end.failure._tag === "PgError" ? [end.failure.fields.code] : []
	)
	return [
		...(explained.run.waits.length > 0
			? (["a step that waited on another session's lock"] as const)
			: []),
		...(explained.ends.get("publisher")?.kind === "committed"
			? (["the founding committed"] as const)
			: []),
		...(explained.ends.get("learner")?.kind === "committed"
			? (["the sitting committed"] as const)
			: []),
		...(Arr.contains(failed, "23503") ? (["the sitting refused by its containment"] as const) : []),
		...(Arr.contains(failed, "23514") ? (["the sitting refused by In_time"] as const) : [])
	]
}

/**
 * Runs `race` over `s` through the one concurrency driver and its serial reference (schedules/serial.ts runSerialRace):
 * the publisher's `found` and the learner's `sit`, each a direct transaction of a session of its own, logged in as its
 * role's world, begun READ COMMITTED as its served write is (race.ts writeBegin), its statements as its served write's
 * one flight sends them (race.ts callStatements), then committed, the founding's statements followed by SET
 * CONSTRAINTS ALL IMMEDIATE in the `window` race, beside the owner's lock of Shipped there; every interleaving from no
 * row stored, judged by the calls run alone in an order that respects real time, the owner's, rolled back, placed
 * nowhere. Beside the reference, the law itself: no run commits both calls, whose rows together hold an answer past
 * its member's bound. `note` sees what each explained run reached.
 */
export const runFounding = (
	s: InstalledShape,
	race: FoundingRace,
	note: (f: FoundingFeature) => void
) =>
	Effect.scoped(
		Effect.gen(function* () {
			const substrate = yield* Substrate
			const worldOf = (r: string) => s.installed.world(defined(s.shape.roles[r], r))
			const actors = yield* openActors(substrate, {
				publisher: { kind: "raw", as: worldOf("publisher") },
				learner: { kind: "raw", as: worldOf("learner") },
				owner: { kind: "raw", as: substrate.owner }
			})
			const env = yield* exploreEnv(substrate)
			const found = yield* callStatements(s, {
				session: "publisher",
				role: "publisher",
				member: "found",
				input: {
					kind: "facts",
					facts: {
						insert: {
							Test: [{ p, ok: true }],
							Member: [{ p, ip: 2, doc: 3, x: bound }]
						}
					},
					params: {}
				}
			})
			const sit = yield* callStatements(s, {
				session: "learner",
				role: "learner",
				member: "sit",
				input: {
					kind: "facts",
					facts: {
						insert: { Session: [{ l: 1, s: 1, p }] },
						put: { Answer: [{ l: 1, ip: 2, doc: 3, n: answered }] }
					},
					params: {}
				}
			})
			const judged = race.window === "window" ? ["SET CONSTRAINTS ALL IMMEDIATE"] : []
			const publisherTxn: RaceTxn<never> = {
				kind: "direct",
				session: "publisher",
				begin: writeBegin(s),
				statements: Arr.map(Arr.appendAll(found, judged), (sql) => ({
					sql,
					footprint: everyRelation
				})),
				end: "commit"
			}
			const learnerTxn: RaceTxn<never> = {
				kind: "direct",
				session: "learner",
				begin: writeBegin(s),
				statements: Arr.map(sit, (sql) => ({ sql, footprint: everyRelation })),
				end: "commit"
			}
			const t = s.names
			/** Shipped's table, the one stored derived relation's, which names.storedTables lists beside the relations'. */
			const [shippedName, ...otherStored] = Arr.filter(t.storedTables, Str.includes('."__stored_'))
			if (shippedName === undefined || otherStored.length > 0) {
				return yield* Effect.die(
					new Error(
						`the installation stores ${Formatter.format(t.storedTables)}, one derived table of them Shipped's`
					)
				)
			}
			const ownerTxn: RaceTxn<never> = {
				kind: "direct",
				session: "owner",
				begin: writeBegin(s),
				statements: [
					{ sql: `LOCK TABLE ${shippedName} IN ACCESS EXCLUSIVE MODE`, footprint: everyRelation }
				],
				end: "rollback"
			}
			const founding = foundingTableOf(s.installed.installation.names, "P")
			/** P's founding table, which the reset empties beside the rows, so each serial run founds P at p afresh. */
			const founded = `${quoteIdent(founding.schema)}.${quoteIdent(founding.name)}`
			const state = `SELECT 'Test'::text, ${t.column(Test, "p")}::text FROM ${t.table(Test)} UNION ALL SELECT 'Member'::text, ${t.column(Member, "p")}::text || ',' || ${t.column(Member, "x")}::text FROM ${t.table(Member)} UNION ALL SELECT 'Session'::text, ${t.column(Session, "p")}::text FROM ${t.table(Session)} UNION ALL SELECT 'Answer'::text, ${t.column(Answer, "n")}::text FROM ${t.table(Answer)}`
			const violations: Array<string> = []
			yield* runSerialRace(
				env,
				{ direct: actors, grizzle: {} },
				{
					name: `founding: the publisher founds P at ${p} beside the learner's sitting there, ${race.window === "window" ? "the founding judged at its statements, the owner locking Shipped" : "each judged at its COMMIT"}`,
					txns:
						race.window === "window"
							? [publisherTxn, learnerTxn, ownerTxn]
							: [publisherTxn, learnerTxn],
					reset: replaceMigrated(s.installed, {
						Test: [],
						Member: [],
						Session: [],
						Answer: []
					}).pipe(
						Effect.provideService(Substrate, substrate),
						Effect.andThen(env.observer.queryValues(`DELETE FROM ${founded}`, []))
					),
					state: Effect.map(env.observer.queryValues(state, []), (rows) =>
						Arr.map(rows, (row) => Arr.map(row, textOfValue))
					)
				},
				every,
				(explained) => {
					const features = runFeatures(explained)
					if (
						Arr.contains(features, "the founding committed") &&
						Arr.contains(features, "the sitting committed")
					) {
						violations.push(
							`${Formatter.format(explained.run.moves)}: both calls committed, an answer of ${answered} past its member's bound ${bound}`
						)
					}
					for (const f of features) {
						note(f)
					}
				}
			)
			if (violations.length > 0) {
				return yield* Effect.die(new Error(Arr.join(violations, "\n")))
			}
		})
	)

/** How a race reaches the window. */
export const raceFeatures = (race: FoundingRace): ReadonlyArray<FoundingFeature> => [
	`reached by ${race.window}`
]
