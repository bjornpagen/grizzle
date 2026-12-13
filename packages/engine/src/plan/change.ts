/**
 * The change plan: what a compiled ChangeSet is, and what the shell runs it by — its write program, the normalization of
 * its facts, its statements' binding, and the outcome, witness and refusal its rows are read into.
 */
export type { Family } from "#compiler/ir/family.ts"
export { headingColumns } from "#compiler/ir/law.ts"
export type { TheoryTable } from "#compiler/ir/law.ts"
export type {
	AboveLaw,
	AboveRefusedLaw,
	AnyChangeSet,
	ArraysOf,
	ChangeSetOf,
	FactsCheck,
	KeyHost,
	Law,
	OwnLaw,
	PlannedStrata,
	RecordedLaw,
	BrokenLaws,
	DrawnBy,
	RefusedLaw,
	RefusingObject,
	StatedLaw,
	Witness,
	WritesOf
} from "#compiler/types/changeset/changeset.ts"
export {
	type ChangeSetInput,
	type ChangeSetValue,
	isChangeSetValue,
	parseChangeSet,
	type ParsedChangeSet
} from "#compiler/write/changeset/value.ts"
export { outcomeKind } from "#compiler/runtime/write/net.ts"
export type { RelationCounts, WrittenCounts } from "#compiler/core/counts.ts"
export {
	type BindFrame,
	inForce,
	narrowed,
	type Transport
} from "#compiler/runtime/write/transport.ts"
export type { InputTransport, LockTable, StageTexts } from "#compiler/sql/ast.ts"
export type { WriteFrontend } from "#compiler/write/frontend/compile.ts"
export { claimsKeyOf, entryKeyOf, fillContexts } from "#compiler/write/frontend/entry.ts"
export {
	type ChangeEntry,
	type ChangeForm,
	type ChangeRefused,
	compileParsed,
	type CompiledVariants,
	compilingLogin,
	loginChanges,
	noneKept,
	parsedChange,
	type RoleChanges,
	type RoleView,
	RoleViews,
	type ServableEntry,
	servableEntry,
	type ServableRole,
	type ServableVariants,
	servableRole,
	servableRoles,
	servableChanges,
	variantsEntries,
	type WorkloadPlace,
	workloadPlaceText
} from "#compiler/program/workload/change.ts"
export {
	type BorrowFacts,
	borrowFacts,
	installationWrites,
	installedBorrows,
	recordedChanges,
	regroupedChanges,
	type UnrecordedWrite
} from "#compiler/program/isolation/borrows.ts"
export type { RelationWrite } from "#compiler/core/certificate.ts"
export { derivedUnitRelations } from "#compiler/program/isolation/input.ts"
export {
	installationOrder,
	sweepKeyFault,
	type BorrowInstallation
} from "#compiler/analysis/isolation/borrows.ts"
export {
	borrowRefused,
	rankedRoles,
	refusedMembers
} from "#compiler/program/isolation/certification.ts"
export { guardedRelations, lockRanks } from "#compiler/write/borrow/plan.ts"
export type { LockOrder, MemberAt, MemberName, RefusedMember } from "#compiler/core/certificate.ts"
export { memberNameText } from "#compiler/core/errors.ts"
export { compiledFacts, extractNames } from "#compiler/program/isolation/member-facts.ts"
export type { ExtractNames } from "#compiler/program/isolation/extract.ts"
export { noPlannedFrontends } from "#compiler/program/workload/planned.ts"
export { loginRole, programsOn, runsOn } from "#compiler/program/workload/roles.ts"
export { factsDecoderOver } from "#compiler/program/decode.ts"
export { insertPreviewOver } from "#compiler/program/preview.ts"
export type { FactsDecoder } from "#compiler/types/changeset/decode.ts"
export type { InsertPreview } from "#compiler/types/changeset/preview.ts"
export {
	type ReadCalled,
	readCalled,
	type WorkloadProgram
} from "#compiler/program/workload/value.ts"
export type { WriteNames } from "#compiler/write/insert/statement.ts"
export { type GroupData, type MemberFacts, memberSlots } from "#compiler/runtime/write/normalize.ts"
export type { CarrierScope, OwnStep, WriteStep } from "#compiler/runtime/write/steps.ts"
export type { ArtifactStatement, WriteArtifact } from "#compiler/write/program/artifact.ts"
export {
	admittedCall,
	bindSettled,
	bindWrite,
	type BoundStatement,
	type BoundWrite
} from "#compiler/runtime/write/bind.ts"
export type { AdmittedFacts, CallSnapshot } from "#compiler/runtime/write/normalize.ts"
export type { Execution } from "#compiler/runtime/write/executions.ts"
export type { ArrayMeasure, BoundParam, MeasuredArray } from "#compiler/core/wire.ts"
export { type CompiledWrite, compileWrite, type LockPlan } from "#compiler/write/program/compile.ts"
export type { ExecutionPart } from "#compiler/runtime/write/executions.ts"
export type { ClosedRows, ClosedTable } from "#compiler/ir/rel.ts"
export { closedNamed } from "#compiler/runtime/write/fill.ts"
export {
	type CallLocks,
	type FlightStatement,
	type FlightWrite,
	loadWrite,
	type NothingRecorded,
	type ServedWrite,
	type StageStep,
	type WriteAdvice,
	type WriteCounts,
	type WriteImmediate
} from "#compiler/runtime/write/flight.ts"
export { countsUnder } from "#compiler/write/borrow/counts.ts"
export { type ArrayMember, memberFactsOf } from "#compiler/runtime/write/members.ts"
export {
	flightOf,
	projectWrite,
	type ServableWrite,
	servableWrite,
	writeAdvice
} from "#compiler/write/program/served.ts"
export {
	interpretRows,
	type KeyDecoder,
	type KeyWitness,
	keyWitness,
	witnessDecoder
} from "#compiler/runtime/write/outcome.ts"
export {
	type AboveJudgement,
	aboveJudgement,
	type HostJudgement,
	hostJudgement,
	type RefusedLaws,
	type Refuser,
	type StatedRows,
	type StatementAt,
	statementRelations
} from "#compiler/runtime/write/witness.ts"
export {
	type ConcurrentChange,
	type LawDetail,
	readChangeDetail,
	readLawDetail
} from "#compiler/runtime/write/refusal.ts"
export { variantOn, variantsTraverse } from "#compiler/served/variants.ts"
export {
	type BindRefusal,
	type BoundDocument,
	bindDocument,
	copyStages
} from "#compiler/load/ingest.ts"
export { type DocOrdinal, docOrdinal } from "#compiler/load/types.ts"
