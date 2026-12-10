import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { type ReferenceObserver, unobserved } from "#test/support/oracle/reference/evaluate.ts"
import type { DeclineReason } from "#test/support/oracle/reference/values.ts"
import {
	type Feature,
	judged,
	judgedMixed,
	situations,
	sketchSpace
} from "#test/unit/check/meaning.fixtures.ts"
import { programCaseOf } from "#test/unit/check/programs.fixtures.ts"

/**
 * The builder and the checker give every generated query read the meaning its program states, by the reference.
 *
 * @limitKind derived
 * @owner test/unit/check/meaning.test.ts's property, its search
 * @unit cases: the floor stream's and the steered phase's most
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation floor 100, a quarter of the 400 rotating cases its suite stated before it was a property
 *   (test/unit/check/meaning.test.ts at 4ca3036a); steered, one case per situation: each steered case reaches the
 *   situation its turn aims at by construction (meaning.fixtures.ts sketchSpace: the planted case for what its fixed
 *   shape holds, a program built for each other, built-programs.fixtures.ts), and the runner's turns aim a window's
 *   cases at distinct pending situations (the toolchain's features.ts Turns), so no situation is pending after as many
 *   steered cases as there are, where 400 was the suite's measured count; the rotating stream runs to its bound, the
 *   runner's
 */
export const theBuilderAndTheCheckerGiveEveryGeneratedQueryReadTheMeaningItsProgramStatesByTheReference =
	property.explore(sketchSpace, {
		needs: {},
		budget: { floor: 100, steered: situations.length },
		situations,
		check: (_, k: Case<Feature>) => (sketch) =>
			Effect.sync(() => {
				const c = programCaseOf(sketch)
				const declined = new Set<DeclineReason>()
				const observer: ReferenceObserver = {
					...unobserved,
					decline: (reason) => {
						k.note(`declined ${reason}`)
						declined.add(reason)
					}
				}
				for (const read of c.reads) {
					if (read.kind === "query") {
						judged(c, read, k.note, observer)
					} else if (read.kind === "mixed") {
						judgedMixed(c, read, k.note, observer)
					}
				}
				for (const reason of declined) {
					k.measure(`declined ${reason}`, 1)
				}
			}),
		oracle: {
			kind: "second-implementation",
			name: "the generated program's own meaning against the reference over the checked IR"
		},
		kept: [
			{
				token: ReplayToken(
					"test/unit/check/meaning.test.ts#theBuilderAndTheCheckerGiveEveryGeneratedQueryReadTheMeaningItsProgramStatesByTheReference:-:2.0.0.0.0.0.0.0.0.0.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.4.0.0.0.0.970.0.0.970.0.0.0.0.0.2.0.0.pa8.0.pa8.0.0.0.0.0.0.0.0.0.pa8.0.pa8.guu.0.0.0.0.0.0.0.0.0.0.2.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.0"
				),
				reason:
					"a comparison over a variable bound to two spellings of one value, in a closure's step: R(k int4, f0 numeric, f1 numeric, h handle) holding (0, 1, 1) and (1, 1.0, 0), matched beside its recursive closure from f1 to f0 where f1 < f0, whose step binds one variable to the state's 1.0 and a fact's 1 and compares it with f0, which the reference once read as a comparison over a declined value",
				since: "2026-11-04"
			},
			{
				token: ReplayToken(
					"test/unit/check/meaning.test.ts#theBuilderAndTheCheckerGiveEveryGeneratedQueryReadTheMeaningItsProgramStatesByTheReference:-:0.x.0.1.0.0.0.1.0.1.0.0.0.1.1.0.0.0.0.0.1.0.1.0.0.1.0.3.0.0.1.0.0.0.0.1.2.0.0.0.0.0.1.1.1.0.0.1.3.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.pa8.0.0.0.0.0.0.0.1.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.1"
				),
				reason:
					"R2-IR-EXPR-4's rotating-stream red: attachment0, an attached count of the parent's Rel0x0 rows whose Bool no fact pairs with the parent's field0, at a parent with no child row, which the checked IR folds total, one row at the parent, count 0 (check/checker.ts #foldOver), and the public meaning, which built every child fold as one row a group, read as no child (red from 12dd91b8, the reference evaluator's total arm, to 97f7d7e7; meaning.ts headFoldOf)",
				since: "2026-12-10"
			}
		],
		kills: [
			{
				file: "packages/engine/src/check/checker.ts",
				original:
					'\t\t\t\t? { kind: "AntiJoin", left, right, on: condition, heading: left.heading }',
				replacement:
					'\t\t\t\t? { kind: "AntiJoin", left, right, on: condition.slice(1), heading: left.heading }',
				why: "A negation's join drops its first equated column (check/checker.ts relational); the property fails."
			},
			{
				file: "test/support/oracle/public/meaning.ts",
				original: '\t\t? { kind: "total", parent: outer.parent }\n',
				replacement: '\t\t? { kind: "groups" }\n',
				why: "The meaning's child fold one row a group wherever it stands (headFoldOf): an attached count at a parent with no child row has no child by the meaning, where the checked IR's total fold holds its count 0."
			},
			{
				file: "packages/engine/src/check/checker.ts",
				original: "\t\t\t\t(term, param, at) => this.#bindValue(term, param, at, left.id)",
				replacement: "\t\t\t\t(term, param, at) => this.#bindValue(term, param, at, this.region)",
				why: "A negated import's bind values read the rule's region rather than the node the negation is over, which a filter stands between; the floor stream fails at a negated import bound to an outer variable beside a filter."
			}
		]
	})
