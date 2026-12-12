import * as Engine from "@bjornpagen/grizzle-text/base/result"
import type { Reached } from "@bjornpagen/testing/features"
import {
	type Aimed,
	constant,
	type Gen,
	type Space,
	type Steered,
	steered,
	steeredAtList
} from "@bjornpagen/testing/gen"
import { inlineRun, searchInline } from "@bjornpagen/testing/inline"
import {
	type Case as PropertyCase,
	type CheckContext,
	type Kept as KeptToken,
	type Budget,
	type Kill,
	type NeedFailed,
	type ExploreStated,
	type Needs,
	type Oracle,
	type Property,
	type RequiredSituations
} from "@bjornpagen/testing/property"
import { fnv1a32 } from "@bjornpagen/testing/random"
import type { PgCluster } from "@bjornpagen/testing/resources"
import {
	Array as Arr,
	Context,
	Data,
	Effect,
	Formatter,
	Option,
	pipe,
	Record as Rec,
	Result,
	type Scope,
	String as Str
} from "effect"
import { fromEngine } from "#adapter/engine.ts"
import { partRuns } from "#adapter/reader/execution.ts"
import {
	assembled,
	begunRows,
	cellKindOf,
	type Delivery,
	deliveryOf
} from "#compiler/codec/delivery.ts"
import { canonicalTag, catchRefusal } from "#compiler/core/canonical.ts"
import type { CompileError } from "#compiler/core/errors.ts"
import { identity } from "#compiler/core/identity.ts"
import { moneyMinorUnits } from "#compiler/ir/carriers.ts"
import { type Codebook, codecOf, codeOf, type RosterCodec } from "#compiler/ir/codes.ts"
import { decimalPayload } from "#compiler/ir/decimal.ts"
import type { TypedLiteral } from "#compiler/ir/expr.ts"
import type { PhysicalNames } from "#compiler/ir/physical.ts"
import type { LogicalQuery, ParamDecl } from "#compiler/ir/products.ts"
import { rosterOf, type ScalarType } from "#compiler/ir/scalar.ts"
import { lowerConservative } from "#compiler/lower/conservative/index.ts"
import {
	conservativeInput,
	type ConservativeProgram,
	type DeclaredParamSlot,
	flight
} from "#compiler/lower/conservative/types.ts"
import type { PartDivision } from "#compiler/lower/parts.ts"
import {
	conservativeStatement,
	type DeliveredPart,
	type PartedStatement
} from "#compiler/lower/shapes/index.ts"
import { keyColumns, statementOutput, type StatementRoots } from "#compiler/runtime/lower/tree.ts"
import { hexOfText, setText } from "#test/support/closed/bit-text.ts"
import { filledSql } from "#test/support/compile.ts"
import { messageOf } from "#test/support/message.ts"
import {
	type Comparison,
	compareRuns,
	printComparison,
	printRun,
	type Labeled,
	labeledStatements,
	type Extent,
	type RunCell,
	type Run,
	type StatementRows,
	wholeRun
} from "#test/support/oracle/compare.ts"
import type { QueryCase } from "#test/support/oracle/gen/case.ts"
import { type SpelledValue, typedLiteralDesc } from "#test/support/oracle/gen/domain.ts"
import type { StoredRow } from "#test/support/oracle/gen/facts.ts"
import { printQueryCase } from "#test/support/oracle/gen/print.ts"
import { genLogicalQuery, genParamDecls } from "#test/support/oracle/gen/query.ts"
import {
	CurrentRestorage,
	permuted,
	type Restorage,
	restorageGen,
	restoredFacts,
	spelledRespelling,
	type StoredRelation
} from "#test/support/oracle/gen/restorage.ts"
import { type GenSchema, schemaCodes, schemaDesc } from "#test/support/oracle/gen/schema.ts"
import {
	captureTexts,
	everyRow,
	RawCaptureError,
	type RawRow,
	type QueryRunner
} from "#test/support/oracle/install/capture.ts"
import { oraclePlanUnder } from "#test/support/oracle/install/drafted.ts"
import { InputSpelling, moneyText } from "#test/support/oracle/install/literal.ts"
import { type FactSet, factStatements } from "#test/support/oracle/install/load.ts"
import type { InstallPlan } from "#test/support/oracle/install/model.ts"
import type { RealInstallPlan } from "#test/support/oracle/install/real.ts"
import {
	complementOf,
	CurrentPerturbation,
	isPerturbed,
	multiplyFacts,
	type Perturbation,
	perturbationGen,
	plannerPerturbationGen,
	plannerStatements,
	printPerturbation,
	unperturbed
} from "#test/support/oracle/perturb.ts"
import { elementAt } from "#test/support/oracle/pick.ts"
import {
	type ExpectedStatement,
	expectedStatements
} from "#test/support/oracle/reference/deliver.ts"
import { statingReference, unobserved } from "#test/support/oracle/reference/evaluate.ts"
import { noFunctions } from "#test/support/oracle/reference/functions.ts"
import { renderExpected } from "#test/support/oracle/reference/render.ts"
import { type DeclineReason, ReferenceUnsupported } from "#test/support/oracle/reference/values.ts"
import {
	OracleSeat,
	type Refusal,
	runStaged,
	type Staged,
	sqlMessage,
	staged
} from "#test/support/oracle/seat.ts"
import { checkedStatements } from "#test/support/oracle/verify/index.ts"
import type { PgConnection, SqlError } from "#test/support/pg.ts"
import type { WorkerBudgets } from "#test/support/runner.ts"
import {
	type RolledBack,
	Substrate,
	type SubstrateCase,
	type SubstrateTemplate,
	type TemplateNeed,
	baseSubstrate
} from "#test/support/substrate/substrate.ts"
import { outputRows } from "#test/support/wire.ts"

/** A case with the name its suite reports it by (runLabelledOracle). */
export interface LabelledCase extends QueryCase {
	readonly label: string
}

/**
 * What a lowering lowers: a case's query (its DAG and its declared parameters, never their values), its schema, and
 * the physical names of its installation; never the case's facts, which only the reading that runs a program holds.
 */
export interface LoweringInput {
	readonly query: LogicalQuery
	readonly schema: GenSchema
	readonly names: PhysicalNames
}

/** A case's lowering input under `names`: its query as declared, its schema, and the names. */
export const loweringInput = (c: QueryCase, names: PhysicalNames): LoweringInput => ({
	query: genLogicalQuery(c.query),
	schema: c.schema,
	names
})

/**
 * A way to lower a case's query: the conservative lowering, an optimized one, or a mutant of the conservative, each a
 * program as the oracles send it (shapes/index.ts PartedStatement), every placeholder a declared parameter's.
 */
export interface Lowering {
	readonly kind: "lowering"
	readonly name: string
	readonly lower: (input: LoweringInput) => Engine.Result<PartedStatement, CompileError>
}

/** The reference evaluator as a side of a comparison. */
interface ReferenceSide {
	readonly kind: "reference"
	readonly name: "reference"
}

/** The right side of a comparison: another Lowering, or the reference evaluator, told apart by kind. */
export type RunnerSide = Lowering | ReferenceSide

export const reference: ReferenceSide = { kind: "reference", name: "reference" }

/**
 * The oracle baseline's program: deduplication at every set boundary, no certificate, a statement per delivered
 * relation. Every statement it emits passes the kernel's structural audit (oracle/verify checkedStatements).
 */
