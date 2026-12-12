/**
 * No key set reads a node computed over the node it keys (lower/shapes/share/keys.ts KeyAnalysis #over, #readAt): what
 * is computed over a copy of a sub-query computed once is computed over every copy of it, as its one computation reads
 * what each copy reads, and every read of every node is read past those nodes (keysPast), through the inputs holding
 * their rows, where it reads one: a region's key set, an anti-join's left rows, a filter's key set alike. metis,
 * before: its showItem and start read the ends of an item's parts at two copies of one sub-query, and the key set of
 * one read the sessions not yet ended, an anti-join over the other copy, and a stage's children at two copies, one's
 * key set the left rows of an anti-join over the other: a cycle through a sibling copy no order computes first
 * (keyedOrder), so each was computed whole, every learner's PartEnd, TestSession and ResponseSnapshot, and the borrow
 * checker found the child unbound at those reads (program/isolation/extract.ts).
 *
 * The box, exhausted (keys-over.fixtures.ts): how a copy of the share is read at a node over it, a region's key set, an
 * anti-join's left rows or a filter's key set; the node over it, an anti-join of the tasks against the copy read,
 * against the share's other copy, or against a copy of a second sub-query computed once whose other copy reads the
 * share; the tasks one account's, the account a parameter names, or every account's. Oracle: specification, the share
 * computed at its id (keyPlan, through keyedOrder), its key set reading the tasks alone, where the tasks are one
 * account's; computed whole where they are every account's, which restricts nothing; and read by no key set where
 * every read of every copy is an anti-join's right side read per task (lower/shapes/share/keys.ts rowReaders), each
 * lowered at its task in place. In place is proved no worse there: each of the t tasks' reads is one descent of
 * Posting's key at its id, O(t log n) for n postings. Keyed at the tasks' ids, the share costs the same O(t log n) to
 * compute, and then each task reads the computed set, a CTE no index reaches, O(t) rows each, O(t²) in all (the
 * per-row scan of a whole CTE); computed whole, it costs O(n) before any task reads it. So in place is O(t log n)
 * against O(t log n + t²) keyed and O(n + t) whole: no worse than either for one account's tasks (t ≤ n), and within
 * a log factor of the whole share's hash for every account's (t up to n), the per-row seek every keyed read is held to.
 *
 * Features: each read at each node over the share, at one account's tasks and at every account's.
 */

import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import {
	type Box,
	boxGen,
	overs,
	shareKeysOf,
	tasksOf,
	vias
} from "#test/unit/lower/shapes/keys-over.fixtures.ts"

type Situation = `${Box["via"]}, ${Box["over"]}, ${Box["tasks"]}`

/**
 * A share one copy of which is read at a key set reading a node over the share, the copy itself, its sibling or a copy
 * of a sub-query over it, is computed at that key set read past the node.
 */
export const aShareReadAtAKeySetReadingANodeOverAnyOfItsCopiesIsComputedAtTheRowsBelowThatNode =
	property.exhaust(finite(boxGen), {
		needs: {},
		situations: Arr.flatMap(vias, (via) =>
			Arr.flatMap(overs, (over) =>
				Arr.map(tasksOf, (tasks): Situation => `${via}, ${over}, ${tasks}`)
			)
		),
		check: (_, c: Case<Situation>) => (box) =>
			Effect.sync(() => {
				c.note(`${box.via}, ${box.over}, ${box.tasks}`)
				const keys = shareKeysOf(box)
				if (keys.kind === "in place") {
					return
				}
				if (box.tasks === "every account's") {
					assert.ok(
						keys.kind === "whole",
						`${Formatter.format(box)}: the share is computed whole, nothing restricting it; it is keyed at ${keys.kind === "keys" ? Arr.join(keys.columns, ", ") : ""}`
					)
					return
				}
				assert.ok(
					keys.kind === "keys" &&
						Arr.join(keys.columns, ", ") === "id" &&
						Arr.every(keys.reads, (r) => r === "the tasks"),
					`${Formatter.format(box)}: the share is computed at its id, reading the tasks alone; it is ${keys.kind === "keys" ? `keyed at ${Arr.join(keys.columns, ", ")}, reading ${Arr.join(keys.reads, ", ")}` : "computed whole"}`
				)
			}),
		oracle: {
			kind: "specification",
			name: "the share computed at its id, reading the tasks alone, where they are one account's; whole where every account's; read by no key set where every read of every copy is per row, each in place"
		},
		box: "a copy of the share read at a region's key set, an anti-join's left rows or a filter's key set, each reading an anti-join of the tasks against that copy, its sibling or a copy of a sub-query over the share; the tasks one account's or every account's",
		kept: [
			{
				token: ReplayToken(
					"test/unit/lower/shapes/keys-over.test.ts#aShareReadAtAKeySetReadingANodeOverAnyOfItsCopiesIsComputedAtTheRowsBelowThatNode:-:1"
				),
				reason:
					"the share read over every account's tasks, its key plan the whole arm, read as computed whole",
				since: "2026-12-10"
			}
		],
		kills: [
			{
				file: "packages/engine/src/lower/shapes/share/keys.ts",
				original:
					"\t\treturn isNonEmpty(keyed) ? unionOf(keyed.map((c) => this.keysOf(c))) : whole\n",
				replacement: "\t\treturn unionOf(copies.map((c) => this.keysOf(c)))\n",
				why: "A copy every read of which is per row adds its key set again, whole for want of a keyed read: the share one copy of which a region reads at its key set, the other read only by an anti-join per task, is computed whole."
			},
			{
				file: "packages/engine/src/lower/shapes/share/keys.ts",
				original: "\t\tmeet(node)\n",
				replacement: "\t\tover.add(node)\n",
				why: "What is computed over a node is what reads it alone, as before: the share's other copy and what reads it are not over the copy read, so a key set of that copy reads the anti-join against its sibling, a cycle keyedOrder refuses, and the share is computed whole at one account's tasks."
			},
			{
				file: "packages/engine/src/lower/shapes/share/keys.ts",
				original: "\t\t\t\t\tmeet(reader)\n",
				replacement: "\t\t\t\t\tover.add(reader)\n",
				why: "A sub-query's copy met above the share is met alone, never its other copies: the anti-join against the second sub-query's other copy is not over the share, the key set reads it, a cycle through that sub-query keyedOrder refuses, and the share is computed whole."
			},
			{
				file: "packages/engine/src/lower/shapes/share/keys.ts",
				original: "\t\t\tkeySetReads(keys).some(blocked) ? keysPast(keys, blocked) : keys\n",
				replacement: "\t\t\tkeys\n",
				why: "Only a region's crossing reads past the nodes over its source, as before: an anti-join's left rows and a filter's key set read the node over the share where they stand, a cycle keyedOrder refuses, and the share is computed whole, even where the anti-join is against the copy read."
			},
			{
				file: "packages/engine/src/lower/shapes/share/keys.ts",
				original: "\t\tstatement.once,\n\t\tstatement.fixed,\n",
				replacement: "\t\t[],\n\t\tstatement.fixed,\n",
				why: "The statement's analysis knows no sub-query it computes once: every copy is a node alone, the key set reads the anti-join against the share's sibling copy, and keyedOrder refuses the cycle through it, the share computed whole."
			}
		]
	})
