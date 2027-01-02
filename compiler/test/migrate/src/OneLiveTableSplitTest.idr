||| General regression tests for:
||| 1. One live table per ACCESS EXCLUSIVE transaction (both in `Grizzle.Migrate.Draft`'s emitted transactions and
|||    enforced by `Grizzle.Migrate.Gate.decidePlan`);
||| 2. Each table's `VALIDATE CONSTRAINT` isolated in its own transaction segment (no second table's `VALIDATE` and no
|||    non-`VALIDATE` statement beside it, both emitted by `Draft` and enforced by `Gate`);
||| 3. `AlterDomainValidateWidened` never sharing a transaction with `ACCESS EXCLUSIVE` DDL (in either order).
module OneLiveTableSplitTest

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
import Grizzle.Encoding.Sha256
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Grizzle.Desc.Ast
import Grizzle.Desc.History
import Grizzle.Check.Codebook
import Grizzle.Ddl.Role
import Grizzle.Ddl.Function
import Grizzle.Ddl.ConstraintName
import Grizzle.Ddl.Object
import Grizzle.Ddl.Key
import Grizzle.Ddl.Codec
import Grizzle.Ddl.Law
import Grizzle.Ddl.Alter
import Grizzle.Ddl.Snapshot
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.Robust
import Grizzle.Migrate.Auth
import Grizzle.Migrate.Locks
import Grizzle.Migrate.Kinds
import Grizzle.Migrate.Axioms
import Grizzle.Migrate.Gate
import Grizzle.Migrate.Sequence
import Grizzle.Migrate.Sequencing
import Grizzle.Migrate.Draft

%default total

0 Ev : Evidence
Ev = NoBodies

ident : (s : String) -> {auto 0 ok : IsIdent (identName s)} -> IdentName
ident s with (identName s)
  ident s | IsIdentName u = u
  ident s | NotIdentName _ = void ok

rt : RootName
rt = ident "OneTbl"

alphaIdent : IdentName
alphaIdent = ident "Alpha"

betaIdent : IdentName
betaIdent = ident "Beta"

gammaIdent : IdentName
gammaIdent = ident "Gamma"

freshIdent : IdentName
freshIdent = ident "FreshT"

parentIdent : IdentName
parentIdent = ident "Parent"

kindDomIdent : IdentName
kindDomIdent = ident "KindDom"

idIdent : IdentName
idIdent = ident "id"

codeIdent : IdentName
codeIdent = ident "code"

valIdent : IdentName
valIdent = ident "val"

kindIdent : IdentName
kindIdent = ident "kind"

workerIdent : IdentName
workerIdent = ident "worker"

readerIdent : IdentName
readerIdent = ident "reader"

appIdent : IdentName
appIdent = ident "app"

mainSchema : SqlIdent
mainSchema = spell (UserSchema rt)

internalsSchema : SqlIdent
internalsSchema = spell (InternalsSchema rt)

alphaTbl : QualIdent
alphaTbl = spellIn (UserSchema rt) (UserRelation alphaIdent)

betaTbl : QualIdent
betaTbl = spellIn (UserSchema rt) (UserRelation betaIdent)

gammaTbl : QualIdent
gammaTbl = spellIn (UserSchema rt) (UserRelation gammaIdent)

freshTbl : QualIdent
freshTbl = spellIn (UserSchema rt) (UserRelation freshIdent)

parentTbl : QualIdent
parentTbl = spellIn (UserSchema rt) (UserRelation parentIdent)

kindDomQual : QualIdent
kindDomQual = spellIn (UserSchema rt) (UserRelation kindDomIdent)

idCol : SqlIdent
idCol = spell (UserColumn idIdent)

codeCol : SqlIdent
codeCol = spell (UserColumn codeIdent)

valCol : SqlIdent
valCol = spell (UserColumn valIdent)

kindCol : SqlIdent
kindCol = spell (UserColumn kindIdent)

colOf : IdentName -> IdentName -> SqlType -> ColumnObj
colOf rel c ty = StoredColumn (spell (UserColumn c)) ty (spell (TableConstraint rel (NotNullOf c))) Supplied

pkOf1 : IdentName -> IdentName -> (SqlIdent, KeyShape)
pkOf1 rel c = (spell (Derived PrimaryKeyName (OnUser rel [])), PlainKey (MkNonEmpty (spell (UserColumn c)) []) Refl)

checkIdent : IdentName -> IdentName -> SqlIdent
checkIdent rel nm = spell (TableConstraint rel (DeclaredConstraint nm))

uniqOf1 : IdentName -> IdentName -> IdentName -> TableConstraint
uniqOf1 rel nm c = UniqueKey (spell (Derived UniqueName (OnUser rel [nm]))) (PlainKey (MkNonEmpty (spell (UserColumn c)) []) Refl)

