/**
 * A read at a law column generated from a field binds that field (analysis/isolation/borrows.ts fieldBinding): a
 * selected key's column, `CASE WHEN φ THEN f END` (analysis/isolation/facts.ts GeneratedLawColumn), holds the row's f
 * wherever it holds a value, so a read binding it to a value that is never NULL reads rows at that f alone, and binds
 * the unit key f holds.
 *
 * The box: Attr, keyed (package, path) under the unit Package at its field package, with a law column `__package_sel`
 * generated from package; one member inserting Attr, its arbitration binding `__package_sel` and path, and package
 * itself or not, each by a parameter, an input's field, a proposed row's column or a column of an own source of many
 * rows: 8 cases.
 *
 * Oracle: the specification. Where the read binds package itself, the write borrows Package there; else where it binds
 * the generated column to a parameter or an input's field, a value the call holds and never NULL, it borrows Package at
 * that value, no fault; a proposed row's column or an own source's column, which may hold NULL where φ fails, binds no
 * unit key, a `key` fault.
 *
 * Features: each binding of the generated column, with package bound and not.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case as PropertyCase, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	borrowInstallation,
	memberBorrows,
	keyValueText
} from "#compiler/analysis/isolation/borrows.ts"
import {
	type ReadBinding,
	bindingText,
	type MemberFacts,
	type RelationFacts
} from "#compiler/analysis/isolation/facts.ts"
import { type Borrow, inputField } from "#compiler/core/certificate.ts"
import { ParamId } from "#compiler/core/ids.ts"

/** What binds the generated column: a parameter, an input's field, a proposed row's column or an own column. */
type By = "a parameter" | "an input's field" | "a proposed row's column" | "an own column"

interface Case {
	readonly by: By
	/** Whether the read binds package itself, to the parameter :package. */
	readonly field: boolean
}

type Feature = By | "package bound itself"

const caseGen: Gen<Case> = (s) => ({
	by: s.draw(
		element([
			"a parameter",
			"an input's field",
			"a proposed row's column",
			"an own column"
		] as const)
	),
	field: s.draw(element([false, true] as const))
})

const bindingOf = (by: By): ReadBinding => {
	switch (by) {
		case "a parameter":
			return { kind: "param", name: "package" }
		case "an input's field":
			return inputField({ kind: "parameter", param: ParamId("slot") }, "package")
		case "a proposed row's column":
			return { kind: "proposed", column: "__package_sel" }
		case "an own column":
			return { kind: "own", alias: "r", column: "c", rows: "many" }
	}
}

const attr: RelationFacts = {
	triggerLaws: [],
	keys: [["package", "path"]],
	primary: ["package", "path"],
	exclusions: [],
	generated: [
		{ column: "__package_sel", field: "package", reads: ["package"], pins: [], pinned: false }
	],
	countedGroups: [],
	families: [],
	references: [],
	inserts: { kind: "repeatable" },
	containments: [],
	upkept: []
}

const installation = borrowInstallation(
	new Map([["Attr", attr]]),
	[new Map([["Attr", new Set(["SELECT", "INSERT"] as const)]])],
	new Map([["Attr", { unit: "Package", fields: [{ key: "package", field: "package" }] }]]),
	new Map(),
	new Set(),
	new Set(),
	new Map(),
	new Map()
)

const memberOf = (c: Case): MemberFacts => ({
	name: "m",
	statements: [
		{
			writes: [
				{
					relation: "Attr",
					op: "insert",
					keyedBy: "arbiter",
					sets: [],
					certain: true,
					joined: []
				}
			],
			reads: [
				{
					relation: "Attr",
					mode: "arbiter",
					base: "arbiter",
					probes: [],
					columns: [],
					group: {
						bound: [
							{ field: "__package_sel", by: bindingOf(c.by) },
							...(c.field ? [{ field: "package", by: bindingOf("a parameter") }] : []),
							{ field: "path", by: { kind: "param", name: "path" } }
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

/** A borrow as the comparison reads it: its mode and each bound site's keys' fields with what binds them. */
const borrowText = (b: Borrow): string =>
	`${b.mode} ${Arr.join(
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

/** A case's text, by what binds the generated column and whether package is bound. */
const caseText = (c: Case): string => `${c.by}, package ${c.field ? "bound" : "unbound"}`

/** A read at a law column generated from a unit key's field binds the key at the value it binds the column to. */
export const aReadAtALawColumnGeneratedFromAUnitKeysFieldBindsTheKeyWhereTheValueIsNeverNull =
	property.exhaust(finite(caseGen), {
		box: "an insert of Attr under Package(package), its arbitration binding __package_sel, generated from package, by a parameter, an input's field, a proposed row's column or an own column, package itself bound or not",
		needs: {},
		situations: [
			"a parameter",
			"an input's field",
			"a proposed row's column",
			"an own column",
			"package bound itself"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, k: PropertyCase<Feature>) => (c: Case) =>
			Effect.sync(() => {
				k.note(c.by)
				if (c.field) {
					k.note("package bound itself")
				}
				const proof = memberBorrows(memberOf(c), installation)
				const held = c.field || c.by === "a parameter" || c.by === "an input's field"
				assert.deepEqual(
					Arr.map(proof.faults, (f) => f.kind),
					held ? [] : ["key"],
					`${caseText(c)}: the write's key fault`
				)
				assert.deepEqual(
					Arr.map(proof.borrows, borrowText),
					held
						? [`exclusive package=${bindingText(bindingOf(c.field ? "a parameter" : c.by))}`]
						: [],
					`${caseText(c)}: the write's borrow of Package`
				)
			}),
		oracle: {
			kind: "specification",
			name: "a generated column's value that is never NULL binds the field it is generated from, a proposed row's or an own source's binds nothing"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\treturn bound.find((b) => columns.has(b.field))?.by\n",
				replacement: "\treturn bound.find((b) => columns.has(b.field) && columns.size < 0)?.by\n",
				why: "A generated column binds no field: an arbitration at `__package_sel = :package` binds no unit key of Package, a `key` fault (qti-pie's ledger at hub trunk ae1c5a38: publish, statement 101, Attribute's probe at its selected key's `__package_<h> = :package` under unit Package)."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\tfaults.getOrInsert(canonicalTextOf(f), f)\n",
				replacement: "\t\tfaults.getOrInsert(JSON.stringify(f), f)\n",
				why: "A member's faults are kept once by their JSON text, as distinctFaults kept them before: a key fault of Attribute's write and the same of its read, whose record states its keys in another order, are both kept, and the property's one `key` fault is two."
			}
		]
	})
