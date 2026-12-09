/**
 * The checker's parameter, member and bound rules (check/), each against its rule restated over drawn inputs:
 *
 * - **Declared parameters:** every generated read's checked query holds exactly the read's own parameters, scalar or
 *   relation, each of the type it is declared at or of its relation's heading.
 * - **Parameter typing:** each query's own parameters take the type the declarations their uses share, never an
 *   import's own, a variable's fields join within one family, and what those rules refuse is refused for one of their
 *   reasons (test/unit/check/params.ts).
 * - **Members:** a member's head is held to its relation's heading for its op, every column entering its field at the
 *   field's own type, one heading and no attachment, refused for its rule at the member or the attachment's place
 *   (test/unit/check/members.ts).
 * - **A take's bound:** an import that binds a take's parameter to a literal is admitted, and lowers, exactly when the
 *   literal is an integer in int4's positive range, and refused as a MalformedDescription otherwise.
 * - **A negated match's parameter:** an import binding it to a literal answers the items no Tag holds at that label.
 *
 * Oracles: the generated program's own parameters and declarations; the parameter and member rules restated as
 * checkers; int4's positive range; and the reference evaluator against the items no Tag holds at the label.
 *
 * Features: each declaration kind, each parameter situation admitted, each member rule and op, each kind of take
 * bound, and an item tagged at the label or at another.
 */
import { assert, defined } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import {
	aimed,
	type Aimed,
	codePoint,
	constant,
	type Gen,
	int,
	map,
	string,
	subarray,
	weighted,
	steeredAtList,
	type Steered
} from "@bjornpagen/testing/gen"
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { double } from "@bjornpagen/testing/values"
import { Array as Arr, Option } from "effect"
import { statedFieldName } from "#compiler/core/field-name.ts"
import type { SourceLoc } from "#compiler/core/loc.ts"
import type { LogicalQuery } from "#compiler/ir/products.ts"
import { type ScalarType, sameScalarType } from "#compiler/ir/scalar.ts"
import { decodedMember, f, relation, type SchemaDesc } from "#test/support/fixtures/ir/desc.ts"
import { installationOf, localVectorSchema, productionNames } from "#test/support/kernel/naming.ts"
import { int4Type, wideNumericType } from "#test/support/oracle/gen/domain.ts"
import type { GenSchema } from "#test/support/oracle/gen/schema.ts"
import type { Param, ProgramRead, Rule } from "#test/support/oracle/public/program.ts"
import {
	match,
	not,
	orderBy,
	param,
	queryDesc,
	ref,
	relationSource,
	rule,
	take,
	vars
} from "#test/support/unit/check/dsl.ts"
import type { DrawnSchema } from "#test/unit/check/drawn.ts"
import {
	type MemberArm,
	type MemberCase,
	memberCaseGen,
	memberDesc,
	type MemberFeature,
	type Op,
	type Term
} from "#test/unit/check/members.ts"
import {
	type BindTo,
	type Import,
	type ParamCase,
	paramCaseGen,
	type ParamFeature
} from "#test/unit/check/params.ts"
import {
	builtGen,
	drawnSketchGen,
	headVar,
	int4,
	intLiteral,
	type ProgramSketch,
	queryRead,
	R,
	rKey,
	rootOf,
	ruleOf,
	rValue,
	varOf
} from "#test/unit/check/programs.fixtures.ts"
import { Lab } from "#test/unit/check/schemas.ts"

/** Items and the labels they are tagged with, by small integers. */
export const Tagged: SchemaDesc = {
	name: "Tagged",
	relations: [
		relation("Item", { id: f.integer }, ["id"]),
		relation("Tag", { item: f.integer, label: f.integer }, ["item", "label"])
	],
	statements: [],
	bases: []
}

