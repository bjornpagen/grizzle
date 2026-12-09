/**
 * A drop of an object whose catalog row holds a body, a rule or an expression stored out of line holds that catalog's
 * TOAST table and its index to its transaction's end, and the lock model counts both (deploy/locks/demand.ts
 * deletedDatum): PostgreSQL 19 deletes the row and its out-of-line datum with it (heapam.c heap_delete, heaptoast.c
 * heap_toast_delete, toast_internals.c toast_delete_datum), which opens the TOAST table and its index RowExclusive and
 * closes both NoLock. A function's pg_proc row (prosrc), a view's pg_rewrite row (ev_action), a CHECK's pg_constraint
 * row (conbin), a column default's pg_attrdef row (adbin) and a policy's pg_policy row (polqual), each holding a text
 * no compression shortens below TOAST_TUPLE_THRESHOLD (drop-datums.fixtures.ts outOfLineText).
 *
 * Each case installs its kind's object over a table of its own schema in one transaction and commits, then runs its
 * drop in a transaction of its own, reading pg_locks of its backend after each statement (lock-demand.fixtures.ts probingSession): every
 * object it holds locked is one the model counts for the drop, over the catalog of an installation that holds the
 * object (lock-demand.fixtures.ts lockDifference), but a system catalog's own relation or index, which the probe of the
 * held names reads itself and keeps to the transaction's end, and the dropped object, which no catalog row names after
 * its drop (`named`). A publish file that dropped functions whose bodies were stored out
 * of line held 32 locks against the 30 its meta stated (FORM-AUDIO at 1014b9fb, test/pg/migrate/lock-demand's rotating
 * seed 0x741cc569): pg_proc's TOAST table and index, which the count left out of every drop.
 *
 * Oracle: PostgreSQL's pg_locks of the backend that runs the drop.
 */
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import type { StagedStatement } from "#adapter/migrate/session.ts"
import { oneShotStatement } from "#adapter/wire/batch.ts"
import {
	createsOf,
	type DatumKind,
	datumKinds,
	type DropKind,
	dropKinds,
	droppedTargets,
	dropsOf,
	printed,
	setupOf,
	statedTargets
} from "#test/pg/migrate/drop-datums.fixtures.ts"
import {
	lockDifference,
	type ProbedTransaction,
	probingSession
} from "#test/pg/migrate/lock-demand.fixtures.ts"
import { testSql } from "#test/support/sql.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"
import { tappedSession } from "#test/support/wire-tap.ts"

/** The case's statement `sql` as the `index`-th statement of a file's transaction (MigrationStage `statement`). */
const fileStatement = (sql: string, index: number): StagedStatement => ({
	stage: { kind: "statement", index },
	statement: oneShotStatement(testSql(sql), [])
})

/**
 * Whether a held object is one the case compares by name: any but a system catalog's own relation or index, which the
 * probe of the held names reads itself, and the dropped object, which no catalog row names once it is gone (`transient`,
 * lock-demand.fixtures.ts), the model's target of it.
 */
const named = (held: string): boolean => !Str.startsWith("catalog ")(held) && held !== "transient"

