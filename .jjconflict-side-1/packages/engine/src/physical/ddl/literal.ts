import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	appendNonEmpty,
	isNonEmpty,
	lastNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray,
	sortNonEmpty
} from "@bjornpagen/grizzle-text/base/nonempty"
import type * as Result from "@bjornpagen/grizzle-text/base/result"
import type { ConstantDigest } from "#compiler/core/fingerprint.ts"
import { identifierOf, identity } from "#compiler/core/identity.ts"
import { type Comparator, compareStrings, thenBy } from "#compiler/core/order.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import {
	cellsDigestOf,
	cellsOfLiteral,
	type LiteralFault,
	payloadsDigestOf,
	payloadsOfLiteral
} from "#compiler/ir/cells.ts"
import type { RelationDesc } from "#compiler/ir/desc.ts"
import type { Installation } from "#compiler/physical/install/compile.ts"
import type { ObjectName, PackConstant, PackLayout } from "#compiler/sql/ast.ts"
import type { ClosedKey, ConstantFunctions } from "#compiler/sql/constants.ts"
import { looksLikeLiteralPack, printObjectName, readLiteralPack } from "#compiler/sql/print.ts"

/**
 * What `grizzle check` holds a migration's closed constant to (sql/print.ts writePack), its one reader of them: an
 * array's literal is trusted only when it decodes to the content its comment states and its function's name digests,
 * and holds the rows its comment counts.
 *
 * - `form`: a statement that begins as a literal pack's comment does but departs from the printed form;
 * - `layout`: a literal that is no array of its layout (ir/cells.ts LiteralFault): unbraced, a cells literal not the
 *   sentinel -1 then pairs, a payloads literal not -1 then each code followed by -1, an element not spelled as the host spells
 *   it, indexes out of strictly ascending order, an index not followed by its successor, an index past the cells or a
 *   payload code past the payload codes its comment states;
 * - `content`: a literal whose elements digest neither to the content its comment states nor to its function's name,
 *   edited after it was drafted, or a comment or name edited away from it: the function it creates, and each constant
 *   that reads it (PackReader), the closed relation whose own it is where the schema declares one, with the first cell
 *   where it and that constant's declared rows part and the key's handles there, in the canonical order of their
 *   relations' names, then cells: relations whose arrays are alike share the one function their contents name, so an
 *   edit of it names every one;
 * - `rows`: a comment whose row count is not the indexes or payload codes its literal holds, one per row.
 */
export type PackFault =
	| { readonly kind: "form" }
	| { readonly kind: "layout"; readonly function: string; readonly fault: LiteralFault }
	| {
			readonly kind: "content"
			readonly function: string
			readonly readers: NonEmptyReadonlyArray<PackReader>
	  }
	| {
			readonly kind: "rows"
			readonly function: string
			readonly stated: bigint
			readonly held: bigint
	  }

/**
 * Where an edited literal parts from the rows the installation's schema declares the constant that reads it:
 * `unplanned`, where the schema plans no function of its name, or a payloads literal no constant's cells pair with, so
 * no declared row stands to part from; `alike`, where its elements are the declared ones, its comment or its name the
 * edit; `past`, a payloads literal holding a code past every cell its constant declares; or `cell`, the first cell where
 * they part (Cell, a relation's with its key there).
 */
export type Parting<Cell> =
	| { readonly kind: "unplanned" }
	| { readonly kind: "alike" }
	| { readonly kind: "past" }
	| Cell

/** The first cell where a literal parts from its constant's declared rows. */
export interface CellApart {
	readonly kind: "cell"
	readonly cell: bigint
}

/**
 * The key of a relation's cell, each field's handle (keyAt), or `unblocked`, a cell of a dependent key that no owner's
 * block holds.
 */
export type KeyAt =
	| { readonly kind: "handles"; readonly handles: NonEmptyReadonlyArray<string> }
	| { readonly kind: "unblocked" }

/** A relation's first cell apart, with its key there. */
export interface KeyedCellApart extends CellApart {
	readonly key: KeyAt
}

/** Which of a dependent key's owner functions a constant is: its blocks' bases, or its `count`-th count. */
export type OwnerRole =
	| { readonly kind: "bases" }
	| { readonly kind: "count"; readonly count: number }

/**
 * A constant an edited literal's function is read as (PackFault `content`), with where the literal parts from its
 * declared rows (Parting):
 * - `relation`: a declared closed relation's own array, its key's handles at the cell;
 * - `owner`: one of a declared closed relation's dependent key's owner functions (OwnerRole);
 * - `unread`: a function no constant the installation's names read (a side's, or one the schema no longer plans);
 * - `unchecked`: any, where no installation is given to read it by.
 */