/** Tagged as the reference reads its Base nodes. */
export const taggedFacts: GenSchema = {
	name: "Tagged",
	relations: [
		{
			name: "Item",
			columns: [{ name: statedFieldName("id"), type: int4Type }],
			primaryKey: [statedFieldName("id")],
			keys: [],
			mutable: false
		},
		{
			name: "Tag",
			columns: [
				{ name: statedFieldName("item"), type: int4Type },
				{ name: statedFieldName("label"), type: int4Type }
			],
			primaryKey: [statedFieldName("item"), statedFieldName("label")],
			keys: [],
			mutable: false
		}
	],
	closed: [],
	containments: []
}

/** The items no Tag holds at the label `l`, a parameter the query declares. */
export const untagged = queryDesc(
	rule({
		vars: vars("Item", "id"),
		matches: [match(relationSource("Item"), { id: ref("Item", "id") })],
		where: [not(relationSource("Tag"), { item: ref("Item", "id"), label: param("l", f.integer) })],
		head: { id: ref("Item", "id") },
		interiors: [],
		attach: []
	})
)

/** A database of Tagged, over items 0 to 3 and labels 0 to 2, and the label an import binds `l` to. */
interface TaggedCase {
	readonly items: ReadonlyArray<number>
	readonly tags: ReadonlyArray<readonly [number, number]>
	readonly label: number
}

const taggedCaseGen: Gen<TaggedCase> = (source) => ({
	items: source.draw(subarray([0, 1, 2, 3])),
	tags: source.draw(
		subarray(
			Arr.flatMap([0, 1, 2, 3], (item) => Arr.map([0, 1, 2], (label) => [item, label] as const))
		)
	),
	label: source.draw(int(0, 2))
})

/** The tagged property's situations: an item tagged at the label the import binds, and one tagged only at another. */
export const taggedSituations = [
	"an item tagged at the label",
	"an item tagged at another label"
] as const

/**
 * The databases, aimed at each situation by item 0 tagged at label 0 or at label 1 alone, the import binding label 0.
 */
export const taggedCaseSpace: Aimed<TaggedCase, (typeof taggedSituations)[number]> = aimed(
	taggedCaseGen,
	{
		"an item tagged at the label": constant({ items: [0], tags: [[0, 0]], label: 0 }),
		"an item tagged at another label": constant({ items: [0], tags: [[0, 1]], label: 0 })
	}
)

type QueryRead = Extract<ProgramRead, { readonly kind: "query" }>

/**
 * The type a generated parameter is declared at: its field's own for a field declaration; for a base declaration, the
 * descriptor of its type's carrier the program builds it with, the wide numeric for a numeric (build.ts
 * paramDescriptor), and its type for every other.
 */
const declaredType = (p: Param): ScalarType =>
	p.declaration.kind === "field"
		? p.declaration.field.type
		: p.type.carrier === "numeric"
			? wideNumericType
			: p.type

/** Whether a rule of a read imports a query whose parameter its bind map binds to one of the read's own. */
const bindsParam = <P>(rules: ReadonlyArray<Rule<P>>): boolean =>
	Arr.some(rules, (r) =>
		Arr.some(
			r.matches,
			(m) => m.source.kind === "import" && Arr.some(m.source.binds, (b) => b.to.kind === "param")
		)
	)

export type DeclaredFeature =
	| "a parameter declared by its field"
	| "a parameter declared by its base"
	| "a relation parameter"
	| "an import bound to the read's parameter"

/**
 * A generated read's checked parameters are exactly its own, scalar or relation, each of the type it is declared at
 * (scalar) or of its relation's heading (relation).
 */
