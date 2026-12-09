/**
 * What the join tree's property reads (join-tree.test.ts): its space of levels, each a FROM of CTE scans and LATERAL
 * derived tables over one CTE with the clauses between them, the statement the binding binds of one, and the
 * specification of the links, the lateral reads and the equivalence classes PostgreSQL makes of it, each its own
 * implementation, read off the drawn level alone.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { array, boolean, element, type Gen, int } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import type { Expr, FromSource, Select } from "#compiler/sql/ast.ts"
import {
	and,
	binary,
	col,
	definedCte,
	definedRefAs,
	derived,
	eq,
	keyedSet,
	lit,
	param,
	select,
	table,
	target,
	targetAs,
	types
} from "#compiler/sql/build.ts"

/** What a case of the property reaches. */
export type TreeFeature =
	| "a level linked left-deep in its FROM's order"
	| "an entry reading one no entry before it is linked to, joined in a group"
	| "entries linked to nothing before them, a cross product"
	| "a level past join_collapse_limit, nested"
	| "a set join keyed by a class of no fixed value, hashed"
	| "a set join whose classes each hold a fixed value, a nested loop"
	| "a group on a join's inner side reading the entries before it, a nested loop"
	| "an entry read once a value of the entries before it, memoized"

export const treeFeatures = [
	"a level linked left-deep in its FROM's order",
	"an entry reading one no entry before it is linked to, joined in a group",
	"entries linked to nothing before them, a cross product",
	"a level past join_collapse_limit, nested",
	"a set join keyed by a class of no fixed value, hashed",
	"a set join whose classes each hold a fixed value, a nested loop",
	"a group on a join's inner side reading the entries before it, a nested loop",
	"an entry read once a value of the entries before it, memoized"
] as const satisfies ReadonlyArray<Reached<TreeFeature>>

/** The two columns every entry delivers, the CTE's. */
const columns = ["x", "y"] as const
type Column = (typeof columns)[number]

/**
 * A clause of the level between two entries, `from` before `to`, at a column of each: an equality, or an order, `<`,
 * which no class holds. Where `to` is a LATERAL derived table the binding moves the clause into it, a lateral read of
 * `from`; else it stays the level's.
 */
interface Clause {
	readonly from: number
	readonly to: number
	readonly fromColumn: Column
	readonly toColumn: Column
	readonly equal: boolean
}

/** A CTE scan's column fixed by its equality with a parameter, which stays the level's. */
interface Fixed {
	readonly at: number
	readonly column: Column
}

/**
 * An entry of a level: a CTE scan (`scan`), or a LATERAL derived table over the CTE, read per row before it (`lateral`)
 * or once a value of what it reads of them (`perValue`, sql/ast.ts Lateral), as the lowering writes a correlated take,
 * its query reading an earlier entry's x where it `reads` one, its own x below it: an order, which fixes none of its
 * outputs (sql/bind.ts outputFixes), so the level reads each clause of its columns as written.
 */
type TreeEntry =
	| { readonly kind: "scan" }
	| { readonly kind: "lateral" }
	| { readonly kind: "perValue"; readonly reads: number | undefined }

/** A level: its entries in FROM order; its clauses; its fixed columns. */
interface TreeCase {
	readonly entries: ReadonlyArray<TreeEntry>
	readonly clauses: ReadonlyArray<Clause>
	readonly fixed: ReadonlyArray<Fixed>
}

/**
 * A level of one to twelve entries, past join_collapse_limit for one in three, each a CTE scan or a LATERAL derived
 * table read per row or once a value, up to twice its entries' count of clauses between drawn pairs, three in four of
 * them equalities, and up to three CTE scans' columns fixed.
 */
export const treeCaseGen: Gen<TreeCase> = (source) => {
	const n = source.draw(boolean) ? source.draw(int(1, 6)) : source.draw(int(7, 12))
	const entries = Array.from({ length: n }, (_, at): TreeEntry => {
		const kind = source.draw(element(["scan", "lateral", "perValue"] as const))
		return kind === "perValue"
			? { kind, reads: at === 0 ? undefined : source.draw(int(0, at - 1)) }
			: { kind }
	})
	const clauses =
		n < 2
			? []
			: source.draw(
					array(
						(s): Clause => {
							const a = s.draw(int(0, n - 1))
							const b = s.draw(int(0, n - 2))
							const [from, to] = b >= a ? [a, b + 1] : [b, a]
							return {
								from,
								to,
								fromColumn: s.draw(element(columns)),
								toColumn: s.draw(element(columns)),
								equal: s.draw(int(0, 3)) > 0
							}
						},
						{ min: 0, max: 2 * n }
					)
				)
	const scans = Arr.flatMap(entries, (e, at) => (e.kind === "scan" ? [at] : []))
	const fixed = !Arr.isReadonlyArrayNonEmpty(scans)
		? []
		: source.draw(
				array((s): Fixed => ({ at: s.draw(element(scans)), column: s.draw(element(columns)) }), {
					min: 0,
					max: 3
				})
			)
	return { entries, clauses, fixed }
}

/** An entry's written alias. */
const entryAlias = (at: number): string => `e${at}`