export type PackReader =
	| {
			readonly kind: "relation"
			readonly relation: string
			readonly parts: Parting<KeyedCellApart>
	  }
	| {
			readonly kind: "owner"
			readonly relation: string
			readonly owns: OwnerRole
			readonly parts: Parting<CellApart>
	  }
	| { readonly kind: "unread"; readonly parts: Parting<CellApart> }
	| { readonly kind: "unchecked" }

/** A literal read over its layout: its elements, an index or a payload code each, or the fault it is refused for. */
const elementsOf = (
	text: string,
	layout: PackLayout
): Result.Result<ReadonlyArray<bigint>, LiteralFault> =>
	layout.kind === "cells"
		? cellsOfLiteral(text, layout.cells)
		: payloadsOfLiteral(text, layout.points)

/** The digest a literal's elements state over its layout: its cells' or its payloads' (ir/cells.ts). */
const digestOf = (
	elements: ReadonlyArray<bigint>,
	layout: PackLayout
): ConstantDigest<"closed-constant"> =>
	layout.kind === "cells"
		? cellsDigestOf(layout.cells, elements)
		: payloadsDigestOf(layout.points, elements)

/**
 * The first cell where two cells literals, each its indexes ascending, part: the least index one holds and the other
 * does not; none where they agree.
 */
const firstCellApart = (a: ReadonlyArray<bigint>, b: ReadonlyArray<bigint>): bigint | undefined => {
	for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
		const x = a[i]
		const y = b[i]
		if (x === undefined || y === undefined) {
			return x ?? y
		}
		if (x !== y) {
			return x < y ? x : y
		}
	}
	return undefined
}

/** The first position where two payloads literals part, one holding a code the other does not or another; none alike. */
const firstPositionApart = (
	a: ReadonlyArray<bigint>,
	b: ReadonlyArray<bigint>
): number | undefined => {
	for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
		if (a[i] !== b[i]) {
			return i
		}
	}
	return undefined
}

/** The digits of `index` in the mixed-radix space of `radices`, the first most significant. */
const digitsOf = (radices: ReadonlyArray<bigint>, index: bigint): ReadonlyArray<bigint> => {
	const out: Array<bigint> = []
	let rest = index
	for (const radix of radices.toReversed()) {
		out.unshift(rest % radix)
		rest /= radix
	}
	return out
}

/**
 * The key codes of cell `cell` of the closed key `key`, its fields' codes in key order, read back as its readers index
 * it: a product's mixed radix, or a dependent sum's owner, the one whose block holds the cell by the bases and counts
 * its owner functions hold (`valuesOf`, each function's value at each owner index), then the block's mixed radix at
 * that owner's radices; none for a cell no block holds.
 */
const keyCodesAt = (
	key: ClosedKey,
	cell: bigint,
	valuesOf: (f: ConstantFunctions) => ReadonlyMap<bigint, bigint>
): ReadonlyArray<bigint> | undefined => {
	if (key.kind === "product") {
		return digitsOf(
			key.coordinates.map((c) => BigInt(c.radix)),
			cell
		)
	}
	const bases = valuesOf(key.bases)
	const counts = key.counts.map(valuesOf)
	const ownerRadices = key.owner.map((c) => BigInt(c.radix))
	const owners = ownerRadices.reduce((n, r) => n * r, 1n)
	/** An owner function's value at `owner`: it holds one at every owner of the prefix's product (OwnerFunction). */
	const at = (values: ReadonlyMap<bigint, bigint>, owner: bigint): bigint =>
		defined(values.get(owner), "an owner function's value at every owner")
	for (let owner = 0n; owner < owners; owner += 1n) {
		const radices = key.block.map((b) =>
			b.kind === "codes"
				? BigInt(b.radix)
				: at(defined(counts[b.count], "a block's count among its key's counts"), owner)
		)
		const block = radices.reduce((n, r) => n * r, 1n)
		const base = at(bases, owner)
		if (block > 0n && cell >= base && cell < base + block) {
			return [...digitsOf(ownerRadices, owner), ...digitsOf(radices, cell - base)]
		}
	}
	return undefined
}

/** The installation's literal packs, by their functions' printed names. */
const packsOf = (installation: Installation): ReadonlyMap<string, PackConstant> =>
	new Map(
		installation.statements.flatMap((s) =>
			s.kind === "packConstant" ? [[printObjectName(s.function), s] as const] : []
		)
	)

/**
 * A constant the installation's names read: its functions, the declared closed relation whose constant it is, and
 * whether it is the relation's own array, with the key its readers index its cells by, or one of its dependent key's
 * owner functions.
 */
interface NamedConstant {
	readonly functions: ConstantFunctions
	readonly desc: Extract<RelationDesc, { readonly kind: "closedRelation" }>
	readonly role: { readonly kind: "own"; readonly key: ClosedKey } | OwnerRole
}

/**
 * Every constant the installation's names read (NamedConstant): each closed relation's own, then its dependent key's
 * owner functions, its bases' and each count's.
 */
