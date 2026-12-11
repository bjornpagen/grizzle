import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { isWellFormedText, type WellFormedText } from "@bjornpagen/grizzle-text/decode"
import {
	type CharSet,
	charSet,
	domain,
	intersection,
	within
} from "@bjornpagen/grizzle-text/regex/charset"
import type { CanonicalDfa } from "@bjornpagen/grizzle-text/regex/dfa"
import type { RegexNode } from "@bjornpagen/grizzle-text/regex/ir"
import { alphabetOf } from "@bjornpagen/grizzle-text/regex/source"
import { compareCodePoints, isAsciiDigits } from "@bjornpagen/grizzle-text/text"
import { jsonEscape, utf8Length } from "@bjornpagen/grizzle-text/utf8"
import { nominal } from "#compiler/core/brand.ts"
import { nfcTextMaxBytes, type ValueFault } from "#compiler/core/errors.ts"
import { compareStrings, inOrder, listOrder } from "#compiler/core/order.ts"

/**
 * Storable text: what PostgreSQL text can hold, and the orders of texts that spell lists of them, under the fixed
 * C.UTF-8 collation whose code points and order are @bjornpagen/grizzle-text's (text.ts).
 *
 * At every input boundary NUL, unpaired UTF-16 surrogates and text in no Unicode Normalization Form C are refused,
 * never replaced or rewritten: PostgreSQL text cannot hold U+0000; a lone surrogate is no Unicode scalar, so a UTF-8
 * encoder would silently substitute U+FFFD for it; and a text not in NFC spells, in another sequence of scalars, a text
 * one in NFC spells, so two equal-looking texts would be two keys (CONTRIBUTING "Settled decisions (do not reopen)",
 * its entry "Text is NFC: refused otherwise, never normalized"). A declared name is storable text too (ir/desc.ts), so
 * the rule lives below every layer that states one.
 */

declare const storableBrand: unique symbol

/**
 * A text PostgreSQL text holds as grizzle stores it: well-formed (grizzle-text WellFormedText), no NUL, and in NFC.
 * Minted by `validateText` alone, the one check of it. Not closed under concatenation (NFC is not), so a text composed
 * of storable texts is well-formed, never storable until checked.
 */
export type StorableText = WellFormedText & { readonly [storableBrand]: true }

/**
 * The first code point a text can hold that may leave it in no NFC (Unicode 16, UAX #15 NFC_Quick_Check): U+0300,
 * COMBINING GRAVE ACCENT, the first combining mark. Every code point below it is NFC_Quick_Check=Yes with canonical
 * combining class 0, so a text all of whose code units are below it is in NFC, read without normalizing it.
 *
 * @formatConstant UAX #15: no code point below U+0300 is NFC_Quick_Check=No or Maybe, or has a nonzero combining class
 */
const firstNfcSensitiveUnit = 0x300

/**
 * The class of the code points at or past firstNfcSensitiveUnit, spelled in PostgreSQL's ARE as the complement of U+0001
 * to the code point before it, `[^\x01-\u02ff]`, since no stored text holds NUL: a text no match of it finds is in NFC,
 * read without normalizing it. A stored text's NFC check matches it before it normalizes (physical/text/storage.ts
 * NfcTest).
 */
export const nfcSensitiveClass = `[^\\x01-\\u${(firstNfcSensitiveUnit - 1).toString(16).padStart(4, "0")}]`

/**
 * The code points every text over which is in NFC, read without normalizing it: those below U+0300
 * (firstNfcSensitiveUnit). Each is NFC_Quick_Check=Yes of combining class 0, so a text has a normalization boundary
 * before each (UAX #15 section 9, ICU's hasBoundaryBefore): the NFC of a text split there is the NFC of its two parts
 * joined, and a text in NFC split there is two texts in NFC.
 */
export const nfcAlphabet: CharSet = charSet([[0, firstNfcSensitiveUnit - 1]])

/**
 * The code points a text has a normalization boundary after as well as before (UAX #15 section 9, ICU's
 * hasBoundaryAfter): ASCII but NUL, the letters, and `<`, `=` and `>`, which combine with U+0338 into U+226E, U+2260
 * and U+226F. Each is of nfcAlphabet, decomposes to nothing, and is the first of no canonical composition, so nothing
 * after it composes with it or reorders past it: a text in NFC ending in one, joined to any text in NFC, is in NFC.
 *
 * @formatConstant UnicodeData.txt: no primary composite (a pair NFC composes) starts with an ASCII code point but a letter, `<`, `=` or `>`
 */
