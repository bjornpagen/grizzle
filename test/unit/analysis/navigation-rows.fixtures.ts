/** What navigation-rows.test.ts reads: its schema, its space, the member it navigates and the reference's answers. */

import type { CallCounter } from "@bjornpagen/testing/calls"
import { array, boolean, element, type Gen, int } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, Order, Record as Rec, String as Str } from "effect"
import { queryColumns } from "#compiler/analysis/theory/columns.ts"
import { Navigation, navigateQuery } from "#compiler/analysis/theory/navigate.ts"
import { buildTheory } from "#compiler/analysis/theory/theory.ts"
import { checkQuery } from "#compiler/check/index.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import type { InferredQuery, InferredRule } from "#compiler/ir/desc.ts"
import type { TypedLiteral } from "#compiler/ir/expr.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import { changeSetOver as ChangeSet } from "#compiler/write/changeset/value.ts"
import { succeeded } from "#test/support/assert.ts"
import { everyCallCount } from "#test/support/kernel/calls.ts"
import { int4Type } from "#test/support/oracle/gen/domain.ts"
import { canonicalFacts } from "#test/support/oracle/gen/facts.ts"
import { type GenSchema, integers } from "#test/support/oracle/gen/schema.ts"
import { noBindings, Reference, unobserved } from "#test/support/oracle/reference/evaluate.ts"
import { noFunctions } from "#test/support/oracle/reference/functions.ts"
import { checking, checkOptions } from "#test/support/policy.ts"
import { descOf } from "#test/support/unit/write/changeset/fixtures.ts"

/**
 * A ledger's sittings as edullm's holds them: each child's sittings of a stage, the ends of some, each item session of a
 * sitting, each attempt of an item, the attempts response processing has run on, and the sittings already final.
 */
const Sitting = relation("Sitting", { child: int4, stage: int4 }, ["child", "stage"])
const TestEnd = relation("TestEnd", { child: int4, stage: int4 }, ["child", "stage"])
const ItemSession = relation("ItemSession", { child: int4, stage: int4, item: int4 }, [
	"child",
	"stage",
	"item"
])
const Attempt = relation("Attempt", { child: int4, item: int4, n: int4 }, ["child", "item", "n"])
const Processed = relation("Processed", { child: int4, item: int4, n: int4 }, [
	"child",
	"item",
	"n"
])
const Final = relation("Final", { child: int4, stage: int4 }, ["child", "stage"])
const Settle = schema(
	"NavigationRows",
	[Sitting, TestEnd, ItemSession, Attempt, Processed, Final],
	[]
)

const relations = ["Sitting", "TestEnd", "ItemSession", "Attempt", "Processed", "Final"] as const
type RelationName = (typeof relations)[number]

/** Each relation's columns, in declared order. */
const columnsOf: Readonly<Record<RelationName, ReadonlyArray<string>>> = {
	Sitting: ["child", "stage"],
	TestEnd: ["child", "stage"],
	ItemSession: ["child", "stage", "item"],
	Attempt: ["child", "item", "n"],
	Processed: ["child", "item", "n"],
	Final: ["child", "stage"]
}

/** The reference's view of the schema: each relation's int4 columns in declared order, its primary key. */
const referenceSchema: GenSchema = {
	name: "NavigationRows",
	relations: Arr.map(relations, (name) => integers(name, columnsOf[name], columnsOf[name])),
	closed: [],
	containments: []
}

/**
 * What a sitting waits on, the query the definition negates: each item session's attempt response processing has not
 * run on, a join of two relations as edullm's ledger reads it (unprocessedAttempts), or each item session with an
 * unprocessed attempt of its own number, one relation read beside a negation.
 */
type Pending = "a join of two relations" | "one relation"

/** Where the call's rows come from: the parameters alone, or the call's child's sittings, a stored relation's rows. */
type Rows = "the call's parameters" | "the call's child's sittings"

