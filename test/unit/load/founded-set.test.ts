/**
 * A load's insert into a member of a sealed unit admits a row only where no other transaction founded its unit key,
 * probing its unit key in a set of the founded keys the insert builds once (load/stage.ts admitted, load/visible.ts
 * keySet and inKeySet): one InitPlan of a jsonb object, one lookup a row, never a read of the founded keys, the root or
 * its twin standing beside the insert's rows, which a generic plan put on a nested loop's inner side and reread once a
 * row (D's property 1, Shelf's Text and TextLine strata, O(stage × keys)).
 *
 * Each case, a login of one loaded member inserting texts and their lines, the sealed unit Texts, its lines contained in
 * their text, inserting texts alone (`texts`) or texts and lines (`lines`).
 *
 * Oracle: the specification: each stratum inserting into a member of Texts builds the founded keys' set
 * (jsonb_object_agg of each key's text to true) and probes it (`?`), and states no CTE or derived table of the founded keys beside its rows.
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
import { contained, login, on, relation, role, schema, unit } from "#compiler/public/schema.ts"
import { loaded, workload } from "#compiler/public/workload.ts"
import { rostersOf } from "#compiler/schema/own.ts"
import type { Variants } from "#compiler/served/variants.ts"
import { succeeded } from "#test/support/assert.ts"
import { compiledInstallation } from "#test/support/compiled-served.ts"
import { strataTexts } from "#test/support/load/apply-texts.ts"

const situations = ["texts", "lines"] as const
type Situation = (typeof situations)[number]

/** The login of one loaded member inserting texts, and their lines (`lines`) or not (`texts`), the sealed unit Texts. */
const loginOf = (situation: Situation) => {
	const Text = relation("Text", { text: int4, body: int4 }, ["text"])
	const TextLine = relation("TextLine", { text: int4, line: int4 }, ["text", "line"])
	const base = schema(
		`founded_set_${situation}`,
		[Text, TextLine],
		[unit.sealed("Texts", { text: int4 }), contained(on(TextLine, "text"), on(Text, "text"))]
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
	const { installation } = Effect.runSync(compiledInstallation(built, owned, firstCodebook(rostersOf(owned))))
	return Arr.flatMap(installation.loads, (load) =>
		Arr.flatMap(changesOf(load.variants), (form) =>
			strataTexts(form)
		)
	)
}

/** A sealed member's insert probes a set of the founded keys built once, and reads none of them beside its rows. */
export const aSealedMembersInsertProbesTheFoundedKeysSetBuiltOnce = property.exhaust(
	finite((source): Situation => source.draw(element(situations))),
	{
		needs: {},
		situations: situations satisfies ReadonlyArray<Reached<Situation>>,
		check: (_, c: Case<Situation>) => (situation) =>
			Effect.sync(() => {
				c.note(situation)
				const inserting = Arr.filter(strataOf(situation), Str.includes("INSERT INTO"))
				assert.ok(inserting.length > 0, "a load inserts")
				for (const text of inserting) {
					assert.ok(
						Str.includes('::"pg_catalog"."text", true) FROM')(text) && Str.includes(" ? ")(text),
						`a sealed member's insert builds and probes the founded keys' set: ${Str.slice(0, 600)(text)}`
					)
					assert.ok(
						!Str.includes("load_founded")(text),
						"no CTE or derived table of the founded keys stands beside the insert's rows"
					)
				}
			}),
		oracle: {
			kind: "specification",
			name: "load/stage.ts admitted: a sealed member's founded keys a set built once (visible.ts keySet), probed a row (inKeySet)"
		},
		box: "a loaded member inserting texts, and their lines or not, the sealed unit Texts",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/load/stage.ts",
				original:
					'\t\t\treturn [not(inKeySet(set, (c) => column(defined(byUnit.get(c), "a unit key column of the founded set"))))]\n',
				replacement: "\t\t\treturn []\n",
				why: "A sealed member's insert admits every row, a key another transaction founded among them: its unit is founded twice, the second insert refused by the seal's guard inside the apply."
			}
		]
	}
)
