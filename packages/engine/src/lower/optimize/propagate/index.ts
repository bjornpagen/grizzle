import {
	headNonEmpty,
	isNonEmpty,
	mapNonEmpty,
	sortNonEmpty
} from "@bjornpagen/grizzle-text/base/nonempty"
import { canonicalTextOf } from "#compiler/core/canonical.ts"
import type { FieldName } from "#compiler/core/field-name.ts"
import type { NodeId, OccurrenceId, VarId } from "#compiler/core/ids.ts"
import { compareStrings, mapInput } from "#compiler/core/order.ts"
import { groupedSets, membersOf } from "#compiler/core/set.ts"
import { type ColumnRef, describeOp, type ScalarExpr } from "#compiler/ir/expr.ts"
import { drive } from "#compiler/ir/fold.ts"
import {
	type Cell,
	type EditNode,
	type EditRefs,
	edgesOf,
	type HeadingColumn,
	type KindOver,
	keptRefs,
	mapNode,
	type RelNode,
	regionVarClasses,
	unionArms,
	type ValidDag,
	type VarDecl
} from "#compiler/ir/rel.ts"
import {
	baseOf,
	enteredType,
	equalityIsIdentity,
	type ScalarType,
	sameScalarType
} from "#compiler/ir/scalar.ts"
import { pairOf, pairsOf } from "#compiler/logical/join-condition.ts"
import { conjuncts, equalityOperands } from "#compiler/logical/props.ts"
import { DagEditor } from "#compiler/lower/optimize/demand/editor.ts"
import {
	certifyLocal,
	type RewriteCx,
	traversalPass
} from "#compiler/lower/optimize/demand/frame.ts"
import { conjunction } from "#compiler/lower/optimize/simplify/boolean.ts"
import { meets } from "#compiler/scalar/compute/types.ts"

const propagateRules = {
	restrict: "propagate.restrict",
	substitute: "propagate.substitute"
} as const

/**
 * What a column holds in every row its node delivers: one value of the statement's own, a parameter through its casts,
 * by the expression that spells it (`value`); or a fact of a set the call passes in, one of a single column (`member`,
 * an InputSet whose one column is its whole heading, so a set of values: lower/conservative/input-set), every row's
 * value one of the set's. A value binds a key as a parameter does, `t.child = $1`; a set binds it as the call's rows
 * do, a join with the set at the column, so a relation parameter keys a read as a scalar one does (metis's and
 * qti-pie's batched calls, one call over the set of their units' keys).
 */
type Held =
	| { readonly kind: "value"; readonly value: ScalarExpr }
	| { readonly kind: "member"; readonly set: Cell }

/** The columns of one node that hold something of the call's own in every row (Held), each by what it holds. */
type Values = ReadonlyMap<FieldName, Held>

const none: Values = new Map()

/** `value` held. */
const valueHeld = (value: ScalarExpr): Held => ({ kind: "value", value })

/**
 * A set's identity: what fills it (ir/rel.ts InputSetInput) and its heading. Two InputSets of one input are one set, a
 * relation parameter a query matches twice or in two rules being two nodes of one fill.
 */
const setText = (set: Cell): string =>
	canonicalTextOf([
		set.current.kind === "InputSet" ? set.current.input : set.id,
		set.current.heading
	])

/** The one-column InputSet `set`'s column, the values a column held a member of it holds, where `set` is one. */
const memberColumn = (set: Cell): HeadingColumn | undefined => {
	const [only, ...rest] = set.current.heading
	return set.current.kind === "InputSet" && only !== undefined && rest.length === 0
		? only
		: undefined
}

type Region = KindOver<"MatchRegion", EditRefs>

/** What the pass reads of a rewrite's state: the editor, its cells, and where a rewrite's certificate is recorded. */
type PropagateCx = Pick<RewriteCx, "editor" | "cells" | "certify">

/**
 * Whether two statement values are one value: one parameter through the same casts to the same types. A parameter's
 * role is only how its placeholder is cast where it is spelled, never what it holds, and so are its domain and its
 * text's refinement, which judge a value and change none (enteredType): one placeholder read at its column's refined
 * text (heldAs) and as the plain text a filter spells it at is one value. So a node one reader keeps at the parameter
 * through a source that holds its column there and another through a filter of the parameter is kept at it, where
 * their meet kept it at none and the node was read over every learner (edullm's decideStage: the child, the package
 * and the path its readers keep DirectSessionOpen at, its reads binding no key of unit Learner). Every other part of
 * its base stays the type: a placeholder read at another numeric typmod rounds to another value.
 */
const sameValue = (a: ScalarExpr, b: ScalarExpr): boolean => {
	if (a === b) {
		return true
	}
	if (a.kind === "param") {
		return (
			b.kind === "param" &&
			a.param === b.param &&
			sameScalarType(enteredType(baseOf(a.type)), enteredType(baseOf(b.type)))
		)
	}
	if (!sameScalarType(a.type, b.type)) {
		return false
	}
	switch (a.kind) {
		case "cast":
			return b.kind === "cast" && a.cast === b.cast && sameValue(a.args[0], b.args[0])
		case "domainCast":
			return b.kind === "domainCast" && sameValue(a.args[0], b.args[0])
		case "column":
		case "value":
		case "literal":
		case "op":
		case "cond":
		case "cases":
		case "variant":
		case "closedAt":
		case "closedRow":
		case "closedHas":
		case "call":
			return false
	}
}

/**
 * The value a column of type `column` an equality holds at `value` holds, at the column's type: the value itself; or a
 * parameter compared at the text the column's refinement enters at (scalar.ts enteredType), read at the column's own
 * type, since in every row the equality keeps it is the column's value, which the refinement holds. A refined text's
 * parameter is compared as text where it is spelled, so its value would otherwise stand at no column of its own type,
 * and no reader of the column would read it at the parameter (edullm's learner, a refined text: a write's navigation
 * read Visit at Session's column, and its insert took Mark's child from that column). None for any other value. The
 * parameter read at the column's type is held (ir/expr.ts ParamRole), bound as the comparison binds it but read at the
 * refinement, and an expression of its own, which `ed` builds under a fresh label: the filter that compares it still
 * holds the parameter as it is spelled, and a DAG holds one expression under each label.
 */
