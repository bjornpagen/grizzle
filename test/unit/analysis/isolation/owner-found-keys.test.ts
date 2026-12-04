/**
 * A write of a unit's rows whose reads bind no key of the unit borrows it at the keys a held lookup of those rows finds
 * under their family owner's unit (analysis/isolation/borrows.ts lookupSite over writtenPlaces, memberBorrows' write
 * keys): every write of a member at a group writes its owner there and borrows the owner's unit exclusively, so the
 * member rows at a group change only under that unit, and the unit keys they hold are found once it is taken.
 *
 * The box, den's seat holds (den fan.fragment.ts FanHold): Hold(root, res, n) under unit Seat(res), the member of a
 * family of Claim(root), itself under unit Root(root), or of none; one member deleting Hold at root = :root, at
 * res = :res, or at no field: 3 × 2 = 6 cases.
 *
 * Oracle: the specification. At res = :res the delete borrows Seat exclusively there. At root = :root, with the family,
 * it borrows Seat exclusively at the res of each Hold a lookup at root = :root finds under Root, which it borrows shared
 * there; without it, or at no field, it binds no key of Seat, a `key` fault.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case as PropertyCase, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { borrowInstallation, memberBorrows } from "#compiler/analysis/isolation/borrows.ts"
import {
	bindingText,
	type FieldBinding,
	type MemberFacts,
	type RelationFacts
} from "#compiler/analysis/isolation/facts.ts"
import type { Borrow, KeyField, KeyTuples } from "#compiler/core/certificate.ts"
import type { TablePrivilege } from "#compiler/core/privilege.ts"

type At = "root = :root" | "res = :res" | "no field"

interface Case {
	readonly at: At
	readonly family: boolean
}

type Feature = At | "Hold a member of Claim"

const caseGen: Gen<Case> = (s) => ({
	at: s.draw(element(["root = :root", "res = :res", "no field"] as const)),
	family: s.draw(element([false, true] as const))
})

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

const installationOf = (c: Case) => {
	const all = new Set<TablePrivilege>(["SELECT", "INSERT", "UPDATE", "DELETE"])
	return borrowInstallation(
		new Map([
			[
				"Hold",
				{
					...facts([["root", "res", "n"]]),
					families: c.family
						? [{ owner: "Claim", group: [{ field: "root", owner: "root" }], kept: [] }]
						: []
				}
			],
			["Claim", facts([["root"]])]
		]),
		[
			new Map([
				["Hold", all],
				["Claim", all]
			])
		],
		new Map([
			["Hold", { unit: "Seat", fields: [{ key: "res", field: "res" }] }],
			["Claim", { unit: "Root", fields: [{ key: "root", field: "root" }] }]
		]),
		new Map(),
		new Set(),
		new Set(),
		new Map(),
		new Map()
	)
}

const boundOf = (at: At): ReadonlyArray<FieldBinding> =>
	at === "root = :root"
		? [{ field: "root", by: { kind: "param", name: "root" } }]
		: at === "res = :res"
			? [{ field: "res", by: { kind: "param", name: "res" } }]
			: []

const memberOf = (c: Case): MemberFacts => {
	const [first, ...rest] = boundOf(c.at)
	return {
		name: "retire",
		statements: [
			{
				writes: [
					{
						relation: "Hold",
						op: "delete",
						keyedBy: "reads",
						sets: [],
						certain: false,
						carriers: [],
						from: [{ cte: undefined, read: 0 }]
					}
				],
				reads: [
					{
						relation: "Hold",
						mode: "positive",
						base: "positive",
						probes: [],
						own: false,
						columns: [],
						group: first === undefined ? undefined : { bound: [first, ...rest] }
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

const fieldText = (f: KeyField): string =>
	`${f.field}=${f.source.kind === "found" ? `found ${f.source.column}` : bindingText(f.source)}`

/** A site's keys as the comparison reads them: each tuple's fields, the tuples apart. */
const keysText = (keys: KeyTuples): string =>
	Arr.join(
		Arr.map(keys, (key) => Arr.join(Arr.map(key, fieldText), ",")),
		" | "
	)

