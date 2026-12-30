||| Regression tests for safe online subsumed-index cleanup in `Grizzle.Migrate.Draft` (`keptIndexesOf`,
||| `parseStoredBtreeIndex`, `btreeCovers`, `changeSegments`, `onlineAlterSegments`, `Migrate.Verified`,
||| `Migrate.Sequencing.sequenced`):
|||
||| 1. `AdviceOff` pure expand (`changeSegments`): `(nodeId, docId)` -> `(nodeId, docId, contentDigest)` creates the
|||    wider index `CONCURRENTLY` strictly BEFORE dropping the subsumed left-prefix index `CONCURRENTLY`, leaves zero
|||    left-prefix duplicates in the next snapshot, passes `Migrate.Verified` and `sequenced`, and is `Unchanged` on
|||    redraft;
||| 2. `AdviceOff` expand with `AddColumn --fill` (`onlineAlterSegments`): adds `contentDigest`, builds
|||    `(nodeId, docId, contentDigest)` `CONCURRENTLY`, and drops `(nodeId, docId)` `CONCURRENTLY` strictly AFTER the
|||    new covering index is built;
||| 3. `AdviceOff` reverse-scan direction subsumption `(nodeId ASC, docId DESC)` -> `(nodeId DESC, docId ASC, contentDigest)`
|||    drops the subsumed index after creation, while mixed-direction `(nodeId ASC, docId ASC)` vs
|||    `(nodeId ASC, docId DESC, contentDigest)` retains it;
||| 4. `AdviceOff` covering via live table `PRIMARY KEY` and via online-added `UNIQUE (nodeId, docId, contentDigest)`
|||    (`uniqueBuild` `CREATE UNIQUE INDEX CONCURRENTLY` strictly before `DROP INDEX CONCURRENTLY`, then `uniqueAttach`),
|||    while a temporal `WITHOUT OVERLAPS` GiST `UNIQUE` constraint never subsumes a B-tree index;
||| 5. `AdviceOn` expand `(nodeId, docId)` -> `(nodeId, docId, contentDigest)` retains the predecessor index until
|||    explicit `--contract`, then drops it online (`DROP INDEX CONCURRENTLY IF EXISTS`);
||| 6. Safety controls under `AdviceOff`: unique, partial, GIN, INCLUDE, expression, custom-opclass, different-table,
|||    and different-leading-column indexes are never falsely treated as subsumed, and a partial wider index never
|||    subsumes a non-partial index (while a wider INCLUDE index does subsume a non-INCLUDE prefix index).
module SubsumedIndexCleanupTest

import Data.Fin
import Data.List
import Data.List1
import Data.String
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
rt = ident "SubIdx"

ruleIdent : IdentName
ruleIdent = ident "Rule"

otherIdent : IdentName
otherIdent = ident "OtherRule"

appIdent : IdentName
appIdent = ident "app"

workerIdent : IdentName
workerIdent = ident "worker"

idIdent : IdentName
idIdent = ident "id"

nodeIdIdent : IdentName
nodeIdIdent = ident "nodeId"

docIdIdent : IdentName
docIdIdent = ident "docId"

digestIdent : IdentName
digestIdent = ident "contentDigest"

tagIdent : IdentName
tagIdent = ident "tag"

duringIdent : IdentName
duringIdent = ident "during"

mainSchema : SqlIdent
mainSchema = spell (UserSchema rt)

internalsSchema : SqlIdent
internalsSchema = spell (InternalsSchema rt)

ruleTbl : QualIdent
ruleTbl = spellIn (UserSchema rt) (UserRelation ruleIdent)

otherTbl : QualIdent
otherTbl = spellIn (UserSchema rt) (UserRelation otherIdent)

idCol : SqlIdent
idCol = spell (UserColumn idIdent)

nodeIdCol : SqlIdent
nodeIdCol = spell (UserColumn nodeIdIdent)

docIdCol : SqlIdent
docIdCol = spell (UserColumn docIdIdent)

digestCol : SqlIdent
digestCol = spell (UserColumn digestIdent)

tagCol : SqlIdent
tagCol = spell (UserColumn tagIdent)

duringCol : SqlIdent
duringCol = spell (UserColumn duringIdent)

colOf : IdentName -> IdentName -> SqlType -> ColumnObj
colOf rel col ty =
  StoredColumn (spell (UserColumn col)) ty (spell (TableConstraint rel (NotNullOf col))) Supplied

pkOf : IdentName -> NonEmpty IdentName -> (SqlIdent, KeyShape)
pkOf rel cols =
  let cs = neMap (spell . UserColumn) cols in
  case checkBool (neLength cs <= 32) of
    IsTrue ok => (primaryKeyIdent rel, PlainKey cs ok)
    IsFalse _ => (primaryKeyIdent rel, PlainKey (MkNonEmpty idCol []) Refl)

