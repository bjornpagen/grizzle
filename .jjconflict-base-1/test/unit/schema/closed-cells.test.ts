/**
 * A closed relation's closed-id cell is one lookup of the handles its column holds, the subset its field's type states
 * or its roster's index (ir/scalar.ts Roster `has`) where it states none (scalar/literal.ts storedAdmission): no cell is held
 * to its type again as a typed literal (ir/expr.ts literalProblem) nor read as a compared literal is
 * (scalar/literal.ts hostLiteral), and each field's admission is made once for all its rows (pantry's Qti schema:
 * 103,000 of its 120,331 cells closed ids, their stored literals 24 ms of admitClosedRelation's 76 ms in three
 * judgments of each). A decoded schema's closed relation (schema/admit.ts) admits exactly the cells closed.relation
 * admits: a payload off its field's subset is refused there as here, where the decode door found each closed-id cell
 * in its roster alone and admitted it.
 *
 * The box is exhausted: 1, 8 or 64 rows, each keyed by its own handle of a roster of as many, their payload a closed id
 * of a three-handle roster, every handle of it or a subset of two, the last row's payload a handle of the subset, one of
 * the roster off the subset, or none of the roster; decoded, two rows over the same rosters, the last row's payload
 * each of those three.
 *
 * Oracle: the counted calls of literalProblem and hostLiteral, none, and of storedAdmission, one per field, whatever
 * the rows' count; and closed.relation's JSDoc with the faults' own texts (scalar/values/fault.ts): the rows admitted
 * as written, a payload off the subset refused as codeSubset and one off the roster as codeHandle, a decoded schema's
 * refused exactly where closed.relation refuses the same rows.
 */
import { assert, defined } from "@bjornpagen/testing/assert"
import { callCounting } from "@bjornpagen/testing/calls"
import { element, finite } from "@bjornpagen/testing/gen"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import { closed as dynamicClosed } from "#compiler/public/dynamic.ts"
import { closedId } from "#compiler/public/fields.ts"
import { closed, schema } from "#compiler/public/schema.ts"
import { describeFault } from "#compiler/scalar/values/fault.ts"
import { admitSchemaDesc } from "#compiler/schema/admit.ts"
import { schemaDescOf } from "#compiler/schema/schema.ts"
import { throwsRefused } from "#test/support/assert.ts"
import { callCounts } from "#test/support/kernel/calls.ts"
import type { CountedFunction } from "#test/support/kernel/coverage.ts"

/** A case: how many rows, the payload's type, and the last row's payload. */
interface CellCase {
	readonly rows: number
	readonly payload: "every handle" | "a subset"
	readonly last: "of the subset" | "off the subset" | "no handle"
}

const cellCases = finite<CellCase>((source) => ({
	rows: source.draw(element([1, 8, 64])),
	payload: source.draw(element(["every handle", "a subset"] as const)),
	last: source.draw(element(["of the subset", "off the subset", "no handle"] as const))
}))

/** The judgments a cell could be read by, and the admission each field makes once. */
const judging = Object.freeze({
	typed: {
		file: "packages/engine/src/ir/expr.ts",
		name: "literalProblem"
	} satisfies CountedFunction,
	compared: {
		file: "packages/engine/src/scalar/literal.ts",
		name: "hostLiteral"
	} satisfies CountedFunction,
	admissions: {
		file: "packages/engine/src/scalar/literal.ts",
		name: "storedAdmission"
	} satisfies CountedFunction,
	lookups: {
		file: "packages/engine/src/ir/scalar.ts",
		name: "has"
	} satisfies CountedFunction
})

/** A row of a case's relation: its key's handle and its payload's. */
type Row = Readonly<Record<"key" | "value", string>>

/** The last row's payload of each case: a handle of the subset, a handle of the roster off it, and none. */
const lastPayload = { "of the subset": "o0", "off the subset": "o2", "no handle": "none" } as const

/** The fault a case's rows are refused by, or none where every payload is one its field holds. */
const faultOf = (c: Omit<CellCase, "rows">): "codeHandle" | "codeSubset" | undefined =>
	c.last === "no handle"
		? "codeHandle"
		: c.last === "off the subset" && c.payload === "a subset"
			? "codeSubset"
			: undefined

