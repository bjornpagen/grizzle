/**
 * A write of one relation of a mirror borrows the other's unit shared at the key the written row's fields bind, in
 * whatever unit each sits (analysis/isolation/borrows.ts memberBorrows' borrowedAt), as a foreign key check of a changed
 * unit's row does: the other occurrence's unit key, each field of it of one class with a field of the written row, at
 * each key a read that finds the rows the write writes binds there. A row the write makes holds what it sets there
 * (WriteFact `sets`) and the rest of the row it changes; a row it removes is the row its read finds, each field the
 * read does not bind that row's own, which the read, a held lookup at the written unit's key, finds. Every writer of the other's row there borrows its
 * unit exclusively, so the two calls' borrows meet. Before, the law only asked whether another borrow of the member held
 * the occurrence at the written relation's own unit key fields, so metis admitStudent's EmailHolder writes, under
 * EmailFold(folded), never held PersonEmail's Person(person) at :person, nor PersonEmail's put, which moves `folded`,
 * EmailFold at :folded, nor loadPeople either at the other input's fields (lane MIRROR-LAW, census L12).
 *
 * The box: A(p, e, f) under unit P(person = p), B(f, p, e) under unit F(fold = f), mirrors of each other (two
 * containments, each a law); a member writes A or B (insert, update or delete), its own unit's key bound to :own, the
 * field that ties the written row to the other's unit (A's f, B's p) bound at the read that finds the row to :tie, to
 * :other or to nothing, and set by the write to :tie, to :other, to a value bound to nothing or not at all; the member
 * reads the other relation at its unit key :tie or does not; and another call deletes the other's row at :tie:
 * 2 × (4 + 3 + 12) × 2 = 76 cases.
 *
 * Oracle: the specification. The law that the written row's relation is in the other's, broken where the write makes a
 * row (insert, update), takes the other's unit shared at the made row's tie: what the write sets there or, an update
 * setting nothing there, what its read binds, else the found row's own; the other law, broken where the write removes a
 * row (delete, update), at the removed row's tie, what the read binds, else the found row's own. A law whose tie binds
 * nothing, an insert's set nowhere or a tie set to an unbound value, is a fault. The unit is borrowed shared, at those
 * keys and :tie where the member reads it there, each once, and the other call borrows it exclusively at :tie.
 */

import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import { type Case as PropertyCase, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Order } from "effect"
import {
	borrowInstallation,
	memberBorrows,
	type UnitPlace
} from "#compiler/analysis/isolation/borrows.ts"
import type {
	FieldAssigned,
	FieldBinding,
	MemberFacts,
	ReadFact,
	RelationFacts,
	TriggerLaw,
	WriteFact
} from "#compiler/analysis/isolation/facts.ts"
import type { WitnessOccurrence } from "#compiler/analysis/theory/query.ts"
import type { Borrow, KeySite } from "#compiler/core/certificate.ts"
import type { TablePrivilege } from "#compiler/core/privilege.ts"
import { wild } from "#test/support/kernel/naming.ts"

type Rel = "A" | "B"

/** What a field is bound to: a parameter, or nothing. */
type Tie = "tie" | "other" | "none"

/** What a write sets the tie to: a parameter, a value bound to nothing (`unbound`), or nothing at all (`none`). */
type Assigned = Tie | "unbound"

type Write =
	| { readonly op: "insert"; readonly set: Assigned }
	| { readonly op: "delete"; readonly read: Tie }
	| { readonly op: "update"; readonly read: Tie; readonly set: Assigned }

interface Case {
	readonly written: Rel
	readonly write: Write
	readonly held: boolean
}

type Feature = "insert" | "update" | "delete" | "A written" | "B written" | "other unit read"

const ties = ["tie", "other", "none"] as const
const sets = ["tie", "other", "unbound", "none"] as const

const writeGen: Gen<Write> = (s) => {
	const op = s.draw(element(["insert", "update", "delete"] as const))
	switch (op) {
		case "insert":
			return { op, set: s.draw(element(sets)) }
		case "delete":
			return { op, read: s.draw(element(ties)) }
		case "update":
			return { op, read: s.draw(element(ties)), set: s.draw(element(sets)) }
	}
}

