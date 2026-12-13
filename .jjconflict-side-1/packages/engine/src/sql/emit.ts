import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import {
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { nominal } from "#compiler/core/brand.ts"
import { catchRefusal, unwrap } from "#compiler/core/canonical.ts"
import type { CompileError } from "#compiler/core/errors.ts"
import type { PlaceholderTypes } from "#compiler/core/prepared.ts"
import type { RoleGrants } from "#compiler/core/privilege.ts"
import type {
	Dml,
	EmittedSql,
	EmittedText,
	LockTable,
	Select,
	SqlStatement,
	StageCopy,
	AddedTable,
	CarrierTable,
	StageTexts,
	StatementText,
	UnprintedSql
} from "#compiler/sql/ast.ts"
import {
	bindSelect,
	bindStatement,
	type BoundStatement,
	type CostChosen,
	costChosenSelect,
	costChosenStatement,
	fixedSeeks,
	keyedReads,
	type ReadCatalog,
	type SeekMint
} from "#compiler/sql/bind.ts"
import type { CatalogStatement } from "#compiler/sql/catalog.ts"
import { ungrantedColumns } from "#compiler/sql/grants.ts"
import type { AdviceScope, NameMap } from "#compiler/sql/naming.ts"
import {
	type OwnCatalogStatement,
	printCatalogCommands,
	printCatalogStatement,
	printCommands,
	printedStatement,
	printStageCreate,
	printStatementCut,
	stagedSpelling
} from "#compiler/sql/print.ts"
import { disjointUpdates } from "#compiler/sql/regions.ts"

const emitted = nominal<string, EmittedText>()

/**
 * What a statement is emitted under: `advised`, bound (sql/bind.ts) under the advice scope of the transaction that
 * sends it, which mints every alias of every statement the transaction may send, over the catalog of the installation
 * it reads, run by the tables' owner; `served`, bound so too and run under a role, each statement admitted first by
 * `admits`, which refuses one whose operation its role holds on no column of the table it modifies, a program beyond
 * its role (write/program/insert-only.ts), and then held to its grants, each table privilege the role holds
 * (core/privilege.ts RoleGrants), every column the bound statement reads or writes held by them, a statement outside
 * them an internal compiler error (sql/grants.ts ungrantedColumns), since grizzle chose its columns; or `costChosen`, held by no advice, PostgreSQL choosing its plan by cost, bound by nothing: every name its
 * builder wrote kept and none minted, so it names nothing an advice scope mints, whichever transaction sends it, and its
 * plan empty (sql/bind.ts costChosenStatement). A transaction's control, a lock, a call, a guard's bracket, a row of the
 * deploy ledger or of the drift check's proofs, each named by its table's own name, a read of PostgreSQL's system
 * catalogs, a refused commit's witness (write/unmatched.ts) and an oracle's baseline, which no installation serves, are
 * cost-chosen.
 */
export type Emitting =
	| { readonly kind: "advised"; readonly scope: AdviceScope; readonly catalog: ReadCatalog }
	| {
			readonly kind: "served"
			readonly scope: AdviceScope
			readonly catalog: ReadCatalog
			readonly grants: RoleGrants
			readonly admits: (statement: SqlStatement) => Result.Result<undefined, CompileError>
	  }
	| { readonly kind: "costChosen" }

/** The admission of a served read's statement (Emitting `served` `admits`): a read modifies no table, so no operation
 * of it lies beyond its role. */
export const readAdmitted = (): Result.Result<undefined, CompileError> => Result.ok(undefined)

/** The emitting of a statement no advice holds (Emitting `costChosen`). */
export const costChosen: Emitting = { kind: "costChosen" }

/**
 * Emission: bind and print.
 *
 * Every statement a lowering produces leaves the compiler through here: bound under the transaction's binding
 * (sql/bind.ts), the only form anything prints or plans from, then printed (print.ts); the printer renders its AST, and
 * refuses as ResourceBound, when the statement is built, what PostgreSQL would refuse of it: a select list past its
 * entries, a text past its longest message, more placeholders than a Bind message counts, and a text past V8's longest
 * string. A statement that reads a name where nothing binds it is an internal compiler error the printer raises
 * (sql/scope.ts). The emission discipline the AST's constructors keep (no NULL-yielding form, every parameter cast,
 * generated names) is checked by the test kernel's structural audit over every statement the suites emit
 * (test/support/oracle/verify/sql.ts), never here.
 *
 * The text of `statement` bound under `binding`, its plan and its generated-name map; a refusal of the printer is
 * thrown as its Refusal, which the pass that emits the statement returns. A statement two of whose updates of one table
 * may change one row is an internal compiler error here (sql/regions.ts disjointUpdates).
 */
export const emitText = (
	statement: SqlStatement,
	nameMap: NameMap,
	binding: Emitting
): EmittedSql => emitSeeking(statement, nameMap, binding, fixedSeeks)

/**
 * `emitText` of a statement whose binding may add a call pattern's seek to its placeholders (sql/bind.ts SeekMint): a
 * lowering's, whose parameters take it.
 */
const emitSeeking = (
	statement: SqlStatement,
	nameMap: NameMap,
	binding: Emitting,
	seeks: SeekMint
): EmittedSql => {
	disjointUpdates(statement)
	return printedOf(
		binding.kind === "costChosen"
			? costChosenStatement(statement)
			: granted(
					binding,
					bindStatement(statement, binding.scope, binding.catalog, keyedReads, seeks)
				),
		nameMap,
		statement
	)
}

/**
 * `bound`, a statement bound under `binding`, where it is served admitted by its role first (Emitting `served`
 * `admits`), its refusal thrown as its Refusal, which the compile that emits it returns: a program beyond its role, an
 * UPDATE or DELETE of a table its role holds that privilege on no column of, is the program's refusal, never a defect;
 * then held to its role's grants (sql/grants.ts): a column outside them, which PostgreSQL would refuse with 42501, is
 * an internal compiler error, since grizzle's statements choose only what the role's grants unlock (sql/bind.ts
 * `written`, write/delete/unit.ts, write/family/keyset.ts).
 */
const granted = <S extends BoundStatement>(
	binding: Exclude<Emitting, { readonly kind: "costChosen" }>,
	bound: S
): S => {
	if (binding.kind === "served") {
		unwrap(binding.admits(bound.statement))
		const outside = ungrantedColumns(bound.statement, binding.catalog, binding.grants)
		if (isNonEmpty(outside)) {
			defect(
				`a statement served under a role reads or writes what its grants do not hold, which PostgreSQL refuses with 42501: ${outside.join(", ")}`
			)
		}
	}
	return bound
}

/**
 * A bound statement, its text, the print of it, the plan it was bound with, its generated-name map, and the statement it
 * was bound from: the one place an EmittedSql is made, so its text is its bound statement's print.
 */
const printedOf = <S extends SqlStatement>(
	bound: BoundStatement<S> | CostChosen<S>,
	nameMap: NameMap,
	source: SqlStatement
): EmittedSql<S> => {
	const printed = printedStatement(bound.statement)
	return {
		text: emitted(printed.text),
		types: printed.types,
		plan: bound.plan,
		nameMap,
		source,
		bound: bound.statement
	}
}

/**
 * A query bound under `binding` (`emitText`), its bound form a query, which a caller that cuts the statement after its
 * print cuts (write/program/single.ts partedOf), so the text it cuts is the print of the AST it cuts.
 */
export const emitSelect = (
	query: Select,
	nameMap: NameMap,
	binding: Emitting
): EmittedSql<Select> =>
	printedOf(
		binding.kind === "costChosen"
			? costChosenSelect(query)
			: granted(binding, bindSelect(query, binding.scope, binding.catalog)),
		nameMap,
		query
	)

/**
 * How a builder makes a statement's text of its AST and its generated-name map (StatementText): its print where the
 * statement is sent (emitText), none where another statement composes it (unprintedText).
 */
export type TextOf<T extends StatementText> = (
	statement: SqlStatement,
	nameMap: NameMap,
	seeks: SeekMint
) => T

/** The text a statement sent alone makes under `binding` (emitText), its reads split by the seeks `seeks` mints. */
export const sentText =
	(binding: Emitting): TextOf<EmittedSql> =>
	(statement, nameMap, seeks) =>
		emitSeeking(statement, nameMap, binding, seeks)

/**
 * The text of a statement another statement composes, which nothing prints: its generated-name map alone, the names
 * the composing statement names past. Its names may be bound by that statement alone, so its print apart would read
 * names nothing binds (sql/scope.ts).
 */
export const unprintedText = (_statement: SqlStatement, nameMap: NameMap): UnprintedSql => ({
	nameMap
})

/**
 * The text of a catalog statement (sql/catalog.ts) that is one command of its own (sql/print.ts OwnCatalogStatement):
 * a catalog read, the drift transaction's closed search path or a DO block the shell sends. A statement that writes a
 * row every installation in the database writes is sent as its commands (emitCatalogCommands).
 */
export const emitCatalog = (statement: OwnCatalogStatement): EmittedText =>
	printedCatalog(statement).text

/** The texts of a catalog statement's commands (sql/print.ts printCatalogCommands), each one message's, in order. */
export const emitCatalogCommands = (
	statement: CatalogStatement
): NonEmptyReadonlyArray<EmittedText> => mapNonEmpty(printCatalogCommands(statement), emitted)

/** A catalog statement's text (emitCatalog) and its placeholders' types (sql/print.ts PrintedStatement), which a
 * statement prepared of it carries (core/prepared.ts). */
export const printedCatalog = (
	statement: OwnCatalogStatement
): { readonly text: EmittedText; readonly types: PlaceholderTypes } => {
	const printed = printCatalogStatement(statement)
	return { text: emitted(printed.text), types: printed.types }
}

/**
 * An emitted statement's text with its variables filled by `fill` (deploy/render/variables.ts resolveVariables), or
 * what `fill` refuses: the text the drift check's replay and an uninstall send, one text composed of another, as
 * runtime/explain.ts composes an EXPLAIN.
 */
export const filledText = <E>(
	statement: EmittedText,
	fill: (text: string) => Result.Result<string, E>
): Result.Result<EmittedText, E> => Result.map(fill(statement), emitted)

/**
 * The texts of `statement`'s commands (print.ts commandsOf), each one message's: what a driver that sends one command a
 * message sends, as the drift check's replay does, for a statement of several, a declared function's hand-over among
 * them.
 */
export const emitCommands = (
	statement: SqlStatement
): Result.Result<NonEmptyReadonlyArray<EmittedText>, CompileError> =>
	catchRefusal(() => mapNonEmpty(printCommands(statement), emitted))

/** A statement bound from a query or a write of rows, as one: binding keeps a statement's kind. */
const dmlOf = (bound: SqlStatement): Dml =>
	bound.kind === "select" ||
	bound.kind === "insert" ||
	bound.kind === "update" ||
	bound.kind === "delete" ||
	bound.kind === "merge"
		? bound
		: defect("a staged statement binds as a query or a write of rows")

/**
 * `statement` emitted (`emitText`) and its text spelled as a call that stages its inputs sends it: each relation input
 * read from its stage (sql/print.ts inputHole, the staged fill), each placeholder `$n::type`, its types in number order:
 * what a load sends of a per-call statement, whose every input is staged (load/compile.ts).
 */
export const emitStaged = (
	statement: Dml,
	nameMap: NameMap,
	binding: Emitting
): { readonly emitted: EmittedSql; readonly text: EmittedText; readonly types: PlaceholderTypes } => {
	const sent = emitText(statement, nameMap, binding)
	const cut = printStatementCut(dmlOf(sent.bound))
	const types = new Map<number, string>()
	const text = stagedSpelling(cut, (number, type) => {
		types.set(number, type)
		return `$${number}::${type}`
	})
	return {
		emitted: sent,
		text: emitted(text),
		types: Array.from({ length: types.size }, (_, i) =>
			types.get(i + 1) ?? defect(`placeholder $${i + 1} of a staged statement is spelled`)
		)
	}
}

/** `nameMap` is the statement's generated-name map, from its NameSupply (naming.ts emptyNameMap when it has none). */
export const emit = (
	statement: SqlStatement,
	nameMap: NameMap,
	binding: Emitting
): Result.Result<EmittedSql, CompileError> =>
	catchRefusal(() => emitText(statement, nameMap, binding))

/**
 * The texts of `copy`'s stage as a session runs them (sql/ast.ts StageTexts): its creation, one simple Query run as
 * the login, the ledger's fence (`fence`, deploy/ledger/ledger.ts fenceQuery), its table and then INSERT and SELECT on
 * it granted to PUBLIC, so every role the login enters reads and fills it (sql/print.ts printStageCreate); and its COPY ... FROM STDIN
 * (FORMAT binary), which admits each row by the copy's checks (sql/catalog.ts StageStatement).
 */
/**
 * A load's added table's creation (sql/ast.ts AddedTable, sql/catalog.ts StageStatement `createAdded`) as its commands,
 * each its own one-shot statement, in order: its table, its index on its document column and its grant. No fence: the
 * owner's load session sends them once, before its first BEGIN (load/served.ts ServedLoadForm `creates`).
 */
export const addedCommands = (added: AddedTable): NonEmptyReadonlyArray<EmittedText> =>
	emitCatalogCommands({ kind: "createAdded", added })

/**
 * A load's carrier table's creation (sql/ast.ts CarrierTable, sql/catalog.ts StageStatement `createCarrier`) as its
 * commands, each its own one-shot statement, in order: its table and its grant, sent as an added table's are
 * (`addedCommands`).
 */
export const carrierCommands = (carrier: CarrierTable): NonEmptyReadonlyArray<EmittedText> =>
	emitCatalogCommands({ kind: "createCarrier", carrier })

export const stageTexts = (copy: StageCopy, fence: LockTable): StageTexts => ({
	create: emitted(printStageCreate({ kind: "createStage", fence, copy })),
	copy: stageCopy(copy)
})

/** `copy`'s stage's COPY ... FROM STDIN (FORMAT binary) alone, which a load's stage is filled by (load/served.ts
 * ServedLoadStage `copy`), into the table its form's open made. */
export const stageCopy = (copy: StageCopy): EmittedText => emitCatalog({ kind: "copyStage", copy })
