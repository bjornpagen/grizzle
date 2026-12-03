/**
 * An UPDATE of a family member's rows that sets only columns the family keeps (facts.ts FamilyGroup `kept`: its
 * successor, a counted index, drawn running values) borrows the owner's unit exclusively at the group its rows lie in,
 * and no key of the member's own unit (analysis/isolation/borrows.ts keptWrites, findsKeptRows); and the extraction
 * reads a column an UPDATE assigns the row's own value, a generation anchor's `SET c = c`, as one it sets nothing in
 * (program/isolation/extract.ts keeps, WriteFact `sets`).
 *
 * An append re-points the member its new members follow, SET __next = …, at the group a lookup finds it in. Where the
 * member's own unit is the owner's (one unit over `id` holding Shelf(id) and Book(id, shelf), as test/support/open.ts
 * opens relations keyed by one field of one type), that lookup is read under the very unit the write would then take at
 * the member's id, an order no call keeps, and every insert of a Book was refused `key` at the unit (census B2: the live
 * slot-wait and source boxes' `book` under id_integer, fresh-groups' and preview's members under
 * `id_domain Id over uuid`).
 *
 * The box: Book(id, shelf) a member of Shelf(id), keeping __next; Shelf and Book under one unit Entity(id), or Shelf
 * under Root(id) and Book under Seat(id); one member updating Book, its target read at the id a lookup of Book at
 * shelf = :shelf finds, as an append's re-pointing reads it, setting __next alone or __next and shelf: 2 × 2 = 4 cases;
 * and the extraction of UPDATE app.w AS t SET c_a = $1, c_b = t.c_b, and the same with c_b = $2: 2 cases.
 *
 * Oracle: the specification. Setting __next alone borrows the owner's unit exclusively at id = :shelf, whatever the
 * units, its reads needing nothing of their own. Setting __next and shelf sets a field: under two units it borrows Seat
 * at the ids a held lookup under Root finds, Root shared at :shelf; under one unit the lookup is read under Entity
 * itself, a `key` fault, its read of Book at the group borrowing Entity shared there. The extraction's update sets a
 * alone where c_b is assigned itself, a and b where it is assigned a parameter.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { boolean, element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case as PropertyCase, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { borrowInstallation, memberBorrows } from "#compiler/analysis/isolation/borrows.ts"
import {
	bindingText,
	type MemberFacts,
	type RelationFacts
} from "#compiler/analysis/isolation/facts.ts"
import type { Borrow, KeyField } from "#compiler/core/certificate.ts"
import type { TablePrivilege } from "#compiler/core/privilege.ts"
import { memberFacts } from "#compiler/program/isolation/extract.ts"
import type { Update } from "#compiler/sql/ast.ts"
import { col, param, types } from "#compiler/sql/build.ts"
import { assignments, ungenerated } from "#compiler/sql/generation.ts"
import { NAMES, TABLES } from "#test/unit/program/isolation/extract.fixtures.ts"

type Units = "one unit" | "two units"
type Sets = "__next" | "__next, shelf"

interface Case {
	readonly units: Units
	readonly sets: Sets
}

const caseGen: Gen<Case> = (s) => ({
	units: s.draw(element(["one unit", "two units"] as const)),
	sets: s.draw(element(["__next", "__next, shelf"] as const))
})

const facts = (keys: ReadonlyArray<ReadonlyArray<string>>): RelationFacts => ({
	triggerLaws: [],
	keys,
	primary: keys[0] ?? [],
	containments: [],
	exclusions: [],
	generated: [],
	countedGroups: [],
	families: [],
	references: [],
	inserts: { kind: "repeatable" },
	upkept: []
})

const installationOf = (c: Case) => {
	const all = new Set<TablePrivilege>(["SELECT", "INSERT", "UPDATE", "DELETE"])
	const [book, shelf] = c.units === "one unit" ? ["Entity", "Entity"] : ["Seat", "Root"]
	return borrowInstallation(
		new Map([
			[
				"Book",
				{
					...facts([["id"]]),
					families: [{ owner: "Shelf", group: [{ field: "shelf", owner: "id" }], kept: ["__next"] }]
				}
			],
			["Shelf", facts([["id"]])]
		]),
		[
			new Map([
				["Book", all],
				["Shelf", all]
			])
		],
		new Map([
			["Book", { unit: book, fields: [{ key: "id", field: "id" }] }],
			["Shelf", { unit: shelf, fields: [{ key: "id", field: "id" }] }]
		]),
		new Map(),
		new Set(),
		new Set(),
		new Map(),
		new Map()
	)
}

const memberOf = (c: Case): MemberFacts => ({
	name: "append",
	statements: [
		{
			writes: [
				{
					relation: "Book",
					op: "update",
					sets: Arr.map(c.sets === "__next" ? ["__next"] : ["__next", "shelf"], (field) => ({
						field,
						by: { kind: "unbound" }
					})),
					keyedBy: "reads",
					carriers: [],
					from: [
						{ cte: undefined, read: 0 },
						{ cte: undefined, read: 1 }
					]
				}
			],
			reads: [
				{
					relation: "Book",
					mode: "positive",
					base: "positive",
					probes: [],
					own: false,
					columns: [],
					group: { bound: [{ field: "shelf", by: { kind: "param", name: "shelf" } }] }
				},
				{
					relation: "Book",
					mode: "positive",
					base: "positive",
					probes: [],
					own: false,
					columns: [],
					group: {
						bound: [
							{ field: "id", by: { kind: "stored", at: [{ uses: [], read: 0, field: "id" }] } }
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
})

const fieldText = (f: KeyField): string =>
	`${f.field}=${f.source.kind === "found" ? `found ${f.source.column}` : bindingText(f.source)}`

/** A borrow as the comparison reads it: its unit, mode and each site by its kind and key. */
const borrowText = (b: Borrow): string =>
	`${b.lock.kind === "unit" ? b.lock.unit : b.lock.relation} ${b.mode} ${Arr.join(
		Arr.map(b.keys, (k) =>
			k.kind === "bound"
				? `bound ${Arr.join(Arr.map(k.fields, fieldText), ",")}`
				: k.kind === "held"
					? `held ${k.relation}(${Arr.join(Arr.map(k.key, fieldText), ",")}).${Arr.join(k.columns, ",")} under ${k.under.kind === "unit" ? k.under.unit : k.under.relation}`
					: k.kind
		),
		";"
	)}`

