/**
 * What locked-relations.test.ts reads: each case of planned-queries.fixtures.ts's space installed as generate drafts and
 * serves it, the relations each lawful call's transaction holds locked at its COMMIT read from pg_locks, on a brand-new
 * backend of its Db (cold, every statement planned in it) and again on the same session (warm, every statement's cached
 * plan run), beside the relations the compile states the call locks (adapter/public/compile.ts lockedRelationsOf).
 *
 * A read's locks are read by a statement sent behind the read's own in its flight, in its transaction, after its rows:
 * a read takes no lock after its statement. A write's are read by a constraint trigger deferred to COMMIT, added to
 * every table of the installation, `zzz_locked`, named past every trigger grizzle and PostgreSQL install so it fires
 * last of a row's: PostgreSQL fires a transaction's deferred events in the order they were queued, each row's triggers
 * in name order, and the events firing queues in a later round (trigger.c AfterTriggerFireDeferred), so the snapshot of
 * the last row event the transaction queues follows every deferred trigger it fires, and the union of its snapshots,
 * the locks a transaction keeps only growing at a deferred trigger's firing, is what it holds at COMMIT. A refused
 * write rolls its snapshots back and is not read.
 */
import { assert, defined } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, type Scope } from "effect"
import { dbReadFrame } from "#adapter/db/context.ts"
import { memberCalls, readCallOf } from "#adapter/db/handles.ts"
import { ReadFailure } from "#adapter/errors/execution.ts"
import { lockedRelationsOf } from "#adapter/public/compile.ts"
import { asReadFailure, oneShotStatement } from "#adapter/wire/batch.ts"
import { leaseRefused } from "#adapter/wire/pool.ts"
import type { CompileError } from "#compiler/core/errors.ts"
import type { LockedRelations } from "#compiler/plan/migration.ts"
import { printObjectName } from "#compiler/sql/print.ts"
import {
	builtPlan,
	callsOf,
	joinName,
	type PlanSketch,
	type PlannedFeature
} from "#test/pg/plan-bounds/planned-queries.fixtures.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { isRefusal, writeOnce } from "#test/support/calls.ts"
import { bounded, framedNow, leaseOf } from "#test/support/deadline.ts"
import { installGenerated } from "#test/support/install-migrate.ts"
import type { PgConnection, SqlError } from "#test/support/pg.ts"
import { defaultPool, poolFor } from "#test/support/pg/adapter/support.ts"
import { member, openServedDb } from "#test/support/served-db.ts"
import { snapshotValue } from "#test/support/snapshot-json.ts"
import { testSql } from "#test/support/sql.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * A relation a backend holds locked, as pg_locks and pg_class name it: a table or a view by its printed name; an index
 * by its own printed name and its table's; a TOAST relation, its table or its index, by the printed name of the table
 * whose values it stores.
 */
export type HeldRelation =
	| { readonly kind: "relation"; readonly relation: string }
	| { readonly kind: "index"; readonly index: string; readonly table: string }
	| { readonly kind: "toast"; readonly table: string }

/** One call's transaction as measured: the relations it held at COMMIT, or refused, its snapshots rolled back. */
export type Held =
	| { readonly kind: "held"; readonly relations: ReadonlyArray<HeldRelation> }
	| { readonly kind: "refused" }

/** One call measured: on a brand-new backend (`cold`) and again on the same session (`warm`), and what the compile
 * states it locks. */
interface LockedCall {
	readonly program: string
	readonly cold: Held
	readonly warm: Held
	readonly stated: LockedRelations
}

/** The relation oids a backend holds locked in its own database, each once: the read's statement behind its own. */
const heldSql = testSql(
	"SELECT DISTINCT l.relation::pg_catalog.text FROM pg_catalog.pg_locks AS l WHERE l.pid OPERATOR(pg_catalog.=) pg_catalog.pg_backend_pid() AND l.locktype OPERATOR(pg_catalog.=) 'relation' AND l.database OPERATOR(pg_catalog.=) (SELECT d.oid FROM pg_catalog.pg_database AS d WHERE d.datname OPERATOR(pg_catalog.=) pg_catalog.current_database())"
)

