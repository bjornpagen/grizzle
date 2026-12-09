/**
 * A derived relation's columns hold the dependency a relation's key gives them where every rule of its definition draws
 * them, jointly, from one row of that relation or of one its declared containments carry into it, and only there
 * (analysis/derived/drawn.ts viewDependencies): a view whose every rule draws a learner and a number from an assignment,
 * keyed by its number, or from an event of it, contained in its assignment, has its number determine its learner, as
 * metis's stored AssignmentStatus does, so a read of it at a sitting's number seeks the key prefix (child, number); a view
 * one of whose rules draws them from loose marks, which no number keys, has no such dependency, though every other rule's
 * rows hold it: two rules' rows may agree on a number and differ in the learner.
 *
 * The box, exhausted: each view of one or two rules over an assignment, an event and a loose mark
 * (view-dependencies.fixtures.ts).
 *
 * Oracle: specification, the number determines the learner exactly where every rule is keyed.
 *
 * Features: every rule keyed or a rule unkeyed, of one rule or two.
 */

import { assert } from "@bjornpagen/testing/assert"
import { callCounting } from "@bjornpagen/testing/calls"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import { statedFieldName } from "#compiler/core/field-name.ts"
import { callCounts } from "#test/support/kernel/calls.ts"
import {
	boxGen,
	checkedViews,
	dependenciesOf,
	everyRuleKeyed,
	type Feature,
	type UnionFeature,
	unionDraws,
	unionGen,
	unionOf,
	type ViewCount,
	viewCountGen
} from "#test/unit/analysis/derived/view-dependencies.fixtures.ts"

/** A view's number determines its learner exactly where every rule draws them from a relation a number keys. */
export const aViewsNumberDeterminesItsLearnerExactlyWhereEveryRuleDrawsThemFromAKeyedRow =
	property.exhaust(finite(boxGen), {
		needs: {},
		situations: [
			"every rule keyed, 1 rules",
			"every rule keyed, 2 rules",
			"a rule unkeyed, 1 rules",
			"a rule unkeyed, 2 rules"
		] satisfies ReadonlyArray<Feature>,
		check: (_, k: Case<Feature>) => (box) =>
			Effect.sync(() => {
				const keyed = everyRuleKeyed(box)
				k.note(
					`${keyed ? "every rule keyed" : "a rule unkeyed"}, ${box.sources.length === 1 ? 1 : 2} rules`
				)
				const determined = Arr.some(
					dependenciesOf(box),
					(d) => Arr.join(d.by, ",") === "number" && d.fields.includes(statedFieldName("child"))
				)
				assert.equal(
					determined,
					keyed,
					`${Formatter.format(box.sources)}: the view's number ${determined ? "determines" : "does not determine"} its learner`
				)
			}),
		oracle: {
			kind: "specification",
			name: "the view's number determines its learner exactly where every rule draws them from an assignment or an event of it"
		},
		box: "each view of one or two rules, each drawing a learner and a number from an assignment, an event of it or a loose mark",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/derived/analyze.ts",
				original: "\tdetermined: viewDependencies(schema, root),\n",
				replacement: "\tdetermined: [],\n",
				why: "A view's columns inherit no containment: a view of a sitting's status, every rule of which draws its learner and its number from an assignment or an event of it, holds no dependency of its learner on its number, and a read of it at a number is keyed by nothing."
			},
			{
				file: "packages/engine/src/analysis/derived/drawn.ts",
				original: "\t\t\tconst [first, ...rest] = unionArms(node.groups)\n",
				replacement:
					"\t\t\treturn unionArms(node.groups).flatMap((arm) => drawn(arm, drawing))\n\t\t\tconst [first, ...rest] = unionArms(node.groups)\n",
				why: "A union draws what any arm draws: a view one of whose rules reads loose marks inherits its keyed rule's containment, and its number determines its learner where two rules' rows may differ in the learner at one number."
			},
			{
				file: "packages/engine/src/analysis/derived/drawn.ts",
				original: "\t\tfor (const c of containments.get(at.relation) ?? []) {\n",
				replacement: '\t\tfor (const c of containments.get("") ?? []) {\n',
				why: "No declared containment carries a draw into its target: an event's learner and number are drawn from the event alone, which no number keys, and a view over events and assignments loses the dependency its every rule holds."
			}
		]
	})

/**
 * A union's draws are a set, one for each relation and columns it draws from, however many arms meet them and however
 * many paths each arm reaches a relation by (analysis/derived/drawn.ts drawSet): a union of `arms` arms, each reading
 * the root's value through `paths` relations contained in the root, draws the root once and each relation once, `paths`
 * + 1 draws, where draws differing only in the containments they ride on multiplied across the arms, paths^arms of the
 * root's, and a 4-arm union of metis's ops role held 6,098 draws, 34 distinct, its compile out of memory. Each region
 * reads a variable's class once per heading column and once per binding (drawn.ts boundColumns), at most arms x (paths +
 * 1), where each draw of each occurrence read every binding's and heading column's again for each of its columns
 * (metis's suite generate: 5.3 s of CPU of its derived relations' evidence).
 *
 * The box, exhausted: unions of one to six arms, each over one to three paths.
 *
 * Oracle: specification, the distinct draws, `paths` + 1.
 *
 * Features: one arm or several, over one path or several.
 */
