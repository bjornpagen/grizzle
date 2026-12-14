/**
 * `grizzle check` over a committed directory drafted before installation keys (cli/files-check.ts checkCommitted, read
 * by generate's own reader, committed.ts draftedCommitted): its snapshot is one generate crosses, so check reports
 * exactly one finding, snapshotNeedsCrossing at its snapshot.json, and reads its folders under the naming the crossed
 * record gives them (adapter/migrate/input.ts beforeKeysNaming), so no fault of theirs is reported beside it. Once
 * generate has crossed it (every login renamed by its declared rename), check finds nothing.
 *
 * Each case installs the QTI-shaped installation at a keyless pin (v1-adoption.fixtures.ts installedAtPin, by that
 * pin's own command line), copies its migrations directory into a workspace of this grizzle, and runs check, generate
 * and check again there.
 *
 * Oracle: specification, the refusal table's snapshotNeedsCrossing (cli/refusals.ts) as check prints it.
 *
 * Features: each keyless pin.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Record as Rec, String as Str } from "effect"
import { refusalText } from "#cli/refusals.ts"
import {
	adoptedWorkspace,
	installedAtPin,
	type KeylessPin,
	keylessPins,
	loginRenames,
	ran,
	ranOk
} from "#test/pg/migrate/v1-adoption.fixtures.ts"
import { repoRoot } from "#test/support/files.ts"
import { baseSubstrate, Substrate } from "#test/support/substrate/substrate.ts"

/** The times `needle` stands in `text`. */
const occurrences = (text: string, needle: string): number => Str.split(text, needle).length - 1

/** Check reports a keyless history's snapshot as one crossing to draft, and nothing once generate has crossed it. */
export const checkReportsAKeylessHistorysSnapshotAsOneCrossingToDraftAndNothingOnceGenerateHasCrossedIt =
	property.exhaust(
		finite((source) => source.draw(element(keylessPins))),
		{
			needs: { caseSubstrate: Substrate.fresh(baseSubstrate), checkout: Checkout.dir },
			situations: [...keylessPins] satisfies ReadonlyArray<Reached<KeylessPin>>,
			box: "the QTI-shaped installation drafted at each keyless pin, holding no rows, checked before and after generate crosses it",
			check:
				({ caseSubstrate }, c: Case<KeylessPin>) =>
				(pin) =>
					Effect.provideServiceEffect(
						Effect.gen(function* () {
							c.note(pin)
							const substrate = yield* Substrate
							const caFile = substrate.cluster.tls.caFile
							const old = yield* installedAtPin(pin, "no rows")
							const ws = yield* adoptedWorkspace(old.key, {
								kind: "copied",
								from: `${old.workspace}/migrations`
							})
							const before = yield* ran(repoRoot, ws, ["check"], caFile)
							const printed = `${before.stdout}${before.stderr}`
							assert.equal(before.status, 1, `check refuses the keyless history: ${printed}`)
							const problem = refusalText.snapshotNeedsCrossing.problem
							assert.equal(
								occurrences(printed, problem),
								1,
								`check reports the crossing to draft once: ${printed}`
							)
							const fixes = Arr.map(Rec.values(refusalText), (r) => r.fix)
							const findings = Arr.filter(Str.split(printed, "\n"), (line) =>
								Arr.some(fixes, (fix) => Str.endsWith(fix)(line))
							)
							const [only, ...others] = findings
							assert.ok(
								only !== undefined &&
									others.length === 0 &&
									Str.endsWith(`${problem}; ${refusalText.snapshotNeedsCrossing.fix}`)(only),
								`check reports that finding alone: ${printed}`
							)
							yield* ranOk(repoRoot, ws, ["generate", ...loginRenames], "crossing", caFile)
							const after = yield* ran(repoRoot, ws, ["check"], caFile)
							assert.equal(
								after.status,
								0,
								`check finds nothing once generate crossed: ${after.stdout}${after.stderr}`
							)
						}).pipe(Effect.scoped),
						Substrate,
						Effect.map(caseSubstrate, (taken) => taken.substrate)
					),
			oracle: {
				kind: "specification",
				name: "cli/refusals.ts snapshotNeedsCrossing, as check prints it"
			},
			kept: [],
			kills: [
				{
					file: "packages/grizzle/src/cli/files-check.ts",
					original:
						'\t\tat("snapshotNeedsCrossing", path(snapshotFileName), refusalText.snapshotNeedsCrossing.problem)\n',
					replacement: "",
					why: "A keyless history passes check: its crossing, which only generate drafts, is never reported."
				}
			]
		}
	)
