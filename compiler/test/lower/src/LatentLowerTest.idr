||| Regression tests for the three latent Lower/Emit ICE traps:
|||   1. LATENT-1 (Lower.Program.probeBodyKeys): write probes planned as BodyUnion (UnionAll / UnionDistinct,
|||      SelectExpr / SelectTerm) extract key labels from the first arm's core and print valid judge SQL.
|||   2. LATENT-2 (Lower.Program.selectLabelsOf + end-to-end write readBack): write read-backs projecting
|||      ItemMark (SelectTerm _ (Labelled x)) lower cleanly on both BodySingle and BodyUnion.
|||   3. LATENT-8 (Lower.LoadStage + Emit.Js + Emit.Codecs): LoadMode binary COPY refuses money (root-level, refined,
|||      and in sum arms) cleanly with CopiedWithoutBinaryForm instead of ICEing with NoBinaryForm, while inet, cidr,
|||      CallMode, root-level WVector binary COPY, and sum-arm WVector (bare and refined, staged as text[] cast back to
|||      vector(d)) succeed end-to-end.
module LatentLowerTest

import Data.List
import Data.List1
import Data.Fin
import Data.String
import System
import Grizzle.PgAxiom
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.TypeSpelling
import Grizzle.Encoding.Sha256
import Grizzle.Name
import Grizzle.Json
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Desc.Ast
import Grizzle.Desc.Decode
import Grizzle.Desc.History
import Grizzle.Sql.Ast
import Grizzle.Sql.Advice
import Grizzle.Sql.Print
import Grizzle.Sql.PlPgSql
import Grizzle.Program
import Grizzle.Ddl.Object
import Grizzle.Check.Installation
import Grizzle.Check.Published
import Grizzle.Lower.Locks
import Grizzle.Lower.Program
import Grizzle.Emit.TsAst
import Grizzle.Emit.Contract
import Grizzle.Emit.Codecs
import Grizzle.Emit.Js
import Grizzle.Emit.Http

%default total

------------------------------------------------------------------------------------------------------------------------
-- Helpers

colIdent : IdentName -> SqlIdent
colIdent u = spell (UserColumn u)

okIf : Bool -> String -> Either String ()
okIf True _ = Right ()
okIf False msg = Left msg

failOf : Outcome a -> String
failOf (Done _) = "Done"
failOf (Refused rs) =
  "Refused(" ++ joinBy "; " (map (\r => codeText (refusalCodeNumber r.kind) ++ " " ++ renderDoc (refusalMessage r)) (neToList rs)) ++ ")"
failOf (Internal m) = "ICE(" ++ renderDoc (iceDoc m) ++ ")"

expectNoBinary : TypeSpelling -> String -> Outcome a -> Either String ()
expectNoBinary wantTy wantCol (Refused rs) =
  if any matches (neToList rs)
    then Right ()
    else Left ("expected CopiedWithoutBinaryForm " ++ spellingText wantTy ++ " " ++ wantCol ++ ", got " ++ failOf (the (Outcome ()) (Refused rs)))
  where
    matches : Refusal -> Bool
    matches r = case r.kind of
      NotImplemented (CopiedWithoutBinaryForm t c) => spellingText t == spellingText wantTy && joinBy "." (map (.text) c) == wantCol
      _ => False
expectNoBinary wantTy wantCol other =
  Left ("expected Refused(CopiedWithoutBinaryForm " ++ spellingText wantTy ++ " " ++ wantCol ++ "), got " ++ failOf other)

------------------------------------------------------------------------------------------------------------------------
-- LATENT-1: probeBodyKeys on BodyUnion (UnionAll & UnionDistinct, SelectExpr & SelectTerm)

markExpr : SelectStmt 0
markExpr =
  MkSelectStmt []
    (BodySingle (MkSelectCore SelectAll (SelectExpr (ELit (LitInt 1)) DerivedLabel ::: []) [] NoWhere [] NoHaving))
    [] NoLimit NoOffset

unionProbeStmt : UnionKind -> SelectItem 0 -> List (SelectItem 0) -> SelectStmt 0
unionProbeStmt uk i0 rest =
  let c0 = MkSelectCore SelectAll (i0 ::: rest) [] NoWhere [] NoHaving
      c1 = MkSelectCore SelectAll (i0 ::: rest) [] NoWhere [] NoHaving in
  MkSelectStmt [] (BodyUnion uk c0 (c1 ::: [])) [] NoLimit NoOffset

