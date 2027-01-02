||| The internal compiler error: the engine's own bug, never the author's. A closed sum of the impossible cases a pass
||| can still meet, each carrying the typed handles it is about (a declaration's path, a relation's name, a position,
||| a type), never prose. The message is `iceDoc`'s, the one printer, a typed document rendered where it leaves the engine; nothing decodes it.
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
import public Grizzle.Doc
import Grizzle.Doc.Prose

%default total

||| The pass that met an internal error: the module meeting it.
public export
data Pass : Type where
  InCheckCatalogue : Pass
  InCheckStamp : Pass
  InCheckAccess : Pass
  InCheckWatch : Pass
  InCheckPublished : Pass
  InCheckProgram : Pass
  InLogicalBuild : Pass
  InLogicalTyping : Pass
  InLogicalPosition : Pass
  InLogicalSetWise : Pass
  InLogicalSql : Pass
  InWatchTables : Pass
  InOptPasses : Pass
  InOptRegion : Pass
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
  InDdlHeld : Pass
  InDdlReader : Pass
  InDdlPublished : Pass
  InDdlClaims : Pass
  InDdlEnumCodes : Pass
  InDdlConstraintName : Pass
  InMigrateDraft : Pass
  InMigrateCoordinated : Pass
  InEmitCodecs : Pass
  InEmitJs : Pass
  InEmitDts : Pass
  InEmitHttp : Pass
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
  ||| What a rule reads or builds (a relation, or a part of the rule).
  SubjectRule : RuleSubject -> Subject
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
  MProof : IceMember
  MRead : IceMember
  MWrite : IceMember
  MSlot : IceMember
  MTerm : IceMember
  MHead : IceMember
  MRow : IceMember
  MAtom : IceMember
  MRegion : IceMember
  MFence : IceMember
  MBinding : IceMember
  MCodebookEntry : IceMember
  MGroupKey : IceMember
  MDependency : IceMember
  MPrincipal : IceMember
  MClaim : IceMember
  MProgram : IceMember
  MInstallation : IceMember
  ||| A login serving a program (a program no login serves).
  MLogin : IceMember
  ||| A layer of the description (a stack the layers' writer built from layers that do not stack).
  MLayer : IceMember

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
  LookupEquality : TypeSpelling -> IceSought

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
  ShapeImportedColumn : IceShape
  ShapeStampOnImported : IceShape
  ShapeMaintainedBase : IceShape
  ShapeStampOnDerived : IceShape
  ShapeWriteOp : Op -> IceShape
  ShapeNotProjecting : IceShape
  ShapeNotOneBlock : IceShape
  ShapeBag : IceShape
  ShapeExistsWithoutRegion : IceShape
  ShapeSplitRead : IceShape
  ShapeNoStatement : IceShape
  ShapeNestedRead : IceShape
  ShapeRecursionOutside : IceShape
  ShapeRefusalOutside : IceShape
  ShapeDeclarationRefusal : IceShape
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
  PairTableSlots : IcePairing
  PairArguments : IcePairing
  PairConstantRow : IcePairing
  PairChanges : IcePairing
  PairFieldArrays : IcePairing
  PairCopyColumns : IcePairing
  PairStatementParameters : IcePairing
  PairSplitReads : IcePairing

||| Two of something where the pass holds one.
public export
data IceTwice : Type where
  TwicePolicy : IceTwice
  TwiceRefinementName : IceTwice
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
  TermType : (expected : TypeSpelling) -> (found : TypeSpelling) -> IceMistyped
  ||| A literal of another kind than its type's.
  LiteralKind : (expected : TypeSpelling) -> IceMistyped
  ||| A comparison or an equality not of bool type.
  NotBool : (found : TypeSpelling) -> IceMistyped
  ||| Two headings where the checker typed one.
  TwoHeadings : Subject -> IceMistyped
  ||| A COPY column of a type the runtime writes in no binary form.
  NoBinaryForm : TypeSpelling -> IceMistyped
  ||| A pattern over a base that is no text.
  PatternNotText : Subject -> IceMistyped
  ||| A function read as rows where it returns a scalar, or back.
  ReturnKindDiffers : Subject -> IceMistyped

||| Which planned block inside a write judge contained an unpinned base-table scan.
public export
data JudgeBlockKind : Type where
  JudgeTopBlock : JudgeBlockKind
  JudgeMaterializedCte : (planNumber : Bits32) -> JudgeBlockKind
  JudgeLateralSubquery : (planNumber : Bits32) -> JudgeBlockKind
  JudgeSharedTestCte : (planNumber : Bits32) -> JudgeBlockKind

export
Eq JudgeBlockKind where
  JudgeTopBlock == JudgeTopBlock = True
  JudgeTopBlock == JudgeMaterializedCte _ = False
  JudgeTopBlock == JudgeLateralSubquery _ = False
  JudgeTopBlock == JudgeSharedTestCte _ = False
  JudgeMaterializedCte _ == JudgeTopBlock = False
  JudgeMaterializedCte a == JudgeMaterializedCte b = a == b
  JudgeMaterializedCte _ == JudgeLateralSubquery _ = False
  JudgeMaterializedCte _ == JudgeSharedTestCte _ = False
  JudgeLateralSubquery _ == JudgeTopBlock = False
  JudgeLateralSubquery _ == JudgeMaterializedCte _ = False
  JudgeLateralSubquery a == JudgeLateralSubquery b = a == b
  JudgeLateralSubquery _ == JudgeSharedTestCte _ = False
  JudgeSharedTestCte _ == JudgeTopBlock = False
  JudgeSharedTestCte _ == JudgeMaterializedCte _ = False
  JudgeSharedTestCte _ == JudgeLateralSubquery _ = False
  JudgeSharedTestCte a == JudgeSharedTestCte b = a == b

||| What an independent verifier rejected of what a pass built.
public export
data IceVerdict : Type where
  ||| A pass changed its term without lowering its measure.
  MeasureNotLowered : IceVerdict
  -- Deleted when R1's typed keys land: the closure's key facts typed, each atom-moving rule proves KeysKept by
  -- construction (R4-OPT), and no rule decides it at run time.
  ||| A rule's contractum lost a key its redex's form states.
  KeysLost : IceVerdict
  ||| A pass rewrote an update program's last outcome arm into a term not proved to yield one row in every state.
  TotalityLost : IceVerdict
  -- Deleted when each atom-moving rule proves LinksKept (R4-OPT): R2's digest lineage (Logical.Rel's mint, atomsLinks,
  -- projCopies) made public and stated as lemmas over substitution, atom merging and fusion (a link copied through a
  -- substitution is the substituted head's link), so `linked` decides nothing at run time.
  ||| A rule's contractum lost a digest link its redex's head carries.
  DigestLinkLost : IceVerdict
  ||| The closure refused a region Logical.Rel built.
  RegionRefused : IceVerdict
  CallWithoutRowBound : IceVerdict
  ||| An elimination the entailment check refuses, or of no declared constraint.
  EliminationRefused : IceMember -> IceVerdict
  EliminationUndeclared : IceMember -> IceVerdict
  ||| A key read not before its lock point.
  KeyReadAfterLock : IceVerdict
  ||| A drafted migration plan that loses a retained view's identity, or breaks a role.
  ViewIdentityLost : IceVerdict
  RoleBroken : IceVerdict
  ||| A drafted migration plan whose changes do not step its previous catalog to its next one in dependency order
  ||| (Migrate.Sequence).
  PlanOutOfOrder : IceVerdict
  ||| A committed snapshot of another installation, or two snapshots that do not diff.
  ForeignSnapshot : IceVerdict
  ||| A coordinated part whose draft is not the generation its request states, or whose committed snapshot is not its
  ||| committed generation.
  GenerationsDisagree : IceVerdict
  SnapshotsDoNotDiff : IceVerdict
  ||| A snapshot window its generation's ordinal cannot hold, or an adjacent window whose previous contract the
  ||| snapshot does not accept.
  WindowMisplaced : IceVerdict
  ||| A program run as a role that may not run it.
  ProgramRole : IceVerdict
  ||| The planner failed a read, or a selected plan does not project.
  PlanFailed : IceVerdict
  PlanNotProjecting : IceVerdict
  ||| A security-barrier imported view retained an unpushed join-key seek past fencing or validation.
  ImportBarrierUnpushed : IceVerdict
  ||| The lock plan left a dangerous cycle, took row locks out of rank order, or is malformed.
  DangerousCycleLeft : IceVerdict
  RowLocksUnordered : IceVerdict
  LockPlanMalformed : IceVerdict
  ||| One lock key read from two inputs, two reads, or both.
  KeyFromMixedSources : IceVerdict
  ||| An implication search path its replay refuses.
  ImplicationReplayRefused : IceVerdict
  ||| A write judge's emitted statement scans a base table unpinned in `block`: PostgreSQL would scan it whole
  ||| (`O(table)`) on every write.
  UnpinnedJudgeMaterialization : JudgeBlockKind -> IceVerdict

||| What a total pass's fuel or measure counted when it ran out.
public export
data IceFuel : Type where
  FuelLockPoints : IceFuel
  FuelDerivedDepth : IceFuel
  FuelGroupNesting : IceFuel
  FuelImplicationStates : IceFuel
  ||| A dependency cycle the checker admitted, through these.
  FuelCycle : NonEmpty Subject -> IceFuel

||| Two producers of one fact that disagree.
public export
data IceContract : Type where
  ||| No planned index serves a demand.
  IndexMissesDemand : IceContract
  ||| A planned index no planned statement seeks: every write pays to maintain it.
  IndexUnused : IceContract
  ||| A seek a statement needs was pruned from the index plan as unused: the usage walk missed a statement.
  SeekPruned : IceContract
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
  ||| A stored relation admitted to a principal whose grants of what its definition reads are not every row.
  StoredBeyondGrants : IceContract
  ||| Keys gave a key its own index, but the catalogue holds no UNIQUE of it.
  KeyIndexUnique : IceContract
  ||| One constraint raised under two SQLSTATEs, identities or keys.
  RefusalSpecsDisagree : IceContract

||| Where a collection the checker proved non-empty was met empty.
public export
data IceEmpty : Type where
  EmptyOf : IceMember -> IceEmpty
  ||| A refusal decided with no refusal in it.
  NoRefusal : IceEmpty

||| What a join region's relation reads, as the planner held it: a table, rows given (a relation parameter's, a values
||| list's, a delta's), an earlier fence of its statement, a set-returning builtin's rows, or an imported relation.
public export
data RegionSource : Type where
  SourceTable : (occurrence : Integer) -> QualName -> RegionSource
  SourceRows : (occurrence : Integer) -> RegionSource
  SourceFence : Nat -> RegionSource
  SourceBuiltin : (occurrence : Integer) -> RegionSource
  SourceImport : (occurrence : Integer) -> QualName -> RegionSource

