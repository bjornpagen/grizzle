import { indices } from "@bjornpagen/grizzle-text/base/array"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { defined } from "@bjornpagen/testing/assert"
import { array, boolean, constant, element, type Gen, int, map } from "@bjornpagen/testing/gen"
import { type Swarm, swarm, swarmChoice, weightOf } from "@bjornpagen/testing/swarm"
import {
	Array as Arr,
	Effect,
	Equal,
	Formatter,
	Option,
	Order,
	pipe,
	Record as Rec,
	Result as EffectResult,
	String as Str
} from "effect"
import type { Named } from "#compiler/core/errors.ts"
import { type FieldName, statedFieldName } from "#compiler/core/field-name.ts"
import {
	closedIdFieldBytes,
	conversionOf as converts,
	identity,
	nameFaultText,
	parseDeclaredName
} from "#compiler/core/identity.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import type { CodeSlot } from "#compiler/core/slots.ts"
import { quoteIdent, quoteString } from "#compiler/core/text.ts"
import type { Declarations, Rename } from "#compiler/deploy/diff/plan.ts"
import { type Codebook, rosterCodec, noHistory } from "#compiler/ir/codes.ts"
import {
	admitLoginRoles,
	declaredNaming,
	decodeRoleOver,
	everyFact,
	type FieldDecl,
	type FieldDesc,
	type LiteralDesc,
	type LoginDesc,
	type RoleEntryDesc,
	type SchemaDesc,
	type SideDesc
} from "#compiler/ir/desc.ts"
import type { TypedLiteral } from "#compiler/ir/expr.ts"
import {
	type IntegerCarrier,
	rosterOf,
	type ScalarType,
	sameScalarType
} from "#compiler/ir/scalar.ts"
import { admitSchemaDesc } from "#compiler/schema/admit.ts"
import type { ColumnDef } from "#compiler/sql/ast.ts"
import { builtinType } from "#compiler/sql/build.ts"
import { printType } from "#compiler/sql/print.ts"
import { succeeded } from "#test/support/assert.ts"
import type {
	SchemaDesc as AuthoredSchemaDesc,
	AuthoredStatementDesc as StatementDesc
} from "#test/support/fixtures/ir/desc.ts"
import { describedLogin, describedPlan } from "#test/support/generate-draft.ts"
import {
	admittedByFeature,
	catalogConversions,
	catalogTypeNames
} from "#test/support/kernel/dict.ts"
import type { Placeholder } from "#test/support/migrate/review.ts"
import {
	fieldDescOf,
	int4Type,
	int8Type,
	keyFieldType,
	typedLiteralDesc,
	resolveValue,
	literalRowKey,
	type Spelling,
	scalarOfSpec
} from "#test/support/oracle/gen/domain.ts"

import { parsedName, parsedSchemaName } from "#test/support/kernel/naming.ts"
import {
	type FactsSketch,
	factsSketchGen,
	factValues,
	type LiteralRow,
	resolveFacts,
	type ValueFacts
} from "#test/support/oracle/gen/facts.ts"
import {
	allKeys,
	closedIdType,
	containmentFrom,
	defaultSchemaLimits,
	fullDataSwarm,
	type GenClosed,
	type GenContainment,
	type GenRelation,
	type GenSchema,
	keyIndices,
	rangeCoverage,
	resolveSchema,
	type SchemaLimits,
	type SchemaSketch,
	schemaDesc,
	schemaName,
	schemaSketchGen
} from "#test/support/oracle/gen/schema.ts"
import type { RealInstallPlan } from "#test/support/oracle/install/real.ts"
import { nonEmptyList } from "#test/support/oracle/pick.ts"
import { type CaseValue, caseValue, inputText } from "#test/support/oracle/runner.ts"
import { pickGen, pickIndex, pickOf } from "#test/support/pick.ts"
import { upTo } from "#test/support/up-to.ts"

/** The kinds a path may draw, each a swarm feature: the edits a successor applies to its predecessor's sketch, the
 * edits of its extras, and the renames a renamed path makes.
 *
 * Generated migration paths: a random schema A, its successor B and B's successor C, each an oracle schema
 * (, read only here), with A's facts; the decisions of a reviewer who chooses the path's own
 * renames (the reviewing itself is); and the model of the facts a migration carries.
 *
 * A successor is A's sketch with a few edits, so B stays close to A and the draft exercises the migration rules
 * rather than a wholesale replacement: a field added, removed or retyped, the primary key or the candidate keys
 * changed, `mutable` declared or removed, a containment added or removed, a relation added or removed, a closed
 * handle added, a closed payload replaced, a closed roster added, which moves every palette type and so retypes
 * many fields at once, a relation the predecessor removed declared again, created afresh, a candidate key promoted
 * to the primary key with the next relation's containment into it, and a relation given back A's declaration of it,
 * which declares again the fields an earlier edit removed, with their keys and containment. Beside the oracle schema each
 * version carries what the oracle schema has no form for, each by pick into its relations and fields so renames carry
 * it along: bound checks on integer fields (a law family a successor adds to, changes and removes), and relations the
 * role `reader` does not hold (a successor drops or adds them, its view going or coming). Every sketch resolves to a valid schema, and so does every edited one.
 *
 * A renamed path (renamedDrawGen) also makes a few renames in B, and maybe in C, as a user renames: relations and
 * fields, a field of a key a containment references, a field with its type changed, a relation with the type of one of
 * its fields changed (which, with the key edits, also renames relations whose primary key changes), two names swapped, a closed
 * roster, a relation renamed to the name a roster renamed away had (a hop across kinds, whose PostgreSQL type names
 * collide), a name renamed to another spelling of it that converts to the same identifier (an alias, which drafts no
 * statement), a name renamed to a name of the identifier dictionary (identifiers longer
 * than 63 bytes that differ after byte 54, digit boundaries, reserved words), a relation or a closed roster renamed to
 * the name of a PostgreSQL type or function (its row type or enum then a type of that name), and, in C, a name renamed to the name of
 * one B removed, which B's migration dropped; each name maybe renamed twice or back. It may also reorder a closed roster's handles or
 * remove its last one, which the draft rebuilds the enum for, a removed handle mapped by the reviewer to the new roster's
 * first, or rename one of its handles in place, which the reviewer confirms. Where the draft offers a candidate rename
 * for a rename the path made, a reviewer who chooses chooses it.
 *
 * Which edits, extras and renames a path draws is a swarm: each path turns some kinds
 * off, so paths with few kinds are drawn as often as paths with most, each change draws its kind among those the swarm
 * left on, as often as its weight, and every pick into what is there is a pick over 0..0xffff, without modulo skew.
 *
 * The facts a migration carries, as the drafted rules say: a relation of both A and B keeps each of its rows; a field
 * both declare with one type keeps its value, a closed handle B's roster removed taking the roster's first; a field B
 * adds, or retypes, holds the reviewer's value, here the typed default of its B type, unless B's foreign key pairs the
 * added field with a field of the row A's foreign key named, whose value it then takes (carriedFields); a field B
 * removes is dropped and leaves B's heading; a chosen rename, or a rename to
 * an alias, carries the relation's rows or the field's values under the new name. A relation only B declares starts
 * empty. Rows whose carried form would break a law of B fail the migration's validation, which is a reviewed data
 * step, so the model loads into A only the facts whose carried forms are lawful in B, and the rows of A they need: the
 * result is a fixpoint of removals. */
const editKinds = [
	"addColumn",
	"dropColumn",
	"retype",
	"primaryKey",
	"candidateKeys",
	"mutable",
	"containment",
	"addRelation",
	"dropRelation",
	"addHandle",
	"payload",
	"addClosed",
	"revive",
	"promoteKey",
	"restore"
] as const
type EditKind = (typeof editKinds)[number]

const extraKinds = ["addCheck", "changeCheck", "removeChecks", "toggleRead", "addCoded"] as const
type ExtraKind = (typeof extraKinds)[number]

const renameKinds = [
	"relation",
	"column",
	"retyped",
	"relationRetyped",
	"swapRelations",
	"swapColumns",
	"closed",
	"hop",
	"alias",
	"dictionary",
	"catalog",
	"ontoRemoved",
	"removeHandle"
] as const
type RenameKind = (typeof renameKinds)[number]

type PathKind = EditKind | ExtraKind | RenameKind
const pathKinds = [...editKinds, ...extraKinds, ...renameKinds] as const

/** The picks one edit, extra edit or rename resolves against what is there: picks over 0..0xffff into lists, a mask of
 * columns, masks of candidate keys and a flag. */
interface Picks {
	readonly first: number
	readonly second: number
	readonly third: number
	readonly mask: number
	readonly masks: ReadonlyArray<number>
	readonly flag: boolean
}

const picksGen: Gen<Picks> = (source) => ({
	first: source.draw(pickGen),
	second: source.draw(pickGen),
	third: source.draw(pickGen),
	mask: source.draw(int(0, 31)),
	masks: source.draw(array(int(0, 31), { min: 0, max: 2 })),
	flag: source.draw(boolean)
})

/** One drawn change: its kind, which the path's swarm chose, and its picks. */
interface Change<K> {
	readonly kind: K
	readonly picks: Picks
}

type Edit = Change<EditKind>
type ExtraEdit = Change<ExtraKind>
type RenameEdit = Change<RenameKind>

/** One change whose kind the path's swarm chooses among `kinds`, each as often as its weight, and the first when the
 * swarm turns every one off. */
const changeGen =
	<K extends PathKind>(
		drawn: Swarm<PathKind>,
		kinds: readonly [K, ...ReadonlyArray<K>]
	): Gen<Change<K>> =>
	(source) => ({ kind: source.draw(swarmChoice(drawn, kinds)), picks: source.draw(picksGen) })

/** The item a pick selects, or undefined in an empty list. */
const at = <A>(xs: ReadonlyArray<A>, pick: number): A | undefined =>
	xs.length === 0 ? undefined : xs[pickIndex(pick, xs.length)]

/** The index a pick selects in a list of `n`, which must hold one. */
const indexIn = (pick: number, n: number): number => pickIndex(pick, Math.max(1, n))

/** The palette picks a column draws from: the oracle generator reads a column's number as a palette pick. */
const palettePicks = 8

type RelationSketch = SchemaSketch["relations"][number]
type ClosedSketch = SchemaSketch["closed"][number]

/** A mask with bit `bit` removed and the bits above it moved down, so a key keeps naming the same columns once one
 * before them is removed. */
const withoutBit = (mask: number, bit: number): number =>
	(mask & ((1 << bit) - 1)) | ((mask >> (bit + 1)) << bit)

/** The most handles a roster grows to. */
const maxHandles = 4

const applyEdit = (
	sketch: SchemaSketch,
	donor: SchemaSketch,
	first: SchemaSketch,
	limits: SchemaLimits,
	{ kind, picks }: Edit
): SchemaSketch => {
	const relations = [...sketch.relations]
	const closed = [...sketch.closed]
	const n = relations.length
	const replace = (f: (r: RelationSketch) => RelationSketch): SchemaSketch => {
		if (n === 0) {
			return sketch
		}
		const i = indexIn(picks.first, n)
		const r = relations[i]
		if (r === undefined) {
			return sketch
		}
		relations[i] = f(r)
		return { ...sketch, relations }
	}
	switch (kind) {
		case "addColumn":
			return replace((r) =>
				r.columns.length >= limits.maxColumns
					? r
					: { ...r, columns: [...r.columns, pickIndex(picks.second, palettePicks)] }
			)
		case "dropColumn":
			return replace((r) => {
				if (r.columns.length <= 1) {
					return r
				}
				const bit = indexIn(picks.second, r.columns.length)
				return {
					...r,
					columns: Arr.remove(r.columns, bit),
					pkMask: withoutBit(r.pkMask, bit),
					keyMasks: Arr.map(r.keyMasks, (m) => withoutBit(m, bit))
				}
			})
		case "retype":
			return replace((r) => {
				const column = indexIn(picks.second, r.columns.length)
				return {
					...r,
					columns: Arr.map(r.columns, (c, i) =>
						i === column ? pickIndex(picks.third, palettePicks) : c
					)
				}
			})
		case "primaryKey":
			return replace((r) => ({ ...r, pkMask: picks.mask, pure: picks.flag }))
		case "candidateKeys":
			return replace((r) => ({ ...r, keyMasks: [...picks.masks] }))
		case "mutable":
			return replace((r) => ({ ...r, mutable: !r.mutable }))
		case "containment":
			return replace((r) => ({
				...r,
				fk: { enabled: picks.flag, target: pickIndex(picks.second, 4), typed: false }
			}))
		case "addRelation": {
			const added = at(donor.relations, picks.first)
			if (added === undefined || n >= limits.maxRelations) {
				return sketch
			}
			return { ...sketch, relations: [...relations, added] }
		}
		case "dropRelation":
			if (n <= 1) {
				return sketch
			}
			return { ...sketch, relations: Arr.remove(relations, indexIn(picks.first, n)) }
		case "addHandle": {
			const k = indexIn(picks.first, closed.length)
			const c = closed[k]
			if (c === undefined || c.pattern.slots.length >= maxHandles) {
				return sketch
			}
			closed[k] = {
				...c,
				pattern: {
					...c.pattern,
					slots: [...c.pattern.slots, { kind: "live", handle: `G${c.pattern.slots.length}` }]
				},
				payload: Arr.map(c.payload, (p) => ({
					...p,
					/** The new handle's code takes a payload value too: the column's first. */
					values: [...p.values, ...p.values.slice(0, 1)]
				}))
			}
			return { ...sketch, closed }
		}
		case "payload": {
			const k = indexIn(picks.first, closed.length)
			const c = closed[k]
			const from: ClosedSketch | undefined = at(donor.closed, picks.second)
			if (c === undefined || from === undefined) {
				return sketch
			}
			/** The codes of this roster, each of which the donor's payload columns hold a value for, the donor's in turn. */
			const codes = c.pattern.slots.length
			closed[k] = {
				...c,
				payload: Arr.map(from.payload, (p) => ({
					...p,
					values: Arr.flatMap(
						upTo(codes, (i) => i),
						(i) => Option.toArray(Arr.get(p.values, i % Math.max(p.values.length, 1)))
					)
				}))
			}
			return { ...sketch, closed }
		}
		case "addClosed": {
			const from: ClosedSketch | undefined = at(donor.closed, picks.first)
			if (from === undefined || closed.length >= limits.maxClosed) {
				return sketch
			}
			return { ...sketch, closed: [...closed, from] }
		}
		case "revive": {
			/** Relations are named by position, so the first one's relation at this one's next position comes back under
			 * its own name. */
			const back = first.relations[n]
			if (back === undefined || n >= limits.maxRelations) {
				return sketch
			}
			return { ...sketch, relations: [...relations, back] }
		}
		case "promoteKey": {
			/** A candidate key becomes the primary key, and the relation after it references it: a containment into a key
			 * that was unique but not primary before. */
			const i = indexIn(picks.first, n)
			const r = relations[i]
			const mask = r === undefined ? undefined : at(r.keyMasks, picks.second)
			if (r === undefined || mask === undefined) {
				return sketch
			}
			relations[i] = {
				...r,
				pkMask: mask,
				pure: false,
				keyMasks: Arr.filter(r.keyMasks, (m) => m !== mask)
			}
			const next = relations[i + 1]
			if (next !== undefined) {
				relations[i + 1] = { ...next, fk: { enabled: true, target: i, typed: true } }
			}
			return { ...sketch, relations }
		}
		case "restore": {
			/** A relation given back the declaration the first schema had for it: the fields removed since declared again,
			 * with their keys and its containment. */
			const i = indexIn(picks.first, n)
			const was = first.relations[i]
			if (was === undefined) {
				return sketch
			}
			relations[i] = was
			return { ...sketch, relations }
		}
	}
}

const applyEdits = (
	sketch: SchemaSketch,
	donor: SchemaSketch,
	first: SchemaSketch,
	limits: SchemaLimits,
	edits: ReadonlyArray<Edit>
): SchemaSketch => Arr.reduce(edits, sketch, (s, e) => applyEdit(s, donor, first, limits, e))

/** What a version carries beside its oracle schema, each item by picks into its relations and fields, so a rename
 * carries it along. */
interface Extras {
	/** Bound checks `Bound<k>` on an integer field: at least its type's least value, or at most its greatest. */
	readonly checks: ReadonlyArray<{
		readonly relation: number
		readonly column: number
		readonly lower: boolean
	}>
	/** The relations the reader does not read, by position. */
	readonly unread: ReadonlyArray<number>
	/** The coded pair, when the path draws it. */
	readonly coded: Coded
	/** The judged pair, when a stated path states it (judgedOf); no drawn path draws it. */
	readonly judged: Coded
}

/** The coded pair: CodeTarget keyed by a field of the domain Code over refined text, and CodeSource whose field of
 * Code references it, with fixed rows, under the native foreign key of their containment. */
type Coded = { readonly kind: "absent" } | { readonly kind: "present" }

export const noExtras: Extras = {
	checks: [],
	unread: [],
	coded: { kind: "absent" },
	judged: { kind: "absent" }
}

/** The domain over refined text the coded pair is keyed by. */
const codeType = scalarOfSpec({ carrier: "domain", name: "Code" })

const codedRelations = { target: "CodeTarget", source: "CodeSource" } as const

/** The coded pair's rows: two targets, the first referenced twice and the second once, lawful under every bound drawn. */
export const codedFacts: Readonly<
	Record<string, ReadonlyArray<Readonly<Record<string, LiteralDesc>>>>
> = {
	[codedRelations.target]: Arr.map(["a", "b"], (code) => ({
		code: typedLiteralDesc({ kind: "text", value: code }, codeType)
	})),
	[codedRelations.source]: Arr.map(
		[
			[1n, "a"],
			[2n, "a"],
			[3n, "b"]
		] as const,
		([id, code]) => ({
			id: typedLiteralDesc({ kind: "int", value: id }, int4Type),
			code: typedLiteralDesc({ kind: "text", value: code }, codeType)
		})
	)
}

const applyExtraEdit = (x: Extras, { kind, picks }: ExtraEdit): Extras => {
	switch (kind) {
		case "addCheck":
			return {
				...x,
				checks: [...x.checks, { relation: picks.first, column: picks.second, lower: picks.flag }]
			}
		case "changeCheck": {
			const k = indexIn(picks.first, x.checks.length)
			return {
				...x,
				checks: Arr.map(x.checks, (c, i) => (i === k ? { ...c, lower: !c.lower } : c))
			}
		}
		case "removeChecks":
			return { ...x, checks: [] }
		case "toggleRead": {
			const relation = pickIndex(picks.first, pathLimits.maxRelations)
			return {
				...x,
				unread: x.unread.includes(relation)
					? Arr.filter(x.unread, (r) => r !== relation)
					: [...x.unread, relation]
			}
		}
		case "addCoded":
			return x.coded.kind === "absent" ? { ...x, coded: { kind: "present" } } : x
	}
}

/** The limits of generated paths: small schemas, so a case is a few migrations of a few files. */
const pathLimits: SchemaLimits = { ...defaultSchemaLimits, maxRelations: 3, maxColumns: 4 }

/** The extras A starts with, before the swarm turns some kinds off. */
interface ExtrasSketch {
	readonly checks: ReadonlyArray<Picks>
	readonly unread: ReadonlyArray<number>
}

const extrasSketchGen: Gen<ExtrasSketch> = (source) => ({
	checks: source.draw(array(picksGen, { min: 0, max: 2 })),
	unread: source.draw(array(pickGen, { min: 0, max: 1 }))
})

/** One successor of a path's sketch: the edits it applies to its predecessor's sketch and extras, and the renames it
 * makes as a user renames. */
interface StepSketch {
	/** The facts written at the predecessor's installation before this step's migration. */
	readonly facts: FactsSketch
	readonly edits: ReadonlyArray<Edit>
	readonly extraEdits: ReadonlyArray<ExtraEdit>
	readonly renames: ReadonlyArray<RenameEdit>
	/** Whether this step's names chain on its predecessor's renames, or start from its own first names (the
	 * predecessor's renames undone: renamed back). */
	readonly chained: boolean
	/** On a chain, whether this step renames what its predecessor renamed once more. */
	readonly again: boolean
}

