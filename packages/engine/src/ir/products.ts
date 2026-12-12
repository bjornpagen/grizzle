import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import type * as Result from "@bjornpagen/grizzle-text/base/result"
import type { MatchFlags } from "@bjornpagen/grizzle-text/regex/parse"
import type { InputKey } from "#compiler/core/certificate.ts"

/** The rows of a filled input as core states them (core/certificate.ts InputKey `filled`), which FilledRows is. */
type InputFilledRows = Extract<InputKey, { readonly kind: "filled" }>["rows"]
import type { ClockUnit } from "#compiler/core/clock.ts"
import type { EncodingFailure } from "#compiler/core/errors.ts"
import { grizzleFieldName } from "#compiler/core/field-name.ts"
import {
	type DomainName,
	type LawId,
	ParamId,
	type RelationIdent,
	type SchemaFingerprint,
	type StoredRelationName
} from "#compiler/core/ids.ts"
import { formatLoc, type SourceLoc } from "#compiler/core/loc.ts"
import type { Direction } from "#compiler/core/order.ts"
import type { PlaceholderTypes } from "#compiler/core/prepared.ts"
import { hostMapMaxEntries, type TextsId, textsId } from "#compiler/core/text.ts"
import type { BoundParam, MeasuredArray, ParamText } from "#compiler/core/wire.ts"
import type { Certificate } from "#compiler/ir/certificate.ts"
import type { Int8Type } from "#compiler/ir/clock.ts"
import type { SchemaDesc } from "#compiler/ir/desc.ts"
import type { TemplateContext } from "#compiler/ir/evidence.ts"
import type { FamilyKey, LawIndexRequest, NormalizedLaw } from "#compiler/ir/law.ts"
import type { Heading, RootedDag, ValidDag } from "#compiler/ir/rel.ts"
import { type ScalarType, wildcardText } from "#compiler/ir/scalar.ts"
import type { StratumAt } from "#compiler/ir/stratum.ts"
import type { Comment, EmittedText, ManifestAlterRole, RoleSetting } from "#compiler/sql/ast.ts"
import type { CarrierName } from "#compiler/sql/naming.ts"
import type { ReadPlan } from "#compiler/sql/plan.ts"
import type {
	AccessIndexRequest,
	AccessKeys,
	AccessUse,
	IndexRows,
	WorkloadIndexMethod
} from "#compiler/sql/requests.ts"

/**
 * Codec products ("codec"). Codecs are straight-line closures with no eval.
 * Encoder: one host value to its text-form parameter.
 */
export type Encoder = (value: unknown) => Result.Result<ParamText, EncodingFailure>

/** A fact as the host holds it: each field's value by the field's name. */
export type FactRecord = { readonly [field: string]: unknown }

/**
 * A column of facts: each fact's value of one field, fact `i`'s read `at(i)`: an admitted value (scalar/values/identity.ts
 * admitValue), a string, a bigint or any other host value the caller stated shared with the caller, never copied, in
 * admission's array, read through normal facts' order index (codec/facts.ts PlacedColumn); or a value the host computed
 * of each fact, held as it is sent (codec/facts.ts DigestColumn).
 */
export interface FactsColumn<V> {
	readonly length: number
	readonly at: (index: number) => V
}

/** A column of any field's values (`FactsColumn`). */
export type ValuesColumn = FactsColumn<unknown>

/**
 * A field of a fact's identity (scalar/values/identity.ts AdmittedFact): its name and its values' canonical text
 * (canonicalText); two facts' identities are compared field by field in field-name order, each by the code point
 * order of those texts. A field whose values are put in that order by an order of their own (identity.ts CarrierOrder
 * `ordered`: values that are their own texts, or integers) is compared by it, spelling no text; any other is compared
 * by its texts, spelled once each where its facts are admitted (NormalFacts `texts`). One order spells its values one
 * way, so two fields of one order compare by it.
 */
export type IdentityField =
	| {
			readonly kind: "ordered"
			readonly name: string
			readonly text: (value: unknown) => string
			readonly order: (a: unknown, b: unknown) => -1 | 0 | 1
	  }
	| { readonly kind: "spelled"; readonly name: string; readonly text: (value: unknown) => string }

/**
 * An identity field of normal facts with its values as the facts were admitted (`values`) and, a `spelled` field, their
 * canonical texts, each worked out once there (`texts`): what two facts' identities are compared by, whatever a later
 * fill writes in the facts' own column of the field (NormalFacts `columns`).
 */
