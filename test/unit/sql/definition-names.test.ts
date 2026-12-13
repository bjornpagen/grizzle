/**
 * An object grizzle names by its definition is named by the SQL it prints (sql/definition.ts definitionDigest), never
 * by the AST that SQL was printed from: a library function's name (physical/ddl/library.ts libraryIdentity) is the
 * digest of its printed definition, so a definition whose AST differs only where the printer writes nothing names the
 * same function, and one that prints otherwise names another.
 *
 * Box: each function of grizzle's library, and two twins of its definition: its FROM sources' stated rows flipped (a
 * CTE's or a function's `set` read as `operand` and back), which no SQL text spells; and its body cast to its own result
 * type, which prints otherwise.
 *
 * Oracle: the installation's own CREATE FUNCTION of the function and of the twin, printed: the twin's name is the
 * function's exactly when the two print one text.
 *
 * Features: a twin whose AST differs where nothing prints, and one that prints otherwise.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { boolean, element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { identity } from "#compiler/core/identity.ts"
import { type LibraryFn, libraryFns } from "#compiler/core/library.ts"
import { libraryCreate, libraryIdentity } from "#compiler/physical/ddl/library.ts"
import type { FromSource, LibraryConstant } from "#compiler/sql/ast.ts"
import { cast } from "#compiler/sql/build.ts"
import { definitionDigest } from "#compiler/sql/definition.ts"
import { printStatement } from "#compiler/sql/print.ts"
import { identityHooks, Transform } from "#compiler/sql/transform.ts"
import { noInstallation } from "#compiler/sql/type-schemas.ts"

/** How a twin's definition differs from its function's. */
type Twin = "stated rows flipped" | "printed otherwise"

const twins: ReadonlyArray<Reached<Twin>> = ["stated rows flipped", "printed otherwise"]

/** A FROM source whose rows its AST states and no SQL spells, with them stated the other way; any other as it is. */
const flipped = (source: FromSource): FromSource => {
	switch (source.kind) {
		case "cte":
		case "function":
			return { ...source, rows: source.rows === "set" ? "operand" : "set" }
		case "table":
		case "read":
		case "view":
		case "probe":
		case "transition":
		case "enclosing":
		case "derived":
		case "arrays":
		case "values":
		case "context":
			return source
	}
}

/** The twin `twin` of a library function's CREATE. */
const twinOf = (create: LibraryConstant, twin: Twin): LibraryConstant => {
	switch (twin) {
		case "stated rows flipped":
			return {
				...create,
				body: new Transform({ ...identityHooks, fromSource: flipped }).expr(create.body)
			}
		case "printed otherwise":
			return { ...create, body: cast(create.body, create.returns) }
	}
}

/** A twin names its function exactly when the two print one CREATE FUNCTION. */
export const aLibraryFunctionIsNamedByItsPrintedDefinitionSoATwinThatPrintsAlikeNamesItAndOneThatPrintsOtherwiseNamesAnother =
	property.exhaust(
		finite((source) => ({
			fn: source.draw(element(libraryFns)),
			twin: source.draw(boolean) ? ("stated rows flipped" as const) : ("printed otherwise" as const)
		})),
		{
			box: "each library function, and each twin of its definition",
			needs: {},
			situations: twins,
			check:
				(_, c: Case<Twin>) =>
				({ fn, twin }: { readonly fn: LibraryFn; readonly twin: Twin }) =>
					Effect.sync(() => {
						const create = libraryCreate("s", fn)
						const other = twinOf(create, twin)
						const named = identity.libraryFunction(
							fn,
							definitionDigest(noInstallation, {
								kind: "constant",
								constant: {
									language: other.language,
									params: other.params,
									returns: other.returns,
									body: other.body,
									strict: other.strict
								}
							})
						)
						const alike = printStatement(other) === printStatement(create)
						switch (twin) {
							case "stated rows flipped":
								assert.ok(alike, `${fn}'s stated rows print nothing`)
								if (other.body !== create.body) {
									c.note(twin)
								}
								break
							case "printed otherwise":
								assert.ok(!alike, `${fn}'s body cast to its result type prints otherwise`)
								c.note(twin)
						}
						assert.equal(
							named.identifier === libraryIdentity(fn).identifier,
							alike,
							`${fn}'s ${twin} twin names it exactly where the two print alike`
						)
					}),
			oracle: {
				kind: "specification",
				name: "the function's and the twin's printed CREATE FUNCTION"
			},
			kept: [],
			kills: [
				{
					file: "packages/engine/src/sql/definition.ts",
					original:
						"\t\t\twellFormed(printDefinition(inNoSchema(new Transform(digestedHooks(installed)), definition)))",
					replacement:
						'\t\t\twellFormed(JSON.stringify(inNoSchema(new Transform(digestedHooks(installed)), definition), (_, v) => (typeof v === "bigint" ? String(v) : v)))',
					why: "An object is named by its AST, so a twin whose stated rows alone differ names another function though it prints the same SQL."
				},
				{
					file: "packages/engine/src/sql/print.ts",
					original: "\t\t\treturn constantLines(definition.constant)\n",
					replacement: "\t\t\treturn constantLines(definition.constant).slice(0, 2)\n",
					why: "A constant is named by its signature and clauses alone, so a body that prints otherwise names the same function."
				}
			]
		}
	)