export const inertAlphabet: CharSet = charSet([
	[0x01, 0x3b],
	[0x3f, 0x40],
	[0x5b, 0x60],
	[0x7b, 0x7f]
])

/**
 * What the text analysis proved of a language's normal form: `proved`, every member is in Unicode Normalization Form
 * C, as the code points its members draw on are all below U+0300 (dfaNfc over its canonical automaton, alphabetNfc over
 * its members' structure past the automaton's bounds); `unproved`, a member may be in none, which a stored column of it
 * is checked for (physical/text/storage.ts nfcText). A function of the language its key names: the canonical
 * automaton's alphabet, or its members' own keys' IRs, never how its patterns are spelled or its check printed.
 */
export type NfcProof = "proved" | "unproved"

/**
 * What the alphabet of a conjunction of patterns, each its IR (`members`), proves of its language's normal form: NFC
 * where the code points its texts may hold, each member's as its anchors read it (grizzle-text source.ts alphabetOf),
 * the language's within their intersection, are all below U+0300 (nfcAlphabet); a member of no language holds none.
 */
export const alphabetNfc = (members: NonEmptyReadonlyArray<RegexNode>): NfcProof =>
	within(
		members.reduce<CharSet>(
			(a, m) => intersection(a, m.kind === "never" ? [] : alphabetOf(m)),
			domain
		),
		nfcAlphabet
	)
		? "proved"
		: "unproved"

/**
 * What a language's canonical automaton proves of its normal form: NFC where every code point an edge of it reads, the
 * language's exact alphabet, since every state of a canonical automaton is live, lies below U+0300 (nfcAlphabet).
 */
export const dfaNfc = (dfa: CanonicalDfa): NfcProof =>
	dfa.states.every((state) => state.edges.every((edge) => within(edge.set, nfcAlphabet)))
		? "proved"
		: "unproved"

/**
 * Whether a well-formed text is in NFC: at once where every code unit is below U+0300 (firstNfcSensitiveUnit), else by
 * its NFC being itself (String.prototype.normalize, never written back).
 */
export const isNfc = (text: string): boolean => {
	for (let i = 0; i < text.length; i++) {
		if (text.charCodeAt(i) >= firstNfcSensitiveUnit) {
			return text.normalize("NFC") === text
		}
	}
	return true
}

/**
 * The most UTF-8 bytes one UTF-16 code unit of a well-formed text spells: 3, a unit below U+10000's, as a surrogate
 * pair's two units spell 4. So a text of n units is at most 3n bytes, and validateText counts its bytes only past
 * nfcTextMaxBytes / 3 units.
 *
 * @limitKind published
 * @owner Unicode, RFC 3629
 * @unit UTF-8 bytes a UTF-16 code unit
 * @scope a well-formed text's code units
 * @constraint the encoding forms' own
 * @source https://www.rfc-editor.org/rfc/rfc3629#section-3
 * @quote U+0800..U+FFFF 3 bytes; U+10000..U+10FFFF 4 bytes
 * @verified 2026-12-11
 */
const utf8BytesPerUnit = 3

/**
 * The storable text a value is (`StorableText`): refused where it is no string, holds NUL or a lone surrogate, is past
 * nfcTextMaxBytes, the longest PostgreSQL 19 checks for NFC, or is in no NFC.
 */
export const validateText = (value: unknown): Result.Result<StorableText, ValueFault> => {
	if (typeof value !== "string") {
		return Result.err("textType")
	}
	if (value.includes("\u0000")) {
		return Result.err("textNul")
	}
	if (!isWellFormedText(value)) {
		return Result.err("textSurrogate")
	}
	if (value.length * utf8BytesPerUnit > nfcTextMaxBytes && utf8Length(value) > nfcTextMaxBytes) {
		return Result.err("textBytes")
	}
	if (!isNfc(value)) {
		return Result.err("textNotNfc")
	}
	return Result.ok(storable(value))
}

