/**
 * A containment into a target no write changes is held by its row probes, unlocked, never by its foreign key
 * (laws/model/plan.ts targetDischarge): PostgreSQL 19's check of a foreign key at each source row's write, its fast
 * path's too, locks the referenced row FOR KEY SHARE (ri_triggers.c ri_FastPathCheck's table_tuple_lock,
 * LockTupleKeyShare), so every concurrent writer referencing one content row is a locker of it: a MultiXact a locker
 * beyond the first, the tuple's xmax rewritten, its heap page dirtied and its WAL written, under a burst of hundreds of
 * starts a second at one bell, each writing its places at the same documents (metis's ledger.member_place into qti-pie's
 * sealed qti.document). A row the probe finds stands at every later state: no served write, upkeep or direct writer
 * updates or deletes an immutable relation's rows, and a data step that does re-checks every rule over it. On
 * PostgreSQL 19, over UnlockedProbe (unlocked-probe.fixtures.ts): Doc immutable, keyed (package, path), and Place
 * (writer, package, path) contained in it at its primary key.
 *
 * Each case stores some documents, then opens two to four writers' transactions at once, each inserting its places,
 * mostly at one document, and judging them (SET CONSTRAINTS ALL IMMEDIATE) while every other is still open, then each
 * commits where nothing refused it.
 *
 * Oracle: specification, the law's meaning and the lock it must not take (unlocked-probe.fixtures.ts runUnlocked): the
 * containment is held by row probes and no foreign key; a writer is refused exactly when it names a document not
 * stored, under 23503 and the containment's law; and every Doc tuple's xmax is 0 while the writers are open and after
 * they end. Red at main 4beedc7f, whose foreign key locks each named document (xmax a writer's xid or a MultiXact).
 *
 * Features: writers at one document, a writer refused by the containment, and every writer committed.
 */
import { type Reached } from "@bjornpagen/testing/features"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	runUnlocked,
	space,
	type UnlockedFeature,
	unlockedTemplate
} from "#test/pg/laws/unlocked-probe.fixtures.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"

/**
 * Concurrent writers referencing one content row take no lock on it, and the containment refuses exactly the writers
 * that name a document not stored.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const concurrentWritersIntoAnImmutableTargetLockNoRowOfItAndAreRefusedExactlyWhereTheyNameNoStoredFact =
	property.explore(space, {
		needs: { unlocked: Substrate.fresh(unlockedTemplate) },
		situations: [
			"writers at one document",
			"a writer refused by the containment",
			"every writer committed"
		] satisfies ReadonlyArray<Reached<UnlockedFeature>>,
		check:
			({ unlocked }, c) =>
			(burst) =>
				Effect.gen(function* () {
					const { substrate, value } = yield* unlocked
					const owner = yield* substrate.session({ ...ownerSession(), label: "owner" })
					const writers = yield* Effect.forEach(burst.writers, (_, i) =>
						substrate.session({ ...ownerSession(), label: `writer ${i}` })
					)
					yield* runUnlocked(value, owner, writers, burst, c)
				}).pipe(Effect.scoped),
		oracle: {
			kind: "specification",
			name: "the law's meaning and the lock it must not take: refused exactly where a writer names no stored document, and every document's xmax 0 in flight and after"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/laws/model/plan.ts",
				original: "\tif (whole === undefined) {\n\t\treturn targetDischarge(law, d)\n\t}",
				replacement:
					'\tif (whole === undefined) {\n\t\treturn targetChanges(d.to) ? targetDischarge(law, d) : unjudgedNative("computed")\n\t}',
				why: "A containment into a target no write changes is its foreign key again, as at 4beedc7f: each writer's check locks the documents it names FOR KEY SHARE, their xmax its xid or a MultiXact; the property fails."
			}
		]
	})
