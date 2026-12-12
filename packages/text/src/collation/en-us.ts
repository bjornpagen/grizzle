/**
 * Aurora's en_US.UTF-8 order as bytes: `enUsKey(x)`, whose bytes compare (memcmp, a prefix first) as Aurora's
 * PostgreSQL compared the texts under its database collation, en_US.UTF-8 of glibc 2.26-59.amzn2: strcoll, and on a
 * tie the texts' bytes (varstr_cmp's strcmp for a deterministic collation).
 *
 * Aurora's strcoll is not upstream glibc 2.26's. Amazon's build carries patch 0137 (glibc-2.26-59.amzn2.src.rpm,
 * "Revert strcoll: improve performance by removing the cache"), restoring the strcoll of glibc before 2.22, which caches
 * each item's weight index and walks it from pass to pass. That walk reads, at a pass p of 1 or more, a forward item
 * that directly follows a backward one twice, the second time reading its next level's weights as this pass's, so the
 * item's later passes read one level further on (and its last past its own four, into the bytes after it). strcoll
 * therefore disagrees with that build's own strxfrm, and with ICU; the key follows strcoll.
 *
 * The key holds, for each pass, the stream strcoll compares at that pass, which each text yields alone:
 *
 * - The items: the text's code points in order, each the one item the table holds for it, or the one item of a
 *   contraction of it and the code points after it (the longest the table holds, which is the one glibc's findidx
 *   finds first), or, for a code point the table does not hold, one item per UTF-8 byte (enUsByteItem).
 * - An item's reads at pass p: its group at level p plus the number of times it was read twice at an earlier pass;
 *   read twice at p (p >= 1) where its rule is forward at p and the item before it is backward at p, the second read
 *   its next group.
 * - Passes 0 to 2: the reads' weight bytes, each maximal run of backward items at the pass in reverse order.
 * - Pass 3 (position at every rule, forward at every rule): each non-empty read as `varint(v) w 0x01`, v one more than
 *   the empty reads directly before it.
 *
 * The key is the four streams joined by 0x00, then 0x00 and the text's UTF-8 bytes; the empty text's key is empty,
 * strcoll's own rule. Every weight byte a read reaches is at least 2 (scripts/gen/collation/generate.ts checks it), so
 * 0x00 ends a pass below any weight, 0x01 ends a token below any weight, and a token's varint, whose first byte is at
 * least 1, stands above a pass's end: comparing two keys compares the streams as strcoll does, pass by pass.
 *
 * @module
 */
import {
	enUsByteItem,
	enUsContractions,
	enUsRulesets,
	enUsRuns,
	enUsWeights
} from "#text/collation/en-us.generated.ts"

/** The sort flags glibc's localeinfo.h names. */
const sortBackward = 2
const sortPosition = 4

/** The passes: the locale's rule count. */
const passes = 4

/** The groups an item's reads can reach: four levels and two more, for two double reads. */
const reachedGroups = 6

const decodeBase64 = (text: string): Uint8Array =>
	Uint8Array.from(atob(text), (c) => c.charCodeAt(0))

/** One item: its rule and its weight index. */
interface Item {
	readonly rule: number
	readonly index: number
}

/** The table: the weights, the runs of code points, the byte item, the contractions by lead code point, and each item's groups once read. */
interface Table {
	readonly weights: Uint8Array
	readonly runStarts: Int32Array
	readonly runs: ReadonlyArray<{
		readonly start: number
		readonly count: number
		readonly index: number
		readonly step: number
		readonly rule: number
	}>
	readonly byteItem: Item
	readonly contractions: ReadonlyMap<
		number,
		ReadonlyArray<{ readonly codePoints: ReadonlyArray<number>; readonly item: Item }>
	>
	readonly groups: Map<number, ReadonlyArray<Uint8Array>>
}

