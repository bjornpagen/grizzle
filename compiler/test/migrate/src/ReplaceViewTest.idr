||| Regression tests for `B-REPLACEVIEW` in Grizzle.Migrate.Draft (and its coordinated single-transaction path in
||| Grizzle.Migrate.Coordinated):
|||
||| - a changed ConsumerBarrierView (`__grizzle__<consumer>__imports.pb__*`, `Check.Published.readViewName` v4) whose
|||   underlying source view moved (`ps__<old> -> ps__<new>`) drafts `ReplaceView` (`CREATE OR REPLACE VIEW` as the
|||   importer role) instead of refusing `GZ0090`, ordered after the new source grant and before the old source revoke,
|||   with no `DROP VIEW` of the barrier view;
||| - an InvokerView changed under its own key is still refused `GZ0090`, and a content-addressed SourceBarrierView
|||   changed under its own key fails closed (`Migrate.Graph.ContentDiffers` -> `SnapshotsDoNotDiff` ICE);
||| - a publisher's previous source view (`__grizzle__<pub>__published.ps__*`) named in `readByOthers` is kept installed
|||   alongside its publisher support grants while committed readers depend on it, refuses `--drop` of its base table
|||   (`GZ0090 DroppingRetainedDependency`) while kept, and is dropped once no reader depends on it;
||| - a coordinated publisher + consumer migration narrows the publication and replaces the consumer barrier view in ONE
|||   verified transaction (`Migrate.Coordinated.coordinate`), then drops the retired source view on the follow-up pass.
module ReplaceViewTest

import Data.Fin
import Data.List
import Data.List1
import Data.String
import System
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.TypeSpelling
import Grizzle.PgAxiom
import Grizzle.Ice
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Encoding.Sha256
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Grizzle.Desc.Ast
import Grizzle.Desc.History
import Grizzle.Check.Codebook
import Grizzle.Check.Published
import Grizzle.Ddl.Role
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
import Grizzle.Migrate.Graph
import Grizzle.Migrate.Auth
import Grizzle.Migrate.Installation
import Grizzle.Migrate.Draft
import Grizzle.Migrate.Coordinated

%default total

0 Ev : Evidence
Ev = NoBodies

ident : (s : String) -> {auto 0 ok : IsIdent (identName s)} -> IdentName
ident s with (identName s)
  ident s | IsIdentName u = u
  ident s | NotIdentName _ = void ok

qsk : RootName
qsk = ident "Qsk"

ask : RootName
ask = ident "Ask"

analyst : IdentName
analyst = ident "analyst"

itemIdent : IdentName
itemIdent = ident "Item"

idIdent : IdentName
idIdent = ident "id"

titleIdent : IdentName
titleIdent = ident "title"

tagIdent : IdentName
tagIdent = ident "tag"

summaryIdent : IdentName
summaryIdent = ident "Summary"

filledIdent : IdentName
filledIdent = ident "Filled"

itemQual : QualName
itemQual = MkQualName (MkSchemaName "Qsk") (userNameLit "Item")

itemsPub : QualName
itemsPub = MkQualName (MkSchemaName "Qsk") (userNameLit "items")

emptyDesc : SemanticDesc
emptyDesc =
  let layer = MkName "Test" Refl in
  oneLayer (MkSchema layer noNames [] [] [] [] [] [] [] [] [] [] [] [] [] [] [] [] [] [] [])

public export
emptyCat : Catalogue
emptyCat = MkCatalogue [] []

contractOf : RootName -> String -> InstallationContract
contractOf r label =
  let login = catalogName (spell (Grizzle.Name.LoginRole r (ident "app"))) in
  singleContract (MkMember login (sha256Utf8 label))

projectCols : SqlIdent -> QualIdent -> NonEmpty IdentName -> SelectStmt 0
projectCols alias src cols =
  let item = \c => SelectExpr (ECol alias (spell (UserColumn c))) (Labelled (spell (UserColumn c)))
      MkNonEmpty c cs = cols in
  MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (item c ::: map item cs) [FromTable (Named src) alias] NoWhere [] NoHaving))
    [] NoLimit NoOffset

colSpec : (n : String) -> {auto 0 ok : IsIdent (identName n)} -> PublishedColumn
colSpec n = MkPublishedColumn (Authored (ident n)) SpellInt4 (sha256Utf8 n)

