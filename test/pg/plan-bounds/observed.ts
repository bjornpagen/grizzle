/**
 * What the plan bounds observe of a drawn shape (shapes.ts), installed as `grizzle generate` drafts and serves it on
 * PostgreSQL 19: every call of its workload made once through a Db of its login's full role, over a session of its own
 * through a protocol tap (test/support/wire-tap.ts), and each statement of its scope planned as the plan laws read a
 * plan (test/support/advice.ts), in its Db's own frame, whose prologue sets the advice the call's served record ships.
 *
 * - **What a call sends** is read off the wire: each statement it executes, by the name it is prepared under on the
 *   session and the text the session parsed under that name, with the parameters it bound; a write is called twice,
 *   its first call preparing its statements on the session (docs/reads-and-writes.md "A call's transaction makes no
 *   relation"), its second the call the bounds judge.
 * - **Its scope** is its transaction's as the role compiles it, every statement it may send: a read's plan as a served
 *   Db of the role compiles the read (servedRead), beside the one text the call sent; a write's as it compiles its
 *   ChangeSet (servedWrite), each of its statements, a single statement's of every unit, and each read-back's of its
 *   own, whichever of them the judged call sent; each read resolved as the role resolves it, and its vehicle the advice
 *   its served record ships.
 * - **Its plans as installed** are PostgreSQL's generic plans of those texts, EXPLAIN (GENERIC_PLAN, COSTS OFF,
 *   PLAN_ADVICE, VERBOSE, RANGE_TABLE, FORMAT JSON) in a transaction the Db's own frame opens (adapter wire/batch.ts
 *   writeFrame, its prologue setting the call's advice) and rolls back, beside the advice in force there.
 * - **Its plans replanned at scale** are the same texts planned again the same way once every table that holds a page
 *   is recorded in pg_class as a million rows (`atScale`): a prepared statement is planned again at its next EXECUTE
 *   once its relations' sizes moved, by the same planner at the same advice (CARRY THE PLAN: the advice is in force at
 *   every plan and replan), so a fresh generic plan of its text is the plan a later call's flight replans. Every
 *   login's role stores plan_cache_mode at force_generic_plan (physical/ddl/roles.ts), so each plan is generic; the
 *   test sets no planner setting.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, Option, type Scope } from "effect"
import { dbChangeFrame, dbReadFrame } from "#adapter/db/context.ts"
import { memberCalls } from "#adapter/db/handles.ts"
import {
	type BatchOutcome,
	type Frame,
	frameNames,
	nothingImmediate,
	oneShotStatement,
	transactionFrameClock,
	writeFrame
} from "#adapter/wire/batch.ts"
import type { Advice } from "#compiler/core/advice.ts"
import type { CompileError } from "#compiler/core/errors.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import type { NothingRecorded } from "#compiler/runtime/write/flight.ts"
import {
	bindsDoc,
	bindsKey,
	built,
	carriedWrite,
	contentRead,
	derivedName,
	readName,
	type ShapeSketch,
	strataWrite,
	writeCalls
} from "#test/pg/plan-bounds/shapes.ts"
import {
	type AdvisedPlan,
	adviceInForce,
	advisedPlanOf,
	type LawScope,
	type MalformedAdvice,
	type PlannedScope,
	type ScopeStatement,
	servedRead,
	servedWrite
} from "#test/support/advice.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { readOnce, writeAnswerOf, writeOnce } from "#test/support/calls.ts"
import { bounded, framedNow, leaseOf } from "#test/support/deadline.ts"
import { pgCluster } from "#test/support/env.ts"
import { type Installed, installGenerated } from "#test/support/install-migrate.ts"
import type { SqlError } from "#test/support/pg.ts"
import { defaultPool, poolFor } from "#test/support/pg/adapter/support.ts"
import { lawPlanOf } from "#test/support/planner.ts"
import { member, openServedDb } from "#test/support/served-db.ts"
import type { RoleSetupError } from "#test/support/served-role.ts"
import { testSql } from "#test/support/sql.ts"
import { superuserClient } from "#test/support/substrate/shared.ts"
import { Substrate, type SubstrateShape } from "#test/support/substrate/substrate.ts"
import { makeTap } from "#test/support/wire-tap.ts"
import { paramText } from "#test/support/wire.ts"

/** One statement a call executed: its prepared name, its text and the parameters it bound. */
interface Sent {
	readonly name: string
	readonly text: string
	readonly params: number
}