plainUnique : IdentName -> IdentName -> NonEmpty IdentName -> TableConstraint
plainUnique rel uName cols =
  let cs = neMap (spell . UserColumn) cols in
  case checkBool (neLength cs <= 32) of
    IsTrue ok => UniqueKey (uniqueIdent rel uName) (PlainKey cs ok)
    IsFalse _ => UniqueKey (uniqueIdent rel uName) (PlainKey (MkNonEmpty idCol []) Refl)

temporalUnique : IdentName -> IdentName -> IdentName -> IdentName -> TableConstraint
temporalUnique rel uName eqCol rangeCol =
  UniqueKey (uniqueIdent rel uName)
    (TemporalKey [spell (UserColumn eqCol)] (spell (UserColumn rangeCol)) Refl)

idxIdent : IdentName -> List (IdentName, Bool) -> SqlIdent
idxIdent rel cols =
  let desc = bytesFromUtf8 (identNameText rel ++ "(" ++ concatMap (\(c, d) => identNameText c ++ (if d then " desc," else ",")) cols ++ ")") in
  case plannedIndexName (indexOn rel cols) desc of
    Found n => spell (plannedObj n)
    Missing => spell (UserRelation rel)

namedIdx : IdentName -> IdentName -> SqlIdent
namedIdx rel tag = spell (Derived UniqueName (OnUser rel [tag]))

mkBtree : SqlIdent -> QualIdent -> Uniqueness -> NonEmpty IndexKey -> List SqlIdent -> IndexRows -> DbObject Ev
mkBtree nm tbl uniq ks inc rows =
  case checkBool (neLength ks + length inc <= 32) of
    IsTrue ok => DbIndex (MkIndexObj nm tbl (BtreeIndex uniq ks inc ok) rows)
    IsFalse _ => DbIndex (MkIndexObj nm tbl (BtreeIndex uniq (MkNonEmpty (KeyColumn idCol DefaultOpClass SortAsc) []) [] Refl) rows)

mkPlainBtree : IdentName -> QualIdent -> NonEmpty (IdentName, SortDir) -> DbObject Ev
mkPlainBtree rel tbl cols =
  let nm = idxIdent rel (map (\(c, d) => (c, case d of { SortDesc => True; SortAsc => False })) (neToList cols))
      ks = neMap (\(c, d) => KeyColumn (spell (UserColumn c)) DefaultOpClass d) cols in
  mkBtree nm tbl NonUniqueIndex ks [] AllRows

mkTrgmGin : IdentName -> QualIdent -> IdentName -> DbObject Ev
mkTrgmGin rel tbl col =
  let desc = bytesFromUtf8 (identNameText rel ++ "(" ++ identNameText col ++ " gin_trgm_ops)")
      nm = case plannedIndexName (OnUserTrgm rel col) desc of
             Found n => spell (plannedObj n)
             Missing => spell (UserRelation rel) in
  DbIndex (MkIndexObj nm tbl (GinIndex (MkNonEmpty (KeyColumn (spell (UserColumn col)) GinTrgmOps SortAsc) []) GinFastUpdateOff Refl) AllRows)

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

workerWriterRef : RoleRef WriterRole
workerWriterRef = principalRole (principalWriter rt workerIdent)

workerReadRef : RoleRef ReadRole
workerReadRef = principalRole (principalRead rt workerIdent)

appLoginRef : RoleRef LoginRole
appLoginRef = loginRoleRef rt appIdent

baseEnv : List (DbObject Ev)
baseEnv =
  [ DbSchema mainSchema
  , DbSchema internalsSchema
  , DbRole (MkRoleObj (roleIdent workerReadRef) ReadRole ())
  , DbRole (MkRoleObj (roleIdent workerWriterRef) WriterRole ())
  , DbRole (MkRoleObj (roleIdent appLoginRef) LoginRole (MkConnLimit 4 Refl Refl))
  , DbMembership (MkMembershipObj workerReadRef appLoginRef) ]

freshTarget : (cat : Catalogue) -> RobustPlan cat -> AdviceMode -> String -> List (DbObject Ev) -> Target Ev
freshTarget cat rp mode label objs =
  MkTarget rt emptyDesc emptyDesc mode (contractOf label) [] objs cat rp NothingCommitted emptyCodebook [] [] []

windowTarget : (cat : Catalogue) -> RobustPlan cat -> AdviceMode -> String -> List InstallationContract -> List ObjKey -> List (DbObject Ev) -> Target Ev
windowTarget cat rp mode label retained keptNames objs =
  MkTarget rt emptyDesc emptyDesc mode (contractOf label) retained objs cat rp (CommittedPlan keptNames [] emptyMap) emptyCodebook [] [] []

contracting : MigrationAuth
contracting = { contract := True } noAuthorization

