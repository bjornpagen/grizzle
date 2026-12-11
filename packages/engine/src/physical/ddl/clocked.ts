/**
 * The guard of every clock (ir/instant.ts Clock), and the one writer of its scope's head: every row a writer adds to a
 * clock's relation, or moves within it, holds its transaction's instant of the clock at its scope's key, whoever writes
 * it, a served Db, a role's direct SQL, a migration's data step and the owner alike, so a scope's instants are
 * commit-ordered across its clocks for every writer (ir/instant.ts scopeOrder), and a prover that reads that order
 * holds for every row it reads.
 *
 * A transaction's instant at a key is the one its first admitted row there states, above the head's instant of every
 * transaction before it: the guard sets the head from the rows a statement admitted (`settled`), each key's locked
 * first, so the head row's `__stamper` is the transaction's 64-bit id and its instant the transaction's from then on,
 * which no other transaction can move until it ends, since the guard, as the stamp before it, holds the head row's
 * lock. The stamp function (physical/ddl/stamps.ts) only reads: it locks the key's head and returns the instant a row
 * there takes, `greatest(clock, h + 1)` or the transaction's own, and writes no head, so a call of it at a key no row of
 * its caller's lands on sets nothing another transaction reads. Only rows the inserting role's policy admitted reach the
 * guard, a trigger PostgreSQL runs as its definer whatever the role holds: no role sets a head at a key its rows do not
 * hold. Each relation of a clock has one guard of each event:
 *
 *   CREATE OR REPLACE FUNCTION <schema>.<clock guard of R>() RETURNS trigger ... SECURITY DEFINER AS $$
 *   BEGIN
 *     <the head set from the statement's distinct keys and instants (`settled`)>
 *     IF EXISTS (SELECT FROM (SELECT DISTINCT "r1"."<k1>", …, "r1"."<at>" FROM "news" AS "r1") AS "r2"("c1", …)
 *         WHERE NOT EXISTS (SELECT FROM <head> AS "r3" WHERE "r3"."<k1>" = "r2"."c1" AND …
 *           AND "r3"."__instant" = "r2"."c<n>")) THEN
 *       RAISE EXCEPTION '…' USING ERRCODE = 'check_violation', CONSTRAINT = '__clocked', …;
 *     END IF;
 *     …one test a clock of R…
 *     RETURN NEW;
 *   END $$
 *   CREATE TRIGGER "__clocked" AFTER INSERT ON R REFERENCING NEW TABLE AS "news" FOR EACH STATEMENT
 *     EXECUTE FUNCTION <schema>.<clock guard of R>()
 *
 *   CREATE OR REPLACE FUNCTION <schema>.<clock move guard of R>() RETURNS trigger ... SECURITY DEFINER AS $$
 *   BEGIN
 *     IF ROW(NEW."<k1>", …, NEW."<at>") <> ROW(OLD."<k1>", …, OLD."<at>") THEN
 *       <the head set from the new key and instant (`settled`)>
 *       IF NOT EXISTS (SELECT FROM <head> AS "r1" WHERE "r1"."<k1>" = NEW."<k1>" AND … AND "r1"."__instant" = NEW."<at>") THEN
 *         RAISE EXCEPTION '…' USING ERRCODE = 'check_violation', CONSTRAINT = '__clock_moved', …;
 *       END IF;
 *     END IF;
 *     …
 *     RETURN NEW;
 *   END $$
 *   CREATE CONSTRAINT TRIGGER "__clock_moved" AFTER UPDATE OF "<k1>", …, "<at>" ON R DEFERRABLE INITIALLY DEFERRED
 *     FOR EACH ROW EXECUTE FUNCTION <schema>.<clock move guard of R>()
 *
 * The insert guard runs once a statement, as a sealed unit's seal guard does (physical/ddl/seal.ts): three probes of
 * the head's primary key for each distinct key the statement's rows hold, its lock's, its setting's and its test's, so
 * a served write, whose rows of one call at a key share their instant, probes the head three times a key a statement,
 * the row its own stamp locked a moment before. An instant at or below another transaction's head is set nowhere and
 * refused, as are two instants of one key in one transaction: a stamp's instant is above the head, and a direct writer
 * that states its own is held to the same, its clock its own to state as a moved clock's is
 * (docs/reads-and-writes.md "Instants"). The move guard fires only for a row an UPDATE names a clock's or its scope key's column of, which no served
 * write does (a put of a relation with a clock is refused, write/frontend/instants.ts), and tests the row only where
 * the UPDATE changed one: a closed relation's immutability guard refuses such an UPDATE before it already
 * (physical/ddl/immutable.ts), but for a migration's data step, which runs with that guard lifted and this one standing.
 * A DELETE moves no instant: what a key keeps is never above its head.
 *
 * A refusal raises 23514 under the trigger's name on the relation's table, `__clocked` or `__clock_moved`, a name of the
 * root's readable identities no law or constraint takes. A migration that adds a stored row's clock, by a DEFAULT of its
 * instant (deploy/diff/diff.ts stampedColumn), adds a column, which inserts no row, and makes its scope's head again
 * above it.
 */
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	appendNonEmpty,
	flatMapNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import { identifierOf, identity } from "#compiler/core/identity.ts"
