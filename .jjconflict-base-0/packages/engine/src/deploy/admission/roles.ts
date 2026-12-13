import * as Result from "@bjornpagen/grizzle-text/base/result"
import { canonicalTextOf } from "#compiler/core/canonical.ts"
import {
	type ClusterRole,
	type InstalledRoleTooLong,
	roleInSpace,
	type RoleSpace
} from "#compiler/core/identity.ts"
import { compareStrings, mapInput, thenBy } from "#compiler/core/order.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import type { DecoderLogin } from "#compiler/deploy/snapshot/objects.ts"
import type { ManifestStatement } from "#compiler/sql/ast.ts"
import type {
	AlterDefaultPrivileges,
	CreateRole,
	GrantObjects,
	Grantee,
	Privilege
} from "#compiler/sql/ast.ts"
import { loginDatabaseGrants } from "#compiler/sql/catalog.ts"
import {
	printFunctionSignature,
	printObjectName,
	connectionLimitValue,
	storedSettingValue
} from "#compiler/sql/print.ts"

/**
 * The object families a privilege is held on, each with its privilege types, as PostgreSQL defines them on it, the one
 * roster of both: a column's is a privilege held on it beyond its table's; a database's is the current database's:
 * CONNECT and TEMPORARY, which each login holds by a grant of its own and no theory role holds (TEMPORARY for the COPY
 * stages a login makes as itself, sql/catalog.ts StageStatement), both granted by `grizzle migrate`'s sign-in
 * (sql/catalog.ts signInBlock), which revokes both from PUBLIC, and TEMPORARY the installation's apply role holds by its
 * own DatabaseGrants (physical/ddl/load-apply.ts addApplyRole); CREATE is the database owner's, which no check judges.
 */
export const privilegeFamilies = {
	schema: ["USAGE", "CREATE"],
	table: ["SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE", "REFERENCES", "TRIGGER", "MAINTAIN"],
	column: ["SELECT", "INSERT", "UPDATE", "REFERENCES"],
	sequence: ["USAGE", "SELECT", "UPDATE"],
	type: ["USAGE"],
	function: ["EXECUTE"],
	database: ["CONNECT", "TEMPORARY"]
} as const
export type PrivilegeFamily = keyof typeof privilegeFamilies

/** The families, in the roster's order. */
export const privilegeFamilyNames: ReadonlyArray<PrivilegeFamily> = [
	"schema",
	"table",
	"column",
	"sequence",
	"type",
	"function",
	"database"
]

/** A privilege type of the family `F`, one of its roster's (privilegeFamilies). */
export type PrivilegeOf<F extends PrivilegeFamily> = (typeof privilegeFamilies)[F][number]

/**
 * An object a grant names: as SQL text PostgreSQL resolves, and where the catalog holds it (its schema and its name; a
 * schema's own name twice). Admission reads a role's privileges as its login, which holds no USAGE on the role's schema,
 * where PostgreSQL refuses a lookup by qualified name, so a relation is found through the catalog by schema and name.
 */
export interface GrantedObject {
	readonly object: string
	readonly schema: string
	readonly name: string
}

/** The families a grant gives a privilege on the whole of an object of: a schema, a table, a type or a function. */
type ObjectFamily = "schema" | "table" | "type" | "function"

/** A privilege on the whole of an object of the family `F`: the object, and a privilege of its family's roster. */
type ObjectPrivilege<F extends ObjectFamily> = F extends ObjectFamily
	? { readonly family: F; readonly on: GrantedObject; readonly privilege: PrivilegeOf<F> }
	: never

/**
 * A privilege the role must hold, by its family, each arm with exactly its own coordinates: on the whole of a schema,
 * table, type or function; on a column of a table beyond its table's, by the column's name; or on the current
 * database, which no manifest names and the check finds as the database it reads: a login's own CONNECT. The manifest
 * grants no sequence's privilege, which the check holds each role to none of.
 */