/** The deferred trigger's log of snapshots (see the header), its function, and the trigger added to `table`. */
const snapshotLog = "public.zzz_locked_log"
const snapshotSetup: ReadonlyArray<string> = [
	`CREATE TABLE ${snapshotLog} (rels pg_catalog.oid[] NOT NULL)`,
	`CREATE FUNCTION public.zzz_locked() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$ BEGIN INSERT INTO ${snapshotLog} (rels) SELECT pg_catalog.array_agg(DISTINCT l.relation) FROM pg_catalog.pg_locks AS l WHERE l.pid = pg_catalog.pg_backend_pid() AND l.locktype = 'relation' AND l.database = (SELECT d.oid FROM pg_catalog.pg_database AS d WHERE d.datname = pg_catalog.current_database()); RETURN NULL; END $$`
]
const snapshotTrigger = (table: string): string =>
	`CREATE CONSTRAINT TRIGGER zzz_locked AFTER INSERT OR UPDATE OR DELETE ON ${table} DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.zzz_locked()`

/**
 * The relations of `oids` as `HeldRelation`s, read off pg_class: each of PostgreSQL's catalogs, the information schema
 * and the snapshot log left out, which the measurement itself locks.
 */
const heldOf = (
	admin: PgConnection,
	oids: ReadonlyArray<string>
): Effect.Effect<ReadonlyArray<HeldRelation>, SqlError> =>
	Effect.map(
		admin.queryValues(
			"SELECT c.relkind::text, n.nspname::text, c.relname::text, tn.nspname::text, t.relname::text, t.relkind::text, own_n.nspname::text, own.relname::text FROM pg_catalog.pg_class AS c JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace LEFT JOIN pg_catalog.pg_index AS i ON i.indexrelid = c.oid LEFT JOIN pg_catalog.pg_class AS t ON t.oid = COALESCE(i.indrelid, c.oid) LEFT JOIN pg_catalog.pg_namespace AS tn ON tn.oid = t.relnamespace LEFT JOIN pg_catalog.pg_class AS own ON own.reltoastrelid = t.oid LEFT JOIN pg_catalog.pg_namespace AS own_n ON own_n.oid = own.relnamespace WHERE c.oid = ANY ($1::oid[]) AND n.nspname <> ALL ('{pg_catalog,information_schema}'::name[]) AND NOT (n.nspname = 'public' AND c.relname = 'zzz_locked_log')",
			[oids]
		),
		(rows) =>
			Arr.map(
				rows,
				([relkind, schema, name, tableSchema, table, tableKind, ownSchema, own]): HeldRelation => {
					const printed = (s: unknown, n: unknown) =>
						printObjectName({ schema: String(s), name: String(n) })
					if (tableKind === "t") {
						return { kind: "toast", table: printed(ownSchema, own) }
					}
					return relkind === "i"
						? { kind: "index", index: printed(schema, name), table: printed(tableSchema, table) }
						: { kind: "relation", relation: printed(schema, name) }
				}
			)
	)

/**
 * The case `s` installed and measured (see the header): every lawful call of it (planned-queries.fixtures.ts
 * callsOf), each on a brand-new backend of its Db, then again on the same session, with the relations the compile states
 * it locks. `note` notes each situation a measured call reaches.
 */
