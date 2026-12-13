/**
 * The guard of every clock (ir/instant.ts Clock), and the one writer of its scope's head: every row a writer adds to a
 * clock's relation, or moves within it, holds its transaction's instant of the clock at its scope's key, whoever writes
 * it, a served Db, a role's direct SQL, a migration's data step and the owner alike, so a scope's instants are
 * commit-ordered across its clocks for every writer (ir/instant.ts scopeOrder), and a prover that reads that order
 * holds for every row it reads.
 *
 * A transaction's instant at a key is the one its first admitted row there states, above the head's instant of every
 * transaction before it: the guard sets the head from the rows a statement admitted (`guarded`), each key's locked
 * first, so the head row's `__stamper` is the transaction's 64-bit id and its instant the transaction's from then on,
 * which no other transaction can move until it ends, since the guard, as the stamp before it, holds the head row's
 * lock. The stamp function (physical/ddl/stamps.ts) only reads: it locks the key's head and returns the instant a row
 * there takes, `greatest(clock, h + 1)` or the transaction's own, and writes no head, so a call of it at a key no row of
 * its caller's lands on sets nothing another transaction reads. Only rows the inserting role's policy admitted reach the
 * guard, a trigger PostgreSQL runs as its definer whatever the role holds: no role sets a head at a key its rows do not
 * hold. Each relation of a clock has one guard of each event:
 *
 *   CREATE OR REPLACE FUNCTION <schema>.<clock guard of R>() RETURNS trigger ... SECURITY DEFINER AS $$
 *   DECLARE refused boolean;
 *   BEGIN
 *     <the head set from the statement's distinct keys and instants and the refusal read (`guarded`)> INTO refused;
 *     IF refused THEN
 *       RAISE EXCEPTION '…' USING ERRCODE = 'check_violation', CONSTRAINT = '__clocked', …;
 *     END IF;
 *     …one a clock of R…
 *     RETURN NEW;
 *   END $$
 *   CREATE TRIGGER "__clocked" AFTER INSERT ON R REFERENCING NEW TABLE AS "news" FOR EACH STATEMENT
 *     EXECUTE FUNCTION <schema>.<clock guard of R>()
 *
 *   CREATE OR REPLACE FUNCTION <schema>.<clock move guard of R>() RETURNS trigger ... SECURITY DEFINER AS $$
 *   BEGIN
 *     IF ROW(NEW."<k1>", …, NEW."<at>") <> ROW(OLD."<k1>", …, OLD."<at>") THEN
 *       <the head set from the new key and instant and the refusal read (`guarded`)> INTO refused;
 *       IF refused THEN
 *         RAISE EXCEPTION '…' USING ERRCODE = 'check_violation', CONSTRAINT = '__clock_moved', …;
 *       END IF;
 *     END IF;
 *     …
 *     RETURN NEW;
 *   END $$
 *   CREATE CONSTRAINT TRIGGER "__clock_moved" AFTER UPDATE OF "<k1>", …, "<at>" ON R DEFERRABLE INITIALLY DEFERRED
 *     FOR EACH ROW EXECUTE FUNCTION <schema>.<clock move guard of R>()
 *
 * The insert guard runs once a statement, as a sealed unit's seal guard does (physical/ddl/seal.ts): one probe of the
 * head's primary key for each distinct key the statement's rows hold, its upsert's arbiter, which locks, sets and returns
 * the head, the refusal read from the rows it returned (`guarded`), so a served write probes the head twice a key a
 * stamping relation, its stamp's probe and its guard's: the least the head's two parties make, since the stamp reads the
 * head before the rows exist and the guard alone may set it, after the inserting role's policy admitted them. An instant at or below another transaction's head is set nowhere and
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
import { defect } from "@bjornpagen/grizzle-text/base/invariant"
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
import { acts, definerTrigger, thisTransaction, triggerRefusal } from "#compiler/physical/ddl/definer.ts"
import { headStamper, unstamped } from "#compiler/physical/ddl/stamps.ts"
import { enforcement } from "#compiler/physical/obligations/graph.ts"
import {
	type CreateConstraintTrigger,
	type CreateTransitionTrigger,
	type Expr,
	type FromItem,
	type Insert,
	type ObjectName,
	type OperandSelect,
	type PlDeclaration,
	type PlStatement,
	transitionTables
} from "#compiler/sql/ast.ts"
import {
	and,
	asc,
	binary,
	call,
	col,
	compareRows,
	core,
	cte,
	cteRef,
	derived,
	distinctCore,
	eq,
	exists,
	grouped,
	lit,
	objectName,
	operandSelect,
	or,
	proved,
	select,
	simpleSelect,
	target,
	targetAs,
	types,
	withOf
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

/** The guard's variable that holds whether a statement it judged refused, read right after the statement sets it. */
const refusedVariable = "refused"

