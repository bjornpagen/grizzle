/**
 * The migration plan: what a migration is, and what generate, check and migrate draft, review and apply it by, every
 * module of it one a login's runtime never loads — the draft and its folder, its markers, the installation it installs
 * and the manifest it records, and the workload's access compile. What a runtime also reads, the snapshot, the ledger,
 * the footprint and the basis, is plan/serve.ts's.
 */
export type { ManifestStatement } from "#compiler/sql/ast.ts"
export type { InstalledLoad } from "#compiler/load/compile.ts"
export { loadFile, loadText } from "#compiler/load/json.ts"
export { servedLoadOf } from "#compiler/load/project.ts"
export type { ServedLoad } from "#compiler/load/served.ts"
export { variantsMap } from "#compiler/served/variants.ts"
export {
	type InstalledStatements,
	manifestStatements,
	type RecordedSource,
	recordedSources,
	type ReplayedObject
} from "#compiler/deploy/admission/manifest.ts"
export type { ReplayedStatement } from "#compiler/deploy/snapshot/recorded.ts"
export {
	type ProofDigest,
	proofDigests,
	type ProvedObject,
	replayedOver
} from "#compiler/deploy/admission/proof.ts"
export {
	proofsIdent,
	type ProofStatements,
	proofStatements
} from "#compiler/deploy/ledger/ledger.ts"
export {
	loadedModuleColumns,
	planAdviceModule,
	proofsTableName
} from "#compiler/physical/ddl/ledger.ts"
export {
	dataStepBracket,
	immutableTriggerName,
	truncateTriggerName
} from "#compiler/physical/ddl/immutable.ts"
export {
	type GraphIdent,
	namedIdent,
	parseIdent,
	qualifiedIdent
} from "#compiler/physical/obligations/graph.ts"
export {
	type AbandonedSchema,
	type Declarations,
	type DeclaredWrite,
	noDeclarations,
	type Rename
} from "#compiler/deploy/diff/plan.ts"
export { handleRenames } from "#compiler/deploy/diff/declared.ts"
export { type Named, namedSpelling } from "#compiler/core/errors.ts"
export { decideFolder, type FolderRefusal } from "#compiler/deploy/ledger/decide.ts"
export { replayLocks } from "#compiler/deploy/locks/demand.ts"
export {
	type FolderLaws,
	type FolderNaming,
	type FolderName,
	lossDecisions,
	lossText,
	metaFileName,
	type MigrationFolder,
	type MigrationMeta,
	type MigrationName,
	orderFolderFiles,
	parseMigrationName,
	readMeta,
	type ReadMeta,
	type RecordedStanding,
	type FileMode,
	type StandingFault,
	type StatementOrigin,
	parseFolderName,
	type ParsedFolderName
} from "#compiler/deploy/render/folder.ts"
export type { FolderOrdinal } from "#compiler/deploy/ledger/ordinal.ts"
export {
	generatedFileMaxBytes,
	isEntryOf,
	type LaidOutFile,
	laidOut,
	laidOutFiles
} from "#compiler/deploy/render/parts.ts"
export {
	customMigration,
	type DraftInput,
	draftMigration,
	draftOf,
	generateMigration,
	type GenerateResult,
	type MigrationDraft,
	planMigration,
	type PlannedDraft,
	renderMigration
} from "#compiler/deploy/render/generate.ts"
export type { History } from "#compiler/ir/codes.ts"
export {
	findMarkers,
	isNoTransaction,
	noTransactionMarker,
	splitStatements,
	textLines
} from "#compiler/deploy/render/markers.ts"
export {
	derivedFacts,
	writeRuntimeSnapshot,
	writeSnapshot
} from "#compiler/deploy/snapshot/build.ts"
export { decoderLoginOf } from "#compiler/deploy/snapshot/objects.ts"
export {
	type Borrow,
	type BorrowAt,
	type BorrowLock,
	type BorrowFault,
	type BorrowMode,
	type KeyField,
	type KeySite,
	type KeySource,
	type OrderEdge
} from "#compiler/core/certificate.ts"
export { servedWorkloadExtension } from "#compiler/physical/access/extension.ts"
export { completeInstallOptions } from "#compiler/physical/complete.ts"
export {
	type CellApart,
	type KeyAt,
	literalPackFault,
	type OwnerRole,
	type PackAgainst,
	type PackFault,
	type PackReader,
	type Parting
} from "#compiler/physical/ddl/literal.ts"
export type { Installation } from "#compiler/physical/install/compile.ts"
export { noAdvice } from "#compiler/sql/advice.ts"
export {
	type InstallationMap,
	installationMapOf,
	type InstalledIdentifier,
	installationOver,
	installedIdentifiersOf,
	type MappedConstraint,
	type MappedFunction,
	type MappedIdentity,
	type MappedTable
} from "#compiler/program/install.ts"
export {
	accessDrift,
	accessDriftText,
	compileWorkload,
	loginFootprints,
	parsedWorkloads,
	planWorkload,
	type PlannedWorkload,
	plannedWorkload,
	type ProgramFootprints,
	type ServedWorkloadPlan,
	servedWorkload,
	servesRead,
	type WorkloadFootprints,
	type WorkloadPlanRefused
} from "#compiler/program/workload/compile.ts"
export type { Footprint, Routes } from "#compiler/logical/routes.ts"
export { servedRosters } from "#compiler/program/served.ts"
export { servedDifference, servedPartingText } from "#compiler/served/difference.ts"
export { servedText } from "#compiler/served/json.ts"
export { mcpCatalogueText } from "#compiler/served/catalogue.ts"
export { memberWire, roleWire } from "#compiler/live/member.ts"
export { type UnservedMember, type UnservedReason } from "#compiler/served/unserved.ts"
export { filledText } from "#compiler/sql/emit.ts"
export { leadingTokens, lex, type Token } from "#compiler/sql/lexer.ts"
export {
	dataStepRecheckName,
	identifierOf,
	identity,
	type InstallationRole,
	installationRoleOf,
	liveSlotOf,
	type InstalledRoleTooLong,
	roleInSpace,
	type RoleSpace
} from "#compiler/core/identity.ts"
export {
	type InstallationNames,
	resolveVariables,
	type Variable,
	type VariableFault,
	variableOf,
	type VariableStatement
} from "#compiler/deploy/render/variables.ts"
export { servedMembers } from "#compiler/write/program/served-members.ts"
export { servedMatchers } from "#compiler/served/matchers.ts"
export { dropLiveSlot } from "#compiler/physical/ddl/live.ts"
export {
	type CallOf,
	type ColdPlans,
	coldPlans,
	type CompiledLocks,
	demandCount,
	eitherLocked,
	type LockedRelation,
	type LockedRelations,
	lockedRelations,
	type PlannedCall,
	type PlannedEntries,
	type PlannedOutcomes,
	type PlannedQueries,
	type PlannedRealization,
	type PlannedSession,
	plannedQueries,
	type RealizedEntries,
	realizedQueries,
	readCall,
	servedPins,
	writeCall,
	writeReserve
} from "#compiler/program/planned.ts"
export type { IndexDemand } from "#compiler/physical/planned/graph.ts"
export { pageVariants } from "#compiler/lower/shapes/page/seek.ts"
export type { HeldContext } from "#compiler/served/variants.ts"
export {
	type CallStatements,
	type SentStatement,
	type SentStep,
	servedStatements
} from "#compiler/program/statements.ts"
export { enterQuery, fenceQuery, plannedEntry, sealQuery } from "#compiler/deploy/ledger/ledger.ts"
export type { PlannedGraph } from "#compiler/physical/planned/graph.ts"