||| One relation of a join region: its position there, what it reads (with its occurrence), and each of its planned accesses'
||| needs (the positions of the relations whose columns bind that access).
public export
record RegionMember where
  constructor MkRegionMember
  position : Nat
  source : RegionSource
  needs : List (List Nat)

||| The join an edge of a join region makes.
public export
data EdgeJoin = EdgeInner | EdgeSemi | EdgeAnti

||| One edge of a join region: its join and its two sides, as relation positions.
public export
record RegionEdge where
  constructor MkRegionEdge
  join : EdgeJoin
  left : List Nat
  right : List Nat

||| What privilege an executing role lacked when running an emitted statement, function, or view (Ddl.Held.heldBy).
public export
data NeededPrivilege : Type where
  NeedSelect : (column : Doc) -> NeededPrivilege
  NeedSelectWhole : NeededPrivilege
  NeedSelectAny : NeededPrivilege
  NeedInsert : (column : Doc) -> NeededPrivilege
  NeedUpdate : (column : Doc) -> NeededPrivilege
  NeedDelete : NeededPrivilege
  NeedLock : NeededPrivilege
  NeedUsage : (schema : Doc) -> NeededPrivilege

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
  ||| A join region no join plan completes: every candidate leaves an access without the row that binds it. The
  ||| region, as its relations and edges, is the diagnosis.
  NoJoinPlan : List RegionMember -> List RegionEdge -> Subject -> Fault
  ||| An emitted SQL statement, installed function, or view body names a relation, column, row lock, or schema
  ||| privilege that its executing role's granted DDL objects do not hold (Ddl.Held.heldBy).
  NamedBeyondGrants : (role : Doc) -> (statement : Doc) -> (relation : Doc) -> (needed : NeededPrivilege) -> Fault