/**
 * One call: its program's name, whether it reads or writes, the statements of the Db's prologue it executed (its
 * ledger's fence and its snapshot's guard, which every Db transaction sends), every statement it executed past its
 * frame (wire/batch.ts frameNames: neither its prologue's nor what its frame sends after them), in order, its scope
 * (advice.ts LawScope, every statement it may send) and the plans of the scope's statements under the advice its frame
 * held.
 */
export interface Called {
	readonly program: string
	readonly kind: "read" | "write"
	readonly prologue: number
	/** The statements of its frame's trail it executed (wire/batch.ts frameNames): a write's Immediate and xid read. */
	readonly trail: number
	/** Whether its program sends an Immediate before COMMIT (runtime/write/flight.ts WriteImmediate), a read's none. */
	readonly immediate: "none" | "set"
	/** The statements past its frame the compiler states the call sends (runtime/write/flight.ts ServedWrite `sends`), a read's one. */
	readonly stated: number
	readonly sent: ReadonlyArray<Sent>
	readonly scope: LawScope
	readonly planned: PlannedScope
}

/**
 * A shape as the bounds observe it: its installation, and each of its programs' judged call planned as installed
 * (`calls`) and replanned at scale (`scaled`).
 */
export interface Observed {
	readonly installed: Installed
	readonly calls: ReadonlyArray<Called>
	/**
	 * Each statement text the case's sessions ran under more than one query id, with how many (`entriesAcross`): every
	 * write's call run again on a session of a second Db, compiled apart, pg_stat_statements tracking all.
	 */
	readonly splitTexts: ReadonlyArray<{ readonly text: string; readonly ids: number }>
	/**
	 * Each write whose call on the second Db's session sent other statements than its warm call on the first's: the
	 * prepared names, each its text's digest (core/prepared.ts), one session sent and the other did not.
	 */
	readonly drifted: ReadonlyArray<{
		readonly program: string
		readonly names: ReadonlyArray<string>
	}>
	/** The same calls' statements replanned with every table that holds a page at scale (`atScale`). */
	readonly scaled: ReadonlyArray<Called>
}

/**
 * The rows each table that holds a page reads as at scale (`atScale`): a million, past every cost tie a population of a
 * few pages and one of millions straddle, a probe's against a scan's, a hash's against a sort's, each statement's plans
 * at both sizes bound alike.
 *
 * @limitKind measured
 * @owner the plan bounds (test/pg/plan-bounds/observed.ts)
 * @unit rows a table holds, as pg_class records them
 * @scope every table of a drawn shape's installation that holds a page, planned a second time
 * @evidence a population as installed plans at ten pages of rows (PostgreSQL 19 tableam.c
 *   table_block_relation_estimate_size, a table never vacuumed), some two thousand narrow rows; a million is
 *   five hundred times past it, the scale of edullm's 1x tables (PERFBAR), where a scan's price passes a probe's for
 *   every table of more than a few pages
 */
const scaleRows = 1_000_000

/**
 * Every table of `schema` that holds a page sized at scale (scaleRows) in pg_class (pg_restore_relation_stats), as the
 * owner, committed: the planner prices a table at its density times its pages (tableam.c
 * table_block_relation_estimate_size), so a table of one page whose pg_class records a million rows on it reads as a
 * million rows, and a statement a session prepared is planned again at its next EXECUTE, its relations' sizes moved. A
 * table of no page is left as installed: no density makes rows of it.
 */
const atScale = (substrate: SubstrateShape, schema: string) =>
	Effect.gen(function* () {
		const refused = yield* substrate.admin.queryValues(
			`SELECT pg_catalog.count(*) FILTER (WHERE NOT pg_catalog.pg_restore_relation_stats('schemaname', n.nspname::pg_catalog.text, 'relname', c.relname::pg_catalog.text,
				'relpages', (pg_catalog.pg_relation_size(c.oid) / pg_catalog.current_setting('block_size')::pg_catalog.int8)::pg_catalog.int4,
				'reltuples', ${scaleRows}::pg_catalog.float4, 'relallvisible', 0::pg_catalog.int4))::pg_catalog.text
			FROM pg_catalog.pg_class AS c JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
			WHERE n.nspname = $1::text AND c.relkind IN ('r', 'm') AND pg_catalog.pg_relation_size(c.oid) > 0`,
			[schema]
		)
		assert.deepEqual(refused, [["0"]], "every table of a page sized at scale")
	})

