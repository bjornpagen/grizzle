/**
 * The `<schema>.__migrations` ledger's state as `grizzle migrate` reads it (deploy/ledger/ledger.ts ledgerState),
 * generated: the rows any sequence of applies leaves, its folders' and its files', each in any order the rows
 * statements could return them, and the damage no apply leaves.
 *
 * - **The model:** an apply records each folder in ordinal order, its folder's row, holding its source, target and file
 *   count, in the transaction of its first file (or alone for a folder of no file) and each file's row in that file's
 *   own transaction. A folder is complete exactly when the ledger records as many of its files as its row holds, the
 *   latest target is the last complete folder's (the empty snapshot's before any), and only the last folder may be
 *   partial, since a failed apply stops there. A drafted folder reaches a new snapshot; a custom one keeps its source,
 *   and one of no file completes on its folder's row alone.
 * - **Planted damage, refused as MalformedArtifact naming the folder:** a row whose name is no folder's, its ordinal
 *   written with a leading zero; a folder whose source is not the latest complete
 *   folder's target (the empty snapshot's for the first); a folder whose row holds fewer files than the ledger records
 *   of it; a partial folder that another folder follows.
 * - **The chain's order:** over a ledger of complete folders whose ordinals run from 1, a new folder starts exactly when
 *   its ordinal is past the last one's, whatever their numerals' code points say (a chain's 10th folder after its 9th),
 *   and one of an ordinal at or before it is refused `sortsBefore`, naming the last.
 * - **A ledger an earlier grizzle recorded:** folders named by fourteen-digit UTC seconds, `<YYYYMMDDHHMMSS>_<name>`,
 *   are canonical ordinals of one grammar, so such a ledger reads as it stands, in its seconds' order whatever order
 *   its rows arrive in, no crossing and no refusal; a new folder continues it at its last ordinal's successor, and one
 *   at a recorded second is refused `sortsBefore`.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite, type Gen, int, shuffled } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, DateTime, Effect, String as Str } from "effect"
import { SchemaFingerprint } from "#compiler/core/ids.ts"
import { decideFolder } from "#compiler/deploy/ledger/decide.ts"
import { type LedgerFolderRow, ledgerState } from "#compiler/deploy/ledger/ledger.ts"
import type { ReadMeta } from "#compiler/deploy/render/folder.ts"
import { refused, succeeded } from "#test/support/assert.ts"
import { parsedOrdinal } from "#test/support/migrate/kit.ts"
import {
	damagedName,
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
					["ledger", [damagedName(l, d.folder)]],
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
				original:
					"\t\t\t.toSorted(mapInput(compareOrdinals, (r: { readonly ordinal: FolderOrdinal }) => r.ordinal))\n",
				replacement: "",
				why: "The folders are read in the order the rows arrived, not by their ordinals."
			},
			{
				file: "packages/engine/src/deploy/ledger/ledger.ts",
				original:
					"\t\t\t.toSorted(mapInput(compareOrdinals, (r: { readonly ordinal: FolderOrdinal }) => r.ordinal))\n",
				replacement: "\t\t\t.toSorted((a, b) => (a.row.folder < b.row.folder ? -1 : 1))\n",
				why: "The folders are read in their names' code point order, as before ordinals: a chain's 10th folder is read before its 9th, the latest target the 9th's."
			},
			{
				file: "packages/engine/src/deploy/ledger/ledger.ts",
				original: "\tif (parsed === undefined) {\n\t\tthrow new Refusal(",
				replacement: "\tif (parsed === undefined && false) {\n\t\tthrow new Refusal(",
				why: "A row of no folder's name is read as a folder, its ordinal none."
			}
		]
	})

/** A case of the chain's order: how many complete folders the ledger records, and the ordinal of the folder that follows. */
interface OrderCase {
	readonly recorded: number
	readonly next: number
}

/** Up to twelve recorded folders, past the ninth, and a next folder of any ordinal from 1 to two past the last. */
const orderCaseGen: Gen<OrderCase> = (source) => {
	const recorded = source.draw(int(1, 12))
	return { recorded, next: source.draw(int(1, recorded + 2)) }
}

type OrderFeature = "started past the last" | "refused at or before the last" | "past the ninth"

/** The one snapshot every folder of the case starts from and reaches: a custom folder's. */
const snapshot = SchemaFingerprint(Str.repeat(64)("0"))

const customMeta: ReadMeta = {
	kind: "custom",
	schemaName: "Shop",
	schema: "shop",
	laws: { schemas: ["shop"], constraintToLaw: { tables: {}, domains: {} } },
	snapshot
}

