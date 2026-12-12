/**
 * A read of one unit's rows leads a read of another unit's rows that holds less of a key, a code held at the read's
 * value counting toward its unit as toward its keys: qti-pie's Timeback reply (packages/timeback/src/logins.ts replyOf
 * and replyAt, their xmlSlotsOf and jsonSlotsOf) reads a text's media slots, each slot's target and the file it names
 * in the document's package, the head row fixing the text's slots at its digest and its extractor, a closed roster's
 * code, and Media at its package. The slots are one sealed unit's rows (TimebackText: the digest and the extractor), but
 * the extractor, a code, counted toward no unit (ir/unit-bound.ts coversUnit read the bound fields alone), so the slots
 * ranked a key's prefix below the package's files, one unit's rows, which led the chain (cte-policy Rank): every file of
 * the package, every slot of the text beside each, each target probed per pair, 6,561 descents at 81 media, where from
 * the slots each target and each file is a key, 163.
 *
 * On PostgreSQL 19, a store of documents, files, slots and slot targets as Timeback states them
 * (slot-chain.fixtures.ts): the read document's text of `media` slots, each naming a file of its package, which may
 * hold files no slot names, beside other documents' alike; the rule's three matches in each order; its tables in each
 * pg_class state (test/support/advice.ts PgClassState); the read run under its carried advice once the plan laws hold
 * over it.
 *
 * Oracle: its plan's index descents (bench/harness/explain.ts planDescents, PostgreSQL's Index Searches) are at most
 * 2 + 2 × media, the document's key, the text's slots and one probe of each slot's target and of its file: linear in
 * the slots, whatever files of the package no slot names.
 *
 * Space: the slots' count, files of the package no slot names, documents beside it, each order the rule may state its
 * three matches in, each pg_class state.
 *
 * Features: few files and many; files no slot names; each order of the matches; each pg_class state.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { property, ReplayToken } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	runSlots,
	type SlotFeature,
	slotChainTemplate,
	slotGen
} from "#test/pg/lower-shapes/slot-chain.fixtures.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

const situations = [
	"one file a slot",
	"many files",
	"files no slot names",
	"its matches in order 0",
	"its matches in order 1",
	"its matches in order 2",
	"its matches in order 3",
	"its matches in order 4",
	"its matches in order 5",
	"its tables never vacuumed",
	"its tables counted empty",
	"its tables analyzed",
	"its tables skewed",
	"its tables large"
] as const satisfies ReadonlyArray<Reached<SlotFeature>>

/** A document's media slots are read from its text through each slot's target to its file: descents linear in slots. */
export const aDocumentsMediaSlotsAreReadFromItsTextThroughEachSlotsTargetToItsFile =
	property.explore(slotGen, {
		needs: { stored: Substrate.rolledBack(slotChainTemplate("in their text's unit")) },
		situations,
		check:
			({ stored }, c) =>
			(drawn) =>
				Effect.gen(function* () {
					const { connection, value } = yield* stored
					yield* runSlots("in their text's unit", "carried", value.installed, connection, drawn, c)
				}),
		oracle: {
			kind: "universal",
			name: "linear descents: the read's index descents are at most 2 + 2 × its slots, whatever files of the package no slot names, in any pg_class state"
		},
		kept: [
			{
				token: ReplayToken(
					"test/pg/lower-shapes/slot-chain.test.ts#aDocumentsMediaSlotsAreReadFromItsTextThroughEachSlotsTargetToItsFile:3fff.0:0.0.0.0.0"
				),
				reason:
					"two slots of a text naming two files: the chain led with the package's files, the slots ranked a key's prefix, read beside each file and each target probed per pair, 8 descents against 6 (qti-pie's Timeback replyOf, 6,561 at 81 media; red at main 42d81814, lane REPLY-PLAN)",
				since: "2026-12-11"
			}
		],
		kills: [
			{
				file: "packages/engine/src/ir/unit-bound.ts",
				original:
					"\tbase.unit.length > 0 && base.unit.every((f) => held.bound.has(f) || held.constant.has(f))\n",
				replacement: "\tbase.unit.length > 0 && base.unit.every((f) => held.bound.has(f))\n",
				why: "A unit keyed by a code beside a value is never held where the code is held at the head row's value: the text's slots rank a key's prefix below the package's files, which lead, and each slot is read again beside each file."
			}
		]
	})