/** A judged call before its plans are read: what it sent, its scope and the advice its served record ships. */
interface Judged {
	readonly program: string
	readonly kind: "read" | "write"
	readonly stated: number
	readonly prologue: number
	readonly trail: number
	readonly immediate: "none" | "set"
	readonly sent: Arr.NonEmptyReadonlyArray<Sent>
	readonly scope: LawScope
	readonly advice: Advice
	/** The statement setting what its statements set for a later one to read to its text over nothing, as its program
	 * records it (runtime/write/flight.ts ServedWrite `nothingRecorded`); a read's none. */
	readonly nothingRecorded: NothingRecorded
}

/** The statements one call sent past its frame as its scope's statements, each by its prepared name. */
const scopeStatements = (
	sent: Arr.NonEmptyReadonlyArray<Sent>
): Arr.NonEmptyReadonlyArray<ScopeStatement> =>
	Arr.map(sent, (s): ScopeStatement => ({ label: s.name, sql: s.text, params: s.params }))

/** The plan an EXPLAIN (FORMAT JSON) outcome answered, read for the laws. */
const planIn = (outcome: BatchOutcome | undefined): Effect.Effect<AdvisedPlan, MalformedAdvice> =>
	Effect.fromResult(advisedPlanOf(outcome?.rows[0]?.[0]))

/**
 * The shape `s` installed, its workload called and each judged call's statements planned as installed and replanned at
 * scale (see the header). A shape the compiler refuses fails with the refusal.
 */
const observed = (
	s: ShapeSketch
): Effect.Effect<
	Observed,
	CompileError | SqlError | RoleSetupError | MalformedAdvice,
	Substrate | Scope.Scope