export const judgeDeclared = (read: QueryRead, q: LogicalQuery): ReadonlyArray<DeclaredFeature> => {
	const scalars = Arr.flatMap(q.params, (p) =>
		p.kind === "scalar" ? [{ name: p.name, type: p.type }] : []
	)
	assertThat(
		Arr.map(scalars, (p) => p.name),
		setOf(Arr.map(read.params, (p) => p.name)),
		"the read's own scalar parameters"
	)
	for (const p of read.params) {
		const checked = defined(
			Arr.findFirst(scalars, (s) => s.name === p.name).pipe(Option.getOrUndefined)
		)
		assert.ok(sameScalarType(checked.type, declaredType(p)), `${p.name} of its declared type`)
	}
	for (const r of read.relations) {
		const checked = Arr.findFirst(q.params, (p) => p.name === r.name).pipe(Option.getOrUndefined)
		assert.ok(checked?.kind === "relation", `${r.name} a relation parameter`)
		const heading = checked.heading
		assert.equal(heading.length, r.relation.fields.length, `${r.name}'s heading`)
		for (const f of r.relation.fields) {
			const column = Arr.findFirst(heading, (h) => h.name === f.name).pipe(Option.getOrUndefined)
			assert.ok(
				column !== undefined && sameScalarType(column.type, f.type),
				`${r.name}.${f.name} of its field's type`
			)
		}
	}
	return [
		...(Arr.some(read.params, (p) => p.declaration.kind === "field")
			? ["a parameter declared by its field" as const]
			: []),
		...(Arr.some(read.params, (p) => p.declaration.kind === "base")
			? ["a parameter declared by its base" as const]
			: []),
		...(read.relations.length > 0 ? ["a relation parameter" as const] : []),
		...(bindsParam(read.query.arms) ? ["an import bound to the read's parameter" as const] : [])
	]
}

/** Where a member refusal must be located, in the member as the write frontend decodes it. */
export const memberLocOf = (
	c: MemberCase,
	at: "member" | "arm attachment" | "stage attachment"
): SourceLoc => {
	const decoded = decodedMember(memberDesc(c))
	if (at === "member") {
		return decoded.loc
	}
	const source = decoded.member
	if (source.kind !== "query") {
		return assert.fail("a member described by a query")
	}
	const stage = source.query.stage
	if (at === "stage attachment") {
		return stage.kind === "attach" ? stage.attach.loc : assert.fail("an attach stage")
	}
	const rules = stage.kind === "attach" ? stage.input : stage
	if (rules.kind !== "rules") {
		return assert.fail("a member of rules")
	}
	const attached = Arr.findFirst(rules.arms, (a) => a.attach.length > 0)
	return Option.match(attached, {
		onNone: () => assert.fail("an attached arm"),
		onSome: (arm) => defined(arm.attach[0], "the arm's attachment").loc
	})
}

/** The names a checked query of Lab lowers under: production's stand-ins for its relations and its codes. */
const labNames = installationOf(Lab, { kind: "declared" }).names
export const checkedNames = Object.freeze({
	...productionNames("lab", { kind: "declared" }, localVectorSchema, labNames.codes),
	domain: labNames.domain
})

/** The greatest int4, the greatest bound a take admits. */
const int4Max = 2 ** 31 - 1

/** Whether a literal is a take's bound: an integer of int4's positive range. */
export const withinInt4 = (value: number | string): boolean =>
	typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= int4Max

/** The kinds of literal a take's bound is bound to: the range's ends and the integers between, and each way out. */
const takeBoundKinds = [
	"the least bound",
	"the greatest bound",
	"a bound between",
	"zero",
	"a negative integer",
	"one past the greatest",
	"an integer past int4",
	"a fraction",
	"a double",
	"a bound's digits as text",
	"other text"
] as const

/**
 * A literal a take's bound is bound to, by what it is: the range's ends and the integers between, and each way a
 * literal leaves the range or is no integer, every one a case of its own.
 */
type TakeBound = Readonly<{
	kind: (typeof takeBoundKinds)[number]
	value: number | string
}>

export type TakeBoundFeature = TakeBound["kind"] | "within" | "outside"

const boundOf =
	(kind: TakeBound["kind"]) =>
	(value: number | string): TakeBound => ({ kind, value })

