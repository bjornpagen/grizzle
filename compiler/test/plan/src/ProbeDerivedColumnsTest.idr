||| Column-level dependency precision for derived commit-time probes when a family or hierarchy write advances
||| an owner accumulator (`Plan.Catalogue.{ownerGains,keyGainsOtherwise,derivedRowsOtherwise}`,
||| `Analysis.Catalogue.probesFor`, `Logical.Definitions.transitiveTableDemands`):
|||
||| Positive (must compile & plan with 0 refusals and 0 SEQ_SCAN):
||| 1. `ItemGradingState` shape: `SittingMetrics` owns `SittingEvents` (`RuleSequence` -> `eventCount`) and
|||    `SittingDuration` (`RuleFold MonoidSum` -> `totalDuration`) plus computed `overThreshold = eventCount >= 10`.
|||    `SittingRef` reads only `(sittingId, rubricVersion)`. `ItemGradingState` (3-arm union with antijoins and
|||    declared key `(sittingId, itemId)`) and `OpenSlotState` (declared key reading `SittingMetrics.sittingId`
|||    directly and antijoining `SittingEvent`) both compile cleanly on `appendSittingEvent` with 0 false
|||    `ProbeDerivedGainsOtherwise` and 0 bogus probes on `ItemGradingState__pkey`.
||| 2. `StuckEnrollmentAlert` / `EscalatedRequiresStuckCap` / `EscalatedMustBeActive` shape:
|||    `RemediationEnrollment` owns two counted families (`attemptCount`, `noteCount`). `StuckEnrollmentAlert`
|||    joins `RemediationEnrollment.(enrollmentId, stuckCap)` with `COUNT(*)` of `RemediationAttempt` + tuple
|||    constraint `AlertCapBound`; `EscalatedRequiresStuckCap` is a denial over `RemediationEscalation` and
|||    `RemediationEnrollment.(enrollmentId, stuckCap)`; `EscalatedMustBeActive` is a set-wise inclusion into
|||    derived parent `ActiveEnrollment = RemediationEnrollment.(enrollmentId) ▷ RemediationCleared`; and
|||    `AttemptCountKey` reads `attemptCount` (not `noteCount`) while `addNote` / `removeNote` (`DeleteOp`)
|||    advance/decrement ONLY `noteCount`. All writes (`recordAttempt`, `addNote`, `removeNote`, `escalate`)
|||    compile cleanly with 0 refusals and 0 SEQ_SCAN.
||| 3. Positive control: `Bag` / `Line` / `Capacity` / `Load` (`WithinCapacity` reading `Bag.total`) STILL
|||    plans the post-advance owner probe on `appendLines` (1 probe, never skipped).
|||
||| Negative fail-closed (must stay refused with exact GZ0090 refusal):
||| 4. Derived key directly reading advanced accumulator (`Owner.n`) -> refuses `ProbeDerivedGainsOtherwise`.
||| 5. Derived key transitively reading advanced accumulator through another derived relation -> refuses `ProbeDerivedGainsOtherwise`.
||| 6. Derived key reading a computed column derived from the advanced accumulator (`doubled = n + n`) -> refuses `ProbeDerivedGainsOtherwise`.
||| 7. `DeleteOp` on counted member when a derived tuple constraint reads the advanced accumulator -> refuses `ProbeDerivedGainsOtherwise`.
||| 8. `GroupBy` (`COUNT(*)`) over `SetHead` derived relation projecting `(grp, n)` (distinctness/multiplicity
|||    sensitivity even when `GroupBy` does not project `n`) -> refuses `ProbeDerivedGainsOtherwise`.
||| 9. Set-wise inclusion over derived parent reading advanced accumulator -> refuses `ProbeDerivedRowsOtherwise`.
module ProbeDerivedColumnsTest

import Decidable.Equality
import Data.List
import Data.String
import System
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Types
import Grizzle.Roster
import Grizzle.PgAxiom
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Name
import Grizzle.Json
import Grizzle.Desc.Ast
import Grizzle.Desc.Encode
import Grizzle.Desc.History
import Grizzle.Sql.Ast
import Grizzle.Sql.Print
import Grizzle.Sql.Advice
import Grizzle.Scalar.Sql
import Grizzle.Check.Codebook
import Grizzle.Logical.Claim
import Grizzle.Logical.Sql
import Grizzle.Logical.Program
import Grizzle.Logical.Build
import Grizzle.Check.Schema
import Grizzle.Schema.Env
import Grizzle.Check.Access
import Grizzle.Check.Installation
import Grizzle.Watch.Tables
import Grizzle.Access.Endpoint
import Grizzle.Access.Views
import Grizzle.Access.Program
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.Robust
import Grizzle.Analysis.Entails
import Grizzle.Analysis.Storage
import Grizzle.Analysis.Index
import Grizzle.Ddl.Objects
import Grizzle.Ddl.ConstraintName
import Grizzle.Plan.Catalogue
import Grizzle.Plan.Statement

%default total

covering
nm : String -> Name
nm s = case mkName s of
  IsName n => n
  EmptyName => nm "fallback"

user : String -> Outcome IdentName
user s = case identName s of
  IsIdentName u => Done u
  NotIdentName _ => Internal (MkIce InTestDriver (Unadmitted (AdmittedName WholeInstallation)))

covering
posInt : Integer -> PositiveInt
posInt i = case mkPositiveInt i of
  IsPositiveInt p => p
  _ => posInt 1

covering
mkSNat : Nat -> SafeNat
mkSNat n = case mkSafeNat n of
  IsSafeNat s => s
  _ => mkSNat 0

covering
intText : Integer -> IntegerText
intText i = let s = show i in case decEq (isIntegerText s) True of
  Yes ok => MkIntegerText s ok
  No _ => intText 0

covering
litInt : Integer -> ExprDesc
litInt i = ExprLiteral (ValueInteger (intText i))

covering
zeroVal : ValueDesc
zeroVal = ValueInteger (intText 0)

covering
attrAt : Nat -> String -> ExprDesc
attrAt i a = ExprAttribute (mkSNat i) (nm a)

int8Ty : TypeDesc
int8Ty = TypeScalar ScalarInt8

int4Ty : TypeDesc
int4Ty = TypeScalar ScalarInt4

natTy : TypeDesc
natTy = TypeScalar ScalarNatural

boolTy : TypeDesc
boolTy = TypeScalar ScalarBool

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

renderOf : (cs : CheckedSchema) -> Outcome (CatalogRender (rosterOf (envOf cs)))
renderOf cs = andThen (user "probecols") (\root =>
  andThen (nextCodebook emptyCodebook cs) (\book =>
    baseRender cs (MkSqlNames root (\_ => spellIn (UserSchema root) (UserRelation root)) (enumCodeOf book) (\_ => Missing) (\_, _ => Missing) InStatement)))

record ProbeSummary where
  constructor MkProbeSummary
  constraint : String
  sql : String
  advice : String

record WriteSummary where
  constructor MkWriteSummary
  writeName : String
  probes : List ProbeSummary