const heldAs = (ed: DagEditor, column: ScalarType, value: ScalarExpr): ScalarExpr | undefined =>
	sameScalarType(column, value.type)
		? value
		: value.kind === "param" && sameScalarType(value.type, enteredType(column))
			? ed.expr({ ...value, role: "held", type: column })
			: undefined

/** Whether a value of `value`'s type may stand as a constant of a source column of `column`'s type (its base, or the exact family it widens into), compared at the column's type. */
const fits = (column: ScalarType, value: ScalarType): boolean =>
	sameScalarType(baseOf(column), baseOf(value)) || meets(baseOf(column), baseOf(value))

/** What a column reference reads, where its node holds the column at a statement value: that value. */
type ValueOf = (ref: ColumnRef) => ScalarExpr | undefined

/**
 * Whether `e` is a statement value once each column `valueOf` holds at one is read as that value: such a column, or a
 * parameter, through casts and domain casts, immutable. A statement value is one value wherever the statement reads it,
 * as cheap to read again as its placeholder is, so a reference to a column that holds it may read it in the column's
 * place; a literal is spelled where it is written, and a computation over parameters is no placeholder's to repeat.
 */
const closes = (e: ScalarExpr, valueOf: ValueOf): boolean =>
	e.kind === "column"
		? valueOf(e.column) !== undefined
		: e.volatility === "immutable" &&
			(e.kind === "param" ||
				((e.kind === "cast" || e.kind === "domainCast") && closes(e.args[0], valueOf)))

/** `e` with each column reference `valueOf` holds at a value read as that value, where the value has the reference's type. */
const readThrough = (ed: DagEditor, e: ScalarExpr, valueOf: ValueOf): ScalarExpr =>
	ed.copyExpr(e, (ref, expr) => {
		const value = valueOf(ref)
		return value !== undefined && sameScalarType(value.type, expr.type) ? value : undefined
	})

/**
 * The column of `input` a conjunct of a filter's predicate holds at a value, where it is one: `column = v` of
 * PostgreSQL's equality, v a statement value once read through `valueOf`, with v as it is spelled.
 */
const fixing = (
	conjunct: ScalarExpr,
	input: Cell,
	valueOf: ValueOf
): { readonly column: FieldName; readonly value: ScalarExpr } | undefined => {
	const operands = equalityOperands(conjunct)
	if (operands === undefined) {
		return undefined
	}
	const [x, y] = operands
	const at = (column: ScalarExpr, value: ScalarExpr) =>
		column.kind === "column" && column.column.node === input.id && closes(value, valueOf)
			? { column: column.column.name, value }
			: undefined
	return at(x, y) ?? at(y, x)
}

/** The columns of `input` a conjunct `e` of a filter's predicate equates with a literal, PostgreSQL's equality. */
const literalFixings = (e: ScalarExpr, input: Cell): ReadonlyArray<FieldName> => {
	const operands = equalityOperands(e)
	if (operands === undefined) {
		return []
	}
	const [x, y] = operands
	const at = (column: ScalarExpr, value: ScalarExpr): ReadonlyArray<FieldName> =>
		column.kind === "column" && column.column.node === input.id && value.kind === "literal"
			? [column.column.name]
			: []
	return [...at(x, y), ...at(y, x)]
}

/**
 * The columns of `input` a conjunct of a filter's predicate `pred` equates with a literal (`literalFixings`): each
 * column whose canonical value is that literal (`fixings`).
 */
const literalFixed = (pred: ScalarExpr, input: Cell): ReadonlySet<FieldName> =>
	new Set(conjuncts(pred).flatMap((e) => literalFixings(e, input)))

/**
 * The columns of `input` a filter's predicate `pred` holds at a value (fixing), each value read through `valueOf`. A
 * column's canonical value is its most specific name, a literal over a parameter and a parameter over a column, so a
 * column a conjunct equates with a literal holds that literal, which is spelled where it is written and never read in
 * the column's place: it holds no statement value, and a conjunct equating it with a parameter stays as written. So
 * `Bool = 0 AND Bool = $p` keeps Bool, fixed to 0, wherever it is read, where reading it as `$p` left `$p = 0` and a
 * reader of `$p` alone, a union's arm no analysis then told apart from another's (public-programs, rotating 0xb475cf76,
 * case 150).
 */
const fixings = (
	ed: DagEditor,
	pred: ScalarExpr,
	input: Cell,
	valueOf: ValueOf
): ReadonlyArray<{ readonly column: FieldName; readonly value: ScalarExpr }> => {
	const literal = literalFixed(pred, input)
	return conjuncts(pred).flatMap((e) => {
		const f = fixing(e, input, valueOf)
		return f === undefined || literal.has(f.column)
			? []
			: [{ column: f.column, value: readThrough(ed, f.value, valueOf) }]
	})
}

/**
 * A statement value's canonical text, its labels left out: the parameter it reads, by its id, role and type, through
 * each cast, by its operator, to the cast's type, a parameter or a cast of one being every value a node holds (closes,
 * readThrough); its kind alone for any other expression. Two values of one text are one value (sameValue), and two
 * spellings of one value differ only in the parameter's role and type.
 */
const valueText = (e: ScalarExpr): string =>
	canonicalTextOf(
		e.kind === "cast"
			? [e.kind, describeOp(e.cast), e.type, valueText(e.args[0])]
			: e.kind === "domainCast"
				? [e.kind, e.type, valueText(e.args[0])]
				: e.kind === "param"
					? [e.param, e.role, e.type]
					: [e.kind]
	)

/**
 * What `pairs` give their keys (Held), each at the least of what its pairs give it (heldText), whatever order they give
 * them in, as `holds` reads them (Holds). A key given two holds both in every row read, so where only rows are kept by
 * it (`joined`, what a restriction reads) the least stands: a row a restriction by it keeps out holds another value, or
 * one outside a set, which the equality or the join that gives the least keeps out already, and so no root reads it.
 * Where a reference is read as it (`stated`, what a substitution reads) a key holds a value only where every value given
 * is one value (sameValue), at its least spelling, and none otherwise, no reference then read as either; a set's member
 * is no one value, so it is never read in a reference's place, and a substitution reads none. A statement prints no
 * spelling of one value: every placeholder of a parameter is cast to its declared type (lower/conservative/context.ts
 * scalarParam), and its encoder reads only its carrier. Only a structural comparison reads one
 * (lower/optimize/graph/seed.ts sameAtSeed, lower/shapes/catalog/exprs.ts sameExpr), and the measure that weighs a
 * shared subterm (lower/conservative/expr/index.ts lowerExpr), which an order of the pairs would otherwise decide.
 */