/** The literals of each kind: every one of them a literal of that kind, by its construction. */
const takeBoundOf: { readonly [K in TakeBound["kind"]]: Gen<TakeBound> } = {
	"the least bound": constant(boundOf("the least bound")(1)),
	"the greatest bound": constant(boundOf("the greatest bound")(int4Max)),
	"a bound between": map(int(2, int4Max - 1), boundOf("a bound between")),
	zero: constant(boundOf("zero")(0)),
	"a negative integer": map(int(-(2 ** 40), -1), boundOf("a negative integer")),
	"one past the greatest": constant(boundOf("one past the greatest")(int4Max + 1)),
	"an integer past int4": map(int(int4Max + 2, 2 ** 40), boundOf("an integer past int4")),
	"a fraction": map(int(-(2 ** 20), 2 ** 20), (n) => boundOf("a fraction")(n + 0.5)),
	"a double": map(double(-Number.MAX_VALUE, Number.MAX_VALUE), boundOf("a double")),
	"a bound's digits as text": map(int(1, int4Max), (n) =>
		boundOf("a bound's digits as text")(String(n))
	),
	"other text": map(string(codePoint(0x20, 0x7e), { min: 0, max: 3 }), boundOf("other text"))
}

/**
 * The take bounds, aimed at each situation: a kind by a literal of it, within int4's positive range by its least
 * bound, and outside it by zero.
 */
export const takeBoundSpace: Aimed<TakeBound, TakeBoundFeature> = aimed(
	weighted<TakeBound>([
		[2, takeBoundOf["the least bound"]],
		[2, takeBoundOf["the greatest bound"]],
		[4, takeBoundOf["a bound between"]],
		[2, takeBoundOf.zero],
		[2, takeBoundOf["a negative integer"]],
		[2, takeBoundOf["one past the greatest"]],
		[2, takeBoundOf["an integer past int4"]],
		[2, takeBoundOf["a fraction"]],
		[2, takeBoundOf["a double"]],
		[2, takeBoundOf["a bound's digits as text"]],
		[2, takeBoundOf["other text"]]
	]),
	{
		"the least bound": takeBoundOf["the least bound"],
		"the greatest bound": takeBoundOf["the greatest bound"],
		"a bound between": takeBoundOf["a bound between"],
		zero: takeBoundOf.zero,
		"a negative integer": takeBoundOf["a negative integer"],
		"one past the greatest": takeBoundOf["one past the greatest"],
		"an integer past int4": takeBoundOf["an integer past int4"],
		"a fraction": takeBoundOf["a fraction"],
		"a double": takeBoundOf["a double"],
		"a bound's digits as text": takeBoundOf["a bound's digits as text"],
		"other text": takeBoundOf["other text"],
		within: takeBoundOf["the least bound"],
		outside: takeBoundOf.zero
	}
)

/** The items of Lab by their quantity, greatest first, bounded by a take of the parameter `k`. */
export const top = take(
	orderBy(
		queryDesc(
			rule({
				vars: vars("Item", "id", "qty"),
				matches: [
					match(relationSource("Item"), { id: ref("Item", "id"), qty: ref("Item", "qty") })
				],
				where: [],
				head: { id: ref("Item", "id"), qty: ref("Item", "qty") },
				interiors: [],
				attach: []
			})
		),
		["qty", "desc"]
	),
	"k"
)

/** The member property's situations: each op, admitted, each member rule, and each shape the rule admits. */
const memberSituations = [
	"insert",
	"put",
	"delete",
	"admitted",
	"an attachment on an arm",
	"an attach stage",
	"no discriminant",
	"several headings",
	"a missing field",
	"an extra column",
	"a column of another type",
	"incompatible arms",
	"a parameter written as its field",
	"a sum written into a field",
	"two arms of one heading",
	"a numeric of another typmod",
	"a text of another pattern"
] as const satisfies ReadonlyArray<MemberFeature>

/**
 * The schema each member case is built over, the target R0 of an integer id, a numeric of typmod (10, 2) and a
 * lower-case text; R1 of the same names at a numeric of typmod (12, 4) and a code text; R2 of the same names with a
 * bigint under the text's name. Each keyed by its id.
 */
const memberSchema: DrawnSchema = {
	relations: Arr.map(
		[
			["R0", "num10", "lower"],
			["R1", "num12", "code"],
			["R2", "num10", "int8"]
		] as const,
		([name, a, t]) => ({
			name,
			fields: [
				{ name: "id", kind: "int4" },
				{ name: "a", kind: a },
				{ name: "t", kind: t }
			],
			key: ["id"]
		})
	)
}

