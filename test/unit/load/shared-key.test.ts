/**
 * A load whose relation parameter inserts into a relation the apply's cut does not separate does not compile: its
 * per-call statement's key arms, recorded per document, would credit a refusal of a key two documents of one apply
 * state to the least of them, which is not the one refused (load/stage.ts loadStatement `keyRecorded`, an internal
 * compiler error naming the site and the relation); one whose relation parameter inserts into a relation of a unit the
 * cut reads compiles.
 *
 * Each case, a login of one loaded member inserting `Text(text) → body` from a relation parameter `texts`: `shared`,
 * Text the member of the sealed unit Texts alone, which the cut never separates; `separated`, Text a member of the
 * unit Texts no seal holds, whose keys the cut reads. Compiled as `grizzle generate` drafts the installation, with no
 * database (test/support/compiled-served.ts compiledInstallation).
 *
 * Oracle: the specification: `shared` refused at compile by the internal error naming Text; `separated` compiled.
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
import { query, v } from "#compiler/public/query.ts"
import { login, relation, role, schema, unit } from "#compiler/public/schema.ts"
import { loaded, workload } from "#compiler/public/workload.ts"
import { rostersOf } from "#compiler/schema/own.ts"
import { succeeded } from "#test/support/assert.ts"
import { compiledInstallation } from "#test/support/compiled-served.ts"

const situations = ["shared", "separated"] as const
type Situation = (typeof situations)[number]

/** The login of one loaded member inserting Text from its relation parameter, Text's unit sealed or not. */
const loginOf = (situation: Situation) => {
	const Text = relation("Text", { text: int4, body: int4 }, ["text"])
	const base = schema(
		`shared_key_${situation}`,
		[Text],
		[situation === "shared" ? unit.sealed("Texts", { text: int4 }) : unit("Texts", { text: int4 })]
	)
	const loader = role(
		base,
		"loader",
		{ Text },
		{ writes: { Text: "insert" }, contexts: [], scope: {} }
	)
	const load = ChangeSet.empty(loader).insert(
		Text,
		query(loader).rule((r) => {
			const texts = r.relation("texts", { text: int4, body: int4 })
			const { text, body } = v(texts, "t")
			return r.match(texts, { text, body }).find({ text, body })
		})
	)
	return login(base, "server", [loader], {
		connections: 1000,
		sla: { millis: 600_000 },
		workload: [workload(loader, { load: loaded(load) })]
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

/** A relation parameter's insert into a relation the cut does not separate is refused at compile. */
export const aLoadsRelationParameterInsertIntoARelationTheCutDoesNotSeparateDoesNotCompile =
	property.exhaust(
		finite((source): Situation => source.draw(element(situations))),
		{
			needs: {},
			situations: situations satisfies ReadonlyArray<Reached<Situation>>,
			check: (_, c: Case<Situation>) => (situation) =>
				Effect.sync(() => {
					c.note(situation)
					const defect = compileDefect(situation)
					if (situation === "separated") {
						assert.deepEqual(defect, Option.none(), "a separated relation's load compiles")
						return
					}
					assert.ok(
						Option.isSome(defect) &&
							Str.includes("refuses a key of Text, inserted from a relation parameter")(
								defect.value
							),
						`a shared relation's load is refused at compile naming Text: ${Option.getOrElse(defect, () => "compiled")}`
					)
				}),
			oracle: {
				kind: "specification",
				name: "load/stage.ts keyRecorded: a relation parameter's key arm recorded only where the cut separates its relation, else an internal compiler error naming it"
			},
			box: "a loaded member inserting Text from a relation parameter, Text's unit sealed (shared) or not (separated)",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/load/stage.ts",
					original: '\t\t\tif (r.cut !== "separated") {\n',
					replacement: '\t\t\tif (r.cut === "separated" && r.cut !== "separated") {\n',
					why: "A relation parameter's key arm into a relation no cut separates is recorded, crediting a refusal of a key two documents of one apply state to the least of them, the wrong document; the shared login compiles where it must be refused."
				}
			]
		}
	)