const caseGen: Gen<Case> = (s) => ({
	written: s.draw(element(["A", "B"] as const)),
	write: s.draw(writeGen),
	held: s.draw(element([false, true] as const))
})

const other = (r: Rel): Rel => (r === "A" ? "B" : "A")

/** Each relation's own unit key field, and the field that ties its row to the other's unit. */
const ownField = (r: Rel): string => (r === "A" ? "p" : "f")
const tieField = (r: Rel): string => (r === "A" ? "f" : "p")

const occurrenceOf = (r: Rel): WitnessOccurrence => ({
	relation: r,
	fields: new Map([
		["p", 0],
		["e", 1],
		["f", 2]
	]),
	reads: new Set(["p", "e", "f"])
})

/** The law that every row of `from` is a row of `to`, column for column. */
const within = (from: Rel, to: Rel): TriggerLaw => ({
	law: wild.lawId(`${from}_in_${to}`),
	held: { kind: "probed" },
	readByReference: [],
	witnesses: [{ rows: [occurrenceOf(from)], present: [], absent: [occurrenceOf(to)] }]
})

const laws: ReadonlyArray<TriggerLaw> = [within("A", "B"), within("B", "A")]

const facts = (keys: ReadonlyArray<ReadonlyArray<string>>): RelationFacts => ({
	triggerLaws: laws,
	keys,
	primary: keys[0] ?? [],
	exclusions: [],
	generated: [],
	countedGroups: [],
	families: [],
	references: [],
	containments: [],
	inserts: { kind: "repeatable" },
	upkept: []
})

const units: ReadonlyMap<string, UnitPlace> = new Map([
	["A", { unit: "P", fields: [{ key: "person", field: "p" }] }],
	["B", { unit: "F", fields: [{ key: "fold", field: "f" }] }]
])

const installation = (() => {
	const all = new Set<TablePrivilege>(["SELECT", "INSERT", "UPDATE", "DELETE"])
	return borrowInstallation(
		new Map([
			["A", facts([["p"], ["e"]])],
			["B", facts([["f", "p"], ["e"]])]
		]),
		[
			new Map([
				["A", all],
				["B", all]
			])
		],
		units,
		new Map(),
		new Set(),
		new Set(),
		new Map(),
		new Map()
	)
})()

const byField = Order.mapInput(Order.String, (b: FieldBinding) => b.field)

const bound = (field: string, tie: Tie): ReadonlyArray<FieldBinding> =>
	tie === "none" ? [] : [{ field, by: { kind: "param", name: tie } }]

const read = (
	relation: Rel,
	mode: ReadFact["mode"],
	fields: NonEmptyReadonlyArray<FieldBinding>
): ReadFact => ({
	relation,
	mode,
	base: mode,
	probes: [],
	columns: [],
	bound: Arr.sort(fields, byField)
})