const namedConstants = (installation: Installation): ReadonlyArray<NamedConstant> =>
	Object.values(installation.owned.relations).flatMap((r): ReadonlyArray<NamedConstant> => {
		const desc = r.desc
		if (desc.kind !== "closedRelation") {
			return []
		}
		const c = installation.names.closed(desc.name)
		const own: NamedConstant = { functions: c.constant, desc, role: { kind: "own", key: c.key } }
		if (c.key.kind === "product") {
			return [own]
		}
		return [
			own,
			{ functions: c.key.bases, desc, role: { kind: "bases" } },
			...c.key.counts.map((functions, count): NamedConstant => ({
				functions,
				desc,
				role: { kind: "count", count }
			}))
		]
	})

/** Whether a constant reads the function `fn` as its cells' or its payloads'. */
const readsFunction = (functions: ConstantFunctions, fn: string): boolean =>
	printObjectName(functions.cells) === fn ||
	(functions.payloads.kind === "codes" && printObjectName(functions.payloads.function) === fn)

/**
 * The handles of `relation`'s key at `cell`, each field's handle by the installation's codes, its key codes read back
 * by the functions `packs` installs (keyCodesAt); none where no block holds the cell.
 */
const keyAt = (
	installation: Installation,
	packs: ReadonlyMap<string, PackConstant>,
	desc: NamedConstant["desc"],
	key: ClosedKey,
	cell: bigint
): KeyAt => {
	/** A pack the installation installs, of a function its names read. */
	const packOf = (fn: ObjectName): PackConstant =>
		defined(
			packs.get(printObjectName(fn)),
			"the installation's pack of every function its names read"
		)
	/** Each held index's payload code: every one's 0 where the payloads are one code, else its payloads' at its place. */
	const valuesOf = (f: ConstantFunctions): ReadonlyMap<bigint, bigint> => {
		const indexes = packOf(f.cells).elements
		switch (f.payloads.kind) {
			case "one":
				return new Map(indexes.map((index) => [index, 0n] as const))
			case "codes": {
				const payloads = packOf(f.payloads.function).elements
				return new Map(
					indexes.map(
						(index, i) =>
							[index, defined(payloads[i], "a payload code at each held index")] as const
					)
				)
			}
		}
	}
	const codes = keyCodesAt(key, cell, valuesOf)
	/** A closed id's handle by the installation's codes; a fin slot's index, which no roster names. */
	const handleOf = (field: string, code: bigint): string => {
		const type = defined(desc.fields[field], "a closed relation declares each of its key fields")
		if (type.kind !== "closedId") {
			return String(code)
		}
		const codec = defined(
			[...installation.names.codes.rosters.values()].find((held) => held.roster === type.roster),
			"the codebook holds every roster"
		)
		return defined(codec.names[Number(code)], "a key code below its roster's size")
	}
	return codes === undefined
		? { kind: "unblocked" }
		: {
				kind: "handles",
				handles: mapNonEmpty(desc.key, (field, i) =>
					handleOf(field, defined(codes[i], "a code of each key field"))
				)
			}
}

/** A reader's rank in the canonical order: a relation's own array's, then an owner function's, then the rest. */
const readerRank: { readonly [K in PackReader["kind"]]: number } = {
	relation: 0,
	owner: 1,
	unread: 2,
	unchecked: 3
}

/** A reader's relation, the empty name for a reader no relation names. */
const relationOf = (r: PackReader): string => {
	switch (r.kind) {
		case "relation":
		case "owner":
			return r.relation
		case "unread":
		case "unchecked":
			return ""
	}
}

/** An owner function's place among its relation's: its bases, then its counts in order; the rest none. */
const ownedPlace = (r: PackReader): number =>
	r.kind !== "owner" ? -1 : r.owns.kind === "bases" ? 0 : r.owns.count + 1

/** Where a reader parts, as an order: a cell by its index, before every reader that parts at none. */
const partingPlace = (r: PackReader): bigint => {
	if (r.kind === "unchecked" || r.parts.kind !== "cell") {
		return -1n
	}
	return r.parts.cell
}

/** Two places, a cell at 0 or past before none (-1). */
const comparePlaces = (x: bigint, y: bigint): number =>
	x === y ? 0 : x < 0n ? 1 : y < 0n ? -1 : x < y ? -1 : 1

/**
 * Two readers of an edited literal in the canonical order: by kind (readerRank), by the relation whose constant it is,
 * by name, by an owner function's place, then by the cell it parts at, a cell before none.
 */
const readerOrder: Comparator<PackReader> = thenBy(
	(a: PackReader, b: PackReader) => readerRank[a.kind] - readerRank[b.kind],
	thenBy(
		(a: PackReader, b: PackReader) => compareStrings(relationOf(a), relationOf(b)),
		thenBy(
			(a: PackReader, b: PackReader) => ownedPlace(a) - ownedPlace(b),
			(a: PackReader, b: PackReader) => comparePlaces(partingPlace(a), partingPlace(b))
		)
	)
)