fillAuth : String -> FillValue -> MigrationAuth
fillAuth colStr val = case parseTarget colStr of
  Found (MkTarget (AttrTarget r c)) =>
    MkMigrationAuth [] [] [MkFillEntry [AtKey "fills", AtIndex 0] r c val] [] NoRetirement [] False
  _ => noAuthorization

findFileContaining : String -> List FolderFile -> Maybe String
findFileContaining needle files =
  map folderFileName (find (\f => isInfixOf needle (folderFileText f)) files)

isSequencedOk : {0 p : History Snapshot} -> {0 t : Target Ev} -> Snapshot -> Snapshot -> Draft p t -> Bool
isSequencedOk s1 s2 d =
  case sequenced {ev = Ev} (snapshotObjects s1) (snapshotObjects s2) (draftChanges d) of
    EffectsInOrder _ => True
    EffectsOutOfOrder _ => False

noParse : StoredObject -> Bool
noParse o = case parseStoredBtreeIndex o of
  Nothing => True
  Just _ => False

fullRuleTable : List TableConstraint -> TableObj
fullRuleTable cons =
  MkTableObj ruleTbl Logged
    (MkNonEmpty (colOf ruleIdent idIdent (TyBuiltin TInt4))
      [ colOf ruleIdent nodeIdIdent (TyBuiltin TInt4)
      , colOf ruleIdent docIdIdent (TyBuiltin TInt4)
      , colOf ruleIdent digestIdent (TyBuiltin TText)
      , colOf ruleIdent tagIdent (TyBuiltin TText)
      , colOf ruleIdent duringIdent (TyBuiltin TTstzRange) ])
    (pkOf ruleIdent (MkNonEmpty idIdent []))
    cons Written FullPages

threeColRuleTable : TableObj
threeColRuleTable =
  MkTableObj ruleTbl Logged
    (MkNonEmpty (colOf ruleIdent idIdent (TyBuiltin TInt4))
      [ colOf ruleIdent nodeIdIdent (TyBuiltin TInt4)
      , colOf ruleIdent docIdIdent (TyBuiltin TInt4) ])
    (pkOf ruleIdent (MkNonEmpty idIdent []))
    [] Written FullPages

fourColRuleTable : TableObj
fourColRuleTable =
  MkTableObj ruleTbl Logged
    (MkNonEmpty (colOf ruleIdent idIdent (TyBuiltin TInt4))
      [ colOf ruleIdent nodeIdIdent (TyBuiltin TInt4)
      , colOf ruleIdent docIdIdent (TyBuiltin TInt4)
      , colOf ruleIdent digestIdent (TyBuiltin TText) ])
    (pkOf ruleIdent (MkNonEmpty idIdent []))
    [] Written FullPages

otherRuleTable : TableObj
otherRuleTable =
  MkTableObj otherTbl Logged
    (MkNonEmpty (colOf otherIdent idIdent (TyBuiltin TInt4))
      [ colOf otherIdent nodeIdIdent (TyBuiltin TInt4)
      , colOf otherIdent docIdIdent (TyBuiltin TInt4)
      , colOf otherIdent digestIdent (TyBuiltin TText) ])
    (pkOf otherIdent (MkNonEmpty idIdent []))
    [] Written FullPages

idxOld : DbObject Ev
idxOld = mkPlainBtree ruleIdent ruleTbl (MkNonEmpty (nodeIdIdent, SortAsc) [(docIdIdent, SortAsc)])

idxWide : DbObject Ev
idxWide = mkPlainBtree ruleIdent ruleTbl (MkNonEmpty (nodeIdIdent, SortAsc) [(docIdIdent, SortAsc), (digestIdent, SortAsc)])

idxRevNarrow : DbObject Ev
idxRevNarrow = mkPlainBtree ruleIdent ruleTbl (MkNonEmpty (nodeIdIdent, SortAsc) [(docIdIdent, SortDesc)])

idxRevWide : DbObject Ev
idxRevWide = mkPlainBtree ruleIdent ruleTbl (MkNonEmpty (nodeIdIdent, SortDesc) [(docIdIdent, SortAsc), (digestIdent, SortAsc)])

idxMixedWide : DbObject Ev
idxMixedWide = mkPlainBtree ruleIdent ruleTbl (MkNonEmpty (nodeIdIdent, SortAsc) [(docIdIdent, SortDesc), (digestIdent, SortAsc)])

idxDiffOrder : DbObject Ev
idxDiffOrder = mkPlainBtree ruleIdent ruleTbl (MkNonEmpty (docIdIdent, SortAsc) [(nodeIdIdent, SortAsc), (digestIdent, SortAsc)])

idxOtherWide : DbObject Ev
idxOtherWide = mkPlainBtree otherIdent otherTbl (MkNonEmpty (nodeIdIdent, SortAsc) [(docIdIdent, SortAsc), (digestIdent, SortAsc)])

