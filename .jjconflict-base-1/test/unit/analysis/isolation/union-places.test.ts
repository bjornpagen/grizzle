/**
 * A field's values reach a UNION's column at every place a chain of its class reaches it, and the borrow rules take each
 * column once, at its first place, apart from the fields its chain passed, field by field (analysis/isolation/borrows.ts
 * fieldAts, Apart, chosenAts and keyValues by UnionAt `column`). A class of a stored field and a UNION's column
 * (facts.ts ReadBinding `class`) reaches the UNION twice: once through the stored field's read, whose own field is bound
 * to it, and once as itself.
 *
 * Before, a chain stood apart from the reads it passed whole, so the UNION's first place, reached through Pair's f1,
 * could not reach Pair's f2, which an arm of it is; and the places of one UNION's rows were taken once, by their rows, so
 * a second column of those rows was dropped where the first held nothing. Either way the key was unbound, and the
 * Assignment delete faulted `key` at Learner where every arm binds it.
 *
 * The box: Pair(id, f1, f2), which no role writes, keyed by id, which no read binds; Assignment (child, number) under
 * Learner(child), deleted at number = :number and the child its class holds:
 * - field by field: Pair's f1 bound to U, whose arms are Pair's f2 and :b, Pair's f2 to :a, and the child to the class
 *   of Pair's f1 and U;
 * - by column: Pair's f bound to U's first column, whose arms are an own column and :b, and the child to the class of
 *   Pair's f and U's second column, whose arms are :a and :d.
 *
 * Oracle: the specification: every arm of a UNION's column a field holds binds the key, so the delete borrows Learner
 * exclusively at each arm's value and faults nowhere.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case as PropertyCase, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { borrowInstallation, memberBorrows } from "#compiler/analysis/isolation/borrows.ts"
import type {
	FieldBinding,
	MemberFacts,
	ReadBinding,
	RelationFacts,
	UnionBinding
} from "#compiler/analysis/isolation/facts.ts"
import type { Borrow } from "#compiler/core/certificate.ts"
import type { TablePrivilege } from "#compiler/core/privilege.ts"

/** Whether the UNION's arm is a field of Pair's row (`field by field`) or the UNION has two columns (`by column`). */
type Shape = "field by field" | "by column"

const shapeGen: Gen<Shape> = (source) =>
	source.draw(element(["field by field", "by column"] as const))

const facts = (keys: ReadonlyArray<ReadonlyArray<string>>): RelationFacts => ({
	triggerLaws: [],
	keys,
	primary: keys[0] ?? [],
	exclusions: [],
	generated: [],
	countedGroups: [],
	families: [],
	references: [],
	inserts: { kind: "repeatable" },
	containments: [],
	upkept: []
})

const learner = { unit: "Learner", fields: [{ key: "child", field: "child" }] } as const

const installation = borrowInstallation(
	new Map([
		["Pair", facts([["id"]])],
		["Assignment", facts([["child", "number"]])]
	]),
	[
		new Map<string, ReadonlySet<TablePrivilege>>([
			["Pair", new Set(["SELECT"])],
			["Assignment", new Set(["SELECT", "INSERT", "UPDATE", "DELETE"])]
		])
	],
	new Map([["Assignment", learner]]),
	new Map(),
	new Set(),
	new Set(),
	new Map(),
	new Map()
)

const param = (name: string): ReadBinding => ({ kind: "param", name })

/** A column of the UNION whose rows are the statement's first, its arms `arms`. */
const columnOf = (one: ReadBinding, two: ReadBinding): UnionBinding => ({
	kind: "union",
	rows: { uses: [], union: 0 },
	arms: [one, two]
})

/** Pair's read's bindings and the class the Assignment's child is bound to, for each shape. */
const pairAndChild = (
	shape: Shape
): { readonly pair: ReadonlyArray<FieldBinding>; readonly child: ReadBinding } => {
	switch (shape) {
		case "field by field": {
			const u = columnOf({ kind: "stored", at: { uses: [], read: 0, field: "f2" } }, param("b"))
			return {
				pair: [
					{ field: "f1", by: u },
					{ field: "f2", by: param("a") }
				],
				child: {
					kind: "class",
					members: [{ kind: "stored", at: { uses: [], read: 0, field: "f1" } }, u]
				}
			}
		}
		case "by column":
			return {
				pair: [
					{
						field: "f",
						by: columnOf({ kind: "own", alias: "o", column: "x", rows: "many" }, param("b"))
					}
				],
				child: {
					kind: "class",
					members: [
						{ kind: "stored", at: { uses: [], read: 0, field: "f" } },
						columnOf(param("a"), param("d"))
					]
				}
			}
	}
}

const memberOf = (shape: Shape): MemberFacts => {
	const { pair, child } = pairAndChild(shape)
	return {
		name: "release",
		statements: [
			{
				writes: [
					{
						relation: "Assignment",
						op: "delete",
						keyedBy: "reads",
						sets: [],
						certain: false,
						joined: [[{ kind: "read", at: { cte: "statement", read: 1 } }]]
					}
				],
				reads: [
					{
						relation: "Pair",
						mode: "positive",
						base: "positive",
						probes: [],
						columns: [],
						bound: pair
					},
					{
						relation: "Assignment",
						mode: "positive",
						base: "positive",
						probes: [],
						columns: [],
						bound: [
							{ field: "child", by: child },
							{ field: "number", by: param("number") }
						]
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
}

/** A borrow as the comparison reads it: its unit, its mode and each site's kind. */
const borrowText = (b: Borrow): string =>
	`${b.lock.kind === "unit" ? b.lock.unit : b.lock.relation} ${b.mode} ${Arr.join(
		Arr.map(b.keys, (k) => k.kind),
		";"
	)}`

export const aClassReachesEveryColumnOfAUnionAtItsFirstPlaceApartFromTheFieldsItsChainPassed =
	property.exhaust(finite(shapeGen), {
		box: "Pair(id, f1, f2) no role writes, keyed by an unbound id; Assignment (child, number) under Learner deleted at the class of a Pair field and a UNION's column: the UNION's arm Pair's other field, or a second column of the UNION's rows",
		needs: {},
		situations: ["field by field", "by column"] satisfies ReadonlyArray<Reached<Shape>>,
		check: (_, k: PropertyCase<Shape>) => (shape: Shape) =>
			Effect.sync(() => {
				k.note(shape)
				const proof = memberBorrows(memberOf(shape), installation)
				assert.deepEqual(
					Arr.map(proof.faults, (f) => `${f.kind} ${f.relation}`),
					[],
					`${shape}: the delete faults nowhere`
				)
				assert.deepEqual(
					Arr.map(proof.borrows, borrowText),
					["Learner exclusive bound;bound"],
					`${shape}: the delete borrows Learner exclusively at each arm's value`
				)
			}),
		oracle: {
			kind: "specification",
			name: "every arm of a UNION's column a field holds binds its key, so the delete borrows its unit at each arm's value"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: '\treturn fields === "whole" || fields?.has(field) === true\n',
				replacement: "\treturn fields !== undefined\n",
				why: "A chain stands apart from the reads it passed whole, as before: the UNION's first place, through Pair's f1, cannot reach Pair's f2, its arm, and the child is unbound; the property fails field by field."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "const placeOf = (u: UnionAt): string => JSON.stringify([u.rows, u.column])\n",
				replacement: "const placeOf = (u: UnionAt): string => JSON.stringify([u.rows])\n",
				why: "The places of one UNION's rows are taken once by their rows, as before: the second column, whose arms bind the child, is dropped where the first's own arm holds nothing; the property fails by column."
			}
		]
	})
