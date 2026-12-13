/**
 * A call sets each key's stamp head once, whatever its statements, on PostgreSQL 19 (physical/ddl/clocked.ts): over
 * three relations of a learner's scope, each with a clock, one call inserting a row of one, two or all three of them at
 * one learner. The call's first stamp locks the head, and every insert statement fires the clock's guard, one upsert of
 * the head by its arbiter: the first sets it to the transaction's instant; a later guard of the same transaction finds
 * the head its own newest version at that instant and updates nothing, its arbiter having locked that version first, as
 * PostgreSQL locks before it reads an ON CONFLICT's WHERE (src/backend/executor/nodeModifyTable.c ExecOnConflictUpdate):
 * a heap LOCK record, no index probe, where reading first whether its own transaction set the head cost a B-tree
 * descent a key (qti-pie's itemsMetadataWrite, 6 head descents a key at grizzle ee0c61ed, 2 since).
 *
 * The budget, per call, from the WAL it wrote of the head's table (pg_walinspect): one UPDATE of the key's head, one
 * heap LOCK, and a second where a later guard meets the version the first wrote; the first call inserts it. Oracle: specification, PostgreSQL's own WAL records.
 *
 * A place's head holds no state (physical/ddl/stamps.ts): its table is unlogged, so a call stamping one or two groups
 * writes no WAL of it; and emptied before a call, as PostgreSQL leaves an unlogged table after crash recovery and on a
 * replica promoted at a failover (PlanetScale's HA among them), which replicates none of its rows, the next stamp reads
 * its place from the group's stored rows again and never takes one a row holds: each group's places still run gapless
 * from 0; and a stamp reads its group's greatest place by one descent of the relation's primary key,
 * whatever the group holds (pg_stat_statements, pageinspect).
 */
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type ClockFeature,
	clockGen,
	type PlaceFeature,
	placeGen,
	type ReadFeature,
	readGen,
	runClock,
	runPlace,
	runPlaceRead
} from "#test/pg/write/head-writes/head-writes.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** A call stamping several relations of one key's scope sets the key's head once and locks it at most twice. */
export const aCallStampingSeveralRelationsOfOneScopeKeySetsTheKeysHeadOnceAndLocksItAtMostTwice =
	property.exhaust(finite(clockGen), {
		box: "one, two or three relations of one learner's scope stamped a call, over two or three calls",
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"a call stamping 1 relations of one learner",
			"a call stamping 2 relations of one learner",
			"a call stamping 3 relations of one learner"
		] satisfies ReadonlyArray<Reached<ClockFeature>>,
		check:
			({ substrate }, c: Case<ClockFeature>) =>
			(drawn) =>
				Effect.provideServiceEffect(
					runClock(drawn, (f) => c.note(f)),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				),
		oracle: {
			kind: "specification",
			name: "one UPDATE of the key's head a call, one heap LOCK and a second where a later guard meets the first's version, the first call inserting it, read from PostgreSQL's WAL"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/clocked.ts",
				original: '\t\t\t\t\t\tbinary("<>", col(head, headStamper), thisTransaction),\n',
				replacement: "\t\t\t\t\t\tlit.bool(true),\n",
				why: "Every clock guard updates its keys' heads, one its own transaction set already at the instant among them: a call stamping two or three relations of one learner writes an UPDATE of the head for each guard after the first."
			}
		]
	})

/** A call stamping a place's groups writes each group's head once, its lock, and never sets it. */
export const aCallStampingAPlacesGroupsWritesNoWalOfItsHeadAndStampsGaplessThroughAnEmptiedHead =
	property.exhaust(finite(placeGen), {
		box: "one or two learners' groups of a place stamped a call, over two or three calls, the head kept or emptied before the last",
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"a call stamping 1 groups of a place",
			"a call stamping 2 groups of a place",
			"a place's head emptied before a call, as a crash or a failover to a promoted replica leaves it"
		] satisfies ReadonlyArray<Reached<PlaceFeature>>,
		check:
			({ substrate }, c: Case<PlaceFeature>) =>
			(drawn) =>
				Effect.provideServiceEffect(
					runPlace(drawn, (f) => c.note(f)),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				),
		oracle: {
			kind: "specification",
			name: "no WAL record of an unlogged head, read from PostgreSQL's WAL, and each group's places gapless from 0"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/stamps.ts",
				original: '\tplace: "unlogged"\n',
				replacement: '\tplace: "logged"\n',
				why: "A place's head is logged: every call's lock of it writes a heap LOCK record, and its group's first an INSERT."
			}
		]
	})

/** A stamp reads its group's greatest place by one descent of its relation's primary key, whatever the group holds. */
export const aStampReadsItsGroupsGreatestPlaceByOneDescentOfTheKey = property.exhaust(
	finite(readGen),
	{
		box: "a group of 10 or 3000 stored places, then one call stamping it",
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"a group of 10 stored places",
			"a group of 3000 stored places"
		] satisfies ReadonlyArray<Reached<ReadFeature>>,
		check:
			({ substrate }, c: Case<ReadFeature>) =>
			(drawn) =>
				Effect.provideServiceEffect(
					runPlaceRead(drawn, (f) => c.note(f)),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				),
		oracle: {
			kind: "specification",
			name: "one B-tree descent to the group's last entry and one heap page, from pg_stat_statements and the key's levels (pageinspect)"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/stamps.ts",
				original: "\t\t\t\t\torderBy: [desc(place)],\n",
				replacement: "\t\t\t\t\torderBy: [asc(place)],\n",
				why: "The stamp reads its group's least place, so a group holding places stamps one it holds and the call is refused at the key."
			}
		]
	}
)
