/**
 * A level's memberships as a set (sql/ast.ts Among): each membership's identity, the one test of whether two of a level
 * are one, and the core a builder restricts by memberships, each once.
 */

import type { Among, Select, SelectCore } from "#compiler/sql/ast.ts"
import { amongRows, exprText, structuralText } from "#compiler/sql/build.ts"
import { identityHooks, transformSelect } from "#compiler/sql/transform.ts"

/**
 * The aliases the FROM sources of `rows` declare (sql/ast.ts FromSource), at any depth, each its place among them, `#0`
 * on, in the order the walk meets them (sql/transform.ts Transform).
 */
const declaredPlaces = (rows: Select): ReadonlyMap<string, string> => {
	const places = new Map<string, string>()
	transformSelect(rows, {
		...identityHooks,
		fromSource: (source) => {
			if (source.alias !== undefined && !places.has(source.alias)) {
				places.set(source.alias, `#${places.size}`)
			}
			return source
		}
	})
	return places
}

/** Each membership's identity (`amongIdentity`), written once per membership, which no pass alters. */
const amongIdentities = new WeakMap<Among, string>()

/**
 * A membership's identity (sql/ast.ts Among): its columns' texts and operators' schemas, in order, and the text of its
 * rows' query (sql/build.ts amongRows) with each alias its rows declare written as its place among them. A lowering
 * reads each statement of a membership's rows under an alias of its own (lower/conservative/context.ts restrictedBy),
 * which no reference outside the rows names, so two statements of one membership, the same columns among the same rows,
 * are one identity, and any two that differ elsewhere two.
 */
export const amongIdentity = (among: Among): string =>
	amongIdentities.getOrInsertComputed(among, (a) => {
		const query = amongRows(a)
		const places = declaredPlaces(query)
		const rows = transformSelect(query, {
			...identityHooks,
			expr: (e) => {
				if (e.kind !== "column" || e.table === undefined) {
					return e
				}
				const table = places.get(e.table)
				return table === undefined ? e : { ...e, table }
			},
			fromSource: (source) => {
				const alias = source.alias === undefined ? undefined : places.get(source.alias)
				return alias === undefined ? source : { ...source, alias }
			}
		})
		return structuralText([a.columns.map((c) => [exprText(c.expr), c.schema ?? null]), rows])
	})

/**
 * Each of `among` once, the first of each identity (`amongIdentity`), in order. A level's memberships are a set: a
 * membership restricts a row to the rows it reads, which one statement reads alike wherever it reads them (a CTE whose
 * query holds a VOLATILE call PostgreSQL computes once, subselect.c SS_process_ctes), so a second statement of one
 * restricts nothing the first does not.
 */
export const distinctAmong = (among: ReadonlyArray<Among>): ReadonlyArray<Among> => {
	const seen = new Set<string>()
	return among.filter((a) => {
		const identity = amongIdentity(a)
		if (seen.has(identity)) {
			return false
		}
		seen.add(identity)
		return true
	})
}

/**
 * The core `c` restricted by the memberships `among` too (sql/ast.ts Among), each a conjunct of its level after the
 * ones it holds, a set (`distinctAmong`): one it holds already it holds once. `c` itself where `among` is none.
 */
export const withAmong = <C extends SelectCore>(c: C, among: ReadonlyArray<Among>): C =>
	among.length === 0 ? c : { ...c, among: distinctAmong([...c.among, ...among]) }