const heldValues = <K>(pairs: Iterable<readonly [K, Held]>, holds: Holds): ReadonlyMap<K, Held> =>
	new Map(
		[...groupedSets(pairs)].flatMap(([key, helds]) => {
			const given = membersOf(helds).filter((h) => holds === "joined" || h.kind === "value")
			if (!isNonEmpty(given)) {
				return []
			}
			const least = headNonEmpty(sortNonEmpty(given, mapInput(compareStrings, heldText)))
			return holds === "joined" || given.every((other) => sameHeld(other, least))
				? [[key, least] as const]
				: []
		})
	)

/**
 * A held's canonical text: a value's (valueText), before every set's, a set by its identity (setText). So where a
 * column holds both,
 * the joined reading holds it at the value (heldValues), which fixes it as a constant, a set's join then binding
 * nothing more.
 */
const heldText = (h: Held): string =>
	h.kind === "value" ? `0${valueText(h.value)}` : `1${setText(h.set)}`

/** Whether two helds are one: one value (sameValue), or a member of one set. */
const sameHeld = (a: Held, b: Held): boolean =>
	a.kind === "value"
		? b.kind === "value" && sameValue(a.value, b.value)
		: b.kind === "member" && setText(a.set) === setText(b.set)

/**
 * What both `a` and `b` hold a column at: the columns they agree on. Their rows are two rows apart, two arms of a
 * union, two reads of a node, two producers of a leaf, so a column holds a value only where both hold it at one value
 * (sameHeld), at its least spelling, whichever of them gives it first, and a member of a set only where both hold it a
 * member of that set.
 */
const meet = (a: Values, b: Values): Values =>
	new Map(
		[...a].flatMap(([column, x]) => {
			const y = b.get(column)
			return y === undefined || !sameHeld(x, y)
				? []
				: [[column, compareStrings(heldText(y), heldText(x)) < 0 ? y : x] as const]
		})
	)

/**
 * What a region holds each class of its variables at (regionVarClasses), as an equality holds it: a column its
 * occurrence's source holds at a value (`of`), a constant of an occurrence that binds a column of the class, a
 * correlation of a variable of it, and each variable of its heading its readers keep at a value (`kept`), as `holds`
 * reads them. A class an occurrence's literal constant binds holds that literal, its canonical value (`fixings`), and so
 * no statement value. A class given two values, two sources each holding its column at a parameter of its own, holds the
 * least where a restriction reads it and none where a substitution does (heldValues), never the one its first
 * occurrence gives.
 */
const classValues = (
	ed: DagEditor,
	region: Region,
	of: (cell: Cell) => Values,
	valueOf: ValueOf,
	kept: Values,
	holds: Holds
): { readonly classOf: (v: VarDecl) => VarId; readonly values: ReadonlyMap<VarId, Held> } => {
	const classOf = regionVarClasses(region)
	const literal = new Set(
		region.occurrences.flatMap((o) =>
			o.constants.flatMap((k) => {
				const b = o.bindings.find((x) => x.column === k.column)
				return b !== undefined && k.expr.kind === "literal" ? [classOf(b.var)] : []
			})
		)
	)
	/** The class of `v` at what `values` hold `column` at, where they hold it. */
	const held = (v: VarDecl, values: Values, column: FieldName) => {
		const value = values.get(column)
		return value === undefined ? [] : [[classOf(v), value] as const]
	}
	/** The class of `v` at the statement value `e` is once read through `valueOf` (closes), where it is one. */
	const stated = (v: VarDecl, e: ScalarExpr) =>
		closes(e, valueOf) ? [[classOf(v), valueHeld(readThrough(ed, e, valueOf))] as const] : []
	const given = [
		...region.occurrences.flatMap((o) => [
			...o.bindings.flatMap((b) => held(b.var, of(o.source), b.column)),
			...o.constants.flatMap((k) => {
				const b = o.bindings.find((x) => x.column === k.column)
				return b === undefined ? [] : stated(b.var, k.expr)
			})
		]),
		...region.correlated.flatMap((c) => stated(c.var, c.expr)),
		...region.vars.flatMap((v) => held(v, kept, v.name))
	]
	const pairs = given.filter(([at]) => !literal.has(at))
	return { classOf, values: heldValues(pairs, holds) }
}

/**
 * The nodes each opaque leaf of a write's DAG holds rows of, the leaf's producers: a delta's added side holds rows of the
 * actions that insert or put its relation, each its source's (ir/write.ts ActionCore). A leaf holds a column at a value
 * where every producer does (meet), and none where it has none, or one whose rows it cannot read, a slot's. A query's
 * DAG has no producer.
 */
export interface Producers {
	/** The sources of the rows each relation's delta.added holds, by relation: none where any is no described query. */
	readonly added: ReadonlyMap<string, ReadonlyArray<RelNode>>
}

const noProducers: Producers = { added: new Map() }

/** The values an opaque leaf holds: the meet of its producers' (Producers), none where it has none. */
type LeafValues = (node: EditNode) => Values

/** The leaf values `producers` give, each producer's cell read through `of`. */
const leavesOf =
	(ed: DagEditor, producers: Producers, of: (cell: Cell) => Values): LeafValues =>
	(node) => {
		const sources =
			node.kind === "Delta" && node.side === "added"
				? (producers.added.get(node.relation) ?? [])
				: []
		const [first, ...rest] = sources.map((n) => of(ed.cellOf(n)))
		return first === undefined ? none : rest.reduce(meet, first)
	}

