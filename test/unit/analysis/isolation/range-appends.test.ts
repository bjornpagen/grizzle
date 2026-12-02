/**
 * An insert into a relation outside every unit whose primary key holds a range is an insert-only append like any other
 * (analysis/isolation/borrows.ts memberBorrows): no role updates or deletes the relation, and its exclusion constraint
 * decides the arbitration, a row another call commits at the key after the statement's snapshot raising 23P01, an
 * unseen occupant the call run again reads (write/insert/protocol.ts buildInsert). Before, such an insert faulted
 * `range`, and a timekeeping schema's closed Employment, keyed (employee, during), refused every installation that
 * inserts it (test/schedules/actors/grizzle-actor.test.ts, census B11); where a role updates or deletes the relation,
 * the insert faults `insert`, as into any relation outside every unit.
 *
 * The box: Slot keyed (k, during), during a range, an exclusion over k, in no unit, granted SELECT and INSERT, or every
 * privilege; one member: an insert of Slot arbitrated at k = :k and during = :d: 2 cases.
 *
 * Oracle: the specification. The closed Slot's insert faults nothing and borrows nothing; the changed one's faults
 * `insert`, and its arbitration, of a relation a role changes, `borrow`.
 *
 * Features: each grant.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case as PropertyCase, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { borrowInstallation, memberBorrows } from "#compiler/analysis/isolation/borrows.ts"
import type { MemberFacts, RelationFacts } from "#compiler/analysis/isolation/facts.ts"
import type { TablePrivilege } from "#compiler/core/privilege.ts"

type Grant = "inserted only" | "changed by a role"

const slot: RelationFacts = {
	triggerLaws: [],
	keys: [["during", "k"]],
	primary: ["k", "during"],
	exclusions: [["k"]],
	generated: [],
	countedGroups: [],
	families: [],
	references: [],
	inserts: { kind: "repeatable" },
	upkept: []
}

const installationOf = (g: Grant) =>
	borrowInstallation(
		new Map([["Slot", slot]]),
		[
			new Map([
				[
					"Slot",
					new Set<TablePrivilege>(
						g === "inserted only" ? ["SELECT", "INSERT"] : ["SELECT", "INSERT", "UPDATE", "DELETE"]
					)
				]
			])
		],
		new Map(),
		new Set(),
		new Set(),
		new Set(),
		new Map()
	)

const member: MemberFacts = {
	name: "m",
	statements: [
		{
			writes: [
				{ relation: "Slot", op: "insert", keyedBy: "arbiter", from: [], carriers: [], sets: [] }
			],
			reads: [
				{
					relation: "Slot",
					mode: "arbiter",
					base: "arbiter",
					probes: [],
					own: false,
					group: {
						bound: [
							{ field: "during", by: { kind: "param", name: "d" } },
							{ field: "k", by: { kind: "param", name: "k" } }
						]
					}
				}
			],
			probes: [],
			cores: [],
			uses: [],
			ctes: [],
			stashes: false,
			fills: []
		}
	]
}

/** An insert into a range primary key outside every unit is an append its exclusion constraint decides. */
export const anInsertIntoARangePrimaryKeyOutsideEveryUnitIsAnAppendItsExclusionConstraintDecides =
	property.exhaust(
		finite((s) => s.draw(element(["inserted only", "changed by a role"] as const))),
		{
			box: "Slot(k, during) in no unit, an exclusion over k, granted SELECT and INSERT or every privilege; an insert of Slot arbitrated at :k and :d",
			needs: {},
			situations: ["inserted only", "changed by a role"] satisfies ReadonlyArray<Reached<Grant>>,
			check: (_, k: PropertyCase<Grant>) => (g: Grant) =>
				Effect.sync(() => {
					k.note(g)
					const proof = memberBorrows(member, installationOf(g))
					assert.deepEqual(
						Arr.map(proof.faults, (f) => f.kind),
						g === "inserted only" ? [] : ["insert", "borrow"],
						`${g}: the member's faults`
					)
					assert.deepEqual(proof.borrows, [], `${g}: the member's borrows`)
				}),
			oracle: {
				kind: "specification",
				name: "an insert into a closed range primary key outside every unit needs no borrow; one into a relation a role changes faults insert, its arbitration borrow"
			},
			kept: [],
			kills: [
				{
					file: "packages/engine/src/analysis/isolation/borrows.ts",
					original: "\t\t\t\t} else if (at.changed.has(w.relation)) {\n",
					replacement:
						"\t\t\t\t} else if (at.changed.has(w.relation) || at.relations.get(w.relation)?.exclusions.length !== 0) {\n",
					why: "An insert into a range primary key outside every unit faults as one no borrow holds, as the `range` fault did (census B11, grizzle-actor.test.ts's timekeeping Employment): the closed Slot's insert fails."
				}
			]
		}
	)
