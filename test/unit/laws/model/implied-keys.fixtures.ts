/** What the property of implied-keys.test.ts reads: its box, each case's installation and what its DDL places on M. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, String as Str } from "effect"
import { type Installation, installOptions } from "#compiler/physical/install/compile.ts"
import { compileInstallation } from "#compiler/program/install.ts"
import { bool, int4, natural } from "#compiler/public/fields.ts"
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
import { Id } from "#test/support/ids.ts"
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
				return select(M, (m) => m.eq(m.x, 1))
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
			select(T, (r) => r.eq(r.k, 1)),
			"owner",
			"x"
		)
	)
	const implied = key(
		on(
			select(T, (r) => r.and([r.eq(r.k, 1), r.gt(r.n, 0)])),
			"owner",
			"x"
		)
	)
	const target = select(T, (r) => r.and([r.eq(r.k, 1), r.gt(r.n, 0), r.eq(r.x, 1)]))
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
	const result = compileInstallation(owned, installOptions(owned))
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
				(col) => col.generated !== undefined
			).length
		} else if (s.kind === "alterTable") {
			for (const a of s.actions) {
				if (a.kind === "addConstraint" && a.constraint.kind === "unique") {
					at(s.table.name).uniques += 1
				} else if (a.kind === "addColumn" && a.column.generated !== undefined) {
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
	const result = compileInstallation(owned, installOptions(owned))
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
