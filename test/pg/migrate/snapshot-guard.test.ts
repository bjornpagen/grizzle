/**
 * The strict-ancestor snapshot guard on PostgreSQL 19 (V1-AUTH's `"__grizzle_<key>".__require_snapshot(fingerprint,
 * chain)`): a served image is admitted where the ledger's head is its own snapshot or one compatible with it, refused
 * Behind (55Z03) where the head stands complete at a strict ancestor its chain names, Migrating (55Z02) while a folder
 * is unfinished, and Migrated (55Z01) otherwise.
 *
 * The case (snapshot-guard.fixtures.ts) drafts one installation's history of three folders, F1, F2 (breaking: a field
 * dropped, so F1's image is in no compatible run of it) and F3 (compatible), and an unrelated history of the same key;
 * applies F1 and F2; asks the guard, on a session of the installation's login, for each image; applies F3; asks again.
 *
 * Oracle: specification, V1-AUTH's verdict table: F3's image with the head at F2, an ancestor its chain names: Behind;
 * once F3 applied: admitted; F1's image past the breaking F2: Migrated; the unrelated image: Migrated.
 *
 * Box: the one history, exhausted.
 */

import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { runGuard } from "#test/pg/migrate/snapshot-guard.fixtures.ts"
import { baseSubstrate, Substrate } from "#test/support/substrate/substrate.ts"

/** The guard admits an image at the head, refuses one ahead of it Behind, and one past a breaking folder or of another history Migrated. */
export const theGuardAdmitsAnImageAtTheHeadRefusesOneAheadBehindAndOnePastABreakingFolderOrOfAnotherHistoryMigrated =
	property.exhaust(
		finite((source) => source.draw(element(["F1, breaking F2, F3"] as const))),
		{
			box: "one history of three folders, the second breaking, and an unrelated history of the same key",
			needs: { caseSubstrate: Substrate.fresh(baseSubstrate) },
			situations: [],
			check:
				({ caseSubstrate }) =>
				() =>
					Effect.provideServiceEffect(
						Effect.gen(function* () {
							const run = yield* runGuard
							assert.equal(
								run.aheadBefore,
								"55Z03",
								"an image whose chain names the head's complete target as a strict ancestor is Behind"
							)
							assert.equal(
								run.aheadAfter,
								"admitted",
								"once its folder applied, the image is admitted"
							)
							assert.equal(
								run.pastBreaking,
								"55Z01",
								"an image the head passed by a breaking folder is Migrated"
							)
							assert.equal(
								run.unrelated,
								"55Z01",
								"an image of an unrelated history of the same key is Migrated"
							)
						}).pipe(Effect.scoped),
						Substrate,
						Effect.map(caseSubstrate, (taken) => taken.substrate)
					),
			oracle: {
				kind: "specification",
				name: "V1-AUTH's verdict table of the strict-ancestor snapshot guard"
			},
			kept: [],
			kills: []
		}
	)
