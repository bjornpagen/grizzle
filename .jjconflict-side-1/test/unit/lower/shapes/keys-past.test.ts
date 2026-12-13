/**
 * A region's key set that reads a node computed over a share it reads is read past that node (lower/shapes/share/keys.ts
 * keysPast, the crossing's `above`): through the inputs holding its rows at the columns the key set reads it at, an
 * anti-join's left, a filter's input, a projection's at the columns it copies, a region's occurrence at the columns it
 * binds, to the first that is computed over no such share, so the share is keyed at the rows that input holds, where it
 * was left out, a cycle no order computes first (keyedOrder), and the share computed whole. metis, before: its
 * showItem's statement 5 computed its parts' ends whole at the call's stage, every learner's PartEnd and TestSession
 * there, for two reads that each read them at a sitting's child: an anti-join of the sittings' visits not yet ended,
 * and a region joining the sittings to the parts' ends whose key set read that anti-join; and the borrow checker found
 * the child unbound at those reads (program/isolation/extract.ts). A read is followed at the columns its key set reads
 * of it, a column bound to a variable nothing else binds read only as present: metis's start and showItem, after,
 * read the sittings through a projection that sets each one's stage to the call's own, a column no input holds, and
 * the read, followed at it, stopped there, computing the parts' ends, the sessions and the response snapshots whole
 * for a learner's call, every learner's rows read where the call binds a child.
 *
 * The box, exhausted (keys-past.fixtures.ts): the node over the share the region's key set reads, an anti-join of the
 * tasks against the share, a filter of it, a projection of it or a region of it; the tasks one account's, the account a
 * parameter names, or every account's; that node read as it is, or through a projection of it that sets a stage to the
 * call's parameter, bound to a variable nothing else binds. Oracle: specification, the share keyed at its id, its key
 * set reading the tasks alone, where the tasks are one account's, whatever the stage; computed whole where they are
 * every account's, which restricts nothing.
 *
 * Features: each node over the share, at one account's tasks and at every account's, read with no stage and with the
 * call's stage.
 */

import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import { type Box, boxGen, shareKeysOf } from "#test/unit/lower/shapes/keys-past.fixtures.ts"

type Situation = `${Box["over"]}, ${Box["tasks"]}, ${Box["stage"]}`

/** A share a region reads, whose key set reads a node over the share, is keyed at that key set read past the node. */
export const aShareReadInARegionWhoseKeySetReadsANodeOverItIsKeyedAtTheRowsBelowThatNode =
	property.exhaust(finite(boxGen), {
		needs: {},
		situations: Arr.flatMap(
			[
				"an anti-join",
				"a filter of an anti-join",
				"a projection of an anti-join",
				"a region of an anti-join"
			] as const,
			(over) =>
				Arr.flatMap(["one account's", "every account's"] as const, (tasks) =>
					Arr.map(
						["no stage", "the call's stage"] as const,
						(stage): Situation => `${over}, ${tasks}, ${stage}`
					)
				)
		),
		check: (_, c: Case<Situation>) => (box) =>
			Effect.sync(() => {
				c.note(`${box.over}, ${box.tasks}, ${box.stage}`)
				const keys = shareKeysOf(box)
				if (box.tasks === "every account's") {
					assert.ok(
						keys.columns === "whole",
						`${Formatter.format(box)}: the share is computed whole, nothing restricting it; it is keyed at ${keys.columns === "whole" ? "" : Arr.join(keys.columns, ", ")}`
					)
					return
				}
				assert.ok(
					keys.columns !== "whole" &&
						Arr.join(keys.columns, ", ") === "id" &&
						Arr.every(keys.reads, (r) => r === "the tasks at id"),
					`${Formatter.format(box)}: the share is keyed at its id, reading the tasks alone, at their id; it is ${keys.columns === "whole" ? "computed whole" : `keyed at ${Arr.join(keys.columns, ", ")}, reading ${Arr.join(keys.reads, "; ")}`}`
				)
			}),
		oracle: {
			kind: "specification",
			name: "the share keyed at its id, reading the tasks alone, where they are one account's; whole where every account's"
		},
		box: "the node over the share the region's key set reads, an anti-join of the tasks against it, a filter, a projection or a region of it; the tasks one account's or every account's; read as it is, or through a projection setting a stage to the call's parameter that nothing else binds",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/shapes/share/keys.ts",
				original: "\t\t\tconst past = keysPast(given, (n) => over.has(n))\n",
				replacement: "\t\t\tconst past: ArmRestriction = whole\n",
				why: "The region's key set, which reads the node over the share, is left out, as before: nothing else the region reads restricts the share, so its read there is whole and the share is computed whole at one account's tasks, every posting."
			},
			{
				file: "packages/engine/src/lower/shapes/share/keys.ts",
				original: "\tif (rows !== undefined) {\n\t\treturn to(rows, (c) => c)\n\t}\n",
				replacement: "",
				why: "An anti-join holds no input's rows: every case's key set reaches no input below the anti-join, and the share is computed whole."
			},
			{
				file: "packages/engine/src/lower/shapes/share/keys.ts",
				original:
					"\t\t\t\treturn v === undefined\n\t\t\t\t\t? undefined\n\t\t\t\t\t: o.bindings.find((b) => classOf(b.var) === classOf(v))?.column\n",
				replacement: "\t\t\t\treturn undefined\n",
				why: "A region holds none of its occurrences' rows: the region of the anti-join's key set reaches nothing below it, and the share is computed whole there."
			},
			{
				file: "packages/engine/src/lower/shapes/share/keys.ts",
				original:
					'\t\t\treturn out?.expr.kind === "column" && out.expr.column.node === input.id\n\t\t\t\t? out.expr.column.name\n\t\t\t\t: undefined\n',
				replacement: "\t\t\treturn undefined\n",
				why: "A projection holds none of its input's rows: the projection's key set, at the task it copies of the anti-join's id, reaches nothing below it, and the share is computed whole there."
			},
			{
				file: "packages/engine/src/lower/shapes/share/keys.ts",
				original: "\t\t\t\tconst bindings = a.bindings.filter((b) => joined.has(b.slot))\n",
				replacement: "\t\t\t\tconst bindings = a.bindings\n",
				why: "A read is followed at every column it binds, as before: at the call's stage, which the projection sets to the parameter and no input holds, it reaches nothing below the projection, and the share is computed whole at one account's tasks, every posting, as metis's start and showItem computed the parts' ends."
			},
			{
				file: "packages/engine/src/lower/shapes/share/keys.ts",
				original: "\t\t...source.keys.map((k) => k.slot),\n",
				replacement: "",
				why: "A key's slot that one read alone binds is not followed: the key set's read of the node over the share is followed at no column, reading the tasks at none, every task, where the share's id is what the region's key set reads of them."
			}
		]
	})
