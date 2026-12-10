/** What the properties of literal.test.ts read: its spaces, models and helpers. */

import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { assert, defined } from "@bjornpagen/testing/assert"
import { array, boolean, element, type Gen, int, subarray, weighted } from "@bjornpagen/testing/gen"
import { bigint } from "@bjornpagen/testing/values"
import { regex } from "arkregex"
import { Array as Arr, Option, Order, Predicate, Record as Rec, String as Str } from "effect"
import type { Constant, Entry, LiteralFault } from "#compiler/ir/cells.ts"
import type { ExprDesc, LiteralDesc } from "#compiler/ir/desc.ts"
import type { PackReader } from "#compiler/physical/ddl/literal.ts"
import { closedId, natural, slot } from "#compiler/public/fields.ts"
import { closed, schema, slots } from "#compiler/public/schema.ts"
import { admitClosedRelation, closedBuilder, relationDescOf } from "#compiler/schema/relation.ts"
import type { PackLayout } from "#compiler/sql/ast.ts"
import type { Token } from "#compiler/sql/lexer.ts"
import { lex } from "#compiler/sql/lexer.ts"
import type { RelationName } from "#compiler/types/schema/relation.ts"
import {
	check,
	contained,
	counted,
	eq,
	f,
	field,
	fin as finDesc,
	fold,
	on,
	relation,
	type SchemaDesc
} from "#test/support/fixtures/ir/desc.ts"

/** Hex digits as grizzle writes them: 0-9 and A-F, none lowercase. */
const hexDigits = regex("^[0-9A-F]*$")

/** Every point of the space whose coordinates hold `sizes` codes each, first coordinate most significant. */
export const odometer = (sizes: ReadonlyArray<number>): ReadonlyArray<ReadonlyArray<number>> => {
	const origin: ReadonlyArray<ReadonlyArray<number>> = [[]]
	return Arr.reduce(sizes, origin, (prefixes, size) =>
		Arr.flatMap(prefixes, (prefix) =>
			Array.from({ length: size }, (_, digit) => [...prefix, digit])
		)
	)
}

/** The handle of code `code` in every roster these suites declare. */
const handleOf = (code: number): string => `h${code}`

/** A roster of `size` codes, h0 to h<size - 1>. */
const handlesOf = (size: number): NonEmptyReadonlyArray<string> => [
	handleOf(0),
	...Array.from({ length: size - 1 }, (_, code) => handleOf(code + 1))
]

/** An array's literal as the oracle reads it: its elements, or the fault a reader refuses it for. */
type OracleRead =
	| { readonly kind: "elements"; readonly elements: ReadonlyArray<bigint> }
	| { readonly kind: "fault"; readonly fault: LiteralFault }

/** An element of a literal as grizzle spells an index or a code: decimal digits, no sign, no leading 0. */
const canonicalCode = regex("^(0|[1-9][0-9]*)$")

/**
 * A literal read over its layout by the oracle, element by element: refused where it is unbraced, a cells literal not
 * led by the sentinel -1 or of an odd count of elements past it, or a payloads literal of an even count of elements
 * (`array`); then at the first element past any sentinel that is no canonical numeral where a cells literal's element
 * or a payloads literal's even entry stands, or no -1 at a payloads literal's odd entry (`element`), an index no
 * greater than the index before (`order`) or at or past the cells (`cell`), an element after an index other than its
 * successor (`successor`), or a payload code at or past the payload codes (`code`); otherwise its indexes, or its
 * payload codes.
 */
