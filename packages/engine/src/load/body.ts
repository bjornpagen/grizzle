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
 * the cut, its least shared-key document, `at` and the end `cut` where it answers one (FOUND); the guards' refusals gathered,
 * each read looped over, `at` the least refused document and `refusals` its rows alone (`gathered`); then the writes
 * guarded (sql/ast.ts PlStatement `guarded`): a guard's refusal raises the block's refusal state before any write,
 * then the strata, each refill and then its measure, and the checks' refusals gathered so, a refusal raising the state
 * again. Its handler runs once the subtransaction has rolled every write back, `at` and `refusals` kept, since a
 * variable is no write: the stages truncated from `at`, and the writes again (load/apply.ts `prefix`), the end
 * `refused`. Every name a statement of the block states is its reads' own; the block adds none. Every statement is static, planned once a session as a prepared one is; a stage is read only by the
 * staged read of its relation input (sql/print.ts cutSpelling) and named only as compile.ts names it.
 */
import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import { isNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import type { TypeRef } from "#compiler/core/literal.ts"
import type { Sqlstate } from "#compiler/core/sqlstate.ts"
import type { Answers } from "#compiler/load/types.ts"
import { refusalColumns } from "#compiler/load/types.ts"
import type {
	Delete,
	Expr,
	Insert,
	PlBlock,
	PlStatement,
	Select
} from "#compiler/sql/ast.ts"
import {
	binary,
	call,
	cast,
	core,
	eq,
	lit,
	target,
	types
} from "#compiler/sql/build.ts"
import type { StratumWrite } from "#compiler/load/stage.ts"

/** The wrapper's variables the block assigns: the apply's end, the document it ended at, and its refusals. */
export const applyVariables = { end: "__end", at: "__at", refusals: "__refusals" } as const

/** A read answering refusals in the layout `answers` names (load/types.ts refusalColumns): a guard or a check. */
export interface RefusalRead {
	readonly answers: Answers
	readonly query: Select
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
	/** The borrow, its call of the borrow function taking every unit's lock in the one order (write/borrow/apply.ts
	 * applyBorrow). */
	readonly borrow: Expr
	/** The input's count of documents, the first document no apply of it writes: `at` where nothing ends it before. */
	readonly documents: Expr
	readonly cut: { readonly kind: "none" } | { readonly kind: "query"; readonly query: Select }
	readonly guards: ReadonlyArray<RefusalRead>
	/** Each stratum as a statement that writes at its top level (load/stage.ts stratumStatement). */
	readonly strata: ReadonlyArray<StratumWrite>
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

const assign = (to: string, value: Expr): PlStatement => ({ kind: "assign", target: to, value })

/** A data-modifying statement of the writes, run for its effect. */
const modify = (statement: StratumWrite): PlStatement => ({ kind: "modify", statement })

/**
 * The variable each column of a refusal layout is read into (load/types.ts refusalColumns), one per column name, so a
 * refusal read is looped over as itself (`gathered`), its outputs the statement's own, no aggregate and no derived
 * table over it: its document an int4, every other column text.
 */
const refusalVariable = (column: RefusalColumn): string => `__refusal_${column}`

type RefusalColumn = (typeof refusalColumns)[Answers][number]

/** Every column of every refusal layout, once each. */
const refusalVariables: ReadonlyArray<RefusalColumn> = [...new Set([...refusalColumns.native, ...refusalColumns.law])]

/** The column every refusal layout leads with, its document (load/types.ts refusalColumns). */
const documentColumn: (typeof refusalColumns)[Answers][0] = "document"

/**
 * Every refusal `reads` answer, each read looped over row by row, keeping the least refused document's alone: a row of an
 * earlier document than `at` makes it `at` and its refusals the row alone; a row of `at` itself is added to them, each
 * read's refusals each once (load/compile.ts checkQuery). `at`
 * starts at the first document the apply does not write (the input's count, or the cut's document), so a refusal is
 * of a document the apply writes, and the least one's refusals are what the apply answers.
 */
const gathered = (reads: ReadonlyArray<RefusalRead>): ReadonlyArray<PlStatement> =>
	reads.map((read): PlStatement => {
		const columns = refusalColumns[read.answers]
		const document = variable(refusalVariable(documentColumn))
		const row = call("jsonb_build_array", [
			call(
				"jsonb_build_object",
				columns.flatMap((column) => [lit.text(column, types.text), variable(refusalVariable(column))])
			)
		])
		return {
			kind: "forQuery",
			variables: [refusalVariable(columns[0]), ...columns.slice(1).map(refusalVariable)],
			query: read.query,
			body: [
				{
					kind: "if",
					branches: [
						{
							condition: binary("<", document, variable(applyVariables.at)),
							body: [assign(applyVariables.at, document), assign(applyVariables.refusals, row)]
						},
						{
							condition: eq(document, variable(applyVariables.at)),
							body: [assign(applyVariables.refusals, binary("||", variable(applyVariables.refusals), row))]
						}
					],
					else: []
				}
			]
		}
	})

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
	const guarded = [
		...(isNonEmpty(parts.guards) ? [raisedOnRefusal(terms)] : []),
		...writes(parts, true),
		...(isNonEmpty(parts.checks) ? [...gathered(parts.checks), raisedOnRefusal(terms)] : [])
	]
	const handler: NonEmptyReadonlyArray<PlStatement> = [
		{ kind: "modify", statement: parts.truncate(variable(applyVariables.at)) },
		...writes(parts, false),
		ended(terms, "refused")
	]
	return {
		declare: [
			...(parts.cut.kind === "query" ? [{ name: cutVariable, type: types.integer }] : []),
			...refusalVariables.map((column) => ({
				name: refusalVariable(column),
				type: column === documentColumn ? types.integer : types.text
			}))
		],
		body: [
			{ kind: "perform", query: core([target(parts.admit)], [], []) },
			{ kind: "perform", query: core([target(parts.borrow)], [], []) },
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
			...gathered(parts.guards),
			{
				kind: "guarded",
				body: isNonEmpty(guarded) ? guarded : defect("a load's apply writes"),
				sqlstate: terms.refused,
				handler
			}
		]
	}
}