planWrites : (0 pg : Pg19Assumed) -> SemanticDesc -> Outcome (List WriteSummary)
planWrites pg d =
  andThen (checkInstallation pg Fresh authorsOnly (unspanned d (MkEmitMap []))) $ \ci =>
  let ls = installationLogical ci
      cs = schemaOf ls
      sp = storagePlanOf ls in
  andThen (entailConstraints cs ls) $ \cpl =>
  andThen (proveAccess cpl sp ls) $ \proofs =>
  andThen (renderOf (schemaOf ls)) $ \cat =>
  andThen (watchedOf ci cat.catTable) $ \watched =>
  mapOutcome (\pc => map writeSummary (plannedWrites pc))
    (mapOutcome (.fst) (planCatalogue ls proofs (spellingOf (schemaOf ls) cat watched) (indexName (schemaOf ls))
      (noImports (schemaRoot (envOf (schemaOf ls)))) []))
  where
    probeSummary : PlannedProbe {r} p ar -> ProbeSummary
    probeSummary pr = MkProbeSummary (identText pr.violation.name) (printBody pr.probe.sql) (printAdvice pr.probe.advice)

    writeSummary : PlannedWrite {r} v p c rp -> WriteSummary
    writeSummary w =
      let nm' = case writeRef w of MkProgramRef (MkDeclPath _ q) _ => q.name.userNameText in
      MkWriteSummary nm' (map probeSummary (writeProbes w))

covering
sideOf : String -> NonEmpty String -> SideDesc
sideOf rel (MkNonEmpty c cs) = MkSide (nm rel) (MkNonEmpty (TermAttribute (nm c)) (map (TermAttribute . nm) cs)) []

covering
relParam : String -> NonEmpty (String, TypeDesc) -> ParamDesc
relParam pname (MkNonEmpty (a, t) more) =
  MkParam (nm pname) (ParamRelation (MkNonEmpty (MkAttribute (nm a) t) (map (\(x, ty) => MkAttribute (nm x) ty) more)))

covering
simpleWrite : String -> ChangeOp -> String -> NonEmpty (String, TypeDesc) -> UpdateProgramDesc
simpleWrite wname op rel attrs =
  oneStratumProgram (nm wname) ModeCall [relParam "rows" attrs]
    (MkNonEmpty (oneBranch op (nm rel) (TuplesParam (nm "rows")) []) [])
    [] [] []

covering
mkSchemaWith : String -> List RelationDesc -> List ConstraintDesc -> List LockGroupDesc -> List String -> List UpdateProgramDesc -> SemanticDesc
mkSchemaWith sname rels constrs groups policyRels writes =
  let policies = map (\r => MkPolicy (nm "writer") (nm r) PolicyAll) policyRels
      principal = MkPrincipal (nm "writer") [] [] (map (.name) writes) [] [] [] [] []
      login = MkLoginRole (nm "app") (MkNonEmpty (nm "writer") []) (posInt 4) (posInt 1000)
  in oneLayer (MkSchema (nm sname) (MkNameSet [] Refl) [] [] [] rels constrs groups [] [] policies [] [] writes [principal] [login] [] [] [] [] [])

