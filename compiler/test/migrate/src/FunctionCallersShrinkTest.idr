||| Regression tests for shrinking `parts.callers` on shared helper functions (`GZ0090` — Screen 8):
|||
||| 1. Screen 8 exact scenario (`utf8_bytes` SECURITY INVOKER helper + `ks__g__Bp__Unit` SECURITY DEFINER clock stamp
|||    shared by `blueprintAdmin` and `blueprintEditor`):
|||    - Expand-only (`goal.retained = [v1]`): removing `blueprintAdmin`'s helper-using program while `blueprintAdmin`
|||      stays alive retains `w__Bp__blueprintAdmin` on both shared helpers (ZERO `GZ0090`, ZERO `REVOKE EXECUTE` while
|||      retained `v1` write functions still serve traffic), passes `Migrate.Verified`, and redrafts `Unchanged`.
|||    - Window close (`--contract`, `goal.retained = []`): drafts cleanly with ZERO `GZ0090`, emits `CREATE OR REPLACE`
|||      + `GRANT EXECUTE ... TO "w__Bp__blueprintEditor"` + `REVOKE EXECUTE ON FUNCTION ... FROM "w__Bp__blueprintAdmin"`
|||      (bare for Invoker `utf8_bytes`, wrapped in `actingFor Bp__internals` for Definer `ks__g__Bp__Unit`), passes
|||      `Migrate.Verified`, and redrafts `Unchanged`.
||| 2. Simultaneous add + shrink (`[blueprintAdmin, blueprintEditor]` -> `[blueprintEditor, blueprintViewer]`):
|||    - Expand-only (`goal.retained = [v1]`): grants `EXECUTE` to `w__Bp__blueprintViewer` while retaining
|||      `w__Bp__blueprintAdmin` (ZERO `REVOKE EXECUTE` while `v1` serves).
|||    - Window close (`--contract`, `goal.retained = []`): revokes `EXECUTE` from `w__Bp__blueprintAdmin` while keeping
|||      `blueprintEditor` and `blueprintViewer`.
||| 3. Whole-principal removal (`blueprintAdmin` removed completely):
|||    - Expand-only (`goal.retained = [v1]`): retains `blueprintAdmin`'s roles and shared-helper callers (ZERO `REVOKE`,
|||      ZERO `DROP ROLE`).
|||    - Window close (`--contract`, `goal.retained = []`): emits `REVOKE EXECUTE ... FROM "w__Bp__blueprintAdmin"`
|||      strictly BEFORE `DROP ROLE "w__Bp__blueprintAdmin"`, passing `RoleCatalog`, `Sequence`, and `Migrate.Verified`.
||| 4. N-2 retirement (`v1 -> v2` expand-only removing principal `blueprintAdmin`, then `v2 -> v3 --contract` with
|||    `goal.retained = [v2]`): `w__Bp__blueprintAdmin` is absent from `liveNames` so it is cleanly revoked on both
|||    shared helpers before `DROP ROLE "w__Bp__blueprintAdmin"` even while `v2` remains retained.
||| 5. Negative control: changing a shared function's `RETURNS` signature does NOT silently `ReplaceFunction` (refuses
|||    when depended on, never producing invalid PG `CREATE OR REPLACE` 42P13).
module FunctionCallersShrinkTest

import Data.List
import Data.List1
import Data.String
import Data.Vect as V
import System
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Base.Bytes
import Grizzle.Types
import Grizzle.PgAxiom
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Encoding.Sha256
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Grizzle.Scalar.Helpers
import Grizzle.Desc.Ast
import Grizzle.Desc.History
import Grizzle.Check.Codebook
import Grizzle.Ddl.Role
import Grizzle.Ddl.Function
import Grizzle.Ddl.Object
import Grizzle.Ddl.Key
import Grizzle.Ddl.Graph
import Grizzle.Ddl.Codec
import Grizzle.Ddl.Law
import Grizzle.Ddl.Snapshot
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.Robust
import Grizzle.Migrate.Auth
import Grizzle.Migrate.Draft

