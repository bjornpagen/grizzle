import { postorder } from "@bjornpagen/grizzle-text/base/graph"
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import { clockInstant } from "#compiler/check/clock.ts"
import { nominal } from "#compiler/core/brand.ts"
import { refuseWith } from "#compiler/core/canonical.ts"
import type { ApproximateGap, LoweringFault, LoweringGap } from "#compiler/core/causes.ts"
import { type BorrowLock, type LockFact, sameLock } from "#compiler/core/certificate.ts"
import type { ClockUnit } from "#compiler/core/clock.ts"
import type { FieldName } from "#compiler/core/field-name.ts"
import type { ParamPlace } from "#compiler/core/identity.ts"
import type { NodeId, ParamId, StoredRelationName } from "#compiler/core/ids.ts"
import { Lazy } from "#compiler/core/lazy.ts"
import type { TypeRef } from "#compiler/core/literal.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import { TextsMap } from "#compiler/core/text.ts"
import { type FactColumn, factSet, operatorSchemaOf, typedEq } from "#compiler/ir/compare.ts"
import { DagTemplates } from "#compiler/ir/dag-digest.ts"
import { type NodeScope, nodeScopes, type OuterRefs } from "#compiler/ir/dag.ts"
import { deliversEveryRowRead } from "#compiler/ir/delivered.ts"
import { exprClosure, type ScalarExpr } from "#compiler/ir/expr.ts"
import type { Fold } from "#compiler/ir/fold.ts"
import type { Narrowing } from "#compiler/ir/narrowing.ts"
import {
	baseTypeRef as physicalBaseType,
	type PhysicalNames,
	qualifiedType
} from "#compiler/ir/physical.ts"
import { type FilledRows, filledRowsKey, type ScalarParamDecl } from "#compiler/ir/products.ts"
import {
	edgesOf,
	exprsOf,
	type Heading,
	type HeadingColumn,
	inputsOf,
	type NodeOf,
	type RelKind,
	type RelNode,
	regionVarClasses,
	type TakeBound,
	unionArms,
	type ValidDag
} from "#compiler/ir/rel.ts"
import { regexOf, type RegexRef, type ScalarType } from "#compiler/ir/scalar.ts"
import type { StratumAt } from "#compiler/ir/stratum.ts"
import { EvaluationKeys } from "#compiler/lower/conservative/call/keys.ts"
import { DagIndex } from "#compiler/lower/conservative/dag-index.ts"
import { FieldNumbers } from "#compiler/lower/conservative/expr/share.ts"
import type {
	ArrayPart,
	ArraySlot,
	BoundCarrier,
	ConservativeOptions,
	ConservativeParamSlot,
	DeclaredParamSlot,
	MemberParamSlot,
	NestedRowsParamSlot,
	OwnParamSlot,
	LockParamSlot,
	ReserveParamSlot,
	RelationColumn,
	PatternParamSlot,
	SeekParamSlot,
	RelationParamSlot,
	ScalarParamSlot
} from "#compiler/lower/conservative/types.ts"
import {
	copyClassesOf,
	heldAtLeftKeys,
	restrictedByValues,
	semiJoinDriven
} from "#compiler/lower/optimize/cte-policy/index.ts"
import { inPartition } from "#compiler/lower/shapes/take/partition.ts"
import { columnType, namedColumn } from "#compiler/runtime/lower/columns.ts"
import { namesOrUnit } from "#compiler/runtime/lower/tree.ts"
import { hasCapability } from "#compiler/scalar/registry.ts"
import {
	type Among,
	type ArrayCheck,
	type ArraysSource,
	type ClockInstant,
	type ClockOf,
	type Cte,
	type Expr,
	type FromItem,
	type FromSource,
	type LateralReads,
	type DerivedTable,
	type Lateral,
	type LateralHolds,
	levelWiths,
	type WithClause,
	type OperandSelect,
	type Select,
	type SelectCore,
	type SetCore,
	type CorrelatedScope,
	type Target,
	transactionInstant,
	ctesBefore,
	type With
} from "#compiler/sql/ast.ts"
import type { SeekMint } from "#compiler/sql/bind.ts"
import {
	amongInside as amongOf,
	type BuiltLateral,
	correlatedQuery,
	baseCheck,
	col,
	columnDefinition,
	core,
	cteRead,
	cteRefAs,
	type DefinedCte,
	definedCte,
	derived,
	lateralDerived,
	distinctCore,
	keyedRead,
	lit,
	operandSelect,
	operandUnionAll,
	positionalValue,
	provedSelect,
	readsSet,
	rewrittenLateral,
	sameTypeRef,
	select,
	setBodyOf,
	setOp,
	slotParam,
	target,
	types,
	unitTargets
} from "#compiler/sql/build.ts"
import { withAmong } from "#compiler/sql/identity.ts"
import {
	freshNames,
	internal,
	namedQuery,
	type NameOrigin,
	NameSupply,
	type NameSupplyStart
} from "#compiler/sql/naming.ts"
import { fenced } from "#compiler/sql/pull-up.ts"
import { inertVisitor, visitSelect } from "#compiler/sql/transform.ts"

/** The SQL expressions of one node's columns, by heading name. */
export type ColumnMap = ReadonlyMap<string, Expr>

/**
 * What a query is lowered in scope of: the nodes in scope and their columns, and the nodes it reads at some of their
 * columns' values alone (`restrictedEnv`), each with its equalities, every value an expression over what is in scope.
 * A restriction is scoped as a column is: it holds wherever this scope is extended (`extendEnv`), a LATERAL source's
 * or an existence test's, and nowhere a query is lowered in a scope of its own, a CTE's body at the WITH it stands in
 * (lowered in its definition's scope: the statement's, `emptyEnv`, or its holder's), a root's or an attachment's child
 * (`envOf`), so no value is read where its row is not in scope.
 */
export interface Env {
	readonly columns: ReadonlyMap<NodeId, ColumnMap>
	readonly restricted: ReadonlyMap<RelNode, ColumnEqualities>
	/**
	 * The restricted nodes a row site's root reads at several reads, each held once (`heldEnv`): a CTE of the table the
	 * root's query leads its WITH with, defined at its first read, which every read of it reads (`restrictedRead`).
	 */
	readonly held: ReadonlyMap<RelNode, Held>
	/**
	 * What the read this scope lowers a node for keeps of the node's rows (Kept): none in a scope of its own (`emptyEnv`,
	 * `envOf`), and none for a body several reads read (`sharedEnv`).
	 */
	readonly kept: Kept | undefined
}

/**
 * The rows one read of a node keeps (Env `kept`): `node`, and the conjuncts its reader, a filter, keeps them at
 * (lower/conservative/filter), so a lowering of the node for that read alone may state of its rows whatever holds on
 * every row the read keeps (lower/shapes/region impliedBounds, readerFixed). It is the read's own, never its node's: a
 * body every read of a node reads, a CTE of a class of copies or a node held once for several reads, is lowered where
 * no read's is (`sharedEnv`), since what one read keeps another may not. Two rules' regions of one class of copies
 * (cte-policy copyClasses), each under a filter of its own, read one CTE, whose body the first lowered at its filter's
 * `field1 > 1` (an empty rule's): the second rule's `field1 > -1` read no row of its fact, its count none where the
 * reference counted one (the public oracle's interior count, 2026-12-08), when the reader was asked of the DAG.
 */
export interface Kept {
	readonly node: RelNode
	readonly conjuncts: ReadonlyArray<ScalarExpr>
}

/**
 * A node a row site's root holds once (Env `held`): the table its CTE stands in, and the relations in scope where the
 * root's WITH stands (`inScope`), the only ones a restriction its body takes may read (`restrictedEnv`).
 */
interface Held {
	readonly table: CteTable<RelNode>
	readonly inScope: ReadonlySet<string>
}

/** The relations an expression reads through its column references, at any depth. */
const relationsRead = (e: Expr): ReadonlySet<string> => {
	const out = new Set<string>()
	visitSelect(operandSelect(core([target(e)], [], [])), {
		...inertVisitor,
		expr: (x) => {
			if (x.kind === "column" && x.table !== undefined) {
				out.add(x.table)
			}
		}
	})
	return out
}

/** The relations a scope's columns are read from: those in scope where it stands. */
const relationsInScope = (env: Env): ReadonlySet<string> =>
	new Set(
		[...env.columns.values()].flatMap((columns) =>
			[...columns.values()].flatMap((e) => [...relationsRead(e)])
		)
	)

export const emptyEnv: Env = {
	columns: new Map(),
	restricted: new Map(),
	held: new Map(),
	kept: undefined
}

/** `env` lowering `node` for a read that keeps its rows at `conjuncts` alone (Env `kept`). */
export const keptEnv = (env: Env, node: RelNode, conjuncts: ReadonlyArray<ScalarExpr>): Env => ({
	...env,
	kept: { node, conjuncts }
})

/** The conjuncts the read `env` lowers `node` for keeps its rows at (Env `kept`); none for another node's read. */
export const keptOf = (env: Env, node: RelNode): ReadonlyArray<ScalarExpr> =>
	env.kept?.node === node ? env.kept.conjuncts : []

/** `env` for a body lowered once that several reads read: no one read's kept rows (Env `kept`). */
export const sharedEnv = (env: Env): Env =>
	env.kept === undefined ? env : { ...env, kept: undefined }

/**
 * Whether a node restricted in a scope (`restrictedEnv`) restricts its own rows inside: a union, each arm at the values
 * (lower/shapes/union keyedUnion), a fold, its keys below its aggregate (lower/shapes/aggregate keyedGroup), where a
 * restriction over either reaches no arm and no group, a region, at the occurrence its chain leads with
 * (lower/shapes/region keyedChain), whose order a restriction over it would leave to PostgreSQL's estimates, and an
 * existence test held at its left side's keys (cte-policy heldAtLeftKeys), its left side at the values inside the CTE
 * that holds it (semi-join/exists.ts atLeftKeys), a fence a restriction over the test would stop at, its left side read
 * whole and its right side at every key of it.
 */
export const restrictsInside = (node: RelNode): boolean =>
	node.kind === "Union" ||
	node.kind === "Group" ||
	node.kind === "MatchRegion" ||
	heldAtLeftKeys(node)

/**
 * Whether a root holds a restriction of its rows at `equalities` itself (`restrictsInside`): a union and a region at
 * any, a fold only where each is one of its grouping keys, a value of an aggregate no restriction below its grouping
 * reaches (lower/shapes/aggregate keyedGroup), which a fold's reader then keeps where the fold delivers it.
 */
export const holdsInside = (node: RelNode, equalities: ColumnEqualities): boolean =>
	restrictsInside(node) &&
	(node.kind !== "Group" || equalities.every((e) => node.keys.includes(e.column)))

/**
 * The entries of `restriction`, a reader's restriction of `node`'s rows in `env`, that `node` or a node under it holds
 * already where `env` lowers it: each the restriction walk placed there as it stands (`restrictedEnv`; share/keys.ts
 * restrictionWalk carries an entry's one value to the column each node names it by), on a node whose lowering keeps it
 * (LowerContext keptAt) or holds it inside (`restrictsInside`), reached through inputs whose rows hold `node`'s
 * (`heldThrough`). The reader states the rest alone, so each entry is stated once, by the lowest node it reaches that
 * keeps it: a fold or a union over a node that holds the values, a fenced node over a region that does, and a read
 * per row whose right side holds the left row's values inside restate none of them (the per-row existence probe's
 * pairs stood three times in one fence, its holder's, its fence's and its condition's).
 */
export const heldUnder = (
	env: Env,
	node: RelNode,
	restriction: ColumnEqualities
): ColumnEqualities => restriction.filter((e) => holdsEntry(env, node, e.column, e.value))

/** The entries of `restriction`, `node`'s own in `env`, a node under it holds already (`heldUnder`). */
const heldBelow = (env: Env, node: RelNode, restriction: ColumnEqualities): ColumnEqualities =>
	restriction.filter((e) =>
		heldThrough(node, e.column).some((i) => holdsEntry(env, i.input, i.column, e.value))
	)

/** Whether `node`, or a node under it through inputs whose rows hold its own, holds `column` at `value` in `env`. */
const holdsEntry = (env: Env, node: RelNode, column: FieldName, value: ColumnValue): boolean => {
	const placed = env.restricted.get(node)
	return (
		placed !== undefined &&
		(placed.some((p) => p.column === column && p.value === value) ||
			heldThrough(node, column).some((i) => holdsEntry(env, i.input, i.column, value)))
	)
}

/**
 * The inputs of `node` whose rows hold its own at `column`, each with the column it has there, whose lowering reads
 * the input in `node`'s own scope (LowerContext source), so what the input holds there `node` holds: a filter's and a
 * step's input by the same name, an existence test's left side at its every column but a mark, which it reads so (semi-join/exists.ts existenceTest),
 * a take's at a column of its partition alone (take/partition.ts inPartition), and a projection's at a column it reads
 * as it stands. None else: a semi-join's left side is read again at its own walk where its right side drives it
 * (cte-policy semiJoinDriven, lower/shapes/semi-join drivenSemiJoin), which restricts it in a scope of its own, as an
 * attachment's parent, a set operation's arms and a region's sources are each read in their lowering's own scopes.
 */
