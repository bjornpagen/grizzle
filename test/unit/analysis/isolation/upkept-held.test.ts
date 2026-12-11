/**
 * A law's row of a relation its holders' served writes upkeep, a stored relation's rows its holders' served writes make
 * or a served relation's its own, is held at a write of a unit's row that borrows the unit exclusively at its key
 * wherever every holder's served write borrows that unit shared at the key each row it makes or removes holds, as the
 * stored relation's lineage carries the unit's key fields to the holder's (analysis/isolation/borrows.ts lawFaults'
 * upkept arm, upkeptPlaces, memberBorrows' upkept writes; analysis/theory/unit.ts StoredUpkeep `lineage`): while the
 * unit's write holds its key no holder's write changes the row the law reads there, and the judge's read at COMMIT sees
 * every one that committed before. So a holder's served write that may make such a row as the law needs, which no other
 * rule holds, borrows the unit shared at the key its row holds, a fault where it binds none there.
 *
 * The box, after edullm's adaptive item (test/pg/laws/rule-aggregate.fixtures.ts `trigger`, DirectOpen negating
 * ItemMode over the counted sessions): Mode(item, mode) under unit Item(item), and the law that each Mode's item has a
 * Total row, or that none has (Total needed absent or present), reading Mode's mode as edullm's reads ItemMode's
 * adaptive, or its item alone. Total(item, n) is stored over Extra(item, n, other),
 * its item held by Extra's item, by Extra's other, by no field (a stored relation whose lineage the upkeep cannot
 * state), or by Extra's item where a call writes Extra by direct SQL; or Total is written by served calls itself, or by
 * direct SQL; under Item or in no unit. One member is judged: setMode, an insert or update of Mode; addHolder, an insert
 * of the holder (Extra where Total is stored, else Total); or dropHolder, a delete of it; the installation's roles
 * insert Mode, update it (setting its mode) or write it not at all; each write binds every field of its row or one
 * alone. 192 cases of setMode and 288 of each holder's write: 768.
 *
 * Oracle: the specification restated as a model (`expectedOf`). Total is upkept where it is stored with a lineage that
 * holds its item at a field of a served holder, or written served itself. setMode borrows Item exclusively at the Mode
 * it binds, and faults on the law at Total unless Total is under Item, Total is upkept and the write binds its key, or
 * it updates Mode where the law reads Mode's item alone, which the update keeps (analysis/isolation/borrows.ts
 * updateMoves). Under Item no holder's write borrows besides its own unit's key; else a write of Extra borrows Item
 * shared at the field of Extra holding Total's item wherever Total is upkept through it and some role writes Mode, and
 * a write of Total itself where it makes Total as the law needs and some role inserts Mode, or updates it where the law
 * reads its mode (whose rows such a write exposes, the reference-style borrow of lawFaults' borrowedAt), or, Total
 * served, updates it at all (lawFaults' upkept arm); a fault at that field where it binds no key there.
 */

import { mapNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case as PropertyCase, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, String as Str } from "effect"
import {
	borrowInstallation,
	memberBorrows,
	type UnitPlace
} from "#compiler/analysis/isolation/borrows.ts"
import type {
	MemberFacts,
	ReadBinding,
	ReadFact,
	RelationFacts,
	StatementFacts,
	TriggerLaw,
	WriteFact
} from "#compiler/analysis/isolation/facts.ts"
import type { WitnessOccurrence } from "#compiler/analysis/theory/query.ts"
import type { HolderSide, Lineage } from "#compiler/analysis/theory/unit.ts"
import {
	type Borrow,
	inputField,
	type KeyField,
	type KeySite,
	type WrittenBy
} from "#compiler/core/certificate.ts"
import { ParamId } from "#compiler/core/ids.ts"
import type { TablePrivilege } from "#compiler/core/privilege.ts"
import { inputId } from "#compiler/ir/products.ts"
import { wild } from "#test/support/kernel/naming.ts"

type Judged = "setMode" | "addHolder" | "dropHolder"

/** How Total is written: stored over Extra with its item held at a field of it or at none, or over a direct holder; or itself. */
type TotalBy =
	| "stored at item"
	| "stored at other"
	| "stored without lineage"
	| "stored over a direct holder"
	| "served"
	| "direct"

type ModeWrite = "inserted" | "updated" | "unwritten"

type Need = "present" | "absent"

/** The fields of Mode the law reads: its mode beside its item, as edullm's reads ItemMode's adaptive, or its item alone. */
type Reads = "mode" | "item alone"

