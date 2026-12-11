/**
 * The box of test/unit/physical/whole-view-alias.test.ts: a chain of four levels installed at its top, Root's content
 * (Node and Attribute in the sealed unit Package, the shapes of test/unit/derived/served-imports.fixtures.ts), First's
 * Visit, Second's Seen and Top's Note; a login over Root, First or Second, a level below the configured schema, whose
 * one role holds every relation of its level whole; and a closed derivation over the content, each package's test
 * roots by path, which admission stores (analysis/derived/storage.ts), a served program's closed import of no login's,
 * of a login of another level's, or of the level's own login's, and which the login's role reads as a served read.
 */

import * as Result from "@bjornpagen/grizzle-text/base/result"
import { defined } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { SourceLoc } from "#compiler/core/loc.ts"
import { silentPhases } from "#compiler/core/phase.ts"
import { noClock, transactionClock } from "#compiler/ir/clock.ts"
import { firstCodebook } from "#compiler/ir/codes.ts"
import { decodeDesc, type QueryDesc } from "#compiler/ir/desc.ts"
import type { ServedCatalog } from "#compiler/physical/access/catalog.ts"
import { completeInstallOptions } from "#compiler/physical/complete.ts"
import { namedRole } from "#compiler/physical/ddl/names.ts"
import type { Installation } from "#compiler/physical/install/compile.ts"
import { installBasis, unserved } from "#compiler/physical/install/plan.ts"
import { compileQuery, ownCheck, ownSchema, querySchema } from "#compiler/program/compile.ts"
import { queryInput } from "#compiler/program/input.ts"
import { installationOver } from "#compiler/program/install.ts"
import { baseArtifacts, roleArtifacts } from "#compiler/program/schema.ts"
import { int2, int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { relation, schema, unit } from "#compiler/public/schema.ts"
import { fullRoleDesc, installationsOf, own, ownLogin, rostersOf } from "#compiler/schema/own.ts"
import { schemaDescOf } from "#compiler/schema/schema.ts"
import type { EmittedSql } from "#compiler/sql/ast.ts"
import type { AnySchema } from "#compiler/types/schema/schema.ts"
import { succeeded } from "#test/support/assert.ts"
import { everyDerivedServed } from "#test/support/compile.ts"

/** The level below the configured schema the login stands on. */
type Level = "Root" | "First" | "Second"

/**
 * Whose served program imports the derivation: no login's, so neither the installation nor the level admits it; a
 * login's over another level, so the installation admits it and the level does not; or the level's own login's, so
 * both do.
 */
export type Served = "no login's" | "another level's" | "the level's own"

interface AliasCase {
	readonly level: Level
	readonly served: Served
}

const levels = ["Root", "First", "Second"] as const satisfies ReadonlyArray<Level>
const serveds = [
	"no login's",
	"another level's",
	"the level's own"
] as const satisfies ReadonlyArray<Served>

export const aliasCase: Gen<AliasCase> = (s) => ({
	level: s.draw(element(levels)),
	served: s.draw(element(serveds))
})

const Node = relation(
	"Node",
	{ package: int4, path: int4, start: int4, kind: int2, parentKind: int2 },
	["package", "path", "start"]
)
const Attribute = relation(
	"Attribute",
	{ package: int4, path: int4, start: int4, name: int2, value: int4 },
	["package", "path", "start", "name"]
)
const Visit = relation("Visit", { child: int4, stage: int4 }, ["child", "stage"])
const Seen = relation("Seen", { child: int4, identifier: int4 }, ["child", "identifier"])
const Note = relation("Note", { child: int4, body: int4 }, ["child"])

const root = schema("Root", [Node, Attribute], [unit.sealed("Package", { package: int4 }, "keyed")])
const first = schema.extend([root], "First", [Visit], [])
const second = schema.extend([first], "Second", [Seen], [])
const top = schema.extend([second], "Top", [Note], [])

/** Each level's schema value, and the relations of its chain its login's role holds whole. */
const chain: {
	readonly [L in Level]: { readonly value: AnySchema; readonly holds: ReadonlyArray<string> }
} = {
	Root: { value: root, holds: ["Attribute", "Node"] },
	First: { value: first, holds: ["Attribute", "Node", "Visit"] },
	Second: { value: second, holds: ["Attribute", "Node", "Seen", "Visit"] }
}

/** The relations of the case's level its login's role holds whole, by name. */
export const heldRelations = (c: AliasCase): ReadonlyArray<string> => chain[c.level].holds

/** Each package's test roots, every root node of kind 302 with its identifier attribute (name 86), by path: stored. */
const roots = query(root).rule((r) => {
	const { package: p, path, start } = v(Node, "node")
	const { value } = v(Attribute, "id")
	return r
		.match(Node, { package: p, path, start, kind: 302, parentKind: 0 })
		.match(Attribute, { package: p, path, start, name: 86, value })
		.find({ package: p, path, identifier: value })
})

/** The derivation as a served program's closed import (schema/reach.ts servedImportsOf). */
const imported: QueryDesc = succeeded(queryInput(roots), "the derivation's Description").desc

const loc = SourceLoc("whole view alias test world", [])

const descOf = (value: AnySchema) => defined(schemaDescOf(value), "a built schema's Description")

/**
 * The case's installation at Top, the catalog the login's compile reads, and the statement it compiles the derivation
 * to: the installation over the basis whose law model admits every login's served imports (cli/generate.ts
 * installationUnder), the login over the case's level among its logins; the level's artifacts over the basis whose law
 * model admits its own logins' alone, as generate builds a level below the configured schema's (cli/generate.ts
 * planningOf, adapter/served/login.ts basisUnder); and the derivation read as a served read of the login's role
 * compiles it over its role's artifacts over the level's (program/workload/reads.ts RoleReaders, program/template.ts
 * templateFor), its one statement as emitted (EmittedSql), its bound tree and its plan.
 */
export const installedAndRead = (
	c: AliasCase
): {
	readonly installation: Installation
	readonly catalog: ServedCatalog
	readonly read: EmittedSql
} => {
	const owned = succeeded(own(descOf(top)), "Top owned")
	const codes = firstCodebook(rostersOf(owned))
	const base = descOf(chain[c.level].value)
	const login = succeeded(
		Result.flatMap(fullRoleDesc(base, "reader", loc), (role) =>
			Result.flatMap(
				decodeDesc("login", {
					name: "below",
					base,
					roles: [role],
					connections: { kind: "sessions", count: 1000 },
					sla: { millis: 600_000 },
					loc
				}),
				ownLogin
			)
		),
		"the login over the level"
	)
	const installed: ReadonlySet<QueryDesc> =
		c.served === "no login's" ? new Set() : new Set([imported])
	const levelServed: ReadonlySet<QueryDesc> =
		c.served === "the level's own" ? new Set([imported]) : new Set()
	const installation = succeeded(
		Result.flatMap(installBasis(owned, codes, everyDerivedServed(owned, installed)), (basis) =>
			installationOver(
				basis,
				completeInstallOptions(owned, installationsOf(owned), [login], [], codes, "pinned"),
				silentPhases
			)
		),
		"the installation at Top"
	)
	const artifacts = succeeded(
		Result.flatMap(
			installBasis(login.base, codes, everyDerivedServed(login.base, levelServed)),
			(basis) => baseArtifacts(basis, unserved)
		),
		"the level's artifacts"
	)
	const role = defined(login.roles[0], "the login's one role")
	const template = succeeded(
		Result.flatMap(
			Result.flatMap(namedRole(role, artifacts.names.levelSchemas), (named) =>
				roleArtifacts(named, artifacts)
			),
			(read) =>
				Result.flatMap(
					Result.flatMap(queryInput(roots), (input) => querySchema(input, ownSchema)),
					({ source }) =>
						compileQuery(
							source,
							{
								context: "snapshot",
								artifacts: read,
								read: "rows",
								clock: noClock,
								source: transactionClock
							},
							ownCheck
						)
				)
		),
		"the login's read of the derivation"
	)
	return {
		installation,
		catalog: artifacts.catalog,
		read: template.programs.optimized.statement.sql
	}
}
