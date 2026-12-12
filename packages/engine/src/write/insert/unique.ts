import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	appendNonEmpty,
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import { type Identity, identifierOf, identity } from "#compiler/core/identity.ts"
import type { ConstraintName } from "#compiler/core/ids.ts"
import * as Order from "#compiler/core/order.ts"
import { columnReads } from "#compiler/ir/expr.ts"
import type { HeadStamped } from "#compiler/ir/instant.ts"
import { fieldNames, generationOf, type LawField, type RelationInfo } from "#compiler/ir/law.ts"
import {
	guardsOf,
	keyWitness,
	objectSubsumes,
	type PrimaryKeyObject,
	readFields,
	type RelationLaws,
	type UniqueObject,
	type UniqueObjects,
	witnessFields
} from "#compiler/laws/model/uniques.ts"
import type { Cte, Expr, FromItem, Select, SetCore, Target, WindowSpec } from "#compiler/sql/ast.ts"
import {
	and,
	asc,
	call,
	col,
	countStar,
	cte,
	cteRef,
	derived,
	distinctCore,
	eq,
	gt,
	lit,
	lt,
	not,
	notExists,
	or,
	provedCore,
	provedSelect,
	select,
	simpleSelect,
	target,
	types,
	unionAll,
	windowOf,
	rowCount
} from "#compiler/sql/build.ts"
import { internal, namedBody, namedQuery } from "#compiler/sql/naming.ts"
import { writtenSublink } from "#compiler/sql/written.ts"
import { type FieldColumns, fieldColumns } from "#compiler/write/defined.ts"
import {
	requestedValue,
	valuedFields,
	type WriteContext
} from "#compiler/write/insert/statement.ts"
import { atObject, atRow, storedAt, withinRow } from "#compiler/write/probe.ts"
import { type ArmRefusal, type RefusalArm, refusalRank } from "#compiler/write/refusal.ts"

/** The unique objects of a relation an insert meets: its arbiter, the primary key; every object
 * besides it, in law order, probed or not, on which a 23505 or 23P01 aborts the apply; the objects an insert of
 * complete facts probes, those beyond the arbiter; and the probes of a query entry over it (`OutsideProbe`), which the
 * role installs and the entry's precheck calls. Each probed list holds fewer fields and no guard first (`probing`).
 * Which object holds every conflict another does is the law model's one decision (laws/model/uniques.ts
 * objectSubsumes): the objects beyond the arbiter are those neither it nor another of them subsumes (beyondPrimary),
 * so an insert probes each, and a query entry drops an object a key or one it probes before subsumes. `keys` are its
 * declared keys' objects, the arbiter first. */
export interface RelationUniques {
	readonly arbiter: PrimaryKeyObject
	readonly keys: NonEmptyReadonlyArray<PrimaryKeyObject>
	readonly others: ReadonlyArray<UniqueObject>
	readonly checks: ReadonlyArray<Probed>
	/** Every unique object of the relation besides the arbiter, the law model's, in law order: each one `others` holds
	 * and each one the primary key or another of them subsumes (laws/model/uniques.ts beyondPrimary), what a 23505 or
	 * 23P01 an INSERT raises may name (`unseenAt`). */
	readonly beside: ReadonlyArray<UniqueObject>
	/** The probes of a query entry over the relation: each declared key's, then each object's no declared key subsumes
	 * (`beyondKeys`). */
	readonly probes: ReadonlyArray<OutsideProbe>
}

/**
 * A probe of a query entry over a relation T: true where a fact of T outside the entry, which the role cannot see,
 * conflicts with given values at one of T's unique objects. A declared key's, through the role's key probe of it,
 * named by the key's fields; or an object's no declared key subsumes, such as a key over a selected side, through its
 * unique probe, named by the object's installed name. The role's installation (physical/ddl/roles.ts)
 * creates exactly the probes of `RelationUniques.probes`, and an entry's precheck (write/entry/precheck.ts) calls
 * those its addition meets, each by its one identity (`probeIdentity`) at its one parameter list (`probeParams`).
 */
export type OutsideProbe =
	| { readonly kind: "key"; readonly object: PrimaryKeyObject }
	| { readonly kind: "unique"; readonly object: UniqueObject }

/** A probe's parameters, the given values it compares: every field its object reads, each once, in the object's order,
 * a declared key's compared fields then its range. */
export const probeParams = (probe: OutsideProbe): ReadonlyArray<LawField> => [
	...new Set(readFields(probe.object))
]

/**
 * The probes of `probes` a write's facts may meet a fact outside its entry at: every one but those whose object holds a
 * field a head stamps (ir/instant.ts HeadStamped) beside every field of that stamp's child. A stamp is above every
 * value its head's relation holds at its child, a place one past its group's greatest and a clock past every instant
 * stamped at its scope's key, so no stored fact, inside the entry or outside it, holds such an object at a stamped
 * fact's values: the probe could only answer false, and the stamp is not known before the insert statement takes it.
 */
export const probesBesideStamps = (
	probes: ReadonlyArray<OutsideProbe>,
	stamps: ReadonlyArray<HeadStamped>
): ReadonlyArray<OutsideProbe> =>
	probes.filter((probe) => {
		const read = new Set(probeParams(probe).map((f) => f.name))
		return !stamps.some(
			(s) => read.has(s.field.name) && s.stamp.child.every((c) => read.has(c.name))
		)
	})

/** The identity a role's probe is installed and called by: a key probe by its key's fields in its witness order, a
 * unique probe by its object's installed name. */
