||| Regression tests for online-safe in-place `ALTER TABLE`, `ALTER DOMAIN`, `FilledBy` refill, rebuilt reader
||| views/SRFs, FK re-binding, and runtime-guarded empty-table `--reshape` in `Grizzle.Migrate.Draft` (and
||| `Migrate.Verified`, `Migrate.Gate`, `Migrate.Sequence`, `Migrate.Auth`):
|||
||| 1. Table CHECK add/drop/replace on a populated table:
|||    - add CHECK -> `ADD CONSTRAINT ... CHECK ... NOT VALID` + `-- grizzle: new-transaction` + `VALIDATE CONSTRAINT`;
|||    - replace CHECK -> `DROP CONSTRAINT` + `ADD CONSTRAINT ... NOT VALID` + `VALIDATE CONSTRAINT`;
|||    - drop CHECK -> `DROP CONSTRAINT` in place;
||| 2. Table UNIQUE add/drop on a populated table:
|||    - drop UNIQUE -> `DROP CONSTRAINT` in place;
|||    - add plain UNIQUE -> `-- grizzle: no-transaction` `CREATE UNIQUE INDEX CONCURRENTLY` + `ADD CONSTRAINT ... UNIQUE USING INDEX`;
||| 3. Add supplied column (`--fill`):
|||    - missing `--fill` refuses `GZ1002`;
|||    - type mismatch `--fill` refuses `GZ1005`;
|||    - unused `--fill` refuses `GZ1004`;
|||    - valid `--fill` drafts `ADD COLUMN ... NOT NULL DEFAULT ...` keeping `DEFAULT` under `ServesBeside`
|||      (so retained prior-generation INSERTs omitting the new column succeed without 23502) and emitting
|||      `ALTER COLUMN ... DROP DEFAULT` when retiring the prior generation (`RetiresCommitted`);
||| 4. Drop column (`--drop`):
|||    - missing `--drop` refuses `GZ1001`;
|||    - `--drop` while retained open-window writeFunction references the column refuses `GZ0090`;
|||    - `--contract --drop` after closing the window drafts `DROP COLUMN`;
|||    - a column typed by a domain or composite that leaves with it: without `--drop` refuses `GZ1001` (not `GZ1007`);
|||      with it, `DROP COLUMN` in place and then `DROP DOMAIN`/`DROP TYPE`, no empty-table guard, and the plan is in
|||      sequence; where an explicit dropped CHECK also names the lost domain, `DropColumn` retains the dependency until
|||      `DropConstraint` releases it (and a surviving CHECK retains it past `DropColumn`);
||| 5. Domain check changes (`KDomain`) + `FilledBy` table refill:
|||    - unreferenced domain check change drafts `ALTER DOMAIN ... DROP CONSTRAINT` + `ADD CONSTRAINT ... NOT VALID` + `VALIDATE CONSTRAINT`;
|||    - domain held by a `FilledBy` table drafts `ClearStoredTable` -> `ALTER DOMAIN ... DROP/ADD NOT VALID` ->
|||      `AlterDomainValidateEmpty` (locking holder `ACCESS EXCLUSIVE` + `GZ010` 0-row check) -> `RefillStored`;
|||    - an enumeration's domain that loses a code and gains none, held by a written table: under `--contract`,
|||      `ALTER DOMAIN ... DROP CONSTRAINT` + `ADD CONSTRAINT ... CHECK` added validated (no `NOT VALID`, no `VALIDATE`,
|||      no empty-table guard) and the plan is in sequence; without `--contract`, or losing one code and gaining
|||      another, refuses `GZ0090`; held by no table, `NOT VALID` + `VALIDATE` as any other change; `Migrate.Gate`
|||      forbids `AlterDomainAddValidated` after any prior transaction commit; combining column drop + narrowing in one
|||      plan updates domain holders before narrowing, and refuses `GZ0090`: `Migrate.Gate` takes the validated add's
|||      read as its own bound only where its transaction holds no traffic-stopping lock already (`DROP COLUMN`'s
|||      ACCESS EXCLUSIVE here), and the narrowing alone is still added validated; for a widened CHECK's `VALIDATE`
|||      beside `ADD CONSTRAINT ... UNIQUE USING INDEX`, `Draft` separates them across transactions while `Migrate.Gate`
|||      refuses combining them in either order; behind a `DROP INDEX CONCURRENTLY`
|||      that commits before TX_PRE the narrowing is not added validated (`NOT VALID` + guarded `VALIDATE`, which
|||      `Migrate.Gate` refuses as it does without `--contract`); held through a composite column (alone or beside a
|||      column of the domain) the narrowing refuses `GZ0090` and is never added validated, and a composite that changes
|||      in the same folder refuses `GZ0090` itself;
||| 6. Guarded empty-table `--reshape`:
|||    - PK change / column type change without `--reshape` refuses `GZ1007`;
|||    - unused `--reshape` refuses `GZ1022`;
|||    - `--reshape` while retained open-window writeFunction depends on the table refuses `GZ0090`;
|||    - authorized `--reshape` drafts atomic `LOCK TABLE ... ACCESS EXCLUSIVE` + `GZ010` empty guard + `ALTER COLUMN ... TYPE ... USING NULL::...` + PK swap;
|||    - `--reshape` dropping a `UNIQUE` absorbed into the new PK automatically drops and re-binds an unchanged FK (`AddNotValid` + `ValidateConstraint`);
||| 7. Rebuilt reader barrier view (`__grizzle__<root>__read.<View>`) + leaf `ReaderSchema` SRF drop+recreate;
||| 8. `decodeAuthorization` refuses `--drop`+`--reshape` conflict (`GZ1010`), `--rename`+`--reshape` conflict (`GZ1010`),
|||    and `--reshape` of a column (`GZ1012`);
||| 9. 6,000-object synthetic reshape scaling budget: 300 tables (7,000+ objects including RLS, grants, FKs, domains,
|||    reader views and SRFs), reshaping 1 table (with rebound FK + rebuilt view/SRF), dropping 10 tables, creating 30
|||    tables, altering 10 domains, and online-altering 40 tables (CHECK + UNIQUE + VALIDATE across single-table
|||    transactions) must draft, pass `Migrate.Verified`, and pass `Migrate.Sequencing.sequenced` well within 10 s.
module TableAlterTest

import Data.List
import Data.List1
import Data.String
import Data.Vect as V
import System
import System.Clock
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Base.Bytes
import Grizzle.Types
import Grizzle.TypeSpelling
import Grizzle.PgAxiom
import Grizzle.Json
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
import Grizzle.Ddl.ConstraintName
import Grizzle.Ddl.Object
import Grizzle.Ddl.Key
import Grizzle.Ddl.Graph
import Grizzle.Ddl.Codec
import Grizzle.Ddl.Law
import Grizzle.Ddl.Alter
import Grizzle.Ddl.Snapshot
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.Robust
import Grizzle.Migrate.Auth
import Grizzle.Migrate.Kinds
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
rt = ident "TblAlt"

itemIdent : IdentName
itemIdent = ident "Item"

childIdent : IdentName
childIdent = ident "Child"

seedIdent : IdentName
seedIdent = ident "Seed"

oldSrcIdent : IdentName
oldSrcIdent = ident "OldSource"

newSrcIdent : IdentName
newSrcIdent = ident "NewSource"

derivedIdent : IdentName
derivedIdent = ident "Derived"

kindDomIdent : IdentName
kindDomIdent = ident "KindDom"

freeDomIdent : IdentName
freeDomIdent = ident "FreeDom"

workerIdent : IdentName
workerIdent = ident "worker"

appIdent : IdentName
appIdent = ident "app"

idIdent : IdentName
idIdent = ident "id"

codeIdent : IdentName
codeIdent = ident "code"

tagIdent : IdentName
tagIdent = ident "tag"

priceIdent : IdentName
priceIdent = ident "price"

oldColIdent : IdentName
oldColIdent = ident "obsolete"

kindColIdent : IdentName
kindColIdent = ident "kind"

mainSchema : SqlIdent
mainSchema = spell (UserSchema rt)

internalsSchema : SqlIdent
internalsSchema = spell (InternalsSchema rt)

readerSchema : SqlIdent
readerSchema = spell (ReaderSchema rt)

itemTbl : QualIdent
itemTbl = spellIn (UserSchema rt) (UserRelation itemIdent)

childTbl : QualIdent
childTbl = spellIn (UserSchema rt) (UserRelation childIdent)

seedTbl : QualIdent
seedTbl = spellIn (UserSchema rt) (UserRelation seedIdent)

oldSrcTbl : QualIdent
oldSrcTbl = spellIn (UserSchema rt) (UserRelation oldSrcIdent)

newSrcTbl : QualIdent
newSrcTbl = spellIn (UserSchema rt) (UserRelation newSrcIdent)

derivedTbl : QualIdent
derivedTbl = spellIn (UserSchema rt) (UserRelation derivedIdent)

kindDomQual : QualIdent
kindDomQual = spellIn (UserSchema rt) (UserRelation kindDomIdent)

freeDomQual : QualIdent
freeDomQual = spellIn (UserSchema rt) (UserRelation freeDomIdent)

idCol : SqlIdent
idCol = spell (UserColumn idIdent)

codeCol : SqlIdent
codeCol = spell (UserColumn codeIdent)

tagCol : SqlIdent
tagCol = spell (UserColumn tagIdent)

priceCol : SqlIdent
priceCol = spell (UserColumn priceIdent)

oldCol : SqlIdent
oldCol = spell (UserColumn oldColIdent)

kindCol : SqlIdent
kindCol = spell (UserColumn kindColIdent)

colOf : IdentName -> IdentName -> SqlType -> ColumnObj
colOf rel col ty =
  StoredColumn (spell (UserColumn col)) ty (spell (TableConstraint rel (NotNullOf col))) Supplied

pkOf1 : IdentName -> IdentName -> (SqlIdent, KeyShape)
pkOf1 rel col =
  ( primaryKeyIdent rel
  , PlainKey (MkNonEmpty (spell (UserColumn col)) []) Refl )

uniqOf1 : IdentName -> IdentName -> IdentName -> TableConstraint
uniqOf1 rel keyName col =
  UniqueKey (uniqueIdent rel keyName)
            (PlainKey (MkNonEmpty (spell (UserColumn col)) []) Refl)

uniqOf2 : IdentName -> IdentName -> IdentName -> IdentName -> TableConstraint
uniqOf2 rel keyName col1 col2 =
  UniqueKey (uniqueIdent rel keyName)
            (PlainKey (MkNonEmpty (spell (UserColumn col1)) [spell (UserColumn col2)]) Refl)

priceCheck : Integer -> TableConstraint
priceCheck lo =
  RowCheck (tupleCheckIdent itemIdent (ident "PriceMin"))
           (EBinOp OpGte (EUnqualCol priceCol) (ELit (LitInt lo)))

kindDomain : Integer -> DomainObj
kindDomain hi =
  MkDomainObj kindDomQual (TyBuiltin TInt4)
    [MkNamedCheck (domainCheckIdent kindDomIdent (ident "range"))
                  (PredCheck (EBinOp OpLte EDomainValue (ELit (LitInt hi))))]

freeDomain : Integer -> DomainObj
freeDomain hi =
  MkDomainObj freeDomQual (TyBuiltin TInt4)
    [MkNamedCheck (domainCheckIdent freeDomIdent (ident "bound"))
                  (PredCheck (EBinOp OpLte EDomainValue (ELit (LitInt hi))))]

-- An enumeration's domain as `Grizzle.Ddl.EnumCodes.enumDomain` emits it: smallint, one CHECK admitting its live codes.
enumKindDomain : List Integer -> DomainObj
enumKindDomain codes =
  MkDomainObj kindDomQual (TyBuiltin TInt2)
    [MkNamedCheck (domainCheckIdent kindDomIdent (ident "live"))
                  (PredCheck (EEqAny EDomainValue (EArray (TyBuiltin TInt2) (map (\c => ELit (LitInt c)) codes))))]

-- A written table `Item (id, kind)` whose `kind` holds the enumeration's domain.
enumHolder : TableObj
enumHolder =
  MkTableObj itemTbl Logged
    (MkNonEmpty (colOf itemIdent idIdent (TyBuiltin TInt4))
                [colOf itemIdent kindColIdent (TyNamed kindDomQual)])
    (pkOf1 itemIdent idIdent) [] Written FullPages

