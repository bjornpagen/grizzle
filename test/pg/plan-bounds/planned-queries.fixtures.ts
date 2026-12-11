/**
 * What planned-queries.test.ts reads: its space of schemas and workloads, and each case's run.
 *
 * A case is a unit Doc and one to three of its members, each keyed by `doc` and `k0` and holding `v0`, closed or
 * mutable, a later member half the time a child of the first, a containment PostgreSQL states as a foreign key; half the
 * time the join of every member at `(doc, k0)`, a derived relation the installation stores or reads live, and half of
 * those a check of it, a rule over a query the judge holds. Its workload reads each member and the join by `doc`, pages
 * the first member by `doc` in `k0`'s order, a window of its start, inserts
 * every member at once, and puts and deletes each mutable member, a put moving its fact's value in place, a delete of
 * the first member's fact its children reference refused by their foreign key.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { array, boolean, type Gen, int } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, Option, Record as Rec, type Scope, String as Str } from "effect"
import { memberCalls, variantOf } from "#adapter/db/handles.ts"
import {
	type CallStatements,
	coldPlansOf,
	plannedQueriesOf,
	type PlannedQueries,
	realizedColdPlansOf,
	realizedQueriesOf,
	statementsOf
} from "#adapter/public/compile.ts"
import type { LoadedMember } from "#adapter/served/load.ts"
import type { Json } from "#compiler/core/canonical.ts"
import type { CompileError } from "#compiler/core/errors.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { Sqlstate } from "#compiler/core/sqlstate.ts"
import type {
	ColdPlans,
	PlannedRealization,
	RealizedEntries,
	RealizedRefusal
} from "#compiler/plan/migration.ts"
import { servedFile } from "#compiler/plan/serve.ts"
import { Logic } from "#compiler/public/compute.ts"
import { generated, int8 } from "#compiler/public/fields.ts"
import { param } from "#compiler/public/query.ts"
import {
	type AnyLogin,
	type AnyLoginRole,
	type AnySchema,
	contained,
	key,
	mutable,
	on,
	relation as generatedOf,
	schema,
	unit
} from "#compiler/public/schema.ts"
import { paged } from "#compiler/public/workload.ts"
import { logicValue } from "#compiler/query/build/logic.ts"
import { queryOver, varsOver } from "#compiler/query/build/query.ts"
import type { RuleValue } from "#compiler/query/build/rule.ts"
import {
	noImmediate,
	type NothingRecorded,
	type WriteImmediate
} from "#compiler/runtime/write/flight.ts"
import { derivedBuilder, relationBuilder } from "#compiler/schema/relation.ts"
import { checkBuilder } from "#compiler/schema/statements.ts"
import type { FieldBase, GeneratedField } from "#compiler/types/fields/field.ts"
import type { Relation } from "#compiler/types/schema/relation.ts"
import type { Statement } from "#compiler/types/schema/statements.ts"
import { changeSetOver as ChangeSet } from "#compiler/write/changeset/value.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { isRefusal, readOnce, writeOnce } from "#test/support/calls.ts"
import { bounded, leaseOf } from "#test/support/deadline.ts"
import { pgCluster } from "#test/support/env.ts"
import { installGenerated } from "#test/support/install-migrate.ts"
import type { PgConnection, SqlError } from "#test/support/pg.ts"
import type { SessionPool } from "#adapter/wire/pool.ts"
import { defaultPool, poolFor, rowsOn } from "#test/support/pg/adapter/support.ts"
import { member, openServedDb } from "#test/support/served-db.ts"
import { snapshotValue } from "#test/support/snapshot-json.ts"
import { superuserClient } from "#test/support/substrate/shared.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"
import { type FrontendMessage, makeTap, type WireWindow } from "#test/support/wire-tap.ts"
import { fullWorld } from "#test/support/worlds.ts"

/** A member of the unit: whether it is mutable, and whether it is a child of the first member at `(doc, k0)`. */
interface MemberSketch {
	readonly mutable: boolean
	readonly child: boolean
}

/** A case (see the header): its members, the first never a child, and the join and its check, each where drawn. */
export interface PlanSketch {
	readonly members: Arr.NonEmptyReadonlyArray<MemberSketch>
	readonly join: { readonly kind: "none" } | { readonly kind: "join"; readonly checked: boolean }
	/** How many value fields each member holds past its key, `v0` the first. */
	readonly width: number
	/** How many facts of each member the insert of every member writes, at `k0` 1 and up. */
	readonly rows: number
	/**
	 * Whether the first member holds `g`, generated as `GREATEST(k0, doc)`, and a key over `(doc, g)`, a unique object the insert
	 * probes, its pairs within the input and its stored occupants, at a generated field as qti-pie's node's.
	 */
	readonly generatedKey: boolean
}

