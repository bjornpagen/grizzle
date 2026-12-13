/**
 * A query matching a context, imported under an empty bind map, is read in the session that runs it: never a closed
 * import, never frozen at the installation, however closed the relations beside the context (context-imports.fixtures.ts).
 *
 * Features: two sessions of one subject or of distinct ones, each holding powers or none.
 */

import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Result, String as Str } from "effect"
import { Db } from "#adapter/public/db.ts"
import {
	featuresOf,
	type GatesFeature,
	gatesAt,
	gatesCase,
	gatesTemplate,
	powersOf,
	type Subject
} from "#test/pg/served/context-imports.fixtures.ts"
import { bounded } from "#test/support/deadline.ts"
import { servedFixture } from "#test/support/served-db.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"
import { withLayer } from "#test/support/with-layer.ts"
import { tokenOf } from "#test/support/worlds.ts"

/** Two sessions of distinct claims, open at once, each read its own rows of a context-reading import. */
export const anImportOfAQueryMatchingAContextIsReadInTheSessionThatRunsItSoTwoSessionsOfDistinctClaimsEachReadTheirOwnRows =
	property.exhaust(finite(gatesCase), {
		needs: { gates: Substrate.fresh(gatesTemplate) },
		situations: [
			"two sessions of one subject",
			"two sessions of distinct subjects",
			"a session holding powers",
			"a session holding none"
		] satisfies ReadonlyArray<GatesFeature>,
		check:
			({ gates }, k: Case<GatesFeature>) =>
			(c) =>
				gates.pipe(
					Effect.flatMap((taken) =>
						Effect.provideService(
							Effect.gen(function* () {
								k.noteAll(featuresOf(c))
								const m = taken.value
								const served = yield* servedFixture(m, gatesAt(m.declared).desk)
								return yield* Effect.gen(function* () {
									const open = (subject: Subject) =>
										Db.open(served.login.roles.staff, { token: tokenOf({ sub: subject }) }).pipe(
											Effect.result,
											Effect.flatMap((opened) =>
												Result.isFailure(opened)
													? Effect.die(`${subject}'s token was refused: ${opened.failure.message}`)
													: Effect.succeed(opened.success)
											)
										)
									const first = yield* open(c.first)
									const second = yield* open(c.second)
									const read = (db: typeof first) =>
										Effect.map(db.workload.mine.once(), (rows) =>
											Arr.sort(
												Arr.map(Arr.fromIterable(rows), (row): string => row.power),
												Str.Order
											)
										)
									const firstReads = yield* read(first)
									const secondReads = yield* read(second)
									assert.deepEqual(
										firstReads,
										[...powersOf(c.first)],
										`${c.first}'s session reads its own powers`
									)
									assert.deepEqual(
										secondReads,
										[...powersOf(c.second)],
										`${c.second}'s session reads its own powers, beside ${c.first}'s`
									)
								}).pipe(Effect.scoped, withLayer(served.layer))
							}),
							Substrate,
							taken.substrate
						)
					),
					Effect.scoped,
					bounded
				),
		oracle: {
			kind: "specification",
			name: "each session's read of the import answers the powers Holds gives the session's own subject"
		},
		box: "two sessions at once, each of ann (edit, review), bob (operate) or cat (none), each reading the program that imports the context-reading powers under an empty bind map",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/schema/walk.ts",
				original:
					"\t\tif (closed && Object.keys(bind).length === 0 && inner.contexts.size === 0) {\n",
				replacement: "\t\tif (closed && Object.keys(bind).length === 0) {\n",
				why: "A query's reads leave its contexts out: the import of powers is taken for a closed derivation of Holds alone and frozen at the installation, its table filled from the migrating session's claims, refused at migration (22P02) or answering every session the installation's rows."
			}
		]
	})
