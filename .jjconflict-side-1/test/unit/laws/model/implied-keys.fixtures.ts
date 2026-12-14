/** What the property of implied-keys.test.ts reads: its box, each case's installation and what its DDL places on M. */

import { boolean, element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, String as Str } from "effect"
import { type Installation, installOptions } from "#compiler/physical/install/compile.ts"
import { Logic } from "#compiler/public/compute.ts"
import { bool, int4, natural, range } from "#compiler/public/fields.ts"
import {
	contained,
	key,
	on,
	pred,
	relation,
	schema,
	select,
	type Statement
} from "#compiler/public/schema.ts"
import type { SqlStatement, TableConstraint } from "#compiler/sql/ast.ts"
import { fixtureInstallation } from "#test/support/compile.ts"
import { Id } from "#test/support/ids.ts"
import { testKey } from "#test/support/kernel/key.ts"
import { installationNamesOf } from "#test/support/kernel/naming.ts"
import { owning } from "#test/support/policy.ts"

/**
 * The key M holds besides the projected one: its primary key over (owner, at), a candidate key there or over (x, at), or
 * none of them.
 */
type Base =
	| "primary key (owner, at)"
	| "candidate key (owner, at)"
	| "candidate key (x, at)"
	| "no key over (owner, at)"

/** The projected key's terms: each over pred(at), beside owner, owner and x, or x alone. */
type Terms = "owner, pred(at)" | "owner, x, pred(at)" | "x, pred(at)"

/** The facts the projected key holds apart: every fact of M, its live ones, or those whose x is 1, which fixes x. */
type Selection = "every fact" | "live facts" | "x = 1"

/** A case: M's other key, the projected key's terms, and the facts it selects. */
interface ImpliedCase {
	readonly base: Base
	readonly terms: Terms
	readonly selection: Selection
}

export const impliedGen: Gen<ImpliedCase> = (s) => ({
	base: s.draw(
		element<Base>([
			"primary key (owner, at)",
			"candidate key (owner, at)",
			"candidate key (x, at)",
			"no key over (owner, at)"
		])
	),
	terms: s.draw(element<Terms>(["owner, pred(at)", "owner, x, pred(at)", "x, pred(at)"])),
	selection: s.draw(element<Selection>(["every fact", "live facts", "x = 1"]))
})

export type ImpliedFeature =
	| "an implied key over the primary key"
	| "an implied key over a candidate key"
	| "an implied selected key"
	| "an implied key whose selection fixes a field of the implying key"
	| "a key no other implies"

/** M, keyed by (owner, at) or by id, with the key `c` states over pred(at). */
const statementsOf = (c: ImpliedCase) => {
	const M =
		c.base === "primary key (owner, at)"
			? relation("M", { id: Id, owner: Id, at: natural, x: int4, live: bool }, ["owner", "at"])
			: relation("M", { id: Id, owner: Id, at: natural, x: int4, live: bool }, ["id"])
	const side = (() => {
		switch (c.selection) {
			case "every fact":
				return M
			case "live facts":
				return select(M, (m) => m.live)
			case "x = 1":
				return select(M, (m) => Logic.eq(m.x, 1))
		}
	})()
	const projected = (() => {
		switch (c.terms) {
			case "owner, pred(at)":
				return key(on(side, "owner", pred("at")))
			case "owner, x, pred(at)":
				return key(on(side, "owner", "x", pred("at")))
			case "x, pred(at)":
				return key(on(side, "x", pred("at")))
		}
	})()
	const statements: ReadonlyArray<Statement> = [
		...(c.base === "candidate key (owner, at)" ? [key(on(M, "owner", "at"))] : []),
		...(c.base === "candidate key (x, at)" ? [key(on(M, "x", "at"))] : []),
		projected
	]
	return { M, statements }
}

/**
 * Where a key another key implies stands among the keys of the fixed-target box (`fixedTargetSchemaOf`): before the key
 * that implies it, after it, or nowhere.
 */
