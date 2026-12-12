/** What the properties of theory.test.ts read: its spaces, models and helpers. */

import { defined } from "@bjornpagen/testing/assert"
import {
	type Aimed,
	aimed,
	array,
	boolean,
	constant,
	element,
	type Gen,
	int,
	map,
	shuffled,
	subarray,
	weighted
} from "@bjornpagen/testing/gen"
import type { Need } from "@bjornpagen/testing/property"
import type { Source } from "@bjornpagen/testing/source"
import { bigint } from "@bjornpagen/testing/values"
import { Array as Arr, Effect, Option, Order, Record as Rec } from "effect"
import { type Theory } from "#compiler/analysis/theory/theory.ts"
import { type LawId } from "#compiler/core/ids.ts"
import type { FieldDesc } from "#compiler/ir/desc.ts"
import { type Roster, rosterOf } from "#compiler/ir/scalar.ts"
import { isNaturalDesc } from "#compiler/scalar/natural.ts"
import { fixtureNeedBudget } from "#test/support/budgets.ts"
import * as G from "#test/support/fixtures/golden/work.ts"
import {
	check,
	closed,
	closedRelation,
	contained,
	eq,
	f,
	field,
	key,
	mirrors,
	mutable,
	ne,
	on,
	relation,
	type SchemaDesc,
	type AuthoredStatementDesc as StatementDesc
} from "#test/support/fixtures/ir/desc.ts"
import * as W from "#test/support/fixtures/ir/work.ts"
import { idDesc } from "#test/support/ids.ts"
import {
	defaultSchemaLimits,
	fullDataSwarm,
	type GenSchema,
	resolveSchema,
	schemaDesc,
	schemaSketchGen
} from "#test/support/oracle/gen/schema.ts"
import { type HostFacts, uuidOf } from "#test/support/unit/analysis/theory/support.ts"
import {
	declaredGen,
	type DeclaredSketch,
	numericGen,
	textGen
} from "#test/support/unit/ir/types.ts"
import {
	type EvidencedTestTheory,
	noImmediate,
	theoryUnder,
	violated
} from "#test/unit/analysis/logical/support.ts"

const lawsOf = (t: Theory, shape: string) => Arr.filter(t.laws, (l) => l.shape === shape)

const lawOf = (t: Theory, shape: string, relation: string) =>
	Option.getOrThrow(
		Arr.findFirst(
			t.laws,
			(l) => l.shape === shape && l.detail.kind === "key" && l.detail.relation === relation
		)
	).id

/**
 * The violations of every law, each law's rows sorted, as a map compared whole: the laws a state violates, each with
 * exactly its witnesses.
 */
export const violatedSorted = (
	t: EvidencedTestTheory,
	facts: HostFacts
): ReadonlyMap<LawId, ReadonlyArray<ReadonlyArray<unknown>>> =>
	new Map(Arr.map([...violated(t, facts)], ([law, rows]) => [law, Arr.sort(rows, byText)]))

/** Rows by their values' text, joined by NUL. */
export const byText: Order.Order<ReadonlyArray<unknown>> = Order.mapInput(
	Order.String,
	(row: ReadonlyArray<unknown>) => Arr.join(Arr.map(row, String), "\u0000")
)

export type RangeFeature = "no range field" | "one range field" | "several range fields"

/**
 * A field's base carrier, as a containment's pairing keeps it in one class (scalar/compute/types.ts sameCarrier): its
 * carrier with its domains stripped at every level, natural's among them, a closed id's or a set's roster, a range's
 * endpoint as declared, domain and all, a vector's dimensions; never a numeric's typmod or a text's refinement.
 */
export const carrierOf = (desc: FieldDesc): string => {
	switch (desc.kind) {
		case "pg":
			return desc.type
		case "numeric":
		case "exact":
		case "computedNumeric":
		case "bytea":
		case "refinedBytea":
		case "sha256":
		case "uuid":
		case "text":
		case "pattern":
		case "callPattern":
			return desc.kind
		case "domain":
			return carrierOf(desc.base)
		case "closedId":
		case "bit":
			return `${desc.kind} of ${desc.roster}`
		case "range":
			return `range over ${endpointOf(desc.endpoint)}`
		case "vector":
			return `vector(${desc.dimensions})`
		case "search":
			return `search document under ${desc.configuration}`
		case "variant":
			return `variant ${desc.name}`
	}
}

