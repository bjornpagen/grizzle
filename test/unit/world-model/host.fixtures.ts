/** What the properties of host.test.ts read: its spaces, models and helpers. */

import { defined, deepEquals } from "@bjornpagen/testing/assert"
import {
	type Aimed,
	aimed,
	array,
	boolean,
	constant,
	element,
	finite,
	type Gen,
	int,
	map,
	oneOf,
	shuffled,
	type Weighted,
	weighted
} from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, Formatter, Option, pipe, Record as Rec, String as Str } from "effect"
import { identity } from "#compiler/core/identity.ts"
import { topoOrder } from "#compiler/ir/dag.ts"
import { literalDescShape } from "#compiler/ir/desc.ts"
import type { TypedLiteral } from "#compiler/ir/expr.ts"
import type { Heading, RelNode, RootedDag } from "#compiler/ir/rel.ts"
import { baseOf, type ScalarType } from "#compiler/ir/scalar.ts"
import * as S from "#compiler/ir/shape.ts"
import { irLiteral } from "#compiler/scalar/compute/literal.ts"
import { succeeded } from "#test/support/assert.ts"
import { compileTemplate, type FixtureSchema, testCompile } from "#test/support/compile.ts"
import { sameIdentity } from "#test/support/kernel/identity.ts"
import { parsedSchemaName } from "#test/support/kernel/naming.ts"
import { isRange, valueText } from "#test/support/laws/model.ts"
import { canonicalFacts } from "#test/support/oracle/gen/facts.ts"
import {
	type Bindings,
	noBindings,
	Reference,
	type ReferenceInput,
	unobserved
} from "#test/support/oracle/reference/evaluate.ts"

import type { Uuid } from "#compiler/public/fields.ts"
import { noFunctions } from "#test/support/oracle/reference/functions.ts"
import {
	literalOf,
	type Row,
	type Value as ReferenceValue
} from "#test/support/oracle/reference/values.ts"
import { textAnswer } from "#test/support/oracle/reference/world.ts"
import { buildBase, sourcesOf } from "#test/support/worlds/execute/build.ts"
import { knownNonEmpty, pool } from "#test/support/worlds/generate/domain.ts"
import { installGen } from "#test/support/worlds/generate/install.ts"
import { docsBase, docsInstall } from "#test/support/worlds/model/bases/docs.ts"
import {
	classifyEntry,
	evaluateRules,
	factKey,
	impliedNegation,
	selfComparison
} from "#test/support/worlds/model/host.ts"
import type { SemanticKey } from "#test/support/worlds/model/session/keys.ts"
import { installedRoles } from "#test/support/worlds/model/session/writes.ts"
import {
	type Comparison,
	type ComparisonOp,
	type ContextFacts,
	type EntrySpec,
	type FieldSpec,
	type HostFact,
	type HostState,
	type HostValue,
	type InstallSpec,
	installSpec,
	type ModelState,
	type Occurrence,
	type Rule,
	type Source,
	type Term
} from "#test/support/worlds/model/types.ts"

type Kind = "org" | "doc" | "sub" | "plan" | "int" | "no" | "tier"

const token = (prefix: string, n: number): Uuid =>
	`${prefix}${pipe(n.toString(16), Str.padStart(4, "0"))}-7c3e-4a1b-9d2f-0e5c7a9b3d1f`

const pools: Readonly<Record<Kind, Arr.NonEmptyReadonlyArray<HostValue>>> = {
	org: [token("0a1e", 1), token("0a1e", 2), token("0a1e", 3)],
	doc: [token("0d0c", 1), token("0d0c", 2), token("0d0c", 3), token("0d0c", 4)],
	sub: ["u_ann", "u_bob", "u_cat"],
	plan: [0, 1, 2, 3, 4],
	int: [0, 1, 2, 3, 4],
	no: [1, 2, 3, 4],
	tier: ["Free", "Pro"]
}

/** The kind of each field of each source a rule reads: which pool its values come from. */
const kinds: Readonly<Record<string, Readonly<Record<string, Kind>>>> = {
	Org: { id: "org", plan: "plan" },
	Doc: { doc: "doc", org: "org", owner: "sub", words: "int" },
	Share: { doc: "doc", user: "sub" },
	Note: { no: "no", doc: "doc", author: "sub" },
	Visit: { no: "no", seq: "no" },
	Tier: { id: "tier" },
	Session: { sub: "sub" },
	Tenant: { org: "org" }
}

const sources: Arr.NonEmptyReadonlyArray<Source> = [
	{ kind: "ordinary", name: "Org" },
	{ kind: "ordinary", name: "Doc" },
	{ kind: "ordinary", name: "Share" },
	{ kind: "ordinary", name: "Note" },
	{ kind: "closed", name: "Tier" },
	{ kind: "context", name: "Session" },
	{ kind: "context", name: "Tenant" }
]

/** The fields of a relation or context, each with its kind: none for a name the model gives no fields. */
const kindsOf = (name: string): Readonly<Record<string, Kind>> => kinds[name] ?? {}

const fieldKinds = (source: Source): ReadonlyArray<readonly [string, Kind]> =>
	Rec.toEntries(kindsOf(source.name))

/** The context field a field of a kind may be equated to. */
const claimOf = (kind: Kind): Term | undefined => {
	if (kind === "sub") {
		return { kind: "context", context: "Session", field: "sub" }
	}
	return kind === "org" ? { kind: "context", context: "Tenant", field: "org" } : undefined
}

/** A literal of a kind, from its pool. */
const literal = (kind: Kind): Gen<Term> =>
	map(element(pools[kind]), (value): Term => ({ kind: "literal", value }))

/** Between one and `max` items, the first always there. */
const nonEmpty =
	<A>(item: Gen<A>, max: number): Gen<Arr.NonEmptyReadonlyArray<A>> =>
	(source) => {
		const first = source.draw(item)
		return [first, ...source.draw(array(item, { min: 0, max: max - 1 }))]
	}

const headKinds: Arr.NonEmptyReadonlyArray<Kind> = [
	"org",
	"doc",
	"sub",
	"plan",
	"int",
	"no",
	"tier"
]

/** How a drawn occurrence binds a field. */
type Use = "unnamed" | "var" | "other" | "literal" | "claim"

/** How often each binding is drawn: most often a shared variable, then a literal, rarely another variable. */
const useGen: Gen<Use> = weighted<Use>([
	[1, constant("unnamed")],
	[3, constant("var")],
	[1, constant("other")],
	[2, constant("literal")],
	[1, constant("claim")]
])

/**
 * A field's term: unnamed; the variable of its kind every scope shares; another variable (a second one of the kind in
 * the rule, one of the negation's own inside a negation); a literal from its pool; or the context field of its kind.
 */