export const conservativeProgram = ({
	query,
	names
}: LoweringInput): Engine.Result<ConservativeProgram, CompileError> =>
	Engine.map(
		lowerConservative(conservativeInput(query), {
			names,
			params: query.params,
			subject: { kind: "query" }
		}),
		(program) => {
			checkedStatements(
				Arr.map(flight(program.roots), (s) => s.ast),
				"conservative statement"
			)
			return program
		}
	)

/**
 * A conservative program as the oracles send it: its statements the parts of one (shapes/index.ts
 * conservativeStatement), which passes the structural audit too.
 */
export const sentConservative = (
	program: ConservativeProgram
): Engine.Result<PartedStatement, CompileError> =>
	Engine.map(
		catchRefusal(() => conservativeStatement(program)),
		(sent) => {
			checkedStatements([sent.statement.ast], "conservative program statement")
			return sent
		}
	)

/** The oracle baseline (conservativeProgram), sent as one statement (sentConservative). */
export const conservative: Lowering = {
	kind: "lowering",
	name: "conservative",
	lower: (input) => Engine.flatMap(conservativeProgram(input), sentConservative)
}

/**
 * The stages of a case's setup, planned on the host and then sent in its reading (runStaged): its installation, its
 * facts with the settings the first reading runs under, and its facts stored otherwise with the second reading's.
 */
type SetupStage = "install" | "facts" | "restored facts"

/** A plan of the case's setup refused on the host, before any statement: its installation's or a stage's facts'. */
class PlanRefused extends Data.TaggedError("PlanRefused")<{
	readonly stage: SetupStage
	readonly refusal: string
}> {
	override get message(): string {
		return `planning the case's ${this.stage} failed: ${this.refusal}`
	}
}

/** A statement of the case's setup PostgreSQL refused, at the stage it was staged under, with its text. */
class SetupRefused extends Data.TaggedError("SetupRefused")<{
	readonly stage: SetupStage | "reading"
	readonly refusal: string
}> {
	override get message(): string {
		return `PostgreSQL refused the case's ${this.stage}: ${this.refusal}`
	}
}

/** A Lowering the harness could not run: its lowering refused or threw, or PostgreSQL refused its statement. */
class SideFailed extends Data.TaggedError("SideFailed")<{
	readonly side: string
	readonly step: "lower" | "execute"
	readonly refusal: string
}> {
	override get message(): string {
		return `${this.step} failed on ${this.side}: ${this.refusal}`
	}
}

/** The reference could not state the case (ReferenceUnsupported), or PostgreSQL refused to render its rows. */
class ReferenceFailed extends Data.TaggedError("ReferenceFailed")<{
	readonly step: "state" | "render"
	readonly refusal: string
}> {
	override get message(): string {
		return `the reference failed to ${this.step} the case: ${this.refusal}`
	}
}

/** A failure of the harness to run a case, never a verdict on a side: its setup's, a Lowering's or the reference's. */
class OracleFailure extends Data.TaggedError("OracleFailure")<{
	readonly reason: PlanRefused | SetupRefused | SideFailed | ReferenceFailed
}> {
	override get message(): string {
		return this.reason.message
	}
}

/** A refusal of a case's setup statement, at the stage it was staged under (OracleSeat reading, runStaged). */
const setupRefused = (refusal: Refusal<SetupStage | "reading">): OracleFailure =>
	new OracleFailure({
		reason: new SetupRefused({ stage: refusal.stage, refusal: refusal.message })
	})

const sideFailed = (side: string, step: SideFailed["step"], refusal: string): OracleFailure =>
	new OracleFailure({ reason: new SideFailed({ side, step, refusal }) })

const referenceFailed = (step: ReferenceFailed["step"], refusal: string): OracleFailure =>
	new OracleFailure({ reason: new ReferenceFailed({ step, refusal }) })

/** Which side of a comparison a lowered run is: the baseline, or the side judged against it. */
type SideRole = "left" | "right"

/**
 * A side's two readings of a case (runOracle step 5): the case as generated, the run over its facts, the run over its
 * facts stored otherwise under the complement plan, their comparison (the first reading on the left), and how the second
 * reading was stored.
 */
class Readings extends Data.Class<{
	readonly case: QueryCase
	readonly first: Run
	readonly again: Run
	readonly comparison: Comparison
	readonly reading: SecondReading
}> {}

/**
 * A verdict on a side, never a failure of the harness: its second reading (runOracle step 5) delivered otherwise than
 * its first, so its answer depends on something other than the facts.
 */
class InvarianceFailed extends Data.TaggedError("InvarianceFailed")<{
	readonly role: SideRole
	readonly side: string
	readonly report: string
	readonly readings: Readings
}> {
	override get message(): string {
		return this.report
	}
}

/** A Lowering's run, with the program it produced. */
interface LoweredRun {
	readonly kind: "lowered"
	readonly run: Run
	readonly program: PartedStatement
}

/**
 * A side's run: a Lowering's, or the reference's, which has no program and names every term it declined to state
 * (reference/values.ts DeclineReason), so a suite notes how often and why its reference gave up instead of judging.
 */
type SideRun =
	| LoweredRun
	| {
			readonly kind: "reference"
			readonly run: Run<RunCell>
			readonly declines: ReadonlyArray<DeclineReason>
	  }

/** The lowered runs of a comparison, each with its role: the left side's, and the right's when a Lowering ran it. */
const loweredSides = (
	left: LoweredRun,
	right: SideRun
): ReadonlyArray<readonly [SideRole, LoweredRun]> => {
	switch (right.kind) {
		case "lowered":
			return [
				["left", left],
				["right", right]
			]
		case "reference":
			return [["left", left]]
	}
}

/** The reference's statements of a case, and every decline its evaluation met, by reason. */
interface Stated {
	readonly statements: ReadonlyArray<ExpectedStatement>
	readonly declines: ReadonlyArray<DeclineReason>
}

/**
 * How a case was read a second time, against itself: its facts stored otherwise (gen/restorage.ts), whether that moved
 * some relation's order and a value's spelling, and the plan the second reading ran under (perturb.ts complementOf).
 */
interface SecondReading {
	readonly reordered: boolean
	readonly respelled: boolean
	readonly plan: Perturbation
}

export class OracleOutcome extends Data.Class<{
	/** The case as generated; its facts ran repeated when the perturbation it ran under multiplies them. */
	readonly case: QueryCase
	/** A labelled case's label (runLabelledOracle), which its report opens with; none for an unlabelled one. */
	readonly name: Option.Option<string>
	/**
	 * The perturbation the case ran under: the one drawn, its multiplier 1 when the scaled reference refused it
	 * (ActiveCase).
	 */
	readonly perturbation: Perturbation
	/** The real installer's plan the case ran on. */
	readonly plan: RealInstallPlan
	readonly left: LoweredRun
	readonly right: SideRun
	readonly comparison: Comparison
	/**
	 * The second reading, in which every lowered side delivered exactly what it delivered the first time; none when the
	 * two sides disagree, which read no second time (runOracle step 5).
	 */
	readonly again: Option.Option<SecondReading>
}> {}

/**
 * A case's installation as its reading runs it: the plan its lowerings and facts are planned against, under a schema
 * name of the case's own (OracleSeat schema), and the statements installing it.
 */
interface CaseInstallation {
	readonly plan: RealInstallPlan
	readonly statements: ReadonlyArray<string>
}

/**
 * The installation of a case of `schema` under a schema name of the case's own, installing the types its query casts
 * its declared parameters `params` to (install/drafted.ts oraclePlanUnder). Its plan sets no database default, so the
 * database's settings, the test database's own (test/support/pg.ts testDatabaseSettings), never change.
 */
