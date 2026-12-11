/**
 * A call writes each key's stamp head once, whatever its statements, on PostgreSQL 19 (physical/ddl/clocked.ts): over
 * three relations of a learner's scope, each with a clock, one call inserting a row of one, two or all three of them at
 * one learner. The call stamps the key once, its first stamp locking the head, and every insert statement fires the
 * clock's guard, which locks the head and sets it to the transaction's instant: a later guard of the same transaction
 * finds the head its own newest version, its lock the transaction's to its end, and writes nothing of it.
 *
 * The budget, per call after the first, from the WAL it wrote of the head's table (pg_walinspect): one heap LOCK and one
 * UPDATE of the key's head; the first call inserts it. Oracle: specification, PostgreSQL's own WAL records.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type HeadFeature,
	headGen,
	runHead
} from "#test/pg/write/head-writes/head-writes.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** A call stamping several relations of one key's scope locks and sets the key's head once. */
export const aCallStampingSeveralRelationsOfOneScopeKeyLocksAndSetsTheKeysHeadOnce =
	property.exhaust(finite(headGen), {
		box: "one, two or three relations of one learner's scope stamped a call, over two or three calls",
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"a call stamping 1 relations of one learner",
			"a call stamping 2 relations of one learner",
			"a call stamping 3 relations of one learner"
		] satisfies ReadonlyArray<Reached<HeadFeature>>,
		check:
			({ substrate }, c: Case<HeadFeature>) =>
			(drawn) =>
				Effect.provideServiceEffect(
					runHead(drawn, (f) => c.note(f)),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				),
		oracle: {
			kind: "specification",
			name: "one heap LOCK and one UPDATE of the key's head a call after the first, which inserts it, read from PostgreSQL's WAL"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/clocked.ts",
				original: '\t\t\t\t\t\t\t\t\t\t\tbinary("=", col(own, headStamper), thisTransaction)\n',
				replacement: "\t\t\t\t\t\t\t\t\t\t\tlit.bool(false)\n",
				why: "Every clock guard locks its keys' heads again, one its own transaction stamped already among them: a call stamping two or three relations of one learner writes a heap LOCK of the head for each guard after the first."
			}
		]
	})
