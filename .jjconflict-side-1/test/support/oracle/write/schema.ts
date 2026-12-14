import { appendAll } from "@bjornpagen/grizzle-text/base/array"
import { mapNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { nonEmpty } from "@bjornpagen/testing/assert"
import { array, type Gen, int, map } from "@bjornpagen/testing/gen"
import { exact, set } from "@bjornpagen/testing/oracle"
import { keep, type Swarm, swarm as swarmOf, weightOf } from "@bjornpagen/testing/swarm"
import { Array as Arr, Option, Record as Rec } from "effect"
import { identifierOf } from "#compiler/core/identity.ts"
import type { ConstraintName, LawId } from "#compiler/core/ids.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { lawsOfConstraint } from "#compiler/ir/products.ts"
import { typeLabel } from "#compiler/ir/scalar.ts"
import { constraintLawMap } from "#compiler/laws/model/model.ts"
import { Logic } from "#compiler/public/compute.ts"
import {
	closed,
	contained as containment,
	key as keyStatement,
	login,
	on,
	pred,
	type Relation,
	role,
	type RowScalars,
	type Statement,
	schema,
	select,
	wholeEntriesOf,
	wholeWritesOf
} from "#compiler/public/schema.ts"
import { computeCore } from "#compiler/scalar/compute/builders.ts"
import { describedField } from "#compiler/schema/protocol.ts"
import { relationBuilder } from "#compiler/schema/relation.ts"
import { mutableBuilder, statementDescOf, unitBuilder } from "#compiler/schema/statements.ts"
import type { ObjectName } from "#compiler/sql/ast.ts"
import type { Predicate } from "#compiler/types/core/phantom.ts"
import type { FieldBase } from "#compiler/types/fields/field.ts"
import { foreignKeyColumns, installationNamesOf } from "#test/support/kernel/naming.ts"
import { containmentHold, type DischargeRelation, type Hold } from "#test/support/laws/model.ts"
import { nonEmptyArgumentsOf } from "#test/support/list.ts"
import { leadingHeadings } from "#test/support/open.ts"
import type { Fact, OracleRelation, OracleSchema } from "#test/support/oracle/addwins.ts"
import type { RealInstallPlan } from "#test/support/oracle/install/real.ts"
import { elementAt } from "#test/support/oracle/pick.ts"
import {
	fieldOf,
	referable,
	rosterHandles,
	rosterName,
	type TypeKind,
	typeInfo,
	typeKinds
} from "#test/support/oracle/write/domain.ts"
import { pickFrom, pickGen, pickIndex } from "#test/support/pick.ts"
import { selectorOf } from "#test/support/worlds/execute/build.ts"

interface WColumn {
	readonly name: string
	readonly kind: TypeKind
}

export interface WRelation {
	readonly name: string
	readonly columns: ReadonlyArray<WColumn>
	readonly primaryKey: ReadonlyArray<string>
	/** Candidate keys beyond the primary key. */
	readonly keys: ReadonlyArray<ReadonlyArray<string>>
	readonly mutable: boolean
}

/**
 * A term of a containment's source side: a field as itself, or `pred` of a natural field, its value less one, which
 * the side reads only where the field is above zero (public pred).
 */
interface WTerm {
	readonly kind: "field" | "pred"
	readonly field: string
}

/**
 * A containment of the terms `from.terms` into the primary key or a candidate key `to.fields` of an earlier relation of
 * the same group, term by field.
 */
export interface WContainment {
	readonly from: { readonly relation: string; readonly terms: NonEmptyReadonlyArray<WTerm> }
	readonly to: { readonly relation: string; readonly fields: ReadonlyArray<string> }
	/**
	 * Whether its source is selected by a computed condition every row meets (`computedOf`), `a <= a + 0` over its key
	 * field: the same law as the plain containment, which grizzle holds into a mutable target by its row probes at
	 * COMMIT as it holds the plain one (laws/model/plan.ts targetDischarge), and into a closed one by its foreign key
	 * over the selection's guarded column (`holdIn`).
	 */
	readonly computed: boolean
}

/** The fields a containment's source terms read, pred's among them, in term order. */
export const termFields = (c: WContainment): ReadonlyArray<string> =>
	Arr.map(c.from.terms, (t) => t.field)

/**
 * The fields a containment's source side states as themselves: what names its law among a relation's containments
 * (CheckedLaws `containment`), as the theory's law names its field terms.
 */
export const fieldTerms = (c: WContainment): ReadonlyArray<string> =>
	Arr.flatMap(c.from.terms, (t) => (t.kind === "field" ? [t.field] : []))

/**
 * The target tuple a source fact names, by the target's fields, each term's value at its field (`pred`'s less one); none
 * where a pred term's field is not above zero, a fact outside the side.
 */
export const containedOf = (c: WContainment, fact: Fact): Fact | undefined => {
	const named: Record<string, unknown> = {}
	for (const [i, t] of c.from.terms.entries()) {
		const value = fact[t.field]
		const to = elementAt(c.to.fields, i, "a containment's target fields")
		if (t.kind === "field") {
			named[to] = value
		} else if (typeof value === "bigint" && value > 0n) {
			named[to] = value - 1n
		} else {
			return undefined
		}
	}
	return named
}

/** The source values of a fact contained in the target fact `target`, by the source's fields: containedOf's inverse. */
export const sourceOf = (c: WContainment, target: Fact): Fact =>
	Rec.fromEntries(
		Arr.map(c.from.terms, (t, i) => {
			const value = target[elementAt(c.to.fields, i, "a containment's target fields")]
			return [t.field, t.kind === "field" ? value : bigintOf(value) + 1n] as const
		})
	)

/** A natural value of a fact, a bigint; any other is a defect of the oracle's facts. */
const bigintOf = (value: unknown): bigint => {
	if (typeof value !== "bigint") {
		throw new TypeError(`a natural value that is no bigint: ${String(value)}`)
	}
	return value
}

/**
 * A projected key, key(on(select(R, (r) => r[selector]), ...fields)): among the facts of `relation` whose
 * boolean field `selector` is true, at most one per value of `fields`.
 */
interface WProjectedKey {
	readonly relation: string
	readonly fields: ReadonlyArray<string>
	readonly selector: string
}

export interface WGroup {
	readonly index: number
	/**
	 * A group the sketch drew, or the planted group (plantedGroup), whose fixed relations a ChangeSet's planted arm
	 * writes (changeset.ts PlantedArm).
	 */
	readonly role: "drawn" | "planted"
	/** In declaration order: a containment's target precedes its source. */
	readonly relations: ReadonlyArray<WRelation>
	readonly containments: ReadonlyArray<WContainment>
	readonly projectedKeys: ReadonlyArray<WProjectedKey>
}

/**
 * Generated write schemas.
 *
 * A write run installs one generated schema of one to three independent groups of relations and opens it as one Db
 * (run.ts); each of its cases writes the relations of one group. A schema is drawn as a sketch of picks and a swarm
 * (@bjornpagen/testing/swarm), resolved by a generator that draws only the swarm's thinning, so a shrink of the case's
 * tape shrinks every part of a failing schema and every resolution is a valid schema. Each relation has:
 *
 * - one to four fields named a, b, c and d, so relations of the schema share field names with different types, and two
 *   programs then read back equal statement text over carriers of different column types (the carriers' naming must
 *   keep their result types apart);
 * - its declared primary key, led by its field a, which a pure set makes its whole heading, and at most one candidate
 *   key beyond it, led by a too, every key over keyable columns (domain.ts) and so representable;
 * - its place in the unit over a, `a_<a's type>` (test/support/open.ts leadingHeadings), open or closed alike: open,
 *   `mutable(R)` in that unit, which a ChangeSet may put and delete, or closed, the default, which a ChangeSet only
 *   inserts into (changeset.ts memberOps);
 * - at most one containment of some of its fields, a first, into the primary key, or a candidate key, of an earlier
 *   relation of its group, its a into the target's a. Into a pure set it is a foreign key immediate by the compiler's
 *   deferral rule, judged at every statement; into a target with a field outside the referenced key, which every
 *   candidate key's target has, it is judged at COMMIT, by a foreign key DEFERRABLE INITIALLY DEFERRED, or by the rule
 *   judge where both relations are immutable and the containment joins within one unit (laws/model/plan.ts
 *   containmentDischarge): the same law either way, refused at COMMIT under the name of whichever holds it;
 * - at most one projected key: of the facts whose boolean field is true, at most one per value of some fields, of the
 *   types of an earlier relation's primary key. It installs as a UNIQUE NULLS DISTINCT over its selected side's law
 *   columns, null where the field is not true, a native law immediate like every key.
 *
 * Every relation is keyed by its field a first, its owner, and a containment ties the source's a to its target's, so a
 * fact, the facts it names and every declared key and containment over them sit in one unit, the unit over a: a
 * ChangeSet under READ COMMITTED writes and checks each owner's facts and laws at the owner it binds (changeset.ts
 * WChangeSet), where keys led by any field under a unit of their own, and closed relations in none, left a member's
 * reads, a key's lookups and a containment's checks outside every unit.
 *
 * Beside the drawn groups a schema may hold the planted group (plantedGroup), of fixed relations whose ChangeSet arms
 * (changeset.ts PlantedArm) reach outcomes the drawn population meets too rarely to rely on.
 *
 * The writer is a full role writing every relation, so described members may read any relation of the schema.
 */
export interface WSchema {
	readonly groups: ReadonlyArray<WGroup>
}

export const columnOf = (relation: WRelation, name: string): WColumn => {
	const c = Arr.findFirst(relation.columns, (x) => x.name === name)
	if (Option.isNone(c)) {
		throw new Error(`${relation.name} has no column ${name}`)
	}
	return c.value
}

export const relationIn = (group: WGroup, name: string): WRelation => {
	const r = Arr.findFirst(group.relations, (x) => x.name === name)
	if (Option.isNone(r)) {
		throw new Error(`group ${group.index} has no relation ${name}`)
	}
	return r.value
}

/**
 * A relation of a group as a containment's discharge reads it (model.ts DischargeRelation): in the unit over its a, of
 * a's type (WSchema), its primary key and candidate keys its declared keys.
 */
const dischargeRelation = (group: WGroup, name: string): DischargeRelation => {
	const r = relationIn(group, name)
	return {
		mutable: r.mutable,
		unit: { kind: "declared", name: `a_${columnOf(r, "a").kind}`, width: 1 },
		key: r.primaryKey,
		keys: [r.primaryKey, ...r.keys],
		heading: Arr.map(r.columns, (c) => c.name)
	}
}

/**
 * When a containment is checked (model.ts containmentHold, the host's one discharge evaluator): its source selected by
 * a computed condition where it is `computed`, its target unselected, and on no cycle, since its target is an earlier
 * relation of its group. Into a mutable target a containment, plain or computed, is judged at COMMIT by its row
 * triggers, and orders no statement of a stratum; into a closed one its foreign key, immediate into a pure set it
 * references whole, deferred into a target with a field outside the referenced key.
 */
export const holdIn = (group: WGroup, c: WContainment): Hold =>
	containmentHold(
		{
			relation: dischargeRelation(group, c.from.relation),
			fields: termFields(c),
			selection: Arr.some(c.from.terms, (t) => t.kind === "pred")
				? "pred"
				: c.computed
					? "computes"
					: "every"
		},
		{ relation: dischargeRelation(group, c.to.relation), fields: c.to.fields, selection: "every" },
		false
	)

/** Two column lists name one key when they hold the same columns, in any order. */
const sameColumns = (a: ReadonlyArray<string>, b: ReadonlyArray<string>): boolean =>
	Option.isNone(set(exact).diff(a, b))

/** Whether a containment references its target's candidate key rather than its primary key. */
export const intoCandidateKey = (group: WGroup, c: WContainment): boolean =>
	!sameColumns(relationIn(group, c.to.relation).primaryKey, c.to.fields)

/** The features a schema's swarm turns on, off or thins, place by place. */
const schemaFeatures = [
	"pureSets",
	"candidateKeys",
	"mutable",
	"references",
	"immediateReferences",
	"projectedKeys",
	"candidateReferences"
] as const
type SchemaFeature = (typeof schemaFeatures)[number]

interface RelationSketch {
	readonly width: number
	readonly kinds: ReadonlyArray<number>
	readonly key: ReadonlyArray<number>
	readonly candidate: ReadonlyArray<number>
	readonly target: number
}

interface GroupSketch {
	readonly relations: ReadonlyArray<RelationSketch>
}

export interface SchemaSketch {
	readonly groups: ReadonlyArray<GroupSketch>
	/** Whether the schema holds the planted group beside the drawn ones. */
	readonly planted: boolean
	readonly swarm: Swarm<SchemaFeature>
}

const fourPicks = array(pickGen, { min: 4, max: 4 })

const relationSketchGen: Gen<RelationSketch> = (source) => ({
	width: source.draw(pickGen),
	kinds: source.draw(fourPicks),
	key: source.draw(fourPicks),
	candidate: source.draw(fourPicks),
	target: source.draw(pickGen)
})

const groupSketchGen: Gen<GroupSketch> = (source) => ({
	relations: source.draw(array(relationSketchGen, { min: 1, max: 3 }))
})

export const schemaSketchGen: Gen<SchemaSketch> = (source) => ({
	groups: source.draw(array(groupSketchGen, { min: 1, max: 3 })),
	/** Three schemas in four hold the planted group; a shrink drops it. */
	planted: source.draw(map(int(0, 3), (n) => n > 0)),
	swarm: source.draw(swarmOf(schemaFeatures))
})

const columnNames: Arr.NonEmptyReadonlyArray<string> = ["a", "b", "c", "d"]
const drawnKinds: Arr.NonEmptyReadonlyArray<TypeKind> =
	((): Arr.NonEmptyReadonlyArray<TypeKind> => {
		const [first, ...rest] = typeKinds
		if (first === undefined) {
			throw new Error("the write domain draws no kind")
		}
		return [first, ...rest]
	})()

/** The upper half of a pick: a coin a shrink turns to tails. */
const heads = (pick: number): boolean => pickIndex(pick, 2) === 1

const nonEmptyNames = (names: ReadonlyArray<string>): Arr.NonEmptyReadonlyArray<string> => {
	const [first, ...rest] = names
	if (first === undefined) {
		throw new Error("a relation of no field")
	}
	return [first, ...rest]
}

/**
 * A key of a relation of fields `names`: its first field, its owner, which every key of it leads with, then each later
 * field whose pick is heads, never all of them when `proper`.
 */
const ownedKey = (
	names: ReadonlyArray<string>,
	picks: ReadonlyArray<number>,
	proper: boolean
): ReadonlyArray<string> => {
	const [owner, ...rest] = nonEmptyNames(names)
	const chosen = Arr.flatMap(rest, (name, i) => (heads(picks[i + 1] ?? 0) ? [name] : []))
	return [owner, ...(proper && chosen.length === rest.length ? chosen.slice(0, -1) : chosen)]
}

const columnsOf = (
	names: ReadonlyArray<string>,
	kinds: ReadonlyArray<TypeKind>
): ReadonlyArray<WColumn> =>
	Arr.map(names, (name, i) => {
		const kind = kinds[i]
		if (kind === undefined) {
			throw new Error(`no kind for column ${name}`)
		}
		return { name, kind }
	})

/**
 * The relation a sketch draws, its first fields of the kinds `leading` states: a referencing source's partners for the
 * key it references, so `referencing` always finds them, its a the target's a's partner. Its keys lead with its a
 * (`ownedKey`), a candidate key beyond the primary key kept only where neither implies it, so a primary key of a alone
 * has none. The swarm's thinned features each take a decision of the case, in the order the resolution meets them.
 */
const resolveRelation =
	(
		name: string,
		sketch: RelationSketch,
		swarm: Swarm<SchemaFeature>,
		leading: ReadonlyArray<TypeKind>
	): Gen<WRelation> =>
	(source) => {
		const kept = (feature: SchemaFeature): boolean => source.draw(keep(swarm, feature))
		const isMutable = kept("mutable")
		const width = Math.max(1 + pickIndex(sketch.width, 4), leading.length)
		const names = columnNames.slice(0, width)
		const pure = width === 1 || kept("pureSets")
		const primaryKey = pure ? names : ownedKey(names, sketch.key, true)
		const candidate =
			!pure && kept("candidateKeys") ? ownedKey(names, sketch.candidate, false) : undefined
		const keys =
			candidate !== undefined &&
			!Arr.every(primaryKey, (c) => candidate.includes(c)) &&
			!sameColumns(candidate, primaryKey)
				? [candidate]
				: []
		const keyed = new Set([...primaryKey, ...keys.flat()])
		/** Every key column takes a keyable type. */
		const kinds: Array<TypeKind> = Arr.map(names, (n, i) => {
			const kind =
				i < leading.length
					? elementAt(leading, i, "the leading kinds")
					: pickFrom(drawnKinds, sketch.kinds[i] ?? 0)
			return keyed.has(n) && !typeInfo[kind].keyable ? "int4" : kind
		})
		return { name, columns: columnsOf(names, kinds), primaryKey, keys, mutable: isMutable }
	}

/**
 * The fields of `source` that reference `key`, a key of `target`, position by position, each a field of a referable
 * type used once, or undefined when some key field has no such partner.
 */
const referencing = (
	source: WRelation,
	target: WRelation,
	key: ReadonlyArray<string>,
	excluded: ReadonlySet<string>
): ReadonlyArray<string> | undefined => {
	const used = new Set<string>(excluded)
	const fields: Array<string> = []
	for (const pk of key) {
		const want = columnOf(target, pk).kind
		const match = Arr.findFirst(source.columns, (c) => !used.has(c.name) && referable(c.kind, want))
		if (Option.isNone(match)) {
			return undefined
		}
		used.add(match.value.name)
		fields.push(match.value.name)
	}
	return fields
}

/**
 * The group a sketch draws, each thinned feature taking a decision of the case as the resolution meets it. A projected
 * key whose fields and selector hold a key of its relation would be implied by that key: two selected facts equal at
 * its fields are equal at the key, the selector true in both (laws/model/plan.ts impliedKeysOf).
 */
const resolveGroup =
	(index: number, sketch: GroupSketch, swarm: Swarm<SchemaFeature>): Gen<WGroup> =>
	(source) => {
		const kept = (feature: SchemaFeature): boolean => source.draw(keep(swarm, feature))
		const relations: Array<WRelation> = []
		const containments: Array<WContainment> = []
		const projectedKeys: Array<WProjectedKey> = []
		for (const [i, rs] of sketch.relations.entries()) {
			const name = `G${index}R${i}`
			const [first, ...rest] = relations
			if (first === undefined) {
				relations.push(source.draw(resolveRelation(name, rs, swarm, [])))
				continue
			}
			/**
			 * The target and the key a reference names come first, so a referencing source draws its partners by
			 * construction: the target's candidate key, where it has one and the swarm keeps such references,
			 * else its primary key, either led by the target's a, which the source's a, of its type and so in its unit,
			 * references. A pure set referenced by its primary key is an immediate reference, which fails at the
			 * statement that breaks it: the target is such a set where one precedes and the swarm keeps such references.
			 */
			const [pure, ...purer] = Arr.filter([first, ...rest], (x) =>
				Arr.every(x.columns, (col) => x.primaryKey.includes(col.name))
			)
			const target =
				pure !== undefined && kept("immediateReferences")
					? pickFrom([pure, ...purer], rs.target)
					: pickFrom([first, ...rest], rs.target)
			const [candidate, ...others] = target.keys
			const referenced =
				candidate !== undefined && kept("candidateReferences")
					? pickFrom([candidate, ...others], rs.target)
					: target.primaryKey
			const immediate = Arr.every(target.columns, (col) => referenced.includes(col.name))
			const references =
				kept("references") && (!immediate || weightOf(swarm, "immediateReferences") > 0)
			const r = source.draw(
				resolveRelation(
					name,
					rs,
					swarm,
					references ? Arr.map(referenced, (f) => columnOf(target, f).kind) : []
				)
			)
			relations.push(r)
			if (references) {
				const fields = referencing(r, target, referenced, new Set())
				if (fields !== undefined) {
					containments.push({
						from: {
							relation: r.name,
							terms: nonEmpty(
								Arr.map(fields, (field): WTerm => ({ kind: "field", field })),
								`a containment from ${r.name}`
							)
						},
						to: { relation: target.name, fields: [...referenced] },
						computed: false
					})
				}
			}
			if (kept("projectedKeys")) {
				const selector = Arr.findFirst(r.columns, (c) => c.kind === "bool")
				const fields = Option.flatMap(selector, (s) =>
					Option.fromUndefinedOr(referencing(r, target, target.primaryKey, new Set([s.name])))
				)
				if (
					Option.isSome(selector) &&
					Option.isSome(fields) &&
					!Arr.some([r.primaryKey, ...r.keys], (k) =>
						Arr.every(k, (f) => f === selector.value.name || fields.value.includes(f))
					)
				) {
					projectedKeys.push({
						relation: r.name,
						fields: fields.value,
						selector: selector.value.name
					})
				}
			}
		}
		return { index, role: "drawn", relations, containments, projectedKeys }
	}

/**
 * The planted group's relations, by the part each plays in a planted arm (changeset.ts PlantedArm), each of an int4
 * field a, its owner, which every key of it leads with and every containment out of it references by, as a drawn
 * relation's (WSchema):
 * - `parent(a, b, c int4)` keyed by a and `child(a, b int4)` keyed by a and b, whose a references the parent's key: the
 *   parent's payload keeps it from being a pure set, so the containment is deferred, and nothing else of the group
 *   constrains either relation, so a ChangeSet that adds or removes a parent and a child fact meets no law but that
 *   containment;
 * - `flagged(a int4, b int4, c bool)`, of which at most one fact whose c is true per value of b: a projected key, a
 *   UNIQUE over its selected side;
 * - `merged(a int4, b int4, c memo)` keyed by a and b, whose owner a is a deletion's scope and c an unbounded text, so
 *   a put on it beside a scoped deletion is the deletion and the put's pair, an enumerated one alone an ON CONFLICT DO
 *   UPDATE, and a described one reading its own keys an UPDATE ... FROM;
 * - `wide(a int4, b text6)` and `narrow(a int4, b text, c text)`, each keyed by a and b, a described member reading the
 *   wide text into both narrow fields, which the narrow text's one domain types;
 * - `keyed(a, b, c int4)` keyed by a and b, of the parent's heading, with the candidate key a and c, which
 *   `referrer(a, b int4)` references by its a and b;
 * - the pure set `pure(a, b int4)`, which `member(a, b, c int4)` keyed by a and b references by its a and c, an
 *   immediate containment;
 * - `precise(a int4, b numeric(12, 4))` and `rounded(a int4, b numeric(5, 2))`, a described member reading one typmod
 *   into the other;
 * - the pure set `marked(a int4, b natural, c bool)`, of which at most one fact whose c is true per value of a, a
 *   projected key its primary key does not imply (its b lies outside the key's fields and selector), so its facts meet
 *   at a unique object besides its key, which `marker(a int4, b natural, c bool)` keyed by a and b references by its a,
 *   pred(b) and c: a pred term, which grizzle holds by its foreign key into a mutable target (laws/model/plan.ts
 *   targetDischarge, Unjudged `pred`), immediate, as it references the pure set whole;
 * - `selected(a int4, b int4, c bool, d int4)` keyed by a, b and c, of which at most one fact whose c is true per value
 *   of a, a projected key reading key fields alone, so no put's payload moves its value (write/put/choose.ts
 *   movingFields) and an enumerated put is an ON CONFLICT DO UPDATE, while two facts of one a and two b's meet there.
 *
 * Every relation sits in the unit over its a, the drawn int4 ones' unit; those a planted arm puts or deletes are open
 * there (parent, child, merged, narrow, keyed, pure, member, marked, marker, selected), the rest, which the arms only
 * insert into, closed.
 */
export interface Planted {
	readonly parent: WRelation
	readonly child: WRelation
	readonly containment: WContainment
	readonly flagged: WRelation
	readonly projectedKey: WProjectedKey
	readonly merged: WRelation
	readonly wide: WRelation
	readonly narrow: WRelation
	readonly keyed: WRelation
	readonly referrer: WRelation
	readonly pure: WRelation
	readonly member: WRelation
	readonly precise: WRelation
	readonly rounded: WRelation
	readonly marked: WRelation
	readonly marker: WRelation
	readonly selected: WRelation
}

const plantedNames = [
	"parent",
	"child",
	"flagged",
	"merged",
	"wide",
	"narrow",
	"keyed",
	"referrer",
	"pure",
	"member",
	"precise",
	"rounded",
	"marked",
	"marker",
	"selected"
] as const
type PlantedName = (typeof plantedNames)[number]

const b = (kind: TypeKind): WColumn => ({ name: "b", kind })
const int4s = (names: ReadonlyArray<string>): ReadonlyArray<WColumn> =>
	Arr.map(names, (name) => ({ name, kind: "int4" }))

/** A planted containment of `from`'s terms, each a field by its name or a term, into `to`'s fields. */
const contained = (
	from: WRelation,
	fromTerms: NonEmptyReadonlyArray<string | WTerm>,
	to: WRelation,
	toFields: ReadonlyArray<string>,
	computed: boolean
): WContainment => ({
	from: {
		relation: from.name,
		terms: mapNonEmpty(fromTerms, (term): WTerm =>
			typeof term === "string" ? { kind: "field", field: term } : term
		)
	},
	to: { relation: to.name, fields: toFields },
	computed
})

/** The planted group of index `index` (see Planted), its relations named as a drawn group's are. */
const plantedGroup = (index: number): WGroup => {
	const nameOf = (part: PlantedName): string => `G${index}R${plantedNames.indexOf(part)}`
	/** A relation of int4 field a, its owner, beside `payload`, keyed by `primaryKey`, which a leads. */
	const relationOf = (
		part: PlantedName,
		payload: ReadonlyArray<WColumn>,
		primaryKey: ReadonlyArray<string>,
		keys: ReadonlyArray<ReadonlyArray<string>>,
		isMutable: boolean
	): WRelation => ({
		name: nameOf(part),
		columns: [{ name: "a", kind: "int4" }, ...payload],
		primaryKey,
		keys,
		mutable: isMutable
	})
	const parent = relationOf("parent", int4s(["b", "c"]), ["a"], [], true)
	const child = relationOf("child", int4s(["b"]), ["a", "b"], [], true)
	const flagged = relationOf("flagged", [b("int4"), { name: "c", kind: "bool" }], ["a"], [], false)
	const keyed = relationOf("keyed", int4s(["b", "c"]), ["a", "b"], [["a", "c"]], true)
	const referrer = relationOf("referrer", int4s(["b"]), ["a", "b"], [], false)
	const pure = relationOf("pure", int4s(["b"]), ["a", "b"], [], true)
	const member = relationOf("member", int4s(["b", "c"]), ["a", "b"], [], true)
	const marked = relationOf(
		"marked",
		[b("natural"), { name: "c", kind: "bool" }],
		["a", "b", "c"],
		[],
		true
	)
	const marker = relationOf(
		"marker",
		[b("natural"), { name: "c", kind: "bool" }],
		["a", "b"],
		[],
		true
	)
	const selected = relationOf(
		"selected",
		[b("int4"), { name: "c", kind: "bool" }, { name: "d", kind: "int4" }],
		["a", "b", "c"],
		[],
		true
	)
	return {
		index,
		role: "planted",
		relations: [
			parent,
			child,
			flagged,
			relationOf("merged", [b("int4"), { name: "c", kind: "memo" }], ["a", "b"], [], true),
			relationOf("wide", [b("text6")], ["a", "b"], [], false),
			relationOf("narrow", [b("text"), { name: "c", kind: "text" }], ["a", "b"], [], true),
			keyed,
			referrer,
			pure,
			member,
			relationOf("precise", [b("numeric(12, 4)")], ["a"], [], false),
			relationOf("rounded", [b("numeric(5, 2)")], ["a"], [], false),
			marked,
			marker,
			selected
		],
		containments: [
			contained(child, ["a"], parent, ["a"], false),
			contained(referrer, ["a", "b"], keyed, ["a", "c"], false),
			contained(member, ["a", "c"], pure, ["a", "b"], true),
			contained(marker, ["a", { kind: "pred", field: "b" }, "c"], marked, ["a", "b", "c"], false)
		],
		projectedKeys: [
			{ relation: flagged.name, fields: ["b"], selector: "c" },
			{ relation: marked.name, fields: ["a"], selector: "c" },
			{ relation: selected.name, fields: ["a"], selector: "c" }
		]
	}
}

/** The parts of the planted group (see Planted). */
export const plantedOf = (group: WGroup): Planted => {
	if (group.role !== "planted") {
		throw new Error(`group ${group.index} is no planted group`)
	}
	const relationAt = (part: PlantedName): WRelation =>
		elementAt(group.relations, plantedNames.indexOf(part), "the planted group's relations")
	return {
		parent: relationAt("parent"),
		child: relationAt("child"),
		containment: elementAt(group.containments, 0, "the planted group's containments"),
		flagged: relationAt("flagged"),
		projectedKey: elementAt(group.projectedKeys, 0, "the planted group's projected key"),
		merged: relationAt("merged"),
		wide: relationAt("wide"),
		narrow: relationAt("narrow"),
		keyed: relationAt("keyed"),
		referrer: relationAt("referrer"),
		pure: relationAt("pure"),
		member: relationAt("member"),
		precise: relationAt("precise"),
		rounded: relationAt("rounded"),
		marked: relationAt("marked"),
		marker: relationAt("marker"),
		selected: relationAt("selected")
	}
}

/**
 * The schema a sketch draws, the planted group last where it holds one. The sketch's swarm thins its features place by
 * place, each place a decision of the case drawn as the resolution meets it, so a schema is resolved once, where its
 * case is drawn, and handed on resolved.
 */
export const resolveSchema =
	(sketch: SchemaSketch): Gen<WSchema> =>
	(source) => {
		const groups = Arr.map(sketch.groups, (g, i) => source.draw(resolveGroup(i, g, sketch.swarm)))
		return { groups: sketch.planted ? [...groups, plantedGroup(groups.length)] : groups }
	}

/**
 * A generated relation value: its name, fields and key are known only at run time, so its type is the widest the
 * relation constructor gives.
 */
export type WRelationValue = Relation<
	string,
	Record<string, FieldBase>,
	readonly [string, ...Array<string>]
>

/** A value a statement builder made, as the library recognizes one. */
const isStatement = (value: unknown): value is Statement => statementDescOf(value) !== undefined

/**
 * The containment of `source` at `terms` into `target` at `fields`, stated as a JavaScript caller states it: a generated
 * relation's fields are known only at run time, so TypeScript reads none as natural, and `on` checks a pred term's field
 * when it runs.
 */
const containmentOf = (
	source: unknown,
	terms: ReadonlyArray<unknown>,
	target: unknown,
	fields: ReadonlyArray<string>
): Statement => {
	const from: unknown = Reflect.apply(
		on,
		undefined,
		nonEmptyArgumentsOf(Arr.prepend(terms, source))
	)
	const to: unknown = Reflect.apply(on, undefined, nonEmptyArgumentsOf(Arr.prepend(fields, target)))
	const value: unknown = Reflect.apply(containment, undefined, [from, to])
	if (!isStatement(value)) {
		throw new Error("a generated containment is no statement")
	}
	return value
}

/**
 * A condition every row of a relation meets over its integer key field `field`, `field <= field + 0`, which computes
 * (laws/model/plan.ts readsAlike): a computed containment's selection (WContainment `computed`).
 */
const computedOf = (row: RowScalars<WRelationValue>, field: string): Predicate => {
	const term = row[field]
	if (term === undefined) {
		throw new Error(`a computed selection reads ${field}, which its relation does not hold`)
	}
	return Logic.le(term, computeCore.add(term, 0))
}

const rosterOf = () => closed.ordered(rosterName, [...rosterHandles])
type WRoster = ReturnType<typeof rosterOf>

const schemaOf = (
	declared: string,
	relations: Readonly<Record<string, WRoster | WRelationValue>>,
	statements: ReadonlyArray<Statement>
) => schema(declared, Rec.values(relations), statements)
/** The schema value of a generated schema, under any declared name. */
export type WSchemaValue = ReturnType<typeof schemaOf>

/**
 * The world a generated schema is written in: the full role `writer`, writing every relation, in its login `server`.
 */
const worldOf = (value: WSchemaValue) => {
	const writer = role(value, "writer", wholeEntriesOf(value), {
		writes: wholeWritesOf(value),
		contexts: [],
		scope: {}
	})
	return {
		writer,
		server: login(value, "server", [writer], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: []
		})
	}
}
type WWorld = ReturnType<typeof worldOf>

