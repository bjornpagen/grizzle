import * as Result from "@bjornpagen/grizzle-text/base/result"
import { type InstalledRoleTooLong, roleInSpace, type RoleSpace } from "#compiler/core/identity.ts"
import { compareStrings, mapInput, thenBy } from "#compiler/core/order.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import type { ManifestStatement } from "#compiler/sql/ast.ts"
import type {
	AlterDefaultPrivileges,
	CreatePolicy,
	GrantObjects,
	Grantee,
	Privilege
} from "#compiler/sql/ast.ts"
import { printFunctionSignature, printObjectName, storedSettingValue } from "#compiler/sql/print.ts"

/** The object families a privilege is held on: a column's is a privilege held on it beyond its table's; a database's is
 * the current database's. */
export const privilegeFamilyNames = [
	"schema",
	"table",
	"column",
	"sequence",
	"type",
	"function",
	"database"
] as const
export type PrivilegeFamily = (typeof privilegeFamilyNames)[number]

/**
 * Each family's privilege types, as PostgreSQL defines them on it, but a database's: CONNECT, which each login holds by
 * a grant of its own and no theory role holds, and TEMPORARY, which no installation grants any role
 * (physical/ddl/roles.ts addWorlds: a write's carriers travel in its transaction's settings), both granted or revoked
 * by `grizzle migrate`'s sign-in (sql/catalog.ts signInBlock), which revokes both from PUBLIC; CREATE is the database
 * owner's, which no check judges.
 */
export const privilegeFamilies: Readonly<Record<PrivilegeFamily, ReadonlyArray<string>>> = {
	schema: ["USAGE", "CREATE"],
	table: ["SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE", "REFERENCES", "TRIGGER", "MAINTAIN"],
	column: ["SELECT", "INSERT", "UPDATE", "REFERENCES"],
	sequence: ["USAGE", "SELECT", "UPDATE"],
	type: ["USAGE"],
	function: ["EXECUTE"],
	database: ["CONNECT", "TEMPORARY"]
}

/** A privilege the role must hold: its family, its object as SQL text PostgreSQL resolves, where the catalog holds the
 * object (its schema and its name; a schema's own name twice), the column of a column privilege (empty for every other
 * family), and its type. Admission reads a role's privileges as its login, which holds no USAGE on the role's schema,
 * where PostgreSQL refuses a lookup by qualified name, so a relation is found through the catalog by schema and name.
 * The current database, which no manifest names, has its object, schema and name empty, and is found as the
 * database the check reads. */
export interface ExpectedPrivilege {
	readonly family: PrivilegeFamily
	readonly object: string
	readonly schema: string
	readonly name: string
	readonly column: string
	readonly privilege: string
}

/** An object a grant names: as SQL text, and where the catalog holds it. */
interface GrantedObject {
	readonly object: string
	readonly schema: string
	readonly name: string
}

/** A policy naming a role: its table's name in the installed schema and its own. */
export interface ExpectedPolicy {
	readonly table: string
	readonly name: string
}

