import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import type { TypeRef } from "#compiler/core/literal.ts"
import { trusted } from "#compiler/core/trusted.ts"
import type {
	AbsentAttribute,
	CreateImmutableGuardTrigger,
	CreateTransitionTrigger,
	AlterDomain,
	AlterDomainAction,
	AlterTable,
	AlterTableAction,
	Among,
	ArrayCheck,
	ArrayColumn,
	Assignment,
	Call,
	ClockInstant,
	ColumnDef,
	StoredTableColumn,
	ColumnDefinition,
	ContextClaims,
	CommentTarget,
	ConflictAction,
	CountStar,
	CreateConstant,
	CreateDeclaredFunction,
	CreateDomain,
	CreateExtension,
	CreateFunction,
	CreateIndex,
	Cte,
	CteBody,
	Ddl,
	Delete,
	Dml,
	DomainConstraint,
	DropObject,
	Expr,
	FromItem,
	FromSource,
	FunctionCall,
	FunctionName,
	FunctionParam,
	GrantObjects,
	IndexKey,
	InlineConstraint,
	Insert,
	JoinChain,
	JoinStep,
	LevelAccess,
	Merge,
	MergeWhen,
	ObjectName,
	OnConflict,
	OperandBody,
	OperandSelect,
	OrderItem,
	PlBlock,
	PlDeclaration,
	PlStatement,
	ProbeBy,
	ProbeColumn,
	ProbedKey,
	QualifiedFunctionRef,
	RaiseOption,
	RenameObject,
	ReturnsTable,
	SeekBinding,
	Select,
	SelectCore,
	SetArm,
	SetOf,
	SetOperand,
	SetOperation,
	SqlStatement,
	ColumnGeneration,
	StoredGeneration,
	TableConstraint,
	Target,
	TriggerTwin,
	Update,
	Using,
	WindowSpec,
	With,
	WithClause,
	Limit,
	Offset,
	RowCount
} from "#compiler/sql/ast.ts"
import {
	isSetBody,
	isSetQuery,
	isValuesTarget,
	isVolatileCall,
	overRowsOf,
	presentItems,
	boundArraysOf
} from "#compiler/sql/ast.ts"
import { arrayOf, rewrittenInside, types } from "#compiler/sql/build.ts"
import { type Assignments, mapValues } from "#compiler/sql/generation.ts"

/**
 * The catalog namespace an object name is looked up in: a relation's (tables, views, sequences and indexes share
 * pg_class), a type's (a domain lives in pg_type, where each table's row type also lives, which no grizzle column is
 * of), a function's (a constant is one) or an operator class's. A rename in one namespace never renames a name of
 * another.
 */
export type NameSpace = "relation" | "type" | "function" | "operatorClass"

/** The namespace of the schema object a RENAME or a DROP names. */
const objectSpace = (
	object: Exclude<RenameObject["object"] | DropObject["object"], "ROLE" | "SCHEMA">
): NameSpace => {
	switch (object) {
		case "TABLE":
		case "INDEX":
		case "VIEW":
			return "relation"
		case "DOMAIN":
		case "TYPE":
			return "type"
		case "FUNCTION":
			return "function"
	}
}

/**
 * The traversals of the SQL AST (sql/ast.ts): a typed bottom-up rewrite of every statement form, and a visit of every
 * node of a query.
 *
 * The rewrite serves the passes that change one kind of node wherever it appears: a rename of schema-qualified names
 * (deploy/snapshot/objects.ts), the move of a statement into a scratch schema (adapter/admission/drift.ts), the refined
 * placeholders' recast and output casts (lower/shapes/refined) and the renumbering of a single statement's parts'
 * placeholders (write/program/single.ts).
 * Each node is rebuilt from its children: a node none of whose children changed keeps its identity, and a node whose
 * children changed is copied with the new children in their keys' places, so its other keys and their order stay as
 * they were. A hook sees a node after its children were rewritten, with the node as it was, and returns it or its
 * replacement: `expr` every expression, `fromSource` every FROM source, a join chain's included, `core` every query
 * core, `select` every query, `with` every WITH clause, a data-modifying statement's included,
 * `objectName` every schema object name (a CREATE INDEX's own name and a USING INDEX's index among them, relations of
 * their table's schema), `constraintName` every name a table's constraint takes, with the table its statement names
 * as it was, `typeRef` every type reference,
 * `functionRef` every qualified function reference, and `extension` every CREATE EXTENSION. `replaceSource` sees a
 * FROM source before its children and may replace it whole. `joins` sees every join chain, rebuilt around its sources. A collation is always pg_catalog's pg_c_utf8 and is never rewritten. Every hook is stated: a pass
 * spreads identityHooks and states the hooks it changes.
 */
export interface AstHooks {
	readonly expr: (e: Expr, original: Expr) => Expr
	readonly fromSource: (source: FromSource, original: FromSource) => FromSource
	readonly joins: (chain: JoinChain, original: JoinChain) => JoinChain
	readonly core: (core: SelectCore, original: SelectCore) => SelectCore
	readonly select: (select: OperandSelect, original: OperandSelect) => OperandSelect
	/** A WITH clause, a query's or a data-modifying statement's, as its CTEs rebuilt it. */
	readonly with: (w: WithClause, original: WithClause) => WithClause
	/** A FROM source's replacement before its children are rewritten, or undefined to rewrite it as usual. */
	readonly replaceSource: (source: FromSource) => FromSource | undefined
	readonly objectName: (name: ObjectName, namespace: NameSpace) => ObjectName
	readonly constraintName: (table: ObjectName, name: string) => string
	readonly typeRef: (type: TypeRef) => TypeRef
	readonly functionRef: (fn: QualifiedFunctionRef) => QualifiedFunctionRef
	readonly extension: (statement: CreateExtension) => CreateExtension
}

/** A list rebuilt element by element: the same list when no element changed. */
const kept = <L extends ReadonlyArray<unknown>>(list: L, out: L): L =>
	out.every((a, i) => a === list[i]) ? list : out

/**
 * The elements of `list` each rewritten by `f`, in order, collected only from the first that changed: none where no
 * element changed, so a walk that changes nothing allocates no list, where each node it met built a copy of each of
 * its lists to compare and drop.
 */
const changedFrom = <A>(list: ReadonlyArray<A>, f: (a: A) => A): Array<A> | undefined => {
	let out: Array<A> | undefined
	for (let i = 0; i < list.length; i++) {
		const a = defined(list[i], "an element of a list the walk rebuilds")
		const b = f(a)
		if (out !== undefined) {
			out.push(b)
		} else if (b !== a) {
			out = list.slice(0, i)
			out.push(b)
		}
	}
	return out
}

/** A list rebuilt element by element: the same list when no element changed (changedFrom). */
const mapList = <A>(list: ReadonlyArray<A>, f: (a: A) => A): ReadonlyArray<A> =>
	changedFrom(list, f) ?? list

/** mapList of a list that is not empty: not empty either. */
const mapNonEmptyKept = <A>(
	list: NonEmptyReadonlyArray<A>,
	f: (a: A) => A
): NonEmptyReadonlyArray<A> => {
	const out = changedFrom(list, f)
	return out === undefined
		? list
		: isNonEmpty(out)
			? out
			: defect("a list that is not empty rebuilt not empty")
}

const same = <A>(a: A): A => a

/** Every hook the identity: each node as its children rebuilt it, and no FROM item replaced. */
export const identityHooks: AstHooks = {
	expr: same,
	fromSource: same,
	joins: same,
	core: same,
	select: same,
	with: same,
	replaceSource: () => undefined,
	objectName: same,
	constraintName: (_table, name) => name,
	typeRef: same,
	functionRef: same,
	extension: same
}

/**
 * A probed key (sql/ast.ts ProbedKey) read under the probe's inner alias `inner`: its column, or its computed key's
 * expression with each column it reads qualified by `inner`, as the probe's WHERE states it.
 */
export const probedKeyAt = (inner: string, key: ProbedKey): Expr =>
	key.kind === "column"
		? { kind: "column", table: inner, column: key.column }
		: new Transform({
				...identityHooks,
				expr: (x) => (x.kind === "column" && x.table === undefined ? { ...x, table: inner } : x)
			}).expr(key.expr)

/** The database default names no schema object. */
export class Transform {
	readonly #expr: (e: Expr, original: Expr) => Expr
	readonly #fromSource: (source: FromSource, original: FromSource) => FromSource
	readonly #joins: (chain: JoinChain, original: JoinChain) => JoinChain
	readonly #core: (core: SelectCore, original: SelectCore) => SelectCore
	readonly #select: (select: OperandSelect, original: OperandSelect) => OperandSelect
	readonly #with: (w: WithClause, original: WithClause) => WithClause
	readonly #replaceSource: (source: FromSource) => FromSource | undefined
	readonly #objectName: (name: ObjectName, namespace: NameSpace) => ObjectName
	readonly #constraintName: (table: ObjectName, name: string) => string
	readonly #typeRef: (type: TypeRef) => TypeRef
	readonly #functionRef: (fn: QualifiedFunctionRef) => QualifiedFunctionRef
	readonly #extension: (statement: CreateExtension) => CreateExtension

	constructor(hooks: AstHooks) {
		this.#expr = hooks.expr
		this.#fromSource = hooks.fromSource
		this.#joins = hooks.joins
		this.#core = hooks.core
		this.#select = hooks.select
		this.#with = hooks.with
		this.#replaceSource = hooks.replaceSource
		this.#objectName = hooks.objectName
		this.#constraintName = hooks.constraintName
		this.#typeRef = hooks.typeRef
		this.#functionRef = hooks.functionRef
		this.#extension = hooks.extension
	}

