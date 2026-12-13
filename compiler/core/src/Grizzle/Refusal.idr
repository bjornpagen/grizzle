module Grizzle.Refusal

import Grizzle.Types

%default total

-- Declaration-level source spans when available, declaration paths elsewhere, byte offsets on raw ingest.
public export
data RefusalOrigin : Type where
  AtSpan   : (span : SourceSpan) -> (path : DeclPath) -> RefusalOrigin
  AtPath   : (path : DeclPath) -> RefusalOrigin
  AtIngest : (byteOffset : Bits32) -> RefusalOrigin

public export
data IngestError : Type where
  NonCanonicalDescJson   : (reason : String) -> IngestError
  InvalidJsonSyntax      : (reason : String) -> IngestError
  UnsupportedDescVersion : (found : String) -> (expected : String) -> IngestError
  MissingRequiredField   : (field : String) -> IngestError
  UnexpectedField        : (field : String) -> IngestError
  InvalidFieldValue      : (field : String) -> (reason : String) -> IngestError
  DuplicateJsonKey       : (key : String) -> IngestError

public export
data TextError : Type where
  InvalidUtf8               : (byteOffset : Bits32) -> TextError
  NotInNfc                  : (codePointOffset : Bits32) -> TextError
  RegexSyntaxError          : (pattern : String) -> (reason : String) -> TextError
  RegexOutsideRegularSubset : (pattern : String) -> (feature : String) -> TextError
  RegexExceedsLimit         : (pattern : String) -> (actual : Bits32) -> (limit : Bits32) -> TextError
  ExpressionNotNfcClosed    : (exprName : String) -> TextError
  IdentifierExceedsLimit    : (ident : String) -> (byteLen : Bits32) -> (limit : Bits32) -> TextError

public export
data SchemaError : Type where
  KeyTooWide                : (relation : String) -> (keyBytes : Bits32) -> (maxBytes : Bits32) -> SchemaError
  MissingNaturalKey         : (relation : String) -> SchemaError
  DuplicateDeclName         : (kind : String) -> (name : String) -> SchemaError
  UnknownReference          : (kind : String) -> (name : String) -> SchemaError
  TemporalKeyInvalid        : (relation : String) -> (reason : String) -> SchemaError
  ComputedAttributeCycle    : (relation : String) -> (attrs : List String) -> SchemaError
  ComputedAttributeIllegal  : (relation : String) -> (attr : String) -> (reason : String) -> SchemaError
  LayerIndependenceViolated : (lowerLayer : String) -> (upperLayer : String) -> (reason : String) -> SchemaError
  InvalidEnumeratedType     : (name : String) -> (reason : String) -> SchemaError
  InvalidSumType            : (name : String) -> (reason : String) -> SchemaError
  InvalidLockGroup          : (lockGroup : String) -> (relation : String) -> (reason : String) -> SchemaError
  WriteModeDisallowed       : (relation : String) -> (mode : WriteMode) -> (attempted : Op) -> SchemaError
  ColumnNotWritable         : (relation : String) -> (col : String) -> (reason : String) -> SchemaError
  ColumnNotMutable          : (relation : String) -> (col : String) -> SchemaError

public export
data ProgramError : Type where
  UnstratifiedNegation       : (cycle : List String) -> ProgramError
  EmptyGrouping              : (relation : String) -> ProgramError
  CardinalityNotOne          : (expected : Cardinality) -> (reason : String) -> ProgramError
  ScalarTypeMismatch         : (fnName : String) -> (expected : ScalarTy) -> (actual : ScalarTy) -> ProgramError
  ScalarArityMismatch        : (fnName : String) -> (expected : Nat) -> (actual : Nat) -> ProgramError
  ScalarPreconditionViolated : (fnName : String) -> (reason : String) -> ProgramError
  UnboundVariable            : (varName : String) -> ProgramError
  UnsafeRuleVariable         : (varName : String) -> ProgramError
  UnsupportedAggregateAlgebra : (aggName : String) -> (reason : String) -> ProgramError
  NonTotalResultOrder        : (reason : String) -> ProgramError
  NullOrOuterJoinForbidden   : (reason : String) -> ProgramError
  WriteProgramRejected       : (reason : String) -> ProgramError