export const probeIdentity = (
	role: Identity<"role">,
	entry: string,
	probe: OutsideProbe
): Identity<"keyProbe" | "uniqueProbe"> =>
	probe.kind === "key"
		? identity.keyProbe(role, entry, fieldNames(keyWitness(probe.object)))
		: identity.uniqueProbe(role, entry, probe.object.named)

/** An object a statement probes, and who refuses two requested facts of one enumerated input that it cannot both hold:
 * the host, before any SQL (normalize.ts hostPaired), which compares the values of every declared key whose fields it
 * holds (`hostHeld`), so of every such key object, and the ranges of every range object of such fields an insert of
 * complete facts probes, a range primary key's among them (`arbiterPairs`); or the statement, at a unique index, whose
 * predicate and fields are no declared key's, and at an object reading a field the host does not hold, a generated one,
 * which PostgreSQL computes and the host never does, or an instant or a place, which the statement stamps. A carrier's
 * or a described member's pairs are always the statement's: nobody normalized them. A range primary key whose pairs are
 * the statement's is probed for them alone (protocol.ts buildInsert): its stored occupants are its own to settle. */
export interface Probed {
	readonly object: UniqueObject
	readonly pairs: "host" | "statement"
}

/** The checks `checks` of an input no host normalized: every pair within it is the statement's to find, at every
 * object, whoever compares the pairs of a normalized input there (`Probed`). */
export const unnormalized = (checks: ReadonlyArray<Probed>): ReadonlyArray<Probed> =>
	checks.map((c) => ({ ...c, pairs: "statement" }))

/**
 * Whether the host holds a fact's value at a field, which its same-key checks compare (normalize.ts): every field but a
 * generated one, whose value PostgreSQL computes from the row as it stores it, so that only a statement compares it, at
 * the field's generation expression over the requested fact (statement.ts requestedValue), and the value it compares is
 * the one PostgreSQL stores; and an instant or a place, which no host row holds and its statement stamps
 * (write/insert/stamp.ts), so two facts a key over one holds apart meet only as the statement stamps them. A key
 * generation is the host's: it fills every stated fact's value of it by the generation (runtime/write/fill.ts generation)
 * before any key is compared, and its statement writes that value.
 */
export const hostHeld = (field: Pick<LawField, "writing">): boolean => {
	switch (field.writing.kind) {
		case "caller":
		case "drawn":
		case "accumulated":
		case "keyGenerated":
			return true
		case "generated":
		case "instant":
		case "place":
			return false
	}
}

/**
 * Who refuses two requested facts of one enumerated input at a relation's primary key `arbiter` that it cannot both
 * hold (`Probed`): the host where it holds every field the arbiter reads (`hostHeld`), before any SQL (normalize.ts
 * hostPaired), else the statement (protocol.ts buildInsert). A scalar arbiter's pair is a same-key pair, which the host
 * or the statement's same-key check refuses; a range arbiter's is two facts at one scalar key whose ranges overlap,
 * which no ON CONFLICT arbitrates, so whichever of the two refuses it, the INSERT never proposes both.
 */
export const arbiterPairs = (arbiter: PrimaryKeyObject): Probed["pairs"] =>
	readFields(arbiter).every(hostHeld) ? "host" : "statement"

/** The fields an object compares, its range counted. */
const width = (u: UniqueObject): number => witnessFields(u).length

/** Unique objects as a statement probes them: fewer fields first, an object with guards last. */
const probing: Order.Comparator<UniqueObject> = Order.thenBy(
	Order.mapInput(Order.compareBooleans, (u: UniqueObject) => guardsOf(u).length > 0),
	Order.mapInput(Order.compareNumbers, width)
)

/** `candidates` as a statement probes them (`probing`), each kept unless `settled` or an object kept before it subsumes
 * it (laws/model/uniques.ts objectSubsumes), so every conflict at an object dropped is one at an object probed or
 * settled. */
const probeOrder = (
	candidates: ReadonlyArray<UniqueObject>,
	settled: ReadonlyArray<UniqueObject>
): ReadonlyArray<UniqueObject> => {
	const kept: Array<UniqueObject> = []
	for (const o of candidates.toSorted(probing)) {
		if (!settled.some((c) => objectSubsumes(c, o)) && !kept.some((c) => objectSubsumes(c, o))) {
			kept.push(o)
		}
	}
	return kept
}

/** The unique objects of `relation` no declared key subsumes, as a statement probes them (`probeOrder`): those whose
 * conflicts are no key's, a key over a selected side among them.
 *
 * A query entry's precheck (write/entry/precheck.ts) probes each of these beside its target's keys for a fact outside
 * the entry (`OutsideProbe`): a conflict at any other unique object is one at a key or at an object kept here, so a
 * write through the entry meets every stored fact at every unique object as a refusal by that object's law, and only a
 * concurrent commit as an abort. */
const beyondKeys = ({ primary, others, keys }: UniqueObjects): ReadonlyArray<UniqueObject> => {
	const declared: ReadonlyArray<UniqueObject> = keys
	return probeOrder(
		[primary, ...others].filter((u) => !declared.includes(u)),
		keys
	)
}

/** The objects a complete insert probes, each with who refuses a pair of it within one input: the host at a key or a
 * range (normalize.ts hostChecks) whose every field it holds (`hostHeld`), the statement anywhere else. */
const probedAt = (objects: ReadonlyArray<UniqueObject>): ReadonlyArray<Probed> =>
	Object.freeze(
		objects.map((object): Probed =>
			Object.freeze({
				object,
				pairs:
					(object.kind === "key" || object.kind === "range") && readFields(object).every(hostHeld)
						? "host"
						: "statement"
			})
		)
	)

