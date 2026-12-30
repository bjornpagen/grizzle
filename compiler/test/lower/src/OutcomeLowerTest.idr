||| P1 lowering unit and golden tests for L1a additive outcome arms:
||| 1. Pre-state refused/unchanged arms lower to GZ006 (`CONSTRAINT = E'<arm>'`) after gates/locks and before split
|||    reads/changes/maintenance, with position-0 catalogue statements and keyed `Declared DocGroup` locks (zero
|||    whole-relation lock degradation).
||| 2. Committed outcome arms lower to `T[]` OUT columns (Seam 2.4 correction), `'{}'` initializers, first-hit
|||    `o__k := o__k || __r.<col>`, single `o__k := coalesce(o__k, '{}')` epilogue before read-backs and the sole
|||    `RETURN;`, and `ArmedCommit` in `WriteCase`.
||| 3. Check & access refusals: GZ0607 (`OutcomeArmOrder`) across both kinds x both polarities, GZ0604
|||    (`ArmFieldReserved` for `tag` and `row`), GZ0713 (`ClaimsNotHeld` for pre-state and committed arm claims),
|||    GZ0804 (`StatusNotAllowed` for 200 unchanged arms on 201/202/204 and committed arms on 204, admitting 403
|||    refused arms on 201/202/204), and GZ0090 (`WriteOutcome`) on `g.load` programs stating arms.
module OutcomeLowerTest

import Data.List
import Data.List1
import Data.String
import System
import System.File
import Grizzle.PgAxiom
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Name
import Grizzle.PgText
import Grizzle.Json
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Desc.Ast
import Grizzle.Desc.Encode
import Grizzle.Desc.Decode
import Grizzle.Desc.History
import Grizzle.Sql.Ast
import Grizzle.Sql.Advice
import Grizzle.Sql.Print
import Grizzle.Sql.PlPgSql
import Grizzle.Ddl.Object
import Grizzle.Schema.Env
import Grizzle.Check.Schema
import Grizzle.Check.Schema.Derived
import Grizzle.Check.Installation
import Grizzle.Check.Published
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.SummaryGraph
import Grizzle.Analysis.LockId
import Grizzle.Analysis.Robust
import Grizzle.Lower.Locks
import Grizzle.Lower.Program
import Grizzle.Emit.Codecs

%default total

nm : String -> Name
nm s = case mkName s of
  IsName n => n
  EmptyName => MkName "fallback" Refl

okIf : Bool -> String -> Either String ()
okIf True _ = Right ()
okIf False msg = Left msg

failText : Outcome a -> String
failText (Done _) = "Done"
failText (Refused rs) =
  "Refused(" ++ joinBy "; " (map (\r => codeText (refusalCodeNumber r.kind) ++ " " ++ renderDoc (refusalMessage r)) (neToList rs)) ++ ")"
failText (Internal m) = "ICE(" ++ renderDoc (iceDoc m) ++ ")"

expectCode : String -> Outcome a -> Either String ()
expectCode want (Refused rs) =
  if any (\r => codeText (refusalCodeNumber r.kind) == want) (neToList rs)
    then Right ()
    else Left ("expected " ++ want ++ ", got " ++ failText (the (Outcome ()) (Refused rs)))
expectCode want other = Left ("expected Refused(" ++ want ++ "), got " ++ failText other)

mapRootSchema : (SchemaDesc -> SchemaDesc) -> CompileInput -> CompileInput
mapRootSchema f inp =
  let MkNonEmpty s ss = layerList inp.description in
  case restacked (MkNonEmpty (f s) ss) of
    Right d => MkCompileInput d (MkSpanTable [] [] Refl Refl) (MkEmitMap [])
    Left _ => inp

mapFirstWrite : (UpdateProgramDesc -> UpdateProgramDesc) -> CompileInput -> CompileInput
mapFirstWrite f = mapRootSchema (\s => case s.updatePrograms of
  [] => s
  (u :: us) => { updatePrograms := f u :: us } s)

runPipeline : (0 pg : Pg19Assumed) -> AdviceMode -> CompileInput -> Outcome (ci : CheckedInstallation ** LoweredPrograms ci)
runPipeline pg mode inp =
  andThen (checkInstallation pg Fresh authorsOnly inp) (\ci => mapOutcome (\lp => (ci ** lp)) (lower BootstrapSuperuser mode ci noBundleImports))

ddlOf : {ci : CheckedInstallation} -> LoweredPrograms ci -> String
ddlOf lp = unlines (installationDdl (loweredObjects lp))

------------------------------------------------------------------------------------------------------------------------
-- 1. Catalogue position-0 statement & keyed lock verification (zero WholeRelation degradation)