export const planGen: Gen<PlanSketch> = (source) => {
	const first: MemberSketch = { mutable: source.draw(boolean), child: false }
	const rest = source.draw(
		array((s) => ({ mutable: s.draw(boolean), child: s.draw(boolean) }), { min: 0, max: 2 })
	)
	return {
		members: [first, ...rest],
		join: source.draw(boolean) ? { kind: "join", checked: source.draw(boolean) } : { kind: "none" },
		width: 1,
		rows: 1,
		generatedKey: false
	}
}

/**
 * The widest member of a publish's box (`publishGen`): qti-pie's widest relation its publish writes, 45 fields past its
 * key.
 *
 * @limitKind measured
 * @owner qti-pie publisher_app publish
 * @unit fields
 * @scope publishGen's box
 */
const publishWidest = 45

/**
 * The most facts of a member a publish of the box writes (`publishGen`): qti-pie's publish of one one-item package
 * writes 69 rows.
 *
 * @limitKind measured
 * @owner qti-pie publisher_app publish
 * @unit facts
 * @scope publishGen's box
 */
const publishRows = 69

/**
 * A publish (publish-budget.test.ts): two to four members, every one past the first a child of it, each of one to
 * `publishWidest` value fields, the insert of every member writing one to `publishRows` facts of each, its join stored
 * or live and checked, so a call meets the judge's parts, its captures on each member and the join's upkeep.
 */
export const publishGen: Gen<PlanSketch> = (source) => {
	const rest = source.draw(
		array((s) => ({ mutable: s.draw(boolean), child: true }), { min: 1, max: 3 })
	)
	return {
		members: [{ mutable: false, child: false }, ...rest],
		join: { kind: "join", checked: true },
		width: source.draw(int(1, publishWidest)),
		rows: source.draw(int(1, publishRows)),
		generatedKey: true
	}
}

/** The situations a case reaches, which the property requires each of. */
export type PlannedFeature =
	| "a rule over a query judged"
	| "a refused write"
	| "a mutable fact put"
	| "a referenced row deleted"
	| "a stored join kept"
	| "a read"
	| "a paged read"

/** The value a lawful call's facts hold, under the check's bound, and a refused call's, past it. */
export const lawful = 1n
const bound = 1000n

/**
 * The function the first member's generated field `g` calls (PlanSketch `generatedKey`), the only call of it in the
 * schema, so its occurrences in a statement's text are the places the statement computes `g`.
 */
export const generationCall = "GREATEST("

const memberName = (at: number): string => `M${String(at)}`
export const joinName = "J"

/**
 * A generated relation value: its name, fields and key are known only at run time, so its type is the widest the
 * relation constructor gives.
 */
type RelationValue = Relation<
	string,
	Record<string, FieldBase | GeneratedField<FieldBase>>,
	readonly [string, ...Array<string>]
>

/** A fact of the join as its check reads it: its v0. */
interface JoinRow {
	readonly v0: unknown
}

