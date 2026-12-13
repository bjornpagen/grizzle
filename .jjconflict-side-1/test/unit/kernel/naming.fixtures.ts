/** What the properties of naming.test.ts read: its spaces, models and helpers. */

import { indices } from "@bjornpagen/grizzle-text/base/array"
import { assert, defined, nonEmpty } from "@bjornpagen/testing/assert"
import {
	type Aimed,
	aimed,
	boolean,
	codePoint,
	constant,
	element,
	type Gen,
	map,
	recursive,
	string,
	uniqueKeys,
	weighted
} from "@bjornpagen/testing/gen"
import { Array as Arr, Option, Record as Rec, String as Str } from "effect"
import { identifierOf } from "#compiler/core/identity.ts"
import type { ConstraintName, LawId } from "#compiler/core/ids.ts"
import { sha256Hex } from "#compiler/core/sha256.ts"
import { wellFormed } from "#compiler/core/text.ts"
import type { FieldDesc, SchemaDesc, StatementDesc } from "#compiler/ir/desc.ts"
import type { OpenExpr } from "#compiler/ir/open.ts"
import type { ConstraintOwner } from "#compiler/ir/products.ts"
import type { LawModel } from "#compiler/laws/model/model.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int4, int8 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import {
	type AnySchema,
	check,
	derived,
	key,
	on,
	relation,
	type Statement,
	schema
} from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { logicValue } from "#compiler/query/build/logic.ts"
import type { Owned } from "#compiler/schema/own.ts"
import type { Predicate } from "#compiler/types/core/phantom.ts"
import type { RowScalars } from "#compiler/types/schema/statements.ts"
import {
	compositeTaggedArms,
	type Family,
	queueFamily,
	rangeCoverage,
	taggedArmsBox,
	timekeepingFamily
} from "#test/support/laws/boxes.ts"
import { lawBox } from "#test/support/laws/generated.ts"
import { pickFrom, pickGen, pickIndex, pickRange } from "#test/support/pick.ts"
import { rawDomain } from "#test/support/unit/schema/support.ts"

/** Every statement of a schema description, at every level. */
export const levelStatements = (desc: SchemaDesc): ReadonlyArray<StatementDesc> => [
	...desc.statements,
	...(desc.bases[0] === undefined ? [] : levelStatements(desc.bases[0]))
]

type Contained = Extract<StatementDesc, { readonly kind: "contained" }>

/**
 * The containments among a schema's statements whose source or target side is selected, a mirrors' among them: each a
 * foreign key or the rule judge's, but one into a closed relation, a CHECK.
 */
export const selectedContainments = (
	statements: ReadonlyArray<StatementDesc>
): ReadonlyArray<Contained> =>
	Arr.flatMap(statements, (s) =>
		s.kind === "contained" &&
		(s.left.selection.conjuncts.length > 0 || s.right.selection.conjuncts.length > 0)
			? [s]
			: []
	)

/**
 * The native kinds a containment's own reference takes: a FOREIGN KEY, or a PERIOD FOREIGN KEY where it covers a range
 * (laws/model/plan.ts, fin.md §7), as the coverage of a rota's ranges by a selected visit's does.
 */
export const referenceKinds = ["ForeignKey", "PeriodForeignKey"] as const

/**
 * The references from a relation into another, among the law model's natives (`referenceKinds`): into a selected
 * target's key and the field its selection fixes, through the source's constant law column, or into its key alone.
 */
export const foreignKeysInto = (
	model: LawModel,
	arm: string,
	parent: string
): ReadonlyArray<{ readonly owner: ConstraintOwner; readonly ident: ConstraintName }> =>
	Arr.flatMap(model.natives, (n) =>
		n.namespace === "constraint" &&
		(n.object.kind === "ForeignKey" || n.object.kind === "PeriodForeignKey") &&
		n.object.relation.name === arm &&
		n.object.target.name === parent
			? [{ owner: { kind: "table", name: n.owner } as const, ident: identifierOf(n.named) }]
			: []
	)

/** Whether the rule judge holds `law` at COMMIT, a unit-local rule that installs nothing, whole or by its probes
 * (laws/model/plan.ts containmentDischarge), rather than its natives. */
export const judged = (model: LawModel, law: LawId): boolean =>
	Arr.some(model.rules, (r) => r.law.id === law)