||| An internal compiler error: the pass that met it, and what failed.
public export
record Ice where
  constructor MkIce
  icePass : Pass
  iceFault : Fault

------------------------------------------------------------------------------
-- The message: the one printer, total over every arm
------------------------------------------------------------------------------

passDoc : Pass -> Doc
passDoc InCheckCatalogue = "Check.Catalogue"
passDoc InCheckStamp = "Check.Schema.Stamp"
passDoc InCheckAccess = "Check.Access"
passDoc InCheckWatch = "Check.Watch"
passDoc InCheckPublished = "Check.Published"
passDoc InCheckProgram = "Check.Program"
passDoc InLogicalBuild = "Logical.Build"
passDoc InLogicalTyping = "Logical.Typing"
passDoc InLogicalPosition = "Logical.Position"
passDoc InLogicalSetWise = "Logical.SetWiseCheck"
passDoc InLogicalSql = "Logical.Sql"
passDoc InWatchTables = "Watch.Tables"
passDoc InOptPasses = "Opt.Passes"
passDoc InOptRegion = "Opt.Rules.Region"
passDoc InOptDecorrelate = "Opt.Decorrelate"
passDoc InAnalysisCatalogue = "Analysis.Catalogue"
passDoc InAnalysisClosure = "Analysis.Closure"
passDoc InAnalysisCover = "Analysis.Cover"
passDoc InAnalysisEntails = "Analysis.Entails"
passDoc InAnalysisIndex = "Analysis.Index"
passDoc InAnalysisRobust = "Analysis.Robust"
passDoc InAnalysisStorage = "Analysis.Storage"
passDoc InAccessViews = "Access.Views"
passDoc InAccessReadWrite = "Access.ReadWrite"
passDoc InAccessProgram = "Access.Program"
passDoc InAccessEndpoint = "Access.Endpoint"
passDoc InAccessErrorChannel = "Access.ErrorChannel"
passDoc InPlanRel = "Plan.Rel"
passDoc InPlanCatalogue = "Plan.Catalogue"
passDoc InLowerLocks = "Lower.Locks"
passDoc InLowerLogin = "Lower.Login"
passDoc InLowerProgram = "Lower.Program"
passDoc InDdlObjects = "Ddl.Objects"
passDoc InDdlAccess = "Ddl.Access"
passDoc InDdlHeld = "Ddl.Held"
passDoc InDdlReader = "Ddl.Reader"
passDoc InDdlPublished = "Ddl.Published"
passDoc InDdlClaims = "Ddl.Claims"
passDoc InDdlEnumCodes = "Ddl.EnumCodes"
passDoc InDdlConstraintName = "Ddl.ConstraintName"
passDoc InMigrateDraft = "Migrate.Draft"
passDoc InMigrateCoordinated = "Migrate.Coordinated"
passDoc InEmitCodecs = "Emit.Codecs"
passDoc InEmitJs = "Emit.Js"
passDoc InEmitDts = "Emit.Dts"
passDoc InEmitHttp = "Emit.Http"
passDoc InDenLower = "Den.Lower"
passDoc InEdsl = "Edsl"
passDoc InCompilePipeline = "Compile.Pipeline"
passDoc InTestDriver = "a test driver"