idxUniqOld : DbObject Ev
idxUniqOld = mkBtree (namedIdx ruleIdent (ident "UniqNodeDoc")) ruleTbl UniqueIndex
  (MkNonEmpty (KeyColumn nodeIdCol DefaultOpClass SortAsc) [KeyColumn docIdCol DefaultOpClass SortAsc]) [] AllRows

idxPartOld : DbObject Ev
idxPartOld = mkBtree (namedIdx ruleIdent (ident "PartNodeDoc")) ruleTbl NonUniqueIndex
  (MkNonEmpty (KeyColumn nodeIdCol DefaultOpClass SortAsc) [KeyColumn docIdCol DefaultOpClass SortAsc]) []
  (Partial (EBinOp OpEq (EUnqualCol tagCol) (ELit (LitText (pgText "active")))))

idxPartWide : DbObject Ev
idxPartWide = mkBtree (namedIdx ruleIdent (ident "PartNodeDocDig")) ruleTbl NonUniqueIndex
  (MkNonEmpty (KeyColumn nodeIdCol DefaultOpClass SortAsc)
    [KeyColumn docIdCol DefaultOpClass SortAsc, KeyColumn digestCol DefaultOpClass SortAsc]) []
  (Partial (EBinOp OpEq (EUnqualCol tagCol) (ELit (LitText (pgText "active")))))

idxGinTag : DbObject Ev
idxGinTag = mkTrgmGin ruleIdent ruleTbl tagIdent

idxBtreeTag : DbObject Ev
idxBtreeTag = mkPlainBtree ruleIdent ruleTbl (MkNonEmpty (tagIdent, SortAsc) [(idIdent, SortAsc)])

idxIncOld : DbObject Ev
idxIncOld = mkBtree (namedIdx ruleIdent (ident "IncNodeDoc")) ruleTbl NonUniqueIndex
  (MkNonEmpty (KeyColumn nodeIdCol DefaultOpClass SortAsc) [KeyColumn docIdCol DefaultOpClass SortAsc]) [tagCol] AllRows

idxIncWide : DbObject Ev
idxIncWide = mkBtree (namedIdx ruleIdent (ident "IncWide")) ruleTbl NonUniqueIndex
  (MkNonEmpty (KeyColumn nodeIdCol DefaultOpClass SortAsc)
    [KeyColumn docIdCol DefaultOpClass SortAsc, KeyColumn digestCol DefaultOpClass SortAsc]) [tagCol] AllRows

idxExpr : DbObject Ev
idxExpr = mkBtree (namedIdx ruleIdent (ident "ExprNode")) ruleTbl NonUniqueIndex
  (MkNonEmpty (KeyExpr (EBinOp OpAdd (EUnqualCol nodeIdCol) (ELit (LitInt 1))) DefaultOpClass) []) [] AllRows

idxCustomOp : DbObject Ev
idxCustomOp = mkBtree (namedIdx ruleIdent (ident "OpNode")) ruleTbl NonUniqueIndex
  (MkNonEmpty (KeyColumn nodeIdCol (NamedOpClass (spellIn (UserSchema rt) (UserRelation (ident "custom_ops")))) SortAsc) []) [] AllRows

idxSingleNode : DbObject Ev
idxSingleNode = mkPlainBtree ruleIdent ruleTbl (MkNonEmpty (nodeIdIdent, SortAsc) [])

pureExpandChecks : (0 pg : Pg19Assumed) -> (cat : Catalogue) -> RobustPlan cat -> List (String, Bool)
pureExpandChecks pg cat rp =
  let v1 = baseEnv ++ [DbTable (fullRuleTable []), idxOld]
      v2 = baseEnv ++ [DbTable (fullRuleTable []), idxWide] in
  case draft pg Fresh (freshTarget cat rp AdviceOff "p-v1" v1) noAuthorization of
    Done (Drafted _ _ s1) =>
      let s1Keys = map (.key) (snapshotObjects s1)
          t2 = windowTarget cat rp AdviceOff "p-v2" [contractOf "p-v1"] s1Keys v2 in
      case draft pg (Installed s1) t2 noAuthorization of
        Done d2@(Drafted _ _ s2) =>
          let fs = draftFiles d2
              s2Keys = map (.key) (snapshotObjects s2)
              fCreate = findFileContaining "-- grizzle: no-transaction\nCREATE INDEX CONCURRENTLY \"Rule__nodeId__docId__contentDigest__idx\"" fs
              fDrop = findFileContaining "-- grizzle: no-transaction\nDROP INDEX CONCURRENTLY IF EXISTS \"SubIdx\".\"Rule__nodeId__docId__idx\"" fs
              orderedCreateBeforeDrop = case (fCreate, fDrop) of
                (Just fc, Just fd) => fc < fd
                _ => False
              redraft = draft pg (Installed s2) (windowTarget cat rp AdviceOff "p-v2" [contractOf "p-v1"] s2Keys v2) noAuthorization in
          [ ("AdviceOff pure expand creates wider index CONCURRENTLY strictly before dropping subsumed left-prefix index CONCURRENTLY",
              orderedCreateBeforeDrop && isSequencedOk s1 s2 d2)
          , ("AdviceOff pure expand leaves zero left-prefix duplicate in next snapshot",
              elem (objKey idxWide) s2Keys && not (elem (objKey idxOld) s2Keys))
          , ("AdviceOff pure expand redraft is Unchanged",
              case redraft of { Done Unchanged => True; _ => False }) ]
        _ => [("AdviceOff pure expand drafts cleanly", False)]
    _ => [("AdviceOff pure expand v1 drafts cleanly", False)]

