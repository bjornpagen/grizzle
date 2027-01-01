/**
 * A call's share of PostgreSQL's lock table (the compiler's Grizzle.LockTable). PostgreSQL 19 sizes one table for every
 * transaction together (max_locks_per_transaction x MaxBackends) and caps no transaction: one that fills it fails every
 * other that needs an entry (53200). A grizzle call takes at most its transaction's share, max_locks_per_transaction:
 * admitted by its program's footprint before it is sent (`admit`), and a batch packed into calls that each fit (`pack`),
 * so every session at its share leaves the table room. A call never escalates: it fits, or it is refused.
 */
import { Array as Arr, Effect, Order, Record as Rec, Result } from "effect"
import { NoRowFits, OverShare } from "#run/errors.ts"
import type { LockFootprint, LockGroupSource, RowsMember } from "#run/program.ts"

/** The rows of a relation input: its array (RowsMember proves the member one). */
const rowsOf = <I>(input: I, member: RowsMember<I>): ReadonlyArray<unknown> => {
	const rows: unknown = input[member]
	if (!Arr.isArray(rows)) {
		throw new TypeError(`grizzle: the relation input ${member} is no array`)
	}
	return rows
}

const isPlainObject = (value: object): value is Readonly<Record<string, unknown>> => {
	const proto: unknown = Object.getPrototypeOf(value)
	return proto === Object.prototype || proto === null
}

/**
 * Prefix-free canonical encoding of a JS lock-key value, matching PostgreSQL's lock-key equality without ever merging
 * distinct values: strings, numbers (-0 canonicalized to 0), bigints, booleans, byte arrays (Uint8Array / Sha256),
 * typed array views, arrays, and plain objects (sums, ranges) with sorted keys. Non-plain objects and exotic values
 * fall back to per-call identity so distinct values never collide.
 */
const canonicalValue = (value: unknown, refs: Map<unknown, number>): string => {
	if (typeof value === "string") {
		return `s${value.length}:${value}`
	}
	if (typeof value === "number") {
		return `d${value === 0 ? "0" : String(value)};`
	}
	if (typeof value === "bigint") {
		return `i${value.toString()};`
	}
	if (typeof value === "boolean") {
		return value ? "b1;" : "b0;"
	}
	if (value === null) {
		return "n;"
	}
	if (value === undefined) {
		return "u;"
	}
	if (value instanceof Uint8Array) {
		return `y${value.byteLength}:${value.toHex()};`
	}
	if (Arr.isArray(value)) {
		return `a${value.length}:[${Arr.join(
			Arr.map(value, (item) => canonicalValue(item, refs)),
			""
		)}]`
	}
	if (ArrayBuffer.isView(value)) {
		const tag = value.constructor.name
		const bytes = new Uint8Array(value.buffer, value.byteOffset, value.byteLength)
		return `v${tag.length}:${tag}:${bytes.byteLength}:${bytes.toHex()};`
	}
	if (typeof value === "object" && isPlainObject(value)) {
		const keys = Arr.sort(Rec.keys(value), Order.String)
		return `o${keys.length}:{${Arr.join(
			Arr.map(keys, (k) => `s${k.length}:${k}${canonicalValue(Reflect.get(value, k), refs)}`),
			""
		)}}`
	}
	const existing = refs.get(value)
	if (existing !== undefined) {
		return `x${existing};`
	}
	const id = refs.size
	refs.set(value, id)
	return `x${id};`
}

/** Canonical prefix-free encoding of one row's key-field tuple in lock-key slot order. */
const canonicalRowKey = (
	row: unknown,
	fields: ReadonlyArray<string>,
	refs: Map<unknown, number>
): string => {
	if (typeof row !== "object" || row === null) {
		return canonicalValue(row, refs)
	}
	if (fields.length === 1) {
		const only = fields[0]
		if (only !== undefined) {
			return canonicalValue(Reflect.get(row, only), refs)
		}
	}
	return Arr.join(
		Arr.map(fields, (field) => canonicalValue(Reflect.get(row, field), refs)),
		""
	)
}

/**
 * Per-row linear entries not already covered by `groups`. For every compiler-emitted footprint, `groups` partitions
 * every `perRow` entry so this map is empty; hand-constructed partial footprints stay sound by counting any remaining
 * entries linearly.
 */
