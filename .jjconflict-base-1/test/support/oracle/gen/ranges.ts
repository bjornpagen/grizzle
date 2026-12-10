import { array, boolean, element, type Gen, int, map, oneOf } from "@bjornpagen/testing/gen"
import { Array as Arr, String as Str } from "effect"
import { ALLEN, fullAllenMask } from "#compiler/allen/mask.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { jsonText } from "#compiler/core/trusted.ts"
import type { FieldDesc, QueryDesc } from "#compiler/ir/desc.ts"
import {
	decodedQuery,
	type AuthoredExprDesc as ExprDesc,
	type HeadTermDesc,
	type AuthoredRelationDesc as RelationDesc,
	relation as storedRelation,
	type RuleDesc,
	type SchemaDesc
} from "#test/support/fixtures/ir/desc.ts"

import {
	type CalendarDate,
	dateOfDayNumber,
	dayNumber,
	lastCalendarDate
} from "#compiler/ir/date.ts"
import {
	classify,
	type HalfOpen,
	limitRangesWithin,
	rangeLimits,
	relationBit,
	type RangeLimits
} from "#test/support/oracle/allen.ts"
import { cyclicAt, elementAt } from "#test/support/oracle/pick.ts"

export const rangeEndpointKinds = ["int4", "int8", "domain", "date"] as const
export type RangeEndpointKind = (typeof rangeEndpointKinds)[number]

/** The range type of a range field: int4range, int8range or daterange. */
type RangeRangeType = "int4range" | "int8range" | "daterange"

/**
 * int4range for int4 endpoints, int8range for int8 and domains over it, daterange for date endpoints.
 */
const rangeTypeOf = (endpoint: RangeEndpointKind): RangeRangeType => {
	switch (endpoint) {
		case "int4":
			return "int4range"
		case "int8":
		case "domain":
			return "int8range"
		case "date":
			return "daterange"
	}
}

/**
 * The day a date range's endpoint 0 is: a range of dates is held as a range of day offsets from it, so the window
 * [-3, 8] is 2024-02-24 to 2024-03-06, across a leap day and a month's end.
 */
const dateOrigin = BigInt(dayNumber("2024-02-27"))

/** The calendar date of a day offset from dateOrigin. */
const dateAt = (offset: bigint): CalendarDate => dateOfDayNumber(dateOrigin + offset)

/**
 * The limits of a range field's stored domain, in its endpoint's offsets: the range type's for an integer endpoint; for
 * a date, the days a CalendarDate spells, 0001-01-01 to 9999-12-31, the range shape CHECK's bounds.
 */
const endpointLimits = (endpoint: RangeEndpointKind): RangeLimits => {
	switch (endpoint) {
		case "int4":
			return rangeLimits.int4range
		case "int8":
		case "domain":
			return rangeLimits.int8range
		case "date":
			return { min: -dateOrigin, max: BigInt(dayNumber(lastCalendarDate)) - dateOrigin }
	}
}

/** An endpoint's text as its type's output function writes it: the integer, or the date of its day offset. */
const pointTextOf =
	(endpoint: RangeEndpointKind) =>
	(point: bigint): string =>
		endpoint === "date" ? dateAt(point) : String(point)

/** A range's canonical text, `[start,end)`, as its range type's output function writes it. */
const rangeTextOf =
	(endpoint: RangeEndpointKind) =>
	(range: HalfOpen): string =>
		`[${pointTextOf(endpoint)(range.lo)},${pointTextOf(endpoint)(range.hi)})`

/**
 * The Tick domain: epoch-free ticks over bigint, no smaller than -100. Its predicate is the one
 * endpoint check a generated range carries.
 */
const tickDomain = { name: "Tick", low: -100n } as const

const endpointFieldDesc = (endpoint: RangeEndpointKind): FieldDesc => {
	switch (endpoint) {
		case "int4":
			return { kind: "pg", type: "int4" }
		case "int8":
			return { kind: "pg", type: "int8" }
		case "date":
			return { kind: "pg", type: "date" }
		case "domain":
			return {
				kind: "domain",
				name: tickDomain.name,
				base: { kind: "pg", type: "int8" },
				predicate: {
					kind: "compare",
					op: "ge",
					left: { kind: "value" },
					right: { kind: "literal", value: tickDomain.low }
				},
				facts: []
			}
	}
}

const rangeFieldDesc = (endpoint: RangeEndpointKind): FieldDesc => ({
	kind: "range",
	endpoint: endpointFieldDesc(endpoint),
	width: undefined
})

/**
 * The host value of an endpoint: a JavaScript integer for int4, a bigint for int8 and the Tick domain, the
 * CalendarDate of its day offset for a date.
 */
const endpointHost = (
	endpoint: RangeEndpointKind,
	value: bigint
): number | bigint | CalendarDate => {
	switch (endpoint) {
		case "int4":
			return Number(value)
		case "int8":
		case "domain":
			return value
		case "date":
			return dateAt(value)
	}
}