export const oracleRead = (text: string, layout: PackLayout): OracleRead => {
	if (!Str.startsWith("{")(text) || !Str.endsWith("}")(text) || text.length < 2) {
		return { kind: "fault", fault: { kind: "array" } }
	}
	const all = text === "{}" ? [] : Str.split(",")(Str.slice(1, -1)(text))
	if (layout.kind === "cells" && (all[0] !== "-1" || all.length % 2 === 0)) {
		return { kind: "fault", fault: { kind: "array" } }
	}
	if (layout.kind === "payloads" && all.length % 2 === 0) {
		return { kind: "fault", fault: { kind: "array" } }
	}
	const elements = layout.kind === "cells" ? Arr.drop(all, 1) : all
	const read: Array<bigint> = []
	for (const [i, element] of elements.entries()) {
		const at = i + 1
		if (layout.kind === "payloads" && at % 2 === 1) {
			if (element !== "-1") {
				return { kind: "fault", fault: { kind: "element", at } }
			}
			continue
		}
		if (!canonicalCode.test(element)) {
			return { kind: "fault", fault: { kind: "element", at } }
		}
		const value = BigInt(element)
		if (layout.kind === "cells" && at % 2 === 0) {
			if (value !== (read.at(-1) ?? -2n) + 1n) {
				return { kind: "fault", fault: { kind: "successor", at } }
			}
			continue
		}
		if (layout.kind === "cells" && value <= (read.at(-1) ?? -1n)) {
			return { kind: "fault", fault: { kind: "order", at } }
		}
		if (layout.kind === "cells" && value >= layout.cells) {
			return { kind: "fault", fault: { kind: "cell", at, cell: value } }
		}
		if (layout.kind === "payloads" && value >= layout.points) {
			return { kind: "fault", fault: { kind: "code", at, code: value } }
		}
		read.push(value)
	}
	return { kind: "elements", elements: read }
}

/** The least index of two cells literals' elements one holds and the other does not; none where they agree. */
export const firstCellApart = (
	a: ReadonlyArray<bigint>,
	b: ReadonlyArray<bigint>
): bigint | undefined => {
	const inA = new Set(a)
	const inB = new Set(b)
	return Arr.reduce(
		Arr.filter([...a, ...b], (x) => !inA.has(x) || !inB.has(x)),
		undefined,
		(least: bigint | undefined, x) => (least === undefined || x < least ? x : least)
	)
}

/** The first place two payloads literals' elements part, one holding none or another there; none where they agree. */
export const firstPlaceApart = (
	a: ReadonlyArray<bigint>,
	b: ReadonlyArray<bigint>
): number | undefined =>
	Option.getOrUndefined(
		Arr.findFirstIndex(
			Array.from({ length: Math.max(a.length, b.length) }, (_, i) => i),
			(i) => a[i] !== b[i]
		)
	)

/** A reader's kind as the canonical order ranks it: a relation's own, an owner function, then the rest. */
const rankOf = (r: PackReader): number =>
	r.kind === "relation" ? 0 : r.kind === "owner" ? 1 : r.kind === "unread" ? 2 : 3

/** Two readers by kind, then relation by name, an owner function by its place (bases, then counts), then by cell. */
const readerOrder: Order.Order<PackReader> = Order.combine(
	Order.mapInput(Order.Number, rankOf),
	Order.combine(
		Order.mapInput(Order.String, (r: PackReader) =>
			r.kind === "relation" || r.kind === "owner" ? r.relation : ""
		),
		Order.combine(
			Order.mapInput(Order.Number, (r: PackReader) =>
				r.kind === "owner" ? (r.owns.kind === "bases" ? 0 : r.owns.count + 1) : -1
			),
			Order.combine(
				Order.mapInput(
					Order.Boolean,
					(r: PackReader) => r.kind === "unchecked" || r.parts.kind !== "cell"
				),
				Order.mapInput(Order.BigInt, (r: PackReader) =>
					r.kind !== "unchecked" && r.parts.kind === "cell" ? r.parts.cell : 0n
				)
			)
		)
	)
)

/** The readers an edit names, in the canonical order (`readerOrder`), each relation and cell once. */
export const canonicalReaders = (
	readers: NonEmptyReadonlyArray<PackReader>
): NonEmptyReadonlyArray<PackReader> =>
	Arr.dedupeWith(Arr.sort(readers, readerOrder), (a, b) => readerOrder(a, b) === 0)

/** An edit of a literal: the edited text, and what the edit did, in words. */
export interface Edit {
	readonly text: string
	readonly what: string
}