	readonly exprs = (list: ReadonlyArray<Expr>): ReadonlyArray<Expr> => mapList(list, this.expr)
	readonly nonEmptyExprs = (list: NonEmptyReadonlyArray<Expr>): NonEmptyReadonlyArray<Expr> =>
		mapNonEmptyKept(list, this.expr)
	readonly names = (
		list: NonEmptyReadonlyArray<ObjectName>,
		namespace: NameSpace
	): NonEmptyReadonlyArray<ObjectName> => mapNonEmptyKept(list, (n) => this.name(n, namespace))
	readonly name = (name: ObjectName, namespace: NameSpace): ObjectName =>
		this.#objectName(name, namespace)
	/**
	 * A bare name of an object in `schema`'s `namespace` through the name hook: an index's, a relation of its table's
	 * schema, and a RENAME's new name, of the schema of the object it renames.
	 */
	readonly bareName = (schema: string, name: string, namespace: NameSpace): string =>
		this.name({ schema, name }, namespace).name
	/** A constraint's name, of the table `table` names as the statement had it, through the constraint hook. */
	readonly constraintName = (table: ObjectName, name: string): string =>
		this.#constraintName(table, name)
	/** A stored table through the name hook. */
	readonly table = (table: ObjectName): ObjectName => this.name(table, "relation")
	readonly type = (type: TypeRef): TypeRef => this.#typeRef(type)
	/** An absent attribute of a composite, its type through the type hook. */
	#absent(item: AbsentAttribute): AbsentAttribute {
		const type = this.type(item.type)
		return type === item.type ? item : { ...item, type }
	}
	/** A function's name through the name hook and its argument types through the type hook. */
	readonly functionName = (fn: FunctionName): FunctionName => {
		const name = this.name({ schema: fn.schema, name: fn.name }, "function")
		const args = mapList(fn.args, this.type)
		return name.schema === fn.schema && name.name === fn.name && args === fn.args
			? fn
			: { ...name, args }
	}

	readonly expr = (e: Expr): Expr => this.#expr(this.exprChildren(e), e)

	/** A reading's instant, a moved one's stated instant through the expression hooks. */
	readonly instant = (instant: ClockInstant): ClockInstant => {
		switch (instant.kind) {
			case "transaction":
				return instant
			case "moved": {
				const at = this.expr(instant.at)
				return at === instant.at ? instant : { kind: "moved", at }
			}
		}
	}

	/** A CASE's whens, each rebuilt; the same array where none moved. */
	caseWhens(
		whens: NonEmptyReadonlyArray<{ readonly when: Expr; readonly result: Expr }>
	): NonEmptyReadonlyArray<{ readonly when: Expr; readonly result: Expr }> {
		return mapNonEmptyKept(whens, (w) => {
			const when = this.expr(w.when)
			const result = this.expr(w.result)
			return when === w.when && result === w.result ? w : { ...w, when, result }
		})
	}

	exprChildren(e: Expr): Expr {
		switch (e.kind) {
			case "column":
			case "excluded":
			case "returning":
			case "domainValue":
			case "user":
			case "plVar":
			case "plSpecial":
			case "field":
				return e
			case "regclass": {
				const relation = this.name(e.relation, "relation")
				return relation === e.relation ? e : { ...e, relation }
			}
			case "param":
			case "literal": {
				const type = this.type(e.type)
				return type === e.type ? e : { ...e, type }
			}
			case "clock": {
				const type = this.type(e.type)
				const instant = this.instant(e.instant)
				return type === e.type && instant === e.instant ? e : { ...e, instant, type }
			}
			case "cast": {
				const expr = this.expr(e.expr)
				const type = this.type(e.type)
				return expr === e.expr && type === e.type ? e : { ...e, expr, type }
			}
			case "access":
			case "collate":
			case "negate":
			case "not":
			case "isNotNull":
			case "isTrue":
			case "complement":
			case "lowerAscii": {
				const expr = this.expr(e.expr)
				return expr === e.expr ? e : { ...e, expr }
			}
			case "nullif": {
				const expr = this.expr(e.expr)
				const absent = this.expr(e.absent)
				return expr === e.expr && absent === e.absent ? e : { ...e, expr, absent }
			}
			case "subscript": {
				const array = this.expr(e.array)
				const index = this.expr(e.index)
				return array === e.array && index === e.index ? e : { ...e, array, index }
			}
			case "attribute": {
				const record = this.expr(e.record)
				return record === e.record ? e : { ...e, record }
			}
			case "binary": {
				const left = this.expr(e.left)
				const right = this.expr(e.right)
				return left === e.left && right === e.right ? e : { ...e, left, right }
			}
			case "equalsAny": {
				const expr = this.expr(e.expr)
				const array = this.expr(e.array)
				return expr === e.expr && array === e.array ? e : { ...e, expr, array }
			}
			case "among": {
				const among = this.among(e.among)
				return among === e.among ? e : { ...e, among: { ...among, columns: [among.columns[0]] } }
			}
			case "and":
			case "or": {
				const args = mapNonEmptyKept(e.args, (a) => this.expr(a))
				return args === e.args ? e : { ...e, args }
			}
			case "greatest":
			case "least":
			case "coalesce": {
				const args = this.nonEmptyExprs(e.args)
				return args === e.args ? e : { ...e, args }
			}
			case "between": {
				const expr = this.expr(e.expr)
				const low = this.expr(e.low)
				const high = this.expr(e.high)
				return expr === e.expr && low === e.low && high === e.high ? e : { ...e, expr, low, high }
			}
			case "inList": {
				const expr = this.expr(e.expr)
				const [first, second, ...rest] = e.list
				const one = this.expr(first)
				const two = this.expr(second)
				const others = this.exprs(rest)
				return expr === e.expr &&
					one === first &&
					two === second &&
					others.every((x, i) => x === rest[i])
					? e
					: { ...e, expr, list: [one, two, ...others] }
			}
			case "exists":
			case "subquery": {
				const query = rewrittenInside(e.query, (q) => this.select(q))
				return query === e.query ? e : { ...e, query }
			}
			case "array": {
				const query = rewrittenInside(e.query, (q) => this.setQuery(q))
				return query === e.query ? e : { ...e, query }
			}
			case "rowCompare":
			case "imageDiffers": {
				const pairs = mapNonEmptyKept(e.pairs, (pair) => {
					const [l, r] = pair
					const left = this.expr(l)
					const right = this.expr(r)
					return left === l && right === r ? pair : ([left, right] as const)
				})
				return pairs === e.pairs ? e : { ...e, pairs }
			}
			case "composite": {
				const items = mapNonEmptyKept(e.items, (item) =>
					item.kind === "absent" ? this.#absent(item) : this.expr(item)
				)
				const type = this.type(e.type)
				return items === e.items && type === e.type ? e : { ...e, items, type }
			}
			case "rowJson": {
				const items = this.nonEmptyExprs(e.items)
				return items === e.items ? e : { ...e, items }
			}
			case "case": {
				const whens = this.caseWhens(e.whens)
				const otherwise = this.expr(e.else)
				return whens === e.whens && otherwise === e.else ? e : { ...e, whens, else: otherwise }
			}
			case "simpleCase": {
				const operand = this.expr(e.operand)
				const whens = this.caseWhens(e.whens)
				const otherwise = this.expr(e.else)
				return operand === e.operand && whens === e.whens && otherwise === e.else
					? e
					: { ...e, operand, whens, else: otherwise }
			}
			case "exhaustiveCase": {
				const operand = this.expr(e.operand)
				const whens = this.caseWhens(e.whens)
				return operand === e.operand && whens === e.whens ? e : { ...e, operand, whens }
			}
			case "call":
				return this.call(e)
		}
	}

	call(c: FunctionCall): FunctionCall {
		return c.star ? this.countStar(c) : this.plainCall(c)
	}

	countStar(c: CountStar): CountStar {
		const filter = c.filter === undefined ? undefined : this.expr(c.filter)
		const over = c.over === undefined ? undefined : this.window(c.over)
		if (filter === c.filter && over === c.over) {
			return c
		}
		return { ...c, filter, over }
	}

	/** A context source's claims (sql/ast.ts ContextClaims): a verified read's reader through `functionRef`. */
	#contextClaims(claims: ContextClaims): ContextClaims {
		switch (claims.kind) {
			case "verified": {
				const reader = this.#functionRef(claims.reader)
				return reader === claims.reader ? claims : { ...claims, reader }
			}
			case "entered":
				return claims
		}
	}

	plainCall(c: Call): Call {
		const fn = c.fn.kind === "qualified" ? this.#functionRef(c.fn) : c.fn
		const args = this.exprs(c.args)
		const orderBy = this.orderItems(c.orderBy)
		const withinGroup = this.orderItems(c.withinGroup)
		const over = c.over === undefined ? undefined : this.window(c.over)
		if (
			fn === c.fn &&
			args === c.args &&
			orderBy === c.orderBy &&
			withinGroup === c.withinGroup &&
			over === c.over
		) {
			return c
		}
		return { ...c, fn, args, orderBy, withinGroup, over }
	}

	orderItems(items: ReadonlyArray<OrderItem>): ReadonlyArray<OrderItem> {
		return mapList(items, (item) => {
			const expr = this.expr(item.expr)
			return expr === item.expr ? item : { ...item, expr }
		})
	}

	window(w: WindowSpec): WindowSpec {
		const partitionBy = this.exprs(w.partitionBy)
		const orderBy = this.orderItems(w.orderBy)
		if (partitionBy === w.partitionBy && orderBy === w.orderBy) {
			return w
		}
		return { ...w, partitionBy, orderBy }
	}

	targets(list: ReadonlyArray<Target>): ReadonlyArray<Target> {
		return mapList(list, (t) => this.#target(t))
	}

	#target(t: Target): Target {
		const expr = this.expr(t.expr)
		return expr === t.expr ? t : { ...t, expr }
	}

	columnDefinition(c: ColumnDefinition): ColumnDefinition {
		const type = this.type(c.type)
		return type === c.type ? c : { ...c, type }
	}

	fromItem(item: FromItem): FromItem {
		if (item.kind !== "joins") {
			return this.source(item)
		}
		const first = this.source(item.first)
		const steps = mapNonEmptyKept(item.steps, (step): JoinStep => {
			const source = this.source(step.source)
			if (step.kind === "cross") {
				return source === step.source ? step : { ...step, source }
			}
			const on = this.expr(step.on)
			return source === step.source && on === step.on ? step : { ...step, source, on }
		})
		return this.#joins(
			first === item.first && steps === item.steps ? item : { ...item, first, steps },
			item
		)
	}

	source(source: FromSource): FromSource {
		return this.#replaceSource(source) ?? this.#fromSource(this.sourceChildren(source), source)
	}

	sourceChildren(item: FromSource): FromSource {
		switch (item.kind) {
			case "table": {
				const table = this.table(item.table)
				return table === item.table ? item : { ...item, table }
			}
			case "read": {
				const table = this.table(item.table)
				const access = this.levelAccess(item.access)
				return table === item.table && access === item.access ? item : { ...item, table, access }
			}
			case "view": {
				const view = this.table(item.view)
				return view === item.view ? item : { ...item, view }
			}
			case "probe": {
				const table = this.name(item.table, "relation")
				const by = this.probeBy(item.by)
				const filter = this.exprs(item.filter)
				return table === item.table && by === item.by && filter === item.filter
					? item
					: { ...item, table, by, filter }
			}
			case "cte":
			case "enclosing":
			case "transition":
				return item
			case "derived": {
				const query = this.select(item.query)
				return query === item.query ? item : { ...item, query }
			}
			case "function": {
				const call = this.plainCall(item.call)
				const columns =
					item.columns.kind === "named"
						? item.columns
						: (() => {
								const definitions = mapNonEmptyKept(item.columns.definitions, (c) =>
									this.columnDefinition(c)
								)
								return definitions === item.columns.definitions
									? item.columns
									: { ...item.columns, definitions }
							})()
				return call === item.call && columns === item.columns ? item : { ...item, call, columns }
			}
			case "arrays": {
				const source = item.source
				switch (source.kind) {
					case "count":
						return item
					case "columns": {
						const columns = mapNonEmptyKept(source.columns, (c) => this.arrayColumn(c))
						return columns === source.columns ? item : { ...item, source: { ...source, columns } }
					}
					case "input": {
						const columns = mapNonEmptyKept(source.arrays.columns, (c) => {
							const array = this.arrayColumn(c.array)
							return array === c.array ? c : { ...c, array }
						})
						return columns === source.arrays.columns
							? item
							: { ...item, source: { ...source, arrays: { ...source.arrays, columns } } }
					}
					case "carried":
					case "setting": {
						const columns = mapNonEmptyKept(source.columns, (c) => {
							const definition = this.columnDefinition(c.definition)
							const array = this.expr(c.array)
							return definition === c.definition && array === c.array ? c : { definition, array }
						})
						return columns === source.columns ? item : { ...item, source: { ...source, columns } }
					}
				}
			}
			case "values": {
				const rows = mapNonEmptyKept(item.rows, this.exprs)
				return rows === item.rows ? item : { ...item, rows }
			}
			case "context": {
				const columns = mapNonEmptyKept(item.columns, (c) => {
					const column = this.columnDefinition(c.column)
					const judged = this.#typeRef(c.judged)
					return column === c.column && judged === c.judged ? c : { ...c, column, judged }
				})
				const refusal = this.#functionRef(item.refusal)
				const claims = this.#contextClaims(item.claims)
				return columns === item.columns && refusal === item.refusal && claims === item.claims
					? item
					: { ...item, columns, refusal, claims }
			}
		}
	}

	/** A relation input's column: its definition's type and its check's domain through the type hook. */
	arrayColumn(c: ArrayColumn): ArrayColumn {
		const definition = this.columnDefinition(c.definition)
		const check = this.arrayCheck(c.check)
		return definition === c.definition && check === c.check ? c : { ...c, definition, check }
	}

	arrayCheck(check: ArrayCheck): ArrayCheck {
		switch (check.kind) {
			case "base":
				return check
			case "domain": {
				const domain = this.type(check.domain)
				return domain === check.domain ? check : { ...check, domain }
			}
		}
	}

	fromItems(list: ReadonlyArray<FromItem>): ReadonlyArray<FromItem> {
		return mapList(list, (item) => this.fromItem(item))
	}

	probeColumn(c: ProbeColumn): ProbeColumn {
		const value = this.expr(c.value)
		return value === c.value ? c : { ...c, value }
	}

	/** A seek binding with its condition rewritten. */
	seekBinding(b: SeekBinding): SeekBinding {
		const condition = this.expr(b.condition)
		return condition === b.condition ? b : { ...b, condition }
	}

	/** A bound read's access with its conditions and its tuple id rewritten. */
	levelAccess(access: LevelAccess): LevelAccess {
		switch (access.kind) {
			case "whole":
			case "nearest":
				return access
			case "seek": {
				const bound = mapNonEmptyKept(access.bound, (b) => this.seekBinding(b))
				return bound === access.bound ? access : { ...access, bound }
			}
			case "row": {
				const values = mapNonEmptyKept(access.values, (v) => this.expr(v))
				return values === access.values ? access : { ...access, values }
			}
			case "ordered": {
				const bound = mapList(access.bound, (b) => this.seekBinding(b))
				return bound === access.bound ? access : { ...access, bound }
			}
			case "range": {
				const bound = mapList(access.bound, (b) => this.seekBinding(b))
				const conditions = mapNonEmptyKept(access.conditions, (c) => this.expr(c))
				return bound === access.bound && conditions === access.conditions
					? access
					: { ...access, bound, conditions }
			}
			case "allen":
			case "network": {
				const bound = mapList(access.bound, (b) => this.seekBinding(b))
				const condition = this.expr(access.condition)
				return bound === access.bound && condition === access.condition
					? access
					: { ...access, bound, condition }
			}
			case "search": {
				const condition = this.expr(access.condition)
				return condition === access.condition ? access : { ...access, condition }
			}
			case "tid": {
				const at = this.expr(access.at)
				return at === access.at ? access : { ...access, at }
			}
		}
	}

	probeBy(by: ProbeBy): ProbeBy {
		switch (by.kind) {
			case "key":
			case "arbiter":
			case "rows": {
				const columns = mapList(by.columns, (c) => this.probeColumn(c))
				return columns === by.columns ? by : { ...by, columns }
			}
			case "group":
			case "last": {
				const columns = mapNonEmptyKept(by.columns, (c) => this.probeColumn(c))
				return columns === by.columns ? by : { ...by, columns }
			}
		}
	}

	core(c: SelectCore): SelectCore {
		return this.#core(this.coreChildren(c), c)
	}

	/**
	 * A core's children rebuilt in the order it states them: its projection, DISTINCT ON's expressions before its targets,
	 * then its frame (`#frame`). A core none of whose children changed is the core itself.
	 */
	coreChildren(c: SelectCore): SelectCore {
		if (c.distinct === false) {
			const targets = this.targets(c.targets)
			return this.#frame(targets === c.targets ? c : { ...c, targets })
		}
		if (c.distinct === true) {
			const targets = mapNonEmptyKept(c.targets, (t) => this.#target(t))
			return this.#frame(targets === c.targets ? c : { ...c, targets })
		}
		const d = c.distinct
		const on = mapNonEmptyKept(d.on, (e) => this.expr(e))
		const targets = mapNonEmptyKept(c.targets, (t) => this.#target(t))
		return this.#frame(
			on === d.on && targets === c.targets
				? c
				: { ...c, distinct: on === d.on ? d : { ...d, on }, targets }
		)
	}

	/** A core whose projection is rebuilt, its FROM, WHERE, memberships, GROUP BY and HAVING rebuilt after it. */
	#frame<C extends SelectCore>(c: C): C {
		const from = this.fromItems(c.from)
		const where = this.exprs(c.where)
		const among = mapList(c.among, (a) => this.among(a))
		const groupBy = this.exprs(c.groupBy)
		const having = this.exprs(c.having)
		return from === c.from &&
			where === c.where &&
			among === c.among &&
			groupBy === c.groupBy &&
			having === c.having
			? c
			: { ...c, from, where, among, groupBy, having }
	}

	/**
	 * A level's membership (sql/ast.ts Among) rebuilt: each column's value at the level, then its rows in the order their
	 * query states them (sql/build.ts amongRows), each column's key, its FROM and its WHERE, as an `= ANY (ARRAY(...))`'s
	 * query's are (`expr`). Its rows are no query, so no `core` or `select` hook meets them.
	 */
	among(a: Among): Among {
		const valued = mapNonEmptyKept(a.columns, (c) => {
			const expr = this.expr(c.expr)
			return expr === c.expr ? c : { ...c, expr }
		})
		const columns = mapNonEmptyKept(valued, (c) => {
			const key = this.expr(c.key)
			return key === c.key ? c : { ...c, key }
		})
		const from = this.fromItems(a.from)
		const where = this.exprs(a.where)
		return columns === a.columns && from === a.from && where === a.where
			? a
			: rewrittenInside(a, () => ({ columns, from, where }))
	}

	setOp(s: SetOperation): SetOperation {
		if (s.op !== "UNION ALL") {
			const arms = this.#operands(s.arms)
			return arms === s.arms ? s : { ...s, arms }
		}
		switch (s.rows) {
			case "disjoint":
			case "certified": {
				const [first, second, ...rest] = s.arms
				const arms = kept(s.arms, [
					this.setArm(first),
					this.setArm(second),
					...rest.map((a) => this.setArm(a))
				])
				return arms === s.arms ? s : { ...s, arms }
			}
			case "oneRow":
			case "operand": {
				const arms = this.#operands(s.arms)
				return arms === s.arms ? s : { ...s, arms }
			}
		}
	}

	/** A set operation's arms rebuilt, the same array when every arm is kept. */
	#operands(
		arms: readonly [SetOperand, SetOperand, ...Array<SetOperand>]
	): readonly [SetOperand, SetOperand, ...Array<SetOperand>] {
		const [first, second, ...rest] = arms
		return kept<readonly [SetOperand, SetOperand, ...Array<SetOperand>]>(arms, [
			this.operand(first),
			this.operand(second),
			...rest.map((a) => this.operand(a))
		])
	}

	operand(o: SetOperand): SetOperand {
		return o.kind === "core" ? this.core(o) : this.select(o)
	}

	/** A set arm rebuilt, a set still: a rewrite keeps a set's rows a set. */
	setArm(a: SetArm): SetArm {
		const rebuilt = this.operand(a)
		if (rebuilt.kind === "core") {
			if (isSetBody(rebuilt)) {
				return rebuilt
			}
		} else if (isSetQuery(rebuilt)) {
			return rebuilt
		}
		defect("a rewrite that keeps a UNION ALL arm a set")
	}

	/** A set query rebuilt, a set still: a rewrite keeps a set's rows a set. */
	setQuery(q: Select): Select {
		const rebuilt = this.select(q)
		if (!isSetQuery(rebuilt)) {
			defect("a rewrite that keeps a set query a set")
		}
		return rebuilt
	}

	body(b: OperandBody): OperandBody {
		switch (b.kind) {
			case "core":
				return this.core(b)
			case "setOp":
				return this.setOp(b)
			case "select":
				return this.select(b)
		}
	}

	with(w: With): With {
		if (w.kind === "none") {
			return w
		}
		const ctes = mapNonEmptyKept(w.ctes, (c) => this.cte(c))
		return this.#with(ctes === w.ctes ? w : { ...w, ctes }, w)
	}

	limit(l: Limit): Limit {
		return l.kind === "all" ? l : this.rowCount(l)
	}

	offset(o: Offset): Offset {
		return o.kind === "none" ? o : this.rowCount(o)
	}

	rowCount(c: RowCount): RowCount {
		const count = this.expr(c.count)
		return count === c.count ? c : { ...c, count }
	}

	cte(c: Cte): Cte {
		const query = this.cteBody(c.query)
		return query === c.query ? c : { ...c, query }
	}

	cteBody(b: CteBody): CteBody {
		return b.kind === "select" ? this.select(b) : this.modified(b)
	}

	readonly select = (s: OperandSelect): OperandSelect => this.#select(this.selectChildren(s), s)

	selectChildren(s: OperandSelect): OperandSelect {
		const w = this.with(s.with)
		const body = this.body(s.body)
		const orderBy = this.orderItems(s.orderBy)
		const limit = this.limit(s.limit)
		const offset = this.offset(s.offset)
		if (
			w === s.with &&
			body === s.body &&
			orderBy === s.orderBy &&
			limit === s.limit &&
			offset === s.offset
		) {
			return s
		}
		return { ...s, with: w, body, orderBy, limit, offset }
	}

	assignments(list: Assignments): Assignments {
		return mapValues(list, (e) => this.expr(e))
	}

	/** A MERGE insert's row, each column with its value. */
	row(list: NonEmptyReadonlyArray<Assignment>): NonEmptyReadonlyArray<Assignment> {
		return mapNonEmptyKept(list, (a) => {
			const value = this.expr(a.value)
			return value === a.value ? a : { ...a, value }
		})
	}

	conflictAction(a: ConflictAction): ConflictAction {
		switch (a.kind) {
			case "doNothing":
				return a
			case "doSelect":
			case "doSelectForNoKeyUpdate": {
				const where = this.exprs(a.where)
				return where === a.where ? a : { ...a, where }
			}
			case "doUpdate": {
				const set = this.assignments(a.set)
				const where = this.exprs(a.where)
				if (set === a.set && where === a.where) {
					return a
				}
				return { ...a, set, where }
			}
		}
	}

	/** An INSERT's conflict clause on the table `table` names as its statement had it. */
	onConflict(c: OnConflict, table: ObjectName): OnConflict {
		switch (c.kind) {
			case "none":
				return c
			case "columns": {
				const action = this.conflictAction(c.action)
				return action === c.action ? c : { ...c, action }
			}
			case "constraint": {
				const constraint = this.constraintName(table, c.constraint)
				const action = this.conflictAction(c.action)
				return constraint === c.constraint && action === c.action ? c : { ...c, constraint, action }
			}
		}
	}

	/**
	 * An INSERT rebuilt in the order it states its parts: its own WITH, its table, its source arm by arm, so a VALUES
	 * source keeps its columns, then its conflict clause and RETURNING (`#inserted`).
	 */
	insert(i: Insert): Insert {
		const w = this.with(i.with)
		const table = this.table(i.table)
		if (isValuesTarget(i)) {
			const rows = mapNonEmptyKept(i.source.rows, this.exprs)
			return this.#inserted(i, w, table, rows === i.source.rows ? i.source : { ...i.source, rows })
		}
		const query = this.setQuery(i.source.query)
		return this.#inserted(i, w, table, query === i.source.query ? i.source : { ...i.source, query })
	}

	/**
	 * An INSERT of its rebuilt WITH, table and source, its conflict clause and RETURNING rebuilt after them: the insert
	 * itself where no part changed.
	 */
	#inserted<I extends Insert>(i: I, w: With, table: ObjectName, source: I["source"]): I {
		const onConflict = this.onConflict(i.onConflict, i.table)
		const returning = this.targets(i.returning)
		return w === i.with &&
			table === i.table &&
			source === i.source &&
			onConflict === i.onConflict &&
			returning === i.returning
			? i
			: { ...i, with: w, table, source, onConflict, returning }
	}

	update(u: Update): Update {
		const w = this.with(u.with)
		const table = this.name(u.table, "relation")
		const set = this.assignments(u.set)
		const from = this.fromItems(u.from)
		const where = this.exprs(u.where)
		const returning = this.targets(u.returning)
		if (
			w === u.with &&
			table === u.table &&
			set === u.set &&
			from === u.from &&
			where === u.where &&
			returning === u.returning
		) {
			return u
		}
		return { ...u, with: w, table, set, from, where, returning }
	}

	delete(d: Delete): Delete {
		const w = this.with(d.with)
		const table = this.table(d.table)
		const using = this.fromItems(d.using)
		const where = this.exprs(d.where)
		const returning = this.targets(d.returning)
		if (
			w === d.with &&
			table === d.table &&
			using === d.using &&
			where === d.where &&
			returning === d.returning
		) {
			return d
		}
		return { ...d, with: w, table, using, where, returning }
	}

	mergeWhen(w: MergeWhen): MergeWhen {
		const condition = this.exprs(w.condition)
		switch (w.match) {
			case "MATCHED":
			case "NOT MATCHED BY SOURCE": {
				const a = w.action
				switch (a.kind) {
					case "update": {
						const set = this.assignments(a.set)
						if (condition === w.condition && set === a.set) {
							return w
						}
						return { ...w, condition, action: set === a.set ? a : { ...a, set } }
					}
					case "delete":
					case "doNothing":
						return condition === w.condition ? w : { ...w, condition }
				}
			}
			case "NOT MATCHED": {
				const a = w.action
				switch (a.kind) {
					case "insert": {
						const row = this.row(a.row)
						if (condition === w.condition && row === a.row) {
							return w
						}
						return { ...w, condition, action: row === a.row ? a : { ...a, row } }
					}
					case "insertDefault":
					case "doNothing":
						return condition === w.condition ? w : { ...w, condition }
				}
			}
		}
	}

	merge(m: Merge): Merge {
		const w = this.with(m.with)
		const table = this.name(m.table, "relation")
		const using = this.fromItem(m.using)
		const on = this.expr(m.on)
		const whens = mapNonEmptyKept(m.whens, (x) => this.mergeWhen(x))
		const returning = this.targets(m.returning)
		if (
			w === m.with &&
			table === m.table &&
			using === m.using &&
			on === m.on &&
			whens === m.whens &&
			returning === m.returning
		) {
			return m
		}
		return { ...m, with: w, table, using, on, whens, returning }
	}

	dml(s: Dml): Dml {
		return s.kind === "select" ? this.setQuery(s) : this.modified(s)
	}

	storedGeneration(g: StoredGeneration): StoredGeneration {
		switch (g.kind) {
			case "stored": {
				const expr = this.expr(g.expr)
				return expr === g.expr ? g : { ...g, expr }
			}
			case "partial": {
				const when = this.expr(g.when)
				const expr = this.expr(g.expr)
				return when === g.when && expr === g.expr ? g : { ...g, when, expr }
			}
		}
	}

	storedColumn(c: StoredTableColumn): StoredTableColumn {
		const type = this.type(c.type)
		return type === c.type ? c : { ...c, type }
	}

	columnDef(c: ColumnDef): ColumnDef {
		const type = this.type(c.type)
		const generated =
			c.generated.kind === "plain" ? c.generated : this.storedGeneration(c.generated)
		if (type === c.type && generated === c.generated) {
			return c
		}
		return { ...c, type, generated }
	}

	using(u: Using): Using {
		switch (u.kind) {
			case "expr": {
				const expr = this.expr(u.expr)
				return expr === u.expr ? u : { ...u, expr }
			}
			case "placeholder":
				return u
		}
	}

	/** A constraint of the table `table` names as its statement had it. */
	constraint(c: TableConstraint, table: ObjectName): TableConstraint {
		switch (c.kind) {
			case "primaryKey": {
				const name = this.constraintName(table, c.name)
				return name === c.name ? c : { ...c, name }
			}
			case "foreignKey": {
				const name = this.constraintName(table, c.name)
				const references = this.name(c.references, "relation")
				return references === c.references && name === c.name ? c : { ...c, name, references }
			}
			case "unique":
			case "exclude":
			case "check":
				return this.inlineConstraint(c, table)
		}
	}

	/** A constraint declared inside the CREATE TABLE of the table `table` names as its statement had it, or added to it. */
	inlineConstraint(c: InlineConstraint, table: ObjectName): InlineConstraint {
		const name = this.constraintName(table, c.name)
		switch (c.kind) {
			case "unique":
			case "exclude":
				return name === c.name ? c : { ...c, name }
			case "check": {
				const predicate = this.expr(c.predicate)
				return predicate === c.predicate && name === c.name ? c : { ...c, name, predicate }
			}
		}
	}

	/** An action of an ALTER TABLE on the table `table` names as its statement had it. */
	alterTableAction(a: AlterTableAction, table: ObjectName): AlterTableAction {
		switch (a.kind) {
			case "addColumn":
			case "addColumnPlaceholder":
			case "addColumnUnchecked": {
				const column = this.columnDef(a.column)
				return column === a.column ? a : { ...a, column }
			}
			case "addColumnDefault": {
				const column = this.columnDef(a.column)
				const value = this.expr(a.default)
				return column === a.column && value === a.default ? a : { ...a, column, default: value }
			}
			case "addConstraint": {
				const constraint = this.constraint(a.constraint, table)
				return constraint === a.constraint ? a : { ...a, constraint }
			}
			case "addConstraintUsingIndex": {
				const name = this.constraintName(table, a.name)
				const index = this.bareName(table.schema, a.index, "relation")
				return name === a.name && index === a.index ? a : { ...a, name, index }
			}
			case "validateConstraint":
			case "alterConstraintDeferral":
			case "dropConstraint": {
				const name = this.constraintName(table, a.name)
				return name === a.name ? a : { ...a, name }
			}
			case "alterColumnType": {
				const type = this.type(a.type)
				const using = this.using(a.using)
				return type === a.type && using === a.using ? a : { ...a, type, using }
			}
			case "setExpression": {
				const generation = this.storedGeneration(a.generation)
				return generation === a.generation ? a : { ...a, generation }
			}
			case "dropColumn":
			case "dropDefault":
			case "setNotNull":
			case "setCompression":
			case "enableRowSecurity":
			case "disableRowSecurity":
			case "replicaIdentity":
			case "storage":
				return a
		}
	}

	alterTable(s: AlterTable): AlterTable {
		const table = this.name(s.table, "relation")
		const actions = mapNonEmptyKept(s.actions, (a) => this.alterTableAction(a, s.table))
		return table === s.table && actions === s.actions ? s : { ...s, table, actions }
	}

	/** A domain's CHECK, its predicate's names mapped: a `check`'s, since an `octets` one names nothing but VALUE. */
	domainConstraint(c: DomainConstraint): DomainConstraint {
		switch (c.kind) {
			case "check": {
				const predicate = this.expr(c.predicate)
				return predicate === c.predicate ? c : { ...c, predicate }
			}
			case "octets":
				return c
		}
	}

	createDomain(s: CreateDomain): CreateDomain {
		const name = this.name(s.name, "type")
		const base = this.type(s.base)
		const constraints = mapList(s.constraints, (c) => this.domainConstraint(c))
		return name === s.name && base === s.base && constraints === s.constraints
			? s
			: { ...s, name, base, constraints }
	}

	alterDomainAction(a: AlterDomainAction): AlterDomainAction {
		switch (a.kind) {
			case "addConstraint": {
				const constraint = this.domainConstraint(a.constraint)
				return constraint === a.constraint ? a : { ...a, constraint }
			}
			case "validateConstraint":
			case "dropConstraint":
				return a
		}
	}

	alterDomain(s: AlterDomain): AlterDomain {
		const name = this.name(s.name, "type")
		const action = this.alterDomainAction(s.action)
		return name === s.name && action === s.action ? s : { ...s, name, action }
	}

	indexKey(k: IndexKey): IndexKey {
		const key = k.key
		const rewritten =
			key.kind === "column"
				? key
				: (() => {
						const expr = this.expr(key.expr)
						return expr === key.expr ? key : { ...key, expr }
					})()
		const opclass = k.opclass === "default" ? k.opclass : this.name(k.opclass, "operatorClass")
		if (rewritten === k.key && opclass === k.opclass) {
			return k
		}
		return { ...k, key: rewritten, opclass }
	}

	readonly createIndex = (s: CreateIndex): CreateIndex => {
		const name = this.bareName(s.table.schema, s.name, "relation")
		const table = this.name(s.table, "relation")
		const keys = mapNonEmptyKept(s.keys, (k) => this.indexKey(k))
		const where = this.exprs(s.where)
		if (name === s.name && table === s.table && keys === s.keys && where === s.where) {
			return s
		}
		return { ...s, name, table, keys, where }
	}

	grantObjects(o: GrantObjects): GrantObjects {
		switch (o.kind) {
			case "SCHEMA":
				return o
			case "TABLE":
			case "DOMAIN":
			case "TYPE": {
				const names = this.names(o.names, o.kind === "TABLE" ? "relation" : "type")
				return names === o.names ? o : { ...o, names }
			}
			case "FUNCTION": {
				const names = mapNonEmptyKept(o.names, this.functionName)
				return names === o.names ? o : { ...o, names }
			}
		}
	}

	plDeclaration(d: PlDeclaration): PlDeclaration {
		const type = this.type(d.type)
		return type === d.type ? d : { ...d, type }
	}

	raiseOption(o: RaiseOption): RaiseOption {
		const value = this.expr(o.value)
		return value === o.value ? o : { ...o, value }
	}

	plStatements(list: ReadonlyArray<PlStatement>): ReadonlyArray<PlStatement> {
		return mapList(list, (s) => this.plStatement(s))
	}

	plStatement(s: PlStatement): PlStatement {
		switch (s.kind) {
			case "if": {
				const branches = mapNonEmptyKept(s.branches, (b) => {
					const condition = this.expr(b.condition)
					const body = this.plStatements(b.body)
					return condition === b.condition && body === b.body ? b : { ...b, condition, body }
				})
				const otherwise = this.plStatements(s.else)
				if (branches === s.branches && otherwise === s.else) {
					return s
				}
				return { ...s, branches, else: otherwise }
			}
			case "assign":
			case "return": {
				const value = this.expr(s.value)
				return value === s.value ? s : { ...s, value }
			}
			case "forQuery": {
				const query = this.setQuery(s.query)
				const body = this.plStatements(s.body)
				return query === s.query && body === s.body ? s : { ...s, query, body }
			}
			case "forRange": {
				const from = this.expr(s.from)
				const to = this.expr(s.to)
				const body = mapNonEmptyKept(s.body, (b) => this.plStatement(b))
				return from === s.from && to === s.to && body === s.body ? s : { ...s, from, to, body }
			}
			case "perform": {
				const query = this.core(s.query)
				return query === s.query ? s : { ...s, query }
			}
			case "modify": {
				const statement = this.modified(s.statement)
				return statement === s.statement ? s : { ...s, statement }
			}
			case "returnQuery": {
				const query = this.select(s.query)
				return query === s.query ? s : { ...s, query }
			}
			case "setConstraints":
				return s
			case "into": {
				const statement = this.intoStatement(s.statement)
				return statement === s.statement ? s : { ...s, statement }
			}
			case "whenFound": {
				const query = this.select(s.query)
				const body = mapNonEmptyKept(s.body, (b) => this.plStatement(b))
				return query === s.query && body === s.body ? s : { ...s, query, body }
			}
			case "wholeReads": {
				const body = mapNonEmptyKept(s.body, (b) => this.plStatement(b))
				return body === s.body ? s : { ...s, body }
			}
			case "case": {
				const operand = this.expr(s.operand)
				const whens = mapNonEmptyKept(s.whens, (w) => {
					const values = mapNonEmptyKept(w.values, (v) => this.expr(v))
					const body = this.plStatements(w.body)
					return values === w.values && body === w.body ? w : { ...w, values, body }
				})
				return operand === s.operand && whens === s.whens ? s : { ...s, operand, whens }
			}
			case "raise": {
				const using = mapList(s.using, (o) => this.raiseOption(o))
				return using === s.using ? s : { ...s, using }
			}
		}
	}

	/** A PL/pgSQL statement's data-modifying statement, of the kind it was. */
	/** A transition trigger's twin (sql/ast.ts TriggerTwin), its function by its name. */
	twin(twin: TriggerTwin): TriggerTwin {
		switch (twin.kind) {
			case "alone":
				return twin
			case "twin": {
				const fn = this.name(twin.function, "function")
				return fn === twin.function ? twin : { kind: "twin", function: fn }
			}
		}
	}

	/** The statement of a PL/pgSQL INTO (PlStatement `into`), each kind by its own transform. */
	intoStatement(
		s: OperandSelect | Insert | Update | Delete
	): OperandSelect | Insert | Update | Delete {
		switch (s.kind) {
			case "select":
				return this.select(s)
			case "insert":
				return this.insert(s)
			case "update":
				return this.update(s)
			case "delete":
				return this.delete(s)
		}
	}

	modified(s: Insert | Update | Delete | Merge): Insert | Update | Delete | Merge {
		switch (s.kind) {
			case "insert":
				return this.insert(s)
			case "update":
				return this.update(s)
			case "delete":
				return this.delete(s)
			case "merge":
				return this.merge(s)
		}
	}

	plBlock(b: PlBlock): PlBlock {
		const declare = mapList(b.declare, (d) => this.plDeclaration(d))
		const body = mapNonEmptyKept(b.body, (s) => this.plStatement(s))
		return declare === b.declare && body === b.body ? b : { ...b, declare, body }
	}

	functionParam(p: FunctionParam): FunctionParam {
		const type = this.type(p.type)
		return type === p.type ? p : { ...p, type }
	}

	/** A set-returning function's result with its row type, or each column's type, rebuilt. */
	returnsSet(r: SetOf | ReturnsTable): SetOf | ReturnsTable {
		if ("table" in r) {
			const table = mapNonEmptyKept(r.table, (c) => this.functionParam(c))
			return table === r.table ? r : { table }
		}
		const setOf = this.type(r.setOf)
		return setOf === r.setOf ? r : { ...r, setOf }
	}

	createFunction(s: CreateFunction): CreateFunction {
		const name = this.name(s.name, "function")
		switch (s.language) {
			case "plpgsql": {
				const body = this.plBlock(s.body)
				if (s.returns === "trigger") {
					return name === s.name && body === s.body ? s : { ...s, name, body }
				}
				const params = mapList(s.params, (p) => this.functionParam(p))
				if (typeof s.returns !== "string") {
					const returns = this.returnsSet(s.returns)
					return name === s.name && params === s.params && body === s.body && returns === s.returns
						? s
						: { ...s, name, params, body, returns }
				}
				return name === s.name && params === s.params && body === s.body
					? s
					: { ...s, name, params, body }
			}
			case "sql": {
				const body = this.expr(s.body)
				if (s.security === "INVOKER") {
					return name === s.name && body === s.body ? s : { ...s, name, body }
				}
				const params = mapList(s.params, (p) => this.functionParam(p))
				return name === s.name && params === s.params && body === s.body
					? s
					: { ...s, name, params, body }
			}
		}
	}

	/** A declared function with its name, its parameters' types, its result's type and the types its body names alone
	 * rebuilt; its body is the application's text, which no rename reaches, and its search_path its own schema's, which
	 * its name carries, and the schemas of the types it names alone. */
	createDeclaredFunction(s: CreateDeclaredFunction): CreateDeclaredFunction {
		const name = this.name(s.name, "function")
		const params = mapList(s.params, (p) => this.functionParam(p))
		const returns = this.declaredReturns(s.returns)
		const namedAlone = mapList(s.namedAlone, this.type)
		return name === s.name &&
			params === s.params &&
			returns === s.returns &&
			namedAlone === s.namedAlone
			? s
			: { ...s, name, params, returns, namedAlone }
	}

	/** A declared function's result: a type, or a set of a row type's values. */
	declaredReturns(r: CreateDeclaredFunction["returns"]): CreateDeclaredFunction["returns"] {
		if ("setOf" in r) {
			const setOf = this.type(r.setOf)
			return setOf === r.setOf ? r : { ...r, setOf }
		}
		return this.type(r)
	}

	createConstant(s: CreateConstant): CreateConstant {
		const name = this.name(s.name, "function")
		const params = mapList(s.params, (p) => this.functionParam(p))
		const returns = this.type(s.returns)
		const body = this.expr(s.body)
		return name === s.name && params === s.params && returns === s.returns && body === s.body
			? s
			: { ...s, name, params, returns, body }
	}

	/** A transition trigger with its table, function and twin renamed. */
	readonly transitionTrigger = (s: CreateTransitionTrigger): CreateTransitionTrigger => {
		const table = this.name(s.table, "relation")
		const fn = this.name(s.function, "function")
		const twin = this.twin(s.twin)
		return table === s.table && fn === s.function && twin === s.twin
			? s
			: { ...s, table, function: fn, twin }
	}

	/** An immutability guard's trigger with its table and function renamed. */
	readonly guardTrigger = (s: CreateImmutableGuardTrigger): CreateImmutableGuardTrigger => {
		const table = this.name(s.table, "relation")
		const fn = this.name(s.function, "function")
		return table === s.table && fn === s.function ? s : { ...s, table, function: fn }
	}

	readonly ddl = (s: Ddl): Ddl => {
		switch (s.kind) {
			case "createSchema":
			case "createRole":
			case "alterRole":
			case "grantRole":
			case "revokeRole":
			case "alterDefaultPrivileges":
				return s
			case "createTable": {
				const table = this.name(s.table, "relation")
				const columns = mapNonEmptyKept(s.columns, (c) => this.columnDef(c))
				const key = this.constraintName(s.table, s.primaryKey.name)
				const primaryKey = key === s.primaryKey.name ? s.primaryKey : { ...s.primaryKey, name: key }
				const secondary = mapList(s.secondary, (c) => this.inlineConstraint(c, s.table))
				return table === s.table &&
					columns === s.columns &&
					primaryKey === s.primaryKey &&
					secondary === s.secondary
					? s
					: { ...s, table, columns, primaryKey, secondary }
			}
			case "alterTable":
				return this.alterTable(s)
			case "rename": {
				if (s.object === "ROLE" || s.object === "SCHEMA") {
					return s
				}
				const space = objectSpace(s.object)
				const name = this.name(s.name, space)
				const to = this.bareName(s.name.schema, s.to, space)
				if (s.object === "FUNCTION") {
					const args = mapList(s.args, (t) => this.type(t))
					return name === s.name && to === s.to && args === s.args ? s : { ...s, name, to, args }
				}
				return name === s.name && to === s.to ? s : { ...s, name, to }
			}
			case "setSchema": {
				const name = this.name(s.name, objectSpace(s.object))
				if (s.object === "FUNCTION") {
					const args = mapList(s.args, (t) => this.type(t))
					return name === s.name && args === s.args ? s : { ...s, name, args }
				}
				return name === s.name ? s : { ...s, name }
			}
			case "replaceConstant": {
				const constant = this.createConstant(s.constant)
				return constant === s.constant ? s : { ...s, constant }
			}
			case "renameColumn":
			case "dropTrigger": {
				const table = this.name(s.table, "relation")
				return table === s.table ? s : { ...s, table }
			}
			case "guardBracket":
			case "swapCaptures":
				switch (s.scope.kind) {
					case "schemas":
						return s
					case "tables": {
						const tables = mapNonEmptyKept(s.scope.tables, (t) => this.name(t, "relation"))
						return tables === s.scope.tables ? s : { ...s, scope: { kind: "tables", tables } }
					}
				}
			case "renameConstraint": {
				const table = this.name(s.table, "relation")
				const from = this.constraintName(s.table, s.from)
				const to = this.constraintName(s.table, s.to)
				return table === s.table && from === s.from && to === s.to ? s : { ...s, table, from, to }
			}
			case "createDomain":
				return this.createDomain(s)
			case "alterDomain":
				return this.alterDomain(s)
			case "dropIndex": {
				const name = this.name(s.name, "relation")
				return name === s.name ? s : { ...s, name }
			}
			case "drop": {
				if (s.object === "ROLE" || s.object === "SCHEMA") {
					return s
				}
				const name = this.name(s.name, objectSpace(s.object))
				return name === s.name ? s : { ...s, name }
			}
			case "dropFunction": {
				const name = this.functionName(s.name)
				return name === s.name ? s : { ...s, name }
			}
			case "createIndex":
				return this.createIndex(s)
			case "createStoredTable": {
				const name = this.name(s.name, "relation")
				const columns = mapNonEmptyKept(s.columns, (c) => this.storedColumn(c))
				const query = this.setQuery(s.query)
				return name === s.name && columns === s.columns && query === s.query
					? s
					: { ...s, name, columns, query }
			}
			case "storedTableShape": {
				const name = this.name(s.name, "relation")
				const columns = mapNonEmptyKept(s.columns, (c) => this.storedColumn(c))
				return name === s.name && columns === s.columns ? s : { ...s, name, columns }
			}
			case "createView": {
				const name = this.name(s.name, "relation")
				const query = this.setQuery(s.query)
				return name === s.name && query === s.query ? s : { ...s, name, query }
			}
			case "createPolicy": {
				const table = this.name(s.table, "relation")
				const admits = s.admits
				switch (admits.kind) {
					case "writes": {
						const filter = this.expr(admits.filter)
						return table === s.table && filter === admits.filter
							? s
							: { ...s, table, admits: { kind: "writes", filter } }
					}
					case "reads":
						return table === s.table ? s : { ...s, table }
				}
			}
			case "dropPolicy":
			case "grantColumns": {
				const table = this.name(s.table, "relation")
				return table === s.table ? s : { ...s, table }
			}
			case "createFunction":
				return this.createFunction(s)
			case "replaceFunction": {
				const replaced = this.createFunction(s.function)
				return replaced === s.function ? s : { ...s, function: replaced }
			}
			case "createDeclaredFunction":
				return this.createDeclaredFunction(s)
			case "handOverFunction": {
				const name = this.functionName(s.name)
				return name === s.name ? s : { ...s, name }
			}
			case "createRowType": {
				const name = this.name(s.name, "type")
				const attributes = mapNonEmptyKept(s.attributes, (a) => this.columnDefinition(a))
				return name === s.name && attributes === s.attributes ? s : { ...s, name, attributes }
			}
			case "alterRowType": {
				const name = this.name(s.name, "type")
				const add = this.columnDefinition(s.add)
				return name === s.name && add === s.add ? s : { ...s, name, add }
			}
			case "revokeLoginGrants":
			case "adoptRole":
			case "endHolders":
				return s
			case "packConstant": {
				const fn = this.name(s.function, "function")
				return fn === s.function ? s : { ...s, function: fn }
			}
			case "createConstant":
				return this.createConstant(s)
			case "stubConstant": {
				const name = this.name(s.name, "function")
				const params = mapList(s.params, (p) => this.functionParam(p))
				const returns = this.type(s.returns)
				return name === s.name && params === s.params && returns === s.returns
					? s
					: { ...s, name, params, returns }
			}
			case "createImmutableGuardTrigger":
				return this.guardTrigger(s)
			case "createConstraintTrigger": {
				const table = this.name(s.table, "relation")
				const fn = this.name(s.function, "function")
				return table === s.table && fn === s.function ? s : { ...s, table, function: fn }
			}
			case "createTransitionTrigger":
				return this.transitionTrigger(s)
			case "repointTrigger": {
				const trigger =
					s.trigger.kind === "createTransitionTrigger"
						? this.transitionTrigger(s.trigger)
						: this.guardTrigger(s.trigger)
				return trigger === s.trigger ? s : { ...s, trigger }
			}
			case "createJudgeMarker":
			case "createSecret": {
				const table = this.name(s.table, "relation")
				return table === s.table ? s : { ...s, table }
			}
			case "createPublication": {
				const tables = mapList(s.tables, (p) => {
					const table = this.name(p.table, "relation")
					return table === p.table ? p : { ...p, table }
				})
				return tables === s.tables ? s : { ...s, tables }
			}
			case "dropPublication":
				return s
			case "alterPublication": {
				if (s.action.kind === "dropTable") {
					const table = this.name(s.action.table, "relation")
					return table === s.action.table ? s : { ...s, action: { ...s.action, table } }
				}
				const published = s.action.table
				const table = this.name(published.table, "relation")
				return table === published.table
					? s
					: { ...s, action: { ...s.action, table: { ...published, table } } }
			}
			case "grant":
			case "revoke": {
				const on = this.grantObjects(s.on)
				return on === s.on ? s : { ...s, on }
			}
			case "createExtension":
				return this.#extension(s)
			case "lockTable": {
				const tables = this.names(s.tables, "relation")
				return tables === s.tables ? s : { ...s, tables }
			}
			case "comment": {
				const on = this.commentTarget(s.on)
				return on === s.on ? s : { ...s, on }
			}
		}
	}

	/** What a COMMENT names, its schema objects through the name hook. */
	readonly commentTarget = (on: CommentTarget): CommentTarget => {
		switch (on.kind) {
			case "SCHEMA":
			case "ROLE":
				return on
			case "TABLE":
			case "VIEW":
			case "INDEX": {
				const name = this.name(on.name, "relation")
				return name === on.name ? on : { ...on, name }
			}
			case "DOMAIN":
			case "TYPE": {
				const name = this.name(on.name, "type")
				return name === on.name ? on : { ...on, name }
			}
			case "COLUMN": {
				const relation = this.name(on.relation, "relation")
				return relation === on.relation ? on : { ...on, relation }
			}
			case "CONSTRAINT": {
				const table = this.name(on.on, "relation")
				const name = this.constraintName(on.on, on.name)
				return table === on.on && name === on.name ? on : { ...on, name, on: table }
			}
			case "TRIGGER":
			case "POLICY": {
				const table = this.name(on.on, "relation")
				return table === on.on ? on : { ...on, on: table }
			}
			case "DOMAIN CONSTRAINT": {
				const domain = this.name(on.domain, "type")
				return domain === on.domain ? on : { ...on, domain }
			}
			case "FUNCTION": {
				const name = this.functionName(on.name)
				return name === on.name ? on : { ...on, name }
			}
		}
	}

	/**
	 * `s` rebuilt by the hooks, as a statement of its own kind and form: every arm rebuilds its input as one of the
	 * input's kind, each part by the hooks' own arm for that part, so a statement of a narrower form (an installation's,
	 * sql/ast.ts ManifestStatement) comes back of that form, which TypeScript's reading of the union arms does not carry.
	 */
	readonly statement = <S extends SqlStatement>(s: S): S => trusted<S>(this.#statement(s))

	readonly #statement = (s: SqlStatement): SqlStatement => {
		if (
			s.kind === "begin" ||
			s.kind === "commit" ||
			s.kind === "rollback" ||
			s.kind === "setConstraintsImmediate"
		) {
			return s
		}
		if (s.kind === "fillStored") {
			const table = this.name(s.table, "relation")
			const query = this.setQuery(s.query)
			return table === s.table && query === s.query ? s : { ...s, table, query }
		}
		if (
			s.kind === "select" ||
			s.kind === "insert" ||
			s.kind === "update" ||
			s.kind === "delete" ||
			s.kind === "merge"
		) {
			return this.dml(s)
		}
		return this.ddl(s)
	}
}

