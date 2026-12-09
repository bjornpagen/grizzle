/** What over.test.ts reads: its schemas, roles and programs, and the levels each role holds. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { natural } from "#compiler/public/fields.ts"
import { relation, role, schema, wholeEntriesOf } from "#compiler/public/schema.ts"
import {
	changeSetOver as ChangeSet,
	changeSetState,
	type ChangeSetValue
} from "#compiler/write/changeset/value.ts"

const Sitting = relation("Sitting", { number: natural }, ["number"])
const Root = schema("Root", [Sitting], [])
const Gradebook = relation("Gradebook", { number: natural }, ["number"])
const Graded = schema.extend([Root], "Graded", [Gradebook], [])
const Note = relation("Note", { number: natural }, ["number"])
const Elsewhere = schema("Elsewhere", [Note], [])

/**
 * What a program is taken over: RootWriter and GradedWriter, full roles over Root and Graded; SittingWriter, a role over
 * Graded holding Root's relation alone, whose levels are Root's; ElsewhereWriter, a full role over a schema of which
 * neither program's is a level; Root and Graded themselves, schemas; and Sitting, a relation, which is no level.
 */
const overs = [
	"RootWriter",
	"GradedWriter",
	"SittingWriter",
	"ElsewhereWriter",
	"Root itself",
	"Graded itself",
	"Sitting, a relation"
] as const
type Over = (typeof overs)[number]

const values: { readonly [O in Over]: unknown } = {
	RootWriter: role(Root, "root_writer", wholeEntriesOf(Root), {
		writes: { Sitting: "insert" },
		contexts: [],
		scope: {}
	}),
	GradedWriter: role(Graded, "graded_writer", wholeEntriesOf(Graded), {
		writes: { Sitting: "insert", Gradebook: "insert" },
		contexts: [],
		scope: {}
	}),
	SittingWriter: role(
		Graded,
		"sitting_writer",
		{ Sitting },
		{ writes: { Sitting: "insert" }, contexts: [], scope: {} }
	),
	ElsewhereWriter: role(Elsewhere, "elsewhere_writer", wholeEntriesOf(Elsewhere), {
		writes: { Note: "insert" },
		contexts: [],
		scope: {}
	}),
	"Root itself": Root,
	"Graded itself": Graded,
	"Sitting, a relation": Sitting
}

/** The level a program is written over. */
const levels = ["Root", "Graded"] as const
type ProgramLevel = (typeof levels)[number]

const programs: { readonly [L in ProgramLevel]: ChangeSetValue } = {
	Root: ChangeSet.empty(Root).insert(Sitting, []),
	Graded: ChangeSet.empty(Graded).insert(Gradebook, [])
}

/**
 * The engine's level rule, as the specification states it (docs/schema.md "A program over whatever role it is given"):
 * each target's levels among the programs', a schema's itself and every level below it, a full role's base and every
 * level below it, a role holding a lower level whole that level and every level below it; none for a relation, which
 * is no level.
 */
export const levelsOf = (over: Over): ReadonlyArray<ProgramLevel> => {
	switch (over) {
		case "RootWriter":
		case "SittingWriter":
		case "Root itself":
			return ["Root"]
		case "GradedWriter":
		case "Graded itself":
			return ["Graded", "Root"]
		case "ElsewhereWriter":
		case "Sitting, a relation":
			return []
	}
}

/** A case: a program over one level, taken over one role or value. */
interface OverCase {
	readonly over: Over
	readonly program: ProgramLevel
}

/** Every target under every program: 7 × 2 cases. */
export const overCaseGen: Gen<OverCase> = (source) => ({
	over: source.draw(element(overs)),
	program: source.draw(element(levels))
})

/** The case's program taken over its target (ChangeSet.over). */
export const overOf = (c: OverCase): ChangeSetValue =>
	ChangeSet.over(values[c.over], programs[c.program])

/** The case's program unioned with the empty ChangeSet over its target: what ChangeSet.over is. */
export const unionOf = (c: OverCase): ChangeSetValue =>
	ChangeSet.union(ChangeSet.empty(values[c.over]), programs[c.program])

/** Whether a ChangeSet is over the case's target itself: the level it is built over is the target's value. */
export const isOverItsTarget = (c: OverCase, cs: ChangeSetValue): boolean =>
	changeSetState(cs)?.over.value === values[c.over]
