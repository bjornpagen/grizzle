/**
 * A variant's apply as one PL/pgSQL block (load/body.ts applyBlock) runs its parts in the order a flight ran them
 * (load/apply.ts): over every box of parts (a cut or none, guards, strata, refills and checks, each none, one or two, at
 * least one write),
 *
 * - **the head** PERFORMs the admission, then the borrow, sets the end `input` and no refusal, reads the cut's document
 *   where there is a cut and ends `cut` where it answers one, then loops over every guard's refusals;
 * - **the guarded writes** raise the refusal state first where a guard gathered any, then run every stratum in order,
 *   each refill's removal, addition and then its measure, then loop over every check's refusals and raise where any is
 *   gathered;
 * - **the handler**, once the writes are rolled back, drops the stages' rows from the least refused document on, runs
 *   exactly the writes again, no measure and no check, and ends `refused`.
 *
 * And over an installation's compile (test/support/compiled-served.ts compiledInstallation) of a load writing a unit's
 * books and their editions, under a mutable unit (a cut) or a sealed one, every apply function the installation creates
 * passes the SQL audit (test/support/oracle/verify/sql.ts), its every alias and output column a generated r<n> or c<n>.
 *
 * Oracle: load/apply.ts's orders (opening, writing, prefix), the flight the block replaces (BULK-SET LANDING 2, G's
 * placement and C's terms).
 */
import { assert, defined } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen, int, oneOf } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Record as Rec, String as Str } from "effect"
import { builtLogin } from "#adapter/served/login.ts"
import { sqlstates } from "#compiler/core/sqlstate.ts"
import { firstCodebook } from "#compiler/ir/codes.ts"
import { type ApplyParts, applyBlock } from "#compiler/load/body.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { changeSetOver } from "#compiler/write/changeset/value.ts"
import { workload as workloadValue } from "#compiler/program/workload/value.ts"
import { int4 } from "#compiler/public/fields.ts"
import { contained, login, on, relation, role, schema, unit, wholeEntriesOf, wholeWritesOf } from "#compiler/public/schema.ts"
import { loaded, workload } from "#compiler/public/workload.ts"
import { rostersOf } from "#compiler/schema/own.ts"
import type { Delete, Expr, Insert, OperandSelect, PlStatement, Select } from "#compiler/sql/ast.ts"
import { col, objectName, operandSelect, provedCore, select, table, targetAs, types } from "#compiler/sql/build.ts"
import { succeeded } from "#test/support/assert.ts"
import { compiledInstallation } from "#test/support/compiled-served.ts"
import { shelfAt } from "#test/pg/load/shelf.fixtures.ts"
import { checkedStatements } from "#test/support/oracle/verify/index.ts"
import { buildWSchema, resolveSchema, schemaSketchGen, type WSchema } from "#test/support/oracle/write/schema.ts"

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
const read = (name: string): Select =>
	select(provedCore("keyed", [targetAs(col("r", "document"), "document")], [table("app", name, "r")], []))

const named = (kind: string, count: number): ReadonlyArray<string> =>
	Arr.take(
		Arr.makeBy(2, (i) => `${kind}${i}`),
		count
	)

const partsOf = (n: Box): ApplyParts => ({
	admit: { kind: "plVar", name: "admission" },
	borrow: { kind: "plVar", name: "borrow" },
	documents: { kind: "plVar", name: "documents" },
	cut: n.cut === 0 ? { kind: "none" } : { kind: "query", query: read("cut") },
	guards: Arr.map(named("guard", n.guards), (g) => ({ answers: "native", query: read(g) })),
	strata: Arr.map(named("stratum", n.strata), write),
	refills: Arr.map(named("refill", n.refills), (r) => ({
		statements: [insertOf(`${r}removal`), insertOf(`${r}addition`)] as const,
		measure: [{ kind: "raise", message: `${r}measure`, using: [] }]
	})),
	checks: Arr.map(named("check", n.checks), (c) => ({ answers: "law", query: read(c) })),
	truncate: (from: Expr) => ({ ...write("truncate"), where: [from] })
})