export const transformExpr = (e: Expr, hooks: AstHooks): Expr => new Transform(hooks).expr(e)

/**
 * `query` with each core's conditions, its WHERE and every on or left join's ON, rewritten by `rewrite`, which reads a
 * condition beside its core's whole FROM: the one walk of a query's conditions, which sql/suffix.ts (seekingSuffixes)
 * rewrites through, at any depth of each condition. A core whose conditions `rewrite` keeps is the core itself.
 */
export const conditionsRewritten = (
	query: Select,
	rewrite: (condition: Expr, from: ReadonlyArray<FromItem>) => Expr
): Select =>
	new Transform({
		...identityHooks,
		core: (core) => {
			const where = mapList(core.where, (e) => rewrite(e, core.from))
			const from = core.from.map((item): FromItem => {
				if (item.kind !== "joins") {
					return item
				}
				const steps = mapNonEmpty(item.steps, (s): JoinStep => {
					switch (s.kind) {
						case "on":
						case "left": {
							const on = rewrite(s.on, core.from)
							return on === s.on ? s : { ...s, on }
						}
						case "cross":
							return s
					}
				})
				return steps.every((s, i) => s === item.steps[i]) ? item : { ...item, steps }
			})
			return where === core.where && from.every((item, i) => item === core.from[i])
				? core
				: { ...core, where, from }
		}
	}).setQuery(query)