public export
data AnalysisError : Type where
  InclusionDependencyUnindexed : (source : String) -> (target : String) -> (cols : List String) -> AnalysisError
  ReadUnindexed                : (relation : String) -> (reason : String) -> AnalysisError
  UnboundedCardinality         : (relation : String) -> (reason : String) -> AnalysisError
  JoinSubproblemTooLarge       : (relCount : Nat) -> (maxRels : Nat) -> AnalysisError
  StoredDerivedRejected        : (relation : String) -> (reason : String) -> AnalysisError
  ConstraintNotCheckable       : (constraint : String) -> (reason : String) -> AnalysisError

public export
data ConcurrencyError : Type where
  NotRobust             : (programs : List DeclPath) -> (cycleSummary : String) -> ConcurrencyError
  LockOrderCycle        : (lockGroups : List String) -> ConcurrencyError
  LockCountExceedsLimit : (actual : Bits32) -> (limit : Bits32) -> ConcurrencyError

public export
data AccessError : Type where
  PolicyMalformed   : (relation : String) -> (op : Op) -> (reason : String) -> AccessError
  ClaimsNotClosed   : (claimName : String) -> AccessError
  ReadOutsidePolicy : (principal : PrincipalId) -> (relation : String) -> (reason : String) -> AccessError
  WriteOutsidePolicy : (principal : PrincipalId) -> (relation : String) -> (op : Op) -> (reason : String) -> AccessError
  PolicyEscalation  : (principal : PrincipalId) -> (relation : String) -> (col : String) -> AccessError
  ErrorChannelLeak  : (principal : PrincipalId) -> (relation : String) -> (constraint : String) -> AccessError
  UnknownPrincipal  : (principal : PrincipalId) -> AccessError

public export
data MigrationError : Type where
  UnauthorizedDataLoss    : (objectName : String) -> (reason : String) -> MigrationError
  UnsafeMigrationLock     : (objectName : String) -> (reason : String) -> MigrationError
  IncompatibleMigration   : (objectName : String) -> (reason : String) -> MigrationError
  FormatMigrationMismatch : (reason : String) -> MigrationError

public export
data DenError : Type where
  DuplicateFlowStem     : (stem : String) -> DenError
  InvalidFlowPayload    : (flowName : String) -> (reason : String) -> DenError
  InvalidFlowSchedule   : (flowName : String) -> (reason : String) -> DenError
  InvalidRetryLadder    : (flowName : String) -> (reason : String) -> DenError
  InvalidFlowTransition : (flowName : String) -> (reason : String) -> DenError

-- Closed sum of all compile-time user-facing refusals.
public export
data Refusal : Type where
  IngestRefusal      : (origin : RefusalOrigin) -> (detail : IngestError)      -> Refusal
  TextRefusal        : (origin : RefusalOrigin) -> (detail : TextError)        -> Refusal
  SchemaRefusal      : (origin : RefusalOrigin) -> (detail : SchemaError)      -> Refusal
  ProgramRefusal     : (origin : RefusalOrigin) -> (detail : ProgramError)     -> Refusal
  AnalysisRefusal    : (origin : RefusalOrigin) -> (detail : AnalysisError)    -> Refusal
  ConcurrencyRefusal : (origin : RefusalOrigin) -> (detail : ConcurrencyError) -> Refusal
  AccessRefusal      : (origin : RefusalOrigin) -> (detail : AccessError)      -> Refusal
  MigrationRefusal   : (origin : RefusalOrigin) -> (detail : MigrationError)   -> Refusal
  DenRefusal         : (origin : RefusalOrigin) -> (detail : DenError)         -> Refusal