/** The guard function's variables: `refusedVariable`, a boolean. */
const guardDeclarations: ReadonlyArray<PlDeclaration> = [
	{ name: refusedVariable, type: types.boolean }
]

/**
 * The head of `clock`'s scope set at the keys `source` gives (columns `c1`, …, the key's, then the instant's), and the
 * rows refused, in one statement whose head writes are one probe of the head's primary key a key, its arbiter's: each
 * key's instants grouped (`g`), then one INSERT ... ON CONFLICT DO UPDATE of each key at its least instant, which inserts
 * a missing head or locks the head it meets, waiting for a transaction that holds it to end (PostgreSQL 19,
 * src/backend/executor/nodeModifyTable.c ExecOnConflictUpdate locks before it checks the WHERE). A head its own
 * transaction already set at that instant it locks again and writes nothing of; any other it sets to the instant by the
 * guard's transaction where the instant is the one a stamp there returns (`due`): the installation's clock `now`
 * (physical/ddl/clock.ts) where the head is unstamped, else the greater of it and one past the head; and it keeps as it
 * stood where not. A missing head is inserted stamped where the instant is `now`, else unstamped. So the head each
 * written key returns holds its least instant as the guard's transaction's exactly where the key's rows are admitted,
 * and the refusal is read in memory from the statement's own rows, no head read again: a key of two instants, or a key
 * whose returned head is not its instant by the guard's transaction. A refusal raises, so what the statement wrote is
 * rolled back with the write.
 *
 *   WITH "g"("c1", …, "c<n>", "c<n+1>") AS (SELECT "s"."c1", …, min("s"."c<n>"), max("s"."c<n>") FROM <source> AS "s"
 *       GROUP BY "s"."c1", …),
 *     "u"("c1", …, "c<n>", "c<n+1>") AS (INSERT INTO <head> AS "r4" ("<k1>", …, "<at>", "__stamper")
 *       SELECT "g"."c1", …, "g"."c<n>", CASE WHEN "g"."c<n>" = <now> THEN pg_current_xact_id() ELSE '0' END
 *       FROM "g" ORDER BY "g"."c1", …
 *       ON CONFLICT ("<k1>", …) DO UPDATE SET "<at>" = CASE WHEN <due> THEN EXCLUDED."<at>" ELSE "r4"."<at>" END,
 *         "__stamper" = CASE WHEN <due> THEN pg_current_xact_id() ELSE "r4"."__stamper" END
 *         WHERE "r4"."__stamper" <> pg_current_xact_id() OR "r4"."<at>" <> EXCLUDED."<at>"
 *       RETURNING "r4"."<k1>", …, "r4"."<at>", "r4"."__stamper")
 *   SELECT EXISTS (SELECT FROM "g" WHERE "g"."c<n>" <> "g"."c<n+1>")
 *     OR EXISTS (SELECT FROM "u" JOIN "g" ON "u"."c1" = "g"."c1" AND …
 *       WHERE "u"."c<n+1>" <> pg_current_xact_id() OR "u"."c<n>" <> "g"."c<n>")
 *   INTO refused;
 *   IF refused THEN RAISE … END IF;
 *
 *   <due>: "r4"."__stamper" <> pg_current_xact_id() AND EXCLUDED."<at>" = CASE WHEN "r4"."__stamper" = '0' THEN <now>
 *     ELSE greatest(<now>, "r4"."<at>" + 1) END
 */