const fieldTerm = (use: Use, kind: Kind, negated: boolean): Gen<Term | undefined> => {
	switch (use) {
		case "unnamed":
			return constant(undefined)
		case "var":
			return constant({ kind: "var", name: `${kind}0` })
		case "other":
			return constant({ kind: "var", name: negated ? `local_${kind}` : `${kind}1` })
		case "literal":
			return literal(kind)
		case "claim": {
			const claim = claimOf(kind)
			return claim === undefined ? literal(kind) : constant(claim)
		}
	}
}

const occurrenceGen =
	(negated: boolean): Gen<Occurrence> =>
	(source) => {
		const drawnSource = source.draw(element(sources))
		return {
			source: drawnSource,
			fields: Rec.fromEntries(
				Arr.flatMap(fieldKinds(drawnSource), ([field, kind]) => {
					const term = source.draw(fieldTerm(source.draw(useGen), kind, negated))
					return term === undefined ? [] : [[field, term] as const]
				})
			)
		}
	}

/** Each variable the positive matches bind, with its kind. */
const boundKinds = (matches: ReadonlyArray<Occurrence>): ReadonlyMap<string, Kind> =>
	new Map(
		Arr.flatMap(matches, (o) =>
			Arr.flatMap(fieldKinds(o.source), ([field, kind]) => {
				const term = o.fields[field]
				return term?.kind === "var" ? [[term.name, kind] as const] : []
			})
		)
	)

const ops: Arr.NonEmptyReadonlyArray<ComparisonOp> = ["=", "<>", "<", "<=", ">", ">="]

/** A term of a kind: a bound variable of the kind, each twice as often as a literal or the kind's context field. */
const termOfKind = (bound: ReadonlyMap<string, Kind>, kind: Kind): Gen<Term> => {
	const variables = Arr.flatMap([...bound], ([name, k]): ReadonlyArray<Weighted<Term>> =>
		k === kind ? [[2, constant({ kind: "var", name })]] : []
	)
	const claim = claimOf(kind)
	return weighted(
		Arr.appendAll(
			Arr.append(variables, [1, literal(kind)] as const),
			claim === undefined ? [] : [[1, constant(claim)] as const]
		)
	)
}

/** A comparison of one of the bound variables with a term of its kind. */
const comparisonOf =
	(
		bound: ReadonlyMap<string, Kind>,
		variables: Arr.NonEmptyReadonlyArray<string>
	): Gen<Comparison> =>
	(source) => {
		const name = source.draw(element(variables))
		const kind = bound.get(name) ?? "int"
		return {
			left: { kind: "var", name },
			op: source.draw(element(ops)),
			right: source.draw(termOfKind(bound, kind))
		}
	}

const ruleGen =
	(head: Arr.NonEmptyReadonlyArray<Kind>): Gen<Rule> =>
	(source) => {
		const matches = source.draw(nonEmpty(occurrenceGen(false), 3))
		/** A negation a match implies is an arm grizzle refuses (host.ts impliedNegation): none is drawn. */
		const negations = Arr.filter(
			source.draw(array(nonEmpty(occurrenceGen(true), 2), { min: 0, max: 2 })),
			(n) => !impliedNegation(matches, n)
		)
		const bound = boundKinds(matches)
		const [variable, ...variables] = [...bound.keys()]
		return {
			matches,
			negations,
			/** A comparison of a term with itself is a rule grizzle refuses (host.ts selfComparison): none is kept. */
			comparisons:
				variable === undefined
					? []
					: Arr.filter(
							source.draw(array(comparisonOf(bound, [variable, ...variables]), { min: 0, max: 2 })),
							(c) => !selfComparison(c)
						),
			head: Rec.fromEntries(
				Arr.map(head, (kind, i) => [`h${i}`, source.draw(termOfKind(bound, kind))] as const)
			)
		}
	}

/** An entry's rules: one to three head fields, each of a kind, and one or two rules with that head. */
const rulesGen: Gen<Arr.NonEmptyReadonlyArray<Rule>> = (source) =>
	source.draw(nonEmpty(ruleGen(source.draw(nonEmpty(element(headKinds), 3))), 2))

/** Every fact of a relation, each field at each value of its pool. */
const allFactsOf = (relation: string): Arr.NonEmptyReadonlyArray<HostFact> =>
	Arr.reduce(
		Rec.toEntries(kindsOf(relation)),
		[{}],
		(facts: Arr.NonEmptyReadonlyArray<HostFact>, [field, kind]) =>
			Arr.flatMap(facts, (fact) =>
				Arr.map(pools[kind], (value): HostFact => ({ ...fact, [field]: value }))
			)
	)

/** A relation's facts drawn from its fields' pools, up to four, each fact once. */
const factsGen = (relation: string): Gen<ReadonlyArray<HostFact>> =>
	shuffled(allFactsOf(relation), { min: 0, max: 4 })

const realityGen: Gen<HostState> = (source) =>
	new Map(Arr.map(docsBase.relations, (r) => [r.name, source.draw(factsGen(r.name))] as const))

/** A session: each context's fact from its pool (a tenant's seats its pick), or none. */
const sessionGen: Gen<ContextFacts> = (source) => {
	const session = source.draw(int(0, 3))
	const tenant = source.draw(int(0, 3))
	const sub = pools.sub[session - 1]
	const org = pools.org[tenant - 1]
	return {
		...(sub === undefined ? {} : { Session: { sub } }),
		...(org === undefined ? {} : { Tenant: { org, seats: tenant } })
	}
}

/** A host value as a reference literal of a column's type: a 64-bit integer as a bigint, a range by its endpoints. */
const referenceLiteral = (
	value: HostValue | undefined,
	type: ScalarType,
	what: string
): TypedLiteral => {
	const carried =
		value === undefined
			? value
			: isRange(value)
				? { range: value }
				: typeof value === "number" && baseOf(type).carrier === "int8"
					? BigInt(value)
					: value
	const decoded = succeeded(S.decodeWith(literalDescShape, carried, what), `${what} is a literal`)
	return succeeded(irLiteral(decoded, type), `${what} is a literal of its type`)
}

const referenceText = (v: ReferenceValue | undefined, at: string): string => {
	if (
		typeof v === "string" ||
		typeof v === "number" ||
		typeof v === "bigint" ||
		typeof v === "boolean"
	) {
		return String(v)
	}
	throw new Error(`the reference gives ${at} a value no documents field holds`)
}

/** A fact's value at a field it holds by construction. */
export const fieldValue = (fact: HostFact, field: string): HostValue => {
	const value = fact[field]
	if (value === undefined) {
		throw new Error(`a drawn fact without its field ${field}`)
	}
	return value
}

const hostText = (v: HostValue): string => (isRange(v) ? `[${v.start},${v.end})` : String(v))

/** The session's facts as the reference reads them: each context holding a fact, its value at each field. */
type SessionFacts = Readonly<Record<string, Readonly<Record<string, ReferenceValue>>>>