interface Case {
	readonly judged: Judged
	readonly total: TotalBy
	readonly need: Need
	readonly reads: Reads
	readonly totalUnit: "Item" | "none"
	readonly modeWrite: ModeWrite
	readonly bound: boolean
}

type Feature =
	| `${Judged} judged`
	| `Total ${TotalBy}`
	| `Total needed ${Need}`
	| `the law reads Mode's ${Reads}`
	| "Total under Item"
	| `Mode ${ModeWrite}`
	| "unbound"
	| "held by its holders' borrows"
	| "a holder's write borrows Item shared"
	| "a holder's write faults"

const caseGen: Gen<Case> = (s) => {
	const judged = s.draw(element(["setMode", "addHolder", "dropHolder"] as const))
	return {
		judged,
		total: s.draw(
			element([
				"stored at item",
				"stored at other",
				"stored without lineage",
				"stored over a direct holder",
				"served",
				"direct"
			] as const)
		),
		need: s.draw(element(["present", "absent"] as const)),
		reads: s.draw(element(["mode", "item alone"] as const)),
		totalUnit: s.draw(element(["Item", "none"] as const)),
		modeWrite: s.draw(
			judged === "setMode"
				? element<ModeWrite>(["inserted", "updated"])
				: element<ModeWrite>(["inserted", "updated", "unwritten"])
		),
		bound: s.draw(element([true, false] as const))
	}
}

const occurrence = (
	relation: string,
	fields: ReadonlyArray<readonly [string, number]>
): WitnessOccurrence => ({
	relation,
	fields: new Map(fields),
	reads: new Set(Arr.map(fields, ([field]) => field))
})

/** The law at a Mode's item, reading its mode or not: a Mode where a Total is there, or where none is. */
const lawOf = (need: Need, reads: Reads): TriggerLaw => {
	const total = [occurrence("Total", [["item", 0]])]
	return {
		law: wild.lawId("mode_total"),
		held: { kind: "probed" },
		readByReference: [],
		witnesses: [
			{
				rows: [
					{
						...occurrence("Mode", [["item", 0]]),
						reads: new Set(reads === "mode" ? ["item", "mode"] : ["item"])
					}
				],
				present: need === "present" ? total : [],
				absent: need === "absent" ? total : []
			}
		]
	}
}