const guarded = (
	b: InstallBuilder,
	clock: Clock,
	now: Expr,
	source: (alias: string) => FromItem,
	refusal: PlStatement
): NonEmptyReadonlyArray<PlStatement> => {
	const [head, given, grouping, upserted] = ["r4", "s", "g", "u"]
	const name = b.names.head(headNameOf(clock.head))
	const keyColumns = mapNonEmpty(clock.head.key, (f) => f.column)
	const at = headValue(clock.head).column
	const keyNames = mapNonEmpty(keyColumns, (_, i) => `c${i + 1}`)
	const instant = `c${keyColumns.length + 1}`
	const [lo, hi] = [instant, `c${keyColumns.length + 2}`]
	const stamperName = hi
	const groups = namedQuery(
		operandSelect(
			grouped(
				core(
					[
						...mapNonEmpty(keyNames, (c) => target(col(given, c))),
						target(call("min", [col(given, instant)])),
						target(call("max", [col(given, instant)]))
					],
					[source(given)],
					[]
				),
				keyNames.map((c) => col(given, c))
			)
		),
		[...keyNames, lo, hi]
	)
	const excludedAt: Expr = { kind: "excluded", column: at }
	const due = and([
		binary("<>", col(head, headStamper), thisTransaction),
		eq(excludedAt, {
			kind: "case",
			whens: [{ when: eq(col(head, headStamper), unstamped), result: now }],
			else: {
				kind: "greatest",
				args: [now, binary("+", col(head, at), lit.int(1, types.bigint))]
			}
		})
	])
	const whenDue = (then: Expr, otherwise: Expr): Expr => ({
		kind: "case",
		whens: [{ when: due, result: then }],
		else: otherwise
	})
	/** Each key's head set at its least instant, one row a key, `g` grouping by it. */
	const upsert: Insert = {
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
					{ column: at, value: whenDue(excludedAt, col(head, at)) },
					{ column: headStamper, value: whenDue(thisTransaction, col(head, headStamper)) }
				]),
				where: [
					or([
						binary("<>", col(head, headStamper), thisTransaction),
						binary("<>", col(head, at), excludedAt)
					])
				],
				region: { kind: "rows", of: "the guarded head at its key" }
			}
		},
		returning: [
			...mapNonEmpty(keyColumns, (k, i) => targetAs(col(head, k), `c${i + 1}`)),
			targetAs(col(head, at), lo),
			targetAs(col(head, headStamper), stamperName)
		],
		columns: [...keyColumns, at, headStamper],
		source: {
			kind: "query",
			query: {
				...select(
					proved(
						"keyed",
						core(
							[
								...mapNonEmpty(keyNames, (c) => target(col(grouping, c))),
								target(col(grouping, lo)),
								target({
									kind: "case",
									whens: [{ when: eq(col(grouping, lo), now), result: thisTransaction }],
									else: unstamped
								})
							],
							[cteRef(grouping)],
							[]
						)
					)
				),
				orderBy: keyNames.map((c) => asc(col(grouping, c)))
			}
		}
	}
	const judged: OperandSelect = {
		...operandSelect(
			core(
				[
					target(
						or([
							exists(writtenSublink, () =>
								simpleSelect(
									[],
									[cteRef(grouping)],
									[binary("<>", col(grouping, lo), col(grouping, hi))]
								)
							),
							exists(writtenSublink, () =>
								simpleSelect(
									[],
									[cteRef(upserted), cteRef(grouping)],
									[
										...mapNonEmpty(keyNames, (c) => eq(col(upserted, c), col(grouping, c))),
										or([
											binary("<>", col(upserted, stamperName), thisTransaction),
											binary("<>", col(upserted, lo), col(grouping, lo))
										])
									]
								)
							)
						])
					)
				],
				[],
				[]
			)
		),
		with: withOf([cte(grouping, groups), cte(upserted, upsert)])
	}
	return [
		{ kind: "into", statement: judged, into: [refusedVariable] },
		{
			kind: "if",
			branches: [{ condition: { kind: "plVar", name: refusedVariable }, body: [refusal] }],
			else: []
		}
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

/** The keys and instants `fields` of `clock` read off `from`, distinct, under `alias`, as `guarded` reads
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

/** The insert guard of one clock (see the header): the head set from the statement's distinct keys and instants and
 * the rows it does not hold as their transaction's refused, in one statement (`guarded`). */
const insertGuard = (
	b: InstallBuilder,
	now: Expr,
	clock: Clock
): NonEmptyReadonlyArray<PlStatement> => {
	const rows = "r1"
	const fields = stampedFields(clock)
	return guarded(
		b,
		clock,
		now,
		(alias) =>
			givenRows(
				clock,
				mapNonEmpty(fields, (f) => col(rows, f.column)),
				[{ kind: "transition", table: transitionTables.news, alias: rows }],
				alias
			),
		refusalOf(clock, clockTriggerName, "inserted at")
	)
}

/** The move guard of one clock (see the header): where the UPDATE changed a row's clock or scope key, the head set from
 * its new key and instant and the row refused unless the head holds them as its transaction's (`guarded`). */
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
				body: guarded(
					b,
					clock,
					now,
					(alias) => givenRows(clock, of("NEW"), [], alias),
					refusalOf(clock, clockMoveTriggerName, "moved to")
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
					ddl: definerTrigger(fn, guardDeclarations, guard.body, acts),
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