/** The reference over reality and a session: a Context node is the session's fact of its context, or no row. */
class SessionReference extends Reference {
	readonly session: SessionFacts

	protected constructor(dag: RootedDag, input: ReferenceInput, session: SessionFacts) {
		super(dag, input)
		this.session = session
	}

	static over(dag: RootedDag, input: ReferenceInput, session: SessionFacts): SessionReference {
		return new SessionReference(dag, input, session).settle()
	}

	override rows(node: RelNode, scope: Bindings): ReadonlyArray<Row> {
		if (node.kind !== "Context") {
			return super.rows(node, scope)
		}
		const fact = this.session[node.context]
		return fact === undefined
			? []
			: [
					Arr.map(node.heading, (c) => {
						const value = fact[c.name]
						if (value === undefined) {
							throw new Error(`the session's ${node.context} fact without ${c.name}`)
						}
						return value
					})
				]
	}
}

/** The checked DAG of a query over a schema, as the runtime compiles it. */
export const checkedDag = (query: unknown, over: FixtureSchema | undefined): RootedDag =>
	succeeded(compileTemplate(query, over, testCompile), "the query compiles").programs.checked.dag

/**
 * The reference's rows of a checked DAG over reality and the session: each stored relation a Base reads, under its Base
 * heading, its facts as typed literals; each context a Context node reads, the session's fact or none.
 */
export const referenceRows = (
	dag: RootedDag,
	reality: HostState,
	session: ContextFacts
): ReadonlyArray<Readonly<Record<string, string>>> => {
	const nodes = topoOrder(dag)
	const stored = new Map(
		Arr.flatMap(nodes, (n) =>
			n.kind === "Base" && n.relationKind !== "world" ? [[n.relation, n.heading] as const] : []
		)
	)
	const contexts = new Map(
		Arr.flatMap(nodes, (n) => (n.kind === "Context" ? [[n.context, n.heading] as const] : []))
	)
	const factsOf = (name: string): ReadonlyArray<HostFact> => reality.get(name) ?? []
	/** A fact of a relation as the reference's row under a heading: each column's value a typed literal. */
	const referenceRow = (name: string, heading: Heading, fact: HostFact) =>
		Arr.map(heading, (c) => referenceLiteral(fact[c.name], c.type, `${name}.${c.name}`))
	const input: ReferenceInput = {
		schema: {
			name: docsBase.name,
			relations: Arr.map([...stored], ([name, heading]) => ({
				name,
				columns: Arr.map(heading, (c) => ({ name: c.name, type: c.type })),
				primaryKey: [],
				keys: [],
				mutable: false
			})),
			closed: [],
			containments: []
		},
		facts: canonicalFacts(
			Rec.fromEntries(
				Arr.map(
					[...stored],
					([name, heading]) =>
						[name, Arr.map(factsOf(name), (f) => referenceRow(name, heading, f))] as const
				)
			)
		),
		params: {},
		functions: noFunctions,
		observer: unobserved
	}
	const contextFacts: SessionFacts = Rec.fromEntries(
		Arr.flatMap([...contexts], ([name, heading]) => {
			const fact = session[name]
			return fact === undefined
				? []
				: [
						[
							name,
							Rec.fromEntries(
								Arr.map(
									heading,
									(c) =>
										[
											c.name,
											literalOf(referenceLiteral(fact[c.name], c.type, `${name}.${c.name}`), c.type)
										] as const
								)
							)
						] as const
					]
		})
	)
	const answer = SessionReference.over(dag, input, contextFacts).eval(dag.roots[0], noBindings)
	return Arr.map(answer.rows, (r) =>
		Rec.fromEntries(
			Arr.map(answer.heading, (c, i) => [c.name, referenceText(r[i], c.name)] as const)
		)
	)
}

/** Rows as one answer over the head's fields: each row's texts in field order, sorted, each once. */
export const answerOf = (
	columns: ReadonlyArray<string>,
	rows: ReadonlyArray<Readonly<Record<string, string>>>
) =>
	textAnswer(
		columns,
		Arr.map(rows, (r) => Arr.map(columns, (c) => defined(r[c], `the row's ${c}`)))
	)

export const hostRows = (
	rows: ReadonlyArray<HostFact>
): ReadonlyArray<Readonly<Record<string, string>>> =>
	Arr.map(rows, (r) =>
		Rec.fromEntries(Arr.map(Rec.toEntries(r), ([field, v]) => [field, hostText(v)] as const))
	)

/** What a host case reaches, each judged by the host's own answer. */
export type HostFeature =
	| "an ordinary source"
	| "the closed source"
	| "a context source"
	| "a join"
	| "a negation that filters"
	| "a negated conjunction"
	| "a negation reading a context"
	| "a comparison that filters"
	| "an order comparison that filters"
	| "a context read with its fact"
	| "a context read without its fact"
	| "a union both rules feed"
	| "rows"
	| "no rows"

const contextsRead = (rules: ReadonlyArray<Rule>): ReadonlySet<string> => {
	const terms = Arr.flatMap(rules, (r) => [
		...Arr.flatMap([...r.matches, ...Arr.flatten(r.negations)], (o) => Rec.values(o.fields)),
		...Rec.values(r.head),
		...Arr.flatMap(r.comparisons, (c) => [c.left, c.right])
	])
	const occurrences = Arr.flatMap(rules, (r) => [...r.matches, ...Arr.flatten(r.negations)])
	return new Set([
		...Arr.flatMap(terms, (t) => (t.kind === "context" ? [t.context] : [])),
		...Arr.flatMap(occurrences, (o) => (o.source.kind === "context" ? [o.source.name] : []))
	])
}

const readsContext = (occurrences: ReadonlyArray<Occurrence>): boolean =>
	Arr.some(
		occurrences,
		(o) =>
			o.source.kind === "context" || Arr.some(Rec.values(o.fields), (t) => t.kind === "context")
	)