/** An arm from R`source` writing the target's id, a and t by `terms`, each its variable where it says none. */
const memberArm = (
	source: number,
	terms: Partial<Readonly<Record<"id" | "a" | "t", Term>>>,
	more: Partial<Pick<MemberArm, "extra" | "tag" | "attached">>
): MemberArm => ({
	source,
	writes: Arr.map(["id", "a", "t"] as const, (field) => ({ field, term: terms[field] ?? "var" })),
	extra: more.extra ?? false,
	tag: more.tag ?? "none",
	attached: more.attached ?? false
})

/** A member of R0 by `arms`, inserted unless `op` says otherwise. */
const memberOf = (
	arms: Arr.NonEmptyReadonlyArray<MemberArm>,
	op: Op,
	attached: boolean
): MemberCase => ({ schema: memberSchema, target: 0, op, arms, attached })

/** An arm writing R0's a and t, not its id: of another heading than an arm writing every field. */
const lacksId = (tag: MemberArm["tag"]): MemberArm => ({
	...memberArm(0, {}, { tag }),
	writes: [
		{ field: "a", term: "var" },
		{ field: "t", term: "var" }
	]
})

/**
 * The member each situation is reached by on every draw, read off the member rule's model (members.ts memberVerdict,
 * memberFeatures): R0's own row under each op, admitted; an arm attached; an attach stage; an arm of every field beside
 * one lacking the id, untagged, and tagged apart; an arm lacking the id; an arm with an extra column; R1's row, whose
 * numeric is of another typmod; R0's row beside R2's, whose t is a bigint; R0's numeric written by a parameter, or by
 * its sum; R0's row twice; and R1's id and code text beside a literal numeric, its text of another pattern entering
 * as R0's. Keyed by every situation, so one with no member does not compile.
 */
const memberCaseOf: { readonly [F in (typeof memberSituations)[number]]: MemberCase } = {
	insert: memberOf([memberArm(0, {}, {})], "insert", false),
	put: memberOf([memberArm(0, {}, {})], "put", false),
	delete: memberOf([memberArm(0, {}, {})], "delete", false),
	admitted: memberOf([memberArm(0, {}, {})], "insert", false),
	"an attachment on an arm": memberOf([memberArm(0, {}, { attached: true })], "insert", false),
	"an attach stage": memberOf([memberArm(0, {}, {})], "insert", true),
	"no discriminant": memberOf([memberArm(0, {}, {}), lacksId("none")], "insert", false),
	"several headings": memberOf([memberArm(0, {}, { tag: "H0" }), lacksId("H1")], "insert", false),
	"a missing field": memberOf([lacksId("none")], "insert", false),
	"an extra column": memberOf([memberArm(0, {}, { extra: true })], "insert", false),
	"a column of another type": memberOf([memberArm(1, {}, {})], "insert", false),
	"incompatible arms": memberOf([memberArm(0, {}, {}), memberArm(2, {}, {})], "insert", false),
	"a parameter written as its field": memberOf([memberArm(0, { a: "param" }, {})], "insert", false),
	"a sum written into a field": memberOf([memberArm(0, { a: "sum" }, {})], "insert", false),
	"two arms of one heading": memberOf(
		[memberArm(0, {}, {}), memberArm(0, {}, {})],
		"insert",
		false
	),
	"a numeric of another typmod": memberOf([memberArm(1, {}, {})], "insert", false),
	"a text of another pattern": memberOf([memberArm(1, { a: "literal" }, {})], "insert", false)
}