/**
 * The columns of `cell`'s node that hold a statement value in every row, each with the value (Values): read off its
 * inputs' (`of`), each column a reference reads through `valueOf`.
 *
 * - A projection holds an output whose expression is one once its inputs' columns are read as theirs.
 * - A filter holds its input's, and a column a conjunct equates with one, but a column a conjunct equates with a
 *   literal, whose canonical value is the literal (`fixings`).
 * - A region holds a variable its class holds at one (classValues); where only stated equalities hold (Holds), only
 *   where every column bound to the class holds it itself (statedAtEveryBinding).
 * - A semi-join holds its left's, and, where the joined equalities hold (Holds), a left column paired with a right
 *   column that holds one; an anti-join, a set difference and an intersection hold their left's; a take its input's and the columns its correlation fixes at one; a
 *   fold and an ordered-set aggregate their input's at their grouping keys; a step, an ordered result, a window and a
 *   law's check their input's; an attachment its parent's.
 * - A union holds a column every arm holds at one value.
 * - A delta holds what its producers hold (Producers), where an equality names it: the write casts each value into
 *   its column, which on a numeric's scale or a float's zero may be another value.
 *
 * A column an equality holds at a value holds it only where the equality names one value (ir/scalar.ts equalityIsIdentity): a region's
 * variable, a filter's, a semi-join's or a take's column on a float carrier holds none. A column given two values, a
 * filter's input holding it at one and a conjunct equating it with another, or two conjuncts each with its own, holds
 * the least where the joined equalities hold and none where only the stated ones do (heldValues), never the one given
 * first.
 */
const valuesOf = (
	ed: DagEditor,
	cell: Cell,
	of: (cell: Cell) => Values,
	valueOf: ValueOf,
	leaves: LeafValues,
	holds: Holds
): Values => {
	const node = cell.current
	const given: Array<readonly [FieldName, Held]> = []
	/**
	 * `column` at what `held` holds, at the column's own type: a value where its type is the column's, or, held by an
	 * equality (`byEquality`), as the equality holds it (heldAs); a set's member where the set's column is of the
	 * column's type, and only where every equality is read (Holds `joined`), a member being no one value a reference
	 * reads. An equality holds a column at either only where it names one value (equalityIsIdentity).
	 */
	const put = (column: FieldName, held: Held, byEquality: boolean): void => {
		const h = node.heading.find((c) => c.name === column)
		if (h === undefined || (byEquality && !equalityIsIdentity(h.type))) {
			return
		}
		const at = ((): Held | undefined => {
			switch (held.kind) {
				case "value": {
					const value = byEquality
						? heldAs(ed, h.type, held.value)
						: sameScalarType(h.type, held.value.type)
							? held.value
							: undefined
					return value === undefined ? undefined : valueHeld(value)
				}
				case "member": {
					const one = memberColumn(held.set)
					return holds === "joined" && one !== undefined && sameScalarType(h.type, one.type)
						? held
						: undefined
				}
			}
		})()
		if (at !== undefined) {
			given.push([column, at])
		}
	}
	const carry = (input: Cell, columns: ReadonlyArray<FieldName> | "every"): void => {
		for (const [column, held] of of(input)) {
			if (columns === "every" || columns.includes(column)) {
				put(column, held, false)
			}
		}
	}
	switch (node.kind) {
		case "ProjectSet": {
			const input = of(node.input)
			for (const o of node.out) {
				if (closes(o.expr, valueOf)) {
					put(o.name, valueHeld(readThrough(ed, o.expr, valueOf)), false)
				} else if (o.expr.kind === "column" && o.expr.column.node === node.input.id) {
					const held = input.get(o.expr.column.name)
					if (held?.kind === "member") {
						put(o.name, held, false)
					}
				}
			}
			break
		}
		case "Filter": {
			const literal = literalFixed(node.pred, node.input)
			carry(
				node.input,
				node.heading.map((c) => c.name).filter((c) => !literal.has(c))
			)
			for (const f of fixings(ed, node.pred, node.input, valueOf)) {
				put(f.column, valueHeld(f.value), true)
			}
			break
		}
		case "MatchRegion": {
			const { classOf, values } = classValues(ed, node, of, valueOf, none, holds)
			for (const v of node.vars) {
				const value = values.get(classOf(v))
				if (
					value !== undefined &&
					(holds === "joined" ||
						(value.kind === "value" &&
							statedAtEveryBinding(ed, node, classOf, classOf(v), value.value, of, valueOf)))
				) {
					put(v.name, value, !exactlyBound(node, v, of))
				}
			}
			break
		}
		case "SemiJoin": {
			carry(node.left, "every")
			if (holds === "joined") {
				const right = of(node.right)
				for (const p of pairsOf(node.on, node.left.id, node.right.id)) {
					const value = right.get(p.right)
					if (value !== undefined) {
						put(p.left, value, true)
					}
				}
			}
			break
		}
		case "AntiJoin":
		case "MarkJoin":
		case "Difference":
		case "Intersect":
			carry(node.left, "every")
			break
		case "Take":
			carry(node.input, "every")
			for (const c of node.correlation) {
				if (closes(c.expr, valueOf)) {
					put(c.column, valueHeld(readThrough(ed, c.expr, valueOf)), true)
				}
			}
			break
		case "Group":
		case "OrderedSetAggregate":
			carry(node.input, node.keys)
			break
		case "Step":
		case "OrderedResult":
		case "Window":
			carry(node.input, "every")
			break
		case "Forbid":
			carry(node.violation, "every")
			break
		case "Attach":
			carry(node.parent, "every")
			break
		case "Union": {
			const [first, ...rest] = unionArms(node.groups).map(of)
			if (first !== undefined) {
				for (const [column, value] of rest.reduce(meet, first)) {
					put(column, value, false)
				}
			}
			break
		}
		case "Delta":
			for (const [column, value] of leaves(node)) {
				put(column, value, true)
			}
			break
		case "InputSet": {
			const one = memberColumn(cell)
			if (one !== undefined) {
				put(one.name, { kind: "member", set: cell }, false)
			}
			break
		}
		case "Base":
		case "Closed":
		case "Context":
		case "Produce":
		case "Recursive":
		case "SelfRef":
		case "ApproximateNearest":
		case "Call":
			break
	}
	return heldValues(given, holds)
}

/**
 * Whether a region's variable takes the very value its class holds, whatever its carrier: its class is the variable
 * alone, bound once, by a column its source holds at that value, so the region reads its value from that column and
 * compares it with nothing.
 */
