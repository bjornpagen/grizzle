import { defined } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, Option, Record as Rec, type Scope } from "effect"
import type { OpenError, LayerError } from "#adapter/errors/execution.ts"
import { identity } from "#compiler/core/identity.ts"
import type { LawId } from "#compiler/core/ids.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { Logic } from "#compiler/public/compute.ts"
import { closedId, Numeric, Money, range, bool, int2, int4, int8 } from "#compiler/public/fields.ts"
import {
	type AnyRelation,
	type AnySchema,
	check,
	closed,
	contained,
	key,
	mirrors,
	on,
	relation,
	schema,
	select,
	type Statement
} from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import type { IdentifiedLaw } from "#compiler/types/changeset/changeset.ts"
import type { FieldBase } from "#compiler/types/fields/field.ts"
import { namedText } from "#test/support/closed/stored.ts"
import type { Installed } from "#test/support/install-migrate.ts"
import {
	type LawNames,
	lawNamesOf,
	parsedName,
	reportedLawId
} from "#test/support/kernel/naming.ts"
import {
	describeMutability,
	type Family,
	type Mutability,
	mutables
} from "#test/support/laws/boxes.ts"
import {
	everyFact,
	fieldsEqual,
	type HostFact,
	type HostLaw,
	type HostRelation,
	type HostSchema,
	type HostSelection,
	hostRange,
	type HostOp,
	type HostValue,
	openedUnits
} from "#test/support/laws/model.ts"
import { openWriter, servedApply, type LawSession } from "#test/support/laws/support.ts"
import type { Openable } from "#test/support/open.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * How a field's host number is given to grizzle and read back: as itself, a bigint, a Numeric, or a Money of whole
 * units; any other value as itself. An identity column is given as itself, and a direct writer's plain INSERT cannot
 * list it.
 */
type Encoding = "plain" | "bigint" | "decimal" | "money"

/** A relation as the host sees it, with each field's encoding; its mutability is its schema's (BoxParams). */
interface Rel {
	readonly host: Omit<HostRelation, "mutable" | "unit">
	readonly encodings: Readonly<Record<string, Encoding>>
}

const rel = (
	name: string,
	fields: ReadonlyArray<readonly [string, Encoding]>,
	keyFields: ReadonlyArray<string>
): Rel => ({
	host: {
		name,
		table: identity.table(parsedName(name)).identifier,
		fields: Arr.map(fields, ([field]) => ({
			name: field,
			column: identity.column(parsedName(field)).identifier
		})),
		key: keyFields
	},
	encodings: Rec.fromEntries(fields)
})

const encode = (encoding: Encoding, x: HostValue): unknown => {
	if (typeof x !== "number") {
		return x
	}
	switch (encoding) {
		case "plain":
			return x
		case "bigint":
			return BigInt(x)
		case "decimal":
			return Numeric.of(BigInt(x))
		case "money":
			return Money.of(BigInt(x) * 100n)
	}
}

/** A column read back as the host spells its value: money as its whole units. */
const readColumn = (encoding: Encoding, column: string): string =>
	encoding === "money"
		? `(${quoteIdent(column)}::numeric)::int8::text`
		: `${quoteIdent(column)}::text`

/** The selector a point draws on a side: none, or a field and the value its facts hold. */
type Selection =
	| { readonly kind: "every" }
	| { readonly kind: "selected"; readonly field: string; readonly value: HostValue }
const every: Selection = { kind: "every" }
const selectionOf = (s: Selection): HostSelection =>
	s.kind === "every" ? everyFact : fieldsEqual({ [s.field]: s.value })

/** The field whose conversion fills the 63 bytes a declared name may take, which selects the tagged containment's
 * target: every name derived from it is hashed, its stem cut to fit. */
const longSelector = "flaggedForReviewByTheAuditTeamDuringTheQuarterlyClose"

const stages = ["draft", "paid", "void"] as const
const Stage = closed.ordered("Stage", stages)

const label = int4
const lang = str.regex("^[a-z]{2}$")
const parentFields = {
	flag: bool,
	level: int2,
	lang,
	stage: closedId(Stage),
	note: label
} as const

const childFields = {
	id: int4,
	flag: bool,
	level: int2,
	lang,
	stage: closedId(Stage)
} as const