checkPreStateLocksAndCat : (0 pg : Pg19Assumed) -> CompileInput -> Either String (String, String)
checkPreStateLocksAndCat pg inp = case runPipeline pg AdviceOff inp of
  Done (_ ** lpOff) => case runPipeline pg AdviceOn inp of
    Done (_ ** lpOn) =>
      let cat = loweredCatalogue lpOff
          rp = loweredRobust lpOff
          holdings = planHoldings rp.plan
          progs = zip [0 .. length cat.programs] cat.programs
          findProg : String -> Maybe (Nat, ProgramFacts)
          findProg name = case findFirst (\(_, pf) => pf.path.declName.name.userNameText == name) progs of
            Found pair => Just pair
            Missing => Nothing
          checkPos0 : Maybe (Nat, ProgramFacts) -> Either String ()
          checkPos0 Nothing = Left "missing approve in catalogue"
          checkPos0 (Just (_, pf)) = case pf.body of
            WriteBody (MkNonEmpty st0 _) _ =>
              let accs = neToList st0.statements.neHead.accesses
                  noneWrite = all (\a => not (opWrites a.op)) accs
                  allKeyedDoc = all (\a => any (\b => case b.bindGroup of { Declared q => q.name.userNameText == "DocGroup"; _ => False }) a.binds) accs in
              do okIf (isNil st0.splitReads) "pre-state stratum 0 must have no leading split reads"
                 okIf noneWrite "position-0 pre-state statement must be read-only"
                 okIf (length accs == 3) ("expected 3 pre-state relation accesses (Owner, Blocker, Approval), got " ++ show (length accs))
                 okIf allKeyedDoc "every pre-state access must carry a Declared DocGroup GroupBinding"
            SnapshotRead _ => Left "approve lowered as SnapshotRead"
          checkNoWhole : String -> Maybe (Nat, ProgramFacts) -> Either String ()
          checkNoWhole label Nothing = Left ("missing program in catalogue: " ++ label)
          checkNoWhole label (Just (idx, _)) =
            let held = holdingsOf holdings idx
                hasWhole = any (\h => case h.target of { RelationLock _ => True; GroupAt _ _ => False }) held
                hasDocKey = any (\h => case h.target of { GroupAt (Declared q) _ => q.name.userNameText == "DocGroup"; _ => False }) held in
            do okIf (not hasWhole) (label ++ ": degraded to WholeRelation lock!")
               okIf hasDocKey (label ++ ": missing keyed Declared DocGroup lock")
      in do checkPos0 (findProg "approve")
            checkNoWhole "approve" (findProg "approve")
            checkNoWhole "removeOwner" (findProg "removeOwner")
            checkNoWhole "noopUnless" (findProg "noopUnless")
            Right (ddlOf lpOff, ddlOf lpOn)
    other => Left ("prestate AdviceOn failed: " ++ failText other)
  other => Left ("prestate AdviceOff failed: " ++ failText other)

------------------------------------------------------------------------------------------------------------------------
-- 2. Armed commit lowering + Seam 2.4 correction checks (T[] columns, initializers, epilogue, WriteCase ArmedCommit)

checkArmedCommit : (0 pg : Pg19Assumed) -> CompileInput -> Either String (String, String)
checkArmedCommit pg inp = case runPipeline pg AdviceOff inp of
  Done (_ ** lpOff) => case runPipeline pg AdviceOn inp of
    Done (_ ** lpOn) =>
      let ddlOff = ddlOf lpOff
          ddlOn = ddlOf lpOn
          specs = loweredPrograms lpOff
          approveSpec = findFirst (\p => p.exportName == "approve") specs in
      do case approveSpec of
           Missing => Left "missing approve ProgramSpec"
           Found sp => case sp.shape of
             WriteCase _ _ _ exps (ArmedCommit arms) _ =>
               do okIf (any (\e => e.origin == FromOutcomeArm && identNameText e.arm == "blocked") exps)
                    "expected FromOutcomeArm blocked in WriteCase expected list"
                  okIf (map (identNameText . (.arm)) (forget arms) == ["completed", "recorded"])
                    "expected ArmedCommit arms [completed, recorded]"
             _ => Left "approve did not lower to WriteCase ArmedCommit"
         okIf (isInfixOf "OUT o__0 xid8, OUT o__1 int2, OUT o__2 \"Armed\".\"Id\"[], OUT o__3 int4[], OUT o__4 bool[], OUT o__5 \"Armed\".\"Id\"[], OUT o__6 \"Armed\".\"Id\"[]" ddlOff)
           ("armed commit OUT header mismatch:\n" ++ ddlOff)
         okIf (isInfixOf "o__2 := ''{}'';" ddlOff && isInfixOf "o__3 := ''{}'';" ddlOff && isInfixOf "o__4 := ''{}'';" ddlOff)
           "armed commit missing empty-array initializers"
         okIf (isInfixOf "o__2 := o__2 || __r.\"note\";" ddlOff && isInfixOf "o__3 := o__3 || __r.\"version\";" ddlOff && isInfixOf "o__4 := o__4 || __r.\"pending\";" ddlOff)
           "armed commit missing single-element array appends"
         okIf (isInfixOf "o__2 := coalesce(o__2, ''{}'');" ddlOff && isInfixOf "o__3 := coalesce(o__3, ''{}'');" ddlOff && isInfixOf "o__4 := coalesce(o__4, ''{}'');" ddlOff)
           "armed commit missing coalesce epilogue"
         okIf (isInfixOf "ERRCODE = ''GZ006'', CONSTRAINT = E''blocked''" ddlOff)
           "armed commit missing pre-state GZ006 raise for blocked"
         Right (ddlOff, ddlOn)
    other => Left ("armed-commit AdviceOn failed: " ++ failText other)
  other => Left ("armed-commit AdviceOff failed: " ++ failText other)

