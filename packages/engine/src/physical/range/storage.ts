import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import { unwrap } from "#compiler/core/canonical.ts"
import { grizzleFieldName } from "#compiler/core/field-name.ts"
import { type DeclaredName, identity } from "#compiler/core/identity.ts"
import { ExprId, type LawId, NodeId } from "#compiler/core/ids.ts"
import type { TypeRef } from "#compiler/core/literal.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import { firstCalendarDate, lastCalendarDate } from "#compiler/ir/date.ts"
import {
	builtExpr,
	type ExprTable,
	type LiveArgs,
	mapArgs,
	predicateTree,
	sameArgs,
	type ScalarExpr,
	storedColumn
} from "#compiler/ir/expr.ts"
import { Fold } from "#compiler/ir/fold.ts"
import type { PhysicalNames } from "#compiler/ir/physical.ts"
import {
	baseOf,
	type RangeCarrier,
	type RangeInfo,
	rangeCarrierOf,
	rangeOf,
	type ScalarType
} from "#compiler/ir/scalar.ts"
import { lowerPersistent } from "#compiler/physical/ddl/expr.ts"
import type { ValueCheck, ValueCheckContext } from "#compiler/physical/ddl/value-check.ts"
import { definedRangeOp } from "#compiler/scalar/compute/registry.ts"
import type { Expr } from "#compiler/sql/ast.ts"
import { and, binary, call, cast, eq, lit, not, types } from "#compiler/sql/build.ts"

/** A range type's range carrier and its range, its endpoint and its fixed width when it has one. */
interface RangeForm {
	readonly carrier: RangeCarrier
	readonly range: RangeInfo
}

/** The range form of a type, none where the type is no range's. */
const rangeFormOf = (t: ScalarType): RangeForm | undefined => {
	const b = baseOf(t)
	const carrier = rangeCarrierOf(b)
	const range = rangeOf(b)
	return carrier === undefined || range === undefined ? undefined : { carrier, range }
}

/**
 * The range shape over a range `value`: nonempty, bounded on both sides, lower bound inclusive and upper bound exclusive;
 * over dates, its endpoints among the days a CalendarDate spells, 0001-01-01 to 9999-12-31, which PostgreSQL's date
 * exceeds.
 */
const rangeShapePredicate = (value: Expr, carrier: RangeCarrier): Expr => {
	const shape = [
		not(call("isempty", [value])),
		not(call("lower_inf", [value])),
		not(call("upper_inf", [value])),
		call("lower_inc", [value]),
		not(call("upper_inc", [value]))
	] as const
	return carrier === "rangeDate"
		? and([
				...shape,
				binary(">=", call("lower", [value]), lit.text(firstCalendarDate, types.date)),
				binary("<=", call("upper", [value]), lit.text(lastCalendarDate, types.date))
			])
		: and(shape)
}

/**
 * A range's width, by its carrier: the expression of the difference of its endpoints, upper(c)::numeric -
 * lower(c)::numeric over integers, both endpoints cast to numeric so no width at the endpoint type's limits overflows,
 * and upper(c) - lower(c) over dates, the integer count of days between them; and the condition under which it has one,
 * both its endpoints finite: a bounded integer range's, its endpoints NULL where it is empty or unbounded, and over
 * dates also neither endpoint ±infinity, which a daterange admits as a bound and date subtraction refuses (22008).
 */
interface RangeWidth {
	readonly finite: (value: Expr) => Expr
	readonly difference: (value: Expr) => Expr
	readonly type: TypeRef
}

/** An integer range's width: bounded on both sides and nonempty, its endpoints' difference in numeric. */
const integerWidth: RangeWidth = {
	finite: (value) =>
		and([
			not(call("isempty", [value])),
			not(call("lower_inf", [value])),
			not(call("upper_inf", [value]))
		]),
	difference: (value) =>
		binary(
			"-",
			cast(call("upper", [value]), types.numeric),
			cast(call("lower", [value]), types.numeric)
		),
	type: types.numeric
}