export const aUnionsDrawsAreItsDistinctDrawsWhateverItsArmsAndPaths = property.exhaust(
	finite(unionGen),
	{
		needs: { calls: callCounting },
		situations: [
			"one arm, one path",
			"one arm, several paths",
			"several arms, one path",
			"several arms, several paths"
		] satisfies ReadonlyArray<UnionFeature>,
		check: (_, k: Case<UnionFeature>) => (box) =>
			Effect.gen(function* () {
				k.note(
					`${box.arms === 1 ? "one arm" : "several arms"}, ${box.paths === 1 ? "one path" : "several paths"}`
				)
				const root = unionOf(box)
				const [draws, read] = yield* callCounts(
					Effect.sync(() => unionDraws(root)),
					{ classes: { file: "packages/engine/src/ir/rel.ts", name: "find" } }
				)
				assert.ok(
					read.classes <= box.arms * (box.paths + 1),
					`${Formatter.format(box)}: ${String(read.classes)} reads of a variable's class, where each region reads its heading column's and each binding's once, ${String(box.arms * (box.paths + 1))}`
				)
				assert.equal(
					draws.length,
					box.paths + 1,
					`${Formatter.format(box)}: the union draws ${Arr.join(draws, "; ")}`
				)
				assert.equal(new Set(draws).size, draws.length, `${Formatter.format(box)}: each draw once`)
			}),
		oracle: {
			kind: "specification",
			name: "the union draws the root and each relation it reads once, paths + 1 draws, at any number of arms"
		},
		box: "unions of one to six arms, each reading a root's value through one to three relations contained in it",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/derived/drawn.ts",
				original: "const drawSet = (draws: ReadonlyArray<Draw>): ReadonlyArray<Draw> => {\n",
				replacement:
					"const drawSet = (draws: ReadonlyArray<Draw>): ReadonlyArray<Draw> => {\n\treturn draws\n",
				why: "Draws are a list again: a union meets each arm's draws of the root, one per path, with every one its arms before kept, paths^arms draws of one root, and a union of many arms over many paths runs its compile out of memory."
			},
			{
				file: "packages/engine/src/analysis/derived/drawn.ts",
				original:
					"\t\t\t\tconst named = bound(o)\n\t\t\t\treturn renamedDraws(drawn(o.source, drawing), (column) => named.get(column) ?? [])\n",
				replacement:
					"\t\t\t\treturn renamedDraws(drawn(o.source, drawing), (column) => bound(o).get(column) ?? [])\n",
				why: "Each draw's column of an occurrence reads its bindings' classes again: O(draws x columns x bindings) per occurrence, metis's derived relations' evidence paying 5.3 s of CPU for it."
			}
		]
	}
)

/**
 * A schema's declared containments are collected once for its checked schema, however many definitions draw over them
 * (analysis/derived/drawn.ts SchemaContainments, analysis/schema.ts CheckedSchema `containments`): checking a schema of
 * 1, 2 or 6 distinct views collects them as often as checking one of a single view, where each derived relation's and each
 * world relation's definition collected them again from every statement of the schema (metis's suite schema at its
 * basis: 2.5 s of CPU of its checked schema's construction, O(definitions x statements)).
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const aSchemasDeclaredContainmentsAreCollectedOnceWhateverItsDefinitions = property.exhaust(
	finite(viewCountGen),
	{
		needs: { calls: callCounting },
		situations: ["one view", "several views"],
		check: (_, k: Case<"one view" | "several views">) => (count: ViewCount) =>
			Effect.gen(function* () {
				k.note(count === 1 ? "one view" : "several views")
				const site = {
					collected: {
						file: "packages/engine/src/analysis/derived/drawn.ts",
						name: "wholeContainments"
					}
				}
				const [one, single] = yield* callCounts(
					Effect.sync(() => checkedViews(1)),
					site
				)
				const [many, copies] = yield* callCounts(
					Effect.sync(() => checkedViews(count)),
					site
				)
				assert.ok(one && many, `the schemas of 1 and ${String(count)} views check`)
				assert.equal(
					copies.collected,
					single.collected,
					`checking ${String(count)} views collects the declared containments as often as checking one`
				)
			}),
		oracle: {
			kind: "specification",
			name: "the collections of a schema of one view, whatever the count of views"
		},
		box: "schemas over the ledger of 1, 2 and 6 of the box's views, each a distinct definition",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/derived/drawn.ts",
				original: "\tdrawn(root, { containments: schema.declared, known: new Map() })\n",
				replacement:
					"\tdrawn(root, { containments: schemaContainments(schema.owned).declared, known: new Map() })\n",
				why: "Each definition's draws collect the schema's declared containments again from every statement: O(definitions x statements), metis's basis paying 2.5 s of CPU for it."
			}
		]
	}
)