/** A clause as the level states it. */
const clauseExpr = (c: Clause): Expr =>
	c.equal
		? eq(col(entryAlias(c.from), c.fromColumn), col(entryAlias(c.to), c.toColumn))
		: binary("<", col(entryAlias(c.from), c.fromColumn), col(entryAlias(c.to), c.toColumn))

/** A conjunction of `conjuncts`, none of none. */
const whereOf = (conjuncts: ReadonlyArray<Expr>): Expr | undefined => {
	const [first, ...rest] = conjuncts
	return first === undefined ? undefined : rest.length === 0 ? first : and([first, ...rest])
}

/**
 * The CTE every entry reads: every row's a and e of T as x and y, an integer and a domain over integer, each of an
 * identity equality, so an `=` with $1 fixes it (sql/bind.ts bindsAtValue); a set, T's a its key.
 */
const cteQuery = select(
	keyedSet(
		[targetAs(col("t", "a"), "x"), targetAs(col("t", "e"), "y")],
		[table("app", "t", "t")],
		undefined,
		"T's rows"
	)
)
const cte = definedCte("c", columns, cteQuery)

/**
 * The statement of a case: the MATERIALIZED CTE `c` (`cteQuery`); each entry a scan of it, or a LATERAL derived table of
 * its scan fenced by OFFSET 0, read per row or per value; every clause and every fixed column's equality with $1 a
 * conjunct of the level's WHERE.
 */
export const treeStatement = (c: TreeCase): Select => {
	const entry = (e: TreeEntry, at: number): FromSource =>
		e.kind === "scan"
			? definedRefAs(cte, entryAlias(at))
			: derived(
					{
						...select(
							keyedSet(
								Arr.map(columns, (column) => targetAs(col(`q${at}`, column), column)),
								[definedRefAs(cte, `q${at}`)],
								e.kind === "perValue" && e.reads !== undefined
									? binary("<", col(`q${at}`, "x"), col(entryAlias(e.reads), "x"))
									: undefined,
								"an entry's rows of the CTE"
							)
						),
						offset: lit.int(0, types.bigint)
					},
					entryAlias(at),
					e.kind === "perValue" ? e.kind : true
				)
	return {
		...select(
			keyedSet(
				[target(col(entryAlias(0), "x"))],
				Arr.map(c.entries, entry),
				whereOf([
					...Arr.map(c.clauses, clauseExpr),
					...Arr.map(c.fixed, (f) => eq(col(entryAlias(f.at), f.column), param(1, types.integer)))
				]),
				"a level of the CTE's scans"
			)
		),
		with: {
			recursive: false,
			ctes: [{ name: cte.name, materialized: "MATERIALIZED", query: cteQuery }]
		}
	}
}

/**
 * What PostgreSQL's join search reads of a level, by its entries' places (the specification, read off the case, each
 * clause as the binding reads it at the values its level fixes): each entry's lateral reads, the clauses moved into it
 * (`pushed`, the entries they read) and the entry its query reads; its partners, the entries a clause the level keeps
 * reads beside it; its links, a lateral read either way, a partner, or a class of its equalities holding a member of
 * each; and the classes, each with the entries its members read and whether it holds a fixed value.
 */
interface LevelFacts {
	readonly reads: ReadonlyArray<ReadonlySet<number>>
	readonly pushed: ReadonlyArray<ReadonlySet<number>>
	readonly partners: ReadonlyArray<ReadonlySet<number>>
	readonly linked: ReadonlyArray<ReadonlySet<number>>
	readonly classes: ReadonlyArray<{
		readonly entries: ReadonlySet<number>
		readonly fixed: boolean
	}>
}