wideCols : List PublishedColumn
wideCols = [colSpec "id", colSpec "title"]

narrowCols : List PublishedColumn
narrowCols = [colSpec "id"]

-- Publisher `Qsk` objects: schema, Item(id, title), publisher role, published schema, source view ps__<tag>, grants.
pubTable : TableObj
pubTable =
  let base = spellIn (UserSchema qsk) (UserRelation itemIdent)
      cId = StoredColumn (spell (UserColumn idIdent)) (TyBuiltin TInt4) (spell (TableConstraint itemIdent (NotNullOf idIdent))) Supplied
      cTitle = StoredColumn (spell (UserColumn titleIdent)) (TyBuiltin TInt4) (spell (TableConstraint itemIdent (NotNullOf titleIdent))) Supplied in
  MkTableObj base Logged (MkNonEmpty cId [cTitle])
    (spell (Derived PrimaryKeyName (OnUser itemIdent [])), PlainKey (MkNonEmpty (spell (UserColumn idIdent)) []) Refl)
    [] Written FullPages

sourceViewIdent : String -> QualIdent
sourceViewIdent tag =
  spellIn (PublishedSchema qsk) (Content SourceContent (sourceViewName qsk itemsPub (sha256Utf8 tag)))

publisherObjects : (withItem : Bool) -> (tag : String) -> NonEmpty IdentName -> List (DbObject Ev)
publisherObjects withItem tag cols =
  let owner = publisherRole qsk
      base = spellIn (UserSchema qsk) (UserRelation itemIdent)
      srcView = sourceViewIdent tag
      reach = GrantUsage (spell (UserSchema qsk)) owner :: map (\c => GrantSelect base (spell (UserColumn c)) owner) (neToList cols)
      srcObj = DbView (MkViewObj srcView SourceBarrierView (PublisherOwns owner reach) (projectCols (spell (Alias 0)) base cols)) in
  [DbSchema (spell (UserSchema qsk)), DbRole (publisherRoleObj qsk), DbSchema (spell (PublishedSchema qsk))]
    ++ (if withItem then [DbTable pubTable] else [])
    ++ map (DbGrant PublisherRole) reach
    ++ [srcObj]

-- Consumer `Ask` objects: import role, imports schema, read role, offer on `srcView`, barrier view pb__, grant to analyst.
barrierViewIdent : QualIdent
barrierViewIdent =
  let read = ReadOf ask analyst (MkPublishedRef itemsPub narrowCols (neSingleton (neSingleton 0))) in
  spellIn (ImportsSchema ask) (Content BarrierContent (readViewName qsk read))

consumerObjects : (srcTag : String) -> List (DbObject Ev)
consumerObjects srcTag =
  let imp = importRole ask
      readR = principalRole (principalRead ask analyst)
      srcView = sourceViewIdent srcTag
      offer = [GrantUsage (spell (PublishedSchema qsk)) imp, GrantSelect srcView (spell (UserColumn idIdent)) imp]
      bv = DbView (MkViewObj barrierViewIdent ConsumerBarrierView (ImporterOwns imp offer)
                     (projectCols barrierViewIdent.name srcView (MkNonEmpty idIdent [])))
      readGrants = [GrantUsage (spell (ImportsSchema ask)) readR, GrantSelect barrierViewIdent (spell (UserColumn idIdent)) readR] in
  [ DbRole (importRoleObj ask)
  , DbRole (MkRoleObj (roleIdent readR) ReadRole ())
  , DbSchema (spell (ImportsSchema ask)) ]
    ++ map (DbGrant ImportRole) offer
    ++ [bv]
    ++ map (DbGrant ReadRole) readGrants

-- Non-barrier InvokerView control: changing its definition under its own key must still be refused GZ0090.
invokerObjects : Bool -> List (DbObject Ev)
invokerObjects flag =
  let vName = spellIn (UserSchema ask) (UserRelation (ident "v"))
      item = SelectExpr (ELit (LitBool flag)) (Labelled (spell (Alias 0)))
      q = MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (item ::: []) [] NoWhere [] NoHaving)) [] NoLimit NoOffset in
  [DbSchema (spell (UserSchema ask)), DbView (MkViewObj vName InvokerView InstallerOwns q)]

