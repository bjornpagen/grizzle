/**
 * A load reads a sealed unit's founded keys at the unit's root alone, which every other member of the unit is contained
 * in at the unit's key, so a key is founded exactly where the root holds a row at it (load/checks.ts rootOf); a load
 * into a sealed unit one of whose members no containment holds in the root does not compile, an internal compiler
 * error naming the member and the unit.
 *
 * Each case, a login of one loaded member inserting `Text(text) → body` and its lines `TextLine(text, line)`, the
 * sealed unit Texts: `contained`, each line contained in Text at the text; `uncontained`, no such containment. Compiled
 * as `grizzle generate` drafts the installation, with no database (test/support/compiled-served.ts
 * compiledInstallation).
 *
 * Oracle: the specification: `contained` compiled; `uncontained` refused at compile, naming TextLine and Texts.
 */
import { assert, defined } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Cause, Effect, Exit, Option, String as Str } from "effect"
import { builtLogin } from "#adapter/served/login.ts"
import { firstCodebook } from "#compiler/ir/codes.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { int4 } from "#compiler/public/fields.ts"
import { contained, login, on, relation, role, schema, unit } from "#compiler/public/schema.ts"
import { loaded, workload } from "#compiler/public/workload.ts"
import { rostersOf } from "#compiler/schema/own.ts"
import { succeeded } from "#test/support/assert.ts"
import { compiledInstallation } from "#test/support/compiled-served.ts"

const situations = ["contained", "uncontained"] as const
type Situation = (typeof situations)[number]

/** The login of one loaded member inserting texts and their lines, the lines contained in their text or not. */
const loginOf = (situation: Situation) => {
	const Text = relation("Text", { text: int4, body: int4 }, ["text"])
	const TextLine = relation("TextLine", { text: int4, line: int4 }, ["text", "line"])
	const base = schema(
		`sealed_root_${situation}`,
		[Text, TextLine],
		[
			unit.sealed("Texts", { text: int4 }),
			...(situation === "contained" ? [contained(on(TextLine, "text"), on(Text, "text"))] : [])
		]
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
				load: loaded(ChangeSet.empty(loader).insertAll({ Text: [], TextLine: [] }))
			})
		]
	})
}

/** The internal error the compile of `situation`'s login dies by, or none where it compiles. */
const compileDefect = (situation: Situation): Option.Option<string> => {
	const built = defined(builtLogin(loginOf(situation)), "a login built by login(...)")
	const owned = succeeded(built.base.content.owned(), "the login's base")
	const exit = Effect.runSyncExit(
		compiledInstallation(built, owned, firstCodebook(rostersOf(owned)))
	)
	return Exit.isSuccess(exit) ? Option.none() : Option.some(String(Cause.squash(exit.cause)))
}

/** A sealed unit's founded keys are read at its root, which its other members are contained in; else no compile. */
export const aLoadReadsASealedUnitsFoundedKeysAtItsRootOrDoesNotCompile = property.exhaust(
	finite((source): Situation => source.draw(element(situations))),
	{
		needs: {},
		situations: situations satisfies ReadonlyArray<Reached<Situation>>,
		check: (_, c: Case<Situation>) => (situation) =>
			Effect.sync(() => {
				c.note(situation)
				const defect = compileDefect(situation)
				if (situation === "contained") {
					assert.deepEqual(defect, Option.none(), "a unit whose members its root contains compiles")
					return
				}
				assert.ok(
					Option.isSome(defect) &&
						Str.includes(
							"the member TextLine of the sealed unit Texts is contained in its root Text"
						)(defect.value),
					`a member its root does not contain is refused at compile: ${Option.getOrElse(defect, () => "compiled")}`
				)
			}),
		oracle: {
			kind: "specification",
			name: "load/checks.ts rootOf: a sealed unit's founded keys read at its root alone, proved by its members' containments in it, else an internal compiler error"
		},
		box: "a loaded member inserting texts and their lines, the sealed unit Texts, its lines contained in their text or not",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/load/checks.ts",
				original: "\t\tif (!held) {\n",
				replacement: "\t\tif (!held && held) {\n",
				why: "A member no containment holds in the root is read past: a key another transaction founded by its lines alone, with no text, is admitted, and the load inserts a second founding of it."
			}
		]
	}
)