/** The unique objects an insert into `relation` meets (see `buildProbe`), which the write front end resolves once for each
 * relation a ChangeSet writes (`WrittenRelation`). An insert's arbiter settles its own conflicts, so it probes the
 * objects beyond it (RelationLaws.beyond), none of which it or another of them subsumes. */
export const relationUniques = (laws: RelationLaws): RelationUniques => {
	const { primary, keys } = laws.uniques
	const others = laws.beyond
	return Object.freeze({
		arbiter: primary,
		keys,
		others,
		checks: probedAt(others.toSorted(probing)),
		beside: laws.uniques.others,
		probes: Object.freeze([
			...keys.map((object): OutsideProbe => Object.freeze({ kind: "key", object })),
			...beyondKeys(laws.uniques).map((object): OutsideProbe =>
				Object.freeze({ kind: "unique", object })
			)
		])
	})
}

/**
 * The objects of an insert's relation at which a 23505 or 23P01 its INSERT raises is an unseen occupant (InsertResult
 * `unseen`), by installed name, proved so by exhaustion: each object the statement gates its INSERT on, which refuses
 * before the INSERT runs every occupant its snapshot holds and every pair of requested facts within the INSERT that it
 * cannot both hold, so the INSERT meets there only a row no snapshot of the statement holds, a fact committed after it.
 * They are the arbiter, its occupants met by its DO SELECT or by its probe of the stored rows it withholds a request
 * from (protocol.ts `withholds`), and a range one's pairs refused by the host or by the probe (`arbiterPairs`); the
 * probed `checks`, each pair of them the host's or the probe's (`Probed`); and each object of `beside` one of them
 * subsumes (`objectSubsumes`), whose every conflict is a conflict at a gated object. The exhaustion holds of an INSERT
 * that is its statement's only write of the relation (write/schedule/plan.ts realizationOf): every write of one
 * statement reads one snapshot, so a row a sibling write of the relation adds is in no snapshot of the statement, and
 * the INSERT meeting it would read as a concurrent commit. No object beside them, a family's slot over a drawn law
 * column, is named: a violation there is the object's law.
 */
export const unseenAt = (
	uniques: Pick<RelationUniques, "arbiter" | "checks" | "beside">
): ReadonlyArray<ConstraintName> => {
	const gated: ReadonlyArray<UniqueObject> = [
		uniques.arbiter,
		...uniques.checks.map((c) => c.object)
	]
	const covered = uniques.beside.filter((o) =>
		gated.some((g) => identifierOf(g.named) === identifierOf(o.named) || objectSubsumes(g, o))
	)
	return Object.freeze([...new Set([...gated, ...covered].map((o) => identifierOf(o.named)))])
}

/** A unique object as a role holding its relation's fields alone reaches it: a guarded one at its compared fields and
 * guards (uniques.ts GuardedReach `fields`), every other as it is. */
const reachedByFields = <U extends UniqueObject>(u: U): U =>
	u.kind === "guarded" ? { ...u, reach: { kind: "fields" } } : u

/**
 * A relation's unique objects as a role writing it through a query entry probes them: each guarded one at its compared
 * fields and guards (`reachedByFields`), since the role holds column privileges on the relation's fields alone, none on
 * a UNIQUE's law columns (physical/ddl/roles.ts). Its outside probes run as their owner and are as they are.
 */
export const entryUniques = (u: RelationUniques): RelationUniques =>
	Object.freeze({
		...u,
		others: u.others.map(reachedByFields),
		checks: u.checks.map((c): Probed => ({ ...c, object: reachedByFields(c.object) }))
	})

/** The facts a probed statement requests: complete facts, every field key first, each probed only where its arbiter key
 * is free in the snapshot (an occupied one is the arbiter's to settle, a repeat or its conflict witness, and is never
 * inserted into another index), told apart by their primary key; or the facts of an INSERT with no arbiter, each probed
 * at every object it checks and told apart by every field it holds (`none`): a family member's plain insert's, every
 * field its row layout writes, rows no stored row repeats (write/family/additions.ts insertOf). */
export type Requested =
	| { readonly kind: "complete"; readonly arbiter: UniqueObject; readonly pairs: ArbiterPairs }
	| { readonly kind: "none"; readonly fields: ReadonlyArray<LawField> }

/**
 * Whether a probe of complete facts reads pairs within its input at their arbiter, whose stored occupants are the
 * arbiter's own to settle, its DO SELECT's or the probe of the rows it withholds a request from: none, where the host or
 * the arbiter's ON CONFLICT settles them; or a range arbiter's, two requests at one scalar key whose ranges overlap
 * (protocol.ts buildInsert), naming which of a pair it refuses: the least of either, by key (`every`), or, at an
 * insertion's, one requested anew before one an equal stored fact repeats (`requestedAnew`), the fact the stored state
 * does not already hold, as the classification after a READ COMMITTED range insert names it, a repeat compared at
 * `repeatsAt`, the fields the insert judges a repeat at (protocol.ts InsertShape `rangeKey`).
 */
export type ArbiterPairs =
	| { readonly kind: "none" }
	| { readonly kind: "every" }
	| { readonly kind: "requestedAnew"; readonly repeatsAt: NonEmptyReadonlyArray<LawField> }

/** What the probe needs of the statement it extends. */
interface ProbeSpec {
	readonly relation: RelationInfo
	readonly requested: Requested
	/** The objects to probe. */
	readonly checks: ReadonlyArray<Probed>
	/** The input CTE and its columns, each with the field it holds, in order. */
	readonly input: string
	readonly inputs: FieldColumns<string>
	/**
	 * What the input CTE's rows are: `set`, a statement's input read as a set over its every column (insert/input.ts
	 * readInput), no row of it repeating another; or `rows`, rows that may repeat, a family's laid-out candidates.
	 */
	readonly rows: "set" | "rows"
	/** What each object it checks refuses a conflict at as: the refusal its arms raise, whose fields order its rows. */
	readonly refusing: ObjectRefusal
}

