/**
 * The schemas a type is named in, as the installer names them, its door of TypeSchema (the drift check's scratch
 * schemas are its own): an installation's own, the vector extension's, and none, the one an identity reads a definition
 * in (digestedHooks).
 */

import { nominal } from "#compiler/core/brand.ts"
import { formerInternalName, type Identity, identifierOf } from "#compiler/core/identity.ts"
import type { TypeSchema } from "#compiler/core/literal.ts"
import { type AstHooks, identityHooks } from "#compiler/sql/transform.ts"

const typeSchema = nominal<string, TypeSchema>()

/**
 * The schema of the types an installation holds, its domains, by its installed identifier: what grizzle's bookkeeping
 * tables, which know their schema by it, type a digest column in (deploy/ledger/ledger.ts digestColumn).
 */
export const installedTypes = (schema: string): TypeSchema => typeSchema(schema)

/** The schema of the types an installation holds, its domains: its own, by its identity. */
export const installationTypes = (installation: Identity<"schema">): TypeSchema =>
	installedTypes(identifierOf(installation))

/** The schema of the vector extension's types, the one the installation was given for the extension. */
export const vectorTypes = (schema: string): TypeSchema => typeSchema(schema)

/** No schema: the one a definition is read under to be digested, so its digest names it in every installation
 * (digestedHooks; physical/ddl/domains.ts paramDomainIdentity, defined in it outright). */
export const digestedTypes: TypeSchema = typeSchema("")

/**
 * The internals schema of an installation as a definition's digest reads its names (InstalledSchemas): none, a reading
 * over no installation's internals; or the internals schema `schema`, whose names a declaration gives, `declared`, a
 * variant's domain's, are read as they stand.
 */
export type InternalsReading =
	| { readonly kind: "none" }
	| { readonly kind: "internals"; readonly schema: string; readonly declared: ReadonlySet<string> }

/**
 * An installation's schemas as a definition's identity reads them (digestedHooks): each schema of the installation, its
 * internals schema and its levels', and the name a digest reads an object of one of them by. An object of the
 * internals schema whose name the naming door derives is read under the lead every name it derived took before the
 * internals schema's own spelling dropped it (core/identity.ts formerInternalName), and every other name as it stands:
 * so a digest names one definition in every installation of any grizzle that spelled it so, and the crossing that
 * renames the internals schema's objects (deploy/diff/relocate.ts) carries each object a definition names by its
 * digest, never one named anew.
 */
export interface InstalledSchemas {
	/** Every schema of the installation, its internals schema first where it reads one. */
	readonly schemas: ReadonlyArray<string>
	/** Whether `schema` is one of the installation's. */
	readonly has: (schema: string) => boolean
	/** The name of `name` in the installation's schema `schema` as a digest reads it. */
	readonly digested: (schema: string, name: string) => string
}

/** The schemas of an installation of levels' schemas `levels` and its internals schema as `internals` reads it. */
export const installationSchemas = (
	levels: ReadonlyArray<string>,
	internals: InternalsReading
): InstalledSchemas => {
	const schemas = internals.kind === "internals" ? [internals.schema, ...levels] : [...levels]
	const held = new Set(schemas)
	return {
		schemas,
		has: (schema) => held.has(schema),
		digested: (schema, name) =>
			internals.kind === "internals" && schema === internals.schema && !internals.declared.has(name)
				? formerInternalName(name)
				: name
	}
}

/** No installation's schemas: what a definition no installation holds is read under (a library function's). */
export const noInstallation: InstalledSchemas = installationSchemas([], { kind: "none" })

/**
 * A definition stated in no schema outright (digestedTypes), its names the internals schema's, read as the internals
 * schema's are (InstalledSchemas): a parameter's pattern domain's (physical/ddl/domains.ts paramDomainIdentity).
 */
export const definedInNoSchema: InstalledSchemas = installationSchemas([], {
	kind: "internals",
	schema: digestedTypes,
	declared: new Set()
})

/**
 * A definition read in no schema, as its identity digests it: each function and type in one of `installed`, the
 * installation's schemas (ir/physical.ts PhysicalNames installed), in none (digestedTypes), under the name the digest
 * reads it by (InstalledSchemas `digested`), and a name in any other schema, pg_catalog's or an extension's, which is the
 * environment's, as it stands. So one definition digests alike in every installation, whatever its schemas are named,
 * as a constant's content does: a fresh install of a migrated history under another name names its objects as the
 * history did. It is the one way a definition is read for its identity, by the one door that names an object by its
 * definition (sql/definition.ts definitionDigest): a declared domain's, a row function's and a row type's are built over
 * the installation's names. A parameter's pattern domain is defined in no schema outright
 * (physical/ddl/domains.ts paramDomainIdentity), since its identity is minted before any installation's names.
 */
export const digestedHooks = (installed: InstalledSchemas): AstHooks => ({
	...identityHooks,
	functionRef: (f) =>
		installed.has(f.schema)
			? { ...f, schema: digestedTypes, name: installed.digested(f.schema, f.name) }
			: f,
	typeRef: (t) =>
		t.kind === "named" && installed.has(t.schema)
			? { ...t, schema: digestedTypes, name: installed.digested(t.schema, t.name) }
			: t
})