/** The case's schema under `name`, its full world's login, whose workload holds its programs, and the programs. */
export const builtPlan = (s: PlanSketch, name: string) => {
	const written: { readonly doc: typeof int8; readonly k0: typeof int8 } & Readonly<
		Record<`v${number}`, typeof int8>
	> = {
		doc: int8,
		k0: int8,
		...Rec.fromEntries(Array.from({ length: s.width }, (_, v) => [`v${String(v)}`, int8] as const))
	}
	const members = Arr.map(s.members, (_, at): RelationValue =>
		at === 0 && s.generatedKey
			? generatedOf.generated("M0", written, ["doc", "k0"], (r) => ({
					g: generated(int8, Logic.greatest(r.k0, r.doc))
				}))
			: relationBuilder(memberName(at), written, ["doc", "k0"], [])
	)
	const memberAt = (at: number): RelationValue => defined(members[at], "a member value")
	const base = schema(name, members, [
		unit("Doc", { doc: int8 }, "keyed"),
		...Arr.flatMap(s.members, (m, at) => (m.mutable ? [mutable(memberAt(at))] : [])),
		...Arr.flatMap(s.members, (m, at) =>
			m.child ? [contained(on(memberAt(at), "doc", "k0"), on(memberAt(0), "doc", "k0"))] : []
		),
		...(s.generatedKey ? [key(on(memberAt(0), "doc", "g"))] : [])
	])
	const join =
		s.join.kind === "none"
			? Option.none()
			: Option.some(
					derivedBuilder(
						joinName,
						queryOver(base).rule((r: RuleValue) => {
							const first = varsOver(memberAt(0), "j0")
							let ruled = r.match(memberAt(0), {
								doc: first["doc"],
								k0: first["k0"],
								v0: first["v0"]
							})
							for (const [at, other] of members.slice(1).entries()) {
								const m = varsOver(other, `j${String(at + 1)}`)
								ruled = ruled.match(other, { doc: first["doc"], k0: first["k0"], v0: m["v0"] })
							}
							return ruled.find({ doc: first["doc"], k0: first["k0"], v0: first["v0"] })
						}),
						[]
					)
				)
	const top = Option.match(join, {
		onNone: () => base,
		onSome: (j) => {
			const checks: ReadonlyArray<Statement> =
				s.join.kind === "join" && s.join.checked
					? [checkBuilder("Small", j, (row: JoinRow) => logicValue.lt(row.v0, bound), [])]
					: []
			return schema.extend([base], `${name}_1`, [j], checks)
		}
	})
	const readOf = (relation: RelationValue | Option.Option.Value<typeof join>, at: string) =>
		queryOver(top).rule((r: RuleValue) => {
			const x = varsOver(relation, at)
			return r
				.match(relation, { doc: param("doc", int8), k0: x["k0"], v0: x["v0"] })
				.find({ k0: x["k0"], v0: x["v0"] })
		})
	const programs: Readonly<Record<string, unknown>> = Rec.fromEntries([
		...Arr.map(members, (m, at) => [`read${String(at)}`, readOf(m, `r${String(at)}`)] as const),
		["page0", paged(readOf(memberAt(0), "p0").orderBy(["k0", "asc"]))] as const,
		...Option.match(join, {
			onNone: () => [],
			onSome: (j) => [["readJoin", readOf(j, "rj")] as const]
		}),
		["insertAll", Arr.reduce(members, ChangeSet.empty(top), (cs, m) => cs.insert(m, []))] as const,
		...Arr.flatMap(s.members, (m, at) =>
			m.mutable
				? [
						[`put${String(at)}`, ChangeSet.empty(top).put(memberAt(at), [])] as const,
						[`delete${String(at)}`, ChangeSet.empty(top).delete(memberAt(at), [])] as const
					]
				: []
		)
	])
	return { schema: top, programs, world: fullWorld(top, programs, []) }
}

/**
 * The calls of a case, in order: each read; a lawful insert of every member at document 1; where a check holds the join,
 * an insert at document 2 past its bound, which the judge refuses; and a put of each mutable member at document 1, its
 * fact's value moved, then a delete of it, the first's refused where its children reference it. `stored` is whether the installation
 * stores the join, which its upkeep keeps at each write.
 */
/** A fact of case `s`'s member at `(doc, k0)`, each value field `v`. */
const factOf = (s: PlanSketch, doc: bigint, k0: bigint, v: bigint) => ({
	doc,
	k0,
	...Rec.fromEntries(Array.from({ length: s.width }, (_, at) => [`v${String(at)}`, v] as const))
})

/** The insert of every member of case `s` at document `doc`, `s.rows` facts of each, each value `v`. */
export const insertOf = (
	s: PlanSketch,
	doc: bigint,
	v: bigint
): PlanCall<PlannedFeature>["input"] => ({
	params: {},
	facts: {
		insert: Rec.fromEntries(
			Arr.map(
				s.members,
				(_, at) =>
					[
						memberName(at),
						Array.from({ length: s.rows }, (_, k) => factOf(s, doc, BigInt(k + 1), v))
					] as const
			)
		)
	}
})

export const callsOf = (
	s: PlanSketch,
	stored: boolean
): ReadonlyArray<PlanCall<PlannedFeature>> => {
	const row = (doc: bigint, v: bigint) => [factOf(s, doc, 1n, v)]
	const checked = s.join.kind === "join" && s.join.checked
	return [
		...Arr.map(s.members, (_, at) => ({
			program: `read${String(at)}`,
			kind: "read" as const,
			input: { params: { doc: 1n }, facts: {} },
			reaches: ["a read" as const]
		})),
		{
			program: "page0",
			kind: "read" as const,
			input: {
				params: { doc: 1n },
				facts: {},
				window: { anchor: { kind: "start" }, size: 2 }
			},
			reaches: ["a read" as const, "a paged read" as const]
		},
		...(s.join.kind === "join"
			? [
					{
						program: "readJoin",
						kind: "read" as const,
						input: { params: { doc: 1n }, facts: {} },
						reaches: ["a read" as const]
					}
				]
			: []),
		{
			program: "insertAll",
			kind: "write",
			input: insertOf(s, 1n, lawful),
			reaches: [
				...(checked ? (["a rule over a query judged"] as const) : []),
				...(stored ? (["a stored join kept"] as const) : [])
			]
		},
		...(checked
			? [
					{
						program: "insertAll",
						kind: "write" as const,
						input: insertOf(s, 2n, bound + 1n),
						reaches: ["a refused write" as const]
					}
				]
			: []),
		...Arr.flatMap(s.members, (m, at) =>
			m.mutable
				? [
						{
							program: `put${String(at)}`,
							kind: "write" as const,
							input: { params: {}, facts: { put: { [memberName(at)]: row(1n, lawful + 1n) } } },
							reaches: ["a mutable fact put" as const]
						},
						{
							program: `delete${String(at)}`,
							kind: "write" as const,
							input: { params: {}, facts: { delete: { [memberName(at)]: row(1n, lawful + 1n) } } },
							reaches:
								at === 0 && Arr.some(s.members, (c) => c.child)
									? (["a referenced row deleted"] as const)
									: []
						}
					]
				: []
		)
	]
}

