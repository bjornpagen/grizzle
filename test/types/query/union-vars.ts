import { defined } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, Record as Rec } from "effect"
import { once } from "#compiler/core/lazy.ts"
import { closedId, int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { closed, contained, key, on, relation, schema } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { varsOver } from "#compiler/query/build/query.ts"
import { preludeAt, preludeFrom, preludeModule } from "#test/support/prelude.ts"
import { batchOwned, caseOwned, type Entry, type Program } from "#test/support/types/batch/batch.ts"

/**
 * The union-vars program: v over a relation, over a union of two headings and over a take of that union, each field
 * destructured from it. The schema is test/pg/oracle/union-take.fixtures.ts's: tasks of a roster's kinds, an open task
 * delivered with its title and a done task with its memo's text, discriminated by kind, so `id` and `kind` are fields
 * of both arms and `title` and `text` of one each.
 *
 * The oracle is a second implementation, the builder's own: each source built at run time as the program writes it, and
 * a field's destructuring typechecks exactly where the builder mints a variable for it (query/build/query.ts varsOver,
 * the fields every arm delivers), and stands under the directive the type-test batch disarms otherwise.
 */

/** A source v reads: the relation Task, the union of an open task's arm and a done task's, or a take over the union. */
type SourceName = "Task" | "activity" | "first"

/** A cell of the box: a source and a field of one of its arms. */
interface VarCell {
	readonly source: SourceName
	readonly field: "id" | "kind" | "title" | "text"
}

/** The cells of unionVarsBox, minted as a dictionary in its door (test/types/query/union-vars.dictionary.ts). */
export const unionVarsBoxItems: Arr.NonEmptyReadonlyArray<VarCell> = [
	{ source: "Task", field: "id" },
	{ source: "Task", field: "kind" },
	{ source: "Task", field: "title" },
	{ source: "activity", field: "id" },
	{ source: "activity", field: "kind" },
	{ source: "activity", field: "title" },
	{ source: "activity", field: "text" },
	{ source: "first", field: "id" },
	{ source: "first", field: "kind" },
	{ source: "first", field: "title" },
	{ source: "first", field: "text" }
]

/** The schema and the queries the program declares, as its header writes them. */
const unionVarsHeader = (): ReadonlyArray<string> => [
	'export const Kind = closed.unordered("Kind", ["Open", "Done"])',
	'export const Text = str.regex("^[a-z]{1,16}$")',
	'export const Task = relation("Task", { id: int4, kind: closedId(Kind), title: Text }, ["id"])',
	'export const Memo = relation("Memo", { task: int4, text: Text }, ["task"])',
	'export const Unions = schema("Unions", [Kind, Task, Memo], [contained(on(Memo, "task"), on(Task, "id")), key(on(Memo, "task"))])',
	"export const activity = query(Unions)",
	"\t.rule((r) => {",
	'\t\tconst { id, title } = v(Task, "task")',
	'\t\treturn r.match(Task, { id, kind: "Open", title }).find({ id, kind: Kind.handle("Open"), title })',
	"\t})",
	"\t.rule((r) => {",
	'\t\tconst { id } = v(Task, "task")',
	'\t\tconst { text } = v(Memo, "memo")',
	'\t\treturn r.match(Task, { id, kind: "Done" }).match(Memo, { task: id, text }).find({ id, kind: Kind.handle("Done"), text })',
	"\t})",
	'export const first = activity.orderBy(["id", "asc"]).take(2)',
	""
]

/**
 * The fields the builder mints a variable for over each source, by source, as the header writes them: each source's
 * variables read inside a rule's callback, whose schema types them (query/build/query.ts varsOver), built where a cell
 * first asks, never as this module loads.
 */
const mintedBy = once((): Readonly<Record<SourceName, ReadonlySet<string>>> => {
	const Kind = closed.unordered("Kind", ["Open", "Done"])
	const Text = str.regex("^[a-z]{1,16}$")
	const Task = relation("Task", { id: int4, kind: closedId(Kind), title: Text }, ["id"])
	const Memo = relation("Memo", { task: int4, text: Text }, ["task"])
	const Unions = schema(
		"Unions",
		[Kind, Task, Memo],
		[contained(on(Memo, "task"), on(Task, "id")), key(on(Memo, "task"))]
	)
	const activity = query(Unions)
		.rule((r) => {
			const { id, title } = v(Task, "task")
			return r
				.match(Task, { id, kind: "Open", title })
				.find({ id, kind: Kind.handle("Open"), title })
		})
		.rule((r) => {
			const { id } = v(Task, "task")
			const { text } = v(Memo, "memo")
			return r
				.match(Task, { id, kind: "Done" })
				.match(Memo, { task: id, text })
				.find({ id, kind: Kind.handle("Done"), text })
		})
	const sources: Readonly<Record<SourceName, unknown>> = {
		Task,
		activity,
		first: activity.orderBy(["id", "asc"]).take(2)
	}
	const reads: Array<Readonly<Record<SourceName, ReadonlySet<string>>>> = []
	query(Unions).rule((r) => {
		reads.push(Rec.map(sources, (source, name) => new Set(Rec.keys(varsOver(source, name)))))
		const { id } = v(Task, "row")
		return r.match(Task, { id }).find({ id })
	})
	return defined(reads[0], "the rule's callback read every source")
})

/** Whether the builder mints a variable for the cell's field over its source: the oracle. */
const minted = (c: VarCell): boolean => mintedBy()[c.source].has(c.field)

/** A cell's lines: the field destructured from v over its source, under the directive where the builder mints none. */
const cellLines = (c: VarCell, at: number): ReadonlyArray<string> => [
	`// ${c.source}: ${c.field}`,
	`export const field${at} = () => {`,
	...(minted(c)
		? []
		: [
				`\t// @ts-expect-error -- refused: ${c.field} is delivered by only some arm of ${c.source}, so v mints no variable for it`
			]),
	`\tconst { ${c.field}: x } = v(${c.source}, "s")`,
	"\treturn x",
	"}",
	""
]

/** The program's prelude (test/support/programs/union-vars.ts). */
const prelude = await Effect.runPromise(preludeAt("test/support/programs/union-vars.ts"))

/** The program over a batch's cells, its imports read through its prelude as `entry` reaches it. */
export const unionVarsProgram = (
	cells: Arr.NonEmptyReadonlyArray<VarCell>,
	entry: Entry
): Program => [
	preludeModule(
		"index.ts",
		"// Generated by test/types/query/union-vars.ts: v over a relation, a union of two headings and a take over it.",
		preludeFrom(prelude, entry),
		[
			{ owner: batchOwned, lines: unionVarsHeader() },
			...Arr.map(cells, (c, at) => ({ owner: caseOwned(at), lines: cellLines(c, at) }))
		]
	)
]
