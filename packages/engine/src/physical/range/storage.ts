import { domainLaw } from "#compiler/analysis/theory/description.ts"
import { unwrap } from "#compiler/core/canonical.ts"
import {
	type DeclaredName,
	type Identity,
	identifierOf,
	identity
} from "#compiler/core/identity.ts"
import { type ConstraintName, ExprId, type LawId, NodeId } from "#compiler/core/ids.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import { compareStrings } from "#compiler/core/order.ts"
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
import type { LawField, TheoryRelation } from "#compiler/ir/law.ts"
import type { PhysicalReason } from "#compiler/ir/products.ts"
import {
	baseOf,
	type ScalarType,
	type RangeCarrier,
	rangeCarrierOf,
	rangeOf
} from "#compiler/ir/scalar.ts"
import type { ConstraintLaw, LawModel } from "#compiler/laws/model/model.ts"
import type { InstallBuilder } from "#compiler/physical/ddl/context.ts"
import { lowerPersistent } from "#compiler/physical/ddl/expr.ts"
import { enforcement, lawReasons } from "#compiler/physical/obligations/graph.ts"
import { recordedLaw } from "#compiler/runtime/law-entry.ts"
import { definedRangeOp } from "#compiler/scalar/compute/registry.ts"
import { type DeclaredEntries, derivedStatement } from "#compiler/schema/declared-entries.ts"
import type { Expr, TableConstraint } from "#compiler/sql/ast.ts"
import { and, binary, call, cast, eq, lit, not, tableCol, types } from "#compiler/sql/build.ts"

/** One CHECK of one range column, with its name and the reasons its physical object carries: its shape, its fixed width,
 * or an endpoint CHECK, which substitutes the predicate of a domain along the endpoint's chain and stands after that
 * declared domain. */
type RangeConstraint = {
	readonly relation: StoredRelation
	readonly named: Identity<"rangeCheck">
	readonly constraint: TableConstraint & { readonly kind: "check"; readonly name: ConstraintName }
	readonly reasons: ReadonlyArray<PhysicalReason>
} & (
	| { readonly kind: "shape" | "width" }
	| { readonly kind: "endpoint"; readonly domain: DeclaredName }
)

type StoredRelation = Extract<TheoryRelation, { readonly kind: "relation" }>

/** A range column type's range carrier, its endpoint, and its fixed width when it has one. */
interface RangeColumnInfo {
	readonly carrier: RangeCarrier
	readonly endpoint: ScalarType
	readonly width: bigint | undefined
}

/** The range information of a column type, or undefined when the column is no range. */
const rangeColumnInfo = (t: ScalarType): RangeColumnInfo | undefined => {
	const b = baseOf(t)
	const carrier = rangeCarrierOf(b)
	const range = rangeOf(b)
	return carrier === undefined || range === undefined
		? undefined
		: { carrier, endpoint: range.endpoint, width: range.width }
}

/**
 * The range shape over the column: nonempty, bounded on both sides, lower bound inclusive and upper bound exclusive;
 * over dates, its endpoints among the days a CalendarDate spells, 0001-01-01 to 9999-12-31, which PostgreSQL's date
 * exceeds.
 */
const rangeShapePredicate = (column: string, carrier: RangeCarrier): Expr => {
	const c = tableCol(column)
	const shape = [
		not(call("isempty", [c])),
		not(call("lower_inf", [c])),
		not(call("upper_inf", [c])),
		call("lower_inc", [c]),
		not(call("upper_inc", [c]))
	] as const
	return carrier === "rangeDate"
		? and([
				...shape,
				binary(">=", call("lower", [c]), lit.text(firstCalendarDate, types.date)),
				binary("<=", call("upper", [c]), lit.text(lastCalendarDate, types.date))
			])
		: and(shape)
}

/**
 * The fixed width over the column: upper(c)::numeric - lower(c)::numeric = <width> over integers, both endpoints cast
 * to numeric so no width at the endpoint type's limits overflows; upper(c) - lower(c) = <width> over dates, whose
 * difference is the integer count of days between them.
 */
const rangeWidthPredicate = (column: string, width: bigint, carrier: RangeCarrier): Expr => {
	const c = tableCol(column)
	return carrier === "rangeDate"
		? eq(binary("-", call("upper", [c]), call("lower", [c])), lit.int(width, types.integer))
		: eq(
				binary(
					"-",
					cast(call("upper", [c]), types.numeric),
					cast(call("lower", [c]), types.numeric)
				),
				lit.int(width, types.numeric)
			)
}

/** A domain along an endpoint's chain that has a predicate: its name and its predicate's table. */
interface PredicatedDomain {
	readonly name: DeclaredName
	readonly predicate: ExprTable
}

/** The domains with a predicate along an endpoint's domain chain, outermost first. */
const endpointDomains = (endpoint: ScalarType): ReadonlyArray<PredicatedDomain> => {
	const out: Array<PredicatedDomain> = []
	for (let domain = endpoint.domain; domain !== undefined; domain = domain.base.domain) {
		if (domain.predicate !== undefined) {
			out.push({ name: domain.name, predicate: domain.predicate })
		}
	}
	return out
}