-- SourceBarrierView control: ps__* is content-addressed (Migrate.Graph.ownContent), so changing its query under the
-- same key must fail closed (`ContentDiffers` -> `SnapshotsDoNotDiff` ICE), never emitting `ReplaceView`.
sourceChangedObjects : Bool -> List (DbObject Ev)
sourceChangedObjects flag =
  let owner = publisherRole qsk
      srcView = sourceViewIdent "fixed"
      item = SelectExpr (ELit (LitBool flag)) (Labelled (spell (Alias 0)))
      q = MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (item ::: []) [] NoWhere [] NoHaving)) [] NoLimit NoOffset in
  [ DbRole (publisherRoleObj qsk)
  , DbSchema (spell (PublishedSchema qsk))
  , DbView (MkViewObj srcView SourceBarrierView (PublisherOwns owner []) q) ]

mkTarget : (cat : Catalogue) -> RobustPlan cat -> RootName -> String -> List (DbObject Ev) -> List ObjKey -> Target Ev
mkTarget cat rp r label objs readByOthers =
  MkTarget r emptyDesc emptyDesc AdviceOff (contractOf r label) [] objs cat rp (CommittedPlan [] readByOthers emptyMap) emptyCodebook [] [] []

freshTarget : (cat : Catalogue) -> RobustPlan cat -> RootName -> String -> List (DbObject Ev) -> Target Ev
freshTarget cat rp r label objs =
  MkTarget r emptyDesc emptyDesc AdviceOff (contractOf r label) [] objs cat rp NothingCommitted emptyCodebook [] [] []

isReplaceView : DdlChange Ev -> Bool
isReplaceView (ReplaceView _) = True
isReplaceView _ = False

isDropBarrier : DdlChange Ev -> Bool
isDropBarrier (DropStored o) = o.key == typeRelKey barrierViewIdent
isDropBarrier _ = False

refusedCode : String -> Outcome a -> Bool
refusedCode code (Refused rs) = any (\r => codeText (refusalCodeNumber r.kind) == code) (neToList rs)
refusedCode _ _ = False

rejectedSnapshotsDoNotDiff : Outcome a -> Bool
rejectedSnapshotsDoNotDiff (Internal (MkIce InMigrateDraft (Rejected SnapshotsDoNotDiff WholeInstallation))) = True
rejectedSnapshotsDoNotDiff _ = False

contentDiffersAt : ObjKey -> GraphDiff -> Bool
contentDiffersAt k (Malformed (MkNonEmpty (ContentDiffers c) [])) = c == k
contentDiffersAt _ _ = False

-- ReaderBarrierView over `Qsk.Item`: v1 grants SELECT(id) to `Qsk__reader_owner`; v2 adds NOT NULL column `tag`
-- to `Qsk.Item` via `--fill` and adds SELECT(tag) to the view's `ReaderOwns` reach while its SQL query stays identical.
readerSummaryViewIdent : QualIdent
readerSummaryViewIdent = spellIn (ReaderSchema qsk) (UserRelation summaryIdent)

readerOwnerRoleObj : RoleObj
readerOwnerRoleObj = MkRoleObj (spell (Grizzle.Name.ReaderOwnerRole qsk)) ReaderOwnerRole ()

readerOwnerRef : RoleRef ReaderOwnerRole
readerOwnerRef = roleRef readerOwnerRoleObj

psqlLoginObj : RoleObj
psqlLoginObj = MkRoleObj (spell (Grizzle.Name.PsqlLoginRole qsk (ident "sql"))) PsqlLoginRole
                 (MkPsqlSession (MkConnLimit 4 Refl Refl) (MkPositiveInt 10000 Refl))

psqlLoginRoleRef : RoleRef PsqlLoginRole
psqlLoginRoleRef = roleRef psqlLoginObj

