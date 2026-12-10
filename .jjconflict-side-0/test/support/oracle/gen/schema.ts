import { appendAll } from "@bjornpagen/grizzle-text/base/array"
import {
	array,
	boolean,
	constant,
	element,
	type Gen,
	int,
	oneOf,
	weighted
} from "@bjornpagen/testing/gen"
import { exact, set } from "@bjornpagen/testing/oracle"
import { fullSwarm, keep, type Swarm, weightOf } from "@bjornpagen/testing/swarm"
import { Array as Arr, Option, Record as Rec } from "effect"
import { containmentDependencies } from "#compiler/analysis/derived/drawn.ts"
import { type FieldName, statedFieldName } from "#compiler/core/field-name.ts"
import { type DeclaredName, nameFaultText, parseDeclaredName } from "#compiler/core/identity.ts"
import type { RosterCodes } from "#compiler/ir/cells.ts"
import { type Codebook, rosterCodec, noHistory } from "#compiler/ir/codes.ts"
import { declaredNaming, type FieldDesc } from "#compiler/ir/desc.ts"
import type { TypedLiteral } from "#compiler/ir/expr.ts"
import type { ContainedDependency } from "#compiler/ir/keys.ts"
import type { Heading, KeySet } from "#compiler/ir/rel.ts"
import { type ScalarType, sameScalarType, typeLabel } from "#compiler/ir/scalar.ts"
import {
	codesOf,
	liveOf,
	patternGen,
	type RosterState,
	sizeOf
} from "#test/support/closed/generate.ts"
import {
	closedRelation,
	contained,
	key as keyOf,
	on,
	parsedHandle,
	relation,
	type AuthoredRelationDesc as RelationDesc,
	type SchemaDesc,
	type AuthoredStatementDesc as StatementDesc
} from "#test/support/fixtures/ir/desc.ts"
import { openedDescsOf } from "#test/support/open.ts"
import {
	allTypeSpecs,
	baseTypeSpecs,
	fieldDescOf,
	int4Type,
	keyFieldType,
	resolveValue,
	type Spelling,
	scalarOfSpec,
	typedLiteralDesc,
	type ValueSketch
} from "#test/support/oracle/gen/domain.ts"
import { cyclicAt, elementAt, nonEmptyList } from "#test/support/oracle/pick.ts"

/**
 * The features a case's data swarm turns on, off or thins: closed rosters, candidate keys, containments,
 * mutable relations, pure sets, composite primary keys, and how many facts each relation holds (facts.ts).
 */
export const dataFeatures = [
	"closed",
	"candidateKeys",
	"containments",
	"mutable",
	"pureSets",
	"compositeKeys",
	"rows"
] as const

export type DataFeature = (typeof dataFeatures)[number]

/** The data swarm that turns every feature on at full weight: a resolution without swarm testing. */
export const fullDataSwarm: Swarm<DataFeature> = fullSwarm(dataFeatures)

interface GenColumn {
	readonly name: FieldName
	readonly type: ScalarType
}

export interface GenRelation {
	readonly name: string
	readonly columns: ReadonlyArray<GenColumn>
	readonly primaryKey: KeySet
	/** Candidate keys beyond the primary key, each lowered to UNIQUE. */
	readonly keys: ReadonlyArray<KeySet>
	readonly mutable: boolean
}

/** A closed relation of integer `columns`, each int4, keyed by `key` alone: what a constructed query case reads. */
export const integers = (
	name: string,
	columns: ReadonlyArray<string>,
	key: ReadonlyArray<string>
): GenRelation => ({
	name,
	columns: Arr.map(columns, (c) => ({ name: statedFieldName(c), type: int4Type })),
	primaryKey: Arr.map(key, statedFieldName),
	keys: [],
	mutable: false
})

/**
 * A roster: its live handles in declared order, which is their codes' order, and its codes in the installation, holes
 * included, so a handle's code need not be its position. A query reads it as a Closed node: `rows` are
 * [handle, ...payload], one per live handle, the payload a query-local VALUES column the schema does not declare.
 */