/** The settings that turn pg_stat_statements on in the case's database alone, as second-call.fixtures.ts sets them. */
const tracked = [
	"compute_query_id = 'on'",
	"pg_stat_statements.track = 'all'",
	"pg_stat_statements.track_planning = 'on'"
] as const

/** A user and level a call's entries are counted by (PlannedQueries `by`). */
type Class = `${"login" | "role" | "owner"} ${"top" | "nested"}`

/** A call's outcome as its bound is read by it (PlannedOutcomes). */
type PlannedOutcome = "succeeds" | "refused"

/** One call's entries, by class, and their texts, each with its user and level. */
interface Entries {
	readonly entries: ReadonlyMap<Class, number>
	readonly texts: ReadonlyArray<string>
}

/** A statement a call ran at the top level as its role, as pg_stat_statements keys it: its query id and its text. */
/** What PostgreSQL planned for one call: its plans, top-level and nested, the bytes of the texts it planned, each
 * entry's normalized text counted once for each of its plans, and the texts of the entries it planned, each with its
 * plans. */
interface PlannedWork {
	readonly plans: number
	readonly bytes: number
	readonly texts: ReadonlyArray<string>
}

interface RoleStatement {
	readonly queryId: string
	readonly query: string
}

/** One call measured: its outcome, its entries, its count as it ran (realizedQueriesOf), and the statements it ran at
 * the top level as its role (RoleStatement). */
interface Call extends Entries {
	readonly outcome: PlannedOutcome
	readonly realized: RealizedEntries
	/** What it compiled and planned as it ran, as a session's first call (realizedColdPlansOf). */
	readonly realizedCold: ColdPlans
	readonly asRole: ReadonlyArray<RoleStatement>
	readonly planned: PlannedWork
}

/**
 * How many tuples each table of `schemas` has had inserted, updated and deleted, by its printed name, as the
 * cumulative statistics count them (pg_stat_all_tables n_tup_ins, n_tup_upd, n_tup_del): a refused transaction's
 * among them (pgstat_relation.c AtEOXact_PgStat_Relations counts attempted actions whatever the outcome), each read
 * once its backend flushed them (`flushed`).
 */
export const tableTuples = (
	admin: PgConnection,
	schemas: ReadonlyArray<string>
): Effect.Effect<ReadonlyMap<string, TupleCounts>, SqlError> =>
	Effect.map(
		admin.queryValues(
			"SELECT s.schemaname::text, s.relname::text, s.n_tup_ins::text, s.n_tup_upd::text, s.n_tup_del::text FROM pg_catalog.pg_stat_all_tables AS s WHERE s.schemaname = ANY ($1::text[])",
			[schemas]
		),
		(rows) =>
			new Map(
				Arr.map(
					rows,
					([schema, table, ins, upd, del]) =>
						[
							`${quoteIdent(String(schema))}.${quoteIdent(String(table))}`,
							{ insert: Number(ins), update: Number(upd), delete: Number(del) }
						] as const
				)
			)
	)

/** A table's counts of tuples inserted, updated and deleted (`tableTuples`). */
export interface TupleCounts {
	readonly insert: number
	readonly update: number
	readonly delete: number
}

/**
 * The events a call wrote rows at (PlannedRealization `writes`), its statements' and the bodies' behind them, from its
 * tables' tuple counts before and after it (`tableTuples`): each event whose count rose.
 */
export const writesOf = (
	before: ReadonlyMap<string, TupleCounts>,
	after: ReadonlyMap<string, TupleCounts>
): PlannedRealization["writes"] =>
	Arr.flatMap([...after], ([relation, counts]) => {
		const was = before.get(relation) ?? { insert: 0, update: 0, delete: 0 }
		return Arr.map(
			Arr.filter(["insert", "update", "delete"] as const, (event) => counts[event] > was[event]),
			(event) => ({ relation, event })
		)
	})

/**
 * That the backend of `pool`'s one kept session has flushed its counts of the statistics `tableTuples` reads: its own
 * statement that forces its next report (pgstat.c pg_stat_force_next_flush), which the backend makes as that statement
 * ends, before it reports ready for the next (postgres.c, the idle branch's pgstat_report_stat). The pool's login runs
 * it, granted its EXECUTE (`flushable`).
 */
