/**
 * The read plan: what a compiled read or page is, and what the shell runs and decodes it by — the template and its
 * programs, their statements, forms and placeholders, and the codecs of their parameters and rows; a login's reads
 * compiled for each of its roles, and the resolver and advice a served read is planned under.
 */
export { parentUse } from "#compiler/check/scan.ts"
export type { Advice } from "#compiler/core/advice.ts"
export { encodeFailure, factPlace, slotPlace } from "#compiler/codec/fault.ts"
export {
	normalArray,
	type ParameterNormalizer,
	parameterNormalizer,
	positionalColumns,
	type RelationSpec,
	textArrayParam
} from "#compiler/codec/recordset.ts"
export {
	carrierSpecOf,
	countParam,
	paramEncoder,
	scalarCodec,
	type ScalarCodec,
	textParam
} from "#compiler/codec/scalar.ts"
export type { NormalFacts, PageFill, SizeFill } from "#compiler/ir/products.ts"
export type { CompletedOrder, GroupOrders, Heading, NodeOf, TakeBound } from "#compiler/ir/rel.ts"
export {
	type ConservativeParamSlot,
	type DeclaredParamSlot,
	type GroupMerge,
	type PageStatementSlot,
	type ProgramDelivery,
	type RelationColumn
} from "#compiler/lower/conservative/types.ts"
export { type FusedAttachment, fusedTexts, type FusedTexts } from "#compiler/runtime/lower/fused.ts"
export type { PartDivision, TaggedPart } from "#compiler/lower/parts.ts"
export type { IndexResolver } from "#compiler/physical/indexes/ref.ts"
export type { DeliveredPart, FusedStatement } from "#compiler/lower/shapes/index.ts"
export {
	compilePageOf,
	type PageArtifact,
	type PageProgram,
	type PageRequestProgram,
	type PageTemplate
} from "#compiler/lower/shapes/page/compile.ts"
export type {
	AnchoredFill,
	AnchoredVariant,
	PageComparator,
	PageDirection,
	PageVariant,
	PositionedFill,
	VariantFill
} from "#compiler/lower/shapes/page/seek.ts"
export type { SpecifiedStatement } from "#compiler/lower/template.ts"
export { type QueryTemplate, readBinding } from "#compiler/program/compile.ts"
export { queryInput, type QueryInput } from "#compiler/program/input.ts"
export {
	pageAdvice,
	pageKey,
	pagePlans,
	pageStatements,
	readAdvice,
	readPlans,
	readStatements,
	type ServablePage,
	type ServableRows,
	servableAdvice,
	servedPage,
	servedRead,
	servedReadLive,
	templateKey
} from "#compiler/program/served.ts"
export { pageStatementSlotOf } from "#compiler/runtime/lower/slots.ts"
export {
	type CompiledTemplate,
	type ExecutionRequest,
	templateFor
} from "#compiler/program/template.ts"
export { loginWorkloads } from "#compiler/program/workload/login.ts"
export { type ParsedWorkload, parseWorkload } from "#compiler/program/workload/value.ts"
export {
	type CompiledRead,
	loginReads,
	pageOf,
	ReadCompiles,
	type ReadTemplate,
	RoleReaders,
	type RoleReads,
	type RowsMember
} from "#compiler/program/workload/reads.ts"
export { hostArguments } from "#compiler/query/build/host.ts"
export { isOrderedValue, isQueryValue } from "#compiler/query/build/index.ts"
export { keyLookup } from "#compiler/query/build/key.ts"
export { queryState } from "#compiler/query/build/state.ts"
export { columnPosition, columnType } from "#compiler/runtime/lower/columns.ts"
export {
	type AttachedTree,
	keyColumns,
	mapTree,
	statementOutput,
	type StatementOutput,
	type StatementRoots,
	type StatementTree,
	traverseTree
} from "#compiler/runtime/lower/tree.ts"
export { mergeHeadingGroups } from "#compiler/runtime/lower/union.ts"
export { type CarrierHost, compareValues } from "#compiler/scalar/values/identity.ts"
export { servedSource } from "#compiler/served/read.ts"
export { servedReadBacks, servedSpine } from "#compiler/served/spine.ts"
export type {
	ContextsOf,
	EvidenceOfQuery,
	Ordered,
	OrderedBase,
	ParamsOf,
	Query,
	QueryBase,
	UnionArms
} from "#compiler/types/query/query.ts"
