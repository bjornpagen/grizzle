||| Regression tests for open-window access retention in `Grizzle.Migrate.Draft` (`keptRolesOf`, `keptAccessOf`,
||| `nextObjects`, `Migrate.Verified`):
|||
||| 1. Bug B exact model: when `v1` installs a content-addressed `w__*` function reading `Extra.Stored` inline under
|||    `writer__reach_0__policy`, `GRANT SELECT (id, val)`, and `GRANT USAGE ON SCHEMA Extra`, an expand-only migration
|||    to `v2` (`goal.retained` non-empty, `v2` no longer emitting that policy or those grants) retains `w__*`,
|||    `writer__reach_0__policy`, `GRANT SELECT`, and `GRANT USAGE` with ZERO `DROP POLICY`, ZERO `REVOKE`, and ZERO
|||    `DROP FUNCTION`, passes `Migrate.Verified`, is idempotent (`Unchanged`) on redraft, and cleanly drops all of
|||    them when `--contract` closes the window (`goal.retained = []`);
||| 2. Removed principal in an open window: retaining `KRole`, `KMembership`, `KGrant`, `KPolicy`, and `w__*` of a
|||    removed principal during expand-only (avoiding `GZ0090 DroppingRetainedDependency` and keeping live predecessor
|||    sessions working), then cleanly dropping them in `RoleCatalog` + `Sequence` order on `--contract`;
||| 3. N-2 retirement when `--contract` advances to a NEW contract (`goal.retained = [v2]`, `CommittedPlan` carrying
|||    only `v2`'s own keys): keeps `v2`'s policy/grants while cleanly dropping `v1`'s obsolete `w__*`, policy, and grants;
||| 4. Content-addressed staging-table grant (`GrantStagingTableInsert` on `st__*`): NOT revoked (`revokedOf`) while
|||    the predecessor contract stays retained, then revoked atomically when `--contract` closes the window (while
|||    `st__*` stays installed as `holdsRows`);
||| 5. Controls:
|||    - dropping an unreferenced table with `--drop` during an open window does NOT retain its policy or grants
|||      (their table dep is absent from `liveNames`, so they drop cleanly with the table);
|||    - modifying a `KPolicy` predicate under the SAME `PolicyKey` during an open window is NOT shadowed by
|||      `keptAccessOf` (emits `AlterPolicy` for matching command; refuses `GZ0090 ChangingInstalled` on command change);
|||    - closing the window (`goal.retained = []`) drops obsolete policies and revokes obsolete grants immediately.
||| 6. `DropHolder` split (`StatedByNext | KeptByWindow | KeptByConsumer | HoldsRows`) and two-folder drop:
|||    - `KeptByWindow`: dropping a table with the principal over it in one folder is refused `GZ0090
|||      DroppingRetainedDependency` with `KeptByWindow`, in exact non-hedging words naming `--contract` and the drain;
|||      the folder without the drop drops nothing and keeps the table and `w__*`, and the drop under `--contract` then
|||      drops `w__*`, the table and the principal's roles.
|||    - `StatedByNext`: dropping a table that a `w__*` the target itself states depends on is refused with
|||      `StatedByNext`, naming no `--contract` route.
|||    - `KeptByConsumer`: dropping a table that a published source view (`ps__*`) kept via `readByOthers` depends on is
|||      refused with `KeptByConsumer` (both with a closed window and with an open window, proving `KeptByConsumer` takes
|||      precedence over `KeptByWindow`), naming the coordinated migration and not `--contract`.
|||    - `HoldsRows`: dropping a domain that a content-addressed staging table (`st__*`, modeling `LoadStage.paramsStageOf`
|||      with a domain-typed column) depends on is refused with `HoldsRows` (both with a closed window under `--contract`
|||      and with an open window, proving `HoldsRows` takes precedence over `KeptByWindow`), naming no `--contract` route.
module RetainWindowAccessTest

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
rt = ident "RetAcc"

extraSchIdent : IdentName
extraSchIdent = ident "Extra"

itemIdent : IdentName
itemIdent = ident "Item"

storedIdent : IdentName
storedIdent = ident "Stored"

disposableIdent : IdentName
disposableIdent = ident "Disposable"

workerIdent : IdentName
workerIdent = ident "worker"

legacyIdent : IdentName
legacyIdent = ident "legacy"

appIdent : IdentName
appIdent = ident "app"

idIdent : IdentName
idIdent = ident "id"

valIdent : IdentName
valIdent = ident "val"

mainSchema : SqlIdent
mainSchema = spell (UserSchema rt)

extraSchema : SqlIdent
extraSchema = spell (UserSchema extraSchIdent)

internalsSchema : SqlIdent
internalsSchema = spell (InternalsSchema rt)

itemTbl : QualIdent
itemTbl = spellIn (UserSchema rt) (UserRelation itemIdent)

storedTbl : QualIdent
storedTbl = spellIn (UserSchema extraSchIdent) (UserRelation storedIdent)

disposableTbl : QualIdent
disposableTbl = spellIn (UserSchema rt) (UserRelation disposableIdent)

idCol : SqlIdent
idCol = spell (UserColumn idIdent)

valCol : SqlIdent
valCol = spell (UserColumn valIdent)

mkTable : IdentName -> QualIdent -> NonEmpty IdentName -> TableObj
mkTable relIdent q cols =
  let mkCol = \c => StoredColumn (spell (UserColumn c)) (TyBuiltin TInt4) (spell (TableConstraint relIdent (NotNullOf c))) Supplied
      MkNonEmpty pkCol _ = cols in
  MkTableObj q Logged (neMap mkCol cols)
    (spell (Derived PrimaryKeyName (OnUser relIdent [])), PlainKey (MkNonEmpty (spell (UserColumn pkCol)) []) Refl)
    [] Written FullPages

stagingTbl : String -> QualIdent
stagingTbl tag = spellIn (InternalsSchema rt) (Content StagingTable (contentOf StagingTable (bytesFromUtf8 tag)))

mkStagingTableObj : String -> TableObj
mkStagingTableObj tag =
  let q = stagingTbl tag
      cId = StoredColumn idCol (TyBuiltin TInt4) (spell (TableConstraint itemIdent (NotNullOf idIdent))) Supplied in
  MkTableObj q Unlogged (MkNonEmpty cId [])
    (spell (Derived PrimaryKeyName (OnUser itemIdent [])), PlainKey (MkNonEmpty idCol []) Refl)
    [] Written FullPages

codeDomIdent : IdentName
codeDomIdent = ident "Code"

codeDom : QualIdent
codeDom = spellIn (UserSchema rt) (UserRelation codeDomIdent)

codeDomObj : DbObject Ev
codeDomObj = DbDomain (MkDomainObj codeDom (TyBuiltin TText) [])

-- A content-addressed staging table with a domain-typed column (modeling `Lower.LoadStage.paramsStageOf`, whose
-- parameter-stage columns carry `sqlTypeOf` rather than the stripped base type).
mkDomainStagingTableObj : String -> QualIdent -> TableObj
mkDomainStagingTableObj tag dom =
  let q = stagingTbl tag
      cId = StoredColumn idCol (TyBuiltin TInt4) (spell (TableConstraint itemIdent (NotNullOf idIdent))) Supplied
      cVal = StoredColumn valCol (TyNamed dom) (spell (TableConstraint itemIdent (NotNullOf valIdent))) Supplied in
  MkTableObj q Unlogged (MkNonEmpty cId [cVal])
    (spell (Derived PrimaryKeyName (OnUser itemIdent [])), PlainKey (MkNonEmpty idCol []) Refl)
    [] Written FullPages

pubSchema : SqlIdent
pubSchema = spell (PublishedSchema rt)

pubSrcView : String -> QualIdent
pubSrcView tag = spellIn (PublishedSchema rt) (Content SourceContent (contentOf SourceContent (bytesFromUtf8 tag)))

selectFrom : QualIdent -> SelectStmt 0
selectFrom src =
  let alias = spell (Alias 0)
      item = SelectExpr (ECol alias idCol) (Labelled idCol) in
  MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (item ::: []) [FromTable (Named src) alias] NoWhere [] NoHaving))
    [] NoLimit NoOffset