export type IdentityColumn =
	| {
			readonly field: Extract<IdentityField, { readonly kind: "ordered" }>
			readonly values: ValuesColumn
	  }
	| {
			readonly field: Extract<IdentityField, { readonly kind: "spelled" }>
			readonly values: ValuesColumn
			readonly texts: FactsColumn<string>
	  }

declare const normalFactsBrand: unique symbol

/**
 * Facts in normal form over one heading, held as columns: `count` facts, each field's values in one column by the
 * field's name, fact `i` the values at `i` of every column, and no object of any one fact; each column a view of
 * admission's snapshot through one order index (codec/facts.ts), so no value is held twice. The facts are distinct by
 * identity, their `identity` columns' values as admitted (IdentityColumn), and in its order, canonical order; a column
 * beside them (a key generation the host filled, a count a slot carries at its start or its fill drew) is no part of a
 * fact's identity, and an identity column keeps the admitted values whatever a fill writes in the facts' own column. A
 * ChangeSet's facts are normalized once on the host and then encoded for every statement that binds them, each
 * placeholder handed its column as it is (codec/recordset.ts normalArray), and a relation parameter's once per
 * execution: normalizing them again would admit every value again, find no repeat and keep the order, so a holder of
 * normal facts never normalizes them again.
 *
 * Branded: codec/facts.ts mints it, of columns it sorted and deduplicated by identity, so the facts are a set in
 * canonical order by construction, and no other value stands where normal facts are taken.
 */
export interface NormalFacts {
	readonly count: number
	readonly identity: ReadonlyArray<IdentityColumn>
	readonly columns: ReadonlyMap<string, ValuesColumn>
	readonly [normalFactsBrand]: true
}

/**
 * A relation input's column whose array PostgreSQL would refuse to receive, so the input is refused before any SQL is
 * sent, which the shell raises as InputTooLarge. `input` names the relation parameter or the written relation, `column`
 * its field, and `excess` the bound its array in the array binary format (codec/binary.ts measuredArray) passes.
 */
export interface LiteralBound {
	readonly _tag: "LiteralBound"
	readonly input: string
	readonly column: string
	readonly excess: ArrayExcess
}

/**
 * The bound of PostgreSQL's a column's array passes, each found before the array is allocated (codec/binary.ts):
 *
 * - elements: its `count` elements, past the most array_recv reads, `limit` (core/wire.ts maxArrayElements), whatever its bytes;
 * - message: its bytes, past the longest message PostgreSQL reads, `limit` (messageMaxBytes), so no placeholder carries
 *   it;
 * - memory: the `bytes` of the array array_recv builds of it, each element as its receive function holds it, aligned,
 *   with the array's header, past the largest allocation, `limit` (core/wire.ts maxArrayHeldBytes).
 */
export type ArrayExcess =
	| { readonly kind: "elements"; readonly count: number; readonly limit: number }
	| { readonly kind: "message"; readonly limit: number }
	| { readonly kind: "memory"; readonly bytes: number; readonly limit: number }

/**
 * A relation input of more rows than its COPY stage numbers, refused before any of its bytes is written, which the shell
 * raises as InputTooLarge: a stage numbers its rows by its ordinal column, an int4 as generate_subscripts delivers the
 * Bind form's (codec/binary.ts copyRows), so `count` rows past `limit` (core/integers.ts int4Max) have no ordinal.
 * `input` names the member.
 */
export interface StageBound {
	readonly _tag: "StageBound"
	readonly input: string
	readonly count: number
	readonly limit: number
}

/**
 * A relation input no statement can carry, refused before any of its bytes is read: the statement that carries it, its
 * write's whole input or, for a nested write, one row of it, would send a Bind message of at least `bytes` with its
 * placeholders (codec/recordset.ts ReadRelation), past the longest message PostgreSQL reads, `limit` bytes
 * (messageMaxBytes), which the shell raises as InputTooLarge. `input` names the member.
 */
export interface MessageBound {
	readonly _tag: "MessageBound"
	readonly input: string
	readonly bytes: number
	readonly limit: number
}

/**
 * A call that states more facts than the host holds of one call (core/text.ts hostMapMaxEntries, FactTally), refused
 * as the fact that takes it past is read, which the shell raises as InputTooLarge: `count`, the facts it had stated
 * then, past `limit`.
 */
export interface FactsBound {
	readonly _tag: "FactsBound"
	readonly count: number
	readonly limit: number
}

