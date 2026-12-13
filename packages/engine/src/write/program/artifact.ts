import { indices } from "@bjornpagen/grizzle-text/base/array"
import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import type { InputKey } from "#compiler/core/certificate.ts"
import { grizzleFieldName } from "#compiler/core/field-name.ts"
import type { QueryDesc } from "#compiler/ir/desc.ts"
import type { StatementSpec } from "#compiler/ir/products.ts"
import type { Heading } from "#compiler/ir/rel.ts"
import { wildcardText } from "#compiler/ir/scalar.ts"
import type {
	DeclaredParamSlot,
	ProgramDelivery,
	ReadBackAdmission,
	StageFill,
	WriteParamSlot
} from "#compiler/lower/conservative/types.ts"
import type { TaggedPart } from "#compiler/lower/parts.ts"
import type { DeliveredPart, SentStatement, StatementParts } from "#compiler/lower/shapes/index.ts"
import type { SpecifiedArtifact } from "#compiler/lower/template.ts"
import type { StatementRoots } from "#compiler/runtime/lower/tree.ts"
import type {
	FamilyWriteStep,
	SingleStep,
	WholeStep,
	WriteStep
} from "#compiler/runtime/write/steps.ts"
import { plainType } from "#compiler/scalar/native.ts"
import type { Dml, Select, SqlStatement, StageCopy, StagedRead } from "#compiler/sql/ast.ts"
import { emitSelect, emitText, type Emitting } from "#compiler/sql/emit.ts"
import { freshNames, type NameMap, namesPast, type NameSupplyStart } from "#compiler/sql/naming.ts"
import type { WriteCarrier } from "#compiler/write/carriers/carriers.ts"
import type {
	InsertedRows,
	InsertResult,
	WriteStatement
} from "#compiler/write/insert/statement.ts"
import type { SingleStatement, SingleUnits } from "#compiler/write/program/single.ts"
import type { PutStatement } from "#compiler/write/put/statement.ts"

/** A read-back as each of its placed statements names it: its name, its query as the ChangeSet's Description states
 * it, and how its statements' rows combine into its result, by the program it was lowered as. */
export interface ReadBackOf {
	readonly name: string
	readonly query: QueryDesc
	/** Its statement as the runtime runs it, with its spec as placed, and its parts. */
	readonly run: SpecifiedArtifact
}

/** One read-back as the artifact delivers it: its name, its query, and its statement as it reaches the server
 * (`carried`). */
export interface ReadBackDelivery {
	readonly name: string
	readonly query: QueryDesc
	readonly carried: ReadBackCarried
}

/**
 * How a read-back's statement reaches the server: `sent`, a statement of the artifact after the writes, as the runtime
 * runs it, with its spec as placed (`run`); or `riding`, a part of the write statement at
 * `statement`, which writes every delta it reads (write/schedule/plan.ts placeReadBacks): its statement, a part of that
 * statement whose rows are its rows behind the part's tag `tag` (write/program/single.ts), and no text of its own
 * (`RiddenArtifact`).
 */
export type ReadBackCarried =
	| {
			readonly kind: "sent"
			readonly run: SpecifiedArtifact
			readonly statement: ArtifactStatement
	  }
	| ({
			readonly kind: "riding"
			readonly statement: number
			readonly run: RiddenArtifact
	  } & RidingPart)

/**
 * A riding read-back's program as the runtime reads its rows: how its statement's rows divide into parts, its parts in
 * their tree, and how their rows combine. The statement it rides sends its statement, so it carries no text of its own.
 */
export interface RiddenArtifact {
	readonly delivery: ProgramDelivery
	readonly parts: StatementParts
	readonly roots: StatementRoots<DeliveredPart>
}

/** Where a riding read-back's statement's rows stand among the rows of the statement it rides: its part's tag, and the
 * part (ReadBackCarried `riding`). */
export interface RidingPart {
	readonly tag: number
	readonly part: TaggedPart
}

/** A read-back riding the statement it is placed with: its name, its query, its statement's parts as the runtime reads
 * their rows, and where its rows stand among that statement's rows. */
export interface RidingReadBack extends RidingPart {
	readonly name: string
	readonly query: QueryDesc
	readonly run: RiddenArtifact
}

/**
 * One statement of an artifact, settled: its step, its spec and its AST, which `spec.sql` prints, `bound`, the statement
 * as it was bound (sql/emit.ts EmittedSql `bound`), whose print `spec.sql` is, and how it is sent: `whole`, its one
 * text; or `parted`, a single statement's, a query, by its units (runtime/write/parted.ts), cut from `bound`, so a call
 * sends the units of the parts its inputs may give rows, which assemble into the whole text where it sends them all.
 */
