import { defined } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, String as Str } from "effect"
import type { Refused } from "#compiler/core/refusals.ts"
import { preludeAt, preludeFrom, preludeModule } from "#test/support/prelude.ts"
import { batchOwned, caseOwned, type Entry, type Program } from "#test/support/types/batch/batch.ts"

/**
 * The transitions program: laws over entered(R), step(R) and exited(R), under the directive the type-test batch disarms
 * exactly where the rule refuses it. The rule, the oracle: entered(R) and exited(R) show R's heading, step(R) its key
 * once and every other field f as old_<f> and new_<f> (types/schema/statements.ts TransitionHeading), refused over a
 * relation every field of which is its key or one whose key field is so spelled (Steppable); check, select, on and key
 * read a transition as they read a relation; a containment into a transition reads one on its source too and mirrors
 * none (TransitionTarget, MirrorsNoTransition); and a schema states a transition of a relation it opens alone, and a step
 * of one it keeps (types/schema/schema.ts TransitionsOpen). Each statement is a cell of the box.
 */

/** A cell: what it states, its statement, and the rule's verdict, a refusal its types name or one they name none of. */
interface TransitionsCase {
	readonly what: string
	readonly statement: string
	readonly verdict:
		| { readonly kind: "admitted" }
		| { readonly kind: "refusal"; readonly refusal: Refused }
		| { readonly kind: "refused"; readonly why: string }
}

const admitted = { kind: "admitted" } as const

const boxCases: ReadonlyArray<TransitionsCase> = [
	{
		what: "step(R)'s heading: its key once, every other field as old_<f> and new_<f>",
		statement: 'check("Grows", step(Sign), (s) => Logic.ge(s.new_last, s.old_last))',
		verdict: admitted
	},
	{
		what: "step(R)'s heading holds no field under its own name but the key's",
		statement: 'check("Bare", step(Sign), (s) => Logic.ge(s.last, 0n))',
		verdict: { kind: "refusal", refusal: "a schema predicate reads no parameter" }
	},
	{
		what: "entered(R)'s heading is R's",
		statement: 'check("Starts", entered(Sign), (s) => Logic.eq(s.last, 0n))',
		verdict: admitted
	},
	{
		what: "a selection of a step as a containment's source, in a relation's side",
		statement:
			'contained(on(select(step(Sign), (s) => Logic.ne(s.new_last, s.old_last)), "child", "new_last"), on(Window, "child", "at"))',
		verdict: admitted
	},
	{
		what: "a key over a transition",
		statement: 'key(on(entered(Sign), "child"))',
		verdict: admitted
	},
	{
		what: "a transition contained in a transition",
		statement: 'contained(on(entered(Mark), "child", "at"), on(entered(Sign), "child", "at"))',
		verdict: admitted
	},
	{
		what: "a relation's side contained in a transition's",
		statement: 'contained(on(Mark, "child", "at"), on(entered(Sign), "child", "at"))',
		verdict: {
			kind: "refusal",
			refusal:
				"a containment into a transition reads a transition on its source too: a transition is read only positively, and a state's tuples are no one call's change"
		}
	},
	{
		what: "mirrors over a transition",
		statement: 'mirrors(on(entered(Mark), "child", "at"), on(Window, "child", "at"))',
		verdict: {
			kind: "refusal",
			refusal:
				"mirrors over a transition: a transition is read only positively, so state each containment from it apart"
		}
	},
	{
		what: "step of a relation all of whose fields are its key",
		statement: "step(Window)",
		verdict: {
			kind: "refusal",
			refusal:
				"step(R) of a relation with a field outside its primary key: a relation all of whose fields are its key never changes a row at a key"
		}
	},
	{
		what: "step of a relation whose key field is spelled old_<f> of another field",
		statement: "step(Odd)",
		verdict: {
			kind: "refusal",
			refusal:
				"step(R) of a relation no key field of which is named old_<f> or new_<f> of another of its fields: step(R) names each other field f's two values so"
		}
	},
	{
		what: "empty over a step",
		statement: 'empty("Still", step(Mark))',
		verdict: admitted
	},
	{
		what: "a schema stating step laws over a kept relation",
		statement:
			'schema("Steps", [Sign], [learner, mutable(Sign), empty("SignsKept", exited(Sign)), check("Grows", step(Sign), (s) => Logic.ge(s.new_last, s.old_last))])',
		verdict: admitted
	},
	{
		what: "a schema stating a step law over a relation it does not keep",
		statement:
			'schema("Unkept", [Sign], [learner, mutable(Sign), check("Grows", step(Sign), (s) => Logic.ge(s.new_last, s.old_last))])',
		verdict: {
			kind: "refusal",
			refusal:
				"a step law over a relation whose rows are kept: step(R) needs empty(name, exited(R)) beside it, or a key deleted and inserted again escapes every step law"
		}
	},
	{
		what: "a schema stating a law over a closed relation's entries",
		statement:
			'schema("Closed", [Window], [learner, check("Opens", entered(Window), (w) => Logic.ge(w.at, 0n))])',
		verdict: {
			kind: "refusal",
			refusal:
				"a transition of an open relation: entered(R), step(R) and exited(R) read a relation mutable(R) opens inside its unit, and a closed relation's facts are never changed or deleted"
		}
	}
]

