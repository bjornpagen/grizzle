import { maxOf } from "@bjornpagen/grizzle-text/base/array"
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import { bytesChunkLength } from "#compiler/codec/delivery.ts"
import { grizzleFieldName } from "#compiler/core/field-name.ts"
import type { Codebook } from "#compiler/ir/codes.ts"
import type { StatementSpec } from "#compiler/ir/products.ts"
import type { Heading } from "#compiler/ir/rel.ts"
import { baseOf } from "#compiler/ir/scalar.ts"
import { orderOver } from "#compiler/lower/conservative/take/order.ts"
import type { ConservativeParamSlot, ProgramDelivery } from "#compiler/lower/conservative/types.ts"
import {
	type DeliveredColumn,
	deliveredColumn,
	deliveredRows,
	type PlainQuery,
	textColumn
} from "#compiler/lower/delivery.ts"
import { type PartDivision, partCellColumn, partTagColumn } from "#compiler/lower/parts.ts"
import type {
	DeliveredPart,
	FusedStatement,
	OptimizedDeliveryProgram,
	SentStatement,
	StatementParts
} from "#compiler/lower/shapes/index.ts"
import type { FusedAttachment } from "#compiler/runtime/lower/fused.ts"
import { declaredSlotOf } from "#compiler/runtime/lower/slots.ts"
import {
	type DeliveredOrder,
	deliveredHeading,
	type OrderedOutput,
	outputPosition,
	type StatementOutput,
	statementOutput,
	type StatementRoots
} from "#compiler/runtime/lower/tree.ts"
import { wildcardText } from "#compiler/scalar/compute/types.ts"
import type {
	Expr,
	OperandBody,
	OperandSelect,
	OrderItem,
	Select,
	SelectBody,
	Target
} from "#compiler/sql/ast.ts"
import {
	col,
	cUtf8Collation,
	derived,
	mapTargets,
	provedCore,
	target,
	targetAs
} from "#compiler/sql/build.ts"
import { freshNames, namedQuery, NameSupply, namesPast } from "#compiler/sql/naming.ts"

/** One output column of a statement: its public name and how it is delivered (lower/delivery.ts). */
interface OutputColumn {
	readonly name: string
	readonly delivered: DeliveredColumn
}

/**
 * Each output column, position by position: each heading column as its type delivers it, then each fused attachment's
 * array column, a text.
 */
const outputColumns = (output: StatementOutput<FusedAttachment>): ReadonlyArray<OutputColumn> => [
	...output.heading.map((c) => ({ name: c.name, delivered: deliveredColumn(c.type) })),
	...output.fused.map((f): OutputColumn => ({ name: f.name, delivered: textColumn }))
]

/** The output targets of a query body: a core's own, and a set operation's its left arm's, as PostgreSQL takes them. */
const outputTargets = (body: OperandBody): ReadonlyArray<Target> => {
	switch (body.kind) {
		case "core":
			return body.targets
		case "setOp":
			return outputTargets(body.arms[0])
		case "select":
			return outputTargets(body.body)
	}
}

/**
 * Each outermost target with its output column. The one site of the fact that a statement's outermost targets are its
 * output's columns, position by position: renameToPublicHeading renamed them to the output's names and refuses any
 * other count, and the Select AST's target list carries no count.
 */
const targetColumns = (
	targets: ReadonlyArray<Target>,
	columns: ReadonlyArray<OutputColumn>
): ReadonlyArray<{ readonly target: Target; readonly column: OutputColumn }> => {
	const each = columns.values()
	const out = targets.flatMap((t) => {
		const column = each.next()
		return column.done === true ? [] : [{ target: t, column: column.value }]
	})
	if (out.length !== targets.length || each.next().done !== true) {
		defect("a statement's outermost targets are its output's columns")
	}
	return out
}

const outerCore = (body: SelectBody) => (body.kind === "core" ? body : undefined)

/**
 * The statement's AST as it delivers its rows (lower/delivery.ts deliveredRows): every output column cast to its result
 * text, or, where one is bytes, every row in chunks. The lowering built the statement: its outermost body is a SELECT
 * core whose targets are named, and a deduplicating statement orders by its output columns.
 */