const facts = (
	keys: ReadonlyArray<ReadonlyArray<string>>,
	laws: ReadonlyArray<TriggerLaw>
): RelationFacts => ({
	triggerLaws: laws,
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

const item: UnitPlace = { unit: "Item", fields: [{ key: "item", field: "item" }] }

const stored = (c: Case): boolean =>
	c.total === "stored at item" ||
	c.total === "stored at other" ||
	c.total === "stored without lineage" ||
	c.total === "stored over a direct holder"

/** The relation whose rows hold Total's: Extra where Total is stored, else Total itself. */
const holderOf = (c: Case): "Extra" | "Total" => (stored(c) ? "Extra" : "Total")

const served = (
	inserts: boolean,
	updates: boolean,
	deletes: Extract<WrittenBy, { readonly kind: "served" }>["deletes"]
): WrittenBy => ({ kind: "served", inserts, updates, deletes, grouped: [] })

/** Total's lineage: Extra holding its item at Extra's item or other, or at no field; none where Total is not stored. */
const lineageOf = (c: Case): ReadonlyMap<string, Lineage> => {
	const over = (field: string): ReadonlyMap<string, Lineage> =>
		new Map([["Total", new Map([["Extra", new Map([["item", field]])]])]])
	switch (c.total) {
		case "stored at item":
		case "stored over a direct holder":
			return over("item")
		case "stored at other":
			return over("other")
		case "stored without lineage":
			return new Map<string, Lineage>([["Total", new Map()]])
		case "served":
		case "direct":
			return new Map()
	}
}

const installationOf = (c: Case) => {
	const holder = holderOf(c)
	const law = lawOf(c.need, c.reads)
	return borrowInstallation(
		new Map([
			["Mode", facts([["item"]], [law])],
			["Total", facts([["item"]], [law])],
			["Extra", facts([["item", "n"]], [])]
		]),
		[
			new Map<string, ReadonlySet<TablePrivilege>>([
				...(c.modeWrite === "unwritten"
					? []
					: [
							[
								"Mode",
								new Set<TablePrivilege>([
									"SELECT",
									c.modeWrite === "inserted" ? "INSERT" : "UPDATE"
								])
							] as const
						]),
				[holder, new Set<TablePrivilege>(["SELECT", "INSERT", "DELETE"])]
			])
		],
		new Map([["Mode", item], ...(c.totalUnit === "Item" ? [["Total", item] as const] : [])]),
		stored(c)
			? new Map<string, ReadonlyArray<HolderSide>>([
					["Total", [{ relation: "Extra", side: "removed" }]]
				])
			: new Map(),
		new Set(),
		new Set(),
		new Map<string, WrittenBy>([
			...(c.modeWrite === "unwritten"
				? []
				: [
						[
							"Mode",
							c.modeWrite === "inserted" ? served(true, false, []) : served(false, true, [])
						] as const
					]),
			...(c.total === "direct" || c.total === "stored over a direct holder"
				? []
				: [[holder, served(true, false, [{ kind: "rows" }])] as const])
		]),
		lineageOf(c)
	)
}

const param = (name: string): ReadBinding => ({ kind: "param", name })
const input = (relation: string, field: string): ReadBinding =>
	inputField({ kind: "parameter", param: ParamId(relation) }, field)

const fieldsOf: Readonly<Record<"Mode" | "Total" | "Extra", NonEmptyReadonlyArray<string>>> = {
	Mode: ["item", "mode"],
	Total: ["item", "n"],
	Extra: ["item", "n", "other"]
}

/** The fields a write binds: every field of its row, or the one no unit key reads. */
const boundOf = (
	relation: "Mode" | "Total" | "Extra",
	bound: boolean
): NonEmptyReadonlyArray<string> =>
	bound ? fieldsOf[relation] : relation === "Mode" ? ["mode"] : ["n"]

const read = (
	relation: string,
	mode: ReadFact["mode"],
	bound: NonEmptyReadonlyArray<readonly [string, ReadBinding]>
): ReadFact => ({
	relation,
	mode,
	base: mode,
	probes: [],
	columns: [],
	bound: mapNonEmpty(bound, ([field, by]) => ({ field, by }))
})

const statement = (write: WriteFact, reads: ReadonlyArray<ReadFact>): StatementFacts => ({
	writes: [write],
	reads,
	probes: [],
	cores: [],
	uses: [],
	ctes: [],
	stashes: false,
	fills: []
})

/** An insert of `relation`, arbitrated at its key by its input. */
const insertOf = (relation: "Mode" | "Total" | "Extra", bound: boolean): StatementFacts =>
	statement({ relation, op: "insert", keyedBy: "arbiter", sets: [], certain: true, joined: [] }, [
		read(
			relation,
			"arbiter",
			mapNonEmpty(boundOf(relation, bound), (f) => [f, input(relation, f)] as const)
		)
	])

/** A write of `relation`'s rows its read finds at its parameters. */
const keyedWrite = (
	relation: "Mode" | "Total" | "Extra",
	op: "update" | "delete",
	bound: boolean
): StatementFacts =>
	statement(
		{
			relation,
			op,
			keyedBy: "reads",
			sets: op === "update" ? [{ field: "mode", by: { kind: "bound", binding: param("to") } }] : [],
			certain: false,
			joined: [[{ kind: "read", at: { cte: "statement", read: 0 } }]]
		},
		[
			read(
				relation,
				"positive",
				mapNonEmpty(boundOf(relation, bound), (f) => [f, param(f)] as const)
			)
		]
	)

const memberOf = (c: Case): MemberFacts => {
	switch (c.judged) {
		case "setMode":
			return {
				name: c.judged,
				statements: [
					c.modeWrite === "inserted"
						? insertOf("Mode", c.bound)
						: keyedWrite("Mode", "update", c.bound)
				]
			}
		case "addHolder":
			return { name: c.judged, statements: [insertOf(holderOf(c), c.bound)] }
		case "dropHolder":
			return { name: c.judged, statements: [keyedWrite(holderOf(c), "delete", c.bound)] }
	}
}

const sourceText = (source: KeyField["source"]): string =>
	source.kind === "param"
		? `:${source.name}`
		: source.kind === "input"
			? `${inputId(source.input)}.${source.field}`
			: source.kind

const siteText = (k: KeySite): string =>
	k.kind === "bound"
		? Arr.join(
				Arr.map(k.keys, (key) =>
					Arr.join(
						Arr.map(key, (f) => `${f.field}=${sourceText(f.source)}`),
						","
					)
				),
				" | "
			)
		: k.kind

const borrowText = (b: Borrow): string => `${b.mode} ${Arr.join(Arr.map(b.keys, siteText), ";")}`

interface Expected {
	/** Each law fault, as `<written relation> <occurrence> <field>~<occurrence's field>`. */
	readonly laws: ReadonlyArray<string>
	/** The member's borrows of Item, as `<mode> <key>=<value>`. */
	readonly item: ReadonlyArray<string>
}

/** Whether Total's rows are upkept by served writes that hold its item at a field: stored with that lineage, or served. */
const upkept = (total: TotalBy): boolean =>
	total === "stored at item" || total === "stored at other" || total === "served"

const expectedOf = (c: Case): Expected => {
	const underItem = c.totalUnit === "Item"
	if (c.judged === "setMode") {
		const moves = c.modeWrite === "inserted" || c.reads === "mode"
		return {
			laws: !moves || underItem || (c.bound && upkept(c.total)) ? [] : ["Mode Total item~item"],
			item: c.bound ? [`exclusive item=${c.modeWrite === "inserted" ? "Mode.item" : ":item"}`] : []
		}
	}
	const holder = holderOf(c)
	const insert = c.judged === "addHolder"
	const at = (field: string): string => (insert ? `${holder}.${field}` : `:${field}`)
	if (underItem) {
		return {
			laws: [],
			item: holder === "Total" && c.bound ? [`exclusive item=${at("item")}`] : []
		}
	}
	const makes: Need = insert ? "present" : "absent"
	const relied =
		holder === "Extra"
			? (c.total === "stored at item" || c.total === "stored at other") &&
				c.modeWrite !== "unwritten"
			: makes === c.need &&
				(c.modeWrite === "inserted" ||
					(c.modeWrite === "updated" && (c.reads === "mode" || c.total === "served")))
	const field = c.total === "stored at other" ? "other" : "item"
	if (!relied) {
		return { laws: [], item: [] }
	}
	return c.bound
		? { laws: [], item: [`shared item=${at(field)}`] }
		: { laws: [`${holder} Mode ${field}~item`], item: [] }
}

/** A row its holders' served writes upkeep is held at a unit's write wherever each such write borrows the unit shared at its row. */
export const aLawsRowItsHoldersServedWritesUpkeepIsHeldAtAUnitsWriteWhereEveryHoldersWriteBorrowsTheUnitSharedAtItsRow =
	property.exhaust(finite(caseGen), {
		box: "after edullm's adaptive item: Mode(item, mode) under Item(item), the law that each Mode's item has a Total, or none, reading its mode or its item alone; Total(item, n) stored over Extra(item, n, other) at Extra's item, at its other, without lineage or over a direct Extra, or served, or direct; Total under Item or not; setMode, addHolder or dropHolder judged; Mode inserted, updated at its mode or unwritten; each write binding every field or one",
		needs: {},
		situations: [
			"setMode judged",
			"addHolder judged",
			"dropHolder judged",
			"Total stored at item",
			"Total stored at other",
			"Total stored without lineage",
			"Total stored over a direct holder",
			"Total served",
			"Total direct",
			"Total needed present",
			"Total needed absent",
			"the law reads Mode's mode",
			"the law reads Mode's item alone",
			"Total under Item",
			"Mode inserted",
			"Mode updated",
			"Mode unwritten",
			"unbound",
			"held by its holders' borrows",
			"a holder's write borrows Item shared",
			"a holder's write faults"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, k: PropertyCase<Feature>) => (c: Case) =>
			Effect.sync(() => {
				k.note(`${c.judged} judged`)
				k.note(`Total ${c.total}`)
				k.note(`Total needed ${c.need}`)
				k.note(`the law reads Mode's ${c.reads}`)
				if (c.totalUnit === "Item") {
					k.note("Total under Item")
				}
				k.note(`Mode ${c.modeWrite}`)
				if (!c.bound) {
					k.note("unbound")
				}
				const expected = expectedOf(c)
				if (c.judged === "setMode") {
					if (c.totalUnit === "none" && expected.laws.length === 0) {
						k.note("held by its holders' borrows")
					}
				} else if (Arr.some(expected.item, Str.startsWith("shared"))) {
					k.note("a holder's write borrows Item shared")
				} else if (expected.laws.length > 0) {
					k.note("a holder's write faults")
				}
				const proof = memberBorrows(memberOf(c), installationOf(c))
				const laws = Arr.dedupe(
					Arr.flatMap(proof.faults, (f) =>
						f.kind === "law"
							? [
									`${f.relation} ${f.occurrence} ${Arr.join(
										Arr.map(f.joined, (j) => `${j.field}~${j.occurrence}`),
										","
									)}`
								]
							: []
					)
				)
				const items = Arr.flatMap(proof.borrows, (b) =>
					b.lock.kind === "unit" && b.lock.unit === "Item" ? [borrowText(b)] : []
				)
				assert.deepEqual<Expected>(
					{ laws, item: items },
					expected,
					`${Formatter.format(c)}: law faults and borrows of Item`
				)
			}),
		oracle: {
			kind: "specification",
			name: "the rule restated as a model (expectedOf): a law's row its holders' served writes upkeep at a unit's key is held at the unit's exclusive write, and each holder's write that may make it as the law needs borrows the unit shared at its row's key, a fault where it binds none"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "(unitBorrowed(w) && upkeptPlaces(at, o.occurrence, n.occurrence) !== undefined)",
				replacement: "false",
				why: "No upkept arm: a write of Mode under Item that binds its key faults on the law at a Total its holders' served writes upkeep, though every such write borrows Item shared at its row, as edullm's ItemMode refused at DirectOpen over the counted sessions."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "(unitBorrowed(w) && upkeptPlaces(",
				replacement: "(upkeptPlaces(",
				why: "The upkept arm without the write's own exclusive borrow: a write of Mode that binds no key of Item holds Total by its holders' shared borrows, which then meet nothing it holds, so another call's holder write commits unseen."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: '(at.by(o.relation)?.kind !== "served"',
				replacement: "(true",
				why: "A served relation read as no holder of its own: a Total every call writes served, each borrowing Item shared at its row, is not upkept, so a write of Mode that binds Item faults on it."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					'\t...(at.lineage.has(relation) || at.by(relation)?.kind !== "served" ? [] : [relation])\n',
				replacement: "",
				why: "A served relation's own writes upheld by nothing: a served write of Total that makes the row a Mode's law needs, under Mode's updates where the law reads Mode's item alone (which expose nothing the reference-style borrow sees), borrows no Item, though the write of Mode holds Total by that borrow."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					"\t...[...at.lineage].flatMap(([stored, lineage]) => (lineage.has(relation) ? [stored] : [])),\n",
				replacement: "",
				why: "A stored relation's holders upheld by nothing: a served write of Extra changes the stored Total a Mode's law reads, borrowing no Item, though the write of Mode holds Total by that borrow."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: 'take(through.lock, "shared", site)',
				replacement: "void site",
				why: "A holder's write found to bind the unit's key there but taking no borrow: Extra's and Total's served writes borrow no Item, so the write of Mode that holds Total by them holds it by nothing."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					"\t\t\t\t\t\t\t\tconst sites = rowSites(statement, w, row, through)\n\t\t\t\t\t\t\t\tif (isNonEmpty(sites)) {",
				replacement:
					"\t\t\t\t\t\t\t\tconst sites = rowSites(statement, w, row, through)\n\t\t\t\t\t\t\t\tif (true) {",
				why: "A holder's write that binds no key of the unit at its row passes unfaulted: it borrows nothing, yet the write of Mode holds Total by its borrow."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "(r) => stored !== w.relation || r.makes === n.makes",
				replacement: "() => true",
				why: "A served relation's write of a row the law does not need there borrows the unit too: an insert of Total under a law that needs it absent, which can break nothing at Total, takes Item shared."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "i === mine || place === undefined || !upkeepRelied(at, law, needs, i, mine)",
				replacement: "i === mine || place === undefined",
				why: "Every holder's write borrows wherever a lineage reaches a unit, relied on or not: a write of Extra where Total sits under Item, or where no role writes Mode, takes Item shared for nothing."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: '!witnessAt(at, law, needs, written, "update", () => false).held(held)',
				replacement: "true",
				why: "A holder's write borrows where another rule already holds the law's row: Total under Item, which the write of Mode holds at its own key, still has every write of Extra take Item shared."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "(at.made.get(w.occurrence.relation)?.has(w.makes) ?? false) &&",
				replacement: "true &&",
				why: "A holder's write borrows for a unit's row no role makes: where no role writes Mode, no write relies on Total held, yet every write of Extra takes Item shared."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					'![...lineage.keys()].every((h) => !at.made.has(h) || at.by(h)?.kind === "served")',
				replacement: "false",
				why: "A stored relation upkept through a holder some call writes by direct SQL: that write borrows nothing, yet the write of Mode holds Total as though every holder's write borrowed Item."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\tlineage.size === 0 ||\n",
				replacement: "",
				why: "A stored relation with no lineage read as upkept at no holder: no holder's write borrows anything, yet the write of Mode holds Total, the empty set of holders vacuously borrowing."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "const by = field === undefined ? undefined : held.get(field)",
				replacement: "const by = field",
				why: "A holder's borrow at the stored relation's field, not the holder's that holds it: a write of Extra borrows Item at its own item where Total's item is Extra's other, a key no write of Mode at that item meets."
			}
		]
	})