/**
 * The public schema value of a generated schema, built by the real constructors. `relations` are
 * the relation values by name, which ChangeSet members name.
 */
export interface WBuiltSchema {
	readonly value: WSchemaValue
	readonly relations: Readonly<Record<string, WRelationValue>>
	/**
	 * The same relations and statements declared under another name: an installed schema's own name, so
	 * the ChangeSets built over the relation values are the Db's own.
	 */
	readonly rename: (declared: string) => WSchemaValue
	/** The world over a schema value of this schema, the declared one or a rename. */
	readonly worldOf: (value: WSchemaValue) => WWorld
}

export const buildWSchema = (w: WSchema, name: string): WBuiltSchema => {
	const roster = rosterOf()
	const relations: Record<string, WRelationValue> = {}
	const statements: Array<Statement> = []
	const all = Arr.flatMap(w.groups, (g) => g.relations)
	const relationValue = (relation: string): WRelationValue => {
		const value = relations[relation]
		if (value === undefined) {
			throw new Error(`no relation value ${relation}`)
		}
		return value
	}
	for (const r of all) {
		const fields: Record<string, FieldBase> = {}
		for (const c of r.columns) {
			fields[c.name] = fieldOf(c.kind, roster)
		}
		relations[r.name] = relationBuilder(
			r.name,
			fields,
			nonEmpty(r.primaryKey, `${r.name}'s primary key`),
			[]
		)
	}
	for (const r of all) {
		const value = relationValue(r.name)
		for (const k of r.keys) {
			statements.push(
				keyStatement(on(value, ...nonEmptyArgumentsOf(nonEmpty(k, `a key of ${r.name}`))))
			)
		}
	}
	/** The unit over each leading a (WSchema), every relation sitting in one, the open ones mutable there. */
	const units = Arr.map(
		leadingHeadings(
			Arr.map(all, (r) => relationValue(r.name)),
			(type, at) => typeLabel(describedField(type, at).scalar)
		),
		(h) => unitBuilder(h.name, { [h.field]: h.type }, false, "keyed", [])
	)
	appendAll(statements, units)
	appendAll(
		statements,
		Arr.flatMap(all, (r) => (r.mutable ? [mutableBuilder(relationValue(r.name), [])] : []))
	)
	for (const g of w.groups) {
		for (const c of g.containments) {
			const source = relationValue(c.from.relation)
			const key = nonEmpty(relationIn(g, c.from.relation).primaryKey, `${c.from.relation}'s key`)[0]
			statements.push(
				containmentOf(
					c.computed ? select(source, (row) => computedOf(row, key)) : source,
					Arr.map(c.from.terms, (t) => (t.kind === "field" ? t.field : pred(t.field))),
					relationValue(c.to.relation),
					c.to.fields
				)
			)
		}
		for (const k of g.projectedKeys) {
			statements.push(
				keyStatement(
					on(
						select(relationValue(k.relation), (row) => selectorOf(row, [[k.selector, true]])),
						...nonEmptyArgumentsOf(nonEmpty(k.fields, `a projected key of ${k.relation}`))
					)
				)
			)
		}
	}
	const declaredRelations: Record<string, WRoster | WRelationValue> = {
		[rosterName]: roster,
		...relations
	}
	const rename = (declared: string): WSchemaValue =>
		schemaOf(declared, declaredRelations, statements)
	return { value: rename(name), relations, rename, worldOf }
}