export interface ProbeSql {
	/** The CTEs to place before the data-modifying one: the probe's branches and the refusal it keeps. */
	readonly ctes: ReadonlyArray<Cte>
	/** The refusal CTE, at most one row: the requested fact's fields (RequestedFacts), then its branch (`branch`). */
	readonly refusal: string
	/**
	 * The refused fact's value at any field its requested facts hold (RequestedFacts): a column of the refusal row, a
	 * generated field's computed once with the facts, so the refusal row lines up with the complete facts a statement
	 * returns.
	 */
	readonly refusalValue: (f: LawField) => Expr
	/**
	 * The refusal row's object: j for the j-th object its branches check (`probeObjects`), counting from 1, whichever
	 * branch found it, a pair within the input or a stored occupant: both are the object's one refusal.
	 */
	readonly object: Expr
	/** The INSERT's gate, no refusal, a NOT EXISTS stated afresh at each place that reads it. */
	readonly gate: () => Expr
	/**
	 * The refusal arms of a row holding the refusal's object at `object`, one for each object the probe checks, in their
	 * order (`probeArms`): a statement reads the refusal row among its verdict rows, or from the refusal CTE itself.
	 */
	readonly arms: (object: Expr, value: (f: LawField) => Expr) => NonEmptyReadonlyArray<RefusalArm>
}

/** A branch of a probe (`buildProbe`): the object whose conflict it finds, and what it finds there: a pair of requested
 * facts within the input, or a requested fact's visible stored occupant. Which it is orders the probe's rows, every pair
 * before every occupant, never the refusal it raises: both are the object's. */
interface ProbeBranch {
	readonly object: UniqueObject
	readonly meets: "within" | "stored"
}

/** What an object a probe checks refuses a fact it meets as, the fact's values read by `value` (`probeArms`). */
export type ObjectRefusal = (u: UniqueObject, value: (f: LawField) => Expr) => ArmRefusal

/** Each object's refusal its own: its law at `relation`, with the fact's values at the object's fields (witnessFields). */
export const ownRefusal =
	(relation: string): ObjectRefusal =>
	(u, value) => ({
		kind: "law",
		law: u.law,
		relation,
		key: witnessFields(u).map((f) => ({ field: f.name, expr: value(f), type: f.type }))
	})

/** The objects a probe's branches check, each once, in the order of their first branch: what its refusal row names. */
const probeObjects = (
	branches: NonEmptyReadonlyArray<ProbeBranch>
): NonEmptyReadonlyArray<UniqueObject> => {
	const [first, ...rest] = branches
	const objects: Array<UniqueObject> = [first.object]
	for (const b of rest) {
		if (!objects.includes(b.object)) {
			objects.push(b.object)
		}
	}
	return [first.object, ...objects.slice(1)]
}

/**
 * The refusal arms of a probe's refusal row (`buildProbe`), one for each object it checks, the j-th reading the row whose
 * object is j, a pair within the statement's facts or a stored occupant alike, each raising what `refusing` refuses the
 * object's conflict as, with the refused fact's values, read by `value`: the object's own law at its fields
 * (`ownRefusal`), or a sequence member's key its owner's (write/family/additions.ts memberKeyRefusal). The probe's
 * refusal is one row at most, ordered by its branches, so its arms share one rank.
 */
const probeArms = (
	objects: NonEmptyReadonlyArray<UniqueObject>,
	refusing: ObjectRefusal,
	object: Expr,
	value: (f: LawField) => Expr
): NonEmptyReadonlyArray<RefusalArm> =>
	mapNonEmpty(objects, (o, j): RefusalArm => ({
		rank: refusalRank.unique,
		when: eq(object, lit.int(j + 1, types.integer)),
		refusal: refusing(o, value)
	}))

/**
 * The requested facts a probe reads (`buildProbe`), one CTE: each distinct fact once, at every field it has a value at
 * (insert/statement.ts valuedFields), its generated fields among them, each computed once from the fields it reads by
 * its generation expression, the value PostgreSQL stores (statement.ts requestedValue), a level of its own above the
 * fields it reads, so a generated field another reads, as a digest reads its text, is read there as a column. Every
 * branch reads the facts here, so a generated field's expression is stated once in the statement, never once at each
 * place a branch, a window or a refusal reads it. The input is read as it is where its rows are a set over every field a
 * fact carries (ProbeSpec `rows`), and through SELECT DISTINCT of the carried fields otherwise.
 */
interface RequestedFacts {
	readonly ctes: ReadonlyArray<Cte>
	readonly name: string
	readonly fields: NonEmptyReadonlyArray<LawField>
	readonly columns: FieldColumns<string>
}

