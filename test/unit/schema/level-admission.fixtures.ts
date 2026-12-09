/** What test/unit/schema/level-admission.test.ts reads: its witness compositions, each the schema it builds. */

import { element, finite, type FiniteSpace } from "@bjornpagen/testing/gen"
import { relationBuilder as relation } from "#compiler/schema/relation.ts"
import { fragmentBuilder, schemaBuilder as schema } from "#compiler/schema/schema.ts"
import { unitBuilder } from "#compiler/schema/statements.ts"
import type { AnySchema } from "#compiler/types/schema/schema.ts"
import { Id } from "#test/support/ids.ts"

/** Each composition the property builds, one a situation. */
export const compositions = [
	"a unit at an extension over a lower fragment's relation",
	"a fragment at an extension whose statement decides a lower fragment's relation"
] as const

export type Composition = (typeof compositions)[number]

export const compositionGen: FiniteSpace<Composition> = finite((source) =>
	source.draw(element(compositions))
)

/** Task, keyed by its id, which the unit Entity holds. */
const Task = relation("Task", { id: Id }, ["id"], [])

/** The unit of an id: it decides how every relation keyed by an id is written, each of which borrows it. */
const entity = unitBuilder("Entity", { id: Id }, [])

/** A library's fragment of Task alone, stating nothing over it. */
const tasks = fragmentBuilder([Task], [], [])

/** A fragment of Task stating the unit over it, which decides how Task is written. */
const unitTasks = fragmentBuilder([Task], [entity], [])

/** The schema a composition builds, as a thunk its test runs: each refused composition throws at its build. */
export const composed = (c: Composition): (() => AnySchema) => {
	switch (c) {
		case "a unit at an extension over a lower fragment's relation":
			return () => schema.extend([schema("Base", [tasks], [], [])], "App", [], [entity], [])
		case "a fragment at an extension whose statement decides a lower fragment's relation":
			return () => schema.extend([schema("Base", [tasks], [], [])], "App", [unitTasks], [], [])
	}
}