/** A range's endpoint as its SQL type names it: a domain's name over its base, which a range over its base is not. */
const endpointOf = (desc: FieldDesc): string =>
	desc.kind === "domain" ? `domain ${desc.name} over ${endpointOf(desc.base)}` : carrierOf(desc)

/**
 * A drawn type's names, each a side's own: a domain `C<side><depth>` but natural, the builtin, and a roster `R<side>`,
 * so two sides share a domain or a roster exactly when one is the other's twin.
 */
const sided = (sketch: DeclaredSketch, side: string): DeclaredSketch => {
	const rename = (desc: FieldDesc, depth: number): FieldDesc => {
		switch (desc.kind) {
			case "domain":
				return isNaturalDesc(desc)
					? desc
					: { ...desc, name: `C${side}${depth}`, base: rename(desc.base, depth + 1) }
			case "closedId":
			case "bit":
				return { ...desc, roster: `R${side}` }
			case "range":
				return { ...desc, endpoint: rename(desc.endpoint, depth + 1) }
			case "variant":
			case "pg":
			case "numeric":
			case "exact":
			case "computedNumeric":
			case "bytea":
			case "refinedBytea":
			case "sha256":
			case "uuid":
			case "text":
			case "pattern":
			case "callPattern":
			case "vector":
			case "search":
				return desc
		}
	}
	return {
		desc: rename(sketch.desc, 0),
		rosters: Rec.fromEntries(
			Arr.map(Rec.values(sketch.rosters), (handles) => [`R${side}`, handles])
		)
	}
}

/** How the contained side's type is drawn against the containing side's. */
type Pairing =
	| "a twin"
	| "another typmod or refinement"
	| "another roster"
	| "a domain over it or its base"
	| "drawn apart"

/**
 * The type one domain level from `a`: a domain's base, or a domain `Cb` of its own over any other type a domain
 * is over; undefined for a set, which no domain is over.
 */
const refinementOf = (a: DeclaredSketch): DeclaredSketch | undefined => {
	if (a.desc.kind === "domain") {
		return { desc: a.desc.base, rosters: a.rosters }
	}
	return a.desc.kind === "bit"
		? undefined
		: {
				desc: { kind: "domain", name: "Cb", base: a.desc, predicate: undefined, facts: [] },
				rosters: a.rosters
			}
}

/**
 * The contained side's type: its twin; another typmod or refinement of it; its roster's handles under a roster of its
 * own; a domain over it, or its base where it is a domain, natural's int8 among them; or a type drawn apart.
 */
const pairedGen = (a: DeclaredSketch): Gen<readonly [Pairing, DeclaredSketch]> =>
	weighted([
		[1, constant(["a twin", a] as const)],
		[
			1,
			(): readonly [Pairing, DeclaredSketch] => {
				const refined = refinementOf(a)
				return refined === undefined ? ["a twin", a] : ["a domain over it or its base", refined]
			}
		],
		[
			1,
			(source): readonly [Pairing, DeclaredSketch] => {
				switch (a.desc.kind) {
					case "numeric":
						return ["another typmod or refinement", { desc: source.draw(numericGen), rosters: {} }]
					case "text":
						return ["another typmod or refinement", { desc: source.draw(textGen), rosters: {} }]
					case "closedId":
					case "bit":
						return ["another roster", sided(a, "b")]
					case "variant":
					case "pg":
					case "exact":
					case "computedNumeric":
					case "bytea":
					case "refinedBytea":
					case "sha256":
					case "uuid":
					case "pattern":
					case "callPattern":
					case "domain":
					case "range":
					case "vector":
					case "search":
						return ["a twin", a]
				}
			}
		],
		[2, map(declaredGen, (b): readonly [Pairing, DeclaredSketch] => ["drawn apart", sided(b, "b")])]
	])

export type ClassFeature = "one carrier" | Pairing | "another carrier"

export const t = theoryUnder(W.WorkDesc, noImmediate)

