/**
 * A variant's apply as one PL/pgSQL block (load/body.ts applyBlock) runs its parts in the order a flight ran them
 * (load/apply.ts): over every box of parts (a cut or none, guards, strata, refills and checks, each none, one or two, at
 * least one write),
 *
 * - **the head** PERFORMs the admission, then the borrow, sets the end `input` and no refusal, reads the cut's document
 *   where there is a cut and ends `cut` where it answers one, then gathers every guard's refusals in one statement;
 * - **the guarded writes** raise the refusal state first where a guard gathered any, then run every stratum in order,
 *   each refill's removal, addition and then its measure, then gather every check's refusals in one statement and raise
 *   where any is gathered;
 * - **the handler**, once the writes are rolled back, takes the least refused document and its refusals alone, drops
 *   the stages' rows from it, runs exactly the writes again, no measure and no check, and ends `refused`.
 *
 * Oracle: load/apply.ts's orders (opening, writing, prefix), the flight the block replaces (BULK-SET LANDING 2, G's
 * placement and C's terms).
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite, int } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { sqlstates } from "#compiler/core/sqlstate.ts"
import { type ApplyParts, applyBlock } from "#compiler/load/body.ts"
import type { Delete, Expr, OperandSelect, PlStatement } from "#compiler/sql/ast.ts"
import { col, core, lit, objectName, operandSelect, table, targetAs, types } from "#compiler/sql/build.ts"

interface Box {
	readonly cut: number
	readonly guards: number
	readonly strata: number
	readonly refills: number
	readonly checks: number
}

type Situation = "guarded" | "unguarded" | "cut" | "checked"

const situations = ["guarded", "unguarded", "cut", "checked"] as const satisfies ReadonlyArray<Reached<Situation>>

/** A write named `name`: a delete of the table of that name. */
const write = (name: string): Delete => ({
	kind: "delete",
	with: { kind: "none" },
	table: objectName("app", name),
	alias: "w",
	using: [],
	where: [],
	returning: []
})

/** A read named `name`: the table of that name's document. */
const read = (name: string): OperandSelect =>
	operandSelect(core([targetAs(col("r", "document"), "document")], [table("app", name, "r")], []))

const named = (kind: string, count: number): ReadonlyArray<string> =>
	Arr.take(
		Arr.makeBy(2, (i) => `${kind}${i}`),
		count
	)

const partsOf = (n: Box): ApplyParts => ({
	admit: core([targetAs(lit.int(1, types.integer), "admit")], [table("app", "admit", "a")], []),
	borrow: core([targetAs(lit.int(1, types.integer), "borrow")], [table("app", "borrow", "b")], []),
	documents: { kind: "plVar", name: "documents" },
	cut: n.cut === 0 ? { kind: "none" } : { kind: "query", query: read("cut") },
	guards: named("guard", n.guards).map((g) => ({ answers: "native", query: read(g) })),
	strata: named("stratum", n.strata).map(write),
	refills: named("refill", n.refills).map((r) => ({
		statements: [
			{ kind: "insert", ...insertOf(`${r}removal`) },
			{ kind: "insert", ...insertOf(`${r}addition`) }
		],
		measure: [{ kind: "raise", message: `${r}measure`, using: [] }]
	})),
	checks: named("check", n.checks).map((c) => ({ answers: "law", query: read(c) })),
	truncate: (from: Expr) => ({ ...write("truncate"), where: [from] })
})

/** An insert into the table `name` of nothing, a write named by its table. */
const insertOf = (name: string) => ({
	with: { kind: "none" } as const,
	table: objectName("app", name),
	alias: "i",
	columns: [],
	source: { kind: "defaultValues" } as const,
	onConflict: { kind: "none" } as const,
	returning: []
})

/** The tables of every FROM a query reads, by name, in order. */
const tablesOf = (query: OperandSelect): ReadonlyArray<string> =>
	query.body.kind === "core"
		? query.body.from.flatMap((f) =>
				f.kind === "table" ? [f.table.name] : f.kind === "derived" ? tablesOf(f.query) : []
			)
		: query.body.kind === "setOp"
			? query.body.arms.flatMap((arm) => tablesOf(operandSelect(arm)))
			: []