/** What admission requires of one login or role, and of the database's settings, as the target snapshot installs them.
 * Both admissions read these, from the manifest's statements: Db.open's of the opened role and its login, and the drift
 * check after `grizzle migrate` of every login and role the snapshot creates.
 * - Settings, each a map from parameter to the value PostgreSQL stores (storedSettingValue): a login's or role's own
 *   exactly (every ALTER ROLE <role> SET the manifest holds: a login's defaults, its search_path pin among them, a
 *   theory role's none), none for it in this database alone (ALTER ROLE ... IN DATABASE ... SET, which takes
 *   precedence over its own at login); the database's own defaults are its owner's, none of them grizzle's (it sets no
 *   database default). grizzle never issues a session-level SET.
 * - Privileges, as PostgreSQL itself judges them: what the role may do to each object of the judged schemas
 *   (judgedSchemas: the installed schema, every schema of views and every role's), and to each other schema the
 *   snapshot grants on, through its own grants, PUBLIC's and every
 *   role it inherits from (has_*_privilege), is exactly what the manifest grants it, a column-level privilege
 *   (GRANT ... (<columns>)) judged on each column beyond what the role holds on the whole table. An expected privilege
 *   names its object in the SQL the GRANT names it with, which PostgreSQL resolves to the object's OID (to_regclass and
 *   its kin), so the comparison is by catalog identity, never by a spelling of a name. On the current database, the
 *   role's own CONNECT and TEMPORARY grants exactly: a login's CONNECT, which migrate's sign-in grants it, and no
 *   TEMPORARY; PUBLIC's, which the drift check judges once for the database, none.
 * - Attributes: a login logs in and inherits nothing; a theory role does not log in; neither is a superuser, creates
 *   databases or roles, replicates or bypasses row security.
 * - Memberships, judged over every grant of a pair (one per grantor): the roles a login is granted, each WITH INHERIT
 *   FALSE, SET TRUE and no ADMIN, exactly; a theory role is granted none. A role granted beyond them is tolerated only
 *   WITH SET FALSE and no ADMIN, so it opens no SET ROLE path; what it passes on by inheritance is the privileges'
 *   business, which judge what the role can do, its own grants and every role it inherits from alike.
 * - Members: the roles granted this one: a theory role's exactly its login, WITH INHERIT FALSE, SET TRUE and no ADMIN;
 *   a login's none. A member beyond them is tolerated only WITH INHERIT FALSE, SET FALSE and no ADMIN, so nothing acts
 *   through the role but its login.
 * - Policies: the policies naming the role, on the installed schema's tables, exactly, by table and name; and row
 *   security, enabled and not forced, on every table the role writes through a query entry (the tables of its policies
 *   that filter rows, every one but a whole entry's `true`, that the manifest enables row security on).
 * The policies' predicates and the views' definitions are the drift check's, which compares them as PostgreSQL deparses
 * them. */
export interface RoleExpectation {
	readonly role: string
	/** Whether it may log in: a login, or a theory role. */
	readonly login: boolean
	/**
	 * Whether it holds the replication right: the installation's decoder login, by the name its snapshot gives it
	 * (deploy/snapshot/objects.ts decoderLoginOf), which reads its live source's slot, and no other role.
	 */
	readonly replication: boolean
	/** Its own defaults, by parameter. */
	readonly settings: ReadonlyMap<string, string>
	/** Each privilege once, by family, object, column and type. */
	readonly privileges: ReadonlyArray<ExpectedPrivilege>
	/** The schemas whose objects' privileges are judged (judgedSchemas). */
	readonly schemas: ReadonlyArray<string>
	/** The other schemas its privileges name, whose own privileges are read. */
	readonly otherSchemas: ReadonlyArray<string>
	/** The roles it is granted, sorted. */
	readonly memberships: ReadonlyArray<string>
	/** The roles granted it, sorted: a theory role's login. */
	readonly members: ReadonlyArray<string>
	/**
	 * Whether the migration identity inherits it: every role the installation creates, which the identity adopts
	 * (sql/ast.ts AdoptRole), so it holds the role's privileges and terminates the role's backends.
	 */
	readonly adopted: boolean
	/** The policies naming it, sorted by table and name. */
	readonly policies: ReadonlyArray<ExpectedPolicy>
	/** The tables of the installed schema it writes through a query entry, whose row security must stand, sorted. */
	readonly secured: ReadonlyArray<string>
}

const familyOf = (on: GrantObjects): PrivilegeFamily => {
	switch (on.kind) {
		case "SCHEMA":
			return "schema"
		case "TABLE":
			return "table"
		case "DOMAIN":
		case "TYPE":
			return "type"
		case "FUNCTION":
			return "function"
	}
}

/** Each object a grant names, as SQL text PostgreSQL resolves (a schema by its quoted name, a relation or a type by
 * its qualified name, a function by its signature) and by its schema and name. */
const objectsOf = (on: GrantObjects): ReadonlyArray<GrantedObject> => {
	switch (on.kind) {
		case "SCHEMA":
			return on.names.map((n) => ({ object: quoteIdent(n), schema: n, name: n }))
		case "TABLE":
		case "DOMAIN":
		case "TYPE":
			return on.names.map((n) => ({ object: printObjectName(n), schema: n.schema, name: n.name }))
		case "FUNCTION":
			return on.names.map((n) => ({
				object: printFunctionSignature(n),
				schema: n.schema,
				name: n.name
			}))
	}
}

