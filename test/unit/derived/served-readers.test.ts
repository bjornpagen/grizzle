/**
 * A table serves reads (analysis/derived/storage.ts): a derived relation is stored where a program the installation
 * serves reaches it, its read, a read of a relation over it, or its write's query, at any login; where its laws alone
 * reach it, only where a law judged on its definition would cost more than its upkeep, its unit sealed or it a count
 * (core/causes.ts LawsNeed); live otherwise, an installation serving no program among them. A compile of the login from
 * the snapshot alone (adapter/served/login.ts recordedReading) holds it as generate's compile does.
 *
 * The box is Held, each place of a document of a value not below zero, or each document's count of places, under the
 * unit of the document open or sealed, under a check or none, and Over over Held; read by no login, or by a login whose
 * program reads Doc alone, Held, or Over, or inserts Notes at Held's places. The oracle is the rule restated
 * (served-readers.fixtures.ts holdingOf). qti-pie's clock relations, FirstWindow, UnclockedOpen and ten more, each read
 * by one check alone, were stored and kept at every beacon, 1.4 to 3.6 ms of upkeep each where a check judged on a
 * definition costs 0.3 to 0.4 ms.
 *
 * Features: each reader under each law, founding and shape.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import {
	type Founding,
	holdingOf,
	holdingsStated,
	type Law,
	type Reader,
	readersCase,
	type Shape
} from "#test/support/unit/derived/served-readers.fixtures.ts"

type ReadersFeature = `${Reader}, ${Law}, ${Founding}, ${Shape}`

const readers: ReadonlyArray<Reader> = [
	"no login",
	"Doc",
	"Held",
	"Over",
	"a write from Held",
	"Held's twin",
	"Held through an entry"
]
const laws: ReadonlyArray<Law> = ["none", "check"]
const foundings: ReadonlyArray<Founding> = ["open", "sealed"]
const shapes: ReadonlyArray<Shape> = ["places", "count"]

/**
 * A derived relation is stored exactly where a served read reaches it, or its laws alone need its table; a compile from
 * the snapshot alone holds it alike.
 */
export const aDerivedRelationIsStoredWhereAServedReadReachesItOrItsLawsAloneNeedItsTable =
	property.exhaust(finite(readersCase), {
		needs: {},
		situations: Arr.flatMap(readers, (r) =>
			Arr.flatMap(laws, (l) =>
				Arr.flatMap(foundings, (f) =>
					Arr.map(shapes, (s): ReadersFeature => `${r}, ${l}, ${f}, ${s}`)
				)
			)
		) satisfies ReadonlyArray<Reached<ReadersFeature>>,
		check: (_, c: Case<ReadersFeature>) => (shape) =>
			Effect.sync(() => {
				const expected = holdingOf(shape)
				assert.deepEqual(
					holdingsStated(shape),
					{ generated: expected, upkept: expected.kind === "stored" },
					Formatter.format(shape)
				)
				c.note(`${shape.reader}, ${shape.law}, ${shape.founding}, ${shape.shape}`)
			}),
		oracle: {
			kind: "specification",
			name: "analysis/derived/storage.ts restated: stored where a served read reaches it, or where its laws alone reach it and its unit is sealed or it is a count; live otherwise; a compile from the snapshot alone holds it alike"
		},
		box: "Held, places or a count, under the unit of the document open or sealed, a check or none, Over over it; read by no login, or a login reading Doc, Held or Over, or inserting Notes from Held",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/derived/storage.ts",
				original: '\t\tcase "served":\n\t\t\treturn { kind: "served" }\n',
				replacement: '\t\tcase "served":\n\t\t\treturn undefined\n',
				why: "A relation a served read reaches held live, every read of it deriving it again from its definition."
			},
			{
				file: "packages/engine/src/analysis/derived/storage.ts",
				original: '\t\t\t\t: bound === "counted"\n',
				replacement: "\t\t\t\t: false\n",
				why: "A count its laws alone reach held live: a law over it counts the group again at every write, or is judged by no probe (qti-pie's CnCount)."
			},
			{
				file: "packages/engine/src/analysis/schema.ts",
				original:
					'\t\t\t\t\t\t\t\t\tservedReach(digest, subject)\n\t\t\t\t\t\t\t\t\t\t? "served"\n',
				replacement: '\t\t\t\t\t\t\t\t\tfalse\n\t\t\t\t\t\t\t\t\t\t? "served"\n',
				why: "Storage decided by the laws alone, every served read of a relation no law reaches deriving it again."
			},
			{
				file: "packages/engine/src/schema/reach.ts",
				original: "\t\tif (role.wholeDerived.includes(name)) {\n",
				replacement: "\t\tif (true) {\n",
				why: "A derived relation a role reads through its definition over the role's entries counted as a table read: stored, and upkept at every write, for a table no login reads."
			},
			{
				file: "packages/engine/src/schema/reach.ts",
				original: "\t\t\t[...definitionsClosed(base, read)].filter",
				replacement: "\t\t\t[...read].filter",
				why: "A relation a served read reaches through another derived relation (Held through Over) held live, though the reader's table is upkept from it."
			},
			{
				file: "packages/engine/src/analysis/schema.ts",
				original: '\t\t\t\t\t\t\t\treturn (digest) => reach.stored.get(digest)?.kind ?? "none"\n',
				replacement: '\t\t\t\t\t\t\t\treturn () => "none"\n',
				why: "A compile of one login from the snapshot holding live what the installation stores, its reads deriving the stored relation again and its plans read no table the installation keeps."
			}
		]
	})