export interface PathSketch {
	readonly swarm: Swarm<PathKind>
	readonly a: SchemaSketch
	readonly donor: SchemaSketch
	readonly extras: ExtrasSketch
	readonly steps: Arr.NonEmptyReadonlyArray<StepSketch>
}

/** Between `min` and two more changes, each of a kind the swarm chooses among `kinds`. */
const changesGen = <K extends PathKind>(
	drawn: Swarm<PathKind>,
	kinds: readonly [K, ...ReadonlyArray<K>],
	min: number
): Gen<ReadonlyArray<Change<K>>> => array(changeGen(drawn, kinds), { min, max: min + 2 })

/** No facts written. */
const noFacts: FactsSketch = []

/** The facts written at one version's installation: a few rows a relation. */
const versionFactsGen: Gen<FactsSketch> = factsSketchGen({ maxRows: 4 }, pathLimits.maxRelations)

/** One successor's sketch, its kinds chosen under the path's swarm: the facts written before its migration, at least
 * one edit, so every step changes the schema, and renames, at least `renamesAtLeast`. */
const stepSketchGen =
	(drawn: Swarm<PathKind>, renamesAtLeast: number): Gen<StepSketch> =>
	(source) => ({
		facts: source.draw(versionFactsGen),
		edits: source.draw(changesGen(drawn, editKinds, 1)),
		extraEdits: source.draw(changesGen(drawn, extraKinds, 0)),
		renames: source.draw(changesGen(drawn, renameKinds, renamesAtLeast)),
		chained: source.draw(boolean),
		again: source.draw(boolean)
	})

/** The successors a walk draws: two to five, a consumer's schema evolving over several migrations, with the
 * application writing before each. */
const walkSteps = { min: 2, max: 5 } as const

/** A walk's sketch: its swarm, A, the donor and A's extras, then its steps, the first renaming at least once. */
const walkSketchGen =
	(writes: Gen<Writes>): Gen<RenamedSketch> =>
	(source) => {
		const drawn = source.draw(swarm(pathKinds))
		const a = source.draw(schemaSketchGen(pathLimits))
		const donor = source.draw(schemaSketchGen(pathLimits))
		const extras = source.draw(extrasSketchGen)
		const first = source.draw(stepSketchGen(drawn, 1))
		const rest = source.draw(
			array(stepSketchGen(drawn, 0), { min: walkSteps.min - 1, max: walkSteps.max - 1 })
		)
		const choose = source.draw(boolean)
		return {
			path: { swarm: drawn, a, donor, extras, steps: [first, ...rest] },
			choose,
			writes: source.draw(writes)
		}
	}

/** The letters fresh names take, one for each step a walk may draw (walkSteps): B's `q`, C's `p`, and on down the
 * alphabet. */
const stepPrefixes = ["q", "p", "o", "n", "m"] as const satisfies {
	readonly length: (typeof walkSteps)["max"]
}

export interface GenVersion {
	readonly schema: GenSchema
	readonly extras: Extras
	/**
	 * The schema's Description with its extras, admitted as a user's description is (schema/admit.ts admitSchemaDesc):
	 * each closed relation it holds admitted once, so every login over it holds admitted ones.
	 */
	readonly desc: SchemaDesc
}

/** A path's versions as its edits make them, before its renames: the first, and each successor beside its step's
 * sketch. */
interface EditedPath {
	readonly first: GenVersion
	readonly successors: Arr.NonEmptyReadonlyArray<{
		readonly version: GenVersion
		readonly step: StepSketch
	}>
	readonly spelling: Spelling
	/** The kinds the path's swarm left on. */
	readonly kinds: ReadonlyArray<PathKind>
}

/** The least and greatest value of an integer carrier, which bound checks compare with: every value satisfies both. Each
 * is the literal host type its carrier takes: a JavaScript integer for int2 and int4, a bigint for int8. */
const integerBounds = {
	int2: [-32768, 32767],
	int4: [-2147483648, 2147483647],
	int8: [-9223372036854775808n, 9223372036854775807n]
} as const satisfies { readonly [C in IntegerCarrier]: readonly [LiteralDesc, LiteralDesc] }

/** The bounds a check on a field of `type` compares with: its integer carrier's; a domain or any other carrier draws
 * no check. */
const boundsOf = (type: ScalarType): readonly [LiteralDesc, LiteralDesc] | undefined => {
	if (type.domain !== undefined) {
		return undefined
	}
	switch (type.carrier) {
		case "int2":
		case "int4":
		case "int8":
			return integerBounds[type.carrier]
		case "variant":
		case "numeric":
		case "float4":
		case "float8":
		case "money":
		case "bool":
		case "uuid":
		case "date":
		case "inet":
		case "cidr":
		case "text":
		case "bytes":
		case "sha256":
		case "code":
		case "bits":
		case "range4":
		case "range8":
		case "rangeDate":
		case "vector":
		case "tsvector":
		case "exactInteger":
		case "exactMoney":
			return undefined
	}
}

/** A field its caller writes. */
const callerWritten = (type: FieldDesc): FieldDecl => ({ type, writing: { kind: "caller" } })

/** The bound checks of a version: each on its integer field, skipped where the field is of another type. */
const checksOf = (schema: GenSchema, extras: Extras): ReadonlyArray<StatementDesc> =>
	Arr.flatMap(extras.checks, (c, k) => {
		const r = at(schema.relations, c.relation)
		const col = r === undefined ? undefined : at(r.columns, c.column)
		const bounds = col === undefined ? undefined : boundsOf(col.type)
		if (r === undefined || col === undefined || bounds === undefined) {
			return []
		}
		const [least, greatest] = bounds
		return [
			{
				kind: "check",
				name: `Bound${k}`,
				relation: r.name,
				predicate: {
					kind: "compare",
					op: c.lower ? "ge" : "le",
					left: { kind: "field", field: col.name },
					right: { kind: "literal", value: c.lower ? least : greatest }
				}
			}
		]
	})

/**
 * Whether a version names a relation or a closed relation as PostgreSQL names one of its types or functions: the name
 * the type namespace's builtins shadow-check against.
 */
export const holdsCatalogName = (v: GenVersion): boolean =>
	Arr.some(
		[...Arr.map(v.schema.relations, (r) => r.name), ...Arr.map(v.schema.closed, (c) => c.name)],
		(name) => {
			const ident = converted(name)
			return ident !== undefined && catalogConversions.has(ident)
		}
	)

const withExtras = (schema: GenSchema, extras: Extras): AuthoredSchemaDesc => {
	const desc = schemaDesc(schema)
	const coded = codedOf(extras.coded)
	const judged = judgedOf(extras.judged)
	return {
		...desc,
		relations: [...desc.relations, ...coded.relations, ...judged.relations],
		statements: [
			...desc.statements,
			...checksOf(schema, extras),
			...coded.statements,
			...judged.statements
		]
	}
}

/** The worlds of a version, over its admitted Description: the login `server`, holding the role `writer`, which holds
 * every stored relation whole and writes them, and the role `reader`, which holds every relation whole, closed ones
 * included, but the unread ones, when one is left to read, and writes none. A role holds at least one relation, so a
 * version whose every relation is unread has no reader. */
const worldsOf = (
	schema: GenSchema,
	extras: Extras,
	desc: SchemaDesc
): ReadonlyArray<LoginDesc> => {
	const loc = SourceLoc(`the worlds of ${desc.name}`, [])
	const unread = new Set(
		Arr.flatMap(extras.unread, (i) =>
			Arr.get(schema.relations, i).pipe(
				Option.map((r) => r.name),
				Option.toArray
			)
		)
	)
	const stored = [
		...Arr.map(schema.relations, (r) => r.name),
		...Arr.map(codedOf(extras.coded).relations, (r) => r.name),
		...Arr.map(judgedOf(extras.judged).relations, (r) => r.name)
	]
	const read = [
		...Arr.map(schema.closed, (c) => c.name),
		...Arr.filter(stored, (r) => !unread.has(r))
	]
	const whole = (names: ReadonlyArray<string>) =>
		Arr.map(names, (name): RoleEntryDesc => ({ kind: "whole", name, loc }))
	/** The open relations, each a mutable statement's, which the writer writes by its write list; it inserts into every
	 * other one by its insert list. */
	const open = new Set(
		Arr.flatMap(desc.statements, (st) => (st.kind === "mutable" ? [st.relation] : []))
	)
	const login = Result.flatMap(
		decodeRoleOver(desc, {
			name: "writer",
			relations: whole(stored),
			insert: Arr.filter(stored, (r) => !open.has(r)),
			write: Arr.filter(stored, (r) => open.has(r)),
			contexts: [],
			scope: [],
			loc
		}),
		(writer) =>
			read.length > 0
				? Result.flatMap(
						decodeRoleOver(desc, {
							name: "reader",
							relations: whole(read),
							insert: [],
							write: [],
							contexts: [],
							scope: [],
							loc
						}),
						(reader) =>
							admitLoginRoles(desc, {
								name: "server",
								roles: [writer, reader],
								connections: { kind: "sessions", count: 1000 },
								sla: { millis: 600_000 },
								loc
							})
					)
				: admitLoginRoles(desc, {
						name: "server",
						roles: [writer],
						connections: { kind: "sessions", count: 1000 },
						sla: { millis: 600_000 },
						loc
					})
	)
	if (!login.ok) {
		throw new Error(login.error.message)
	}
	return [login.value]
}

/** A side over every fact of `relation`, by its code. */
const on = (relation: string): SideDesc => ({
	relation,
	terms: [{ kind: "field", field: "code" }],
	selection: everyFact
})

/** The coded pair's relations and statements at a version: none when the path does not draw it. */
const codedOf = (
	coded: Coded
): {
	readonly relations: AuthoredSchemaDesc["relations"]
	readonly statements: ReadonlyArray<StatementDesc>
} => {
	if (coded.kind === "absent") {
		return { relations: [], statements: [] }
	}
	const code = callerWritten(fieldDescOf(codeType))
	const { target, source } = codedRelations
	return {
		relations: [
			{
				kind: "relation",
				name: target,
				naming: declaredNaming,
				fields: { code },
				primaryKey: ["code"]
			},
			{
				kind: "relation",
				name: source,
				naming: declaredNaming,
				fields: { id: callerWritten(fieldDescOf(int4Type)), code },
				primaryKey: ["id"]
			}
		],
		statements: [{ kind: "contained", left: on(source), right: on(target) }]
	}
}

/** The judged pair's relations: JudgedSource, keyed by id, contained by id and b in JudgedTarget, keyed by id and c. */
const judgedRelations = { target: "JudgedTarget", source: "JudgedSource" } as const

/**
 * The judged pair's relations and statements at a version: none when the path does not state it. JudgedTarget and
 * JudgedSource sit in the unit Judged of their id, each closed, and JudgedSource's id and b are contained in
 * JudgedTarget's, which hold no key of it (its key is id and c): a containment no foreign key holds, which the rule judge
 * holds at the COMMIT, unit-local over immutable relations, and whose rule reads a closed relation, so the
 * installation's re-check of a data step checks it (physical/ddl/recheck.ts).
 */
const judgedOf = (
	judged: Coded
): {
	readonly relations: AuthoredSchemaDesc["relations"]
	readonly statements: ReadonlyArray<StatementDesc>
} => {
	if (judged.kind === "absent") {
		return { relations: [], statements: [] }
	}
	const int = callerWritten(fieldDescOf(int4Type))
	const { target, source } = judgedRelations
	const side = (relation: string): SideDesc => ({
		relation,
		terms: [
			{ kind: "field", field: "id" },
			{ kind: "field", field: "b" }
		],
		selection: everyFact
	})
	return {
		relations: [
			{
				kind: "relation",
				name: target,
				naming: declaredNaming,
				fields: { id: int, b: int, c: int },
				primaryKey: ["id", "c"]
			},
			{
				kind: "relation",
				name: source,
				naming: declaredNaming,
				fields: { id: int, b: int },
				primaryKey: ["id"]
			}
		],
		statements: [
			{
				kind: "unit",
				name: "Judged",
				heading: [{ field: "id", type: fieldDescOf(int4Type) }],
				sealed: false,
				borrows: "keyed"
			},
			{ kind: "contained", left: side(source), right: side(target) }
		]
	}
}

export const versionOf = (schema: GenSchema, extras: Extras): GenVersion => ({
	schema,
	extras,
	desc: succeeded(admitSchemaDesc(withExtras(schema, extras)), "a version's description")
})

/** The logins a version installs (worldsOf). */
export const versionLogins = (v: GenVersion): ReadonlyArray<LoginDesc> =>
	worldsOf(v.schema, v.extras, v.desc)

/** Whether the path's swarm leaves a kind on. */
const kindOn = (drawn: Swarm<PathKind>, kind: PathKind): boolean => weightOf(drawn, kind) > 0

/** A's extras: each list only when the swarm leaves its kind on. */
const initialExtras = (drawn: Swarm<PathKind>, sketch: ExtrasSketch): Extras => ({
	checks: kindOn(drawn, "addCheck")
		? Arr.map(sketch.checks, (p) => ({ relation: p.first, column: p.second, lower: p.flag }))
		: [],
	unread: kindOn(drawn, "toggleRead")
		? Arr.map(sketch.unread, (p) => pickIndex(p, pathLimits.maxRelations))
		: [],
	coded: kindOn(drawn, "addCoded") ? { kind: "present" } : { kind: "absent" },
	judged: { kind: "absent" }
})

/** A version's schema, resolved under the full data swarm: the path's own swarm already decides which edits, extras and
 * renames a path draws, and every drawn path states the data swarm its schemas and facts resolve under. The full data
 * swarm keeps every place, so the resolution draws nothing from the case's tape. */
const version = (sketch: SchemaSketch, spelling: Spelling, extras: Extras): Gen<GenVersion> =>
	map(resolveSchema(sketch, spelling, fullDataSwarm), (schema) => versionOf(schema, extras))

/**
 * A roster as its first migration installs it: its live handles in declared order, each holding the code of its
 * position, with no hole, since the migration that creates a roster drafts its codes from no history. Its later
 * versions keep those codes, a handle appended taking the next one and a removed one leaving a hole
 * (lastHandleRemoved), as the migrations between them draft them.
 */
const firstInstalled = (c: ClosedSketch): ClosedSketch => ({
	...c,
	pattern: {
		...c.pattern,
		slots: nonEmptyList(
			Arr.filter(c.pattern.slots, (slot) => slot.kind === "live"),
			"a roster's live handle"
		)
	}
})

/** A schema sketch whose rosters are as their first migration installs them (firstInstalled). */
const withFirstInstalled = (sketch: SchemaSketch): SchemaSketch => ({
	...sketch,
	closed: Arr.map(sketch.closed, firstInstalled)
})

const resolvePath =
	(drawn: PathSketch): Gen<EditedPath> =>
	(source) => {
		/** A's rosters, and every roster a later version adds from the donor, as their first migration installs them. */
		const a = withFirstInstalled(drawn.a)
		const donor = withFirstInstalled(drawn.donor)
		const spelling: Spelling = { mode: "drawn", edge: false }
		const extrasA = initialExtras(drawn.swarm, drawn.extras)
		const [, successors] = Arr.mapAccum(
			drawn.steps,
			{ sketch: a, extras: extrasA },
			(before, step) => {
				const next = {
					sketch: applyEdits(before.sketch, donor, a, pathLimits, step.edits),
					extras: Arr.reduce(step.extraEdits, before.extras, applyExtraEdit)
				}
				return [next, { version: source.draw(version(next.sketch, spelling, next.extras)), step }]
			}
		)
		return {
			first: source.draw(version(a, spelling, extrasA)),
			successors,
			spelling,
			kinds: Arr.filter(pathKinds, (k) => kindOn(drawn.swarm, k))
		}
	}

/** Where each relation and field of a version came from: the name it had in the path's first schema, which renames
 * carry along. Two versions' names of one origin are one relation or field, renamed when the names differ. */
interface Origins {
	readonly relations: ReadonlyMap<string, string>
	/** `<relation>.<field>` to the origin relation and field, `<relation>.<field>`. */
	readonly columns: ReadonlyMap<string, string>
}

/** Every name of a schema its own origin. */
const ownOrigins = (schema: GenSchema): Origins => ({
	relations: new Map(Arr.map(schema.relations, (r) => [r.name, r.name])),
	columns: new Map(
		Arr.flatMap(schema.relations, (r) =>
			Arr.map(r.columns, (c) => [`${r.name}.${c.name}`, `${r.name}.${c.name}`])
		)
	)
})

/** A version with where its names came from. */
interface TracedSchema {
	readonly schema: GenSchema
	readonly origins: Origins
}

/** The names the previous migration removed when a version is drafted, which it may take again: the relations, and the
 * fields of each relation, the version before its predecessor had and its predecessor does not. */
interface Removed {
	readonly relations: ReadonlyArray<string>
	readonly columns: ReadonlyMap<string, ReadonlyArray<string>>
}

const noRemoved: Removed = { relations: [], columns: new Map() }

const removedOf = (before: GenSchema, after: GenSchema): Removed => ({
	relations: Arr.filter(
		Arr.map(before.relations, (r) => r.name),
		(n) => !Arr.some(after.relations, (r) => r.name === n)
	),
	columns: new Map(
		Arr.flatMap(before.relations, (r) => {
			const now = Arr.findFirst(after.relations, (x) => x.name === r.name)
			return Option.isNone(now)
				? []
				: [
						[
							r.name,
							Arr.filter(
								Arr.map(r.columns, (c) => c.name),
								(n) => !Arr.some(now.value.columns, (c) => c.name === n)
							)
						] as const
					]
		})
	)
})

/** The identifier a declared name converts to (core/identity.ts parseDeclaredName), or undefined when it has none. */
const converted = (name: string): string | undefined => {
	const r = parseDeclaredName(name)
	return r.ok ? converts(r.value) : undefined
}

/**
 * A declared name's conversion: its identifier wherever the naming door names it readable (a table, an enum, a
 * column), so two declared names of one namespace are one name exactly when their conversions are equal. A name the
 * rule refuses is a defect of the generator that drew it.
 */
const conversionOf = (declared: string): string => {
	const r = parseDeclaredName(declared)
	if (!r.ok) {
		throw new Error(
			`the generator drew ${Formatter.format(declared)}, which the naming rule refuses: ${nameFaultText(r.error)}`
		)
	}
	return converts(r.value)
}

/** Whether a relation may take `name`: it converts, and to no other relation's or roster's identifier (a table's row
 * type and an enum share PostgreSQL's type namespace). */
const relationNameFree = (schema: GenSchema, name: string, self: string): boolean => {
	const ident = converted(name)
	return (
		ident !== undefined &&
		!Arr.some(schema.relations, (r) => r.name !== self && converted(r.name) === ident) &&
		!Arr.some(schema.closed, (c) => converted(c.name) === ident)
	)
}

/** Whether a field of `relation` may take `name`: it converts, to no other field's identifier. */
const fieldNameFree = (relation: GenRelation, name: string, self: string): boolean => {
	const ident = converted(name)
	return (
		ident !== undefined &&
		!Arr.some(relation.columns, (c) => c.name !== self && converted(c.name) === ident)
	)
}

/** Renames relations and the fields of one relation at once, by maps of old to new names, so two names may swap. */
const renameNames = (
	t: TracedSchema,
	relations: (name: string) => string,
	columns: { readonly relation: string; readonly rename: (name: string) => string } | undefined
): TracedSchema => {
	const col =
		(relation: string) =>
		(name: FieldName): FieldName =>
			columns?.relation === relation ? statedFieldName(columns.rename(name)) : name
	const side = (x: { readonly relation: string; readonly fields: ReadonlyArray<FieldName> }) => ({
		relation: relations(x.relation),
		fields: Arr.map(x.fields, col(x.relation))
	})
	const schema: GenSchema = {
		...t.schema,
		relations: Arr.map(t.schema.relations, (r) => {
			const c = col(r.name)
			return {
				...r,
				name: relations(r.name),
				columns: Arr.map(r.columns, (x) => ({ ...x, name: c(x.name) })),
				primaryKey: Arr.map(r.primaryKey, c),
				keys: Arr.map(r.keys, (k) => Arr.map(k, c))
			}
		}),
		containments: Arr.map(t.schema.containments, (x) => ({ from: side(x.from), to: side(x.to) }))
	}
	const columnKey = (key: string) => {
		const dot = Option.getOrThrowWith(
			pipe(key, Str.indexOf(".")),
			() => new Error(`the column key ${key} holds a dot`)
		)
		const relation = Str.slice(0, dot)(key)
		return `${relations(relation)}.${col(relation)(statedFieldName(Str.slice(dot + 1)(key)))}`
	}
	return {
		schema,
		origins: {
			relations: new Map(
				Arr.map([...t.origins.relations], ([name, origin]) => [relations(name), origin])
			),
			columns: new Map(Arr.map([...t.origins.columns], ([key, origin]) => [columnKey(key), origin]))
		}
	}
}