/** The privilege types a grant of `privilege` gives on an object of `family`: ALL is every type the family has. */
const typesOf = (family: PrivilegeFamily, privilege: Privilege): ReadonlyArray<string> =>
	privilege === "ALL" ? privilegeFamilies[family] : [privilege]

const privilegeKey = (p: ExpectedPrivilege): string =>
	`${p.family}\u0000${p.object}\u0000${p.column}\u0000${p.privilege}`

/**
 * The schemas the installation's objects are judged in, and every role's privileges on them: the installed schema, every
 * schema the manifest creates, in its order (each level's, each level's of whole views and each role's of query views),
 * then the schema of each theory role it creates that it creates no schema for, named as its role is
 * (core/identity.ts identity.roleSchema), in its order: a role's schema stands exactly when the role holds a query
 * entry, so one a previous installation created for a role that holds none, its views with it, is judged too, and found
 * where it still stands, never left unread.
 */
export const judgedSchemas = (
	statements: ReadonlyArray<ManifestStatement>,
	schema: string
): ReadonlyArray<string> => {
	const created = [
		schema,
		...statements.flatMap((s) => (s.kind === "createSchema" && s.name !== schema ? [s.name] : []))
	]
	const roleSchemas = statements.flatMap((s) =>
		s.kind === "grantRole" && !created.includes(s.role) ? [s.role] : []
	)
	return [...created, ...new Set(roleSchemas)]
}

const namesRole = (grantees: ReadonlyArray<Grantee>, role: string): boolean =>
	grantees.some((g) => g.kind === "role" && g.name === role)

/** The privileges a grant or a revocation of `privileges` on `on` names: each object's, each privilege's types. */
const privilegesOn = (
	on: GrantObjects,
	privileges: ReadonlyArray<Privilege>
): ReadonlyArray<ExpectedPrivilege> => {
	const family = familyOf(on)
	return objectsOf(on).flatMap((o) =>
		privileges.flatMap((privilege) =>
			typesOf(family, privilege).map((type) => ({ family, ...o, column: "", privilege: type }))
		)
	)
}

/** The privileges `s` grants `role`: a table-wide grant's, a column grant's on each of its columns, and EXECUTE on a
 * declared function handed over to it, which its owner holds as every function's owner does. */
const grantedTo = (s: ManifestStatement, role: string): ReadonlyArray<ExpectedPrivilege> => {
	if (s.kind === "grant") {
		return namesRole(s.to, role) ? privilegesOn(s.on, s.privileges) : []
	}
	if (s.kind === "handOverFunction") {
		return s.owner === role ? privilegesOn({ kind: "FUNCTION", names: [s.name] }, ["EXECUTE"]) : []
	}
	if (s.kind !== "grantColumns" || s.to !== role) {
		return []
	}
	return s.columns.map((column): ExpectedPrivilege => ({
		family: "column",
		object: printObjectName(s.table),
		schema: s.table.schema,
		name: s.table.name,
		column,
		privilege: s.privilege
	}))
}

/** The privileges `s` revokes from `role`. */
const revokedFrom = (s: ManifestStatement, role: string): ReadonlyArray<ExpectedPrivilege> =>
	s.kind === "revoke" && namesRole(s.from, role) ? privilegesOn(s.on, s.privileges) : []

/** The privileges the manifest's statements leave `role`, in order: a grant adds its privileges, a revocation removes
 * them. */
const privilegesOf = (
	statements: ReadonlyArray<ManifestStatement>,
	role: string
): ReadonlyArray<ExpectedPrivilege> => {
	const privileges = new Map<string, ExpectedPrivilege>()
	for (const s of statements) {
		for (const p of grantedTo(s, role)) {
			privileges.set(privilegeKey(p), p)
		}
		for (const p of revokedFrom(s, role)) {
			privileges.delete(privilegeKey(p))
		}
	}
	return [...privileges.values()]
}

/** The CONNECT on the current database every login holds by a grant of its own (privilegeFamilies). */
const connects: ExpectedPrivilege = {
	family: "database",
	object: "",
	schema: "",
	name: "",
	column: "",
	privilege: "CONNECT"
}

