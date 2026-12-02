/** What the properties of lemmas.test.ts read: the box of states, the seats' families and the model's settling. */

import { program } from "@bjornpagen/testing/commands"
import { constant, element, type Gen, int, steeredAtList } from "@bjornpagen/testing/gen"
import type { Oracle } from "@bjornpagen/testing/property"
import { fullSwarm } from "@bjornpagen/testing/swarm"
import { Array as Arr } from "effect"

import { nonEmpty } from "@bjornpagen/testing/assert"
import {
	BREAKING_FORMS,
	type Form,
	LAWFUL_FORMS,
	machineOf,
	type Misordered,
	type Program,
	type ProgramSpace,
	programGen,
	type Settled,
	settledUnder,
	type MutationStatement
} from "#test/support/families/mutate.ts"
import {
	type Constraint,
	type Families,
	type FamilyRow,
	SHAPES,
	type Shape,
	type Stored,
	successorOf
} from "#test/support/families/theorem.ts"
import {
	type FamilySeat,
	familyTemplates,
	fixedOwnerTemplates
} from "#test/support/pg/fin/family.ts"
import { type End, type EndFeature, endGen } from "#test/support/pg/fin/installed.ts"
import { upTo } from "#test/support/up-to.ts"

/** Each shape's family installed once per member (family.ts familyTemplates), which every case seats. */
export const lemmaFamilies = familyTemplates(import.meta, "lemma")

/** Each shape's family over an owner no write changes (family.ts fixedOwnerTemplates), which every state is also judged
 * on: its holding axis the native holding reference. */
export const lemmaFixedFamilies = fixedOwnerTemplates(import.meta, "lemma")

/** The box: two owners, each absent or of count 0 to 3, and at most three rows over slots 0 to 4. */
const box = { owners: [0, 1], counts: [0, 1, 2, 3], rows: 3, ats: [0, 1, 2, 3, 4] } as const

/** A state of the box: each owner's count or absence, its rows as (owner, slot) cells, a multiset in cell order, and
 * how its transaction ends (installed.ts End), drawn last, where its check drew it on the case's tape. */
interface StateSketch {
	readonly counts: ReadonlyArray<number | undefined>
	readonly cells: ReadonlyArray<readonly [owner: number, at: number]>
	readonly end: End
}

const CELLS = Object.freeze(
	Arr.flatMap(box.owners, (o) => Arr.map(box.ats, (at) => [o, at] as const))
)

/** Every multiset of at most `k` cells from index `from` on, in cell order. */
const multisetGen =
	(k: number, from: number): Gen<ReadonlyArray<number>> =>
	(source) => {
		if (k === 0 || source.draw(element([false, true]))) {
			return []
		}
		const first = source.draw(element(nonEmpty(upTo(CELLS.length - 1 - from + 1, (i) => from + i))))
		return [first, ...source.draw(multisetGen(k - 1, first))]
	}

const stateGen: Gen<StateSketch> = (source) => ({
	counts: Arr.map(box.owners, () =>
		source.draw(element<number | undefined>([undefined, ...box.counts]))
	),
	cells: Arr.map(source.draw(multisetGen(box.rows, 0)), (i) => Arr.getUnsafe(CELLS, i)),
	end: source.draw(endGen)
})

/** A state of owner 0 alone, of `count` or absent, with rows at `ats`, ended as `ends` draws. */
const stateOf =
	(count: number | undefined, ats: ReadonlyArray<number>, ends: Gen<End>): Gen<StateSketch> =>
	(source) => ({
		counts: [count, undefined],
		cells: Arr.map(ats, (at) => [0, at] as const),
		end: source.draw(ends)
	})

/** Owner 0 of count 2 with a row at each of its slots, which every constraint holds of. */
const lawfulState = (ends: Gen<End>) => stateOf(2, [0, 1], ends)

/** A row of no owner at slot 0, which only the holding reference refuses, deferred: at commit in both shapes. */
const ownerless = (ends: Gen<End>) => stateOf(undefined, [0], ends)

