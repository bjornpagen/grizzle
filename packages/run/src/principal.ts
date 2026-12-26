/**
 * Who a call runs as. A Principal is minted only by `principal`, from a role of a generated module and claims of the
 * role's type, so its login, its database role and its claims' JSON are the role's own: a plain object of the same
 * members is no Principal (its claims are a private field, which makes the type nominal).
 */
import type { Role, RoleAdmission } from "#run/program.ts"

/** A role of login L and its claims' JSON, as `principal` made them. */
export class Principal<L extends string, Name extends string> {
	readonly login: L
	readonly role: Name
	readonly dbRole: string
	/** The role's admission of the programs it serves (R.admittedAll). */
	readonly admission: RoleAdmission
	readonly #claims: string

	private constructor(
		login: L,
		role: Name,
		dbRole: string,
		admission: RoleAdmission,
		claims: string
	) {
		this.login = login
		this.role = role
		this.dbRole = dbRole
		this.admission = admission
		this.#claims = claims
	}

	/** The claims' JSON, by the role's writer. */
	get claims(): string {
		return this.#claims
	}

	/** The principal of `role` with `claims`. */
	static of<L extends string, Name extends string, C>(
		role: Role<L, Name, C, boolean>,
		claims: C
	): Principal<L, Name> {
		return new Principal(role.login, role.name, role.dbRole, role.admission, role.json(claims))
	}
}

/** Who a call runs as: `role` with `claims`, the role's login and database role and the claims' JSON by its writer. */
export const principal = <L extends string, Name extends string, C>(
	role: Role<L, Name, C, boolean>,
	claims: C
): Principal<L, Name> => Principal.of(role, claims)