fillExpandChecks : (0 pg : Pg19Assumed) -> (cat : Catalogue) -> RobustPlan cat -> List (String, Bool)
fillExpandChecks pg cat rp =
  let v1 = baseEnv ++ [DbTable threeColRuleTable, idxOld]
      v2 = baseEnv ++ [DbTable fourColRuleTable, idxWide] in
  case draft pg Fresh (freshTarget cat rp AdviceOff "f-v1" v1) noAuthorization of
    Done (Drafted _ _ s1) =>
      let s1Keys = map (.key) (snapshotObjects s1)
          t2 = windowTarget cat rp AdviceOff "f-v2" [contractOf "f-v1"] s1Keys v2 in
      case draft pg (Installed s1) t2 (fillAuth "SubIdx.Rule.contentDigest" (FillText "seed")) of
        Done d2@(Drafted _ _ s2) =>
          let fs = draftFiles d2
              s2Keys = map (.key) (snapshotObjects s2)
              fAddCol = findFileContaining "ADD COLUMN \"contentDigest\"" fs
              fCreate = findFileContaining "-- grizzle: no-transaction\nCREATE INDEX CONCURRENTLY \"Rule__nodeId__docId__contentDigest__idx\"" fs
              fDrop = findFileContaining "-- grizzle: no-transaction\nDROP INDEX CONCURRENTLY IF EXISTS \"SubIdx\".\"Rule__nodeId__docId__idx\"" fs
              strictOrder = case (fAddCol, fCreate, fDrop) of
                (Just fa, Just fc, Just fd) => fa < fc && fc < fd
                _ => False in
          [ ("AdviceOff onlineAlterSegments AddColumn --fill runs ADD COLUMN -> CREATE INDEX CONCURRENTLY -> DROP INDEX CONCURRENTLY",
              strictOrder && isSequencedOk s1 s2 d2 && elem (objKey idxWide) s2Keys && not (elem (objKey idxOld) s2Keys)) ]
        _ => [("AdviceOff onlineAlterSegments AddColumn --fill drafts cleanly", False)]
    _ => [("AdviceOff onlineAlterSegments v1 drafts cleanly", False)]

revDirectionChecks : (0 pg : Pg19Assumed) -> (cat : Catalogue) -> RobustPlan cat -> List (String, Bool)
revDirectionChecks pg cat rp =
  let revOk = case draft pg Fresh (freshTarget cat rp AdviceOff "r-v1" (baseEnv ++ [DbTable (fullRuleTable []), idxRevNarrow])) noAuthorization of
        Done (Drafted _ _ s1) =>
          let s1Keys = map (.key) (snapshotObjects s1)
              t2 = windowTarget cat rp AdviceOff "r-v2" [contractOf "r-v1"] s1Keys (baseEnv ++ [DbTable (fullRuleTable []), idxRevWide]) in
          case draft pg (Installed s1) t2 noAuthorization of
            Done d2@(Drafted _ _ s2) =>
              let fs = draftFiles d2
                  s2Keys = map (.key) (snapshotObjects s2)
                  fCreate = findFileContaining "CREATE INDEX CONCURRENTLY" fs
                  fDrop = findFileContaining "DROP INDEX CONCURRENTLY IF EXISTS" fs in
              (case (fCreate, fDrop) of { (Just fc, Just fd) => fc < fd; _ => False })
                && isSequencedOk s1 s2 d2
                && elem (objKey idxRevWide) s2Keys
                && not (elem (objKey idxRevNarrow) s2Keys)
            _ => False
        _ => False
      mixedKept = case draft pg Fresh (freshTarget cat rp AdviceOff "mx-v1" (baseEnv ++ [DbTable (fullRuleTable []), idxOld])) noAuthorization of
        Done (Drafted _ _ s1) =>
          let s1Keys = map (.key) (snapshotObjects s1)
              t2 = windowTarget cat rp AdviceOff "mx-v2" [contractOf "mx-v1"] s1Keys (baseEnv ++ [DbTable (fullRuleTable []), idxMixedWide]) in
          case draft pg (Installed s1) t2 noAuthorization of
            Done d2@(Drafted _ _ s2) =>
              let sql = concatMap folderFileText (draftFiles d2)
                  s2Keys = map (.key) (snapshotObjects s2) in
              not (isInfixOf "DROP INDEX" sql)
                && elem (objKey idxOld) s2Keys
                && elem (objKey idxMixedWide) s2Keys
            _ => False
        _ => False in
  [ ("AdviceOff exact reverse-scan directions (a ASC, b DESC) -> (a DESC, b ASC, c) drops subsumed index after creation", revOk)
  , ("AdviceOff mixed direction mismatch (a ASC, b ASC) vs (a ASC, b DESC, c) retains predecessor index", mixedKept) ]