/** The host value of a range, `{ start, end }`. */
const rangeHost = (
	endpoint: RangeEndpointKind,
	range: HalfOpen
): {
	readonly start: number | bigint | CalendarDate
	readonly end: number | bigint | CalendarDate
} => ({
	start: endpointHost(endpoint, range.lo),
	end: endpointHost(endpoint, range.hi)
})

/** The small window around zero. */
const rangeWindow = { lo: -3n, hi: 8n } as const

/**
 * A range drawn from the window, or, when `limit` is set and the endpoint admits it, one of the limit ranges
 * for the endpoint's range type. Every field is reduced modulo what is available.
 */
interface RangeSketch {
	readonly limit: boolean
	readonly start: number
	readonly length: number
}

/** One range in four is a limit range; shrinking moves toward the window. */
const limitRangeGen: Gen<boolean> = map(int(0, 3), (n) => n === 3)

const rangeSketchGen: Gen<RangeSketch> = (source) => ({
	limit: source.draw(limitRangeGen),
	start: source.draw(int(0, 23)),
	length: source.draw(int(0, 11))
})

/** Whether an endpoint draws limit ranges: not the Tick domain, whose predicate refuses the type's minimum. */
const drawsLimits = (endpoint: RangeEndpointKind): boolean => endpoint !== "domain"

const resolveRange = (endpoint: RangeEndpointKind, sketch: RangeSketch): HalfOpen => {
	if (sketch.limit && drawsLimits(endpoint)) {
		const limits = limitRangesWithin(endpointLimits(endpoint))
		return cyclicAt(limits, sketch.start, "the limit ranges")
	}
	const width = rangeWindow.hi - rangeWindow.lo
	const lo = rangeWindow.lo + (BigInt(sketch.start) % width)
	const room = rangeWindow.hi - lo
	return { lo, hi: lo + 1n + (BigInt(sketch.length) % room) }
}

/** A point: in the window widened by one on each side, or at a limit of the endpoint type. */
interface PointSketch {
	readonly limit: boolean
	readonly pick: number
}

const pointSketchGen: Gen<PointSketch> = (source) => ({
	limit: source.draw(boolean),
	pick: source.draw(int(0, 23))
})

const resolvePoint = (endpoint: RangeEndpointKind, sketch: PointSketch): bigint => {
	if (sketch.limit && drawsLimits(endpoint)) {
		const { min, max } = endpointLimits(endpoint)
		const points = [min, min + 1n, max - 1n, max]
		return cyclicAt(points, sketch.pick, "the limit points")
	}
	const width = rangeWindow.hi - rangeWindow.lo + 3n
	return rangeWindow.lo - 1n + (BigInt(sketch.pick) % width)
}

/** The named masks first, then the basic relations, then any nonempty mask, the full mask included. */
const namedMasks: Arr.NonEmptyReadonlyArray<number> = [
	ALLEN.intersects,
	ALLEN.covers,
	ALLEN.within,
	ALLEN.precedes,
	ALLEN.overlaps,
	fullAllenMask
]

const maskGen: Gen<number> = oneOf([
	element(namedMasks),
	map(int(0, 12), (bit) => 1 << bit),
	int(1, fullAllenMask)
])

export const rangeRelationNames = ["Left", "Right"] as const
type RangeRelationName = (typeof rangeRelationNames)[number]

interface RangeRelation {
	readonly name: RangeRelationName
	/** Primary key ["group", "during"], a nonoverlap rule per group; otherwise primary key ["id"]. */
	readonly rangeKeyed: boolean
}

export interface RangeSchema {
	readonly endpoint: RangeEndpointKind
	readonly relations: Readonly<Record<RangeRelationName, RangeRelation>>
}

const rangeSchemaName = "Ranges"

/** The fields of a relation, in declaration order. */
const rangeRelationFields = (relation: RangeRelation): ReadonlyArray<"id" | "group" | "during"> =>
	relation.rangeKeyed ? ["group", "during"] : ["id", "group", "during"]

const rangePrimaryKey = (relation: RangeRelation): readonly [string, ...Array<string>] =>
	relation.rangeKeyed ? ["group", "during"] : ["id"]

/** The schema's Description, as relation(...) and schema(...) record it. */
export const rangeSchemaDesc = (schema: RangeSchema): SchemaDesc => {
	const relationDesc = (relation: RangeRelation): RelationDesc => {
		const fields: Record<string, FieldDesc> = {}
		for (const field of rangeRelationFields(relation)) {
			fields[field] =
				field === "during" ? rangeFieldDesc(schema.endpoint) : { kind: "pg", type: "int4" }
		}
		return storedRelation(relation.name, fields, rangePrimaryKey(relation))
	}
	return {
		name: rangeSchemaName,
		relations: Arr.map(rangeRelationNames, (name) => relationDesc(schema.relations[name])),
		statements: [],
		bases: []
	}
}

