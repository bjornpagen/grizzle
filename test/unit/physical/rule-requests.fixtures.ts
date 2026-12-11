/** What the properties of rule-requests.test.ts read: its space and its judge. */

import { assert } from "@bjornpagen/testing/assert"
import { boolean, element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Order } from "effect"
import { type PlannedIndex } from "#compiler/physical/indexes/engine.ts"
import { installOptions } from "#compiler/physical/install/compile.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import {
	contained,
	derived,
	key,
	mutable,
	on,
	relation,
	schema,
	unit
} from "#compiler/public/schema.ts"
import { keyTermText } from "#compiler/sql/requests.ts"
import { succeeded } from "#test/support/assert.ts"
import { fixtureInstallation } from "#test/support/compile.ts"
import { owning } from "#test/support/policy.ts"

/** The columns D joins T and U by beside their unit, `package`: g, h, or both. */
type Join = "g" | "h" | "gh"

/**
 * One case: whether T and U sit in the sealed unit of their package, so D, unit-local, is stored and kept by an upkeep
 * that reads each package its transaction founds, or are mutable, T and U in the unit of their package and S in the
 * unit of its pack, so D reads the rows of two units, is live, and the containment over it is probed; the columns D
 * joins T and U by beside `package`; whether D holds U's w to a literal; whether a second rule reads U across units,
 * E's g of every U row held in Q, keyed by g alone and mutable in the unit of its g, whose probes of Q's deletes read U
 * by g, every unit's rows of it; and whether U declares a key over g alone, which a read of U that binds g looks it up
 * by, a key its unit does not lead.
 */
interface Shape {
	readonly sealed: boolean
	readonly join: Join
	readonly literal: boolean
	readonly crossing: boolean
	readonly keyedByG: boolean
}

export const shapeGen: Gen<Shape> = (s) => ({
	sealed: s.draw(boolean),
	join: s.draw(element<Join>(["g", "h", "gh"])),
	literal: s.draw(boolean),
	crossing: s.draw(boolean),
	keyedByG: s.draw(boolean)
})

export type Reached =
	| "an upkeep's read by a join"
	| "a probe's read by a join"
	| "an upkeep's read beside a read across units"
	| "an upkeep's read by a key its unit does not lead"

/** The columns of the join, beside `package`. */
const joinColumns = (join: Join): ReadonlyArray<"g" | "h"> => (join === "gh" ? ["g", "h"] : [join])

/**
 * The schema of a shape: T and U keyed by their unit, `package`, then a column of their own, S by its pack and x, and
 * D, T's x of each T row and U row that agree on the join, of one package where T and U are sealed, so D is stored in
 * their unit, and of any two where they are mutable, so D is live, held in S at its pack.
 */
export const schemaOf = (shape: Shape) => {
	const T = relation("T", { package: int4, id: int4, g: int4, h: int4, x: int4 }, ["package", "id"])
	const U = relation("U", { package: int4, id: int4, g: int4, h: int4, w: int4 }, ["package", "id"])
	const S = relation("S", { pack: int4, x: int4 }, ["pack", "x"])
	const Q = relation("Q", { g: int4 }, ["g"])
	const keyedByG = shape.keyedByG ? [key(on(U, "g"))] : []
	const Base = shape.sealed
		? schema(
				"rule_requests",
				[T, U, S, Q],
				[
					...keyedByG,
					unit.sealed("Package", { package: int4 }, "keyed"),
					unit("Gs", { g: int4 }, "keyed"),
					mutable(Q)
				]
			)
		: schema(
				"rule_requests",
				[T, U, S, Q],
				[
					...keyedByG,
					unit("Package", { package: int4 }, "keyed"),
					unit("Packs", { pack: int4 }, "keyed"),
					unit("Gs", { g: int4 }, "keyed"),
					mutable(T),
					mutable(U),
					mutable(S),
					mutable(Q)
				]
			)
	const D = derived(
		"D",
		query(Base).rule((r) => {
			const { package: packageNo, g, h, x } = v(T, "t")
			const joined = shape.join === "g" ? { g } : shape.join === "h" ? { h } : { g, h }
			const together = shape.sealed ? { package: packageNo } : {}
			return r
				.match(T, { package: packageNo, ...joined, x })
				.match(U, { ...together, ...joined, ...(shape.literal ? { w: 1 } : {}) })
				.find({ package: packageNo, x })
		})
	)
	const E = derived(
		"E",
		query(Base).rule((r) => {
			const { g } = v(U, "u")
			return r.match(U, { g }).find({ g })
		})
	)
	return shape.crossing
		? schema.extend(
				[Base],
				"rule_requests_1",
				[D, E],
				[contained(on(D, "package", "x"), on(S, "pack", "x")), contained(on(E, "g"), on(Q, "g"))]
			)
		: schema.extend(
				[Base],
				"rule_requests_1",
				[D],
				[contained(on(D, "package", "x"), on(S, "pack", "x"))]
			)
}

