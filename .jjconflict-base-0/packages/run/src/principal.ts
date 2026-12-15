/**
 * Who a call runs as. A Principal is minted only by `principal`, from a role of a generated module and claims of the
 * role's type, so its login, its database role and its claims' JSON are the role's own: a plain object of the same
 * members is no Principal (its claims are a private field, which makes the type nominal).
 */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
import type { Role } from "#run/program.ts"
=======
import type { Role, RoleAdmission } from "#run/program.ts"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import type { Role, RoleAdmission } from "#run/program.ts"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import type { Role, RoleAdmission } from "#run/program.ts"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

/** A role of login L and its claims' JSON, as `principal` made them. */
export class Principal<L extends string, Name extends string> {
	readonly login: L
	readonly role: Name
	readonly dbRole: string
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
	readonly #claims: string

	private constructor(login: L, role: Name, dbRole: string, claims: string) {
		this.login = login
		this.role = role
		this.dbRole = dbRole
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		this.#claims = claims
	}

	/** The claims' JSON, by the role's writer. */
	get claims(): string {
		return this.#claims
	}

	/** The principal of `role` with `claims`. */
	static of<L extends string, Name extends string, C>(
		role: Role<L, Name, C>,
		claims: C
	): Principal<L, Name> {
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
		return new Principal(role.login, role.name, role.dbRole, role.json(claims))
=======
		return new Principal(role.login, role.name, role.dbRole, role.admission, role.json(claims))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
		return new Principal(role.login, role.name, role.dbRole, role.admission, role.json(claims))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
		return new Principal(role.login, role.name, role.dbRole, role.admission, role.json(claims))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	}
}

/** Who a call runs as: `role` with `claims`, the role's login and database role and the claims' JSON by its writer. */
export const principal = <L extends string, Name extends string, C>(
	role: Role<L, Name, C>,
	claims: C
): Principal<L, Name> => Principal.of(role, claims)