> =>
	Effect.gen(function* () {
		const generated = yield* installGenerated(
			(name) => {
				const b = built(s, name)
				return { schema: b.schema, logins: [b.world.server] }
			},
			{ label: "plan_bounds", ambient: ordinarySession }
		)
		const installed = generated.installed
		const b = built(s, installed.declared)
		const role = b.world.server.roles.app
		const substrate = yield* Substrate
		for (const setting of tracked) {
			yield* substrate.admin.query(
				`ALTER DATABASE ${quoteIdent(substrate.database)} SET ${setting}`,
				[]
			)
		}
		const tap = makeTap(substrate.cluster)
		const db = yield* Effect.orDie(openServedDb(installed, role, {}))
		const pool = yield* poolFor(installed.as(b.world.server), {
			...defaultPool,
			seal: db.ctx.pool.seal,
			transport: { kind: "given", transport: tap.transport },
			pool: { kind: "kept", max: 1 }
		})
		const ctx = { ...db.ctx, pool }
		const loaded = yield* Effect.orDie(db.load(b.programs))
		const texts = new Map<string, string>()
		/** The statements `call` executes on the tapped session, each by its prepared name and the text parsed under it. */
		const executedOn =
			(on: typeof tap) =>
			<A, E>(call: Effect.Effect<A, E>) =>
				Effect.gen(function* () {
					const mark = on.mark()
					yield* Effect.orDie(call)
					const window = on.since(mark)
					const executed: Array<Sent> = []
					for (const m of window.frontend) {
						if (m.type === "P") {
							texts.set(m.name, m.text)
						}
						if (m.type === "B" && m.name !== "") {
							executed.push({
								name: m.name,
								text: defined(texts.get(m.name), `the text of ${m.name}`),
								params: m.params.length
							})
						}
					}
					return executed
				})
		const executedBy = executedOn(tap)
		/** Each write's warm call's statements on the first Db's session, by their prepared names. */
		const warmNames = new Map<string, ReadonlySet<string>>()
		/**
		 * What a call in `frame` executed past its frame, and how many of its prologue's and its trail's statements it
		 * executed: its flight is the frame's prologue, the call's own statements and the frame's trail, in that order
		 * (wire/batch.ts frameNames), each frame step stripped as the flight's exact prefix and suffix, so a frame step,
		 * the write's Immediate and a committing transaction's xid read among them, is never counted as the call's, a
		 * call's statement named as a frame step stays the call's, and a frame step missing, repeated or out of place
		 * fails the call.
		 */
		const pastFrame = (program: string, frame: Frame, executed: ReadonlyArray<Sent>) => {
			const names = frameNames(frame)
			const head = Arr.map(Arr.take(executed, names.prologue.length), (e) => e.name)
			const tail = Arr.map(Arr.takeRight(executed, names.trail.length), (e) => e.name)
			assert.deepEqual(
				head,
				[...names.prologue],
				`${program}'s flight begins with its frame's prologue`
			)
			assert.deepEqual(tail, [...names.trail], `${program}'s flight ends with its frame's trail`)
			return {
				prologue: names.prologue.length,
				trail: names.trail.length,
				sent: Arr.match(
					executed.slice(names.prologue.length, executed.length - names.trail.length),
					{
						onEmpty: () => assert.fail(`${program} sent no statement past its frame`),
						onNonEmpty: (sent) => sent
					}
				)
			}
		}
		const judged: Array<Judged> = []
		const reads = [
			...Arr.map(s.reads, (read, at) => ({
				program: readName(at),
				params: {
					...(read.via === "owner" ? { id: 1n } : bindsDoc(s, read) ? { doc: 1n } : {}),
					...(bindsKey(s, read) ? { k0: 1n } : {})
				}
			})),
			...(s.content ? [{ program: contentRead, params: { doc: 1n } }] : [])
		]
		for (const read of reads) {
			const executed = yield* executedBy(
				readOnce(memberCalls(ctx, member(loaded, read.program)))({
					params: read.params,
					facts: {}
				}).pipe(bounded)
			)
			const loadedRead = member(loaded, read.program)
			const advice =
				loadedRead.kind === "change"
					? assert.fail(`${read.program} loads as one read`)
					: loadedRead.read.advice
			const compiled = yield* servedRead(installed, role, b.programs[read.program], read.program)
			const {
				prologue: inPrologue,
				trail,
				sent
			} = pastFrame(read.program, dbReadFrame(ctx, advice), executed)
			judged.push({
				program: read.program,
				kind: "read",
				stated: 1,
				prologue: inPrologue,
				trail,
				immediate: "none",
				sent,
				scope: {
					...compiled.scope,
					statements: scopeStatements(sent),
					vehicle: { kind: "flight", advice }
				},
				advice,
				nothingRecorded: { kind: "none" }
			})
		}
		for (const [at, write] of writeCalls(s).entries()) {
			const call = (n: number) =>
				writeAnswerOf(
					writeOnce(memberCalls(ctx, member(loaded, write.program)))({
						params: write.params(2 * at + n),
						facts: write.facts(2 * at + n)
					})
				)
			yield* executedBy(call(0).pipe(bounded))
			const loadedWrite = member(loaded, write.program)
			const program =
				loadedWrite.kind === "change" && loadedWrite.variants.kind === "change"
					? loadedWrite.variants.change.entry.program
					: assert.fail(`${write.program} loads as one change`)
			const executed = yield* executedBy(call(1).pipe(bounded))
			warmNames.set(write.program, new Set(Arr.map(executed, (e) => e.name)))
			const advice = program.advice
			const scope = yield* servedWrite(
				installed,
				role,
				b.programs[write.program],
				write.program,
				advice
			)
			const {
				prologue: inPrologue,
				trail,
				sent
			} = pastFrame(
				write.program,
				{ ...dbChangeFrame(ctx, program.immediate, transactionFrameClock), advice },
				executed
			)
			judged.push({
				program: write.program,
				kind: "write",
				stated: program.sends,
				prologue: inPrologue,
				trail,
				immediate: program.immediate.kind,
				sent,
				scope,
				advice,
				nothingRecorded: program.nothingRecorded
			})
		}
		/**
		 * Each judged call's statements planned in a transaction its Db's own frame opens and rolls back, its prologue
		 * setting the call's advice: the settings a statement of the flight writes for a later one to read, as its program
		 * records them (Judged `nothingRecorded`), set to their value over nothing, each statement planned where none of its
		 * flight ran (runtime/write/flight.ts NothingRecorded); the advice in force read; then each statement of the
		 * call's scope planned through the substrate's planner function (test/support/planner.ts), fresh, each answering one plan.
		 */
		const framed = () =>
			leaseOf(pool).pipe(
				Effect.orDie,
				Effect.flatMap((session) =>
					Effect.forEach(judged, (j) =>
						Effect.gen(function* () {
							const emptied =
								j.nothingRecorded.kind === "set"
									? [oneShotStatement(j.nothingRecorded.text, [])]
									: []
							const outcomes = yield* Effect.orDie(
								framedNow(
									session,
									{
										...writeFrame(ctx.prologue, nothingImmediate, j.advice),
										end: "ROLLBACK"
									},
									[
										...emptied,
										oneShotStatement(testSql(adviceInForce), []),
										...Arr.map(j.scope.statements, (statement) =>
											oneShotStatement(testSql(lawPlanOf), [paramText(statement.sql)])
										)
									]
								)
							)
							const [held, ...plans] = Arr.drop(outcomes, emptied.length)
							const statements = yield* Effect.forEach(j.scope.statements, (statement, at) =>
								Effect.map(planIn(plans[at]), (plan) => ({ statement, plan }))
							)
							return {
								program: j.program,
								kind: j.kind,
								prologue: j.prologue,
								trail: j.trail,
								immediate: j.immediate,
								stated: j.stated,
								sent: j.sent,
								scope: j.scope,
								planned: { inForce: String(held?.rows[0]?.[0] ?? ""), statements }
							} satisfies Called
						})
					)
				),
				Effect.scoped
			)
		const calls = yield* framed()
		/**
		 * Every write's call once more, on a session of a second Db of the same login, compiled apart as another process's
		 * would be, its facts its own, its statements read off a tap of its own.
		 */
		const other = yield* Effect.orDie(openServedDb(installed, role, {}))
		const otherTap = makeTap(substrate.cluster)
		const second = yield* poolFor(installed.as(b.world.server), {
			...defaultPool,
			seal: other.ctx.pool.seal,
			transport: { kind: "given", transport: otherTap.transport },
			pool: { kind: "kept", max: 1 }
		})
		const otherLoaded = yield* Effect.orDie(other.load(b.programs))
		const writes = writeCalls(s)
		const drifted: Array<{ readonly program: string; readonly names: ReadonlyArray<string> }> = []
		for (const [at, write] of writes.entries()) {
			const otherCall = writeOnce(
				memberCalls({ ...other.ctx, pool: second }, member(otherLoaded, write.program))
			)
			const executed = yield* executedOn(otherTap)(
				otherCall({
					params: write.params(2 * writes.length + at),
					facts: write.facts(2 * writes.length + at)
				}).pipe(writeAnswerOf, bounded)
			)
			const names = new Set(Arr.map(executed, (e) => e.name))
			const warm = defined(warmNames.get(write.program), `the warm call of ${write.program}`)
			const apart = [
				...Arr.filter([...names], (name) => !warm.has(name)),
				...Arr.filter([...warm], (name) => !names.has(name))
			]
			if (apart.length > 0) {
				drifted.push({ program: write.program, names: apart })
			}
		}
		const splitTexts = yield* entriesAcross(substrate)
		yield* atScale(substrate, installed.schema)
		const scaled = yield* framed()
		return { installed, calls, splitTexts, drifted, scaled }
	})