export const caseInstallation = (
	schema: GenSchema,
	params: ReadonlyArray<ParamDecl>
): Effect.Effect<CaseInstallation, OracleFailure, OracleSeat> =>
	Effect.gen(function* () {
		const seat = yield* OracleSeat
		const name = yield* seat.schema("oracle")
		const plan = yield* fromEngine(
			oraclePlanUnder(schemaDesc(schema), identity.schema(name), schemaCodes(schema), params)
		).pipe(
			Effect.mapError(
				(e) =>
					new OracleFailure({ reason: new PlanRefused({ stage: "install", refusal: e.message }) })
			)
		)
		return { plan, statements: filledSql(plan.drafted, seat.database) }
	})

/** A stored value as the loader takes it: its authored value, or its twin spelling (install/literal.ts InputSpelling). */
export const storedInput = (stored: SpelledValue, type: ScalarType): unknown => {
	switch (stored.spelling.kind) {
		case "canonical":
			return typedLiteralDesc(stored.literal, type)
		case "twin":
			return new InputSpelling(stored.spelling.text)
	}
}

/** A case with its facts stored otherwise, and what its restorage changed: some relation's order, a value's spelling. */
interface RestoredCase {
	readonly case: QueryCase
	readonly reordered: boolean
	readonly respelled: boolean
}

/** A case's stored facts of `name`; a relation without its facts is a defect of the case. */
const factsOf = (c: QueryCase, name: string): ReadonlyArray<StoredRow> => {
	const rows = c.facts[name]
	if (rows === undefined) {
		throw new Error(`a case with no facts of its relation ${name}`)
	}
	return rows
}

/** The case with its facts stored otherwise (gen/restorage.ts restoredFacts), each in another order. */
const restoredCase = (c: QueryCase, r: Restorage): RestoredCase => {
	const restored = restoredFacts(
		Arr.map(c.schema.relations, (relation): StoredRelation<SpelledValue> => ({
			name: relation.name,
			columns: Arr.map(relation.columns, (col) => spelledRespelling(col.type)),
			rows: factsOf(c, relation.name)
		})),
		permuted,
		r
	)
	const facts = Rec.fromEntries(
		Arr.map(restored.relations, (relation): readonly [string, ReadonlyArray<StoredRow>] => [
			relation.name,
			relation.rows
		])
	)
	return { case: { ...c, facts }, reordered: restored.reordered, respelled: restored.respelled }
}

/** What an explored case runs under beside its sketch: its plan perturbation, and its second reading's restorage. */
interface Conditions {
	readonly perturbation: Perturbation
	readonly restorage: Restorage
}

/**
 * The case's facts as the loader's records: each row a field-to-value record of the relation's authored values, each
 * in the spelling the case drew for it.
 */
export const factSet = (c: QueryCase): FactSet => {
	const out: Record<string, ReadonlyArray<Readonly<Record<string, unknown>>>> = {}
	for (const relation of c.schema.relations) {
		const rows = factsOf(c, relation.name)
		out[relation.name] = Arr.map(rows, (row) =>
			Rec.fromEntries(
				Arr.map(relation.columns, (col, i) => [
					col.name,
					storedInput(elementAt(row, i, "a fact row"), col.type)
				])
			)
		)
	}
	return out
}

/** The codec of a closed id's or a set's roster; a literal of either names handles of its type's roster. */
const rosterCodecOf = (type: ScalarType, codes: Codebook): RosterCodec => {
	const roster = rosterOf(type)
	if (roster === undefined) {
		throw new Error(`a handle literal of ${type.carrier}, a type of no roster`)
	}
	return codecOf(codes, roster)
}

/**
 * A literal of `type` as the text its type's input function reads: what a placeholder or an input array's element
 * carries.
 *
 * A double as its shortest round-trip text; a literal holds the one zero.
 *
 * A closed id as its handle's code under the installation's codes, smallint's text, and a set as X and the hex digits
 * of its bits domain's text, position c code c, every hole and padding bit 0.
 *
 * The canonical text of the components, [c1,...,cn], which is pgvector's input form.
 */
export const inputText = (literal: CaseValue, type: ScalarType, codes: Codebook): string => {
	switch (literal.kind) {
		case "int":
			return literal.value.toString()
		case "numeric":
			return decimalPayload(literal.value)
		case "float":
			return String(literal.value)
		case "floatSpecial":
			return literal.value
		case "money":
			return moneyText(moneyMinorUnits(literal.value))
		case "bool":
			return literal.value ? "true" : "false"
		case "text":
		case "sha256":
		case "uuid":
		case "inet":
		case "cidr":
		case "date":
			return literal.value
		case "handle":
			return String(codeOf(rosterCodecOf(type, codes), literal.handle))
		case "handles": {
			const codec = rosterCodecOf(type, codes)
			return `X${hexOfText(
				setText(
					codec.size,
					Arr.map(literal.handles, (handle) => codeOf(codec, handle))
				)
			)}`
		}
		case "range":
			return `[${literal.start},${literal.end})`
		case "vector":
			return literal.value[canonicalTag]().payload
	}
}

/** The text of each placeholder of a statement (slotValue); a placeholder the case holds no value for fails `side`. */
const paramValues = (
	c: QueryCase,
	statement: { readonly params: ReadonlyArray<DeclaredParamSlot> },
	side: string
): Result.Result<ReadonlyArray<string>, OracleFailure> =>
	Result.mapError(Result.all(Arr.map(statement.params, (slot) => slotValue(c, slot))), (e) =>
		sideFailed(side, "execute", e.message)
	)

/**
 * A declared parameter's placeholder the case holds no value for: its parameter absent or of the other kind, or a
 * relation parameter without the column the placeholder's array reads.
 */
export class NoParamValue extends Data.TaggedError("NoParamValue")<{
	readonly param: string
	readonly wanted: string
}> {
	override get message(): string {
		return `the case holds no ${this.wanted} of its parameter ${this.param}`
	}
}

/** A value a case binds: a literal of any kind but a pattern, which only a match reads (ir/expr.ts TypedLiteral). */
export type CaseValue = Exclude<TypedLiteral, { readonly kind: "pattern" }>

/** A case holding a pattern where it binds a value: no case value is one, so a case holding one is refused. */
export class PatternInCase extends Data.TaggedError("PatternInCase")<{
	readonly pattern: string
}> {
	override get message(): string {
		return `a pattern (${this.pattern}) where a case binds a value: only a match reads a pattern`
	}
}

/**
 * A literal of a case as the value it binds, parsed once where the case's values enter a harness (slotValue, and the
 * harnesses that bind a case's values themselves): every literal but a pattern, which it refuses.
 */
export const caseValue = (literal: TypedLiteral): Result.Result<CaseValue, PatternInCase> =>
	literal.kind === "pattern"
		? Result.fail(new PatternInCase({ pattern: literal.value.spelling }))
		: Result.succeed(literal)

/**
 * What fills one placeholder: a scalar parameter's input text, or one array of a relation parameter: its column's
 * array literal, `{"t1","t2",...}` of the case's rows as given, repeats kept, which the conservative baseline
 * deduplicates itself, or, for an input of no column, its count of rows. The literal is the oracle's own, each element
 * quoted with its backslashes and quotes escaped (array_in's quoting).
 */
