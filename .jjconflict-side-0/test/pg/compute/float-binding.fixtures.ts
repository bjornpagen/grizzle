import { defined } from "@bjornpagen/testing/assert"
import {
	array,
	constant,
	element,
	type Gen,
	int,
	weighted,
	steeredAt
} from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, Option, Record as Rec } from "effect"
import {
	explainedOn,
	explainStatementWith,
	type PlanNode,
	planNodes
} from "#bench/harness/explain.ts"
import { statedFieldName } from "#compiler/core/field-name.ts"
import { identity } from "#compiler/core/identity.ts"
import type { CodeSlot } from "#compiler/core/slots.ts"
import { floatLiteral } from "#compiler/ir/carriers.ts"
import type { FieldDesc } from "#compiler/ir/desc.ts"
import type { TypedLiteral } from "#compiler/ir/expr.ts"
import { plainType } from "#compiler/scalar/native.ts"
import { printObjectName } from "#compiler/sql/print.ts"
import { filledSql } from "#test/support/compile.ts"
import type {
	AuthoredExprDesc as ExprDesc,
	HeadTermDesc,
	QueryDesc
} from "#test/support/fixtures/ir/desc.ts"
import { parsedSchemaName } from "#test/support/kernel/naming.ts"
import { scalarOfSpec, valueClasses } from "#test/support/oracle/gen/domain.ts"
import { canonicalFacts } from "#test/support/oracle/gen/facts.ts"
import { genParamDecls } from "#test/support/oracle/gen/query.ts"
import {
	closedIdType,
	type GenClosed,
	type GenSchema,
	schemaCodes,
	schemaDesc
} from "#test/support/oracle/gen/schema.ts"
import { oraclePlanUnder } from "#test/support/oracle/install/drafted.ts"
import { factStatements } from "#test/support/oracle/install/load.ts"
import { nonEmptyList } from "#test/support/oracle/pick.ts"
import {
	conservative,
	factSet,
	type LabelledCase,
	type Lowering,
	loweringInput,
	reference,
	type RunnerSide
} from "#test/support/oracle/runner.ts"
/** What the properties of float-binding.test.ts read: its terms, its ledger and the judgments of each lowering. */
import { inInstallation } from "#test/support/pg/compute/support.ts"
import { optimizedLowering } from "#test/support/pg/recursion/lowering/support.ts"
import { checkAuthored, checking, checkOptions } from "#test/support/policy.ts"
import type { RolledBack } from "#test/support/substrate/substrate.ts"
import * as D from "#test/support/unit/check/dsl.ts"

type Width = "float8" | "float4"

type Op = "add" | "sub" | "mul" | "div"

/** A float term: a column, a literal, an operation of one width, or a cast of the other width's term into this one. */
type Term =
	| { readonly tag: "column"; readonly width: Width; readonly pick: number }
	| { readonly tag: "literal"; readonly width: Width; readonly eighths: number }
	| {
			readonly tag: "op"
			readonly width: Width
			readonly op: Op
			readonly left: Term
			readonly right: Term
	  }
	| { readonly tag: "cast"; readonly width: Width; readonly arg: Term }

/** Where a statement evaluates the term for every row. */
type Position =
	| "delivered"
	| "summed"
	| "averaged"
	| "filtered"
	| "grouped"
	| "conditioned"
	| "looked up"

export type Feature =
	| `position:${Position}`
	| `width:${Width}`
	| "an operand that is an operation"
	| "a cast of an operation"
	| "a division"
	| "an operation of an operation of an operation, aggregated"

export const positions: Arr.NonEmptyReadonlyArray<Position> = [
	"delivered",
	"summed",
	"averaged",
	"filtered",
	"grouped",
	"conditioned",
	"looked up"
]

const columnsOf: { readonly [W in Width]: Arr.NonEmptyReadonlyArray<string> } = {
	float8: ["x", "y", "z"],
	float4: ["r", "s"]
}

const other: { readonly [W in Width]: Width } = { float8: "float4", float4: "float8" }