const ParentI2 = relation("Parent", { id: int2, ...parentFields }, ["id"])
const ChildI2 = relation("Child", { ...childFields, parent: int2 }, ["id"])
const ParentI8 = relation("Parent", { id: int8, ...parentFields }, ["id"])
const ChildI8 = relation("Child", { ...childFields, parent: int8 }, ["id"])
const ParentI4 = relation("Parent", { id: int4, ...parentFields }, ["id"])
const ChildI4 = relation("Child", { ...childFields, parent: int4 }, ["id"])
const ParentLong = relation("Parent", { id: int4, [longSelector]: bool, note: label }, ["id"])
const ChildLong = relation("Child", { id: int4, parent: int4, note: label }, ["id"])
const Run = relation("Parent", { id: int8, stage: closedId(Stage), note: label }, ["id"])
const Paid = relation("Child", { parent: int8, note: label }, ["parent"])

const RotaI2 = relation("Rota", { site: int2, during: range(int4), open: bool }, ["site", "during"])

const VisitI2 = relation("Visit", { id: int4, site: int2, during: range(int4), billable: bool }, [
	"id"
])

const RotaI8 = relation("Rota", { site: int8, during: range(int4), open: bool }, ["site", "during"])

const VisitI8 = relation("Visit", { id: int4, site: int8, during: range(int4), billable: bool }, [
	"id"
])

const Left = relation("Left", { id: int4, a: int4, b: int4 }, ["id"])
const Right = relation("Right", { id: int4, a: int4, b: int4 }, ["id"])

/** The host's view of each relation, its fields in heading order with their encodings. */
const enc = (
	fields: ReadonlyArray<string>,
	encoding: Encoding
): ReadonlyArray<readonly [string, Encoding]> => Arr.map(fields, (f) => [f, encoding] as const)
const parentRest = enc(["flag", "level", "lang", "stage", "note"], "plain")
const childRest = enc(["id", "flag", "level", "lang", "stage"], "plain")
const parentHost = (k: Encoding): Rel => rel("Parent", [["id", k], ...parentRest], ["id"])
const childHost = (k: Encoding): Rel => rel("Child", [...childRest, ["parent", k]], ["id"])
const rotaHost = (k: Encoding): Rel =>
	rel("Rota", [["site", k], ...enc(["during", "open"], "plain")], ["site", "during"])

const visitHost = (k: Encoding): Rel =>
	rel("Visit", [["id", "plain"], ["site", k], ...enc(["during", "billable"], "plain")], ["id"])

/** A point's laws, stated to the host over the law names of its schema. */
type HostLaws = (laws: LawNames) => ReadonlyArray<HostLaw>

/**
 * One point: its traits, its relations' values by name, its law statements, and the host's relations and laws. Its
 * schema is its relations and statements with the `mutable` statements of the relations its BoxParams declare mutable,
 * each written by every writer (boxSchema).
 */
interface Point {
	readonly name: string
	readonly traits: ReadonlyArray<string>
	readonly values: Readonly<Record<string, AnyRelation & Openable<FieldBase>>>
	readonly statements: ReadonlyArray<Statement>
	readonly relations: ReadonlyArray<Rel>
	readonly laws: HostLaws
}

const keyLaw = (
	laws: LawNames,
	r: AnyRelation & { readonly name: string },
	fields: ReadonlyArray<string>
): HostLaw => ({
	kind: "key",
	law: laws.primaryKeyLaw(r),
	relation: r.name,
	fields,
	selection: everyFact
})

/** Selected-source containment points: each a native foreign key from the selected side's generated columns. */
const containmentI2 = contained(
	on(
		select(ChildI2, (c) => c.flag),
		"parent"
	),
	on(ParentI2, "id")
)
const containmentI8 = contained(
	on(
		select(ChildI8, (c) => Logic.eq(c.stage, "paid")),
		"parent"
	),
	on(ParentI8, "id")
)

const containmentI4 = contained(
	on(
		select(ChildI4, (c) => Logic.eq(c.lang, "en")),
		"parent"
	),
	on(ParentI4, "id")
)
const childParentKey = key(on(ChildI4, "parent"))
const taggedLong = contained(
	on(ChildLong, "parent"),
	on(
		select(ParentLong, (r) => r[longSelector]),
		"id"
	)
)
/** The mirrors' parents of level 2, and their children, keyed by parent: the containment into them needs a key. */
const levelTwoParents = on(
	select(ParentI2, (r) => Logic.eq(r.level, 2)),
	"id"
)
const childParent = on(ChildI2, "parent")
const childParentI2Key = key(childParent)
const mirrorsI2 = mirrors(levelTwoParents, childParent)
/** The paid runs, mirrored with their child: a paid run has its child, and a child's run is paid. */
const paidRuns = on(
	select(Run, (r) => Logic.eq(r.stage, "paid")),
	"id"
)
const paidArm = mirrors(on(Paid, "parent"), paidRuns)

