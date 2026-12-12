/**
 * A closed relation's rows are in the order of their keys' canonical texts, JSON arrays of their key's handles' string
 * literals (ir/desc.ts recordAdmitted), put there by each handle's place among its roster's handles in that order, the
 * places read once per roster (core/set.ts tupleKeyedSet, places): no text is compared per row, where the rows were
 * sorted by comparing their keys' quoted texts (pantry's Qti schema: 39,638 rows of 88 closed relations keyed by 32
 * rosters of 4,702 handles).
 *
 * The box is exhausted: a key of one closed-id field or two, over ordered rosters declared out of their handles' order
 * or unordered ones, their handles' canonical texts out of the handles' own order (`"`, `\` and U+0001 escaped in a JSON
 * string, `#` and `!` not), 1, 8 or 64 rows written in reverse key order or with the odd keys first, through
 * closed.relation and through a decoded schema's admission (schema/admit.ts).
 *
 * Oracle: the order of the keys' canonical texts, each row's key handles as a JSON text (jsonText, JSON.stringify), in
 * UTF-16 code unit order (recordAdmitted's JSDoc); and the counted calls of quotedAt (core/text.ts), the one comparison
 * of two quoted texts, the same for a case's rows as for its first row alone, and fewer than where its rosters' handles
 * are first placed.
 */
import { assert, defined } from "@bjornpagen/testing/assert"
import { callCounting } from "@bjornpagen/testing/calls"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Order, Predicate } from "effect"
import { jsonText } from "#compiler/core/trusted.ts"
import { closed as dynamicClosed } from "#compiler/public/dynamic.ts"
import { closedId, int4 } from "#compiler/public/fields.ts"
import { closed, schema } from "#compiler/public/schema.ts"
import { admitSchemaDesc } from "#compiler/schema/admit.ts"
import { schemaDescOf } from "#compiler/schema/schema.ts"
import { callCounts } from "#test/support/kernel/calls.ts"
import type { CountedFunction } from "#test/support/kernel/coverage.ts"

/** A case: the key's fields, its rosters' order, how many rows, and the order they are written in. */
interface OrderCase {
	readonly key: 1 | 2
	readonly rosters: "ordered" | "unordered"
	readonly rows: 1 | 8 | 64
	readonly written: "reversed" | "odd first"
}

const orderCases = finite<OrderCase>((source) => ({
	key: source.draw(element([1, 2] as const)),
	rosters: source.draw(element(["ordered", "unordered"] as const)),
	rows: source.draw(element([1, 8, 64] as const)),
	written: source.draw(element(["reversed", "odd first"] as const))
}))

/**
 * Handles whose canonical texts are out of their own order: `"`, `\` and U+0001 are escaped in a JSON string, to a
 * backslash, which is above `#`, `!`, `Z` and `]`'s own code units and below `a`.
 */
const marks = ['"', "#", "\\", "\u0001", "!", "a", "Z", "]"] as const

/** A row of a case's relation: its key's handles, and the position it was written at. */
type Row = {
	readonly first: string
	readonly second: string
	readonly written: number
}

/** A built relation's row's position where it was written, its `written` cell. */
const writtenAt = (row: unknown): unknown =>
	Predicate.hasProperty(row, "written") ? row.written : undefined

/** A row's key's handles, the key's fields' cells in key order. */
const keyOf = (c: OrderCase, row: Pick<Row, "first" | "second">): ReadonlyArray<string> =>
	c.key === 1 ? [row.first] : [row.first, row.second]

/** Rows in the order of their keys' canonical texts: their keys as JSON texts (jsonText), by UTF-16 code unit. */
const inKeyOrder = <R extends Pick<Row, "first" | "second">>(
	c: OrderCase,
	rows: ReadonlyArray<R>
): ReadonlyArray<R> => Arr.sortWith(rows, (row) => jsonText(keyOf(c, row)), Order.String)

/** A list in the case's written order: reversed, or its odd positions first and its even ones after. */
const writtenOrder = <A>(c: OrderCase, items: ReadonlyArray<A>): ReadonlyArray<A> =>
	c.written === "reversed"
		? Arr.reverse(items)
		: [...Arr.filter(items, (_, at) => at % 2 === 1), ...Arr.filter(items, (_, at) => at % 2 === 0)]