/** A statement as a name: what it writes, reads or sets. */
const nameOf = (s: PlStatement): string => {
	switch (s.kind) {
		case "perform":
			return `perform ${tablesOf(operandSelect(s.query)).join(",")}`
		case "assign":
			return s.value.kind === "cast" && s.value.expr.kind === "literal" && s.value.expr.value.kind === "text"
				? `${s.target}:=${s.value.expr.value.value}`
				: `${s.target}:=?`
		case "into":
			return `into ${s.into.join(",")} ${s.statement.kind === "select" ? tablesOf(s.statement).join(",") : ""}`
		case "modify":
			return s.statement.table.name
		case "raise":
			return s.message
		case "if":
			return `if ${s.branches[0].body.map(nameOf).join(";")}`
		case "guarded":
			return `guarded`
		case "deleteEach":
		case "forQuery":
		case "forRange":
		case "whenFound":
		case "wholeReads":
		case "case":
		case "return":
		case "setConstraints":
		case "returnQuery":
			return s.kind
	}
}

export const anApplyBlockRunsItsPartsInTheFlightsOrder = property.exhaust(
	finite((source) => ({
		cut: source.draw(int(0, 1)),
		guards: source.draw(int(0, 2)),
		strata: source.draw(int(0, 2)),
		refills: source.draw(int(source.draw(int(0, 0)), 2)),
		checks: source.draw(int(0, 2))
	})),
	{
		needs: {},
		situations,
		check: (_, c: Case<Situation>) => (n: Box) =>
			Effect.sync(() => {
				if (n.strata + n.refills === 0) {
					return
				}
				c.note(n.guards > 0 ? "guarded" : "unguarded")
				if (n.cut > 0) {
					c.note("cut")
				}
				if (n.checks > 0) {
					c.note("checked")
				}
				const block = applyBlock(partsOf(n), { end: types.text, refused: sqlstates.grizzleLoadRefused })
				const guard = block.body.at(-1)
				assert.ok(guard?.kind === "guarded", "the block ends in its guarded writes")
				assert.equal(guard.sqlstate, sqlstates.grizzleLoadRefused, "the guard traps the load's refusal state alone")
				const writes = (measured: boolean) => [
					...named("stratum", n.strata),
					...named("refill", n.refills).flatMap((r) => [
						`${r}removal`,
						`${r}addition`,
						...(measured ? [`${r}measure`] : [])
					])
				]
				const raised = "if refused"
				assert.deepEqual(
					block.body.map(nameOf),
					[
						"perform admit",
						"perform borrow",
						"__end:=input",
						"__at:=?",
						"__refusals:=[]",
						...(n.cut > 0 ? ["into __cut cut", "if __at:=?;__end:=cut"] : []),
						...(n.guards > 0 ? [`into __refusals ${named("guard", n.guards).join(",")}`] : []),
						"guarded"
					],
					"the head"
				)
				assert.deepEqual(
					guard.body.map(nameOf),
					[
						...(n.guards > 0 ? [raised] : []),
						...writes(true),
						...(n.checks > 0 ? [`into __refusals ${named("check", n.checks).join(",")}`, raised] : [])
					],
					"the guarded writes"
				)
				assert.deepEqual(
					guard.handler.map(nameOf),
					["into __at ", "into __refusals ", "truncate", ...writes(false), "__end:=refused"],
					"the handler"
				)
			}),
		oracle: { kind: "specification", name: "load/apply.ts's flight orders, which the block replaces (BULK-SET LANDING 2)" },
		box: "a cut or none; guards, strata, refills and checks, each none, one or two; at least one write",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/load/body.ts",
				original: "\t\t...(measured ? r.measure : [])",
				replacement: "\t\t...r.measure",
				why: "The prefix measured its refills again: a document already decided is decided twice, a recut raised after the refusal it answered."
			},
			{
				file: "packages/engine/src/load/body.ts",
				original: "\t\t...(isNonEmpty(parts.guards) ? [raisedOnRefusal(terms)] : []),",
				replacement: "",
				why: "A guard's refusal raised nothing: the apply writes a document its guards refused."
			},
			{
				file: "packages/engine/src/load/body.ts",
				original: "\t\t{ kind: \"modify\", statement: parts.truncate(variable(applyVariables.at)) },",
				replacement: "",
				why: "The handler wrote every document again, the refused one and those after it included."
			}
		]
	}
)
