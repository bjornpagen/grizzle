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
import { memberCalls } from "#adapter/db/handles.ts"
import {
	type BatchOutcome,
	nothingImmediate,
	oneShotStatement,
	writeFrame
} from "#adapter/wire/batch.ts"
import type { Advice } from "#compiler/core/advice.ts"
import type { CompileError } from "#compiler/core/errors.ts"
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
	filteredOf,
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
import { type Installed, installGenerated } from "#test/support/install-migrate.ts"
import type { SqlError } from "#test/support/pg.ts"
import { defaultPool, poolFor } from "#test/support/pg/adapter/support.ts"
import { plannedStmtsOf } from "#test/support/plan-tree.ts"
import { lawPlanOf } from "#test/support/planner.ts"
import { member, openServedDb } from "#test/support/served-db.ts"
import type { RoleSetupError } from "#test/support/served-role.ts"
import { testSql } from "#test/support/sql.ts"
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
 * ledger's fence and its snapshot's guard, which every Db transaction sends), every other statement it executed, in
 * order, its scope (advice.ts LawScope, every statement it may send) and the plans of the scope's statements under the
 * advice its frame held.
 */
export interface Called {
	readonly program: string
	readonly kind: "read" | "write"
	readonly prologue: number
	/** The statements past its prologue the compiler states the call sends (runtime/write/flight.ts ServedWrite `sends`), a read's one. */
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
	readonly sent: Arr.NonEmptyReadonlyArray<Sent>
	readonly scope: LawScope
	readonly advice: Advice
	/** The statement setting what its statements set for a later one to read to its text over nothing, as its program
	 * records it (runtime/write/flight.ts ServedWrite `nothingRecorded`); a read's none. */
	readonly nothingRecorded: NothingRecorded
}

/** The statements one call sent past its prologue as its scope's statements, each by its prepared name. */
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
		const executedBy = <A, E>(call: Effect.Effect<A, E>) =>
			Effect.gen(function* () {
				const mark = tap.mark()
				yield* Effect.orDie(call)
				const window = tap.since(mark)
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
		const prologue: ReadonlySet<string> = new Set([
			ctx.prologue.fence.text.name,
			ctx.prologue.enter.name
		])
		/** What a call executed past its prologue, and how many of its prologue's statements it executed. */
		const pastPrologue = (program: string, executed: ReadonlyArray<Sent>) => ({
			prologue: Arr.filter(executed, (e) => prologue.has(e.name)).length,
			sent: Arr.match(
				Arr.filter(executed, (e) => !prologue.has(e.name)),
				{
					onEmpty: () => assert.fail(`${program} sent no statement past its prologue`),
					onNonEmpty: (sent) => sent
				}
			)
		})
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
			const { prologue: inPrologue, sent } = pastPrologue(read.program, executed)
			judged.push({
				program: read.program,
				kind: "read",
				stated: 1,
				prologue: inPrologue,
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
			/** The statement the write sends last before COMMIT, which states what it checks there and plans nothing
			 * (runtime/write/flight.ts WriteImmediate), a step of its frame as BEGIN and COMMIT are. */
			const immediate = program.immediate.kind === "set" ? program.immediate.text.name : undefined
			const executedAll = yield* executedBy(call(1).pipe(bounded))
			const executed = Arr.filter(executedAll, (e) => e.name !== immediate)
			const scope = yield* servedWrite(
				installed,
				role,
				b.programs[write.program],
				write.program,
				program.advice
			)
			const { prologue: inPrologue, sent } = pastPrologue(write.program, executed)
			judged.push({
				program: write.program,
				kind: "write",
				stated: program.sends,
				prologue: inPrologue,
				sent,
				scope,
				advice: program.advice,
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
							const mark = tap.mark()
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
							const texts = plannedStmtsOf(
								Arr.flatMap(tap.since(mark).backend, (m) => (m.type === "N" ? [m.fields] : []))
							)
							const statements = yield* Effect.forEach(j.scope.statements, (statement, at) =>
								Effect.gen(function* () {
									const plan = yield* planIn(plans[at])
									const filtered = yield* filteredOf(
										{ values: substrate.admin.queryValues },
										plan,
										defined(texts[at], `the PlannedStmt of ${statement.label}`)
									)
									return { statement, plan, filtered }
								})
							)
							return {
								program: j.program,
								kind: j.kind,
								prologue: j.prologue,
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
		yield* atScale(substrate, installed.schema)
		const scaled = yield* framed()
		return { installed, calls, scaled }
	})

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