const requestedFacts = (
	w: WriteContext,
	spec: {
		readonly relation: RelationInfo
		readonly carried: NonEmptyReadonlyArray<LawField>
		readonly input: string
		readonly inputs: FieldColumns<string>
		readonly rows: "set" | "rows"
	}
): RequestedFacts => {
	const { relation, carried, input, inputs } = spec
	const name = w.cx.supply.relation(internal("requested facts"))
	const fields = valuedFields(w.names, relation, carried)
	const columns = fieldColumns(fields, () => w.cx.supply.column(internal("requested fact column")))
	const read: { readonly from: FromItem; readonly at: (f: LawField) => Expr } =
		spec.rows === "set"
			? { from: cteRef(input), at: (f) => col(input, inputs.of(f)) }
			: (() => {
					const distinct = w.cx.supply.relation(internal("distinct requested fact"))
					const distinctColumns = fieldColumns(carried, () =>
						w.cx.supply.column(internal("distinct requested fact column"))
					)
					return {
						from: derived(
							namedQuery(
								select(
									distinctCore(
										mapNonEmpty(carried, (f) => target(col(input, inputs.of(f)))),
										[cteRef(input)],
										[]
									)
								),
								distinctColumns.columns
							),
							distinct,
							false
						),
						at: (f) => col(distinct, distinctColumns.of(f))
					}
				})()
	/** A field's layer: 0 for one the read states or starts, else one past the deepest field its generation reads. */
	const layers = new Map<LawField, number>()
	const layerOf = (f: LawField): number =>
		layers.getOrInsertComputed(f, () => {
			const generation = generationOf(f)
			return carried.includes(f) || generation === undefined
				? 0
				: 1 +
						columnReads([generation]).reduce(
							(deepest, c) =>
								Math.max(
									deepest,
									layerOf(
										defined(
											fields.find((g) => g.name === c.name),
											`the field ${relation.name}.${c.name} a generated field reads`
										)
									)
								),
							0
						)
		})
	const top = fields.reduce((deepest, f) => Math.max(deepest, layerOf(f)), 0)
	let from: FromItem = read.from
	let at = read.at
	let known: ReadonlyArray<LawField> = carried
	for (let layer = 0; layer < top; layer++) {
		const here = fields.filter((f) => layerOf(f) <= layer)
		const value = requestedValue(w, relation, known, at)
		const alias = w.cx.supply.relation(internal("requested facts layer"))
		const layerColumns = fieldColumns(here, () =>
			w.cx.supply.column(internal("requested facts layer column"))
		)
		from = derived(
			namedQuery(
				select(
					provedCore(
						"keyed",
						here.map((f) => target(value(f))),
						[from],
						[]
					)
				),
				layerColumns.columns
			),
			alias,
			false
		)
		at = (f) => col(alias, layerColumns.of(f))
		known = here
	}
	const value = requestedValue(w, relation, known, at)
	return {
		ctes: [
			cte(
				name,
				namedBody(
					select(
						provedCore(
							"keyed",
							fields.map((f) => target(value(f))),
							[from],
							[]
						)
					),
					columns.columns
				)
			)
		],
		name,
		fields,
		columns
	}
}

/**
 * The fields of `fields` that the refusal of some object reads (`refusing` at the object), in their order: what a
 * probe of facts no key tells apart orders its refusal by (`buildProbe`), so two rows one branch reports alike are
 * reported alike, and the refusal names the least witness whatever the plan.
 */
const refusedFields = (
	refusing: ObjectRefusal,
	objects: NonEmptyReadonlyArray<UniqueObject>,
	fields: ReadonlyArray<LawField>
): ReadonlyArray<LawField> => {
	const read = new Set<LawField>()
	for (const o of objects) {
		refusing(o, (f) => {
			read.add(f)
			return lit.bool(true)
		})
	}
	return fields.filter((f) => read.has(f))
}

/** The rows of a probe branch (`buildProbe`): its FROM, read where `where` holds, and each row's requested fact, its value
 * at each field read by `of` in that FROM's scope. */
interface BranchRows {
	readonly from: ReadonlyArray<FromItem>
	readonly where: Expr
	readonly of: (f: LawField) => Expr
}

/**
 * The requested facts of `input` another requested fact conflicts with at `check` (`buildProbe`'s pair branch), each
 * meeting the check's guards, read by windows over the input's distinct facts: the input once, however PostgreSQL
 * estimates it, never once per fact.
 *
 * They are the facts the pair `EXISTS (SELECT 1 FROM <input> AS o WHERE <o meets the guards> AND <o conflicts with the
 * fact> AND (<o's fields>) <> (<the fact's>))` keeps: a fact o meeting the guards, equal to the fact at the check's
 * compared fields and, at a range object, its range overlapping the fact's, and unequal to it at some field, so neither
 * the fact itself nor one equal to it at every field. PostgreSQL estimates a CTE it holds no statistics of at a row and
 * ran that pair as a nested loop of two scans of the input, k² rows for a check k facts meet.
 *
 * The windows read the requested facts meeting the guards, the probe's one set of them (RequestedFacts), whose rows
 * repeat no fact. No field is NULL (a requested
 * fact is a value of each field's type, and the statement names no NULL), and DISTINCT and a window's partition compare
 * a column by its type's default equality, the `=` the pair compares by and whose negation its `<>` is, a vector's too.
 * So a fact's others are exactly the other distinct facts, and two of them agree at the compared fields exactly where
 * one partition by those fields holds both. The windows carry the fact's fields their readers read (sql/narrow.ts),
 * never the compared fields alone joined back to the input for the facts paired: PostgreSQL estimates a CTE at one row
 * and may plan that join as a nested loop over the input, its rows times the facts paired, every fact where every fact
 * is paired, which is the pair's own cost the windows replace.
 *
 * - At an object of no range: a fact is paired where its partition by the compared fields holds another fact,
 *   `count(*) OVER (PARTITION BY <compared>) > 1`.
 * - At a range object: every range is nonempty, bounded and half-open (ir/scalar.ts RangeInfo), so lower() and upper()
 *   are never NULL, and two ranges overlap exactly where each starts before the other ends. Over each partition by the
 *   compared fields, ordered by lower(range), a fact's reach is max(upper(range)) over the facts starting no later than
 *   it (the default frame, which takes its peers), one value for peers. A fact r is paired where the fact before it
 *   reaches past r's start, lag(reach, 1, lower(range)) > lower(range), or the fact after it starts before r's end,
 *   lead(lower(range), 1, upper(range)) < upper(range); the defaults, r's own start and end, hold neither. Each holds only
 *   of an overlap: a reach past r's start is the end of a fact starting no later than r, another fact, or r itself
 *   where the fact before r is its peer, which then overlaps it; and the fact after r starts no earlier than r, so
 *   starting before r's end it overlaps r. Each overlap holds one: a fact y overlapping r and starting before it starts
 *   no later than the fact before r, whose reach is then at least y's end, or r's own where that fact is r's peer; a
 *   peer of r is before it, and so is the fact just before r, or after it, and so is the fact just after r; and a fact
 *   starting after r, before r's end, leaves the fact just after r starting no later.
 *
 * Each fact paired is one row, where the pair kept one for each input row equal to it: the probe reads its branches'
 * rows only for the one refusal it orders by their fields and limits to (`buildProbe`), which a repeat does not change.
 */