/**
 * Every edit of a literal a reader must refuse: each element one up and one down, dropped, written twice and written with
 * a leading 0, a payloads literal's -1 written as a code, a cells literal's index moved one up and one down with its
 * successor, an element past every other added, an index and its successor past every other added or a payload past
 * every cell, and a cells literal's sentinel dropped.
 */
export const editsOf = (text: string, layout: PackLayout): ReadonlyArray<Edit> => {
	const all = text === "{}" ? [] : Str.split(",")(Str.slice(1, -1)(text))
	const lead = layout.kind === "cells" ? Arr.take(all, 1) : []
	const elements = Arr.drop(all, lead.length)
	const literal = (es: ReadonlyArray<string>): string => `{${Arr.join([...lead, ...es], ",")}}`
	const replaced = (at: number, element: ReadonlyArray<string>): string =>
		literal([...elements.slice(0, at), ...element, ...elements.slice(at + 1)])
	const last = Arr.reduce(elements, -1n, (most, e) => (BigInt(e) > most ? BigInt(e) : most))
	return [
		...Arr.flatMap(elements, (element, at) => {
			const reshaped = [
				{ text: replaced(at, []), what: `entry ${at + 1} dropped` },
				{ text: replaced(at, [element, element]), what: `entry ${at + 1} written twice` }
			]
			if (element === "-1") {
				return [
					{ text: replaced(at, ["0"]), what: `entry ${at + 1}, a -1, written as a code` },
					...reshaped
				]
			}
			const value = BigInt(element)
			return [
				{ text: replaced(at, [(value + 1n).toString()]), what: `entry ${at + 1} one up` },
				...(value > 0n
					? [{ text: replaced(at, [(value - 1n).toString()]), what: `entry ${at + 1} one down` }]
					: []),
				...reshaped,
				{ text: replaced(at, [`0${element}`]), what: `entry ${at + 1} with a leading 0` }
			]
		}),
		...(layout.kind === "cells"
			? Arr.flatMap(elements, (element, at) => {
					if (at % 2 === 1) {
						return []
					}
					const index = BigInt(element)
					const moved = (to: bigint): Edit => ({
						text: literal([
							...elements.slice(0, at),
							to.toString(),
							(to + 1n).toString(),
							...elements.slice(at + 2)
						]),
						what: `entry ${at + 1}, an index, moved with its successor to ${to}`
					})
					return [moved(index + 1n), ...(index > 0n ? [moved(index - 1n)] : [])]
				})
			: []),
		{
			text: literal([...elements, (last + 1n).toString()]),
			what: "an element past every other added"
		},
		{
			text: literal([
				...elements,
				...(layout.kind === "cells"
					? [(last + 1n).toString(), (last + 2n).toString()]
					: ["0", "-1"])
			]),
			what:
				layout.kind === "cells"
					? "an index past every other added"
					: "a payload past every cell added"
		},
		...(layout.kind === "cells"
			? [{ text: `{${Arr.join(elements, ",")}}`, what: "the sentinel dropped" }]
			: [])
	]
}

/** A printed pack with its literal replaced by `text`. */
export const restated = (printed: string, from: string, text: string): string =>
	Str.replace(`'${from}'::`, `'${text}'::`)(printed)

type Payload = "no payload" | "a closed-id payload" | "an open payload"

export type DraftFeature =
	| Payload
	| "a padded set"
	| "a whole-digit set"
	| "a constant of payload codes"
	| "a constant of no row"
	| "a containment's side"
	| "an or fold"
	| "a set literal of no handle"

export interface Draft {
	/** Each roster's codes, R0 first. */
	readonly sizes: NonEmptyReadonlyArray<number>
	/** The roster of each key field of the closed relation C, in key order. */
	readonly key: NonEmptyReadonlyArray<number>
	readonly payload: Payload
	/** The roster of C's closed-id payload. */
	readonly payloadRoster: number
	/** C holds the key at index i when i mod 3 is below this. */
	readonly density: number
	/** The roster T's sets are over, and the codes of the set its row check holds them apart from. */
	readonly setRoster: number
	readonly literal: ReadonlyArray<number>
	readonly contained: boolean
	/** Whether the schema folds members' sets into their owner's, over which roster. */
	readonly fold: boolean
	readonly foldRoster: number
}

