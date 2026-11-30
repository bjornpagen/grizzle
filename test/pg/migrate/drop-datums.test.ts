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
import { statementsFor } from "#adapter/migrate/ledger.ts"
import { oneShotStatement } from "#adapter/wire/batch.ts"
import { identifierOf, identity } from "#compiler/core/identity.ts"
import {
	createsOf,
	type DatumKind,
	datumKinds,
	dropOf,
	printed,
	statedTargets
} from "#test/pg/migrate/drop-datums.fixtures.ts"
import {
	lockDifference,
	type ProbedTransaction,
	probingSession
} from "#test/pg/migrate/lock-demand.fixtures.ts"
import { succeeded } from "#test/support/assert.ts"
import { parsedSchemaName } from "#test/support/kernel/naming.ts"
import { testSql } from "#test/support/sql.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"
import { tappedSession } from "#test/support/wire-tap.ts"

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
				Effect.provideServiceEffect(
					Effect.scoped(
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
								succeeded(statementsFor(identifierOf(identity.schema(parsedSchemaName(schema))))),
								ran
							)
							yield* m.transaction(
								Arr.map(printed(createsOf(kind, schema), role), (sql) =>
									oneShotStatement(testSql(sql), [])
								)
							)
							yield* m.transaction(
								Arr.map(printed([dropOf(kind, schema)], role), (sql) =>
									oneShotStatement(testSql(sql), [])
								)
							)
							const [, probed] = ran
							assert.ok(probed !== undefined, "the drop's transaction is probed")
							const diff = lockDifference(probed.names, probed.before, statedTargets(kind, schema))
							assert.deepEqual(
								Arr.filter(diff.missed, named),
								[],
								`the ${kind}'s drop holds what the lock model counts of it: it held ${Arr.join(Arr.filter(probed.names, named), ", ")}`
							)
						})
					),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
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