const swap =
	(a: string, b: string) =>
	(name: string): string =>
		name === a ? b : name === b ? a : name

/** Whether a field takes part in a containment, whose two sides must keep one type. */
const contained = (schema: GenSchema, relation: string, field: FieldName): boolean =>
	Arr.some(
		schema.containments,
		(c) =>
			(c.from.relation === relation && c.from.fields.includes(field)) ||
			(c.to.relation === relation && c.to.fields.includes(field))
	)

/** A relation renamed to `to`, when it may take the name. */
const renameRelation = (t: TracedSchema, target: GenRelation, to: string): TracedSchema =>
	to !== target.name && relationNameFree(t.schema, to, target.name)
		? renameNames(t, (name) => (name === target.name ? to : name), undefined)
		: t

/** A field of `target` renamed to `to`, when it may take the name. */
const renameField = (
	t: TracedSchema,
	target: GenRelation,
	from: string,
	to: string
): TracedSchema =>
	to !== from && fieldNameFree(target, to, from)
		? renameNames(t, (name) => name, {
				relation: target.name,
				rename: (name) => (name === from ? to : name)
			})
		: t

/** Applies one rename to a version; prefixed names start with `prefix` (relations upper case, fields lower case), so a
 * later step's renames never take an earlier step's names. `removed` names what the previous migration dropped.
 *
 * Another spelling that converts to the same identifier: an underscore at the end ends no segment. */
const renamed = (
	t: TracedSchema,
	{ kind, picks }: RenameEdit,
	prefix: string,
	removed: Removed
): TracedSchema => {
	const relations = t.schema.relations
	const upper = Str.toUpperCase(prefix)
	const lower = Str.toLowerCase(prefix)
	const relation = at(relations, picks.first)
	const columnOf = (r: GenRelation) => at(r.columns, picks.second)
	switch (kind) {
		case "relation": {
			const referenced = Arr.filter(relations, (r) =>
				Arr.some(t.schema.containments, (c) => c.to.relation === r.name)
			)
			const target = at(picks.flag && referenced.length > 0 ? referenced : relations, picks.first)
			return target === undefined
				? t
				: renameRelation(t, target, `${upper}${relations.indexOf(target)}`)
		}
		case "column": {
			/** A field of a key a containment references, when the flag asks for one and there is one. */
			const keyed = Arr.flatMap(relations, (r) => {
				const referencing = Arr.filter(t.schema.containments, (c) => c.to.relation === r.name)
				return Arr.flatMap(referencing, (c) =>
					Arr.map(c.to.fields, (field) => ({ relation: r, field }))
				)
			})
			const picked =
				(picks.flag ? at(keyed, picks.first) : undefined) ??
				(relation === undefined ? undefined : { relation, field: columnOf(relation)?.name })
			if (picked?.field === undefined) {
				return t
			}
			const from = picked.field
			return renameField(
				t,
				picked.relation,
				from,
				`${lower}${Option.getOrThrowWith(
					Arr.findFirstIndex(picked.relation.columns, (c) => c.name === from),
					() => new Error(`${picked.relation.name} has no field ${from}`)
				)}`
			)
		}
		case "retyped": {
			const column = relation === undefined ? undefined : columnOf(relation)
			if (relation === undefined || column === undefined) {
				return t
			}
			const to = `${lower}${relation.columns.indexOf(column)}`
			const next = renameField(t, relation, column.name, to)
			if (next === t || contained(t.schema, relation.name, column.name)) {
				return next
			}
			/** A type another field of the schema has, as a key field takes it when the field is keyed. */
			const keyed = [...relation.primaryKey, ...relation.keys.flat()].includes(column.name)
			const fieldTypes = Arr.flatMap(relations, (r) =>
				Arr.map(r.columns, (c) => (keyed ? keyFieldType(c.type, "scalar") : c.type))
			)
			const otherTypes = Arr.filter(
				fieldTypes,
				(candidate) => !sameScalarType(candidate, column.type)
			)
			/** Every other type of the schema's fields, once each, in field order. */
			const types = Arr.dedupeWith(otherTypes, sameScalarType)
			const type = at(types, picks.third)
			if (type === undefined) {
				return next
			}
			return {
				...next,
				schema: {
					...next.schema,
					relations: Arr.map(next.schema.relations, (r) =>
						r.name === relation.name
							? { ...r, columns: Arr.map(r.columns, (c) => (c.name === to ? { ...c, type } : c)) }
							: r
					)
				}
			}
		}
		case "relationRetyped": {
			/** A relation renamed with a field it neither keys nor contains converted to another type of the schema. */
			const column = relation === undefined ? undefined : columnOf(relation)
			if (relation === undefined || column === undefined) {
				return t
			}
			const keyed = [...relation.primaryKey, ...relation.keys.flat()].includes(column.name)
			if (keyed || contained(t.schema, relation.name, column.name)) {
				return t
			}
			const next = renameRelation(t, relation, `${upper}${relations.indexOf(relation)}`)
			if (next === t) {
				return t
			}
			const to = next.schema.relations[relations.indexOf(relation)]?.name
			const fieldTypes = Arr.flatMap(relations, (r) => Arr.map(r.columns, (c) => c.type))
			const otherTypes = Arr.filter(
				fieldTypes,
				(candidate) => !sameScalarType(candidate, column.type)
			)
			/** Every other type of the schema's fields, once each, in field order. */
			const types = Arr.dedupeWith(otherTypes, sameScalarType)
			const type = at(types, picks.third)
			if (to === undefined || type === undefined) {
				return next
			}
			return {
				...next,
				schema: {
					...next.schema,
					relations: Arr.map(next.schema.relations, (r) =>
						r.name === to
							? {
									...r,
									columns: Arr.map(r.columns, (c) => (c.name === column.name ? { ...c, type } : c))
								}
							: r
					)
				}
			}
		}
		case "swapRelations": {
			const a = relation
			const b = at(relations, picks.second)
			if (a === undefined || b === undefined || a === b) {
				return t
			}
			return renameNames(t, swap(a.name, b.name), undefined)
		}
		case "swapColumns": {
			const a = relation === undefined ? undefined : columnOf(relation)
			const b = relation === undefined ? undefined : at(relation.columns, picks.third)
			if (relation === undefined || a === undefined || b === undefined || a === b) {
				return t
			}
			return renameNames(t, (name) => name, {
				relation: relation.name,
				rename: swap(a.name, b.name)
			})
		}
		case "hop": {
			const k = indexIn(picks.second, t.schema.closed.length)
			const closed = t.schema.closed[k]
			if (closed === undefined || relation === undefined) {
				return t
			}
			const away = renamedRoster(t, k, upper)
			if (!relationNameFree(away.schema, closed.name, relation.name)) {
				return t
			}
			return renameNames(away, (name) => (name === relation.name ? closed.name : name), undefined)
		}
		case "closed":
			return renamedRoster(t, indexIn(picks.second, t.schema.closed.length), upper)
		case "removeHandle":
			return lastHandleRemoved(t, indexIn(picks.second, t.schema.closed.length))
		case "alias": {
			if (relation === undefined) {
				return t
			}
			if (!picks.flag) {
				return renameRelation(t, relation, `${relation.name}_`)
			}
			const column = columnOf(relation)
			return column === undefined ? t : renameField(t, relation, column.name, `${column.name}_`)
		}
		case "dictionary": {
			/** A feature, each as often, then a name of it: the catalog-type names are one kind among the others. */
			const group = at(admittedByFeature, picks.second)
			const entry = group === undefined ? undefined : at(group, picks.third)
			if (entry === undefined) {
				return t
			}
			/** A closed relation takes the name: its enum is a type of that name, where a builtin type's lives. */
			const toRoster = picks.mask % 3 === 2
			if (toRoster) {
				return renamedRosterTo(
					t,
					indexIn(Math.floor(picks.mask / 3), t.schema.closed.length),
					entry.declared
				)
			}
			if (relation === undefined) {
				return t
			}
			if (!picks.flag) {
				return renameRelation(t, relation, entry.declared)
			}
			const column = columnOf(relation)
			return column === undefined ? t : renameField(t, relation, column.name, entry.declared)
		}
		case "catalog": {
			/** A name a PostgreSQL type or function holds: a relation's row type or a closed relation's enum takes it. */
			const name = at(catalogTypeNames, picks.second)
			if (name === undefined) {
				return t
			}
			if (picks.flag) {
				return renamedRosterTo(t, indexIn(picks.mask, t.schema.closed.length), name)
			}
			return relation === undefined ? t : renameRelation(t, relation, name)
		}
		case "ontoRemoved": {
			if (relation === undefined) {
				return t
			}
			if (!picks.flag) {
				const to = at(removed.relations, picks.third)
				return to === undefined ? t : renameRelation(t, relation, to)
			}
			const column = columnOf(relation)
			const to = at(removed.columns.get(relation.name) ?? [], picks.third)
			return column === undefined || to === undefined
				? t
				: renameField(t, relation, column.name, to)
		}
	}
}

/** A closed roster renamed, which retypes every field it types. */
const renamedRoster = (t: TracedSchema, k: number, upper: string): TracedSchema =>
	renamedRosterTo(t, k, `${upper}${k}K`)

/** The closed roster `k` renamed to `name`, which retypes every field it types; left as it is where `name` is taken. */
const renamedRosterTo = (t: TracedSchema, k: number, name: string): TracedSchema => {
	const closed = t.schema.closed[k]
	if (closed === undefined) {
		return t
	}
	const to = { ...closed, name }
	/** A roster with a payload of a pattern or a domain declares it in a closed relation `<roster>Payload` (oracle/gen
	 * schema.ts payloadPatterns), whose name the naming rule must admit too, its conversion within PostgreSQL's
	 * identifier, so a name too long to take that suffix is no name of it. */
	const payloadDeclared = Arr.some(
		closed.payload,
		(col) =>
			col.type.domain !== undefined || (col.type.carrier === "text" && col.type.text !== "wildcard")
	)
	const payloadFits = !payloadDeclared || converted(`${name}Payload`) !== undefined
	if (!relationNameFree(t.schema, to.name, "") || !payloadFits) {
		return t
	}
	const roster = (type: GenRelation["columns"][number]["type"]) =>
		rosterOf(type)?.closed === closed.name ? closedIdType(to) : type
	return {
		...t,
		schema: {
			...t.schema,
			closed: Arr.map(t.schema.closed, (c) => (c === closed ? to : c)),
			relations: Arr.map(t.schema.relations, (r) => ({
				...r,
				columns: Arr.map(r.columns, (c) => ({ ...c, type: roster(c.type) }))
			}))
		}
	}
}

/**
 * Roster `k` with its last live handle removed: its code becomes a hole no handle takes again, its payload row goes,
 * and every field it types is retyped to the roster's live handles; a roster of fewer than two live handles is left as
 * it is, since a roster holds one at least.
 */
const lastHandleRemoved = (t: TracedSchema, k: number): TracedSchema => {
	const closed = t.schema.closed[k]
	if (closed === undefined || closed.handles.length < 2) {
		return t
	}
	const last = Arr.lastNonEmpty(closed.handles)
	const handles = nonEmptyList(closed.handles.slice(0, -1), "a roster keeps one live handle")
	const to: GenClosed = {
		...closed,
		handles,
		codes: Arr.map(closed.codes, (slot): CodeSlot =>
			slot.kind === "live" && slot.handle === last ? { kind: "hole" } : slot
		),
		rows: Arr.filter(closed.rows, (row) => {
			const [id] = row
			return !(id?.kind === "handle" && id.handle === last)
		})
	}
	const roster = (type: GenRelation["columns"][number]["type"]) =>
		rosterOf(type)?.closed === closed.name ? closedIdType(to) : type
	return {
		...t,
		schema: {
			...t.schema,
			closed: Arr.map(t.schema.closed, (c) => (c === closed ? to : c)),
			relations: Arr.map(t.schema.relations, (r) => ({
				...r,
				columns: Arr.map(r.columns, (c) => ({ ...c, type: roster(c.type) }))
			}))
		}
	}
}

const renamedAll = (
	t: TracedSchema,
	edits: ReadonlyArray<RenameEdit>,
	prefix: string,
	removed: Removed
): TracedSchema =>
	Arr.reduce(edits, t, (x, e) => {
		const y = renamed(x, e, prefix, removed)
		return decodedColumnsFit(y.schema) ? y : x
	})

/**
 * Whether every closed-id field of `schema` leaves room for its decoded column `<field>_name` in each role's view, its
 * conversion within closedIdFieldBytes (core/identity.ts declareClosedId, the one door of that fit): a rename edit whose
 * result names a closed-id field past it is no edit of the version, whichever arm made the name (a dictionary name, a
 * swap, a relation's retype carrying a renamed field), which compile refuses as DecodedColumnTooLong.
 */
const decodedColumnsFit = (schema: GenSchema): boolean =>
	Arr.every(schema.relations, (r) =>
		Arr.every(
			r.columns,
			(c) =>
				rosterOf(c.type) === undefined ||
				Buffer.byteLength(conversionOf(c.name), "utf8") <= closedIdFieldBytes
		)
	)

/** A version of a path with where its relations' and fields' names came from. */
export interface TracedVersion {
	readonly version: GenVersion
	readonly origins: Origins
}

/** A successor of a path: its version traced, the facts written at its predecessor's installation before its
 * migration, as drawn (carryWalk keeps the ones lawful along the rest of the path), and the renames it made. */
interface Successor extends TracedVersion {
	readonly facts: ValueFacts
	readonly renames: ReadonlyArray<RenameKind>
}

/** A path: a first version and its successors, each making a few renames, either on top of its predecessor's (a chain:
 * each relation or field renamed again) or on its own first names (the predecessor's renames undone: renamed back);
 * the reviewer keeps every candidate rename as its two operations, or chooses each candidate of a rename the path
 * made. */
export interface RenamedPath {
	readonly first: TracedVersion
	readonly successors: Arr.NonEmptyReadonlyArray<Successor>
	readonly spelling: Spelling
	/** The kinds the path's swarm left on. */
	readonly kinds: ReadonlyArray<PathKind>
	readonly choose: boolean
	readonly writes: Writes
}

/**
 * What the application writes at each version of a path before its next migration, of the facts the path draws there:
 * every drawn fact lawful where it is written (an application's write breaking a law is refused, so it commits none of
 * it), and of those
 * - `lawfulAlong`: only the ones every later migration carries lawfully, so each migration of the path applies;
 * - `asDrawn`: all of them, so a migration whose carry would break a law over the rows the installation holds is
 *   refused naming it (carryWalk's WalkEnd), never a row the application committed lost.
 */
type Writes = { readonly kind: "lawfulAlong" } | { readonly kind: "asDrawn" }

const lawfulAlong: Writes = { kind: "lawfulAlong" }

/** A walk's writes: as often lawful along it as as drawn. */
const writesGen: Gen<Writes> = map(boolean, (drawn): Writes =>
	drawn ? { kind: "asDrawn" } : lawfulAlong
)

/** A path's versions in order, the first among them. */
export const versionsOf = (p: RenamedPath): Arr.NonEmptyReadonlyArray<TracedVersion> => [
	p.first,
	...p.successors
]

/** The last version of a path. */
export const lastOf = (p: RenamedPath): Successor => Arr.lastNonEmpty(p.successors)

/** A renamed path as the generator draws it: a path's sketch, whose steps hold their renames, and whether the reviewer
 * chooses. */
interface RenamedSketch {
	readonly path: PathSketch
	readonly choose: boolean
	readonly writes: Writes
}

/**
 * A renamed path's sketch, drawn in the order its cases have always drawn it, so every kept case's tape reads the same
 * sketch: the swarm, A, the donor, B's and C's edits, A's extras, B's and C's extra edits, A's facts, then B's and C's
 * renames, whether C chains on B's and renames B's again, and whether the reviewer chooses. B has no predecessor's
 * renames to chain on, and nothing is written at B before C's migration: a path of three versions writes at A alone.
 */
export const renamedSketchGen: Gen<RenamedSketch> = (source) => {
	const drawn = source.draw(swarm(pathKinds))
	const a = source.draw(schemaSketchGen(pathLimits))
	const donor = source.draw(schemaSketchGen(pathLimits))
	const editsB = source.draw(changesGen(drawn, editKinds, 1))
	const editsC = source.draw(changesGen(drawn, editKinds, 1))
	const extras = source.draw(extrasSketchGen)
	const extraB = source.draw(changesGen(drawn, extraKinds, 0))
	const extraC = source.draw(changesGen(drawn, extraKinds, 0))
	const facts = source.draw(versionFactsGen)
	const renamesB = source.draw(changesGen(drawn, renameKinds, 1))
	const renamesC = source.draw(changesGen(drawn, renameKinds, 0))
	const chained = source.draw(boolean)
	const again = source.draw(boolean)
	return {
		path: {
			swarm: drawn,
			a,
			donor,
			extras,
			steps: [
				{
					facts,
					edits: editsB,
					extraEdits: extraB,
					renames: renamesB,
					chained: false,
					again: false
				},
				{ facts: noFacts, edits: editsC, extraEdits: extraC, renames: renamesC, chained, again }
			]
		},
		choose: source.draw(boolean),
		writes: lawfulAlong
	}
}

/**
 * `v` with every handle an earlier migration of `history` removed from a roster removed from that roster in `v` too,
 * while it keeps a handle: a removed handle's code is a hole no handle takes again, so a later version declaring it back
 * would give it a new code there and its old one on the direct migration from the first version, and no catalog of the
 * last version would be one whichever path led to it.
 */
const removalsKept = (history: ReadonlyArray<GenSchema>, v: GenSchema): GenSchema => {
	const named = (s: GenSchema, name: string) => Arr.findFirst(s.closed, (x) => x.name === name)
	const pairs = Arr.zip(history, Arr.drop(history, 1))
	return Arr.reduce(pairs, v, (current, [before, after]) =>
		Arr.reduce(current.closed, current, (schema, rc) => {
			const was = named(before, rc.name)
			const now = named(after, rc.name)
			if (Option.isNone(was) || Option.isNone(now)) {
				return schema
			}
			const gone = new Set(Arr.filter(was.value.handles, (h) => !now.value.handles.includes(h)))
			const kept = Arr.filter(rc.handles, (h) => !gone.has(h))
			return Arr.isReadonlyArrayNonEmpty(kept) && kept.length < rc.handles.length
				? handlesRemoved(schema, rc, kept)
				: schema
		})
	)
}

/** `schema` with the roster `closed` holding only `handles`: each removed handle's code a hole, its payload row gone,
 * and every field the roster types retyped to its live handles. */
const handlesRemoved = (
	schema: GenSchema,
	closed: GenClosed,
	handles: Arr.NonEmptyReadonlyArray<string>
): GenSchema => {
	const to: GenClosed = {
		...closed,
		handles,
		codes: Arr.map(closed.codes, (slot): CodeSlot =>
			slot.kind === "live" && !handles.includes(slot.handle) ? { kind: "hole" } : slot
		),
		rows: Arr.filter(closed.rows, (row) => {
			const [id] = row
			return !(id?.kind === "handle" && !handles.includes(id.handle))
		})
	}
	const roster = (type: GenRelation["columns"][number]["type"]) =>
		rosterOf(type)?.closed === closed.name ? closedIdType(to) : type
	return {
		...schema,
		closed: Arr.map(schema.closed, (c) => (c.name === closed.name ? to : c)),
		relations: Arr.map(schema.relations, (r) => ({
			...r,
			columns: Arr.map(r.columns, (c) => ({ ...c, type: roster(c.type) }))
		}))
	}
}