/** An insert into the table `name` of one row of `document`, a write named by its table. */
const insertOf = (name: string): Insert => ({
	kind: "insert",
	with: { kind: "none" },
	table: objectName("app", name),
	alias: { kind: "table" },
	columns: ["document"],
	source: { kind: "values", rows: [[col("v", "document")]] },
	onConflict: { kind: "none" },
	returning: []
})

/** The tables of every FROM a query reads, by name, in order. */
const tablesOf = (query: OperandSelect): ReadonlyArray<string> =>
	query.body.kind === "core"
		? Arr.flatMap(query.body.from, (f) =>
				f.kind === "table" ? [f.table.name] : f.kind === "derived" ? tablesOf(f.query) : []
			)
		: query.body.kind === "setOp"
			? Arr.flatMap(query.body.arms, (arm) => tablesOf(operandSelect(arm)))
			: []

/** Each statement of `statements` as a name (`nameOf`). */
const namesOf = (statements: ReadonlyArray<PlStatement>): ReadonlyArray<string> => Arr.map(statements, (s) => nameOf(s))

/** A statement as a name: what it writes, reads or sets. */
const nameOf = (s: PlStatement): string => {
	switch (s.kind) {
		case "perform": {
			const [performed] = s.query.targets
			return `perform ${performed.expr.kind === "plVar" ? performed.expr.name : "?"}`
		}
		case "assign":
			return s.value.kind === "cast" && s.value.expr.kind === "literal" && s.value.expr.value.kind === "text"
				? `${s.target}:=${s.value.expr.value.value}`
				: `${s.target}:=?`
		case "into":
			return `into ${Arr.join(s.into, ",")} ${s.statement.kind === "select" ? Arr.join(tablesOf(s.statement), ",") : ""}`
		case "modify":
			return s.statement.table.name
		case "raise":
			return s.message
		case "if":
			return `if ${Arr.join(Arr.map(s.branches[0].body, nameOf), ";")}`
		case "guarded":
			return `guarded`
		case "forQuery":
			return `for ${Arr.join(tablesOf(s.query), ",")}`
		case "deleteEach":
		case "forRange":
		case "whenFound":
		case "wholeReads":
		case "case":
		case "return":
		case "createSessionTable":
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
					...Arr.flatMap(named("refill", n.refills), (r) => [
						`${r}removal`,
						`${r}addition`,
						...(measured ? [`${r}measure`] : [])
					])
				]
				const raised = "if refused"
				assert.deepEqual(
					namesOf(block.body),
					[
						"perform admission",
						"perform borrow",
						"__end:=input",
						"__at:=?",
						"__refusals:=[]",
						...(n.cut > 0 ? ["into __cut cut", "if __at:=?;__end:=cut"] : []),
						...Arr.map(named("guard", n.guards), (g) => `for ${g}`),
						"guarded"
					],
					"the head"
				)
				assert.deepEqual(
					namesOf(guard.body),
					[
						...(n.guards > 0 ? [raised] : []),
						...writes(true),
						...(n.checks > 0 ? [...Arr.map(named("check", n.checks), (k) => `for ${k}`), raised] : [])
					],
					"the guarded writes"
				)
				assert.deepEqual(
					namesOf(guard.handler),
					["truncate", ...writes(false), "__end:=refused"],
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

const auditSituations = ["a mutable unit", "a sealed unit", "Shelf", "a drawn schema"] as const
type AuditSituation = (typeof auditSituations)[number]

/** A login whose installation's apply the audit reads: a fixed unit's, Shelf's, or a drawn schema's. */
type AuditCase =
	| { readonly kind: "a mutable unit" | "a sealed unit" }
	| { readonly kind: "Shelf" }
	| { readonly kind: "a drawn schema"; readonly schema: WSchema }

/** The login of one loaded member writing books and their editions under a unit of `kind`'s. */
const unitLoginOf = (kind: "a mutable unit" | "a sealed unit") => {
	const Book = relation("Book", { book: int4, title: int4 }, ["book"])
	const Edition = relation("Edition", { book: int4, n: int4 }, ["book", "n"])
	const units = { book: int4 }
	const base = schema(
		`apply_audit_${kind === "a mutable unit" ? "mutable" : "sealed"}`,
		[Book, Edition],
		[
			kind === "a mutable unit" ? unit("Books", units) : unit.sealed("Books", units),
			contained(on(Edition, "book"), on(Book, "book"))
		]
	)
	const loader = role(
		base,
		"loader",
		{ Book, Edition },
		{ writes: { Book: "insert", Edition: "insert" }, contexts: [], scope: {} }
	)
	return login(base, "server", [loader], {
		connections: 1000,
		sla: { millis: 600_000 },
		workload: [workload(loader, { load: loaded(ChangeSet.empty(loader).insertAll({ Book: [], Edition: [] })) })]
	})
}

/** A drawn schema's login, its full role loading every relation it holds (test/pg/load/plans.fixtures.ts drawnLoadInstall). */
const drawnLoginOf = (drawnSchema: WSchema) => {
	const built = buildWSchema(drawnSchema, "Wl")
	const value = built.rename("apply_audit_drawn")
	const writer = role(value, "writer", wholeEntriesOf(value), { writes: wholeWritesOf(value), contexts: [], scope: {} })
	const load = changeSetOver.empty(value).insertAll(Rec.map(built.relations, () => []))
	return login(value, "server", [writer], {
		connections: 1000,
		sla: { millis: 600_000 },
		workload: [workloadValue(writer, { load: loaded(load) })]
	})
}

const loginOfCase = (drawnCase: AuditCase) => {
	switch (drawnCase.kind) {
		case "a mutable unit":
		case "a sealed unit":
			return unitLoginOf(drawnCase.kind)
		case "Shelf":
			return shelfAt("apply_audit_shelf").login
		case "a drawn schema":
			return drawnLoginOf(drawnCase.schema)
	}
}

const auditCaseGen: Gen<AuditCase> = oneOf<AuditCase>([
	(source) => ({ kind: source.draw(element(["a mutable unit", "a sealed unit"] as const)) }),
	() => ({ kind: "Shelf" }),
	(source) => ({ kind: "a drawn schema", schema: source.draw(resolveSchema(source.draw(schemaSketchGen))) })
])

export const everyApplyFunctionPassesTheSqlAudit = property.explore(auditCaseGen, {
	needs: {},
	situations: auditSituations satisfies ReadonlyArray<Reached<AuditSituation>>,
	check: (_, c: Case<AuditSituation>) => (drawnCase) =>
		Effect.sync(() => {
			c.note(drawnCase.kind)
			const built = defined(builtLogin(loginOfCase(drawnCase)), "a login built by login(...)")
			const owned = succeeded(built.base.content.owned(), "the login's base")
			const { installation } = Effect.runSync(compiledInstallation(built, owned, firstCodebook(rostersOf(owned))))
			const applies = Arr.filter(
				installation.statements,
				(s) => s.kind === "createFunction" && Str.includes("load_")(s.name.name)
			)
			assert.ok(applies.length > 0, "the installation creates the load's open and apply")
			checkedStatements(applies, "load function")
		}),
	oracle: { kind: "specification", name: "test/support/oracle/verify/sql.ts: every statement of a load's open and apply passes the audit" },
	kept: [],
	kills: [
		{
			file: "packages/engine/src/load/compile.ts",
			original: "generatedNames(carriersReadIn(carriers, statement))",
			replacement: "carriersReadIn(carriers, statement)",
			why: "A load statement's names left as the modules that built it named them (the stage's key set, the checks' refusal layout, the strata's RETURNING): the audit refuses every nested name no generator gave, the shape the structural audit refused on L2-int."
		},
		{
			file: "packages/engine/src/load/names.ts",
			original: "\tconst statement = apartStatement(stated)\n",
			replacement: "\tconst statement = stated\n",
			why: "Names renamed by their text over a statement whose aliases repeat: Shelf's checks read load_i as a query in one place and a stored table in another, and the renaming cannot tell which a reference reads (the ICE every Shelf install met on L2-int)."
		}
	]
})
