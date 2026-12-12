/**
 * The source of packages/text/src/collation/en-us.generated.ts: Aurora's en_US.UTF-8 collation, the compiled LC_COLLATE
 * of Amazon Linux 2's glibc-langpack-en-2.26-59.amzn2.aarch64 (the build Aurora's datcollversion "2.26-59.amzn2"
 * names), read as glibc's narrow strcoll reads it (string/strcoll_l.c, locale/weight.h findidx) and written as the
 * three facts the key (packages/text/src/collation/en-us.ts) reads:
 *
 * - the rule sets: each rule's sort flags at each of the locale's four passes;
 * - the weights: the LC_COLLATE weight section, from its first byte to the last byte any item's reads can reach (an
 *   item read twice at a pass reads its next level as this one's, so up to six length-prefixed groups from its index,
 *   past its own four into the bytes after it, as glibc does);
 * - the items: each code point the table holds as one sequence, as runs of code points whose items share a rule and
 *   step their weight index by a constant; each contraction, a sequence of several code points the table holds as one,
 *   in the order findidx tries them; and the item of every byte of a code point the table does not hold, which glibc
 *   reads byte by byte.
 *
 * The input is pinned by its SHA-256 (lcCollateDigest): a file of other bytes is refused, naming the digest.
 */

/** The SHA-256 of the LC_COLLATE the table is generated from (glibc-langpack-en-2.26-59.amzn2.aarch64.rpm, sha256 ec3282c3d40be287e2a4f2a68866d7afa73a119089c685c2f365b432433df8b2, Amazon Linux 2 core, /usr/lib/locale/en_US.utf8/LC_COLLATE). */
export const lcCollateDigest = "565178e86b68c6c81c0a29b9a51d413c01629d5570545caf2cde711039e1d8c4"

/** The LC_COLLATE items glibc 2.26 numbers (langinfo.h _NL_COLLATE_*): the rule count, the rule sets, the narrow table, weights, extra and indirect. */
const item = { nrules: 0, rulesets: 1, table: 2, weights: 3, extra: 4, indirect: 5 } as const

/** A parsed LC_COLLATE: its sections and findidx over them. */
interface Collate {
	readonly file: Uint8Array
	readonly nrules: number
	readonly rulesets: Uint8Array
	readonly table: Int32Array
	readonly weightsAt: number
	readonly weightsEnd: number
	readonly extra: Uint8Array
	readonly indirect: Int32Array
}

const parse = (file: Uint8Array): Collate => {
	const view = new DataView(file.buffer, file.byteOffset, file.byteLength)
	const count = view.getUint32(4, true)
	const offsets = Array.from({ length: count }, (_, k) => view.getUint32(8 + 4 * k, true))
	const at = (k: number): number => offsets[k] ?? file.length
	const section = (k: number): Uint8Array => file.subarray(at(k), at(k + 1))
	const ints = (k: number): Int32Array => {
		const bytes = section(k)
		return new Int32Array(
			Uint8Array.from(bytes.subarray(0, bytes.length - (bytes.length % 4))).buffer
		)
	}
	return {
		file,
		nrules: view.getUint32(at(item.nrules), true),
		rulesets: section(item.rulesets),
		table: ints(item.table),
		weightsAt: at(item.weights),
		weightsEnd: at(item.weights + 1),
		extra: section(item.extra),
		indirect: ints(item.indirect)
	}
}

/** glibc's LOCFILE_ALIGN. */
const align = 4

/** The entry findidx finds at `p` in `s` (NUL-terminated): its index word (rule << 24 | weight index) and the bytes it reads. */
const findidx = (
	c: Collate,
	s: Uint8Array,
	p: number
): { readonly word: number; readonly end: number } => {
	const first = c.table[s[p] ?? 0] ?? 0
	if (first >= 0) {
		return { word: first, end: p + 1 }
	}
	const view = new DataView(c.extra.buffer, c.extra.byteOffset, c.extra.byteLength)
	const usrc = p + 1
	let cp = -first
	for (;;) {
		const i = view.getInt32(cp, true)
		cp += 4
		const nhere = c.extra[cp] ?? 0
		cp += 1
		if (i >= 0) {
			let cnt = 0
			while (cnt < nhere && c.extra[cp + cnt] === s[usrc + cnt]) {
				cnt += 1
			}
			if (cnt === nhere) {
				return { word: i, end: usrc + nhere }
			}
			cp += nhere
			if ((1 + nhere) % align !== 0) {
				cp += align - ((1 + nhere) % align)
			}
			continue
		}
		const skip = (): void => {
			cp += 2 * nhere
			if ((1 + 2 * nhere) % align !== 0) {
				cp += align - ((1 + 2 * nhere) % align)
			}
		}
		let cnt = 0
		let offset = 0
		while (cnt < nhere && c.extra[cp + cnt] === s[usrc + cnt]) {
			cnt += 1
		}
		if (cnt !== nhere) {
			if ((c.extra[cp + cnt] ?? 0) > (s[usrc + cnt] ?? 0)) {
				skip()
				continue
			}
			let hi = 0
			while (hi < nhere && c.extra[cp + nhere + hi] === s[usrc + hi]) {
				hi += 1
			}
			if (hi !== nhere && (c.extra[cp + nhere + hi] ?? 0) < (s[usrc + hi] ?? 0)) {
				skip()
				continue
			}
			// The range holds the bytes: their offset from its first, which glibc counts only here, so a sequence
			// equal to the range's first is its first (offset 0).
			let k = 0
			while (c.extra[cp + k] === s[usrc + k]) {
				k += 1
			}
			do {
				offset = offset * 256 + (s[usrc + k] ?? 0) - (c.extra[cp + k] ?? 0)
				k += 1
			} while (k < nhere)
		}
		return { word: c.indirect[-i + offset] ?? 0, end: usrc + nhere }
	}
}