/**
 * The hooks that name each column of an expression's own row as `rename` names it: a column its reference names
 * without a relation, which is the row's, as every CHECK, index key and predicate, generated column and fill
 * expression over one table's row names it. Nothing else is touched.
 */
export const ownColumnHooks = (rename: (column: string) => string): AstHooks => ({
	...identityHooks,
	expr: (x) => {
		if (x.kind !== "column" || x.table !== undefined) {
			return x
		}
		const column = rename(x.column)
		return column === x.column ? x : { ...x, column }
	}
})

/** The columns of its own row an expression reads (ownColumnHooks), each once, in the order it first reads them. */
export const ownColumns = (e: Expr): ReadonlyArray<string> => {
	const out = new Set<string>()
	transformExpr(
		e,
		ownColumnHooks((column) => {
			out.add(column)
			return column
		})
	)
	return [...out]
}

/** The columns of its own row a column's generation reads: a stored one's expression's, a partial one's selection's
 * and expression's; none of a column its caller writes or its default draws. */
export const generationColumns = (g: ColumnGeneration): ReadonlyArray<string> => {
	switch (g.kind) {
		case "stored":
			return ownColumns(g.expr)
		case "partial":
			return [...new Set([...ownColumns(g.when), ...ownColumns(g.expr)])]
		case "plain":
			return []
	}
}
export const transformSelect = (s: Select, hooks: AstHooks): Select =>
	new Transform(hooks).setQuery(s)