const pairedFacts = (
	w: WriteContext,
	requested: RequestedFacts,
	check: UniqueObject
): BranchRows => {
	const { fields } = requested
	const columnsOf = (): FieldColumns<string> =>
		fieldColumns(fields, () => w.cx.supply.column(internal("paired fact column")))
	/** The facts read from `alias`, each field's column under it, and every such column as a target. */
	const factsAt = (alias: string, columns: FieldColumns<string>) => ({
		at: (f: LawField) => col(alias, columns.of(f)),
		carried: fields.map((f) => target(col(alias, columns.of(f))))
	})
	const read = factsAt(requested.name, requested.columns)
	const distinct = w.cx.supply.relation(internal("distinct requested fact"))
	const distinctColumns = columnsOf()
	const distinctFacts = derived(
		namedQuery(
			select(
				provedCore(
					"keyed",
					mapNonEmpty(fields, (f) => target(read.at(f))),
					[cteRef(requested.name)],
					withinRow(w.cx, check, read.at)
				)
			),
			distinctColumns.columns
		),
		distinct,
		false
	)
	const unique = factsAt(distinct, distinctColumns)
	if (check.kind !== "range") {
		const counted = w.cx.supply.relation(internal("facts at the compared fields"))
		const countedColumns = columnsOf()
		const facts = w.cx.supply.column(internal("count at the compared fields"))
		return {
			from: [
				derived(
					namedQuery(
						select(
							provedCore(
								"keyed",
								[
									...unique.carried,
									target({ ...countStar(), over: windowOf(check.equal.map(unique.at), []) })
								],
								[distinctFacts],
								[]
							)
						),
						[...countedColumns.columns, facts]
					),
					counted,
					false
				)
			],
			where: gt(col(counted, facts), lit.int(1, types.bigint)),
			of: factsAt(counted, countedColumns).at
		}
	}
	const lower = (e: Expr): Expr => call("lower", [e])
	const upper = (e: Expr): Expr => call("upper", [e])
	const byStart = (at: (f: LawField) => Expr): WindowSpec =>
		windowOf(check.equal.map(at), [asc(lower(at(check.range)))])
	const reached = w.cx.supply.relation(internal("facts with their reach"))
	const reachedColumns = columnsOf()
	const reach = w.cx.supply.column(internal("reach"))
	const reaching = factsAt(reached, reachedColumns)
	const one = lit.int(1, types.integer)
	const neighboured = w.cx.supply.relation(internal("facts with their neighbours"))
	const neighbouredColumns = columnsOf()
	const before = w.cx.supply.column(internal("reach before"))
	const after = w.cx.supply.column(internal("start after"))
	const of = factsAt(neighboured, neighbouredColumns).at
	return {
		from: [
			derived(
				namedQuery(
					select(
						provedCore(
							"keyed",
							[
								...reaching.carried,
								target({
									...call("lag", [col(reached, reach), one, lower(reaching.at(check.range))]),
									over: byStart(reaching.at)
								}),
								target({
									...call("lead", [
										lower(reaching.at(check.range)),
										one,
										upper(reaching.at(check.range))
									]),
									over: byStart(reaching.at)
								})
							],
							[
								derived(
									namedQuery(
										select(
											provedCore(
												"keyed",
												[
													...unique.carried,
													target({
														...call("max", [upper(unique.at(check.range))]),
														over: byStart(unique.at)
													})
												],
												[distinctFacts],
												[]
											)
										),
										[...reachedColumns.columns, reach]
									),
									reached,
									false
								)
							],
							[]
						)
					),
					[...neighbouredColumns.columns, before, after]
				),
				neighboured,
				false
			)
		],
		where: or([
			gt(col(neighboured, before), lower(of(check.range))),
			lt(col(neighboured, after), upper(of(check.range)))
		]),
		of
	}
}

