||| Regression tests for separating traffic-stopping catalog DDL on existing relations (`CREATE POLICY`,
||| `ENABLE ROW LEVEL SECURITY`, `DropConstraint`, `DropPolicy`, `ReplaceView`, etc.) from row-touching statements
||| (`CheckLaw`, `FilledBy` scanning existing tables, `CallProgram`) across `-- grizzle: new-transaction` boundaries
||| in `Grizzle.Migrate.Draft`:
|||
||| 1. `CreatePolicy` + `EnableRowSecurity` on existing tables alongside early `CheckLaw` over existing tables drafts
|||    2 verified transactions (`CheckLaw` in TX 1, `ENABLE ROW LEVEL SECURITY` + `CREATE POLICY` in TX 2), proves
|||    `Migrate.Verified` and `Migrate.Sequencing.sequenced`;
||| 2. `CreatePolicy` on existing table alongside late non-vacuous `CheckLaw` joining a new `Written` table and an
|||    existing table drafts 2 verified transactions (`CREATE TABLE` + `CheckLaw` in TX 1, `CREATE POLICY` in TX 2);
||| 3. `CreatePolicy` on existing table alongside a new `FilledBy` table scanning an existing table drafts 2 verified
|||    transactions (`CREATE TABLE` + `INSERT INTO ... SELECT` in TX 1, `CREATE POLICY` in TX 2);
||| 4. `DropConstraint` (table `CHECK` removed in place) alongside early `CheckLaw` over existing table drafts 2
|||    verified transactions (`CheckLaw` in TX 1, `DROP CONSTRAINT` in TX 2);
||| 5. `DropPolicy` (in `tailDrops`) alongside early `CheckLaw` over existing table drafts 2 verified transactions
|||    (`CheckLaw` in TX 1, `DROP POLICY` in TX 2);
||| 6. `CallProgram` (data step) alongside `CreatePolicy` on existing table + `CheckLaw` drafts 2 verified transactions
|||    with `CREATE POLICY` in catalog-only TX 1 BEFORE `CallProgram` + `CheckLaw` in TX 2 (so the writer's new policy
|||    is active before `CallProgram` executes and `CheckLaw` runs after `CallProgram` updates rows);
||| 7. `CallProgram` + `FilledBy` scanning existing table + `CreatePolicy` on existing table + `DropPolicy` in
|||    `preStepDrops` drafts 3 verified transactions (`FilledBy` -> `CREATE POLICY` + `DROP POLICY` -> `CallProgram` +
|||    `CheckLaw`), keeping `CallProgram` atomic in the final transaction so online resumability (`GZ0934`) holds;
||| 8. `ReplaceView` (`ConsumerBarrierView` updated in place) alongside a `CheckLaw` reading that replaced view runs
|||    `ReplaceView` in TX 1 BEFORE `CheckLaw` in TX 2 (`postAlterLaws`, never hoisted before the view updates);
||| 9. Direct `Migrate.Gate` soundness controls remain 100% unweakened: combining `CreatePolicy`, `EnableRowSecurity`,
|||    `DropConstraint`, or `DropPolicy` on an existing table with `CheckLaw` in ONE transaction is still refused
|||    `StopsTrafficWhileTouchingRows`.
module RlsCheckLawSplitTest

import Data.List
import Data.List1
import Data.String
import Data.Vect as V
import System
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.TypeSpelling
import Grizzle.PgAxiom
import Grizzle.Refusal
import Grizzle.Encoding.Sha256
import Grizzle.Name
import Grizzle.UserName
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Grizzle.Sql.Print
import Grizzle.Desc.Ast
import Grizzle.Desc.History
import Grizzle.Check.Codebook
import Grizzle.Check.Published
import Grizzle.Ddl.Role
import Grizzle.Ddl.Function
import Grizzle.Ddl.Object
import Grizzle.Ddl.Key
import Grizzle.Ddl.Codec
import Grizzle.Ddl.Law
import Grizzle.Ddl.Alter
import Grizzle.Ddl.Snapshot
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.Robust
import Grizzle.Migrate.Gate
import Grizzle.Migrate.Auth
import Grizzle.Migrate.Installation
import Grizzle.Migrate.Draft
import Grizzle.Migrate.Sequence
import Grizzle.Migrate.Sequencing

%default total

0 Ev : Evidence
Ev = NoBodies