/** A query whose rows may repeat, rebuilt by `hooks`: a law's check over every row, whose rows are the judge's. */
export const transformQuery = (s: OperandSelect, hooks: AstHooks): OperandSelect =>
	new Transform(hooks).select(s)
export const transformCreateIndex = (s: CreateIndex, hooks: AstHooks): CreateIndex =>
	new Transform(hooks).createIndex(s)

export const transformStatement = <S extends SqlStatement>(s: S, hooks: AstHooks): S =>
	new Transform(hooks).statement(s)

/**
 * A placeholder as a statement's text reads it: its number, and `read`, an expression reading it at the type the text
 * casts it to, so a reading placed anywhere else in the statement keeps it a slot the text uses at that type: a value's
 * `$n` itself; a relation input's array as its unnest reads it, `$n::<its domain's array>::<its column's array>` where
 * its check is a domain's, `$n::<its column's array>` where it is the base's (sql/print.ts printArrayColumn); an input
 * of no column's count, `$n::bigint` (sql/print.ts printArrays).
 */
export interface PlaceholderReading {
	readonly number: number
	readonly read: Expr
}

/**
 * The type of an array of a relation input column's values (sql/print.ts arrayOf): the column's type made an array,
 * unless it is one; a relation input holds no bit(n) column, whose arrays grizzle never names (sql/build.ts arrayOf).
 */