const expected = (
	c: Case
): { readonly faults: ReadonlyArray<string>; readonly borrows: ReadonlyArray<string> } =>
	c.sets === "__next"
		? {
				faults: [],
				borrows: [`${c.units === "one unit" ? "Entity" : "Root"} exclusive bound id=:shelf`]
			}
		: c.units === "two units"
			? {
					faults: [],
					borrows: [
						"Root shared bound id=:shelf",
						"Seat exclusive held Book(shelf=:shelf).id under Root"
					]
				}
			: { faults: ["key"], borrows: ["Entity shared bound id=:shelf"] }

/** An update of a member's kept columns alone borrows its owner's unit at the group, never the member's own unit. */
export const anUpdateOfTheColumnsAFamilyKeepsBorrowsItsOwnersUnitAtTheGroupAndNoKeyOfTheMembersOwnUnit =
	property.exhaust(finite(caseGen), {
		box: "Book(id, shelf) a member of Shelf(id) keeping __next, both under Entity(id) or under Seat(id) and Root(id); an update of Book at shelf = :shelf setting __next, or __next and shelf",
		needs: {},
		situations: ["one unit", "two units", "__next", "__next, shelf"] satisfies ReadonlyArray<
			Reached<Units | Sets>
		>,
		check: (_, k: PropertyCase<Units | Sets>) => (c: Case) =>
			Effect.sync(() => {
				k.note(c.units)
				k.note(c.sets)
				const proof = memberBorrows(memberOf(c), installationOf(c))
				const want = expected(c)
				const text = `SET ${c.sets} under ${c.units}`
				assert.deepEqual(
					Arr.map(proof.faults, (f): string => f.kind),
					[...want.faults],
					`${text}: the update's faults`
				)
				assert.deepEqual(
					Arr.map(proof.borrows, borrowText),
					[...want.borrows],
					`${text}: the update's borrows`
				)
			}),
		oracle: {
			kind: "specification",
			name: "the columns a family keeps are read only by the family at a group and written only under its owner's unit there, so a write of them alone needs that unit and none of the member's own"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: '\tif (w.op !== "update" || !isNonEmpty(w.sets)) {\n',
				replacement: '\tif (w.op !== "update" || isNonEmpty(w.sets)) {\n',
				why: "No write keeps to its family's columns: an append's re-pointing of the member it follows, under a unit its owner shares, is a `key` fault, and every Book insert of the live slot-wait box was refused (census B2)."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					"\treturn w.sets.every((set) => kept.some((k) => k.sets.includes(set))) ? kept : []\n",
				replacement:
					"\treturn w.sets.some((set) => kept.some((k) => k.sets.includes(set))) ? kept : []\n",
				why: "An update changing a field beside a kept column borrows the owner's unit alone, so a reader holding the member's own unit at its id sees its field change."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\tisNonEmpty(fed) &&\n",
				replacement: "\t\tisNonEmpty(fed) && fed.length === 0 &&\n",
				why: "The target read of an append's re-pointing, at the id its lookup at the group finds, reads under the unit it keys where the owner's is its own: a `key` fault at Book, as the live slot-wait box's book insert was refused after the write alone was judged by its family (lane TYPE-UNITS)."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\t\t\t\t\t\t\t\ts.writes.some((o) => o.relation === family.owner)\n",
				replacement: "\t\t\t\t\t\t\t\t\ts.writes.length >= 0\n",
				why: "A write of a member's rows at keys a lookup under its owner's unit finds is held there whatever it writes, not only in an edit of its family: setting shelf, a field of Book, under one unit borrows Entity at :shelf alone, so a reader holding Book's own unit at its id sees the field change."
			}
		]
	})

