/**
 * An attachment deduplicates its rows once, over every parent's, and only where nothing proves its child unique at
 * each parent (lower/shapes/attach attachedSet): its child read at each parent key (keyedRows) is fenced by an OFFSET 0
 * and deduplicated by no node of its own, and no DISTINCT is placed in the child for the attachment's sake, whose
 * child edge its own set absorbs (analysis/physical/consumers.ts). Before, that read was a SELECT DISTINCT, the fence
 * that kept PostgreSQL from flattening it, and the placement realized an unproved child `distinct` besides, each run
 * as a sort and Unique or a HashAggregate again for each parent row, rescanned and reset each time, even where the facts proved the child unique and the part's own set elided its DISTINCT: qti-pie's
 * timeback testItemsOf took 45 s where its joined reads took 6.5, 0.07 to 0.16 ms a parent row with no child row to
 * read (TIMEBACK-PERF's repro: 3,021 ms as emitted, 13.4 ms without the DISTINCT). The bound: no aggregate where
 * uniqueness is proved, and one index range a parent key.
 *
 * On PostgreSQL 19, a family's parents and children (attachment-dedup.fixtures.ts): Child keyed by its parent's number
 * and its place; every parent read with its children's places and values, unique at each parent by the key, and with
 * its children's values alone, which two children of one parent may share; each read at each parent key, its tables in
 * each pg_class state (test/support/advice.ts PgClassState), run under its carried advice once the plan laws hold over
 * it.
 *
 * Oracle: universal, read off the plan PostgreSQL ran (EXPLAIN ANALYZE): the placed read's plan holds no node that
 * deduplicates (Aggregate, Unique, SetOp); every such node of the valued read's runs at most once.
 *
 * Features: each pg_class state.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type DedupFeature,
	dedupGen,
	dedupTemplate,
	runPlaced,
	runValued
} from "#test/pg/lower-shapes/attachment-dedup.fixtures.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** Each pg_class state its tables stand in, the situations of every property. */
const states = [
	"its tables never vacuumed",
	"its tables counted empty",
	"its tables analyzed",
	"its tables skewed",
	"its tables large"
] as const satisfies ReadonlyArray<Reached<DedupFeature>>

/**
 * Every parent with its children, read at each parent key and unique there by Child's key, plans no node that
 * deduplicates, in any pg_class state.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const anAttachmentWhoseChildIsProvedUniqueAtEachParentPlansNoDeduplication =
	property.explore(dedupGen, {
		needs: { stored: Substrate.rolledBack(dedupTemplate) },
		situations: states,
		check:
			({ stored }, c) =>
			(drawn) =>
				Effect.gen(function* () {
					const { connection, value } = yield* stored
					yield* runPlaced(value.installed, connection, drawn, c)
				}),
		oracle: {
			kind: "universal",
			name: "the plan PostgreSQL ran holds no Aggregate, Unique or SetOp node"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/shapes/attach/index.ts",
				original:
					"\treturn cx.leadRowCtes(headingRead(child.heading, source.map, source.item, where, []), ctes)\n",
				replacement:
					"\treturn cx.leadRowCtes(\n\t\tselect(factSetCore(headingFacts(child.heading, source.map), [source.item], where)),\n\t\tctes\n\t)\n",
				why: "The child read at each parent key is a SELECT DISTINCT again, as before attachedSet: a sort and Unique run for each parent key, though Child's key proves its rows unique there."
			},
			{
				file: "packages/engine/src/lower/shapes/attach/index.ts",
				original: '\tfacts.childUniquePerParent(attach).kind === "unproved"\n',
				replacement: "\ttrue\n",
				why: "The attachment deduplicates its rows wherever its child is unique at each parent or not: the part's rows a DISTINCT over every parent's though Child's key proves them unique."
			}
		]
	})

/**
 * Every parent with its children's values, which two children of one parent may share, deduplicates them once, over
 * every parent's rows, never again for each parent key, in any pg_class state.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const anAttachmentWhoseChildMayRepeatDeduplicatesOnceNeverForEachParentKey =
	property.explore(dedupGen, {
		needs: { stored: Substrate.rolledBack(dedupTemplate) },
		situations: states,
		check:
			({ stored }, c) =>
			(drawn) =>
				Effect.gen(function* () {
					const { connection, value } = yield* stored
					yield* runValued(value.installed, connection, drawn, c)
				}),
		oracle: {
			kind: "universal",
			name: "every Aggregate, Unique or SetOp node of the plan PostgreSQL ran runs at most once"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/shapes/attach/index.ts",
				original:
					"\treturn cx.leadRowCtes(headingRead(child.heading, source.map, source.item, where, []), ctes)\n",
				replacement:
					"\treturn cx.leadRowCtes(\n\t\tselect(factSetCore(headingFacts(child.heading, source.map), [source.item], where)),\n\t\tctes\n\t)\n",
				why: "The child read at each parent key is a SELECT DISTINCT again: its values deduplicated by a node run for each parent key, the part's own deduplication over every parent's rows beside it."
			},
			{
				file: "packages/engine/src/analysis/physical/consumers.ts",
				original: '\t\t\treturn [pass(node.parent, "parent"), ignore(node.child, "child")]\n',
				replacement: '\t\t\treturn [pass(node.parent, "parent"), observe(node.child, "child")]\n',
				why: "The attachment's child edge observes its repeats again, so the placement realizes the child distinct: its DISTINCT inside the read at each parent key, a sort and Unique run for each parent key."
			}
		]
	})