/**
 * Each situation with the states that reach it, by the one constraint each state breaks (theorem.ts familyViolations)
 * and the moment its shape checks it (mutate.ts checkedAt): a lawful state under each end; a row of no owner, at
 * commit, under each end and for each shape's holding reference; two rows at one slot, the key, at their insert;
 * owner 0 of count 1 holding no row, the last axis, at commit; a row at slot 1 alone of an owner of count 2, its
 * closure, which an ordered family checks at the insert; owner 0 of count 1 or 2 with a row at each of its slots and
 * at the one past them; and a row of an owner of count 0.
 */
const stateAims: ReadonlyArray<readonly [StateFeature, Gen<StateSketch>]> = [
	["a case ended by COMMIT", lawfulState(constant("commit"))],
	["a case ended by SET CONSTRAINTS and ROLLBACK", lawfulState(constant("checked"))],
	["a case refused at a real COMMIT", ownerless(constant("commit"))],
	["a case refused at its checked commit", ownerless(constant("checked"))],
	...Arr.flatMap(SHAPES, (shape): ReadonlyArray<readonly [StateFeature, Gen<StateSketch>]> => [
		[`${shape} committed`, lawfulState(endGen)],
		[`${shape} refused key`, stateOf(1, [0, 0], endGen)],
		[`${shape} refused holding`, ownerless(endGen)],
		[`${shape} refused last`, stateOf(1, [], endGen)]
	]),
	["ordered refused closure", stateOf(2, [1], endGen)],
	[
		"a row just past a positive count",
		(source): StateSketch => {
			const count = source.draw(int(1, 2))
			return source.draw(
				stateOf(
					count,
					upTo(count + 1, (at) => at),
					endGen
				)
			)
		}
	],
	["a row of an owner of count 0", stateOf(0, [0], endGen)]
]

/** The situations the states' search requires, each aimed at by states that reach it (stateAims). */
export const stateSituations: Arr.NonEmptyReadonlyArray<StateFeature> = nonEmpty(
	Arr.map(stateAims, ([feature]) => feature),
	"the state situations"
)

/** The box's states: drawn whole, and while a situation is pending one constructed to reach it (stateAims). */
export const statesGen = steeredAtList(stateGen, stateAims)

/**
 * The stored state of a sketch: each present owner's count, and each row the successor the host draws at its slot in
 * its owner's count (theorem.ts successorOf), a row with no owner its own slot: the one value of ‹s› a lawful state
 * holds, so the state commits exactly when the theorem holds of its slots.
 */
export const storedOfSketch = (sketch: StateSketch): Stored => {
	const owners = new Map<number, number>()
	for (const [o, count] of sketch.counts.entries()) {
		if (count !== undefined) {
			owners.set(o, count)
		}
	}
	return {
		owners,
		rows: Arr.map(sketch.cells, ([group, at], member): FamilyRow => {
			const count = owners.get(group)
			return { group, at, next: count === undefined ? at : successorOf(at, count), member }
		})
	}
}

/** One transaction from no state that writes a stored state: its owners, then its rows in descending slot order. */
export const writeStatements = (stored: Stored): ReadonlyArray<MutationStatement> => {
	const rows = Arr.sort(stored.rows, (a: FamilyRow, b: FamilyRow) =>
		a.at > b.at ? -1 : a.at < b.at ? 1 : 0
	)
	return [
		...Arr.map([...stored.owners], ([owner, count]): MutationStatement => ({
			kind: "create",
			owner,
			count
		})),
		...(Arr.isReadonlyArrayNonEmpty(rows)
			? [{ kind: "insert", rows } satisfies MutationStatement]
			: [])
	]
}

/** What a seat's model settles a transaction over a stored state to: grizzle's every constraint. */
export const settledOn = (
	family: FamilySeat,
	before: Stored,
	statements: ReadonlyArray<MutationStatement>
): Settled => settledUnder(family.shape, () => true, before, statements)

export type StateFeature =
	| `${Shape} ${"committed" | `refused ${Constraint}`}`
	| "a row just past a positive count"
	| "a row of an owner of count 0"
	| EndFeature