import type { Identifier } from "#compiler/core/ids.ts"
import { compareStrings } from "#compiler/core/order.ts"
import { type Clock, clocksOf, headNameOf, scopeKeyAt } from "#compiler/ir/instant.ts"
import type { LawField } from "#compiler/ir/law.ts"
import { clockNow, type InstalledClock } from "#compiler/physical/ddl/clock.ts"
import type { InstallBuilder } from "#compiler/physical/ddl/context.ts"
import { definerTrigger, thisTransaction, triggerRefusal } from "#compiler/physical/ddl/definer.ts"
import { headStamper, unstamped } from "#compiler/physical/ddl/stamps.ts"
import { enforcement } from "#compiler/physical/obligations/graph.ts"
import {
	type CreateConstraintTrigger,
	type CreateTransitionTrigger,
	type Expr,
	type FromItem,
	type Insert,
	type ObjectName,
	type PlStatement,
	transitionTables,
	type Update
} from "#compiler/sql/ast.ts"
import {
	asc,
	binary,
	col,
	compareRows,
	derived,
	distinctCore,
	eq,
	exists,
	lit,
	not,
	objectName,
	operandSelect,
	select,
	simpleSelect,
	table,
	target,
	types
} from "#compiler/sql/build.ts"
import { assignments, ungenerated } from "#compiler/sql/generation.ts"
import { namedQuery } from "#compiler/sql/naming.ts"
import { writtenSublink } from "#compiler/sql/written.ts"
import { headValue } from "#compiler/write/insert/stamp.ts"

/** The constraint every clock guard's refusal of an insert reports, its trigger's name on its table. */
const clockTriggerName: Identifier<"clockTrigger"> = identifierOf(identity.clockTrigger())

/** The constraint every clock guard's refusal of a move reports, its trigger's name on its table. */
const clockMoveTriggerName: Identifier<"clockMoveTrigger"> = identifierOf(
	identity.clockMoveTrigger()
)

/** The fields of a clock's row that hold its scope's key, in the key's order (ir/instant.ts scopeKeyAt), then the clock itself. */
const stampedFields = (clock: Clock): NonEmptyReadonlyArray<LawField> => [
	...scopeKeyAt(clock, clock.child),
	clock.field
]

/**
 * Whether the head of `clock`'s scope, under the alias `head`, holds at a key the instant the guard's own transaction
 * set there (`settled`, which every guard runs before it reads this, so the head at every key its rows hold is its
 * transaction's), the key and the instant `values` gives position for position with stampedFields.
 */