const arrayType = (type: TypeRef): TypeRef =>
	type.array ? type : defined(arrayOf(type), "a relation input's column of a type with an array")

/** The reading of a relation input's array, as its unnest reads it (PlaceholderReading). */
const arrayReading = ({ definition, array, check }: ArrayColumn): Expr => {
	const column = arrayType(definition.type)
	return check.kind === "domain"
		? {
				kind: "cast",
				expr: { kind: "param", slot: array, type: arrayType(check.domain) },
				type: column
			}
		: { kind: "param", slot: array, type: column }
}

/**
 * The hooks that note each placeholder a walk meets (PlaceholderReading): a value's `$n`, and a relation input's array
 * or count, a FROM source of arrays. Every hook returns the node it sees, so nothing is rebuilt. The one reading of
 * where a statement's placeholders stand (statementParams, holdsPlaceholder, placeholderReadings).
 */
const placeholderHooks = (note: (p: PlaceholderReading) => void): AstHooks => ({
	...identityHooks,
	expr: (e) => {
		if (e.kind === "param") {
			note({ number: e.slot.number, read: e })
		}
		return e
	},
	fromSource: (source) => {
		if (source.kind === "arrays") {
			const arrays = source.source
			switch (arrays.kind) {
				case "count":
					note({
						number: arrays.count.number,
						read: { kind: "param", slot: arrays.count, type: types.bigint }
					})
					break
				case "columns":
				case "input":
					for (const c of (arrays.kind === "input" ? boundArraysOf(arrays.arrays) : arrays)
						.columns) {
						note({ number: c.array.number, read: arrayReading(c) })
					}
					break
				case "carried":
				case "setting":
					break
			}
		}
		return source
	}
})