posCheck : IdentName -> IdentName -> Integer -> TableConstraint
posCheck rel nm bound = RowCheck (checkIdent rel nm) (EBinOp OpGte (EUnqualCol valCol) (ELit (LitInt bound)))

enumKindDomain : List Integer -> DomainObj
enumKindDomain codes =
  let arr = EArray (TyBuiltin TInt2) (map (ELit . LitInt) codes)
      ck = MkNamedCheck (domainCheckIdent kindDomIdent (ident "live"))
             (PredCheck (EEqAny EDomainValue arr)) in
  MkDomainObj kindDomQual (TyBuiltin TInt2) [ck]

mkBaseTable : IdentName -> QualIdent -> List ColumnObj -> List TableConstraint -> TableObj
mkBaseTable rel q extraCols cons =
  MkTableObj q Logged (MkNonEmpty (colOf rel idIdent (TyBuiltin TInt4)) extraCols) (pkOf1 rel idIdent) cons Written FullPages

alphaBase : List TableConstraint -> TableObj
alphaBase cons = mkBaseTable alphaIdent alphaTbl [colOf alphaIdent valIdent (TyBuiltin TInt4), colOf alphaIdent codeIdent (TyBuiltin TText), colOf alphaIdent kindIdent (TyNamed kindDomQual)] cons

betaBase : List TableConstraint -> TableObj
betaBase cons = mkBaseTable betaIdent betaTbl [colOf betaIdent valIdent (TyBuiltin TInt4), colOf betaIdent codeIdent (TyBuiltin TText)] cons

gammaBase : List TableConstraint -> TableObj
gammaBase cons = mkBaseTable gammaIdent gammaTbl [colOf gammaIdent valIdent (TyBuiltin TInt4)] cons

freshBase : TableObj
freshBase = mkBaseTable freshIdent freshTbl [colOf freshIdent valIdent (TyBuiltin TInt4)] []

parentBase : TableObj
parentBase = mkBaseTable parentIdent parentTbl [] []

workerReadRef : RoleRef ReadRole
workerReadRef = principalRole (principalRead rt workerIdent)

workerWriterRef : RoleRef WriterRole
workerWriterRef = principalRole (principalWriter rt workerIdent)

readerReadRef : RoleRef ReadRole
readerReadRef = principalRole (principalRead rt readerIdent)

appLoginRef : RoleRef LoginRole
appLoginRef = loginRoleRef rt appIdent

baseEnv : List (DbObject Ev)
baseEnv =
  [ DbSchema mainSchema
  , DbSchema internalsSchema
  , DbRole (MkRoleObj (roleIdent workerReadRef) ReadRole ())
  , DbRole (MkRoleObj (roleIdent workerWriterRef) WriterRole ())
  , DbRole (MkRoleObj (roleIdent readerReadRef) ReadRole ())
  , DbRole (MkRoleObj (roleIdent appLoginRef) LoginRole (MkConnLimit 4 Refl Refl))
  , DbMembership (MkMembershipObj workerReadRef appLoginRef) ]

selPolicy : IdentName -> QualIdent -> IdentName -> RoleRef ReadRole -> DbObject Ev
selPolicy rel q princ rRef =
  DbRlsPolicy (MkRlsPolicyObj (spell (TableConstraint rel (PolicyOf princ (ident "sel")))) q ForSelect ReadRole ReadsAsRead rRef (SelectUsing (ELit (LitBool True))))

mkWriteFn : String -> DbObject Ev
mkWriteFn tag =
  let dp = MkDeclPath DeclUpdateProgram (MkQualName (MkSchemaName "OneTbl") (userNameLit "work"))
      fnName = spellIn (InternalsSchema rt) (Content WriteFn (contentOf WriteFn (bytesFromUtf8 tag)))
      lock = MkLockStatement [] 0 noAdvice ()
      body = MkFnBody [] [] [] [] [] lock [] [] (ReturnsOut [])
      spec = MkFnSpec WriteFunction dp fnName V.Nil Refl V.Nil body in
  DbWriteFunction (mintWriteFunction spec workerWriterRef workerReadRef AdviceOff)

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

nextTarget : (cat : Catalogue) -> RobustPlan cat -> String -> List (DbObject Ev) -> Target Ev
nextTarget cat rp label objs =
  MkTarget rt emptyDesc emptyDesc AdviceOff (contractOf label) [] objs cat rp (CommittedPlan [] [] emptyMap) emptyCodebook [] [] []

dropAuth : List String -> MigrationAuth
dropAuth ts =
  let ds = mapMaybe (\s => case parseTarget s of { Found t => Just (MkDropEntry [AtKey "drops", AtIndex 0] t); Missing => Nothing }) ts in
  MkMigrationAuth [] ds [] [] NoRetirement [] True