ident : (s : String) -> {auto 0 ok : IsIdent (identName s)} -> IdentName
ident s with (identName s)
  ident s | IsIdentName u = u
  ident s | NotIdentName _ = void ok

rt : RootName
rt = ident "RlsSplit"

pubRt : RootName
pubRt = ident "PubSrc"

itemIdent : IdentName
itemIdent = ident "Item"

tagIdent : IdentName
tagIdent = ident "Tag"

linkIdent : IdentName
linkIdent = ident "NewLink"

summaryIdent : IdentName
summaryIdent = ident "ItemSummary"

idIdent : IdentName
idIdent = ident "id"

scoreIdent : IdentName
scoreIdent = ident "score"

writer1Ident : IdentName
writer1Ident = ident "writer1"

reviewerIdent : IdentName
reviewerIdent = ident "reviewer"

migratorIdent : IdentName
migratorIdent = ident "migrator"

mainSchema : SqlIdent
mainSchema = spell (UserSchema rt)

internalsSchema : SqlIdent
internalsSchema = spell (InternalsSchema rt)

importsSchema : SqlIdent
importsSchema = spell (ImportsSchema rt)

pubSchema : SqlIdent
pubSchema = spell (UserSchema pubRt)

itemTbl : QualIdent
itemTbl = spellIn (UserSchema rt) (UserRelation itemIdent)

tagTbl : QualIdent
tagTbl = spellIn (UserSchema rt) (UserRelation tagIdent)

linkTbl : QualIdent
linkTbl = spellIn (UserSchema rt) (UserRelation linkIdent)

summaryTbl : QualIdent
summaryTbl = spellIn (UserSchema rt) (UserRelation summaryIdent)

idCol : SqlIdent
idCol = spell (UserColumn idIdent)

scoreCol : SqlIdent
scoreCol = spell (UserColumn scoreIdent)

mkTable : IdentName -> QualIdent -> NonEmpty IdentName -> List TableConstraint -> TableFill -> TableObj
mkTable relIdent q cols cs fill =
  let mkCol = \c => StoredColumn (spell (UserColumn c)) (TyBuiltin TInt4) (spell (TableConstraint relIdent (NotNullOf c))) Supplied
      MkNonEmpty pkCol _ = cols in
  MkTableObj q Logged (neMap mkCol cols)
    (spell (Derived PrimaryKeyName (OnUser relIdent [])), PlainKey (MkNonEmpty (spell (UserColumn pkCol)) []) Refl)
    cs fill FullPages

copyIdSelect : QualIdent -> SelectStmt 0
copyIdSelect src =
  let alias = spell (Alias 0)
      item = SelectExpr (ECol alias idCol) (Labelled idCol) in
  MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (item ::: []) [FromTable (Named src) alias] NoWhere [] NoHaving))
    [] NoLimit NoOffset

itemTableObj : TableObj
itemTableObj = mkTable itemIdent itemTbl (MkNonEmpty idColIdent [scoreColIdent]) [] Written
  where
    idColIdent : IdentName
    idColIdent = idIdent
    scoreColIdent : IdentName
    scoreColIdent = scoreIdent

itemCheckName : SqlIdent
itemCheckName = spell (TableConstraint itemIdent (DeclaredConstraint (ident "ScoreNonNeg")))

itemTableWithCheckObj : TableObj
itemTableWithCheckObj =
  let ck = RowCheck itemCheckName (EBinOp OpGte (EUnqualCol scoreCol) (ELit (LitInt 0))) in
  mkTable itemIdent itemTbl (MkNonEmpty idIdent [scoreIdent]) [ck] Written

tagTableObj : TableObj
tagTableObj = mkTable tagIdent tagTbl (MkNonEmpty idIdent []) [] Written

linkTableObj : TableObj
linkTableObj = mkTable linkIdent linkTbl (MkNonEmpty idIdent []) [] Written

summaryFilledObj : TableObj
summaryFilledObj = mkTable summaryIdent summaryTbl (MkNonEmpty idIdent []) [] (FilledBy [itemTbl] (copyIdSelect itemTbl))

writer1Ref : RoleRef ReadRole
writer1Ref = principalRole (principalRead rt writer1Ident)

writer1RoleObj : RoleObj
writer1RoleObj = MkRoleObj (roleIdent writer1Ref) ReadRole ()

reviewerRef : RoleRef ReadRole
reviewerRef = principalRole (principalRead rt reviewerIdent)