------------------------------------------------------------------------------------------------------------------------
-- 3. Refusal checks: GZ0607, GZ0604 ArmFieldReserved, GZ0713 updateClaims, GZ0804 route status, GZ0090 LoadMode

constBoolBody : String -> RelationExprDesc
constBoolBody col = RelRules (MkNonEmpty (MkRule [] [] (MkNonEmpty (MkProjected (nm col) (HeadTerm (ExprLiteral (ValueBoolean True)))) [])) [])

checkRefusals : (0 pg : Pg19Assumed) -> CompileInput -> CompileInput -> Either String ()
checkRefusals pg preInp armedInp =
  let doneArm = MkOutcomeArm (nm "done") (constBoolBody "ok") ArmCommitted
      -- GZ0607 across all 4 (kind x polarity) combinations
      gz0607Cases : List (String, OutcomeArmKindDesc)
      gz0607Cases =
        [ ("refused/present", ArmRefused WhenPresent RefusalConflict)
        , ("refused/absent", ArmRefused WhenAbsent RefusalForbidden)
        , ("unchanged/present", ArmUnchanged WhenPresent)
        , ("unchanged/absent", ArmUnchanged WhenAbsent) ]
      check0607 : (String, OutcomeArmKindDesc) -> Either String ()
      check0607 (lbl, k) =
        let bad = mapFirstWrite (\u => { outcome := [doneArm, MkOutcomeArm (nm "late") (constBoolBody "x") k] } u) preInp in
        case expectCode "GZ0607" (runPipeline pg AdviceOff bad) of
          Right () => Right ()
          Left m => Left ("GZ0607 (" ++ lbl ++ "): " ++ m)
      -- GZ0604 ArmFieldReserved for "tag" and "row"
      checkReserved : String -> Either String ()
      checkReserved fld =
        let bad = mapFirstWrite (\u => { outcome := [MkOutcomeArm (nm "done") (constBoolBody fld) ArmCommitted] } u) preInp in
        case expectCode "GZ0604" (runPipeline pg AdviceOff bad) of
          Right () => Right ()
          Left m => Left ("GZ0604 ArmFieldReserved (" ++ fld ++ "): " ++ m)
      -- GZ0713 ClaimsNotHeld via updateClaims for pre-state arm and committed arm
      claimDecl = MkClaims (nm "Secret") (MkNonEmpty (MkAttribute (nm "tok") (TypeRefinement (nm "Id"))) []) ClaimsProduct (SourceToken AtPayload)
      claimExpr = ExprClaim (nm "Secret") (nm "tok")
      claimBody = RelRules (MkNonEmpty (MkRule [] [] (MkNonEmpty (MkProjected (nm "ok") (HeadTerm claimExpr)) [])) [])
      withSecretClaim : CompileInput -> CompileInput
      withSecretClaim = mapRootSchema (\s => { claims := claimDecl :: s.claims } s)
      badPreClaim = withSecretClaim (mapFirstWrite (\u => { outcome := [MkOutcomeArm (nm "nope") claimBody (ArmRefused WhenPresent RefusalForbidden)] } u) preInp)
      badCommClaim = withSecretClaim (mapFirstWrite (\u => { outcome := [MkOutcomeArm (nm "done") claimBody ArmCommitted] } u) preInp)
      -- GZ0804 route status checks on pre-state 200 unchanged, 403 refused, and committed arms
      mkRouted : SuccessStatus -> List OutcomeArmDesc -> CompileInput
      mkRouted st arms =
        let r0 = MkRoute CacheNoStore IfMatchNone MethodPut (MkNonEmpty (PathLiteral (nm "do")) []) (nm "approve") [] st
            ep = EndpointHttp (nm "api") (nm "app") (nm "member") (MkNonEmpty r0 []) in
        mapRootSchema (\s => { endpoints := [ep] } s) (mapFirstWrite (\u => { outcome := arms } u) preInp)
      unchArm = [MkOutcomeArm (nm "noop") (constBoolBody "x") (ArmUnchanged WhenPresent)]
      refArm = [MkOutcomeArm (nm "nope") (constBoolBody "x") (ArmRefused WhenPresent RefusalForbidden)]
      commArm = [doneArm]
      -- GZ0090 LoadMode with outcome arms (both pre-state and committed)
      mkLoad : List OutcomeArmDesc -> CompileInput
      mkLoad arms =
        let rowParam = MkParam (nm "rows") (ParamRelation (MkNonEmpty (MkAttribute (nm "docId") (TypeRefinement (nm "Id")))
                                                                       [MkAttribute (nm "actor") (TypeRefinement (nm "Id"))]))
            ch = MkChange ChangeInsert (TargetRelation (nm "Approval")) (MkNonEmpty (MkBranchDesc (TuplesParam (nm "rows")) []) [])
            ld = MkUpdateProgram (nm "loadApproval") ModeLoad [rowParam] (MkNonEmpty (MkStratumDesc [] (MkNonEmpty ch [])) []) [] [] [] arms in
        mapRootSchema (\s =>
          { updatePrograms := [ld]
          , principals := map (\p => { updates := [nm "loadApproval"] } p) s.principals } s) preInp
  in do traverse_ check0607 gz0607Cases
        checkReserved "tag"
        checkReserved "row"
        case expectCode "GZ0713" (runPipeline pg AdviceOff badPreClaim) of
          Right () => Right ()
          Left m => Left ("GZ0713 pre-state claim: " ++ m)
        case expectCode "GZ0713" (runPipeline pg AdviceOff badCommClaim) of
          Right () => Right ()
          Left m => Left ("GZ0713 committed claim: " ++ m)
        case expectCode "GZ0804" (runPipeline pg AdviceOff (mkRouted Status201 unchArm)) of
          Right () => Right ()
          Left m => Left ("GZ0804 201+unchanged: " ++ m)
        case expectCode "GZ0804" (runPipeline pg AdviceOff (mkRouted Status202 unchArm)) of
          Right () => Right ()
          Left m => Left ("GZ0804 202+unchanged: " ++ m)
        case expectCode "GZ0804" (runPipeline pg AdviceOff (mkRouted Status204 unchArm)) of
          Right () => Right ()
          Left m => Left ("GZ0804 204+unchanged: " ++ m)
        case expectCode "GZ0804" (runPipeline pg AdviceOff (mkRouted Status204 commArm)) of
          Right () => Right ()
          Left m => Left ("GZ0804 204+committed: " ++ m)
        case runPipeline pg AdviceOff (mkRouted Status201 refArm) of
          Done _ => Right ()
          other => Left ("201+refused should succeed, got " ++ failText other)
        case runPipeline pg AdviceOff (mkRouted Status202 refArm) of
          Done _ => Right ()
          other => Left ("202+refused should succeed, got " ++ failText other)
        case runPipeline pg AdviceOff (mkRouted Status204 refArm) of
          Done _ => Right ()
          other => Left ("204+refused should succeed, got " ++ failText other)
        case expectCode "GZ0090" (runPipeline pg AdviceOff (mkLoad refArm)) of
          Right () => Right ()
          Left m => Left ("GZ0090 load+prestate: " ++ m)
        case expectCode "GZ0090" (runPipeline pg AdviceOff (mkLoad commArm)) of
          Right () => Right ()
          Left m => Left ("GZ0090 load+committed: " ++ m)
        -- Also verify armed-commit fixture parses and has no refusal
        case runPipeline pg AdviceOff armedInp of
          Done _ => Right ()
          other => Left ("armedInp failed: " ++ failText other)