export const executableQuery = (statement: FusedStatement<ConservativeParamSlot>): Select =>
	executableQueryFrom(statement, new NameSupply(namesPast(statement.sql.nameMap, freshNames)))

/**
 * The statement's executable query (`executableQuery`), the names it adds drawn from `supply`: a read-back riding a write
 * statement draws them past every name of that statement, its own statements' included, so no part of the write
 * statement defines a name another defines.
 */
export const executableQueryFrom = (
	statement: Pick<
		FusedStatement<ConservativeParamSlot>,
		"ast" | "role" | "heading" | "fused" | "order"
	>,
	supply: NameSupply
): PlainQuery => {
	const ast = statement.ast
	const output = statementOutput(statement.role, statement.heading, statement.fused)
	const columns = outputColumns(output)
	const delivered = columns.map((c) => c.delivered)
	const at = outputPosition(statement.role, statement.heading)
	const plain = outerCore(ast.body)
	if (plain?.distinct === false && plain.groupBy.length === 0) {
		return deliveredRows(
			{
				...ast,
				body: plain,
				orderBy: collatedOrder(statement.order, output.heading, at, plain.targets, (expr) => expr)
			},
			delivered,
			[],
			supply,
			bytesChunkLength
		)
	}
	/** SELECT r.c1 AS name1, ... FROM (<statement>) AS r(c1, ...) ORDER BY r.c<k> ..., delivered. */
	const origin = { kind: "internal", purpose: "result text casts" } as const
	const alias = supply.relation(origin)
	const outputs = targetColumns(outputTargets(ast.body), columns).map((c) => ({
		...c,
		derived: supply.column(origin)
	}))
	const outer = outputs.map((o) => targetAs(col(alias, o.derived), o.column.name))
	/**
	 * A deduplicating statement orders by its output columns, as PostgreSQL requires of SELECT DISTINCT: its order is
	 * written over the inner statement's outputs, which decide each key's items, and each item read as the outer column
	 * of its key's output.
	 */
	const orderBy = collatedOrder(
		statement.order,
		output.heading,
		at,
		outputs.map((o) => o.target),
		(_expr, position) => col(alias, defined(outputs[position], "an ordered output").derived)
	)
	/**
	 * The public names move to the outer SELECT, the only one that renames; the derived table's own
	 * columns are named by its column list. The outer SELECT orders the rows, so the statement keeps its own ORDER BY
	 * only where it chooses rows by it, a LIMIT's, an OFFSET's or a DISTINCT ON's: ordered inside too, a deduplication
	 * was a sort of every row it read, its rows sorted again above it.
	 */
	const chooses =
		ast.limit.kind !== "all" ||
		ast.offset.kind !== "none" ||
		(ast.body.kind === "core" && typeof ast.body.distinct === "object")
	const inner: Select = chooses ? ast : { ...ast, orderBy: [] }
	const query: Select =
		plain === undefined ? inner : { ...inner, body: mapTargets(plain, (t) => target(t.expr)) }
	const rows: PlainQuery = {
		kind: "select",
		with: { kind: "none" },
		limit: { kind: "all" },
		offset: { kind: "none" },
		fence: "none",
		body: provedCore(
			"keyed",
			outer,
			[
				derived(
					namedQuery(
						query,
						outputs.map((o) => o.derived)
					),
					alias,
					false
				)
			],
			[]
		),
		orderBy
	}
	return deliveredRows(rows, delivered, [], supply, bytesChunkLength)
}

/**
 * A delivered statement's ORDER BY (DeliveredOrder) over its outputs `targets` of heading `heading`, each key at its
 * output's position (`at`), each item's expression the target's or, read through a derived table, the outer column's
 * (`read`), and an item over a text column under the fixed collation (sql/build.ts cUtf8Collation), C.UTF-8's code
 * point order, stated so that no column's or database's default collation orders the rows a caller reads; every other
 * type orders natively, a number numerically, a closed id by its code, a float's zero sign by its sign (sql/ast.ts
 * OrderItem).
 */
