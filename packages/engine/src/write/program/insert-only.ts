import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import type { CheckedSchema } from "#compiler/analysis/schema.ts"
import { CompileError } from "#compiler/core/errors.ts"
import { holdsColumn } from "#compiler/core/privilege.ts"
import type { LawModel } from "#compiler/laws/model/model.ts"
import type { CteBody, MergeWhen, ObjectName, SqlStatement } from "#compiler/sql/ast.ts"
import { ctesOfWith } from "#compiler/sql/ast.ts"
import type { WriteWorld } from "#compiler/write/entry/precheck.ts"
import type { WriteNames } from "#compiler/write/insert/statement.ts"

/** A table one data-modifying statement updates, with the columns it sets, or deletes from. */
type Modified =
	| {
			readonly table: ObjectName
			readonly operation: "UPDATE"
			readonly columns: ReadonlyArray<string>
	  }
	| { readonly table: ObjectName; readonly operation: "DELETE" }

/** The data-modifying statements of a statement: itself and its WITH's CTEs, the only place PostgreSQL admits one. */
const bodiesOf = (statement: SqlStatement): ReadonlyArray<CteBody> =>
	statement.kind === "select" ||
	statement.kind === "insert" ||
	statement.kind === "update" ||
	statement.kind === "delete" ||
	statement.kind === "merge"
		? [statement, ...ctesOfWith(statement.with).map((c) => c.query)]
		: []

/** What one WHEN of a MERGE does to its target beyond an insert: an update of the columns it sets, a deletion, or
 * nothing. */
const mergeModifies = (table: ObjectName, action: MergeWhen["action"]): ReadonlyArray<Modified> => {
	switch (action.kind) {
		case "update":
			return [{ table, operation: "UPDATE", columns: action.set.map((a) => a.column) }]
		case "delete":
			return [{ table, operation: "DELETE" }]
		case "insert":
		case "insertDefault":
		case "doNothing":
			return []
	}
}

/** What one data-modifying statement updates, by the columns it sets, or deletes: an UPDATE's and a DELETE's target,
 * an INSERT's under ON CONFLICT DO UPDATE, and a MERGE's target by each WHEN that updates or deletes. */
const modifiedBy = (body: CteBody): ReadonlyArray<Modified> => {
	switch (body.kind) {
		case "select":
			return []
		case "insert":
			return body.onConflict.kind === "columns" && body.onConflict.action.kind === "doUpdate"
				? [
						{
							table: body.table,
							operation: "UPDATE",
							columns: body.onConflict.action.set.map((a) => a.column)
						}
					]
				: []
		case "update":
			return [{ table: body.table, operation: "UPDATE", columns: body.set.map((a) => a.column) }]
		case "delete":
			return [{ table: body.table, operation: "DELETE" }]
		case "merge":
			return body.whens.flatMap((w) => mergeModifies(body.table, w.action))
	}
}

/**
 * The admission of each statement of a write program of a role (sql/emit.ts Emitting `served` `admits`), which refuses
 * one that updates a column or deletes from a table its role's grants do not cover (write/entry/precheck.ts WriteWorld
 * `grants`, core/privilege.ts RoleGrants): a relation under its insert list, its fields set by a put, which holds UPDATE
 * of an owner's drawn columns alone where the role recounts it, or the owner of a family whose open member is, whose
 * recount the program makes, so PostgreSQL would refuse that statement with 42501 when it runs. Emission refuses it first, as each statement leaves the compiler and before the grants law holds its columns to
 * the role's grants, an OutsideRole at the role naming the relation and the operation, so a program beyond its role is
 * its refusal, never the law's internal compiler error. Every statement counts, a member's and grizzle's own alike: the
 * artifact places a family's edits, recounts and refills among them (compile.ts familyProgram). Its first UPDATE,
 * DELETE, INSERT ON CONFLICT DO UPDATE or MERGE WHEN that updates or deletes, of a column or a stored table its role's
 * grants do not hold, is refused, named by the relation of `laws` the table is; a carrier is the program's own
 * temporary table, no relation's. No statement names a head's table, which its stamp function alone writes
 * (physical/ddl/stamps.ts). A program of reality passes.
 */
export const insertOnly = (
	schema: CheckedSchema,
	world: WriteWorld,
	names: WriteNames,
	laws: LawModel
): ((statement: SqlStatement) => Result.Result<undefined, CompileError>) => {
	const checked = schema.world
	if (checked.kind === "reality" || world.kind === "reality") {
		return () => Result.ok(undefined)
	}
	/** Each stored table a write may modify, its relation's, by schema and name. */
	const tables = new Map<string, Map<string, string>>()
	for (const relation of laws.relations.keys()) {
		const table = names.relation(relation)
		tables
			.getOrInsertComputed(table.schema, () => new Map<string, string>())
			.set(table.name, relation)
	}
	const grants = world.grants
	/** Whether the role's grants hold what `modified` does to the table of `relation`: an UPDATE of each column it
	 * sets, a column grant counting for its column alone, and the table's DELETE. */
	const held = (relation: string, modified: Modified): boolean => {
		switch (modified.operation) {
			case "UPDATE":
				return modified.columns.every((column) => holdsColumn(grants, relation, "UPDATE", column))
			case "DELETE":
				return grants.get(relation)?.get("DELETE")?.kind === "table"
		}
	}
	return (statement) => {
		for (const modified of bodiesOf(statement).flatMap(modifiedBy)) {
			const table = modified.table
			if (typeof table === "string") {
				continue
			}
			const relation = defined(
				tables.get(table.schema)?.get(table.name),
				`the relation of ${table.schema}.${table.name}, a stored table a write program modifies`
			)
			if (!held(relation, modified)) {
				return Result.err(
					CompileError.make({
						_tag: "OutsideRole",
						at: checked.role.loc,
						role: checked.role.name,
						access: { kind: "insert", relation, operation: modified.operation }
					})
				)
			}
		}
		return Result.ok(undefined)
	}
}