const heldThrough = (
	node: RelNode,
	column: FieldName
): ReadonlyArray<{ readonly input: RelNode; readonly column: FieldName }> => {
	if (node.kind === "Filter" || node.kind === "Step") {
		return [{ input: node.input, column }]
	}
	if (
		node.kind === "AntiJoin" ||
		(node.kind === "MarkJoin" && column !== node.mark) ||
		(node.kind === "SemiJoin" && semiJoinDriven(node) === undefined)
	) {
		return [{ input: node.left, column }]
	}
	if (node.kind === "Take") {
		return inPartition(node, column) ? [{ input: node.input, column }] : []
	}
	if (node.kind === "ProjectSet") {
		const x = node.out.find((o) => o.name === column)?.expr
		return x?.kind === "column" && x.column.node === node.input.id
			? [{ input: node.input, column: x.column.name }]
			: []
	}
	return []
}

/**
 * The inputs of `node` a restriction of its rows at `column` holds in, each with the column it has there, as a
 * restriction is carried into a fenced read (`heldInside`): those whose rows hold `node`'s own (`heldThrough`); a
 * region's sources but a base relation's, each at every column an occurrence binds to a variable of the class of the
 * variable `column` names, the region's every row at the value only where each of those columns is; a union's arms
 * that carry the column; and a fold's input at a column of its keys, each group's rows at its key's value.
 */
const carriedThrough = (
	node: RelNode,
	column: FieldName
): ReadonlyArray<{ readonly input: RelNode; readonly column: FieldName }> => {
	if (node.kind === "MatchRegion") {
		const classOf = regionVarClasses(node)
		const v = node.vars.find((x) => x.name === column)
		return v === undefined
			? []
			: node.occurrences.flatMap((o) =>
					o.source.kind === "Base"
						? []
						: o.bindings.flatMap((b) =>
								classOf(b.var) === classOf(v) ? [{ input: o.source, column: b.column }] : []
							)
				)
	}
	if (node.kind === "Union") {
		return unionArms(node.groups).flatMap((arm) =>
			arm.heading.some((c) => c.name === column) ? [{ input: arm, column }] : []
		)
	}
	if (node.kind === "Group") {
		return node.keys.includes(column) ? [{ input: node.input, column }] : []
	}
	return heldThrough(node, column)
}

/**
 * `restriction`, of `node`'s rows, where it stands inside the scope `node` is read in: on each existence test held at
 * its left side's keys (cte-policy heldAtLeftKeys) that `node` is or that the inputs a restriction of its rows holds in
 * carry a column of it to (`carriedThrough`), the first on each path, each entry at the column it has there, and on each
 * node on the way at none, read where it is read (`restrictedEnv`) and passing the values on. The test's left side, a
 * MATERIALIZED CTE of its own (semi-join/exists.ts atLeftKeys), is a fence no condition over its rows crosses, so the
 * values hold inside it (`restrictsInside`), carried on to what it reads, its right side at its keys among them; a
 * condition the reader states over the rows reaches the test's own rows alone, its left side read whole: metis's
 * networks in force of an organization, a test inside a region over a region over a test that a region at a constant
 * organization reads, the organization's restriction in force (RestrictedOrg), read whole held every organization's.
 * A node is entered only where `node`'s subtree reads it once, the read on the path the one the scope restricts: two
 * reads of one node read one lowering of it, which a value one read fixes would hold for the other too, a fold at a
 * constant over a region that reads a test twice its second read's column forced to the constant.
 */
export const heldInside = <V>(
	node: RelNode,
	restriction: ReadonlyArray<{ readonly column: FieldName; readonly value: V }>
): ReadonlyMap<RelNode, ReadonlyArray<{ readonly column: FieldName; readonly value: V }>> => {
	const reads = new Map<RelNode, number>()
	for (const at of postorder([node], inputsOf)) {
		for (const input of edgesOf(at)) {
			reads.set(input, (reads.get(input) ?? 0) + 1)
		}
	}
	const placed = new Map<
		RelNode,
		ReadonlyArray<{ readonly column: FieldName; readonly value: V }>
	>()
	const carry = (
		at: RelNode,
		entry: { readonly column: FieldName; readonly value: V }
	): boolean => {
		if (at !== node && reads.get(at) !== 1) {
			return false
		}
		if (heldAtLeftKeys(at)) {
			placed.set(at, [...(placed.get(at) ?? []), entry])
			return true
		}
		const reached = carriedThrough(at, entry.column)
			.map((i) => carry(i.input, { column: i.column, value: entry.value }))
			.includes(true)
		if (reached) {
			placed.set(at, placed.get(at) ?? [])
		}
		return reached
	}
	for (const entry of restriction) {
		carry(node, entry)
	}
	return placed
}

/** A scope of `entries` alone, no node restricted in it and no read's kept rows. */
export const envOf = (entries: Iterable<readonly [NodeId, ColumnMap]>): Env => ({
	columns: new Map(entries),
	restricted: new Map(),
	held: new Map(),
	kept: undefined
})

/** `env` with `entries` in scope too, each node it restricts restricted still. */
export const extendEnv = (env: Env, entries: Iterable<readonly [NodeId, ColumnMap]>): Env => {
	const columns = new Map(env.columns)
	for (const [id, map] of entries) {
		columns.set(id, map)
	}
	return { columns, restricted: env.restricted, held: env.held, kept: env.kept }
}

/** The ids of a node's subtree through data inputs, itself included, once a node (its subtree is immutable). */
const subtrees = new WeakMap<RelNode, ReadonlySet<NodeId>>()
const subtreeOf = (node: RelNode): ReadonlySet<NodeId> => {
	const known = subtrees.get(node)
	if (known !== undefined) {
		return known
	}
	const ids = new Set(postorder<RelNode>([node], inputsOf).map((n) => n.id))
	subtrees.set(node, ids)
	return ids
}

/**
 * `env` with each node of `restricted` read at its equalities' values alone, beside those it restricts: wherever the
 * node is lowered in the scope, it is lowered where it is read (lower/shapes dispatchIn), never as a CTE or a carrier,
 * its rows those at the values (LowerContext `lower`), so a restriction a fence would stop at its edge stands inside it
 * (lower/shapes/share/keyed.ts restrictionWalk); a node of no equalities only passes the values on to nodes under it. A
 * node an enclosing row site held once (`heldEnv`) is held no longer where this scope restricts it again, at values
 * the enclosing root's query, where its CTE stands, does not see, and so is one a node under it is restricted at
 * values that read a relation not in scope where the root's WITH stands (Held `inScope`), its CTE's body, defined at its
 * first read, lowered under that restriction otherwise (a chain step's row site restricting the nodes under a held source
 * at the values of the steps before it, rows of the root's own FROM: qti-pie's ItemRefSection, its structure nodes held
 * at the test and read by two fenced steps at each item ref's values, 42P01); a node under it restricted at values of
 * what is in scope there, the unit's channels a judge's row carries, leaves it held. No scope restricts a held node
 * again at the values it is held at: the restriction walk gives each node under a row site the one restriction it is
 * derived at, the site's own walk (share/keys.ts rowReading), so a chain of unions' lowest level is held once by the
 * row site that reads it, never restricted again by the rules above it.
 */
export const restrictedEnv = (env: Env, restricted: ReadonlyMap<RelNode, ColumnEqualities>): Env =>
	restricted.size === 0
		? env
		: {
				columns: env.columns,
				restricted: new Map([...env.restricted, ...restricted]),
				held: new Map(
					[...env.held].filter(([node, held]) =>
						[...restricted].every(
							([under, now]) =>
								under !== node &&
								(!subtreeOf(node).has(under.id) ||
									now.every((e) => [...valueRelations(e.value)].every((r) => held.inScope.has(r))))
						)
					)
				),
				kept: env.kept
			}

/**
 * `env` with each node of `held`, a restricted node a row site's root reads at several reads (share/keys.ts
 * restrictionWalk), held once in the table it maps to, the root's query's WITH (`restrictedRead`); a node an enclosing
 * root holds already, at the same values (`restrictedEnv`), keeps that one CTE.
 */
export const heldEnv = (env: Env, held: ReadonlyMap<RelNode, CteTable<RelNode>>): Env => {
	if (held.size === 0) {
		return env
	}
	const inScope = relationsInScope(env)
	return {
		columns: env.columns,
		restricted: env.restricted,
		held: new Map([
			...[...held].map(([node, table]) => [node, { table, inScope }] as const),
			...env.held
		]),
		kept: env.kept
	}
}

/**
 * A read of a node a restriction reaches in `env`, lowered by `lower`: where a row site's root holds it (`heldEnv`), a
 * read of its one MATERIALIZED CTE in the root's query, defined at its first read, its rows kept at the restriction
 * inside it (LowerContext keptAt), so the root derives it once for each of its evaluations, never once for each read,
 * its body lowered for every read of it (`sharedEnv`); where none does, lowered where it is read.
 */
export const restrictedRead = (
	cx: LowerContext,
	node: RelNode,
	env: Env,
	lower: (cx: LowerContext, env: Env) => OperandSelect
): OperandSelect => {
	const held = env.held.get(node)
	return held === undefined
		? lower(cx, env)
		: cteAtFirstUse(cx, node, held.table, node, "MATERIALIZED", () =>
				cx.keptAt(node, lower(cx, sharedEnv(env)), env)
			)
}

/**
 * One output column of a derived table or a CTE: the heading name it carries, paired at allocation with the fresh SQL
 * column it is read under.
 */
export interface NamedColumn {
	readonly name: string
	readonly column: string
}

/** The columns of a relation read under `alias` whose columns are `named`, by heading name. */
export const namedMap = (alias: string, named: ReadonlyArray<NamedColumn>): ColumnMap =>
	new Map(named.map(({ name, column }) => [name, col(alias, column)]))

/**
 * The rows a rule's source read LATERAL reads before it in its level (LowerContext sourcePerValue): none, so it reads
 * none of theirs and is derived once (`none`); rows of which no two agree on what it reads of them (`distinct`), so
 * each of its evaluations is at a value of its own; or rows that may repeat a value it reads (`repeating`).
 */
export type RowsBefore = "none" | "distinct" | "repeating"

/** One input read as a derived table: its FROM item, its alias and its columns. */
export interface InputSource {
	readonly item: FromSource
	readonly alias: string
	readonly columns: ReadonlyArray<string>
	readonly map: ColumnMap
}

/** Where a lowering step refuses: the step's label under conservative lowering. */
export const loweringAt = (at: string): SourceLoc => SourceLoc("conservative lowering", [at])

/** What a lowering does not emit, refused at the lowering step labelled `at` (LoweringGap). */
export const refuseGap = (at: string, gap: LoweringGap): never =>
	refuseWith({
		_tag: "UnsupportedOperation",
		at: loweringAt(at),
		capability: { kind: "lowering", gap }
	})

/** A relational DAG or term malformed as a lowering reads it, refused at `at` (LoweringFault). */
export const refuseFaultAt = (at: SourceLoc, fault: LoweringFault): never =>
	refuseWith({ _tag: "MalformedDescription", at, what: { kind: "lowering", fault } })

/** A malformed input refused at the lowering step labelled `at`, as refuseFaultAt refuses it. */
export const refuseFault = (at: string, fault: LoweringFault): never =>
	refuseFaultAt(loweringAt(at), fault)

/** An approximate search a lowering does not run, refused at the lowering step labelled `at` (ApproximateGap). */
export const refuseSearch = (at: string, gap: ApproximateGap): never =>
	refuseWith({
		_tag: "UnsupportedOperation",
		at: loweringAt(at),
		capability: { kind: "approximate", gap }
	})

export const nodeLabel = (node: RelNode): string => `node ${node.id} (${node.kind})`

/** The column `name` of a column map the lowering built over a heading that holds it (namedColumn). */
export const columnIn = <V>(map: ReadonlyMap<string, V>, name: string): V =>
	defined(map.get(name), namedColumn(name))

/** The inputs a node's query reads: an attachment is read as its parent, whose statement delivers the child (attach/). */
export const queryInputs = (node: RelNode): ReadonlyArray<RelNode> =>
	node.kind === "Attach" ? [node.parent] : inputsOf(node)

/**
 * The columns of a relation input of `heading`, each traveling as the array column `key` allocates (a membership's row
 * as a VALUES column of that name), of its base type `base` gives, its array checked as `check` gives (sql/ast.ts
 * ArrayCheck): a declared relation parameter's refined column through its domain, every other by its base type alone.
 */
export const relationColumns = (
	heading: Heading,
	key: () => string,
	base: (type: ScalarType) => TypeRef,
	check: (column: HeadingColumn) => ArrayCheck
): ReadonlyArray<RelationColumn> =>
	heading.map((c) => ({
		name: c.name,
		type: c.type,
		definition: columnDefinition(key(), base(c.type)),
		check: check(c)
	}))

/** No array a member slot, a carrier or a membership row travels as is checked beyond its base type. */
export const unchecked = (): ArrayCheck => baseCheck

/**
 * The arrays one relation input over `columns` travels as, in placeholder order: one per column, or, for an input of no
 * column, its count of facts.
 */
const arrayParts = (columns: ReadonlyArray<RelationColumn>): NonEmptyReadonlyArray<ArrayPart> =>
	isNonEmpty(columns)
		? mapNonEmpty(columns, (_, index): ArrayPart => ({ kind: "column", index }))
		: [{ kind: "count" }]

/**
 * The arrays of a relation input as a FROM item reads them (sql/ast.ts ArraysSource), from its placeholders in part
 * order (`arrayParts`): each column's definition with its array's placeholder, or the count's.
 */