/** The table, decoded once, when the module loads. */
const tableOf = (): Table => {
	const runs = enUsRuns.split(",").map((r) => {
		const [start = 0, count = 0, index = 0, step = 0, rule = 0] = r
			.split(":")
			.map((n) => parseInt(n, 36))
		return { start, count, index, step, rule }
	})
	const [byteIndex = 0, byteRule = 0] = enUsByteItem.split(":").map((n) => parseInt(n, 36))
	const contractions = new Map<
		number,
		Array<{ readonly codePoints: ReadonlyArray<number>; readonly item: Item }>
	>()
	for (const [text, index, rule] of enUsContractions) {
		const codePoints = Array.from(text, (c) => c.codePointAt(0) ?? 0)
		const lead = codePoints[0] ?? 0
		const list = contractions.get(lead) ?? []
		list.push({ codePoints, item: { rule, index } })
		contractions.set(lead, list)
	}
	for (const list of contractions.values()) {
		list.sort((a, b) => b.codePoints.length - a.codePoints.length)
	}
	return {
		weights: decodeBase64(enUsWeights),
		runStarts: Int32Array.from(runs, (r) => r.start),
		runs,
		byteItem: { rule: byteRule, index: byteIndex },
		contractions,
		groups: new Map()
	}
}

const table: Table = tableOf()

/** The item the table holds for one code point, or none. */
const itemOf = (t: Table, cp: number): Item | undefined => {
	let lo = 0
	let hi = t.runStarts.length - 1
	while (lo < hi) {
		const mid = (lo + hi + 1) >> 1
		if ((t.runStarts[mid] ?? 0) <= cp) {
			lo = mid
		} else {
			hi = mid - 1
		}
	}
	const run = t.runs[lo]
	if (run === undefined || cp < run.start || cp >= run.start + run.count) {
		return undefined
	}
	return { rule: run.rule, index: run.index + run.step * (cp - run.start) }
}

/** An item's six groups from its weight index: each a length byte and that many weight bytes. */
const groupsOf = (t: Table, index: number): ReadonlyArray<Uint8Array> => {
	const known = t.groups.get(index)
	if (known !== undefined) {
		return known
	}
	const out: Array<Uint8Array> = []
	let j = index
	for (let g = 0; g < reachedGroups; g += 1) {
		const length = t.weights[j] ?? 0
		out.push(t.weights.subarray(j + 1, j + 1 + length))
		j += 1 + length
	}
	t.groups.set(index, out)
	return out
}

const encoder = new TextEncoder()

/** The UTF-8 bytes of one code point. */
const utf8Length = (cp: number): number => (cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4)

/** A text's items, in order. */
const itemsOf = (t: Table, cps: ReadonlyArray<number>): ReadonlyArray<Item> => {
	const out: Array<Item> = []
	let i = 0
	while (i < cps.length) {
		const cp = cps[i] ?? 0
		const found = t.contractions
			.get(cp)
			?.find((c) => c.codePoints.every((x, k) => cps[i + k] === x))
		if (found !== undefined) {
			out.push(found.item)
			i += found.codePoints.length
			continue
		}
		const item = itemOf(t, cp)
		if (item === undefined) {
			for (let b = 0; b < utf8Length(cp); b += 1) {
				out.push(t.byteItem)
			}
		} else {
			out.push(item)
		}
		i += 1
	}
	return out
}

const backward = (rule: number, pass: number): boolean =>
	((enUsRulesets[rule * passes + pass] ?? 0) & sortBackward) !== 0

/** The bytes of v, order-preserving: one byte to 253, 0xFE and two bytes to 65,535, 0xFF and four bytes above. */
const varint = (v: number): ReadonlyArray<number> =>
	v <= 253
		? [v]
		: v <= 0xffff
			? [0xfe, v >> 8, v & 0xff]
			: [0xff, (v >>> 24) & 0xff, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff]

/**
 * The key of a text: bytes whose order (memcmp, a prefix first) is Aurora's en_US.UTF-8 order of the texts (see the
 * module).
 */
