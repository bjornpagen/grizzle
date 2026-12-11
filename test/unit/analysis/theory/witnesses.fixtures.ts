/** What the properties of witnesses.test.ts read: its spaces, models and helpers. */

import { array, element, type Gen, int } from "@bjornpagen/testing/gen"
import type { Source } from "@bjornpagen/testing/source"
import { Array as Arr } from "effect"
import {
	type Negation,
	type QueryRule,
	type RuleSide,
	type SideArm,
	type Witness
} from "#compiler/analysis/theory/query.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import { everyFact } from "#compiler/ir/desc.ts"

export const RELATIONS = 3

/** A negated arm as drawn: the relations its matches read, in order, and each arm it negates in turn. */
interface NegatedPlan {
	readonly matches: Arr.NonEmptyReadonlyArray<number>
	readonly negated: ReadonlyArray<Arr.NonEmptyReadonlyArray<number>>
}

/** An arm as drawn: the relations its matches read, in order, and each negated arm's. */
interface ArmPlan {
	readonly matches: Arr.NonEmptyReadonlyArray<number>
	readonly negated: ReadonlyArray<NegatedPlan>
}

/** A rule as drawn: its kind, its breaking arms, and a containment's target arms. */
type RulePlan =
	| { readonly kind: "check" | "key"; readonly arms: Arr.NonEmptyReadonlyArray<ArmPlan> }
	| {
			readonly kind: "contained"
			readonly arms: Arr.NonEmptyReadonlyArray<ArmPlan>
			readonly target: Arr.NonEmptyReadonlyArray<ArmPlan>
	  }

const relationGen: Gen<number> = int(0, RELATIONS - 1)

const relationsGen =
	(max: number): Gen<Arr.NonEmptyReadonlyArray<number>> =>
	(s) => [s.draw(relationGen), ...s.draw(array(relationGen, { min: 0, max: max - 1 }))]

const negatedGen: Gen<NegatedPlan> = (s) => ({
	matches: s.draw(relationsGen(2)),
	negated: s.draw(array(relationsGen(2), { min: 0, max: 1 }))
})

const armGen: Gen<ArmPlan> = (s) => ({
	matches: s.draw(relationsGen(3)),
	negated: s.draw(array(negatedGen, { min: 0, max: 2 }))
})

const armsGen: Gen<Arr.NonEmptyReadonlyArray<ArmPlan>> = (s) => [
	s.draw(armGen),
	...s.draw(array(armGen, { min: 0, max: 1 }))
]

export const planGen: Gen<RulePlan> = (s) => {
	const kind = s.draw(element<RulePlan["kind"]>(["check", "contained", "key"]))
	const arms = s.draw(armsGen)
	return kind === "contained" ? { kind, arms, target: s.draw(armsGen) } : { kind, arms }
}

const loc = SourceLoc("witnesses", [])

export const nameOf = (relation: number): string => `R${relation}`

/** A conjunctive arm reading `relations`, each match binding its field f to a variable of its own and its field g to
 * a literal, as a selection on a column does. */
const conjunctiveOf = (relations: Arr.NonEmptyReadonlyArray<number>, prefix: string) => {
	const vars = Arr.map(relations, (_, i) => ({ id: `${prefix}${i}`, origin: undefined, loc }))
	return {
		vars,
		matches: Arr.map(relations, (relation, i) => ({
			kind: "stored" as const,
			relation: nameOf(relation),
			bindings: {
				f: { kind: "var" as const, var: `${prefix}${i}` },
				g: { kind: "literal" as const, value: "selected" }
			},
			loc
		})),
		where: [],
		head: { f: { kind: "var" as const, var: `${prefix}0` } },
		negated: []
	}
}