export const flushed = (pool: SessionPool): Effect.Effect<void> =>
	leaseOf(pool).pipe(
		Effect.flatMap((session) => rowsOn(session, "SELECT pg_catalog.pg_stat_force_next_flush()", [])),
		Effect.scoped,
		Effect.orDie,
		Effect.asVoid
	)

/** That `role` may force its backend's report of statistics (`flushed`), which PostgreSQL grants none but a superuser. */
export const flushable = (admin: PgConnection, role: string): Effect.Effect<void, SqlError> =>
	Effect.asVoid(
		admin.query(
			`GRANT EXECUTE ON FUNCTION pg_catalog.pg_stat_force_next_flush() TO ${quoteIdent(role)}`,
			[]
		)
	)

/**
 * A write's call as it ran (PlannedRealization), of its `outcome`: the events it wrote rows at, from its tables' tuple
 * counts before and after it (`writesOf`), the texts its own statements sent (`ownTexts`) in its window of its session
 * (`window`), and a refused call's refusal (`refusalOf`).
 */
export const realizationOf = (
	outcome: "succeeds" | "refused",
	before: ReadonlyMap<string, TupleCounts>,
	after: ReadonlyMap<string, TupleCounts>,
	window: WireWindow,
	enter: string,
	immediate: WriteImmediate
): PlannedRealization => {
	const writes = writesOf(before, after)
	const texts = ownTexts(window.frontend, enter, immediate)
	return outcome === "succeeds"
		? { outcome, writes, texts }
		: { outcome, writes, texts, refusal: refusalOf(window) }
}

/**
 * What refused a call (RealizedRefusal), read off the first ErrorResponse its window's backend sent (`window`): a RAISE
 * of a body grizzle installs where its context's innermost frame, its first line, is a PL/pgSQL function at a RAISE
 * (pl_exec.c plpgsql_exec_error_callback), by that function, its message and its constraint field; else the constraint
 * its fields name, of the relation they name.
 */
