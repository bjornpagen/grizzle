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
import Data.Vect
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
import Grizzle.Ice
import Grizzle.Desc.Ast
import Grizzle.Desc.Encode
import Grizzle.Desc.Decode
import Grizzle.Desc.History
import Grizzle.Sql.Ast
import Grizzle.Sql.Advice
import Grizzle.Sql.Print
import Grizzle.Sql.PlPgSql
import Grizzle.Program
import Grizzle.Ddl.Object
import Grizzle.Ddl.Objects
import Grizzle.Scalar.Registry
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Logical.Scan
import Grizzle.Logical.Write
import Grizzle.Logical.Program
import Grizzle.Logical.Build
import Grizzle.Check.Schema
import Grizzle.Check.Schema.SetWise
import Grizzle.Check.Catalogue
import Grizzle.Check.Program
import Grizzle.Schema.Env
import Grizzle.Check.Installation
import Grizzle.Check.Published
import Grizzle.Access.Endpoint
import Grizzle.Opt.Inclusion
import Grizzle.Opt.Passes
import Grizzle.Analysis.Bounds.Term
import Grizzle.Analysis.Cover
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.Entails
import Grizzle.Analysis.Index
import Grizzle.Plan.Node
import Grizzle.Plan.Select
import Grizzle.Plan.Rel
import Grizzle.Plan.Dml
import Grizzle.Plan.Statement
import Grizzle.Plan.Catalogue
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
       (LoadCase (copySpec ::: []) [] (MkCallFootprint 0 [] []) [] emptyMap)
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
-- JUDGE-BOUND: end-to-end compiler-pipeline invariant checks (Findings 1, 2, 3 + revert-kill for all 3 call sites)

-- Run through `Plan.Catalogue.planCatalogue` ONLY (stopping strictly BEFORE `Lower.Program`), returning the
-- `Outcome` of planning (plus a callback over `PlannedCatalogue` when planning succeeds).
planCatalogueOnly : (0 pg : Pg19Assumed) -> String
                 -> ((ls : LogicalSet) -> {0 ap : AccessProofs (SetRoster ls)}
                     -> PlannedCatalogue {r = SetRoster ls} (schemaOf ls) ap -> Outcome a)
                 -> Either String (Outcome a)
planCatalogueOnly pg raw inspect = case decodeInputBytes (bytesFromUtf8 raw) of
  NotDecoded u => Left ("decode error at " ++ printJsonPath u.path ++ ": " ++ u.message)
  Decoded inp => Right $
    andThen (checkInstallation pg Fresh authorsOnly inp) $ \ci =>
    andThen (entailConstraints (schemaOf (installationLogical ci)) (installationLogical ci)) $ \cpl =>
    andThen (proveAccess cpl (storagePlanOf (installationLogical ci)) (installationLogical ci)) $ \proofs =>
    andThen (spellingOf ci) $ \sp =>
    andThen (planCatalogue (installationLogical ci) proofs sp (indexName (schemaOf (installationLogical ci)))
               (noImports (schemaRoot (envOf (schemaOf (installationLogical ci))))) []) $ \(pc ** _) =>
    inspect (installationLogical ci) pc

expectPlanRefusedGZ0409 : (0 pg : Pg19Assumed) -> String -> String -> String -> String -> Either String ()
expectPlanRefusedGZ0409 pg label lawName relName raw =
  case planCatalogueOnly pg raw (\_, _ => Done ()) of
    Left err => Left (label ++ ": " ++ err)
    Right (Done ()) => Left (label ++ ": planCatalogue unexpectedly succeeded (expected GZ0409)")
    Right (Internal ice) => Left (label ++ ": planCatalogue returned ICE instead of GZ0409: " ++ renderDoc (iceDoc ice))
    Right (Refused rs) =>
      let allRs = neToList rs
          hit = any (\rf => case rf.kind of
                  ConstraintCheckReadsWhole (WholeConstraint c) _ rel UnpinnedScan =>
                    c.name.userNameText == lawName && rel.name.userNameText == relName
                  _ => False) allRs in
      if hit then Right ()
      else Left (label ++ ": expected GZ0409 ConstraintCheckReadsWhole(WholeConstraint " ++ lawName ++ ", " ++ relName ++ ", UnpinnedScan), got: "
                   ++ joinBy "; " (map (\rf => codeText (refusalCodeNumber rf.kind) ++ " " ++ renderDoc (refusalMessage rf)) allRs))

expectPlanRefusedTrigramGZ0409 : (0 pg : Pg19Assumed) -> String -> String -> String -> String -> Either String ()
expectPlanRefusedTrigramGZ0409 pg label lawName relName raw =
  case planCatalogueOnly pg raw (\_, _ => Done ()) of
    Left err => Left (label ++ ": " ++ err)
    Right (Done ()) => Left (label ++ ": planCatalogue unexpectedly succeeded (expected GZ0409 UnprovenTrigramNeedle)")
    Right (Internal ice) => Left (label ++ ": planCatalogue returned ICE instead of GZ0409: " ++ renderDoc (iceDoc ice))
    Right (Refused rs) =>
      let allRs = neToList rs
          hit = any (\rf => case rf.kind of
                  ConstraintCheckReadsWhole (WholeConstraint c) _ rel UnprovenTrigramNeedle =>
                    let msg = renderDoc (refusalMessage rf) in
                    c.name.userNameText == lawName && rel.name.userNameText == relName
                      && isInfixOf "3 consecutive ASCII alphanumeric" msg
                  _ => False) allRs in
      if hit then Right ()
      else Left (label ++ ": expected GZ0409 ConstraintCheckReadsWhole(WholeConstraint " ++ lawName ++ ", " ++ relName ++ ", UnprovenTrigramNeedle), got: "
                   ++ joinBy "; " (map (\rf => codeText (refusalCodeNumber rf.kind) ++ " " ++ renderDoc (refusalMessage rf)) allRs))

expectPlanRefusedKeyGZ0409 : (0 pg : Pg19Assumed) -> String -> String -> String -> String -> Either String ()
expectPlanRefusedKeyGZ0409 pg label keyRelName relName raw =
  case planCatalogueOnly pg raw (\_, _ => Done ()) of
    Left err => Left (label ++ ": " ++ err)
    Right (Done ()) => Left (label ++ ": planCatalogue unexpectedly succeeded (expected GZ0409 WholeRelationKey)")
    Right (Internal ice) => Left (label ++ ": planCatalogue returned ICE instead of GZ0409: " ++ renderDoc (iceDoc ice))
    Right (Refused rs) =>
      let allRs = neToList rs
          hit = any (\rf => case rf.kind of
                  ConstraintCheckReadsWhole (WholeRelationKey q) _ rel _ =>
                    q.name.userNameText == keyRelName && rel.name.userNameText == relName
                  _ => False) allRs in
      if hit then Right ()
      else Left (label ++ ": expected GZ0409 ConstraintCheckReadsWhole(WholeRelationKey " ++ keyRelName ++ ", " ++ relName ++ "), got: "
                   ++ joinBy "; " (map (\rf => codeText (refusalCodeNumber rf.kind) ++ " " ++ renderDoc (refusalMessage rf)) allRs))

expectPlanOkPinned : (0 pg : Pg19Assumed) -> String -> String -> Either String ()
expectPlanOkPinned pg label raw =
  case planCatalogueOnly pg raw (\_, pc =>
         let ws = plannedWrites pc
             nProbes = sum (map (\w => length (writeProbes w)) ws)
             anySeqAdv = any (\w => any (\pr => isInfixOf "SEQ_SCAN(" (printAdvice pr.probe.advice)) (writeProbes w)) ws in
         if nProbes == 0
           then Done (Left (label ++ ": expected >= 1 planned write probe"))
         else if anySeqAdv
           then Done (Left (label ++ ": planned write probe advises SEQ_SCAN"))
         else Done (Right ())) of
    Left err => Left (label ++ ": " ++ err)
    Right (Done res) => res
    Right other => Left (label ++ ": unexpectedly failed: " ++ failOf other)

expectPlanRefusedGZ0307 : (0 pg : Pg19Assumed) -> String -> String -> Either String ()
expectPlanRefusedGZ0307 pg label raw =
  case planCatalogueOnly pg raw (\_, _ => Done ()) of
    Left err => Left (label ++ ": " ++ err)
    Right (Done ()) => Left (label ++ ": planCatalogue unexpectedly succeeded (expected GZ0307 refusal)")
    Right (Internal ice) => Left (label ++ ": planCatalogue returned ICE: " ++ renderDoc (iceDoc ice))
    Right (Refused rs) =>
      let codes = map (\rf => codeText (refusalCodeNumber rf.kind)) (neToList rs) in
      if any (== "GZ0307") codes then Right ()
      else Left (label ++ ": expected GZ0307, got " ++ show codes)

-- Shared schema wrapper for judge-pin tests: relations, derived relations, constraints, and `addEv` inserting into `Ev`.
judgeSchemaDesc : String -> String -> String -> String -> String -> String
judgeSchemaDesc root extraRels constraints writeTarget writeTargetHeading =
  "{\"description\":{\"root\":\"" ++ root ++ "\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[" ++ constraints ++ "],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[{\"connections\":4,\"name\":\"app\",\"principals\":[\"writer\"],\"slaMillis\":1000}],\"name\":\"" ++ root ++ "\",\"policies\":[{\"principal\":\"writer\",\"relation\":\"" ++ writeTarget ++ "\",\"rows\":{\"kind\":\"all\"}}],\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"writer\",\"opens\":[],\"reads\":[],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[\"addRow\"]}],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[" ++ extraRels ++ "],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[{\"expected\":[],\"gates\":[],\"mode\":\"call\",\"name\":\"addRow\",\"outcome\":[],\"params\":[{\"name\":\"rows\",\"type\":{\"heading\":[" ++ writeTargetHeading ++ "],\"kind\":\"relation\"}}],\"reads\":[],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"kind\":\"param\",\"name\":\"rows\"}}],\"op\":\"insert\",\"target\":{\"kind\":\"relation\",\"name\":\"" ++ writeTarget ++ "\"}}],\"lets\":[]}]}],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

intAttr : String -> String
intAttr n = "{\"name\":\"" ++ n ++ "\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}}"

intField : String -> String
intField n = "{\"name\":\"" ++ n ++ "\",\"type\":{\"kind\":\"int8\"}}"

boolAttr : String -> String
boolAttr n = "{\"name\":\"" ++ n ++ "\",\"type\":{\"kind\":\"bool\"},\"writing\":{\"kind\":\"caller\"}}"

