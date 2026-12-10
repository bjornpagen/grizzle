import { pipe, String as Str } from "effect"
import { type Codebook } from "#compiler/ir/codes.ts"
import type { ChangeSetDesc } from "#compiler/ir/desc.ts"
import { int8 } from "#compiler/public/fields.ts"
import { contained, key, mutable, on, relation, schema, unit } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { queryOver as query, varsOver as v } from "#compiler/query/build/query.ts"
import type { RuleValue } from "#compiler/query/build/rule.ts"
import {
	changeSetOver as ChangeSet,
	type ChangeSetValue,
	changeSetDesc,
	type ParsedChangeSet,
	parseChangeSet
} from "#compiler/write/changeset/value.ts"

import { param } from "#compiler/public/query.ts"
import { compileChangeSet, type WriteFrontend } from "#compiler/write/frontend/compile.ts"
import { succeeded } from "#test/support/assert.ts"
import {
	type FixtureSchema,
	frontendOptions,
	testArtifacts,
	testCompile
} from "#test/support/compile.ts"
import { AutomaticTask, ManualTask, Task, Work } from "#test/support/fixtures/api/work.ts"
import { Id, type IdValue, toId } from "#test/support/ids.ts"
import { checking } from "#test/support/policy.ts"

/** Schemas and ChangeSets for the write front end tests, over the real builders: the worked
 * example, plus small schemas that exercise serial fields, candidate keys,
 * mutable relations, pure sets and foreign keys. */
export const cs = (schemaValue: unknown): ChangeSetValue => ChangeSet.empty(schemaValue)

export const descOf = (value: unknown): ChangeSetDesc => {
	const desc = changeSetDesc(value)
	if (desc === undefined) {
		throw new Error("not a ChangeSet value")
	}
	return desc
}

/** A ChangeSet value as db.apply parses it. */
export const parsedOf = (value: unknown): ParsedChangeSet => {
	const parsed = parseChangeSet(value)
	if (parsed === undefined) {
		throw new Error("not a ChangeSet value")
	}
	return parsed
}

/** The codes a fresh installation of `schemaValue` holds: what its codecs encode a closed id or a set under. */
export const codesOf = (schemaValue: FixtureSchema): Codebook =>
	succeeded(testArtifacts(schemaValue, testCompile)).names.codes

export const compiled = (schemaValue: FixtureSchema, value: unknown): WriteFrontend =>
	succeeded(compileChangeSet(checking(schemaValue), descOf(value), frontendOptions(schemaValue)))

export const uuidOf = (n: number): IdValue =>
	toId(`00000000-0000-4000-8000-${pipe(n.toString(16), Str.padStart(12, "0"))}`)

/** The worked example's arm switch, described. */
export const switchToManual = (): ChangeSetValue =>
	cs(Work)
		.put(
			Task,
			query(Work).rule((r: RuleValue) => {
				const { account } = v(Task, "task")
				return r
					.match(Task, { id: param("task", Task.fields.id), account, kind: "Automatic" })
					.find({ id: param("task", Task.fields.id), account, kind: "Manual" })
			})
		)
		.delete(
			AutomaticTask,
			query(Work).rule((r: RuleValue) => {
				const { budget } = v(AutomaticTask, "automaticTask")
				return r
					.match(AutomaticTask, { task: param("task", AutomaticTask.fields.task), budget })
					.find({ task: param("task", AutomaticTask.fields.task), budget })
			})
		)
		.insert(
			ManualTask,
			query(Work).rule((r: RuleValue) =>
				r.match(Task, { id: param("task", Task.fields.id), kind: "Automatic" }).find({
					task: param("task", ManualTask.fields.task),
					operator: param("operator", ManualTask.fields.operator)
				})
			)
		)

const label = str.regex("^[a-z]{1,8}$")

/** A ledger with a numbered key, a field outside the key, a candidate key, a mutable relation, a pure set and a foreign
 * key: Entry references Book; Status, Counter and Tag mutable, each inside the unit its key leads with. */
const Book = relation("Book", { id: Id, title: label }, ["id"])
export const BookEntry = relation("Entry", { id: Id, book: Id, code: label, amount: int8 }, ["id"])
const Ticket = relation("Ticket", { id: int8, note: label }, ["id"])
const Counter = relation("Counter", { name: label, value: int8 }, ["name"])
const Status = relation("Status", { id: Id, state: label }, ["id"])
const Tag = relation("Tag", { owner: Id, tag: label }, ["owner", "tag"])
export const LedgerSchema = schema(
	"Ledger",
	[Book, BookEntry, Ticket, Counter, Status, Tag],
	[
		key(on(BookEntry, "code")),
		contained(on(BookEntry, "book"), on(Book, "id")),
		unit("Row", { id: Id }, "keyed"),
		unit("Counters", { name: label }, "keyed"),
		unit("Owned", { owner: Id }, "keyed"),
		mutable(Status),
		mutable(Counter),
		mutable(Tag)
	]
)
