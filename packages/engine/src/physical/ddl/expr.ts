import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import { mapNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import { refuse } from "#compiler/core/canonical.ts"
import { bitInputText } from "#compiler/core/hex.ts"
import { ExprId } from "#compiler/core/ids.ts"
import { childLoc, SourceLoc } from "#compiler/core/loc.ts"
import {
	builtExpr,
	type ColumnRef,
	type LiveArgs,
	outsideSpec,
	sameArgs,
	type ScalarExpr,
	type TypedLiteral,
	withArgs
} from "#compiler/ir/expr.ts"
import type { GeneratedColumnValue, LawField, NativeOf, TheoryTable } from "#compiler/ir/law.ts"
import { fieldColumnType, type PhysicalNames } from "#compiler/ir/physical.ts"
import { baseOf, type ScalarType, rangeOf } from "#compiler/ir/scalar.ts"
import {
	lowerLiteral,
	lowerScalar,
	printedSize,
	type ScalarSite
} from "#compiler/lower/conservative/expr/index.ts"
import { FieldNumbers, sharedExpr } from "#compiler/lower/conservative/expr/share.ts"
import type { InstallBuilder } from "#compiler/physical/ddl/context.ts"
import { closedLeaf } from "#compiler/runtime/write/fill.ts"
import {
	type EvalLeaves,
	rowlessValue,
	type SqlValue,
	sqlNull
} from "#compiler/scalar/compute/evaluate.ts"
import { literalOfHost } from "#compiler/scalar/compute/literal.ts"
import { nativeOp, overloadOf } from "#compiler/scalar/compute/registry.ts"
import { plainType } from "#compiler/scalar/native.ts"
import type { Expr, ColumnGeneration, StoredGeneration } from "#compiler/sql/ast.ts"
import { and, lit, tableCol } from "#compiler/sql/build.ts"
import { identityHooks, transformExpr } from "#compiler/sql/transform.ts"

/**
 * The text an element of an array literal of `type` spells `literal` with, the text its base type's input function
 * reads: a dictionary's element. A quoted spelling's own text, a bare one's digits or word.
 */
export const persistentText = (
	names: PhysicalNames,
	literal: TypedLiteral,
	type: ScalarType
): string => {
	const value = lowerLiteral(names, literal, type)
	if (value.kind !== "literal") {
		return refuse(
			"MalformedDescription",
			SourceLoc("persistent literal", []),
			"a literal of a type an array literal can hold"
		)
	}
	const v = value.value
	switch (v.kind) {
		case "bool":
			return v.value ? "true" : "false"
		case "int":
			return v.value.toString()
		case "float":
			return String(v.value)
		case "decimal":
		case "floatSpecial":
		case "text":
			return v.value
		case "bits":
			return bitInputText(v.hex)
	}
}

/** What a persistent expression reads: a row, a table CHECK's, a range endpoint check's or a backfill's, whose column
 * references are each the row's value at it (`column` answers undefined for one outside the row); or a domain CHECK's
 * VALUE, where no column is in scope. */
type PersistentReading =
	| { readonly kind: "row"; readonly column: (ref: ColumnRef) => Expr | undefined }
	| { readonly kind: "domain" }

interface PersistentScope {
	readonly reads: PersistentReading
	/** Where a refusal is reported. */
	readonly loc: SourceLoc
}

/**
 * The connective `e` is, as PostgreSQL's parser builds it, by the planned forms `forms` of its own operands: an AND or an
 * OR over them, or a BETWEEN of a type grizzle composes (composedSides), which transformAExprBetween builds as the AND of
 * its two sides, `x >= low AND x <= high`; undefined for any other subterm. `deciding` is the operand value that decides
 * it, false for AND and true for OR; `operands` each operand's planned form, undefined for one that does not fold: an AND's
 * or OR's operand's own, a BETWEEN side's the comparison over its operands' planned forms where both fold (betweenSide).
 */
const connectiveOf = (
	e: ScalarExpr,
	forms: ReadonlyMap<ScalarExpr, ScalarExpr>
):
	| { readonly deciding: boolean; readonly operands: ReadonlyArray<ScalarExpr | undefined> }
	| undefined => {
	if (e.kind !== "op") {
		return undefined
	}
	const fn = nativeOp(e.op)?.fn
	if (fn === "and" || fn === "or") {
		return { deciding: fn === "or", operands: e.args.map((a) => forms.get(a)) }
	}
	const sides = composedSides(e)
	if (sides === undefined) {
		return undefined
	}
	const x = forms.get(sides.x)
	return {
		deciding: false,
		operands: sides.bounds.map(([side, bound]) => {
			const limit = forms.get(bound)
			return x === undefined || limit === undefined ? undefined : betweenSide(e, side, x, limit)
		})
	}
}

/**
 * The value PostgreSQL's planner reduces the connective `e` (connectiveOf) to by the planned forms `forms` of its
 * operands, its closed reads `closed`'s: its deciding value where an operand's planned form has it, otherwise undefined,
 * as for any other subterm. An operand the host has no value for decides nothing.
 */
const decidedConnective = (
	e: ScalarExpr,
	forms: ReadonlyMap<ScalarExpr, ScalarExpr>,
	closed: EvalLeaves["closed"]
): boolean | undefined => {
	const connective = connectiveOf(e, forms)
	if (connective === undefined) {
		return undefined
	}
	const decides = connective.operands.some(
		(form) => form !== undefined && evaluated(form, closed) === connective.deciding
	)
	return decides ? connective.deciding : undefined
}

/**
 * The compound subterms of `expr` PostgreSQL's planner folds to constants, each with its planned form: the subterm as
 * the planner reduces it, which reads no row. cookDefault checks a generation expression's immutability by
 * expression_planner before it assigns the expression's collations (upstream/generated-column-collation-before-planning),
 * and eval_const_expressions there reduces more than a subterm that reads no row:
 *
 * - a column, VALUE or parameter reads the row, and a literal is a constant;
 * - a CASE whose condition folds to a value is the arm it selects, the THEN arm where it holds and the ELSE arm where
 *   it is false or NULL, so a row read in the other arm is no read; a cases' simple CASE whose subject folds to a handle
 *   is that handle's arm, its WHENs over constants each folded to its truth;
 * - an AND or OR one of whose operands folds to its deciding value, false for AND and true for OR, is that value, a row
 *   read in another operand no read; a BETWEEN is the AND its parser builds, `x >= low AND x <= high` (connectiveOf),
 *   so one whose operand and a bound fold to a false side is false, a row read in the other bound no read;
 * - any other subterm, and an AND, OR or CASE that none of these decides, is a constant where every operand is, over
 *   its operands' planned forms, as simplify_function evaluates an immutable function of constants.
 *
 * So `GREATEST(CASE WHEN 0 <> 0 THEN t ELSE '' END, '')` is the planner's `GREATEST('', '')`, and
 * `starts_with(CASE WHEN 0 BETWEEN 1 AND n THEN t ELSE '' END, '')` its `starts_with('', '')`, which it evaluates
 * before any collation is assigned, and the host folds each whole. A condition or an operand the host has no value for decides
 * nothing here. One pass over the tree, children first, each shared subterm planned once.
 */
const plannedConstants = (
	expr: ScalarExpr,
	closed: EvalLeaves["closed"]
): ReadonlyMap<ScalarExpr, ScalarExpr> => {
	const constants = new Map<ScalarExpr, ScalarExpr>()
	const planned = new Map<ScalarExpr, ScalarExpr | undefined>()
	/** The boolean literal `value`, the planned form of a connective its operand decides. */
	const truth = (like: ScalarExpr, value: boolean): ScalarExpr =>
		builtExpr(
			{
				kind: "literal",
				value: { kind: "bool", value },
				args: [],
				type: like.type,
				nonNull: "literal"
			},
			ExprId(`${like.id}.planned`)
		)
	/** `e` over its operands' planned forms, itself where none changed. */
	const over = (e: ScalarExpr, forms: ReadonlyMap<ScalarExpr, ScalarExpr>): ScalarExpr => {
		const spec = withArgs<LiveArgs, LiveArgs>(outsideSpec(e), (a) => forms.get(a) ?? a)
		return sameArgs(e, spec) ? e : builtExpr(spec, ExprId(`${e.id}.planned`))
	}
	const plan = (e: ScalarExpr): ScalarExpr | undefined => {
		const known = planned.get(e)
		if (known !== undefined || planned.has(e)) {
			return known
		}
		const forms = new Map<ScalarExpr, ScalarExpr>()
		for (const a of e.args) {
			const form = plan(a)
			if (form !== undefined) {
				forms.set(a, form)
			}
		}
		const form = reduced(e, forms)
		planned.set(e, form)
		if (form !== undefined && e.kind !== "literal") {
			constants.set(e, form)
		}
		return form
	}
	const reduced = (
		e: ScalarExpr,
		forms: ReadonlyMap<ScalarExpr, ScalarExpr>
	): ScalarExpr | undefined => {
		const every = e.args.every((a) => forms.has(a))
		switch (e.kind) {
			case "column":
			case "value":
			case "param":
				return undefined
			case "literal":
				return e
			case "cond": {
				const [p, t, f] = e.args
				const condition = forms.get(p)
				const holds = condition === undefined ? undefined : evaluated(condition, closed)
				return holds === undefined
					? every
						? over(e, forms)
						: undefined
					: forms.get(holds === true ? t : f)
			}
			case "cases": {
				const [subject, ...branches] = e.args
				const form = forms.get(subject)
				const handle = form === undefined ? undefined : evaluated(form, closed)
				const at = typeof handle === "string" ? e.handles.indexOf(handle) : -1
				const branch = branches[at]
				return branch === undefined ? (every ? over(e, forms) : undefined) : forms.get(branch)
			}
			case "op": {
				const decided = decidedConnective(e, forms, closed)
				return decided === undefined ? (every ? over(e, forms) : undefined) : truth(e, decided)
			}
			case "cast":
			case "domainCast":
			case "closedAt":
			case "closedRow":
			case "closedHas":
				return every ? over(e, forms) : undefined
			case "call":
			case "variant":
				return undefined
		}
	}
	plan(expr)
	return constants
}

/**
 * The host's value of `form`, which reads no row, its closed reads applied by `closed`: what PostgreSQL computes under
 * pg_c_utf8 (scalar/compute/evaluate.ts), NULL included, or undefined where the host has no value for it.
 */
const evaluated = (form: ScalarExpr, closed: EvalLeaves["closed"]): SqlValue | undefined => {
	const value = rowlessValue(form, closed)
	return value.ok ? value.value : undefined
}

/**
 * A subterm PostgreSQL's planner folds as its value, the host's exact evaluation of its planned form
 * (`plannedConstants`), which computes what PostgreSQL computes under pg_c_utf8 (scalar/compute/evaluate.ts): the
 * literal of its value, typed by its base; NULL, where it is a boolean, as NULLIF(true, true); undefined where it is NULL
 * of another type, or the host has no value for it, which the caller lowers as written, its own folded subterms each
 * folded. So no collatable function of constants reaches
 * PostgreSQL, which pre-evaluates one in a generation expression before it assigns the expression's collations and
 * refuses it with 42P22 (upstream/generated-column-collation-before-planning); a NULL of another type reaches it only
 * through a closed read and the strict operations over it, which PostgreSQL folds to NULL without calling them.
 */
const foldedConstant = (
	names: PhysicalNames,
	expr: ScalarExpr,
	closed: EvalLeaves["closed"]
): Expr | undefined => {
	const value = evaluated(expr, closed)
	if (value === undefined) {
		return undefined
	}
	if (value !== sqlNull) {
		return lowerLiteral(names, literalOfHost(value, expr.type), expr.type)
	}
	return baseOf(expr.type).carrier === "bool"
		? { kind: "nullif", expr: lit.bool(true), absent: lit.bool(true) }
		: undefined
}

/** The SQL of the expression tree `expr` in `scope`: the scalar IR of a CHECK, a domain CHECK, a partial-index predicate or a
 * STORED generated column, lowered by the one scalar lowering (lower/conservative/expr/index.ts lowerScalar) at its
 * persistent site. Throws a Refusal, which the installer's boundary turns into a Result.
 *
 * What differs from a query is the site:
 *
 * - a column is the row's own, unqualified (`"budget"`), resolved to its installed identifier; a CHECK reads no other
 *   row;
 * - VALUE is the domain's value, admitted only in a domain CHECK;
 * - a parameter has no meaning in the schema and is refused;
 * - a cast names its type's installed column type;
 * - a compound subterm PostgreSQL's planner folds (`plannedConstants`) is its value (`foldedConstant`), and a BETWEEN
 *   whose operand the planner folds is the conjunction PostgreSQL reads it as (`composedBetween`);
 * - like a query's, its shared subterms are evaluated once (lower/conservative/expr/share.ts sharedExpr), each rewrite
 *   measured by the text this site prints.
 *
 * The IS TRUE wrapper of a CHECK is not added here: the printer wraps every CHECK. */
export const lowerPersistent = (
	names: PhysicalNames,
	expr: ScalarExpr,
	scope: PersistentScope
): Expr => {
	const host = closedLeaf(names.closedIndex)
	const lowered = (e: ScalarExpr): Expr =>
		lowerScalar(e, persistentSite(names, scope, host, plannedConstants(e, host)))
	return lowered(
		sharedExpr(expr, {
			closed: names.closedRelations,
			host,
			size: (e) => printedSize(() => lowered(e)),
			numbers: new FieldNumbers()
		})
	)
}

/** A row expression of `relation`'s own columns, a CHECK's predicate, a generated field's expression or a law column's
 * selection or term, lowered as persistent SQL over the table's columns: a field's by its name, or a law column the
 * law model adds to the relation by its identifier, which a family's CHECKs and a generated law column read (a
 * tree root's `‹s› = at`, a fold's `after = combine(before, x)`). A reference to anything else is refused as MalformedDescription. */
export const lowerRow = (
	b: Pick<InstallBuilder, "names" | "lawColumnsOf">,
	relation: Pick<TheoryTable, "name" | "fields">,
	expr: ScalarExpr,
	label: string
): Expr => {
	const lawColumns = b.lawColumnsOf(relation.name)
	return lowerPersistent(b.names, expr, {
		reads: {
			kind: "row",
			column: (ref) => {
				const column =
					relation.fields.find((f) => f.name === ref.name)?.column ??
					(lawColumns.has(ref.name) ? ref.name : undefined)
				return column === undefined ? undefined : tableCol(column)
			}
		},
		loc: SourceLoc(label, [])
	})
}

/** The persistent site of a tree in `scope` (lowerPersistent), each of `constants`, the subterms PostgreSQL's planner
 * folds, as the value of its planned form where the host, its closed reads `host`'s, has one. */
const persistentSite = (
	names: PhysicalNames,
	scope: PersistentScope,
	host: EvalLeaves["closed"],
	constants: ReadonlyMap<ScalarExpr, ScalarExpr>
): ScalarSite => {
	const site: ScalarSite = {
		names,
		at: (expr) => childLoc(scope.loc, "expressions", expr.id),
		leaf: (expr) => {
			const at = site.at(expr)
			switch (expr.kind) {
				case "column": {
					const column = scope.reads.kind === "row" ? scope.reads.column(expr.column) : undefined
					return (
						column ??
						refuse(
							"MalformedDescription",
							at,
							`a column ${expr.column.name} of the constrained row`
						)
					)
				}
				case "value":
					return scope.reads.kind === "domain"
						? { kind: "domainValue" }
						: refuse("MalformedDescription", at, "VALUE only inside a domain CHECK")
				case "param":
					return refuse("MalformedDescription", at, "a persistent expression without parameters")
			}
		},
		castType: (type) => fieldColumnType(names, type).type,
		whole: (expr) => {
			const planned = constants.get(expr)
			return (
				(planned === undefined ? undefined : foldedConstant(names, planned, host)) ??
				(expr.kind === "op" ? composedBetween(names, expr, site, host, constants) : undefined)
			)
		}
	}
	return site
}

/** Whether PostgreSQL's planner folds a subterm: a literal, or a compound subterm of the tree's constants. */
const readsNoRow = (e: ScalarExpr, constants: ReadonlyMap<ScalarExpr, ScalarExpr>): boolean =>
	e.kind === "literal" || constants.has(e)

/** A subterm as PostgreSQL's planner reads it: its planned form where it folds, otherwise itself. */
const plannedOf = (e: ScalarExpr, constants: ReadonlyMap<ScalarExpr, ScalarExpr>): ScalarExpr =>
	constants.get(e) ?? e

/**
 * A BETWEEN's operand and its bounds, each with the side it stands on, `x >= low` and `x <= high`, as PostgreSQL's
 * parser reads every BETWEEN (transformAExprBetween), where grizzle composes it from those comparisons: undefined for
 * any other subterm, and for a BETWEEN of ranges or vectors.
 */
const composedSides = (
	expr: ScalarExpr & { readonly kind: "op" }
):
	| {
			readonly x: ScalarExpr
			readonly bounds: readonly [readonly ["ge", ScalarExpr], readonly ["le", ScalarExpr]]
	  }
	| undefined => {
	const [x, low, high] = expr.args
	const all = [expr.type, ...expr.args.map((a) => a.type)]
	return nativeOp(expr.op)?.fn === "between" &&
		x !== undefined &&
		low !== undefined &&
		high !== undefined &&
		!all.some((t) => rangeOf(t) !== undefined || t.carrier === "vector")
		? {
				x,
				bounds: [
					["ge", low],
					["le", high]
				]
			}
		: undefined
}

/**
 * The side `fn` of the BETWEEN `expr` (composedSides) over `subject` and `limit`, its operand's planned form and a
 * bound's or themselves: `subject >= limit` or `subject <= limit`, by the comparison of the BETWEEN's operand's base.
 */
const betweenSide = (
	expr: ScalarExpr & { readonly kind: "op" },
	fn: "ge" | "le",
	subject: ScalarExpr,
	limit: ScalarExpr
): ScalarExpr => {
	const [x] = expr.args
	if (x === undefined) {
		defect("a BETWEEN of an operand and two bounds")
	}
	const carrier = baseOf(x.type).carrier
	const op = overloadOf(fn, [carrier, carrier])
	if (op === undefined || op.partial) {
		defect(`a total ${fn} over ${carrier}, of which every BETWEEN over it is composed`)
	}
	return builtExpr(
		{
			kind: "op",
			form: "fixed",
			op: op.id,
			args: [subject, limit],
			type: plainType("bool"),
			nonNull: "strict",
			volatility: op.volatility
		},
		ExprId(`${expr.id}.${fn}`)
	)
}

/**
 * A BETWEEN whose operand reads no row as the conjunction PostgreSQL reads it as, `x >= low AND x <= high`, each side
 * of two operands PostgreSQL's planner folds the value of their planned forms (foldedConstant), as every constant
 * subterm is, so no comparison of two constants reaches a generation expression, which refuses one (42P22); undefined
 * for any other subterm, and a BETWEEN whose operand reads the row, which compares it alone with each bound.
 */
const composedBetween = (
	names: PhysicalNames,
	expr: ScalarExpr & { readonly kind: "op" },
	site: ScalarSite,
	host: EvalLeaves["closed"],
	constants: ReadonlyMap<ScalarExpr, ScalarExpr>
): Expr | undefined => {
	const sides = composedSides(expr)
	if (sides === undefined || !readsNoRow(sides.x, constants)) {
		return undefined
	}
	const x = sides.x
	const [[ge, low], [le, high]] = sides.bounds
	const side = (fn: "ge" | "le", bound: ScalarExpr): Expr =>
		(readsNoRow(bound, constants)
			? foldedConstant(
					names,
					betweenSide(expr, fn, plannedOf(x, constants), plannedOf(bound, constants)),
					host
				)
			: undefined) ?? lowerScalar(betweenSide(expr, fn, x, bound), site)
	return and([side(ge, low), side(le, high)])
}

/**
 * A field's column's generation: a generated field's `GENERATED ALWAYS AS (e) STORED`, its
 * expression lowered over the row's own columns, or a plain column for a field the caller writes and for one grizzle writes, a
 * family's drawn field, a fold's accumulated one, or a key generation, which its key's CHECK proves (laws/model/plan.ts
 * keyGenerationCheck).
 */
export const fieldGeneration = (
	b: Pick<InstallBuilder, "names" | "lawColumnsOf">,
	relation: TheoryTable,
	field: LawField
): ColumnGeneration => {
	switch (field.writing.kind) {
		case "generated":
			return {
				kind: "stored",
				expr: lowerRow(
					b,
					relation,
					field.writing.expr,
					`generated field ${relation.name}.${field.name}`
				)
			}
		case "caller":
		case "drawn":
		case "accumulated":
		case "instant":
		case "place":
		case "keyGenerated":
			return { kind: "plain" }
	}
}

/**
 * A row expression of `relation` lowered as `lowerRow` lowers it, with each generated field it reads replaced by that
 * field's own generation, which reads the row's written fields alone: what a generated column reads, since PostgreSQL
 * refuses a generation expression that reads another generated column (42P17, "cannot use generated column in column
 * generation expression"). The stored field holds the same value on every row, so the column computes what the law
 * reads.
 */
const lowerWrittenRow = (
	b: Pick<InstallBuilder, "names" | "lawColumnsOf">,
	relation: TheoryTable,
	expr: ScalarExpr,
	label: string
): Expr =>
	transformExpr(lowerRow(b, relation, expr, label), {
		...identityHooks,
		expr: (e) => {
			const field =
				e.kind === "column" && e.table === undefined
					? relation.fields.find((f) => f.column === e.column)
					: undefined
			return field?.writing.kind === "generated"
				? lowerRow(
						b,
						relation,
						field.writing.expr,
						`generated field ${relation.name}.${field.name}`
					)
				: e
		}
	})

/** A generated column a law adds, before its table holds it: its STORED generation, a total one's term alone, NOT
 * NULL, and a guarded one's `CASE WHEN <every guard conjunct> THEN <term> END`, null where the guard fails, every
 * expression lowered over the row's written fields (`lowerWrittenRow`). */
export const lawColumnGeneration = (
	b: Pick<InstallBuilder, "names" | "lawColumnsOf">,
	o: NativeOf<"LawColumn">,
	value: GeneratedColumnValue,
	label: string
): StoredGeneration => {
	const expr = lowerWrittenRow(b, o.relation, value.term, label)
	switch (value.kind) {
		case "total":
			return { kind: "stored", expr }
		case "guarded":
			return {
				kind: "partial",
				when: and(mapNonEmpty(value.guard, (g) => lowerWrittenRow(b, o.relation, g, label))),
				expr
			}
	}
}