-- A written table `Item (id, kind, obsolete)`: `enumHolder` with a text column beside the enumeration's.
enumWideHolder : TableObj
enumWideHolder =
  MkTableObj itemTbl Logged
    (MkNonEmpty (colOf itemIdent idIdent (TyBuiltin TInt4))
                [colOf itemIdent kindColIdent (TyNamed kindDomQual), colOf itemIdent oldColIdent (TyBuiltin TText)])
    (pkOf1 itemIdent idIdent) [] Written FullPages

selectConstInt : Integer -> SelectStmt 0
selectConstInt v =
  let item = SelectExpr (ELit (LitInt v)) (Labelled kindCol) in
  MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (item ::: []) [] NoWhere [] NoHaving)) [] NoLimit NoOffset

seedTable : Integer -> TableObj
seedTable v =
  MkTableObj seedTbl Logged
    (MkNonEmpty (colOf seedIdent kindColIdent (TyNamed kindDomQual)) [])
    (pkOf1 seedIdent kindColIdent)
    [] (FilledBy [] (selectConstInt v)) FullPages

selectColFrom : QualIdent -> SqlIdent -> SelectStmt 0
selectColFrom src c =
  let alias = spell (Alias 0)
      item = SelectExpr (ECol alias c) (Labelled c) in
  MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (item ::: []) [FromTable (Named src) alias] NoWhere [] NoHaving))
    [] NoLimit NoOffset

mkWriteFn : String -> Maybe (QualIdent, SqlIdent) -> WriteFunctionObj Ev
mkWriteFn tag readsCol =
  let dp = MkDeclPath DeclUpdateProgram (MkQualName (MkSchemaName "TblAlt") (userNameLit "work"))
      fnName = spellIn (InternalsSchema rt) (Content WriteFn (contentOf WriteFn (bytesFromUtf8 tag)))
      lock = MkLockStatement [] 0 noAdvice ()
      stmts = case readsCol of
        Nothing => []
        Just (tbl, c) => [PlRun (BodySelect (selectColFrom tbl c)) (Planned noAdvice ()) NoCapture]
      body = MkFnBody [] [] [] [] [] lock stmts [] (ReturnsOut [])
      spec = MkFnSpec WriteFunction dp fnName V.Nil Refl V.Nil body
      wRef = principalRole (principalWriter rt workerIdent)
      rRef = principalRole (principalRead rt workerIdent) in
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

contracting : MigrationAuth
contracting = { contract := True } noAuthorization

fillAuth : String -> FillValue -> MigrationAuth
fillAuth colStr val = case parseTarget colStr of
  Found (MkTarget (AttrTarget r c)) =>
    MkMigrationAuth [] [] [MkFillEntry [AtKey "fills", AtIndex 0] r c val] [] NoRetirement [] False
  _ => noAuthorization

dropAuth : Bool -> String -> MigrationAuth
dropAuth c s = case parseTarget s of
  Found t => MkMigrationAuth [] [MkDropEntry [AtKey "drops", AtIndex 0] t] [] [] NoRetirement [] c
  Missing => noAuthorization

reshapeAuth : Bool -> String -> MigrationAuth
reshapeAuth c s = case parseTarget s of
  Found (MkTarget (RelTarget r)) =>
    MkMigrationAuth [] [] [] [MkReshapeEntry [AtKey "reshapes", AtIndex 0] r] NoRetirement [] c
  _ => noAuthorization

renameColEntry : Nat -> String -> String -> List RenameEntry
renameColEntry i f t = case (parseTarget f, parseTarget t) of
  (Found (MkTarget (AttrTarget rf cf)), Found (MkTarget (AttrTarget rt' ct))) =>
    if rf == rt' then [MkRenameEntry [AtKey "renames", AtIndex i] (RenameColumnTo rf cf ct)] else []
  _ => []

renameAuth : RetireDeclaration -> List (String, String) -> MigrationAuth
renameAuth ret pairs =
  let go : Nat -> List (String, String) -> List RenameEntry
      go _ [] = []
      go i ((f, t) :: rest) = renameColEntry i f t ++ go (S i) rest in
  MkMigrationAuth (go 0 pairs) [] [] [] ret [] False

refusedCode : String -> Outcome a -> Bool
refusedCode code (Refused rs) = any (\r => codeText (refusalCodeNumber r.kind) == code) (neToList rs)
refusedCode _ _ = False

-- Whether an outcome is refused by the lock gate (`Migrate.Gate`) for a reason `p` holds of.
refusedUnsafe : (UnsafeStatement -> Bool) -> Outcome a -> Bool
refusedUnsafe p (Refused rs) =
  any (\r => case r.kind of { NotImplemented (StatementOutsideTransaction u) => p u; _ => False }) (neToList rs)
refusedUnsafe _ _ = False

workerWriterRef : RoleRef WriterRole
workerWriterRef = principalRole (principalWriter rt workerIdent)

workerReadRef : RoleRef ReadRole
workerReadRef = principalRole (principalRead rt workerIdent)

appLoginRef : RoleRef LoginRole
appLoginRef = loginRoleRef rt appIdent

readerOwnerRoleObj : RoleObj
readerOwnerRoleObj = MkRoleObj (spell (Grizzle.Name.ReaderOwnerRole rt)) ReaderOwnerRole ()

readerOwnerRef : RoleRef ReaderOwnerRole
readerOwnerRef = roleRef readerOwnerRoleObj

psqlLoginObj : RoleObj
psqlLoginObj = MkRoleObj (spell (Grizzle.Name.PsqlLoginRole rt (ident "sql"))) PsqlLoginRole (MkPsqlSession (MkConnLimit 4 Refl Refl) (MkPositiveInt 10000 Refl))

psqlLoginRoleRef : RoleRef PsqlLoginRole
psqlLoginRoleRef = roleRef psqlLoginObj

baseEnv : List (DbObject Ev)
baseEnv =
  [ DbSchema mainSchema
  , DbSchema internalsSchema
  , DbRole (MkRoleObj (roleIdent workerReadRef) ReadRole ())
  , DbRole (MkRoleObj (roleIdent workerWriterRef) WriterRole ())
  , DbRole (MkRoleObj (roleIdent appLoginRef) LoginRole (MkConnLimit 4 Refl Refl))
  , DbMembership (MkMembershipObj workerReadRef appLoginRef) ]

sqlOf : Draft p t -> String
sqlOf d = concatMap folderFileText (draftFiles d)

srfFn : SqlType -> DbObject Ev
srfFn ty =
  let fnQ = spellIn (ReaderSchema rt) (ReaderEntry (ident "bp") itemIdent) in
  DbFunction (mintReader fnQ [] (ResultTable (MkNonEmpty (MkCompositeField idCol ty) [])) Refl readerOwnerRef (selectColFrom itemTbl idCol) (MkNonEmpty psqlLoginRoleRef []) AdviceOff)

selectConstFrom : QualIdent -> Integer -> SelectStmt 0
selectConstFrom src v =
  let alias = spell (Alias 0)
      item = SelectExpr (ELit (LitInt v)) (Labelled kindCol) in
  MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (item ::: []) [FromTable (Named src) alias] NoWhere [] NoHaving))
    [] NoLimit NoOffset

mkBase1 : IdentName -> QualIdent -> IdentName -> SqlType -> TableObj
mkBase1 rel q col ty =
  MkTableObj q Logged (MkNonEmpty (colOf rel col ty) []) (pkOf1 rel col) [] Written FullPages

mkDerived1 : QualIdent -> IdentName -> SqlType -> QualIdent -> TableObj
mkDerived1 q col ty src =
  MkTableObj q Logged (MkNonEmpty (colOf derivedIdent col ty) []) (pkOf1 derivedIdent col) []
    (FilledBy [src] (selectColFrom src (spell (UserColumn col)))) FullPages

mkDerivedDom : QualIdent -> QualIdent -> Integer -> TableObj
mkDerivedDom q src v =
  MkTableObj q Logged (MkNonEmpty (colOf derivedIdent kindColIdent (TyNamed kindDomQual)) [])
    (pkOf1 derivedIdent kindColIdent) [] (FilledBy [src] (selectConstFrom src v)) FullPages

isSeqOk : {0 p : History Snapshot} -> {0 t : Target Ev} -> Snapshot -> Snapshot -> Draft p t -> Bool
isSeqOk prev next (Drafted plan _ _) =
  case sequenced {ev = Ev} (snapshotObjects prev) (snapshotObjects next) (concatMap changesOf (neToList plan)) of
    EffectsInOrder _ => True
    EffectsOutOfOrder _ => False
isSeqOk _ _ _ = False

-- 4. FilledBy fill-query source-table change (nds /= ds):
--    a) new base table added, old base table kept -> RefillStored + EffectsInOrder;
--    b) old base table dropped via --contract --drop -> RefillStored before DROP TABLE + EffectsInOrder;
--    c) changed non-widening domain on FilledBy table while source switches OldSource -> NewSource ->
--       ClearStoredTable guards existing OldSource (never uncreated NewSource) + EffectsInOrder;
--    d) column type change on FilledBy table still refuses GZ0090.
runRefillSourceChecks : (0 pg : Pg19Assumed) -> (cat : Catalogue) -> RobustPlan cat -> List (String, Bool)
runRefillSourceChecks pg cat rp =
  let fillV1Objs = baseEnv ++
        [ DbTable (mkBase1 oldSrcIdent oldSrcTbl idIdent (TyBuiltin TInt4))
        , DbTable (mkDerived1 derivedTbl idIdent (TyBuiltin TInt4) oldSrcTbl) ]
      fillV2KeepObjs = baseEnv ++
        [ DbTable (mkBase1 oldSrcIdent oldSrcTbl idIdent (TyBuiltin TInt4))
        , DbTable (mkBase1 newSrcIdent newSrcTbl idIdent (TyBuiltin TInt4))
        , DbTable (mkDerived1 derivedTbl idIdent (TyBuiltin TInt4) newSrcTbl) ]
      fillV2DropObjs = baseEnv ++
        [ DbTable (mkBase1 newSrcIdent newSrcTbl idIdent (TyBuiltin TInt4))
        , DbTable (mkDerived1 derivedTbl idIdent (TyBuiltin TInt4) newSrcTbl) ]
      fillV2BadTypeObjs = baseEnv ++
        [ DbTable (mkBase1 oldSrcIdent oldSrcTbl idIdent (TyBuiltin TInt4))
        , DbTable (mkBase1 newSrcIdent newSrcTbl idIdent (TyBuiltin TInt8))
        , DbTable (mkDerived1 derivedTbl idIdent (TyBuiltin TInt8) newSrcTbl) ]
      fillDomV1Objs = baseEnv ++
        [ DbDomain (kindDomain 2)
        , DbTable (mkBase1 oldSrcIdent oldSrcTbl idIdent (TyBuiltin TInt4))
        , DbTable (mkDerivedDom derivedTbl oldSrcTbl 1) ]
      fillDomV2Objs = baseEnv ++
        [ DbDomain (kindDomain 4)
        , DbTable (mkBase1 oldSrcIdent oldSrcTbl idIdent (TyBuiltin TInt4))
        , DbTable (mkBase1 newSrcIdent newSrcTbl idIdent (TyBuiltin TInt4))
        , DbTable (mkDerivedDom derivedTbl newSrcTbl 3) ]
      failNote : Outcome a -> String
      failNote (Refused rs) = " [" ++ concatMap (\r => codeText (refusalCodeNumber r.kind) ++ " ") (neToList rs) ++ "]"
      failNote (Internal _) = " [ICE]"
      failNote (Done _) = ""
      part1 : List (String, Bool)
      part1 = case draft pg Fresh (freshTarget cat rp "fill-v1" fillV1Objs) noAuthorization of
        Done (Drafted _ _ sf1) =>
          let rKeep = draft pg (Installed sf1) (windowTarget cat rp "fill-v2-keep" [] [] fillV2KeepObjs) contracting
              rDrop = draft pg (Installed sf1) (windowTarget cat rp "fill-v2-drop" [] [] fillV2DropObjs) (dropAuth True "TblAlt.OldSource")
              rBadType = draft pg (Installed sf1) (windowTarget cat rp "fill-v2-bad" [] [] fillV2BadTypeObjs) contracting in
          [ ("FilledBy source-table change (OldSource -> NewSource, nds /= ds) drafts RefillStored and sequences" ++ failNote rKeep,
              case rKeep of
                Done d@(Drafted _ _ sf2) =>
                  let sql = sqlOf d in
                  isInfixOf "CREATE TABLE \"TblAlt\".\"NewSource\"" sql
                    && isInfixOf "INSERT INTO \"TblAlt\".\"Derived\"" sql
                    && isInfixOf "FROM \"TblAlt\".\"NewSource\"" sql
                    && isInfixOf "ON CONFLICT DO NOTHING" sql
                    && isSeqOk sf1 sf2 d
                _ => False)
          , ("FilledBy source-table change with --drop OldSource refills before DROP TABLE OldSource and sequences" ++ failNote rDrop,
              case rDrop of
                Done d@(Drafted _ _ sf2) =>
                  let sql = sqlOf d in
                  isInfixOf "CREATE TABLE \"TblAlt\".\"NewSource\"" sql
                    && isInfixOf "INSERT INTO \"TblAlt\".\"Derived\"" sql
                    && isInfixOf "DROP TABLE \"TblAlt\".\"OldSource\"" sql
                    && isSeqOk sf1 sf2 d
                _ => False)
          , ("FilledBy column-type change still refuses GZ0090", refusedCode "GZ0090" rBadType) ]
        _ => [("FilledBy source-change v1 drafts cleanly", False)]
      part2 : List (String, Bool)
      part2 = case draft pg Fresh (freshTarget cat rp "fill-dom-v1" fillDomV1Objs) noAuthorization of
        Done (Drafted _ _ sfd1) =>
          let rDom = draft pg (Installed sfd1) (windowTarget cat rp "fill-dom-v2" [] [] fillDomV2Objs) contracting in
          [ ("FilledBy source-table change with changed domain guards existing OldSource in TX1 (not uncreated NewSource) and sequences" ++ failNote rDom,
              case rDom of
                Done d@(Drafted _ _ sfd2) =>
                  let sql = sqlOf d in
                  isInfixOf "SELECT 1 FROM \"TblAlt\".\"OldSource\" LIMIT 1" sql
                    && not (isInfixOf "SELECT 1 FROM \"TblAlt\".\"NewSource\" LIMIT 1" sql)
                    && isInfixOf "DELETE FROM \"TblAlt\".\"Derived\"" sql
                    && isInfixOf "ALTER DOMAIN \"TblAlt\".\"KindDom\" VALIDATE CONSTRAINT" sql
                    && isInfixOf "INSERT INTO \"TblAlt\".\"Derived\"" sql
                    && isSeqOk sfd1 sfd2 d
                _ => False) ]
        _ => [("FilledBy domain + source-change v1 drafts cleanly", False)] in
  part1 ++ part2

