||| Compiler check/analysis/robustness/planning tests for `UpdateOfExpression` (`u.update(Rel, expr)`):
|||
||| 1. CAS self-read + antijoin + multi-row batch + unsplit non-Join (`DJoin DAnti` over relation parameters) updates
|||    alongside stored derived relation `ActiveDoc` and commit-time denial `DocOverCap`:
|||    - `checkInstallation`, `Analysis.Catalogue`, `Analysis.Robust`, and `Plan.Catalogue` all succeed (0 refusals, 0 ICE).
|||    - `Analysis.Catalogue` records `SplitRead` reads of `Doc` (with `rev`, `score`) and `Frozen` before `KeyUpd`,
|||      while `unsplitAntiUpdate` emits 0 split reads.
|||    - `Analysis.Robust` proves `RobustRC` and `DeadlockFree`, moving `casBump` and `batchBump` to lock point 0
|||      (`BeforeFirstStatement`) with an exclusive keyed `GroupAt (Declared DocGroup)` lock (zero `RelationLock Doc`,
|||      preserving lock-group locality through stored derived `ActiveDoc` maintenance).
|||    - `Plan.Catalogue` verifies `ActiveDoc` is `Stored`, emits PK-ordered `UpdateByKey` (`ORDER BY doc ASC`),
|||      `MaintainCall` for `ActiveDoc`, and a commit-time probe for `DocOverCap` on all three update shapes.
||| 2. Sum-arm `AtomsBuiltin` (`BSumArm`) read-modify-write (`bumpTicket`):
|||    - `Analysis.Catalogue.relReadsFuel` (`atomsCols`) records `Ticket.state` in `SplitRead`'s read attributes.
|||    - `Analysis.Robust` moves `bumpTicket` to lock point 0 with an exclusive keyed `GroupAt (Declared TicketGroup)` lock.
||| 3. Counted-family valued fold member update (`foldMemberDesc`):
|||    - `MonoidSum` fold member update (`val := val + 1`) passes `checkInstallation`, `Analysis.Catalogue`
|||      (recording `Owner.total` `KeyUpd` before `Member` `KeyUpd`), `Analysis.Robust` (`RobustRC` + `DeadlockFree`),
|||      and `Plan.Catalogue` (emitting two `AppendRun` statements — `DmlLockOwners` + `DmlAdvance Updating` — before
|||      PK-ordered `UpdateByKey`).
||| 4. Refusal controls:
|||    - Missing primary-key column (`UnknownAttribute`)
|||    - Extra unknown attribute (`UnknownAttribute`)
|||    - Computed non-key attribute written (`AttributeNotCallerWritten`)
|||    - Insert-only relation updated (`RelationNotMutable`)
|||    - Update setting no non-key column (`NotImplemented PlanUpdateSettingNothing`)
|||    - Update modifying a non-invertible `MonoidMax` fold member column (`NotImplemented ChangingValuedFoldMember`)
module UpdateExprTest

import Data.List
import Data.List1
import Data.String
import Decidable.Equality
import System
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.PgAxiom
import Grizzle.Types
import Grizzle.Ice
import Grizzle.Doc
import Grizzle.Name
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Desc.Ast
import Grizzle.Desc.Encode
import Grizzle.Desc.History
import Grizzle.Sql.Ast
import Grizzle.Scalar.Sql
import Grizzle.Logical.Claim
import Grizzle.Logical.Sql
import Grizzle.Logical.Build
import Grizzle.Logical.SetWiseCheck
import Grizzle.Check.Codebook
import Grizzle.Check.Schema
import Grizzle.Schema.Env
import Grizzle.Check.Installation
import Grizzle.Watch.Tables
import Grizzle.Access.Endpoint
import Grizzle.Access.Program
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.SummaryGraph
import Grizzle.Analysis.Robust
import Grizzle.Analysis.Entails
import Grizzle.Analysis.Index
import Grizzle.Analysis.Storage
import Grizzle.Ddl.Objects
import Grizzle.Ddl.ConstraintName
import Grizzle.Plan.Statement
import Grizzle.Plan.Catalogue

%default total

-- Hoisted top-level names (no `{auto}` proof-search helpers, keeping elaboration flat and tiny).
nUpdExpr, nSumUpd, nBadMissingPk, nBadExtraCol, nBadComputed, nBadInsertOnly, nBadNoop, nBadFold : Name
nUpdExpr = MkName "UpdExpr" Refl
nSumUpd = MkName "SumUpd" Refl
nBadMissingPk = MkName "BadMissingPk" Refl
nBadExtraCol = MkName "BadExtraCol" Refl
nBadComputed = MkName "BadComputed" Refl
nBadInsertOnly = MkName "BadInsertOnly" Refl
nBadNoop = MkName "BadNoop" Refl
nBadFold = MkName "BadFold" Refl

nDocGroup, nDoc, nFrozen, nScoreCap, nActiveDoc, nDocOverCap, nTopActiveDocs : Name
nDocGroup = MkName "DocGroup" Refl
nDoc = MkName "Doc" Refl
nFrozen = MkName "Frozen" Refl
nScoreCap = MkName "ScoreCap" Refl
nActiveDoc = MkName "ActiveDoc" Refl
nDocOverCap = MkName "DocOverCap" Refl
nTopActiveDocs = MkName "topActiveDocs" Refl

nDocCol, nRev, nScore, nNote, nDigest, nMaxScore, nExpectedRev, nDelta : Name
nDocCol = MkName "doc" Refl
nRev = MkName "rev" Refl
nScore = MkName "score" Refl
nNote = MkName "note" Refl
nDigest = MkName "digest" Refl
nMaxScore = MkName "maxScore" Refl
nExpectedRev = MkName "expectedRev" Refl
nDelta = MkName "delta" Refl

nCasBump, nBatchBump, nBumps, nUnsplitAnti, nRows, nSkip, nWriter, nApp : Name
nCasBump = MkName "casBump" Refl
nBatchBump = MkName "batchBump" Refl
nBumps = MkName "bumps" Refl
nUnsplitAnti = MkName "unsplitAntiUpdate" Refl
nRows = MkName "rows" Refl
nSkip = MkName "skip" Refl
nWriter = MkName "writer" Refl
nApp = MkName "app" Refl

