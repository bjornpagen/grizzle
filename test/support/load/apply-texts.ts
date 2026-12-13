/**
 * A load form's apply statements as the installation's apply function holds them before its binding (load/compile.ts
 * applyStatements, CompiledApply): each printed (sql/print.ts printStatement), and whether one names a session table,
 * what a unit test of a load's statements reads in place of a load file's per-statement texts, which no load file holds
 * since its apply is one installed function (load/body.ts applyBlock).
 */
import { Array as Arr } from "effect"
import { applyStatements, type CompiledLoadForm } from "#compiler/load/compile.ts"
import type { Dml } from "#compiler/sql/ast.ts"
import { printObjectName, printStatement } from "#compiler/sql/print.ts"
import { ReachOf } from "#compiler/sql/reach.ts"

/** The text of every statement of `form`'s apply, in its block's order. */
export const applyTexts = (form: CompiledLoadForm): ReadonlyArray<string> =>
	Arr.map(applyStatements(form.apply), printStatement)

/** The text of every stratum of `form`'s apply, in its flight's order. */
export const strataTexts = (form: CompiledLoadForm): ReadonlyArray<string> => Arr.map(form.apply.strata, printStatement)

/** Whether `statement` reads or writes the session table `name` (sql/reach.ts). */
export const namesSessionTable = (statement: Dml, name: string): boolean =>
	new ReachOf().statement(statement).reach().relations.has(printObjectName({ schema: "pg_temp", name }))