const rangeWidths: { readonly [C in RangeCarrier]: RangeWidth } = {
	range4: integerWidth,
	range8: integerWidth,
	rangeDate: {
		finite: (value) =>
			and([call("isfinite", [call("lower", [value])]), call("isfinite", [call("upper", [value])])]),
		difference: (value) => binary("-", call("upper", [value]), call("lower", [value])),
		type: types.integer
	}
}

/**
 * The fixed width over a range `value`, total over every range PostgreSQL admits: `CASE WHEN <its endpoints are finite>
 * THEN <its width> = <width> ELSE false END` (rangeWidths). A range of width w is one whose endpoints are w apart; an
 * empty range, an unbounded one and one bounded by ±infinity have no finite width, so none is of width w and the check
 * is false for each, never NULL and never an error: the CASE reads the difference only where it is defined, so what a
 * direct writer of such a range is told is a CHECK violation (23514), its shape's or its width's, whatever order
 * PostgreSQL evaluates the two in.
 */
const rangeWidthPredicate = (value: Expr, width: bigint, carrier: RangeCarrier): Expr => {
	const { finite, difference, type } = rangeWidths[carrier]
	return {
		kind: "case",
		operand: undefined,
		whens: [
			{
				when: finite(value),
				result: eq(difference(value), lit.int(width, type))
			}
		],
		else: lit.bool(false)
	}
}

/**
 * A domain along an endpoint's chain that has a predicate: its name, its predicate's table and the law the model plans
 * for it, which every predicated domain of an owned field's endpoint has (laws/model/model.ts LawModel.domains).
 */
interface PredicatedDomain {
	readonly name: DeclaredName
	readonly predicate: ExprTable
	readonly law: LawId
}

/** The domains with a predicate along an endpoint's domain chain, outermost first, each with its law in `model`. */
const endpointDomains = (
	endpoint: ScalarType,
	model: LawModel
): ReadonlyArray<PredicatedDomain> => {
	const out: Array<PredicatedDomain> = []
	for (let domain = endpoint.domain; domain !== undefined; domain = domain.base.domain) {
		if (domain.predicate !== undefined) {
			const { law } = defined(
				model.domains.get(domain.name),
				`the law of domain ${domain.name}, a range endpoint's, planned for every owned domain`
			)
			out.push({ name: domain.name, predicate: domain.predicate, law })
		}
	}
	return out
}

/** The range a substituted endpoint node reads, which the lowering's scope resolves to the range value. */
const rangeColumnNode = NodeId("range")
const rangeField = grizzleFieldName("range")

/** The endpoint function of each bound. */
const endpointFunctions = { lower: "lower(anyrange)", upper: "upper(anyrange)" } as const

/** The domain predicate's tree with each VALUE replaced by `bound(r)`, the range endpoint function over the range the
 * lowering reads (rangeColumnNode). The endpoint node keeps VALUE's type, the domain's base, which is the endpoint's own
 * carrier. */
const substituteEndpoint = (
	predicate: ScalarExpr,
	bound: "lower" | "upper",
	rangeType: ScalarType,
	carrier: RangeCarrier
): ScalarExpr => {
	const substituted = new Fold<ScalarExpr, ScalarExpr>(function* (e) {
		if (e.kind === "value") {
			const column = builtExpr(
				storedColumn(rangeColumnNode, rangeField, rangeType),
				ExprId(`${e.id}~${bound}`)
			)
			return builtExpr(
				{
					kind: "op",
					op: definedRangeOp(endpointFunctions[bound], carrier),
					args: [column],
					type: e.type,
					nonNull: "strict",
					volatility: "immutable"
				},
				e.id
			)
		}
		const spec = yield* mapArgs<LiveArgs, LiveArgs>(e)
		return sameArgs(e, spec) ? e : builtExpr(spec, e.id)
	})
	return substituted.of(predicate)
}

/** The endpoint check predicate of one domain over a range `value`: P(lower(value)) AND P(upper(value)). Throws a
 * Refusal, which the installer's boundary turns into a failure. */
const rangeEndpointPredicate = (
	names: PhysicalNames,
	value: Expr,
	rangeType: ScalarType,
	domain: PredicatedDomain,
	carrier: RangeCarrier
): Expr => {
	const predicate = unwrap(predicateTree(domain.predicate))
	const side = (bound: "lower" | "upper"): Expr =>
		lowerPersistent(names, substituteEndpoint(predicate, bound, rangeType, carrier), {
			reads: { kind: "row", column: (ref) => (ref.name === rangeField ? value : undefined) },
			loc: SourceLoc(`the ${bound} endpoint check over domain ${domain.name}`, [])
		})
	return and([side("lower"), side("upper")])
}