/**
 * Whether a state holds an owner of a positive count whose every slot holds one row and so does the slot just past
 * them: the breach only the successor the predecessor and last axes pair refuses, the row there naming the last
 * member its predecessor, which the slots alone would admit.
 */
export const rowJustPastCount = (stored: Stored): boolean =>
	Arr.some([...stored.owners], ([owner, count]) => {
		const slots = Arr.filter(stored.rows, (r) => r.group === owner)
		return (
			count > 0 &&
			slots.length === count + 1 &&
			Arr.every(
				upTo(count + 1, (at) => at),
				(at) => Arr.some(slots, (r) => r.at === at)
			)
		)
	})

/**
 * Whether a state holds a row of an owner of count 0: the breach only the holding reference's guard refuses, its owner
 * stored, at no slot a closure or the last axis reaches from slot 0.
 */
export const rowOfEmptyOwner = (stored: Stored): boolean =>
	Arr.some(stored.rows, (r) => stored.owners.get(r.group) === 0)

export const lemmaOracle: Oracle = {
	kind: "specification",
	name: "the families theorem (test/support/families/theorem.ts) as a checker, beside the families model of each transaction (mutate.ts) judging each installed constraint at its moment"
}

/** The programs' space: one to eight steps over up to three owners, three to five long. */
const programSpace: ProgramSpace = {
	families: { owners: { min: 0, max: 3 }, long: { min: 3, max: 5 } },
	steps: { min: 1, max: 8 }
}

/** A program of family mutations, each of its steps' transactions ended as its `ends` says (installed.ts End), one per
 * step in order, drawn after its steps, where its check drew each on the case's tape. */
interface EndedProgram extends Program {
	readonly ends: ReadonlyArray<End>
}

/** `program` with an end drawn from `ends` for each of its steps. */
const ended =
	(program: Gen<Program>, ends: Gen<End>): Gen<EndedProgram> =>
	(source) => {
		const p = source.draw(program)
		return { ...p, ends: Arr.map(p.steps, () => source.draw(ends)) }
	}

/** A random program of family mutations over a drawn shape. */
const programGenOf: Gen<Program> = (source) =>
	source.draw(programGen(source.draw(element(SHAPES)), programSpace))

export type ProgramFeature = `${Shape} ${Form} ${"committed" | "refused"}` | EndFeature

/** One owner of three members: a family every form can change, a swap's two members among them. */
const threeMembers: Families = [{ owner: 0, members: [0, 1, 2] }]

/**
 * Programs of `shape` over `threeMembers` whose every step is of `form`, the one form its swarm and its steps' swarm
 * turn on, and so a step of it first: a lawful form's step commits and a breaking one's is refused (mutate.ts
 * machineOf), and the program ends where the form no longer applies.
 */
const ofForm =
	(shape: Shape, form: Exclude<Form, "misorder">): Gen<Program> =>
	(source) => {
		const forms = fullSwarm([form])
		return {
			shape,
			families: threeMembers,
			forms,
			steps: source.draw(program(machineOf(shape, threeMembers, forms), programSpace.steps, forms))
		}
	}

/** A program of `shape` over `families` of its one misordered mutation `misorder`. */
const misordered = (shape: Shape, families: Families, misorder: Misordered): Program => ({
	shape,
	families,
	forms: fullSwarm(["misorder"]),
	steps: [{ command: "misorder", parameters: misorder }]
})

/**
 * A misorder that commits in either shape: owner 0 created with its one member, the member's row sent before the
 * owner, which the holding reference, deferred, checks at commit alone.
 */
const createdRowFirst: Misordered = (() => {
	const row: FamilyRow = { group: 0, at: 0, next: successorOf(0, 1), member: 0 }
	const create: MutationStatement = { kind: "create", owner: 0, count: 1 }
	const insert: MutationStatement = { kind: "insert", rows: [row] }
	return {
		form: "create",
		prescribed: [create, insert],
		statements: [insert, create],
		after: [{ owner: 0, members: [0] }]
	}
})()

/** Owner 0 of one member, 0. */
const oneMember: Families = [{ owner: 0, members: [0] }]

