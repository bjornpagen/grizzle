/**
 * A foreign key check finds its referenced row at a composite unit key field by field (analysis/isolation/borrows.ts
 * checkedPlace): each key field at the referencing field that references it, each other a referenced law column's
 * guard pins at a constant at that constant, so a key one of whose fields the referencing row carries and another a
 * selected target's guard pins is bound at both. Before, the check's place was carried whole from the referencing
 * fields (referencingPlace) or pinned whole by the guards (pinnedSites), each all or nothing, so a selected target
 * keyed by a carried field and a pinned one bound neither and faulted `check` (borrows.4 finding 3).
 *
 * The box: Rota keyed (org, series) in the unit Site at (org, series), Visit keyed (id) in the unit Id at id, every
 * privilege granted on both; one member: an update of Visit found by its read at id = :i, assigning org the parameter
 * :s and, where its key carries series too, series the parameter :t. Visit's foreign key into Rota is from org into a
 * law column __t generated from Rota's org under the guard series = 'test' (`carried and pinned`), from (org, series)
 * into (org, series) (`both carried`), or from org into Rota's org alone, whose series nothing binds (`one carried,
 * one free`): 3 cases.
 *
 * Oracle: the specification. Every case borrows Id exclusively at :i; the carried-and-pinned key borrows Site shared at
 * org = :s, series = 'test'; the wholly carried one at org = :s, series = :t; each faults nothing; the key whose series
 * nothing binds borrows no Site and faults `check`.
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
	type MemberFacts,
	type Reference,
	type RelationFacts
} from "#compiler/analysis/isolation/facts.ts"
import type { Borrow, BorrowFault } from "#compiler/core/certificate.ts"
import type { TablePrivilege } from "#compiler/core/privilege.ts"
import { types } from "#compiler/sql/build.ts"

type Key = "carried and pinned" | "both carried" | "one carried, one free"

const keys = [
	"carried and pinned",
	"both carried",
	"one carried, one free"
] as const satisfies ReadonlyArray<Key>

const base = {
	triggerLaws: [],
	exclusions: [],
	countedGroups: [],
	families: [],
	containments: [],
	inserts: { kind: "repeatable" },
	upkept: []
} as const

const referenceOf = (k: Key): Reference => {
	switch (k) {
		case "carried and pinned":
			return { relation: "Rota", pairs: [{ from: "org", to: "__t" }], checked: "immediate" }
		case "both carried":
			return {
				relation: "Rota",
				pairs: [
					{ from: "org", to: "org" },
					{ from: "series", to: "series" }
				],
				checked: "immediate"
			}
		case "one carried, one free":
			return { relation: "Rota", pairs: [{ from: "org", to: "org" }], checked: "immediate" }
	}
}

const relations = (k: Key): ReadonlyMap<string, RelationFacts> =>
	new Map<string, RelationFacts>([
		[
			"Rota",
			{
				...base,
				keys: [["org", "series"], ["__t"]],
				primary: ["org", "series"],
				generated:
					k === "carried and pinned"
						? [
								{
									column: "__t",
									field: "org",
									reads: ["org", "series"],
									pins: [
										{
											field: "series",
											constant: {
												kind: "constant",
												spelled: "'test'",
												value: { kind: "text", value: "test" },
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
				generated: [],
				references: [referenceOf(k)]
			}
		]
	])

const all: ReadonlySet<TablePrivilege> = new Set<TablePrivilege>([
	"SELECT",
	"INSERT",
	"UPDATE",
	"DELETE"
])

const installationOf = (k: Key) =>
	borrowInstallation(
		relations(k),
		[
			new Map([
				["Rota", all],
				["Visit", all]
			])
		],
		new Map([
			[
				"Rota",
				{
					unit: "Site",
					fields: [
						{ key: "org", field: "org" },
						{ key: "series", field: "series" }
					]
				}
			],
			["Visit", { unit: "Id", fields: [{ key: "id", field: "id" }] }]
		]),
		new Map(),
		new Set(),
		new Set(),
		new Map(),
		new Map()
	)

const setsOf = (k: Key): ReadonlyArray<FieldAssigned> => [
	{ field: "org", by: { kind: "bound", binding: { kind: "param", name: "s" } } },
	...(k === "both carried"
		? [
				{
					field: "series",
					by: { kind: "bound", binding: { kind: "param", name: "t" } }
				} satisfies FieldAssigned
			]
		: [])
]

const memberOf = (k: Key): MemberFacts => ({
	name: "m",
	statements: [
		{
			writes: [
				{
					relation: "Visit",
					op: "update",
					keyedBy: "reads",
					joined: [[{ kind: "read", at: { cte: undefined, read: 0 } }]],
					sets: setsOf(k),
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
					group: { bound: [{ field: "id", by: { kind: "param", name: "i" } }] }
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
	k: Key
): {
	readonly faults: ReadonlyArray<BorrowFault["kind"]>
	readonly borrows: ReadonlyArray<string>
} => {
	switch (k) {
		case "carried and pinned":
			return {
				faults: [],
				borrows: ["Id exclusive id=:i", "Site shared org=:s,series=constant 'test'"]
			}
		case "both carried":
			return { faults: [], borrows: ["Id exclusive id=:i", "Site shared org=:s,series=:t"] }
		case "one carried, one free":
			return { faults: ["check"], borrows: ["Id exclusive id=:i"] }
	}
}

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

/** A foreign key check finds its referenced row at a composite unit key field by field, carried or pinned. */
export const aForeignKeyCheckFindsItsReferencedRowAtACompositeKeyFieldByFieldCarriedOrPinned =
	property.exhaust(
		finite((s) => s.draw(element(keys))),
		{
			box: "Rota(org, series) in Site, Visit(id) in Id; an update of Visit found at id = :i assigning org :s (and series :t where its key carries series), Visit's foreign key into Rota's law column __t over org under series = 'test', into (org, series), or into org alone",
			needs: {},
			situations: [
				"carried and pinned",
				"both carried",
				"one carried, one free"
			] satisfies ReadonlyArray<Reached<Key>>,
			check: (_, c: PropertyCase<Key>) => (k: Key) =>
				Effect.sync(() => {
					c.note(k)
					const proof = memberBorrows(memberOf(k), installationOf(k))
					const expected = expectedOf(k)
					assert.deepEqual(
						Arr.map(proof.faults, (f) => f.kind),
						[...expected.faults],
						`${k}: the member's faults`
					)
					assertThat(
						Arr.map(proof.borrows, borrowText),
						multisetOf([...expected.borrows]),
						`${k}: the member's borrows`
					)
				}),
			oracle: {
				kind: "specification",
				name: "the check borrows the referenced unit at each key field, the referencing field's binding or a guard's pinned constant; a key field neither binds faults `check`"
			},
			kept: [],
			kills: [
				{
					file: "packages/engine/src/analysis/isolation/borrows.ts",
					original: '\t\t\treturn { kind: "carried", key: f.key, field: pair.from }\n',
					replacement: "\t\t\treturn undefined\n",
					why: "A key field a referencing field carries binds nothing, as when the check's place was pinned whole or not at all: the carried-and-pinned key and the wholly carried one fault `check`."
				}
			]
		}
	)