/** The FactsBound of a call that had stated `count` facts when it passed hostMapMaxEntries. */
export const factsBoundAt = (count: number): FactsBound => ({
	_tag: "FactsBound",
	count,
	limit: hostMapMaxEntries
})

declare const keyNormalizedBrand: unique symbol

/**
 * A write member slot's normal facts once they passed their relation's key check on the host: no two of them share a
 * key with different identities. That is what a member input's `normalized` proof (write/insert/input.ts
 * inputGuarantees) says of the rows its statements read, so a member placeholder takes these and nothing weaker.
 * Branded: the write's normalization (write/normalize/normalize.ts normalizeChangeSet) mints it, after its key check
 * and nowhere else.
 */
export type KeyNormalized = KeyedFacts & { readonly [keyNormalizedBrand]: true }

/**
 * A member slot's normal facts with the binary array of each of its bytes columns, by field, each measured once for the
 * whole write from its facts' values (codec/binary.ts measuredArray), carried by every placeholder of that column
 * (codec/recordset.ts memberArray) and written once for all of them, so a value is copied once however many statements
 * read its member.
 */
export type KeyedFacts = NormalFacts & { readonly binary: ReadonlyMap<string, MeasuredArray> }

/**
 * An array encoder over normal facts of kind `F`: of the facts written as a statement's arrays over the columns its
 * placeholders of one input share, the array at `part` alone (codec/recordset.ts normalArray), so each placeholder
 * writes its own array once and no placeholder's encoding is kept for another's.
 */
type ArrayEncoder<F extends NormalFacts> = (
	facts: F,
	part: number
) => Result.Result<BoundParam, LiteralBound>

/** MemberEncoder: a member slot's key-normalized facts to one of its arrays. */
export type MemberEncoder = ArrayEncoder<KeyNormalized>

/** RelationEncoder: a relation parameter's input, normalized once per execution, to one of its arrays. */
export type RelationEncoder = ArrayEncoder<NormalFacts>

/**
 * The compiler's products.
 *
 * The products are separate instead of all being called a statement: OwnedSchema, CheckedTheory, LogicalQuery,
 * LoweredProgram, ProgramAccess, InstallationManifest and ProgramArtifacts. A semantic fingerprint is none
 * of a PostgreSQL OID, a server statement's name, a server plan, or a snapshot; each product names the identity it
 * carries.
 *
 * The IR depends only on the kernel, so the products do not name the SQL AST (sql/) or the codecs (codec/): an emitted
 * statement is its text plus parameter slots, and the DDL of a physical object is a type parameter the physical
 * package instantiates with its SQL statements. Encoder is declared here, as the codecs' specification.
 *
 * Canonical fields, closed facts, declarations, stable source locations.
 */
export interface OwnedSchema {
	readonly desc: SchemaDesc
	readonly fingerprint: SchemaFingerprint
}

/** A field-compatibility class: fields union-find proved compatible. */
export interface CompatibilityClass {
	readonly fields: ReadonlyArray<string>
}

/** Field compatibility, normalized laws, the DAG they lower in, and directed dependencies. */
export interface CheckedTheory {
	readonly schema: SchemaFingerprint
	readonly classes: ReadonlyArray<CompatibilityClass>
	readonly laws: ReadonlyArray<NormalizedLaw>
	/** The nodes and expressions the theory and its law model lower, in one DAG: no law's violation query, which only
	 * laws/model/violations.ts writes. */
	readonly dag: ValidDag
	/** Relation dependencies: each relation and the relations its laws read. */
	readonly dependencies: Readonly<Record<string, ReadonlyArray<string>>>
}

/**
 * A declared parameter: a relation parameter of a heading, a scalar parameter of a type, a pattern parameter of its
 * flags (Text.patternParam), whose source a call states and the read admits where its parameters are read, bound as the
 * ARE of its admitted IR, or a scalar parameter of an int8 type its served member binds to the database's clock, read in `unit` (ir/clock.ts ClockBinding), whose
 * placeholder the lowering prints as the reading itself, so no call supplies it.
 */
export type ParamDecl = { readonly id: ParamId; readonly name: string } & (
	| { readonly kind: "relation"; readonly heading: Heading }
	| { readonly kind: "scalar"; readonly type: ScalarType }
	| { readonly kind: "pattern"; readonly flags: MatchFlags }
	| { readonly kind: "clock"; readonly type: Int8Type; readonly unit: ClockUnit }
)
export type RelationParamDecl = Extract<ParamDecl, { readonly kind: "relation" }>

