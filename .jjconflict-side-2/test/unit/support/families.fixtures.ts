/** What the properties of families.test.ts read: its spaces, models and helpers. */

import { firstIndex, indices } from "@bjornpagen/grizzle-text/base/array"
import {
	assert,
	assertVariant,
	defined,
	nonEmpty,
	unorderedEqual
} from "@bjornpagen/testing/assert"
import { program } from "@bjornpagen/testing/commands"
import type { Reached } from "@bjornpagen/testing/features"
import {
	constant,
	element,
	type Gen,
	map,
	steeredAtList,
	type Steered
} from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { fullSwarm, type Swarm } from "@bjornpagen/testing/swarm"
import { Array as Arr, Effect, Option, Result, Struct } from "effect"
import { failed, succeeded } from "#test/support/assert.ts"
import {
	applied,
	BREAKING_FORMS,
	type Form,
	type Judges,
	LAWFUL_FORMS,
	machineOf,
	type Mutations,
	type MutationStatement,
	type Outcome,
	type Program,
	programGen,
	type ProgramSpace,
	run,
	sendPlace
} from "#test/support/families/mutate.ts"
import {
	type Breach,
	type Constraint,
	type Families,
	type FamilyRow,
	familyRowsFrom,
	familyViolations,
	type Shape,
	SHAPES,
	type Stored,
	storedOf,
	successorOf,
	theorem
} from "#test/support/families/theorem.ts"

/** A box's owner: none, or one of a count. */
type BoxOwner = { readonly kind: "absent" } | { readonly kind: "counted"; readonly count: number }

/** One owner's first slots as stored: its owner, and how many rows hold each slot. */
interface Box {
	readonly owner: BoxOwner
	readonly held: ReadonlyArray<number>
}

const boxSlots = 4

/** Every owner a box draws: none, or a count from 0 to one below the slots. */
const boxOwners: Arr.NonEmptyReadonlyArray<BoxOwner> = [
	{ kind: "absent" },
	...Arr.map(indices(boxSlots), (count): BoxOwner => ({ kind: "counted", count }))
]

/** How many rows a box's slot holds: none, one or two. */
const slotHeld = [0, 1, 2] as const

export const boxGen: Gen<Box> = (source) => ({
	owner: source.draw(element(boxOwners)),
	held: Arr.map(indices(boxSlots), () => source.draw(element(slotHeld)))
})

/**
 * A box's state: its rows numbered in slot order, each holding the successor the host draws at its slot in its owner's
 * count (theorem.ts successorOf), its own slot under no owner.
 */
export const storedOfBox = (box: Box): Stored => {
	const owner = box.owner
	const rows: Array<FamilyRow> = []
	for (const [at, held] of box.held.entries()) {
		const next = owner.kind === "absent" ? at : successorOf(at, owner.count)
		for (let row = 0; row < held; row++) {
			rows.push({ group: 0, at, next, member: rows.length })
		}
	}
	return {
		owners:
			box.owner.kind === "absent" ? new Map<number, number>() : new Map([[0, box.owner.count]]),
		rows
	}
}

export type BoxFeature =
	| "the theorem holds"
	| `breach ${Breach["kind"]}`
	| `violates ${Constraint}`
	| "a gap above the count"

export type Feature =
	| Shape
	| `form ${Form}`
	| "committed"
	| "refused at a statement"
	| "refused at commit"
	| `refused by ${Constraint}`
	| "a misordered shrink"
	| "a misorder that commits"
	| "a successor before its predecessor"
	| "an empty family"
	| "a long family"

const space: ProgramSpace = {
	families: { owners: { min: 0, max: 3 }, long: { min: 3, max: 6 } },
	steps: { min: 1, max: 8 }
}

/** Programs over families of either shape. */
const drawnPrograms: Gen<Program> = (source) =>
	source.draw(programGen(source.draw(element(SHAPES)), space))