/** The law a statement of Work declares from `from` into `to`. */
const containedOf = (from: string, to: string) =>
	Option.getOrThrowWith(
		Arr.findFirst(
			t.laws,
			(l) =>
				l.shape === "contained" &&
				l.source.kind === "contained" &&
				l.detail.kind === "containment" &&
				l.detail.from.relation === from &&
				l.detail.to.relation === to
		),
		() => new Error(`Work declares a containment from ${from} into ${to}`)
	).id

/**
 * Work's laws, each read from the statement that declares it, as a function from facts to its witnesses: a primary
 * key's values two distinct facts share; a containment's source values its target lacks, over each side's selection;
 * each kind's arm into its kind's tasks and each kind's tasks into its arm, its mirrors; Cents' values below zero.
 */
type Facts = Readonly<Record<string, ReadonlyArray<Readonly<Record<string, unknown>>>>>

const factsOf = (facts: Facts, relation: string) => facts[relation] ?? []

const textOf = (value: unknown): string => (typeof value === "bigint" ? `${value}n` : String(value))

const shared = (relation: string, field: string) => (facts: Facts) =>
	Arr.flatMap(
		Arr.dedupe(Arr.map(factsOf(facts, relation), (fact) => textOf(fact[field]))),
		(value) => {
			const holding = Arr.filter(factsOf(facts, relation), (fact) => textOf(fact[field]) === value)
			const [first] = holding
			return holding.length > 1 && first !== undefined ? [[first[field]]] : []
		}
	)

type Side = Readonly<{ relation: string; field: string }>

const lacking =
	(from: Side, to: Side, fromKind: string | undefined, toKind: string | undefined) =>
	(facts: Facts) => {
		const read = (side: Side, kind: string | undefined) =>
			Arr.filter(
				factsOf(facts, side.relation),
				(fact) => kind === undefined || fact["kind"] === kind
			)
		const targets = new Set(Arr.map(read(to, toKind), (fact) => textOf(fact[to.field])))
		const sources = read(from, fromKind)
		return Arr.flatMap(
			Arr.dedupe(Arr.map(sources, (fact) => textOf(fact[from.field]))),
			(value) => {
				const fact = Arr.findFirst(sources, (f) => textOf(f[from.field]) === value)
				return targets.has(value) || Option.isNone(fact) ? [] : [[fact.value[from.field]]]
			}
		)
	}

type LawName =
	| "Account's key"
	| "Task's key"
	| "AutomaticTask's key"
	| "ManualTask's key"
	| "TaskNote's key"
	| "a task's account"
	| "a note's task"
	| "the Automatic arm"
	| "the Manual arm"
	| "Automatic's reverse"
	| "Manual's reverse"
	| "Cents"

export const model: ReadonlyArray<
	readonly [LawName, LawId, (facts: Facts) => ReadonlyArray<ReadonlyArray<unknown>>]
> = [
	["Account's key", lawOf(t, "pk", "Account"), shared("Account", "id")],
	["Task's key", lawOf(t, "pk", "Task"), shared("Task", "id")],
	["AutomaticTask's key", lawOf(t, "pk", "AutomaticTask"), shared("AutomaticTask", "task")],
	["ManualTask's key", lawOf(t, "pk", "ManualTask"), shared("ManualTask", "task")],
	["TaskNote's key", lawOf(t, "pk", "TaskNote"), shared("TaskNote", "task")],
	[
		"a task's account",
		containedOf("Task", "Account"),
		lacking(
			{ relation: "Task", field: "account" },
			{ relation: "Account", field: "id" },
			undefined,
			undefined
		)
	],
	[
		"a note's task",
		containedOf("TaskNote", "Task"),
		lacking(
			{ relation: "TaskNote", field: "task" },
			{ relation: "Task", field: "id" },
			undefined,
			undefined
		)
	],
	[
		"the Automatic arm",
		containedOf("AutomaticTask", "Task"),
		lacking(
			{ relation: "AutomaticTask", field: "task" },
			{ relation: "Task", field: "id" },
			undefined,
			"Automatic"
		)
	],
	[
		"the Manual arm",
		containedOf("ManualTask", "Task"),
		lacking(
			{ relation: "ManualTask", field: "task" },
			{ relation: "Task", field: "id" },
			undefined,
			"Manual"
		)
	],
	[
		"Automatic's reverse",
		containedOf("Task", "AutomaticTask"),
		lacking(
			{ relation: "Task", field: "id" },
			{ relation: "AutomaticTask", field: "task" },
			"Automatic",
			undefined
		)
	],
	[
		"Manual's reverse",
		containedOf("Task", "ManualTask"),
		lacking(
			{ relation: "Task", field: "id" },
			{ relation: "ManualTask", field: "task" },
			"Manual",
			undefined
		)
	],
	[
		"Cents",
		defined(lawsOf(t, "domain")[0]).id,
		(facts) =>
			Arr.map(
				Arr.dedupe(
					Arr.flatMap(factsOf(facts, "AutomaticTask"), (fact) => {
						const budget = fact["budget"]
						return typeof budget === "bigint" && budget < 0n ? [budget] : []
					})
				),
				(budget) => [budget]
			)
	]
]

