/**
 * A compiled write's binding: what binding one application of it reads besides the call's own values (runtime/write/
 * bind.ts bindWrite), every judgment it would otherwise take from the law model decided once, when the write compiles
 * (write/program/decide.ts decideBinding), and carried in the program as plain data. Binding reads the program and the
 * call's values, and never the law model: what a stratum's appends fill, which facts each slot's statement proposes,
 * and which columns of a written relation are a counted family's count or end.
 */
import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import {
	type ParameterNormalizer,
	parameterNormalizer,
	positionalColumns
} from "#compiler/codec/recordset.ts"
import { carrierSpecOf, paramEncoder } from "#compiler/codec/scalar.ts"
import type { FamilyName } from "#compiler/core/causes.ts"
import type { ParamId, StoredRelationName } from "#compiler/core/ids.ts"
import type { Codebook } from "#compiler/ir/codes.ts"
import type { MemberDesc } from "#compiler/ir/desc.ts"
import type { ExprTable, TypedLiteral } from "#compiler/ir/expr.ts"
import type { FillAt } from "#compiler/ir/fill.ts"
import type { ColumnKey, FamilyKey } from "#compiler/ir/law.ts"
import type { CallerParamDecl, Encoder } from "#compiler/ir/products.ts"
import type { ClosedTable, HeadingColumn } from "#compiler/ir/rel.ts"
import type { ScalarType } from "#compiler/ir/scalar.ts"
import type { StratumAt } from "#compiler/ir/stratum.ts"
import { type ColumnIndex, columnIndex } from "#compiler/runtime/write/cells.ts"
import {
	type CallEvaluator,
	callEvaluator,
	closedLeaf,
	closedNamed,
	type Evaluation,
	type Filler,
	filler,
	type HostEvaluator,
	hostEvaluator,
	type HostFill,
	type StatementFills
} from "#compiler/runtime/write/fill.ts"
import type { LaidLayout, NestedLayoutData } from "#compiler/runtime/write/nesting.ts"
import { type BindGroup, bindGroup, type GroupData } from "#compiler/runtime/write/normalize.ts"
import {
	prepareWitness,
	type WitnessData,
	type Witnessing
} from "#compiler/runtime/write/witness.ts"
import type { PatternReads } from "#compiler/scalar/regex/matcher.ts"
import type { CarrierSpec } from "#compiler/scalar/values/identity.ts"
import type { DrawnBy } from "#compiler/types/changeset/changeset.ts"
import type { StatedIn } from "#compiler/write/frontend/compile.ts"

/**
 * A counted family as binding reads it: its id, its owner and member relations by name, its count by name, the owner's
 * columns its fill draws, and its group, each member field with the owner key field it pairs with, in key order.
 */
export interface CountedFamily {
	readonly id: FamilyName
	readonly owner: StoredRelationName
	readonly member: StoredRelationName
	readonly count: string
	/** The owner's columns its fill draws on every row of the owner it fills (ir/fill.ts groupWritten): its count, its
	 * ends and each generated field over one of them, by key. */
	readonly drawn: ReadonlyArray<ColumnKey>
	readonly group: NonEmptyReadonlyArray<{
		readonly member: HeadingColumn
		readonly owner: HeadingColumn
	}>
}

/**
 * A column of an owner's row that one of its counted families draws: the family's count, or one of its ends, an
 * accumulated field, at its `start` while the family is empty.
 */
export type OwnedColumn =
	| { readonly kind: "count"; readonly family: CountedFamily }
	| {
			readonly kind: "end"
			readonly family: CountedFamily
			readonly name: string
			readonly type: ScalarType
			readonly start: TypedLiteral
	  }

/**
 * A relation the ChangeSet writes as its stated rows are judged (runtime/write/witness.ts JudgedRow): the fields a fact
 * of it states, its caller's, by name; its primary key's fields, by name; its row layout
 * (write/family/statements.ts rowLayout); and each column of it a counted family it owns draws, by column key, the first
 * family in the law model's order that draws it.
 */
export interface JudgedRelation {
	readonly stated: ReadonlyArray<string>
	readonly primary: NonEmptyReadonlyArray<string>
	readonly layout: LaidLayout
	readonly owned: ReadonlyMap<ColumnKey, OwnedColumn>
}

/** A nested write of a stratum that stands an owner's rows: its slot, and their position in its walk, whose counts and
 * ends the fill draws there. */
export interface NestedOwner {
	readonly slot: ParamId
	readonly position: FillAt
}