/**
 * The law each key, foreign key and projected key of an installed write schema reports, read from its installation,
 * and the installed objects a statement names.
 */
export interface WriteLawNames {
	readonly primaryKey: (relation: string) => LawId
	readonly key: (relation: string, fields: ReadonlyArray<string>) => LawId
	/** The law of the relation's containment from `fields`, the theory's whatever discharges it. */
	readonly containment: (relation: string, fields: ReadonlyArray<string>) => LawId
	/**
	 * The installed constraint of the relation's primary key, of its candidate key over `fields`, and the name a
	 * refusal of its containment from `fields` carries, its foreign key's or, judged whole, its rule's: what a direct
	 * writer's violation names beside the table.
	 */
	readonly primaryKeyConstraint: (relation: string) => ConstraintName
	readonly keyConstraint: (relation: string, fields: ReadonlyArray<string>) => ConstraintName
	readonly containmentConstraint: (
		relation: string,
		fields: ReadonlyArray<string>
	) => ConstraintName
	/** The law of a projected key over `relation`'s `fields`, and its UNIQUE over its law columns. */
	readonly projectedKey: (
		relation: string,
		fields: ReadonlyArray<string>
	) => { readonly law: LawId; readonly constraint: ConstraintName }
	/**
	 * A stored field's pattern law (kernel/naming.ts patternLaw), which a value outside its column's text refinement
	 * domain violates: the field's own, whatever other fields the domain types.
	 */
	readonly patternLaw: (relation: string, field: string) => LawId
	/** The installed table of a relation, as schema-qualified quoted SQL. */
	readonly table: (relation: string) => string
	readonly column: (relation: string, field: string) => string
}