nTicketKind, nTicketState, nTicketGroup, nTicket, nBumpTicket : Name
nTicketKind = MkName "TicketKind" Refl
nTicketState = MkName "TicketState" Refl
nTicketGroup = MkName "TicketGroup" Refl
nTicket = MkName "Ticket" Refl
nBumpTicket = MkName "bumpTicket" Refl

nOpen, nClosed, nTries, nCode, nId, nState : Name
nOpen = MkName "open" Refl
nClosed = MkName "closed" Refl
nTries = MkName "tries" Refl
nCode = MkName "code" Refl
nId = MkName "id" Refl
nState = MkName "state" Refl

nBad, nS, nD, nN, nBogus, nLog, nVal : Name
nBad = MkName "bad" Refl
nS = MkName "s" Refl
nD = MkName "d" Refl
nN = MkName "n" Refl
nBogus = MkName "bogus" Refl
nLog = MkName "Log" Refl
nVal = MkName "val" Refl

nFamGroup, nOwner, nOwnerCol, nCnt, nTotal, nPeak, nMember, nMid, nMembers, nMemberSum, nMemberMax, nBadMaxFold, nO, nM : Name
nFamGroup = MkName "FamGroup" Refl
nOwner = MkName "Owner" Refl
nOwnerCol = MkName "owner" Refl
nCnt = MkName "cnt" Refl
nTotal = MkName "total" Refl
nPeak = MkName "peak" Refl
nMember = MkName "Member" Refl
nMid = MkName "mid" Refl
nMembers = MkName "Members" Refl
nMemberSum = MkName "MemberSum" Refl
nMemberMax = MkName "MemberMax" Refl
nBadMaxFold = MkName "BadMaxFold" Refl
nO = MkName "o" Refl
nM = MkName "m" Refl

int8Ty, int4Ty, natTy, shaTy, noteTy : TypeDesc
int8Ty = TypeScalar ScalarInt8
int4Ty = TypeScalar ScalarInt4
natTy = TypeScalar ScalarNatural
shaTy = TypeScalar ScalarSha256
noteTy = TypeText [] (BytesAtMost (MkSafeInt 64 Refl))

pos4, pos1000 : PositiveInt
pos4 = MkPositiveInt 4 Refl
pos1000 = MkPositiveInt 1000 Refl

atom0, atom1 : SafeNat
atom0 = safeNat 0
atom1 = safeNat 1

covering
intText : Integer -> IntegerText
intText i = let s = show i in case decEq (isIntegerText s) True of
  Yes ok => MkIntegerText s ok
  No _ => intText 0

covering
val0 : ValueDesc
val0 = ValueInteger (intText 0)

covering
lit1 : ExprDesc
lit1 = ExprLiteral (ValueInteger (intText 1))

docGroup : LockGroupDesc
docGroup = MkLockGroup nDocGroup (MkNonEmpty (MkAttribute nDocCol int8Ty) []) FirstInsertAny LockingKeyed RetentionKept

docRel : RelationDesc
docRel = MkRelation nDoc
  (DefinitionBase
    (MkNonEmpty nDocCol [])
    (WriteMutable nDocGroup)
    (MkNonEmpty (MkBaseAttribute nDocCol int8Ty WritingCaller)
      [ MkBaseAttribute nRev int8Ty WritingCaller
      , MkBaseAttribute nScore int8Ty WritingCaller
      , MkBaseAttribute nNote noteTy WritingCaller
      , MkBaseAttribute nDigest shaTy (WritingComputed (ExprCompute FnSha256 [ExprField nNote])) ]))

frozenRel : RelationDesc
frozenRel = MkRelation nFrozen
  (DefinitionBase
    (MkNonEmpty nDocCol [])
    (WriteMutable nDocGroup)
    (MkNonEmpty (MkBaseAttribute nDocCol int8Ty WritingCaller) []))

scoreCapRel : RelationDesc
scoreCapRel = MkRelation nScoreCap
  (DefinitionBase
    (MkNonEmpty nDocCol [])
    (WriteInsertOnly ClockOwnRows)
    (MkNonEmpty (MkBaseAttribute nDocCol int8Ty WritingCaller)
      [ MkBaseAttribute nMaxScore int8Ty WritingCaller ]))

activeDocRel : RelationDesc
activeDocRel = MkRelation nActiveDoc
  (DefinitionDerived
    (DerivedKeyDeclared (MkNonEmpty nDocCol []))
    (MkNonEmpty (MkAttribute nDocCol int8Ty)
      [ MkAttribute nRev int8Ty
      , MkAttribute nScore int8Ty
      , MkAttribute nNote noteTy ])
    (RelRules (MkNonEmpty
      (MkRule
        [ MkAtom (SourceRelation nDoc) [] ]
        [ ExprAntijoin (SourceRelation nFrozen) [MkBinding nDocCol (ExprAttribute atom0 nDocCol)] ]
        (MkNonEmpty (MkProjected nDocCol (HeadTerm (ExprAttribute atom0 nDocCol)))
          [ MkProjected nRev (HeadTerm (ExprAttribute atom0 nRev))
          , MkProjected nScore (HeadTerm (ExprAttribute atom0 nScore))
          , MkProjected nNote (HeadTerm (ExprAttribute atom0 nNote)) ]))
      []))
    [])

docOverCapConstraint : ConstraintDesc
docOverCapConstraint = MkConstraint nDocOverCap Hidden
  (RuleDenial (RelRules (MkNonEmpty
    (MkRule
      [ MkAtom (SourceRelation nDoc) []
      , MkAtom (SourceRelation nScoreCap) [MkBinding nDocCol (ExprAttribute atom0 nDocCol)] ]
      [ ExprCompare CompareGt (ExprAttribute atom0 nScore) (ExprAttribute atom1 nMaxScore) ]
      (MkNonEmpty (MkProjected nDocCol (HeadTerm (ExprAttribute atom0 nDocCol))) []))
    [])))