/** The column a substituted endpoint node reads; the substitution's column scope resolves it to the range column. */
const rangeColumnNode = NodeId("range")

/** The endpoint function of each bound. */
const endpointFunctions = { lower: "lower(anyrange)", upper: "upper(anyrange)" } as const

/** The domain predicate's tree with each VALUE replaced by `bound(c)`, the range endpoint function over the column.
 * The endpoint node keeps VALUE's type, the domain's base, which is the endpoint's own carrier. */
const substituteEndpoint = (
	predicate: ScalarExpr,
	bound: "lower" | "upper",
	field: string,
	rangeType: ScalarType,
	carrier: RangeColumnInfo["carrier"]
): ScalarExpr => {
	const substituted = new Fold<ScalarExpr, ScalarExpr>(function* (e) {
		if (e.kind === "value") {
			const column = builtExpr(
				storedColumn(rangeColumnNode, field, rangeType),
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

/** The endpoint CHECK predicate of one domain over the range column: P(lower(c)) AND P(upper(c)). */
const rangeEndpointPredicate = (
	b: InstallBuilder,
	relation: string,
	field: string,
	rangeType: ScalarType,
	domain: PredicatedDomain,
	carrier: RangeColumnInfo["carrier"]
): Expr => {
	const column = b.names.column(relation, field)
	const predicate = unwrap(predicateTree(domain.predicate))
	const side = (bound: "lower" | "upper"): Expr => {
		const substituted = substituteEndpoint(predicate, bound, field, rangeType, carrier)
		return lowerPersistent(b.names, substituted, {
			reads: { kind: "row", column: (ref) => (ref.name === field ? tableCol(column) : undefined) },
			loc: SourceLoc(
				`the ${bound} endpoint check of ${relation}.${field} over domain ${domain.name}`,
				[]
			)
		})
	}
	return and([side("lower"), side("upper")])
}

/** The laws of a domain: those its domain's native object enforces. */
const domainLaws = (model: LawModel, domain: DeclaredName): ReadonlyArray<LawId> =>
	model.natives.flatMap(({ object }) =>
		object.kind === "Domain" && object.name === domain ? object.lawIds : []
	)

/** An endpoint CHECK of a range column: the domain along the endpoint's chain whose predicate it substitutes, its name
 * minted at the naming door, and the laws a violation reports, the domain's own. */
interface RangeEndpoint {
	readonly domain: PredicatedDomain
	readonly named: Identity<"rangeCheck">
	readonly laws: ReadonlyArray<LawId>
}

/** A range column of a stored relation: its field, its range information, and one endpoint CHECK per domain with a
 * predicate along its endpoint's chain, outermost first. */
export interface RangeColumn {
	readonly relation: StoredRelation
	readonly field: LawField
	readonly info: RangeColumnInfo
	readonly endpoints: ReadonlyArray<RangeEndpoint>
}

/** Every stored relation's range columns, in relation name order, then field order. */
export const rangeColumns = (model: LawModel): ReadonlyArray<RangeColumn> =>
	Object.values(model.theory.relations)
		.flatMap((r) => (r.kind === "relation" ? [r] : []))
		.toSorted((x, y) => compareStrings(x.name, y.name))
		.flatMap((relation) =>
			relation.fields.flatMap((field): ReadonlyArray<RangeColumn> => {
				const info = rangeColumnInfo(field.type)
				return info === undefined
					? []
					: [
							{
								relation,
								field,
								info,
								endpoints: endpointDomains(info.endpoint).map((domain) => ({
									domain,
									named: identity.rangeCheck(relation.name, field.name, {
										kind: "endpoint",
										domain: domain.name
									}),
									laws: domainLaws(model, domain.name)
								}))
							}
						]
			})
		)

/** Each range endpoint CHECK with the law a violation reports, for the constraint-to-law map: an endpoint CHECK reports
 * its domain's law, described as the domain, because the library evaluates no domain predicate; the shape and
 * width CHECKs report none, because a range value's codec refuses an empty, unbounded or reversed range and one whose
 * width differs from the column's fixed width before any SQL is sent (`admitRange`), and grizzle's own range producers
 * never make one. */
export const rangeConstraintLaws = (
	columns: ReadonlyArray<RangeColumn>,
	declared: DeclaredEntries["domains"]
): ReadonlyArray<ConstraintLaw> =>
	columns.flatMap((c) =>
		c.endpoints.flatMap((e): ReadonlyArray<ConstraintLaw> => {
			const [law] = e.laws
			return law === undefined
				? []
				: [
						{
							kind: "constraint",
							name: identifierOf(e.named),
							owner: c.relation.ident,
							laws: [
								{
									law,
									described: recordedLaw(
										domainLaw(e.domain.name),
										declared.get(e.domain.name) ?? derivedStatement
									)
								}
							]
						}
					]
		})
	)

/** One of a range column's CHECKs, its name kept for the installation's census. */
const rangeCheck = (
	b: InstallBuilder,
	named: Identity<"rangeCheck">,
	predicate: Expr
): Pick<RangeConstraint, "named" | "constraint"> => ({
	named,
	constraint: { kind: "check", name: b.name(named), predicate }
})

/** The CHECKs of one range column: its shape, its width, then its endpoint CHECKs. Throws a Refusal, which the
 * installer's boundary turns into a failure. */
const rangeColumnConstraints = (
	b: InstallBuilder,
	c: RangeColumn
): ReadonlyArray<RangeConstraint> => {
	const relation = c.relation.name
	const field = c.field.name
	const column = b.names.column(relation, field)
	const label = `${relation}.${field}`
	const shape: RangeConstraint = {
		relation: c.relation,
		kind: "shape",
		...rangeCheck(
			b,
			identity.rangeCheck(relation, field, { kind: "shape" }),
			rangeShapePredicate(column, c.info.carrier)
		),
		reasons: [enforcement(`range shape of ${label}: nonempty, bounded and half-open`)]
	}
	const width = c.info.width
	return [
		shape,
		...(width === undefined
			? []
			: [
					{
						relation: c.relation,
						kind: "width",
						...rangeCheck(
							b,
							identity.rangeCheck(relation, field, { kind: "width" }),
							rangeWidthPredicate(column, width, c.info.carrier)
						),
						reasons: [enforcement(`range width ${width} of ${label}`)]
					} as const
				]),
		...c.endpoints.map((e): RangeConstraint => ({
			relation: c.relation,
			kind: "endpoint",
			domain: e.domain.name,
			...rangeCheck(
				b,
				e.named,
				rangeEndpointPredicate(b, relation, field, c.field.type, e.domain, c.info.carrier)
			),
			reasons:
				e.laws.length > 0
					? lawReasons(e.laws)
					: [enforcement(`range endpoints of ${label} in domain ${e.domain.name}`)]
		}))
	]
}

/** The range CHECKs as physical objects: each an `ALTER TABLE ... ADD CONSTRAINT ... CHECK` in Structure after its
 * table, and an endpoint CHECK after its declared domain when the installation has one, so the installation reads as
 * the domain first. On a fresh installation the table is empty, so the CHECK is the one a hand-written CREATE TABLE
 * declares inline. */
const addRangeChecks = (b: InstallBuilder, constraints: ReadonlyArray<RangeConstraint>): void => {
	for (const c of constraints) {
		const domain = c.kind === "endpoint" ? b.domainOf(c.domain) : undefined
		b.add(
			{
				kind: "check",
				ident: {
					kind: "constraint",
					schema: b.names.levelOf(c.relation.name),
					relation: b.names.relationNamed(c.relation.name),
					name: c.named
				},
				ddl: [
					{
						kind: "alterTable",
						table: b.names.relation(c.relation.name),
						actions: [{ kind: "addConstraint", constraint: c.constraint, notValid: false }]
					}
				],
				reasons: c.reasons,
				phase: "structure"
			},
			[b.table(c.relation.name), ...(domain === undefined ? [] : [domain])]
		)
	}
}

/** Range storage: the CHECKs every range column of the plan's (`rangeColumns`) carries, as physical objects.
 *
 * A range is one base range column, int4range over an integer endpoint, int8range over a bigint one and daterange over a
 * date, NOT NULL like every column. The table never stores two public endpoint columns. Beside the column, every writer meets these native
 * CHECKs, each wrapped in IS TRUE by the printer:
 *
 * - the shape, `<table>__check__<column>_range`: `NOT isempty(c) AND NOT lower_inf(c) AND NOT upper_inf(c) AND
 *   lower_inc(c) AND NOT upper_inc(c)`. PostgreSQL canonicalizes a discrete range to the half-open form, so an
 *   alternate spelling that normalizes to a valid value is accepted and the CHECK validates the stored value;
 * - a fixed width, `<table>__check__<column>_width`: `upper(c)::numeric - lower(c)::numeric = <width>`, both endpoints
 *   cast to numeric before the subtraction so no width at the endpoint type's limits overflows;
 * - a domain endpoint, `<table>__check__<column>_<domain>` for each domain with a predicate in the endpoint's
 *   chain, outermost first: the domain's predicate with lower(c) and then upper(c) substituted for VALUE, as one
 *   conjunction. A range over a domain stores the base range, never a range over the domain, so these CHECKs carry
 *   what the domain would check of each endpoint; a violation reports the domain's law, as the domain's own CHECK
 *   does. A brand-only domain, such as an Instant with no predicate, adds none.
 *
 * The substitution reuses the persistent lowering (`lowerPersistent`) over the domain's own predicate table, with
 * VALUE replaced by the range endpoint node `lower(anyrange)` or `upper(anyrange)` over the column, so the endpoint CHECK
 * and the domain CHECK are one native expression tree over different operands.
 *
 * Every name is minted at the naming door from the CHECK's identity (identity.rangeCheck). The CHECKs are their
 * own physical objects in Structure, after their table. Every installation adds them before any caller extension runs
 * (program/install.ts installationOver), so no installation path can leave them out. */
export const addRangeStorage = (b: InstallBuilder, columns: ReadonlyArray<RangeColumn>): void => {
	addRangeChecks(
		b,
		columns.flatMap((c) => rangeColumnConstraints(b, c))
	)
}
