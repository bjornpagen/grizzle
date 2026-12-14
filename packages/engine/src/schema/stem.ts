import * as Result from "@bjornpagen/grizzle-text/base/result"
import { catchCompileError } from "#compiler/core/canonical.ts"
import type { CompileError } from "#compiler/core/errors.ts"
import {
	admitDeclaredName,
	type DeclaredName,
	type Fitted,
	type InstallationKey,
	loginIdentity,
	roleIdentity
} from "#compiler/core/identity.ts"
import type { SourceLoc } from "#compiler/core/loc.ts"
import type { LoginDesc, RoleDesc } from "#compiler/ir/desc.ts"

/**
 * A login's or a role's stem: the PostgreSQL role its identity spells under the schema it is over (core/identity.ts
 * loginIdentity, roleIdentity), which `grizzle generate` commits and every installation installs under its role space
 * (core/identity.ts roleInSpace). login(...) and role(...) compute it once, as they build the value, which carries it,
 * its refusal too (types/schema/world.ts AnyLogin, AnyRole `stem`), for roleNameOf to read.
 */

/** A login's or a role's name, parsed as its ownership parses it (core/identity.ts DeclaredNamespace), or its refusal. */
const worldName = (
	name: string,
	kind: "login" | "role",
	loc: SourceLoc
): Result.Result<DeclaredName, CompileError> =>
	admitDeclaredName(name, `${kind} name ${JSON.stringify(name)}`, loc)

/**
 * A login's stem in the installation of key `key`, minted by the installer's function (core/identity.ts loginIdentity)
 * under the client schema its base's declared name gives there (schema/own.ts schemaInstallation): the role its migration creates, the one its layer's
 * pool logs in as and admission judges, at the stem; or its refusal, a name the naming door refuses or a role past
 * PostgreSQL's 63 bytes (IdentifierTooLong).
 */
export const loginStem = (
	login: LoginDesc,
	key: InstallationKey
): Result.Result<Fitted<"login">, CompileError> =>
	Result.flatMap(worldName(login.name, "login", login.loc), (name) =>
		catchCompileError(() => loginIdentity(key, name, login.loc))
	)

/**
 * A role's theory role, minted as loginStem mints a login's (core/identity.ts roleIdentity), or its refusal: the one
 * derivation of a role's identity, which role(...) records once (core/stems.ts) and its stem, its schema of views and
 * its served artifacts read.
 */
export const theoryRole = (
	role: RoleDesc,
	key: InstallationKey
): Result.Result<Fitted<"role">, CompileError> =>
	Result.flatMap(worldName(role.name, "role", role.loc), (name) =>
		catchCompileError(() => roleIdentity(key, name, role.loc))
	)
