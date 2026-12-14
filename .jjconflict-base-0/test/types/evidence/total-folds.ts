import * as Result from "@bjornpagen/grizzle-text/base/result"
import { defined } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, Option } from "effect"
import { catchCompileError } from "#compiler/core/canonical.ts"
import { licenses } from "#compiler/core/decoder.ts"
import { jsonText } from "#compiler/core/trusted.ts"
import { topoOrder } from "#compiler/ir/dag.ts"
import type { NodeOf } from "#compiler/ir/rel.ts"
import { queryOver, type QueryValue, varsOver } from "#compiler/query/build/query.ts"
import type { RuleValue } from "#compiler/query/build/rule.ts"
import { Deliver } from "#test/support/agreement/schema.ts"
import { compileTemplate, testCompile } from "#test/support/compile.ts"
import { messageOf } from "#test/support/message.ts"
import { preludeAt, preludeFrom, preludeModule } from "#test/support/prelude.ts"
import { batchOwned, caseOwned, type Entry, type Program } from "#test/support/types/batch/batch.ts"

/**
 * The total-fold delivery programs: an Account parent with a child folding its Task rows, stated "one" or "array". The
 * engine decides a fold total where it is an attachment's child, every aggregate with an identity (count, sum) and
 * every other head term the parent's or a constant (check/checker.ts #foldOver): one row at every parent, its identity
 * where the parent has none, so the one child is proved. The types decide it from the same facts, wherever the child
 * reads its parent: inline, as attach passes the parent's variables; through a function whose argument is written
 * TermOf, which holds no parent's origin. The oracle is the engine's compile of each cell's read.
 */

/** How the child reaches its parent: inline, or through a function over a TermOf. */
type Reach = "inline" | "declared"

/** The child's head: a count, a sum (each with an identity), a max (none), or a count beside the parent's account. */
type Head = "count" | "sum" | "max" | "keyedCount"

/** The delivery an attachment states. */
type Stated = "one" | "array"

/** A cell: how the child reaches its parent, its head and the delivery stated. */
interface TotalFoldCell {
	readonly reach: Reach
	readonly head: Head
	readonly stated: Stated
}

const reaches: Arr.NonEmptyReadonlyArray<Reach> = ["inline", "declared"]
const heads: Arr.NonEmptyReadonlyArray<Head> = ["count", "sum", "max", "keyedCount"]
const stateds: Arr.NonEmptyReadonlyArray<Stated> = ["one", "array"]

/** The cells of totalFoldsBox, minted as a dictionary in its door (total-folds.dictionary.ts). */
export const totalFoldsBoxItems: Arr.NonEmptyReadonlyArray<TotalFoldCell> = Arr.flatMap(
	reaches,
	(reach) =>
		Arr.flatMap(heads, (head) =>
			Arr.map(stateds, (stated): TotalFoldCell => ({ reach, head, stated }))
		)
)

const { Account, Task } = Deliver.relations

/** The parent: each account's id. */
const builtParent = (): QueryValue =>
	queryOver(Deliver).rule((r: RuleValue) => {
		const own = varsOver(Account, "own")
		return r.match(Account, { id: own["id"] }).find({ id: own["id"] })
	})

/**
 * The child over the parent's account `account`: Task's rows at it, each matched by its key, folded by
 * the cell's head, as the engine builds it through its JavaScript view.
 */
const builtChild = (c: TotalFoldCell, account: unknown): QueryValue =>
	queryOver(Deliver).rule((r: RuleValue) => {
		const t = varsOver(Task, "t")
		const matched = r.match(Task, { id: t["id"], account, score: t["score"] })
		switch (c.head) {
			case "count":
				return matched.find({ n: r.count() })
			case "sum":
				return matched.find({ n: r.sum(t["score"]) })
			case "max":
				return matched.find({ n: r.max(t["score"]) })
			case "keyedCount":
				return matched.find({ account, n: r.count() })
		}
	})

