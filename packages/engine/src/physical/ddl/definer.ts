/**
 * What the installation's own objects share as their DDL states them: the REVOKE that takes PUBLIC's privileges on an
 * object no role reads but through grizzle, the SECURITY DEFINER trigger function a guard or a judge runs as, the
 * refusal such a trigger raises, and the transaction id a guard compares a stamp with.
 */
import { appendNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import type { TypeRef } from "#compiler/core/literal.ts"
import { noAdvice } from "#compiler/sql/advice.ts"
import type {
	Expr,
	GrantObjects,
	ObjectName,
	PlDeclaration,
	PlFunction,
	PlStatement,
	Privilege,
	Revoke
} from "#compiler/sql/ast.ts"
import { call, lit, types } from "#compiler/sql/build.ts"

/**
 * REVOKE <privileges> ON <on> FROM PUBLIC: PUBLIC holds EXECUTE on every new function and USAGE on every new type, so
 * an object of the installation's own takes them away, and a role is granted what it uses.
 */
export const revokedFromPublic = (
	privileges: NonEmptyReadonlyArray<Privilege>,
	on: GrantObjects
): Revoke => ({ kind: "revoke", privileges, on, from: [{ kind: "PUBLIC" }] })

/** REVOKE EXECUTE ON FUNCTION <fn>(<args>) FROM PUBLIC. */
export const revokeExecute = (fn: ObjectName, args: ReadonlyArray<TypeRef>): Revoke =>
	revokedFromPublic(["EXECUTE"], { kind: "FUNCTION", names: [{ ...fn, args }] })

/**
 * A trigger function of `body`, then RETURN NEW, SECURITY DEFINER, so its caller holds no privilege on what it reads,
 * its variables `declare`; and the REVOKE EXECUTE that follows it at once.
 */
export const definerTrigger = (
	name: ObjectName,
	declare: ReadonlyArray<PlDeclaration>,
	body: ReadonlyArray<PlStatement>
): readonly [PlFunction, Revoke] => [
	{
		kind: "createFunction",
		advice: noAdvice,
		language: "plpgsql",
		runsUnder: "closedPath",
		name,
		params: [],
		returns: "trigger",
		volatility: "VOLATILE",
		parallel: "UNSAFE",
		security: "DEFINER",
		body: {
			declare,
			body: appendNonEmpty(body, { kind: "return", value: { kind: "plSpecial", name: "NEW" } })
		}
	},
	revokeExecute(name, [])
]

/** The constraint a trigger's refusal reports (triggerRefusal): one of its name, or none. */
export type ReportedConstraint =
	| { readonly kind: "constraint"; readonly name: string }
	| { readonly kind: "none" }

/**
 * The refusal a trigger raises of a write of its table: the SQLSTATE `errcode`, the constraint it reports where it
 * reports one, its message and its hint, its table named by the trigger's own TG_TABLE_SCHEMA and TG_TABLE_NAME.
 */
export const triggerRefusal = (refusal: {
	readonly errcode: string
	readonly constraint: ReportedConstraint
	readonly message: string
	readonly hint: string
}): PlStatement => ({
	kind: "raise",
	message: refusal.message,
	using: [
		{ option: "ERRCODE", value: lit.text(refusal.errcode, types.text) },
		...(refusal.constraint.kind === "none"
			? []
			: [{ option: "CONSTRAINT", value: lit.text(refusal.constraint.name, types.text) } as const]),
		{ option: "SCHEMA", value: { kind: "plSpecial", name: "TG_TABLE_SCHEMA" } },
		{ option: "TABLE", value: { kind: "plSpecial", name: "TG_TABLE_NAME" } },
		{ option: "HINT", value: lit.text(refusal.hint, types.text) }
	]
})

/** This transaction's 64-bit id, the top-level transaction's inside a savepoint too (PostgreSQL 19, xid8funcs.c
 * pg_current_xact_id, GetTopFullTransactionId). */
export const thisTransaction: Expr = call("pg_current_xact_id", [])