/** The situations the program property must reach, each a feature or a shape's pair with one. */
export const programSituations = [
	"ordered",
	"counted",
	"form create",
	"form append",
	"form remove",
	"form insert-at",
	"form swap",
	"form replace",
	"form drop",
	"form count-edit",
	"form beyond",
	"form gap",
	"form twice",
	"form orphan",
	"form misorder",
	"committed",
	"refused at a statement",
	"refused at commit",
	"refused by identity",
	"refused by key",
	"refused by holding",
	"refused by last",
	"refused by closure",
	"a misordered shrink",
	"a misorder that commits",
	"a successor before its predecessor",
	"an empty family",
	"a long family",
	["ordered", "form remove"],
	["counted", "form remove"],
	["ordered", "refused by closure"],
	["counted", "refused by closure"],
	["ordered", "a misordered shrink"],
	["counted", "a misordered shrink"]
] as const satisfies ReadonlyArray<Reached<Feature>>

/** Every form on: a scripted program's every command applies wherever it has an owner to change. */
const everyForm: Swarm<Form> = fullSwarm([...LAWFUL_FORMS, ...BREAKING_FORMS, "misorder"])

type FamilyMachine = ReturnType<typeof machineOf>

type Step = Program["steps"][number]

/** The model's verdict on `command` run with `parameters` in `model`. */
const judgeOf = <K extends keyof Mutations>(
	machine: FamilyMachine,
	command: K,
	model: Families,
	parameters: Mutations[K]
) => machine.commands[command].judge(model, parameters)

/** The families after a step, as a program's run advances them. */
const afterStep = (machine: FamilyMachine, model: Families, step: Step): Families => {
	const verdict = judgeOf(machine, step.command, model, step.parameters)
	return verdict.kind === "accepted" ? verdict.next : model
}

/** A step a script takes in the families its steps before it leave. */
type Scripted = (machine: FamilyMachine, model: Families) => Gen<Step>

/** A step of `command`, its parameters drawn as the machine draws them. */
const drawnStep =
	<K extends keyof Mutations>(command: K) =>
	(
		machine: FamilyMachine,
		model: Families
	): Gen<Readonly<{ command: K; parameters: Mutations[K] }>> =>
		map(machine.commands[command].parameters(model), (parameters) => ({ command, parameters }))

/** The first family of `model` with at least `least` members. */
const familyWith = (model: Families, least: number) =>
	defined(
		Option.getOrUndefined(Arr.findFirst(model, (f) => f.members.length >= least)),
		`a family of ${least} members or more`
	)

/** A count edit raising the first family's count past its last member: its last slot holds none (a gap). */
const countRaised: Scripted = (_machine, model) => {
	const f = familyWith(model, 0)
	return constant<Step>({
		command: "count-edit",
		parameters: {
			statements: [{ kind: "count", owner: f.owner, count: f.members.length + 1 }],
			breaks: "gap"
		}
	})
}

/** The first member of a family of two or more deleted alone: the member after it has no predecessor (a gap). */
const firstDeleted: Scripted = (_machine, model) =>
	constant<Step>({
		command: "gap",
		parameters: {
			statements: [
				{
					kind: "delete",
					members: [Arr.headNonEmpty(nonEmpty(familyWith(model, 2).members, "members"))]
				}
			],
			breaks: "gap"
		}
	})

/** A lawful mutation of `form`, drawn as the machine draws it, sent with the statement `first` picks moved first. */
const movedFirst =
	(form: "remove" | "insert-at", first: (s: MutationStatement) => boolean): Scripted =>
	(machine, model) =>
	(source) => {
		const lawful = source.draw(machine.commands[form].parameters(model))
		const at = defined(
			Option.getOrUndefined(Arr.findFirstIndex(lawful.statements, first)),
			`a ${form} sends the statement moved first`
		)
		const moved = defined(lawful.statements[at], "the moved statement")
		return {
			command: "misorder",
			parameters: {
				form,
				prescribed: lawful.statements,
				statements: [moved, ...Arr.remove(lawful.statements, at)],
				after: lawful.after
			}
		}
	}

/**
 * A remove sent with its count first, the count lowered before the rows past it go: a misordered shrink, which a counted
 * family, whose closure is deferred, commits.
 */
const shrinkFirst = movedFirst("remove", (s) => s.kind === "count")

/** An insert-at sent with its insert first: the members it moves inserted while they stand, which the identity refuses. */
const insertFirst = movedFirst("insert-at", (s) => s.kind === "insert")

