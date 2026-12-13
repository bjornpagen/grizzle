/**
 * Every table an owner's session creates is a heap table, whatever default the database or the role states
 * (physical/ddl/startup.ts heapTables): a stored relation's deleter deletes WHERE CURRENT OF its cursor, which assumes
 * heap, and a stored table's CREATE TABLE states no access method of its own.
 *
 * The case: a second table access method, heap2, made of heap's own handler (stock PostgreSQL 19 has heap alone), the
 * owner login's default set to it, then an owner's session (adapter/wire/session.ts connectSession, its startup options
 * physical/ddl/startup.ts ownerStartupOptions) creating a table; the table's access method read from pg_class.
 *
 * Oracle: PostgreSQL's own catalog, pg_class.relam against pg_am's heap.
 */
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { controlTexts } from "#adapter/wire/batch.ts"
import { connectSession } from "#adapter/wire/session.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { servedSession } from "#compiler/plan/common.ts"
import { clusterConnection, parsedConnection } from "#test/support/pg.ts"
import { rowsOn, substrateLogin } from "#test/support/pg/adapter/support.ts"
import { baseSubstrate, freshSchema, Substrate } from "#test/support/substrate/substrate.ts"

type Situation = "an owner's table under another default"

const situations = ["an owner's table under another default"] as const

/** An owner's session creates heap tables whatever the role's default access method. */
export const anOwnersSessionCreatesHeapTablesWhateverTheDefaultAccessMethod = property.exhaust(
	finite((source) => source.draw(element(situations))),
	{
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations,
		check:
			({ substrate }, c: Case<Situation>) =>
			(situation) =>
				Effect.gen(function* () {
					c.note(situation)
					const s = yield* Substrate
					const schema = yield* s.schema(freshSchema)
					yield* s.admin.query(
						"CREATE ACCESS METHOD heap2 TYPE TABLE HANDLER heap_tableam_handler",
						[]
					)
					const owner = yield* substrateLogin(schema, "owner", [])
					yield* s.admin.query(
						`ALTER ROLE ${quoteIdent(owner.role)} SET default_table_access_method = 'heap2'`,
						[]
					)
					yield* s.admin.query(
						`GRANT ALL ON SCHEMA ${quoteIdent(schema)} TO ${quoteIdent(owner.role)}`,
						[]
					)
					const session = yield* connectSession({
						...parsedConnection(
							clusterConnection(s.cluster, s.database, owner.password),
							owner.role
						),
						controls: controlTexts(servedSession)
					})
					yield* rowsOn(session, `CREATE TABLE ${quoteIdent(schema)}.t (k int4 PRIMARY KEY)`, [])
					const [found] = yield* rowsOn(
						session,
						`SELECT a.amname FROM pg_catalog.pg_class AS c JOIN pg_catalog.pg_am AS a ON a.oid = c.relam WHERE c.oid = '${quoteIdent(schema)}.t'::pg_catalog.regclass`,
						[]
					)
					assert.equal(
						found?.[0],
						"heap",
						"the owner's table is a heap table under a role whose default is heap2"
					)
				}).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: { kind: "specification", name: "PostgreSQL 19's pg_class.relam against pg_am's heap" },
		box: "an owner login whose default access method is heap2, heap's own handler",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/startup.ts",
				original: "\trowSecurityOff,\n\theapTables\n",
				replacement: "\trowSecurityOff\n",
				why: "An owner's session that states no access method: its stored tables take heap2, the role's default, and the deleter's WHERE CURRENT OF no longer stands on a heap."
			}
		]
	}
)
