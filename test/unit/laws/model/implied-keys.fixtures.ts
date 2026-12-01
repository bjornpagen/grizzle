/** What the property of implied-keys.test.ts reads: its box, each case's installation and what its DDL places on M. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, String as Str } from "effect"
import { type Installation, installOptions } from "#compiler/physical/install/compile.ts"
import { compileInstallation } from "#compiler/program/install.ts"
import { bool, int4, natural } from "#compiler/public/fields.ts"
import { key, on, pred, relation, schema, select, type Statement } from "#compiler/public/schema.ts"
import type { SqlStatement, TableConstraint } from "#compiler/sql/ast.ts"
import { Id } from "#test/support/ids.ts"
import { installationNamesOf } from "#test/support/kernel/naming.ts"
import { owning } from "#test/support/policy.ts"

/** The key M holds besides the projected one: its primary key over (owner, at), a candidate key there, or neither. */
export type Base =
	| "primary key (owner, at)"
	| "candidate key (owner, at)"
	| "no key over (owner, at)"

/** The projected key's terms: each over pred(at), beside owner, owner and x, or x alone. */
export type Terms = "owner, pred(at)" | "owner, x, pred(at)" | "x, pred(at)"

/** A case: M's other key, the projected key's terms, and whether it selects M's live facts. */
export interface ImpliedCase {
	readonly base: Base
	readonly terms: Terms
	readonly selected: boolean
}

export const impliedGen: Gen<ImpliedCase> = (s) => ({
	base: s.draw(
		element<Base>([
			"primary key (owner, at)",
			"candidate key (owner, at)",
			"no key over (owner, at)"
		])
	),
	terms: s.draw(element<Terms>(["owner, pred(at)", "owner, x, pred(at)", "x, pred(at)"])),
	selected: s.draw(element([false, true]))
})

export type ImpliedFeature =
	| "an implied key over the primary key"
	| "an implied key over a candidate key"
	| "an implied selected key"
	| "a key no other implies"

/** M, keyed by (owner, at) or by id, with the key `c` states over pred(at). */
const statementsOf = (c: ImpliedCase) => {
	const M =
		c.base === "primary key (owner, at)"
			? relation("M", { id: Id, owner: Id, at: natural, x: int4, live: bool }, ["owner", "at"])
			: relation("M", { id: Id, owner: Id, at: natural, x: int4, live: bool }, ["id"])
	const side = c.selected ? select(M, (m) => m.eq(m.live, true)) : M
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
		projected
	]
	return { M, statements }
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
 * keyImplies) is held to, from the terms alone: (owner, at) is read off owner and pred(at), at being pred(at) + 1
 * wherever pred(at) is not NULL, so every key over owner and pred(at) is implied, a selection or a further term holding
 * apart no fewer rows of what (owner, at) holds apart; one over x and pred(at) leaves owner unread.
 */
export const implied = (c: ImpliedCase): boolean =>
	c.base !== "no key over (owner, at)" && c.terms !== "x, pred(at)"
