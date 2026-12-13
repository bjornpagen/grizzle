/**
 * A load's session tables (sql/bind.ts SessionTable: its stages, twins, refusals, refills' deltas and staged rows) hold
 * no index, since a COMMIT that empties an indexed one rebuilds its indexes and invalidates every cached plan over it;
 * so the binding reads each whole, never as a probe, and puts none on the inner side of a nested loop, where it would be
 * read whole again for each row before it: a session table leads its join, driving probes into stored relations, or is
 * the hashed side of a hash join, and a binding that would put one inside a nested loop is an internal compiler error
 * naming it.
 *
 * Over the binding's catalog (bind.fixtures.ts) and two session tables, W(k, d) and V(k, d) in pg_temp, the cases are:
 * W leading a join to S by S's key (S probed by its key's index, W read whole); V joined to W by an equality (a hash
 * join, V hashed); a NOT EXISTS of W at S's key (an anti join, W hashed, read whole); W in a cross product after S (the
 * internal compiler error).
 *
 * Oracle: L2's ruling on the per-apply re-plan, a session table leads or is hashed.
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import type { TypeRef } from "#compiler/core/literal.ts"
import { nameKey, type Select } from "#compiler/sql/ast.ts"
import { type BindColumn, bindSelect, type ReadCatalog, type SessionTable } from "#compiler/sql/bind.ts"
import {
	col,
	core,
	derived,
	eq,
	exists,
	keyedSet,
	notExists,
	operandSelect,
	select,
	table,
	target,
	types
} from "#compiler/sql/build.ts"
import { AdviceScope } from "#compiler/sql/naming.ts"
import type { JoinMember, PlanItem } from "#compiler/sql/plan.ts"
import { writtenSublink } from "#compiler/sql/written.ts"
import { throwsDefect } from "#test/support/assert.ts"
import { catalog } from "#test/unit/sql/bind.fixtures.ts"

type Situation =
	| "a session table leads"
	| "two session tables hash"
	| "a session anti join hashes"
	| "a session derived table hashes"
	| "a session anti join in a sub-link hashes"
	| "a session anti join in a LATERAL hashes"
	| "a session semi join hashes"
	| "a session semi join in a sub-link hashes"
	| "a session cross product"
	| "a session read at an enclosing value"

const situations = [
	"a session table leads",
	"two session tables hash",
	"a session anti join hashes",
	"a session derived table hashes",
	"a session anti join in a sub-link hashes",
	"a session anti join in a LATERAL hashes",
	"a session semi join hashes",
	"a session semi join in a sub-link hashes",
	"a session cross product",
	"a session read at an enclosing value"
] as const satisfies ReadonlyArray<Reached<Situation>>

const integer = (field: string): readonly [string, BindColumn] => [
	field,
	{
		kind: "scalar",
		column: { kind: "field", field },
		types: { own: types.integer satisfies TypeRef, base: types.integer, identity: true },
		holds: "many",
		fixesOrder: true
	}
]

/** A session table of pg_temp, `name`, of the integer columns k and d. */
const sessionTable = (name: string): SessionTable => ({
	kind: "session",
	relation: name,
	columns: new Map([integer("k"), integer("d")]),
	computed: new Map(),
	hashRow: { kind: "none" },
	owed: new Map(),
	namedFamilies: new Map()
})

const w = sessionTable("w")
const v = sessionTable("v")

const withSessions: ReadCatalog = {
	...catalog,
	table: (key) =>
		key === nameKey({ schema: "pg_temp", name: "w" })
			? w
			: key === nameKey({ schema: "pg_temp", name: "v" })
				? v
				: catalog.table(key)
}