export type ExpectedPrivilege =
	| ObjectPrivilege<ObjectFamily>
	| { readonly family: "database"; readonly privilege: PrivilegeOf<"database"> }
	| {
			readonly family: "column"
			readonly on: GrantedObject
			readonly column: string
			readonly privilege: PrivilegeOf<"column">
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
 *   (judgedSchemas: the installed schema and every schema the manifest creates), and to each other schema the
 *   snapshot grants on, through its own grants, PUBLIC's and every
 *   role it inherits from (has_*_privilege), is exactly what the manifest grants it, a column-level privilege
 *   (GRANT ... (<columns>)) judged on each column beyond what the role holds on the whole table. An expected privilege
 *   names its object in the SQL the GRANT names it with, which PostgreSQL resolves to the object's OID (to_regclass and
 *   its kin), so the comparison is by catalog identity, never by a spelling of a name. On the current database, the
 *   role's own CONNECT and TEMPORARY grants exactly: a login's both, which migrate's sign-in grants it, a theory
 *   role's neither; PUBLIC's, which the drift check judges once for the database, none.
 * - Kind: a login or a theory role (LoginExpectation, TheoryRoleExpectation), each holding only what its kind is judged
 *   by. * - Attributes: a login logs in and inherits nothing; a theory role does not log in; neither is a superuser, creates
 *   databases or roles, replicates or bypasses row security.
 * - Memberships, judged over every grant of a pair (one per grantor): the roles a login is granted, each WITH INHERIT
 *   FALSE, SET TRUE and no ADMIN, exactly; a theory role is granted none. A role granted beyond them is tolerated only
 *   WITH SET FALSE and no ADMIN, so it opens no SET ROLE path; what it passes on by inheritance is the privileges'
 *   business, which judge what the role can do, its own grants and every role it inherits from alike.
 * - Members: the roles granted this one: a theory role's exactly its login, WITH INHERIT FALSE, SET TRUE and no ADMIN;
 *   a login's none. A member beyond them is tolerated only WITH INHERIT FALSE, SET FALSE and no ADMIN, so nothing acts
 *   through the role but its login.
 * - Policies: the policies naming the role, on the installed schema's tables, exactly, by table and name.
 * The policies' predicates, the tables' row security and the views' definitions are the drift check's, which compares
 * them as PostgreSQL deparses them. */
export type RoleExpectation<R extends string> = LoginExpectation<R> | TheoryRoleExpectation<R>

/**
 * What both kinds of role are judged by, `R` the type of its roles' names: the manifest's stems (string), or the
 * cluster's roles of one role space (ClusterRole, installedExpectation). Every role the manifest creates the migration
 * identity adopts (sql/ast.ts AdoptRole), inheriting it, so it holds the role's privileges and terminates its backends.
 */
interface JudgedRole<R extends string> {
	readonly role: R
	/** Each privilege once, by family, object, column and type. */
	readonly privileges: ReadonlyArray<ExpectedPrivilege>
	/** The schemas whose objects' privileges are judged (judgedSchemas). */
	readonly schemas: ReadonlyArray<string>
	/** The other schemas its privileges name, whose own privileges are read. */
	readonly otherSchemas: ReadonlyArray<string>
}

/** A login: LOGIN NOINHERIT, its connection limit, its own defaults, and the theory roles it is granted; granted to no role. */
export interface LoginExpectation<R extends string> extends JudgedRole<R> {
	readonly kind: "login"
	/**
	 * Whether it holds the replication right: the installation's decoder login, by the name its snapshot gives it
	 * (deploy/snapshot/objects.ts decoderLoginOf), which reads its live source's slot, and no other login.
	 */
	readonly replication: boolean
	/**
	 * Its CONNECTION LIMIT as pg_authid.rolconnlimit holds it (sql/print.ts connectionLimitValue): its declared count
	 * of sessions, or -1, unbounded, for the decoder login.
	 */
	readonly connections: number
	/** Its own defaults, by parameter. */
	readonly settings: ReadonlyMap<string, string>
	/** The roles it is granted, sorted. */
	readonly memberships: ReadonlyArray<R>
}

/**
 * A theory role: NOLOGIN, with no defaults of its own and granted no role; granted to its login, and named by its
 * policies.
 */
export interface TheoryRoleExpectation<R extends string> extends JudgedRole<R> {
	readonly kind: "theoryRole"
	/** The roles granted it, sorted: its login. */
	readonly members: ReadonlyArray<R>
	/** The policies naming it, sorted by table and name. */
	readonly policies: ReadonlyArray<ExpectedPolicy>
}