const selectedContainment =
	(law: (laws: LawNames) => LawId, selector: Selection): HostLaws =>
	(laws) => [
		{
			kind: "contained",
			law: law(laws),
			source: { relation: "Child", fields: ["parent"], selection: selectionOf(selector) },
			target: { relation: "Parent", fields: ["id"], selection: everyFact }
		}
	]

const containmentPoints: Arr.NonEmptyReadonlyArray<Point> = [
	{
		name: "a containment over an int2 key, a boolean selector",
		traits: ["family containment", "key int2", "selector boolean"],
		statements: [containmentI2],
		values: { Parent: ParentI2, Child: ChildI2 },
		relations: [parentHost("plain"), childHost("plain")],
		laws: (laws) => [
			keyLaw(laws, ParentI2, ["id"]),
			keyLaw(laws, ChildI2, ["id"]),
			...selectedContainment((l) => l.lawOf(containmentI2), {
				kind: "selected",
				field: "flag",
				value: true
			})(laws)
		]
	},
	{
		name: "a containment over an int8 key, a closed handle selector",
		traits: ["family containment", "key int8", "selector closed"],
		statements: [containmentI8],
		values: { Parent: ParentI8, Child: ChildI8 },
		relations: [parentHost("bigint"), childHost("bigint")],
		laws: (laws) => [
			keyLaw(laws, ParentI8, ["id"]),
			keyLaw(laws, ChildI8, ["id"]),
			...selectedContainment((l) => l.lawOf(containmentI8), {
				kind: "selected",
				field: "stage",
				value: "paid"
			})(laws)
		]
	},
	{
		name: "a containment over an int4 key whose source names it by a candidate key",
		traits: ["family containment", "key int4", "selector text", "witness by a candidate key"],
		statements: [containmentI4, childParentKey],
		values: { Parent: ParentI4, Child: ChildI4 },
		relations: [parentHost("plain"), childHost("plain")],
		laws: (laws) => [
			keyLaw(laws, ParentI4, ["id"]),
			keyLaw(laws, ChildI4, ["id"]),
			{
				kind: "key",
				law: laws.lawOf(childParentKey),
				relation: "Child",
				fields: ["parent"],
				selection: everyFact
			},
			...selectedContainment((l) => l.lawOf(containmentI4), {
				kind: "selected",
				field: "lang",
				value: "en"
			})(laws)
		]
	},
	{
		name: "a containment into a target selected by a field of 63 bytes",
		traits: ["family tagged containment", "key int4", "a selector field of 63 bytes"],
		statements: [taggedLong],
		values: { Parent: ParentLong, Child: ChildLong },
		relations: [
			rel(
				"Parent",
				[
					["id", "plain"],
					[longSelector, "plain"],
					["note", "plain"]
				],
				["id"]
			),
			rel("Child", enc(["id", "parent", "note"], "plain"), ["id"])
		],
		laws: (laws) => [
			keyLaw(laws, ParentLong, ["id"]),
			keyLaw(laws, ChildLong, ["id"]),
			{
				kind: "contained",
				law: laws.lawOf(taggedLong),
				source: { relation: "Child", fields: ["parent"], selection: everyFact },
				target: {
					relation: "Parent",
					fields: ["id"],
					selection: fieldsEqual({ [longSelector]: true })
				}
			}
		]
	},
	{
		name: "mirrors over an int2 key, an int2 selector",
		traits: ["family mirrors", "key int2", "selector int2"],
		statements: [childParentI2Key, mirrorsI2],
		values: { Parent: ParentI2, Child: ChildI2 },
		relations: [parentHost("plain"), childHost("plain")],
		laws: (laws) => [
			keyLaw(laws, ParentI2, ["id"]),
			keyLaw(laws, ChildI2, ["id"]),
			{
				kind: "key",
				law: laws.lawOf(childParentI2Key),
				relation: "Child",
				fields: ["parent"],
				selection: everyFact
			},
			{
				kind: "contained",
				law: laws.lawOf(contained(childParent, levelTwoParents)),
				source: { relation: "Child", fields: ["parent"], selection: everyFact },
				target: { relation: "Parent", fields: ["id"], selection: fieldsEqual({ level: 2 }) }
			},
			{
				kind: "contained",
				law: laws.lawOf(contained(levelTwoParents, childParent)),
				source: { relation: "Parent", fields: ["id"], selection: fieldsEqual({ level: 2 }) },
				target: { relation: "Child", fields: ["parent"], selection: everyFact }
			}
		]
	},
	{
		name: "a tagged arm over an int8 key, one handle of three armed",
		traits: ["family tagged arm", "key int8"],
		statements: [paidArm],
		values: { Parent: Run, Child: Paid },
		relations: [
			rel(
				"Parent",
				[
					["id", "bigint"],
					["stage", "plain"],
					["note", "plain"]
				],
				["id"]
			),
			rel(
				"Child",
				[
					["parent", "bigint"],
					["note", "plain"]
				],
				["parent"]
			)
		],
		laws: (laws) => [
			keyLaw(laws, Run, ["id"]),
			keyLaw(laws, Paid, ["parent"]),
			{
				kind: "contained",
				law: laws.mirrorsOf(paidArm).forward,
				source: { relation: "Child", fields: ["parent"], selection: everyFact },
				target: { relation: "Parent", fields: ["id"], selection: fieldsEqual({ stage: "paid" }) }
			},
			{
				kind: "contained",
				law: laws.mirrorsOf(paidArm).reverse,
				source: { relation: "Parent", fields: ["id"], selection: fieldsEqual({ stage: "paid" }) },
				target: { relation: "Child", fields: ["parent"], selection: everyFact }
			}
		]
	}
]

