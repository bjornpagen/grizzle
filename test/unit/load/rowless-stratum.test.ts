/**
 * A load's stratum answers no rows (load/stage.ts StratumWrites): its statement is its writes' CTEs, each CTE that is no
 * write read by a later one, then a select of no rows, so no outcome select, count arm or read-back rider is sent in it,
 * which a load never reads; or a select sent for its effect, a carrier's fill (set_config), whole.
 *
 * Each case, a login of one loaded member inserting texts and their lines (`lines`), or texts alone (`texts`). Compiled
 * as `grizzle generate` drafts the installation, with no database (test/support/compiled-served.ts
 * compiledInstallation).
 *
 * Oracle: the specification: every stratum's text ends in the select of no rows (load/stage.ts stratumStatement), and
 * every CTE it states that is no write is read by name in it; or it fills a carrier (set_config), at least one stratum
 * of each case ending so.
 */
import { assert, defined } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { regex } from "arkregex"
import { Array as Arr, Effect, String as Str } from "effect"
import { builtLogin } from "#adapter/served/login.ts"
import { firstCodebook } from "#compiler/ir/codes.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { int4 } from "#compiler/public/fields.ts"
import { contained, login, on, relation, role, schema } from "#compiler/public/schema.ts"
import { loaded, workload } from "#compiler/public/workload.ts"
import { rostersOf } from "#compiler/schema/own.ts"
import { lit, provedCore, select } from "#compiler/sql/build.ts"
import { printStatement } from "#compiler/sql/print.ts"
import type { Variants } from "#compiler/served/variants.ts"
import { succeeded } from "#test/support/assert.ts"
import { compiledInstallation } from "#test/support/compiled-served.ts"

const situations = ["lines", "texts"] as const
type Situation = (typeof situations)[number]

/** The login of one loaded member inserting texts, and their lines (`lines`) or not (`texts`). */
const loginOf = (situation: Situation) => {
	const Text = relation("Text", { text: int4, body: int4 }, ["text"])
	const TextLine = relation("TextLine", { text: int4, line: int4 }, ["text", "line"])
	const base = schema(
		`rowless_stratum_${situation}`,
		[Text, TextLine],
		[contained(on(TextLine, "text"), on(Text, "text"))]
	)
	const loader = role(
		base,
		"loader",
		{ Text, TextLine },
		{ writes: { Text: "insert", TextLine: "insert" }, contexts: [], scope: {} }
	)
	return login(base, "server", [loader], {
		connections: 1000,
		sla: { millis: 600_000 },
		workload: [
			workload(loader, {
				load: loaded(
					situation === "lines"
						? ChangeSet.empty(loader).insertAll({ Text: [], TextLine: [] })
						: ChangeSet.empty(loader).insertAll({ Text: [] })
				)
			})
		]
	})
}

/** Every change a load's variants hold. */
const changesOf = <C>(v: Variants<C>): ReadonlyArray<C> =>
	v.kind === "change" ? [v.change] : [...changesOf(v.holding), ...changesOf(v.lacking)]

/** The text of every stratum statement `situation`'s login's loads send. */
const strataOf = (situation: Situation): ReadonlyArray<string> => {
	const built = defined(builtLogin(loginOf(situation)), "a login built by login(...)")
	const owned = succeeded(built.base.content.owned(), "the login's base")
	const { installation } = Effect.runSync(
		compiledInstallation(built, owned, firstCodebook(rostersOf(owned)))
	)
	return Arr.flatMap(installation.loads, (load) =>
		Arr.flatMap(changesOf(load.variants), (form) =>
			Arr.flatMap(form.strata, (stratum) => Arr.map(stratum, (s) => String(s.text)))
		)
	)
}

/** The select of no rows a stratum ends in, as printed. */
const noRows = printStatement(select(provedCore("oneRow", [], [], [lit.bool(false)])))

/** A CTE's head as printed: its name, its columns, AS and its body's first word. */
const cteHead = regex('"(r[0-9]+|load_[a-z_]+)"(?:\\([^)]*\\))? AS (?:MATERIALIZED )?\\(\\s*([A-Z]+)', "g")

/** A CTE's name and whether its body is a write, for each CTE a statement's text states. */
const ctesOf = (text: string): ReadonlyArray<{ readonly name: string; readonly write: boolean }> =>
	Arr.map(
		[...Str.matchAll(cteHead)(text)],
		(m) => ({ name: m[1] ?? "", write: ["INSERT", "UPDATE", "DELETE", "MERGE"].includes(m[2] ?? "") })
	)

/** A load's stratum answers no rows: no rider, no CTE only a rider read. */
export const aLoadsStratumAnswersNoRows = property.exhaust(
	finite((source): Situation => source.draw(element(situations))),
	{
		needs: {},
		situations: situations satisfies ReadonlyArray<Reached<Situation>>,
		check: (_, c: Case<Situation>) => (situation) =>
			Effect.sync(() => {
				c.note(situation)
				const strata = strataOf(situation)
				const writes = Arr.filter(strata, (text) => Str.endsWith(noRows)(Str.trimEnd(text)))
				assert.ok(writes.length > 0, "a load sends a stratum of writes")
				for (const text of strata) {
					assert.ok(
						Str.endsWith(noRows)(Str.trimEnd(text)) || Str.includes("set_config(")(text),
						`a stratum ends in the select of no rows, or fills a carrier: ${Str.slice(-400)(text)}`
					)
				}
				for (const text of writes) {
					for (const cte of ctesOf(text)) {
						assert.ok(
							cte.write || Str.includes(`"${cte.name}" AS "`)(text),
							`the CTE ${cte.name}, no write, is read in its stratum: ${Str.slice(0, 400)(text)}`
						)
					}
				}
			}),
		oracle: {
			kind: "specification",
			name: "load/stage.ts StratumWrites: a load's stratum is its writes' CTEs and what they read, then a select of no rows"
		},
		box: "a loaded member inserting texts, with their lines or alone",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/load/stage.ts",
				original: '\t\tif (c.query.kind !== "select") {\n\t\t\tkeep(c.name)\n',
				replacement: "\t\t{\n\t\t\tkeep(c.name)\n",
				why: "Every CTE of the per-call statement stays in the stratum, the outcome's CTEs only its rider read among them, so each apply plans and sends what no load reads (the 80-arm outcome of QTI's item program, 106 KB)."
			},
			{
				file: "packages/engine/src/load/stage.ts",
				original:
					'\t\t: { ...select(provedCore("oneRow", [], [], [lit.bool(false)])), with: stratum.with }\n',
				replacement: '\t\t: { ...select(provedCore("oneRow", [], [], [])), with: stratum.with }\n',
				why: "The stratum answers a row, which no load reads."
			}
		]
	}
)
