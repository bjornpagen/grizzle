/**
 * A negation tested at each driven key reads its union at that key alone, never at the set of every driven key:
 * qti-pie's Timeback filterMetadataCountOf drives MetadataString's range to its keys' LiveEntry rows and tests each key
 * by `r.not(allFails, { identifier })`, a union of rules over LiveEntry. At 95cd1e42 the key analysis keyed that union at
 * the driver's key set while the CTE policy lowered it per key in place, so each key's test joined the set of every
 * driven key inside it: d keys read d times each, 1,208 keys 1.46M inner loops, 15.2 s.
 *
 * On PostgreSQL 19, keys of two kinds each holding the path's value (row-key-negation.fixtures.ts), every table in each
 * pg_class state, the read run with no advice in force.
 *
 * Oracle: no node of the plan runs more loops than the driver's keys, and no CTE is scanned per row for more than one row
 * a loop.
 *
 * Space: the keys, each pg_class state.
 *
 * Features: each pg_class state.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type NegationFeature,
	negationGen,
	rowKeyNegationTemplate,
	runNegation
} from "#test/pg/lower-shapes/row-key-negation.fixtures.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

const situations = [
	"with every table never vacuumed",
	"with every table counted empty",
	"with every table analyzed",
	"with every table skewed",
	"with every table large"
] as const satisfies ReadonlyArray<Reached<NegationFeature>>

/** Each driven key's negation reads its union at the key alone: loops linear in the driven keys. */
export const aNegationTestedAtEachDrivenKeyReadsItsUnionAtThatKeyAlone = property.explore(
	negationGen,
	{
		needs: { stored: Substrate.rolledBack(rowKeyNegationTemplate) },
		situations,
		check:
			({ stored }, c) =>
			(drawn) =>
				Effect.gen(function* () {
					const { connection, value } = yield* stored
					yield* runNegation(value.installed, connection, drawn, c)
				}),
		oracle: {
			kind: "universal",
			name: "each driven key's negation at the key alone: no node runs more loops than the driven keys, no CTE scanned per row past one row a loop, with no advice in force, in any pg_class state"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/shapes/share/keys.ts",
				original: "\t\t\t!atRows(node) &&\n",
				replacement: "",
				why: "A union read per driven key in place is keyed at the driver's key set again (95cd1e42): each key's test joins the set of every driven key inside it, the arms run d times a key, d squared loops."
			}
		]
	}
)
