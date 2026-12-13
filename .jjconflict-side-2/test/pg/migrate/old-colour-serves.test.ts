/**
 * An old colour keeps serving across the compatible folders the next deploy drafts (QTI-service's condition for every
 * blue/green deploy): the tasks of the deployed pin (old-colour-serves.fixtures.ts deployedPin) keep serving against a
 * store migrated by this tree. Witnessed, not argued: the old colour's own tree, archived at its pin and installed,
 * generates, migrates and serves the store; this tree drafts and migrates the folders after it; then the old colour's
 * Db, opened by its own served file, calls again.
 *
 * The box: Timeback's store (old-colour-serves.child.ts), its rows, Timeback's count, a page and a key read of one
 * pattern; the folders this tree drafts over it, alone and with a custom folder of a CREATE OR REPLACE after them.
 *
 * The oracle is the specification:
 * - the folders this tree drafts hold only an index build's statements (the drafted lock, an extension created at the
 *   version it states, indexes built concurrently, the drop of each before its build, comments), every extension
 *   before the first build; migrate installs those extensions alone, at their versions, moves no installed one, leaves
 *   every index it builds valid, and reads every folder COMPATIBLE; and this tree's calls answer as the old colour's;
 * - as drafted, the ledger's run holds the old colour's target, and the old colour's calls are admitted (no 55Z01, no
 *   55Z02) with the answers they gave before;
 * - with a CREATE OR REPLACE after them, migrate reads it BREAKING, the run holds nothing, and the old colour's calls
 *   are refused (stale).
 *
 * Features: each arm.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type OldColourFeature,
	oldColourGen,
	walk
} from "#test/pg/migrate/old-colour-serves.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** The deployed pin's old colour serves, admitted and unchanged, across the compatible folders this tree drafts, and only across them. */
export const anOldColourServesAcrossACompatibleFolder = property.exhaust(finite(oldColourGen), {
	needs: { substrate: Substrate.fresh(baseSubstrate) },
	situations: [
		"the folder as drafted",
		"the folder with a CREATE OR REPLACE after it"
	] satisfies ReadonlyArray<Reached<OldColourFeature>>,
	check:
		({ substrate }, cx: Case<OldColourFeature>) =>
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
		name: "the folders' shapes, migrate's steps, extensions, indexes and run, and the old colour's admission and answers before and after"
	},
	box: "Timeback's store at the deployed pin, its rows, a count, a page and a key read, then the folders this tree drafts, alone and with a custom folder of a CREATE OR REPLACE after them",
	kept: [
		{
			token: ReplayToken(
				"test/pg/migrate/old-colour-serves.test.ts#anOldColourServesAcrossACompatibleFolder:-:0"
			),
			reason:
				"Red by design across SCHEMA-195's crossing: the deployed pin, 88385f90, installs the ledger, guard and helpers in the root, and this tree's next folder is the crossing that moves them into grizzle_<root>, a BREAKING relocation, never a compatible folder of index builds, so no old colour of the pin serves across it. Green again once QTI-service deploys the cut pin and deployedPin moves to it, as each deploy moves it.",
			since: "2026-12-13"
		}
	],
	kills: [
		{
			file: "packages/engine/src/deploy/ledger/compat.ts",
			original: '\t\t? compatible("lock")\n',
			replacement: '\t\t? breaking("data")\n',
			why: "The drafted lock reads as a data step: every drafted folder is breaking, and the old colour is refused across it."
		}
	]
})