const exactlyBound = (region: Region, v: VarDecl, of: (cell: Cell) => Values): boolean => {
	const bindings = region.occurrences.flatMap((o) =>
		o.bindings.filter((b) => b.var.id === v.id).map((b) => ({ o, b }))
	)
	const [only, ...others] = bindings
	return (
		only !== undefined &&
		others.length === 0 &&
		!region.equalities.some((e) => e.a.id === v.id || e.b.id === v.id) &&
		!region.correlated.some((c) => c.var.id === v.id) &&
		!only.o.constants.some((k) => k.column === only.b.column) &&
		of(only.o.source).has(only.b.column)
	)
}

/**
 * Whether every column a region binds to the class `at` holds `value` itself: its source holds it, or its occurrence's
 * own constant states it, so the value stands where each such column is read. A variable whose class holds a value only
 * through a join, a column of a source that holds nothing equated with another occurrence's held one, holds no value:
 * every row of the region holds it, but a reference reading the value in the variable's place would cut the column's
 * lineage, which a keyed restriction follows to the column's read and the facts rule reads (edullm's take: a projection
 * delivering `$98` for a fenced read's package, its join to the parameter then `$98 = $98` over every package's nodes).
 * Where the restriction states the value at each bound stored column, every binding holds it. A class no occurrence
 * binds is its correlation's value alone.
 */
const statedAtEveryBinding = (
	ed: DagEditor,
	region: Region,
	classOf: (v: VarDecl) => VarId,
	at: VarId,
	value: ScalarExpr,
	of: (cell: Cell) => Values,
	valueOf: ValueOf
): boolean =>
	region.occurrences.every((o) =>
		o.bindings.every((b) => {
			if (classOf(b.var) !== at) {
				return true
			}
			const held = of(o.source).get(b.column)
			return (
				(held?.kind === "value" && sameValue(held.value, value)) ||
				o.constants.some(
					(k) =>
						k.column === b.column &&
						closes(k.expr, valueOf) &&
						sameValue(readThrough(ed, k.expr, valueOf), value)
				)
			)
		})
	)

/**
 * Which equalities hold a column at a value, as a reading of the DAG asks: `joined`, every one, a join's and a
 * semi-join's pair to another column held at it among them, since every row the node delivers holds the value, which
 * is what a restriction reads (a restriction drops only rows no root reads); `stated`, only those stated on the column
 * itself, a constant of its own read, a filter's conjunct, a projection of the value, a correlation, and the columns a
 * node carries of its inputs' so held, which is what a substitution reads, since a reference read as the value no longer
 * reads the column, whose lineage a keyed restriction and the facts rule follow.
 */
type Holds = "joined" | "stated"

/** The values each node holds (valuesOf), and what a reference to a column reads through them. */
interface Reading {
	readonly of: (cell: Cell) => Values
	readonly valueOf: ValueOf
}

/**
 * A reading of the values `known` holds for the cells `order` holds: a cell's, none for one outside `order` or not yet
 * read; a reference to a column, its node's cell's; and a leaf's, what its `producers` hold.
 */
const readingOf = (
	ed: DagEditor,
	order: ReadonlyArray<Cell>,
	producers: Producers,
	known: ReadonlyMap<Cell, Values>
): { readonly of: Reading["of"]; readonly valueAt: ValueOf; readonly leaves: LeafValues } => {
	const byId = new Map<NodeId, Cell>(order.map((c) => [c.id, c]))
	const of = (cell: Cell): Values => known.get(cell) ?? none
	const valueOf: ValueOf = (ref) => {
		const cell = byId.get(ref.node)
		const held = cell === undefined ? undefined : of(cell).get(ref.name)
		return held?.kind === "value" ? held.value : undefined
	}
	return { of, valueAt: valueOf, leaves: leavesOf(ed, producers, of) }
}

/**
 * The values of every column of the cells `order` holds, in topological order: each node's from its inputs'
 * (valuesOf), a reference to another node's column read through that node's, which a correlated source reads before
 * its node is reached, so the reading runs again while it finds more. Each round finds at least one more column of the
 * DAG's headings, so it ends within their count. A cell outside `order` holds none, and a leaf what its `producers`
 * hold.
 */
const valuesAll = (ed: DagEditor, order: ReadonlyArray<Cell>, producers: Producers): Reading => {
	const known = new Map<Cell, Values>()
	const { of, valueAt: valueOf, leaves } = readingOf(ed, order, producers, known)
	const size = (): number => [...known.values()].reduce((n, v) => n + v.size, 0)
	for (let before = -1; size() > before;) {
		before = size()
		for (const cell of order) {
			known.set(cell, valuesOf(ed, cell, of, valueOf, leaves, "joined"))
		}
	}
	return { of, valueOf }
}

/**
 * The values of every column of the cells `order` holds by equalities stated on the column itself (Holds `stated`):
 * from every value the joined equalities hold (valuesAll), each node's read again under the stated ones from what the
 * others hold now, each value kept only where it is read again, until a round drops none. A value a join alone holds
 * goes; a column a correlated source holds by its correlation with the region that reads it, which holds the value by
 * another column's own, stays, since each is read again from the other's. Each round drops at least one value, so it
 * ends within their count.
 */
const statedValues = (ed: DagEditor, order: ReadonlyArray<Cell>, producers: Producers): Reading => {
	const joined = valuesAll(ed, order, producers)
	const known = new Map<Cell, Values>(order.map((c) => [c, joined.of(c)]))
	const { of, valueAt: valueOf, leaves } = readingOf(ed, order, producers, known)
	for (let dropped = true; dropped;) {
		dropped = false
		for (const cell of order) {
			const before = of(cell)
			const again = valuesOf(ed, cell, of, valueOf, leaves, "stated")
			const still = new Map(
				[...before].filter(([column, value]) => {
					const now = again.get(column)
					return now !== undefined && sameHeld(now, value)
				})
			)
			if (still.size < before.size) {
				known.set(cell, still)
				dropped = true
			}
		}
	}
	return { of, valueOf }
}