/** What a case reached, each judged by the host's own answer with a part of the rules taken away. */
export const featuresOf = (
	rules: Arr.NonEmptyReadonlyArray<Rule>,
	reality: HostState,
	session: ContextFacts,
	rows: number
): ReadonlyArray<HostFeature> => {
	const count = (rs: Arr.NonEmptyReadonlyArray<Rule>): number =>
		evaluateRules(docsBase, rs, reality, session).length
	const without = (part: (r: Rule) => Rule): number => {
		const [first, ...rest] = rules
		return count([part(first), ...Arr.map(rest, part)])
	}
	/** A rule with only its equality and inequality comparisons. */
	const equalitiesOf = (r: Rule): Rule => ({
		...r,
		comparisons: Arr.filter(r.comparisons, (c) => c.op === "=" || c.op === "<>")
	})
	/** An occurrence's source's name. */
	const sourceNameOf = (o: Occurrence): string => o.source.name
	const positive = Arr.flatMap(rules, (r) => r.matches)
	const joined = Arr.some(positive, (o, i) =>
		Arr.some(
			Rec.values(o.fields),
			(t) =>
				t.kind === "var" &&
				Arr.some(
					positive,
					(p, j) =>
						j !== i && Arr.some(Rec.values(p.fields), (u) => u.kind === "var" && u.name === t.name)
				)
		)
	)
	const [first, second] = rules
	const fedByBoth = second !== undefined && count([first]) < rows && count([second]) < rows
	const read = contextsRead(rules)
	const out: Array<HostFeature> = [
		...(Arr.some(positive, (o) => o.source.kind === "ordinary")
			? ["an ordinary source" as const]
			: []),
		...(Arr.some(positive, (o) => sourceNameOf(o) === "Tier")
			? ["the closed source" as const]
			: []),
		...(Arr.some(positive, (o) => o.source.kind === "context")
			? ["a context source" as const]
			: []),
		...(joined ? ["a join" as const] : []),
		...(Arr.some(rules, (r) => Arr.some(r.negations, (n) => n.length > 1))
			? ["a negated conjunction" as const]
			: []),
		...(Arr.some(rules, (r) => Arr.some(r.negations, readsContext))
			? ["a negation reading a context" as const]
			: []),
		...(Arr.some([...read], (c) => session[c] !== undefined)
			? ["a context read with its fact" as const]
			: []),
		...(Arr.some([...read], (c) => session[c] === undefined)
			? ["a context read without its fact" as const]
			: []),
		...(fedByBoth ? ["a union both rules feed" as const] : []),
		...(rows > 0 ? ["rows" as const] : ["no rows" as const])
	]
	if (without((r) => ({ ...r, negations: [] })) > rows) {
		out.push("a negation that filters")
	}
	if (without((r) => ({ ...r, comparisons: [] })) > rows) {
		out.push("a comparison that filters")
	}
	if (without(equalitiesOf) > rows) {
		out.push("an order comparison that filters")
	}
	return out
}

/**
 * The shape of a case's rules, a stratum of the draw: rules drawn whole, or a union of two rules that each select one
 * of two distinct facts of an ordinary relation the reality holds, so each rule feeds the union a row the other does
 * not: a union both rules feed, reached by construction.
 */
type Shape =
	| { readonly kind: "drawn"; readonly rules: Arr.NonEmptyReadonlyArray<Rule> }
	| {
			readonly kind: "union"
			readonly relation: string
			readonly facts: readonly [HostFact, HostFact]
	  }

const ordinaryNames: Arr.NonEmptyReadonlyArray<string> = ["Org", "Doc", "Share", "Note"]

const unionShape: Gen<Shape> = (source) => {
	const relation = source.draw(element(ordinaryNames))
	const all = allFactsOf(relation)
	const first = source.draw(element(all))
	const others = Arr.filter(all, (f) => !sameIdentity(factKey(f), factKey(first)))
	const second = source.draw(element(knownNonEmpty(others, `a second fact of ${relation}`)))
	return { kind: "union", relation, facts: [first, second] }
}

/** The variable a selecting rule binds a field to. */
const selectingVariable = (field: string): Term => ({ kind: "var", name: `x_${field}` })

/** A rule matching every field of a relation, each equal to a fact's value there: its one row is the fact. */
const selecting = (relation: string, fact: HostFact): Rule => {
	const fields = Rec.keys(kinds[relation] ?? {})
	return {
		matches: [
			{
				source: { kind: "ordinary", name: relation },
				fields: Rec.fromEntries(Arr.map(fields, (f) => [f, selectingVariable(f)] as const))
			}
		],
		negations: [],
		comparisons: Arr.map(fields, (f): Comparison => ({
			left: selectingVariable(f),
			op: "=",
			right: { kind: "literal", value: fieldValue(fact, f) }
		})),
		head: Rec.fromEntries(Arr.map(fields, (f, i) => [`h${i}`, selectingVariable(f)] as const))
	}
}

export const rulesOfShape = (shape: Shape): Arr.NonEmptyReadonlyArray<Rule> =>
	shape.kind === "drawn"
		? shape.rules
		: [selecting(shape.relation, shape.facts[0]), selecting(shape.relation, shape.facts[1])]

/** A reality holding a union shape's two facts besides its own. */
const withShape = (reality: HostState, shape: Shape): HostState => {
	if (shape.kind === "drawn") {
		return reality
	}
	const held = reality.get(shape.relation) ?? []
	const added = Arr.filter(
		shape.facts,
		(f) => !Arr.some(held, (g) => sameIdentity(factKey(g), factKey(f)))
	)
	return new Map([...reality, [shape.relation, [...held, ...added]] as const])
}

/** A host case: the rules' shape, a reality holding what the shape selects, and a session. */
interface HostCase {
	readonly shape: Shape
	readonly reality: HostState
	readonly session: ContextFacts
}

/** Any host case: drawn rules or a union shape, a reality holding what the shape selects, and a session. */
const drawnCases: Gen<HostCase> = (source) => {
	const shape = source.draw(
		oneOf([map(rulesGen, (rules): Shape => ({ kind: "drawn", rules })), unionShape])
	)
	return {
		shape,
		reality: withShape(source.draw(realityGen), shape),
		session: source.draw(sessionGen)
	}
}

/** A variable named after a field, as a constructed rule binds it. */
const fieldVar = (name: string): Term => ({ kind: "var", name })

/** The session's subject, as a rule's field reads it. */
const sessionSub: Term = { kind: "context", context: "Session", field: "sub" }

/** An occurrence of `source` binding each of `fields` to its term. */
const occurrence = (source: Source, fields: Readonly<Record<string, Term>>): Occurrence => ({
	source,
	fields
})

/** A rule of `matches` alone, its head the terms `head` names. */
const plainRule = (
	matches: Arr.NonEmptyReadonlyArray<Occurrence>,
	head: Readonly<Record<string, Term>>
): Rule => ({ matches, negations: [], comparisons: [], head })

/** A reality with `relation`'s facts `held` added, each once, and `dropped` taken away. */
const adjusted = (
	reality: HostState,
	relation: string,
	held: ReadonlyArray<HostFact>,
	dropped: ReadonlyArray<HostFact>
): HostState => {
	const same = (f: HostFact) => (g: HostFact) => sameIdentity(factKey(g), factKey(f))
	const kept = Arr.filter(reality.get(relation) ?? [], (f) => !Arr.some(dropped, same(f)))
	const added = Arr.filter(held, (f) => !Arr.some(kept, same(f)))
	return new Map([...reality, [relation, [...kept, ...added]] as const])
}