/** A slot whose facts insert an owner: the words they are stated in (write/frontend/compile.ts StatedIn), which the
 * host reads them into rows of the owner by, a query entry's head its fields under the fields they write; and the
 * counts and ends they carry beside what they state, in the owner's own words whatever words state the rest (insert/
 * input.ts RelationInput `family`), which the host draws and writes back into them, so no field a fact states, by
 * whatever name, is ever taken for a column the fill draws. */
export interface OwnerSlot {
	readonly slot: ParamId
	readonly stated: StatedIn
	readonly family: ReadonlyArray<HeadingColumn>
}

/** An owner a stratum's appends may count: the slots whose facts insert it, and the stratum's nested writes that stand
 * its rows, none where none fills it. A sequence's member is only ever inserted nested, so it inserts from no slot. */
export interface FreshOwner {
	readonly inserting: ReadonlyArray<OwnerSlot>
	readonly nested: ReadonlyArray<NestedOwner>
}

/**
 * A stratum with family statements, as its fresh groups are drawn on the host (runtime/write/bind.ts freshOwners): the
 * member slots its edits append from, each with its relation and the words its facts are stated in; every counted family whose member relation its appends
 * or nested writes reach, in the law model's order, of which an application counts those its members name, with the
 * fresh layout its fresh groups' members are sent in; and each owner of those families, by name.
 */
export interface FreshStratum {
	readonly stratum: StratumAt
	readonly appended: ReadonlyArray<{
		readonly relation: StoredRelationName
		readonly slot: ParamId
		/** The words its facts are stated in (write/frontend/compile.ts StatedIn), which the host reads them into rows of
		 * the member by, as an owner slot's (OwnerSlot `stated`). */
		readonly stated: StatedIn
	}>
	/** Each nested write of the stratum, by its slot, with each relation whose rows it fills. */
	readonly walked: ReadonlyArray<{
		readonly relation: StoredRelationName
		readonly slot: ParamId
	}>
	readonly counted: ReadonlyArray<CountedFamily>
	/** Each counted family's fresh layout (write/program/decide.ts freshLayoutOf), by the family's key: its fresh groups'
	 * members, the stratum's fresh fills draw, as its additions statement reads them. */
	readonly fresh: ReadonlyMap<FamilyKey, LaidLayout>
	readonly owners: ReadonlyMap<StoredRelationName, FreshOwner>
	/** The columns of each relation's rows its fresh fills leave to the statement that writes them, their stamps' and
	 * every generated field over one (write/frontend/compile.ts FreshFill `left`): no row the host holds holds one, and a
	 * group field among them is the call's one value on both sides of its family, which no host match reads. */
	readonly left: StatementFills
}

/**
 * An array member of the ChangeSet, as its call's facts reach it: the name of the member slot its facts travel in, its
 * stratum and operation, and the relation its facts are of as the ChangeSet names it.
 */
export interface ArrayMemberAt {
	readonly slot: string
	readonly stratum: number
	readonly op: MemberDesc["op"]
	readonly relation: string
}

/**
 * The fields of the host rows of `relation` the input at `slot` computes (ir/instant.ts Computed,
 * ChangeSet.insertAllComputed), a nested input's those of its nesting's root,
 * each by its name and its type with its term, which reads the call alone, its declared parameters, its clock and
 * literals, lowered as the host evaluator reads it: the host evaluates each once a call (runtime/write/bind.ts
 * computedValues), so the rows its write states hold the value every row of the call holds there, as the statement
 * that writes them fills it, and a refusal of one is witnessed by its whole key. A term the host does not evaluate, one
 * reading the call's clock among them, leaves its field to the statement, and a witness names it by its `source`.
 */
export interface ComputedFields {
	readonly slot: ParamId
	readonly relation: StoredRelationName
	readonly fields: ReadonlyArray<{
		readonly name: string
		readonly type: ScalarType
		readonly term: ExprTable
		/** What supplies its value where the host does not evaluate its term (types/changeset DrawnBy): the database's
		 * clock where the term reads it, else the statement's evaluation of the call's term. */
		readonly source: Extract<DrawnBy, "clock" | "call">
	}>
}

/** A nested write of a stratum: its slot, and each relation whose rows it fills, by name, as its nesting lays it out. */
export interface NestedAt {
	readonly stratum: StratumAt
	readonly slot: ParamId
	readonly layouts: ReadonlyMap<StoredRelationName, NestedLayoutData>
}