/** The cells of transitionsBox, minted as a dictionary in its door (test/types/schema/transitions.dictionary.ts). */
export const transitionsBoxItems: Arr.NonEmptyReadonlyArray<TransitionsCase> = [
	defined(boxCases[0], "a case of the transitions box"),
	...Arr.drop(boxCases, 1)
]

/** A cell's directive, where the rule refuses it. */
const directiveOf = (c: TransitionsCase): ReadonlyArray<string> => {
	switch (c.verdict.kind) {
		case "admitted":
			return []
		case "refusal":
			return [`// @ts-expect-error -- refusal: ${c.verdict.refusal}`]
		case "refused":
			return [`// @ts-expect-error -- refused: ${c.verdict.why}`]
	}
}

const caseBlock = (c: TransitionsCase, index: number): ReadonlyArray<string> => [
	`// ${c.what}`,
	...directiveOf(c),
	`export const c${index} = ${c.statement}`,
	""
]

/** The program's prelude (test/support/programs/transitions.ts). */
const prelude = await Effect.runPromise(preludeAt("test/support/programs/transitions.ts"))

/**
 * Sign and Mark, open in the unit Learner over child; Window, every field its key; Odd, whose key field old_v is
 * old_<f> of its field v.
 */
const transitionsHeader = `const childKey = Symbol("Child")
export const Child = domain(childKey, "Child", int8)
export const Sign = relation("Sign", { child: Child, at: int8, last: int8 }, ["child", "at"])
export const Mark = relation("Mark", { child: Child, at: int8, v: int8 }, ["child", "at"])
export const Window = relation("Window", { child: Child, at: int8 }, ["child", "at"])
export const Odd = relation("Odd", { child: Child, old_v: int8, v: int8 }, ["child", "old_v"])
export const learner = unit("Learner", { child: Child }, "keyed")
`

/** The program over a batch's cells, its imports read through its prelude as `entry` reaches it. */
export const transitionsProgram = (
	cells: Arr.NonEmptyReadonlyArray<TransitionsCase>,
	entry: Entry
): Program => [
	preludeModule(
		"index.ts",
		"// Generated by test/types/schema/transitions.ts: laws over entered(R), step(R) and exited(R).",
		preludeFrom(prelude, entry),
		[
			{ owner: batchOwned, lines: Str.split(transitionsHeader, "\n") },
			...Arr.map(cells, (c, at) => ({ owner: caseOwned(at), lines: caseBlock(c, at) }))
		]
	)
]
