/**
 * A loaded member's apply as one static PL/pgSQL block (BULK-SET LANDING 2), the body of its variant's
 * `__load_apply_<member>_<variant>` function, which the function's wrapper encloses: the stages' ownership probe, the
 * claims and the mark before it, SET CONSTRAINTS ALL IMMEDIATE, the mark cleared and the function's row after it. The
 * block sets neither the claims nor the mark; it assigns the wrapper's three variables (`applyVariables`), the apply's
 * end, the document it ended at and the least refused document's refusals, which the wrapper returns.
 *
 * `at` is total, the first document the apply does not write: the input's count of documents, the cut's document where
 * it ends `cut`, the refused document where it ends `refused`.
 *
 * In order, as load/apply.ts orders a flight: the snapshot's admission and the borrow, each PERFORMed; `at` the count;
 * the cut, its least shared-key document, `at` and the end `cut` where it answers one (FOUND); the guards' refusals gathered; then the
 * writes guarded (sql/ast.ts PlStatement `guarded`): a guard's refusal raises the block's refusal state before any
 * write, then the strata, each refill and then its measure, and the checks' refusals gathered, a refusal raising the
 * state again. Its handler runs once the subtransaction has rolled every write back: the least refused document `at`
 * and its refusals alone, the stages truncated from it, and the writes again (load/apply.ts `prefix`), the end
 * `refused`. Every statement is static, planned once a session as a prepared one is; a stage is read only by the
 * staged fill of its relation input (sql/print.ts routineText) and named only as compile.ts names it.
 */
