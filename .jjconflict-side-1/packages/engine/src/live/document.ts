/**
 * A served program's route over HTTP, and the wire a login's OpenAPI document carries for a client: the one spelling of
 * the route's path, which the HTTP handler routes by, the document names its operation by and the client posts to, and
 * the one type of the document's wire, which its writer (packages/openapi openapi.ts) writes and its reader
 * (packages/openapi document.ts) reads back, its shape the document's format (core/format-version.ts formatOf).
 *
 * Runtime-free and browser-safe: types and one path printer.
 */
import type { MemberWire, RoleWitness } from "#compiler/live/shape.ts"
import type { WireScalar } from "#compiler/live/wire.ts"

/** A route: the declared names of a login, one of its roles, and one program of that role's workload. */
export interface HttpRoute {
	readonly login: string
	readonly role: string
	readonly program: string
}

/** The path of a route's one call, `/<login>/<role>/<program>`, every segment a declared name. */
export const routePath = (route: HttpRoute): string =>
	`/${route.login}/${route.role}/${route.program}`

/**
 * A program's wire as its login's document carries it (live/member.ts ServedWire): the digest its calls name in their
 * wire header, and its member's shape.
 */
export type DocumentProgramWire = {
	readonly digest: string
	readonly member: MemberWire
}

/**
 * A role's wire as its login's document carries it: the witness its errors are decoded by, whether its calls send the
 * bearer token, exactly where it reads a context of a token's claims, as the operation's `security` states it, and each
 * program it serves by name, none for a role its login's workloads serve none.
 */
export type DocumentRoleWire = {
	readonly witness: RoleWitness<WireScalar>
	readonly bearer: boolean
	readonly programs: { readonly [program: string]: DocumentProgramWire }
}

/** A login's wire as its document carries it, its references read through: the login's name, and each role by name. */
export type DocumentWire = {
	readonly login: string
	readonly roles: { readonly [role: string]: DocumentRoleWire }
}