/** The one mint of `StorableText`, `validateText`'s, past its checks. */
const storable = nominal<WellFormedText, StorableText>()

export const isValidText = (value: unknown): value is StorableText => validateText(value).ok

/**
 * A text grizzle holds, proved well-formed (grizzle-text WellFormedText) by grizzle-text's one proof of a text's form
 * (isWellFormedText) where it becomes bytes: an admitted text's parameter text, a text PostgreSQL or a file gave, or one
 * grizzle composes of those and its own (a fingerprint's frame, an identity's canonical form, a statement, a function's
 * source, a JSON body). Every such text is admitted, decoded or composed of such parts, so one that is not well-formed
 * is a defect.
 */
export const wellFormed = (text: string): WellFormedText => {
	if (!isWellFormedText(text)) {
		defect("a text grizzle holds is well-formed")
	}
	return text
}

/**
 * What a JSON string literal of `text` holds where `text` holds the unit at `i`: that unit's escape, the unit itself,
 * or, past the text's end, the literal's closing quote.
 */
const quotedAt = (text: string, i: number): string =>
	i >= text.length ? '"' : (jsonEscape(text.charCodeAt(i)) ?? text.charAt(i))

/**
 * The order `units` gives two well-formed texts' JSON string literals (JSON.stringify), without spelling them: the
 * literals agree up to the first unit the texts differ at, where each holds that unit's escape, the unit itself, or
 * the closing quote past its text's end. An escape begins with a backslash, which no unescaped unit is, and two escapes
 * differ at their second character or are both `\u00XX`, so neither compared string is a prefix of the other and one
 * comparison decides. `units` is compareCodePoints for code point order, or core/order.ts compareStrings for UTF-16
 * code unit order. A well-formed text holds no lone surrogate, which JSON.stringify would escape.
 */
export const compareQuoted =
	(units: (a: string, b: string) => number) =>
	(a: string, b: string): number => {
		if (a === b) {
			return 0
		}
		const n = Math.min(a.length, b.length)
		for (let i = 0; i < n; i++) {
			if (a.charCodeAt(i) !== b.charCodeAt(i)) {
				return units(quotedAt(a, i), quotedAt(b, i))
			}
		}
		return a.length === b.length ? 0 : units(quotedAt(a, n), quotedAt(b, n))
	}

/**
 * The order `units` gives two lists of well-formed texts as JSON arrays of string literals (JSON.stringify), without
 * spelling them: element by element in compareQuoted's order, and past a shared prefix the longer list first, as an
 * array that goes on (`,`) is below one that ends (`]`).
 */
export const compareQuotedTuples = (
	units: (a: string, b: string) => number
): ((a: ReadonlyArray<string>, b: ReadonlyArray<string>) => number) =>
	listOrder(compareQuoted(units))

/** FNV-1a's 32-bit offset basis and prime (http://www.isthe.com/chongo/tech/comp/fnv/), a digest's start and step. */
const fnvOffset = 0x811c9dc5
const fnvPrime = 0x01000193

declare const textsIdBrand: unique symbol

/**
 * A list of well-formed texts as an identity, its texts never joined into one string, so a list of any length has one:
 * the texts themselves; their digest, FNV-1a over the list's count and every text's length and units, its 32 bits but
 * the lowest, which FNV-1a mixes least (it is the parity of the units' lowest bits), so the digest is one of V8's small
 * integers, 31 bits under pointer compression, which an object holds in its own field and a native Map keys by without
 * boxing it as a heap number; and whether every unit of them is below U+D800, where UTF-16 code unit order,
 * JavaScript's own order of strings, is code point order, both worked out in one pass. Two lists are one identity exactly when they hold the same texts, and two
 * identities are in their lists' code point order element by element, a list before every list it begins
 * (`compareTextsIds`). A map of identities (`TextsMap`) hashes a list by its digest, once, and reads its texts only
 * where two digests are one. Minted by `textsId` alone.
 */
export interface TextsId {
	readonly texts: ReadonlyArray<string>
	readonly digest: number
	readonly belowSurrogates: boolean
	readonly [textsIdBrand]: true
}

const mintTextsId = nominal<
	{
		readonly texts: ReadonlyArray<string>
		readonly digest: number
		readonly belowSurrogates: boolean
	},
	TextsId
>()