export const arraysSource = (slots: NonEmptyReadonlyArray<ArraySlot>): ArraysSource => {
	const columns = slots[0].columns
	if (!isNonEmpty(columns)) {
		return { kind: "count", count: positionalValue(slots[0].number) }
	}
	return {
		kind: "columns",
		ordinal: undefined,
		columns: mapNonEmpty(columns, (column, index) => ({
			definition: column.definition,
			check: column.check,
			array: positionalValue(
				defined(slots[index], `the placeholder of column ${index} of a relation input`).number
			)
		}))
	}
}

/**
 * The placeholders of one statement, numbered from $1 in first-use order: its declared parameters', which every lowering
 * allocates, and those of `Own` only its own lowering allocates (a write's member slots, a page's fills). Each slot
 * carries its number, its position in `slots`, so a placeholder holding it prints it. Whoever begins a statement makes
 * its placeholders and hands the lowering their Placeholders view, so the statement it drains holds placeholders of
 * exactly the kinds its lowering can allocate.
 */
export class StatementParams<in out Own extends OwnParamSlot> {
	readonly #slots: Array<DeclaredParamSlot | Own> = []
	/** Each parameter's placeholders, one per cast type, found by the type's structure (sql/build.ts sameTypeRef). */
	readonly #scalars = new Map<
		ParamId,
		Array<{ readonly type: TypeRef; readonly slot: ScalarParamSlot }>
	>()
	readonly #relations = new Map<ParamId, NonEmptyReadonlyArray<RelationParamSlot>>()
	/** Each pattern parameter's one placeholder, text. */
	readonly #patterns = new Map<ParamId, PatternParamSlot>()
	/** Each pattern parameter's one seek placeholder, bool, by the pattern's (SeekParamSlot), allocated at its first use. */
	readonly #seeks = new Map<number, SeekParamSlot>()
	/** The pattern placeholder each seek placeholder allocated so far gates, by the seek's number (SeekMint `gated`). */
	readonly #gated = new Map<number, number>()

	get slots(): ReadonlyArray<DeclaredParamSlot | Own> {
		return this.#slots
	}

	/** The slot `make` makes of the next number, appended. */
	#allocate<S extends DeclaredParamSlot | Own>(make: (number: number) => S): S {
		const slot = make(this.#slots.length + 1)
		this.#slots.push(slot)
		return slot
	}

	/** The slots of one relation input over `columns`, one per array (arrayParts), each `make` makes of its number and part. */
	protected allocateArrays<S extends DeclaredParamSlot | Own>(
		columns: ReadonlyArray<RelationColumn>,
		make: (number: number, part: ArrayPart) => S
	): NonEmptyReadonlyArray<S> {
		return mapNonEmpty(arrayParts(columns), (part) =>
			this.#allocate((number) => make(number, part))
		)
	}

	/**
	 * One placeholder per parameter and cast type: a parameter compared as its base and written as its domain is two
	 * placeholders, each always cast the same way (the kernel audit's param rule, test/support/oracle/verify/sql.ts).
	 */
	scalar(param: ParamId, type: ScalarType, sqlType: TypeRef): Expr {
		const casts = this.#scalars.getOrInsertComputed(param, () => [])
		const found = casts.find((c) => sameTypeRef(c.type, sqlType))
		if (found !== undefined) {
			return slotParam(found.slot, sqlType)
		}
		const slot = this.#allocate((number): ScalarParamSlot => ({
			kind: "scalar",
			placeholder: "value",
			number,
			param,
			type,
			sqlType
		}))
		casts.push({ type: sqlType, slot })
		return slotParam(slot, sqlType)
	}

	/**
	 * The placeholder of a pattern parameter, the admitted ARE of the call's source, text: every read of it in the
	 * statement reads the same one.
	 */
	pattern(param: ParamId): Expr {
		const slot = this.#patterns.getOrInsertComputed(param, () =>
			this.#allocate((number): PatternParamSlot => ({
				kind: "pattern",
				placeholder: "value",
				number,
				param
			}))
		)
		return slotParam(slot, types.text)
	}

	/**
	 * How the statement's binding takes the seeks of its pattern placeholders (sql/bind.ts SeekMint): each a bool
	 * placeholder of its own, allocated past every placeholder its lowering allocated, at the first read split by it, the
	 * same at every later one.
	 */
	seeks(): SeekMint {
		const patterns = new Map(
			[...this.#patterns.values()].map((slot) => [slot.number, slot] as const)
		)
		return {
			kind: "minting",
			patterns: new Set(patterns.keys()),
			seekOf: (pattern) =>
				this.#seeks.getOrInsertComputed(pattern, () => {
					const slot = this.#allocate((number): SeekParamSlot => ({
						kind: "seek",
						placeholder: "value",
						number,
						param: defined(patterns.get(pattern), "a seek of a pattern placeholder").param
					}))
					this.#gated.set(slot.number, pattern)
					return slot
				}).number,
			gated: this.#gated
		}
	}

	/**
	 * The array placeholders of a relation parameter, one per column or its count, its columns those `allocate` gives at
	 * the first use: every read of it in the statement reads the same arrays.
	 */
	relation(
		param: ParamId,
		allocate: () => ReadonlyArray<RelationColumn>
	): NonEmptyReadonlyArray<RelationParamSlot> {
		const known = this.#relations.get(param)
		if (known !== undefined) {
			return known
		}
		const columns = allocate()
		const slots = this.allocateArrays(columns, (number, part): RelationParamSlot => ({
			kind: "relation",
			placeholder: "value",
			number,
			param,
			columns,
			part
		}))
		this.#relations.set(param, slots)
		return slots
	}

	/** A new placeholder of the lowering's own slot, which `make` makes of its number. */
	own<S extends Own>(make: (number: number) => S): S {
		return this.#allocate(make)
	}
}

/** Whether two lock kinds are one: a unit's by its name, a series' by its relation's. */
/** The placeholders of one write statement: its declared parameters', its member slots' and its nested rows' arrays,
 * and its lock kinds' facts. */
export class WriteParams extends StatementParams<
	MemberParamSlot | NestedRowsParamSlot | LockParamSlot | ReserveParamSlot
> {
	readonly #members = new Map<ParamId, NonEmptyReadonlyArray<MemberParamSlot>>()
	readonly #nested = new TextsMap<NonEmptyReadonlyArray<NestedRowsParamSlot>>()
	readonly #locks: Array<LockParamSlot> = []
	readonly #reserve = new Lazy<ReserveParamSlot>()

	/** The placeholder of the write's reserve, cast to bigint, one in the statement (ReserveParamSlot). */
	reserve(): Expr {
		return slotParam(
			this.#reserve.read(() =>
				this.own((number): ReserveParamSlot => ({ kind: "reserve", placeholder: "value", number }))
			),
			types.bigint
		)
	}

	/** The placeholder of the lock kind `lock`'s fact `fact`, cast to bigint, one per kind and fact in the statement
	 * (LockParamSlot). */
	lock(lock: BorrowLock, fact: LockFact): Expr {
		const slot =
			this.#locks.find((r) => r.fact === fact && sameLock(r.lock, lock)) ??
			this.own((number): LockParamSlot => {
				const made: LockParamSlot = {
					kind: "lock",
					placeholder: "value",
					number,
					lock: Object.freeze({ ...lock }),
					fact
				}
				this.#locks.push(made)
				return made
			})
		return slotParam(slot, types.bigint)
	}

	/**
	 * The array placeholders of a stratum's nested rows of `relation`, one per column, its columns those `allocate` gives
	 * at the first use.
	 */
	nestedRows(
		stratum: StratumAt,
		relation: StoredRelationName,
		rows: FilledRows,
		allocate: () => NestedPrefix
	): NonEmptyReadonlyArray<NestedRowsParamSlot> {
		const key = filledRowsKey(stratum, relation, rows)
		const known = this.#nested.get(key)
		if (known !== undefined) {
			return known
		}
		const prefix = allocate()
		const columns = prefix.layout.slice(0, prefix.through)
		const slots = this.allocateArrays(columns, (number, part): NestedRowsParamSlot => ({
			kind: "nestedRows",
			placeholder: "value",
			number,
			stratum,
			relation,
			rows,
			columns,
			part
		}))
		this.#nested.set(key, slots)
		return slots
	}

	/**
	 * The array placeholders of an enumerated member slot of a write, one per column or its count, its columns those
	 * `allocate` gives at the first use.
	 */
	member(
		slot: ParamId,
		relation: string,
		allocate: () => ReadonlyArray<RelationColumn>
	): NonEmptyReadonlyArray<MemberParamSlot> {
		const known = this.#members.get(slot)
		if (known !== undefined) {
			return known
		}
		const columns = allocate()
		const slots = this.allocateArrays(columns, (number, part): MemberParamSlot => ({
			kind: "member",
			placeholder: "value",
			number,
			slot,
			relation,
			columns,
			part
		}))
		this.#members.set(slot, slots)
		return slots
	}
}

/**
 * What a lowering reads and allocates of the statement being lowered, whoever began it: its placeholders so far, as
 * any kind, and a declared parameter's placeholder.
 */
export interface Placeholders {
	readonly slots: ReadonlyArray<ConservativeParamSlot>
	readonly scalar: (param: ParamId, type: ScalarType, sqlType: TypeRef) => Expr
	readonly pattern: (param: ParamId) => Expr
	readonly relation: (
		param: ParamId,
		allocate: () => ReadonlyArray<RelationColumn>
	) => NonEmptyReadonlyArray<RelationParamSlot>
}

/**
 * The placeholders of the statement being lowered: a query's or a page's, whose own placeholders its caller allocates,
 * or a write's, whose member slots its InputSets read.
 */
type StatementPlaceholders =
	| { readonly kind: "query"; readonly params: Placeholders }
	| { readonly kind: "write"; readonly params: WriteParams }

/**
 * The feedback relation of a Recursive node being lowered: the recursive CTE its SelfRef reads, the subquery depth
 * its WITH RECURSIVE is lowered at, and how many scans of it the step has lowered so far. PostgreSQL admits one
 * self-reference in the recursive term, outside any subquery expression of it, so the SelfRef
 * plug-in refuses a second scan, or a scan deeper than its CTE, rather than emit SQL that fails with 42P19.
 */
interface Feedback {
	readonly cte: string
	readonly columns: ReadonlyArray<NamedColumn>
	readonly sublinkDepth: number
	reads: number
}

/**
 * Which of a stratum's filled rows' columns a statement binds (LowerContext nestedRows): their sent layout's first
 * `through`, a prefix of `layout`. The binder sends a nested placeholder's column by its place in the layout
 * (runtime/write/bind.ts encodeSlot `nestedRows`), so a placeholder of filled rows is of a prefix by its type, and its
 * places are the layout's.
 */
export interface NestedPrefix {
	readonly layout: ReadonlyArray<RelationColumn>
	readonly through: number
}

export type NodeDispatch = (node: RelNode, cx: LowerContext, env: Env) => OperandSelect

/**
 * A node's rows with columns carried beside its heading (lower/shapes/share/keyed.ts KeyedLowering carried): its query,
 * delivering its heading's columns and then the carried ones, and the name each carried one is read by in the node's
 * column map, none a heading's name (`carriedName`).
 */
export interface CarriedRead {
	readonly query: OperandSelect
	readonly carried: NonEmptyReadonlyArray<string>
}

/**
 * How a lowering reads a node whose rows carry columns beside its heading where a reader places it as a source
 * (LowerContext sourceAs), the one place a node's rows enter a scope through a column map, so every reader that scopes
 * a node's columns scopes its carried ones too; none (`carriesNothing`) in a lowering whose nodes carry none.
 */
export type Carrying = (node: RelNode, cx: LowerContext, env: Env) => CarriedRead | undefined

/** The carrying of a lowering whose nodes carry no column beside their headings. */
export const carriesNothing: Carrying = () => undefined

/**
 * The name a column carried beside a node's heading is read by in its column map (CarriedRead): `column` of the carried
 * set `set`, under a NUL no heading's name holds, so it never reads a heading column, nor a heading column it.
 */
export const carriedName = (set: number, column: number): string =>
	`\u0000${String(set)}.${String(column)}`

/**
 * How a lowering builds a call's evaluation's query (call/index.ts evaluationQuery, or the query of the read that
 * evaluates the call itself) in the context `cx` and the scope `env` it is built in: with the CTEs its arguments' shared
 * nodes stand in leading its WITH, each body lowered in that scope (cte-policy holderOf, lower/shapes ShapeState
 * withHeldCtes, LowerContext leadRowCtes), or as it is (`evaluatedAsItStands`) in a lowering
 * whose plan holds none there.
 */
export type EvaluationHolding = <Q extends OperandSelect>(
	call: NodeOf<"Call">,
	cx: LowerContext,
	env: Env,
	build: () => Q
) => Q

/** The holding of a lowering that holds no CTE in an evaluation's query: each query as it is built. */
export const evaluatedAsItStands: EvaluationHolding = (_call, _cx, _env, build) => build()

/**
 * One kind's plug-in: its node to the query of its heading, a set (Select) or, realized plain where its consumer makes
 * its rows a set, an operand (OperandSelect).
 */
export type NodeLowerer<K extends RelKind> = (
	node: NodeOf<K>,
	cx: LowerContext,
	env: Env
) => OperandSelect