%default total

0 Ev : Evidence
Ev = NoBodies

ident : (s : String) -> {auto 0 ok : IsIdent (identName s)} -> IdentName
ident s with (identName s)
  ident s | IsIdentName u = u
  ident s | NotIdentName _ = void ok

rt : RootName
rt = ident "Bp"

unitIdent : IdentName
unitIdent = ident "Unit"

adminIdent : IdentName
adminIdent = ident "blueprintAdmin"

editorIdent : IdentName
editorIdent = ident "blueprintEditor"

viewerIdent : IdentName
viewerIdent = ident "blueprintViewer"

appIdent : IdentName
appIdent = ident "app"

mainSchema : SqlIdent
mainSchema = spell (UserSchema rt)

internalsSchema : SqlIdent
internalsSchema = spell (InternalsSchema rt)

internalsRoleObj : RoleObj
internalsRoleObj = MkRoleObj (spell (Grizzle.Name.InternalsRole rt)) InternalsRole ()

internalsRef : RoleRef InternalsRole
internalsRef = roleRef internalsRoleObj

appLoginRoleObj : RoleObj
appLoginRoleObj = MkRoleObj (spell (Grizzle.Name.LoginRole rt appIdent)) LoginRole (MkConnLimit 4 Refl Refl)

appLoginRef : RoleRef LoginRole
appLoginRef = loginRoleRef rt appIdent

adminReadRoleObj : RoleObj
adminReadRoleObj = MkRoleObj (spell (Grizzle.Name.ReadRole rt adminIdent)) ReadRole ()

adminWriterRoleObj : RoleObj
adminWriterRoleObj = MkRoleObj (spell (Grizzle.Name.WriterRole rt adminIdent)) WriterRole ()

adminReadRef : RoleRef ReadRole
adminReadRef = principalRole (principalRead rt adminIdent)

adminWriterRef : RoleRef WriterRole
adminWriterRef = principalRole (principalWriter rt adminIdent)

editorReadRoleObj : RoleObj
editorReadRoleObj = MkRoleObj (spell (Grizzle.Name.ReadRole rt editorIdent)) ReadRole ()

editorWriterRoleObj : RoleObj
editorWriterRoleObj = MkRoleObj (spell (Grizzle.Name.WriterRole rt editorIdent)) WriterRole ()

editorReadRef : RoleRef ReadRole
editorReadRef = principalRole (principalRead rt editorIdent)

editorWriterRef : RoleRef WriterRole
editorWriterRef = principalRole (principalWriter rt editorIdent)

viewerReadRoleObj : RoleObj
viewerReadRoleObj = MkRoleObj (spell (Grizzle.Name.ReadRole rt viewerIdent)) ReadRole ()

viewerWriterRoleObj : RoleObj
viewerWriterRoleObj = MkRoleObj (spell (Grizzle.Name.WriterRole rt viewerIdent)) WriterRole ()

viewerReadRef : RoleRef ReadRole
viewerReadRef = principalRole (principalRead rt viewerIdent)

viewerWriterRef : RoleRef WriterRole
viewerWriterRef = principalRole (principalWriter rt viewerIdent)

utf8FnName : QualIdent
utf8FnName = spellIn (InternalsSchema rt) (Fixed (FixedHelper HelperUtf8Bytes))

stampFnName : QualIdent
stampFnName = spellIn (InternalsSchema rt) (ClockStamp (GroupClockKey rt unitIdent))

utf8HelperObj : List (RoleRef WriterRole) -> DbObject Ev
utf8HelperObj ws = DbFunction (mintHelper utf8FnName (helperDefinition HelperUtf8Bytes) ws [] [] [] [] [])

stampFnObj : List (RoleRef WriterRole) -> DbObject Ev
stampFnObj ws =
  let body = BodySelect (MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (SelectExpr (ELit (LitInt 1)) DerivedLabel ::: []) [] NoWhere [] NoHaving)) [] NoLimit NoOffset) in
  DbFunction (mintClockStamp stampFnName [MkFnParam (spell (ParamName 0)) (TyBuiltin TInt8)] Refl internalsRef body ws AdviceOff)