export type ArtifactStatement = { readonly spec: StatementSpec<WriteParamSlot> } & (
	| {
			readonly kind: "whole"
			readonly step: Exclude<WriteStep, SingleStep>
			readonly ast: Dml
			readonly bound: SqlStatement
	  }
	| {
			readonly kind: "parted"
			readonly step: SingleStep
			readonly ast: Select
			readonly units: SingleUnits
			readonly bound: Select
	  }
)

/** One artifact of a WriteProgram: its statements as the runtime binds, runs and converts them, and what each statement's
 * rows mean.
 *
 * A WriteProgram carries the optimized artifact of its ChangeSet, the scheduled statements of schedule/ with the put
 * targets of put/, which an application runs; the write oracle builds the conservative realization beside it, its
 * baseline. Both run in the write's one transaction, and both are described alike, statement by statement, so the
 * runtime reads either without parsing SQL:
 *
 * - a write statement's step names the stratum and action it realizes, the result descriptor of its rows
 *   (`WriteResult`, `PutResult`), the change its rows are for the netting of deltas and
 *   counts, what its rows need of the call's inputs, where they hold no such fact the runtime sending none of it,
 *   and the unique violations (23505, 23P01) at this statement that are unseen occupants rather than key laws (an
 *   insert's InsertResult `unseen`);
 * - a carrier statement fills a carrier, and returns no rows the outcome reads;
 * - a read-back statement belongs to one read-back, delivered as a query's statements are.
 *
 * Every write statement's text already casts its outer columns to text; a read-back statement's text is
 * the template module's executable text. Every placeholder gets its encoder from the template
 * module (`writeSlotOf`): a member slot the array encoder over the statement's own columns, a
 * declared parameter its scalar codec or array encoder. A member slot's encoder writes facts the host already
 * normalized, so it never refuses a same-key pair. */
export interface WriteArtifact {
	/** Every statement, in the order they run in one flight: position order, each after every statement before it. */
	readonly statements: ReadonlyArray<ArtifactStatement>
	readonly readBacks: ReadonlyArray<ReadBackDelivery>
	readonly carriers: ReadonlyArray<WriteCarrier>
	/** The stage of each of its relation inputs its statements read (write/program/stages.ts StagedInput). */
	readonly stages: ReadonlyArray<StagedInput>
}

/**
 * A relation input of a write and its copy into its stage (write/program/stages.ts): its copy (sql/ast.ts StageCopy),
 * the input it stages (core/certificate.ts InputKey) and each of its fields the stage holds, in the copy's order, with
 * its staged read over the stage's columns; the input as a refusal names it (`input`: a relation parameter's name, a
 * member slot's or a stratum's filled rows' relation); and what fills each of those fields (`fills`,
 * lower/conservative/types.ts StageFill), the array a statement of the write read it by before the write was staged,
 * whose encoder writes the field's columns of the call's rows, its own or a variant's attributes.
 */
export interface StagedInput {
	readonly copy: StageCopy
	readonly of: InputKey
	readonly fields: NonEmptyReadonlyArray<{ readonly field: string; readonly read: StagedRead }>
	readonly input: string
	readonly fills: NonEmptyReadonlyArray<StageFill>
}

/**
 * A statement of the program's own placed in an artifact being built, by how it is sent: `whole`, a write's, a check's,
 * a carrier's fill or a borrow statement, one text of any statement; `family`, a family statement, a query sent whole,
 * with the read-backs riding it; or `parted`, a stratum's single statement, a query sent by its units, with the
 * read-backs riding it. Each holds its spec, unbound, and the generated names its text holds: it is never bound before
 * its flight settles (`settledArtifact`), so every pass over the flight rewrites its AST as it finds it
 * (slot-carriers.ts withStagedSlots, admission.ts admittedFlight), and the flight binds it once.
 */
export type OwnPlaced = {
	readonly kind: "own"
	readonly names: NameMap
	readonly spec: UnboundSpec
} & (
	| { readonly form: "whole"; readonly step: SoloStep; readonly ast: Dml }
	| {
			readonly form: "family"
			readonly step: FamilyWriteStep
			readonly ast: Select
			readonly riders: ReadonlyArray<RidingReadBack>
	  }
	| {
			readonly form: "parted"
			readonly step: SingleStep
			readonly ast: Select
			readonly units: SingleUnits
			readonly riders: ReadonlyArray<RidingReadBack>
	  }
)

/** The step of a statement of the program's own sent whole with no read-back riding it (OwnPlaced `whole`). */
export type SoloStep = Exclude<WholeStep, FamilyWriteStep>