topActiveDocsQuery : QueryDesc
topActiveDocsQuery = MkQuery nTopActiveDocs Many []
  (RelTake
    (RelOrder
      (RelRules (MkNonEmpty
        (MkRule
          [ MkAtom (SourceRelation nActiveDoc) [] ]
          []
          (MkNonEmpty (MkProjected nDocCol (HeadTerm (ExprAttribute atom0 nDocCol)))
            [ MkProjected nRev (HeadTerm (ExprAttribute atom0 nRev))
            , MkProjected nScore (HeadTerm (ExprAttribute atom0 nScore))
            , MkProjected nNote (HeadTerm (ExprAttribute atom0 nNote)) ]))
        []))
      (MkNonEmpty (MkOrdering nScore Ascending) [MkOrdering nDocCol Ascending]))
    (CountLiteral (MkSafeInt 100 Refl)))
  [] [] PremiseNone

allPolicy : Name -> PolicyDesc
allPolicy rel = MkPolicy nWriter rel PolicyAll

covering
casBumpProg : UpdateProgramDesc
casBumpProg = oneStratumProgram nCasBump ModeCall
  [ MkParam nDocCol (ParamScalar int8Ty)
  , MkParam nExpectedRev (ParamScalar int8Ty)
  , MkParam nDelta (ParamScalar int8Ty)
  , MkParam nNote (ParamScalar noteTy) ]
  (MkNonEmpty (oneBranch ChangeUpdate nDoc (TuplesExpr (RelRules (MkNonEmpty
    (MkRule
      [ MkAtom (SourceRelation nDoc) [MkBinding nDocCol (ExprParam nDocCol)] ]
      [ ExprCompare CompareEq (ExprAttribute atom0 nRev) (ExprParam nExpectedRev)
      , ExprAntijoin (SourceRelation nFrozen) [MkBinding nDocCol (ExprParam nDocCol)] ]
      (MkNonEmpty (MkProjected nDocCol (HeadTerm (ExprParam nDocCol)))
        [ MkProjected nRev (HeadTerm (ExprCompute FnAdd [ExprAttribute atom0 nRev, lit1]))
        , MkProjected nScore (HeadTerm (ExprCompute FnAdd [ExprAttribute atom0 nScore, ExprParam nDelta]))
        , MkProjected nNote (HeadTerm (ExprParam nNote)) ]))
    []))) []) [])
  [] [] []

covering
batchBumpProg : UpdateProgramDesc
batchBumpProg = oneStratumProgram nBatchBump ModeCall
  [ MkParam nBumps (ParamRelation (MkNonEmpty (MkAttribute nDocCol int8Ty) [MkAttribute nDelta int8Ty])) ]
  (MkNonEmpty (oneBranch ChangeUpdate nDoc (TuplesExpr (RelRules (MkNonEmpty
    (MkRule
      [ MkAtom (SourceRelationParam nBumps) []
      , MkAtom (SourceRelation nDoc) [MkBinding nDocCol (ExprAttribute atom0 nDocCol)] ]
      [ ExprAntijoin (SourceRelation nFrozen) [MkBinding nDocCol (ExprAttribute atom0 nDocCol)] ]
      (MkNonEmpty (MkProjected nDocCol (HeadTerm (ExprAttribute atom0 nDocCol)))
        [ MkProjected nRev (HeadTerm (ExprCompute FnAdd [ExprAttribute atom1 nRev, lit1]))
        , MkProjected nScore (HeadTerm (ExprCompute FnAdd [ExprAttribute atom1 nScore, ExprAttribute atom0 nDelta])) ]))
    []))) []) [])
  [] [] []

unsplitAntiProg : UpdateProgramDesc
unsplitAntiProg = oneStratumProgram nUnsplitAnti ModeCall
  [ MkParam nRows (ParamRelation (MkNonEmpty (MkAttribute nDocCol int8Ty) [MkAttribute nScore int8Ty]))
  , MkParam nSkip (ParamRelation (MkNonEmpty (MkAttribute nDocCol int8Ty) [])) ]
  (MkNonEmpty (oneBranch ChangeUpdate nDoc (TuplesExpr (RelRules (MkNonEmpty
    (MkRule
      [ MkAtom (SourceRelationParam nRows) [] ]
      [ ExprAntijoin (SourceRelationParam nSkip) [MkBinding nDocCol (ExprAttribute atom0 nDocCol)] ]
      (MkNonEmpty (MkProjected nDocCol (HeadTerm (ExprAttribute atom0 nDocCol)))
        [ MkProjected nScore (HeadTerm (ExprAttribute atom0 nScore)) ]))
    []))) []) [])
  [] [] []

covering
casAndDeltaDesc : SemanticDesc
casAndDeltaDesc = oneLayer (MkSchema
  nUpdExpr noNames [] [] []
  [docRel, frozenRel, scoreCapRel, activeDocRel]
  [docOverCapConstraint]
  [docGroup] [] []
  [allPolicy nDoc, allPolicy nFrozen, allPolicy nActiveDoc]
  [topActiveDocsQuery] [] [casBumpProg, batchBumpProg, unsplitAntiProg]
  [MkPrincipal nWriter [] [nTopActiveDocs] [nCasBump, nBatchBump, nUnsplitAnti] [] [] [] [] []]
  [MkLoginRole nApp (MkNonEmpty nWriter []) pos4 pos1000]
  [] [] [] [] [])

-- 2. Sum-arm AtomsBuiltin (BSumArm) read-modify-write schema
ticketKindDesc : EnumerationDesc
ticketKindDesc = MkEnumeration nTicketKind (ValuesUnordered [nOpen, nClosed])

ticketStateDesc : SumTypeDesc
ticketStateDesc = MkSumType nTicketState nTicketKind
  (MkNonEmpty
    (MkSumArm nOpen [MkAttribute nTries int4Ty] CheckNone)
    [MkSumArm nClosed [MkAttribute nCode int4Ty] CheckNone])

