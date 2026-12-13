import { builder } from "#compiler/core/builder.ts"
import { orThrow } from "#compiler/core/canonical.ts"
import { identifierOf, identity } from "#compiler/core/identity.ts"
import { roleIdentityOf } from "#compiler/core/stems.ts"
import { schemaInstallation } from "#compiler/schema/own.ts"
import { malformed } from "#compiler/schema/protocol.ts"
import { schemaDescOf } from "#compiler/schema/schema.ts"
import { roleDescOf } from "#compiler/schema/world.ts"
import type { AnySchema } from "#compiler/types/schema/schema.ts"
import type { AnyRole } from "#compiler/types/schema/world.ts"

/**
 * schemaNameOf(schema): the PostgreSQL schema grizzle installs a level's tables, rosters and functions in, minted by
 * the naming door as the installation mints it (schema/own.ts schemaInstallation); a schema is the database's, so it is
 * the same in every installation, whatever its role prefix. A table a role holds whole is read through its whole view,
 * in wholeSchemaNameOf of the schema that declares it; a role's query entries through their views, in
 * roleSchemaNameOf of the role. It throws CompileError for a value schema(...) or schema.extend did not build, and for a
 * name the installation refuses: a declared name the naming door refuses (MalformedDescription, or IdentifierTooLong
 * past 63 bytes), or one starting with `pg_`.
 */
export const schemaNameOf = builder("schemaNameOf", [1, 1], (schema: AnySchema): string => {
	const desc = schemaDescOf(schema)
	if (desc === undefined) {
		throw malformed("schemaNameOf", "a schema built by schema(...) or schema.extend(...)")
	}
	return identifierOf(orThrow(schemaInstallation(desc.name, desc.loc)))
})

/**
 * Where a role's query entries are read: its own schema of views, which the installation creates exactly when the role
 * holds a query entry, a view of each there for a direct SQL writer to read; or nowhere of its own, a role whose every
 * entry it holds whole, read through its relations' whole views (wholeSchemaNameOf), which has no schema to name.
 */
export type RoleViewSchema =
	| { readonly kind: "views"; readonly schema: string }
	| { readonly kind: "wholeOnly" }

/**
 * roleSchemaNameOf(role): the role's schema of its query entries' views (RoleViewSchema), named from the identity
 * role(...) minted once (core/stems.ts roleIdentityOf, core/identity.ts identity.roleSchema), so no name of a schema the
 * installation never creates can be had. A schema is the database's, so a role's is its stem's in every installation,
 * whatever its role prefix. It throws CompileError for a value role(...) did not build, and for a role whose name the
 * installation refuses (IdentifierTooLong past PostgreSQL's 63 bytes, or MalformedDescription).
 */
export const roleSchemaNameOf = builder(
	"roleSchemaNameOf",
	[1, 1],
	(role: AnyRole): RoleViewSchema => {
		const desc = roleDescOf(role)
		if (desc === undefined) {
			throw malformed("roleSchemaNameOf", "a role built by role(...)")
		}
		if (!desc.relations.some((entry) => entry.kind === "world")) {
			return { kind: "wholeOnly" }
		}
		return {
			kind: "views",
			schema: identifierOf(identity.roleSchema(orThrow(roleIdentityOf(role))))
		}
	}
)

/**
 * wholeSchemaNameOf(schema): the PostgreSQL schema of the whole views of the relations a schema declares itself,
 * `__<schema>_<digest>`: each such relation a role holds whole, a stored relation or a stored derived one, has one view
 * there, under its table's name, every row and column of it, each closed id followed by its decoded `<field>_name`,
 * which every role holding it whole reads, and no other. Minted by the naming door as the installation mints it
 * (core/identity.ts identity.wholeSchema), hashed over the schema's identifier, so it fits PostgreSQL's 63 bytes
 * whatever the schema's. It throws CompileError as schemaNameOf does.
 */
export const wholeSchemaNameOf = builder(
	"wholeSchemaNameOf",
	[1, 1],
	(schema: AnySchema): string => {
		const desc = schemaDescOf(schema)
		if (desc === undefined) {
			throw malformed("wholeSchemaNameOf", "a schema built by schema(...) or schema.extend(...)")
		}
		const level = orThrow(schemaInstallation(desc.name, desc.loc))
		return identifierOf(identity.wholeSchema(identifierOf(level)))
	}
)