const qualified = (name: ObjectName): string =>
	`${quoteIdent(name.schema)}.${quoteIdent(name.name)}`

export const lawNames = (plan: RealInstallPlan): WriteLawNames => {
	const tableOf = (relation: string) => {
		const t = plan.tables[relation]
		if (t === undefined) {
			throw new Error(`no installed table for ${relation}`)
		}
		return t
	}
	const laws = plan.installation.laws
	const toLaw = constraintLawMap(laws.constraints)
	/**
	 * The key law of the relation that an installed key constraint or unique index of its table holds: among every law the
	 * constraint serves (a family member's primary key serves the family's law beside the key's), the one key of the
	 * relation.
	 */
	const keyLawOf = (relation: string, constraint: ConstraintName): LawId => {
		const owned = plan.installation.owned.relations[relation]
		if (owned?.kind !== "relation") {
			throw new Error(`no owned stored relation ${relation}`)
		}
		const served = lawsOfConstraint(toLaw, { kind: "table", name: owned.ident }, constraint) ?? []
		const keys = Arr.filter(served, (id) =>
			Arr.some(
				laws.theory.laws,
				(l) => l.id === id && l.detail.kind === "key" && l.detail.relation === relation
			)
		)
		const [key, ...more] = keys
		if (key === undefined || more.length > 0) {
			throw new Error(
				`the installed constraint ${constraint} of ${relation} serves ${keys.length} key laws of it among ${Arr.join(served, ", ")}`
			)
		}
		return key
	}
	/** The constraint of the relation's primary key, or of its candidate key over `fields` (as a set). */
	const keyConstraint = (
		relation: string,
		key: { readonly primary: true } | { readonly fields: ReadonlyArray<string> }
	) => {
		const owned = plan.installation.owned.relations[relation]
		const k = Option.getOrUndefined(
			Arr.findFirst(owned?.kind === "relation" ? owned.keys : [], (x) =>
				"primary" in key ? x.primary : !x.primary && sameColumns(x.fields, key.fields)
			)
		)
		if (k === undefined) {
			throw new Error(
				`no installed ${"primary" in key ? "primary key" : `key (${Arr.join(key.fields, ", ")})`} of ${relation}`
			)
		}
		return k.constraint
	}
	/** The theory's law of the relation's containment from `fields` (as a set), the one a group draws from them: of every
	 * fact of its source, or of those its computed condition selects, which every fact meets (WContainment `computed`). */
	const containment = (relation: string, fields: ReadonlyArray<string>): LawId => {
		for (const law of laws.theory.laws) {
			const d = law.detail
			if (
				d.kind === "containment" &&
				d.from.relation === relation &&
				sameColumns(
					Arr.flatMap(d.from.terms, (t) => (t.kind === "field" ? [t.column.name] : [])),
					fields
				)
			) {
				return law.id
			}
		}
		throw new Error(`no containment law of ${relation}(${Arr.join(fields, ", ")})`)
	}
	/** The name a refusal of the containment carries: its foreign key's constraint where a native holds it, a PERIOD
	 * one's among them, and its rule's where the judge holds it whole. */
	const containmentConstraint = (
		relation: string,
		fields: ReadonlyArray<string>
	): ConstraintName => {
		const law = containment(relation, fields)
		for (const n of laws.natives) {
			const o = n.object
			if (
				n.namespace === "constraint" &&
				(o.kind === "ForeignKey" || o.kind === "PeriodForeignKey") &&
				o.lawIds.includes(law) &&
				foreignKeyColumns(o).relation === relation
			) {
				return identifierOf(n.named)
			}
		}
		for (const r of laws.rules) {
			if (r.law.id === law) {
				return identifierOf(r.named)
			}
		}
		throw new Error(
			`no installed object holds the containment ${relation}(${Arr.join(fields, ", ")})`
		)
	}
	return {
		primaryKey: (relation) => keyLawOf(relation, keyConstraint(relation, { primary: true })),
		key: (relation, fields) => keyLawOf(relation, keyConstraint(relation, { fields })),
		containment,
		primaryKeyConstraint: (relation) => keyConstraint(relation, { primary: true }),
		keyConstraint: (relation, fields) => keyConstraint(relation, { fields }),
		containmentConstraint,
		/**
		 * A relation's one projected key, as the sketch draws at most one per relation: the theory's key over its
		 * selected side's fields, and the UNIQUE the law model installs for that law, however the side lowers its terms
		 * (laws/model/plan.ts sideColumns).
		 */
		projectedKey: (relation, fields) => {
			for (const law of laws.theory.laws) {
				const d = law.detail
				if (
					d.kind !== "projectedKey" ||
					d.side.relation !== relation ||
					!sameColumns(
						Arr.flatMap(d.side.terms, (t) => (t.kind === "field" ? [t.column.name] : [])),
						fields
					)
				) {
					continue
				}
				for (const n of laws.natives) {
					const o = n.object
					if (n.namespace === "constraint" && o.kind === "Unique" && o.lawIds.includes(law.id)) {
						return { law: law.id, constraint: identifierOf(n.named) }
					}
				}
			}
			throw new Error(`no installed projected key ${relation}(${Arr.join(fields, ", ")})`)
		},
		patternLaw: (relation, field) =>
			installationNamesOf(plan.installation).patternLaw({ name: relation }, field),
		table: (relation) => {
			const n = tableOf(relation).name
			return qualified(n)
		},
		column: (relation, field) => {
			const c = Arr.findFirst(tableOf(relation).columns, (x) => x.field === field)
			if (Option.isNone(c)) {
				throw new Error(`${relation} has no column ${field}`)
			}
			return quoteIdent(c.value.column)
		}
	}
}

