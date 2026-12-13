import { assert } from "@bjornpagen/testing/assert"
import { word } from "@bjornpagen/testing/dictionary"
import type { Reached } from "@bjornpagen/testing/features"
import { element, type Gen, int } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
/**
 * A bulk load stores and refuses exactly what the served path does over each way a stored relation reads a sealed unit
 * (credit.dictionary.ts creditShapes, credit.fixtures.ts): a batch of documents founding a text of the sealed unit Texts
 * before or after the documents writing editions of it in their books' units, in one apply, loaded once and called once
 * each on a twin installation. The load credits each stored row of Lines to a document (load/derive.ts Credit): its unit's
 * least document, or, where its read of the text is no holder's of its unit, per document, its touching documents cut
 * one to an apply. The oracle is the served path: each document's verdict, and every table, modulo the server's
 * instants (apply.fixtures.ts tablesOf).
 *
 * @module
 */
import * as NodeFileSystem from "@effect/platform-node/NodeFileSystem"
import { Array as Arr, Effect, Equal, Option } from "effect"
import { apply } from "#adapter/load/run.ts"
import { Db } from "#adapter/public/db.ts"
import { trusted } from "#compiler/core/trusted.ts"
import { clockOf, tablesOf } from "#test/pg/load/apply.fixtures.ts"
import { creditShapes } from "#test/pg/load/credit.dictionary.ts"
import { type CreditDocument, documentOf } from "#test/pg/load/credit.documents.ts"
import { creditFacts, textOfCredit } from "#test/pg/load/credit.facts.ts"
import { creditAt, type CreditShape, creditTemplates } from "#test/pg/load/credit.fixtures.ts"
import { isRefusal } from "#test/support/calls.ts"
import { bounded } from "#test/support/deadline.ts"
import type { Installed } from "#test/support/install-migrate.ts"
import { ownerLoad } from "#test/support/load/open.ts"
import { servedFixture } from "#test/support/served-db.ts"
import { servedLoadsOf } from "#test/support/served-load.ts"
import { ownerSession, Substrate, type SubstrateCase } from "#test/support/substrate/substrate.ts"
import { withLayer } from "#test/support/with-layer.ts"

/** A batch over a shape: its documents, in order, and where its text is founded among them. */
interface CreditCase {
	readonly shape: CreditShape
	readonly documents: ReadonlyArray<CreditDocument>
}

type Feature =
	| CreditShape
	| "the text founded before an edition of it in the apply"
	| "the text founded after an edition of it in the apply"
	| "editions of two books' units"
	| "a document refused"
	| "an edition before its text's founding refused by its containment"
	| "an edition before its text's founding stored, reaching Lines"
	| "an unflagged edition before its text's founding, outside the selection's containment"

/**
 * A shape and its batch: 1-3 editions of text 1 over books 1 and 2 (each its own n, flagged or not), and text 1 founded
 * with 0-2 lines at a drawn place among them, first, between or last.
 */
const caseGen: Gen<CreditCase> = (s) => {
	const shape = s.draw(word(creditShapes))
	const editions = s.draw(int(1, 3))
	const drawn = Array.from({ length: editions }, (_, i): CreditDocument => ({
		kind: "edition",
		book: s.draw(int(1, 2)),
		n: i,
		text: 1,
		flag: s.draw(element([true, false] as const))
	}))
	const at = s.draw(int(0, editions))
	const founding: CreditDocument = { kind: "text", text: 1, lines: s.draw(int(0, 2)) }
	return { shape, documents: [...Arr.take(drawn, at), founding, ...Arr.drop(drawn, at)] }
}

/** A document's verdict on either path: stored, refused, or skipped behind a refused document of its unit. */
type Verdict = "stored" | "refused" | "skipped"

/** The unit a document writes: its book's, or its text's sealed unit. */
const unitOf = (d: CreditDocument): string =>
	d.kind === "edition" ? `book ${d.book}` : `text ${d.text}`

/** The oracle: each document its own served call of `once`, in order, a document of a unit refused before it skipped. */
const servedPath = (
	installed: Installed,
	shape: CreditShape,
	documents: ReadonlyArray<CreditDocument>
) =>
	Effect.gen(function* () {
		const served = yield* servedFixture(installed, creditAt(installed.declared, shape).login)
		return yield* Effect.gen(function* () {
			const db = yield* Db.open(served.login.roles.loader, {})
			const refused = new Set<string>()
			const verdicts: Array<Verdict> = []
			for (const d of documents) {
				if (refused.has(unitOf(d))) {
					verdicts.push("skipped")
					continue
				}
				/** The login's type is the union of every shape's, whose fact checks intersect; the call is the shape's own. */
				const answer = yield* db.workload.once.once(trusted<never>(documentOf(d))).pipe(
					Effect.map(() => Option.none<unknown>()),
					Effect.catchIf(isRefusal, (refusal) => Effect.succeedSome<unknown>(refusal))
				)
				if (Option.isSome(answer)) {
					refused.add(unitOf(d))
					verdicts.push("refused")
				} else {
					verdicts.push("stored")
				}
			}
			return verdicts
		}).pipe(withLayer(served.layer))
	})

/** The bulk load: the batch in one call of the runner on the owner's load session, through the loaded member `load`. */
const appliedPath = (
	installed: Installed,
	shape: CreditShape,
	documents: ReadonlyArray<CreditDocument>
) =>
	Effect.gen(function* () {
		const s = yield* Substrate
		const at = creditAt(installed.declared, shape)
		const loads = yield* servedLoadsOf(installed, at.login, at.login.workload)
		const load = Option.getOrThrow(Arr.findFirst(loads, (l) => l.member === "load"))
		const outcome = yield* Effect.gen(function* () {
			const session = yield* ownerLoad(s)
			return yield* apply(
				session,
				load,
				{ facts: creditFacts, documents: Arr.map(documents, textOfCredit) },
				{}
			)
		}).pipe(Effect.scoped, withLayer(NodeFileSystem.layer))
		return Arr.map(outcome.verdicts, (v): Verdict => v.kind)
	})