/** Range coverage points. */
const coverageI2 = contained(
	on(
		select(VisitI2, (v) => v.billable),
		"site",
		"during"
	),
	on(RotaI2, "site", "during")
)

const openRotasI8 = select(RotaI8, (r) => r.open)

const coverageI8 = contained(on(VisitI8, "site", "during"), on(openRotasI8, "site", "during"))

/**
 * The range key over the open rotas, which the coverage into them needs: its PERIOD foreign key references their range
 * law columns, which only a UNIQUE ... WITHOUT OVERLAPS of their own keys apart.
 */
const openRotaKeyI8 = key(on(openRotasI8, "site", "during"))

/**
 * A coverage point: the coverage `law` from the visits `visits` selects into the rotas `rotas` selects, and `keys`, the
 * range key over a selected target the coverage needs, none into every rota.
 */
const coveragePoint = (
	rota: AnyRelation & Openable<FieldBase>,
	visit: AnyRelation & Openable<FieldBase>,
	k: Encoding,
	law: ReturnType<typeof contained>,
	keys: ReadonlyArray<ReturnType<typeof key>>,
	visits: Selection,
	rotas: Selection,
	traits: ReadonlyArray<string>
): Point => ({
	name: Arr.join(traits, ", "),
	traits,
	statements: [...keys, law],
	values: { Rota: rota, Visit: visit },
	relations: [rotaHost(k), visitHost(k)],
	laws: (laws) => [
		{
			kind: "rangeKey",
			law: laws.primaryKeyLaw(rota),
			relation: "Rota",
			scalars: ["site"],
			range: "during",
			selection: everyFact
		},
		...Arr.map(keys, (statement): HostLaw => ({
			kind: "rangeKey",
			law: laws.lawOf(statement),
			relation: "Rota",
			scalars: ["site"],
			range: "during",
			selection: selectionOf(rotas)
		})),
		keyLaw(laws, visit, ["id"]),
		{
			kind: "covered",
			law: laws.lawOf(law),
			source: { relation: "Visit", fields: ["site"], selection: selectionOf(visits) },
			target: { relation: "Rota", fields: ["site"], selection: selectionOf(rotas) },
			range: { source: "during", target: "during" }
		}
	]
})

const coveragePoints: Arr.NonEmptyReadonlyArray<Point> = [
	coveragePoint(
		RotaI2,
		VisitI2,
		"plain",
		coverageI2,
		[],
		{ kind: "selected", field: "billable", value: true },
		every,
		["family coverage", "key int2", "selected source"]
	),
	coveragePoint(
		RotaI8,
		VisitI8,
		"bigint",
		coverageI8,
		[openRotaKeyI8],
		every,
		{ kind: "selected", field: "open", value: true },
		["family coverage", "key int8", "selected target"]
	)
]