const collatedOrder = (
	order: DeliveredOrder,
	heading: Heading,
	at: (key: OrderedOutput) => number,
	targets: ReadonlyArray<Target>,
	read: (expr: Expr, position: number) => Expr
): ReadonlyArray<OrderItem> =>
	orderOver(order, (key) => {
		const position = at(key)
		return {
			expr: defined(targets[position], "a delivered statement's target of each output column").expr,
			type: defined(heading[position], "a delivered statement's output column").type
		}
	}).map(({ key, item }) => {
		const position = at(key)
		const expr = read(item.expr, position)
		const type = defined(heading[position], "a delivered statement's output column").type
		return {
			...item,
			expr:
				baseOf(type).carrier === "text"
					? { kind: "collate", expr, collation: cUtf8Collation }
					: expr
		}
	})

/**
 * `rows`, of heading `heading`, its ORDER BY `order` collated as a delivered statement's is (collatedOrder): a part's rows
 * held in a CTE in the order the part delivers them (shapes/index.ts rowsPart), which the part's own ORDER BY then reads
 * presorted.
 */
export const collatedRows = (
	rows: OperandSelect,
	heading: Heading,
	order: DeliveredOrder
): OperandSelect => ({
	...rows,
	orderBy: collatedOrder(
		order,
		deliveredHeading(heading),
		outputPosition({ kind: "main" }, heading),
		outputTargets(rows.body),
		(expr) => expr
	)
})

/**
 * The statement an artifact sends as the runtime binds, sends and decodes it: the program's statement and the spec
 * emitted from it.
 */
export interface SpecifiedStatement extends SentStatement {
	readonly spec: StatementSpec
}

/**
 * An artifact as the runtime runs it: its statement with its spec, how its rows divide into parts, its parts in their
 * tree, and their delivery.
 */
export interface SpecifiedArtifact {
	readonly delivery: ProgramDelivery
	readonly statement: SpecifiedStatement
	readonly parts: StatementParts
	readonly roots: StatementRoots<DeliveredPart>
}

/**
 * The output heading of a program's statement as its parts divide it: its one part's output, or the tag and the cells
 * after it, each a text (lower/parts.ts taggedParts).
 */
export const sentHeading = (parts: PartDivision, roots: StatementRoots<DeliveredPart>): Heading => {
	if (parts.kind === "tagged") {
		const width = maxOf(
			parts.parts.map((p) => (p.kind === "numbered" ? p.width + 1 : p.width)),
			0
		)
		return [
			{ name: grizzleFieldName(partTagColumn), type: wildcardText },
			...Array.from({ length: width }, (_, i) => ({
				name: grizzleFieldName(`${partCellColumn}${i + 1}`),
				type: wildcardText
			}))
		]
	}
	const [root] = roots
	return statementOutput(root.statement.role, root.statement.heading, root.statement.fused).heading
}

/**
 * The spec of the program statement `statement`, whose rows divide into `parts`, each placeholder filled as `slotOf`
 * says: its text, already executable, and its output heading.
 */
export const sentSpec = <Slot extends ConservativeParamSlot, P>(
	statement: SentStatement<Slot>,
	parts: PartDivision,
	roots: StatementRoots<DeliveredPart>,
	slotOf: (slot: Slot) => P
): StatementSpec<P> => ({
	sql: statement.sql.text,
	types: statement.sql.types,
	plan: statement.sql.plan,
	paramSlots: statement.params.map(slotOf),
	heading: sentHeading(parts, roots),
	role: "main"
})

/** An optimized program as the runtime runs it: its statement with its spec. */
export const specifiedProgram = (
	program: OptimizedDeliveryProgram,
	codes: Codebook
): SpecifiedArtifact => {
	const { statement, parts, roots } = program
	return {
		delivery: program.delivery,
		statement: { ...statement, spec: sentSpec(statement, parts, roots, declaredSlotOf(codes)) },
		parts,
		roots
	}
}
