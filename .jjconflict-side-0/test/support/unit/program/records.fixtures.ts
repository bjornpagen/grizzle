/**
 * What the properties of records.test.ts read: a schema of a relation holding a field of every type a column of a
 * query's heading may be stored as, the flat queries over it a property's box draws, and the program each binds; and
 * drawn trees of attachments, each a query over it.
 */
import { Matcher } from "@bjornpagen/grizzle-text/regex/match"
import { buildNfa } from "@bjornpagen/grizzle-text/regex/nfa"
import { parsePattern } from "@bjornpagen/grizzle-text/regex/parse"
import { constant, element, type Gen, map, recursive, uniqueArray } from "@bjornpagen/testing/gen"
import { Array as Arr, Record as Rcd, String as Str } from "effect"
import { readProgram } from "#adapter/reader/run.ts"
import type { BindContext, Layout } from "#compiler/core/decoder.ts"
import { codeNames } from "#compiler/ir/codes.ts"
import type { FieldDesc } from "#compiler/ir/desc.ts"
import { queryInput } from "#compiler/program/input.ts"
import { Logic, Num } from "#compiler/public/compute.ts"
import {
	bit,
	bytea,
	closedId,
	domain,
	date,
	Numeric,
	instant,
	Money,
	natural,
	searchDocument,
	range,
	uuid,
	variant,
	bool,
	float4,
	float8,
	int2,
	int4,
	int8,
	money,
	numeric,
	vector
} from "#compiler/public/fields.ts"
import { closed, relation, schema } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { queryOver, type QueryValue, v } from "#compiler/query/build/query.ts"
import type { RuleValue } from "#compiler/query/build/rule.ts"
import { servedSource } from "#compiler/served/read.ts"
import { servedSpine } from "#compiler/served/spine.ts"
import type { HeadValue } from "#compiler/types/query/terms.ts"
import type { AnySchema } from "#compiler/types/schema/schema.ts"
import { succeeded } from "#test/support/assert.ts"
import {
	codebookFor,
	compileTemplate,
	firstCodes,
	schemaInputOf,
	testCompile
} from "#test/support/compile.ts"

/** The roster a closed id, a closed id of a subset and a set over it are over. */
export const Tier = closed.ordered("Tier", ["Low", "Mid", "High"])

const accountKey = Symbol("Account")
/** A domain over a uuid, and one over a bigint: a column's brand and check are its domain's. */
const Account = domain(accountKey, "Account", uuid)
const centsKey = Symbol("Cents")
const Cents = domain(centsKey, "Cents", int8)

/**
 * A typed sum over the roster, qti-pie's value cell's shape (its ledger's QtiValue, which metis's essay flow reads): a
 * flag, a pair of two words, least first by its arm's check, and a point. A column of it is stored as the variant's one
 * declaration, its check with it, where a variant rebuilt from the column's type, of no check, was declared differently
 * from Item's and refused (DuplicateIdentity).
 */
export const Cell = variant(
	"Cell",
	Tier,
	{
		Low: { value: bool },
		Mid: { greatest: str.regex("^[a-z]+$"), least: str.regex("^[a-z]+$") },
		High: { x: int4, y: int4 }
	},
	{ Mid: (a) => Logic.le(a.least, a.greatest) }
)

/**
 * A field of every type a stored column may be: each pg integer, a numeric of a scale, of scale 0 and of no typmod,
 * both floats, money, a boolean, a date, a domain over uuid and over bigint, two refined texts, a closed id of the roster
 * and of a subset of it, a set over it, a range over integer, bigint and date, a vector, bytes, natural, a variant of an
 * arm's check, an instant of the database's clock, its clock of child `id`, and a search document PostgreSQL parses
 * from `word`.
 */
export const Item = relation.generated(
	"Item",
	{
		id: int4,
		small: int2,
		int: int4,
		big: int8,
		dec: numeric(10, 2),
		whole: numeric(12, 0),
		num: numeric,
		real: float4,
		dbl: float8,
		cash: money,
		flag: bool,
		day: date,
		account: Account,
		cents: Cents,
		word: str.regex("^[a-z]+$"),
		name: str.regex("^[a-z]*$"),
		tier: closedId(Tier),
		lowMid: closedId(Tier, { only: ["Low", "Mid"] }),
		tiers: bit(Tier),
		during: range(int4),
		window: range(int8),
		days: range(date),
		vec: vector(3),
		blob: bytea,
		count: natural,
		cell: Cell,
		stamped: instant
	},
	["id", "stamped"],
	(r) => ({ search: searchDocument("simple", ["A", r.word]) })
)

/** The schema the box's queries are over. */
export const Rec = schema("Rec", [Tier, Cell, Item], [])

