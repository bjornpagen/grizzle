/**
 * The ledger's run (deploy/ledger/ledger.ts runTable): the snapshot guard admits a Db at every target of the contiguous
 * run of compatible folders that ends at the head, so a blue/green deploy's old tasks keep serving across a folder the
 * statements they hold can neither break nor observe, and are refused across one that may.
 *
 * The box, exhausted: one relation installed by its drafted folder; a custom folder over it whose one file is a
 * concurrent index build, alone outside a transaction, or a data step, applied by the real runner, which derives the
 * folder's step from its file (deploy/ledger/compat.ts folderStep) and keeps the run by it; then the runner's own
 * statements over folders the ledger states by hand, each transaction the runner sends: compatible A to B, run and
 * complete, compatible B to C, breaking C to D, run and complete, compatible D to E, and a folder started breaking and
 * redrafted compatible.
 *
 * The oracle is the specification: a Db at the source of a compatible folder is admitted while it runs and after; at
 * its target only once it completes; at every target of the run across consecutive compatible folders; at none but the
 * target across a breaking one, and at none while it runs; and never at what a redraft's earlier breaking draft may
 * have broken.
 *
 * Features: a compatible custom folder kept its source in the run, a breaking custom folder emptied the run.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { caseGen, type Feature, walk } from "#test/pg/migrate/run.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** A Db is admitted across a compatible folder at every target of the run, and refused across a breaking one. */
export const aDbIsAdmittedAcrossACompatibleFolderAndRefusedAcrossABreakingOne = property.exhaust(
	finite(caseGen),
	{
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"a compatible custom folder kept its source in the run",
			"a breaking custom folder emptied the run"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check:
			({ substrate }, cx: Case<Feature>) =>
			(c) =>
				walk(c, cx.note).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "specification",
			name: "the guard's verdict at every target across compatible and breaking folders, running and complete"
		},
		box: "one relation, a custom folder of an index build or a data step, then hand-stated folders through the runner's statements",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/ledger.ts",
				original:
					'\t\t\t\t\t\t\t\t\t\tbody: [{ kind: "assign", target: verdictName, value: verdictText("admitted") }]\n',
				replacement: "\t\t\t\t\t\t\t\t\t\tbody: []\n",
				why: "The guard reads no run: a Db at the source of a compatible folder is refused once the head moves."
			},
			{
				file: "packages/grizzle/src/adapter/migrate/ledger.ts",
				original: "\t\t\treturn oneShotStatement(statements.resetRun.text, [])\n",
				replacement: "\t\t\treturn oneShotStatement(statements.extendRun.text, [])\n",
				why: "A breaking folder extends the run: a Db at its source stays admitted across a folder that may break it."
			}
		]
	}
)