ticketGroupDesc : LockGroupDesc
ticketGroupDesc = MkLockGroup nTicketGroup (MkNonEmpty (MkAttribute nId int8Ty) []) FirstInsertAny LockingKeyed RetentionKept

ticketRelDesc : RelationDesc
ticketRelDesc = MkRelation nTicket
  (DefinitionBase
    (MkNonEmpty nId [])
    (WriteMutable nTicketGroup)
    (MkNonEmpty (MkBaseAttribute nId int8Ty WritingCaller)
      [ MkBaseAttribute nState (TypeSum nTicketState) WritingCaller ]))

covering
bumpTicketProg : UpdateProgramDesc
bumpTicketProg = oneStratumProgram nBumpTicket ModeCall
  [ MkParam nId (ParamScalar int8Ty) ]
  (MkNonEmpty (oneBranch ChangeUpdate nTicket (TuplesExpr (RelRules (MkNonEmpty
    (MkRule
      [ MkAtom (SourceRelation nTicket) [MkBinding nId (ExprParam nId)]
      , MkAtom (SourceSumArm (ExprAttribute atom0 nState) nOpen) [] ]
      []
      (MkNonEmpty (MkProjected nId (HeadTerm (ExprParam nId)))
        [ MkProjected nState (HeadTerm (ExprSumMake nTicketState nOpen
            [MkArgument nTries (ExprCompute FnAdd [ExprAttribute atom1 nTries, lit1])])) ]))
    []))) []) [])
  [] [] []

covering
sumArmUpdateDesc : SemanticDesc
sumArmUpdateDesc = oneLayer (MkSchema
  nSumUpd noNames [] [ticketKindDesc] [ticketStateDesc]
  [ticketRelDesc] [] [ticketGroupDesc] [] []
  [allPolicy nTicket]
  [] [] [bumpTicketProg]
  [MkPrincipal nWriter [] [] [nBumpTicket] [] [] [] [] []]
  [MkLoginRole nApp (MkNonEmpty nWriter []) pos4 pos1000]
  [] [] [] [] [])

-- 3. Refusal schemas
singleUpdateDesc : Name -> List RelationDesc -> List ConstraintDesc -> List LockGroupDesc -> List PolicyDesc -> UpdateProgramDesc -> SemanticDesc
singleUpdateDesc root rels cons lgs pols prog =
  oneLayer (MkSchema
    root noNames [] [] [] rels cons lgs [] [] pols
    [] [] [prog]
    [MkPrincipal nWriter [] [] [prog.name] [] [] [] [] []]
    [MkLoginRole nApp (MkNonEmpty nWriter []) pos4 pos1000]
    [] [] [] [] [])

missingPkDesc : SemanticDesc
missingPkDesc = singleUpdateDesc nBadMissingPk [docRel] [] [docGroup] [allPolicy nDoc]
  (oneStratumProgram nBad ModeCall [MkParam nS (ParamScalar int8Ty)]
    (MkNonEmpty (oneBranch ChangeUpdate nDoc (TuplesExpr (RelRules (MkNonEmpty
      (MkRule [] [] (MkNonEmpty (MkProjected nScore (HeadTerm (ExprParam nS))) [])) []))) []) [])
    [] [] [])

extraColDesc : SemanticDesc
extraColDesc = singleUpdateDesc nBadExtraCol [docRel] [] [docGroup] [allPolicy nDoc]
  (oneStratumProgram nBad ModeCall [MkParam nD (ParamScalar int8Ty)]
    (MkNonEmpty (oneBranch ChangeUpdate nDoc (TuplesExpr (RelRules (MkNonEmpty
      (MkRule [] [] (MkNonEmpty (MkProjected nDocCol (HeadTerm (ExprParam nD)))
        [MkProjected nBogus (HeadTerm (ExprParam nD))])) []))) []) [])
    [] [] [])

computedColDesc : SemanticDesc
computedColDesc = singleUpdateDesc nBadComputed [docRel] [] [docGroup] [allPolicy nDoc]
  (oneStratumProgram nBad ModeCall [MkParam nD (ParamScalar int8Ty), MkParam nN (ParamScalar noteTy)]
    (MkNonEmpty (oneBranch ChangeUpdate nDoc (TuplesExpr (RelRules (MkNonEmpty
      (MkRule [] [] (MkNonEmpty (MkProjected nDocCol (HeadTerm (ExprParam nD)))
        [MkProjected nDigest (HeadTerm (ExprCompute FnSha256 [ExprParam nN]))])) []))) []) [])
    [] [] [])

logRelDesc : RelationDesc
logRelDesc = MkRelation nLog
  (DefinitionBase
    (MkNonEmpty nDocCol [])
    (WriteInsertOnly ClockOwnRows)
    (MkNonEmpty (MkBaseAttribute nDocCol int8Ty WritingCaller)
      [MkBaseAttribute nVal int8Ty WritingCaller]))

covering
insertOnlyDesc : SemanticDesc
insertOnlyDesc = singleUpdateDesc nBadInsertOnly [logRelDesc] [] [] [allPolicy nLog]
  (oneStratumProgram nBad ModeCall [MkParam nD (ParamScalar int8Ty)]
    (MkNonEmpty (oneBranch ChangeUpdate nLog (TuplesExpr (RelRules (MkNonEmpty
      (MkRule [] [] (MkNonEmpty (MkProjected nDocCol (HeadTerm (ExprParam nD)))
        [MkProjected nVal (HeadTerm lit1)])) []))) []) [])
    [] [] [])

noopUpdateDesc : SemanticDesc
noopUpdateDesc = singleUpdateDesc nBadNoop [docRel] [] [docGroup] [allPolicy nDoc]
  (oneStratumProgram nBad ModeCall [MkParam nD (ParamScalar int8Ty)]
    (MkNonEmpty (oneBranch ChangeUpdate nDoc (TuplesExpr (RelRules (MkNonEmpty
      (MkRule [MkAtom (SourceRelation nDoc) [MkBinding nDocCol (ExprParam nD)]] []
        (MkNonEmpty (MkProjected nDocCol (HeadTerm (ExprParam nD))) [])) []))) []) [])
    [] [] [])