/** The member cases, aimed at each situation by the member that reaches it. */
export const memberCaseSpace: Aimed<MemberCase, MemberFeature> = aimed(memberCaseGen, {
	insert: constant(memberCaseOf.insert),
	put: constant(memberCaseOf.put),
	delete: constant(memberCaseOf.delete),
	admitted: constant(memberCaseOf.admitted),
	"an attachment on an arm": constant(memberCaseOf["an attachment on an arm"]),
	"an attach stage": constant(memberCaseOf["an attach stage"]),
	"no discriminant": constant(memberCaseOf["no discriminant"]),
	"several headings": constant(memberCaseOf["several headings"]),
	"a missing field": constant(memberCaseOf["a missing field"]),
	"an extra column": constant(memberCaseOf["an extra column"]),
	"a column of another type": constant(memberCaseOf["a column of another type"]),
	"incompatible arms": constant(memberCaseOf["incompatible arms"]),
	"a parameter written as its field": constant(memberCaseOf["a parameter written as its field"]),
	"a sum written into a field": constant(memberCaseOf["a sum written into a field"]),
	"two arms of one heading": constant(memberCaseOf["two arms of one heading"]),
	"a numeric of another typmod": constant(memberCaseOf["a numeric of another typmod"]),
	"a text of another pattern": constant(memberCaseOf["a text of another pattern"])
})

/** The parameter property's situations: each refusal and widening, and each place a parameter is named, admitted. */
const paramAdmittedFeatures = [
	"a parameter a match binds",
	"a parameter a comparison reads",
	"a head parameter",
	"a negated source's parameter",
	"a computed negation over its own parameter",
	"a computed negation over an outer variable",
	"a take's parameter",
	"an import bound to a parameter",
	"an import bound to a literal",
	"an import bound to a variable",
	"a negated import",
	"one name in two scopes"
] as const satisfies ReadonlyArray<ParamFeature>

const paramPlainSituations = [
	"declarations of two families",
	"a bound variable of another family",
	"a variable bound to fields of two families",
	"a variable bound to fields no one of whose kinds guarantees the other's",
	"a variable joined across refinements",
	"a parameter widened"
] as const satisfies ReadonlyArray<ParamFeature>

export const paramSituations = [
	...paramPlainSituations,
	...Arr.map(paramAdmittedFeatures, (feature): readonly [ParamFeature, ParamFeature] => [
		feature,
		"admitted"
	])
] as const satisfies ReadonlyArray<Reached<ParamFeature>>

/**
 * The schema each parameter case is built over: R0 of an integer id, a numeric of typmod (10, 2), a lower-case text and
 * a bigint, and R1 of an integer id, a numeric of typmod (12, 4), the wildcard text and a bigint, each keyed by its id.
 */
const paramSchema: DrawnSchema = {
	relations: [
		{
			name: "R0",
			fields: [
				{ name: "id", kind: "int4" },
				{ name: "a", kind: "num10" },
				{ name: "t", kind: "lower" },
				{ name: "n", kind: "int8" }
			],
			key: ["id"]
		},
		{
			name: "R1",
			fields: [
				{ name: "id", kind: "int4" },
				{ name: "a", kind: "num12" },
				{ name: "t", kind: "prose" },
				{ name: "n", kind: "int8" }
			],
			key: ["id"]
		}
	]
}

/** The root alone: R0 matched, its id delivered, no parameter named. */
const paramBase: ParamCase = {
	schema: paramSchema,
	relation: 0,
	bound: [{ field: "id", to: "var" }],
	joined: [],
	where: [],
	head: [],
	negated: [],
	computed: "none",
	imports: [],
	take: "none"
}

/** R1 imported, its id bound to its own parameter q, the bind map binding q to `to`. */
const importOfQ = (to: BindTo, negated: boolean): Import => ({
	relation: 1,
	bound: [{ field: "id", to: { name: "q", kind: "int4" } }],
	computed: "none",
	negated,
	bind: [{ name: "q", to }]
})

/**
 * The case each parameter situation is reached by on every draw, the root with one part added, read off the model
 * (params.ts paramVerdict, paramFeatures): p declared integer and lower-case text in the head; an import binding its
 * lower-case text's parameter to the root's integer id; an import whose computed negation reads a parameter bound to
 * the root's bigint; R1's wildcard text joined to the root's integer id; R1's numeric joined to the root's numeric of
 * another typmod; R1's wildcard text joined to the root's lower-case text, which it guarantees; p declared at two
 * numeric typmods; and, admitted, a parameter the match binds, a comparison reads, the head delivers, a negation's
 * source binds, a computed negation reads or a take bounds, an import binding its parameter to a root parameter, a
 * literal or the root's id, negated, and an import's own p beside the root's head p. Keyed by every situation, so one
 * with no case does not compile.
 */