reshapeAuth : List String -> MigrationAuth
reshapeAuth ts =
  let rs = mapMaybe (\s => case parseTarget s of { Found (MkTarget (RelTarget r)) => Just (MkReshapeEntry [AtKey "reshapes", AtIndex 0] r); _ => Nothing }) ts in
  MkMigrationAuth [] [] [] rs NoRetirement [] True

isViewOpLocal : DdlOpKind -> Bool
isViewOpLocal CreateView       = True
isViewOpLocal ReplaceView      = True
isViewOpLocal AlterViewBarrier = True
isViewOpLocal DropView         = True
isViewOpLocal _                = False

-- Existing (live) tables taking ACCESS EXCLUSIVE in one transaction.
txLiveExclusiveTables : Prefix -> Transaction Ev -> (List ObjKey, Prefix)
txLiveExclusiveTables p tx = go NoCreated p [] (changesOf tx)
  where
    dedupAppend : List ObjKey -> List ObjKey -> List ObjKey
    dedupAppend acc [] = acc
    dedupAppend acc (k :: ks) = dedupAppend (if any (== k) acc then acc else acc ++ [k]) ks

    aeOfChange : Prefix -> CreatedSet -> DdlChange Ev -> List ObjKey
    aeOfChange pr created c =
      let k = opKindOf c in
      if isViewOpLocal k
        then []
        else
          let row = axiomOf k
              ts = allSubjects pr c
              guardedEmpty = case c of { AlterDomainValidateEmpty _ _ hs => map typeRelKey hs; _ => [] } in
          concatMap (\e =>
            let eff' = effectiveEffect created k ts e in
            case eff'.subject of
              TablesUsingDomain =>
                concatMap (\st => case st of
                  ExistingTable tbl =>
                    if any (== tbl) guardedEmpty then [tbl] else []
                  _ => []) (subjectTables created ts TablesUsingDomain)
              s =>
                if lockModeNumber eff'.mode == lockModeNumber AccessExclusive
                  then concatMap (\st => case st of { ExistingTable tbl => [tbl]; _ => [] }) (subjectTables created ts s)
                  else []) row.effects

    go : CreatedSet -> Prefix -> List ObjKey -> List (DdlChange Ev) -> (List ObjKey, Prefix)
    go _ pr acc [] = (acc, pr)
    go created pr acc (c :: cs) =
      let createdFor = withCreated c created
          ae = aeOfChange pr createdFor c in
      go (afterCreated c createdFor) (advance pr c) (dedupAppend acc ae) cs