export const lockedCalls = (
	s: PlanSketch,
	note: (feature: PlannedFeature) => void
): Effect.Effect<ReadonlyArray<LockedCall>, CompileError | SqlError, Substrate | Scope.Scope> =>
	Effect.gen(function* () {
		const generated = yield* installGenerated(
			(name) => {
				const b = builtPlan(s, name)
				return { schema: b.schema, logins: [b.world.server] }
			},
			{ label: "locked_relations", ambient: ordinarySession }
		)
		const installed = generated.installed
		const b = builtPlan(s, installed.declared)
		const login = b.world.server
		const substrate = yield* Substrate
		const stated = defined(
			(yield* Effect.orDie(
				lockedRelationsOf(
					login,
					snapshotValue(installed.snapshot, installed.installation),
					login.workload
				)
			)).get("app"),
			"the locked relations of the full world's role"
		)
		for (const statement of snapshotSetup) {
			yield* substrate.admin.query(statement, [])
		}
		const tables = yield* substrate.admin.queryValues(
			"SELECT pg_catalog.format('%I.%I', n.nspname, c.relname) FROM pg_catalog.pg_class AS c JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace WHERE c.relkind = 'r' AND n.nspname = ANY ($1::text[])",
			[installed.installation.names.installed.schemas]
		)
		for (const [table] of tables) {
			yield* substrate.admin.query(snapshotTrigger(String(table)), [])
		}
		const db = yield* Effect.orDie(openServedDb(installed, login.roles.app, {}))
		const loaded = yield* Effect.orDie(db.load(b.programs))
		const stored = installed.installation.checked.holding(joinName)?.kind === "stored"
		const out: Array<LockedCall> = []
		for (const call of callsOf(s, stored)) {
			const measuredCall = yield* Effect.scoped(
				Effect.gen(function* () {
					const pool = yield* poolFor(installed.as(login), {
						...defaultPool,
						seal: db.ctx.pool.seal,
						pool: { kind: "kept", max: 1 }
					})
					const ctx = { ...db.ctx, pool }
					const loadedMember = member(loaded, call.program)
					/** What one call held at COMMIT (Held). */
					const once: Effect.Effect<Held, SqlError> =
						call.kind === "read"
							? Effect.gen(function* () {
									const parse = readCallOf(ctx, loadedMember)
									assert.ok(parse._tag === "Some", `${call.program} loads as a read`)
									const parsed = yield* Effect.orDie(parse.value(call.input))
									const opened = yield* Effect.orDie(parsed.call.open(() => undefined))
									const outcomes = yield* leaseOf(ctx.pool).pipe(
										Effect.mapError(
											leaseRefused(ctx.prologue.snapshot, (reason) => new ReadFailure({ reason }))
										),
										Effect.flatMap((session) =>
											Effect.mapError(
												framedNow(session, dbReadFrame(ctx, parsed.call.advice), [
													opened.statement,
													oneShotStatement(heldSql, [])
												]),
												asReadFailure
											)
										),
										Effect.scoped,
										Effect.orDie
									)
									const rows = defined(outcomes[1], "the read's locks' outcome").rows
									return {
										kind: "held" as const,
										relations: yield* heldOf(
											substrate.admin,
											Arr.map(rows, ([oid]) => String(oid))
										)
									}
								})
							: Effect.gen(function* () {
									yield* substrate.admin.query(`DELETE FROM ${snapshotLog}`, [])
									const outcome = yield* writeOnce(memberCalls(ctx, loadedMember))(call.input).pipe(
										Effect.as("succeeds" as const),
										Effect.catchIf(isRefusal, () => Effect.succeed("refused" as const)),
										bounded,
										Effect.orDie
									)
									if (outcome === "refused") {
										return { kind: "refused" as const }
									}
									const rows = yield* substrate.admin.queryValues(
										`SELECT DISTINCT r::text FROM ${snapshotLog} CROSS JOIN LATERAL pg_catalog.unnest(rels) AS r`,
										[]
									)
									return {
										kind: "held" as const,
										relations: yield* heldOf(
											substrate.admin,
											Arr.map(rows, ([oid]) => String(oid))
										)
									}
								})
					return { cold: yield* once, warm: yield* once }
				})
			)
			Arr.forEach(call.reaches, note)
			out.push({
				program: call.program,
				cold: measuredCall.cold,
				warm: measuredCall.warm,
				stated: defined(stated.get(call.program), `the locked relations of ${call.program}`)
			})
		}
		return out
	})