subjectDoc : Subject -> Doc
subjectDoc (SubjectDecl p) = declDoc p
subjectDoc (SubjectRelation q) = "relation " <+> Quote (QQual q)
subjectDoc (SubjectRule q) = "relation " <+> Quote (QSubject q)
subjectDoc (SubjectNode p) = "the node " <+> NodePath p
subjectDoc WholeInstallation = "the installation"

memberDoc : IceMember -> Doc
memberDoc MAttribute = "attribute"
memberDoc MKey = "key"
memberDoc MOverlapKey = "overlap key"
memberDoc MUnique = "unique constraint"
memberDoc MIndex = "index"
memberDoc MInclusion = "inclusion dependency"
memberDoc MColumn = "column"
memberDoc MHandle = "handle"
memberDoc MArm = "arm"
memberDoc MField = "field"
memberDoc MParameter = "parameter"
memberDoc MStatement = "statement"
memberDoc MProbe = "probe"
memberDoc MProof = "proof"
memberDoc MRead = "read"
memberDoc MWrite = "write"
memberDoc MSlot = "slot"
memberDoc MTerm = "term"
memberDoc MHead = "head"
memberDoc MRow = "row"
memberDoc MAtom = "atom"
memberDoc MRegion = "region"
memberDoc MFence = "fence"
memberDoc MBinding = "binding"
memberDoc MCodebookEntry = "codebook entry"
memberDoc MGroupKey = "lock group key"
memberDoc MDependency = "dependency"
memberDoc MPrincipal = "principal"
memberDoc MLayer = "schema layer"
memberDoc MClaim = "claim"
memberDoc MProgram = "program"
memberDoc MInstallation = "installation"
memberDoc MLogin = "login"

