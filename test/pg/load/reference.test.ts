import { assert } from "@bjornpagen/testing/assert"
import { finite, int, type Space } from "@bjornpagen/testing/gen"
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
/**
 * A load stores a document whose reference's target its own per-call statement inserts (load/checks.ts visibleTarget):
 * over Lineage (reference.fixtures.ts), whose one write program inserts a document's parent and its child in one
 * statement, the parent's insert a CTE before the child's, the child's immediate foreign key into Parent checked at the
 * statement's end. A data-modifying CTE's rows are seen by no other part of its statement but through its RETURNING, so
 * the load's insert of the child admits its row where its parent stands stored or among the rows the parent's insert of
 * the same statement returns; an admit reading the stored table alone reads past every child of a parent its own
 * document founds, and the load refuses that document, which the per-call path stores (real6's Stimulus1, a
 * version_document of the qti.document its statement inserts).
 *
 * Each case first holds that the load's flight writes the parent and the child in one statement, so the case reaches
 * the shape; then loads its documents and reads the store as the owner. The oracle is the store: every document's
 * parent and child stored.
 */
import * as NodeFileSystem from "@effect/platform-node/NodeFileSystem"
import { Array as Arr, Effect, Option, String as Str } from "effect"
import { apply, openLoad } from "#adapter/load/run.ts"
import type { ServedLoad } from "#compiler/plan/load.ts"
import type { Lineage } from "#test/pg/load/reference.documents.ts"
import { lineageFactsModule, textOfLineage } from "#test/pg/load/reference.facts.ts"
import { lineageAt, lineageTemplate } from "#test/pg/load/reference.fixtures.ts"
import { bounded } from "#test/support/deadline.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { migrationConnection } from "#test/support/pg/migrate/support.ts"
import { servedLoadsOf } from "#test/support/served-load.ts"
import { ownerCredentials } from "#test/support/substrate/session.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"
import { withLayer } from "#test/support/with-layer.ts"

type Situation = "each document founds its parent and its child" | "a later document adds a child"

/** Each compiled form of a load, every variant of it. */
const formsOf = (
	variants: ServedLoad["variants"]
): ReadonlyArray<Extract<ServedLoad["variants"], { readonly kind: "change" }>["change"]> =>
	variants.kind === "change"
		? [variants.change]
		: [...formsOf(variants.holding), ...formsOf(variants.lacking)]

/** A box: how many documents found a parent and its first child, and whether a document after them adds a second child to
 * the first parent (an exact repeat of that parent beside a new child, which the cut makes its own apply). */
interface Box {
	readonly founders: number
	readonly laterChild: number
}

const boxes: Space<Box> = (source) => ({
	founders: int(1, 3)(source),
	laterChild: int(0, 1)(source)
})

/** A box's documents, in order: each founder's parent with a child of its own, then, where it has one, a second child
 * of parent 1. */
const documentsOf = (box: Box): ReadonlyArray<Lineage> => [
	...Array.from({ length: box.founders }, (_, i) => ({ parent: i + 1, child: i + 1 })),
	...(box.laterChild === 1 ? [{ parent: 1, child: 100 }] : [])
]

export const aLoadStoresAChildWhoseParentItsOwnStatementInserts = property.exhaust(finite(boxes), {
	needs: { lineage: Substrate.fresh(lineageTemplate) },
	box: "1-3 documents founding a parent and its child in one per-call statement, and a later child of the first parent or none",
	situations: [
		"each document founds its parent and its child",
		"a later document adds a child"
	] satisfies ReadonlyArray<Situation>,
	check:
		({ lineage }, c: Case<Situation>) =>
		(box: Box) =>
			Effect.flatMap(lineage, (side) =>
				Effect.provideService(
					Effect.gen(function* () {
						const s = yield* Substrate
						const installed = side.value
						const at = lineageAt(installed.declared)
						const names = namesOf(installed)
						const loads = yield* servedLoadsOf(installed, at.login, at.login.workload)
						const load = Option.getOrThrow(Arr.findFirst(loads, (l) => l.member === "load"))
						const parent = `INSERT INTO ${names.table(at.Parent)}`
						const child = `INSERT INTO ${names.table(at.Child)}`
						const merged = Arr.some(formsOf(load.variants), (form) =>
							Arr.some(form.strata, (stratum) =>
								Arr.some(
									stratum,
									(statement) =>
										Str.includes(parent)(statement.sql) && Str.includes(child)(statement.sql)
								)
							)
						)
						assert.ok(merged, "the load's flight writes a parent and its child in one statement")
						const documents = documentsOf(box)
						c.note(
							box.laterChild === 1
								? "a later document adds a child"
								: "each document founds its parent and its child"
						)
						const outcome = yield* Effect.gen(function* () {
							const session = yield* openLoad(migrationConnection(s, ownerCredentials(s.cluster)))
							return yield* apply(
								session,
								load,
								{ facts: lineageFactsModule, documents: Arr.map(documents, textOfLineage) },
								{}
							)
						}).pipe(Effect.scoped, withLayer(NodeFileSystem.layer))
						assert.deepEqual(outcome, { kind: "applied", documents: documents.length })
						const owner = yield* s.session({ ...ownerSession(), label: "the store's reader" })
						const rows = yield* owner.values(
							`SELECT ${names.column(at.Child, "parent")}::text || '/' || ${names.column(at.Child, "child")}::text FROM ${names.table(at.Child)} ORDER BY 1`,
							[]
						)
						assertThat(
							Arr.map(rows, (r) => String(r[0])),
							setOf(Arr.map(documents, (d) => `${d.parent}/${d.child}`)),
							"every document's child stored"
						)
					}),
					Substrate,
					side.substrate
				)
			).pipe(Effect.scoped, bounded),
	oracle: {
		kind: "specification",
		name: "the store read as the owner holds every document's parent and child"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/load/checks.ts",
			original: "\tif (same === undefined) {\n\t\treturn stored\n\t}",
			replacement: '\tif (same === undefined || same.kind === "before") {\n\t\treturn stored\n\t}',
			why: "An admit that reads a reference's target in the stored table alone reads past a child whose parent its own statement inserts, so the load refuses the document the per-call path stores."
		}
	]
})