-- 5. An enumeration's domain that loses a code: `Item.kind` holds codes 0, 1, 2 and the goal admits 0, 1.
runEnumNarrowChecks : (0 pg : Pg19Assumed) -> (cat : Catalogue) -> RobustPlan cat -> List (String, Bool)
runEnumNarrowChecks pg cat rp =
  let heldObjs : List Integer -> List (DbObject Ev)
      heldObjs codes = baseEnv ++ [DbDomain (enumKindDomain codes), DbTable enumHolder]
      freeObjs : List Integer -> List (DbObject Ev)
      freeObjs codes = baseEnv ++ [DbDomain (enumKindDomain codes)]
      narrowed : String
      narrowed = "CHECK (VALUE = ANY (ARRAY[0, 1]::int2[]))"
      held : List (String, Bool)
      held = case draft pg Fresh (freshTarget cat rp "enum-v1" (heldObjs [0, 1, 2])) noAuthorization of
        Done (Drafted _ _ se1) =>
          let rContract = draft pg (Installed se1) (windowTarget cat rp "enum-v2" [] [] (heldObjs [0, 1])) contracting
              rOpen = draft pg (Installed se1) (windowTarget cat rp "enum-v2" [] [] (heldObjs [0, 1])) noAuthorization
              rMixed = draft pg (Installed se1) (windowTarget cat rp "enum-v3" [] [] (heldObjs [0, 1, 3])) contracting in
          [ ("enumeration losing a code under --contract adds the narrowed CHECK validated, unguarded, in sequence",
              case rContract of
                Done d@(Drafted _ _ se2) =>
                  let sql = sqlOf d in
                  isInfixOf "ALTER DOMAIN \"TblAlt\".\"KindDom\" DROP CONSTRAINT" sql
                    && isInfixOf "ALTER DOMAIN \"TblAlt\".\"KindDom\" ADD CONSTRAINT" sql
                    && isInfixOf (narrowed ++ ";") sql
                    && not (isInfixOf "NOT VALID" sql)
                    && not (isInfixOf "VALIDATE CONSTRAINT" sql)
                    && not (isInfixOf "GZ010" sql)
                    && isSeqOk se1 se2 d
                _ => False)
          , ("enumeration losing a code without --contract refuses GZ0090", refusedCode "GZ0090" rOpen)
          , ("enumeration losing one code and gaining another refuses GZ0090", refusedCode "GZ0090" rMixed) ]
        _ => [("enumeration v1 drafts cleanly", False)]
      free : List (String, Bool)
      free = case draft pg Fresh (freshTarget cat rp "enum-free-v1" (freeObjs [0, 1, 2])) noAuthorization of
        Done (Drafted _ _ sf1) =>
          [ ("enumeration held by no table losing a code still adds NOT VALID and validates",
              case draft pg (Installed sf1) (windowTarget cat rp "enum-free-v2" [] [] (freeObjs [0, 1])) contracting of
                Done d@(Drafted _ _ _) =>
                  let sql = sqlOf d in
                  isInfixOf (narrowed ++ " NOT VALID;") sql
                    && isInfixOf "ALTER DOMAIN \"TblAlt\".\"KindDom\" VALIDATE CONSTRAINT" sql
                _ => False) ]
        _ => [("unheld enumeration v1 drafts cleanly", False)] in
  held ++ free

-- 5b. An enumeration CHECK's accepted read beside a lock its transaction already holds: `Item (id, kind, obsolete)`
-- drops `obsolete` in the folder whose enumeration loses a code, or attaches a UNIQUE constraint on it in the folder
-- whose enumeration gains one (ACCESS EXCLUSIVE either way, kept to COMMIT).
runEnumNarrowHeldLockChecks : (0 pg : Pg19Assumed) -> (cat : Catalogue) -> RobustPlan cat -> List (String, Bool)
runEnumNarrowHeldLockChecks pg cat rp =
  let wideObjs : List Integer -> List (DbObject Ev)
      wideObjs codes = baseEnv ++ [DbDomain (enumKindDomain codes), DbTable enumWideHolder]
      narrowObjs : List (DbObject Ev)
      narrowObjs = baseEnv ++ [DbDomain (enumKindDomain [0, 1]), DbTable enumHolder]
      validatedAdd : Bits32
      validatedAdd = ddlOpNumber (AddDomainCheck Validated)
      uniqueWideHolder : TableObj
      uniqueWideHolder = { constraints := [uniqOf1 itemIdent (ident "ItemObsolete") oldColIdent] } enumWideHolder
      widened : List (String, Bool)
      widened = case draft pg Fresh (freshTarget cat rp "held-w1" (wideObjs [0, 1])) noAuthorization of
        Done (Drafted _ _ sw1) =>
          let rBeside = draft pg (Installed sw1)
                (windowTarget cat rp "held-w2" [] [] (baseEnv ++ [DbDomain (enumKindDomain [0, 1, 2]), DbTable uniqueWideHolder])) noAuthorization
              rAlone = draft pg (Installed sw1) (windowTarget cat rp "held-w2" [] [] (wideObjs [0, 1, 2])) noAuthorization
              dhWide = domainHoldersOf (snapshotObjects sw1) (snapshotObjects sw1)
              uniqIdxName = uniqueIdent itemIdent (ident "ItemObsolete")
              attachChg = AddUniqueUsingIndex {ev = Ev} itemTbl uniqIdxName
              domValChg = AlterDomainValidateWidened {ev = Ev} kindDomQual (domainCheckIdent kindDomIdent (ident "live"))
              gateAttachThenVal = planFailuresWith [] [typeRelKey kindDomQual] dhWide (planTransactions [attachChg, domValChg])
              gateValThenAttach = planFailuresWith [] [typeRelKey kindDomQual] dhWide (planTransactions [domValChg, attachChg]) in
          [ ("enumeration gaining a code in the folder that attaches a UNIQUE constraint to its holder separates domain VALIDATE from UNIQUE USING INDEX and drafts cleanly",
              case rBeside of
                Done d@(Drafted plan _ sw2) =>
                  any (\c => case c of { AlterDomainValidateWidened _ _ => True; _ => False }) (concatMap changesOf (neToList plan))
                    && any (\c => case c of { AddUniqueUsingIndex _ _ => True; _ => False }) (concatMap changesOf (neToList plan))
                    && isSeqOk sw1 sw2 d
                _ => False)
          , ("Migrate.Gate directly refuses AddUniqueUsingIndex and AlterDomainValidateWidened in the same transaction in either order",
              any (\u => case u of { StopsTrafficWhileTouchingRows _ _ => True; _ => False }) gateAttachThenVal
                && any (\u => case u of { StopsTrafficWhileTouchingRows _ _ => True; _ => False }) gateValThenAttach)
          , ("enumeration gaining a code beside no other lock of its transaction still validates over the live rows",
              case rAlone of
                Done d@(Drafted plan _ sw2) =>
                  any (\c => case c of { AlterDomainValidateWidened _ _ => True; _ => False }) (concatMap changesOf (neToList plan))
                    && isSeqOk sw1 sw2 d
                _ => False) ]
        _ => [("held-lock widened enumeration v1 drafts cleanly", False)] in
  widened ++ case draft pg Fresh (freshTarget cat rp "held-v1" (wideObjs [0, 1, 2])) noAuthorization of
    Done (Drafted _ _ sh1) =>
      let rBoth = draft pg (Installed sh1) (windowTarget cat rp "held-v2" [] [] narrowObjs) (dropAuth True "TblAlt.Item.obsolete")
          rAlone = draft pg (Installed sh1) (windowTarget cat rp "held-v2" [] [] (wideObjs [0, 1])) contracting in
      [ ("enumeration losing a code in the folder that drops a column of its holder refuses GZ0090: the validated ADD would read the holder under ACCESS EXCLUSIVE",
          refusedUnsafe (\u => case u of { OpStopsTraffic op t => op == validatedAdd && t == keyParts (typeRelKey itemTbl); _ => False }) rBoth
            && refusedUnsafe (\u => case u of { StopsTrafficTouchingRows => True; _ => False }) rBoth)
      , ("enumeration losing a code beside no other lock of its transaction still adds the narrowed CHECK validated",
          case rAlone of
            Done d@(Drafted plan _ sh2) =>
              any (\c => case c of { AlterDomainAddValidated _ _ hs => hs == [itemTbl]; _ => False }) (concatMap changesOf (neToList plan))
                && isSeqOk sh1 sh2 d
            _ => False) ]
    _ => [("held-lock enumeration v1 drafts cleanly", False)]

-- 5c. A narrowing behind a committed index drop: `Item (id, kind, obsolete)` with a btree index on `obsolete` drops
-- the column, so `DROP INDEX CONCURRENTLY` commits before TX_PRE and TX_PRE is not the plan's first transaction.
runEnumNarrowIndexDropChecks : (0 pg : Pg19Assumed) -> (cat : Catalogue) -> RobustPlan cat -> List (String, Bool)
runEnumNarrowIndexDropChecks pg cat rp =
  let obsoleteIdx : DbObject Ev
      obsoleteIdx = DbIndex (MkIndexObj (spell (Derived IndexName (OnUser itemIdent [oldColIdent]))) itemTbl
                      (BtreeIndex NonUniqueIndex (MkNonEmpty (KeyColumn oldCol DefaultOpClass SortAsc) []) [] Refl) AllRows)
      indexedObjs : List (DbObject Ev)
      indexedObjs = baseEnv ++ [DbDomain (enumKindDomain [0, 1, 2]), DbTable enumWideHolder, obsoleteIdx]
      narrowObjs : List (DbObject Ev)
      narrowObjs = baseEnv ++ [DbDomain (enumKindDomain [0, 1]), DbTable enumHolder]
      guardAfterCommit : DdlOpKind -> UnsafeStatement -> Bool
      guardAfterCommit k (OpGuardAfterNonAtomicCommit op) = op == ddlOpNumber k
      guardAfterCommit _ _ = False
      names : DdlOpKind -> UnsafeStatement -> Bool
      names k (OpStopsTraffic op _) = op == ddlOpNumber k
      names k u = guardAfterCommit k u in
  case draft pg Fresh (freshTarget cat rp "idx-v1" indexedObjs) noAuthorization of
    Done (Drafted _ _ si1) =>
      let r = draft pg (Installed si1) (windowTarget cat rp "idx-v2" [] [] narrowObjs) (dropAuth True "TblAlt.Item.obsolete") in
      [ ("enumeration losing a code behind a committed DROP INDEX CONCURRENTLY is never added validated: the folder refuses GZ0090 as the narrowing without --contract does",
          refusedUnsafe (guardAfterCommit ValidateDomainCheck) r && not (refusedUnsafe (names (AddDomainCheck Validated)) r)) ]
    _ => [("indexed enumeration v1 drafts cleanly", False)]

