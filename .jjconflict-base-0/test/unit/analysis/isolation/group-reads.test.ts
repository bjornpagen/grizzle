/**
 * A positive read outside every unit that a role's insert can change, and that binds no whole declared key, is refused
 * under READ COMMITTED (analysis/isolation/seals.ts sealOf, analysis/isolation/borrows.ts memberBorrows): a scan of
 * every row, "it reads rows of no one group", and a read of a group by fields that hold no whole declared key, "its
 * group by … is neither a family's counted members nor a whole declared key". Such a read misses a concurrent writer D's
 * row and still writes the rows it saw, so a call E that begins after D commits and reads both D's row and the call's
 * gives a cycle no serial order explains; a whole-key point is safe only because a miss there writes nothing. The same
 * reads are served where they are held: the scanned relation written by no role, or the group a unit's whole key. And
 * an arbitration is judged by every field its group binds, a stored row's field among them (seals.ts sealOf's arbiter
 * arm): the scan's INSERT into Written arbitrates Written's key at each Source row's id, which the unique check decides.
 *
 * The box (group-reads.fixtures.ts): `copy` inserting into Written every Source row, or into Note at document :to every
 * note of document :from; each racy, a role inserting Source or Note under no unit, or held: 4 cases.
 *
 * Oracle: the specification. A racy read is refused at `copy` with its shape's fault; a held one is served.
 *
 * Features: each shape, racy and held.
 */
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import {
	drawnGen,
	type GroupReadFeature,
	runDrafted
} from "#test/unit/analysis/isolation/group-reads.fixtures.ts"

/** A racy scan or non-key group read is refused with its fault, and the same read held is served. */
export const aReadOfNoWholeKeyOutsideEveryUnitThatARoleInsertsIntoIsRefusedAndServedWhereHeld =
	property.exhaust(finite(drawnGen), {
		box: "copy inserting every Source row into Written, or document :from's notes at :to, racy or held",
		needs: {},
		situations: [
			"a scan, racy",
			"a scan, held",
			"a group by a non-key, racy",
			"a group by a non-key, held"
		] satisfies ReadonlyArray<GroupReadFeature>,
		check: (_, c) => (drawn) => runDrafted(drawn, c),
		oracle: {
			kind: "specification",
			name: "a racy scan or non-key group read is refused at copy with its fault, a held one served"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/seals.ts",
				original:
					'\tif (group === undefined) {\n\t\treturn { kind: "unsealed", detail: "it reads rows of no one group" }\n\t}\n',
				replacement: '\tif (group === undefined) {\n\t\treturn { kind: "counted", key: [] }\n\t}\n',
				why: "A scan of a relation a role inserts is sealed as a counted group: the racy scan is served, and two calls of it beside an inserter leave a history no serial order explains."
			},
			{
				file: "packages/engine/src/analysis/isolation/seals.ts",
				original: "\treturn key === undefined ? unkeyed(columns) : { kind, key }\n",
				replacement: "\treturn { kind, key: key ?? columns }\n",
				why: "A group by fields that hold no whole declared key is sealed as a point: the racy copy of a document's notes is served."
			},
			{
				file: "packages/engine/src/analysis/isolation/seals.ts",
				original:
					"\t\t\t? arbiterSeal(facts, read.group === undefined ? undefined : groupFields(read.group))\n",
				replacement:
					"\t\t\t? arbiterSeal(facts, ((g) => (g === undefined ? undefined : groupFields(g)))(callGroup(read)))\n",
				why: "An arbitration is judged by the bindings the call holds alone, as before lane GROUP-BORROW: the held scan's INSERT into Written, its key bound to each Source row's id, arbitrates no whole key and is refused (absence, arbiter)."
			}
		]
	})