famGroupDesc : LockGroupDesc
famGroupDesc = MkLockGroup nFamGroup (MkNonEmpty (MkAttribute nOwnerCol int8Ty) []) FirstInsertAny LockingKeyed RetentionKept

covering
ownerRelDesc : RelationDesc
ownerRelDesc = MkRelation nOwner
  (DefinitionBase
    (MkNonEmpty nOwnerCol [])
    (WriteMutable nFamGroup)
    (MkNonEmpty (MkBaseAttribute nOwnerCol int8Ty WritingCaller)
      [ MkBaseAttribute nCnt natTy (WritingAccumulated val0)
      , MkBaseAttribute nTotal int8Ty (WritingAccumulated val0) ]))

memberRelDesc : RelationDesc
memberRelDesc = MkRelation nMember
  (DefinitionBase
    (MkNonEmpty nOwnerCol [nMid])
    (WriteMutable nFamGroup)
    (MkNonEmpty (MkBaseAttribute nOwnerCol int8Ty WritingCaller)
      [ MkBaseAttribute nMid int8Ty WritingCaller
      , MkBaseAttribute nVal int8Ty WritingCaller ]))

countedConsDesc : ConstraintDesc
countedConsDesc = MkConstraint nMembers Disclosed
  (RuleCounted (MkSide nMember (MkNonEmpty (TermAttribute nOwnerCol) []) [])
    (MkSlots nOwner nCnt))

sumFoldConsDesc : ConstraintDesc
sumFoldConsDesc = MkConstraint nMemberSum Hidden
  (RuleFold nMembers MonoidSum
    (MkSide nMember (MkNonEmpty (TermAttribute nOwnerCol) [TermAttribute nVal]) [])
    (MkSide nOwner (MkNonEmpty (TermAttribute nOwnerCol) [TermAttribute nTotal]) []))

covering
foldMemberDesc : SemanticDesc
foldMemberDesc = singleUpdateDesc nBadFold [ownerRelDesc, memberRelDesc] [countedConsDesc, sumFoldConsDesc] [famGroupDesc]
  [allPolicy nMember]
  (oneStratumProgram nBad ModeCall [MkParam nO (ParamScalar int8Ty), MkParam nM (ParamScalar int8Ty)]
    (MkNonEmpty (oneBranch ChangeUpdate nMember (TuplesExpr (RelRules (MkNonEmpty
      (MkRule
        [MkAtom (SourceRelation nMember) [MkBinding nOwnerCol (ExprParam nO), MkBinding nMid (ExprParam nM)]]
        []
        (MkNonEmpty (MkProjected nOwnerCol (HeadTerm (ExprParam nO)))
          [ MkProjected nMid (HeadTerm (ExprParam nM))
          , MkProjected nVal (HeadTerm (ExprCompute FnAdd [ExprAttribute atom0 nVal, lit1])) ]))
      []))) []) [])
    [] [] [])

covering
maxOwnerRelDesc : RelationDesc
maxOwnerRelDesc = MkRelation nOwner
  (DefinitionBase
    (MkNonEmpty nOwnerCol [])
    (WriteMutable nFamGroup)
    (MkNonEmpty (MkBaseAttribute nOwnerCol int8Ty WritingCaller)
      [ MkBaseAttribute nCnt natTy (WritingAccumulated val0)
      , MkBaseAttribute nPeak natTy (WritingAccumulated val0) ]))

maxMemberRelDesc : RelationDesc
maxMemberRelDesc = MkRelation nMember
  (DefinitionBase
    (MkNonEmpty nOwnerCol [nMid])
    (WriteMutable nFamGroup)
    (MkNonEmpty (MkBaseAttribute nOwnerCol int8Ty WritingCaller)
      [ MkBaseAttribute nMid int8Ty WritingCaller
      , MkBaseAttribute nVal natTy WritingCaller ]))

maxFoldConsDesc : ConstraintDesc
maxFoldConsDesc = MkConstraint nMemberMax Hidden
  (RuleFold nMembers MonoidMax
    (MkSide nMember (MkNonEmpty (TermAttribute nOwnerCol) [TermAttribute nVal]) [])
    (MkSide nOwner (MkNonEmpty (TermAttribute nOwnerCol) [TermAttribute nPeak]) []))

covering
maxFoldMemberDesc : SemanticDesc
maxFoldMemberDesc = singleUpdateDesc nBadMaxFold [maxOwnerRelDesc, maxMemberRelDesc] [countedConsDesc, maxFoldConsDesc] [famGroupDesc]
  [allPolicy nMember]
  (oneStratumProgram nBad ModeCall [MkParam nO (ParamScalar int8Ty), MkParam nM (ParamScalar int8Ty), MkParam nS (ParamScalar natTy)]
    (MkNonEmpty (oneBranch ChangeUpdate nMember (TuplesExpr (RelRules (MkNonEmpty
      (MkRule
        []
        []
        (MkNonEmpty (MkProjected nOwnerCol (HeadTerm (ExprParam nO)))
          [ MkProjected nMid (HeadTerm (ExprParam nM))
          , MkProjected nVal (HeadTerm (ExprParam nS)) ]))
      []))) []) [])
    [] [] [])

-- ---------------------------------------------------------------------------------------------------------------
-- Helpers

renderNamed : (cs : CheckedSchema) -> Outcome (CatalogRender (rosterOf (envOf cs)))
renderNamed cs =
  let root = schemaRoot (envOf cs)
      named : QualName -> QualIdent
      named q = case (identName q.schema.schemaText, identName q.name.userNameText) of
        (IsIdentName sc, IsIdentName n) => spellIn (UserSchema sc) (UserRelation n)
        _ => spellIn (UserSchema root) (UserRelation root) in
  andThen (nextCodebook emptyCodebook cs) $ \book =>
  baseRender cs (MkSqlNames root named (enumCodeOf book) (\_ => Missing) (\_, _ => Missing) InStatement)