export interface GenClosed {
	readonly name: string
	readonly handles: Arr.NonEmptyReadonlyArray<string>
	readonly codes: RosterCodes
	readonly payload: ReadonlyArray<GenColumn>
	readonly rows: ReadonlyArray<ReadonlyArray<TypedLiteral>>
}

/** contained(from, to): a native FK from some fields of `from` into the primary key of `to`, an earlier relation. */
export interface GenContainment {
	readonly from: { readonly relation: string; readonly fields: ReadonlyArray<FieldName> }
	readonly to: { readonly relation: string; readonly fields: ReadonlyArray<FieldName> }
}

/**
 * Generated schemas.
 *
 * A generated schema has one to four stored relations and up to two closed rosters. Every relation declares its
 * primary key, which a pure set makes its whole heading, and up to two candidate keys; nothing else
 * implies uniqueness. Every key is representable: a numeric key field is declared numeric(5,2),
 * and generated text is bounded (domain.ts). A relation may hold a closedId field of a roster and one containment of some of its
 * fields into an earlier relation's primary key, so the containment graph is acyclic and the fact generator can fill
 * referenced relations first. Some relations are declared mutable; immutable is the pinned default.
 *
 * The columns draw their types from a small per-case palette, so different relations share field types and the
 * query generator finds joins, unions and correlations often.
 *
 * The schema is generated as a sketch of plain numbers, every choice reduced modulo what is available, and resolved
 * under the case's data swarm, which draws its thinning decisions from the case's tape: any sketch is a valid schema,
 * and shrinking a number toward zero keeps it valid.
 */
export interface GenSchema {
	readonly name: string
	/** In declaration order; a containment's target precedes its source. */
	readonly relations: ReadonlyArray<GenRelation>
	readonly closed: ReadonlyArray<GenClosed>
	readonly containments: ReadonlyArray<GenContainment>
}

export const schemaName = "Oracle"

/** A generated roster's name, as the naming door parses it; one it refuses is a defect of the generator. */
const rosterName = (name: string): DeclaredName => {
	const parsed = parseDeclaredName(name)
	if (!parsed.ok) {
		throw new Error(`the generated roster name ${name}: ${nameFaultText(parsed.error)}`)
	}
	return parsed.value
}

/** The installation's codes of a generated schema's rosters: what its real installation and its codecs read. */
export const schemaCodes = (schema: Pick<GenSchema, "closed">): Codebook => ({
	rosters: new Map(
		Arr.map(schema.closed, (c) => {
			const name = rosterName(c.name)
			return [name, rosterCodec(name, c.codes)] as const
		})
	),
	...noHistory
})

const columnIndex = (relation: GenRelation, name: FieldName): number => {
	const i = Arr.findFirstIndex(relation.columns, (c) => c.name === name)
	if (Option.isNone(i)) {
		throw new Error(`${relation.name} has no column ${name}`)
	}
	return i.value
}

export const keyIndices = (relation: GenRelation, key: KeySet): ReadonlyArray<number> =>
	Arr.map(key, (name) => columnIndex(relation, name))

export const isPureSet = (relation: GenRelation): boolean =>
	relation.primaryKey.length === relation.columns.length

/** The primary key first, then the candidate keys. */
export const allKeys = (relation: GenRelation): ReadonlyArray<KeySet> => [
	relation.primaryKey,
	...relation.keys
]

/** A stored relation's heading: every column under its field's name, at its type. */
export const relationHeading = (relation: GenRelation): Heading =>
	Arr.map(relation.columns, (c) => ({ name: c.name, type: c.type }))

/** Whether a type is a range, which only a range key keeps in a key. */
const isRangeType = (type: ScalarType): boolean =>
	type.carrier === "range4" || type.carrier === "range8"

/** Whether a type is a vector, which btree_gist has no operator class for, so no range key holds one beside its range. */
const isVectorType = (type: ScalarType): boolean => type.carrier === "vector"

export const closedIdType = (closed: Pick<GenClosed, "name" | "handles">): ScalarType =>
	scalarOfSpec({ carrier: "code", roster: { closed: closed.name, handles: closed.handles } })