/**
 * `after` with each roster's codes as the migration from `before` drafts them, the roster by its name: each handle it
 * held and still holds keeps its code, one it no longer holds leaves a hole no handle takes again, and one new to it
 * takes the next code, a handle given back after its removal among them; a roster new to `after` is installed fresh, its
 * handles in declared order. A removal takes a roster's last handle and an addition appends one, so a later version
 * still declares its handles in their codes' order.
 */
const continuedCodes = (before: ReadonlyArray<GenClosed>, after: GenSchema): GenSchema => ({
	...after,
	closed: Arr.map(after.closed, (c): GenClosed => {
		const was = Arr.findFirst(before, (x) => x.name === c.name)
		if (Option.isNone(was)) {
			return { ...c, codes: Arr.map(c.handles, (handle): CodeSlot => ({ kind: "live", handle })) }
		}
		const kept = Arr.map(was.value.codes, (slot): CodeSlot =>
			slot.kind === "live" && c.handles.includes(slot.handle) ? slot : { kind: "hole" }
		)
		const held = new Set(Arr.flatMap(kept, (slot) => (slot.kind === "live" ? [slot.handle] : [])))
		const added = Arr.flatMap(c.handles, (handle): ReadonlyArray<CodeSlot> =>
			held.has(handle) ? [] : [{ kind: "live", handle }]
		)
		return { ...c, codes: [...kept, ...added] }
	})
})

/**
 * The last version as the direct migration from the first drafts it: the last's declaration, each roster's codes
 * continued from the first's rather than its predecessor's, since a code is history (continuedCodes), so a handle an
 * intermediate version added and the last no longer holds leaves no hole on the direct path.
 */
export const directVersion = (path: RenamedPath): GenVersion =>
	versionOf(
		continuedCodes(path.first.version.schema.closed, lastOf(path).version.schema),
		lastOf(path).version.extras
	)

/** One version of a path before its migrations draft its codes: its schema, its extras and its names' origins. */
interface StatedVersion {
	readonly schema: GenSchema
	readonly extras: Extras
	readonly origins: Origins
}

/** A successor before its migration drafts its codes: its version, the facts written before its migration, and the
 * renames it made. */
interface StatedSuccessor extends StatedVersion {
	readonly facts: ValueFacts
	readonly renames: ReadonlyArray<RenameKind>
}

/**
 * A path's versions as its migrations install them: each roster's codes continued from the version before
 * (continuedCodes), the first's from none. A path states no codes: a code is history, and no step declares a roster
 * renamed (declarationsOf), so a roster under a new name is a new roster, installed fresh, whatever codes its schema
 * carried.
 */
const installedPath = (
	first: StatedVersion,
	successors: Arr.NonEmptyReadonlyArray<StatedSuccessor>,
	spelling: Spelling,
	kinds: ReadonlyArray<PathKind>,
	choose: boolean,
	writes: Writes
): RenamedPath => {
	const a = continuedCodes([], first.schema)
	const [, installed] = Arr.mapAccum(successors, a, (before, s): [GenSchema, Successor] => {
		const schema = continuedCodes(before.closed, s.schema)
		return [
			schema,
			{
				version: versionOf(schema, s.extras),
				origins: s.origins,
				facts: s.facts,
				renames: s.renames
			}
		]
	})
	return {
		first: { version: versionOf(a, first.extras), origins: first.origins },
		successors: installed,
		spelling,
		kinds,
		choose,
		writes
	}
}

/** The letter a path's step gives fresh names by: B's `q`, C's `p`, and on down the alphabet, one a step. */
const stepPrefix = (step: number): string => defined(stepPrefixes[step], "a step's prefix")

/** One step's renames as a version's names apply them: its edits, the prefix its fresh names take, and the names the
 * migration before it removed. */
interface RenameSegment {
	readonly edits: ReadonlyArray<RenameEdit>
	readonly prefix: string
	readonly removed: Removed
}

/** Where a path's renaming stands after a step: the versions so far, as installed, the segments a chained successor
 * applies again, and the last step's own renames, which a successor renames once more on `again`. */
interface Renaming {
	readonly history: Arr.NonEmptyReadonlyArray<GenSchema>
	readonly segments: ReadonlyArray<RenameSegment>
	readonly previous: ReadonlyArray<RenameEdit>
}

const resolveRenamed =
	({ path, choose, writes }: RenamedSketch): Gen<RenamedPath> =>
	(source) => {
		const p = source.draw(resolvePath(path))
		/**
		 * Each successor's names: its own first names, then, on a chain, its predecessor's segments and its own, and maybe
		 * its predecessor's once more under new names; otherwise its own alone. A rename onto a removed name takes one
		 * the version before its predecessor had and its predecessor does not, which the predecessor's migration dropped.
		 * Every handle an earlier migration removed stays removed (removalsKept).
		 */
		const start: Renaming = { history: [p.first.schema], segments: [], previous: [] }
		const [, renamed] = Arr.mapAccum(
			p.successors,
			start,
			(before, s, i): [Renaming, StatedSuccessor] => {
				const history = before.history
				const removed =
					history.length < 2
						? noRemoved
						: removedOf(
								defined(history[history.length - 2], "the version before the predecessor"),
								Arr.lastNonEmpty(history)
							)
				const prefix = stepPrefix(i)
				const own: RenameSegment = {
					edits: [...s.step.renames, ...(s.step.chained && s.step.again ? before.previous : [])],
					prefix,
					removed
				}
				const segments = s.step.chained ? [...before.segments, own] : [own]
				const t = Arr.reduce(
					segments,
					{ schema: s.version.schema, origins: ownOrigins(s.version.schema) },
					(x, seg) => renamedAll(x, seg.edits, seg.prefix, seg.removed)
				)
				const schema = removalsKept(history, t.schema)
				return [
					{
						history: Arr.append(history, schema),
						segments: [...segments.slice(0, -1), { ...own, edits: s.step.renames }],
						previous: s.step.renames
					},
					{
						schema,
						extras: s.version.extras,
						origins: t.origins,
						facts: factValues(
							resolveFacts(Arr.lastNonEmpty(history), s.step.facts, p.spelling, fullDataSwarm)
						),
						renames: Arr.map(s.step.renames, (r) => r.kind)
					}
				]
			}
		)
		return installedPath(
			{
				schema: p.first.schema,
				extras: p.first.extras,
				origins: ownOrigins(p.first.schema)
			},
			renamed,
			p.spelling,
			p.kinds,
			choose,
			writes
		)
	}

/** A renamed path stated by value: a finding the generated renamed paths made once. */
interface StatedRenamedPath {
	readonly first: StatedVersion
	readonly successors: Arr.NonEmptyReadonlyArray<StatedSuccessor>
	readonly spelling: Spelling
	readonly choose: boolean
}

/** A renamed path as a suite draws it: a drawn sketch, resolved, a joint rename's sketch (jointDrawGen), or a stated
 * path, a kept case's. */
export type RenamedDraw =
	| { readonly kind: "drawn"; readonly sketch: RenamedSketch }
	| { readonly kind: "joint"; readonly sketch: JointSketch }
	| { readonly kind: "stated"; readonly path: StatedRenamedPath }

/** A walk as a suite draws it: two to five migrations, the application writing before each (walkSketchGen), its writes
 * as often lawful along it as as drawn, so its end is applied or a migration refused for a law its carry breaks. */
export const walkDrawGen: Gen<RenamedDraw> = map(
	walkSketchGen(writesGen),
	(sketch): RenamedDraw => ({
		kind: "drawn",
		sketch
	})
)

/** A walk whose writes are lawful along it (`lawfulAlong`), so every migration of it applies: the walk of a property that
 * models no refusal of a migration's carry. */
export const lawfulWalkDrawGen: Gen<RenamedDraw> = map(
	walkSketchGen(constant(lawfulAlong)),
	(sketch): RenamedDraw => ({ kind: "drawn", sketch })
)

export const renamedDrawGen: Gen<RenamedDraw> = map(renamedSketchGen, (sketch): RenamedDraw => ({
	kind: "drawn",
	sketch
}))

/** `sketch` with its first step, B, also making the rename `edit`, after its own. */
const firstRenamesAlso = (sketch: RenamedSketch, edit: RenameEdit): RenamedSketch => {
	const [first, ...rest] = sketch.path.steps
	return {
		...sketch,
		path: { ...sketch.path, steps: [{ ...first, renames: [...first.renames, edit] }, ...rest] }
	}
}

/**
 * A renamed path whose B also renames a relation or a closed roster to the name of a PostgreSQL type, whatever the
 * path's swarm left on: the arm a suite draws so a catalog type's name meets the paths its sessions start under.
 */
export const catalogRenamedDrawGen: Gen<RenamedDraw> = (source) => {
	const sketch = source.draw(renamedSketchGen)
	const catalog = source.draw(changeGen(sketch.path.swarm, ["catalog"]))
	return { kind: "drawn", sketch: firstRenamesAlso(sketch, catalog) }
}

/** Where pg_catalog's text stands among the catalog-type names: the name a relation takes to shadow it. */
const textName = Option.getOrThrowWith(
	Arr.findFirstIndex(catalogTypeNames, (name) => converted(name) === "text"),
	() => new Error("no catalog-type name converts to text")
)

/**
 * A renamed path whose B also renames a relation to text's name, so its row type is `<schema>.text`, the type every
 * row is read back as (rowsSql): catalogRenamedDrawGen's rename, aimed at text.
 */
export const textRenamedDrawGen: Gen<RenamedDraw> = (source) => {
	const sketch = source.draw(renamedSketchGen)
	const catalog = source.draw(changeGen(sketch.path.swarm, ["catalog"]))
	const aimed = {
		...catalog,
		picks: { ...catalog.picks, second: pickOf(textName, catalogTypeNames.length), flag: false }
	}
	return { kind: "drawn", sketch: firstRenamesAlso(sketch, aimed) }
}

/** Whether a version holds a relation whose table is `text`, its row type shadowing pg_catalog's text. */
export const holdsTextRelation = (v: GenVersion): boolean =>
	Arr.some(v.schema.relations, (r) => converted(r.name) === "text")

/** A stated renamed path as the suites take it: its codes as its migrations draft them, its kinds none, since a stated
 * path draws no edit. */
const statedRenamed = (stated: StatedRenamedPath): RenamedPath =>
	installedPath(stated.first, stated.successors, stated.spelling, [], stated.choose, lawfulAlong)

/** A renamed path a suite draws, resolved: a drawn sketch resolves its schemas from the case's tape, which under the
 * full data swarm draws nothing, so a kept case replays with no property draws; a joint rename and a stated path are
 * their values. */
export const resolveRenamedDraw = (d: RenamedDraw): Gen<RenamedPath> => {
	switch (d.kind) {
		case "drawn":
			return resolveRenamed(d.sketch)
		case "joint":
			return constant(statedRenamed(jointRename(d.sketch)))
		case "stated":
			return constant(statedRenamed(d.path))
	}
}

type GenColumn = GenRelation["columns"][number]

/** Whether two fields are declared alike: one field descriptor. */
const sameType = (a: GenColumn, b: GenColumn): boolean =>
	Equal.equals(fieldDescOf(a.type), fieldDescOf(b.type))

/** Whether two relations have one heading as the draft compares them: their physical columns, each of one type. */
const sameHeading = (a: GenRelation, b: GenRelation): boolean =>
	a.columns.length === b.columns.length &&
	Arr.every(a.columns, (c) =>
		Arr.some(b.columns, (d) => conversionOf(d.name) === conversionOf(c.name) && sameType(c, d))
	)

const relationOf = (schema: GenSchema, name: string): Option.Option<GenRelation> =>
	Arr.findFirst(schema.relations, (r) => r.name === name)

/** The identifiers of the relations whose kept name the draft sets aside, as documented: a
 * relation of both versions, by identifier, whose heading changes while another relation of `to`, added or itself
 * changed, has exactly the heading it held. Its identity may move there: its rows go where the reviewer chooses, and
 * its name holds a relation afresh, never the old rows. */
const movedRelations = (from: GenVersion, to: GenVersion): ReadonlySet<string> => {
	const at = (v: GenVersion, ident: string) =>
		Arr.findFirst(v.schema.relations, (x) => conversionOf(x.name) === ident)
	const open = Arr.filter(to.schema.relations, (r) => {
		const was = at(from, conversionOf(r.name))
		return Option.isNone(was) || !sameHeading(was.value, r)
	})
	return new Set(
		Arr.flatMap(from.schema.relations, (was) => {
			const ident = conversionOf(was.name)
			const now = at(to, ident)
			if (Option.isNone(now) || sameHeading(was, now.value)) {
				return []
			}
			return Arr.some(open, (o) => conversionOf(o.name) !== ident && sameHeading(was, o))
				? [ident]
				: []
		})
	)
}

/** Whether the draft pairs a removed relation with an added one as a candidate this model chooses: one heading, or one
 * primary key and one set of fields with only field types changed (the draft converts them in place). A key a
 * containment references may change: the candidate drops the reference before the key and the draft adds it again. */
const renamePairs = (removed: GenRelation, added: GenRelation): boolean => {
	if (sameHeading(removed, added)) {
		return true
	}
	const names = (r: GenRelation) =>
		Arr.join(
			Arr.sort(
				Arr.map(r.columns, (c) => conversionOf(c.name)),
				Order.String
			),
			","
		)
	const key = (r: GenRelation) => Arr.join(Arr.map(r.primaryKey, conversionOf), ",")
	return key(removed) === key(added) && names(removed) === names(added)
}

/** The renames a reviewer chose: each target relation by the relation it was before, and each target field
 * (`<relation>.<field>`, the relation's target name) by the field it was before. */
export interface Renames {
	readonly relations: ReadonlyMap<string, string>
	readonly columns: ReadonlyMap<string, string>
}

export const noRenames: Renames = { relations: new Map(), columns: new Map() }

const has = (rel: GenRelation, name: string) => Arr.some(rel.columns, (c) => c.name === name)

/** The name a declared rename takes each object of one kind of B from; none for an object no declared rename names. */
type RenamedFrom<A> = (x: A) => Option.Option<string>

/**
 * The object of `into`, B's objects of one kind, that A's object named `name` is in a draft: the one a declared rename
 * (`renamed`) takes it to, else the one alike it, its identifier under its own name or another spelling, that no
 * declared rename names; none where it ends. The draft's one identity for every kind it holds by name, a table, a field
 * of one and a roster (core/identity.ts declaredAlike, deploy/snapshot/build.ts rosterFates): it carries out its declared
 * renames first (deploy/diff/declared.ts), and holds two spellings of one identifier as one object, so an object renamed
 * away is no longer the one another spelling of its name names, and one renamed to is the object it is renamed from.
 */
const counterpart = <A extends { readonly name: string }>(
	name: string,
	into: ReadonlyArray<A>,
	renamed: RenamedFrom<A>
): Option.Option<A> =>
	Option.orElse(
		Arr.findFirst(into, (x) => Option.contains(renamed(x), name)),
		() =>
			Arr.findFirst(
				into,
				(x) => Option.isNone(renamed(x)) && conversionOf(x.name) === conversionOf(name)
			)
	)

/** The relation or roster of B each of `declared`'s relation renames takes from: relations and rosters share one
 * namespace, and the draft reads a relation rename as either's (deploy/snapshot/build.ts rosterFates). */
const relationRenamedFrom =
	(declared: Renames): RenamedFrom<{ readonly name: string }> =>
	(x) =>
		Option.fromUndefinedOr(declared.relations.get(x.name))

/** The field of A each of `declared`'s field renames into B's relation `relation` takes from. */
const fieldRenamedFrom =
	(declared: Renames, relation: string): RenamedFrom<GenColumn> =>
	(c) =>
		Option.fromUndefinedOr(declared.columns.get(`${relation}.${c.name}`))

/** The index of the object of `from`, A's objects of one kind, that B's object `name` of `into` is in a draft: the one
 * whose counterpart it is, none where B's is new. The inverse of counterpart, so the carry and the draft hold one
 * identity of every object. */
const counterpartIn = <A extends { readonly name: string }>(
	name: string,
	from: ReadonlyArray<A>,
	into: ReadonlyArray<A>,
	renamed: RenamedFrom<A>
): Option.Option<number> =>
	Arr.findFirstIndex(from, (x) =>
		Option.exists(counterpart(x.name, into, renamed), (y) => y.name === name)
	)

/** Whether `x`, the counterpart of A's object `name`, is it under another spelling, which no declared rename gives. */
const respelt = <A extends { readonly name: string }>(
	name: string,
	x: A,
	renamed: RenamedFrom<A>
): boolean => x.name !== name && Option.isNone(renamed(x))

/** The renames a reviewer who chooses the path's renames may choose in a draft from `from` to `to`: those whose two
 * names have one origin, a relation renamed to a name of its heading, as a candidate needs, and a field of a relation
 * of both renamed to a field of its type, or of another when no removed field has its type; a relation whose kept name
 * another relation's identity takes (movedRelations) is a rename from that one when the two have one origin, its rows
 * carried only when chosen. A rename the draft offers no candidate for, because another change came with it, is
 * carried by name or not at all, as the draft does. */
export const chosenRenames = (fromVersion: TracedVersion, toVersion: TracedVersion): Renames => {
	/** The names whose identity moves, which a chosen rename may take. */
	const moved = movedRelations(fromVersion.version, toVersion.version)
	const from: TracedSchema = { schema: fromVersion.version.schema, origins: fromVersion.origins }
	const to: TracedSchema = { schema: toVersion.version.schema, origins: toVersion.origins }
	const named = (s: GenSchema, name: string) =>
		!moved.has(conversionOf(name)) && Arr.some(s.relations, (r) => r.name === name)
	const relations = new Map<string, string>()
	for (const added of to.schema.relations) {
		if (named(from.schema, added.name)) {
			continue
		}
		const origin = to.origins.relations.get(added.name)
		const removed = Arr.findFirst(
			from.schema.relations,
			(r) =>
				!named(to.schema, r.name) &&
				origin !== undefined &&
				from.origins.relations.get(r.name) === origin &&
				renamePairs(r, added)
		)
		if (Option.isSome(removed)) {
			relations.set(added.name, removed.value.name)
		}
	}
	const columns = new Map<string, string>()
	for (const r of to.schema.relations) {
		/** The same table: the relation of its identifier, its counterpart with no rename declared yet (the one identity
		 * is symmetric then), unless its name is set aside, where a relation renamed to another table is a candidate of
		 * its own, whose fields come along by name. */
		const found = counterpart(r.name, from.schema.relations, () => Option.none())
		if (Option.isNone(found) || moved.has(conversionOf(r.name))) {
			continue
		}
		const before = found.value
		for (const added of r.columns) {
			if (has(before, added.name)) {
				continue
			}
			const origin = to.origins.columns.get(`${r.name}.${added.name}`)
			/** A field renamed with its type changed is a candidate too when no removed field has the added one's type
			 *, its value the reviewer's conversion. */
			const ofItsType = Arr.some(before.columns, (c) => !has(r, c.name) && sameType(c, added))
			const removed = Arr.findFirst(
				before.columns,
				(c) =>
					!has(r, c.name) &&
					origin !== undefined &&
					from.origins.columns.get(`${before.name}.${c.name}`) === origin &&
					(sameType(c, added) || !ofItsType)
			)
			if (Option.isSome(removed)) {
				columns.set(`${r.name}.${added.name}`, removed.value.name)
			}
		}
	}
	return { relations, columns }
}

/** The renames between names of one identifier, which the draft holds as no change: their rows stay where they are.
 * Each is an object's counterpart under another spelling (counterpart, respelt), a relation's, and a field's between
 * two columns of the one table its relation's counterpart, by `declared`'s renames or the relation's identifier, makes
 * of them. */
