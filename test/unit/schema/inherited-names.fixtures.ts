/** What inherited-names.test.ts reads: its space, and each case's answer under a name and under a name no level declares. */

import * as Result from "@bjornpagen/grizzle-text/base/result"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Formatter, String as Str } from "effect"
import type { CompileError } from "#compiler/core/errors.ts"
import { decodeRoleOver, type SchemaDesc } from "#compiler/ir/desc.ts"
import { parseSchemaInput } from "#compiler/program/input.ts"
import { int8 } from "#compiler/public/fields.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import { ownRole } from "#compiler/schema/own.ts"
import { schemaDescOf } from "#compiler/schema/schema.ts"
import { key, on } from "#test/support/fixtures/ir/desc.ts"
import { ownInput } from "#test/support/policy.ts"

/** The members every object inherits from Object.prototype, each a name a caller may write. */
const inheritedNames = [
	"toString",
	"constructor",
	"__proto__",
	"hasOwnProperty",
	"valueOf"
] as const

/** A name no level of the schema declares, the oracle's: what an inherited name must answer as. */
export const undeclaredName = "Undeclared0"

/**
 * Where a caller's name is read by name: a role's whole entry, a decoded relation's primary key, a key statement's
 * relation, and a key statement's field.
 */
export const sites = [
	"a whole entry",
	"a primary key's field",
	"a key's relation",
	"a key's field"
] as const

export interface NameCase {
	readonly site: (typeof sites)[number]
	readonly name: (typeof inheritedNames)[number]
}

export const nameCaseGen: Gen<NameCase> = (source) => ({
	site: source.draw(element(sites)),
	name: source.draw(element(inheritedNames))
})

const A = relation("A", { n: int8 }, ["n"])

/** The schema each case's name is written into, decoded at the schema door: A keyed by n. */
const base: SchemaDesc = (() => {
	const desc = schemaDescOf(schema("Base", [A], []))
	if (desc === undefined) {
		throw new Error("schema(...) builds a schema")
	}
	return desc
})()

/** The ownership of a decoded schema at the schema door. */
const ownDesc = (desc: unknown) => Result.flatMap(parseSchemaInput(desc), ownInput)

/** What ownership answers for `site` with `name` written where the case says: success, or its refusal. */
export const answerAt = (
	site: NameCase["site"],
	name: string
): Result.Result<unknown, CompileError> => {
	switch (site) {
		case "a whole entry":
			return Result.flatMap(
				decodeRoleOver(base, {
					name: "r",
					relations: [{ kind: "whole", name, loc: base.loc }],
					insert: [],
					write: [],
					contexts: [],
					scope: [],
					loc: base.loc
				}),
				ownRole
			)
		case "a primary key's field":
			return ownDesc({
				...base,
				relations: Arr.map(base.relations, (r) =>
					r.kind === "relation" && r.name === "A" ? { ...r, primaryKey: [name] } : r
				)
			})
		case "a key's relation":
			return ownDesc({ ...base, statements: [...base.statements, key(on(name, ["n"]))] })
		case "a key's field":
			return ownDesc({ ...base, statements: [...base.statements, key(on("A", [name]))] })
	}
}

/** A refusal's reason as formatted, the name it was given written as the undeclared name, so two names' reasons compare. */
export const reasonText = (answer: Result.Result<unknown, CompileError>, name: string): string =>
	answer.ok ? "owned" : Str.replaceAll(name, undeclaredName)(Formatter.format(answer.error.reason))