/** Whether a policy's filter admits every row (`true`), as a whole entry's does: row security is a query entry's to
 * need. */
const admitsEveryRow = (p: CreatePolicy): boolean =>
	p.filter.kind === "literal" && p.filter.value.kind === "bool" && p.filter.value.value

/** The expectation of `role` in the installed schema `schema`, from the manifest's statements in order: a grant to the
 * role adds its privileges, a revoke from it removes them, a membership granted to it is one of its memberships, a
 * policy naming it one of its policies, and a stored default of the role one of its settings. The manifest grants
 * PUBLIC nothing, so no grant to PUBLIC adds to a role's. The replication right is the decoder login's, `decoder`, the
 * name the snapshot's decoder object gives it (deploy/snapshot/objects.ts decoderLoginOf), none where it installs no
 * live source. */
export const roleExpectation = (
	statements: ReadonlyArray<ManifestStatement>,
	schema: string,
	role: string,
	decoder: string | undefined
): RoleExpectation => {
	const schemas = judgedSchemas(statements, schema)
	const otherSchemas = new Set(
		statements.flatMap((s) =>
			s.kind === "grant" && s.on.kind === "SCHEMA" && namesRole(s.to, role)
				? s.on.names.filter((n) => !schemas.includes(n))
				: []
		)
	)
	const memberships = new Set(
		statements.flatMap((s) => (s.kind === "grantRole" && s.to === role ? [s.role] : []))
	)
	const members = new Set(
		statements.flatMap((s) => (s.kind === "grantRole" && s.role === role ? [s.to] : []))
	)
	const namingPolicies = statements.flatMap((s) =>
		s.kind === "createPolicy" && s.role === role ? [s] : []
	)
	const filtered = new Set(
		namingPolicies.filter((p) => !admitsEveryRow(p)).map((p) => p.table.name)
	)
	const rowSecure = new Set(
		statements.flatMap((s) =>
			s.kind === "alterTable" &&
			s.actions.some((a) => a.kind === "enableRowSecurity") &&
			schemas.includes(s.table.schema)
				? [s.table.name]
				: []
		)
	)
	const logins = statements.flatMap((s) =>
		s.kind === "createRole" && s.name === role ? [s.login] : []
	)
	/** A role the manifest does not create logs in nowhere. */
	const logsIn = logins.at(-1) === true
	return {
		role,
		login: logsIn,
		replication: logins.length > 0 && role === decoder,
		settings: new Map(
			statements.flatMap((s) =>
				s.kind === "alterRole" && s.name === role
					? [[s.action.setting.parameter, storedSettingValue(s.action.setting)] as const]
					: []
			)
		),
		privileges: logsIn
			? [...privilegesOf(statements, role), connects]
			: privilegesOf(statements, role),
		schemas,
		otherSchemas: [...otherSchemas].toSorted(compareStrings),
		memberships: [...memberships].toSorted(compareStrings),
		members: [...members].toSorted(compareStrings),
		adopted: statements.some((s) => s.kind === "adoptRole" && s.role === role),
		policies: namingPolicies
			.map((p) => ({ table: p.table.name, name: p.name }))
			.toSorted(
				thenBy(
					mapInput(
						compareStrings,
						(p: { readonly table: string; readonly name: string }) => p.table
					),
					mapInput(compareStrings, (p: { readonly table: string; readonly name: string }) => p.name)
				)
			),
		secured: [...filtered].filter((t) => rowSecure.has(t)).toSorted(compareStrings)
	}
}

/** Each of `stems` under the role space `space`, in order (core/identity.ts roleInSpace), or the first refused. */
const installedAll = (
	space: RoleSpace,
	stems: ReadonlyArray<string>
): Result.Result<ReadonlyArray<string>, InstalledRoleTooLong> => {
	const out: Array<string> = []
	for (const stem of stems) {
		const role = roleInSpace(space, stem)
		if (!role.ok) {
			return role
		}
		out.push(role.value)
	}
	return Result.ok(out)
}