/**
 * Each place `reader` reads `input` at, with the values it keeps that read's rows at, `kept` the values its own readers
 * keep its rows at, `of` the values each node holds (valuesOf): the rows of `input` it reads there whose columns hold
 * other values reach no row any root reads.
 *
 * - A filter keeps its input as it is kept, and at each column a conjunct equates with a value.
 * - A projection keeps its input at each column an output it is kept at copies; a fold and an ordered-set aggregate at
 *   their grouping keys, a window at its partition, each a whole group or partition; a step, an ordered result, a union's
 *   arm, an intersection's sides, a set difference's sides, a semi-, anti- or mark join's left (but its mark, which it
 *   makes) and an attachment's parent as it is kept.
 * - A region keeps each occurrence's source at the columns its constants fix at a value and those bound to a variable
 *   whose class holds one (classValues), its kept variables among them.
 * - A semi-, anti- or mark join keeps its right at each column paired with a left column kept or held at a value: a left row's
 *   verdict reads the right rows at its pair values alone; a semi-join keeps its left at each column paired with a right
 *   column holding one; an attachment keeps its child at each correlated column whose parent column is so kept, a parent
 *   row's attachment reading the child at it.
 * - A take keeps its input at the columns its correlation fixes at a value, a take's rank reading every row else; a law's
 *   check, which refuses where its violation holds any row, keeps nothing, and no other kind keeps anything.
 *
 * Each read's values are held from the pairs that give them, as a restriction reads them (heldValues): a column a
 * filter's two conjuncts equate with two values, or its readers keep at one and a conjunct equates with another, is
 * kept at the least of them, each row read there that reaches a root holding both.
 */
const keptBy = (
	ed: DagEditor,
	reader: Cell,
	input: Cell,
	kept: Values,
	of: (cell: Cell) => Values,
	valueOf: ValueOf
): ReadonlyArray<Values> => {
	const node = reader.current
	const at = (columns: ReadonlyArray<FieldName>): Values =>
		new Map([...kept].filter(([c]) => columns.includes(c)))
	switch (node.kind) {
		case "Filter": {
			const literal = literalFixed(node.pred, node.input)
			return [
				heldValues(
					[
						...[...kept].filter(([c]) => !literal.has(c)),
						...fixings(ed, node.pred, node.input, valueOf).map(
							(f) => [f.column, valueHeld(f.value)] as const
						)
					],
					"joined"
				)
			]
		}
		case "ProjectSet":
			return [
				heldValues(
					node.out.flatMap((o) => {
						const value = kept.get(o.name)
						return value !== undefined &&
							o.expr.kind === "column" &&
							o.expr.column.node === input.id
							? [[o.expr.column.name, value] as const]
							: []
					}),
					"joined"
				)
			]
		case "Group":
		case "OrderedSetAggregate":
			return [at(node.keys)]
		case "Window":
			return [at(node.partition)]
		case "Step":
		case "OrderedResult":
		case "Union":
		case "Intersect":
		case "Difference":
			return edgesOf(node)
				.filter((e) => e === input)
				.map(() => kept)
		case "MatchRegion": {
			const kept_ = regionKept(ed, node, kept, of, valueOf)
			return node.occurrences.flatMap((o) => (o.source === input ? [kept_.get(o.id) ?? none] : []))
		}
		case "SemiJoin":
		case "AntiJoin":
		case "MarkJoin": {
			const out: Array<Values> = []
			const pairs = pairsOf(node.on, node.left.id, node.right.id)
			if (node.left === input) {
				const right = node.kind === "SemiJoin" ? of(node.right) : none
				out.push(
					heldValues(
						[
							...at(input.current.heading.map((c) => c.name)),
							...pairs.flatMap((p) => {
								const value = right.get(p.right)
								return value === undefined ? [] : [[p.left, value] as const]
							})
						],
						"joined"
					)
				)
			}
			if (node.right === input) {
				const left = of(node.left)
				out.push(
					heldValues(
						pairs.flatMap((p) => {
							const value = kept.get(p.left) ?? left.get(p.left)
							return value === undefined ? [] : [[p.right, value] as const]
						}),
						"joined"
					)
				)
			}
			return out
		}
		case "Attach": {
			const out: Array<Values> = []
			if (node.parent === input) {
				out.push(kept)
			}
			if (node.child === input) {
				const parent = of(node.parent)
				out.push(
					heldValues(
						node.correlation.flatMap((c) => {
							const value = kept.get(c.parent) ?? parent.get(c.parent)
							return value === undefined ? [] : [[c.child, value] as const]
						}),
						"joined"
					)
				)
			}
			return out
		}
		case "Take":
			return [
				heldValues(
					node.correlation.flatMap((c) =>
						closes(c.expr, valueOf)
							? [[c.column, valueHeld(readThrough(ed, c.expr, valueOf))] as const]
							: []
					),
					"joined"
				)
			]
		case "Forbid":
		case "Produce":
		case "Recursive":
		case "ApproximateNearest":
		case "Call":
			return edgesOf(node)
				.filter((e) => e === input)
				.map(() => none)
		case "Base":
		case "Closed":
		case "Context":
		case "InputSet":
		case "Delta":
		case "SelfRef":
			return []
	}
}

/**
 * What a region keeps each occurrence's source at (keptBy), by occurrence: each column a constant of it fixes at a
 * statement value and each it binds to a variable whose class holds one (classValues), a column given two values held
 * at the least of them (heldValues, `joined`), never the one given last.
 */
const regionKept = (
	ed: DagEditor,
	region: Region,
	kept: Values,
	of: (cell: Cell) => Values,
	valueOf: ValueOf
): ReadonlyMap<OccurrenceId, Values> => {
	const { classOf, values } = classValues(ed, region, of, valueOf, kept, "joined")
	return new Map(
		region.occurrences.map(
			(o) =>
				[
					o.id,
					heldValues(
						[
							...o.constants.flatMap((k) =>
								closes(k.expr, valueOf)
									? [[k.column, valueHeld(readThrough(ed, k.expr, valueOf))] as const]
									: []
							),
							...o.bindings.flatMap((b) => {
								const value = values.get(classOf(b.var))
								return value === undefined ? [] : [[b.column, value] as const]
							})
						],
						"joined"
					)
				] as const
		)
	)
}

/**
 * The constants `at` holds that an occurrence of a source of `source`'s heading may state beside `constants`: each
 * column it holds at a value of a type the column takes (fits) and no constant of it fixes already.
 */