/**
 * The definition the member reads beside the call's rows: the sittings settled (a relation beside a negated query), or
 * the sittings attempted, a join of three relations (TestEnd, ItemSession, Attempt), which navigation reads apart as a
 * chain of its own, navigated from the columns the call's rows bind it at (navigatedRule `inputs`): read apart from
 * them, it led with every ended sitting.
 */
type Definition = "the sittings settled" | "the sittings attempted"

interface Shape {
	readonly definition: Definition
	readonly pending: Pending
	readonly rows: Rows
	/** Whether the member negates Final beside the definition, as edullm's finalize does. */
	readonly negated: boolean
}

/** A drawn case: its shape, the stored facts, and the call's child and stage. */
interface RowsCase {
	readonly shape: Shape
	readonly facts: Readonly<Record<RelationName, ReadonlyArray<ReadonlyArray<number>>>>
	readonly child: number
	readonly stage: number
}

export type Feature =
	| "a definition that joins"
	| "a negated query that joins"
	| "a negated query of one relation"
	| "a member negation beside the definition"
	| "the call's rows read from a stored relation"
	| "a sitting the definition keeps"
	| "a sitting the definition drops"

export const situations: Arr.NonEmptyReadonlyArray<Feature> = [
	"a definition that joins",
	"a negated query that joins",
	"a negated query of one relation",
	"a member negation beside the definition",
	"the call's rows read from a stored relation",
	"a sitting the definition keeps",
	"a sitting the definition drops"
]

/** A value of a small domain, so keys collide and joins meet. */
const small: Gen<number> = int(1, 2)

/** Up to `max` facts of `width` small values, distinct, as a relation keyed by all its columns holds them. */
const factsOf =
	(width: number, max: number): Gen<ReadonlyArray<ReadonlyArray<number>>> =>
	(s) =>
		Arr.dedupeWith(
			s.draw(array((t) => Array.from({ length: width }, () => t.draw(small)), { min: 0, max })),
			(a, b) => Arr.every(a, (x, i) => x === b[i])
		)

export const rowsCaseGen: Gen<RowsCase> = (s) => ({
	shape: {
		definition: s.draw(element<Definition>(["the sittings settled", "the sittings attempted"])),
		pending: s.draw(element<Pending>(["a join of two relations", "one relation"])),
		rows: s.draw(element<Rows>(["the call's parameters", "the call's child's sittings"])),
		negated: s.draw(boolean)
	},
	facts: {
		Sitting: s.draw(factsOf(2, 4)),
		TestEnd: s.draw(factsOf(2, 4)),
		ItemSession: s.draw(factsOf(3, 5)),
		Attempt: s.draw(factsOf(3, 5)),
		Processed: s.draw(factsOf(3, 5)),
		Final: s.draw(factsOf(2, 2))
	},
	child: s.draw(small),
	stage: s.draw(small)
})

/** The pending query of a shape. */
const pendingOf = (pending: Pending) =>
	pending === "a join of two relations"
		? query(Settle).rule((r) => {
				const { child, stage, item } = v(ItemSession, "session")
				const { n } = v(Attempt, "attempt")
				return r
					.match(ItemSession, { child, stage, item })
					.match(Attempt, { child, item, n })
					.where(r.not(Processed, { child, item, n }))
					.find({ child, stage })
			})
		: query(Settle).rule((r) => {
				const { child, stage, item } = v(ItemSession, "session")
				return r
					.match(ItemSession, { child, stage, item })
					.where(r.not(Processed, { child, item, n: item }))
					.find({ child, stage })
			})

/** The sittings settled: ended, and none of their item sessions pending (edullm's SettledSitting). */
const settledOf = (pending: Pending) => {
	const waiting = pendingOf(pending)
	return query(Settle).rule((r) => {
		const { child, stage } = v(TestEnd, "end")
		return r
			.match(TestEnd, { child, stage })
			.where(r.not(waiting, { child, stage }))
			.find({ child, stage })
	})
}

