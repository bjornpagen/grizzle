/**
 * The REVOKE that takes PUBLIC's privileges on an object of the installation's own, which no role reads but through
 * grizzle: PUBLIC holds EXECUTE on every new function and USAGE on every new type, so each object takes them away and a
 * role is granted what it uses. A module of its own, which the installation's DDL modules import and which imports none
 * of them.
 *
 * @module
 */
import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import type { TypeRef } from "#compiler/core/literal.ts"
import type { GrantObjects, ObjectName, Privilege, Revoke } from "#compiler/sql/ast.ts"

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