const uncoveredPerRow = <I>(
	footprint: LockFootprint<I>,
	groups: ReadonlyArray<ReadonlyArray<LockGroupSource<I>>>
): ReadonlyMap<RowsMember<I>, number> => {
	const covered = new Map<RowsMember<I>, number>()
	for (const group of groups) {
		for (const source of group) {
			covered.set(source.input, (covered.get(source.input) ?? 0) + 1)
		}
	}
	const totals = new Map<RowsMember<I>, number>()
	for (const p of footprint.perRow) {
		totals.set(p.input, (totals.get(p.input) ?? 0) + p.entries)
	}
	const uncovered = new Map<RowsMember<I>, number>()
	for (const [member, total] of totals) {
		const remaining = total - (covered.get(member) ?? 0)
		if (remaining > 0) {
			uncovered.set(member, remaining)
		}
	}
	return uncovered
}

/**
 * The entries one transaction over `documents` takes: `footprint.fixed` once, plus distinct keys per lock group across
 * every document and source in that group (when `footprint.groups` is present), plus any remaining per-row entries
 * linearly. Matches PostgreSQL's single-transaction `SELECT DISTINCT ON (__k.__id)` deduplication.
 */
const entriesOfDocuments = <I>(
	footprint: LockFootprint<I>,
	documents: ReadonlyArray<I>
): number => {
	const groups = footprint.groups
	if (groups === undefined) {
		return Arr.reduce(documents, footprint.fixed, (sum, doc) =>
			Arr.reduce(
				footprint.perRow,
				sum,
				(inner, p) => inner + p.entries * rowsOf(doc, p.input).length
			)
		)
	}
	const refs = new Map<unknown, number>()
	let total = footprint.fixed
	for (const group of groups) {
		const seen = new Set<string>()
		for (const doc of documents) {
			for (const source of group) {
				for (const row of rowsOf(doc, source.input)) {
					seen.add(canonicalRowKey(row, source.fields, refs))
				}
			}
		}
		total += seen.size
	}
	for (const [member, rate] of uncoveredPerRow(footprint, groups)) {
		for (const doc of documents) {
			total += rate * rowsOf(doc, member).length
		}
	}
	return total
}

/**
 * The entries a call of this input takes: the footprint's fixed entries, plus distinct keys per lock group (when
 * `footprint.groups` is present) and any remaining relation input rows at their linear rates.
 */
export const entriesOf = <I>(footprint: LockFootprint<I>, input: I): number =>
	entriesOfDocuments(footprint, [input])

/** The call admitted at its transaction's share of the lock table, or refused OverShare before anything is sent. */
export const admit = <I>(
	footprint: LockFootprint<I>,
	share: number,
	input: I
): Effect.Effect<void, OverShare> => {
	const taking = entriesOf(footprint, input)
	return taking > share ? Effect.fail(new OverShare({ taking, share })) : Effect.void
}

/**
 * A load admitted at its transaction's share: its one apply call takes the footprint's fixed entries once, and the
 * deduplicated keys across all documents' staged rows (or linear per-row entries when `groups` is absent), or it is
 * refused OverShare before anything is sent.
 */
export const admitDocuments = <I>(
	footprint: LockFootprint<I>,
	share: number,
	documents: ReadonlyArray<I>
): Effect.Effect<void, OverShare> => {
	const taking = entriesOfDocuments(footprint, documents)
	return taking > share ? Effect.fail(new OverShare({ taking, share })) : Effect.void
}

/**
 * A batch packed along its relation input `along` into calls, each within the share, in input order and every row in
 * exactly one call; the other members ride with every call as they are. When `footprint.groups` is absent, each call
 * carries floor((share - base) / rate) rows (all of them where a row adds none). When `footprint.groups` is present,
 * calls are packed greedily by distinct keys per lock group so duplicate keys across rows and sibling inputs share one
 * lock entry and every packed call satisfies `entriesOf(footprint, call) <= share`. Refused NoRowFits where one row
 * alone passes the share. An empty batch is no call.
 */