export const refusalOf = (window: WireWindow): RealizedRefusal => {
	const error = defined(
		Arr.findFirst(window.backend, (m) => m.type === "E").pipe(Option.getOrUndefined),
		"a refused call's ErrorResponse"
	)
	const field = (code: string): string | undefined => error.fields.get(code)
	const [innermost] = Str.split(field("W") ?? "", "\n")
	const raised = /^PL\/pgSQL function ([^.(]+)\.([^(]+)\(.*\) line \d+ at RAISE$/u.exec(innermost ?? "")
	const constraint = field("n")
	if (raised !== null) {
		return {
			kind: "raise",
			function: `${quoteIdent(defined(raised[1], "a frame's schema"))}.${quoteIdent(defined(raised[2], "a frame's function"))}`,
			message: defined(field("M"), "a RAISE's message"),
			constraint: constraint === undefined ? { kind: "unnamed" } : { kind: "named", name: constraint }
		}
	}
	return {
		kind: "constraint",
		sqlstate: defined(Sqlstate.parse(error.sqlstate), "a refusal's SQLSTATE"),
		relation: `${quoteIdent(defined(field("s"), "a refusal's schema"))}.${quoteIdent(defined(field("t"), "a refusal's table"))}`,
		constraint: defined(constraint, "a refusal's constraint")
	}
}

/** One member measured: a session's first call's entries and a later call's on the same session (`warm`), and its
 * bound. */
interface Measured {
	readonly program: string
	readonly kind: "read" | "write"
	readonly first: Call
	readonly warm: Call
	readonly bound: PlannedQueries
	/** What a session's first call of its member compiles and plans (coldPlansOf). */
	readonly cold: ColdPlans
	/** Every way a call of its member runs (statementsOf), each statement PostgreSQL plans with the query id the
	 * EXPLAIN of it as a prepared statement gives it, its SET CONSTRAINTS IMMEDIATE, a utility statement, by its text. */
	readonly ways: ReadonlyArray<{
		readonly way: CallStatements
		readonly queryIds: ReadonlyArray<string | undefined>
	}>
	/** The login's frame as its role runs it (served/forms.ts ServedPrologue, ServedSession): its prologue's entering
	 * of the role, by the query id EXPLAIN gives it, and its COMMIT's text. */
	readonly frame: { readonly enter: string | undefined; readonly commit: string }
}

/**
 * The query id of `sql` as PostgreSQL plans it as a prepared statement: prepared under SQL's PREPARE, its EXPLAIN
 * (VERBOSE) of an EXECUTE of it, each parameter NULL, states the jumble of its query, which pg_stat_statements keys an
 * entry by, then deallocated; one session's, pinned for it. None where the plan states none.
 */
const explainedId = (
	admin: PgConnection,
	sql: string,
	recorded: NothingRecorded
): Effect.Effect<string | undefined, SqlError> =>
	Effect.scoped(
		Effect.gen(function* () {
			const pinned = yield* admin.pin
			yield* pinned.queryValues("SET compute_query_id = on", [])
			yield* pinned.queryValues("BEGIN", [])
			if (recorded.kind === "set") {
				yield* pinned.queryValues(recorded.text, [])
			}
			yield* pinned.queryValues(`PREPARE explained_statement AS ${sql}`, [])
			const [counted] = yield* pinned.queryValues(
				"SELECT pg_catalog.cardinality(p.parameter_types)::text FROM pg_catalog.pg_prepared_statements AS p WHERE p.name = 'explained_statement'",
				[]
			)
			const params = Number(counted?.[0])
			const args =
				params === 0
					? ""
					: `(${Arr.join(
							Array.from({ length: params }, () => "NULL"),
							", "
						)})`
			const rows = yield* pinned.queryValues(
				`EXPLAIN (VERBOSE) EXECUTE explained_statement${args}`,
				[]
			)
			yield* pinned.queryValues("DEALLOCATE explained_statement", [])
			yield* pinned.queryValues("ROLLBACK", [])
			const prefix = "Query Identifier: "
			const line = Arr.findFirst(rows, ([cell]) =>
				Str.startsWith(prefix)(Str.trimStart(String(cell)))
			)
			return Option.isSome(line)
				? Str.slice(prefix.length)(Str.trimStart(String(line.value[0])))
				: undefined
		})
	)

/**
 * The texts a write's own statements sent in its transaction, each prepared statement's once, read off the frontend
 * messages of its session (`frontend`): the statements it binds by name after its prologue's entering of the role
 * (`enter`), the last transaction's, but its SET CONSTRAINTS IMMEDIATE (`immediate`), a step of its frame. A session's
 * first lease's reap window read and seal, and a stand-up's transaction, come before it.
 */
export const ownTexts = (
	frontend: ReadonlyArray<FrontendMessage>,
	enter: string,
	immediate: WriteImmediate
): number => {
	const bound = Arr.flatMap(frontend, (m) => (m.type === "B" && m.name !== "" ? [m.name] : []))
	const own = bound.slice(bound.lastIndexOf(enter) + 1)
	return new Set(
		Arr.filter(own, (name) => immediate.kind === "none" || name !== immediate.text.name)
	).size
}

/**
 * What the variant `way` runs of `loaded` sets before its statements are planned apart (runtime/write/flight.ts
 * NothingRecorded), its decision's contexts walked as `way` holds them: none of a read's.
 */
const recordedOf = (loaded: LoadedMember, way: CallStatements): NothingRecorded => {
	if (loaded.kind !== "change" || way.call.kind !== "change") {
		return { kind: "none" }
	}
	let variants = loaded.variants
	for (const held of way.call.contexts) {
		variants =
			variants.kind === "split" ? (held.holding ? variants.holding : variants.lacking) : variants
	}
	return variants.kind === "change"
		? variants.change.entry.program.nothingRecorded
		: assert.fail("a way's contexts walk its member's decision to one variant")
}

/** The entries of a call `rows` read (`measured`), each a row of its user, its level and its text, by class. */
const entriesOf = (
	rows: ReadonlyArray<ReadonlyArray<string | null>>,
	loginRole: string
): Entries => {
	const classes = new Map<Class, number>()
	for (const [rolname, toplevel] of rows) {
		const user = rolname === pgCluster.owner ? "owner" : rolname === loginRole ? "login" : "role"
		const key: Class = `${user} ${toplevel === "true" ? "top" : "nested"}`
		classes.set(key, (classes.get(key) ?? 0) + 1)
	}
	return {
		entries: classes,
		texts: Arr.map(rows, ([rolname, toplevel, text]) => `${rolname} ${toplevel} ${text}`)
	}
}

/**
 * A world measured (`measuredWorld`): its schema, its login, whose role `app` its Db opens on with the token `payload`,
 * and the programs it loads, as `built` builds them under an installation's declared name; and its calls, as `calls`
 * reads them of whether the installation stores the join (`joinName`).
 */
export interface MeasuredWorld<F extends string> {
	readonly built: (name: string) => {
		readonly schema: AnySchema
		readonly login: AnyLogin & { readonly roles: { readonly app: AnyLoginRole } }
		readonly programs: Readonly<Record<string, unknown>>
	}
	readonly calls: (stored: boolean) => ReadonlyArray<PlanCall<F>>
	readonly payload: Json
}

/** One call of a case: the program it calls, its input (its params, its facts and a paged read's window), and the
 * situation it reaches. */
export interface PlanCall<F extends string> {
	readonly program: string
	readonly kind: "read" | "write"
	readonly input: Readonly<Record<string, unknown>>
	readonly reaches: ReadonlyArray<F>
}

/** The case `s` measured (`measuredWorld`): its world (builtPlan) and its calls (callsOf), its Db holding no claim. */
export const measured = (
	s: PlanSketch,
	note: (feature: PlannedFeature) => void
): Effect.Effect<ReadonlyArray<Measured>, CompileError | SqlError, Substrate | Scope.Scope> =>
	measuredWorld(
		{
			built: (name) => {
				const b = builtPlan(s, name)
				return { schema: b.schema, login: b.world.server, programs: b.programs }
			},
			calls: (stored) => callsOf(s, stored),
			payload: {}
		},
		note
	)

/**
 * The world `w` installed as `grizzle generate` drafts and serves it, its database's statements counted
 * (pg_stat_statements on for it alone), its login's bound read from the compile (plannedQueriesOf, under the snapshot
 * its installation reached), and each of its calls made on a brand-new backend of its Db, a session's first call, then
 * again on the same session, a warm call, each after pg_stat_statements_reset of the database's entries: each call's
 * entries, by the user each ran as (the login's own, its role, the installation's owner) and whether it ran at the top
 * level, and the bound of its member. `note` notes each situation a call reaches.
 */
export const measuredWorld = <F extends string>(
	w: MeasuredWorld<F>,
	note: (feature: F) => void
): Effect.Effect<ReadonlyArray<Measured>, CompileError | SqlError, Substrate | Scope.Scope> =>
	Effect.gen(function* () {
		const generated = yield* installGenerated(
			(name) => {
				const b = w.built(name)
				return { schema: b.schema, logins: [b.login] }
			},
			{ label: "planned_queries", ambient: ordinarySession }
		)
		const installed = generated.installed
		const b = w.built(installed.declared)
		const login = b.login
		const substrate = yield* Substrate
		for (const setting of tracked) {
			yield* substrate.admin.query(
				`ALTER DATABASE ${quoteIdent(substrate.database)} SET ${setting}`,
				[]
			)
		}
		const statistics = yield* superuserClient(
			substrate.cluster,
			pgCluster.owner,
			"planned queries statistics"
		)
		const [database] = yield* statistics.query(
			"SELECT d.oid::text FROM pg_catalog.pg_database AS d WHERE d.datname = $1::text",
			[substrate.database]
		)
		const dbid = defined(database?.[0] ?? undefined, "the case database's oid")
		const planned = yield* Effect.orDie(
			plannedQueriesOf(
				login,
				snapshotValue(installed.snapshot, installed.installation),
				login.workload
			)
		)
		const bounds = defined(planned.get("app"), "the bound of the full world's role")
		const colds = defined(
			(yield* Effect.orDie(
				coldPlansOf(
					login,
					snapshotValue(installed.snapshot, installed.installation),
					login.workload
				)
			)).get("app"),
			"the first plans of the full world's role"
		)
		const realizing = defined(
			(yield* Effect.orDie(
				realizedQueriesOf(
					login,
					snapshotValue(installed.snapshot, installed.installation),
					login.workload
				)
			)).get("app"),
			"the realized counts of the full world's role"
		)
		const realizedColds = defined(
			(yield* Effect.orDie(
				realizedColdPlansOf(
					login,
					snapshotValue(installed.snapshot, installed.installation),
					login.workload
				)
			)).get("app"),
			"the realized first plans of the full world's role"
		)
		const statements = defined(
			(yield* Effect.orDie(
				statementsOf(
					login,
					snapshotValue(installed.snapshot, installed.installation),
					login.workload
				)
			)).get("app"),
			"the statements of the full world's role"
		)
		const file = servedFile(generated.served.get(login.name))
		if (!file.ok) {
			return yield* Effect.die(file.error)
		}
		const frame = {
			enter: yield* explainedId(substrate.admin, file.value.prologue.enter.sql, { kind: "none" }),
			commit: file.value.session.commit
		}
		const enterName = file.value.prologue.enter.name
		const schemas = [...installed.installation.names.installed]
		const loginRole = installed.as(login).role
		yield* flushable(substrate.admin, loginRole)
		const db = yield* Effect.orDie(openServedDb(installed, login.roles.app, w.payload))
		const loaded = yield* Effect.orDie(db.load(b.programs))
		const out: Array<Measured> = []
		const stored = installed.installation.checked.holding(joinName)?.kind === "stored"
		for (const call of w.calls(stored)) {
			const [first, warm] = yield* Effect.scoped(
				Effect.gen(function* () {
					const tap = makeTap(substrate.cluster)
					const pool = yield* poolFor(installed.as(login), {
						...defaultPool,
						seal: db.ctx.pool.seal,
						transport: { kind: "given", transport: tap.transport },
						pool: { kind: "kept", max: 1 }
					})
					const loadedMember = member(loaded, call.program)
					const calls = memberCalls({ ...db.ctx, pool }, loadedMember)
					/** The statement a write sends last before COMMIT, a step of its frame (runtime/write/flight.ts
					 * WriteImmediate); none of a read. */
					const immediate =
						loadedMember.kind === "change"
							? variantOf(db.ctx, loadedMember.variants).entry.program.immediate
							: noImmediate
					const bound = defined(bounds.get(call.program), `the bound of ${call.program}`)
					/** The call's entries, the database's reset before it, and its count as it ran. */
					const once = (of: "first" | "warm") =>
						Effect.gen(function* () {
							const before = yield* tableTuples(substrate.admin, schemas)
							yield* statistics.query("SELECT public.pg_stat_statements_reset(0, $1::oid, 0)", [
								dbid
							])
							const mark = tap.mark()
							const outcome: PlannedOutcome = yield* call.kind === "read"
								? readOnce(calls)(call.input).pipe(Effect.orDie, Effect.as("succeeds" as const))
								: writeOnce(calls)(call.input).pipe(
										Effect.as("succeeds" as const),
										Effect.catchIf(isRefusal, () => Effect.succeed("refused" as const)),
										Effect.orDie
									)
							const rows = yield* statistics.query(
								"SELECT r.rolname::text, s.toplevel::text, pg_catalog.left(s.query, 120) FROM public.pg_stat_statements AS s JOIN pg_catalog.pg_roles AS r ON r.oid = s.userid WHERE s.dbid = $1::oid AND s.calls > 0",
								[dbid]
							)
							const [work] = yield* statistics.query(
								"SELECT pg_catalog.sum(s.plans)::text, pg_catalog.sum(s.plans * pg_catalog.octet_length(s.query))::text FROM public.pg_stat_statements AS s WHERE s.dbid = $1::oid",
								[dbid]
							)
							const plannedTexts = yield* statistics.query(
								"SELECT s.plans::text || ' ' || s.toplevel::text || ' ' || pg_catalog.left(s.query, 160) FROM public.pg_stat_statements AS s WHERE s.dbid = $1::oid AND s.plans > 0",
								[dbid]
							)
							const asRole = yield* statistics.query(
								"SELECT s.queryid::text, s.query FROM public.pg_stat_statements AS s JOIN pg_catalog.pg_roles AS r ON r.oid = s.userid WHERE s.dbid = $1::oid AND s.calls > 0 AND s.toplevel AND r.rolname <> $2::text AND r.rolname <> $3::text",
								[dbid, pgCluster.owner, loginRole]
							)
							const window = tap.since(mark)
							yield* flushed(pool)
							const after = yield* tableTuples(substrate.admin, schemas)
							const measured = entriesOf(rows, loginRole)
							/**
							 * A write's count as it ran, of the variant this Db runs by its claims, given its writes and
							 * the texts its own statements sent (ownTexts); a read's is its bound.
							 */
							const realization = realizationOf(outcome, before, after, window, enterName, immediate)
							const realized: RealizedEntries =
								call.kind === "read"
									? bound.kind === "bounded"
										? { kind: "counted", entries: bound[of][outcome] }
										: bound
									: defined(
											realizing.get(call.program),
											`the realized count of ${call.program}`
										)(db.ctx.claims)(of, realization)
							return {
								outcome,
								...measured,
								planned: {
									plans: Number(work?.[0] ?? 0),
									bytes: Number(work?.[1] ?? 0),
									texts: Arr.map(plannedTexts, ([text]) => String(text))
								},
								asRole: Arr.map(asRole, ([queryId, query]) => ({
									queryId: String(queryId),
									query: String(query)
								})),
								realized,
								realizedCold: defined(
									realizedColds.get(call.program),
									`the realized first plans of ${call.program}`
								)(db.ctx.claims)(
									call.kind === "read" ? { outcome: "succeeds", writes: [], texts: 1 } : realization
								)
							}
						})
					return [yield* once("first"), yield* once("warm")] as const
				})
			)
			Arr.forEach(call.reaches, note)
			out.push({
				program: call.program,
				kind: call.kind,
				first,
				warm,
				bound: defined(bounds.get(call.program), `the bound of ${call.program}`),
				cold: defined(colds.get(call.program), `the first plans of ${call.program}`),
				ways: yield* Effect.forEach(
					defined(statements.get(call.program), `the statements of ${call.program}`),
					(way) =>
						Effect.map(
							Effect.forEach(way.statements, (st) =>
								st.step === "immediate"
									? Effect.succeed(st.sql)
									: explainedId(
											substrate.admin,
											st.sql,
											recordedOf(member(loaded, call.program), way)
										)
							),
							(queryIds) => ({ way, queryIds })
						)
				),
				frame
			})
		}
		return out
	}).pipe(bounded)
