/**
 * A load holds its program's carriers in tables of its session (sql/ast.ts CarrierTable): the statement filling a
 * carrier inserts its rows into its table (load/stage.ts carriersInserted) and every later one reads them from there
 * (load/compile.ts carriersReadIn), so no statement a load sends sets or reads a transaction's setting for a carrier,
 * the per-call program's travelling form (sql/carriers.ts carrierReading).
 *
 * Each case, a login of one loaded member: the texts of a document inserted, then a relation parameter of the
 * document's lines bound to the lines whose text is stored, read by two statements sequenced after it, or by three
 * (`readers`), so the bound lines travel in a carrier from the stratum that evaluates them to each reader's. Compiled
 * as `grizzle generate` drafts the installation, with no database (test/support/compiled-served.ts
 * compiledInstallation).
 *
 * Oracle: the specification: the load holds a carrier table; no statement of any form calls set_config or
 * current_setting; and each carrier's table is named by a stratum that fills it and by a later one that reads it.
 */
import { assert, defined } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import { builtLogin } from "#adapter/served/login.ts"
import { firstCodebook } from "#compiler/ir/codes.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { contained, login, on, relation, role, schema, unit } from "#compiler/public/schema.ts"
import { loaded, workload } from "#compiler/public/workload.ts"
import { rostersOf } from "#compiler/schema/own.ts"
import type { Variants } from "#compiler/served/variants.ts"
import { succeeded } from "#test/support/assert.ts"
import { compiledInstallation } from "#test/support/compiled-served.ts"

const situations = ["two readers", "three readers"] as const
type Situation = (typeof situations)[number]

/** The heading of the bound lines every reader reads. */
const lines = { text: int4, line: int4 } as const

/** The login of one loaded member whose bound lines `situation`'s readers read, each in a stratum of its own. */
const loginOf = (situation: Situation) => {
	const Text = relation("Text", { text: int4, body: int4 }, ["text"])
	const TextLine = relation("TextLine", lines, ["text", "line"])
	const Mark = relation("Mark", lines, ["text", "line"])
	const Note = relation("Note", lines, ["text", "line"])
	const base = schema(
		`carrier_tables_${situation === "two readers" ? "two" : "three"}`,
		[Text, TextLine, Mark, Note],
		[unit("Texts", { text: int4 }), contained(on(TextLine, "text"), on(Text, "text"))]
	)
	const loader = role(
		base,
		"loader",
		{ Text, TextLine, Mark, Note },
		{
			writes: { Text: "insert", TextLine: "insert", Mark: "insert", Note: "insert" },
			contexts: [],
			scope: {}
		}
	)
	const read = query(loader).rule((r) => {
		const acting = r.relation("acting", lines)
		const { text, line } = v(acting, "acting")
		return r.match(acting, { text, line }).find({ text, line })
	})
	const acting = query(loader).rule((r) => {
		const stated = r.relation("stated", lines)
		const { text, line } = v(stated, "stated")
		return r.match(stated, { text, line }).match(Text, { text }).find({ text, line })
	})
	const texts = ChangeSet.empty(loader).insertAll({ Text: [] })
	const marked = ChangeSet.sequence(
		ChangeSet.empty(loader).insert(TextLine, read),
		ChangeSet.empty(loader).insert(Mark, read)
	)
	const load =
		situation === "two readers"
			? ChangeSet.sequence(texts, marked.bind({ acting }))
			: ChangeSet.sequence(
					texts,
					ChangeSet.sequence(marked, ChangeSet.empty(loader).insert(Note, read)).bind({ acting })
				)
	return login(base, "server", [loader], {
		connections: 1000,
		sla: { millis: 600_000 },
		workload: [workload(loader, { load: loaded(load) })]
	})
}

/** Every change a load's variants hold. */
const changesOf = <C>(v: Variants<C>): ReadonlyArray<C> =>
	v.kind === "change" ? [v.change] : [...changesOf(v.holding), ...changesOf(v.lacking)]

/** Every form of the loads `situation`'s login compiles to. */
const formsOf = (situation: Situation) => {
	const built = defined(builtLogin(loginOf(situation)), "a login built by login(...)")
	const owned = succeeded(built.base.content.owned(), "the login's base")
	const { installation } = Effect.runSync(
		compiledInstallation(built, owned, firstCodebook(rostersOf(owned)))
	)
	return Arr.flatMap(installation.loads, (load) => changesOf(load.variants))
}

/** A load's carriers travel in its session's tables, never in a transaction's settings. */
export const aLoadsCarriersAreSessionTables = property.exhaust(
	finite((source): Situation => source.draw(element(situations))),
	{
		needs: {},
		situations: situations satisfies ReadonlyArray<Reached<Situation>>,
		check: (_, c: Case<Situation>) => (situation) =>
			Effect.sync(() => {
				c.note(situation)
				const forms = formsOf(situation)
				assert.ok(forms.length > 0, "the login compiles a load")
				for (const form of forms) {
					assert.ok(form.carriers.length > 0, "the load holds its bound lines in a carrier table")
					const statements = [
						...(form.cut.kind === "query" ? [form.cut.query] : []),
						...form.guards,
						...form.strata.flat(),
						...Arr.flatMap(form.refills, (r) => [...r.statements, r.measure]),
						...form.checks,
						form.truncate
					]
					for (const statement of statements) {
						const text = String(statement.text)
						assert.ok(
							!Str.includes("set_config(")(text) && !Str.includes("current_setting(")(text),
							`a load's statement neither sets nor reads a setting: ${Str.slice(0, 400)(text)}`
						)
					}
					const strata = form.strata.flat()
					for (const carrier of form.carriers) {
						const naming = Arr.filter(strata, (s) => s.tables.includes(carrier.name))
						assert.ok(
							naming.length >= 2,
							`carrier table ${carrier.name} is filled by a stratum and read by a later one`
						)
					}
				}
			}),
		oracle: {
			kind: "specification",
			name: "sql/ast.ts CarrierTable: a load fills and reads each carrier in its session's table, never a setting"
		},
		box: "a loaded member whose bound lines two or three sequenced statements read",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/load/stage.ts",
				original:
					"\t\t\t\tstratum: stratumOf(carriersInserted(placed.ast, carrierTables), placed.names),\n",
				replacement: "\t\t\t\tstratum: stratumOf(placed.ast, placed.names),\n",
				why: "A carrier's fill stays the per-call set_config of its rows' text array, which a load's stratum would drop or send whole: each apply writes its carrier's rows into one transaction setting, a text of no bound, and reads them back by parsing it."
			},
			{
				file: "packages/engine/src/load/compile.ts",
				original:
					"\t\tconst sent = emitStaged(carriersReadIn(carriers, statement), names, binding)\n",
				replacement: "\t\tconst sent = emitStaged(statement, names, binding)\n",
				why: "A stratum reads its carrier from a setting no statement of the load sets any longer (current_setting of an unset parameter), so the apply fails."
			}
		]
	}
)
