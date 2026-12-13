import { defined } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, type Scope } from "effect"
import { memberCalls } from "#adapter/db/handles.ts"
import type { CompileError } from "#compiler/core/errors.ts"
/**
 * What warm-memory.test.ts reads: the memory one session of a case's login holds once each of its calls ran on it once
 * (warmedMemory), at the case planned-queries.fixtures.ts's box holds widest (widestPlan).
 */
import { borrowedSettings } from "#compiler/runtime/write/steps.ts"
import type { SqlStatement } from "#compiler/sql/ast.ts"
import {
	builtPlan,
	callsOf,
	insertOf,
	joinName,
	lawful,
	type PlanCall,
	type PlannedFeature,
	type PlanSketch
} from "#test/pg/plan-bounds/planned-queries.fixtures.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { isRefusal, readOnce, writeOnce } from "#test/support/calls.ts"
import { bounded } from "#test/support/deadline.ts"
import { installGenerated } from "#test/support/install-migrate.ts"
import type { SqlError } from "#test/support/pg.ts"
import { defaultPool, poolFor } from "#test/support/pg/adapter/support.ts"
import { member, openServedDb } from "#test/support/served-db.ts"
import { superuserClient } from "#test/support/substrate/shared.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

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

/** A warmed session's memory (`warmedMemory`) and the statements of the installation it ran against, which what its
 * plans' count derives from reads. */
export interface WarmedMemory {
	readonly contexts: ReadonlyArray<HeldMemory>
	readonly statements: ReadonlyArray<SqlStatement>
}

/** What a backend holds that outlives its transactions, by context name: how many contexts, their bytes held and used. */
interface HeldMemory {
	readonly name: string
	readonly contexts: number
	readonly total: number
	readonly used: number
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

/**
 * The memory one session of case `s`'s login holds once each of its calls (callsOf) ran on it once (SLA H-4): installed
 * as generate drafts and serves it, a Db's pool of one kept session running every call in order, then an insert of
 * every member at a document of its own, the probe's call, whose statement-level trigger on the first member's table,
 * installed for the probe alone, reads the backend's own contexts (pg_backend_memory_contexts, one scan) and keeps,
 * by name, every one outside the subtrees `passingContexts` roots: the plans, the compiled PL/pgSQL bodies and the
 * catalog caches the session keeps for its life, the probe's own body and plan among them, the same at every case.
 */
/**
 * The row the probe adds beside its contexts by name: the statements of the installed borrow function a warmed session
 * holds planned, each a CachedPlanSource whose text is the borrow's own (its walk of the ids and its record of the
 * locks it took, borrowedSettings `held`).
 */
export const borrowStatementsName = "borrow statements"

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
		const owner = yield* superuserClient(substrate.cluster, substrate.database, "warm memory probe")
		const schemas = [...installed.installation.names.installed]
		const [first] = yield* owner.query(
			"SELECT pg_catalog.format('%I.%I', n.nspname, c.relname) FROM pg_catalog.pg_class AS c JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace WHERE c.relkind = 'r' AND c.relname = 'm_0' AND n.nspname = ANY (pg_catalog.string_to_array($1::text, ','))",
			[Arr.join(schemas, ",")]
		)
		const table = defined(first?.[0] ?? undefined, "the first member's table, m_0")
		yield* owner.query(
			"CREATE TABLE public.warm_memory (name text, contexts int8, total int8, used int8)",
			[]
		)
		yield* owner.query(
			`CREATE FUNCTION public.warm_memory_probe() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$ BEGIN INSERT INTO public.warm_memory SELECT c.name, count(*), sum(c.total_bytes), sum(c.used_bytes) FROM (WITH m AS MATERIALIZED (SELECT * FROM pg_catalog.pg_backend_memory_contexts) SELECT m.name, m.total_bytes, m.used_bytes FROM m WHERE NOT (m.path && ARRAY(SELECT p.path[p.level] FROM m AS p WHERE p.name = ANY (ARRAY[${Arr.join(
				Arr.map(passingContexts, (n) => `'${n}'`),
				", "
			)}])))) AS c GROUP BY c.name UNION ALL SELECT '${borrowStatementsName}', count(*), 0, 0 FROM pg_catalog.pg_backend_memory_contexts AS m WHERE m.name = 'CachedPlanSource' AND pg_catalog.strpos(m.ident, 'generate_subscripts') > 0 AND pg_catalog.strpos(m.ident, '${borrowedSettings.held}') > 0; RETURN NULL; END $$`,
			[]
		)
		yield* owner.query(
			`CREATE TRIGGER warm_memory_probe AFTER INSERT ON ${table} FOR EACH STATEMENT EXECUTE FUNCTION public.warm_memory_probe()`,
			[]
		)
		const db = yield* Effect.orDie(openServedDb(installed, login.roles.app, {}))
		const loaded = yield* Effect.orDie(db.load(b.programs))
		const pool = yield* poolFor(installed.as(login), {
			...defaultPool,
			seal: db.ctx.pool.seal,
			pool: { kind: "kept", max: 1 }
		})
		const stored = installed.installation.checked.holding(joinName)?.kind === "stored"
		const run = (call: PlanCall<PlannedFeature>) => {
			const calls = memberCalls({ ...db.ctx, pool }, member(loaded, call.program))
			return call.kind === "read"
				? readOnce(calls)(call.input).pipe(Effect.orDie, Effect.asVoid)
				: writeOnce(calls)(call.input).pipe(
						Effect.asVoid,
						Effect.catchIf(isRefusal, () => Effect.void),
						Effect.orDie
					)
		}
		const calls = callsOf(s, stored)
		yield* Effect.forEach(calls, run, { discard: true })
		yield* owner.query("TRUNCATE public.warm_memory", [])
		yield* run({
			program: "insertAll",
			kind: "write",
			input: insertOf(s, 3n, lawful),
			reaches: []
		})
		const held = yield* owner.query(
			'SELECT name, contexts::text, total::text, used::text FROM public.warm_memory ORDER BY name COLLATE "C"',
			[]
		)
		return {
			contexts: Arr.map(held, ([name, contexts, total, used]) => ({
				name: String(name),
				contexts: Number(contexts),
				total: Number(total),
				used: Number(used)
			})),
			statements: installed.installation.statements
		}
	}).pipe(bounded)