reviewerRoleObj : RoleObj
reviewerRoleObj = MkRoleObj (roleIdent reviewerRef) ReadRole ()

migratorReadRef : RoleRef ReadRole
migratorReadRef = principalRole (principalRead rt migratorIdent)

migratorWriterRef : RoleRef WriterRole
migratorWriterRef = principalRole (principalWriter rt migratorIdent)

migratorReadRoleObj : RoleObj
migratorReadRoleObj = MkRoleObj (roleIdent migratorReadRef) ReadRole ()

migratorWriterRoleObj : RoleObj
migratorWriterRoleObj = MkRoleObj (roleIdent migratorWriterRef) WriterRole ()

policyName : IdentName -> IdentName -> IdentName -> SqlIdent
policyName tblIdent princIdent tag = spell (TableConstraint tblIdent (PolicyOf princIdent tag))

writer1ItemPolicy : DbObject Ev
writer1ItemPolicy =
  DbRlsPolicy (MkRlsPolicyObj (policyName itemIdent writer1Ident (ident "sel")) itemTbl ForSelect ReadRole ReadsAsRead writer1Ref (SelectUsing (ELit (LitBool True))))

reviewerItemPolicy : DbObject Ev
reviewerItemPolicy =
  DbRlsPolicy (MkRlsPolicyObj (policyName itemIdent reviewerIdent (ident "sel")) itemTbl ForSelect ReadRole ReadsAsRead reviewerRef (SelectUsing (ELit (LitBool True))))

reviewerTagPolicy : DbObject Ev
reviewerTagPolicy =
  DbRlsPolicy (MkRlsPolicyObj (policyName tagIdent reviewerIdent (ident "sel")) tagTbl ForSelect ReadRole ReadsAsRead reviewerRef (SelectUsing (ELit (LitBool True))))

migratorItemPolicy : DbObject Ev
migratorItemPolicy =
  DbRlsPolicy (MkRlsPolicyObj (policyName itemIdent migratorIdent (ident "ins")) itemTbl ForInsert WriterRole WriterCommand migratorWriterRef (InsertCheck (ELit (LitBool True))))

backfillPath : DeclPath
backfillPath = MkDeclPath DeclUpdateProgram (MkQualName (MkSchemaName "RlsSplit") (userNameLit "backfillItems"))

backfillFnObj : WriteFunctionObj Ev
backfillFnObj =
  let fnName = spellIn (InternalsSchema rt) (UserRelation (ident "backfillItems"))
      lock = MkLockStatement [] 0 noAdvice ()
      body = MkFnBody [] [] [] [] [] lock [] [] (ReturnsOut [])
      spec = MkFnSpec WriteFunction backfillPath fnName V.Nil Refl V.Nil body in
  mintWriteFunction spec migratorWriterRef migratorReadRef AdviceOff

backfillStep : DataStep
backfillStep = MkDataStep (MkName "backfillItems" Refl) migratorIdent (MkPgText "{}" Refl) []

backfillAuth : MigrationAuth
backfillAuth = MkMigrationAuth [] [] [] [] NoRetirement [backfillStep] False

backfillCat : Catalogue
backfillCat =
  let itemRelRef = MkRelRef (MkQualName (MkSchemaName "RlsSplit") (userNameLit "Item"))
      acc = MkAccess itemRelRef (Ins OneRow KeySlotOnly) [] ProgramAccess
      stmt = MkStatement (MkNonEmpty acc [])
      stratum = MkStratumBody [] (MkNonEmpty stmt []) in
  MkCatalogue [MkProgramFacts backfillPath (WriteBody (MkNonEmpty stratum []) [])] []

emptyDesc : SemanticDesc
emptyDesc =
  let layer = MkName "Test" Refl in
  oneLayer (MkSchema layer noNames [] [] [] [] [] [] [] [] [] [] [] [] [] [] [] [] [] [] [])

emptyCat : Catalogue
emptyCat = MkCatalogue [] []

contractOf : String -> InstallationContract
contractOf label =
  let login = catalogName (spell (Grizzle.Name.LoginRole rt (ident "app"))) in
  singleContract (MkMember login (sha256Utf8 label))

freshTarget : (cat : Catalogue) -> RobustPlan cat -> String -> List (DbObject Ev) -> Target Ev
freshTarget cat rp label objs =
  MkTarget rt emptyDesc emptyDesc AdviceOff (contractOf label) [] objs cat rp NothingCommitted emptyCodebook [] [] []