readerBarrierObjects : (withTag : Bool) -> (withFilled : Bool) -> List (DbObject Ev)
readerBarrierObjects withTag withFilled =
  let base = spellIn (UserSchema qsk) (UserRelation itemIdent)
      cId = StoredColumn (spell (UserColumn idIdent)) (TyBuiltin TInt4) (spell (TableConstraint itemIdent (NotNullOf idIdent))) Supplied
      cTitle = StoredColumn (spell (UserColumn titleIdent)) (TyBuiltin TInt4) (spell (TableConstraint itemIdent (NotNullOf titleIdent))) Supplied
      cTag = StoredColumn (spell (UserColumn tagIdent)) (TyBuiltin TText) (spell (TableConstraint itemIdent (NotNullOf tagIdent))) Supplied
      cols = if withTag then MkNonEmpty cId [cTitle, cTag] else MkNonEmpty cId [cTitle]
      tbl = MkTableObj base Logged cols
              (primaryKeyIdent itemIdent, PlainKey (MkNonEmpty (spell (UserColumn idIdent)) []) Refl)
              [] Written FullPages
      reach : List (GrantObj ReaderOwnerRole)
      reach = [ GrantUsage (spell (UserSchema qsk)) readerOwnerRef
              , GrantUsage (spell (ReaderSchema qsk)) readerOwnerRef
              , GrantSelect base (spell (UserColumn idIdent)) readerOwnerRef ]
                ++ (if withTag then [GrantSelect base (spell (UserColumn tagIdent)) readerOwnerRef] else [])
      summaryView = DbView (MkViewObj readerSummaryViewIdent ReaderBarrierView (ReaderOwns readerOwnerRef reach)
                             (projectCols (spell (Alias 0)) base (MkNonEmpty idIdent [])))
      loginGrants : List (GrantObj PsqlLoginRole)
      loginGrants = [ GrantUsage (spell (ReaderSchema qsk)) psqlLoginRoleRef
                    , GrantSelect readerSummaryViewIdent (spell (UserColumn idIdent)) psqlLoginRoleRef ]
      filledObjs : List (DbObject Ev)
      filledObjs =
        if withFilled
          then
            let fq = spellIn (UserSchema qsk) (UserRelation filledIdent)
                fcId = StoredColumn (spell (UserColumn idIdent)) (TyBuiltin TInt4) (spell (TableConstraint filledIdent (NotNullOf idIdent))) Supplied in
            [DbTable (MkTableObj fq Logged (MkNonEmpty fcId [])
                (primaryKeyIdent filledIdent, PlainKey (MkNonEmpty (spell (UserColumn idIdent)) []) Refl)
                [] (FilledBy [base] (projectCols (spell (Alias 0)) base (MkNonEmpty idIdent []))) FullPages)]
          else [] in
  [ DbSchema (spell (UserSchema qsk))
  , DbSchema (spell (ReaderSchema qsk))
  , DbRole readerOwnerRoleObj
  , DbRole psqlLoginObj
  , DbTable tbl ]
    ++ filledObjs
    ++ map (DbGrant ReaderOwnerRole) reach
    ++ [summaryView]
    ++ map (DbGrant PsqlLoginRole) loginGrants

fillAuth : String -> FillValue -> MigrationAuth
fillAuth colStr val = case parseTarget colStr of
  Found (MkTarget (AttrTarget r c)) =>
    MkMigrationAuth [] [] [MkFillEntry [AtKey "fills", AtIndex 0] r c val] [] NoRetirement [] False
  _ => noAuthorization

isDropReaderSummary : DdlChange Ev -> Bool
isDropReaderSummary (DropStored o) = o.key == typeRelKey readerSummaryViewIdent
isDropReaderSummary _ = False

isAddTagCol : DdlChange Ev -> Bool
isAddTagCol (AddColumn q c _ _ _ _) = q == spellIn (UserSchema qsk) (UserRelation itemIdent) && c == spell (UserColumn tagIdent)
isAddTagCol _ = False

isGrantTagToReaderOwner : DdlChange Ev -> Bool
isGrantTagToReaderOwner (Create (DbGrant ReaderOwnerRole (GrantSelect q c _)) _) =
  q == spellIn (UserSchema qsk) (UserRelation itemIdent) && c == spell (UserColumn tagIdent)
isGrantTagToReaderOwner _ = False

dropAuth : String -> MigrationAuth
dropAuth s = case parseTarget s of
  Found t => MkMigrationAuth [] [MkDropEntry [AtKey "drops", AtIndex 0] t] [] [] NoRetirement [] False
  Missing => noAuthorization

findIndexWhere : (a -> Bool) -> List a -> Lookup Nat
findIndexWhere = go 0
  where
    go : Nat -> (a -> Bool) -> List a -> Lookup Nat
    go _ _ [] = Missing
    go n p (x :: xs) = if p x then Found n else go (S n) p xs

