/**
 * Installations under their keys in one PostgreSQL 19 database (core/identity.ts InstallationKey, deploy/ledger/decide.ts
 * historyFault, adapter/migrate/apply-lock.ts): GRZ-2349's one-database rule, that an installation's key is its one
 * identity and no two installations share a name, a ledger or an apply lock.
 *
 * Each case runs on the file's database:
 * - Coexist: Shop v1, one library level, installed under two keys, `qtilike` and `metislike` allocations, renders
 *   `<key>_shop` and `__grizzle_<key>` for each, four schemas apart; each ledger is its own, at its own target, and each
 *   catalog stands under its key; each applies again with nothing to run.
 * - Same key, another history: a configuration declaring the key of the installation the database holds, over another
 *   history (Books, its first folder named apart), is refused before any statement as HistoryRefused `otherHistory`,
 *   naming the key, the catalog unchanged: QTI-service's inferred-root failure, metis's install claiming `qti`.
 * - Locks apart: while a session holds installation A's apply lock, installation B's whole first apply completes and
 *   is never ApplyBusy, and A's own apply is refused as busy.
 *
 * Oracle: the specification, GRZ-2349 NAMES LOCKED and QTI-service's ownership ruling. Features: each case.
 */

import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	keyCase,
	type KeyFeature,
	keyCaseGen
} from "#test/pg/migrate/installation-keys.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** Installations under their keys in one database coexist apart, refuse a key over another history, and migrate under locks of their own. */
export const installationsUnderTheirKeysInOneDatabaseCoexistRefuseAKeyOverAnotherHistoryAndMigrateUnderLocksOfTheirOwn =
	property.exhaust(finite(keyCaseGen), {
		box: "each of the three cases",
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"two installations of one level coexist",
			"the same key over another history refused",
			"two keys apply at once, one key once"
		],
		check:
			({ substrate }, cx: Case<KeyFeature>) =>
			(f) =>
				keyCase(f, cx.note).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "specification",
			name: "GRZ-2349: the key is the identity; <key>_<level>, __grizzle_<key>, the apply lock the key's; another history refused"
		},
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/migrate/apply-lock.ts",
				original: '	C.literal(C.advisoryKey({ kind: "apply", key }), "bigint")',
				replacement: '	C.literal(C.advisoryKey({ kind: "database" }), "bigint")',
				why: "Every installation's apply takes one lock, so B's apply is ApplyBusy while A's lock is held; locks apart fails."
			},
			{
				file: "packages/engine/src/deploy/ledger/decide.ts",
				original: "	if (committedFirst === undefined || committedFirst.name !== first.folder) {",
				replacement: "	if (committedFirst === undefined) {",
				why: "Another history's first folder passes as this one's; the same key over another history is not refused as otherHistory."
			}
		]
	})
