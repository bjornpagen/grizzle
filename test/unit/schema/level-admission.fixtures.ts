/** What test/unit/schema/level-admission.test.ts reads: its witness compositions, each the schema it builds. */

import { element, finite, type FiniteSpace } from "@bjornpagen/testing/gen"
import { queryOver, varsOver } from "#compiler/query/build/query.ts"
import type { RuleValue } from "#compiler/query/build/rule.ts"
import { derivedBuilder, relationBuilder as relation } from "#compiler/schema/relation.ts"
import { fragmentBuilder, schemaBuilder as schema } from "#compiler/schema/schema.ts"
import { unitBuilder } from "#compiler/schema/statements.ts"
import type { AnySchema } from "#compiler/types/schema/schema.ts"
import type { Statement } from "#compiler/types/schema/statements.ts"
import { Id } from "#test/support/ids.ts"

/** Each composition the property builds, one a situation. */
export const compositions = [
	"a unit at an extension over a lower fragment's relation",
	"a fragment at an extension whose statement decides a lower fragment's relation",
	"a fragment listed twice in one level",
	"a fragment of the base listed again by an extension",
	"a foreign derived definition after an alike one",
	"a foreign derived definition before an alike one",
	"a root's bases",
	"an extension's bases"
] as const

export type Composition = (typeof compositions)[number]

export const compositionGen: FiniteSpace<Composition> = finite((source) =>
	source.draw(element(compositions))
)

/** Task, keyed by its id, which the unit Entity holds. */
const Task = relation("Task", { id: Id }, ["id"], [])

/** The unit of an id: it decides how every relation keyed by an id is written, each of which borrows it. */
const entity = unitBuilder("Entity", { id: Id }, false, "keyed", [])

/** A library's fragment of Task alone, stating nothing over it. */
const tasks = fragmentBuilder([Task], [], [])

/** A fragment of Task stating the unit over it, which decides how Task is written. */
const unitTasks = fragmentBuilder([Task], [entity], [])

/** Another library's build of that fragment: one content, so one fragment. */
const unitTasksAgain = fragmentBuilder([Task], [entity], [])

/** Note, keyed by its id, a relation no fragment holds. */
const Note = relation("Note", { id: Id }, ["id"], [])

/** The statements of the fragment two compositions list twice, its unit. */
export const listedTwice: ReadonlyArray<Statement> = unitTasks.statements

/** The ids of Task as a query over `over`. */
const taskIds = (over: unknown) =>
	queryOver(over).rule((r: RuleValue) => {
		const { id } = varsOver(Task, "task")
		return r.match(Task, { id }).find({ id })
	})

/** The schema a composition builds, as a thunk its test runs: each refused composition throws at its build. */
export const composed = (c: Composition): (() => AnySchema) => {
	switch (c) {
		case "a unit at an extension over a lower fragment's relation":
			return () => schema.extend([schema("Base", [tasks], [], [])], "App", [], [entity], [])
		case "a fragment at an extension whose statement decides a lower fragment's relation":
			return () => schema.extend([schema("Base", [tasks], [], [])], "App", [unitTasks], [], [])
		case "a fragment listed twice in one level":
			return () => schema("App", [unitTasks, Note, unitTasksAgain], [], [])
		case "a fragment of the base listed again by an extension":
			return () => schema.extend([schema("Base", [unitTasks], [], [])], "App", [unitTasks], [], [])
		case "a foreign derived definition after an alike one":
		case "a foreign derived definition before an alike one":
			return () => {
				const base = schema("Base", [Task], [], [])
				const other = schema.extend([base], "Other", [Note], [], [])
				const alike = derivedBuilder("Ids", taskIds(base), [])
				const foreign = derivedBuilder("Ids", taskIds(other), [])
				return schema.extend(
					[base],
					"App",
					c === "a foreign derived definition after an alike one"
						? [alike, foreign]
						: [foreign, alike],
					[],
					[]
				)
			}
		case "a root's bases":
			return () => schema("App", [Task], [], [])
		case "an extension's bases":
			return () => schema.extend([schema("Base", [Task], [], [])], "App", [Note], [], [])
	}
}