spellingOf : CheckedSchema -> CatalogRender r -> Watched -> Spelling r
spellingOf cs cat w = MkSpelling cat stmt (constraintRefIdent cs) Grizzle.Ddl.ConstraintName.computedCheckIdent w
  where
    stmt : {0 a : Nat} -> ClaimSide -> StatementSpelling r a
    stmt _ = MkStmtSpelling
               (\_, _ => Done (EVar (spell (Variable 0))))
               (\_, _ => Done (EVar (spell (Variable 1))))
               (\_, _ => Done (RowArray (EVar (spell (Variable 4)))))
               (\_ => Done (EVar (spell (Variable 1))))
               (\_ => Done (EVar (spell (Variable 3))))
               (Done (EVar (spell (Variable 2))))

attrsHasCol : String -> Attrs -> Bool
attrsHasCol col a = case identName col of
  IsIdentName u => attrsMeet a (attrs [Authored u])
  NotIdentName _ => False

readAttrsHas : String -> ReadAccess -> Bool
readAttrsHas col (MkReadAccess _ (PredRead _ a)) = attrsHasCol col a
readAttrsHas col (MkReadAccess _ (KeyRead a)) = attrsHasCol col a

hasExclusiveRelLock : String -> List Held -> Bool
hasExclusiveRelLock rel = any (\h => case (h.heldMode, h.target) of
  (ExclusiveLock, RelationLock (MkRelRef q)) => q.name.userNameText == rel
  _ => False)

hasExclusiveGroupLock : String -> List Held -> Bool
hasExclusiveGroupLock grp = any (\h => case (h.heldMode, h.target) of
  (ExclusiveLock, GroupAt (Declared q) _) => q.name.userNameText == grp
  _ => False)

keyedHasPkOrder : String -> SqlBody ar -> Bool
keyedHasPkOrder pkCol (BodySelect (MkSelectStmt (MkCte _ _ _ (BodySelect (MkSelectStmt _ _ ord _ _)) :: _) _ _ _ _)) =
  any (\o => case o of
    MkOrderItem (ECol _ c) SortAsc => identText c == pkCol
    MkOrderItem (EUnqualCol c) SortAsc => identText c == pkCol
    _ => False) ord
keyedHasPkOrder _ _ = False

-- ---------------------------------------------------------------------------------------------------------------
-- Checks

covering
checkCasAndDelta : (0 pg : Pg19Assumed) -> List String
checkCasAndDelta pg =
  case checkInstallation pg Fresh authorsOnly (unspanned casAndDeltaDesc (MkEmitMap [])) of
    Refused rs => ["casAndDelta checkInstallation refused: " ++ joinBy "," (map refusalCode (neToList rs))]
    Internal ice => ["casAndDelta checkInstallation ICE: " ++ renderDoc (iceDoc ice)]
    Done ci =>
      let ls = installationLogical ci
          sp = storagePlanOf ls
          activeStored = case findFirst (\d => d.name.name.userNameText == "ActiveDoc") sp.decisions of
            Found d => if isStored sp d.name then [] else ["ActiveDoc not Stored"]
            Missing => ["ActiveDoc missing from storage decisions"] in
      case andThen (orderedChecks (schemaOf ls)) (catalogueOf ls) of
        Refused _ => ["casAndDelta catalogueOf refused"]
        Internal ice => ["casAndDelta catalogueOf ICE: " ++ renderDoc (iceDoc ice)]
        Done cat => case planLocks cat of
          Refused _ => ["casAndDelta planLocks refused"]
          Internal ice => ["casAndDelta planLocks ICE: " ++ renderDoc (iceDoc ice)]
          Done rp =>
            let casFacts = findFirst (\p => p.path.declName.name.userNameText == "casBump") cat.programs
                casSplitErr = case casFacts of
                  Found (MkProgramFacts _ (WriteBody strata _)) =>
                    case leadingSplitReads strata of
                      [sr] =>
                        let rs = neToList sr.splitAccesses
                            hasDocRev = any (\ra => ra.readRel.relName.name.userNameText == "Doc" && readAttrsHas "rev" ra && readAttrsHas "score" ra) rs
                            hasFrozen = any (\ra => ra.readRel.relName.name.userNameText == "Frozen") rs in
                        (if hasDocRev then [] else ["casBump SplitRead missing Doc.{rev,score}"])
                        ++ (if hasFrozen then [] else ["casBump SplitRead missing Frozen"])
                      _ => ["casBump expected 1 leading SplitRead"]
                  _ => ["casBump missing from catalogue"]
                unsplitFacts = findFirst (\p => p.path.declName.name.userNameText == "unsplitAntiUpdate") cat.programs
                unsplitSplitErr = case unsplitFacts of
                  Found (MkProgramFacts _ (WriteBody strata _)) =>
                    if isNil (leadingSplitReads strata) then [] else ["unsplitAntiUpdate unexpectedly split"]
                  _ => ["unsplitAntiUpdate missing from catalogue"]
                lockErr : String -> List String
                lockErr progNm = case findFirst (\(_, p) => p.path.declName.name.userNameText == progNm) (indexed cat.programs) of
                  Missing => [progNm ++ " missing from catalogue programs"]
                  Found (ix, _) =>
                    let lp = pointOf (placementOf (planPoints rp.plan) ix)
                        held = holdingsOf (planHoldings rp.plan) ix in
                    (if lp == 0 then [] else [progNm ++ ": expected lockPoint 0 (BeforeFirstStatement), got " ++ show lp])
                    ++ (if hasExclusiveGroupLock "DocGroup" held then [] else [progNm ++ ": missing ExclusiveLock on GroupAt (Declared DocGroup)"])
                    ++ (if not (hasExclusiveRelLock "Doc" held) then [] else [progNm ++ ": unexpectedly escalated to RelationLock Doc"])
                planErr = case entailConstraints (schemaOf ls) ls of
                  Done cpl => case proveAccess cpl sp ls of
                    Done proofs => case renderNamed (schemaOf ls) of
                      Done catR => case watchedOf ci catR.catTable of
                        Done watched => case planCatalogue ls proofs (spellingOf (schemaOf ls) catR watched) (indexName (schemaOf ls))
                                               (noImports (schemaRoot (envOf (schemaOf ls)))) [] of
                          Done (pc ** _) =>
                            let checkW : String -> List String
                                checkW wnm = case findFirst (\w => case writeRef w of MkProgramRef (MkDeclPath _ q) _ => q.name.userNameText == wnm) (plannedWrites pc) of
                                  Missing => [wnm ++ " missing from plannedWrites"]
                                  Found pw =>
                                    let sts = writeStatements pw
                                        hasUpd = any (\st => case st of
                                          ChangeStmt _ (UpdateByKey _ _ _ _) s _ => keyedHasPkOrder "doc" s.sql
                                          _ => False) sts
                                        hasMaint = any (\st => case st of
                                          MaintainCall q _ => q.name.userNameText == "ActiveDoc"
                                          _ => False) sts
                                        hasDenial = any (\pr => case pr.violation.ref of
                                          ViolatesConstraint (ConstraintDecl q) => q.name.userNameText == "DocOverCap"
                                          _ => False) (writeProbes pw) in
                                    (if hasUpd then [] else [wnm ++ ": missing PK-ordered UpdateByKey statement"])
                                    ++ (if hasMaint then [] else [wnm ++ ": missing MaintainCall for ActiveDoc"])
                                    ++ (if hasDenial then [] else [wnm ++ ": missing DocOverCap commit-time probe"]) in
                            checkW "casBump" ++ checkW "batchBump" ++ checkW "unsplitAntiUpdate"
                          Refused rs => ["casAndDelta planCatalogue refused: " ++ joinBy "," (map refusalCode (neToList rs))]
                          Internal ice => ["casAndDelta planCatalogue ICE: " ++ renderDoc (iceDoc ice)]
                        _ => ["casAndDelta watchedOf failed"]
                      _ => ["casAndDelta renderNamed failed"]
                    Refused rs => ["casAndDelta proveAccess refused: " ++ joinBy "; " (map (\r => refusalCode r ++ " " ++ renderDoc (refusalMessage r)) (neToList rs))]
                    Internal ice => ["casAndDelta proveAccess ICE: " ++ renderDoc (iceDoc ice)]
                  _ => ["casAndDelta entailConstraints failed"] in
            activeStored ++ casSplitErr ++ unsplitSplitErr ++ lockErr "casBump" ++ lockErr "batchBump" ++ planErr