/** A drawn ordinary relation, a drawn fact of it, and a second fact of it apart from the first. */
const twoFacts: Gen<readonly [string, HostFact, HostFact]> = (source) => {
	const relation = source.draw(element(ordinaryNames))
	const all = allFactsOf(relation)
	const first = source.draw(element(all))
	const others = Arr.filter(all, (f) => !sameIdentity(factKey(f), factKey(first)))
	return [
		relation,
		first,
		source.draw(element(knownNonEmpty(others, `a second fact of ${relation}`)))
	]
}

/** A case of rules `rules` over a drawn reality adjusted by `adjust`, under the session `session` draws. */
const caseOf =
	(
		rules: Arr.NonEmptyReadonlyArray<Rule>,
		adjust: (reality: HostState) => HostState,
		session: Gen<ContextFacts>
	): Gen<HostCase> =>
	(source) => ({
		shape: { kind: "drawn", rules },
		reality: adjust(source.draw(realityGen)),
		session: source.draw(session)
	})

/**
 * A rule selecting one fact of an ordinary relation, over a reality holding it, `apart` (none, or a second fact of the
 * relation held beside it), or not holding it: one row, a comparison that filters, or no rows.
 */
const selectedCase =
	(reality: "held" | "apart" | "absent"): Gen<HostCase> =>
	(source) => {
		const [relation, fact, other] = source.draw(twoFacts)
		const held = reality === "held" ? [fact] : reality === "apart" ? [fact, other] : []
		return source.draw(
			caseOf(
				[selecting(relation, fact)],
				(r) => adjusted(r, relation, held, reality === "absent" ? [fact] : []),
				sessionGen
			)
		)
	}

/** The ordinary relations' fields of an ordered kind, each a field a rule compares by `<`. */
const orderedFields: Arr.NonEmptyReadonlyArray<readonly [string, string]> = [
	["Org", "plan"],
	["Doc", "words"],
	["Note", "no"]
]

/** Every field of `relation` bound to the variable named after it. */
const everyField = (relation: string): Readonly<Record<string, Term>> =>
	Rec.fromEntries(Arr.map(Rec.keys(kindsOf(relation)), (f) => [f, fieldVar(f)] as const))

/**
 * A rule reading an ordinary relation's every field and comparing one ordered field below a held fact's value there:
 * the comparison takes the fact away, so it filters, by its order alone.
 */
const orderFilteredCase: Gen<HostCase> = (source) => {
	const [relation, field] = source.draw(element(orderedFields))
	const fact = source.draw(element(allFactsOf(relation)))
	return source.draw(
		caseOf(
			[
				{
					...plainRule([occurrence({ kind: "ordinary", name: relation }, everyField(relation))], {
						h0: fieldVar(field)
					}),
					comparisons: [
						{
							left: fieldVar(field),
							op: "<",
							right: { kind: "literal", value: fieldValue(fact, field) }
						}
					]
				}
			],
			(r) => adjusted(r, relation, [fact], []),
			sessionGen
		)
	)
}

/**
 * A rule reading an ordinary relation's every field and negating its held fact, each field at the fact's value: no row
 * survives the fact. The negation binds literals where the read binds variables, so no match implies it (a negation
 * of the read's own terms is an arm grizzle refuses, host.ts impliedNegation).
 */
const negationFilteredCase: Gen<HostCase> = (source) => {
	const [relation, fact] = source.draw(twoFacts)
	const read = occurrence({ kind: "ordinary", name: relation }, everyField(relation))
	const held = occurrence(
		{ kind: "ordinary", name: relation },
		Rec.fromEntries(
			Arr.map(
				Rec.keys(kindsOf(relation)),
				(f) => [f, { kind: "literal", value: fieldValue(fact, f) }] as const
			)
		)
	)
	return source.draw(
		caseOf(
			[
				{
					...plainRule([read], {
						h0: fieldVar(Arr.headNonEmpty(knownNonEmpty(Rec.keys(kindsOf(relation)), "a field")))
					}),
					negations: [[held]]
				}
			],
			(r) => adjusted(r, relation, [fact], []),
			sessionGen
		)
	)
}

/** A session holding the Session context's fact, and one holding none of it, each with its tenant as drawn. */
const withSession = (held: boolean): Gen<ContextFacts> =>
	map(sessionGen, (session) => {
		const rest = Rec.remove(session, "Session")
		return held ? { ...rest, Session: { sub: Arr.headNonEmpty(pools.sub) } } : rest
	})

/** Doc read at its document `doc`, bound to the variable doc0. */
const docRead = occurrence({ kind: "ordinary", name: "Doc" }, { doc: fieldVar("doc0") })

/**
 * The cases that reach each feature on every draw: a selected fact held (rows, an ordinary source), held beside another
 * (a comparison that filters), or absent (no rows); Tier read (the closed source); Session read (a context source);
 * Doc joined to its shares by its document (a join); Doc's documents without a share and a note of it (a negated
 * conjunction), or without a share of the session's subject (a negation reading a context); the shares of the
 * session's subject, under a session holding it and one holding none; a negated occurrence of the read itself; a
 * comparison below a held fact's ordered field; and a union of two rules each selecting a fact the other does not.
 */
const caseAt = (feature: HostFeature): Gen<HostCase> => {
	switch (feature) {
		case "an ordinary source":
		case "rows":
			return selectedCase("held")
		case "no rows":
			return selectedCase("absent")
		case "a comparison that filters":
			return selectedCase("apart")
		case "the closed source":
			return caseOf(
				[
					plainRule([occurrence({ kind: "closed", name: "Tier" }, { id: fieldVar("tier0") })], {
						h0: fieldVar("tier0")
					})
				],
				(r) => r,
				sessionGen
			)
		case "a context source":
			return caseOf(
				[
					plainRule([occurrence({ kind: "context", name: "Session" }, { sub: fieldVar("sub0") })], {
						h0: fieldVar("sub0")
					})
				],
				(r) => r,
				sessionGen
			)
		case "a join":
			return caseOf(
				[
					plainRule(
						[docRead, occurrence({ kind: "ordinary", name: "Share" }, { doc: fieldVar("doc0") })],
						{ h0: fieldVar("doc0") }
					)
				],
				(r) => r,
				sessionGen
			)
		case "a negated conjunction":
			return caseOf(
				[
					{
						...plainRule([docRead], { h0: fieldVar("doc0") }),
						negations: [
							[
								occurrence({ kind: "ordinary", name: "Share" }, { doc: fieldVar("doc0") }),
								occurrence({ kind: "ordinary", name: "Note" }, { doc: fieldVar("doc0") })
							]
						]
					}
				],
				(r) => r,
				sessionGen
			)
		case "a negation reading a context":
			return caseOf(
				[
					{
						...plainRule([docRead], { h0: fieldVar("doc0") }),
						negations: [
							[
								occurrence(
									{ kind: "ordinary", name: "Share" },
									{ doc: fieldVar("doc0"), user: sessionSub }
								)
							]
						]
					}
				],
				(r) => r,
				sessionGen
			)
		case "a context read with its fact":
		case "a context read without its fact":
			return caseOf(
				[
					plainRule(
						[
							occurrence(
								{ kind: "ordinary", name: "Share" },
								{ doc: fieldVar("doc0"), user: sessionSub }
							)
						],
						{ h0: fieldVar("doc0") }
					)
				],
				(r) => r,
				withSession(feature === "a context read with its fact")
			)
		case "a negation that filters":
			return negationFilteredCase
		case "an order comparison that filters":
			return orderFilteredCase
		case "a union both rules feed":
			return (source) => {
				const shape = source.draw(unionShape)
				return {
					shape,
					reality: withShape(source.draw(realityGen), shape),
					session: source.draw(sessionGen)
				}
			}
	}
}

