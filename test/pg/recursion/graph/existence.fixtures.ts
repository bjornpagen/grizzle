/** What the properties of existence.test.ts read: its spaces, models and helpers. */

import { element, type Gen, int, subarray } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { statedFieldName } from "#compiler/core/field-name.ts"
import type { CertificateRule } from "#compiler/ir/certificate.ts"
import { emptyCodebook } from "#compiler/ir/codes.ts"
import type { EvidenceCatalog, TemplateContext } from "#compiler/ir/evidence.ts"
import type { TypedLiteral } from "#compiler/ir/expr.ts"
import type { PhysicalNames } from "#compiler/ir/physical.ts"
import type { LogicalQuery } from "#compiler/ir/products.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { contained, schema as declareSchema, on, relation } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { costChosen } from "#compiler/sql/emit.ts"
import { publicCase } from "#test/pg/recursion/graph/support.ts"
import { succeeded } from "#test/support/assert.ts"
import { lowerAligned } from "#test/support/compile.ts"
import { ownedSchemaFixture } from "#test/support/evidence.ts"
import { standInNames } from "#test/support/kernel/naming.ts"
import { genLogicalQuery } from "#test/support/oracle/gen/query.ts"
import type { GenContainment } from "#test/support/oracle/gen/schema.ts"
import type { LabelledCase, Lowering } from "#test/support/oracle/runner.ts"

/**
 * Endpoint existence during deferred violations.
 *
 * Explicit Person matches require those rows to exist. If a query instead matches only Follows rows, a lowering must
 * not silently remove dangling edges while deferred containments are temporarily violated. Adding or removing
 * endpoint-existence tests requires valid evidence in that execution context.
 *
 * The graph fixture's Network: Person carries a name outside its key and one identity writes both relations, so the
 * endpoint containments install as deferred foreign keys. Inside a transaction they may be
 * violated until commit; the oracle loads the facts in its transaction, with a Follows edge into a person that does
 * not exist, and the queries run there. The transaction-context artifact (as a read-back's is) keeps
 * every explicit Person match, because a deferred containment is no existence evidence inside a transaction, and so
 * agrees with the reference evaluator over the violating state: the friends of friends through a missing person are
 * not friends of friends. The Follows-only match keeps its dangling edges, since no rewrite adds an existence test.
 *
 * A case draws one of the three queries, the persons 1 to 6 that exist, every ordered pair of 1 to 6 a Follows edge
 * or not, so an edge dangles wherever an endpoint is missing, and the person the query starts from.
 */

const Person = relation("Person", { id: int4, name: str.regex("^.*$", "su") }, ["id"])

const Follows = relation("Follows", { from: int4, to: int4 }, ["from", "to"])

const Network = declareSchema(
	"Network",
	[Person, Follows],
	[contained(on(Follows, "from"), on(Person, "id")), contained(on(Follows, "to"), on(Person, "id"))]
)

const containments: ReadonlyArray<GenContainment> = [
	{
		from: { relation: "Follows", fields: [statedFieldName("from")] },
		to: { relation: "Person", fields: [statedFieldName("id")] }
	},
	{
		from: { relation: "Follows", fields: [statedFieldName("to")] },
		to: { relation: "Person", fields: [statedFieldName("id")] }
	}
]

/**
 * The network's catalog with its containments installed as deferred foreign keys: existence evidence for a committed
 * snapshot only. Every constraint keeps the name ownership gives it.
 */
const installed = ownedSchemaFixture(Network).catalog

const catalog: EvidenceCatalog = {
	...installed,
	containments: Arr.map(installed.containments, (c) => ({
		...c,
		context: "committedSnapshot" as const
	}))
}

const intLit = (n: number): TypedLiteral => ({ kind: "int", value: BigInt(n) })

const text = (s: string): TypedLiteral => ({ kind: "text", value: s })

/** A state, perhaps violating the deferred containments: the persons that exist, and every Follows edge. */
interface State {
	readonly persons: ReadonlyArray<number>
	readonly follows: ReadonlyArray<readonly [number, number]>
}

/** The persons and edges over 1 … 6, each person present or not and each ordered pair an edge or not. */
const stateGen: Gen<State> = (source) => {
	const everyone = Arr.range(1, 6)
	return {
		persons: source.draw(subarray(everyone)),
		follows: source.draw(
			subarray(Arr.flatMap(everyone, (a) => Arr.map(everyone, (b) => [a, b] as const)))
		)
	}
}