/** A compiled write's binding (see the module's header). */
export interface Binding {
	/** Each array member of the ChangeSet, in its strata's order. */
	readonly members: ReadonlyArray<ArrayMemberAt>
	/** The slot groups, as normalization reads them (runtime/write/normalize.ts GroupData). */
	readonly groups: ReadonlyArray<GroupData>
	/** Each stratum's nested layouts, in the strata's order. */
	readonly nested: ReadonlyArray<NestedAt>
	/** Each stratum whose fresh owners the host counts, in order. */
	readonly fresh: ReadonlyArray<FreshStratum>
	/** Each relation whose stated rows are judged, by name. */
	readonly judged: ReadonlyMap<StoredRelationName, JudgedRelation>
	/** Each input's computed fields, of an input whose rows leave some to the call (ComputedFields). */
	readonly computed: ReadonlyArray<ComputedFields>
	/** What the write's nested walks and fresh fills fill by: the layouts they meet. */
	readonly fill: HostFill
	/** What the fill's evaluator reads. */
	readonly evaluation: Evaluation
	/** What the host judges a refused statement's stated rows by (witness.ts WitnessData). */
	readonly witness: WitnessData
}

/**
 * A parameter a call supplies, as an application admits its value, built once for its write (`prepareBinding`): a
 * relation parameter with the normalizer of its facts, a scalar one with its encoder and its carrier's spec, which a
 * computed field's term reads its admitted value by.
 */
export type AdmittedParam =
	| {
			readonly kind: "relation"
			readonly decl: Extract<CallerParamDecl, { readonly kind: "relation" }>
			readonly normalize: ParameterNormalizer
	  }
	| {
			readonly kind: "scalar"
			readonly decl: Extract<CallerParamDecl, { readonly kind: "scalar" }>
			readonly encode: Encoder
			readonly spec: CarrierSpec
	  }

/** A declared parameter as an application admits it (`AdmittedParam`), under the installation's codes. */
const admittedParam = (decl: CallerParamDecl, codes: Codebook): AdmittedParam => {
	switch (decl.kind) {
		case "relation":
			return {
				kind: "relation",
				decl,
				normalize: parameterNormalizer({
					relation: decl.name,
					slot: { kind: "slot", name: decl.name },
					columns: positionalColumns(decl.heading),
					codes
				})
			}
		case "scalar":
			return {
				kind: "scalar",
				decl,
				encode: paramEncoder(decl.type, decl.name, codes),
				spec: carrierSpecOf(decl.type, codes)
			}
	}
}

/** A binding's closures, built once from its data under the installation's codes: the host's evaluator, the filler the
 * write's nested walks and fresh fills fill by, and the column index every row of the write is laid out by. */
export interface PreparedBinding {
	/** The parameters a call supplies, in their order, each as an application admits its value (`AdmittedParam`). */
	readonly params: ReadonlyArray<AdmittedParam>
	readonly evaluate: HostEvaluator
	/** The evaluator of a computed field's term over the call (ComputedFields). */
	readonly evaluateCall: CallEvaluator
	readonly fill: Filler
	/** Each relation's columns, at the positions a row of it holds them (cells.ts ColumnIndex), which its filler, its
	 * binds and its preview share. */
	readonly columns: ColumnIndex
	/** The slot groups as normalization runs them (normalize.ts bindGroup). */
	readonly groups: ReadonlyArray<BindGroup>
	/** The witness of a refused statement (witness.ts prepareWitness). */
	readonly witness: Witnessing
}

/**
 * The closures of a binding (`PreparedBinding`), built once: where the write compiles, and where a served login loads
 * it, each from the binding's data, the parameters a call supplies (`params`), the installation's codes, its closed table and its table of the patterns its types
 * read, `patterns`, so none is parsed per row.
 */
export const prepareBinding = (
	binding: Binding,
	params: ReadonlyArray<CallerParamDecl>,
	codes: Codebook,
	closed: ClosedTable,
	patterns: PatternReads
): PreparedBinding => {
	const leaf = closedLeaf(closedNamed(binding.evaluation.closed, closed))
	const evaluate = hostEvaluator(leaf, patterns)
	const columns = columnIndex()
	return Object.freeze({
		params: params.map((decl) => admittedParam(decl, codes)),
		evaluate,
		evaluateCall: callEvaluator(leaf, patterns),
		fill: filler(binding.fill, codes, evaluate, columns),
		columns,
		groups: binding.groups.map((g) => bindGroup(g, codes)),
		witness: prepareWitness(binding.witness, binding.groups, codes, closed, patterns)
	})
}