const statementOf: { readonly [S in Situation]: Select } = {
	"a session table leads": select(
		keyedSet(
			[target(col("w", "d")), target(col("s", "w"))],
			[table("pg_temp", "w", "w"), table("app", "s", "s")],
			[eq(col("s", "k"), col("w", "k"))],
			"W leading a keyed join to S"
		)
	),
	"two session tables hash": select(
		keyedSet(
			[target(col("w", "d")), target(col("v", "d"))],
			[table("pg_temp", "w", "w"), table("pg_temp", "v", "v")],
			[eq(col("v", "k"), col("w", "k"))],
			"V hashed with W"
		)
	),
	"a session anti join hashes": select(
		keyedSet(
			[target(col("s", "k")), target(col("s", "w"))],
			[table("app", "s", "s")],
			[
				notExists(writtenSublink, () =>
					operandSelect(core([target(col("h", "d"))], [table("pg_temp", "w", "h")], [eq(col("h", "k"), col("s", "k"))]))
				)
			],
			"S not in W"
		)
	),
	"a session derived table hashes": select(
		keyedSet(
			[target(col("s", "k")), target(col("h", "d"))],
			[
				table("app", "s", "s"),
				derived(
					operandSelect(
						keyedSet([target(col("w", "k")), target(col("w", "d"))], [table("pg_temp", "w", "w")], [], "W's rows")
					),
					"h",
					false
				)
			],
			[eq(col("h", "k"), col("s", "k"))],
			"S joined to W's rows at S's key"
		)
	),
	"a session anti join in a sub-link hashes": select(
		keyedSet(
			[target(col("s", "k")), target(col("s", "w"))],
			[table("app", "s", "s")],
			[
				exists(writtenSublink, () =>
					operandSelect(
						core(
							[target(col("t", "b"))],
							[table("app", "t", "t")],
							[
								eq(col("t", "a"), col("s", "k")),
								notExists(writtenSublink, () =>
									operandSelect(
										core([target(col("h", "d"))], [table("pg_temp", "w", "h")], [eq(col("h", "k"), col("t", "a"))])
									)
								)
							]
						)
					)
				)
			],
			"S's rows whose T row at its key is not in W"
		)
	),
	"a session anti join in a LATERAL hashes": select(
		keyedSet(
			[target(col("s", "k")), target(col("l", "b"))],
			[
				table("app", "s", "s"),
				derived(
					operandSelect(
						keyedSet(
							[target(col("t", "a")), target(col("t", "b"))],
							[table("app", "t", "t")],
							[
								eq(col("t", "a"), col("s", "k")),
								notExists(writtenSublink, () =>
									operandSelect(
										core([target(col("h", "d"))], [table("pg_temp", "w", "h")], [eq(col("h", "k"), col("t", "a"))])
									)
								)
							],
							"T's row at S's key not in W"
						)
					),
					"l",
					true
				)
			],
			[],
			"S beside its T row not in W, a LATERAL read per S row"
		)
	),
	"a session semi join hashes": select(
		keyedSet(
			[target(col("s", "k")), target(col("s", "w"))],
			[table("app", "s", "s")],
			[
				exists(writtenSublink, () =>
					operandSelect(core([target(col("h", "d"))], [table("pg_temp", "w", "h")], [eq(col("h", "k"), col("s", "k"))]))
				)
			],
			"S in W"
		)
	),
	"a session semi join in a sub-link hashes": select(
		keyedSet(
			[target(col("s", "k")), target(col("s", "w"))],
			[table("app", "s", "s")],
			[
				exists(writtenSublink, () =>
					operandSelect(
						core(
							[target(col("t", "b"))],
							[table("app", "t", "t")],
							[
								eq(col("t", "a"), col("s", "k")),
								exists(writtenSublink, () =>
									operandSelect(
										core([target(col("h", "d"))], [table("pg_temp", "w", "h")], [eq(col("h", "k"), col("t", "a"))])
									)
								)
							]
						)
					)
				)
			],
			"S's rows whose T row at its key is in W"
		)
	),
	"a session read at an enclosing value": select(
		keyedSet(
			[target(col("s", "k")), target(col("s", "w"))],
			[table("app", "s", "s")],
			[
				exists(writtenSublink, () =>
					operandSelect(
						core(
							[target(col("t", "b"))],
							[table("app", "t", "t")],
							[
								eq(col("t", "a"), col("s", "k")),
								notExists(writtenSublink, () =>
									operandSelect(
										core(
											[target(col("h", "d"))],
											[table("pg_temp", "w", "h")],
											[eq(col("h", "k"), col("t", "a")), eq(col("h", "d"), col("s", "w"))]
										)
									)
								)
							]
						)
					)
				)
			],
			"S's rows whose T row is not in W at S's own w"
		)
	),
	"a session cross product": select(
		keyedSet(
			[target(col("s", "k")), target(col("w", "d"))],
			[table("app", "s", "s"), table("pg_temp", "w", "w")],
			[],
			"S crossed with W"
		)
	)
}

/**
 * Each case's top level, its items in join order, each its scan and how it joins: W first, read whole, then S, a fenced
 * key read per row of W; W first, V hashed, both read whole; S first, then W's anti join of the NOT EXISTS, a derived table
 * of W's rows no condition of its reader's is pushed into, hashed; S first, the derived table of W's rows PostgreSQL
 * pulls up, W hashed; inside S's EXISTS, T's row at S's key fenced (its key fixed inside, so
 * PostgreSQL's class of h.k = t.a holds no fixed value), then W's anti join hashed; the same inside a LATERAL derived
 * table read per row of S, its hash kept across rescans; an EXISTS of W, its semi join, W's distinct rows at its
 * correlated columns, a derived table of no parameter: hashed at the top; inside S's EXISTS after T's one fenced row,
 * joined to that one row, the table's distinct rows derived once and kept at every rescan.
 */
const expected: {
	readonly [S in Exclude<Situation, "a session cross product" | "a session read at an enclosing value">]: ReadonlyArray<string>
} = {
	"a session table leads": ["seq:first", "rows:nestedLoop"],
	"two session tables hash": ["seq:first", "seq:hash"],
	"a session anti join hashes": ["seq:first", "rows:hash"],
	"a session derived table hashes": ["seq:first", "seq:hash"],
	"a session anti join in a sub-link hashes": ["rows:first", "rows:hash"],
	"a session anti join in a LATERAL hashes": ["rows:first", "rows:hash"],
	"a session semi join hashes": ["seq:first", "rows:hash"],
	"a session semi join in a sub-link hashes": ["rows:first", "rows:nestedLoop"]
}