lookupDoc : IceSought -> Doc
lookupDoc (LookupDecl p) = "no " <+> subjectDoc (SubjectDecl p) <+> " in the checked schema"
lookupDoc (LookupKind k) = "no " <+> KindWord k <+> " of the name in the checked schema"
lookupDoc (LookupMember m s) = "no " <+> memberDoc m <+> " of " <+> subjectDoc s <+> " where the pass reads one"
lookupDoc (LookupEquality t) = "no equality operator at " <+> Spelled t

admittedDoc : IceAdmitted -> Doc
admittedDoc (AdmittedName s) = "a name of " <+> subjectDoc s <+> " the name rule admitted is no author's name"
admittedDoc (AdmittedNul s) = "a text of " <+> subjectDoc s <+> " holds U+0000"
admittedDoc (AdmittedDecimal s) = "a literal of " <+> subjectDoc s <+> " is not its decimal spelling"
admittedDoc (AdmittedRange s) = "an integer of " <+> subjectDoc s <+> " is outside the range its use holds"
admittedDoc (AdmittedWidth m s) = "a " <+> memberDoc m <+> " of " <+> subjectDoc s <+> " holds more than 32 columns"
admittedDoc (AdmittedRole m s) = "a " <+> memberDoc m <+> " of " <+> subjectDoc s <+> " was admitted in a role its type does not hold"
admittedDoc (AdmittedTsName s) = "a name of " <+> subjectDoc s <+> " is no TypeScript name"

