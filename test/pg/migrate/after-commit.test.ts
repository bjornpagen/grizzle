/**
 * A call right after the crossing's COMMIT is served, on PostgreSQL 19: the V1 reader of the QTI-shaped installation
 * drafted before keys at PS-1280's pin polls a keyed read, one call after another, from before its V1 migrate (the
 * crossing and the transactional folder after it) starts until after it returns (after-commit.fixtures.ts).
 *
 * Oracle: specification, the snapshot guard's and the crossing's (QTI-service's ruling (a'), 05's): before the closing
 * COMMIT every call is refused typed, never served and never any other error class: stale for an image ahead of the
 * head (`migrating`: Behind or Migrating), or, while its login's role is not yet the name the crossing gives it, the
 * genuine sign-in failure, credentialRefused (adapter/live/call-error.ts serverCallError: class 28, 28P01
 * passwordRefused, else loginRefused), since nothing of the head is reachable before a session exists; once one call is
 * served, every later call is; and the first call begun after migrate returned is served.
 *
 * Features: a call refused before the closing COMMIT; the first call after it served.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import { type AfterFeature, runAfterCommit } from "#test/pg/migrate/after-commit.fixtures.ts"
import { populations } from "#test/pg/migrate/v1-adoption.fixtures.ts"
import { baseSubstrate, Substrate } from "#test/support/substrate/substrate.ts"

/** A reader polling across the V1 migrate is refused typed before its closing COMMIT, served after it, never both ways round. */
export const aReaderPollingAcrossTheV1MigrateIsRefusedTypedBeforeItsClosingCommitAndServedRightAfterIt =
	property.exhaust(
		finite((source) => source.draw(element(populations))),
		{
			box: "the QTI-shaped installation at 2248ec04 holding no rows, and one holding rows in every level, adopted by V1, its reader polling across migrate",
			needs: { caseSubstrate: Substrate.fresh(baseSubstrate) },
			situations: [
				"a call refused before the closing COMMIT",
				"the first call after it served"
			] satisfies ReadonlyArray<Reached<AfterFeature>>,
			check:
				({ caseSubstrate }, c: Case<AfterFeature>) =>
				(population) =>
					Effect.provideServiceEffect(
						Effect.gen(function* () {
							const run = yield* runAfterCommit(population)
							const shown = Formatter.format(run.answers)
							assert.ok(
								Arr.every(
									run.answers,
									(a) =>
										a.kind === "served" ||
										(a.kind === "stale" && a.reason === "migrating") ||
										(a.kind === "credentialRefused" &&
											(a.reason === "passwordRefused" || a.reason === "loginRefused"))
								),
								`every call is served, refused stale (migrating), or, while its login's role is not yet the name the crossing gives it, refused credentialRefused at sign-in (adapter/live/call-error.ts serverCallError: class 28, 28P01 passwordRefused), never another error class: ${shown}`
							)
							const firstServed = Arr.findFirstIndex(run.answers, (a) => a.kind === "served")
							assert.ok(
								firstServed._tag === "Some" &&
									Arr.every(Arr.drop(run.answers, firstServed.value), (a) => a.kind === "served"),
								`once a call is served every later call is: ${shown}`
							)
							assert.equal(
								run.answers[run.answers.length - 1]?.kind,
								"served",
								`the first call begun after migrate returned is served: ${shown}`
							)
							if (Arr.some(run.answers, (a) => a.kind !== "served")) {
								c.note("a call refused before the closing COMMIT")
							}
							c.note("the first call after it served")
						}).pipe(Effect.scoped),
						Substrate,
						Effect.map(caseSubstrate, (taken) => taken.substrate)
					),
			oracle: {
				kind: "specification",
				name: "the snapshot guard and the crossing: refused typed (stale migrating, or credentialRefused while the login is not yet renamed) before the closing COMMIT, served from the first call after it"
			},
			kept: [],
			kills: []
		}
	)