------------------------------------------------------------------------------------------------------------------------
-- 4. Cardinality through Let (antijoin/semijoin guards) & partial unique key firing (UniqueOverSelected) in armReady

finalPgText : PgText
finalPgText = MkPgText "final" Refl

draftPgText : PgText
draftPgText = MkPgText "draft" Refl

evKindLit : String -> ValueDesc
evKindLit s = ValueTyped (TypeEnum (nm "EventKind") SubsetEvery) s

payloadTagLit : String -> ValueDesc
payloadTagLit s = ValueTyped (TypeEnum (nm "PayloadTag") SubsetEvery) s

extendSittingSchema : CompileInput -> CompileInput
extendSittingSchema preInp =
  let idTy = TypeRefinement (nm "Id")
      evKindTy = TypeEnum (nm "EventKind") SubsetEvery
      payloadTy = TypeSum (nm "EventPayload")
      evKindEnum = MkEnumeration (nm "EventKind") (ValuesUnordered [nm "start", nm "answer", nm "submit", nm "abandon"])
      payloadTagEnum = MkEnumeration (nm "PayloadTag") (ValuesUnordered [nm "open", nm "closed"])
      payloadSum = MkSumType (nm "EventPayload") (nm "PayloadTag")
                     (MkNonEmpty (MkSumArm (nm "open") [] CheckNone)
                                 [MkSumArm (nm "closed") [MkAttribute (nm "note") idTy] CheckNone])
      evTable = MkRelation (nm "SittingEvent")
                  (DefinitionBase (MkNonEmpty (nm "docId") [nm "seq"])
                    (WriteInsertOnly (ClockUnderGroup (nm "DocGroup")))
                    (MkNonEmpty (MkBaseAttribute (nm "docId") idTy WritingCaller)
                      [ MkBaseAttribute (nm "seq") (TypeScalar ScalarInt4) WritingCaller
                      , MkBaseAttribute (nm "kind") evKindTy WritingCaller
                      , MkBaseAttribute (nm "tag") (TypeText [] (BytesAtMost (MkSafeInt 64 Refl))) WritingCaller
                      , MkBaseAttribute (nm "payload") payloadTy WritingCaller ]))
      partialClose = MkConstraint (nm "oneClose") Hidden
                       (RuleKey (MkSide (nm "SittingEvent")
                         (MkNonEmpty (TermAttribute (nm "docId")) [])
                         [ExprIn (ExprField (nm "kind")) (MkNonEmpty (evKindLit "submit") [evKindLit "abandon"])]))
      partialTag = MkConstraint (nm "oneFinalTag") Hidden
                     (RuleKey (MkSide (nm "SittingEvent")
                       (MkNonEmpty (TermAttribute (nm "docId")) [])
                       [ExprCompare CompareEq (ExprField (nm "tag")) (ExprLiteral (ValueText finalPgText))]))
      partialSumTag = MkConstraint (nm "oneClosedPayload") Hidden
                        (RuleKey (MkSide (nm "SittingEvent")
                          (MkNonEmpty (TermAttribute (nm "docId")) [])
                          [ExprCompare CompareEq (ExprSumTag (ExprField (nm "payload"))) (ExprLiteral (payloadTagLit "closed"))]))
      a0 = MkSafeNat 0 Refl
      evAtom = MkAtom (SourceRelation (nm "SittingEvent")) []
      closedHead = MkNonEmpty (MkAttribute (nm "docId") idTy)
                     [ MkAttribute (nm "seq") (TypeScalar ScalarInt4)
                     , MkAttribute (nm "kind") evKindTy ]
      closedProj = MkNonEmpty (MkProjected (nm "docId") (HeadTerm (ExprAttribute a0 (nm "docId"))))
                     [ MkProjected (nm "seq") (HeadTerm (ExprAttribute a0 (nm "seq")))
                     , MkProjected (nm "kind") (HeadTerm (ExprAttribute a0 (nm "kind"))) ]
      closedSitting = MkRelation (nm "ClosedSitting")
                        (DefinitionDerived (DerivedKeyDeclared (MkNonEmpty (nm "docId") [])) closedHead
                          (RelRules (MkNonEmpty
                            (MkRule [evAtom]
                              [ExprIn (ExprAttribute a0 (nm "kind")) (MkNonEmpty (evKindLit "submit") [evKindLit "abandon"])]
                              closedProj) [])) [])
      closedSittingUnion = MkRelation (nm "ClosedSittingUnion")
                             (DefinitionDerived (DerivedKeyDeclared (MkNonEmpty (nm "docId") [])) closedHead
                               (RelRules (MkNonEmpty
                                 (MkRule [evAtom]
                                   [ExprCompare CompareEq (ExprAttribute a0 (nm "kind")) (ExprLiteral (evKindLit "submit"))]
                                   closedProj)
                                 [MkRule [evAtom]
                                   [ExprCompare CompareEq (ExprAttribute a0 (nm "kind")) (ExprLiteral (evKindLit "abandon"))]
                                   closedProj])) [])
   in mapRootSchema (\s =>
        { enumerations := evKindEnum :: payloadTagEnum :: s.enumerations
        , sums := payloadSum :: s.sums
        , relations := evTable :: closedSitting :: closedSittingUnion :: s.relations
        , constraints := partialClose :: partialTag :: partialSumTag :: s.constraints
        , policies := MkPolicy (nm "member") (nm "SittingEvent") PolicyAll :: s.policies
        , principals := map (\p => { reads := nm "SittingEvent" :: nm "ClosedSitting" :: nm "ClosedSittingUnion" :: p.reads } p) s.principals } s) preInp