/** Host cases, aimed at each feature by a case constructed to reach it (caseAt). */
export const caseGen: Aimed<HostCase, HostFeature> = aimed(drawnCases, {
	"an ordinary source": caseAt("an ordinary source"),
	"the closed source": caseAt("the closed source"),
	"a context source": caseAt("a context source"),
	"a join": caseAt("a join"),
	"a negation that filters": caseAt("a negation that filters"),
	"a negated conjunction": caseAt("a negated conjunction"),
	"a negation reading a context": caseAt("a negation reading a context"),
	"a comparison that filters": caseAt("a comparison that filters"),
	"an order comparison that filters": caseAt("an order comparison that filters"),
	"a context read with its fact": caseAt("a context read with its fact"),
	"a context read without its fact": caseAt("a context read without its fact"),
	"a union both rules feed": caseAt("a union both rules feed"),
	rows: caseAt("rows"),
	"no rows": caseAt("no rows")
})

/** A world the membership property reads: a reality and a session. */
type World = Omit<HostCase, "shape">

/** What the membership property draws: a reality and a session. */
const drawnWorlds: Gen<World> = (source) => ({
	reality: source.draw(realityGen),
	session: source.draw(sessionGen)
})

/** The situations the membership property must reach. */
const membershipSituations = ["a member", "a non-member"] as const

/**
 * A world whose member's writable Doc, the tenant's documents, holds a member and a non-member: a session holding a
 * tenant, and a reality holding a document of the tenant's organization beside one of another.
 */
const tenantWorld: Gen<World> = (source) => {
	const seat = source.draw(int(1, pools.org.length))
	const tenant = defined(pools.org[seat - 1], "the tenant's organization")
	const other = defined(pools.org[seat % pools.org.length], "another organization")
	const ofOrg = (org: HostValue) =>
		knownNonEmpty(
			Arr.filter(allFactsOf("Doc"), (f) => f["org"] === org),
			`a document of ${valueText(org)}`
		)
	const facts = [source.draw(element(ofOrg(tenant))), source.draw(element(ofOrg(other)))]
	return {
		reality: adjusted(source.draw(realityGen), "Doc", facts, []),
		session: { ...source.draw(sessionGen), Tenant: { org: tenant, seats: seat } }
	}
}

/** Worlds, aimed at both situations by one whose member's writable Doc holds a member and a non-member. */
export const worldGen: Aimed<World, (typeof membershipSituations)[number]> = aimed(drawnWorlds, {
	"a member": tenantWorld,
	"a non-member": tenantWorld
})

/** The documents base built as an application builds it, and the values its rules match. */
const docsBuilt = await buildBase(docsBase, "docs").pipe(Effect.orDie, Effect.runPromise)

export const docsSources = sourcesOf(docsBuilt)

export const schema = docsBuilt.base

export const described = (x: unknown): string => Formatter.format(x)

/** A model state over the documents worlds holding `reality`; nothing else of it is read here. */
export const stateOf = (reality: HostState): ModelState => ({
	install: docsInstall,
	names: {
		installation: identity.schema(parsedSchemaName("docs")),
		schema: "docs",
		levels: [identity.schema(parsedSchemaName("docs"))],
		tables: {},
		columns: {},
		primaryKeys: {},
		laws: [],
		domains: {},
		patterns: {},
		codes: {},
		keys: {},
		roles: {},
		logins: {}
	},
	host: { relations: [], laws: [] },
	roles: installedRoles(docsInstall),
	reality,
	sessions: [],
	connections: [],
	tampered: [],
	version: 0,
	loginsCreated: Rec.fromEntries(Arr.map(docsInstall.logins, (l) => [l.name, 0] as const)),
	migrations: { kind: "applied" }
})

/** Each writable query entry of the documents worlds: its role, its name, and its target's name. */
export const writableEntries = Object.freeze(
	Arr.flatMap(docsInstall.roles, (role) =>
		Arr.flatMap(Rec.toEntries(role.entries), ([name, entry]) => {
			const c = classifyEntry(docsBase, entry)
			return entry.kind === "query" && c.kind === "writable"
				? [{ role: role.name, name, target: c.target, head: c.head }]
				: []
		})
	)
)

/** Every nonempty set of a heading's fields, the heading cut to its first five. */
export const fieldSets = (
	heading: ReadonlyArray<FieldSpec>
): ReadonlyArray<ReadonlyArray<FieldSpec>> => {
	const none: ReadonlyArray<ReadonlyArray<FieldSpec>> = [[]]
	return Arr.filter(
		Arr.reduce(heading.slice(0, 5), none, (sets, f) => [
			...sets,
			...Arr.map(sets, (set) => [...set, f])
		]),
		(set) => set.length > 0
	)
}

/** One scan of every Doc field, each a variable of its own name. */
const docScan: Rule["matches"][number] = {
	source: { kind: "ordinary", name: "Doc" },
	fields: {
		doc: { kind: "var", name: "v_doc" },
		org: { kind: "var", name: "v_org" },
		owner: { kind: "var", name: "v_owner" },
		words: { kind: "var", name: "v_words" }
	}
}

/** The documents base's Doc fields but words, the field the union's arms are told apart by. */
const armFields: ReadonlyArray<FieldSpec> = Arr.filter(
	Option.getOrThrowWith(
		Arr.findFirst(docsBase.relations, (r) => r.name === "Doc"),
		() => new Error("the documents base's Doc")
	).fields,
	(f) => f.name !== "words"
)

/** A head term of a Doc field in one arm: the field's scan variable, or a literal of its domain's pool. */
const armTermGen = (field: FieldSpec): Gen<Term> =>
	oneOf<Term>([
		constant({ kind: "var", name: `v_${field.name}` }),
		map(element(pool(docsBase, field.domain)), (value): Term => ({ kind: "literal", value }))
	])

/** An arm of the union: a scan of Doc, its head every field but words drawn (armTermGen), words the arm's separator. */
const armGen =
	(separator: number): Gen<Rule> =>
	(source) => ({
		matches: [docScan],
		negations: [],
		comparisons: [],
		head: {
			...Rec.fromEntries(Arr.map(armFields, (f) => [f.name, source.draw(armTermGen(f))] as const)),
			words: { kind: "literal", value: separator }
		}
	})