/**
 * Whether the engine proves a cell's stated delivery: the delivery its analysis computes for the attachment (the
 * analyzed DAG's Attach, logical/attach.ts) licenses the one stated, as the attachment agreement reads it
 * (test/support/agreement/attachments.ts claimRefusal).
 */
const admits = (c: TotalFoldCell): boolean => {
	const compiled = Result.flatMap(
		catchCompileError(() =>
			builtParent().attach(
				"tasks",
				(p: Readonly<Record<string, unknown>>) => builtChild(c, p["id"]),
				c.stated
			)
		),
		(q) => compileTemplate(q, undefined, testCompile)
	)
	if (!compiled.ok) {
		throw new Error(`the engine refuses a cell's read: ${messageOf(compiled.error)}`)
	}
	const attach = defined(
		Arr.findFirst(
			topoOrder(compiled.value.analyzed),
			(n): n is NodeOf<"Attach"> => n.kind === "Attach"
		).pipe(Option.getOrUndefined),
		"the analyzed read's attachment"
	)
	return licenses(attach.delivered, c.stated)
}

/** The account term a child's source reads, in the program: the parent's variable, or the function's argument. */
const accountText = (c: TotalFoldCell): string => {
	switch (c.reach) {
		case "inline":
			return "p.id"
		case "declared":
			return "account"
	}
}

/** The child's head, in the program. */
const headText = (c: TotalFoldCell): string => {
	switch (c.head) {
		case "count":
			return "{ n: r.count() }"
		case "sum":
			return "{ n: r.sum(t.score) }"
		case "max":
			return "{ n: r.max(t.score) }"
		case "keyedCount":
			return `{ account: ${accountText(c)}, n: r.count() }`
	}
}

/** The child's rule, in the program. */
const ruleText = (c: TotalFoldCell): string =>
	`query(Deliver).rule((r) => { const t = v(Task, "t"); return r.match(Task, { id: t.id, account: ${accountText(c)}, score: t.score }).find(${headText(c)}) })`

/** A cell's lines: its child (a function of its own where it is declared) and the attachment, refused where the engine refuses it. */
const cellLines = (c: TotalFoldCell, at: number): ReadonlyArray<string> => [
	`// ${c.head} reached ${c.reach}, stated ${c.stated}`,
	...(c.reach === "declared"
		? [
				`const child${at} = (account: TermOf<typeof Task.fields.account, unknown, InputOrigin>) => ${ruleText(c)}`
			]
		: []),
	`export const a${at} = query(Deliver).rule((r) => { const own = v(Account, "own"); return r.match(Account, { id: own.id }).find({ id: own.id }) }).attach(`,
	'\t"tasks",',
	...(admits(c)
		? []
		: [
				"\t// @ts-expect-error -- refusal: the one child needs a child the evidence proves exactly one per parent"
			]),
	c.reach === "declared" ? `\t(p) => child${at}(p.id),` : `\t(p) => ${ruleText(c)},`,
	`\t${jsonText(c.stated)}`,
	")",
	""
]

/** The program's prelude (test/support/programs/total-folds.ts). */
const prelude = await Effect.runPromise(preludeAt("test/support/programs/total-folds.ts"))

/** The program over a batch's cells, its imports read through its prelude as `entry` reaches it. */
export const totalFoldsProgram = (
	cells: Arr.NonEmptyReadonlyArray<TotalFoldCell>,
	entry: Entry
): Program => [
	preludeModule(
		"index.ts",
		"// Generated by test/types/evidence/total-folds.ts: a child folding an account's tasks, stated one or array.",
		preludeFrom(prelude, entry),
		[
			{ owner: batchOwned, lines: ["const { Account, Task } = Deliver.relations", ""] },
			...Arr.map(cells, (c, at) => ({ owner: caseOwned(at), lines: cellLines(c, at) }))
		]
	)
]