/** The sittings ended and attempted: each ended sitting beside an attempt of one of its item sessions. */
const attempted = query(Settle).rule((r) => {
	const { child, stage } = v(TestEnd, "end")
	const { item } = v(ItemSession, "session")
	const { n } = v(Attempt, "attempt")
	return r
		.match(TestEnd, { child, stage })
		.match(ItemSession, { child, stage, item })
		.match(Attempt, { child, item, n })
		.find({ child, stage })
})

const sittingHeading = { child: int4, stage: int4 } as const

/** The rows the call binds `sittings` to. */
const rowsOf = (rows: Rows) =>
	rows === "the call's parameters"
		? query(Settle).rule((r) =>
				r.find({ child: param("child", int4), stage: param("stage", int4) })
			)
		: query(Settle).rule((r) => {
				const { child, stage } = v(Sitting, "sitting")
				return r
					.match(Sitting, { child, stage })
					.where(Logic.eq(child, param("child", int4)))
					.find({ child, stage })
			})

const loc = SourceLoc("navigation-rows property", [])

/**
 * The member a shape writes, as the write's frontend navigates it: the call's sittings settled, beside Final's negation
 * where the shape negates it (edullm's finalizeSittingOf), its `sittings` bound to the shape's rows by ChangeSet.bind,
 * which the member reads by the parameter's name (ChangeSetDesc `boundRows`).
 */
export const memberOf = (shape: Shape): InferredQuery => {
	const settled =
		shape.definition === "the sittings attempted" ? attempted : settledOf(shape.pending)
	const member = query(Settle).rule((r) => {
		const sittings = r.relation("sittings", sittingHeading)
		const { child, stage } = v(sittings, "sitting")
		const read = r.match(sittings, { child, stage }).match(settled, { child, stage })
		return shape.negated
			? read.where(r.not(Final, { child, stage })).find({ child, stage })
			: read.find({ child, stage })
	})
	const desc = descOf(
		ChangeSet.empty(Settle)
			.insert(Final, member)
			.bind({ sittings: rowsOf(shape.rows) })
	)
	const written = desc.strata[0]?.members[0]?.member
	if (written?.kind !== "query") {
		throw new Error("the member a shape writes is one query member")
	}
	return written.query
}

const checked = checking(Settle)

/** A shape's member navigated as the write's frontend navigates it (write/frontend/compile.ts, `perRead`). */
export const navigatedOf = (member: InferredQuery): InferredQuery =>
	navigateQuery(
		member,
		loc,
		queryColumns(checked, loc),
		{ kind: "perRead" },
		new Navigation(succeeded(buildTheory(checked)).regionFacts)
	)

/** A relation one step of a navigated query reads, and the columns a channel or a parameter binds it at. */
interface StepRead {
	readonly relation: string
	readonly keyed: ReadonlyArray<string>
}

/**
 * The columns of match `m` of rule `r` a channel or a parameter binds: bound to one, or to a variable a condition of the
 * rule equates with one, which the step prints inside its subquery, where PostgreSQL seeks the relation by it.
 */
const keyedColumns = (
	r: InferredRule,
	m: InferredRule["matches"][number]
): ReadonlyArray<string> => {
	const atParam = new Set(
		Arr.flatMap(r.where, (w) =>
			w.kind !== "compare" || w.op !== "eq"
				? []
				: w.left.kind === "var" && w.right.kind === "param"
					? [w.left.var]
					: w.right.kind === "var" && w.left.kind === "param"
						? [w.right.var]
						: []
		)
	)
	return Arr.filter(Rec.keys(m.bindings), (column) => {
		const e = m.bindings[column]
		return e?.kind === "param" || (e?.kind === "var" && atParam.has(e.var))
	})
}

/**
 * Every relation each step of `q` reads, at any depth: through the steps and imports it matches and the relational
 * filters of each rule, a step's, an import's or a navigated filter's, each with the columns its step binds to a channel
 * or a parameter (`keyedColumns`). An import read whole, the call's rows, is no step.
 */