/**
 * An installation whose one role reads Doc through a union of two arms told apart by words, 0 in the first and 1 in
 * the second, every other field of each arm's head its scan variable or a literal: one arm's own key may miss the other
 * arm, so only the whole heading's minimization keys the union, as (doc, org, words) keys the union of every Doc by
 * doc where words is 0 and one row per org where words is 1, though no one arm's key beside the separator is.
 */
const unionAcrossArmsGen: Gen<InstallSpec> = (source) =>
	installSpec({
		base: docsBase,
		roles: [
			{
				name: "alpha",
				entries: {
					View0: { kind: "query", rules: [source.draw(armGen(0)), source.draw(armGen(1))] }
				},
				write: []
			}
		],
		logins: [{ name: "web", roles: ["alpha"] }]
	})

/**
 * The situations the keys property must reach: both verdicts; a view arm its own negation empties and a union of
 * identical arms, two forms outside the class of keys grizzle commits to prove; each reason a semantic key holds
 * beyond the committed rules; a key grizzle proves beyond that class; and a key of the plain semantics it does not
 * prove outside it.
 */
export const keysSituations = [
	"a key",
	"no key",
	"an arm its own negation empties",
	"a union of identical arms",
	"a key of a view with no row",
	"a key by derivation",
	"a key of arms told apart by a negation",
	"a key of arms told apart by a keyed row",
	"a proof beyond the committed class",
	"a missed proof outside the committed class"
] as const

type KeysSituation = (typeof keysSituations)[number]

/** The situation each reason a semantic key holds beyond the committed rules reaches (session/keys.ts SemanticKey). */
export const keyReason: Readonly<Record<Exclude<SemanticKey, "committed">, KeysSituation>> = {
	"no row": "a key of a view with no row",
	derived: "a key by derivation",
	apart: "a key of arms told apart by a negation",
	keyed: "a key of arms told apart by a keyed row"
}

/** An installation whose one role `keeper` holds `entries`. */
const keeperOf = (entries: InstallSpec["roles"][number]["entries"]): InstallSpec =>
	installSpec({
		base: docsBase,
		roles: [{ name: "keeper", entries, write: [] }],
		logins: [{ name: "web", roles: ["keeper"] }]
	})

/**
 * An installation whose one role holds Doc whole: of its heading's field sets, its doc is a key, and its words, which
 * any number of documents share, is none.
 */
const wholeDoc: InstallSpec = keeperOf({ Doc: { kind: "whole", relation: "Doc" } })

/** A variable of a constructed view. */
const v = (name: string): Term => ({ kind: "var", name })

/** One organization, by its id. */
const oneOrg: Term = { kind: "literal", value: Arr.headNonEmpty(pools.org) }

/**
 * A view of shares beside one organization that does not stand: it matches a share and the organization and negates
 * the two together at the terms it matches them at, so it has no row, and each of its field sets is a key of it. The
 * negation is a conjunction: a negation of one relation at a match's own terms is a vacuous arm grizzle refuses
 * (check/checker.ts #vacuous), and a conjunction of such occurrences is no one negated relation, so it stands.
 */
const selfNegated: InstallSpec = keeperOf({
	View0: {
		kind: "query",
		rules: [
			{
				matches: [
					{
						source: { kind: "ordinary", name: "Share" },
						fields: { doc: v("v_doc"), user: v("v_user") }
					},
					{ source: { kind: "ordinary", name: "Org" }, fields: { id: oneOrg, plan: v("w_plan") } }
				],
				negations: [
					[
						{ source: { kind: "ordinary", name: "Share" }, fields: { doc: v("v_doc") } },
						{ source: { kind: "ordinary", name: "Org" }, fields: { id: oneOrg } }
					]
				],
				comparisons: [],
				head: { doc: v("v_doc"), plan: v("w_plan") }
			}
		]
	}
})

/** Org read at its id with its plan. */
const orgPlan: Occurrence = {
	source: { kind: "ordinary", name: "Org" },
	fields: { id: v("v_id"), plan: v("v_plan") }
}

/** A view arm of each organization's plan where a document `named` reads names it. */
const namedPlan = (named: Readonly<Record<string, Term>>): Rule => ({
	matches: [orgPlan, { source: { kind: "ordinary", name: "Doc" }, fields: named }],
	negations: [],
	comparisons: [],
	head: { id: v("v_id"), plan: v("v_plan") }
})

/** A view arm of 0 for an organization with a document of its id, where no document `negated` reads is. */
const zeroPlan = (negated: Readonly<Record<string, Term>>): Rule => ({
	matches: [orgPlan, { source: { kind: "ordinary", name: "Doc" }, fields: { doc: v("v_id") } }],
	negations: [[{ source: { kind: "ordinary", name: "Doc" }, fields: negated }]],
	comparisons: [],
	head: { id: v("v_id"), plan: { kind: "literal", value: 0 } }
})

/**
 * A view of each organization's plan where a document names it, and of 0 for an organization with a document of its
 * id where none names it: no head field tells its arms apart, but the second negates what the first matches at the
 * same id, so the id keys the union, a key grizzle proves beyond the committed class (the rotating stream's case 277).
 */
const toldApart: InstallSpec = keeperOf({
	View0: { kind: "query", rules: [namedPlan({ org: v("v_id") }), zeroPlan({ org: v("v_id") })] }
})

/** Words 0, a literal of the documents base. */
const noWords: Term = { kind: "literal", value: 0 }

/**
 * The view toldApart reads at the documents of words 0: each organization's plan where a document of words 0 names it,
 * and 0 for an organization with a document of its id where none of words 0 does. The second's negation fixes words
 * to the literal the first's match fixes it to, so it refuses every row the first holds at the id (an absence of Doc's
 * rows at words 0, ir/keys.ts AbsentSeparation, which tells arms apart by a negation fixing literals since grizzle
 * a64458cd6), and the id keys the union, a key grizzle proves beyond the committed class.
 */
const toldApartAtWords: InstallSpec = keeperOf({
	View0: {
		kind: "query",
		rules: [
			namedPlan({ org: v("v_id"), words: noWords }),
			zeroPlan({ org: v("v_id"), words: noWords })
		]
	}
})

/** A view arm of each document whose words is `words`, its doc and its words. */
const docOfWords = (words: number): Rule => ({
	matches: [
		{
			source: { kind: "ordinary", name: "Doc" },
			fields: { doc: v("v_doc"), words: { kind: "literal", value: words } }
		}
	],
	negations: [],
	comparisons: [],
	head: { doc: v("v_doc"), words: { kind: "literal", value: words } }
})