/**
 * Item's columns a query finds: every one, `num`, a numeric of no typmod at numeric's own limits, stored as numeric,
 * `cell`, a variant, stored as the variant's one declaration, and `stamped`, the database's instant, stored as a stored
 * instant (instant.stored), among them; and `search`, a generated search document, which no records store.
 */
const itemColumns = [
	"id",
	"small",
	"int",
	"big",
	"dec",
	"whole",
	"num",
	"real",
	"dbl",
	"cash",
	"flag",
	"day",
	"account",
	"cents",
	"word",
	"name",
	"tier",
	"lowMid",
	"tiers",
	"during",
	"window",
	"days",
	"vec",
	"blob",
	"count",
	"cell",
	"stamped",
	"search"
] as const

export type ItemColumn = (typeof itemColumns)[number]

/** A column a query's records store: every one of Item's but `search`, a search document, PostgreSQL's alone. */
export type StoredColumn = Exclude<ItemColumn, "search">

/** Item's columns a query's records store, in itemColumns' order (StoredColumn). */
export const storedColumns: Arr.NonEmptyReadonlyArray<StoredColumn> = [
	"id",
	...Arr.filter(itemColumns, (c): c is Exclude<StoredColumn, "id"> => c !== "id" && c !== "search")
]

/** A head literal of every JavaScript type a head holds: a string, a number, a bigint, a boolean, a Numeric, a Money. */
export const literals: Arr.NonEmptyReadonlyArray<HeadValue> = [
	"found",
	7,
	7n,
	true,
	succeeded(Numeric.fromString("1.25"), "a Numeric literal"),
	Money.of(350n)
]

/**
 * One cell of the box: one rule finding columns of Item and the head literal beside them, if any; a union of two rules
 * of one heading finding the same columns, each a literal of its own under `lit`; or one rule finding columns of Item
 * beside `dec` added to itself under `total`, a computed numeric (sumKey).
 */
export type RecordsCell =
	| {
			readonly kind: "find"
			readonly columns: Arr.NonEmptyReadonlyArray<ItemColumn>
			readonly literal: HeadValue | undefined
	  }
	| {
			readonly kind: "union"
			readonly columns: Arr.NonEmptyReadonlyArray<ItemColumn>
			readonly literals: readonly [HeadValue, HeadValue]
	  }
	| { readonly kind: "sum"; readonly columns: Arr.NonEmptyReadonlyArray<ItemColumn> }

/**
 * The literal pairs a union's rules write at one key that a field holds exactly: texts, two of them spelled with the
 * pattern grammar's syntax characters, and both booleans, each a column of exactly its literals.
 */
export const heldPairs: Arr.NonEmptyReadonlyArray<readonly [HeadValue, HeadValue]> = [
	["draft", "final"],
	["a|b", "(c)*"],
	[true, false]
]

/**
 * The literal pairs a union's rules write at one key that are one literal: each arm writing the same text, the same
 * boolean or the same number, a head literal its records store nowhere.
 */
const onePairs: Arr.NonEmptyReadonlyArray<readonly [HeadValue, HeadValue]> = [
	["same", "same"],
	[true, true],
	[7, 7]
]

/**
 * Every literal pair the box's unions write: the held ones, two numbers, which no stored field holds exactly yet, and
 * the ones that are one literal.
 */
const literalPairs: Arr.NonEmptyReadonlyArray<readonly [HeadValue, HeadValue]> = [
	...heldPairs,
	[1, 2],
	...onePairs
]

/** Whether a union's literal pair is one literal, both arms writing one value. */
export const oneLiteral = (pair: readonly [HeadValue, HeadValue]): boolean => pair[0] === pair[1]

/** Whether a union's literal pair has a field of exactly its values: one literal, two texts, or both booleans. */
export const heldExactly = (pair: readonly [HeadValue, HeadValue]): boolean =>
	oneLiteral(pair) ||
	(typeof pair[0] === "string" && typeof pair[1] === "string") ||
	(typeof pair[0] === "boolean" && typeof pair[1] === "boolean")

/**
 * Whether a declaration's values are exactly a literal pair: a text of one pattern its two texts match, as grizzle's own
 * automaton reads it (grizzle-text regex/match.ts Matcher, a second reader beside PostgreSQL's), and none of their
 * concatenation, a text beside them, or an empty text; or a boolean, both its values.
 */
export const holdsExactly = (desc: FieldDesc, pair: readonly [HeadValue, HeadValue]): boolean => {
	if (desc.kind === "pg") {
		return desc.type === "bool" && typeof pair[0] === "boolean"
	}
	if (desc.kind !== "text" || typeof pair[0] !== "string" || typeof pair[1] !== "string") {
		return false
	}
	const [only, ...more] = desc.patterns
	const parsed = parsePattern(only.source, only.flags)
	if (more.length > 0 || !parsed.ok) {
		return false
	}
	const pattern = Matcher.of(buildNfa(parsed.value))
	return (
		pattern.matches(pair[0]) &&
		pattern.matches(pair[1]) &&
		!pattern.matches(`${pair[0]}${pair[1]}`) &&
		!pattern.matches(`${pair[0]}x`) &&
		!pattern.matches("")
	)
}

