/**
 * The serving plan: what a login's runtime serves its programs by, every module of it one DbLayer.make loads — the
 * snapshot it is given and the fingerprint it records, the ledger and its statements, the footprint of its programs,
 * and the basis its law model is compiled over. What only generate, check and migrate read is plan/migration.ts's, whose
 * modules a runtime never loads.
 */
export { Naming, namedEffect } from "#compiler/core/naming.ts"
export {
	type BoundSql,
	type CompleteFolder,
	type LedgerFileRow,
	type LedgerFolderRow,
	ledgerState,
	type LedgerState,
	enterStatement,
	ledgerStatements,
	type LedgerStatements,
	type PartialFolder
} from "#compiler/deploy/ledger/ledger.ts"
export {
	codebookOf,
	derivedHolds,
	recordHolds,
	rosterFates,
	historyOf
} from "#compiler/deploy/snapshot/build.ts"
export type { Crossing } from "#compiler/core/crossing.ts"
export {
	type DraftedFrom,
	emptyFingerprint,
	emptySnapshot,
	openSnapshot
} from "#compiler/deploy/snapshot/read.ts"
export {
	type DecodedSnapshot,
	decodedSnapshot,
	installedRoles,
	type InstalledIndexes,
	servedAt,
	servedOverBase,
	servedSnapshot,
	snapshotIndexes,
	snapshotResolver,
	type UninstalledRole
} from "#compiler/deploy/snapshot/served.ts"
export type { RealityReading } from "#compiler/analysis/schema.ts"
export { rosterCodebook, servedCodebook } from "#compiler/ir/codes.ts"
export {
	type CommittedSnapshot,
	type CompileFacts,
	type DeploySnapshot,
	type EmptySnapshot,
	type SnapshotIndexKey,
	type LawColumnHolds,
	manifestFileName,
	type OrderedSnapshotIndexKey,
	type PriorSnapshot,
	type ServedSnapshot,
	type SnapshotContent,
	type SnapshotDerived,
	type SnapshotFile,
	type SnapshotFiles,
	snapshotFileName,
	type SnapshotIndex,
	type SnapshotLevel,
	type SnapshotTable,
	type SnapshotTables
} from "#compiler/deploy/snapshot/types.ts"
export { ledgerTableName } from "#compiler/physical/ddl/ledger.ts"
export {
	type DescribedLaw,
	type InstallBasis,
	installBasis,
	type PlanBasis,
	planBasis,
	readingWithin
} from "#compiler/physical/install/plan.ts"
export { installationsOf } from "#compiler/schema/own.ts"
export { readableOver } from "#compiler/analysis/derived/canonical.ts"
export {
	footprintOf,
	type RoleProgram,
	type ServedReach,
	servedImportsOf,
	servedReachOf
} from "#compiler/schema/reach.ts"
export { type RefusedProgram, refusedProgram } from "#compiler/served/unserved.ts"
export type { SessionsLimit } from "#compiler/core/connections.ts"
export type { Sla } from "#compiler/core/sla.ts"
export {
	type ServedAbove,
	type ServedChange,
	type ServedContext,
	servedDirectory,
	type ServedFile,
	type ServedFootprint,
	type ServedReadLive,
	type LiveGap,
	type ServedLive,
	type UncoveredRead,
	type UnsourcedLogin,
	type ServedKey,
	type ServedKeyLaws,
	type MemberForm,
	type ServedMember,
	type ServedMemberForm,
	type ServedPage,
	type ServedPageRequest,
	type ServedPageProgram,
	type ServedParamDomain,
	servedPath,
	type ServedPrologue,
	type ServedRead,
	type ServedRecords,
	type ServedRefusals,
	type ServedRoleForm,
	type ServedRoutes,
	type ServedSession,
	type ServedTable,
	type ServedTables,
	type ServedVariants
} from "#compiler/served/forms.ts"
export {
	assembled,
	type AssembledText,
	type CutText,
	type Parted,
	type PartedUnit
} from "#compiler/runtime/write/parted.ts"
export { servedFile } from "#compiler/served/json.ts"
export {
	type ServedAttach,
	type ServedAttached,
	type ServedCarried,
	type ServedFused,
	type ServedPart,
	type ServedProgram,
	type ServedReadBack,
	type ServedRiddenSource,
	type ServedRoots,
	type ServedSource,
	type ServedSpec,
	type ServedSpine,
	type ServedSentStatement,
	type ServedSpineAttachment,
	type ServedTree
} from "#compiler/served/read.ts"
