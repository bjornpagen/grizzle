/**
 * The witnesses of a rule over a query (analysis/theory/query.ts witnesses) are the shapes its violation takes, by the
 * occurrences of the relations it reads, and they name exactly the writes its triggers fire on (query.ts touches,
 * physical/ddl/rules.ts eventsOf), which the isolation certifier reads them for (analysis/isolation/certify.ts laws).
 *
 * The box: rules of each kind, a check, a containment and a key, drawn as their arms over three relations, R0 to R2,
 * one or two breaking arms and, for a containment, one or two target arms, each arm one to three matches, so one
 * relation may stand twice in an arm (a self-join), and none to two negated arms of one or two matches each, each
 * negating none or one arm of one or two matches in turn, a match under two negations.
 *
 * Oracle: the drawn plan itself, read apart from query.ts:
 *
 * - Witnesses: a check has one per breaking arm, its rows the arm's matches, every occurrence, its absences its negated
 *   arms' matches, its presences the matches under two negations; a containment one per source arm, its rows the arm's
 *   matches, its absences the arm's negated matches then every target arm's matches and its matches under two
 *   negations, its presences the arm's matches under two negations then every target arm's negated matches, the target
 *   one more negation of the arm; a key one
 *   per pair of breaking arms, an arm with itself and with every later arm, its rows both arms' matches, its absences
 *   both arms' negated matches, its presences both arms' matches under two negations. Each list is a multiset in the
 *   plan's order, so an occurrence counted once for two fails. Every occurrence reads each field its match binds, to a
 *   variable or to a literal (WitnessOccurrence `reads`).
 * - Touches agreement: for each relation, an INSERT of it can break the rule (Touches `added` or `both`) exactly when it
 *   stands among some witness's rows or presences, and a DELETE (`removed` or `both`) exactly when it stands among some
 *   witness's absences; neither when no witness reads it, where touches gives none.
 *
 * Features: each rule kind; a match, a negated match, a match under two negations, a target match, a target negation
 * and a target's match under two negations; a self-join; a relation both inserted and deleted into breaking (`both`);
 * and a relation the rule never reads.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { steeredAt } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { touches, witnesses } from "#compiler/analysis/theory/query.ts"
import {
	byName,
	expectedWitnesses,
	type Feature,
	featureAim,
	type Named,
	nameOf,
	planGen,
	readFields,
	RELATIONS,
	ruleOf
} from "#test/unit/analysis/theory/witnesses.fixtures.ts"

const situations = [
	"a check",
	"a contained",
	"a key",
	"a match",
	"a negated match",
	"a match under two negations",
	"a target match",
	"a target negation",
	"a target's match under two negations",
	"a self-join",
	"a relation an insert and a delete can both break",
	"a relation the rule never reads"
] as const satisfies ReadonlyArray<Reached<Feature>>

/**
 * A rule over a query's witnesses are the shapes its arms give its violation, every occurrence counted, and name
 * exactly the writes its triggers fire on.
 *
 * @limitKind derived
 * @owner test/unit/analysis/theory/witnesses.test.ts's property, its search
 * @unit cases: the floor stream's and the steered phase's most; the rotating stream runs to its bound
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation floor 50, a quarter of 200, what its suite stated before it became a property
 *   (test/unit/analysis/theory/witnesses.test.ts:191 at 8cad5bce); steered, one case per situation: its space is aimed
 *   (witnesses.fixtures.ts featureAim), each steered case reaching the situation its turn aims at by construction, and
 *   the runner's turns aim a window's cases at distinct pending situations (the toolchain's features.ts Turns), so no
 *   situation is pending after as many steered cases as there are situations
 */
