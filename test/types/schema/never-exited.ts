import { defined } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, String as Str } from "effect"
import { closedChangeRefusals, keptDeleteRefusal, type Refused } from "#compiler/core/refusals.ts"
import { preludeAt, preludeFrom, preludeModule } from "#test/support/prelude.ts"
import { batchOwned, caseOwned, type Entry, type Program } from "#test/support/types/batch/batch.ts"

/**
 * The never-exited program: empty(name, exited(R)) and the writes of a schema that states it, under the directive the
 * type-test batch disarms exactly where the rule refuses it. The rule, the oracle: exited(R) is a transition of a
 * relation its schema opens (types/schema/schema.ts TransitionsOpen) and keys by scalars (schema/api.ts ScalarKeyed),
 * and empty(name, source) takes a transition; a schema stating empty(name, exited(R)) keeps R, so a delete of R, a
 * deleteWhere of R and a delete of a relation whose family R is are refused (types/changeset EditOf IsKept), where a put
 * or an update of R, and every write of a schema that keeps nothing, is admitted; an update of a closed relation is
 * refused as a put of one is. Each statement is a cell of the box.
 */

/** A cell: what it states, its statement, and the rule's verdict, a refusal its types name or one they name none of. */
interface NeverExitedCase {
	readonly what: string
	readonly statement: string
	readonly verdict:
		| { readonly kind: "admitted" }
		| { readonly kind: "refusal"; readonly refusal: Refused }
		| { readonly kind: "refused"; readonly why: string }
}

const admitted = { kind: "admitted" } as const
const kept = { kind: "refusal", refusal: keptDeleteRefusal } as const

const boxCases: ReadonlyArray<NeverExitedCase> = [
	{
		what: "a schema keeping an open relation keyed by scalars",
		statement:
			'schema("Keeps", [Sign], [learner, mutable(Sign), empty("SignsKept", exited(Sign))])',
		verdict: admitted
	},
	{
		what: "a schema stating a closed relation's transition",
		statement: 'schema("Closes", [Note], [learner, empty("NotesKept", exited(Note))])',
		verdict: {
			kind: "refusal",
			refusal:
				"a transition of an open relation: entered(R), step(R) and exited(R) read a relation mutable(R) opens inside its unit, and a closed relation's facts are never changed or deleted"
		}
	},
	{
		what: "the transition of a relation keyed by a range",
		statement: "exited(Lease)",
		verdict: {
			kind: "refusal",
			refusal:
				"a transition of a relation keyed by scalars: a range key's put displaces the rows its range overlaps at other keys, so no row keeps its key across a change"
		}
	},
	{
		what: "an empty law over a relation itself",
		statement: 'empty("SignsNone", Sign)',
		verdict: { kind: "refused", why: "empty takes a transition" }
	},
	{
		what: "a put of a kept relation",
		statement: "ChangeSet.empty(Kept).put(Sign, [])",
		verdict: admitted
	},
	{
		what: "an update of a kept relation",
		statement: "ChangeSet.empty(Kept).update(Sign, [])",
		verdict: admitted
	},
	{
		what: "an update of a closed relation",
		statement: "ChangeSet.empty(Closes).update(Note, [])",
		verdict: { kind: "refusal", refusal: closedChangeRefusals.update }
	},
	{
		what: "a delete of a kept relation",
		statement: "ChangeSet.empty(Kept).delete(Sign, [])",
		verdict: kept
	},
	{
		what: "a deleteWhere of a kept relation",
		statement: 'ChangeSet.empty(Kept).deleteWhere({ Sign: { child: param("child", Child) } })',
		verdict: kept
	},
	{
		what: "a delete of the owner of a kept relation's family, which removes its rows with it",
		statement: "ChangeSet.empty(Kept).delete(Sitting, [])",
		verdict: kept
	},
	{
		what: "a delete of a relation of a schema that keeps nothing",
		statement: "ChangeSet.empty(Open).delete(Sign, [])",
		verdict: admitted
	},
	{
		what: "a delete of the family's owner in a schema that keeps nothing",
		statement: "ChangeSet.empty(Open).delete(Sitting, [])",
		verdict: admitted
	}
]

/** The cells of neverExitedBox, minted as a dictionary in its door (test/types/schema/never-exited.dictionary.ts). */
export const neverExitedBoxItems: Arr.NonEmptyReadonlyArray<NeverExitedCase> = [
	defined(boxCases[0], "a case of the never-exited box"),
	...Arr.drop(boxCases, 1)
]

/** A cell's directive, where the rule refuses it. */
const directiveOf = (c: NeverExitedCase): ReadonlyArray<string> => {
	switch (c.verdict.kind) {
		case "admitted":
			return []
		case "refusal":
			return [`// @ts-expect-error -- refusal: ${c.verdict.refusal}`]
		case "refused":
			return [`// @ts-expect-error -- refused: ${c.verdict.why}`]
	}
}

const caseBlock = (c: NeverExitedCase, index: number): ReadonlyArray<string> => [
	`// ${c.what}`,
	...directiveOf(c),
	`export const c${index} = ${c.statement}`,
	""
]

/** The program's prelude (test/support/programs/never-exited.ts). */
const prelude = await Effect.runPromise(preludeAt("test/support/programs/never-exited.ts"))

/**
 * Sign, an open relation keyed by scalars, Mark, a counted member of Sitting, Note, closed, and Lease, keyed by a range,
 * each under the unit Learner over child; Kept keeps Sign and Mark, Open keeps nothing, and Closes leaves Note closed.
 */
const neverExitedHeader = `const childKey = Symbol("Child")
export const Child = domain(childKey, "Child", int8)
export const Sitting = relation("Sitting", { child: Child, n: drawn(natural) }, ["child"])
export const Sign = relation("Sign", { child: Child, at: int8, last: int8 }, ["child", "at"])
export const Mark = relation("Mark", { child: Child, at: int8 }, ["child", "at"])
export const Note = relation("Note", { child: Child, at: int8 }, ["child", "at"])
export const Lease = relation("Lease", { child: Child, during: range(int8) }, ["child", "during"])
export const learner = unit("Learner", { child: Child }, "keyed")
export const Kept = schema("Kept", [Sitting, Sign, Mark], [learner, counted(on(Mark, "child"), fin(Sitting, "n")), mutable(Sitting), mutable(Sign), mutable(Mark), empty("SignsKept", exited(Sign)), empty("MarksKept", exited(Mark))])
export const Closes = schema("Closes", [Sign, Note], [learner, mutable(Sign)])
export const Open = schema("Open", [Sitting, Sign, Mark], [learner, counted(on(Mark, "child"), fin(Sitting, "n")), mutable(Sitting), mutable(Sign), mutable(Mark)])
`

/** The program over a batch's cells, its imports read through its prelude as `entry` reaches it. */
export const neverExitedProgram = (
	cells: Arr.NonEmptyReadonlyArray<NeverExitedCase>,
	entry: Entry
): Program => [
	preludeModule(
		"index.ts",
		"// Generated by test/types/schema/never-exited.ts: empty(name, exited(R)) and the writes of a schema keeping R.",
		preludeFrom(prelude, entry),
		[
			{ owner: batchOwned, lines: Str.split(neverExitedHeader, "\n") },
			...Arr.map(cells, (c, at) => ({ owner: caseOwned(at), lines: caseBlock(c, at) }))
		]
	)
]