tsAttr : String -> String
tsAttr n = "{\"name\":\"" ++ n ++ "\",\"type\":{\"kind\":\"timestamp\"},\"writing\":{\"kind\":\"caller\"}}"

baseRelJson : String -> List String -> List String -> String
baseRelJson n keys attrs =
  "{\"definition\":{\"attributes\":[" ++ joinBy "," attrs ++ "],\"key\":[" ++ joinBy "," (map (\k => "\"" ++ k ++ "\"") keys) ++ "],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"" ++ n ++ "\"}"

-- Finding 3 + planProbeStmtMemo revert-kill: ungrouped sum(balance) over constant-filtered Account[kind = 1].
finding3UngroupedDesc : String
finding3UngroupedDesc =
  let acc = baseRelJson "Account" ["id", "kind"] [intAttr "balance", intAttr "id", intAttr "kind"]
      tr = baseRelJson "Transfer" ["id"] [intAttr "amount", intAttr "id"]
      kt = "{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"kind\",\"value\":{\"kind\":\"literal\",\"value\":{\"integer\":\"1\",\"kind\":\"integer\"}}}],\"source\":{\"kind\":\"relation\",\"name\":\"Account\"}}],\"projection\":[{\"head\":{\"arg\":{\"atom\":0,\"attribute\":\"balance\",\"kind\":\"attribute\"},\"fn\":\"max\",\"kind\":\"aggregate\"},\"name\":\"total\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"total\",\"type\":{\"kind\":\"int8\"}}],\"key\":{\"kind\":\"inferred\"},\"kind\":\"derived\"},\"name\":\"KindTotal\"}"
      law = "{\"disclosure\":\"disclosed\",\"name\":\"TotalCap\",\"rule\":{\"kind\":\"denial\",\"violations\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Transfer\"}},{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"KindTotal\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[{\"kind\":\"compare\",\"left\":{\"args\":[{\"atom\":1,\"attribute\":\"total\",\"kind\":\"attribute\"},{\"atom\":0,\"attribute\":\"amount\",\"kind\":\"attribute\"}],\"fn\":\"add\",\"kind\":\"compute\"},\"op\":\"gt\",\"right\":{\"kind\":\"literal\",\"value\":{\"integer\":\"1000\",\"kind\":\"integer\"}}}]}],\"kind\":\"rules\"}}}"
   in judgeSchemaDesc "LawUngrouped" (joinBy "," [tr, acc, kt]) law "Transfer" (joinBy "," [intField "amount", intField "id"])

-- Bypass 1: k = 0 AND x <> Ev.id (CmpNe must NOT pin T).
bypass1NeDesc : String
bypass1NeDesc =
  let t = baseRelJson "T" ["id", "k"] [intAttr "id", intAttr "k", intAttr "x"]
      ev = baseRelJson "Ev" ["id"] [intAttr "id"]
      law = "{\"disclosure\":\"disclosed\",\"name\":\"NeBypass\",\"rule\":{\"kind\":\"denial\",\"violations\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"k\",\"value\":{\"kind\":\"literal\",\"value\":{\"integer\":\"0\",\"kind\":\"integer\"}}}],\"source\":{\"kind\":\"relation\",\"name\":\"T\"}},{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Ev\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":1,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[{\"kind\":\"compare\",\"left\":{\"atom\":0,\"attribute\":\"x\",\"kind\":\"attribute\"},\"op\":\"ne\",\"right\":{\"atom\":1,\"attribute\":\"id\",\"kind\":\"attribute\"}}]}],\"kind\":\"rules\"}}}"
   in judgeSchemaDesc "BypassNe" (joinBy "," [t, ev]) law "Ev" (intField "id")

-- Bypass 2: k = 0 OR id = Ev.id (pin under OR must NOT pin T).
bypass2OrDesc : String
bypass2OrDesc =
  let t = baseRelJson "T" ["id", "k"] [intAttr "id", intAttr "k"]
      ev = baseRelJson "Ev" ["id"] [intAttr "id"]
      law = "{\"disclosure\":\"disclosed\",\"name\":\"OrBypass\",\"rule\":{\"kind\":\"denial\",\"violations\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"T\"}},{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Ev\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":1,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[{\"args\":[{\"kind\":\"compare\",\"left\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"},\"op\":\"eq\",\"right\":{\"atom\":1,\"attribute\":\"id\",\"kind\":\"attribute\"}},{\"kind\":\"compare\",\"left\":{\"atom\":0,\"attribute\":\"k\",\"kind\":\"attribute\"},\"op\":\"eq\",\"right\":{\"kind\":\"literal\",\"value\":{\"integer\":\"0\",\"kind\":\"integer\"}}}],\"kind\":\"or\"}]}],\"kind\":\"rules\"}}}"
   in judgeSchemaDesc "BypassOr" (joinBy "," [t, ev]) law "Ev" (intField "id")

-- Bypass 3: k = 0 AND at < now() (bare transactionTime must NOT pin T).
bypass3NowDesc : String
bypass3NowDesc =
  let t = baseRelJson "T" ["id", "k"] [tsAttr "at", intAttr "id", intAttr "k"]
      ev = baseRelJson "Ev" ["id"] [intAttr "id"]
      law = "{\"disclosure\":\"disclosed\",\"name\":\"NowBypass\",\"rule\":{\"kind\":\"denial\",\"violations\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"k\",\"value\":{\"kind\":\"literal\",\"value\":{\"integer\":\"0\",\"kind\":\"integer\"}}}],\"source\":{\"kind\":\"relation\",\"name\":\"T\"}},{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Ev\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":1,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[{\"kind\":\"compare\",\"left\":{\"atom\":0,\"attribute\":\"at\",\"kind\":\"attribute\"},\"op\":\"lt\",\"right\":{\"kind\":\"transactionTime\"}}]}],\"kind\":\"rules\"}}}"
   in judgeSchemaDesc "BypassNow" (joinBy "," [t, ev]) law "Ev" (intField "id")

-- Bypass 4: GROUP BY g HAVING count(*) > Ev.id (aggregate-only join predicate cannot push past GROUP BY).
bypass4HavingDesc : String
bypass4HavingDesc =
  let t = baseRelJson "T" ["g", "id", "k"] [intAttr "g", intAttr "id", intAttr "k"]
      ev = baseRelJson "Ev" ["id"] [intAttr "id"]
      grp = "{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"k\",\"value\":{\"kind\":\"literal\",\"value\":{\"integer\":\"0\",\"kind\":\"integer\"}}}],\"source\":{\"kind\":\"relation\",\"name\":\"T\"}}],\"projection\":[{\"head\":{\"kind\":\"count\"},\"name\":\"cnt\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"g\",\"kind\":\"attribute\"}},\"name\":\"g\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"cnt\",\"type\":{\"kind\":\"int8\"}},{\"name\":\"g\",\"type\":{\"kind\":\"int8\"}}],\"key\":{\"attributes\":[\"g\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"GroupedT\"}"
      law = "{\"disclosure\":\"disclosed\",\"name\":\"HavingBypass\",\"rule\":{\"kind\":\"denial\",\"violations\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Ev\"}},{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"GroupedT\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[{\"kind\":\"compare\",\"left\":{\"atom\":1,\"attribute\":\"cnt\",\"kind\":\"attribute\"},\"op\":\"gt\",\"right\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}}]}],\"kind\":\"rules\"}}}"
   in judgeSchemaDesc "BypassHaving" (joinBy "," [t, ev, grp]) law "Ev" (intField "id")

-- Bypass 5: Cross join FROM T[k = 0], Ev (no join predicate connecting T to delta).
bypass5CrossDesc : String
bypass5CrossDesc =
  let t = baseRelJson "T" ["id", "k"] [intAttr "id", intAttr "k"]
      ev = baseRelJson "Ev" ["id"] [intAttr "id"]
      law = "{\"disclosure\":\"disclosed\",\"name\":\"CrossBypass\",\"rule\":{\"kind\":\"denial\",\"violations\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"k\",\"value\":{\"kind\":\"literal\",\"value\":{\"integer\":\"0\",\"kind\":\"integer\"}}}],\"source\":{\"kind\":\"relation\",\"name\":\"T\"}},{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Ev\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":1,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"}}}"
   in judgeSchemaDesc "BypassCross" (joinBy "," [t, ev]) law "Ev" (intField "id")

-- Bypass 6: Antijoin against delta (`T[k = 0] ▷ Ev[id = T.id]` beside written `Trig`).
bypass6AntiDeltaDesc : String
bypass6AntiDeltaDesc =
  let t = baseRelJson "T" ["id", "k"] [intAttr "id", intAttr "k"]
      ev = baseRelJson "Ev" ["id"] [intAttr "id"]
      law = "{\"disclosure\":\"disclosed\",\"name\":\"AntiDeltaBypass\",\"rule\":{\"kind\":\"denial\",\"violations\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"k\",\"value\":{\"kind\":\"literal\",\"value\":{\"integer\":\"0\",\"kind\":\"integer\"}}}],\"source\":{\"kind\":\"relation\",\"name\":\"T\"}},{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Ev\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":1,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}}],\"kind\":\"antijoin\",\"source\":{\"kind\":\"relation\",\"name\":\"Ev\"}}]}],\"kind\":\"rules\"}}}"
   in judgeSchemaDesc "BypassAntiDelta" (joinBy "," [t, ev]) law "Ev" (intField "id")

-- Bypass 7a: Unpinned 2-table closed LIMIT 1 SharedTest (`EXISTS (Config[mode=1, frozen] ⋈ ConfigFlag[mode=1, active])`).
bypass7aClosedLimit1Desc : String
bypass7aClosedLimit1Desc =
  let cfg = baseRelJson "Config" ["id", "mode"] [boolAttr "frozen", intAttr "id", intAttr "mode"]
      flg = baseRelJson "ConfigFlag" ["id", "mode"] [boolAttr "active", intAttr "id", intAttr "mode"]
      ev = baseRelJson "Ev" ["id"] [intAttr "id"]
      frz = "{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"frozen\",\"value\":{\"kind\":\"literal\",\"value\":{\"boolean\":true,\"kind\":\"boolean\"}}},{\"attribute\":\"mode\",\"value\":{\"kind\":\"literal\",\"value\":{\"integer\":\"1\",\"kind\":\"integer\"}}}],\"source\":{\"kind\":\"relation\",\"name\":\"Config\"}},{\"bindings\":[{\"attribute\":\"active\",\"value\":{\"kind\":\"literal\",\"value\":{\"boolean\":true,\"kind\":\"boolean\"}}},{\"attribute\":\"id\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},{\"attribute\":\"mode\",\"value\":{\"kind\":\"literal\",\"value\":{\"integer\":\"1\",\"kind\":\"integer\"}}}],\"source\":{\"kind\":\"relation\",\"name\":\"ConfigFlag\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int8\"}}],\"key\":{\"attributes\":[\"id\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"FrozenCheck\"}"
      law = "{\"disclosure\":\"disclosed\",\"name\":\"NoFrozenWrites\",\"rule\":{\"kind\":\"denial\",\"violations\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Ev\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[{\"bindings\":[],\"kind\":\"semijoin\",\"source\":{\"kind\":\"relation\",\"name\":\"FrozenCheck\"}}]}],\"kind\":\"rules\"}}}"
   in judgeSchemaDesc "BypassLim1Multi" (joinBy "," [flg, cfg, ev, frz]) law "Ev" (intField "id")

-- Bypass 7b: Unpinned 1-table closed existence test (`EXISTS Config[mode=1, frozen]` -> ConstProbe.BySeek).
bypass7bClosedSingleDesc : String
bypass7bClosedSingleDesc =
  let cfg = baseRelJson "Config" ["id", "mode"] [boolAttr "frozen", intAttr "id", intAttr "mode"]
      ev = baseRelJson "Ev" ["id"] [intAttr "id"]
      law = "{\"disclosure\":\"disclosed\",\"name\":\"NoFrozenSingle\",\"rule\":{\"kind\":\"denial\",\"violations\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Ev\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[{\"bindings\":[{\"attribute\":\"frozen\",\"value\":{\"kind\":\"literal\",\"value\":{\"boolean\":true,\"kind\":\"boolean\"}}},{\"attribute\":\"mode\",\"value\":{\"kind\":\"literal\",\"value\":{\"integer\":\"1\",\"kind\":\"integer\"}}}],\"kind\":\"semijoin\",\"source\":{\"kind\":\"relation\",\"name\":\"Config\"}}]}],\"kind\":\"rules\"}}}"
   in judgeSchemaDesc "BypassLim1One" (joinBy "," [cfg, ev]) law "Ev" (intField "id")

-- Bypass 7c (positive control): constant-bounded closed existence test (`EXISTS Config[id=1, frozen]`, `id` is PK).
bypass7cClosedConstOkDesc : String
bypass7cClosedConstOkDesc =
  let cfg = baseRelJson "Config" ["id"] [boolAttr "frozen", intAttr "id"]
      ev = baseRelJson "Ev" ["id"] [intAttr "id"]
      law = "{\"disclosure\":\"disclosed\",\"name\":\"NoFrozenPk\",\"rule\":{\"kind\":\"denial\",\"violations\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Ev\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[{\"bindings\":[{\"attribute\":\"frozen\",\"value\":{\"kind\":\"literal\",\"value\":{\"boolean\":true,\"kind\":\"boolean\"}}},{\"attribute\":\"id\",\"value\":{\"kind\":\"literal\",\"value\":{\"integer\":\"1\",\"kind\":\"integer\"}}}],\"kind\":\"semijoin\",\"source\":{\"kind\":\"relation\",\"name\":\"Config\"}}]}],\"kind\":\"rules\"}}}"
   in judgeSchemaDesc "BypassLim1PkOk" (joinBy "," [cfg, ev]) law "Ev" (intField "id")

-- Bypass 8 (Finding 2): wide (>8-rel) judge with `Session[k = 0, expiresAt > now()]` (index on `(k, sid)`, none on
-- `expiresAt`), joined across R1..R8 to delta `Ev`: must compile cleanly with ZERO unpinned CTEs and `Session` pinned
-- from `Ev` (NOT materialized as a standalone `Session ⋈ R1 ⋈ R2` CTE!).
bypass8WideNowDesc : String
bypass8WideNowDesc =
  let sess = baseRelJson "Session" ["k", "sid"] [tsAttr "expiresAt", intAttr "k", intAttr "sid", intAttr "uid"]
      r1 = baseRelJson "R1" ["sid"] [intAttr "a1", intAttr "sid"]
      r2 = baseRelJson "R2" ["a1"] [intAttr "a1", intAttr "a2"]
      r3 = baseRelJson "R3" ["a2"] [intAttr "a2", intAttr "a3"]
      r4 = baseRelJson "R4" ["a3"] [intAttr "a3", intAttr "a4"]
      r5 = baseRelJson "R5" ["a4"] [intAttr "a4", intAttr "a5"]
      r6 = baseRelJson "R6" ["a5"] [intAttr "a5", intAttr "a6"]
      r7 = baseRelJson "R7" ["a6"] [intAttr "a6", intAttr "a7"]
      r8 = baseRelJson "R8" ["a7"] [intAttr "a7", intAttr "a8"]
      ev = baseRelJson "Ev" ["a8", "eid"] [intAttr "a8", intAttr "eid"]
      atoms = joinBy ","
        [ "{\"bindings\":[{\"attribute\":\"k\",\"value\":{\"kind\":\"literal\",\"value\":{\"integer\":\"0\",\"kind\":\"integer\"}}}],\"source\":{\"kind\":\"relation\",\"name\":\"Session\"}}"
        , "{\"bindings\":[{\"attribute\":\"sid\",\"value\":{\"atom\":0,\"attribute\":\"sid\",\"kind\":\"attribute\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"R1\"}}"
        , "{\"bindings\":[{\"attribute\":\"a1\",\"value\":{\"atom\":1,\"attribute\":\"a1\",\"kind\":\"attribute\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"R2\"}}"
        , "{\"bindings\":[{\"attribute\":\"a2\",\"value\":{\"atom\":2,\"attribute\":\"a2\",\"kind\":\"attribute\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"R3\"}}"
        , "{\"bindings\":[{\"attribute\":\"a3\",\"value\":{\"atom\":3,\"attribute\":\"a3\",\"kind\":\"attribute\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"R4\"}}"
        , "{\"bindings\":[{\"attribute\":\"a4\",\"value\":{\"atom\":4,\"attribute\":\"a4\",\"kind\":\"attribute\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"R5\"}}"
        , "{\"bindings\":[{\"attribute\":\"a5\",\"value\":{\"atom\":5,\"attribute\":\"a5\",\"kind\":\"attribute\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"R6\"}}"
        , "{\"bindings\":[{\"attribute\":\"a6\",\"value\":{\"atom\":6,\"attribute\":\"a6\",\"kind\":\"attribute\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"R7\"}}"
        , "{\"bindings\":[{\"attribute\":\"a7\",\"value\":{\"atom\":7,\"attribute\":\"a7\",\"kind\":\"attribute\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"R8\"}}"
        , "{\"bindings\":[{\"attribute\":\"a8\",\"value\":{\"atom\":8,\"attribute\":\"a8\",\"kind\":\"attribute\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Ev\"}}" ]
      law = "{\"disclosure\":\"disclosed\",\"name\":\"WideNowLaw\",\"rule\":{\"kind\":\"denial\",\"violations\":{\"arms\":[{\"atoms\":[" ++ atoms ++ "],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"uid\",\"kind\":\"attribute\"}},\"name\":\"uid\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":9,\"attribute\":\"eid\",\"kind\":\"attribute\"}},\"name\":\"eid\"}],\"selection\":[{\"kind\":\"compare\",\"left\":{\"atom\":0,\"attribute\":\"expiresAt\",\"kind\":\"attribute\"},\"op\":\"gt\",\"right\":{\"kind\":\"transactionTime\"}}]}],\"kind\":\"rules\"}}}"
   in judgeSchemaDesc "BypassWideNow" (joinBy "," [r2, r1, r3, r4, r5, r6, r7, r8, ev, sess]) law "Ev" (joinBy "," [intField "a8", intField "eid"])

lockingStmtKillDesc : String
lockingStmtKillDesc =
  let acc = baseRelJson "Account" ["id", "kind"] [intAttr "balance", intAttr "id", intAttr "kind"]
      kt = "{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"kind\",\"value\":{\"kind\":\"literal\",\"value\":{\"integer\":\"1\",\"kind\":\"integer\"}}}],\"source\":{\"kind\":\"relation\",\"name\":\"Account\"}}],\"projection\":[{\"head\":{\"arg\":{\"atom\":0,\"attribute\":\"balance\",\"kind\":\"attribute\"},\"fn\":\"max\",\"kind\":\"aggregate\"},\"name\":\"total\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"total\",\"type\":{\"kind\":\"int8\"}}],\"key\":{\"kind\":\"inferred\"},\"kind\":\"derived\"},\"name\":\"KindTotal\"}"
      parent = "{\"definition\":{\"attributes\":[" ++ intAttr "id" ++ "," ++ intAttr "kind" ++ "],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"kind\":\"mutable\",\"lockGroup\":\"ParGrp\"}},\"name\":\"Parent\"}"
      child = baseRelJson "Child" ["id"] [boolAttr "active", intAttr "id", intAttr "pid"]
      inc = "{\"disclosure\":\"disclosed\",\"name\":\"ChildInParent\",\"rule\":{\"from\":{\"relation\":\"Child\",\"terms\":[{\"attribute\":\"pid\",\"kind\":\"attribute\"}],\"where\":[{\"kind\":\"compare\",\"left\":{\"attribute\":\"active\",\"kind\":\"field\"},\"op\":\"eq\",\"right\":{\"kind\":\"literal\",\"value\":{\"boolean\":true,\"kind\":\"boolean\"}}}]},\"kind\":\"inclusion\",\"to\":{\"relation\":\"Parent\",\"terms\":[{\"attribute\":\"id\",\"kind\":\"attribute\"}],\"where\":[{\"kind\":\"compare\",\"left\":{\"attribute\":\"kind\",\"kind\":\"field\"},\"op\":\"eq\",\"right\":{\"kind\":\"literal\",\"value\":{\"integer\":\"1\",\"kind\":\"integer\"}}}]}}}"
      insBody = "{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"KindTotal\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"literal\",\"value\":{\"boolean\":true,\"kind\":\"boolean\"}}},\"name\":\"active\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"cid\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"pid\"}},\"name\":\"pid\"}],\"selection\":[{\"kind\":\"compare\",\"left\":{\"atom\":0,\"attribute\":\"total\",\"kind\":\"attribute\"},\"op\":\"gt\",\"right\":{\"kind\":\"literal\",\"value\":{\"integer\":\"1000\",\"kind\":\"integer\"}}}]}],\"kind\":\"rules\"}"
      insProg = "{\"expected\":[],\"gates\":[],\"mode\":\"call\",\"name\":\"addChild\",\"outcome\":[],\"params\":[{\"name\":\"cid\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int8\"}}},{\"name\":\"pid\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int8\"}}}],\"reads\":[],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"body\":" ++ insBody ++ ",\"kind\":\"expr\"}}],\"op\":\"insert\",\"target\":{\"kind\":\"relation\",\"name\":\"Child\"}}],\"lets\":[]}]}"
   in "{\"description\":{\"root\":\"LockKill\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[" ++ inc ++ "],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[{\"firstInsert\":\"any\",\"key\":[{\"name\":\"id\",\"type\":{\"kind\":\"int8\"}}],\"locking\":{\"kind\":\"keyed\"},\"name\":\"ParGrp\",\"retention\":{\"kind\":\"kept\"}}],\"loginRoles\":[{\"connections\":4,\"name\":\"app\",\"principals\":[\"writer\"],\"slaMillis\":1000}],\"name\":\"LockKill\",\"policies\":[{\"principal\":\"writer\",\"relation\":\"Account\",\"rows\":{\"kind\":\"all\"}},{\"principal\":\"writer\",\"relation\":\"Child\",\"rows\":{\"kind\":\"all\"}},{\"principal\":\"writer\",\"relation\":\"Parent\",\"rows\":{\"kind\":\"all\"}}],\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"writer\",\"opens\":[],\"reads\":[],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[\"addChild\"]}],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[" ++ joinBy "," [child, acc, parent, kt] ++ "],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[" ++ insProg ++ "],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

-- Revert-kill for `Plan.Catalogue.lockingStmt`: directly exercises `Plan.Catalogue.lockingStmt` on a real checked
-- installation (`LockKill`, with mutable `Parent` in `ParGrp` and selected inclusion `ChildInParent`) with an
-- unpinned constant-filtered `ProbeReady` (`Account[kind = 1]`): `lockingStmt`'s `checkJudgePin` call MUST refuse
-- `GZ0409` naming `ChildInParent` and `Account` BEFORE `Lower.Program`, so reverting `lockingStmt`'s check fails!
checkLockingStmtRevertKill : (0 pg : Pg19Assumed) -> Either String ()
checkLockingStmtRevertKill pg = case decodeInputBytes (bytesFromUtf8 lockingStmtKillDesc) of
  NotDecoded u => Left ("lockingStmt-kill decode error at " ++ printJsonPath u.path ++ ": " ++ u.message)
  Decoded inp =>
    case runKill inp of
      Done () => Left "lockingStmt-kill: lockingStmt unexpectedly succeeded (expected GZ0409)"
      Internal ice => Left ("lockingStmt-kill: lockingStmt returned ICE instead of GZ0409: " ++ renderDoc (iceDoc ice))
      Refused rs =>
        let allRs = neToList rs
            hit = any (\rf => case rf.kind of
                    ConstraintCheckReadsWhole (WholeConstraint c) _ rel UnpinnedScan =>
                      c.name.userNameText == "ChildInParent" && rel.name.userNameText == "Account"
                    _ => False) allRs in
        if hit then Right ()
        else Left ("lockingStmt-kill: expected GZ0409 ConstraintCheckReadsWhole(ChildInParent, Account), got: "
                     ++ joinBy "; " (map (\rf => codeText (refusalCodeNumber rf.kind) ++ " " ++ renderDoc (refusalMessage rf)) allRs))
  where
    findRel : (cs : CheckedSchema) -> String -> Maybe (Decl (envOf cs) KRelation)
    findRel cs target = find (\d => (declName (envOf cs) d).name.userNameText == target) (declarations (envOf cs) KRelation)

    firstWrite : List (LogicalProgram r) -> Maybe (WriteIR r)
    firstWrite [] = Nothing
    firstWrite (WriteLogical w :: _) = Just w
    firstWrite (ReadLogical _ :: rest) = firstWrite rest

    eqInt8Of : {0 r : Roster} -> {0 ctx : List (Heading r)} -> Expr {r} ctx TyInt8 -> Expr {r} ctx TyInt8 -> Expr {r} ctx TyBool
    eqInt8Of a b = EApply (FnCompare CmpEq TyInt8) (ArgCons a (ArgCons b ArgNil))

    runKill : CompileInput -> Outcome ()
    runKill inp =
      andThen (checkInstallation pg Fresh authorsOnly inp) $ \ci =>
      let sz = catalogueEnv (declaredCallBounds (schemaOf (installationLogical ci))) (map extentOf (relationsIR (installationLogical ci)))
          facts = MkOptFacts sz AnyTransaction [] in
      andThen (dependenciesOf (schemaOf (installationLogical ci))) $ \deps =>
      andThen (spellingOf ci) $ \sp =>
      case (findRel (schemaOf (installationLogical ci)) "Parent", findRel (schemaOf (installationLogical ci)) "Account", firstWrite (logicalPrograms (installationLogical ci)), declarations (envOf (schemaOf (installationLogical ci))) KConstraint) of
        (Just par, Just acc, Just w, cDecl :: _) =>
          case lookupColNamed (heading (envOf (schemaOf (installationLogical ci))) acc) (Authored (identLit (userNameLit "kind"))) of
            ColFound TyInt8 ciKind =>
              let unpRel = mkJoin (heading (envOf (schemaOf (installationLogical ci))) acc)
                             (AtomsSnoc AtomsNil (AtomRel (relRef (schemaOf (installationLogical ci)) acc)))
                             [eqInt8Of (ECol (MkRowIx 0 Refl) ciKind) (ELit TyInt8 (LitInteger 1))]
                             (identityProj {ctx = []} (heading (envOf (schemaOf (installationLogical ci))) acc)) BagHead in
              andThen (writeTerm (schemaOf (installationLogical ci)) facts deps noScans w.path w.at unpRel) $ \qt =>
              case primaryKey (schemaOf (installationLogical ci)) par of
                MkNonEmpty pkCol _ =>
                  let pSeek = MkSeekDemand par [pkCol] NoRange [] TargetRow w.path w.at [] BtreeSeek in
                  andThen (planIndexes (schemaOf (installationLogical ci)) deps (qt.demands ++ [pSeek])) $ \(MkPlanned ixp seeks) =>
                  andThen (namesOf (indexName (schemaOf (installationLogical ci))) ixp.indexes) $ \names =>
                  let (mine, psks) = splitSeeks {xs = qt.demands} {ys = [pSeek]} seeks in
                  case psks of
                    Grizzle.Analysis.Index.(::) psk _ =>
                      mapOutcome (\_ => ())
                        (lockingStmt emptyPlanMemo names sp emptyMap sz w []
                           (MkProbeReady (declaredRef (schemaOf (installationLogical ci)) cDecl)
                              (declName (envOf (schemaOf (installationLogical ci))) acc)
                              (heading (envOf (schemaOf (installationLogical ci))) acc) qt ReadsPlainly)
                           mine par
                           (MkNonEmpty (1, 0) []) (MkNonEmpty 0 []) EveryRowIR ShareLock psk
                           (\_ => Done (ArrivingRows (colIdent (identLit (userNameLit "id")) ::: []), [])))
                    Lost _ => Internal (MkIce InTestDriver (WasEmpty (EmptyOf MProbe) WholeInstallation))
            _ => Internal (MkIce InTestDriver (WasEmpty (EmptyOf MColumn) WholeInstallation))
        _ => Internal (MkIce InTestDriver (WasEmpty (EmptyOf MWrite) WholeInstallation))

-- Real call-site revert-kill for `Plan.Catalogue.lockingStmt`: derived child `UnpinnedChild = Child ⋈ Account[kind = 1]`
-- constrained by inclusion `ChildInParent` into mutable `Parent` (`ParGrp`) goes through `planCatalogue -> planLocked ->
-- lockingStmt -> checkJudgePin` end-to-end and must refuse `GZ0409` naming `ChildInParent` and `Account`.
lockingStmtRealDesc : String
lockingStmtRealDesc =
  let acc = baseRelJson "Account" ["id", "kind"] [intAttr "balance", intAttr "id", intAttr "kind"]
      parent = "{\"definition\":{\"attributes\":[" ++ intAttr "id" ++ "," ++ intAttr "kind" ++ "],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"kind\":\"mutable\",\"lockGroup\":\"ParGrp\"}},\"name\":\"Parent\"}"
      child = baseRelJson "Child" ["id"] [intAttr "id", intAttr "pid"]
      uChild = "{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Child\"}},{\"bindings\":[{\"attribute\":\"kind\",\"value\":{\"kind\":\"literal\",\"value\":{\"integer\":\"1\",\"kind\":\"integer\"}}}],\"source\":{\"kind\":\"relation\",\"name\":\"Account\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"pid\",\"kind\":\"attribute\"}},\"name\":\"pid\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int8\"}},{\"name\":\"pid\",\"type\":{\"kind\":\"int8\"}}],\"key\":{\"kind\":\"inferred\"},\"kind\":\"derived\"},\"name\":\"UnpinnedChild\"}"
      inc = "{\"disclosure\":\"disclosed\",\"name\":\"ChildInParent\",\"rule\":{\"from\":{\"relation\":\"UnpinnedChild\",\"terms\":[{\"attribute\":\"pid\",\"kind\":\"attribute\"}],\"where\":[]},\"kind\":\"inclusion\",\"to\":{\"relation\":\"Parent\",\"terms\":[{\"attribute\":\"id\",\"kind\":\"attribute\"}],\"where\":[{\"kind\":\"compare\",\"left\":{\"attribute\":\"kind\",\"kind\":\"field\"},\"op\":\"eq\",\"right\":{\"kind\":\"literal\",\"value\":{\"integer\":\"1\",\"kind\":\"integer\"}}}]}}}"
      insProg = "{\"expected\":[],\"gates\":[],\"mode\":\"call\",\"name\":\"addChild\",\"outcome\":[],\"params\":[{\"name\":\"rows\",\"type\":{\"heading\":[" ++ intField "id" ++ "," ++ intField "pid" ++ "],\"kind\":\"relation\"}}],\"reads\":[],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"kind\":\"param\",\"name\":\"rows\"}}],\"op\":\"insert\",\"target\":{\"kind\":\"relation\",\"name\":\"Child\"}}],\"lets\":[]}]}"
   in "{\"description\":{\"root\":\"LockReal\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[" ++ inc ++ "],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[{\"firstInsert\":\"any\",\"key\":[{\"name\":\"id\",\"type\":{\"kind\":\"int8\"}}],\"locking\":{\"kind\":\"keyed\"},\"name\":\"ParGrp\",\"retention\":{\"kind\":\"kept\"}}],\"loginRoles\":[{\"connections\":4,\"name\":\"app\",\"principals\":[\"writer\"],\"slaMillis\":1000}],\"name\":\"LockReal\",\"policies\":[{\"principal\":\"writer\",\"relation\":\"Child\",\"rows\":{\"kind\":\"all\"}}],\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"writer\",\"opens\":[],\"reads\":[],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[\"addChild\"]}],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[" ++ joinBy "," (sort [acc, child, parent, uChild]) ++ "],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[" ++ insProg ++ "],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

-- Blocking #1 (a): constant-keyed lookup chain `Transfer(t) ⋈ Config[id=1](c) ⋈ Tier[id=c.tier](tr) where t.amount > tr.cap`
-- under a batch write (`rows: tuplesOf(Transfer)`): MUST compile cleanly with 0 unpinned blocks (never ICE).
constChainOkDesc : String
constChainOkDesc =
  let cfg = baseRelJson "Config" ["id"] [intAttr "id", intAttr "tier"]
      tier = baseRelJson "Tier" ["id"] [intAttr "cap", intAttr "id"]
      tr = baseRelJson "Transfer" ["id"] [intAttr "amount", intAttr "id"]
      law = "{\"disclosure\":\"disclosed\",\"name\":\"TransferCap\",\"rule\":{\"kind\":\"denial\",\"violations\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Transfer\"}},{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"kind\":\"literal\",\"value\":{\"integer\":\"1\",\"kind\":\"integer\"}}}],\"source\":{\"kind\":\"relation\",\"name\":\"Config\"}},{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"atom\":1,\"attribute\":\"tier\",\"kind\":\"attribute\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Tier\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[{\"kind\":\"compare\",\"left\":{\"atom\":0,\"attribute\":\"amount\",\"kind\":\"attribute\"},\"op\":\"gt\",\"right\":{\"atom\":2,\"attribute\":\"cap\",\"kind\":\"attribute\"}}]}],\"kind\":\"rules\"}}}"
   in judgeSchemaDesc "ConstChainOk" (joinBy "," (sort [cfg, tier, tr])) law "Transfer" (joinBy "," [intField "amount", intField "id"])

-- Blocking #1 (b): lateral variant `(Ev ⋈ Config[id=1]) ⋈_L TCap[id=Config.tid]` (grouped derived relation over T):
-- MUST compile cleanly with 0 unpinned blocks (never ICE).
constLatGroupedOkDesc : String
constLatGroupedOkDesc =
  let cfg = baseRelJson "Config" ["id"] [intAttr "id", intAttr "tid"]
      t = baseRelJson "T" ["id"] [intAttr "cap", intAttr "id"]
      ev = baseRelJson "Ev" ["id"] [intAttr "amount", intAttr "id"]
      tcap = "{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"T\"}}],\"projection\":[" ++ joinBy "," (sort ["{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}", "{\"head\":{\"arg\":{\"atom\":0,\"attribute\":\"cap\",\"kind\":\"attribute\"},\"fn\":\"max\",\"kind\":\"aggregate\"},\"name\":\"maxCap\"}"]) ++ "],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int8\"}},{\"name\":\"maxCap\",\"type\":{\"kind\":\"int8\"}}],\"key\":{\"attributes\":[\"id\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"TCap\"}"
      law = "{\"disclosure\":\"disclosed\",\"name\":\"LatCap\",\"rule\":{\"kind\":\"denial\",\"violations\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Ev\"}},{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"kind\":\"literal\",\"value\":{\"integer\":\"1\",\"kind\":\"integer\"}}}],\"source\":{\"kind\":\"relation\",\"name\":\"Config\"}},{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"atom\":1,\"attribute\":\"tid\",\"kind\":\"attribute\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"TCap\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[{\"kind\":\"compare\",\"left\":{\"atom\":0,\"attribute\":\"amount\",\"kind\":\"attribute\"},\"op\":\"gt\",\"right\":{\"atom\":2,\"attribute\":\"maxCap\",\"kind\":\"attribute\"}}]}],\"kind\":\"rules\"}}}"
   in judgeSchemaDesc "ConstLatOk" (joinBy "," (sort [cfg, ev, t, tcap])) law "Ev" (joinBy "," [intField "amount", intField "id"])

-- Blocking #1 (b2): semijoin variant `(Ev ⋈ Config[id=1]) ⋉ T[id=Config.tid]`: MUST compile cleanly (never ICE).
constSemiOkDesc : String
constSemiOkDesc =
  let cfg = baseRelJson "Config" ["id"] [intAttr "id", intAttr "tid"]
      t = baseRelJson "T" ["id"] [boolAttr "active", intAttr "id"]
      ev = baseRelJson "Ev" ["id"] [intAttr "id"]
      law = "{\"disclosure\":\"disclosed\",\"name\":\"SemiConst\",\"rule\":{\"kind\":\"denial\",\"violations\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Ev\"}},{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"kind\":\"literal\",\"value\":{\"integer\":\"1\",\"kind\":\"integer\"}}}],\"source\":{\"kind\":\"relation\",\"name\":\"Config\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[{\"bindings\":[{\"attribute\":\"active\",\"value\":{\"kind\":\"literal\",\"value\":{\"boolean\":true,\"kind\":\"boolean\"}}},{\"attribute\":\"id\",\"value\":{\"atom\":1,\"attribute\":\"tid\",\"kind\":\"attribute\"}}],\"kind\":\"semijoin\",\"source\":{\"kind\":\"relation\",\"name\":\"T\"}}]}],\"kind\":\"rules\"}}}"
   in judgeSchemaDesc "ConstSemiOk" (joinBy "," (sort [cfg, ev, t])) law "Ev" (intField "id")

-- Blocking #1 negative control: non-key lookup driven by constant-keyed `Config[id=1]` (`Orders[status=c.status]`):
-- MUST refuse `GZ0409` naming `Orders` (never compile as pinned, never ICE).
constNonKeyRefusedDesc : String
constNonKeyRefusedDesc =
  let cfg = baseRelJson "Config" ["id"] [intAttr "id", intAttr "status"]
      ords = baseRelJson "Orders" ["id", "status"] [intAttr "cap", intAttr "id", intAttr "status"]
      tr = baseRelJson "Transfer" ["id"] [intAttr "amount", intAttr "id"]
      law = "{\"disclosure\":\"disclosed\",\"name\":\"NonKeyOffConst\",\"rule\":{\"kind\":\"denial\",\"violations\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Transfer\"}},{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"kind\":\"literal\",\"value\":{\"integer\":\"1\",\"kind\":\"integer\"}}}],\"source\":{\"kind\":\"relation\",\"name\":\"Config\"}},{\"bindings\":[{\"attribute\":\"status\",\"value\":{\"atom\":1,\"attribute\":\"status\",\"kind\":\"attribute\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Orders\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[{\"kind\":\"compare\",\"left\":{\"atom\":0,\"attribute\":\"amount\",\"kind\":\"attribute\"},\"op\":\"gt\",\"right\":{\"atom\":2,\"attribute\":\"cap\",\"kind\":\"attribute\"}}]}],\"kind\":\"rules\"}}}"
   in judgeSchemaDesc "ConstNonKeyRef" (joinBy "," (sort [cfg, ords, tr])) law "Transfer" (joinBy "," [intField "amount", intField "id"])

-- Blocking #2 (`PrimaryKeyOf` / `DerivedKeyProbe`): derived relation with declared key reading unpinned `Account[kind=1]`
-- must return tagged `GZ0409 WholeRelationKey` naming `DerivedWithKey` and `Account` (never ICE).
derivedKeyUnpinnedDesc : String
derivedKeyUnpinnedDesc =
  let acc = baseRelJson "Account" ["id", "kind"] [intAttr "balance", intAttr "id", intAttr "kind"]
      ev = baseRelJson "Ev" ["id"] [intAttr "id", intAttr "k"]
      dk = "{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Ev\"}},{\"bindings\":[{\"attribute\":\"kind\",\"value\":{\"kind\":\"literal\",\"value\":{\"integer\":\"1\",\"kind\":\"integer\"}}}],\"source\":{\"kind\":\"relation\",\"name\":\"Account\"}}],\"projection\":[" ++ joinBy "," (sort ["{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":1,\"attribute\":\"balance\",\"kind\":\"attribute\"}},\"name\":\"balance\"}", "{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"k\",\"kind\":\"attribute\"}},\"name\":\"k\"}"]) ++ "],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"balance\",\"type\":{\"kind\":\"int8\"}},{\"name\":\"k\",\"type\":{\"kind\":\"int8\"}}],\"key\":{\"attributes\":[\"k\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"DerivedWithKey\"}"
   in judgeSchemaDesc "DerivedKeyUnp" (joinBy "," (sort [acc, dk, ev])) "" "Ev" (joinBy "," [intField "id", intField "k"])

-- Item 4 (Trigram `Contains` needle length < 3 vs >= 3):
trigramLawDesc : String -> String -> String -> String
trigramLawDesc root refJson refName =
  let txt256 = "{\"bytes\":{\"bytes\":256,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}"
      doc = "{\"definition\":{\"attributes\":[{\"name\":\"body\",\"type\":" ++ txt256 ++ ",\"writing\":{\"kind\":\"caller\"}},{\"name\":\"id\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Doc\"}"
      ev = "{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"tag\",\"type\":{\"kind\":\"refinement\",\"name\":\"" ++ refName ++ "\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Ev\"}"
      law = "{\"disclosure\":\"disclosed\",\"name\":\"TrgmLaw\",\"rule\":{\"kind\":\"denial\",\"violations\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Ev\"}},{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Doc\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[{\"args\":[{\"atom\":1,\"attribute\":\"body\",\"kind\":\"attribute\"},{\"atom\":0,\"attribute\":\"tag\",\"kind\":\"attribute\"}],\"fn\":\"contains\",\"kind\":\"compute\"}]}],\"kind\":\"rules\"}}}"
      prog = "{\"expected\":[],\"gates\":[],\"mode\":\"call\",\"name\":\"addEv\",\"outcome\":[],\"params\":[{\"name\":\"id\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int8\"}}},{\"name\":\"tag\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"refinement\",\"name\":\"" ++ refName ++ "\"}}}],\"reads\":[],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"body\":{\"arms\":[{\"atoms\":[],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"tag\"}},\"name\":\"tag\"}],\"selection\":[]}],\"kind\":\"rules\"},\"kind\":\"expr\"}}],\"op\":\"insert\",\"target\":{\"kind\":\"relation\",\"name\":\"Ev\"}}],\"lets\":[]}]}"
   in "{\"description\":{\"root\":\"" ++ root ++ "\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[" ++ law ++ "],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[{\"connections\":4,\"name\":\"app\",\"principals\":[\"writer\"],\"slaMillis\":1000}],\"name\":\"" ++ root ++ "\",\"policies\":[{\"principal\":\"writer\",\"relation\":\"Ev\",\"rows\":{\"kind\":\"all\"}}],\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"writer\",\"opens\":[],\"reads\":[],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[\"addEv\"]}],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[" ++ refJson ++ "],\"relations\":[" ++ doc ++ "," ++ ev ++ "],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[" ++ prog ++ "],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

trigramShortRefusedDesc : String
trigramShortRefusedDesc =
  trigramLawDesc "TrgmShort"
    "{\"base\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"check\":{\"kind\":\"none\"},\"name\":\"TagShort\"}"
    "TagShort"

trigramLen2RefusedDesc : String
trigramLen2RefusedDesc =
  trigramLawDesc "TrgmLen2"
    "{\"base\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"check\":{\"kind\":\"check\",\"predicate\":{\"kind\":\"compare\",\"left\":{\"args\":[{\"kind\":\"value\"}],\"fn\":\"charLength\",\"kind\":\"compute\"},\"op\":\"ge\",\"right\":{\"kind\":\"literal\",\"value\":{\"kind\":\"typed\",\"text\":\"2\",\"type\":{\"kind\":\"int4\"}}}}},\"name\":\"Tag2\"}"
    "Tag2"

-- Bypass 2b: k = 0 AND (id = Ev.id OR id = 99): index-served on k = 0 so Analysis.Index passes,
-- while the dynamic equality stands under OR so ONLY GZ0409 refuses it (no GZ0307 fallback).
bypass2OrIndexedDesc : String
bypass2OrIndexedDesc =
  let t = baseRelJson "T" ["id", "k"] [intAttr "id", intAttr "k"]
      ev = baseRelJson "Ev" ["id"] [intAttr "id"]
      law = "{\"disclosure\":\"disclosed\",\"name\":\"OrIdxBypass\",\"rule\":{\"kind\":\"denial\",\"violations\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"k\",\"value\":{\"kind\":\"literal\",\"value\":{\"integer\":\"0\",\"kind\":\"integer\"}}}],\"source\":{\"kind\":\"relation\",\"name\":\"T\"}},{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Ev\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":1,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[{\"args\":[{\"kind\":\"compare\",\"left\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"},\"op\":\"eq\",\"right\":{\"atom\":1,\"attribute\":\"id\",\"kind\":\"attribute\"}},{\"kind\":\"compare\",\"left\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"},\"op\":\"eq\",\"right\":{\"kind\":\"literal\",\"value\":{\"integer\":\"99\",\"kind\":\"integer\"}}}],\"kind\":\"or\"}]}],\"kind\":\"rules\"}}}"
   in judgeSchemaDesc "BypassOrIdx" (joinBy "," [t, ev]) law "Ev" (intField "id")

-- Item 2: composite access with `needs = {PinConst}` (`Config[id=1]`) AND own dynamic key (`$2` tenant param on
-- single-row write) on `Attempt(status, tenant, id)` -> MUST compile cleanly using composite `Attempt__pkey` seek
-- on `(status, tenant)` (zero GZ0409, zero fallback to single-column `Attempt__tenant__idx`).
item2CompositeOkDesc : String
item2CompositeOkDesc =
  let cfg = baseRelJson "Config" ["id"] [intAttr "id", intAttr "status"]
      att = baseRelJson "Attempt" ["status", "tenant", "id"] [intAttr "id", intAttr "status", intAttr "tenant"]
      ev = baseRelJson "Ev" ["tenant", "id"] [intAttr "id", intAttr "tenant"]
      law = "{\"disclosure\":\"disclosed\",\"name\":\"CompositeOk\",\"rule\":{\"kind\":\"denial\",\"violations\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"kind\":\"literal\",\"value\":{\"integer\":\"1\",\"kind\":\"integer\"}}}],\"source\":{\"kind\":\"relation\",\"name\":\"Config\"}},{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Ev\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":1,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[{\"bindings\":[{\"attribute\":\"status\",\"value\":{\"atom\":0,\"attribute\":\"status\",\"kind\":\"attribute\"}},{\"attribute\":\"tenant\",\"value\":{\"atom\":1,\"attribute\":\"tenant\",\"kind\":\"attribute\"}}],\"kind\":\"semijoin\",\"source\":{\"kind\":\"relation\",\"name\":\"Attempt\"}}]}],\"kind\":\"rules\"}}}"
      prog = "{\"expected\":[],\"gates\":[],\"mode\":\"call\",\"name\":\"addRow\",\"outcome\":[],\"params\":[{\"name\":\"id\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int8\"}}},{\"name\":\"tenant\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int8\"}}}],\"reads\":[],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"body\":{\"arms\":[{\"atoms\":[],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"tenant\"}},\"name\":\"tenant\"}],\"selection\":[]}],\"kind\":\"rules\"},\"kind\":\"expr\"}}],\"op\":\"insert\",\"target\":{\"kind\":\"relation\",\"name\":\"Ev\"}}],\"lets\":[]}]}"
   in "{\"description\":{\"root\":\"Item2Comp\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[" ++ law ++ "],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[{\"connections\":4,\"name\":\"app\",\"principals\":[\"writer\"],\"slaMillis\":1000}],\"name\":\"Item2Comp\",\"policies\":[{\"principal\":\"writer\",\"relation\":\"Ev\",\"rows\":{\"kind\":\"all\"}}],\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"writer\",\"opens\":[],\"reads\":[],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[\"addRow\"]}],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[" ++ joinBy "," (sort [att, cfg, ev]) ++ "],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[" ++ prog ++ "],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

checkItem2CompositeUsesPkey : (0 pg : Pg19Assumed) -> Either String ()
checkItem2CompositeUsesPkey pg =
  case planCatalogueOnly pg item2CompositeOkDesc (\_, pc =>
         let ws = plannedWrites pc
             advices = concatMap (\w => map (\pr => printAdvice pr.probe.advice) (writeProbes w)) ws in
         if isNil advices then Done (Left "Item2Comp: expected >= 1 write probe")
         else if any (isInfixOf "SEQ_SCAN(") advices then Done (Left "Item2Comp: probe advises SEQ_SCAN")
         else if not (any (isInfixOf "\"Attempt__pkey\"") advices)
           then Done (Left ("Item2Comp: expected composite Attempt__pkey seek, got: " ++ joinBy "; " advices))
         else Done (Right ())) of
    Left err => Left ("Item2Comp decode error: " ++ err)
    Right (Done res) => res
    Right other => Left ("Item2Comp failed: " ++ failOf other)

-- Item 3: REAL wide (9-rel) `FencedTestSide` lateral under `Config[id=1]` (`PinConst`) where atom 0 `T2` has
-- `status = Config.status` (`OuterPin [0]`, PK prefix `T2__pkey` — unpinned under `PinConst`, seeded into a static
-- CTE `{T2, R1}` if planner uses `PinDyn`, triggering ICE `UnpinnedJudgeMaterialization`!) while delta `Ev` is at
-- atom 7 (`T2 -> R1..R6 -> Ev -> TGroup`). Shared `PinEnv` re-plans `FencedTestSide` under `withOuterRow 0 PinConst`
-- so `partitionFences` seeds from `Ev` (`unnest($1)`) and compiles cleanly with 0 ICE!
item3ConstLateralOkDesc : String
item3ConstLateralOkDesc =
  let cfg = baseRelJson "Config" ["id"] [intAttr "id", intAttr "status"]
      ev = baseRelJson "Ev" ["id"] [intAttr "id", intAttr "lim"]
      r1 = baseRelJson "R1" ["id"] [intAttr "id", intAttr "nxt"]
      r2 = baseRelJson "R2" ["id"] [intAttr "id", intAttr "nxt"]
      r3 = baseRelJson "R3" ["id"] [intAttr "id", intAttr "nxt"]
      r4 = baseRelJson "R4" ["id"] [intAttr "id", intAttr "nxt"]
      r5 = baseRelJson "R5" ["id"] [intAttr "id", intAttr "nxt"]
      r6 = baseRelJson "R6" ["id"] [intAttr "id", intAttr "nxt"]
      t = baseRelJson "T" ["ev", "id"] [intAttr "ev", intAttr "id", intAttr "v"]
      t2 = baseRelJson "T2" ["status", "id"] [intAttr "id", intAttr "nxt", intAttr "status"]
      tGrp = "{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"T\"}}],\"projection\":[" ++ joinBy "," (sort ["{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"ev\",\"kind\":\"attribute\"}},\"name\":\"ev\"}", "{\"head\":{\"arg\":{\"atom\":0,\"attribute\":\"v\",\"kind\":\"attribute\"},\"fn\":\"max\",\"kind\":\"aggregate\"},\"name\":\"mx\"}"]) ++ "],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"ev\",\"type\":{\"kind\":\"int8\"}},{\"name\":\"mx\",\"type\":{\"kind\":\"int8\"}}],\"key\":{\"kind\":\"inferred\"},\"kind\":\"derived\"},\"name\":\"TGroup\"}"
      chkAtoms = joinBy ","
        [ "{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"T2\"}}"
        , "{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"atom\":0,\"attribute\":\"nxt\",\"kind\":\"attribute\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"R1\"}}"
        , "{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"atom\":1,\"attribute\":\"nxt\",\"kind\":\"attribute\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"R2\"}}"
        , "{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"atom\":2,\"attribute\":\"nxt\",\"kind\":\"attribute\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"R3\"}}"
        , "{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"atom\":3,\"attribute\":\"nxt\",\"kind\":\"attribute\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"R4\"}}"
        , "{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"atom\":4,\"attribute\":\"nxt\",\"kind\":\"attribute\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"R5\"}}"
        , "{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"atom\":5,\"attribute\":\"nxt\",\"kind\":\"attribute\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"R6\"}}"
        , "{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"atom\":6,\"attribute\":\"nxt\",\"kind\":\"attribute\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Ev\"}}"
        , "{\"bindings\":[{\"attribute\":\"ev\",\"value\":{\"atom\":7,\"attribute\":\"id\",\"kind\":\"attribute\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"TGroup\"}}"
        ]
      chkLat = "{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[" ++ chkAtoms ++ "],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"status\",\"kind\":\"attribute\"}},\"name\":\"status\"}],\"selection\":[{\"kind\":\"compare\",\"left\":{\"atom\":8,\"attribute\":\"mx\",\"kind\":\"attribute\"},\"op\":\"gt\",\"right\":{\"atom\":7,\"attribute\":\"lim\",\"kind\":\"attribute\"}}]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"status\",\"type\":{\"kind\":\"int8\"}}],\"key\":{\"kind\":\"inferred\"},\"kind\":\"derived\"},\"name\":\"CheckLat\"}"
      law = "{\"disclosure\":\"disclosed\",\"name\":\"LatPinEnvOk\",\"rule\":{\"kind\":\"denial\",\"violations\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"kind\":\"literal\",\"value\":{\"integer\":\"1\",\"kind\":\"integer\"}}}],\"source\":{\"kind\":\"relation\",\"name\":\"Config\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"status\",\"kind\":\"attribute\"}},\"name\":\"status\"}],\"selection\":[{\"bindings\":[{\"attribute\":\"status\",\"value\":{\"atom\":0,\"attribute\":\"status\",\"kind\":\"attribute\"}}],\"kind\":\"semijoin\",\"source\":{\"kind\":\"relation\",\"name\":\"CheckLat\"}}]}],\"kind\":\"rules\"}}}"
   in judgeSchemaDesc "Item3Lat" (joinBy "," (sort [cfg, chkLat, ev, r1, r2, r3, r4, r5, r6, t, t2, tGrp])) law "Ev" (joinBy "," [intField "id", intField "lim"])

-- Item 7 (range-only seek refused): `Ev(e) join Hold[status = 1](h) where h.start <= e.at` has no dynamic equality
-- on `Hold` (only a range comparison whose scan width is unbounded) -> refused GZ0409 naming `Hold` (batch & single-row).
rangeOnlyBatchRefusedDesc : String
rangeOnlyBatchRefusedDesc =
  let hold = baseRelJson "Hold" ["status", "start", "id"] [intAttr "id", intAttr "start", intAttr "status"]
      ev = baseRelJson "Ev" ["id"] [intAttr "at", intAttr "id"]
      law = "{\"disclosure\":\"disclosed\",\"name\":\"RangeOnlyLaw\",\"rule\":{\"kind\":\"denial\",\"violations\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Ev\"}},{\"bindings\":[{\"attribute\":\"status\",\"value\":{\"kind\":\"literal\",\"value\":{\"integer\":\"1\",\"kind\":\"integer\"}}}],\"source\":{\"kind\":\"relation\",\"name\":\"Hold\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[{\"kind\":\"compare\",\"left\":{\"atom\":1,\"attribute\":\"start\",\"kind\":\"attribute\"},\"op\":\"le\",\"right\":{\"atom\":0,\"attribute\":\"at\",\"kind\":\"attribute\"}}]}],\"kind\":\"rules\"}}}"
   in judgeSchemaDesc "RangeOnlyB" (joinBy "," [ev, hold]) law "Ev" (joinBy "," [intField "at", intField "id"])

rangeOnlySingleRefusedDesc : String
rangeOnlySingleRefusedDesc =
  let hold = baseRelJson "Hold" ["status", "start", "id"] [intAttr "id", intAttr "start", intAttr "status"]
      ev = baseRelJson "Ev" ["id"] [intAttr "at", intAttr "id"]
      law = "{\"disclosure\":\"disclosed\",\"name\":\"RangeOnlyLaw\",\"rule\":{\"kind\":\"denial\",\"violations\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Ev\"}},{\"bindings\":[{\"attribute\":\"status\",\"value\":{\"kind\":\"literal\",\"value\":{\"integer\":\"1\",\"kind\":\"integer\"}}}],\"source\":{\"kind\":\"relation\",\"name\":\"Hold\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[{\"kind\":\"compare\",\"left\":{\"atom\":1,\"attribute\":\"start\",\"kind\":\"attribute\"},\"op\":\"le\",\"right\":{\"atom\":0,\"attribute\":\"at\",\"kind\":\"attribute\"}}]}],\"kind\":\"rules\"}}}"
      prog = "{\"expected\":[],\"gates\":[],\"mode\":\"call\",\"name\":\"addRow\",\"outcome\":[],\"params\":[{\"name\":\"at\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int8\"}}},{\"name\":\"id\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int8\"}}}],\"reads\":[],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"body\":{\"arms\":[{\"atoms\":[],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"at\"}},\"name\":\"at\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"kind\":\"expr\"}}],\"op\":\"insert\",\"target\":{\"kind\":\"relation\",\"name\":\"Ev\"}}],\"lets\":[]}]}"
   in "{\"description\":{\"root\":\"RangeOnlyS\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[" ++ law ++ "],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[{\"connections\":4,\"name\":\"app\",\"principals\":[\"writer\"],\"slaMillis\":1000}],\"name\":\"RangeOnlyS\",\"policies\":[{\"principal\":\"writer\",\"relation\":\"Ev\",\"rows\":{\"kind\":\"all\"}}],\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"writer\",\"opens\":[],\"reads\":[],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[\"addRow\"]}],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[" ++ joinBy "," [ev, hold] ++ "],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[" ++ prog ++ "],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

-- CheckSplitPin: an update program with an author-declared constant-filtered split read (`Src[k = 0]`) inserting
-- into `Ev` (guarded by a real pinned denial law on `Ev`) passes `planSplits` (`CheckSplitPin`) without GZ0409.
checkSplitPinOkDesc : String
checkSplitPinOkDesc =
  let src = baseRelJson "Src" ["id", "k"] [intAttr "id", intAttr "k"]
      ev = baseRelJson "Ev" ["id"] [intAttr "id"]
      lim = baseRelJson "Lim" ["id"] [intAttr "id"]
      law = "{\"disclosure\":\"disclosed\",\"name\":\"EvNotLimited\",\"rule\":{\"kind\":\"denial\",\"violations\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Ev\"}},{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Lim\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"}}}"
      prog = "{\"expected\":[],\"gates\":[],\"mode\":\"call\",\"name\":\"copyConst\",\"outcome\":[],\"params\":[],\"reads\":[],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"kind\":\"let\",\"name\":\"srcRows\"}}],\"op\":\"insert\",\"target\":{\"kind\":\"relation\",\"name\":\"Ev\"}}],\"lets\":[{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"k\",\"value\":{\"kind\":\"literal\",\"value\":{\"integer\":\"0\",\"kind\":\"integer\"}}}],\"source\":{\"kind\":\"relation\",\"name\":\"Src\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"name\":\"srcRows\"}]}]}"
   in "{\"description\":{\"root\":\"SplitPinOk\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[" ++ law ++ "],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[{\"connections\":4,\"name\":\"app\",\"principals\":[\"writer\"],\"slaMillis\":1000}],\"name\":\"SplitPinOk\",\"policies\":[{\"principal\":\"writer\",\"relation\":\"Ev\",\"rows\":{\"kind\":\"all\"}},{\"principal\":\"writer\",\"relation\":\"Src\",\"rows\":{\"kind\":\"all\"}}],\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"writer\",\"opens\":[],\"reads\":[],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[\"copyConst\"]}],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[" ++ joinBy "," (sort [ev, lim, src]) ++ "],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[" ++ prog ++ "],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

trigramLen3RefusedDesc : String
trigramLen3RefusedDesc =
  trigramLawDesc "TrgmLen3"
    "{\"base\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"check\":{\"kind\":\"check\",\"predicate\":{\"kind\":\"compare\",\"left\":{\"args\":[{\"kind\":\"value\"}],\"fn\":\"charLength\",\"kind\":\"compute\"},\"op\":\"ge\",\"right\":{\"kind\":\"literal\",\"value\":{\"kind\":\"typed\",\"text\":\"3\",\"type\":{\"kind\":\"int4\"}}}}},\"name\":\"Tag3\"}"
    "Tag3"

trigramPat3DotRefusedDesc : String
trigramPat3DotRefusedDesc =
  trigramLawDesc "TrgmPat3Dot"
    "{\"base\":{\"bytes\":{\"kind\":\"unbounded\"},\"kind\":\"text\",\"patterns\":[{\"flags\":[\"u\"],\"source\":\"^.{3,64}$\"}]},\"check\":{\"kind\":\"none\"},\"name\":\"TagPat3\"}"
    "TagPat3"

trigramBang3RefusedDesc : String
trigramBang3RefusedDesc =
  trigramLawDesc "TrgmBang3"
    "{\"base\":{\"bytes\":{\"kind\":\"unbounded\"},\"kind\":\"text\",\"patterns\":[{\"flags\":[\"u\"],\"source\":\"^!{3,10}$\"}]},\"check\":{\"kind\":\"none\"},\"name\":\"TagBang3\"}"
    "TagBang3"

trigramWord3RefusedDesc : String
trigramWord3RefusedDesc =
  trigramLawDesc "TrgmWord3"
    "{\"base\":{\"bytes\":{\"kind\":\"unbounded\"},\"kind\":\"text\",\"patterns\":[{\"flags\":[\"u\"],\"source\":\"^\\\\w{3,20}$\"}]},\"check\":{\"kind\":\"none\"},\"name\":\"TagWord3\"}"
    "TagWord3"

trigramUnderscore3RefusedDesc : String
trigramUnderscore3RefusedDesc =
  trigramLawDesc "TrgmUnder3"
    "{\"base\":{\"bytes\":{\"kind\":\"unbounded\"},\"kind\":\"text\",\"patterns\":[{\"flags\":[\"u\"],\"source\":\"^_{3,10}$\"}]},\"check\":{\"kind\":\"none\"},\"name\":\"TagUnder3\"}"
    "TagUnder3"

trigramA2BangRefusedDesc : String
trigramA2BangRefusedDesc =
  trigramLawDesc "TrgmA2Bang"
    "{\"base\":{\"bytes\":{\"kind\":\"unbounded\"},\"kind\":\"text\",\"patterns\":[{\"flags\":[\"u\"],\"source\":\"^a!{2,10}$\"}]},\"check\":{\"kind\":\"none\"},\"name\":\"TagA2Bang\"}"
    "TagA2Bang"

trigramAlnum3OkDesc : String
trigramAlnum3OkDesc =
  trigramLawDesc "TrgmAlnum3"
    "{\"base\":{\"bytes\":{\"kind\":\"unbounded\"},\"kind\":\"text\",\"patterns\":[{\"flags\":[\"u\"],\"source\":\"^[a-zA-Z0-9]{3,20}$\"}]},\"check\":{\"kind\":\"none\"},\"name\":\"TagAlnum3\"}"
    "TagAlnum3"

-- Positive structural check for Finding 2 (`WideNowLaw`): inspect planned occurrences & advice directly via
-- `planCatalogueOnly` (asserting >= 1 write probe, 0 `SEQ_SCAN(`, and `Session` scanned via `IndexSeek`, never
-- `RowsScan`) AND confirm lowering emits a `j__` function with 0 `SEQ_SCAN(`.
checkJudgeWideNowPinned : (0 pg : Pg19Assumed) -> Either String ()
checkJudgeWideNowPinned pg = do
  case planCatalogueOnly pg bypass8WideNowDesc (\_, pc =>
         let ws = plannedWrites pc
             nProbes = sum (map (\w => length (writeProbes w)) ws)
             occs = concatMap (\w => concatMap (\pr => pr.probe.occurrences) (writeProbes w)) ws
             sessOccs = filter (\o => case o.owner of
                          OwnRelation q _ => q.name.userNameText == "Session"
                          _ => False) occs
             sessIndexSeek = all (\o => case o.probe of { IndexSeek _ _ _ _ => True; _ => False }) sessOccs
             anySeqAdv = any (\w => any (\pr => isInfixOf "SEQ_SCAN(" (printAdvice pr.probe.advice)) (writeProbes w)) ws in
         if nProbes == 0 then Done (Left "WideNowLaw: expected >= 1 write probe")
         else if anySeqAdv then Done (Left "WideNowLaw: planned probe advises SEQ_SCAN")
         else if isNil sessOccs || not sessIndexSeek then Done (Left "WideNowLaw: Session must be accessed via IndexSeek, never RowsScan")
         else Done (Right ())) of
    Left err => Left ("WideNowLaw planCatalogue decode error: " ++ err)
    Right (Done res) => res
    Right other => Left ("WideNowLaw planCatalogue failed: " ++ failOf other)
  case decodeInputBytes (bytesFromUtf8 bypass8WideNowDesc) of
    NotDecoded u => Left ("decode error: " ++ u.message)
    Decoded inp => case checkInstallation pg Fresh authorsOnly inp of
      Done ci => case lower BootstrapSuperuser AdviceOn ci noBundleImports of
        Done lp =>
          let ddl = unlines (installationDdl (loweredObjects lp)) in
          if not (isInfixOf "j__" ddl)
            then Left "expected j__ judge function for WideNowLaw"
          else if isInfixOf "SEQ_SCAN(" ddl
            then Left ("WideNowLaw lowered DDL advises SEQ_SCAN:\n" ++ ddl)
          else Right ()
        other => Left ("WideNowLaw lower failed: " ++ failOf other)
      other => Left ("WideNowLaw checkInstallation failed: " ++ failOf other)

checkJudgeBlockKindIceText : Either String ()
checkJudgeBlockKindIceText =
  let topMsg = renderDoc (iceDoc (MkIce InPlanCatalogue (Rejected (UnpinnedJudgeMaterialization JudgeTopBlock) WholeInstallation)))
      matMsg = renderDoc (iceDoc (MkIce InPlanCatalogue (Rejected (UnpinnedJudgeMaterialization (JudgeMaterializedCte 10)) WholeInstallation)))
      latMsg = renderDoc (iceDoc (MkIce InPlanCatalogue (Rejected (UnpinnedJudgeMaterialization (JudgeLateralSubquery 11)) WholeInstallation)))
      shrMsg = renderDoc (iceDoc (MkIce InPlanCatalogue (Rejected (UnpinnedJudgeMaterialization (JudgeSharedTestCte 12)) WholeInstallation))) in
  if not (isInfixOf "top-level block" topMsg) || isInfixOf "CTE" topMsg
    then Left ("JudgeTopBlock ICE must name top-level block, not CTE: " ++ topMsg)
  else if not (isInfixOf "CTE `q__10`" matMsg)
    then Left ("JudgeMaterializedCte ICE mismatch: " ++ matMsg)
  else if not (isInfixOf "lateral subquery `q__11`" latMsg)
    then Left ("JudgeLateralSubquery ICE mismatch: " ++ latMsg)
  else if not (isInfixOf "shared-test CTE `q__12`" shrMsg)
    then Left ("JudgeSharedTestCte ICE mismatch: " ++ shrMsg)
  else Right ()

checkJudgeCtePinInvariant : (0 pg : Pg19Assumed) -> Either String ()
checkJudgeCtePinInvariant pg = do
  expectPlanRefusedGZ0409 pg "Finding3/planProbeStmtMemo-kill" "TotalCap" "Account" finding3UngroupedDesc
  expectPlanRefusedGZ0409 pg "Bypass1(k=0 AND x<>delta)" "NeBypass" "T" bypass1NeDesc
  expectPlanRefusedGZ0307 pg "Bypass2a(bare k=0 OR id=delta)" bypass2OrDesc
  expectPlanRefusedGZ0409 pg "Bypass2b(k=0 AND (id=delta OR id=99))" "OrIdxBypass" "T" bypass2OrIndexedDesc
  expectPlanRefusedGZ0409 pg "Bypass3(k=0 AND at<now())" "NowBypass" "T" bypass3NowDesc
  expectPlanRefusedGZ0409 pg "Bypass4(GROUP BY HAVING agg>delta)" "HavingBypass" "T" bypass4HavingDesc
  expectPlanRefusedGZ0409 pg "Bypass5(CrossJoin T, delta)" "CrossBypass" "T" bypass5CrossDesc
  expectPlanRefusedGZ0409 pg "Bypass6(AntiJoin against delta)" "AntiDeltaBypass" "T" bypass6AntiDeltaDesc
  expectPlanRefusedGZ0409 pg "Bypass7a(Unpinned LIMIT 1 SharedTest)" "NoFrozenWrites" "Config" bypass7aClosedLimit1Desc
  expectPlanRefusedGZ0409 pg "Bypass7b(Unpinned closed 1-table ConstProbe)" "NoFrozenSingle" "Config" bypass7bClosedSingleDesc
  expectPlanOkPinned pg "Bypass7c(Constant-bounded PK EXISTS)" bypass7cClosedConstOkDesc
  expectPlanOkPinned pg "Blocking1a(Transfer join Config[id=1] join Tier[id=c.tier])" constChainOkDesc
  expectPlanOkPinned pg "Blocking1b(Ev join Config[id=1] lateral TCap[id=c.tid])" constLatGroupedOkDesc
  expectPlanOkPinned pg "Blocking1b2(Ev join Config[id=1] semijoin T[id=c.tid])" constSemiOkDesc
  expectPlanRefusedGZ0409 pg "Blocking1-neg(non-key Orders[status=c.status] off Config[id=1])" "NonKeyOffConst" "Orders" constNonKeyRefusedDesc
  expectPlanRefusedKeyGZ0409 pg "Blocking2(DerivedKeyProbe PrimaryKeyOf unpinned)" "DerivedWithKey" "Account" derivedKeyUnpinnedDesc
  checkItem2CompositeUsesPkey pg
  expectPlanOkPinned pg "Item3(const-outer FencedTestSide lateral with shared PinEnv)" item3ConstLateralOkDesc
  expectPlanOkPinned pg "CheckSplitPin(author-declared const-filtered split read)" checkSplitPinOkDesc
  expectPlanRefusedGZ0409 pg "Item7-rangeOnly(batch Hold[status=1] start<=Ev.at)" "RangeOnlyLaw" "Hold" rangeOnlyBatchRefusedDesc
  expectPlanRefusedGZ0409 pg "Item7-rangeOnly(single-row Hold[status=1] start<=Ev.at)" "RangeOnlyLaw" "Hold" rangeOnlySingleRefusedDesc
  expectPlanRefusedTrigramGZ0409 pg "Item4-trigram(plain text < 3)" "TrgmLaw" "Doc" trigramShortRefusedDesc
  expectPlanRefusedTrigramGZ0409 pg "Item4-trigram(char_length >= 2)" "TrgmLaw" "Doc" trigramLen2RefusedDesc
  expectPlanRefusedTrigramGZ0409 pg "Item4-trigram(char_length >= 3)" "TrgmLaw" "Doc" trigramLen3RefusedDesc
  expectPlanRefusedTrigramGZ0409 pg "Item4-trigram(regex ^.{3,64}$)" "TrgmLaw" "Doc" trigramPat3DotRefusedDesc
  expectPlanRefusedTrigramGZ0409 pg "Item4-trigram(regex ^!{3,10}$)" "TrgmLaw" "Doc" trigramBang3RefusedDesc
  expectPlanRefusedTrigramGZ0409 pg "Item4-trigram(regex ^\\w{3,20}$)" "TrgmLaw" "Doc" trigramWord3RefusedDesc
  expectPlanRefusedTrigramGZ0409 pg "Item4-trigram(regex ^_{3,10}$)" "TrgmLaw" "Doc" trigramUnderscore3RefusedDesc
  expectPlanRefusedTrigramGZ0409 pg "Item4-trigram(regex ^a!{2,10}$)" "TrgmLaw" "Doc" trigramA2BangRefusedDesc
  expectPlanOkPinned pg "Item4-trigram(regex ^[a-zA-Z0-9]{3,20}$)" trigramAlnum3OkDesc
  expectPlanRefusedGZ0409 pg "lockingStmt-callsite-kill(planCatalogue -> planLocked -> lockingStmt)" "ChildInParent" "Account" lockingStmtRealDesc
  checkJudgeWideNowPinned pg
  checkLockingStmtRevertKill pg
  checkJudgeBlockKindIceText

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
        , ("JUDGE-BOUND unified seek-pin invariant (Items 1-7, 8 bypasses + wide Session/now + revert-kills for planProbeStmtMemo/lockingStmt)", checkJudgeCtePinInvariant pg)
        ]
  ok <- report results
  if ok
    then putStrLn ("grizzle-lower-latent: " ++ show (length results) ++ "/" ++ show (length results) ++ " PASS")
    else exitFailure
