/**
 * Each repeated shape of a JSON value defined once and referenced: the one sharing every file grizzle writes for a
 * login holds to (served/json.ts for the served file, packages/openapi/src/openapi.ts for the OpenAPI document), over
 * the format that file reads its nodes by (SharingFormat).
 *
 * A format names, for a container node, the positions a reference may stand at (its slots) and what besides them makes
 * the node the node it is (its frame). Two nodes of one frame and the same nodes in their slots are one node. A node
 * that stands in its slots more than once over the distinct nodes holding it, and whose canonical text is longer than
 * the reference that would stand in for it, is written once in the file's table and referenced everywhere else; a node
 * no longer than its reference is trivial, and stays where it stands. A node's children are decided before it, so a
 * table entry references only entries before it, and a load reads the table in order, each entry over those before it.
 *
 * Runtime-free: generate runs it once per file it writes.
 */
import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import type { Json } from "#compiler/core/canonical.ts"
import { isList } from "#compiler/core/record.ts"

/**
 * A container node, an object of the file's node type, as a format reads it: what of it besides its slots makes it the node it is, as text that with the
 * slots' count and order fixes the node (its frame), and the nodes standing in its slots, each a position a reference
 * may stand at.
 */
export interface Parts<N> {
	readonly frame: string
	readonly slots: ReadonlyArray<N>
}

/**
 * How one file reads its nodes, of type N, for sharing: a node's parts, none for a leaf, a node no reference stands in
 * for and no slot holds; a leaf's JSON form, which it is written as; a node written as JSON with `slots` in its slots,
 * in the order its parts gave them, each slot's JSON form; and the reference to a node written as `node` at index `at`
 * of the file's table. A file whose nodes are its JSON value's reads them as Json (`asJson`); one that builds a typed
 * tree reads its own, so no node is read back out of the JSON it is written as.
 */
export interface SharingFormat<N> {
	readonly parts: (node: N) => Parts<N> | undefined
	readonly leaf: (node: N) => Json
	readonly rebuild: (node: N, slots: ReadonlyArray<Json>) => Json
	readonly reference: (node: Json, at: number) => Json
}

/**
 * The member a reference is (JSON Reference, as JSON Schema reads it): the one member of an object standing in for a
 * node written elsewhere, its value the pointer to where.
 */
export const referenceKey = "$ref"

/** A leaf of a file whose nodes are its JSON value's, as it is written: itself. */
export const asJson = (node: Json): Json => node

/** A table entry: a node written once, and the reference every other place it stood at holds. */
export interface SharedNode {
	readonly node: Json
	readonly reference: Json
}

/** The values shared (shareRepeated): each root as the file writes it, and the table its references index, in order. */
export interface SharedValues {
	readonly roots: ReadonlyArray<Json>
	readonly table: ReadonlyArray<SharedNode>
}

/** A distinct node: its first occurrence, and what stands in each of its slots. */
interface Distinct<N> {
	readonly node: N
	readonly children: ReadonlyArray<Child<N>>
}

/** What stands in a slot of a distinct node: a leaf, written as itself, or the distinct node of that id. */
type Child<N> =
	| { readonly kind: "leaf"; readonly slot: N }
	| { readonly kind: "node"; readonly id: number }

/**
 * The length of a JSON value's canonical text (core/canonical.ts writeCanonicalJson: JSON.stringify's spelling of each
 * scalar and key, no whitespace), each node `known` holds counted by its known length and each string's literal by the
 * length `literals` holds of it, measured once (`literalLength`).
 */
const canonicalLength = (
	json: Json,
	known: ReadonlyMap<object, number>,
	literals: Map<string, number>
): number => {
	if (typeof json !== "object") {
		return scalarLength(json, literals)
	}
	const counted = known.get(json)
	if (counted !== undefined) {
		return counted
	}
	if (isList(json)) {
		let length = 1 + Math.max(json.length, 1)
		for (const item of json) {
			length += canonicalLength(item, known, literals)
		}
		return length
	}
	const members = Object.entries(json)
	let length = 1 + Math.max(members.length, 1)
	for (const [key, member] of members) {
		length += literalLength(key, literals) + 1 + canonicalLength(member, known, literals)
	}
	return length
}