tableKeyChecks : (0 pg : Pg19Assumed) -> (cat : Catalogue) -> RobustPlan cat -> List (String, Bool)
tableKeyChecks pg cat rp =
  let pkTable = MkTableObj ruleTbl Logged
        (MkNonEmpty (colOf ruleIdent idIdent (TyBuiltin TInt4))
          [ colOf ruleIdent nodeIdIdent (TyBuiltin TInt4)
          , colOf ruleIdent docIdIdent (TyBuiltin TInt4)
          , colOf ruleIdent digestIdent (TyBuiltin TText) ])
        (pkOf ruleIdent (MkNonEmpty nodeIdIdent [docIdIdent, digestIdent]))
        [] Written FullPages
      pkCoverOk = case draft pg Fresh (freshTarget cat rp AdviceOff "pk-v1" (baseEnv ++ [DbTable pkTable, idxOld])) noAuthorization of
        Done (Drafted _ _ s1) =>
          let s1Keys = map (.key) (snapshotObjects s1)
              t2 = windowTarget cat rp AdviceOff "pk-v2" [contractOf "pk-v1"] s1Keys (baseEnv ++ [DbTable pkTable]) in
          case draft pg (Installed s1) t2 noAuthorization of
            Done d2@(Drafted _ _ s2) =>
              let sql = concatMap folderFileText (draftFiles d2)
                  s2Keys = map (.key) (snapshotObjects s2) in
              isInfixOf "DROP INDEX CONCURRENTLY IF EXISTS \"SubIdx\".\"Rule__nodeId__docId__idx\"" sql
                && isSequencedOk s1 s2 d2
                && not (elem (objKey idxOld) s2Keys)
            _ => False
        _ => False
      onlineUniqueTable = fullRuleTable [plainUnique ruleIdent (ident "RuleNodeDocDig") (MkNonEmpty nodeIdIdent [docIdIdent, digestIdent])]
      uniqueCoverOk = case draft pg Fresh (freshTarget cat rp AdviceOff "uk-v1" (baseEnv ++ [DbTable (fullRuleTable []), idxOld])) noAuthorization of
        Done (Drafted _ _ s1) =>
          let s1Keys = map (.key) (snapshotObjects s1)
              t2 = windowTarget cat rp AdviceOff "uk-v2" [contractOf "uk-v1"] s1Keys (baseEnv ++ [DbTable onlineUniqueTable]) in
          case draft pg (Installed s1) t2 noAuthorization of
            Done d2@(Drafted _ _ s2) =>
              let fs = draftFiles d2
                  s2Keys = map (.key) (snapshotObjects s2)
                  fCreate = findFileContaining "-- grizzle: no-transaction\nCREATE UNIQUE INDEX CONCURRENTLY \"Rule__RuleNodeDocDig__key\"" fs
                  fDrop = findFileContaining "-- grizzle: no-transaction\nDROP INDEX CONCURRENTLY IF EXISTS \"SubIdx\".\"Rule__nodeId__docId__idx\"" fs
                  fAttach = findFileContaining "ADD CONSTRAINT \"Rule__RuleNodeDocDig__key\" UNIQUE USING INDEX \"Rule__RuleNodeDocDig__key\"" fs in
              (case (fCreate, fDrop, fAttach) of { (Just fc, Just fd, Just fa) => fc < fd && fd < fa; _ => False })
                && isSequencedOk s1 s2 d2
                && not (elem (objKey idxOld) s2Keys)
            _ => False
        _ => False
      tempUniqueTable = fullRuleTable [temporalUnique ruleIdent (ident "RuleNodeDuring") nodeIdIdent duringIdent]
      temporalOk = case draft pg Fresh (freshTarget cat rp AdviceOff "tu-v1" (baseEnv ++ [DbTable tempUniqueTable, idxSingleNode])) noAuthorization of
        Done (Drafted _ _ s1) =>
          let s1Keys = map (.key) (snapshotObjects s1)
              t2 = windowTarget cat rp AdviceOff "tu-v2" [contractOf "tu-v1"] s1Keys (baseEnv ++ [DbTable tempUniqueTable]) in
          case draft pg (Installed s1) t2 noAuthorization of
            Done (Restamped s2) => elem (objKey idxSingleNode) (map (.key) (snapshotObjects s2))
            Done d2@(Drafted _ _ s2) =>
              not (isInfixOf "DROP INDEX" (concatMap folderFileText (draftFiles d2)))
                && elem (objKey idxSingleNode) (map (.key) (snapshotObjects s2))
            _ => False
        _ => False in
  [ ("AdviceOff plain PRIMARY KEY (a, b, c) subsumes retained B-tree index (a, b)", pkCoverOk)
  , ("AdviceOff online-added UNIQUE (a, b, c) creates unique index CONCURRENTLY before dropping subsumed (a, b), then attaches constraint", uniqueCoverOk)
  , ("AdviceOff temporal WITHOUT OVERLAPS UNIQUE (GiST) never subsumes B-tree index", temporalOk) ]

