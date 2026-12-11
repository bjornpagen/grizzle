/**
 * Laws over transitions at the schema door (schema/statements.ts, schema/own.ts #transitionLaw, #checkTransitions): a
 * step law needs its relation kept, empty(name, exited(R)), else a key deleted and inserted again escapes it
 * (`stepUnkept`); step(R) needs a field outside R's key (`stepOfKey`) and no key field spelled as old_<f> or new_<f> of
 * another field (`stepNames`); a transition is an open relation's, a check over one included (`closedTransition`); and
 * a relation's side contained in a transition's, or mirrors over one, is refused where it is built, a transition being
 * read only positively. Each is refused as the types refuse it (test/types/schema/transitions.test.ts), naming the
 * statement and the relation; a schema stating step laws over a kept relation is admitted.
 *
 * Features: each refusal, and the lawful schema admitted.
 */
import { assert } from "@bjornpagen/testing/assert"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { isCompileError } from "#compiler/core/errors.ts"
import type { Refused } from "#compiler/core/refusals.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int8 } from "#compiler/public/fields.ts"
import {
	check,
	empty,
	entered,
	exited,
	relation,
	type Statement,
	step,
	unit
} from "#compiler/public/schema.ts"
import { schemaBuilder } from "#compiler/schema/schema.ts"
import {
	containedBuilder,
	mirrorsBuilder,
	mutableBuilder,
	onBuilder,
	transitionBuilder
} from "#compiler/schema/statements.ts"
import { refused, succeeded } from "#test/support/assert.ts"
import { checkedIn } from "#test/support/policy.ts"

const Sign = relation("Sign", { child: int8, at: int8, last: int8 }, ["child", "at"])
const Window = relation("Window", { child: int8, at: int8 }, ["child", "at"])
const Odd = relation("Odd", { child: int8, old_v: int8, v: int8 }, ["child", "old_v"])
const learner = unit("Learner", { child: int8 }, "keyed")

/** That a sign's `last` never falls across its step. */
const grows = check("Grows", step(Sign), (s) => Logic.ge(s.new_last, s.old_last))

/** The schema's faults, by the kind each names; and the two statements refused where they are built. */
const faults = ["stepUnkept", "stepOfKey", "stepNames", "closedTransition"] as const
type Fault = (typeof faults)[number]
const cases = [...faults, "state in a transition", "mirrors over a transition", "admitted"] as const
type Which = (typeof cases)[number]

const caseGen: Gen<Which> = (source) => source.draw(element(cases))

/** The schema stating each fault, the relation it names, and the statement it is refused at. */
const faulted: {
	readonly [F in Fault]: {
		readonly statements: ReadonlyArray<Statement>
		readonly relation: string
		readonly statement: string
	}
} = {
	stepUnkept: {
		statements: [learner, mutableBuilder(Sign, []), grows],
		relation: "Sign",
		statement: "check Grows over step(Sign)"
	},
	stepOfKey: {
		statements: [
			learner,
			mutableBuilder(Window, []),
			empty("WindowsKept", exited(Window)),
			empty("Still", transitionBuilder("step", Window, []))
		],
		relation: "Window",
		statement: "empty Still over step(Window)"
	},
	stepNames: {
		statements: [
			learner,
			mutableBuilder(Odd, []),
			empty("OddsKept", exited(Odd)),
			empty("Still", transitionBuilder("step", Odd, []))
		],
		relation: "Odd",
		statement: "empty Still over step(Odd)"
	},
	closedTransition: {
		statements: [learner, check("Opens", entered(Window), (w) => Logic.ge(w.at, 0n))],
		relation: "Window",
		statement: "check Opens over entered(Window)"
	}
}

/** Whether a thrown value is the refusal `refusal` (core/errors.ts ruleRefused). */
const refusedWith =
	(refusal: Refused) =>
	(thrown: unknown): boolean =>
		isCompileError(thrown) && thrown.reason._tag === "Refused" && thrown.reason.refusal === refusal

/** A schema stating laws over transitions is refused at its door exactly where it breaks a rule of theirs, naming the statement and the relation. */
export const aLawOverATransitionIsRefusedAtTheSchemaDoorExactlyWhereItBreaksARuleOfTransitions =
	property.exhaust(finite(caseGen), {
		needs: {},
		situations: [...cases],
		check: (_, k) => (which) =>
			Effect.sync(() => {
				switch (which) {
					case "state in a transition":
						assert.throws(
							() =>
								containedBuilder(
									onBuilder(Window, ["child", "at"]),
									onBuilder(entered(Sign), ["child", "at"]),
									[]
								),
							refusedWith(
								"a containment into a transition reads a transition on its source too: a transition is read only positively, and a state's tuples are no one call's change"
							),
							"a relation's side contained in a transition's"
						)
						break
					case "mirrors over a transition":
						assert.throws(
							() =>
								mirrorsBuilder(
									onBuilder(entered(Sign), ["child", "at"]),
									onBuilder(Window, ["child", "at"]),
									[]
								),
							refusedWith(
								"mirrors over a transition: a transition is read only positively, so state each containment from it apart"
							),
							"mirrors over a transition's side"
						)
						break
					case "admitted":
						succeeded(
							checkedIn(
								schemaBuilder(
									"Steps",
									[Sign],
									[learner, mutableBuilder(Sign, []), empty("SignsKept", exited(Sign)), grows],
									[]
								)
							)
						)
						break
					case "stepUnkept":
					case "stepOfKey":
					case "stepNames":
					case "closedTransition": {
						const stated = faulted[which]
						const fault = refused(
							checkedIn(schemaBuilder(which, [Sign, Window, Odd], stated.statements, [])),
							"MalformedDescription",
							`a schema stating ${which}`
						).reason.what
						assert.deepEqual(
							fault,
							{
								kind: "schema",
								fault: { kind: which, statement: stated.statement, relation: stated.relation }
							},
							"the fault, its statement and its relation"
						)
					}
				}
				k.note(which)
			}),
		oracle: {
			kind: "specification",
			name: "a step law over a kept relation with a field outside its key, no key field spelled as a step's, a transition of an open relation alone, read only positively"
		},
		box: "a step law over Sign unkept, a step of the all-key Window and of Odd keyed by old_v, a check over a closed Window's entries, Window's side in a transition, mirrors over one, and step laws over a kept Sign",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/schema/own.ts",
				original: '\t\t\t\tif (t.kind === "step" && !kept.has(t.relation)) {\n',
				replacement: '\t\t\t\tif (t.kind === "step" && kept.has("")) {\n',
				why: "A step law over a relation the schema does not keep is admitted: a key deleted and inserted again escapes it."
			},
			{
				file: "packages/engine/src/schema/own.ts",
				original: "\t\t\tif (payload.length === 0) {\n",
				replacement: "\t\t\tif (payload.length < 0) {\n",
				why: "A step of a relation all of whose fields are its key is admitted, a law over rows that never change at a key."
			}
		]
	})
