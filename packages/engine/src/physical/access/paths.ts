import {
	combineAll,
	type Comparator,
	compareNumbers,
	compareStrings,
	listOrder,
	mapInput,
	thenBy
} from "#compiler/core/order.ts"

import type { AccessKey, AccessPath } from "#compiler/ir/products.ts"
import { type AccessIndexRequest, keyTermText } from "#compiler/sql/requests.ts"

/** The identity of a path: equal paths of several programs are one request. Its parts are joined by NUL, its keys by
 * \u0003 and a key's parts by \u0001; no name holds a control character. The method decides the operator class. */
const pathKey = (p: AccessPath): string =>
	`${p.relation}\u0000${p.method}\u0000${p.keys.map((k) => `${k.field}\u0001${k.dir}`).join("\u0003")}\u0000${p.fixed}\u0000${p.use}\u0000${p.predicate ?? ""}`

/** The canonical order of paths, by relation, method, keys, use and predicate, none first: strings by code unit; key
 * lists elementwise, the longer first when one begins the other. */
const keyOrder: Comparator<AccessKey> = thenBy(
	mapInput(compareStrings, (k: AccessKey) => k.field),
	mapInput(compareStrings, (k: AccessKey) => k.dir)
)

const pathOrder: Comparator<AccessPath> = combineAll([
	mapInput(compareStrings, (p: AccessPath) => p.relation),
	mapInput(compareStrings, (p: AccessPath) => p.method),
	mapInput(listOrder(keyOrder), (p: AccessPath) => p.keys),
	mapInput(compareNumbers, (p: AccessPath) => p.fixed),
	mapInput(compareStrings, (p: AccessPath) => p.use),
	mapInput(compareStrings, (p: AccessPath) => p.predicate ?? "")
])

/** Each path once, in canonical order. */
export const uniquePaths = (paths: ReadonlyArray<AccessPath>): ReadonlyArray<AccessPath> => {
	const byKey = new Map<string, AccessPath>()
	for (const p of paths) {
		byKey.getOrInsert(pathKey(p), p)
	}
	return [...byKey.values()].toSorted(pathOrder)
}

/** Each request once by its path (`pathOf`), the first that asks it, in its path's canonical order (`uniquePaths`):
 * equal paths of several programs one request, as the installation planned it. */
export const uniqueRequests = (
	requests: ReadonlyArray<AccessIndexRequest>
): ReadonlyArray<AccessIndexRequest> => {
	const byKey = new Map<string, AccessIndexRequest>()
	for (const r of requests) {
		byKey.getOrInsert(pathKey(pathOf(r, false)), r)
	}
	return [...byKey.values()].toSorted(mapInput(pathOrder, (r) => pathOf(r, false)))
}

/**
 * The path of a request a bound read makes (sql/plan.ts planRequests): what the snapshot records of the read a served
 * program makes, `derived` where its relation is a stored derived relation's table, and the text of its partial index's
 * predicate where it asks one.
 */
export const pathOf = (r: AccessIndexRequest, derived: boolean): AccessPath => ({
	relation: r.relation,
	derived,
	method: r.method,
	keys: r.keys.map((k) => ({ field: keyTermText(k.column), dir: k.dir })),
	fixed: r.fixed,
	use: r.use,
	...(r.predicate === undefined ? {} : { predicate: r.predicate.text })
})