interface RangeFact {
	/** Present on every fact; a column only of id-keyed relations. */
	readonly id: number
	readonly group: number
	readonly during: HalfOpen
}

type RangeFacts = Readonly<Record<RangeRelationName, ReadonlyArray<RangeFact>>>

interface RowSketch {
	readonly group: number
	readonly range: RangeSketch
}

const rangeGroups = 3

const rowSketchGen: Gen<RowSketch> = (source) => ({
	group: source.draw(int(0, rangeGroups - 1)),
	range: source.draw(rangeSketchGen)
})

/** Whether two ranges share a point (`&&`). */
const overlaps = (a: HalfOpen, b: HalfOpen): boolean => a.lo < b.hi && b.lo < a.hi

/** The facts of each relation, a range-keyed relation's row dropped where it overlaps a kept fact of its group. */
const resolveFacts = (
	schema: RangeSchema,
	sketch: Readonly<Record<RangeRelationName, ReadonlyArray<RowSketch>>>
): RangeFacts => {
	const resolve = (name: RangeRelationName): ReadonlyArray<RangeFact> => {
		const relation = schema.relations[name]
		const kept: Array<RangeFact> = []
		for (const [i, row] of sketch[name].entries()) {
			const fact: RangeFact = {
				id: i,
				group: row.group % rangeGroups,
				during: resolveRange(schema.endpoint, row.range)
			}
			if (
				!relation.rangeKeyed ||
				!Arr.some(kept, (k) => k.group === fact.group && overlaps(k.during, fact.during))
			) {
				kept.push(fact)
			}
		}
		return kept
	}
	return { Left: resolve("Left"), Right: resolve("Right") }
}

/** A range operand of r.allen: a range-typed parameter or a range literal. */
interface RangeOperand {
	readonly kind: "param" | "literal"
	readonly range: HalfOpen
}

interface PointOperand {
	readonly kind: "param" | "literal"
	readonly point: bigint
}

export type RangeQuery =
	| {
			readonly kind: "allenFilter"
			readonly relation: RangeRelationName
			readonly mask: number
			readonly window: RangeOperand
	  }
	| { readonly kind: "allenJoin"; readonly mask: number }
	| { readonly kind: "pointIn"; readonly relation: RangeRelationName; readonly point: PointOperand }

const rangeQueryKinds = ["allenFilter", "allenJoin", "pointIn"] as const

interface QuerySketch {
	readonly kind: number
	readonly relation: number
	readonly mask: number
	readonly literal: boolean
	readonly range: RangeSketch
	readonly point: PointSketch
}

const querySketchGen: Gen<QuerySketch> = (source) => ({
	kind: source.draw(int(0, rangeQueryKinds.length - 1)),
	relation: source.draw(int(0, 1)),
	mask: source.draw(maskGen),
	literal: source.draw(boolean),
	range: source.draw(rangeSketchGen),
	point: source.draw(pointSketchGen)
})

const resolveQuery = (endpoint: RangeEndpointKind, sketch: QuerySketch): RangeQuery => {
	const kind = cyclicAt(rangeQueryKinds, sketch.kind, "the range query kinds")
	const relation = elementAt(rangeRelationNames, sketch.relation % 2, "the range relation names")
	const operand = sketch.literal ? "literal" : "param"
	switch (kind) {
		case "allenFilter":
			return {
				kind,
				relation,
				mask: sketch.mask,
				window: { kind: operand, range: resolveRange(endpoint, sketch.range) }
			}
		case "allenJoin":
			return { kind, mask: sketch.mask }
		case "pointIn":
			return {
				kind,
				relation,
				point: { kind: operand, point: resolvePoint(endpoint, sketch.point) }
			}
	}
}