/**
 * A range's shape check, a storage form (physical/ddl/value-check.ts StorageForm).
 *
 * A range is one base range column, int4range over an integer endpoint, int8range over a bigint one and daterange over a
 * date, NOT NULL like every column. The table never stores two public endpoint columns. Beside the column, every writer
 * meets the named CHECK of its shape, `NOT isempty(c) AND NOT lower_inf(c) AND NOT upper_inf(c) AND lower_inc(c) AND NOT
 * upper_inc(c)`, as a variant's arm field of a range does in its variant's domain. PostgreSQL canonicalizes a discrete
 * range to the half-open form, so an alternate spelling that normalizes to a valid value is accepted and the CHECK
 * validates the stored value. A range value's codec refuses an empty, unbounded or reversed range before any SQL is sent
 * (`admitRange`), and grizzle's own range producers never make one, so it refuses only a direct writer. Its name is the
 * naming door's hashed rangeCheck of the shape.
 */
export const rangeShape = (type: ScalarType): ReadonlyArray<ValueCheck> => {
	const form = rangeFormOf(type)
	return form === undefined
		? []
		: [
				{
					generationProves: false,
					named: (relation, field) => identity.rangeCheck(relation, field, { kind: "shape" }),
					predicate: (value) => rangeShapePredicate(value, form.carrier),
					reason: {
						kind: "type",
						of: (relation, field) =>
							`range shape of ${relation}.${field}: nonempty, bounded and half-open`
					}
				}
			]
}

/**
 * A fixed-width range's width check, a storage form (physical/ddl/value-check.ts StorageForm): its endpoints `<width>`
 * apart where both are finite, false for a range of no finite width (`rangeWidthPredicate`). A range value's codec refuses one whose width differs from its type's fixed width before any SQL is
 * sent (`admitRange`), so it refuses only a direct writer.
 */
export const rangeWidth = (type: ScalarType): ReadonlyArray<ValueCheck> => {
	const form = rangeFormOf(type)
	const width = form?.range.width
	return form === undefined || width === undefined
		? []
		: [
				{
					generationProves: false,
					named: (relation, field) => identity.rangeCheck(relation, field, { kind: "width" }),
					predicate: (value) => rangeWidthPredicate(value, width, form.carrier),
					reason: {
						kind: "type",
						of: (relation, field) => `range width ${width} of ${relation}.${field}`
					}
				}
			]
}

/**
 * A range's endpoint checks, a storage form (physical/ddl/value-check.ts StorageForm): one for each domain with a
 * predicate in the endpoint's chain, outermost first, the domain's predicate with lower(c) and then upper(c) substituted
 * for VALUE, as one conjunction. A range over a domain stores the base range, never a range over the domain, so these
 * checks carry what the domain would check of each endpoint; a violation reports the domain's law, as the domain's own
 * CHECK does, since the library evaluates no domain predicate. A brand-only domain, such as an Instant with no predicate,
 * adds none.
 *
 * The substitution reuses the persistent lowering (`lowerPersistent`) over the domain's own predicate table, with VALUE
 * replaced by the range endpoint node `lower(anyrange)` or `upper(anyrange)` over the range, so the endpoint check and
 * the domain CHECK are one native expression tree over different operands.
 */
export const rangeEndpoints = (
	type: ScalarType,
	cx: ValueCheckContext
): ReadonlyArray<ValueCheck> => {
	const form = rangeFormOf(type)
	return form === undefined
		? []
		: endpointDomains(form.range.endpoint, cx.model).map((domain): ValueCheck => ({
				generationProves: false,
				named: (relation, field) =>
					identity.rangeCheck(relation, field, { kind: "endpoint", domain: domain.name }),
				predicate: (value) => rangeEndpointPredicate(cx.names, value, type, domain, form.carrier),
				reason: { kind: "domain", domain: domain.name, law: domain.law }
			}))
}