/** The identity of a list of well-formed texts (`TextsId`): its texts, their digest and their units' range, one pass. */
export const textsId = (texts: ReadonlyArray<string>): TextsId => {
	let digest = Math.imul(fnvOffset ^ texts.length, fnvPrime)
	let belowSurrogates = true
	for (const text of texts) {
		digest = Math.imul(digest ^ text.length, fnvPrime)
		for (let at = 0; at < text.length; at += 1) {
			const code = text.charCodeAt(at)
			digest = Math.imul(digest ^ code, fnvPrime)
			belowSurrogates &&= code < 0xd800
		}
	}
	return mintTextsId({ texts, digest: digest >> 1, belowSurrogates })
}

/** Two lists of strings in their strings' order, element by element by `text`, a list before every list it begins. */
const prefixFirst =
	(text: (a: string, b: string) => number) =>
	(a: ReadonlyArray<string>, b: ReadonlyArray<string>): -1 | 0 | 1 => {
		const n = Math.min(a.length, b.length)
		for (let at = 0; at < n; at += 1) {
			const x = a[at] ?? ""
			const y = b[at] ?? ""
			if (x !== y) {
				return text(x, y) < 0 ? -1 : 1
			}
		}
		return a.length === b.length ? 0 : a.length < b.length ? -1 : 1
	}

/** Two lists of well-formed texts in code point order, element by element, a list before every list it begins: the
 * order of their identities (`compareTextsIds`). */
export const compareTextLists: (a: ReadonlyArray<string>, b: ReadonlyArray<string>) => -1 | 0 | 1 =
	prefixFirst(compareCodePoints)

/** Two lists whose every unit is below U+D800 in code point order: JavaScript's own order of their strings. */
const compareUnitLists = prefixFirst(compareStrings)

/**
 * Two identities in their lists' code point order, element by element (`compareTextLists`): JavaScript's own order of
 * their texts, read natively, where every unit of both is below U+D800, as it is of almost every list; their code
 * points read off one by one otherwise.
 */
export const compareTextsIds = (a: TextsId, b: TextsId): -1 | 0 | 1 =>
	a.belowSurrogates && b.belowSurrogates
		? compareUnitLists(a.texts, b.texts)
		: compareTextLists(a.texts, b.texts)

/**
 * `entries` in the order of their identities (`compareTextsIds`), as a stable sort leaves them: `entries` themselves
 * where they already stand in it, which one pass over their identities finds, as normal facts do when they are
 * normalized again; otherwise sorted through columns, the texts at each position of every identity, one array a
 * position, so a comparison reads its two texts from one array each, where reading an identity's list through its
 * entry and its identity object is a chain of loads from memory far apart, which over a set of hundreds of thousands is
 * most of a sort's cost. JavaScript's own order of their texts where every unit of every identity is below U+D800, code
 * point order otherwise, decided once for the set; a list that ends at a position orders before one that goes on.
 * Each entry's identity is read once.
 */
export const inIdentityOrder = <E>(
	entries: ReadonlyArray<E>,
	identityOf: (entry: E) => TextsId
): ReadonlyArray<E> => {
	const identities = entries.map(identityOf)
	if (inOrder(identities, compareTextsIds)) {
		return entries
	}
	const arity = identities.reduce((most, id) => Math.max(most, id.texts.length), 0)
	const columns = Array.from({ length: arity }, (_, at) => identities.map((id) => id.texts[at]))
	const text = identities.every((id) => id.belowSurrogates) ? compareStrings : compareCodePoints
	/** Two entries by their places, their identities' texts read off the columns, position by position. */
	const byColumns = (i: number, j: number): number => {
		for (const column of columns) {
			const x = column[i]
			const y = column[j]
			if (x !== y) {
				return x === undefined ? -1 : y === undefined ? 1 : text(x, y) < 0 ? -1 : 1
			}
		}
		return 0
	}
	const places = Array.from({ length: entries.length }, (_, at) => at)
	places.sort(byColumns)
	return places.map((at) => defined(entries[at], "an entry at its place"))
}