const fieldOf: { readonly [W in Width]: FieldDesc } = {
	float8: { kind: "pg", type: "float8" },
	float4: { kind: "pg", type: "float4" }
}

const ops: Arr.NonEmptyReadonlyArray<Op> = ["add", "sub", "mul", "div"]

const termGen = (width: Width, depth: number): Gen<Term> => {
	const leaf: Gen<Term> = weighted<Term>([
		[4, (source) => ({ tag: "column", width, pick: source.draw(int(0, 15)) })],
		[1, (source) => ({ tag: "literal", width, eighths: source.draw(int(1, 64)) })]
	])
	if (depth === 0) {
		return leaf
	}
	return weighted<Term>([
		[1, leaf],
		[
			3,
			(source) => ({
				tag: "op",
				width,
				op: source.draw(element(ops)),
				left: source.draw(termGen(width, depth - 1)),
				right: source.draw(termGen(width, depth - 1))
			})
		],
		[1, (source) => ({ tag: "cast", width, arg: source.draw(termGen(other[width], depth - 1)) })]
	])
}

/** A drawn case: its term, where it is read, and the two fact sets' rows. */
interface BindingCase {
	readonly term: Term
	readonly position: Position
	readonly edge: ReadonlyArray<Row>
	readonly moderate: ReadonlyArray<Row>
}

/** The roster an entry's grade is a handle of. */
const grades = ["low", "high"] as const
type Grade = (typeof grades)[number]

/** One entry: its group, its grade, and a value per float column, x y z double precision and r s real. */
interface Row {
	readonly grp: number
	readonly grade: Grade
	readonly values: { readonly [C in "x" | "y" | "z" | "r" | "s"]: TypedLiteral }
}

const float8 = plainType("float8")
const float4 = plainType("float4")

/** A float type's edge classes, specials among them, as accumulation draws them. */
const edgeOf = (width: Width): Gen<TypedLiteral> =>
	element(nonEmptyList(valueClasses(width === "float8" ? float8 : float4, true), "float classes"))

/** A moderate value: a dyadic fraction in [1/8, 1000], exact in either width. */
const moderateOf: Gen<TypedLiteral> = (source) => floatLiteral(source.draw(int(1, 8000)) / 8)

const rowGen =
	(value: (width: Width) => Gen<TypedLiteral>): Gen<Row> =>
	(source) => ({
		grp: source.draw(int(1, 3)),
		grade: source.draw(element(grades)),
		values: {
			x: source.draw(value("float8")),
			y: source.draw(value("float8")),
			z: source.draw(value("float8")),
			r: source.draw(value("float4")),
			s: source.draw(value("float4"))
		}
	})

const caseGen: Gen<BindingCase> = (source) => {
	const width = source.draw(element<Width>(["float8", "float4"]))
	return {
		term: source.draw(termGen(width, 3)),
		position: source.draw(element(positions)),
		edge: source.draw(array(rowGen(edgeOf), { min: 1, max: 24 })),
		moderate: source.draw(
			array(
				rowGen(() => moderateOf),
				{ min: 1, max: 24 }
			)
		)
	}
}

/**
 * The grade roster, whose closed relation GradePayload gives each grade a text label: a payload PostgreSQL reads as a
 * dictionary, indexed by the key's code.
 */
const grade: GenClosed = {
	name: "Grade",
	handles: grades,
	codes: Arr.map(grades, (handle): CodeSlot => ({ kind: "live", handle })),
	payload: [{ name: statedFieldName("label"), type: scalarOfSpec({ carrier: "text" }) }],
	rows: [
		[
			{ kind: "handle", handle: "low" },
			{ kind: "text", value: "lo" }
		],
		[
			{ kind: "handle", handle: "high" },
			{ kind: "text", value: "hi" }
		]
	]
}

