/**
 * What warm-memory.test.ts reads: the memory one session of a case's login holds once each of its calls ran on it once
 * (warmedMemory), at the case planned-queries.fixtures.ts's box holds widest (widestPlan).
 */
import { defined } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, type Scope } from "effect"
import { memberCalls, variantOf } from "#adapter/db/handles.ts"
import { realizedPlansOf } from "#adapter/public/compile.ts"
import type { CompileError } from "#compiler/core/errors.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import type { RealizedPlans } from "#compiler/plan/migration.ts"
import { servedFile } from "#compiler/plan/serve.ts"
import { noImmediate } from "#compiler/runtime/write/flight.ts"
import {
	builtPlan,
	callsOf,
	flushable,
	flushed,
	joinName,
	type PlanSketch,
	realizationOf,
	tableTuples
} from "#test/pg/plan-bounds/planned-queries.fixtures.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { isRefusal, readOnce, writeOnce } from "#test/support/calls.ts"
import { bounded, leaseOf } from "#test/support/deadline.ts"
import { installGenerated } from "#test/support/install-migrate.ts"
import type { SqlError } from "#test/support/pg.ts"
import { defaultPool, poolFor, rowsOn } from "#test/support/pg/adapter/support.ts"
import { member, openServedDb } from "#test/support/served-db.ts"
import { snapshotValue } from "#test/support/snapshot-json.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"
import { makeTap } from "#test/support/wire-tap.ts"

/**
 * The case the warmed session's memory is held at (warm-memory.test.ts): three members, each mutable, the second and
 * third children of the first, and their join stored or read and checked, so its calls meet every body a write of the
 * box runs, the judge's parts and probes, the captures and the join's upkeep, and every read.
 */
export const widestPlan: PlanSketch = {
	members: [
		{ mutable: true, child: false },
		{ mutable: true, child: true },
		{ mutable: true, child: true }
	],
	join: { kind: "join", checked: true },
	width: 1,
	rows: 1,
	generatedKey: false
}

/** What a backend holds that outlives its transactions, by context name: how many contexts, their bytes held and used. */
export interface HeldMemory {
	readonly name: string
	readonly contexts: number
	readonly total: number
	readonly used: number
}

/** A context that holds a plan or a compiled body (warm-memory.test.ts `planContexts`), by its name and its identifier:
 * a CachedPlanSource's query text, a PL/pgSQL function's signature (plancache.c, pl_comp.c MemoryContextSetIdentifier). */
export interface PlanContext {
	readonly name: string
	readonly ident: string
}

/**
 * The memory a warmed session holds (`warmedMemory`): every context it keeps, by name (HeldMemory); each context that
 * holds a plan or a compiled body (PlanContext), its own read's left out; what the realized walk of its calls leaves it
 * holding (RealizedPlans); and the statements its session prepared, by name, each a Parse of a name, which PostgreSQL
 * keeps planned for the session's life (postgres.c exec_parse_message, SaveCachedPlan).
 */
export interface WarmedMemory {
	readonly held: ReadonlyArray<HeldMemory>
	readonly plans: ReadonlyArray<PlanContext>
	readonly realized: RealizedPlans
	readonly prepared: ReadonlySet<string>
}

/**
 * The names of the contexts whose subtrees a backend frees by its transaction's or its message's end (mcxt.c,
 * xact.c, portalmem.c, postgres.c): what a session holds between its calls is every other context.
 */
const passingContexts = [
	"TopTransactionContext",
	"PortalContext",
	"PortalHoldContext",
	"MessageContext",
	"ErrorContext"
] as const

/** The contexts of a backend it keeps between its transactions (`passingContexts`): its own read of them. */
const keptContexts = `WITH m AS MATERIALIZED (SELECT * FROM pg_catalog.pg_backend_memory_contexts) SELECT m.name, m.ident, m.total_bytes, m.used_bytes FROM m WHERE NOT (m.path && ARRAY(SELECT p.path[p.level] FROM m AS p WHERE p.name = ANY (ARRAY[${Arr.join(
	Arr.map(passingContexts, (n) => `'${n}'`),
	", "
)}]::text[])))`

/** The probe: the kept contexts by name, and each plan context's name and identifier, one row each. */
const probe = `SELECT 'held', k.name, count(*)::text, sum(k.total_bytes)::text, sum(k.used_bytes)::text FROM (${keptContexts}) AS k GROUP BY k.name UNION ALL SELECT 'plan', k.name, coalesce(k.ident, ''), '', '' FROM (${keptContexts}) AS k WHERE k.name = ANY (ARRAY['CachedExpression', 'CachedPlan', 'CachedPlanQuery', 'CachedPlanSource', 'PL/pgSQL function', 'SPI Plan']::text[])`