export const aliasRenames = (
	from: TracedVersion,
	to: TracedVersion,
	declared: Renames
): Renames => {
	const relations = new Map<string, string>()
	const columns = new Map<string, string>()
	const relationFrom = relationRenamedFrom(declared)
	for (const ar of from.version.schema.relations) {
		const found = counterpart(ar.name, to.version.schema.relations, relationFrom)
		if (Option.isNone(found)) {
			continue
		}
		const br = found.value
		if (respelt(ar.name, br, relationFrom)) {
			relations.set(br.name, ar.name)
		}
		const fieldFrom = fieldRenamedFrom(declared, br.name)
		for (const ac of ar.columns) {
			const bc = counterpart(ac.name, br.columns, fieldFrom)
			if (Option.isSome(bc) && respelt(ac.name, bc.value, fieldFrom)) {
				columns.set(`${br.name}.${bc.value.name}`, ac.name)
			}
		}
	}
	return { relations, columns }
}

/** Two sets of renames in one. */
export const bothRenames = (a: Renames, b: Renames): Renames => ({
	relations: new Map([...a.relations, ...b.relations]),
	columns: new Map([...a.columns, ...b.columns])
})

/**
 * What a draft from `a` to `b` declares (`--rename`, `--drop`): each relation rename and each field rename of
 * `declared`, a field's `from` named as `a` names it and its `to` as `b` does; every relation, field and roster `a`
 * holds that has no counterpart in `b` (counterpart: a declared rename's object, else the one of its identifier, under
 * any spelling, which the draft holds as no change), dropped; and each removed handle, a code `b` holds as a hole,
 * dropped.
 */
const declarationsOf = (a: GenVersion, b: GenVersion, declared: Renames): Declarations => {
	const renames: Array<Rename> = []
	const drops: Array<Named> = []
	const named = (name: string) => parsedName(name)
	const relationFrom = relationRenamedFrom(declared)
	for (const ar of a.schema.relations) {
		const found = counterpart(ar.name, b.schema.relations, relationFrom)
		if (Option.isNone(found)) {
			drops.push({ kind: "relation", relation: named(ar.name) })
			continue
		}
		const br = found.value
		if (Option.contains(relationFrom(br), ar.name)) {
			renames.push({
				kind: "relation",
				from: { kind: "relation", relation: named(ar.name) },
				to: { kind: "relation", relation: named(br.name) }
			})
		}
		const fieldFrom = fieldRenamedFrom(declared, br.name)
		for (const ac of ar.columns) {
			const into = counterpart(ac.name, br.columns, fieldFrom)
			if (Option.isNone(into)) {
				drops.push({ kind: "field", relation: named(ar.name), field: named(ac.name) })
			} else if (Option.contains(fieldFrom(into.value), ac.name)) {
				renames.push({
					kind: "field",
					from: { kind: "field", relation: named(ar.name), field: named(ac.name) },
					to: { kind: "field", relation: named(br.name), field: named(into.value.name) }
				})
			}
		}
	}
	for (const ac of a.schema.closed) {
		const bc = counterpart(ac.name, b.schema.closed, relationFrom)
		if (Option.isNone(bc)) {
			drops.push({ kind: "relation", relation: named(ac.name) })
			continue
		}
		for (const [code, slot] of ac.codes.entries()) {
			if (slot.kind === "live" && bc.value.codes[code]?.kind !== "live") {
				drops.push({ kind: "handle", roster: named(ac.name), handle: slot.handle })
			}
		}
	}
	return { renames, drops, writes: [] }
}

/**
 * What a step of a path from `from` to `to` declares: with `choose`, the path's renames (chosenRenames) as `--rename`s;
 * every other relation, field, roster or handle removed as a `--drop`; an alias rename, which the draft holds as no
 * change, neither. The draft then drafts what a reviewer choosing the path's renames chose.
 */
export const declarationsAlong = (
	from: TracedVersion,
	to: TracedVersion,
	choose: boolean
): Declarations =>
	declarationsOf(from.version, to.version, choose ? chosenRenames(from, to) : noRenames)

/** A column a test states: its name as the test spells it, and its type. */
interface StatedColumn {
	readonly name: string
	readonly type: ScalarType
}

/** Stated columns as a generated relation's, each name minted where the test states it. */
const statedColumns = (columns: ReadonlyArray<StatedColumn>): GenRelation["columns"] =>
	Arr.map(columns, (c) => ({ name: statedFieldName(c.name), type: c.type }))

/** Renamed paths stated by value, every candidate
 * kept, each relation with no candidate key and each value its first spelling (the edits that led to them are not restated: no property reads
 * a path's edits). */
const statedRelation = (
	name: string,
	columns: ReadonlyArray<StatedColumn>,
	primaryKey: ReadonlyArray<string>,
	mutable: boolean
): GenRelation => ({
	name,
	columns: statedColumns(columns),
	primaryKey: Arr.map(primaryKey, (f) => statedFieldName(f)),
	keys: [],
	mutable
})

/** A roster stated by its handles, each holding the code of its position, as a fresh installation gives them. */
const statedRoster = (name: string, handles: Arr.NonEmptyReadonlyArray<string>): GenClosed => ({
	name,
	handles,
	codes: Arr.map(handles, (handle): CodeSlot => ({ kind: "live", handle })),
	payload: [],
	rows: Arr.map(handles, (handle) => [{ kind: "handle", handle }])
})

const statedSchema = (
	relations: ReadonlyArray<GenRelation>,
	closed: ReadonlyArray<GenClosed>
): GenSchema => ({
	name: schemaName,
	relations,
	closed,
	containments: []
})

const statedOrigins = (
	relations: ReadonlyArray<readonly [string, string]>,
	columns: ReadonlyArray<readonly [string, string]>
): Origins => ({ relations: new Map(relations), columns: new Map(columns) })
const firstSpellings: Spelling = { mode: "drawn", edge: false }

/** Planted renames the generated paths reach only a few times a run, each over int4 fields. */
const ints = (
	name: string,
	fields: ReadonlyArray<string>,
	key: ReadonlyArray<string>
): GenRelation =>
	statedRelation(
		name,
		Arr.map(fields, (f) => ({ name: f, type: int4Type })),
		key,
		false
	)
const one = (n: bigint): LiteralRow => [{ kind: "int", value: n }]
const two = (x: bigint, y: bigint): LiteralRow => [
	{ kind: "int", value: x },
	{ kind: "int", value: y }
]

const containedIn = (
	from: string,
	fromField: string,
	to: string,
	toField: string
): GenContainment => ({
	from: { relation: from, fields: [statedFieldName(fromField)] },
	to: { relation: to, fields: [statedFieldName(toField)] }
})

/** A stated path of three versions, A, B and C, as its findings name them: each version's schema, extras and origins,
 * A's facts, written before B's migration, and the renames B and C make. */
interface ThreeVersions<A> {
	readonly a: A
	readonly b: A
	readonly c: A
}

/** The extras of a stated path's three versions. */
type StatedExtras = ThreeVersions<Extras>

/** A stated path whose versions carry no extras. */
const noStatedExtras: StatedExtras = { a: noExtras, b: noExtras, c: noExtras }

/** The renames a three-version finding's B and C make. */
interface ThreeRenames {
	readonly toB: ReadonlyArray<RenameKind>
	readonly toC: ReadonlyArray<RenameKind>
}

const plantedRenameWith = (
	versions: ThreeVersions<GenSchema>,
	extras: StatedExtras,
	facts: ValueFacts,
	origins: ThreeVersions<Origins>,
	choose: boolean,
	renames: ThreeRenames
): StatedRenamedPath => ({
	first: { schema: versions.a, extras: extras.a, origins: origins.a },
	successors: [
		{ schema: versions.b, extras: extras.b, origins: origins.b, facts, renames: renames.toB },
		{ schema: versions.c, extras: extras.c, origins: origins.c, facts: {}, renames: renames.toC }
	],
	spelling: firstSpellings,
	choose
})

const plantedRename = (
	versions: ThreeVersions<GenSchema>,
	facts: ValueFacts,
	origins: ThreeVersions<Origins>,
	choose: boolean,
	renames: ThreeRenames
): StatedRenamedPath => plantedRenameWith(versions, noStatedExtras, facts, origins, choose, renames)

/** A joint rename: B renames R0, which R1's containment references, and R1, both chosen, and converts the referenced
 * field and the referencing one to another integer type, which each rename converts in place: each alternative drops
 * R1's foreign key, R0's before the key it references and R1's as its own over a converted field, so the two candidates
 * decide one statement alike. The relation renamed first in the draft is the referenced one (the added relations draft
 * by name: P0 before Q1), or the referencing one (P1 before Q0). C is B, or renames both back to A's names and types,
 * which offers the two candidates of the way back. A has R0's keys, and R1's rows, each referencing the key its pick
 * selects and keyed by its position from 2 on. */
interface JointSketch {
	readonly referencedFirst: boolean
	/** The contained fields' integer type in A, and the other one B converts them to. */
	readonly conversion: readonly [from: IntegerCarrier, to: IntegerCarrier]
	readonly keys: ReadonlyArray<number>
	readonly references: ReadonlyArray<number>
	readonly back: boolean
}

const keyedBy = (name: string, type: ScalarType): GenRelation =>
	statedRelation(name, [{ name: "a", type }], ["a"], false)

const referrerOf = (name: string, type: ScalarType): GenRelation =>
	statedRelation(
		name,
		[
			{ name: "a", type },
			{ name: "b", type: int4Type }
		],
		["b"],
		false
	)

const jointVersion = (referenced: string, referrer: string, type: ScalarType): GenSchema => ({
	...statedSchema([keyedBy(referenced, type), referrerOf(referrer, type)], []),
	containments: [containedIn(referrer, "a", referenced, "a")]
})

const jointOrigins = (referenced: string, referrer: string) =>
	statedOrigins(
		[
			[referenced, "R0"],
			[referrer, "R1"]
		],
		[
			[`${referenced}.a`, "R0.a"],
			[`${referrer}.a`, "R1.a"],
			[`${referrer}.b`, "R1.b"]
		]
	)

const jointRename = ({
	referencedFirst,
	conversion: [from, to],
	keys,
	references,
	back
}: JointSketch): StatedRenamedPath => {
	const [referenced, referrer] = referencedFirst ? (["P0", "Q1"] as const) : (["Q0", "P1"] as const)
	const a = jointVersion("R0", "R1", scalarOfSpec({ carrier: from }))
	const b = jointVersion(referenced, referrer, scalarOfSpec({ carrier: to }))
	const renamedB = jointOrigins(referenced, referrer)
	return plantedRename(
		{ a, b, c: back ? a : b },
		{
			R0: Arr.map(keys, (k) => one(BigInt(k))),
			R1: Arr.map(references, (pick, i) =>
				two(BigInt(defined(at(keys, pick), "R0's keys")), BigInt(i + 2))
			)
		},
		{ a: jointOrigins("R0", "R1"), b: renamedB, c: back ? jointOrigins("R0", "R1") : renamedB },
		true,
		{
			toB: ["relationRetyped", "relationRetyped"],
			toC: back ? ["relationRetyped", "relationRetyped"] : []
		}
	)
}

/** The joint rename first found: int4 widened to int8, R0 holding the key 1 and R1 the row (1, 2), C as B. */
const statedJoint = (referencedFirst: boolean): StatedRenamedPath =>
	jointRename({
		referencedFirst,
		conversion: ["int4", "int8"],
		keys: [1],
		references: [0],
		back: false
	})
const referencedRenamedFirst: StatedRenamedPath = statedJoint(true)

/** B widens R0's field b from int4 to int8 and renames its field c to Select, chosen: A's key over b and c is B's over b
 * and Select under the rename (a carried key must be built again over the converted column of b). */
const keyedOver = (
	fields: ReadonlyArray<StatedColumn>,
	key: ReadonlyArray<string>
): GenRelation => ({
	...statedRelation("R0", fields, ["a"], false),
	keys: [Arr.map(key, (f) => statedFieldName(f))]
})

const keyCarryOrigins = statedOrigins(
	[["R0", "R0"]],
	[
		["R0.a", "R0.a"],
		["R0.b", "R0.b"],
		["R0.Select", "R0.c"]
	]
)

const keyCarryTarget = statedSchema(
	[
		keyedOver(
			[
				{ name: "a", type: int4Type },
				{ name: "b", type: int8Type },
				{ name: "Select", type: int4Type }
			],
			["b", "Select"]
		)
	],
	[]
)

const keyCarriedOverRetyped: StatedRenamedPath = plantedRename(
	{
		a: statedSchema(
			[
				keyedOver(
					[
						{ name: "a", type: int4Type },
						{ name: "b", type: int4Type },
						{ name: "c", type: int4Type }
					],
					["b", "c"]
				)
			],
			[]
		),
		b: keyCarryTarget,
		c: keyCarryTarget
	},
	{ R0: [[...one(1n), ...two(2n, 3n)]] },
	{
		a: statedOrigins(
			[["R0", "R0"]],
			[
				["R0.a", "R0.a"],
				["R0.b", "R0.b"],
				["R0.c", "R0.c"]
			]
		),
		b: keyCarryOrigins,
		c: keyCarryOrigins
	},
	true,
	{ toB: ["column", "retyped"], toC: [] }
)

/** B renames R0's field b, which A's candidate key holds, to c, chosen, and makes c R0's primary key, which R1's new
 * containment references: under the rename A's key stands over c beside B's primary key, and the containment, added
 * after, would bind the first index over c, A's key's, whose drop PostgreSQL then refuses (2BP01: the drafting paths
 * compared a key under its old names). */
const keyOverB: GenRelation = {
	...statedRelation(
		"R0",
		[
			{ name: "a", type: int4Type },
			{ name: "b", type: int4Type }
		],
		["a"],
		false
	),
	keys: [[statedFieldName("b")]]
}

const promotedTarget: GenSchema = {
	...statedSchema(
		[
			statedRelation(
				"R0",
				[
					{ name: "a", type: int4Type },
					{ name: "c", type: int4Type }
				],
				["c"],
				false
			),
			statedRelation("R1", [{ name: "a", type: int4Type }], ["a"], false)
		],
		[]
	),
	containments: [containedIn("R1", "a", "R0", "c")]
}

const promotedOrigins = statedOrigins(
	[
		["R0", "R0"],
		["R1", "R1"]
	],
	[
		["R0.a", "R0.a"],
		["R0.c", "R0.b"],
		["R1.a", "R1.a"]
	]
)

const keyRenamedOntoPrimary: StatedRenamedPath = plantedRename(
	{
		a: statedSchema(
			[keyOverB, statedRelation("R1", [{ name: "a", type: int4Type }], ["a"], false)],
			[]
		),
		b: promotedTarget,
		c: promotedTarget
	},
	{ R0: [two(1n, 10n), two(2n, 20n)], R1: [one(10n), one(20n)] },
	{
		a: statedOrigins(
			[
				["R0", "R0"],
				["R1", "R1"]
			],
			[
				["R0.a", "R0.a"],
				["R0.b", "R0.b"],
				["R1.a", "R1.a"]
			]
		),
		b: promotedOrigins,
		c: promotedOrigins
	},
	true,
	{ toB: ["column"], toC: [] }
)

/** R1 keyed by x, which R0's field b contains. */
const referrerOfB: GenRelation = statedRelation("R1", [{ name: "x", type: int4Type }], ["x"], false)

const promotedSurrogateGone: GenSchema = {
	...statedSchema(
		[statedRelation("R0", [{ name: "b", type: int4Type }], ["b"], false), referrerOfB],
		[]
	),
	containments: [containedIn("R1", "x", "R0", "b")]
}

const surrogateGoneOrigins = statedOrigins(
	[
		["R0", "R0"],
		["R1", "R1"]
	],
	[
		["R0.b", "R0.b"],
		["R1.x", "R1.x"]
	]
)

/** B drops R0's surrogate primary key e, declared, and promotes its candidate key b to its primary key, which R1's
 * containment references in A and B alike: its foreign key keeps its name and turns from deferred, R0 holding e
 * beside b, to immediate, R0 holding b alone, in the migration that replaces the key over b it references. The draft
 * drops the changed foreign key in Structure and adds it after B's key is attached, and the rebinding of the foreign
 * keys the target keeps unchanged over a replaced key leaves it alone, so no statement drops it twice (42704). */
const keyPromotedBesideChangedReference: StatedRenamedPath = plantedRename(
	{
		a: {
			...statedSchema(
				[
					{
						...statedRelation(
							"R0",
							[
								{ name: "e", type: int4Type },
								{ name: "b", type: int4Type }
							],
							["e"],
							false
						),
						keys: [[statedFieldName("b")]]
					},
					referrerOfB
				],
				[]
			),
			containments: [containedIn("R1", "x", "R0", "b")]
		},
		b: promotedSurrogateGone,
		c: promotedSurrogateGone
	},
	{ R0: [two(1n, 10n), two(2n, 20n)], R1: [one(10n), one(20n)] },
	{
		a: statedOrigins(
			[
				["R0", "R0"],
				["R1", "R1"]
			],
			[
				["R0.e", "R0.e"],
				["R0.b", "R0.b"],
				["R1.x", "R1.x"]
			]
		),
		b: surrogateGoneOrigins,
		c: surrogateGoneOrigins
	},
	true,
	{ toB: [], toC: [] }
)

/** B renames R0 to P0 with its field b retyped from int4 to text, the rename chosen. */
const retypedOrigins = statedOrigins(
	[["P0", "R0"]],
	[
		["P0.a", "R0.a"],
		["P0.b", "R0.b"]
	]
)

const retypedHolder = statedRelation(
	"P0",
	[
		{ name: "a", type: int4Type },
		{ name: "b", type: scalarOfSpec({ carrier: "text" }) }
	],
	["a"],
	false
)

const renamedWithRetype: StatedRenamedPath = plantedRename(
	{
		a: statedSchema([ints("R0", ["a", "b"], ["a"])], []),
		b: statedSchema([retypedHolder], []),
		c: statedSchema([retypedHolder], [])
	},
	{ R0: [two(1n, 2n)] },
	{
		a: statedOrigins(
			[["R0", "R0"]],
			[
				["R0.a", "R0.a"],
				["R0.b", "R0.b"]
			]
		),
		b: retypedOrigins,
		c: retypedOrigins
	},
	true,
	{ toB: ["relationRetyped"], toC: [] }
)

/** The value a reviewer supplies for a placeholder of a field of `type`: the first value of its domain, the same on
 * every run (domain.ts: class 0, first spelling). */
const typedDefault = (type: GenColumn["type"]): CaseValue =>
	EffectResult.getOrThrow(caseValue(resolveValue(type, { cls: 0, sp: 0 }, false)))

/** The type of each physical column of a version's plan, by table and column: each oracle schema field's. */
const physicalTypes = (
	plan: RealInstallPlan,
	v: GenVersion
): ReadonlyMap<string, ReadonlyMap<string, ScalarType>> => {
	const tables = new Map<string, ReadonlyMap<string, ScalarType>>()
	for (const r of v.schema.relations) {
		const table = defined(plan.tables[r.name], `the table of ${r.name}`)
		const column = (field: string) =>
			Option.getOrThrowWith(
				Arr.findFirst(table.columns, (c) => c.field === field),
				() => new Error(`the column of ${r.name}.${field}`)
			).column
		tables.set(
			table.name.name,
			new Map(Arr.map(r.columns, (c) => [column(c.name), c.type] as const))
		)
	}
	return tables
}

/** The SQL a reviewer writes for each placeholder of a migration to `to` (planned under the migrated schema): the typed
 * default of the type it is written for, a type of `to`'s columns. A placeholder of a type no column of `to` has is a
 * defect of the case, thrown. */
export const typedValue = (to: {
	readonly plan: RealInstallPlan
	readonly version: GenVersion
}): ((placeholder: Placeholder) => string) => {
	/** The target's scalar type of each physical type a target column has, by its printed SQL type: a placeholder carries
	 * the type it is written for, also when it converts a removed column under its removed names, as an enum rebuild's
	 * conversion a chosen candidate offers does. */
	const after = physicalTypes(to.plan, to.version)
	const byType = new Map(
		Arr.flatMap(Rec.values(to.plan.tables), (t) =>
			Arr.flatMap(t.columns, (c) => {
				const scalar = after.get(t.name.name)?.get(c.column)
				return scalar === undefined ? [] : [[printType(c.type.sql), scalar] as const]
			})
		)
	)
	const typeOf = (p: { readonly column: ColumnDef }) =>
		defined(
			byType.get(printType(p.column.type)),
			`the target's scalar type of ${printType(p.column.type)}`
		)
	return (p) => {
		switch (p.kind) {
			case "placeholderRetype":
			case "addColumnPlaceholder":
				return quoteString(
					inputText(typedDefault(typeOf(p)), typeOf(p), to.plan.installation.names.codes)
				)
		}
	}
}