/**
 * Each placeholder a query reads, at any depth, a relation input's arrays among them, once, at its first reading in the
 * walk's order (placeholderHooks): what a condition the binding reads as a constant reads beside it, `true` or `false`,
 * so each stays a slot the text uses (sql/bind.ts foldedText), and whether an arm proven empty may leave the text
 * (sql/bind.ts unplanned).
 */
export const placeholderReadings = (q: OperandSelect): ReadonlyArray<PlaceholderReading> => {
	const out: Array<PlaceholderReading> = []
	const seen = new Set<number>()
	new Transform(
		placeholderHooks((p) => {
			if (!seen.has(p.number)) {
				seen.add(p.number)
				out.push(p)
			}
		})
	).select(q)
	return out
}

/**
 * The walk of the placeholders a statement binds (placeholderHooks): a function's or a constant's body, whose
 * placeholders are its arguments, which a call supplies and a Bind of its CREATE never does, is not entered.
 */
class BoundPlaceholders extends Transform {
	override createFunction(s: CreateFunction): CreateFunction {
		return s
	}

	override createConstant(s: CreateConstant): CreateConstant {
		return s
	}
}

/**
 * The parameters a statement binds: its highest placeholder, a value's `$n` or a relation input's array or count, 0 for
 * none, which is the count PostgreSQL gives the statement and a Bind message must supply (BoundPlaceholders).
 */
export const statementParams = (statement: SqlStatement): number => {
	let highest = 0
	new BoundPlaceholders(
		placeholderHooks((p) => {
			highest = Math.max(highest, p.number)
		})
	).statement(statement)
	return highest
}

/** The parameters an expression binds: its highest placeholder, inside a sub-query of it too, 0 for none (statementParams). */
export const exprParams = (e: Expr): number => {
	let highest = 0
	new Transform(
		placeholderHooks((p) => {
			highest = Math.max(highest, p.number)
		})
	).expr(e)
	return highest
}

/**
 * The walk of holdsPlaceholder (placeholderHooks): once it has met a placeholder it enters the children of no further
 * expression, no further query and no further core, a set operation's arm among them, so of what follows the first
 * placeholder it reads the kinds of the nodes beside its way back up and nothing below them.
 */
class FirstPlaceholder extends Transform {
	readonly #found: { holds: boolean }

	constructor(found: { holds: boolean }) {
		super(
			placeholderHooks(() => {
				found.holds = true
			})
		)
		this.#found = found
	}

	override exprChildren(e: Expr): Expr {
		return this.#found.holds ? e : super.exprChildren(e)
	}

	override selectChildren(s: OperandSelect): OperandSelect {
		return this.#found.holds ? s : super.selectChildren(s)
	}

	override coreChildren(c: SelectCore): SelectCore {
		return this.#found.holds ? c : super.coreChildren(c)
	}
}

/**
 * Whether an expression holds a placeholder anywhere (placeholderHooks), inside a sub-query of it too: the walk stops
 * at the first it meets (FirstPlaceholder).
 */
export const holdsPlaceholder = (e: Expr): boolean => {
	const found = { holds: false }
	new FirstPlaceholder(found).expr(e)
	return found.holds
}

/** A list of statements, rebuilt statement by statement: the same list when no statement changed. */
export const transformStatements = <S extends SqlStatement>(
	list: ReadonlyArray<S>,
	hooks: AstHooks
): ReadonlyArray<S> => mapList(list, new Transform(hooks).statement<S>)

/**
 * visitSelect reaches every expression, FROM item, WITH clause and set operation of a query, outermost first, data-modifying
 * CTE bodies included. Within a node it descends into the children in the order the node's constructors state its fields
 * (sql/build.ts, sql/ast.ts), which is the order its SQL prints them in, whatever order a node built elsewhere holds its
 * keys in: a visit that keeps what it meets in order (sql/bind.ts exprFacts's columns) keeps one order for one statement
 * however a pass rebuilt it. Every hook is stated: a visit spreads inertVisitor and states the hooks it uses.
 */
interface AstVisitor {
	readonly expr: (e: Expr) => void
	readonly fromItem: (item: FromItem) => void
	readonly with: (w: WithClause) => void
	readonly setOp: (body: SetOperation) => void
}

const ignore = (): void => undefined

/** Every hook does nothing. */
export const inertVisitor: AstVisitor = {
	expr: ignore,
	fromItem: ignore,
	with: ignore,
	setOp: ignore
}

/**
 * Whether a walk enters the queries an expression holds (`enter`), or stays at the expression's own query level
 * (`level`), as PostgreSQL's level of a Var or an Aggref counts it: a sub-link's query is a level of its own.
 */
type Reach = "enter" | "level"

/**
 * The walk visitSelect makes: each method visits its node's children in the order the node's constructors state its
 * fields (sql/build.ts, sql/ast.ts), whatever order a node built elsewhere holds its keys in.
 */
class Visit {
	readonly #v: AstVisitor
	readonly #reach: Reach
	constructor(v: AstVisitor, reach: Reach) {
		this.#v = v
		this.#reach = reach
	}