export const stepReads = (q: InferredQuery): ReadonlyArray<StepRead> => {
	const out: Array<StepRead> = []
	const rules = (query: InferredQuery, inStep: boolean): void => {
		if (query.stage.kind !== "rules") {
			return
		}
		for (const arm of query.stage.arms) {
			rule(arm, inStep)
		}
	}
	const rule = (r: InferredRule, inStep: boolean): void => {
		for (const m of r.matches) {
			if (m.source.kind === "relation" && inStep) {
				out.push({ relation: m.source.name, keyed: keyedColumns(r, m) })
			} else if (m.source.kind === "step") {
				rules(m.source.query, true)
			} else if (m.source.kind === "query") {
				rules(m.source.query, inStep)
			}
		}
		for (const w of r.where) {
			if (w.kind === "absent" || w.kind === "exists") {
				if (w.source.kind === "step") {
					rules(w.source.query, true)
				} else if (w.source.kind === "query") {
					rules(w.source.query, inStep)
				}
			}
		}
	}
	rules(q, false)
	return out
}

/**
 * The rows the call binds `sittings` to, (child, stage) each: the call's parameters, or the call's child's sittings
 * stored, as the ChangeSet's bound rows evaluate before its first stratum (ChangeSetDesc `boundRows`).
 */
export const calledOf = (c: RowsCase): ReadonlyArray<ReadonlyArray<number>> =>
	c.shape.rows === "the call's parameters"
		? [[c.child, c.stage]]
		: Arr.filter(c.facts.Sitting, ([child]) => child === c.child)

/** The relation parameters a member's rules match, by name: the call's bound `sittings`, which it reads by its name. */
const relationParamsOf = (q: InferredQuery): ReadonlyArray<string> =>
	q.stage.kind === "rules"
		? Arr.dedupe(
				Arr.flatMap(q.stage.arms, (arm) =>
					Arr.flatMap(arm.matches, (m) => (m.source.kind === "param" ? [m.source.name] : []))
				)
			)
		: []

/** The literal of a small value, as the reference reads it. */
const literal = (n: number): TypedLiteral => ({ kind: "int", value: BigInt(n) })

/** The reference's answer to `member` over a case's facts at its call: each (child, stage) it delivers, sorted. */
export const answerOf = (c: RowsCase, member: InferredQuery): ReadonlyArray<string> => {
	const ir = succeeded(checkQuery(checked, member, checkOptions("navigation-rows")))
	const reference = Reference.of(ir.dag, {
		schema: referenceSchema,
		facts: canonicalFacts(
			Rec.map(c.facts, (rows) => Arr.map(rows, (row) => Arr.map(row, literal)))
		),
		params: {
			child: { kind: "scalar", type: int4Type, value: literal(c.child) },
			stage: { kind: "scalar", type: int4Type, value: literal(c.stage) },
			...Rec.fromEntries(
				Arr.map(relationParamsOf(member), (name) => [
					name,
					{
						kind: "relation",
						heading: [
							{ name: "child", type: int4Type },
							{ name: "stage", type: int4Type }
						],
						rows: Arr.map(calledOf(c), (row) => Arr.map(row, literal))
					}
				])
			)
		},
		functions: noFunctions,
		observer: unobserved
	})
	const answer = reference.eval(ir.dag.root, noBindings)
	return Arr.sort(
		Arr.map(answer.rows, (row) => Arr.join(Arr.map(row, String), ",")),
		Order.String
	)
}

/**
 * The columns the call's rows bind the sittings attempted at, a binding pattern: a sitting's child and stage, the
 * call's sittings', or its child alone, the call's children's.
 */
type Pattern = "child and stage" | "child"

/** One to three members of one write, each reading the sittings attempted beside the call's rows at a pattern. */
export const patternsGen: Gen<ReadonlyArray<Pattern>> = array(
	element<Pattern>(["child and stage", "child"]),
	{ min: 1, max: 3 }
)