/** Up to three distinct facts of each relation over small domains, so keys collide and references dangle. */
const factsGen: Gen<Facts> = (source) => {
	const ids = (lo: number, hi: number) => map(int(lo, hi), (n) => uuidOf(n))
	const facts = <A extends Readonly<Record<string, unknown>>>(fact: Gen<A>) =>
		map(array(fact, { min: 0, max: 3 }), (drawnFacts) =>
			Arr.dedupeWith(drawnFacts, (x, y) =>
				Arr.every(Rec.keys(x), (key) => textOf(x[key]) === textOf(y[key]))
			)
		)
	return {
		Account: source.draw(
			facts((s) => ({ id: s.draw(ids(1, 2)), name: s.draw(boolean) ? "acme" : "beta" }))
		),
		Task: source.draw(
			facts((s) => ({
				id: s.draw(ids(11, 13)),
				account: s.draw(ids(1, 3)),
				kind: s.draw(boolean) ? "Manual" : "Automatic"
			}))
		),
		AutomaticTask: source.draw(
			facts((s) => ({ task: s.draw(ids(11, 13)), budget: s.draw(bigint(-1n, 1n)) * 5n }))
		),
		ManualTask: source.draw(
			facts((s) => ({ task: s.draw(ids(11, 13)), operator: s.draw(boolean) ? "Ann" : "Bo" }))
		),
		TaskNote: source.draw(
			facts((s) => ({ task: s.draw(ids(11, 14)), note: s.draw(boolean) ? "a" : "b" }))
		)
	}
}

/** The first closed id a relation of a generated schema holds: its relation, its field and its roster. */
const firstClosedId = (
	schema: GenSchema
): Readonly<{ relation: string; field: string; roster: Roster }> | undefined => {
	for (const r of schema.relations) {
		for (const column of r.columns) {
			const roster = column.type.carrier === "code" ? rosterOf(column.type) : undefined
			if (roster !== undefined) {
				return { relation: r.name, field: column.name, roster }
			}
		}
	}
	return undefined
}

/**
 * A schema the differential oracle draws, described, with a check over its first relation's first field, and, where a
 * relation holds a closed id of a roster, a closed relation keyed by that roster's live handles and a containment of
 * the closed id into it.
 */
const evidenceSchemaGen: Gen<SchemaDesc> = (source) => {
	const schema = source.draw(
		resolveSchema(
			source.draw(schemaSketchGen(defaultSchemaLimits)),
			{ mode: "drawn", edge: false },
			fullDataSwarm
		)
	)
	const desc = schemaDesc(schema)
	const coded = firstClosedId(schema)
	const [first] = schema.relations
	const checked = first === undefined ? undefined : first.columns[0]
	const intoClosed =
		coded !== undefined && source.draw(boolean)
			? {
					relation: closedRelation(
						"Lookup",
						{ k: { kind: "closedId", roster: coded.roster.closed, only: undefined } },
						["k"],
						Arr.map(coded.roster.handles, (handle) => ({ k: handle }))
					),
					statement: contained(on(coded.relation, [coded.field]), on("Lookup", ["k"]))
				}
			: undefined
	return {
		...desc,
		relations: [...desc.relations, ...(intoClosed === undefined ? [] : [intoClosed.relation])],
		statements: [
			...desc.statements,
			...(intoClosed === undefined ? [] : [intoClosed.statement]),
			...(first === undefined || checked === undefined
				? []
				: [check("Checked", first.name, eq(field(checked.name), field(checked.name)))])
		]
	}
}