/**
 * The plug-ins of the kinds `K`, one per kind. Over every kind it is a kind table, so a kind the IR adds is a type
 * error until the table has its plug-in; a plug-in module exports its one-entry table, its lowerer staying private.
 */
export type Lowerers<K extends RelKind> = { readonly [P in K]: NodeLowerer<P> }

/**
 * What one lowering shares across every scope of it: the statement being lowered, whose names and placeholders a
 * statement accumulates and never crosses, and each node's outer references and scope as this lowering computed them,
 * the traversal's state for the life of the lowering. The scopes are a fold over the DAG, made at their first read.
 */
interface Shared {
	supply: NameSupply
	statement: StatementPlaceholders
	/**
	 * The host of the evaluations the statement holds once each in its own WITH (call/index.ts statementEvaluations),
	 * which the statement's builder states after it begins it, `hostsNone` where it states none.
	 */
	evaluations: EvaluationLookup
	readonly free: Map<RelNode, OuterRefs>
	/** Each node's scope, a fold over the DAG made at its first read. */
	readonly scopes: Lazy<Fold<RelNode, NodeScope>>
	/** The templates its keys read (`templatesOf`). */
	readonly templates: DagTemplates
	/** The numbers its expressions' interning reads (expr/share.ts FieldNumbers). */
	readonly fieldNumbers: FieldNumbers
	/** The evaluation keys of the DAG's reads of fields of calls (call/keys.ts), made at the first key read. */
	readonly evaluationKeys: Lazy<EvaluationKeys>
	/** What the lowering asks of the DAG about a node beside the node (dag-index.ts DagIndex), made at the first question. */
	readonly index: Lazy<DagIndex>
	/** Each node's class of copies' first node (cte-policy copyClassesOf), worked out at the first question. */
	readonly copies: Lazy<(node: RelNode) => RelNode>
	/** How many nodes the builds of `index` visited, summed over every build. */
	indexVisits: number
}

/**
 * A query of the conservative lowering whose WITH holds one MATERIALIZED CTE for each node in `shared`: the nodes its
 * lowering would otherwise lower more than once (dispatch.ts). Every use of such a node in the query reads its CTE, so
 * the node is lowered once, in the CTE's body, and a query's text grows with its DAG, not with the DAG's paths.
 *
 * A frame encloses the queries lowered inside its root's, and its CTEs are read from all of them. A CTE's body is
 * lowered where the frame's root was, in `cx` and `env`: the outer values it reads are bound outside the root, so they
 * are in scope at the root's WITH, and nothing lowered inside the root binds them anew.
 */
export interface ShareFrame {
	/** The frame the root was lowered in, whose CTEs the queries of this one read too, or "unframed". */
	readonly outer: Frames
	readonly shared: ReadonlySet<RelNode>
	readonly cx: LowerContext
	readonly env: Env
	/** Each shared node's CTE, defined at its first use, and the WITH entries in definition order (CteTable). */
	readonly table: CteTable<RelNode>
}

/**
 * The CTEs a lowering defines, each at its first use (cteAtFirstUse): each by its key, and the WITH entries in
 * definition order, each after every entry its body reads.
 */
export interface CteTable<K> {
	readonly defined: Map<K, DefinedCte>
	readonly ctes: Set<Cte>
}

/** A CTE table that holds none yet. */
export const freshCtes = <K>(): CteTable<K> => ({ defined: new Map(), ctes: new Set() })

/**
 * Where a query being lowered may hold what it reads more than once, as LowerContext openCtes gives it: `query`, a WITH
 * of the query itself, `table`, at a scope inside no correlated scope; or `correlated`, none, the query standing inside
 * one: a sub-link (an EXISTS, an ARRAY or a scalar sub-query of the statement, or anywhere in a membership, whose
 * statement is its caller's EXISTS), where a WITH stops PostgreSQL pulling the sub-link up
 * (src/backend/optimizer/plan/subselect.c convert_EXISTS_sublink_to_join refuses a cteList) and is derived again at each
 * outer row it reads (src/backend/executor/nodeSubplan.c ExecScanSubPlan, nodeCtescan.c ExecReScanCteScan), or a
 * LATERAL derived table, which a WITH keeps PostgreSQL from pulling up (src/backend/optimizer/prep/prepjointree.c
 * is_simple_subquery refuses a cteList), rescanned at each row before it (nodeSubqueryscan.c ExecReScanSubqueryScan),
 * its CTEs that read that row derived again; so each read is lowered where it stands, at its own values. Every query-local holding a shape places (a region's key sets and the nodes its walks
 * reach twice, a row site's, an existence test's sets at its left side's keys) is opened here, so none is expressible
 * inside a sub-link (test/support/oracle/verify/correlated.ts).
 */
export type CteHolding<K> =
	| { readonly kind: "query"; readonly table: CteTable<K> }
	| { readonly kind: "correlated" }

/** The WITH entries a holding opened (CteHolding), in definition order: none inside a correlated scope. */
export const heldCtes = <K>(holding: CteHolding<K>): ReadonlySet<Cte> =>
	holding.kind === "query" ? holding.table.ctes : new Set()

/**
 * The CTE `table` holds for `node` at `key`, defined at its first use: `body()`, its query, lowered once, its name and
 * columns `cx`'s, one per output name of `node`'s heading and then one per name `carried` holds, the columns its rows
 * carry beside the heading (semi-join/exists.ts perKey), `materialized` as given, entered last among `table`'s WITH
 * entries.
 */
export const definedAtFirstUse = <K>(
	cx: LowerContext,
	node: RelNode,
	table: CteTable<K>,
	key: K,
	materialized: NonNullable<Cte["materialized"]>,
	body: () => OperandSelect,
	carried: ReadonlyArray<string>
): DefinedCte =>
	namedAtFirstUse(cx, node, table, key, materialized, body, [
		...outputNames(cx.narrowing.heading(node)),
		...carried
	])

/**
 * The CTE `table` holds at `key` for a set `node`'s lowering derives, defined at its first use: `body()`, its query,
 * lowered once, one column of `cx`'s for each of `names`, its outputs in their order, `materialized` as given, entered
 * last among `table`'s WITH entries.
 */
export const namedAtFirstUse = <K>(
	cx: LowerContext,
	node: RelNode,
	table: CteTable<K>,
	key: K,
	materialized: NonNullable<Cte["materialized"]>,
	body: () => OperandSelect,
	names: ReadonlyArray<string>
): DefinedCte => {
	const known = table.defined.get(key)
	if (known !== undefined) {
		return known
	}
	const origin = { kind: "node", node: node.id } as const
	const query = body()
	const name = cx.relationAlias(origin)
	const columns = cx.supply.columns(names.map(() => origin))
	table.ctes.add({ name, materialized, query: namedQuery(query, columns) })
	const cte = definedCte(name, columns, query)
	table.defined.set(key, cte)
	return cte
}

/** A read of the CTE `table` holds for `node` at `key` (definedAtFirstUse), under a fresh alias. */
export const cteAtFirstUse = <K>(
	cx: LowerContext,
	node: RelNode,
	table: CteTable<K>,
	key: K,
	materialized: NonNullable<Cte["materialized"]>,
	body: () => OperandSelect
): OperandSelect => {
	const cte = definedAtFirstUse(cx, node, table, key, materialized, body, [])
	return cteRead(cx.relationAlias({ kind: "node", node: node.id }), cte)
}

/** `statement` with `ctes` leading its WITH, before the entries it already holds. */
export const withLeading = <Q extends { readonly with: With }>(
	statement: Q,
	ctes: Iterable<Cte>
): Q => {
	const leading = [...ctes]
	return isNonEmpty(leading)
		? { ...statement, with: ctesBefore(leading, statement.with) }
		: statement
}

/**
 * A call's evaluation as a read of a field of its row finds it where a query around the read hosts it
 * (lower/conservative/call): the items the read's own FROM places before the field's rows, none where an item in scope
 * evaluates the call, and the row's attributes in their order, each a column of one of those items or of the one in
 * scope.
 */
export interface HostedEvaluation {
	readonly from: ReadonlyArray<FromSource>
	readonly attributes: NonEmptyReadonlyArray<Expr>
}

/** The innermost share frame a query is lowered in (ShareFrame), or "unframed", outside every frame. */
export type Frames = ShareFrame | "unframed"

/**
 * What hosts the evaluations of the calls whose fields a scope's queries read: a host's evaluation of the call of the
 * read `read`, of evaluation key `key` (call/index.ts evaluationKey), undefined where it holds none, and the host
 * around it, which a read asks next, or "unhosted".
 */
interface EvaluationHost {
	readonly outer: Hosts
	readonly evaluation: EvaluationLookup
}

/** The innermost host of the evaluations a scope's field reads read (EvaluationHost), or "unhosted" where none hosts one. */
type Hosts = EvaluationHost | "unhosted"

/**
 * A host's evaluation of the call a field read `read` reads, of evaluation key `key`, undefined where it holds none
 * (EvaluationHost), the read standing in `cx` and `env`, which binds the outer values its call reads.
 */
export type EvaluationLookup = (
	read: NodeOf<"Call">,
	key: string,
	cx: LowerContext,
	env: Env
) => HostedEvaluation | undefined

/** A host that holds no evaluation: a statement that states none. */
const hostsNone: EvaluationLookup = () => undefined

/**
 * What the query being lowered is nested in: how many subquery expressions (EXISTS) enclose it, a membership's own
 * statement one already (rootSublinkDepth), the feedback relations
 * of the recursions being lowered around it, the dispatch its nodes lower through, and the hosts of the evaluations its
 * field reads read. A scope is extended for a subtree, never changed and restored: PostgreSQL refuses a recursive
 * reference inside a subquery expression of its own recursive term (42P19), so a feedback scan lowered deeper than its
 * recursive CTE is refused; a whole WITH RECURSIVE inside EXISTS is fine.
 */
interface Scope {
	readonly sublinkDepth: number
	/**
	 * The innermost correlated scope (sql/ast.ts CorrelatedScope) the query stands in (Within): none, at its statement's
	 * root; a LATERAL derived table; or a sub-link, a membership's statement among them, its caller's EXISTS
	 * (`rootSublinkDepth`). It opens a key set's holding only at its statement's root (openCtes).
	 */
	readonly within: Within
	/**
	 * The CTEs its level's holdings of nodes restricted to the outer row led (LowerContext leadRowCtes, heldRecursion):
	 * one set at its statement's root and one inside each correlated scope, so a CTE a context outside a LATERAL derived
	 * table led, through a closure over it, is no CTE of the LATERAL's own (`#holds`).
	 */
	readonly rowCtes: Set<Cte>
	/** The feedback relation of each Recursive being lowered, by its label, the name its SelfRef holds. */
	readonly feedback: ReadonlyMap<NodeId, Feedback>
	readonly dispatch: NodeDispatch
	/** The innermost share frame the query is lowered in, where its dispatch shares (dispatch.ts). */
	readonly sharing: Frames
	/** The innermost host of the evaluations its field reads read. */
	readonly evaluations: Hosts
	/** How a call's evaluation's query is built (EvaluationHolding). */
	readonly holding: EvaluationHolding
	/** How a node placed as a source carries columns beside its heading (Carrying). */
	readonly carrying: Carrying
	/**
	 * Where the statement computes a node once and reads it there (`computedAt`): the columns of its key analysis's key set
	 * (a share it holds at keys, a carrier's or a CTE's, or a union or a fold it lowers in place at its key set), none for
	 * a share it holds of every row, undefined for a node it computes nowhere once (share/statements.ts, keyed.ts,
	 * lower/optimize/pipeline.ts).
	 */
	readonly once: (node: RelNode) => ComputedAt
}

/**
 * Where a statement computes a node once (Scope `once`): the columns of its key set, none where it computes it whole,
 * undefined where it computes it nowhere once.
 */
export type ComputedAt = ReadonlyArray<FieldName> | undefined

/** No node computed once: a lowering whose statement shares nothing. */
const noneOnce = (_node: RelNode): ComputedAt => undefined

/** Each write DAG's fact spine (factSpine), made once: a DAG is immutable. */
const factSpines = new WeakMap<ValidDag, ReadonlySet<RelNode>>()

/**
 * A write program's fact spine: the nodes whose rows are the facts its members state, as they reach the member's
 * statement (check/checker.ts RowsOf): each root, a union's arms, a projection's input, a filter's, the left side of a
 * semi-join or an anti-join, down to the region its rules match, whose sources are relations of their own. A merge on
 * it takes no canonical zero, so a union on it forms its arms' rows by their identity (LowerContext.unionOf), as every
 * node's set boundary does (LowerContext.setOf); a node off it, a region's source, a group's input, a take's, is a
 * query's, whose merges, a union's arms among them, the checker gave the canonical zero.
 */
const factSpine = (dag: ValidDag): ReadonlySet<RelNode> => {
	const made = factSpines.get(dag)
	if (made !== undefined) {
		return made
	}
	const spine = new Set<RelNode>()
	const reach = (node: RelNode): void => {
		if (spine.has(node)) {
			return
		}
		spine.add(node)
		for (const below of spineBelow(node)) {
			reach(below)
		}
	}
	for (const root of dag.roots) {
		reach(root)
	}
	factSpines.set(dag, spine)
	return spine
}