const statable = (
	source: EditNode,
	constants: ReadonlyArray<{ readonly column: FieldName }>,
	at: Values
): ReadonlyArray<{ readonly column: FieldName; readonly expr: ScalarExpr }> =>
	[...at].flatMap(([column, held]) => {
		const h = source.heading.find((c) => c.name === column)
		return held.kind === "value" &&
			h !== undefined &&
			fits(h.type, held.value.type) &&
			!constants.some((k) => k.column === column)
			? [{ column, expr: held.value }]
			: []
	})

/**
 * The occurrences of sets the call passes in a region joins beside its occurrences of stored relations, `at` what it
 * keeps each at (regionKept): one of each set (Held `member`) a column of such an occurrence is kept a member of, bound
 * at the variable the occurrence binds the column to, where the set's column is the column's type, no constant of the
 * occurrence (`constants`, its own and those it states now) fixes the column, and no occurrence of the region binds the
 * set at that variable's class already, each set and class once. The set is one column, its whole heading a key of its
 * facts, so every row of the region meets one fact of it at most: the join keeps exactly the rows whose column is one of
 * the set's, which its readers keep it at, and repeats none, as a constant keeps the rows at a value.
 */
const setJoins = (
	ed: DagEditor,
	region: Region,
	at: ReadonlyMap<OccurrenceId, Values>,
	constants: (o: Region["occurrences"][number]) => ReadonlyArray<{ readonly column: FieldName }>
): ReadonlyArray<Region["occurrences"][number]> => {
	const classOf = regionVarClasses(region)
	const joined = new Set(
		region.occurrences.flatMap((o) =>
			o.source.current.kind === "InputSet"
				? o.bindings.map((b) => canonicalTextOf([setText(o.source), b.column, classOf(b.var)]))
				: []
		)
	)
	return region.occurrences.flatMap((o) =>
		o.source.current.kind !== "Base"
			? []
			: o.bindings.flatMap((b) => {
					const held = at.get(o.id)?.get(b.column)
					const h = o.source.current.heading.find((c) => c.name === b.column)
					const one = held?.kind === "member" ? memberColumn(held.set) : undefined
					if (
						held?.kind !== "member" ||
						one === undefined ||
						h === undefined ||
						!sameScalarType(h.type, one.type) ||
						constants(o).some((k) => k.column === b.column)
					) {
						return []
					}
					const text = canonicalTextOf([setText(held.set), one.name, classOf(b.var)])
					if (joined.has(text)) {
						return []
					}
					joined.add(text)
					return [
						{
							id: ed.freshOccurrence(),
							source: held.set,
							bindings: [{ column: one.name, var: b.var }],
							constants: []
						}
					]
				})
	)
}

/**
 * The source columns of a region's one occurrence its readers fix already where its stored relation is read: where the
 * region is that relation renamed, its one occurrence of a stored relation binding every column to a variable of its
 * own with nothing fixed, equated or correlated, which every lowering prints as the relation's own scan, and every reader
 * is a filter, whose fixings then stand on that scan, each held as its filter keeps them (heldValues); none otherwise.
 */
const fixedAbove = (
	ed: DagEditor,
	cx: PropagateCx,
	cell: Cell,
	region: Region,
	valueOf: ValueOf
): ReadonlyArray<{ readonly column: FieldName }> => {
	const [o, ...others] = region.occurrences
	const readers = cx.cells.readers(cell)
	if (
		o === undefined ||
		others.length > 0 ||
		o.source.current.kind !== "Base" ||
		o.constants.length > 0 ||
		region.equalities.length > 0 ||
		region.correlated.length > 0 ||
		new Set(o.bindings.map((b) => b.var.id)).size !== o.source.current.heading.length ||
		!isNonEmpty(readers)
	) {
		return []
	}
	const [first, ...rest] = mapNonEmpty(readers, (r) =>
		r.current.kind === "Filter" && r.current.input === cell
			? heldValues(
					fixings(ed, r.current.pred, cell, valueOf).map(
						(f) => [f.column, valueHeld(f.value)] as const
					),
					"joined"
				)
			: none
	)
	const common = rest.reduce(meet, first)
	return o.bindings.flatMap((b) => (common.has(b.var.name) ? [{ column: b.column }] : []))
}

/**
 * The constant-column pass, one traversal of the DAG in three readings and two edits.
 *
 * 1. The values every node holds (valuesAll): the columns each holds at a value of the statement's own in every row, a
 *    parameter through its casts, read up from the projections, filters, correlations and constants that state them,
 *    through every node that carries its input's columns, and through a union where every arm holds one value.
 * 2. What every node is kept at (keptBy), top down: the values its readers read its rows at, the meet over every read of
 *    it, a root reading every row. A node every read of which keeps a column at one value, a CTE every reader reads at
 *    the statement's key among them, is read at that value alone.
 * 3. The restriction (propagate.restrict): each occurrence of a stored relation in a region fixes, beside its constants,
 *    each column the region keeps it at a value, and is joined to each set the call passes in it keeps a column a member
 *    of (setJoins), as a relation parameter's rows key it. So a key the statement fixes stands at the stored read it keys, spelled
 *    `t.child = $1`, wherever the statement holds it: through a column of a CTE, of a derived table or of a LATERAL's
 *    outer row, or through the readers of a node every one of which keeps it there, where PostgreSQL would read the
 *    stored relation whole or by a column the plan joins and the borrow checker sees no binding. A restriction drops
 *    only rows no root reads, so every root's rows are unchanged; what a node it restricts claims is its output's
 *    analysis's, as every pass's (pipeline.ts claimed), so the pass weakens no claim itself.
 * 4. The values again, over the restricted DAG, and the substitution (propagate.substitute): every reference to a column
 *    its node holds at a value reads the value instead, so a projection delivers the parameter, a CTE's column carries
 *    it where its reader reads it, and a LATERAL's correlation to an earlier source's column fixes its key at the value.
 *    Every reference reads, in every row, the very value it read.
 *
 * No cell reading a recursion's feedback is read or edited: its rows are the recursion's, which no step's value fixes.
 */