/** Whether two identities of one digest are one: the same texts in order. */
const sameTextsId = (a: TextsId, b: TextsId): boolean => {
	if (a === b) {
		return true
	}
	const x = a.texts
	const y = b.texts
	if (x.length !== y.length) {
		return false
	}
	for (let at = 0; at < x.length; at += 1) {
		if (x[at] !== y[at]) {
			return false
		}
	}
	return true
}

/**
 * A node of a digest's ordered bucket (`TextsBucket`): a key, the subtrees of the keys before and after it in the order
 * of identities (compareTextsIds), and its subtree's height, an AVL tree's: every node's subtrees differ in height by at
 * most one, so a tree of k keys is at most 1.4405·log₂(k + 2) high, and a lookup compares its key with at most that many
 * keys (Adelson-Velsky and Landis, 1962; Knuth, TAOCP 3, §6.2.3).
 */
interface BucketNode {
	readonly kind: "node"
	readonly key: TextsId
	readonly before: BucketTree
	readonly after: BucketTree
	readonly height: number
}

/** A subtree of a bucket: a node, or the empty tree, of height 0. */
type BucketTree = BucketNode | { readonly kind: "empty"; readonly height: 0 }

const emptyTree: BucketTree = Object.freeze({ kind: "empty", height: 0 })

/** A node of `key` over two subtrees, its height theirs and one. */
const nodeOf = (key: TextsId, before: BucketTree, after: BucketTree): BucketNode => ({
	kind: "node",
	key,
	before,
	after,
	height: Math.max(before.height, after.height) + 1
})

/** A node of `key` over two subtrees whose heights differ by at most two, rotated to differ by at most one. */
const balanced = (key: TextsId, before: BucketTree, after: BucketTree): BucketNode => {
	if (before.kind === "node" && before.height > after.height + 1) {
		const inner = before.after
		return inner.kind === "node" && inner.height > before.before.height
			? nodeOf(
					inner.key,
					nodeOf(before.key, before.before, inner.before),
					nodeOf(key, inner.after, after)
				)
			: nodeOf(before.key, before.before, nodeOf(key, before.after, after))
	}
	if (after.kind === "node" && after.height > before.height + 1) {
		const inner = after.before
		return inner.kind === "node" && inner.height > after.after.height
			? nodeOf(
					inner.key,
					nodeOf(key, before, inner.before),
					nodeOf(after.key, inner.after, after.after)
				)
			: nodeOf(after.key, nodeOf(key, before, after.before), after.after)
	}
	return nodeOf(key, before, after)
}

/** The key a tree holds of `key`'s list, found by comparing `key` with one key per level. */
const foundIn = (tree: BucketTree, key: TextsId): TextsId | undefined => {
	for (let at = tree; at.kind === "node";) {
		const order = compareTextsIds(key, at.key)
		if (order === 0) {
			return at.key
		}
		at = order < 0 ? at.before : at.after
	}
	return undefined
}

/** A tree with `key`, whose list it holds no key of, added in its place. */
const insertedIn = (tree: BucketTree, key: TextsId): BucketNode => {
	if (tree.kind === "empty") {
		return nodeOf(key, emptyTree, emptyTree)
	}
	return compareTextsIds(key, tree.key) < 0
		? balanced(tree.key, insertedIn(tree.before, key), tree.after)
		: balanced(tree.key, tree.before, insertedIn(tree.after, key))
}

/** A tree's first key and the tree without it. */
const firstOf = (node: BucketNode): { readonly key: TextsId; readonly rest: BucketTree } => {
	if (node.before.kind === "empty") {
		return { key: node.key, rest: node.after }
	}
	const first = firstOf(node.before)
	return { key: first.key, rest: balanced(node.key, first.rest, node.after) }
}

/** A tree without its key of `key`'s list, which it holds. */
const removedFrom = (tree: BucketTree, key: TextsId): BucketTree => {
	if (tree.kind === "empty") {
		return emptyTree
	}
	const order = compareTextsIds(key, tree.key)
	if (order < 0) {
		return balanced(tree.key, removedFrom(tree.before, key), tree.after)
	}
	if (order > 0) {
		return balanced(tree.key, tree.before, removedFrom(tree.after, key))
	}
	if (tree.after.kind === "empty") {
		return tree.before
	}
	const next = firstOf(tree.after)
	return balanced(next.key, tree.before, next.rest)
}