/** Every object a drop of a row holding an out-of-line datum holds locked is one the lock model counts for it. */
export const aDropOfAnOutOfLineDatumHoldsWhatTheLockModelCounts = property.exhaust(
	finite((source): DatumKind => source.draw(element(datumKinds))),
	{
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: datumKinds satisfies ReadonlyArray<Reached<DatumKind>>,
		check:
			({ substrate }, c: Case<DatumKind>) =>
			(kind) =>
				Effect.gen(function* () {
					c.note(kind)
					const sub = yield* Substrate
					const schema = yield* sub.schema({ create: true, label: "drop_datums" })
					const role = sub.owner.role
					const tapped = yield* tappedSession({
						cluster: sub.cluster,
						database: sub.database,
						role: sub.owner.role,
						password: sub.owner.password
					})
					const ran: Array<ProbedTransaction> = []
					const m = probingSession(
						tapped.session,
						{ database: sub.database, roles: { kind: "stems" } },
						tapped.signIns,
						ran
					)
					yield* m.transaction(Arr.map(printed(createsOf(kind, schema), role), fileStatement))
					yield* m.transaction(Arr.map(printed(dropsOf(kind, schema), role), fileStatement))
					const [, probed] = ran
					assert.ok(probed !== undefined, "the drop's transaction is probed")
					const diff = lockDifference(probed.names, probed.before, statedTargets(kind, schema))
					assert.deepEqual(
						Arr.filter(diff.missed, named),
						[],
						`the ${kind}'s drop holds what the lock model counts of it: it held ${Arr.join(Arr.filter(probed.names, named), ", ")}`
					)
				}).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "specification",
			name: "PostgreSQL's pg_locks of the backend that runs the drop"
		},
		box: "each kind of catalog row a drop deletes whose datum is stored out of line",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/deploy/locks/demand.ts",
				original:
					'\t\t\tlocks.names(exprNames([a.default]), "stored")\n\t\t\tlocks.add(toastedCatalog("pg_attrdef"))\n\t\t\treturn locks.domainChecked(a.column.type) ? "rewrites" : "computes"',
				replacement:
					'\t\t\tlocks.names(exprNames([a.default]), "stored")\n\t\t\tlocks.add(toastedCatalog("pg_attrdef"))\n\t\t\treturn locks.domainChecked(a.column.type) ? "rewrites" : "keeps"',
				why: "A column added with a default counted as keeping its table, as the lock model did before: the default's value computed for every row locks the table's row type and array type (ATRewriteTables, find_composite_type_dependencies), which the count leaves out, so a migration adding a defaulted column under-counts its locks."
			},
			{
				file: "packages/engine/src/deploy/locks/demand.ts",
				original: '\t\t\tlocks.add(deletedDatum("pg_proc"))\n',
				replacement: "",
				why: "A function's drop counts no pg_proc TOAST relation: the drop of a function whose body is stored out of line holds pg_proc's TOAST table and index past the count."
			},
			{
				file: "packages/engine/src/deploy/locks/demand.ts",
				original: '[target("rule", key), ...deletedDatum("pg_rewrite")]',
				replacement: '[target("rule", key)]',
				why: "A view's drop counts no pg_rewrite TOAST relation: the drop of a view whose rule is stored out of line holds pg_rewrite's TOAST table and index past the count."
			},
			{
				file: "packages/engine/src/deploy/locks/demand.ts",
				original: '\t\t\t...(kind === "check" ? deletedDatum("pg_constraint") : [])\n',
				replacement: "",
				why: "A CHECK's drop counts no pg_constraint TOAST relation: the drop of a CHECK whose expression is stored out of line holds pg_constraint's TOAST table and index past the count."
			},
			{
				file: "packages/engine/src/deploy/locks/demand.ts",
				original:
					'\t\tif (this.#catalog.defaults.get(named(table))?.has(column) === true) {\n\t\t\tthis.add(deletedDatum("pg_attrdef"))\n',
				replacement: "\t\tif (this.#catalog.defaults.get(named(table))?.has(column) === true) {\n",
				why: "A default's drop counts no pg_attrdef TOAST relation: the drop of a default whose expression is stored out of line holds pg_attrdef's TOAST table and index past the count."
			},
			{
				file: "packages/engine/src/deploy/locks/demand.ts",
				original: '\t\t\tlocks.add([relation(s.table), ...deletedDatum("pg_policy")])\n',
				replacement: "\t\t\tlocks.add([relation(s.table)])\n",
				why: "A policy's drop counts no pg_policy TOAST relation: the drop of a policy whose expression is stored out of line holds pg_policy's TOAST table and index past the count."
			}
		]
	}
)