/**
 * Range generators for the oracle.
 *
 * A range case is a small two-relation schema with range fields, its stored facts, and one range query, with everything
 * the differential harness needs to judge a lowering of it:
 *
 * - the schema and query as Descriptions (SchemaDesc, QueryDesc), the frozen boundary the compiler consumes,
 *   so the range lowerings compile the same case the reference judges;
 * - the facts and parameter values as host values, the form the codecs encode (a range is `{ start, end }`);
 * - the expected rows by brute force (`referenceRows`), from the endpoints alone: the Allen relation of a pair from
 *   the endpoint classifier of test/support/oracle/allen.ts, never from the shipped mask table.
 *
 * The schema: two relations, Left and Right, each with a scalar `group` and a range
 * field `during` over int4, int8, the domain Tick over int8, or date. Each relation is
 * either range-keyed, primary key ["group", "during"], a pointwise nonoverlap rule per group, or keyed by
 * an integer `id`, so its facts overlap freely and repeat a (group, during) pair under different ids (facts
 * with different identities are distinct). The fact generator keeps a range-keyed relation lawful: a row that
 * overlaps a kept row of its group is dropped, while touching neighbours such as [9, 10) and [10, 11) are kept.
 *
 * The values: endpoints in the small window [-3, 8] around zero, so adjacent, nested, overlapping
 * and equal-bound pairs and negative endpoints are common, and, for the integer, bigint and date endpoints, ranges at
 * the stored domain's limits, a start at its minimum and an exclusive end at its maximum included: int4's, int8's, and
 * a date's 0001-01-01 and 9999-12-31. A date endpoint is a day offset from 2024-02-27 (dateOrigin), written as its
 * date, so its ranges are those of day numbers and its texts daterange's. The Tick domain's predicate VALUE >= -100
 * becomes endpoint checks on lower() and upper(), so Tick ranges stay in the window.
 *
 * The queries:
 *
 * - allenFilter: the facts of one relation whose range stands in a mask's relations to a window, a range parameter or a
 *   range literal (r.allen(during, mask, window));
 * - allenJoin: the pairs of Left and Right facts of one group whose ranges stand in a mask's relations;
 * - pointIn: the facts whose range contains a point, a parameter or a literal (r.pointIn(t, during)).
 *
 * Every query keeps set semantics: the expected rows are a set, and adjacent stored facts are never coalesced.
 *
 * Everything is generated as a sketch of plain numbers resolved by pure functions, so every sketch is a valid case
 * and shrinking any number toward zero keeps it valid.
 */
interface CaseOf<Q> {
	readonly schema: RangeSchema
	readonly facts: RangeFacts
	readonly query: Q
}

type RangeCase = CaseOf<RangeQuery>

interface CaseSketch<S> {
	readonly endpoint: number
	readonly rangeKeyed: readonly [boolean, boolean]
	readonly rows: Readonly<Record<RangeRelationName, ReadonlyArray<RowSketch>>>
	readonly query: S
}

/** The most facts a case stores in each relation. */
const maxRows = 6

const caseSketchGen =
	<S>(query: Gen<S>): Gen<CaseSketch<S>> =>
	(source) => {
		const rows = array(rowSketchGen, { min: 0, max: maxRows })
		return {
			endpoint: source.draw(int(0, rangeEndpointKinds.length - 1)),
			rangeKeyed: [source.draw(boolean), source.draw(boolean)],
			rows: { Left: source.draw(rows), Right: source.draw(rows) },
			query: source.draw(query)
		}
	}

/** A case's schema, its facts and its query, each resolved from its sketch, the query by `resolve`. */
const resolveCase =
	<S, Q>(resolve: (endpoint: RangeEndpointKind, sketch: S) => Q) =>
	(sketch: CaseSketch<S>): CaseOf<Q> => {
		const endpoint = cyclicAt(rangeEndpointKinds, sketch.endpoint, "the range endpoints")
		const schema: RangeSchema = {
			endpoint,
			relations: {
				Left: { name: "Left", rangeKeyed: sketch.rangeKeyed[0] },
				Right: { name: "Right", rangeKeyed: sketch.rangeKeyed[1] }
			}
		}
		return {
			schema,
			facts: resolveFacts(schema, sketch.rows),
			query: resolve(endpoint, sketch.query)
		}
	}

export const rangeCaseGen: Gen<RangeCase> = map(
	caseSketchGen(querySketchGen),
	resolveCase(resolveQuery)
)

/**
 * Where a range case aims: its endpoint kind and its query kind, with its operand's form where the kind has an operand,
 * an Allen filter's window or pointIn's point.
 */
export type RangeCaseAim =
	| { readonly endpoint: RangeEndpointKind; readonly kind: "allenJoin" }
	| {
			readonly endpoint: RangeEndpointKind
			readonly kind: "allenFilter" | "pointIn"
			readonly operand: "param" | "literal"
	  }

/**
 * The range cases at `aim`: rangeCaseGen's cases with their endpoint, query kind and operand form fixed to the aim's,
 * every other draw rangeCaseGen's, so each is a case rangeCaseGen draws and reaches its aim by construction.
 */
export const rangeCaseAt = (aim: RangeCaseAim): Gen<RangeCase> =>
	map(caseSketchGen(querySketchGen), (sketch) =>
		resolveCase(resolveQuery)({
			...sketch,
			endpoint: rangeEndpointKinds.indexOf(aim.endpoint),
			query: {
				...sketch.query,
				kind: rangeQueryKinds.indexOf(aim.kind),
				literal: aim.kind !== "allenJoin" && aim.operand === "literal"
			}
		})
	)

const variable = (id: string): ExprDesc => ({ kind: "var", var: id })

const rangeOperandDesc = (endpoint: RangeEndpointKind, operand: RangeOperand): ExprDesc =>
	operand.kind === "param"
		? { kind: "param", name: "window", type: rangeFieldDesc(endpoint) }
		: { kind: "literal", value: { range: rangeHost(endpoint, operand.range) } }