const stampedHere = (
	b: InstallBuilder,
	clock: Clock,
	head: string,
	values: NonEmptyReadonlyArray<Expr>
): Expr => {
	const name = b.names.head(headNameOf(clock.head))
	const columns = [...mapNonEmpty(clock.head.key, (f) => f.column), headValue(clock.head).column]
	return exists(writtenSublink, () =>
		simpleSelect(
			[],
			[table(name.schema, name.name, head)],
			[
				...mapNonEmpty(values, (v, i) =>
					eq(col(head, defined(columns[i], "a head column at each stamped field")), v)
				)
			]
		)
	)
}

/**
 * The head of `clock`'s scope set at the keys `source` gives (columns `c1`, …, the key's), before the guard's test reads
 * it: each key's head the guard's own transaction has not stamped yet locked, a missing one inserted unstamped (stamps.ts
 * `unstamped`), waiting for a transaction that holds it to end, a key it stamped already its lock the transaction's to
 * its end, so it writes nothing of it again; then, at each key no statement of the guard's own transaction set, set to the instant a stamp there
 * returns, the installation's clock `now` (physical/ddl/clock.ts) where the head is unstamped, else the greater of it and
 * one past the head, by the guard's transaction. The test then admits a row at a key only at that instant.
 *
 *   INSERT INTO <head> AS "r4" (…) SELECT DISTINCT "s"."c1", …, <now>, '0'::xid8 FROM <source> AS "s"
 *     WHERE NOT EXISTS (SELECT FROM <head> AS "r6" WHERE "r6"."<k1>" = "s"."c1" AND … AND "r6"."__stamper" = pg_current_xact_id())
 *     ORDER BY "s"."c1", … ON CONFLICT ("<k1>", …) DO UPDATE SET "__stamper" = "r4"."__stamper" WHERE FALSE;
 *   UPDATE <head> AS "r4" SET "<at>" = CASE WHEN "r4"."__stamper" = '0'::xid8 THEN <now>
 *       ELSE greatest(<now>, "r4"."<at>" + 1) END, "__stamper" = pg_current_xact_id()
 *     FROM (SELECT DISTINCT "s"."c1", … FROM <source> AS "s") AS "r5"("c1", …)
 *     WHERE "r4"."<k1>" = "r5"."c1" AND … AND "r4"."__stamper" <> pg_current_xact_id();
 */
const settled = (
	b: InstallBuilder,
	clock: Clock,
	now: Expr,
	source: (alias: string) => FromItem
): NonEmptyReadonlyArray<PlStatement> => {
	const [head, given, keyed, own] = ["r4", "s", "r5", "r6"]
	const name = b.names.head(headNameOf(clock.head))
	const keyColumns = mapNonEmpty(clock.head.key, (f) => f.column)
	const at = headValue(clock.head).column
	const named = mapNonEmpty(keyColumns, (_, i) => `c${i + 1}`)
	const keys = mapNonEmpty(named, (c) => col(given, c))
	const region = { kind: "rows", of: "the guarded head at its key" } as const
	const lock: Insert = {
		kind: "insert",
		with: { kind: "none" },
		table: name,
		alias: { kind: "as", name: head },
		onConflict: {
			kind: "columns",
			columns: keyColumns,
			action: {
				kind: "doUpdate",
				set: assignments(ungenerated, head, [
					{ column: headStamper, value: col(head, headStamper) }
				]),
				where: [lit.bool(false)],
				region
			}
		},
		returning: [],
		columns: [...keyColumns, at, headStamper],
		source: {
			kind: "query",
			query: {
				...select(
					distinctCore(
						[...mapNonEmpty(keys, target), target(now), target(unstamped)],
						[source(given)],
						[
							not(
								exists(writtenSublink, () =>
									simpleSelect(
										[],
										[table(name.schema, name.name, own)],
										[
											...mapNonEmpty(keyColumns, (k, i) =>
												eq(col(own, k), defined(keys[i], "a key column"))
											),
											binary("=", col(own, headStamper), thisTransaction)
										]
									)
								)
							)
						]
					)
				),
				orderBy: keys.map(asc)
			}
		}
	}
	const set: Update = {
		kind: "update",
		with: { kind: "none" },
		table: name,
		alias: head,
		set: assignments(ungenerated, head, [
			{
				column: at,
				value: {
					kind: "case",
					whens: [{ when: eq(col(head, headStamper), unstamped), result: now }],
					else: {
						kind: "greatest",
						args: [now, binary("+", col(head, at), lit.int(1, types.bigint))]
					}
				}
			},
			{ column: headStamper, value: thisTransaction }
		]),
		from: [
			derived(
				namedQuery(
					operandSelect(distinctCore(mapNonEmpty(keys, target), [source(given)], [])),
					named
				),
				keyed,
				false
			)
		],
		where: [
			...mapNonEmpty(keyColumns, (k, i) =>
				eq(col(head, k), col(keyed, defined(named[i], "a key column")))
			),
			binary("<>", col(head, headStamper), thisTransaction)
		],
		returning: [],
		region
	}
	return [
		{ kind: "modify", statement: lock },
		{ kind: "modify", statement: set }
	]
}

