/**
 * Whether a flight can make a row of a law's transition (write/transition/reach.ts transitionReach), from the key
 * effects of the statements each of its writes lowers to: an insertion enters, a deletion exits, a put enters where its
 * statement may insert and steps where it sets a field, a family statement rewrites its owner's counts in place and
 * removes a unit's every row. Each write of the relation's rows that makes no row of the transition says why, and a
 * write of no row of it is not among them.
 *
 * The box: Sitting (child | n), counting its Marks (child, at), and Sign (child, at | last), all mutable in the unit
 * Learner, written by an insert, an enumerated put, a put of its own facts, an update and a delete of Sign, a put, an
 * update and a delete of Sitting, and an insert, a put, an update and a delete of Mark; each law over entered, step or
 * exited of Sitting, Sign or Mark. The oracle is the rule restated over the box (transition-reach.fixtures.ts
 * expectedOf). An update of Sitting, whose facts carry nothing beside its key, reaches no transition.
 *
 * Features: each write reaching a law's transition or proved vacuous for it.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Order } from "effect"
import { prepareWrite } from "#compiler/write/program/compile.ts"
import { transitionReach } from "#compiler/write/transition/reach.ts"
import { succeeded } from "#test/support/assert.ts"
import { testArtifacts, testCompile, writeOver } from "#test/support/compile.ts"
import { checking } from "#test/support/policy.ts"
import { descOf } from "#test/support/unit/write/changeset/fixtures.ts"
import {
	Box,
	caseGen,
	changeSetOf,
	type Expected,
	expectedOf,
	type Situation,
	type Writer,
	writes
} from "#test/unit/write/transition-reach.fixtures.ts"

/** A list's members once each, in order: what the oracle compares of writers and reasons. */
const canonical = <A extends string>(xs: ReadonlyArray<A>): ReadonlyArray<A> =>
	Arr.sort(Arr.dedupe(xs), Order.String)

/** A flight reaches a law's transition by each write that may make a row of it, and is vacuous for it otherwise, each write of the relation's rows saying why. */
export const aFlightReachesALawsTransitionByEachWriteThatMayMakeARowOfItAndIsVacuousForItOtherwise =
	property.exhaust(finite(caseGen), {
		needs: {},
		situations: Arr.flatMap(writes, (w): ReadonlyArray<Situation> =>
			w === "update Sitting" ? [`${w} vacuous`] : [`${w} reachable`, `${w} vacuous`]
		) satisfies ReadonlyArray<Reached<Situation>>,
		check: (_, k: Case<Situation>) => (c) =>
			Effect.sync(() => {
				const prepared = succeeded(
					prepareWrite(
						checking(Box),
						descOf(changeSetOf(c.write)),
						writeOver(succeeded(testArtifacts(Box, testCompile)))
					),
					"the write"
				)
				const reach = transitionReach(prepared.chosen, {
					kind: c.transition,
					relation: c.relation
				})
				const expected = expectedOf(c)
				const actual: Expected =
					reach.kind === "reachable"
						? {
								kind: "reachable",
								by: canonical(
									Arr.map(reach.by, (w): Writer =>
										w.kind === "action" ? "action" : w.family.node.kind
									)
								)
							}
						: { kind: "vacuous", why: canonical(Arr.flatMap(reach.writes, (w) => w.why)) }
				assert.deepEqual(
					actual,
					expected.kind === "reachable"
						? { kind: "reachable", by: canonical(expected.by) }
						: { kind: "vacuous", why: canonical(expected.why) },
					`${c.write}: ${c.transition}(${c.relation})`
				)
				k.note(`${c.write} ${reach.kind}`)
			}),
		oracle: {
			kind: "specification",
			name: "a write reaches a transition where its statements may make a row of it: an insert enters, a delete exits, a put enters where it may insert and steps where it sets a field, a family statement rewrites its owners in place and a unit's removal exits its every relation"
		},
		box: "an insert, an enumerated put, a put of its own facts, a delete, and a delete then an insert in a later stratum of Sign (child, at | last); a put and a delete of Sitting (child | n); an insert, a put and a delete of Mark (child, at), Sitting's counted member; each law over entered, step or exited of each",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/transition/reach.ts",
				original: '\theld && touch === "reaches" ? "storedKeys" : touch\n',
				replacement: "\ttouch\n",
				why: "An update's put counted as entering a key: its held check proves every key held before its stratum, yet every law over entered(R) is due on it, a capture and a judge for a write that can add none."
			},
			{
				file: "packages/engine/src/write/transition/reach.ts",
				original: '\t\t\treturn { entered: "storedKeys", step: "reaches", exited: "keysKept" }\n',
				replacement: '\t\t\treturn { entered: "reaches", step: "reaches", exited: "keysKept" }\n',
				why: "A put of a relation's own facts, an UPDATE ... FROM at stored keys, counted as entering a key: every law over entered(R) is due on a write that can add none, a capture and a judge for nothing."
			},
			{
				file: "packages/engine/src/write/transition/reach.ts",
				original: "\tif (action.relation !== relation) {\n",
				replacement: '\tif (action.relation === "") {\n',
				why: "An action counted as writing every relation's rows: a write of Sign makes laws over Sitting and Mark due, judged on every call."
			},
			{
				file: "packages/engine/src/write/transition/reach.ts",
				original: "unitRelations(node.units, node.below).some((r) => r.name === relation)",
				replacement: "unitRelations(node.units, node.below).some(() => false)",
				why: "A unit's removal writes none of its relations: a delete of Sitting, which removes it and every Mark nested under it, is vacuous for exited(Sitting) and exited(Mark), so their laws are never judged."
			},
			{
				file: "packages/engine/src/write/transition/reach.ts",
				original: 'f.node.member === relation && f.node.edits.includes("put")\n',
				replacement: "f.node.member === relation && false\n",
				why: "A family member's put, its removals and additions alone, moves no stored row: its additions, which place each put row again, are no step's writer, so a capture per statement misses the new side of every step pair."
			},
			{
				file: "packages/engine/src/write/transition/reach.ts",
				original:
					"\tconst paired = isNonEmpty(entering) && isNonEmpty(exiting) ? [...entering, ...exiting] : []\n",
				replacement: "\tconst paired = [...entering, ...exiting].filter(() => false)\n",
				why: "A row removed by one write and added at its key by another is no step: a delete of Sign, then an insert of it at the same key with another value, is vacuous for step(Sign), so a law over its steps never sees the pair."
			},
			{
				file: "packages/engine/src/write/transition/reach.ts",
				original: 'exited: node.edits.includes("delete") ? "reaches" : "keysKept"',
				replacement: 'exited: "keysKept"',
				why: "A family's removals of deleted members removes no key: a delete of Mark is vacuous for exited(Mark), so its laws are never judged."
			},
			{
				file: "packages/engine/src/write/transition/reach.ts",
				original: "...(rewrites([...node.owners, ...riders], relation) ? [inPlace] : [])",
				replacement: "...(rewrites(riders, relation) ? [inPlace] : [])",
				why: "A family's additions leave their owner's rows as they were: an insert of Mark, which recounts Sitting, is vacuous for step(Sitting), so a law over its count's steps is never judged."
			},
			{
				file: "packages/engine/src/write/transition/reach.ts",
				original: 'step: choice.payload.kind === "none" ? "setsNothing" : "reaches",',
				replacement: 'step: "reaches",',
				why: "An owner's put that sets nothing over a stored row counted as changing one: every law over step(Sitting) is due on a put of Sitting's key alone."
			}
		]
	})