export type EvidenceFeature =
	| "a candidate key"
	| "a primary key alone"
	| "a check"
	| "a containment into a closed relation"
	| "a committed-snapshot containment"

export const base = theoryUnder(W.WorkDesc, noImmediate)

export type DeclaredFeature = "one declaration" | "several declarations" | "the reverse undeclared"

const Report = relation("Report", { employee: f.id, manager: f.id }, ["employee"])

export const rt = theoryUnder(
	{
		name: "Org",
		relations: [Report],
		statements: [check("NotOwnManager", "Report", ne(field("employee"), field("manager")))],
		bases: []
	},
	noImmediate
)

export const checkLaw = defined(lawsOf(rt, "check")[0])

export const people = [G.a1, G.a2, G.a3] as const

export const manager = element<string>(["none", ...people])

const Label = relation("Label", { account: f.id, label: f.regex("^[a-z]{1,9}$", "u") }, [
	"account",
	"label"
])

const Account = relation("Account", { id: f.id, name: f.regex("^[a-z]{1,9}$", "u") }, ["id"])

export const kt = theoryUnder(
	{
		name: "K",
		relations: [Label, Account],
		statements: [key(on("Account", ["name"]))],
		bases: []
	},
	noImmediate
)

export const nameKey = Option.getOrThrow(Arr.findFirst(kt.laws, (l) => l.shape === "key")).id

export const named = element<"none" | "acme" | "beta">(["none", "acme", "beta"])

/**
 * The statements a law identity must not see: a containment Work does not state, which its schema orders after every
 * statement Work states, and Account declared mutable, in the unit its id leads, which no law reads and which the schema
 * orders before every statement a law of Work comes from, so each law's statement index moves by one (the law's
 * `statements`) while its identity stays.
 */
export const extra = [
	contained(on("Task", ["id"]), on("TaskNote", ["task"])),
	mutable("Account")
] as const

const note = on("TaskNote", ["task"])

const task = on("Task", ["id"])

/**
 * Each declaration is TaskNote(task) in Task(id), its reverse, or both (mirrors, sugar for its two containments);
 * Work states the first itself, so it is one law whatever is declared, and its reverse one law exactly when some
 * declaration states it.
 */
export const declaration = (source: Source): ReadonlyArray<StatementDesc> => {
	const spelling = source.draw(int(0, 3))
	return spelling === 0
		? [contained(note, task)]
		: spelling === 1
			? [contained(task, note)]
			: spelling === 2
				? mirrors(note, task)
				: mirrors(task, note)
}

/** What the search built once before its cases (ids), now once per worker: every case on it reads them. */
export const idsNeed = {
	key: "test/unit/analysis/logical/theory.fixtures.ts idsNeed",
	budget: fixtureNeedBudget,
	runNeeds: [],
	open: Effect.sync(() => {
		const ids = [G.a1, G.a2, G.a3]
		return Effect.succeed(ids)
	})
} as const satisfies Need<unknown>

/**
 * A containment's two sides as the field compatibility property draws them: the containing side, how, and the other.
 */
type PairingCase = readonly [DeclaredSketch, Pairing, DeclaredSketch]

/** The containing side's type, drawn and named its own, and the contained side's against it. */
const pairingGen: Gen<PairingCase> = (source) => {
	const a = sided(source.draw(declaredGen), "a")
	return [a, ...source.draw(pairedGen(a))] as const
}

/** A numeric containing side, named its own. */
const numericSide: Gen<DeclaredSketch> = map(numericGen, (desc) =>
	sided({ desc, rosters: {} }, "a")
)

/** A closed id containing side, of a roster of its own. */
const closedIdSide: DeclaredSketch = sided(
	{
		desc: { kind: "closedId", roster: "Kind", only: undefined },
		rosters: { Kind: ["Automatic", "Manual"] }
	},
	"a"
)

