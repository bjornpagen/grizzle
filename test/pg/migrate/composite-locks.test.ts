/**
 * A statement that makes a column of a composite type, or of a type that reaches one, holds every object the lock model
 * counts for it and no other: PostgreSQL 19 checks each column's type as it makes the column (heap.c
 * CheckAttributeType), following a domain to its base, an array to its element and a composite type to each of its
 * attributes' types, and opens the relation of each composite type it reaches, which it holds to the end of the
 * transaction, while the column records a dependency on its own type alone, which locks it (heap.c
 * AddNewAttributeTuples, tablecmds.c add_column_datatype_dependency). A table's rewrite makes its every column again,
 * in the transient table that takes its storage (cluster.c make_new_heap), so it holds what the create of each holds,
 * and the role that owns the transient, which records it its owner (pg_shdepend.c shdepAddDependency), and the table
 * takes the transient's TOAST relations as its own (cluster.c swap_relation_files). A column added makes its table's
 * TOAST relations where the table had none, and locks neither the table's row type nor its array type.
 *
 * The lock model counted no composite type's relation for a column of the type, and no type of a column a rewrite makes
 * again: qti-pie pantry's 04-validate.sql (hub 0a786672) stated 2,699 locks, short of 535 objects PostgreSQL 19 held,
 * each the relation of the delta row type a judge log's column is an array of. It counted neither the role nor the
 * TOAST relations a rewrite of a table with them holds, nor the NOT NULL constraint of the column a rewrite retypes,
 * which it drops and makes again. And it counted objects PostgreSQL leaves unlocked: an ALTER TYPE … ADD ATTRIBUTE's
 * own type, which opens the type's relation alone, and an added column's table's row type and array type, and its TOAST
 * relations where the table had them before.
 *
 * Each case installs R1, D, R2, E, T and P in one transaction and commits, then runs its statement in a transaction of
 * its own, reading pg_locks of its backend after it (lock-demand.fixtures.ts probingSession): every object it holds
 * locked is one the model counts for its file, but a system catalog's own relation or index, which the probe of the
 * held names reads itself (lock-demand.fixtures.ts lockDifference), and an object the statement dropped, which no
 * catalog row names after its drop; and the statement holds as many objects as the model counts for it alone, the
 * runner's own aside (composite-locks.fixtures.ts statementTargets), and a system catalog's TOAST relations, which the
 * model counts wherever the statement writes a catalog row that may be stored out of line (`catalogToast`).
 *
 * Oracle: PostgreSQL's pg_locks of the backend that runs the statement.
 */
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import type { StagedStatement } from "#adapter/migrate/session.ts"
import { oneShotStatement } from "#adapter/wire/batch.ts"
import {
	type CompositeSituation,
	compositeSituations,
	fileTargets,
	installedOf,
	printed,
	statementOf,
	statementTargets
} from "#test/pg/migrate/composite-locks.fixtures.ts"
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

/** Whether a target is a system catalog's own relation or index, which the probe of the held names reads itself. */
const probed = (t: string): boolean => Str.startsWith("catalog ")(t)

/**
 * Whether a target is a system catalog's TOAST relation or its index: the model counts them wherever a statement writes
 * a catalog row that may be stored out of line, PostgreSQL holding them where the row is.
 */
const catalogToast = (t: string): boolean =>
	Str.startsWith('toast "pg_catalog".')(t) || Str.startsWith('toastIndex "pg_catalog".')(t)

/**
 * Whether a held object is one the case compares by name: any but a system catalog's own (`probed`) and an object the
 * statement dropped, which no catalog row names once it is gone (`transient`, lock-demand.fixtures.ts).
 */
const named = (held: string): boolean => !probed(held) && held !== "transient"

/**
 * The objects the statement's transaction holds locked, as the probe names them: every one but those it held before it
 * began, a system catalog's own (`probed`), and its transaction's own id, which the lock model states of every file's
 * transaction.
 */
