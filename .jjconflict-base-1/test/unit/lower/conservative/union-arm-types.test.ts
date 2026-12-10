/**
 * A union's column every arm delivers at the column's own type stands bare in every arm and over the union, and any
 * other is delivered at one explicit type, its base, each arm that delivers it at another type casting it there and the
 * union's column cast back to its type once (lower/conservative/union/arms.ts armsColumns). PostgreSQL types a set
 * operation's column by the one type every arm delivers it at, a domain included, so a column every arm reads from a
 * stored column of its domain is delivered at that domain with no cast: a reader's equality on it, which PostgreSQL
 * pushes into each arm of a view it may flatten, reaches each arm's stored column as it is, which the arm's index
 * serves. A cast of the arms' column to its base and of the union's back to its domain is a CoerceToDomain over the
 * relabel, an expression no index of the arm's column matches where the domain holds a constraint: PostgreSQL 19.0's
 * generic plan of `SELECT * FROM w WHERE n = $1` over a plain view w of a UNION of two tables, each holding an indexed n
 * of a domain nat over bigint CHECK (VALUE >= 0), seeks each table's index (`Index Scan using a_n on a`, `Index Cond:
 * ((n)::bigint = ($1)::bigint)`) where the arms deliver n bare, and scans both whole (`Seq Scan on a`, `Filter:
 * ((((n)::bigint)::nat)::bigint = ($1)::bigint)`) where they deliver it at bigint under a closing `::nat`; a domain of
 * no constraint, as Id's, its planner relabels, and seeks either way.
 *
 * Property: over the box, the role reader's read of W, a union of A's arm and B's, installed as its view, casts W's id,
 * which both arms read stored, nowhere, and W's n nowhere where both arms read it stored; where one arm delivers n by a
 * literal, the arm that reads it stored casts it to bigint and the view casts the union's n to natural's domain once;
 * where both arms deliver it by a literal, W's n is a bigint, cast to natural's domain nowhere and as a column to
 * nothing.
 *
 * Oracle: the specification of PostgreSQL 19.0's typing of a set operation's columns (the one type all its arms deliver,
 * a domain included; otherwise their common type, each domain read as its base), the planner's matching of an index to
 * an equality, as its EXPLAIN reads them above.
 *
 * Inputs, exhaustive: each arm delivers n by its relation's stored natural or by the literal 0n.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	type InstalledView,
	installedViewOf,
	shapeGen
} from "#test/unit/lower/conservative/union-arm-types.fixtures.ts"

type Feature =
	| "both arms read n stored"
	| "one arm delivers n by a literal"
	| "both arms deliver n by a literal"

/** The casts of `view`'s text to the printed type `type`, and among them those of a column it reads. */
const castsTo = (view: InstalledView, type: string) => {
	const all = Arr.filter(view.casts, (c) => c.type === type)
	return { all: all.length, ofColumn: Arr.filter(all, (c) => c.ofColumn).length }
}

/**
 * A union's column every arm delivers at its own type is read bare, and any other at its base under one closing cast.
 */
export const aUnionsColumnEveryArmDeliversAtItsOwnTypeIsReadBareAndAnyOtherAtItsBaseUnderOneClosingCast =
	property.exhaust(shapeGen, {
		needs: {},
		situations: [
			"both arms read n stored",
			"one arm delivers n by a literal",
			"both arms deliver n by a literal"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (shape) =>
			Effect.map(installedViewOf(shape), (view) => {
				const { id, n } = view.domains
				assert.deepEqual(
					[castsTo(view, id.domain).all, castsTo(view, id.base).all],
					[0, 0],
					"W's id, both arms' stored Id, cast to its domain or its base"
				)
				const stored = Arr.filter([shape.first, shape.second], (arm) => arm === "stored").length
				const toDomain = castsTo(view, n.domain).all
				const toBase = castsTo(view, n.base)
				switch (stored) {
					case 2:
						c.note("both arms read n stored")
						assert.deepEqual(
							[toDomain, toBase.all],
							[0, 0],
							"W's n, both arms' stored natural, cast to its domain or its base"
						)
						return
					case 1:
						c.note("one arm delivers n by a literal")
						assert.deepEqual(
							[toDomain, toBase.ofColumn],
							[1, 1],
							"W's n cast to natural's domain over the union, and the stored arm's n to bigint"
						)
						return
					default:
						c.note("both arms deliver n by a literal")
						assert.deepEqual(
							[toDomain, toBase.ofColumn],
							[0, 0],
							"W's n, a bigint, cast to natural's domain, or as a column to bigint"
						)
				}
			}),
		oracle: {
			kind: "specification",
			name: "PostgreSQL 19.0's typing of a set operation's columns and its planner's matching of an index to an equality, as its EXPLAIN reads them"
		},
		box: "a union of two relations' arms keyed by an Id, each arm delivering a natural n by its stored column or by the literal 0n",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/conservative/union/arms.ts",
				original: "\tconst bare = new Set(heading.filter(own).map((c) => c.name))\n",
				replacement: "\tconst bare = new Set<string>()\n",
				why: "No column stands bare: every arm casts each refined column to its base and the view casts the union's back to its domain, the CoerceToDomain over a relabel no index of an arm's column matches, so a reader's equality on W's id scans each arm whole."
			},
			{
				file: "packages/engine/src/lower/conservative/union/arms.ts",
				original: "\t\treturn typed.every(({ map, at }) => {\n",
				replacement: "\t\treturn typed.slice(0, 1).every(({ map, at }) => {\n",
				why: "A column stands bare where its first arm alone delivers it at its own type: beside a literal arm, the stored arm's natural stands bare and the literal's bigint beside it, so PostgreSQL resolves the union's n to their common type, bigint, by its own rule, where grizzle states it."
			}
		]
	})