/** Two relations, a row check of one declared name each. */
const leftDistinct = check("Distinct", Left, (x) => Logic.ne(x.a, x.b))
const rightDistinct = check("Distinct", Right, (x) => Logic.ne(x.a, x.b))
const checkPoints: Arr.NonEmptyReadonlyArray<Point> = [
	{
		name: "two relations, a row check of one declared name each",
		traits: ["family row checks", "a check name two relations declare"],
		statements: [leftDistinct, rightDistinct],
		values: { Left, Right },
		relations: [
			rel("Left", enc(["id", "a", "b"], "plain"), ["id"]),
			rel("Right", enc(["id", "a", "b"], "plain"), ["id"])
		],
		laws: (laws) => [
			keyLaw(laws, Left, ["id"]),
			keyLaw(laws, Right, ["id"]),
			{
				kind: "check",
				law: laws.lawOf(leftDistinct),
				relation: "Left",
				holds: (f: HostFact) => f["a"] !== f["b"]
			},
			{
				kind: "check",
				law: laws.lawOf(rightDistinct),
				relation: "Right",
				holds: (f: HostFact) => f["a"] !== f["b"]
			}
		]
	}
]

const points: Arr.NonEmptyReadonlyArray<Point> = Arr.appendAll(
	Arr.appendAll(containmentPoints, coveragePoints),
	checkPoints
)

/** A point of the box with the mutability of each of its relations, by the name its values give it. */
interface BoxParams {
	readonly mutable: Mutability<string>
	readonly point: Point
}

/** The schema of a box point under a name: its relations, its statements, and its relations' `mutable` statements. */
const boxSchema = (p: BoxParams, name: string): AnySchema =>
	schema(
		name,
		[Stage, ...Rec.values(p.point.values)],
		[...p.point.statements, ...mutables(p.mutable, p.point.values)]
	)

const hostOf = (p: BoxParams): HostSchema => ({
	relations: openedUnits(
		Arr.map(p.point.relations, (r): Omit<HostRelation, "unit"> => ({
			...r.host,
			mutable: defined(p.mutable[r.host.name], `the mutability of ${r.host.name}`)
		}))
	),
	laws: p.point.laws(lawNamesOf(boxSchema(p, "families")))
})

const encodingOf = (r: Rel, field: string): Encoding => r.encodings[field] ?? "plain"

/**
 * The session of `app` on an installation: its ChangeSets built at run time over the relation values by name, each
 * value at its field's carrier, and the state read back as the host spells it.
 */
const boxSession = (
	p: BoxParams,
	installed: Installed
): Effect.Effect<LawSession, LayerError | OpenError, Substrate | Scope.Scope> =>
	Effect.gen(function* () {
		const s = yield* Substrate
		const value = boxSchema(p, installed.declared)
		const opened = yield* openWriter({ installed, schema: value })
		const applied = servedApply(opened, p.point.values)
		const host = hostOf(p)
		const q = quoteIdent(installed.schema)
		const table = (r: Rel) => `${q}.${quoteIdent(r.host.table)}`
		const relOf = (name: string): Rel => {
			const r = Arr.findFirst(p.point.relations, (x) => x.host.name === name)
			if (Option.isNone(r)) {
				throw new Error(`no relation ${name}`)
			}
			return r.value
		}
		const apply = (ops: ReadonlyArray<HostOp>) =>
			applied(
				Arr.map(ops, (o) => {
					const r = relOf(o.relation)
					return {
						...o,
						facts: Arr.map(o.facts, (f) =>
							Rec.fromEntries(
								Arr.map(Rec.toEntries(f), ([field, x]) => [field, encode(encodingOf(r, field), x)])
							)
						)
					}
				})
			)
		return {
			host,
			apply,
			reported: (refused: IdentifiedLaw) =>
				reportedLawId(installed.installation.described, refused),
			read: Effect.forEach(p.point.relations, (r) => {
				const texts = Arr.map(r.host.fields, (f) =>
					namedText(installed.installation, r.host.name, f.name)
				)
				return Effect.map(
					s.admin.queryValues(
						`SELECT ${Arr.join(
							Arr.map(r.host.fields, (f) => readColumn(encodingOf(r, f.name), f.column)),
							", "
						)} FROM ${table(r)}`,
						[]
					),
					(rows) =>
						Arr.map(rows, (row) =>
							Arr.map(texts, (text, i) =>
								text(String(defined(row[i], `${r.host.name}'s column ${i}`)))
							)
						)
				)
			})
		}
	})