export const enUsKey = (text: string): Uint8Array => {
	if (text.length === 0) {
		return new Uint8Array(0)
	}
	const t = table
	const items = itemsOf(
		t,
		Array.from(text, (c) => c.codePointAt(0) ?? 0)
	)
	const groups = items.map((it) => groupsOf(t, it.index))
	const shift = new Int32Array(items.length)
	const out: Array<number> = []
	for (let p = 0; p < passes; p += 1) {
		if (p > 0) {
			out.push(0)
		}
		const reads = items.map((it, i) => {
			const twice = p >= 1 && !backward(it.rule, p) && i > 0 && backward(items[i - 1]?.rule ?? 0, p)
			const g = groups[i] ?? []
			const at = p + (shift[i] ?? 0)
			const own = g[at] ?? new Uint8Array(0)
			return twice ? [own, g[at + 1] ?? new Uint8Array(0)] : [own]
		})
		items.forEach((it, i) => {
			if (p >= 1 && !backward(it.rule, p) && i > 0 && backward(items[i - 1]?.rule ?? 0, p)) {
				shift[i] = (shift[i] ?? 0) + 1
			}
		})
		if (((enUsRulesets[p] ?? 0) & sortPosition) !== 0) {
			let v = 0
			for (const r of reads) {
				for (const w of r) {
					v += 1
					if (w.length > 0) {
						out.push(...varint(v), ...w, 1)
						v = 0
					}
				}
			}
			continue
		}
		let i = 0
		while (i < items.length) {
			if (!backward(items[i]?.rule ?? 0, p)) {
				for (const w of reads[i] ?? []) {
					out.push(...w)
				}
				i += 1
				continue
			}
			let end = i
			while (end < items.length && backward(items[end]?.rule ?? 0, p)) {
				end += 1
			}
			for (let k = end - 1; k >= i; k -= 1) {
				for (const w of reads[k] ?? []) {
					out.push(...w)
				}
			}
			i = end
		}
	}
	out.push(0)
	const bytes = encoder.encode(text)
	const key = new Uint8Array(out.length + bytes.length)
	key.set(out)
	key.set(bytes, out.length)
	return key
}

/**
 * A unit of a text: the code points one item or one contraction reads, or a code point the table does not hold, whose
 * bytes are items each. Its UTF-8 bytes, the most key bytes its items add after an item of each rule (none, 0, 1, 2),
 * and its last item's rule.
 */
interface Unit {
	readonly bytes: number
	readonly after: readonly [number, number, number, number]
	readonly last: number
}

/** The key bytes a unit's items add after an item of rule `prev` (-1: none), a pass-3 token's varint taken as one byte. */
const unitCost = (t: Table, items: ReadonlyArray<Item>, prev: number): number => {
	let total = 0
	let before = prev
	for (const it of items) {
		const g = groupsOf(t, it.index)
		let shift = 0
		for (let p = 0; p < passes; p += 1) {
			const twice = p >= 1 && !backward(it.rule, p) && before >= 0 && backward(before, p)
			const reads = twice ? [g[p + shift], g[p + shift + 1]] : [g[p + shift]]
			if (twice) {
				shift += 1
			}
			for (const w of reads) {
				const n = w?.length ?? 0
				total += ((enUsRulesets[p] ?? 0) & sortPosition) !== 0 ? (n > 0 ? n + 2 : 0) : n
			}
		}
		before = it.rule
	}
	return total
}