adviceOnChecks : (0 pg : Pg19Assumed) -> (cat : Catalogue) -> RobustPlan cat -> List (String, Bool)
adviceOnChecks pg cat rp =
  let v1 = baseEnv ++ [DbTable (fullRuleTable []), idxOld]
      v2 = baseEnv ++ [DbTable (fullRuleTable []), idxWide] in
  case draft pg Fresh (freshTarget cat rp AdviceOn "on-v1" v1) noAuthorization of
    Done (Drafted _ _ s1) =>
      let s1Keys = map (.key) (snapshotObjects s1)
          t2 = windowTarget cat rp AdviceOn "on-v2" [contractOf "on-v1"] s1Keys v2 in
      case draft pg (Installed s1) t2 noAuthorization of
        Done d2@(Drafted _ _ s2) =>
          let sql2 = concatMap folderFileText (draftFiles d2)
              s2Keys = map (.key) (snapshotObjects s2)
              t3 = windowTarget cat rp AdviceOn "on-v2" [] [] v2 in
          [ ("AdviceOn expand retains predecessor index (zero DROP INDEX until --contract)",
              not (isInfixOf "DROP INDEX" sql2)
                && elem (objKey idxOld) s2Keys
                && elem (objKey idxWide) s2Keys
                && isSequencedOk s1 s2 d2)
          , ("AdviceOn --contract closes window and drops predecessor index CONCURRENTLY",
              case draft pg (Installed s2) t3 contracting of
                Done d3@(Drafted _ _ s3) =>
                  let sql3 = concatMap folderFileText (draftFiles d3)
                      s3Keys = map (.key) (snapshotObjects s3) in
                  isInfixOf "-- grizzle: no-transaction\nDROP INDEX CONCURRENTLY IF EXISTS \"SubIdx\".\"Rule__nodeId__docId__idx\"" sql3
                    && isSequencedOk s2 s3 d3
                    && not (elem (objKey idxOld) s3Keys)
                    && elem (objKey idxWide) s3Keys
                _ => False) ]
        _ => [("AdviceOn expand drafts cleanly", False)]
    _ => [("AdviceOn v1 drafts cleanly", False)]

retainedUnderExpand : (0 pg : Pg19Assumed) -> (cat : Catalogue) -> RobustPlan cat -> String -> List (DbObject Ev) -> List (DbObject Ev) -> DbObject Ev -> Bool
retainedUnderExpand pg cat rp tag objs1 objs2 targetOld =
  case draft pg Fresh (freshTarget cat rp AdviceOff (tag ++ "-v1") objs1) noAuthorization of
    Done (Drafted _ _ s1) =>
      let s1Keys = map (.key) (snapshotObjects s1)
          t2 = windowTarget cat rp AdviceOff (tag ++ "-v2") [contractOf (tag ++ "-v1")] s1Keys objs2 in
      case draft pg (Installed s1) t2 noAuthorization of
        Done d2@(Drafted _ _ s2) =>
          not (isInfixOf "DROP INDEX" (concatMap folderFileText (draftFiles d2)))
            && elem (objKey targetOld) (map (.key) (snapshotObjects s2))
        Done (Restamped s2) => elem (objKey targetOld) (map (.key) (snapshotObjects s2))
        _ => False
    _ => False

incWideSubsumesPlain : (0 pg : Pg19Assumed) -> (cat : Catalogue) -> RobustPlan cat -> Bool
incWideSubsumesPlain pg cat rp =
  case draft pg Fresh (freshTarget cat rp AdviceOff "iw-v1" (baseEnv ++ [DbTable (fullRuleTable []), idxOld])) noAuthorization of
    Done (Drafted _ _ s1) =>
      let s1Keys = map (.key) (snapshotObjects s1)
          t2 = windowTarget cat rp AdviceOff "iw-v2" [contractOf "iw-v1"] s1Keys (baseEnv ++ [DbTable (fullRuleTable []), idxIncWide]) in
      case draft pg (Installed s1) t2 noAuthorization of
        Done d2@(Drafted _ _ s2) =>
          let fs = draftFiles d2
              s2Keys = map (.key) (snapshotObjects s2)
              fCreate = findFileContaining "CREATE INDEX CONCURRENTLY" fs
              fDrop = findFileContaining "DROP INDEX CONCURRENTLY IF EXISTS" fs in
          (case (fCreate, fDrop) of { (Just fc, Just fd) => fc < fd; _ => False })
            && isSequencedOk s1 s2 d2
            && not (elem (objKey idxOld) s2Keys)
        _ => False
    _ => False