/** The probe CTEs of an insert or an upsert over `spec.input` (see `buildProbe`); undefined when there is nothing to
 * probe. Its names are drawn after every name the statement already holds, so a statement without one is unchanged.
 *
 * The unique objects an insert meets besides its arbiter, and the in-statement probe that classifies them.
 *
 * The insert protocol's ON CONFLICT names one arbiter, the primary key. Every other unique object of the relation is
 * checked by PostgreSQL as the row enters its index, with UNIQUE_CHECK_YES (an exclusion constraint alike): it waits on
 * an in-flight inserter of the same value and raises 23505 (23P01) once that commits. Two concurrent inserters of one
 * fact that both pass the arbiter's pre-check therefore meet at such an object, and the later one fails there though
 * the fact it requested is exactly the committed one, an exact repeat, which must
 * change nothing. So the statement probes those objects itself, under its own snapshot, for each requested fact whose
 * arbiter key is free in that snapshot (a fact whose arbiter key is occupied is the arbiter's to settle, a repeat or
 * its conflict witness, and is never inserted into another index):
 *
 * - a visible occupant of such an object is a different fact, since an equal one would occupy the arbiter key: the
 *   statement inserts nothing and reports the requested fact with the branch that found it (`ProbeBranch` `stored`),
 *   invariant-rejected on the first attempt with that object's law and a key-only witness, the requested fact's values
 *   at the object's fields;
 * - two requested facts of one input that the object cannot both hold are reported the same way, by a branch of their
 *   own (`within`), a conflict within the ChangeSet, every such branch before every occupant's. Host normalization refuses such a pair among an enumerated input's facts
 *   before any SQL at every object whose pairs are the host's (`Probed`); the statement checks it for a carrier
 *   or a described member, which nobody normalized, at a unique index, whose predicate and fields are no declared key's,
 *   and at an object reading a field the host does not hold, whose value the host never computes. A range primary key
 *   whose pairs are the statement's (`arbiterPairs`) is probed for them alone, its pair a request's overlap with
 *   another of the input, since its own stored occupants are the arbiter's to settle: an INSERT into it has no ON
 *   CONFLICT, and its own row at the exclusion constraint would raise the 23P01 of a concurrent commit.
 *
 * A requested fact's value at a generated field is its generation expression over the fields it carries, cast into
 * their domains as the statement reads its input (statement.ts requestedValue): the value PostgreSQL stores for it, so
 * the probe compares what the index compares.
 *
 * After that, a 23505 or 23P01 on any of these objects can only come from a row the statement's snapshot did not see,
 * committed or in flight when the row entered the index: a writer of another unit, whose borrow the write never meets,
 * at a key the unique index arbitrates across units, or a racer outside every unit. The unique check orders the two in
 * commit order, the racer first, so the violation is an unseen occupant (statement.ts InsertResult `unseen`), a
 * TransientFailure, and the call run again reads the racer's fact: a repeat, or the object's law. Through a
 * role's query entry, row security hides every fact outside the entry from the probe, and the entry's precheck refuses
 * those first, at every key and every object no key subsumes (`OutsideProbe`), so there too only a concurrent commit
 * remains.
 *
 * The objects are a relation's unique objects other than its arbiter, and a range arbiter whose pairs are the
 * statement's: a declared
 * candidate key (Unique), a key over a selected side (Unique over its law columns, with its selection), the generated
 * uniques of foreign keys, a constant selection's among them (Unique over a superkey), a range candidate key (WithoutOverlaps, an exclusion that raises 23P01) and the temporal unique of a PERIOD
 * reference's selected target. An object whose every conflict is also a conflict of the arbiter or of another probed
 * object without a predicate needs no probe of its own: its visible occupants are found there, and its unseen ones
 * abort the apply. A constant selection's composite unique (the referenced fields and the selector fields) always
 * contains a key, so it is never probed itself. */