-- Internal compiler errors representing violated compiler invariants.
public export
data Ice : Type where
  IceMissedIndex          : (origin : RefusalOrigin) -> (relation : String) -> Ice
  IceForbiddenIsolation   : (origin : RefusalOrigin) -> (isolationMode : String) -> Ice
  IceMissingEndpointProof : (path : DeclPath) -> Ice
  IceMissingRobustProof   : (path : DeclPath) -> Ice
  IceNullSqlConstruct     : (compilerModule : String) -> (detail : String) -> Ice
  IceInvalidSqlIdent      : (compilerModule : String) -> (raw : String) -> Ice
  IceUnreachablePlanState : (compilerModule : String) -> (detail : String) -> Ice
  IceDeltaInvariant       : (compilerModule : String) -> (detail : String) -> Ice
  IceRewriteInvariant     : (compilerModule : String) -> (ruleName : String) -> Ice
  IceInvariant            : (compilerModule : String) -> (detail : String) -> Ice

public export
data Diagnostic : Type where
  DiagRefusal : (refusal : Refusal) -> Diagnostic
  DiagIce     : (ice : Ice) -> Diagnostic

export
refusalOrigin : Refusal -> RefusalOrigin
refusalOrigin (IngestRefusal o _)      = o
refusalOrigin (TextRefusal o _)        = o
refusalOrigin (SchemaRefusal o _)      = o
refusalOrigin (ProgramRefusal o _)     = o
refusalOrigin (AnalysisRefusal o _)    = o
refusalOrigin (ConcurrencyRefusal o _) = o
refusalOrigin (AccessRefusal o _)      = o
refusalOrigin (MigrationRefusal o _)   = o
refusalOrigin (DenRefusal o _)         = o

ingestCode : IngestError -> String
ingestCode (NonCanonicalDescJson _)     = "GZ0001"
ingestCode (InvalidJsonSyntax _)        = "GZ0002"
ingestCode (UnsupportedDescVersion _ _) = "GZ0003"
ingestCode (MissingRequiredField _)     = "GZ0004"
ingestCode (UnexpectedField _)          = "GZ0005"
ingestCode (InvalidFieldValue _ _)      = "GZ0006"
ingestCode (DuplicateJsonKey _)         = "GZ0007"

textCode : TextError -> String
textCode (InvalidUtf8 _)                 = "GZ0101"
textCode (NotInNfc _)                    = "GZ0102"
textCode (RegexSyntaxError _ _)          = "GZ0103"
textCode (RegexOutsideRegularSubset _ _) = "GZ0104"
textCode (RegexExceedsLimit _ _ _)       = "GZ0105"
textCode (ExpressionNotNfcClosed _)      = "GZ0106"
textCode (IdentifierExceedsLimit _ _ _)  = "GZ0107"

schemaCode : SchemaError -> String
schemaCode (KeyTooWide _ _ _)              = "GZ1001"
schemaCode (MissingNaturalKey _)           = "GZ1002"
schemaCode (DuplicateDeclName _ _)         = "GZ1003"
schemaCode (UnknownReference _ _)          = "GZ1004"
schemaCode (TemporalKeyInvalid _ _)        = "GZ1005"
schemaCode (ComputedAttributeCycle _ _)    = "GZ1006"
schemaCode (ComputedAttributeIllegal _ _ _) = "GZ1007"
schemaCode (LayerIndependenceViolated _ _ _) = "GZ1008"
schemaCode (InvalidEnumeratedType _ _)     = "GZ1009"
schemaCode (InvalidSumType _ _)            = "GZ1010"
schemaCode (InvalidLockGroup _ _ _)        = "GZ1011"
schemaCode (WriteModeDisallowed _ _ _)     = "GZ1012"
schemaCode (ColumnNotWritable _ _ _)       = "GZ1013"
schemaCode (ColumnNotMutable _ _)          = "GZ1014"

