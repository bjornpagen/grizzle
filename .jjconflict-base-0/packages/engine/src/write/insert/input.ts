import {
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import type { ParamId } from "#compiler/core/ids.ts"
import { type FactColumn, factOperand, factSet } from "#compiler/ir/compare.ts"
import { contextAdmits } from "#compiler/ir/evidence.ts"
import type { Computed } from "#compiler/ir/instant.ts"
import { heldKey, type KeyProof } from "#compiler/ir/keys.ts"
import {
	type LawField,
	type RelationInfo,
	type ColumnKey,
	fieldColumnKey,
	keyFieldNames
} from "#compiler/ir/law.ts"
import { always, needing, type Needs } from "#compiler/ir/needs.ts"
import type { Heading, RelNode } from "#compiler/ir/rel.ts"
import type { ScalarType } from "#compiler/ir/scalar.ts"
import { needsOf } from "#compiler/logical/needs.ts"
import {
	arraysSource,
	columnIn,
	emptyEnv,
	outputNames,
	relationColumns,
	unchecked
} from "#compiler/lower/conservative/context.ts"
import { lowerExpr } from "#compiler/lower/conservative/expr/index.ts"
import type { ShapeFacts } from "#compiler/lower/shapes/share/physical.ts"
import { columnType } from "#compiler/runtime/lower/columns.ts"
import { namesOrUnit } from "#compiler/runtime/lower/tree.ts"
import type {
	Cte,
	Expr,
	FromItem,
	FromSource,
	OperandCore,
	OperandSelect,
	Select,
	SetCore,
	StatementText,
	Target
} from "#compiler/sql/ast.ts"
import {
	arrays,
	asc,
	baseCheck,
	cast,
	col,
	columnDefinition,
	core,
	countStar,
	cte,
	cteRef,
	derived,
	distinctCore,
	gt,
	lit,
	notExists,
	provedCore,
	sameTypeRef,
	select,
	simpleSelect,
	target,
	types,
	unitTargets,
	rowCount
} from "#compiler/sql/build.ts"
import { namedBody, namedQuery } from "#compiler/sql/naming.ts"
import { writtenSublink } from "#compiler/sql/written.ts"
import { type WriteCarrier, carrierField, carrierRead } from "#compiler/write/carriers/carriers.ts"
import type { FieldColumns } from "#compiler/write/defined.ts"
import { written } from "#compiler/write/family/keyset.ts"
import {
	type InputColumnType,
	castKeeps,
	isCarried,
	keyFirst,
	type KeyPart,
	type Made,
	ownBuild,
	requestedValue,
	type Shared,
	type Sharing,
	type WriteContext,
	writeValue
} from "#compiler/write/insert/statement.ts"

/** How a statement over `inputs` is built under `key` in `memo` (`Sharing`): its own when it reads a
 * described member, shared otherwise. */
export const inputSharing = <B, T extends StatementText>(
	memo: Shared<Made<B, T>>,
	inputs: ReadonlyArray<WriteInput>,
	key: ReadonlyArray<KeyPart>
): Sharing<B, T> =>
	inputs.some((i) => i.kind === "described") ? ownBuild : { kind: "shared", memo, key }

/**
 * Why no two distinct rows of an input share a primary key value, so the same-key check is elided: the codec's host
 * normalization of a relation parameter, an array or a collected Stream; a proof that the member's key columns are a
 * key of it; or nothing proved.
 */
export type KeyUniqueness =
	| { readonly kind: "normalized" }
	| { readonly kind: "proved"; readonly proof: KeyProof }
	| { readonly kind: "unproved" }

/** What the input's evidence proves about it, beyond what its form guarantees. */
export interface InputProof {
	/** The input holds no repeated row: SELECT DISTINCT is elided. */
	readonly distinct: boolean
	readonly keyUnique: KeyUniqueness
}

/** Whether an input's rows are unique on its primary key, by any of the reasons. */
export const keyUniqueBy = (u: KeyUniqueness): boolean => u.kind !== "unproved"

/**
 * The same-key check `r4` of a statement's input `r1`, read at `inCol`: the least primary key two of its facts share, in
 * `keys`' columns, so the witness never depends on the plan.
 */
export const sameKeyCte = (
	r4: string,
	r1: string,
	pk: NonEmptyReadonlyArray<LawField>,
	keys: FieldColumns<string>,
	inCol: (f: LawField) => Expr
): Cte =>
	cte(
		r4,
		namedBody(
			{
				...select({
					...provedCore(
						"grouped",
						pk.map((f) => target(inCol(f))),
						[cteRef(r1)],
						[]
					),
					groupBy: pk.map(inCol),
					having: [gt(countStar(), lit.int(1, types.integer))]
				}),
				orderBy: pk.map((f) => asc(inCol(f))),
				limit: rowCount(lit.int(1, types.integer))
			},
			keys.columns
		)
	)

/** The gate the same-key check `r4` puts on a statement's writes: no key two of its input's facts share. */
export const noSharedKey = (r4: string): Expr =>
	notExists(writtenSublink, () =>
		simpleSelect([target(lit.int(1, types.integer))], [cteRef(r4)], [])
	)

/** Nothing proved: the statement deduplicates the input and checks it for same-key pairs. */
export const unproved: InputProof = Object.freeze({
	distinct: false,
	keyUnique: { kind: "unproved" } as const
})

/** A host-normalized relation parameter, an array or a collected Stream, is both distinct and key-unique by the codec. */
const normalized: InputProof = Object.freeze({
	distinct: true,
	keyUnique: { kind: "normalized" } as const
})

export type WriteInput =
	| RelationInput
	| {
			readonly kind: "carrier"
			readonly carrier: WriteCarrier
			/** The columns of its heading its facts carry beside what they state, which an insert writes and no statement
			 * compares: the family part of the slot an admission fills it from (RelationInput `family`,
			 * write/schedule/plan.ts sequentialSteps), none for any other carrier. */
			readonly family: Heading
			readonly proof: InputProof
	  }
	| { readonly kind: "described"; readonly node: RelNode; readonly proof: InputProof }

/** An input a second statement reads again: a relation parameter or a carrier. A described member read inline is the
 * one statement's that reads it, so a member two statements read is carried. */
export type RereadInput = Exclude<WriteInput, { readonly kind: "described" }>

/** Where a family statement's rows come from, a unit delete's and a claims precheck's of them alike
 * (write/frontend/compile.ts MemberCheck): an enumerated slot's facts; a described source of the write DAG, read inline;
 * or, where the plan places one, the carrier a described source fills, which a precheck reads too, so both read one
 * evaluation of it (write/schedule/plan.ts familyStepsOf), as an action's described member several statements read is
 * carried. */
export type FamilySource =
	| { readonly kind: "slot"; readonly input: RelationInput }
	| { readonly kind: "described"; readonly node: RelNode }
	| { readonly kind: "carrier"; readonly input: Extract<WriteInput, { readonly kind: "carrier" }> }

/** A family statement's source as its statement reads it: its slot's relation parameter, its described source inline,
 * proving nothing of its rows, or its carrier. */
export const familyInput = (source: FamilySource): WriteInput =>
	source.kind === "described"
		? { kind: "described", node: source.node, proof: unproved }
		: source.input

/** A relation parameter: the slot's facts, its columns in two parts, each in key-first order, a query entry's in its
 * facts' order (`entryInput`), which every statement reading it declares whole (`readInput`). */
export interface RelationInput {
	readonly kind: "relation"
	readonly slot: ParamId
	readonly relation: string
	/** The fields its facts state, the ones a statement compares: its key and its caller's fields, and a
	 * nested insert's every field the walk fills from the members its facts nest, each sequence's count and ends
	 * (write/family/nesting.ts Nesting `walked`), since an owner's insert states its sequences' members. */
	readonly stated: Heading
	/** The fields its slot carries beside them that its families draw (statement.ts isCarried) and its facts do not
	 * state: an owner's counts and ends, at their starts or as its stratum's appends drew them (frontend/compile.ts
	 * EnumeratedInput), which an insert writes and no statement compares, since a stored owner's hold its stored members':
	 * a counted family's, which its inserts append to, and on any slot but a nested insert's, a sequence's, which a put
	 * leaves as stored. None for any other slot. */
	readonly family: Heading
	/** The record of fields its slot's facts leave out, which the call computes (`CallPart`): every statement reading the
	 * input reads them beside each fact, so a put of rows that leave its learner out compares and writes whole facts. */
	readonly call: CallPart
}

/**
 * The fields a slot's facts leave out that the call computes, one value of each for every fact (ir/instant.ts Computed,
 * ChangeSet.putAllComputed): none; or a record, whose fields every read of the input reads beside each fact, from the
 * record's one row (`callFrom`), so the input's facts are whole wherever a statement reads them. An insert's computed
 * fields are its stamps' (write/insert/stamp.ts), which its one statement fills.
 */
export type CallPart =
	| { readonly kind: "none" }
	| { readonly kind: "call"; readonly computed: Computed }

/** A slot whose facts state every field they carry (`CallPart`). */
export const noCall: CallPart = Object.freeze({ kind: "none" })

/** A slot's call part as one read of its input reads it (`callFrom`): whether the call computes a field, the slot's
 * rows beside the record's one row, and a computed field's value there. */
interface CallRead {
	readonly computes: (field: string) => boolean
	readonly join: (rows: FromSource) => FromItem
	readonly read: (field: string) => Expr | undefined
}

/** A slot whose facts the call completes nothing of: its rows alone. */
const readsNoCall: CallRead = Object.freeze({
	computes: () => false,
	join: (rows: FromSource): FromItem => rows,
	read: () => undefined
})

/**
 * The call part `call` as one read of its input reads it: none, its rows alone; or its record's one row, each field's
 * term over the call's scalar parameters and its clock reading, written at its field's type, as an insert's stamps
 * write it (write/insert/stamp.ts callValuesCte), cross-joined beside every row, so each read of the input holds every
 * fact whole and the record is one value for every row of the call.
 */
const callFrom = (w: WriteContext, call: CallPart): CallRead => {
	if (call.kind === "none") {
		return readsNoCall
	}
	const alias = w.cx.supply.relation({ kind: "internal", purpose: "computed values" })
	const columns = new Map<string, string>(
		call.computed.fields.map(
			({ field }) =>
				[field.name, w.cx.supply.column({ kind: "internal", purpose: "computed value" })] as const
		)
	)
	const values = derived(
		namedQuery(
			select(
				provedCore(
					"oneRow",
					mapNonEmpty(call.computed.fields, ({ field, expr }) =>
						target(written(w, lowerExpr(w.cx, expr, emptyEnv), field.type))
					),
					[],
					[]
				)
			),
			[...columns.values()]
		),
		alias,
		false
	)
	return {
		computes: (field) => columns.has(field),
		join: (rows) => ({ kind: "joins", first: rows, steps: [{ kind: "cross", source: values }] }),
		read: (field) => {
			const column = columns.get(field)
			return column === undefined ? undefined : col(alias, column)
		}
	}
}

/** The relation input of the slot `slot` whose facts carry `heading`, of `relation`, each column in its part by how the
 * relation writes its field, `walked` the columns its facts state through the members they nest beside their key and
 * caller's fields (a nested insert's Nesting `walked`, none for any other slot): built once, with its slot
 * (`MemberSlot.input`), and a slot is one action's, so the plan and the conservative realization read one input, and the
 * statements each builds over it are one request (`StatementShare`). */
export const relationInput = (
	slot: ParamId,
	heading: Heading,
	relation: RelationInfo,
	walked: ReadonlySet<ColumnKey>,
	call: CallPart
): RelationInput => {
	const carried = keyFirst(relation).flatMap((f) =>
		heading.filter((c) => c.name === f.name).map((c) => ({ field: f, column: c }))
	)
	const states = (f: LawField): boolean =>
		relation.primary.fields.includes(f) || isCarried(f) || walked.has(fieldColumnKey(f))
	const computed = call.kind === "none" ? [] : call.computed.fields.map((f) => f.field)
	return Object.freeze({
		kind: "relation",
		slot,
		relation: relation.name,
		stated: keyFirst(relation).flatMap((f) =>
			computed.includes(f)
				? [{ name: f.name, type: f.type }]
				: carried.filter((c) => c.field === f && states(f)).map((c) => c.column)
		),
		family: carried.filter((c) => !states(c.field)).map((c) => c.column),
		call
	})
}

/** The relation input of the slot `slot` of a query entry over `relation` (frontend/compile.ts memberSlot): its facts
 * in the entry's own fields, `stated`, which the entry's fill reads as they are stated, and `beside` them the counts and
 * ends of `relation`'s families its insert carries at their starts, its family part. Its parts are given, never read off
 * the target's fields by their names, as `relationInput` reads a relation's: an entry's field holds the target field its
 * head binds, whatever the field's own name. */
export const entryInput = (
	slot: ParamId,
	relation: string,
	stated: Heading,
	beside: Heading
): RelationInput =>
	Object.freeze({ kind: "relation", slot, relation, stated, family: beside, call: noCall })

/** The relation input of the slot `slot` an outside check reads (entry/precheck.ts), named after the entry `entry` an
 * encoding refusal names: its every column, `heading`, declared and none read, since the check refuses whatever fact the
 * slot holds, so it compares none and splits no part off. */
export const outsideInput = (slot: ParamId, entry: string, heading: Heading): RelationInput =>
	Object.freeze({
		kind: "relation",
		slot,
		relation: entry,
		stated: heading,
		family: [],
		call: noCall
	})

/** What a statement over `input` needs of the call's inputs for its rows to exist (ir/needs.ts), which lets the runtime
 * leave it out where they hold no such fact: a relation input its member slot's facts; a described member what its
 * query's rows need (logical/needs.ts); a carrier, which an earlier statement of the flight fills, nothing proved. */
export const inputNeeds = (input: WriteInput): Needs => {
	switch (input.kind) {
		case "relation":
			return needing({ kind: "member", slot: input.slot })
		case "carrier":
			return always
		case "described":
			return needsOf(input.node)
	}
}

/** What the statement may rely on: a relation input everything, any other input its proof. */
export const inputGuarantees = (input: WriteInput): InputProof =>
	input.kind === "relation" ? normalized : input.proof

/** The fields an input's facts state, which a statement compares them at: a slot's stated part, a carrier's heading but
 * its family part, or a described member's head. */
export const inputStated = (input: WriteInput): Heading => {
	switch (input.kind) {
		case "relation":
			return input.stated
		case "carrier":
			return input.carrier.heading.filter((c) => !input.family.some((f) => f.name === c.name))
		case "described":
			return input.node.heading
	}
}

/** The fields an input carries beside its facts' that its families draw, which an insert writes: a slot's family part,
 * or a carrier's, an admission's of such a slot; none for a described member. */
export const inputFamily = (input: WriteInput): Heading =>
	input.kind === "described" ? [] : input.family

/** Every column an input's rows hold, which a statement reading it declares whole, a relation input's arrays among
 * them: its stated part, then its family part. */
export const heldColumns = (input: WriteInput): Heading => [
	...inputStated(input),
	...inputFamily(input)
]

/** One input read for a statement as a set: the query that projects `fields`, and each projected column's type. */
interface InputRead {
	readonly select: Select
	readonly types: ReadonlyArray<InputColumnType>
}

/** One input read as an operand of the set operation that deduplicates it: its rows as they come, and how many columns
 * its fields' zero signs add after them (`readOperand`). */
interface OperandRead {
	readonly body: OperandCore
	readonly signs: number
}

/** How a statement reads its input as a query (readInput), each column cast into its field's type inside the read as
 * `into` says, so the input holds the facts as they are written. A member column typed only compatibly with its field,
 * such as a numeric with another typmod, changes value under that cast, so every comparison the statement makes over
 * the input, SELECT DISTINCT, the same-key check, the ORDER BY, the inserted marker c7, an exact or a displacing
 * deletion and D EXCEPT A, must read it after the cast, never before.
 *
 * - input: the statement's input CTE, its fields in order under the statement's scan alias (r0), a relation
 *   parameter's array columns named after the CTE's columns (r1(c1, c2, c3) reads r0(c1, c2, c3)), and any column of
 *   the parameter `fields` leaves out declared after them under a fresh name, so a statement that compares only a slot's
 *   stated part still declares its every array (`inputColumns`);
 * - except: an addition a deletion excepts, under a fresh alias, a relation parameter's arrays following its
 *   heading as given with fresh names, so every statement that reads one relation parameter declares its columns in
 *   one order. */
type ReadOptions =
	| {
			readonly kind: "input"
			readonly fields: ReadonlyArray<LawField>
			readonly alias: string
			readonly keys: FieldColumns<string>
			readonly into: CastInto
	  }
	| { readonly kind: "except"; readonly fields: ReadonlyArray<LawField>; readonly into: CastInto }

/** How an input is read as the facts of its fields' relation, field by field. */
interface CastInto {
	/** write: into the column's type, a domain's or a refinement's domain included, as an insert writes it
	 * (`writeValue`). compare: into the column's base type with its typmod only, the cast that
	 * can change a value, for a deletion, which only compares the input against stored facts: a value outside a
	 * domain cannot be stored, so it matches no fact instead of raising the domain's check. */
	readonly as: "write" | "compare"
}

/** One input value read as a fact of the relation, and its SQL type after the cast (CastInto). */
const castInto = (
	w: WriteContext,
	value: Expr,
	from: InputColumnType,
	to: ScalarType,
	as: CastInto["as"]
): { readonly value: Expr; readonly type: InputColumnType } => {
	if (as === "write") {
		return {
			value: writeValue(w, value, from, to),
			type: { kind: "fixed", type: to, sqlType: w.cx.typeRef(to) }
		}
	}
	/** A domain value compares as its base, so only a base type or typmod that differs is cast. */
	const toBase = w.cx.baseTypeRef(to)
	const fromBase = w.cx.baseTypeRef(from.type)
	return {
		value: sameTypeRef(fromBase, toBase) ? value : cast(value, toBase),
		type: { kind: "fixed", type: to, sqlType: toBase }
	}
}

/** Where an input's columns are read from: under the statement's scan alias with a relation parameter's array columns
 * named after its input CTE's columns, or under a fresh alias with fresh names. */
type Naming =
	| { readonly kind: "named"; readonly alias: string; readonly keys: FieldColumns<string> }
	| { readonly kind: "fresh" }

/** One field of an input as read, uncast. */
interface FieldRead {
	readonly field: string
	readonly value: Expr
	readonly type: InputColumnType
}

/** The FROM item that reads an input, and how it reads a field by its name; a relation parameter's arrays are its whole
 * heading whichever fields the statement reads, the ones it reads named after the input CTE's columns (`Naming`), in the
 * statement's field order, and then the rest under fresh names, so its placeholders encode every column its facts hold. */
const inputColumns = (
	w: WriteContext,
	input: WriteInput,
	naming: Naming,
	at: string
): { readonly from: FromItem; readonly read: (field: string) => FieldRead } => {
	/** A statement reads the fields of its relation the input carries: a slot's and a carrier's heading are the
	 * relation's, and a described member's head is, which the checker holds it to (`checkMemberHeading`). */
	const heading = heldColumns(input)
	const typeOf = (field: string) => columnType(heading, field)
	const aliasOf = (origin: Parameters<WriteContext["cx"]["relationAlias"]>[0]): string =>
		naming.kind === "fresh" ? w.cx.relationAlias(origin) : naming.alias
	switch (input.kind) {
		case "relation": {
			const origin = { kind: "param", param: input.slot } as const
			const base = (type: ScalarType) => w.cx.baseTypeRef(type)
			const fresh = (columns: Heading) =>
				relationColumns(columns, () => w.cx.supply.column(origin), base, unchecked)
			/** The fields the call computes, which the slot's facts leave out (CallPart), read from the record's row. */
			const call = callFrom(w, input.call)
			const inSlot = heading.filter((c) => !call.computes(c.name))
			const slots = w.cx.member(
				input.slot,
				input.relation,
				() =>
					naming.kind === "named"
						? [
								...naming.keys.pairs.flatMap((p) => {
									if (call.computes(p.field.name)) {
										return []
									}
									const type = typeOf(p.field.name)
									return [
										{
											name: p.field.name,
											type,
											definition: columnDefinition(p.column, base(type)),
											check: baseCheck
										}
									]
								}),
								...fresh(
									inSlot.filter((c) => !naming.keys.pairs.some((p) => p.field.name === c.name))
								)
							]
						: fresh(inSlot),
				at
			)
			const alias = aliasOf(origin)
			const columnOf = new Map(slots[0].columns.map((c) => [c.name, c] as const))
			const rows = arrays(arraysSource(slots), alias)
			return {
				from: call.join(rows),
				read: (field) => {
					const computed = call.read(field)
					if (computed !== undefined) {
						return {
							field,
							value: computed,
							type: { kind: "fixed", type: typeOf(field), sqlType: base(typeOf(field)) }
						}
					}
					const { definition } = columnIn(columnOf, field)
					return {
						field,
						value: col(alias, definition.name),
						type: { kind: "fixed", type: typeOf(field), sqlType: definition.type }
					}
				}
			}
		}
		case "carrier": {
			const alias = aliasOf({ kind: "internal", purpose: "carrier scan" })
			return {
				from: carrierRead(input.carrier, alias),
				read: (field) => {
					const type = typeOf(field)
					return {
						field,
						value: col(alias, carrierField(input.carrier, field).column),
						type: { kind: "fixed", type, sqlType: w.cx.typeRef(type) }
					}
				}
			}
		}
		case "described": {
			const node = input.node
			const lowered = w.cx.lower(node, emptyEnv)
			/** Read as a derived table under the statement's scan alias when it allocated one (r0), otherwise a fresh one. */
			const origin = { kind: "node", node: node.id } as const
			const named = w.cx.freshColumns(outputNames(node.heading), origin)
			const columnOf = new Map(named.map((n) => [n.name, n.column] as const))
			const alias = aliasOf(origin)
			return {
				from: derived(
					namedQuery(
						lowered,
						named.map((n) => n.column)
					),
					alias,
					false
				),
				read: (field) => {
					return {
						field,
						value: col(alias, columnIn(columnOf, field)),
						type: { kind: "unfixed", type: typeOf(field) }
					}
				}
			}
		}
	}
}

/** Reads an input as a query of its fields (ReadOptions).
 *
 * How a write statement reads its member.
 *
 * A member reaches a write statement in one of three forms, and the form decides what the statement must do itself:
 *
 * - relation: an enumerated member (an array, or a Stream collected on the host), read through its arrays,
 *   `(SELECT pg_catalog.unnest($n::<base type>[]) AS c1, ...) AS r0`, one placeholder per column (sql/print.ts). The
 *   host codec owns its set property and its null ban: it deduplicates complete facts and refuses same-key conflicts,
 *   so "the input is a set without a DISTINCT and the statement never sees a null", and the statement has no
 *   same-key check of its own. Each array's element type is its column's base type, and its column names are
 *   recorded in the statement's member slots.
 * - carrier: a transaction-scoped carrier (carriers/), which nobody normalized on the host.
 * - described: a member described by a query, a node of the write DAG, lowered as a leading CTE of the statement.
 *   It is evaluated once: the check and the INSERT both reference it, so PostgreSQL materializes it once and both
 *   read the same rows.
 *
 * A carrier or a described member is read as a set of facts (factSet), and an insert gates its arbiter INSERT with the
 * same-key check, unless the input's evidence proves it distinct, or unique on the primary key, which elides the
 * corresponding step. The conservative realization never supplies a proof;
 * keyUniqueByEvidence reads one from the write DAG's immediate-evidence keys, and distinctByEvidence one from the
 * physical keys of the member as the optimized artifact lowers it.
 *
 * A read of no field is the unit relation: it reads the unit marker, one row of no field for each fact the input holds, `SELECT DISTINCT true FROM
 * pg_catalog.generate_series(1::bigint, $n::bigint) AS r0` for a relation parameter, $n its count, so its input CTE
 * lists no column and an insert over it assigns none. */
export const readInput = (
	w: WriteContext,
	input: WriteInput,
	options: Extract<ReadOptions, { readonly kind: "input" }>,
	at: string
): InputRead => {
	const read = readTargets(w, input, options, at)
	return { select: select(inputSet(input, read.targets, read.types, read.from)), types: read.types }
}

/**
 * The key generations of `relation` (ir/law.ts FieldWriting keyGenerated) an input's `carried` fields leave out: none
 * for a slot's facts, which the host fills them on (write/normalize), and each one a described member's head leaves out,
 * a query entry's head stating its relation's caller fields alone.
 */
export const uncarriedKeyGenerations = (
	relation: RelationInfo,
	carried: ReadonlyArray<LawField>
): ReadonlyArray<LawField> =>
	relation.primary.fields.filter((f) => f.writing.kind === "keyGenerated" && !carried.includes(f))

/**
 * An input's read `read` with the key generations it leaves out, `generations`, as two CTEs: the read under a name of
 * its own, its columns `carried` then the columns `passed`, and `into.name` reading it again beside each key
 * generation, its generation over the carried fields it reads (statement.ts requestedValue), the value the host fills
 * on a slot's facts and the key's CHECK holds, then each passed column as it is, an exact deletion's zero signs
 * (`readOperand`), so every statement over the input reads each fact's whole key, its key generations among it, as it
 * reads a slot's. The second reads the first's every column, a set's whole heading, so it is keyed.
 */
export const keyGeneratedRead = (
	w: WriteContext,
	relation: RelationInfo,
	read: Select | OperandSelect,
	carried: FieldColumns<string>,
	passed: ReadonlyArray<string>,
	into: { readonly name: string; readonly columns: FieldColumns<string> }
): readonly [Cte, Cte] => {
	const scanned = w.cx.supply.relation({ kind: "internal", purpose: "carried input" })
	const fields = carried.pairs.map((p) => p.field)
	const value = requestedValue(w, relation, fields, (f) => col(scanned, carried.of(f)))
	return [
		cte(scanned, namedBody(read, namesOrUnit([...carried.columns, ...passed]))),
		cte(
			into.name,
			namedBody(
				select(
					provedCore(
						"keyed",
						[
							...into.columns.pairs.map((p) => target(value(p.field))),
							...passed.map((c) => target(col(scanned, c)))
						],
						[cteRef(scanned)],
						[]
					)
				),
				[...into.columns.columns, ...passed]
			)
		)
	]
}

/** Reads an input as an operand of the set operation that deduplicates it, an exact deletion's EXCEPT: no DISTINCT and
 * no claim, its rows as they come. Where the operation compares rows as facts (`compared` "facts"), it is a fact
 * operand (ir/compare.ts factOperand), each float field's being -0 after its fields, so two rows that differ only in a
 * zero's sign are two facts to it, where its own comparison, PostgreSQL's equality, holds them one. */
export const readOperand = (
	w: WriteContext,
	input: WriteInput,
	options: ReadOptions,
	compared: "rows" | "facts",
	at: string
): OperandRead => {
	const { from, targets, types: columnTypes } = readTargets(w, input, options, at)
	const columns = factColumns(targets, columnTypes)
	if (compared === "rows" || !isNonEmpty(columns)) {
		return { body: core(targets, [from], []), signs: 0 }
	}
	const operand = factOperand(columns)
	return { body: core(operand.targets, [from], []), signs: operand.signs }
}

/** An input's columns read at `targets`, each of its type in `columnTypes`, in order, as facts' columns (ir/compare.ts
 * FactColumn): none for a read of no field, whose one target is the unit marker. */
const factColumns = (
	targets: NonEmptyReadonlyArray<Target>,
	columnTypes: ReadonlyArray<InputColumnType>
): ReadonlyArray<FactColumn> =>
	columnTypes.flatMap((t, at) => {
		const read = targets[at]
		return read === undefined ? [] : [{ target: read, type: t.type }]
	})

/** An input's columns read for `options`, each cast into its field's type as `options.into` says. */
const readTargets = (
	w: WriteContext,
	input: WriteInput,
	options: ReadOptions,
	at: string
): {
	readonly from: FromItem
	readonly targets: NonEmptyReadonlyArray<Target>
	readonly types: ReadonlyArray<InputColumnType>
} => {
	const { from, read: readField } = inputColumns(
		w,
		input,
		options.kind === "input"
			? { kind: "named", alias: options.alias, keys: options.keys }
			: { kind: "fresh" },
		at
	)
	const into = options.into
	const read = options.fields.map((field) => {
		const r = readField(field.name)
		return castInto(w, r.value, r.type, field.type, into.as)
	})
	const targets = isNonEmpty(read) ? mapNonEmpty(read, (r) => target(r.value)) : unitTargets
	return { from, targets, types: read.map((r) => r.type) }
}

/**
 * An input's read as a set of facts: under the guarantee the input carries that no row repeats, or made one by fact
 * identity when it carries none (ir/compare.ts factSet), so two rows that differ only in a float's zero sign are two
 * facts, which the same-key check then refuses as two facts of one key, and a lone -0 is the fact written. A relation
 * input's facts are KeyNormalized: the host codec made them a set by identity and refused two at one key, and the read
 * takes every column of its arrays, so its rows repeat nothing (`input`). A carrier's or a described member's rows are
 * a set only when the physical analysis of the member proved them distinct (`certified`, distinctByEvidence), a key
 * under PostgreSQL's equality, at which no two rows differ only in a zero's sign either; nobody normalized them
 * otherwise.
 */
const inputSet = (
	input: WriteInput,
	targets: NonEmptyReadonlyArray<Target>,
	columnTypes: ReadonlyArray<InputColumnType>,
	from: FromItem
): SetCore => {
	switch (input.kind) {
		case "relation":
			return provedCore("input", targets, [from], [])
		case "carrier":
		case "described":
			return input.proof.distinct
				? provedCore("certified", targets, [from], [])
				: factsOf(targets, columnTypes, from)
	}
}

/** The rows of an input read at `targets` over `from` as a set of facts (factSet), each column of its type in `columnTypes`, in
 * order: a read of no field is the unit relation's, its one marker no float. */
const factsOf = (
	targets: NonEmptyReadonlyArray<Target>,
	columnTypes: ReadonlyArray<InputColumnType>,
	from: FromItem
): SetCore => {
	const columns = factColumns(targets, columnTypes)
	return isNonEmpty(columns) ? factSet(columns, [from], []) : distinctCore(targets, [from], [])
}

/** Reads an input under a fresh alias, uncast: the FROM item and each field as read, for a statement that only compares
 * them, a query entry's precheck. */
export const readInputFields = (
	w: WriteContext,
	input: WriteInput,
	at: string
): { readonly from: FromItem; readonly read: (field: string) => FieldRead } =>
	inputColumns(w, input, { kind: "fresh" }, at)

/** The proof that a described member is unique on the primary key `key` by the write DAG's evidence: some logical key
 * of its node, its proof holding in the transaction context (`step` 6), is a subset of `key` by a column of each of its
 * classes (ir/keys.ts heldKey), so two distinct rows
 * agreeing on `key` would agree on that key; or nothing proved. This is the proof that a described member projects a
 * key of a stored relation.
 *
 * The logical keys describe the member's values before the statement casts them into the relation's types, and a
 * member column typed only compatibly changes value under that cast, such as numeric(12,4) into numeric(10,2), where
 * 1.001 and 1.002 both become 1.00. So a logical key proves the cast member unique only when every one of
 * its columns already has its field's base type and typmod, so the cast cannot change it; a domain's or a
 * refinement's domain only checks a value and never changes it. Otherwise the proof does not hold and the same-key
 * check stays: an elision fires only with its evidence. */
export const keyUniqueByEvidence = (node: RelNode, relation: RelationInfo): KeyUniqueness => {
	const key = keyFieldNames(relation.primary)
	for (const claim of node.meta.logicalKeys) {
		if (
			contextAdmits("transaction", claim.proof.context) &&
			heldKey(claim.choices, (f) => key.includes(f) && castKeeps(node.heading, relation, f)) !==
				undefined
		) {
			return { kind: "proved", proof: claim.proof }
		}
	}
	return { kind: "unproved" }
}

/** Whether a described member holds no repeated row, so its read needs no SELECT DISTINCT.
 * The proof is physical, not logical: the member is lowered under the write's duplicate-elimination
 * placement (`writeFacts`), and some physical key of its rows as realized there, such as the primary
 * key of a stored relation it projects, lies within its fields whose cast into the relation cannot change a value, so
 * two rows distinct before the cast stay distinct after it. Without such a key the read keeps its DISTINCT. */
export const distinctByEvidence = (
	facts: ShapeFacts,
	node: RelNode,
	relation: RelationInfo
): boolean => {
	if (!contextAdmits("transaction", node.meta.context)) {
		return false
	}
	const kept = node.heading.map((c) => c.name).filter((f) => castKeeps(node.heading, relation, f))
	return facts.keyedBy(node, kept) !== undefined
}