/**
 * A case's closed relation, built from nothing with the rows it was written and what it admitted, through the dynamic
 * door (public/dynamic.ts), whose rows are no type, so a payload off its field's type is written as a JavaScript caller
 * writes it.
 */
const built = (c: CellCase) => {
	const keys = Array.from({ length: c.rows }, (_, at) => `k${String(at)}`)
	const Key = closed.ordered("Key", keys)
	const Other = closed.ordered("Other", ["o0", "o1", "o2"])
	const written: ReadonlyArray<Row> = Arr.map(keys, (key, at) => ({
		key,
		value: at === keys.length - 1 ? lastPayload[c.last] : at % 2 === 0 ? "o0" : "o1"
	}))
	const value = c.payload === "a subset" ? closedId(Other, { only: ["o0", "o1"] }) : closedId(Other)
	const admit = () =>
		dynamicClosed.relation("Cells", { key: closedId(Key), value }, ["key"], written)
	const fault = faultOf(c)
	return fault === undefined
		? { kind: "admitted" as const, written, rows: admit().rows }
		: { kind: "refused" as const, refusal: throwsRefused(admit, "MalformedDescription"), fault }
}

/**
 * The lookups of its rosters' indexes a case's rows make: one per key cell and one per payload cell where the payload's
 * type states no subset, whose cells are looked up in its roster's index, none where it states one, whose cells are
 * looked up in the subset, and one more for the cell refused, which tells codeSubset from codeHandle.
 */
const lookupsOf = (c: CellCase): number =>
	c.rows + (c.payload === "every handle" ? c.rows : 0) + (faultOf(c) === undefined ? 0 : 1)

/**
 * A closed relation's closed-id cell is one lookup of the handles its column holds: no cell is held to its type again,
 * nor read as a compared literal, and each field's admission is made once whatever the rows' count; its rows admitted
 * as written, a payload off its subset or its roster refused by that fault.
 *
 * Budget: no typed literal's judgment, no compared literal's reading, two admissions, one per field, and one lookup of
 * a roster's index per cell its column holds by its roster (lookupsOf), for 1, 8 or 64 rows.
 */
export const aClosedIdCellIsOneLookupOfTheHandlesItsColumnHolds = property.exhaust(cellCases, {
	box: "1, 8 or 64 rows keyed by a roster of as many handles, their payload a closed id of every handle of a three-handle roster or a subset of two, the last row's payload of the subset, off it or no handle",
	needs: { calls: callCounting },
	situations: [],
	check: () => (c) =>
		Effect.map(
			callCounts(
				Effect.sync(() => built(c)),
				judging
			),
			([relation, counts]) => {
				assert.equal(counts.typed, 0, "no closed-id cell held to its type as a typed literal")
				assert.equal(counts.compared, 0, "no closed-id cell read as a compared literal")
				assert.equal(counts.admissions, 2, "each field's admission made once")
				assert.equal(
					counts.lookups,
					lookupsOf(c),
					"one lookup of a roster's index per cell its column holds by its roster"
				)
				if (relation.kind === "refused") {
					assert.ok(
						Str.includes(describeFault(relation.fault))(relation.refusal.message),
						`refused as ${relation.fault}: ${relation.refusal.message}`
					)
					return
				}
				assertThat(
					relation.rows,
					multisetOf<unknown>(relation.written),
					"its rows admitted as written"
				)
			}
		),
	oracle: {
		kind: "specification",
		name: "one lookup per closed-id cell (storedAdmission); closed.relation's rows admitted as written, a payload off its subset codeSubset, off its roster codeHandle"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/scalar/literal.ts",
			original: '\tif (base.carrier !== "code") {\n',
			replacement: "\tif (base.carrier === base.carrier) {\n",
			why: "A closed-id cell is read as every other carrier's, a compared literal assigned and held to its type again: three judgments of each cell, literalProblem and hostLiteral counted once per row."
		},
		{
			file: "packages/engine/src/scalar/literal.ts",
			original: "only === undefined ? roster : new Set(only)",
			replacement: "roster",
			why: "A closed id's subset is read as its whole roster: a payload off the subset is admitted, which the column's subset CHECK refuses."
		},
		{
			file: "packages/engine/src/scalar/literal.ts",
			original: 'typeof value === "string" && held.has(value)',
			replacement: 'typeof value === "string"',
			why: "Every text is a handle the column holds: a payload of none, or off the subset, is admitted."
		},
		{
			file: "packages/engine/src/scalar/literal.ts",
			original: 'roster.has(value) ? "codeSubset" : "codeHandle"',
			replacement: '"codeSubset"',
			why: "A refused payload is read as off the subset whatever it is: a payload of none is refused as codeSubset rather than codeHandle, a handle of no roster named one of the subset's."
		}
	]
})