export const aRuleOverAQuerysWitnessesAreTheShapesItsArmsGiveItsViolationEveryOccurrenceCountedAndNameExactlyTheWritesItsTriggersFireOn =
	property.explore(
		steeredAt(planGen, {
			"a check": featureAim("a check"),
			"a contained": featureAim("a contained"),
			"a key": featureAim("a key"),
			"a match": featureAim("a match"),
			"a negated match": featureAim("a negated match"),
			"a match under two negations": featureAim("a match under two negations"),
			"a target match": featureAim("a target match"),
			"a target negation": featureAim("a target negation"),
			"a target's match under two negations": featureAim("a target's match under two negations"),
			"a self-join": featureAim("a self-join"),
			"a relation an insert and a delete can both break": featureAim(
				"a relation an insert and a delete can both break"
			),
			"a relation the rule never reads": featureAim("a relation the rule never reads")
		}),
		{
			needs: {},
			budget: { floor: 50, steered: situations.length },
			situations,
			check: (_, k: Case<Feature>) => (plan) =>
				Effect.sync(() => {
					k.note(`a ${plan.kind}`)
					k.note("a match")
					if (Arr.some(plan.arms, (a) => a.negated.length > 0)) {
						k.note("a negated match")
					}
					if (Arr.some(plan.arms, (a) => Arr.some(a.negated, (n) => n.negated.length > 0))) {
						k.note("a match under two negations")
					}
					if (plan.kind === "contained") {
						k.note("a target match")
						if (Arr.some(plan.target, (a) => a.negated.length > 0)) {
							k.note("a target negation")
						}
						if (Arr.some(plan.target, (a) => Arr.some(a.negated, (n) => n.negated.length > 0))) {
							k.note("a target's match under two negations")
						}
					}
					if (Arr.some(plan.arms, (a) => new Set(a.matches).size < a.matches.length)) {
						k.note("a self-join")
					}
					const rule = ruleOf(plan)
					const ws = witnesses(rule)
					const actual: ReadonlyArray<Named> = Arr.map(ws, byName)
					const expected: ReadonlyArray<Named> = Arr.map(expectedWitnesses(plan), (w) => ({
						rows: Arr.map(w.rows, nameOf),
						present: Arr.map(w.present, nameOf),
						absent: Arr.map(w.absent, nameOf)
					}))
					assert.deepEqual(actual, expected, "the witnesses, every occurrence")
					for (const o of Arr.flatMap(ws, (w) => [...w.rows, ...w.present, ...w.absent])) {
						assert.deepEqual(
							o.reads,
							new Set(readFields),
							`the fields ${o.relation}'s occurrence reads, each its match binds`
						)
					}
					for (let r = 0; r < RELATIONS; r += 1) {
						const name = nameOf(r)
						const added = Arr.some(
							ws,
							(w) =>
								Arr.some(w.rows, (o) => o.relation === name) ||
								Arr.some(w.present, (o) => o.relation === name)
						)
						const withdrawn = Arr.some(ws, (w) => Arr.some(w.absent, (o) => o.relation === name))
						const t = touches(rule, name, { kind: "none" })
						assert.equal(
							t !== undefined && (t.kind === "added" || t.kind === "both"),
							added,
							`an INSERT of ${name} can break the rule exactly where a witness reads it as a row or a presence`
						)
						assert.equal(
							t !== undefined && (t.kind === "removed" || t.kind === "both"),
							withdrawn,
							`a DELETE of ${name} can break the rule exactly where a witness reads it as an absence`
						)
						if (t === undefined) {
							k.note("a relation the rule never reads")
						} else if (t.kind === "both") {
							k.note("a relation an insert and a delete can both break")
						}
					}
				}),
			oracle: {
				kind: "specification",
				name: "the drawn plan's arms read as a rule's violation shapes, and Touches"
			},
			kept: [],
			kills: [
				{
					file: "packages/engine/src/analysis/theory/query.ts",
					original: "\treads: new Set(Object.keys(m.bindings)),\n",
					replacement:
						'\treads: new Set(Object.entries(m.bindings).flatMap(([f, t]) => (t.kind === "var" ? [f] : []))),\n',
					why: "A field a match binds to a literal read as no field the witness reads: metis's containment into select(LegacyObject, source = 'recordings') at its key read as reading sourceKey and sourceVersion alone, so an update of source would change nothing it reads."
				},
				{
					file: "packages/engine/src/analysis/theory/query.ts",
					original:
						'\t\t...breaking.flatMap((a) => occurrencesOf(breaking, a, "positive", "uncovered", relation, memo)),\n',
					replacement: "",
					why: "A write that adds or removes a breaking arm's facts read as breaking nothing (query.ts ruleOccurrences, probedTouches): its matches' writes are never captured."
				},
				{
					file: "packages/engine/src/analysis/theory/query.ts",
					original:
						'const flipped = (p: Polarity): Polarity => (p === "positive" ? "negative" : "positive")',
					replacement:
						'const flipped = (p: Polarity): Polarity => (p === "positive" ? "negative" : "negative")',
					why: "A negation under a negation read negatively, as one negation is: a relation under two negations, whose insert brings back the breaking facts its row held out, is read as an absence."
				}
			]
		}
	)
