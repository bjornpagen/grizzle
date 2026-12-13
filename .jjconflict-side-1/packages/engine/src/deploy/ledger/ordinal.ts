import { isAsciiDigits } from "@bjornpagen/grizzle-text/text"
import { nominal } from "#compiler/core/brand.ts"
import {
	type Comparator,
	compareNumbers,
	compareStrings,
	mapInput,
	thenBy
} from "#compiler/core/order.ts"
import { fileNameMaxBytes, folderSeparator } from "#compiler/deploy/ledger/layout.ts"

/**
 * A migration folder's ordinal and its place in a folder's name (layout.ts): its one grammar, its order and its
 * successor, which the migrations ledger (ledger.ts ledgerState) and a folder's name (deploy/render/folder.ts
 * parseFolderName) read alike.
 */

declare const folderOrdinalBrand: unique symbol

/**
 * A migration folder's ordinal, the numeral its name starts with: its place in its schema's chain, the first folder 1
 * and each next one the last one's successor (ordinalAfter), never a clock's reading. Its one canonical numeral, ASCII
 * digits naming a positive integer with no leading zero, of any length: a chain has no last ordinal. Minted only here,
 * by splitFolderName, which reads it off a folder's name, and ordinalAfter, which steps it.
 */
export type FolderOrdinal = string & { readonly [folderOrdinalBrand]: true }

const folderOrdinal = nominal<string, FolderOrdinal>()

/** The ordinal `text` is, or none: a numeral with a leading zero names its ordinal in another numeral than its one,
 * refused, never rewritten. */
const parseOrdinal = (text: string): FolderOrdinal | undefined =>
	text.length > 0 && !text.startsWith("0") && isAsciiDigits(text, 0, text.length)
		? folderOrdinal(text)
		: undefined

/**
 * Ordinals in chain order, the integers they name: a canonical numeral of fewer digits names the smaller, and of as
 * many digits their code points decide, so no ordinal is read as a bounded number.
 */
export const compareOrdinals: Comparator<FolderOrdinal> = thenBy(
	mapInput(compareNumbers, (o: FolderOrdinal) => o.length),
	compareStrings
)

/** The ordinal of a schema's first folder. */
const firstOrdinal: FolderOrdinal = folderOrdinal("1")

/**
 * The ordinal a new folder of a schema takes after its committed chain's folders' ordinals, `chain`, in chain order
 * (cli/committed.ts): its last one's successor, counted exactly as a bigint, or 1 for a chain of none. A function of
 * the chain alone, so a draft is a function of its source and its committed chain, its folder's name included; and two
 * drafts on one chain take one ordinal, so a fork of the chain is two folders of one ordinal, which the chain refuses.
 */
export const ordinalAfter = (chain: ReadonlyArray<FolderOrdinal>): FolderOrdinal => {
	const last = chain.at(-1)
	return last === undefined ? firstOrdinal : folderOrdinal(String(BigInt(last) + 1n))
}

/** Whether a folder's name fits one file name: a folder's name is ASCII, its ordinal's digits, `_` and its words, so
 * its length is its bytes, and a text of any other character is no folder's name whatever its length. */
export const fitsFileName = (name: string): boolean => name.length <= fileNameMaxBytes

/**
 * A folder's name split at its first separator: the ordinal before it, by its one grammar (parseOrdinal), and the rest,
 * the whole within one file name; none for a name of neither. What the rest must be, a migration's name, is
 * deploy/render/folder.ts parseFolderName's to read.
 */
export const splitFolderName = (
	name: string
): { readonly ordinal: FolderOrdinal; readonly rest: string } | undefined => {
	const separator = name.indexOf(folderSeparator)
	const ordinal = separator === -1 ? undefined : parseOrdinal(name.slice(0, separator))
	return ordinal !== undefined && fitsFileName(name)
		? { ordinal, rest: name.slice(separator + folderSeparator.length) }
		: undefined
}