nextTarget : (cat : Catalogue) -> RobustPlan cat -> String -> List (DbObject Ev) -> List LawCheck -> Target Ev
nextTarget cat rp label objs ls =
  MkTarget rt emptyDesc emptyDesc AdviceOff (contractOf label) [] objs cat rp (CommittedPlan [] [] emptyMap) emptyCodebook ls [] []

mkLaw : IdentName -> IdentName -> List QualIdent -> QualIdent -> LawCheck
mkLaw tblIdent nm reads rhs =
  MkLawCheck (spell (TableConstraint tblIdent (DeclaredConstraint nm)))
    (DerivedSide itemTbl reads) (PhysicalSide rhs) (kw KFalseWord) (kw KFalseWord) Missing NeverVacuous

existingLaw : LawCheck
existingLaw = mkLaw itemIdent (ident "ItemTagLaw") [itemTbl, tagTbl] tagTbl

jointLaw : LawCheck
jointLaw = mkLaw linkIdent (ident "LinkItemLaw") [linkTbl, itemTbl] itemTbl

-- Consumer barrier view for ReplaceView + post-alter CheckLaw check.
srcViewA : QualIdent
srcViewA = spellIn (PublishedSchema pubRt) (Content SourceContent (sourceViewName pubRt (MkQualName (MkSchemaName "PubSrc") (userNameLit "items")) (sha256Utf8 "v1")))

srcViewB : QualIdent
srcViewB = spellIn (PublishedSchema pubRt) (Content SourceContent (sourceViewName pubRt (MkQualName (MkSchemaName "PubSrc") (userNameLit "items")) (sha256Utf8 "v2")))

barrierView : QualIdent
barrierView =
  let itemsPub = MkQualName (MkSchemaName "PubSrc") (userNameLit "items")
      idSpec = MkPublishedColumn (Authored idIdent) SpellInt4 (sha256Utf8 "id")
      read = ReadOf rt reviewerIdent (MkPublishedRef itemsPub [idSpec] (neSingleton (neSingleton 0))) in
  spellIn (ImportsSchema rt) (Content BarrierContent (readViewName pubRt read))

barrierViewObj : QualIdent -> DbObject Ev
barrierViewObj src =
  let imp = importRole rt in
  DbView (MkViewObj barrierView ConsumerBarrierView Barriered (ImporterOwns imp [GrantUsage (spell (PublishedSchema pubRt)) imp, GrantSelect src idCol imp]) (copyIdSelect src) absurd)

srcViewObj : QualIdent -> DbObject Ev
srcViewObj q =
  let pub = publisherRole pubRt in
  DbView (MkViewObj q SourceBarrierView Barriered (PublisherOwns pub [GrantUsage pubSchema pub, GrantSelect itemTbl idCol pub]) (copyIdSelect itemTbl) absurd)

barrierLaw : LawCheck
barrierLaw =
  MkLawCheck (spell (TableConstraint itemIdent (DeclaredConstraint (ident "BarrierMatchesItem"))))
    (DerivedSide itemTbl [barrierView, itemTbl]) (PhysicalSide itemTbl) (kw KFalseWord) (kw KFalseWord) Missing NeverVacuous

isSequenced : Snapshot -> Snapshot -> Draft {ev = Ev} (Installed prev) goal -> Bool
isSequenced sPrev sNext d = case sequenced {ev = Ev} (snapshotObjects sPrev) (snapshotObjects sNext) (draftChanges d) of
  EffectsInOrder _ => True
  EffectsOutOfOrder _ => False

-- Whether substring `a` appears strictly before substring `b` in `s`.
appearsBefore : String -> String -> String -> Bool
appearsBefore a b s = go (unpack a) (unpack b) (unpack s) False
  where
    startsWithCs : List Char -> List Char -> Bool
    startsWithCs [] _ = True
    startsWithCs _ [] = False
    startsWithCs (x :: xs) (y :: ys) = if x == y then startsWithCs xs ys else False

    go : List Char -> List Char -> List Char -> Bool -> Bool
    go _ _ [] _ = False
    go as bs cs@(_ :: rest) seenA =
      if seenA
        then startsWithCs bs cs || go as bs rest True
        else if startsWithCs as cs then go as bs rest True
        else go as bs rest False