sittingAtom0 : SafeNat
sittingAtom0 = MkSafeNat 0 Refl

evArm : String -> List ExprDesc -> OutcomeArmDesc
evArm armName sel =
  MkOutcomeArm (nm armName)
    (RelRules (MkNonEmpty
      (MkRule [MkAtom (SourceRelation (nm "SittingEvent")) [MkBinding (nm "docId") (ExprParam (nm "docId"))]]
        sel
        (MkNonEmpty (MkProjected (nm "closeSeq") (HeadTerm (ExprAttribute sittingAtom0 (nm "seq")))) [])) []))
    ArmCommitted

derivedArm : String -> String -> List ExprDesc -> OutcomeArmDesc
derivedArm armName relName sel =
  MkOutcomeArm (nm armName)
    (RelRules (MkNonEmpty
      (MkRule [MkAtom (SourceRelation (nm relName)) [MkBinding (nm "docId") (ExprParam (nm "docId"))]]
        sel
        (MkNonEmpty (MkProjected (nm "closeSeq") (HeadTerm (ExprAttribute sittingAtom0 (nm "seq"))))
                    [MkProjected (nm "closeKind") (HeadTerm (ExprAttribute sittingAtom0 (nm "kind")))])) []))
    ArmCommitted

checkCardinalityAndPartialKeys : (0 pg : Pg19Assumed) -> CompileInput -> Either String ()
checkCardinalityAndPartialKeys pg preInp =
  let extendedBase = extendSittingSchema preInp
      withArms : List OutcomeArmDesc -> CompileInput
      withArms arms = mapFirstWrite (\u => { outcome := arms } u) extendedBase
      fallback = MkOutcomeArm (nm "recorded") (constBoolBody "ok") ArmCommitted
      zeroAtomAnti = MkOutcomeArm (nm "notAllowed")
                       (RelRules (MkNonEmpty
                         (MkRule []
                           [ExprAntijoin (SourceRelation (nm "Owner"))
                             [MkBinding (nm "docId") (ExprParam (nm "docId")), MkBinding (nm "actor") (ExprParam (nm "actor"))]]
                           (MkNonEmpty (MkProjected (nm "deniedActor") (HeadTerm (ExprParam (nm "actor")))) [])) []))
                       ArmCommitted
      keyedAnti = MkOutcomeArm (nm "outsideWindow")
                    (RelRules (MkNonEmpty
                      (MkRule [MkAtom (SourceRelation (nm "Owner"))
                                [MkBinding (nm "docId") (ExprParam (nm "docId")), MkBinding (nm "actor") (ExprParam (nm "actor"))]]
                        [ExprAntijoin (SourceRelation (nm "Blocker")) [MkBinding (nm "docId") (ExprAttribute sittingAtom0 (nm "docId"))]]
                        (MkNonEmpty (MkProjected (nm "ownerActor") (HeadTerm (ExprAttribute sittingAtom0 (nm "actor")))) [])) []))
                    ArmCommitted
      keyedSemi = MkOutcomeArm (nm "inWindow")
                    (RelRules (MkNonEmpty
                      (MkRule [MkAtom (SourceRelation (nm "Owner"))
                                [MkBinding (nm "docId") (ExprParam (nm "docId")), MkBinding (nm "actor") (ExprParam (nm "actor"))]]
                        [ExprSemijoin (SourceRelation (nm "Blocker")) [MkBinding (nm "docId") (ExprAttribute sittingAtom0 (nm "docId"))]]
                        (MkNonEmpty (MkProjected (nm "ownerActor") (HeadTerm (ExprAttribute sittingAtom0 (nm "actor")))) [])) []))
                    ArmCommitted
      preAnti = MkOutcomeArm (nm "ipNotAllowed")
                  (RelRules (MkNonEmpty
                    (MkRule []
                      [ExprAntijoin (SourceRelation (nm "Owner"))
                        [MkBinding (nm "docId") (ExprParam (nm "docId")), MkBinding (nm "actor") (ExprParam (nm "actor"))]]
                      (MkNonEmpty (MkProjected (nm "ok") (HeadTerm (ExprLiteral (ValueBoolean True)))) [])) []))
                  (ArmRefused WhenPresent RefusalForbidden)
      preSemi = MkOutcomeArm (nm "alreadyBlocked")
                  (RelRules (MkNonEmpty
                    (MkRule [MkAtom (SourceRelation (nm "Owner"))
                              [MkBinding (nm "docId") (ExprParam (nm "docId")), MkBinding (nm "actor") (ExprParam (nm "actor"))]]
                      [ExprSemijoin (SourceRelation (nm "Blocker")) [MkBinding (nm "docId") (ExprAttribute sittingAtom0 (nm "docId"))]]
                      (MkNonEmpty (MkProjected (nm "ok") (HeadTerm (ExprLiteral (ValueBoolean True)))) [])) []))
                  (ArmUnchanged WhenPresent)
      unfixedAnti = MkOutcomeArm (nm "badAnti")
                      (RelRules (MkNonEmpty
                        (MkRule [MkAtom (SourceRelation (nm "Owner")) [MkBinding (nm "docId") (ExprParam (nm "docId"))]]
                          [ExprAntijoin (SourceRelation (nm "Blocker")) [MkBinding (nm "docId") (ExprAttribute sittingAtom0 (nm "docId"))]]
                          (MkNonEmpty (MkProjected (nm "ownerActor") (HeadTerm (ExprAttribute sittingAtom0 (nm "actor")))) [])) []))
                      ArmCommitted
      armClosedDerived = derivedArm "closed" "ClosedSitting" []
      armClosedUnion = derivedArm "closedUnion" "ClosedSittingUnion" []
      armSubsetSubmit = evArm "submitted" [ExprCompare CompareEq (ExprAttribute sittingAtom0 (nm "kind")) (ExprLiteral (evKindLit "submit"))]
      armTagEq = evArm "finalTagged" [ExprCompare CompareEq (ExprAttribute sittingAtom0 (nm "tag")) (ExprLiteral (ValueText finalPgText))]
      armSumTagEq = evArm "payloadClosed" [ExprCompare CompareEq (ExprSumTag (ExprAttribute sittingAtom0 (nm "payload"))) (ExprLiteral (payloadTagLit "closed"))]
      armClosedAnti = derivedArm "closedUnblocked" "ClosedSitting"
                        [ExprAntijoin (SourceRelation (nm "Blocker")) [MkBinding (nm "docId") (ExprAttribute sittingAtom0 (nm "docId"))]]
      armNonImpliedStart = evArm "badStart" [ExprCompare CompareEq (ExprAttribute sittingAtom0 (nm "kind")) (ExprLiteral (evKindLit "start"))]
      armNonSubsetIn = evArm "badSubset" [ExprIn (ExprAttribute sittingAtom0 (nm "kind")) (MkNonEmpty (evKindLit "submit") [evKindLit "start"])]
      armWrongTag = evArm "badTag" [ExprCompare CompareEq (ExprAttribute sittingAtom0 (nm "tag")) (ExprLiteral (ValueText draftPgText))]
      armUnfiltered = evArm "badAll" []
      armOverlapUnion = MkOutcomeArm (nm "badUnion")
                          (RelRules (MkNonEmpty
                            (MkRule [MkAtom (SourceRelation (nm "SittingEvent")) [MkBinding (nm "docId") (ExprParam (nm "docId"))]]
                              [ExprIn (ExprAttribute sittingAtom0 (nm "kind")) (MkNonEmpty (evKindLit "submit") [evKindLit "abandon"])]
                              (MkNonEmpty (MkProjected (nm "closeSeq") (HeadTerm (ExprAttribute sittingAtom0 (nm "seq")))) []))
                            [MkRule [MkAtom (SourceRelation (nm "SittingEvent")) [MkBinding (nm "docId") (ExprParam (nm "docId"))]]
                              [ExprCompare CompareEq (ExprAttribute sittingAtom0 (nm "kind")) (ExprLiteral (evKindLit "abandon"))]
                              (MkNonEmpty (MkProjected (nm "closeSeq") (HeadTerm (ExprAttribute sittingAtom0 (nm "seq")))) [])]))
                          ArmCommitted
      expectPass : String -> List OutcomeArmDesc -> Either String ()
      expectPass lbl arms = case runPipeline pg AdviceOff (withArms arms) of
        Done _ => Right ()
        other => Left (lbl ++ " should pass, got " ++ failText other)
      expect0604 : String -> List OutcomeArmDesc -> Either String ()
      expect0604 lbl arms = case expectCode "GZ0604" (runPipeline pg AdviceOff (withArms arms)) of
        Right () => Right ()
        Left m => Left (lbl ++ ": " ++ m)
      checkClosedKeyedByBody : Either String ()
      checkClosedKeyedByBody = case checkInstallation pg Fresh authorsOnly (withArms [armClosedDerived, fallback]) of
        Done ci =>
          let s = installationSchema ci in
          case findFirst (\d => (declName (envOf s) d).name.userNameText == "ClosedSitting") (declarations (envOf s) KRelation) of
            Found d => case definition s d of
              DerivedBody dr => case dr.key of
                KeyedByBody _ _ => Right ()
                KeyedByProbe _ => Left "ClosedSitting fell back to KeyedByProbe instead of KeyedByBody"
                KeyedByHeading => Left "ClosedSitting unexpectedly KeyedByHeading"
              _ => Left "ClosedSitting is not DerivedBody"
            Missing => Left "ClosedSitting missing from schema"
        other => Left ("ClosedSitting schema check failed: " ++ failText other)
  in do checkClosedKeyedByBody
        expectPass "a1 0-atom antijoin committed arm" [zeroAtomAnti, fallback]
        expectPass "a2 keyed base + antijoin committed arm" [keyedAnti, fallback]
        expectPass "a3 keyed base + semijoin committed arm" [keyedSemi, fallback]
        expectPass "a4 pre-state antijoin + semijoin arms" [preAnti, preSemi, fallback]
        expect0604 "a5 unfixed base + antijoin committed arm" [unfixedAnti, fallback]
        expectPass "b1 ClosedSitting (1-rule IN) committed arm" [armClosedDerived, fallback]
        expectPass "b2 ClosedSittingUnion (2-arm disjoint union) committed arm" [armClosedUnion, fallback]
        expectPass "b3 SittingEvent strict subset kind='submit' committed arm" [armSubsetSubmit, fallback]
        expectPass "b4 SittingEvent tag='final' committed arm" [armTagEq, fallback]
        expectPass "b5 SittingEvent sumTag(payload)='closed' committed arm" [armSumTagEq, fallback]
        expectPass "b6 ClosedSitting + antijoin combined committed arm" [armClosedAnti, fallback]
        expect0604 "b7 SittingEvent kind='start' (outside partial key)" [armNonImpliedStart, fallback]
        expect0604 "b8 SittingEvent kind IN ('submit','start') (not subset)" [armNonSubsetIn, fallback]
        expect0604 "b9 SittingEvent tag='draft' (wrong literal)" [armWrongTag, fallback]
        expect0604 "b10 SittingEvent unfiltered (no partial key predicate)" [armUnfiltered, fallback]
        expect0604 "b11 overlapping 2-arm union (not disjoint)" [armOverlapUnion, fallback]