parserChecks : List (String, Bool)
parserChecks =
  [ ("parseStoredBtreeIndex rejects expression index", noParse (storedOf idxExpr))
  , ("parseStoredBtreeIndex rejects custom opclass index", noParse (storedOf idxCustomOp))
  , ("parseStoredBtreeIndex rejects partial index", noParse (storedOf idxPartOld))
  , ("parseStoredBtreeIndex rejects GIN trigram index", noParse (storedOf idxGinTag))
  , ("parseStoredBtreeIndex parses INCLUDE index with hasInclude = True",
      case parseStoredBtreeIndex (storedOf idxIncOld) of
        Just spec => spec.hasInclude && not spec.isUnique
        Nothing => False) ]

safetyControls : (0 pg : Pg19Assumed) -> (cat : Catalogue) -> RobustPlan cat -> List (String, Bool)
safetyControls pg cat rp =
  [ ("AdviceOff never drops UNIQUE index when wider non-unique B-tree index is added",
      retainedUnderExpand pg cat rp "c-uniq" (baseEnv ++ [DbTable (fullRuleTable []), idxUniqOld]) (baseEnv ++ [DbTable (fullRuleTable []), idxWide]) idxUniqOld)
  , ("AdviceOff never drops partial index when wider non-partial B-tree index is added",
      retainedUnderExpand pg cat rp "c-part-old" (baseEnv ++ [DbTable (fullRuleTable []), idxPartOld]) (baseEnv ++ [DbTable (fullRuleTable []), idxWide]) idxPartOld)
  , ("AdviceOff partial wider index never subsumes non-partial index",
      retainedUnderExpand pg cat rp "c-part-new" (baseEnv ++ [DbTable (fullRuleTable []), idxOld]) (baseEnv ++ [DbTable (fullRuleTable []), idxPartWide]) idxOld)
  , ("AdviceOff never drops GIN trigram index when B-tree index on same column is added",
      retainedUnderExpand pg cat rp "c-gin" (baseEnv ++ [DbTable (fullRuleTable []), idxGinTag]) (baseEnv ++ [DbTable (fullRuleTable []), idxBtreeTag]) idxGinTag)
  , ("AdviceOff never drops INCLUDE index when wider non-INCLUDE index is added",
      retainedUnderExpand pg cat rp "c-inc-old" (baseEnv ++ [DbTable (fullRuleTable []), idxIncOld]) (baseEnv ++ [DbTable (fullRuleTable []), idxWide]) idxIncOld)
  , ("AdviceOff wider INCLUDE B-tree index covers non-INCLUDE prefix index", incWideSubsumesPlain pg cat rp)
  , ("AdviceOff wider index on different table never subsumes index on Rule",
      retainedUnderExpand pg cat rp "c-tbl" (baseEnv ++ [DbTable (fullRuleTable []), DbTable otherRuleTable, idxOld]) (baseEnv ++ [DbTable (fullRuleTable []), DbTable otherRuleTable, idxOtherWide]) idxOld)
  , ("AdviceOff non-prefix column order (docId, nodeId, contentDigest) never subsumes (nodeId, docId)",
      retainedUnderExpand pg cat rp "c-ord" (baseEnv ++ [DbTable (fullRuleTable []), idxOld]) (baseEnv ++ [DbTable (fullRuleTable []), idxDiffOrder]) idxOld) ]

runSuite : (0 pg : Pg19Assumed) -> List (String, Bool)
runSuite pg = case planLocks emptyCat of
  Done rp =>
    pureExpandChecks pg emptyCat rp
      ++ fillExpandChecks pg emptyCat rp
      ++ revDirectionChecks pg emptyCat rp
      ++ tableKeyChecks pg emptyCat rp
      ++ adviceOnChecks pg emptyCat rp
      ++ parserChecks
      ++ safetyControls pg emptyCat rp
  _ => [("empty catalogue plans locks", False)]

export
main : IO ()
main = do
  pg <- assumePg19
  let results = runSuite pg
      failed = filter (not . snd) results
  traverse_ (\(label, ok) => putStrLn ((if ok then "PASS: " else "FAIL: ") ++ label)) results
  case failed of
    [] => putStrLn ("SubsumedIndexCleanupTest: " ++ show (length results) ++ "/" ++ show (length results) ++ " PASS")
    _ => do
      putStrLn ("SubsumedIndexCleanupTest: " ++ show (length failed) ++ " FAILED")
      exitFailure