/** A declared type as a column holds it: a bare uuid as the tests' Id, since no column is a bare uuid. */
export const columnOf = (desc: FieldDesc): FieldDesc => (desc.kind === "uuid" ? idDesc : desc)

/**
 * Two sides that reach `feature` on every draw: a numeric side and its twin, which share a carrier; a numeric side and
 * a uuid drawn apart, which do not; a numeric side and another numeric typmod; a closed id and its roster under
 * another name; a numeric side and a domain over it; or a drawn side and one drawn apart.
 */
const pairingAim = (feature: ClassFeature): Gen<PairingCase> => {
	switch (feature) {
		case "one carrier":
		case "a twin":
			return map(numericSide, (a): PairingCase => [a, "a twin", a])
		case "another carrier":
			return map(numericSide, (a): PairingCase => [a, "drawn apart", { desc: idDesc, rosters: {} }])
		case "another typmod or refinement":
			return (source) => [
				source.draw(numericSide),
				"another typmod or refinement",
				{ desc: source.draw(numericGen), rosters: {} }
			]
		case "another roster":
			return constant<PairingCase>([closedIdSide, "another roster", sided(closedIdSide, "b")])
		case "a domain over it or its base":
			return map(numericSide, (a): PairingCase => [
				a,
				"a domain over it or its base",
				{
					desc: { kind: "domain", name: "Cb", base: a.desc, predicate: undefined, facts: [] },
					rosters: {}
				}
			])
		case "drawn apart":
			return (source) => [
				sided(source.draw(declaredGen), "a"),
				"drawn apart",
				sided(source.draw(declaredGen), "b")
			]
	}
}

/**
 * The field compatibility property's space: pairingGen, and a steered case aimed at a pending situation drawn at it.
 */
export const pairingSpace: Aimed<PairingCase, ClassFeature> = aimed(pairingGen, {
	"one carrier": pairingAim("one carrier"),
	"another carrier": pairingAim("another carrier"),
	"a twin": pairingAim("a twin"),
	"another typmod or refinement": pairingAim("another typmod or refinement"),
	"another roster": pairingAim("another roster"),
	"a domain over it or its base": pairingAim("a domain over it or its base"),
	"drawn apart": pairingAim("drawn apart")
})

/** What a case of Work's facts reaches: each law it violates, none, or several at once. */
export type FactsFeature = LawName | "lawful" | "several at once"

/** Work's facts: none of any relation but those `stated` gives. */
const factsWith = (stated: Facts): Facts => ({
	Account: [],
	Task: [],
	AutomaticTask: [],
	ManualTask: [],
	TaskNote: [],
	...stated
})

/** One account, and one task of it of `kind`. */
const accountTask = (kind: "Automatic" | "Manual"): Facts => ({
	Account: [{ id: uuidOf(1), name: "acme" }],
	Task: [{ id: uuidOf(11), account: uuidOf(1), kind }]
})

/**
 * Facts that reach `feature` on every draw: two facts sharing a relation's key apart elsewhere; a reference its target
 * lacks; a task of a kind its arm lacks; a negative budget; no facts; or a task whose account and whose arm are both
 * missing.
 */
