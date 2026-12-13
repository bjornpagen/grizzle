/**
 * What the installation's own objects share as their DDL states them: the REVOKE that takes PUBLIC's privileges on an
 * object no role reads but through grizzle, the SECURITY DEFINER trigger function a guard or a judge runs as, the
 * refusal such a trigger raises, and the transaction id a guard compares a stamp with.
 */
import { appendNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { ownerApplySetting } from "#compiler/core/identity.ts"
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
import { and, call, eq, lit, types } from "#compiler/sql/build.ts"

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
 * Whether a trigger acts under an owner's apply (`ownerApplies`): `yields`, a capture, a guard of a closed relation, a
 * row probe or the judge, whose work a load's apply does itself (its refills, its checks); `acts`, a trigger whose work
 * no apply does instead, a clock's stamp or a sealed unit's founding, which acts under every write.
 */
export type OwnerApply = "yields" | "acts"

/**
 * Whether the session is an owner's apply: its session user the installation's owner, the role every function of the
 * installation is defined by, so inside a SECURITY DEFINER function SESSION_USER = CURRENT_USER, and the transaction's
 * ownerApplySetting stated (core/identity.ts). One comparison of two names and one read of a setting, no catalog read,
 * on every trigger's path. A served login is never the owner, so no setting it states makes this hold.
 */
const ownerApplies: Expr = and([
	eq({ kind: "user", name: "SESSION_USER" }, { kind: "user", name: "CURRENT_USER" }),
	eq(
		call("current_setting", [lit.text(ownerApplySetting.name, types.text), lit.bool(true)]),
		lit.text(ownerApplySetting.value, types.text)
	)
])

/**
 * The prologue of a trigger that yields to an owner's apply (OwnerApply `yields`): where `ownerApplies` holds, it lets
 * the row through untouched, OLD for a DELETE, NEW otherwise (each NULL for a statement's trigger, whose return
 * PostgreSQL ignores), and does nothing else.
 */
const yieldToOwnerApply: PlStatement = {
	kind: "if",
	branches: [
		{
			condition: ownerApplies,
			body: [
				{
					kind: "if",
					branches: [
						{
							condition: eq({ kind: "plSpecial", name: "TG_OP" }, lit.text("DELETE", types.text)),
							body: [{ kind: "return", value: { kind: "plSpecial", name: "OLD" } }]
						}
					],
					else: []
				},
				{ kind: "return", value: { kind: "plSpecial", name: "NEW" } }
			]
		}
	],
	else: []
}

/**
 * A trigger function of `body`, then RETURN NEW, SECURITY DEFINER, so its caller holds no privilege on what it reads,
 * its variables `declare`, led by `yieldToOwnerApply` where it yields to an owner's apply (OwnerApply); and the REVOKE
 * EXECUTE that follows it at once.
 */
export const definerTrigger = (
	name: ObjectName,
	declare: ReadonlyArray<PlDeclaration>,
	body: ReadonlyArray<PlStatement>,
	apply: OwnerApply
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
			body: appendNonEmpty([...(apply === "yields" ? [yieldToOwnerApply] : []), ...body], {
				kind: "return",
				value: { kind: "plSpecial", name: "NEW" }
			})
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
