/**
 * Where `grizzle check` reads a committed history's ledger (cli/files-check.ts historyPlaces): its first folder's ledger
 * stands where that folder created it, under a former layout in or beside the installation's pre-key root, which is the
 * installation's key, never a level's schema. A renamed installation, its levels installed as `<key>_<level>`, so reads
 * its history at the layouts it was drafted at, as migrate does (adapter/migrate/apply.ts).
 *
 * Property, against the specification: a first folder that creates the ledger rooted in the key's own schema stands
 * `rooted`, one that creates it in the internals schema under the former lead stands `prefixed`, and one that creates
 * neither stands at `internals`, even where a level's schema `<key>_<level>` holds a table of the former ledger's name.
 *
 * Space: drawn keys the rule admits, drawn level names, and each place of the roster of former layouts and the internals.
 *
 * Features: each place.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import type { LedgerPlace } from "#compiler/deploy/ledger/ledger.ts"
import { placedCase, placedGen } from "#test/unit/cli/history-places.fixtures.ts"

/** Check reads a committed history's ledger where its first folder laid it, rooted at the installation's key. */
export const checkReadsACommittedHistorysLedgerWhereItsFirstFolderLaidItRootedAtTheInstallationsKey =
	property.explore(placedGen, {
		needs: {},
		budget: { floor: 64, steered: 0 },
		situations: ["rooted", "prefixed", "internals"] satisfies ReadonlyArray<Reached<LedgerPlace>>,
		check: (_, c: Case<LedgerPlace>) => (placed) => placedCase(placed, c),
		oracle: {
			kind: "specification",
			name: "a former ledger laid in or beside the key's own schema, never a level's"
		},
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/cli/files-check.ts",
				original: '\t\tfirst === undefined ? "internals" : firstLedgerPlace(key, first),',
				replacement: '\t\tfirst === undefined ? "internals" : firstLedgerPlace(key + "_t", first),',
				why: "The former root read as another schema than the key, as a level's schema was before the fix: a renamed installation's rooted history reads at internals."
			}
		]
	})