interface Carry {
	/** The facts loaded into A: A's generated facts lawful in A, whose carried forms are lawful in B. */
	readonly loaded: ValueFacts
	/** B's facts after the migration, by B relation. */
	readonly expected: ValueFacts
	/** The relation of A each relation of B is carried from, by name: its rows in `expected` are the images of that one's
	 * rows in `loaded`, position by position. */
	readonly sources: ReadonlyMap<string, string>
	/** The laws of B the carry of the facts given, lawful in A, breaks: what its first pass removed a row of A for, none
	 * where it removed none. A later pass removes what an earlier pass's removals left unlawful, no cause of its own. */
	readonly broken: ReadonlyArray<BrokenLaw>
}

/** The column of A's relation `a` that B's field `bc` of `b` is: the one whose counterpart it is (counterpartIn), so a
 * field a rename takes away is never the column another spelling of its name names. */
const columnWas = (
	a: GenRelation,
	b: GenRelation,
	bc: GenColumn,
	renames: Renames
): Option.Option<number> =>
	counterpartIn(bc.name, a.columns, b.columns, fieldRenamedFrom(renames, b.name))

/** A row of A as B holds it after the migration: its image; its image whose field `field` still holds a handle B's
 * roster removed, a hole B's domain refuses once it validates, which no reviewed data step keeps, every statement
 * before that validation meeting the row as it stands; or none, a field B adds that a containment carries from a row of
 * its source that is not kept. */
type CarriedRow =
	| { readonly kind: "carried"; readonly row: LiteralRow }
	| { readonly kind: "removedHandle"; readonly field: string; readonly row: LiteralRow }
	| { readonly kind: "unsourced" }

/** A field of a row of A as B holds it: its value, one that holds a handle B's roster removed, or none. */
type CarriedValue =
	| { readonly kind: "value"; readonly value: TypedLiteral }
	| { readonly kind: "removedHandle"; readonly field: string; readonly value: TypedLiteral }
	| { readonly kind: "unsourced" }

/**
 * The row of `a` carried into `b`: a field of A at its value, one retyped at the reviewer's, and one `b` adds at
 * `added`'s.
 */
const carriedRow = (
	a: GenRelation,
	b: GenRelation,
	row: LiteralRow,
	renames: Renames,
	added: (field: GenColumn, at: number) => Option.Option<TypedLiteral>
): CarriedRow => {
	const image = Arr.map(b.columns, (bc, i): CarriedValue => {
		const at = columnWas(a, b, bc, renames)
		if (Option.isNone(at)) {
			return Option.match(added(bc, i), {
				onNone: () => ({ kind: "unsourced" }),
				onSome: (value) => ({ kind: "value", value })
			})
		}
		if (!sameType(defined(a.columns[at.value], `column ${at.value} of ${a.name}`), bc)) {
			return { kind: "value", value: typedDefault(bc.type) }
		}
		const value = defined(row[at.value], `the value of a row of ${a.name} at ${at.value}`)
		const handles = rosterOf(bc.type)?.handles
		return value.kind === "handle" && handles !== undefined && !handles.includes(value.handle)
			? { kind: "removedHandle", field: bc.name, value }
			: { kind: "value", value }
	})
	const carried: Array<TypedLiteral> = []
	let removedHandle: Option.Option<string> = Option.none()
	for (const v of image) {
		switch (v.kind) {
			case "unsourced":
				return v
			case "removedHandle":
				removedHandle = Option.orElseSome(removedHandle, () => v.field)
				break
			case "value":
				break
		}
		carried.push(v.value)
	}
	return Option.match(removedHandle, {
		onNone: (): CarriedRow => ({ kind: "carried", row: carried }),
		onSome: (field): CarriedRow => ({ kind: "removedHandle", field, row: carried })
	})
}

/**
 * A law of B a migration's carry breaks over rows A holds lawfully, by its relation of B: a key two images agree on, a
 * containment an image's target leaves unmet, or a field of an image's that holds a handle its roster removed.
 */
export type BrokenLaw =
	| { readonly kind: "key"; readonly relation: string; readonly fields: ReadonlyArray<string> }
	| { readonly kind: "contained"; readonly relation: string }
	| { readonly kind: "removedHandle"; readonly relation: string; readonly field: string }

/** Whether `row` of `relation` names a kept row of its containment's target. */
const contains = (
	schema: GenSchema,
	relation: GenRelation,
	row: LiteralRow,
	kept: Readonly<Record<string, ReadonlyArray<LiteralRow>>>
): boolean => {
	const found = containmentFrom(schema, relation.name)
	if (Option.isNone(found)) {
		return true
	}
	const c = found.value
	const target = relationOf(schema, c.to.relation)
	if (Option.isNone(target)) {
		return false
	}
	const key = literalRowKey(row, keyIndices(relation, c.from.fields))
	const toCols = keyIndices(target.value, c.to.fields)
	return Arr.some(kept[target.value.name] ?? [], (t) => literalRowKey(t, toCols) === key)
}

/** A field of B's relation a containment carries (carriedFields), by position in its heading: each row takes the value
 * at `value` of the row of `source` that A's containment named, from the row's values at `from` to its source's A
 * row's at `to`. */
interface CarriedField {
	readonly at: number
	/** The relation of B the value is read from, and the relation of A whose rows it carries. */
	readonly source: { readonly a: string; readonly b: string }
	readonly value: number
	readonly from: ReadonlyArray<number>
	readonly to: ReadonlyArray<number>
}

/**
 * Whether the installation holds `c`, a containment of `schema`, by its foreign key, the one object a migration carries a
 * field over (deploy/diff/diff.ts carryOf): a range coverage's PERIOD foreign key wherever it points, and any other into
 * a relation no write changes; one into a mutable relation is held by its own row triggers' probes, no foreign key of it
 * installed (laws/model/plan.ts targetDischarge), so the field it pairs takes the reviewer's value.
 */
const heldByForeignKey = (schema: GenSchema, c: GenContainment): boolean =>
	rangeCoverage(schema, c) || Option.exists(relationOf(schema, c.to.relation), (r) => !r.mutable)

/**
 * The fields of B's relation `br`, whose rows are A's `ar`'s, that a containment carries, as the draft carries them
 * (deploy/diff/diff.ts carryOf): each field `br` adds that B's containment from it pairs with a field of B's relation
 * `s`, whose rows are A's `sa`'s (`sourceOf`), where A's containment from `ar` is into `sa`, holds every other pair of
 * B's, and stands through the backfill, each of its fields dropped or kept at its type, none retyped by the reviewer's
 * value, both containments held by their foreign keys (heldByForeignKey). Each row of `br` takes there the value of the
 * row of `s` that A's containment named.
 */
const carriedFields = (p: {
	readonly a: GenSchema
	readonly b: GenSchema
	readonly ar: GenRelation
	readonly br: GenRelation
	readonly renames: Renames
	readonly sourceOf: (name: string) => Option.Option<GenRelation>
}): ReadonlyArray<CarriedField> => {
	const target = containmentFrom(p.b, p.br.name)
	const previous = containmentFrom(p.a, p.ar.name)
	const s = Option.flatMap(target, (c) => relationOf(p.b, c.to.relation))
	const sa = Option.flatMap(s, (r) => p.sourceOf(r.name))
	if (
		Option.isNone(target) ||
		Option.isNone(previous) ||
		Option.isNone(s) ||
		Option.isNone(sa) ||
		sa.value.name !== previous.value.to.relation ||
		!heldByForeignKey(p.b, target.value) ||
		!heldByForeignKey(p.a, previous.value)
	) {
		return []
	}
	/** Whether B's relation `to`'s field at `field` is A's `from`'s at `at`. */
	const is = (from: GenRelation, to: GenRelation, field: number, at: number): boolean =>
		Option.exists(
			columnWas(from, to, defined(to.columns[field], `field ${field} of ${to.name}`), p.renames),
			(was) => was === at
		)
	/** Whether A's `from`'s field at `at` stands through the backfill: `to` drops it or keeps it at its type. */
	const stands = (from: GenRelation, to: GenRelation, at: number): boolean =>
		Arr.every(
			to.columns,
			(bc, i) =>
				!is(from, to, i, at) ||
				sameType(defined(from.columns[at], `field ${at} of ${from.name}`), bc)
		)
	const before = Arr.zip(
		keyIndices(p.ar, previous.value.from.fields),
		keyIndices(sa.value, previous.value.to.fields)
	)
	const after = Arr.zip(
		keyIndices(p.br, target.value.from.fields),
		keyIndices(s.value, target.value.to.fields)
	)
	if (!Arr.every(before, ([f, r]) => stands(p.ar, p.br, f) && stands(sa.value, s.value, r))) {
		return []
	}
	return Arr.flatMap(after, ([c, value]) =>
		Option.isNone(
			columnWas(p.ar, p.br, defined(p.br.columns[c], `field ${c} of ${p.br.name}`), p.renames)
		) &&
		Arr.every(
			after,
			([x, w]) =>
				x === c || Arr.some(before, ([f, r]) => is(p.ar, p.br, x, f) && is(sa.value, s.value, w, r))
		)
			? [
					{
						at: c,
						source: { a: sa.value.name, b: s.value.name },
						value,
						from: Arr.map(before, ([f]) => f),
						to: Arr.map(before, ([, r]) => r)
					}
				]
			: []
	)
}

/** The keys and containments of `b` that `images`, every image a carry's pass made, each relation's, break: a key two
 * images of its relation agree on, a containment an image's target images leave unmet. */
const brokenOver = (
	b: GenSchema,
	images: Readonly<Record<string, ReadonlyArray<LiteralRow>>>
): ReadonlyArray<BrokenLaw> =>
	Arr.flatMap(b.relations, (br): ReadonlyArray<BrokenLaw> => {
		const rows = images[br.name] ?? []
		const keys = Arr.filter(allKeys(br), (key) => {
			const texts = Arr.map(rows, (row) => literalRowKey(row, keyIndices(br, key)))
			return new Set(texts).size !== texts.length
		})
		return [
			...Arr.map(keys, (fields): BrokenLaw => ({ kind: "key", relation: br.name, fields })),
			...(Arr.every(rows, (row) => contains(b, br, row, images))
				? []
				: [{ kind: "contained", relation: br.name } as const])
		]
	})

/** The carry model of the header: removes rows of A until every carried form is lawful in B and A is lawful. A
 * chosen rename carries the renamed relation's rows, or the renamed field's values, and the relation of A a rename takes
 * to another name leaves its own name to a relation afresh; any other relation of B carries the rows of A's relation of
 * its name, which the draft keeps and changes in place, since a draft renames only what is declared, a field it adds
 * holding the value of the row A's containment named where a containment carries it (carriedFields), and the
 * reviewer's value elsewhere.
 *
 * A's containments, in declaration order: a target precedes its source, as in B, whose relation is carried after the
 * one it reads a carried field from. */
export const carry = (
	av: GenVersion,
	bv: GenVersion,
	facts: ValueFacts,
	renames: Renames
): Carry => {
	const a = av.schema
	const b = bv.schema
	const loaded: Record<string, Array<LiteralRow>> = {}
	for (const r of a.relations) {
		loaded[r.name] = [...(facts[r.name] ?? [])]
	}
	/** The relation of A whose rows B's relation `name` carries: the one whose counterpart it is (counterpartIn). */
	const sourceOf = (name: string): Option.Option<GenRelation> =>
		Option.map(counterpartIn(name, a.relations, b.relations, relationRenamedFrom(renames)), (i) =>
			defined(a.relations[i], `relation ${i} of A`)
		)
	/** The laws of B the first pass's images break (brokenOver), every one of them a cause: the migration's statements
	 * meet them in an order of their own, so the model names each. */
	let broken: ReadonlyArray<BrokenLaw> = []
	for (let pass = 0; ; pass++) {
		let removed = false
		/** Every image the pass carries, each relation's, and each field holding a removed handle. */
		const images: Record<string, Array<LiteralRow>> = {}
		const handles: Array<BrokenLaw> = []
		for (const r of a.relations) {
			const rows = loaded[r.name] ?? []
			const kept = Arr.filter(rows, (row) => contains(a, r, row, loaded))
			if (kept.length !== rows.length) {
				removed = true
			}
			loaded[r.name] = kept
		}
		const expected: Record<string, Array<LiteralRow>> = {}
		const sources = new Map<string, string>()
		for (const br of b.relations) {
			const carried = sourceOf(br.name)
			const out: Array<LiteralRow> = []
			expected[br.name] = out
			const carriedImages: Array<LiteralRow> = []
			images[br.name] = carriedImages
			if (Option.isNone(carried)) {
				continue
			}
			const ar = carried.value
			sources.set(br.name, ar.name)
			const drawn = carriedFields({ a, b, ar, br, renames, sourceOf })
			const rows = loaded[ar.name] ?? []
			const keep: Array<LiteralRow> = []
			for (const row of rows) {
				/** A field B adds: the value of the row of its source A's containment named, none where that row is not
				 * kept, where a containment carries it; else the reviewer's. */
				const added = (field: GenColumn, at: number): Option.Option<TypedLiteral> =>
					Option.match(
						Arr.findFirst(drawn, (d) => d.at === at),
						{
							onNone: () => Option.some(typedDefault(field.type)),
							onSome: (d) => {
								const key = literalRowKey(row, d.from)
								return Option.map(
									Arr.findFirstIndex(
										loaded[d.source.a] ?? [],
										(r) => literalRowKey(r, d.to) === key
									),
									(i) =>
										defined(
											expected[d.source.b]?.[i]?.[d.value],
											`the value of row ${i} of ${d.source.b} at ${d.value}`
										)
								)
							}
						}
					)
				const carriedImage = carriedRow(ar, br, row, renames, added)
				switch (carriedImage.kind) {
					case "removedHandle":
						removed = true
						carriedImages.push(carriedImage.row)
						handles.push({ kind: "removedHandle", relation: br.name, field: carriedImage.field })
						continue
					case "unsourced":
						removed = true
						continue
					case "carried":
						break
				}
				const image = carriedImage.row
				carriedImages.push(image)
				const conflict = Arr.some(allKeys(br), (key) => {
					const cols = keyIndices(br, key)
					const k = literalRowKey(image, cols)
					return Arr.some(out, (other) => literalRowKey(other, cols) === k)
				})
				if (conflict || !contains(b, br, image, expected)) {
					removed = true
					continue
				}
				out.push(image)
				keep.push(row)
			}
			loaded[ar.name] = keep
		}
		if (pass === 0) {
			broken = [...handles, ...brokenOver(b, images)]
		}
		if (!removed) {
			return { loaded, expected, sources, broken }
		}
	}
}

/** A row's text, every column: two rows of one relation are one fact exactly when their texts are one. */
const rowText = (row: LiteralRow): string => literalRowKey(row, indices(row.length))

/** Where a row a path's installation holds came from: the step whose facts wrote it, its relation there and its text. */
interface RowOrigin {
	readonly step: number
	readonly relation: string
	readonly text: string
}

/** A row an installation holds, beside where it came from. */
interface HeldRow {
	readonly row: LiteralRow
	readonly origin: RowOrigin
}

type Held = Readonly<Record<string, ReadonlyArray<HeldRow>>>

const factsOfHeld = (held: Held): ValueFacts => Rec.map(held, (rows) => Arr.map(rows, (h) => h.row))

/** The rows of `given` that `kept`, a subsequence of their rows the carry model left in order, holds, and the rest. */
const keptOf = (
	given: ReadonlyArray<HeldRow>,
	kept: ReadonlyArray<LiteralRow>
): { readonly kept: ReadonlyArray<HeldRow>; readonly dropped: ReadonlyArray<HeldRow> } => {
	const texts = Arr.map(kept, rowText)
	const [, marks] = Arr.mapAccum(given, 0, (at, h): [number, boolean] =>
		texts[at] === rowText(h.row) ? [at + 1, true] : [at, false]
	)
	return {
		kept: Arr.filter(given, (_, i) => marks[i] === true),
		dropped: Arr.filter(given, (_, i) => marks[i] !== true)
	}
}

/** The rows of every relation of `v` that `held` holds, a carry's `loaded` for it, each with its origin, and the ones it
 * dropped. */
const keptIn = (
	v: GenVersion,
	held: Held,
	loaded: ValueFacts
): { readonly kept: Held; readonly dropped: ReadonlyArray<HeldRow> } => {
	const split = Arr.map(
		v.schema.relations,
		(r) => [r.name, keptOf(held[r.name] ?? [], loaded[r.name] ?? [])] as const
	)
	return {
		kept: Rec.fromEntries(Arr.map(split, ([name, k]) => [name, k.kept])),
		dropped: Arr.flatMap(split, ([, k]) => k.dropped)
	}
}

/** One step of a walked path whose migration applies. */
interface WalkStep {
	/** The facts written at the predecessor's installation before the step's migration: the drawn ones lawful there,
	 * and under `lawfulAlong` writes, whose carried forms stay lawful along the rest of the path. */
	readonly written: ValueFacts
	/** The facts of the step's version right after its migration, before any later write. */
	readonly expected: ValueFacts
}

/** How a migration ends as the carry model predicts it: applied, or refused for breaking one of `laws` over the rows the
 * installation holds (the first pass of its carry's causes, carry's `broken`). */
type Outcome =
	| { readonly kind: "applied" }
	| { readonly kind: "refused"; readonly laws: Arr.NonEmptyReadonlyArray<BrokenLaw> }

/** How a walk ends: every migration applied, or the one after the walk's steps refused, `written` what the application
 * wrote before it. */
type WalkEnd =
	| { readonly kind: "applied" }
	| {
			readonly kind: "refused"
			readonly written: ValueFacts
			readonly laws: Arr.NonEmptyReadonlyArray<BrokenLaw>
	  }

/** A path walked by the carry model: the migrations that apply, each with its writes and the rows it leaves, how the
 * walk ends, and how the facts written before the first migration fare migrated straight to the last version. */
export interface Walk {
	readonly steps: ReadonlyArray<WalkStep>
	readonly end: WalkEnd
	readonly direct: Outcome
}

/** One pass of the walk over the facts `written`, one a step: the walk, or the rows whose writes must go, each unlawful
 * where it is written, or, under `lawfulAlong` writes, some carried form of it unlawful. */
type WalkPass =
	| { readonly kind: "walked"; readonly walk: Walk }
	| { readonly kind: "removed"; readonly removed: Arr.NonEmptyReadonlyArray<RowOrigin> }

/** A carry's broken laws, where it removed a row: a removal with no cause in a carry of lawful rows is a defect of the
 * model. */
const brokenOf = (broken: ReadonlyArray<BrokenLaw>): Arr.NonEmptyReadonlyArray<BrokenLaw> =>
	nonEmptyList(broken, "a law the carry of lawful rows breaks")

