import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import { isNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import { guarantees } from "#compiler/check/refinement/index.ts"
import type { TypeRef } from "#compiler/core/literal.ts"
import { regroupedFacts } from "#compiler/ir/compare.ts"
import { topoOrder } from "#compiler/ir/dag.ts"
import type { Heading, HeadingColumn } from "#compiler/ir/rel.ts"
import { isRefined, regexRefOf, type ScalarType } from "#compiler/ir/scalar.ts"
import type { LowerContext } from "#compiler/lower/conservative/context.ts"
import { orderOver } from "#compiler/lower/conservative/take/order.ts"
import {
	type ConservativeParamSlot,
	type DeclaredValue,
	judgesLaw
} from "#compiler/lower/conservative/types.ts"
import {
	type DeliveredOrder,
	type OrderedOutput,
	outputPosition,
	type StatementRole,
	statementOutput
} from "#compiler/runtime/lower/tree.ts"
import type { PatternReads } from "#compiler/scalar/regex/matcher.ts"
import { CompilePatterns } from "#compiler/scalar/regex/patterns.ts"
import {
	type FunctionRef,
	type Cte,
	type Expr,
	type FromItem,
	type FromSource,
	nameKey,
	type OperandBody,
	type OperandSelect,
	type Select,
	selectColumns,
	type SelectCore,
	type SetOperand,
	sourceQualifier,
	storedColumnKey,
	type StoredColumnKey,
	type Target,
	type WithClause,
	boundArraysOf
} from "#compiler/sql/ast.ts"
import { and, cast, mapTargets, sameTypeRef, setBodyOf, withArms } from "#compiler/sql/build.ts"

/**
 * What the trace finds of one definition of a delivered value: proved inside its refinement; unproved; or a declared
 * parameter's value, which its caller supplies and so is unproved, named as the query declares it, a relation
 * parameter's by its field (`<parameter>.<field>`), so a refusal names what the value came from.
 */
type Verdict = "proved" | "unproved" | { readonly kind: "parameter"; readonly name: string }

/**
 * The FROM items one SELECT core reads, by alias, and the scope it is nested in: the WITH lists in force, the CTE
 * columns whose definitions are being traced around it (a recursive CTE's step reads itself), and the enclosing core,
 * for a LATERAL or correlated reference, or undefined at the outermost core.
 */
export interface RefinedScope {
	readonly items: ReadonlyMap<string, FromSource>
	readonly ctes: ReadonlyArray<WithClause>
	readonly active: ReadonlySet<string>
	readonly outer: RefinedScope | undefined
}

export const emptyScope: RefinedScope = {
	items: new Map(),
	ctes: [],
	active: new Set(),
	outer: undefined
}

const collectItems = (items: ReadonlyArray<FromItem>, into: Map<string, FromSource>): void => {
	for (const item of items) {
		switch (item.kind) {
			case "joins":
				collectItems([item.first, ...item.steps.map((step) => step.source)], into)
				continue
			case "cte":
				into.set(sourceQualifier(item), item)
				continue
			case "table":
			case "read":
			case "view":
			case "probe":
			case "enclosing":
			case "transition":
			case "derived":
			case "function":
			case "arrays":
			case "values":
			case "context":
				into.set(item.alias, item)
				continue
		}
	}
}

export const coreScope = (core: SelectCore, enclosing: RefinedScope): RefinedScope => {
	const items = new Map<string, FromSource>()
	collectItems(core.from, items)
	return { items, ctes: enclosing.ctes, active: enclosing.active, outer: enclosing }
}

export const withScope = (select: OperandSelect, enclosing: RefinedScope): RefinedScope =>
	select.with.kind === "none" ? enclosing : { ...enclosing, ctes: [select.with, ...enclosing.ctes] }

/** Whether `type` is the claim's domain. */
const isDomain = (type: TypeRef, claim: Claim): boolean => sameTypeRef(type, claim.domain)

/** Whether `e` is FALSE, alone or as a conjunct of an AND. */
const isFalse = (e: Expr): boolean =>
	(e.kind === "literal" && e.value.kind === "bool" && !e.value.value) ||
	(e.kind === "and" && e.args.some(isFalse))

/**
 * Whether a text literal is a member of the claim's text pattern, decided on the host: a literal's value is fixed, so
 * PostgreSQL delivers exactly that value, and the pattern's automaton, read from `patterns`, decides its language as
 * the pattern's domain CHECK does, so a literal a Closed node's query-local payload carries is delivered uncast. Only
 * a text pattern is decided here: a domain's predicate is the database's to evaluate, through its domain.
 */
const admittedLiteral = (
	e: Extract<Expr, { readonly kind: "literal" }>,
	claim: Claim,
	patterns: PatternReads
): boolean => {
	const t = claim.type
	const regex = t.domain === undefined ? regexRefOf(t) : undefined
	return e.value.kind === "text" && regex !== undefined && patterns.member(regex, e.value.value)
}

/** What one refined delivered column is traced against. */
interface Claim {
	readonly type: ScalarType
	/** The refinement's domain, which the installation holds (ir/physical.ts PhysicalNames textDomain). */
	readonly domain: TypeRef
	readonly base: TypeRef
}

/** A declared parameter's value as its placeholder carries it: the name the query declares it by, a relation
 * parameter's field as `<parameter>.<field>`, and the type PostgreSQL checks every value against as it binds it
 * (context.ts paramTypeRef, arrayCheck), which is what its value is proved to be. */
interface Supplied {
	readonly name: string
	readonly type: ScalarType
}

/** The value a declared parameter's placeholder carries (Supplied): a scalar's, or a relation parameter's field at its
 * part; none for its count. */
const suppliedOf = (value: DeclaredValue): Supplied | undefined => {
	switch (value.kind) {
		case "scalar":
			return { name: value.param, type: value.type }
		case "relation": {
			const field = value.part.kind === "column" ? value.columns[value.part.index] : undefined
			return field === undefined
				? undefined
				: { name: `${value.param}.${field.name}`, type: field.type }
		}
	}
}

/** The placeholder a declared parameter's value fills, by its number (Supplied), an admission's the value it admits;
 * none for a placeholder a lowering allocates itself, a ChangeSet member's, which no bind checks against its
 * refinements, or a pattern parameter's or its seek's, an ARE and a bool of no refinement. */
const parameterOf = (slot: ConservativeParamSlot): ReadonlyArray<readonly [number, Supplied]> => {
	const supplied = (value: DeclaredValue): ReadonlyArray<readonly [number, Supplied]> => {
		const s = suppliedOf(value)
		return s === undefined ? [] : [[slot.number, s]]
	}
	switch (slot.kind) {
		case "scalar":
		case "relation":
			return supplied(slot)
		case "pattern":
		case "seek":
			return []
		case "admission":
			return supplied(slot.admits)
		case "member":
		case "nestedRows":
		case "lock":
		case "reserve":
		case "page":
			return []
	}
}

export class Tracer {
	readonly #stored: ReadonlyMap<StoredColumnKey, ScalarType>
	/** Each declared parameter's placeholder, by its number (Supplied). */
	readonly #parameters: ReadonlyMap<number, Supplied>
	/** The admitted patterns the trace's literals are judged by, one table per lowering's trace. */
	readonly #patterns = new CompilePatterns()

	constructor(
		stored: ReadonlyMap<StoredColumnKey, ScalarType>,
		slots: ReadonlyArray<ConservativeParamSlot>
	) {
		this.#stored = stored
		this.#parameters = new Map(slots.flatMap(parameterOf))
	}

	/**
	 * The verdict of a value the placeholder `number` fills: a declared parameter's is proved where the type its bind
	 * checked every value against guarantees the claim, and named otherwise; any other placeholder's is unproved.
	 */
	#supplied(number: number, claim: Claim): Verdict {
		const supplied = this.#parameters.get(number)
		if (supplied === undefined) {
			return "unproved"
		}
		return guarantees(supplied.type, claim.type, this.#patterns)
			? "proved"
			: { kind: "parameter", name: supplied.name }
	}

	/** The verdicts of the values output position `position` of `select` delivers. */
	select(
		select: OperandSelect,
		position: number,
		scope: RefinedScope,
		claim: Claim
	): ReadonlyArray<Verdict> {
		return this.body(select.body, position, withScope(select, scope), claim)
	}

	/** A core whose WHERE is false delivers no row, so it defines no value: an empty Closed source's placeholder rows. */
	body(
		body: OperandBody,
		position: number,
		scope: RefinedScope,
		claim: Claim
	): ReadonlyArray<Verdict> {
		switch (body.kind) {
			case "core": {
				if (isNonEmpty(body.where) && isFalse(and(body.where))) {
					return []
				}
				const t = body.targets[position]
				return t === undefined ? ["unproved"] : this.expr(t.expr, coreScope(body, scope), claim)
			}
			case "setOp":
				return body.arms.flatMap((arm) => this.body(arm, position, scope, claim))
			case "select":
				return this.select(body, position, scope, claim)
		}
	}

	/** A cast to the base type relabels a value of the domain without changing it. */
	expr(e: Expr, scope: RefinedScope, claim: Claim): ReadonlyArray<Verdict> {
		switch (e.kind) {
			case "param":
				return [isDomain(e.type, claim) ? "proved" : this.#supplied(e.slot.number, claim)]
			case "clock":
				return [isDomain(e.type, claim) ? "proved" : "unproved"]
			case "literal":
				return [
					isDomain(e.type, claim) || admittedLiteral(e, claim, this.#patterns)
						? "proved"
						: "unproved"
				]
			case "cast":
				if (isDomain(e.type, claim)) {
					return ["proved"]
				}
				return sameTypeRef(e.type, claim.base) ? this.expr(e.expr, scope, claim) : ["unproved"]
			case "column":
				return e.table === undefined ? ["unproved"] : this.column(e.table, e.column, scope, claim)
			case "call": {
				const [only] = e.args
				if (keepsItsArgument(e.fn) && e.args.length === 1 && only !== undefined && !e.star) {
					return this.expr(only, scope, claim)
				}
				return ["unproved"]
			}
			case "greatest":
			case "least":
			case "coalesce":
				return e.args.flatMap((a) => this.expr(a, scope, claim))
			case "case":
			case "simpleCase":
				return [
					...e.whens.flatMap((w) => this.expr(w.result, scope, claim)),
					...this.expr(e.else, scope, claim)
				]
			case "exhaustiveCase":
				return e.whens.flatMap((w) => this.expr(w.result, scope, claim))
			case "subquery":
				return this.select(e.query, 0, scope, claim)
			case "access":
				return this.expr(e.expr, scope, claim)
			case "excluded":
			case "returning":
			case "collate":
			case "binary":
			case "negate":
			case "and":
			case "or":
			case "not":
			case "isNotNull":
			case "isTrue":
			case "between":
			case "inList":
			case "equalsAny":
			case "among":
			case "exists":
			case "array":
			case "rowCompare":
			case "composite":
			case "imageDiffers":
			case "rowJson":
			case "domainValue":
			case "user":
			case "plVar":
			case "plSpecial":
			case "field":
			case "regclass":
			case "complement":
			case "lowerAscii":
			case "nullif":
			case "subscript":
			case "attribute":
				return ["unproved"]
		}
	}

	column(alias: string, column: string, scope: RefinedScope, claim: Claim): ReadonlyArray<Verdict> {
		for (let at: RefinedScope | undefined = scope; at !== undefined; at = at.outer) {
			const item = at.items.get(alias)
			if (item !== undefined) {
				return this.item(item, column, at, claim)
			}
		}
		return ["unproved"]
	}

	/** A CTE of the statement holding this one as a part, which the part does not see. */
	item(
		item: FromSource,
		column: string,
		scope: RefinedScope,
		claim: Claim
	): ReadonlyArray<Verdict> {
		switch (item.kind) {
			case "table":
			case "read": {
				/** A carrier holds no stored column. */
				const stored =
					typeof item.table === "string"
						? undefined
						: this.#stored.get(storedColumnKey(nameKey(item.table), column))
				return [
					stored !== undefined && guarantees(stored, claim.type, this.#patterns)
						? "proved"
						: "unproved"
				]
			}
			case "view":
				return ["unproved"]
			case "probe": {
				const driven = item.columns.find((c) => c.as === column)
				const stored =
					driven === undefined
						? undefined
						: this.#stored.get(storedColumnKey(nameKey(item.table), driven.read))
				return [
					stored !== undefined && guarantees(stored, claim.type, this.#patterns)
						? "proved"
						: "unproved"
				]
			}
			case "derived": {
				const position = selectColumns(item.query).indexOf(column)
				return position < 0 ? ["unproved"] : this.select(item.query, position, scope, claim)
			}
			case "values": {
				const position = item.columns.indexOf(column)
				if (position < 0) {
					return ["unproved"]
				}
				return item.rows.flatMap((row) => {
					const e = row[position]
					return e === undefined ? ["unproved" as const] : this.expr(e, scope, claim)
				})
			}
			case "cte":
				return this.cte(item.name, column, scope, claim)
			case "arrays": {
				const source = item.source
				switch (source.kind) {
					case "columns":
					case "input": {
						const arrays = source.kind === "input" ? boundArraysOf(source.arrays) : source
						const array = arrays.columns.find((c) => c.definition.name === column)
						return [array === undefined ? "unproved" : this.#supplied(array.array.number, claim)]
					}
					case "carried":
					case "setting": {
						const array = source.columns.find((c) => c.definition.name === column)
						return array === undefined ? ["unproved"] : this.expr(array.array, scope, claim)
					}
					case "count":
						return ["unproved"]
				}
			}
			case "enclosing":
			case "transition":
			case "function":
			case "context":
				return ["unproved"]
		}
	}

	/**
	 * A recursive CTE's step reads itself: its values are the seed's and the step's own, so the feedback
	 * reference adds no definition of its own.
	 */
	cte(name: string, column: string, scope: RefinedScope, claim: Claim): ReadonlyArray<Verdict> {
		for (const [i, w] of scope.ctes.entries()) {
			const cte = w.ctes.find((c) => c.name === name)
			if (cte === undefined) {
				continue
			}
			const key = `${i}\u0000${name}\u0000${column}`
			if (scope.active.has(key)) {
				return []
			}
			/**
			 * The body sees its own WITH list (an earlier sibling, or itself when recursive) and the enclosing ones,
			 * and no FROM item of the core that references it.
			 */
			const body: RefinedScope = {
				items: new Map(),
				ctes: scope.ctes.slice(i),
				active: new Set([...scope.active, key]),
				outer: undefined
			}
			return this.cteBody(cte, column, body, claim)
		}
		return ["unproved"]
	}

	/** A data-modifying CTE's columns are its RETURNING targets', which the lowering never reads a claim from: unproved. */
	cteBody(cte: Cte, column: string, scope: RefinedScope, claim: Claim): ReadonlyArray<Verdict> {
		if (cte.query.kind !== "select") {
			return ["unproved"]
		}
		const position = selectColumns(cte.query).indexOf(column)
		return position < 0 ? ["unproved"] : this.select(cte.query, position, scope, claim)
	}
}

/**
 * The declared type of every stored column of a non-derived relation the DAG's statements read (LowerContext
 * narrowing), by its installed table and column.
 */
export const storedColumns = (cx: LowerContext): ReadonlyMap<StoredColumnKey, ScalarType> => {
	const out = new Map<StoredColumnKey, ScalarType>()
	for (const node of topoOrder(cx.dag)) {
		if (node.kind !== "Base" || node.relationKind !== "relation") {
			continue
		}
		const table = cx.names.relation(node.relation)
		for (const c of cx.narrowing.heading(node)) {
			out.set(storedColumnKey(nameKey(table), cx.names.column(node.relation, c.name)), c.type)
		}
	}
	return out
}

/**
 * The delivered targets with the domain casts at `casts` (position to domain), in every arm of a set operation: a cast
 * of targets keeps a set's rows a set, and a set of facts is grouped by its targets as cast (ir/compare.ts
 * regroupedFacts).
 */
const castBody = (body: OperandBody, casts: ReadonlyMap<number, TypeRef>): OperandBody => {
	switch (body.kind) {
		case "core":
			return castOperand(body, casts)
		case "setOp": {
			const [first, second, ...rest] = body.arms
			return withArms(body, [
				castOperand(first, casts),
				castOperand(second, casts),
				...rest.map((a) => castOperand(a, casts))
			])
		}
		case "select":
			return castOperand(body, casts)
	}
}

const castOperand = (operand: SetOperand, casts: ReadonlyMap<number, TypeRef>): SetOperand =>
	operand.kind === "core"
		? regroupedFacts(
				operand,
				mapTargets(operand, (t, i): Target => {
					const domain = casts.get(i)
					return domain === undefined ? t : { ...t, expr: cast(t.expr, domain) }
				})
			)
		: { ...operand, body: castBody(operand.body, casts) }

/** The claim one refined column is traced against. */
export const claimOf = (cx: LowerContext, column: HeadingColumn): Claim => ({
	type: column.type,
	domain: cx.typeRef(column.type),
	base: cx.baseTypeRef(column.type)
})

/** The domain a refined value must be cast to: none when every definition of it is proved, else its claim's domain. */
export const castDomain = (verdicts: ReadonlyArray<Verdict>, claim: Claim): TypeRef | undefined =>
	verdicts.every((v) => v === "proved") ? undefined : claim.domain

/**
 * `query` with the outputs at `casts` cast to their domains, and its ORDER BY, `order` over its outputs, written again
 * over the cast outputs, each item at its key's output (runtime/lower/tree.ts outputPosition): SELECT DISTINCT orders only
 * by expressions of its output list, and the cast output is the one there. A query of a set operation orders by its
 * arms' output names, which no cast moves.
 */
export const castOutputs = (
	query: Select,
	casts: ReadonlyMap<number, TypeRef>,
	order: DeliveredOrder,
	output: Heading,
	at: (key: OrderedOutput) => number
): Select => {
	const body = setBodyOf(castBody(query.body, casts), "the refined outputs' casts")
	if (query.body.kind !== "core" || body.kind !== "core") {
		return { ...query, body }
	}
	const before = query.body.targets
	const after = body.targets
	const orderBy = orderOver(order, (key) => ({
		expr: defined(before[at(key)], "a delivered statement's ordered output").expr,
		type: defined(output[at(key)], "a delivered statement's ordered output column").type
	})).map(({ key, item }) => ({
		...item,
		expr: defined(after[at(key)], "a delivered statement's ordered output").expr
	}))
	return { ...query, body, orderBy }
}

/**
 * A conservative delivered statement with its refined outputs validated where they are delivered (see the header).
 *
 * Refined outputs of a delivered statement: the trace that proves a delivered value already in its refinement, and the
 * conservative delivery's casts.
 *
 * A refined output is a delivered column whose descriptor is refined: a domain, or text with a specific pattern. A
 * value PostgreSQL has not proved to be in the refinement may be delivered under it only through a cast to the domain
 * in the delivered output list, which PostgreSQL evaluates for every delivered row, so any delivered value has been
 * checked and an empty result claims nothing. The Tracer classifies the definitions of one delivered
 * column, followed back through derived tables, CTEs, VALUES lists and set operation arms:
 *
 * - proved: a stored column of a non-derived relation whose declared type guarantees the refinement (the domain's
 *   validated CHECK is immediate evidence), a placeholder or literal typed by the domain, a text literal the
 *   pattern's automaton admits on the host, or a cast into it; and a declared parameter's value, a scalar parameter's
 *   placeholder or a relation parameter's field array, whose declared type guarantees the refinement: PostgreSQL checks
 *   every value against its type's domain and pattern as it binds the parameter, its placeholder typed by the
 *   refinement's domain and its array cast through it (context.ts paramTypeRef, arrayCheck), as a stored column's
 *   domain checks it, so its refinement travels with it.
 *   A core whose WHERE is false delivers nothing and defines no value. min, max, LEAST, GREATEST and CASE deliver one
 *   of their operands' values, and a cast to the base type relabels without changing the value, so each is proved
 *   when its operands are;
 * - unproved: anything else, a parameter whose declared type does not guarantee the refinement, a base-typed
 *   placeholder or literal of no declared parameter, a base-typed recursive state column, a derived relation's column,
 *   or a definition the trace does not follow.
 *
 * Both deliveries use it: the optimized one in shapes/refined, and the conservative one here (refineConservative),
 * before emission. A declared parameter's placeholder stays typed by its refinement's domain, so PostgreSQL validates
 * it as it binds it, before any row exists, which is the parameter's one check: a value outside its refinement is
 * refused whatever the result delivers. The conservative lowering casts a refined column of a set operation's arms to
 * its base where some arm delivers it at another type than its own (union/arms.ts armsColumns). Every refined delivered column some definition of which is unproved is cast to its domain
 * in the outermost target list, and an ORDER BY item that is the cast column is cast alike, which SELECT DISTINCT needs
 * of an ORDER BY expression.
 *
 * A law's violation probe (deploy/diff), the migration's check of a law over closed relations alone, delivers to no
 * host: its rows are declared values, which already satisfy their refinements, and the migration reads only whether one
 * exists. It claims nothing of its outputs, so it casts none of them.
 */
export const refineConservative = (
	cx: LowerContext,
	query: Select,
	statement: {
		readonly role: StatementRole
		readonly heading: Heading
		readonly order: DeliveredOrder
	},
	unit: boolean
): Select => {
	const delivered = statementOutput(statement.role, statement.heading, []).heading
	const relabeled = query
	if (unit || judgesLaw(cx.options.subject) || !delivered.some((c) => isRefined(c.type))) {
		return relabeled
	}
	const tracer = new Tracer(storedColumns(cx), cx.params.slots)
	const casts = new Map<number, TypeRef>()
	for (const [position, column] of delivered.entries()) {
		if (!isRefined(column.type)) {
			continue
		}
		const claim = claimOf(cx, column)
		const domain = castDomain(tracer.select(relabeled, position, emptyScope, claim), claim)
		if (domain !== undefined) {
			casts.set(position, domain)
		}
	}
	return casts.size === 0
		? relabeled
		: castOutputs(
				relabeled,
				casts,
				statement.order,
				delivered,
				outputPosition(statement.role, statement.heading)
			)
}

/**
 * Whether a call of `fn` over one argument answers a value of its argument's refinement: min and max, one of their rows'
 * values, and array_agg, an array of them.
 */
const keepsItsArgument = (fn: FunctionRef): boolean => {
	switch (fn.kind) {
		case "arrayAgg":
			return true
		case "builtin":
			return fn.name === "min" || fn.name === "max"
		case "qualified":
			return false
	}
}
