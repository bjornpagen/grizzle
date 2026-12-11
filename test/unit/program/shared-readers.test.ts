/**
 * A query compiles as a program of the role it runs on, whichever role of one reader content its reader was made at
 * (program/workload/reads.ts RoleReaders, ReadCompiles, readerCompile): two roles that read alike, a writer and a reader of the same
 * relations, share one reader, and a query built over either compiles on it.
 *
 * Property: over a login of a level extending another (Stored, then Checks over it, as qti-pie's checks are), whose
 * two roles hold Stored's relation whole, one of them inserting into it: with either role listed first, and a query
 * built over either, the login's workload compiles, the query served on the role it was built over. Oracle: the
 * specification, a query over a role is a program of that role.
 *
 * Features: the query's role listed first, or second.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { boolean, finite } from "@bjornpagen/testing/gen"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Effect, Record as Rec } from "effect"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { login, relation, role, schema } from "#compiler/public/schema.ts"
import { answered, workload } from "#compiler/public/workload.ts"
import { compiledServed } from "#test/support/compiled-served.ts"

type Order = "the query's role listed first" | "the query's role listed second"

/** A case: whether the role the query is built over is listed first among the login's roles. */
const firsts = finite(boolean)

/** A case's feature. */
const orderOf = (first: boolean): Order =>
	first ? "the query's role listed first" : "the query's role listed second"

/** The login of a case: Stored's relation, Checks over Stored, a writer and a reader of it, the reader's query. */
const loginOf = (first: boolean) => {
	const Item = relation("Item", { id: int4, n: int4 }, ["id"])
	const Stored = schema("Stored", [Item], [])
	const Tally = relation("Tally", { id: int4 }, ["id"])
	const Checks = schema.extend([Stored], "Checks", [Tally], [])
	const Writer = role(
		Checks,
		"writer",
		{ Item },
		{ writes: { Item: "insert" }, contexts: [], scope: {} }
	)
	const Reader = role(Checks, "reader", { Item }, { writes: {}, contexts: [], scope: {} })
	const items = query(Reader).rule((r) => {
		const { id, n } = v(Item, "item")
		return r.match(Item, { id, n }).find({ id, n })
	})
	return login(Checks, "server", first ? [Reader, Writer] : [Writer, Reader], {
		connections: 1000,
		sla: { millis: 600_000 },
		workload: [workload(Reader, { items: answered(items) })]
	})
}

/** A query built over a role compiles on that role, whichever role of its reader's content is listed first. */
export const aQueryCompilesOnTheRoleItRunsOnWhicheverRoleOfItsReadersContentIsListedFirst =
	property.exhaust(firsts, {
		needs: {},
		situations: [
			"the query's role listed first",
			"the query's role listed second"
		] satisfies ReadonlyArray<Reached<Order>>,
		check: (_, c: Case<Order>) => (first) =>
			Effect.sync(() => {
				c.note(orderOf(first))
				const served = compiledServed(loginOf(first))
				assert.ok(Rec.has(served.roles, "reader"), "the reader is served")
			}),
		oracle: { kind: "specification", name: "a query over a role is a program of that role" },
		box: "a login over Checks extending Stored, its writer and reader holding Stored's relation whole, either listed first",
		kept: [
			{
				token: ReplayToken(
					"test/unit/program/shared-readers.test.ts#aQueryCompilesOnTheRoleItRunsOnWhicheverRoleOfItsReadersContentIsListedFirst:-:0"
				),
				reason:
					"qti-pie checks at d7a66032: check_reader's currentPassCounts over its reader refused as built over none of the levels it compiles against, compiled under check_loader's loader, the first role of their one reader content (be065e26)",
				since: "2026-12-01"
			}
		],
		kills: [
			{
				file: "packages/engine/src/program/workload/reads.ts",
				original:
					"const compile = readerCompile(compiles, compiles.readers.readerOf(role, base), role.input)",
				replacement:
					"const compile = readerCompile(compiles, compiles.readers.readerOf(role, base), [...roles.values()][0]?.input ?? role.input)",
				why: "A shared reader compiles every query as a program of its first role: a query over the reader, listed second behind the writer, is refused as built over none of the levels it compiles against."
			}
		]
	})