export type ImpliedAt = "before" | "after" | "absent"

export const impliedAts = ["before", "after", "absent"] as const satisfies ReadonlyArray<ImpliedAt>

/**
 * T keyed by id, with K, a key over its facts' of k 1 (owner, x), and K', one over its facts' of k 1 and positive n
 * (owner, x), which K implies, stated `at`; and A(o) contained in T's facts of k 1, positive n and x 1 at their owner, a
 * fixed target K and K' hold apart (laws/model/plan.ts fixedKeyOf), x fixed beyond its terms, whose shared reference
 * lands on K''s columns.
 */
export const fixedTargetSchemaOf = (at: ImpliedAt) => {
	const T = relation("T", { id: Id, owner: Id, x: int4, n: int4, k: int4 }, ["id"])
	const A = relation("A", { id: Id, o: Id }, ["id"])
	const k = key(
		on(
			select(T, (r) => Logic.eq(r.k, 1)),
			"owner",
			"x"
		)
	)
	const implied = key(
		on(
			select(T, (r) => Logic.and([Logic.eq(r.k, 1), Logic.gt(r.n, 0)])),
			"owner",
			"x"
		)
	)
	const target = select(T, (r) => Logic.and([Logic.eq(r.k, 1), Logic.gt(r.n, 0), Logic.eq(r.x, 1)]))
	const keys = at === "before" ? [implied, k] : at === "after" ? [k, implied] : [k]
	return schema("ImpliedTarget", [T, A], [...keys, contained(on(A, "o"), on(target, "owner"))])
}

/**
 * What the installation of `desc` places on each table, by its name: its UNIQUE constraints and unique indexes, PRIMARY
 * KEY apart, and its generated columns, each by its CREATE TABLE, its ALTER TABLEs and its CREATE UNIQUE INDEXes.
 */
export const placedOnEach = (
	desc: ReturnType<typeof fixedTargetSchemaOf>
): ReadonlyMap<string, { readonly uniques: number; readonly generated: number }> => {
	const owned = owning(desc)
	const result = fixtureInstallation(owned, installOptions(owned, testKey, "pinned"))
	if (!result.ok) {
		throw result.error
	}
	const placed = new Map<string, { uniques: number; generated: number }>()
	const at = (table: string) =>
		placed.getOrInsertComputed(table, () => ({ uniques: 0, generated: 0 }))
	for (const s of result.value.statements) {
		if (s.kind === "createTable") {
			at(s.table.name).uniques += Arr.filter(s.secondary, (k) => k.kind === "unique").length
			at(s.table.name).generated += Arr.filter(
				s.columns,
				(col) => col.generated.kind !== "plain"
			).length
		} else if (s.kind === "alterTable") {
			for (const a of s.actions) {
				if (a.kind === "addConstraint" && a.constraint.kind === "unique") {
					at(s.table.name).uniques += 1
				} else if (a.kind === "addColumn" && a.column.generated.kind !== "plain") {
					at(s.table.name).generated += 1
				}
			}
		} else if (s.kind === "createIndex" && s.unique) {
			at(s.table.name).uniques += 1
		}
	}
	return placed
}

/**
 * What the installation of case `c` places on M's table: its UNIQUE constraints, PRIMARY KEY apart, and its columns
 * generated over pred(at), each by its CREATE TABLE, its ALTER TABLEs and its CREATE UNIQUE INDEXes.
 */