	/** A sub-link's query, entered unless the walk stays at its own level. */
	#subquery(q: OperandSelect): void {
		if (this.#reach === "enter") {
			this.select(q)
		}
	}

	select(s: OperandSelect): undefined {
		this.#with(s.with)
		this.body(s.body)
		this.orderItems(s.orderBy)
		this.#rowCount(s.limit)
		this.#rowCount(s.offset)
	}

	/** A LIMIT's or an OFFSET's count, none for LIMIT ALL or no OFFSET. */
	#rowCount(c: Limit | Offset): undefined {
		if (c.kind === "count") {
			this.expr(c.count)
		}
	}

	/** A statement's WITH, each of its CTEs. */
	#with(w: With): undefined {
		if (w.kind === "none") {
			return
		}
		this.#v.with(w)
		for (const c of w.ctes) {
			this.cteBody(c.query)
		}
	}

	cteBody(b: CteBody): undefined {
		return b.kind === "select" ? this.select(b) : this.modified(b)
	}

	modified(s: Insert | Update | Delete | Merge): undefined {
		switch (s.kind) {
			case "insert":
				return this.insert(s)
			case "update":
				return this.update(s)
			case "delete":
				return this.delete(s)
			case "merge":
				return this.merge(s)
		}
	}

	body(b: OperandBody): undefined {
		switch (b.kind) {
			case "core": {
				this.core(b)
				return
			}
			case "setOp":
				this.#v.setOp(b)
				for (const arm of b.arms) {
					this.body(arm)
				}
				return
			case "select": {
				this.select(b)
				return
			}
		}
	}

	core(c: SelectCore): undefined {
		if (typeof c.distinct !== "boolean") {
			this.exprs(c.distinct.on)
		}
		this.targets(c.targets)
		this.fromItems(c.from)
		this.exprs(c.where)
		for (const a of c.among) {
			for (const column of a.columns) {
				this.expr(column.expr)
			}
			this.#amongRows(a)
		}
		this.exprs(c.groupBy)
		this.exprs(c.having)
	}

	/**
	 * A membership's rows (sql/ast.ts Among), entered as a sub-link's query is, unless the walk stays at its own level:
	 * each column's key, its FROM and its WHERE, in the order their query states them (sql/build.ts amongRows).
	 */
	#amongRows(a: Among): void {
		if (this.#reach === "level") {
			return
		}
		for (const column of a.columns) {
			this.expr(column.key)
		}
		this.fromItems(a.from)
		this.exprs(a.where)
	}

	orderItems(items: ReadonlyArray<OrderItem>): undefined {
		for (const o of items) {
			this.expr(o.expr)
		}
	}

	fromItem(item: FromItem): undefined {
		this.#v.fromItem(item)
		switch (item.kind) {
			case "table":
			case "view":
			case "cte":
			case "enclosing":
			case "transition":
			case "context":
				return
			case "read": {
				const access = item.access
				switch (access.kind) {
					case "whole":
					case "nearest":
						return
					case "seek":
					case "ordered":
						this.#bound(access.bound)
						return
					case "row":
						this.exprs(access.values)
						return
					case "range":
						this.#bound(access.bound)
						this.exprs(access.conditions)
						return
					case "allen":
					case "network":
						this.#bound(access.bound)
						this.expr(access.condition)
						return
					case "search":
						this.expr(access.condition)
						return
					case "tid":
						this.expr(access.at)
						return
				}
			}
			case "arrays": {
				const source = item.source
				if (source.kind === "carried") {
					for (const c of source.columns) {
						this.expr(c.array)
					}
				}
				return
			}
			case "probe": {
				for (const c of item.by.columns) {
					this.expr(c.value)
				}
				this.exprs(item.filter)
				return
			}
			case "derived": {
				this.select(item.query)
				return
			}
			case "function": {
				this.expr(item.call)
				return
			}
			case "values": {
				for (const row of item.rows) {
					this.exprs(row)
				}
				return
			}
			case "joins": {
				this.fromItem(item.first)
				for (const step of item.steps) {
					this.fromItem(step.source)
					if (step.kind !== "cross") {
						this.expr(step.on)
					}
				}
				return
			}
		}
	}

	/** Each binding's condition of a level's access, in order. */
	#bound(bound: ReadonlyArray<SeekBinding>): undefined {
		for (const b of bound) {
			this.expr(b.condition)
		}
	}

	exprs(list: ReadonlyArray<Expr>): undefined {
		for (const e of list) {
			this.expr(e)
		}
	}

	/** A CASE's whens, each when and its result. */
	#whens(whens: ReadonlyArray<{ readonly when: Expr; readonly result: Expr }>): undefined {
		for (const w of whens) {
			this.expr(w.when)
			this.expr(w.result)
		}
	}

	/** An expression a node may hold, none where it is undefined. */
	#maybe(e: Expr | undefined): undefined {
		if (e !== undefined) {
			this.expr(e)
		}
	}

	expr(e: Expr): undefined {
		this.#v.expr(e)
		switch (e.kind) {
			case "cast":
			case "access":
			case "collate":
			case "negate":
			case "not":
			case "isNotNull":
			case "isTrue":
			case "complement":
			case "lowerAscii": {
				this.expr(e.expr)
				return
			}
			case "nullif": {
				this.expr(e.expr)
				this.expr(e.absent)
				return
			}
			case "subscript": {
				this.expr(e.array)
				this.expr(e.index)
				return
			}
			case "attribute": {
				this.expr(e.record)
				return
			}
			case "binary": {
				this.expr(e.left)
				this.expr(e.right)
				return
			}
			case "equalsAny": {
				this.expr(e.expr)
				this.expr(e.array)
				return
			}
			case "among": {
				this.expr(e.among.columns[0].expr)
				this.#amongRows(e.among)
				return
			}
			case "and":
			case "or":
			case "greatest":
			case "least":
			case "coalesce": {
				this.exprs(e.args)
				return
			}
			case "between": {
				this.expr(e.expr)
				this.expr(e.low)
				this.expr(e.high)
				return
			}
			case "inList": {
				this.expr(e.expr)
				this.exprs(e.list)
				return
			}
			case "exists":
			case "subquery":
			case "array": {
				this.#subquery(e.query)
				return
			}
			case "rowCompare":
			case "imageDiffers": {
				for (const [left, right] of e.pairs) {
					this.expr(left)
					this.expr(right)
				}
				return
			}
			case "composite": {
				this.exprs(presentItems(e.items))
				return
			}
			case "rowJson": {
				this.exprs(e.items)
				return
			}
			case "case": {
				this.#whens(e.whens)
				this.expr(e.else)
				return
			}
			case "simpleCase": {
				this.expr(e.operand)
				this.#whens(e.whens)
				this.expr(e.else)
				return
			}
			case "exhaustiveCase": {
				this.expr(e.operand)
				this.#whens(e.whens)
				return
			}
			case "call": {
				this.call(e)
				return
			}
			case "clock": {
				const instant = e.instant
				switch (instant.kind) {
					case "transaction":
						return
					case "moved":
						this.expr(instant.at)
						return
				}
			}
			case "column":
			case "excluded":
			case "returning":
			case "param":
			case "literal":
			case "domainValue":
			case "user":
			case "plVar":
			case "plSpecial":
			case "field":
			case "regclass":
				return
		}
	}

	call(c: FunctionCall): undefined {
		this.exprs(c.args)
		if (c.star) {
			this.#maybe(c.filter)
		} else {
			this.orderItems(c.orderBy)
			this.orderItems(c.withinGroup)
		}
		if (c.over !== undefined) {
			this.exprs(c.over.partitionBy)
			this.orderItems(c.over.orderBy)
		}
	}

	targets(list: ReadonlyArray<Target>): undefined {
		for (const t of list) {
			this.expr(t.expr)
		}
	}

	assignments(list: ReadonlyArray<Assignment>): undefined {
		for (const a of list) {
			this.expr(a.value)
		}
	}

	fromItems(list: ReadonlyArray<FromItem>): undefined {
		for (const i of list) {
			this.fromItem(i)
		}
	}

	conflictAction(a: ConflictAction): undefined {
		switch (a.kind) {
			case "doNothing":
				return
			case "doSelect":
			case "doSelectForNoKeyUpdate": {
				this.exprs(a.where)
				return
			}
			case "doUpdate": {
				this.assignments(a.set)
				this.exprs(a.where)
				return
			}
		}
	}

	insert(i: Insert): undefined {
		this.#with(i.with)
		const source = i.source
		if (source.kind === "query") {
			this.select(source.query)
		} else {
			for (const row of source.rows) {
				this.exprs(row)
			}
		}
		if (i.onConflict.kind !== "none") {
			this.conflictAction(i.onConflict.action)
		}
		this.targets(i.returning)
	}

	update(u: Update): undefined {
		this.#with(u.with)
		this.assignments(u.set)
		this.fromItems(u.from)
		this.exprs(u.where)
		this.targets(u.returning)
	}

	delete(d: Delete): undefined {
		this.#with(d.with)
		this.fromItems(d.using)
		this.exprs(d.where)
		this.targets(d.returning)
	}

	merge(m: Merge): undefined {
		this.#with(m.with)
		this.fromItem(m.using)
		this.expr(m.on)
		for (const w of m.whens) {
			this.exprs(w.condition)
			const action = w.action
			switch (action.kind) {
				case "update":
					this.assignments(action.set)
					break
				case "insert":
					this.assignments(action.row)
					break
				case "insertDefault":
				case "delete":
				case "doNothing":
					break
			}
		}
		this.targets(m.returning)
	}
}

/** Every expression, FROM item, WITH clause and set operation of a query, outermost first. */
export const visitSelect = (query: OperandSelect, visitor: AstVisitor): undefined => {
	new Visit(visitor, "enter").select(query)
}

/** Every expression, FROM item, WITH clause and set operation of a data-modifying statement, outermost first. */
export const visitDml = (
	statement: Exclude<Dml, { readonly kind: "select" }>,
	visitor: AstVisitor
): undefined => {
	new Visit(visitor, "enter").modified(statement)
}

/** Every expression, FROM item, WITH clause and set operation of an expression, the queries it holds among them, outermost first. */
export const visitExpr = (e: Expr, visitor: AstVisitor): undefined => {
	new Visit(visitor, "enter").expr(e)
}

/**
 * Every expression of an expression at its own query level, outermost first: a sub-link's query is a level of its own,
 * never entered, so a call over rows found is an aggregate or window call of this level, as PostgreSQL's hasAggs,
 * hasWindowFuncs and hasTargetSRFs count them (sql/pull-up.ts simple).
 */
export const visitLevelExpr = (e: Expr, visit: (e: Expr) => void): undefined => {
	new Visit({ ...inertVisitor, expr: visit }, "level").expr(e)
}

/**
 * Whether a core counts its rows by its targets, one row whatever its FROM holds: an aggregate at its own level
 * (visitLevelExpr), however deep in a target, `coalesce(count(*), 0)` among them, or a HAVING, under no GROUP BY, as
 * PostgreSQL's hasAggs counts them.
 */
export const aggregatesAll = (core: SelectCore): boolean => {
	if (core.groupBy.length > 0) {
		return false
	}
	if (core.having.length > 0) {
		return true
	}
	let found = false
	for (const t of core.targets) {
		visitLevelExpr(t.expr, (x) => {
			found ||= overRowsOf(x) === "aggregate"
		})
	}
	return found
}

/** Whether an expression holds a VOLATILE call at any level, sub-links' included (contain_volatile_functions). */
export const holdsVolatile = (e: Expr): boolean => {
	let holds = false
	visitExpr(e, {
		...inertVisitor,
		expr: (x) => {
			holds ||= isVolatileCall(x)
		}
	})
	return holds
}

/** Whether a query calls a VOLATILE function anywhere, its sub-queries' calls included (contain_volatile_functions). */
export const callsVolatile = (query: OperandSelect): boolean => {
	let volatile = false
	visitSelect(query, {
		...inertVisitor,
		expr: (e) => {
			volatile ||= isVolatileCall(e)
		},
		fromItem: (item) => {
			volatile ||= item.kind === "context"
		}
	})
	return volatile
}
