/**
 * A union whose two arms each read a column from one row of a relation at its key, the two rows fixing one field to
 * different literals, is keyed by that column (logical/props.ts unionProps, ir/keys.ts KeyedSeparation): two rows of the
 * arms agreeing at it read the relation's one row at it, whose field holds one value, never both. ledger's endedBy is
 * the shape: the writer's end by its candidate beside its end by its event, PartEnd's one row at its part, so the end a
 * part attaches is at most one.
 *
 * The box (keyed-arms.fixtures.ts), exhausted, over the work model: two arms each of Task's rows, fixing their kind to
 * Automatic, to Manual or to neither, each tagged by a literal of its own, both delivering Task's id or its account.
 *
 * Oracle: the rule restated (keyed-arms.fixtures.ts keyedByColumn), a specification: keyed by the column exactly where it
 * is Task's key and the arms fix Task's kind to different literals; else keyed by its whole heading alone. Every proof
 * the analysis gives passes the key kernel (test/support/keys/kernel.ts), which reads the arms' nodes itself; each
 * forgery of its keyed separation, the field, the relation or the key renamed, the kernel refuses, and so does the
 * proof held to a union whose arms fix one kind; and every node's properties decide as the reference's
 * (test/support/reference-props), each reading its own properties of its inputs.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Order } from "effect"
import { analyzeLogical, checkerEvidence, everyNode } from "#compiler/logical/annotate.ts"
import { succeeded } from "#test/support/assert.ts"
import { KeyKernel } from "#test/support/keys/kernel.ts"
import { validateDag } from "#test/support/oracle/dag-validate.ts"
import {
	type KeyedFeature,
	keyedByColumn,
	keyedCaseGen,
	keyedDag,
	forgedKeys
} from "#test/unit/analysis/logical/keyed-arms.fixtures.ts"
import { agreeOn } from "#test/unit/analysis/logical/props-oracle.fixtures.ts"

/** A union whose arms read one keyed row fixing a field apart is keyed by the key's columns, and by nothing else. */
export const aUnionWhoseArmsReadOneRowAtAKeyFixingAFieldApartIsKeyedByThatKey = property.exhaust(
	finite(keyedCaseGen),
	{
		needs: {},
		situations: [
			"first Automatic",
			"first Manual",
			"first any",
			"second Automatic",
			"second Manual",
			"second any",
			"id delivered",
			"account delivered",
			"keyed by the column",
			"keyed by its whole heading"
		] satisfies ReadonlyArray<Reached<KeyedFeature>>,
		check: (_, c: Case<KeyedFeature>) => (drawn) =>
			Effect.sync(() => {
				const { q, union } = keyedDag(drawn)
				const what = Formatter.format(drawn)
				const analysis = succeeded(analyzeLogical(q.build(union).dag, checkerEvidence, everyNode))
				validateDag(analysis.dag)
				const props = analysis.props.get(union)
				assert.ok(props !== undefined, "the union's properties, kept")
				const keys = Arr.map(props.keys, (k) => Arr.join(Arr.sort([...k.key], Order.String), ","))
				const keyed = keyedByColumn(drawn)
				assert.deepEqual(
					keys,
					[
						keyed
							? drawn.delivered
							: Arr.join(Arr.sort([drawn.delivered, "tag"], Order.String), ",")
					],
					`${what}: the union's one key, its column where a key tells its arms apart, its whole heading else`
				)
				const kernel = new KeyKernel(analysis.dag, { keyedViews: false })
				const node = analysis.of(union).node
				for (const proof of props.keys) {
					assert.deepEqual(
						kernel.check(proof, node),
						[],
						`${what}: the key kernel accepts the union's key`
					)
					for (const forged of forgedKeys(proof)) {
						assert.ok(
							kernel.check(forged, node).length > 0,
							`${what}: the key kernel refuses a forged keyed separation`
						)
					}
					if (keyed) {
						const built = keyedDag({ ...drawn, second: drawn.first })
						const there = succeeded(
							analyzeLogical(built.q.build(built.union).dag, checkerEvidence, everyNode)
						)
						assert.ok(
							new KeyKernel(there.dag, { keyedViews: false }).check(
								proof,
								there.of(built.union).node
							).length > 0,
							`${what}: the key kernel refuses its keyed separation held to arms fixing one kind`
						)
					}
				}
				agreeOn(analysis.dag, false, () => undefined)
				c.note(`first ${drawn.first}`)
				c.note(`second ${drawn.second}`)
				c.note(`${drawn.delivered} delivered`)
				c.note(keyed ? "keyed by the column" : "keyed by its whole heading")
			}),
		oracle: {
			kind: "specification",
			name: "logical/props.ts unionProps: keyed by a column both arms read from one row of a relation at its key, the rows fixing a field to different literals; the key kernel and the reference props agree"
		},
		box: "two arms of Task's rows, each fixing its kind to Automatic, Manual or neither and tagged apart, delivering Task's id or its account",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/logical/props.ts",
				original: "\t\t\t\tkeyedSeparation(at, i, j, a, b)\n",
				replacement: "\t\t\t\tundefined\n",
				why: "A union told apart by literals and absences alone: ledger's endedBy, the writer's end by its candidate beside its end by its event, keyed by its whole heading, so the end a part attaches is no Option and the types' Option of it is refused (qti-pie FX-LEDGER)."
			},
			{
				file: "test/support/keys/kernel.ts",
				original: "\t\t...(Arr.some(ours, (x) => Arr.some(theirs, (y) => x !== y))\n",
				replacement: "\t\t...(true\n",
				why: "The kernel takes a keyed separation's word that the arms' rows fix its field apart: one held to arms fixing one kind passes."
			}
		]
	}
)
