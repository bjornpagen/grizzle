/**
 * An insertion's exact repeat costs its key's probe, never a generated column or a CHECK, on PostgreSQL 19
 * (write/insert/statement.ts Proposal `unrepeated`, write/insert/protocol.ts buildInsert `repeats`): over Content, a text keyed by
 * its SHA-256, a key generation the host fills and a row CHECK proves, its length in UTF-16 units generated beside it,
 * qti-pie's Content in small, and Tag, a relation of no generated field. PostgreSQL computes a proposed row's generated
 * columns and judges it by every CHECK before ON CONFLICT's arbiter meets its key (nodeModifyTable.c ExecInsert:
 * ExecComputeStoredGenerated and ExecConstraints before ExecCheckIndexConstraints), so a publish sending stored texts
 * again paid the digest's CHECK, the length's generation (and an NFC CHECK where one stands) for each, about 270 us a
 * 5 KB text, where withholding each exact repeat from the INSERT, found by the probe at its key and the comparison of
 * its text with the request's, costs about 21 us: a stored row every CHECK held of, equal to the request, proves the
 * request lawful as the CHECKs would. A request that differs from its stored row is still proposed and judged by every
 * CHECK before its arbiter meets that row.
 *
 * The budget: the insert of every stored fact again beside the fresh ones, explained with ANALYZE in its place and
 * rolled back (bench/write/support/writes.ts explainedChange), proposes to each relation's INSERT the fresh facts alone,
 * counted off its ModifyTable node, which returns one row for each row proposed, inserted or met, never a clock; it
 * answers unchanged where it states no fresh fact; each relation holds exactly the facts stated; and a stored tag
 * stated again with another label and a weight the law Weighed refuses is still proposed and refused by Weighed, as
 * were no tag stored at its key, never withheld as the key's conflict.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type RepeatFeature,
	repeatGen,
	runRepeat
} from "#test/pg/write/repeat-cost/repeat-cost.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** An insertion withholds its exact repeats from its INSERT, so a repeat pays no generated column and no CHECK. */
export const anInsertionWithholdsItsExactRepeatsFromItsInsertSoARepeatPaysNoGeneratedColumnAndNoCheck =
	property.exhaust(finite(repeatGen), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: ["an exact repeat", "a repeat beside fresh facts"] satisfies ReadonlyArray<
			Reached<RepeatFeature>
		>,
		check:
			({ substrate }, c: Case<RepeatFeature>) =>
			(drawn) =>
				Effect.provideServiceEffect(
					runRepeat(drawn, (f) => c.note(f)),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				),
		oracle: {
			kind: "universal",
			name: "a counted budget: each relation's INSERT proposed the fresh facts alone, the repeat unchanged or accepted, each relation holding exactly the facts stated, a differing tag refused"
		},
		box: "eight or 32 stored facts of each relation, stated again beside none or three fresh ones",
		kept: [
			{
				token: ReplayToken(
					"test/pg/write/repeat-cost/repeat-cost.test.ts#anInsertionWithholdsItsExactRepeatsFromItsInsertSoARepeatPaysNoGeneratedColumnAndNoCheck:-:0.0"
				),
				reason:
					"Eight stored texts and tags stated again: each INSERT proposed all eight, its digest CHECK and its length's generation computed for each before its arbiter met the stored row (finding G-C, design T)",
				since: "2026-12-11"
			}
		],
		kills: [
			{
				file: "packages/engine/src/write/insert/protocol.ts",
				original: "\t\tconst unstored = [not(storedRepeat(w, relation, inCol, repeats))]\n",
				replacement: "\t\tconst unstored = [lit.bool(true)]\n",
				why: "Every insertion proposing every fact: each stored fact stated again proposed to its INSERT, its generated columns computed and its CHECKs judged before its arbiter met it."
			},
			{
				file: "packages/engine/src/write/insert/statement.ts",
				original: '\t\t: "unrepeated"\n',
				replacement: '\t\t: "unstored"\n',
				why: "Every insertion withholding each request a stored row holds the key of: a request that differs from its stored row withheld and refused as the key's conflict, never judged by the CHECKs it breaks, so its refusal names the key where it names the law Weighed were no row stored."
			}
		]
	})