/** The declared relation, field and field description of an installed table and column, as ownership registered them. */
export const declaredColumn = (
	owned: Owned,
	table: string,
	column: string
): Readonly<{ relation: string; field: string; desc: FieldDesc }> => {
	const [found] = Arr.flatMap(Rec.values(owned.relations), (owner) =>
		owner.kind === "relation" && identifierOf(owner.named) === table
			? Arr.flatMap(Rec.values(owner.fields), (field) =>
					field.column === column
						? [{ relation: owner.name, field: field.name, desc: field.desc }]
						: []
				)
			: []
	)
	return found ?? assert.fail(`no owned field is installed as ${table}.${column}`)
}

type CrossCheck =
	| "named native"
	| "a containment over a selected side"
	| "checked domain"
	| "text domain"

/**
 * A row check's predicate shape over two leaves (t <> '' and t IN ('ca')): a connective over an optional leaf and a
 * nested chain of up to two unary connectives over a leaf, so ownership's canonical operand order (schema/own.ts) differs
 * from the written one, and a singleton conjunction sits under a disjunction.
 */
type Leaf = "ne" | "in"
type Connective = "and" | "or"
type Shape =
	| { readonly kind: "leaf"; readonly leaf: Leaf }
	| { readonly kind: Connective; readonly args: readonly [Shape] | readonly [Shape, Shape] }

const leafGen: Gen<Shape> = map(boolean, (inSet): Shape => ({
	kind: "leaf",
	leaf: inSet ? "in" : "ne"
}))

/** Every shape of at most two levels of connectives over the leaves, each connective of one or two operands. */
export const shapeGen: Gen<Shape> = recursive(
	leafGen,
	(inner) =>
		(source): Shape => {
			const kind: Connective = source.draw(boolean) ? "or" : "and"
			return source.draw(boolean)
				? { kind, args: [source.draw(inner), source.draw(inner)] }
				: { kind, args: [source.draw(inner)] }
		},
	2
)

export type ShapeFeature = "and under or" | "singleton and"

/** The features of a shape, `underOr` whether its parent is a disjunction. */
export const shapeFeatures = (shape: Shape, underOr: boolean): ReadonlyArray<ShapeFeature> => {
	if (shape.kind === "leaf") {
		return []
	}
	const own: ReadonlyArray<ShapeFeature> = [
		...(shape.kind === "and" && underOr ? (["and under or"] as const) : []),
		...(shape.kind === "and" && shape.args.length === 1 ? (["singleton and"] as const) : [])
	]
	return [...own, ...Arr.flatMap(shape.args, (arg) => shapeFeatures(arg, shape.kind === "or"))]
}

export const Item = relation("Item", { id: int4, t: str.regex("^[a-c]{0,3}$") }, ["id"])

/** A row check has no parameters, so its predicate's parameter map is unknown. */
const predicateOf = (shape: Shape, r: RowScalars<typeof Item>): Predicate => {
	if (shape.kind === "leaf") {
		return shape.leaf === "ne" ? logicValue.ne(r.t, "") : logicValue.in(r.t, ["ca"])
	}
	return logicValue[shape.kind](Arr.map(shape.args, (arg) => predicateOf(arg, r)))
}
export const checkOf = (shape: Shape): Statement => check("H", Item, (r) => predicateOf(shape, r))

/** A law family's whole parameter space, each schema declared under one name, by the position of its variant. */
interface Space {
	readonly label: string
	readonly variants: number
	readonly schemaAt: (variant: number) => AnySchema
}

const spaceOf = <P>(family: Family<P>): Space => ({
	label: family.label,
	variants: family.variants.length,
	schemaAt: (variant) =>
		family.schema(defined(family.variants[variant], `${family.label} ${variant}`))("Naming")
})

/** The law families (test/support/laws), whose boxes range keys over selected sides, checks, tagged arms and ranges. */
const spaces: Arr.NonEmptyReadonlyArray<Space> = [
	spaceOf(lawBox),
	spaceOf(taggedArmsBox),
	spaceOf(compositeTaggedArms),
	spaceOf(rangeCoverage),
	spaceOf(queueFamily),
	spaceOf(timekeepingFamily)
]

/**
 * The domains a case declares beside: each under a drawn name, over bigint, its predicate one of two definitions, so
 * domains of one definition share one domain.
 */
