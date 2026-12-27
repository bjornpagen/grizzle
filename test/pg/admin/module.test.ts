/**
 * The generated admin module (Grizzle.Emit.Admin, its golden compiler/test/lower/golden/boundary/admin.Shop.g.ts)
 * on stock PostgreSQL 19: every history statement it holds, sent as `grizzle migrate` sends them (each prepared by its
 * name, text and parameter values; the lock run as itself), over the internals tables of the same root (the CREATE
 * SCHEMA, CREATE TABLE and ALTER TABLE lines of compiler/test/ddl/golden/admin.Shop.sql). A first folder's sequence
 * installs the installation under an advice mode, holds one contract and its member, writes the folder's generation and
 * a receipt, and accepts the contract; each read answers what was written, its columns the statement's own; the lock
 * takes every internals table NOWAIT and a second session's lock is refused 55P03; withdraw empties the accepted set.
 *
 * Oracle: the specification, packages/run's AdminHistory: each verb's statement, parameters and columns.
 *
 * Features: each advice mode a folder installs under.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { type Case, property } from "@bjornpagen/testing/property"
import {
	Database,
	type PgMember,
	Template,
	type TemplateDatabase
} from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, String as Str } from "effect"
import * as Pg from "pg"
import { admin } from "#lower-golden/boundary/admin.Shop.g.ts"

/**
 * The CPU a worker may spend building the template: the internals tables of one root.
 *
 * @limitKind provisional
 * @owner the admin module's PostgreSQL test (test/pg/admin)
 * @unit milliseconds of CPU
 * @scope one template build of the internals tables on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 10_000

const adminFile = new URL("../../../compiler/test/ddl/golden/admin.Shop.sql", import.meta.url)
	.pathname

/** The internals' own objects: its schema, its tables and their foreign keys. */
const internalsDdl = (text: string): string =>
	Arr.join(
		Arr.filter(
			Str.split(text, "\n"),
			(l) =>
				Str.startsWith("CREATE SCHEMA ")(l) ||
				Str.startsWith("CREATE DOMAIN ")(l) ||
				Str.startsWith("CREATE TYPE ")(l) ||
				Str.startsWith("CREATE TABLE ")(l) ||
				Str.startsWith("ALTER TABLE ")(l)
		),
		"\n"
	)

const superuser = (member: PgMember, database: string) =>
	Effect.acquireRelease(
		Effect.promise(() => {
			const client = new Pg.Client({
				host: member.socket,
				port: member.port,
				user: bootstrapSuperuser(),
				database
			})
			return client.connect().then(() => client)
		}),
		(client) => Effect.promise(() => client.end())
	)

const installed = Template.database({
	declaredIn: import.meta,
	name: "admin-module",
	content: "compiler/test/ddl/golden/admin.Shop.sql, its internals tables",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: (target: TemplateDatabase) =>
		Effect.scoped(
			Effect.gen(function* () {
				const fs = yield* FileSystem.FileSystem
				const text = yield* Effect.orDie(fs.readFileString(adminFile))
				const client = yield* superuser(target.member, target.name)
				yield* Effect.promise(() => client.query(internalsDdl(text)))
			})
		)
})

/** A statement of the module, as the runtime's Statement. */
interface Statement {
	readonly name: string
	readonly text: string
	readonly params: ReadonlyArray<string>
	readonly columns: ReadonlyArray<{ readonly name: string; readonly type: string }>
}

/** Runs a statement prepared by its name, as node-postgres sends a named query; its rows as arrays of texts. */
const run = (client: Pg.Client, s: Statement, values: ReadonlyArray<unknown>) =>
	Effect.promise(() =>
		client
			.query<Array<string>>({
				name: s.name,
				text: s.text,
				values: [...values],
				rowMode: "array",
				types: { getTypeParser: () => (v: string) => v }
			})
			.then((r) => ({
				fields: Arr.map(r.fields, (f) => f.name),
				rows: r.rows
			}))
	)

const bytes = (fill: number): Buffer => Buffer.alloc(32, fill)
const hexOf = (b: Buffer): string => `\\x${b.toString("hex")}`

