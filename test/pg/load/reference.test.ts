import { assert, defined } from "@bjornpagen/testing/assert"
import { element, finite, int, type Space } from "@bjornpagen/testing/gen"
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
import { regex } from "arkregex"
import { Array as Arr, Effect, Option, Predicate, String as Str } from "effect"
import type { ApplyError } from "#adapter/errors/execution.ts"
import { apply } from "#adapter/load/run.ts"
import { Db } from "#adapter/public/db.ts"
import type { CallError } from "#compiler/live/index.ts"
import type { ServedLoad } from "#compiler/plan/load.ts"
import { documentOf, type Lineage, type LineageFault } from "#test/pg/load/reference.documents.ts"
import { lineageFacts, textOfLineage } from "#test/pg/load/reference.facts.ts"
import { lineageAt, lineageTemplate } from "#test/pg/load/reference.fixtures.ts"
import { isRefusal } from "#test/support/calls.ts"
import { bounded } from "#test/support/deadline.ts"
import type { Installed } from "#test/support/install-migrate.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { loginLoad } from "#test/support/load/open.ts"
import { servedFixture } from "#test/support/served-db.ts"
import { servedLoadsOf } from "#test/support/served-load.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"
import { withLayer } from "#test/support/with-layer.ts"

type Situation = "each document founds its parent and its child" | "a later document adds a child"

type Attributed =
	| "an orphan, refused at its statement's end"
	| "a negative note, refused as its row is inserted"
	| "both, the note's CHECK met first"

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
	...Array.from({ length: box.founders }, (_, i) => ({
		parent: i + 1,
		child: i + 1,
		fault: "none" as const
	})),
	...(box.laterChild === 1 ? [{ parent: 1, child: 100, fault: "none" as const }] : [])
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
						const reader = yield* s.session({ ...ownerSession(), label: "the apply's reader" })
						/** Each form's installed apply function's body, read from the catalog by the name its call names. */
						const bodies = yield* Effect.forEach(formsOf(load.variants), (form) => {
							const called = regex('FROM "([^"]+)"\\."([^"]+)"\\(').exec(form.apply.sql)
							if (called === null) {
								return Effect.die(`a form's apply calls no installed function: ${form.apply.sql}`)
							}
							return reader.values(
								"SELECT pg_catalog.pg_get_functiondef(p.oid) FROM pg_catalog.pg_proc AS p JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace WHERE n.nspname = $1 AND p.proname = $2",
								[defined(called[1], "its schema"), defined(called[2], "its name")]
							)
						})
						const merged = Arr.some(Arr.flatten(bodies), (row) =>
							Arr.some(
								Str.split(";")(String(row[0])),
								(statement) => Str.includes(parent)(statement) && Str.includes(child)(statement)
							)
						)
						assert.ok(merged, "the load's apply writes a parent and its child in one statement")
						const documents = documentsOf(box)
						c.note(
							box.laterChild === 1
								? "a later document adds a child"
								: "each document founds its parent and its child"
						)
						const outcome = yield* Effect.gen(function* () {
							const session = yield* loginLoad(side.value, lineageAt(side.value.declared).login)
							return yield* apply(
								session,
								load,
								{ facts: lineageFacts, documents: Arr.map(documents, textOfLineage) },
								{}
							)
						}).pipe(Effect.scoped, withLayer(NodeFileSystem.layer))
						assert.ok(
							Arr.every(outcome.verdicts, (v) => v.kind === "stored") &&
								outcome.verdicts.length === documents.length,
							"the load stores every document"
						)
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
		},
		{
			file: "packages/engine/src/load/checks.ts",
			original:
				'\t\t\t\t\tsimpleSelect([], [{ kind: "table", table, alias: row }], [isStaged(row)])',
			replacement:
				'\t\t\t\t\tsimpleSelect([], [{ kind: "table", table, alias: row }], [lit.bool(false)])',
			why: "A stands check broken to refuse every staged row refuses a document its own per-call call then stores: the replay raises nothing, and the load fails as LoadDefect naming it, never stores or refuses it."
		}
	]
})

/** A box of the attribution: which of three documents carries a fault, and the fault. */
interface Faulted {
	readonly at: number
	readonly fault: Exclude<LineageFault, "none">
}

/** The faults a document may carry beside none (reference.documents.ts LineageFault). */
const faultsBeside = [
	"orphan",
	"negative note",
	"both"
] as const satisfies ReadonlyArray<LineageFault>

const faultedBoxes: Space<Faulted> = (source) => ({
	at: int(0, 2)(source),
	fault: element(faultsBeside)(source)
})