programCode : ProgramError -> String
programCode (UnstratifiedNegation _)        = "GZ2001"
programCode (EmptyGrouping _)               = "GZ2002"
programCode (CardinalityNotOne _ _)         = "GZ2003"
programCode (ScalarTypeMismatch _ _ _)      = "GZ2004"
programCode (ScalarArityMismatch _ _ _)     = "GZ2005"
programCode (ScalarPreconditionViolated _ _) = "GZ2006"
programCode (UnboundVariable _)             = "GZ2007"
programCode (UnsafeRuleVariable _)          = "GZ2008"
programCode (UnsupportedAggregateAlgebra _ _) = "GZ2009"
programCode (NonTotalResultOrder _)         = "GZ2010"
programCode (NullOrOuterJoinForbidden _)    = "GZ2011"
programCode (WriteProgramRejected _)        = "GZ2012"

analysisCode : AnalysisError -> String
analysisCode (InclusionDependencyUnindexed _ _ _) = "GZ3001"
analysisCode (ReadUnindexed _ _)                  = "GZ3002"
analysisCode (UnboundedCardinality _ _)           = "GZ3003"
analysisCode (JoinSubproblemTooLarge _ _)         = "GZ3004"
analysisCode (StoredDerivedRejected _ _)          = "GZ3005"
analysisCode (ConstraintNotCheckable _ _)         = "GZ3006"

concurrencyCode : ConcurrencyError -> String
concurrencyCode (NotRobust _ _)             = "GZ4001"
concurrencyCode (LockOrderCycle _)          = "GZ4002"
concurrencyCode (LockCountExceedsLimit _ _) = "GZ4003"

accessCode : AccessError -> String
accessCode (PolicyMalformed _ _ _)    = "GZ5001"
accessCode (ClaimsNotClosed _)        = "GZ5002"
accessCode (ReadOutsidePolicy _ _ _)  = "GZ5003"
accessCode (WriteOutsidePolicy _ _ _ _) = "GZ5004"
accessCode (PolicyEscalation _ _ _)   = "GZ5005"
accessCode (ErrorChannelLeak _ _ _)   = "GZ5006"
accessCode (UnknownPrincipal _)       = "GZ5007"

migrationCode : MigrationError -> String
migrationCode (UnauthorizedDataLoss _ _)  = "GZ6001"
migrationCode (UnsafeMigrationLock _ _)   = "GZ6002"
migrationCode (IncompatibleMigration _ _) = "GZ6003"
migrationCode (FormatMigrationMismatch _) = "GZ6004"

denCode : DenError -> String
denCode (DuplicateFlowStem _)       = "GZ7001"
denCode (InvalidFlowPayload _ _)    = "GZ7002"
denCode (InvalidFlowSchedule _ _)   = "GZ7003"
denCode (InvalidRetryLadder _ _)    = "GZ7004"
denCode (InvalidFlowTransition _ _) = "GZ7005"

export
refusalCode : Refusal -> String
refusalCode (IngestRefusal _ e)      = ingestCode e
refusalCode (TextRefusal _ e)        = textCode e
refusalCode (SchemaRefusal _ e)      = schemaCode e
refusalCode (ProgramRefusal _ e)     = programCode e
refusalCode (AnalysisRefusal _ e)    = analysisCode e
refusalCode (ConcurrencyRefusal _ e) = concurrencyCode e
refusalCode (AccessRefusal _ e)      = accessCode e
refusalCode (MigrationRefusal _ e)   = migrationCode e
refusalCode (DenRefusal _ e)         = denCode e

export
iceCode : Ice -> String
iceCode (IceMissedIndex _ _)        = "GZICE01"
iceCode (IceForbiddenIsolation _ _) = "GZICE02"
iceCode (IceMissingEndpointProof _) = "GZICE03"
iceCode (IceMissingRobustProof _)   = "GZICE04"
iceCode (IceNullSqlConstruct _ _)   = "GZICE05"
iceCode (IceInvalidSqlIdent _ _)    = "GZICE06"
iceCode (IceUnreachablePlanState _ _) = "GZICE07"
iceCode (IceDeltaInvariant _ _)     = "GZICE08"
iceCode (IceRewriteInvariant _ _)   = "GZICE09"
iceCode (IceInvariant _ _)          = "GZICE10"