/**
 * `expectation`, which names the manifest's roles by their stems, as the installation of role space `space` installs
 * it: the role, each role it is granted and each granted it, under the space, as the cluster names them; its
 * privileges, schemas and policies are the database's, named as the manifest names them. A prefix keeps the stems'
 * order. The first role past PostgreSQL's longest identifier refuses it.
 */
export const installedExpectation = (
	expectation: RoleExpectation,
	space: RoleSpace
): Result.Result<RoleExpectation, InstalledRoleTooLong> =>
	Result.flatMap(roleInSpace(space, expectation.role), (role) =>
		Result.flatMap(installedAll(space, expectation.memberships), (memberships) =>
			Result.map(installedAll(space, expectation.members), (members) => ({
				...expectation,
				role,
				memberships,
				members
			}))
		)
	)

/** The logins and roles the manifest creates, in its order. */
export const manifestRoles = (
	statements: ReadonlyArray<ManifestStatement>
): ReadonlyArray<string> => statements.flatMap((s) => (s.kind === "createRole" ? [s.name] : []))

/** Where a default privilege applies: to the owner's future objects in every schema, or in one. */
export type DefaultScope =
	| { readonly kind: "everywhere" }
	| { readonly kind: "schema"; readonly schema: string }

/** One privilege the owner's future objects of a kind get by default, granted to someone other than the owner. */
export interface DefaultGrant {
	readonly scope: DefaultScope
	readonly on: AlterDefaultPrivileges["on"]
	readonly grantee: Grantee
	readonly privilege: Privilege
}

/**
 * The default privileges the drift check judges: of the owner's future objects, everywhere and in each schema the
 * installation holds, those granted to anyone but the owner. The owner creates every object of the installation, so a
 * default privilege of its is a privilege on whatever a later migration creates: PUBLIC holds none, so the snapshot's
 * revokes leave exactly PostgreSQL's own defaults they do not take away (`left`), and every other one is drift.
 */
export interface DefaultPrivilegesExpectation {
	readonly schemas: ReadonlyArray<string>
	readonly left: ReadonlyArray<DefaultGrant>
}

const everywhere: DefaultScope = { kind: "everywhere" }

/** PostgreSQL's own default privileges beyond an object's owner (acldefault): EXECUTE on a function, USAGE on a type. */
const builtinDefaults: ReadonlyArray<DefaultGrant> = [
	{ scope: everywhere, on: "FUNCTIONS", grantee: { kind: "PUBLIC" }, privilege: "EXECUTE" },
	{ scope: everywhere, on: "TYPES", grantee: { kind: "PUBLIC" }, privilege: "USAGE" }
]

const sameGrantee = (a: Grantee, b: Grantee): boolean =>
	a.kind === "PUBLIC" ? b.kind === "PUBLIC" : b.kind === "role" && a.name === b.name

/**
 * The default privileges `statements` leave (DefaultPrivilegesExpectation), as the list the drift check reads each of:
 * PostgreSQL's own, but each a global ALTER DEFAULT PRIVILEGES ... REVOKE takes away (one in a schema only adds to the
 * global ones, so it takes nothing away), for the migration identity, the owner, judged in the installation's schemas
 * (judgedSchemas). None for statements that alter no default privilege, the empty snapshot's: an installation of
 * nothing has no owner whose future objects it speaks for, and an owner's global defaults outlive its installations, so
 * another installation of the same owner (or a database's own hardening) is no drift of it.
 */
export const defaultPrivilegesExpectations = (
	statements: ReadonlyArray<ManifestStatement>,
	schema: string
): ReadonlyArray<DefaultPrivilegesExpectation> => {
	const revokes = statements.flatMap((s) => (s.kind === "alterDefaultPrivileges" ? [s] : []))
	if (revokes.length === 0) {
		return []
	}
	return [
		{
			schemas: judgedSchemas(statements, schema),
			left: builtinDefaults.filter(
				(g) =>
					!revokes.some(
						(r) =>
							r.inSchema === undefined &&
							r.on === g.on &&
							r.from.some((f) => sameGrantee(f, g.grantee)) &&
							(r.privileges.includes("ALL") || r.privileges.includes(g.privilege))
					)
			)
		}
	]
}
