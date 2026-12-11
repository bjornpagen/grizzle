/** What the properties of generated-checks.test.ts read: its spaces, models and helpers. */

import { defined } from "@bjornpagen/testing/assert"
import { array, element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, Option } from "effect"
import { collectInputs } from "#adapter/apply/collect.ts"
import { bindFrame } from "#adapter/wire/batch.ts"
import { StoredRelationName } from "#compiler/core/ids.ts"
import { Logic } from "#compiler/public/compute.ts"
import { closedId, domain, generated, int4, range } from "#compiler/public/fields.ts"
import { closed, contained, on, relation, schema } from "#compiler/public/schema.ts"
import { bindWrite } from "#compiler/runtime/write/bind.ts"
import { prepareBinding } from "#compiler/runtime/write/binding.ts"
import { inForce } from "#compiler/runtime/write/transport.ts"
import { type HostJudgement, hostJudgement } from "#compiler/runtime/write/witness.ts"
import { CompilePatterns } from "#compiler/scalar/regex/patterns.ts"
import { noAdvice } from "#compiler/sql/advice.ts"
import { changeSetOver as ChangeSet } from "#compiler/write/changeset/value.ts"
import { compileWrite } from "#compiler/write/program/compile.ts"
import { flightOf, servableWrite } from "#compiler/write/program/served.ts"
import { succeeded } from "#test/support/assert.ts"
import { unitBracket } from "#test/support/bracket.ts"
import { testArtifacts, testCompile, writeOver } from "#test/support/compile.ts"
import { Id } from "#test/support/ids.ts"
import { checking } from "#test/support/policy.ts"
import { descOf, parsedOf, uuidOf } from "#test/support/unit/write/changeset/fixtures.ts"

const Kind = closed.ordered("Kind", ["one", "two"] as const)

const Target = closed.ordered("Target", ["a", "b"] as const)

/** Each kind's target: one's is a, two's is b. */
const Targets = closed.relation(
	"Targets",
	{ kind: closedId(Kind), to: closedId(Target) },
	["kind"],
	[
		{ kind: "one", to: "a" },
		{ kind: "two", to: "b" }
	]
)

/** The targets a containment admits: a alone. */
const Allowed = closed.relation(
	"Allowed",
	{ target: closedId(Target) },
	["target"],
	[{ target: "a" }]
)

/** Item's generated target `g` of its stated kind, contained in the allowed targets: a kind of two breaks it. */
const Item = relation.generated("Item", { id: Id, kind: closedId(Kind) }, ["id"], (r) => ({
	g: generated(closedId(Target), Targets.at("to", r.kind))
}))

const closedSchema = schema(
	"GeneratedClosed",
	[Kind, Target, Targets, Allowed, Item],
	[contained(on(Item, "g"), on(Allowed, "target"))]
)

const minuteKey = Symbol("GeneratedMinute")

/** A minute from 0: a range over it whose start is below 0 breaks its endpoint CHECK. */
const Minute = domain(minuteKey, "GeneratedMinute", int4, (n) => Logic.ge(n, 0))

/** Slot's generated copy `copy` of its stated window, a range over Minute, which its endpoint CHECK judges. */
const Slot = relation.generated("Slot", { id: Id, window: range(Minute) }, ["id"], (r) => ({
	copy: generated(range(Minute), r.window)
}))

const endpointSchema = schema("GeneratedEndpoint", [Slot], [])

/**
 * A CHECK over a generated field: `closed`, Item.g's containment in the allowed targets; `endpoint`, Slot.copy's endpoint CHECK of
 * Minute.
 */
const checks = ["closed", "endpoint"] as const

type CheckKind = (typeof checks)[number]

/** A row as a case states it: one that holds the CHECK, or one that breaks it. */
const rows = ["holds", "breaks"] as const

type RowKind = (typeof rows)[number]