/**
 * The most slots one FixedArray holds in V8, the backing store a native Map's hash table lives in.
 *
 * @limitKind published
 * @owner V8 14.6.202.34, as Node 26.15.0 bundles it
 * @unit array slots
 * @scope one FixedArray, a native Map's table among them
 * @constraint compile-time constant
 * @source https://github.com/v8/v8/blob/14.6.202.34/src/objects/fixed-array.h
 * @quote V8_LOWER_LIMITS_MODE_BOOL ? (16 * 1024 * 1024) : (128 * 1024 * 1024);
 * @verified 2026-12-10
 */
const v8FixedArrayMaxLength = 128 * 1024 * 1024

/**
 * The slots each unit of a native Map's capacity takes in its table: an entry's key, value and chain link
 * (OrderedHashMap's kEntrySize, 3) at two entries per bucket's load (kLoadFactor, 2), and one bucket.
 *
 * @formatConstant V8 ordered-hash-table.h OrderedHashTable::MaxCapacity's divisor, 1 + kEntrySize * kLoadFactor
 */
const mapSlotsPerCapacity = 1 + 3 * 2

/**
 * The most entries one native Map holds in V8, which a TextsMap's every entry is (its digest's bucket and its value):
 * a Map's capacity doubles from a power of two up to OrderedHashTable::MaxCapacity, the slots of one FixedArray over
 * the slots each unit of capacity takes, so its last capacity is the greatest power of two within that, and the next
 * set past it throws an untyped RangeError, "Map maximum size exceeded".
 *
 * @limitKind derived
 * @owner V8 14.6.202.34, as Node 26.15.0 bundles it
 * @unit Map entries
 * @scope one native Map, and so one TextsMap
 * @derivation "static constexpr int MaxCapacity() { return (FixedArray::kMaxLength - HashTableStartIndex()) / (1 +
 *   (kEntrySize * kLoadFactor)); }" (https://github.com/v8/v8/blob/14.6.202.34/src/objects/ordered-hash-table.h,
 *   verified 2026-12-10), a capacity that doubles, so the greatest power of two within 2^27 / 7, 2^24
 *   (HashTableStartIndex's few slots move no power of two); observed on metis-box with Node 26.15.0 on 2026-12-10, a
 *   Map and a Set each throwing at their 16,777,217th entry
 * @from {@link v8FixedArrayMaxLength}, {@link mapSlotsPerCapacity}
 */
export const hostMapMaxEntries =
	2 ** Math.floor(Math.log2(v8FixedArrayMaxLength / mapSlotsPerCapacity))

/**
 * The facts a call states, counted as they are read, against hostMapMaxEntries: every map the host holds a call's facts
 * in (a TextsMap of one input's distinct facts, of a stratum's inputs' together, or of a relation's rows by their key)
 * holds at most one entry per fact the call states, so a call within the bound passes no map's capacity, and the fact
 * that takes it past is refused as it is read (FactsBound), before any map holds it, never an untyped RangeError.
 */
export class FactTally {
	#count = 0

	/** How many facts the call has stated so far. */
	get count(): number {
		return this.#count
	}

	/** `n` facts more the call states: whether it still states at most hostMapMaxEntries. */
	add(n: number): boolean {
		this.#count += n
		return this.#count <= hostMapMaxEntries
	}
}

/**
 * The keys of one digest in a TextsMap: its one key, which a lookup of that digest compares texts for texts; or, once
 * a second list meets it, an AVL tree of them in the order of identities (`BucketNode`), so a lookup there compares
 * its key with at most the tree's height of keys, at most 1.4405·log₂(k + 2) of the k lists that share the digest,
 * whatever lists were made to meet under FNV-1a's public start, which the engine cannot seed since it draws no
 * randomness, and however long their texts: every comparison is exact, none leans on a hash of the texts. No native
 * Map of texts would do: V8 hashes a string longer than 16,383 units by its length alone (src/objects/string.h
 * kMaxHashCalcLength), so a Map of distinct texts of one such length is one chain, each lookup comparing its key with
 * every text of the chain.
 */
type TextsBucket = TextsId | BucketNode

/** The key a bucket holds of `key`'s list, none where it holds no such list. */
const heldIn = (bucket: TextsBucket, key: TextsId): TextsId | undefined =>
	"texts" in bucket ? (sameTextsId(bucket, key) ? bucket : undefined) : foundIn(bucket, key)

