/**
 * A changed capture or judge moved to its new version beside writers, against PostgreSQL 19 (deploy/ledger/compat.ts
 * `repoint`, `functionCreated`): a folder creates each new version under a name no function holds and moves the
 * capture's trigger onto it by CREATE OR REPLACE TRIGGER, which takes the table's SHARE ROW EXCLUSIVE lock, and the
 * judge's constraint trigger, which PostgreSQL 19 cannot replace, by DROP TRIGGER and CREATE CONSTRAINT TRIGGER in the
 * same transaction, the DROP taking the marker's ACCESS EXCLUSIVE lock. Either lock waits out every writer that wrote
 * the table, its deferred judge queued among them, and is held to the folder's commit.
 *
 * A case installs version 1 of a capture, which logs and arms the judge's marker, and of a judge, a deferred constraint
 * trigger on the marker that logs; draws which of them the folder moves (capture, judge, or both in either order) and
 * how: the drafted repoint in one transaction, the same statements each alone, or each function rebodied in place by
 * CREATE OR REPLACE FUNCTION; a writer W0 captures and holds its transaction while the folder runs, writes again and
 * commits where the folder waits on it, and after each of the folder's statements another writer writes and commits.
 *
 * Oracle: specification, the class's claim: where the recogniser classes the folder compatible, every committed writer
 * was judged, and every capture and judge it ran was version 1's, or every one the version the folder leaves; none
 * captured under one version and was judged, or captured again, under the other. The two other forms show what the
 * class refuses: a rebody splits a writer that captured before it, and a repoint whose DROP commits alone lets a writer
 * commit unjudged.
 *
 * Features: a capture's repoint, a constraint trigger's repoint, both in one folder, the folder waiting out a writer that
 * has captured, compatible and breaking folders, and each hazard of the breaking forms.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type RepointFeature,
	repointCases,
	runRepoint
} from "#test/pg/isolation/repoint.fixtures.ts"
import { baseSubstrate, Substrate } from "#test/support/substrate/substrate.ts"

/** A folder the recogniser classes compatible moves a capture and a judge to their new versions so that no writer runs one version's and the other's: each runs wholly before the folder or wholly after it, and each is judged. */
export const aRepointNeverSplitsAWriterAcrossVersions = property.exhaust(finite(repointCases), {
	box: "a capture, a judge or both moved to version 2, in either order, by the drafted repoint, the same statements apart, or a rebody, beside a writer that captured before it and one after each statement",
	needs: { substrate: Substrate.fresh(baseSubstrate) },
	situations: [
		"a capture's repoint",
		"a constraint trigger's repoint",
		"both repointed in one folder",
		"the folder waits out a writer that has captured",
		"a compatible folder",
		"a breaking folder",
		"a rebody splits a writer across versions",
		"a repoint apart leaves a writer unjudged"
	] satisfies ReadonlyArray<Reached<RepointFeature>>,
	check:
		({ substrate }, c: Case<RepointFeature>) =>
		(drawn) =>
			runRepoint(drawn, (f) => c.note(f)).pipe(
				Effect.scoped,
				Effect.provideServiceEffect(
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				)
			),
	oracle: {
		kind: "specification",
		name: "the repoint class's claim: under a compatible folder every writer is judged and runs one version throughout, version 1's or the folder's"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/deploy/ledger/compat.ts",
			original: '\t\t\t? compatible("repoint")\n\t\t\t: breaking("replace")\n',
			replacement: '\t\t\t? compatible("repoint")\n\t\t\t: compatible("create")\n',
			why: "A function rebodied in place is compatible: a writer that captured under the old body captures again, or is judged, under the new one."
		},
		{
			file: "packages/engine/src/deploy/ledger/compat.ts",
			original: '\tif (mode !== "transaction") {\n\t\treturn false\n\t}\n',
			replacement: "",
			why: "A constraint trigger's DROP and CREATE each in a transaction of its own is compatible: a writer between them commits judged by nothing."
		}
	]
})