hasStopsWhileTouching : List Unsafety -> Bool
hasStopsWhileTouching = any (\u => case u of { StopsTrafficWhileTouchingRows _ _ => True; _ => False })

checksWith : (0 pg : Pg19Assumed) -> (catE : Catalogue) -> RobustPlan catE -> (catB : Catalogue) -> RobustPlan catB -> List (String, Bool)
checksWith pg catE rpE catB rpB =
  let v1Objs : List (DbObject Ev)
      v1Objs =
        [ DbSchema mainSchema
        , DbSchema internalsSchema
        , DbRole writer1RoleObj
        , DbTable itemTableObj
        , DbTable tagTableObj
        , DbRlsEnable itemTbl
        , writer1ItemPolicy ]

      -- 1. CreatePolicy + EnableRowSecurity on two existing tables alongside early CheckLaw over existing tables:
      --    CheckLaw runs first, then each live table's ACCESS EXCLUSIVE RLS/policy work runs in its own transaction.
      case1 : (String, Bool)
      case1 =
        let ok = case draft pg Fresh (freshTarget catE rpE "v1" v1Objs) noAuthorization of
              Done (Drafted _ _ s1) =>
                let v2Objs = v1Objs ++ [DbRole reviewerRoleObj, DbRlsEnable tagTbl, reviewerItemPolicy, reviewerTagPolicy] in
                case draft pg (Installed s1) (nextTarget catE rpE "v2-rls-early" v2Objs [existingLaw]) noAuthorization of
                  Done d@(Drafted txs _ s2) =>
                    let sql = concatMap folderFileText (draftFiles d) in
                    length (neToList txs) >= 3
                      && isSequenced s1 s2 d
                      && isInfixOf "ItemTagLaw" sql
                      && isInfixOf "ENABLE ROW LEVEL SECURITY" sql
                      && isInfixOf "CREATE POLICY" sql
                      && appearsBefore "ItemTagLaw" "-- grizzle: new-transaction\n" sql
                      && appearsBefore "-- grizzle: new-transaction\n" "CREATE POLICY" sql
                  _ => False
              _ => False in
        ("1. CreatePolicy + EnableRowSecurity on two existing tables + early CheckLaw splits CheckLaw and each live table across transactions", ok)

      -- 2. CreatePolicy on existing table alongside late CheckLaw joining new Written table + existing table
      case2 : (String, Bool)
      case2 =
        let ok = case draft pg Fresh (freshTarget catE rpE "v1" v1Objs) noAuthorization of
              Done (Drafted _ _ s1) =>
                let v2Objs = v1Objs ++ [DbTable linkTableObj, DbRole reviewerRoleObj, reviewerItemPolicy] in
                case draft pg (Installed s1) (nextTarget catE rpE "v2-rls-joint" v2Objs [jointLaw]) noAuthorization of
                  Done d@(Drafted txs _ s2) =>
                    let sql = concatMap folderFileText (draftFiles d) in
                    length (neToList txs) == 2
                      && isSequenced s1 s2 d
                      && isInfixOf "CREATE TABLE \"RlsSplit\".\"NewLink\"" sql
                      && isInfixOf "LinkItemLaw" sql
                      && appearsBefore "LinkItemLaw" "-- grizzle: new-transaction\nCREATE POLICY" sql
                  _ => False
              _ => False in
        ("2. CreatePolicy on existing table + joint CheckLaw (new + existing) drafts verified 2-TX split", ok)

      -- 3. CreatePolicy on existing table alongside FilledBy table scanning existing table
      case3 : (String, Bool)
      case3 =
        let ok = case draft pg Fresh (freshTarget catE rpE "v1" v1Objs) noAuthorization of
              Done (Drafted _ _ s1) =>
                let v2Objs = v1Objs ++ [DbTable summaryFilledObj, DbRole reviewerRoleObj, reviewerItemPolicy] in
                case draft pg (Installed s1) (nextTarget catE rpE "v2-rls-filled" v2Objs []) noAuthorization of
                  Done d@(Drafted txs _ s2) =>
                    let sql = concatMap folderFileText (draftFiles d) in
                    length (neToList txs) == 2
                      && isSequenced s1 s2 d
                      && isInfixOf "INSERT INTO \"RlsSplit\".\"ItemSummary\"" sql
                      && appearsBefore "INSERT INTO \"RlsSplit\".\"ItemSummary\"" "-- grizzle: new-transaction\nCREATE POLICY" sql
                  _ => False
              _ => False in
        ("3. CreatePolicy on existing table + FilledBy scanning existing table drafts verified 2-TX split", ok)

      -- 4. DropConstraint (in-place table CHECK drop) alongside early CheckLaw over existing table
      case4 : (String, Bool)
      case4 =
        let v1CkObjs =
              [ DbSchema mainSchema
              , DbSchema internalsSchema
              , DbRole writer1RoleObj
              , DbTable itemTableWithCheckObj
              , DbTable tagTableObj
              , DbRlsEnable itemTbl
              , writer1ItemPolicy ]
            ok = case draft pg Fresh (freshTarget catE rpE "v1-ck" v1CkObjs) noAuthorization of
              Done (Drafted _ _ s1) =>
                case draft pg (Installed s1) (nextTarget catE rpE "v2-dropck" v1Objs [existingLaw]) noAuthorization of
                  Done d@(Drafted txs _ s2) =>
                    let sql = concatMap folderFileText (draftFiles d) in
                    length (neToList txs) == 2
                      && isSequenced s1 s2 d
                      && isInfixOf "ItemTagLaw" sql
                      && isInfixOf "-- grizzle: new-transaction\nALTER TABLE \"RlsSplit\".\"Item\" DROP CONSTRAINT \"ScoreNonNeg\";" sql
                  _ => False
              _ => False in
        ("4. DropConstraint + early CheckLaw over existing table drafts verified 2-TX split", ok)

      -- 5. DropPolicy (in tailDrops) alongside early CheckLaw over existing table
      case5 : (String, Bool)
      case5 =
        let v1PolObjs = v1Objs ++ [DbRole reviewerRoleObj, reviewerItemPolicy]
            ok = case draft pg Fresh (freshTarget catE rpE "v1-pol" v1PolObjs) noAuthorization of
              Done (Drafted _ _ s1) =>
                let v2Objs = v1Objs ++ [DbRole reviewerRoleObj] in
                case draft pg (Installed s1) (nextTarget catE rpE "v2-droppol" v2Objs [existingLaw]) noAuthorization of
                  Done d@(Drafted txs _ s2) =>
                    let sql = concatMap folderFileText (draftFiles d) in
                    length (neToList txs) == 2
                      && isSequenced s1 s2 d
                      && isInfixOf "ItemTagLaw" sql
                      && isInfixOf "-- grizzle: new-transaction\nDROP POLICY " sql
                  _ => False
              _ => False in
        ("5. DropPolicy (tailDrops) + early CheckLaw over existing table drafts verified 2-TX split", ok)

      -- 6. CallProgram alongside CreatePolicy on existing table + CheckLaw: CREATE POLICY MUST run in TX 1 BEFORE CallProgram + CheckLaw in TX 2
      case6 : (String, Bool)
      case6 =
        let ok = case draft pg Fresh (freshTarget catE rpE "v1" v1Objs) noAuthorization of
              Done (Drafted _ _ s1) =>
                let v2Objs = v1Objs ++ [DbRole migratorReadRoleObj, DbRole migratorWriterRoleObj, DbWriteFunction backfillFnObj, migratorItemPolicy] in
                case draft pg (Installed s1) (nextTarget catB rpB "v2-step-rls" v2Objs [existingLaw]) backfillAuth of
                  Done d@(Drafted txs _ s2) =>
                    let sql = concatMap folderFileText (draftFiles d) in
                    length (neToList txs) == 2
                      && isSequenced s1 s2 d
                      && appearsBefore "CREATE POLICY" "-- grizzle: new-transaction\n" sql
                      && appearsBefore "-- grizzle: new-transaction\n" "SET LOCAL ROLE" sql
                      && appearsBefore "SET LOCAL ROLE" "ItemTagLaw" sql
                  _ => False
              _ => False in
        ("6. CallProgram + CreatePolicy on existing table + CheckLaw puts CREATE POLICY in TX 1 before CallProgram + CheckLaw in TX 2", ok)

      -- 7. CallProgram + FilledBy scanning existing table + CreatePolicy on existing table + DropPolicy in preStepDrops (3 TXs, CallProgram atomic in final TX)
      case7 : (String, Bool)
      case7 =
        let v1WithRev = v1Objs ++ [DbRole reviewerRoleObj, reviewerItemPolicy]
            ok = case draft pg Fresh (freshTarget catE rpE "v1-full" v1WithRev) noAuthorization of
              Done (Drafted _ _ s1) =>
                let v2Objs = v1Objs ++ [DbRole reviewerRoleObj, DbTable summaryFilledObj, DbRole migratorReadRoleObj, DbRole migratorWriterRoleObj, DbWriteFunction backfillFnObj, migratorItemPolicy] in
                case draft pg (Installed s1) (nextTarget catB rpB "v2-full" v2Objs [existingLaw]) backfillAuth of
                  Done d@(Drafted txs _ s2) =>
                    let sql = concatMap folderFileText (draftFiles d) in
                    length (neToList txs) == 3
                      && isSequenced s1 s2 d
                      && appearsBefore "INSERT INTO \"RlsSplit\".\"ItemSummary\"" "CREATE POLICY" sql
                      && appearsBefore "CREATE POLICY" "DROP POLICY" sql
                      && appearsBefore "DROP POLICY" "SET LOCAL ROLE" sql
                      && appearsBefore "SET LOCAL ROLE" "ItemTagLaw" sql
                  _ => False
              _ => False in
        ("7. FilledBy + CreatePolicy + DropPolicy + CallProgram + CheckLaw drafts verified 3-TX split with CallProgram in final TX", ok)

      -- 8. ReplaceView (ConsumerBarrierView in alters) + CheckLaw reading that replaced view (postAlterLaws)
      case8 : (String, Bool)
      case8 =
        let pub = publisherRole pubRt
            imp = importRole rt
            base =
              [ DbSchema mainSchema
              , DbSchema pubSchema
              , DbSchema (spell (PublishedSchema pubRt))
              , DbSchema importsSchema
              , DbRole (publisherRoleObj pubRt)
              , DbRole (importRoleObj rt)
              , DbTable itemTableObj
              , DbGrant PublisherRole (GrantUsage mainSchema pub)
              , DbGrant PublisherRole (GrantUsage pubSchema pub)
              , DbGrant PublisherRole (GrantSelect itemTbl idCol pub)
              , DbGrant ImportRole (GrantUsage (spell (PublishedSchema pubRt)) imp)
              , srcViewObj srcViewA
              , DbGrant ImportRole (GrantSelect srcViewA idCol imp)
              , barrierViewObj srcViewA ]
            ok = case draft pg Fresh (freshTarget catE rpE "v1-view" base) noAuthorization of
              Done (Drafted _ _ s1) =>
                let v2View =
                      [ DbSchema mainSchema
                      , DbSchema pubSchema
                      , DbSchema (spell (PublishedSchema pubRt))
                      , DbSchema importsSchema
                      , DbRole (publisherRoleObj pubRt)
                      , DbRole (importRoleObj rt)
                      , DbTable itemTableObj
                      , DbGrant PublisherRole (GrantUsage mainSchema pub)
                      , DbGrant PublisherRole (GrantUsage pubSchema pub)
                      , DbGrant PublisherRole (GrantSelect itemTbl idCol pub)
                      , DbGrant ImportRole (GrantUsage (spell (PublishedSchema pubRt)) imp)
                      , srcViewObj srcViewB
                      , DbGrant ImportRole (GrantSelect srcViewB idCol imp)
                      , barrierViewObj srcViewB ] in
                case draft pg (Installed s1) (nextTarget catE rpE "v2-view" v2View [barrierLaw]) noAuthorization of
                  Done d@(Drafted txs _ s2) =>
                    let sql = concatMap folderFileText (draftFiles d) in
                    isSequenced s1 s2 d
                      && isInfixOf "CREATE OR REPLACE VIEW" sql
                      && isInfixOf "BarrierMatchesItem" sql
                      && appearsBefore "CREATE OR REPLACE VIEW" "-- grizzle: new-transaction\n" sql
                      && appearsBefore "-- grizzle: new-transaction\n" "BarrierMatchesItem" sql
                  _ => False
              _ => False in
        ("8. ReplaceView + CheckLaw reading replaced view puts ReplaceView before CheckLaw across new-transaction", ok)

      -- 10. ReplaceView switching its source to a new view while the old source view is dropped, beside an online
      -- table CHECK (added NOT VALID, then validated): the new source view is created before the view reading it is
      -- replaced, and the old source view is dropped after
      case10 : (String, Bool)
      case10 =
        let pub = publisherRole pubRt
            imp = importRole rt
            viewObjs = \item : TableObj, src : QualIdent =>
              the (List (DbObject Ev))
              [ DbSchema mainSchema
              , DbSchema pubSchema
              , DbSchema (spell (PublishedSchema pubRt))
              , DbSchema importsSchema
              , DbRole (publisherRoleObj pubRt)
              , DbRole (importRoleObj rt)
              , DbTable item
              , DbGrant PublisherRole (GrantUsage mainSchema pub)
              , DbGrant PublisherRole (GrantUsage pubSchema pub)
              , DbGrant PublisherRole (GrantSelect itemTbl idCol pub)
              , DbGrant ImportRole (GrantUsage (spell (PublishedSchema pubRt)) imp)
              , srcViewObj src
              , DbGrant ImportRole (GrantSelect src idCol imp)
              , barrierViewObj src ]
            ok = case draft pg Fresh (freshTarget catE rpE "v1-view" (viewObjs itemTableObj srcViewA)) noAuthorization of
              Done (Drafted _ _ s1) =>
                case draft pg (Installed s1) (nextTarget catE rpE "v2-view-check" (viewObjs itemTableWithCheckObj srcViewB) []) noAuthorization of
                  Done d@(Drafted txs _ s2) =>
                    let sql = concatMap folderFileText (draftFiles d) in
                    isSequenced s1 s2 d
                      && isInfixOf "VALIDATE CONSTRAINT \"ScoreNonNeg\"" sql
                      && appearsBefore ("CREATE VIEW " ++ printQual srcViewB) "CREATE OR REPLACE VIEW" sql
                      && appearsBefore "CREATE OR REPLACE VIEW" ("DROP VIEW " ++ printQual srcViewA) sql
                  _ => False
              _ => False in
        ("10. ReplaceView onto a new source view beside an online CHECK creates the new source before the replace and drops the old one after", ok)

      -- 9. Direct Migrate.Gate soundness controls remain 100% unweakened (single TX still refused StopsTrafficWhileTouchingRows)
      gatePolCheck =
        let fs = planFailures {ev = Ev} [] [] (planTransactions [Create reviewerItemPolicy Refl, CheckLaw existingLaw]) in
        ("9a. Direct Gate still refuses CreatePolicy + CheckLaw on existing table in one TX (StopsTrafficWhileTouchingRows)",
          hasStopsWhileTouching fs)

      gateRlsEnableCheck =
        let fs = planFailures {ev = Ev} [] [] (planTransactions [Create (DbRlsEnable tagTbl) Refl, CheckLaw existingLaw]) in
        ("9b. Direct Gate still refuses EnableRowSecurity + CheckLaw on existing table in one TX (StopsTrafficWhileTouchingRows)",
          hasStopsWhileTouching fs)

      gateDropCkCheck =
        let fs = planFailures {ev = Ev} [] [] (planTransactions [DropConstraint itemTbl itemCheckName [], CheckLaw existingLaw]) in
        ("9c. Direct Gate still refuses DropConstraint + CheckLaw on existing table in one TX (StopsTrafficWhileTouchingRows)",
          hasStopsWhileTouching fs)

      gateDropPolCheck =
        let fs = planFailures {ev = Ev} [] [] (planTransactions [DropStored (storedOf {ev = Ev} reviewerItemPolicy), CheckLaw existingLaw]) in
        ("9d. Direct Gate still refuses DropPolicy + CheckLaw on existing table in one TX (StopsTrafficWhileTouchingRows)",
          hasStopsWhileTouching fs) in
  [case1, case2, case3, case4, case5, case6, case7, case8, case10, gatePolCheck, gateRlsEnableCheck, gateDropCkCheck, gateDropPolCheck]

export
main : IO ()
main = do
  pg <- assumePg19
  let results = case (planLocks emptyCat, planLocks backfillCat) of
        (Done rpE, Done rpB) => checksWith pg emptyCat rpE backfillCat rpB
        _ => [("catalogues plan locks", False)]
  let failed = filter (not . snd) results
  traverse_ (\(name, ok) => putStrLn ((if ok then "PASS: " else "FAIL: ") ++ name)) results
  if null failed
    then putStrLn ("RlsCheckLawSplitTest: " ++ show (Prelude.List.length results) ++ "/" ++ show (Prelude.List.length results) ++ " PASS")
    else exitFailure