/** A scalar parameter: one a call supplies, or one its served member binds to the database's clock. */
export type ScalarParamDecl = Extract<ParamDecl, { readonly kind: "scalar" | "clock" }>

/** A parameter a call supplies: a relation, a scalar or a pattern parameter, never one its member binds to the clock. */
export type CallerParamDecl = Exclude<ParamDecl, { readonly kind: "clock" }>

/** A parameter a call supplies whose value is bound as the call states it: a relation or a scalar parameter. */
export type ValueParamDecl = Extract<ParamDecl, { readonly kind: "relation" | "scalar" }>

/**
 * A parameter a ChangeSet declares: any but a pattern parameter, which only a read takes (write/frontend/compile.ts
 * refuses one where its members' declarations merge).
 */
export type WriteParamDecl = Exclude<ParamDecl, { readonly kind: "pattern" }>

/** A parameter its served member binds to the database's clock. */
export type ClockParamDecl = Extract<ParamDecl, { readonly kind: "clock" }>

/** Whether a parameter is one a call supplies (CallerParamDecl): every one but one its member binds to the clock. */
const supplied = <P extends ParamDecl>(p: P): p is Exclude<P, ClockParamDecl> => p.kind !== "clock"

/** The parameters of `params` a call supplies (CallerParamDecl), in their order. */
export const callerParams = <P extends ParamDecl>(
	params: ReadonlyArray<P>
): ReadonlyArray<Exclude<P, ClockParamDecl>> => params.filter(supplied)

/** The parameters of `params` their member binds to the database's clock (ClockParamDecl), in their order. */
export const clockedParams = (params: ReadonlyArray<ParamDecl>): ReadonlyArray<ClockParamDecl> =>
	params.flatMap((p) => (p.kind === "clock" ? [p] : []))

/**
 * The columns a parameter binds: a relation parameter's heading, a scalar parameter's one column, named by it, a pattern
 * parameter's its ARE's, a text of no refinement.
 */
export const paramColumns = (p: ParamDecl): Heading => {
	switch (p.kind) {
		case "relation":
			return p.heading
		case "pattern":
			return [{ name: grizzleFieldName(p.name), type: wildcardText }]
		case "scalar":
		case "clock":
			return [{ name: grizzleFieldName(p.name), type: p.type }]
	}
}

/**
 * The scoped relational and scalar DAG with exact headings and binding semantics, its root first among its DAG's roots.
 */
export interface LogicalQuery {
	readonly dag: RootedDag
	readonly params: ReadonlyArray<ParamDecl>
}

/** The public view of a lowered program: the optimized artifact's statement texts. */
export interface LoweredProgram {
	readonly statements: ReadonlyArray<string>
}

export type StatementRole =
	| "main"
	| "headingGroup"
	| "attachment"
	| "probe"
	| "member"
	| "readBack"
	| "call"
	| "carrier"

/**
 * A page placeholder every window fills from its size: the most rows the window delivers, which its rows statement's
 * LIMIT and an attachment's statement bound the window's rows by (lower/shapes/page/seek.ts CountSlot).
 */
export interface SizeFill {
	readonly kind: "size"
}

/**
 * A page placeholder only an anchored window fills: the boundary value of one comparator, its anchor key's value at
 * that position as its comparator's codec writes it (lower/shapes/page/seek.ts BoundarySlots).
 */
export interface BoundaryFill {
	readonly kind: "boundary"
	readonly position: number
	readonly field: string
}

/**
 * A page placeholder only a positioned window fills: its position, the count of rows of the completed order before the
 * window, which its rows statement's OFFSET skips (lower/shapes/page/seek.ts CountSlot).
 */
export interface OffsetFill {
	readonly kind: "offset"
}

/**
 * What fills one page placeholder: a size fill, or, in an anchored window's statement, a boundary, or, in a positioned
 * window's, its offset.
 */
export type PageFill = SizeFill | BoundaryFill | OffsetFill

/**
 * Which of a stratum's rows of a relation the host fills a placeholder carries, each set in its own layout:
 * - `walked`: the rows its nested writes' walk fills, in their sent layout (write/family/nesting.ts sentLayout);
 * - `fresh`: the members of the fresh groups of one counted family, `family` its key (ir/law.ts familyKey), as the
 *   stratum's fresh fill draws them (runtime/write/bind.ts freshOwners): each member's key and every column the family
 *   draws on it, in its fresh layout (write/program/decide.ts freshLayoutOf). A group is fresh where the stratum
 *   inserts its owner and stores none of its members, so the host holds it whole.
 */