/** A decoded case: the payload's type, and the last row's payload. */
const decodedCases = finite<Omit<CellCase, "rows">>((source) => ({
	payload: source.draw(element(["every handle", "a subset"] as const)),
	last: source.draw(element(["of the subset", "off the subset", "no handle"] as const))
}))

/**
 * A decoded case's schema admitted as a JavaScript author's description is (schema/admit.ts admitSchemaDesc): the
 * description of a schema built with the case's payload type and two rows its type holds, the last row's payload then
 * the case's.
 */
const decoded = (c: Omit<CellCase, "rows">) => {
	const Key = closed.ordered("Key", ["k0", "k1"])
	const Other = closed.ordered("Other", ["o0", "o1", "o2"])
	const value = c.payload === "a subset" ? closedId(Other, { only: ["o0", "o1"] }) : closedId(Other)
	const Cells = closed.relation(
		"Cells",
		{ key: closedId(Key), value },
		["key"],
		[
			{ key: "k0", value: "o0" },
			{ key: "k1", value: "o1" }
		]
	)
	const desc = defined(
		schemaDescOf(schema("Decoded", [Key, Other, Cells], [])),
		"a built schema's description"
	)
	return admitSchemaDesc({
		...desc,
		relations: Arr.map(desc.relations, (r) =>
			r.kind !== "closedRelation"
				? r
				: {
						...r,
						rows: Arr.map(r.rows, (row) =>
							row["key"] === "k1" ? { ...row, value: lastPayload[c.last] } : row
						)
					}
		)
	})
}

/**
 * A decoded schema's closed relation admits exactly the closed-id cells closed.relation admits: a payload of its
 * field's subset, its roster where its type states none, and refuses one off the subset or off the roster, as
 * MalformedDescription.
 */
export const aDecodedClosedIdCellIsAdmittedExactlyWhereClosedRelationAdmitsIt = property.exhaust(
	decodedCases,
	{
		box: "two rows of a closed relation decoded, their payload a closed id of every handle of a three-handle roster or a subset of two, the last row's payload of the subset, off it or no handle",
		needs: {},
		situations: [],
		check: () => (c) =>
			Effect.sync(() => {
				const fault = faultOf(c)
				const admitted = decoded(c)
				if (fault === undefined) {
					assert.ok(
						admitted.ok,
						`a decoded payload ${c.last} of ${c.payload} admitted, as closed.relation admits it`
					)
					return
				}
				assert.ok(
					!admitted.ok,
					`a decoded payload ${c.last} of ${c.payload} refused, as closed.relation refuses it (${fault})`
				)
				assert.equal(
					admitted.error.reason._tag,
					"MalformedDescription",
					"refused as a malformed description"
				)
			}),
		oracle: {
			kind: "specification",
			name: "closed.relation's JSDoc: a payload off its field's subset refused as codeSubset, off its roster as codeHandle (the first property's), a decoded schema's refused exactly there"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/schema/admit.ts",
				original:
					"\t\t\tconst literal = value === undefined ? undefined : irLiteral(value, type)\n",
				replacement:
					'\t\t\tconst literal = value === undefined ? undefined : type.carrier === "code" ? (type.roster.has(value) ? Result.ok(value) : Result.err("no handle")) : irLiteral(value, type)\n',
				why: "The decode door finds a closed-id cell in its roster alone, as it did: a payload off its field's subset is admitted, which closed.relation refuses and the column's subset CHECK refuses at install."
			},
			{
				file: "packages/engine/src/ir/expr.ts",
				original: "\t\t\t\t: type.only !== undefined && !type.only.includes(literal.handle)\n",
				replacement: "\t\t\t\t: type.only !== undefined && type.only === undefined\n",
				why: "A typed handle is held to its roster alone: a decoded payload off its field's subset is admitted."
			}
		]
	}
)