/** The laws a refusal names, by their ids, sorted, or its tag where it names none. */
const lawsOf = (refusal: CallError | ApplyError): ReadonlyArray<string> => {
	const refused: unknown = "refused" in refusal ? refusal.refused : undefined
	const laws: unknown = Predicate.hasProperty(refused, "laws") ? refused.laws : undefined
	return Arr.isArray(laws)
		? Arr.sort(
				Arr.map(laws, (law: unknown) =>
					Predicate.hasProperty(law, "id") && Predicate.isString(law.id) ? law.id : String(law)
				),
				(a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
			)
		: [refusal._tag]
}

/** The serial path: each document its own served call of `once`, in order, up to and with the first it refuses. */
const servedRefusal = (installed: Installed, documents: ReadonlyArray<Lineage>) =>
	Effect.gen(function* () {
		const served = yield* servedFixture(installed, lineageAt(installed.declared).login)
		return yield* Effect.gen(function* () {
			const db = yield* Db.open(served.login.roles.loader, {})
			for (const [i, d] of documents.entries()) {
				const answer = yield* db.workload.once.once(documentOf(d)).pipe(
					Effect.map(() => Option.none<CallError>()),
					Effect.catchIf(isRefusal, (refusal) => Effect.succeedSome<CallError>(refusal))
				)
				if (Option.isSome(answer)) {
					return Option.some({ document: i, laws: lawsOf(answer.value) })
				}
			}
			return Option.none<{ readonly document: number; readonly laws: ReadonlyArray<string> }>()
		}).pipe(withLayer(served.layer))
	})

export const aRefusedDocumentNamesTheLawItsOwnCallRaises = property.exhaust(finite(faultedBoxes), {
	needs: { bulk: Substrate.fresh(lineageTemplate), serial: Substrate.fresh(lineageTemplate) },
	box: "three documents, one of them (any) an orphan, a negative note, or both",
	situations: [
		"an orphan, refused at its statement's end",
		"a negative note, refused as its row is inserted",
		"both, the note's CHECK met first"
	] satisfies ReadonlyArray<Attributed>,
	check:
		({ bulk, serial }, c: Case<Attributed>) =>
		(box: Faulted) =>
			Effect.gen(function* () {
				const documents = Array.from({ length: 3 }, (_, i): Lineage => ({
					parent: i + 1,
					child: i + 1,
					fault: i === box.at ? box.fault : "none"
				}))
				c.note(
					box.fault === "orphan"
						? "an orphan, refused at its statement's end"
						: box.fault === "negative note"
							? "a negative note, refused as its row is inserted"
							: "both, the note's CHECK met first"
				)
				const expected = yield* Effect.flatMap(serial, (side) =>
					Effect.provideService(servedRefusal(side.value, documents), Substrate, side.substrate)
				)
				const outcome = yield* Effect.flatMap(bulk, (side) =>
					Effect.provideService(
						Effect.gen(function* () {
							const s = yield* Substrate
							const at = lineageAt(side.value.declared)
							const loads = yield* servedLoadsOf(side.value, at.login, at.login.workload)
							const load = Option.getOrThrow(Arr.findFirst(loads, (l) => l.member === "load"))
							return yield* Effect.gen(function* () {
								const session = yield* loginLoad(side.value, lineageAt(side.value.declared).login)
								return yield* apply(
									session,
									load,
									{ facts: lineageFacts, documents: Arr.map(documents, textOfLineage) },
									{}
								)
							}).pipe(Effect.scoped, withLayer(NodeFileSystem.layer))
						}),
						Substrate,
						side.substrate
					)
				)
				assert.deepEqual(
					Arr.findFirst(outcome.verdicts, (v, i) =>
						v.kind === "refused"
							? Option.some({ document: i, laws: lawsOf(v.refusal) })
							: Option.none()
					),
					expected,
					"the load refuses the document the serial path refuses, by the laws its own call names"
				)
			}).pipe(Effect.scoped, bounded),
	oracle: {
		kind: "second-implementation",
		name: "the served per-call path, each document its own call in order, on a twin installation"
	},
	kept: [],
	kills: [
		{
			file: "packages/grizzle/src/adapter/load/run.ts",
			original:
				'\t\tconst refusedAt = Arr.findFirstIndex(answers, (answer) => answer._tag !== "result")\n',
			replacement:
				'\t\tconst refusedAt = Arr.findLastIndex(answers, (answer) => answer._tag !== "result")\n',
			why: "A replay read past its first refused statement names no refusal its call raises: the server answers nothing after it, so the load is lost, where the served call's first refusal is the document's."
		}
	]
})