/** The nodes a fact spine continues through below `node` on it (factSpine): those whose rows are its own. */
const spineBelow = (node: RelNode): ReadonlyArray<RelNode> => {
	switch (node.kind) {
		case "Union":
			return unionArms(node.groups)
		case "ProjectSet":
		case "Filter":
			return [node.input]
		case "SemiJoin":
		case "AntiJoin":
		case "MarkJoin":
			return [node.left]
		case "MatchRegion":
		case "Base":
		case "Closed":
		case "Context":
		case "InputSet":
		case "Delta":
		case "Intersect":
		case "Difference":
		case "Take":
		case "Group":
		case "Produce":
		case "Recursive":
		case "SelfRef":
		case "ApproximateNearest":
		case "OrderedResult":
		case "Attach":
		case "Forbid":
		case "Window":
		case "OrderedSetAggregate":
		case "Step":
		case "Call":
			return []
	}
}

/**
 * The store of the templates a lowering's keys and digests read (ir/dag-digest.ts DagTemplates): a write's and a
 * read-back's, their compile's, which its share planning reads too (write/program/compile.ts compileAt); any other
 * lowering's, its own.
 */
const templatesOf = (subject: ConservativeOptions["subject"]): DagTemplates => {
	switch (subject.kind) {
		case "write":
		case "readBack":
			return subject.templates
		case "query":
		case "ruleRegion":
		case "violationProbe":
		case "membership":
			return new DagTemplates("derivation")
	}
}

/**
 * The sub-links a subject's statement stands in where its caller places it: a membership's one, its caller's EXISTS
 * (write/entry/render.ts renderFilter), correlated with the row it is asked of in a policy, a precheck and a key probe;
 * every other subject's none, a statement of its own.
 */
const rootSublinkDepth = (subject: ConservativeOptions["subject"]): number => {
	switch (subject.kind) {
		case "membership":
			return 1
		case "query":
		case "write":
		case "ruleRegion":
		case "violationProbe":
		case "readBack":
			return 0
	}
}

/**
 * The scope a source is lowered in (LowerContext sourceAtRow) and the holding of the nodes restricted to its row it
 * opened there (openRowCtes), whose CTEs lead its query once lowered.
 */
export interface Placed {
	readonly env: Env
	readonly holding: CteHolding<RelNode>
}

/** A source lowered in `env` as it stands, holding nothing. */
const placedAt = (env: Env) => (): Placed => ({ env, holding: { kind: "correlated" } })

/** The innermost correlated scope a query is lowered in (Scope `within`): none, a LATERAL derived table, or a sub-link. */
type Within = "statement" | "lateral" | "sublink"

/** The correlated scope a subject's statement stands in where its caller places it (`rootSublinkDepth`). */
const rootWithin = (subject: ConservativeOptions["subject"]): Within =>
	rootSublinkDepth(subject) > 0 ? "sublink" : "statement"

/** Where a lowering's first statement starts naming: a read-back's start and a membership's, every other statement's
 * r1 and c1. */
const firstStart = (options: ConservativeOptions): NameSupplyStart =>
	options.subject.kind === "readBack" || options.subject.kind === "membership"
		? options.subject.start
		: freshNames

/**
 * A lowering's scope inside a correlated scope (sql/ast.ts CorrelatedScope), a sub-link or a LATERAL derived table,
 * which LowerContext inSublink and inLateral alone return: every one a lowering builds takes its query through one, so no
 * query lowered outside it, whose WITH would be derived again at each outer row it reads, stands in one.
 */
export type CorrelatedContext = LowerContext & CorrelatedScope

/** LowerContext inSublink's and inLateral's mint of its CorrelatedContext. */
const inCorrelatedScope = nominal<LowerContext, CorrelatedContext>()

/**
 * The state one conservative lowering threads through its per-kind plug-ins.
 *
 * Every node lowers to a query whose output columns are the node's heading, position by position (a zero-column
 * heading carries one private boolean `true`, so the unit tuple is a row). A consumer reads an input as a
 * derived table with a fresh r<n> alias and a fresh c<n> column list, so no generated name is ever
 * defined twice in a statement and every reference is qualified.
 *
 * A node holds its inputs and expressions themselves (ir/rel.ts), so a plug-in reads them as fields. Column references
 * in the IR name the node whose heading supplies the column by its label (ir/expr.ts). An environment maps the label
 * of each node in scope to the SQL expressions of its columns: a node's own expressions see its inputs, and a
 * correlated source also sees the outer nodes it names, which is what makes it LATERAL. A reference to a node outside
 * the environment is MalformedDescription: the IR promised a scope it does not have.
 *
 * Plug-ins report a refusal by throwing a Refusal (core/canonical.ts), which the entry point turns into a Result, so
 * the pass itself never throws.
 *
 * Set by the constructor, and by #within for an extended scope, which shares its lowering's state.
 */
export class LowerContext {
	readonly dag: ValidDag
	/**
	 * The headings its statements read of the DAG's sources the last prune narrowed beside it (ir/narrowing.ts): every
	 * read of a source's columns, a scan's targets and a reader's names for them, reads them through it.
	 */
	readonly narrowing: Narrowing
	readonly options: ConservativeOptions
	readonly names: PhysicalNames
	#shared: Shared
	#scope: Scope