const walkPass = (
	p: RenamedPath,
	written: Arr.NonEmptyReadonlyArray<ValueFacts>,
	renamesOf: (from: TracedVersion, to: TracedVersion) => Renames
): WalkPass => {
	const versions = versionsOf(p)
	const steps: Array<WalkStep> = []
	let held: Held = {}
	let firstWrites: Held = {}
	let end: WalkEnd = { kind: "applied" }
	for (const [k, next] of p.successors.entries()) {
		const at = defined(versions[k], "a step's predecessor")
		const given: Held = Rec.fromEntries(
			Arr.map(at.version.schema.relations, (r) => [
				r.name,
				[
					...(held[r.name] ?? []),
					...Arr.map(defined(written[k], "a step's writes")[r.name] ?? [], (row) => ({
						row,
						origin: { step: k, relation: r.name, text: rowText(row) }
					}))
				]
			])
		)
		const admitted = keptIn(
			at.version,
			given,
			carry(at.version, at.version, factsOfHeld(given), noRenames).loaded
		)
		if (Arr.isReadonlyArrayNonEmpty(admitted.dropped)) {
			return { kind: "removed", removed: Arr.map(admitted.dropped, (h) => h.origin) }
		}
		if (k === 0) {
			firstWrites = admitted.kept
		}
		const stepWrites = Rec.map(admitted.kept, (rows) =>
			Arr.flatMap(rows, (h) => (h.origin.step === k ? [h.row] : []))
		)
		const migrated = carry(
			at.version,
			next.version,
			factsOfHeld(admitted.kept),
			renamesOf(at, next)
		)
		const carried = keptIn(at.version, admitted.kept, migrated.loaded)
		if (Arr.isReadonlyArrayNonEmpty(carried.dropped)) {
			if (p.writes.kind === "lawfulAlong") {
				return { kind: "removed", removed: Arr.map(carried.dropped, (h) => h.origin) }
			}
			end = { kind: "refused", written: stepWrites, laws: brokenOf(migrated.broken) }
			break
		}
		steps.push({ written: stepWrites, expected: migrated.expected })
		held = Rec.fromEntries(
			Arr.map([...migrated.sources], ([b, a]) => [
				b,
				Arr.map(migrated.expected[b] ?? [], (row, i) => ({
					row,
					origin: defined(carried.kept[a]?.[i], `the row ${i} of ${a} carried to ${b}`).origin
				}))
			])
		)
	}
	/** The rows written before the first migration, carried straight to the last version. */
	const straight = carry(
		p.first.version,
		lastOf(p).version,
		factsOfHeld(firstWrites),
		renamesOf(p.first, lastOf(p))
	)
	const direct = keptIn(p.first.version, firstWrites, straight.loaded)
	if (!Arr.isReadonlyArrayNonEmpty(direct.dropped)) {
		return { kind: "walked", walk: { steps, end, direct: { kind: "applied" } } }
	}
	return p.writes.kind === "lawfulAlong"
		? { kind: "removed", removed: Arr.map(direct.dropped, (h) => h.origin) }
		: {
				kind: "walked",
				walk: { steps, end, direct: { kind: "refused", laws: brokenOf(straight.broken) } }
			}
}

/** The facts the application writes before each migration the walk runs, the refused one's among them. */
export const writesOf = (walk: Walk): ReadonlyArray<ValueFacts> => [
	...Arr.map(walk.steps, (s) => s.written),
	...(walk.end.kind === "refused" ? [walk.end.written] : [])
]

/** The rows a walked path's installation holds as its migration `i` runs, the first version's install being migration
 * 0: those the migration before it left, and those written since. */
export const heldBefore = (walk: Walk, i: number): ValueFacts => {
	const left = walk.steps[i - 2]?.expected ?? {}
	const written = walk.steps[i - 1]?.written ?? {}
	return Rec.fromEntries(
		Arr.map(Arr.dedupe([...Rec.keys(left), ...Rec.keys(written)]), (r) => [
			r,
			[...(left[r] ?? []), ...(written[r] ?? [])]
		])
	)
}

/** `written` with the write of each of `removed` taken out, one row of its text a removal. */
const withoutWrites = (
	written: Arr.NonEmptyReadonlyArray<ValueFacts>,
	removed: ReadonlyArray<RowOrigin>
): Arr.NonEmptyReadonlyArray<ValueFacts> =>
	Arr.map(written, (facts, step) =>
		Rec.map(facts, (rows, relation) => {
			const gone = Arr.filter(removed, (o) => o.step === step && o.relation === relation)
			const [, kept] = Arr.mapAccum(
				rows,
				gone,
				(left, row): [ReadonlyArray<RowOrigin>, ReadonlyArray<LiteralRow>] => {
					const at = Arr.findFirstIndex(left, (o) => o.text === rowText(row))
					return Option.isSome(at) ? [Arr.remove(left, at.value), []] : [left, [row]]
				}
			)
			return Arr.flatten(kept)
		})
	)

/**
 * The carry model of a path of several migrations, with facts written before each, forward only: a row the
 * installation holds is never removed from the model. Written rows are removed until every one is lawful where it is
 * written beside the rows the installation holds, and under `lawfulAlong` writes until every carried form of it is
 * lawful in each later version and the rows written before the first migration, carried straight to the last version,
 * are lawful there too; under `asDrawn` writes a migration whose carry breaks a law over the rows the installation holds
 * ends the walk refused, naming it (WalkEnd), and the straight carry likewise (Walk's `direct`). Each migration's
 * validation is a reviewed data step. `renamesOf` gives each migration's chosen renames. A removed row is removed from
 * the write that made it, and the walk starts over, until no write loses a row.
 */
export const carryWalk = (
	p: RenamedPath,
	renamesOf: (from: TracedVersion, to: TracedVersion) => Renames
): Walk => {
	let written: Arr.NonEmptyReadonlyArray<ValueFacts> = Arr.map(p.successors, (s) => s.facts)
	for (;;) {
		const pass = walkPass(p, written, renamesOf)
		if (pass.kind === "walked") {
			return pass.walk
		}
		written = withoutWrites(written, pass.removed)
	}
}

/** The codes a version's rosters hold, holes included, as its history drafted them (GenClosed.codes). */
const versionCodes = (v: GenVersion): Codebook => ({
	rosters: new Map(
		Arr.map(
			v.schema.closed,
			(c) => [parsedName(c.name), rosterCodec(parsedName(c.name), c.codes)] as const
		)
	),
	...noHistory
})

/**
 * The installation plan of a version under `schema`, for its physical names and its fact statements: a fresh install
 * under the version's codes, holes included, with its worlds, installed as `grizzle generate` installs it from the
 * version's descriptions (generate-draft.ts describedPlan), so it installs every law and derived relation and its
 * logins' served workload certified.
 */
export const planOf = (v: GenVersion, schema: string): RealInstallPlan =>
	Effect.runSync(
		describedPlan(
			v.desc,
			Arr.map(versionLogins(v), describedLogin),
			identity.schema(parsedSchemaName(schema)),
			versionCodes(v)
		)
	)

/** text as the engine spells a pg_catalog type (sql/ast.ts catalogSpelling), so it names pg_catalog's text under every
 * search path. */
const asText = printType(builtinType("text"))

/** The rows of every relation of a version in `schema`, its fields in declaration order, each value as its output
 * function's text, sorted: a multiset that two installations of one version compare by. Each query is keyed by its
 * relation. The cast is `asText`: the rows are read in the installation's own sessions, whose ambient path may list its
 * schemas before pg_catalog, where a relation named as a catalog type (a table `text`) puts its row type of that name,
 * which a bare `::text` would name. */
export const rowsSql = (
	plan: RealInstallPlan,
	v: GenVersion,
	schema: string
): ReadonlyArray<readonly [string, string]> =>
	Arr.flatMap(v.schema.relations, (r) => {
		const table = plan.tables[r.name]
		if (table === undefined) {
			return []
		}
		const from = `${quoteIdent(schema)}.${quoteIdent(table.name.name)}`
		const cols = Arr.join(
			Arr.map(readColumns(table, r), (c) => `${quoteIdent(c.column)}::${asText}`),
			", "
		)
		return [[r.name, `SELECT ${cols} FROM ${from}`] as const]
	})

type PlannedTable = RealInstallPlan["tables"][string]

/** The columns of `table` a row of `r` is read back by (rowsSql): the oracle schema's fields only, in table order. */
const readColumns = (
	table: PlannedTable,
	r: GenRelation
): ReadonlyArray<PlannedTable["columns"][number]> =>
	Arr.filter(table.columns, (c) => Arr.some(r.columns, (x) => x.name === c.field))

const textField = scalarOfSpec({ carrier: "text" })
const fieldsOfR0 = (fields: ReadonlyArray<string>): Origins =>
	statedOrigins(
		[["R0", "R0"]],
		Arr.map(fields, (f) => [`R0.${f}`, `R0.${f}`] as const)
	)
const retypedB = statedRelation(
	"R0",
	[
		{ name: "a", type: int4Type },
		{ name: "b", type: textField }
	],
	["a"],
	false
)

/** B retypes R0's field b, whose statistics the conversion clears (tablecmds.c RemoveStatistics), so its table's
 * declared statistics are declared again (a declaration over a retyped column lost, or declared over the wrong column).
 * The generated paths found the kin of it, for the extended statistics before them, with B swapping two fields of two
 * types, each retyped. */
const statisticsOverRetyped: StatedRenamedPath = plantedRenameWith(
	{
		a: statedSchema([ints("R0", ["a", "b"], ["a"])], []),
		b: statedSchema([retypedB], []),
		c: statedSchema([retypedB], [])
	},
	{ a: noExtras, b: noExtras, c: noExtras },
	{ R0: [two(1n, 2n)] },
	{ a: fieldsOfR0(["a", "b"]), b: fieldsOfR0(["a", "b"]), c: fieldsOfR0(["a", "b"]) },
	false,
	{ toB: [], toC: [] }
)

/** B renames R0 to P0, chosen; C declares a new R0 beside it (a table's declared statistics declared on the wrong table,
 * or not at all). */
const renamedRelationOrigins = (relations: ReadonlyArray<string>) =>
	statedOrigins(
		Arr.map(relations, (r) => [r, "R0"] as const),
		Arr.flatMap(relations, (r) =>
			Arr.map(["a", "b", "c"], (f) => [`${r}.${f}`, `R0.${f}`] as const)
		)
	)

const statisticsOfRenamedRelation: StatedRenamedPath = plantedRenameWith(
	{
		a: statedSchema([ints("R0", ["a", "b", "c"], ["a"])], []),
		b: statedSchema([ints("P0", ["a", "b", "c"], ["a"])], []),
		c: statedSchema([ints("P0", ["a", "b", "c"], ["a"]), ints("R0", ["a", "b", "c"], ["a"])], [])
	},
	{ a: noExtras, b: noExtras, c: noExtras },
	{ R0: [[...one(1n), ...two(2n, 3n)]] },
	{
		a: renamedRelationOrigins(["R0"]),
		b: renamedRelationOrigins(["P0"]),
		c: renamedRelationOrigins(["P0", "R0"])
	},
	true,
	{ toB: ["relation"], toC: [] }
)

/** A roster stated by its handles (statedRoster), carrying the text payload t, each handle's value its position. */
const payloadRoster = (name: string, handles: Arr.NonEmptyReadonlyArray<string>): GenClosed => ({
	...statedRoster(name, handles),
	payload: statedColumns([{ name: "t", type: textField }]),
	rows: Arr.map(handles, (handle, i): ReadonlyArray<TypedLiteral> => [
		{ kind: "handle", handle },
		{ kind: "text", value: `${i}` }
	])
})

const payloadRosterOrigins = (relation: string) =>
	statedOrigins([[relation, "R0"]], [[`${relation}.a`, "R0.a"]])

/** A's roster K0 and B's added K1 each carry a text payload, which a version's description declares as the roster's
 * closed relation (oracle/gen/schema.ts payloadPatterns), and B renames R0 to P0, chosen: every version's worlds hold
 * those closed relations as the version's admission made them. The generated paths found it with two such rosters in
 * A, a third added in B and one restored in C. */
const payloadRostersRenamed: StatedRenamedPath = plantedRename(
	{
		a: statedSchema([ints("R0", ["a"], ["a"])], [payloadRoster("K0", ["Open", "Shut"])]),
		b: statedSchema(
			[ints("P0", ["a"], ["a"])],
			[payloadRoster("K0", ["Open", "Shut"]), payloadRoster("K1", ["Low"])]
		),
		c: statedSchema(
			[ints("P0", ["a"], ["a"])],
			[payloadRoster("K0", ["Open", "Shut"]), payloadRoster("K1", ["Low"])]
		)
	},
	{ R0: [one(1n)] },
	{ a: payloadRosterOrigins("R0"), b: payloadRosterOrigins("P0"), c: payloadRosterOrigins("P0") },
	true,
	{ toB: ["relation"], toC: [] }
)

/** The adversarial rename generator: named rename intents over a hazard base.
 *
 * The base A holds one of each hazard: the roster K0 of six handles; R0 keyed by k, with a handle a of K0 and an
 * integer b under a bound check; and R1 keyed by id, whose r is contained in R0's key (a foreign key on a key) and whose
 * c sits beside r under the declared statistics of every table. B applies one intent or more to A, and C
 * one intent or none to B. An intent names its target by origin (Origins), never by name, so intents compose: each
 * renames whatever name its target has by then, and every name an intent gives is fresh (its step's prefix and its
 * position), so no intent is a silent no-op. The legal intents:
 *
 * - renameReferenced, renameReferencing: R0, which R1's containment references, or R1, renamed;
 * - swapRelations: R0 and R1 exchange names; chainRelations: R1 renamed afresh and R0 renamed to R1's old name;
 * - renameKeyField: R0's key field k, which the containment references, renamed;
 * - swapFields: R1's contained r and its c, under their table's declared statistics, exchange names;
 * - retypeKey: R0's key k and R1's r, the two sides of the containment, widened to int8 (a key over retyped columns);
 * - renameRetyped: R1's c renamed with its type widened; relationAndField: R1 renamed and its c renamed with it;
 * - renameRoster: K0 renamed, which no step declares, so it drafts K0's drop and a new roster (installedVersions);
 * - removeLastHandle: K0's last handle removed, its code a hole R0's a then refuses;
 * - retypeRosterField: R0's a, of K0, retyped to an integer, a code column converted to the integer it holds;
 * - hop: K0 renamed afresh and R1 renamed to K0's old name, a name hopping across the relation and type namespaces;
 * - retypedOffRebuilt, relationRetypedOffRebuilt: K0's last handle removed while R0's a, of K0, is renamed with its
 *   type changed to an integer, or while R0 is renamed with a so retyped: one conversion of a code column, whichever
 *   way the reviewer decides.
 *
 * And, at the path's level, takeDropped: B drops R1's c, and C renames R1's r to the name B dropped; and
 * freshRelations: whether the names intents give relations sort before the base's or after them (FreshRelations).
 *
 * The invalid and ambiguous intents are named cases with their own outcome, never filtered away:
 *
 * - ontoTaken: R1 renamed to R0's name while R0 keeps it, which the schema boundary refuses;
 * - ambiguousPair: R1 removed and two relations of its heading added, so the draft offers both as candidates for R1's
 *   rename, and a reviewer may choose at most one: `grizzle check` refuses two. */
export const legalIntents = [
	"renameReferenced",
	"renameReferencing",
	"swapRelations",
	"chainRelations",
	"renameKeyField",
	"swapFields",
	"retypeKey",
	"renameRetyped",
	"relationAndField",
	"renameRoster",
	"removeLastHandle",
	"retypeRosterField",
	"hop",
	"retypedOffRebuilt",
	"relationRetypedOffRebuilt"
] as const
export type LegalIntentKind = (typeof legalIntents)[number]

/** One legal intent. */
type LegalIntent = { readonly kind: LegalIntentKind }

/** Where the fresh names intents give relations sort against the base's R0 and R1: before them, each its step's
 * letter and its position (Q0 in B, P0 in C), or after them, T before the same (TQ0, TP0). The draft plans and drafts
 * the relations in the target's install order, which follows their names, so this decides whether a renamed
 * relation's candidate comes before a kept relation's field candidates or after them, and with it which of two
 * candidates' alternatives that drop one constraint runs first. */
type FreshRelations = "before" | "after"

const relationLead: { readonly [F in FreshRelations]: string } = { before: "", after: "T" }

/** A path of intents as the generator draws it: legal intents for B and C, maybe B's dropped name taken in C, whether
 * the reviewer chooses, and where the relations' fresh names sort; or one of the named invalid and ambiguous cases. */
export type IntentSketch =
	| {
			readonly kind: "legal"
			readonly toB: readonly [LegalIntent, ...Array<LegalIntent>]
			readonly toC: ReadonlyArray<LegalIntent>
			readonly takeDropped: boolean
			readonly choose: boolean
			readonly freshRelations: FreshRelations
	  }
	| { readonly kind: "ontoTaken" }
	| { readonly kind: "ambiguousPair" }

/** The intents that name R1's c, which a path whose B drops it (takeDropped) cannot make in C. */
const namingDropped: ReadonlySet<LegalIntentKind> = new Set([
	"swapFields",
	"renameRetyped",
	"relationAndField"
])

/**
 * A legal intent among `kinds`, each kind as likely as any other, so every intent a suite requires is drawn as often as
 * the rest.
 */
const legalIntentGen =
	(kinds: Arr.NonEmptyReadonlyArray<LegalIntentKind>): Gen<LegalIntent> =>
	(source) => ({ kind: source.draw(element(kinds)) })
const everyIntentGen = legalIntentGen(legalIntents)
const keptNameIntentGen = legalIntentGen(
	nonEmptyList(
		Arr.filter(legalIntents, (k) => !namingDropped.has(k)),
		"the intents that name no dropped field"
	)
)

/** A legal path of intents: one to three for B, none to two for C, which make no intent naming R1's c when B drops it. */
export const legalIntentSketchGen: Gen<IntentSketch & { readonly kind: "legal" }> = (source) => {
	const takeDropped = source.draw(boolean)
	return {
		kind: "legal",
		toB: [source.draw(everyIntentGen), ...source.draw(array(everyIntentGen, { min: 0, max: 2 }))],
		toC: source.draw(array(takeDropped ? keptNameIntentGen : everyIntentGen, { min: 0, max: 2 })),
		takeDropped,
		choose: source.draw(boolean),
		freshRelations: source.draw(element(["before", "after"] as const))
	}
}

/** Six handles, so every rebuild a path draws (five at most) leaves one. */
const baseRoster = statedRoster("K0", ["H0", "H1", "H2", "H3", "H4", "H5"])
const hazardBase: GenSchema = {
	...statedSchema(
		[
			statedRelation(
				"R0",
				[
					{ name: "k", type: int4Type },
					{ name: "a", type: closedIdType(baseRoster) },
					{ name: "b", type: int4Type }
				],
				["k"],
				false
			),
			statedRelation(
				"R1",
				[
					{ name: "id", type: int4Type },
					{ name: "r", type: int4Type },
					{ name: "c", type: int4Type }
				],
				["id"],
				false
			)
		],
		[baseRoster]
	),
	containments: [containedIn("R1", "r", "R0", "k")]
}

/** A bound check on R0's b. */
const hazardExtras: Extras = {
	...noExtras,
	checks: [{ relation: 0, column: 2, lower: true }]
}

const hazardFacts: ValueFacts = {
	R0: [
		[
			{ kind: "int", value: 1n },
			{ kind: "handle", handle: "H0" },
			{ kind: "int", value: 2n }
		]
	],
	R1: [
		[
			{ kind: "int", value: 1n },
			{ kind: "int", value: 1n },
			{ kind: "int", value: 3n }
		]
	]
}

/** The relation, and a field of it, a version holds of an origin. */
const relationOfOrigin = (t: TracedSchema, origin: string): GenRelation =>
	Option.getOrThrowWith(
		Arr.findFirst(t.schema.relations, (r) => t.origins.relations.get(r.name) === origin),
		() => new Error(`the relation of origin ${origin}`)
	)

const fieldOfOrigin = (
	t: TracedSchema,
	origin: string,
	field: string
): { readonly relation: GenRelation; readonly field: string } => {
	const relation = relationOfOrigin(t, origin)
	const name = Arr.findFirst(
		relation.columns,
		(c) => t.origins.columns.get(`${relation.name}.${c.name}`) === `${origin}.${field}`
	)
	return {
		relation,
		field: Option.getOrThrowWith(name, () => new Error(`the field of origin ${origin}.${field}`))
			.name
	}
}

/** A field's type changed in place, by its current names. */
const retypedField = (
	t: TracedSchema,
	relation: string,
	field: string,
	type: ScalarType
): TracedSchema => ({
	...t,
	schema: {
		...t.schema,
		relations: Arr.map(t.schema.relations, (r) =>
			r.name === relation
				? { ...r, columns: Arr.map(r.columns, (c) => (c.name === field ? { ...c, type } : c)) }
				: r
		)
	}
})