export const slotValue = (
	c: QueryCase,
	slot: DeclaredParamSlot
): Result.Result<string, NoParamValue | PatternInCase> => {
	const p = c.query.params[slot.param]
	switch (slot.kind) {
		case "scalar":
			return p?.kind === "scalar"
				? Result.map(caseValue(p.value), (value) => inputText(value, p.type, schemaCodes(c.schema)))
				: Result.fail(new NoParamValue({ param: slot.param, wanted: "scalar value" }))
		case "pattern":
		case "seek":
			return Result.fail(new NoParamValue({ param: slot.param, wanted: "no pattern parameter" }))
		case "relation": {
			if (p?.kind !== "relation") {
				return Result.fail(new NoParamValue({ param: slot.param, wanted: "relation rows" }))
			}
			const part = slot.part
			if (part.kind === "count") {
				return Result.succeed(String(p.rows.length))
			}
			const column = slot.columns[part.index]
			const at =
				column === undefined
					? Option.none()
					: Arr.findFirstIndex(p.heading, (h) => h.name === column.name)
			if (Option.isNone(at)) {
				return Result.fail(
					new NoParamValue({ param: slot.param, wanted: `column ${column?.name ?? part.index}` })
				)
			}
			const type = elementAt(p.heading, at.value, "a parameter column").type
			const codes = schemaCodes(c.schema)
			return Result.map(
				Result.all(
					Arr.map(p.rows, (row) =>
						Result.map(caseValue(elementAt(row, at.value, "a parameter row")), (value) => {
							const text = inputText(value, type, codes)
							return `"${pipe(text, Str.replaceAll("\\", "\\\\"), Str.replaceAll('"', '\\"'))}"`
						})
					)
				),
				(elements) => `{${Arr.join(elements, ",")}}`
			)
		}
	}
}

/** How a part's output cells travel (codec/delivery.ts deliveryOf): its heading's cells, and a fused attachment's text. */
const partDelivery = (part: DeliveredPart): Delivery => {
	const output = statementOutput(part.role, part.heading, part.fused)
	return deliveryOf([
		...Arr.map(output.heading, (c) => cellKindOf(c.type)),
		...Arr.map(output.fused, () => "text" as const)
	])
}

/**
 * A part's run as the runtime assembles it (codec/delivery.ts assembled), by the delivery its output's cells take: each
 * delivered row the run begins (begunRows), every one of a whole answer's, each text cell as sent, and a bytes value as
 * its hex text, the text PostgreSQL's output function writes for it.
 */
const partTexts = (part: DeliveredPart, run: ReadonlyArray<RawRow>): ReadonlyArray<RawRow> => {
	const delivery = partDelivery(part)
	return Arr.map(assembled(delivery, begunRows(delivery, outputRows(run))), (row) =>
		Arr.map(row, (cell) => (typeof cell === "string" ? cell : `\\x${cell.toHex()}`))
	)
}

/**
 * What a side's capture admits of its answer: every row; or at most `rows` delivered rows, the reference's, past which
 * the side disagrees with it, so a capture reads no further (sentRows).
 */
type Admission = { readonly kind: "every" } | { readonly kind: "atMost"; readonly rows: number }

/** The admission of a capture that reads every row of its answer. */
export const everyDelivered: Admission = Object.freeze({ kind: "every" })

/** A program's statement as one execution delivered it: how much of its answer it read, and each relation's rows. */
export interface Sent {
	readonly extent: Extent
	readonly parts: ReadonlyArray<{
		readonly labeled: Labeled<DeliveredPart>
		readonly rows: ReadonlyArray<RawRow>
	}>
}

/**
 * Each delivered relation of `program`, labeled, and its rows among result rows `rows`: the rows divided into its parts'
 * runs as the runtime divides them (adapter/reader/execution.ts partRuns), and each relation's its part's run assembled
 * (partTexts), a relation another's part feeds reading that part's run.
 */
const sentParts = (
	program: { readonly parts: PartDivision; readonly roots: StatementRoots<DeliveredPart> },
	rows: ReadonlyArray<RawRow>
): Result.Result<Sent["parts"], RawCaptureError> => {
	const runs = partRuns(program.parts, outputRows(rows))
	return Result.all(
		Arr.map(labeledStatements(program.roots), (labeled) => {
			const run = runs[labeled.statement.answer]
			return run === undefined
				? Result.fail(
						new RawCaptureError({
							reason: `${labeled.label}: no part answers ${labeled.statement.answer}`,
							at: { kind: "result" }
						})
					)
				: Result.succeed({ labeled, rows: partTexts(labeled.statement, run) })
		})
	)
}

/** The delivered rows of `parts`, each part's run counted once, however many relations read it. */
const deliveredOf = (parts: Sent["parts"]): number =>
	Arr.reduce(
		Arr.dedupeWith(parts, (a, b) => a.labeled.statement.answer === b.labeled.statement.answer),
		0,
		(n, part) => n + part.rows.length
	)

/**
 * A prefix of the answer to the statement of text `text`, its placeholders `params`, of at most `read` result rows,
 * judged against the `admitted` delivered rows a comparison admits: the whole answer when the prefix holds fewer rows
 * than it read; past, with the delivered rows it begins, when those are more than admitted, which no admitted answer
 * holds, so it reads no further; and otherwise a longer prefix, by the fewest result rows that could begin delivered
 * rows past the admitted, since each delivered row is one result row or more (codec/delivery.ts Delivery, a bytes
 * column's one per chunk of its longest value). Each read reads past the last, so a finite answer is read whole and an
 * answer past the admitted, one that never ends among them, is found past.
 */
const prefixRead = (
	session: QueryRunner,
	program: { readonly parts: PartDivision; readonly roots: StatementRoots<DeliveredPart> },
	text: string,
	params: ReadonlyArray<string>,
	admitted: number,
	read: number
): Effect.Effect<Sent, SqlError | RawCaptureError> =>
	Effect.flatMap(captureTexts(session, text, params, { kind: "atMost", rows: read }), (rows) =>
		sentParts(program, rows).pipe(
			Effect.fromResult,
			Effect.flatMap((parts) => {
				if (rows.length < read) {
					return Effect.succeed({ extent: wholeRun, parts })
				}
				const delivered = deliveredOf(parts)
				return delivered > admitted
					? Effect.succeed({ extent: { kind: "past", admitted }, parts })
					: prefixRead(session, program, text, params, admitted, read + admitted + 1 - delivered)
			})
		)
	)

/**
 * Each delivered relation of `program`, labeled, and its rows as one execution of the statement of text `text` the
 * program sends delivers them, its placeholders `params`, every cell its text as sent (captureTexts): the whole answer,
 * or under an admission of at most so many delivered rows, the whole answer or a prefix past them (prefixRead).
 */
export const sentRows = (
	session: QueryRunner,
	program: { readonly parts: PartDivision; readonly roots: StatementRoots<DeliveredPart> },
	text: string,
	params: ReadonlyArray<string>,
	admission: Admission
): Effect.Effect<Sent, SqlError | RawCaptureError> => {
	switch (admission.kind) {
		case "every":
			return captureTexts(session, text, params, everyRow).pipe(
				Effect.flatMap((rows) => Effect.fromResult(sentParts(program, rows))),
				Effect.map((parts): Sent => ({ extent: wholeRun, parts }))
			)
		case "atMost":
			return prefixRead(session, program, text, params, admission.rows, admission.rows + 1)
	}
}

/**
 * `program`, unless a part of it carries a fused attachment, which fails `side` before anything runs: the runner
 * compares only a relation's own columns.
 */