/** A case: the CHECK, and the rows the insert states in key order, one breaking it at least. */
interface CheckCase {
	readonly check: CheckKind
	readonly rows: ReadonlyArray<RowKind>
}

export const caseGen: Gen<CheckCase> = (source) => {
	const check = source.draw(element(checks))
	const before = source.draw(array(element(rows), { min: 0, max: 2 }))
	return { check, rows: [...before, "breaks"] }
}

/** A case none of whose rows breaks its CHECK: a refusal PostgreSQL raised at a row the ChangeSet does not state. */
export const holdingGen: Gen<CheckCase> = (source) => ({
	check: source.draw(element(checks)),
	rows: source.draw(array(element(["holds"] as const), { min: 1, max: 2 }))
})

/** The first row of a case that breaks its CHECK, by its place among the rows. */
export const firstBreaking = (c: CheckCase): number =>
	defined(
		Option.getOrUndefined(Arr.findFirstIndex(c.rows, (r) => r === "breaks")),
		"a case's breaking row"
	)

/** A case's insert, each row at key i + 1. */
const changeOf = (c: CheckCase) => {
	switch (c.check) {
		case "closed":
			return {
				schema: closedSchema,
				relation: "Item",
				field: "g",
				value: ChangeSet.empty(closedSchema).insert(
					Item,
					Arr.map(c.rows, (r, i) => ({ id: uuidOf(i + 1), kind: r === "holds" ? "one" : "two" }))
				)
			}
		case "endpoint":
			return {
				schema: endpointSchema,
				relation: "Slot",
				field: "copy",
				value: ChangeSet.empty(endpointSchema).insert(
					Slot,
					Arr.map(c.rows, (r, i) => ({
						id: uuidOf(i + 1),
						window: r === "holds" ? { start: 1, end: 3 } : { start: -5, end: 3 }
					}))
				)
			}
	}
}

/**
 * The host's judgement of a case's insert refused by its CHECK over the generated field, as PostgreSQL refuses it, and
 * the laws that CHECK states, by their ids.
 */
export const judgementOf = (c: CheckCase) =>
	Effect.sync(() => {
		const change = changeOf(c)
		const reality = writeOver(succeeded(testArtifacts(change.schema, testCompile)))
		const program = succeeded(compileWrite(checking(change.schema), descOf(change.value), reality))
		const bound = bindWrite(
			flightOf(servableWrite(program, unitBracket), program.frontend.codes, noAdvice),
			{
				members: collectInputs(program.binding.groups, parsedOf(change.value).inputs),
				params: {},
				transport: inForce(bindFrame)
			}
		)
		if (!bound.ok || bound.value.kind !== "bound") {
			return { kind: "unbound" } as const
		}
		const witness = prepareBinding(
			program.binding,
			program.params,
			program.frontend.codes,
			program.frontend.schema.closedTable(),
			new CompilePatterns()
		).witness
		const name = StoredRelationName(change.relation)
		const table = defined(
			Option.getOrUndefined(Arr.findFirst(witness.data.tables, (t) => t.name === name)),
			`the witness table of ${change.relation}`
		)
		const check = defined(
			Option.getOrUndefined(
				Arr.findFirst(table.checks, (k) =>
					k.test.kind === "closed"
						? c.check === "closed"
						: k.test.kind === "endpoint" && k.test.field === change.field
				)
			),
			`the CHECK over ${change.relation}.${change.field}`
		)
		const group = defined(program.binding.groups[0], "the insert's slot group")
		const judged: HostJudgement = hostJudgement(
			witness,
			bound.value.stated,
			{ kind: "write", stratum: group.stratum, relations: [name] },
			{ kind: "check", owner: table.ident, name: check.name }
		)
		return {
			kind: "judged",
			judged,
			relation: change.relation,
			laws: Arr.map(check.laws, (l) => l.law)
		} as const
	})

export type CheckSituation =
	| "a containment over a generated field"
	| "an endpoint CHECK over a generated range field"
	| "a holding row before the breaking one"