/**
 * Each byte string the extra list of the lead byte `b` holds, in the order findidx tries them, with its word: a single
 * entry as it is, a range as each byte string within it (its bytes after the lead counted as one big-endian number), the
 * word of each the indirect table's at its offset from the range's first, as findidx reads it.
 */
const extraEntries = (
	c: Collate,
	b: number
): ReadonlyArray<{ readonly bytes: Uint8Array; readonly word: number }> => {
	const first = c.table[b] ?? 0
	if (first >= 0) {
		return []
	}
	const view = new DataView(c.extra.buffer, c.extra.byteOffset, c.extra.byteLength)
	const out: Array<{ readonly bytes: Uint8Array; readonly word: number }> = []
	let cp = -first
	for (;;) {
		const i = view.getInt32(cp, true)
		cp += 4
		const nhere = c.extra[cp] ?? 0
		cp += 1
		if (i < 0) {
			const start = c.extra.subarray(cp, cp + nhere)
			const end = c.extra.subarray(cp + nhere, cp + 2 * nhere)
			const number = (bytes: Uint8Array): number => bytes.reduce((n, x) => n * 256 + x, 0)
			for (let k = 0; k <= number(end) - number(start); k += 1) {
				const bytes = Uint8Array.of(b, ...start)
				let carry = k
				for (let j = bytes.length - 1; carry > 0 && j > 0; j -= 1) {
					const sum = (bytes[j] ?? 0) + carry
					bytes[j] = sum % 256
					carry = Math.floor(sum / 256)
				}
				out.push({ bytes, word: c.indirect[-i + k] ?? 0 })
			}
			cp += 2 * nhere
			if ((1 + 2 * nhere) % align !== 0) {
				cp += align - ((1 + 2 * nhere) % align)
			}
			continue
		}
		out.push({ bytes: Uint8Array.of(b, ...c.extra.subarray(cp, cp + nhere)), word: i })
		if (nhere === 0) {
			return out
		}
		cp += nhere
		if ((1 + nhere) % align !== 0) {
			cp += align - ((1 + nhere) % align)
		}
	}
}

/** Whether `a` is a proper prefix of `b`. */
const properPrefix = (a: Uint8Array, b: Uint8Array): boolean =>
	a.length < b.length && a.every((x, k) => b[k] === x)

const encoder = new TextEncoder()
const decoder = new TextDecoder("utf-8", { fatal: true })

/** Whether a code point is a Unicode scalar value a text may hold (U+0000 aside, which no PostgreSQL text holds). */
const isScalar = (c: number): boolean => c >= 1 && c <= 0x10ffff && (c < 0xd800 || c > 0xdfff)

/**
 * The bytes past `index` its six length-prefixed groups take, the most any read of the item reaches; every weight byte
 * in them is at least 2, which the key's encoding stands on (its markers 0x00 and 0x01 below every weight).
 */
const reach = (c: Collate, index: number): number => {
	let j = c.weightsAt + index
	for (let g = 0; g < 6; g += 1) {
		const length = c.file[j] ?? 0
		for (let k = 1; k <= length; k += 1) {
			if ((c.file[j + k] ?? 0) < 2) {
				throw new Error(`item ${index}: a weight byte below 2 in its group ${g}`)
			}
		}
		j += 1 + length
	}
	return j - c.weightsAt
}

/**
 * The rule sets the key's reading stands on: position at pass 3 alone and forward there, at every rule; rule 0 backward
 * at pass 1, rule 2 backward at passes 0 to 2.
 */
const expectedRulesets = [1, 2, 1, 5, 1, 1, 1, 5, 2, 2, 2, 5]