export type FilledRows =
	| { readonly kind: "walked" }
	| { readonly kind: "fresh"; readonly family: FamilyKey }

/** The rows a stratum's nested writes' walk fills (`FilledRows` walked). */
export const walkedRows: FilledRows = Object.freeze({ kind: "walked" })

/**
 * The key of a stratum's set of filled rows of a relation (`FilledRows`), which a statement's placeholders of them send
 * (lower/conservative/context.ts, runtime/write/bind.ts sources): its stratum, its relation and which rows it holds,
 * as one identity (core/text.ts textsId).
 */
export const filledRowsKey = (
	stratum: number,
	relation: StoredRelationName,
	rows: InputFilledRows
): TextsId =>
	textsId(
		rows.kind === "walked"
			? [String(stratum), relation, "walked"]
			: [String(stratum), relation, "fresh", rows.family]
	)

/**
 * The identity of an input of the call whose rows a key reads (core/certificate.ts InputKey), one id per input, by
 * which a borrow statement reads its arrays and a call's facts name it: a declared relation parameter's own id, a
 * member slot's reserved slot id (ir/slots.ts), and a stratum's filled rows' id in a space of its own, `rows:` and their
 * key (`filledRowsKey`), length-prefixed, which no declared parameter's name and no member slot's spelling takes. It is
 * read one way: the input is carried as itself, never decoded from its id.
 */
export const inputId = (input: InputKey): ParamId => {
	switch (input.kind) {
		case "parameter":
			return input.param
		case "member":
			return input.slot
		case "filled":
			return ParamId(
				`rows:${filledRowsKey(input.stratum, input.relation, input.rows)
					.texts.map((text) => `${text.length}:${text}`)
					.join("")}`
			)
	}
}

/**
 * What fills one placeholder of a statement spec, decided where the lowering allocated it, with its encoder. For a
 * scalar or relation parameter, `param` is the declared ParamId, which is the parameter's declared name and the key of
 * its host value (check/params.ts). A member slot is a write's enumerated member input (write/insert/input.ts); a page
 * placeholder is one only the page compiler allocates, and has no encoder: the page runtime binds its fill's text
 * (adapter/page/execute.ts), a size and an offset as the decimal digits of a bigint, `$n::bigint`, and a boundary as the
 * text its anchor's key value encodes to.
 *
 * A relation input's placeholders in one statement, one per array, each carry an encoder over the columns
 * they share and their `part`, the position of their array among the input's arrays: a binder writes each
 * placeholder's array by its own encoder at its part (runtime/write/bind.ts), the input's facts encoded once in all.
 * A write statement's admission's placeholder (lower/conservative/types.ts AdmissionParamSlot) is the declared
 * parameter's placeholder it admits, which every execution of the statement binds whole.
 */
export type ParamSlot =
	| DeclaredSlot
	| {
			readonly kind: "member"
			readonly slot: ParamId
			readonly part: number
			readonly encode: MemberEncoder
	  }
	| {
			/** A column of a stratum's host-filled rows of `relation` (`FilledRows`), in their layout, which the binding
			 * encodes as a family statement's rows. */
			readonly kind: "nestedRows"
			readonly stratum: StratumAt
			readonly relation: StoredRelationName
			readonly rows: FilledRows
			readonly part: number
	  }
	| { readonly kind: "admission"; readonly admits: DeclaredSlot }
	| { readonly kind: "lock"; readonly text: ParamText }
	| { readonly kind: "page"; readonly fill: PageFill }

/** A declared parameter's placeholder with its encoder: a scalar's text codec, or a relation's array encoder. */
export type DeclaredSlot =
	| { readonly kind: "scalar"; readonly param: ParamId; readonly encode: Encoder }
	| {
			readonly kind: "relation"
			readonly param: ParamId
			readonly part: number
			/** Over the parameter's input, normalized once per execution: every statement encodes one set. */
			readonly encode: RelationEncoder
	  }

/** A placeholder of a write's statement: a declared parameter, a member slot, nested rows, the admission's or a lock
 * kind's rank, never a page fill. */
export type WriteSlot = Exclude<ParamSlot, { readonly kind: "page" }>

/**
 * A statement's rows are its output texts, one per column of its heading (and, after a rows statement's heading, one
 * per fused attachment column): a read's are decoded by the value's decoder (core/decoder.ts), a write's by the write
 * program's outcome (runtime/write/outcome.ts).
 */