export const placedOn = (
	c: ImpliedCase
): { readonly uniques: number; readonly predColumns: number } => {
	const { M, statements } = statementsOf(c)
	const owned = owning(schema("Implied", [M], statements))
	const result = fixtureInstallation(owned, installOptions(owned, testKey, "pinned"))
	if (!result.ok) {
		throw result.error
	}
	const installation: Installation = result.value
	const table = installationNamesOf(installation).table(M)
	const name = (t: { readonly name: string }) => t.name
	const isM = (s: SqlStatement): boolean =>
		(s.kind === "createTable" || s.kind === "alterTable" || s.kind === "createIndex") &&
		Str.endsWith(`"${name(s.table)}"`)(table)
	const unique = (k: TableConstraint): number => (k.kind === "unique" ? 1 : 0)
	const isPred = Str.startsWith("__pred_at")
	let uniques = 0
	let predColumns = 0
	for (const s of Arr.filter(installation.statements, isM)) {
		if (s.kind === "createTable") {
			uniques += Arr.reduce(s.secondary, 0, (n, k) => n + unique(k))
			predColumns += Arr.filter(s.columns, (col) => isPred(col.name)).length
		} else if (s.kind === "alterTable") {
			for (const a of s.actions) {
				if (a.kind === "addConstraint") {
					uniques += unique(a.constraint)
				} else if (a.kind === "addColumn" && isPred(a.column.name)) {
					predColumns += 1
				}
			}
		} else if (s.kind === "createIndex" && s.unique) {
			uniques += 1
		}
	}
	return { uniques, predColumns }
}

/**
 * Whether M's other key implies the projected key, the second implementation the planner's (laws/model/plan.ts
 * impliedKeysOf) is held to, from the terms and the selection alone: (owner, at) is read off owner and pred(at), at
 * being pred(at) + 1 wherever pred(at) is not NULL, so every key over owner and pred(at) is implied, a selection or a
 * further term holding apart no fewer rows of what (owner, at) holds apart; one over x and pred(at) leaves owner unread.
 * (x, at) is read off pred(at) and x, a term of the key or the field its selection fixes to 1, two rows of that selection
 * agreeing there.
 */
export const implied = (c: ImpliedCase): boolean => {
	switch (c.base) {
		case "primary key (owner, at)":
		case "candidate key (owner, at)":
			return c.terms !== "x, pred(at)"
		case "candidate key (x, at)":
			return c.terms !== "owner, pred(at)" || c.selection === "x = 1"
		case "no key over (owner, at)":
			return false
	}
}

/**
 * The scalar key M holds beside its range key: its primary key over owner, a candidate key there or over x, or none of
 * them.
 */
type RangedBase =
	| "primary key (owner)"
	| "candidate key (owner)"
	| "candidate key (x)"
	| "no key over owner or x"

/** The range key's terms: the range during beside owner, beside x, or alone. */
type RangedTerms = "owner, during" | "x, during" | "during"

/**
 * A case of the range key box: M's scalar key, the range key's terms, the facts it holds apart, and whether a coverage
 * of S's facts references its side, which only a key with a scalar term can be, a coverage grouping by one.
 */
interface RangedCase {
	readonly base: RangedBase
	readonly terms: RangedTerms
	readonly selection: Selection
	readonly covered: boolean
}

export const rangedGen: Gen<RangedCase> = (s) => {
	const base = s.draw(
		element<RangedBase>([
			"primary key (owner)",
			"candidate key (owner)",
			"candidate key (x)",
			"no key over owner or x"
		])
	)
	const terms = s.draw(element<RangedTerms>(["owner, during", "x, during", "during"]))
	const selection = s.draw(element<Selection>(["every fact", "live facts", "x = 1"]))
	return { base, terms, selection, covered: terms !== "during" && s.draw(boolean) }
}

export type RangedFeature =
	| "an implied range key over the primary key"
	| "an implied range key over a candidate key"
	| "an implied range key whose selection fixes a field of the implying key"
	| "an implied range key of its range alone"
	| "a declared range key"
	| "a range key a coverage references"
	| "a range key of its range alone no key implies, refused"
	| "a range key no key implies"

/**
 * M, keyed by owner or by id, with the key case `c` states over its side's (owner, during), (x, during) or during, and
 * S's facts at (o, s) or (n, s) covered by that side where `c` covers it. A key over every fact of M, its terms fields,
 * is a declared candidate key.
 */