	constructor(
		dag: ValidDag,
		narrowing: Narrowing,
		options: ConservativeOptions,
		dispatch: NodeDispatch,
		holding: EvaluationHolding,
		carrying: Carrying
	) {
		this.dag = dag
		this.narrowing = narrowing
		this.options = options
		this.names = options.names
		this.#shared = {
			supply: new NameSupply(firstStart(options)),
			statement: { kind: "query", params: new StatementParams<never>() },
			evaluations: hostsNone,
			free: new Map(),
			scopes: new Lazy(),
			templates: templatesOf(options.subject),
			fieldNumbers: new FieldNumbers(),
			evaluationKeys: new Lazy(),
			index: new Lazy(),
			copies: new Lazy(),
			indexVisits: 0
		}
		this.#scope = {
			sublinkDepth: rootSublinkDepth(options.subject),
			within: rootWithin(options.subject),
			rowCtes: new Set(),
			feedback: new Map(),
			dispatch,
			sharing: "unframed",
			evaluations: "unhosted",
			holding,
			carrying,
			once: noneOnce
		}
	}

	/**
	 * This lowering in `scope`: the same statement and memo, so a subtree lowered in it allocates the statement's
	 * names and placeholders.
	 */
	#within(scope: Scope): LowerContext {
		const cx = new LowerContext(
			this.dag,
			this.narrowing,
			this.options,
			scope.dispatch,
			scope.holding,
			scope.carrying
		)
		cx.#shared = this.#shared
		cx.#scope = scope
		return cx
	}

	get supply(): NameSupply {
		return this.#shared.supply
	}

	get params(): Placeholders {
		return this.#shared.statement.params
	}

	/** The recursions being lowered around the query, by the Recursive's label. */
	get feedback(): ReadonlyMap<NodeId, Feedback> {
		return this.#scope.feedback
	}

	get sublinkDepth(): number {
		return this.#scope.sublinkDepth
	}

	/**
	 * Where the query being lowered holds what it reads more than once at keys (CteHolding): a region's key sets and the
	 * nodes its walks reach twice, a row site's, an existence test's sets at its left side's keys, its own WITH at its
	 * statement's root alone. Inside a correlated scope a set at keys the outer row does not fix would be derived again
	 * at each outer row, so none opens there: one that reaches a LATERAL derived table anyway, through a closure over a
	 * context outside it, is refused as the LATERAL's query is built (holds).
	 */
	openCtes<K>(): CteHolding<K> {
		return this.#scope.within === "statement"
			? { kind: "query", table: freshCtes() }
			: { kind: "correlated" }
	}

	/**
	 * Where the query being lowered holds nodes restricted to the outer row it reads at several reads (CteHolding): a row
	 * site's (lower/shapes/region readAt) and a restriction walk's (lower/shapes/semi-join atRowWalk), each node at the
	 * values the rows before it bind, its own WITH, its CTEs leading the query through leadRowCtes, as a call's
	 * evaluation's held fold (lower/shapes ShapeState withHeldCtes, cte-policy holderOf rule 3b) and a conservative
	 * share frame (lower/conservative/dispatch.ts framed) lead theirs: each node derived once for each outer row, as one
	 * read of it there would be, and read by every read of it there (sql/ast.ts LateralHolds `outerRow`). None inside a
	 * sub-link, at any depth, where each read is lowered where it stands (test/support/oracle/verify/correlated.ts).
	 */
	openRowCtes(): CteHolding<RelNode> {
		return this.#scope.sublinkDepth === 0
			? { kind: "query", table: freshCtes() }
			: { kind: "correlated" }
	}

	/**
	 * A recursion's WITH RECURSIVE of `cte` alone, its seed and its term at the values in scope, a holding of the outer
	 * row's nodes where it stands inside a LATERAL derived table (`#holds`): derived once for each outer row it reads.
	 */
	heldRecursion(cte: Cte): WithClause {
		this.#scope.rowCtes.add(cte)
		return { kind: "ctes", recursive: true, ctes: [cte] }
	}

	/** `query` with the CTEs of a holding of nodes restricted to the outer row (openRowCtes) leading its WITH. */
	leadRowCtes<Q extends { readonly with: With }>(query: Q, ctes: Iterable<Cte>): Q {
		const leading = [...ctes]
		for (const cte of leading) {
			this.#scope.rowCtes.add(cte)
		}
		return withLeading(query, leading)
	}

	/**
	 * The query of a LATERAL derived table `child` builds in the scope inside it (inLateral, sql/build.ts correlatedQuery),
	 * so it opens no key set's holding (openCtes), and what it holds of the outer row (`#holds`): the one way a lowering
	 * builds a LATERAL derived table's query (LowerContext wrapLateral, sourceLateral, sourcePerValue).
	 */
	lateralQuery(child: (inside: CorrelatedContext) => OperandSelect): BuiltLateral {
		const inside = this.inLateral()
		const query = correlatedQuery(inside, child)
		return { query, holds: inside.#holds(query) }
	}

	/**
	 * What `query`, built in this scope, a LATERAL derived table's, holds of the outer row (sql/ast.ts LateralHolds):
	 * `outerRow` where a WITH at its level (its own, a CTE body's, a set arm's or a derived table's that is not LATERAL,
	 * never a correlated scope's inside it, which records its own) holds a CTE, each one a holding of nodes restricted to
	 * the outer row led (leadRowCtes) or a recursion's (heldRecursion), and `nothing` where none does. Any other CTE
	 * there is a set at keys the outer row does not fix, which no LATERAL holds: an internal compiler error.
	 */
	#holds(query: OperandSelect): LateralHolds {
		const withs = levelWiths(query)
		for (const w of withs) {
			for (const cte of w.ctes) {
				if (!this.#scope.rowCtes.has(cte)) {
					defect(
						`a CTE ${cte.name} in a LATERAL derived table that no holding of the outer row's nodes led: a set at keys the outer row does not fix, derived again at each outer row`
					)
				}
			}
		}
		return withs.length > 0 ? "outerRow" : "nothing"
	}

	/**
	 * The scope inside a sub-link (EXISTS, a scalar sub-query, an ARRAY) of the query being lowered (CorrelatedContext):
	 * the one context a sub-link builder (sql/build.ts exists, notExists, subquery, arrayInside, amongInside) builds its
	 * query in, whose query opens no WITH of its own (openCtes).
	 */
	inSublink(): CorrelatedContext {
		return this.#entered(this.#scope.sublinkDepth + 1, "sublink")
	}

	/**
	 * The scope inside a LATERAL derived table of the query being lowered (CorrelatedContext): the one context the
	 * LATERAL builder (sql/build.ts correlatedQuery; wrapLateral, sourceLateral) builds its query in, whose query opens no
	 * WITH of its own (openCtes). A subquery in FROM is no sub-link, so a recursion's feedback scan may stand in it
	 * (`sublinkDepth`).
	 */
	inLateral(): CorrelatedContext {
		return this.#entered(this.#scope.sublinkDepth, "lateral")
	}

	/** The scope inside a correlated scope of kind `within` entered from this one, at `sublinkDepth`. */
	#entered(sublinkDepth: number, within: Within): CorrelatedContext {
		return inCorrelatedScope(
			this.#within({
				...this.#scope,
				sublinkDepth,
				within,
				rowCtes: new Set()
			})
		)
	}

	/** The scope of a recursion's term, whose SelfRef scans `cte`, its columns paired with the state columns. */
	withFeedback(
		recursive: NodeOf<"Recursive">,
		cte: string,
		columns: ReadonlyArray<NamedColumn>
	): LowerContext {
		const feedback = new Map(this.#scope.feedback)
		feedback.set(recursive.id, { cte, columns, sublinkDepth: this.#scope.sublinkDepth, reads: 0 })
		return this.#within({ ...this.#scope, feedback })
	}

	/** The scope whose nodes lower through `dispatch`. */
	withDispatch(dispatch: NodeDispatch): LowerContext {
		return this.#within({ ...this.#scope, dispatch })
	}

	/**
	 * This lowering at the root of its statement, its nodes lowered through `dispatch`: inside no sublink, recursion,
	 * share frame or evaluation host, the statement's own evaluations alone found (hostStatementEvaluations), and no node
	 * lowered as a scope it is read in lowers it (withLowering). A WITH entry of the statement stands outside every
	 * scope of the query that first reads it, and is lowered here.
	 */
	atStatementRoot(dispatch: NodeDispatch): LowerContext {
		return this.#within({
			sublinkDepth: rootSublinkDepth(this.options.subject),
			within: rootWithin(this.options.subject),
			rowCtes: new Set(),
			feedback: new Map(),
			dispatch,
			sharing: "unframed",
			evaluations: "unhosted",
			holding: this.#scope.holding,
			carrying: this.#scope.carrying,
			once: this.#scope.once
		})
	}

	/** The scope whose node `node` lowers through `lower`, and every other node as this scope's dispatch lowers it. */
	withLowering<K extends RelKind>(node: NodeOf<K>, lower: NodeLowerer<K>): LowerContext {
		const dispatch = this.#scope.dispatch
		return this.withDispatch((n, cx, env) =>
			n === node ? lower(node, cx, env) : dispatch(n, cx, env)
		)
	}

	/**
	 * Where the statement computes `node` once and reads it there (Scope `once`): the columns of its key set (a share it
	 * holds at keys, or a union or a fold in place at its key set), read there wherever the statement reads it, never
	 * derived again at a reader's values; none, whole (a share of every row), which a reader binding it at values derives
	 * again there unless it is computed apart (lower/shapes/region heldChain); or undefined, nowhere once.
	 */
	computedAt(node: RelNode): ComputedAt {
		return this.#scope.once(node)
	}

	/**
	 * Whether a read of `node` at values reads the statement's one evaluation of it and keeps its rows at them (`keptAt`):
	 * the statement computes it once whole (`computedAt`, a CTE or a carrier of every row it delivers), at rows the
	 * statement's own values bound (cte-policy restrictedByValues), so a filter of that evaluation is what a derivation
	 * at the values would deliver, at the cost of rows the call already pays for; and it is no node that restricts its
	 * rows inside (`restrictsInside`), whose lowering, not a filter over it, places a restriction, so one is derived at
	 * the values where a restriction reaches it, as before. Every restriction walk under the statement stops at such a
	 * node (share/keys.ts restrictionWalk), and the statement's dispatch reads it there however it is restricted
	 * (share/statements.ts StatementSharing), never deriving its sub-query again at a reader's values.
	 */
	readsEvaluation(node: RelNode): boolean {
		return this.computedAt(node)?.length === 0 && restrictedByValues(node) && !restrictsInside(node)
	}

	/** The scope whose statement computes the nodes `once` names once, at the key sets it gives (computedAt). */
	withComputedAt(once: (node: RelNode) => ComputedAt): LowerContext {
		return this.#within({ ...this.#scope, once })
	}

	/** The innermost share frame the query being lowered is inside, undefined outside every frame. */
	get sharing(): Frames {
		return this.#scope.sharing
	}

	/** The scope whose queries are lowered inside `frame`. */
	withSharing(frame: ShareFrame): LowerContext {
		return this.#within({ ...this.#scope, sharing: frame })
	}

	/**
	 * The scope whose field reads find their calls' evaluations in `lookup` first, then in the hosts around it and the
	 * statement's.
	 */
	withEvaluations(lookup: EvaluationLookup): LowerContext {
		return this.#within({
			...this.#scope,
			evaluations: { outer: this.#scope.evaluations, evaluation: lookup }
		})
	}

	/**
	 * `build`'s query of `call`'s evaluation in the scope `env`, holding what the lowering's plan holds there
	 * (EvaluationHolding).
	 */
	evaluationOf<Q extends OperandSelect>(call: NodeOf<"Call">, env: Env, build: () => Q): Q {
		return this.#scope.holding(call, this, env, build)
	}

	/** The templates the lowering's keys and digests read (`templatesOf`). */
	get templates(): DagTemplates {
		return this.#shared.templates
	}

	/** The numbers every expression of the statement is interned by (expr/share.ts FieldNumbers). */
	get fieldNumbers(): FieldNumbers {
		return this.#shared.fieldNumbers
	}

	/** The evaluation key of `read`, a read of a field of a call (call/keys.ts EvaluationKeys). */
	evaluationKey(read: NodeOf<"Call">): string {
		return this.#shared.evaluationKeys
			.read(() => new EvaluationKeys(this.dag, this.narrowing, this.#shared.templates))
			.of(read)
	}

	/**
	 * What the lowering asks of its DAG about a node beside the node itself (dag-index.ts DagIndex): built at its first
	 * question, and every later question of every scope and statement of the lowering read off it.
	 */
	get index(): DagIndex {
		return this.#shared.index.read(() => {
			const index = new DagIndex(this.dag)
			this.#shared.indexVisits += index.visited
			return index
		})
	}

	/** How many nodes the lowering's builds of its index (`index`) visited: the DAG's nodes once, whatever it asks. */
	get indexVisits(): number {
		return this.#shared.indexVisits
	}

	/**
	 * The evaluation of the call of evaluation key `key` a query around the scope hosts: the innermost host's that holds
	 * it, undefined where none does, so the read evaluates the call itself.
	 */
	hostedEvaluation(read: NodeOf<"Call">, key: string, env: Env): HostedEvaluation | undefined {
		for (let host = this.#scope.evaluations; host !== "unhosted"; host = host.outer) {
			const hosted = host.evaluation(read, key, this, env)
			if (hosted !== undefined) {
				return hosted
			}
		}
		return this.#shared.evaluations(read, key, this, env)
	}

	/**
	 * The statement being lowered hosts the evaluations `lookup` holds, after every host of the scopes inside it: its
	 * builder states them once it begins it, and emits the WITH entries they define.
	 */
	hostStatementEvaluations(lookup: EvaluationLookup): void {
		this.#shared.evaluations = lookup
	}

	/**
	 * The next statement of a query or a page, its placeholders `params`, naming past the last one's names: no two
	 * statements of one lowering define one generated name, so any of them can be parts of one statement (a riding
	 * read-back's of the write statement it rides, ReadBackLowering start; a conservative program's of its one statement,
	 * shapes/index.ts partedConservative). Placeholders never cross statements.
	 */
	beginStatement(params: Placeholders): void {
		this.beginStatementWith(this.#shared.supply.past(), params)
	}

	/** The next statement of a query or a page, naming from `start`, its placeholders `params`. */
	beginStatementWith(start: NameSupplyStart, params: Placeholders): void {
		this.#shared.supply = new NameSupply(start)
		this.#shared.statement = { kind: "query", params }
		this.#shared.evaluations = hostsNone
	}

	/**
	 * The next statement of a write, naming from `start`, its placeholders `params`, which its member slots read: the
	 * one supply its builders and its lowered members name from (write/insert/statement.ts beginStatement).
	 */
	beginWriteStatement(start: NameSupplyStart, params: WriteParams): void {
		this.#shared.supply = new NameSupply(start)
		this.#shared.statement = { kind: "write", params }
		this.#shared.evaluations = hostsNone
	}

	/**
	 * The array placeholders of the enumerated member slot `slot` of `relation`, its columns those `allocate` gives at
	 * the first use. A member slot is a write's: outside a write statement, which fills it, it is UnsupportedOperation,
	 * as a Delta outside a write program is.
	 */
	member(
		slot: ParamId,
		relation: string,
		allocate: () => ReadonlyArray<RelationColumn>,
		at: string
	): NonEmptyReadonlyArray<MemberParamSlot> {
		const statement = this.#shared.statement
		switch (statement.kind) {
			case "write":
				return statement.params.member(slot, relation, allocate)
			case "query":
				return refuseGap(at, { kind: "memberSlot", slot, relation })
		}
	}

	/**
	 * The array placeholders of a stratum's nested rows of `relation`, its columns those `allocate` gives at the first use.
	 * Nested rows are a write's: outside a write statement, which fills them, they are UnsupportedOperation.
	 */
	nestedRows(
		stratum: StratumAt,
		relation: StoredRelationName,
		rows: FilledRows,
		allocate: () => NestedPrefix,
		at: string
	): NonEmptyReadonlyArray<NestedRowsParamSlot> {
		const statement = this.#shared.statement
		switch (statement.kind) {
			case "write":
				return statement.params.nestedRows(stratum, relation, rows, allocate)
			case "query":
				return refuseGap(at, { kind: "nestedRows", relation, stratum })
		}
	}

	/**
	 * The carrier of the relation parameter `param` its ChangeSet binds to a query (InputSet `bound`), which its write
	 * program fills once before the first stratum of the part that bound it: a write statement's or a read-back's, whose
	 * subject names it. Outside
	 * a write program, or for a parameter its program holds in no carrier, it is UnsupportedOperation, as a Delta outside
	 * a write program is.
	 */
	boundRows(param: ParamId, at: string): BoundCarrier {
		const subject = this.options.subject
		switch (subject.kind) {
			case "write":
			case "readBack": {
				const bound = subject.bound(param)
				if (bound !== undefined) {
					return bound
				}
				break
			}
			case "query":
			case "membership":
			case "ruleRegion":
			case "violationProbe":
				break
		}
		return refuseGap(at, { kind: "boundParam", param })
	}

	/**
	 * The value of each field of a write filter's membership row, by the field's name, as the membership's caller names
	 * it. A row is a membership's: outside the membership that names it, it is UnsupportedOperation, as a Delta outside
	 * a write program is.
	 */
	membershipRow(at: string): (field: string) => Expr {
		const subject = this.options.subject
		switch (subject.kind) {
			case "membership":
				return subject.row
			case "query":
			case "write":
			case "ruleRegion":
			case "violationProbe":
			case "readBack":
				return refuseGap(at, { kind: "filterRow" })
		}
	}

	/**
	 * The set of `node`'s rows `targets` deliver, in its heading's order, over `from` where `where` holds: the one
	 * boundary every lowerer puts on a node's own rows, a set of facts by their identity (ir/compare.ts factSet), -0 and
	 * +0 at otherwise equal columns two of them. A float a merge may take is the canonical zero the checker gave it
	 * (check/merge.ts), +0 alone, which the identity splits no further; a float that is one fact's field keeps its sign,
	 * a relation parameter's -0 and +0 two facts, as a write's statement forms a member's (write/insert/input.ts
	 * inputSet), which SELECT DISTINCT, under PostgreSQL's equality, would merge into the one its plan meets first.
	 */
	setOf(
		node: RelNode,
		targets: NonEmptyReadonlyArray<Target>,
		from: ReadonlyArray<FromItem>,
		where: ReadonlyArray<Expr>
	): SetCore {
		const columns = this.narrowing.heading(node).flatMap((c, at) => {
			const read = targets[at]
			return read === undefined ? [] : [{ target: read, type: c.type }]
		})
		return isNonEmpty(columns) ? factSet(columns, from, where) : distinctCore(targets, from, where)
	}

	/**
	 * The set union of a union node's arms, each projected onto its heading (union/arms.ts armCores): UNION, under
	 * PostgreSQL's equality, off a write's fact spine, where every float of an arm beside another is the canonical zero
	 * the checker gave it (check/merge.ts `always`), so UNION merges no two facts; on it, the arms' UNION ALL formed into
	 * one set of facts by their identity (setOf), so a member's -0 and +0 at otherwise equal fields stay two facts.
	 */
	unionOf(node: NodeOf<"Union">, arms: NonEmptyReadonlyArray<SelectCore>): Select {
		if (!this.#onFactSpine(node)) {
			return select(
				setBodyOf(setOp("UNION", arms), "a set union over at least two arms, or one set arm")
			)
		}
		const all = this.wrap(operandSelect(operandUnionAll(arms)), node.heading, {
			kind: "node",
			node: node.id
		})
		return select(this.setOf(node, headingTargets(node.heading, all.map), [all.item], []))
	}

	/** Whether `node` is on the fact spine of the write this lowers (factSpine): none is, off a write's members. */
	#onFactSpine(node: RelNode): boolean {
		switch (this.options.subject.kind) {
			case "write":
				return factSpine(this.dag).has(node)
			case "query":
			case "ruleRegion":
			case "violationProbe":
			case "readBack":
			case "membership":
				return false
		}
	}

	/**
	 * The query of a node, output columns in heading order, as the scope's dispatch lowers it; at the values `env`
	 * restricts it to where it does (`restrictedEnv`), its rows read apart and kept at them.
	 */
	lower(node: RelNode, env: Env): OperandSelect {
		return this.keptAt(node, this.#scope.dispatch(node, this, env), env)
	}

	/**
	 * `query`, `node`'s rows, kept at the values `env` restricts it to where its lowering holds none of them itself
	 * (`restrictsInside`) and no node under it holds them already (`heldUnder`): read apart and filtered; as it is
	 * where `env` restricts it to none, or to none a node under it leaves to it. A node held once (`restrictedRead`) is
	 * kept so inside its CTE too, which its every read reads, whatever dispatch reads it.
	 */
	keptAt(node: RelNode, query: OperandSelect, env: Env): OperandSelect {
		const placed = env.restricted.get(node)
		if (placed === undefined || restrictsInside(node)) {
			return query
		}
		/** What a node under it holds already it holds, so its fence restates none of it (heldUnder). */
		const held = heldBelow(env, node, placed)
		const restriction = placed.filter((e) => !held.includes(e))
		if (restriction.length === 0) {
			return query
		}
		const heading = this.narrowing.heading(node)
		const rows = this.wrap(query, heading, { kind: "node", node: node.id })
		const r = equalitiesOver(this, heading, rows.map, restriction)
		return operandSelect(
			withAmong(keyedRead(headingTargets(heading, rows.map), [rows.item], r.conditions), r.among)
		)
	}

	/**
	 * Whether lowering `node` would scan the working table of a Recursive being lowered: whether its inputs reach a
	 * SelfRef with an active feedback relation.
	 *
	 * The array iterator reads the length at every step, so the inputs pushed below are visited too.
	 */
	readsFeedback(node: RelNode): boolean {
		if (this.feedback.size === 0) {
			return false
		}
		const seen = new Set<RelNode>([node])
		const queue = [node]
		for (const queued of queue) {
			if (queued.kind === "SelfRef" && this.feedback.has(queued.recursive)) {
				return true
			}
			for (const input of inputsOf(queued)) {
				if (!seen.has(input)) {
					seen.add(input)
					queue.push(input)
				}
			}
		}
		return false
	}

	/**
	 * `left = right` for two values of `type`, at the operator its type resolves (ir/compare.ts operatorSchemaOf). Every
	 * binding, constant, equality, correlation, stitch and delivery check a lowering emits compares through it.
	 */
	equal(type: ScalarType, left: Expr, right: Expr): Expr {
		return typedEq(type, left, right, this.names)
	}

	relationAlias(origin: NameOrigin): string {
		return this.supply.relation(origin)
	}

	/** One fresh column per name, paired with it. */
	freshColumns(names: ReadonlyArray<string>, origin: NameOrigin): ReadonlyArray<NamedColumn> {
		return names.map((name) => ({ name, column: this.supply.column(origin) }))
	}

	/** A lowered query read as a derived table with a fresh alias and column list. `heading` names its outputs. */
	wrap(query: OperandSelect, heading: Heading, origin: NameOrigin): InputSource {
		return this.#wrapNamed(outputNames(heading), origin, (columns, alias) =>
			derived(namedQuery(query, columns), alias)
		)
	}

	/**
	 * wrap, a LATERAL derived table as `lateral` states (sql/ast.ts LateralReads), its query one built in the scope inside
	 * it (sql/build.ts correlatedQuery over inLateral), so it opens no WITH there.
	 */
	wrapLateral(
		query: BuiltLateral,
		heading: Heading,
		origin: NameOrigin,
		lateral: LateralReads
	): InputSource {
		return this.#wrapLateral(query, outputNames(heading), origin, lateral)
	}

	/** A query built inside a LATERAL derived table, read as one whose columns are `names` (`#wrapNamed`). */
	#wrapLateral(
		query: BuiltLateral,
		names: ReadonlyArray<string>,
		origin: NameOrigin,
		lateral: LateralReads
	): InputSource {
		return this.#wrapNamed(names, origin, (columns, alias) =>
			lateralDerived(
				rewrittenLateral(query, (q) => namedQuery(q, columns)),
				alias,
				lateral
			)
		)
	}

	/** A derived table `item` makes of its columns and alias, whose columns are `names`, each under a fresh column. */
	#wrapNamed(
		names: ReadonlyArray<string>,
		origin: NameOrigin,
		item: (columns: ReadonlyArray<string>, alias: string) => DerivedTable
	): InputSource {
		const named = this.freshColumns(names, origin)
		const columns = named.map((n) => n.column)
		const alias = this.supply.relation(origin)
		return {
			item: item(columns, alias),
			alias,
			columns,
			map: namedMap(alias, named)
		}
	}

	/** A node lowered and read as a derived table. */
	source(node: RelNode, env: Env): InputSource {
		return this.#sourceOf(node, placedAt(env), false, (query) => query)
	}

	/**
	 * source, read apart: its query fenced where PostgreSQL would pull it up (sql/pull-up.ts fenced), so no printing
	 * flattens it into the level that reads it, and that level's binding alone decides how it joins it (sql/bind.ts
	 * derivedEntry): per row where the rows before it bound the work (EntryRows), after one row at once, after rows an
	 * index search reached where every stored read of its level reaches its rows through its own indexes (`#reach`),
	 * after a whole read only at their keys; else derived once and joined as a set.
	 */
	apart(node: RelNode, env: Env): InputSource {
		return this.#sourceOf(node, placedAt(env), false, (q) => fenced(q, "barrier"))
	}

	/**
	 * source, a LATERAL derived table, derived again for each row before it, lowered in the scope inside it (inLateral),
	 * so a reader whose rows before it repeat no value it reads derives it once a value (an attachment's child, beside
	 * its parent keys' set, deliver.ts parentKeysSource); a node whose rows carry columns beside its heading (Carrying)
	 * read with them, each in its map under its carried name, where the scope reads the node whole: a restriction stands
	 * on the node as it is lowered (`lower`), which its carried rows would not keep.
	 */
	sourceLateral(node: RelNode, env: Env): InputSource {
		return this.#sourceOf(node, placedAt(env), true, (query) => query)
	}

	/** sourceLateral, LATERAL as `#lateralOf` reads it: a rule's read at the values of the rows `before` it. */
	sourcePerValue(node: RelNode, env: Env, before: RowsBefore): InputSource {
		return this.#sourceOf(node, placedAt(env), this.#lateralOf(node, before), (query) => query)
	}

	/**
	 * sourceLateral (`before` none) or sourcePerValue, its node read in the scope `placed` makes of the context inside
	 * the LATERAL (inside), a row site's at the values of the rows before it, holding there the nodes under it it reads
	 * twice at them (`placed` holding, opened by openRowCtes), which lead its query (leadRowCtes): each a node
	 * restricted to the outer row, derived once for each row before it.
	 */
	sourceAtRow(
		node: RelNode,
		before: RowsBefore | "each",
		placed: (inside: LowerContext) => Placed
	): InputSource {
		return this.#sourceOf(
			node,
			placed,
			before === "each" ? true : this.#lateralOf(node, before),
			(query) => query
		)
	}

	/**
	 * A node's derived table, LATERAL as `lateral` states, its query, the node's lowering or its carried rows, read
	 * through `stated`, built in the scope inside it where it is LATERAL, in the scope `placed` makes of the context it
	 * is lowered in, the CTEs its holding defined leading its query.
	 */
	#sourceOf(
		node: RelNode,
		placed: (cx: LowerContext) => Placed,
		lateral: Lateral,
		stated: (query: OperandSelect) => OperandSelect
	): InputSource {
		const origin = { kind: "node", node: node.id } as const
		const heading = outputNames(this.narrowing.heading(node))
		let names = heading
		/** The node's query lowered in `cx`, its carried rows where it carries columns, which name its columns. */
		const read = (cx: LowerContext): OperandSelect => {
			const { env, holding } = placed(cx)
			const carried = env.restricted.has(node) ? undefined : cx.#scope.carrying(node, cx, env)
			if (carried === undefined) {
				const query = stated(cx.lower(node, env))
				return cx.leadRowCtes(query, heldCtes(holding))
			}
			names = [...heading, ...carried.carried]
			return stated(carried.query)
		}
		if (lateral === false) {
			const query = read(this)
			return this.#wrapNamed(names, origin, (columns, alias) =>
				derived(namedQuery(query, columns), alias)
			)
		}
		return this.#wrapLateral(this.lateralQuery(read), names, origin, lateral)
	}

	/**
	 * How a rule's source read LATERAL reads the rows `before` it (sql/ast.ts Lateral): not at all where there are none
	 * (`none`); else again for each row, n rows n evaluations, each its descents and the rows at its value, at most n × h
	 * pages beyond those rows for an index of height h, where a cache keyed by their d distinct values reads d × h + n, a
	 * bet the planner makes on its estimates and its cache's size that wins by h pages a repeated value where an
	 * evaluation delivers every row it reads (ir/delivered.ts deliversEveryRowRead), and that no cache wins where the rows
	 * hold each value once (`distinct`); once for each distinct value of what it reads of them (`perValue`) where they may
	 * repeat one (`repeating`) and an evaluation may read a row it does not deliver, so rows repeating a value read such
	 * rows once (a filter the rows it tests away, a take bound at its rows' values its first k, lower/shapes/take
	 * takeShape), and each value is of a type a hash class serves (scalar/registry.ts "hashing"), the values PostgreSQL
	 * keys its cache by.
	 */
	#lateralOf(node: RelNode, before: RowsBefore): Lateral {
		return before === "repeating" &&
			!deliversEveryRowRead(node) &&
			this.#outerColumns(node).every((e) => hasCapability(e.type, "hashing"))
			? "perValue"
			: before !== "none"
	}

	/**
	 * The stored columns a scalar expression subtree of `node` reads from nodes outside its own subtree, by the label
	 * of the node: the outer references that make a source correlated (`#outerColumns`).
	 */
	freeRefs(node: RelNode): OuterRefs {
		const known = this.#shared.free.get(node)
		if (known !== undefined) {
			return known
		}
		const free = new Map<NodeId, Set<FieldName>>()
		for (const e of this.#outerColumns(node)) {
			const set = free.getOrInsertComputed(e.column.node, () => new Set<FieldName>())
			set.add(e.column.name)
		}
		this.#shared.free.set(node, free)
		return free
	}

	/**
	 * Each reference a scalar expression subtree of `node` makes to a column of a node outside its own subtree.
	 * Feedback edges are names and are not followed.
	 */
	#outerColumns(node: RelNode): ReadonlyArray<Extract<ScalarExpr, { readonly kind: "column" }>> {
		const reach = new Set<RelNode>([node])
		const labels = new Set<NodeId>([node.id])
		const queue = [node]
		for (const queued of queue) {
			for (const input of inputsOf(queued).filter((i) => !reach.has(i))) {
				reach.add(input)
				labels.add(input.id)
				queue.push(input)
			}
		}
		return exprClosure(queue.flatMap((n) => exprsOf(n))).filter(
			(e): e is Extract<ScalarExpr, { readonly kind: "column" }> =>
				e.kind === "column" && !labels.has(e.column.node)
		)
	}

	/**
	 * The first node of `node`'s class of copies (cte-policy copyClassesOf, rule 3d), over the DAG whole as its sources
	 * are read through the narrowing, worked out once for the lowering at the first question.
	 */
	copyFirst(node: RelNode): RelNode {
		return this.#shared.copies.read(() => copyClassesOf(this.dag, this.narrowing))(node)
	}

	/**
	 * The scope of `node` (ir/dag.ts nodeScopes): the columns of nodes outside it that its evaluation reads, which an
	 * environment must bind wherever it is lowered.
	 */
	scopeOf(node: RelNode): NodeScope {
		return this.#shared.scopes.read(nodeScopes).of(node)
	}

	/** The PostgreSQL type of a value of `t` (physicalTypeRef). */
	typeRef(t: ScalarType): TypeRef {
		return physicalTypeRef(this.names, t)
	}

	/**
	 * The type a declared parameter's value of `t` at `place` is cast to as its placeholder is bound: a declared domain,
	 * a pattern's the parameter's own pattern domain (ir/physical.ts paramDomain), and otherwise its base. PostgreSQL
	 * checks the value against the refinement as it binds it, before any row is read, and nothing on the host does, so
	 * its refinement travels with it and a refusal names its law or its parameter.
	 */
	paramTypeRef(t: ScalarType, place: ParamPlace): TypeRef {
		const regex = paramPattern(t)
		if (regex === undefined) {
			return this.typeRef(t)
		}
		const domain = this.names.paramDomain(place, regex)
		return { kind: "named", schema: domain.schema, name: domain.name, typmod: [], array: false }
	}

	/**
	 * The placeholder of the declared scalar parameter `param`, read as a value of `type`: cast to the type its declared
	 * type's values are checked against as they are bound (paramTypeRef), whatever type the expression reading it has,
	 * so every placeholder of a refined parameter is checked by PostgreSQL; an undeclared one is a malformed description.
	 * A parameter its served member binds to the database's clock is no slot but the reading itself (sql/ast.ts Expr
	 * clock), cast as its placeholder would be, so its domain judges the reading as it judges a caller's value.
	 */
	scalarParam(param: ParamId, type: ScalarType, at: string): Expr {
		const p = this.options.params.find((d) => d.id === param)
		switch (p?.kind) {
			case "scalar":
			case "clock":
				return this.scalarValue(p, type, this.paramTypeRef(p.type, { kind: "scalar", name: param }))
			case "pattern":
				return this.params.pattern(p.id)
			case "relation":
			case undefined:
				return refuseFault(at, { kind: "scalarParam", param })
		}
	}

	/**
	 * The declared scalar parameter `p` read as a value of `type`, cast to `ref`: its placeholder, or, where its served
	 * member binds it to the database's clock, the reading itself (sql/ast.ts Expr clock), which no call supplies.
	 */
	scalarValue(p: ScalarParamDecl, type: ScalarType, ref: TypeRef): Expr {
		return p.kind === "clock"
			? this.clockReading({ kind: "param", param: p.name }, p.unit, ref)
			: this.params.scalar(p.id, type, ref)
	}

	/**
	 * A reading of the database's clock for `of` in `unit`, cast to `type` (sql/ast.ts Expr clock), at the instant the
	 * program's declared parameters say: the call's transaction's, or, in a program that declares the clock's stated
	 * instant (a moved clock's compile, check/clock.ts sourcedParams), the instant's placeholder, one per statement however
	 * many readings it holds, so every reading of a call counts the one instant the call states.
	 */
	clockReading(of: ClockOf, unit: ClockUnit, type: TypeRef): Expr {
		const stated = this.options.params.find((d) => d.id === clockInstant.id)
		const instant: ClockInstant =
			stated === undefined
				? transactionInstant
				: { kind: "moved", at: this.params.scalar(stated.id, clockInstant.type, types.bigint) }
		return { kind: "clock", of, instant, unit, type }
	}

	/**
	 * What checks a declared relation parameter's array of `t` at `field` as it is bound (sql/ast.ts ArrayCheck): its
	 * refinement's domain, the one `paramTypeRef` casts a scalar parameter to, through which the array is cast before its
	 * base type, so PostgreSQL checks every element; nothing beyond its base type for an unrefined one.
	 */
	arrayCheck(t: ScalarType, param: string, field: string): ArrayCheck {
		const domain = this.paramTypeRef(t, { kind: "field", name: param, field })
		return sameTypeRef(domain, this.baseTypeRef(t)) ? baseCheck : { kind: "domain", domain }
	}

	/**
	 * The type with every refinement dropped: a domain's base, unrefined text. Input arrays, VALUES lists, literals
	 * and recursive state are cast to it; a value checked at compile time or already stored
	 * needs no domain check again.
	 */
	baseTypeRef(t: ScalarType): TypeRef {
		return physicalBaseType(this.names, t)
	}

	/**
	 * The type of a take or page bound parameter: its declaration's, which the checker states for every bound parameter
	 * (integer, or the wider type another use of the parameter fixes). It is the type its values are checked against as
	 * they are bound (paramTypeRef): a bound is never refined, since the checker refuses a domain's or a pattern's use
	 * of a parameter beside its integer use as a bound (check/params.ts ParamCell.use). An undeclared one is a malformed
	 * description, and so is one its member binds to the database's clock: a bound is a count of rows the call states,
	 * never an instant.
	 */
	boundParam(bound: TakeBound & { readonly kind: "param" }): Expr {
		const p = this.options.params.find((d) => d.id === bound.param)
		switch (p?.kind) {
			case "scalar":
				return this.params.scalar(bound.param, p.type, this.baseTypeRef(p.type))
			case "clock":
				return refuseFault("take bound", { kind: "clockTakeBound", param: bound.param })
			case "relation":
			case "pattern":
			case undefined:
				return refuseFault("take bound", { kind: "scalarParam", param: bound.param })
		}
	}

	boundExpr(bound: TakeBound): Expr {
		return bound.kind === "literal" ? lit.int(bound.k, types.bigint) : this.boundParam(bound)
	}
}

