/**
 * What one served program takes and answers on the wire, as data over its scalars (live/wire.ts), and the walks of it:
 * a program's input (its parameters, its facts and a page's window), its rows, its keys and its write's outcome, each
 * read off the served member (live/member.ts memberShape) once, and the witnesses its role's errors may name, read off
 * the role once (live/member.ts roleWitness), which every program of the role shares. The shapes are generic over
 * their leaf, so one walk of the served member gives both the codecs' leaves (WireScalar) and the document's (a scalar
 * with its refinements), and the JSON Schema, the server's encode and parse and the client's decode and encode are
 * interpreters of the one shape.
 *
 * Runtime-free and browser-safe, as live/wire.ts is: the engine loads no Effect.
 */
import { mapNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { naturals } from "@bjornpagen/grizzle-text/regex/words"
import type { Json, Path } from "#compiler/core/canonical.ts"
import type { Delivery } from "#compiler/core/decoder.ts"
import { valueFaultWords } from "#compiler/core/errors.ts"
import { int8Max } from "#compiler/core/integers.ts"
import type { WriteOp } from "#compiler/ir/desc.ts"
import {
	type AnswerKind,
	answers,
	callErrors,
	credentialCauses,
	failures,
	inputCauses,
	inputShapes,
	servedSources,
	type Shape,
	type ShapeAnswers,
	type ErrorSlot,
	type EventSlot,
	staleCauses,
	transientMembers,
	unavailableCauses,
	wireTag
} from "#compiler/live/events.ts"
import type { KeyFields } from "#compiler/live/key.ts"
import { patternOf } from "#compiler/live/pattern.ts"
import type { Anchor, WriteOutcome } from "#compiler/live/program.ts"
import {
	type WireFaultKind,
	type WireScalar,
	type WireSchema,
	wireFaults,
	withGaps
} from "#compiler/live/wire.ts"

/**
 * A field of a delivered record: a scalar column; head literals' column, whose values its schema enumerates, each in
 * its scalar's spelling; or an attachment, its child records delivered as an array or the one child.
 */
export type WireField<L> =
	| { readonly kind: "scalar"; readonly scalar: L }
	| {
			readonly kind: "constant"
			readonly scalar: L
			readonly values: NonEmptyReadonlyArray<Json>
	  }
	| { readonly kind: "attachment"; readonly delivery: Delivery; readonly child: WireRecord<L> }

/** A field of one scalar column: its scalar, or head literals' column. */
export type WireColumn<L> = Extract<WireField<L>, { readonly kind: "scalar" | "constant" }>

/**
 * A column of a read's key, in key order: its field where every heading of its record holds it; or, of a union whose
 * heading groups do not all hold it, `lacked`, its field in the headings that do, a row of any other holding no value
 * there, which the wire spells null.
 */
export type WireKeyColumn<L> =
	| WireColumn<L>
	| { readonly kind: "lacked"; readonly column: WireColumn<L> }

/** A field under its name. */
export type WireNamed<L> = {
	readonly name: string
	readonly field: WireField<L>
}

/** The fields of one heading, in the order its decoder states them: a record holding exactly these keys. */
export type WireHeading<L> = ReadonlyArray<WireNamed<L>>

/**
 * The records a row may be: one per heading it may deliver, a heterogeneous union's heading groups each its own, no two
 * of one key set, so a record's keys name its heading.
 */
export type WireRecord<L> = NonEmptyReadonlyArray<WireHeading<L>>

/** A program's parameter: a scalar's, or a relation's, whose facts are records of its heading. */
export type WireParam<L> = {
	readonly name: string
	readonly param:
		| { readonly kind: "scalar"; readonly scalar: L }
		| { readonly kind: "relation"; readonly heading: WireHeading<L> }
}

/**
 * One level of a fact a ChangeSet's call gives: the headings a fact of it may hold (a classed insert's complete and
 * generated facts, one heading elsewhere), and the families its relation owns, each a count field holding an array of
 * the member relation's facts, of the level at `level` among its fact's levels.
 */
export type WireLevel<L> = {
	readonly headings: WireRecord<L>
	readonly families: ReadonlyArray<{ readonly count: string; readonly level: number }>
}

/**
 * The facts a ChangeSet's call gives one array member, under its op and then its relation: each fact of its levels'
 * first, a nested insert's members of the levels its families name, to any depth.
 */
export type WireFacts<L> = {
	readonly op: WriteOp
	readonly relation: string
	readonly levels: NonEmptyReadonlyArray<WireLevel<L>>
}

/** A call's input: its parameters and facts, both always present, `{}` where none. */
export type WireCall<L> = {
	readonly kind: "call"
	readonly params: ReadonlyArray<WireParam<L>>
	readonly facts: ReadonlyArray<WireFacts<L>>
}

/**
 * A program's input: a call's (WireCall); or a paged read's parameters and window, its anchor's key read by `key`, the
 * program's key columns in key order, each held by every heading, as a page orders by fields its heading groups share.
 */
export type WireInput<L> =
	| WireCall<L>
	| {
			readonly kind: "window"
			readonly params: ReadonlyArray<WireParam<L>>
			readonly key: ReadonlyArray<WireColumn<L>>
	  }

/**
 * A relation a refusal's witness may name, in the words the role states its facts in (the relation's own, or the query
 * entry it writes the relation through), with the fields its key values are typed by.
 */
export type WireWitness<L> = {
	readonly relation: string
	readonly fields: WireHeading<L>
}

/**
 * A write's outcome: a ChangeSet's, accepted with the counts of each of `relations`, the stored relations it writes, by name, or unchanged,
 * each with its read-backs' record.
 */
export type WireOutcome<L> = {
	readonly kind: "change"
	readonly relations: ReadonlyArray<string>
	readonly reads: WireRecord<L>
}

/**
 * A served program on the wire, over its leaf L: a read's shape (its list, live or answered), its key fields, its
 * input, its record and its key columns; or a write's input and outcome. The witnesses a refusal may name are its
 * role's (RoleWitness), one for every program of the role.
 */
export type MemberShape<L> =
	| {
			readonly shape: Exclude<Shape, "write">
			readonly fields: KeyFields
			readonly input: WireInput<L>
			readonly record: WireRecord<L>
			readonly key: ReadonlyArray<WireKeyColumn<L>>
	  }
	| {
			readonly shape: "write"
			readonly input: WireCall<L>
			readonly outcome: WireOutcome<L>
	  }

/** The relations a refusal's witness may name for one role, over leaf L: what every program of the role's errors read. */
export type RoleWitness<L> = ReadonlyArray<WireWitness<L>>

/** A served program on the wire over its codecs' leaves: what a document carries for its client and a server loads. */
export type MemberWire = MemberShape<WireScalar>

/** A shape's leaves mapped by `f`. */
export const mapField = <L, M>(field: WireField<L>, f: (leaf: L) => M): WireField<M> => {
	switch (field.kind) {
		case "scalar":
			return { kind: "scalar", scalar: f(field.scalar) }
		case "constant":
			return { kind: "constant", scalar: f(field.scalar), values: field.values }
		case "attachment":
			return { kind: "attachment", delivery: field.delivery, child: mapRecord(field.child, f) }
	}
}

/** A column's leaf mapped by `f`. */
const mapColumn = <L, M>(column: WireColumn<L>, f: (leaf: L) => M): WireColumn<M> =>
	column.kind === "scalar"
		? { kind: "scalar", scalar: f(column.scalar) }
		: { kind: "constant", scalar: f(column.scalar), values: column.values }

/** A key column's leaf mapped by `f`. */
const mapKeyColumn = <L, M>(column: WireKeyColumn<L>, f: (leaf: L) => M): WireKeyColumn<M> =>
	column.kind === "lacked"
		? { kind: "lacked", column: mapColumn(column.column, f) }
		: mapColumn(column, f)

const mapHeading = <L, M>(heading: WireHeading<L>, f: (leaf: L) => M): WireHeading<M> =>
	heading.map((named) => ({ name: named.name, field: mapField(named.field, f) }))

const mapRecord = <L, M>(record: WireRecord<L>, f: (leaf: L) => M): WireRecord<M> => {
	const [first, ...rest] = record
	return [mapHeading(first, f), ...rest.map((heading) => mapHeading(heading, f))]
}

const mapParams = <L, M>(
	params: ReadonlyArray<WireParam<L>>,
	f: (leaf: L) => M
): ReadonlyArray<WireParam<M>> =>
	params.map((p) => ({
		name: p.name,
		param:
			p.param.kind === "scalar"
				? { kind: "scalar", scalar: f(p.param.scalar) }
				: { kind: "relation", heading: mapHeading(p.param.heading, f) }
	}))

const mapCall = <L, M>(call: WireCall<L>, f: (leaf: L) => M): WireCall<M> => ({
	kind: "call",
	params: mapParams(call.params, f),
	facts: call.facts.map((facts) => ({
		op: facts.op,
		relation: facts.relation,
		levels: mapNonEmpty(facts.levels, (level) => ({
			headings: mapRecord(level.headings, f),
			families: level.families
		}))
	}))
})

const mapInput = <L, M>(input: WireInput<L>, f: (leaf: L) => M): WireInput<M> =>
	input.kind === "call"
		? mapCall(input, f)
		: {
				kind: "window",
				params: mapParams(input.params, f),
				key: input.key.map((column) => mapColumn(column, f))
			}

/** A role's witness, its leaves mapped by `f`: the document's leaves to the codecs' (live/member.ts roleWire). */
export const mapWitness = <L, M>(witness: RoleWitness<L>, f: (leaf: L) => M): RoleWitness<M> =>
	witness.map((w) => ({ relation: w.relation, fields: mapHeading(w.fields, f) }))

/** A member shape's leaves mapped by `f`: the document's leaves to the codecs' (live/member.ts memberWire). */
export const mapShape = <L, M>(member: MemberShape<L>, f: (leaf: L) => M): MemberShape<M> =>
	member.shape === "write"
		? {
				shape: "write",
				input: mapCall(member.input, f),
				outcome: {
					kind: "change",
					relations: member.outcome.relations,
					reads: mapRecord(member.outcome.reads, f)
				}
			}
		: {
				shape: member.shape,
				fields: member.fields,
				input: mapInput(member.input, f),
				record: mapRecord(member.record, f),
				key: member.key.map((column) => mapKeyColumn(column, f))
			}

/** Why a caller's input was refused: the parse's fault (live/wire.ts WireFaultKind), at its path in the body. */
export interface WireFault {
	readonly kind: WireFaultKind
	readonly at: Path
}

/** The JSON Schema of an object holding exactly `properties`, each required. */
const closedObject = (properties: ReadonlyArray<readonly [string, WireSchema]>): WireSchema => ({
	type: "object",
	properties: Object.fromEntries(properties),
	required: properties.map(([name]) => name),
	additionalProperties: false
})

/** The JSON Schema of null. */
const nullSchema: WireSchema = { type: "null" }

/** A schema of one of `schemas`: the schema itself for one. */
const oneOfSchemas = (schemas: NonEmptyReadonlyArray<WireSchema>): WireSchema => {
	const [first, ...rest] = schemas
	return rest.length === 0 ? first : { oneOf: [...schemas] }
}

/** The JSON Schema of a field's values. */
const fieldSchema = <L>(field: WireField<L>, leaf: (l: L) => WireSchema): WireSchema => {
	switch (field.kind) {
		case "scalar":
			return leaf(field.scalar)
		case "constant":
			return { enum: [...field.values] }
		case "attachment": {
			const child = recordSchema(field.child, leaf)
			switch (field.delivery) {
				case "array":
					return { type: "array", items: child }
				case "one":
					return child
			}
		}
	}
}

/** The JSON Schema of a heading's records: an object of exactly its fields. */
const headingSchema = <L>(heading: WireHeading<L>, leaf: (l: L) => WireSchema): WireSchema =>
	closedObject(heading.map((named) => [named.name, fieldSchema(named.field, leaf)]))

/** The JSON Schema of a record's values: its one heading's, or one of its headings'. */
const recordSchema = <L>(record: WireRecord<L>, leaf: (l: L) => WireSchema): WireSchema => {
	const [first, ...rest] = record
	return oneOfSchemas([headingSchema(first, leaf), ...rest.map((h) => headingSchema(h, leaf))])
}

/** The JSON Schema of a key column's values: its field's, or null besides where some heading lacks it. */
const keyColumnSchema = <L>(column: WireKeyColumn<L>, leaf: (l: L) => WireSchema): WireSchema =>
	column.kind === "lacked"
		? { anyOf: [fieldSchema(column.column, leaf), nullSchema] }
		: fieldSchema(column, leaf)

/** The JSON Schema of a key: its columns' values, in key order; the empty array, a read's of at most one row. */
const keySchema = <L>(
	key: ReadonlyArray<WireKeyColumn<L>>,
	leaf: (l: L) => WireSchema
): WireSchema =>
	key.length === 0
		? { type: "array", maxItems: 0 }
		: {
				type: "array",
				prefixItems: key.map((column) => keyColumnSchema(column, leaf)),
				minItems: key.length,
				maxItems: key.length
			}

/** The JSON Schema of a program's parameters: an object of exactly its parameters. */
const paramsSchema = <L>(
	params: ReadonlyArray<WireParam<L>>,
	leaf: (l: L) => WireSchema
): WireSchema =>
	closedObject(
		params.map((p) => [
			p.name,
			p.param.kind === "scalar"
				? leaf(p.param.scalar)
				: { type: "array", items: headingSchema(p.param.heading, leaf) }
		])
	)

/** Each op of `facts` with its members, in their order. */
const factsByOp = <L>(
	facts: ReadonlyArray<WireFacts<L>>
): ReadonlyArray<readonly [string, ReadonlyArray<WireFacts<L>>]> => {
	const out = new Map<string, Array<WireFacts<L>>>()
	for (const member of facts) {
		const members = out.getOrInsertComputed(member.op, () => [])
		members.push(member)
	}
	return [...out]
}

/**
 * The JSON Schema of a fact's level: one of its headings' objects, each holding too, under each family's count field,
 * an array of the member level's facts, which `member` gives the schema of.
 */
const levelSchema = <L>(
	level: WireLevel<L>,
	member: (level: number) => WireSchema,
	leaf: (l: L) => WireSchema
): WireSchema =>
	oneOfSchemas(
		mapNonEmpty(level.headings, (heading) =>
			closedObject([
				...heading.map((named): readonly [string, WireSchema] => [
					named.name,
					fieldSchema(named.field, leaf)
				]),
				...level.families.map((family): readonly [string, WireSchema] => [
					family.count,
					{ type: "array", items: member(family.level) }
				])
			])
		)
	)

/** The name of a fact's level among the schemas its fact is defined by, after its fact's name. */
const levelName = (fact: string, level: number): string => `${fact}.level${level}`

/** How a schema references one defined beside it: the reference to the schema defined under `name`. */
export type SchemaReference = (name: string) => WireSchema

/**
 * A JSON Schema, and the schemas it references (SchemaReference) by name, each to be defined once beside it: a nesting
 * fact's levels.
 */
export interface ReferencingSchema {
	readonly schema: WireSchema
	readonly named: ReadonlyArray<readonly [string, WireSchema]>
}

/**
 * The JSON Schema of one fact of an array member named `fact`: its one level's, inline; or, where it nests, a reference
 * to its first level's, each level a schema of its own named after the fact (levelName), a family's members a reference
 * to theirs, so a tree's facts nest to any depth.
 */
const factSchema = <L>(
	facts: WireFacts<L>,
	fact: string,
	leaf: (l: L) => WireSchema,
	reference: SchemaReference
): ReferencingSchema => {
	const [own, ...rest] = facts.levels
	const levelReference = (level: number): WireSchema => reference(levelName(fact, level))
	if (rest.length === 0 && own.families.length === 0) {
		return { schema: levelSchema(own, levelReference, leaf), named: [] }
	}
	return {
		schema: levelReference(0),
		named: facts.levels.map((level, at) => [
			levelName(fact, at),
			levelSchema(level, levelReference, leaf)
		])
	}
}

/**
 * The JSON Schema of a ChangeSet's facts: under each op, under each relation, an array of its facts, a nesting fact
 * named `<name>.<op>.<relation>`.
 */
const factsSchema = <L>(
	facts: ReadonlyArray<WireFacts<L>>,
	name: string,
	leaf: (l: L) => WireSchema,
	reference: SchemaReference
): ReferencingSchema => {
	const byOp = factsByOp(facts).map(
		([op, members]) =>
			[
				op,
				members.map(
					(member) =>
						[
							member.relation,
							factSchema(member, `${name}.${op}.${member.relation}`, leaf, reference)
						] as const
				)
			] as const
	)
	return {
		schema: closedObject(
			byOp.map(([op, members]) => [
				op,
				closedObject(
					members.map(([relation, fact]) => [relation, { type: "array", items: fact.schema }])
				)
			])
		),
		named: byOp.flatMap(([, members]) => members.flatMap(([, fact]) => fact.named))
	}
}

/**
 * The JSON Schema of a page's window: its anchor, tagged by kind, a positioned one's position a JSON integer of at least
 * 0, and its size, a positive JSON integer.
 */
const windowSchema = <L>(
	key: ReadonlyArray<WireColumn<L>>,
	leaf: (l: L) => WireSchema
): WireSchema => {
	const tagged = (kind: Anchor["kind"]): WireSchema => closedObject([["kind", { const: kind }]])
	const keyed = (kind: Anchor["kind"]): WireSchema =>
		closedObject([
			["kind", { const: kind }],
			["key", keySchema(key, leaf)]
		])
	const positioned = (kind: Anchor["kind"]): WireSchema =>
		closedObject([
			["kind", { const: kind }],
			["position", { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER }]
		])
	return closedObject([
		[
			"anchor",
			{
				oneOf: [tagged("start"), keyed("after"), tagged("end"), keyed("before"), positioned("at")]
			}
		],
		["size", { type: "integer", minimum: 1, maximum: Number.MAX_SAFE_INTEGER }]
	])
}

/**
 * The JSON Schema of a program's input: `{ params, facts }`, or a page's `{ params, facts: {}, window }`, and the schemas
 * it references by name (ReferencingSchema), each a nesting fact's level, named after `name`, the program's.
 */
export const inputSchema = <L>(
	input: WireInput<L>,
	name: string,
	leaf: (l: L) => WireSchema,
	reference: SchemaReference
): ReferencingSchema => {
	if (input.kind === "window") {
		return {
			schema: closedObject([
				["params", paramsSchema(input.params, leaf)],
				["facts", closedObject([])],
				["window", windowSchema(input.key, leaf)]
			]),
			named: []
		}
	}
	const facts = factsSchema(input.facts, name, leaf, reference)
	return {
		schema: closedObject([
			["params", paramsSchema(input.params, leaf)],
			["facts", facts.schema]
		]),
		named: facts.named
	}
}

/**
 * How a tool's arguments state its program's input (an MCP door's, live/catalogue.ts): its parameters alone, the
 * properties of the arguments' object, where its call gives no facts, so the call's facts are `{}`; else the input
 * whole, `{ params, facts }` or a page's `{ params, facts: {}, window }`.
 */
export type ArgumentsForm = "params" | "input"

/** The form a program's input takes as a tool's arguments (ArgumentsForm). */
export const argumentsForm = <L>(input: WireInput<L>): ArgumentsForm => {
	switch (input.kind) {
		case "call":
			return input.facts.length === 0 ? "params" : "input"
		case "window":
			return "input"
	}
}

/**
 * The JSON Schema of a tool's arguments, by its program's input's form (argumentsForm): its parameters' object, or its
 * input's (inputSchema), with the schemas it references by name.
 */
export const argumentsSchema = <L>(
	input: WireInput<L>,
	name: string,
	leaf: (l: L) => WireSchema,
	reference: SchemaReference
): ReferencingSchema => {
	switch (argumentsForm(input)) {
		case "params":
			return { schema: paramsSchema(input.params, leaf), named: [] }
		case "input":
			return inputSchema(input, name, leaf, reference)
	}
}

/** The spelling of a count a write's outcome states: a natural bigint, in the wire's integer grammar. */
const countSchema: WireSchema = { type: "string", pattern: patternOf(naturals(0n, int8Max)) }

/** The JSON Schema of a write's outcome. */
const outcomeSchema = <L>(outcome: WireOutcome<L>, leaf: (l: L) => WireSchema): WireSchema => {
	const reads = recordSchema(outcome.reads, leaf)
	const relationCounts = closedObject([
		["added", countSchema],
		["deleted", countSchema],
		["put", countSchema]
	])
	const counts = closedObject(outcome.relations.map((relation) => [relation, relationCounts]))
	return {
		oneOf: [
			closedObject([
				[wireTag, { const: "accepted" satisfies WriteOutcome<unknown, string>["_tag"] }],
				["counts", counts],
				["reads", reads]
			]),
			closedObject([
				[wireTag, { const: "unchanged" satisfies WriteOutcome<unknown, string>["_tag"] }],
				["reads", reads]
			])
		]
	}
}

/**
 * The JSON Schema of what one call of a program answers whole, once, rather than as a stream of events: a read's rows,
 * `{ rows }`, each one of its record's headings, whatever its liveness or input (a paged read's window answers rows
 * too); a write's outcome, `{ outcome }`, accepted with its counts or unchanged, each with its read-backs. Each part is
 * the schema of the event slot that carries it (slotSchemas `row`, `outcome`), so a whole answer and a stream's events
 * spell one value alike, and its root is an object, as a tool's output schema is.
 */
export const answerSchema = <L>(member: MemberShape<L>, leaf: (l: L) => WireSchema): WireSchema => {
	switch (member.shape) {
		case "list":
		case "answeredList":
			return closedObject([["rows", { type: "array", items: recordSchema(member.record, leaf) }]])
		case "write":
			return closedObject([["outcome", outcomeSchema(member.outcome, leaf)]])
	}
}

/**
 * The JSON Schema of a refusal's witness: a key of one of the role's relations, a key of one whose fields the database
 * draws besides, each by what draws it (types/changeset DrawnBy), or none reported or reproduced. A fact of the role
 * alone, which every member's slots share (slotSchemas): its holder builds it once for the role.
 */
export const witnessSchema = <L>(
	witness: RoleWitness<L>,
	leaf: (l: L) => WireSchema
): WireSchema => {
	const valuesOf = (w: RoleWitness<L>[number]): WireSchema =>
		withGaps(
			{
				type: "object",
				properties: Object.fromEntries(
					w.fields.map((named) => [named.name, fieldSchema(named.field, leaf)])
				),
				additionalProperties: false
			},
			["witnessKey"]
		)
	return oneOfSchemas([
		closedObject([["kind", { const: "unreported" }]]),
		closedObject([["kind", { const: "unreproduced" }]]),
		...witness.map((w) =>
			closedObject([
				["kind", { const: "key" }],
				["relation", { const: w.relation }],
				["values", valuesOf(w)]
			])
		),
		...witness.map((w) =>
			closedObject([
				["kind", { const: "drawn" }],
				["relation", { const: w.relation }],
				["values", valuesOf(w)],
				[
					"drawn",
					withGaps(
						{
							type: "object",
							properties: Object.fromEntries(
								w.fields.map((named) => [named.name, { enum: ["clock", "place", "call"] }])
							),
							additionalProperties: false
						},
						["witnessKey"]
					)
				]
			])
		)
	])
}

/**
 * The JSON Schema of a refusal's laws (types/changeset BrokenLaws): how grizzle decided them, and each law with its
 * identity and the object that refused it, the law's own members a gap (`lawShape`); an update's missing key names
 * no law.
 */
const refusedSchema: WireSchema = withGaps(
	{
		type: "object",
		properties: {
			kind: { enum: ["every", "first", "some", "above", "missing"] },
			own: { enum: ["every", "none", "unjudged"] },
			laws: {
				type: "array",
				minItems: 1,
				items: {
					type: "object",
					properties: { law: { type: "object" }, id: { type: "string" }, by: { type: "object" } },
					required: ["law", "id", "by"],
					additionalProperties: false
				}
			}
		},
		required: ["kind"],
		additionalProperties: false
	},
	["lawShape"]
)

/** The schemas of a CallError's slots, which its payload is spelled by (live/events.ts ErrorSlotValues). */
type ErrorSchemas = { readonly [S in ErrorSlot]: WireSchema }

/** The answer of each read shape (live/events.ts ShapeAnswers): a read's live, an answered one's its own. */
const readAnswers: { readonly [S in Exclude<Shape, "write">]: ShapeAnswers[S] } = {
	list: "live",
	answeredList: "answered"
}

/**
 * What a member's answer is (live/events.ts answers): a read's by its shape, a write's by its outcome, a ChangeSet's.
 */
const answerOf = <L>(member: MemberShape<L>): AnswerKind =>
	member.shape === "write" ? member.outcome.kind : readAnswers[member.shape]

/**
 * The kinds of CallError a member's call over HTTP may end with, in callErrors' order: those of the sources every
 * served call meets before its member runs and of its answer's (live/events.ts servedSources, answers, failures).
 */
const servedKinds = <L>(member: MemberShape<L>): ReadonlySet<string> =>
	new Set([...servedSources, ...answers[answerOf(member)]].flatMap((source) => failures[source]))

/**
 * The JSON Schema of a CallError of the kinds `kinds`: one object per kind (live/events.ts callErrors), in their
 * order, its retry the classification's.
 */
const errorSchema = (kinds: ReadonlySet<string>, schemas: ErrorSchemas): WireSchema => ({
	oneOf: Object.entries(callErrors)
		.filter(([kind]) => kinds.has(kind))
		.map(([kind, error]) =>
			closedObject([
				[wireTag, { const: kind }],
				["retry", { const: error.retry }],
				...Object.entries(error.payload).map(([member, slot]): readonly [string, WireSchema] => [
					member,
					schemas[slot]
				])
			])
		)
})

/**
 * The JSON Schema of a reason that names its cause alone, `{ _tag }`, its tag one of `causes` (live/events.ts
 * CredentialReason, UnavailableReason, a stale one's).
 */
const causeSchema = (causes: ReadonlyArray<string>): WireSchema =>
	closedObject([[wireTag, { type: "string", enum: [...causes] }]])

/** A schema of a count of bytes, units or a statement's place: a non-negative integer. */
const countOfSchema: WireSchema = { type: "integer", minimum: 0 }

/**
 * The JSON Schema of an input CallError's reason (live/events.ts InputReason): a door's cause alone; the wire's parse
 * fault at its path; a codec's refusal at its place; a transport's bound (InputBound); or a part of the input refused
 * (CallInputFault); or a pattern parameter's source refused (PatternInputRefusal).
 */
const inputReasonSchema: WireSchema = {
	oneOf: [
		causeSchema(inputCauses),
		closedObject([
			[wireTag, { const: "unparsed" }],
			["kind", { type: "string", enum: [...wireFaults] }],
			["at", { type: "array", items: { oneOf: [{ type: "string" }, { type: "integer" }] } }]
		]),
		closedObject([
			[wireTag, { const: "encoding" }],
			[
				"place",
				{
					oneOf: [
						closedObject([
							[wireTag, { const: "Slot" }],
							["name", { type: "string" }]
						]),
						closedObject([[wireTag, { const: "Fact" }]]),
						closedObject([
							[wireTag, { const: "Field" }],
							["relation", { type: "string" }],
							["field", { type: "string" }]
						])
					]
				}
			],
			["fault", { type: "string", enum: [...valueFaultWords, "nullValue"] }]
		]),
		closedObject([
			[wireTag, { const: "tooLarge" }],
			[
				"bound",
				{
					oneOf: [
						closedObject([
							["kind", { const: "message" }],
							["statement", countOfSchema],
							["bytes", countOfSchema],
							["limit", countOfSchema]
						]),
						closedObject([
							["kind", { const: "literal" }],
							["input", { type: "string" }],
							["column", { type: "string" }],
							["limit", countOfSchema]
						]),
						closedObject([
							["kind", { const: "elements" }],
							["input", { type: "string" }],
							["column", { type: "string" }],
							["count", countOfSchema],
							["limit", countOfSchema]
						]),
						closedObject([
							["kind", { const: "memory" }],
							["input", { type: "string" }],
							["column", { type: "string" }],
							["bytes", countOfSchema],
							["limit", countOfSchema]
						]),
						closedObject([
							["kind", { const: "facts" }],
							["count", countOfSchema],
							["limit", countOfSchema]
						]),
						closedObject([
							["kind", { const: "flight" }],
							["bytes", countOfSchema],
							["limit", countOfSchema]
						]),
						closedObject([
							["kind", { const: "stage" }],
							["input", { type: "string" }],
							["count", countOfSchema],
							["limit", countOfSchema]
						])
					]
				}
			]
		]),
		closedObject([
			[wireTag, { const: "refused" }],
			[
				"fault",
				{
					oneOf: [
						closedObject([["kind", { type: "string", enum: [...inputShapes] }]]),
						closedObject([
							["kind", { const: "undeclared" }],
							["program", { type: "string" }],
							["parameter", { type: "string" }]
						])
					]
				}
			]
		]),
		closedObject([
			[wireTag, { const: "pattern" }],
			["param", { type: "string" }],
			[
				"refusal",
				{
					oneOf: [
						closedObject([
							["kind", { const: "construct" }],
							["offset", countOfSchema],
							["construct", { type: "string" }]
						]),
						closedObject([["kind", { const: "compileSpace" }]])
					]
				}
			]
		])
	]
}

/**
 * The JSON Schema of a transient CallError's reason (core/errors.ts TransientReason): one object per arm, its tag and
 * each text it names (live/events.ts transientMembers).
 */
const transientReasonSchema: WireSchema = {
	oneOf: Object.entries(transientMembers).map(([tag, members]) =>
		closedObject([
			[wireTag, { const: tag }],
			...members.map((member): readonly [string, WireSchema] => [member, { type: "string" }])
		])
	)
}

/**
 * The JSON Schema of a paramRejected CallError's place (core/identity.ts ParamPlace): a scalar parameter's name, or a
 * relation parameter's name and its field's.
 */
const paramPlaceSchema: WireSchema = {
	oneOf: [
		closedObject([
			["kind", { const: "scalar" }],
			["name", { type: "string" }]
		]),
		closedObject([
			["kind", { const: "field" }],
			["name", { type: "string" }],
			["field", { type: "string" }]
		])
	]
}

/** The JSON Schema no value meets: a slot's of a shape whose events never carry it. */
const noValue: WireSchema = { not: {} }

/**
 * The JSON Schema of each event slot's values for one member of a role whose refusals' witness schema is `witness` (its
 * role's witnessSchema, built once for the role) (live/events.ts EventSlotValues): a read's rows, keys and key fields,
 * or a write's outcome, and its errors, of exactly the kinds its call over HTTP may end with (servedKinds), each
 * spelled by its CallError slots' schemas, its texts, its refusal's laws and witness, its reasons and its place. A slot
 * no event of the member's shape carries admits no value.
 */
export const slotSchemas = <L>(
	member: MemberShape<L>,
	witness: WireSchema,
	leaf: (l: L) => WireSchema
): { readonly [S in EventSlot]: WireSchema } => {
	const error = errorSchema(servedKinds(member), {
		text: { type: "string" },
		refused: refusedSchema,
		witness,
		transientReason: transientReasonSchema,
		credentialReason: causeSchema(credentialCauses),
		unavailableReason: causeSchema(unavailableCauses),
		staleReason: causeSchema(staleCauses),
		inputReason: inputReasonSchema,
		paramPlace: paramPlaceSchema
	})
	if (member.shape === "write") {
		return {
			fields: noValue,
			row: noValue,
			key: noValue,
			after: noValue,
			outcome: outcomeSchema(member.outcome, leaf),
			error
		}
	}
	const key = keySchema(member.key, leaf)
	return {
		fields: { const: [...member.fields] },
		row: recordSchema(member.record, leaf),
		key,
		after: { anyOf: [key, nullSchema] },
		outcome: noValue,
		error
	}
}