/** The call's sittings beside the sittings attempted, at their child and stage. */
const attemptedAtSittings = query(Settle).rule((r) => {
	const sittings = r.relation("sittings", sittingHeading)
	const { child, stage } = v(sittings, "sitting")
	return r
		.match(sittings, { child, stage })
		.match(attempted, { child, stage })
		.find({ child, stage })
})

/** The call's children beside the sittings attempted, at their child alone. */
const attemptedAtChildren = query(Settle).rule((r) => {
	const children = r.relation("children", { child: int4 })
	const { child } = v(children, "child")
	const { stage } = v(attempted, "attempted")
	return r.match(children, { child }).match(attempted, { child, stage }).find({ child, stage })
})

/** A member reading the sittings attempted beside the call's rows at `pattern`, as the write's frontend reads it. */
const attemptedAt = (pattern: Pattern): InferredQuery => {
	const desc =
		pattern === "child and stage"
			? descOf(ChangeSet.empty(Settle).insert(Final, attemptedAtSittings))
			: descOf(ChangeSet.empty(Settle).insert(Final, attemptedAtChildren))
	const written = desc.strata[0]?.members[0]?.member
	if (written?.kind !== "query") {
		throw new Error("the member a pattern writes is one query member")
	}
	return written.query
}

/** Whether a function is navigation's `navigate`, which navigates one rule that joins as a chain of steps. */
const isNavigate = (key: string): boolean => Str.endsWith(" navigate")(key)

/**
 * How many rules that join one write's navigation navigates (`navigate`'s calls) over members reading the sittings
 * attempted at `patterns`, the members sharing the write's one navigation (write/frontend/compile.ts): each binding
 * pattern's import of it one query, navigated once (Navigation `navigated`), however many members read it so.
 */
export const navigationsOf = (
	patterns: ReadonlyArray<Pattern>
): Effect.Effect<number, never, CallCounter> =>
	Effect.map(
		everyCallCount(
			Effect.sync(() => {
				const navigation = new Navigation(succeeded(buildTheory(checked)).regionFacts)
				for (const pattern of patterns) {
					navigateQuery(
						attemptedAt(pattern),
						loc,
						queryColumns(checked, loc),
						{ kind: "perRead" },
						navigation
					)
				}
			}),
			(file) => Str.endsWith("analysis/theory/navigate.ts")(file)
		),
		([, counts]) =>
			Arr.reduce(
				Arr.filter([...counts.entries()], ([key]) => isNavigate(key)),
				0,
				(sum, [, n]) => sum + n
			)
	)

/**
 * How a member reads the call's child's attempted items at stage 1 beside the call's sittings (a relation input, so
 * navigation reads the member apart, navigatedRule): the child a parameter bound at the definition's child directly, or a
 * variable the member's rule equates with the parameter.
 */
export type AtParameter =
	| "bound to the parameter"
	| "equated with the parameter"
	| "equated with the parameter through another variable"
	| "bound to the parameter, its sessions a union under a one-rule import"

export const atParameterGen: Gen<AtParameter> = element<AtParameter>([
	"bound to the parameter",
	"equated with the parameter",
	"equated with the parameter through another variable",
	"bound to the parameter, its sessions a union under a one-rule import"
])

/**
 * The items a child attempted at stage 1: its item sessions at the literal stage beside their attempts, a join whose
 * one literal binds ItemSession, so navigated from no value (navigatedRule boundInside, a rule's fixed terms) its chain
 * starts at every item session of stage 1, every child's, a step keyed by nothing.
 */
const attemptedAtOne = query(Settle).rule((r) => {
	const { child, item } = v(ItemSession, "session")
	const { n } = v(Attempt, "attempt")
	return r
		.match(ItemSession, { child, stage: 1, item })
		.match(Attempt, { child, item, n })
		.find({ child, item })
})