/** A family of two members created by one insert listing its second member's row first. */
const successorFirstCreate: Scripted = (_machine, model) => {
	const owner = Arr.reduce(model, 0, (most, f) => Math.max(most, f.owner + 1))
	const first = Arr.reduce(
		Arr.flatMap(model, (f) => f.members),
		0,
		(most, m) => Math.max(most, m + 1)
	)
	const [low, high] = familyRowsFrom(owner, [first, first + 1], 0, 2)
	return constant<Step>({
		command: "create",
		parameters: {
			statements: [
				{ kind: "create", owner, count: 2 },
				{ kind: "insert", rows: [defined(high, "the second row"), defined(low, "the first row")] }
			],
			after: [...model, { owner, members: [first, first + 1] }]
		}
	})
}

/** Families of the lengths `lengths`, owners from 0, members numbered in order. */
const familiesOf = (lengths: ReadonlyArray<number>): Families =>
	Arr.mapAccum(lengths, 0, (next, length, owner) => [
		next + length,
		{ owner, members: Arr.map(indices(length), (i) => next + i) }
	])[1]

/**
 * A program over families of `shape` (either, where none is named) from families of `lengths`, every form on, that runs
 * `script` first, each step built in the families the steps before it leave, and then any program from where it leaves
 * them, no longer in all than a drawn program.
 */
const scripted =
	(
		shape: Option.Option<Shape>,
		lengths: ReadonlyArray<number>,
		script: Arr.NonEmptyReadonlyArray<Scripted>
	): Gen<Program> =>
	(source) => {
		const drawnShape = Option.getOrElse(shape, () => source.draw(element(SHAPES)))
		const families = familiesOf(lengths)
		const machine = machineOf(drawnShape, families, everyForm)
		const [model, steps] = Arr.mapAccum(script, families, (m, next) => {
			const step = source.draw(next(machine, m))
			return [afterStep(machine, m, step), step] as const
		})
		const rest = source.draw(
			program(
				{ ...machine, initial: model },
				{ min: 0, max: space.steps.max - script.length },
				fullSwarm(Struct.keys(machine.commands))
			)
		)
		return { shape: drawnShape, families, forms: everyForm, steps: [...steps, ...rest] }
	}

const either = Option.none<Shape>()
const ordered = Option.some<Shape>("ordered")
const counted = Option.some<Shape>("counted")

/** A situation of the program property. */
type ProgramSituation = (typeof programSituations)[number]

/** The features the program property must reach in each shape: a remove, the closure's refusal, a misordered shrink. */
type PairedFeature = Extract<ProgramSituation, readonly [Shape, Feature]>[1]

/**
 * The program that reaches each situation that names no shape: a shape's drawn programs; each form run once on a
 * family it can change; a lawful append committed; a twice refused at its statement by the key; an orphan refused at
 * commit by the holding reference; a count raised past the last member refused by the last slot's; the first of two
 * members deleted refused by the closure; an insert-at sending its insert first refused by the identity; a remove
 * sending its count first, a misordered shrink, which commits in the counted shape; a create inserting its second
 * member first; an empty family and a long one beside any program.
 */
const aimAt: Readonly<Record<Extract<ProgramSituation, string>, Gen<Program>>> = {
	ordered: programGen("ordered", space),
	counted: programGen("counted", space),
	"form create": scripted(either, [], [drawnStep("create")]),
	"form append": scripted(either, [1], [drawnStep("append")]),
	"form remove": scripted(either, [2], [drawnStep("remove")]),
	"form insert-at": scripted(ordered, [2], [drawnStep("insert-at")]),
	"form swap": scripted(ordered, [2], [drawnStep("swap")]),
	"form replace": scripted(either, [2], [drawnStep("replace")]),
	"form drop": scripted(either, [1], [drawnStep("drop")]),
	"form count-edit": scripted(either, [1], [drawnStep("count-edit")]),
	"form beyond": scripted(either, [1], [drawnStep("beyond")]),
	"form gap": scripted(either, [2], [drawnStep("gap")]),
	"form twice": scripted(either, [1], [drawnStep("twice")]),
	"form orphan": scripted(either, [1], [drawnStep("orphan")]),
	"form misorder": scripted(either, [2], [drawnStep("misorder")]),
	committed: scripted(either, [1], [drawnStep("append")]),
	"refused at a statement": scripted(either, [1], [drawnStep("twice")]),
	"refused at commit": scripted(either, [1], [drawnStep("orphan")]),
	"refused by identity": scripted(ordered, [2], [insertFirst]),
	"refused by key": scripted(either, [1], [drawnStep("twice")]),
	"refused by holding": scripted(either, [1], [drawnStep("orphan")]),
	"refused by last": scripted(either, [1], [countRaised]),
	"refused by closure": scripted(either, [2], [firstDeleted]),
	"a misordered shrink": scripted(either, [2], [shrinkFirst]),
	"a misorder that commits": scripted(counted, [2], [shrinkFirst]),
	"a successor before its predecessor": scripted(either, [], [successorFirstCreate]),
	"an empty family": scripted(either, [0], [drawnStep("create")]),
	"a long family": scripted(either, [3], [drawnStep("append")])
}