/** The pattern a declared parameter's own pattern domain checks of a value of `t`: refined text outside any domain. */
const paramPattern = (t: ScalarType): RegexRef | undefined =>
	t.domain === undefined && t.carrier === "text" ? regexOf(t.text) : undefined

/**
 * The PostgreSQL type of a value of `t`: a declared domain, a regex refinement's structural text domain, which the
 * installation holds for every refinement any artifact over it types a value by (ir/physical.ts PhysicalNames
 * textDomain), an extension's vector, or the builtin with its typmod, a closed id's smallint code and a set's bit(n)
 * among them. A closed id's value is no domain's: its column is its roster's domain, which checks a code where it is
 * stored, and a code computed or compared in a query is the smallint it is.
 */
export const physicalTypeRef = (names: PhysicalNames, t: ScalarType): TypeRef => {
	const { domain } = t
	if (domain !== undefined) {
		return qualifiedType(names.domain(domain.name))
	}
	const regex = t.carrier === "text" ? regexOf(t.text) : undefined
	return regex === undefined ? physicalBaseType(names, t) : qualifiedType(names.textDomain(regex))
}

/** The output names of a heading: its columns, or the unit marker (runtime/lower/tree.ts namesOrUnit). */
export const outputNames = (heading: Heading): NonEmptyReadonlyArray<string> =>
	namesOrUnit(heading.map((c) => c.name))