const unfused = (
	program: PartedStatement,
	side: string
): Effect.Effect<PartedStatement, OracleFailure> => {
	for (const labeled of labeledStatements(program.roots)) {
		if (labeled.statement.fused.length > 0) {
			return Effect.fail(
				sideFailed(
					side,
					"lower",
					`${labeled.label}: a fused attachment, whose rows the runner compares none of`
				)
			)
		}
	}
	return Effect.succeed(program)
}

/**
 * Runs a program's statement on `session`: each delivered relation's rows (sentRows), as far as `admission` reads, under
 * its label, its heading's columns. A program with a fused attachment fails before its statement runs (unfused).
 */
export const runProgram = (
	session: PgConnection,
	c: QueryCase,
	program: PartedStatement,
	name: string,
	admission: Admission
): Effect.Effect<Run, OracleFailure> =>
	Effect.gen(function* () {
		yield* unfused(program, name)
		const text = program.statement.sql.text
		const params = yield* Effect.fromResult(paramValues(c, program.statement, name))
		const sent = yield* sentRows(session, program, text, params, admission).pipe(
			Effect.mapError((e) => sideFailed(name, "execute", `${sqlMessage(e)}\n${text}`))
		)
		const statements: Array<StatementRows> = []
		for (const { labeled, rows } of sent.parts) {
			const part = labeled.statement
			const heading = statementOutput(part.role, part.heading, []).heading
			statements.push({
				label: labeled.label,
				columns: Arr.map(heading, (h) => h.name),
				parentKeyWidth: keyColumns(part.role).length,
				codes: schemaCodes(c.schema),
				types: Arr.map(heading, (h) => h.type),
				rows
			})
		}
		return { name, extent: sent.extent, statements }
	})

/**
 * A Lowering's program of a case under `names`: its refusal, a throw of its own, or a fused attachment (unfused), a
 * failure of the harness before any side runs.
 */
const lowerSide = (
	lowering: Lowering,
	c: QueryCase,
	names: PhysicalNames
): Effect.Effect<PartedStatement, OracleFailure> =>
	Effect.try({
		try: () => lowering.lower(loweringInput(c, names)),
		catch: (e) => sideFailed(lowering.name, "lower", messageOf(e))
	}).pipe(
		Effect.flatMap((r) =>
			fromEngine(r).pipe(Effect.mapError((e) => sideFailed(lowering.name, "lower", e.message)))
		),
		Effect.flatMap((program) => unfused(program, lowering.name))
	)

/**
 * The statements the query's delivery defines and their rows, derived by the reference evaluator from the IR alone and
 * never from the program it is compared with, so a program that drops, adds or misnames a statement,
 * or types a column differently, is a structural difference of the comparison. A case the evaluator does not evaluate
 * is the ReferenceUnsupported it throws; over facts repeated `multiplier` times, so is one past the scaled reference's
 * rows (evaluate.ts ScaledReference, its refusal `scaledPast`). Anything else it throws is a defect, and stays one.
 */
const referenceStatements = (
	c: QueryCase,
	multiplier: number
): Result.Result<Stated, ReferenceUnsupported> => {
	const declines: Array<DeclineReason> = []
	try {
		const ref = statingReference(
			c.query.dag,
			{
				schema: c.schema,
				facts: c.facts,
				params: c.query.params,
				functions: noFunctions,
				observer: {
					...unobserved,
					decline: (reason) => {
						declines.push(reason)
					}
				}
			},
			multiplier
		)
		return Result.succeed({ statements: expectedStatements(ref, c.query.dag.root), declines })
	} catch (e) {
		if (e instanceof ReferenceUnsupported) {
			return Result.fail(e)
		}
		throw e
	}
}

/** The reference's run: its statements' rows, spelled by PostgreSQL's output functions at the query's column types. */
const referenceRun = (
	session: PgConnection,
	expected: ReadonlyArray<ExpectedStatement>,
	plan: InstallPlan
): Effect.Effect<Run<RunCell>, OracleFailure> =>
	renderExpected(session, plan, expected).pipe(
		Effect.mapError((e) => referenceFailed("render", sqlMessage(e)))
	)

/** The right side of a case as it runs: the reference's statements, computed on the host, or a Lowering. */
type RightSide =
	| { readonly kind: "reference"; readonly stated: Stated }
	| { readonly kind: "lowering"; readonly lowering: Lowering }

/**
 * A case as both sides run it, resolved once, before any SQL: its facts repeated under fresh keys when its perturbation
 * multiplies them, the perturbation both readings run under, and its right side. The scaled reference completes only so
 * many region rows, which repeated facts can pass (its refusal `scaledPast`): such a case runs with its facts as
 * generated and its multiplier 1, for both sides and both readings alike, its outcome naming that perturbation.
 */
interface ActiveCase {
	readonly case: QueryCase
	readonly perturbation: Perturbation
	readonly right: RightSide
}

/**
 * The case `input` drawn under `perturbation` against the reference, `multiplied` its facts repeated by the
 * perturbation's multiplier: the reference's statements of it, or of the case as generated, the multiplier 1, when the
 * scaled reference refused it.
 */
const referenceCase = (
	input: QueryCase,
	multiplied: QueryCase,
	perturbation: Perturbation
): Effect.Effect<ActiveCase, OracleFailure> => {
	const stated = referenceStatements(multiplied, perturbation.multiplier)
	if (Result.isSuccess(stated)) {
		return Effect.succeed({
			case: multiplied,
			perturbation,
			right: { kind: "reference", stated: stated.success }
		})
	}
	const refusal = stated.failure
	switch (refusal.refusal.kind) {
		case "unsupported":
			return Effect.fail(referenceFailed("state", refusal.message))
		case "scaledPast":
			return Effect.fromResult(referenceStatements(input, 1)).pipe(
				Effect.mapBoth({
					onFailure: (e) => referenceFailed("state", e.message),
					onSuccess: (asGenerated): ActiveCase => ({
						case: input,
						perturbation: { ...perturbation, multiplier: 1 },
						right: { kind: "reference", stated: asGenerated }
					})
				})
			)
	}
}

/** The case `input` drawn under `perturbation`, as both sides run it against `right` (ActiveCase). */
const activeCase = (
	input: QueryCase,
	perturbation: Perturbation,
	right: RunnerSide
): Effect.Effect<ActiveCase, OracleFailure> => {
	const multiplied: QueryCase = {
		...input,
		facts: multiplyFacts(input.schema, input.facts, perturbation.multiplier)
	}
	switch (right.kind) {
		case "lowering":
			return Effect.succeed({
				case: multiplied,
				perturbation,
				right: { kind: "lowering", lowering: right }
			})
		case "reference":
			return referenceCase(input, multiplied, perturbation)
	}
}

/** The right side of a case with what it runs: the reference's statements, or a Lowering with its program. */
type RightPlan =
	| { readonly kind: "reference"; readonly stated: Stated }
	| { readonly kind: "lowered"; readonly lowering: Lowering; readonly program: PartedStatement }

/**
 * What each side's statement is read to (sentRows): at most every row the reference states, since a statement that
 * delivers more has already disagreed with it; every row when two Lowerings meet, which state no count beforehand.
 */
const admissionOf = (right: RightPlan): Admission => {
	switch (right.kind) {
		case "reference":
			return {
				kind: "atMost",
				rows: Arr.reduce(right.stated.statements, 0, (n, st) => n + st.rows.length)
			}
		case "lowered":
			return everyDelivered
	}
}