shapeDoc : IceShape -> Doc
shapeDoc ShapeRowPredicate = "a row predicate"
shapeDoc ShapeImportedColumn = "an imported column of a base relation"
shapeDoc ShapeStampOnImported = "a stamp on an imported relation"
shapeDoc ShapeMaintainedBase = "a maintained column of a base relation"
shapeDoc ShapeStampOnDerived = "a stamp on a derived relation"
shapeDoc (ShapeWriteOp Read) = "a read where a write is planned"
shapeDoc (ShapeWriteOp Insert) = "an insert where another write is planned"
shapeDoc (ShapeWriteOp Update) = "an update where another write is planned"
shapeDoc (ShapeWriteOp Delete) = "a delete where another write is planned"
shapeDoc ShapeNotProjecting = "a plan that does not project"
shapeDoc ShapeNotOneBlock = "a query that is not one unordered block"
shapeDoc ShapeBag = "a bag of another shape"
shapeDoc ShapeExistsWithoutRegion = "an existence test without its region"
shapeDoc ShapeSplitRead = "a split read's column"
shapeDoc ShapeNoStatement = "a statement that is no query and no data-changing statement"
shapeDoc ShapeNestedRead = "a nested or paged relation where a flat one is read"
shapeDoc ShapeRecursionOutside = "a recursion's own rows outside its recursive relation"
shapeDoc ShapeRefusalOutside = "a refusal outside the node that refused"
shapeDoc ShapeDeclarationRefusal = "a refusal of an Idris program's declaration in a request"
shapeDoc ShapeNonHandle = "a literal that is no handle at an enumeration"
shapeDoc ShapeParentUnnested = "a parent attribute outside a nested relation"
shapeDoc ShapeNoRow = "a row of no attribute"
shapeDoc ShapeOverlapOfOne = "an overlap key of one column"
shapeDoc ShapeTupleBeforeType = "a tuple constraint admitted before its typed predicate"
shapeDoc ShapePassOrder = "a fact read before the pass deciding it"
shapeDoc ShapeRefusalLost = "a decision taken past its refusal"

pairingDoc : IcePairing -> Doc
pairingDoc PairSourceNodes = "source nodes and refusals"
pairingDoc PairLocatedRefusals = "located refusals and refusals"
pairingDoc PairNames = "minted names and their fields"
pairingDoc PairTableSlots = "a table and its kind's slots"
pairingDoc PairArguments = "arguments and parameters"
pairingDoc PairConstantRow = "a constant row and its heading"
pairingDoc PairChanges = "a write's changes and its statements"
pairingDoc PairFieldArrays = "field arrays and their statements"
pairingDoc PairSplitReads = "a write's split reads and its catalogue's"
pairingDoc PairCopyColumns = "a COPY's columns and its relation's"
pairingDoc PairStatementParameters = "a statement's parameters and what it states"

twiceDoc : IceTwice -> Doc
twiceDoc TwicePolicy = "policy of one principal, relation and operation"
twiceDoc TwiceRefinementName = "refinement type of one name in one module"
twiceDoc TwicePosition = "position"
twiceDoc TwiceArtifact = "artifact emitted by two installations"
twiceDoc TwiceContract = "installation contract"
twiceDoc TwiceObject = "object under one key"
twiceDoc TwiceElimination = "elimination of one constraint"
twiceDoc TwiceTagField = "field named tag beside the discriminant"
twiceDoc TwiceAttribute = "attribute of one name"
twiceDoc TwiceRank = "row lock rank"
twiceDoc TwiceColumn = "column in one reference"

mistypedDoc : IceMistyped -> Doc
mistypedDoc (TermType e f) = "a term of " <+> Spelled f <+> " where the checker typed " <+> Spelled e
mistypedDoc (LiteralKind e) = "a literal of another kind than " <+> Spelled e
mistypedDoc (NotBool f) = "a comparison of " <+> Spelled f <+> ", not bool"
mistypedDoc (TwoHeadings s) = "two headings of " <+> subjectDoc s <+> " where the checker typed one"
mistypedDoc (NoBinaryForm t) = "a COPY column of " <+> Spelled t <+> ", which the runtime writes in no binary form"
mistypedDoc (PatternNotText s) = "a pattern of " <+> subjectDoc s <+> " over a base that is no text"
mistypedDoc (ReturnKindDiffers s) = "a function of " <+> subjectDoc s <+> " read as rows where it returns a scalar, or back"