const ledger: GenSchema = {
	name: "Ledger",
	relations: [
		{
			name: "Entry",
			columns: [
				{ name: statedFieldName("id"), type: plainType("int8") },
				{ name: statedFieldName("grp"), type: plainType("int4") },
				{ name: statedFieldName("x"), type: float8 },
				{ name: statedFieldName("y"), type: float8 },
				{ name: statedFieldName("z"), type: float8 },
				{ name: statedFieldName("r"), type: float4 },
				{ name: statedFieldName("s"), type: float4 },
				{ name: statedFieldName("g"), type: closedIdType(grade) }
			],
			primaryKey: [statedFieldName("id")],
			keys: [],
			mutable: false
		}
	],
	closed: [grade],
	containments: []
}

const entry = (field: string): ExprDesc => D.ref("Entry", field)

export const exprOf = (t: Term): ExprDesc => {
	switch (t.tag) {
		case "column": {
			const columns = columnsOf[t.width]
			return entry(defined(columns[t.pick % columns.length], "a column of the width"))
		}
		case "literal":
			return D.typedLit(t.eighths / 8, fieldOf[t.width])
		case "op":
			return D.compute(t.op, exprOf(t.left), exprOf(t.right))
		case "cast":
			return D.cast(exprOf(t.arg), fieldOf[t.width])
	}
}

/** How many operations deep a term's chain of operations runs, each an operand of the one above it. */
const opChain = (t: Term): number =>
	t.tag === "op" ? 1 + Math.max(opChain(t.left), opChain(t.right)) : 0

/** What a term exercises. */
export const featuresOf = (c: BindingCase): ReadonlyArray<Feature> => {
	const out = new Set<Feature>([`position:${c.position}`, `width:${c.term.width}`])
	const walk = (t: Term): void => {
		switch (t.tag) {
			case "column":
			case "literal":
				return
			case "op":
				if (t.op === "div") {
					out.add("a division")
				}
				if (t.left.tag === "op" || t.right.tag === "op") {
					out.add("an operand that is an operation")
				}
				walk(t.left)
				walk(t.right)
				return
			case "cast":
				if (t.arg.tag === "op") {
					out.add("a cast of an operation")
				}
				walk(t.arg)
				return
		}
	}
	walk(c.term)
	if ((c.position === "summed" || c.position === "averaged") && opChain(c.term) >= 3) {
		out.add("an operation of an operation of an operation, aggregated")
	}
	return Arr.fromIterable(out)
}

/** A drawn case, then changed by `aim`, given the drawn case's width. */
const aimedBy =
	(aim: (drawn: BindingCase) => Gen<BindingCase>): Gen<BindingCase> =>
	(source) =>
		source.draw(aim(source.draw(caseGen)))

/** A column of `width`, its first. */
const column = (width: Width): Term => ({ tag: "column", width, pick: 0 })

/** An operation `op` of `width` over two columns, its first and its second. */
const overColumns = (width: Width, op: Op): Term => ({
	tag: "op",
	width,
	op,
	left: column(width),
	right: { tag: "column", width, pick: 1 }
})

/** A drawn case whose term is `term` of its width. */
const withTerm = (term: (width: Width) => Term): Gen<BindingCase> =>
	aimedBy((d) => constant({ ...d, term: term(d.term.width) }))

/** A drawn case whose term is drawn at `width`, three deep, as the generator draws one. */
const atWidth = (width: Width): Gen<BindingCase> =>
	aimedBy((d) => (source) => ({ ...d, term: source.draw(termGen(width, 3)) }))

/**
 * The cases, aimed: a turn aimed at a situation is a drawn case changed at the one draw it reads, so it reaches it by
 * construction: a term drawn at a width; a sum of a product and a column; a cast of the other width's sum; a quotient;
 * a difference of that sum and a column, summed, three operations deep under an aggregate, where a core the chain's
 * guarded forms share is bound at each; or the term read at a position.
 */