covering
readFixture : String -> IO CompileInput
readFixture path = do
  Right text <- readFile path
    | Left e => do putStrLn ("FAIL read " ++ path ++ ": " ++ show e); exitWith (ExitFailure 1)
  case decodeInputBytes (bytesFromUtf8 (trim text)) of
    Decoded i => pure i
    NotDecoded u => do putStrLn ("FAIL decode " ++ path ++ ": " ++ u.message); exitWith (ExitFailure 1)

covering
checkOrWriteGolden : Bool -> String -> String -> IO Bool
checkOrWriteGolden True path content = do
  Right () <- writeFile path content
    | Left e => do putStrLn ("FAIL write " ++ path ++ ": " ++ show e); pure False
  putStrLn ("wrote " ++ path)
  pure True
checkOrWriteGolden False path content = do
  Right expected <- readFile path
    | Left e => do putStrLn ("FAIL missing golden " ++ path ++ ": " ++ show e); pure False
  if expected == content
    then pure True
    else do putStrLn ("FAIL golden differs: " ++ path); pure False

covering
main : IO ()
main = do
  args <- getArgs
  let writeMode = case drop 1 args of
        ["write"] => True
        _ => False
  pg <- assumePg19
  preInp <- readFixture "fixtures/outcome-prestate.desc"
  armedInp <- readFixture "fixtures/outcome-armed-commit.desc"
  case checkPreStateLocksAndCat pg preInp of
    Left err => do putStrLn ("FAIL prestate: " ++ err); exitWith (ExitFailure 1)
    Right (preDdl, _) =>
      case checkArmedCommit pg armedInp of
        Left err => do putStrLn ("FAIL armed-commit: " ++ err); exitWith (ExitFailure 1)
        Right (armedDdl, _) =>
          case checkRefusals pg preInp armedInp of
            Left err => do putStrLn ("FAIL refusals: " ++ err); exitWith (ExitFailure 1)
            Right () =>
              case checkCardinalityAndPartialKeys pg preInp of
                Left err => do putStrLn ("FAIL cardinality/partial-keys: " ++ err); exitWith (ExitFailure 1)
                Right () => do
                  ok1 <- checkOrWriteGolden writeMode "golden/outcome-arms/prestate.ddl.sql" preDdl
                  ok2 <- checkOrWriteGolden writeMode "golden/outcome-arms/armed-commit.ddl.sql" armedDdl
                  if ok1 && ok2
                    then putStrLn "grizzle-lower-outcomes: all outcome-arm lowering, lock, refusal, cardinality, partial-key, and golden checks hold"
                    else exitWith (ExitFailure 1)