const pointOperandDesc = (endpoint: RangeEndpointKind, operand: PointOperand): ExprDesc =>
	operand.kind === "param"
		? { kind: "param", name: "point", type: endpointFieldDesc(endpoint) }
		: { kind: "literal", value: endpointHost(endpoint, operand.point) }

/** One rule over one relation: its group and range bound to variables `g` and `s`. */
const oneRelationRule = (
	relation: RangeRelationName,
	where: ReadonlyArray<ExprDesc>,
	head: Readonly<Record<string, HeadTermDesc>>
): RuleDesc => ({
	vars: [
		{ id: "g", origin: { relation, field: "group" } },
		{ id: "s", origin: { relation, field: "during" } }
	],
	matches: [
		{
			source: { kind: "relation", name: relation },
			bindings: { group: variable("g"), during: variable("s") }
		}
	],
	where,
	head,
	interiors: [],
	attach: []
})

/**
 * One rule over a Left and a Right fact of one group: the shared group `g`, the Left range `a` and the Right range `b`.
 */
const pairRule = (
	where: ReadonlyArray<ExprDesc>,
	head: Readonly<Record<string, HeadTermDesc>>
): RuleDesc => ({
	vars: [
		{ id: "g", origin: { relation: "Left", field: "group" } },
		{ id: "a", origin: { relation: "Left", field: "during" } },
		{ id: "b", origin: { relation: "Right", field: "during" } }
	],
	matches: [
		{
			source: { kind: "relation", name: "Left" },
			bindings: { group: variable("g"), during: variable("a") }
		},
		{
			source: { kind: "relation", name: "Right" },
			bindings: { group: variable("g"), during: variable("b") }
		}
	],
	where,
	head,
	interiors: [],
	attach: []
})

const rules = (rule: RuleDesc): QueryDesc => decodedQuery({ kind: "rules", arms: [rule] })

/** The query as query(Ranges).rule(...) records it. */
export const rangeQueryDesc = (c: RangeCase): QueryDesc => {
	const endpoint = c.schema.endpoint
	const q = c.query
	switch (q.kind) {
		case "allenFilter":
			return rules(
				oneRelationRule(
					q.relation,
					[
						{
							kind: "allen",
							left: variable("s"),
							mask: q.mask,
							right: rangeOperandDesc(endpoint, q.window)
						}
					],
					{ group: variable("g"), during: variable("s") }
				)
			)
		case "allenJoin":
			return rules(
				pairRule([{ kind: "allen", left: variable("a"), mask: q.mask, right: variable("b") }], {
					group: variable("g"),
					left: variable("a"),
					right: variable("b")
				})
			)
		case "pointIn":
			return rules(
				oneRelationRule(
					q.relation,
					[{ kind: "pointIn", point: pointOperandDesc(endpoint, q.point), range: variable("s") }],
					{ group: variable("g"), during: variable("s") }
				)
			)
	}
}

/** The parameter values the query binds, as host values (a range parameter is `{ start, end }`). */
export const rangeQueryParams = (c: RangeCase): Readonly<Record<string, unknown>> => {
	const q = c.query
	if (q.kind === "allenFilter" && q.window.kind === "param") {
		return { window: rangeHost(c.schema.endpoint, q.window.range) }
	}
	if (q.kind === "pointIn" && q.point.kind === "param") {
		return { point: endpointHost(c.schema.endpoint, q.point.point) }
	}
	return {}
}

/** The output heading, in order. */
export const rangeQueryHeading = (q: RangeQuery): ReadonlyArray<string> => {
	switch (q.kind) {
		case "allenFilter":
		case "pointIn":
			return ["group", "during"]
		case "allenJoin":
			return ["group", "left", "right"]
	}
}

/** Whether the pair's basic relation, by the endpoint classifier, is in the mask. */
const allenHolds = (a: HalfOpen, mask: number, b: HalfOpen): boolean =>
	(mask & (1 << relationBit(classify(a, b)))) !== 0

type RawRow = ReadonlyArray<string>

/** Raw rows in lexicographic order, cell by cell, a row before every longer row it begins. */
const rowOrder = (a: RawRow, b: RawRow): -1 | 0 | 1 => {
	for (const [i, x] of a.entries()) {
		const y = b[i]
		if (y === undefined) {
			return 1
		}
		if (x !== y) {
			return x < y ? -1 : 1
		}
	}
	return a.length < b.length ? -1 : 0
}

/** A set of raw text rows in a fixed order. */
const rowSet = (rows: ReadonlyArray<RawRow>): ReadonlyArray<RawRow> =>
	Arr.dedupeAdjacentWith(Arr.sort(rows, rowOrder), (a, b) => rowOrder(a, b) === 0)

const pairs = (c: CaseOf<unknown>): ReadonlyArray<readonly [RangeFact, RangeFact]> =>
	Arr.flatMap(c.facts.Left, (l) =>
		Arr.map(
			Arr.filter(c.facts.Right, (r) => r.group === l.group),
			(r) => [l, r] as const
		)
	)

