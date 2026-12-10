/**
 * A foreign key check of a row an update writes reads the referenced row at the values the update assigns
 * (analysis/isolation/borrows.ts writtenRow over WriteFact `sets`): a field the update assigns holds its assigned
 * value, whatever the row it found held there, so the call borrows the referenced row's changed unit shared at the key
 * the assigned value binds, and a law column generated from an assigned field holds no value the found row's read bound
 * it to. A referenced law column generated from the target's unit field, a selected target's key, holds that field
 * where the check finds its row (carryReference). Before, the check read the found row's bindings alone, and
 * referenced a selected target's law column at no unit field, and the put and the insert of a range coverage's Visit,
 * which assign its site from the input, faulted `check` at Rota's unit
 * (test/schedules/laws/races-range-coverage.test.ts, census B13). A referenced law column generated from another field,
 * under a guard that pins the target's unit field at a constant, finds its row at that constant (checkedPlace), where
 * the written row binds no key: before, drawn-types' number issued to a selected series faulted `check`
 * (test/pg/write/drawn-types).
 *
 * The box: Rota keyed (site) in the unit Site at site and Visit keyed (id) in the unit Id at id, every privilege granted
 * on both, Visit's foreign key into Rota from its site, or from a law column __g generated from its site; one member:
 * an update of Visit found by its read at id = :i, assigning site the parameter :s, a value bound to nothing, or
 * nothing, or, under the law column's foreign key, its read binding __g to :old too and the update assigning site a
 * value bound to nothing, or, under a foreign key into Rota's law column __r generated from its site, assigning site
 * :s, or, under one into Rota's law column __n generated from a field n under a guard site = 'north', assigning site a
 * value bound to nothing: 6 cases.
 *
 * Oracle: the specification. Every case borrows Id exclusively at :i; the parameter's, into Rota's site or its law
 * column, borrow Site shared at :s and fault nothing; the update assigning nothing leaves the found row's site, which
 * its read at id = :i, a point lookup of Visit held under Id, finds, so it borrows Site shared at the found site and
 * faults nothing; the pinned law column's borrows Site shared at 'north', the one site a row it references holds, and
 * faults nothing; the others bind no key of Site at the written row's referencing field, a `check` fault.
 *
 * Features: each case.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import { type Case as PropertyCase, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	borrowInstallation,
	memberBorrows,
	keyValueText
} from "#compiler/analysis/isolation/borrows.ts"
import {
	type FieldAssigned,
	type FieldBinding,
	type MemberFacts,
	type RelationFacts
} from "#compiler/analysis/isolation/facts.ts"
import type { Borrow, BorrowFault } from "#compiler/core/certificate.ts"
import type { TablePrivilege } from "#compiler/core/privilege.ts"
import { types } from "#compiler/sql/build.ts"

type Assigned =
	| "site assigned a parameter"
	| "site assigned a value bound to nothing"
	| "site not assigned"
	| "a law column the read bound, its field assigned"
	| "site assigned a parameter, into the target's law column"
	| "site assigned a value bound to nothing, into a law column its guard pins at a site"

const base = {
	triggerLaws: [],
	exclusions: [],
	countedGroups: [],
	families: [],
	containments: [],
	inserts: { kind: "repeatable" },
	upkept: []
} as const

const relations = (a: Assigned): ReadonlyMap<string, RelationFacts> => {
	const law = a === "a law column the read bound, its field assigned"
	const target = a === "site assigned a parameter, into the target's law column"
	const pinned =
		a === "site assigned a value bound to nothing, into a law column its guard pins at a site"
	return new Map<string, RelationFacts>([
		[
			"Rota",
			{
				...base,
				keys: [["site"]],
				primary: ["site"],
				generated: target
					? [{ column: "__r", field: "site", reads: ["site"], pins: [], pinned: false }]
					: pinned
						? [
								{
									column: "__n",
									field: "n",
									reads: ["n", "site"],
									pins: [
										{
											field: "site",
											constant: {
												kind: "constant",
												spelled: "'north'",
												value: { kind: "text", value: "north" },
												type: types.text
											}
										}
									],
									pinned: true
								}
							]
						: [],
				references: []
			}
		],
		[
			"Visit",
			{
				...base,
				keys: [["id"]],
				primary: ["id"],
				generated: law
					? [{ column: "__g", field: "site", reads: ["site"], pins: [], pinned: false }]
					: [],
				references: [
					{
						relation: "Rota",
						pairs: [{ from: law ? "__g" : "site", to: target ? "__r" : pinned ? "__n" : "site" }],
						checked: "immediate"
					}
				]
			}
		]
	])
}

const all: ReadonlySet<TablePrivilege> = new Set<TablePrivilege>([
	"SELECT",
	"INSERT",
	"UPDATE",
	"DELETE"
])

const installationOf = (a: Assigned) =>
	borrowInstallation(
		relations(a),
		[
			new Map([
				["Rota", all],
				["Visit", all]
			])
		],
		new Map([
			["Rota", { unit: "Site", fields: [{ key: "site", field: "site" }] }],
			["Visit", { unit: "Id", fields: [{ key: "id", field: "id" }] }]
		]),
		new Map(),
		new Set(),
		new Set(),
		new Map(),
		new Map()
	)

const setsOf = (a: Assigned): ReadonlyArray<FieldAssigned> => {
	switch (a) {
		case "site assigned a parameter":
		case "site assigned a parameter, into the target's law column":
			return [{ field: "site", by: { kind: "bound", binding: { kind: "param", name: "s" } } }]
		case "site assigned a value bound to nothing":
		case "a law column the read bound, its field assigned":
		case "site assigned a value bound to nothing, into a law column its guard pins at a site":
			return [{ field: "site", by: { kind: "unbound" } }]
		case "site not assigned":
			return []
	}
}

/** The fields the update's read of Visit binds: id = :i, and __g = :old under the law column's foreign key. */
const boundOf = (a: Assigned): readonly [FieldBinding, ...Array<FieldBinding>] => {
	const id: FieldBinding = { field: "id", by: { kind: "param", name: "i" } }
	return a === "a law column the read bound, its field assigned"
		? [{ field: "__g", by: { kind: "param", name: "old" } }, id]
		: [id]
}