/** A network's facts, Person's in its checked heading's column order: id, name. */
const factsOf = (network: State) => ({
	Person: Arr.map(network.persons, (i) => [intLit(i), text(`p${i}`)]),
	Follows: Arr.map(network.follows, ([a, b]) => [intLit(a), intLit(b)])
})

export const caseOf = (label: string, q: unknown, network: State, person: number): LabelledCase =>
	publicCase({
		schema: Network,
		name: "Network",
		relations: ["Person", "Follows"],
		containments,
		facts: factsOf(network),
		label,
		query: q,
		params: { person: intLit(person) }
	})

/** Friends of friends: exactly two directed steps, every participating person required to exist. */
const FriendsOfFriends = query(Network).rule((r) => {
	const { id: start } = v(Person, "start")
	const { id: middle } = v(Person, "middle")
	const { id: end } = v(Person, "end")
	return r
		.match(Person, { id: start })
		.match(Follows, { from: start, to: middle })
		.match(Person, { id: middle })
		.match(Follows, { from: middle, to: end })
		.match(Person, { id: end })
		.where(Logic.eq(start, param("person", int4)))
		.find({ person: end })
})

/** The same two steps over Follows alone: a dangling edge is a fact like any other. */
const FollowsOnly = query(Network).rule((r) => {
	const { from: start, to: middle } = v(Follows, "first")
	const { to: end } = v(Follows, "second")
	return r
		.match(Follows, { from: start, to: middle })
		.match(Follows, { from: middle, to: end })
		.where(Logic.eq(start, param("person", int4)))
		.find({ person: end })
})

/** Reachability whose step requires each destination to exist. */
const Existing = query(Network).recursive("Existing", {
	row: { person: int4 },
	base: [
		(r) => {
			const { id } = v(Person, "person")
			return r
				.match(Person, { id })
				.where(Logic.eq(id, param("person", int4)))
				.find({ person: id })
		}
	],
	rec: [
		(r, self) => {
			const { person } = v(self, "self")
			const { to } = v(Follows, "follows")
			return r
				.match(self, { person })
				.match(Follows, { from: person, to })
				.match(Person, { id: to })
				.find({ person: to })
		}
	]
})

/** A query's optimized lowering in `context`, under `names` and the network's deferred catalog. */
const optimized = (logical: LogicalQuery, names: PhysicalNames, context: TemplateContext) =>
	lowerAligned(logical, "query", { binding: costChosen, names, context, catalog })

export const optimizedIn = (context: TemplateContext): Lowering => ({
	kind: "lowering",
	name: `optimized (${context})`,
	lower: (input) => optimized(input.query, input.names, context)
})

/** The rules a case's optimized lowering certifies in `context`, under its schema's stand-in names. */
export const certifiedIn = (
	c: LabelledCase,
	context: TemplateContext
): ReadonlyArray<CertificateRule> =>
	Arr.map(
		succeeded(
			optimized(genLogicalQuery(c.query), standInNames(c.schema.name, emptyCodebook), context),
			`${c.label}: its lowering`
		).certificates,
		(x) => x.rule
	)

/** The queries a case draws among. */
export const queryNames = ["FriendsOfFriends", "FollowsOnly", "Existing"] as const

type QueryName = (typeof queryNames)[number]

export const queries: Readonly<Record<QueryName, unknown>> = {
	FriendsOfFriends,
	FollowsOnly,
	Existing
}

/** A drawn case: a query, a network and the person it starts from. */
interface Sketch {
	readonly query: QueryName
	readonly network: State
	readonly person: number
}

export const sketchGen: Gen<Sketch> = (source) => ({
	query: source.draw(element(queryNames)),
	network: source.draw(stateGen),
	person: source.draw(int(1, 6))
})

/** Whether some Follows edge dangles: an endpoint no Person row holds. */
export const dangles = (network: State): boolean =>
	Arr.some(
		network.follows,
		([a, b]) => !network.persons.includes(a) || !network.persons.includes(b)
	)

/** A query whose transaction artifact agreed, over a violated deferred law or none. */
export type AgreedFeature = `${QueryName} agreed over ${"a dangling edge" | "a lawful state"}`