export interface StatementSpec<S = ParamSlot> {
	/** The emitted text; placeholder $n is paramSlots[n - 1]. */
	readonly sql: EmittedText
	/** The type of each of its placeholders, in number order (sql/print.ts PrintedStatement). */
	readonly types: PlaceholderTypes
	/**
	 * The plan `sql` was bound with (sql/bind.ts): every stored read it makes and how it is reached, each index it
	 * reads through still a request, which the installation resolves once it plans its indexes and prints as the
	 * advice the statement's transaction sends (sql/advice.ts). Compile-time alone: no served record holds it.
	 */
	readonly plan: ReadPlan<AccessIndexRequest>
	readonly paramSlots: ReadonlyArray<S>
	readonly heading: Heading
	readonly role: StatementRole
}

/**
 * Stable SQL, positional codecs, expected native types: the optimized artifact, the one an execution runs, for the
 * context it was compiled for.
 */
export interface ProgramArtifacts<S = ParamSlot> {
	readonly kind: "query" | "ordered" | "write"
	readonly context: TemplateContext
	readonly optimized: ReadonlyArray<StatementSpec<S>>
	readonly certificates: ReadonlyArray<Certificate>
}

export interface CarrierDecl {
	readonly name: CarrierName
	readonly heading: Heading
}

export interface AccessKey {
	readonly field: string
	readonly dir: Direction
}

/**
 * What a workload program's predicates, joins, seeks and approximate retrievals ask of an index.
 *
 * An access path names one relation, an access method and the key columns in index order, with the direction of each.
 * Its `use` is the use family that produced it. A path is the access request a bound statement's plan makes of its
 * relation (sql/bind.ts, sql/plan.ts), read as a path (physical/access/paths.ts pathOf); equal paths of the workload's
 * programs become one IndexRequest with role `access` (physical/access/paths.ts). The binding decides which paths
 * exist: each read it binds through an index asks one.
 */
export interface AccessPath {
	readonly relation: string
	/**
	 * A derived relation's stored table takes workload indexes like any relation; the installer passes them on
	 * only where it installs the view.
	 */
	readonly derived: boolean
	readonly method: WorkloadIndexMethod
	/** Its keys in index order, those it binds by equality, then those past them (sql/requests.ts AccessKeys). */
	readonly keys: AccessKeys<AccessKey>
	readonly use: AccessUse
	/** The rows of the index the read asks, a partial index's by its predicate's text (sql/requests.ts IndexRows). */
	readonly rows: IndexRows<string>
}

/**
 * A workload program's access: the paths its reads and writes go through, each once in canonical order. The snapshot
 * records each program's, and DbLayer.make and `grizzle check` compare a workload's with the snapshot's, so a program
 * whose access moved is named before it runs.
 */
export interface ProgramAccess {
	readonly paths: ReadonlyArray<AccessPath>
}

/** Each login's workload programs' access, by login name, then by program name. */
export type WorkloadAccess = Readonly<Record<string, Readonly<Record<string, ProgramAccess>>>>

/** Every index is justified by a law's maintenance or by the workload's access. */
export type IndexRequest = LawIndexRequest | AccessIndexRequest

/**
 * Who asks index planning for a request (physical/indexes/engine.ts planIndexes), which every refusal of it names:
 * - `program`: a statement a login's served program sends, the program by its login's name and its own, its
 *   Description written at `at` (program/workload/compile.ts servedPrograms);
 * - `routine`: a statement of a routine the installation installs, by its name (physical/install/compile.ts), a judge's
 *   read asked as its law's maintenance (physical/ddl/rules.ts routineRequests);
 * - `lawModel`: the law model itself, a foreign key's reverse lookup (engine.ts reverseRequests), its law the request's
 *   justification.
 */
export type IndexAsker =
	| {
			readonly kind: "program"
			readonly login: string
			readonly program: string
			readonly at: SourceLoc
	  }
	| { readonly kind: "routine"; readonly routine: string }
	| { readonly kind: "lawModel" }

/**
 * A request with the askers it is planned for, one at least: what index planning takes (physical/indexes/engine.ts
 * planIndexes), so no request reaches it, and no refusal of one is written, without the reads that asked for it.
 */
export interface AskedIndexRequest {
	readonly request: IndexRequest
	readonly askedBy: NonEmptyReadonlyArray<IndexAsker>
}

/** An asker as a refusal names it (IndexAsker): a program's statement at its Description's call site, a routine by
 * its name, the law model. */