const memberOf = (a: Assigned): MemberFacts => ({
	name: "m",
	statements: [
		{
			writes: [
				{
					relation: "Visit",
					op: "update",
					keyedBy: "reads",
					joined: [[{ kind: "read", at: { cte: undefined, read: 0 } }]],
					sets: setsOf(a),
					certain: false
				}
			],
			reads: [
				{
					relation: "Visit",
					mode: "positive",
					base: "positive",
					probes: [],
					columns: [],
					group: { bound: boundOf(a) }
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

const expectedOf = (
	a: Assigned
): {
	readonly faults: ReadonlyArray<BorrowFault["kind"]>
	readonly borrows: ReadonlyArray<string>
} =>
	a === "site assigned a parameter" ||
	a === "site assigned a parameter, into the target's law column"
		? { faults: [], borrows: ["Id exclusive id=:i", "Site shared site=:s"] }
		: a === "site not assigned"
			? { faults: [], borrows: ["Id exclusive id=:i", "Site shared held"] }
			: a === "site assigned a value bound to nothing, into a law column its guard pins at a site"
				? { faults: [], borrows: ["Id exclusive id=:i", "Site shared site=constant 'north'"] }
				: { faults: ["check"], borrows: ["Id exclusive id=:i"] }

/** A borrow as the comparison reads it: its unit, its mode and each bound site's keys' fields with what binds them. */
const borrowText = (b: Borrow): string =>
	`${b.lock.kind === "unit" ? b.lock.unit : b.lock.kind} ${b.mode} ${Arr.join(
		Arr.map(b.keys, (k) =>
			k.kind === "bound"
				? Arr.join(
						Arr.map(k.keys, (key) =>
							Arr.join(
								Arr.map(key, (f) =>
									f.source.kind === "found"
										? `${f.field}=found`
										: `${f.field}=${keyValueText(f.source)}`
								),
								","
							)
						),
						" | "
					)
				: k.kind
		),
		";"
	)}`

/** A foreign key check of an updated row reads the referenced row at the values the update assigns. */
export const aForeignKeyCheckOfAnUpdatedRowReadsTheReferencedRowAtTheValuesTheUpdateAssigns =
	property.exhaust(
		finite((s) =>
			s.draw(
				element([
					"site assigned a parameter",
					"site assigned a value bound to nothing",
					"site not assigned",
					"a law column the read bound, its field assigned",
					"site assigned a parameter, into the target's law column",
					"site assigned a value bound to nothing, into a law column its guard pins at a site"
				] as const)
			)
		),
		{
			box: "Rota(site) in Site, Visit(id) in Id, Visit's foreign key into Rota from site or from a law column __g over site; an update of Visit found at id = :i assigning site :s, a value bound to nothing, or nothing, or under __g's key its read binding __g to :old and site assigned a value bound to nothing, or into Rota's law column __r over site assigning :s, or into Rota's law column __n over n under site = 'north' assigning site a value bound to nothing",
			needs: {},
			situations: [
				"site assigned a parameter",
				"site assigned a value bound to nothing",
				"site not assigned",
				"a law column the read bound, its field assigned",
				"site assigned a parameter, into the target's law column",
				"site assigned a value bound to nothing, into a law column its guard pins at a site"
			] satisfies ReadonlyArray<Reached<Assigned>>,
			check: (_, k: PropertyCase<Assigned>) => (a: Assigned) =>
				Effect.sync(() => {
					k.note(a)
					const proof = memberBorrows(memberOf(a), installationOf(a))
					const expected = expectedOf(a)
					assert.deepEqual(
						Arr.map(proof.faults, (f) => f.kind),
						[...expected.faults],
						`${a}: the member's faults`
					)
					assertThat(
						Arr.map(proof.borrows, borrowText),
						multisetOf([...expected.borrows]),
						`${a}: the member's borrows`
					)
				}),
			oracle: {
				kind: "specification",
				name: "the check of an updated row borrows the referenced unit at the key its assigned values bind, a field not assigned at the found row's; a law column whose guard pins the unit field at its constant; a field assigned nothing bound and a law column over an assigned field bind none"
			},
			kept: [],
			kills: [
				{
					file: "packages/engine/src/analysis/isolation/borrows.ts",
					original: "\t\t\tto: to?.get(p.to)?.field ?? p.to\n",
					replacement: "\t\t\tto: p.to\n",
					why: "A foreign key into a selected target's law column references no unit field of the target: the insert of a range coverage's Visit into its open rota (census B13) and the law column's case fault `check`."
				},
				{
					file: "packages/engine/src/analysis/isolation/borrows.ts",
					original:
						"\t\t\tconst row = writtenRow(\n\t\t\t\tat,\n\t\t\t\t{ kind: made.kind, sets: [...made.sets, ...pinned] },\n\t\t\t\tsiteOf(member, p),\n\t\t\t\theldBy(through)\n\t\t\t)\n",
					replacement: "\t\t\tconst row = siteOf(member, p)\n",
					why: "The check reads the found row's bindings alone, as before (census B13, the put of Visit assigning its site from the input): the assigned parameter's case faults `check`."
				},
				{
					file: "packages/engine/src/analysis/isolation/borrows.ts",
					original: "\t\t\tg.reads.some((f) => setFields.has(f)) ? [g.column] : []\n",
					replacement: "\t\t\t[]\n",
					why: "A law column generated from an assigned field keeps the value the found row's read bound it to: the check borrows Site at the stale :old, a key the written row no longer references, and faults nothing."
				},
				{
					file: "packages/engine/src/analysis/isolation/borrows.ts",
					original: "\t\tconst pin = r.pins.get(f.field)\n",
					replacement: '\t\tconst pin = r.pins.get("")\n',
					why: "A selected target's law column its guard pins at a site finds its row at no key the written row binds, as before (drawn-types' number issued to a series selected at 'test'): the pinned case faults `check`."
				}
			]
		}
	)