/**
 * The expected rows of the case's query, as raw text in heading order: integers in decimal and ranges as their
 * canonical '[start,end)' text. A set, in a fixed order.
 */
export const referenceRows = (c: RangeCase): ReadonlyArray<RawRow> => {
	const q = c.query
	const g = (fact: RangeFact): string => String(fact.group)
	const rangeText = rangeTextOf(c.schema.endpoint)
	switch (q.kind) {
		case "allenFilter":
			return rowSet(
				Arr.map(
					Arr.filter(c.facts[q.relation], (fact) =>
						allenHolds(fact.during, q.mask, q.window.range)
					),
					(fact) => [g(fact), rangeText(fact.during)]
				)
			)
		case "allenJoin":
			return rowSet(
				Arr.map(
					Arr.filter(pairs(c), ([l, r]) => allenHolds(l.during, q.mask, r.during)),
					([l, r]) => [g(l), rangeText(l.during), rangeText(r.during)]
				)
			)
		case "pointIn":
			return rowSet(
				Arr.map(
					Arr.filter(
						c.facts[q.relation],
						(fact) => fact.during.lo <= q.point.point && q.point.point < fact.during.hi
					),
					(fact) => [g(fact), rangeText(fact.during)]
				)
			)
	}
}
/** The table of a relation, by the installer's identifier mapping (Left -> left). */
const rangeTableName = (relation: RangeRelationName): string => Str.toLowerCase(relation)

const table = (schema: string, relation: RangeRelationName): string =>
	`${quoteIdent(schema)}.${quoteIdent(rangeTableName(relation))}`

/** How a relation of a range schema is keyed: by its range, or by an integer id. */
type Keying = "range" | "id"

const keyingOf = (relation: RangeRelation): Keying => (relation.rangeKeyed ? "range" : "id")

/** A range schema a case can have, by its endpoint and the keying of Left and then Right. */
export type RangeVariant = `${RangeEndpointKind} ${Keying} ${Keying}`

/** The range schema of a case: its variant (RangeVariant). */
export const rangeVariantOf = (c: { readonly schema: RangeSchema }): RangeVariant =>
	`${c.schema.endpoint} ${keyingOf(c.schema.relations.Left)} ${keyingOf(c.schema.relations.Right)}`

/** A value for every range schema a case can have, by its variant, `make` given its endpoint and keyings. */
export const byRangeVariant = <A>(
	make: (endpoint: RangeEndpointKind, left: Keying, right: Keying) => A
): Readonly<Record<RangeVariant, A>> => ({
	"int4 range range": make("int4", "range", "range"),
	"int4 range id": make("int4", "range", "id"),
	"int4 id range": make("int4", "id", "range"),
	"int4 id id": make("int4", "id", "id"),
	"int8 range range": make("int8", "range", "range"),
	"int8 range id": make("int8", "range", "id"),
	"int8 id range": make("int8", "id", "range"),
	"int8 id id": make("int8", "id", "id"),
	"domain range range": make("domain", "range", "range"),
	"domain range id": make("domain", "range", "id"),
	"domain id range": make("domain", "id", "range"),
	"domain id id": make("domain", "id", "id"),
	"date range range": make("date", "range", "range"),
	"date range id": make("date", "range", "id"),
	"date id range": make("date", "id", "range"),
	"date id id": make("date", "id", "id")
})

/** One INSERT of a list of facts through jsonb_to_recordset, with its one parameter. */
export const rangeInsert = (
	schema: string,
	c: { readonly schema: RangeSchema },
	relation: RangeRelationName,
	facts: ReadonlyArray<RangeFact>
): { readonly sql: string; readonly params: ReadonlyArray<string> } => {
	const range = rangeTypeOf(c.schema.endpoint)
	const keyed = c.schema.relations[relation].rangeKeyed
	const columns = keyed
		? [quoteIdent("group"), quoteIdent("during")]
		: [quoteIdent("id"), quoteIdent("group"), quoteIdent("during")]
	const values = keyed ? ["j.g", `j.d::${range}`] : ["j.id", "j.g", `j.d::${range}`]
	return {
		sql: `INSERT INTO ${table(schema, relation)} (${Arr.join(columns, ", ")}) SELECT ${Arr.join(values, ", ")} FROM jsonb_to_recordset($1::text::jsonb) AS j(id int4, g int4, d text)`,
		params: [
			jsonText(
				Arr.map(facts, (f) => ({
					id: f.id,
					g: f.group,
					d: rangeTextOf(c.schema.endpoint)(f.during)
				}))
			)
		]
	}
}

