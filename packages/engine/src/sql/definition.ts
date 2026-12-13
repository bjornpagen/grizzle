/**
 * The one name a definition gives an object grizzle names by its definition: a constant's (its library's functions and
 * the row functions), a domain's (a declared domain's, a structural text domain's and a parameter's pattern domain's)
 * and a row type's.
 */
import { mapNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import { nominal } from "#compiler/core/brand.ts"
import { type DefinitionDigest, framedDigest } from "#compiler/core/fingerprint.ts"
import { wellFormed } from "#compiler/core/text.ts"
import type { NamedDefinition } from "#compiler/sql/ast.ts"
import { printDefinition } from "#compiler/sql/print.ts"
import { Transform } from "#compiler/sql/transform.ts"
import { digestedHooks, type InstalledSchemas } from "#compiler/sql/type-schemas.ts"

const mintDefinitionDigest = nominal<string, DefinitionDigest>()

/**
 * The digest an object is named by: SHA-256 of its printed definition (sql/print.ts printDefinition), read in no schema
 * of `installed`, the installation's schemas (sql/type-schemas.ts digestedHooks), so one definition names one object in
 * every installation, whatever its schemas are named. The name is the SQL PostgreSQL receives but for the names the
 * statement creates and the installation's schemas, never the AST it was printed from: a change of grizzle's
 * representation that prints the same SQL keeps every installed name, and a name moves exactly where its SQL does.
 */
export const definitionDigest = (
	installed: InstalledSchemas,
	definition: NamedDefinition
): DefinitionDigest =>
	mintDefinitionDigest(
		framedDigest(
			"printed-definition",
			wellFormed(printDefinition(inNoSchema(new Transform(digestedHooks(installed)), definition)))
		)
	)

/** `definition` with each name of an installation's schema read in none (`definitionDigest`). */
const inNoSchema = (t: Transform, definition: NamedDefinition): NamedDefinition => {
	switch (definition.kind) {
		case "constant": {
			const { constant } = definition
			return {
				kind: "constant",
				constant: {
					...constant,
					params: constant.params.map((p) => t.functionParam(p)),
					returns: t.type(constant.returns),
					body: t.expr(constant.body)
				}
			}
		}
		case "domain": {
			const { domain } = definition
			return {
				kind: "domain",
				domain: {
					base: t.type(domain.base),
					collation: domain.collation,
					check: domain.check === undefined ? undefined : t.expr(domain.check)
				}
			}
		}
		case "rowType":
			return {
				kind: "rowType",
				attributes: mapNonEmpty(definition.attributes, (a) => t.columnDefinition(a))
			}
	}
}
