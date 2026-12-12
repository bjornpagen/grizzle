/**
 * A key's test of a stored relation read at each key a page walks probes the relation through an index led by the key:
 * qti-pie's Timeback filterUpdatedAtDesc tested `metadata.subject='Math'` on items at each walked key through
 * MetadataString's (kind, depth, path, value_digest) index, the key a filter, every Math string of the kind read a key
 * (2,455 keys, 4.2M buffers, 10 s at e09f6a89), and its metaMatchAny probed the key's strings once a clause (80 clauses,
 * 2.59M probes, 9.5 s). Under a generic plan every candidate index's row estimate clamps to one (selfuncs.c
 * genericcostestimate), so PostgreSQL ranks them by their quals' cost alone and binding the key costs more, never less.
 *
 * On PostgreSQL 19, keys of two kinds each holding strings at several paths over two changes, every item's subject the
 * same `Math` (key-led-probe.fixtures.ts), the tables in each pg_class state (test/support/advice.ts PgClassState), the
 * listing's first window read as a reader of an installation of no plan advice serves it (core/advice.ts KeyCarrier
 * `shape`), its plan with no advice in force: S3, a required `=` clause on the subject; S1, `~` clauses one of which
 * matches every subject; a range, a `>=` clause the subject meets (metaAll's `ge` arm); and not equal, a `!=` clause
 * no item's subject equals, the clause rows an existence test of each key's strings (metaAllNe).
 *
 * Oracle: the window holds the first ten ids; every scan of Str is a probe of an index whose leading column is the key's
 * id, the id in its index condition, reading at most the walked id's rows a loop, of every kind and change (a
 * sequential scan at most one probe's pages a loop); in S1 Str is probed at most once a key the walk of Live reads,
 * never once a clause.
 *
 * Space: the keys (50 to 400 a kind), the paths (2 to 5), the S1 clauses (3 to 20), each pg_class state.
 *
 * Features: each pg_class state.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type KeyLedFeature,
	keyLedGen,
	keyLedProbeTemplate,
	runKeyLed
} from "#test/pg/lower-shapes/key-led-probe.fixtures.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

const situations = [
	"with its tables never vacuumed",
	"with its tables counted empty",
	"with its tables analyzed",
	"with its tables skewed",
	"with its tables large"
] as const satisfies ReadonlyArray<Reached<KeyLedFeature>>

/** A key's test of Str at each walked key probes an index led by the key, one key's rows a loop, once a key. */
export const aKeysTestOfAStoredRelationProbesTheIndexLedByTheKey = property.explore(keyLedGen, {
	needs: { stored: Substrate.rolledBack(keyLedProbeTemplate) },
	situations,
	check:
		({ stored }, c) =>
		(drawn) =>
			Effect.gen(function* () {
				const clone = yield* stored
				yield* runKeyLed(clone.value.installed, clone, drawn, c)
			}),
	oracle: {
		kind: "universal",
		name: "each key's test of Str probes an index led by the key, the key in its index condition, at most the walked id's rows a loop and, for a list of clauses, once a key the walk reads, with no advice in force, in any pg_class state"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/core/advice.ts",
			original: '\tabsent: "shape"\n',
			replacement: '\tabsent: "advice"\n',
			why: "An installation of no plan advice states every equality of a per-key test inside its fence (e09f6a89): under a generic plan every index's rows clamp to one, the index led by the call's values binds fewest conditions and wins, the key a filter, every Math string of the kind read at each key."
		},
		{
			file: "packages/engine/src/sql/bind.ts",
			original: '\t\t\tpast.kind !== "allen" && entry.join !== "left" && w0 !== undefined\n',
			replacement: "\t\t\tfalse\n",
			why: "A probe of the key's strings driven by the clause rows keeps them in its fence (e09f6a89's metaMatchAny): it probes once a clause, the kind-led index chosen where its rows clamp, never the key's strings once a key."
		},
		{
			file: "packages/engine/src/sql/bind.ts",
			original: "\t\t\torderBy: mapNonEmpty(walked.order, (c) => asc(col(inner, c))),\n",
			replacement: "",
			why: "A fence at the walked key alone, in no order, is a read whose generic estimate is the key's share by statistics taken over a table's first rows (`skewed`): its sequential scan is the cheaper path, every key's strings read at each key."
		},
		{
			file: "packages/engine/src/sql/bind.ts",
			original: '\t\t\ttable === undefined || (access.kind !== "seek" && access.kind !== "range")\n',
			replacement: '\t\t\ttable === undefined || access.kind !== "seek"\n',
			why: "A per-key read that ranges its value past its equalities keeps every equality in its fence (metaAll's ge arm): where its rows clamp, the kind-led index binds fewest conditions and wins, the key a filter."
		},
		{
			file: "packages/engine/src/sql/bind.ts",
			original: "\t\t\treadsArrays(e) ||\n",
			replacement: "",
			why: "A per-key read whose list is read inside an existence test of its level (metaAllNe) is not seen as a test of the list: its kind beside its key stays in its fence, and where its rows clamp the kind-led index wins."
		}
	]
})