export const schemas: Gen<Draft> = (s) => {
	const sizes: NonEmptyReadonlyArray<number> = [
		s.draw(int(1, 9)),
		...s.draw(array(int(1, 9), { min: 0, max: 2 }))
	]
	const roster = int(0, sizes.length - 1)
	const setRoster = s.draw(roster)
	return {
		sizes,
		key: [s.draw(roster), ...(s.draw(boolean) ? [s.draw(roster)] : [])],
		payload: s.draw(element<Payload>(["no payload", "a closed-id payload", "an open payload"])),
		payloadRoster: s.draw(roster),
		density: s.draw(int(0, 3)),
		setRoster,
		literal: s.draw(subarray(Array.from({ length: defined(sizes[setRoster]) }, (_, code) => code))),
		contained: s.draw(boolean),
		fold: s.draw(boolean),
		foldRoster: s.draw(roster)
	}
}

/** Roster i's name. */
export const rosterName = (i: number): string => `R${i}`

/** A set over roster i, as a field's description. */
const setOver = (i: number) => ({ kind: "bit", roster: rosterName(i) }) as const

/** A set's or a value's literal, its type taken from the term it meets. */
const literalOfDesc = (value: LiteralDesc): ExprDesc => ({
	kind: "literal",
	value
})

/** A scalar operation's description. */
const computed = (
	fn: "union" | "intersection" | "difference" | "disjoint" | "singleton",
	args: ReadonlyArray<ExprDesc>
): ExprDesc => ({ kind: "compute", fn, args })

/** The schema a draw declares. */
export const schemaOf = (d: Draft): SchemaDesc => {
	const rosters = Arr.map(d.sizes, (size, i) =>
		closedBuilder(rosterName(i), handlesOf(size), "ordered", [])
	)
	const rosterAt = (i: number) => defined(rosters[i], "a drawn roster")
	const sizeAt = (i: number): number => defined(d.sizes[i], "a drawn roster's size")
	const keyNames = Arr.map(d.key, (_, j) => `k${j}`)
	const keySizes = Arr.map(d.key, sizeAt)
	const payloadField =
		d.payload === "a closed-id payload"
			? { p: closedId(rosterAt(d.payloadRoster)) }
			: d.payload === "an open payload"
				? { p: natural }
				: {}
	const rows = Arr.flatMap(odometer(keySizes), (digits, index) =>
		index % 3 < d.density
			? [
					{
						...Rec.fromEntries(Arr.map(digits, (digit, j) => [`k${j}`, handleOf(digit)] as const)),
						...(d.payload === "a closed-id payload"
							? { p: handleOf(index % sizeAt(d.payloadRoster)) }
							: d.payload === "an open payload"
								? { p: BigInt(index % 3) }
								: {})
					}
				]
			: []
	)
	const C = admitClosedRelation(
		"C",
		{
			...Rec.fromEntries(Arr.map(d.key, (r, j) => [`k${j}`, closedId(rosterAt(r))] as const)),
			...payloadField
		},
		keyNames,
		rows,
		[]
	).desc
	const sets = setOver(d.setRoster)
	const T = relation(
		"T",
		{
			id: f.id,
			a: sets,
			b: sets,
			u: f.generated(sets, computed("union", [field("a"), field("b")])),
			i: f.generated(sets, computed("intersection", [field("a"), field("b")])),
			d: f.generated(sets, computed("difference", [field("a"), field("b")])),
			one: f.generated(setOver(d.key[0]), computed("singleton", [field("kk0")])),
			...Rec.fromEntries(Arr.map(d.key, (r, j) => [`kk${j}`, f.closedId(rosterName(r))] as const))
		},
		["id"]
	)
	const folded = setOver(d.foldRoster)
	return {
		name: "Hex",
		relations: [
			...Arr.map(rosters, (r, i) => relationDescOf(r, rosterName(i))),
			C,
			T,
			...(d.fold
				? [
						relation(
							"Owner",
							{ id: f.id, n: f.drawn, seen: f.accumulated(folded, { handles: [] }) },
							["id"]
						),
						relation("Member", { id: f.id, owner: f.id, tags: folded }, ["id"])
					]
				: [])
		],
		statements: [
			check(
				"Apart",
				"T",
				eq(
					computed("disjoint", [
						field("a"),
						literalOfDesc({ handles: Arr.map(d.literal, handleOf) })
					]),
					literalOfDesc(true)
				)
			),
			...(d.contained
				? [
						contained(
							on(
								"T",
								Arr.map(d.key, (_, j) => `kk${j}`)
							),
							on("C", keyNames)
						)
					]
				: []),
			...(d.fold
				? [
						counted(on("Member", ["owner"]), finDesc("Owner", "n")),
						fold(
							finDesc("Owner", "n"),
							"or",
							on("Member", ["owner", "tags"]),
							on("Owner", ["id", "seen"])
						)
					]
				: [])
		],
		bases: []
	}
}