export const buildProbe = (w: WriteContext, spec: ProbeSpec): ProbeSql | undefined => {
	const { relation, requested, checks, input, inputs } = spec
	/** The fields a requested fact carries, as `inputs` holds them (`Requested`): a complete fact's are every field its
	 * input carries, which `inputs` pairs. */
	const carried: ReadonlyArray<LawField> =
		requested.kind === "none" ? requested.fields : inputs.pairs.map((p) => p.field)
	const pairsArbiter = requested.kind === "complete" && requested.pairs.kind !== "none"
	if (!isNonEmpty(carried) || (!pairsArbiter && !isNonEmpty(checks))) {
		return undefined
	}
	const facts = requestedFacts(w, {
		relation,
		carried,
		input,
		inputs,
		rows:
			spec.rows === "set" && inputs.pairs.every((p) => carried.includes(p.field)) ? "set" : "rows"
	})
	const { fields } = facts
	const one = [target(lit.int(1, types.integer))]
	const fact = (f: LawField): Expr => col(facts.name, facts.columns.of(f))
	/** The requested facts another of the input conflicts with at `check` (`pairedFacts`). */
	const pairsAt = (check: UniqueObject): BranchRows => pairedFacts(w, facts, check)
	/** The requested facts `check` holds a visible stored occupant of, each meeting the check's guards; for complete facts,
	 * only those whose arbiter key no stored row holds (`Requested`). */
	const storedAtCheck = (check: UniqueObject): BranchRows => ({
		from: [cteRef(facts.name)],
		where: and(
			appendNonEmpty(
				[
					...withinRow(w.cx, check, fact),
					...(requested.kind === "none"
						? []
						: [
								not(
									storedAt(
										w,
										relation.name,
										atObject(w, relation.name, requested.arbiter, fact),
										[],
										"arbiter"
									)
								)
							])
				],
				storedAt(w, relation.name, atObject(w, relation.name, check, fact), [], "arbiter")
			)
		),
		of: fact
	})
	/** A range arbiter's pairs (`ArbiterPairs`), first, then each probed object's pairs where the statement finds them,
	 * then each one's stored occupants: every pair within the input before any occupant, the refusals' precedence
	 * (refusal.ts refusalGuard), which the probe's order, by branch first, keeps. A pair of an insertion's range arbiter
	 * ranks its rows, one requested anew before one an equal stored fact repeats. */
	const arbiterBranches: ReadonlyArray<Branch> =
		requested.kind === "none" || requested.pairs.kind === "none"
			? []
			: [
					(() => {
						const rows = pairsAt(requested.arbiter)
						const pairs = requested.pairs
						return {
							branch: { object: requested.arbiter, meets: "within" },
							rows,
							rank:
								pairs.kind === "requestedAnew"
									? (() => {
											const row = atRow(w, relation, pairs.repeatsAt, rows.of)
											return {
												kind: "ranked",
												by: storedAt(w, relation.name, row.access, row.equal, "arbiter")
											} as const
										})()
									: unranked
						} satisfies Branch
					})()
				]
	const branches: ReadonlyArray<Branch> = [
		...arbiterBranches,
		...checks.flatMap(({ object, pairs }): ReadonlyArray<Branch> =>
			pairs === "statement"
				? [{ branch: { object, meets: "within" }, rows: pairsAt(object), rank: unranked }]
				: []
		),
		...checks.map(({ object }): Branch => ({
			branch: { object, meets: "stored" },
			rows: storedAtCheck(object),
			rank: unranked
		}))
	]
	if (!isNonEmpty(branches)) {
		return defect("a probe of a relation it checks holds a branch")
	}
	const objects = probeObjects(mapNonEmpty(branches, (b) => b.branch))
	/** The fields the refusal is ordered by after its branch and rank, so its witness never depends on the plan: a complete
	 * fact's primary key, which tells it from every other; else every field an object's refusal reads (`refusedFields`),
	 * so two rows a branch could report alike are reported alike. */
	const apart: ReadonlyArray<LawField> =
		requested.kind === "complete"
			? relation.primary.fields
			: refusedFields(spec.refusing, objects, fields)
	/** A branch's object's number among the objects (`probeObjects`), counting from 1: what its refusal row names. */
	const objectOf = (b: Branch): Target =>
		target(lit.int(objects.indexOf(b.branch.object) + 1, types.integer))
	/** A branch's rows: the requested fact's fields, then `tail`. */
	const coreOf = (b: Branch, tail: ReadonlyArray<Target>): SetCore =>
		provedCore("keyed", [...fields.map((f) => target(b.rows.of(f))), ...tail], b.rows.from, [
			b.rows.where
		])
	const refusal = w.cx.supply.relation(internal("unique refusal"))
	const refused = fieldColumns(fields, () => w.cx.supply.column(internal("refused fact column")))
	const objectCol = w.cx.supply.column(internal("unique object"))
	const ctes: Array<Cte> = [...facts.ctes]
	const [first, ...rest] = branches
	let query: Select
	if (!isNonEmpty(rest)) {
		query = {
			...select(coreOf(first, [objectOf(first)])),
			orderBy: [
				...(first.rank.kind === "unranked" ? [] : [asc(first.rank.by)]),
				...apart.map((f) => asc(first.rows.of(f)))
			],
			limit: rowCount(lit.int(1, types.integer))
		}
	} else {
		/** Several branches are one UNION ALL, read in branch order, then by the rank a branch gives its rows, then by
		 * key: the first branch's least row, so the witness never depends on the plan. */
		const all = w.cx.supply.relation(internal("unique probe"))
		const probed = fieldColumns(fields, () => w.cx.supply.column(internal("probe column")))
		const probedBranch = w.cx.supply.column(internal("probe column"))
		const probedObject = w.cx.supply.column(internal("probe object"))
		const allCol = (f: LawField) => col(all, probed.of(f))
		const ranked = branches.some((b) => b.rank.kind === "ranked")
		const probedRank = ranked ? w.cx.supply.column(internal("probe rank")) : undefined
		const arm = (b: Branch, k: number): SetCore =>
			coreOf(b, [
				target(lit.int(k + 1, types.integer)),
				objectOf(b),
				...(probedRank === undefined
					? []
					: [target(b.rank.kind === "ranked" ? b.rank.by : lit.bool(false))])
			])
		ctes.push(
			cte(
				all,
				namedBody(select(unionAll("disjoint", mapNonEmpty(branches, arm))), [
					...probed.columns,
					probedBranch,
					probedObject,
					...(probedRank === undefined ? [] : [probedRank])
				])
			)
		)
		query = {
			...provedSelect(
				"keyed",
				[...fields.map((f) => target(allCol(f))), target(col(all, probedObject))],
				[cteRef(all)],
				[]
			),
			orderBy: [
				asc(col(all, probedBranch)),
				...(probedRank === undefined ? [] : [asc(col(all, probedRank))]),
				...apart.map((f) => asc(allCol(f)))
			],
			limit: rowCount(lit.int(1, types.integer))
		}
	}
	ctes.push(cte(refusal, namedBody(query, [...refused.columns, objectCol])))
	return {
		ctes,
		refusal,
		refusalValue: (f) => col(refusal, refused.of(f)),
		object: col(refusal, objectCol),
		gate: () => notExists(writtenSublink, () => simpleSelect(one, [cteRef(refusal)], [])),
		arms: (object, value) => probeArms(objects, spec.refusing, object, value)
	}
}

/** A branch of a probe as it is built (`buildProbe`): what it finds, its rows, and the rank it gives them, if any
 * (`BranchRank`). */
interface Branch {
	readonly branch: ProbeBranch
	readonly rows: BranchRows
	readonly rank: BranchRank
}

/** The rank a probe's branch gives its rows: by an expression, read before its key, or none. */
type BranchRank = { readonly kind: "ranked"; readonly by: Expr } | { readonly kind: "unranked" }

/** A branch that ranks none of its rows (`BranchRank`). */
const unranked: BranchRank = { kind: "unranked" }
