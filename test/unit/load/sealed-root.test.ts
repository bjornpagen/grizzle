/**
 * A load reads a sealed unit's founded keys at the unit's root alone, which every other member of the unit is contained
 * in at the unit's key, so a key is founded exactly where the root holds a row at it (load/checks.ts rootOf); a load
 * into a sealed unit one of whose members no containment holds in the root does not compile, an internal compiler
 * error naming the member and the unit.
 *
 * Each case, a login of one loaded member inserting texts, parts and lines of the sealed unit Texts (`loginOf`). Compiled
 * as `grizzle generate` drafts the installation, with no database (test/support/compiled-served.ts
 * compiledInstallation).
 *
 * Oracle: the specification: `contained` and `chained` compiled; `uncontained` and `key dropped` refused at compile,
 * naming TextLine and Texts.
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

const situations = ["contained", "uncontained", "chained", "key dropped"] as const
type Situation = (typeof situations)[number]

/**
 * The login of one loaded member inserting texts, their parts and their lines, the sealed unit Texts: a line contained
 * in its text (`contained`), in nothing (`uncontained`), in its part, which is contained in its text (`chained`, two
 * hops each carrying the text), or in a part at a field other than its text (`key dropped`).
 */
const loginOf = (situation: Situation) => {
	const Text = relation("Text", { text: int4, body: int4 }, ["text"])
	const TextPart = relation("TextPart", { text: int4, part: int4 }, ["text", "part"])
	const TextLine = relation("TextLine", { text: int4, part: int4, line: int4, other: int4 }, [
		"text",
		"line"
	])
	const lineIn =
		situation === "contained"
			? [contained(on(TextLine, "text"), on(Text, "text"))]
			: situation === "chained"
				? [contained(on(TextLine, "text", "part"), on(TextPart, "text", "part"))]
				: situation === "key dropped"
					? [contained(on(TextLine, "other", "part"), on(TextPart, "text", "part"))]
					: []
	const base = schema(
		`sealed_root_${Str.replace(" ", "_")(situation)}`,
		[Text, TextPart, TextLine],
		[
			unit.sealed("Texts", { text: int4 }),
			contained(on(TextPart, "text"), on(Text, "text")),
			...lineIn
		]
	)
	const loader = role(
		base,
		"loader",
		{ Text, TextPart, TextLine },
		{
			writes: { Text: "insert", TextPart: "insert", TextLine: "insert" },
			contexts: [],
			scope: {}
		}
	)
	return login(base, "server", [loader], {
		connections: 1000,
		sla: { millis: 600_000 },
		workload: [
			workload(loader, {
				load: loaded(ChangeSet.empty(loader).insertAll({ Text: [], TextPart: [], TextLine: [] }))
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
				if (situation === "contained" || situation === "chained") {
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
				original: "\tconst uncovered = unit.members.find((m) => !covered.has(m.relation))\n",
				replacement:
					"\tconst uncovered = unit.members.find((m) => !covered.has(m.relation) && covered.has(m.relation))\n",
				why: "A member no chain of containments holds in the root is read past: a key another transaction founded by its lines alone, with no text, is admitted, and the load inserts a second founding of it."
			},
			{
				file: "packages/engine/src/load/checks.ts",
				original:
					"\t\t\t\t!covered.has(m.relation) &&\n\t\t\t\tunit.members.some((t) => covered.has(t.relation) && carries(m, t))\n",
				replacement: "\t\t\t\t!covered.has(m.relation) &&\n\t\t\t\tcarries(m, root)\n",
				why: "Only a containment straight into the root covers a member, so a unit whose lines reach the root through their part (pantry's AdaptivePoolItem through its section) does not compile."
			}
		]
	}
)
