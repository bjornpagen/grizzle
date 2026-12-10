/**
 * An insert's every probe at the written relation's whole key, its exact repeat's and its conflict's, is its
 * arbitration, which PostgreSQL's unique check decides: the generator marks each where it builds it (sql/ast.ts ProbeBy
 * `arbiter`, write/probe.ts probeKey), and the isolation facts read a probe so marked as an arbitration wherever it
 * stands (program/isolation/extract.ts, Context `probe`), as they read one in an EXISTS. Before, an insert into a counted
 * family's owner, which proposes only the requested facts no stored row meets and reads each stored one at its key in
 * its verdict's FROM (write/insert/protocol.ts withheld), read that row as a plain read of an insert-only relation at
 * the call's own rows, positive and negated: den's chainCommitPage, the loader's insert of a page's records, was refused
 * at ChainPageReadTreeRow, "a read of rows another call can write, outside every unit" (lane GREEN4). Since a read at
 * the whole key of a relation's derived unit is a group of its own (analysis/isolation/borrows.ts groupOf, dcb3edfc),
 * such a plain read is no fault but a borrow: the call would take FoundRow's derived unit exclusively in flight at each
 * row's key, a lock the arbitration never needs, PostgreSQL's unique check deciding the key.
 *
 * The box: records of Source's ids each with an array of items, keyed by a digest as den's are or by an integer,
 * inserted by one role from a relation input, compiled as generate compiles it.
 *
 * Oracle: the specification: every read of a relation its statement writes is an arbitration (core/certificate.ts
 * arbitrating), each one in the verdict's query a probe at the statement's snapshot (ReadMode `probe`), so the member
 * holds no fault and, the box keeping every relation in no unit, no group and no borrow.
 *
 * Features: each owner key.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import type { ReadFact } from "#compiler/analysis/isolation/facts.ts"
import { arbitrating } from "#compiler/core/certificate.ts"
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
				const members = compiledMembers(recordsLogin(owner))
				assert.ok(members.length > 0, `records keyed by ${owner}: the insert compiles a member`)
				for (const { member, entry, facts } of members) {
					const reads = Arr.flatMap(facts, (m) =>
						Arr.flatMap(m.statements, (s) => {
							const written = new Set(Arr.map(s.writes, (w) => w.relation))
							const own = (r: ReadFact) => written.has(r.relation)
							return [
								...Arr.map(Arr.filter(s.reads, own), (r) => ({ read: r, verdict: false })),
								...Arr.flatMap(s.ctes, (cte) =>
									Arr.map(Arr.filter(cte.reads, own), (r) => ({ read: r, verdict: true }))
								)
							]
						})
					)
					assert.ok(
						Arr.some(reads, (r) => r.verdict),
						`records keyed by ${owner}, ${member}: the verdict reads the written relation's stored row`
					)
					for (const { read, verdict } of reads) {
						assert.ok(
							verdict ? read.mode === "probe" : arbitrating(read.mode),
							`records keyed by ${owner}, ${member}: its read of ${read.relation} is ${verdict ? "a probe" : "an arbitration"}, not ${read.mode}`
						)
					}
					const { faults, groups, borrows } = entry.compiled.locks
					assert.deepEqual(
						{ faults, groups, borrows },
						{ faults: [], groups: [], borrows: [] },
						`records keyed by ${owner}, ${member}: the insert's arbitration needs no fault, group or borrow`
					)
				}
			}),
		oracle: {
			kind: "specification",
			name: "every read of a written relation an arbitration, the verdict's a probe, and so no fault, group or borrow"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/insert/protocol.ts",
				original: '\t\t\t\t\t\tmapNonEmpty(all, column),\n\t\t\t\t\t\t"arbiter"\n',
				replacement: '\t\t\t\t\t\tmapNonEmpty(all, column),\n\t\t\t\t\t\t"key"\n',
				why: "The generator marks the withheld stored row's read a lookup, as before GREEN4: an owner's insert reads it at the call's own rows as a counted or negated read, a group of FoundRow's derived unit, and borrows that unit exclusively in flight at each row's key; the property fails."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original:
					'\t\t\t\t\tsource.by.kind === "arbiter"\n\t\t\t\t\t\t? { ...here, probe: { reader: here.reader, mode: "probe" } }\n\t\t\t\t\t\t: here\n',
				replacement: "\t\t\t\t\there\n",
				why: "The extractor reads a marked probe as the context it stands in: the withheld row's read in the verdict's FROM is no arbitration but a counted or negated read of FoundRow, a group of its derived unit, which the call borrows exclusively in flight at each row's key; the property fails."
			}
		]
	}
)