export const aimedCaseGen = steeredAt(caseGen, {
	"width:float8": atWidth("float8"),
	"width:float4": atWidth("float4"),
	"an operand that is an operation": withTerm((width) => ({
		tag: "op",
		width,
		op: "add",
		left: overColumns(width, "mul"),
		right: column(width)
	})),
	"a cast of an operation": withTerm((width) => ({
		tag: "cast",
		width,
		arg: overColumns(other[width], "add")
	})),
	"a division": withTerm((width) => overColumns(width, "div")),
	"an operation of an operation of an operation, aggregated": aimedBy((d) =>
		constant({
			...d,
			term: {
				tag: "op",
				width: d.term.width,
				op: "sub",
				left: {
					tag: "op",
					width: d.term.width,
					op: "add",
					left: overColumns(d.term.width, "mul"),
					right: column(d.term.width)
				},
				right: column(d.term.width)
			},
			position: "summed"
		})
	),
	"position:delivered": aimedBy((d) => constant({ ...d, position: "delivered" })),
	"position:summed": aimedBy((d) => constant({ ...d, position: "summed" })),
	"position:averaged": aimedBy((d) => constant({ ...d, position: "averaged" })),
	"position:filtered": aimedBy((d) => constant({ ...d, position: "filtered" })),
	"position:grouped": aimedBy((d) => constant({ ...d, position: "grouped" })),
	"position:conditioned": aimedBy((d) => constant({ ...d, position: "conditioned" })),
	"position:looked up": aimedBy((d) => constant({ ...d, position: "looked up" }))
})

const mean = (arg: ExprDesc): HeadTermDesc => ({ kind: "aggregate", fn: "mean", arg })

/** The query reading the term at its position. */
export const queryOf = (term: ExprDesc, width: Width, position: Position): QueryDesc => {
	const head = (h: Readonly<Record<string, HeadTermDesc>>, where: ReadonlyArray<ExprDesc>) =>
		D.queryDesc(
			D.rule({
				vars: D.vars("Entry", "id", "grp", "x", "y", "z", "r", "s", "g"),
				matches: [
					D.match(D.relationSource("Entry"), {
						id: entry("id"),
						grp: entry("grp"),
						x: entry("x"),
						y: entry("y"),
						z: entry("z"),
						r: entry("r"),
						s: entry("s"),
						g: entry("g")
					})
				],
				head: h,
				where,
				interiors: [],
				attach: []
			})
		)
	switch (position) {
		case "delivered":
			return head({ id: entry("id"), v: term }, [])
		case "summed":
			return head({ grp: entry("grp"), v: D.sum(term) }, [])
		case "averaged":
			return head({ grp: entry("grp"), v: mean(term) }, [])
		case "filtered":
			return head({ id: entry("id") }, [D.gt(term, D.typedLit(1, fieldOf[width]))])
		case "grouped":
			return head({ v: term, n: D.count() }, [])
		case "conditioned": {
			const [first, second] = columnsOf[width]
			return head(
				{
					id: entry("id"),
					v: {
						kind: "cond",
						pred: D.gt(term, D.typedLit(1, fieldOf[width])),
						onTrue: entry(first),
						onFalse: entry(defined(second, "a second column of the width"))
					}
				},
				[]
			)
		}
		case "looked up":
			return head({ id: entry("id") }, [
				D.eq(
					{
						kind: "closedAt",
						relation: "GradePayload",
						field: "label",
						args: [
							{
								kind: "cond",
								pred: D.gt(term, D.typedLit(1, fieldOf[width])),
								onTrue: entry("g"),
								onFalse: D.typedLit("high", {
									kind: "closedId",
									roster: grade.name,
									only: undefined
								})
							}
						]
					},
					D.lit("hi")
				)
			])
	}
}

const rowLiterals = (row: Row, id: number): ReadonlyArray<TypedLiteral> => [
	{ kind: "int", value: BigInt(id) },
	{ kind: "int", value: BigInt(row.grp) },
	row.values.x,
	row.values.y,
	row.values.z,
	row.values.r,
	row.values.s,
	{ kind: "handle", handle: row.grade }
]

