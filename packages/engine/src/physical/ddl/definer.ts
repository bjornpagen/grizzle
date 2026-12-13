/**
 * What the installation's own objects share as their DDL states them: the REVOKE that takes PUBLIC's privileges on an
 * object no role reads but through grizzle, the SECURITY DEFINER trigger function a guard or a judge runs as and the
 * load's mark it stands aside under, the refusal such a trigger raises, and the transaction id a guard compares a stamp
 * with.
 */
import { appendNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import type { TypeRef } from "#compiler/core/literal.ts"
import type { InstallBuilder } from "#compiler/physical/ddl/context.ts"
import { type InstallationSecret, prefixAt, secretRead, secretRowAt } from "#compiler/physical/ddl/secret.ts"
import type { Node } from "#compiler/physical/obligations/graph.ts"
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
import { binary, call, eq, lit, provedSelect, types } from "#compiler/sql/build.ts"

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
 * Whether a trigger stands aside under a load's apply (`markedApply`): `yields`, a capture, a guard of a closed
 * relation's rows, a row probe or the judge, whose work the apply does itself (its refills, its checks), naming the
 * installation's secret its mark is named by; `acts`, a trigger whose work no apply does instead, a clock's stamp, a
 * sealed unit's founding or the TRUNCATE guard (no apply truncates a table of the installation's), which acts under
 * every write.
 */
export type ApplyYield =
	| { readonly kind: "yields"; readonly secret: InstallationSecret }
	| { readonly kind: "acts" }

/** The kind of trigger every write meets as it is (ApplyYield `acts`). */
export const acts: ApplyYield = { kind: "acts" }

/** The kind of trigger that stands aside under a load's apply (ApplyYield `yields`), its mark named by `b`'s secret. */
export const yieldsIn = (b: InstallBuilder): ApplyYield => ({ kind: "yields", secret: b.secret })

/** What a trigger function of `apply` is created after: the secret its mark is named by, where it yields. */
export const yieldAfter = (apply: ApplyYield): ReadonlyArray<Node<"structure">> =>
	apply.kind === "yields" ? [apply.secret.node] : []

/**
 * The names of a load's mark (physical/ddl/load-apply.ts): `public`, the setting every load's apply states and any
 * session may, which a trigger reads first, so a write no apply makes reads one setting and goes on; and the suffix of
 * the setting named under the installation's prefix (physical/ddl/secret.ts prefixAt), which only a function that read
 * the secret names, and which the apply states beside it. Each is `on` while the apply runs and the empty text from the
 * moment it ends (load-apply.ts markCleared).
 */
export const applyMark = {
	public: "grizzle.apply",
	suffix: "_apply",
	on: "on"
} as const

/** The variable a yielding trigger reads the installation's prefix into, where the public mark is on. */
const markPrefix = "__mark_prefix"

/** `current_setting(<name>, true) = 'on'`: the setting `name` stated on by this transaction. */
const markedOn = (name: Expr): Expr =>
	eq(call("current_setting", [name, lit.bool(true)]), lit.text(applyMark.on, types.text))

/**
 * The prologue of a trigger that yields to a load's apply (ApplyYield `yields`): where the public mark is on, the
 * prefix off the secret's row into `markPrefix` (one heap fetch, physical/ddl/secret.ts), and where the setting the
 * prefix names is on too, the row let through untouched, OLD for a DELETE, NEW otherwise (each NULL for a statement's
 * trigger, whose return PostgreSQL ignores), and nothing else. A write no apply makes reads the public setting alone
 * and goes on; one whose session set the public setting itself reads the secret's row too and goes on, the secret's
 * setting being one no login names (secret.ts).
 */
const yieldToApply = (secret: InstallationSecret): PlStatement => ({
	kind: "if",
	branches: [
		{
			condition: markedOn(lit.text(applyMark.public, types.text)),
			body: [
				{
					kind: "into",
					statement: provedSelect(
						"oneRow",
						[{ expr: prefixAt("m"), name: { kind: "derived" } }],
						[secretRead(secret.secret, "m")],
						[secretRowAt("m")]
					),
					into: [markPrefix]
				},
				{
					kind: "if",
					branches: [
						{
							condition: markedOn(
								binary("||", { kind: "plVar", name: markPrefix }, lit.text(applyMark.suffix, types.text))
							),
							body: [
								{
									kind: "if",
									branches: [
										{
											condition: eq(
												{ kind: "plSpecial", name: "TG_OP" },
												lit.text("DELETE", types.text)
											),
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
			]
		}
	],
	else: []
})

/**
 * A trigger function of `body`, then RETURN NEW, SECURITY DEFINER, so its caller holds no privilege on what it reads,
 * its variables `declare`, led by `yieldToApply` where it yields to a load's apply (ApplyYield); and the REVOKE EXECUTE
 * that follows it at once.
 */
export const definerTrigger = (
	name: ObjectName,
	declare: ReadonlyArray<PlDeclaration>,
	body: ReadonlyArray<PlStatement>,
	apply: ApplyYield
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
			declare: apply.kind === "yields" ? [...declare, { name: markPrefix, type: types.text }] : declare,
			body: appendNonEmpty([...(apply.kind === "yields" ? [yieldToApply(apply.secret)] : []), ...body], {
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
