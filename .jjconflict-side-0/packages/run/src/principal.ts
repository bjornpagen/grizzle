/**
 * Who a call runs as. A Principal is minted only by `principal`, from a role of a generated module and claims of the
 * role's type, so its database role and its claims' JSON are the role's own: a plain object of the same members is no
 * Principal (its claims are a private field, which makes the type nominal).
 */
import type { Role } from "#run/program.ts"

/** A role and its claims' JSON, as `principal` made them. */
export class Principal<Name extends string> {
	readonly role: Name
	readonly dbRole: string
	readonly #claims: string

	private constructor(role: Name, dbRole: string, claims: string) {
		this.role = role
		this.dbRole = dbRole
		this.#claims = claims
	}

	/** The claims' JSON, by the role's writer. */
	get claims(): string {
		return this.#claims
	}

	/** The principal of `role` with `claims`. */
	static of<Name extends string, C>(role: Role<Name, C>, claims: C): Principal<Name> {
		return new Principal(role.name, role.dbRole, role.json(claims))
	}
}

/** Who a call runs as: `role` with `claims`, the role's database role and the claims' JSON by the role's writer. */
export const principal = <Name extends string, C>(
	role: Role<Name, C>,
	claims: C
): Principal<Name> => Principal.of(role, claims)