/** Every token of a migration file, a dollar-quoted body's own tokens in its place. */
const tokensOf = (text: string): ReadonlyArray<Token> => {
	const lexed = lex(text)
	assert.equal(lexed.error, undefined, "a migration file lexes whole")
	return Arr.flatMap(lexed.tokens, (t) => (t.kind === "dollar" ? tokensOf(t.body) : [t]))
}

/**
 * The type a cast at `i`, the `::` token, names, and the index past it: a bit type (bit or bit varying, or a bits
 * domain among `domains`) or another.
 */
const castAt = (
	tokens: ReadonlyArray<Token>,
	i: number,
	domains: ReadonlySet<string>
): { readonly bits: boolean; readonly end: number } => {
	const first = tokens[i + 1]
	if (first?.kind === "word") {
		const bitWord = first.upper === "BIT"
		const after = tokens[i + 2]
		const varying = after?.kind === "word" && bitWord
		const sized = after?.kind === "punct" && after.text === "("
		return { bits: bitWord, end: i + (varying ? 3 : sized ? 5 : 2) }
	}
	const schemaDot = tokens[i + 2]
	const named = schemaDot?.kind === "punct" && schemaDot.text === "." ? tokens[i + 3] : first
	const end = named === first ? i + 2 : i + 4
	return { bits: named?.kind === "quotedIdent" && domains.has(named.text), end }
}

/** What a file's text breaks of the one spelling: each violation in words, none for a file that keeps it. */
export const fileViolations = (
	text: string,
	domains: ReadonlySet<string>
): ReadonlyArray<string> => {
	const tokens = tokensOf(text)
	const isConcat = (t: Token | undefined): boolean => t?.kind === "operator" && t.text === "||"
	return Arr.flatMap(tokens, (t, i): ReadonlyArray<string> => {
		if (t.kind === "word" && t.upper === "STRING_AGG") {
			return ["string_agg"]
		}
		if (t.kind === "quotedIdent" && t.text === "string_agg") {
			return ["string_agg"]
		}
		if (t.kind !== "string") {
			return []
		}
		const next = tokens[i + 1]
		const cast =
			next?.kind === "punct" && next.text === "::" ? castAt(tokens, i + 1, domains) : undefined
		if (t.prefix === "B") {
			return [`a binary bit string B'${t.text}'`]
		}
		if (t.prefix === "X") {
			return [
				...(hexDigits.test(t.text) ? [] : [`the X'' at ${t.start} is no run of hex digits`]),
				...(cast === undefined ? [`X'${t.text}' uncast`] : []),
				...(isConcat(tokens[i - 1]) || (cast !== undefined && isConcat(tokens[cast.end]))
					? [`X'${t.text}' joined by ||`]
					: [])
			]
		}
		return t.prefix === undefined && cast?.bits === true
			? [`the text '${t.text}' cast to a bit type`]
			: []
	})
}

