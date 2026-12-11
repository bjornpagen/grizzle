/**
 * No login and no theory role writes a table, nor calls a head's stamp, on PostgreSQL 19 (physical/ddl/roles.ts
 * addWorlds, design A1): every write is a flight run as the installation's writer, so a direct session meets 42501 on
 * every INSERT, UPDATE, DELETE and TRUNCATE of every table, on every SELECT of a table's column outside what the role
 * holds whole, and on every call of a head's stamp function, a clock scope's, a place group's and the two of one relation
 * alike; and a query entry filtered by the claims still holds a reader to the claimed learner's rows, through its
 * security-barrier view.
 *
 * Schema (no-direct-writes.fixtures.ts): Visit, a clock of Learner, written by `student` through a filtered entry;
 * Claim, a place grouped by step, and Both, a clock of Learner and a place grouped by learner, inserted whole by
 * `filer`; Mark, read by `student` through Mine, its Session's learner's rows; Note, read by `student` whole. The owner
 * stores Marks of learners 1 and 2.
 *
 * Properties: for the login `desk` alone and after SET ROLE to each of its roles, each in a transaction rolled back,
 * every INSERT, UPDATE, DELETE and TRUNCATE of every table of the installation's schema, its ledger and heads among
 * them, is refused 42501; a SELECT of every column of each declared relation's table is refused 42501 but a column of a
 * relation the role holds whole, which its reads may name; every stamp function the installation holds (Visit's clock scope, Claim's place group, Both's clock and place)
 * is refused 42501; and `student`, its claims naming learner 1, reads Mine as learner 1's Marks alone.
 *
 * Oracle: the specification, docs/access.md "Direct SQL access" and "Exactly what a role holds". Red at grizzle main
 * dc411bcb: `student` held column INSERT on Visit and EXECUTE on Learner's stamp, `filer` table INSERT on Claim and Both
 * and EXECUTE on their stamps, and Visit stood under row security.
 *
 * Features: the login alone and each role; a clock scope's stamp, a place group's and the two of one relation.
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached as ReachedOf } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import { quoteIdent } from "#compiler/core/text.ts"
import { accessAt, accessTemplate } from "#test/pg/access/no-direct-writes.fixtures.ts"
import { pgErrorFields } from "#test/support/substrate/errors.ts"
import {
	ownerSession,
	roleSession,
	Substrate,
	worldSession
} from "#test/support/substrate/substrate.ts"

type Reached = "the login alone" | "role student" | "role filer" | "a stamp refused"

/** Who acts: the login with no SET ROLE, or one of its roles. */
type Actor = "login" | "student" | "filer"

const actors: ReadonlyArray<Actor> = ["login", "student", "filer"]

/** The relations a role holds whole, whose declared columns its reads may name: student's Note. */
const wholeOf: Readonly<Record<Actor, ReadonlyArray<string>>> = {
	login: [],
	student: ["Note"],
	filer: []
}

