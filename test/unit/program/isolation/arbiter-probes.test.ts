/**
 * An insert's every probe at the written relation's whole key, its exact repeat's and its conflict's, is its
 * arbitration, which PostgreSQL's unique check decides: the generator marks each where it builds it (sql/ast.ts ProbeBy
 * `arbiter`, write/probe.ts probeKey), and the isolation facts read a probe so marked as an arbitration wherever it
 * stands (program/isolation/extract.ts, Context `probe`), as they read one in an EXISTS. Before, an insert into a counted
 * family's owner, which proposes only the requested facts no stored row meets and reads each stored one at its key in
 * its verdict's FROM (write/insert/protocol.ts withheld), read that row as a plain read of an insert-only relation at
 * the call's own rows, positive and negated: den's chainCommitPage, the loader's insert of a page's records, was refused
 * at ChainPageReadTreeRow, "a read of rows another call can write, outside every unit" (lane GREEN4).
 *
 * The box: records of Source's ids each with an array of items, keyed by a digest as den's are or by an integer,
 * inserted by one role from a relation input, compiled as generate compiles it.
 *
 * Oracle: the specification: the insert's every site is proven, so its member has no fault.
 *
 * Features: each owner key.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { compiledMembers } from "#test/support/change-login.ts"
import {
	type Owner,
	ownerGen,
	recordsLogin
} from "#test/unit/program/isolation/arbiter-probes.fixtures.ts"

/** An insert's probes at the written relation's whole key are its arbitration, wherever they stand. */
export const anInsertsProbesAtTheWrittenRelationsWholeKeyAreItsArbitration = property.exhaust(
	finite(ownerGen),
	{
		box: "records of Source's ids each with an array of items, keyed by a digest as den's are or by an integer, inserted by one role from a relation input",
		needs: {},
		situations: ["a digest", "an integer"] satisfies ReadonlyArray<Reached<Owner>>,
		check: (_, c: Case<Owner>) => (owner: Owner) =>
			Effect.sync(() => {
				c.note(owner)
				const faults = Arr.flatMap(
					compiledMembers(recordsLogin(owner)),
					({ entry }) => entry.compiled.locks.faults
				)
				assert.deepEqual(
					faults,
					[],
					`records keyed by ${owner}: the insert's probes arbitrate its key`
				)
			}),
		oracle: {
			kind: "specification",
			name: "an insert's every site proven, its probes at the written relation's whole key its arbitration"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/insert/protocol.ts",
				original: '\t\t\t\t\t\tmapNonEmpty(all, column),\n\t\t\t\t\t\t"arbiter"\n',
				replacement: '\t\t\t\t\t\tmapNonEmpty(all, column),\n\t\t\t\t\t\t"key"\n',
				why: "The generator marks the withheld stored row's read a lookup, as before GREEN4: an owner's insert reads it at the call's own rows outside every unit and faults; the property fails."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original:
					'\t\t\t\t\tsource.by.kind === "arbiter"\n\t\t\t\t\t\t? { ...here, probe: { reader: here.reader, mode: "probe" } }\n\t\t\t\t\t\t: here\n',
				replacement: "\t\t\t\t\there\n",
				why: "The extractor reads a marked probe as the context it stands in: the withheld row's read in the verdict's FROM is no arbitration and faults; the property fails."
			}
		]
	}
)
