/**
 * What the property of domain-keys.test.ts reads: a doc keyed by its Id, the tests' domain over uuid, beside its org's
 * Id and its plan, a domain over an integer, and reads of it by the computed keys a union's arm binds: a column cast
 * through its domain's base back to the domain (`(("id"::uuid)::Id)`), as the world model's docs world reads Doc by its
 * id and its org (test/pg/world-model/isolation-claims.test.ts case 221, the refused installation of lane RED-C).
 */

import { Array as Arr } from "effect"
import { parseDeclaredName } from "#compiler/core/identity.ts"
import type { TypeRef } from "#compiler/core/literal.ts"
import { defaultOpclass } from "#compiler/core/opclass.ts"
import { qualifiedType } from "#compiler/ir/physical.ts"
import { installOptions } from "#compiler/physical/install/compile.ts"
import { domain, int4 } from "#compiler/public/fields.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import type { Expr } from "#compiler/sql/ast.ts"
import { cast, tableCol, types } from "#compiler/sql/build.ts"
import { printExpr } from "#compiler/sql/print.ts"
import type { AccessIndexRequest, IndexKey } from "#compiler/sql/requests.ts"
import { everyRow } from "#compiler/sql/requests.ts"
import { Transform } from "#compiler/sql/transform.ts"
import { digestedHooks } from "#compiler/sql/type-schemas.ts"
import { succeeded } from "#test/support/assert.ts"
import { fixtureInstallation } from "#test/support/compile.ts"
import { Id, idName } from "#test/support/ids.ts"
import { testKey } from "#test/support/kernel/key.ts"
import { owning } from "#test/support/policy.ts"
import { requesting } from "#test/support/unit/physical/fixtures.ts"

/** The key of a plan's value, which a plan's domain is minted under. */
const planKey = Symbol("Plan")

/** A doc's plan: a domain over int4, a fixed-width integer. */
const Plan = domain(planKey, "Plan", int4)

/** Each doc, keyed by its id, with its org's id and its plan. */
const Doc = relation("Doc", { id: Id, org: Id, plan: Plan }, ["id"])
const Docs = schema("Docs", [Doc], [])

/** The installation of the docs with `requests` asked of the index engine. */
export const installDocs = (requests: ReadonlyArray<AccessIndexRequest>) => {
	const owned = owning(Docs)
	return fixtureInstallation(owned, {
		...installOptions(owned, testKey, "pinned"),
		extensions: [requesting(requests)]
	})
}

/** The installation's names, which name a domain by its definition's digest, alike in every installation of the docs. */
const names = succeeded(installDocs([])).names

/** The domain a field of Doc is declared by, as its column is typed (ir/physical.ts fieldColumnType). */
const domainType = (name: string): TypeRef =>
	qualifiedType(names.domain(succeeded(parseDeclaredName(name))))

/** What each field of Doc a read casts is: its domain and the domain's base. */
const fieldCasts = {
	id: { domain: idName, base: types.uuid },
	org: { domain: idName, base: types.uuid },
	plan: { domain: "Plan", base: types.integer }
} as const

type CastField = keyof typeof fieldCasts

/** A field cast through its domain's base back to the domain, as a union's arm reads its relation's column. */
const castOf = (field: CastField): Expr =>
	cast(cast(tableCol(field), fieldCasts[field].base), domainType(fieldCasts[field].domain))

/** The key's identity, its expression read in no schema of the installation's (sql/bind.ts withComputedKeys). */
const textOf = (expr: Expr): string =>
	printExpr(new Transform(digestedHooks(names.installed)).expr(expr))

/** A computed key of Doc (sql/requests.ts ComputedKey), the cast of `field`, as a binding asks it. */
const computedOf = (field: CastField): IndexKey => {
	const expr = castOf(field)
	return {
		column: { kind: "computed", expr, text: textOf(expr), reads: [{ kind: "field", field }] },
		dir: "asc",
		opclass: defaultOpclass
	}
}

/** A field of Doc as an index key. */
const fieldKey = (field: string): IndexKey => ({
	column: { kind: "field", field },
	dir: "asc",
	opclass: defaultOpclass
})

/** The reads of Doc the property asks, each an equality of its keys: the casts of the id and the org, as the docs world
 * reads Doc; the id's cast alone; the plan's cast alone; the id's cast beside the plan's; the org's field beside the
 * id's cast. */
export const domainReads = [
	"the id's cast beside the org's",
	"the id's cast alone",
	"the plan's cast alone",
	"the id's cast beside the plan's",
	"the org beside the id's cast"
] as const

export type DomainRead = (typeof domainReads)[number]

/** The keys a read binds, its fields first, its computed keys past them, as a binding asks them (sql/bind.ts
 * withComputedKeys). */
const keysOf = (read: DomainRead): ReadonlyArray<IndexKey> => {
	switch (read) {
		case "the id's cast beside the org's":
			return [computedOf("id"), computedOf("org")]
		case "the id's cast alone":
			return [computedOf("id")]
		case "the plan's cast alone":
			return [computedOf("plan")]
		case "the id's cast beside the plan's":
			return [computedOf("id"), computedOf("plan")]
		case "the org beside the id's cast":
			return [fieldKey("org"), computedOf("id")]
	}
}

/** Each key a read binds as an index's key prints it: a field by its name, a computed key by its expression. */
export const keyTexts = (read: DomainRead): ReadonlyArray<string> =>
	Arr.flatMap(keysOf(read), (k) => {
		switch (k.column.kind) {
			case "computed":
				return [printExpr(k.column.expr)]
			case "field":
				return [k.column.field]
			case "law":
			case "suffix":
				return []
		}
	})

/** A read of Doc by the equality of its keys. */
export const domainLookup = (read: DomainRead): AccessIndexRequest => {
	const keys = keysOf(read)
	return {
		relation: "Doc",
		keys: { equality: keys, ordered: [] },
		method: "btree",
		role: "access",
		rows: everyRow,
		use: "equality lookup"
	}
}