/** The right side's run of a case on `session`: the reference's rows rendered, or its Lowering's program run. */
const rightRun = (
	session: PgConnection,
	c: QueryCase,
	right: RightPlan,
	plan: RealInstallPlan,
	admission: Admission
): Effect.Effect<SideRun, OracleFailure> => {
	switch (right.kind) {
		case "reference":
			return Effect.map(referenceRun(session, right.stated.statements, plan), (run): SideRun => ({
				kind: "reference",
				run,
				declines: right.stated.declines
			}))
		case "lowered":
			return Effect.map(
				runProgram(session, c, right.program, right.lowering.name, admission),
				(run): SideRun => ({ kind: "lowered", run, program: right.program })
			)
	}
}

/** The statements loading a case's facts under its installation's plan, planned on the host under `stage`. */
const plannedFacts = (
	plan: RealInstallPlan,
	c: QueryCase,
	stage: "facts" | "restored facts"
): Effect.Effect<ReadonlyArray<string>, OracleFailure> =>
	fromEngine(factStatements(plan, factSet(c))).pipe(
		Effect.mapError(
			(e) => new OracleFailure({ reason: new PlanRefused({ stage, refusal: e.message }) })
		)
	)

/**
 * The differential runner.
 *
 * runOracle(case, left, right) runs one generated case on PostgreSQL 19 and compares two sides of it:
 *
 * 1. install the case's schema with the real installer, packages/engine/src/physical/install presented as the oracle's
 *    plan (install/real.ts, adopted after test/pg/physical's equivalence check of the two installers), under a schema
 *    name of the case's own (caseInstallation), and load the facts as typed literal INSERTs (install/load.ts): the
 *    installation, the facts and the planner settings sent in one flush with the savepoint the case's reading
 *    runs under (OracleSeat reading);
 * 2. lower the query with the left Lowering and run its program's one statement (shapes/index.ts PartedStatement), each
 *    placeholder filled from the case's parameter values, a relation parameter as its arrays, capturing its rows as raw
 *    output-function text (install/capture.ts) and dividing them into its parts' runs, each delivered relation's, as
 *    the runtime divides them (sentRows);
 * 3. do the same with the right side: another Lowering, or the reference evaluator, which derives the statements the
 *    query's delivery defines from the IR alone (one per heading group and per attachment), computes their rows on the
 *    host by definition and spells them by PostgreSQL's output functions at the query's own column types (reference/);
 * 4. compare the two runs statement by statement as raw text sets, and count the rows the right side repeats
 *    (compare.ts); where they disagree the case has its verdict, and reads no second time;
 * 5. read the case a second time against itself, with no reference in the judgment: the first reading's facts and
 *    settings rolled back to a savepoint, the facts stored otherwise through a fresh load (CurrentRestorage: another
 *    storage order, one value in its next twin spelling), and every lowered side run again under the complement of the
 *    first plan's settings (perturb.ts complementOf). An answer is a function of the facts, so a side whose second
 *    reading differs from its first fails the case with the verdict InvarianceFailed, never a harness failure.
 *
 * Everything runs under one savepoint of the case's rolled-back transaction (OracleSeat.rolledBack) and is rolled back
 * to it, so a case leaves nothing behind. No statement has a deadline: a statement that never ends is a hang, which the
 * case's hang guard (caseHang) reports, cancelling the statement it interrupts (pg.ts), and the mutation tester's own
 * timeout counts; no verdict rests on how long a statement took.
 *
 * An oracle property (oracleProperty) draws every case under a plan perturbation drawn with it (perturb.ts), which
 * runOracle applies: the facts repeated under fresh keys, and a subset of planner settings set for the case's
 * statements.
 *
 * Runs one case and compares its two sides (left is the baseline; the reference may only be the right side).
 */
export const runOracle = (
	input: QueryCase,
	left: Lowering,
	right: RunnerSide
): Effect.Effect<OracleOutcome, OracleFailure | InvarianceFailed, OracleSeat> =>
	runNamed(input, Option.none(), left, right)

/** runOracle of a case its suite names: the outcome's report opens with the case's label. */
export const runLabelledOracle = (
	input: LabelledCase,
	left: Lowering,
	right: RunnerSide
): Effect.Effect<OracleOutcome, OracleFailure | InvarianceFailed, OracleSeat> =>
	runNamed(input, Option.some(input.label), left, right)

const runNamed = (
	input: QueryCase,
	name: Option.Option<string>,
	left: Lowering,
	right: RunnerSide
): Effect.Effect<OracleOutcome, OracleFailure | InvarianceFailed, OracleSeat> =>
	Effect.gen(function* () {
		const seat = yield* OracleSeat
		const drawn = yield* CurrentPerturbation
		const active = yield* activeCase(input, drawn, right)
		const c = active.case
		/**
		 * One full role writes every stored relation (oracleLogin), so the catalog is the one a deployment of the
		 * schema's whole world gets.
		 */
		const installation = yield* caseInstallation(c.schema, genParamDecls(c.query))
		const plan = installation.plan
		const facts = yield* plannedFacts(plan, c, "facts")
		const restorage = yield* CurrentRestorage
		const restoration = restoredCase(c, restorage)
		const restored = yield* plannedFacts(plan, restoration.case, "restored facts")
		/** The lowerings emit the installation's own physical names, structural text domains included. */
		const names = plan.installation.names
		const leftProgram = yield* lowerSide(left, c, names)
		const rightPlan: RightPlan =
			active.right.kind === "reference"
				? active.right
				: {
						kind: "lowered",
						lowering: active.right.lowering,
						program: yield* lowerSide(active.right.lowering, c, names)
					}
		const admission = admissionOf(rightPlan)
		/** Storing `statements` and setting `under`'s planner settings, all under `stage`. */
		const stored = <S extends SetupStage>(
			stage: S,
			statements: ReadonlyArray<string>,
			under: Perturbation
		): ReadonlyArray<Staged<S>> => staged(stage, [...statements, ...plannerStatements(under)])
		return yield* seat.reading(
			[
				...staged("install", installation.statements),
				...staged("facts", ["SAVEPOINT stored"]),
				...stored("facts", facts, active.perturbation)
			],
			setupRefused,
			(session) =>
				Effect.gen(function* () {
					const leftRun: LoweredRun = {
						kind: "lowered",
						run: yield* runProgram(session, c, leftProgram, left.name, admission),
						program: leftProgram
					}
					const sideRun = yield* rightRun(session, c, rightPlan, plan, admission)
					const comparison = compareRuns(leftRun.run, sideRun.run)
					const outcome = (again: Option.Option<SecondReading>): OracleOutcome =>
						new OracleOutcome({
							case: input,
							name,
							perturbation: active.perturbation,
							plan,
							left: leftRun,
							right: sideRun,
							comparison,
							again
						})
					if (!comparison.equal) {
						return outcome(Option.none())
					}
					const second: SecondReading = {
						reordered: restoration.reordered,
						respelled: restoration.respelled,
						plan: complementOf(active.perturbation)
					}
					yield* runStaged(
						session,
						[
							...staged("restored facts", ["ROLLBACK TO SAVEPOINT stored"]),
							...stored("restored facts", restored, second.plan)
						],
						setupRefused
					)
					const order = second.reordered ? "reordered" : "in their order"
					const spelling = second.respelled ? "one value respelled" : "no value respelled"
					for (const [role, side] of loweredSides(leftRun, sideRun)) {
						const first = side.run
						const again = yield* runProgram(
							session,
							restoration.case,
							side.program,
							first.name,
							admission
						)
						const itself = compareRuns(first, again)
						if (!itself.equal) {
							return yield* new InvarianceFailed({
								role,
								side: first.name,
								readings: new Readings({
									case: input,
									first,
									again,
									comparison: itself,
									reading: second
								}),
								report: Arr.join(
									[
										`${first.name}: the facts stored otherwise (${order}, ${spelling}) under another plan deliver otherwise`,
										printOracleCase(input),
										printPerturbation(second.plan),
										printComparison(itself, "the first reading", "the second reading"),
										printRun(first),
										printRun(again)
									],
									"\n"
								)
							})
						}
					}
					return outcome(Option.some(second))
				})
		)
	})