/** A new folder continues a ledger of complete folders exactly when its ordinal is past the last one's, a chain's 10th after its 9th, and is refused sortsBefore otherwise, naming the last. */
export const aNewFolderContinuesTheLedgerExactlyWhenItsOrdinalIsPastTheLastOnesAChainsTenthAfterItsNinth =
	property.exhaust(finite(orderCaseGen), {
		needs: {},
		box: "one to twelve complete folders of ordinals 1 on, and a next folder of each ordinal from 1 to two past the last",
		situations: [
			"started past the last",
			"refused at or before the last",
			"past the ninth"
		] satisfies ReadonlyArray<Reached<OrderFeature>>,
		check: (_, k: Case<OrderFeature>) => (c) =>
			Effect.sync(() => {
				const rows = Array.from({ length: c.recorded }, (_, i): LedgerFolderRow => ({
					folder: `${c.recorded - i}_custom`,
					source: snapshot,
					target: snapshot,
					files: 0,
					meta: Str.repeat(64)("1"),
					started: 0
				}))
				const state = succeeded(ledgerState(rows, [], snapshot), "the ledger's state")
				const name = `${c.next}_next`
				const decision = decideFolder(state, {
					name,
					ordinal: parsedOrdinal(String(c.next)),
					meta: customMeta,
					metaDigest: Str.repeat(64)("2"),
					files: []
				})
				if (c.recorded >= 9 && c.next > 9) {
					k.note("past the ninth")
				}
				if (c.next > c.recorded) {
					k.note("started past the last")
					assert.deepEqual(decision, { kind: "start" })
					return
				}
				k.note("refused at or before the last")
				assert.deepEqual(decision, {
					kind: "refused",
					refusal: { kind: "sortsBefore", applied: `${c.recorded}_custom` }
				})
			}),
		oracle: {
			kind: "specification",
			name: "the chain's order: the integers the ordinals name"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/deploy/ledger/decide.ts",
				original:
					"\tif (last !== undefined && compareOrdinals(folder.ordinal, last.ordinal) <= 0) {\n",
				replacement: "\tif (last !== undefined && folder.name <= last.folder) {\n",
				why: "A new folder decided by its name's code points, as before ordinals: a chain's 10th folder is refused sortsBefore its 9th."
			}
		]
	})

/** A case of a ledger recorded under seconds: the seconds after the first each folder was drafted at, the rows' order,
 * and which recorded folder's second the refused folder repeats. */
interface StampedCase {
	readonly gaps: ReadonlyArray<number>
	readonly order: ReadonlyArray<number>
	readonly repeats: number
}

/** One to four folders, each one second to a year of seconds after the one before, their rows in a drawn order. */
const stampedCaseGen: Gen<StampedCase> = (source) => {
	const count = source.draw(int(1, 4))
	return {
		gaps: Array.from({ length: count - 1 }, () => source.draw(int(1, 366 * 86_400))),
		order: source.draw(
			shuffled(
				Array.from({ length: count }, (_, i) => i),
				{ min: count, max: count }
			)
		),
		repeats: source.draw(int(0, count - 1))
	}
}

/** 2026-10-12T00:00:00Z, the second the first stamped folder was drafted at. */
const stampedStart = DateTime.makeUnsafe("2026-10-12T00:00:00Z")

/** The UTC second `seconds` after stampedStart as a clock wrote it, YYYYMMDDHHMMSS: every one falls in 2026 or 2027. */
const stampOf = (seconds: number): string => {
	const p = stampedStart.pipe(DateTime.add({ seconds }), DateTime.toPartsUtc)
	const two = (n: number) => Str.padStart(2, "0")(String(n))
	return `${p.year}${two(p.month)}${two(p.day)}${two(p.hour)}${two(p.minute)}${two(p.second)}`
}

type StampedFeature =
	| "a stamped ledger continued"
	| "a recorded second refused"
	| "rows out of order"

/** A ledger whose folders an earlier grizzle named by UTC seconds reads in their seconds' order, its next folder at the last one's successor starts, and one at a recorded second is refused sortsBefore. */
export const aLedgerOfFoldersNamedBySecondsReadsInTheirOrderAndContinuesAtTheLastOnesSuccessor =
	property.explore(stampedCaseGen, {
		needs: {},
		budget: { floor: 50, steered: 0 },
		situations: [
			"a stamped ledger continued",
			"a recorded second refused",
			"rows out of order"
		] satisfies ReadonlyArray<Reached<StampedFeature>>,
		check: (_, k: Case<StampedFeature>) => (c) =>
			Effect.sync(() => {
				const [, after] = Arr.mapAccum(c.gaps, 0, (at, gap) => [at + gap, at + gap] as const)
				const seconds = [0, ...after]
				const names = Arr.map(seconds, (second) => `${stampOf(second)}_custom`)
				const rows = Arr.map(c.order, (i): LedgerFolderRow => ({
					folder: defined(names[i], "a stamped folder's name"),
					source: snapshot,
					target: snapshot,
					files: 0,
					meta: Str.repeat(64)("1"),
					started: 0
				}))
				if (Arr.some(c.order, (at, i) => at !== i)) {
					k.note("rows out of order")
				}
				const state = succeeded(ledgerState(rows, [], snapshot), "the stamped ledger's state")
				assert.deepEqual(
					Arr.map(state.complete, (f) => f.folder),
					names
				)
				const last = stampOf(defined(seconds.at(-1), "the last second"))
				const next = String(BigInt(last) + 1n)
				const folder = (stamp: string) => ({
					name: `${stamp}_next`,
					ordinal: parsedOrdinal(stamp),
					meta: customMeta,
					metaDigest: Str.repeat(64)("2"),
					files: []
				})
				k.note("a stamped ledger continued")
				assert.deepEqual(decideFolder(state, folder(next)), { kind: "start" })
				k.note("a recorded second refused")
				assert.deepEqual(
					decideFolder(state, folder(stampOf(defined(seconds[c.repeats], "a recorded second")))),
					{
						kind: "refused",
						refusal: { kind: "sortsBefore", applied: `${last}_custom` }
					}
				)
			}),
		oracle: {
			kind: "specification",
			name: "a clock's seconds as fourteen digits are canonical ordinals, in their seconds' order"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/deploy/ledger/ordinal.ts",
				original:
					'\ttext.length > 0 && !text.startsWith("0") && isAsciiDigits(text, 0, text.length)\n',
				replacement:
					'\ttext.length > 0 && text.length < 14 && !text.startsWith("0") && isAsciiDigits(text, 0, text.length)\n',
				why: "An ordinal held to fewer digits than a clock's second: every ledger an earlier grizzle recorded, metis production's among them, is refused as damage."
			}
		]
	})
