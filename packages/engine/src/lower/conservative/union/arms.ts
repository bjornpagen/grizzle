import {
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import type { TypeRef } from "#compiler/core/literal.ts"
import type { Heading, HeadingColumn, RelNode } from "#compiler/ir/rel.ts"
import { isRefined, type ScalarType } from "#compiler/ir/scalar.ts"
import {
	type ColumnMap,
	columnIn,
	type Env,
	type InputSource,
	type LowerContext
} from "#compiler/lower/conservative/context.ts"
import { deliveredOver, installedColumns } from "#compiler/lower/conservative/delivered-types.ts"
import type { Expr, Select, SelectCore, Target } from "#compiler/sql/ast.ts"
import {
	cast,
	core,
	provedCore,
	readsSet,
	sameTypeRef,
	select,
	setBodyOf,
	setOp,
	target,
	unitTargets
} from "#compiler/sql/build.ts"

/**
 * An expression delivered at `type`: unchanged when it already carries that type explicitly (a typed literal, a typed
 * parameter or a cast), otherwise cast to it.
 */
const typedAs = (e: Expr, type: TypeRef): Expr =>
	(e.kind === "literal" || e.kind === "param" || e.kind === "cast") && sameTypeRef(e.type, type)
		? e
		: cast(e, type)

/** One arm of a set operation as its statement reads it: its node, and its source there. */
export interface ArmSource {
	readonly node: RelNode
	readonly source: InputSource
}

/** One arm's targets, in its set operation's heading order, and the expression each delivers, by its column's name. */
export interface ArmColumns {
	readonly targets: NonEmptyReadonlyArray<Target>
	readonly delivered: ColumnMap
}

/**
 * The type an arm delivers its column `name` at in PostgreSQL: a projection's term's, a column it reads read through to
 * the column it names in its input, a filter's input's, and any other node's heading type, which its terms carry.
 */
const deliveredType = (node: RelNode, name: string, heading: ScalarType): ScalarType => {
	if (node.kind === "ProjectSet") {
		const out = node.out.find((o) => o.name === name)
		if (out === undefined) {
			return heading
		}
		const term = out.expr
		return term.kind === "column" && term.column.node === node.input.id
			? deliveredType(node.input, term.column.name, term.type)
			: term.pgType
	}
	if (node.kind === "Filter") {
		return deliveredType(node.input, name, heading)
	}
	return node.heading.find((c) => c.name === name)?.type ?? heading
}

/**
 * The columns of each arm of the one set operation `arms` combine on `heading`, by arm: its targets, read from its
 * source's column map in `heading` order, and the expression each delivers.
 *
 * Set-operation arms (UNION arms rename their columns position by position to the union's names).
 *
 * Each arm is read as a derived table and selected in the operation's heading order, by column name, so arms whose
 * headings list the same columns in different orders line up, and an arm that is a full query with its own clauses
 * never merges its ORDER BY or LIMIT into the set operation. A set-operation arm carries no aliases: the
 * operation takes its left arm's names, and the consumer renames positionally through its own column list.
 *
 * PostgreSQL types a set operation's column by its arms' types: the one type every arm delivers it at, a domain
 * included, and otherwise their common type, each domain among them read as its base. An arm reading a stored refined
 * field delivers its domain, while an arm of a literal, a VALUES or input array column or a recursive state delivers the
 * base type, and an arm's term a type subsumes stands bare under it (ir/scalar.ts subsumes: a domain's value under its
 * base's column), so arms of one domain resolve to that domain and arms of two refinements of one base to the base.
 *
 * A column every arm delivers at the column's own type (context.ts typeRef: its domain, its pattern's text domain, or
 * its base), as PostgreSQL resolves the arm's term (delivered-types.ts deliveredOver), stands bare in every arm, so the
 * operation delivers it at that type and nothing reading it casts it again: a reader's equality on it reaches each arm's
 * stored column as it is, which an index of the column serves, where a cast of the operation's column to its domain is a
 * CoerceToDomain that no index of an arm's column matches. Every other column is delivered at one explicit type, its
 * heading type's base, where it is refined or the arm delivers a refined value under it (deliveredType), so the operation
 * never resolves a common type across its arms: such an arm casts it to the base type, which the type literals and
 * recursive state use; the cast of a domain to its base is a binary-compatible relabel, which PostgreSQL strips when it
 * matches an index, printed at the boundary alone, never a node a walk reads.
 */
export const armsColumns = (
	cx: LowerContext,
	heading: Heading,
	arms: NonEmptyReadonlyArray<ArmSource>
): ((arm: ArmSource) => ArmColumns) => {
	const installed = installedColumns(
		{ roots: arms.map((a) => a.node) },
		cx.narrowing,
		cx.names,
		(node) => cx.baseTable(node)
	)
	const typed = arms.map((a) => ({
		map: a.source.map,
		at: deliveredOver(a.source.item, installed)
	}))
	/** Whether every arm delivers the column at its own type. */
	const own = (c: HeadingColumn): boolean => {
		const type = cx.typeRef(c.type)
		return typed.every(({ map, at }) => {
			const delivered = at(columnIn(map, c.name))
			return delivered !== undefined && sameTypeRef(delivered, type)
		})
	}
	const bare = new Set(heading.filter(own).map((c) => c.name))
	return (arm) => {
		const columns = heading.map((c): readonly [string, Expr] => {
			const e = columnIn(arm.source.map, c.name)
			return [
				c.name,
				!bare.has(c.name) &&
				(isRefined(c.type) || isRefined(deliveredType(arm.node, c.name, c.type)))
					? typedAs(e, cx.baseTypeRef(c.type))
					: e
			]
		})
		return {
			targets: isNonEmpty(columns) ? mapNonEmpty(columns, ([, e]) => target(e)) : unitTargets,
			delivered: new Map(columns)
		}
	}
}

/**
 * The arms `arms` of one set operation, each read in `env` and projected onto `heading` in its order (armsColumns):
 * every column of the arm, so its rows are the arm's, a set keyed by its heading when the arm's query is one, and an
 * operand of the set operation when the arm's rows may repeat.
 */
export const armCores = (
	cx: LowerContext,
	arms: NonEmptyReadonlyArray<RelNode>,
	heading: Heading,
	env: Env
): NonEmptyReadonlyArray<SelectCore> => {
	const read = mapNonEmpty(arms, (node): ArmSource => ({ node, source: cx.source(node, env) }))
	const columns = armsColumns(cx, heading, read)
	return mapNonEmpty(read, (arm) => {
		const { targets } = columns(arm)
		return readsSet(arm.source.item)
			? provedCore("keyed", targets, [arm.source.item], [])
			: core(targets, [arm.source.item], [])
	})
}

/** arm1 <op> arm2 <op> ..., left-associated: one set operation of every arm. */
export const setOperation = (
	op: "UNION" | "INTERSECT" | "EXCEPT",
	arms: NonEmptyReadonlyArray<SelectCore>
): Select =>
	select(setBodyOf(setOp(op, arms), "a set operation over at least two arms, or one set arm"))
