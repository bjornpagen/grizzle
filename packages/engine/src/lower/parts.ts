import { maxOf } from "@bjornpagen/grizzle-text/base/array"
import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import { nominal } from "#compiler/core/brand.ts"
import type { PlainQuery } from "#compiler/lower/delivery.ts"
import type {
	ArraysSource,
	Expr,
	Select,
	SelectBody,
	SetCore,
	ValuePlaceholder
} from "#compiler/sql/ast.ts"
import {
	call,
	cast,
	col,
	cteRef,
	lit,
	provedCore,
	target,
	targetAs,
	types,
	unionAll,
	windowOf
} from "#compiler/sql/build.ts"
import type { NameSupply } from "#compiler/sql/naming.ts"
import {
	type AstHooks,
	identityHooks,
	placeholderReadings,
	transformSelect
} from "#compiler/sql/transform.ts"

/**
 * One part of a statement whose rows are several relations' rows, each behind its tag, as the host reads it: `rows`,
 * its rows as its own query sends them, their first `width` cells after the tag; or `numbered`, an ordered query's, the
 * cell after those its row number in its query's order, by which the host puts its rows back in that order, since no
 * arm of a UNION ALL orders its rows. The host reads a part's cells by position, never by name.
 */
export interface TaggedPart {
	readonly kind: "rows" | "numbered"
	readonly width: number
}

/**
 * How the host divides a statement's rows into its parts: all of them its one part's, or each part's behind its tag,
 * the part's position (TaggedPart).
 */
export type PartDivision =
	| { readonly kind: "one" }
	| { readonly kind: "tagged"; readonly parts: NonEmptyReadonlyArray<TaggedPart> }

/** A part's query as the CTE it is inside its statement, the CTE's columns, and how the host reads its rows. */
export interface PartQuery {
	readonly query: PlainQuery
	readonly columns: ReadonlyArray<string>
	readonly shape: TaggedPart
}

/**
 * The executable query `executable` (lower/template.ts executableQueryFrom) as one part of a statement of tagged parts,
 * its names drawn from `supply`: each of its outermost targets named a generated column, since inside the statement
 * the query is a CTE's, whose columns the CTE names, and only a statement's outermost output carries public names;
 * and, for one that orders its rows, each row's number in that order after its cells. The number alone carries the
 * order: no arm of the statement's UNION ALL keeps its rows in any order, and the host puts a numbered part's rows back
 * in it by their numbers (TaggedPart `numbered`), so the part states its ORDER BY only where it chooses rows by it, a
 * LIMIT's or an OFFSET's, and a part of neither states none, where it sorted its rows a second time by what its window
 * sorted them by already.
 */
export const partQuery = (executable: PlainQuery, supply: NameSupply): PartQuery => {
	const named = executable.body.targets.map((t) => ({
		expr: t.expr,
		column: supply.column({ kind: "internal", purpose: "part column" })
	}))
	const query: PlainQuery = {
		...executable,
		body: { ...executable.body, targets: named.map((t) => targetAs(t.expr, t.column)) }
	}
	const columns = named.map((t) => t.column)
	const width = columns.length
	if (!isNonEmpty(query.orderBy)) {
		return { query, columns, shape: { kind: "rows", width } }
	}
	const number = supply.column({ kind: "internal", purpose: "part row number" })
	const chooses = query.limit.kind !== "all" || query.offset.kind !== "none"
	return {
		query: {
			...query,
			orderBy: chooses ? query.orderBy : [],
			body: {
				...query.body,
				targets: [
					...query.body.targets,
					targetAs(
						cast({ ...call("row_number", []), over: windowOf([], query.orderBy) }, types.text),
						number
					)
				]
			}
		},
		columns: [...columns, number],
		shape: { kind: "numbered", width }
	}
}

/**
 * The output name of a statement of tagged parts' tag column, and the prefix of each cell column's after it, which no
 * reader reads by name: the host reads a part's cells by position.
 *
 * @formatConstant the descriptive heading of a statement of tagged parts
 */
export const partTagColumn = "__part"

/** @formatConstant the descriptive heading of a statement of tagged parts */
export const partCellColumn = "__cell"

/** One part's rows as its statement's CTE holds them: the CTE's name and its columns, in order. */
export interface PartRows {
	readonly name: string
	readonly columns: ReadonlyArray<string>
}

/**
 * The body of a statement of tagged parts, and the cells every row carries after its tag: each part's rows behind its
 * tag, the text of the part's index, padded with empty texts to the widest part's columns. Every
 * column is a text, the tag's too, so a statement of tagged parts is itself a part's rows when it rides another
 * statement as one of its parts (write/program/single.ts), its tag one of that part's cells.
 *
 *   SELECT '0'::text, "r50"."c100", "r50"."c101", ''::text FROM "r50"
 *   UNION ALL SELECT '1'::text, "r60"."c110", "r60"."c111", "r60"."c112" FROM "r60"
 */