export const levelFacts = (c: TreeCase): LevelFacts => {
	const n = c.entries.length
	const member = (at: number, column: Column): string => `${at}.${column}`
	const ends = (cl: Clause): readonly [string, string] => [
		member(cl.from, cl.fromColumn),
		member(cl.to, cl.toColumn)
	]
	/**
	 * The level's clauses as the binding reads its WHERE, each conjunct once (sql/bind.ts conjunctsOf), in the WHERE's
	 * order: a clause of the entries, columns and operator of one before it is that one's conjunct, read once.
	 */
	const distinct = Arr.dedupeWith(
		c.clauses,
		(a, b) =>
			a.from === b.from &&
			a.to === b.to &&
			a.fromColumn === b.fromColumn &&
			a.toColumn === b.toColumn &&
			a.equal === b.equal
	)
	/**
	 * The columns the level fixes, as the binding takes them (sql/bind.ts levelFixes), each with the clause that fixes it,
	 * none for a fixed column's equality with $1: every fixed column, then, pass by pass over the clauses in the WHERE's
	 * order, each column an equality holds equal to a fixed one, by that equality, until a pass fixes none. Every column
	 * of the CTE's an identity equality's (`treeStatement`), each one the passes reach is fixed.
	 */
	const fixes = new Map<string, Clause | undefined>(
		Arr.map(c.fixed, (f) => [member(f.at, f.column), undefined] as const)
	)
	for (let grew = true; grew;) {
		grew = false
		for (const cl of distinct) {
			const [from, to] = ends(cl)
			const fixed = !cl.equal
				? undefined
				: !fixes.has(from) && fixes.has(to)
					? from
					: !fixes.has(to) && fixes.has(from)
						? to
						: undefined
			if (fixed !== undefined) {
				fixes.set(fixed, cl)
				grew = true
			}
		}
	}
	/** Whether an end of a clause reads $1 once each column the level fixes is read so, but the one it fixes itself. */
	const readAtValue = (cl: Clause) => (e: string) => fixes.has(e) && fixes.get(e) !== cl
	/**
	 * The one entry a clause reads once each column the level fixes is read as $1 but the one it fixes itself
	 * (sql/bind.ts Binder `#fixedLevel`): the other end's, where exactly one end reads $1; none where it reads both
	 * ends (`restated`), or neither, the clause then as it stands.
	 */
	const own = (cl: Clause): number | undefined => {
		const [from, to] = Arr.map(ends(cl), readAtValue(cl))
		return from === to ? undefined : from ? cl.to : cl.from
	}
	/**
	 * Whether a clause restates a fix: an equality reading $1 at both ends, `$1 = $1`, true of every row the fixes
	 * admit, which the binding states nowhere (sql/bind.ts restatesFix); an order reading both stands as written.
	 */
	const restated = (cl: Clause): boolean => cl.equal && Arr.every(ends(cl), readAtValue(cl))
	/**
	 * The columns of CTE scans the level states equal to $1: each fixed column, and each end of a clause read at the fixed
	 * values whose equality reads a scan's column alone, a member of the fixed value's class. One that reads a LATERAL
	 * derived table's alone is pushed into its query, and an order that reads one entry's alone is that entry's, each
	 * reading and linking nothing at the level.
	 */
	const stated: ReadonlyArray<readonly [number, Column]> = [
		...Arr.map(c.fixed, (f): readonly [number, Column] => [f.at, f.column]),
		...Arr.flatMap(distinct, (cl): ReadonlyArray<readonly [number, Column]> => {
			const at = own(cl)
			return at === undefined || !cl.equal || c.entries[at]?.kind !== "scan"
				? []
				: [at === cl.to ? [cl.to, cl.toColumn] : [cl.from, cl.fromColumn]]
		})
	]
	/**
	 * The clauses as they stand, none restating a fix: each moved into its LATERAL derived table, a lateral read, or the
	 * level's.
	 */
	const clauses = Arr.filter(distinct, (cl) => own(cl) === undefined && !restated(cl))
	const kept = Arr.filter(clauses, (cl) => c.entries[cl.to]?.kind === "scan")
	const pushed = Arr.map(
		c.entries,
		(e, at) =>
			new Set(Arr.flatMap(clauses, (cl) => (cl.to === at && e.kind !== "scan" ? [cl.from] : [])))
	)
	const reads = Arr.map(
		c.entries,
		(e, at) =>
			new Set([
				...(pushed[at] ?? []),
				...(e.kind === "perValue" && e.reads !== undefined ? [e.reads] : [])
			])
	)
	const parent = new Map<string, string>()
	const find = (k: string): string => {
		const p = parent.get(k)
		return p === undefined || p === k ? k : find(p)
	}
	const unite = (a: string, b: string): void => {
		const [ra, rb] = [find(a), find(b)]
		if (ra !== rb) {
			parent.set(ra, rb)
		}
	}
	for (const cl of kept) {
		if (cl.equal) {
			unite(member(cl.from, cl.fromColumn), member(cl.to, cl.toColumn))
		}
	}
	for (const [at, column] of stated) {
		unite(member(at, column), "fixed")
	}
	const members: ReadonlyArray<readonly [number, Column]> = [
		...Arr.flatMap(kept, (cl): ReadonlyArray<readonly [number, Column]> =>
			cl.equal
				? [
						[cl.from, cl.fromColumn],
						[cl.to, cl.toColumn]
					]
				: []
		),
		...stated
	]
	const byRoot = new Map<string, Set<number>>()
	for (const [at, column] of members) {
		byRoot.getOrInsertComputed(find(member(at, column)), () => new Set<number>()).add(at)
	}
	const classes = Arr.map([...byRoot], ([root, entries]) => ({
		entries,
		fixed: root === find("fixed")
	}))
	const partners = Array.from({ length: n }, () => new Set<number>())
	for (const cl of kept) {
		partners[cl.from]?.add(cl.to)
		partners[cl.to]?.add(cl.from)
	}
	const linked = Array.from({ length: n }, () => new Set<number>())
	const link = (a: number, b: number): void => {
		if (a !== b) {
			linked[a]?.add(b)
			linked[b]?.add(a)
		}
	}
	for (const [at, r] of reads.entries()) {
		for (const p of r) {
			link(p, at)
		}
	}
	for (const cl of kept) {
		link(cl.from, cl.to)
	}
	for (const k of classes) {
		for (const a of k.entries) {
			for (const b of k.entries) {
				link(a, b)
			}
		}
	}
	return { reads, pushed, partners, linked, classes }
}