const paramCaseOf: {
	readonly [
		F in (typeof paramPlainSituations)[number] | (typeof paramAdmittedFeatures)[number]
	]: ParamCase
} = {
	"declarations of two families": {
		...paramBase,
		head: [
			{ name: "p", kind: "int4" },
			{ name: "p", kind: "lower" }
		]
	},
	"a bound variable of another family": {
		...paramBase,
		imports: [
			{
				relation: 0,
				bound: [{ field: "t", to: { name: "p", kind: "lower" } }],
				computed: "none",
				negated: false,
				bind: [{ name: "p", to: { kind: "var", field: "id" } }]
			}
		]
	},
	"a computed negation over an outer variable": {
		...paramBase,
		bound: [
			{ field: "id", to: "var" },
			{ field: "n", to: "var" }
		],
		imports: [
			{
				relation: 0,
				bound: [{ field: "id", to: "var" }],
				computed: { relation: 0, field: "n", use: { name: "p", kind: "int8" } },
				negated: false,
				bind: [{ name: "p", to: { kind: "var", field: "n" } }]
			}
		]
	},
	"a variable bound to fields of two families": {
		...paramBase,
		joined: [{ relation: 1, field: "t", to: "id" }]
	},
	"a variable bound to fields no one of whose kinds guarantees the other's": {
		...paramBase,
		bound: [
			{ field: "id", to: "var" },
			{ field: "a", to: "var" }
		],
		joined: [{ relation: 1, field: "a", to: "a" }]
	},
	"a variable joined across refinements": {
		...paramBase,
		bound: [
			{ field: "id", to: "var" },
			{ field: "t", to: "var" }
		],
		joined: [{ relation: 1, field: "t", to: "t" }]
	},
	"a parameter widened": {
		...paramBase,
		head: [
			{ name: "p", kind: "num10" },
			{ name: "p", kind: "num12" }
		]
	},
	"a parameter a match binds": {
		...paramBase,
		bound: [
			{ field: "id", to: "var" },
			{ field: "a", to: { name: "p", kind: "num10" } }
		]
	},
	"a parameter a comparison reads": {
		...paramBase,
		where: [{ field: "id", op: "eq", use: { name: "p", kind: "int4" } }]
	},
	"a head parameter": { ...paramBase, head: [{ name: "p", kind: "int4" }] },
	"a negated source's parameter": {
		...paramBase,
		negated: [{ relation: 1, field: "id", use: { name: "p", kind: "int4" } }]
	},
	"a computed negation over its own parameter": {
		...paramBase,
		computed: { relation: 0, field: "n", use: { name: "p", kind: "int8" } }
	},
	"a take's parameter": { ...paramBase, take: "p" },
	"an import bound to a parameter": {
		...paramBase,
		imports: [importOfQ({ kind: "param", use: { name: "p", kind: "int4" } }, false)]
	},
	"an import bound to a literal": {
		...paramBase,
		imports: [importOfQ({ kind: "literal" }, false)]
	},
	"an import bound to a variable": {
		...paramBase,
		imports: [importOfQ({ kind: "var", field: "id" }, false)]
	},
	"a negated import": { ...paramBase, imports: [importOfQ({ kind: "literal" }, true)] },
	"one name in two scopes": {
		...paramBase,
		head: [{ name: "p", kind: "int4" }],
		imports: [
			{
				relation: 1,
				bound: [{ field: "id", to: { name: "p", kind: "int4" } }],
				computed: "none",
				negated: false,
				bind: [{ name: "p", to: { kind: "literal" } }]
			}
		]
	}
}

