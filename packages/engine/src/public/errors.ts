export type {
	BtreeFault,
	ClaimRule,
	DeclaredKeyFault,
	DerivedRefusal,
	DigestFault,
	EntryKind,
	FoldFault,
	GistFault,
	IndexFault,
	InexactConversion,
	InheritedKeyFault,
	KeyFault,
	LawIndexFault,
	LookupFault,
	LoginRule,
	TextBesideFault,
	RecursionArm,
	RecursionRefusal,
	RoleRule,
	WritabilityReason
} from "#compiler/core/causes.ts"

export {
	type Artifact,
	type CompileBound,
	type CodecFault,
	type CodecReason,
	CompileError,
	type CompileReason,
	type Duplicate,
	EncodingFailure,
	type CarriedSubject,
	type FamilySubject,
	type FoldSubject,
	type KeyRefusal,
	type LawIndexSubject,
	type RequestSubject,
	type SideSubject,
	type EncodingPlace,
	type RegexSpaceMeasure,
	type RoleAccess
} from "#compiler/core/errors.ts"
export type { ConstraintName } from "#compiler/core/ids.ts"
export type { LiteralBound, MessageBound } from "#compiler/ir/products.ts"
export type { SourceLoc } from "#compiler/core/loc.ts"
export { Sqlstate } from "#compiler/core/sqlstate.ts"
