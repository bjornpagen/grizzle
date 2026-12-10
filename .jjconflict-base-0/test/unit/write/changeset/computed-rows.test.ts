/**
 * An insert's computed rows and the record that completes them are one array member (write/changeset/value.ts
 * ArrayRows): arrays of one op and relation in one stratum are one member exactly when their rows are alike, whole or
 * one record's, each at a slot of its own otherwise, so no whole row takes a record's value and no record's rows take
 * another's; and the write front end compiles a stratum's inserts of a relation exactly where its arrays are rows of
 * one kind and one record (write/frontend/compile.ts strataComputed), its statement filling each computed field for
 * every row it writes.
 *
 * The box, exhausted: inserts of T(k, x) composed in one stratum and across two, whole rows stating x, rows leaving x
 * to the record {x: p}, and the same record bound to two values by a union. Property, per case: the Description's array
 * members, each stratum's in order, are the case's, each with its own facts, every slot apart; and the write compiles,
 * or is refused UnsupportedOperation, as the case states. Oracle: specification, one member per op, relation and rows.
 * Kill: computed rows keyed by their group alone, so a whole array and computed rows of T share one member and its
 * record, and the write compiles where a whole row would take p.
 *
 * Features: each composition of the box.
 */

import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { compileChangeSet } from "#compiler/write/frontend/compile.ts"
import { frontendOptions } from "#test/support/compile.ts"
import { checking } from "#test/support/policy.ts"
import { descOf, parsedOf } from "#test/support/unit/write/changeset/fixtures.ts"
import { compositionGen, Rows } from "#test/unit/write/changeset/computed-rows.fixtures.ts"

/** Arrays of one op, relation and rows are one member, apart from others, and the write compiles exactly where each
 * stratum's arrays of a relation are rows of one kind and one record. */
export const anInsertsComputedRowsAndTheirRecordAreOneMemberApartFromEveryOtherRowsOfItsRelation =
	property.exhaust(
		finite((source) => source.draw(compositionGen)),
		{
			needs: {},
			situations: [
				"whole rows beside computed rows in one stratum",
				"computed rows of one record twice",
				"computed rows of two records, a union of two bindings",
				"computed rows, then whole rows a stratum later",
				"whole rows twice"
			],
			check: (_, k) => (c) =>
				Effect.sync(() => {
					k.note(c.name)
					const value = c.value()
					const desc = descOf(value)
					const inputs = parsedOf(value).inputs
					const arrays = Arr.flatMap(desc.strata, (stratum, s) =>
						Arr.flatMap(stratum.members, (m) =>
							m.member.kind === "array" || m.member.kind === "computed"
								? [
										{
											stratum: s,
											rows: m.member.kind === "array" ? ("whole" as const) : ("computed" as const),
											facts: inputs.get(m.member.slot)?.length ?? 0
										}
									]
								: []
						)
					)
					assert.deepEqual(arrays, [...c.arrays], "the array members, each with its own facts")
					const slots = Arr.flatMap(desc.strata, (stratum) =>
						Arr.flatMap(stratum.members, (m) =>
							m.member.kind === "array" || m.member.kind === "computed" ? [m.member.slot] : []
						)
					)
					assert.equal(new Set(slots).size, slots.length, "every array member at a slot of its own")
					const compiled = compileChangeSet(checking(Rows), desc, frontendOptions(Rows))
					assert.equal(
						compiled.ok ? "compiled" : compiled.error.reason._tag,
						c.compiles ? "compiled" : "UnsupportedOperation",
						"the write's verdict"
					)
				}),
			oracle: { kind: "specification", name: "one array member per op, relation and rows" },
			box: "inserts of T composed in one stratum and across two: whole rows, rows a record computes x of, and that record bound to two values by a union",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/write/changeset/value.ts",
					original:
						'\tm.kind !== "array" ? m.identity : m.rows.kind === "whole" ? "" : m.rows.identity\n',
					replacement: '\tm.kind !== "array" ? m.identity : ""\n',
					why: "Arrays of one op and relation are one member whatever their rows, so whole rows beside computed ones, and two records' rows, share one member, one slot and one record."
				}
			]
		}
	)