checksWith : (0 pg : Pg19Assumed) -> (cat : Catalogue) -> RobustPlan cat -> List (String, Bool)
checksWith pg cat rp =
  let -- 1. ConsumerBarrierView replaced in place when source view moves ps__v0 -> ps__v1
      ask0 = freshTarget cat rp ask "ask-0" (consumerObjects "v0")
      ask1 = mkTarget cat rp ask "ask-0" (consumerObjects "v1") []
      barrierChecks = case draft pg Fresh ask0 noAuthorization of
        Done (Drafted _ _ s0) => case draft pg (Installed s0) ask1 noAuthorization of
          Done d@(Drafted _ _ _) =>
            let cs = draftChanges d
                sql = concatMap folderFileText (draftFiles d)
                newGrantPos = findIndexWhere (\c => case c of { Create (DbGrant _ (GrantSelect q _ _)) _ => q == sourceViewIdent "v1"; _ => False }) cs
                replacePos = findIndexWhere isReplaceView cs
                oldRevokePos = findIndexWhere (\c => case c of { DropStored o => o.kind == KGrant; _ => False }) cs in
            [ ("changed ConsumerBarrierView drafts ReplaceView instead of GZ0090", any isReplaceView cs)
            , ("ReplaceView prints CREATE OR REPLACE VIEW with no DROP VIEW of the barrier view",
                isInfixOf "CREATE OR REPLACE VIEW" sql && not (any isDropBarrier cs))
            , ("ReplaceView is ordered after the new source grant and before the old source revoke",
                case (newGrantPos, replacePos, oldRevokePos) of
                  (Found g, Found r, Found dPos) => g < r && r < dPos
                  _ => False) ]
          _ => [("changed ConsumerBarrierView drafts ReplaceView instead of GZ0090", False)]
        _ => [("fresh consumer installation with barrier view drafts", False)]

      -- 2. Non-barrier InvokerView changed under its own key is still refused GZ0090
      invokerCheck = case draft pg Fresh (freshTarget cat rp ask "inv-0" (invokerObjects True)) noAuthorization of
        Done (Drafted _ _ s0) =>
          ("changed InvokerView under its own key is still refused GZ0090",
            refusedCode "GZ0090" (draft pg (Installed s0) (mkTarget cat rp ask "inv-0" (invokerObjects False) []) noAuthorization))
        _ => ("fresh InvokerView installation drafts", False)

      -- 3. SourceBarrierView changed under its own key fails closed (content-addressed ContentDiffers -> SnapshotsDoNotDiff)
      sourceControlCheck = case draft pg Fresh (freshTarget cat rp qsk "src-0" (sourceChangedObjects True)) noAuthorization of
        Done (Drafted _ _ s0) =>
          let nextTarget = mkTarget cat rp qsk "src-0" (sourceChangedObjects False) []
              fixedKey = typeRelKey (sourceViewIdent "fixed") in
          ("changed SourceBarrierView under its own key fails closed (ContentDiffers -> SnapshotsDoNotDiff)",
            contentDiffersAt fixedKey (diffStored (snapshotObjects s0) (nextObjects (Installed s0) nextTarget))
              && rejectedSnapshotsDoNotDiff (draft pg (Installed s0) nextTarget noAuthorization))
        _ => ("fresh SourceBarrierView installation drafts", False)

      -- 4. Publisher readByOthers retains ps__v0 + support grants, blocks --drop Qsk.Item, then drops ps__v0 once unread
      qsk0 = freshTarget cat rp qsk "qsk-0" (publisherObjects True "v0" (MkNonEmpty idIdent [titleIdent]))
      ps0Key = typeRelKey (sourceViewIdent "v0")
      ps1Key = typeRelKey (sourceViewIdent "v1")
      qsk1Kept = mkTarget cat rp qsk "qsk-0" (publisherObjects True "v1" (MkNonEmpty idIdent [])) [ps0Key]
      qskDropWhileKept = mkTarget cat rp qsk "qsk-0" (publisherObjects False "v1" (MkNonEmpty idIdent [])) [ps0Key]
      qsk2Released = mkTarget cat rp qsk "qsk-0" (publisherObjects True "v1" (MkNonEmpty idIdent [])) [ps1Key]
      sourceRetentionChecks = case draft pg Fresh qsk0 noAuthorization of
        Done (Drafted _ _ sq0) => case draft pg (Installed sq0) qsk1Kept noAuthorization of
          Done d1@(Drafted _ _ sq1) =>
            let keptKeys = map (.key) (snapshotObjects sq1)
                dropsPs0 = any (\c => case c of { DropStored o => o.key == ps0Key; _ => False }) (draftChanges d1) in
            [ ("publisher keeps ps__v0 while readByOthers names it (no premature DROP VIEW)",
                elem ps0Key keptKeys && elem ps1Key keptKeys && not dropsPs0)
            , ("dropping base table Item while kept ps__v0 depends on it is refused GZ0090 with KeptByConsumer",
                let out = draft pg (Installed sq0) qskDropWhileKept (dropAuth "Qsk.Item") in
                case out of
                  Refused rs =>
                    any (\r => case r.kind of
                      NotImplemented (DroppingRetainedDependency KTable _ KView _ KeptByConsumer) =>
                        let w = renderDoc (refusalMessage r) in
                        isInfixOf "another installation's committed reads keep" w
                          && isInfixOf "coordinated migration" w
                          && not (isInfixOf "--contract" w)
                          && not (isInfixOf "grizzle gc" w)
                      _ => False) (neToList rs)
                  _ => False)
            , ("publisher drops ps__v0 once readByOthers moves to ps__v1",
                case draft pg (Installed sq1) qsk2Released noAuthorization of
                  Done d2@(Drafted _ _ sq2) =>
                    any (\c => case c of { DropStored o => o.key == ps0Key; _ => False }) (draftChanges d2)
                      && not (elem ps0Key (map (.key) (snapshotObjects sq2)))
                  _ => False) ]
          _ => [("publisher narrowing with readByOthers drafts", False)]
        _ => [("fresh publisher installation drafts", False)]

      -- 5. Full Migrate.Coordinated.coordinate: Qsk narrows ps__v0 -> ps__v1 and Ask replaces pb__ in ONE transaction,
      --    then Qsk drops ps__v0 on the follow-up migration once Ask points at ps__v1.
      pubOffer = \tag, cols => Publish ask analyst (sha256Utf8 tag) (MkPublishedRef itemsPub cols (neSingleton (neSingleton 0)))
      readDep = Reads qsk (ReadOf ask analyst (MkPublishedRef itemsPub narrowCols (neSingleton (neSingleton 0))))
      gQ0 = MkGeneration (Initial qsk) (contractId (contractOf qsk "qsk-0")) [pubOffer "v0" wideCols] []
      gA0 = MkGeneration (Initial ask) (contractId (contractOf ask "ask-0")) [] [readDep]
      gQ1 = MkGeneration (Following (versionOf gQ0)) (contractId (contractOf qsk "qsk-0")) [pubOffer "v1" narrowCols] []
      gA1 = MkGeneration (Following (versionOf gA0)) (contractId (contractOf ask "ask-0")) [] [readDep]
      gQ2 = MkGeneration (Following (versionOf gQ1)) (contractId (contractOf qsk "qsk-0")) [pubOffer "v1" narrowCols] []
      coordinatedChecks = case (draft pg Fresh qsk0 noAuthorization, draft pg Fresh ask0 noAuthorization) of
        (Done (Drafted _ _ sq0), Done (Drafted _ _ sa0)) =>
          case coordinate pg (MkInventory [qsk, ask] []) [gQ0, gA0]
                 [ MkRequest (Installed sq0) gQ1 qsk1Kept noAuthorization
                 , MkRequest (Installed sa0) gA1 ask1 noAuthorization ] of
            Right c1 =>
              let fs1 = folders c1
                  askSql1 = concatMap (\(r, files) => if r == ask then concatMap folderFileText files else "") fs1
                  qskSnap1 = concatMap (\p => if p.request.goal.root == qsk then case p.draft of { Drafted _ _ s => [s]; _ => [] } else []) (coordinatedParts c1)
                  askSnap1 = concatMap (\p => if p.request.goal.root == ask then case p.draft of { Drafted _ _ s => [s]; _ => [] } else []) (coordinatedParts c1) in
              [ ("coordinated narrowing drafts Qsk then Ask in one verified transaction with ReplaceView",
                  map fst fs1 == [qsk, ask] && isInfixOf "CREATE OR REPLACE VIEW" askSql1)
              , ("follow-up coordinated migration cleanly drops retired ps__v0 once Ask points at ps__v1",
                  case (qskSnap1, askSnap1) of
                    ([sq1], [sa1]) =>
                      case coordinate pg (MkInventory [qsk, ask] []) [gQ1, gA1]
                             [ MkRequest (Installed sq1) gQ2 qsk2Released noAuthorization
                             , MkRequest (Installed sa1) gA1 ask1 noAuthorization ] of
                        Right c2 => map fst (folders c2) == [qsk]
                        Left _ => False
                    _ => False) ]
            Left _ => [("coordinated narrowing drafts Qsk then Ask in one verified transaction with ReplaceView", False)]
        _ => [("fresh Qsk and Ask snapshots build for coordinated check", False)]

      -- 6. ReaderBarrierView whose deps gain a new column SELECT grant via --fill while its SQL stays identical
      --    must emit ReplaceView (no DROP VIEW, no GZ0920 ViewIdentityLost), ordered after AddColumn and the new
      --    column grant, and cleanly separated from TX_FINAL row-touching FilledBy scans.
      rbV1 = freshTarget cat rp qsk "rb-0" (readerBarrierObjects False False)
      rbV2 = mkTarget cat rp qsk "rb-1" (readerBarrierObjects True False) []
      rbV2Filled = mkTarget cat rp qsk "rb-1" (readerBarrierObjects True True) []
      rbFill = fillAuth "Qsk.Item.tag" (FillText "default-tag")
      readerBarrierChecks = case draft pg Fresh rbV1 noAuthorization of
        Done (Drafted _ _ srb0) =>
          let basicChecks = case draft pg (Installed srb0) rbV2 rbFill of
                Done d@(Drafted _ _ _) =>
                  let cs = draftChanges d
                      sql = concatMap folderFileText (draftFiles d)
                      addPos = findIndexWhere isAddTagCol cs
                      grantPos = findIndexWhere isGrantTagToReaderOwner cs
                      replacePos = findIndexWhere isReplaceView cs in
                  [ ("unchanged-SQL ReaderBarrierView gaining a column grant via --fill drafts ReplaceView (no GZ0920)",
                      any isReplaceView cs)
                  , ("ReaderBarrierView ReplaceView prints CREATE OR REPLACE VIEW with zero DROP VIEW",
                      isInfixOf "CREATE OR REPLACE VIEW" sql && not (any isDropReaderSummary cs))
                  , ("ReaderBarrierView ReplaceView runs after AddColumn and after GRANT SELECT on the new column",
                      case (addPos, grantPos, replacePos) of
                        (Found a, Found g, Found r) => a < g && g < r
                        _ => False) ]
                _ => [("unchanged-SQL ReaderBarrierView gaining a column grant via --fill drafts ReplaceView (no GZ0920)", False)]
              filledCheck = case draft pg (Installed srb0) rbV2Filled rbFill of
                Done d@(Drafted _ _ _) =>
                  let cs = draftChanges d
                      addPos = findIndexWhere isAddTagCol cs
                      grantPos = findIndexWhere isGrantTagToReaderOwner cs
                      replacePos = findIndexWhere isReplaceView cs in
                  ("ReaderBarrierView ReplaceView beside a row-touching FilledBy table passes Gate (TX_POST_CAT) in order",
                    not (any isDropReaderSummary cs)
                      && (case (addPos, grantPos, replacePos) of
                            (Found a, Found g, Found r) => a < g && g < r
                            _ => False))
                _ => ("ReaderBarrierView ReplaceView beside a row-touching FilledBy table passes Gate (TX_POST_CAT) in order", False) in
          basicChecks ++ [filledCheck]
        _ => [("fresh ReaderBarrierView installation drafts", False)] in
  barrierChecks ++ [invokerCheck, sourceControlCheck] ++ sourceRetentionChecks ++ coordinatedChecks ++ readerBarrierChecks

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
    then putStrLn ("ReplaceViewTest: " ++ show (length results) ++ "/" ++ show (length results) ++ " PASS")
    else exitFailure