export const askerText = (asker: IndexAsker): string => {
	switch (asker.kind) {
		case "program":
			return `login ${asker.login}'s program ${asker.program} (${formatLoc(asker.at)})`
		case "routine":
			return `the installed routine ${asker.routine}`
		case "lawModel":
			return "the law model's reverse lookup"
	}
}

type PhysicalState = "needed" | "created" | "building" | "validated" | "trusted"

export type DeployPhase = "setup" | "structure" | "indexes" | "validate" | "publish"

/**
 * Why an object is installed: a law it enforces, the workload's access (its programs' and the roles' write filters'),
 * a declaration it enforces, or, for a derived relation's unique index, the proof of the key it states, by the laws
 * that proof rests on (none for a group key or a set's whole heading), so dropping a law names the proofs it breaks.
 */
export type PhysicalReason =
	| { readonly kind: "law"; readonly law: LawId }
	| { readonly kind: "access" }
	| { readonly kind: "enforcement"; readonly of: string }
	| { readonly kind: "proof"; readonly premises: ReadonlyArray<LawId> }

/**
 * The kinds of physical object an installation manifest holds, in their rank among the objects of one phase: what
 * the physical package installs (physical/obligations/graph.ts), and the migrations ledger a snapshot's manifest adds.
 */
export const physicalKinds = [
	"schema",
	"extension",
	"constant",
	"domain",
	"functionOwner",
	"rowType",
	"declaredFunction",
	"table",
	"secret",
	"replicaIdentity",
	"tableStorage",
	"lawColumn",
	"primaryKey",
	"unique",
	"check",
	"foreignKey",
	"refusalFunction",
	"borrowFunction",
	"clockNow",
	"clockMoved",
	"head",
	"sessions",
	"headStamp",
	"snapshotGuard",
	"sessionFunction",
	"storedTable",
	"uniqueIndex",
	"index",
	"validation",
	"ruleJudge",
	"lawFunction",
	"judgeMarker",
	"lawTrigger",
	"immutableGuard",
	"immutableTrigger",
	"founding",
	"role",
	"decoder",
	"membership",
	"viewSchema",
	"view",
	"worldFunction",
	"policy",
	"rowSecurity",
	"publication",
	"privileges",
	"ledger"
] as const
export type PhysicalKind = (typeof physicalKinds)[number]

/** A physical object: every manifest object is of a PhysicalKind. */
export interface PhysicalObject<Ddl = unknown> {
	readonly kind: PhysicalKind
	readonly ident: string
	readonly ddl: ReadonlyArray<Ddl>
	readonly reasons: ReadonlyArray<PhysicalReason>
	readonly state: PhysicalState
	readonly phase: DeployPhase
}

/** A login default, as `ALTER ROLE <role> SET <setting>` stores it. */
export interface LoginDefault {
	readonly role: string
	readonly setting: RoleSetting
}

/**
 * Login defaults with the queries that ready a session to store them, which a migration runs once, before the first of
 * the defaults it stores or resets: none for the logins' own defaults, and the vector library's load for the search
 * policy's `hnsw.*` settings, which the migration identity can store or reset only once the library is loaded
 * (physical/ddl/roles.ts addWorlds). A query readies its own group's defaults alone, and a group holds one at least.
 */
export interface RoleDefaults<Ddl = unknown> {
	readonly setup: ReadonlyArray<Ddl>
	readonly defaults: NonEmptyReadonlyArray<LoginDefault>
}

/** The ALTER ROLE ... SET that stores a login default. */
export const roleDefaultStatement = (d: LoginDefault): ManifestAlterRole => ({
	kind: "alterRole",
	name: d.role,
	action: { kind: "set", setting: d.setting }
})

/** The statements that install login defaults: each group's setup, then the ALTER ROLE ... SET of each of its
 * defaults, in order. */
export const roleDefaultStatements = <Ddl>(
	groups: ReadonlyArray<RoleDefaults<Ddl>>
): ReadonlyArray<Ddl | ManifestAlterRole> =>
	groups.flatMap((g) => [...g.setup, ...g.defaults.map(roleDefaultStatement)])

/** Every installed object with its justification, and the dependencies between them. */
export interface InstallationManifest<Ddl = unknown> {
	readonly objects: ReadonlyArray<PhysicalObject<Ddl>>
	readonly edges: ReadonlyArray<{ readonly from: string; readonly to: string }>
	/** The logins' defaults, grouped by the queries that ready a session to store them (RoleDefaults). */
	readonly roleDefaults: ReadonlyArray<RoleDefaults<Ddl>>
	readonly publicRevokes: ReadonlyArray<Ddl>
	/** Every installed object's COMMENT, its declared name or identity spelled out (physical/install/comments.ts). */
	readonly comments: ReadonlyArray<Comment>
}

