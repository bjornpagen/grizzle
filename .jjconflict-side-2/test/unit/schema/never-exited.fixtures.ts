/**
 * The never-exited box's schemas and writes (test/unit/schema/never-exited.test.ts).
 */
import { element, type Gen } from "@bjornpagen/testing/gen"
import { domain, drawn, int8, natural, range } from "#compiler/public/fields.ts"
import { param } from "#compiler/public/query.ts"
import {
	counted,
	empty,
	exited,
	fin,
	mutable,
	on,
	relation,
	schema,
	unit
} from "#compiler/public/schema.ts"
import { changeSetOver as ChangeSet } from "#compiler/write/changeset/value.ts"

const childKey = Symbol("Child")
const Child = domain(childKey, "Child", int8)

const Sitting = relation("Sitting", { child: Child, n: drawn(natural) }, ["child"])
const Sign = relation("Sign", { child: Child, at: int8, last: int8 }, ["child", "at"])
const Mark = relation("Mark", { child: Child, at: int8 }, ["child", "at"])
export const Note = relation("Note", { child: Child, at: int8 }, ["child", "at"])
export const Lease = relation("Lease", { child: Child, during: range(int8) }, ["child", "during"])

export const learner = unit("Learner", { child: Child }, "keyed")
const family = counted(on(Mark, "child"), fin(Sitting, "n"))

/** The schema that keeps Sign, and the one that does not. */
export const Kept = schema(
	"Kept",
	[Sitting, Sign, Mark],
	[
		learner,
		family,
		mutable(Sitting),
		mutable(Sign),
		mutable(Mark),
		empty("SignsKept", exited(Sign)),
		empty("MarksKept", exited(Mark))
	]
)
export const Open = schema(
	"Open",
	[Sitting, Sign, Mark],
	[learner, family, mutable(Sitting), mutable(Sign), mutable(Mark)]
)

export const writes = ["put", "delete", "deleteWhere", "ownerDelete"] as const
type Write = (typeof writes)[number]
const schemas = ["kept", "open"] as const

interface WriteCase {
	readonly schema: (typeof schemas)[number]
	readonly write: Write
}

/** A write of the box: its schema and its write, each drawn. */
export const caseGen: Gen<WriteCase> = (source) => ({
	schema: source.draw(element(schemas)),
	write: source.draw(element(writes))
})

/** A transition the schema door refuses: a closed relation's or a range-keyed one's. */
export const transitionGen: Gen<"closed" | "range"> = (source) =>
	source.draw(element(["closed", "range"] as const))

export type Situation = `${Write} ${"refused" | "compiled"}`

const sign = Object.freeze({ child: 1n, at: 2n, last: 3n })

/** The ChangeSet of a case's write over its schema. */
export const changeSetOf = (c: WriteCase) => {
	const over = c.schema === "kept" ? Kept : Open
	switch (c.write) {
		case "put":
			return ChangeSet.empty(over).put(Sign, [sign])
		case "delete":
			return ChangeSet.empty(over).delete(Sign, [sign])
		case "deleteWhere":
			return ChangeSet.empty(over).deleteWhere({ Sign: { child: param("child", Child) } })
		case "ownerDelete":
			return ChangeSet.empty(over).delete(Sitting, [{ child: 1n }])
	}
}

/** Whether the rule refuses a case's write: a write of the schema that keeps Sign that removes a row of Sign. */
export const refusedByRule = (c: WriteCase): boolean => c.schema === "kept" && c.write !== "put"
