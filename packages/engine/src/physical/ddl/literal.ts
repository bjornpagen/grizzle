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
 * A constant an edited literal's function is read as (PackFault `content`): the declared closed relation whose own
 * array it is, none for a dependent key's owner function's, or for a function no constant the installation's names read
 * (a side's, or one the schema no longer plans); and the first cell where the literal and that constant's declared rows
 * part, with the key's handles there for a relation's, where the schema still plans the function and, for a payloads
 * literal, the constant's cells pair with it.
 */
export interface PackReader {
	readonly relation: string | undefined
	readonly differs:
		| { readonly cell: bigint; readonly key: ReadonlyArray<string> | undefined }
		| undefined
}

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
 * A constant the installation's names read: its functions, and the declared closed relation whose own it is, with the
 * key its readers index its cells by; none for a dependent key's owner function's, which no relation names.
 */
interface NamedConstant {
	readonly functions: ConstantFunctions
	readonly relation:
		| {
				readonly desc: Extract<RelationDesc, { readonly kind: "closedRelation" }>
				readonly key: ClosedKey
		  }
		| undefined
}

/**
 * Every constant the installation's names read (NamedConstant): each closed relation's, then its dependent key's owner
 * functions.
 */
const namedConstants = (installation: Installation): ReadonlyArray<NamedConstant> =>
	Object.values(installation.owned.relations).flatMap((r): ReadonlyArray<NamedConstant> => {
		const desc = r.desc
		if (desc.kind !== "closedRelation") {
			return []
		}
		const c = installation.names.closed(desc.name)
		const owners = c.key.kind === "product" ? [] : [c.key.bases, ...c.key.counts]
		return [
			{ functions: c.constant, relation: { desc, key: c.key } },
			...owners.map((functions) => ({ functions, relation: undefined }))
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
	relation: NonNullable<NamedConstant["relation"]>,
	cell: bigint
): ReadonlyArray<string> | undefined => {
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
	const codes = keyCodesAt(relation.key, cell, valuesOf)
	const { desc } = relation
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
		? undefined
		: desc.key.map((field, i) => handleOf(field, defined(codes[i], "a code of each key field")))
}

/**
 * Two readers of an edited literal in the canonical order: by the relation whose own its constant is, by name, the
 * reader no relation names after every relation's, then by the cell it parts at, a cell before none.
 */
const readerOrder: Comparator<PackReader> = thenBy(
	(a: PackReader, b: PackReader) =>
		a.relation === b.relation
			? 0
			: a.relation === undefined
				? 1
				: b.relation === undefined
					? -1
					: compareStrings(a.relation, b.relation),
	(a: PackReader, b: PackReader) => {
		const x = a.differs?.cell
		const y = b.differs?.cell
		return x === y ? 0 : x === undefined ? 1 : y === undefined ? -1 : x < y ? -1 : 1
	}
)

/**
 * The readers of an edited literal of the function `fn`, `read` its elements (PackReader): each constant the
 * installation's names read `fn` as (namedConstants), at the first cell where the literal and its declared rows part, a
 * cells literal's first cell apart, a payloads literal's first position apart read as the cell the constant's own cells
 * hold there; or, where no constant the names read reads it, one reader no relation names, at a cells literal's first
 * cell apart. In the canonical order (`readerOrder`), each reader once: relations whose arrays are alike read the one
 * function their contents name, so an edit of it names every one.
 */
const readersOf = (
	installation: Installation | undefined,
	fn: string,
	read: ReadonlyArray<bigint>
): NonEmptyReadonlyArray<PackReader> => {
	if (installation === undefined) {
		return [{ relation: undefined, differs: undefined }]
	}
	const packs = packsOf(installation)
	const planned = packs.get(fn)
	const expected = planned?.elements
	/** The cell where the literal parts from the rows of a constant whose cells are `cells`, none for no constant. */
	const cellOf = (cells: ConstantFunctions["cells"] | undefined): bigint | undefined => {
		if (planned === undefined || expected === undefined) {
			return undefined
		}
		if (planned.layout.kind === "cells") {
			return firstCellApart(expected, read)
		}
		const position = firstPositionApart(expected, read)
		const paired = cells === undefined ? undefined : packs.get(printObjectName(cells))
		const indexes = paired?.elements
		return position === undefined || indexes === undefined ? undefined : indexes[position]
	}
	/** The reader of a constant of `relation`'s, none for one no relation names, whose cells are `cells`. */
	const readerOf = (
		relation: NamedConstant["relation"],
		cells: ConstantFunctions["cells"] | undefined
	): PackReader => {
		const cell = cellOf(cells)
		return {
			relation: relation?.desc.name,
			differs:
				cell === undefined
					? undefined
					: {
							cell,
							key: relation === undefined ? undefined : keyAt(installation, packs, relation, cell)
						}
		}
	}
	const named = namedConstants(installation).filter((c) => readsFunction(c.functions, fn))
	const [head, ...rest] = sortNonEmpty(
		isNonEmpty(named)
			? mapNonEmpty(named, (c) => readerOf(c.relation, c.functions.cells))
			: [readerOf(undefined, undefined)],
		readerOrder
	)
	return rest.reduce<NonEmptyReadonlyArray<PackReader>>(
		(kept, r) => (readerOrder(lastNonEmpty(kept), r) === 0 ? kept : appendNonEmpty(kept, r)),
		[head]
	)
}

/**
 * A migration statement's literal pack held to its content (PackFault): none for a statement that is no literal pack,
 * or for one whose literal digests to its stated content and to its function's name and holds its stated rows. A
 * changed literal digests to another name than the one it creates, so it is refused, with each constant that reads it
 * and the cell where it parts from the rows the installation's schema declares that constant, where an installation is
 * given and its schema still plans that function (`readersOf`).
 */
export const literalPackFault = (
	installation: Installation | undefined,
	statement: string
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
	const named = quoteIdent(identifierOf(identity.closedConstant(digest)))
	if (digest === pack.digest && pack.function.endsWith(`.${named}`)) {
		const held = BigInt(read.value.length)
		return held === pack.rows
			? undefined
			: { kind: "rows", function: pack.function, stated: pack.rows, held }
	}
	return {
		kind: "content",
		function: pack.function,
		readers: readersOf(installation, pack.function, read.value)
	}
}