export const taggedParts = (
	parts: NonEmptyReadonlyArray<PartRows>
): { readonly body: SelectBody; readonly width: number } => {
	const width = maxOf(
		parts.map((p) => p.columns.length),
		0
	)
	const arms = mapNonEmpty(parts, (p, at): SetCore => {
		const padding: ReadonlyArray<Expr> = Array.from({ length: width - p.columns.length }, () =>
			lit.text("", types.text)
		)
		return provedCore(
			"keyed",
			[
				target(lit.text(String(at), types.text)),
				...p.columns.map((c) => target(col(p.name, c))),
				...padding.map((e) => target(e))
			],
			[cteRef(p.name)],
			[]
		)
	})
	return { body: unionAll("disjoint", arms), width }
}

/** A placeholder renumbered by `number`: its number $n is `number(n)`. */
export type Renumbering = (n: number) => number

/** `slot` renumbered by `number` (Renumbering). */
const renumberedSlot = <P extends ValuePlaceholder>(slot: P, number: Renumbering): P => ({
	...slot,
	number: number(slot.number)
})

/**
 * A relation input's arrays with each placeholder renumbered by `number`; a row's carried arrays hold none, each an
 * expression the transform's own expression hook renumbers.
 */
const renumberedArrays = (source: ArraysSource, number: Renumbering): ArraysSource => {
	switch (source.kind) {
		case "count":
			return { kind: "count", count: renumberedSlot(source.count, number) }
		case "columns":
			return {
				kind: "columns",
				columns: mapNonEmpty(source.columns, (c) => ({
					...c,
					array: renumberedSlot(c.array, number)
				})),
				ordinal: source.ordinal
			}
		case "carried":
		case "setting":
			return source
	}
}

/**
 * The hooks that renumber each placeholder by `number`, a value's `$n` and a relation input's array or count alike: the
 * one renumbering of placeholders (shiftedPart, ownNumbered, and the refusal pass, write/refusal/overlay.ts).
 */
export const renumberingHooks = (number: Renumbering): AstHooks => ({
	...identityHooks,
	replaceSource: (item) =>
		item.kind === "arrays" ? { ...item, source: renumberedArrays(item.source, number) } : undefined,
	expr: (e) => (e.kind === "param" ? { ...e, slot: renumberedSlot(e.slot, number) } : e)
})

/** `query` with each placeholder renumbered by `number` (renumberingHooks). */
const renumbered = (query: Select, number: Renumbering): Select =>
	transformSelect(query, renumberingHooks(number))

/**
 * A part's query and slots with each placeholder $n renumbered $n + offset: a part's placeholders number from $1, and
 * a statement of several parts numbers each part's past the earlier parts' (write/program/single.ts,
 * shapes/index.ts partedConservative).
 */
export const shiftedPart = <Slot extends ValuePlaceholder>(
	query: Select,
	params: ReadonlyArray<Slot>,
	offset: number
): { readonly query: Select; readonly params: ReadonlyArray<Slot> } => {
	if (offset === 0) {
		return { query, params }
	}
	const shift: Renumbering = (n) => n + offset
	return {
		query: renumbered(query, shift),
		params: params.map((slot) => renumberedSlot(slot, shift))
	}
}

declare const ownNumberedBrand: unique symbol

/** A query numbered as a statement of its own (ownNumbered), which only ownNumbered makes. */
export type OwnNumbered = Select & { readonly [ownNumberedBrand]: true }

const ownNumberedQuery = nominal<Select, OwnNumbered>()

/**
 * `query` numbered as a statement of its own: the placeholders it reads (placeholderReadings), in the order of their
 * numbers in the statement it is part of, numbered $1 on, none skipped, so it prints alone (sql/print.ts
 * printedStatement, whose placeholders $1 to its highest are each spelled). What a tagged part delivers as lowered is
 * (shapes/index.ts loweredTaggedPart): a part reads only some of its statement's placeholders, $2 and not $1 among them.
 */
export const ownNumbered = (query: Select): OwnNumbered => {
	const own = new Map(
		placeholderReadings(query)
			.map((p) => p.number)
			.toSorted((a, b) => a - b)
			.map((n, i) => [n, i + 1] as const)
	)
	return ownNumberedQuery(
		renumbered(query, (n) => defined(own.get(n), `placeholder $${n} is one the query reads`))
	)
}
