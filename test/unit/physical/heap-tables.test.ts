/**
 * Every table grizzle creates states its access method, heap (sql/print.ts heapAccess), the access method a stored
 * relation's deleter's WHERE CURRENT OF stands on (physical/ddl/tid-delete.ts), whatever default the database states:
 * every CREATE TABLE of an installation (its stored relations' and its relations' tables, the judge's marker and its
 * secret), a write's stage and the sign-in carrier, each printed by the one printer the server runs.
 *
 * The case: a box of stored relations (a counted form and a unit form's Latest head) under a law over one of them,
 * compiled as its serving installation, every statement of it printed command by command; a stage of one column under
 * its fence (sql/emit.ts stageTexts) and the sign-in carrier (sql/catalog.ts createSignInCarrier), as a session runs
 * them. Every command that creates a table states `USING heap`, and the
 * printed commands hold each kind of table the printer creates: a plain one, an UNLOGGED one, one AS SELECT, and a
 * TEMP one.
 *
 * Oracle: the specification, PostgreSQL 19's CREATE TABLE grammar (`USING method` after the column list), restated as
 * a reading of the printed text that shares no code with the printer.
 */
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import { identity } from "#compiler/core/identity.ts"
import { fenceQuery } from "#compiler/deploy/ledger/ledger.ts"
import { types } from "#compiler/sql/build.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { check, derived, relation, schema, unit } from "#compiler/public/schema.ts"
import { emitCatalog, stageTexts } from "#compiler/sql/emit.ts"
import { printCommands } from "#compiler/sql/print.ts"
import { succeeded } from "#test/support/assert.ts"
import { codebookFor, firstCodes, schemaInputOf } from "#test/support/compile.ts"
import { parsedSchemaName } from "#test/support/kernel/naming.ts"
import { planRealInstall } from "#test/support/oracle/install/real.ts"
import { readerLogin, servingInstallation } from "#test/support/serving.ts"

/** A learner's answers in a session, closed, in the learner's unit. */
const Answer = relation("Answer", { child: int4, s: int4, n: int4 }, ["child", "s", "n"])

const Base = schema("HeapTables", [Answer], [unit("Learner", { child: int4 })])

/** Each session's last answer: a unit form's Latest head, a stored relation. */
const SessionLast = derived(
	"SessionLast",
	query(Base).rule((r) => {
		const { child, s, n } = v(Answer, "a")
		return r.match(Answer, { child, s, n }).find({ child, s, last: r.max(n) })
	})
)

/** Each learner's answers counted: a counted form, a stored relation. */
const Tally = derived(
	"Tally",
	query(Base).rule((r) => {
		const { child, s, n } = v(Answer, "a")
		return r.match(Answer, { child, s, n }).find({ child, answers: r.count() })
	})
)

/** The box: its stored relations and a law over one of them, which the judge holds (its marker and its secret). */
const heapSchema = schema.extend(
	[Base],
	"HeapTables_1",
	[SessionLast, Tally],
	[check("SessionLast_low", SessionLast, (d) => Logic.le(d.last, 3))]
)

const situations = ["a box of stored relations under a law, a stage and the sign-in carrier"] as const

/** The kinds of table the printer creates. */
const tableKinds = ["plain", "as select", "temp", "unlogged"] as const
type TableKind = (typeof tableKinds)[number]

/** The kind of table a command creates, by the words it starts with; none for a command that creates no table. */
const createdKind = (command: string): TableKind | "none" => {
	const text = Str.trimStart(command)
	return Str.startsWith("CREATE TEMP TABLE ")(text)
		? "temp"
		: Str.startsWith("CREATE UNLOGGED TABLE ")(text)
			? "unlogged"
			: Str.startsWith("CREATE TABLE ")(text)
				? Str.includes(" AS SELECT ")(text)
					? "as select"
					: "plain"
				: "none"
}

/** Whether the table a command creates states its access method, heap, after its column list. */
const statesHeap = (command: string): boolean =>
	Str.includes(") USING heap ")(command) || Str.endsWith(") USING heap")(command)

/** Every command the box's installation, a stage and the sign-in carrier print, each a text of its own. */
const printedCommands = (): ReadonlyArray<string> => {
	const plan = succeeded(
		Result.flatMap(codebookFor(schemaInputOf(heapSchema), firstCodes), (codes) =>
			planRealInstall(heapSchema, {
				installation: identity.schema(parsedSchemaName("HeapTables")),
				extensions: [],
				codes,
				compile: servingInstallation(readerLogin(heapSchema, [SessionLast, Tally]))
			})
		),
		"the box compiled"
	)
	const installation = plan.installation
	const stage = stageTexts(
		{
			stage: "heap_tables_stage",
			columns: [
				{
					type: { kind: "catalog", type: { ...types.integer, array: false } },
					collation: "default"
				}
			],
			checks: []
		},
		fenceQuery(installation.names.root)
	)
	return [
		...Arr.flatMap(installation.statements, (s) => printCommands(s)),
		...Str.split(stage.create, ";\n"),
		emitCatalog({ kind: "createSignInCarrier" })
	]
}

/** Every table grizzle creates states heap, whatever the database's default access method. */
export const everyTableGrizzleCreatesStatesHeap = property.exhaust(
	finite((source) => source.draw(element(situations))),
	{
		needs: {},
		situations,
		check: (_, c: Case<(typeof situations)[number]>) => (situation) =>
			Effect.sync(() => {
				c.note(situation)
				const tables = Arr.filter(printedCommands(), (command) => createdKind(command) !== "none")
				assertThat(
					new Set<TableKind | "none">(Arr.map(tables, createdKind)),
					setOf<TableKind | "none">(tableKinds),
					"the printed commands create each kind of table the printer creates"
				)
				assert.deepEqual(
					Arr.filter(tables, (command) => !statesHeap(command)),
					[],
					"every table grizzle creates states USING heap"
				)
			}),
		oracle: {
			kind: "specification",
			name: "PostgreSQL 19's CREATE TABLE grammar, USING method after the column list, read off the printed text"
		},
		box: "a box of stored relations under a law compiled as its serving installation, a stage and the sign-in carrier, every command printed",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/print.ts",
				original: 'const heapAccess = "USING heap"\n',
				replacement: 'const heapAccess = ""\n',
				why: "A CREATE TABLE that states no access method: every table takes the database's default, and a stored relation's deleter's WHERE CURRENT OF no longer stands on a heap where that default is another."
			}
		]
	}
)