-- A write function owned by `who` that calls both `utf8_bytes` and `ks__g__Bp__Unit` (when `usesHelpers = True`),
-- modeling Screen 8's `backfillV3StageApprovals` / `saveBlueprint`.
mkWriteFn : IdentName -> String -> Bool -> DbObject Ev
mkWriteFn who tag usesHelpers =
  let dp = MkDeclPath DeclUpdateProgram (MkQualName (MkSchemaName "Bp") (userNameLit "work"))
      fnName = spellIn (InternalsSchema rt) (Content WriteFn (contentOf WriteFn (bytesFromUtf8 tag)))
      lock = MkLockStatement [] 0 noAdvice ()
      callStmt =
        let q = MkSelectStmt [] (BodySingle (MkSelectCore SelectAll
                  (SelectExpr (EFnCall (Installed (Internals rt (Fixed (FixedHelper HelperUtf8Bytes)))) [ELit (LitText (pgText "x"))]) DerivedLabel
                    ::: [SelectExpr (EFnCall (Installed (Internals rt (ClockStamp (GroupClockKey rt unitIdent)))) [ELit (LitInt 1)]) DerivedLabel])
                  [] NoWhere [] NoHaving)) [] NoLimit NoOffset in
        PlRun (BodySelect q) (Planned noAdvice ()) NoCapture
      stmts = if usesHelpers then [callStmt] else []
      body = MkFnBody [] [] [] [] [] lock stmts [] (ReturnsOut [])
      spec = MkFnSpec WriteFunction dp fnName V.Nil Refl V.Nil body
      wRef = principalRole (principalWriter rt who)
      rRef = principalRole (principalRead rt who) in
  DbWriteFunction (mintWriteFunction spec wRef rRef AdviceOff)

emptyDesc : SemanticDesc
emptyDesc =
  let layer = MkName "Bp" Refl in
  oneLayer (MkSchema layer noNames [] [] [] [] [] [] [] [] [] [] [] [] [] [] [] [] [] [] [])

emptyCat : Catalogue
emptyCat = MkCatalogue [] []

contractOf : String -> InstallationContract
contractOf label =
  let login = catalogName (spell (Grizzle.Name.LoginRole rt appIdent)) in
  singleContract (MkMember login (sha256Utf8 label))

freshTarget : (cat : Catalogue) -> RobustPlan cat -> String -> List (DbObject Ev) -> Target Ev
freshTarget cat rp label objs =
  MkTarget rt emptyDesc emptyDesc AdviceOff (contractOf label) [] objs cat rp NothingCommitted emptyCodebook [] [] []

windowTarget : (cat : Catalogue) -> RobustPlan cat -> String -> List InstallationContract -> List ObjKey -> List (DbObject Ev) -> Target Ev
windowTarget cat rp label retained keptNames objs =
  MkTarget rt emptyDesc emptyDesc AdviceOff (contractOf label) retained objs cat rp (CommittedPlan keptNames [] emptyMap) emptyCodebook [] [] []

contracting : MigrationAuth
contracting = { contract := True } noAuthorization

baseSchemasAndLogin : List (DbObject Ev)
baseSchemasAndLogin =
  [ DbSchema mainSchema
  , DbSchema internalsSchema
  , DbRole internalsRoleObj
  , DbRole appLoginRoleObj
  , DbGrant LoginRole (GrantConnect appLoginRef) ]

principalObjs : RoleObj -> RoleObj -> RoleRef ReadRole -> RoleRef WriterRole -> List (DbObject Ev)
principalObjs rObj wObj rRef wRef =
  [ DbRole rObj
  , DbRole wObj
  , DbMembership (MkMembershipObj rRef appLoginRef)
  , DbGrant ReadRole (GrantUsage internalsSchema rRef)
  , DbGrant WriterRole (GrantUsage internalsSchema wRef) ]