const sideArmOf = (arm: ArmPlan, prefix: string): SideArm => ({
	...conjunctiveOf(arm.matches, `${prefix}m`),
	negated: Arr.map(arm.negated, (n, j): Negation => ({
		source: { kind: "relation", name: nameOf(n.matches[0]) },
		arms: [
			{
				...conjunctiveOf(n.matches, `${prefix}n${j}.`),
				negated: Arr.map(n.negated, (inner, i): Negation => ({
					source: { kind: "relation", name: nameOf(inner[0]) },
					arms: [conjunctiveOf(inner, `${prefix}n${j}.n${i}.`)],
					bindings: { f: { kind: "var", var: `${prefix}n${j}.0` } }
				}))
			}
		],
		bindings: { f: { kind: "var", var: `${prefix}m0` } }
	})),
	terms: [{ kind: "var", var: `${prefix}m0` }]
})

const sideOf = (arms: Arr.NonEmptyReadonlyArray<ArmPlan>, prefix: string): RuleSide => ({
	relation: "Live",
	terms: [{ kind: "field", field: "f" }],
	selection: everyFact,
	heading: ["f"],
	arms: Arr.map(arms, (arm, i) => sideArmOf(arm, `${prefix}${i}.`))
})

/** The rule a plan draws, as the theory reads a rule over a query. */
export const ruleOf = (plan: RulePlan): QueryRule => {
	switch (plan.kind) {
		case "check":
			return {
				kind: "check",
				name: "Below",
				predicate: { kind: "literal", value: true },
				side: sideOf(plan.arms, "a"),
				held: { kind: "none" }
			}
		case "key":
			return { kind: "key", side: sideOf(plan.arms, "a"), held: { kind: "none" } }
		case "contained":
			return {
				kind: "contained",
				from: sideOf(plan.arms, "a"),
				to: sideOf(plan.target, "b"),
				held: { kind: "none" }
			}
	}
}

/** The witnesses the plan states, by relation index, apart from query.ts. */
export const expectedWitnesses = (
	plan: RulePlan
): ReadonlyArray<{
	readonly rows: ReadonlyArray<number>
	readonly present: ReadonlyArray<number>
	readonly absent: ReadonlyArray<number>
}> => {
	/** What an arm's negated arms match, under one negation. */
	const negatedOf = (arm: ArmPlan) => Arr.flatMap(arm.negated, (n) => n.matches)
	/** What the arms its negated arms negate in turn match, under two negations. */
	const twiceOf = (arm: ArmPlan) => Arr.flatMap(arm.negated, (n) => Arr.flatten(n.negated))
	switch (plan.kind) {
		case "check":
			return Arr.map(plan.arms, (arm) => ({
				rows: arm.matches,
				present: twiceOf(arm),
				absent: negatedOf(arm)
			}))
		case "contained":
			return Arr.map(plan.arms, (arm) => ({
				rows: arm.matches,
				present: [...twiceOf(arm), ...Arr.flatMap(plan.target, negatedOf)],
				absent: [
					...negatedOf(arm),
					...Arr.flatMap(plan.target, (t) => [...t.matches, ...twiceOf(t)])
				]
			}))
		case "key":
			return Arr.flatMap(plan.arms, (arm, i) =>
				Arr.map(plan.arms.slice(i), (other) => ({
					rows: [...arm.matches, ...other.matches],
					present: [...twiceOf(arm), ...twiceOf(other)],
					absent: [...negatedOf(arm), ...negatedOf(other)]
				}))
			)
	}
}

/** The fields each occurrence of a plan's witnesses reads (WitnessOccurrence `reads`): f, which its match binds to a
 * variable, and g, which it binds to a literal. */
export const readFields: ReadonlyArray<string> = ["f", "g"]

/** A witness's three lists, as plain lists of relation names. */
export interface Named {
	readonly rows: ReadonlyArray<string>
	readonly present: ReadonlyArray<string>
	readonly absent: ReadonlyArray<string>
}

export const byName = (w: Witness): Named => ({
	rows: Arr.map(w.rows, (o) => o.relation),
	present: Arr.map(w.present, (o) => o.relation),
	absent: Arr.map(w.absent, (o) => o.relation)
})