/** No login or role writes a table or calls a stamp, and a claims-filtered entry reads the claimed rows alone. */
export const noLoginOrRoleWritesATableOrCallsAStampAndAFilteredEntryReadsTheClaimedRowsAlone =
	property.exhaust(
		finite((s) => s.draw(element(["once"] as const))),
		{
			needs: { access: Substrate.fresh(accessTemplate) },
			situations: [
				"the login alone",
				"role student",
				"role filer",
				"a stamp refused"
			] satisfies ReadonlyArray<ReachedOf<Reached>>,
			check:
				({ access }, c: Case<Reached>) =>
				() =>
					access.pipe(
						Effect.flatMap((taken) =>
							Effect.provideService(
								Effect.gen(function* () {
									const m = taken.value
									const s0 = accessAt(m.declared)
									const s = yield* Substrate
									const owner = yield* s.session({ ...ownerSession(), label: "access owner" })
									const schemaName = m.installation.names.schema
									const tableRows = yield* owner.values(
										`SELECT c.relname::text, c.oid::regclass::text FROM pg_catalog.pg_class AS c JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace WHERE n.nspname = $1 AND c.relkind IN ('r', 'p') ORDER BY 1`,
										[schemaName]
									)
									const tables = Arr.map(tableRows, ([name, qualified]) => ({
										name: String(name),
										qualified: String(qualified)
									}))
									assert.ok(tables.length >= 5, "the installation's tables")
									const columns = (qualified: string) =>
										owner
											.values(
												`SELECT attname::text FROM pg_catalog.pg_attribute WHERE attrelid = $1::regclass AND attnum > 0 AND NOT attisdropped ORDER BY attnum`,
												[qualified]
											)
											.pipe(Effect.map(Arr.map(([a]) => String(a))))
									const stampRows = yield* owner.values(
										`SELECT p.oid::regproc::text, (SELECT pg_catalog.string_agg('NULL::' || pg_catalog.format_type(t, NULL), ', ') FROM pg_catalog.unnest(p.proargtypes::oid[]) AS t) FROM pg_catalog.pg_proc AS p WHERE p.proname LIKE '\\_\\_stamp\\_%'`,
										[]
									)
									const stamps = Arr.map(
										stampRows,
										([fn, args]) => `SELECT * FROM ${String(fn)}(${String(args)})`
									)
									assert.equal(
										stamps.length,
										3,
										"Visit's clock scope, Claim's place group and Both's place: one stamp each, Both's clock sharing Learner's"
									)
									const desk = m.as(s0.login)
									const session = yield* s.session({ ...roleSession(desk), label: "access desk" })
									/** `text` sent as `actor` in a transaction rolled back: 42501 where PostgreSQL refused it for a privilege the actor
									 * lacks, else what it met. */
									const sent = (actor: Actor, text: string) =>
										Effect.gen(function* () {
											yield* session.query("BEGIN", [])
											if (actor !== "login") {
												yield* session.query(
													`SET LOCAL ROLE ${quoteIdent(m.role(actor === "student" ? s0.student : s0.filer))}`,
													[]
												)
											}
											const answer = yield* Effect.result(session.query(text, []))
											yield* session.query("ROLLBACK", [])
											const fields =
												answer._tag === "Failure" ? pgErrorFields(answer.failure) : undefined
											return fields !== undefined &&
												Str.startsWith("permission denied for ")(fields.message)
												? fields.code
												: `${fields?.code ?? "no error"}: ${fields?.message ?? ""}`
										})
									for (const actor of actors) {
										c.note(actor === "login" ? "the login alone" : `role ${actor}`)
										for (const t of tables) {
											const cols = yield* columns(t.qualified)
											const first = quoteIdent(cols[0] ?? "")
											const writes = [
												`INSERT INTO ${t.qualified} DEFAULT VALUES`,
												`UPDATE ${t.qualified} SET ${first} = ${first} WHERE false`,
												`DELETE FROM ${t.qualified} WHERE false`,
												`TRUNCATE ${t.qualified}`
											]
											for (const text of writes) {
												const met = yield* sent(actor, text)
												assert.equal(
													met,
													"42501",
													`${actor}: ${text} is refused, no login or role writing a table`
												)
											}
											const relation = Arr.findFirst(
												[s0.Visit, s0.Claim, s0.Both, s0.Mark, s0.Note],
												(r) => m.installation.names.relation(r.name).name === t.name
											)
											const read =
												relation._tag === "Some" &&
												!Arr.contains(wholeOf[actor], relation.value.name)
											if (read) {
												for (const col of cols) {
													const text = `SELECT ${quoteIdent(col)} FROM ${t.qualified} WHERE false`
													const met = yield* sent(actor, text)
													assert.equal(
														met,
														"42501",
														`${actor}: ${text} is refused, the column outside what it holds whole`
													)
												}
											}
										}
										for (const text of stamps) {
											const met = yield* sent(actor, text)
											assert.equal(
												met,
												"42501",
												`${actor}: ${text} is refused, a stamp its flights call as the writer`
											)
											c.note("a stamp refused")
										}
									}
									const mark = m.installation.names.relation(s0.Mark.name)
									yield* owner.query(
										`INSERT INTO ${quoteIdent(mark.schema)}.${quoteIdent(mark.name)} VALUES (1, 10), (1, 11), (2, 20)`,
										[]
									)
									const reader = yield* s.session(
										worldSession(m.world(s0.student), {
											kind: "document",
											text: '{"Session":{"learner":"1"}}'
										})
									)
									const views = yield* owner.values(
										`SELECT pg_catalog.format('%I.%I', schemaname, viewname) FROM pg_catalog.pg_views WHERE viewname = 'mine'`,
										[]
									)
									assert.equal(
										views.length,
										1,
										"student's view of Mine, its one query entry it reads"
									)
									yield* reader.begin
									const rows = yield* reader.values(
										`SELECT learner::text, score::text FROM ${String(views[0]?.[0])} ORDER BY 1, 2`,
										[]
									)
									yield* reader.rollback
									assert.deepEqual(
										Arr.map(rows, (r) => Arr.map(r, String)),
										[
											["1", "10"],
											["1", "11"]
										],
										"student, claimed as learner 1, reads Mine as learner 1's Marks alone"
									)
								}),
								Substrate,
								taken.substrate
							)
						),
						Effect.scoped
					),
			oracle: {
				kind: "specification",
				name: 'docs/access.md "Direct SQL access" and "Exactly what a role holds"'
			},
			box: "the login desk alone and after SET ROLE to student and filer: DML and TRUNCATE of every table, SELECT of every column outside a whole entry, a call of every stamp; then student's read of Mine claimed as learner 1",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/physical/ddl/roles.ts",
					original:
						'\tprivileges.push(grant(["EXECUTE"], { kind: "FUNCTION", names: [refusalFunction(b.schema)] }))\n',
					replacement:
						'\tprivileges.push(grant(["EXECUTE"], { kind: "FUNCTION", names: [refusalFunction(b.schema)] }))\n\tprivileges.push(...[...checked.world.writes.values()].map((w) => grant(["INSERT"], { kind: "TABLE", names: [b.names.relation(w.target.name)] })))\n',
					why: "A role granted INSERT on each table it writes through an entry, as before A1: student inserts into Visit and filer into Claim and Both by direct SQL, beside their flights and outside their compiled checks."
				}
			]
		}
	)