/** A borrow as the comparison reads it: its unit, mode and each site by its kind and keys. */
const borrowText = (b: Borrow): string =>
	`${b.lock.kind === "unit" ? b.lock.unit : b.lock.relation} ${b.mode} ${Arr.join(
		Arr.map(b.keys, (k) =>
			k.kind === "bound"
				? `bound ${keysText(k.keys)}`
				: k.kind === "held"
					? `held ${k.relation}(${keysText(k.keys)}).${Arr.join(k.columns, ",")} under ${k.under.kind === "unit" ? k.under.unit : k.under.relation}`
					: k.kind
		),
		";"
	)}`

const expected = (
	c: Case
): { readonly faults: ReadonlyArray<string>; readonly borrows: ReadonlyArray<string> } =>
	c.at === "res = :res"
		? { faults: [], borrows: ["Seat exclusive bound res=:res"] }
		: c.at === "root = :root" && c.family
			? {
					faults: [],
					borrows: [
						"Root shared bound root=:root",
						"Seat exclusive held Hold(root=:root).res under Root"
					]
				}
			: { faults: ["key"], borrows: [] }

/** A delete of a unit's rows at their family owner's key borrows the unit at the keys a held lookup finds there. */
export const aWriteOfAUnitsRowsAtTheirFamilyOwnersKeyBorrowsTheUnitAtTheKeysALookupUnderTheOwnersUnitFinds =
	property.exhaust(finite(caseGen), {
		box: "Hold(root, res, n) under Seat(res), the member of Claim(root) under Root(root) or of no family; a delete of Hold at root = :root, at res = :res, or at no field",
		needs: {},
		situations: [
			"root = :root",
			"res = :res",
			"no field",
			"Hold a member of Claim"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, k: PropertyCase<Feature>) => (c: Case) =>
			Effect.sync(() => {
				k.note(c.at)
				if (c.family) {
					k.note("Hold a member of Claim")
				}
				const proof = memberBorrows(memberOf(c), installationOf(c))
				const want = expected(c)
				const text = `a delete at ${c.at}, ${c.family ? "" : "no "}family`
				assert.deepEqual(
					Arr.map(proof.faults, (f): string => f.kind),
					[...want.faults],
					`${text}: the delete's faults`
				)
				assert.deepEqual(
					Arr.map(proof.borrows, borrowText),
					[...want.borrows],
					`${text}: the delete's borrows`
				)
			}),
		oracle: {
			kind: "specification",
			name: "a family member's rows at their owner's key change only under the owner's unit, so a lookup there finds every key of their own unit the write's rows sit at"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\tconst places = at.units.has(relation) ? writtenPlaces(at, relation) : []\n",
				replacement:
					"\tconst places = at.units.has(relation) ? writtenPlaces(at, relation).slice(0, 1) : []\n",
				why: "A lookup holds a unit's rows under their own unit alone: den's fanRetire deleting a root's FanHold rows binds no key of FanSeat, a `key` fault (den slice generate at REPIN-5D22 over aa9ce7cd)."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\t\tconst bound = isNonEmpty(stated)\n\t\t\t\t? stated\n",
				replacement:
					"\t\t\tconst bound = isNonEmpty(stated) || stated.length === 0\n\t\t\t\t? stated\n",
				why: "A write whose reads bind no key of its unit finds none by a lookup: the delete at root = :root faults where the owner's unit holds its rows."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					'\t\t(p) => site.under.kind === "unit" && p.unit === site.under.unit && heldAt(site, p)\n',
				replacement: '\t\t(p) => site.under.kind === "unit" && p === at.units.get(site.relation)\n',
				why: "A held lookup's own unit read for its under: the lookup of Hold under Root borrows Root at no key, Seat's place standing for it."
			}
		]
	})