/** UPDATE app.w AS t SET c_a = $1, c_b = <t.c_b or $2>: c_b assigned itself or a parameter. */
const updating = (itself: boolean): Update => ({
	kind: "update",
	with: undefined,
	table: TABLES.W,
	alias: "t",
	set: assignments(ungenerated, "t", [
		{ column: "c_a", value: param(1, types.integer) },
		{ column: "c_b", value: itself ? col("t", "c_b") : param(2, types.integer) }
	]),
	from: [],
	where: undefined,
	returning: [],
	region: { kind: "rows", of: "the update's rows" }
})

/** An UPDATE sets nothing in a column it assigns the row's own value. */
export const anUpdateSetsNothingInAColumnItAssignsTheRowsOwnValue = property.exhaust(
	finite(boolean),
	{
		box: "UPDATE app.w AS t SET c_a = $1, c_b = t.c_b | $2",
		needs: {},
		situations: [],
		check: () => (itself: boolean) =>
			Effect.sync(() => {
				const facts = memberFacts("member", [updating(itself)], NAMES, (_s, n) => ({
					kind: "param",
					name: `p${n}`
				}))
				const [write] = facts.statements[0].writes
				assert.deepEqual(
					Arr.map(write?.sets ?? [], (set) => set.field),
					itself ? ["a"] : ["a", "b"],
					`c_b assigned ${itself ? "itself" : "$2"}: the fields the update sets`
				)
			}),
		oracle: {
			kind: "specification",
			name: "a column assigned its own value keeps it"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original:
					'\ta.value.kind === "column" && a.value.table === target && a.value.column === a.column\n',
				replacement: "\tfalse\n",
				why: "A generation anchor's SET c = c counts as a set: an append's re-pointing, which assigns the counted index itself, sets a column its family keeps only by its index, and sets the anchor of a family with none, so a table with stored generated columns would keep no re-pointing to its family."
			}
		]
	}
)
