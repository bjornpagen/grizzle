/**
 * A table serves reads (analysis/derived/storage.ts DerivedReaders): a derived relation its schema's laws alone read,
 * its upkeep running at served writes, is live, each law over it judged on its definition at the keys a write touched,
 * and the installation keeps no table of it and runs no upkeep of it; a reader beside the laws, a derived relation read by
 * no law among them, keeps it stored, and so does a sealed unit, whose upkeep runs at the founding write alone.
 *
 * The box is Held, each place of a document of a value not below zero, under the unit of the document open or sealed,
 * read by no law, by a check, by a containment into it or out of it, by a check beside Over, over Held, read by a
 * check of its own or by no law, or by Over alone, read by a check; and Held each document's count of places under a
 * check. The oracle is the rule restated (laws-alone.fixtures.ts holdingOf). qti-pie's clock
 * relations, FirstWindow, UnclockedOpen and ten more, each read by one check alone, were stored and kept at every beacon,
 * 1.4 to 3.6 ms of upkeep each where a check judged on a definition costs 0.3 to 0.4 ms.
 *
 * Features: each reader under each founding.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, Formatter } from "effect"
import { succeeded } from "#test/support/assert.ts"
import { compiledOf } from "#test/support/unit/analysis/theory/rule-query.fixtures.ts"
import {
	type Founding,
	holdingOf,
	holdingStated,
	lawsAloneCase,
	lawsAloneSchemaOf,
	type Readers
} from "#test/support/unit/derived/laws-alone.fixtures.ts"

type LawsAloneFeature = `${Readers}, ${Founding}`

/**
 * A derived relation read by laws alone, its unit open, is live and upkept by nothing, its laws judged on its definition;
 * any other reader, or a sealed unit, keeps it stored.
 */
export const aDerivedRelationReadByLawsAloneIsLiveAndUpkeptByNothingWhereItsUpkeepWouldRunAtServedWrites =
	property.exhaust(finite(lawsAloneCase), {
		needs: {},
		situations: [
			"none, open",
			"none, sealed",
			"check, open",
			"check, sealed",
			"into, open",
			"into, sealed",
			"out of, open",
			"out of, sealed",
			"beside a lawful reader, open",
			"beside a lawful reader, sealed",
			"beside a lawless reader, open",
			"beside a lawless reader, sealed",
			"through a lawful reader alone, open",
			"through a lawful reader alone, sealed",
			"a count under a check, open",
			"a count under a check, sealed"
		] satisfies ReadonlyArray<Reached<LawsAloneFeature>>,
		check: (_, c: Case<LawsAloneFeature>) => (shape) =>
			Effect.sync(() => {
				const artifacts = succeeded(
					compiledOf(lawsAloneSchemaOf(shape)),
					"every schema of the box compiles, its laws over Held judged where Held is live"
				)
				const expected = holdingOf(shape)
				assert.deepEqual(
					holdingStated(artifacts),
					{ holding: expected, upkept: expected.kind === "stored" },
					Formatter.format(shape)
				)
				c.note(`${shape.readers}, ${shape.founding}`)
			}),
		oracle: {
			kind: "specification",
			name: "analysis/derived/storage.ts DerivedReaders restated: live where the schema's laws alone read it, a derived reader counting only where laws alone read that reader, and its unit is open; stored by its unit otherwise; the theory upkeeps exactly the stored"
		},
		box: "Held under the unit of the document, open or sealed, read by no law, a check, a containment into it or out of it, or a check beside Over read by a check or by no law",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/derived/storage.ts",
				original: '\t\tinput.readers === "laws" &&\n',
				replacement: "\t\tfalse &&\n",
				why: "A relation read by laws alone stored and kept at every write: qti-pie's FirstWindow, UnclockedOpen and ten more, each upkept at every beacon for one check."
			},
			{
				file: "packages/engine/src/analysis/derived/storage.ts",
				original: '\t\t\t\treaders.every((reader) => readersOf(reader) === "laws")\n',
				replacement: "\t\t\t\ttrue\n",
				why: "A relation another derived relation reads made live though that reader is read beside the laws, its table serving that reader's reads."
			},
			{
				file: "packages/engine/src/analysis/derived/storage.ts",
				original: '\t\tbound.kind !== "counted"\n',
				replacement: "\t\ttrue\n",
				why: "A count read by laws alone made live: a law over it counts the group again at every write, where its upkeep moves the stored count by the rows a write added and removed."
			},
			{
				file: "packages/engine/src/analysis/derived/storage.ts",
				original: "\t\t\t\t(lawRead.has(name) || readers.length > 0) &&\n",
				replacement: "\t\t\t\tlawRead.has(name) &&\n",
				why: "A helper only a relation of laws alone reads kept as a table, though that relation is live and its definition reads the helper's definition."
			}
		]
	})