const rangedSchemaOf = (c: RangedCase) => {
	const fields = { id: Id, owner: Id, x: int4, during: range(int4), live: bool }
	const M =
		c.base === "primary key (owner)"
			? relation("M", fields, ["owner"])
			: relation("M", fields, ["id"])
	const S = relation("S", { id: Id, o: Id, n: int4, s: range(int4) }, ["id"])
	const side = (() => {
		switch (c.selection) {
			case "every fact":
				return M
			case "live facts":
				return select(M, (m) => m.live)
			case "x = 1":
				return select(M, (m) => Logic.eq(m.x, 1))
		}
	})()
	const ranged = ((): ReadonlyArray<Statement> => {
		switch (c.terms) {
			case "owner, during":
				return [
					key(on(side, "owner", "during")),
					...(c.covered ? [contained(on(S, "o", "s"), on(side, "owner", "during"))] : [])
				]
			case "x, during":
				return [
					key(on(side, "x", "during")),
					...(c.covered ? [contained(on(S, "n", "s"), on(side, "x", "during"))] : [])
				]
			case "during":
				return [key(on(side, "during"))]
		}
	})()
	const statements: ReadonlyArray<Statement> = [
		...(c.base === "candidate key (owner)" ? [key(on(M, "owner"))] : []),
		...(c.base === "candidate key (x)" ? [key(on(M, "x"))] : []),
		...ranged
	]
	return schema("Ranged", [M, S], statements)
}

/**
 * What the installation of case `c` places on M's table, read off its law model: its WITHOUT OVERLAPS keys, whether it
 * holds a law column, and whether a UNIQUE or the primary key of M lists a law beside its own, the range key's where it
 * is implied; or that it is refused for an operation the compiler does not support.
 */
export type RangedPlaced =
	| { readonly kind: "refused" }
	| {
			readonly kind: "placed"
			readonly withoutOverlaps: number
			readonly lawColumns: boolean
			readonly listed: boolean
	  }

export const rangedPlacedOn = (c: RangedCase): RangedPlaced => {
	const owned = owning(rangedSchemaOf(c))
	const result = fixtureInstallation(owned, installOptions(owned, testKey, "pinned"))
	if (!result.ok) {
		if (result.error.reason._tag === "UnsupportedOperation") {
			return { kind: "refused" }
		}
		throw result.error
	}
	const onM = Arr.filter(
		Arr.map(result.value.laws.natives, (n) => n.object),
		(o) => o.relation.name === "M"
	)
	return {
		kind: "placed",
		withoutOverlaps: Arr.filter(onM, (o) => o.kind === "WithoutOverlaps").length,
		lawColumns: Arr.some(onM, (o) => o.kind === "LawColumn"),
		listed: Arr.some(
			onM,
			(o) => (o.kind === "PrimaryKey" || o.kind === "Unique") && o.lawIds.length > 1
		)
	}
}

/**
 * Whether M's scalar key implies the range key, the second implementation the planner's (laws/model/plan.ts
 * impliedKeysOf) is held to, from its terms, its selection and its coverage alone: a key over every fact is a declared
 * candidate key, always kept, and one a coverage references is kept for the PERIOD foreign key it needs; otherwise
 * owner implies it where owner is a term, and x where x is one or its selection fixes x, two rows of it agreeing there.
 */
export const rangedImplied = (c: RangedCase): boolean => {
	if (c.selection === "every fact" || c.covered) {
		return false
	}
	switch (c.base) {
		case "primary key (owner)":
		case "candidate key (owner)":
			return c.terms === "owner, during"
		case "candidate key (x)":
			return c.terms === "x, during" || c.selection === "x = 1"
		case "no key over owner or x":
			return false
	}
}

/**
 * Whether the installation of case `c` is refused: a key of its range alone over a selected side, which no write's
 * probe or pair check reads the selection of (laws/model/uniques.ts rangeObject), is refused where it places its
 * WITHOUT OVERLAPS, which is where no key implies it.
 */
export const rangedRefused = (c: RangedCase): boolean =>
	c.terms === "during" && c.selection !== "every fact" && !rangedImplied(c)