const propagate =
	(producers: Producers) =>
	(cx: PropagateCx): void => {
		const ed = cx.editor
		const order = cx.cells.order
		const feedback = cx.cells.feedback
		const live = order.filter((c) => !feedback.has(c))
		const { of, valueOf } = valuesAll(ed, live, producers)

		const reads = new Map<Cell, Array<Values>>()
		for (const root of ed.roots) {
			reads.getOrInsertComputed(root, () => []).push(none)
		}
		const kept = new Map<Cell, Values>()
		for (const cell of order.toReversed()) {
			const [first, ...rest] = reads.get(cell) ?? []
			const here = feedback.has(cell) || first === undefined ? none : rest.reduce(meet, first)
			kept.set(cell, here)
			for (const input of new Set(edgesOf(cell.current))) {
				const at = feedback.has(cell)
					? edgesOf(cell.current)
							.filter((e) => e === input)
							.map(() => none)
					: keptBy(ed, cell, input, here, of, valueOf)
				const held = reads.getOrInsertComputed(input, () => [])
				for (const values of at) {
					held.push(values)
				}
			}
		}
		const keptAt = (cell: Cell): Values => kept.get(cell) ?? none
		for (const cell of live) {
			const node = cell.current
			if (node.kind !== "MatchRegion") {
				continue
			}
			const at = regionKept(ed, node, keptAt(cell), of, valueOf)
			const above = fixedAbove(ed, cx, cell, node, valueOf)
			const added: Array<NodeId> = []
			const occurrences = node.occurrences.map((o) => {
				if (o.source.current.kind !== "Base") {
					return o
				}
				const more = statable(o.source.current, [...o.constants, ...above], at.get(o.id) ?? none)
				if (!isNonEmpty(more)) {
					return o
				}
				added.push(o.source.id)
				return { ...o, constants: [...o.constants, ...more] }
			})
			const joins = setJoins(ed, { ...node, occurrences }, at, (o) => [...o.constants, ...above])
			for (const j of joins) {
				added.push(j.source.id)
			}
			if (added.length > 0) {
				ed.set(cell, { ...node, occurrences: [...occurrences, ...joins] })
				certifyLocal(cx, propagateRules.restrict, [cell.id, ...added], cell.current.heading, [
					cell.id
				])
			}
		}

		const restated = ed.topoOrder().filter((c) => !feedback.has(c))
		const after = statedValues(ed, restated, producers)
		for (const cell of restated) {
			const node = cell.current
			const read: Array<NodeId> = []
			const copy = ed.copier((ref, expr) => {
				const value = after.valueOf(ref)
				if (value === undefined || !sameScalarType(value.type, expr.type)) {
					return undefined
				}
				read.push(ref.node)
				return value
			})
			/**
			 * A filter's conjunct that fixes its input's column, at a value or at a literal (`fixing`, `literalFixings`),
			 * keeps the column and reads the value as it is held, so the equality that holds the column states the value on
			 * it, never the value compared with itself: `field0 = 0` over a region that holds field0 at `$p` stays
			 * `field0 = 0`, its column's canonical value the literal (`fixings`), where reading it as `$p = 0` left the
			 * column at `$p` alone, a union's arm no analysis then told apart from another's (public-programs, rotating
			 * 0x12301692, case 111, a self-join removal's arm). A semi- or anti-join's equality of a column of each side is
			 * kept whole (keptPair).
			 */
			const readFilter = (e: ScalarExpr): ScalarExpr =>
				node.kind === "Filter" && e === node.pred
					? conjunction(
							ed,
							conjuncts(e).map((c) => {
								const f = fixing(c, node.input, after.valueOf)
								const held = new Set([
									...literalFixings(c, node.input),
									...(f === undefined ? [] : [f.column])
								])
								return held.size === 0
									? copy.of(c)
									: ed.copyExpr(c, (ref, expr) => {
											if (ref.node === node.input.id && held.has(ref.name)) {
												return undefined
											}
											const value = after.valueOf(ref)
											if (value === undefined || !sameScalarType(value.type, expr.type)) {
												return undefined
											}
											read.push(ref.node)
											return value
										})
							}),
							e
						)
					: keptPair(node, e)
						? e
						: copy.of(e)
			const next = drive(
				mapNode<EditRefs, EditRefs>(node, { ...keptRefs, expr: readFilter }),
				(input) => input
			)
			if (read.length > 0) {
				ed.set(cell, next)
				certifyLocal(cx, propagateRules.substitute, [...new Set(read)], cell.current.heading, [
					cell.id
				])
			}
		}
	}

/**
 * Whether `e` is a conjunct of `node`'s condition that equates a column of its left side with one of its right
 * (logical/join-condition.ts pairOf), which the substitution keeps whole: a value either column holds reaches the other
 * side through it already (keptBy), and the pair is what a seek of one side by the other reads, where the value in its
 * place would leave a comparison of one side to the value and no pair.
 */
const keptPair = (node: EditNode, e: ScalarExpr): boolean =>
	(node.kind === "SemiJoin" || node.kind === "AntiJoin" || node.kind === "MarkJoin") &&
	node.on.includes(e) &&
	pairOf(e, node.left.id, node.right.id) !== undefined

/** The constant-column pass (propagate), one traversal of a query's DAG, which has no producer. */
export const propagatePass = traversalPass({ name: "propagate", step: propagate(noProducers) })

/**
 * The constant-column pass over a write's DAG (propagate), the restated DAG its optimized artifact lowers, its leaves
 * read through the write's `producers`: the DAG it leaves, and the node each node of `dag` stands as there, every node's
 * label kept, `dag` itself where it edits nothing. A write's compile records no rewrite's certificate, and a cycle an
 * edit made is the refusal its finish throws, as every step of a write's compile throws one.
 */
export const propagatedWrite = (
	dag: ValidDag,
	producers: Producers
): { readonly dag: ValidDag; readonly node: (node: RelNode) => RelNode } => {
	const editor = new DagEditor(dag)
	propagate(producers)({ editor, cells: editor.cellState(), certify: () => undefined })
	if (editor.version === 0) {
		return { dag, node: (node) => node }
	}
	const finished = editor.finished()
	return { dag: finished.dag, node: (node) => finished.node(editor.cellOf(node)) }
}
