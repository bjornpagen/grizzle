/**
 * The `<schema>.__migrations` ledger's state as `grizzle migrate` reads it (deploy/ledger/ledger.ts ledgerState),
 * generated: the rows any sequence of applies leaves, its folders' and its files', each in any order the rows
 * statements could return them, and the damage no apply leaves.
 *
 * - **The model:** an apply records each folder in name order, its folder's row, holding its source, target and file
 *   count, in the transaction of its first file (or alone for a folder of no file) and each file's row in that file's
 *   own transaction. A folder is complete exactly when the ledger records as many of its files as its row holds, the
 *   latest target is the last complete folder's (the empty snapshot's before any), and only the last folder may be
 *   partial, since a failed apply stops there. A drafted folder reaches a new snapshot; a custom one keeps its source,
 *   and one of no file completes on its folder's row alone.
 * - **Planted damage, refused as MalformedArtifact naming the folder:** a folder whose source is not the latest complete
 *   folder's target (the empty snapshot's for the first); a folder whose row holds fewer files than the ledger records
 *   of it; a partial folder that another folder follows.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { ledgerState } from "#compiler/deploy/ledger/ledger.ts"
import { refused, succeeded } from "#test/support/assert.ts"
import {
	empty,
	type LedgerFeature,
	ledgerSpace,
	modelState,
	notesOf,
	plantedRows
} from "#test/unit/deploy/ledger.fixtures.ts"

/** The ledger's state is the model's for every ledger an apply leaves, in any row order, and refuses every damage no apply leaves, naming its folder. Its rotating stream runs its suite's 300 runs from before it was a property (test/unit/deploy/ledger.test.ts at 4ca3036a); its space is aimed at each of its situations (ledgerSpace), so its steered phase is one case per situation, derived. */
export const theLedgersStateIsTheModelsForEveryLedgerAnApplyLeavesInAnyRowOrderAndRefusesEveryDamageNoApplyLeavesNamingItsFolder =
	property.explore(ledgerSpace, {
		needs: {},
		budget: { floor: 75 },
		check: (_, c: Case<LedgerFeature>) => (l) =>
			Effect.sync(() => {
				c.noteAll(notesOf(l))
				const rows = plantedRows(l)
				const read = ledgerState(rows.folders, rows.files, empty)
				const d = l.damage
				if (d.kind === "none") {
					assert.deepEqual(succeeded(read), modelState(l.folders))
					return
				}
				const refusal = refused(read, "MalformedArtifact").reason
				assert.deepEqual(
					[refusal.artifact, refusal.at],
					["ledger", [defined(l.folders[d.folder], "the damaged folder").name]],
					"the refusal names the damaged folder"
				)
			}),
		oracle: {
			kind: "second-implementation",
			name: "a model of what each apply records, folder by folder, and the damage planted into its rows"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/deploy/ledger/ledger.ts",
				original: "\t\tconst sorted = folders.toSorted(byFolder)\n",
				replacement: "\t\tconst sorted = folders\n",
				why: "The folders are read in the order the rows arrived, not by name."
			}
		]
	})