covering
checkSumArmUpdate : (0 pg : Pg19Assumed) -> List String
checkSumArmUpdate pg =
  case checkInstallation pg Fresh authorsOnly (unspanned sumArmUpdateDesc (MkEmitMap [])) of
    Refused rs => ["sumArm checkInstallation refused: " ++ joinBy "," (map refusalCode (neToList rs))]
    Internal ice => ["sumArm checkInstallation ICE: " ++ renderDoc (iceDoc ice)]
    Done ci =>
      let ls = installationLogical ci
          sp = storagePlanOf ls in
      case andThen (orderedChecks (schemaOf ls)) (catalogueOf ls) of
        Done cat => case planLocks cat of
          Done rp =>
            let splitErr = case findFirst (\p => p.path.declName.name.userNameText == "bumpTicket") cat.programs of
                  Found (MkProgramFacts _ (WriteBody strata _)) =>
                    case leadingSplitReads strata of
                      [sr] =>
                        if any (\ra => ra.readRel.relName.name.userNameText == "Ticket" && readAttrsHas "state" ra) (neToList sr.splitAccesses)
                          then []
                          else ["bumpTicket SplitRead missing Ticket.state (atomsCols BSumArm tracking)"]
                      _ => ["bumpTicket expected 1 leading SplitRead"]
                  _ => ["bumpTicket missing from catalogue"]
                lockErr = case findFirst (\(_, p) => p.path.declName.name.userNameText == "bumpTicket") (indexed cat.programs) of
                  Found (ix, _) =>
                    let lp = pointOf (placementOf (planPoints rp.plan) ix)
                        held = holdingsOf (planHoldings rp.plan) ix in
                    (if lp == 0 then [] else ["bumpTicket: expected lockPoint 0, got " ++ show lp])
                    ++ (if hasExclusiveGroupLock "TicketGroup" held then [] else ["bumpTicket: missing ExclusiveLock on GroupAt (Declared TicketGroup)"])
                  Missing => ["bumpTicket missing from catalogue programs"]
                planErr = case entailConstraints (schemaOf ls) ls of
                  Done cpl => case proveAccess cpl sp ls of
                    Done proofs => case renderNamed (schemaOf ls) of
                      Done catR => case watchedOf ci catR.catTable of
                        Done watched => case planCatalogue ls proofs (spellingOf (schemaOf ls) catR watched) (indexName (schemaOf ls))
                                               (noImports (schemaRoot (envOf (schemaOf ls)))) [] of
                          Done _ => []
                          Refused rs => ["sumArm planCatalogue refused: " ++ joinBy "," (map refusalCode (neToList rs))]
                          Internal ice => ["sumArm planCatalogue ICE: " ++ renderDoc (iceDoc ice)]
                        _ => ["sumArm watchedOf failed"]
                      _ => ["sumArm renderNamed failed"]
                    _ => ["sumArm proveAccess failed"]
                  _ => ["sumArm entailConstraints failed"] in
            splitErr ++ lockErr ++ planErr
          _ => ["sumArm planLocks failed"]
        _ => ["sumArm catalogueOf failed"]

planThrough : (0 pg : Pg19Assumed) -> SemanticDesc -> Outcome ()
planThrough pg d =
  andThen (checkInstallation pg Fresh authorsOnly (unspanned d (MkEmitMap []))) $ \ci =>
  let ls = installationLogical ci
      sp = storagePlanOf ls in
  andThen (entailConstraints (schemaOf ls) ls) $ \cpl =>
  andThen (proveAccess cpl sp ls) $ \proofs =>
  andThen (renderNamed (schemaOf ls)) $ \catR =>
  andThen (watchedOf ci catR.catTable) $ \watched =>
  mapOutcome (const ()) (planCatalogue ls proofs (spellingOf (schemaOf ls) catR watched) (indexName (schemaOf ls))
                           (noImports (schemaRoot (envOf (schemaOf ls)))) [])