/**
 * A statement placed in an artifact being built: the write program's own (OwnPlaced); or a read-back's, with its
 * read-back and the statement its program lowered there (shapes/index.ts SentStatement, every placeholder a declared
 * parameter's), which determine its step, and which statement admits its write's caller parameters as it was lowered
 * (ReadBackAdmission), its spec, its AST and the generated names its text holds.
 */
export type PlacedStatement =
	| OwnPlaced
	| {
			readonly kind: "readBack"
			readonly ast: Dml
			readonly names: NameMap
			readonly of: ReadBackOf
			readonly spec: StatementSpec<DeclaredParamSlot>
			readonly run: SentStatement
			readonly admission: ReadBackAdmission
	  }

/**
 * What a compiled write holds of a load (write/program/compile.ts CompiledWrite `load`): `call`, a write served once a
 * call, which holds none; or `load`, a loaded member's (workload loaded): its flight before its borrows, staged
 * (write/program/stages.ts stagedFlight), each statement unbound under its own names, and its stages, which the
 * installation puts in the load's form (load/compile.ts compiledLoads).
 */
export type WriteLoad =
	| { readonly kind: "call" }
	| {
			readonly kind: "load"
			readonly flight: ReadonlyArray<PlacedStatement>
			readonly stages: ReadonlyArray<StagedInput>
	  }

/** Which form a write compiles for: once a call (`call`), or applied as a load besides (`load`, workload loaded). */
export type WriteServedAs = WriteLoad["kind"]

/** A write served once a call: no load. */
export const callLoad: WriteLoad = Object.freeze({ kind: "call" })

/** A statement's spec but its text and the plan it was bound with, which binding its AST makes as its flight
 * settles. */
export type UnboundSpec = Omit<StatementSpec<WriteParamSlot>, "sql" | "types" | "plan">

/** A rewrite of a statement's AST that keeps its kind: a query stays one. */
export interface AstRewrite {
	readonly dml: (ast: Dml) => Dml
	readonly select: (ast: Select) => Select
}

/**
 * Where a rewrite of `p` names what it adds (sql/naming.ts namesPast): past every generated name its text holds, which
 * its names list, each builder's and each rewrite's own, so no name it adds is one its AST defines.
 */
export const namesPastOf = (p: OwnPlaced): NameSupplyStart => namesPast(p.names, freshNames)

/** `p` with its AST rewritten by `ast`. */
export const rewritten = (p: OwnPlaced, ast: AstRewrite): OwnPlaced => {
	switch (p.form) {
		case "whole":
			return { ...p, ast: ast.dml(p.ast) }
		case "family":
		case "parted":
			return { ...p, ast: ast.select(p.ast) }
	}
}

/** `p` under the names `names`, its placeholders `params`, as a rewrite of its AST leaves them (`rewritten`). */
export const respecified = (
	p: OwnPlaced,
	names: NameMap,
	params: ReadonlyArray<WriteParamSlot>
): OwnPlaced => ({
	...p,
	names,
	spec: Object.freeze({ paramSlots: params, heading: p.spec.heading, role: p.spec.role })
})

/** The statement `p` of a flight, settled: one of its own bound once under `binding` (sql/emit.ts), its text, plan and
 * bound statement one binding's, a single statement's units cut from that; a read-back's as its program was lowered. */
const settledStatement = (p: PlacedStatement, binding: Emitting): ArtifactStatement => {
	if (p.kind === "readBack") {
		return Object.freeze({
			kind: "whole",
			step: Object.freeze({ kind: "readBack", name: p.of.name }),
			spec: p.spec,
			ast: p.ast,
			bound: p.run.sql.bound
		})
	}
	switch (p.form) {
		case "whole":
		case "family": {
			const emitted = emitText(p.ast, p.names, binding)
			return Object.freeze({
				kind: "whole",
				step: p.step,
				spec: Object.freeze({
					...p.spec,
					sql: emitted.text,
					types: emitted.types,
					plan: emitted.plan
				}),
				ast: p.ast,
				bound: emitted.bound
			})
		}
		case "parted": {
			const emitted = emitSelect(p.ast, p.names, binding)
			return Object.freeze({
				kind: "parted",
				step: p.step,
				spec: Object.freeze({
					...p.spec,
					sql: emitted.text,
					types: emitted.types,
					plan: emitted.plan
				}),
				ast: p.ast,
				units: p.units,
				bound: emitted.bound
			})
		}
	}
}