/**
 * What a constraint lives on, as PostgreSQL reports it beside a violation: the table of a table constraint or a unique
 * index (the ErrorResponse's table field), or the domain of a domain constraint (its data type field). PostgreSQL scopes
 * a constraint's name to its table or domain, and grizzle's readable names repeat across owners (every domain's CHECK
 * is `check`, and two tables may declare a row check of one name), so a name is one constraint only under its owner.
 */
export type ConstraintOwner =
	| { readonly kind: "table"; readonly name: RelationIdent }
	| { readonly kind: "domain"; readonly name: DomainName }

/** Each owner's constraint names, by owner, to what the map holds of each (`E`). */
type Owned<E> = Readonly<Record<string, Readonly<Record<string, E>>>>

/**
 * The kind of installed object a table constraint is, which decides how its violation is judged: a CHECK (23514), which
 * the host judges against the rows a statement states; a key's object, a primary key, a UNIQUE, a WITHOUT OVERLAPS or a
 * derived relation's unique index (23505, 23P01); a foreign key (23503); a sealed unit's member's seal trigger, which
 * raises 23503 under its own name (physical/ddl/seal.ts); or a rule's trigger, whose refusal is its rule's query, which no
 * host judges (laws/model/model.ts RuleTrigger).
 */
export type TableConstraintKind = "check" | "unique" | "foreignKey" | "seal" | "trigger"

/**
 * One table constraint as the map holds it: its kind, and every law a violation of it can break, each once, in code
 * point order, so the set is the constraint's whatever order its schema states its laws in.
 */
export type ConstraintEntry = {
	readonly kind: TableConstraintKind
	readonly laws: NonEmptyReadonlyArray<LawId>
}

/**
 * Each owner's constraint names to what a violation names (Owned): a table's constraints and unique indexes under the
 * table, each with its kind (ConstraintEntry), a domain's constraints under the domain, each with its laws. One
 * constraint can serve several laws (a key's unique index under a count's fold and its family's counted law), and a
 * refusal names every one of them, the rules it broke among them. A write statement's refusal raises under the law's
 * identity itself and reports no owner, so it is no entry (write/refusal.ts).
 */
export type ConstraintLaws = {
	readonly tables: Owned<ConstraintEntry>
	readonly domains: Owned<NonEmptyReadonlyArray<LawId>>
}

/**
 * The constraint map a migration folder's meta.json records (deploy/render/folder.ts FolderLaws), by which `grizzle
 * migrate` names the laws a refused statement of the folder breaks: each constraint's laws alone, a table's and a
 * domain's alike, since a refused migration statement is judged against no row.
 */
export type FolderConstraintLaws = {
	readonly tables: Owned<NonEmptyReadonlyArray<LawId>>
	readonly domains: Owned<NonEmptyReadonlyArray<LawId>>
}

/** The entry of constraint `name` under `owner` in a map by owner, when the map holds it. */
const ownedEntry = <E>(owned: Owned<E>, owner: string, name: string): E | undefined => {
	if (!Object.hasOwn(owned, owner)) {
		return undefined
	}
	const named = owned[owner]
	return named !== undefined && Object.hasOwn(named, name) ? named[name] : undefined
}

/** A table constraint `name` of `table` as the map holds it, its kind and laws, when the map holds it. */
export const tableConstraintOf = (
	laws: ConstraintLaws,
	table: RelationIdent,
	name: string
): ConstraintEntry | undefined => ownedEntry(laws.tables, table, name)

/** The laws a folder's constraint `name` of `owner` serves, when its map holds it (FolderConstraintLaws). */
export const folderLawsOf = (
	laws: FolderConstraintLaws,
	owner: ConstraintOwner,
	name: string
): NonEmptyReadonlyArray<LawId> | undefined =>
	ownedEntry(owner.kind === "table" ? laws.tables : laws.domains, owner.name, name)

/** The laws the constraint `name` of `owner` serves, when the map holds it. */
export const lawsOfConstraint = (
	laws: ConstraintLaws,
	owner: ConstraintOwner,
	name: string
): NonEmptyReadonlyArray<LawId> | undefined =>
	owner.kind === "table"
		? ownedEntry(laws.tables, owner.name, name)?.laws
		: ownedEntry(laws.domains, owner.name, name)
