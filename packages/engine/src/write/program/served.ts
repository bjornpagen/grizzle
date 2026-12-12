/**
 * A compiled write as a served file holds it (runtime/write/flight.ts ServedWrite): `projectWrite` takes from the
 * compiled program exactly what an application reads, and `flightOf` loads it as an application of a write compiled in
 * process runs it, so every application runs the served form.
 */
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import { mapNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { isNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import type * as Result from "@bjornpagen/grizzle-text/base/result"
import { unwrap } from "#compiler/core/canonical.ts"
import type { Repeat } from "#compiler/core/effect.ts"
import type { CompileError } from "#compiler/core/errors.ts"
import type { Codebook } from "#compiler/ir/codes.ts"
import { type ValueParamDecl, callerParams, type ClockParamDecl } from "#compiler/ir/products.ts"
import type { ClosedTable } from "#compiler/ir/rel.ts"
import type {
	DeclaredValue,
	LockRank,
	RelationColumn,
	ServedSlot,
	SlotColumn,
	WriteParamSlot
} from "#compiler/lower/conservative/types.ts"
import type { HostBinding } from "#compiler/runtime/write/bind.ts"
import { type Binding, prepareBinding } from "#compiler/runtime/write/binding.ts"
import {
	type FlightSetting,
	type FlightWrite,
	loadWrite,
	type NothingRecorded,
	type ServedPartedForm,
	type ServedStatement,
	type ServedWrite,
	type WriteAdvice,
	type WriteCounts,
	type WriteImmediate
} from "#compiler/runtime/write/flight.ts"
import { borrowedSettings, sentWhere, type WholeStep } from "#compiler/runtime/write/steps.ts"
import type { PatternReads } from "#compiler/scalar/regex/matcher.ts"
import type { ServedReadBack } from "#compiler/served/read.ts"
import { servedReadBacks } from "#compiler/served/spine.ts"
import { transportAdvice } from "#compiler/sql/advice.ts"
import { type Dml, isDml, type LockTable, type StageCopy } from "#compiler/sql/ast.ts"
import { call, lit, provedSelect, targetAs, types } from "#compiler/sql/build.ts"
import { stageTexts } from "#compiler/sql/emit.ts"
import { costChosen, emit } from "#compiler/sql/emit.ts"
import type { PlanResolver } from "#compiler/sql/index-ref.ts"
import { emptyNameMap } from "#compiler/sql/naming.ts"
import { joinPlans, type ReadPlan } from "#compiler/sql/plan.ts"
import { type Reach, ReachOf } from "#compiler/sql/reach.ts"
import type { AccessIndexRequest } from "#compiler/sql/requests.ts"
import type { CountsHeld } from "#compiler/write/borrow/counts.ts"
import { transactionLocks } from "#compiler/write/borrow/function.ts"
import { carrierSettings } from "#compiler/write/carriers/carriers.ts"
import type { WriteFrontend } from "#compiler/write/frontend/compile.ts"
import type {
	ArtifactStatement,
	PlaceholderAt,
	WriteArtifact
} from "#compiler/write/program/artifact.ts"
import type { CompiledWrite, HeldCounts, LockProof } from "#compiler/write/program/compile.ts"
import { decideBinding } from "#compiler/write/program/decide.ts"
import { type FlightBody, flightBody } from "#compiler/write/program/flight-function.ts"
import { repeatOf } from "#compiler/write/program/repeat.ts"
import { partedOf, wholeOf } from "#compiler/write/program/single.ts"

/** A relation input's column as its encoder reads it: its name and type. */
const slotColumn = (column: RelationColumn): SlotColumn =>
	Object.freeze({ name: column.name, type: column.type })

/** A declared parameter's placeholder as a served file holds it (ServedSlot): a relation's columns each its name and
 * type. */
const servedDeclared = (value: DeclaredValue): ServedSlot<DeclaredValue> => {
	switch (value.kind) {
		case "scalar":
			return value
		case "relation":
			return Object.freeze({ ...value, columns: Object.freeze(value.columns.map(slotColumn)) })
	}
}

/** A placeholder as a served file holds it (ServedSlot): each column of a relation input its name and type, an
 * admission's the placeholder it admits as one is held. */
const servedWriteSlot = (slot: WriteParamSlot): ServedSlot<WriteParamSlot> => {
	switch (slot.kind) {
		case "scalar":
		case "lock":
		case "reserve":
			return slot
		case "pattern":
		case "seek":
			return defect(
				"a pattern parameter's placeholder in a write, whose ChangeSet declares none (write/frontend/compile.ts merge)"
			)
		case "relation":
		case "member":
			return Object.freeze({ ...slot, columns: Object.freeze(slot.columns.map(slotColumn)) })
		case "nestedRows":
			return Object.freeze({
				kind: slot.kind,
				placeholder: slot.placeholder,
				number: slot.number,
				stratum: slot.stratum,
				relation: slot.relation,
				rows: slot.rows,
				part: slot.part,
				columns: Object.freeze(slot.columns.map(slotColumn))
			})
		case "admission":
			return Object.freeze({ ...slot, admits: servedDeclared(slot.admits) })
	}
}

/** A single statement's form as data: its text by its units (write/program/single.ts partedOf), each placeholder's slot
 * as data. */
const servedPartedForm = (
	s: Extract<ArtifactStatement, { readonly kind: "parted" }>
): ServedPartedForm => {
	const parted = partedOf(s.ast, s.bound, s.spec.paramSlots.map(servedWriteSlot), s.units)
	return Object.freeze({ units: mapNonEmpty(parted.units, (unit) => Object.freeze(unit)) })
}

/** A whole statement's form as data: its text as one part, sent where its step is (write/program/single.ts wholeOf),
 * each placeholder's slot as data. */
const wholeForm = (
	s: Extract<ArtifactStatement, { readonly kind: "whole" }>,
	step: WholeStep
): ServedPartedForm => {
	const bound: Dml = isDml(s.bound)
		? s.bound
		: defect(`a write statement is a query or a write of rows, never a ${s.bound.kind}`)
	const parted = wholeOf(bound, s.spec.paramSlots.map(servedWriteSlot), sentWhere(step))
	return Object.freeze({ units: mapNonEmpty(parted.units, (unit) => Object.freeze(unit)) })
}

/** A statement of the artifact as its served write holds it: none of a read-back's, which the read-back's own program
 * runs; a single statement's by its units, any other's whole. */
const servedStatements = (s: ArtifactStatement): ReadonlyArray<ServedStatement> => {
	switch (s.kind) {
		case "whole":
			return s.step.kind === "readBack"
				? []
				: [
						Object.freeze({
							kind: "whole",
							step: s.step,
							form: wholeForm(s, s.step)
						})
					]
		case "parted":
			return [Object.freeze({ kind: "parted", step: s.step, form: servedPartedForm(s) })]
	}
}

/**
 * A compiled write as everything past its compile reads it: its application and the served file that holds it
 * (projectWrite, flightOf; adapter/served/project.ts), the installation's grants (program/workload/compile.ts
 * servedReaches) and its role's classifier (adapter/served/project.ts refusalsOf). What its flight was proved by
 * (write/program/compile.ts LockProof) and the rank of each lock kind it borrows (lower/conservative/types.ts LockRank),
 * which certification gives it; its statements as its application runs them, but the read-backs', which their own
 * programs run, each its text, parts and slots (ServedStatement); its read-backs
 * as its served file holds them (served/spine.ts servedReadBacks); its declared and clocked
 * parameters, its binding; and of its front end the schema it compiled against, the relations it writes and the codes it reads. A compiled write's
 * artifact holds each statement's SQL AST beside its text, which its certification's facts read and nothing after
 * (program/isolation/member-facts.ts), so the servable write holds no AST, no schedule, no placement and no analysis:
 * what the installation reads of its statements is the plan they were bound with (`plan`), which names aliases,
 * index requests and join methods alone.
 */
export interface ServableWrite {
	readonly locks: LockProof
	readonly ranks: ReadonlyArray<LockRank>
	readonly bulk: ReadonlyArray<string>
	readonly immediate: WriteImmediate
	/** What a loader's call of it runs first where its installation holds counts (write/program/compile.ts HeldCounts). */
	readonly counts: HeldCounts
	readonly statements: ReadonlyArray<ServedStatement>
	readonly readBacks: ReadonlyArray<ServedReadBack>
	/** The statement setting what its flight's statements set for later ones to its text over nothing
	 * (`nothingRecordedOf`). */
	readonly nothingRecorded: NothingRecorded
	readonly params: ReadonlyArray<ValueParamDecl>
	readonly clocked: ReadonlyArray<ClockParamDecl>
	readonly binding: Binding
	readonly frontend: Pick<WriteFrontend, "schema" | "written" | "codes">
	/** What a repeat of its call does (write/program/repeat.ts repeatOf), which an MCP door states of its tool. */
	readonly repeat: Repeat
	/**
	 * The plan of every statement its flight may send, each bound under its transaction's one scope (sql/bind.ts), so no
	 * two of them share an alias: each statement, the read-backs' own and the admission among them, a single statement's
	 * every unit. The installation asks an index for each of its requests and resolves them (physical/install/compile.ts),
	 * and generate prints its advice, the one its transaction sends whichever of its statements and units a call sends,
	 * since an atom of an unsent one targets no relation of the call's (sql/advice.ts).
	 */
	readonly plan: ReadPlan<AccessIndexRequest>
	/**
	 * What every statement its flight may send reaches as PostgreSQL runs it (sql/reach.ts), read off each statement as
	 * it was bound (WriteArtifact `bound`), what PostgreSQL receives, before the AST goes: each statement, the
	 * read-backs' own and the admission among them, which a bound of the queries one call plans, and of the relations it
	 * locks, follows into the installation (program/planned.ts), each scan under the alias its plan names it by.
	 */
	readonly reach: Reach
	/** Its flight as one function's body (write/program/flight-function.ts): its statements in order, read-backs' aside. */
	readonly flight: FlightBody
	/** The stage of each relation input its statements read, each placeholder of it as data (write/program/stages.ts). */
	readonly stages: ReadonlyArray<{
		readonly copy: StageCopy
		readonly input: string
		readonly fills: NonEmptyReadonlyArray<PlaceholderAt>
	}>
}

/**
 * Every setting `artifact`'s flight sets for a later statement of it to read (runtime/write/flight.ts ServedWrite
 * `settings`): each carrier's (write/carriers/carriers.ts carrierSettings), the carriers in their ordinals' order, its
 * own and every staged one; then, where a guard follows its borrow statement, the settings that statement records the
 * locks it took in for the guard (runtime/write/steps.ts borrowedSettings), each the empty array's text where it takes
 * none (write/borrow/statement.ts).
 */
const flightSettings = (artifact: WriteArtifact): ReadonlyArray<FlightSetting> => [
	...artifact.carriers.flatMap(carrierSettings),
	...(artifact.statements.some((s) => s.step.kind === "borrow" && s.step.statement === "guard")
		? [borrowedSettings.ids, borrowedSettings.exclusive].map((name): FlightSetting => ({
				name,
				none: "{}"
			}))
		: [])
]

/**
 * The statement setting each of `settings` to its text over nothing (runtime/write/flight.ts NothingRecorded), local
 * to the transaction, printed under no advice: none where `settings` holds none.
 */
const nothingRecordedOf = (settings: ReadonlyArray<FlightSetting>): NothingRecorded =>
	isNonEmpty(settings)
		? {
				kind: "set",
				text: unwrap(
					emit(
						provedSelect(
							"oneRow",
							settings.map((setting, at) =>
								targetAs(
									call("set_config", [
										lit.text(setting.name, types.text),
										lit.text(setting.none, types.text),
										lit.bool(true)
									]),
									`c${String(at + 1)}`
								)
							),
							[],
							[]
						),
						emptyNameMap,
						costChosen
					)
				).text
			}
		: { kind: "none" }

/** `compiled` as everything past its compile reads it (ServableWrite). */
export const servableWrite = (compiled: CompiledWrite): ServableWrite => {
	const { artifact } = compiled
	/** Each artifact statement's position among the served statements, which hold no read-back's (`servedStatements`). */
	const servedAt: Array<number | undefined> = []
	let served = 0
	for (const s of artifact.statements) {
		servedAt.push(s.kind === "whole" && s.step.kind === "readBack" ? undefined : served++)
	}
	const nothingRecorded = Object.freeze(nothingRecordedOf(flightSettings(artifact)))
	const reach = new ReachOf()
	for (const s of artifact.statements) {
		reach.statement(s.bound)
	}
	return Object.freeze({
		locks: compiled.locks,
		ranks: compiled.ranks,
		bulk: compiled.bulk,
		immediate: compiled.immediate,
		counts: compiled.counts,
		statements: Object.freeze(artifact.statements.flatMap(servedStatements)),
		readBacks: Object.freeze(servedReadBacks(artifact.readBacks)),
		nothingRecorded,
		params: compiled.params,
		clocked: compiled.clocked,
		binding: compiled.binding,
		frontend: Object.freeze({
			schema: compiled.frontend.schema,
			written: compiled.frontend.written,
			codes: compiled.frontend.codes
		}),
		repeat: repeatOf(compiled),
		plan: joinPlans(artifact.statements.map((s) => s.spec.plan)),
		reach: reach.reach(),
		flight: flightBody(artifact.statements, nothingRecorded),
		stages: Object.freeze(
			artifact.stages.map((s) =>
				Object.freeze({
					copy: s.copy,
					input: s.input,
					fills: mapNonEmpty(s.fills, (fill) =>
						Object.freeze({
							statement: defined(
								servedAt[fill.statement],
								"a stage's fill is a placeholder of a statement the write serves"
							),
							param: fill.param
						})
					)
				})
			)
		)
	})
}

/**
 * The data an application of `compiled` reads (`ServedWrite`): its declared parameters, its binding, what its flight
 * sends last (WriteImmediate), the rank of each lock kind it borrows, its reserve, `reserve` (ServedWrite `reserve`), its statements but the read-backs', which the
 * read-backs' own programs run, the statements one call sends, its own and its read-backs' after the last stratum, the
 * settings its statements set for later ones to read, its written relations' headings, and each relation input's copy
 * with its stage's texts, made under the ledger's `fence` (sql/emit.ts stageTexts).
 */
export const projectWrite = (
	compiled: ServableWrite,
	advice: WriteAdvice,
	reserve: number,
	held: CountsHeld,
	fence: LockTable
): ServedWrite => {
	const counts = servedCounts(compiled.counts, held)
	return Object.freeze({
		params: compiled.params,
		binding: compiled.binding,
		immediate: compiled.immediate,
		counts,
		ranks: compiled.ranks,
		reserve: reserve + countHolds(counts),
		bulk: compiled.bulk,
		statements: compiled.statements,
		sends:
			compiled.statements.length +
			compiled.readBacks.filter((read) => read.carried.kind === "sent").length,
		nothingRecorded: compiled.nothingRecorded,
		written: Object.freeze(
			compiled.frontend.written.map((r) =>
				Object.freeze({
					relation: r.name,
					heading: Object.freeze(
						r.heading.map((f) => Object.freeze({ name: f.name, type: f.type }))
					)
				})
			)
		),
		advice,
		stages: Object.freeze(
			compiled.stages.map((s) =>
				Object.freeze({
					stage: s.copy.stage,
					texts: stageTexts(s.copy, fence),
					input: s.input,
					fills: s.fills
				})
			)
		)
	})
}

/** What a loader's call of a write runs first (runtime/write/flight.ts WriteCounts): its held counts where its
 * installation holds them (write/borrow/counts.ts countsUnder), else nothing. */
const servedCounts = (counts: HeldCounts, held: CountsHeld): WriteCounts => {
	switch (held) {
		case "advised":
			return advisedCounts
		case "held":
			return counts.kind === "tables"
				? Object.freeze({ kind: "held", text: counts.text, holds: counts.holds })
				: unwrittenServed
	}
}

/** A write whose flight writes no table, whose loader's call runs nothing first wherever counts are held. */
const unwrittenServed: WriteCounts = Object.freeze({ kind: "unwritten" })

/** A write under plan advice, whose loader's call runs nothing first. */
const advisedCounts: WriteCounts = Object.freeze({ kind: "advised" })

/** The entries of the lock table a call's count holds take beside its relations' (WriteCounts `holds`). */
const countHolds = (counts: WriteCounts): number => {
	switch (counts.kind) {
		case "advised":
		case "unwritten":
			return 0
		case "held":
			return counts.holds
	}
}

/**
 * What a write of `compiled` is planned under (runtime/write/flight.ts ServedWrite `advice`): the plan of every
 * statement its flight may send (ServableWrite `plan`), each read resolved by the installation that serves it
 * (`resolve`), refused as UninstalledIndex where it holds no index a read reads through (sql/advice.ts
 * transactionAdvice).
 */
export const writeAdvice = (
	compiled: ServableWrite,
	resolve: PlanResolver
): Result.Result<WriteAdvice, CompileError> => transportAdvice([compiled.plan], resolve)

/** A write compiled in process as an application runs it: projected at the level it was compiled for, planned under
 * `advice` (`writeAdvice`), and loaded, as a served one is; a write compiled outside the served set, whose borrows no
 * certification bounds, its reserve the server's own locks of a transaction alone (write/borrow/function.ts
 * transactionLocks), and no loader's member, so no loader's call runs anything first (`advised`); its stages made under
 * the ledger's `fence` (sql/emit.ts stageTexts). */
export const flightOf = (
	compiled: ServableWrite,
	codes: Codebook,
	advice: WriteAdvice,
	fence: LockTable
): FlightWrite =>
	loadWrite(
		projectWrite(compiled, advice, transactionLocks, "advised", fence),
		codes,
		compiled.frontend.schema.closedTable(),
		compiled.frontend.schema.patterns
	)

/**
 * A write's host half compiled in process from its front end, no statement built (runtime/write/bind.ts HostBinding):
 * its declared parameters and its binding (decide.ts decideBinding), prepared under the installation's codes, the
 * closed table and the patterns `patterns` as a loaded write's is (runtime/write/binding.ts prepareBinding). What an
 * insertion preview binds its rows by (program/preview.ts), which reads no statement.
 */
export const hostBindingOf = (
	frontend: WriteFrontend,
	codes: Codebook,
	closed: ClosedTable,
	patterns: PatternReads
): HostBinding => {
	const binding = decideBinding(frontend)
	return Object.freeze({
		binding,
		prepared: prepareBinding(binding, callerParams(frontend.params), codes, closed, patterns),
		codes
	})
}