/** The roster K0, renamed to `to`, which every field of it follows. */
const rosterRenamedTo = (t: TracedSchema, to: string): TracedSchema => {
	const closed = defined(t.schema.closed[0], "the roster of the hazard base")
	const renamedTo = { ...closed, name: to }
	const roster = (type: GenRelation["columns"][number]["type"]) =>
		rosterOf(type)?.closed === closed.name ? closedIdType(renamedTo) : type
	return {
		...t,
		schema: {
			...t.schema,
			closed: [renamedTo, ...t.schema.closed.slice(1)],
			relations: Arr.map(t.schema.relations, (r) => ({
				...r,
				columns: Arr.map(r.columns, (c) => ({ ...c, type: roster(c.type) }))
			}))
		}
	}
}

/** What one legal intent does to a version and its extras; `fresh` is a name no other intent of the path gives. */
const applyIntent = (
	v: { readonly t: TracedSchema; readonly extras: Extras },
	intent: LegalIntent,
	fresh: {
		readonly relation: string
		readonly field: string
		readonly roster: string
		readonly handle: string
	}
): { readonly t: TracedSchema; readonly extras: Extras } => {
	const { t, extras } = v
	const step = (next: TracedSchema) => ({ t: next, extras })
	switch (intent.kind) {
		case "renameReferenced":
			return step(renameRelation(t, relationOfOrigin(t, "R0"), fresh.relation))
		case "renameReferencing":
			return step(renameRelation(t, relationOfOrigin(t, "R1"), fresh.relation))
		case "swapRelations":
			return step(
				renameNames(
					t,
					swap(relationOfOrigin(t, "R0").name, relationOfOrigin(t, "R1").name),
					undefined
				)
			)
		case "chainRelations": {
			const was = relationOfOrigin(t, "R1").name
			const away = renameRelation(t, relationOfOrigin(t, "R1"), fresh.relation)
			return step(renameRelation(away, relationOfOrigin(away, "R0"), was))
		}
		case "renameKeyField": {
			const k = fieldOfOrigin(t, "R0", "k")
			return step(renameField(t, k.relation, k.field, fresh.field))
		}
		case "swapFields": {
			const r = fieldOfOrigin(t, "R1", "r")
			const c = fieldOfOrigin(t, "R1", "c")
			return step(
				renameNames(t, (name) => name, {
					relation: r.relation.name,
					rename: swap(r.field, c.field)
				})
			)
		}
		case "retypeKey": {
			const k = fieldOfOrigin(t, "R0", "k")
			const r = fieldOfOrigin(t, "R1", "r")
			return step(
				retypedField(
					retypedField(t, k.relation.name, k.field, int8Type),
					r.relation.name,
					r.field,
					int8Type
				)
			)
		}
		case "renameRetyped": {
			const c = fieldOfOrigin(t, "R1", "c")
			const renamedC = renameField(t, c.relation, c.field, fresh.field)
			return step(retypedField(renamedC, c.relation.name, fresh.field, int8Type))
		}
		case "relationAndField": {
			const c = fieldOfOrigin(t, "R1", "c")
			const renamedC = renameField(t, c.relation, c.field, fresh.field)
			return step(renameRelation(renamedC, relationOfOrigin(renamedC, "R1"), fresh.relation))
		}
		case "renameRoster":
			return step(rosterRenamedTo(t, fresh.roster))
		case "removeLastHandle":
			return step(lastHandleRemoved(t, 0))
		case "retypeRosterField": {
			const a = fieldOfOrigin(t, "R0", "a")
			return step(retypedField(t, a.relation.name, a.field, int4Type))
		}
		case "hop": {
			const was = defined(t.schema.closed[0], "the roster of the hazard base").name
			const away = rosterRenamedTo(t, fresh.roster)
			return step(renameRelation(away, relationOfOrigin(away, "R1"), was))
		}
		case "retypedOffRebuilt": {
			const shortened = lastHandleRemoved(t, 0)
			const a = fieldOfOrigin(shortened, "R0", "a")
			const renamedA = renameField(shortened, a.relation, a.field, fresh.field)
			return step(retypedField(renamedA, a.relation.name, fresh.field, int4Type))
		}
		case "relationRetypedOffRebuilt": {
			const shortened = lastHandleRemoved(t, 0)
			const a = fieldOfOrigin(shortened, "R0", "a")
			const retypedA = retypedField(shortened, a.relation.name, a.field, int4Type)
			return step(renameRelation(retypedA, relationOfOrigin(retypedA, "R0"), fresh.relation))
		}
	}
}

/** The intents of one step applied in order, each given fresh names by its step's prefix and its position, a
 * relation's sorting against the base's as `fresh` says. */
const applyIntents = (
	v: { readonly t: TracedSchema; readonly extras: Extras },
	intents: ReadonlyArray<LegalIntent>,
	prefix: string,
	fresh: FreshRelations
): { readonly t: TracedSchema; readonly extras: Extras } =>
	Arr.reduce(intents, v, (at, intent, n) =>
		applyIntent(at, intent, {
			relation: `${relationLead[fresh]}${Str.toUpperCase(prefix)}${n}`,
			field: `${prefix}${n}`,
			roster: `${Str.toUpperCase(prefix)}${n}K`,
			handle: `${Str.toUpperCase(prefix)}${n}`
		})
	)

/** The rename kind of the shared features (RenamedPath renames) closest to an intent. */
const intentRenameKinds: { readonly [K in LegalIntentKind]: ReadonlyArray<RenameKind> } = {
	renameReferenced: ["relation"],
	renameReferencing: ["relation"],
	swapRelations: ["swapRelations"],
	chainRelations: ["relation"],
	renameKeyField: ["column"],
	swapFields: ["swapColumns"],
	retypeKey: [],
	renameRetyped: ["retyped"],
	relationAndField: ["relation", "column"],
	renameRoster: ["closed"],
	removeLastHandle: ["removeHandle"],
	retypeRosterField: [],
	hop: ["hop"],
	retypedOffRebuilt: ["retyped", "removeHandle"],
	relationRetypedOffRebuilt: ["relationRetyped", "removeHandle"]
}

const renameKindsOf = (intents: ReadonlyArray<LegalIntent>): ReadonlyArray<RenameKind> =>
	Arr.flatMap(intents, (i) => intentRenameKinds[i.kind])

/** A legal path of intents resolved: its stated path, and the intents it made. */
const legalIntentPath = (
	sketch: IntentSketch & { readonly kind: "legal" }
): { readonly path: StatedRenamedPath; readonly intents: ReadonlyArray<LegalIntent> } => {
	const a: TracedSchema = { schema: hazardBase, origins: ownOrigins(hazardBase) }
	const extrasA = hazardExtras
	const b = applyIntents({ t: a, extras: extrasA }, sketch.toB, "q", sketch.freshRelations)
	const dropped = fieldOfOrigin(b.t, "R1", "c")
	/** takeDropped: B drops R1's c, whose statistics and origin go with it, and C renames R1's r to c. */
	const bDropped = sketch.takeDropped
		? {
				t: {
					schema: {
						...b.t.schema,
						relations: Arr.map(b.t.schema.relations, (r) =>
							b.t.origins.relations.get(r.name) === "R1"
								? {
										...r,
										columns: Arr.filter(
											r.columns,
											(c) => b.t.origins.columns.get(`${r.name}.${c.name}`) !== "R1.c"
										)
									}
								: r
						)
					},
					origins: {
						relations: b.t.origins.relations,
						columns: new Map(
							Arr.filter([...b.t.origins.columns], ([, origin]) => origin !== "R1.c")
						)
					}
				},
				extras: b.extras
			}
		: b
	const c = applyIntents(bDropped, sketch.toC, "p", sketch.freshRelations)
	const r = fieldOfOrigin(c.t, "R1", "r")
	const cTaken = sketch.takeDropped
		? { ...c, t: renameField(c.t, r.relation, r.field, dropped.field) }
		: c
	return {
		path: plantedRenameWith(
			{ a: hazardBase, b: bDropped.t.schema, c: cTaken.t.schema },
			{ a: extrasA, b: bDropped.extras, c: cTaken.extras },
			hazardFacts,
			{ a: a.origins, b: bDropped.t.origins, c: cTaken.t.origins },
			sketch.choose,
			{ toB: renameKindsOf(sketch.toB), toC: renameKindsOf(sketch.toC) }
		),
		intents: [...sketch.toB, ...sketch.toC]
	}
}

/** A legal path of intents as a renamed path. */
export const resolveLegalIntents = (
	sketch: IntentSketch & { readonly kind: "legal" }
): RenamedPath => statedRenamed(legalIntentPath(sketch).path)

/** The origins of R0's a and b and R1's b, each its own. */
const fieldsOfR0R1 = statedOrigins(
	[
		["R0", "R0"],
		["R1", "R1"]
	],
	[
		["R0.a", "R0.a"],
		["R0.b", "R0.b"],
		["R1.b", "R1.b"]
	]
)

/** R0 keyed by a, mutable, under the name `name`, its fields `fields`. */
const mutableR0 = (name: string, fields: ReadonlyArray<string>): GenRelation =>
	statedRelation(
		name,
		Arr.map(fields, (f) => ({ name: f, type: int4Type })),
		["a"],
		true
	)

/** R1 keyed by a, which R0's key, under `r0`, contains. */
const containedR1 = (r0: GenRelation): GenSchema => ({
	...statedSchema([r0, ints("R1", ["a"], ["a"])], []),
	containments: [containedIn("R1", "a", r0.name, "a")]
})

/**
 * B aliases R0 as R0_, a name converting to R0's own table, which it keeps, so B names R0's key anew, and adds R0_ a
 * field; C names it R0 again beside another. R1 is contained in R0's key, and B's Structure checks the containment, a
 * data step reading R0_ through the target's key: built under a temporary and attached under its name in Publish, the
 * key stood only after the check, an internal compiler error of the draft (TC18's rotating case 171, seed 0xe4c6cd46).
 */
const aliasedKeyUnderDataStep: StatedRenamedPath = plantedRename(
	{
		a: containedR1(mutableR0("R0", ["a"])),
		b: containedR1(mutableR0("R0_", ["a", "b"])),
		c: containedR1(mutableR0("R0", ["a", "b", "c"]))
	},
	{ R0: [one(1n), one(2n)], R1: [one(1n)] },
	{
		a: statedOrigins(
			[
				["R0", "R0"],
				["R1", "R1"]
			],
			[
				["R0.a", "R0.a"],
				["R1.a", "R1.a"]
			]
		),
		b: statedOrigins(
			[
				["R0_", "R0"],
				["R1", "R1"]
			],
			[
				["R0_.a", "R0.a"],
				["R0_.b", "R0.b"],
				["R1.a", "R1.a"]
			]
		),
		c: statedOrigins(
			[
				["R0", "R0"],
				["R1", "R1"]
			],
			[
				["R0.a", "R0.a"],
				["R0.b", "R0.b"],
				["R0.c", "R0.c"],
				["R1.a", "R1.a"]
			]
		)
	},
	false,
	{ toB: ["alias"], toC: [] }
)

/** R0 over a and b, keyed by `key`, mutable; R1 keyed by b, which R0's b contains in `contained`. */
const movedKeySchema = (key: string, contained: boolean): GenSchema => ({
	...statedSchema(
		[
			statedRelation(
				"R0",
				[
					{ name: "a", type: int4Type },
					{ name: "b", type: int4Type }
				],
				[key],
				true
			),
			ints("R1", ["b"], ["b"])
		],
		[]
	),
	containments: contained ? [containedIn("R1", "b", "R0", "b")] : []
})

/**
 * B moves R0's primary key from a to b, which it redefines under its own name (a relation's primary key is named by
 * its relation alone), so the draft builds it under a temporary and swaps it in at Publish; and B contains R1 in R0's
 * b, whose check reads R0 at b before the swap, while the key's name still names its previous index over a. A read
 * through that name read the old definition under the target's; the step reads R0 whole (render/advise.ts stepReads).
 */
const movedKeyUnderDataStep: StatedRenamedPath = plantedRename(
	{ a: movedKeySchema("a", false), b: movedKeySchema("b", true), c: movedKeySchema("b", true) },
	{ R0: [two(1n, 10n), two(2n, 20n)], R1: [one(10n)] },
	{
		a: fieldsOfR0R1,
		b: fieldsOfR0R1,
		c: fieldsOfR0R1
	},
	false,
	{ toB: [], toC: [] }
)

/** The stated path of a primary key moved under its own name beneath a data step that reads its new fields. */
export const movedKeyDrawGen: Gen<RenamedDraw> = constant({
	kind: "stated",
	path: movedKeyUnderDataStep
})

/** The origins of each field of `fields`, by relation, each its own. */
const ownFields = (fields: Readonly<Record<string, ReadonlyArray<string>>>): Origins =>
	statedOrigins(
		Arr.map(Rec.keys(fields), (r) => [r, r] as const),
		Arr.flatMap(Rec.toEntries(fields), ([r, fs]) =>
			Arr.map(fs, (f) => [`${r}.${f}`, `${r}.${f}`] as const)
		)
	)

/** The extras of a version holding the judged pair alone. */
const judgedExtras: Extras = { ...noExtras, judged: { kind: "present" } }

/**
 * A walk whose every version holds the judged pair (judgedOf), empty, beside R0, keyed by a and holding the row 1, and
 * whose migrations add a relation, R1, alone, which drafts no marker and no loss: the walk a data step breaking a
 * deferred law is applied at (judgedContainmentBreak), and an unreviewed folder whose texts are its reviewed ones.
 */
export const judgedContainmentDraw: RenamedDraw = {
	kind: "stated",
	path: plantedRenameWith(
		{
			a: statedSchema([ints("R0", ["a"], ["a"])], []),
			b: statedSchema([ints("R0", ["a"], ["a"]), ints("R1", ["a"], ["a"])], []),
			c: statedSchema([ints("R0", ["a"], ["a"]), ints("R1", ["a"], ["a"])], [])
		},
		{ a: judgedExtras, b: judgedExtras, c: judgedExtras },
		{ R0: [one(1n)] },
		{
			a: ownFields({ R0: ["a"] }),
			b: ownFields({ R0: ["a"], R1: ["a"] }),
			c: ownFields({ R0: ["a"], R1: ["a"] })
		},
		false,
		{ toB: [], toC: [] }
	)
}

/** The row of the judged pair's JudgedSource that breaks its containment, by its fields: JudgedTarget holds none. */
export const judgedContainmentBreak = {
	relation: judgedRelations.source,
	values: { id: "1", b: "1" }
} as const

/**
 * A walk whose migration adds R0 a field b, R0 keyed by a and holding the row 1: a field every stored row needs a value
 * of, which the draft leaves to the reviewer under a placeholder marker.
 */
export const fieldAddedDraw: RenamedDraw = {
	kind: "stated",
	path: plantedRename(
		{
			a: statedSchema([ints("R0", ["a"], ["a"])], []),
			b: statedSchema([ints("R0", ["a", "b"], ["a"])], []),
			c: statedSchema([ints("R0", ["a", "b"], ["a"])], [])
		},
		{ R0: [one(1n)] },
		{
			a: ownFields({ R0: ["a"] }),
			b: ownFields({ R0: ["a", "b"] }),
			c: ownFields({ R0: ["a", "b"] })
		},
		false,
		{ toB: [], toC: [] }
	)
}

/** R0 over a and b, keyed by a, closed, with the candidate keys `keys`. */
const keyedR0 = (keys: ReadonlyArray<ReadonlyArray<string>>): GenSchema =>
	statedSchema(
		[
			{
				...ints("R0", ["a", "b"], ["a"]),
				keys: Arr.map(keys, (key) => Arr.map(key, (f) => statedFieldName(f)))
			}
		],
		[]
	)

/**
 * A walk whose migration makes R0's b, over the rows (1, 1) and (2, 2), a candidate key: an index its draft builds
 * concurrently, in a file running outside a transaction.
 */
export const keyAddedDraw: RenamedDraw = {
	kind: "stated",
	path: plantedRename(
		{ a: keyedR0([]), b: keyedR0([["b"]]), c: keyedR0([["b"]]) },
		{ R0: [two(1n, 1n), two(2n, 2n)] },
		{
			a: ownFields({ R0: ["a", "b"] }),
			b: ownFields({ R0: ["a", "b"] }),
			c: ownFields({ R0: ["a", "b"] })
		},
		false,
		{ toB: [], toC: [] }
	)
}

/** R0 keyed by a, and R1 keyed by a, whose field b R0's key contains where `contained`: a containment PostgreSQL checks
 * as a foreign key from R1's b, which no key of R1 leads, so its draft builds an index over b that no constraint backs. */
const containedFieldSchema = (contained: boolean): GenSchema => ({
	...statedSchema([ints("R0", ["a"], ["a"]), ints("R1", ["a", "b"], ["a"])], []),
	containments: contained ? [containedIn("R1", "b", "R0", "a")] : []
})

/**
 * A walk whose migration contains R1's b in R0's key (containedFieldSchema), R0 holding the row 1 and R1 the row (1, 1):
 * from then on it holds an index no constraint backs, which a reviewer's hand edit may rebuild under its name.
 */
export const containedFieldDraw: RenamedDraw = {
	kind: "stated",
	path: plantedRename(
		{
			a: containedFieldSchema(false),
			b: containedFieldSchema(true),
			c: containedFieldSchema(true)
		},
		{ R0: [one(1n)], R1: [two(1n, 1n)] },
		{
			a: ownFields({ R0: ["a"], R1: ["a", "b"] }),
			b: ownFields({ R0: ["a"], R1: ["a", "b"] }),
			c: ownFields({ R0: ["a"], R1: ["a", "b"] })
		},
		false,
		{ toB: [], toC: [] }
	)
}

/** Each successor of a path beside its predecessor. */
const transitionsOf = (
	p: RenamedPath
): ReadonlyArray<readonly [before: TracedVersion, after: Successor]> =>
	Arr.zip(versionsOf(p), p.successors)

/** The relation of `before` that `after`'s relation `name` continues: the one of its origin. */
const continued = (
	before: TracedVersion,
	after: TracedVersion,
	name: string
): Option.Option<GenRelation> => {
	const origin = after.origins.relations.get(name) ?? name
	return Arr.findFirst(
		before.version.schema.relations,
		(x) => (before.origins.relations.get(x.name) ?? x.name) === origin
	)
}

/** Whether a successor of a path moves a relation's primary key to other fields under its own name, the relation
 * kept. */
export const movesAKey = (p: RenamedPath): boolean =>
	Arr.some(transitionsOf(p), ([before, after]) =>
		Arr.some(after.version.schema.relations, (r) =>
			Option.exists(
				continued(before, after, r.name),
				(was) =>
					converted(was.name) === converted(r.name) &&
					Arr.join(was.primaryKey, "\u0000") !== Arr.join(r.primaryKey, "\u0000")
			)
		)
	)

/** The stated path of an aliased relation's key read by a data step of the migration that names it anew. */
export const aliasedKeyDrawGen: Gen<RenamedDraw> = constant({
	kind: "stated",
	path: aliasedKeyUnderDataStep
})

/** Whether a path's B names a relation anew under a name converting to its own table, which it keeps. */
export const aliasesOntoItsTable = (p: RenamedPath): boolean =>
	Arr.some(transitionsOf(p), ([before, after]) =>
		Arr.some(after.version.schema.relations, (r) =>
			Option.exists(
				continued(before, after, r.name),
				(was) => was.name !== r.name && converted(was.name) === converted(r.name)
			)
		)
	)

/**
 * The renamed paths the generated paths found once, each stated by value (StatedRenamedPath): the findings a suite's
 * space draws through statedRenamedDrawGen, so each is a case the space makes and a kept case's token names it.
 */
const statedRenamedPaths = [
	referencedRenamedFirst,
	keyCarriedOverRetyped,
	keyRenamedOntoPrimary,
	keyPromotedBesideChangedReference,
	renamedWithRetype,
	statisticsOverRetyped,
	statisticsOfRenamedRelation,
	payloadRostersRenamed,
	aliasedKeyUnderDataStep,
	movedKeyUnderDataStep
] as const

/** A finding of the generated renamed paths, drawn as its stated path: the arm a suite draws its kept findings by. */
export const statedRenamedDrawGen: Gen<RenamedDraw> = (source) => ({
	kind: "stated",
	path: source.draw(element(statedRenamedPaths))
})