/**
 * The targets that read `heading` from a column map over a heading with its columns, in heading order; the unit marker
 * for a zero-column heading.
 */
export const headingTargets = (heading: Heading, map: ColumnMap): NonEmptyReadonlyArray<Target> =>
	isNonEmpty(heading) ? mapNonEmpty(heading, (c) => target(columnIn(map, c.name))) : unitTargets

/**
 * What a restricted column equals: one value (`equal`), a row's, a parameter's, a constant's, an expression over what
 * is in scope where the column is read; or a value of its key column `key` in one of the rows a CTE the statement holds
 * (`among`), together with the restriction's every other column among the same rows (AmongRows): an existence test's
 * right side at its left side's key tuples (semi-join/exists.ts atLeftKeys), each right column among the left side's
 * values of the column it is paired with, the pairs of one left row together. A walk of the restriction (share/keys.ts
 * restrictionWalk) carries it to the columns it reaches as it is, so a column among the rows is among them wherever it
 * is read, every node it reaches read at those rows alone, and the level that reads it holds the membership of its
 * columns' tuple in the rows' DISTINCT key tuples (restrictedBy), one computation of the statement, never one per row.
 */
export type ColumnValue =
	| { readonly kind: "equal"; readonly value: Expr }
	| { readonly kind: "among"; readonly rows: AmongRows; readonly key: string }

/**
 * The rows a restriction's columns are among together (ColumnValue `among`): those of the CTE `cte` names. A
 * restriction holds one, shared by its every column, so the columns of one restriction a level reads are one membership
 * of their tuple (restrictedBy), and those of two restrictions over the same CTE two.
 */
export interface AmongRows {
	readonly cte: string
}

/** A column equal to `value` (ColumnValue `equal`). */
export const equalTo = (value: Expr): ColumnValue => ({ kind: "equal", value })

/**
 * The relations a column's restriction reads: its value's, or the CTE whose rows it is among, which the query that
 * holds it defines, in scope at no WITH around that query.
 */
const valueRelations = (at: ColumnValue): ReadonlySet<string> =>
	at.kind === "equal" ? relationsRead(at.value) : new Set([at.rows.cte])

/**
 * Columns each equal to a value or among a CTE's rows (ColumnValue), one condition per entry. It is a list, never a map
 * from column to value, as an attachment's correlation is a list of pairs (ir/rel.ts Attach): a child column the
 * correlation pairs with two parent columns is equal to both, which holds only for a parent whose two columns agree.
 */
export type ColumnEqualities = ReadonlyArray<{
	readonly column: FieldName
	readonly value: ColumnValue
}>

/** No equality: a node read with every row (a fold's every group, a union's every row). */
export const noRestriction: ColumnEqualities = []

/**
 * A level's restriction (restrictedBy): the conditions its WHERE conjoins, and the memberships it holds beside them
 * (sql/ast.ts Among), which a core carries in its own field (sql/identity.ts withAmong), never as a condition.
 */
export interface LevelRestriction {
	readonly conditions: ReadonlyArray<Expr>
	readonly among: ReadonlyArray<Among>
}

/** A column of `type`, read as `column` where a level reads it, at its restriction `at` (restrictedBy). */
export interface RestrictedColumn {
	readonly type: ScalarType
	readonly column: Expr
	readonly at: ColumnValue
}

/**
 * The restriction of a level that reads the columns `entries` names (LevelRestriction): each column equal to its value
 * a condition at the operator its type resolves (LowerContext equal), in entry order; and the columns among one
 * restriction's rows (AmongRows) that read the same relations one membership, in the order of its first entry, of
 * their tuple in the DISTINCT tuples of their key columns the CTE holds, read under a fresh alias, each column
 * compared at its type's operator (ir/compare.ts operatorSchemaOf). The columns of two relations are two memberships,
 * each a search of its own relation at the rows' distinct values of its columns, a superset of the restriction's
 * tuples where it splits one, which the condition the restriction serves then meets exactly (semi-join/exists.ts
 * atLeftKeys).
 */
export const restrictedBy = (
	cx: LowerContext,
	entries: ReadonlyArray<RestrictedColumn>
): LevelRestriction => {
	interface Member {
		readonly column: RestrictedColumn
		readonly key: string
	}
	const conditions: Expr[] = []
	const groups: Array<{
		readonly rows: AmongRows
		readonly relations: string
		readonly first: Member
		readonly more: Member[]
	}> = []
	for (const e of entries) {
		const at = e.at
		if (at.kind === "equal") {
			conditions.push(cx.equal(e.type, e.column, at.value))
			continue
		}
		const relations = JSON.stringify([...relationsRead(e.column)].toSorted())
		const member = { column: e, key: at.key }
		const group = groups.find((g) => g.rows === at.rows && g.relations === relations)
		if (group === undefined) {
			groups.push({ rows: at.rows, relations, first: member, more: [] })
		} else {
			group.more.push(member)
		}
	}
	const among = groups.map((g): Among =>
		amongOf(cx.inSublink(), (inside) => {
			const members: NonEmptyReadonlyArray<Member> = [g.first, ...g.more]
			const h = inside.relationAlias(internal("among key"))
			return {
				columns: mapNonEmpty(members, (m) => ({
					expr: m.column.column,
					key: col(h, m.key),
					schema: operatorSchemaOf(inside.names, m.column.type)
				})),
				from: [cteRefAs(g.rows.cte, h)],
				where: []
			}
		})
	)
	return { conditions, among }
}

/** The restriction of columns of `heading`, each column read through `source` at its value (restrictedBy). */
export const equalitiesOver = (
	cx: LowerContext,
	heading: Heading,
	source: ColumnMap,
	equalities: ColumnEqualities
): LevelRestriction =>
	restrictedBy(
		cx,
		equalities.map((e) => ({
			type: columnType(heading, e.column),
			column: columnIn(source, e.column),
			at: e.value
		}))
	)

/**
 * The equalities of columns of `heading`, each read through `source` and equal to its value at the operator its type
 * resolves (LowerContext equal): a restriction of no membership, a level's conditions alone.
 */
export const equalitiesTo = (
	cx: LowerContext,
	heading: Heading,
	source: ColumnMap,
	equalities: ReadonlyArray<{ readonly column: FieldName; readonly value: Expr }>
): ReadonlyArray<Expr> =>
	equalities.map((e) =>
		cx.equal(columnType(heading, e.column), columnIn(source, e.column), e.value)
	)

/**
 * The equalities of an attachment's correlation: each child column of heading `child`, read through `source`, equal to
 * the parent column it is correlated with, read through `parent`.
 */
export const correlationEqualities = (
	cx: LowerContext,
	attach: NodeOf<"Attach">,
	child: Heading,
	source: ColumnMap,
	parent: ColumnMap
): ReadonlyArray<Expr> =>
	equalitiesTo(
		cx,
		child,
		source,
		attach.correlation.map((c) => ({ column: c.child, value: columnIn(parent, c.parent) }))
	)

/**
 * SELECT DISTINCT over one or more FROM items: the conservative set boundary, restricted by the conjunction of
 * `where`, which has no WHERE when it is empty.
 */
export const distinctSelect = (
	targets: NonEmptyReadonlyArray<Target>,
	from: ReadonlyArray<FromItem>,
	where: ReadonlyArray<Expr>
): Select => select(distinctCore(targets, from, where))

/** A heading's columns read through `map` as columns of a set of facts (ir/compare.ts FactColumn): each one's target and type. */
export const headingFacts = (heading: Heading, map: ColumnMap): ReadonlyArray<FactColumn> =>
	heading.map((c) => ({ target: target(columnIn(map, c.name)), type: c.type }))

/** `targets`, each reading the column of `heading` at its position, as columns of a set of facts (headingFacts). */
export const targetFacts = (
	heading: Heading,
	targets: ReadonlyArray<Target>
): ReadonlyArray<FactColumn> =>
	heading.map((c, at) => ({
		target: defined(targets[at], "a target for each column"),
		type: c.type
	}))

/**
 * The rows of `columns` over `from` where `where` holds as a set of facts (ir/compare.ts factSet), -0 and +0 at
 * otherwise equal columns two of them; of no column, the unit relation's.
 */
export const factSetCore = (
	columns: ReadonlyArray<FactColumn>,
	from: ReadonlyArray<FromItem>,
	where: ReadonlyArray<Expr>
): SetCore =>
	isNonEmpty(columns) ? factSet(columns, from, where) : distinctCore(unitTargets, from, where)

/**
 * A heading's columns read through `map` over `from` as a set of facts (factSetCore): an InputSet's, whose rows are a
 * parameter relation's facts, a set by their identity, so -0 and +0 are two of them as the host codec holds them
 * (codec/recordset.ts); a heading of no column is the unit relation's.
 */
export const factSetSelect = (
	heading: Heading,
	map: ColumnMap,
	from: ReadonlyArray<FromItem>
): Select => select(factSetCore(headingFacts(heading, map), from, []))

/**
 * The rows of `node` over the sources `from` where `where` holds, delivered by `targets`, which hold every column of
 * each source, each as it is, through the binary coercion, which keeps every value, or fixed by `where`: a filter's
 * heading, a renaming's, a region's every column bound. Two distinct rows of the sources then deliver two distinct
 * rows, so over sets no row repeats and the core stands under the proof `keyed`, the sets' whole headings (sql/ast.ts
 * RowsProof), with no deduplication; over rows that may repeat, it is the node's set boundary (LowerContext.setOf).
 */
export const wholeSelect = (
	cx: LowerContext,
	node: RelNode,
	from: ReadonlyArray<FromSource>,
	targets: NonEmptyReadonlyArray<Target>,
	where: ReadonlyArray<Expr>
): Select =>
	from.every(readsSet)
		? provedSelect("keyed", targets, from, where)
		: select(cx.setOf(node, targets, from, where))