-- 1. Positive: ItemGradingState + SittingMetrics (sequence + fold + computed over accumulator)
covering
itemGradingDesc : SemanticDesc
itemGradingDesc =
  let sittingMetrics = MkRelation (nm "SittingMetrics")
        (DefinitionBase (MkNonEmpty (nm "sittingId") []) (WriteInsertOnly ClockOwnRows)
          (MkNonEmpty (MkBaseAttribute (nm "sittingId") int8Ty WritingCaller)
            [ MkBaseAttribute (nm "rubricVersion") int4Ty WritingCaller
            , MkBaseAttribute (nm "eventCount") natTy (WritingAccumulated zeroVal)
            , MkBaseAttribute (nm "totalDuration") int4Ty (WritingAccumulated zeroVal)
            , MkBaseAttribute (nm "overThreshold") boolTy
                (WritingComputed (ExprCompare CompareGe (ExprRow (nm "eventCount")) (litInt 10))) ]))
      sittingEvent = MkRelation (nm "SittingEvent")
        (DefinitionBase (MkNonEmpty (nm "sittingId") [nm "seqNo"]) (WriteInsertOnly ClockOwnRows)
          (MkNonEmpty (MkBaseAttribute (nm "sittingId") int8Ty WritingCaller)
            [ MkBaseAttribute (nm "seqNo") natTy WritingCaller
            , MkBaseAttribute (nm "duration") int4Ty WritingCaller ]))
      responseSlot = MkRelation (nm "ResponseSlot")
        (DefinitionBase (MkNonEmpty (nm "sittingId") [nm "itemId"]) (WriteInsertOnly ClockOwnRows)
          (MkNonEmpty (MkBaseAttribute (nm "sittingId") int8Ty WritingCaller)
            [ MkBaseAttribute (nm "itemId") int8Ty WritingCaller ]))
      itemGrade = MkRelation (nm "ItemGrade")
        (DefinitionBase (MkNonEmpty (nm "sittingId") [nm "itemId"]) (WriteInsertOnly ClockOwnRows)
          (MkNonEmpty (MkBaseAttribute (nm "sittingId") int8Ty WritingCaller)
            [ MkBaseAttribute (nm "itemId") int8Ty WritingCaller
            , MkBaseAttribute (nm "score") int4Ty WritingCaller ]))
      itemEsc = MkRelation (nm "ItemGradingEscalation")
        (DefinitionBase (MkNonEmpty (nm "sittingId") [nm "itemId"]) (WriteInsertOnly ClockOwnRows)
          (MkNonEmpty (MkBaseAttribute (nm "sittingId") int8Ty WritingCaller)
            [ MkBaseAttribute (nm "itemId") int8Ty WritingCaller ]))
      sittingRef = MkRelation (nm "SittingRef")
        (DefinitionDerived (DerivedKeyDeclared (MkNonEmpty (nm "sittingId") []))
          (MkNonEmpty (MkAttribute (nm "sittingId") int8Ty) [MkAttribute (nm "rubricVersion") int4Ty])
          (RelRules (MkNonEmpty
            (MkRule [MkAtom (SourceRelation (nm "SittingMetrics")) []] []
              (MkNonEmpty (MkProjected (nm "sittingId") (HeadTerm (attrAt 0 "sittingId")))
                [MkProjected (nm "rubricVersion") (HeadTerm (attrAt 0 "rubricVersion"))])) [])) [])
      itemGradingState = MkRelation (nm "ItemGradingState")
        (DefinitionDerived (DerivedKeyDeclared (MkNonEmpty (nm "sittingId") [nm "itemId"]))
          (MkNonEmpty (MkAttribute (nm "sittingId") int8Ty) [MkAttribute (nm "itemId") int8Ty, MkAttribute (nm "state") int4Ty])
          (RelRules (MkNonEmpty
            (MkRule
              [ MkAtom (SourceRelation (nm "ItemGradingEscalation")) []
              , MkAtom (SourceRelation (nm "SittingRef")) [MkBinding (nm "sittingId") (attrAt 0 "sittingId")] ] []
              (MkNonEmpty (MkProjected (nm "sittingId") (HeadTerm (attrAt 0 "sittingId")))
                [ MkProjected (nm "itemId") (HeadTerm (attrAt 0 "itemId"))
                , MkProjected (nm "state") (HeadTerm (litInt 3)) ]))
            [ MkRule
                [ MkAtom (SourceRelation (nm "ItemGrade")) []
                , MkAtom (SourceRelation (nm "SittingRef")) [MkBinding (nm "sittingId") (attrAt 0 "sittingId")] ]
                [ ExprAntijoin (SourceRelation (nm "ItemGradingEscalation"))
                    [MkBinding (nm "sittingId") (attrAt 0 "sittingId"), MkBinding (nm "itemId") (attrAt 0 "itemId")] ]
                (MkNonEmpty (MkProjected (nm "sittingId") (HeadTerm (attrAt 0 "sittingId")))
                  [ MkProjected (nm "itemId") (HeadTerm (attrAt 0 "itemId"))
                  , MkProjected (nm "state") (HeadTerm (litInt 2)) ])
            , MkRule
                [ MkAtom (SourceRelation (nm "ResponseSlot")) []
                , MkAtom (SourceRelation (nm "SittingMetrics")) [MkBinding (nm "sittingId") (attrAt 0 "sittingId")] ]
                [ ExprAntijoin (SourceRelation (nm "ItemGradingEscalation"))
                    [MkBinding (nm "sittingId") (attrAt 0 "sittingId"), MkBinding (nm "itemId") (attrAt 0 "itemId")]
                , ExprAntijoin (SourceRelation (nm "ItemGrade"))
                    [MkBinding (nm "sittingId") (attrAt 0 "sittingId"), MkBinding (nm "itemId") (attrAt 0 "itemId")] ]
                (MkNonEmpty (MkProjected (nm "sittingId") (HeadTerm (attrAt 0 "sittingId")))
                  [ MkProjected (nm "itemId") (HeadTerm (attrAt 0 "itemId"))
                  , MkProjected (nm "state") (HeadTerm (litInt 1)) ]) ])) [])
      openSlotState = MkRelation (nm "OpenSlotState")
        (DefinitionDerived (DerivedKeyDeclared (MkNonEmpty (nm "sittingId") []))
          (MkNonEmpty (MkAttribute (nm "sittingId") int8Ty) [MkAttribute (nm "state") int4Ty])
          (RelRules (MkNonEmpty
            (MkRule
              [ MkAtom (SourceRelation (nm "SittingEvent")) []
              , MkAtom (SourceRelation (nm "SittingMetrics")) [MkBinding (nm "sittingId") (attrAt 0 "sittingId")] ] []
              (MkNonEmpty (MkProjected (nm "sittingId") (HeadTerm (attrAt 0 "sittingId")))
                [MkProjected (nm "state") (HeadTerm (litInt 2))]))
            [ MkRule
                [ MkAtom (SourceRelation (nm "SittingMetrics")) [] ]
                [ ExprAntijoin (SourceRelation (nm "SittingEvent")) [MkBinding (nm "sittingId") (attrAt 0 "sittingId")] ]
                (MkNonEmpty (MkProjected (nm "sittingId") (HeadTerm (attrAt 0 "sittingId")))
                  [MkProjected (nm "state") (HeadTerm (litInt 1))]) ])) [])
      constrs =
        [ MkConstraint (nm "SittingEvents") Hidden
            (RuleSequence (sideOf "SittingEvent" (MkNonEmpty "sittingId" ["seqNo"]))
                          (MkSlots (nm "SittingMetrics") (nm "eventCount")) SequenceCaller)
        , MkConstraint (nm "SittingDuration") Hidden
            (RuleFold (nm "SittingEvents") MonoidSum
                      (sideOf "SittingEvent" (MkNonEmpty "sittingId" ["duration"]))
                      (sideOf "SittingMetrics" (MkNonEmpty "sittingId" ["totalDuration"]))) ]
      writes =
        [ simpleWrite "openSitting" ChangeInsert "SittingMetrics" (MkNonEmpty ("sittingId", int8Ty) [("rubricVersion", int4Ty)])
        , simpleWrite "appendSittingEvent" ChangeInsert "SittingEvent" (MkNonEmpty ("sittingId", int8Ty) [("seqNo", natTy), ("duration", int4Ty)])
        , simpleWrite "addSlot" ChangeInsert "ResponseSlot" (MkNonEmpty ("sittingId", int8Ty) [("itemId", int8Ty)])
        , simpleWrite "addGrade" ChangeInsert "ItemGrade" (MkNonEmpty ("sittingId", int8Ty) [("itemId", int8Ty), ("score", int4Ty)])
        , simpleWrite "addEsc" ChangeInsert "ItemGradingEscalation" (MkNonEmpty ("sittingId", int8Ty) [("itemId", int8Ty)]) ]
  in mkSchemaWith "ItemGrading"
       [sittingMetrics, sittingEvent, responseSlot, itemGrade, itemEsc, sittingRef, itemGradingState, openSlotState]
       constrs []
       ["SittingMetrics", "SittingEvent", "ResponseSlot", "ItemGrade", "ItemGradingEscalation"]
       writes