/**
 * A group as the add-wins calculator reads it (test/support/oracle/addwins.ts): each relation's heading as carrier
 * specs, its keys and its projected keys under their laws' names.
 */
export const oracleSchemaOf = (group: WGroup, laws: WriteLawNames): OracleSchema => ({
	relations: Arr.map(group.relations, (r): OracleRelation => ({
		name: r.name,
		heading: Arr.map(r.columns, (c) => ({ name: c.name, spec: typeInfo[c.kind].spec })),
		primaryKey: { law: laws.primaryKey(r.name), fields: [...r.primaryKey] },
		keys: Arr.map(r.keys, (k) => ({ law: laws.key(r.name, k), fields: [...k] })),
		projectedKeys: Arr.map(
			Arr.filter(group.projectedKeys, (k) => k.relation === r.name),
			(k) => ({
				law: laws.projectedKey(r.name, k.fields).law,
				fields: [...k.fields],
				where: { field: k.selector, value: true }
			})
		)
	}))
})

/** A printable form of a group, for failure reports. */
export const printGroup = (group: WGroup): string =>
	Arr.join(
		[
			`${group.role === "planted" ? "planted group" : "group"} ${group.index}:`,
			...Arr.map(
				group.relations,
				(r) =>
					`  ${r.mutable ? "mutable " : ""}${r.name}(${Arr.join(
						Arr.map(r.columns, (c) => `${c.name}: ${c.kind}`),
						", "
					)}) key [${Arr.join(r.primaryKey, ", ")}]${Arr.join(
						Arr.map(r.keys, (k) => ` key(${Arr.join(k, ", ")})`),
						""
					)}`
			),
			...Arr.map(
				group.containments,
				(c) =>
					`  contained(${c.from.relation}(${Arr.join(
						Arr.map(c.from.terms, (t) => (t.kind === "field" ? t.field : `pred(${t.field})`)),
						", "
					)})${c.computed ? " computed" : ""}, ${c.to.relation}(${Arr.join(c.to.fields, ", ")}))${holdIn(group, c) === "immediate" ? " immediate" : ""}`
			),
			...Arr.map(
				group.projectedKeys,
				(k) => `  key(on(select(${k.relation}, ${k.selector}), ${Arr.join(k.fields, ", ")}))`
			)
		],
		"\n"
	)

export const printSchema = (s: WSchema): string => Arr.join(Arr.map(s.groups, printGroup), "\n")
