import { nonEmpty } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, Record as Rec, String as Str } from "effect"
import { catchCompileError } from "#compiler/core/canonical.ts"
import type { Refused } from "#compiler/core/refusals.ts"
import { answeredMember } from "#compiler/program/workload/value.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { int8 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import {
	closed,
	derived,
	key,
	on,
	relation,
	role,
	schema,
	wholeEntriesOf
} from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { answered, clocked, paged } from "#compiler/public/workload.ts"
import { Id } from "#test/support/ids.ts"
import { preludeAt, preludeFrom, preludeModule } from "#test/support/prelude.ts"
import { batchOwned, caseOwned, type Entry, type Program } from "#test/support/types/batch/batch.ts"

/**
 * The answered-argument program: the box of every kind of value answered(read) may be handed, each a call the type
 * batch checks. The oracle is the run time: answered builds each value as a caller's would (program/workload/value.ts
 * answeredMember), and a call typechecks exactly when it admits the value: a read, a query, an ordered query, a paged
 * one, or a relation's key (a stored or closed relation, or a Key over one's whole fields); a ChangeSet, a clocked
 * program, an answered member, a derived relation, a schema, a role and a value that is none of these are refused,
 * under the one refusal answered's type names.
 */

/** The schema every cell's value is over: a relation, a closed relation, a candidate key and a derived relation. */
const Kind = closed.ordered("Kind", ["Automatic", "Manual"])
const Account = relation("Account", { id: Id, name: str.regex("^[a-z]{1,32}$"), at: int8 }, ["id"])
const byName = key(on(Account, "name"))
const Work = schema("Work", [Kind, Account], [byName])
const Names = derived(
	"Names",
	query(Work).rule((r) => {
		const { name } = v(Account, "account")
		return r.match(Account, { name }).find({ name })
	})
)
const Reports = schema.extend([Work], "Reports", [Names], [])
const Writer = role(Work, "writer", wholeEntriesOf(Work), { writes: {}, contexts: [], scope: {} })
const accounts = query(Work).rule((r) => {
	const { id, name } = v(Account, "account")
	return r.match(Account, { id, name }).find({ id, name })
})
const newest = accounts.orderBy(["id", "desc"])
const since = query(Work).rule((r) => {
	const { id } = v(Account, "account")
	return r.match(Account, { id, at: param("now", int8) }).find({ id })
})

/** Each value a cell hands answered: its spelling in the program, and the value the run time builds of it. */
const cells = {
	query: { text: "accounts", value: () => accounts },
	ordered: { text: "newest", value: () => newest },
	paged: { text: "paged(newest)", value: () => paged(newest) },
	relation: { text: "Account", value: () => Account },
	closed: { text: "Kind", value: () => Kind },
	candidateKey: { text: "byName", value: () => byName },
	derived: { text: "Reports.relations.Names", value: () => Reports.relations.Names },
	changeSet: {
		text: "ChangeSet.empty(Work).insert(Account, [])",
		value: () => ChangeSet.empty(Work).insert(Account, [])
	},
	clocked: {
		text: 'clocked(since, { now: "micros" })',
		value: () => clocked(since, { now: "micros" })
	},
	answered: { text: "answered(accounts)", value: () => answered(accounts) },
	schema: { text: "Work", value: () => Work },
	role: { text: "Writer", value: () => Writer },
	empty: { text: "{}", value: () => ({}) },
	number: { text: "1", value: () => 1 }
} as const

type Cell = keyof typeof cells

/** The cells of answeredBox, minted as a dictionary in its door (test/types/api/answered.dictionary.ts). */
export const answeredBoxItems: Arr.NonEmptyReadonlyArray<Cell> = nonEmpty(
	Rec.keys(cells),
	"a cell of the answered box"
)

/** The refusal answered's type states of a value the run time refuses. */
const refusal: Refused =
	"answered takes a read: a query, an ordered query, a paged one or a relation's key"

/**
 * The oracle's verdict on a cell: whether answered, at run time, admits its value, handed as a JavaScript caller hands
 * it (program/workload/value.ts answeredMember, what the public answered is).
 */
const admitted = (c: Cell): boolean => catchCompileError(() => answeredMember(cells[c].value())).ok

/** A cell's lines: its call, under the refusal where the run time refuses its value. */
const cellLines = (c: Cell, index: number): ReadonlyArray<string> => [
	`// ${c}`,
	`export const c${index} = answered(`,
	...(admitted(c) ? [] : [`\t// @ts-expect-error -- refusal: ${refusal}`]),
	`\t${cells[c].text}`,
	")",
	""
]

/** The program's prelude (test/support/programs/answered.ts). */
const prelude = await Effect.runPromise(preludeAt("test/support/programs/answered.ts"))

/** The schema and the reads every cell names, the batch's own. */
const header = `export const Kind = closed.ordered("Kind", ["Automatic", "Manual"])
export const Account = relation("Account", { id: Id, name: str.regex("^[a-z]{1,32}$"), at: int8 }, ["id"])
export const byName = key(on(Account, "name"))
export const Work = schema("Work", [Kind, Account], [byName])
export const Names = derived(
	"Names",
	query(Work).rule((r) => {
		const { name } = v(Account, "account")
		return r.match(Account, { name }).find({ name })
	})
)
export const Reports = schema.extend([Work], "Reports", [Names], [])
export const Writer = role(Work, "writer", wholeEntriesOf(Work), { writes: {}, contexts: [], scope: {} })
export const accounts = query(Work).rule((r) => {
	const { id, name } = v(Account, "account")
	return r.match(Account, { id, name }).find({ id, name })
})
export const newest = accounts.orderBy(["id", "desc"])
export const since = query(Work).rule((r) => {
	const { id } = v(Account, "account")
	return r.match(Account, { id, at: param("now", int8) }).find({ id })
})
`

/** The program over a batch's cells, its imports read through its prelude as `entry` reaches it. */
export const answeredProgram = (cells: Arr.NonEmptyReadonlyArray<Cell>, entry: Entry): Program => [
	preludeModule(
		"index.ts",
		"// Generated by test/types/api/answered.ts: every kind of value answered(read) is handed.",
		preludeFrom(prelude, entry),
		[
			{ owner: batchOwned, lines: Str.split(header, "\n") },
			...Arr.map(cells, (c, at) => ({ owner: caseOwned(at), lines: cellLines(c, at) }))
		]
	)
]