/**
 * A view of each document where its words is 0 and where its words is 1: read by its doc, no field it binds tells its
 * arms apart, but both read Doc at its key doc, fixing its words to different literals, and the one document at a doc
 * holds one word count, so the doc keys the union (a keyed row, ir/keys.ts KeyedSeparation), a key grizzle proves
 * beyond the committed class (the rotating stream's seed 0xc2585596, case 226).
 */
const toldApartByKey: InstallSpec = keeperOf({
	View0: { kind: "query", rules: [docOfWords(0), docOfWords(1)] }
})

/** A view arm of each document and its organization, which its document keys. */
const docOrgArm: Rule = {
	matches: [
		{ source: { kind: "ordinary", name: "Doc" }, fields: { doc: v("v_doc"), org: v("w_org") } }
	],
	negations: [],
	comparisons: [],
	head: { doc: v("v_doc"), org_via: v("w_org") }
}

/**
 * A view of one arm twice: under set semantics one arm, which its document keys, though no head field tells its arms apart;
 * grizzle, which commits to keys of separated arms, proves none (reds/union-identical-arms.txt).
 */
const twinArms: InstallSpec = keeperOf({ View0: { kind: "query", rules: [docOrgArm, docOrgArm] } })

/** The installation that reaches a situation, each built for it. */
const keysAt = (situation: KeysSituation): InstallSpec => {
	switch (situation) {
		case "a key":
		case "no key":
			return wholeDoc
		case "an arm its own negation empties":
		case "a key of a view with no row":
			return selfNegated
		case "a key of arms told apart by a negation":
			return toldApartAtWords
		case "a proof beyond the committed class":
			return toldApart
		case "a key of arms told apart by a keyed row":
			return toldApartByKey
		case "a union of identical arms":
		case "a key by derivation":
		case "a missed proof outside the committed class":
			return twinArms
	}
}

/** The structural situations an installation's views hold: an arm negating one of its own matches, identical arms. */
export const viewSituations = (install: InstallSpec): ReadonlyArray<KeysSituation> => {
	const rules = Arr.flatMap(install.roles, (role) =>
		Arr.flatMap(Rec.values(role.entries), (e) => (e.kind === "query" ? [e.rules] : []))
	)
	const selfNegating = Arr.some(rules, (rs) =>
		Arr.some(rs, (r) =>
			Arr.some(r.negations, (n) =>
				Arr.every(n, (o) =>
					Arr.some(
						r.matches,
						(m) =>
							deepEquals(m.source, o.source) &&
							Arr.every(Rec.toEntries(o.fields), ([f, t]) => deepEquals(m.fields[f], t))
					)
				)
			)
		)
	)
	const twins = Arr.some(rules, (rs) =>
		Arr.some(rs, (r, i) => Arr.some(rs.slice(i + 1), (q) => deepEquals(q, r)))
	)
	return [
		...(selfNegating ? (["an arm its own negation empties"] as const) : []),
		...(twins ? (["a union of identical arms"] as const) : [])
	]
}

/**
 * A drawn installation of the documents base, or a union of Doc told apart across its arms (unionAcrossArmsGen); aimed
 * at both verdicts by an installation holding Doc whole (wholeDoc), and at each view situation by a view built for it
 * (keysAt).
 */
export const keysSpace: Aimed<InstallSpec, KeysSituation> = aimed(
	oneOf([installGen(docsBase), unionAcrossArmsGen]),
	{
		"a key": constant(keysAt("a key")),
		"no key": constant(keysAt("no key")),
		"an arm its own negation empties": constant(keysAt("an arm its own negation empties")),
		"a union of identical arms": constant(keysAt("a union of identical arms")),
		"a key of a view with no row": constant(keysAt("a key of a view with no row")),
		"a key by derivation": constant(keysAt("a key by derivation")),
		"a key of arms told apart by a negation": constant(
			keysAt("a key of arms told apart by a negation")
		),
		"a key of arms told apart by a keyed row": constant(
			keysAt("a key of arms told apart by a keyed row")
		),
		"a proof beyond the committed class": constant(keysAt("a proof beyond the committed class")),
		"a missed proof outside the committed class": constant(
			keysAt("a missed proof outside the committed class")
		)
	}
)

/** Visit read at its no and its seq, each a variable of its own name. */
const visitScan: Occurrence = {
	source: { kind: "ordinary", name: "Visit" },
	fields: { no: v("v_no"), seq: v("v_seq") }
}

/** An integer literal of the documents base. */
const integer = (value: number): Term => ({ kind: "literal", value })

/** An arm of every Visit's seq beside no 0: its seq keys it, its no a literal. */
const everyVisit: Rule = {
	matches: [visitScan],
	negations: [],
	comparisons: [],
	head: { no: integer(0), seq: v("v_seq") }
}

/**
 * An arm of Visit where its no equals `first` and equals `second`, in that order: where the two differ no binding holds
 * both and it has no row; where they agree it fixes no to the one constant.
 */
const fixedVisit = (first: number, second: number): Rule => ({
	matches: [visitScan],
	negations: [],
	comparisons: [
		{ left: v("v_no"), op: "=", right: integer(first) },
		{ left: v("v_no"), op: "=", right: integer(second) }
	],
	head: { no: v("v_no"), seq: v("v_seq") }
})

/** A case of the fixing box: a union of every Visit's seq beside no 0 (everyVisit) and of Visit fixed twice (fixedVisit). */
interface FixingCase {
	/** The constants the second arm's equalities fix its no to, in the order it states them. */
	readonly constants: readonly [number, number]
	/** Whether the union lists the arm fixed twice first. */
	readonly fixedFirst: boolean
	/** The union, a query entry over the documents base. */
	readonly entry: EntrySpec
}

/** What a case of the fixing box reaches: an arm fixing Visit's no to two constants, or to one constant twice. */
export type FixingSituation =
	| "an arm fixing one variable to two constants"
	| "an arm fixing one variable to one constant twice"

/** A constant of the fixing box: 0, which the every Visit arm fixes its no to, or 1. */
const fixingConstant = element([0, 1])

/**
 * The fixing box: the union of everyVisit and fixedVisit at each pair of 0 and 1, so at either order of two different
 * constants, the two arms in either order (8 cases). Where the constants differ the arm fixed twice has no row and the
 * union's seq keys it, as it keys every Visit's seq beside no 0; where both are 0 seq keys it, no fixed to 0 in both
 * arms; where both are 1 its arms are told apart by no alone.
 */
export const fixingBox = finite((source): FixingCase => {
	const first = source.draw(fixingConstant)
	const second = source.draw(fixingConstant)
	const fixedFirst = source.draw(boolean)
	const fixed = fixedVisit(first, second)
	return {
		constants: [first, second],
		fixedFirst,
		entry: { kind: "query", rules: fixedFirst ? [fixed, everyVisit] : [everyVisit, fixed] }
	}
})
