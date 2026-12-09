import { indices } from "@bjornpagen/grizzle-text/base/array"
import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { grizzleFieldName } from "#compiler/core/field-name.ts"
import type { QueryDesc } from "#compiler/ir/desc.ts"
import type { StatementSpec } from "#compiler/ir/products.ts"
import type { Heading } from "#compiler/ir/rel.ts"
import type {
	DeclaredParamSlot,
	ProgramDelivery,
	ReadBackAdmission,
	WriteParamSlot
} from "#compiler/lower/conservative/types.ts"
import type { TaggedPart } from "#compiler/lower/parts.ts"
import type { DeliveredPart, SentStatement, StatementParts } from "#compiler/lower/shapes/index.ts"
import type { SpecifiedArtifact } from "#compiler/lower/template.ts"
import type { StatementRoots } from "#compiler/runtime/lower/tree.ts"
import type { SingleStep, WholeStep, WriteStep } from "#compiler/runtime/write/steps.ts"
import { wildcardText } from "#compiler/scalar/compute/types.ts"
import { plainType } from "#compiler/scalar/native.ts"
import type { Dml, EmittedSql, EmittedText, Select, SqlStatement } from "#compiler/sql/ast.ts"
import { emitSelect, emitText, type Emitting } from "#compiler/sql/emit.ts"
import type { NameMap } from "#compiler/sql/naming.ts"
import type { ReadPlan } from "#compiler/sql/plan.ts"
import type { AccessIndexRequest } from "#compiler/sql/requests.ts"
import type { WriteCarrier } from "#compiler/write/carriers/carriers.ts"
import type { WriteStatement } from "#compiler/write/insert/statement.ts"
import type { SingleStatement, UnitShape } from "#compiler/write/program/single.ts"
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
 * How a form of a statement's text is sent, with the step of the statement it sends, and `bound`, the statement as it
 * was bound (sql/emit.ts EmittedSql `bound`), whose print the whole text is: `whole`, its one text, a step sent whole
 * (runtime/write/steps.ts WholeStep); or `parted`, a single statement's, a query, by its units
 * (runtime/write/parted.ts), cut from `bound`, so a call sends the units of the parts its inputs may give rows, which
 * assemble into the whole text where it sends them all.
 */
export type FormText =
	| { readonly kind: "whole"; readonly step: WholeStep; readonly bound: SqlStatement }
	| {
			readonly kind: "parted"
			readonly step: SingleStep
			readonly units: NonEmptyReadonlyArray<UnitShape>
			readonly bound: Select
	  }

/** The form of a statement of `step` sent whole, emitted as `sql`. */
export const wholeText = (step: WholeStep, sql: EmittedSql): FormText =>
	Object.freeze({ kind: "whole", step, bound: sql.bound })

/**
 * How a form of a statement's text is sent before it is bound (FormText without its bound statement), with its
 * statement's step: `whole`, or `parted` by its units, cut from the statement once it is bound (`boundForm`).
 */
export type FormShape =
	| { readonly kind: "whole"; readonly step: WholeStep }
	| {
			readonly kind: "parted"
			readonly step: SingleStep
			readonly units: NonEmptyReadonlyArray<UnitShape>
	  }

/** How `text` is sent, its bound statement let go: what a rewrite of its AST keeps of it. */
const shapeOf = (text: FormText | FormShape): FormShape =>
	text.kind === "whole"
		? Object.freeze({ kind: "whole", step: text.step })
		: Object.freeze({ kind: "parted", step: text.step, units: text.units })

/**
 * The form `ast` bound under `binding` (sql/emit.ts), sent as `shape` says: its text and the plan it was bound with, and
 * the statement as bound (FormText `bound`), a parted text's units cut from it, a single statement's, a SELECT. So its
 * text, plan, bound statement and units are one binding's.
 */
const boundForm = (
	ast: Dml,
	nameMap: NameMap,
	shape: FormShape,
	binding: Emitting
): {
	readonly sql: EmittedText
	readonly plan: ReadPlan<AccessIndexRequest>
	readonly text: FormText
} => {
	if (shape.kind === "whole") {
		const emitted = emitText(ast, nameMap, binding)
		return { sql: emitted.text, plan: emitted.plan, text: wholeText(shape.step, emitted) }
	}
	if (ast.kind !== "select") {
		return defect("a form sent by its units is a single statement, a SELECT")
	}
	const emitted = emitSelect(ast, nameMap, binding)
	return {
		sql: emitted.text,
		plan: emitted.plan,
		text: Object.freeze({ ...shape, bound: emitted.bound })
	}
}