/**
 * The memory one session of case `s`'s login holds once each of its calls (callsOf) ran on it once (SLA H-4): installed
 * as generate drafts and serves it, a Db's pool of one kept session running every call in order, each call's
 * realization read as it ran (planned-queries.fixtures.ts realizationOf: its writes off its tables' tuple counts before
 * and after it, the session's statistics flushed, its texts and its refusal off its session's messages) and the
 * statements it prepared; then the session's own read of its contexts (`probe`, pg_backend_memory_contexts, the login
 * made a member of pg_read_all_stats to read it), sent alone as PostgreSQL's unnamed statement: every context outside
 * the subtrees `passingContexts` roots, the plans, the compiled PL/pgSQL bodies and the catalog caches the session
 * keeps for its life, by name, and each plan context's identifier. The probe's own statement stands among them as the
 * session's unnamed statement, which PostgreSQL keeps planned until the next replaces it (postgres.c
 * exec_parse_message): its CachedPlanSource and CachedPlan, each identified by its text, which `plans` leaves out by
 * that text. And what the calls leave the session holding as the login's realized plans count it (realizedPlansOf),
 * under the snapshot its installation reached.
 */
export const warmedMemory = (
	s: PlanSketch
): Effect.Effect<WarmedMemory, CompileError | SqlError, Substrate | Scope.Scope> =>
	Effect.gen(function* () {
		const generated = yield* installGenerated(
			(name) => {
				const b = builtPlan(s, name)
				return { schema: b.schema, logins: [b.world.server] }
			},
			{ label: "warm_memory", ambient: ordinarySession }
		)
		const installed = generated.installed
		const b = builtPlan(s, installed.declared)
		const login = b.world.server
		const substrate = yield* Substrate
		const credentials = installed.as(login)
		yield* substrate.admin.query(
			`GRANT pg_read_all_stats TO ${quoteIdent(credentials.role)} WITH INHERIT TRUE`,
			[]
		)
		yield* flushable(substrate.admin, credentials.role)
		const realizing = defined(
			(yield* Effect.orDie(
				realizedPlansOf(login, snapshotValue(installed.snapshot, installed.installation), login.workload)
			)).get("app"),
			"the realized plans of the full world's role"
		)
		const file = servedFile(generated.served.get(login.name))
		if (!file.ok) {
			return yield* Effect.die(file.error)
		}
		const enterName = file.value.prologue.enter.name
		const schemas = [...installed.installation.names.installed]
		const db = yield* Effect.orDie(openServedDb(installed, login.roles.app, {}))
		const loaded = yield* Effect.orDie(db.load(b.programs))
		const tap = makeTap(substrate.cluster)
		const pool = yield* poolFor(credentials, {
			...defaultPool,
			seal: db.ctx.pool.seal,
			transport: { kind: "given", transport: tap.transport },
			pool: { kind: "kept", max: 1 }
		})
		const stored = installed.installation.checked.holding(joinName)?.kind === "stored"
		const calls = yield* Effect.forEach(callsOf(s, stored), (call) =>
			Effect.gen(function* () {
				const loadedMember = member(loaded, call.program)
				const calls = memberCalls({ ...db.ctx, pool }, loadedMember)
				const immediate =
					loadedMember.kind === "change"
						? variantOf(db.ctx, loadedMember.variants).entry.program.immediate
						: noImmediate
				const before = yield* tableTuples(substrate.admin, schemas)
				const mark = tap.mark()
				const outcome = yield* call.kind === "read"
					? readOnce(calls)(call.input).pipe(Effect.orDie, Effect.as("succeeds" as const))
					: writeOnce(calls)(call.input).pipe(
							Effect.as("succeeds" as const),
							Effect.catchIf(isRefusal, () => Effect.succeed("refused" as const)),
							Effect.orDie
						)
				const window = tap.since(mark)
				yield* flushed(pool)
				const after = yield* tableTuples(substrate.admin, schemas)
				return {
					run: {
						member: call.program,
						claims: db.ctx.claims,
						realization: realizationOf(outcome, before, after, window, enterName, immediate)
					},
					prepared: Arr.flatMap(window.frontend, (m) => (m.type === "P" && m.name !== "" ? [m.name] : []))
				}
			})
		)
		const rows = yield* leaseOf(pool).pipe(
			Effect.flatMap((session) => rowsOn(session, probe, [])),
			Effect.scoped,
			Effect.orDie
		)
		return {
			held: Arr.flatMap(rows, ([kind, name, contexts, total, used]) =>
				kind === "held"
					? [
							{
								name: String(name),
								contexts: Number(contexts),
								total: Number(total),
								used: Number(used)
							}
						]
					: []
			),
			plans: Arr.flatMap(rows, ([kind, name, ident]) =>
				kind === "plan" && String(ident) !== probe ? [{ name: String(name), ident: String(ident) }] : []
			),
			realized: realizing(Arr.map(calls, (c) => c.run)),
			prepared: new Set(Arr.flatMap(calls, (c) => c.prepared))
		}
	}).pipe(bounded)