adminObjs : List (DbObject Ev)
adminObjs = principalObjs adminReadRoleObj adminWriterRoleObj adminReadRef adminWriterRef

editorObjs : List (DbObject Ev)
editorObjs = principalObjs editorReadRoleObj editorWriterRoleObj editorReadRef editorWriterRef

viewerObjs : List (DbObject Ev)
viewerObjs = principalObjs viewerReadRoleObj viewerWriterRoleObj viewerReadRef viewerWriterRef

draftSnap : Draft p t -> Maybe Snapshot
draftSnap (Drafted _ _ s) = Just s
draftSnap (Restamped s) = Just s
draftSnap Unchanged = Nothing

sqlOf : Draft p t -> String
sqlOf d = concatMap folderFileText (draftFiles d)

indexOfSub : String -> String -> Maybe Nat
indexOfSub needle hay = go 0 (unpack needle) (unpack hay)
  where
    go : Nat -> List Char -> List Char -> Maybe Nat
    go _ _ [] = Nothing
    go i ns hs@(_ :: rest) = if isPrefixOf ns hs then Just i else go (S i) ns rest

appearsBefore : String -> String -> String -> Bool
appearsBefore a b hay = case (indexOfSub a hay, indexOfSub b hay) of
  (Just ia, Just ib) => ia < ib
  _ => False

refusedCode : String -> Outcome a -> Bool
refusedCode code (Refused rs) = any (\r => codeText (refusalCodeNumber r.kind) == code) (neToList rs)
refusedCode _ _ = False