/** The family over `pointsOf` the box's points, each with every relation immutable and with every one mutable. */
const boxOf = (
	caseLabel: string,
	pointsOf: Arr.NonEmptyReadonlyArray<Point>
): Family<BoxParams> => ({
	label: caseLabel,
	variants: Arr.flatMap([false, true] as const, (declared) =>
		Arr.map(pointsOf, (point): BoxParams => ({
			mutable: Rec.map(point.values, () => declared),
			point
		}))
	),
	describe: (p) => `${describeMutability(p.mutable)}, ${p.point.name}`,
	traits: (p) => p.point.traits,
	/**
	 * Every relation of every point draws from these: a few keys, so a group fills past its bounds; caps around the
	 * literal bounds; ranges whose adjacent pairs cover a visit only together.
	 */
	domains: {
		Parent: {
			id: [1, 2, 3],
			flag: [true, false],
			level: [1, 2],
			lang: ["en", "fr"],
			stage: stages,
			note: [1, 2],
			[longSelector]: [true, false]
		},
		Child: {
			id: [1, 2, 3, 4],
			parent: [1, 2, 3, 4],
			flag: [true, false],
			level: [1, 2],
			lang: ["en", "fr"],
			stage: stages,
			note: [1, 2]
		},
		Rota: {
			site: [1, 2],
			during: [hostRange(0, 5), hostRange(5, 10), hostRange(0, 10), hostRange(3, 7)],
			open: [true, false]
		},
		Visit: {
			id: [1, 2, 3],
			site: [1, 2],
			during: [hostRange(3, 7), hostRange(0, 5), hostRange(6, 10), hostRange(2, 4)],
			billable: [true, false]
		},
		Left: { id: [1, 2, 3], a: [1, 2], b: [1, 2] },
		Right: { id: [1, 2, 3], a: [1, 2], b: [1, 2] }
	},
	host: hostOf,
	schema: (p) => (name) => boxSchema(p, name),
	connect: boxSession
})

/**
 * The law-family box: one family whose schemas range over the coordinates where grizzle's laws have broken, every
 * point a small schema stated twice, to grizzle through the public builders and to the host (model.ts) as its laws'
 * violation queries. The family suite (suites/family.ts) and the direct-writer suite (suites/direct.ts) draw from it;
 * every point's coordinates are its traits, each of which must meet a refusal by every kind of law from a selected
 * side (suites/family.ts fromSelected) of a point that holds it.
 *
 * The coordinates (family, side, selector, carrier, bound) and the dictionary they are drawn from:
 *
 * - selected-source containment `contained(on(select(Child, φ), "parent"), on(Parent, "id"))`, a native foreign key
 *   from the selected side's STORED generated column, over a key of int2, int8 or text, φ the equality of a boolean,
 *   int2, text or a closed handle; one whose paired field is a candidate key of the source;
 * - a containment into a selected target, a native foreign key, selected by a field whose converted name fills the 63
 *   bytes a declared name may take, so the law column and the foreign key derived from it are hashed with their stems
 *   cut to fit, and its law's identity must name its constraint;
 * - mirrors over an int2 key and an int2 selector, the child's `parent` a candidate key: its two containments, each a
 *   native foreign key;
 * - a tagged arm over an int8 key, one handle armed of three: the arm in its parent selected by the handle, and the
 *   parent selected by the handle in its arm, each a native foreign key;
 * - range coverage `contained(on([select(]Visit[)], "site", "during"), on([select(]Rota[)], "site", "during"))` over an
 *   int2 or int8 site: a selected source, a PERIOD foreign key from its range law column that never judges a source
 *   outside its selection, or a selected target, a PERIOD foreign key into the target's, keyed apart by the target
 *   side's own range key;
 * - two relations each declaring a row check of one name, each refused under its own law.
 *
 * The capacity points went with `capacity`: a count or a weight per group is a counted family with a fold
 * (test/pg/fin), and a float sum is refused by `Monoid.sum`'s carriers (fin.md §4.3).
 *
 * A value is drawn on the host as a number and given to grizzle and read back at its field's carrier: a bigint for
 * int8, a Numeric for numeric, a Money of whole units for money.
 */
export const lawBox: Family<BoxParams> = boxOf("the law-family box", points)