/** The settings that turn pg_stat_statements on in the case's database alone, each the owner's to set. */
const tracked = ["compute_query_id = 'on'", "pg_stat_statements.track = 'all'"] as const

/**
 * Each statement text the case's database ran at the top level, as a call sends it, under more than one query id, by
 * user, with how many (the planner's own EXPLAINs, which the plan laws run nested, are none of a call's):
 * pg_stat_statements keys an entry by its query id (REL_19_0 contrib/pg_stat_statements pgssHashKey), and PostgreSQL 19
 * jumbles a relation by its name, never its OID (src/include/nodes/parsenodes.h RangeTblEntry `relid`
 * query_jumble_ignore, src/backend/nodes/queryjumblefuncs.c _jumbleRangeTblEntry_eref), so a text that names one
 * temporary relation, another on every session, is one entry on all of them. Read as the bootstrap superuser, the one
 * reader pg_stat_statements shows every user's query id; an entry of no query id is one too many, so the law never
 * reads as held over entries it cannot see.
 */
const entriesAcross = (substrate: SubstrateShape) =>
	superuserClient(substrate.cluster, pgCluster.owner, "statement statistics").pipe(
		Effect.flatMap((statistics) =>
			statistics.query(
				"SELECT coalesce(s.query, ''), pg_catalog.count(DISTINCT s.queryid)::text, pg_catalog.count(*) FILTER (WHERE s.queryid IS NULL)::text FROM public.pg_stat_statements AS s JOIN pg_catalog.pg_database AS d ON d.oid = s.dbid WHERE d.datname = $1::text AND s.toplevel GROUP BY s.userid, s.query HAVING pg_catalog.count(DISTINCT s.queryid) <> 1 OR pg_catalog.count(*) FILTER (WHERE s.queryid IS NULL) > 0",
				[substrate.database]
			)
		),
		Effect.map((rows) =>
			Arr.map(rows, (row) => ({
				text: String(row[0]),
				ids: Number(row[1]) + Number(row[2])
			}))
		)
	)