/**
 * A case's rosters, declared out of their handles' order where they are ordered (each reversed), and its rows' keys:
 * for a key of one field, a handle of a roster of 64 (each mark beside a digit), for two, a pair of the rosters of the
 * eight marks, every (64 / rows)th of them in declaration order.
 */
const declared = (c: OrderCase) => {
	const firsts =
		c.key === 1
			? Arr.flatMap(marks, (mark) => Arr.map(Arr.range(0, 7), (d) => `${mark}${String(d)}`))
			: [...marks]
	const seconds = [...marks]
	const keys =
		c.key === 1
			? Arr.map(firsts, (first) => ({ first, second: defined(seconds[0], "a second handle") }))
			: Arr.flatMap(firsts, (first) => Arr.map(seconds, (second) => ({ first, second })))
	return {
		First:
			c.rosters === "ordered"
				? closed.ordered("First", Arr.reverse(firsts))
				: closed.unordered("First", firsts),
		Second:
			c.rosters === "ordered"
				? closed.ordered("Second", Arr.reverse(seconds))
				: closed.unordered("Second", seconds),
		keys: Arr.filter(keys, (_, at) => at % (64 / c.rows) === 0)
	}
}

/** A case's relation over its rosters, its rows the case's keys in its written order, each beside its position. */
const relationOf = (c: OrderCase, rosters: ReturnType<typeof declared>, rows: ReadonlyArray<Row>) =>
	dynamicClosed.relation(
		"Ordered",
		{ first: closedId(rosters.First), second: closedId(rosters.Second), written: int4 },
		c.key === 1 ? ["first"] : ["first", "second"],
		rows
	)

/** A case's rows: its keys in its written order, each beside its position there. */
const rowsOf = (c: OrderCase, rosters: ReturnType<typeof declared>): ReadonlyArray<Row> =>
	Arr.map(writtenOrder(c, inKeyOrder(c, rosters.keys)), (key, written) => ({ ...key, written }))

/** The one comparison of two quoted texts (core/text.ts compareQuoted's), which a quoted text's sort reads. */
const comparisons = Object.freeze({
	quoted: { file: "packages/engine/src/core/text.ts", name: "quotedAt" } satisfies CountedFunction
})

/**
 * A closed relation's rows are in the order of their keys' canonical texts, whatever the order they are written in, by
 * their key handles' places among their rosters' handles: no two rows' texts are compared, and each roster's handles
 * are placed once, where the first relation keyed by it is admitted.
 *
 * Budget: quotedAt counted for the case's rows as for its first row alone, over rosters already placed, and fewer
 * times than where the first relation keyed by the rosters places their handles.
 */