/** The parameter cases, aimed at each situation by the case that reaches it, a pair by its feature's admitted case. */
export const paramCaseSpace: Steered<ParamCase, ParamFeature> = steeredAtList(paramCaseGen, [
	...Arr.map(
		paramPlainSituations,
		(situation) => [situation, constant(paramCaseOf[situation])] as const
	),
	...Arr.map(
		paramAdmittedFeatures,
		(feature) => [[feature, "admitted"] as const, constant(paramCaseOf[feature])] as const
	)
])

/** The declared-parameters property's situations: each declaration, a relation parameter, and an import bound to one. */
const declaredSituations = [
	"a parameter declared by its field",
	"a parameter declared by its base",
	"a relation parameter",
	"an import bound to the read's parameter"
] as const satisfies ReadonlyArray<DeclaredFeature>

/** R's k at a variable, its v at the parameter `p`: a match that binds a parameter. */
const kAndParam = (p: Param) =>
	ruleOf(
		[
			{
				source: R,
				bindings: [
					{ field: rKey, operand: { kind: "var", var: varOf(0, rKey) } },
					{ field: rValue, operand: { kind: "param", param: p } }
				]
			}
		],
		[headVar(varOf(0, rKey))],
		[]
	)

/** A parameter `name` at R's v, declared by its base or by the field. */
const vParam = (name: string, declaration: Param["declaration"]): Param => ({
	name,
	type: int4,
	value: intLiteral(1n),
	declaration
})

const byBase = vParam("p0", { kind: "base" })

/**
 * The case each declared situation is reached by on every draw, read off judgeDeclared: R's v bound to a parameter
 * declared by its field, or by its base; R read through a relation parameter of its own heading; and a second read
 * importing the first, which binds its parameter to one of its own. Keyed by every situation, so one with no case does
 * not compile.
 */
const declaredCase: { readonly [F in (typeof declaredSituations)[number]]: Gen<ProgramSketch> } = {
	"a parameter declared by its field": builtGen(
		[R],
		[
			queryRead(
				rootOf(kAndParam(vParam("p0", { kind: "field", field: rValue }))),
				[vParam("p0", { kind: "field", field: rValue })],
				[]
			)
		]
	),
	"a parameter declared by its base": builtGen(
		[R],
		[queryRead(rootOf(kAndParam(byBase)), [byBase], [])]
	),
	"a relation parameter": builtGen(
		[R],
		[
			queryRead(
				rootOf(
					ruleOf(
						[
							{
								source: {
									kind: "relation param",
									param: { name: "rp", relation: R, rows: [] },
									fields: R.fields
								},
								bindings: [{ field: rKey, operand: { kind: "var", var: varOf(0, rKey) } }]
							}
						],
						[headVar(varOf(0, rKey))],
						[]
					)
				),
				[],
				[{ name: "rp", relation: R, rows: [] }]
			)
		]
	),
	"an import bound to the read's parameter": builtGen(
		[R],
		[
			queryRead(rootOf(kAndParam(byBase)), [byBase], []),
			queryRead(
				rootOf(
					ruleOf(
						[
							{
								source: {
									kind: "import",
									read: 0,
									query: rootOf(kAndParam(byBase)),
									fields: [rKey],
									binds: [
										{ param: byBase, to: { kind: "param", param: vParam("p1", { kind: "base" }) } }
									]
								},
								bindings: [{ field: rKey, operand: { kind: "var", var: varOf(0, rKey) } }]
							}
						],
						[headVar(varOf(0, rKey))],
						[]
					)
				),
				[vParam("p1", { kind: "base" })],
				[]
			)
		]
	)
}

/** The generated programs, aimed at each declared situation by the case built for it. */
export const declaredSpace: Aimed<ProgramSketch, DeclaredFeature> = aimed(drawnSketchGen, {
	"a parameter declared by its field": declaredCase["a parameter declared by its field"],
	"a parameter declared by its base": declaredCase["a parameter declared by its base"],
	"a relation parameter": declaredCase["a relation parameter"],
	"an import bound to the read's parameter": declaredCase["an import bound to the read's parameter"]
})
