import {
	combineAll,
	type Comparator,
	compareNumbers,
	compareStrings,
	listOrder,
	mapInput,
	thenBy
} from "#compiler/core/order.ts"

import { defaultOpclass, type IndexOpclass } from "#compiler/core/opclass.ts"
import { type AccessKey, type AccessPath } from "#compiler/ir/products.ts"
import { type AccessIndexRequest, keyTermText } from "#compiler/sql/requests.ts"

/** The operator class every key of a path takes, by its access method: the column type's default for a B-tree or a
 * GiST index, pgvector's cosine class for an HNSW one, whose schema is the installation's vector extension schema. */
const methodOpclass = {
	btree: "default",
	gist: "default",
	hnsw: "vectorCosine",
	gin: "default"
} as const satisfies Record<AccessPath["method"], "default" | "vectorCosine">

/** The identity of a path: equal paths of several programs are one request. Its parts are joined by NUL, its keys by
 * \u0003 and a key's parts by \u0001; no name holds a control character. The method decides the operator class. */
const pathKey = (p: AccessPath): string =>
	`${p.relation}\u0000${p.method}\u0000${p.keys.map((k) => `${k.field}\u0001${k.dir}`).join("\u0003")}\u0000${p.fixed}\u0000${p.use}`

/** The canonical order of paths, by relation, method, keys and use: strings by code unit; key lists elementwise, the
 * longer first when one begins the other. */
const keyOrder: Comparator<AccessKey> = thenBy(
	mapInput(compareStrings, (k: AccessKey) => k.field),
	mapInput(compareStrings, (k: AccessKey) => k.dir)
)

const pathOrder: Comparator<AccessPath> = combineAll([
	mapInput(compareStrings, (p: AccessPath) => p.relation),
	mapInput(compareStrings, (p: AccessPath) => p.method),
	mapInput(listOrder(keyOrder), (p: AccessPath) => p.keys),
	mapInput(compareNumbers, (p: AccessPath) => p.fixed),
	mapInput(compareStrings, (p: AccessPath) => p.use)
])

/** Each path once, in canonical order. */
export const uniquePaths = (paths: ReadonlyArray<AccessPath>): ReadonlyArray<AccessPath> => {
	const byKey = new Map<string, AccessPath>()
	for (const p of paths) {
		byKey.getOrInsert(pathKey(p), p)
	}
	return [...byKey.values()].toSorted(pathOrder)
}

/** A path's operator class as the request states it: the installation's vector schema qualifies the cosine class. */
const requestOpclass = (method: AccessPath["method"], vectorSchema: string): IndexOpclass => {
	switch (methodOpclass[method]) {
		case "default":
			return defaultOpclass
		case "vectorCosine":
			return { kind: "vectorCosine", schema: vectorSchema }
	}
}

/** A path as the index request the engine plans. */
export const pathRequest = (p: AccessPath, vectorSchema: string): AccessIndexRequest => ({
	relation: p.relation,
	keys: p.keys.map((k) => ({
		column: { kind: "field", field: k.field },
		dir: k.dir,
		opclass: requestOpclass(p.method, vectorSchema)
	})),
	method: p.method,
	fixed: p.fixed,
	role: "access",
	use: p.use
})

/**
 * The path of a request a bound read makes (sql/plan.ts planRequests): what the snapshot records of the read a served
 * program makes, `derived` where its relation is a stored derived relation's table.
 */
export const pathOf = (r: AccessIndexRequest, derived: boolean): AccessPath => ({
	relation: r.relation,
	derived,
	method: r.method,
	keys: r.keys.map((k) => ({ field: keyTermText(k.column), dir: k.dir })),
	fixed: r.fixed,
	use: r.use
})