/**
 * The columns the box's queries find together, compiled under the test compile's lowering audit: every stored one
 * (storedColumns) but `blob`,
 * whose chunked delivery's statement nests the public column names, which the audit's naming rule refuses
 * (test/support/oracle/verify/sql.ts target, "nested column alias is not a generated c<n>"), a query of any bytes
 * column, reported to main; the round trip on PostgreSQL (test/pg/records) reads it through the served compile. `search`, a search document, no records
 * store: a records' row is written by its caller, and a search document is PostgreSQL's alone, its generation's
 * (analysis/schema.ts), so the records of a query finding one are refused, a cell of its own.
 */
const auditedColumns: Arr.NonEmptyReadonlyArray<Exclude<StoredColumn, "blob">> = [
	"id",
	...Arr.filter(
		storedColumns,
		(c): c is Exclude<StoredColumn, "blob" | "id"> => c !== "blob" && c !== "id"
	)
]

/**
 * The box: each column alone, every column, every column beside a head literal of each type, every column beside each
 * pair of a union's literals, and a column beside a computed numeric.
 */
export const recordsBox: Arr.NonEmptyReadonlyArray<RecordsCell> = [
	...Arr.map(auditedColumns, (column): RecordsCell => ({
		kind: "find",
		columns: [column],
		literal: undefined
	})),
	{ kind: "find", columns: ["search"], literal: undefined },
	{ kind: "find", columns: auditedColumns, literal: undefined },
	...Arr.map(literals, (literal): RecordsCell => ({
		kind: "find",
		columns: auditedColumns,
		literal
	})),
	...Arr.map(literalPairs, (pair): RecordsCell => ({
		kind: "union",
		columns: auditedColumns,
		literals: pair
	})),
	{ kind: "sum", columns: ["id"] }
]

/** The key the head literal is found under. */
export const literalKey = "lit"

/** The key a sum cell finds `dec + dec` under, a computed numeric. */
export const sumKey = "total"

/**
 * The bound `dec + dec` is proved within, its column's type: numeric(10, 2)'s two values of 8 integer and 2 fraction
 * digits each, so a sum of 9 integer digits at scale 2 (ir/scalar.ts NumericBound), the descriptor the records of a sum
 * cell store `total` as (numeric.within(9, 2)).
 */
export const sumBound = { digits: 9, scale: 2 } as const

/** One rule over Item, its variables `mint`'s, finding `columns` and `literal` under `lit`, if any. */
const ruleOf =
	(
		columns: ReadonlyArray<ItemColumn>,
		literal: HeadValue | undefined,
		mint: () => Readonly<Record<string, unknown>>
	) =>
	(r: RuleValue) => {
		const item = mint()
		const head = Rcd.fromEntries([
			...Arr.map(columns, (c) => [c, item[c]] as const),
			...(literal === undefined ? [] : [[literalKey, literal] as const])
		])
		return r.match(Item, item).find(head)
	}

/**
 * A cell's query over `level`, a level listing Item: its one rule, or its union of two rules of one heading, each
 * finding its literal under `lit`.
 */
export const cellQueryOver = (level: AnySchema, cell: RecordsCell): QueryValue => {
	switch (cell.kind) {
		case "find":
			return queryOver(level).rule(ruleOf(cell.columns, cell.literal, () => v(Item, "item")))
		case "union":
			return queryOver(level)
				.rule(ruleOf(cell.columns, cell.literals[0], () => v(Item, "first")))
				.rule(ruleOf(cell.columns, cell.literals[1], () => v(Item, "second")))
		case "sum":
			return queryOver(level).rule((r: RuleValue) => {
				const item = v(Item, "item")
				return r.match(Item, item).find({
					...Rcd.fromEntries(Arr.map(cell.columns, (c) => [c, item[c]] as const)),
					[sumKey]: Num.add(item.dec, item.dec)
				})
			})
	}
}

/** A cell's query over Rec (cellQueryOver). */
export const cellQuery = (cell: RecordsCell): QueryValue => cellQueryOver(Rec, cell)

/** A query compiled over `level` as the runtime compiles it, its programs' layouts and the context a decoder binds under. */
interface BoundProgram {
	readonly bind: BindContext
	readonly layouts: ReadonlyArray<Arr.NonEmptyReadonlyArray<Layout>>
}