/** Every node of a value, objects and arrays walked through. */
const nodesOf = (value: unknown): ReadonlyArray<{ readonly [x: PropertyKey]: unknown }> =>
	Arr.isArray(value)
		? Arr.flatMap(value, nodesOf)
		: Predicate.isObject(value)
			? [value, ...Arr.flatMap(Rec.values(value), nodesOf)]
			: []

/** A node's string property, none where it holds another. */
const textAt = (node: { readonly [x: PropertyKey]: unknown }, key: string): string | undefined => {
	const value = node[key]
	return typeof value === "string" ? value : undefined
}

/** A node's object property, none where it holds another. */
const objectAt = (
	node: { readonly [x: PropertyKey]: unknown },
	key: string
): { readonly [x: PropertyKey]: unknown } | undefined => {
	const value = node[key]
	return Predicate.isObject(value) ? value : undefined
}

/**
 * What the snapshot's statements break of the one spelling, read off its AST: a text literal of a bit type, a bit
 * literal off hex digits or, typed by a bits domain, not of its width, a bits domain of another width, a live
 * constant (`lives`, by its function's name) other than its roster's live codes, any other bit constant (a closed
 * relation's completions, physical/ddl/constants.ts createOf `bits`) other than one hex literal, and a pack, as the
 * compile or the record holds it (RecordedPack), whose literal the oracle refuses over its cells and payload codes, or
 * counts other rows than it holds.
 */
export const snapshotViolations = (
	snapshot: unknown,
	widths: ReadonlyMap<string, number>,
	lives: ReadonlyMap<string, string>
): ReadonlyArray<string> =>
	Arr.flatMap(nodesOf(snapshot), (node): ReadonlyArray<string> => {
		const kind = textAt(node, "kind")
		const type = objectAt(node, "type") ?? objectAt(node, "base") ?? objectAt(node, "returns")
		const typeName = type === undefined ? undefined : textAt(type, "name")
		const bitTyped =
			typeName === "bit" ||
			typeName === "bit varying" ||
			(typeName !== undefined && widths.has(typeName))
		if (kind === "literal") {
			const value = objectAt(node, "value")
			const valueKind = value === undefined ? undefined : textAt(value, "kind")
			const hex = value === undefined ? undefined : textAt(value, "hex")
			if (valueKind === "text" && bitTyped) {
				return [`a text literal of ${typeName}`]
			}
			if (valueKind !== "bits") {
				return []
			}
			const width = typeName === undefined ? undefined : widths.get(typeName)
			return [
				...(hex !== undefined && hexDigits.test(hex) ? [] : ["a bit literal off hex digits"]),
				...(width !== undefined && (hex ?? "").length * 4 !== width
					? [`a set literal of ${hex ?? ""} at bit(${width})`]
					: [])
			]
		}
		if (kind === "createDomain" && type !== undefined && typeName === "bit") {
			const name = textAt(objectAt(node, "name") ?? {}, "name") ?? ""
			const width = widths.get(name)
			return width === undefined || type["length"] !== width
				? [`the bits domain ${name} over bit(${String(type["length"])})`]
				: []
		}
		if (kind === "createConstant" && typeName === "bit varying") {
			const name = textAt(objectAt(node, "name") ?? {}, "name") ?? ""
			const body = objectAt(node, "body")
			const value = body === undefined ? undefined : objectAt(body, "value")
			const hex = value === undefined ? undefined : textAt(value, "hex")
			const live = lives.get(name)
			if (live !== undefined) {
				return hex === live ? [] : [`the live constant ${name} other than its live codes`]
			}
			return hex !== undefined && hexDigits.test(hex)
				? []
				: [`the bit constant ${name} other than one hex literal`]
		}
		if (kind === "packConstant" || kind === "recordedPack") {
			const text = textAt(node, "text") ?? ""
			const layout = objectAt(node, "layout")
			const rows = node["rows"]
			const cells = layout?.["cells"]
			const points = layout?.["points"]
			const read: PackLayout | undefined =
				textAt(layout ?? {}, "kind") === "cells" && typeof cells === "bigint"
					? { kind: "cells", cells }
					: textAt(layout ?? {}, "kind") === "payloads" && typeof points === "bigint"
						? { kind: "payloads", points }
						: undefined
			if (read === undefined || typeof rows !== "number") {
				return ["a pack of no layout"]
			}
			const held = oracleRead(text, read)
			return held.kind === "fault"
				? [`a pack whose literal ${text} the oracle refuses: ${held.fault.kind}`]
				: held.elements.length === rows
					? []
					: [`a pack counting ${rows} rows where it holds ${held.elements.length}`]
		}
		return []
	})