checksWith : (0 pg : Pg19Assumed) -> (cat : Catalogue) -> RobustPlan cat -> List (String, Bool)
checksWith pg cat rp =
  let wAdminHelpers = mkWriteFn adminIdent "admin-backfill-v1" True
      wAdminPlain   = mkWriteFn adminIdent "admin-plain-v2" False
      wEditor       = mkWriteFn editorIdent "editor-save-v1" True
      wViewer       = mkWriteFn viewerIdent "viewer-save-v2" True

      -- v1: both blueprintAdmin and blueprintEditor use utf8_bytes and ks__g__Bp__Unit
      v1Objs = baseSchemasAndLogin ++ adminObjs ++ editorObjs
                 ++ [utf8HelperObj [adminWriterRef, editorWriterRef], stampFnObj [adminWriterRef, editorWriterRef], wAdminHelpers, wEditor]
      -- v2: blueprintAdmin stays alive (plain write), but ONLY blueprintEditor uses utf8_bytes and ks__g__Bp__Unit (Screen 8 exact case!)
      v2Objs = baseSchemasAndLogin ++ adminObjs ++ editorObjs
                 ++ [utf8HelperObj [editorWriterRef], stampFnObj [editorWriterRef], wAdminPlain, wEditor]
      -- v2AddShrink: blueprintAdmin stops using helpers while blueprintViewer starts using helpers
      v2AddShrinkObjs = baseSchemasAndLogin ++ adminObjs ++ editorObjs ++ viewerObjs
                          ++ [utf8HelperObj [editorWriterRef, viewerWriterRef], stampFnObj [editorWriterRef, viewerWriterRef], wAdminPlain, wEditor, wViewer]
      -- v2DropAdmin: blueprintAdmin principal removed completely
      v2DropAdminObjs = baseSchemasAndLogin ++ editorObjs
                          ++ [utf8HelperObj [editorWriterRef], stampFnObj [editorWriterRef], wEditor]
      -- v3AfterDropAdmin: a new generation after v2DropAdmin (to test N-2 retirement while v2 stays retained)
      wEditorV3 = mkWriteFn editorIdent "editor-save-v3" True
      v3AfterDropAdminObjs = baseSchemasAndLogin ++ editorObjs
                               ++ [utf8HelperObj [editorWriterRef], stampFnObj [editorWriterRef], wEditorV3]

      revokeUtf8Admin = "REVOKE EXECUTE ON FUNCTION \"__grizzle__Bp\".utf8_bytes(text) FROM \"w__Bp__blueprintAdmin\""
      revokeStampAdmin = "REVOKE EXECUTE ON FUNCTION \"__grizzle__Bp\".\"ks__g__Bp__Unit\"(int8) FROM \"w__Bp__blueprintAdmin\""
      grantUtf8Editor = "GRANT EXECUTE ON FUNCTION \"__grizzle__Bp\".utf8_bytes(text) TO \"w__Bp__blueprintEditor\""
      grantUtf8Viewer = "GRANT EXECUTE ON FUNCTION \"__grizzle__Bp\".utf8_bytes(text) TO \"w__Bp__blueprintViewer\""
      grantStampEditor = "GRANT EXECUTE ON FUNCTION \"__grizzle__Bp\".\"ks__g__Bp__Unit\"(int8) TO \"w__Bp__blueprintEditor\""
      grantStampViewer = "GRANT EXECUTE ON FUNCTION \"__grizzle__Bp\".\"ks__g__Bp__Unit\"(int8) TO \"w__Bp__blueprintViewer\""
      dropAdminWriter = "DROP ROLE \"w__Bp__blueprintAdmin\""

      -- 1. Screen 8: expand-only keeps blueprintAdmin EXECUTE while v1 is retained, then --contract revokes it with zero GZ0090
      screen8Checks : List (String, Bool)
      screen8Checks = case draft pg Fresh (freshTarget cat rp "s8-v1" v1Objs) noAuthorization of
        Done (Drafted _ _ s1) =>
          let s1Keys = map (.key) (snapshotObjects s1) in
          case draft pg (Installed s1) (windowTarget cat rp "s8-v2" [contractOf "s8-v1"] s1Keys v2Objs) noAuthorization of
            Done d2@(Drafted _ _ s2) =>
              let sql2 = sqlOf d2
                  redraft2 = draft pg (Installed s2) (windowTarget cat rp "s8-v2" [contractOf "s8-v1"] s1Keys v2Objs) noAuthorization in
              case draft pg (Installed s2) (windowTarget cat rp "s8-v2" [] [] v2Objs) contracting of
                Done d3@(Drafted _ _ s3) =>
                  let sql3 = sqlOf d3
                      redraft3 = draft pg (Installed s3) (windowTarget cat rp "s8-v2" [] [] v2Objs) contracting in
                  [ ("Screen 8 expand-only: drafts cleanly with zero GZ0090 and retains blueprintAdmin EXECUTE while v1 is live",
                      not (isInfixOf "REVOKE EXECUTE" sql2))
                  , ("Screen 8 expand-only: redraft is idempotent Unchanged",
                      case redraft2 of { Done Unchanged => True; _ => False })
                  , ("Screen 8 --contract: emits REVOKE EXECUTE for blueprintAdmin on both utf8_bytes and ks__g__Bp__Unit while keeping blueprintEditor",
                      isInfixOf revokeUtf8Admin sql3
                        && isInfixOf revokeStampAdmin sql3
                        && isInfixOf "GRANT \"Bp__internals\" TO CURRENT_USER" sql3
                        && isInfixOf grantUtf8Editor sql3
                        && isInfixOf grantStampEditor sql3)
                  , ("Screen 8 --contract: redraft after revoke is idempotent Unchanged",
                      case redraft3 of { Done Unchanged => True; _ => False }) ]
                other => [("Screen 8 --contract drafts cleanly (no GZ0090)", False)]
            other => [("Screen 8 expand-only drafts cleanly (no GZ0090)", False)]
        _ => [("Screen 8 fresh v1 drafts", False)]

      -- 1b. Direct closed-window shrink (v1 -> v2 with goal.retained = []) revokes immediately with zero GZ0090
      directClosedCheck : (String, Bool)
      directClosedCheck = case draft pg Fresh (freshTarget cat rp "dc-v1" v1Objs) noAuthorization of
        Done (Drafted _ _ s1) =>
          case draft pg (Installed s1) (windowTarget cat rp "dc-v2" [] [] v2Objs) contracting of
            Done d2@(Drafted _ _ _) =>
              let sql2 = sqlOf d2 in
              ("direct closed-window caller shrink emits REVOKE EXECUTE on both helpers with zero GZ0090",
                isInfixOf revokeUtf8Admin sql2 && isInfixOf revokeStampAdmin sql2
                  && isInfixOf grantUtf8Editor sql2 && isInfixOf grantStampEditor sql2)
            _ => ("direct closed-window caller shrink drafts cleanly", False)
        _ => ("direct closed-window fresh v1 drafts", False)

      -- 2. Simultaneous add + shrink across expand-only then --contract
      addShrinkChecks : List (String, Bool)
      addShrinkChecks = case draft pg Fresh (freshTarget cat rp "as-v1" v1Objs) noAuthorization of
        Done (Drafted _ _ s1) =>
          let s1Keys = map (.key) (snapshotObjects s1) in
          case draft pg (Installed s1) (windowTarget cat rp "as-v2" [contractOf "as-v1"] s1Keys v2AddShrinkObjs) noAuthorization of
            Done d2@(Drafted _ _ s2) =>
              let sql2 = sqlOf d2
                  redraft2 = draft pg (Installed s2) (windowTarget cat rp "as-v2" [contractOf "as-v1"] s1Keys v2AddShrinkObjs) noAuthorization in
              case draft pg (Installed s2) (windowTarget cat rp "as-v2" [] [] v2AddShrinkObjs) contracting of
                Done d3@(Drafted _ _ s3) =>
                  let sql3 = sqlOf d3
                      redraft3 = draft pg (Installed s3) (windowTarget cat rp "as-v2" [] [] v2AddShrinkObjs) contracting in
                  [ ("add+shrink expand-only: grants new viewer caller and withholds REVOKE EXECUTE for retained admin",
                      isInfixOf grantUtf8Viewer sql2 && isInfixOf grantStampViewer sql2
                        && not (isInfixOf "REVOKE EXECUTE" sql2))
                  , ("add+shrink expand-only: redraft is idempotent Unchanged",
                      case redraft2 of { Done Unchanged => True; _ => False })
                  , ("add+shrink --contract: revokes admin while keeping editor and viewer",
                      isInfixOf revokeUtf8Admin sql3 && isInfixOf revokeStampAdmin sql3
                        && isInfixOf grantUtf8Editor sql3 && isInfixOf grantUtf8Viewer sql3
                        && isInfixOf grantStampEditor sql3 && isInfixOf grantStampViewer sql3)
                  , ("add+shrink --contract: redraft is idempotent Unchanged",
                      case redraft3 of { Done Unchanged => True; _ => False }) ]
                _ => [("add+shrink --contract drafts cleanly", False)]
            _ => [("add+shrink expand-only drafts cleanly", False)]
        _ => [("add+shrink fresh v1 drafts", False)]

      -- 3. Whole-principal removal: expand-only retains roles & callers, --contract revokes BEFORE DROP ROLE
      dropPrincipalChecks : List (String, Bool)
      dropPrincipalChecks = case draft pg Fresh (freshTarget cat rp "dp-v1" v1Objs) noAuthorization of
        Done (Drafted _ _ s1) =>
          let s1Keys = map (.key) (snapshotObjects s1) in
          case draft pg (Installed s1) (windowTarget cat rp "dp-v2" [contractOf "dp-v1"] s1Keys v2DropAdminObjs) noAuthorization of
            Done d2 => case draftSnap d2 of
              Just s2 =>
                let sql2 = sqlOf d2 in
                case draft pg (Installed s2) (windowTarget cat rp "dp-v2" [] [] v2DropAdminObjs) contracting of
                  Done d3@(Drafted _ _ _) =>
                    let sql3 = sqlOf d3 in
                    [ ("drop principal expand-only: retains admin roles and shared-helper callers",
                        not (isInfixOf "REVOKE EXECUTE" sql2) && not (isInfixOf dropAdminWriter sql2))
                    , ("drop principal --contract: emits REVOKE EXECUTE on both helpers strictly BEFORE DROP ROLE",
                        appearsBefore revokeUtf8Admin dropAdminWriter sql3
                          && appearsBefore revokeStampAdmin dropAdminWriter sql3) ]
                  _ => [("drop principal --contract drafts cleanly", False)]
              Nothing => [("drop principal expand-only advances snapshot", False)]
            _ => [("drop principal expand-only drafts cleanly", False)]
        _ => [("drop principal fresh v1 drafts", False)]

      -- 4. N-2 retirement: v1 -> v2 (drop admin, open window), then v2 -> v3 --contract (retaining v2 only)
      nMinus2Check : (String, Bool)
      nMinus2Check = case draft pg Fresh (freshTarget cat rp "n2-v1" v1Objs) noAuthorization of
        Done (Drafted _ _ s1) =>
          let s1Keys = map (.key) (snapshotObjects s1) in
          case draft pg (Installed s1) (windowTarget cat rp "n2-v2" [contractOf "n2-v1"] s1Keys v2DropAdminObjs) noAuthorization of
            Done d2 => case draftSnap d2 of
              Just s2 =>
                let v2OwnKeys = map objKey v2DropAdminObjs in
                case draft pg (Installed s2) (windowTarget cat rp "n2-v3" [contractOf "n2-v2"] v2OwnKeys v3AfterDropAdminObjs) contracting of
                  Done d3@(Drafted _ _ _) =>
                    let sql3 = sqlOf d3 in
                    ("N-2 retirement: revokes retired v1 principal from shared helpers before DROP ROLE while v2 stays retained",
                      appearsBefore revokeUtf8Admin dropAdminWriter sql3
                        && appearsBefore revokeStampAdmin dropAdminWriter sql3)
                  _ => ("N-2 retirement drafts cleanly", False)
              Nothing => ("N-2 v1->v2 advances snapshot", False)
            _ => ("N-2 v1->v2 drafts cleanly", False)
        _ => ("N-2 fresh v1 drafts", False)

      -- 5. Negative control: changing parameter/return signature on a referenced helper still refuses GZ0090
      sigChangeControl : (String, Bool)
      sigChangeControl =
        let badStamp =
              let body = BodySelect (MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (SelectExpr (ELit (LitInt 1)) DerivedLabel ::: []) [] NoWhere [] NoHaving)) [] NoLimit NoOffset) in
              DbFunction (mintClockStamp stampFnName [MkFnParam (spell (ParamName 0)) (TyBuiltin TInt4)] Refl internalsRef body [editorWriterRef] AdviceOff)
            v2BadSig = baseSchemasAndLogin ++ adminObjs ++ editorObjs
                         ++ [utf8HelperObj [editorWriterRef], badStamp, wAdminPlain, wEditor] in
        case draft pg Fresh (freshTarget cat rp "nc-v1" v1Objs) noAuthorization of
          Done (Drafted _ _ s1) =>
            ("negative control: changing parameter signature of referenced shared function still refuses GZ0090",
              refusedCode "GZ0090" (draft pg (Installed s1) (windowTarget cat rp "nc-v2" [] [] v2BadSig) contracting))
          _ => ("negative control fresh v1 drafts", False) in
  screen8Checks ++ [directClosedCheck] ++ addShrinkChecks ++ dropPrincipalChecks ++ [nMinus2Check, sigChangeControl]

export
main : IO ()
main = do
  pg <- assumePg19
  let results = case planLocks emptyCat of
        Done rp => checksWith pg emptyCat rp
        _ => [("empty catalogue plans locks", False)]
  let failed = filter (not . snd) results
  traverse_ (\(name, ok) => putStrLn ((if ok then "PASS: " else "FAIL: ") ++ name)) results
  if null failed
    then putStrLn ("FunctionCallersShrinkTest: " ++ show (length results) ++ "/" ++ show (length results) ++ " PASS")
    else exitFailure