export type Feature =
	| `a ${RulePlan["kind"]}`
	| "a match"
	| "a negated match"
	| "a match under two negations"
	| "a target match"
	| "a target negation"
	| "a target's match under two negations"
	| "a self-join"
	| "a relation an insert and a delete can both break"
	| "a relation the rule never reads"

/** The plan with its first breaking arm `f` makes of it. */
const firstArm = (plan: RulePlan, f: (arm: ArmPlan) => ArmPlan): RulePlan => {
	const [first, ...rest] = plan.arms
	return { ...plan, arms: [f(first), ...rest] }
}

/** A contained plan's, with its first target arm `f` makes of it. */
const firstTarget =
	(f: (arm: ArmPlan) => ArmPlan): Gen<RulePlan> =>
	(s) => {
		const [first, ...rest] = s.draw(armsGen)
		return { kind: "contained", arms: s.draw(armsGen), target: [f(first), ...rest] }
	}

/** An arm whose first negated arm, drawn, holds a negation of its own. */
const doublyNegated =
	(s: Source) =>
	(arm: ArmPlan): ArmPlan => {
		const negated = s.draw(negatedGen)
		return {
			...arm,
			negated: [
				{ ...negated, negated: [s.draw(relationsGen(2)), ...negated.negated] },
				...arm.negated
			]
		}
	}

/** The plan with every relation it reads replaced by `relation`. */
const readingOnly = (plan: RulePlan, relation: number): RulePlan => {
	const arms = (as: Arr.NonEmptyReadonlyArray<ArmPlan>) =>
		Arr.map(as, (arm): ArmPlan => ({
			matches: Arr.map(arm.matches, () => relation),
			negated: Arr.map(arm.negated, (n) => ({
				matches: Arr.map(n.matches, () => relation),
				negated: Arr.map(n.negated, (inner) => Arr.map(inner, () => relation))
			}))
		}))
	return plan.kind === "contained"
		? { kind: plan.kind, arms: arms(plan.arms), target: arms(plan.target) }
		: { kind: plan.kind, arms: arms(plan.arms) }
}

/**
 * A plan aimed at a feature by construction: its kind fixed; its first breaking or target arm given a negated arm, one
 * negated in turn, or a match of its first relation again; every relation it reads made one, which leaves the others
 * unread; or a relation its first arm reads both as a row and, negated, as an absence, which an insert and a delete
 * can both break.
 */
export const featureAim = (feature: Feature): Gen<RulePlan> => {
	switch (feature) {
		case "a check":
		case "a key":
			return (s) => ({ kind: feature === "a check" ? "check" : "key", arms: s.draw(armsGen) })
		case "a contained":
		case "a target match":
			return firstTarget((arm) => arm)
		case "a match":
			return planGen
		case "a negated match":
			return (s) =>
				firstArm(s.draw(planGen), (arm) => ({
					...arm,
					negated: [s.draw(negatedGen), ...arm.negated]
				}))
		case "a match under two negations":
			return (s) => firstArm(s.draw(planGen), doublyNegated(s))
		case "a target negation":
			return (s) =>
				s.draw(firstTarget((arm) => ({ ...arm, negated: [s.draw(negatedGen), ...arm.negated] })))
		case "a target's match under two negations":
			return (s) => s.draw(firstTarget(doublyNegated(s)))
		case "a self-join":
			return (s) =>
				firstArm(s.draw(planGen), (arm) => ({ ...arm, matches: [arm.matches[0], ...arm.matches] }))
		case "a relation the rule never reads":
			return (s) => readingOnly(s.draw(planGen), s.draw(relationGen))
		case "a relation an insert and a delete can both break":
			return (s) =>
				firstArm(s.draw(planGen), (arm) => ({
					...arm,
					negated: [{ matches: [arm.matches[0]], negated: [] }, ...arm.negated]
				}))
	}
}