/** The program that reaches each paired feature in `shape`: a remove, the first of two deleted, a misordered shrink. */
const pairedAt = (shape: Shape): Readonly<Record<PairedFeature, Gen<Program>>> => ({
	"form remove": scripted(Option.some(shape), [2], [drawnStep("remove")]),
	"refused by closure": scripted(Option.some(shape), [2], [firstDeleted]),
	"a misordered shrink": scripted(Option.some(shape), [2], [shrinkFirst])
})

/** The program that reaches a situation: aimAt's, or a shape's pair pairedAt's. */
const programAt = (situation: ProgramSituation): Gen<Program> =>
	typeof situation === "string" ? aimAt[situation] : pairedAt(situation[0])[situation[1]]

/** Family programs, aimed at each situation by the program that reaches it (programAt). */
export const programs: Steered<Program, Feature> = steeredAtList(
	drawnPrograms,
	Arr.map(programSituations, (situation) => [situation, programAt(situation)] as const)
)

/** Every state the statements leave, from the families' own, none checked. */
const statesOf = (
	before: Families,
	statements: ReadonlyArray<MutationStatement>
): Arr.NonEmptyReadonlyArray<Stored> => Arr.scan(statements, storedOf(before), applied)

/** Whether the statements are in the order every change sends them. */
const inPlace = (statements: ReadonlyArray<MutationStatement>): boolean =>
	Arr.every(
		statements,
		(s, i) => i === 0 || sendPlace[Arr.getUnsafe(statements, i - 1).kind] <= sendPlace[s.kind]
	)

/** Whether an insert lists a row before the row one slot below it in its group. */
const successorFirst = (statements: ReadonlyArray<MutationStatement>): boolean =>
	Arr.some(
		statements,
		(s) =>
			s.kind === "insert" &&
			Arr.some(s.rows, (r, i) =>
				Arr.some(s.rows.slice(i + 1), (q) => q.group === r.group && q.at === r.at - 1)
			)
	)

/** A drawn or reached state: the theorem reads it back as its families, and it breaks no constraint. */
const judgeBefore = (before: Families): void => {
	assert.deepEqual(
		succeeded(theorem(storedOf(before))),
		before,
		"the theorem reads a committed state back as its families"
	)
	assert.deepEqual(familyViolations(storedOf(before)), [], "a committed state breaks no constraint")
}

/** Whether every row holds the successor the host draws at its slot in its owner's count, every row of an owner. */
const drawnSuccessors = (state: Stored): boolean =>
	Arr.every(state.rows, (r) => {
		const count = state.owners.get(r.group)
		return count !== undefined && r.next === successorOf(r.at, count)
	})

/**
 * Any state, however reached: one that breaks no constraint satisfies the theorem, and one the theorem holds of whose
 * every successor is its slot's breaks no constraint but, possibly, the member key, which the theorem does not read.
 */
const judgeState = (state: Stored): void => {
	const found = familyViolations(state)
	const read = theorem(state)
	if (found.length === 0) {
		succeeded(read, "a state that breaks no constraint satisfies the theorem")
	}
	if (Result.isSuccess(read) && drawnSuccessors(state)) {
		assert.deepEqual(
			Arr.filter(found, (v) => v.constraint !== "identity"),
			[],
			"a state the theorem holds of, every successor its slot's, breaks no constraint of the lowering"
		)
	}
}