mkWriteFn : IdentName -> String -> Maybe QualIdent -> WriteFunctionObj Ev
mkWriteFn who tag readsTbl =
  let dp = MkDeclPath DeclUpdateProgram (MkQualName (MkSchemaName "RetAcc") (userNameLit "work"))
      fnName = spellIn (InternalsSchema rt) (Content WriteFn (contentOf WriteFn (bytesFromUtf8 tag)))
      lock = MkLockStatement [] 0 noAdvice ()
      stmts = case readsTbl of
        Nothing => []
        Just tbl => [PlRun (BodySelect (selectFrom tbl)) (Planned noAdvice ()) NoCapture]
      body = MkFnBody [] [] [] [] [] lock stmts [] (ReturnsOut [])
      spec = MkFnSpec WriteFunction dp fnName V.Nil Refl V.Nil body
      wRef = principalRole (principalWriter rt who)
      rRef = principalRole (principalRead rt who) in
  mintWriteFunction spec wRef rRef AdviceOff

emptyDesc : SemanticDesc
emptyDesc =
  let layer = MkName "Test" Refl in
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

consumerTarget : (cat : Catalogue) -> RobustPlan cat -> String -> List InstallationContract -> List ObjKey -> List ObjKey -> List (DbObject Ev) -> Target Ev
consumerTarget cat rp label retained keptNames readByOthers objs =
  MkTarget rt emptyDesc emptyDesc AdviceOff (contractOf label) retained objs cat rp (CommittedPlan keptNames readByOthers emptyMap) emptyCodebook [] [] []

contracting : MigrationAuth
contracting = { contract := True } noAuthorization

dropAuth : String -> MigrationAuth
dropAuth s = case parseTarget s of
  Found t => MkMigrationAuth [] [MkDropEntry [AtKey "drops", AtIndex 0] t] [] [] NoRetirement [] False
  Missing => noAuthorization

refusedCode : String -> Outcome a -> Bool
refusedCode code (Refused rs) = any (\r => codeText (refusalCodeNumber r.kind) == code) (neToList rs)
refusedCode _ _ = False

-- The words of each refusal that a drop of `dropK` is refused because `keptK`, held as `holder`, depends on it.
dropHeldWords : ObjKind -> ObjKind -> (DropHolder -> Bool) -> Outcome a -> List String
dropHeldWords dropK keptK holder (Refused rs) =
  concatMap (\r => case r.kind of
    NotImplemented (DroppingRetainedDependency dk _ kk _ h) =>
      if dk == dropK && kk == keptK && holder h then [renderDoc (refusalMessage r)] else []
    _ => []) (neToList rs)
dropHeldWords _ _ _ _ = []

isStatedByNext : DropHolder -> Bool
isStatedByNext StatedByNext = True
isStatedByNext _ = False

isKeptByWindow : DropHolder -> Bool
isKeptByWindow KeptByWindow = True
isKeptByWindow _ = False

isKeptByConsumer : DropHolder -> Bool
isKeptByConsumer KeptByConsumer = True
isKeptByConsumer _ = False

isHoldsRows : DropHolder -> Bool
isHoldsRows HoldsRows = True
isHoldsRows _ = False

workerWriterRef : RoleRef WriterRole
workerWriterRef = principalRole (principalWriter rt workerIdent)

workerReadRef : RoleRef ReadRole
workerReadRef = principalRole (principalRead rt workerIdent)

legacyWriterRef : RoleRef WriterRole
legacyWriterRef = principalRole (principalWriter rt legacyIdent)

legacyReadRef : RoleRef ReadRole
legacyReadRef = principalRole (principalRead rt legacyIdent)

appLoginRef : RoleRef LoginRole
appLoginRef = loginRoleRef rt appIdent

workerWriterRoleObj : RoleObj
workerWriterRoleObj = MkRoleObj (roleIdent workerWriterRef) WriterRole ()

workerReadRoleObj : RoleObj
workerReadRoleObj = MkRoleObj (roleIdent workerReadRef) ReadRole ()

legacyWriterRoleObj : RoleObj
legacyWriterRoleObj = MkRoleObj (roleIdent legacyWriterRef) WriterRole ()

legacyReadRoleObj : RoleObj
legacyReadRoleObj = MkRoleObj (roleIdent legacyReadRef) ReadRole ()

appLoginRoleObj : RoleObj
appLoginRoleObj = MkRoleObj (roleIdent appLoginRef) LoginRole (MkConnLimit 4 Refl Refl)

reachPolicyName : SqlIdent
reachPolicyName = spell (TableConstraint storedIdent (PolicyOf (ident "writer") (ident "reach_0")))

v2PolicyName : SqlIdent
v2PolicyName = spell (TableConstraint storedIdent (PolicyOf (ident "writer") (ident "reach_1")))

legacyPolicyName : SqlIdent
legacyPolicyName = spell (TableConstraint itemIdent (PolicyOf legacyIdent (ident "select")))

disposablePolicyName : SqlIdent
disposablePolicyName = spell (TableConstraint disposableIdent (PolicyOf workerIdent (ident "select")))

