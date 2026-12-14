/**
 * The engine as the deploy-only commands read it: everything `grizzle migrate`, `grizzle drift`, `grizzle roles` and
 * `grizzle uninstall` and the adapter's migration runner load of the engine, each value from a module that loads no
 * compiler (no lower/ and no analysis/ module), so a command that applies committed files compiles nothing and loads
 * nothing that compiles (test/unit/entry/deploy-graph.test.ts holds the graph). Types are read from any facade: a type
 * loads no module.
 */
export { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
export * as C from "#compiler/sql/catalog.ts"
export { levelSchemaOf } from "#compiler/deploy/snapshot/types.ts"
export { type PlanAdvice, parsePlanAdvice, planAdvices } from "#compiler/core/advice.ts"
export { nominal } from "#compiler/core/brand.ts"
export { decodeFormat, decodeFormatted } from "#compiler/ir/format-codec.ts"
export { type Formatted, formattedValue } from "#compiler/core/formatted.ts"
export { rowText } from "#compiler/core/decoder.ts"
export {
	CompileError,
	compileReasonText,
	isCompileError,
	malformedArtifact,
	namedSpelling,
	refusalSite
} from "#compiler/core/errors.ts"
export { formatRefusal, recordedFormatText, servedFileFix } from "#compiler/core/format.ts"
export { servedReserve } from "#compiler/served/reserve.ts"
export { readCaller } from "#compiler/core/host.ts"
export {
	admittedIdentifier,
	conversionOf,
	dataStepRecheckName,
	declaredAlike,
	handleFaultText,
	handleMaxBytes,
	identifierOf,
	identity,
	type InstallationKey,
	type InstallationKeyFault,
	installationKeyFaultText,
	installationRoleOf,
	internalsSchema,
	liveSlotOf,
	maxRolePrefixBytes,
	nameFaultText,
	paramPlaceText,
	parseDeclaredName,
	parseHandle,
	parseInstallationKey,
	hashedRoleInSpace,
	parseRolePrefixBound,
	prefixPastBound,
	roleInSpace,
	type RolePrefixBound,
	rolePrefixFaultText,
	prefixedSpaceOf
} from "#compiler/core/identity.ts"
export { type Identifier, SchemaFingerprint } from "#compiler/core/ids.ts"
export { SourceLoc, siteText } from "#compiler/core/loc.ts"
export { silentPhases } from "#compiler/core/phase.ts"
export { statementNameBytes } from "#compiler/core/prepared.ts"
export { sha256ChunksHex, sha256Hex } from "#compiler/core/sha256.ts"
export { catalogDeparted, sqlstateClass, sqlstates } from "#compiler/core/sqlstate.ts"
export { quoteIdent, wellFormed } from "#compiler/core/text.ts"
export { trusted } from "#compiler/core/trusted.ts"
export { flightMaxBytes, messageMaxBytes } from "#compiler/core/wire.ts"
export { textArrayParam } from "#compiler/codec/recordset.ts"
export { countParam, textParam } from "#compiler/codec/scalar.ts"
export { manifestStatements, recordedSources } from "#compiler/deploy/admission/manifest.ts"
export { proofDigests, replayedOver } from "#compiler/deploy/admission/proof.ts"
export {
	defaultPrivilegesExpectations,
	installedExpectation,
	judgedSchemas,
	manifestRoles,
	privilegeFamilies,
	privilegeFamilyNames,
	roleExpectation
} from "#compiler/deploy/admission/roles.ts"
export { noDeclarations, renameOf } from "#compiler/deploy/diff/plan.ts"
export {
	createsTable,
	type FolderStep,
	folderStep,
	folderStepText,
	type RunVerdict,
	runStep,
	firstLedgerPlace,
	runVerdictText,
	type StepFile
} from "#compiler/deploy/ledger/compat.ts"
export {
	decideFolder,
	type HistoryFault,
	type HistoryFolder,
	historyFault
} from "#compiler/deploy/ledger/decide.ts"
export {
	autovacuumProbe,
	ledgerState,
	ledgerStatements,
	type FilePlaces,
	type FolderPlaces,
	folderPlaces,
	type FormerLedger,
	internalNameAt,
	type LedgerPlace,
	formerLedgerName,
	formerLedgerStatements,
	formerRunName,
	proofsIdent,
	lockTimeoutStatement,
	recheckNameAt,
	proofStatements
} from "#compiler/deploy/ledger/ledger.ts"
export { replayLocks } from "#compiler/deploy/locks/demand.ts"
export {
	draftedWhole,
	metaFileName,
	metaSource,
	metaTarget,
	orderFolderFiles,
	parseMigrationName,
	readMeta,
	recordedStanding,
	parseFolderName,
	statementOrigin
} from "#compiler/deploy/render/folder.ts"
export { compareOrdinals, ordinalAfter } from "#compiler/deploy/ledger/ordinal.ts"
export {
	findMarkers,
	isNoTransaction,
	noTransactionMarker,
	splitStatements,
	textLines
} from "#compiler/deploy/render/markers.ts"
export { isEntryOf, laidOut, laidOutFiles } from "#compiler/deploy/render/parts.ts"
export { fillStatement, resolveVariables, variablesOf } from "#compiler/deploy/render/variables.ts"
export {
	crossSnapshot,
	emptyFingerprint,
	emptySnapshot,
	installedState,
	openSnapshot
} from "#compiler/deploy/snapshot/read.ts"
export { decoderLoginOf } from "#compiler/deploy/snapshot/objects.ts"
export { recordedComments } from "#compiler/deploy/snapshot/recorded.ts"
export { servedSnapshot } from "#compiler/deploy/snapshot/served.ts"
export { manifestFileName, snapshotFileName } from "#compiler/deploy/snapshot/types.ts"
export { folderLawsOf } from "#compiler/ir/products.ts"
export {
	checkpoint,
	dataStepBracket,
	immutableTriggerName,
	truncateTriggerName
} from "#compiler/physical/ddl/immutable.ts"
export {
	ledgerRunTableName,
	ledgerTableName,
	loadedModuleColumns,
	planAdviceModule,
	proofsTableName
} from "#compiler/physical/ddl/ledger.ts"
export { parseIdent } from "#compiler/physical/obligations/graph.ts"
export { servedSession } from "#compiler/program/session.ts"
export { mcpDirectory, mcpPath, servedDirectory, servedPath } from "#compiler/served/forms.ts"
export {
	costChosen,
	emit,
	emitCatalog,
	emitCatalogCommands,
	emitCommands,
	filledText
} from "#compiler/sql/emit.ts"
export { differenceShown, escaped } from "#compiler/sql/escape.ts"
export { leadingTokens, lex } from "#compiler/sql/lexer.ts"
export { emptyNameMap } from "#compiler/sql/naming.ts"
export {
	adviceSettingName,
	looksLikeLiteralPack,
	printCommentTarget,
	printObjectName,
	terminationWaitMaxMillis
} from "#compiler/sql/print.ts"
export { identityHooks, transformCreateIndex, transformStatement } from "#compiler/sql/transform.ts"

export { literalPackFault } from "#compiler/physical/ddl/literal.ts"
/**
 * max_stack_depth's default, in kilobytes: how deep a backend's stack may grow before PostgreSQL refuses to recurse
 * further, which its regex compiler checks as it walks its NFAs (regexMaxDepth). It is the superuser's setting, which
 * no role grizzle admits can change, so grizzle migrate refuses a server whose setting is below it.
 *
 * @limitKind published
 * @owner PostgreSQL 19.0
 * @unit kilobytes
 * @scope max_stack_depth, as pg_settings reports it, of the server grizzle's patterns are compiled on
 * @constraint configurable default
 * @source https://github.com/postgres/postgres/blob/REL_19_0/doc/src/sgml/config.sgml#L2328
 * @quote The default setting is two megabytes (<literal>2MB</literal>)
 * @verified 2026-11-20
 */
export const maxStackDepth = 2_048