-- True iff every transaction in the plan takes ACCESS EXCLUSIVE on at most one live table.
allTxAtMostOneLiveExclusive : List StoredObject -> List StoredObject -> List (Transaction Ev) -> Bool
allTxAtMostOneLiveExclusive old new txs =
  let fks = filter (\o => case o.kind of { KForeignKey => True; _ => False }) old
      doms = concatMap (\o => case o.kind of { KDomain => [o.key]; _ => [] }) (old ++ new)
      dh = domainHoldersOf old new
      p0 = MkPrefix (concatMap storedFk fks) [] [] doms dh in
  go p0 txs
  where
    go : Prefix -> List (Transaction Ev) -> Bool
    go _ [] = True
    go pr (t :: ts) =
      let (ae, pr') = txLiveExclusiveTables pr t in
      length ae <= 1 && go pr' ts

-- True iff in every transaction that locks a live table ACCESS EXCLUSIVE, no subsequent statement in that
-- transaction creates a policy or enables RLS on a different (e.g. newly created) table.
noNewTablePoliciesAfterLiveExclusive : List StoredObject -> List StoredObject -> List (Transaction Ev) -> Bool
noNewTablePoliciesAfterLiveExclusive old new txs =
  let fks = filter (\o => case o.kind of { KForeignKey => True; _ => False }) old
      doms = concatMap (\o => case o.kind of { KDomain => [o.key]; _ => [] }) (old ++ new)
      dh = domainHoldersOf old new
      p0 = MkPrefix (concatMap storedFk fks) [] [] doms dh in
  goTxs p0 txs
  where
    policyOrRlsTable : DdlChange Ev -> Maybe ObjKey
    policyOrRlsTable (Create (DbRlsPolicy (MkRlsPolicyObj _ t _ _ _ _ _)) _) = Just (typeRelKey t)
    policyOrRlsTable (Create (DbRlsEnable t) _) = Just (typeRelKey t)
    policyOrRlsTable _ = Nothing

    goTx : CreatedSet -> List ObjKey -> Prefix -> List (DdlChange Ev) -> (Bool, Prefix)
    goTx _ _ pr [] = (True, pr)
    goTx created held pr (c :: cs) =
      let createdFor = withCreated c created
          ae = exclusiveLiveTables pr createdFor c
          bad = case (held, policyOrRlsTable c) of
                  (_ :: _, Just tbl) => not (any (== tbl) held)
                  _ => False
          held' = held ++ filter (\t => not (any (== t) held)) ae
          (restOk, pr') = goTx (afterCreated c createdFor) held' (advance pr c) cs in
      (not bad && restOk, pr')

    goTxs : Prefix -> List (Transaction Ev) -> Bool
    goTxs _ [] = True
    goTxs pr (t :: ts) =
      let (ok, pr') = goTx NoCreated [] pr (changesOf t) in
      ok && goTxs pr' ts

-- True iff every transaction containing a ValidateConstraint contains ONLY ValidateConstraint statements on a single table.
allValidatesIsolated : List (Transaction Ev) -> Bool
allValidatesIsolated = all okTx
  where
    valOf : DdlChange Ev -> Maybe ObjKey
    valOf (ValidateConstraint a) = Just (typeRelKey (addedTable a))
    valOf _ = Nothing

    okTx : Transaction Ev -> Bool
    okTx tx =
      let cs = changesOf tx
          vs = mapMaybe valOf cs in
      case vs of
        [] => True
        (t0 :: more) => length vs == length cs && all (== t0) more

-- True iff no transaction combines AlterDomainValidateWidened with any live-table ACCESS EXCLUSIVE DDL.
noDomainValidateWithExclusive : List StoredObject -> List StoredObject -> List (Transaction Ev) -> Bool
noDomainValidateWithExclusive old new txs =
  let fks = filter (\o => case o.kind of { KForeignKey => True; _ => False }) old
      doms = concatMap (\o => case o.kind of { KDomain => [o.key]; _ => [] }) (old ++ new)
      dh = domainHoldersOf old new
      p0 = MkPrefix (concatMap storedFk fks) [] [] doms dh in
  go p0 txs
  where
    hasWidenedVal : Transaction Ev -> Bool
    hasWidenedVal tx = any (\c => case c of { AlterDomainValidateWidened _ _ => True; _ => False }) (changesOf tx)

    go : Prefix -> List (Transaction Ev) -> Bool
    go _ [] = True
    go pr (t :: ts) =
      let (ae, pr') = txLiveExclusiveTables pr t in
      (not (hasWidenedVal t && not (null ae))) && go pr' ts

isSeqOk : Snapshot -> Snapshot -> Draft {ev = Ev} (Installed s1) g -> Bool
isSeqOk prev next (Drafted plan _ _) =
  case sequenced {ev = Ev} (snapshotObjects prev) (snapshotObjects next) (concatMap changesOf (neToList plan)) of
    EffectsInOrder _ => True
    EffectsOutOfOrder _ => False
isSeqOk _ _ _ = False

isPlanPasses : PlanDecision fks ds dh txs -> Bool
isPlanPasses (PlanPasses _) = True
isPlanPasses (PlanFails _)  = False

isPlanFailsWith : (Unsafety -> Bool) -> PlanDecision fks ds dh txs -> Bool
isPlanFailsWith p (PlanFails rs) = any p (neToList rs)
isPlanFailsWith _ (PlanPasses _) = False

isMultiExcl : Unsafety -> Bool
isMultiExcl (MultipleExclusiveTables _ _ _ _) = True
isMultiExcl _ = False

isValNotIso : Unsafety -> Bool
isValNotIso (ValidateNotIsolated _ _) = True
isValNotIso _ = False

isStopsTouching : Unsafety -> Bool
isStopsTouching (StopsTrafficWhileTouchingRows _ _) = True
isStopsTouching _ = False

runChecks : (0 pg : Pg19Assumed) -> (cat : Catalogue) -> RobustPlan cat -> List (String, Bool)
runChecks pg cat rp =
  let -- 1. Two live tables replacing/adding CHECKs + widened domain + policies on 3 live tables + write function
      v1Base = baseEnv ++
        [ DbDomain (enumKindDomain [0, 1])
        , DbTable (alphaBase [posCheck alphaIdent (ident "AlphaPos") 0])
        , DbTable (betaBase [posCheck betaIdent (ident "BetaPos") 0])
        , DbTable (gammaBase [])
        , DbRlsEnable alphaTbl
        , DbRlsEnable betaTbl
        , DbRlsEnable gammaTbl
        , selPolicy alphaIdent alphaTbl workerIdent workerReadRef ]
      v2MultiAlter = baseEnv ++
        [ DbDomain (enumKindDomain [0, 1, 2])
        , DbTable (alphaBase [posCheck alphaIdent (ident "AlphaPos") 1, posCheck alphaIdent (ident "AlphaMax") 2])
        , DbTable (betaBase [posCheck betaIdent (ident "BetaPos") 1])
        , DbTable (gammaBase [])
        , DbRlsEnable alphaTbl
        , DbRlsEnable betaTbl
        , DbRlsEnable gammaTbl
        , selPolicy alphaIdent alphaTbl workerIdent workerReadRef
        , selPolicy alphaIdent alphaTbl readerIdent readerReadRef
        , selPolicy betaIdent betaTbl readerIdent readerReadRef
        , selPolicy gammaIdent gammaTbl readerIdent readerReadRef
        , mkWriteFn "v2-multi" ]
      case1 = case draft pg Fresh (freshTarget cat rp "m1-v1" v1Base) noAuthorization of
        Done (Drafted _ _ s1) =>
          case draft pg (Installed s1) (nextTarget cat rp "m1-v2" v2MultiAlter) noAuthorization of
            Done d@(Drafted plan _ s2) =>
              let txs = neToList plan
                  old = snapshotObjects s1
                  new = snapshotObjects s2 in
              [ ("1a. multi-table CHECK + widened domain + 3-table policies + fn: at most 1 live table ACCESS EXCLUSIVE per TX",
                  allTxAtMostOneLiveExclusive old new txs && isSeqOk s1 s2 d)
              , ("1b. multi-table CHECK + widened domain + 3-table policies + fn: each table VALIDATE isolated in its own segment",
                  allValidatesIsolated txs)
              , ("1c. multi-table CHECK + widened domain + 3-table policies + fn: domain VALIDATE never shares TX with ACCESS EXCLUSIVE",
                  noDomainValidateWithExclusive old new txs) ]
            _ => [("1. multi-table online alter drafts cleanly", False)]
        _ => [("1. v1 drafts cleanly", False)]

      -- 2. Legacy changeSegments path (no table/domain alters): 3 live tables adding policies + new write function
      v2PoliciesOnly = v1Base ++
        [ selPolicy alphaIdent alphaTbl readerIdent readerReadRef
        , selPolicy betaIdent betaTbl readerIdent readerReadRef
        , selPolicy gammaIdent gammaTbl readerIdent readerReadRef
        , mkWriteFn "v2-pols" ]
      case2 = case draft pg Fresh (freshTarget cat rp "m2-v1" v1Base) noAuthorization of
        Done (Drafted _ _ s1) =>
          case draft pg (Installed s1) (nextTarget cat rp "m2-v2" v2PoliciesOnly) noAuthorization of
            Done d@(Drafted plan _ s2) =>
              let txs = neToList plan
                  old = snapshotObjects s1
                  new = snapshotObjects s2 in
              [ ("2. changeSegments 3 live-table policies + fn: at most 1 live table ACCESS EXCLUSIVE per TX and sequenced",
                  allTxAtMostOneLiveExclusive old new txs && isSeqOk s1 s2 d) ]
            _ => [("2. changeSegments 3 live-table policies drafts cleanly", False)]
        _ => [("2. v1 drafts cleanly", False)]

      -- 3. Two live tables both adding UNIQUE constraints (CreateIndexOnline + AddUniqueUsingIndex)
      v2TwoUniq = baseEnv ++
        [ DbDomain (enumKindDomain [0, 1])
        , DbTable (alphaBase [posCheck alphaIdent (ident "AlphaPos") 0, uniqOf1 alphaIdent (ident "AlphaCode") codeIdent])
        , DbTable (betaBase [posCheck betaIdent (ident "BetaPos") 0, uniqOf1 betaIdent (ident "BetaCode") codeIdent])
        , DbTable (gammaBase [])
        , DbRlsEnable alphaTbl
        , DbRlsEnable betaTbl
        , DbRlsEnable gammaTbl
        , selPolicy alphaIdent alphaTbl workerIdent workerReadRef ]
      case3 = case draft pg Fresh (freshTarget cat rp "m3-v1" v1Base) noAuthorization of
        Done (Drafted _ _ s1) =>
          case draft pg (Installed s1) (nextTarget cat rp "m3-v2" v2TwoUniq) noAuthorization of
            Done d@(Drafted plan _ s2) =>
              let txs = neToList plan in
              [ ("3. two live tables adding UNIQUE USING INDEX: at most 1 live table ACCESS EXCLUSIVE per TX",
                  allTxAtMostOneLiveExclusive (snapshotObjects s1) (snapshotObjects s2) txs && isSeqOk s1 s2 d) ]
            _ => [("3. two live tables adding UNIQUE drafts cleanly", False)]
        _ => [("3. v1 drafts cleanly", False)]

      -- 4. Two existing child tables adding FKs to an existing Parent table -> each child's VALIDATE in its own segment
      fkAlpha = DbForeignKey (MkForeignKeyObj (foreignKeyIdent alphaIdent (ident "AlphaParent")) alphaTbl parentTbl (PlainRef (MkNonEmpty (valCol, idCol) []) Refl NoAction))
      fkBeta  = DbForeignKey (MkForeignKeyObj (foreignKeyIdent betaIdent (ident "BetaParent")) betaTbl parentTbl (PlainRef (MkNonEmpty (valCol, idCol) []) Refl NoAction))
      v1Fk = v1Base ++ [DbTable parentBase]
      v2Fk = v1Fk ++ [fkAlpha, fkBeta]
      case4 = case draft pg Fresh (freshTarget cat rp "m4-v1" v1Fk) noAuthorization of
        Done (Drafted _ _ s1) =>
          case draft pg (Installed s1) (nextTarget cat rp "m4-v2" v2Fk) noAuthorization of
            Done d@(Drafted plan _ s2) =>
              let txs = neToList plan in
              [ ("4. two existing child tables adding FKs: each table VALIDATE in its own segment and sequenced",
                  allValidatesIsolated txs && allTxAtMostOneLiveExclusive (snapshotObjects s1) (snapshotObjects s2) txs && isSeqOk s1 s2 d) ]
            _ => [("4. two existing child tables adding FKs drafts cleanly", False)]
        _ => [("4. v1 drafts cleanly", False)]

      -- 5. New table interleaved with 2 live tables' policies (verifies CreatedSet resets across TX splits)
      v2Interleaved = v1Base ++
        [ DbTable freshBase
        , DbRlsEnable freshTbl
        , selPolicy freshIdent freshTbl readerIdent readerReadRef
        , selPolicy alphaIdent alphaTbl readerIdent readerReadRef
        , selPolicy betaIdent betaTbl readerIdent readerReadRef ]
      case5 = case draft pg Fresh (freshTarget cat rp "m5-v1" v1Base) noAuthorization of
        Done (Drafted _ _ s1) =>
          case draft pg (Installed s1) (nextTarget cat rp "m5-v2" v2Interleaved) noAuthorization of
            Done d@(Drafted plan _ s2) =>
              let txs = neToList plan in
              [ ("5. new table + RLS interleaved with 2 live tables' policies: at most 1 live table ACCESS EXCLUSIVE per TX",
                  allTxAtMostOneLiveExclusive (snapshotObjects s1) (snapshotObjects s2) txs && isSeqOk s1 s2 d) ]
            _ => [("5. interleaved new + live policies drafts cleanly", False)]
        _ => [("5. v1 drafts cleanly", False)]

      -- 6. Dropping two live tables via --contract --drop -> separate ACCESS EXCLUSIVE transactions
      v2DropTwo = baseEnv ++
        [ DbDomain (enumKindDomain [0, 1])
        , DbTable (alphaBase [posCheck alphaIdent (ident "AlphaPos") 0])
        , DbRlsEnable alphaTbl
        , selPolicy alphaIdent alphaTbl workerIdent workerReadRef ]
      case6 = case draft pg Fresh (freshTarget cat rp "m6-v1" v1Base) noAuthorization of
        Done (Drafted _ _ s1) =>
          case draft pg (Installed s1) (nextTarget cat rp "m6-v2" v2DropTwo) (dropAuth ["OneTbl.Beta", "OneTbl.Gamma"]) of
            Done d@(Drafted plan _ s2) =>
              let txs = neToList plan in
              [ ("6. dropping two live tables via --contract --drop: at most 1 live table ACCESS EXCLUSIVE per TX",
                  allTxAtMostOneLiveExclusive (snapshotObjects s1) (snapshotObjects s2) txs && isSeqOk s1 s2 d) ]
            _ => [("6. dropping two live tables drafts cleanly", False)]
        _ => [("6. v1 drafts cleanly", False)]

      -- 7. Direct Gate refusal checks: gate MUST refuse multi-table ACCESS EXCLUSIVE, unisolated VALIDATE, and domain VALIDATE + policy
      ckAlpha = CheckAdd alphaTbl (RowCheck (checkIdent alphaIdent (ident "C1")) (EBinOp OpGte (EUnqualCol valCol) (ELit (LitInt 0)))) Refl
      ckBeta  = CheckAdd betaTbl  (RowCheck (checkIdent betaIdent  (ident "C2")) (EBinOp OpGte (EUnqualCol valCol) (ELit (LitInt 0)))) Refl
      0 table : Holds AxDdlLockTable
      table = axiomHolds pg AxDdlLockTable
      oneTx : List (DdlChange Ev) -> List (Transaction Ev)
      oneTx = planTransactions
      txTwoAdd = oneTx [AddNotValid {ev = Ev} ckAlpha, AddNotValid {ev = Ev} ckBeta]
      txTwoPol = oneTx [Create (selPolicy alphaIdent alphaTbl readerIdent readerReadRef) Refl, Create (selPolicy betaIdent betaTbl readerIdent readerReadRef) Refl]
      txTwoVal = oneTx [ValidateConstraint {ev = Ev} ckAlpha, ValidateConstraint {ev = Ev} ckBeta]
      txValWithOther = oneTx [ValidateConstraint {ev = Ev} ckAlpha, InstallExtensions {ev = Ev} []]
      txAddAlpha = oneTx [AddNotValid {ev = Ev} ckAlpha]
      txAddBeta  = oneTx [AddNotValid {ev = Ev} ckBeta]
      domKey = typeRelKey kindDomQual
      dhAlpha = domainHoldersOf (map (storedOf {ev = Ev}) v1Base) (map (storedOf {ev = Ev}) v1Base)
      domChkName = domainCheckIdent kindDomIdent (ident "live")
      domChkObj = MkNamedCheck domChkName (PredCheck (EEqAny EDomainValue (EArray (TyBuiltin TInt2) [ELit (LitInt 0), ELit (LitInt 1), ELit (LitInt 2)])))
      txDomPre = oneTx [AlterDomainAddNotValid {ev = Ev} kindDomQual domChkObj]
      txDomValThenPol = oneTx [AlterDomainValidateWidened {ev = Ev} kindDomQual domChkName, Create (selPolicy betaIdent betaTbl readerIdent readerReadRef) Refl]
      mkBarrierView : String -> QualIdent -> ViewObj
      mkBarrierView tag srcTbl =
        let vn = spellIn (PublishedSchema rt) (Content SourceContent (contentOf SourceContent (bytesFromUtf8 tag)))
            q = MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (SelectExpr (ECol (spell (Alias 0)) idCol) (Labelled idCol) ::: []) [FromTable (Named srcTbl) (spell (Alias 0))] NoWhere [] NoHaving)) [] NoLimit NoOffset in
        case checkBool (allowsBarrierless SourceBarrierView q) of
          IsTrue prf => MkViewObj vn SourceBarrierView Barrierless (PublisherOwns (publisherRole rt) []) q (\_ => prf)
          IsFalse _ => MkViewObj vn SourceBarrierView Barriered (PublisherOwns (publisherRole rt) []) q absurd
      txAlterBarrierPlusAlpha = oneTx [AlterViewBarrier {ev = Ev} (mkBarrierView "avb-1" alphaTbl), AlterViewBarrier {ev = Ev} (mkBarrierView "avb-2" betaTbl), AddNotValid {ev = Ev} ckAlpha]
      -- 8. Reshaping two live tables in one folder is refused by the gate (cannot split TX 0 GZ010 guards, nor lock 2 live tables ACCESS EXCLUSIVE in TX 0)
      alphaRetyped = MkTableObj alphaTbl Logged
        (MkNonEmpty (colOf alphaIdent idIdent (TyBuiltin TInt8)) [colOf alphaIdent valIdent (TyBuiltin TInt4), colOf alphaIdent codeIdent (TyBuiltin TText), colOf alphaIdent kindIdent (TyNamed kindDomQual)])
        (pkOf1 alphaIdent idIdent) [posCheck alphaIdent (ident "AlphaPos") 0] Written FullPages
      betaRetyped = MkTableObj betaTbl Logged
        (MkNonEmpty (colOf betaIdent idIdent (TyBuiltin TInt8)) [colOf betaIdent valIdent (TyBuiltin TInt4), colOf betaIdent codeIdent (TyBuiltin TText)])
        (pkOf1 betaIdent idIdent) [posCheck betaIdent (ident "BetaPos") 0] Written FullPages
      v2TwoReshape = baseEnv ++
        [ DbDomain (enumKindDomain [0, 1])
        , DbTable alphaRetyped
        , DbTable betaRetyped
        , DbTable (gammaBase [])
        , DbRlsEnable alphaTbl
        , DbRlsEnable betaTbl
        , DbRlsEnable gammaTbl
        , selPolicy alphaIdent alphaTbl workerIdent workerReadRef ]
      case8 : List (String, Bool)
      case8 = case draft pg Fresh (freshTarget cat rp "m8-v1" v1Base) noAuthorization of
        Done (Drafted _ _ s1) =>
          let r = draft pg (Installed s1) (nextTarget cat rp "m8-v2" v2TwoReshape) (reshapeAuth ["OneTbl.Alpha", "OneTbl.Beta"]) in
          [ ("8. two --reshape tables in one folder is refused MultipleExclusiveTables by the gate",
              case r of
                Refused rs => any (\x => case x.kind of { NotImplemented (StatementOutsideTransaction (MultipleExclusiveTables _ _ _ _)) => True; _ => False }) (neToList rs)
                _ => False) ]
        _ => [("8. v1 drafts cleanly", False)]
      -- 9. Exact Migration 7 shape: new table FreshT ("Alpha" < "FreshT") with multiple policies alongside a policy on
      --    live Alpha (and a variant where FreshT also adds a FK to live Alpha + transactional index): live Alpha's
      --    ACCESS EXCLUSIVE transaction must NEVER stay open while building FreshT's policies.
      v2FreshAndAlpha = v1Base ++
        [ DbTable freshBase
        , DbRlsEnable freshTbl
        , selPolicy freshIdent freshTbl workerIdent workerReadRef
        , selPolicy freshIdent freshTbl readerIdent readerReadRef
        , selPolicy alphaIdent alphaTbl readerIdent readerReadRef ]
      fkFreshAlpha = DbForeignKey (MkForeignKeyObj (foreignKeyIdent freshIdent (ident "FreshAlpha")) freshTbl alphaTbl (PlainRef (MkNonEmpty (valCol, idCol) []) Refl NoAction))
      v2FreshFkAndAlpha = v2FreshAndAlpha ++ [fkFreshAlpha]
      case9 : List (String, Bool)
      case9 =
        let run9 : String -> List (DbObject Ev) -> List (String, Bool)
            run9 tag v2 = case draft pg Fresh (freshTarget cat rp (tag ++ "-v1") v1Base) noAuthorization of
              Done (Drafted _ _ s1) =>
                case draft pg (Installed s1) (nextTarget cat rp (tag ++ "-v2") v2) noAuthorization of
                  Done d@(Drafted plan _ s2) =>
                    let txs = neToList plan
                        old = snapshotObjects s1
                        new = snapshotObjects s2 in
                    [ (tag ++ ": at most 1 live table ACCESS EXCLUSIVE per TX and sequenced",
                        allTxAtMostOneLiveExclusive old new txs && isSeqOk s1 s2 d)
                    , (tag ++ ": live table ACCESS EXCLUSIVE TX never stays open to build policies on new table FreshT",
                        noNewTablePoliciesAfterLiveExclusive old new txs) ]
                  _ => [(tag ++ " drafts cleanly", False)]
              _ => [(tag ++ " v1 drafts cleanly", False)] in
        run9 "9a. new FreshT policies + live Alpha policy" v2FreshAndAlpha
          ++ run9 "9b. new FreshT (with FK to Alpha) policies + live Alpha policy" v2FreshFkAndAlpha
      gateChecks : List (String, Bool)
      gateChecks =
        [ ("7a. Gate refuses two live tables' AddNotValid CHECK in one TX (MultipleExclusiveTables)",
            isPlanFailsWith isMultiExcl (decidePlan table [] [] UnknownHolders (txTwoAdd ++ oneTx [ValidateConstraint ckAlpha] ++ oneTx [ValidateConstraint ckBeta])))
        , ("7b. Gate refuses two live tables' CreatePolicy in one TX (MultipleExclusiveTables)",
            isPlanFailsWith isMultiExcl (decidePlan table [] [] UnknownHolders txTwoPol))
        , ("7c. Gate refuses two tables' ValidateConstraint in one TX (ValidateNotIsolated)",
            isPlanFailsWith isValNotIso (decidePlan table [] [] UnknownHolders (txAddAlpha ++ txAddBeta ++ txTwoVal)))
        , ("7d. Gate refuses ValidateConstraint combined with non-ValidateConstraint in one TX (ValidateNotIsolated)",
            isPlanFailsWith isValNotIso (decidePlan table [] [] UnknownHolders (txAddAlpha ++ txValWithOther)))
        , ("7e. Gate refuses AlterDomainValidateWidened followed by CreatePolicy on live table in one TX (StopsTrafficWhileTouchingRows)",
            isPlanFailsWith isStopsTouching (decidePlan table [] [domKey] dhAlpha (txDomPre ++ txDomValThenPol)))
        , ("7f. Gate allows AlterViewBarrier on two views beside one live table's AddNotValid CHECK (isViewOp = True)",
            isPlanPasses (decidePlan table [] [] UnknownHolders (txAlterBarrierPlusAlpha ++ oneTx [ValidateConstraint ckAlpha]))
              && allTxAtMostOneLiveExclusive [] [] (txAlterBarrierPlusAlpha ++ oneTx [ValidateConstraint ckAlpha])) ] in
  case1 ++ case2 ++ case3 ++ case4 ++ case5 ++ case6 ++ gateChecks ++ case8 ++ case9

export
main : IO ()
main = do
  pg <- assumePg19
  let results = case planLocks emptyCat of
        Done rp => runChecks pg emptyCat rp
        _ => [("empty catalogue plans locks", False)]
  let failed = filter (not . snd) results
  traverse_ (\(label, ok) => putStrLn ((if ok then "PASS: " else "FAIL: ") ++ label)) results
  if null failed
    then putStrLn ("OneLiveTableSplitTest: " ++ show (length results) ++ "/" ++ show (length results) ++ " PASS")
    else do
      putStrLn ("OneLiveTableSplitTest: " ++ show (length failed) ++ " FAILED")
      exitFailure