export const aClosedRelationsRowsAreInTheirKeysOrderWithNoTextComparedPerRow = property.exhaust(
	orderCases,
	{
		box: "a key of one closed-id field or two over ordered rosters declared out of order or unordered ones, handles whose canonical texts are out of their own order, 1, 8 or 64 rows written reversed or odd first",
		needs: { calls: callCounting },
		situations: [],
		check: () => (c) => {
			const rosters = declared(c)
			const rows = rowsOf(c, rosters)
			const first = Arr.take(rows, 1)
			return Effect.map(
				Effect.all([
					callCounts(
						Effect.sync(() => relationOf(c, rosters, first)),
						comparisons
					),
					callCounts(
						Effect.sync(() => relationOf(c, rosters, first)),
						comparisons
					),
					callCounts(
						Effect.sync(() => relationOf(c, rosters, rows)),
						comparisons
					)
				]),
				([[, placing], [, one], [relation, all]]) => {
					assert.deepEqual(
						Arr.map(relation.rows, writtenAt),
						Arr.map(inKeyOrder(c, rows), (row) => row.written),
						"the rows in the order of their keys' canonical texts"
					)
					assert.equal(
						all.quoted,
						one.quoted,
						`no text compared per row: quotedAt for ${String(c.rows)} rows as for one`
					)
					assert.ok(
						placing.quoted > one.quoted,
						`the rosters' handles placed once, where the first relation keyed by them is admitted: ${String(placing.quoted)} then ${String(one.quoted)}`
					)
				}
			)
		},
		oracle: {
			kind: "specification",
			name: "recordAdmitted's JSDoc: rows in the order of their keys' canonical texts (their JSON texts by UTF-16 code unit), read off their handles' places, placed once per roster"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/core/set.ts",
				original:
					"\tconst order = placed.reduceRight<Int32Array>(\n\t\t(sofar, names, at) => byPlace(sofar, (m) => keys[m * width + at] ?? 0, names.size),\n\t\tgiven\n\t)\n",
				replacement:
					'\tconst order = given.sort((x, y) => {\n\t\tfor (const at of placed.keys()) {\n\t\t\tconst o = byQuotedText(name(defined(members[x], "a member"), at), name(defined(members[y], "a member"), at))\n\t\t\tif (o !== 0) {\n\t\t\t\treturn o\n\t\t\t}\n\t\t}\n\t\treturn 0\n\t})\n',
				why: "The rows are sorted by comparing their keys' quoted texts, as they were: the order is the same, and quotedAt is counted per comparison of two rows."
			},
			{
				file: "packages/engine/src/core/set.ts",
				original: "() => new Map(nameSet(names).map((name, at) => [name, at] as const))",
				replacement: "() => new Map(names.map((name, at) => [name, at] as const))",
				why: "A handle's place is its place in its roster's own order, declared or code unit, rather than its canonical text's: rows keyed by `\"`, `\\` or U+0001 handles, or by an ordered roster's, are out of their keys' order."
			},
			{
				file: "packages/engine/src/core/set.ts",
				original: "\tconst order = placed.reduceRight<Int32Array>(\n",
				replacement: "\tconst order = placed.reduce<Int32Array>(\n",
				why: "The passes run from the first list to the last, so the last decides: rows keyed by two fields are in the order of their second handles first."
			},
			{
				file: "packages/engine/src/core/set.ts",
				original: "\tplacesOf.getOrInsertComputed(\n\t\tnames,\n",
				replacement:
					"\t((_: unknown, make: () => ReadonlyMap<string, number>) => make())(\n\t\tnames,\n",
				why: "A roster's handles are placed again for every relation keyed by it: quotedAt counted for the second relation as for the first."
			}
		]
	}
)

/**
 * A decoded case: its schema's description, its closed relation's rows in the case's written order, and the rows
 * closed.relation admitted, in its keys' order.
 */
const decoded = (c: OrderCase) => {
	const rosters = declared(c)
	const Ordered = relationOf(c, rosters, rowsOf(c, rosters))
	const desc = defined(
		schemaDescOf(schema("Decoded", [rosters.First, rosters.Second, Ordered], [])),
		"a built schema's description"
	)
	return {
		admitted: admitSchemaDesc({
			...desc,
			relations: Arr.map(desc.relations, (r) =>
				r.kind !== "closedRelation" ? r : { ...r, rows: writtenOrder(c, r.rows) }
			)
		}),
		built: Ordered.rows
	}
}

/**
 * A decoded schema's closed relation's rows are in the order closed.relation puts them in, its keys' canonical texts',
 * whatever the order its description holds them in.
 */
export const aDecodedClosedRelationsRowsAreInTheOrderClosedRelationPutsThemIn = property.exhaust(
	orderCases,
	{
		box: "a closed relation of 1, 8 or 64 rows keyed by one closed-id field or two, its schema's description holding its rows reversed or odd first",
		needs: {},
		situations: [],
		check: () => (c) =>
			Effect.sync(() => {
				const { admitted, built } = decoded(c)
				assert.ok(admitted.ok, "the decoded schema admitted")
				const relation = defined(
					Option.getOrUndefined(
						Arr.findFirst(
							admitted.value.relations,
							(r) => r.kind === "closedRelation" && r.name === "Ordered"
						)
					),
					"the decoded closed relation"
				)
				assert.deepEqual<ReadonlyArray<unknown>>(
					relation.kind === "closedRelation" ? Arr.map(relation.rows, (row) => row["written"]) : [],
					Arr.map(built, writtenAt),
					"the decoded rows in the order closed.relation put them in"
				)
			}),
		oracle: {
			kind: "specification",
			name: "recordAdmitted's JSDoc: a decoded schema's closed relation's rows in its keys' order, as closed.relation's (the first property's)"
		},
		kept: [],
		kills: []
	}
)