export const ledgerCase = (
	label: string,
	desc: QueryDesc,
	rows: ReadonlyArray<Row>
): LabelledCase => {
	const checked = checkAuthored(checking(schemaDesc(ledger)), desc, checkOptions("query"))
	if (!checked.ok) {
		throw new Error(`${label} does not check: ${checked.error.message}`)
	}
	return {
		label,
		schema: ledger,
		facts: canonicalFacts({ Entry: Arr.map(rows, (row, k) => rowLiterals(row, k + 1)) }),
		query: { dag: checked.value.dag, params: {} },
		spelling: { mode: "drawn", edge: true }
	}
}

const optimized = optimizedLowering("optimized")
export const lowerings: ReadonlyArray<Lowering> = [conservative, optimized]

/**
 * Each lowering a position's rows are judged by, and its judge: the reference evaluator, or, for a closed read, which
 * the reference evaluates none of, the conservative lowering, so the optimized lowering is held to it there.
 */
export const judged = (position: Position): ReadonlyArray<readonly [Lowering, RunnerSide]> =>
	position === "looked up"
		? [[optimized, conservative]]
		: Arr.map(lowerings, (lowering) => [lowering, reference] as const)

/**
 * The roots of every subquery expression's plan that ran, a SubPlan or an InitPlan: a guarded form's exact path where
 * it runs as one. A WITH query's plan, which PostgreSQL runs as an InitPlan of the statement named for its CTE (the
 * held rows a part orders, lower/shapes/index.ts #formed), computes the statement's rows, not an expression's, and is
 * none of them.
 */
const subplansRun = (plan: PlanNode): ReadonlyArray<PlanNode> => {
	const nodes = Arr.fromIterable(planNodes(plan))
	const ctes = new Set(
		Arr.flatMap(nodes, (n) =>
			n.cte.pipe(
				Option.map((name) => `CTE ${name}`),
				Option.toArray
			)
		)
	)
	return Arr.filter(
		nodes,
		(n) =>
			Option.exists(n.parentRelationship, (r) => r === "SubPlan" || r === "InitPlan") &&
			!Option.exists(n.subplanName, (name) => ctes.has(name)) &&
			n.actualLoops > 0
	)
}

/**
 * The statement of `lowering` over the case, installed and filled under a savepoint of the case's rolled-back
 * transaction (compute/support.ts inInstallation), planned under EXPLAIN ANALYZE: the SubPlans and InitPlans that ran.
 */
export const subplansOf = (
	c: LabelledCase,
	lowering: Lowering,
	schema: string,
	held: RolledBack<void>
) =>
	Effect.scoped(
		Effect.gen(function* () {
			const planned = oraclePlanUnder(
				schemaDesc(c.schema),
				identity.schema(parsedSchemaName(schema)),
				schemaCodes(c.schema),
				genParamDecls(c.query)
			)
			if (!planned.ok) {
				return yield* Effect.die(new Error(planned.error.message))
			}
			const plan = planned.value
			const facts = factStatements(plan, factSet(c))
			if (!facts.ok) {
				return yield* Effect.die(new Error(facts.error.message))
			}
			const lowered = lowering.lower(loweringInput(c, plan.installation.names))
			if (!lowered.ok) {
				return yield* Effect.die(new Error(lowered.error.message))
			}
			const session = held.bare
			return yield* inInstallation(
				session,
				[...filledSql(plan.drafted, held.database), ...facts.value],
				Effect.gen(function* () {
					const tables = Arr.map(Rec.values(plan.tables), (t) => printObjectName(t.name))
					yield* session.query(`ANALYZE ${Arr.join(tables, ", ")}`, [])
					const ran: Array<string> = []
					const text = lowered.value.statement.sql.text
					const rows = yield* session.queryValues(
						explainStatementWith(text, { serialize: { kind: "off" }, wal: false, verbose: false }),
						[]
					)
					const explained = yield* explainedOn(session.queryValues, rows)
					for (const n of subplansRun(explained.plan)) {
						ran.push(
							`${lowering.name}: a subplan's ${n.nodeType} ran ${n.actualLoops} times\n${text}`
						)
					}
					return ran
				})
			)
		})
	)