-- 2. Positive: StuckEnrollmentAlert / EscalatedRequiresStuckCap / EscalatedMustBeActive + multi-accumulator DeleteOp
covering
remediationDesc : SemanticDesc
remediationDesc =
  let enrollLock = MkLockGroup (nm "EnrollLock") (MkNonEmpty (MkAttribute (nm "enrollmentId") int8Ty) []) FirstInsertAny LockingKeyed RetentionKept
      enrollment = MkRelation (nm "RemediationEnrollment")
        (DefinitionBase (MkNonEmpty (nm "enrollmentId") []) (WriteInsertOnly ClockOwnRows)
          (MkNonEmpty (MkBaseAttribute (nm "enrollmentId") int8Ty WritingCaller)
            [ MkBaseAttribute (nm "stuckCap") natTy WritingCaller
            , MkBaseAttribute (nm "attemptCount") natTy (WritingAccumulated zeroVal)
            , MkBaseAttribute (nm "noteCount") natTy (WritingAccumulated zeroVal) ]))
      attempt = MkRelation (nm "RemediationAttempt")
        (DefinitionBase (MkNonEmpty (nm "enrollmentId") [nm "attemptId"]) (WriteInsertOnly ClockOwnRows)
          (MkNonEmpty (MkBaseAttribute (nm "enrollmentId") int8Ty WritingCaller)
            [ MkBaseAttribute (nm "attemptId") int8Ty WritingCaller ]))
      note = MkRelation (nm "RemediationNote")
        (DefinitionBase (MkNonEmpty (nm "enrollmentId") [nm "noteId"]) (WriteMutable (nm "EnrollLock"))
          (MkNonEmpty (MkBaseAttribute (nm "enrollmentId") int8Ty WritingCaller)
            [ MkBaseAttribute (nm "noteId") int8Ty WritingCaller ]))
      esc = MkRelation (nm "RemediationEscalation")
        (DefinitionBase (MkNonEmpty (nm "enrollmentId") []) (WriteInsertOnly ClockOwnRows)
          (MkNonEmpty (MkBaseAttribute (nm "enrollmentId") int8Ty WritingCaller) []))
      cleared = MkRelation (nm "RemediationCleared")
        (DefinitionBase (MkNonEmpty (nm "enrollmentId") []) (WriteInsertOnly ClockOwnRows)
          (MkNonEmpty (MkBaseAttribute (nm "enrollmentId") int8Ty WritingCaller) []))
      attemptTotals = MkRelation (nm "AttemptTotals")
        (DefinitionDerived (DerivedKeyDeclared (MkNonEmpty (nm "enrollmentId") []))
          (MkNonEmpty (MkAttribute (nm "enrollmentId") int8Ty) [MkAttribute (nm "attempts") natTy])
          (RelRules (MkNonEmpty
            (MkRule [MkAtom (SourceRelation (nm "RemediationAttempt")) []] []
              (MkNonEmpty (MkProjected (nm "enrollmentId") (HeadTerm (attrAt 0 "enrollmentId")))
                [MkProjected (nm "attempts") HeadCountNatural])) [])) [])
      stuckAlert = MkRelation (nm "StuckEnrollmentAlert")
        (DefinitionDerived (DerivedKeyDeclared (MkNonEmpty (nm "enrollmentId") []))
          (MkNonEmpty (MkAttribute (nm "enrollmentId") int8Ty)
            [MkAttribute (nm "stuckCap") natTy, MkAttribute (nm "attempts") natTy])
          (RelRules (MkNonEmpty
            (MkRule
              [ MkAtom (SourceRelation (nm "RemediationEnrollment")) []
              , MkAtom (SourceRelation (nm "AttemptTotals")) [MkBinding (nm "enrollmentId") (attrAt 0 "enrollmentId")] ] []
              (MkNonEmpty (MkProjected (nm "enrollmentId") (HeadTerm (attrAt 0 "enrollmentId")))
                [ MkProjected (nm "stuckCap") (HeadTerm (attrAt 0 "stuckCap"))
                , MkProjected (nm "attempts") (HeadTerm (attrAt 1 "attempts")) ])) [])) [])
      activeEnroll = MkRelation (nm "ActiveEnrollment")
        (DefinitionDerived (DerivedKeyDeclared (MkNonEmpty (nm "enrollmentId") []))
          (MkNonEmpty (MkAttribute (nm "enrollmentId") int8Ty) [])
          (RelRules (MkNonEmpty
            (MkRule [MkAtom (SourceRelation (nm "RemediationEnrollment")) []]
              [ExprAntijoin (SourceRelation (nm "RemediationCleared")) [MkBinding (nm "enrollmentId") (attrAt 0 "enrollmentId")]]
              (MkNonEmpty (MkProjected (nm "enrollmentId") (HeadTerm (attrAt 0 "enrollmentId"))) [])) [])) [])
      constrs =
        [ MkConstraint (nm "EnrollmentAttempts") Hidden
            (RuleCounted (sideOf "RemediationAttempt" (MkNonEmpty "enrollmentId" []))
                         (MkSlots (nm "RemediationEnrollment") (nm "attemptCount")))
        , MkConstraint (nm "EnrollmentNotes") Hidden
            (RuleCounted (sideOf "RemediationNote" (MkNonEmpty "enrollmentId" []))
                         (MkSlots (nm "RemediationEnrollment") (nm "noteCount")))
        , MkConstraint (nm "AlertCapBound") Hidden
            (RuleTuple (nm "StuckEnrollmentAlert")
              (ExprCompare CompareLe (ExprField (nm "attempts")) (ExprField (nm "stuckCap"))))
        , MkConstraint (nm "EscalatedRequiresStuckCap") Hidden
            (RuleDenial (RelRules (MkNonEmpty
              (MkRule
                [ MkAtom (SourceRelation (nm "RemediationEscalation")) []
                , MkAtom (SourceRelation (nm "RemediationEnrollment")) [MkBinding (nm "enrollmentId") (attrAt 0 "enrollmentId")] ]
                [ ExprCompare CompareEq (attrAt 1 "stuckCap") (litInt 0) ]
                (MkNonEmpty (MkProjected (nm "enrollmentId") (HeadTerm (attrAt 0 "enrollmentId"))) [])) [])))
        , MkConstraint (nm "EscalatedMustBeActive") Hidden
            (RuleInclusion (sideOf "RemediationEscalation" (MkNonEmpty "enrollmentId" []))
                           (sideOf "ActiveEnrollment" (MkNonEmpty "enrollmentId" []))) ]
      writes =
        [ simpleWrite "openEnrollment" ChangeInsert "RemediationEnrollment" (MkNonEmpty ("enrollmentId", int8Ty) [("stuckCap", natTy)])
        , simpleWrite "recordAttempt" ChangeInsert "RemediationAttempt" (MkNonEmpty ("enrollmentId", int8Ty) [("attemptId", int8Ty)])
        , simpleWrite "addNote" ChangeInsert "RemediationNote" (MkNonEmpty ("enrollmentId", int8Ty) [("noteId", int8Ty)])
        , simpleWrite "removeNote" ChangeDelete "RemediationNote" (MkNonEmpty ("enrollmentId", int8Ty) [("noteId", int8Ty)])
        , simpleWrite "escalate" ChangeInsert "RemediationEscalation" (MkNonEmpty ("enrollmentId", int8Ty) [])
        , simpleWrite "clearEnroll" ChangeInsert "RemediationCleared" (MkNonEmpty ("enrollmentId", int8Ty) []) ]
  in mkSchemaWith "Remediation"
       [enrollment, attempt, note, esc, cleared, attemptTotals, stuckAlert, activeEnroll]
       constrs [enrollLock]
       ["RemediationEnrollment", "RemediationAttempt", "RemediationNote", "RemediationEscalation", "RemediationCleared"]
       writes