/** The refusal a guard raises under `constraint`, its message and hint naming the clock. */
const refusalOf = (clock: Clock, constraint: string, what: string): PlStatement =>
	triggerRefusal({
		errcode: "check_violation",
		constraint: { kind: "constraint", name: constraint },
		message: `a row of ${clock.relation} is ${what} an instant of ${clock.relation}.${clock.field.name} its transaction did not stamp at its key`,
		hint: `leave ${clock.field.name} out of a served insert, which stamps it; a direct writer calls its scope's stamp function first and states the instant it returns`
	})

/** The keys and instants `fields` of `clock` read off `from`, distinct, under `alias`, as `settled` and a test read
 * them: `c1`, …, the key's, then the instant's. */
const givenRows = (
	clock: Clock,
	targets: NonEmptyReadonlyArray<Expr>,
	from: ReadonlyArray<FromItem>,
	alias: string
): FromItem =>
	derived(
		namedQuery(
			operandSelect(distinctCore(mapNonEmpty(targets, target), from, [])),
			mapNonEmpty(stampedFields(clock), (_, i) => `c${i + 1}`)
		),
		alias,
		false
	)

/** The insert guard of one clock (see the header): the head set from the statement's rows (`settled`), then a
 * distinct key and instant of its rows the head does not hold as its transaction's refused. */
const insertGuard = (
	b: InstallBuilder,
	now: Expr,
	clock: Clock
): NonEmptyReadonlyArray<PlStatement> => {
	const [rows, distinct, head] = ["r1", "r2", "r3"]
	const fields = stampedFields(clock)
	const given = (alias: string): FromItem =>
		givenRows(
			clock,
			mapNonEmpty(fields, (f) => col(rows, f.column)),
			[{ kind: "transition", table: transitionTables.news, alias: rows }],
			alias
		)
	const unheld = exists(writtenSublink, () =>
		simpleSelect(
			[],
			[given(distinct)],
			[
				not(
					stampedHere(
						b,
						clock,
						head,
						mapNonEmpty(fields, (_, i) => col(distinct, `c${i + 1}`))
					)
				)
			]
		)
	)
	return appendNonEmpty(settled(b, clock, now, given), {
		kind: "if",
		branches: [{ condition: unheld, body: [refusalOf(clock, clockTriggerName, "inserted at")] }],
		else: []
	})
}

/** The move guard of one clock (see the header): where the UPDATE changed a row's clock or scope key, the head set from
 * its new key and instant (`settled`), then the row refused unless the head holds them as its transaction's. */