checkRefused : (0 pg : Pg19Assumed) -> String -> SemanticDesc -> (RefusalKind -> Bool) -> List String
checkRefused pg label d matchKind = case planThrough pg d of
  Done () => [label ++ ": unexpectedly planned"]
  Internal ice => [label ++ ": returned ICE: " ++ renderDoc (iceDoc ice)]
  Refused rs =>
    if any (\r => matchKind r.kind) (neToList rs) then []
    else [label ++ ": unexpected refusal(s): " ++ joinBy "; " (map (\r => refusalCode r ++ " " ++ renderDoc (refusalMessage r)) (neToList rs))]

covering
checkFoldMemberUpdate : (0 pg : Pg19Assumed) -> List String
checkFoldMemberUpdate pg =
  case checkInstallation pg Fresh authorsOnly (unspanned foldMemberDesc (MkEmitMap [])) of
    Refused rs => ["foldMember checkInstallation refused: " ++ joinBy "," (map refusalCode (neToList rs))]
    Internal ice => ["foldMember checkInstallation ICE: " ++ renderDoc (iceDoc ice)]
    Done ci =>
      let ls = installationLogical ci
          sp = storagePlanOf ls in
      case andThen (orderedChecks (schemaOf ls)) (catalogueOf ls) of
        Refused _ => ["foldMember catalogueOf refused"]
        Internal ice => ["foldMember catalogueOf ICE: " ++ renderDoc (iceDoc ice)]
        Done cat => case planLocks cat of
          Refused _ => ["foldMember planLocks refused"]
          Internal ice => ["foldMember planLocks ICE: " ++ renderDoc (iceDoc ice)]
          Done rp =>
            let lockErr = case findFirst (\(_, p) => p.path.declName.name.userNameText == "bad") (indexed cat.programs) of
                  Found (ix, _) =>
                    let lp = pointOf (placementOf (planPoints rp.plan) ix)
                        held = holdingsOf (planHoldings rp.plan) ix in
                    (if lp == 0 then [] else ["foldMember: expected lockPoint 0, got " ++ show lp])
                    ++ (if hasExclusiveGroupLock "FamGroup" held then [] else ["foldMember: missing keyed ExclusiveLock on FamGroup"])
                    ++ (if not (hasExclusiveRelLock "Owner" held) && not (hasExclusiveRelLock "Member" held) then [] else ["foldMember: unexpectedly escalated to RelationLock"])
                  Missing => ["foldMember: program missing from catalogue programs"]
                planErr = case entailConstraints (schemaOf ls) ls of
                  Done cpl => case proveAccess cpl sp ls of
                    Done proofs => case renderNamed (schemaOf ls) of
                      Done catR => case watchedOf ci catR.catTable of
                        Done watched => case planCatalogue ls proofs (spellingOf (schemaOf ls) catR watched) (indexName (schemaOf ls))
                                               (noImports (schemaRoot (envOf (schemaOf ls)))) [] of
                          Done (pc ** _) => case findFirst (\w => case writeRef w of MkProgramRef (MkDeclPath _ q) _ => q.name.userNameText == "bad") (plannedWrites pc) of
                            Missing => ["foldMember: program missing from plannedWrites"]
                            Found pw =>
                              let sts = writeStatements pw
                                  appendCount = length (filter (\st => case st of { AppendRun _ _ => True; _ => False }) sts)
                                  hasUpd = any (\st => case st of { ChangeStmt _ (UpdateByKey _ _ _ _) _ _ => True; _ => False }) sts in
                              (if appendCount == 2 then [] else ["foldMember: expected 2 AppendRun statements (lock + delta advance), got " ++ show appendCount])
                              ++ (if hasUpd then [] else ["foldMember: missing UpdateByKey statement"])
                          Refused rs => ["foldMember planCatalogue refused: " ++ joinBy "; " (map (\r => refusalCode r ++ " " ++ renderDoc (refusalMessage r)) (neToList rs))]
                          Internal ice => ["foldMember planCatalogue ICE: " ++ renderDoc (iceDoc ice)]
                        _ => ["foldMember watchedOf failed"]
                      _ => ["foldMember renderNamed failed"]
                    Refused rs => ["foldMember proveAccess refused: " ++ joinBy "; " (map (\r => refusalCode r ++ " " ++ renderDoc (refusalMessage r)) (neToList rs))]
                    Internal ice => ["foldMember proveAccess ICE: " ++ renderDoc (iceDoc ice)]
                  _ => ["foldMember entailConstraints failed"] in
            lockErr ++ planErr

covering
main : IO ()
main = do
  pg <- assumePg19
  let errs = checkCasAndDelta pg
          ++ checkSumArmUpdate pg
          ++ checkFoldMemberUpdate pg
          ++ checkRefused pg "missingPk" missingPkDesc (\k => case k of { UnknownAttribute _ _ _ => True; _ => False })
          ++ checkRefused pg "extraCol" extraColDesc (\k => case k of { UnknownAttribute _ _ _ => True; _ => False })
          ++ checkRefused pg "computedCol" computedColDesc (\k => case k of { AttributeNotCallerWritten _ _ => True; _ => False })
          ++ checkRefused pg "insertOnly" insertOnlyDesc (\k => case k of { RelationNotMutable _ => True; _ => False })
          ++ checkRefused pg "noopUpdate" noopUpdateDesc (\k => case k of { NotImplemented PlanUpdateSettingNothing => True; _ => False })
          ++ checkRefused pg "maxFoldMember" maxFoldMemberDesc (\k => case k of { NotImplemented ChangingValuedFoldMember => True; _ => False })
  case errs of
    [] => putStrLn "UpdateExprTest: PASS (CAS + batch + unsplit DJoin + ActiveDoc stored delta + DocOverCap denial + sum-arm RobustRC + valued fold delta update + 6 refusal controls)"
    _ => do
      traverse_ (\e => putStrLn ("FAIL: " ++ e)) errs
      exitWith (ExitFailure 1)