interface DomainSketch {
	readonly name: string
	readonly atLeastZero: boolean
}

/** A statement over a derived relation: a rule over a query, which its deferred constraint triggers hold. */
type RuleStatement = "check" | "key"

/**
 * A case: a schema of a law family's box by its picks, a relation of drawn domains, or a rule over a derived relation,
 * read at its own level or at an empty level above it.
 */
interface NamingCase {
	readonly subject:
		| { readonly kind: "family"; readonly space: number; readonly variant: number }
		| { readonly kind: "domains"; readonly domains: Arr.NonEmptyReadonlyArray<DomainSketch> }
		| { readonly kind: "rule"; readonly statement: RuleStatement }
	readonly extended: boolean
}

const domainNameGen: Gen<string> = map(
	string(codePoint(0x61, 0x63), { min: 0, max: 2 }),
	(rest) => `C${rest}`
)

const namingCaseGen: Gen<NamingCase> = (source) => ({
	subject: source.draw(
		weighted<NamingCase["subject"]>([
			[3, (s) => ({ kind: "family", space: s.draw(pickGen), variant: s.draw(pickGen) })],
			[
				1,
				(s) => ({
					kind: "domains",
					domains: nonEmpty(
						Arr.map(s.draw(uniqueKeys(domainNameGen, { min: 1, max: 3 })), (name) => ({
							name,
							atLeastZero: s.draw(boolean)
						})),
						"the domains"
					)
				})
			],
			[1, (s) => ({ kind: "rule", statement: s.draw(element(["check", "key"] as const)) })]
		])
	),
	extended: source.draw(boolean)
})

/** A domain predicate VALUE >= 0 or VALUE <= 100, as Logic's comparisons record them. */
const boundOf = (atLeastZero: boolean): OpenExpr => ({
	kind: "compare",
	op: atLeastZero ? "ge" : "le",
	left: { kind: "value" },
	right: { kind: "literal", value: atLeastZero ? 0n : 100n }
})

/** The schema of a family's box at a variant, both by their picks. */
const familySchema = (spacePick: number, variantPick: number): AnySchema => {
	const space = pickFrom(spaces, spacePick)
	return space.schemaAt(pickIndex(variantPick, space.variants))
}

/** A stored relation, and the level that holds it alone. */
const Reading = relation("Reading", { id: int4, n: int4 }, ["id"])
const RuleBase = schema("Rules", [Reading], [])

/** Every Reading, as a derived relation of the level above: a statement over it is a rule over a query. */
const Kept = derived(
	"Kept",
	query(RuleBase).rule((r) => {
		const { id, n } = v(Reading, "reading")
		return r.match(Reading, { id, n }).find({ id, n })
	})
)

/** The level above Rules that derives Kept and states one rule over it, a check or a key. */
const ruleSchema = (statement: RuleStatement): AnySchema =>
	schema.extend(
		[RuleBase],
		"RulesTop",
		[Kept],
		[
			statement === "check"
				? check("Nonzero", Kept, (x) => Logic.not(Logic.eq(x.n, 0)))
				: key(on(Kept, "n"))
		]
	)

/**
 * The schema a case reads: the family's schema, the domains', or the rule's level, and its subject, it or an empty
 * level over it.
 */
export const subjectOf = (
	c: NamingCase
): { readonly base: AnySchema; readonly subject: AnySchema } => {
	const sub = c.subject
	const base =
		sub.kind === "family"
			? familySchema(sub.space, sub.variant)
			: sub.kind === "rule"
				? ruleSchema(sub.statement)
				: schema(
						"Domains",
						[
							relation(
								"Line",
								{
									id: int4,
									...Rec.fromEntries(
										Arr.map(
											sub.domains,
											(k, i) => [`f${i}`, rawDomain(k.name, int8, boundOf(k.atLeastZero))] as const
										)
									)
								},
								["id"]
							)
						],
						[]
					)
	return { base, subject: c.extended ? schema.extend([base], "Above", [], []) : base }
}

/**
 * A hashed name as the naming door's rule spells it, restated: `__`, the stem, `_` and the first fifty bits of the
 * SHA-256 of the identity's canonical encoding as ten characters of lowercase RFC 4648 base32.
 */