/** The judged member: its one statement writes the case's relation, and reads the other's at :tie where it holds it. */
const memberOf = (c: Case): MemberFacts => {
	const w = c.written
	const own: FieldBinding = { field: ownField(w), by: { kind: "param", name: "own" } }
	const assigned = (b: FieldBinding): FieldAssigned => ({
		field: b.field,
		by: { kind: "bound", binding: b.by }
	})
	const tie: ReadonlyArray<FieldAssigned> =
		c.write.op === "delete" || c.write.set === "none"
			? []
			: c.write.set === "unbound"
				? [{ field: tieField(w), by: { kind: "unbound" } }]
				: Arr.map(bound(tieField(w), c.write.set), assigned)
	const sets: ReadonlyArray<FieldAssigned> =
		c.write.op === "delete"
			? []
			: [assigned(own), assigned({ field: "e", by: { kind: "param", name: "e" } }), ...tie]
	const keyed =
		c.write.op === "insert"
			? read(w, "arbiter", [
					own,
					...Arr.flatMap(sets, (b) =>
						b.field === "p" && b.field !== own.field && b.by.kind === "bound"
							? [{ field: b.field, by: b.by.binding }]
							: []
					)
				])
			: read(w, "positive", [own, ...bound(tieField(w), c.write.read)])
	const write: WriteFact = {
		relation: w,
		op: c.write.op,
		keyedBy: c.write.op === "insert" ? "arbiter" : "reads",
		sets,
		certain: c.write.op === "insert",
		joined: c.write.op === "insert" ? [] : [[{ kind: "read", at: { cte: "statement", read: 0 } }]]
	}
	const o = other(w)
	return {
		name: "judged",
		statements: [
			{
				writes: [write],
				reads: [
					keyed,
					...(c.held
						? [read(o, "positive", [{ field: ownField(o), by: { kind: "param", name: "tie" } }])]
						: [])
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

/** Each relation's unit. */
const unitOf = (r: Rel): string => (r === "A" ? "P" : "F")

/**
 * The key the tie of a row binds: a parameter's; for a row the read finds and binds no tie of, the found row's own
 * field (`found`), a held lookup's: the read binds its relation's unit key to :own, which the call borrows exclusively,
 * so the rows it finds there change under no other call.
 */
const foundTie = (read: Tie): Tie | "found" => (read === "none" ? "found" : read)

/** The ties of the rows the case's write makes and removes, each the law it breaks (`<row's relation>_in_<other>`
 * where it makes the row, `<other>_in_<row's relation>` where it removes it): the oracle's input. */
const brokenTies = (c: Case): ReadonlyArray<readonly [string, Tie | "found"]> => {
	const w = c.written
	const o = other(w)
	switch (c.write.op) {
		case "insert":
			return [[`${w}_in_${o}`, c.write.set === "unbound" ? "none" : c.write.set]]
		case "delete":
			return [[`${o}_in_${w}`, foundTie(c.write.read)]]
		case "update":
			return [
				[
					`${w}_in_${o}`,
					c.write.set === "none"
						? foundTie(c.write.read)
						: c.write.set === "unbound"
							? "none"
							: c.write.set
				],
				[`${o}_in_${w}`, foundTie(c.write.read)]
			]
	}
}

/** The laws the case's write leaves unheld, by name: those whose row's tie binds no key. */
const expectedFaults = (c: Case): ReadonlyArray<string> =>
	Arr.sort(
		Arr.flatMap(brokenTies(c), ([law, tie]) => (tie === "none" ? [law] : [])),
		Order.String
	)

/** The keys the member borrows the other's unit at: each broken law's tie that binds one, and :tie where it reads the
 * other there, each once. */
const expectedKeys = (c: Case): ReadonlyArray<string> =>
	Arr.sort(
		Arr.dedupe([
			...(c.held ? ["tie"] : []),
			...Arr.flatMap(brokenTies(c), ([, tie]) => (tie === "none" ? [] : [tie]))
		]),
		Order.String
	)

const keyText = (k: KeySite): string =>
	k.kind === "bound"
		? Arr.join(
				Arr.map(k.keys, (key) =>
					Arr.join(
						Arr.map(key, (f) => (f.source.kind === "param" ? f.source.name : f.source.kind)),
						","
					)
				),
				" | "
			)
		: k.kind === "held"
			? "found"
			: k.kind

/** Another call's write of the other relation's row at :tie, its unit's key: what the judged call's borrow must meet. */
const otherWriter = (c: Case): MemberFacts => {
	const o = other(c.written)
	return {
		name: "other",
		statements: [
			{
				writes: [
					{
						relation: o,
						op: "delete",
						keyedBy: "reads",
						sets: [],
						certain: false,
						joined: [[{ kind: "read", at: { cte: "statement", read: 0 } }]]
					}
				],
				reads: [read(o, "positive", [{ field: ownField(o), by: { kind: "param", name: "tie" } }])],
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

const caseText = (c: Case): string =>
	`${c.write.op} of ${c.written}${"read" in c.write ? `, its read binding the tie to ${c.write.read}` : ""}${"set" in c.write ? `, setting it to ${c.write.set}` : ""}, the other ${c.held ? "read at :tie" : "not read"}`

export const aMirrorsWriteBorrowsTheOthersUnitSharedAtTheKeyTheWrittenRowsFieldsBind =
	property.exhaust(finite(caseGen), {
		box: "A(p, e, f) under P(p) and B(f, p, e) under F(f), mirrors; an insert, update or delete of either, its tie bound at its read to :tie, :other or nothing and set by it to :tie, :other, an unbound value or not at all; the other read at :tie or not; another call deleting the other's row at :tie",
		needs: {},
		situations: [
			"insert",
			"update",
			"delete",
			"A written",
			"B written",
			"other unit read"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, k: PropertyCase<Feature>) => (c: Case) =>
			Effect.sync(() => {
				k.note(c.write.op)
				k.note(c.written === "A" ? "A written" : "B written")
				if (c.held) {
					k.note("other unit read")
				}
				const proof = memberBorrows(memberOf(c), installation)
				assertThat(
					Arr.flatMap(proof.faults, (f) => (f.kind === "law" ? [f.law] : [])),
					multisetOf<string>(Arr.map(expectedFaults(c), (law) => wild.lawId(law))),
					`${caseText(c)}: the laws left unheld`
				)
				const unit = unitOf(other(c.written))
				const unitBorrow = (b: Borrow): boolean => b.lock.kind === "unit" && b.lock.unit === unit
				const borrowed = Option.getOrUndefined(Arr.findFirst(proof.borrows, unitBorrow))
				const keys = Arr.map(borrowed?.keys ?? [], keyText)
				assertThat(
					keys,
					multisetOf([...expectedKeys(c)]),
					`${caseText(c)}: the keys it borrows ${unit} at`
				)
				assert.deepEqual(
					borrowed?.mode ?? "shared",
					"shared",
					`${caseText(c)}: it borrows ${unit} shared`
				)
				const writer = Option.getOrUndefined(
					Arr.findFirst(memberBorrows(otherWriter(c), installation).borrows, unitBorrow)
				)
				assert.deepEqual(
					[writer?.mode, Arr.contains(keys, "tie")],
					["exclusive", Arr.contains(expectedKeys(c), "tie")],
					`${caseText(c)}: another call writing the other's row at :tie borrows ${unit} exclusively there, which the judged call's borrow meets where it holds :tie`
				)
			}),
		oracle: {
			kind: "specification",
			name: "a mirror's other row is borrowed shared at the key the written row's tie binds, faulted where it binds none"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					"\t\t\t\t\tanchors.some((h) => founds(at, h, n.occurrence)) ||\n\t\t\t\t\tborrowed(n.occurrence))\n",
				replacement: "\t\t\t\t\tanchors.some((h) => founds(at, h, n.occurrence)))\n",
				why: "A law's occurrence in the other's unit is held only where the whole rule's unit holds it, never by the other's unit the write borrows at its tie (witnessAt `borrowed`): an insert of A setting its tie to :tie, the other not read, leaves A_in_B unheld, a fault, where the borrow of F the write takes at :tie holds it."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: '\t\t\t\ttake(unitKey(own).lock, "shared", site)\n\t\t\t}\n\t\t\treturn true\n',
				replacement: "\t\t\t}\n\t\t\treturn true\n",
				why: "The law holds its other row without borrowing it: the judged call takes no lock the other row's writer meets, and a write of the other at :tie commits beside it unseen."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: '\tconst sets = row.kind === "removed" ? [] : row.sets\n',
				replacement: '\tconst sets = row.kind === "removed" ? [] : row.sets.slice(0, 0)\n',
				why: "A made row is read as the row the write's read finds: an insert setting the tie to :tie, its arbitration binding no tie, faults the law it holds there."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\tconst kept = site.read.bound.filter((b) => !assigned.has(b.field))\n",
				replacement: "\tconst kept = site.read.bound\n",
				why: "A field the write sets keeps the changed row's binding first: an update whose read binds the tie to :other and that sets it to :tie borrows at :other."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					'\t\t\t\t\t\t: [{ field, by: { kind: "stored", at: { uses: [], read: site.index, field } } }]\n',
				replacement: "\t\t\t\t\t\t: []\n",
				why: "A found row's own field binds nothing: a delete of A whose read binds no tie, A's row at its whole key under P, faults the law it holds through the found row's f."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\t\tconst field = [...written.fields].find(([, k]) => k === c)?.[0]\n",
				replacement:
					"\t\t\tconst field = [...written.fields].find(([f, k]) => k === c && at.units.get(w.relation)?.fields.some((u) => u.field === f))?.[0]\n",
				why: "Only the written relation's own unit key ties it to the other's unit, as before: no write of either mirror holds the other's row."
			}
		]
	})