/**
 * A program of `shape` over `families` of its one count edit, setting `edit.owner`'s count to `edit.count`, a breaking
 * mutation (mutate.ts breakingGen count-edit): the count lowered to 0 over an owner's one row is the edit only the
 * holding axis refuses, its row past no closure and no last slot of an owner of count 0.
 */
const countEdited = (
	shape: Shape,
	families: Families,
	edit: { readonly owner: number; readonly count: number }
): Program => ({
	shape,
	families,
	forms: fullSwarm(["count-edit"]),
	steps: [
		{
			command: "count-edit",
			parameters: { statements: [{ kind: "count", ...edit }], breaks: "beyond" }
		}
	]
})

/** Owner 0 of two members, 0 and 1: what a refused misorder removes the first of. */
const twoMembers: Families = [{ owner: 0, members: [0, 1] }]

/**
 * A misorder of `shape` refused at its first statement by the family's key: member 0 removed, member 1 sent into its
 * slot before member 0's row is deleted, an ordered family's suffix inserted again from slot 0, a counted family's last
 * member moved into the freed slot (mutate.ts shapeRules remove).
 */
const intoTakenSlot = (shape: Shape): Misordered => {
	const remove: MutationStatement = { kind: "delete", members: shape === "ordered" ? [0, 1] : [0] }
	const count: MutationStatement = { kind: "count", owner: 0, count: 1 }
	const into: MutationStatement =
		shape === "ordered"
			? { kind: "insert", rows: [{ group: 0, at: 0, next: successorOf(0, 1), member: 1 }] }
			: { kind: "move", member: 1, at: 0, next: successorOf(0, 1) }
	const prescribed: Arr.NonEmptyReadonlyArray<MutationStatement> =
		shape === "ordered" ? [remove, count, into] : [remove, into, count]
	return {
		form: "remove",
		prescribed,
		statements: [into, ...Arr.filter(prescribed, (st) => st !== into)],
		after: [{ owner: 0, members: [1] }]
	}
}

/**
 * Each situation with the programs that reach it: a drawn program under each end; for each shape, a program of each of
 * its lawful and breaking forms alone, its count edit the one lowering an owner's count to 0 over its one row
 * (countEdited); a misorder that commits (createdRowFirst) and one its key refuses (intoTakenSlot).
 */
const programAims: ReadonlyArray<readonly [ProgramFeature, Gen<EndedProgram>]> = [
	["a case ended by COMMIT", ended(programGenOf, constant("commit"))],
	["a case ended by SET CONSTRAINTS and ROLLBACK", ended(programGenOf, constant("checked"))],
	...Arr.flatMap(SHAPES, (shape): ReadonlyArray<readonly [ProgramFeature, Gen<EndedProgram>]> => [
		...Arr.map(
			Arr.filter(LAWFUL_FORMS, (f) => shape === "ordered" || (f !== "insert-at" && f !== "swap")),
			(f) => [`${shape} ${f} committed` as const, ended(ofForm(shape, f), endGen)] as const
		),
		...Arr.map(
			Arr.filter(BREAKING_FORMS, (f) => f !== "count-edit"),
			(f) => [`${shape} ${f} refused` as const, ended(ofForm(shape, f), endGen)] as const
		),
		[
			`${shape} count-edit refused`,
			ended(constant(countEdited(shape, oneMember, { owner: 0, count: 0 })), endGen)
		],
		[
			`${shape} misorder committed`,
			ended(constant(misordered(shape, [], createdRowFirst)), endGen)
		],
		[
			`${shape} misorder refused`,
			ended(constant(misordered(shape, twoMembers, intoTakenSlot(shape))), endGen)
		]
	])
]

/** Each lawful form committed and each breaking form and misorder refused, on each shape, and both ends, each aimed at
 * by programs that reach it (programAims). */
export const programSituations: Arr.NonEmptyReadonlyArray<ProgramFeature> = nonEmpty(
	Arr.map(programAims, ([feature]) => feature),
	"the program situations"
)

/** Programs: drawn whole, and while a situation is pending one constructed to reach it (programAims). */
export const programs = steeredAtList(ended(programGenOf, endGen), programAims)