/** Every unit class the table holds: units alike in bytes, costs and last rule, once each. */
const unitClasses = (t: Table): ReadonlyArray<Unit> => {
	const seen = new Map<string, Unit>()
	const add = (bytes: number, items: ReadonlyArray<Item>): void => {
		const after = [unitCost(t, items, -1), unitCost(t, items, 0), unitCost(t, items, 1), unitCost(t, items, 2)] as const
		const last = items.at(-1)?.rule ?? 0
		const name = `${bytes}:${after.join(",")}:${last}`
		if (!seen.has(name)) {
			seen.set(name, { bytes, after, last })
		}
	}
	for (const run of t.runs) {
		for (let k = 0; k < run.count; k += 1) {
			const cp = run.start + k
			add(utf8Length(cp), [{ rule: run.rule, index: run.index + run.step * k }])
		}
	}
	for (const list of t.contractions.values()) {
		for (const c of list) {
			add(
				c.codePoints.reduce((n, cp) => n + utf8Length(cp), 0),
				[c.item]
			)
		}
	}
	for (const bytes of [2, 3, 4]) {
		add(bytes, Array.from({ length: bytes }, () => t.byteItem))
	}
	return [...seen.values()]
}

/** The texts' byte counts the key's bound is counted exactly for; above, by the most key bytes a unit adds per byte. */
const exactBoundBytes = 4096

/**
 * The most key bytes the units of a text of at most n bytes add, for each n to exactBoundBytes (a count over every
 * sequence of units within the bytes and the rule each ends on), and the most any unit adds per byte of it.
 */
interface UnitBounds {
	readonly upTo: Float64Array
	readonly perByte: number
}

/** The unit bounds, counted at the first bound asked for. */
const unitBoundsOnce = ((): (() => UnitBounds) => {
	let bounds: UnitBounds | undefined
	return () => {
		bounds ??= unitBounds(unitClasses(table))
		return bounds
	}
})()

const unitBounds = (classes: ReadonlyArray<Unit>): UnitBounds => {
	const none = -1
	// best[n * 4 + r + 1]: the most key bytes a text of exactly n bytes adds, its last item of rule r (r = -1: empty).
	const best = new Float64Array((exactBoundBytes + 1) * 4).fill(none)
	best[0] = 0
	const upTo = new Float64Array(exactBoundBytes + 1)
	let most = 0
	for (let n = 0; n <= exactBoundBytes; n += 1) {
		for (let r = 0; r < 4; r += 1) {
			const v = best[n * 4 + r] ?? none
			if (v === none) {
				continue
			}
			most = Math.max(most, v)
			for (const u of classes) {
				const to = n + u.bytes
				if (to > exactBoundBytes) {
					continue
				}
				const w = v + (u.after[r] ?? 0)
				const at = to * 4 + u.last + 1
				if (w > (best[at] ?? none)) {
					best[at] = w
				}
			}
		}
		upTo[n] = most
	}
	return { upTo, perByte: Math.max(...classes.map((u) => Math.max(...u.after) / u.bytes)) }
}

/**
 * The most bytes the key of a text of at most `textBytes` UTF-8 bytes holds: the text's bytes, the four markers, the
 * most its units' items add (UnitBounds; above exactBoundBytes, the most a unit adds per byte for each byte past it),
 * and two more bytes for each pass-3 token whose varint passes one byte (at most one per 254 bytes of text, and two more
 * for each 65,536). The empty text's key is empty.
 */
export const enUsKeyMaxBytes = (textBytes: number): number => {
	if (textBytes === 0) {
		return 0
	}
	const { upTo, perByte } = unitBoundsOnce()
	const counted = Math.min(textBytes, exactBoundBytes)
	const beyond = Math.ceil(perByte * (textBytes - counted))
	const varints = 2 * Math.floor(textBytes / 254) + 2 * Math.floor(textBytes / 65536)
	return (upTo[counted] ?? 0) + beyond + varints + 4 + textBytes
}

/** The most UTF-8 bytes a text may hold whose key holds at most `keyBytes` (enUsKeyMaxBytes is nondecreasing). */
export const enUsKeyLongestText = (keyBytes: number): number => {
	let lo = 0
	let hi = Math.max(1, keyBytes)
	while (lo < hi) {
		const mid = Math.ceil((lo + hi) / 2)
		if (enUsKeyMaxBytes(mid) <= keyBytes) {
			lo = mid
		} else {
			hi = mid - 1
		}
	}
	return lo
}