export const hashedName = (stem: string, canonical: string): string => {
	const bits = BigInt(`0x${Str.slice(0, 13)(sha256Hex(wellFormed(canonical)))}`) >> 2n
	const alphabet = Str.split("abcdefghijklmnopqrstuvwxyz234567", "")
	const digest = Arr.join(
		Arr.map(Arr.reverse(indices(10)), (i) =>
			Arr.getUnsafe(alphabet, Number((bits >> BigInt(5 * i)) & 31n))
		),
		""
	)
	return `__${stem}_${digest}`
}

/** The bytes of a text in UTF-8. */
export const bytesOf = (text: string): number => new TextEncoder().encode(text).length

export type NamingFeature =
	| CrossCheck
	| "a key statement"
	| "a readable row check"
	| "a hashed law column"
	| "an empty level above"
	| "a rule's trigger"

/** The situations of the production-names property: every cross-check, and every form a law is named in. */
const namingSituations = [
	"named native",
	"a containment over a selected side",
	"checked domain",
	"text domain",
	"a key statement",
	"a readable row check",
	"a hashed law column",
	"an empty level above",
	"a rule's trigger"
] as const satisfies ReadonlyArray<NamingFeature>

/** The least pick that selects option `index` among `n` (pickIndex's inverse): ⌈index·65536/n⌉. */
const pickOf = (index: number, n: number): number => Math.ceil((index * pickRange) / n)

/** The case of law family `space`'s box at variant `variant`, each by its position, read at its own level. */
const familyAt = (space: number, variant: number): NamingCase => ({
	subject: {
		kind: "family",
		space: pickOf(space, spaces.length),
		variant: pickOf(variant, defined(spaces[space], `law family ${space}`).variants)
	},
	extended: false
})

/**
 * The general law box's first variant: it declares a containment out of a selected side into a mutable target, a text
 * of a pattern, whose column takes the pattern's text domain, a field a law stores beside its rows, which a hashed law
 * column names, and its keys, natives the door names.
 */
const lawBoxFirst = familyAt(0, 0)

/** The general law box's space, the first of the families. */
const lawBoxSpace = defined(spaces[0], "the law box")

/** The general law box's first variant that states a row check, a native the door names readably. */
const lawBoxChecked = familyAt(
	0,
	defined(
		Option.getOrUndefined(
			Arr.findFirstIndex(lawBox.variants, (_, variant) =>
				Arr.some(lawBoxSpace.schemaAt(variant).statements, (s) => s.kind === "check")
			)
		),
		"a law box variant that states a row check"
	)
)

/** A rule over a derived relation, a check or a key, which its deferred constraint triggers hold. */
const ruleCase = (statement: RuleStatement, extended: boolean): NamingCase => ({
	subject: { kind: "rule", statement },
	extended
})

/** Each situation's case: the schema that holds it, so a case drawn for it reaches it on every draw. */
const namingCaseOf: { readonly [S in (typeof namingSituations)[number]]: NamingCase } = {
	"named native": lawBoxFirst,
	"a containment over a selected side": lawBoxFirst,
	"checked domain": {
		subject: { kind: "domains", domains: [{ name: "C", atLeastZero: true }] },
		extended: false
	},
	"text domain": lawBoxFirst,
	"a key statement": ruleCase("key", false),
	"a readable row check": lawBoxChecked,
	"a hashed law column": lawBoxFirst,
	"an empty level above": ruleCase("check", true),
	"a rule's trigger": ruleCase("check", false)
}

/**
 * The production-names property's space: drawn cases, and a steered case whose turn aims at a pending situation drawn as
 * the case that holds it (namingCaseOf), so the steered phase reaches every situation in at most as many cases as there
 * are.
 */
export const namingSpace: Aimed<NamingCase, NamingFeature> = aimed(namingCaseGen, {
	"named native": constant(namingCaseOf["named native"]),
	"a containment over a selected side": constant(
		namingCaseOf["a containment over a selected side"]
	),
	"checked domain": constant(namingCaseOf["checked domain"]),
	"text domain": constant(namingCaseOf["text domain"]),
	"a key statement": constant(namingCaseOf["a key statement"]),
	"a readable row check": constant(namingCaseOf["a readable row check"]),
	"a hashed law column": constant(namingCaseOf["a hashed law column"]),
	"an empty level above": constant(namingCaseOf["an empty level above"]),
	"a rule's trigger": constant(namingCaseOf["a rule's trigger"])
})