const modes = ["Off", "On"] as const
type Mode = (typeof modes)[number]

/** A first folder's history statements, as `grizzle migrate` sends them, answer what each wrote. */
export const theAdminModulesHistoryStatementsRunAsMigrateSendsThem = property.exhaust(
	finite((source) => source.draw(element(modes))),
	{
		needs: { db: Database.fresh(installed) },
		situations: [...modes] satisfies ReadonlyArray<Reached<Mode>>,
		check:
			({ db }, c: Case<Mode>) =>
			(mode) =>
				Effect.scoped(
					Effect.gen(function* () {
						const clone = yield* db
						const client = yield* superuser(clone.member, clone.name)
						const other = yield* superuser(clone.member, clone.name)
						const h = admin.history
						const contract = bytes(0xc1)
						const member = bytes(0x7e)
						const columnsOf = (s: Statement) => Arr.map(s.columns, (col) => col.name)
						yield* Effect.promise(() => client.query("BEGIN"))
						yield* Effect.promise(() => client.query(h.lock.utility))
						yield* Effect.promise(() => other.query("BEGIN"))
						const refused = yield* Effect.promise(() =>
							other.query(h.lock.utility).then(
								() => "taken",
								(e: unknown) => (e instanceof Pg.DatabaseError ? String(e.code) : "no server error")
							)
						)
						yield* Effect.promise(() => other.query("ROLLBACK"))
						assert.equal(refused, "55P03", "a second lock is refused NOWAIT")
						yield* run(client, h.install, [mode])
						yield* run(client, h.contract, [contract])
						yield* run(client, h.member, [contract, "l__Shop__web", member])
						yield* run(client, h.generation, ["0", "0_init", contract])
						yield* run(client, h.receipt, ["0", "0_init", "001.sql", bytes(0x01)])
						yield* run(client, h.withdraw, [])
						yield* run(client, h.accept, [contract])
						yield* run(client, h.accept, [contract])
						yield* Effect.promise(() => client.query("COMMIT"))
						const installation = yield* run(client, h.installation, [])
						assert.deepEqual(
							installation.fields,
							columnsOf(h.installation),
							"installation's columns"
						)
						assert.deepEqual(
							installation.rows,
							[["ready", mode, "2", ""]],
							"the installation, ready, in its mode at internals format v2"
						)
						const accepted = yield* run(client, h.accepted, [])
						assert.deepEqual(accepted.rows, [[hexOf(contract)]], "the one accepted contract")
						const generations = yield* run(client, h.generations, [])
						assert.deepEqual(generations.fields, columnsOf(h.generations), "generations' columns")
						assert.deepEqual(
							generations.rows,
							[[hexOf(contract), "0_init", "0"]],
							"the folder's generation"
						)
						const applied = yield* run(client, h.applied, [])
						assert.deepEqual(
							applied.rows,
							[["0_init", "001.sql", hexOf(bytes(0x01))]],
							"the receipt"
						)
						const live = yield* run(client, h.live, [])
						assert.deepEqual(live.rows, [], "no lease yet")
						const grantable = yield* run(client, h.connectGrantable, [])
						assert.deepEqual(grantable.rows, [["t"]], "the superuser may grant CONNECT")
						yield* run(client, h.withdraw, [])
						const after = yield* run(client, h.accepted, [])
						assert.deepEqual(after.rows, [], "withdraw empties the accepted set")
						c.note(mode)
					})
				),
		oracle: {
			kind: "specification",
			name: "packages/run's AdminHistory: each verb's statement, parameters and columns"
		},
		box: "a first folder's history over the internals tables of root Shop, installed under advice mode Off or On",
		kept: [],
		kills: [
			{
				file: "compiler/test/lower/golden/boundary/admin.Shop.g.ts",
				original: "VALUES (true, $1::text, ROW(E'ready'",
				replacement: "VALUES (true, E'Off', ROW(E'ready'",
				why: "An install that ignores its detected advice mode stores Off for an installation planned under On."
			}
		]
	}
)