/**
 * A map keyed by identities (`TextsId`), exactly: two keys are one where their lists are one, whatever objects hold
 * them. A key is found by its digest, one native lookup of a small integer, then within its digest's bucket
 * (`TextsBucket`), compared texts for texts with the one key there or, once two lists share a digest, with at most the
 * height of the AVL tree the bucket becomes, never their texts joined, and no two lists are ever one entry for sharing
 * a digest; the key found, the key of its list as first set, holds its value in a native Map by that object's own
 * identity. A lookup costs the digest, made once where its identity is, two native lookups and at most
 * 1.4405·log₂(k + 2) exact comparisons where k lists share its digest; an entry is two slots of native Maps, no object
 * of its own. Iteration is the native Map's, in insertion order, each key as it was first set, an entry set again
 * keeping its place. It holds what its readers read of a Map and no more; a Z-set's change (core/zset.ts) is one.
 */
export class TextsMap<V> {
	/** Each digest's bucket of keys, as first set. */
	readonly #buckets = new Map<number, TextsBucket>()
	/** Each value, by its list's key as first set. */
	readonly #values = new Map<TextsId, V>()

	/** The key the map holds of `key`'s list, none where it holds no such list. */
	#held(key: TextsId): TextsId | undefined {
		const bucket = this.#buckets.get(key.digest)
		return bucket === undefined ? undefined : heldIn(bucket, key)
	}

	/** The key the map holds of `key`'s list: the one it holds, or `key` itself, added to its digest's bucket. */
	#keyOf(key: TextsId): TextsId {
		const bucket = this.#buckets.get(key.digest)
		const held = bucket === undefined ? undefined : heldIn(bucket, key)
		if (held !== undefined) {
			return held
		}
		this.#buckets.set(
			key.digest,
			bucket === undefined
				? key
				: insertedIn("texts" in bucket ? nodeOf(bucket, emptyTree, emptyTree) : bucket, key)
		)
		return key
	}

	get size(): number {
		return this.#values.size
	}

	get(key: TextsId): V | undefined {
		const held = this.#held(key)
		return held === undefined ? undefined : this.#values.get(held)
	}

	has(key: TextsId): boolean {
		return this.#held(key) !== undefined
	}

	set(key: TextsId, value: V): this {
		this.#values.set(this.#keyOf(key), value)
		return this
	}

	getOrInsertComputed(key: TextsId, compute: (key: TextsId) => V): V {
		const held = this.#held(key)
		if (held !== undefined) {
			return this.#values.getOrInsertComputed(held, compute)
		}
		const value = compute(key)
		this.set(key, value)
		return value
	}

	delete(key: TextsId): boolean {
		const bucket = this.#buckets.get(key.digest)
		const held = bucket === undefined ? undefined : heldIn(bucket, key)
		if (bucket === undefined || held === undefined) {
			return false
		}
		const rest = "texts" in bucket ? emptyTree : removedFrom(bucket, held)
		if (rest.kind === "empty") {
			this.#buckets.delete(key.digest)
		} else {
			this.#buckets.set(key.digest, rest)
		}
		return this.#values.delete(held)
	}

	values(): MapIterator<V> {
		return this.#values.values()
	}

	[Symbol.iterator](): MapIterator<[TextsId, V]> {
		return this.#values.entries()
	}
}

/** Whether a text spells a natural number in decimal with no leading zero ("0" itself included). */
export const isDecimal = (text: string): boolean => {
	if (text === "") {
		return false
	}
	if (text.length > 1 && text.startsWith("0")) {
		return false
	}
	return isAsciiDigits(text, 0, text.length)
}

/**
 * PostgreSQL's quoted identifier of a name: double quotes around it, each `"` in it doubled, so case and reserved words
 * never matter. The one quoting of an identifier, which the SQL printer (sql/print.ts), the replication protocol's
 * commands (live/replication.ts) and every other spelling of a name read.
 */
export const quoteIdent = (name: string): string => `"${name.replaceAll('"', '""')}"`

/** A standard-conforming string literal: single quotes around it, only the single quote special, each one doubled. */
export const quoteString = (value: string): string => `'${value.replaceAll("'", "''")}'`
