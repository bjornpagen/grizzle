/** What the properties of param-domains.test.ts read: its spaces, models and helpers. */

import { defined } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { boolean, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import type { Declarations } from "#compiler/deploy/diff/plan.ts"
import type { AnyObject } from "#compiler/deploy/snapshot/objects.ts"
import type { RecordedStatement } from "#compiler/deploy/snapshot/recorded.ts"
import type { Installation } from "#compiler/physical/install/compile.ts"
import type { CreateDomain, SqlStatement } from "#compiler/sql/ast.ts"
import { domainPredicate } from "#compiler/sql/build.ts"
import { printObjectName } from "#compiler/sql/print.ts"
import { parsedName } from "#test/support/kernel/naming.ts"
import { firstStored, type Stored } from "#test/support/migrate/param-domains.ts"

export type Feature =
	| "a text domain staying for a parameter once its stored field is dropped"
	| "a text domain under a parameter that stays stored"
	| "a parameter's text domain a stored field comes to hold"
	| "a parameter's text domain no stored field holds"

/** The target drawn: which of the two patterns it stores (Stored), the first version storing Code alone. */
export const caseGen: Gen<Stored> = (source) => ({
	code: source.draw(boolean),
	slug: source.draw(boolean)
})

/** What a draft to a version storing `stored` declares: Coded dropped where the version no longer stores Code. */
export const declaredFor = (stored: Stored): Declarations => ({
	writes: [],
	renames: [],
	drops:
		firstStored.code && !stored.code ? [{ kind: "relation", relation: parsedName("Coded") }] : []
})

/** The domains `objects` create, by name. */
export const domainsOf = (objects: ReadonlyArray<AnyObject>): ReadonlyMap<string, CreateDomain> =>
	new Map(
		Arr.flatMap(objects, (o) => {
			const ddl: ReadonlyArray<SqlStatement | RecordedStatement> = o.ddl
			return Arr.flatMap(ddl, (st) =>
				st.kind === "createDomain" ? [[printObjectName(st.name), st] as const] : []
			)
		})
	)

/**
 * The parameters' pattern domains `objects` create, by name, by their definition (physical/ddl/domains.ts
 * paramDomainDefinition): each domain over another domain the objects create, a pattern's structural text domain, where
 * every other domain of the box is over a base type.
 */
export const paramDomainsOf = (
	objects: ReadonlyArray<AnyObject>
): ReadonlyMap<string, CreateDomain> => {
	const domains = domainsOf(objects)
	const created = new Set(Arr.map([...domains.values()], (d) => d.name.name))
	return new Map(
		Arr.filter([...domains], ([, d]) => d.base.kind === "named" && created.has(d.base.name))
	)
}

/** The parameter of `passed` whose pattern domain a parameter's pattern domain is. */
export type Param = "code" | "slug"

/**
 * The type `installation` gives `relation`'s field `field`: the structural text domain of the field's pattern, the
 * domain a parameter of that pattern is a domain over.
 */
export const fieldDomain = (
	installation: Installation,
	relation: string,
	field: string
): string => {
	const table = printObjectName(installation.names.relation(relation))
	const column = installation.names.column(relation, field)
	const typed = Arr.flatMap(installation.statements, (st) =>
		st.kind === "createTable" && printObjectName(st.table) === table
			? Arr.flatMap(st.columns, (c) =>
					c.name === column && c.type.kind === "named" ? [c.type.name] : []
				)
			: []
	)
	return defined(typed[0], `the type of ${relation}.${field}`)
}

/**
 * The parameter a pattern domain of the box is `passed`'s by its definition: `code`'s, the domain over Code's
 * structural text domain (`codeDomain`, Coded.code's type in the first version, which stores it), or `slug`'s, the
 * box's other one: `passed` declares those two parameters of a pattern alone.
 */
export const paramOf = (d: CreateDomain, codeDomain: string): Param =>
	d.base.kind === "named" && d.base.name === codeDomain ? "code" : "slug"

/** A domain's CHECK body: its base, its collation and its predicates. */
export const bodyOf = (d: CreateDomain) => ({
	base: d.base,
	collation: d.collation,
	checks: Arr.map(d.constraints, domainPredicate)
})

export const required: Arr.NonEmptyReadonlyArray<Reached<Feature>> = [
	"a text domain staying for a parameter once its stored field is dropped",
	"a text domain under a parameter that stays stored",
	"a parameter's text domain a stored field comes to hold",
	"a parameter's text domain no stored field holds"
]