-- 2b. Positive: multi-accumulator owner (`acc1`, `acc2`): derived key reads `acc1` (NOT `acc2`) while
-- writes insert/delete the `acc2` family -> compiles cleanly with 0 probes on the derived key.
covering
multiAccDisjointDesc : SemanticDesc
multiAccDisjointDesc =
  let grp = MkLockGroup (nm "OwnerLock") (MkNonEmpty (MkAttribute (nm "id") int8Ty) []) FirstInsertAny LockingKeyed RetentionKept
      owner = MkRelation (nm "Owner")
        (DefinitionBase (MkNonEmpty (nm "id") []) (WriteInsertOnly ClockOwnRows)
          (MkNonEmpty (MkBaseAttribute (nm "id") int8Ty WritingCaller)
            [ MkBaseAttribute (nm "acc1") natTy (WritingAccumulated zeroVal)
            , MkBaseAttribute (nm "acc2") natTy (WritingAccumulated zeroVal) ]))
      m1 = MkRelation (nm "Member1")
        (DefinitionBase (MkNonEmpty (nm "id") [nm "m1"]) (WriteInsertOnly ClockOwnRows)
          (MkNonEmpty (MkBaseAttribute (nm "id") int8Ty WritingCaller)
            [ MkBaseAttribute (nm "m1") int8Ty WritingCaller ]))
      m2 = MkRelation (nm "Member2")
        (DefinitionBase (MkNonEmpty (nm "id") [nm "m2"]) (WriteMutable (nm "OwnerLock"))
          (MkNonEmpty (MkBaseAttribute (nm "id") int8Ty WritingCaller)
            [ MkBaseAttribute (nm "m2") int8Ty WritingCaller ]))
      marker = MkRelation (nm "Marker")
        (DefinitionBase (MkNonEmpty (nm "id") []) (WriteInsertOnly ClockOwnRows)
          (MkNonEmpty (MkBaseAttribute (nm "id") int8Ty WritingCaller) []))
      readsAcc1Key = MkRelation (nm "ReadsAcc1Key")
        (DefinitionDerived (DerivedKeyDeclared (MkNonEmpty (nm "id") []))
          (MkNonEmpty (MkAttribute (nm "id") int8Ty) [MkAttribute (nm "tag") int4Ty])
          (RelRules (MkNonEmpty
            (MkRule [MkAtom (SourceRelation (nm "Owner")) []]
              [ExprCompare CompareGe (attrAt 0 "acc1") (litInt 1)]
              (MkNonEmpty (MkProjected (nm "id") (HeadTerm (attrAt 0 "id")))
                [MkProjected (nm "tag") (HeadTerm (litInt 1))]))
            [ MkRule [MkAtom (SourceRelation (nm "Marker")) []] []
                (MkNonEmpty (MkProjected (nm "id") (HeadTerm (attrAt 0 "id")))
                  [MkProjected (nm "tag") (HeadTerm (litInt 2))]) ])) [])
      constrs =
        [ MkConstraint (nm "Fam1") Hidden
            (RuleCounted (sideOf "Member1" (MkNonEmpty "id" [])) (MkSlots (nm "Owner") (nm "acc1")))
        , MkConstraint (nm "Fam2") Hidden
            (RuleCounted (sideOf "Member2" (MkNonEmpty "id" [])) (MkSlots (nm "Owner") (nm "acc2"))) ]
      writes =
        [ simpleWrite "addOwner" ChangeInsert "Owner" (MkNonEmpty ("id", int8Ty) [])
        , simpleWrite "addM2" ChangeInsert "Member2" (MkNonEmpty ("id", int8Ty) [("m2", int8Ty)])
        , simpleWrite "removeM2" ChangeDelete "Member2" (MkNonEmpty ("id", int8Ty) [("m2", int8Ty)])
        , simpleWrite "addMarker" ChangeInsert "Marker" (MkNonEmpty ("id", int8Ty) []) ]
  in mkSchemaWith "MultiAcc" [owner, m1, m2, marker, readsAcc1Key] constrs [grp] ["Owner", "Member2", "Marker"] writes

-- 3. Positive control: owner-probes shape where derived tuple constraint DOES read `Bag.total` -> must keep 1 probe.
covering
bagControlDesc : SemanticDesc
bagControlDesc =
  let bag = MkRelation (nm "Bag")
        (DefinitionBase (MkNonEmpty (nm "bag") []) (WriteInsertOnly ClockOwnRows)
          (MkNonEmpty (MkBaseAttribute (nm "bag") int8Ty WritingCaller)
            [ MkBaseAttribute (nm "n") natTy (WritingAccumulated zeroVal)
            , MkBaseAttribute (nm "total") int4Ty (WritingAccumulated zeroVal) ]))
      line = MkRelation (nm "Line")
        (DefinitionBase (MkNonEmpty (nm "bag") [nm "at"]) (WriteInsertOnly ClockOwnRows)
          (MkNonEmpty (MkBaseAttribute (nm "bag") int8Ty WritingCaller)
            [ MkBaseAttribute (nm "at") natTy WritingCaller
            , MkBaseAttribute (nm "w") int4Ty WritingCaller ]))
      cap = MkRelation (nm "Capacity")
        (DefinitionBase (MkNonEmpty (nm "bag") []) (WriteInsertOnly ClockOwnRows)
          (MkNonEmpty (MkBaseAttribute (nm "bag") int8Ty WritingCaller)
            [ MkBaseAttribute (nm "maximum") int4Ty WritingCaller ]))
      load = MkRelation (nm "Load")
        (DefinitionDerived DerivedKeyInferred
          (MkNonEmpty (MkAttribute (nm "bag") int8Ty) [MkAttribute (nm "total") int4Ty, MkAttribute (nm "maximum") int4Ty])
          (RelRules (MkNonEmpty
            (MkRule
              [ MkAtom (SourceRelation (nm "Bag")) []
              , MkAtom (SourceRelation (nm "Capacity")) [MkBinding (nm "bag") (attrAt 0 "bag")] ] []
              (MkNonEmpty (MkProjected (nm "bag") (HeadTerm (attrAt 0 "bag")))
                [ MkProjected (nm "total") (HeadTerm (attrAt 0 "total"))
                , MkProjected (nm "maximum") (HeadTerm (attrAt 1 "maximum")) ])) [])) [])
      constrs =
        [ MkConstraint (nm "lines") Hidden
            (RuleSequence (sideOf "Line" (MkNonEmpty "bag" ["at"])) (MkSlots (nm "Bag") (nm "n")) SequenceCaller)
        , MkConstraint (nm "lineTotal") Hidden
            (RuleFold (nm "lines") MonoidSum
                      (sideOf "Line" (MkNonEmpty "bag" ["w"]))
                      (sideOf "Bag" (MkNonEmpty "bag" ["total"])))
        , MkConstraint (nm "WithinCapacity") Hidden
            (RuleTuple (nm "Load") (ExprCompare CompareLe (ExprField (nm "total")) (ExprField (nm "maximum")))) ]
      writes =
        [ simpleWrite "openBag" ChangeInsert "Bag" (MkNonEmpty ("bag", int8Ty) [])
        , simpleWrite "setCap" ChangeInsert "Capacity" (MkNonEmpty ("bag", int8Ty) [("maximum", int4Ty)])
        , simpleWrite "appendLines" ChangeInsert "Line" (MkNonEmpty ("bag", int8Ty) [("at", natTy), ("w", int4Ty)]) ]
  in mkSchemaWith "BagCtrl" [bag, line, cap, load] constrs [] ["Bag", "Line", "Capacity"] writes

