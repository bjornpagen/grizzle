/**
 * The transaction's timestamp as a term (g.transactionTimestamp): a program reads the database's clock as a leaf of
 * its terms, written into its description as the `transactionTime` leaf wherever it is read (a rule's selection, a
 * projection, a change's guard), never as a parameter its caller states.
 *
 * Oracle: the specification, g.transactionTimestamp's JSDoc and desc.ts's Expr `transactionTime` leaf.
 */

import * as g from "@bjornpagen/grizzle-schema"
import type * as D from "@bjornpagen/grizzle-schema/desc"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Number as Num, Option, Predicate, Record as Rec } from "effect"
import { repoRoot } from "#test/support/files.ts"

const cases = ["a rule's selection", "a change's guard"] as const
type Case = (typeof cases)[number]

const Lease = g.relation("Lease", { id: g.int8, until: g.timestamp }, (l) => [l.id])
const Beat = g.relation("Beat", { id: g.int8, atMillis: g.int8 }, (b) => [b.id])
const L = g.schema("Clocked", [Lease, Beat], [])

const programs: Readonly<Record<Case, () => unknown>> = {
	"a rule's selection": () =>
		g.query("standing", L).rule((r) => {
			const { l } = r.vars({ l: Lease })
			return r
				.atom(Lease, { id: l.id, until: l.until })
				.select(g.gt(l.until, g.transactionTimestamp))
				.project({ id: l.id })
		}),
	"a change's guard": () =>
		g.updateProgram(
			"beat",
			L,
			g.call,
			g
				.transition(L)
				.params({ beats: g.tuplesOf(Beat) })
				.changes((u, p) => [
					u
						.insert(Beat, p.beats)
						.where((b) => g.le(b.atMillis, g.epochMillis(g.transactionTimestamp)))
				]),
			[],
			[],
			() => []
		)
}

/** How many clock leaves a description node holds, at any depth. */
const clockLeaves = (node: unknown): number =>
	Arr.isArray(node)
		? Num.sumAll(Arr.map(node, clockLeaves))
		: Predicate.isObject(node)
			? (Reflect.get(node, "kind") === "transactionTime" ? 1 : 0) +
				Num.sumAll(Arr.map(Rec.values(node), clockLeaves))
			: 0

/** The one program the layer's description holds. */
const programOf = (layer: D.Schema): unknown =>
	Arr.head<unknown>(layer.queries).pipe(
		Option.orElse(() => Arr.head<unknown>(layer.updatePrograms)),
		Option.getOrElse(() => assert.fail("one program"))
	)

export const theTransactionsTimestampIsALeafOfItsReader = property.exhaust(
	finite((source) => source.draw(element(cases))),
	{
		needs: {},
		situations: [],
		check: () => (c: Case) =>
			Effect.sync(() => {
				const described = descOf(
					repoRoot,
					Arr.map(Rec.toEntries({ L, program: programs[c]() }), ([name, value]) => ({
						module: "clock.schema.ts",
						export: name,
						value
					}))
				)
				assert.ok(described.kind !== "refused", `${c} reading the clock is described`)
				const input = Option.getOrElse(Arr.head(described.inputs), () =>
					assert.fail("one installation")
				)
				const layer = Option.getOrElse(Arr.head(input.description.schemas), () =>
					assert.fail("the layer")
				)
				const program = programOf(layer)
				assert.equal(clockLeaves(program), 1, "one clock leaf, where it is read")
			}),
		oracle: {
			kind: "specification",
			name: "g.transactionTimestamp's JSDoc and desc.ts's Expr transactionTime leaf"
		},
		box: "a query selecting by the clock and an update program guarding by it",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/index.ts",
				original: 'leaf(timestamp.ty, {\n\tkind: "transactionTime"\n})',
				replacement: 'leaf(timestamp.ty, { kind: "param", name: "now" })',
				why: "The clock is written as a parameter the caller states, so a caller chooses the instant a lease is judged at."
			}
		]
	}
)