verdictDoc : IceVerdict -> Doc
verdictDoc MeasureNotLowered = "a rule's contractum did not lower its redex's cost under its pass"
verdictDoc KeysLost = "a rule's contractum lost a key its redex's form states"
verdictDoc TotalityLost = "a pass rewrote a last outcome arm into a term not proved to yield one row"
verdictDoc DigestLinkLost = "a rule's contractum lost a digest link its redex's head carries"
verdictDoc RegionRefused = "the closure refused a region Logical.Rel built"
verdictDoc CallWithoutRowBound = "a call to a function that declares no row bound"
verdictDoc (EliminationRefused m) = "an elimination of a " <+> memberDoc m <+> " the check refuses"
verdictDoc (EliminationUndeclared m) = "an elimination of no declared " <+> memberDoc m
verdictDoc KeyReadAfterLock = "a key read after its lock point"
verdictDoc ViewIdentityLost = "the drafted plan loses a retained view's identity"
verdictDoc RoleBroken = "the drafted plan breaks a role the catalogs hold"
verdictDoc PlanOutOfOrder = "the drafted plan does not step the previous catalog to the next one in dependency order"
verdictDoc ForeignSnapshot = "the committed snapshot is another installation's"
verdictDoc GenerationsDisagree = "a coordinated part's draft is not the generation its request states"
verdictDoc SnapshotsDoNotDiff = "the committed snapshot and the next one do not diff"
verdictDoc WindowMisplaced = "a snapshot window its generation does not hold"
verdictDoc ProgramRole = "a program run as a role that may not run it"
verdictDoc PlanFailed = "the planner failed a read"
verdictDoc PlanNotProjecting = "a selected plan does not project"
verdictDoc ImportBarrierUnpushed = "a security-barrier imported view retained an unpushed join-key seek past fencing or validation"
verdictDoc DangerousCycleLeft = "the lock plan left a dangerous cycle"
verdictDoc RowLocksUnordered = "the lock plan takes exposed row locks out of rank order"
verdictDoc LockPlanMalformed = "the lock plan holds a lock twice, past its programs, or under a snapshot read"
verdictDoc KeyFromMixedSources = "one lock key reads two inputs or two reads"
verdictDoc ImplicationReplayRefused = "an implication search path its replay refuses"
verdictDoc (UnpinnedJudgeMaterialization JudgeTopBlock) =
  "a write judge scans an unpinned base table in its top-level block"
verdictDoc (UnpinnedJudgeMaterialization (JudgeMaterializedCte n)) =
  "a write judge materializes an unpinned base-table CTE " <+> Quote (QName ("q__" ++ show n))
verdictDoc (UnpinnedJudgeMaterialization (JudgeLateralSubquery n)) =
  "a write judge scans an unpinned base table in lateral subquery " <+> Quote (QName ("q__" ++ show n))
verdictDoc (UnpinnedJudgeMaterialization (JudgeSharedTestCte n)) =
  "a write judge materializes an unpinned shared-test CTE " <+> Quote (QName ("q__" ++ show n))

fuelDoc : IceFuel -> Doc
fuelDoc FuelLockPoints = "the lock points to move"
fuelDoc FuelDerivedDepth = "the depth of derived relations"
fuelDoc FuelGroupNesting = "the groups' nesting"
fuelDoc FuelImplicationStates = "the implication search's states"
fuelDoc (FuelCycle (MkNonEmpty s ss)) = "a cycle the checker admitted, through " <+> subjectDoc s <+> concatMap (\x => ", " <+> subjectDoc x) ss

contractDoc : IceContract -> Doc
contractDoc IndexMissesDemand = "no planned index serves a demand"
contractDoc IndexUnused = "a planned index no planned statement seeks"
contractDoc SeekPruned = "a seek a statement needs was pruned from the index plan as unused"
contractDoc DemandUnheld = "a demand reads what no dependency holds"
contractDoc AdmissionAccess = "the admission and the access proofs disagree"
contractDoc PrincipalViewless = "a principal serving a program has no views"
contractDoc GroupKeyNotLeading = "a lock group's key does not lead the primary key"
contractDoc DefinitionReadTwice = "a definition read twice disagreed"
contractDoc StorageUndecided = "a derived relation read before its storage was decided"
contractDoc StoredBeyondGrants = "a stored relation admitted to a principal whose grants of what it reads are not every row"
contractDoc KeyIndexUnique = "a key given its own index has no UNIQUE in the catalogue"
contractDoc RefusalSpecsDisagree = "one constraint is raised under two SQLSTATEs, identities or keys"