/** A path's verdicts on its side's installation, and every table after it, modulo the server's instants. */
const sideOf = <E, R, F, S>(
	taken: Effect.Effect<SubstrateCase<Installed>, E, R>,
	label: string,
	run: (installed: Installed) => Effect.Effect<ReadonlyArray<Verdict>, F, S>
) =>
	Effect.flatMap(taken, (side) =>
		Effect.provideService(
			Effect.gen(function* () {
				const s = yield* Substrate
				const owner = yield* s.session({ ...ownerSession(), label })
				const from = yield* clockOf(owner)
				const verdicts = yield* run(side.value)
				const to = yield* clockOf(owner)
				return { verdicts, tables: yield* tablesOf(owner, [from, to]) }
			}),
			Substrate,
			side.substrate
		)
	)

/** A bulk load stores and refuses exactly what the served path does, whichever way its stored relation reads a sealed unit. */
export const aLoadCreditsAStoredRelationsRowsAsTheServedPathStoresThemOverEveryReadOfASealedUnit =
	property.explore(caseGen, {
		needs: {
			negatedServed: Substrate.fresh(creditTemplates.negated),
			negatedApplied: Substrate.fresh(creditTemplates.negated),
			selectedServed: Substrate.fresh(creditTemplates["selection-restricted"]),
			selectedApplied: Substrate.fresh(creditTemplates["selection-restricted"]),
			storedServed: Substrate.fresh(creditTemplates["through a stored relation"]),
			storedApplied: Substrate.fresh(creditTemplates["through a stored relation"]),
			importedServed: Substrate.fresh(creditTemplates["through an imported query"]),
			importedApplied: Substrate.fresh(creditTemplates["through an imported query"])
		},
		situations: [
			...creditShapes,
			"the text founded before an edition of it in the apply",
			"the text founded after an edition of it in the apply",
			"editions of two books' units",
			"a document refused",
			"an edition before its text's founding refused by its containment",
			"an edition before its text's founding stored, reaching Lines",
			"an unflagged edition before its text's founding, outside the selection's containment"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check:
			(needs, c: Case<Feature>) =>
			({ shape, documents }) =>
				Effect.gen(function* () {
					c.note(shape)
					const foundedAt = Arr.findFirstIndex(documents, (d) => d.kind === "text")
					const firstEdition = Arr.findFirstIndex(documents, (d) => d.kind === "edition")
					if (Option.isSome(foundedAt) && Option.isSome(firstEdition)) {
						c.note(
							foundedAt.value < firstEdition.value
								? "the text founded before an edition of it in the apply"
								: "the text founded after an edition of it in the apply"
						)
					}
					if (
						Arr.dedupe(Arr.flatMap(documents, (d) => (d.kind === "edition" ? [d.book] : [])))
							.length > 1
					) {
						c.note("editions of two books' units")
					}
					const [served, applied] =
						shape === "negated"
							? [needs.negatedServed, needs.negatedApplied]
							: shape === "selection-restricted"
								? [needs.selectedServed, needs.selectedApplied]
								: shape === "through a stored relation"
									? [needs.storedServed, needs.storedApplied]
									: [needs.importedServed, needs.importedApplied]
					const oracle = yield* sideOf(served, "served path", (i) =>
						servedPath(i, shape, documents)
					)
					const bulk = yield* sideOf(applied, "bulk load", (i) => appliedPath(i, shape, documents))
					if (Arr.contains(oracle.verdicts, "refused")) {
						c.note("a document refused")
					}
					/** Each edition placed before its text's founding, with the served path's verdict of it: where the
					 * containment refuses it, the founding-after order never reaches Lines; where it is stored, it does. */
					const founding = Option.getOrElse(foundedAt, () => documents.length)
					for (const [i, d] of Arr.take(documents, founding).entries()) {
						if (d.kind !== "edition") {
							continue
						}
						const verdict = oracle.verdicts[i]
						c.note(
							verdict === "stored"
								? "an edition before its text's founding stored, reaching Lines"
								: "an edition before its text's founding refused by its containment"
						)
						if (shape === "selection-restricted" && !d.flag) {
							c.note(
								"an unflagged edition before its text's founding, outside the selection's containment"
							)
						}
					}
					assert.deepEqual(
						bulk.verdicts,
						oracle.verdicts,
						"each document's verdict is the served path's"
					)
					const differing = Arr.filter(
						Arr.dedupe([...bulk.tables.keys(), ...oracle.tables.keys()]),
						(table) =>
							!Arr.makeEquivalence(Equal.equals)(
								bulk.tables.get(table) ?? [],
								oracle.tables.get(table) ?? []
							)
					)
					assert.deepEqual(
						Arr.map(differing, (table) => [table, bulk.tables.get(table) ?? []] as const),
						Arr.map(differing, (table) => [table, oracle.tables.get(table) ?? []] as const),
						"every table holds the served path's rows, modulo the server's instants"
					)
				}).pipe(Effect.scoped, bounded),
		oracle: {
			kind: "second-implementation",
			name: "the served per-call path in the batch's serial order through the same role, on a twin installation"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/load/derive.ts",
				original: '\treturn first ?? { kind: "unit" }\n',
				replacement: '\treturn { kind: "unit" }\n',
				why: "A load that credits a stored relation whose read of a sealed unit no holder of its unit reaches by its unit's least document, not per document, would credit a row to a document before the one that founds what it reads: where the per-document credit is needed, the equality goes red on that shape."
			}
		]
	})