/** A closed relation's heading: the handle column `id`, typed by its roster, then the payload. */
export const closedHeading = (closed: GenClosed): Heading => [
	{ name: statedFieldName("id"), type: closedIdType(closed) },
	...Arr.map(closed.payload, (c) => ({ name: c.name, type: c.type }))
]

export const relationNamed = (schema: GenSchema, name: string): GenRelation => {
	const r = Arr.findFirst(schema.relations, (rel) => rel.name === name)
	if (Option.isNone(r)) {
		throw new Error(`no relation ${name}`)
	}
	return r.value
}

/**
 * The closed relation declaring a roster's payload of a pattern or a domain, `<roster>Payload`, keyed by the roster's
 * handle, one row per live handle: a Closed node's payload is the query's own, and the installation holds a text domain
 * only for a pattern something it installs declares, and a declared domain only for a domain one does, as a closed
 * relation's field does (a uuid's payload is the tests' Id, a domain). A query delivers such a payload value through
 * min or max, or compares a parameter with it, both of which the delivery checks by a cast to its domain. None for a
 * roster with no such payload; every other payload type needs no declared domain.
 */
const payloadPatterns = (c: GenClosed): ReadonlyArray<RelationDesc> => {
	const patterned = Arr.flatMap(c.payload, (col, i) =>
		col.type.domain !== undefined || (col.type.carrier === "text" && col.type.text !== "wildcard")
			? [{ col, at: i + 1 }]
			: []
	)
	if (patterned.length === 0) {
		return []
	}
	return [
		closedRelation(
			`${c.name}Payload`,
			{
				id: { kind: "closedId", roster: c.name, only: undefined },
				...Rec.fromEntries(
					Arr.map(patterned, ({ col }) => [col.name, fieldDescOf(col.type)] as const)
				)
			},
			["id"],
			Arr.map(c.rows, (row) => ({
				id: typedLiteralDesc(elementAt(row, 0, "a closed row's handle"), closedIdType(c)),
				...Rec.fromEntries(
					Arr.map(
						patterned,
						({ col, at }) =>
							[
								col.name,
								typedLiteralDesc(elementAt(row, at, "a closed row's payload"), col.type)
							] as const
					)
				)
			}))
		)
	]
}

/**
 * The schema's Description: relation, closed, key, unit, mutable and contained, exactly what the
 * public constructors record for this schema, each mutable relation open, in the unit over its primary key's first field
 * (test/support/open.ts openedDescsOf), the unit named by that field's type's label. It is an admissible schema:
 * ownership (packages/engine/src/schema/own.ts) accepts it, every key representable. A roster declares its live
 * handles alone: its codes are the installation's (schemaCodes), and a Closed node's payload is the query's own.
 */
export const schemaDesc = (schema: GenSchema): SchemaDesc => {
	const closed: Array<RelationDesc> = Arr.flatMap(schema.closed, (c) => [
		{
			kind: "closed",
			name: c.name,
			naming: declaredNaming,
			handles: Arr.map(c.handles, parsedHandle),
			order: "ordered"
		},
		...payloadPatterns(c)
	])
	const relations: Array<RelationDesc> = Arr.map(schema.relations, (r) => {
		const fields: Record<string, FieldDesc> = {}
		for (const col of r.columns) {
			fields[col.name] = fieldDescOf(col.type)
		}
		return relation(r.name, fields, r.primaryKey)
	})
	const statements: Array<StatementDesc> = []
	for (const r of schema.relations) {
		for (const key of r.keys) {
			statements.push(keyOf(on(r.name, key)))
		}
	}
	appendAll(
		statements,
		openedDescsOf(
			Arr.flatMap(schema.relations, (r) =>
				r.mutable
					? [
							{
								name: r.name,
								fields: Rec.fromEntries(Arr.map(r.columns, (c) => [c.name, c.type] as const)),
								primaryKey: r.primaryKey
							}
						]
					: []
			),
			fieldDescOf,
			typeLabel
		)
	)
	for (const c of schema.containments) {
		statements.push(contained(on(c.from.relation, c.from.fields), on(c.to.relation, c.to.fields)))
	}
	return { name: schema.name, relations: [...closed, ...relations], statements, bases: [] }
}