emptyDoc : IceEmpty -> Doc
emptyDoc (EmptyOf m) = "no " <+> memberDoc m
emptyDoc NoRefusal = "a refusal of no refusal"

neededDoc : NeededPrivilege -> Doc
neededDoc (NeedSelect col) = "SELECT(" <+> col <+> ")"
neededDoc NeedSelectWhole = "SELECT(*)"
neededDoc NeedSelectAny = "SELECT"
neededDoc (NeedInsert col) = "INSERT(" <+> col <+> ")"
neededDoc (NeedUpdate col) = "UPDATE(" <+> col <+> ")"
neededDoc NeedDelete = "DELETE"
neededDoc NeedLock = "ROW LOCK (UPDATE)"
neededDoc (NeedUsage sch) = "USAGE on schema " <+> sch

faultDoc : Fault -> Doc
faultDoc (Missed l) = lookupDoc l
faultDoc (PastItsEnd m s) = "a " <+> memberDoc m <+> " past the end of " <+> subjectDoc s
faultDoc (WasEmpty e s) = emptyDoc e <+> " in " <+> subjectDoc s <+> ", which the checker proved non-empty"
faultDoc (LengthsDiffer p s) = pairingDoc p <+> " of " <+> subjectDoc s <+> " differ in number"
faultDoc (Unadmitted a) = admittedDoc a
faultDoc (Unproduced sh s) = shapeDoc sh <+> " in " <+> subjectDoc s <+> ", which no producer makes"
faultDoc (TwoWhereOne t s) = "two of one " <+> twiceDoc t <+> " in " <+> subjectDoc s
faultDoc (Mistyping m) = mistypedDoc m
faultDoc (Rejected v s) = verdictDoc v <+> ", in " <+> subjectDoc s
faultDoc (FuelRanOut f) = "the pass ran out of " <+> fuelDoc f
faultDoc (Disagreed c s) = contractDoc c <+> ", over " <+> subjectDoc s
faultDoc (NoJoinPlan ms es s) =
  "no join plan binds every relation of a region in " <+> subjectDoc s <+> ": relations "
    <+> joinDocs "; " (map memberDoc' ms) <+> "; edges " <+> joinDocs "; " (map edgeDoc es)
  where
    positions : List Nat -> Doc
    positions ps = "{" <+> joinDocs ", " (map (Numeral . natToInteger) ps) <+> "}"
    occ : Integer -> Doc
    occ o = " occurrence " <+> Numeral o
    sourceDoc : RegionSource -> Doc
    sourceDoc (SourceTable o q) = Quote (QQual q) <+> occ o
    sourceDoc (SourceRows o) = "given rows" <+> occ o
    sourceDoc (SourceFence f) = "fence " <+> Numeral (natToInteger f)
    sourceDoc (SourceBuiltin o) = "a builtin's rows" <+> occ o
    sourceDoc (SourceImport o q) = "import " <+> Quote (QQual q) <+> occ o
    memberDoc' : RegionMember -> Doc
    memberDoc' m = Numeral (natToInteger m.position) <+> " " <+> sourceDoc m.source <+> " needing " <+> joinDocs " or " (map positions m.needs)
    joinWord : EdgeJoin -> Doc
    joinWord EdgeInner = "inner"
    joinWord EdgeSemi = "semi"
    joinWord EdgeAnti = "anti"
    edgeDoc : RegionEdge -> Doc
    edgeDoc e = joinWord e.join <+> " " <+> positions e.left <+> " to " <+> positions e.right
faultDoc (NamedBeyondGrants role stmt rel needed) =
  "role " <+> role <+> " lacks " <+> neededDoc needed <+> " on " <+> rel <+> " named by " <+> stmt

||| An internal compiler error's message: the pass, then what failed.
export
iceDoc : Ice -> Doc
iceDoc (MkIce p f) = "internal compiler error: " <+> passDoc p <+> ": " <+> faultDoc f