/**
 * A document's media slots that lie in no unit are each read once, beside no file but the one their target names: the
 * package's files, one unit's rows, lead the slots, a key's prefix, and each next step reaches the rows before it, the
 * targets a file's path binds and the slot each target's place binds, so no slot is read beside every file and no target
 * probed per pair (cte-policy extendedChain's reach).
 */
export const aDocumentsMediaSlotsInNoUnitAreEachReadOnceBesideTheFileTheirTargetNames =
	property.explore(slotGen, {
		needs: { stored: Substrate.rolledBack(slotChainTemplate("in no unit")) },
		situations,
		check:
			({ stored }, c) =>
			(drawn) =>
				Effect.gen(function* () {
					const { connection, value } = yield* stored
					yield* runSlots("in no unit", "carried", value.installed, connection, drawn, c)
				}),
		oracle: {
			kind: "universal",
			name: "linear descents: the read's index descents are at most 2 + its files + its slots, in any pg_class state"
		},
		kept: [
			{
				token: ReplayToken(
					"test/pg/lower-shapes/slot-chain.test.ts#aDocumentsMediaSlotsInNoUnitAreEachReadOnceBesideTheFileTheirTargetNames:3fff.0:0.0.0.0.0"
				),
				reason:
					"two slots in no unit naming two files: the chain led with the package's files, read the text's slots beside each file and probed each target per pair, 8 descents against 6 (red at main 26452216, lane CHAIN-CROSS-APART)",
				since: "2026-12-11"
			}
		],
		kills: [
			{
				file: "packages/engine/src/lower/optimize/cte-policy/index.ts",
				original: '\t\t\t\t: ordered.filter((c) => c.bound.rank === "key" || reaches(s, c.o))\n',
				replacement: "\t\t\t\t: ordered\n",
				why: "After the package's files every candidate is admitted: the slots, a longer prefix than the targets, are read beside each file and each target probed per pair."
			}
		]
	})

/**
 * The same read with no advice in force, as an installation whose planAdvice is "absent" (PlanetScale's) runs it: each
 * chain step after the lead is a fenced LATERAL bound only by the steps before it, so the order the chain's reach
 * derives holds by the statement's shape alone, in every pg_class state, its tables counted empty and analyzed among
 * them.
 */
export const aDocumentsMediaSlotsInNoUnitAreEachReadOnceWithNoAdviceInForce = property.explore(
	slotGen,
	{
		needs: { stored: Substrate.rolledBack(slotChainTemplate("in no unit")) },
		situations,
		check:
			({ stored }, c) =>
			(drawn) =>
				Effect.gen(function* () {
					const { connection, value } = yield* stored
					yield* runSlots("in no unit", "absent", value.installed, connection, drawn, c)
				}),
		oracle: {
			kind: "universal",
			name: "linear descents with no advice: the read's index descents are at most 2 + its files + its slots, in any pg_class state"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/optimize/cte-policy/index.ts",
				original: '\t\t\t\t: ordered.filter((c) => c.bound.rank === "key" || reaches(s, c.o))\n',
				replacement: "\t\t\t\t: ordered\n",
				why: "After the package's files every candidate is admitted: the slots are read beside each file in a fenced step, whatever advice is in force, and each target probed per pair."
			},
			{
				file: "bench/harness/explain.ts",
				original:
					'const indexScanning: ReadonlySet<string> = new Set(["Index Scan", "Index Only Scan"])\n',
				replacement:
					'const indexScanning: ReadonlySet<string> = new Set(["Index Scan", "Index Only Scan", "Bitmap Index Scan"])\n',
				why: "Each bitmap index scan counted twice, once itself and once through the Bitmap Heap Scan that reads its bitmap: the plans that read the files or the slots by a bitmap, which no advice forbids, count past 2 + files + slots descents they made."
			}
		]
	}
)