/**
 * One statement of an artifact: its position, its spec and its AST, which `spec.sql` prints, its step, and how its
 * text, `spec.sql`, is sent and the statement as bound (FormText `bound`): `whole`, of a step of the program's own sent
 * whole; `parted`, a single statement's, by its units; or `readBack`, a read-back's, sent whole.
 */
export type ArtifactStatement = {
	readonly index: number
	readonly spec: StatementSpec<WriteParamSlot>
	readonly ast: Dml
} & (
	| {
			readonly kind: "whole"
			readonly step: WholeStep
			readonly text: { readonly bound: SqlStatement }
	  }
	| {
			readonly kind: "parted"
			readonly step: SingleStep
			readonly text: {
				readonly units: NonEmptyReadonlyArray<UnitShape>
				readonly bound: Select
			}
	  }
	| {
			readonly kind: "readBack"
			readonly step: Extract<WriteStep, { readonly kind: "readBack" }>
			readonly text: { readonly bound: SqlStatement }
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
	/** The statements' specs and steps, position by position. */
	readonly specs: ReadonlyArray<StatementSpec<WriteParamSlot>>
	readonly steps: ReadonlyArray<WriteStep>
	readonly readBacks: ReadonlyArray<ReadBackDelivery>
	readonly carriers: ReadonlyArray<WriteCarrier>
}

/**
 * A statement placed in an artifact being built: the write program's own, with how its text is sent and its step
 * (FormText) and the read-backs riding it; or a read-back's, with its read-back and the statement its program lowered
 * there (shapes/index.ts SentStatement, every placeholder a declared parameter's), which determine its step, and which
 * statement admits its write's caller parameters as it was lowered (ReadBackAdmission). Each holds its spec, its AST,
 * and the generated names its text holds.
 */
export type PlacedStatement = {
	readonly ast: Dml
	readonly names: NameMap
} & (
	| {
			readonly kind: "own"
			readonly spec: StatementSpec<WriteParamSlot>
			readonly text: FormText
			readonly riders: ReadonlyArray<RidingReadBack>
	  }
	| {
			readonly kind: "readBack"
			readonly of: ReadBackOf
			readonly spec: StatementSpec<DeclaredParamSlot>
			readonly run: SentStatement
			readonly admission: ReadBackAdmission
	  }
)

/** A placed statement of the program's own, as it was bound where it was placed. */
export type OwnPlaced = Extract<PlacedStatement, { readonly kind: "own" }>

/**
 * A statement of the program's own not yet bound: a single statement, placed so (single.ts openSingleStatement), or one
 * a pass over the flight rewrote after it was placed (slot-carriers.ts withStagedSlots, admission.ts admittedFlight).
 * It holds what a placed statement does but its text and plan, which binding its AST makes, and how its text is sent,
 * unbound (FormShape). The passes rewrite it again as they find it, and the flight binds it once, as it settles
 * (`settledArtifact`): a statement is bound where it is placed or as its flight settles, never twice, and never
 * before a rewrite of it.
 */
export type UnboundStatement = Omit<OwnPlaced, "kind" | "spec" | "text"> & {
	readonly kind: "unbound"
	readonly spec: UnboundSpec
	readonly text: FormShape
}

/** A statement's spec but its text and the plan it was bound with (UnboundStatement). */
export type UnboundSpec = Omit<StatementSpec<WriteParamSlot>, "sql" | "plan">

/** A statement of a flight being settled: as placed and bound, a read-back's or one of the program's own, or of the
 * program's own and unbound (UnboundStatement). */
export type SettlingStatement = PlacedStatement | UnboundStatement

/** A flight's statement of the program's own, bound or not. */
export type OwnFlight = Exclude<SettlingStatement, { readonly kind: "readBack" }>

/**
 * `p` with its AST `ast`, under the names `names`, its placeholders `params`, sent as `text` says: unbound till the
 * flight settles (UnboundStatement).
 */
export const rewritten = (
	p: OwnFlight,
	ast: Dml,
	names: NameMap,
	params: ReadonlyArray<WriteParamSlot>,
	text: FormText | FormShape
): UnboundStatement => ({
	kind: "unbound",
	riders: p.riders,
	ast,
	names,
	text: shapeOf(text),
	spec: Object.freeze({
		paramSlots: params,
		heading: p.spec.heading,
		role: p.spec.role
	})
})

/** A flight's statement as placed, an unbound one bound once under `binding` (`boundForm`). */
const boundStatement = (p: SettlingStatement, binding: Emitting): PlacedStatement => {
	if (p.kind !== "unbound") {
		return p
	}
	const sent = boundForm(p.ast, p.names, p.text, binding)
	return {
		kind: "own",
		riders: p.riders,
		ast: p.ast,
		names: p.names,
		text: sent.text,
		spec: Object.freeze({ ...p.spec, sql: sent.sql, plan: sent.plan })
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
export const sentFlightOf = (flight: ReadonlyArray<SettlingStatement>): SentFlight => ({
	statements: flight.map((p) => ({
		step: p.kind === "readBack" ? { kind: "readBack" as const } : p.text.step,
		ast: p.ast,
		spec: p.spec
	}))
})

/** The statement `p` as its artifact holds it at `index` (ArtifactStatement): a read-back's with its read-back's step,
 * one of the program's own with its text's step. */
const artifactStatement = (p: PlacedStatement, index: number): ArtifactStatement => {
	if (p.kind === "readBack") {
		return Object.freeze({
			kind: "readBack",
			index,
			step: Object.freeze({ kind: "readBack", name: p.of.name }),
			spec: p.spec,
			ast: p.ast,
			text: Object.freeze({ bound: p.run.sql.bound })
		})
	}
	const { text } = p
	switch (text.kind) {
		case "whole":
			return Object.freeze({
				kind: "whole",
				index,
				step: text.step,
				spec: p.spec,
				ast: p.ast,
				text: Object.freeze({ bound: text.bound })
			})
		case "parted":
			return Object.freeze({
				kind: "parted",
				index,
				step: text.step,
				spec: p.spec,
				ast: p.ast,
				text: Object.freeze({ units: text.units, bound: text.bound })
			})
	}
}

/** The artifact of the statements `flight`, in position order, each unbound one bound once under `binding`
 * (UnboundStatement), and its carriers: its strata, deltas, read-backs and name map are the placed statements'
 * (WriteArtifact), each read-back's statements those that name it, in order. */
export const settledArtifact = (
	flight: ReadonlyArray<SettlingStatement>,
	carriers: ReadonlyArray<WriteCarrier>,
	binding: Emitting
): WriteArtifact => {
	const placed = flight.map((p) => boundStatement(p, binding))
	const settled = placed.map((p, index) => ({ placed: p, statement: artifactStatement(p, index) }))
	const statements = settled.map((s) => s.statement)
	const sent = settled.flatMap(({ placed: p, statement }) =>
		p.kind === "readBack"
			? [
					{
						at: statement.index,
						delivery: Object.freeze({
							name: p.of.name,
							query: p.of.query,
							carried: Object.freeze({ kind: "sent" as const, run: p.of.run, statement })
						})
					}
				]
			: []
	)
	const riding = settled.flatMap(({ placed: p, statement }) =>
		p.kind === "own"
			? p.riders.map((rider) => ({
					at: statement.index,
					delivery: Object.freeze({
						name: rider.name,
						query: rider.query,
						carried: Object.freeze({
							kind: "riding" as const,
							statement: statement.index,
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
		specs: Object.freeze(placed.map((p) => p.spec)),
		steps: Object.freeze(statements.map((s) => s.step)),
		readBacks: Object.freeze(readBacks),
		carriers
	})
}

/** The columns a write statement's rows hold: a write's returned facts, which the outcome converts by the statement's
 * result; none for a carrier's fill, a query entry's check or a borrow. */
export const resultHeading = (result: (WriteStatement | PutStatement)["result"]): Heading => {
	switch (result.kind) {
		case "insert":
		case "delete":
		case "upsert":
		case "update":
			return result.columns
		case "carrier":
		case "entryCheck":
		case "borrow":
			return []
	}
}

/** The StatementSpec of a write or carrier statement. */
export const writeStatementSpec = (
	statement: WriteStatement | PutStatement
): StatementSpec<WriteParamSlot> =>
	Object.freeze({
		sql: statement.sql.text,
		plan: statement.sql.plan,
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
