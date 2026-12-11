/** What the properties of levels.test.ts read: its spaces, models and helpers. */

import type * as Result from "@bjornpagen/grizzle-text/base/result"
import { defined } from "@bjornpagen/testing/assert"
import { boolean, element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Order } from "effect"
import type { CompileError } from "#compiler/core/errors.ts"
import { firstCodebook } from "#compiler/ir/codes.ts"
import { completeInstallOptions } from "#compiler/physical/complete.ts"
import type { Installation } from "#compiler/physical/install/compile.ts"
import { compileInstallation } from "#compiler/program/install.ts"
import { drawn, natural } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { derived, key, on, relation, schema, unit } from "#compiler/public/schema.ts"
import { logicValue } from "#compiler/query/build/logic.ts"
import { installationsOf, type Owned, own, rostersOf } from "#compiler/schema/own.ts"
import { schemaDescOf } from "#compiler/schema/schema.ts"
import {
	checkBuilder,
	containedBuilder,
	countedBuilder,
	finBuilder,
	keyBuilder,
	mutableBuilder,
	onBuilder,
	raceBuilder,
	selectBuilder
} from "#compiler/schema/statements.ts"
import type { AnySchema } from "#compiler/types/schema/schema.ts"
import type { Statement } from "#compiler/types/schema/statements.ts"
import { Id } from "#test/support/ids.ts"

const A = relation("A", { id: Id, x: Id, y: Id, n: natural }, ["id"])

const L = relation("L", { id: Id, owner: Id }, ["id"])

/** Lo, A's key over x, and the unit of a row's id, which every relation of both levels, each keyed by its id, sits in:
 * a unit is stated at or below every relation under it. */
const Lo = schema("Lo", [A, L], [key(on(A, "x")), unit("Entity", { id: Id }, "keyed")])

const C = relation("C", { id: Id, a: Id, n: natural }, ["id"])

const U = relation("U", { id: Id, count: drawn(natural) }, ["id"])

/** An upper relation keyed by no id, so in no unit and immutable: a target no write changes, which a lower source may
 * be contained in (schema/own.ts checkLevels), where a target in Entity is one a unit's delete removes. */
const F = relation("F", { f: Id, n: natural }, ["f"])

const UM = relation("UM", { id: Id, owner: Id }, ["id"])

/** Where a side reads: an upper or a lower relation. */
const places = ["upper", "lower"] as const

type Place = (typeof places)[number]

/** The fields of A a lower target names: its primary key, its candidate key, and a field no key holds. */
const targetFields = ["id", "x", "y"] as const

type TargetField = (typeof targetFields)[number]

/** The statements a shape states, each a kind of law. */
const kinds = ["key", "check", "mutable", "race", "counted", "contained"] as const

export type Situation =
	| "admitted"
	| "refused"
	| "a lower source admitted"
	| "a lower target admitted"
	| "a lower check admitted"
	| "a selected lower source admitted"
	| "a lower source into a selected target admitted"
	| "a lower target selected beyond constants admitted"

type Shape =
	| { readonly kind: "key" | "check" | "mutable" | "race" | "counted"; readonly place: Place }
	| {
			readonly kind: "contained"
			readonly source: { readonly place: Place; readonly selected: boolean }
			readonly target:
				| { readonly place: "lower"; readonly selected: boolean; readonly field: TargetField }
				| { readonly place: "upper"; readonly selected: boolean }
	  }

/**
 * A shape drawn: a law of each kind over either level, and a containment from C.a or A.x, every fact or a selection,
 * into A at each of its three fields, every fact or a selection, or into F's primary key, an upper relation no write
 * changes, every fact or a selection.
 */
export const shapeGen: Gen<Shape> = (source) => {
	const kind = source.draw(element(kinds))
	switch (kind) {
		case "key":
		case "check":
		case "mutable":
		case "race":
		case "counted":
			return { kind, place: source.draw(element(places)) }
		case "contained": {
			const from = { place: source.draw(element(places)), selected: source.draw(boolean) }
			const into = source.draw(element(places))
			return {
				kind,
				source: from,
				target:
					into === "upper"
						? { place: into, selected: source.draw(boolean) }
						: {
								place: into,
								selected: source.draw(boolean),
								field: source.draw(element(targetFields))
							}
			}
		}
	}
}

export const shapeText = (s: Shape): string => {
	switch (s.kind) {
		case "key":
		case "check":
		case "mutable":
		case "race":
		case "counted":
			return `${s.kind} over the ${s.place} level`
		case "contained":
			return `contained ${s.source.selected ? "selected " : ""}${s.source.place === "upper" ? "C.a" : "A.x"} into ${
				s.target.place === "upper"
					? `${s.target.selected ? "selected " : ""}F.f`
					: `${s.target.selected ? "selected " : ""}A.${s.target.field}`
			}`
	}
}

/** A relation's side over `field`, every fact or its facts with n at most 3, a selection that fixes no field. */
const sideOf = (r: typeof A | typeof C | typeof F, selected: boolean, field: string) =>
	onBuilder(selected ? selectBuilder(r, (row: SmallRow) => logicValue.le(row.n, 3n), []) : r, [
		field
	])