checkLatent1UnionAll : Either String ()
checkLatent1UnionAll =
  let k1 = colIdent (identLit (userNameLit "id"))
      k2 = colIdent (identLit (userNameLit "code"))
      q = unionProbeStmt UnionAll (SelectExpr (ELit (LitInt 1)) (Labelled k1)) [SelectExpr (ELit (LitInt 2)) (Labelled k2)] in
  case probeBodyKeys (BodySelect q) of
    Done (q', ks) =>
      let printed = render (judgeSql AdviceOff q' noAdvice ks) in
      if map identText (forget ks) == ["id", "code"] && isInfixOf "UNION ALL" printed && isInfixOf "ROW(__v.\"id\", __v.\"code\")::text" printed
        then Right ()
        else Left ("unexpected keys or judgeSql: " ++ printed)
    other => Left ("expected Done, got " ++ failOf other)

checkLatent1UnionDistinctWithMark : Either String ()
checkLatent1UnionDistinctWithMark =
  let k1 = colIdent (identLit (userNameLit "id"))
      k2 = colIdent (identLit (userNameLit "seen"))
      q = unionProbeStmt UnionDistinct (SelectExpr (ELit (LitInt 1)) (Labelled k1)) [SelectTerm (ItemMark markExpr) (Labelled k2)] in
  case probeBodyKeys (BodySelect q) of
    Done (q', ks) =>
      let printed = render (judgeSql AdviceOff q' noAdvice ks) in
      if map identText (forget ks) == ["id", "seen"] && isInfixOf "UNION" printed && isInfixOf "EXISTS" printed
        then Right ()
        else Left ("unexpected keys or judgeSql: " ++ printed)
    other => Left ("expected Done, got " ++ failOf other)

checkLatent1NonSelectStillRefused : Either String ()
checkLatent1NonSelectStillRefused =
  let tbl = MkQualIdent (colIdent (identLit (userNameLit "S"))) (colIdent (identLit (userNameLit "T")))
      ins : SqlBody 0
      ins = BodyInsert (MkInsertStmt [] (Named tbl) (spell (Alias 0)) (colIdent (identLit (userNameLit "id")) ::: [])
              (InsertValues ((ELit (LitInt 1) ::: []) ::: [])) NoConflict NoRowsReturned) in
  case probeBodyKeys ins of
    Internal (MkIce InLowerProgram (Unproduced ShapeNotOneBlock WholeInstallation)) => Right ()
    other => Left ("expected ShapeNotOneBlock ICE on non-SELECT body, got " ++ failOf other)

checkLatent1UnlabelledStillRefused : Either String ()
checkLatent1UnlabelledStillRefused =
  let q = unionProbeStmt UnionAll (SelectExpr (ELit (LitInt 1)) DerivedLabel) [] in
  case probeBodyKeys (BodySelect q) of
    Internal (MkIce InLowerProgram (Unproduced ShapeNotProjecting WholeInstallation)) => Right ()
    other => Left ("expected ShapeNotProjecting ICE on unlabelled item, got " ++ failOf other)

------------------------------------------------------------------------------------------------------------------------
-- LATENT-2: selectLabelsOf + end-to-end write readBack with ItemMark (SelectTerm)

sampleWritePath : DeclPath
sampleWritePath = MkDeclPath DeclUpdateProgram (MkQualName (MkSchemaName "Owned") (userNameLit "addEntries"))

checkLatent2SelectLabelsSingle : Either String ()
checkLatent2SelectLabelsSingle =
  let k1 = colIdent (identLit (userNameLit "id"))
      k2 = colIdent (identLit (userNameLit "owned"))
      q = MkSelectStmt [] (BodySingle (MkSelectCore SelectAll
            (SelectExpr (ELit (LitInt 1)) (Labelled k1) ::: [SelectTerm (ItemMark markExpr) (Labelled k2)])
            [] NoWhere [] NoHaving)) [] NoLimit NoOffset in
  case selectLabelsOf sampleWritePath q of
    Done ls => okIf (map identText ls == ["id", "owned"]) ("unexpected labels: " ++ joinBy "," (map identText ls))
    other => Left ("expected Done, got " ++ failOf other)

checkLatent2SelectLabelsUnion : Either String ()
checkLatent2SelectLabelsUnion =
  let k1 = colIdent (identLit (userNameLit "id"))
      k2 = colIdent (identLit (userNameLit "owned"))
      q = unionProbeStmt UnionAll (SelectExpr (ELit (LitInt 1)) (Labelled k1)) [SelectTerm (ItemMark markExpr) (Labelled k2)] in
  case selectLabelsOf sampleWritePath q of
    Done ls => okIf (map identText ls == ["id", "owned"]) ("unexpected labels: " ++ joinBy "," (map identText ls))
    other => Left ("expected Done, got " ++ failOf other)

latent2SingleDesc : String
latent2SingleDesc =
  "{\"description\":{\"root\":\"Owned\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[{\"connections\":8,\"name\":\"app\",\"principals\":[\"writer\"],\"slaMillis\":1000}],\"name\":\"Owned\",\"policies\":[{\"principal\":\"writer\",\"relation\":\"Entry\",\"rows\":{\"kind\":\"all\"}},{\"principal\":\"writer\",\"relation\":\"EntryOwner\",\"rows\":{\"kind\":\"all\"}}],\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"writer\",\"opens\":[],\"reads\":[],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[\"addEntries\"]}],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"bytes\":{\"bytes\":32,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Entry\"},{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"bytes\":{\"bytes\":32,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"EntryOwner\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[{\"expected\":[],\"gates\":[],\"mode\":\"call\",\"name\":\"addEntries\",\"outcome\":[],\"params\":[{\"name\":\"entries\",\"type\":{\"heading\":[{\"name\":\"id\",\"type\":{\"bytes\":{\"bytes\":32,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}}],\"kind\":\"relation\"}}],\"reads\":[{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"added\",\"relation\":\"Entry\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"cond\",\"pred\":{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}}],\"kind\":\"semijoin\",\"source\":{\"kind\":\"relation\",\"name\":\"EntryOwner\"}},\"whenFalse\":{\"kind\":\"literal\",\"value\":{\"boolean\":false,\"kind\":\"boolean\"}},\"whenTrue\":{\"kind\":\"literal\",\"value\":{\"boolean\":true,\"kind\":\"boolean\"}}}},\"name\":\"owned\"}],\"selection\":[]}],\"kind\":\"rules\"},\"name\":\"marked\"}],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"kind\":\"param\",\"name\":\"entries\"}}],\"op\":\"insert\",\"target\":{\"kind\":\"relation\",\"name\":\"Entry\"}}],\"lets\":[]}]}],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

checkLatent2EndToEnd : (0 pg : Pg19Assumed) -> Either String ()
checkLatent2EndToEnd pg = case decodeInputBytes (bytesFromUtf8 latent2SingleDesc) of
  NotDecoded u => Left ("decode error: " ++ u.message)
  Decoded inp => case checkInstallation pg Fresh authorsOnly inp of
    Done ci => case lower BootstrapSuperuser AdviceOn ci noBundleImports of
      Done lp =>
        let ddl = unlines (installationDdl (loweredObjects lp)) in
        case moduleValues (servedBy (loweredLogins lp) (\_ => [])) (loweredPrograms lp) (loweredLogins lp) of
          Done _ =>
            okIf (isInfixOf "AS \"owned\"" ddl && isInfixOf "__r.\"owned\"" ddl)
              "emitted write function missing mark read-back projection/append"
          other => Left ("moduleValues failed: " ++ failOf other)
      other => Left ("lower failed: " ++ failOf other)
    other => Left ("checkInstallation failed: " ++ failOf other)

------------------------------------------------------------------------------------------------------------------------
-- LATENT-8: NoBinaryForm refusal in Emit.Codecs, Emit.Js, and Lower.LoadStage

checkLatent8CopyScalar : ScalarWire -> TypeSpelling -> String -> Either String ()
checkLatent8CopyScalar sw wantTy colName =
  expectNoBinary wantTy colName (copyScalar sw (local PElem) (Under (param PPath) [propKey colName]))

checkLatent8CopyEncoderSumArm : Either String ()
checkLatent8CopyEncoderSumArm =
  let cell = CopySumField ((propKey "payload", propKey "cost") ::: []) (propKey "price") (ElementScalar (ScalarOf WMoney)) (builtinOid TMoney) in
  expectNoBinary SpellMoney "payload.price" (copyEncoder 65536 (propKey "rows") (cell ::: []))

checkLatent8CopyScalarOk : ScalarWire -> String -> Either String ()
checkLatent8CopyScalarOk sw colName = case copyScalar sw (local PElem) (Under (param PPath) [propKey colName]) of
  Done _ => Right ()
  other => Left ("expected Done for copyScalar " ++ colName ++ ", got " ++ failOf other)

checkLatent8CopyEncoderSumArmOk : ScalarWire -> BuiltinType -> Either String ()
checkLatent8CopyEncoderSumArmOk sw bt =
  let cell = CopySumField ((propKey "payload", propKey "net") ::: []) (propKey "addr") (ElementScalar sw) (builtinOid bt) in
  case copyEncoder 65536 (propKey "rows") (cell ::: []) of
    Done _ => Right ()
    other => Left ("expected Done for sum arm copyEncoder, got " ++ failOf other)

-- Direct Emit.Js.programMembers tests for Vector inside a Sum arm: staged as TyArray (TyBuiltin TText) emits
-- armField(..., 25, (a, c) => c.vectorNonZeroText(...)); a mismatched TyArray (TyVector 3) stage column fails closed.
jsVectorSumArmSpec : SqlType -> Wire -> ProgramSpec NoBodies
jsVectorSumArmSpec stagedElemTy armWire =
  let stageTbl = MkQualIdent (spell (InternalsSchema (identLit (userNameLit "Load")))) (colIdent (identLit (userNameLit "stage")))
      stCols = (spell (Fixed LoadOrdinal), TyBuiltin TInt8)
               ::: [ (spell (Fixed LoadDocument), TyBuiltin TInt4)
                   , (spell (Fixed LoadSettled), TyBuiltin TBool)
                   , (spell (FenceColumn 0), TyBuiltin TInt2)
                   , (spell (FenceColumn 1), TyArray stagedElemTy) ]
      copySpec : CopySpec 1
      copySpec = MkCopySpec (MkStagingTableCopy stageTbl stCols) FZ
      sumWire = Sum ((0, propKey "empty") ::: [(1, propKey "vec")]) [[propKey "vec"]]
                    ((propKey "empty", []) ::: [(propKey "vec", [(propKey "v", armWire)])])
  in MkProgramSpec
       (MkDeclPath DeclUpdateProgram (MkQualName (MkSchemaName "Load") (userNameLit "loadItems")))
       (sha256 (bytesFromUtf8 "loadItems"))
       "loadItems"
       [RowsInput (propKey "items") [(propKey "payload", sumWire)]]
       []
       Columns
       65536
       (LoadCase (copySpec ::: []) [] (MkCallFootprint 0 []) [] emptyMap)
       Ungated
       Open

checkJsVectorSumArmTextStaged : Wire -> Either String ()
checkJsVectorSumArmTextStaged armWire =
  case programMembers (jsVectorSumArmSpec (TyBuiltin TText) armWire) ("app" ::: []) of
    Done members =>
      let js = printTs Js (MkTsModule [DConst (case tsName "loadItems" of { ValidTsName n => n; InvalidTsName => param PInput }) TString (EObject members)]) in
      okIf (isInfixOf "armField(e.payload, \"vec\", 25, (a, c) => c.vectorNonZeroText(a.v, 3, q.concat([\"payload\", \"v\"])))" js)
        ("expected text[] armField with vectorNonZeroText in JS, got: " ++ js)
    other => Left ("expected Done for text[]-staged vector sum arm, got " ++ failOf other)

checkJsVectorSumArmMismatchedStage : Wire -> Either String ()
checkJsVectorSumArmMismatchedStage armWire =
  case programMembers (jsVectorSumArmSpec (TyVector 3) armWire) ("app" ::: []) of
    Internal (MkIce InEmitJs (LengthsDiffer PairCopyColumns WholeInstallation)) => Right ()
    other => Left ("expected LengthsDiffer PairCopyColumns on mismatched TyArray (TyVector 3) stage, got " ++ failOf other)

-- End-to-end LoadMode / CallMode descriptions
loadScalarDesc : String -> String -> String -> String
loadScalarDesc mode colName tyJson =
  "{\"description\":{\"root\":\"Load\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[{\"connections\":8,\"name\":\"app\",\"principals\":[\"writer\"],\"slaMillis\":1000}],\"name\":\"Load\",\"policies\":[{\"principal\":\"writer\",\"relation\":\"Host\",\"rows\":{\"kind\":\"all\"}}],\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"writer\",\"opens\":[],\"reads\":[],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[\"loadHosts\"]}],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"bytes\":{\"bytes\":32,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"" ++ colName ++ "\",\"type\":" ++ tyJson ++ ",\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Host\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[{\"expected\":[],\"gates\":[],\"mode\":\"" ++ mode ++ "\",\"name\":\"loadHosts\",\"outcome\":[],\"params\":[{\"name\":\"hosts\",\"type\":{\"heading\":[{\"name\":\"id\",\"type\":{\"bytes\":{\"bytes\":32,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}},{\"name\":\"" ++ colName ++ "\",\"type\":" ++ tyJson ++ "}],\"kind\":\"relation\"}}],\"reads\":[],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"kind\":\"param\",\"name\":\"hosts\"}}],\"op\":\"insert\",\"target\":{\"kind\":\"relation\",\"name\":\"Host\"}}],\"lets\":[]}]}],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

loadParamOnlyDesc : String -> String -> String
loadParamOnlyDesc colName tyJson =
  "{\"description\":{\"root\":\"Load\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[{\"connections\":8,\"name\":\"app\",\"principals\":[\"writer\"],\"slaMillis\":1000}],\"name\":\"Load\",\"policies\":[{\"principal\":\"writer\",\"relation\":\"Host\",\"rows\":{\"kind\":\"all\"}}],\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"writer\",\"opens\":[],\"reads\":[],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[\"loadHosts\"]}],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"bytes\":{\"bytes\":32,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Host\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[{\"expected\":[],\"gates\":[],\"mode\":\"load\",\"name\":\"loadHosts\",\"outcome\":[],\"params\":[{\"name\":\"hosts\",\"type\":{\"heading\":[{\"name\":\"id\",\"type\":{\"bytes\":{\"bytes\":32,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}},{\"name\":\"" ++ colName ++ "\",\"type\":" ++ tyJson ++ "}],\"kind\":\"relation\"}}],\"reads\":[],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relationParam\",\"name\":\"hosts\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"kind\":\"expr\"}}],\"op\":\"insert\",\"target\":{\"kind\":\"relation\",\"name\":\"Host\"}}],\"lets\":[]}]}],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

loadRefinedDesc : String -> String -> String
loadRefinedDesc colName baseTyJson =
  "{\"description\":{\"root\":\"Load\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[{\"connections\":8,\"name\":\"app\",\"principals\":[\"writer\"],\"slaMillis\":1000}],\"name\":\"Load\",\"policies\":[{\"principal\":\"writer\",\"relation\":\"Host\",\"rows\":{\"kind\":\"all\"}}],\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"writer\",\"opens\":[],\"reads\":[],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[\"loadHosts\"]}],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[{\"base\":" ++ baseTyJson ++ ",\"check\":{\"kind\":\"none\"},\"name\":\"HostAddr\"}],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"bytes\":{\"bytes\":32,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"" ++ colName ++ "\",\"type\":{\"kind\":\"refinement\",\"name\":\"HostAddr\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Host\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[{\"expected\":[],\"gates\":[],\"mode\":\"load\",\"name\":\"loadHosts\",\"outcome\":[],\"params\":[{\"name\":\"hosts\",\"type\":{\"heading\":[{\"name\":\"id\",\"type\":{\"bytes\":{\"bytes\":32,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}},{\"name\":\"" ++ colName ++ "\",\"type\":{\"kind\":\"refinement\",\"name\":\"HostAddr\"}}],\"kind\":\"relation\"}}],\"reads\":[],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"kind\":\"param\",\"name\":\"hosts\"}}],\"op\":\"insert\",\"target\":{\"kind\":\"relation\",\"name\":\"Host\"}}],\"lets\":[]}]}],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

loadSumArmDesc : String -> String
loadSumArmDesc armTyJson =
  "{\"description\":{\"root\":\"Load\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[{\"name\":\"PayloadTag\",\"values\":{\"kind\":\"ordered\",\"values\":[\"empty\",\"held\"]}}],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[{\"connections\":8,\"name\":\"app\",\"principals\":[\"writer\"],\"slaMillis\":1000}],\"name\":\"Load\",\"policies\":[{\"principal\":\"writer\",\"relation\":\"Item\",\"rows\":{\"kind\":\"all\"}}],\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"writer\",\"opens\":[],\"reads\":[],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[\"loadItems\"]}],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"bytes\":{\"bytes\":32,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"payload\",\"type\":{\"kind\":\"sum\",\"name\":\"Payload\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"}],\"snapshots\":[],\"sums\":[{\"arms\":[{\"attributes\":[],\"check\":{\"kind\":\"none\"},\"tag\":\"empty\"},{\"attributes\":[{\"name\":\"v\",\"type\":" ++ armTyJson ++ "}],\"check\":{\"kind\":\"none\"},\"tag\":\"held\"}],\"name\":\"Payload\",\"tags\":\"PayloadTag\"}],\"updatePrograms\":[{\"expected\":[],\"gates\":[],\"mode\":\"load\",\"name\":\"loadItems\",\"outcome\":[],\"params\":[{\"name\":\"items\",\"type\":{\"heading\":[{\"name\":\"id\",\"type\":{\"bytes\":{\"bytes\":32,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}},{\"name\":\"payload\",\"type\":{\"kind\":\"sum\",\"name\":\"Payload\"}}],\"kind\":\"relation\"}}],\"reads\":[],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"kind\":\"param\",\"name\":\"items\"}}],\"op\":\"insert\",\"target\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"lets\":[]}]}],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

loadSumRefinedVectorDesc : String
loadSumRefinedVectorDesc =
  "{\"description\":{\"root\":\"Load\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[{\"name\":\"PayloadTag\",\"values\":{\"kind\":\"ordered\",\"values\":[\"empty\",\"held\"]}}],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[{\"connections\":8,\"name\":\"app\",\"principals\":[\"writer\"],\"slaMillis\":1000}],\"name\":\"Load\",\"policies\":[{\"principal\":\"writer\",\"relation\":\"Item\",\"rows\":{\"kind\":\"all\"}}],\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"writer\",\"opens\":[],\"reads\":[],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[\"loadItems\"]}],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[{\"base\":{\"dimensions\":3,\"kind\":\"vector\"},\"check\":{\"kind\":\"none\"},\"name\":\"Embedding\"}],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"bytes\":{\"bytes\":32,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"payload\",\"type\":{\"kind\":\"sum\",\"name\":\"Payload\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"}],\"snapshots\":[],\"sums\":[{\"arms\":[{\"attributes\":[],\"check\":{\"kind\":\"none\"},\"tag\":\"empty\"},{\"attributes\":[{\"name\":\"v\",\"type\":{\"kind\":\"refinement\",\"name\":\"Embedding\"}}],\"check\":{\"kind\":\"none\"},\"tag\":\"held\"}],\"name\":\"Payload\",\"tags\":\"PayloadTag\"}],\"updatePrograms\":[{\"expected\":[],\"gates\":[],\"mode\":\"load\",\"name\":\"loadItems\",\"outcome\":[],\"params\":[{\"name\":\"items\",\"type\":{\"heading\":[{\"name\":\"id\",\"type\":{\"bytes\":{\"bytes\":32,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}},{\"name\":\"payload\",\"type\":{\"kind\":\"sum\",\"name\":\"Payload\"}}],\"kind\":\"relation\"}}],\"reads\":[],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"kind\":\"param\",\"name\":\"items\"}}],\"op\":\"insert\",\"target\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"lets\":[]}]}],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

checkEndToEndRefused : (0 pg : Pg19Assumed) -> TypeSpelling -> String -> String -> Either String ()
checkEndToEndRefused pg wantTy wantCol json = case decodeInputBytes (bytesFromUtf8 json) of
  NotDecoded u => Left ("decode error: " ++ u.message)
  Decoded inp => case checkInstallation pg Fresh authorsOnly inp of
    Done ci => expectNoBinary wantTy wantCol (lower BootstrapSuperuser AdviceOn ci noBundleImports)
    other => Left ("checkInstallation failed: " ++ failOf other)

checkEndToEndOk : (0 pg : Pg19Assumed) -> String -> Either String ()
checkEndToEndOk pg json = case decodeInputBytes (bytesFromUtf8 json) of
  NotDecoded u => Left ("decode error: " ++ u.message)
  Decoded inp => case checkInstallation pg Fresh authorsOnly inp of
    Done ci => case lower BootstrapSuperuser AdviceOn ci noBundleImports of
      Done lp => case moduleValues (servedBy (loweredLogins lp) (\_ => [])) (loweredPrograms lp) (loweredLogins lp) of
        Done _ => Right ()
        other => Left ("moduleValues failed: " ++ failOf other)
      other => Left ("lower failed: " ++ failOf other)
    other => Left ("checkInstallation failed: " ++ failOf other)

-- Root-level TyVector in LoadMode lowers end-to-end via WVector binary COPY (never refused as CopiedWithoutBinaryForm).
checkTopVectorLowersBinaryCopy : (0 pg : Pg19Assumed) -> Either String ()
checkTopVectorLowersBinaryCopy pg = case decodeInputBytes (bytesFromUtf8 (loadScalarDesc "load" "vec" "{\"dimensions\":3,\"kind\":\"vector\"}")) of
  NotDecoded u => Left ("decode error: " ++ u.message)
  Decoded inp => case checkInstallation pg Fresh authorsOnly inp of
    Done ci => case lower BootstrapSuperuser AdviceOn ci noBundleImports of
      Done lp => case moduleValues (servedBy (loweredLogins lp) (\_ => [])) (loweredPrograms lp) (loweredLogins lp) of
        Done decls =>
          let js = printTs Js (MkTsModule decls) in
          okIf (isInfixOf "vectorNonZero" js && isInfixOf "FORMAT binary" js)
            ("expected root-level vector binary COPY in emitted JS, got: " ++ js)
        other => Left ("moduleValues failed: " ++ failOf other)
      other => Left ("expected Done for root-level vector LoadMode, got " ++ failOf other)
    other => Left ("checkInstallation failed: " ++ failOf other)

-- Sum-arm TyVector (bare and refined) in LoadMode lowers end-to-end via text[] binary COPY + ::vector(3) cast.
checkSumVectorLowersBinaryCopy : (0 pg : Pg19Assumed) -> String -> Either String ()
checkSumVectorLowersBinaryCopy pg json = case decodeInputBytes (bytesFromUtf8 json) of
  NotDecoded u => Left ("decode error: " ++ u.message)
  Decoded inp => case checkInstallation pg Fresh authorsOnly inp of
    Done ci => case lower BootstrapSuperuser AdviceOn ci noBundleImports of
      Done lp =>
        let ddl = unlines (installationDdl (loweredObjects lp)) in
        case moduleValues (servedBy (loweredLogins lp) (\_ => [])) (loweredPrograms lp) (loweredLogins lp) of
          Done decls =>
            let js = printTs Js (MkTsModule decls) in
            if not (isInfixOf "c__1 text[]" ddl)
              then Left ("expected staged c__1 text[] column in DDL, got:\n" ++ ddl)
            else if not (isInfixOf "::__grizzle__shared__extensions.vector(3)" ddl)
              then Left ("expected ::__grizzle__shared__extensions.vector(3) cast in DDL, got:\n" ++ ddl)
            else if not (isInfixOf "armField(e.payload, \"held\", 25, (a, c) => c.vectorNonZeroText(a.v, 3, q.concat([\"payload\", \"v\"])))" js)
              then Left ("expected armField(..., 25, vectorNonZeroText) in emitted JS, got:\n" ++ js)
            else if not (isInfixOf "FORMAT binary" js)
              then Left ("expected FORMAT binary COPY in emitted JS, got:\n" ++ js)
            else Right ()
          other => Left ("moduleValues failed: " ++ failOf other)
      other => Left ("expected Done for sum-arm vector LoadMode, got " ++ failOf other)
    other => Left ("checkInstallation failed: " ++ failOf other)

------------------------------------------------------------------------------------------------------------------------
-- Over-100 parameter writes: composite bundling past PostgreSQL's FUNC_MAX_ARGS (100)

natRange : Nat -> List Nat
natRange n = go 0 n
  where
    go : Nat -> Nat -> List Nat
    go _ Z = []
    go i (S k) = i :: go (S i) k

pad3 : Nat -> String
pad3 i =
  if i < 10 then "00" ++ show i
  else if i < 100 then "0" ++ show i
  else show i

wideWriteDesc : String -> Nat -> Nat -> Bool -> String
wideWriteDesc mode nRels nScalars withReadBack =
  let text32 = "{\"bytes\":{\"bytes\":32,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}"
      relIdx = natRange nRels
      scIdx = natRange nScalars
      rName : Nat -> String
      rName i = "R" ++ pad3 i
      rpName : Nat -> String
      rpName i = "r" ++ pad3 i
      sName : Nat -> String
      sName i = "s" ++ pad3 i
      relPols = map (\i => "{\"principal\":\"writer\",\"relation\":\"" ++ rName i ++ "\",\"rows\":{\"kind\":\"all\"}}") relIdx
      sumPol = "{\"principal\":\"writer\",\"relation\":\"Summary\",\"rows\":{\"kind\":\"all\"}}"
      policies = joinBy "," (relPols ++ [sumPol])
      relDecls = map (\i => "{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":" ++ text32 ++ ",\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"" ++ rName i ++ "\"}") relIdx
      scAttr : Nat -> String
      scAttr Z = "{\"name\":\"" ++ sName 0 ++ "\",\"type\":{\"kind\":\"refinement\",\"name\":\"Tag\"},\"writing\":{\"kind\":\"caller\"}}"
      scAttr i = "{\"name\":\"" ++ sName i ++ "\",\"type\":" ++ text32 ++ ",\"writing\":{\"kind\":\"caller\"}}"
      sumDecl = "{\"definition\":{\"attributes\":[" ++ joinBy "," (map scAttr scIdx) ++ "],\"key\":[\"" ++ sName 0 ++ "\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"group\",\"lockGroup\":\"SummaryKey\"},\"kind\":\"insertOnly\"}},\"name\":\"Summary\"}"
      relations = joinBy "," (relDecls ++ [sumDecl])
      relParams = map (\i => "{\"name\":\"" ++ rpName i ++ "\",\"type\":{\"heading\":[{\"name\":\"id\",\"type\":" ++ text32 ++ "}],\"kind\":\"relation\"}}") relIdx
      scParam : Nat -> String
      scParam Z = "{\"name\":\"" ++ sName 0 ++ "\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"refinement\",\"name\":\"Tag\"}}}"
      scParam i = "{\"name\":\"" ++ sName i ++ "\",\"type\":{\"kind\":\"scalar\",\"type\":" ++ text32 ++ "}}"
      params = joinBy "," (relParams ++ map scParam scIdx)
      relChanges = map (\i => "{\"branches\":[{\"guards\":[],\"tuples\":{\"kind\":\"param\",\"name\":\"" ++ rpName i ++ "\"}}],\"op\":\"insert\",\"target\":{\"kind\":\"relation\",\"name\":\"" ++ rName i ++ "\"}}") relIdx
      sumProj = joinBy "," (map (\i => "{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"" ++ sName i ++ "\"}},\"name\":\"" ++ sName i ++ "\"}") scIdx)
      sumChange = "{\"branches\":[{\"guards\":[],\"tuples\":{\"body\":{\"arms\":[{\"atoms\":[],\"projection\":[" ++ sumProj ++ "],\"selection\":[]}],\"kind\":\"rules\"},\"kind\":\"expr\"}}],\"op\":\"insert\",\"target\":{\"kind\":\"relation\",\"name\":\"Summary\"}}"
      changes = joinBy "," (sumChange :: relChanges)
      reads = if withReadBack
        then "[{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"added\",\"relation\":\"Summary\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"" ++ sName 0 ++ "\",\"kind\":\"attribute\"}},\"name\":\"" ++ sName 0 ++ "\"}],\"selection\":[]}],\"kind\":\"rules\"},\"name\":\"added\"}]"
        else "[]" in
  "{\"description\":{\"root\":\"Wide\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[{\"firstInsert\":\"any\",\"key\":[{\"name\":\"" ++ sName 0 ++ "\",\"type\":{\"kind\":\"refinement\",\"name\":\"Tag\"}}],\"locking\":{\"kind\":\"keyed\"},\"name\":\"SummaryKey\",\"retention\":{\"kind\":\"kept\"}}],\"loginRoles\":[{\"connections\":8,\"name\":\"app\",\"principals\":[\"writer\"],\"slaMillis\":1000}],\"name\":\"Wide\",\"policies\":[" ++ policies ++ "],\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"writer\",\"opens\":[],\"reads\":[],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[\"publishWide\"]}],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[{\"base\":{\"bytes\":{\"bytes\":32,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[{\"flags\":[\"u\"],\"source\":\"^[a-z0-9_-]+$\"}]},\"check\":{\"kind\":\"none\"},\"name\":\"Tag\"}],\"relations\":[" ++ relations ++ "],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[{\"expected\":[],\"gates\":[],\"mode\":\"" ++ mode ++ "\",\"name\":\"publishWide\",\"outcome\":[],\"params\":[" ++ params ++ "],\"reads\":" ++ reads ++ ",\"strata\":[{\"changes\":[" ++ changes ++ "],\"lets\":[]}]}],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

checkWideCallBundled : (0 pg : Pg19Assumed) -> AdviceMode -> Either String ()
checkWideCallBundled pg advice = case decodeInputBytes (bytesFromUtf8 (wideWriteDesc "call" 88 19 True)) of
  NotDecoded u => Left ("decode error: " ++ u.message)
  Decoded inp => case checkInstallation pg Fresh authorsOnly inp of
    Done ci => case lower BootstrapSuperuser advice ci noBundleImports of
      Done lp =>
        let ddl = unlines (installationDdl (loweredObjects lp)) in
        case moduleValues (servedBy (loweredLogins lp) (\_ => [])) (loweredPrograms lp) (loweredLogins lp) of
          Done decls =>
            let js = printTs Js (MkTsModule decls) in
            if not (isInfixOf "(p__0 \"__grizzle__Wide\".t__" ddl)
              then Left "expected 1-arg bundled write function signature (p__0 \"__grizzle__Wide\".t__...)"
            else if not (isInfixOf ":= ($1).p__1;" ddl && isInfixOf ":= ($1).p__107;" ddl)
              then Left "expected DECLARE unpacking of ($1).p__1 .. ($1).p__107"
            else if not (isInfixOf "IF NOT ($1 IS NOT NULL) THEN" ddl)
              then Left "expected bundle NULL guard in write function body"
            else if not (isInfixOf "GRANT USAGE ON SCHEMA \"__grizzle__Wide\" TO \"w__Wide__writer\"" ddl)
              then Left "expected USAGE grant on internals schema for bundled writer role"
            else if not (isInfixOf "ROW($1::" js && isInfixOf "$107::" js)
              then Left "expected ROW($1::..., $107::...)::bundle in emitted JS call statement"
            else Right ()
          other => Left ("moduleValues failed: " ++ failOf other)
      other => Left ("lower failed: " ++ failOf other)
    other => Left ("checkInstallation failed: " ++ failOf other)

checkWideCallBoundaryDirect : (0 pg : Pg19Assumed) -> Either String ()
checkWideCallBoundaryDirect pg = case decodeInputBytes (bytesFromUtf8 (wideWriteDesc "call" 85 15 True)) of
  NotDecoded u => Left ("decode error: " ++ u.message)
  Decoded inp => case checkInstallation pg Fresh authorsOnly inp of
    Done ci => case lower BootstrapSuperuser AdviceOff ci noBundleImports of
      Done lp =>
        let ddl = unlines (installationDdl (loweredObjects lp)) in
        case moduleValues (servedBy (loweredLogins lp) (\_ => [])) (loweredPrograms lp) (loweredLogins lp) of
          Done decls =>
            let js = printTs Js (MkTsModule decls) in
            if isInfixOf "IF NOT ($1 IS NOT NULL) THEN" ddl
              then Left "100-parameter write must stay direct without a bundle guard"
            else if isInfixOf "ROW($1::" js
              then Left "100-parameter write must call directly without ROW(...) bundling"
            else if not (isInfixOf "$100::" js)
              then Left "expected $100 direct parameter in emitted JS"
            else Right ()
          other => Left ("moduleValues failed: " ++ failOf other)
      other => Left ("lower failed: " ++ failOf other)
    other => Left ("checkInstallation failed: " ++ failOf other)

checkWideLoadBundled : (0 pg : Pg19Assumed) -> Either String ()
checkWideLoadBundled pg = case decodeInputBytes (bytesFromUtf8 (wideWriteDesc "load" 102 3 False)) of
  NotDecoded u => Left ("decode error: " ++ u.message)
  Decoded inp => case checkInstallation pg Fresh authorsOnly inp of
    Done ci => case lower BootstrapSuperuser AdviceOff ci noBundleImports of
      Done lp =>
        let ddl = unlines (installationDdl (loweredObjects lp)) in
        case moduleValues (servedBy (loweredLogins lp) (\_ => [])) (loweredPrograms lp) (loweredLogins lp) of
          Done _ =>
            if not (isInfixOf "(p__0 \"__grizzle__Wide\".t__" ddl)
              then Left "expected bundled write function under LoadMode (>100 params)"
            else if not (isInfixOf ":= ($1).p__105;" ddl)
              then Left "expected 105 bundled params unpacked in LoadMode write function"
            else Right ()
          other => Left ("moduleValues failed: " ++ failOf other)
      other => Left ("lower failed: " ++ failOf other)
    other => Left ("checkInstallation failed: " ++ failOf other)

------------------------------------------------------------------------------------------------------------------------
-- Expected constraints raising under one constraint name: only one entry's arm could answer a call

-- `Item` under two key constraints, `uniqueSeq` on {seq} and `key` on `terms`, written by a program expecting both:
-- `uniqueSeq` under the arm `duplicateSeq` (200) and `key` under `arm` (422).
expectedTwoKeysDesc : (key : String) -> (terms : List String) -> (arm : String) -> String
expectedTwoKeysDesc key terms arm =
  "{\"description\":{\"root\":\"Shop\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[{\"disclosure\":\"hidden\",\"name\":\"uniqueSeq\",\"rule\":{\"kind\":\"key\",\"side\":{\"relation\":\"Item\",\"terms\":[{\"attribute\":\"seq\",\"kind\":\"attribute\"}],\"where\":[]}}},"
  ++ "{\"disclosure\":\"hidden\",\"name\":\"" ++ key ++ "\",\"rule\":{\"kind\":\"key\",\"side\":{\"relation\":\"Item\",\"terms\":["
  ++ joinBy "," (map (\t => "{\"attribute\":\"" ++ t ++ "\",\"kind\":\"attribute\"}") terms) ++ "],\"where\":[]}}}"
  ++ "],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[{\"connections\":8,\"name\":\"app\",\"principals\":[\"writer\"],\"slaMillis\":1000}],\"name\":\"Shop\",\"policies\":[{\"principal\":\"writer\",\"relation\":\"Item\",\"rows\":{\"kind\":\"all\"}}],\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"writer\",\"opens\":[],\"reads\":[],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[\"createItems\"]}],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"bytes\":{\"bytes\":32,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"seq\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"status\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"tag\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[{\"expected\":[{\"arm\":\"duplicateSeq\",\"constraint\":\"uniqueSeq\",\"status\":\"200\"},"
  ++ "{\"arm\":\"" ++ arm ++ "\",\"constraint\":\"" ++ key ++ "\",\"status\":\"422\"}"
  ++ "],\"gates\":[],\"mode\":\"call\",\"name\":\"createItems\",\"outcome\":[],\"params\":[{\"name\":\"items\",\"type\":{\"heading\":[{\"name\":\"id\",\"type\":{\"bytes\":{\"bytes\":32,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}},{\"name\":\"seq\",\"type\":{\"kind\":\"int8\"}},{\"name\":\"status\",\"type\":{\"kind\":\"int8\"}},{\"name\":\"tag\",\"type\":{\"kind\":\"int8\"}}],\"kind\":\"relation\"}}],\"reads\":[],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"kind\":\"param\",\"name\":\"items\"}}],\"op\":\"insert\",\"target\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"lets\":[]}]}],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

-- `uniqueStatusSeq` holds `uniqueSeq`'s column, so `uniqueSeq`'s index enforces both and a violation of either raises
-- under `uniqueSeq`'s name: its second arm could answer no call, and the entry is refused naming both constraints.
checkExpectedOneNameTwoArms : (0 pg : Pg19Assumed) -> Either String ()
checkExpectedOneNameTwoArms pg =
  case decodeInputBytes (bytesFromUtf8 (expectedTwoKeysDesc "uniqueStatusSeq" ["seq", "status"] "duplicateStatusSeq")) of
    NotDecoded u => Left ("decode error: " ++ u.message)
    Decoded inp => case checkInstallation pg Fresh authorsOnly inp of
      Done ci => case lower BootstrapSuperuser AdviceOn ci noBundleImports of
        Refused (MkNonEmpty r []) =>
          let told = codeText (refusalCodeNumber r.kind) ++ " " ++ renderDoc (refusalMessage r)
              place = case r.at of
                InDescription p => printJsonPath p
                _ => "elsewhere" in
          okIf (isPrefixOf "GZ0603 " told && isInfixOf "`Shop.uniqueStatusSeq`" told && isInfixOf "`Shop.uniqueSeq`" told
                  && place == "$.schemas[0].updatePrograms[0].expected[1]")
            ("expected GZ0603 naming uniqueStatusSeq and uniqueSeq at expected[1], got " ++ told ++ " at " ++ place)
        other => Left ("expected one GZ0603 refusal naming uniqueStatusSeq and uniqueSeq, got " ++ failOf other)
      other => Left ("checkInstallation failed: " ++ failOf other)

-- `uniqueTag` has an index of its own, so each constraint raises under its own name and each arm can answer.
checkExpectedTwoNamesTwoArms : (0 pg : Pg19Assumed) -> Either String ()
checkExpectedTwoNamesTwoArms pg = checkEndToEndOk pg (expectedTwoKeysDesc "uniqueTag" ["tag"] "duplicateTag")

------------------------------------------------------------------------------------------------------------------------
-- Runner (100% total)

report : List (String, Either String ()) -> IO Bool
report [] = pure True
report ((name, Right ()) :: rest) = do
  putStrLn ("PASS " ++ name)
  report rest
report ((name, Left msg) :: rest) = do
  putStrLn ("FAIL " ++ name ++ ": " ++ msg)
  _ <- report rest
  pure False

checkDomainBoundsJsonSchema : Either String ()
checkDomainBoundsJsonSchema =
  let waldRef = MkDomainRef (MkQualName (MkSchemaName "App") (userNameLit "Wald")) NoPattern (BetweenBounds 1 999)
      pointsRef = MkDomainRef (MkQualName (MkSchemaName "App") (userNameLit "Points")) NoPattern (BetweenBounds 1 2147483647)
      bigRef = MkDomainRef (MkQualName (MkSchemaName "App") (userNameLit "BigPos")) NoPattern (AtLeastBound 1)
      gotWald = jsonSchema (Domain waldRef (Scalar WInt4))
      wantWald = JObject [("type", JString "integer"), ("minimum", JInt 1), ("maximum", JInt 999)]
      gotPoints = jsonSchema (Domain pointsRef (Scalar WInt4))
      wantPoints = JObject [("type", JString "integer"), ("minimum", JInt 1), ("maximum", JInt 2147483647)]
      gotBig = jsonSchema (Domain bigRef (Scalar (WNumeric NumericIntegral)))
      wantBig = JObject [("type", JString "integer"), ("minimum", JInt 1)] in
  if gotWald /= wantWald then Left ("Wald schema mismatch: " ++ printJson gotWald)
  else if gotPoints /= wantPoints then Left ("Points schema mismatch: " ++ printJson gotPoints)
  else if gotBig /= wantBig then Left ("BigPos schema mismatch: " ++ printJson gotBig)
  else Right ()

main : IO ()
main = do
  pg <- assumePg19
  let dom = MkDomainRef (MkQualName (MkSchemaName "Load") (userNameLit "HostAddr")) NoPattern NoBounds
  let vecDom = MkDomainRef (MkQualName (MkSchemaName "Load") (userNameLit "Embedding")) NoPattern NoBounds
  let results : List (String, Either String ())
      results =
        [ ("EDGE-MCP-5 DomainBounds tighten jsonSchema minimum/maximum", checkDomainBoundsJsonSchema)
        , ("LATENT-1 probeBodyKeys BodyUnion UnionAll", checkLatent1UnionAll)
        , ("LATENT-1 probeBodyKeys BodyUnion UnionDistinct + SelectTerm", checkLatent1UnionDistinctWithMark)
        , ("LATENT-1 probeBodyKeys non-SELECT still ShapeNotOneBlock", checkLatent1NonSelectStillRefused)
        , ("LATENT-1 probeBodyKeys unlabelled still ShapeNotProjecting", checkLatent1UnlabelledStillRefused)
        , ("LATENT-2 selectLabelsOf BodySingle + SelectTerm", checkLatent2SelectLabelsSingle)
        , ("LATENT-2 selectLabelsOf BodyUnion + SelectTerm", checkLatent2SelectLabelsUnion)
        , ("LATENT-2 end-to-end write readBack projecting ItemMark", checkLatent2EndToEnd pg)
        , ("LATENT-8 copyScalar WInet succeeds", checkLatent8CopyScalarOk (ScalarOf WInet) "ip")
        , ("LATENT-8 copyScalar WCidr succeeds", checkLatent8CopyScalarOk (ScalarOf WCidr) "net")
        , ("LATENT-8 copyScalar WMoney refuses cleanly", checkLatent8CopyScalar (ScalarOf WMoney) SpellMoney "price")
        , ("LATENT-8 copyScalar DomainOf(WInet) succeeds", checkLatent8CopyScalarOk (DomainOf dom (ScalarOf WInet)) "ip")
        , ("LATENT-8 copyEncoder sum arm WCidr succeeds", checkLatent8CopyEncoderSumArmOk (ScalarOf WCidr) TCidr)
        , ("LATENT-8 copyEncoder sum arm WMoney refuses cleanly", checkLatent8CopyEncoderSumArm)
        , ("LATENT-8 copyScalar control WInt8 succeeds", checkLatent8CopyScalarOk (ScalarOf WInt8) "n")
        , ("LATENT-8 Emit.Js programMembers sum arm Vector wire text[] succeeds", checkJsVectorSumArmTextStaged (Vector 3 Refl NonZeroVector))
        , ("LATENT-8 Emit.Js programMembers sum arm Domain(Vector) wire text[] succeeds", checkJsVectorSumArmTextStaged (Domain vecDom (Vector 3 Refl NonZeroVector)))
        , ("LATENT-8 Emit.Js programMembers sum arm mismatched TyVector stage fails closed", checkJsVectorSumArmMismatchedStage (Vector 3 Refl NonZeroVector))
        , ("LATENT-8 Emit.Js programMembers sum arm non-vector with TyVector stage fails closed", checkJsVectorSumArmMismatchedStage (Scalar WFloat4))
        , ("LATENT-8 end-to-end LoadMode inet succeeds", checkEndToEndOk pg (loadScalarDesc "load" "ip" "{\"kind\":\"inet\"}"))
        , ("LATENT-8 end-to-end LoadMode cidr succeeds", checkEndToEndOk pg (loadScalarDesc "load" "net" "{\"kind\":\"cidr\"}"))
        , ("LATENT-8 end-to-end LoadMode money param refuses cleanly", checkEndToEndRefused pg SpellMoney "price" (loadParamOnlyDesc "price" "{\"kind\":\"money\"}"))
        , ("LATENT-8 end-to-end LoadMode refined inet succeeds", checkEndToEndOk pg (loadRefinedDesc "ip" "{\"kind\":\"inet\"}"))
        , ("LATENT-8 end-to-end LoadMode sum arm inet succeeds", checkEndToEndOk pg (loadSumArmDesc "{\"kind\":\"inet\"}"))
        , ("LATENT-8 end-to-end LoadMode sum arm vector(3) lowers via text[] binary COPY", checkSumVectorLowersBinaryCopy pg (loadSumArmDesc "{\"dimensions\":3,\"kind\":\"vector\"}"))
        , ("LATENT-8 end-to-end LoadMode sum arm refined vector(3) lowers via text[] binary COPY", checkSumVectorLowersBinaryCopy pg loadSumRefinedVectorDesc)
        , ("LATENT-8 control CallMode inet succeeds", checkEndToEndOk pg (loadScalarDesc "call" "ip" "{\"kind\":\"inet\"}"))
        , ("LATENT-8 control CallMode cidr succeeds", checkEndToEndOk pg (loadScalarDesc "call" "net" "{\"kind\":\"cidr\"}"))
        , ("LATENT-8 control LoadMode root-level vector lowers via WVector binary COPY", checkTopVectorLowersBinaryCopy pg)
        , ("OVER-100 CallMode 107 params (88 rels + 19 scalars, AdviceOff) bundles cleanly", checkWideCallBundled pg AdviceOff)
        , ("OVER-100 CallMode 107 params (88 rels + 19 scalars, AdviceOn) bundles cleanly", checkWideCallBundled pg AdviceOn)
        , ("OVER-100 CallMode 100 params boundary stays DirectPack", checkWideCallBoundaryDirect pg)
        , ("OVER-100 LoadMode 105 params (102 rels + 3 scalars) bundles cleanly", checkWideLoadBundled pg)
        , ("EXPECTED two constraints one index enforces, under two arms, refused naming both", checkExpectedOneNameTwoArms pg)
        , ("EXPECTED two constraints of two indexes, under two arms, lowers", checkExpectedTwoNamesTwoArms pg)
        ]
  ok <- report results
  if ok
    then putStrLn ("grizzle-lower-latent: " ++ show (length results) ++ "/" ++ show (length results) ++ " PASS")
    else exitFailure