const queryText = (endpoint: RangeEndpointKind, query: RangeQuery): string => {
	switch (query.kind) {
		case "allenFilter":
			return `${query.relation} where allen(during, ${query.mask}, ${query.window.kind} ${rangeTextOf(endpoint)(query.window.range)})`
		case "allenJoin":
			return `Left x Right where allen(left, ${query.mask}, right)`
		case "pointIn":
			return `${query.relation} where pointIn(${query.point.kind} ${pointTextOf(endpoint)(query.point.point)}, during)`
	}
}

/** A case's endpoint and each relation's keying and facts, a line each. */
const factsText = (c: CaseOf<unknown>): string =>
	Arr.join(
		[
			`endpoint ${c.schema.endpoint}`,
			...Arr.map(
				rangeRelationNames,
				(name) =>
					`${name}${c.schema.relations[name].rangeKeyed ? " (group, during WITHOUT OVERLAPS)" : " (id)"}: ${Arr.join(
						Arr.map(
							c.facts[name],
							(f) =>
								`${c.schema.relations[name].rangeKeyed ? "" : `#${f.id} `}${f.group} ${rangeTextOf(c.schema.endpoint)(f.during)}`
						),
						"; "
					)}`
			)
		],
		"\n"
	)

export const printRangeCase = (c: RangeCase): string =>
	Arr.join([factsText(c), `query ${queryText(c.schema.endpoint, c.query)}`], "\n")

/**
 * A range from its ends (r.range): over a Left and a Right fact of one group, from the Left range's start to the Right
 * range's end (`join`); or over one relation's facts, from each range's start to a point, a parameter or a literal of the
 * endpoint's type, a typed constant (`to`). Each yields a fact where its start lies before its end and none elsewhere, so
 * it reaches the empty and the reversed pair as often as the nonempty one.
 */
type EndsQuery =
	| { readonly kind: "join" }
	| { readonly kind: "to"; readonly relation: RangeRelationName; readonly end: PointOperand }

export type EndsCase = CaseOf<EndsQuery>

interface EndsSketch {
	readonly join: boolean
	readonly relation: number
	readonly literal: boolean
	readonly point: PointSketch
}

const endsSketchGen: Gen<EndsSketch> = (source) => ({
	join: source.draw(boolean),
	relation: source.draw(int(0, 1)),
	literal: source.draw(boolean),
	point: source.draw(pointSketchGen)
})

const resolveEnds = (endpoint: RangeEndpointKind, sketch: EndsSketch): EndsQuery =>
	sketch.join
		? { kind: "join" }
		: {
				kind: "to",
				relation: elementAt(rangeRelationNames, sketch.relation % 2, "the range relation names"),
				end: {
					kind: sketch.literal ? "literal" : "param",
					point: resolvePoint(endpoint, sketch.point)
				}
			}

export const endsCaseGen: Gen<EndsCase> = map(
	caseSketchGen(endsSketchGen),
	resolveCase(resolveEnds)
)

/** r.range(lower(start), end), the endpoint descriptor reading the range's ends. */
const endsHead = (start: ExprDesc, end: ExprDesc): HeadTermDesc => ({
	kind: "producer",
	fn: "range",
	args: [{ kind: "compute", fn: "lower", args: [start] }, end]
})

/** The query as query(Ranges).rule(...) records it, its range produced from its ends (EndsQuery). */
export const endsQueryDesc = (c: EndsCase): QueryDesc => {
	const q = c.query
	switch (q.kind) {
		case "join":
			return rules(
				pairRule([], {
					group: variable("g"),
					left: variable("a"),
					right: variable("b"),
					range: endsHead(variable("a"), { kind: "compute", fn: "upper", args: [variable("b")] })
				})
			)
		case "to":
			return rules(
				oneRelationRule(q.relation, [], {
					group: variable("g"),
					during: variable("s"),
					range: endsHead(
						variable("s"),
						q.end.kind === "param"
							? { kind: "param", name: "end", type: endpointFieldDesc(c.schema.endpoint) }
							: {
									kind: "literal",
									value: endpointHost(c.schema.endpoint, q.end.point),
									type: endpointFieldDesc(c.schema.endpoint)
								}
					)
				})
			)
	}
}

/** The parameter values an ends query binds, as host values. */
export const endsQueryParams = (c: EndsCase): Readonly<Record<string, unknown>> =>
	c.query.kind === "to" && c.query.end.kind === "param"
		? { end: endpointHost(c.schema.endpoint, c.query.end.point) }
		: {}

/** An ends query's output heading, in order. */
export const endsQueryHeading = (q: EndsQuery): ReadonlyArray<string> =>
	q.kind === "join" ? ["group", "left", "right", "range"] : ["group", "during", "range"]

/** The range from `start` to `end`, start included and end excluded, where the start lies before the end. */
const rangeFrom = (start: bigint, end: bigint): ReadonlyArray<HalfOpen> =>
	start < end ? [{ lo: start, hi: end }] : []

/**
 * The expected rows of an ends query, as raw text in heading order: each binding's range from its ends, [start, end)
 * where its start lies before its end, and no row for a binding whose end does not. A set, in a fixed order.
 */