/**
 * A roster's sketch: its hole pattern (closed/generate.ts patternGen), and each query-local payload column's type and
 * one value per code, so a live handle reads the value of its own code.
 */
interface ClosedSketch {
	readonly pattern: RosterState
	readonly payload: ReadonlyArray<{
		readonly type: number
		readonly values: ReadonlyArray<ValueSketch>
	}>
}

interface RelationSketch {
	/** One palette pick per column. */
	readonly columns: ReadonlyArray<number>
	readonly pkMask: number
	readonly pure: boolean
	readonly keyMasks: ReadonlyArray<number>
	readonly mutable: boolean
	/**
	 * A containment into relation (target mod index), when enabled and the field types line up. A `typed` containment
	 * lines them up: a target key field no column of the relation matches retypes the first unused column to it.
	 */
	readonly fk: { readonly enabled: boolean; readonly target: number; readonly typed: boolean }
	/** Whether the primary key is a range key, where the limits draw them and the relation holds a range field. */
	readonly rangeKey: boolean
}

export interface SchemaSketch {
	/** Picks into allTypeSpecs, the base specs first; the case's palette. */
	readonly palette: ReadonlyArray<number>
	readonly closed: ReadonlyArray<ClosedSketch>
	readonly relations: ReadonlyArray<RelationSketch>
}

export interface SchemaLimits {
	readonly minRelations: number
	readonly maxRelations: number
	readonly maxColumns: number
	readonly maxClosed: number
	/** The most palette entries a case draws its column types from (the closed rosters' enums are added to it). */
	readonly maxPalette: number
	/**
	 * Whether the palette draws the extended flavors too (domain.ts carrierDraws): domains over bigint and over refined
	 * text, and unbounded text with TOAST-sized values.
	 */
	readonly extended: boolean
	/**
	 * Whether half the palette picks draw wide payload, which a take may fetch by key after it has chosen its rows:
	 * unbounded text with TOAST-sized values, and vectors too unless only text is asked for; or none ("none").
	 */
	readonly wide: "none" | "text" | "textAndVectors"
	/**
	 * How the relations after the first declare a containment into an earlier one: half of them where the field types
	 * line up ("drawn"); three in four, retyping a column where the field types do not line up, so most multi-relation
	 * schemas have one for a query to read through ("often"); or never ("none").
	 */
	readonly containments: "drawn" | "often" | "none"
	/**
	 * Whether a relation's primary key may be a range key ("rangeKeys"): one range field kept as a range, the key's last
	 * field, beside at least one scalar field, whose facts never overlap per scalar value; a containment into it is a
	 * PERIOD foreign key. "scalar" keys every range field by its endpoint's type.
	 */
	readonly keys: "scalar" | "rangeKeys"
}

export const defaultSchemaLimits: SchemaLimits = {
	minRelations: 1,
	maxRelations: 4,
	maxColumns: 5,
	maxClosed: 2,
	maxPalette: 3,
	extended: false,
	wide: "none",
	containments: "drawn",
	keys: "scalar"
}

export const valueSketchGen: Gen<ValueSketch> = (source) => ({
	cls: source.draw(int(0, 15)),
	sp: source.draw(int(0, 3))
})

/** The name a roster's pattern is drawn under; resolution names it K<i>. */
const sketchedRoster = rosterName("K")

/**
 * A roster of one to four codes in every hole pattern, a live code at least: most patterns hold a hole, so a code is
 * often not its handle's declared position. Each payload column draws one value per code.
 */
const closedSketchGen: Gen<ClosedSketch> = (source) => {
	const pattern = source.draw(patternGen(sketchedRoster, source.draw(int(1, 4))))
	const codes = sizeOf(pattern)
	return {
		pattern,
		payload: source.draw(
			array(
				(payload) => ({
					type: payload.draw(int(0, baseTypeSpecs.length - 1)),
					values: payload.draw(array(valueSketchGen, { min: codes, max: codes }))
				}),
				{ min: 0, max: 2 }
			)
		)
	}
}

