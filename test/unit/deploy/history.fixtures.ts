/** What the property of history.test.ts reads: its space of ledgers over committed histories, and its case. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen, int } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { SchemaFingerprint } from "#compiler/core/ids.ts"
import { historyFault, type HistoryFolder } from "#compiler/deploy/ledger/decide.ts"
import type { CompleteFolder, LedgerState } from "#compiler/deploy/ledger/ledger.ts"
import { splitFolderName } from "#compiler/deploy/ledger/ordinal.ts"

/** How a drawn ledger stands to its installation's committed history. */
export type HistoryFeature =
	| "no folder applied"
	| "a prefix applied"
	| "the whole history applied"
	| "another key's ledger"
	| "another first folder"
	| "another history under the same key"
	| "a folder the history lacks"
	| "a folder recorded with other fingerprints"
	| "an empty history"

/** A committed history of `n` folders, `<i>_f<i>`, chained from the empty snapshot `empty`. */
const historyOf = (
	empty: SchemaFingerprint,
	n: number,
	lead: string
): ReadonlyArray<HistoryFolder> => {
	const folders: Array<HistoryFolder> = []
	let source = empty
	for (let i = 1; i <= n; i++) {
		const target = SchemaFingerprint(`${lead}${i}`)
		folders.push({ name: `${i}_f${i}`, source, target })
		source = target
	}
	return folders
}

/** A ledger recording `folders` complete. */
const ledgerOf = (folders: ReadonlyArray<HistoryFolder>): LedgerState => ({
	kind: "complete",
	latest: folders.at(-1)?.target ?? SchemaFingerprint("empty-a"),
	complete: Arr.map(folders, (f): CompleteFolder => ({
		kind: "complete",
		folder: f.name,
		ordinal: splitFolderNameOrdinal(f.name),
		source: f.source,
		target: f.target,
		meta: "m",
		completed: []
	}))
})

const splitFolderNameOrdinal = (name: string) => {
	const parsed = splitFolderName(name)
	if (parsed === undefined) {
		throw new Error(`${name} is a folder name`)
	}
	return parsed.ordinal
}

/** A drawn case: the history, the ledger, and the fault the specification expects, by kind, or none. */
interface Drawn {
	readonly feature: HistoryFeature
	readonly empty: SchemaFingerprint
	readonly committed: ReadonlyArray<HistoryFolder>
	readonly ledger: LedgerState
	readonly expected: "none" | "otherKey" | "otherHistory" | "unknownApplied"
}

export const historyGen: Gen<Drawn> = (source) => {
	const empty = SchemaFingerprint("empty-a")
	const n = source.draw(int(1, 5))
	const committed = historyOf(empty, n, "t")
	const applied = source.draw(int(0, n))
	const feature = source.draw(
		element([
			"prefix",
			"another key's ledger",
			"another first folder",
			"another history under the same key",
			"a folder the history lacks",
			"a folder recorded with other fingerprints",
			"an empty history"
		] as const)
	)
	switch (feature) {
		case "prefix":
			return {
				feature:
					applied === 0
						? "no folder applied"
						: applied === n
							? "the whole history applied"
							: "a prefix applied",
				empty,
				committed,
				ledger: ledgerOf(committed.slice(0, applied)),
				expected: "none"
			}
		case "another key's ledger":
			return {
				feature,
				empty,
				committed,
				ledger: ledgerOf(historyOf(SchemaFingerprint("empty-b"), n, "t")),
				expected: "otherKey"
			}
		case "another first folder":
			return {
				feature,
				empty,
				committed,
				ledger: ledgerOf([{ name: "1_other", source: empty, target: SchemaFingerprint("o1") }]),
				expected: "otherHistory"
			}
		case "another history under the same key":
			return {
				feature,
				empty,
				committed,
				ledger: ledgerOf(historyOf(empty, Math.max(applied, 1), "u")),
				expected: "otherHistory"
			}
		case "a folder the history lacks":
			return {
				feature,
				empty,
				committed,
				ledger: ledgerOf([
					...committed,
					{
						name: `${n + 1}_lost`,
						source: committed.at(-1)?.target ?? empty,
						target: SchemaFingerprint("l")
					}
				]),
				expected: "unknownApplied"
			}
		case "a folder recorded with other fingerprints":
			return n > 1
				? {
						feature,
						empty,
						committed,
						ledger: ledgerOf(
							Arr.map(committed, (f, i) =>
								i === n - 1 ? { ...f, target: SchemaFingerprint("moved") } : f
							)
						),
						expected: "unknownApplied"
					}
				: {
						feature: "the whole history applied",
						empty,
						committed,
						ledger: ledgerOf(committed),
						expected: "none"
					}
		case "an empty history":
			return {
				feature,
				empty,
				committed: [],
				ledger: ledgerOf(committed),
				expected: "otherHistory"
			}
	}
}

/**
 * The identity check refuses exactly the ledgers the specification refuses, by the fault it names: a ledger whose first
 * folder starts from another empty snapshot is another key's; one whose first folder is not the history's first, by
 * name or by fingerprints, is another history, so another installation's history under the same key (its folders named
 * as this one's, from the key's one empty snapshot, to other targets) is a key collision, never an unknown head; one holding a folder the history does not hold as it recorded it holds an unknown head; and a ledger
 * that is a prefix of the history, none at all among them, is the history's.
 */
export const historyCase = (d: Drawn, c: Case<HistoryFeature>) =>
	Effect.sync(() => {
		c.note(d.feature)
		const read = historyFault(d.ledger, d.empty, d.committed)
		assert.equal(read.kind === "none" ? "none" : read.fault.kind, d.expected, `${d.feature}`)
	})