/**
 * The statements of a flight in position order as its facts read them (program/isolation/member-facts.ts
 * compiledFacts): each one's step's kind, its AST and its placeholders, what a settled artifact's statements hold
 * (WriteArtifact) and an unsettled flight's (`sentFlightOf`) alike, which no binding changes.
 */
export interface SentFlight {
	readonly statements: ReadonlyArray<{
		readonly step: { readonly kind: WriteStep["kind"] }
		readonly ast: Dml
		readonly spec: { readonly paramSlots: ReadonlyArray<WriteParamSlot> }
	}>
}

/** The flight `flight` as its facts read it (SentFlight), none of its statements bound. */
export const sentFlightOf = (flight: ReadonlyArray<PlacedStatement>): SentFlight => ({
	statements: flight.map((p) => ({
		step: p.kind === "readBack" ? { kind: "readBack" as const } : p.step,
		ast: p.ast,
		spec: p.spec
	}))
})

/** The artifact of the statements `flight`, in position order, each of its own bound once under `binding`
 * (OwnPlaced), and its carriers: its strata, deltas, read-backs and name map are the placed statements'
 * (WriteArtifact), each read-back's statements those that name it, in order. */
export const settledArtifact = (
	flight: ReadonlyArray<PlacedStatement>,
	carriers: ReadonlyArray<WriteCarrier>,
	binding: Emitting,
	stages: ReadonlyArray<StagedInput>
): WriteArtifact => {
	const settled = flight.map((p, index) => ({
		placed: p,
		index,
		statement: settledStatement(p, binding)
	}))
	const statements = settled.map((s) => s.statement)
	const sent = settled.flatMap(({ placed: p, index, statement }) =>
		p.kind === "readBack"
			? [
					{
						at: index,
						delivery: Object.freeze({
							name: p.of.name,
							query: p.of.query,
							carried: Object.freeze({ kind: "sent" as const, run: p.of.run, statement })
						})
					}
				]
			: []
	)
	const riding = settled.flatMap(({ placed: p, index }) =>
		p.kind === "own" && p.form !== "whole"
			? p.riders.map((rider) => ({
					at: index,
					delivery: Object.freeze({
						name: rider.name,
						query: rider.query,
						carried: Object.freeze({
							kind: "riding" as const,
							statement: index,
							run: rider.run,
							tag: rider.tag,
							part: rider.part
						})
					})
				}))
			: []
	)
	/** Every read-back by the position its statements reach the server at: a riding one with its statement, before the
	 * read-backs sent after every write. */
	const readBacks = [...riding, ...sent]
		.toSorted((x, y) => x.at - y.at)
		.map((r): ReadBackDelivery => r.delivery)
	return Object.freeze({
		statements: Object.freeze(statements),
		readBacks: Object.freeze(readBacks),
		carriers,
		stages
	})
}

/** The columns an insert's rows hold, by what they carry (write/insert/statement.ts InsertedRows): its facts' fields, or
 * its count alone. */
const insertedHeading: {
	readonly [K in InsertedRows]: (result: InsertResult) => Heading
} = {
	facts: (result) => result.columns,
	count: () => [{ name: grizzleFieldName("count"), type: wildcardText }]
}

/** The columns a write statement's rows hold: a write's returned facts, which the outcome converts by the statement's
 * result; none for a carrier's fill, a query entry's check or a borrow. */
export const resultHeading = (result: (WriteStatement | PutStatement)["result"]): Heading => {
	switch (result.kind) {
		case "insert":
			return insertedHeading[result.rows](result)
		case "delete":
		case "upsert":
		case "update":
			return result.columns
		case "carrier":
		case "entryCheck":
		case "heldCheck":
		case "borrow":
			return []
	}
}

/** The spec of a write or carrier statement, unbound (UnboundSpec). */
export const writeStatementSpec = (statement: WriteStatement | PutStatement): UnboundSpec =>
	Object.freeze({
		paramSlots: statement.params,
		heading: resultHeading(statement.result),
		role: statement.role
	})

/** The heading of a statement of tagged parts `width` wide: a tag, the part's index, then its part's columns, padded
 * with empty texts to the widest part, every column a text but the tag. */
export const taggedHeading = (width: number): Heading => [
	{ name: grizzleFieldName("tag"), type: plainType("int4") },
	...indices(width).map((i) => ({ name: grizzleFieldName(`column ${i + 1}`), type: wildcardText }))
]

/** The spec of a single statement, unbound (UnboundSpec): its rows are tagged parts (`taggedHeading`). */
export const singleStatementSpec = (statement: SingleStatement): UnboundSpec =>
	Object.freeze({
		paramSlots: statement.params,
		heading: taggedHeading(statement.width),
		role: "member" as const
	})