export type LiteralFeature =
	| "a set"
	| "a function"
	| "a payload space at the most codes"
	| "a literal of no code"
	| "no cell held"
	| "every cell held"
	| "an edit out of order or range"
	| "an edit of another constant"

/** A drawn constant: its cells, its payload codes, and each cell's payload code where it holds one. */
export interface CodeString {
	readonly cells: number
	readonly points: bigint
	readonly held: ReadonlyArray<bigint | undefined>
}

/** The most payload codes a constant holds (physical/ddl/constants.ts payloadMaxCodes), the oracle's count. */
export const mostPoints = 2n ** 63n

export const strings: Gen<CodeString> = (s) => {
	const cells = s.draw(int(0, 40))
	const points = s.draw(
		weighted([
			[2, element([1n])],
			[5, bigint(2n, 9n)],
			[1, element([mostPoints - 1n, mostPoints])]
		])
	)
	const density = s.draw(int(0, 4))
	const payload = bigint(0n, points - 1n)
	return {
		cells,
		points,
		held: Array.from({ length: cells }, () =>
			s.draw(int(1, 4)) <= density ? s.draw(payload) : undefined
		)
	}
}

/** The constant a draw states. */
export const codeConstantOf = (d: CodeString): Constant => ({
	cells: BigInt(d.cells),
	points: d.points,
	entries: Arr.flatMap(d.held, (payload, index): ReadonlyArray<Entry> =>
		payload === undefined ? [] : [{ index: BigInt(index), payload }]
	)
})

const Version = closed.ordered("Version", ["v0", "v1"])

const Kind = closed.ordered("Kind", ["k0", "k1"])

const Position = closed.ordered("Position", ["p0", "p1", "p2"])

const Mark = closed.ordered("Mark", ["m0", "m1", "m2"])

type Shape = "a set" | "a function" | "a dependent key"

export type InstalledFeature =
	| Shape
	| "an edit out of order or range"
	| "an edit of another constant"
	| "an owner function"
	| "an array two relations read"

/** The owners of the dependent key, version-major. */
const owners = [
	["v0", "k0"],
	["v0", "k1"],
	["v1", "k0"],
	["v1", "k1"]
] as const

/**
 * A draw: the relation's shape, each owner's count where the key is dependent, which points it holds, and whether a
 * second relation, D, declares C's fields, key and rows under its own name, so the two read one array each.
 */
export interface InstalledDraw {
	readonly shape: Shape
	readonly counts: ReadonlyArray<number>
	readonly held: ReadonlyArray<boolean>
	readonly twin: boolean
}

export const draws: Gen<InstalledDraw> = (s) => ({
	shape: s.draw(element<Shape>(["a set", "a function", "a dependent key"])),
	counts: Arr.map(owners, () => s.draw(int(0, 3))),
	held: s.draw(array(boolean, { min: 36, max: 36 })),
	twin: s.draw(boolean)
})

/**
 * The relations a draw declares over the shape's key (`installedSchemaOf`): C, and D beside it where the draw is a
 * twin's.
 */
export const keyedNamesOf = (d: InstalledDraw): NonEmptyReadonlyArray<"C" | "D"> =>
	d.twin ? ["C", "D"] : ["C"]