/** The printable form of a case: the generator's. */
export const printOracleCase = (c: QueryCase): string => printQueryCase(c)

/**
 * The printable report of an outcome: the case's label where it has one, the case, the comparison, both runs and each
 * lowered side's SQL.
 */
export const printOutcome = (o: OracleOutcome): string =>
	Arr.join(
		[
			...Option.match(o.name, { onNone: () => [], onSome: (label) => [`case ${label}`] }),
			printOracleCase(o.case),
			printComparison(o.comparison, o.left.run.name, o.right.run.name),
			printRun(o.left.run),
			printRun(o.right.run),
			...Arr.map(
				loweredSides(o.left, o.right),
				([, side]) => `${side.run.name} statement:\n${side.program.statement.sql.text}`
			)
		],
		"\n"
	)

/**
 * A property's verdict on one case: it holds, or it fails with the report of why (ComparisonFailed when an oracle
 * comparison failed).
 */
export class PropertyFailed extends Data.TaggedError("PropertyFailed")<{
	readonly report: string
}> {
	override get message(): string {
		return this.report
	}
}

/** The failure of an oracle comparison, with the outcome that failed; its report printed only when it is read. */
class ComparisonFailed extends Data.TaggedError("ComparisonFailed")<{
	readonly outcome: OracleOutcome
}> {
	override get message(): string {
		return printOutcome(this.outcome)
	}
}

/** The failure of a comparison, with its outcome. */
export const comparisonFailed = (outcome: OracleOutcome): ComparisonFailed =>
	new ComparisonFailed({ outcome })

/** The plan perturbation each case draws: the facts repeated and planner settings, the settings alone, or none. */
export type Perturb = "all" | "planner" | "none"

/**
 * `effect` under a case's conditions, its perturbation and its restorage as the services the runner reads them by
 * (CurrentPerturbation, CurrentRestorage). It catches nothing: a failure, a defect or an interruption ends the case as it
 * ended, and the conditions are printed with the case (showConditioned), so every report of it, a hang's included,
 * names them.
 */
const withConditions = <A, E, R>(
	effect: Effect.Effect<A, E, R>,
	conditions: Conditions
): Effect.Effect<A, E, R> =>
	effect.pipe(
		Effect.provideService(CurrentPerturbation, conditions.perturbation),
		Effect.provideService(CurrentRestorage, conditions.restorage)
	)

/**
 * A case as its property prints it: its value by `show`, then the conditions it ran under, its perturbation where it
 * perturbs the case and its second reading's restorage.
 */
const showConditioned =
	<S>(show: (value: S) => string) =>
	([value, conditions]: readonly [S, Conditions]): string =>
		Arr.join(
			[
				show(value),
				...(isPerturbed(conditions.perturbation)
					? [printPerturbation(conditions.perturbation)]
					: []),
				`restorage: facts rotated ${conditions.restorage.shift}, value ${conditions.restorage.respell} respelled`
			],
			"\n"
		)

/** The perturbations a case of an oracle property draws. */
const perturbations = (perturb: Perturb): Gen<Perturbation> => {
	switch (perturb) {
		case "all":
			return perturbationGen
		case "planner":
			return plannerPerturbationGen
		case "none":
			return constant(unperturbed)
	}
}

/**
 * What an oracle property states (oracleProperty): its space, its required situations, the perturbation its cases draw
 * ("all": the facts repeated and planner settings; "planner": the settings alone; "none"), the oracle it is checked
 * against, its kept tokens and kills, how a case's value prints (showConditioned prints its conditions after it), and
 * the check of one case, which reads the value `T` its seat binds to the case.
 */
interface OracleSpec<S, F extends string, T, R, E> {
	readonly situations: ReadonlyArray<Reached<F>>
	readonly perturb: Perturb
	readonly oracle: Oracle
	readonly kept: ReadonlyArray<KeptToken>
	readonly kills: ReadonlyArray<Kill>
	/** The property's own search budget: its pre-conversion runs and steered cases, cited where it is stated. */
	readonly budget: Budget
	readonly show: (value: S) => string
	readonly check: (
		c: PropertyCase<F>,
		installed: T
	) => (value: S) => Effect.Effect<void, E, R | Scope.Scope>
}

/** What an oracle property draws its cases from: a space, aimed at its situations or read of its case's steering. */
type OracleSpace<S, F extends string> = Space<S> | Aimed<S, F> | Steered<S, F>

/**
 * property.explore as the property's own module hands it to a helper (oracleProperty and its kin): the helper builds the
 * search, and the call is typed where the property's features are its own closed union, the one place the runner's
 * FiniteVocabulary can be judged (a helper's F is a type parameter, which it cannot resolve).
 */
type Explore<S, F extends string, N extends Needs, E> = (
	space: Space<S> | Steered<S, F>,
	spec: ExploreStated<S, F, N, E | NeedFailed> & RequiredSituations<F>
) => Property

/** A space's values, each drawn with the conditions it runs under after it, so the two shrink together. */
const conditioned =
	<S>(space: Space<S>, perturb: Perturb): Space<readonly [S, Conditions]> =>
	(source) => [
		source.draw(space),
		{ perturbation: source.draw(perturbations(perturb)), restorage: source.draw(restorageGen) }
	]

/**
 * A property's space conditioned (conditioned): a bare space itself, an aimed space's every aim too, so a case aimed at
 * a situation runs perturbed alike, and a steered space under every steering. An aimed space conditioned is steered at
 * its aims, its property stating its situations and budget as an oracle spec does.
 */
const conditionedSpace = <S, F extends string>(
	space: OracleSpace<S, F>,
	perturb: Perturb
): Space<readonly [S, Conditions]> | Steered<readonly [S, Conditions], F> => {
	if (typeof space === "function") {
		return conditioned(space, perturb)
	}
	switch (space.kind) {
		case "aimed":
			return steeredAtList(
				conditioned(space.space, perturb),
				Arr.map(space.aims, ([situation, aim]) => [situation, conditioned(aim, perturb)] as const)
			)
		case "steered":
			return steered<readonly [S, Conditions], F>((steering) =>
				conditioned(space.under(steering), perturb)
			)
	}
}

/**
 * An oracle property whose every case runs in its one rolled-back transaction on the worker's own clone of `template`
 * (Substrate.rolledBack, OracleSeat.rolledBack), so what the template installs once per member is each case's from its
 * start: `space`'s values, each drawn with its plan perturbation and its second reading's restorage (they shrink
 * together), each checked under them (withConditions) with the template's value bound to the case's clone.
 */