/**
 * The readers of an edited literal of the function `fn`, `read` its elements (PackReader): each constant the
 * installation's names read `fn` as (namedConstants), at the first cell where the literal and its declared rows part, a
 * cells literal's first cell apart, a payloads literal's first position apart read as the cell the constant's own cells
 * hold there; or, where no constant the names read reads it, one unread reader, at a cells literal's first cell apart.
 * In the canonical order (`readerOrder`), each reader once: relations whose arrays are alike read the one function
 * their contents name, so an edit of it names every one.
 */
const readersOf = (
	against: PackAgainst,
	fn: string,
	read: ReadonlyArray<bigint>
): NonEmptyReadonlyArray<PackReader> => {
	if (against.kind === "stated") {
		return [{ kind: "unchecked" }]
	}
	const { installation } = against
	const packs = packsOf(installation)
	const planned = packs.get(fn)
	/** Where the literal parts from the rows of the constant whose cells are `cells`, a pack the names read or "unread". */
	const partingOf = (cells: PackConstant | "unread"): Parting<CellApart> => {
		if (planned === undefined) {
			return { kind: "unplanned" }
		}
		if (planned.layout.kind === "cells") {
			const cell = firstCellApart(planned.elements, read)
			return cell === undefined ? { kind: "alike" } : { kind: "cell", cell }
		}
		if (cells === "unread") {
			return { kind: "unplanned" }
		}
		const position = firstPositionApart(planned.elements, read)
		if (position === undefined) {
			return { kind: "alike" }
		}
		const cell = cells.elements[position]
		return cell === undefined ? { kind: "past" } : { kind: "cell", cell }
	}
	/** The reader of a constant the names read. */
	const readerOf = (c: NamedConstant): PackReader => {
		const parts = partingOf(
			defined(
				packs.get(printObjectName(c.functions.cells)),
				"the pack of every cells function the names read"
			)
		)
		switch (c.role.kind) {
			case "own": {
				const key = c.role.key
				return {
					kind: "relation",
					relation: c.desc.name,
					parts:
						parts.kind === "cell"
							? { ...parts, key: keyAt(installation, packs, c.desc, key, parts.cell) }
							: parts
				}
			}
			case "bases":
			case "count":
				return { kind: "owner", relation: c.desc.name, owns: c.role, parts }
		}
	}
	const named = namedConstants(installation).filter((c) => readsFunction(c.functions, fn))
	const [head, ...rest] = sortNonEmpty(
		isNonEmpty(named)
			? mapNonEmpty(named, readerOf)
			: [{ kind: "unread", parts: partingOf("unread") }],
		readerOrder
	)
	return rest.reduce<NonEmptyReadonlyArray<PackReader>>(
		(kept, r) => (readerOrder(lastNonEmpty(kept), r) === 0 ? kept : appendNonEmpty(kept, r)),
		[head]
	)
}

/** What a literal pack is held to (literalPackFault): the installation the schema drafts, or the digest and the row
 * count the pack states alone. */
export type PackAgainst =
	| { readonly kind: "installation"; readonly installation: Installation }
	| { readonly kind: "stated" }

/**
 * A migration statement's literal pack held to its content (PackFault): none for a statement that is no literal pack,
 * or for one whose literal digests to its stated content and to its function's name, the constant's identity as its
 * folder's layout spells it (`spelled`, deploy/ledger/ledger.ts internalNameAt), and holds its stated rows. A
 * changed literal digests to another name than the one it creates, so it is refused, with each constant that reads it
 * and the cell where it parts from the rows the installation's schema declares that constant, where an installation is
 * given and its schema still plans that function (`readersOf`).
 */
export const literalPackFault = (
	against: PackAgainst,
	statement: string,
	spelled: (constant: string) => string
): PackFault | undefined => {
	if (!looksLikeLiteralPack(statement)) {
		return undefined
	}
	const pack = readLiteralPack(statement)
	if (pack === undefined) {
		return { kind: "form" }
	}
	const read = elementsOf(pack.text, pack.layout)
	if (!read.ok) {
		return { kind: "layout", function: pack.function, fault: read.error }
	}
	const digest = digestOf(read.value, pack.layout)
	const named = quoteIdent(spelled(identifierOf(identity.closedConstant(digest))))
	if (digest === pack.digest && pack.function.endsWith(`.${named}`)) {
		const held = BigInt(read.value.length)
		return held === pack.rows
			? undefined
			: { kind: "rows", function: pack.function, stated: pack.rows, held }
	}
	return {
		kind: "content",
		function: pack.function,
		readers: readersOf(against, pack.function, read.value)
	}
}
