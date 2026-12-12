/**
 * What key-membership.test.ts reads: its box of served reads of T(v, f, b) keyed by (v, f), v a vector of three
 * components or an int4, each holding v to a membership of one literal or of two, and what each read's served file
 * sends: the advice its transaction is planned under (sql/advice.ts), T's primary key as an advice names it, and the
 * alias the read's statement reads T's table under, which its advice names T's scan by.
 */

import { defined, nonEmpty } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { regex } from "arkregex"
import { Array as Arr, Effect, String as Str } from "effect"
import { builtLogin } from "#adapter/served/login.ts"
import { firstCodebook } from "#compiler/ir/codes.ts"
import { Logic } from "#compiler/public/compute.ts"
import { float8, int4, vector } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { login, relation, role, schema } from "#compiler/public/schema.ts"
import { workload } from "#compiler/public/workload.ts"
import { rostersOf } from "#compiler/schema/own.ts"
import { succeeded } from "#test/support/assert.ts"
import { compiledInstallation, compiledServed } from "#test/support/compiled-served.ts"
import { pinnedAdvice } from "#test/support/unit/sql/advice.fixtures.ts"

/** The type of T's key's first column: pgvector's vector of three components, compared through the extension's own
 * operators (lower/conservative/vector), or an int4, compared through PostgreSQL's. */
export type Lead = "vector" | "int4"

/** A case: the type of T's key's first column, and how many literals the membership names. */
export interface MembershipCase {
	readonly lead: Lead
	readonly members: 1 | 2
}

/** The box: each type by each count. */
const box: ReadonlyArray<MembershipCase> = [
	{ lead: "vector", members: 1 },
	{ lead: "vector", members: 2 },
	{ lead: "int4", members: 1 },
	{ lead: "int4", members: 2 }
]

export const membershipGen: Gen<MembershipCase> = (s) =>
	s.draw(element(nonEmpty(box, "the box holds a case")))

/** T over a vector key's first column, and over an int4 one: keyed by (v, f), b no key's. */
const VectorT = relation("T", { v: vector(3), f: float8, b: int4 }, ["v", "f"])
const IntT = relation("T", { v: int4, f: float8, b: int4 }, ["v", "f"])

/** The case's login: T, the role `reader` reading it whole, serving one read, `read`, of T's rows whose v is one of
 * the case's literals, its key's two columns delivered. */
const loginOf = (c: MembershipCase) => {
	if (c.lead === "vector") {
		const base = schema("key_membership", [VectorT], [])
		const reader = role(base, "reader", { T: VectorT }, { writes: {}, contexts: [], scope: {} })
		const members = Arr.take([new Float32Array([0, 1, 0]), new Float32Array([1, 0, 0])], c.members)
		const read = query(base).rule((r) => {
			const { v: x, f: y } = v(VectorT, "t")
			return r.match(VectorT, { v: x, f: y }).where(Logic.in(x, members)).find({ x, y })
		})
		return login(base, "server", [reader], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: [workload(reader, { read })]
		})
	}
	const base = schema("key_membership", [IntT], [])
	const reader = role(base, "reader", { T: IntT }, { writes: {}, contexts: [], scope: {} })
	const members = Arr.take([1, 2], c.members)
	const read = query(base).rule((r) => {
		const { v: x, f: y } = v(IntT, "t")
		return r.match(IntT, { v: x, f: y }).where(Logic.in(x, members)).find({ x, y })
	})
	return login(base, "server", [reader], {
		connections: 1000,
		sla: { millis: 600_000 },
		workload: [workload(reader, { read })]
	})
}

/** What a case's served file sends for its read: its advice, T's primary key as an advice names it
 * (`<schema>.<name>`), the key of the table its installation creates for T, the one whose columns are v, f and b, and
 * every alias the read's statement gives that table, `"<schema>"."<table>" AS "<alias>"`, each the target its advice
 * names a scan of T by (a role reads a relation it holds whole from its table, physical/ddl/names.ts). */
interface Served {
	readonly advice: string
	readonly key: string
	readonly aliases: ReadonlyArray<string>
}

/** A table read in a statement's text: its quoted schema and name, and its alias. */
const tableAlias = regex('"([^"]+)"\\."([^"]+)" AS "([^"]+)"', "g")

export const servedOf = (c: MembershipCase): Served => {
	const app = loginOf(c)
	const built = defined(builtLogin(app), "a login built by login(...)")
	const owned = succeeded(built.base.content.owned(), "the login's base")
	const { installation } = Effect.runSync(
		compiledInstallation(built, owned, firstCodebook(rostersOf(owned)))
	)
	const tables = Arr.flatMap(installation.statements, (s) =>
		s.kind === "createTable" &&
		Arr.every(["v", "f", "b"], (name) => Arr.some(s.columns, (col) => col.name === name))
			? [{ table: s.table, key: `${s.table.schema}.${s.primaryKey.name}` }]
			: []
	)
	const t = defined(tables[0], "T's table among the installation's statements")
	const reads = Arr.flatMap(compiledServed(app).file.roles, (r) =>
		Arr.flatMap(r.members, (m) => (m.kind === "read" ? [m.read] : []))
	)
	const read = defined(reads[0], "the login serves its read")
	const sql = read.source.statement.spec.text.sql
	return {
		advice: pinnedAdvice(read.advice),
		key: t.key,
		aliases: Arr.flatMap(Arr.fromIterable(Str.matchAll(tableAlias)(sql)), (match) =>
			match[1] === t.table.schema && match[2] === t.table.name
				? [defined(match[3], "T's alias")]
				: []
		)
	}
}