const factsAim = (feature: FactsFeature): Gen<Facts> => {
	switch (feature) {
		case "Account's key":
			return constant(
				factsWith({
					Account: [
						{ id: uuidOf(1), name: "acme" },
						{ id: uuidOf(1), name: "beta" }
					]
				})
			)
		case "Task's key":
			return constant(
				factsWith({
					Account: [{ id: uuidOf(1), name: "acme" }],
					Task: [
						{ id: uuidOf(11), account: uuidOf(1), kind: "Automatic" },
						{ id: uuidOf(11), account: uuidOf(1), kind: "Manual" }
					]
				})
			)
		case "AutomaticTask's key":
			return constant(
				factsWith({
					AutomaticTask: [
						{ task: uuidOf(11), budget: 0n },
						{ task: uuidOf(11), budget: 5n }
					]
				})
			)
		case "ManualTask's key":
			return constant(
				factsWith({
					ManualTask: [
						{ task: uuidOf(11), operator: "Ann" },
						{ task: uuidOf(11), operator: "Bo" }
					]
				})
			)
		case "TaskNote's key":
			return constant(
				factsWith({
					TaskNote: [
						{ task: uuidOf(11), note: "a" },
						{ task: uuidOf(11), note: "b" }
					]
				})
			)
		case "a task's account":
			return constant(
				factsWith({ Task: [{ id: uuidOf(11), account: uuidOf(3), kind: "Automatic" }] })
			)
		case "a note's task":
			return constant(factsWith({ TaskNote: [{ task: uuidOf(14), note: "a" }] }))
		case "the Automatic arm":
			return constant(factsWith({ AutomaticTask: [{ task: uuidOf(11), budget: 0n }] }))
		case "the Manual arm":
			return constant(factsWith({ ManualTask: [{ task: uuidOf(11), operator: "Ann" }] }))
		case "Automatic's reverse":
			return constant(factsWith(accountTask("Automatic")))
		case "Manual's reverse":
			return constant(factsWith(accountTask("Manual")))
		case "Cents":
			return constant(
				factsWith({
					...accountTask("Automatic"),
					AutomaticTask: [{ task: uuidOf(11), budget: -5n }]
				})
			)
		case "lawful":
			return constant(factsWith({}))
		case "several at once":
			return constant(factsWith({ Task: [{ id: uuidOf(11), account: uuidOf(3), kind: "Manual" }] }))
	}
}

/** The violation queries property's space: factsGen, and a steered case aimed at a pending situation drawn at it. */
export const factsSpace: Aimed<Facts, FactsFeature> = aimed(factsGen, {
	"Account's key": factsAim("Account's key"),
	"Task's key": factsAim("Task's key"),
	"AutomaticTask's key": factsAim("AutomaticTask's key"),
	"ManualTask's key": factsAim("ManualTask's key"),
	"TaskNote's key": factsAim("TaskNote's key"),
	"a task's account": factsAim("a task's account"),
	"a note's task": factsAim("a note's task"),
	"the Automatic arm": factsAim("the Automatic arm"),
	"the Manual arm": factsAim("the Manual arm"),
	"Automatic's reverse": factsAim("Automatic's reverse"),
	"Manual's reverse": factsAim("Manual's reverse"),
	Cents: factsAim("Cents"),
	lawful: factsAim("lawful"),
	"several at once": factsAim("several at once")
})

/**
 * A schema of every kind of evidence: Item, keyed by its id and by its name, holding a closed id contained in the
 * closed relation Lookup and an owner contained in Owner, keyed by its id alone, and a check over Item's id.
 */
const everyEvidence: SchemaDesc = {
	name: "Evidence",
	relations: [
		closed.ordered("Kind", ["Automatic", "Manual"]),
		relation(
			"Item",
			{
				id: f.id,
				name: f.regex("^[a-z]{1,9}$", "u"),
				kind: { kind: "closedId", roster: "Kind", only: undefined },
				owner: f.id
			},
			["id"]
		),
		relation("Owner", { id: f.id }, ["id"]),
		closedRelation(
			"Lookup",
			{ k: { kind: "closedId", roster: "Kind", only: undefined } },
			["k"],
			[{ k: "Automatic" }, { k: "Manual" }]
		)
	],
	statements: [
		key(on("Item", ["name"])),
		contained(on("Item", ["kind"]), on("Lookup", ["k"])),
		contained(on("Item", ["owner"]), on("Owner", ["id"])),
		check("Checked", "Item", eq(field("id"), field("id")))
	],
	bases: []
}

/** A schema that reaches `feature` on every draw: everyEvidence, which holds each. */
const evidenceAim = (feature: EvidenceFeature): Gen<SchemaDesc> => {
	switch (feature) {
		case "a candidate key":
		case "a primary key alone":
		case "a check":
		case "a containment into a closed relation":
		case "a committed-snapshot containment":
			return constant(everyEvidence)
	}
}