/** The length of a JSON scalar's text, JSON.stringify's: a string's literal (`literalLength`), a number's or a boolean's. */
const scalarLength = (json: string | number | boolean, literals: Map<string, number>): number =>
	typeof json === "string" ? literalLength(json, literals) : JSON.stringify(json).length

/** The length of a string's JSON literal, JSON.stringify's, measured once for each string `literals` is kept for. */
const literalLength = (text: string, literals: Map<string, number>): number => {
	const known = literals.get(text)
	if (known !== undefined) {
		return known
	}
	const length = JSON.stringify(text).length
	literals.set(text, length)
	return length
}

/**
 * `roots` with each repeated shape defined once (see the module's header), as `format` reads their nodes: each root as
 * the file writes it, a reference where the root itself is shared, and the table, each entry's node over the entries
 * before it.
 */
export const shareRepeated = <N>(
	roots: ReadonlyArray<N>,
	format: SharingFormat<N>
): SharedValues => {
	const ids = new Map<string, number>()
	const read = new Map<object, number | undefined>()
	const distinct: Array<Distinct<N>> = []
	const holders: Array<number> = []
	const idOf = (node: N): number | undefined => {
		if (typeof node !== "object" || node === null) {
			return undefined
		}
		const known = read.get(node)
		if (known !== undefined || read.has(node)) {
			return known
		}
		const parts = format.parts(node)
		if (parts === undefined) {
			read.set(node, undefined)
			return undefined
		}
		const children = parts.slots.map((slot): Child<N> => {
			const child = idOf(slot)
			return child === undefined ? { kind: "leaf", slot } : { kind: "node", id: child }
		})
		const slotKeys = children.map((child) =>
			child.kind === "leaf" ? JSON.stringify(format.leaf(child.slot)) : `#${child.id}`
		)
		const key = `${parts.frame}\u0000${slotKeys.join(",")}`
		let id = ids.get(key)
		if (id === undefined) {
			id = distinct.length
			ids.set(key, id)
			distinct.push({ node, children })
			holders.push(0)
			for (const child of children) {
				if (child.kind === "node") {
					holders[child.id] = defined(holders[child.id], "a child's holder count") + 1
				}
			}
		}
		read.set(node, id)
		return id
	}
	const rootIds = roots.map(idOf)
	for (const id of rootIds) {
		if (id !== undefined) {
			holders[id] = defined(holders[id], "a root's holder count") + 1
		}
	}
	const written: Array<Json> = []
	const references: Array<Json | undefined> = []
	const lengths = new Map<object, number>()
	/** Each string's literal length, measured once for the file (`literalLength`). */
	const literals = new Map<string, number>()
	const table: Array<SharedNode> = []
	const standing = (id: number): Json =>
		references[id] ?? defined(written[id], "a node written before its holder")
	for (const [id, { node, children }] of distinct.entries()) {
		const rebuilt = format.rebuild(
			node,
			children.map((child) =>
				child.kind === "leaf" ? format.leaf(child.slot) : standing(child.id)
			)
		)
		const length = canonicalLength(rebuilt, lengths, literals)
		let reference: Json | undefined
		if (defined(holders[id], "a node's holder count") > 1) {
			const candidate = format.reference(rebuilt, table.length)
			if (length > canonicalLength(candidate, lengths, literals)) {
				reference = candidate
				table.push({ node: rebuilt, reference: candidate })
			}
		}
		written.push(rebuilt)
		references.push(reference)
		if (typeof rebuilt === "object") {
			lengths.set(rebuilt, length)
		}
	}
	return {
		roots: roots.map((root, i) => {
			const id = rootIds[i]
			return id === undefined ? format.leaf(root) : standing(id)
		}),
		table
	}
}