const fkSketchGen = (containments: SchemaLimits["containments"]): Gen<RelationSketch["fk"]> => {
	switch (containments) {
		case "drawn":
			return (source) => ({
				enabled: source.draw(boolean),
				target: source.draw(int(0, 3)),
				typed: false
			})
		case "often":
			return (source) => ({
				enabled: source.draw(
					weighted([
						[3, constant(true)],
						[1, constant(false)]
					])
				),
				target: source.draw(int(0, 3)),
				typed: true
			})
		case "none":
			return constant({ enabled: false, target: 0, typed: false })
	}
}

const relationSketchGen = (limits: SchemaLimits): Gen<RelationSketch> => {
	const fk = fkSketchGen(limits.containments)
	return (source) => ({
		columns: source.draw(array(int(0, 7), { min: 1, max: limits.maxColumns })),
		pkMask: source.draw(int(0, 31)),
		pure: source.draw(boolean),
		keyMasks: source.draw(array(int(0, 31), { min: 0, max: 2 })),
		mutable: source.draw(boolean),
		fk: source.draw(fk),
		rangeKey: limits.keys === "rangeKeys" ? source.draw(boolean) : false
	})
}

/** The palette picks of the wide payload types, into allTypeSpecs. */
const widePicks = (wide: "text" | "textAndVectors"): ReadonlyArray<number> =>
	Arr.flatMap(allTypeSpecs, (t, i) =>
		t.carrier === "longText" || (wide === "textAndVectors" && t.carrier === "vector") ? [i] : []
	)

const palettePickGen = (limits: SchemaLimits): Gen<number> => {
	const pick = int(0, (limits.extended ? allTypeSpecs.length : baseTypeSpecs.length) - 1)
	return limits.wide === "none"
		? pick
		: oneOf([pick, element(nonEmptyList(widePicks(limits.wide), "the wide picks"))])
}

export const schemaSketchGen = (limits: SchemaLimits): Gen<SchemaSketch> => {
	const palette = array(palettePickGen(limits), { min: 1, max: limits.maxPalette })
	const closed = array(closedSketchGen, { min: 0, max: limits.maxClosed })
	const relations = array(relationSketchGen(limits), {
		min: limits.minRelations,
		max: limits.maxRelations
	})
	return (source) => ({
		palette: source.draw(palette),
		closed: source.draw(closed),
		relations: source.draw(relations)
	})
}

const columnNames = ["a", "b", "c", "d", "e", "f", "g", "h"] as const

const maskColumns = (mask: number, width: number): ReadonlyArray<number> => {
	const out: Array<number> = []
	for (let i = 0; i < width; i++) {
		if (((mask >> i) & 1) === 1) {
			out.push(i)
		}
	}
	return out
}

/** Two keys are one key when they hold the same columns, in any order. */
const sameKey = (a: ReadonlyArray<FieldName>, b: ReadonlyArray<FieldName>): boolean =>
	Option.isNone(set(exact).diff(a, b))

/**
 * Resolves a sketch to a schema under the case's data swarm, drawing the swarm's thinning decisions from the case's
 * tape. The closed rosters come first, since the relations' palette includes their enums.
 *
 * A pick past the base types names an extended type; a sketch drawn without them never makes one.
 *
 * The range key's range field is no other key's.
 *
 * A candidate key that contains the primary key is implied by it; a repeated key is one key.
 */