/** The situations a case reaches, which each bound's property requires the ones it judges among. */
export type BoundFeature =
	| "a live derived relation read"
	| "a stored derived relation read"
	| "two aliases of one definition"
	| "a read that binds k0"
	| "a document a row in hand binds"
	| "a binding stated by a where over a live derivation"
	| "a live derivation read by its key alone"
	| "a key of k0 alone"
	| "a negation in a live definition"
	| "a live definition read twice"
	| "a two-strata write"
	| "a carried binding"
	| "published content read through its fact"

/** The situations shape `s`, as `o` installed it, reaches (BoundFeature). */
const reachedOf = (s: ShapeSketch, o: Observed): ReadonlyArray<BoundFeature> => {
	const live = (at: number): boolean =>
		o.installed.installation.checked.holding(derivedName(at))?.kind !== "stored"
	const readDerived = Arr.flatMap(s.reads, (r) =>
		r.relation.kind === "derived" ? [r.relation.at] : []
	)
	return [
		...(Arr.some(readDerived, live) ? (["a live derived relation read"] as const) : []),
		...(Arr.some(readDerived, (at) => !live(at))
			? (["a stored derived relation read"] as const)
			: []),
		...(Arr.some(s.reads, (r) => bindsKey(s, r)) ? (["a read that binds k0"] as const) : []),
		...(Arr.some(
			s.derived,
			(_, at) =>
				at > 0 &&
				o.installed.installation.checked.installedAs(derivedName(at)) ===
					o.installed.installation.checked.installedAs(derivedName(0))
		)
			? (["two aliases of one definition"] as const)
			: []),
		...(Arr.some(s.reads, (r) => r.via === "owner")
			? (["a document a row in hand binds"] as const)
			: []),
		...(Arr.some(
			s.reads,
			(r) => r.stated === "where" && r.relation.kind === "derived" && live(r.relation.at)
		)
			? (["a binding stated by a where over a live derivation"] as const)
			: []),
		...(Arr.some(
			s.reads,
			(r) => r.relation.kind === "derived" && live(r.relation.at) && !bindsDoc(s, r)
		)
			? (["a live derivation read by its key alone"] as const)
			: []),
		...(s.globalKey ? (["a key of k0 alone"] as const) : []),
		...(Arr.some(s.derived, (d, at) => live(at) && d.kind === "join" && Option.isSome(d.without))
			? (["a negation in a live definition"] as const)
			: []),
		...(Arr.some(s.derived, (d, at) => live(at) && d.kind === "over" && d.twice && live(0))
			? (["a live definition read twice"] as const)
			: []),
		...(Arr.some(writeCalls(s), (w) => w.program === strataWrite)
			? (["a two-strata write"] as const)
			: []),
		...(Arr.some(writeCalls(s), (w) => w.program === carriedWrite)
			? (["a carried binding"] as const)
			: []),
		...(s.content ? (["published content read through its fact"] as const) : [])
	]
}

/**
 * One case of a bound's property: the shape `s` observed (`observed`), the situations it reaches noted, and the
 * bound's law over it holding, its problems none, `what` naming the law in a failure.
 */
export const boundCase = (
	s: ShapeSketch,
	note: (feature: BoundFeature) => void,
	law: (s: ShapeSketch, o: Observed) => ReadonlyArray<string>,
	what: string
) =>
	Effect.gen(function* () {
		const o = yield* observed(s)
		Arr.forEach(reachedOf(s, o), note)
		assert.deepEqual(law(s, o), [], what)
		assert.deepEqual(law(s, { ...o, calls: o.scaled }), [], `${what}, every table at scale`)
	})