-- 4. Negative: derived key directly reading advanced accumulator (`Owner.n`) -> ProbeDerivedGainsOtherwise
covering
negDirectKeyDesc : SemanticDesc
negDirectKeyDesc =
  let owner = MkRelation (nm "Owner")
        (DefinitionBase (MkNonEmpty (nm "id") []) (WriteInsertOnly ClockOwnRows)
          (MkNonEmpty (MkBaseAttribute (nm "id") int8Ty WritingCaller)
            [ MkBaseAttribute (nm "n") natTy (WritingAccumulated zeroVal) ]))
      member = MkRelation (nm "Member")
        (DefinitionBase (MkNonEmpty (nm "id") [nm "at"]) (WriteInsertOnly ClockOwnRows)
          (MkNonEmpty (MkBaseAttribute (nm "id") int8Ty WritingCaller)
            [ MkBaseAttribute (nm "at") natTy WritingCaller ]))
      marker = MkRelation (nm "Marker")
        (DefinitionBase (MkNonEmpty (nm "id") []) (WriteInsertOnly ClockOwnRows)
          (MkNonEmpty (MkBaseAttribute (nm "id") int8Ty WritingCaller) []))
      keyView = MkRelation (nm "OwnerKeyView")
        (DefinitionDerived (DerivedKeyDeclared (MkNonEmpty (nm "id") []))
          (MkNonEmpty (MkAttribute (nm "id") int8Ty) [MkAttribute (nm "tag") int4Ty])
          (RelRules (MkNonEmpty
            (MkRule [MkAtom (SourceRelation (nm "Owner")) []]
              [ExprCompare CompareGe (attrAt 0 "n") (litInt 1)]
              (MkNonEmpty (MkProjected (nm "id") (HeadTerm (attrAt 0 "id")))
                [MkProjected (nm "tag") (HeadTerm (litInt 1))]))
            [ MkRule [MkAtom (SourceRelation (nm "Marker")) []] []
                (MkNonEmpty (MkProjected (nm "id") (HeadTerm (attrAt 0 "id")))
                  [MkProjected (nm "tag") (HeadTerm (litInt 2))]) ])) [])
      constrs =
        [ MkConstraint (nm "members") Hidden
            (RuleSequence (sideOf "Member" (MkNonEmpty "id" ["at"])) (MkSlots (nm "Owner") (nm "n")) SequenceCaller) ]
      writes =
        [ simpleWrite "addOwner" ChangeInsert "Owner" (MkNonEmpty ("id", int8Ty) [])
        , simpleWrite "addMarker" ChangeInsert "Marker" (MkNonEmpty ("id", int8Ty) [])
        , simpleWrite "addMember" ChangeInsert "Member" (MkNonEmpty ("id", int8Ty) [("at", natTy)]) ]
  in mkSchemaWith "NegDirectKey" [owner, member, marker, keyView] constrs [] ["Owner", "Member", "Marker"] writes

-- 5. Negative: derived key reading advanced accumulator TRANSITIVELY through `InnerView` -> ProbeDerivedGainsOtherwise
covering
negTransitiveKeyDesc : SemanticDesc
negTransitiveKeyDesc =
  let owner = MkRelation (nm "Owner")
        (DefinitionBase (MkNonEmpty (nm "id") []) (WriteInsertOnly ClockOwnRows)
          (MkNonEmpty (MkBaseAttribute (nm "id") int8Ty WritingCaller)
            [ MkBaseAttribute (nm "n") natTy (WritingAccumulated zeroVal) ]))
      member = MkRelation (nm "Member")
        (DefinitionBase (MkNonEmpty (nm "id") [nm "at"]) (WriteInsertOnly ClockOwnRows)
          (MkNonEmpty (MkBaseAttribute (nm "id") int8Ty WritingCaller)
            [ MkBaseAttribute (nm "at") natTy WritingCaller ]))
      marker = MkRelation (nm "Marker")
        (DefinitionBase (MkNonEmpty (nm "id") []) (WriteInsertOnly ClockOwnRows)
          (MkNonEmpty (MkBaseAttribute (nm "id") int8Ty WritingCaller) []))
      innerView = MkRelation (nm "InnerView")
        (DefinitionDerived (DerivedKeyDeclared (MkNonEmpty (nm "id") []))
          (MkNonEmpty (MkAttribute (nm "id") int8Ty) [MkAttribute (nm "n") natTy])
          (RelRules (MkNonEmpty
            (MkRule [MkAtom (SourceRelation (nm "Owner")) []] []
              (MkNonEmpty (MkProjected (nm "id") (HeadTerm (attrAt 0 "id")))
                [MkProjected (nm "n") (HeadTerm (attrAt 0 "n"))])) [])) [])
      outerKeyView = MkRelation (nm "OuterKeyView")
        (DefinitionDerived (DerivedKeyDeclared (MkNonEmpty (nm "id") []))
          (MkNonEmpty (MkAttribute (nm "id") int8Ty) [MkAttribute (nm "tag") int4Ty])
          (RelRules (MkNonEmpty
            (MkRule [MkAtom (SourceRelation (nm "InnerView")) []]
              [ExprCompare CompareGe (attrAt 0 "n") (litInt 1)]
              (MkNonEmpty (MkProjected (nm "id") (HeadTerm (attrAt 0 "id")))
                [MkProjected (nm "tag") (HeadTerm (litInt 1))]))
            [ MkRule [MkAtom (SourceRelation (nm "Marker")) []] []
                (MkNonEmpty (MkProjected (nm "id") (HeadTerm (attrAt 0 "id")))
                  [MkProjected (nm "tag") (HeadTerm (litInt 2))]) ])) [])
      constrs =
        [ MkConstraint (nm "members") Hidden
            (RuleSequence (sideOf "Member" (MkNonEmpty "id" ["at"])) (MkSlots (nm "Owner") (nm "n")) SequenceCaller) ]
      writes =
        [ simpleWrite "addOwner" ChangeInsert "Owner" (MkNonEmpty ("id", int8Ty) [])
        , simpleWrite "addMarker" ChangeInsert "Marker" (MkNonEmpty ("id", int8Ty) [])
        , simpleWrite "addMember" ChangeInsert "Member" (MkNonEmpty ("id", int8Ty) [("at", natTy)]) ]
  in mkSchemaWith "NegTransKey" [owner, member, marker, innerView, outerKeyView] constrs [] ["Owner", "Member", "Marker"] writes

-- 6. Negative: derived key reading a COMPUTED column derived from the advanced accumulator -> ProbeDerivedGainsOtherwise
covering
negComputedKeyDesc : SemanticDesc
negComputedKeyDesc =
  let owner = MkRelation (nm "Owner")
        (DefinitionBase (MkNonEmpty (nm "id") []) (WriteInsertOnly ClockOwnRows)
          (MkNonEmpty (MkBaseAttribute (nm "id") int8Ty WritingCaller)
            [ MkBaseAttribute (nm "n") natTy (WritingAccumulated zeroVal)
            , MkBaseAttribute (nm "isActive") boolTy
                (WritingComputed (ExprCompare CompareGe (ExprRow (nm "n")) (litInt 1))) ]))
      member = MkRelation (nm "Member")
        (DefinitionBase (MkNonEmpty (nm "id") [nm "at"]) (WriteInsertOnly ClockOwnRows)
          (MkNonEmpty (MkBaseAttribute (nm "id") int8Ty WritingCaller)
            [ MkBaseAttribute (nm "at") natTy WritingCaller ]))
      marker = MkRelation (nm "Marker")
        (DefinitionBase (MkNonEmpty (nm "id") []) (WriteInsertOnly ClockOwnRows)
          (MkNonEmpty (MkBaseAttribute (nm "id") int8Ty WritingCaller) []))
      compKeyView = MkRelation (nm "CompKeyView")
        (DefinitionDerived (DerivedKeyDeclared (MkNonEmpty (nm "id") []))
          (MkNonEmpty (MkAttribute (nm "id") int8Ty) [MkAttribute (nm "tag") int4Ty])
          (RelRules (MkNonEmpty
            (MkRule [MkAtom (SourceRelation (nm "Owner")) []]
              [ExprCompare CompareEq (attrAt 0 "isActive") (ExprLiteral (ValueBoolean True))]
              (MkNonEmpty (MkProjected (nm "id") (HeadTerm (attrAt 0 "id")))
                [MkProjected (nm "tag") (HeadTerm (litInt 1))]))
            [ MkRule [MkAtom (SourceRelation (nm "Marker")) []] []
                (MkNonEmpty (MkProjected (nm "id") (HeadTerm (attrAt 0 "id")))
                  [MkProjected (nm "tag") (HeadTerm (litInt 2))]) ])) [])
      constrs =
        [ MkConstraint (nm "members") Hidden
            (RuleSequence (sideOf "Member" (MkNonEmpty "id" ["at"])) (MkSlots (nm "Owner") (nm "n")) SequenceCaller) ]
      writes =
        [ simpleWrite "addOwner" ChangeInsert "Owner" (MkNonEmpty ("id", int8Ty) [])
        , simpleWrite "addMarker" ChangeInsert "Marker" (MkNonEmpty ("id", int8Ty) [])
        , simpleWrite "addMember" ChangeInsert "Member" (MkNonEmpty ("id", int8Ty) [("at", natTy)]) ]
  in mkSchemaWith "NegCompKey" [owner, member, marker, compKeyView] constrs [] ["Owner", "Member", "Marker"] writes