-- 5d. An enumeration held through a composite loses a code: `KindComp (kind KindDom)` is the type of `Item.meta`, and
-- PostgreSQL refuses every `ALTER DOMAIN ... ADD CONSTRAINT` on such a domain (0A000), rows or none.
runEnumNarrowInCompositeChecks : (0 pg : Pg19Assumed) -> (cat : Catalogue) -> RobustPlan cat -> List (String, Bool)
runEnumNarrowInCompositeChecks pg cat rp =
  let kindCompQual : QualIdent
      kindCompQual = spellIn (UserSchema rt) (UserRelation (ident "KindComp"))
      kindComp : CompositeObj
      kindComp = MkCompositeObj kindCompQual (MkNonEmpty (MkCompositeField kindCol (TyNamed kindDomQual)) [])
      taggedKindComp : CompositeObj
      taggedKindComp = MkCompositeObj kindCompQual
        (MkNonEmpty (MkCompositeField tagCol (TyBuiltin TText)) [MkCompositeField kindCol (TyNamed kindDomQual)])
      tagOnlyComp : CompositeObj
      tagOnlyComp = MkCompositeObj kindCompQual (MkNonEmpty (MkCompositeField tagCol (TyBuiltin TText)) [])
      metaCol : ColumnObj
      metaCol = colOf itemIdent (ident "meta") (TyNamed kindCompQual)
      throughComposite : TableObj
      throughComposite = MkTableObj itemTbl Logged
        (MkNonEmpty (colOf itemIdent idIdent (TyBuiltin TInt4)) [metaCol])
        (pkOf1 itemIdent idIdent) [] Written FullPages
      bothWays : TableObj
      bothWays = MkTableObj itemTbl Logged
        (MkNonEmpty (colOf itemIdent idIdent (TyBuiltin TInt4)) [colOf itemIdent kindColIdent (TyNamed kindDomQual), metaCol])
        (pkOf1 itemIdent idIdent) [] Written FullPages
      objs : CompositeObj -> TableObj -> List Integer -> List (DbObject Ev)
      objs c t codes = baseEnv ++ [DbDomain (enumKindDomain codes), DbComposite c, DbTable t]
      refusedChanging : ObjKind -> Outcome a -> Bool
      refusedChanging k (Refused rs) =
        any (\r => case r.kind of { NotImplemented (ChangingInstalled k' _) => k' == k; _ => False }) (neToList rs)
      refusedChanging _ _ = False
      -- The folder from `(c1, t)` holding codes 0, 1, 2 to `(c2, t)` admitting 0, 1, under `--contract`: refused for
      -- changing the installed object of `kind`.
      narrowingRefuses : String -> CompositeObj -> CompositeObj -> TableObj -> ObjKind -> Bool
      narrowingRefuses label c1 c2 t kind =
        case draft pg Fresh (freshTarget cat rp (label ++ "-v1") (objs c1 t [0, 1, 2])) noAuthorization of
          Done (Drafted _ _ s1) =>
            refusedChanging kind (draft pg (Installed s1) (windowTarget cat rp (label ++ "-v2") [] [] (objs c2 t [0, 1])) contracting)
          _ => False in
  [ ("enumeration held only through a composite column losing a code under --contract refuses GZ0090, never a validated ADD",
      narrowingRefuses "cmp-enum" kindComp kindComp throughComposite KDomain)
  , ("enumeration held by a column and through a composite column losing a code under --contract refuses GZ0090",
      narrowingRefuses "cmp-both" kindComp kindComp bothWays KDomain)
  , ("composite losing its enumeration attribute in the folder that narrows the enumeration refuses GZ0090 for the composite",
      narrowingRefuses "cmp-attr" taggedKindComp tagOnlyComp throughComposite KComposite) ]

-- 6. Dropping columns/CHECKs typed by a domain or composite (and surviving/dropped CHECK dep tracking + drop/narrow combo)
runDomainColumnChecks : (0 pg : Pg19Assumed) -> (cat : Catalogue) -> RobustPlan cat -> List (String, Bool)
runDomainColumnChecks pg cat rp =
  let domColV1 = MkTableObj itemTbl Logged
        (MkNonEmpty (colOf itemIdent idIdent (TyBuiltin TInt4))
                    [colOf itemIdent kindColIdent (TyNamed kindDomQual)])
        (pkOf1 itemIdent idIdent) [] Written FullPages
      domColV2 = MkTableObj itemTbl Logged
        (MkNonEmpty (colOf itemIdent idIdent (TyBuiltin TInt4)) [])
        (pkOf1 itemIdent idIdent) [] Written FullPages
      dcV1Objs = baseEnv ++ [DbDomain (kindDomain 2), DbTable domColV1]
      dcV2Objs = baseEnv ++ [DbTable domColV2]
      -- CHECK on `id` that does not read `"kind"` but names `KindDom` via a typed literal cast
      domLitCheck : TableConstraint
      domLitCheck = RowCheck (tupleCheckIdent itemIdent (ident "IdNotDomZero"))
        (EBinOp OpNeq (EUnqualCol idCol) (ECast (ECast (ELit (LitInt 0)) (TyNamed kindDomQual)) (TyBuiltin TInt4)))
      domColWithCheckV1 = MkTableObj itemTbl Logged
        (MkNonEmpty (colOf itemIdent idIdent (TyBuiltin TInt4))
                    [colOf itemIdent kindColIdent (TyNamed kindDomQual)])
        (pkOf1 itemIdent idIdent) [domLitCheck] Written FullPages
      domColWithSurvivingCheckV2 = MkTableObj itemTbl Logged
        (MkNonEmpty (colOf itemIdent idIdent (TyBuiltin TInt4)) [])
        (pkOf1 itemIdent idIdent) [domLitCheck] Written FullPages
      domCheckOnlyV1 = MkTableObj itemTbl Logged
        (MkNonEmpty (colOf itemIdent idIdent (TyBuiltin TInt4)) [])
        (pkOf1 itemIdent idIdent) [domLitCheck] Written FullPages
      metaCompIdent = ident "MetaComp"
      metaCompQual = spellIn (UserSchema rt) (UserRelation metaCompIdent)
      metaCompObj = MkCompositeObj metaCompQual (MkNonEmpty (MkCompositeField tagCol (TyBuiltin TText)) [])
      metaColIdent = ident "meta"
      compColV1 = MkTableObj itemTbl Logged
        (MkNonEmpty (colOf itemIdent idIdent (TyBuiltin TInt4))
                    [colOf itemIdent metaColIdent (TyNamed metaCompQual)])
        (pkOf1 itemIdent idIdent) [] Written FullPages
      compV1Objs = baseEnv ++ [DbComposite metaCompObj, DbTable compColV1]
      compV2Objs = baseEnv ++ [DbTable domColV2]
      childEnumHolder = MkTableObj childTbl Logged
        (MkNonEmpty (colOf childIdent idIdent (TyBuiltin TInt4))
                    [colOf childIdent kindColIdent (TyNamed kindDomQual)])
        (pkOf1 childIdent idIdent) [] Written FullPages
      storedKindDom = storedOf {ev = Ev} (DbDomain (kindDomain 2))
      basicDomChecks : List (String, Bool)
      basicDomChecks = case draft pg Fresh (freshTarget cat rp "dc-v1" dcV1Objs) noAuthorization of
        Done (Drafted _ _ sc1) =>
          let rNoDrop = draft pg (Installed sc1) (windowTarget cat rp "dc-v2" [] [] dcV2Objs) contracting
              rDrop = draft pg (Installed sc1) (windowTarget cat rp "dc-v2" [] [] dcV2Objs) (dropAuth True "TblAlt.Item.kind") in
          [ ("dropping a domain-typed column without --drop refuses GZ1001 and not GZ1007",
              refusedCode "GZ1001" rNoDrop && not (refusedCode "GZ1007" rNoDrop))
          , ("--contract --drop drops a domain-typed column in place, then its domain, in sequence",
              case rDrop of
                Done dc@(Drafted _ _ sc2) =>
                  let sql = sqlOf dc in
                  isInfixOf "ALTER TABLE \"TblAlt\".\"Item\" DROP COLUMN \"kind\"" sql
                    && isInfixOf "DROP DOMAIN \"TblAlt\".\"KindDom\"" sql
                    && not (isInfixOf "GZ010" sql)
                    && isSeqOk sc1 sc2 dc
                _ => False) ]
        _ => [("domain column v1 drafts cleanly", False)]
      droppedCheckDomChecks : List (String, Bool)
      droppedCheckDomChecks =
        case draft pg Fresh (freshTarget cat rp "dcc-v1" (baseEnv ++ [DbDomain (kindDomain 2), DbTable domColWithCheckV1])) noAuthorization of
          Done (Drafted _ _ scc1) =>
            let rDropBoth = draft pg (Installed scc1) (windowTarget cat rp "dcc-v2" [] [] dcV2Objs) (dropAuth True "TblAlt.Item.kind")
                rKeepCheck = draft pg (Installed scc1)
                  (windowTarget cat rp "dcc-keep" [] [] (baseEnv ++ [DbDomain (kindDomain 2), DbTable domColWithSurvivingCheckV2]))
                  (dropAuth True "TblAlt.Item.kind") in
            [ ("dropped column + dropped CHECK naming lost domain: DropColumn retains domain until DropConstraint releases it",
                case rDropBoth of
                  Done dc@(Drafted plan _ scc2) =>
                    let sql = sqlOf dc
                        cs = concatMap changesOf (neToList plan)
                        colDrop = filter (\c => case c of { DropColumn _ _ _ _ => True; _ => False }) cs
                        conDrop = filter (\c => case c of { DropConstraint _ _ _ => True; _ => False }) cs
                        domDrop = filter (\c => case c of { DropStored s => s.key == typeRelKey kindDomQual; _ => False }) cs
                        -- Reordering DROP DOMAIN between DROP COLUMN and DROP CONSTRAINT must fail sequencing
                        earlyDropBlocked = case (colDrop, domDrop, conDrop) of
                          ([dc1], [dd1], [dk1]) =>
                            case sequenced {ev = Ev} (snapshotObjects scc1) (snapshotObjects scc2) [dc1, dd1, dk1] of
                              EffectsOutOfOrder _ => True
                              EffectsInOrder _ => False
                          _ => False in
                    isInfixOf "ALTER TABLE \"TblAlt\".\"Item\" DROP COLUMN \"kind\"" sql
                      && isInfixOf "ALTER TABLE \"TblAlt\".\"Item\" DROP CONSTRAINT \"IdNotDomZero\"" sql
                      && isInfixOf "DROP DOMAIN \"TblAlt\".\"KindDom\"" sql
                      && not (isInfixOf "GZ010" sql)
                      && isSeqOk scc1 scc2 dc
                      && earlyDropBlocked
                  _ => False)
            , ("dropped column with surviving CHECK naming domain: DropColumn retains domain in after",
                case rKeepCheck of
                  Done dc@(Drafted plan _ scc2) =>
                    let cs = concatMap changesOf (neToList plan)
                        colDrops = filter (\c => case c of { DropColumn _ _ _ _ => True; _ => False }) cs
                        dropWhileKeptBlocked = case colDrops of
                          [dc1] =>
                            case sequenced {ev = Ev} (snapshotObjects scc1) (snapshotObjects scc2) [dc1, DropStored storedKindDom] of
                              EffectsOutOfOrder _ => True
                              EffectsInOrder _ => False
                          _ => False in
                    isSeqOk scc1 scc2 dc && dropWhileKeptBlocked
                  _ => False) ]
          _ => [("domain column + check v1 drafts cleanly", False)]
      checkOnlyDomChecks : List (String, Bool)
      checkOnlyDomChecks =
        case draft pg Fresh (freshTarget cat rp "dco-v1" (baseEnv ++ [DbDomain (kindDomain 2), DbTable domCheckOnlyV1])) noAuthorization of
          Done (Drafted _ _ sco1) =>
            let rDropCheckOnly = draft pg (Installed sco1) (windowTarget cat rp "dco-v2" [] [] dcV2Objs) contracting in
            [ ("dropping only a CHECK naming a lost domain releases it via DropConstraint, then DROP DOMAIN, in sequence",
                case rDropCheckOnly of
                  Done dc@(Drafted _ _ sco2) =>
                    let sql = sqlOf dc in
                    isInfixOf "ALTER TABLE \"TblAlt\".\"Item\" DROP CONSTRAINT \"IdNotDomZero\"" sql
                      && isInfixOf "DROP DOMAIN \"TblAlt\".\"KindDom\"" sql
                      && not (isInfixOf "GZ010" sql)
                      && isSeqOk sco1 sco2 dc
                  _ => False) ]
          _ => [("domain check-only v1 drafts cleanly", False)]
      compositeColChecks : List (String, Bool)
      compositeColChecks =
        case draft pg Fresh (freshTarget cat rp "comp-v1" compV1Objs) noAuthorization of
          Done (Drafted _ _ scm1) =>
            let rNoDrop = draft pg (Installed scm1) (windowTarget cat rp "comp-v2" [] [] compV2Objs) contracting
                rDrop = draft pg (Installed scm1) (windowTarget cat rp "comp-v2" [] [] compV2Objs) (dropAuth True "TblAlt.Item.meta") in
            [ ("dropping a composite-typed column without --drop refuses GZ1001 and not GZ1007",
                refusedCode "GZ1001" rNoDrop && not (refusedCode "GZ1007" rNoDrop))
            , ("--contract --drop drops a composite-typed column in place, then DROP TYPE, in sequence",
                case rDrop of
                  Done dc@(Drafted _ _ scm2) =>
                    let sql = sqlOf dc in
                    isInfixOf "ALTER TABLE \"TblAlt\".\"Item\" DROP COLUMN \"meta\"" sql
                      && isInfixOf "DROP TYPE \"TblAlt\".\"MetaComp\"" sql
                      && not (isInfixOf "GZ010" sql)
                      && isSeqOk scm1 scm2 dc
                  _ => False) ]
          _ => [("composite column v1 drafts cleanly", False)]
      comboDropNarrowChecks : List (String, Bool)
      comboDropNarrowChecks =
        let bothHoldersV1 = baseEnv ++ [DbDomain (enumKindDomain [0, 1, 2]), DbTable enumHolder, DbTable childEnumHolder]
            oneHolderV2 = baseEnv ++ [DbDomain (enumKindDomain [0, 1]), DbTable domColV2, DbTable childEnumHolder]
            soloHolderV1 = baseEnv ++ [DbDomain (enumKindDomain [0, 1, 2]), DbTable enumHolder]
            zeroHolderV2 = baseEnv ++ [DbDomain (enumKindDomain [0, 1]), DbTable domColV2]
            check = MkNamedCheck (domainCheckIdent kindDomIdent (ident "live"))
                      (PredCheck (EEqAny EDomainValue (EArray (TyBuiltin TInt2) [ELit (LitInt 0), ELit (LitInt 1)])))
            valAdd = AlterDomainAddValidated {ev = Ev} kindDomQual check [itemTbl]
            tx0 = ownTransaction (AlterDomainDropCheck {ev = Ev} kindDomQual (domainCheckIdent kindDomIdent (ident "live")))
            tx1 = ownTransaction valAdd
            gateFirstTxOnly =
              null (guardOrderFailures [ownTransaction valAdd])
                && any (\u => case u of { GuardAfterNonAtomicCommit (AddDomainCheck Validated) => True; _ => False })
                       (guardOrderFailures [tx0, tx1])
            twoHolderPart : List (String, Bool)
            twoHolderPart = case draft pg Fresh (freshTarget cat rp "cmb-v1" bothHoldersV1) noAuthorization of
              Done (Drafted _ _ scb1) =>
                [ ("dropping one holder's enum column while another keeps it and narrowing in one --contract plan refuses GZ0090: the validated ADD would read the remaining holder, and it alone, behind DROP COLUMN's ACCESS EXCLUSIVE",
                    let r = draft pg (Installed scb1) (windowTarget cat rp "cmb-v2" [] [] oneHolderV2) (dropAuth True "TblAlt.Item.kind")
                        stopsOn : QualIdent -> UnsafeStatement -> Bool
                        stopsOn t (OpStopsTraffic op on) = op == ddlOpNumber (AddDomainCheck Validated) && on == keyParts (typeRelKey t)
                        stopsOn _ _ = False in
                    refusedUnsafe (stopsOn childTbl) r && not (refusedUnsafe (stopsOn itemTbl) r)
                      && refusedUnsafe (\u => case u of { StopsTrafficTouchingRows => True; _ => False }) r) ]
              _ => [("combined drop+narrow v1 drafts cleanly", False)]
            soloHolderPart : List (String, Bool)
            soloHolderPart = case draft pg Fresh (freshTarget cat rp "solo-v1" soloHolderV1) noAuthorization of
              Done (Drafted _ _ scs1) =>
                [ ("dropping the sole holder's enum column while narrowing the domain takes the unheld NOT VALID + VALIDATE path",
                    case draft pg (Installed scs1) (windowTarget cat rp "solo-v2" [] [] zeroHolderV2) (dropAuth True "TblAlt.Item.kind") of
                      Done dc@(Drafted _ _ scs2) =>
                        let sql = sqlOf dc in
                        isInfixOf "ALTER TABLE \"TblAlt\".\"Item\" DROP COLUMN \"kind\"" sql
                          && isInfixOf "NOT VALID;" sql
                          && isInfixOf "ALTER DOMAIN \"TblAlt\".\"KindDom\" VALIDATE CONSTRAINT" sql
                          && not (isInfixOf "GZ010" sql)
                          && isSeqOk scs1 scs2 dc
                      _ => False) ]
              _ => [("solo drop+narrow v1 drafts cleanly", False)] in
        ("Migrate.Gate forbids AlterDomainAddValidated after any prior transaction commit", gateFirstTxOnly)
          :: twoHolderPart ++ soloHolderPart in
  basicDomChecks ++ droppedCheckDomChecks ++ checkOnlyDomChecks ++ compositeColChecks ++ comboDropNarrowChecks

runColumnRenameChecks : (0 pg : Pg19Assumed) -> (cat : Catalogue) -> RobustPlan cat -> List (String, Bool)
runColumnRenameChecks pg cat rp =
  let slugIdent = ident "slug"
      slugCol = spell (UserColumn slugIdent)
      colA = ident "colA"
      colB = ident "colB"
      colC = ident "colC"
      bytesTag = ident "bytes"
      itemQ = spellIn (UserSchema rt) (UserRelation itemIdent)
      childQ = spellIn (UserSchema rt) (UserRelation childIdent)
      idxOldNm = spell (Derived IndexName (OnUser itemIdent [codeIdent]))
      idxNewNm = spell (Derived IndexName (OnUser itemIdent [slugIdent]))
      v1Item = DbTable (MkTableObj itemQ Logged
        (MkNonEmpty (colOf itemIdent idIdent (TyBuiltin TInt4))
          [ colOf itemIdent codeIdent (TyBuiltin TText)
          , colOf itemIdent colA (TyBuiltin TInt4)
          , colOf itemIdent colB (TyBuiltin TInt4) ])
        (pkOf1 itemIdent idIdent)
        [ uniqOf1 itemIdent (ident "ByCode") codeIdent
        , ColumnCheck (columnCheckIdent itemIdent codeIdent bytesTag) codeCol FromAttributeType (ByteBoundCheck 64) ]
        Written FullPages)
      v1Child = DbTable (MkTableObj childQ Logged
        (MkNonEmpty (colOf childIdent idIdent (TyBuiltin TInt4)) [colOf childIdent codeIdent (TyBuiltin TText)])
        (pkOf1 childIdent idIdent) [] Written FullPages)
      v1Fk = DbForeignKey (MkForeignKeyObj (foreignKeyIdent childIdent (ident "ChildOfItem")) childQ itemQ
        (PlainRef (MkNonEmpty (codeCol, codeCol) []) Refl NoAction))
      v1Idx = DbIndex (MkIndexObj idxOldNm itemQ (BtreeIndex NonUniqueIndex (MkNonEmpty (KeyColumn codeCol DefaultOpClass SortAsc) []) [] Refl) AllRows)
      v1Grant = DbGrant ReadRole (GrantSelect itemQ codeCol workerReadRef)
      v1Objs = baseEnv ++ [v1Item, v1Child, v1Fk, v1Idx, v1Grant]
      v2Item = DbTable (MkTableObj itemQ Logged
        (MkNonEmpty (colOf itemIdent idIdent (TyBuiltin TInt4))
          [ colOf itemIdent slugIdent (TyBuiltin TText)
          , colOf itemIdent colB (TyBuiltin TInt4)
          , colOf itemIdent colC (TyBuiltin TInt4) ])
        (pkOf1 itemIdent idIdent)
        [ uniqOf1 itemIdent (ident "ByCode") slugIdent
        , ColumnCheck (columnCheckIdent itemIdent slugIdent bytesTag) slugCol FromAttributeType (ByteBoundCheck 64) ]
        Written FullPages)
      v2Child = DbTable (MkTableObj childQ Logged
        (MkNonEmpty (colOf childIdent idIdent (TyBuiltin TInt4)) [colOf childIdent slugIdent (TyBuiltin TText)])
        (pkOf1 childIdent idIdent) [] Written FullPages)
      v2Fk = DbForeignKey (MkForeignKeyObj (foreignKeyIdent childIdent (ident "ChildOfItem")) childQ itemQ
        (PlainRef (MkNonEmpty (slugCol, slugCol) []) Refl NoAction))
      v2Idx = DbIndex (MkIndexObj idxNewNm itemQ (BtreeIndex NonUniqueIndex (MkNonEmpty (KeyColumn slugCol DefaultOpClass SortAsc) []) [] Refl) AllRows)
      v2Grant = DbGrant ReadRole (GrantSelect itemQ slugCol workerReadRef)
      v2Objs = baseEnv ++ [v2Item, v2Child, v2Fk, v2Idx, v2Grant]
      swapItem = DbTable (MkTableObj itemQ Logged
        (MkNonEmpty (colOf itemIdent idIdent (TyBuiltin TInt4))
          [ colOf itemIdent codeIdent (TyBuiltin TText)
          , colOf itemIdent colB (TyBuiltin TInt4)
          , colOf itemIdent colA (TyBuiltin TInt4) ])
        (pkOf1 itemIdent idIdent)
        [ uniqOf1 itemIdent (ident "ByCode") codeIdent
        , ColumnCheck (columnCheckIdent itemIdent codeIdent bytesTag) codeCol FromAttributeType (ByteBoundCheck 64) ]
        Written FullPages)
      swapObjs = baseEnv ++ [swapItem, v1Child, v1Fk, v1Idx, v1Grant] in
  case draft pg Fresh (freshTarget cat rp "cr-v1" v1Objs) noAuthorization of
    Done (Drafted _ _ s1) =>
      let rUnused = draft pg (Installed s1) (windowTarget cat rp "cr-v1" [] [] v1Objs)
                      (renameAuth NoRetirement [("TblAlt.Item.code", "TblAlt.Item.missing")])
          rNoRetire = draft pg (Installed s1) (windowTarget cat rp "cr-v2" [contractOf "cr-v1"] (map (.key) (snapshotObjects s1)) v2Objs)
                        (renameAuth NoRetirement
                          [ ("TblAlt.Item.code", "TblAlt.Item.slug")
                          , ("TblAlt.Item.colA", "TblAlt.Item.colB")
                          , ("TblAlt.Item.colB", "TblAlt.Item.colC")
                          , ("TblAlt.Child.code", "TblAlt.Child.slug") ])
          rOk = draft pg (Installed s1) (windowTarget cat rp "cr-v2" [] [] v2Objs)
                  (renameAuth (RetiresPredecessor 0)
                    [ ("TblAlt.Item.code", "TblAlt.Item.slug")
                    , ("TblAlt.Item.colA", "TblAlt.Item.colB")
                    , ("TblAlt.Item.colB", "TblAlt.Item.colC")
                    , ("TblAlt.Child.code", "TblAlt.Child.slug") ])
          rSwap = draft pg (Installed s1) (windowTarget cat rp "cr-swap" [] [] swapObjs)
                    (renameAuth NoRetirement
                      [ ("TblAlt.Item.colA", "TblAlt.Item.colB")
                      , ("TblAlt.Item.colB", "TblAlt.Item.colA") ])
          chainOrderOk : String -> Bool
          chainOrderOk sql =
            let p1 = isInfixOf "RENAME COLUMN \"colB\" TO \"colC\"" sql
                p2 = isInfixOf "RENAME COLUMN \"colA\" TO \"colB\"" sql in
            p1 && p2 && (not (isInfixOf "RENAME COLUMN \"colA\" TO \"colB\";\n" (fst (breakOnStr "RENAME COLUMN \"colB\" TO \"colC\"" sql)))) in
      [ ("unused --rename refuses GZ1023", refusedCode "GZ1023" rUnused)
      , ("column rename on granted column without retirement refuses GZ1016", refusedCode "GZ1016" rNoRetire)
      , ("cyclic column swap refuses GZ0090", refusedCode "GZ0090" rSwap)
      , ("column rename + chain + ColumnCheck + FK + RenameIndex drafts cleanly, passes Verified & Sequenced",
          case rOk of
            Done dr@(Drafted plan _ s2) =>
              let sql = sqlOf dr
                  changes = concatMap changesOf (neToList plan)
                  seqOk = case sequenced {ev = Ev} (snapshotObjects s1) (snapshotObjects s2) changes of
                    EffectsInOrder _ => True
                    EffectsOutOfOrder _ => False in
              seqOk
                && isInfixOf "ALTER TABLE \"TblAlt\".\"Item\" RENAME COLUMN \"code\" TO \"slug\";" sql
                && isInfixOf "ALTER TABLE \"TblAlt\".\"Item\" RENAME CONSTRAINT \"code__not_null\" TO \"slug__not_null\";" sql
                && isInfixOf "ALTER TABLE \"TblAlt\".\"Item\" RENAME CONSTRAINT \"code__bytes__check\" TO \"slug__bytes__check\";" sql
                && isInfixOf "ALTER TABLE \"TblAlt\".\"Child\" RENAME COLUMN \"code\" TO \"slug\";" sql
                && isInfixOf "ALTER INDEX \"TblAlt\".\"Item__code__idx\" RENAME TO \"Item__slug__idx\";" sql
                && not (isInfixOf "DROP CONSTRAINT \"ChildOfItem\"" sql)
                && not (isInfixOf "CREATE INDEX CONCURRENTLY" sql)
                && chainOrderOk sql
            _ => False) ]
    _ => [("column rename v1 drafts cleanly", False)]
  where
    breakOnStr : String -> String -> (String, String)
    breakOnStr needle hay = go (unpack needle) [] (unpack hay)
      where
        go : List Char -> List Char -> List Char -> (String, String)
        go _ acc [] = (pack (reverse acc), "")
        go nd acc cs@(x :: xs) =
          if isPrefixOf nd cs then (pack (reverse acc), pack cs) else go nd (x :: acc) xs

-- Regression for Migrate.Draft.addColumnOnline:
--   1. Under `ServesBeside` (`VerdictBeside`), `ADD COLUMN ... NOT NULL DEFAULT <lit>` keeps `DEFAULT <lit>` (no
--      `DROP DEFAULT`), including for `g.accumulated(g.natural, ...)` (`int8` + `>= 0` `ColumnCheck`), so retained
--      prior-generation INSERTs omitting the new column succeed without 23502;
--   2. Under `RetiresCommitted` (`VerdictRetiring`) with `KeepsAlone`, `ADD COLUMN ... NOT NULL DEFAULT <lit>` still
--      emits `ALTER COLUMN ... DROP DEFAULT`.
runKeepDefaultChecks : (0 pg : Pg19Assumed) -> List (String, Bool)
runKeepDefaultChecks pg =
  let sch = MkSchemaName "TblAlt"
      namedAttr : String -> Attrs
      namedAttr s = case identName s of
        IsIdentName u => attrs [Authored u]
        NotIdentName _ => allAttrs
      updGrouped : (r : String) -> {auto 0 ok : followsNameRule (nameRule r) = True} -> String -> Access
      updGrouped r a =
        MkAccess (MkRelRef (MkQualName sch (userNameLit r))) (KeyUpd OneRow NonKeyColumns (namedAttr a) (namedAttr a))
          [MkGroupBinding (Declared (MkQualName sch (userNameLit "g"))) (MkGroupKey (MkNonEmpty SpellInt8 []) (KeyParam "k" :& KNil))]
          ProgramAccess
      pairWriter : (n : String) -> {auto 0 okN : followsNameRule (nameRule n) = True}
                -> (a : String) -> {auto 0 okA : followsNameRule (nameRule a) = True} -> String
                -> (b : String) -> {auto 0 okB : followsNameRule (nameRule b) = True} -> String -> ProgramFacts
      pairWriter n a x b y = MkProgramFacts (MkDeclPath DeclUpdateProgram (MkQualName sch (userNameLit n)))
        (WriteBody (MkNonEmpty (MkStratumBody [] (MkNonEmpty (MkStatement (MkNonEmpty (updGrouped a x) []))
                                                            [MkStatement (MkNonEmpty (updGrouped b y) [])])) []) [])
      bothCat = MkCatalogue [pairWriter "forward" "r1" "x" "r2" "x", pairWriter "backward" "r2" "x" "r1" "x"] []
      backwardCat = MkCatalogue [pairWriter "backward" "r2" "x" "r1" "x"] []
      adjIdent = ident "adjustmentCount"
      adjCol = spell (UserColumn adjIdent)
      natTag = ident "natural"
      adjCheck = ColumnCheck (columnCheckIdent itemIdent adjIdent natTag) adjCol FromAttributeType (PredCheck (EBinOp OpGte (EUnqualCol adjCol) (ELit (LitInt 0))))
      baseItem = MkTableObj itemTbl Logged
        (MkNonEmpty (colOf itemIdent idIdent (TyBuiltin TInt4)) [colOf itemIdent codeIdent (TyBuiltin TText)])
        (pkOf1 itemIdent idIdent) [] Written FullPages
      addedItem = MkTableObj itemTbl Logged
        (MkNonEmpty (colOf itemIdent idIdent (TyBuiltin TInt4))
                    [colOf itemIdent codeIdent (TyBuiltin TText), colOf itemIdent adjIdent (TyBuiltin TInt8)])
        (pkOf1 itemIdent idIdent) [adjCheck] Written FullPages
      v1Objs = baseEnv ++ [DbTable baseItem]
      v2Objs = baseEnv ++ [DbTable addedItem]
      fillZero : MigrationAuth
      fillZero = fillAuth "TblAlt.Item.adjustmentCount" (FillInteger 0)
      fillZeroRetire : MigrationAuth
      fillZeroRetire = { retires := RetiresPredecessor 0 } fillZero in
  case (planLocks bothCat, planLocks backwardCat) of
    (Done rpBoth, Done rpBack) =>
      case draft pg Fresh (freshTarget bothCat rpBoth "kd-v1" v1Objs) noAuthorization of
        Done (Drafted _ _ s1) =>
          let s1Keys = map (.key) (snapshotObjects s1)
              -- ServesBeside: same lock plan (`bothCat`), prior contract kept beside new contract
              rBeside = draftWithNext pg (Installed s1) (windowTarget bothCat rpBoth "kd-v2" [contractOf "kd-v1"] s1Keys v2Objs) fillZero
              -- RetiresCommitted: conflicting lock plan (`bothCat` -> `backwardCat`) with RetiresPredecessor 0
              rRetire = draftWithNext pg (Installed s1) (windowTarget backwardCat rpBack "kd-v2-retire" [] [] v2Objs) fillZeroRetire in
          [ ("ServesBeside ADD COLUMN natural/accumulated int8 keeps DEFAULT 0 (no DROP DEFAULT) and passes Sequenced",
              case rBeside of
                Done (MkPlaced adm d@(Drafted plan _ s2) _) =>
                  let sql = sqlOf d
                      isBeside = case verdictOf (Installed s1) adm of { VerdictBeside 0 => True; _ => False }
                      seqOk = case sequenced {ev = Ev} (snapshotObjects s1) (snapshotObjects s2) (concatMap changesOf (neToList plan)) of
                        EffectsInOrder _ => True
                        EffectsOutOfOrder _ => False in
                  isBeside && seqOk
                    && isInfixOf "ADD COLUMN \"adjustmentCount\" int8 CONSTRAINT \"adjustmentCount__not_null\" NOT NULL DEFAULT 0;" sql
                    && not (isInfixOf "DROP DEFAULT" sql)
                    && isInfixOf "ADD CONSTRAINT \"adjustmentCount__natural__check\" CHECK" sql
                    && isInfixOf "VALIDATE CONSTRAINT \"adjustmentCount__natural__check\";" sql
                _ => False)
          , ("RetiresCommitted ADD COLUMN with --fill still emits ALTER COLUMN DROP DEFAULT",
              case rRetire of
                Done (MkPlaced adm d@(Drafted plan _ s2) _) =>
                  let sql = sqlOf d
                      isRetiring = case verdictOf (Installed s1) adm of { VerdictRetiring 0 _ => True; _ => False }
                      seqOk = case sequenced {ev = Ev} (snapshotObjects s1) (snapshotObjects s2) (concatMap changesOf (neToList plan)) of
                        EffectsInOrder _ => True
                        EffectsOutOfOrder _ => False in
                  isRetiring && seqOk
                    && isInfixOf "ADD COLUMN \"adjustmentCount\" int8 CONSTRAINT \"adjustmentCount__not_null\" NOT NULL DEFAULT 0;" sql
                    && isInfixOf "ALTER TABLE \"TblAlt\".\"Item\" ALTER COLUMN \"adjustmentCount\" DROP DEFAULT;" sql
                _ => False) ]
        _ => [("keepDefault v1 drafts cleanly", False)]
    _ => [("keepDefault catalogues plan locks", False)]

runSuite : (0 pg : Pg19Assumed) -> List (String, Bool)
runSuite pg =
  case planLocks emptyCat of
    Done rp =>
      let
        -- 1. Populated table CHECK add/replace/drop + UNIQUE add/drop + --fill + --drop
        itemV1 = MkTableObj itemTbl Logged
          (MkNonEmpty (colOf itemIdent idIdent (TyBuiltin TInt4))
                      [ colOf itemIdent codeIdent (TyBuiltin TText)
                      , colOf itemIdent priceIdent (TyBuiltin TInt4)
                      , colOf itemIdent oldColIdent (TyBuiltin TText) ])
          (pkOf1 itemIdent idIdent)
          [uniqOf1 itemIdent (ident "ItemCode") codeIdent]
          Written FullPages
        wV1 = DbWriteFunction (mkWriteFn "tbl-v1" (Just (itemTbl, oldCol)))
        v1Objs = baseEnv ++ [DbTable itemV1, wV1]

        -- v2: add supplied column `tag: text`, add CHECK `PriceMin >= 1`, drop UNIQUE `ItemCode`, add UNIQUE `(code, tag)`
        itemV2 = MkTableObj itemTbl Logged
          (MkNonEmpty (colOf itemIdent idIdent (TyBuiltin TInt4))
                      [ colOf itemIdent codeIdent (TyBuiltin TText)
                      , colOf itemIdent priceIdent (TyBuiltin TInt4)
                      , colOf itemIdent oldColIdent (TyBuiltin TText)
                      , colOf itemIdent tagIdent (TyBuiltin TText) ])
          (pkOf1 itemIdent idIdent)
          [ uniqOf2 itemIdent (ident "ItemCodeTag") codeIdent tagIdent
          , priceCheck 1 ]
          Written FullPages
        wV2 = DbWriteFunction (mkWriteFn "tbl-v2" Nothing)
        v2Objs = baseEnv ++ [DbTable itemV2, wV2]

        -- v2b: replace CHECK `PriceMin >= 1` with `PriceMin >= 10`
        itemV2b = { constraints := [uniqOf2 itemIdent (ident "ItemCodeTag") codeIdent tagIdent, priceCheck 10] } itemV2
        v2bObjs = baseEnv ++ [DbTable itemV2b, wV2]

        -- v2c: drop CHECK `PriceMin`
        itemV2c = { constraints := [uniqOf2 itemIdent (ident "ItemCodeTag") codeIdent tagIdent] } itemV2
        v2cObjs = baseEnv ++ [DbTable itemV2c, wV2]

        -- v3: drop `obsolete` column
        itemV3 = MkTableObj itemTbl Logged
          (MkNonEmpty (colOf itemIdent idIdent (TyBuiltin TInt4))
                      [ colOf itemIdent codeIdent (TyBuiltin TText)
                      , colOf itemIdent priceIdent (TyBuiltin TInt4)
                      , colOf itemIdent tagIdent (TyBuiltin TText) ])
          (pkOf1 itemIdent idIdent)
          [uniqOf2 itemIdent (ident "ItemCodeTag") codeIdent tagIdent]
          Written FullPages
        v3Objs = baseEnv ++ [DbTable itemV3, wV2]

        onlineChecks = case draft pg Fresh (freshTarget emptyCat rp "v1" v1Objs) noAuthorization of
          Done (Drafted _ _ s1) =>
            let s1Keys = map (.key) (snapshotObjects s1)
                tV2 = windowTarget emptyCat rp "v2" [contractOf "v1"] s1Keys v2Objs
                rNoFill = draft pg (Installed s1) tV2 noAuthorization
                rBadFill = draft pg (Installed s1) tV2 (fillAuth "TblAlt.Item.tag" (FillBoolean True))
                rUnusedFill = draft pg (Installed s1) (windowTarget emptyCat rp "v1" [] [] v1Objs) (fillAuth "TblAlt.Item.tag" (FillText "x"))
                rOkV2 = draft pg (Installed s1) tV2 (fillAuth "TblAlt.Item.tag" (FillText "init")) in
            [ ("add supplied column without --fill refuses GZ1002", refusedCode "GZ1002" rNoFill)
            , ("add supplied column with wrong-type --fill refuses GZ1005", refusedCode "GZ1005" rBadFill)
            , ("unused --fill refuses GZ1004", refusedCode "GZ1004" rUnusedFill)
            , ("online alter under ServesBeside drafts ADD COLUMN (keeping DEFAULT) + DROP UNIQUE + CHECK NOT VALID + CONCURRENT UNIQUE + USING INDEX + VALIDATE",
                case rOkV2 of
                  Done d2@(Drafted _ _ _) =>
                    let sql = sqlOf d2 in
                    isInfixOf "ADD COLUMN \"tag\" text CONSTRAINT \"tag__not_null\" NOT NULL DEFAULT E'init'" sql
                      && not (isInfixOf "DROP DEFAULT" sql)
                      && isInfixOf "DROP CONSTRAINT \"Item__ItemCode__key\"" sql
                      && isInfixOf "ADD CONSTRAINT \"PriceMin\" CHECK" sql
                      && isInfixOf "NOT VALID" sql
                      && isInfixOf "-- grizzle: no-transaction\nCREATE UNIQUE INDEX CONCURRENTLY \"Item__ItemCodeTag__key\"" sql
                      && isInfixOf "ADD CONSTRAINT \"Item__ItemCodeTag__key\" UNIQUE USING INDEX \"Item__ItemCodeTag__key\"" sql
                      && isInfixOf "VALIDATE CONSTRAINT \"PriceMin\"" sql
                  _ => False) ]
            ++ (case rOkV2 of
                  Done (Drafted _ _ s2) =>
                    let s2Keys = map (.key) (snapshotObjects s2)
                        rReplCheck = draft pg (Installed s2) (windowTarget emptyCat rp "v2b" [contractOf "v1", contractOf "v2"] s2Keys v2bObjs) noAuthorization
                        rDropCheck = draft pg (Installed s2) (windowTarget emptyCat rp "v2c" [contractOf "v1", contractOf "v2"] s2Keys v2cObjs) noAuthorization
                        rNoDropCol = draft pg (Installed s2) (windowTarget emptyCat rp "v3" [contractOf "v1", contractOf "v2"] s2Keys v3Objs) noAuthorization
                        rOpenDropCol = draft pg (Installed s2) (windowTarget emptyCat rp "v3" [contractOf "v1", contractOf "v2"] s2Keys v3Objs) (dropAuth False "TblAlt.Item.obsolete")
                        rContractDropCol = draft pg (Installed s2) (windowTarget emptyCat rp "v3" [] [] v3Objs) (dropAuth True "TblAlt.Item.obsolete") in
                    [ ("replacing table CHECK drafts DROP CONSTRAINT + ADD NOT VALID + VALIDATE",
                        case rReplCheck of
                          Done dr@(Drafted _ _ _) =>
                            let sql = sqlOf dr in
                            isInfixOf "DROP CONSTRAINT \"PriceMin\"" sql
                              && isInfixOf "ADD CONSTRAINT \"PriceMin\" CHECK" sql
                              && isInfixOf "VALIDATE CONSTRAINT \"PriceMin\"" sql
                          _ => False)
                    , ("dropping table CHECK drafts DROP CONSTRAINT in place",
                        case rDropCheck of
                          Done dd@(Drafted _ _ _) => isInfixOf "DROP CONSTRAINT \"PriceMin\"" (sqlOf dd)
                          _ => False)
                    , ("dropping column without --drop refuses GZ1001", refusedCode "GZ1001" rNoDropCol)
                    , ("dropping column referenced by retained open-window writeFunction refuses GZ0090", refusedCode "GZ0090" rOpenDropCol)
                    , ("--contract --drop drops obsolete column after closing window",
                        case rContractDropCol of
                          Done dc@(Drafted _ _ _) => isInfixOf "ALTER TABLE \"TblAlt\".\"Item\" DROP COLUMN \"obsolete\"" (sqlOf dc)
                          _ => False) ]
                  _ => [("v2 drafted for follow-up checks", False)])
          _ => [("v1 fresh draft succeeded", False)]

        -- 2. Domain check alter (0 holders + FilledBy holder)
        domV1Objs = baseEnv ++ [DbDomain (freeDomain 5), DbDomain (kindDomain 2), DbTable (seedTable 1)]
        domV2Objs = baseEnv ++ [DbDomain (freeDomain 10), DbDomain (kindDomain 4), DbTable (seedTable 3)]
        domainAlterChecks = case draft pg Fresh (freshTarget emptyCat rp "dom-v1" domV1Objs) noAuthorization of
          Done (Drafted _ _ sd1) =>
            case draft pg (Installed sd1) (windowTarget emptyCat rp "dom-v2" [] [] domV2Objs) contracting of
              Done dd2@(Drafted _ _ _) =>
                let sql = sqlOf dd2 in
                [ ("unreferenced domain check alter emits ALTER DOMAIN DROP + ADD NOT VALID + VALIDATE",
                    isInfixOf "ALTER DOMAIN \"TblAlt\".\"FreeDom\" DROP CONSTRAINT" sql
                      && isInfixOf "ALTER DOMAIN \"TblAlt\".\"FreeDom\" ADD CONSTRAINT" sql
                      && isInfixOf "ALTER DOMAIN \"TblAlt\".\"FreeDom\" VALIDATE CONSTRAINT" sql)
                , ("domain held by FilledBy table clears, validates with GZ010 empty guard, and refills",
                    isInfixOf "DELETE FROM \"TblAlt\".\"Seed\"" sql
                      && isInfixOf "LOCK TABLE \"TblAlt\".\"Seed\" IN ACCESS EXCLUSIVE MODE" sql
                      && isInfixOf "GZ010" sql
                      && isInfixOf "ALTER DOMAIN \"TblAlt\".\"KindDom\" VALIDATE CONSTRAINT" sql
                      && isInfixOf "INSERT INTO \"TblAlt\".\"Seed\"" sql) ]
              _ => [("domain + FilledBy alter drafts cleanly", False)]
          _ => [("domain v1 drafts cleanly", False)]
        domainChecks = domainAlterChecks ++ runEnumNarrowChecks pg emptyCat rp

        -- 3. Guarded empty-table --reshape + FK re-binding + rebuilt reader view & leaf SRF
        parentV1 = MkTableObj itemTbl Logged
          (MkNonEmpty (colOf itemIdent idIdent (TyBuiltin TInt4))
                      [colOf itemIdent codeIdent (TyBuiltin TText)])
          (pkOf1 itemIdent idIdent)
          [uniqOf1 itemIdent (ident "ByCode") codeIdent]
          Written FullPages
        childTblObj = MkTableObj childTbl Logged
          (MkNonEmpty (colOf childIdent idIdent (TyBuiltin TInt4))
                      [colOf childIdent codeIdent (TyBuiltin TText)])
          (pkOf1 childIdent idIdent)
          [] Written FullPages
        fkToCode = DbForeignKey (MkForeignKeyObj
          (foreignKeyIdent childIdent (ident "ChildOfItem"))
          childTbl itemTbl
          (PlainRef (MkNonEmpty (codeCol, codeCol) []) Refl NoAction))
        readViewV1 = DbView (MkViewObj
          (spellIn (ReaderSchema rt) (UserRelation itemIdent))
          ReaderBarrierView Barriered (ReaderOwns readerOwnerRef [])
          (selectColFrom itemTbl idCol) absurd)
        reshapeEnv = baseEnv ++ [DbSchema readerSchema, DbRole readerOwnerRoleObj, DbRole psqlLoginObj]
        rV1Objs = reshapeEnv ++ [DbTable parentV1, DbTable childTblObj, fkToCode, readViewV1, srfFn (TyBuiltin TInt4), DbWriteFunction (mkWriteFn "r-v1" (Just (itemTbl, idCol)))]

        -- v2: retype Item.id int4 -> int8, swap PK to (code) dropping UNIQUE ByCode (FK ChildOfItem stays unchanged!),
        --     and update reader view + bp__Item RETURNS TABLE(id int8)
        parentV2 = MkTableObj itemTbl Logged
          (MkNonEmpty (colOf itemIdent idIdent (TyBuiltin TInt8))
                      [colOf itemIdent codeIdent (TyBuiltin TText)])
          (pkOf1 itemIdent codeIdent)
          [] Written FullPages
        readViewV2 = DbView (MkViewObj
          (spellIn (ReaderSchema rt) (UserRelation itemIdent))
          ReaderBarrierView Barriered (ReaderOwns readerOwnerRef [])
          (selectColFrom itemTbl codeCol) absurd)
        rV2Objs = reshapeEnv ++ [DbTable parentV2, DbTable childTblObj, fkToCode, readViewV2, srfFn (TyBuiltin TInt8)]

        reshapeChecks = case draft pg Fresh (freshTarget emptyCat rp "r-v1" rV1Objs) noAuthorization of
          Done (Drafted _ _ sr1) =>
            let sr1Keys = map (.key) (snapshotObjects sr1)
                rNoAuth = draft pg (Installed sr1) (windowTarget emptyCat rp "r-v2" [] [] rV2Objs) contracting
                rUnused = draft pg (Installed sr1) (windowTarget emptyCat rp "r-v1" [] [] rV1Objs) (reshapeAuth True "TblAlt.Item")
                rOpen = draft pg (Installed sr1) (windowTarget emptyCat rp "r-v2" [contractOf "r-v1"] sr1Keys rV2Objs) (reshapeAuth False "TblAlt.Item")
                rOk = draft pg (Installed sr1) (windowTarget emptyCat rp "r-v2" [] [] rV2Objs) (reshapeAuth True "TblAlt.Item") in
            [ ("PK/type change without --reshape refuses GZ1007", refusedCode "GZ1007" rNoAuth)
            , ("unused --reshape refuses GZ1022", refusedCode "GZ1022" rUnused)
            , ("--reshape while retained open-window writeFunction depends on table refuses GZ0090", refusedCode "GZ0090" rOpen)
            , ("authorized --reshape emits GZ010 guard, ALTER COLUMN TYPE, PK swap, FK re-bind, and view/SRF drop+recreate",
                case rOk of
                  Done dr@(Drafted _ _ _) =>
                    let sql = sqlOf dr in
                    isInfixOf "LOCK TABLE \"TblAlt\".\"Item\" IN ACCESS EXCLUSIVE MODE" sql
                      && isInfixOf "GZ010" sql
                      && isInfixOf "ALTER COLUMN \"id\" TYPE int8 USING NULL::int8" sql
                      && isInfixOf "DROP CONSTRAINT \"Item__ByCode__key\"" sql
                      && isInfixOf "ADD CONSTRAINT \"Item__pkey\" PRIMARY KEY (\"code\")" sql
                      && isInfixOf "DROP CONSTRAINT \"ChildOfItem\"" sql
                      && isInfixOf "ADD CONSTRAINT \"ChildOfItem\" FOREIGN KEY (\"code\") REFERENCES \"TblAlt\".\"Item\" (\"code\") NOT VALID" sql
                      && isInfixOf "VALIDATE CONSTRAINT \"ChildOfItem\"" sql
                      && isInfixOf "DROP VIEW \"__grizzle__TblAlt__read\".\"Item\"" sql
                      && isInfixOf "DROP FUNCTION \"__grizzle__TblAlt__read\".\"bp__Item\"()" sql
                  _ => False) ]
          _ => [("reshape v1 drafts cleanly", False)]

        -- 5. Authorization decode conflicts for reshapes
        authChecks =
          let dropAndReshape = JObject
                [ ("renames", JArray []), ("drops", JArray [JString "TblAlt.Item"])
                , ("fills", JArray []), ("reshapes", JArray [JString "TblAlt.Item"]) ]
              renameAndReshape = JObject
                [ ("renames", JArray [JObject [("from", JString "TblAlt.Item"), ("to", JString "TblAlt.Item2")]])
                , ("drops", JArray []), ("fills", JArray []), ("reshapes", JArray [JString "TblAlt.Item"]) ]
              attrReshape = JObject
                [ ("renames", JArray []), ("drops", JArray [])
                , ("fills", JArray []), ("reshapes", JArray [JString "TblAlt.Item.id"]) ] in
          [ ("--drop and --reshape on same table refuses GZ1010", refusedCode "GZ1010" (decodeAuthorization dropAndReshape))
          , ("--rename and --reshape on same table refuses GZ1010", refusedCode "GZ1010" (decodeAuthorization renameAndReshape))
          , ("--reshape naming a column refuses GZ1012", refusedCode "GZ1012" (decodeAuthorization attrReshape)) ] in
      onlineChecks ++ domainChecks ++ reshapeChecks ++ runRefillSourceChecks pg emptyCat rp ++ authChecks ++ runDomainColumnChecks pg emptyCat rp
        ++ runEnumNarrowHeldLockChecks pg emptyCat rp ++ runEnumNarrowIndexDropChecks pg emptyCat rp
        ++ runEnumNarrowInCompositeChecks pg emptyCat rp ++ runColumnRenameChecks pg emptyCat rp
        ++ runKeepDefaultChecks pg
    _ => [("empty catalogue plans locks", False)]

-- Synthetic ~6,000-object reshape scale & O(N log N) budget test.
mkIdentMaybe : String -> Maybe IdentName
mkIdentMaybe s = case identName s of
  IsIdentName u => Just u
  NotIdentName _ => Nothing

extraColIdents : List IdentName
extraColIdents =
  [ ident "c0", ident "c1", ident "c2", ident "c3", ident "c4", ident "c5", ident "c6", ident "c7" ]

scaleTableBundle : (idx : Nat) -> (reshaped : Bool) -> (onlineAltered : Bool) -> List (DbObject Ev)
scaleTableBundle idx reshaped onlineAltered =
  case mkIdentMaybe ("Tbl" ++ show idx) of
    Nothing => []
    Just rel =>
      let q = spellIn (UserSchema rt) (UserRelation rel)
          idTy = if reshaped then TyBuiltin TInt8 else TyBuiltin TInt4
          cols = MkNonEmpty (colOf rel idIdent idTy)
                   (colOf rel codeIdent (TyBuiltin TText)
                    :: map (\c => colOf rel c (TyBuiltin TInt4)) extraColIdents)
          pk = if reshaped then pkOf1 rel codeIdent else pkOf1 rel idIdent
          cons = (if reshaped then [] else [uniqOf1 rel (ident "ByCode") codeIdent])
                   ++ (if onlineAltered
                         then [ RowCheck (tupleCheckIdent rel (ident "PosC0")) (EBinOp OpGte (EUnqualCol (spell (UserColumn (ident "c0")))) (ELit (LitInt 0)))
                              , uniqOf2 rel (ident "CodeC0") codeIdent (ident "c0") ]
                         else [])
          tbl = DbTable (MkTableObj q Logged cols pk cons Written FullPages)
          rls = DbRlsEnable q
          pol = DbRlsPolicy (MkRlsPolicyObj (spell (TableConstraint rel (PolicyOf workerIdent (ident "sel")))) q ForSelect ReadRole ReadsAsRead workerReadRef (SelectUsing (ELit (LitBool True))))
          allColSqls = idCol :: codeCol :: map (\c => spell (UserColumn c)) extraColIdents
          selGrants = map (\c => DbGrant ReadRole (GrantSelect q c workerReadRef)) allColSqls
          insGrants = map (\c => DbGrant WriterRole (GrantInsert WriterWrites q c workerWriterRef)) allColSqls in
      tbl :: rls :: pol :: (selGrants ++ insGrants)

scaleFk : Nat -> List (DbObject Ev)
scaleFk idx =
  case (mkIdentMaybe ("Tbl" ++ show (idx + 30)), mkIdentMaybe ("Tbl" ++ show idx), mkIdentMaybe ("Fk" ++ show idx)) of
    (Just childRel, Just parentRel, Just fkName) =>
      let cq = spellIn (UserSchema rt) (UserRelation childRel)
          pq = spellIn (UserSchema rt) (UserRelation parentRel) in
      [DbForeignKey (MkForeignKeyObj (foreignKeyIdent childRel fkName) cq pq (PlainRef (MkNonEmpty (codeCol, codeCol) []) Refl NoAction))]
    _ => []

scaleDom : Nat -> Integer -> List (DbObject Ev)
scaleDom idx hi =
  case mkIdentMaybe ("Dom" ++ show idx) of
    Nothing => []
    Just d =>
      let dq = spellIn (UserSchema rt) (UserRelation d) in
      [DbDomain (MkDomainObj dq (TyBuiltin TInt4)
        [MkNamedCheck (domainCheckIdent d (ident "bound")) (PredCheck (EBinOp OpLte EDomainValue (ELit (LitInt hi))))])]

scaleReaderPair : Nat -> Bool -> List (DbObject Ev)
scaleReaderPair idx v2 =
  case mkIdentMaybe ("Tbl" ++ show idx) of
    Nothing => []
    Just rel =>
      let tq = spellIn (UserSchema rt) (UserRelation rel)
          v = DbView (MkViewObj (spellIn (ReaderSchema rt) (UserRelation rel))
                ReaderBarrierView Barriered (ReaderOwns readerOwnerRef [])
                (selectColFrom tq (if v2 then codeCol else idCol)) absurd)
          fnQ = spellIn (ReaderSchema rt) (ReaderEntry (ident "bp") rel)
          ty = if v2 then TyBuiltin TInt8 else TyBuiltin TInt4
          fn = DbFunction (mintReader fnQ [] (ResultTable (MkNonEmpty (MkCompositeField idCol ty) []))
                Refl readerOwnerRef (selectColFrom tq idCol) (MkNonEmpty psqlLoginRoleRef []) AdviceOff) in
      [v, fn]

scaleAuthEntries : MigrationAuth
scaleAuthEntries =
  let drops = mapMaybe (\i => case parseTarget ("TblAlt.Tbl" ++ show i) of
        Found t => Just (MkDropEntry [AtKey "drops", AtIndex i] t)
        Missing => Nothing) [280..289]
      reshapes = mapMaybe (\i => case parseTarget ("TblAlt.Tbl" ++ show i) of
        Found (MkTarget (RelTarget r)) => Just (MkReshapeEntry [AtKey "reshapes", AtIndex i] r)
        _ => Nothing) [the Nat 0] in
  MkMigrationAuth [] drops [] reshapes NoRetirement [] True

nanosOf : Clock Monotonic -> Integer
nanosOf c = seconds c * 1000000000 + nanoseconds c

-- Hard ceiling (milliseconds) for drafting + verifying + sequencing a ~6,000-object reshape + online-alter migration.
scaleBudgetMs : Integer
scaleBudgetMs = 10000

runScaleBudget : (0 pg : Pg19Assumed) -> IO (String, Bool)
runScaleBudget pg =
  case planLocks emptyCat of
    Done rp => do
      let env = baseEnv ++ [DbSchema readerSchema, DbRole readerOwnerRoleObj, DbRole psqlLoginObj]
          v1Tables = concatMap (\i => scaleTableBundle i False False) [0..289]
          v1Fks = concatMap scaleFk [0..29]
          v1Doms = concatMap (\i => scaleDom i 10) [0..29]
          v1Readers = concatMap (\i => scaleReaderPair i False) [0..9]
          v1Objs = env ++ v1Doms ++ v1Tables ++ v1Fks ++ v1Readers
          v2Tables = scaleTableBundle 0 True False
                       ++ concatMap (\i => scaleTableBundle i False False) [1..59]
                       ++ concatMap (\i => scaleTableBundle i False True) [60..99]
                       ++ concatMap (\i => scaleTableBundle i False False) [100..279]
                       ++ concatMap (\i => scaleTableBundle i False False) [300..329]
          v2Doms = concatMap (\i => scaleDom i 20) [0..9] ++ concatMap (\i => scaleDom i 10) [10..29]
          v2Readers = scaleReaderPair 0 True ++ concatMap (\i => scaleReaderPair i False) [1..9]
          v2Objs = env ++ v2Doms ++ v2Tables ++ v1Fks ++ v2Readers
      case draft pg Fresh (freshTarget emptyCat rp "scale-v1" v1Objs) noAuthorization of
        Done (Drafted _ _ s1) => do
          let objCount = length v2Objs
              tV2 = windowTarget emptyCat rp "scale-v2" [] [] v2Objs
          t0 <- clockTime Monotonic
          let drafted = draft pg (Installed s1) tV2 scaleAuthEntries
          let sequencedOk = case drafted of
                Done (Drafted plan _ s2) =>
                  let changes = concatMap changesOf (neToList plan) in
                  case sequenced {ev = Ev} (snapshotObjects s1) (snapshotObjects s2) changes of
                    EffectsInOrder _ => Right (length changes)
                    EffectsOutOfOrder _ => Left "sequenced failed"
                Refused rs => Left ("refused: " ++ concatMap (\r => codeText (refusalCodeNumber r.kind) ++ " ") (neToList rs))
                Internal _ => Left "internal error"
                Done _ => Left "unexpected unchanged/restamped"
          t1 <- clockTime Monotonic
          let dtMs = (nanosOf t1 - nanosOf t0) `div` 1000000
          case sequencedOk of
            Right nChanges => do
              let label = "6,000-object reshape budget (" ++ show objCount ++ " objs, " ++ show nChanges ++ " changes, " ++ show dtMs ++ " ms < " ++ show scaleBudgetMs ++ " ms)"
              pure (label, objCount >= 6000 && dtMs < scaleBudgetMs)
            Left err => pure ("6,000-object reshape budget failed: " ++ err, False)
        _ => pure ("6,000-object scale v1 drafts cleanly", False)
    _ => pure ("6,000-object scale catalogue locks", False)

main : IO ()
main = do
  pg <- assumePg19
  let results = runSuite pg
  scaleResult <- runScaleBudget pg
  let allResults = results ++ [scaleResult]
      failed = filter (not . snd) allResults
  traverse_ (\(label, ok) => putStrLn ((if ok then "PASS: " else "FAIL: ") ++ label)) allResults
  case failed of
    [] => putStrLn ("TableAlterTest: " ++ show (length allResults) ++ "/" ++ show (length allResults) ++ " PASS")
    _ => do
      putStrLn ("TableAlterTest: " ++ show (length failed) ++ " FAILED")
      exitFailure
