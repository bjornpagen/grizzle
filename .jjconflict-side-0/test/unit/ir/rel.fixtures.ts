/** What the properties of rel.test.ts read: its spaces, models and helpers. */

import { type Reached } from "@bjornpagen/testing/features"
import { constant, type Gen, weighted, steeredAtList, type Steered } from "@bjornpagen/testing/gen"
import { Array as Arr, Record } from "effect"
import { makeIdSupply } from "#compiler/core/ids.ts"
import { isRecord } from "#compiler/core/record.ts"
import type { ValidDag } from "#compiler/ir/rel.ts"
import { everyKind } from "#test/support/unit/ir/fixture.ts"
import { generatedDags } from "#test/support/unit/ir/population.ts"

/** The every-kind fixture's DAG: a node of every kind, each kind that keeps rows among them, three keeping every row. */
const everyKindDag: Gen<ValidDag> = constant(everyKind(makeIdSupply()).dag)

/** A DAG of the every-kind fixture or a generated one, the generated four times in five. */
export const dags = weighted([
	[1, everyKindDag],
	[4, generatedDags]
])

/**
 * `dags`, and a steered case whose turn aims at a pending situation drawn as the every-kind fixture, which holds a node
 * of every kind and so reaches every situation a node's kind decides on every draw.
 */
export const aimedDags = <const F extends string>(
	situations: ReadonlyArray<Reached<F>>
): Steered<ValidDag, F> =>
	steeredAtList(
		dags,
		Arr.map(situations, (situation) => [situation, everyKindDag] as const)
	)

/** The kinds of node that keep rows of their data input. */
export type Keeping = "Filter" | "Take" | "OrderedResult" | "Attach" | "Forbid" | "Step"

/** Whether `value` holds one of `edges` at any depth below it, an edge itself holding one, never read inside an edge. */
const holdsEdge = (value: unknown, edges: ReadonlySet<unknown>): boolean =>
	edges.has(value) ||
	(isRecord(value) && Arr.some(Record.values(value), (member) => holdsEdge(member, edges)))

/**
 * The containers `rebuilt`, a rebuild of `original` over its edges' values, holds anew where `original` holds no edge:
 * each part of the rebuild that is not the original's own part (a container built anew) while the original's part
 * holds none of `edges`, by its path below `path`. A rebuild that allocates only what its edges change has none. Each
 * part built anew is read below for its own parts; an edge and its value are not read.
 */
export const copiedApart = (
	original: unknown,
	rebuilt: unknown,
	edges: ReadonlySet<unknown>,
	path: string
): ReadonlyArray<string> => {
	if (original === rebuilt || edges.has(original) || !isRecord(original) || !isRecord(rebuilt)) {
		return []
	}
	const here = holdsEdge(original, edges) ? [] : [path]
	return [
		...here,
		...Arr.flatMap(Record.keys(original), (key) =>
			copiedApart(original[key], rebuilt[key], edges, `${path}.${key}`)
		)
	]
}