/** A row of A or C as a selection reads it: its n. */
interface SmallRow {
	readonly n: unknown
}

/**
 * The statement a shape states at Up, built through the runtime builders a JavaScript caller reaches, so every shape,
 * the refused ones among them, is the description ownership judges.
 */
export const statementOf = (s: Shape): Statement => {
	switch (s.kind) {
		case "key":
			return keyBuilder(onBuilder(s.place === "lower" ? A : C, ["n"]), [])
		case "check":
			return checkBuilder(
				"Small",
				s.place === "lower" ? A : C,
				(row: SmallRow) => logicValue.le(row.n, 10n),
				[]
			)
		case "mutable":
			return mutableBuilder(s.place === "lower" ? A : C, [])
		case "race":
			return raceBuilder(s.place === "lower" ? A : C, [])
		case "counted":
			return countedBuilder(
				onBuilder(s.place === "lower" ? L : UM, ["owner"]),
				finBuilder(U, "count", []),
				[]
			)
		case "contained": {
			const source =
				s.source.place === "upper"
					? sideOf(C, s.source.selected, "a")
					: sideOf(A, s.source.selected, "x")
			return containedBuilder(
				source,
				s.target.place === "upper"
					? sideOf(F, s.target.selected, "f")
					: sideOf(A, s.target.selected, s.target.field),
				[]
			)
		}
	}
}

/**
 * The oracle: the lower relation the statement reaches against the rule, none where it is admitted. A containment
 * reaches a lower relation on one side, its other side upper, selected or not, into a lower target only at a key
 * (A.id, its primary key, or A.x, the key Lo declares), never at y, which no key holds; a lower source only into a
 * target no write changes, F, never into A, which sits in Entity, whose delete removes its rows.
 */
export const levelRefusedAt = (s: Shape): string | undefined => {
	switch (s.kind) {
		case "check":
			return undefined
		case "key":
		case "mutable":
		case "race":
			return s.place === "lower" ? "A" : undefined
		case "counted":
			return s.place === "lower" ? "L" : undefined
		case "contained": {
			const { source, target } = s
			if (source.place === "lower") {
				return target.place === "lower" ? "A" : undefined
			}
			return target.place === "lower" && target.field === "y" ? "A" : undefined
		}
	}
}

/** The upper level over Lo stating `statement`, owned. */
export const ownedUp = (statement: Statement) => {
	const Up: AnySchema = schema.extend([Lo], "Up", [C, F, U, UM], [statement])
	return own(defined(schemaDescOf(Up), "Up's description"))
}

/** P, a relation of Mid, its y contained in Ay's: a rule over a query, which the judge holds by probes. */
const P = relation("P", { id: Id, y: Id }, ["id"])

/** Ay, Mid's view of each row of Lo's A at its y. */
const Ay = derived(
	"Ay",
	query(Lo).rule((r) => {
		const { id, y } = v(A, "a")
		return r.match(A, { id, y }).find({ id, y })
	})
)

/** Mid over Lo: P's y contained in Ay's, whose judge probes Lo's A at y. */
const Mid = schema.extend(
	[Lo],
	"Mid",
	[P, Ay],
	[containedBuilder(onBuilder(P, ["y"]), onBuilder(Ay, ["y"]), [])]
)

/**
 * The levels of the judged box, each owned alone: Lo; Mid over it, with a rule the judge holds over a lower relation
 * (Mid); and Up over Mid stating the shape's statement, U among its relations only for a counted family, the one
 * statement that names U's drawn count.
 */
export const judgedLevels = (shape: Shape) => ({
	lo: own(defined(schemaDescOf(Lo), "Lo's description")),
	mid: own(defined(schemaDescOf(Mid), "Mid's description")),
	up: own(
		defined(
			schemaDescOf(
				schema.extend([Mid], "Up", shape.kind === "counted" ? [C, F, U, UM] : [C, F, UM], [
					statementOf(shape)
				])
			),
			"Up's description"
		)
	)
})

/** Lo owned alone, as a process over Lo owns it. */
export const ownedLo = () => own(defined(schemaDescOf(Lo), "Lo's description"))

/** The canonical texts of an owned schema's statements, in its order (Owned statementAt). */
export const statementTexts = (owned: {
	readonly statementAt: ReadonlyMap<string, number>
}): ReadonlyArray<string> =>
	Arr.map(
		Arr.sort(
			[...owned.statementAt],
			Order.mapInput(Order.Number, ([, at]: readonly [string, number]) => at)
		),
		([text]) => text
	)

/** An owned level installed alone, as a fresh installation of it compiles: its own levels, no login, its own codes. */
export const installedAlone = (owned: Owned): Result.Result<Installation, CompileError> =>
	compileInstallation(
		owned,
		completeInstallOptions(
			owned,
			installationsOf(owned),
			[],
			[],
			firstCodebook(rostersOf(owned)),
			"pinned"
		)
	)