-- 7. Negative: DeleteOp on counted member when a derived tuple constraint reads the advanced accumulator -> ProbeDerivedGainsOtherwise
covering
negDeleteAccDesc : SemanticDesc
negDeleteAccDesc =
  let grp = MkLockGroup (nm "OwnerLock") (MkNonEmpty (MkAttribute (nm "id") int8Ty) []) FirstInsertAny LockingKeyed RetentionKept
      owner = MkRelation (nm "Owner")
        (DefinitionBase (MkNonEmpty (nm "id") []) (WriteInsertOnly ClockOwnRows)
          (MkNonEmpty (MkBaseAttribute (nm "id") int8Ty WritingCaller)
            [ MkBaseAttribute (nm "n") natTy (WritingAccumulated zeroVal) ]))
      member = MkRelation (nm "Member")
        (DefinitionBase (MkNonEmpty (nm "id") [nm "mid"]) (WriteMutable (nm "OwnerLock"))
          (MkNonEmpty (MkBaseAttribute (nm "id") int8Ty WritingCaller)
            [ MkBaseAttribute (nm "mid") int8Ty WritingCaller ]))
      ownerView = MkRelation (nm "OwnerView")
        (DefinitionDerived (DerivedKeyDeclared (MkNonEmpty (nm "id") []))
          (MkNonEmpty (MkAttribute (nm "id") int8Ty) [MkAttribute (nm "n") natTy])
          (RelRules (MkNonEmpty
            (MkRule [MkAtom (SourceRelation (nm "Owner")) []] []
              (MkNonEmpty (MkProjected (nm "id") (HeadTerm (attrAt 0 "id")))
                [MkProjected (nm "n") (HeadTerm (attrAt 0 "n"))])) [])) [])
      constrs =
        [ MkConstraint (nm "members") Hidden
            (RuleCounted (sideOf "Member" (MkNonEmpty "id" [])) (MkSlots (nm "Owner") (nm "n")))
        , MkConstraint (nm "OwnerHasOne") Hidden
            (RuleTuple (nm "OwnerView") (ExprCompare CompareGe (ExprField (nm "n")) (litInt 1))) ]
      writes =
        [ simpleWrite "addOwner" ChangeInsert "Owner" (MkNonEmpty ("id", int8Ty) [])
        , simpleWrite "addMember" ChangeInsert "Member" (MkNonEmpty ("id", int8Ty) [("mid", int8Ty)])
        , simpleWrite "removeMember" ChangeDelete "Member" (MkNonEmpty ("id", int8Ty) [("mid", int8Ty)]) ]
  in mkSchemaWith "NegDelAcc" [owner, member, ownerView] constrs [grp] ["Owner", "Member"] writes

-- 8. Negative: GroupBy COUNT(*) over SetHead derived relation projecting (grp, n) -> distinctness depends on `n` -> ProbeDerivedGainsOtherwise
covering
negSetDistinctCountDesc : SemanticDesc
negSetDistinctCountDesc =
  let owner = MkRelation (nm "Owner")
        (DefinitionBase (MkNonEmpty (nm "id") []) (WriteInsertOnly ClockOwnRows)
          (MkNonEmpty (MkBaseAttribute (nm "id") int8Ty WritingCaller)
            [ MkBaseAttribute (nm "grp") int8Ty WritingCaller
            , MkBaseAttribute (nm "n") natTy (WritingAccumulated zeroVal) ]))
      member = MkRelation (nm "Member")
        (DefinitionBase (MkNonEmpty (nm "id") [nm "at"]) (WriteInsertOnly ClockOwnRows)
          (MkNonEmpty (MkBaseAttribute (nm "id") int8Ty WritingCaller)
            [ MkBaseAttribute (nm "at") natTy WritingCaller ]))
      distinctPairs = MkRelation (nm "DistinctPairs")
        (DefinitionDerived DerivedKeyInferred
          (MkNonEmpty (MkAttribute (nm "grp") int8Ty) [MkAttribute (nm "n") natTy])
          (RelRules (MkNonEmpty
            (MkRule [MkAtom (SourceRelation (nm "Owner")) []] []
              (MkNonEmpty (MkProjected (nm "grp") (HeadTerm (attrAt 0 "grp")))
                [MkProjected (nm "n") (HeadTerm (attrAt 0 "n"))])) [])) [])
      groupCount = MkRelation (nm "GroupCount")
        (DefinitionDerived (DerivedKeyDeclared (MkNonEmpty (nm "grp") []))
          (MkNonEmpty (MkAttribute (nm "grp") int8Ty) [MkAttribute (nm "cnt") natTy])
          (RelRules (MkNonEmpty
            (MkRule [MkAtom (SourceRelation (nm "DistinctPairs")) []] []
              (MkNonEmpty (MkProjected (nm "grp") (HeadTerm (attrAt 0 "grp")))
                [MkProjected (nm "cnt") HeadCountNatural])) [])) [])
      constrs =
        [ MkConstraint (nm "members") Hidden
            (RuleSequence (sideOf "Member" (MkNonEmpty "id" ["at"])) (MkSlots (nm "Owner") (nm "n")) SequenceCaller)
        , MkConstraint (nm "AtMostFive") Hidden
            (RuleTuple (nm "GroupCount") (ExprCompare CompareLe (ExprField (nm "cnt")) (litInt 5))) ]
      writes =
        [ simpleWrite "addOwner" ChangeInsert "Owner" (MkNonEmpty ("id", int8Ty) [("grp", int8Ty)])
        , simpleWrite "addMember" ChangeInsert "Member" (MkNonEmpty ("id", int8Ty) [("at", natTy)]) ]
  in mkSchemaWith "NegSetCount" [owner, member, distinctPairs, groupCount] constrs [] ["Owner", "Member"] writes