const familyOf = (on: GrantObjects): ObjectFamily => {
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

/**
 * The privilege types of `family`'s roster a grant of `privilege` gives on an object of it: ALL is every type the family
 * has, and any other its one type, read against the roster, so a privilege is typed by its family.
 */
const typesOf = <F extends PrivilegeFamily>(
	family: F,
	privilege: Privilege
): ReadonlyArray<PrivilegeOf<F>> => {
	const roster: ReadonlyArray<PrivilegeOf<F>> = privilegeFamilies[family]
	return privilege === "ALL" ? roster : roster.filter((p) => p === privilege)
}

/** A privilege's identity, the text of its whole value (core/canonical.ts), the one key a set of them is held by. */
const privilegeKey = (p: ExpectedPrivilege): string => canonicalTextOf(p)

/**
 * The schemas the installation's objects are judged in, and every role's privileges on them: the installed schema, then
 * every schema the manifest creates, in its order (each level's, each level's of whole views and each role's of query
 * views). Those are the installation's own schemas, a role's schema of views among them exactly where the role holds a
 * query entry, named once where the manifest creates it (core/identity.ts identity.roleSchema); a role holding none
 * has no schema, so none is named for it.
 */
export const judgedSchemas = (
	statements: ReadonlyArray<ManifestStatement>,
	schema: string
): ReadonlyArray<string> => [
	schema,
	...statements.flatMap((s) => (s.kind === "createSchema" && s.name !== schema ? [s.name] : []))
]

const namesRole = (grantees: ReadonlyArray<Grantee>, role: string): boolean =>
	grantees.some((g) => g.kind === "role" && g.name === role)

/** The privileges a grant or a revocation of `privileges` on `on` names: each object's, each privilege's types. */
const privilegesOn = (
	on: GrantObjects,
	privileges: ReadonlyArray<Privilege>
): ReadonlyArray<ExpectedPrivilege> => {
	const family = familyOf(on)
	return objectsOf(on).flatMap((o) =>
		privileges.flatMap((privilege) => objectPrivileges(family, o, privilege))
	)
}

/** The privileges on the current database every login holds by a grant of its own, and no theory role holds: the
 * roster the sign-in grants and a login's drop revokes (sql/catalog.ts loginDatabaseGrants). */
const loginDatabasePrivileges: ReadonlyArray<ExpectedPrivilege> = loginDatabaseGrants.map(
	(privilege) => ({ family: "database", privilege })
)

/** The privileges a grant of `privilege` on the object `on` of `family` gives, each typed by its family. */
const objectPrivileges = (
	family: ObjectFamily,
	on: GrantedObject,
	privilege: Privilege
): ReadonlyArray<ExpectedPrivilege> => {
	switch (family) {
		case "schema":
			return typesOf(family, privilege).map((type) => ({ family, on, privilege: type }))
		case "table":
			return typesOf(family, privilege).map((type) => ({ family, on, privilege: type }))
		case "type":
			return typesOf(family, privilege).map((type) => ({ family, on, privilege: type }))
		case "function":
			return typesOf(family, privilege).map((type) => ({ family, on, privilege: type }))
	}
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
	if (s.kind === "databaseGrants") {
		return s.action === "grant" && s.role === role
			? s.privileges.map((privilege): ExpectedPrivilege => ({ family: "database", privilege }))
			: []
	}
	if (s.kind !== "grantColumns" || s.to !== role) {
		return []
	}
	const on = { object: printObjectName(s.table), schema: s.table.schema, name: s.table.name }
	return s.columns.map((column): ExpectedPrivilege => ({
		family: "column",
		on,
		column,
		privilege: s.privilege
	}))
}

/** The privileges `s` revokes from `role`. */
const revokedFrom = (s: ManifestStatement, role: string): ReadonlyArray<ExpectedPrivilege> =>
	s.kind === "revoke" && namesRole(s.from, role)
		? privilegesOn(s.on, s.privileges)
		: s.kind === "databaseGrants" && s.action === "revoke" && s.role === role
			? s.privileges.map((privilege): ExpectedPrivilege => ({ family: "database", privilege }))
			: []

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

/** The expectation of `role` in the installed schema `schema`, from the manifest's statements in order: a grant to the
 * role adds its privileges, a revoke from it removes them, a membership granted to it is one of its memberships, a
 * policy naming it one of its policies, and a stored default of the role one of its settings. The manifest grants
 * PUBLIC nothing, so no grant to PUBLIC adds to a role's. `role` is the manifest's CREATE ROLE of it, which says whether
 * it is a login or a theory role (manifestRoles). The replication right is the decoder login's, `decoder`, the name the
 * snapshot's decoder object gives it (deploy/snapshot/objects.ts decoderLoginOf), "none" where it installs no live
 * source. */
export const roleExpectation = (
	statements: ReadonlyArray<ManifestStatement>,
	schema: string,
	role: CreateRole,
	decoder: DecoderLogin
): RoleExpectation<string> => {
	const name = role.name
	const schemas = judgedSchemas(statements, schema)
	const judged: JudgedRole<string> = {
		role: name,
		privileges: privilegesOf(statements, name),
		schemas,
		otherSchemas: [
			...new Set(
				statements.flatMap((s) =>
					s.kind === "grant" && s.on.kind === "SCHEMA" && namesRole(s.to, name)
						? s.on.names.filter((n) => !schemas.includes(n))
						: []
				)
			)
		].toSorted(compareStrings)
	}
	if (role.attributes.kind === "login") {
		return {
			kind: "login",
			...judged,
			privileges: [...judged.privileges, ...loginDatabasePrivileges],
			replication: decoder.kind === "decoder" && name === decoder.login,
			connections: connectionLimitValue(role.attributes.connections),
			settings: new Map(
				statements.flatMap((s) =>
					s.kind === "alterRole" && s.name === name
						? [[s.action.setting.parameter, storedSettingValue(s.action.setting)] as const]
						: []
				)
			),
			memberships: [
				...new Set(
					statements.flatMap((s) => (s.kind === "grantRole" && s.to === name ? [s.role] : []))
				)
			].toSorted(compareStrings)
		}
	}
	const namingPolicies = statements.flatMap((s) =>
		s.kind === "createPolicy" && s.role === name ? [s] : []
	)
	return {
		kind: "theoryRole",
		...judged,
		members: [
			...new Set(
				statements.flatMap((s) => (s.kind === "grantRole" && s.role === name ? [s.to] : []))
			)
		].toSorted(compareStrings),
		policies: namingPolicies
			.map((p) => ({ table: p.table.name, name: p.name }))
			.toSorted(
				thenBy(
					mapInput(compareStrings, (p: ExpectedPolicy) => p.table),
					mapInput(compareStrings, (p: ExpectedPolicy) => p.name)
				)
			)
	}
}

/** Each of `stems` under the role space `space`, in order (core/identity.ts roleInSpace), or the first refused. */
const installedAll = (
	space: RoleSpace,
	stems: ReadonlyArray<string>
): Result.Result<ReadonlyArray<ClusterRole>, InstalledRoleTooLong> => {
	const out: Array<ClusterRole> = []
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
 * it: the role, each role it is granted and each granted it, under the space, as the cluster names them
 * (ClusterRole); its privileges, schemas and policies are the database's, named as the manifest names them. A prefix
 * keeps the stems' order. The first role past PostgreSQL's longest identifier refuses it. Admission takes only an
 * installed expectation, so a stem's is never judged against the cluster.
 */
export const installedExpectation = (
	expectation: RoleExpectation<string>,
	space: RoleSpace
): Result.Result<RoleExpectation<ClusterRole>, InstalledRoleTooLong> =>
	Result.flatMap(
		roleInSpace(space, expectation.role),
		(role): Result.Result<RoleExpectation<ClusterRole>, InstalledRoleTooLong> => {
			switch (expectation.kind) {
				case "login":
					return Result.map(
						installedAll(space, expectation.memberships),
						(memberships): RoleExpectation<ClusterRole> => ({ ...expectation, role, memberships })
					)
				case "theoryRole":
					return Result.map(
						installedAll(space, expectation.members),
						(members): RoleExpectation<ClusterRole> => ({ ...expectation, role, members })
					)
			}
		}
	)

/** The logins and roles the manifest creates, each its CREATE ROLE, in its order. */
export const manifestRoles = (
	statements: ReadonlyArray<ManifestStatement>
): ReadonlyArray<CreateRole> => statements.flatMap((s) => (s.kind === "createRole" ? [s] : []))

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