commonBase : List (DbObject Ev)
commonBase =
  [ DbSchema mainSchema
  , DbSchema extraSchema
  , DbSchema internalsSchema
  , DbRole appLoginRoleObj
  , DbRole workerReadRoleObj
  , DbRole workerWriterRoleObj
  , DbMembership (MkMembershipObj workerReadRef appLoginRef)
  , DbGrant LoginRole (GrantConnect appLoginRef)
  , DbGrant ReadRole (GrantUsage internalsSchema workerReadRef)
  , DbGrant WriterRole (GrantUsage mainSchema workerWriterRef)
  , DbTable (mkTable itemIdent itemTbl (MkNonEmpty idIdent []))
  , DbRlsEnable itemTbl
  , DbTable (mkTable storedIdent storedTbl (MkNonEmpty idIdent [valIdent]))
  , DbRlsEnable storedTbl ]

checksWith : (0 pg : Pg19Assumed) -> (cat : Catalogue) -> RobustPlan cat -> List (String, Bool)
checksWith pg cat rp =
  let -- 1. Bug B exact model: writer__reach_0__policy + GRANT SELECT + GRANT USAGE on Extra.Stored alongside w__v1
      wV1 = DbWriteFunction (mkWriteFn workerIdent "write-v1-inline" (Just storedTbl))
      wV2 = DbWriteFunction (mkWriteFn workerIdent "write-v2-internals" Nothing)
      pReach = DbRlsPolicy (MkRlsPolicyObj reachPolicyName storedTbl ForSelect WriterRole WriterCommand workerWriterRef (SelectUsing (ELit (LitBool True))))
      gUsageExtra = DbGrant WriterRole (GrantUsage extraSchema workerWriterRef)
      gSelId = DbGrant WriterRole (GrantSelect storedTbl idCol workerWriterRef)
      gSelVal = DbGrant WriterRole (GrantSelect storedTbl valCol workerWriterRef)
      v1Objs = commonBase ++ [gUsageExtra, gSelId, gSelVal, pReach, wV1]
      v2Objs = commonBase ++ [wV2]
      cV1 = contractOf "c-v1"
      bugBChecks = case draft pg Fresh (freshTarget cat rp "c-v1" v1Objs) noAuthorization of
        Done (Drafted _ _ s1) =>
          let s1Keys = map (.key) (snapshotObjects s1)
              tV2Open = windowTarget cat rp "c-v2" [cV1] s1Keys v2Objs in
          case draft pg (Installed s1) tV2Open noAuthorization of
            Done d2@(Drafted _ _ s2) =>
              let sql2 = concatMap folderFileText (draftFiles d2)
                  s2Keys = map (.key) (snapshotObjects s2)
                  redraft2 = draft pg (Installed s2) (windowTarget cat rp "c-v2" [cV1] s2Keys v2Objs) noAuthorization
                  tV3Close = windowTarget cat rp "c-v2" [] [] v2Objs
                  closed = draft pg (Installed s2) tV3Close contracting in
              [ ("Bug B expand-only retains writer__reach_0__policy, GRANT SELECT, GRANT USAGE and w__v1 (zero DROP POLICY / REVOKE / DROP FUNCTION)",
                  not (isInfixOf "DROP POLICY" sql2)
                    && not (isInfixOf "REVOKE SELECT" sql2)
                    && not (isInfixOf "REVOKE USAGE" sql2)
                    && not (isInfixOf "DROP FUNCTION" sql2)
                    && elem (objKey wV1) s2Keys
                    && elem (objKey pReach) s2Keys
                    && elem (objKey gSelId) s2Keys
                    && elem (objKey gSelVal) s2Keys
                    && elem (objKey gUsageExtra) s2Keys)
              , ("Bug B open-window redraft without --contract is Unchanged",
                  case redraft2 of { Done Unchanged => True; _ => False })
              , ("Bug B --contract closes window and cleanly drops w__v1, writer__reach_0__policy, GRANT SELECT and GRANT USAGE",
                  case closed of
                    Done d3@(Drafted _ _ s3) =>
                      let sql3 = concatMap folderFileText (draftFiles d3)
                          s3Keys = map (.key) (snapshotObjects s3) in
                      isInfixOf "DROP FUNCTION" sql3
                        && isInfixOf "DROP POLICY \"writer__reach_0__policy\" ON \"Extra\".\"Stored\"" sql3
                        && isInfixOf "REVOKE SELECT (\"id\") ON TABLE \"Extra\".\"Stored\" FROM \"w__RetAcc__worker\"" sql3
                        && isInfixOf "REVOKE SELECT (\"val\") ON TABLE \"Extra\".\"Stored\" FROM \"w__RetAcc__worker\"" sql3
                        && isInfixOf "REVOKE USAGE ON SCHEMA \"Extra\" FROM \"w__RetAcc__worker\"" sql3
                        && not (elem (objKey wV1) s3Keys)
                        && not (elem (objKey pReach) s3Keys)
                        && not (elem (objKey gSelId) s3Keys)
                        && not (elem (objKey gUsageExtra) s3Keys)
                    _ => False) ]
            _ => [("Bug B expand-only drafts cleanly", False)]
        _ => [("Bug B fresh v1 drafts cleanly", False)]

      -- 2. Removed principal in an open window: retains KRole, KMembership, KGrant, KPolicy, w__* then drops all on --contract
      wLegacy = DbWriteFunction (mkWriteFn legacyIdent "write-legacy" (Just itemTbl))
      mLegacy = DbMembership (MkMembershipObj legacyReadRef appLoginRef)
      gLegacyUsage = DbGrant ReadRole (GrantUsage mainSchema legacyReadRef)
      gLegacySel = DbGrant ReadRole (GrantSelect itemTbl idCol legacyReadRef)
      pLegacy = DbRlsPolicy (MkRlsPolicyObj legacyPolicyName itemTbl ForSelect ReadRole ReadsAsRead legacyReadRef (SelectUsing (ELit (LitBool True))))
      withLegacyObjs = commonBase ++
        [ DbRole legacyReadRoleObj, DbRole legacyWriterRoleObj, mLegacy, gLegacyUsage, gLegacySel, pLegacy, wLegacy ]
      principalChecks = case draft pg Fresh (freshTarget cat rp "p-v1" withLegacyObjs) noAuthorization of
        Done (Drafted _ _ sp1) =>
          let sp1Keys = map (.key) (snapshotObjects sp1)
              tRemoveOpen = windowTarget cat rp "p-v2" [contractOf "p-v1"] sp1Keys v2Objs in
          case draft pg (Installed sp1) tRemoveOpen noAuthorization of
            Done dP2@(Drafted _ _ sp2) =>
              let sqlP2 = concatMap folderFileText (draftFiles dP2)
                  sp2Keys = map (.key) (snapshotObjects sp2)
                  contracted = draft pg (Installed sp2) (windowTarget cat rp "p-v2" [] [] v2Objs) contracting in
              [ ("removing principal in open window retains KRole, KMembership, KGrant, KPolicy and w__* with zero drops",
                  not (isInfixOf "DROP ROLE" sqlP2)
                    && not (isInfixOf "DROP POLICY" sqlP2)
                    && not (isInfixOf "DROP FUNCTION" sqlP2)
                    && not (isInfixOf "REVOKE SELECT" sqlP2)
                    && not (isInfixOf "REVOKE USAGE" sqlP2)
                    && not (isInfixOf "REVOKE \"r__RetAcc__legacy\"" sqlP2)
                    && elem (roleKey (roleIdent legacyReadRef)) sp2Keys
                    && elem (roleKey (roleIdent legacyWriterRef)) sp2Keys
                    && elem (objKey mLegacy) sp2Keys
                    && elem (objKey pLegacy) sp2Keys
                    && elem (objKey gLegacySel) sp2Keys
                    && elem (objKey wLegacy) sp2Keys)
              , ("--contract after principal removal drops w__*, policy, grants, membership and both roles in RoleCatalog order",
                  case contracted of
                    Done dP3@(Drafted _ _ sp3) =>
                      let sqlP3 = concatMap folderFileText (draftFiles dP3)
                          sp3Keys = map (.key) (snapshotObjects sp3) in
                      isInfixOf "DROP POLICY \"legacy__select__policy\"" sqlP3
                        && isInfixOf "REVOKE \"r__RetAcc__legacy\" FROM \"l__RetAcc__app\"" sqlP3
                        && isInfixOf "DROP ROLE \"r__RetAcc__legacy\"" sqlP3
                        && isInfixOf "DROP ROLE \"w__RetAcc__legacy\"" sqlP3
                        && not (elem (roleKey (roleIdent legacyReadRef)) sp3Keys)
                        && not (elem (roleKey (roleIdent legacyWriterRef)) sp3Keys)
                        && not (elem (objKey mLegacy) sp3Keys)
                    _ => False) ]
            _ => [("removing principal in open window drafts without DroppingRetainedDependency", False)]
        _ => [("fresh installation with legacy principal drafts", False)]

      -- 3. N-2 retirement when --contract advances to a NEW contract (v1 -> v2 expand -> v3 new contract --contract):
      --    v2's policy/grant stay retained while v1's obsolete w__v1, pReach, gSelId drop cleanly.
      pV2 = DbRlsPolicy (MkRlsPolicyObj v2PolicyName storedTbl ForSelect WriterRole WriterCommand workerWriterRef (SelectUsing (ELit (LitBool True))))
      wV3 = DbWriteFunction (mkWriteFn workerIdent "write-v3-clean" Nothing)
      v2WithOwnPolicy = commonBase ++ [gUsageExtra, gSelVal, pV2, wV2]
      v3Clean = commonBase ++ [wV3]
      nMinus2Check = case draft pg Fresh (freshTarget cat rp "n-v1" v1Objs) noAuthorization of
        Done (Drafted _ _ sn1) =>
          let sn1Keys = map (.key) (snapshotObjects sn1) in
          case draft pg (Installed sn1) (windowTarget cat rp "n-v2" [contractOf "n-v1"] sn1Keys v2WithOwnPolicy) noAuthorization of
            Done (Drafted _ _ sn2) =>
              -- --contract advancing to n-v3 keeps ONLY n-v2's own keys in CommittedPlan (retiring n-v1)
              let v2OwnKeys = map objKey v2WithOwnPolicy
                  tN3 = windowTarget cat rp "n-v3" [contractOf "n-v2"] v2OwnKeys v3Clean in
              case draft pg (Installed sn2) tN3 contracting of
                Done dN3@(Drafted _ _ sn3) =>
                  let sqlN3 = concatMap folderFileText (draftFiles dN3)
                      sn3Keys = map (.key) (snapshotObjects sn3) in
                  ("N-2 retirement with --contract advancing to new contract keeps v2's access while dropping v1's obsolete w__v1, policy and grant",
                    isInfixOf "DROP POLICY \"writer__reach_0__policy\"" sqlN3
                      && isInfixOf "REVOKE SELECT (\"id\")" sqlN3
                      && isInfixOf "DROP FUNCTION" sqlN3
                      && not (isInfixOf "DROP POLICY \"writer__reach_1__policy\"" sqlN3)
                      && not (isInfixOf "REVOKE SELECT (\"val\")" sqlN3)
                      && elem (objKey pV2) sn3Keys
                      && elem (objKey gSelVal) sn3Keys
                      && elem (objKey wV2) sn3Keys
                      && not (elem (objKey pReach) sn3Keys)
                      && not (elem (objKey gSelId) sn3Keys)
                      && not (elem (objKey wV1) sn3Keys))
                _ => ("N-2 retirement with --contract advancing to new contract drafts", False)
            _ => ("N-2 step 2 expand drafts", False)
        _ => ("N-2 step 1 fresh drafts", False)

      -- 4. Content-addressed staging-table grant (`GrantStagingTableInsert` on `st__*`):
      --    NOT revoked while predecessor stays retained, revoked atomically on `--contract` (while `st__*`, a table,
      --    stays installed).
      st1 = mkStagingTableObj "stage-v1"
      st2 = mkStagingTableObj "stage-v2"
      gSt1 = DbGrant ReadRole (GrantStagingTableInsert (stagingTbl "stage-v1") idCol workerReadRef)
      gSt2 = DbGrant ReadRole (GrantStagingTableInsert (stagingTbl "stage-v2") idCol workerReadRef)
      stV1Objs = commonBase ++ [DbTable st1, gSt1]
      stV2Objs = commonBase ++ [DbTable st2, gSt2]
      stagingChecks = case draft pg Fresh (freshTarget cat rp "st-v1" stV1Objs) noAuthorization of
        Done (Drafted _ _ ss1) =>
          let ss1Keys = map (.key) (snapshotObjects ss1) in
          case draft pg (Installed ss1) (windowTarget cat rp "st-v2" [contractOf "st-v1"] ss1Keys stV2Objs) noAuthorization of
            Done dS2@(Drafted _ _ ss2) =>
              let sqlS2 = concatMap folderFileText (draftFiles dS2)
                  ss2Keys = map (.key) (snapshotObjects ss2) in
              [ ("content-addressed GrantStagingTableInsert on st__v1 is retained (not revoked) during open window",
                  not (isInfixOf "REVOKE INSERT" sqlS2)
                    && elem (typeRelKey (stagingTbl "stage-v1")) ss2Keys
                    && elem (objKey gSt1) ss2Keys)
              , ("content-addressed GrantStagingTableInsert on st__v1 is revoked on --contract while st__v1, a table, stays installed",
                  case draft pg (Installed ss2) (windowTarget cat rp "st-v2" [] [] stV2Objs) contracting of
                    Done dS3@(Drafted _ _ ss3) =>
                      let sqlS3 = concatMap folderFileText (draftFiles dS3)
                          ss3Keys = map (.key) (snapshotObjects ss3) in
                      isInfixOf "REVOKE INSERT (\"id\")" sqlS3
                        && elem (typeRelKey (stagingTbl "stage-v1")) ss3Keys
                        && not (elem (objKey gSt1) ss3Keys)
                    _ => False) ]
            _ => [("staging table expand-only drafts", False)]
        _ => [("staging table fresh v1 drafts", False)]

      -- 5. Controls:
      --    (a) dropping an unreferenced table with --drop during an open window drops its policy & grant cleanly
      --    (b) modifying a KPolicy predicate under the SAME key during an open window still refuses GZ0090
      --    (c) closed window (retained = []) drops obsolete policy & grant immediately
      dispTblObj = DbTable (mkTable disposableIdent disposableTbl (MkNonEmpty idIdent []))
      dispRls = DbRlsEnable disposableTbl
      dispGrant = DbGrant ReadRole (GrantSelect disposableTbl idCol workerReadRef)
      dispPolicy = DbRlsPolicy (MkRlsPolicyObj disposablePolicyName disposableTbl ForSelect ReadRole ReadsAsRead workerReadRef (SelectUsing (ELit (LitBool True))))
      withDispObjs = commonBase ++ [dispTblObj, dispRls, dispGrant, dispPolicy]
      dropTableInWindowCheck = case draft pg Fresh (freshTarget cat rp "d-v1" withDispObjs) noAuthorization of
        Done (Drafted _ _ sd1) =>
          let sd1Keys = map (.key) (snapshotObjects sd1) in
          case draft pg (Installed sd1) (windowTarget cat rp "d-v2" [contractOf "d-v1"] sd1Keys commonBase) (dropAuth "RetAcc.Disposable") of
            Done dD2@(Drafted _ _ sd2) =>
              let sqlD2 = concatMap folderFileText (draftFiles dD2)
                  sd2Keys = map (.key) (snapshotObjects sd2) in
              ("dropping unreferenced table with --drop during open window does not falsely retain its policy or grant",
                isInfixOf "DROP TABLE \"RetAcc\".\"Disposable\"" sqlD2
                  && not (elem (objKey dispPolicy) sd2Keys)
                  && not (elem (objKey dispGrant) sd2Keys))
            _ => ("dropping unreferenced table with --drop during open window drafts", False)
        _ => ("fresh installation with Disposable table drafts", False)

      pReachModified = DbRlsPolicy (MkRlsPolicyObj reachPolicyName storedTbl ForSelect WriterRole WriterCommand workerWriterRef (SelectUsing (ELit (LitBool False))))
      pReachWrongCmd = DbRlsPolicy (MkRlsPolicyObj reachPolicyName storedTbl ForDelete WriterRole WriterCommand workerWriterRef (DeleteUsing (ELit (LitBool False))))
      sameKeyChangedPolicyCheck = case draft pg Fresh (freshTarget cat rp "m-v1" v1Objs) noAuthorization of
        Done (Drafted _ _ sm1) =>
          let sm1Keys = map (.key) (snapshotObjects sm1)
              v2ModObjs = commonBase ++ [gUsageExtra, gSelId, gSelVal, pReachModified, wV2]
              v2WrongCmdObjs = commonBase ++ [gUsageExtra, gSelId, gSelVal, pReachWrongCmd, wV2]
              alterOk = case draft pg (Installed sm1) (windowTarget cat rp "m-v2" [contractOf "m-v1"] sm1Keys v2ModObjs) noAuthorization of
                Done dM2@(Drafted _ _ _) =>
                  let sqlM2 = concatMap folderFileText (draftFiles dM2) in
                  isInfixOf "ALTER POLICY \"writer__reach_0__policy\" ON \"Extra\".\"Stored\"" sqlM2
                _ => False
              wrongCmdRefused = refusedCode "GZ0090" (draft pg (Installed sm1) (windowTarget cat rp "m-v2b" [contractOf "m-v1"] sm1Keys v2WrongCmdObjs) noAuthorization) in
          ("modifying a KPolicy under the same PolicyKey during an open window is not shadowed by keptAccessOf (emits ALTER POLICY for matching command and refuses GZ0090 on command change)",
            alterOk && wrongCmdRefused)
        _ => ("fresh installation for same-key policy control drafts", False)

      closedWindowDropsImmediatelyCheck = case draft pg Fresh (freshTarget cat rp "cl-v1" v1Objs) noAuthorization of
        Done (Drafted _ _ sc1) =>
          case draft pg (Installed sc1) (windowTarget cat rp "cl-v2" [] [] v2Objs) contracting of
            Done dC2@(Drafted _ _ sc2) =>
              let sqlC2 = concatMap folderFileText (draftFiles dC2)
                  sc2Keys = map (.key) (snapshotObjects sc2) in
              ("closed window (retained = []) drops obsolete policy and grants immediately",
                isInfixOf "DROP POLICY \"writer__reach_0__policy\"" sqlC2
                  && isInfixOf "REVOKE SELECT (\"id\")" sqlC2
                  && not (elem (objKey pReach) sc2Keys)
                  && not (elem (objKey gSelId) sc2Keys))
            _ => ("closed window drop drafts", False)
        _ => ("fresh installation for closed-window control drafts", False)

      -- 6. DropHolder exact split (`KeptByWindow`, `StatedByNext`, `KeptByConsumer`, `HoldsRows`) and two-folder drop.
      --    The next generation states `wV2`, so each of its folders has a change to draft.
      wDisp = DbWriteFunction (mkWriteFn legacyIdent "write-disposable" (Just disposableTbl))
      legacyOverDisp = [DbRole legacyReadRoleObj, DbRole legacyWriterRoleObj, mLegacy, wDisp]
      keepsTable = v2Objs ++ [dispTblObj, dispRls]
      dropDisposable = dropAuth "RetAcc.Disposable"
      servedDropChecks = case draft pg Fresh (freshTarget cat rp "s-v1" (commonBase ++ [dispTblObj, dispRls] ++ legacyOverDisp)) noAuthorization of
        Done (Drafted _ _ sv1) =>
          let sv1Keys = map (.key) (snapshotObjects sv1)
              window = windowTarget cat rp "s-v2" [contractOf "s-v1"] sv1Keys
              oneFolder = dropHeldWords KTable KWriteFunction isKeptByWindow
                            (draft pg (Installed sv1) (window v2Objs) dropDisposable)
              statedFolder = dropHeldWords KTable KWriteFunction isStatedByNext
                               (draft pg (Installed sv1) (window (v2Objs ++ legacyOverDisp)) dropDisposable) in
          [ ("KeptByWindow: one folder dropping a table with the principal over it is refused GZ0090 without hedging, naming --contract and the drain",
              refusedCode "GZ0090" (draft pg (Installed sv1) (window v2Objs) dropDisposable)
                && not (null oneFolder)
                && all (\w => isInfixOf "which a generation the installation still serves keeps" w
                                && isInfixOf "--contract" w && isInfixOf "drained" w
                                && not (isInfixOf "if a generation" w)
                                && not (isInfixOf "grizzle gc" w)) oneFolder)
          , ("StatedByNext: a table's drop that a w__* the target states depends on is refused GZ0090 with StatedByNext, naming no route",
              not (null statedFolder)
                && all (\w => isInfixOf "which the next schema states" w && not (isInfixOf "--contract" w)) statedFolder) ]
            ++ (case draft pg (Installed sv1) (window keepsTable) noAuthorization of
                  Done dA@(Drafted _ _ sa) =>
                    let sqlA = concatMap folderFileText (draftFiles dA)
                        saKeys = map (.key) (snapshotObjects sa) in
                    [ ("the folder without the drop drops nothing and keeps the table and the w__*",
                        not (isInfixOf "DROP " sqlA)
                          && elem (objKey wDisp) saKeys
                          && elem (objKey dispTblObj) saKeys)
                    , ("the drop under --contract then drops the w__*, the table and the principal's roles",
                        case draft pg (Installed sa) (windowTarget cat rp "s-v2" [] [] v2Objs) ({ contract := True } dropDisposable) of
                          Done dB@(Drafted _ _ sb) =>
                            let sqlB = concatMap folderFileText (draftFiles dB)
                                sbKeys = map (.key) (snapshotObjects sb) in
                            isInfixOf "DROP FUNCTION" sqlB
                              && isInfixOf "DROP TABLE \"RetAcc\".\"Disposable\"" sqlB
                              && isInfixOf "DROP ROLE \"r__RetAcc__legacy\"" sqlB
                              && isInfixOf "DROP ROLE \"w__RetAcc__legacy\"" sqlB
                              && not (elem (objKey wDisp) sbKeys)
                              && not (elem (objKey dispTblObj) sbKeys)
                          _ => False) ]
                  _ => [("the folder without the drop drafts", False)])
        _ => [("fresh installation with a principal over Disposable drafts", False)]

      -- 6b. KeptByConsumer: a published source view (`ps__*`) kept by `readByOthers` refuses dropping its base table
      --     with `KeptByConsumer`, both when the window is closed and when the window is open (`KeptByConsumer` takes
      --     precedence over `KeptByWindow`).
      pubR = publisherRole rt
      pubReach = [GrantUsage mainSchema pubR, GrantSelect disposableTbl idCol pubR]
      pubView = pubSrcView "disp-pub-v1"
      pubViewKey = typeRelKey pubView
      pubViewObj = DbView (MkViewObj pubView SourceBarrierView Barriered (PublisherOwns pubR pubReach) (selectFrom disposableTbl) absurd)
      pubV1Objs = commonBase ++ [dispTblObj, DbSchema pubSchema, DbRole (publisherRoleObj rt)]
                    ++ map (DbGrant PublisherRole) pubReach ++ [pubViewObj]
      consumerDropChecks = case draft pg Fresh (freshTarget cat rp "c-pub-v1" pubV1Objs) noAuthorization of
        Done (Drafted _ _ scv1) =>
          let scv1Keys = map (.key) (snapshotObjects scv1)
              closedOut = draft pg (Installed scv1)
                            (consumerTarget cat rp "c-pub-v2" [] [] [pubViewKey] v2Objs)
                            ({ contract := True } dropDisposable)
              openOut = draft pg (Installed scv1)
                          (consumerTarget cat rp "c-pub-v2" [contractOf "c-pub-v1"] scv1Keys [pubViewKey] v2Objs)
                          dropDisposable
              closedWords = dropHeldWords KTable KView isKeptByConsumer closedOut
              openWords = dropHeldWords KTable KView isKeptByConsumer openOut
              okConsumer = \ws => not (null ws) && all (\w =>
                isInfixOf "which another installation's committed reads keep" w
                  && isInfixOf "coordinated migration" w
                  && not (isInfixOf "--contract" w)
                  && not (isInfixOf "grizzle gc" w)) ws in
          [ ("KeptByConsumer: dropping a table kept by readByOthers (closed window) refuses GZ0090 with KeptByConsumer",
              okConsumer closedWords)
          , ("KeptByConsumer > KeptByWindow: dropping a table kept by both readByOthers and open window refuses with KeptByConsumer (never falsely advising --contract)",
              okConsumer openWords && null (dropHeldWords KTable KView isKeptByWindow openOut)) ]
        _ => [("fresh installation with published source view over Disposable drafts", False)]

      -- 6c. HoldsRows (and the `LoadStage.paramsStageOf` domain-typed staging table corner): a content-addressed
      --     staging table (`st__*`) with a domain-typed column stays installed because `holdsRows` is permanent, so
      --     dropping the domain is refused with `HoldsRows` both under `--contract` (closed window) and during an open
      --     window (`HoldsRows` takes precedence over `KeptByWindow`).
      stDom = mkDomainStagingTableObj "params-stage-code" codeDom
      domStageV1Objs = commonBase ++ [codeDomObj, DbTable stDom]
      holdsRowsDropChecks = case draft pg Fresh (freshTarget cat rp "hr-v1" domStageV1Objs) noAuthorization of
        Done (Drafted _ _ shr1) =>
          let shr1Keys = map (.key) (snapshotObjects shr1)
              closedOut = draft pg (Installed shr1)
                            (windowTarget cat rp "hr-v2" [] [] v2Objs)
                            contracting
              openOut = draft pg (Installed shr1)
                          (windowTarget cat rp "hr-v2" [contractOf "hr-v1"] shr1Keys v2Objs)
                          noAuthorization
              closedWords = dropHeldWords KDomain KTable isHoldsRows closedOut
              openWords = dropHeldWords KDomain KTable isHoldsRows openOut
              okRows = \ws => not (null ws) && all (\w =>
                isInfixOf "kept because a content-addressed table holds rows and is never released by a migration" w
                  && not (isInfixOf "--contract" w)
                  && not (isInfixOf "grizzle gc" w)) ws in
          [ ("HoldsRows: dropping a domain pinned by a content-addressed staging table (closed window / --contract) refuses GZ0090 with HoldsRows",
              okRows closedWords)
          , ("HoldsRows > KeptByWindow: dropping a domain pinned by a staging table during an open window refuses with HoldsRows (never falsely advising --contract)",
              okRows openWords && null (dropHeldWords KDomain KTable isKeptByWindow openOut)) ]
        _ => [("fresh installation with domain-typed staging table drafts", False)]

      prRoleObj : RoleObj
      prRoleObj = MkRoleObj (spell (Grizzle.Name.PolicyReaderRole rt)) Grizzle.Ddl.Role.PolicyReaderRole ()
      prRoleRef : RoleRef Grizzle.Ddl.Role.PolicyReaderRole
      prRoleRef = roleRef (MkRoleObj (spell (Grizzle.Name.PolicyReaderRole rt)) Grizzle.Ddl.Role.PolicyReaderRole ())
      prUsageExtra : DbObject Ev
      prUsageExtra = DbGrant Grizzle.Ddl.Role.PolicyReaderRole (GrantUsage extraSchema prRoleRef)
      prUsageInternals : DbObject Ev
      prUsageInternals = DbGrant Grizzle.Ddl.Role.PolicyReaderRole (GrantUsage internalsSchema prRoleRef)
      prSelId : DbObject Ev
      prSelId = DbGrant Grizzle.Ddl.Role.PolicyReaderRole (GrantSelect storedTbl idCol prRoleRef)
      prSelVal : DbObject Ev
      prSelVal = DbGrant Grizzle.Ddl.Role.PolicyReaderRole (GrantSelect storedTbl valCol prRoleRef)
      prPolName = spell (TableConstraint storedIdent (PolicyOf (ident "policy") (ident "policy_reader")))
      prPol : DbObject Ev
      prPol = DbRlsPolicy (MkRlsPolicyObj prPolName storedTbl ForSelect Grizzle.Ddl.Role.PolicyReaderRole ReadsAsPolicyReader prRoleRef (SelectUsing (ELit (LitBool True))))
      workerItemSelName = spell (TableConstraint itemIdent (PolicyOf workerIdent (ident "select")))
      gWorkerUsageMain : DbObject Ev
      gWorkerUsageMain = DbGrant ReadRole (GrantUsage mainSchema workerReadRef)
      gWorkerSelItem : DbObject Ev
      gWorkerSelItem = DbGrant ReadRole (GrantSelect itemTbl idCol workerReadRef)
      mkPrFn : ContentName -> List SqlIdent -> SqlExpr 0 NotNull -> DbObject Ev
      mkPrFn cn cols cond =
        let fnQ = spellIn (InternalsSchema rt) (Content PolicyReaderFn cn)
            a0 = spell (Alias 0)
            inner = MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (SelectExpr (ELit (LitInt 1)) DerivedLabel ::: [])
              [FromTable (Named storedTbl) a0] (WhereExpr (Holds cond ::: [])) [] NoHaving)) [] NoLimit NoOffset
            outer = MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (SelectTerm (ItemMark inner) DerivedLabel ::: [])
              [] NoWhere [] NoHaving)) [] NoLimit NoOffset in
        DbFunction (mintPolicyReader fnQ prRoleRef outer storedTbl cols [extraSchema, internalsSchema] prPolName (roleIdent workerReadRef) AdviceOff)
      prCn1 = contentOf PolicyReaderFn (bytesFromUtf8 "roster-v1")
      prFn1 = mkPrFn prCn1 [idCol] (EBinOp OpEq (ECol (spell (Alias 0)) idCol) (ELit (LitInt 1)))
      prCn2 = contentOf PolicyReaderFn (bytesFromUtf8 "roster-v2")
      prFn2 = mkPrFn prCn2 [idCol, valCol] (EBinOp OpAnd (EBinOp OpEq (ECol (spell (Alias 0)) idCol) (ELit (LitInt 1))) (EBinOp OpEq (ECol (spell (Alias 0)) valCol) (ELit (LitInt 2))))
      callPr : ContentName -> SqlExpr 0 NotNull
      callPr cn = EInitPlan (EFnCall (Installed (Internals rt (Content PolicyReaderFn cn))) [])
      polAll : DbObject Ev
      polAll = DbRlsPolicy (MkRlsPolicyObj workerItemSelName itemTbl ForSelect ReadRole ReadsAsRead workerReadRef (SelectUsing (ELit (LitBool True))))
      polR1 : DbObject Ev
      polR1 = DbRlsPolicy (MkRlsPolicyObj workerItemSelName itemTbl ForSelect ReadRole ReadsAsRead workerReadRef (SelectUsing (callPr prCn1)))
      polR2 : DbObject Ev
      polR2 = DbRlsPolicy (MkRlsPolicyObj workerItemSelName itemTbl ForSelect ReadRole ReadsAsRead workerReadRef (SelectUsing (callPr prCn2)))
      rBase = commonBase ++ [gWorkerUsageMain, gWorkerSelItem]
      rV1Objs = rBase ++ [polAll]
      rV2Objs = rBase ++ [DbRole prRoleObj, prUsageExtra, prUsageInternals, prSelId, prPol, prFn1, polR1]
      rV3Objs = rBase ++ [DbRole prRoleObj, prUsageExtra, prUsageInternals, prSelId, prSelVal, prPol, prFn2, polR2]
      rosterMigrationChecks : List (String, Bool)
      rosterMigrationChecks = case draft pg Fresh (freshTarget cat rp "r-v1" rV1Objs) noAuthorization of
        Done (Drafted _ _ sr1) =>
          let sr1Keys = map (.key) (snapshotObjects sr1) in
          case draft pg (Installed sr1) (windowTarget cat rp "r-v2" [contractOf "r-v1"] sr1Keys rV2Objs) noAuthorization of
            Done dr2@(Drafted _ _ sr2) =>
              let sqlR2 = concatMap folderFileText (draftFiles dr2)
                  sr2Keys = map (.key) (snapshotObjects sr2) in
              case draft pg (Installed sr2) (windowTarget cat rp "r-v3" [contractOf "r-v2"] sr2Keys rV3Objs) noAuthorization of
                Done dr3@(Drafted _ _ sr3) =>
                  let sqlR3 = concatMap folderFileText (draftFiles dr3) in
                  case draft pg (Installed sr3) (windowTarget cat rp "r-v4" [] [] rV1Objs) contracting of
                    Done dr4@(Drafted _ _ sr4) =>
                      let sqlR4 = concatMap folderFileText (draftFiles dr4)
                          sr4Keys = map (.key) (snapshotObjects sr4) in
                      [ ("roster migration v1->v2 adds PolicyReaderRole, grants, helper function, and ALTER POLICY",
                          isInfixOf "CREATE ROLE \"RetAcc__policy_reader\"" sqlR2
                            && isInfixOf "GRANT SELECT (\"id\") ON TABLE \"Extra\".\"Stored\" TO \"RetAcc__policy_reader\"" sqlR2
                            && isInfixOf "CREATE POLICY \"policy__policy_reader__policy\" ON \"Extra\".\"Stored\"" sqlR2
                            && isInfixOf "CREATE FUNCTION \"__grizzle__RetAcc\".pr__" sqlR2
                            && isInfixOf "ALTER POLICY \"worker__select__policy\" ON \"RetAcc\".\"Item\"" sqlR2)
                      , ("roster migration v2->v3 alters RosterBound with new column grant, new helper, and ALTER POLICY",
                          isInfixOf "GRANT SELECT (\"val\") ON TABLE \"Extra\".\"Stored\" TO \"RetAcc__policy_reader\"" sqlR3
                            && isInfixOf "CREATE FUNCTION \"__grizzle__RetAcc\".pr__" sqlR3
                            && isInfixOf "ALTER POLICY \"worker__select__policy\" ON \"RetAcc\".\"Item\"" sqlR3)
                      , ("roster migration v3->v4 --contract removes RosterBound via ALTER POLICY and drops PolicyReaderRole + helper + policy + grants",
                          isInfixOf "ALTER POLICY \"worker__select__policy\" ON \"RetAcc\".\"Item\"" sqlR4
                            && isInfixOf "DROP POLICY \"policy__policy_reader__policy\" ON \"Extra\".\"Stored\"" sqlR4
                            && isInfixOf "DROP FUNCTION \"__grizzle__RetAcc\".pr__" sqlR4
                            && isInfixOf "DROP ROLE \"RetAcc__policy_reader\"" sqlR4
                            && not (elem (objKey {ev = Ev} (DbRole prRoleObj)) sr4Keys)) ]
                    _ => [("roster migration v3->v4 drafts", False)]
                _ => [("roster migration v2->v3 drafts", False)]
            _ => [("roster migration v1->v2 drafts", False)]
        _ => [("roster migration fresh v1 drafts", False)]
      -- 6d. Item 14: Pipeline.keptOf appends kept committed crossing objects (`ps__*` and its publisher grants) into
      --     `goal.objects` alongside `readByOthers`; dropping the table or a published column must still report
      --     `KeptByConsumer` (the coordinated-migration route), never `StatedByNext`.
      storedPubReach : List (GrantObj PublisherRole)
      storedPubReach = [GrantUsage extraSchema pubR, GrantSelect storedTbl idCol pubR, GrantSelect storedTbl valCol pubR]
      storedPubView : QualIdent
      storedPubView = pubSrcView "stored-pub-v1"
      storedPubViewKey : ObjKey
      storedPubViewKey = typeRelKey storedPubView
      storedPubViewObj : DbObject Ev
      storedPubViewObj = DbView (MkViewObj storedPubView SourceBarrierView Barriered (PublisherOwns pubR storedPubReach) (selectFrom storedTbl) absurd)
      storedPubV1Objs : List (DbObject Ev)
      storedPubV1Objs = commonBase ++ [DbSchema pubSchema, DbRole (publisherRoleObj rt)]
                          ++ map (DbGrant PublisherRole) storedPubReach ++ [storedPubViewObj]
      storedWithoutVal : DbObject Ev
      storedWithoutVal = DbTable (mkTable storedIdent storedTbl (MkNonEmpty idIdent []))
      v2WithoutVal : List (DbObject Ev)
      v2WithoutVal =
        [ DbSchema mainSchema
        , DbSchema extraSchema
        , DbSchema internalsSchema
        , DbRole appLoginRoleObj
        , DbRole workerReadRoleObj
        , DbRole workerWriterRoleObj
        , DbMembership (MkMembershipObj workerReadRef appLoginRef)
        , DbGrant LoginRole (GrantConnect appLoginRef)
        , DbGrant ReadRole (GrantUsage internalsSchema workerReadRef)
        , DbGrant WriterRole (GrantUsage mainSchema workerWriterRef)
        , DbTable (mkTable itemIdent itemTbl (MkNonEmpty idIdent []))
        , DbRlsEnable itemTbl
        , storedWithoutVal
        , DbRlsEnable storedTbl
        , wV2 ]
      keptInGoalConsumerChecks : List (String, Bool)
      keptInGoalConsumerChecks =
        let tblCheck = case draft pg Fresh (freshTarget cat rp "kg-tbl-v1" pubV1Objs) noAuthorization of
              Done (Drafted _ _ sk1) =>
                let keptCrossing = [DbSchema pubSchema, DbRole (publisherRoleObj rt)]
                                     ++ map (DbGrant PublisherRole) pubReach ++ [pubViewObj]
                    out = draft pg (Installed sk1)
                            (consumerTarget cat rp "kg-tbl-v2" [] [] [pubViewKey] (v2Objs ++ keptCrossing))
                            ({ contract := True } dropDisposable) in
                ("Item 14 table drop: kept crossing ps__* in goal.objects + readByOthers reports KeptByConsumer, not StatedByNext",
                  not (null (dropHeldWords KTable KView isKeptByConsumer out))
                    && null (dropHeldWords KTable KView isStatedByNext out))
              _ => ("Item 14 table drop fresh v1 drafts", False)
            colCheck = case draft pg Fresh (freshTarget cat rp "kg-col-v1" storedPubV1Objs) noAuthorization of
              Done (Drafted _ _ sk2) =>
                let keptCrossing = [DbSchema pubSchema, DbRole (publisherRoleObj rt)]
                                     ++ map (DbGrant PublisherRole) storedPubReach ++ [storedPubViewObj]
                    out = draft pg (Installed sk2)
                            (consumerTarget cat rp "kg-col-v2" [] [] [storedPubViewKey] (v2WithoutVal ++ keptCrossing))
                            ({ contract := True } (dropAuth "Extra.Stored.val")) in
                ("Item 14 column drop: kept crossing GRANT SELECT in goal.objects + readByOthers reports KeptByConsumer, not StatedByNext",
                  not (null (dropHeldWords KTable KGrant isKeptByConsumer out))
                    && null (dropHeldWords KTable KGrant isStatedByNext out))
              _ => ("Item 14 column drop fresh v1 drafts", False) in
        [tblCheck, colCheck] in
  bugBChecks ++ principalChecks ++ [nMinus2Check] ++ stagingChecks
    ++ [dropTableInWindowCheck, sameKeyChangedPolicyCheck, closedWindowDropsImmediatelyCheck]
    ++ servedDropChecks ++ consumerDropChecks ++ keptInGoalConsumerChecks ++ holdsRowsDropChecks
    ++ rosterMigrationChecks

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
    then putStrLn ("RetainWindowAccessTest: " ++ show (length results) ++ "/" ++ show (length results) ++ " PASS")
    else exitFailure