/** The fields an index's keys name, in index order. */
const fieldsOf = (index: PlannedIndex): ReadonlyArray<string> =>
	Arr.map(index.keys, (k) => keyTermText(k.column))

/** Whether a read of U by the join looks it up by its key over g alone, a key its unit does not lead. */
const byKeyOfG = (shape: Shape): boolean => shape.keyedByG && shape.join !== "h"

/** The reads a judged statement makes (`judged`): a relation and the columns it is read by. */
interface Read {
	readonly relation: string
	readonly fields: ReadonlyArray<string>
}

/**
 * The reads of `shape`'s judged statements. Each probe reads the relation it joins the delta's rows to by the join's
 * columns, U also by its literal w, or U by its key over g alone where it declares one and the join binds g. D's upkeep
 * reads each package its transaction founds as a chain from the unit (analysis/theory/navigate.ts): first the relation
 * the unit and the literals bind most, U at the unit and its w where D holds it to a literal, then T at each of its
 * rows by the join's columns and `package`, its removal reading T at a stored row's x too, so one index of T by those
 * and x serves both; where no literal binds U, T is a range of its key's index at the unit and U is read at each of its
 * rows by the join's columns and `package`, or by its key over g alone where it declares one and the join binds g,
 * whose removal reads T at the unit and a stored row's x.
 */
const readsOf = (shape: Shape): ReadonlyArray<Read> => {
	const across = joinColumns(shape.join)
	const joined = ["package", ...across]
	if (!shape.sealed) {
		return [
			{
				relation: "U",
				fields: byKeyOfG(shape) ? ["g"] : [...across, ...(shape.literal ? ["w"] : [])]
			},
			{ relation: "T", fields: across }
		]
	}
	if (shape.literal) {
		return [
			{ relation: "U", fields: ["package", "w"] },
			{ relation: "T", fields: [...joined, "x"] }
		]
	}
	return byKeyOfG(shape)
		? [
				{ relation: "U", fields: ["g"] },
				{ relation: "T", fields: ["package", "x"] }
			]
		: [{ relation: "U", fields: joined }]
}

/**
 * Judges the indexes of `shape`'s installation: each read its judged statements make (`readsOf`) is a lookup an index
 * of exactly its columns serves. A read of the upkeep of D, stored in the sealed unit of its package, binds its unit, so
 * every index the upkeep creates for its requests leads with `package` (physical/ddl/rules.ts unitLead), never one
 * another column leads, which a probe's read of U by g across every unit (E in Q) would share, and its read by U's key
 * over g asks for no index, the key's own serving it.
 */
export const judged = (shape: Shape, note: (r: Reached) => void): void => {
	const owned = owning(schemaOf(shape))
	const installation = succeeded(fixtureInstallation(owned, installOptions(owned, "pinned")))
	for (const read of readsOf(shape)) {
		const serving = Arr.filter(
			installation.indexes,
			(index) =>
				index.relation === read.relation &&
				index.method === "btree" &&
				Arr.join(Arr.sort(fieldsOf(index), Order.String), ",") ===
					Arr.join(Arr.sort(read.fields, Order.String), ",")
		)
		assert.ok(
			serving.length > 0,
			`${read.relation} is read by (${Arr.join(read.fields, ", ")}), a read of ${shape.sealed ? "D's upkeep" : "a probe's chain"}, so an index of exactly those columns serves it`
		)
	}
	if (!shape.sealed) {
		note("a probe's read by a join")
		return
	}
	assert.ok(
		Arr.some(installation.laws.theory.upkeeps, (u) => String(u.relation) === "D"),
		"D, unit-local over the sealed unit of its package, is stored and kept by its upkeep"
	)
	for (const index of installation.indexes) {
		const asked = Arr.some(
			index.requests,
			(r) =>
				r.role === "lawMaintenance" &&
				r.justification.kind === "enforcement" &&
				String(r.justification.of) === "D"
		)
		if (index.index.kind === "created" && asked) {
			assert.equal(
				fieldsOf(index)[0],
				"package",
				`${index.relation}(${Arr.join(fieldsOf(index), ", ")}), an index D's upkeep asks for, leads with its unit's key`
			)
		}
	}
	note(
		shape.crossing ? "an upkeep's read beside a read across units" : "an upkeep's read by a join"
	)
	if (byKeyOfG(shape) && !shape.literal) {
		note("an upkeep's read by a key its unit does not lead")
	}
}