export const pack = <I>(
	footprint: LockFootprint<I>,
	share: number,
	input: I,
	along: RowsMember<I>
): Result.Result<ReadonlyArray<I>, NoRowFits> => {
	const rows = rowsOf(input, along)
	if (rows.length === 0) {
		return Result.succeed([])
	}
	const groups = footprint.groups
	if (groups === undefined) {
		const rate = Arr.reduce(footprint.perRow, 0, (sum, p) =>
			p.input === along ? sum + p.entries : sum
		)
		const base = entriesOf(footprint, input) - rate * rows.length
		if (base + rate > share) {
			return Result.fail(new NoRowFits({ along, taking: base + rate, share }))
		}
		const cap = rate === 0 ? rows.length : Math.floor((share - base) / rate)
		return Result.succeed(
			Array.from({ length: Math.ceil(rows.length / cap) }, (_, i) => ({
				...input,
				[along]: rows.slice(i * cap, (i + 1) * cap)
			}))
		)
	}

	const refs = new Map<unknown, number>()
	const uncovered = uncoveredPerRow(footprint, groups)
	const linearRate = uncovered.get(along) ?? 0

	let baseEntries = footprint.fixed
	for (const [member, rate] of uncovered) {
		if (member !== along) {
			baseEntries += rate * rowsOf(input, member).length
		}
	}

	interface ActiveGroup {
		readonly baseKeys: ReadonlySet<string>
		readonly alongSources: ReadonlyArray<LockGroupSource<I>>
		readonly chunkExtra: Set<string>
	}

	const activeGroups: ReadonlyArray<ActiveGroup> = Arr.filterMap(groups, (group) => {
		const baseKeys = new Set<string>()
		const alongSources = Arr.filter(group, (source) => source.input === along)
		for (const source of group) {
			if (source.input !== along) {
				for (const row of rowsOf(input, source.input)) {
					baseKeys.add(canonicalRowKey(row, source.fields, refs))
				}
			}
		}
		baseEntries += baseKeys.size
		return alongSources.length > 0
			? Result.succeed({ baseKeys, alongSources, chunkExtra: new Set<string>() })
			: Result.failVoid
	})

	const newKeysForRow = (
		row: unknown,
		includeChunkExtra: boolean
	): ReadonlyArray<ReadonlyArray<string>> =>
		Arr.map(activeGroups, (ag) => {
			const added = new Set<string>()
			for (const source of ag.alongSources) {
				const key = canonicalRowKey(row, source.fields, refs)
				if (!ag.baseKeys.has(key) && (!includeChunkExtra || !ag.chunkExtra.has(key))) {
					added.add(key)
				}
			}
			return Arr.fromIterable(added)
		})

	const addToChunk = (added: ReadonlyArray<ReadonlyArray<string>>): void => {
		Arr.forEach(activeGroups, (ag, gIdx) => {
			const ks = added[gIdx]
			if (ks !== undefined) {
				for (const k of ks) {
					ag.chunkExtra.add(k)
				}
			}
		})
	}

	const chunks: Array<I> = []
	let chunkStart = 0
	let chunkAdded = 0

	for (let idx = 0; idx < rows.length; idx++) {
		const row = rows[idx]
		const added = newKeysForRow(row, true)
		const delta = linearRate + Arr.reduce(added, 0, (sum, ks) => sum + ks.length)
		if (baseEntries + chunkAdded + delta <= share) {
			addToChunk(added)
			chunkAdded += delta
		} else {
			if (idx === chunkStart) {
				return Result.fail(new NoRowFits({ along, taking: baseEntries + delta, share }))
			}
			chunks.push({ ...input, [along]: rows.slice(chunkStart, idx) })
			chunkStart = idx
			chunkAdded = 0
			for (const ag of activeGroups) {
				ag.chunkExtra.clear()
			}
			const freshAdded = newKeysForRow(row, false)
			const freshDelta = linearRate + Arr.reduce(freshAdded, 0, (sum, ks) => sum + ks.length)
			if (baseEntries + freshDelta > share) {
				return Result.fail(new NoRowFits({ along, taking: baseEntries + freshDelta, share }))
			}
			addToChunk(freshAdded)
			chunkAdded = freshDelta
		}
	}

	chunks.push({ ...input, [along]: rows.slice(chunkStart, rows.length) })
	return Result.succeed(chunks)
}