import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import { isNonEmpty, mapNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import type { TypeRef } from "#compiler/core/literal.ts"
import type { Sqlstate } from "#compiler/core/sqlstate.ts"
import type { Answers } from "#compiler/load/types.ts"
import { refusalColumns } from "#compiler/load/types.ts"
import type {
	Delete,
	Dml,
	Expr,
	Insert,
	OperandSelect,
	PlBlock,
	PlStatement,
	Select
} from "#compiler/sql/ast.ts"
import {
	binary,
	call,
	cast,
	col,
	core,
	derived,
	eq,
	firstNonNull,
	lit,
	operandSelect,
	operandUnionAll,
	provedCore,
	targetAs,
	types
} from "#compiler/sql/build.ts"
import { fenced } from "#compiler/sql/pull-up.ts"

/** The wrapper's variables the block assigns: the apply's end, the document it ended at, and its refusals. */
export const applyVariables = { end: "__end", at: "__at", refusals: "__refusals" } as const

/** A read answering refusals in the layout `answers` names (load/types.ts refusalColumns): a guard or a check. */
export interface RefusalRead {
	readonly answers: Answers
	readonly query: OperandSelect
}

/** A refill's two statements and what measures its change once they have ended (load/types.ts SetRefill), the
 * measure's statements deciding the apply (C's derivedCounted). */
export interface RefillBody {
	readonly statements: readonly [removal: Insert, addition: Insert]
	readonly measure: ReadonlyArray<PlStatement>
}

/** What a variant's apply runs, as the compiled form states it (load/compile.ts), and the borrow its serving states. */
export interface ApplyParts {
	/** The snapshot's admission (physical/ddl/ledger.ts snapshotAdmission), its fingerprint a constant of the body. */
	readonly admit: Expr
	/** The borrow, every unit's lock in the one order (write/borrow/apply.ts applyBorrow), run for every row. */
	readonly borrow: Select
	/** The input's count of documents, the first document no apply of it writes: `at` where nothing ends it before. */
	readonly documents: Expr
	readonly cut: { readonly kind: "none" } | { readonly kind: "query"; readonly query: OperandSelect }
	readonly guards: ReadonlyArray<RefusalRead>
	readonly strata: ReadonlyArray<Dml>
	readonly refills: ReadonlyArray<RefillBody>
	readonly checks: ReadonlyArray<RefusalRead>
	/** The stages' rows of the document `from` and after it dropped (load/compile.ts truncateOf). */
	readonly truncate: (from: Expr) => Delete
}

/** The wrapper's terms: the type of its end (`__load_end`) and the state a refusal raises inside the guard. */
export interface ApplyTerms {
	readonly end: TypeRef
	readonly refused: Sqlstate
}

const variable = (name: string): Expr => ({ kind: "plVar", name })

const emptyRefusals: Expr = cast(lit.text("[]", types.text), types.jsonb)

const assign = (target: string, value: Expr): PlStatement => ({ kind: "assign", target, value })

/** A data-modifying statement of the writes, run for its effect. */
const modify = (statement: Dml): PlStatement =>
	statement.kind === "select" || statement.kind === "merge"
		? defect(`a load's write is an insert, an update or a delete, not a ${statement.kind}`)
		: { kind: "modify", statement }

/**
 * Every refusal `reads` answer, each row a JSON object of its layout's columns, into `refusals` (the empty array where
 * none answers): one statement however many reads gather.
 */
const gathered = (reads: NonEmptyReadonlyArray<RefusalRead>): PlStatement => {
	const arms = mapNonEmpty(reads, (read) =>
		core(
			[
				targetAs(
					call(
						"jsonb_build_object",
						refusalColumns[read.answers].flatMap((column) => [
							lit.text(column, types.text),
							col("r", column)
						])
					),
					"j"
				)
			],
			[derived(read.query, "r", false)],
			[]
		)
	)
	return {
		kind: "into",
		statement: operandSelect(
			provedCore(
				"oneRow",
				[targetAs(firstNonNull([call("jsonb_agg", [col("u", "j")]), emptyRefusals]), "refusals")],
				[derived(operandSelect(operandUnionAll(arms)), "u", false)],
				[]
			)
		),
		into: [applyVariables.refusals]
	}
}

/** A refusal raised where any was gathered. */
const raisedOnRefusal = (terms: ApplyTerms): PlStatement => ({
	kind: "if",
	branches: [
		{
			condition: binary("<>", variable(applyVariables.refusals), emptyRefusals),
			body: [{ kind: "raise", message: "refused", using: [{ option: "ERRCODE", value: lit.text(terms.refused, types.text) }] }]
		}
	],
	else: []
})

/** The column every refusal layout leads with, its document (load/types.ts refusalColumns). */
const documentColumn: (typeof refusalColumns)[Answers][0] = "document"

/** The document a gathered refusal names, as int4. */
const documentOf = (element: Expr): Expr =>
	cast(binary("->>", element, lit.text(documentColumn, types.text)), types.integer)

/** The least refused document into `at`, then its refusals alone into `refusals`. */
const leastRefused = (): ReadonlyArray<PlStatement> => {
	const elements = derived(
		operandSelect(
			core(
				[targetAs(col("x", "value"), "value")],
				[
					{
						kind: "function",
						call: call("jsonb_array_elements", [variable(applyVariables.refusals)]),
						alias: "x",
						columns: { kind: "named", names: ["value"], ordinality: false },
						lateral: false,
						rows: "operand"
					}
				],
				[]
			)
		),
		"e",
		false
	)
	return [
		{
			kind: "into",
			statement: operandSelect(
				provedCore("oneRow", [targetAs(call("min", [documentOf(col("e", "value"))]), "at")], [elements], [])
			),
			into: [applyVariables.at]
		},
		{
			kind: "into",
			statement: operandSelect(
				provedCore(
					"oneRow",
					[targetAs(firstNonNull([call("jsonb_agg", [col("e", "value")]), emptyRefusals]), "refusals")],
					[elements],
					[eq(documentOf(col("e", "value")), variable(applyVariables.at))]
				)
			),
			into: [applyVariables.refusals]
		}
	]
}

/** The writes, each refill measured after its statements where `measured`. */
const writes = (parts: ApplyParts, measured: boolean): ReadonlyArray<PlStatement> => [
	...parts.strata.map(modify),
	...parts.refills.flatMap((r) => [
		modify(r.statements[0]),
		modify(r.statements[1]),
		...(measured ? r.measure : [])
	])
]

const ended = (terms: ApplyTerms, end: "input" | "cut" | "refused"): PlStatement =>
	assign(applyVariables.end, cast(lit.text(end, types.text), terms.end))

/** The cut's document, read only where the cut answers one (FOUND), then `at`: `at` is never without a document. */
const cutVariable = "__cut"

/** A variant's apply as one block (the module's doc). */
export const applyBlock = (parts: ApplyParts, terms: ApplyTerms): PlBlock => {
	const [first, ...rest] = [...writes(parts, true), ...(isNonEmpty(parts.checks) ? [gathered(parts.checks), raisedOnRefusal(terms)] : [])]
	const guarded: NonEmptyReadonlyArray<PlStatement> = [
		...(isNonEmpty(parts.guards) ? [raisedOnRefusal(terms)] : []),
		first ?? defect("a load's apply writes"),
		...rest
	]
	const handler: NonEmptyReadonlyArray<PlStatement> = [
		...leastRefused(),
		{ kind: "modify", statement: parts.truncate(variable(applyVariables.at)) },
		...writes(parts, false),
		ended(terms, "refused")
	]
	return {
		declare: parts.cut.kind === "query" ? [{ name: cutVariable, type: types.integer }] : [],
		body: [
			{ kind: "perform", query: core([targetAs(parts.admit, "admitted")], [], []) },
			{
				kind: "perform",
				query: core([targetAs(lit.int(1, types.integer), "borrowed")], [derived(fenced(parts.borrow, "barrier"), "borrow", false)], [])
			},
			ended(terms, "input"),
			assign(applyVariables.at, parts.documents),
			assign(applyVariables.refusals, emptyRefusals),
			...(parts.cut.kind === "query"
				? [
						{ kind: "into", statement: parts.cut.query, into: [cutVariable] } as const,
						{
							kind: "if",
							branches: [
								{
									condition: { kind: "plSpecial", name: "FOUND" },
									body: [assign(applyVariables.at, variable(cutVariable)), ended(terms, "cut")]
								}
							],
							else: []
						} as const
					]
				: []),
			...(isNonEmpty(parts.guards) ? [gathered(parts.guards)] : []),
			{ kind: "guarded", body: guarded, sqlstate: terms.refused, handler }
		]
	}
}