/** The generated module's source from the LC_COLLATE bytes `file`, whose digest the caller has checked. */
export const enUsCollationSource = (file: Uint8Array): string => {
	const c = parse(file)
	if (c.nrules !== 4) {
		throw new Error(`LC_COLLATE has ${c.nrules} rules, not 4`)
	}
	if (expectedRulesets.some((r, k) => c.rulesets[k] !== r)) {
		throw new Error(`LC_COLLATE's rule sets are ${[...c.rulesets.subarray(0, 12)].join(",")}`)
	}
	const runs: Array<[number, number, number, number, number]> = []
	let undefinedWord: number | undefined
	let most = 0
	for (let cpt = 1; cpt <= 0x10ffff; cpt += 1) {
		if (!isScalar(cpt)) {
			continue
		}
		const bytes = encoder.encode(String.fromCodePoint(cpt))
		const s = Uint8Array.of(...bytes, 0)
		const found = findidx(c, s, 0)
		if (found.end !== bytes.length) {
			// A code point the table does not hold: glibc reads each of its bytes as an item of its own.
			let p = 0
			while (p < bytes.length) {
				const b = findidx(c, s, p)
				if (b.end !== p + 1 || (undefinedWord !== undefined && b.word !== undefinedWord)) {
					throw new Error(`U+${cpt.toString(16)}: a byte item unlike the others`)
				}
				undefinedWord = b.word
				p = b.end
			}
			continue
		}
		const index = found.word & 0xffffff
		const rule = found.word >>> 24
		most = Math.max(most, reach(c, index))
		const last = runs.at(-1)
		if (last !== undefined && last[4] === rule && last[0] + last[1] === cpt) {
			if (last[1] === 1) {
				last[3] = index - last[2]
				last[1] = 2
				continue
			}
			if (index === last[2] + last[3] * last[1]) {
				last[1] += 1
				continue
			}
		}
		runs.push([cpt, 1, index, 0, rule])
	}
	if (undefinedWord === undefined) {
		throw new Error("no code point outside the table")
	}
	most = Math.max(most, reach(c, undefinedWord & 0xffffff))
	// Contractions: entries of several code points, per lead byte, in findidx's order. No entry follows a proper prefix
	// of itself, so findidx's first match at a position is the longest entry there, which the key reads.
	const contractions: Array<[string, number, number]> = []
	for (let b = 0xc2; b <= 0xf4; b += 1) {
		const entries = extraEntries(c, b)
		entries.forEach((e, k) => {
			if (entries.slice(0, k).some((f) => properPrefix(f.bytes, e.bytes))) {
				throw new Error(`an entry of lead byte ${b} follows a prefix of itself`)
			}
		})
		const head = b < 0xe0 ? 2 : b < 0xf0 ? 3 : 4
		for (const e of entries) {
			if (e.bytes.length <= head) {
				continue
			}
			const text = decoder.decode(e.bytes)
			const index = e.word & 0xffffff
			most = Math.max(most, reach(c, index))
			contractions.push([text, index, e.word >>> 24])
		}
	}
	for (let b = 1; b < 0x80; b += 1) {
		if (extraEntries(c, b).some((e) => e.bytes.length > 1)) {
			throw new Error(`an ASCII lead byte ${b} begins a contraction`)
		}
	}
	const weights = c.file.subarray(c.weightsAt, c.weightsAt + most)
	const b36 = (n: number): string => n.toString(36)
	const runText = runs.map((r) => r.map(b36).join(":")).join(",")
	const contractionText = JSON.stringify(contractions)
	return `/**
 * Aurora's en_US.UTF-8 collation (glibc 2.26-59.amzn2), generated by \`node scripts/gen/collation/main.ts\` from the
 * LC_COLLATE of glibc-langpack-en-2.26-59.amzn2.aarch64 (SHA-256 ${lcCollateDigest}): scripts/gen/collation/generate.ts
 * states what each table is. Do not edit: regenerate it.
 */

/** Each rule's sort flags at each pass, rule by rule (1 forward, 2 backward, 4 position). */
export const enUsRulesets: ReadonlyArray<number> = ${JSON.stringify(expectedRulesets)}

/** The weight bytes, base64: each item's groups, a length byte and that many weight bytes, level by level. */
export const enUsWeights = "${Buffer.from(weights).toString("base64")}"

/** The code points the table holds as one item: runs \`start:count:index:step:rule\` in base 36, by code point. */
export const enUsRuns = "${runText}"

/** The item of each byte of a code point the table does not hold: \`index:rule\` in base 36. */
export const enUsByteItem = "${b36(undefinedWord & 0xffffff)}:${b36(undefinedWord >>> 24)}"

/** The contractions, \`[text, index, rule]\`, in the order findidx tries them. */
export const enUsContractions: ReadonlyArray<readonly [string, number, number]> = ${contractionText}
`
}