/** The evidence property's space: evidenceSchemaGen, and a steered case aimed at a pending situation drawn at it. */
export const evidenceSpace: Aimed<SchemaDesc, EvidenceFeature> = aimed(evidenceSchemaGen, {
	"a candidate key": evidenceAim("a candidate key"),
	"a primary key alone": evidenceAim("a primary key alone"),
	"a check": evidenceAim("a check"),
	"a containment into a closed relation": evidenceAim("a containment into a closed relation"),
	"a committed-snapshot containment": evidenceAim("a committed-snapshot containment")
})

/** A schema the differential oracle draws, and a subset of its containments named immediate. */
type NamedCase = readonly [SchemaDesc, ReadonlyArray<LawId>]

/** A schema's containment laws. */
const containedLawsOf = (desc: SchemaDesc): ReadonlyArray<LawId> =>
	Arr.map(
		Arr.filter(theoryUnder(desc, noImmediate).laws, (l) => l.source.kind === "contained"),
		(l) => l.id
	)

const namedGen: Gen<NamedCase> = (source) => {
	const desc = source.draw(evidenceSchemaGen)
	return [desc, source.draw(subarray(containedLawsOf(desc)))] as const
}

/** What a case of named containments reaches. */
export type NamedFeature = "none named" | "some named"

/** everyEvidence's containment laws: one into a closed relation, one not. */
const everyEvidenceContained = containedLawsOf(everyEvidence)

/** A case that reaches `feature` on every draw: everyEvidence, none of its containments named, or a nonempty subset. */
const namedAim = (feature: NamedFeature): Gen<NamedCase> => {
	switch (feature) {
		case "none named":
			return constant<NamedCase>([everyEvidence, []])
		case "some named":
			return map(
				shuffled(everyEvidenceContained, { min: 1, max: everyEvidenceContained.length }),
				(named): NamedCase => [everyEvidence, named]
			)
	}
}

/** The law specialization property's space: namedGen, and a steered case aimed at a pending situation drawn at it. */
export const namedSpace: Aimed<NamedCase, NamedFeature> = aimed(namedGen, {
	"none named": namedAim("none named"),
	"some named": namedAim("some named")
})

/** A case of the law identity property: Work's statements in an order, the extras added, and where each goes. */
type IdentityCase = readonly [ReadonlyArray<number>, ReadonlyArray<number>, ReadonlyArray<number>]

const statementCount = W.WorkDesc.statements.length

/** An order of Work's statement indices, of every one. */
const orderGen = shuffled([...W.WorkDesc.statements.keys()], {
	min: statementCount,
	max: statementCount
})

/** Where each extra statement goes, if it is added. */
const placesGen = array(int(0, statementCount), { min: extra.length, max: extra.length })

const identityGen: Gen<IdentityCase> = (source) =>
	[source.draw(orderGen), source.draw(subarray([...extra.keys()])), source.draw(placesGen)] as const

/** What a case of the law identity property reaches. */
export type IdentityFeature =
	| "reordered"
	| "an unrelated statement"
	| "a law's statement index moved"

/** Work's statements in their own order. */
const inOrder: ReadonlyArray<number> = [...W.WorkDesc.statements.keys()]

/**
 * A case that reaches `feature` on every draw: Work's statements reversed, nothing added; an extra added; or Account
 * declared mutable added, which the schema orders before every statement a law comes from, so each law's statement
 * index moves (extra).
 */
const identityAim = (feature: IdentityFeature): Gen<IdentityCase> => {
	switch (feature) {
		case "reordered":
			return map(placesGen, (at): IdentityCase => [Arr.reverse(inOrder), [], at])
		case "an unrelated statement":
			return (source) => [
				source.draw(orderGen),
				[source.draw(int(0, extra.length - 1))],
				source.draw(placesGen)
			]
		case "a law's statement index moved":
			return map(placesGen, (at): IdentityCase => [inOrder, [1], at])
	}
}

/** The law identity property's space: identityGen, and a steered case aimed at a pending situation drawn at it. */
export const identitySpace: Aimed<IdentityCase, IdentityFeature> = aimed(identityGen, {
	reordered: identityAim("reordered"),
	"an unrelated statement": identityAim("an unrelated statement"),
	"a law's statement index moved": identityAim("a law's statement index moved")
})
