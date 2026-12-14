/**
 * An installation's identity before any append (deploy/ledger/decide.ts historyFault), with no database.
 *
 * The ledger of `__grizzle_<key>` is the committed history's exactly when its first folder starts from the key's empty
 * snapshot, its first folder is the history's first, and every folder it records, the head included, is a folder of
 * the history recorded with the history's fingerprints. migrate checks it under its apply lock before it appends.
 *
 * Property, against the specification spelled in the fixtures apart from the code under test: a drawn history of one
 * to five folders and a drawn ledger, a prefix of it (none, some, all), another key's ledger, another first folder,
 * another history under the same key (its folders named as the history's, to other targets: a key collision), a folder
 * the history lacks, a folder recorded with other fingerprints, or a ledger beside an empty history, is refused
 * exactly as the specification says, by the fault it names.
 *
 * Features: each of those.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { historyCase, type HistoryFeature, historyGen } from "#test/unit/deploy/history.fixtures.ts"

/** An installation's identity before any append refuses a drawn ledger exactly when it is another key's, starts another history or records a head the committed history lacks. */
export const anInstallationsIdentityBeforeAnyAppendRefusesALedgerExactlyWhenItIsAnotherKeysStartsAnotherHistoryOrRecordsAHeadTheHistoryLacks =
	property.exhaust(finite(historyGen), {
		box: "every history of one to five folders against every drawn ledger",
		needs: {},
		situations: [
			"no folder applied",
			"a prefix applied",
			"the whole history applied",
			"another key's ledger",
			"another first folder",
			"another history under the same key",
			"a folder the history lacks",
			"a folder recorded with other fingerprints",
			"an empty history"
		] satisfies ReadonlyArray<Reached<HistoryFeature>>,
		check: (_, c: Case<HistoryFeature>) => (drawn) => historyCase(drawn, c),
		oracle: {
			kind: "specification",
			name: "the key's empty snapshot first, the history's first folder first, every recorded folder the history's"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/deploy/ledger/decide.ts",
				original: "	if (first.source !== empty) {",
				replacement: "	if (first.source === undefined) {",
				why: "Another key's ledger is read as this one's; the property fails at another key's ledger."
			},
			{
				file: "packages/engine/src/deploy/ledger/decide.ts",
				original: "		return c === undefined || !recordedAs(c, r)",
				replacement: "		return c === undefined",
				why: "A folder recorded with other fingerprints passes as the history's; the property fails there."
			},
			{
				file: "packages/engine/src/deploy/ledger/decide.ts",
				original: "	folder.target === recorded.target",
				replacement: "	true",
				why: "Another history under the same key, its first folder named as this one's, passes as this one's (the key collision qti-pie's dry run at d7529cf9 met only at the file digests); the property fails at another history under the same key and at a folder recorded with other fingerprints."
			}
		]
	})
