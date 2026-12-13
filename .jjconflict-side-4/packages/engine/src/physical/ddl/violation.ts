/**
 * A rule's violation check (LawCheck, `violationCheck`): the block a migration runs a law's check over existing rows by,
 * and each check of a data step's re-check (physical/ddl/recheck.ts recheckBlock).
 */
import type { LawId } from "#compiler/core/ids.ts"
import type { OperandSelect, PlBlock } from "#compiler/sql/ast.ts"
import { lit, types, whenFound } from "#compiler/sql/build.ts"

/** A rule's check over every row, by its law (Installation ruleChecks). */
export interface LawCheck {
	readonly law: LawId
	readonly query: OperandSelect
}

/**
 * A law's violation check, the block a migration runs it by, a DO block of its own (deploy/render/sql.ts) or a statement
 * of the re-check (`recheckBlock`): its violation query read whole, SQLSTATE 23000 raised under the law's identity when
 * it finds a row (sql/build.ts whenFound), as the law function itself raises, so a violating file rolls back with the
 * law's identity.
 */
export const violationCheck = (law: LawId, query: OperandSelect): PlBlock => ({
	declare: [],
	body: [
		whenFound(query, [
			{
				kind: "raise",
				message: `law ${law} is violated by existing rows`,
				using: [
					{ option: "ERRCODE", value: lit.text("integrity_constraint_violation", types.text) },
					{ option: "CONSTRAINT", value: lit.text(law, types.text) }
				]
			}
		])
	]
})