/** `query` compiled over `level` (a fresh installation's codes), each artifact's program's layouts. */
export const programOf = (query: unknown, level: AnySchema): BoundProgram => {
	const template = succeeded(compileTemplate(query, level, testCompile), "the query compiles")
	const spine = servedSpine(succeeded(queryInput(query), "the builder admits the query").desc)
	const codes = succeeded(codebookFor(schemaInputOf(level), firstCodes), "the level's codes")
	return {
		bind: { names: codeNames(codes) },
		layouts: Arr.map(
			["optimized", "conservative"] as const,
			(artifact) => readProgram(servedSource(template.runs[artifact], spine), codes).layouts
		)
	}
}

/** A drawn tree of attachments: each child under its parent, by its name, in the order attached, with the tree under it. */
export interface Attachments {
	readonly children: ReadonlyArray<{ readonly name: string; readonly under: Attachments }>
}

/**
 * The names an attachment is drawn under: few, so a name repeats at another depth and under another parent; `row`,
 * whose top relation's name converts as the root's `Row` does; `items` and `Items`, one case apart; and `lineItems`,
 * which `line` and then `items` spell too; none is `id`, the field every level heads.
 */
const attachmentNames = ["notes", "items", "Items", "line", "lineItems", "row"] as const

/**
 * The most levels a drawn tree holds below its root: enough that a path passes through a level that is neither the
 * root's nor a leaf's, twice over.
 */
const attachmentDepth = 4

/** A tree of attachments, each level one to three children of distinct names, at most attachmentDepth levels deep. */
export const attachmentsGen: Gen<Attachments> = recursive<Attachments>(
	constant({ children: [] }),
	(inner) =>
		map(
			uniqueArray(element(attachmentNames), (name) => map(inner, (under) => ({ name, under })), {
				min: 1,
				max: 3
			}),
			(children) => ({ children })
		),
	attachmentDepth
)

/** Every path of a tree's attachments, its names from the root, each before those under it. */
export const pathsOfTree = (
	tree: Attachments,
	above: ReadonlyArray<string>
): ReadonlyArray<Arr.NonEmptyReadonlyArray<string>> =>
	Arr.flatMap(tree.children, (child) => {
		const at = Arr.append(above, child.name)
		return [at, ...pathsOfTree(child.under, at)]
	})

/** The name records give the relation at an attachment path under the stem `stem`: the stem, then each name capitalized. */
export const nameOfPath = (stem: string, path: ReadonlyArray<string>): string =>
	`${stem}${Arr.join(Arr.map(path, Str.capitalize), "")}`

/** How many levels a tree holds below its root. */
export const depthOf = (tree: Attachments): number =>
	Arr.reduce(tree.children, 0, (deepest, child) => Math.max(deepest, 1 + depthOf(child.under)))

/** A tree's query over Rec: each level Item's ids, each child attached to it under its name as an array. */
export const treeQuery = (tree: Attachments): QueryValue =>
	Arr.reduce(
		tree.children,
		queryOver(Rec).rule((r: RuleValue) => {
			const { id } = v(Item, "item")
			return r.match(Item, { id }).find({ id })
		}),
		(q, child) => q.attach(child.name, () => treeQuery(child.under), "array")
	)

/**
 * Where a query's union of two headings stands, a union whose arms find Item's id alone and its id beside its int: at
 * no level, at the root, at an attachment's child, or at the child of an attachment's child.
 */
export const unionDepths = ["none", "root", "child", "grandchild"] as const

export type UnionDepth = (typeof unionDepths)[number]

/** One level's query over Rec: Item's id, or, for a union, a union of Item's id and of its id beside its int. */
const headedQuery = (union: boolean): QueryValue => {
	const id = queryOver(Rec).rule((r: RuleValue) => {
		const item = v(Item, "item")
		return r.match(Item, { id: item.id }).find({ id: item.id })
	})
	return union
		? id.rule((r: RuleValue) => {
				const item = v(Item, "wide")
				return r.match(Item, { id: item.id, int: item.int }).find({ id: item.id, int: item.int })
			})
		: id
}

/**
 * The query of a depth: a root, its child `notes` and that child's child `items`, each an array, the union at its
 * depth and nothing attached below it.
 */
export const unionAtDepth = (depth: UnionDepth): QueryValue => {
	switch (depth) {
		case "none":
			return headedQuery(false).attach(
				"notes",
				() => headedQuery(false).attach("items", () => headedQuery(false), "array"),
				"array"
			)
		case "root":
			return headedQuery(true)
		case "child":
			return headedQuery(false).attach("notes", () => headedQuery(true), "array")
		case "grandchild":
			return headedQuery(false).attach(
				"notes",
				() => headedQuery(false).attach("items", () => headedQuery(true), "array"),
				"array"
			)
	}
}
