/**
 * A level's memberships as a set (sql/ast.ts Among): each membership's identity, the one test of whether two of a level
 * are one, and the core a builder restricts by memberships, each once.
 */

import type { Among, FromSource, SelectCore } from "#compiler/sql/ast.ts"
import { exprText } from "#compiler/sql/build.ts"

/** Each kind of FROM source (sql/ast.ts FromSource), every one of which declares the alias its level reads it under. */
const fromSourceKinds: Readonly<Record<FromSource["kind"], true>> = {
	table: true,
	read: true,
	probe: true,
	cte: true,
	transition: true,
	enclosing: true,
	derived: true,
	function: true,
	arrays: true,
	values: true,
	context: true
}

/** The alias `v` declares where it is a FROM source (sql/ast.ts FromSource), undefined for any other value. */
const declaredAlias = (v: unknown): string | undefined =>
	typeof v === "object" &&
	v !== null &&
	"kind" in v &&
	typeof v.kind === "string" &&
	Object.hasOwn(fromSourceKinds, v.kind) &&
	"alias" in v &&
	typeof v.alias === "string"
		? v.alias
		: undefined

/** Each membership's identity (`amongIdentity`), written once per membership, which no pass alters. */
const amongIdentities = new WeakMap<Among, string>()

/**
 * A membership's identity (sql/ast.ts Among): its columns' texts and operators' schemas, in order, and its rows' text
 * with each alias its rows declare written as its place among them. A lowering reads each statement of a membership's
 * rows under an alias of its own (lower/conservative/context.ts restrictedBy), which no reference outside the rows
 * names, so two statements of one membership, the same columns among the same rows, are one identity, and any two that
 * differ elsewhere two.
 */
export const amongIdentity = (among: Among): string =>
	amongIdentities.getOrInsertComputed(among, (a) => {
		const places = new Map<string, string>()
		JSON.stringify(a.rows, (_, v: unknown) => {
			const alias = declaredAlias(v)
			if (alias !== undefined && !places.has(alias)) {
				places.set(alias, `#${places.size}`)
			}
			return typeof v === "bigint" ? `${v}n` : v
		})
		const rows = JSON.stringify(a.rows, (_, v: unknown) => {
			if (typeof v === "bigint") {
				return `${v}n`
			}
			if (typeof v !== "object" || v === null || !("kind" in v)) {
				return v
			}
			if (v.kind === "column" && "table" in v && typeof v.table === "string") {
				const place = places.get(v.table)
				return place === undefined ? v : { ...v, table: place }
			}
			const alias = declaredAlias(v)
			return alias === undefined ? v : { ...v, alias: places.get(alias) }
		})
		return JSON.stringify([a.columns.map((c) => [exprText(c.expr), c.schema ?? null]), rows])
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