const moveGuard = (b: InstallBuilder, now: Expr, clock: Clock): PlStatement => {
	const fields = stampedFields(clock)
	const fieldOf = (record: "OLD" | "NEW", column: string): Expr => ({
		kind: "field",
		record: { kind: "plSpecial", name: record },
		field: column
	})
	const of = (record: "OLD" | "NEW") => mapNonEmpty(fields, (f) => fieldOf(record, f.column))
	/** Every field compared is NOT NULL, a key's or a clock's, so `<>` of the rows is whether one changed. */
	const moved = compareRows(
		"<>",
		mapNonEmpty(fields, (f) => [fieldOf("NEW", f.column), fieldOf("OLD", f.column)] as const)
	)
	return {
		kind: "if",
		branches: [
			{
				condition: moved,
				body: appendNonEmpty(
					settled(b, clock, now, (alias) => givenRows(clock, of("NEW"), [], alias)),
					{
						kind: "if",
						branches: [
							{
								condition: not(stampedHere(b, clock, "r1", of("NEW"))),
								body: [refusalOf(clock, clockMoveTriggerName, "moved to")]
							}
						],
						else: []
					}
				)
			}
		],
		else: []
	}
}

/** The columns an UPDATE names that the move guard fires on: every clock's of `clocks` and its scope key's, each once,
 * in code point order. */
const movedColumns = (clocks: NonEmptyReadonlyArray<Clock>): NonEmptyReadonlyArray<string> => {
	const [first, ...rest] = [
		...new Set(clocks.flatMap((c) => stampedFields(c).map((f) => f.column)))
	].toSorted(compareStrings)
	if (first === undefined) {
		defect("a clock's stamped fields hold the clock at least")
	}
	return [first, ...rest]
}

/**
 * Every clock relation's two guards (see the header), each function an object of its own after its relation's table
 * and its clocks' heads, and each trigger after its function, in Validate, as a rule's captures and a seal's guards
 * are: a migration creates them once its data steps are done, and a relation's clocks' guard stands through every data
 * step of a later one.
 */
export const addClockGuards = (b: InstallBuilder, installed: InstalledClock): void => {
	const byRelation = new Map<string, NonEmptyReadonlyArray<Clock>>()
	for (const clock of clocksOf(b.model.theory.instants)) {
		const at = byRelation.get(clock.relation)
		byRelation.set(clock.relation, at === undefined ? [clock] : appendNonEmpty(at, clock))
	}
	if (installed.kind === "none") {
		return
	}
	const now = clockNow(installed)
	b.name(identity.clockTrigger())
	b.name(identity.clockMoveTrigger())
	for (const [relation, clocks] of [...byRelation].toSorted(([x], [y]) => compareStrings(x, y))) {
		const reasons = [enforcement(`the scope order of the clocks of ${relation}`)]
		const tableNode = b.table(relation)
		const tableName = b.names.relation(relation)
		const guards = [
			{
				named: identity.clockGuard(relation),
				body: flatMapNonEmpty(clocks, (c) => insertGuard(b, now, c)),
				trigger: (fn: ObjectName): CreateTransitionTrigger => ({
					kind: "createTransitionTrigger",
					name: clockTriggerName,
					table: tableName,
					event: "insert",
					function: fn,
					twin: { kind: "alone" }
				}),
				triggerNamed: identity.clockTrigger()
			},
			{
				named: identity.clockMoveGuard(relation),
				body: mapNonEmpty(clocks, (c) => moveGuard(b, now, c)),
				trigger: (fn: ObjectName): CreateConstraintTrigger => ({
					kind: "createConstraintTrigger",
					name: clockMoveTriggerName,
					table: tableName,
					events: [{ kind: "update", columns: movedColumns(clocks) }],
					when: [],
					function: fn
				}),
				triggerNamed: identity.clockMoveTrigger()
			}
		]
		for (const guard of guards) {
			const fn = objectName(b.schema, b.name(guard.named))
			const fnNode = b.add(
				{
					kind: "lawFunction",
					ident: b.qualified("function", guard.named),
					ddl: definerTrigger(fn, [], guard.body),
					reasons,
					phase: "validate"
				},
				[tableNode, installed.node]
			)
			b.add(
				{
					kind: "lawTrigger",
					ident: {
						kind: "trigger",
						schema: b.names.levelOf(relation),
						relation: b.names.relationNamed(relation),
						name: guard.triggerNamed
					},
					ddl: [guard.trigger(fn)],
					reasons,
					phase: "validate"
				},
				[fnNode, tableNode]
			)
		}
	}
}