export const resolveSchema =
	(sketch: SchemaSketch, spelling: Spelling, swarm: Swarm<DataFeature>): Gen<GenSchema> =>
	(source) => {
		const rosters = weightOf(swarm, "closed") > 0 ? sketch.closed : []
		const closed: Array<GenClosed> = Arr.map(rosters, (c, ci) => {
			const handles = liveOf(c.pattern)
			const codes = codesOf(c.pattern)
			const payload: Array<GenColumn> = Arr.map(c.payload, (p, pi) => ({
				name: statedFieldName(`p${pi}`),
				type: scalarOfSpec(elementAt(baseTypeSpecs, p.type, "the base type specs"))
			}))
			const rows = Arr.map(handles, (handle) => {
				const code = Arr.findFirstIndex(
					codes,
					(slot) => slot.kind === "live" && slot.handle === handle
				)
				return [
					{ kind: "handle", handle } satisfies TypedLiteral,
					...Arr.map(payload, (col, pi) => {
						const values = elementAt(c.payload, pi, "a closed sketch's payload").values
						return resolveValue(
							col.type,
							elementAt(values, Option.getOrThrow(code), "a payload's value of a live code"),
							spelling.edge
						)
					})
				]
			})
			return { name: `K${ci}`, handles, codes, payload, rows }
		})
		const palette: Array<ScalarType> = []
		const addType = (t: ScalarType) => {
			if (!Arr.some(palette, (p) => sameScalarType(p, t))) {
				palette.push(t)
			}
		}
		for (const pick of sketch.palette) {
			addType(scalarOfSpec(cyclicAt(allTypeSpecs, pick, "the type specs")))
		}
		for (const c of closed) {
			addType(closedIdType(c))
		}
		const relations: Array<GenRelation> = []
		const containments: Array<GenContainment> = []
		for (const [ri, rs] of sketch.relations.entries()) {
			const name = `R${ri}`
			const picked: ReadonlyArray<GenColumn> = Arr.map(rs.columns, (pick, ci) => ({
				name: statedFieldName(elementAt(columnNames, ci, "the column names")),
				type: cyclicAt(palette, pick, "the palette")
			}))
			const all = Arr.map(picked, (c) => c.name)
			const pkColumns =
				rs.pure && source.draw(keep(swarm, "pureSets"))
					? all
					: Arr.map(maskColumns(rs.pkMask, picked.length), (i) =>
							elementAt(all, i, "the picked columns")
						)
			const composite =
				pkColumns.length <= 1 ||
				all.length === pkColumns.length ||
				source.draw(keep(swarm, "compositeKeys"))
			const drawnKey =
				pkColumns.length === 0 || !composite
					? [elementAt(pkColumns.length === 0 ? all : pkColumns, 0, "the key columns")]
					: pkColumns
			/**
			 * A range key keeps the relation's first range field a range as its last field, beside the drawn key's other
			 * fields but its vectors, or the first other field no vector when the drawn key has none; a relation with no
			 * such field has no range key.
			 */
			const rangeField = rs.rangeKey
				? Option.map(
						Arr.findFirst(picked, (c) => isRangeType(c.type)),
						(c) => c.name
					)
				: Option.none()
			const gistScalars = Arr.filter(
				picked,
				(c) => !Option.contains(rangeField, c.name) && !isVectorType(c.type)
			)
			const rangeScalars = Arr.filter(drawnKey, (f) => Arr.some(gistScalars, (c) => c.name === f))
			const scalars =
				rangeScalars.length > 0 ? rangeScalars : Arr.map(gistScalars, (c) => c.name).slice(0, 1)
			const range = scalars.length > 0 ? rangeField : Option.none()
			const primaryKey = Option.match(range, {
				onNone: () => drawnKey,
				onSome: (field) => [...scalars, field]
			})
			const keys: Array<KeySet> = []
			for (const mask of weightOf(swarm, "candidateKeys") > 0 ? rs.keyMasks : []) {
				const key = Arr.map(maskColumns(mask, picked.length), (i) =>
					elementAt(all, i, "the picked columns")
				)
				if (key.length === 0) {
					continue
				}
				if (Option.exists(range, (field) => key.includes(field))) {
					continue
				}
				if (Arr.every(primaryKey, (c) => key.includes(c))) {
					continue
				}
				if (Arr.some(keys, (k) => sameKey(k, key))) {
					continue
				}
				keys.push(key)
			}
			/** Every key passes the representability check: a key field takes its representable type. */
			const keyed = new Set([...primaryKey, ...keys.flat()])
			let columns: ReadonlyArray<GenColumn> = Arr.map(picked, (c) =>
				keyed.has(c.name)
					? {
							name: c.name,
							type: keyFieldType(c.type, Option.contains(range, c.name) ? "range" : "scalar")
						}
					: c
			)
			const mutable = rs.mutable && source.draw(keep(swarm, "mutable"))
			/**
			 * The columns matched to `target`'s primary key fields in order, each retyped to its field's type where needed;
			 * the matching stops at the first field no column matches.
			 */
			const matchedFields = (target: GenRelation): ReadonlyArray<FieldName> => {
				const used = new Set<FieldName>()
				const fields: Array<FieldName> = []
				for (const pkName of target.primaryKey) {
					const pkType = Option.getOrThrowWith(
						Arr.findFirst(target.columns, (c) => c.name === pkName),
						() => new Error(`${target.name} has no primary key column ${pkName}`)
					).type
					/**
					 * A target key field is of a key field's type, so a column retyped to it stays representable in a key. A
					 * range key's range field pairs with a range field outside the relation's keys, retyped to it where none
					 * matches: the containment is a PERIOD foreign key.
					 */
					const period = isRangeType(pkType)
					const free = (c: GenColumn) => !used.has(c.name) && !(period && keyed.has(c.name))
					const match = Option.orElse(
						Arr.findFirst(columns, (c) => free(c) && sameScalarType(c.type, pkType)),
						() => (rs.fk.typed || period ? Arr.findFirst(columns, free) : Option.none())
					)
					if (Option.isNone(match)) {
						return fields
					}
					const matched = match.value
					columns = Arr.map(columns, (c) =>
						c.name === matched.name && !sameScalarType(matched.type, pkType)
							? { name: c.name, type: pkType }
							: c
					)
					used.add(matched.name)
					fields.push(matched.name)
				}
				return fields
			}
			if (rs.fk.enabled && ri > 0 && source.draw(keep(swarm, "containments"))) {
				const target = elementAt(relations, rs.fk.target % ri, "the earlier relations")
				const fields = matchedFields(target)
				if (fields.length === target.primaryKey.length) {
					containments.push({
						from: { relation: name, fields },
						to: { relation: target.name, fields: [...target.primaryKey] }
					})
				}
			}
			relations.push({ name, columns, primaryKey, keys, mutable })
		}
		return { name: schemaName, relations, closed, containments }
	}