/** Each level's join problem of a bound statement, in the plan's order. */
const problems = (bound: ReturnType<typeof bindSelect>): ReadonlyArray<JoinMember<unknown>> =>
	Arr.flatMap(bound.plan.levels, (l) => (l.kind === "joins" ? [l.problem] : []))

/** The items of a join member, in its order, each with the method it joins by ("first" for a join's first). */
const joinedItems = (
	member: JoinMember<unknown>,
	join: "first" | "nestedLoop" | "memoize" | "hash"
): ReadonlyArray<{ readonly item: PlanItem<unknown>; readonly join: string }> =>
	member.kind === "item"
		? [{ item: member.item, join }]
		: [
				...joinedItems(member.tree.first, join),
				...Arr.flatMap(member.tree.joined, (j) => joinedItems(j.member, j.join))
			]

export const aSessionTableLeadsItsJoinOrIsHashedNeverTheInnerOfANestedLoop = property.exhaust(
	finite((source) => source.draw(element(situations))),
	{
		needs: {},
		situations,
		check: (_, c: Case<Situation>) => (situation) =>
			Effect.sync(() => {
				c.note(situation)
				const bind = () => bindSelect(statementOf[situation], new AdviceScope(), withSessions)
				if (situation === "a session cross product" || situation === "a session read at an enclosing value") {
					throwsDefect(bind, situation)
					return
				}
				const levels = Arr.map(problems(bind()), (p) =>
					Arr.join(
						Arr.map(joinedItems(p, "first"), (i) => `${i.item.scan.kind}:${i.join}`),
						" "
					)
				)
				const wanted = Arr.join(expected[situation], " ")
				assert.ok(
					Arr.contains(levels, wanted),
					`a level joins ${wanted}; the levels join ${Arr.join(levels, " | ")}`
				)
			}),
		oracle: {
			kind: "specification",
			name: "L2's ruling: a session table leads its join or is the hashed side of a hash join, never a nested loop's inner"
		},
		box: "W leading a keyed join to S, V hashed with W, W anti-joined at S's key, W's rows joined to S, W anti-joined inside a sub-link and inside a LATERAL at T's fixed key, W semi-joined at the top and inside a sub-link, W crossed after S, W read at an enclosing value",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original: '			if (j.join !== "hash" && isNonEmpty(inner)) {',
				replacement: '			if (j.join === "memoize" && isNonEmpty(inner)) {',
				why: "The proof dropped: a session table on a plain nested loop's inner side binds, read whole again for each row before it."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: '		const ordered = table?.kind === "session" ? sessionRead : reach(order)',
				replacement: "		const ordered = reach(order)",
				why: "A session table's read classified as a stored one's: its equality to an earlier item a seek of an index it does not hold."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "				(a) => a === written || (!sessioned && (enclosing(a) || admitted(a)))",
				replacement: "				(a) => a === written || enclosing(a) || admitted(a)",
				why: "A join's condition pushed into a derived table over a session table: the table read again, whole, for each row before it (L2's Stamp stands check, A's FK targets)."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "		const c = { ...stated, query: rewrittenInside(stated.query, (q) => this.#sessionDerived(q)) }",
				replacement: "		const c = stated",
				why: "A NOT EXISTS of a session table left a subplan, the table read whole again for each row of its reader (B's Lineage, C's kept arm)."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "		const c = this.#sessionFenced(stated)",
				replacement: "		const c = stated",
				why: "A stored read a sub-link fixes left unfenced beside a session table's equality to it: PostgreSQL's class states the session table's column at the fixed value, its scan parameterized, read whole for each row of the sub-link's reader (L2's judge sub-links, B's and C's natural form)."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "	sessionsUnparameterized([...clauses",
				replacement: "	;(() => undefined)([...clauses",
				why: "A session table read at an enclosing level's value binds: its scan takes a parameter, so its hash is built again at every rescan of the sub-link or LATERAL holding it, the table read whole for each row before it."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "		return (source.kind === \"read\" || source.kind === \"table\") && this.#sessionTable(source.table)",
				replacement: "		return ((source.kind === \"read\" || source.kind === \"table\") && this.#sessionTable(source.table)) || (source.kind === \"derived\" && source.lateral !== false && this.#readsSession(source.query))",
				why: "A LATERAL derived table refused wholesale for reading a session table, though its own levels hash it free of any parameter, so the hash survives each rescan (B's key Head(book))."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "		const c = this.#sessionJoined(stated)",
				replacement: "		const c = stated",
				why: "An EXISTS of a session table left a sub-link, its scan taking the reader's row as a parameter, the table read whole again for each row (the stamp stands check before P3)."
			}
		]
	}
)