export const endsReferenceRows = (c: EndsCase): ReadonlyArray<RawRow> => {
	const q = c.query
	const rangeText = rangeTextOf(c.schema.endpoint)
	switch (q.kind) {
		case "join":
			return rowSet(
				Arr.flatMap(pairs(c), ([l, r]) =>
					Arr.map(rangeFrom(l.during.lo, r.during.hi), (range) => [
						String(l.group),
						rangeText(l.during),
						rangeText(r.during),
						rangeText(range)
					])
				)
			)
		case "to":
			return rowSet(
				Arr.flatMap(c.facts[q.relation], (fact) =>
					Arr.map(rangeFrom(fact.during.lo, q.end.point), (range) => [
						String(fact.group),
						rangeText(fact.during),
						rangeText(range)
					])
				)
			)
	}
}

/** An ends case, for a report. */
export const printEndsCase = (c: EndsCase): string =>
	Arr.join(
		[
			factsText(c),
			c.query.kind === "join"
				? "query Left x Right find range(lower(left), upper(right))"
				: `query ${c.query.relation} find range(lower(during), ${c.query.end.kind} ${pointTextOf(c.schema.endpoint)(c.query.end.point)})`
		],
		"\n"
	)

/**
 * A pack (r.pack): over one relation's facts, the maximal covered components of the ranges of each group, grouped by
 * the group (`grouped`), or of all its ranges at once. Two facts of an id-keyed relation of one group and one range are
 * two contributions of one range, and two that overlap or meet are covered by one component.
 */
type PackQuery = { readonly relation: RangeRelationName; readonly grouped: boolean }

export type PackCase = CaseOf<PackQuery>

interface PackSketch {
	readonly relation: number
	readonly grouped: boolean
}

const packSketchGen: Gen<PackSketch> = (source) => ({
	relation: source.draw(int(0, 1)),
	grouped: source.draw(boolean)
})

export const packCaseGen: Gen<PackCase> = map(
	caseSketchGen(packSketchGen),
	resolveCase((_, sketch: PackSketch): PackQuery => ({
		relation: elementAt(rangeRelationNames, sketch.relation % 2, "the range relation names"),
		grouped: sketch.grouped
	}))
)

/** r.pack(s), the pack of the rule's range. */
const packHead: HeadTermDesc = { kind: "producer", fn: "pack", args: [variable("s")] }

/** The query as query(Ranges).rule(...) records it: its ranges packed by their group, or all at once (PackQuery). */
export const packQueryDesc = (c: PackCase): QueryDesc =>
	rules(
		oneRelationRule(
			c.query.relation,
			[],
			c.query.grouped ? { group: variable("g"), range: packHead } : { range: packHead }
		)
	)

/** A pack query's output heading, in order. */
export const packQueryHeading = (q: PackQuery): ReadonlyArray<string> =>
	q.grouped ? ["group", "range"] : ["range"]

/**
 * The maximal covered components of `ranges`: each component the union of ranges that overlap or meet, as a multirange
 * normalizes them, in order of their starts.
 */
export const packComponents = (ranges: ReadonlyArray<HalfOpen>): ReadonlyArray<HalfOpen> => {
	const components: Array<HalfOpen> = []
	for (const r of Arr.sort(ranges, (a: HalfOpen, b: HalfOpen) =>
		a.lo < b.lo ? -1 : a.lo > b.lo ? 1 : 0
	)) {
		const last = components.at(-1)
		if (last !== undefined && r.lo <= last.hi) {
			components[components.length - 1] = { lo: last.lo, hi: r.hi > last.hi ? r.hi : last.hi }
		} else {
			components.push(r)
		}
	}
	return components
}

/**
 * The expected rows of a pack query, as raw text in heading order: each group's components, or the components of every
 * range, one row each. A set, in a fixed order.
 */
export const packReferenceRows = (c: PackCase): ReadonlyArray<RawRow> => {
	const facts = c.facts[c.query.relation]
	const rangeText = rangeTextOf(c.schema.endpoint)
	if (!c.query.grouped) {
		return rowSet(Arr.map(packComponents(Arr.map(facts, (f) => f.during)), (r) => [rangeText(r)]))
	}
	const groups = Arr.dedupe(Arr.map(facts, (f) => f.group))
	return rowSet(
		Arr.flatMap(groups, (group) =>
			Arr.map(
				packComponents(
					Arr.map(
						Arr.filter(facts, (f) => f.group === group),
						(f) => f.during
					)
				),
				(r) => [String(group), rangeText(r)]
			)
		)
	)
}

/** A pack case, for a report. */
export const printPackCase = (c: PackCase): string =>
	Arr.join(
		[
			factsText(c),
			`query ${c.query.relation} find ${c.query.grouped ? "group, " : ""}pack(during)`
		],
		"\n"
	)