const attemptedByParameter = query(Settle).rule((r) => {
	const sittings = r.relation("sittings", sittingHeading)
	const { stage } = v(sittings, "sitting")
	const { item } = v(attemptedAtOne, "a")
	return r
		.match(sittings, { child: param("child", int4), stage })
		.match(attemptedAtOne, { child: param("child", int4), item })
		.find({ child: param("child", int4), stage: item })
})

const attemptedByEquated = query(Settle).rule((r) => {
	const sittings = r.relation("sittings", sittingHeading)
	const { stage } = v(sittings, "sitting")
	const { child, item } = v(attemptedAtOne, "a")
	return r
		.match(sittings, { child: param("child", int4), stage })
		.match(attemptedAtOne, { child, item })
		.where(Logic.eq(child, param("child", int4)))
		.find({ child, stage: item })
})

/** The child's attempted items read at the sitting's child, which the rule equates with the parameter. */
const attemptedByChained = query(Settle).rule((r) => {
	const sittings = r.relation("sittings", sittingHeading)
	const { child: sitter, stage } = v(sittings, "sitting")
	const { child, item } = v(attemptedAtOne, "a")
	return r
		.match(sittings, { child: sitter, stage })
		.match(attemptedAtOne, { child, item })
		.where(Logic.eq(child, sitter), Logic.eq(sitter, param("child", int4)))
		.find({ child, stage: item })
})

/** A child's item sessions at stage 1 or at stage 2: a union of two rules. */
const sessionsAtOneOrTwo = query(Settle)
	.rule((r) => {
		const { child, item } = v(ItemSession, "session")
		return r.match(ItemSession, { child, stage: 1, item }).find({ child, item })
	})
	.rule((r) => {
		const { child, item } = v(ItemSession, "session")
		return r.match(ItemSession, { child, stage: 2, item }).find({ child, item })
	})

/** The union of sessions read through a one-rule import of it, so a rule matching this splits one level down. */
const wrappedSessions = query(Settle).rule((r) => {
	const { child, item } = v(sessionsAtOneOrTwo, "sessions")
	return r.match(sessionsAtOneOrTwo, { child, item }).find({ child, item })
})

/**
 * The items a child attempted at stage 1 or 2: the wrapped union joined to Attempt, a definition each conjunction of
 * which joins, the union two levels below its reader (navigate.ts ruleReads `most`).
 */
const attemptedThroughUnion = query(Settle).rule((r) => {
	const { child, item } = v(wrappedSessions, "sessions")
	const { n } = v(Attempt, "attempt")
	return r
		.match(wrappedSessions, { child, item })
		.match(Attempt, { child, item, n })
		.find({ child, item })
})

/** The child's attempted items through the union, read at the parameter. */
const attemptedByUnion = query(Settle).rule((r) => {
	const sittings = r.relation("sittings", sittingHeading)
	const { stage } = v(sittings, "sitting")
	const { item } = v(attemptedThroughUnion, "a")
	return r
		.match(sittings, { child: param("child", int4), stage })
		.match(attemptedThroughUnion, { child: param("child", int4), item })
		.find({ child: param("child", int4), stage: item })
})

/** The reading of each way a member binds the import at the parameter. */
const readings = {
	"bound to the parameter": attemptedByParameter,
	"equated with the parameter": attemptedByEquated,
	"equated with the parameter through another variable": attemptedByChained,
	"bound to the parameter, its sessions a union under a one-rule import": attemptedByUnion
} as const satisfies Record<AtParameter, unknown>

/** A member reading the child's attempted items at stage 1 as `how` says, as the write's frontend reads it. */
export const atParameterOf = (how: AtParameter): InferredQuery => {
	const desc = descOf(ChangeSet.empty(Settle).insert(Final, readings[how]))
	const written = desc.strata[0]?.members[0]?.member
	if (written?.kind !== "query") {
		throw new Error("the member a reading writes is one query member")
	}
	return written.query
}