/**
 * Whether a containment is a range coverage, a PERIOD foreign key: its target's key ends in a range field (a range key),
 * so each source fact's range is covered by the union of the ranges of the target facts of its scalar fields, and need
 * equal none of them.
 */
export const rangeCoverage = (schema: GenSchema, containment: GenContainment): boolean => {
	const target = relationNamed(schema, containment.to.relation)
	const last = containment.to.fields[containment.to.fields.length - 1]
	return Arr.some(target.columns, (c) => c.name === last && isRangeType(c.type))
}

/** The containment out of a relation, when it has one. */
export const containmentFrom = (
	schema: GenSchema,
	relation: string
): Option.Option<GenContainment> =>
	Arr.findFirst(schema.containments, (c) => c.from.relation === relation)

/**
 * The dependencies a generated relation's containments give it, as the checker stamps them on its Base
 * (analysis/schema.ts, ir/law.ts RelationInfo `determined`): each containment from it onto a relation of the schema,
 * paired field by field, gives what its pairs give over each of the target's declared keys, its primary key first
 * (analysis/derived/drawn.ts containmentDependencies).
 */
export const genDetermined = (
	schema: GenSchema,
	relation: GenRelation
): ReadonlyArray<ContainedDependency> =>
	Arr.flatMap(schema.containments, (c) => {
		const target = Option.getOrUndefined(
			Arr.findFirst(schema.relations, (r) => r.name === c.to.relation)
		)
		return c.from.relation !== relation.name || target === undefined
			? []
			: containmentDependencies(
					target.name,
					Arr.flatMap(c.from.fields, (from, i) => {
						const to = c.to.fields[i]
						return to === undefined ? [] : [{ from, to }]
					}),
					[target.primaryKey, ...target.keys]
				)
	})
