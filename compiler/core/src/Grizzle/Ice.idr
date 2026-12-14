||| The internal compiler error: the engine's own bug, never the author's. A closed sum of the impossible cases a pass
||| can still meet, each carrying the typed handles it is about (a declaration's path, a relation's name, a position,
||| a type), never prose. The message is `formatIce`'s, the one printer; nothing decodes it.
|||
||| Most kinds are bridges: a lookup by name that missed, a position past its end, an empty list where the checker
||| proved one, two paired lists of different lengths, a value the checker admitted that its use refuses, a shape no
||| producer makes. Each is deleted, with every site that mints it, by the representation that makes its case
||| unwritable (a bounded index into the checked schema, NonEmpty, Vect, a site-specific GADT). What stays is what an
||| independent check decides at run time: a verifier's verdict, a fuel that ran out, two producers disagreeing.
module Grizzle.Ice

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.TypeSpelling
import Grizzle.Json

%default total

||| The pass that met an internal error: the module meeting it.
public export
data Pass : Type where
  InCheckCatalogue : Pass
  InCheckStamp : Pass
  InCheckAccess : Pass
  InCheckWatch : Pass
  InLogicalBuild : Pass
  InLogicalTyping : Pass
  InLogicalCrud : Pass
  InLogicalPosition : Pass
  InLogicalSetWise : Pass
  InLogicalSql : Pass
  InWatchTables : Pass
  InRegexAre : Pass
  InOptPasses : Pass
  InOptRegion : Pass
  InOptSimplify : Pass
  InOptDecorrelate : Pass
  InAnalysisCatalogue : Pass
  InAnalysisClosure : Pass
  InAnalysisCover : Pass
  InAnalysisEntails : Pass
  InAnalysisIndex : Pass
  InAnalysisRobust : Pass
  InAnalysisStorage : Pass
  InAccessViews : Pass
  InAccessReadWrite : Pass
  InAccessProgram : Pass
  InAccessEndpoint : Pass
  InAccessErrorChannel : Pass
  InPlanRel : Pass
  InPlanCatalogue : Pass
  InLowerLocks : Pass
  InLowerLogin : Pass
  InLowerProgram : Pass
  InDdlObjects : Pass
  InDdlAccess : Pass
  InDdlReader : Pass
  InDdlClaims : Pass
  InDdlEnumCodes : Pass
  InDdlConstraintName : Pass
  InMigrateDraft : Pass
  InEmitCodecs : Pass
  InEmitJs : Pass
  InEmitDts : Pass
  InEmitHttp : Pass
  InEmitMcp : Pass
  InEmitAdmin : Pass
  InDenLower : Pass
  InEdsl : Pass
  InCompilePipeline : Pass
  ||| A test driver of compiler/*/test, meeting a case its own fixture rules out.
  InTestDriver : Pass

||| What an internal error is about: the typed handle the pass holds.
public export
data Subject : Type where
  SubjectDecl : DeclPath -> Subject
  SubjectRelation : QualName -> Subject
  ||| A node of the description, by its path.
  SubjectNode : JsonPath -> Subject
  ||| The installation as a whole.
  WholeInstallation : Subject

||| A member of a declaration a pass looks up or indexes.
public export
data IceMember : Type where
  MAttribute : IceMember
  MKey : IceMember
  MOverlapKey : IceMember
  MUnique : IceMember
  MIndex : IceMember
  MInclusion : IceMember
  MColumn : IceMember
  MHandle : IceMember
  MArm : IceMember
  MField : IceMember
  MParameter : IceMember
  MStatement : IceMember
  MProbe : IceMember
  MView : IceMember
  MPolicy : IceMember
  MProof : IceMember
  MRead : IceMember
  MWrite : IceMember
  MRole : IceMember
  MSlot : IceMember
  MTerm : IceMember
  MHead : IceMember
  MRow : IceMember
  MAtom : IceMember
  MRegion : IceMember
  MFence : IceMember
  MAccess : IceMember
  MBinding : IceMember
  MStorage : IceMember
  MCodebookEntry : IceMember
  MLayer : IceMember
  MGroupKey : IceMember
  MDependency : IceMember
  MPrincipal : IceMember
  MFlowKind : IceMember
  MClaim : IceMember
  MProgram : IceMember
  MRelation : IceMember

||| What a lookup missed: a declaration of the checked schema, or a member of one.
public export
data IceSought : Type where
  ||| A declaration, by its kind and name.
  LookupDecl : DeclPath -> IceSought
  ||| A declaration of a kind, by a name the pass held without its schema.
  LookupKind : DeclKind -> IceSought
  ||| A member of what the subject names.
  LookupMember : IceMember -> Subject -> IceSought
  ||| An equality operator at a type.
  LookupEquality : ScalarTy -> IceSought

||| What a value the checker admitted fails at its use.
public export
data IceAdmitted : Type where
  ||| A name the name rule admitted that is no author's name.
  AdmittedName : Subject -> IceAdmitted
  ||| A text holding U+0000, which PostgreSQL's text cannot.
  AdmittedNul : Subject -> IceAdmitted
  ||| A literal's text that is not its decimal spelling.
  AdmittedDecimal : Subject -> IceAdmitted
  ||| An integer outside the range its use holds (the description's safe range, 2^53, a Bits32).
  AdmittedRange : Subject -> IceAdmitted
  ||| More columns than PostgreSQL's 32 of a key, an index or a foreign key.
  AdmittedWidth : IceMember -> Subject -> IceAdmitted
  ||| A column admitted in a role its type does not hold (a transaction time, a stamp, a position).
  AdmittedRole : IceMember -> Subject -> IceAdmitted
  ||| A name that is no TypeScript name, where the generated module needs one.
  AdmittedTsName : Subject -> IceAdmitted

||| A shape of value whose producer never makes it, met where the pass reads it.
public export
data IceShape : Type where
  ShapeRowPredicate : IceShape
  ShapeSemijoin : IceShape
  ShapeDerivedWrite : IceShape
  ShapeImportedWrite : IceShape
  ShapeMaintainedBase : IceShape
  ShapeStampOnDerived : IceShape
  ShapeWriteOp : Op -> IceShape
  ShapeNotProjecting : IceShape
  ShapeNotOneBlock : IceShape
  ShapeBag : IceShape
  ShapeExistsWithoutRegion : IceShape
  ShapeSplitRead : IceShape
  ShapeNoStatement : IceShape
  ShapeCommitProbe : IceShape
  ShapeNestedRead : IceShape
  ShapeRecursionOutside : IceShape
  ShapeRefusalOutside : IceShape
  ShapeDeclarationRefusal : IceShape
  ShapeSumOutsideCatalogue : IceShape
  ShapeNonHandle : IceShape
  ShapeParentUnnested : IceShape
  ShapeNoRow : IceShape
  ShapeOverlapOfOne : IceShape
  ShapeTupleBeforeType : IceShape
  ShapePassOrder : IceShape
  ShapeRefusalLost : IceShape

||| Two lists a pass pairs, of different lengths.
public export
data IcePairing : Type where
  PairSourceNodes : IcePairing
  PairLocatedRefusals : IcePairing
  PairNames : IcePairing
  PairAtomsOffsets : IcePairing
  PairTableSlots : IcePairing
  PairArguments : IcePairing
  PairConstantRow : IcePairing
  PairChanges : IcePairing
  PairProbes : IcePairing
  PairFieldArrays : IcePairing
  PairCopyColumns : IcePairing
  PairStatementParameters : IcePairing

||| Two of something where the pass holds one.
public export
data IceTwice : Type where
  TwicePolicy : IceTwice
  TwiceRefinementName : IceTwice
  TwiceTool : IceTwice
  TwiceResource : IceTwice
  TwicePosition : IceTwice
  TwiceArtifact : IceTwice
  TwiceContract : IceTwice
  TwiceObject : IceTwice
  TwiceElimination : IceTwice
  TwiceTagField : IceTwice
  TwiceAttribute : IceTwice
  TwiceRank : IceTwice
  TwiceColumn : IceTwice

||| A type disagreeing with what the checker typed.
public export
data IceMistyped : Type where
  ||| A term of one type where the checker typed another.
  TermType : (expected : ScalarTy) -> (found : ScalarTy) -> IceMistyped
  ||| A literal of another kind than its type's.
  LiteralKind : (expected : ScalarTy) -> IceMistyped
  ||| A comparison or an equality not of bool type.
  NotBool : (found : ScalarTy) -> IceMistyped
  ||| A sum's operation on a term of no sum type.
  NotSum : (found : ScalarTy) -> IceMistyped
  ||| Two headings where the checker typed one.
  TwoHeadings : Subject -> IceMistyped
  ||| A COPY column of a type the runtime writes in no binary form.
  NoBinaryForm : ScalarTy -> IceMistyped
  ||| A pattern over a base that is no text.
  PatternNotText : Subject -> IceMistyped
  ||| A function read as rows where it returns a scalar, or back.
  ReturnKindDiffers : Subject -> IceMistyped

||| What an independent verifier rejected of what a pass built.
public export
data IceVerdict : Type where
  ||| An optimizer rule's result failed its own postcondition, or a pass did not lower its measure.
  RuleUnsound : IceVerdict
  MeasureNotLowered : IceVerdict
  ||| A node whose stored mask is not its children's.
  StaleMask : IceVerdict
  ||| The closure refused a region Logical.Rel built.
  RegionRefused : IceVerdict
  OneRowNoCommonHeading : IceVerdict
  OneRowNotTaken : IceVerdict
  LetNotOneAtom : IceVerdict
  MaskMissesLeftRow : IceVerdict
  CallWithoutRowBound : IceVerdict
  ||| An elimination the entailment check refuses, or of no declared constraint.
  EliminationRefused : IceMember -> IceVerdict
  EliminationUndeclared : IceMember -> IceVerdict
  ||| A key read not before its lock point.
  KeyReadAfterLock : IceVerdict
  LockTakeUnresolved : IceVerdict
  ||| A drafted migration plan that loses a retained view's identity, or breaks a role.
  ViewIdentityLost : IceVerdict
  RoleBroken : IceVerdict
  ||| A committed snapshot of another installation, or two snapshots that do not diff.
  ForeignSnapshot : IceVerdict
  SnapshotsDoNotDiff : IceVerdict
  ||| An MCP endpoint whose app tool writes under reads, a confirmation naming no field, an app resource missing.
  AppToolWritesUnderReads : IceVerdict
  ConfirmationField : IceVerdict
  AppResourceMissing : IceVerdict
  ||| An endpoint not of its login, or a program not of its role.
  EndpointLogin : IceVerdict
  ProgramRole : IceVerdict
  ||| The planner failed a read, or a selected plan does not project.
  PlanFailed : IceVerdict
  PlanNotProjecting : IceVerdict
  ||| The optimizer changed a read's kind or dropped its relation.
  ReadKindChanged : IceVerdict
  ||| A scan predicate the statement does not spell.
  PredicateUnspelt : IceVerdict
  ||| The lock plan left a dangerous cycle, took row locks out of rank order, or is malformed.
  DangerousCycleLeft : IceVerdict
  RowLocksUnordered : IceVerdict
  LockPlanMalformed : IceVerdict
  ||| One lock key read from two inputs, two reads, or both.
  KeyFromMixedSources : IceVerdict
  ||| An implication search path its replay refuses.
  ImplicationReplayRefused : IceVerdict

||| What a total pass's fuel or measure counted when it ran out.
public export
data IceFuel : Type where
  FuelLockPoints : IceFuel
  FuelDerivedDepth : IceFuel
  FuelFences : IceFuel
  FuelGroupNesting : IceFuel
  FuelImplicationStates : IceFuel
  ||| A dependency cycle the checker admitted, through these.
  FuelCycle : NonEmpty Subject -> IceFuel

||| Two producers of one fact that disagree.
public export
data IceContract : Type where
  ||| No planned index serves a demand.
  IndexMissesDemand : IceContract
  ||| A demand reads what no dependency holds.
  DemandUnheld : IceContract
  ||| The admission and the access proofs disagree.
  AdmissionAccess : IceContract
  ||| A principal serving a program has no views.
  PrincipalViewless : IceContract
  ||| A lock group's key does not lead its relation's primary key.
  GroupKeyNotLeading : IceContract
  ||| A relation's definition read twice disagreed.
  DefinitionReadTwice : IceContract
  ||| A derived relation read before its storage was decided.
  StorageUndecided : IceContract
  ||| Keys gave a key its own index, but the catalogue holds no UNIQUE of it.
  KeyIndexUnique : IceContract
  ||| Two installations emit one artifact.
  InstallationsShare : IceContract
  ||| One constraint raised under two SQLSTATEs, identities or keys.
  RefusalSpecsDisagree : IceContract

||| Where a collection the checker proved non-empty was met empty.
public export
data IceEmpty : Type where
  EmptyOf : IceMember -> IceEmpty
  ||| A refusal decided with no refusal in it.
  NoRefusal : IceEmpty

||| An impossible case: what failed, about what.
public export
data Fault : Type where
  ||| A lookup by name or position that missed.
  Missed : IceSought -> Fault
  ||| A position past the end of what it indexes.
  PastItsEnd : IceMember -> Subject -> Fault
  ||| An empty collection where the checker proved one.
  WasEmpty : IceEmpty -> Subject -> Fault
  ||| Two paired lists of different lengths.
  LengthsDiffer : IcePairing -> Subject -> Fault
  ||| A value the checker admitted that its use refuses.
  Unadmitted : IceAdmitted -> Fault
  ||| A shape no producer makes.
  Unproduced : IceShape -> Subject -> Fault
  ||| Two where one is due.
  TwoWhereOne : IceTwice -> Subject -> Fault
  ||| A type disagreeing with the checker's.
  Mistyping : IceMistyped -> Fault
  ||| An independent verifier's verdict.
  Rejected : IceVerdict -> Subject -> Fault
  ||| A fuel or measure that ran out.
  FuelRanOut : IceFuel -> Fault
  ||| Two producers of one fact disagreeing.
  Disagreed : IceContract -> Subject -> Fault

||| An internal compiler error: the pass that met it, and what failed.
public export
record Ice where
  constructor MkIce
  icePass : Pass
  iceFault : Fault

------------------------------------------------------------------------------
-- The message: the one printer, total over every arm
------------------------------------------------------------------------------

passText : Pass -> String
passText InCheckCatalogue = "Check.Catalogue"
passText InCheckStamp = "Check.Schema.Stamp"
passText InCheckAccess = "Check.Access"
passText InCheckWatch = "Check.Watch"
passText InLogicalBuild = "Logical.Build"
passText InLogicalTyping = "Logical.Typing"
passText InLogicalCrud = "Logical.Crud"
passText InLogicalPosition = "Logical.Position"
passText InLogicalSetWise = "Logical.SetWiseCheck"
passText InLogicalSql = "Logical.Sql"
passText InWatchTables = "Watch.Tables"
passText InRegexAre = "Regex.Are"
passText InOptPasses = "Opt.Passes"
passText InOptRegion = "Opt.Rules.Region"
passText InOptSimplify = "Opt.Rules.Simplify"
passText InOptDecorrelate = "Opt.Decorrelate"
passText InAnalysisCatalogue = "Analysis.Catalogue"
passText InAnalysisClosure = "Analysis.Closure"
passText InAnalysisCover = "Analysis.Cover"
passText InAnalysisEntails = "Analysis.Entails"
passText InAnalysisIndex = "Analysis.Index"
passText InAnalysisRobust = "Analysis.Robust"
passText InAnalysisStorage = "Analysis.Storage"
passText InAccessViews = "Access.Views"
passText InAccessReadWrite = "Access.ReadWrite"
passText InAccessProgram = "Access.Program"
passText InAccessEndpoint = "Access.Endpoint"
passText InAccessErrorChannel = "Access.ErrorChannel"
passText InPlanRel = "Plan.Rel"
passText InPlanCatalogue = "Plan.Catalogue"
passText InLowerLocks = "Lower.Locks"
passText InLowerLogin = "Lower.Login"
passText InLowerProgram = "Lower.Program"
passText InDdlObjects = "Ddl.Objects"
passText InDdlAccess = "Ddl.Access"
passText InDdlReader = "Ddl.Reader"
passText InDdlClaims = "Ddl.Claims"
passText InDdlEnumCodes = "Ddl.EnumCodes"
passText InDdlConstraintName = "Ddl.ConstraintName"
passText InMigrateDraft = "Migrate.Draft"
passText InEmitCodecs = "Emit.Codecs"
passText InEmitJs = "Emit.Js"
passText InEmitDts = "Emit.Dts"
passText InEmitHttp = "Emit.Http"
passText InEmitMcp = "Emit.Mcp"
passText InEmitAdmin = "Emit.Admin"
passText InDenLower = "Den.Lower"
passText InEdsl = "Edsl"
passText InCompilePipeline = "Compile.Pipeline"
passText InTestDriver = "a test driver"

qualified : QualName -> String
qualified (MkQualName (MkSchemaName s) n) = "`" ++ s ++ "." ++ n ++ "`"

subjectText : Subject -> String
subjectText (SubjectDecl (MkDeclPath k n)) = declKindWord k ++ " " ++ qualified n
subjectText (SubjectRelation q) = "relation " ++ qualified q
subjectText (SubjectNode p) = "the node " ++ printJsonPath p
subjectText WholeInstallation = "the installation"

memberText : IceMember -> String
memberText MAttribute = "attribute"
memberText MKey = "key"
memberText MOverlapKey = "overlap key"
memberText MUnique = "unique constraint"
memberText MIndex = "index"
memberText MInclusion = "inclusion dependency"
memberText MColumn = "column"
memberText MHandle = "handle"
memberText MArm = "arm"
memberText MField = "field"
memberText MParameter = "parameter"
memberText MStatement = "statement"
memberText MProbe = "probe"
memberText MView = "view"
memberText MPolicy = "policy"
memberText MProof = "proof"
memberText MRead = "read"
memberText MWrite = "write"
memberText MRole = "role"
memberText MSlot = "slot"
memberText MTerm = "term"
memberText MHead = "head"
memberText MRow = "row"
memberText MAtom = "atom"
memberText MRegion = "region"
memberText MFence = "fence"
memberText MAccess = "access path"
memberText MBinding = "binding"
memberText MStorage = "storage decision"
memberText MCodebookEntry = "codebook entry"
memberText MLayer = "schema layer"
memberText MGroupKey = "lock group key"
memberText MDependency = "dependency"
memberText MPrincipal = "principal"
memberText MFlowKind = "kind of a flow"
memberText MClaim = "claim"
memberText MProgram = "program"
memberText MRelation = "relation"

lookupText : IceSought -> String
lookupText (LookupDecl p) = "no " ++ subjectText (SubjectDecl p) ++ " in the checked schema"
lookupText (LookupKind k) = "no " ++ declKindWord k ++ " of the name in the checked schema"
lookupText (LookupMember m s) = "no " ++ memberText m ++ " of " ++ subjectText s ++ " where the pass reads one"
lookupText (LookupEquality t) = "no equality operator at " ++ spellingText (spellTy t)

admittedText : IceAdmitted -> String
admittedText (AdmittedName s) = "a name of " ++ subjectText s ++ " the name rule admitted is no author's name"
admittedText (AdmittedNul s) = "a text of " ++ subjectText s ++ " holds U+0000"
admittedText (AdmittedDecimal s) = "a literal of " ++ subjectText s ++ " is not its decimal spelling"
admittedText (AdmittedRange s) = "an integer of " ++ subjectText s ++ " is outside the range its use holds"
admittedText (AdmittedWidth m s) = "a " ++ memberText m ++ " of " ++ subjectText s ++ " holds more than 32 columns"
admittedText (AdmittedRole m s) = "a " ++ memberText m ++ " of " ++ subjectText s ++ " was admitted in a role its type does not hold"
admittedText (AdmittedTsName s) = "a name of " ++ subjectText s ++ " is no TypeScript name"

shapeText : IceShape -> String
shapeText ShapeRowPredicate = "a row predicate"
shapeText ShapeSemijoin = "a semijoin's right side"
shapeText ShapeDerivedWrite = "a write of a derived relation"
shapeText ShapeImportedWrite = "a write of an imported relation"
shapeText ShapeMaintainedBase = "a maintained column of a base relation"
shapeText ShapeStampOnDerived = "a stamp on a derived relation"
shapeText (ShapeWriteOp Read) = "a read where a write is planned"
shapeText (ShapeWriteOp Insert) = "an insert where another write is planned"
shapeText (ShapeWriteOp Update) = "an update where another write is planned"
shapeText (ShapeWriteOp Delete) = "a delete where another write is planned"
shapeText ShapeNotProjecting = "a plan that does not project"
shapeText ShapeNotOneBlock = "a query that is not one unordered block"
shapeText ShapeBag = "a bag of another shape"
shapeText ShapeExistsWithoutRegion = "an existence test without its region"
shapeText ShapeSplitRead = "a split read's column"
shapeText ShapeNoStatement = "a statement that is no query and no data-changing statement"
shapeText ShapeCommitProbe = "a commit-time probe among a write's statements"
shapeText ShapeNestedRead = "a nested or paged relation where a flat one is read"
shapeText ShapeRecursionOutside = "a recursion's own rows outside its recursive relation"
shapeText ShapeRefusalOutside = "a refusal outside the node that refused"
shapeText ShapeDeclarationRefusal = "a refusal of an Idris program's declaration in a request"
shapeText ShapeSumOutsideCatalogue = "a sum term over a catalogue of no sum type"
shapeText ShapeNonHandle = "a literal that is no handle at an enumeration"
shapeText ShapeParentUnnested = "a parent attribute outside a nested relation"
shapeText ShapeNoRow = "a row of no attribute"
shapeText ShapeOverlapOfOne = "an overlap key of one column"
shapeText ShapeTupleBeforeType = "a tuple constraint admitted before its typed predicate"
shapeText ShapePassOrder = "a fact read before the pass deciding it"
shapeText ShapeRefusalLost = "a decision taken past its refusal"

pairingText : IcePairing -> String
pairingText PairSourceNodes = "source nodes and refusals"
pairingText PairLocatedRefusals = "located refusals and refusals"
pairingText PairNames = "minted names and their fields"
pairingText PairAtomsOffsets = "atoms and column offsets"
pairingText PairTableSlots = "a table and its kind's slots"
pairingText PairArguments = "arguments and parameters"
pairingText PairConstantRow = "a constant row and its heading"
pairingText PairChanges = "a write's changes and its statements"
pairingText PairProbes = "a write's probes and its probe statements"
pairingText PairFieldArrays = "field arrays and their statements"
pairingText PairCopyColumns = "a COPY's columns and its relation's"
pairingText PairStatementParameters = "a statement's parameters and what it states"

twiceText : IceTwice -> String
twiceText TwicePolicy = "policy of one principal, relation and operation"
twiceText TwiceRefinementName = "refinement type of one name in one module"
twiceText TwiceTool = "tool of one name"
twiceText TwiceResource = "resource of one name"
twiceText TwicePosition = "position"
twiceText TwiceArtifact = "artifact emitted by two installations"
twiceText TwiceContract = "installation contract"
twiceText TwiceObject = "object under one key"
twiceText TwiceElimination = "elimination of one constraint"
twiceText TwiceTagField = "field named tag beside the discriminant"
twiceText TwiceAttribute = "attribute of one name"
twiceText TwiceRank = "row lock rank"
twiceText TwiceColumn = "column in one reference"

mistypedText : IceMistyped -> String
mistypedText (TermType e f) = "a term of " ++ spellingText (spellTy f) ++ " where the checker typed " ++ spellingText (spellTy e)
mistypedText (LiteralKind e) = "a literal of another kind than " ++ spellingText (spellTy e)
mistypedText (NotBool f) = "a comparison of " ++ spellingText (spellTy f) ++ ", not bool"
mistypedText (NotSum f) = "a sum's operation on " ++ spellingText (spellTy f)
mistypedText (TwoHeadings s) = "two headings of " ++ subjectText s ++ " where the checker typed one"
mistypedText (NoBinaryForm t) = "a COPY column of " ++ spellingText (spellTy t) ++ ", which the runtime writes in no binary form"
mistypedText (PatternNotText s) = "a pattern of " ++ subjectText s ++ " over a base that is no text"
mistypedText (ReturnKindDiffers s) = "a function of " ++ subjectText s ++ " read as rows where it returns a scalar, or back"

verdictText : IceVerdict -> String
verdictText RuleUnsound = "an optimizer rule's result fails its postcondition"
verdictText MeasureNotLowered = "a pass changed its term without lowering its measure"
verdictText StaleMask = "a node's stored mask is not its children's"
verdictText RegionRefused = "the closure refused a region Logical.Rel built"
verdictText OneRowNoCommonHeading = "two atoms the closure proves one row share no heading"
verdictText OneRowNotTaken = "a one-row constant atom was found and none was taken"
verdictText LetNotOneAtom = "a let read once is not one atom of its reading region"
verdictText MaskMissesLeftRow = "a right side reads the left row its mask does not hold"
verdictText CallWithoutRowBound = "a call to a function that declares no row bound"
verdictText (EliminationRefused m) = "an elimination of a " ++ memberText m ++ " the check refuses"
verdictText (EliminationUndeclared m) = "an elimination of no declared " ++ memberText m
verdictText KeyReadAfterLock = "a key read after its lock point"
verdictText LockTakeUnresolved = "a lock take that resolves to no lock"
verdictText ViewIdentityLost = "the drafted plan loses a retained view's identity"
verdictText RoleBroken = "the drafted plan breaks a role the catalogs hold"
verdictText ForeignSnapshot = "the committed snapshot is another installation's"
verdictText SnapshotsDoNotDiff = "the committed snapshot and the next one do not diff"
verdictText AppToolWritesUnderReads = "an app-callable tool writes under apps: reads"
verdictText ConfirmationField = "a confirmation names no message or a field its input lacks"
verdictText AppResourceMissing = "an app tool names no app resource of its endpoint"
verdictText EndpointLogin = "an endpoint of another login"
verdictText ProgramRole = "a program run as a role that may not run it"
verdictText PlanFailed = "the planner failed a read"
verdictText PlanNotProjecting = "a selected plan does not project"
verdictText ReadKindChanged = "the optimizer changed a read's kind or dropped its relation"
verdictText PredicateUnspelt = "a scan predicate the statement does not spell"
verdictText DangerousCycleLeft = "the lock plan left a dangerous cycle"
verdictText RowLocksUnordered = "the lock plan takes exposed row locks out of rank order"
verdictText LockPlanMalformed = "the lock plan holds a lock twice, past its programs, or under a snapshot read"
verdictText KeyFromMixedSources = "one lock key reads two inputs or two reads"
verdictText ImplicationReplayRefused = "an implication search path its replay refuses"

fuelText : IceFuel -> String
fuelText FuelLockPoints = "the lock points to move"
fuelText FuelDerivedDepth = "the depth of derived relations"
fuelText FuelFences = "the fences' nesting"
fuelText FuelGroupNesting = "the groups' nesting"
fuelText FuelImplicationStates = "the implication search's states"
fuelText (FuelCycle (MkNonEmpty s ss)) = "a cycle the checker admitted, through " ++ subjectText s ++ concatMap (\x => ", " ++ subjectText x) ss

contractText : IceContract -> String
contractText IndexMissesDemand = "no planned index serves a demand"
contractText DemandUnheld = "a demand reads what no dependency holds"
contractText AdmissionAccess = "the admission and the access proofs disagree"
contractText PrincipalViewless = "a principal serving a program has no views"
contractText GroupKeyNotLeading = "a lock group's key does not lead the primary key"
contractText DefinitionReadTwice = "a definition read twice disagreed"
contractText StorageUndecided = "a derived relation read before its storage was decided"
contractText KeyIndexUnique = "a key given its own index has no UNIQUE in the catalogue"
contractText InstallationsShare = "two installations emit one artifact"
contractText RefusalSpecsDisagree = "one constraint is raised under two SQLSTATEs, identities or keys"

emptyText : IceEmpty -> String
emptyText (EmptyOf m) = "no " ++ memberText m
emptyText NoRefusal = "a refusal of no refusal"

faultText : Fault -> String
faultText (Missed l) = lookupText l
faultText (PastItsEnd m s) = "a " ++ memberText m ++ " past the end of " ++ subjectText s
faultText (WasEmpty e s) = emptyText e ++ " in " ++ subjectText s ++ ", which the checker proved non-empty"
faultText (LengthsDiffer p s) = pairingText p ++ " of " ++ subjectText s ++ " differ in number"
faultText (Unadmitted a) = admittedText a
faultText (Unproduced sh s) = shapeText sh ++ " in " ++ subjectText s ++ ", which no producer makes"
faultText (TwoWhereOne t s) = "two of one " ++ twiceText t ++ " in " ++ subjectText s
faultText (Mistyping m) = mistypedText m
faultText (Rejected v s) = verdictText v ++ ", in " ++ subjectText s
faultText (FuelRanOut f) = "the pass ran out of " ++ fuelText f
faultText (Disagreed c s) = contractText c ++ ", over " ++ subjectText s

||| An internal compiler error's message: the pass, then what failed.
export
formatIce : Ice -> String
formatIce (MkIce p f) = "internal compiler error: " ++ passText p ++ ": " ++ faultText f