-- 9. Negative: set-wise inclusion over derived parent reading advanced accumulator -> ProbeDerivedRowsOtherwise
covering
negInclusionParentAccDesc : SemanticDesc
negInclusionParentAccDesc =
  let owner = MkRelation (nm "Owner")
        (DefinitionBase (MkNonEmpty (nm "id") []) (WriteInsertOnly ClockOwnRows)
          (MkNonEmpty (MkBaseAttribute (nm "id") int8Ty WritingCaller)
            [ MkBaseAttribute (nm "n") natTy (WritingAccumulated zeroVal) ]))
      member = MkRelation (nm "Member")
        (DefinitionBase (MkNonEmpty (nm "id") [nm "at"]) (WriteInsertOnly ClockOwnRows)
          (MkNonEmpty (MkBaseAttribute (nm "id") int8Ty WritingCaller)
            [ MkBaseAttribute (nm "at") natTy WritingCaller ]))
      child = MkRelation (nm "Child")
        (DefinitionBase (MkNonEmpty (nm "id") []) (WriteInsertOnly ClockOwnRows)
          (MkNonEmpty (MkBaseAttribute (nm "id") int8Ty WritingCaller) []))
      smallOwner = MkRelation (nm "SmallOwner")
        (DefinitionDerived (DerivedKeyDeclared (MkNonEmpty (nm "id") []))
          (MkNonEmpty (MkAttribute (nm "id") int8Ty) [])
          (RelRules (MkNonEmpty
            (MkRule [MkAtom (SourceRelation (nm "Owner")) []]
              [ExprCompare CompareLe (attrAt 0 "n") (litInt 2)]
              (MkNonEmpty (MkProjected (nm "id") (HeadTerm (attrAt 0 "id"))) [])) [])) [])
      constrs =
        [ MkConstraint (nm "members") Hidden
            (RuleSequence (sideOf "Member" (MkNonEmpty "id" ["at"])) (MkSlots (nm "Owner") (nm "n")) SequenceCaller)
        , MkConstraint (nm "ChildInSmallOwner") Hidden
            (RuleInclusion (sideOf "Child" (MkNonEmpty "id" [])) (sideOf "SmallOwner" (MkNonEmpty "id" []))) ]
      writes =
        [ simpleWrite "addOwner" ChangeInsert "Owner" (MkNonEmpty ("id", int8Ty) [])
        , simpleWrite "addChild" ChangeInsert "Child" (MkNonEmpty ("id", int8Ty) [])
        , simpleWrite "addMember" ChangeInsert "Member" (MkNonEmpty ("id", int8Ty) [("at", natTy)]) ]
  in mkSchemaWith "NegIncParent" [owner, member, child, smallOwner] constrs [] ["Owner", "Member", "Child"] writes

checkNoSeqScan : String -> List WriteSummary -> List String
checkNoSeqScan label ws =
  concatMap (\w => concatMap (\p =>
    if isInfixOf "SEQ_SCAN(" p.advice
      then [label ++ "/" ++ w.writeName ++ "/" ++ p.constraint ++ " advises SEQ_SCAN: " ++ p.advice]
      else []) w.probes) ws

checkProbeCount : String -> List WriteSummary -> String -> String -> Nat -> List String
checkProbeCount label ws wn cn want = case filter (\w => w.writeName == wn) ws of
  [w] =>
    let ps = filter (\p => p.constraint == cn) w.probes in
    if length ps == want then []
    else [label ++ "/" ++ wn ++ " has " ++ show (length ps) ++ " probes for " ++ cn ++ ", expected " ++ show want]
  other => [label ++ "/" ++ wn ++ " planned " ++ show (length other) ++ " times, expected 1"]

checkPositive : (0 pg : Pg19Assumed) -> String -> SemanticDesc -> (List WriteSummary -> List String) -> List String
checkPositive pg label d extra = case planWrites pg d of
  Done ws => checkNoSeqScan label ws ++ extra ws
  Refused (MkNonEmpty r rs) => map (\x => label ++ " refused: " ++ renderDoc (refusalMessage x)) (r :: rs)
  Internal ice => [label ++ " internal: " ++ renderDoc (iceDoc ice)]

checkRefusedWith : (0 pg : Pg19Assumed) -> String -> SemanticDesc -> String -> List String
checkRefusedWith pg label d expectedSubstr = case planWrites pg d of
  Done _ => [label ++ " planned unexpectedly, expected refusal containing: " ++ expectedSubstr]
  Refused (MkNonEmpty r rs) =>
    let msgs = map (renderDoc . refusalMessage) (r :: rs)
        hits = filter (isInfixOf expectedSubstr) msgs in
    if length hits == 1 && length msgs == 1 then []
    else [label ++ " expected 1x refusal (" ++ expectedSubstr ++ "), got: " ++ show msgs]
  Internal ice => [label ++ " internal: " ++ renderDoc (iceDoc ice)]

gainsMsg : String
gainsMsg = "planning a probe of the rows a derived relation gains otherwise than by an insert"

rowsMsg : String
rowsMsg = "planning a probe of the rows a write removes from a derived parent otherwise than by an insert under its antijoin"

covering
main : IO ()
main = do
  pg <- assumePg19
  let failures =
        checkPositive pg "ItemGrading" itemGradingDesc (\ws =>
          checkProbeCount "ItemGrading" ws "appendSittingEvent" "ItemGradingState__pkey" 0)
        ++ checkPositive pg "Remediation" remediationDesc (\ws =>
          checkProbeCount "Remediation" ws "addNote" "AlertCapBound" 0
          ++ checkProbeCount "Remediation" ws "removeNote" "AlertCapBound" 0
          ++ checkProbeCount "Remediation" ws "recordAttempt" "AlertCapBound" 1)
        ++ checkPositive pg "MultiAcc" multiAccDisjointDesc (\ws =>
          checkProbeCount "MultiAcc" ws "addM2" "ReadsAcc1Key__pkey" 0
          ++ checkProbeCount "MultiAcc" ws "removeM2" "ReadsAcc1Key__pkey" 0)
        ++ checkPositive pg "BagCtrl" bagControlDesc (\ws =>
          checkProbeCount "BagCtrl" ws "appendLines" "WithinCapacity" 1)
        ++ checkRefusedWith pg "NegDirectKey" negDirectKeyDesc gainsMsg
        ++ checkRefusedWith pg "NegTransKey" negTransitiveKeyDesc gainsMsg
        ++ checkRefusedWith pg "NegCompKey" negComputedKeyDesc gainsMsg
        ++ checkRefusedWith pg "NegDelAcc" negDeleteAccDesc gainsMsg
        ++ checkRefusedWith pg "NegSetCount" negSetDistinctCountDesc gainsMsg
        ++ checkRefusedWith pg "NegIncParent" negInclusionParentAccDesc rowsMsg
  case failures of
    [] => putStrLn "ProbeDerivedColumnsTest: PASS (3 positive column-disjoint/owner-control + 6 fail-closed accumulator-read negatives)"
    fs => do
      putStrLn ("FAIL ProbeDerivedColumnsTest: " ++ show (length fs) ++ " failures")
      traverse_ (\f => putStrLn ("  " ++ f)) fs
      exitFailure
