/**
 * An index over a field a served write updates in place, in a table where an update may change another field no index
 * reads, is refused when the installation compiles (physical/ddl/fill.ts, IndexedInPlace), naming the relation, the
 * index, the fields it reads and the fields beside them: every update changing an indexed field rewrites the whole row on
 * another page with an entry in every index, the heap-only update's fields among it, which a relation of its own keyed by
 * the same key holds apart. Over Clock, read by a program at its field a: wide (a beside b), refused; narrow (a alone),
 * closed (no write updates it in place) and keyed (a a candidate key, a moved value re-placed, never updated in place),
 * each installed.
 *
 * Oracle: the rule, stated over the case's shape.
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type IndexedFeature,
	installed,
	shapeGen
} from "#test/pg/write/indexed-in-place/indexed-in-place.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** An index over a field updated in place beside a heap-only update's field is refused; a narrow, closed or keyed relation's installs. */
export const anIndexOverAFieldUpdatedInPlaceBesideOneAnUpdateChangesHeapOnlyIsRefusedNamingTheRelationTheIndexAndBothFields =
	property.exhaust(finite(shapeGen), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"a wide relation",
			"a narrow relation",
			"a closed relation",
			"a keyed relation"
		] satisfies ReadonlyArray<Reached<IndexedFeature>>,
		check:
			({ substrate }, c: Case<IndexedFeature>) =>
			(shape) =>
				Effect.provideServiceEffect(
					Effect.gen(function* () {
						const outcome = yield* installed(shape)
						if (shape === "wide") {
							assert.ok(
								outcome._tag === "IndexedInPlace" &&
									outcome.relation === "Clock" &&
									outcome.columns.join() === "a" &&
									outcome.beside.join() === "b",
								`a wide Clock's install is refused at its index over a beside b: ${JSON.stringify(outcome)}`
							)
						} else {
							assert.deepEqual(outcome, { _tag: "installed" }, `a ${shape} Clock installs`)
						}
						c.note(`a ${shape} relation`)
					}),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				),
		oracle: {
			kind: "specification",
			name: "refused exactly for the wide relation, naming Clock, its index over a, and b"
		},
		box: "Clock read by a program at a: wide (a beside b), narrow (a alone), closed, keyed (a a candidate key)",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/fill.ts",
				original: "\tif (!isNonEmpty(beside)) {\n\t\treturn\n\t}\n",
				replacement: "\tif (isNonEmpty(beside)) {\n\t\treturn\n\t}\n",
				why: "No index over a field updated in place is refused where a heap-only update stands beside it: every update of the indexed field rewrites the whole row."
			}
		]
	})
