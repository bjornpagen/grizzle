/**
 * A rule over a recursion compiles exactly where every relation it reads sits in one sealed declared unit no wider than
 * the walk's and the recursion is unit-local there (analysis/theory/unit.ts unitLocalRecursion, wholeRule): its base
 * delivering the unit from a stored relation's leading key field, and every step carrying it from self through every
 * match into its head, a derived relation a step reads judged through its definition (analysis/theory/query.ts
 * liveQuery). The walk is then stored, founded with its document, and read at the documents a founding write wrote.
 * Any other is refused when the schema compiles: no probe reads a recursion, and a rule over a unit that grows across
 * transactions is judged by its probes, never whole.
 *
 * The box is every walk over a document's nodes (unit-recursion.fixtures.ts): seeded at every root of a document or at
 * a document its base states as a literal; stepping to a child, along a link to another document's node, to another
 * document's node at the same place, to a child whose document the step states, or through a live derived
 * relation of the children within a document or of the links across documents; under a containment of a claim into
 * the walk, a containment into it of each claimed node's parent, a check over it and a key over it; every relation
 * immutable in no unit or in its document's sealed unit, or Node mutable in the unit of its document or in the unit
 * of a node's place, (doc, start), wider than the walk's.
 *
 * The oracle is the rule restated as a model (a specification): a case compiles exactly when its relations sit in its
 * document's sealed unit, seeded at its roots, and steps to a child, directly or through the derived relation within a
 * document; every other case is refused for the recursion no probe reads.
 *
 * Features: each step, seed and law admitted or refused, and a mutable relation's refusal in its walk's unit and in a
 * wider one.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, Formatter } from "effect"
import { compiledOf } from "#test/support/unit/analysis/theory/rule-query.fixtures.ts"
import {
	endedOf,
	type Law,
	localWalk,
	notLocalRefusal,
	type Step,
	walkCase,
	walkSchemaOf
} from "#test/unit/analysis/theory/unit-recursion.fixtures.ts"

type WalkFeature =
	| `admitted stepping ${Extract<Step, "child" | "derived child">}`
	| `refused stepping ${Step}`
	| "refused seeded at a fixed document"
	| "refused over a mutable relation in its walk's unit"
	| "refused over a mutable relation in a unit wider than its walk's"
	| `admitted under ${Law}`

/** A rule over a recursion compiles exactly where the recursion carries its unit through every step. */
export const aRuleOverARecursionCompilesExactlyWhereEveryStepCarriesItsUnitFromSelfIntoItsHead =
	property.exhaust(finite(walkCase), {
		needs: {},
		situations: [
			"admitted stepping child",
			"admitted stepping derived child",
			"refused stepping child",
			"refused stepping link",
			"refused stepping other document",
			"refused stepping a fixed document",
			"refused stepping swapped",
			"refused stepping derived child",
			"refused stepping derived link",
			"refused seeded at a fixed document",
			"refused over a mutable relation in its walk's unit",
			"refused over a mutable relation in a unit wider than its walk's",
			"admitted under contained",
			"admitted under parent contained",
			"admitted under check",
			"admitted under key"
		] satisfies ReadonlyArray<Reached<WalkFeature>>,
		check: (_, c: Case<WalkFeature>) => (walk) =>
			Effect.sync(() => {
				const ended = endedOf(compiledOf(walkSchemaOf(walk)))
				if (localWalk(walk)) {
					assert.equal(ended, "compiled", `${Formatter.format(walk)} carries its unit`)
					if (walk.step === "child" || walk.step === "derived child") {
						c.note(`admitted stepping ${walk.step}`)
					}
					c.note(`admitted under ${walk.law}`)
					return
				}
				assert.equal(ended, notLocalRefusal, `${Formatter.format(walk)} leaves its unit`)
				c.note(`refused stepping ${walk.step}`)
				if (walk.seed === "a fixed document") {
					c.note("refused seeded at a fixed document")
				}
				if (walk.mutability === "Node mutable in its document") {
					c.note("refused over a mutable relation in its walk's unit")
				}
				if (walk.mutability === "Node mutable in its place") {
					c.note("refused over a mutable relation in a unit wider than its walk's")
				}
			}),
		oracle: {
			kind: "specification",
			name: "analysis/theory/unit.ts: a rule over a recursion compiles exactly where every relation sits in one sealed declared unit no wider than the walk's, the base delivers the unit from a stored key and every step carries it from self into its head"
		},
		box: "every seed of two, every step of six, every law of four, every relation immutable in no unit or in its document's sealed unit, or Node mutable in its document's unit or its place's",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/theory/unit.ts",
				original:
					'\tif (membership.kind !== "member" || !facts.sealed(membership.member.unit)) {\n',
				replacement: '\tif (membership.kind !== "member") {\n',
				why: "Every declared unit counts as sealed, so a rule over a walk of Node mutable in its document's unit is judged whole over the documents a transaction wrote, which grow write by write, and compiles."
			},
			{
				file: "packages/engine/src/analysis/theory/unit.ts",
				original: "\tplaces.every((p, j) => p.every((f) => step.places[j]?.includes(f) === true))",
				replacement: "\tplaces.every(() => true)",
				why: "A step whose head delivers the unit at another field than self holds it admitted: the swapped walk, the node's document moved to its place, compiles."
			},
			{
				file: "packages/engine/src/analysis/theory/unit.ts",
				original: "\t\t\tif (w.self === undefined) {",
				replacement: "\t\t\tif (w.self !== undefined) {",
				why: "Self read as no unit, so a step's unit is its other matches' alone; a step to another document's node compiles."
			}
		]
	})