const heldByTheStatement = (transaction: ProbedTransaction): ReadonlyArray<string> => {
	const before = new Set(transaction.before)
	return Arr.filter(
		transaction.names,
		(held) =>
			(!before.has(held) || held === "transient") && !probed(held) && held !== "transactionid"
	)
}

/** A statement that makes a column of a composite type holds what the lock model counts of it, and as many objects. */
export const aCompositeColumnsStatementHoldsWhatTheLockModelCountsOfItAndNoMore = property.exhaust(
	finite((source): CompositeSituation => source.draw(element(compositeSituations))),
	{
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: compositeSituations satisfies ReadonlyArray<Reached<CompositeSituation>>,
		check:
			({ substrate }, c: Case<CompositeSituation>) =>
			(situation) =>
				Effect.provideServiceEffect(
					Effect.scoped(
						Effect.gen(function* () {
							c.note(situation)
							const sub = yield* Substrate
							const schema = yield* sub.schema({ create: true, label: "composite_locks" })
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
								ran
							)
							yield* m.transaction(Arr.map(printed(installedOf(schema)), fileStatement))
							yield* m.transaction(
								Arr.map(printed([statementOf(situation, schema)]), fileStatement)
							)
							const [, transaction] = ran
							assert.ok(transaction !== undefined, "the statement's transaction is probed")
							const held = heldByTheStatement(transaction)
							const diff = lockDifference(
								transaction.names,
								transaction.before,
								fileTargets(situation, schema)
							)
							assert.deepEqual(
								Arr.filter(diff.missed, named),
								[],
								`the ${situation}'s statement holds what the lock model counts of it: it held ${Arr.join(held, ", ")}`
							)
							const counted = Arr.filter(
								statementTargets(situation, schema),
								(t) => !probed(t) && !catalogToast(t)
							)
							const heldNamed = Arr.filter(held, (t) => !catalogToast(t))
							assert.equal(
								heldNamed.length,
								counted.length,
								`the ${situation}'s statement holds as many objects as the lock model counts for it: it held ${Arr.join(held, ", ")}; the model counts ${Arr.join(counted, ", ")}`
							)
						})
					),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				),
		oracle: {
			kind: "specification",
			name: "PostgreSQL's pg_locks of the backend that runs the statement"
		},
		box: "each statement that makes a column of a composite type or of a type reaching one: a table's create, a composite type's create and grown attribute, a column added to a table with TOAST relations and to one without, a table's rewrite, a view's and a stored table's create over a table, a view's over a composite literal, a judge log's create",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/deploy/locks/demand.ts",
				original:
					'\t\tif (domain !== undefined) {\n\t\t\tif (domain.base.kind === "named") {\n\t\t\t\tthis.composites({ schema: domain.base.schema, name: domain.base.name }, seen)\n\t\t\t}\n\t\t\treturn\n\t\t}\n',
				replacement: "\t\tif (domain !== undefined) {\n\t\t\treturn\n\t\t}\n",
				why: "A domain reaches nothing of its base: H's column of D[] and R2's grown attribute of D open R1, D's base, which the model counts nowhere."
			},
			{
				file: "packages/engine/src/deploy/locks/demand.ts",
				original:
					'\t\tfor (const t of attributes.values()) {\n\t\t\tif (t.kind === "named") {\n\t\t\t\tthis.composites({ schema: t.schema, name: t.name }, seen)\n\t\t\t}\n\t\t}\n',
				replacement: "",
				why: "A composite type reaches none of its attributes' types: a column of R2 opens R1, the type of the attribute R2 was grown by, which the model counts nowhere."
			},
			{
				file: "packages/engine/src/deploy/locks/demand.ts",
				original:
					"\t\tconst attributes = this.#catalog.rowTypes.get(key) ?? this.#catalog.columnTypes.get(key)\n",
				replacement: "\t\tconst attributes = this.#catalog.rowTypes.get(key)\n",
				why: "A table's row type is no composite type: R3's attribute of T's row type opens T, which the model counts nowhere."
			},
			{
				file: "packages/engine/src/deploy/locks/demand.ts",
				original:
					'\t\tcase "createRowType":\n\t\t\tcatalogOf.rowTypes.set(named(s.name), new Map(s.attributes.map((a) => [a.name, a.type])))\n\t\t\treturn []\n',
				replacement: '\t\tcase "createRowType":\n\t\t\treturn []\n',
				why: "The catalog learns no composite type's attributes: every column reaching R1 opens it, which the model counts nowhere."
			},
			{
				file: "packages/engine/src/deploy/locks/demand.ts",
				original:
					'\t\tcase "alterRowType": {\n\t\t\tconst attributes = catalogOf.rowTypes.get(named(s.name)) ?? new Map<string, TypeRef>()\n\t\t\tcatalogOf.rowTypes.set(named(s.name), attributes.set(s.add.name, s.add.type))\n\t\t\treturn []\n\t\t}\n',
				replacement: '\t\tcase "alterRowType": {\n\t\t\treturn []\n\t\t}\n',
				why: "The catalog learns no attribute an ALTER TYPE appends: a column of R2 opens R1, the type of its grown attribute, which the model counts nowhere."
			},
			{
				file: "packages/engine/src/deploy/locks/demand.ts",
				original: "\t\t\t\tlocks.column(c.type)\n\t\t\t\tif (c.generated === undefined) {\n",
				replacement: "\t\t\t\tlocks.type(c.type)\n\t\t\t\tif (c.generated === undefined) {\n",
				why: "A table's create checks none of its columns' types: H's column of D[] opens R1, which the model counts nowhere."
			},
			{
				file: "packages/engine/src/deploy/locks/demand.ts",
				original: "\t\t\tfor (const a of s.attributes) {\n\t\t\t\tlocks.column(a.type)\n",
				replacement: "\t\t\tfor (const a of s.attributes) {\n\t\t\t\tlocks.type(a.type)\n",
				why: "A composite type's create checks none of its attributes' types: R3's attributes open R2, R1 and T, which the model counts nowhere."
			},
			{
				file: "packages/engine/src/deploy/locks/demand.ts",
				original: "\t\t\tlocks.add([relation(s.name)])\n\t\t\tlocks.column(s.add.type)\n",
				replacement: "\t\t\tlocks.add([relation(s.name)])\n\t\t\tlocks.type(s.add.type)\n",
				why: "An attribute an ALTER TYPE appends is not checked: R2's attribute of D opens R1, which the model counts nowhere."
			},
			{
				file: "packages/engine/src/deploy/locks/demand.ts",
				original: "\t\t\tlocks.add([relation(s.name)])\n\t\t\tlocks.column(s.add.type)\n",
				replacement:
					"\t\t\tlocks.add([relation(s.name), typeOf(s.name)])\n\t\t\tlocks.column(s.add.type)\n",
				why: "An ALTER TYPE … ADD ATTRIBUTE locks its own type: R2's growth holds R2's relation and no lock of its type, one fewer object than the model counts."
			},
			{
				file: "packages/engine/src/deploy/locks/demand.ts",
				original:
					"\t\t\tlocks.column(a.column.type)\n\t\t\tif (a.column.generated === undefined) {\n",
				replacement:
					"\t\t\tlocks.type(a.column.type)\n\t\t\tif (a.column.generated === undefined) {\n",
				why: "A column an ALTER TABLE adds is not checked: T's added column of R2 opens R2 and R1, which the model counts nowhere."
			},
			{
				file: "packages/engine/src/deploy/locks/demand.ts",
				original:
					"\t\t\tlocks.column(a.column.type)\n\t\t\tif (a.column.generated === undefined) {\n",
				replacement:
					'\t\t\tlocks.column(a.column.type)\n\t\t\tlocks.add([typeOf(table), target("arrayType", key)])\n\t\t\tif (a.column.generated === undefined) {\n',
				why: "A column added locks its table's row type and array type: T's added column holds neither, two fewer objects than the model counts."
			},
			{
				file: "packages/engine/src/deploy/locks/demand.ts",
				original: '\treturn was.held === "held" || held === "none" ? [] : [key]\n',
				replacement: '\treturn held === "none" ? [] : [key]\n',
				why: "A column added to a table with TOAST relations makes them again: T's added column holds neither of T's, two fewer objects than the model counts."
			},
			{
				file: "packages/engine/src/deploy/locks/demand.ts",
				original:
					'\t\t\tcase "addColumnUnchecked":\n\t\t\t\treturn addColumns(catalogOf, table, [a.column])\n',
				replacement:
					'\t\t\tcase "addColumnUnchecked":\n\t\t\t\taddColumns(catalogOf, table, [a.column])\n\t\t\t\treturn []\n',
				why: "A column added makes no TOAST relations: P's added column of R2 makes P's, which the model counts nowhere."
			},
			{
				file: "packages/engine/src/deploy/locks/demand.ts",
				original:
					"\t\tfor (const t of this.#catalog.columnTypes.get(key)?.values() ?? []) {\n\t\t\tthis.column(t)\n\t\t}\n",
				replacement: "",
				why: "A rewrite makes none of its table's columns again: T's rewrite locks R2 and E, the types of its columns, and opens R2 and R1, which the model counts nowhere."
			},
			{
				file: "packages/engine/src/deploy/locks/demand.ts",
				original: "\t\t\trelfilenodeIndex,\n\t\t\towner\n\t\t])\n",
				replacement: "\t\t\trelfilenodeIndex\n\t\t])\n",
				why: "A rewrite's transient table records no owner: T's rewrite holds the role that owns the transient, which the model counts nowhere."
			},
			{
				file: "packages/engine/src/deploy/locks/demand.ts",
				original:
					"\t\tthis.dropped(this.notNullOf(table, column))\n\t\tfor (const index of this.#catalog.indexes.get(key)?.keys() ?? []) {\n",
				replacement: "\t\tfor (const index of this.#catalog.indexes.get(key)?.keys() ?? []) {\n",
				why: "A column retyped keeps its NOT NULL constraint: T's retyped column n drops its own, one more object than the model counts."
			},
			{
				file: "packages/engine/src/deploy/locks/demand.ts",
				original:
					"\t\tthis.#catalog.toast.set(key, { ...toast, held: rewrittenToast[toast.held] })\n\t\tthis.add(this.#toastHeld(key))\n",
				replacement:
					"\t\tthis.#catalog.toast.set(key, { ...toast, held: rewrittenToast[toast.held] })\n",
				why: "A rewritten table keeps its own TOAST relations: T's rewrite holds the transient's, which T takes as its own, and the model counts them nowhere."
			},
			{
				file: "packages/engine/src/deploy/locks/demand.ts",
				original: "\t\t\t\tthis.column(t)\n\t\t\t}\n\t\t\tconst definition",
				replacement: "\t\t\t\tthis.type(t)\n\t\t\t}\n\t\t\tconst definition",
				why: "A view's and a stored table's columns of what they read are not checked: V's and S's columns of R2 open R2 and R1, which the model counts nowhere."
			},
			{
				file: "packages/engine/src/deploy/locks/demand.ts",
				original:
					"\t\tfor (const t of [...read.types, ...read.arrays]) {\n\t\t\tthis.composites(t, new Set())\n\t\t}\n",
				replacement: "",
				why: "A view's column of a type its query names is not checked: W's column of R1, its literal's, opens R1, which the model counts nowhere."
			},
			{
				file: "packages/engine/src/deploy/locks/demand.ts",
				original: "\t\t\t\tlocks.composites(side.type, new Set())\n",
				replacement: "",
				why: "A judge log's delta columns are not checked: L's column of R2[] opens R2 and R1, which the model counts nowhere, as qti-pie pantry's 04-validate.sql held 535 delta row types' relations it did not state."
			}
		]
	}
)