export const installedOracleProperty = <S, T, const F extends string, E>(
	template: SubstrateTemplate<T>,
	space: OracleSpace<S, F>,
	spec: OracleSpec<S, F, T, OracleSeat, E>,
	explore: Explore<readonly [S, Conditions], F, { installed: TemplateNeed<RolledBack<T>> }, E>
): Property =>
	explore(conditionedSpace(space, spec.perturb), {
		needs: { installed: Substrate.rolledBack(template) },
		situations: spec.situations,
		check:
			({ installed }, c: PropertyCase<F>) =>
			([value, conditions]) =>
				Effect.flatMap(installed, (held) =>
					Effect.provideService(
						withConditions(spec.check(c, held.value)(value), conditions),
						OracleSeat,
						OracleSeat.rolledBack(held)
					)
				),
		oracle: spec.oracle,
		kept: spec.kept,
		kills: spec.kills,
		budget: spec.budget,
		show: showConditioned(spec.show)
	})

/** An oracle property (installedOracleProperty) over the base template, which installs nothing. */
export const oracleProperty = <S, const F extends string, E>(
	space: OracleSpace<S, F>,
	spec: Omit<OracleSpec<S, F, void, OracleSeat, E>, "check"> & {
		readonly check: (
			c: PropertyCase<F>
		) => (value: S) => Effect.Effect<void, E, OracleSeat | Scope.Scope>
	},
	explore: Explore<readonly [S, Conditions], F, { installed: TemplateNeed<RolledBack<void>> }, E>
): Property =>
	installedOracleProperty(baseSubstrate, space, { ...spec, check: (c) => spec.check(c) }, explore)

/**
 * An oracle property whose case runs on its own clone of the one of `templates` its value names (`seatOf`;
 * Substrate.oneOf with Substrate.fresh, so a worker builds only the templates its cases drew), provided as the Substrate
 * service, with the template's value bound to its clone, under its conditions (withConditions).
 */
export const seatedOracleProperty = <K extends string, T, S, const F extends string, E>(
	templates: Readonly<Record<K, SubstrateTemplate<T>>>,
	seatOf: (value: S) => K,
	space: OracleSpace<S, F>,
	spec: OracleSpec<S, F, T, Substrate, E>,
	explore: Explore<
		readonly [S, Conditions],
		F,
		Readonly<Record<K, TemplateNeed<SubstrateCase<T>>>>,
		E
	>
): Property =>
	explore(conditionedSpace(space, spec.perturb), {
		needs: Substrate.oneOf(templates, Substrate.fresh),
		situations: spec.situations,
		check:
			(seats, c: PropertyCase<F>) =>
			([value, conditions]) =>
				Effect.flatMap(seats[seatOf(value)], (taken) =>
					Effect.provideService(
						withConditions(spec.check(c, taken.value)(value), conditions),
						Substrate,
						taken.substrate
					)
				),
		oracle: spec.oracle,
		kept: spec.kept,
		kills: spec.kills,
		budget: spec.budget,
		show: showConditioned(spec.show)
	})

/**
 * What a failing case was caught by, as its typed failure says: the two sides' comparison (ComparisonFailed), with its
 * outcome, or one side's second reading against its first (InvarianceFailed), with that verdict.
 */
export type KillVerdict = ComparisonFailed | InvarianceFailed

/**
 * What a kill population's search (killSearched) ends with: every witness passed, so the population survived; the
 * first witness to fail failed with a verdict `V`, its report and that very case with its verdict; or the search failed
 * otherwise (a witness's defect, a hang, an unreached situation), with its report.
 */
type KillFound<S, V> =
	| { readonly kind: "survived" }
	| {
			readonly kind: "killed"
			readonly report: string
			readonly counterexample: S
			readonly verdict: V
	  }
	| { readonly kind: "failed"; readonly report: string }

/** What a kill population's search states: its required situations, its witnesses' budget, its oracle, and how a case prints. */
interface KillSpec<S, F extends string> {
	readonly situations: ReadonlyArray<Reached<F>>
	/** Its witnesses' cases: a floor of a quarter of `runs`, and up to `steered` steered cases while a situation is unreached. */
	readonly budget: Budget
	readonly oracle: Oracle
	readonly show: (value: S) => string
}

/**
 * A kill population's search (a mutant's), nested in the case that states it and run in its process (searchInline)
 * under the worker's own runner services (`services`, the case's workerCluster need), on its witnesses alone, the
 * floor and steered phase its identity `id` fixes, so a mutant is killed on every run seed or on none: `space`'s
 * values (a space, aimed or steered, as an oracle property's), each drawn with its second reading's restorage, run
 * unperturbed by `check` on the case's own seat (OracleSeat). A witness search never shrinks (reach `witnesses`), so
 * its finding is the first witness that failed.
 *
 * A check's typed failure is a verdict `V` and nothing else (KillVerdict for an oracle's): a harness failure is the
 * check's to record or a defect, never a verdict. Each witness whose check fails with one is kept by the text it
 * prints (showConditioned: its value and its conditions, which together draw it, so a population's `show` prints its
 * case whole), and the kill is the kept case whose text the finding prints. A witness that died keeps nothing, so its
 * finding is the search's failure, never a kill, and no later witness of its batch overwrites what an earlier one kept.
 */
export const killSearched = <S, const F extends string, V>(
	id: string,
	services: Context.Context<PgCluster | WorkerBudgets>,
	space: OracleSpace<S, F>,
	spec: KillSpec<S, F>,
	check: (c: PropertyCase<F>) => (value: S) => Effect.Effect<void, V, OracleSeat | Scope.Scope>,
	explore: Explore<readonly [S, Conditions], F, Needs, V>
): Effect.Effect<KillFound<S, V>, never, OracleSeat | CheckContext> =>
	Effect.gen(function* () {
		const seat = yield* OracleSeat
		const show = showConditioned(spec.show)
		const verdicts = new Map<string, { readonly value: S; readonly verdict: V }>()
		const kept =
			(drawn: readonly [S, Conditions]) =>
			(verdict: V): Effect.Effect<void> =>
				Effect.sync(() => {
					verdicts.set(show(drawn), { value: drawn[0], verdict })
				})
		const searched = yield* Effect.provideContext(
			searchInline(
				explore(conditionedSpace(space, "none"), {
					needs: {},
					situations: spec.situations,
					check: (_, c: PropertyCase<F>) => (drawn) =>
						Effect.provideService(
							withConditions(Effect.tapError(check(c)(drawn[0]), kept(drawn)), drawn[1]),
							OracleSeat,
							seat
						),
					oracle: spec.oracle,
					kept: [],
					kills: [],
					budget: spec.budget,
					show
				}),
				{ ...inlineRun(id, fnv1a32(id)), reach: "witnesses" }
			),
			services
		)
		switch (searched.kind) {
			case "explored":
			case "exhausted":
			case "replayed":
				return { kind: "survived" }
			case "failed": {
				const finding = searched.finding
				switch (finding.kind) {
					case "falsified": {
						const printed = finding.printed
						switch (printed.kind) {
							case "drawn": {
								const report = Arr.join(
									[
										`${finding.where}, shrunk: ${Formatter.format(finding.shrinking)}`,
										printed.value,
										finding.failure,
										`replay: ${finding.token}`
									],
									"\n"
								)
								return Option.match(Option.fromUndefinedOr(verdicts.get(printed.value)), {
									onNone: (): KillFound<S, V> => ({ kind: "failed", report }),
									onSome: ({ value, verdict }): KillFound<S, V> => ({
										kind: "killed",
										report,
										counterexample: value,
										verdict
									})
								})
							}
							case "undrawn":
								return { kind: "failed", report: Formatter.format(finding) }
						}
					}
					case "hung":
					case "misused":
					case "lost":
					case "unopened":
					case "unreached":
					case "stale":
					case "uncountable":
					case "unreproduced":
					case "rejected":
						return { kind: "failed", report: Formatter.format(finding) }
				}
			}
		}
	})