export const versionAt = (code: number): "v0" | "v1" => defined((["v0", "v1"] as const)[code])

export const kindAt = (code: number): "k0" | "k1" => defined((["k0", "k1"] as const)[code])

const positionAt = (code: number): "p0" | "p1" | "p2" =>
	defined((["p0", "p1", "p2"] as const)[code])

const markAt = (code: number): "m0" | "m1" | "m2" => defined((["m0", "m1", "m2"] as const)[code])

/** The key's points in cell order, each its fields' handles: the odometer, or the dependent sum owner by owner. */
export const pointsOf = (d: InstalledDraw): ReadonlyArray<ReadonlyArray<string>> =>
	d.shape === "a dependent key"
		? Arr.flatMap(owners, ([version, kind], o) =>
				Arr.map(odometer([defined(d.counts[o]), defined(d.counts[o])]), ([from, to]) => [
					version,
					kind,
					positionAt(defined(from)),
					positionAt(defined(to))
				])
			)
		: Arr.map(odometer([2, 2, 3]), ([v, k, p]) => [
				versionAt(defined(v)),
				kindAt(defined(k)),
				positionAt(defined(p))
			])

/**
 * The schema a draw declares: Model, the owners' counts, and C over the shape's key, holding the points the draw holds,
 * with D beside it, of C's fields, key and rows, where the draw is a twin's (`keyedNamesOf`).
 */
export const installedSchemaOf = (d: InstalledDraw) => {
	const points = pointsOf(d)
	const heldPoints = Arr.filter(points, (_, at) => d.held[at] === true)
	const Model = closed.relation(
		"Model",
		{ version: closedId(Version), parent: closedId(Kind), positions: natural },
		["version", "parent"],
		Arr.flatMap(owners, ([version, parent], o) => {
			const positions = defined(d.counts[o])
			return positions === 0 ? [] : [{ version, parent, positions: BigInt(positions) }]
		})
	)
	const position = slot(closedId(Position), slots(Model, "positions"))
	/** The relation `name` over the shape's key, holding the points the draw holds. */
	const keyedOf = <N extends string>(name: RelationName<N>) => {
		switch (d.shape) {
			case "a dependent key":
				return closed.relation(
					name,
					{ version: closedId(Version), parent: closedId(Kind), from: position, to: position },
					["version", "parent", "from", "to"],
					Arr.map(heldPoints, ([version, parent, from, to]) => ({
						version: versionAt(Number(Str.slice(1)(defined(version)))),
						parent: kindAt(Number(Str.slice(1)(defined(parent)))),
						from: positionAt(Number(Str.slice(1)(defined(from)))),
						to: positionAt(Number(Str.slice(1)(defined(to))))
					}))
				)
			case "a set":
				return closed.relation(
					name,
					{ version: closedId(Version), parent: closedId(Kind), at: closedId(Position) },
					["version", "parent", "at"],
					Arr.map(heldPoints, ([version, parent, at]) => ({
						version: versionAt(Number(Str.slice(1)(defined(version)))),
						parent: kindAt(Number(Str.slice(1)(defined(parent)))),
						at: positionAt(Number(Str.slice(1)(defined(at))))
					}))
				)
			case "a function":
				return closed.relation(
					name,
					{
						version: closedId(Version),
						parent: closedId(Kind),
						at: closedId(Position),
						mark: closedId(Mark)
					},
					["version", "parent", "at"],
					Arr.map(heldPoints, ([version, parent, at], n) => ({
						version: versionAt(Number(Str.slice(1)(defined(version)))),
						parent: kindAt(Number(Str.slice(1)(defined(parent)))),
						at: positionAt(Number(Str.slice(1)(defined(at)))),
						mark: markAt(n % 3)
					}))
				)
		}
	}
	const declared = [Version, Kind, Position, Mark, Model] as const
	return d.twin
		? schema("Changed", [...declared, keyedOf("C"), keyedOf("D")], [])
		: schema("Changed", [...declared, keyedOf("C")], [])
}