/**
 * The objects a drop's transaction holds locked, as the probe names them (lock-demand.fixtures.ts probingSession): every
 * one but those it held before it began, a system catalog's own relation or index, which the probe of the held names
 * reads itself, and its transaction's own id, which the lock model states of every file's transaction.
 */
const heldByTheDrop = (probed: ProbedTransaction): ReadonlyArray<string> => {
	const before = new Set(probed.before)
	return Arr.filter(
		probed.names,
		(held) =>
			(!before.has(held) || held === "transient") &&
			!Str.startsWith("catalog ")(held) &&
			held !== "transactionid"
	)
}

/**
 * Every object a drop holds locked is one the lock model counts for that drop: as many as its statement's own targets
 * at most (drop-datums.fixtures.ts droppedTargets), the dropped objects among them, which no catalog row names once
 * they are gone (`transient`). A constraint trigger's drop deletes the pg_constraint row of its name with its pg_trigger
 * row, and a row type's drop the pg_class row of its composite relation with its type and array type, each locked
 * ACCESS EXCLUSIVE to the transaction's end (dependency.c AcquireDeletionLock): lock-demand's kept case of step 3's
 * comments, whose publish drops R0's rule triggers and its delta row type, held 34 locks against the 33 its meta stated
 * (census 6 at 69e5960d), three dropped objects the count left out.
 */
export const aDropHoldsNoMoreObjectsThanTheLockModelCountsForIt = property.exhaust(
	finite((source): DropKind => source.draw(element(dropKinds))),
	{
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: dropKinds satisfies ReadonlyArray<Reached<DropKind>>,
		check:
			({ substrate }, c: Case<DropKind>) =>
			(kind) =>
				Effect.gen(function* () {
					c.note(kind)
					const sub = yield* Substrate
					const schema = yield* sub.schema({ create: true, label: "drop_objects" })
					const role = sub.owner.role
					const tapped = yield* tappedSession({
						cluster: sub.cluster,
						database: sub.database,
						role: sub.owner.role,
						password: sub.owner.password
					})
					const ran: Array<ProbedTransaction> = []
					const m = probingSession(
						tapped.session,
						{ database: sub.database, roles: { kind: "stems" } },
						tapped.signIns,
						ran
					)
					yield* m.transaction(
						Arr.map(
							[...setupOf(kind, schema), ...printed(createsOf(kind, schema), role)],
							fileStatement
						)
					)
					yield* m.transaction(Arr.map(printed(dropsOf(kind, schema), role), fileStatement))
					const [, probed] = ran
					assert.ok(probed !== undefined, "the drop's transaction is probed")
					const held = heldByTheDrop(probed)
					const counted = droppedTargets(kind, schema)
					assert.ok(
						held.length <= counted.length,
						`the ${kind}'s drop holds ${String(held.length)} objects, past the ${String(counted.length)} the lock model counts for it: it held ${Arr.join(held, ", ")}; the model counts ${Arr.join(counted, ", ")}`
					)
				}).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "specification",
			name: "PostgreSQL's pg_locks of the backend that runs the drop"
		},
		box: "each kind of object a migration drops whose drop deletes a catalog row beside its own",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/deploy/locks/demand.ts",
				original:
					'\t\t\t...(this.#catalog.constraintTriggers.get(key)?.has(name) === true\n\t\t\t\t? [target("constraint", key, name)]\n\t\t\t\t: [])\n',
				replacement: "",
				why: "A constraint trigger's drop counts no pg_constraint row of its name: the drop holds one dropped object past its count."
			},
			{
				file: "packages/engine/src/deploy/locks/demand.ts",
				original:
					'\t\t\t\t\tlocks.dropped([relation(s.name), typeOf(s.name), target("arrayType", named(s.name))])\n',
				replacement:
					'\t\t\t\t\tlocks.dropped([typeOf(s.name), target("arrayType", named(s.name))])\n',
				why: "A row type's drop counts no composite relation: the drop holds one dropped object past its count."
			}
		]
	}
)