const noteOutcome = (c: Case<Feature>, shape: Shape, outcome: Outcome): void => {
	switch (outcome.kind) {
		case "committed":
			c.note("committed")
			return
		case "refused":
			c.note(outcome.moment.kind === "statement" ? "refused at a statement" : "refused at commit")
			for (const v of outcome.violations) {
				c.note(`refused by ${v.constraint}`)
				c.pair(shape, `refused by ${v.constraint}`)
			}
	}
}

export const judgesOf = (shape: Shape, c: Case<Feature>): Judges<never, never> => ({
	lawful: (form, m, before, after) =>
		Effect.sync(() => {
			c.note(`form ${form}`)
			c.pair(shape, `form ${form}`)
			judgeBefore(before)
			assert.ok(
				inPlace(m.statements),
				"a lawful mutation sends deletes, then moves, then seams, then the count, then inserts"
			)
			const outcome = run(shape, before, m.statements)
			assert.deepEqual(
				outcome,
				{ kind: "committed", after: m.after },
				"a lawful mutation commits to the families it states"
			)
			assert.deepEqual(after, m.after, "the machine advances to them")
			const states = statesOf(before, m.statements)
			assert.deepEqual(
				succeeded(theorem(Arr.lastNonEmpty(states))),
				m.after,
				"the theorem reads them from the state the statements leave"
			)
			for (const state of states) {
				judgeState(state)
			}
			noteOutcome(c, shape, outcome)
			if (successorFirst(m.statements)) {
				c.note("a successor before its predecessor")
			}
		}),
	breaking: (form, m, before, after) =>
		Effect.sync(() => {
			c.note(`form ${form}`)
			judgeBefore(before)
			const states = statesOf(before, m.statements)
			assert.ok(
				theorem(Arr.lastNonEmpty(states)).pipe(
					failed,
					Arr.some((b) => b.kind === m.breaks)
				),
				`a ${form} leaves a ${m.breaks}`
			)
			const outcome = run(shape, before, m.statements)
			assertVariant(outcome, "kind", "refused", `a ${form} is refused`)
			assert.deepEqual(after, before, "a refused mutation leaves the families as they were")
			for (const state of states) {
				judgeState(state)
			}
			noteOutcome(c, shape, outcome)
		}),
	misordered: (m, before, after) =>
		Effect.sync(() => {
			c.note("form misorder")
			judgeBefore(before)
			assert.ok(inPlace(m.prescribed), "its lawful mutation's statements are in order")
			assert.ok(!inPlace(m.statements), "a misorder sends them out of order")
			unorderedEqual(
				m.statements,
				m.prescribed,
				"a misorder sends the lawful mutation's statements"
			)
			assert.deepEqual(
				run(shape, before, m.prescribed),
				{ kind: "committed", after: m.after },
				"the lawful order commits to the families the misorder states"
			)
			const outcome = run(shape, before, m.statements)
			switch (outcome.kind) {
				case "committed":
					c.note("a misorder that commits")
					assert.deepEqual(
						outcome.after,
						m.after,
						"a misorder commits only to what its lawful order does"
					)
					assert.deepEqual(after, m.after, "the machine advances to it")
					break
				case "refused":
					assert.deepEqual(after, before, "a refused mutation leaves the families as they were")
					break
			}
			const lowered = firstIndex(
				m.statements,
				(s) =>
					s.kind === "count" &&
					s.count <
						Arr.findFirst(before, (f) => f.owner === s.owner).pipe(Option.getOrUndefined, defined)
							.members.length
			)
			if (
				lowered !== undefined &&
				Arr.some(m.statements.slice(lowered + 1), (s) => s.kind === "delete" || s.kind === "move")
			) {
				c.note("a misordered shrink")
				c.pair(shape, "a misordered shrink")
				assert.ok(
					!(
						outcome.kind === "refused" &&
						outcome.moment.kind === "statement" &&
						outcome.moment.index === lowered
					),
					"a count lowered before the rows above it go breaks nothing at its update: no constraint a statement's end checks reads the count, and no row holds it"
				)
			}
			for (const state of statesOf(before, m.statements)) {
				judgeState(state)
			}
			noteOutcome(c, shape, outcome)
		})
})
