||| `grizzle migrate new`'s drafter: an installation's next migration folder and snapshot, from its committed snapshot
||| (or none, a fresh installation) and the objects its accepted schema installs.
|||
||| A folder is one transaction whenever PostgreSQL can execute every change online in one transaction, or a verified
||| sequence of transactions when online safety requires separate boundaries (`CREATE/DROP INDEX CONCURRENTLY` outside a
||| transaction block with `-- grizzle: no-transaction`, or `ADD CONSTRAINT ... FOREIGN KEY ... NOT VALID` followed by
||| `VALIDATE CONSTRAINT` in a subsequent transaction with `-- grizzle: new-transaction` so `ShareRowExclusiveLock` is
||| released before the validating scan, or row-touching statements — `CheckLaw`, `FilledBy` scanning existing tables,
||| and `CallProgram` — separated from catalog-only traffic-stopping DDL on existing relations such as empty-child FKs,
||| `CREATE POLICY` / `ENABLE ROW LEVEL SECURITY`, `DropConstraint`, `ReplaceView`, and traffic-stopping drops). What
||| `Drafted` holds (`NonEmpty (Transaction ev)`) is literally what `Migrate.Verified` proves
||| (the lock gate, the views' identity and the roles, against the previous and next snapshots) and what `draftFiles`
||| prints. Its order is derived, never chosen per case: online indexes on live tables, online two-step foreign keys on
||| live tables, every creation each after what its CREATE resolves, in-place alters, data steps and law checks, then
||| every drop, dependents first (an index or foreign key of a dropped table goes with its table). A change that still
||| fails the lock gate is refused where the gate finds it, typed.
|||
||| A table the committed snapshot holds and the next does not loses its rows: it is dropped only when the author's
||| authorization names it (`--drop`, GZ1001 otherwise), and an authorization entry the plan never uses is refused.
||| Not drafted yet, each refused GZ0090 where it stands, never guessed: an object changed under its own key (a table gaining a
||| column, a retyped domain), an object replaced under its key by one of another kind, a rename, and a drop that a
||| content-addressed object of the next snapshot still depends on. A content-addressed object the next schema no longer
||| names is released, dropped in the folder, unless the next snapshot keeps it (`nextObjects`): the window does, while
||| the folder keeps a generation that uses it serving beside (a later folder drafted with `--contract` retires that
||| generation, and applies once its deployments' leases have drained, GZ0918 before); another installation's committed
||| objects do, while they read it; and a table always, since it holds rows.
module Grizzle.Migrate.Draft

import Decidable.Equality
import Data.DPair
import Data.List
import Data.List1
import Data.List.Quantifiers
import Data.String
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.PgAxiom
import Grizzle.Json
import Grizzle.Refusal
import Grizzle.Encoding.Sha256
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Grizzle.Ddl.Object
import Grizzle.Ddl.Role
import Grizzle.Ddl.Function
import Grizzle.Ddl.Key
import Grizzle.Ddl.Graph
import Grizzle.Ddl.Codec
import Grizzle.Ddl.Print
import Grizzle.Ddl.Drop
import Grizzle.Ddl.ConstraintName
import Grizzle.Ddl.Objects
import Grizzle.Ddl.Alter
import Grizzle.Ddl.Law
import Grizzle.Sql.Print
import Grizzle.Ddl.Outcomes
import public Grizzle.Ddl.Snapshot
import public Grizzle.Desc.Ast
import public Grizzle.Desc.History
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.Robust
import Grizzle.Migrate.Locks
import Grizzle.Migrate.Graph
import Grizzle.Migrate.Gate
import Grizzle.Migrate.Verified
import Grizzle.Migrate.Auth
import Grizzle.Migrate.Kinds
import Grizzle.Migrate.Sequence
import Grizzle.Migrate.Sequencing
import Grizzle.Migrate.Steps
import Grizzle.Migrate.AdminFunctions

%default total

-- The inputs --------------------------------------------------------------------------------------------------------

||| What the accepted schema compiles to: the installation's root, the description it was compiled from, the plan-advice
||| mode, its installation contract (every login's member), the committed generation's contract when it serves another
||| one (the predecessor its draft keeps adjacent or retires: Migrate.Draft.place; Migrate.Coordinated reads it as its
||| window), every object it installs, its program catalogue, the lock plan proved for it (Analysis.Robust), the
||| committed generation's plan and object keys (`Committed`, for skew-window object release), its codebook (the checked
||| installation's), and the laws no FOREIGN KEY checks that the target and the committed generation hold
||| (Lower.LawCheck).
public export
data Committed : Type where
  NothingCommitted : Committed
  ||| The committed generation's object keys (its own target's, never those it only kept), so the window keeps exactly
  ||| one generation's content-addressed objects.
  ||| `readByOthers`: the keys other installations' committed objects depend on (a publisher's source views their barrier
  ||| views read), which this installation never releases while they are read.
  ||| `earlierRecorded`: recorded lock plans of earlier accepted generations (chain ancestors and immediate predecessor),
  ||| keyed by contract digest, so a breaking retirement of the committed generation keeps every earlier accepted
  ||| contract formally proved lock-compatible (`checkAcross == RunsTogether`) while retiring any conflicting or unproved
  ||| one.
  CommittedPlan : (named : List ObjKey) -> (readByOthers : List ObjKey)
               -> (earlierRecorded : TotalMap Digest RecordedGeneration) -> Committed

||| A co-bundled publisher's table `SET SCHEMA` relocation (`oldQual` -> `newSchema`) or in-place column rename
||| (`tableKey`, `fromCol` -> `toCol`), propagated into co-bundled consumers so cross-installation `KForeignKey`
||| objects whose target table or referenced column PostgreSQL updates automatically by OID/`attnum` diff unchanged
||| (zero DDL on the consumer, zero `GZ0090`, zero `BesideSchemaMoved`).
public export
data ForeignTableMove : Type where
  MkForeignTableMove    : (oldQual : QualIdent) -> (newSchema : SqlIdent) -> (oldKey : ObjKey) -> (newKey : ObjKey) -> ForeignTableMove
  MkForeignColumnRename : (tableKey : ObjKey) -> (fromCol : String) -> (toCol : String) -> ForeignTableMove

public export
record Target (0 ev : Evidence) where
  constructor MkTarget
  root        : RootName
  description : SemanticDesc
  expanded    : SemanticDesc
  adviceMode  : AdviceMode
  contract    : InstallationContract
  retained    : List InstallationContract
  objects     : List (DbObject ev)
  catalogue   : Catalogue
  locks       : RobustPlan catalogue
  committed   : Committed
  codebook    : Codebook
  ||| The laws no FOREIGN KEY checks that the target holds (Lower.LawCheck), and the ones the committed generation held:
  ||| a law the target holds and the committed generation did not (by its name and its query) is checked over the rows
  ||| the folder's tables hold (Ddl.Alter CheckLaw).
  laws         : List LawCheck
  heldLaws     : List LawCheck
  ||| Co-bundled publishers' table `SET SCHEMA` relocations (empty for standalone drafts or fresh installations).
  foreignMoves : List ForeignTableMove

||| The schema's own objects (Ddl.Objects) as the objects an installation holds: its schemas, domains, tables, foreign
||| keys and indexes.
export
schemaDbObjects : SchemaObjects -> List (DbObject ev)
schemaDbObjects s =
  map DbSchema s.schemas ++ map DbDomain s.domains ++ map sumDbObject s.sums ++ map DbTable s.tables
    ++ map DbForeignKey s.foreignKeys ++ map DbIndex s.indexes

-- The draft ---------------------------------------------------------------------------------------------------------

||| One file of a migration folder: its name (one path segment) and its statements' text. Made only by printing a
||| drafted plan (`draftFiles`).
export
record FolderFile where
  constructor MkFolderFile
  fileName : String
  fileText : String

||| A folder file's name.
export
folderFileName : FolderFile -> String
folderFileName = fileName

||| A folder file's text.
export
folderFileText : FolderFile -> String
folderFileText = fileText

||| The objects the previous snapshot holds, with v1 internals projected to v2 (matching the post-format-migration
||| database state that `grizzle migrate` establishes before any pending folder runs).
public export
previousObjects : History Snapshot -> List StoredObject
previousObjects Fresh = []
previousObjects (Installed s) = upgradeInternalsV1ToV2 (snapshotRoot s) (snapshotAdviceMode s) (snapshotObjects s)

-- Zero-copy SET SCHEMA relocation helpers ------------------------------------------------------------------------------

data MoveKind = MoveKindDomain | MoveKindComposite | MoveKindTable

Eq MoveKind where
  MoveKindDomain == MoveKindDomain = True
  MoveKindComposite == MoveKindComposite = True
  MoveKindTable == MoveKindTable = True
  _ == _ = False

record SchemaMove where
  constructor MkSchemaMove
  moveKind  : MoveKind
  oldQual   : QualIdent
  newSchema : SqlIdent
  oldKey    : ObjKey
  newKey    : ObjKey

moveChangeOf : SchemaMove -> DdlChange ev
moveChangeOf (MkSchemaMove MoveKindDomain q s _ _)    = MoveDomainToSchema q s
moveChangeOf (MkSchemaMove MoveKindComposite q s _ _) = MoveTypeToSchema q s
moveChangeOf (MkSchemaMove MoveKindTable q s _ _)     = MoveToSchema q s

quoteIdentSql : String -> String
quoteIdentSql s = pack ('"' :: concatMap (\c => if c == '"' then ['"', '"'] else [c]) (unpack s) ++ ['"'])

-- Two-level substitution map: quoted old schema -> (quoted old ident -> quoted replacement pair).
-- Checking the small outer map (moved schemas only) skips non-moved `"alias"."col"` pairs before
-- scanning the second identifier.
SubstMap : Type
SubstMap = TotalMap String (TotalMap String String)

buildSubstMap : List (String, String, String) -> SubstMap
buildSubstMap = foldl (\m, (oldSch, oldNm, repl) =>
  insertWithMap (\_, inner => insertMap oldNm repl inner) oldSch (singletonMap oldNm repl) m) emptyMap

isSqlWordChar : Char -> Bool
isSqlWordChar c = (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '_' || c == '$'

isSqlBareStart : Char -> Bool
isSqlBareStart c = (c >= 'a' && c <= 'z') || c == '_'

scanBareIdentEnd : String -> Int -> Int -> Int
scanBareIdentEnd s n start =
  if start >= n then n else go (cast {to = Nat} (n - start)) start
  where
    go : Nat -> Int -> Int
    go Z k = k
    go (S f) k =
      if k >= n then n
      else if isSqlWordChar (strCharAt s k) then go f (k + 1)
      else k

startsWithStr : String -> String -> Bool
startsWithStr pre s =
  let np = prim__strLength pre
      ns = prim__strLength s in
  if np > ns then False else go (cast {to = Nat} np) np 0
  where
    go : Nat -> Int -> Int -> Bool
    go Z _ _ = True
    go (S f) np i = if i >= np then True else if strCharAt pre i == strCharAt s i then go f np (i + 1) else False

-- Scan past a double-quoted SQL identifier starting at `start` (`strCharAt s start == '"'`),
-- returning the index immediately after the closing `"`, handling doubled `""` escapes.
scanQuotedIdentEnd : String -> Int -> Int -> Lookup Int
scanQuotedIdentEnd s n start =
  let j = start + 1 in
  if j >= n then Missing else go (cast {to = Nat} (n - j)) j
  where
    go : Nat -> Int -> Lookup Int
    go Z _ = Missing
    go (S f) k =
      if k >= n then Missing
      else if strCharAt s k == '"' then
        if k + 1 < n && strCharAt s (k + 1) == '"'
          then go f (k + 2)
          else Found (k + 1)
      else go f (k + 1)

-- Skip past a single-quoted SQL literal whose content begins at `start` (just after opening `'`),
-- handling `''` and (when `esq` is True, for `E'...'`) backslash escapes `\\` / `\'`.
skipSingleQuotedEnd : Bool -> String -> Int -> Int -> Int
skipSingleQuotedEnd esq s n start =
  if start >= n then n else go (cast {to = Nat} (n - start)) start
  where
    go : Nat -> Int -> Int
    go Z _ = n
    go (S f) k =
      if k >= n then n
      else let c = strCharAt s k in
        if esq && c == '\\' then go f (k + 2)
        else if c == '\'' then
          if k + 1 < n && strCharAt s (k + 1) == '\''
            then go f (k + 2)
            else k + 1
        else go f (k + 1)

-- Single-pass O(L log M) replacement of quoted `"OldSchema"."Name"` SQL pairs using `SubstMap`.
-- Returns `s` untouched with zero allocation when no substitution matches.
replaceSqlAll : SubstMap -> String -> String
replaceSqlAll substMap s =
  if mapSize substMap == 0 then s
  else
    let n = prim__strLength s in
    if n == 0 then s
    else go (cast {to = Nat} n) n 0 0 []
  where
    finish : Int -> Int -> List String -> String
    finish n runStart acc =
      if runStart == 0 then s
      else fastConcat (reverse (if runStart < n then prim__strSubstr runStart (n - runStart) s :: acc else acc))

    go : Nat -> Int -> Int -> Int -> List String -> String
    go Z n _ runStart acc = finish n runStart acc
    go (S f) n i runStart acc =
      if i >= n then finish n runStart acc
      else let c = strCharAt s i in
        if c == '"' then
          case scanQuotedIdentEnd s n i of
            Missing => finish n runStart acc
            Found end1 =>
              if end1 + 1 < n && strCharAt s end1 == '.' then
                let nextC = strCharAt s (end1 + 1) in
                if nextC == '"' then
                  let schQ = prim__strSubstr i (end1 - i) s in
                  case lookupMap schQ substMap of
                    Missing => go f n (end1 + 1) runStart acc
                    Found inner => case scanQuotedIdentEnd s n (end1 + 1) of
                      Missing => finish n runStart acc
                      Found end2 =>
                        let nmQ = prim__strSubstr (end1 + 1) (end2 - (end1 + 1)) s in
                        case lookupMap nmQ inner of
                          Missing => go f n (end1 + 1) runStart acc
                          Found repl =>
                            let acc1 = if i > runStart then prim__strSubstr runStart (i - runStart) s :: acc else acc in
                            go f n end2 end2 (repl :: acc1)
                else if isSqlBareStart nextC then
                  let schQ = prim__strSubstr i (end1 - i) s in
                  case lookupMap schQ substMap of
                    Missing => go f n (scanBareIdentEnd s n (end1 + 1)) runStart acc
                    Found inner =>
                      let end2 = scanBareIdentEnd s n (end1 + 1)
                          nmBare = prim__strSubstr (end1 + 1) (end2 - (end1 + 1)) s in
                      case lookupMap nmBare inner of
                        Missing => go f n end2 runStart acc
                        Found repl =>
                          let acc1 = if i > runStart then prim__strSubstr runStart (i - runStart) s :: acc else acc in
                          go f n end2 end2 (repl :: acc1)
                else go f n end1 runStart acc
              else go f n end1 runStart acc
        else if c == '\'' then
          go f n (skipSingleQuotedEnd False s n (i + 1)) runStart acc
        else if (c == 'E' || c == 'e') && i + 1 < n && strCharAt s (i + 1) == '\''
                && (i == 0 || not (isSqlWordChar (strCharAt s (i - 1)))) then
          go f n (skipSingleQuotedEnd True s n (i + 2)) runStart acc
        else go f n (i + 1) runStart acc

-- Find the first index >= `start` in `s` where `needle` occurs as an exact substring, skipping single-quoted literals.
findSubstrFrom : String -> String -> Int -> Maybe Int
findSubstrFrom needle s start =
  let ns = prim__strLength s
      nn = prim__strLength needle in
  if nn == 0 then Just start
  else if start < 0 || start + nn > ns then Nothing
  else go (cast {to = Nat} (ns - start)) ns nn start
  where
    matchesAt : Int -> Int -> Bool
    matchesAt nn pos = goM (cast {to = Nat} nn) nn 0
      where
        goM : Nat -> Int -> Int -> Bool
        goM Z _ _ = True
        goM (S f) m k = if k >= m then True else if strCharAt needle k == strCharAt s (pos + k) then goM f m (k + 1) else False

    go : Nat -> Int -> Int -> Int -> Maybe Int
    go Z _ _ _ = Nothing
    go (S f) ns nn i =
      if i + nn > ns then Nothing
      else if matchesAt nn i then Just i
      else let c = strCharAt s i in
        if c == '\'' then go f ns nn (skipSingleQuotedEnd False s ns (i + 1))
        else if (c == 'E' || c == 'e') && i + 1 < ns && strCharAt s (i + 1) == '\''
                && (i == 0 || not (isSqlWordChar (strCharAt s (i - 1))))
          then go f ns nn (skipSingleQuotedEnd True s ns (i + 2))
        else go f ns nn (i + 1)

-- Replace unqualified double-quoted SQL column identifiers `"oldCol"` -> `"newCol"` in `s` using `colMap`,
-- skipping single-quoted literals (`'...'` and `E'...'`), dot-adjacent identifiers (schema/table/field qualifiers),
-- and identifiers immediately followed by `(`. Returns `s` untouched with zero allocation when nothing matches.
replaceQuotedColIdents : TotalMap String String -> String -> String
replaceQuotedColIdents colMap s =
  if mapSize colMap == 0 then s
  else
    let n = prim__strLength s in
    if n == 0 then s
    else go (cast {to = Nat} n) n 0 0 []
  where
    finish : Int -> Int -> List String -> String
    finish n runStart acc =
      if runStart == 0 then s
      else fastConcat (reverse (if runStart < n then prim__strSubstr runStart (n - runStart) s :: acc else acc))

    go : Nat -> Int -> Int -> Int -> List String -> String
    go Z n _ runStart acc = finish n runStart acc
    go (S f) n i runStart acc =
      if i >= n then finish n runStart acc
      else let c = strCharAt s i in
        if c == '"' then
          case scanQuotedIdentEnd s n i of
            Missing => finish n runStart acc
            Found end1 =>
              let prevDot = i > 0 && strCharAt s (i - 1) == '.'
                  nextDot = end1 < n && strCharAt s end1 == '.'
                  nextCall = end1 < n && strCharAt s end1 == '(' in
              if prevDot || nextDot || nextCall then go f n end1 runStart acc
              else
                let inner = prim__strSubstr (i + 1) (end1 - i - 2) s in
                case lookupMap inner colMap of
                  Missing => go f n end1 runStart acc
                  Found repl =>
                    let acc1 = if i > runStart then prim__strSubstr runStart (i - runStart) s :: acc else acc in
                    go f n end1 end1 (quoteIdentSql repl :: acc1)
        else if c == '\'' then
          go f n (skipSingleQuotedEnd False s n (i + 1)) runStart acc
        else if (c == 'E' || c == 'e') && i + 1 < n && strCharAt s (i + 1) == '\''
                && (i == 0 || not (isSqlWordChar (strCharAt s (i - 1)))) then
          go f n (skipSingleQuotedEnd True s n (i + 2)) runStart acc
        else go f n (i + 1) runStart acc

-- Replace unqualified column identifiers in the slice of `s` starting immediately after the first occurrence of `marker`.
rewriteAfterMarker : String -> TotalMap String String -> String -> String
rewriteAfterMarker marker colMap s =
  if mapSize colMap == 0 then s
  else case findSubstrFrom marker s 0 of
    Nothing => s
    Just pos =>
      let splitAt = pos + prim__strLength marker
          head = prim__strSubstr 0 splitAt s
          tail = prim__strSubstr splitAt (prim__strLength s - splitAt) s
          tail' = replaceQuotedColIdents colMap tail in
      if tail' == tail then s else head ++ tail'

-- Rewrite the child column list (`FOREIGN KEY (...)`) with `childMap` and the parent column list
-- (`REFERENCES <parent> (...)`) with `parentMap` in a canonical `ALTER TABLE ... ADD CONSTRAINT ... FOREIGN KEY` statement.
rewriteFkStmt : TotalMap String String -> TotalMap String String -> String -> String
rewriteFkStmt childMap parentMap s =
  if mapSize childMap == 0 && mapSize parentMap == 0 then s
  else
    let fkMark = " FOREIGN KEY ("
        refMark = ") REFERENCES " in
    case findSubstrFrom fkMark s 0 of
      Nothing => s
      Just pFk =>
        let childStart = pFk + prim__strLength fkMark in
        case findSubstrFrom refMark s childStart of
          Nothing => s
          Just pRef =>
            let childCols = prim__strSubstr childStart (pRef - childStart) s
                childCols' = replaceQuotedColIdents childMap childCols
                afterRef = pRef + prim__strLength refMark in
            case findSubstrFrom "(" s afterRef of
              Nothing => s
              Just pOpen =>
                let parentStart = pOpen + 1 in
                case findSubstrFrom ")" s parentStart of
                  Nothing => s
                  Just pClose =>
                    let parentCols = prim__strSubstr parentStart (pClose - parentStart) s
                        parentCols' = replaceQuotedColIdents parentMap parentCols in
                    if childCols' == childCols && parentCols' == parentCols then s
                    else prim__strSubstr 0 childStart s
                           ++ childCols'
                           ++ prim__strSubstr pRef (parentStart - pRef) s
                           ++ parentCols'
                           ++ prim__strSubstr pClose (prim__strLength s - pClose) s

renameCatalogWith : TotalMap String String -> CatalogName -> CatalogName
renameCatalogWith colMap c = case lookupMap (catalogText c) colMap of
  Found t => case readCatalogName t of
    Found cn => cn
    Missing => c
  Missing => c

sortDedupKeys : List ObjKey -> List ObjKey
sortDedupKeys ks = mapKeys (foldl (\m, k => insertMap k () m) emptyMap ks)

||| Detect every installed user-schema table of an installation whose logical layer moved to a different
||| physical PostgreSQL schema between `previous` and `targetDesc` and still exists as a `DbTable` in `ownObjs`.
||| Runs in O(|tables| + |prevSnap|) with zero `storedOf` rendering.
export
detectTableMoves : History Snapshot -> SemanticDesc -> List (DbObject ev) -> List ForeignTableMove
detectTableMoves Fresh _ _ = []
detectTableMoves (Installed prevSnap) targetDesc ownObjs =
  let prevDesc = snapshotDesc prevSnap
      oldPgOf = foldl (\m, s => insertMap s.name.text (pgSchemaTextOf prevDesc s.name.text) m)
                  (the (TotalMap String String) emptyMap) (neToList (layerList prevDesc))
      oldTableKeys = foldl (\m, o => case o.kind of { KTable => insertMap o.key () m; _ => m })
                       (the (TotalMap ObjKey ()) emptyMap) (snapshotObjects prevSnap)
      newTableKeys = foldl (\m, o => case o of { DbTable t => insertMap (typeRelKey t.name) () m; _ => m })
                       (the (TotalMap ObjKey ()) emptyMap) ownObjs in
  concatMap (layerTableMoves oldPgOf oldTableKeys newTableKeys) (neToList (layerList targetDesc))
  where
    checkTableMove : TotalMap ObjKey () -> TotalMap ObjKey () -> IdentName -> IdentName -> String -> List ForeignTableMove
    checkTableMove oldTableKeys newTableKeys oldSch newSch declName = case identName declName of
      NotIdentName _ => []
      IsIdentName declU =>
        let oldQ = spellIn (UserSchema oldSch) (UserRelation declU)
            newS = spell (UserSchema newSch)
            oldK = typeRelKey oldQ
            newK = typeRelKey (MkQualIdent newS oldQ.name) in
        if memberMap oldK oldTableKeys && memberMap newK newTableKeys
          then [MkForeignTableMove oldQ newS oldK newK]
          else []

    layerTableMoves : TotalMap String String -> TotalMap ObjKey () -> TotalMap ObjKey () -> SchemaDesc -> List ForeignTableMove
    layerTableMoves oldPgOf oldTableKeys newTableKeys s =
      let newPg = pgSchemaTextOf targetDesc s.name.text in
      case lookupMap s.name.text oldPgOf of
        Missing => []
        Found oldPg =>
          if oldPg == newPg then []
          else case (identName oldPg, identName newPg) of
            (IsIdentName oldU, IsIdentName newU) =>
              concatMap (\r => checkTableMove oldTableKeys newTableKeys oldU newU r.name.text) s.relations
            _ => []

||| Detect every installed user-schema table column of an installation renamed in `renames` (so co-bundled consumers
||| holding a `KForeignKey` onto that table project their referenced column names unchanged with zero DDL).
export
detectForeignColumnRenames : History Snapshot -> List (DbObject ev) -> List RenameEntry -> List ForeignTableMove
detectForeignColumnRenames Fresh _ _ = []
detectForeignColumnRenames _ _ [] = []
detectForeignColumnRenames (Installed prevSnap) ownObjs renames =
  let oldTbls = foldl (\m, o => case o of
        MkStoredObject k@(TypeRelKey q) KTable _ _ _ (TableParts _ cols _ _ _) _ _ _ =>
          insertMap (catalogText q.schema, catalogText q.name) (k, map (catalogText . (.name)) (neToList cols)) m
        _ => m) (the (TotalMap (String, String) (ObjKey, List String)) emptyMap) (snapshotObjects prevSnap)
      newTbls = foldl (\m, o => case o of
        DbTable t =>
          insertMap (identText t.name.schema, identText t.name.name) (typeRelKey t.name, map (identText . columnName) (neToList t.columns)) m
        _ => m) (the (TotalMap (String, String) (ObjKey, List String)) emptyMap) ownObjs in
  concatMap (\e => case e.target of
    RenameColumnTo rel fromStr toStr =>
      let pair = (rel.schema.schemaText, rel.name.userNameText) in
      case (lookupMap pair oldTbls, lookupMap pair newTbls) of
        (Found (kOld, oldCols), Found (kNew, newCols)) =>
          if kOld == kNew && elem fromStr oldCols && elem toStr newCols
            then [MkForeignColumnRename kNew fromStr toStr]
            else []
        _ => []
    RenameRelationTo _ _ => []) renames

||| Project the post-move image of `olds` after co-bundled publishers execute `foreignMoves`
||| (`ALTER TABLE ... SET SCHEMA` and `ALTER TABLE ... RENAME COLUMN`): updates only `KForeignKey` objects whose
||| `deps` reference a moved or column-renamed foreign table, rewriting their referenced table `deps`, column pairs,
||| and SQL spellings. Reduces definitionally to `olds` when `foreignMoves` is empty.
public export
applyForeignTableMoves : List ForeignTableMove -> List StoredObject -> List StoredObject
applyForeignTableMoves [] olds = olds
applyForeignTableMoves fmoves olds =
  let keyMap = mapFromList (concatMap (\m => case m of
        MkForeignTableMove _ _ ok nk => [(ok, nk)]
        MkForeignColumnRename _ _ _ => []) fmoves)
      substMap = buildSubstMap (concatMap (\m => case m of
        MkForeignTableMove (MkQualIdent oldSch oldNm) newS _ _ =>
          [( quoteIdentSql (identText oldSch)
           , quoteIdentSql (identText oldNm)
           , quoteIdentSql (identText newS) ++ "." ++ quoteIdentSql (identText oldNm) )]
        MkForeignColumnRename _ _ _ => []) fmoves)
      colMaps = foldl (\m, fm => case fm of
        MkForeignColumnRename tk f t =>
          insertWithMap (\_, inner => insertMap f t inner) tk (singletonMap f t) m
        MkForeignTableMove _ _ _ _ => m) (the (TotalMap ObjKey (TotalMap String String)) emptyMap) fmoves in
  map (relocateFk keyMap substMap colMaps) olds
  where
    relocateFk : TotalMap ObjKey ObjKey -> SubstMap -> TotalMap ObjKey (TotalMap String String) -> StoredObject -> StoredObject
    relocateFk keyMap substMap colMaps o@(MkStoredObject (ConstraintKey childQ conNm) KForeignKey deps stmts dropSql (ForeignKeyParts ps) own naming _) =
      let moved = any (\d => memberMap d keyMap) deps
          newDeps = if moved then sortDedupKeys (map (\d => case lookupMap d keyMap of { Found k' => k'; Missing => d }) deps) else deps
          stmts1 = if moved then neMap (replaceSqlAll substMap) stmts else stmts
          drop1 = if moved then replaceSqlAll substMap dropSql else dropSql
          childKey = TypeRelKey childQ
          parentKey = case filter (\d => isRelation d && d /= childKey) newDeps of
                        (p :: _) => p
                        [] => childKey
          pMap = case lookupMap parentKey colMaps of
                   Found cm => cm
                   Missing => emptyMap in
      if mapSize pMap == 0 then
        if moved then MkStoredObject (ConstraintKey childQ conNm) KForeignKey newDeps stmts1 drop1 (ForeignKeyParts ps) own naming Refl else o
      else
        let newPs = neMap (\(c, p) => (c, renameCatalogWith pMap p)) ps
            newStmts = neMap (rewriteFkStmt emptyMap pMap) stmts1 in
        MkStoredObject (ConstraintKey childQ conNm) KForeignKey newDeps newStmts drop1 (ForeignKeyParts newPs) own naming Refl
    relocateFk _ _ _ o = o

||| Detect every installed user-schema domain, composite type, or table whose logical layer moved to a different
||| physical PostgreSQL schema between `previous` and `targetDesc`, ordered domains -> composites -> tables.
detectSchemaMoves : History Snapshot -> SemanticDesc -> List StoredObject -> List StoredObject -> List SchemaMove
detectSchemaMoves Fresh _ _ _ = []
detectSchemaMoves (Installed prevSnap) targetDesc olds news =
  let prevDesc = snapshotDesc prevSnap
      oldPgOf = foldl (\m, s => insertMap s.name.text (pgSchemaTextOf prevDesc s.name.text) m)
                  (the (TotalMap String String) emptyMap) (neToList (layerList prevDesc))
      oldByKey = mapFromList (map (\o => (o.key, o)) olds)
      newByKey = mapFromList (map (\o => (o.key, o)) news)
      raw = concatMap (layerMoves oldPgOf oldByKey newByKey) (neToList (layerList targetDesc))
      doms = filter (\m => m.moveKind == MoveKindDomain) raw
      comps = filter (\m => m.moveKind == MoveKindComposite) raw
      tbls = filter (\m => m.moveKind == MoveKindTable) raw in
  doms ++ comps ++ tbls
  where
    qualKeys : IdentName -> IdentName -> IdentName -> (QualIdent, SqlIdent, ObjKey, ObjKey)
    qualKeys oldSch newSch decl =
      let oldQ = spellIn (UserSchema oldSch) (UserRelation decl)
          newS = spell (UserSchema newSch)
          oldK = typeRelKey oldQ
          newK = typeRelKey (MkQualIdent newS oldQ.name) in
      (oldQ, newS, oldK, newK)

    checkMove : TotalMap ObjKey StoredObject -> TotalMap ObjKey StoredObject -> IdentName -> IdentName -> String
             -> List SchemaMove
    checkMove oldByKey newByKey oldSch newSch declName = case identName declName of
      NotIdentName _ => []
      IsIdentName declU =>
        let (oldQ, newS, oldK, newK) = qualKeys oldSch newSch declU in
        case (lookupMap oldK oldByKey, lookupMap newK newByKey) of
          (Found o, Found n) => case (o.kind, n.kind) of
            (KDomain, KDomain)       => [MkSchemaMove MoveKindDomain oldQ newS oldK newK]
            (KComposite, KComposite) => [MkSchemaMove MoveKindComposite oldQ newS oldK newK]
            (KTable, KTable)         => [MkSchemaMove MoveKindTable oldQ newS oldK newK]
            _ => []
          _ => []

    layerMoves : TotalMap String String -> TotalMap ObjKey StoredObject -> TotalMap ObjKey StoredObject -> SchemaDesc -> List SchemaMove
    layerMoves oldPgOf oldByKey newByKey s =
      let newPg = pgSchemaTextOf targetDesc s.name.text in
      case lookupMap s.name.text oldPgOf of
        Missing => []
        Found oldPg =>
          if oldPg == newPg then []
          else case (identName oldPg, identName newPg) of
            (IsIdentName oldU, IsIdentName newU) =>
              concatMap (\r => checkMove oldByKey newByKey oldU newU r.name.text) s.refinements
                ++ concatMap (\e => checkMove oldByKey newByKey oldU newU e.name.text) s.enumerations
                ++ concatMap (\sm => checkMove oldByKey newByKey oldU newU sm.name.text) s.sums
                ++ concatMap (\r => checkMove oldByKey newByKey oldU newU r.name.text) s.relations
            _ => []

||| Distinct `(oldPgSchema, newPgSchema)` moves affecting at least one installed domain, composite, or table in
||| `prevSnap` — every such move retires the committed generation's SQL referencing `oldPgSchema`.
export
schemaMoveConflicts : Snapshot -> SemanticDesc -> List StoredObject -> List BesideConflict
schemaMoveConflicts prevSnap targetDesc olds =
  let prevDesc = snapshotDesc prevSnap
      oldPgOf = foldl (\m, s => insertMap s.name.text (pgSchemaTextOf prevDesc s.name.text) m)
                  (the (TotalMap String String) emptyMap) (neToList (layerList prevDesc))
      oldByKey = mapFromList (map (\o => (o.key, o)) olds)
      pairs = concatMap (layerPairs oldPgOf oldByKey) (neToList (layerList targetDesc)) in
  map (\(f, t) => BesideSchemaMoved f t) (dedupPairs [] pairs)
  where
    hasInstalled : TotalMap ObjKey StoredObject -> String -> String -> Bool
    hasInstalled oldByKey sch decl = case (readCatalogName sch, readCatalogName decl) of
      (Found sCat, Found dCat) => case lookupMap (TypeRelKey (MkQualCatalog sCat dCat)) oldByKey of
        Found o => case o.kind of
          KTable     => True
          KDomain    => True
          KComposite => True
          _          => False
        Missing => False
      _ => False

    layerPairs : TotalMap String String -> TotalMap ObjKey StoredObject -> SchemaDesc -> List (String, String)
    layerPairs oldPgOf oldByKey s =
      let newPg = pgSchemaTextOf targetDesc s.name.text in
      case lookupMap s.name.text oldPgOf of
        Missing => []
        Found oldPg =>
          if oldPg == newPg then []
          else
            let decls = map (.name.text) s.refinements ++ map (.name.text) s.enumerations
                          ++ map (.name.text) s.sums ++ map (.name.text) s.relations in
            if any (hasInstalled oldByKey oldPg) decls then [(oldPg, newPg)] else []

    dedupPairs : List (String, String) -> List (String, String) -> List (String, String)
    dedupPairs _ [] = []
    dedupPairs seen (p :: ps) = if elem p seen then dedupPairs seen ps else p :: dedupPairs (p :: seen) ps

||| Column renames in `auth.renames` that rename an installed column of `prevSnap` still referenced by a committed
||| object in `olds` (column grant, function, write function, view, or index under `AdviceOn`): every such rename
||| retires the committed generation's SQL referencing the old column name.
export
columnRenameConflicts : Snapshot -> List (DbObject ev) -> MigrationAuth -> List StoredObject -> List BesideConflict
columnRenameConflicts prevSnap targetObjs auth olds = case auth.renames of
  [] => []
  renames =>
    let oldTbls = foldl (\m, o => case o of
          MkStoredObject k@(TypeRelKey q) KTable _ _ _ (TableParts _ cols _ _ _) _ _ _ =>
            insertMap (catalogText q.schema, catalogText q.name) (k, q, map (catalogText . (.name)) (neToList cols)) m
          _ => m) (the (TotalMap (String, String) (ObjKey, QualCatalog, List String)) emptyMap) olds
        newTbls = foldl (\m, o => case o of
          DbTable t =>
            insertMap (identText t.name.schema, identText t.name.name) (map (identText . columnName) (neToList t.columns)) m
          _ => m) (the (TotalMap (String, String) (List String)) emptyMap) targetObjs
        adviceOn = case snapshotAdviceMode prevSnap of { AdviceOn => True; AdviceOff => False }
        sameRel = \a : QualName, b : QualName => a.schema == b.schema && a.name == b.name
        usesCol = \tk : ObjKey, tqCat : QualCatalog, colStr : String, o : StoredObject =>
          case o of
            MkStoredObject (GrantObjKey (ColumnKey _ _ q c)) KGrant _ _ _ _ _ _ _ =>
              q == tqCat && catalogText c == colStr
            _ => if any (== tk) o.deps then case o.kind of
                   KWriteFunction => isInfixOf ("\"" ++ colStr ++ "\"") (concat (neToList o.statements))
                   KFunction      => isInfixOf ("\"" ++ colStr ++ "\"") (concat (neToList o.statements))
                   KView          => True
                   KIndex         => adviceOn && isInfixOf ("\"" ++ colStr ++ "\"") (concat (neToList o.statements))
                   _              => False
                 else False
        raw = concatMap (\e => case e.target of
          RenameColumnTo rel fromStr toStr =>
            let pair = (rel.schema.schemaText, rel.name.userNameText) in
            case (lookupMap pair oldTbls, lookupMap pair newTbls) of
              (Found (tk, tqCat, oldCols), Found newCols) =>
                let fromFreed = not (elem fromStr newCols)
                      || any (\e2 => case e2.target of { RenameColumnTo r2 _ t2 => sameRel r2 rel && t2 == fromStr; _ => False }) renames
                      || any (\fe => sameRel fe.relation rel && fe.column == fromStr) auth.fills
                    toFreed = not (elem toStr oldCols)
                      || any (\e2 => case e2.target of { RenameColumnTo r2 f2 _ => sameRel r2 rel && f2 == toStr; _ => False }) renames
                      || any (\d => case d.name of { MkTarget (AttrTarget rd cd) => sameRel rd rel && cd == toStr; _ => False }) auth.drops in
                if elem fromStr oldCols && elem toStr newCols && fromFreed && toFreed
                     && any (usesCol tk tqCat fromStr) olds
                  then [(rel.schema.schemaText ++ "." ++ rel.name.userNameText, fromStr, toStr)]
                  else []
              _ => []
          RenameRelationTo _ _ => []) renames in
    map (\(r, f, t) => BesideColumnRenamed r f t) (dedupTriples [] raw)
  where
    dedupTriples : List (String, String, String) -> List (String, String, String) -> List (String, String, String)
    dedupTriples _ [] = []
    dedupTriples seen (x :: xs) = if elem x seen then dedupTriples seen xs else x :: dedupTriples (x :: seen) xs

relocatePart : SubstMap -> StoredPart -> StoredPart
relocatePart substMap (MkStoredPart n d) = MkStoredPart n (replaceSqlAll substMap d)

relocateFill : SubstMap -> StoredFill -> StoredFill
relocateFill _ FillSupplied = FillSupplied
relocateFill substMap (FillGenerated s) = FillGenerated (replaceSqlAll substMap s)
relocateFill _ FillXact = FillXact

relocateColumn : SubstMap -> StoredColumn -> StoredColumn
relocateColumn substMap (MkStoredColumn n t nn f) = MkStoredColumn n (replaceSqlAll substMap t) nn (relocateFill substMap f)

relocateConstraint : SubstMap -> StoredConstraint -> StoredConstraint
relocateConstraint substMap (MkStoredConstraint k p) = MkStoredConstraint k (relocatePart substMap p)

relocateTableFill : SubstMap -> StoredTableFill -> StoredTableFill
relocateTableFill _ TableWritten = TableWritten
relocateTableFill substMap (TableFilled s) = TableFilled (replaceSqlAll substMap s)

relocateParts : {k : ObjKind} -> SubstMap -> StoredParts k -> StoredParts k
relocateParts substMap (TableParts p cols pk cons fill) =
  TableParts p (neMap (relocateColumn substMap) cols) (relocatePart substMap pk) (map (relocateConstraint substMap) cons) (relocateTableFill substMap fill)
relocateParts substMap (DomainParts base checks) =
  DomainParts (replaceSqlAll substMap base) (map (relocatePart substMap) checks)
relocateParts substMap (FunctionParts ts cs) =
  FunctionParts (map (replaceSqlAll substMap) ts) cs
relocateParts substMap (WriteFunctionParts ts c) =
  WriteFunctionParts (map (replaceSqlAll substMap) ts) c
relocateParts _ pts = pts

isAsBodyAt : String -> Int -> Int -> Bool
isAsBodyAt s n i =
  i + 4 < n
    && strCharAt s i == ' '
    && strCharAt s (i + 1) == 'A'
    && strCharAt s (i + 2) == 'S'
    && strCharAt s (i + 3) == ' '
    && (strCharAt s (i + 4) == '\''
        || (i + 5 < n && strCharAt s (i + 4) == 'E' && strCharAt s (i + 5) == '\''))

-- Find the byte/char offset of the top-level ` AS E'` (or ` AS '`) boundary separating a printed
-- `CREATE FUNCTION ...` header from its raw-text `prosrc` body without unpacking the body.
splitFnHeaderBodyPos : String -> Maybe Int
splitFnHeaderBodyPos s =
  let n = prim__strLength s in
  if n == 0 then Nothing else go (cast {to = Nat} n) n 0 0 False False False
  where
    go : Nat -> Int -> Int -> Nat -> Bool -> Bool -> Bool -> Maybe Int
    go Z _ _ _ _ _ _ = Nothing
    go (S f) n i d dq sq esq =
      if i >= n then Nothing
      else let c = strCharAt s i in
        if dq then
          if c == '"' then
            if i + 1 < n && strCharAt s (i + 1) == '"'
              then go f n (i + 2) d True sq esq
              else go f n (i + 1) d False sq esq
          else go f n (i + 1) d True sq esq
        else if sq then
          if esq && c == '\\' && i + 1 < n then go f n (i + 2) d False True True
          else if c == '\'' then
            if i + 1 < n && strCharAt s (i + 1) == '\''
              then go f n (i + 2) d False True esq
              else go f n (i + 1) d False False False
          else go f n (i + 1) d False True esq
        else if c == '"' then go f n (i + 1) d True False False
        else if c == 'E' && i + 1 < n && strCharAt s (i + 1) == '\'' then go f n (i + 2) d False True True
        else if c == '\'' then go f n (i + 1) d False True False
        else if c == '(' then go f n (i + 1) (S d) False False False
        else if c == ')' then go f n (i + 1) (minus d 1) False False False
        else if d == 0 && isAsBodyAt s n i then Just i
        else go f n (i + 1) d False False False

-- Relocate OID-tracked type/schema spellings in a stored function statement (`CREATE FUNCTION` header and sibling
-- `REVOKE`/`GRANT`/`ALTER FUNCTION` signature statements) while leaving the unparsed `prosrc` body (`AS E'...'`)
-- untouched so any function whose body references a moved user schema still diffs as `Changed` and is replaced or
-- recreated cleanly, while a function whose body touches only unmoved schemas matches unchanged with zero DDL.
relocateFunctionStmt : SubstMap -> String -> String
relocateFunctionStmt substMap stmt =
  if startsWithStr "CREATE FUNCTION " stmt
    then case splitFnHeaderBodyPos stmt of
      Just pos =>
        let hdr = prim__strSubstr 0 pos stmt
            hdr' = replaceSqlAll substMap hdr in
        if hdr' == hdr then stmt else hdr' ++ prim__strSubstr pos (prim__strLength stmt - pos) stmt
      Nothing => stmt
    else replaceSqlAll substMap stmt

||| Compute the exact post-move image of `olds` after executing `moves` (`ALTER DOMAIN/TYPE/TABLE ... SET SCHEMA`),
||| relocating keys, owners, deps, and OID-tracked SQL spellings on moved objects, their attached/dependent table and
||| domain definitions, and function signatures (`proargtypes`/`prorettype`, `DROP FUNCTION`, `FunctionParts`) while
||| keeping views and raw-text function bodies (`prosrc`) un-rewritten so views refresh (`ReplaceView`) and functions
||| whose bodies reference moved schemas replace or recreate cleanly.
applySchemaMoves : List SchemaMove -> List StoredObject -> List StoredObject
applySchemaMoves [] olds = olds
applySchemaMoves moves olds =
  let movedByOld = mapFromList (map (\m => (m.oldKey, m)) moves)
      attachedPairs = concatMap (attachedOf movedByOld) olds
      keyMap = mapFromList (map (\m => (m.oldKey, m.newKey)) moves ++ attachedPairs)
      typeRelTriples = map (\(MkSchemaMove _ (MkQualIdent oldSch oldNm) newS _ _) =>
        ( quoteIdentSql (identText oldSch)
        , quoteIdentSql (identText oldNm)
        , quoteIdentSql (identText newS) ++ "." ++ quoteIdentSql (identText oldNm) )) moves
      indexTriples = concatMap (\p => case p of
        (IndexKey (MkQualCatalog s1 n1), IndexKey (MkQualCatalog s2 n2)) =>
          let s1q = quoteIdentSql (catalogText s1)
              s2q = quoteIdentSql (catalogText s2)
              n1t = catalogText n1
              n2t = catalogText n2
              n1q = quoteIdentSql n1t
              n2q = quoteIdentSql n2t in
          [ (s1q, n1q, s2q ++ "." ++ n2q)
          , (s1q, n1t, s2q ++ "." ++ n2t) ]
        _ => []) attachedPairs
      substMap = buildSubstMap (typeRelTriples ++ indexTriples) in
  map (relocateObj movedByOld keyMap substMap) olds
  where
    attachedOf : TotalMap ObjKey SchemaMove -> StoredObject -> List (ObjKey, ObjKey)
    attachedOf movedByOld o = case o.owner of
      OwnedBy _ p => case lookupMap p movedByOld of
        Found m =>
          if m.moveKind == MoveKindTable then
            let oldQ = catalogQual m.oldQual
                newQ = MkQualCatalog (catalogName m.newSchema) (catalogName m.oldQual.name)
                k' = relocateTableAttached oldQ newQ o.key in
            if k' == o.key then [] else [(o.key, k')]
          else []
        Missing => []
      OwnObject _ => []

    rekeyWith : TotalMap ObjKey ObjKey -> ObjKey -> ObjKey
    rekeyWith keyMap k = case lookupMap k keyMap of
      Found k' => k'
      Missing => k

    shouldRewriteSql : TotalMap ObjKey ObjKey -> ObjKind -> ObjKey -> Bool
    shouldRewriteSql keyMap kind k =
      if memberMap k keyMap then True
      else case kind of
        KTable      => True
        KDomain     => True
        KComposite  => True
        KForeignKey => True
        KIndex      => True
        KPolicy     => True
        _           => False

    isFunctionKind : ObjKind -> Bool
    isFunctionKind KFunction      = True
    isFunctionKind KWriteFunction = True
    isFunctionKind _              = False

    relocateOwner : {k : ObjKind} -> TotalMap ObjKey ObjKey -> StoredOwner k -> StoredOwner k
    relocateOwner _ (OwnObject st) = OwnObject st
    relocateOwner keyMap (OwnedBy att p) = OwnedBy att (rekeyWith keyMap p)

    rebuildStored : (k' : ObjKey) -> (kind : ObjKind) -> List ObjKey -> NonEmpty String -> String
                 -> StoredParts kind -> StoredOwner kind -> StoredNaming -> (oldK : ObjKey)
                 -> (0 prf : objClass oldK = kindClass kind) -> StoredObject
    rebuildStored (TypeRelKey q) KTable ds st dr pts own nm _ _ = MkStoredObject (TypeRelKey q) KTable ds st dr pts own nm Refl
    rebuildStored (TypeRelKey q) KDomain ds st dr pts own nm _ _ = MkStoredObject (TypeRelKey q) KDomain ds st dr pts own nm Refl
    rebuildStored (TypeRelKey q) KComposite ds st dr pts own nm _ _ = MkStoredObject (TypeRelKey q) KComposite ds st dr pts own nm Refl
    rebuildStored (IndexKey q) KIndex ds st dr pts own nm _ _ = MkStoredObject (IndexKey q) KIndex ds st dr pts own nm Refl
    rebuildStored (ConstraintKey q n) KForeignKey ds st dr pts own nm _ _ = MkStoredObject (ConstraintKey q n) KForeignKey ds st dr pts own nm Refl
    rebuildStored (RlsEnableKey q) KRlsEnable ds st dr pts own nm _ _ = MkStoredObject (RlsEnableKey q) KRlsEnable ds st dr pts own nm Refl
    rebuildStored (PolicyKey q n) KPolicy ds st dr pts own nm _ _ = MkStoredObject (PolicyKey q n) KPolicy ds st dr pts own nm Refl
    rebuildStored (GrantObjKey g) KGrant ds st dr pts own nm _ _ = MkStoredObject (GrantObjKey g) KGrant ds st dr pts own nm Refl
    rebuildStored _ kind ds st dr pts own nm oldK prf = MkStoredObject oldK kind ds st dr pts own nm prf

    relocateObj : TotalMap ObjKey SchemaMove -> TotalMap ObjKey ObjKey -> SubstMap -> StoredObject -> StoredObject
    relocateObj movedByOld keyMap substMap (MkStoredObject k kind deps stmts dropSql parts own naming prf) =
      let newDeps0 = case lookupMap k movedByOld of
            Found m =>
              let oldS = schemaKey m.oldQual.schema
                  newS = schemaKey m.newSchema in
              map (\d => if d == oldS then newS else rekeyWith keyMap d) deps
            Missing => map (rekeyWith keyMap) deps
          newDeps = sortDedupKeys newDeps0
          newOwn = relocateOwner keyMap own
          rewriteSql = shouldRewriteSql keyMap kind k
          fnKind = isFunctionKind kind
          newStmts =
            if rewriteSql then neMap (replaceSqlAll substMap) stmts
            else if fnKind then neMap (relocateFunctionStmt substMap) stmts
            else stmts
          newDrop = if rewriteSql || fnKind then replaceSqlAll substMap dropSql else dropSql
          newParts = if rewriteSql || fnKind then relocateParts substMap parts else parts in
      rebuildStored (rekeyWith keyMap k) kind newDeps newStmts newDrop newParts newOwn naming k prf

||| Whether an object confers authority: a grant or a role membership. Revocation is atomic with the change that
||| revokes it (Bjorn, ruling 2): an authority object the next snapshot no longer holds is dropped in the migration's
||| own transaction, even when it is attached to a content-addressed object that stays installed (a table); the window
||| alone keeps one, with the generation that uses it (`keptAccessOf`).
public export
confersAuthority : StoredObject -> Bool
confersAuthority o = case o.kind of
  KGrant      => True
  KMembership => True
  _           => False

-- Content-addressed objects of `olds` that `next` no longer names.
unnamedFrom : List StoredObject -> List StoredObject -> List StoredObject
unnamedFrom olds next =
  let names = mapFromList (map (\o => (o.key, ())) next) in
  filter (\o => not (memberMap o.key names)) (contentObjects olds)

-- The previous snapshot's content-addressed objects the target no longer names.
unnamed : History Snapshot -> List StoredObject -> List StoredObject
unnamed prior next = unnamedFrom (previousObjects prior) next

retainedFrom : List StoredObject -> List StoredObject -> List StoredObject
retainedFrom olds next = filter (not . confersAuthority) (unnamedFrom olds next)

revokedFrom : List StoredObject -> List StoredObject -> List StoredObject
revokedFrom olds next = filter confersAuthority (unnamedFrom olds next)

||| The previous snapshot's content-addressed objects the target no longer names that a migration may keep installed
||| (`keptRetained` decides which; the rest are released, `releasedOf`): every one but an authority object, which is
||| revoked (`revokedOf`).
export
retainedOf : History Snapshot -> List StoredObject -> List StoredObject
retainedOf prior next = retainedFrom (previousObjects prior) next

||| The authority objects the target no longer names: revoked in the migration's own transaction.
export
revokedOf : History Snapshot -> List StoredObject -> List StoredObject
revokedOf prior next = revokedFrom (previousObjects prior) next

||| The target's objects, each key once: equal objects two producers state (one reader's grant of a column two of its
||| bindings read, a column a policy lists twice) are one object, the first. Two different objects under one key are
||| no target (`conflictingKeys`, refused before anything is drafted).
export
targetObjects : Target ev -> List (DbObject ev)
targetObjects goal = go (sortBy (\a, b => compare (fst a) (fst b)) (map (\o => (objKey o, o)) goal.objects))
  where
    go : List (ObjKey, DbObject ev) -> List (DbObject ev)
    go (a :: b :: rest) = if fst a == fst b then go (a :: rest) else snd a :: go (b :: rest)
    go [(_, o)] = [o]
    go [] = []

||| The keys under which the target states two objects that are not the same object (their stored forms differ in any
||| member: Eq StoredObject). Only invokes `storedOf` on objects that actually share a key.
export
conflictingKeys : Target ev -> List ObjKey
conflictingKeys goal = go Nothing (sortBy (\a, b => compare (fst a) (fst b)) (map (\o => (objKey o, o)) goal.objects))
  where
    stored : Maybe StoredObject -> DbObject ev -> StoredObject
    stored (Just s) _ = s
    stored Nothing o = storedOf o
    go : Maybe StoredObject -> List (ObjKey, DbObject ev) -> List ObjKey
    go prev ((ka, a) :: (kb, b) :: rest) =
      if ka == kb
        then
          let sa = stored prev a
              sb = storedOf b in
          if sa == sb then go (Just sa) ((ka, a) :: rest) else ka :: go (Just sb) ((kb, b) :: rest)
        else go Nothing ((kb, b) :: rest)
    go _ _ = []

-- The keys the open compatibility window keeps: the committed generation's own objects, when the target keeps a
-- generation serving beside (`goal.retained` non-empty).
windowKeys : Target ev -> List ObjKey
windowKeys goal = case (goal.retained, goal.committed) of
  (_ :: _, CommittedPlan named _ _) => named
  _ => []

-- The keys other installations' committed objects depend on (a publisher's source views their barrier views read).
readByOthersOf : Target ev -> List ObjKey
readByOthersOf goal = case goal.committed of
  CommittedPlan _ others _ => others
  NothingCommitted => []

-- All keys kept from the committed plan: the window's own keys plus keys read by other installations.
keptKeys : Target ev -> List ObjKey
keptKeys goal = windowKeys goal ++ readByOthersOf goal

-- Recorded lock plans of earlier accepted generations carried by the committed history.
earlierRecordedOf : Committed -> TotalMap Digest RecordedGeneration
earlierRecordedOf NothingCommitted = emptyMap
earlierRecordedOf (CommittedPlan _ _ earlier) = earlier

-- Whether a stored object is a publisher's content-addressed source view (`__grizzle__<root>__published.ps__*`).
isSourceView : StoredObject -> Bool
isSourceView (MkStoredObject (TypeRelKey q) KView _ _ _ _ _ _ _) =
  case (parse SchemaSpace (catalogText q.schema), parse PublishedSpace (catalogText q.name)) of
    (Found (PublishedSchema _), Found (Content SourceContent _)) => True
    _ => False
isSourceView _ = False

-- Whether a stored object is a publisher's support object a kept source view relies on (its schema, publisher role,
-- or the grants its creation resolved), never an author's relation.
isSourceSupport : StoredObject -> Bool
isSourceSupport o = case o.kind of
  KSchema => True
  KRole   => True
  KGrant  => True
  _       => False

-- A publisher's previous source views that another installation's committed objects still depend on (`readByOthers`),
-- and the publisher support objects (schema, publisher role, grants) those kept views depend on, when the target no
-- longer states them itself: kept installed while readers still point at them (until their barrier views move off them
-- in this migration and the next migration sees no reader depending on them).
keptSourcesFrom : List StoredObject -> List StoredObject -> Target ev -> List StoredObject
keptSourcesFrom olds next goal = case readByOthersOf goal of
  [] => []
  others =>
    let othersSet = mapFromList (map (\k => (k, ())) others)
        nextNames = mapFromList (map (\o => (o.key, ())) next)
        sources = filter (\o => isSourceView o && memberMap o.key othersSet && not (memberMap o.key nextNames)) olds in
    case sources of
      [] => []
      _ =>
        let depKeys = mapFromList (map (\k => (k, ())) (concatMap (.deps) sources))
            supports = filter (\o => isSourceSupport o && memberMap o.key depKeys && not (memberMap o.key nextNames)) olds in
        sources ++ supports

keptSourcesOf : History Snapshot -> List StoredObject -> Target ev -> List StoredObject
keptSourcesOf prior next goal = keptSourcesFrom (previousObjects prior) next goal

-- A content-addressed table holds rows: never released by a migration.
holdsRows : StoredObject -> Bool
holdsRows o = case o.kind of
  KTable => True
  _ => False

-- Transitive closure of kept content-addressed keys over dependencies inside `pool`, via an O((V + E) log V) worklist
-- walk over an adjacency `TotalMap`, so keeping a content-addressed table (`holdsRows`) or a cross-installation source
-- view (`readByOthers`) never releases a content-addressed type, domain or function it depends on.
keptClosure : List StoredObject -> TotalMap ObjKey () -> TotalMap ObjKey ()
keptClosure pool seeds =
  if mapSize seeds == 0 then emptyMap
  else
    let poolDeps = mapFromList (map (\o => (o.key, o.deps)) pool)
        initWork = filter (\k => memberMap k poolDeps) (mapKeys seeds) in
    walk (S (mapSize poolDeps)) poolDeps initWork seeds
  where
    pushDeps : TotalMap ObjKey (List ObjKey) -> List ObjKey -> List ObjKey -> TotalMap ObjKey () -> (List ObjKey, TotalMap ObjKey ())
    pushDeps _ [] work vis = (work, vis)
    pushDeps pd (d :: ds) work vis =
      if memberMap d pd && not (memberMap d vis)
        then pushDeps pd ds (d :: work) (insertMap d () vis)
        else pushDeps pd ds work vis

    walk : Nat -> TotalMap ObjKey (List ObjKey) -> List ObjKey -> TotalMap ObjKey () -> TotalMap ObjKey ()
    walk Z _ _ vis = vis
    walk _ _ [] vis = vis
    walk (S f) pd (k :: rest) vis = case lookupMap k pd of
      Missing => walk f pd rest vis
      Found ds =>
        let (work', vis') = pushDeps pd ds rest vis in
        walk f pd work' vis'

-- Seed keys of `pool` kept because a content-addressed table holds rows, because another installation's committed
-- objects read them (directly or through kept published source views), or because the open compatibility window serves
-- a previous generation beside the next.
rowSeedsOf : List StoredObject -> TotalMap ObjKey ()
rowSeedsOf = foldl (\m, o => if holdsRows o then insertMap o.key () m else m) emptyMap

consumerSeedsOf : List StoredObject -> List StoredObject -> Target ev -> TotalMap ObjKey ()
consumerSeedsOf pool sources goal =
  let cKeys = foldl (\m, k => insertMap k () m)
                (foldl (\m, k => insertMap k () m) emptyMap (readByOthersOf goal))
                (concatMap (.deps) sources) in
  foldl (\m, o => if memberMap o.key cKeys then insertMap o.key () m else m) emptyMap pool

windowSeedsOf : List StoredObject -> Target ev -> TotalMap ObjKey ()
windowSeedsOf pool goal =
  let wKeys = foldl (\m, k => insertMap k () m) emptyMap (windowKeys goal) in
  foldl (\m, o => if memberMap o.key wKeys then insertMap o.key () m else m) emptyMap pool

keptRetained : List StoredObject -> List StoredObject -> Target ev -> TotalMap ObjKey ()
keptRetained pool sources goal =
  let seeds = unionMapWith (\a, _ => a) (rowSeedsOf pool)
                (unionMapWith (\a, _ => a) (consumerSeedsOf pool sources goal) (windowSeedsOf pool goal)) in
  keptClosure pool seeds

||| The previous snapshot's content-addressed objects the target no longer names and the window does not keep: released
||| with the generation that used them, dropped in the migration's own transaction. The window keeps the committed
||| generation's own objects while the target keeps it serving beside (Compile.Pipeline also states a serving reader's
||| views in the target itself), so an object only an older generation used is released; a table never is.
releasedFrom : List StoredObject -> List StoredObject -> Target ev -> List StoredObject
releasedFrom olds next goal =
  let sources = keptSourcesFrom olds next goal
      pool = retainedFrom olds (next ++ sources)
      kept = keptRetained pool sources goal in
  filter (\o => not (memberMap o.key kept)) pool

releasedOfWith : History Snapshot -> List StoredObject -> Target ev -> List StoredObject
releasedOfWith prior next goal = releasedFrom (previousObjects prior) next goal

export
releasedOf : History Snapshot -> Target ev -> List StoredObject
releasedOf prior goal = releasedOfWith prior (map storedOf (targetObjects goal)) goal

-- Look up a list-valued map entry, defaulting to empty.
lookupList : Ord k => k -> TotalMap k (List a) -> List a
lookupList k m = case lookupMap k m of
  Found xs => xs
  Missing => []

||| One key column of a non-partial, default-opclass B-tree index or plain table key constraint, with its scan direction.
public export
record BtreeKeyCol where
  constructor MkBtreeKeyCol
  col : CatalogName
  dir : SortDir

||| A parsed non-partial, default-opclass column-only `USING btree` index from a stored `KIndex` object.
public export
record ParsedBtreeIndex where
  constructor MkParsedBtreeIndex
  isUnique   : Bool
  table      : QualCatalog
  keyCols    : NonEmpty BtreeKeyCol
  hasInclude : Bool

sameSortDir : SortDir -> SortDir -> Bool
sameSortDir SortAsc SortAsc = True
sameSortDir SortDesc SortDesc = True
sameSortDir _ _ = False

flipSortDir : SortDir -> SortDir
flipSortDir SortAsc = SortDesc
flipSortDir SortDesc = SortAsc

sameKeyCol : BtreeKeyCol -> BtreeKeyCol -> Bool
sameKeyCol a b = a.col == b.col && sameSortDir a.dir b.dir

flipKeyCol : BtreeKeyCol -> BtreeKeyCol
flipKeyCol c = MkBtreeKeyCol c.col (flipSortDir c.dir)

stripPrefixL : List Char -> List Char -> Maybe (List Char)
stripPrefixL [] ys = Just ys
stripPrefixL (_ :: _) [] = Nothing
stripPrefixL (x :: xs) (y :: ys) = if x == y then stripPrefixL xs ys else Nothing

-- Parse one SQL identifier printed by `Sql.Print`: double-quoted (`"..."` with `""` escaping) or bare (`Name.Bare`:
-- lowercase ASCII letters, digits and `_`, never colliding with uppercase SQL keywords).
parseSqlIdentChars : List Char -> Maybe (CatalogName, List Char)
parseSqlIdentChars ('"' :: rest) = case readQuoted [] rest of
  Just (nameChars, after) => case readCatalogName (pack nameChars) of
    Found cn => Just (cn, after)
    Missing => Nothing
  Nothing => Nothing
  where
    readQuoted : List Char -> List Char -> Maybe (List Char, List Char)
    readQuoted _ [] = Nothing
    readQuoted acc ('"' :: '"' :: xs) = readQuoted ('"' :: acc) xs
    readQuoted acc ('"' :: xs) = Just (reverse acc, xs)
    readQuoted acc (c :: xs) = readQuoted (c :: acc) xs
parseSqlIdentChars (c :: rest) =
  if isBareStart c
    then
      let (nameChars, after) = readBare [c] rest in
      case readCatalogName (pack nameChars) of
        Found cn => Just (cn, after)
        Missing => Nothing
    else Nothing
  where
    isBareStart : Char -> Bool
    isBareStart ch = (ch >= 'a' && ch <= 'z') || ch == '_'

    isBareChar : Char -> Bool
    isBareChar ch = (ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9') || ch == '_'

    readBare : List Char -> List Char -> (List Char, List Char)
    readBare acc [] = (reverse acc, [])
    readBare acc (ch :: xs) = if isBareChar ch then readBare (ch :: acc) xs else (reverse acc, ch :: xs)
parseSqlIdentChars [] = Nothing

parseQualIdentChars : List Char -> Maybe (QualCatalog, List Char)
parseQualIdentChars cs = do
  (sch, afterSch) <- parseSqlIdentChars cs
  afterDot <- stripPrefixL ['.'] afterSch
  (rel, afterRel) <- parseSqlIdentChars afterDot
  Just (MkQualCatalog sch rel, afterRel)

-- Parse one default-opclass B-tree key column (`<ident>` or `<ident> DESC`). Rejects expressions, custom operator
-- classes, collations, NULLS FIRST/LAST and `WITHOUT OVERLAPS` by requiring the next token in `parseBtreeKeyList` to
-- be `, ` or `)`.
parseBtreeKeyCol : List Char -> Maybe (BtreeKeyCol, List Char)
parseBtreeKeyCol cs = do
  (col, afterCol) <- parseSqlIdentChars cs
  case stripPrefixL (unpack " DESC") afterCol of
    Just afterDesc => Just (MkBtreeKeyCol col SortDesc, afterDesc)
    Nothing => Just (MkBtreeKeyCol col SortAsc, afterCol)

parseBtreeKeyList : List Char -> Maybe (NonEmpty BtreeKeyCol, List Char)
parseBtreeKeyList cs = do
  (first, afterFirst) <- parseBtreeKeyCol cs
  (rest, afterClose) <- go (length afterFirst) afterFirst
  Just (MkNonEmpty first rest, afterClose)
  where
    go : Nat -> List Char -> Maybe (List BtreeKeyCol, List Char)
    go _ (')' :: after) = Just ([], after)
    go (S fuel) (',' :: ' ' :: next) = do
      (col, afterCol) <- parseBtreeKeyCol next
      (more, afterClose) <- go fuel afterCol
      Just (col :: more, afterClose)
    go _ _ = Nothing

parsePlainColList : List Char -> Maybe (NonEmpty CatalogName, List Char)
parsePlainColList cs = do
  (first, afterFirst) <- parseSqlIdentChars cs
  (rest, afterClose) <- go (length afterFirst) afterFirst
  Just (MkNonEmpty first rest, afterClose)
  where
    go : Nat -> List Char -> Maybe (List CatalogName, List Char)
    go _ (')' :: after) = Just ([], after)
    go (S fuel) (',' :: ' ' :: next) = do
      (col, afterCol) <- parseSqlIdentChars next
      (more, afterClose) <- go fuel afterCol
      Just (col :: more, afterClose)
    go _ _ = Nothing

||| Parse a canonical `CREATE [UNIQUE] INDEX <name> ON <schema>.<table> USING btree (<cols>) [INCLUDE (<cols>)]`
||| statement from a stored `KIndex` object. Fails closed to `Nothing` for partial indexes (`WHERE ...`), non-btree
||| access methods (GIN/GiST/Hash), expression keys, custom operator classes, multi-statement objects, or owner mismatch.
export
parseStoredBtreeIndex : StoredObject -> Maybe ParsedBtreeIndex
parseStoredBtreeIndex (MkStoredObject k KIndex _ (MkNonEmpty stmt []) _ _ (OwnedBy _ (TypeRelKey ownerTbl)) _ prf) = do
  let expectedIdx = indexQual k prf
  let chars = unpack stmt
  (isUniq, afterHead) <- case stripPrefixL (unpack "CREATE UNIQUE INDEX ") chars of
    Just rest => Just (True, rest)
    Nothing => map (\rest => (False, rest)) (stripPrefixL (unpack "CREATE INDEX ") chars)
  (idxName, afterName) <- parseSqlIdentChars afterHead
  if idxName /= expectedIdx.name then Nothing else Just ()
  afterOn <- stripPrefixL (unpack " ON ") afterName
  (tbl, afterTbl) <- parseQualIdentChars afterOn
  if tbl /= ownerTbl || tbl.schema /= expectedIdx.schema then Nothing else Just ()
  afterUsing <- stripPrefixL (unpack " USING btree (") afterTbl
  (cols, afterCols) <- parseBtreeKeyList afterUsing
  case afterCols of
    [] => Just (MkParsedBtreeIndex isUniq tbl cols False)
    _ => do
      afterInc <- stripPrefixL (unpack " INCLUDE (") afterCols
      (_, afterIncClose) <- parsePlainColList afterInc
      case afterIncClose of
        [] => Just (MkParsedBtreeIndex isUniq tbl cols True)
        _ => Nothing
parseStoredBtreeIndex _ = Nothing

data TableKeyKind = PlainPrimaryKey | PlainUniqueKey

-- Parse a canonical table `CONSTRAINT <name> PRIMARY KEY (<col1>, ...)` or `CONSTRAINT <name> UNIQUE (<col1>, ...)`
-- definition into its ascending B-tree column sequence. Fails closed on temporal (`WITHOUT OVERLAPS`) and
-- `EXCLUDE USING gist` constraints (which are backed by GiST, not B-tree).
parsePlainTableKeyDef : TableKeyKind -> StoredPart -> Maybe (NonEmpty BtreeKeyCol)
parsePlainTableKeyDef kind part = do
  afterCon <- stripPrefixL (unpack "CONSTRAINT ") (unpack part.definition)
  (_, afterName) <- parseSqlIdentChars afterCon
  let kw = case kind of { PlainPrimaryKey => " PRIMARY KEY ("; PlainUniqueKey => " UNIQUE (" }
  afterKw <- stripPrefixL (unpack kw) afterName
  (cols, afterClose) <- parsePlainColList afterKw
  case afterClose of
    [] => Just (neMap (\c => MkBtreeKeyCol c SortAsc) cols)
    _ => Nothing

isKeyPrefix : List BtreeKeyCol -> List BtreeKeyCol -> Bool
isKeyPrefix [] _ = True
isKeyPrefix (_ :: _) [] = False
isKeyPrefix (x :: xs) (y :: ys) = sameKeyCol x y && isKeyPrefix xs ys

||| True iff a non-partial default-opclass B-tree index with key columns `wide` serves every seek and ordered scan
||| served by `narrow` (either leading column+direction equality or exact reverse-scan directions with every direction
||| inverted).
export
btreeCovers : (narrow : NonEmpty BtreeKeyCol) -> (wide : NonEmpty BtreeKeyCol) -> Bool
btreeCovers narrow wide =
  let ns = neToList narrow
      ws = neToList wide in
  isKeyPrefix ns ws || isKeyPrefix (map flipKeyCol ns) ws

coveringBtreeSpecsOf : TotalMap ObjKey () -> StoredObject -> List (QualCatalog, NonEmpty BtreeKeyCol)
coveringBtreeSpecsOf baseNames o =
  if not (all (\d => memberMap d baseNames) o.deps) then []
  else case o of
    MkStoredObject (TypeRelKey tbl) KTable _ _ _ (TableParts _ _ pk cons _) _ _ _ =>
      let pkList = case parsePlainTableKeyDef PlainPrimaryKey pk of
                     Just ks => [(tbl, ks)]
                     Nothing => []
          ukList = concatMap (\c => case c of
                     MkStoredConstraint UniqueConstraint p =>
                       case parsePlainTableKeyDef PlainUniqueKey p of
                         Just ks => [(tbl, ks)]
                         Nothing => []
                     _ => []) cons in
      pkList ++ ukList
    _ => case parseStoredBtreeIndex o of
      Just spec => [(spec.table, spec.keyCols)]
      Nothing => []

coveringByTable : TotalMap ObjKey () -> List StoredObject -> TotalMap QualCatalog (List (NonEmpty BtreeKeyCol))
coveringByTable baseNames base =
  foldl (\m, o => foldl (\m', (tbl, cols) => insertWithMap (++) tbl [cols] m') m (coveringBtreeSpecsOf baseNames o))
        emptyMap base

isSubsumedIndex : TotalMap QualCatalog (List (NonEmpty BtreeKeyCol)) -> StoredObject -> Bool
isSubsumedIndex covByTbl o = case parseStoredBtreeIndex o of
  Just (MkParsedBtreeIndex False tbl cols False) =>
    any (btreeCovers cols) (lookupList tbl covByTbl)
  _ => False

-- Nominal indexes of the retained generation(s) while an open compatibility window stays open whose every dependency
-- stays live: kept installed so the live serving generation and rollback image keep their exact index plans until
-- `--contract` retires those generations and drops them together with their old functions. Under `AdviceOff`, no
-- retained SQL pins index names via `pg_plan_advice`, so a non-unique, non-partial, no-INCLUDE B-tree index strictly
-- subsumed by a live non-partial B-tree index or plain `PRIMARY KEY`/`UNIQUE` constraint on the same table in `base`
-- is dropped online (`DROP INDEX CONCURRENTLY`) rather than kept as a redundant left-prefix duplicate.
keptIndexesOf : AdviceMode -> List StoredObject -> TotalMap ObjKey () -> TotalMap ObjKey () -> List StoredObject -> List StoredObject
keptIndexesOf adviceMode base kept liveNames olds =
  let covByTbl = case adviceMode of
        AdviceOff => coveringByTable liveNames base
        AdviceOn => emptyMap in
  filter (\o => case o.kind of
                  KIndex =>
                    memberMap o.key kept
                      && not (memberMap o.key liveNames)
                      && all (\d => memberMap d liveNames) o.deps
                      && (case adviceMode of
                            AdviceOn => True
                            AdviceOff => not (isSubsumedIndex covByTbl o))
                  _ => False) olds

-- Roles of the retained generation(s) while an open compatibility window stays open: kept installed so retained
-- predecessor functions, views, grants, policies and memberships never lose a role they still depend on until
-- `--contract` retires those generations.
keptRolesOf : TotalMap ObjKey () -> TotalMap ObjKey () -> List StoredObject -> List StoredObject
keptRolesOf kept liveNames =
  filter (\o => case o.kind of
                  KRole => memberMap o.key kept && not (memberMap o.key liveNames)
                  _ => False)

-- Access objects (grants, RLS policies, role memberships) of the retained generation(s) while an open compatibility
-- window stays open whose every dependency stands in the post-migration catalog (`liveNames`): kept installed so
-- retained predecessor functions (`w__*`, `a__*`, `j__*`, `m__*`), views and logins never lose a privilege, RLS
-- policy or role membership during an expand-only rollout, and cleanly dropped once `--contract` closes the window
-- or retires the predecessor generation.
keptAccessOf : TotalMap ObjKey () -> TotalMap ObjKey () -> List StoredObject -> List StoredObject
keptAccessOf kept liveNames =
  filter (\o => case o.kind of
                  KGrant      => keep o
                  KPolicy     => keep o
                  KMembership => keep o
                  _ => False)
  where
    keep : StoredObject -> Bool
    keep o = memberMap o.key kept && not (memberMap o.key liveNames) && all (\d => memberMap d liveNames) o.deps

allFound : (a -> Lookup b) -> List a -> Lookup (List b)
allFound _ [] = Found []
allFound f (x :: xs) = case (f x, allFound f xs) of
  (Found y, Found ys) => Found (y :: ys)
  _ => Missing

parseRoleIdent : CatalogName -> Lookup SqlIdent
parseRoleIdent cn = case parse RoleSpace (catalogText cn) of
  Found r => Found (spell r)
  Missing => Missing

-- Extract a stored function's `CREATE FUNCTION <qual>(<params>) [RETURNS ...]` signature prefix (everything up to
-- ` LANGUAGE `), used to check whether PostgreSQL's `CREATE OR REPLACE FUNCTION` can replace the function in place.
functionSigOf : StoredObject -> Lookup (List Char)
functionSigOf o =
  mapLookup (beforeLang [] . unpack) (findFirst (isPrefixOf "CREATE FUNCTION ") (neToList o.statements))
  where
    beforeLang : List Char -> List Char -> List Char
    beforeLang _ [] = []
    beforeLang acc cs@(c :: rest) =
      if isPrefixOf (unpack " LANGUAGE ") cs
        then reverse acc
        else beforeLang (c :: acc) rest

-- Whether `old` and `next` share a replaceable function definition under `CREATE OR REPLACE FUNCTION` (preserving owner
-- and drop signature): identical `CREATE FUNCTION` text, or an `InternalsSchema` function whose signature and RETURNS
-- clause match while its body/proconfig changes (e.g. toggling `planAdvice` or refreshing a moved-schema body reference).
sameFunctionDef : QualCatalog -> StoredObject -> StoredObject -> Bool
sameFunctionDef q old next =
  let inInternals = case parse SchemaSpace (catalogText q.schema) of
        Found (InternalsSchema _) => True
        _ => False
      sameSig = case (functionSigOf old, functionSigOf next) of
        (Found s1, Found s2) => s1 == s2 && not (null s1)
        _ => False in
  old.drop == next.drop && case (createStmtOf old, createStmtOf next) of
    (Found a, Found b) => a == b || (inInternals && sameSig)
    _ => False
  where
    createStmtOf : StoredObject -> Lookup (List Char)
    createStmtOf o = mapLookup unpack (findFirst (isPrefixOf "CREATE FUNCTION ") (neToList o.statements))

-- During an open compatibility window (`goal.retained` non-empty), retain any still-live previous caller roles on a
-- shared installed `KFunction` (e.g. `utf8_bytes`, `ks__g__*`, `cr__*`, `cw__*`, `gate`) whose key stands in `keptMap`
-- and whose definition stays replaceable, so live predecessor generations never lose `EXECUTE` before `--contract`
-- closes the window or retires that role. Preserves `oldCallers` order before newly added callers so a pure caller
-- shrink leaves the stored function unchanged during expand-only.
retainFunctionPair : TotalMap ObjKey () -> TotalMap ObjKey () -> TotalMap ObjKey StoredObject
                  -> (DbObject ev, StoredObject) -> (DbObject ev, StoredObject)
retainFunctionPair keptMap liveNames oldFns pair@(o@(DbFunction fn), next) =
  let k = next.key in
  if not (memberMap k keptMap) then pair
  else case lookupMap k oldFns of
    Found old@(MkStoredObject (FunctionKey q) KFunction _ _ _ (FunctionParts _ oldCallers) _ _ _) =>
      if not (sameFunctionDef q old next) then pair
      else
        let liveOld = filter (\r => memberMap (RoleKey r) liveNames) oldCallers
            missing = filter (\r => not (any (\c => catalogName c == r) (fnCallers fn))) liveOld in
        case missing of
          [] => pair
          _ => case allFound parseRoleIdent liveOld of
            Found liveOldIdents =>
              let newOnly = filter (\c => not (any (== catalogName c) liveOld)) (fnCallers fn)
                  o' = DbFunction (withCallers (liveOldIdents ++ newOnly) fn) in
              (o', storedOf {ev} o')
            Missing => pair
    _ => pair
retainFunctionPair _ _ _ pair = pair

-- Effective target objects and stored post-migration catalog computed together so `draftWithNext` and `nextObjects`
-- always agree by construction without recomputing `storedOf` for unchanged objects.
planTargetState : History Snapshot -> Target ev -> (List (DbObject ev), List StoredObject)
planTargetState prior goal =
  let rawGoal = targetObjects goal
      rawPairs = map (\o => (o, storedOf o)) rawGoal
      rawNext = map snd rawPairs
      olds0 = previousObjects prior
      moves = detectSchemaMoves prior goal.expanded olds0 rawNext
      olds = applySchemaMoves moves olds0
      sources = keptSourcesFrom olds rawNext goal
      pool = retainedFrom olds (rawNext ++ sources)
      kept = keptRetained pool sources goal
      keptPool = filter (\o => memberMap o.key kept) pool
      rawBase = rawNext ++ sources ++ keptPool in
  case goal.retained of
    [] => (rawGoal, rawBase)
    _ :: _ =>
      let keptMap = mapFromList (map (\k => (k, ())) (keptKeys goal))
          baseNames = mapFromList (map (\o => (o.key, ())) rawBase)
          indexes = keptIndexesOf goal.adviceMode rawBase keptMap baseNames olds
          roles = keptRolesOf keptMap baseNames olds
          liveNames = foldl (\m, o => insertMap o.key () m) baseNames (indexes ++ roles)
          oldFns = mapFromList (concatMap (\o => case o.kind of { KFunction => [(o.key, o)]; _ => [] }) olds)
          effPairs = map (retainFunctionPair keptMap liveNames oldFns) rawPairs
          effGoal = map fst effPairs
          effBase = map snd effPairs ++ sources ++ keptPool
          live = effBase ++ indexes ++ roles
          access = keptAccessOf keptMap liveNames olds in
      (effGoal, live ++ access)

||| The objects the installation holds after the migration: the target's, any previous published source views (and their
||| publisher support objects) that other installations' committed objects still depend on, the unnamed content-addressed
||| ones the window keeps (the committed generation's own, while it serves beside) and every content-addressed table,
||| plus — while an open compatibility window stays open (`goal.retained` non-empty) — the retained generation(s)'
||| nominal indexes, roles, grants, RLS policies, role memberships, and live shared-function callers whose dependencies
||| remain live.
export
nextObjects : History Snapshot -> Target ev -> List StoredObject
nextObjects prior goal = snd (planTargetState prior goal)

||| Whether a target's write functions may serve beside its committed generation's: a fresh installation has none; an
||| installed one's recorded generation (the locks its deployed write functions take, stored in its snapshot, never
||| re-planned) runs together with the target's plan (Analysis.Robust.checkAcross), so activating the new generation
||| while bindings of the old one still serve can neither lose READ COMMITTED robustness nor deadlock.
public export
RunsBeside : History Snapshot -> Target ev -> Type
RunsBeside Fresh _ = ()
RunsBeside (Installed s) t = checkAcross (snapshotRecorded s) t.locks = RunsTogether

||| The contracts a draft keeps accepting beside its own contract, given whether contraction was requested:
||| without `--contract`, every contract the committed snapshot accepts other than `own` stays accepted (monotone
||| expand-only); with `--contract`, at most the committed generation's own contract stays (none when `own` is the
||| committed contract, closing the window).
export
windowOf : (contract : Bool) -> History Snapshot -> InstallationContract -> List InstallationContract
windowOf _ Fresh _ = []
windowOf False (Installed s) own = filter (\c => contractId c /= contractId own) (snapshotAccepted s)
windowOf True (Installed s) own = if contractId (snapshotCurrent s) == contractId own then [] else [snapshotCurrent s]

||| Earlier accepted contracts of `s` that survive a declared breaking retirement of `s`: none when `--contract`
||| explicitly closes the window; otherwise every contract accepted by `s` other than `s`'s own (being retired) and
||| `own` (serving as the new generation's contract) whose recorded lock plan in `recorded` is formally proved
||| lock-compatible with `locks` (`Analysis.Robust.checkAcross rg locks == RunsTogether`). Any earlier contract whose
||| recorded plan also conflicts with `locks` or lacks a recorded proof is retired alongside `s`.
export
survivingForBreaking : {cat : Catalogue} -> TotalMap Digest RecordedGeneration -> RobustPlan cat -> (contract : Bool)
                    -> Snapshot -> InstallationContract -> List InstallationContract
survivingForBreaking _ _ True _ _ = []
survivingForBreaking recorded locks False s own =
  filter (\c => contractId c /= (snapshotGeneration s).contract
             && contractId c /= contractId own
             && case lookupMap (contractId c) recorded of
                  Found rg => case checkAcross rg locks of
                    RunsTogether => True
                    Conflicts _ => False
                  Missing => False)
         (snapshotAccepted s)

||| That a target's write functions cannot serve beside the committed snapshot's recorded generation: checkAcross
||| found these conflicts.
public export
ApartFrom : Snapshot -> Target ev -> NonEmpty ConflictReason -> Type
ApartFrom s t cs = checkAcross (snapshotRecorded s) t.locks = Conflicts cs

||| Why a draft may activate its generation, as `place` decided it and `grizzle plan` answers it: nothing is committed
||| (its installation's first generation); its write functions serve beside the committed generation's, which stays
||| accepted; or they cannot (checkAcross's conflicts) and the committed generation retires with this folder (the
||| installation declared it, Migrate.Auth.RetiresPredecessor, and the snapshot's window is alone, why `breaking`).
public export
data Admitted : History Snapshot -> Target ev -> Type where
  ServesFirst : Admitted Fresh goal
  ServesBeside : (0 beside : RunsBeside (Installed s) goal)
              -> (0 noMoves : schemaMoveConflicts s goal.expanded (snapshotObjects s) = [])
              -> Admitted (Installed s) goal
  RetiresCommitted : (conflicts : NonEmpty ConflictReason) -> (0 apart : ApartFrom s goal conflicts)
                  -> Admitted (Installed s) goal
  RetiresForSchemaMove : (moves : NonEmpty BesideConflict)
                      -> (0 moved : schemaMoveConflicts s goal.expanded (snapshotObjects s) = neToList moves)
                      -> Admitted (Installed s) goal
  RetiresForColumnRename : (renames : NonEmpty BesideConflict)
                        -> Admitted (Installed s) goal

||| An admission as `grizzle plan` answers it (Migrate.Auth.GenerationVerdict): the committed generation is the prior
||| snapshot's own and the conflicts are the ones checkAcross found (or schema moves / column renames), neither stated beside its source.
export
verdictOf : (prior : History Snapshot) -> Admitted prior goal -> GenerationVerdict
verdictOf Fresh ServesFirst = VerdictFirst
verdictOf (Installed s) (ServesBeside _ _) = VerdictBeside (snapshotGeneration s).ordinal
verdictOf (Installed s) (RetiresCommitted cs _) = VerdictRetiring (snapshotGeneration s).ordinal (neMap besideConflict cs)
verdictOf (Installed s) (RetiresForSchemaMove ms _) = VerdictRetiring (snapshotGeneration s).ordinal ms
verdictOf (Installed s) (RetiresForColumnRename rs) = VerdictRetiring (snapshotGeneration s).ordinal rs

||| A migration drafted from a previous snapshot to a target: nothing to write (the next snapshot is the committed
||| one), the snapshot alone written (the description or the bound contracts changed and no installed object did, or a
||| fresh installation installs no object), or a folder: a verified sequence of transactions (locks, views, roles)
||| against the previous objects and the next ones, which its files are printed from with exact transaction-boundary
||| headers, and the snapshot after it. A draft that changes nothing carries, erased, that its two catalogs are one
||| (Migrate.Sequence). A folder's changes are a proposal of its installation's steps: their dependency order is proved
||| by Migrate.Coordinated over every installation's catalog at once, since an import's steps read objects its publisher
||| holds.
public export
data Draft : {0 ev : Evidence} -> History Snapshot -> Target ev -> Type where
  Unchanged : {0 prior : History Snapshot} -> {0 goal : Target ev}
           -> {0 settled : OrdLaws ObjKey Prelude.compare -> Ordered {ev} (storedCatalog (applyForeignTableMoves goal.foreignMoves (previousObjects prior))) [] (storedCatalog (nextObjects prior goal))}
           -> Draft prior goal
  Restamped : {0 prior : History Snapshot} -> {0 goal : Target ev} -> {0 admitted : Admitted prior goal}
           -> {0 settled : OrdLaws ObjKey Prelude.compare -> Ordered {ev} (storedCatalog (applyForeignTableMoves goal.foreignMoves (previousObjects prior))) [] (storedCatalog (nextObjects prior goal))}
           -> (next : Snapshot) -> Draft prior goal
  Drafted   : {0 prior : History Snapshot} -> {0 goal : Target ev} -> {0 admitted : Admitted prior goal}
           -> (plan : NonEmpty (Transaction ev))
           -> (0 ok : Verified (previousObjects prior) (nextObjects prior goal) Graph.noRenames (neToList plan))
           -> (next : Snapshot) -> Draft prior goal

||| Every change of a drafted plan, in execution order (none for a draft that writes no folder).
export
draftChanges : {0 ev : Evidence} -> {0 prior : History Snapshot} -> {0 goal : Target ev} -> Draft prior goal -> List (DdlChange ev)
draftChanges (Drafted plan _ _) = concatMap Gate.changesOf (neToList plan)
draftChanges _ = []

-- Printing a plan ---------------------------------------------------------------------------------------------------

digitsOf : Nat -> Nat
digitsOf n = length (show n)

padded : Nat -> Nat -> String
padded width n = let s = show n in replicate (minus width (length s)) '0' ++ s

||| Only the first change in a transaction can start a fresh block. Concurrent index operations run outside it.
data FileBoundary = ContinueBlock | OutsideBlock | FreshBlock

headedChanges : Bool -> List (Transaction ev) -> List (FileBoundary, DdlChange ev)
headedChanges _ [] = []
headedChanges _ (OutsideTx c _ :: rest) = (OutsideBlock, c) :: headedChanges False rest
headedChanges prevInTx (InOne (MkNonEmpty c cs) _ :: rest) =
  let firstHeader = if prevInTx then FreshBlock else ContinueBlock in
  (firstHeader, c) :: map (\x => (ContinueBlock, x)) cs ++ headedChanges True rest

numberFrom : Nat -> List a -> List (Nat, a)
numberFrom _ [] = []
numberFrom n (x :: xs) = (n, x) :: numberFrom (S n) xs

-- One change's file: its statements, each ended. Transactional files run inside a transaction in name order;
-- non-transactional changes (`CreateIndexOnline`, `DropIndexOnline`) carry `-- grizzle: no-transaction` on their first
-- line and run outside any transaction block; the first file of a new transaction block immediately following another
-- carries `-- grizzle: new-transaction`. Ordinals are zero-padded to one width so names ascend in the plan's order.
fileOf : Nat -> (Nat, (FileBoundary, DdlChange ev)) -> FolderFile
fileOf width (i, (header, c)) =
  let headerText = case header of
                     ContinueBlock => ""
                     OutsideBlock => "-- grizzle: no-transaction\n"
                     FreshBlock => "-- grizzle: new-transaction\n" in
  MkFolderFile (padded width i ++ ".sql") (headerText ++ concatMap (\s => s ++ ";\n") (neToList (printChange c)))

||| A draft's folder files, one per change of its plan, in the plan's order, numbered from 1; none for a
||| draft that writes no folder. Only a verified plan prints.
export
draftFiles : Draft prior goal -> List FolderFile
draftFiles (Drafted plan _ _) =
  let items = headedChanges False (neToList plan)
      width = max 3 (digitsOf (length items)) in
  map (fileOf width) (numberFrom 1 items)
draftFiles _ = []

-- Building the plan -------------------------------------------------------------------------------------------------

notYet : RefusalAt -> Unimplemented -> Refusal
notYet at construct = MkRefusal at (NotImplemented construct)

-- A stored relation's name, as the author's refusals spell it.
relationOf : QualCatalog -> Lookup QualName
relationOf q = mapLookup (MkQualName (MkSchemaName (catalogText q.schema))) (textUserName (catalogText q.name))

sameRelation : QualName -> QualName -> Bool
sameRelation a b = (a.schema == b.schema) && a.name == b.name

-- Whether a drop entry names this whole relation.
dropsWhole : QualName -> DropEntry -> Bool
dropsWhole q d = case d.name of
  MkTarget (RelTarget r) => sameRelation r q
  MkTarget (AttrTarget _ _) => False

-- Whether a drop entry names this attribute of this relation.
dropsAttr : QualName -> CatalogName -> DropEntry -> Bool
dropsAttr q col d = case d.name of
  MkTarget (AttrTarget r a) => sameRelation r q && a == catalogText col
  MkTarget (RelTarget _) => False

-- Whether a reshape entry names this relation.
reshapesRel : QualName -> ReshapeEntry -> Bool
reshapesRel q r = sameRelation r.relation q

-- A dropped object's refusal when it loses rows no `--drop` names: a table dropped (or replaced under its key by an
-- object of another kind) without its relation named whole.
dropRefusals : List DropEntry -> StoredObject -> List Refusal
dropRefusals ds (MkStoredObject (TypeRelKey q) KTable _ _ _ _ _ _ _) =
  -- an author's table is named by an author's name; no other is an author's relation to authorize
  case relationOf q of
    Found r => if any (dropsWhole r) ds then [] else [MkRefusal (InDescription []) (DropNotAuthorized (MkTarget (RelTarget r)))]
    Missing => []
dropRefusals _ _ = []

-- Whether some dropped table or dropped column of an altered table uses a drop entry.
usedByDrop : List StoredObject -> List (QualName, CatalogName) -> DropEntry -> Bool
usedByDrop dropped usedCols d =
  any (\o => case o of
               MkStoredObject (TypeRelKey q) KTable _ _ _ _ _ _ _ => lookupElim False (\r => dropsWhole r d) (relationOf q)
               _ => False) dropped
    || any (\(r, c) => dropsAttr r c d) usedCols

-- Whether some added column uses a fill entry.
usedByFill : List (QualName, CatalogName) -> FillEntry -> Bool
usedByFill usedFills f = any (\(r, c) => sameRelation r f.relation && catalogText c == f.column) usedFills

-- Whether some reshaped table uses a reshape entry.
usedByReshape : List QualName -> ReshapeEntry -> Bool
usedByReshape usedReshapes r = any (sameRelation r.relation) usedReshapes

-- Whether a column rename entry was matched and consumed by the plan.
usedByRename : List RenameEntry -> RenameEntry -> Bool
usedByRename used r = any (\u => u.renameAt == r.renameAt) used

-- The authorization's entries the plan never uses, and relation renames not drafted yet.
authorizationRefusals : MigrationAuth -> List StoredObject -> List (QualName, CatalogName) -> List (QualName, CatalogName)
                     -> List QualName -> List RenameEntry -> List Refusal
authorizationRefusals auth dropped usedCols usedFills usedReshapes usedRenames =
  concatMap (\r => case r.target of
    RenameRelationTo f t => [notYet (InAuthorization r.renameAt) (ApplyingRelationRename f t)]
    RenameColumnTo rel f t =>
      if usedByRename usedRenames r then []
      else [MkRefusal (InAuthorization r.renameAt) (RenameUnused (MkTarget (AttrTarget rel f)) (MkTarget (AttrTarget rel t)))]) auth.renames
    ++ map (\d => MkRefusal (InAuthorization d.dropAt) (DropUnused d.name))
           (filter (not . usedByDrop dropped usedCols) auth.drops)
    ++ map (\f => MkRefusal (InAuthorization f.fillAt) (FillUnused (fillTarget f)))
           (filter (not . usedByFill usedFills) auth.fills)
    ++ map (\r => MkRefusal (InAuthorization r.reshapeAt) (ReshapeUnused (reshapeTarget r)))
           (filter (not . usedByReshape usedReshapes) auth.reshapes)

-- An object changed under its own key: not drafted yet.
changedRefusal : StoredObject -> Refusal
changedRefusal o = notYet (InDescription []) (ChangingInstalled o.kind (keyParts o.key))

-- Exact retention sets for objects that stay installed past the folder, derived from the same seed sets as
-- `nextObjects` (`rowSeedsOf`, `consumerSeedsOf`, `keptSourcesOf`, `readByOthersOf`):
--   1. `stated`: stated by the next schema (`StatedByNext`);
--   2. `rows`: content-addressed tables (`holdsRows`) and their transitive dependencies in `pool` (`HoldsRows`);
--   3. `consumer`: kept published source views, their support objects, `readByOthers`, and their transitive dependencies
--      in `pool` (`KeptByConsumer`);
--   4. everything else kept from the previous snapshot is kept exclusively by the open compatibility window
--      (`KeptByWindow`).
-- Precedence runs from hardest blocker to most releasable (`StatedByNext > HoldsRows > KeptByConsumer > KeptByWindow`),
-- so `KeptByWindow` is reported only when drafting without the drop, draining, and `--contract` will actually release
-- the holder.
record DropHolders where
  constructor MkDropHolders
  stated   : TotalMap ObjKey ()
  rows     : TotalMap ObjKey ()
  consumer : TotalMap ObjKey ()

dropHoldersOf : History Snapshot -> TotalMap ObjKey () -> List StoredObject -> Target ev -> DropHolders
dropHoldersOf prior stated nextGoalStored goal =
  let sources = keptSourcesOf prior nextGoalStored goal
      pool = retainedOf prior (nextGoalStored ++ sources)
      rows = keptClosure pool (rowSeedsOf pool)
      readBySet = mapFromList (map (\k => (k, ())) (readByOthersOf goal))
      consumerViewsInGoal = filter (\o => isSourceView o && memberMap o.key readBySet) nextGoalStored
      ownGoalObjs = filter (\o => not (isSourceView o && memberMap o.key readBySet)) nextGoalStored
      ownDeps = mapFromList (map (\k => (k, ())) (concatMap (.deps) ownGoalObjs))
      consumerSupportKeys = mapFromList (map (\k => (k, ()))
                              (filter (\k => not (memberMap k ownDeps)) (concatMap (.deps) consumerViewsInGoal)))
      consumerSupportsInGoal = filter (\o => isSourceSupport o && memberMap o.key consumerSupportKeys) nextGoalStored
      consumerInGoal = foldl (\m, o => insertMap o.key () m) emptyMap (consumerViewsInGoal ++ consumerSupportsInGoal)
      statedOwn = mapFromList (filter (\(k, _) => not (memberMap k consumerInGoal)) (mapToList stated))
      consumerClosed = keptClosure pool (consumerSeedsOf pool sources goal)
      consumer = foldl (\m, k => insertMap k () m)
                   (foldl (\m, o => insertMap o.key () m) (unionMapWith (\a, _ => a) consumerClosed consumerInGoal) sources)
                   (readByOthersOf goal) in
  MkDropHolders statedOwn rows consumer

holderIn : DropHolders -> StoredObject -> DropHolder
holderIn hs o =
  if memberMap o.key hs.stated then StatedByNext
  else if memberMap o.key hs.rows then HoldsRows
  else if memberMap o.key hs.consumer then KeptByConsumer
  else KeptByWindow

-- A drop of (part of) the object under `key` that `user`, installed past the folder, depends on.
retainedRefusal : ObjKind -> ObjKey -> DropHolder -> (user : StoredObject) -> Refusal
retainedRefusal kind key holder user =
  notYet (InDescription []) (DroppingRetainedDependency kind (keyParts key) user.kind (keyParts user.key) holder)

-- A login whose session bounds (CONNECTION LIMIT, and statement_timeout for a psql login) alone changed, as the target
-- states it: altered in place when its previous stored form is exactly the target's role with its previous bounds, or
-- when a pre-v6 stored `PsqlLoginRole` (`LoginSessions`, lacking `statement_timeout`) upgrades to `PsqlSessions`.
loginAltered : TotalMap ObjKey (DbObject ev) -> StoredObject -> Lookup (DdlChange ev)
loginAltered goalByKey old@(MkStoredObject k KRole _ _ _ (RoleParts (LoginSessions was)) _ _ _) =
  case lookupMap k goalByKey of
    Found (DbRole (MkRoleObj n LoginRole c)) =>
      if same (MkRoleObj n LoginRole was) then Found (AlterLoginLimit (MkRoleObj n LoginRole c) IsLoginRole) else Missing
    Found (DbRole (MkRoleObj n PsqlLoginRole s)) =>
      if sameLegacyPsql n (MkRoleObj n PsqlLoginRole s)
        then Found (AlterLoginLimit (MkRoleObj n PsqlLoginRole s) IsPsqlLogin)
        else Missing
    _ => Missing
  where
    same : RoleObj -> Bool
    same r = storedOf {ev} (DbRole r) == old
    sameLegacyPsql : SqlIdent -> RoleObj -> Bool
    sameLegacyPsql n r =
      null old.deps
        && old.drop == render (dropSql {ev} (DbRole r))
        && neToList old.statements == neToList (neMap render (legacyPsqlRoleSql n was))
loginAltered goalByKey old@(MkStoredObject k KRole _ _ _ (RoleParts (PsqlSessions wasConn wasTimeout)) _ _ _) =
  case lookupMap k goalByKey of
    Found (DbRole (MkRoleObj n PsqlLoginRole s)) =>
      if storedOf {ev} (DbRole (MkRoleObj n PsqlLoginRole (MkPsqlSession wasConn wasTimeout))) == old
        then Found (AlterLoginLimit (MkRoleObj n PsqlLoginRole s) IsPsqlLogin)
        else Missing
    _ => Missing
loginAltered _ _ = Missing

-- A function whose CREATE FUNCTION definition is identical (or an internals function whose signature and RETURNS clause
-- match while its body/proconfig changes, e.g. toggling `planAdvice` or refreshing a moved-schema body reference)
-- and whose callers grew, shrank, or both: replaced in place (`CREATE OR REPLACE FUNCTION` + `GRANT EXECUTE`, followed
-- by `REVOKE EXECUTE` for each removed caller role), never losing OID or dependents. A `ReaderSchema` SRF or nominal
-- `InternalsSchema` function whose signature or `RETURNS` clause changed fails `sameFunctionDef` and falls through to
-- `planFunctionChange`'s drop-and-recreate path (PostgreSQL refuses `CREATE OR REPLACE` on changed return types, 42P13,
-- and creates an overload on changed parameter types).
functionAltered : TotalMap ObjKey (DbObject ev) -> StoredObject -> Lookup (List (DdlChange ev))
functionAltered goalByKey old@(MkStoredObject k@(FunctionKey q) KFunction _ _ _ (FunctionParts _ oldCallers) _ _ _) =
  case lookupMap k goalByKey of
    Found o@(DbFunction fn) =>
      let next = storedOf {ev} o
          removed = nub (filter (\r => not (any (\c => catalogName c == r) (fnCallers fn))) oldCallers) in
      if sameFunctionDef q old next
        then case allFound parseRoleIdent removed of
          Found revokes => Found (ReplaceFunction fn :: map (RevokeExecute fn) revokes)
          Missing => Missing
        else Missing
    _ => Missing
functionAltered _ _ = Missing

-- A column SELECT grant on a reader-schema view whose key and deps match while its statement/drop spelling transitions
-- from pre-v6 installer-owned `GRANT`/`REVOKE` to `actingFor <root>__reader_owner`: re-issued in place after view
-- ownership transfer.
grantAltered : TotalMap ObjKey (DbObject ev) -> StoredObject -> Lookup (DdlChange ev)
grantAltered goalByKey old@(MkStoredObject k@(GrantObjKey (ColumnKey _ PrivSelect t _)) KGrant ds _ _ _ ow _ _) =
  case parse SchemaSpace (catalogText t.schema) of
    Found (ReaderSchema _) => case lookupMap k goalByKey of
      Found o@(DbGrant _ g) => case storedOf {ev} o of
        MkStoredObject nk KGrant nds _ _ _ now _ _ =>
          if nk == k && now == ow && nds == ds then Found (ReplaceGrant g) else Missing
        _ => Missing
      _ => Missing
    _ => Missing
grantAltered _ _ = Missing

-- A row security policy whose table, name and command (`FOR SELECT` / `FOR INSERT` / `FOR UPDATE` / `FOR DELETE`)
-- match: updated online in place via `ALTER POLICY ... TO <role> USING/WITH CHECK ...` (`AlterPolicy`).
-- A command change (`FOR SELECT` -> `FOR DELETE`) cannot be executed by PostgreSQL `ALTER POLICY` and stays refused.
policyAltered : TotalMap ObjKey (DbObject ev) -> StoredObject -> Lookup (DdlChange ev)
policyAltered goalByKey (MkStoredObject k KPolicy _ (MkNonEmpty oldStmt _) _ _ _ _ _) =
  case lookupMap k goalByKey of
    Found (DbRlsPolicy p@(MkRlsPolicyObj _ _ cmd _ _ _ _)) =>
      let wantCmd = case cmd of
            ForSelect => " AS PERMISSIVE FOR SELECT "
            ForInsert => " AS PERMISSIVE FOR INSERT "
            ForUpdate => " AS PERMISSIVE FOR UPDATE "
            ForDelete => " AS PERMISSIVE FOR DELETE " in
      if isInfixOf wantCmd oldStmt then Found (AlterPolicy p) else Missing
    _ => Missing
policyAltered _ _ = Missing

-- A user table's key column names extracted from its stored PRIMARY KEY or UNIQUE constraint definition
-- (empty for temporal/exclusion constraints).
extractKeyCols : StoredPart -> List CatalogName
extractKeyCols part =
  let def = part.definition in
  if isInfixOf "WITHOUT OVERLAPS" def || isInfixOf "EXCLUDE" def
    then []
    else sort (concatMap toCat (quotedIn Nothing (afterOpen (unpack def))))
  where
    afterOpen : List Char -> List Char
    afterOpen [] = []
    afterOpen ('(' :: cs) = cs
    afterOpen (_ :: cs) = afterOpen cs

    quotedIn : Maybe (List Char) -> List Char -> List (List Char)
    quotedIn Nothing [] = []
    quotedIn Nothing (')' :: _) = []
    quotedIn Nothing ('"' :: cs) = quotedIn (Just []) cs
    quotedIn Nothing (_ :: cs) = quotedIn Nothing cs
    quotedIn (Just acc) [] = [reverse acc]
    quotedIn (Just acc) ('"' :: '"' :: cs) = quotedIn (Just ('"' :: acc)) cs
    quotedIn (Just acc) ('"' :: cs) = reverse acc :: quotedIn Nothing cs
    quotedIn (Just acc) (c :: cs) = quotedIn (Just (c :: acc)) cs

    toCat : List Char -> List CatalogName
    toCat s = case readCatalogName (pack s) of
      Found c => [c]
      Missing => []

keyShapeCols : KeyShape -> List CatalogName
keyShapeCols (PlainKey cols _) = sort (map catalogName (neToList cols))
keyShapeCols (TemporalKey _ _ _) = []

-- Convert a `--fill` scalar value to a SQL literal of the added column's type.
fillNumOrTyped : SqlType -> FillValue -> Either FillExpects SqlLit
fillNumOrTyped _ (FillInteger n) = Right (LitInt n)
fillNumOrTyped ty (FillText s) = case typedLit ty s of
  IsTextLit l => Right l
  TextHasNul => Left FillExpectsNumber
fillNumOrTyped _ (FillBoolean _) = Left FillExpectsNumber

fillSqlLit : SqlType -> FillValue -> Either FillExpects SqlLit
fillSqlLit (TyBuiltin TBool) (FillBoolean b) = Right (LitBool b)
fillSqlLit (TyBuiltin TBool) _ = Left FillExpectsBool
fillSqlLit (TyBuiltin TInt2) (FillInteger n) =
  if n >= -32768 && n <= 32767 then Right (LitInt n) else Left FillExpectsInt2
fillSqlLit (TyBuiltin TInt2) _ = Left FillExpectsInt2
fillSqlLit (TyBuiltin TInt4) (FillInteger n) =
  if n >= -2147483648 && n <= 2147483647 then Right (LitInt n) else Left FillExpectsInt4
fillSqlLit (TyBuiltin TInt4) _ = Left FillExpectsInt4
fillSqlLit (TyBuiltin TInt8) (FillInteger n) =
  if n >= -9223372036854775808 && n <= 9223372036854775807 then Right (LitInt n) else Left FillExpectsInt8
fillSqlLit (TyBuiltin TInt8) _ = Left FillExpectsInt8
fillSqlLit (TyBuiltin TText) (FillText s) = case textLit s of
  IsTextLit l => Right l
  TextHasNul => Left FillExpectsText
fillSqlLit (TyBuiltin TText) _ = Left FillExpectsText
fillSqlLit ty@(TyBuiltin TFloat4) v = fillNumOrTyped ty v
fillSqlLit ty@(TyBuiltin TFloat8) v = fillNumOrTyped ty v
fillSqlLit ty@(TyBuiltin TNumeric) v = fillNumOrTyped ty v
fillSqlLit ty@(TyNumeric _ _) v = fillNumOrTyped ty v
fillSqlLit ty (FillText s) = case typedLit ty s of
  IsTextLit l => Right l
  TextHasNul => Left FillExpectsTyped
fillSqlLit _ _ = Left FillExpectsTyped

-- Whether a stored constraint is a check (RowCheck / ColumnCheck) that can be added NOT VALID and validated online.
checkAddOf : QualIdent -> TableConstraint -> Lookup NotValidAdd
checkAddOf tq c@(RowCheck _ _) = Found (CheckAdd tq c Refl)
checkAddOf tq c@(ColumnCheck _ _ _ _) = Found (CheckAdd tq c Refl)
checkAddOf _ (UniqueKey _ _) = Missing

-- Build the online unique B-tree IndexObj for an added plain UNIQUE constraint.
uniqueIndexFor : QualIdent -> SqlIdent -> KeyShape -> Lookup IndexObj
uniqueIndexFor tq n (PlainKey cols _) =
  let keys = neMap (\c => KeyColumn c DefaultOpClass SortAsc) cols in
  case checkBool (neLength keys + length (the (List SqlIdent) []) <= 32) of
    IsTrue ok => Found (MkIndexObj n tq (BtreeIndex UniqueIndex keys [] ok) AllRows)
    IsFalse _ => Missing
uniqueIndexFor _ _ (TemporalKey _ _ _) = Missing

-- Parse a stored table constraint's identifier back through Name.parse so DROP CONSTRAINT prints identically to CREATE.
parseTableConstraintIdent : IdentName -> StoredConstraint -> Lookup SqlIdent
parseTableConstraintIdent tn (MkStoredConstraint CheckConstraint part) =
  case parse (TableConstraintSpace tn) (catalogText part.name) of
    Found o@(TableConstraint _ (DeclaredConstraint _)) => Found (spell o)
    _ => case parse RelationSpace (catalogText part.name) of
           Found o@(Derived UniqueName (OnUser tn' _)) => if tn' == tn then Found (spell o) else Missing
           _ => Missing
parseTableConstraintIdent tn (MkStoredConstraint (RefinementConstraint _) part) =
  case parse (TableConstraintSpace tn) (catalogText part.name) of
    Found o@(TableConstraint _ (ColumnCheck _ _)) => Found (spell o)
    _ => Missing
parseTableConstraintIdent tn (MkStoredConstraint UniqueConstraint part) =
  case parse RelationSpace (catalogText part.name) of
    Found o@(Derived UniqueName (OnUser tn' _)) => if tn' == tn then Found (spell o) else Missing
    Found o@(Derived ExclusionName (OnUser tn' _)) => if tn' == tn then Found (spell o) else Missing
    _ => Missing

parsePrimaryKeyIdent : IdentName -> StoredPart -> Lookup SqlIdent
parsePrimaryKeyIdent tn part =
  case parse RelationSpace (catalogText part.name) of
    Found o@(Derived PrimaryKeyName (OnUser tn' _)) => if tn' == tn then Found (spell o) else Missing
    _ => Missing

parseUserColumnIdent : CatalogName -> Lookup SqlIdent
parseUserColumnIdent c = case parse ColumnSpace (catalogText c) of
  Found o@(UserColumn _) => Found (spell o)
  _ => Missing

parseNotNullIdent : IdentName -> CatalogName -> Lookup SqlIdent
parseNotNullIdent tn nn = case parse (TableConstraintSpace tn) (catalogText nn) of
  Found o@(TableConstraint _ (NotNullOf _)) => Found (spell o)
  _ => Missing

parseIndexIdent : CatalogName -> Lookup SqlIdent
parseIndexIdent nm = case parse RelationSpace (catalogText nm) of
  Found o@(Derived IndexName _) => Found (spell o)
  Found o@(Derived UniqueName _) => Found (spell o)
  Found o@(Derived ExclusionName _) => Found (spell o)
  Found o@(Content IndexContent _) => Found (spell o)
  _ => Missing

parseIndexQual : QualCatalog -> Lookup QualIdent
parseIndexQual (MkQualCatalog sch nm) = case (parse SchemaSpace (catalogText sch), parseIndexIdent nm) of
  (Found s, Found i) => Found (MkQualIdent (spell s) i)
  _ => Missing

parseDomainCheckIdent : IdentName -> StoredPart -> Lookup SqlIdent
parseDomainCheckIdent dn part = case parse (TableConstraintSpace dn) (catalogText part.name) of
  Found o@(TableConstraint _ (DomainCheck _)) => Found (spell o)
  _ => Missing

-- Whether a stored constraint is automatically dropped by PostgreSQL when any column in `droppedCols` is dropped.
constraintTouchesDroppedCol : List CatalogName -> StoredConstraint -> Bool
constraintTouchesDroppedCol droppedCols (MkStoredConstraint (RefinementConstraint col) _) =
  any (== col) droppedCols
constraintTouchesDroppedCol droppedCols (MkStoredConstraint _ part) =
  any (\c => isInfixOf ("\"" ++ catalogText c ++ "\"") part.definition) droppedCols

-- Whether a stored object is a column grant on `(tq, col)`.
isColGrantOn : QualCatalog -> CatalogName -> StoredObject -> Bool
isColGrantOn tq col (MkStoredObject (GrantObjKey (ColumnKey _ _ q c)) KGrant _ _ _ _ _ _ _) =
  q == tq && c == col
isColGrantOn _ _ _ = False

-- Whether an object kept from the previous snapshot references column `col` of table `k`.
keptObjectUsesColumn : ObjKey -> QualCatalog -> CatalogName -> StoredObject -> Bool
keptObjectUsesColumn k tq col o =
  if isColGrantOn tq col o then True
  else if any (== k) o.deps then case o.kind of
    KView => True
    KFunction => isInfixOf ("\"" ++ catalogText col ++ "\"") (concat (neToList o.statements))
    KWriteFunction => isInfixOf ("\"" ++ catalogText col ++ "\"") (concat (neToList o.statements))
    KIndex => isInfixOf ("\"" ++ catalogText col ++ "\"") (concat (neToList o.statements))
    KPolicy => isInfixOf ("\"" ++ catalogText col ++ "\"") (concat (neToList o.statements))
    _ => False
  else False

-- Look up a table's QualIdent by its TypeRelKey in `goalByKey` or by parsing its stored schema & name.
tableQualOf : TotalMap ObjKey (DbObject ev) -> ObjKey -> Lookup QualIdent
tableQualOf goalByKey k = case lookupMap k goalByKey of
  Found (DbTable t) => Found t.name
  _ => case k of
    TypeRelKey q => case parse SchemaSpace (catalogText q.schema) of
      Found so =>
        let rel = case so of
                    InternalsSchema _ => parse InternalRelationSpace (catalogText q.name)
                    _ => parse RelationSpace (catalogText q.name) in
        mapLookup (\ro => MkQualIdent (spell so) (spell ro)) rel
      Missing => Missing
    _ => Missing

dedupByKey : (a -> ObjKey) -> List a -> List a
dedupByKey keyOf xs = reverse (fst (foldl (\(acc, seen), x =>
  let k = keyOf x in
  if memberMap k seen then (acc, seen) else (x :: acc, insertMap k () seen)) ([], emptyMap) xs))

-- One resolved, collision-free, topologically ordered in-place column rename on an installed user table.
record AppliedColRename where
  constructor MkAppliedColRename
  entry        : RenameEntry
  tableKey     : ObjKey
  tableQual    : QualIdent
  tableName    : IdentName
  relQual      : QualName
  fromCol      : SqlIdent
  toCol        : SqlIdent
  toIdent      : IdentName
  fromNotNull  : SqlIdent
  toNotNull    : SqlIdent

record ResolvedColRenames where
  constructor MkResolvedColRenames
  byTable     : TotalMap ObjKey (List AppliedColRename)
  colMaps     : TotalMap ObjKey (TotalMap String String)
  usedEntries : List RenameEntry
  refusals    : List Refusal

emptyResolvedColRenames : ResolvedColRenames
emptyResolvedColRenames = MkResolvedColRenames emptyMap emptyMap [] []

dropsAttrStr : QualName -> String -> DropEntry -> Bool
dropsAttrStr q col d = case d.name of
  MkTarget (AttrTarget r a) => sameRelation r q && a == col
  MkTarget (RelTarget _) => False

-- Resolve every applicable `--rename <schema>.<table>.<from>=<schema>.<table>.<to>` against `olds` (post-schema-move)
-- and `goalByKey`, verifying non-collision against surviving columns (accounting for chains, `--drop`, and `--fill`)
-- and topologically ordering chains (`b -> c` before `a -> b`). Cyclic column swaps fail closed with `GZ0090`.
resolveColumnRenames : MigrationAuth -> List StoredObject -> TotalMap ObjKey (DbObject ev) -> ResolvedColRenames
resolveColumnRenames auth olds goalByKey =
  let colEntries = concatMap (\e => case e.target of
        RenameColumnTo r f t => [(e, r, f, t)]
        RenameRelationTo _ _ => []) auth.renames in
  case colEntries of
    [] => emptyResolvedColRenames
    _ =>
      let oldTablesByRel = foldl (\m, o => case o of
            MkStoredObject k@(TypeRelKey tqCat) KTable _ _ _ (TableParts _ ocols _ _ _) _ _ _ =>
              case relationOf tqCat of
                Found rq => insertMap (rq.schema.schemaText, rq.name.userNameText) (k, rq, neToList ocols) m
                Missing => m
            _ => m) (the (TotalMap (String, String) (ObjKey, QualName, List StoredColumn)) emptyMap) olds
          grouped = foldl (\m, item@(_, r, _, _) =>
            let pair = (r.schema.schemaText, r.name.userNameText) in
            case lookupMap pair oldTablesByRel of
              Found (tk, _, _) => insertWithMap (++) tk [item] m
              Missing => m) (the (TotalMap ObjKey (List (RenameEntry, QualName, String, String))) emptyMap) colEntries in
      foldl (resolveOne oldTablesByRel) emptyResolvedColRenames (mapToList grouped)
  where
    pruneCands : QualName -> TotalMap String StoredColumn -> TotalMap String StoredColumn
              -> Nat -> List (RenameEntry, QualName, String, String)
              -> List (RenameEntry, QualName, String, String)
    pruneCands _ _ _ Z cs = cs
    pruneCands rq oldMap newMap (S fuel) cs =
      let keepOne = \(_, _, f, t) =>
            (not (memberMap t oldMap)
              || any (\(_, _, f', _) => f' == t) cs
              || any (dropsAttrStr rq t) auth.drops)
            && (not (memberMap f newMap)
              || any (\(_, _, _, t') => t' == f) cs
              || any (\fe => sameRelation fe.relation rq && fe.column == f) auth.fills)
          cs' = filter keepOne cs in
      if length cs' == length cs then cs else pruneCands rq oldMap newMap fuel cs'

    buildApplied : ObjKey -> QualIdent -> IdentName -> QualName
                -> TotalMap String StoredColumn -> TotalMap String StoredColumn
                -> (RenameEntry, QualName, String, String) -> Lookup AppliedColRename
    buildApplied tk tq tn rq oldMap newMap (e, _, f, t) =
      case (lookupMap f oldMap, lookupMap t newMap, identName t) of
        (Found oc, Found nc, IsIdentName tIdent) =>
          case (parseUserColumnIdent oc.name, parseUserColumnIdent nc.name, parseNotNullIdent tn oc.notNull, parseNotNullIdent tn nc.notNull) of
            (Found fc, Found tc, Found fnn, Found tnn) =>
              Found (MkAppliedColRename e tk tq tn rq fc tc tIdent fnn tnn)
            _ => Missing
        _ => Missing

    resolveOne : TotalMap (String, String) (ObjKey, QualName, List StoredColumn)
              -> ResolvedColRenames -> (ObjKey, List (RenameEntry, QualName, String, String)) -> ResolvedColRenames
    resolveOne oldTablesByRel acc (tk, cands) = case lookupMap tk goalByKey of
      Found (DbTable tbl) => case (identObj tbl.name.name, tk) of
        (UserRelation tn, TypeRelKey tqCat) => case lookupMap (catalogText tqCat.schema, catalogText tqCat.name) oldTablesByRel of
          Found (_, rq, ocols) =>
            let oldMap = mapFromList (map (\oc => (catalogText oc.name, oc)) ocols)
                newMap = mapFromList (map (\tc => (identText (columnName tc), storedColumn tc)) (neToList tbl.columns))
                present = filter (\(_, _, f, t) => memberMap f oldMap && memberMap t newMap) cands
                valid = pruneCands rq oldMap newMap (length present) present in
            case valid of
              [] => acc
              _ =>
                let byFrom = mapFromList (map (\x@(_, _, f, _) => (f, x)) valid)
                    nodes = map (\(_, _, f, _) => f) valid
                    -- Edge `(f2 -> f1)` whenever `t1 == f2` so `f2 -> t2` runs BEFORE `f1 -> t1`.
                    edges = concatMap (\(_, _, f1, t1) => if memberMap t1 byFrom then [(t1, f1)] else []) valid in
                case topoSort (graphFromEdges nodes edges) of
                  Cyclic _ =>
                    let cycRefs = map (\(e, r, f, t) => notYet (InAuthorization e.renameAt) (ApplyingColumnRename r f t)) valid
                        used = map (\(e, _, _, _) => e) valid in
                    { usedEntries $= (++ used), refusals $= (++ cycRefs) } acc
                  Ordered orderedFroms =>
                    let orderedCands = concatMap (\f => case lookupMap f byFrom of { Found x => [x]; Missing => [] }) orderedFroms in
                    case allFound (buildApplied tk tbl.name tn rq oldMap newMap) orderedCands of
                      Found ars =>
                        let cm = mapFromList (map (\ar => (identText ar.fromCol, identText ar.toCol)) ars)
                            used = map (.entry) ars in
                        { byTable $= insertMap tk ars
                        , colMaps $= insertMap tk cm
                        , usedEntries $= (++ used) } acc
                      Missing => acc
          Missing => acc
        _ => acc
      _ => acc

-- Project `KForeignKey` and `KIndex` objects in `olds` across `colMaps` (every table's applied column renames):
-- - `KForeignKey`s referencing or owned by a column-renamed table update their `ForeignKeyParts` and `FOREIGN KEY` /
--   `REFERENCES` column lists (PostgreSQL updates `conkey`/`confkey` automatically by `attnum`);
-- - `KIndex`es keeping their `IndexKey` (e.g. partial unique indexes) rewrite their `USING ...` column references;
-- - `KIndex`es whose name changed (e.g. planned B-tree / GIN indexes `T__old__idx` -> `T__new__idx`) match 1-to-1
--   against newly introduced `KIndex`es on the same table and emit catalog-only `RenameIndex` (`ALTER INDEX ... RENAME
--   TO ...`, zero rebuild).
projectFksAndIndexes : TotalMap ObjKey (TotalMap String String) -> List StoredObject -> List StoredObject
                    -> (List StoredObject, List (DdlChange ev))
projectFksAndIndexes colMaps olds news =
  if mapSize colMaps == 0 then (olds, [])
  else
    let oldKeys = mapFromList (map (\o => (o.key, ())) olds)
        newsByKey = mapFromList (map (\o => (o.key, o)) news)
        -- Newly added indexes grouped by owning table key for 1-to-1 rename matching.
        newIdxsByTbl = foldl (\m, o => case o of
          MkStoredObject k@(IndexKey _) KIndex _ (MkNonEmpty _ []) _ _ (OwnedBy _ tblKey) _ _ =>
            if not (memberMap k oldKeys) && memberMap tblKey colMaps
              then insertWithMap (++) tblKey [o] m
              else m
          _ => m) (the (TotalMap ObjKey (List StoredObject)) emptyMap) news
        (revOlds, _, revRens) = foldl (stepOne newsByKey newIdxsByTbl) ([], the (TotalMap ObjKey ()) emptyMap, []) olds in
    (reverse revOlds, reverse revRens)
  where
    colMapOf : ObjKey -> TotalMap String String
    colMapOf k = case lookupMap k colMaps of
      Found m => m
      Missing => emptyMap

    indexSignature : String -> Maybe (Bool, String)
    indexSignature stmt =
      let (isUniq, okHead) =
            if startsWithStr "CREATE UNIQUE INDEX " stmt then (True, True)
            else if startsWithStr "CREATE INDEX " stmt then (False, True)
            else (False, False) in
      if not okHead then Nothing
      else case findSubstrFrom " ON " stmt 0 of
        Nothing => Nothing
        Just pos => Just (isUniq, prim__strSubstr pos (prim__strLength stmt - pos) stmt)

    stepOne : TotalMap ObjKey StoredObject -> TotalMap ObjKey (List StoredObject)
           -> (List StoredObject, TotalMap ObjKey (), List (DdlChange ev)) -> StoredObject
           -> (List StoredObject, TotalMap ObjKey (), List (DdlChange ev))
    stepOne _ _ (acc, claimed, rens) o@(MkStoredObject (ConstraintKey childQ conNm) KForeignKey deps stmts dropSql (ForeignKeyParts ps) own naming _) =
      let childKey = TypeRelKey childQ
          parentKey = case filter (\d => isRelation d && d /= childKey) deps of
                        (p :: _) => p
                        [] => childKey
          cMap = colMapOf childKey
          pMap = colMapOf parentKey in
      if mapSize cMap == 0 && mapSize pMap == 0 then (o :: acc, claimed, rens)
      else
        let newPs = neMap (\(c, p) => (renameCatalogWith cMap c, renameCatalogWith pMap p)) ps
            newStmts = neMap (rewriteFkStmt cMap pMap) stmts in
        (MkStoredObject (ConstraintKey childQ conNm) KForeignKey deps newStmts dropSql (ForeignKeyParts newPs) own naming Refl :: acc, claimed, rens)
    stepOne newsByKey newIdxsByTbl (acc, claimed, rens) o@(MkStoredObject (IndexKey idxQ) KIndex deps (MkNonEmpty stmt []) dropSql pts own@(OwnedBy _ tblKey) naming _) =
      let cMap = colMapOf tblKey in
      if mapSize cMap == 0 then (o :: acc, claimed, rens)
      else
        let projStmt = rewriteAfterMarker " USING " cMap stmt
            k = IndexKey idxQ in
        if memberMap k newsByKey then
          (MkStoredObject (IndexKey idxQ) KIndex deps (MkNonEmpty projStmt []) dropSql pts own naming Refl :: acc, claimed, rens)
        else case indexSignature projStmt of
          Nothing => (o :: acc, claimed, rens)
          Just projSig =>
            let matches = filter (\cand =>
                  not (memberMap cand.key claimed)
                    && cand.deps == deps
                    && (case cand.statements of
                          MkNonEmpty cs [] => indexSignature cs == Just projSig
                          _ => False)) (lookupList tblKey newIdxsByTbl) in
            case matches of
              [newIdx@(MkStoredObject nk@(IndexKey newIdxQ) KIndex _ _ _ _ _ _ _)] =>
                case (parseIndexQual idxQ, parseIndexIdent newIdxQ.name) of
                  (Found oldQ, Found newNm) =>
                    (newIdx :: acc, insertMap nk () claimed, RenameIndex oldQ newNm :: rens)
                  _ => (o :: acc, claimed, rens)
              _ => (o :: acc, claimed, rens)
    stepOne _ _ (acc, claimed, rens) o = (o :: acc, claimed, rens)

-- The collected changes and metadata from classifying every `Changed` nominal object in a migration.
record AlterPlan (0 ev : Evidence) where
  constructor MkAlterPlan
  clearStored      : List (DdlChange ev)
  rebuiltDrops     : List StoredObject
  rebuiltCreates   : List (DbObject ev)
  reboundFks       : List ForeignKeyObj
  domainPre        : List (DdlChange ev)
  domainPostTablePre : List (DdlChange ev)
  domainValidates  : List (DdlChange ev)
  tablePre         : List (DdlChange ev)
  indexRenames     : List (DdlChange ev)
  uniqueBuild      : List (DdlChange ev)
  uniqueAttach     : List (DdlChange ev)
  checkValidates   : List (DdlChange ev)
  tableReshapes    : List (DdlChange ev)
  refills          : List (DdlChange ev)
  inPlaceOthers    : List (DdlChange ev)
  -- Old dependencies of objects handled by `inPlaceOthers` (must stay until `inPlaceOthers` runs).
  protectedOldDeps : List ObjKey
  -- Old dependencies of `RefillStored` tables (must stay until `RefillStored` runs its `Redeps`).
  refillOldDeps    : List ObjKey
  alteredTableKeys : List ObjKey
  -- For FK re-binding: (tableKey, dropped key col sets, new covering key col sets, retyped col names).
  droppedTableKeys : List (ObjKey, List (List CatalogName), List (List CatalogName), List CatalogName)
  usedAttrDrops    : List (QualName, CatalogName)
  usedFills        : List (QualName, CatalogName)
  usedReshapes     : List QualName
  usedRenames      : List RenameEntry
  alterRefusals    : List Refusal

emptyAlterPlan : AlterPlan ev
emptyAlterPlan = MkAlterPlan [] [] [] [] [] [] [] [] [] [] [] [] [] [] [] [] [] [] [] [] [] [] [] []

mergeAlterPlan : AlterPlan ev -> AlterPlan ev -> AlterPlan ev
mergeAlterPlan a b =
  MkAlterPlan
    (a.clearStored ++ b.clearStored)
    (a.rebuiltDrops ++ b.rebuiltDrops)
    (a.rebuiltCreates ++ b.rebuiltCreates)
    (a.reboundFks ++ b.reboundFks)
    (a.domainPre ++ b.domainPre)
    (a.domainPostTablePre ++ b.domainPostTablePre)
    (a.domainValidates ++ b.domainValidates)
    (a.tablePre ++ b.tablePre)
    (a.indexRenames ++ b.indexRenames)
    (a.uniqueBuild ++ b.uniqueBuild)
    (a.uniqueAttach ++ b.uniqueAttach)
    (a.checkValidates ++ b.checkValidates)
    (a.tableReshapes ++ b.tableReshapes)
    (a.refills ++ b.refills)
    (a.inPlaceOthers ++ b.inPlaceOthers)
    (a.protectedOldDeps ++ b.protectedOldDeps)
    (a.refillOldDeps ++ b.refillOldDeps)
    (a.alteredTableKeys ++ b.alteredTableKeys)
    (a.droppedTableKeys ++ b.droppedTableKeys)
    (a.usedAttrDrops ++ b.usedAttrDrops)
    (a.usedFills ++ b.usedFills)
    (a.usedReshapes ++ b.usedReshapes)
    (a.usedRenames ++ b.usedRenames)
    (a.alterRefusals ++ b.alterRefusals)

-- Precomputed O(N log N) catalog indexes built once in `planAllAlters` so classifying every changed object takes
-- O(log N) per lookup instead of scanning `olds`, `news`, `keptFromOld`, or `goal`.
record AlterIndex (0 ev : Evidence) where
  constructor MkAlterIndex
  goalByKey         : TotalMap ObjKey (DbObject ev)
  holders           : DropHolders
  oldTableKeys      : TotalMap ObjKey ()
  oldPolicies       : List StoredObject
  allDomSet         : TotalMap ObjKey ()
  compDoms          : TotalMap ObjKey (List ObjKey)
  oldGrantsByOwner  : TotalMap ObjKey (List StoredObject)
  oldColGrants      : TotalMap (QualCatalog, CatalogName) (List StoredObject)
  newColGrants      : TotalMap (QualCatalog, CatalogName) (List StoredObject)
  keptByDep         : TotalMap ObjKey (List StoredObject)
  newsNonGrantByDep : TotalMap ObjKey ()
  newsAllByDep      : TotalMap ObjKey ()

indexByDep : (StoredObject -> Bool) -> List StoredObject -> TotalMap ObjKey (List StoredObject)
indexByDep keep objs =
  foldl (\m, o => if keep o
    then foldl (\m', d => if d == o.key then m' else insertWithMap (++) d [o] m') m o.deps
    else m) emptyMap objs

depPresence : (StoredObject -> Bool) -> List StoredObject -> TotalMap ObjKey ()
depPresence keep objs =
  foldl (\m, o => if keep o
    then foldl (\m', d => if d == o.key then m' else insertMap d () m') m o.deps
    else m) emptyMap objs

indexColGrants : List StoredObject -> TotalMap (QualCatalog, CatalogName) (List StoredObject)
indexColGrants objs =
  foldl (\m, o => case o of
    MkStoredObject (GrantObjKey (ColumnKey _ _ q c)) KGrant _ _ _ _ _ _ _ => insertWithMap (++) (q, c) [o] m
    _ => m) emptyMap objs

indexGrantsByOwner : List StoredObject -> TotalMap ObjKey (List StoredObject)
indexGrantsByOwner objs =
  foldl (\m, o => case (o.kind, o.owner) of
    (KGrant, OwnedBy _ p) => insertWithMap (++) p [o] m
    _ => m) emptyMap objs

buildAlterIndex : DropHolders -> List StoredObject -> List StoredObject -> List StoredObject -> List (DbObject ev) -> AlterIndex ev
buildAlterIndex holders olds news keptFromOld goal =
  let oldTbls = mapFromList (concatMap (\o => case o.kind of { KTable => [(o.key, ())]; _ => [] }) olds)
      oldPols = filter (\o => case o.kind of { KPolicy => True; _ => False }) olds
      domSet = mapFromList (concatMap (\o => case o.kind of { KDomain => [(o.key, ())]; _ => [] }) (olds ++ news))
      cDoms = compositeDomainsOf domSet (olds ++ news) in
  MkAlterIndex
    (mapFromList (map (\o => (objKey o, o)) goal))
    holders
    oldTbls
    oldPols
    domSet
    cDoms
    (indexGrantsByOwner olds)
    (indexColGrants olds)
    (indexColGrants news)
    (indexByDep (\_ => True) keptFromOld)
    (depPresence (\n => case n.kind of { KGrant => False; _ => True }) news)
    (depPresence (\_ => True) news)

-- Filter a small candidate list of old grants to those surviving unchanged in `goalByKey`.
survivingGrants : List StoredObject -> TotalMap ObjKey (DbObject ev) -> (List StoredObject, List (DbObject ev))
survivingGrants cands goalByKey =
  foldr (\old, (ds, cs) => case lookupMap old.key goalByKey of
    Found o => if storedOf {ev} o == old then (old :: ds, o :: cs) else (ds, cs)
    Missing => (ds, cs)) ([], []) cands

-- Classify one changed KView: SourceBarrierView / ConsumerBarrierView whose `security_barrier` option alone changed
-- (`AlterViewBarrier`), SourceBarrierView / ConsumerBarrierView with a body change (`ReplaceView`), v5->v6
-- ReaderBarrierView (`TransferReplaceView`), or v6 ReaderBarrierView whose columns/query changed (drop grants + drop
-- view before alters, recreate after alters).
planViewChange : AlterIndex ev -> StoredObject -> AlterPlan ev
planViewChange ix old@(MkStoredObject k KView ds _ _ _ _ _ _) =
  case lookupMap k ix.goalByKey of
    Found (DbView v@(MkViewObj _ SourceBarrierView _ (PublisherOwns owner _) _ _)) =>
      let ownerRole = roleKey (roleIdent owner)
          oldTbls = mapFromList (map (\d => (d, ())) (filter isRelation ds))
          pubPolicies = map (.key) (filter (\p => elem ownerRole p.deps && any (\d => memberMap d oldTbls) p.deps) ix.oldPolicies)
          change : DdlChange ev
          change = if onlyBarrierOptionChanged old (storedOf {ev} (DbView v))
                     then AlterViewBarrier v
                     else ReplaceView v in
      { inPlaceOthers := [change], protectedOldDeps := ds ++ pubPolicies } emptyAlterPlan
    Found (DbView v@(MkViewObj _ ConsumerBarrierView _ (ImporterOwns _ _) _ _)) =>
      let change : DdlChange ev
          change = if onlyBarrierOptionChanged old (storedOf {ev} (DbView v))
                     then AlterViewBarrier v
                     else ReplaceView v in
      { inPlaceOthers := [change], protectedOldDeps := ds } emptyAlterPlan
    Found (DbView v@(MkViewObj _ ReaderBarrierView _ (ReaderOwns _ _) _ _)) =>
      if not (any isRole ds)
        then { inPlaceOthers := [TransferReplaceView v], protectedOldDeps := ds } emptyAlterPlan
        else
          let hasRetainedDep = memberMap k ix.keptByDep
              hasOtherDep = memberMap k ix.newsNonGrantByDep in
          if hasRetainedDep || hasOtherDep
            then { alterRefusals := [changedRefusal old] } emptyAlterPlan
            else
              let (gDrops, gCreates) = survivingGrants (lookupList k ix.oldGrantsByOwner) ix.goalByKey in
              { rebuiltDrops := old :: gDrops, rebuiltCreates := DbView v :: gCreates } emptyAlterPlan
    _ => { alterRefusals := [changedRefusal old] } emptyAlterPlan
planViewChange _ old = { alterRefusals := [changedRefusal old] } emptyAlterPlan

-- Classify one changed KFunction: identical body with growing/shrinking callers or same-signature internals function
-- (`ReplaceFunction` + `RevokeExecute` for removed callers), leaf ReaderSchema function (e.g. `bp__*` SRF whose
-- RETURNS TABLE changed), or leaf nominal InternalsSchema function whose signature changed (e.g. `watch_poll` or a
-- future nominal internals function), dropped before alters (under `actingFor` owner) and recreated after.
planFunctionChange : AlterIndex ev -> StoredObject -> AlterPlan ev
planFunctionChange ix old@(MkStoredObject k@(FunctionKey q) KFunction ds _ _ _ _ nm _) =
  case functionAltered ix.goalByKey old of
    Found cs => { inPlaceOthers := cs, protectedOldDeps := ds } emptyAlterPlan
    Missing => case parse SchemaSpace (catalogText q.schema) of
      Found (ReaderSchema _) =>
        case lookupMap k ix.goalByKey of
          Found (DbFunction fn) =>
            let hasRetainedDep = memberMap k ix.keptByDep
                hasOtherDep = memberMap k ix.newsAllByDep in
            if hasRetainedDep || hasOtherDep
              then { alterRefusals := [changedRefusal old] } emptyAlterPlan
              else { rebuiltDrops := [old], rebuiltCreates := [DbFunction fn] } emptyAlterPlan
          _ => { alterRefusals := [changedRefusal old] } emptyAlterPlan
      Found (InternalsSchema _) =>
        case (nm, lookupMap k ix.goalByKey) of
          (AuthorNamed, Found o@(DbFunction fn)) =>
            let next = storedOf {ev} o
                sigChanged = case (functionSigOf old, functionSigOf next) of
                  (Found s1, Found s2) => s1 /= s2
                  _ => False
                hasRetainedDep = memberMap k ix.keptByDep
                hasOtherDep = memberMap k ix.newsAllByDep in
            if not sigChanged || hasRetainedDep || hasOtherDep
              then { alterRefusals := [changedRefusal old] } emptyAlterPlan
              else { rebuiltDrops := [old], rebuiltCreates := [DbFunction fn] } emptyAlterPlan
          _ => { alterRefusals := [changedRefusal old] } emptyAlterPlan
      _ => { alterRefusals := [changedRefusal old] } emptyAlterPlan
planFunctionChange _ old = { alterRefusals := [changedRefusal old] } emptyAlterPlan

-- Parse the integer code list inside `CHECK (VALUE = ANY (ARRAY[...]::int2[]))` from a rendered domain constraint's characters.
-- Used to prove that a replaced enumeration domain CHECK strictly widens its previous allowed set (`oldCodes ⊆ newCodes`).
parseInt2EnumCheck : List Char -> Maybe (List Integer)
parseInt2EnumCheck chars =
  case breakOn (unpack "CHECK (VALUE = ANY (ARRAY[") chars of
    Nothing => Nothing
    Just rest =>
      case stripSuffixChars (unpack "]::int2[]))") rest of
        Nothing => Nothing
        Just inner => parseCsvInts inner
  where
    stripPrefixChars : List Char -> List Char -> Maybe (List Char)
    stripPrefixChars [] ys = Just ys
    stripPrefixChars (_ :: _) [] = Nothing
    stripPrefixChars (x :: xs) (y :: ys) = if x == y then stripPrefixChars xs ys else Nothing

    breakOn : List Char -> List Char -> Maybe (List Char)
    breakOn _ [] = Nothing
    breakOn pat ys@(_ :: tl) =
      case stripPrefixChars pat ys of
        Just after => Just after
        Nothing => breakOn pat tl

    stripSuffixChars : List Char -> List Char -> Maybe (List Char)
    stripSuffixChars suf xs = map reverse (stripPrefixChars (reverse suf) (reverse xs))

    trimSpaces : List Char -> List Char
    trimSpaces = dropWhile (== ' ')

    splitCommaAcc : List Char -> List Char -> List (List Char)
    splitCommaAcc cur [] = [reverse cur]
    splitCommaAcc cur (',' :: rest) = reverse cur :: splitCommaAcc [] rest
    splitCommaAcc cur (c :: rest) = splitCommaAcc (c :: cur) rest

    parseDigits : Integer -> List Char -> Maybe Integer
    parseDigits acc [] = Just acc
    parseDigits acc (c :: cs) =
      if c >= '0' && c <= '9'
        then parseDigits (acc * 10 + cast (ord c - ord '0')) cs
        else Nothing

    parseSignedInt : List Char -> Maybe Integer
    parseSignedInt [] = Nothing
    parseSignedInt ('-' :: ds@(_ :: _)) = map negate (parseDigits 0 ds)
    parseSignedInt ds@(_ :: _) = parseDigits 0 ds

    parseCsvInts : List Char -> Maybe (List Integer)
    parseCsvInts xs =
      let parts = map (reverse . trimSpaces . reverse . trimSpaces) (splitCommaAcc [] xs) in
      case parts of
        [] => Nothing
        _  => traverse parseSignedInt parts

-- True iff every `(tag, body)` pair in `oldArms` appears unchanged in `newArms` and every tag in `newArms` is distinct
-- (no duplicate WHEN branch can shadow an old arm), proving `oldSumCheck(v) => newSumCheck(v)` for all `v`.
isStrictlyWideningSumCheck : List Char -> List Char -> Bool
isStrictlyWideningSumCheck oldDef newDef =
  case (parseSumArmsCheckParts oldDef, parseSumArmsCheckParts newDef) of
    (Found (oldPre, oldArms), Found (newPre, newArms)) =>
      oldPre == newPre
        && allDistinctTags newArms
        && all (\oa => any (== oa) newArms) oldArms
    _ => False
  where
    allDistinctTags : List (List Char, List Char) -> Bool
    allDistinctTags [] = True
    allDistinctTags ((t, _) :: rest) = not (any (\(t', _) => t' == t) rest) && allDistinctTags rest

-- True iff `nc` replaces a prior CHECK of the same name whose predicate strictly widens the prior CHECK: either an int2
-- enumeration domain whose allowed codes are a superset (`oldCodes ⊆ newCodes`), or a sum domain's `arms__check`
-- preserving the identical `num_nulls` prefix and every existing `WHEN <tag> THEN <body>` branch unchanged while adding
-- new distinct arms.
isStrictlyWideningDomainCheck : List StoredPart -> NamedCheck -> Bool
isStrictlyWideningDomainCheck oldParts nc =
  let name = catalogName nc.name
      newDef = render (domainCheck nc) in
  case find (\p => p.name == name) oldParts of
    Nothing => False
    Just oldPart =>
      case (parseInt2EnumCheck (unpack oldPart.definition), parseInt2EnumCheck (unpack newDef)) of
        (Just oldCodes, Just newCodes) => all (\c => elem c newCodes) oldCodes
        _ => isStrictlyWideningSumCheck (unpack oldPart.definition) (unpack newDef)

-- True iff `nc` replaces a prior CHECK of the same name whose allowed int2 enum codes strictly contain `nc`'s codes
-- (`newCodes ⊂ oldCodes`): an enumeration that lost a value and gained none.
isStrictlyNarrowingDomainCheck : List StoredPart -> NamedCheck -> Bool
isStrictlyNarrowingDomainCheck oldParts nc =
  let name = catalogName nc.name
      newDef = render (domainCheck nc) in
  case (find (\p => p.name == name) oldParts, parseInt2EnumCheck (unpack newDef)) of
    (Just oldPart, Just newCodes) =>
      case parseInt2EnumCheck (unpack oldPart.definition) of
        Just oldCodes => all (\c => elem c oldCodes) newCodes && any (\c => not (elem c newCodes)) oldCodes
        Nothing => False
    _ => False

-- Classify one changed KDomain: base type and deps unchanged, only named CHECK constraints added/dropped/replaced.
-- `postPreHolders` holds the live domain-holder map after TX_PRE's table drops, table alters (`DropColumn` and
-- `DropConstraint`), and table reshapes.
-- A CHECK added to a domain that tables hold: one that widens an enumeration validates over the live rows (they met
-- the narrower CHECK before); one that narrows it, where `narrowsValidated` (under `--contract`, in a plan whose first
-- transaction is TX_PRE), is added validated in TX_PRE after `tablePre` and `tableReshapes` beside the old
-- CHECK's drop, PostgreSQL reading every surviving holder's rows under SHARE and refusing the transaction on a row
-- that holds a retired code; any other validates only over holders proven empty.
planDomainChange : (narrowsValidated : Bool) -> DomainHolders -> TotalMap ObjKey (DbObject ev) -> StoredObject -> AlterPlan ev
planDomainChange narrowsValidated postPreHolders goalByKey old@(MkStoredObject k@(TypeRelKey _) KDomain ds _ dropSql (DomainParts obase ocks) ow nm _) =
  case lookupMap k goalByKey of
    Found o@(DbDomain d) =>
      case (identObj d.name.name, storedOf {ev} o) of
        (UserRelation dn, MkStoredObject nk KDomain nds _ ndrop (DomainParts nbase ncks) now nnm _) =>
          if nk == k && nds == ds && ndrop == dropSql && now == ow && nnm == nm && nbase == obase
            then
              let droppedParts = filter (\c => not (elem c ncks)) ocks
                  addedChecks = filter (\nc => not (elem (MkStoredPart (catalogName nc.name) (render (domainCheck nc))) ocks)) d.checks
                  holderKeys = tablesHoldingDomain k postPreHolders
                  inCompTbl = domainInCompositeTable k postPreHolders in
              case (allFound (parseDomainCheckIdent dn) droppedParts, allFound (tableQualOf goalByKey) holderKeys) of
                (Found dropIds, Found holderQuals) =>
                  if inCompTbl
                    then
                      if all (isStrictlyWideningDomainCheck ocks) addedChecks
                        then
                          let drops = map (AlterDomainDropCheck d.name) dropIds
                              adds = map (AlterDomainAddWidenedInComposite d.name) addedChecks in
                          { domainPre := drops ++ adds } emptyAlterPlan
                        else { alterRefusals := [changedRefusal old] } emptyAlterPlan
                    else
                      let sortedHolders = sortBy (\a, b => compare (catalogQual a) (catalogQual b)) holderQuals
                          addedValidated = \nc : NamedCheck => narrowsValidated && not (null sortedHolders) && isStrictlyNarrowingDomainCheck ocks nc
                          (narrowed, laterValidated) = partition addedValidated addedChecks
                          narrowedNames = map (\nc => catalogName nc.name) narrowed
                          (narrowDropIds, otherDropIds) = partition (\did => any (== catalogName did) narrowedNames) dropIds
                          preDrops = map (AlterDomainDropCheck d.name) otherDropIds
                          narrowDrops = map (AlterDomainDropCheck d.name) narrowDropIds
                          preAdds = map (AlterDomainAddNotValid d.name) laterValidated
                          narrowAdds = map (\nc => AlterDomainAddValidated d.name nc sortedHolders) narrowed
                          vals = map (\nc => case sortedHolders of
                                               [] => AlterDomainValidate d.name nc.name
                                               hs => if isStrictlyWideningDomainCheck ocks nc
                                                       then AlterDomainValidateWidened d.name nc.name
                                                       else AlterDomainValidateEmpty d.name nc.name hs) laterValidated in
                      { domainPre := preDrops ++ preAdds
                      , domainPostTablePre := narrowDrops ++ narrowAdds
                      , domainValidates := vals } emptyAlterPlan
                _ => { alterRefusals := [changedRefusal old] } emptyAlterPlan
            else { alterRefusals := [changedRefusal old] } emptyAlterPlan
        _ => { alterRefusals := [changedRefusal old] } emptyAlterPlan
    _ => { alterRefusals := [changedRefusal old] } emptyAlterPlan
planDomainChange _ _ _ old = { alterRefusals := [changedRefusal old] } emptyAlterPlan

addColumnOnline : Bool -> MigrationAuth -> QualName -> QualIdent -> StoredObject -> ColumnObj
               -> (List (DdlChange ev), List (QualName, CatalogName), List Refusal)
addColumnOnline keepDefault auth relQual tblName old (StoredColumn cn ty nn Supplied) =
  let colStr = identText cn in
  case findFirst (\f => sameRelation f.relation relQual && f.column == colStr) auth.fills of
    Missing => ([], [], [MkRefusal (InDescription []) (FillRequired (AttrTarget relQual colStr))])
    Found fe => case fillSqlLit ty fe.value of
      Left expects => ([], [(relQual, catalogName cn)], [MkRefusal (InAuthorization fe.fillAt) (FillTypeMismatch (AttrTarget relQual colStr) expects)])
      Right lit =>
        let addCol = AddColumn tblName cn ty nn lit (grantsOnColumn tblName cn [])
            changes = if keepDefault then [addCol] else [addCol, DropDefault tblName cn] in
        (changes, [(relQual, catalogName cn)], [])
addColumnOnline _ _ _ _ old _ = ([], [], [changedRefusal old])

-- Each of a table's dropped columns beside the table's dependencies once it is gone (DropColumn's `after`): `before`
-- until the last is dropped, so no type is accounted released while a column yet to drop may hold it, `after` from
-- then on.
withDepsAfter : (before, after : List ObjKey) -> List a -> List (a, List ObjKey)
withDepsAfter _ _ [] = []
withDepsAfter _ after [c] = [(c, after)]
withDepsAfter before after (c :: cs) = (c, before) :: withDepsAfter before after cs

dropColumnOnline : MigrationAuth -> QualName -> QualIdent -> ObjKey -> QualCatalog -> StoredObject -> (after : List ObjKey)
                -> (reoccupied : Bool) -> List StoredObject -> TotalMap (QualCatalog, CatalogName) (List StoredObject)
                -> DropHolders -> StoredColumn
                -> (List (DdlChange ev), List (QualName, CatalogName), List Refusal)
dropColumnOnline auth relQual tblName k tqCat old after reoccupied keptOnTable newColGrants holders oc =
  let colStr = catalogText oc.name
      hasAuth = any (dropsAttr relQual oc.name) auth.drops
      keptUsers = filter (keptObjectUsesColumn k tqCat oc.name) keptOnTable
      liveGrants = if reoccupied then the (List StoredObject) [] else lookupList (tqCat, oc.name) newColGrants
      keptRef = map (\r => retainedRefusal KTable k (holderIn holders r) r) keptUsers
      grantRef = map (\g => retainedRefusal KTable k (holderIn holders g) g)
                     (filter (\g => not (any (\ku => ku.key == g.key) keptUsers)) liveGrants) in
  if not hasAuth
    then ([], [], [MkRefusal (InDescription []) (DropNotAuthorized (MkTarget (AttrTarget relQual colStr)))])
  else if not (null keptRef) || not (null grantRef)
    then ([], [(relQual, oc.name)], keptRef ++ grantRef)
  else case parseUserColumnIdent oc.name of
    Found ci => ([DropColumn tblName ci (grantsOnColumn tblName ci []) after], [(relQual, oc.name)], [])
    Missing => ([], [(relQual, oc.name)], [changedRefusal old])

-- Project a stored column fill across table-local column renames.
projectColFill : TotalMap String String -> StoredFill -> StoredFill
projectColFill _ FillSupplied = FillSupplied
projectColFill colMap (FillGenerated expr) = FillGenerated (replaceQuotedColIdents colMap expr)
projectColFill _ FillXact = FillXact

-- Project a stored primary key definition across table-local column renames.
projectPrimaryKey : TotalMap String String -> StoredPart -> StoredPart
projectPrimaryKey colMap (MkStoredPart n def) = MkStoredPart n (rewriteAfterMarker " PRIMARY KEY (" colMap def)

-- Rewrite a constraint definition whose header name changes to `newIdent` and whose body after `marker` rewrites
-- unqualified column identifiers via `colMap`.
rewriteNamedConstraintDef : SqlIdent -> String -> TotalMap String String -> String -> String
rewriteNamedConstraintDef newIdent marker colMap def =
  case findSubstrFrom marker def 0 of
    Nothing => def
    Just pos =>
      let bodyStart = pos + prim__strLength marker
          body = prim__strSubstr bodyStart (prim__strLength def - bodyStart) def in
      "CONSTRAINT " ++ render (ident newIdent) ++ marker ++ replaceQuotedColIdents colMap body

-- Classify a table's existing stored constraints against `nks` under table-local column renames `tableRenames`,
-- producing:
--   - `matchedNew`: constraints in `nks` satisfied unchanged or via catalog-only `RenameConstraint`;
--   - `colCheckRenames`: per-renamed-column `(fromCol, oldCheckIdent, newCheckIdent)` renames;
--   - `exclRenames`: `(oldExclIdent, newExclIdent)` renames for overlap/exclusion constraints whose name embeds columns;
--   - `droppedCons`: old constraints genuinely dropped (with their post-rename projected key definition for FK rebinding).
record ProjectedCons where
  constructor MkProjectedCons
  matchedNew      : List StoredConstraint
  colCheckRenames : List (CatalogName, SqlIdent, SqlIdent)
  exclRenames     : List (SqlIdent, SqlIdent)
  droppedCons     : List (StoredConstraint, StoredPart)

projectTableConstraints : IdentName -> TotalMap String String -> TotalMap CatalogName AppliedColRename
                       -> List CatalogName -> List StoredConstraint -> List StoredConstraint -> ProjectedCons
projectTableConstraints tn colMap renamedFromSet droppedColNames oks nks =
  foldr classifyOne (MkProjectedCons [] [] [] []) oks
  where
    projectSurviving : StoredConstraint -> StoredConstraint
    projectSurviving (MkStoredConstraint CheckConstraint (MkStoredPart n d)) =
      MkStoredConstraint CheckConstraint (MkStoredPart n (rewriteAfterMarker " CHECK (" colMap d))
    projectSurviving (MkStoredConstraint (RefinementConstraint c) (MkStoredPart n d)) =
      MkStoredConstraint (RefinementConstraint c) (MkStoredPart n (rewriteAfterMarker " CHECK (" colMap d))
    projectSurviving (MkStoredConstraint UniqueConstraint (MkStoredPart n d)) =
      let d1 = rewriteAfterMarker " UNIQUE (" colMap d
          d2 = rewriteAfterMarker " EXCLUDE USING gist (" colMap d1 in
      MkStoredConstraint UniqueConstraint (MkStoredPart n d2)

    classifyOne : StoredConstraint -> ProjectedCons -> ProjectedCons
    classifyOne oc acc =
      if constraintTouchesDroppedCol droppedColNames oc
        then { droppedCons $= ((oc, (projectSurviving oc).part) ::) } acc
        else case oc of
          MkStoredConstraint (RefinementConstraint col) part =>
            case lookupMap col renamedFromSet of
              Found ar =>
                case parse (TableConstraintSpace tn) (catalogText part.name) of
                  Found oldObj@(TableConstraint _ (ColumnCheck _ tag)) =>
                    let oldId = spell oldObj
                        newId = columnCheckIdent tn ar.toIdent tag
                        projDef = rewriteNamedConstraintDef newId " CHECK (" colMap part.definition
                        projCon = MkStoredConstraint (RefinementConstraint (catalogName ar.toCol)) (MkStoredPart (catalogName newId) projDef) in
                    if elem projCon nks
                      then { matchedNew $= (projCon ::)
                           , colCheckRenames $= ((col, oldId, newId) ::) } acc
                      else { droppedCons $= ((oc, projCon.part) ::) } acc
                  _ => { droppedCons $= ((oc, part) ::) } acc
              Missing =>
                let projCon = projectSurviving oc in
                if elem projCon nks
                  then { matchedNew $= (projCon ::) } acc
                  else { droppedCons $= ((oc, projCon.part) ::) } acc
          MkStoredConstraint UniqueConstraint part =>
            case parse RelationSpace (catalogText part.name) of
              Found oldObj@(Derived ExclusionName (OnUser tn' cols)) =>
                if tn' == tn && any (\c => memberMap (identNameText c) colMap) cols then
                  let oldId = spell oldObj
                      newCols = map (\c => case lookupMap (identNameText c) colMap of
                                  Found tStr => case identName tStr of { IsIdentName u => u; _ => c }
                                  Missing => c) cols
                      newId = spell (Derived ExclusionName (OnUser tn newCols))
                      marker = case findSubstrFrom " UNIQUE (" part.definition 0 of
                                 Just _ => " UNIQUE ("
                                 Nothing => " EXCLUDE USING gist ("
                      projDef = rewriteNamedConstraintDef newId marker colMap part.definition
                      projCon = MkStoredConstraint UniqueConstraint (MkStoredPart (catalogName newId) projDef) in
                  if elem projCon nks
                    then { matchedNew $= (projCon ::)
                         , exclRenames $= ((oldId, newId) ::) } acc
                    else { droppedCons $= ((oc, projCon.part) ::) } acc
                else
                  let projCon = projectSurviving oc in
                  if elem projCon nks
                    then { matchedNew $= (projCon ::) } acc
                    else { droppedCons $= ((oc, projCon.part) ::) } acc
              _ =>
                let projCon = projectSurviving oc in
                if elem projCon nks
                  then { matchedNew $= (projCon ::) } acc
                  else { droppedCons $= ((oc, projCon.part) ::) } acc
          MkStoredConstraint CheckConstraint _ =>
            let projCon = projectSurviving oc in
            if elem projCon nks
              then { matchedNew $= (projCon ::) } acc
              else { droppedCons $= ((oc, projCon.part) ::) } acc

-- Build the ordered `RenameColumn` + `RenameConstraint` changes for a table's applied column renames.
renameChangesFor : QualIdent -> List AppliedColRename -> ProjectedCons -> List (DdlChange ev)
renameChangesFor tblName ars proj =
  concatMap (\ar =>
    let fCat = catalogName ar.fromCol
        ckRens = concatMap (\(c, oldId, newId) => if c == fCat then [RenameConstraint tblName oldId newId] else []) proj.colCheckRenames in
    RenameColumn tblName ar.fromCol ar.toCol (grantsOnColumn tblName ar.fromCol []) (grantsOnColumn tblName ar.toCol [])
      :: RenameConstraint tblName ar.fromNotNull ar.toNotNull
      :: ckRens) ars
    ++ map (\(oldId, newId) => RenameConstraint tblName oldId newId) proj.exclRenames

-- Check open-window / retained-object dependencies on columns being renamed.
renameKeptRefusalsOf : MigrationAuth -> QualName -> ObjKey -> QualCatalog -> TotalMap CatalogName AppliedColRename
                    -> List StoredObject -> TotalMap (QualCatalog, CatalogName) (List StoredObject) -> DropHolders
                    -> List AppliedColRename -> List Refusal
renameKeptRefusalsOf auth relQual k tqCat renamedToSet keptOnTable newColGrants holders =
  concatMap (\ar =>
    let fCat = catalogName ar.fromCol
        keptUsers = filter (keptObjectUsesColumn k tqCat fCat) keptOnTable
        reoccupied = memberMap fCat renamedToSet
          || any (\fe => sameRelation fe.relation relQual && fe.column == catalogText fCat) auth.fills
        liveGrants = if reoccupied then the (List StoredObject) [] else lookupList (tqCat, fCat) newColGrants
        keptRef = map (\r => retainedRefusal KTable k (holderIn holders r) r) keptUsers
        grantRef = map (\g => retainedRefusal KTable k (holderIn holders g) g)
                       (filter (\g => not (any (\ku => ku.key == g.key) keptUsers)) liveGrants) in
    keptRef ++ grantRef)

-- The heap storage clause suffix printed by `Ddl.Print.tableSql` for a table's `PageFill`.
pageFillSuffix : PageFill -> String
pageFillSuffix FullPages = " USING heap"
pageFillSuffix (FillTo n _ _) = " USING heap WITH (fillfactor = " ++ show n ++ ")"

-- True iff the stored table's `CREATE TABLE` statement was printed with the exact same `PageFill`.
samePageFill : NonEmpty String -> PageFill -> Bool
samePageFill stmts pages =
  let suf = pageFillSuffix pages
      ns = prim__strLength suf
      s = neHead stmts
      nt = prim__strLength s in
  if ns > nt then False else prim__strSubstr (nt - ns) ns s == suf

-- Classify one changed KTable across its modes:
--   ClockHead: internal monotonic clock head whose heap fillfactor alone changed -> SetPageFill;
--   Mode 0: FilledBy derived table whose fillfactor, column names, and/or fill query changed -> SetPageFill,
--           RenameColumn/RenameConstraint, and/or RefillStored (+ ClearStoredTable if holding a changed domain);
--   Mode 2: Base Written table explicitly authorized via `--reshape <schema>.<table>` -> ReshapeEmptyTable (+ SetPageFill);
--   Mode 1: Populated base Written table -> online SetPageFill, RenameColumn+RenameConstraint (--rename),
--           AddColumn (keeping DEFAULT while any predecessor contract stays accepted, or +DropDefault when retiring),
--           DropColumn (--drop), DropConstraint (CHECK/ColumnCheck/UNIQUE),
--           AddNotValid+ValidateConstraint (CHECK/ColumnCheck), CreateIndexOnline+AddUniqueUsingIndex (plain UNIQUE).
planTableChange : Bool -> MigrationAuth -> TotalMap ObjKey () -> TotalMap ObjKey (List AppliedColRename) -> AlterIndex ev
               -> StoredObject -> AlterPlan ev
planTableChange keepDefault auth changedDomainSet colRenamesByTable ix
  old@(MkStoredObject k@(TypeRelKey tqCat) KTable ds ostmts dropSql (TableParts lp ocols opk oks ofill) ow nm _) =
  case lookupMap k ix.goalByKey of
    Found o@(DbTable t) =>
      let fillChange : List (DdlChange ev)
          fillChange = if samePageFill ostmts t.pages then [] else [SetPageFill t.name t.pages]
          tableRenames = lookupList k colRenamesByTable
          usedRenEntries = map (.entry) tableRenames
          colMap = mapFromList (map (\ar => (identText ar.fromCol, identText ar.toCol)) tableRenames)
          renamedFromSet = mapFromList (map (\ar => (catalogName ar.fromCol, ar)) tableRenames)
          renamedToSet = mapFromList (map (\ar => (catalogName ar.toCol, ar)) tableRenames)
          projectOldCol : StoredColumn -> StoredColumn
          projectOldCol oc = case lookupMap oc.name renamedFromSet of
            Found ar => MkStoredColumn (catalogName ar.toCol) oc.type (catalogName ar.toNotNull) (projectColFill colMap oc.fill)
            Missing => MkStoredColumn oc.name oc.type oc.notNull (projectColFill colMap oc.fill) in
      case (identObj t.name.name, storedOf {ev} o, relationOf tqCat) of
        (ClockHead _, MkStoredObject nk KTable nds _ ndrop (TableParts nlp ncols npk nks nfill) now nnm _, _) =>
          if nk == k && nds == ds && ndrop == dropSql && now == ow && nnm == nm
              && nlp == lp && neToList ncols == neToList ocols && npk == opk && nks == oks && nfill == ofill
              && not (null fillChange)
            then { inPlaceOthers := fillChange } emptyAlterPlan
            else { alterRefusals := [changedRefusal old] } emptyAlterPlan
        (UserRelation tn, MkStoredObject nk KTable nds _ ndrop (TableParts nlp ncols npk nks nfill) now nnm _, Found relQual) =>
          if not (nk == k && ndrop == dropSql && now == ow && nnm == nm && nlp == lp)
            then { usedRenames := usedRenEntries, alterRefusals := [changedRefusal old] } emptyAlterPlan
          else case (ofill, nfill, t.fill) of
            -- Mode 0: FilledBy table whose fillfactor, column names, and/or fill query changed
            (TableFilled oldFillSql, TableFilled newFillSql, FilledBy rs sel) =>
              let projCols = map projectOldCol (neToList ocols)
                  opkProj = projectPrimaryKey colMap opk
                  projCons = projectTableConstraints tn colMap renamedFromSet [] oks nks
                  consMatch = null projCons.droppedCons && all (\nc => elem nc projCons.matchedNew) nks
                  renamePre = renameChangesFor t.name tableRenames projCons
                  keptOnTable = lookupList k ix.keptByDep
                  renKeptRefs = renameKeptRefusalsOf auth relQual k tqCat renamedToSet keptOnTable ix.newColGrants ix.holders tableRenames in
              if not (null renKeptRefs)
                then { usedRenames := usedRenEntries, alterRefusals := renKeptRefs } emptyAlterPlan
              else if neToList ncols == projCols && npk == opkProj && consMatch
                then
                  if oldFillSql == newFillSql && nds == ds
                    then if not (null fillChange) || not (null renamePre)
                           then { inPlaceOthers := fillChange, tablePre := renamePre, usedRenames := usedRenEntries } emptyAlterPlan
                           else { usedRenames := usedRenEntries, alterRefusals := [changedRefusal old] } emptyAlterPlan
                    else
                      let oldDoms = domainsOfDeps ix.allDomSet ix.compDoms ds
                          touchesChangedDom = any (\d => memberMap d changedDomainSet) oldDoms
                          oldSrcKeys = filter (\d => d /= k && memberMap d ix.oldTableKeys) ds
                          existingNewSrcs = filter (\r => typeRelKey r /= k && memberMap (typeRelKey r) ix.oldTableKeys) rs in
                      if not touchesChangedDom
                        then { inPlaceOthers := fillChange
                             , tablePre := renamePre
                             , refills := [RefillStored t rs sel]
                             , refillOldDeps := ds
                             , usedRenames := usedRenEntries } emptyAlterPlan
                        else case allFound (tableQualOf ix.goalByKey) oldSrcKeys of
                          Found oldSrcQuals =>
                            let clearSrcs = dedupByKey typeRelKey (oldSrcQuals ++ existingNewSrcs) in
                            { inPlaceOthers := fillChange
                            , clearStored := [ClearStoredTable t.name clearSrcs]
                            , tablePre := renamePre
                            , refills := [RefillStored t rs sel]
                            , refillOldDeps := ds
                            , usedRenames := usedRenEntries } emptyAlterPlan
                          Missing => { usedRenames := usedRenEntries, alterRefusals := [changedRefusal old] } emptyAlterPlan
                else { usedRenames := usedRenEntries, alterRefusals := [changedRefusal old] } emptyAlterPlan
            -- Modes 1 & 2: Base Written table
            (TableWritten, TableWritten, Written) =>
              let ocolList = neToList ocols
                  ncolList = neToList ncols
                  tcolList = neToList t.columns
                  findOldCol = \cn : CatalogName => findFirst (\c => c.name == cn) ocolList
                  findNewCol = \cn : CatalogName => findFirst (\c => c.name == cn) ncolList
                  droppedCols = filter (\oc => isMissing (lookupMap oc.name renamedFromSet)
                                               && (isMissing (findNewCol oc.name) || memberMap oc.name renamedToSet)) ocolList
                  addedCols = filter (\tc =>
                    let cn = catalogName (columnName tc) in
                    isMissing (lookupMap cn renamedToSet)
                      && (isMissing (findOldCol cn) || memberMap cn renamedFromSet)) tcolList
                  modifiedCols = filter (\tc =>
                    let cn = catalogName (columnName tc) in
                    case lookupMap cn renamedToSet of
                      Found ar => case findOldCol (catalogName ar.fromCol) of
                        Found oc => storedColumn tc /= projectOldCol oc
                        Missing => True
                      Missing => case findOldCol cn of
                        Found oc => isMissing (lookupMap oc.name renamedFromSet) && storedColumn tc /= projectOldCol oc
                        Missing => False) tcolList
                  droppedColNames = map (.name) droppedCols
                  projCons = projectTableConstraints tn colMap renamedFromSet droppedColNames oks nks
                  droppedConsWithProj = projCons.droppedCons
                  droppedCons = map fst droppedConsWithProj
                  addedCons = filter (\tc => not (elem (storedConstraint tc) projCons.matchedNew)) t.constraints
                  opkProj = projectPrimaryKey colMap opk
                  pkChanged = npk /= opkProj
                  newCoverSets = keyShapeCols (snd t.primaryKey)
                                   :: concatMap (\c => case c of { UniqueKey _ sh => [keyShapeCols sh]; _ => [] }) t.constraints
                  droppedUniqueSets : List (List CatalogName)
                  droppedUniqueSets = (if pkChanged then [extractKeyCols opkProj] else [])
                                        ++ concatMap (\(oc, projPart) => case oc.kind of { UniqueConstraint => [extractKeyCols projPart]; _ => [] }) droppedConsWithProj in
              if any (reshapesRel relQual) auth.reshapes
                -- Mode 2: Guarded Empty-Table Reshape (`--reshape <schema>.<table>`)
                then
                  let keptDeps = lookupList k ix.keptByDep
                      dropColGrantBlocked = concatMap (\oc =>
                        map (\g => retainedRefusal KTable k (holderIn ix.holders g) g)
                            (lookupList (tqCat, oc.name) ix.newColGrants)) droppedCols
                      keptRefs = map (\r => retainedRefusal KTable k (holderIn ix.holders r) r) keptDeps
                      -- Columns that must be dropped & re-added (Supplied -> GeneratedStored, or generated type changed)
                      dropReaddNames = concatMap (\tc => case (tc, findOldCol (catalogName (columnName tc))) of
                        (StoredColumn cn _ _ (GeneratedStored _), Found oc) =>
                          case oc.fill of
                            FillSupplied => [catalogName cn]
                            FillGenerated _ => if printType (case tc of { StoredColumn _ ty _ _ => ty; _ => TyBuiltin TText }) /= oc.type then [catalogName cn] else []
                            FillXact => [catalogName cn]
                        _ => []) modifiedCols
                      retypedNames = map (catalogName . columnName) modifiedCols
                      dropReaddGrants = concatMap (\c => lookupList (tqCat, c) ix.oldColGrants) dropReaddNames
                      (gDrops, gCreates) = survivingGrants dropReaddGrants ix.goalByKey
                      dropConActs = allFound (\c => mapLookup ReshapeDropConstraint (parseTableConstraintIdent tn c)) droppedCons
                      dropPkAct = if pkChanged then mapLookup (\p => [ReshapeDropConstraint p]) (parsePrimaryKeyIdent tn opk) else Found []
                      addSupActs = concatMap (\tc => case tc of
                        StoredColumn _ _ _ Supplied => [ReshapeAddColumn tc]
                        _ => []) addedCols
                      modActs = concatMap (\tc => case (tc, findOldCol (catalogName (columnName tc))) of
                        (StoredColumn cn ty _ Supplied, Found oc) => case oc.fill of
                          FillSupplied => [ReshapeAlterType cn ty]
                          FillGenerated _ => ReshapeDropExpression cn :: (if printType ty /= oc.type then [ReshapeAlterType cn ty] else [])
                          FillXact => [ReshapeAlterType cn ty]
                        (StoredColumn cn ty _ (GeneratedStored e), Found oc) => case oc.fill of
                          FillGenerated _ =>
                            if printType ty == oc.type
                              then [ReshapeSetExpression cn e]
                              else [ReshapeDropColumn cn, ReshapeAddColumn tc]
                          _ => [ReshapeDropColumn cn, ReshapeAddColumn tc]
                        _ => []) modifiedCols
                      addGenActs = concatMap (\tc => case tc of
                        StoredColumn _ _ _ (GeneratedStored _) => [ReshapeAddColumn tc]
                        _ => []) addedCols
                      (dropGenCols, dropSupCols) = partition (\oc => case oc.fill of { FillGenerated _ => True; _ => False }) droppedCols
                      dropColActs = allFound (\oc => mapLookup ReshapeDropColumn (parseUserColumnIdent oc.name)) (dropGenCols ++ dropSupCols)
                      addPkAct = if pkChanged then [ReshapeAddPrimaryKey t.primaryKey] else []
                      addConActs = map ReshapeAddConstraint addedCons in
                  if not (null keptRefs) || not (null dropColGrantBlocked)
                    then { usedReshapes := [relQual], alterRefusals := keptRefs ++ dropColGrantBlocked } emptyAlterPlan
                    else case (dropConActs, dropPkAct, dropColActs) of
                      (Found dcs, Found dpk, Found dcols) =>
                        let acts = dcs ++ dpk ++ addSupActs ++ modActs ++ addGenActs ++ dcols ++ addPkAct ++ addConActs in
                        { inPlaceOthers := fillChange
                        , rebuiltDrops := gDrops
                        , rebuiltCreates := gCreates
                        , tableReshapes := [ReshapeEmptyTable acts t]
                        , alteredTableKeys := [k]
                        , droppedTableKeys := [(k, droppedUniqueSets, newCoverSets, retypedNames)]
                        , usedReshapes := [relQual] } emptyAlterPlan
                      _ => { alterRefusals := [changedRefusal old] } emptyAlterPlan
                -- Mode 1: Online-Safe Populated Table Alter
                else
                  let hasNonSuppliedAdd = any (\tc => case tc of { StoredColumn _ _ _ Supplied => False; _ => True }) addedCols
                      hasTemporalUniqueAdd = any (\c => case c of { UniqueKey _ (TemporalKey _ _ _) => True; _ => False }) addedCons
                      droppedCheckCons = filter (\c => case c.kind of { UniqueConstraint => False; _ => True }) droppedCons
                      -- A domain or composite the table no longer depends on, where it drops a column or CHECK
                      -- constraint and keeps every other column as it was (`modifiedCols` is empty), is a type a
                      -- dropped part held: `DROP COLUMN` and `DROP CONSTRAINT` release it (catalog changes whatever
                      -- the column's or expression's type; the last drop transitions the table's dependencies to
                      -- `nds`, covering surviving columns and surviving table constraints), so it is no reshape. A
                      -- dependency gained, or one lost that is no domain or composite, or lost with no column or CHECK
                      -- dropped, still is.
                      lostDeps = filter (\d => not (elem d nds)) ds
                      gainedDeps = filter (\d => not (elem d ds)) nds
                      lostWithDrops = (not (null droppedCols) || not (null droppedCheckCons))
                        && all (\d => memberMap d ix.allDomSet || not (isMissing (lookupMap d ix.compDoms))) lostDeps
                      depsReshape = not (null gainedDeps) || not (null lostDeps || lostWithDrops)
                      needsReshape = pkChanged || not (null modifiedCols) || hasNonSuppliedAdd || hasTemporalUniqueAdd || depsReshape
                      renamePre = renameChangesFor t.name tableRenames projCons in
                  if needsReshape
                    then { usedRenames := usedRenEntries, alterRefusals := [MkRefusal (InDescription []) (ReshapeNotAuthorized (RelTarget relQual))] } emptyAlterPlan
                    else if null addedCols && null droppedCols && null modifiedCols && null droppedCons && null addedCons && null renamePre
                      then if not (null fillChange)
                             then { inPlaceOthers := fillChange, usedRenames := usedRenEntries } emptyAlterPlan
                             else { usedRenames := usedRenEntries, alterRefusals := [changedRefusal old] } emptyAlterPlan
                    else
                      -- 1. Added supplied columns via --fill
                      let addResults = map (addColumnOnline keepDefault auth relQual t.name old) addedCols
                          addChanges = concatMap fst addResults
                          usedFills = concatMap (fst . snd) addResults
                          addRefusals = concatMap (snd . snd) addResults
                          -- 2. Dropped columns via --drop (with open-window & grant safety check!)
                          dropSplit = partition (\oc => case oc.fill of { FillGenerated _ => True; _ => False }) droppedCols
                          orderedDroppedCols = fst dropSplit ++ snd dropSplit
                          orderedDroppedColNames = map (.name) orderedDroppedCols
                          -- 3. Dropped constraints NOT auto-dropped by DROP COLUMN: ordered with UNIQUE drops first
                          --    and CHECK/ColumnCheck drops last. While any explicit CHECK drop remains after
                          --    `dropColChanges`, `DropColumn` keeps `ds` so no domain/composite dependency held by an
                          --    un-dropped CHECK is accounted released early, and the last `DropConstraint` transitions
                          --    to `nds` (computed from surviving columns and surviving table constraints). Otherwise
                          --    the last `DropColumn` performs that transition.
                          explicitDropCons = filter (not . constraintTouchesDroppedCol orderedDroppedColNames) droppedCons
                          (explicitDropUniques, explicitDropChecks) = partition (\c => case c.kind of { UniqueConstraint => True; _ => False }) explicitDropCons
                          orderedExplicitDropCons = explicitDropUniques ++ explicitDropChecks
                          hasExplicitCheckDrop = not (null explicitDropChecks)
                          dropColPlans =
                            if hasExplicitCheckDrop
                              then map (\oc => (oc, ds)) orderedDroppedCols
                              else withDepsAfter ds nds orderedDroppedCols
                          keptOnTable = lookupList k ix.keptByDep
                          dropColResults : List (List (DdlChange ev), List (QualName, CatalogName), List Refusal)
                          dropColResults = map (\(oc, after) =>
                            let reoccupied = memberMap oc.name renamedToSet
                                  || any (\fe => sameRelation fe.relation relQual && fe.column == catalogText oc.name) auth.fills in
                            dropColumnOnline auth relQual t.name k tqCat old after reoccupied keptOnTable ix.newColGrants ix.holders oc)
                                               dropColPlans
                          dropColChanges = concatMap fst dropColResults
                          usedColDrops = concatMap (fst . snd) dropColResults
                          dropColRefusals = concatMap (snd . snd) dropColResults
                          renKeptRefs = renameKeptRefusalsOf auth relQual k tqCat renamedToSet keptOnTable ix.newColGrants ix.holders tableRenames
                          -- 4. Added constraints: CHECK / ColumnCheck (NOT VALID + VALIDATE) and plain UNIQUE (CONCURRENTLY + USING INDEX)
                          addConSplit = partition (\c => case c of { UniqueKey _ _ => False; _ => True }) addedCons
                          addedChecks = fst addConSplit
                          addedUniques = snd addConSplit in
                      case (allFound (parseTableConstraintIdent tn) orderedExplicitDropCons,
                            allFound (checkAddOf t.name) addedChecks,
                            allFound (\c => case c of { UniqueKey n sh => mapLookup (\ix' => (ix', n)) (uniqueIndexFor t.name n sh); _ => Missing }) addedUniques) of
                        (Found dropConIds, Found checkAdds, Found uniqPairs) =>
                          let dropConChanges =
                                if hasExplicitCheckDrop
                                  then map (\(cid, after) => DropConstraint t.name cid after) (withDepsAfter ds nds dropConIds)
                                  else map (\cid => DropConstraint t.name cid nds) dropConIds
                              addCheckChanges = map AddNotValid checkAdds
                              valCheckChanges = map ValidateConstraint checkAdds
                              uniqBuilds = map (CreateIndexOnline . fst) uniqPairs
                              uniqAttaches = map (AddUniqueUsingIndex t.name . snd) uniqPairs in
                          { inPlaceOthers := fillChange
                          -- Order within tablePre: drops (columns, then explicit constraints) -> renames
                          -- (columns + NOT NULL + ColumnChecks + ExclusionNames) -> adds (columns, then CHECKs)
                          -- so `--drop T.b --rename T.a=T.b` and `--rename T.a=T.b --fill T.a=...` never collide.
                          , tablePre := dropColChanges ++ dropConChanges ++ renamePre ++ addChanges ++ addCheckChanges
                          , uniqueBuild := uniqBuilds
                          , uniqueAttach := uniqAttaches
                          , checkValidates := valCheckChanges
                          , alteredTableKeys := [k]
                          , droppedTableKeys := [(k, droppedUniqueSets, newCoverSets, [])]
                          , usedAttrDrops := usedColDrops
                          , usedFills := usedFills
                          , usedRenames := usedRenEntries
                          , alterRefusals := addRefusals ++ dropColRefusals ++ renKeptRefs } emptyAlterPlan
                        _ => { usedRenames := usedRenEntries, alterRefusals := [changedRefusal old] } emptyAlterPlan
            _ => { usedRenames := usedRenEntries, alterRefusals := [changedRefusal old] } emptyAlterPlan
        _ => { usedRenames := usedRenEntries, alterRefusals := [changedRefusal old] } emptyAlterPlan
    _ => { alterRefusals := [changedRefusal old] } emptyAlterPlan
planTableChange _ _ _ _ _ old = { alterRefusals := [changedRefusal old] } emptyAlterPlan

classifyNonDomain : Bool -> MigrationAuth -> TotalMap ObjKey () -> TotalMap ObjKey (List AppliedColRename) -> AlterIndex ev
                 -> StoredObject -> AlterPlan ev
classifyNonDomain keepDefault auth changedDomainSet colRenamesByTable ix o = case o.kind of
  KRole => case loginAltered ix.goalByKey o of
    Found c => { inPlaceOthers := [c], protectedOldDeps := o.deps } emptyAlterPlan
    Missing => { alterRefusals := [changedRefusal o] } emptyAlterPlan
  KGrant => case grantAltered ix.goalByKey o of
    Found c => { inPlaceOthers := [c], protectedOldDeps := o.deps } emptyAlterPlan
    Missing => { alterRefusals := [changedRefusal o] } emptyAlterPlan
  KPolicy => case policyAltered ix.goalByKey o of
    Found c => { inPlaceOthers := [c], protectedOldDeps := o.deps } emptyAlterPlan
    Missing => { alterRefusals := [changedRefusal o] } emptyAlterPlan
  KView => planViewChange ix o
  KFunction => planFunctionChange ix o
  KTable => planTableChange keepDefault auth changedDomainSet colRenamesByTable ix o
  _ => { alterRefusals := [changedRefusal o] } emptyAlterPlan

rebindForeignKey : TotalMap ObjKey StoredObject
                -> TotalMap ObjKey (List (List CatalogName), List (List CatalogName), List CatalogName)
                -> DbObject ev -> (List StoredObject, List ForeignKeyObj, List Refusal)
rebindForeignKey oldFkByKey droppedKeyMap o@(DbForeignKey fk) =
  let tKey = typeRelKey fk.target
      cKey = typeRelKey fk.table
      hitTarget = lookupMap tKey droppedKeyMap
      hitChild = lookupMap cKey droppedKeyMap in
  case (hitTarget, hitChild) of
    (Missing, Missing) => ([], [], [])
    _ => case lookupMap (objKey o) oldFkByKey of
      Found oldFk =>
        if storedOf {ev} o /= oldFk then ([], [], [])
        else
          let ps = neToList (refPairs fk.shape)
              tCols = sort (map (catalogName . snd) ps)
              cCols = map (catalogName . fst) ps
              droppedKeyHit = case hitTarget of
                Found (droppedSets, coverSets, _) =>
                  if any (== tCols) droppedSets
                    then Just (any (== tCols) coverSets)
                    else Nothing
                Missing => Nothing
              retypedHit =
                (case hitTarget of { Found (_, _, rt) => any (\c => any (== c) rt) tCols; Missing => False })
                  || (case hitChild of { Found (_, _, rt) => any (\c => any (== c) rt) cCols; Missing => False }) in
          case droppedKeyHit of
            Just False => ([], [], [retainedRefusal KTable tKey StatedByNext oldFk])
            Just True => ([oldFk], [fk], [])
            Nothing => if retypedHit then ([oldFk], [fk], []) else ([], [], [])
      Missing => ([], [], [])
rebindForeignKey _ _ _ = ([], [], [])

-- The objects of `os` in an order where each follows every object of `os` it depends on, or a dependency cycle (an
-- internal error: the engine's objects never form one). Evaluates `keyOf` and `depsOf` once per element.
ordered : (a -> ObjKey) -> (a -> List ObjKey) -> List a -> Outcome (List a)
ordered keyOf depsOf os =
  let keyed = map (\o => (keyOf o, o, depsOf o)) os
      byKey = mapFromList (map (\(k, o, _) => (k, o)) keyed)
      edges = concatMap (\(k, _, ds) => map (\d => (d, k)) (filter (\d => d /= k && memberMap d byKey) ds)) keyed in
  case topoSort (graphFromEdges (map fst keyed) edges) of
    Ordered ks => Done (concatMap (\k => case lookupMap k byKey of { Found o => [o]; Missing => [] }) ks)
    Cyclic (MkNonEmpty k ks) =>
      Internal (MkIce InMigrateDraft (FuelRanOut (FuelCycle (MkNonEmpty WholeInstallation []))))

-- An alter plan with its unchanged surviving FKs re-bound (defined under `planAllAlters`, which ends in it).
reboundForeignKeys : (olds : List StoredObject) -> (goal : List (DbObject ev)) -> AlterPlan ev -> AlterPlan ev

-- Classify every changed nominal object, then compute domain validation holders after TX_PRE and any unchanged
-- surviving FKs that must be dropped before table alters and re-bound after (e.g. when a UNIQUE constraint is
-- absorbed into a new PRIMARY KEY or renamed, or when an FK column is retyped in a reshaped table).
-- `txPreFirst` tells of the alters of everything but the domains, their FKs re-bound, whether TX_PRE is the first
-- transaction of their plan (a domain change adds no statement before TX_PRE): only there is a narrowed enumeration
-- CHECK added validated.
planAllAlters : Bool -> MigrationAuth -> TotalMap ObjKey (List AppliedColRename) -> (txPreFirst : AlterPlan ev -> Bool)
             -> DropHolders -> List StoredObject -> List StoredObject -> List StoredObject -> List StoredObject
             -> List (DbObject ev) -> List StoredObject -> AlterPlan ev
planAllAlters _ _ _ _ _ _ _ _ _ _ [] = emptyAlterPlan
planAllAlters keepDefault auth colRenamesByTable txPreFirst holders olds news keptFromOld dropped goal changed =
  let ix = buildAlterIndex holders olds news keptFromOld goal
      changedDomains = filter (\o => case o.kind of { KDomain => True; _ => False }) changed
      changedDomainSet = mapFromList (map (\o => (o.key, ())) changedDomains)
      nonDomains = filter (\o => case o.kind of { KDomain => False; _ => True }) changed
      basePlan = foldl (\acc, o => mergeAlterPlan acc (classifyNonDomain keepDefault auth changedDomainSet colRenamesByTable ix o)) emptyAlterPlan nonDomains
      -- Compute domain holders after TX_PRE only when at least one domain changed (dropped tables not in protectedOldDeps/refillOldDeps removed; tablePre column/constraint drops and reshaped tables updated)
      domainPlan = case changedDomains of
        [] => emptyAlterPlan
        _ =>
          let protectedMap = mapFromList (map (\k => (k, ())) (basePlan.protectedOldDeps ++ basePlan.refillOldDeps))
              allDomains = dedupKeys (concatMap (\o => case o.kind of { KDomain => [o.key]; _ => [] }) (olds ++ news))
              initPrefix = MkPrefix [] [] [] allDomains (domainHoldersOf olds news)
              droppedTablesInPre = filter (\o => case o.kind of { KTable => not (memberMap o.key protectedMap); _ => False }) dropped
              afterPreDrops = foldl (\p, s => advance {ev} p (DropStored s)) initPrefix droppedTablesInPre
              afterPreTable = foldl (advance {ev}) afterPreDrops basePlan.tablePre
              afterPreReshapes = foldl (advance {ev}) afterPreTable basePlan.tableReshapes
              orderedDomains = case ordered (.key) (.deps) changedDomains of
                Done xs => xs
                _ => changedDomains
              narrowsValidated = auth.contract && txPreFirst (reboundForeignKeys olds goal basePlan) in
          foldl (\acc, o => mergeAlterPlan acc (planDomainChange narrowsValidated afterPreReshapes.domainHolders ix.goalByKey o)) emptyAlterPlan orderedDomains
      combined = mergeAlterPlan basePlan domainPlan in
  reboundForeignKeys olds goal combined

reboundForeignKeys olds goal combined =
  case combined.droppedTableKeys of
    [] => combined
    _ =>
      -- Re-bind unchanged surviving FKs targeting a dropped UNIQUE/PK or touching a retyped column on an altered table
      let oldFkByKey = mapFromList (concatMap (\o => case o.kind of { KForeignKey => [(o.key, o)]; _ => [] }) olds)
          droppedKeyMap = mapFromList (map (\(tk, d, c, rt) => (tk, (d, c, rt))) combined.droppedTableKeys)
          rebinds = map (rebindForeignKey oldFkByKey droppedKeyMap) goal
          rebindDrops = concatMap fst rebinds
          rebindAdds = concatMap (fst . snd) rebinds
          rebindRefs = concatMap (snd . snd) rebinds in
      { rebuiltDrops $= (++ rebindDrops)
      , reboundFks $= (++ rebindAdds)
      , alterRefusals $= (++ rebindRefs) } combined

isLegacyAltersOnly : AlterPlan ev -> Bool
isLegacyAltersOnly ap =
  null ap.clearStored
    && null ap.rebuiltDrops
    && null ap.rebuiltCreates
    && null ap.reboundFks
    && null ap.domainPre
    && null ap.domainPostTablePre
    && null ap.domainValidates
    && null ap.indexRenames
    && null ap.uniqueBuild
    && null ap.uniqueAttach
    && null ap.checkValidates
    && null ap.tableReshapes
    && null ap.refills
    && null ap.usedAttrDrops
    && null ap.usedFills
    && null ap.usedReshapes
    && null ap.usedRenames
    && all (\c => case c of { DropConstraint _ _ _ => True; _ => False }) ap.tablePre

-- An object replaced under its key by one of another kind: its drop would leave the key empty while the plan runs.
replacedRefusal : StoredObject -> Refusal
replacedRefusal o = notYet (InDescription []) (ReplacingInstalled o.kind (keyParts o.key))

-- A drop that a content-addressed object or source view of the next snapshot depends on (one the target states, or one
-- the window, another installation's reads or its own rows keep installed): PostgreSQL refuses it (no CASCADE).
retainedRefusals : DropHolders -> TotalMap ObjKey (List StoredObject) -> StoredObject -> List Refusal
retainedRefusals holders retainedByDep o =
  map (\r => retainedRefusal o.kind o.key (holderIn holders r) r) (lookupList o.key retainedByDep)

-- What the gate refused, as the facts its refusal names.
export
unsafeStatement : Unsafety -> UnsafeStatement
unsafeStatement (LockStopsTraffic t k _)            = OpStopsTraffic (ddlOpNumber k) (keyParts t)
unsafeStatement (PreconditionNotHeld k _)           = OpLacksPrecondition (ddlOpNumber k)
unsafeStatement (SubjectNotNamed k _)               = OpNamesNoLockSubject (ddlOpNumber k)
unsafeStatement (DomainHoldersUnknown k)            = OpLocksUnknownDomainHolders (ddlOpNumber k)
unsafeStatement (DropsForeignKeyAsConstraint t)     = ForeignKeyDroppedAsConstraint (keyParts t)
unsafeStatement (StopsTrafficWhileTouchingRows _ _) = StopsTrafficTouchingRows
unsafeStatement (ValidatesUnadded k)                    = OpValidatesUnadded (ddlOpNumber k)
unsafeStatement (LeftNotValid k)                        = OpLeavesNotValid (ddlOpNumber k)
unsafeStatement (GuardAfterNonAtomicCommit k)           = OpGuardAfterNonAtomicCommit (ddlOpNumber k)
unsafeStatement (MultipleExclusiveTables t1 op1 t2 op2) = MultipleExclusiveTables (keyParts t1) (ddlOpNumber op1) (keyParts t2) (ddlOpNumber op2)
unsafeStatement (ValidateNotIsolated t op)              = OpValidateNotIsolated (keyParts t) (ddlOpNumber op)

-- How one created object enters the plan: created by its own CREATE, an index built plainly when its table is created
-- in the same folder or CONCURRENTLY outside a transaction when its table already exists, a foreign key added and
-- validated at once.
createChange : TotalMap ObjKey () -> DbObject ev -> DdlChange ev
createChange _ (DbForeignKey fk)        = AddForeignKeyValid fk
createChange creating (DbIndex i)       =
  if memberMap (typeRelKey i.table) creating then CreateIndexPlain i else CreateIndexOnline i
createChange _ o@(DbSchema _)           = Create o Refl
createChange _ o@(DbRole _)             = Create o Refl
createChange _ o@(DbMembership _)       = Create o Refl
createChange _ o@(DbDomain _)           = Create o Refl
createChange _ o@(DbComposite _)        = Create o Refl
createChange _ o@(DbTable _)            = Create o Refl
createChange _ o@(DbView _)             = Create o Refl
createChange _ o@(DbFunction _)         = Create o Refl
createChange _ o@(DbWriteFunction _)    = Create o Refl
createChange _ o@(DbGrant _ _)          = Create o Refl
createChange _ o@(DbRlsEnable _)        = Create o Refl
createChange _ o@(DbRlsPolicy _)        = Create o Refl
createChange _ o@(DbPublicRevoke _ _)   = Create o Refl

-- Whether an object belongs to a dropped table and depends on nothing outside that table: an index or self-referencing
-- foreign key whose DROP TABLE removes it without leaving another dropped table (parent/mutual FK) or dropped function
-- (expression/partial index) depended upon during drop ordering.
ofDroppedTable : TotalMap ObjKey () -> StoredObject -> Bool
ofDroppedTable gone o = case o.kind of
  KIndex      => onlyOwnTable gone o
  KForeignKey => onlyOwnTable gone o
  _           => False
  where
    onlyOwnTable : TotalMap ObjKey () -> StoredObject -> Bool
    onlyOwnTable m obj = case obj.owner of
      OwnedBy _ k => memberMap k m && all (== k) obj.deps
      OwnObject _ => False

-- Whether the committed snapshot's table already holds an exact valid PostgreSQL table CHECK constraint matching this
-- law (same table, constraint name, and CHECK expression): every committed snapshot holds only validated constraints
-- (`Migrate.Gate.validationWalk`), so PostgreSQL itself has already proved every existing row satisfies the law and no
-- redundant `CheckLaw` row scan is needed (avoiding `StopsTrafficWhileTouchingRows` beside `DropConstraint`).
heldAsTableCheck : TotalMap ObjKey (List StoredConstraint) -> LawCheck -> Bool
heldAsTableCheck oldTableCons l = case l.equivalentCheck of
  Missing => False
  Found (tq, ck) => case lookupMap (typeRelKey tq) oldTableCons of
    Found ks => elem ck ks
    Missing => False

-- Tables created empty in this folder (`Written`, never `FilledBy`, never already in the committed snapshot) that no
-- data step writes to before `CheckLaw` runs: by relational algebra, every table here holds zero rows when the
-- folder's law checks run.
createdEmptyOf : TotalMap ObjKey () -> List (DbObject ev) -> List (DdlChange ev) -> TotalMap ObjKey ()
createdEmptyOf existing creates steps =
  let written = mapFromList (concatMap stepWrites steps) in
  mapFromList (concatMap (emptyTable written) creates)
  where
    stepWrites : DdlChange ev -> List (ObjKey, ())
    stepWrites (CallProgram _ _ _ ws _) = map (\t => (typeRelKey t, ())) ws
    stepWrites _ = []

    emptyTable : TotalMap ObjKey () -> DbObject ev -> List (ObjKey, ())
    emptyTable written (DbTable t) =
      let k = typeRelKey t.name in
      case (tableCreatedState t.fill, memberMap k existing, memberMap k written) of
        (EmptyTable, False, False) => [(k, ())]
        _ => []
    emptyTable _ _ = []

-- The laws the target holds that the committed generation did not, by name and query: each is checked over the rows
-- the folder's tables hold once its creations, alters and data steps have run (a new or changed law no write held yet;
-- because Lower.LawCheck expands any Computed or Elided derived side into its logical definition, a change to a
-- derived side's definition also changes `render l.exists` and re-verifies the law over its underlying physical tables).
-- A fresh installation's first folder creates every table it holds, empty, so it holds every law by construction; a law
-- already held as an exact valid table CHECK in the committed snapshot, or proved vacuously empty over tables created
-- empty in this folder (`createdEmpty`, `∅ ⋈ R = ∅` on every arm of its violation query), needs no `CheckLaw` scan.
substMapOfMoves : List SchemaMove -> SubstMap
substMapOfMoves [] = emptyMap
substMapOfMoves moves =
  buildSubstMap (map (\(MkSchemaMove _ (MkQualIdent oldSch oldNm) newS _ _) =>
    ( quoteIdentSql (identText oldSch)
    , quoteIdentSql (identText oldNm)
    , quoteIdentSql (identText newS) ++ "." ++ quoteIdentSql (identText oldNm) )) moves)

newLaws : History Snapshot -> List StoredObject -> SubstMap -> TotalMap ObjKey () -> Target ev -> List LawCheck
newLaws Fresh _ _ _ _ = []
newLaws (Installed _) olds substMap createdEmpty t =
  let oldTableCons = mapFromList (concatMap (\o => case o of
        MkStoredObject k KTable _ _ _ (TableParts _ _ _ ks _) _ _ _ => [(k, ks)]
        _ => []) olds)
      heldSet = mapFromList (map (\h => ((catalogName h.name, replaceSqlAll substMap (render h.exists)), ())) t.heldLaws) in
  filter (\l => not (memberMap (catalogName l.name, render l.exists) heldSet)
                && not (heldAsTableCheck oldTableCons l)
                && not (vacuousOver (\q => memberMap (typeRelKey q) createdEmpty) l)) t.laws

-- A newly created table whose fill is `Written` (empty in its creating transaction).
writtenTableKey : DbObject ev -> List (ObjKey, ())
writtenTableKey (DbTable t) = case t.fill of
  Written => [(typeRelKey t.name, ())]
  FilledBy _ _ => []
writtenTableKey _ = []

-- Whether a created table populates itself by scanning an already-existing table (`FilledBy` reading a source outside
-- `creating`: takes `AccessShare + ScanRows` = `FirstTouch`).
isFilledExisting : TotalMap ObjKey () -> DbObject ev -> Bool
isFilledExisting creating (DbTable t) = case t.fill of
  Written => False
  FilledBy rs _ => any (\r => not (memberMap (typeRelKey r) creating)) rs
isFilledExisting _ _ = False

-- Whether a created RLS object targets an already-existing table (`AccessExclusive`, `CatalogOnly` = `FirstStop`).
isExistingRls : TotalMap ObjKey () -> DbObject ev -> Bool
isExistingRls creating (DbRlsEnable t) = not (memberMap (typeRelKey t) creating)
isExistingRls creating (DbRlsPolicy (MkRlsPolicyObj _ t _ _ _ _ _)) = not (memberMap (typeRelKey t) creating)
isExistingRls _ _ = False

-- Whether a DDL change takes a traffic-stopping (non-online) table lock on an existing relation, read straight from
-- `Migrate.Axioms` so no second lock table can drift from `Migrate.Gate`.
stopsTrafficOp : DdlChange ev -> Bool
stopsTrafficOp c = any (\e => not (online e.mode)) (axiomOf (opKindOf c)).effects

-- A view replaced or altered in place by `alters` (`ReplaceView` / `TransferReplaceView` / `AlterViewBarrier`): a
-- `CheckLaw` reading it must run after `alters`, never hoisted into `earlyChecks` before its definition updates.
replacedViewKey : DdlChange ev -> List (ObjKey, ())
replacedViewKey (ReplaceView v)         = [(typeRelKey v.name, ())]
replacedViewKey (TransferReplaceView v) = [(typeRelKey v.name, ())]
replacedViewKey (AlterViewBarrier v)    = [(typeRelKey v.name, ())]
replacedViewKey _                       = []

-- Whether a step is a `CallProgram` data step (which may modify existing rows and requires all new RLS policies and
-- in-place alters to stand before it runs).
isDataStep : DdlChange ev -> Bool
isDataStep (CallProgram _ _ _ _ _) = True
isDataStep _                       = False

-- Whether a step is a read-only `CheckLaw` whose physical tables all already stand before this folder and are not
-- replaced in place by `alters` (valid to hoist before creations only when no `CallProgram` data step runs in the
-- folder).
isEarlyCheck : TotalMap ObjKey () -> TotalMap ObjKey () -> DdlChange ev -> Bool
isEarlyCheck creating replaced (CheckLaw l) =
  all (\t => not (memberMap (typeRelKey t) creating) && not (memberMap (typeRelKey t) replaced)) (lawPhysicalTables l)
isEarlyCheck _ _ _ = False

-- Whether a step is a `CheckLaw` reading at least one view replaced in place by `alters`.
isPostAlterLaw : TotalMap ObjKey () -> DdlChange ev -> Bool
isPostAlterLaw replaced (CheckLaw l) = any (\t => memberMap (typeRelKey t) replaced) (lawPhysicalTables l)
isPostAlterLaw _ _ = False

-- Whether a step touches rows of at least one already-existing table (or probes one via an FK on write).
touchesExistingStep : TotalMap ObjKey () -> DdlChange ev -> Bool
touchesExistingStep creating (CheckLaw l) = any (\t => not (memberMap (typeRelKey t) creating)) (lawPhysicalTables l)
touchesExistingStep _ (CallProgram _ _ _ _ _) = True
touchesExistingStep _ _ = False

-- Partition table `ValidateConstraint` statements into one segment per target table, preserving first-seen table order
-- and statement order within each table so each table's validation stands alone in its own segment.
splitValidatesByTable : List (DdlChange ev) -> List (List (DdlChange ev))
splitValidatesByTable cs =
  let (orderRev, grouped, othersRev) = foldl step ([], the (TotalMap ObjKey (List (DdlChange ev))) emptyMap, []) cs in
  map (\k => reverse (lookupList k grouped)) (reverse orderRev)
    ++ (if null othersRev then [] else [reverse othersRev])
  where
    step : (List ObjKey, TotalMap ObjKey (List (DdlChange ev)), List (DdlChange ev))
        -> DdlChange ev
        -> (List ObjKey, TotalMap ObjKey (List (DdlChange ev)), List (DdlChange ev))
    step (ord, grp, oth) c@(ValidateConstraint a) =
      let k = typeRelKey (addedTable a)
          ord' = if memberMap k grp then ord else k :: ord
          grp' = insertMap k (c :: lookupList k grp) grp in
      (ord', grp', oth)
    step (ord, grp, oth) c = (ord, grp, c :: oth)

-- Whether a statement that takes no ACCESS EXCLUSIVE on any live table (quiet DDL or catalog-only DDL on a table
-- created earlier in the same transaction) should not ride after a live-table ACCESS EXCLUSIVE lock in the same
-- transaction, avoiding holding ACCESS EXCLUSIVE on a live table across extra RTTs (such as building policies on a
-- newly created table while an existing table stays locked).
isQuietTrailingOp : DdlChange ev -> Bool
isQuietTrailingOp (Create (DbFunction _) _)       = True
isQuietTrailingOp (Create (DbWriteFunction _) _)  = True
isQuietTrailingOp (Create (DbGrant _ _) _)        = True
isQuietTrailingOp (Create (DbPublicRevoke _ _) _) = True
isQuietTrailingOp (Create (DbRlsEnable _) _)      = True
isQuietTrailingOp (Create (DbRlsPolicy _) _)      = True
isQuietTrailingOp (Create (DbTable _) _)          = True
isQuietTrailingOp (Create (DbView _) _)           = True
isQuietTrailingOp (Create (DbDomain _) _)         = True
isQuietTrailingOp (Create (DbComposite _) _)      = True
isQuietTrailingOp (Create (DbSchema _) _)         = True
isQuietTrailingOp (Create (DbRole _) _)           = True
isQuietTrailingOp (Create (DbMembership _) _)     = True
isQuietTrailingOp (ReplaceFunction _)             = True
isQuietTrailingOp (ReplaceGrant _)                = True
isQuietTrailingOp (RevokeExecute _ _)             = True
isQuietTrailingOp _                               = False

-- Whether any statement in `cs` relies on a table currently in `created` remaining in `CreatedSet` so a
-- non-CatalogOnly effect (such as transactional `CreateIndex` or `AddForeignKeyValid` on a newly created empty table)
-- stays accepted by `Migrate.Gate`.
needsCreatedOf : Prefix -> CreatedSet -> List (DdlChange ev) -> Bool
needsCreatedOf _ NoCreated _ = False
needsCreatedOf p created cs = go p cs
  where
    inCreated : ObjKey -> Bool
    inCreated k = case lookupCreated k created of
      ExistingTable _ => False
      _ => True

    usesCreated : Prefix -> DdlChange ev -> Bool
    usesCreated pr ch =
      let k = opKindOf ch
          row = axiomOf k
          ts = allSubjects pr ch in
      any (\e => not (isCatalogOnlyCost e.cost) && any inCreated (tablesFor e.subject ts)) row.effects
        || (case k of
              AddForeignKey Validated => any inCreated (tablesFor Target ts)
              _ => False)

    go : Prefix -> List (DdlChange ev) -> Bool
    go _ [] = False
    go pr (x :: xs) = usesCreated pr x || go (advance pr x) xs

-- Split any transactional segment across `-- grizzle: new-transaction` boundaries so each emitted transaction acquires
-- ACCESS EXCLUSIVE on at most one live (existing, non-view) table, while keeping live-data guards (`GZ010`, validated
-- domain narrowing) intact in TX 0 and keeping each created table's `CreatedSet` accurate per transaction (matching
-- `Migrate.Gate.planWalk`).
splitExclusiveSegments : (olds, news : List StoredObject) -> List (List (DdlChange ev)) -> List (List (DdlChange ev))
splitExclusiveSegments olds news segs =
  let fks = filter (\o => case o.kind of { KForeignKey => True; _ => False }) olds
      doms = concatMap (\o => case o.kind of { KDomain => [o.key]; _ => [] }) (olds ++ news)
      dh = domainHoldersOf olds news
      p0 = MkPrefix (concatMap storedFk fks) [] [] doms dh in
  goSegs True [] p0 segs
  where
    lastGuardIndex : List ObjKey -> Nat -> Maybe Nat -> List (DdlChange ev) -> Maybe Nat
    lastGuardIndex _ _ best [] = best
    lastGuardIndex cleared idx best (c :: rest) =
      let best' = if isUnclearLiveDataGuard cleared c then Just idx else best in
      lastGuardIndex cleared (S idx) best' rest

    hasHeld : ExclusiveHold -> Bool
    hasHeld NoExclusive = False
    hasHeld (HeldExclusive _ _) = True

    conflictsHold : ExclusiveHold -> List ObjKey -> Bool
    conflictsHold NoExclusive _ = False
    conflictsHold (HeldExclusive _ (MkNonEmpty t0 ts0)) ae =
      any (\t => not (any (== t) (t0 :: ts0))) ae

    extendHold : ExclusiveHold -> DdlOpKind -> List ObjKey -> ExclusiveHold
    extendHold h _ [] = h
    extendHold NoExclusive k (t0 :: ts0) = HeldExclusive k (MkNonEmpty t0 ts0)
    extendHold (HeldExclusive firstOp (MkNonEmpty t0 ts0)) _ ae =
      let extra = filter (\t => not (any (== t) (t0 :: ts0))) ae in
      HeldExclusive firstOp (MkNonEmpty t0 (ts0 ++ extra))

    splitOne : Maybe Nat -> Nat -> CreatedSet -> ExclusiveHold -> Prefix -> List (DdlChange ev) -> List (List (DdlChange ev))
            -> List (DdlChange ev) -> (List (List (DdlChange ev)), Prefix)
    splitOne _ _ _ _ p curRev accRev [] =
      let finalAcc = if null curRev then accRev else reverse curRev :: accRev in
      (reverse finalAcc, p)
    splitOne guardEnd idx created held p curRev accRev (c :: rest) =
      case changeTxMode c of
        ChangeOutsideTx _ =>
          let acc1 = if null curRev then accRev else reverse curRev :: accRev in
          splitOne guardEnd (S idx) NoCreated NoExclusive (advance p c) [] ([c] :: acc1) rest
        ChangeInTx _ =>
          let createdFor = withCreated c created
              ae = exclusiveLiveTables p createdFor c
              canSplit = (not (null curRev)) && (case guardEnd of { Nothing => True; Just gi => idx > gi })
              needSplit = canSplit && (conflictsHold held ae || (hasHeld held && null ae && isQuietTrailingOp c && not (needsCreatedOf p created (c :: rest)))) in
          if needSplit
            then
              let acc1 = reverse curRev :: accRev
                  createdFor' = withCreated c NoCreated
                  ae' = exclusiveLiveTables p createdFor' c
                  held' = extendHold NoExclusive (opKindOf c) ae' in
              splitOne guardEnd (S idx) (afterCreated c createdFor') held' (advance p c) [c] acc1 rest
            else
              let held' = extendHold held (opKindOf c) ae in
              splitOne guardEnd (S idx) (afterCreated c createdFor) held' (advance p c) (c :: curRev) accRev rest

    goSegs : Bool -> List ObjKey -> Prefix -> List (List (DdlChange ev)) -> List (List (DdlChange ev))
    goSegs _ _ _ [] = []
    goSegs isFirst cleared p (seg :: rest) =
      if null seg
        then goSegs isFirst cleared p rest
        else
          let guardEnd = if isFirst then lastGuardIndex cleared 0 Nothing seg else Nothing
              (emitted, p') = splitOne guardEnd 0 NoCreated NoExclusive p [] [] seg
              cleared' = cleared ++ concatMap clearedByChange seg in
          emitted ++ goSegs False cleared' p' rest

-- How one created object enters a catalog-only segment when non-empty-child foreign keys use NOT VALID.
createChangeOnlineFk : TotalMap ObjKey () -> TotalMap ObjKey () -> DbObject ev -> DdlChange ev
createChangeOnlineFk creating creatingWritten (DbForeignKey fk) =
  if memberMap (typeRelKey fk.table) creatingWritten
    || (memberMap (typeRelKey fk.table) creating && memberMap (typeRelKey fk.target) creating)
    then AddForeignKeyValid fk
    else AddNotValid (ForeignKeyAdd fk)
createChangeOnlineFk creating _ o = createChange creating o

-- The plan's transaction groups: online CONCURRENTLY indexes and drops on live tables first; then any cross-table
-- foreign keys whose child and parent tables already exist before this folder (`ADD CONSTRAINT ... NOT VALID` in one
-- short catalog-only transaction, then `VALIDATE CONSTRAINT` online in a subsequent transaction); then the remaining
-- creations, in-place alters, data steps/law checks, and transactional drops — kept in one transaction whenever online
-- safety allows, or separated across `-- grizzle: new-transaction` boundaries whenever non-empty/existing-child foreign
-- keys require two-step `NOT VALID` + `VALIDATE CONSTRAINT` or traffic-stopping catalog DDL on existing relations
-- (`AddForeignKeyValid` on empty child -> existing parent, `CreatePolicy` / `EnableRowSecurity`, `DropConstraint`,
-- `ReplaceView`, or traffic-stopping drops) accompanies row-touching statements (`CheckLaw` / `FilledBy` /
-- `CallProgram`) in the same folder.
changeSegments : TotalMap ObjKey () -> TotalMap ObjKey () -> (drops : List StoredObject) -> (creates : List (DbObject ev))
              -> (alters : List (DdlChange ev)) -> (steps : List (DdlChange ev)) -> List (List (DdlChange ev))
changeSegments existing creating drops creates alters steps =
  let gone = mapFromList (map (\o => (o.key, ())) (filter (\o => case o.kind of { KTable => True; _ => False }) drops))
      liveDrops = filter (not . ofDroppedTable gone) drops
      (onlineIndexDrops, txDrops) = splitOnlineDrops liveDrops
      creatingWritten = mapFromList (concatMap writtenTableKey creates)
      isEarlyOnline = \o : DbObject ev => case o of
        DbIndex i => not (memberMap (typeRelKey i.table) creating) && all (\d => memberMap d existing) (objDeps o)
        _ => False
      (onlineIndexes, afterIndexes) = partition isEarlyOnline creates
      isEarlyFk = \o : DbObject ev => case o of
        DbForeignKey fk => not (memberMap (typeRelKey fk.table) creating) && not (memberMap (typeRelKey fk.target) creating)
        _ => False
      (earlyFkObjs, restCreates) = partition isEarlyFk afterIndexes
      earlyFks = the (List ForeignKeyObj) (concatMap (\o => case o of { DbForeignKey fk => [fk]; _ => [] }) earlyFkObjs)
      onlinePrefix = map (createChange creating) onlineIndexes ++ onlineIndexDrops
      earlyFkSegs = the (List (List (DdlChange ev))) (case earlyFks of
        [] => []
        fks => map (AddNotValid . ForeignKeyAdd) fks :: splitValidatesByTable (map (ValidateConstraint . ForeignKeyAdd) fks))
      isLateOnlineIndex = \o : DbObject ev => case o of
        DbIndex i => not (memberMap (typeRelKey i.table) creating)
        _ => False
      (lateOnlineIndexes, restInTx) = partition isLateOnlineIndex restCreates
      isLateNotValidFk = \o : DbObject ev => case o of
        DbForeignKey fk =>
          not (memberMap (typeRelKey fk.table) creatingWritten)
            && not (memberMap (typeRelKey fk.table) creating && memberMap (typeRelKey fk.target) creating)
        _ => False
      isEmptyChildToExistingFk = \o : DbObject ev => case o of
        DbForeignKey fk => memberMap (typeRelKey fk.table) creatingWritten && not (memberMap (typeRelKey fk.target) creating)
        _ => False
      lateNotValidFks = the (List ForeignKeyObj) (concatMap (\o => case o of { DbForeignKey fk => if isLateNotValidFk o then [fk] else []; _ => [] }) restInTx)
      hasEmptyChildToExisting = any isEmptyChildToExistingFk restInTx
      hasExistingRls = any (isExistingRls creating) restInTx
      replacedViews = mapFromList (concatMap replacedViewKey alters)
      (dataSteps, lawSteps) = partition isDataStep steps
      hasDataSteps = not (null dataSteps)
      (earlyChecks, lateLaws) =
        the (List (DdlChange ev), List (DdlChange ev))
            (if hasDataSteps then ([], lawSteps) else partition (isEarlyCheck creating replacedViews) lawSteps)
      (postAlterLaws, postCreateLaws) = partition (isPostAlterLaw replacedViews) lateLaws
      hasEarlyChecks = any (touchesExistingStep creating) earlyChecks
      hasFilledExisting = any (isFilledExisting creating) restInTx
      hasPostCreateTouch = any (touchesExistingStep creating) postCreateLaws
      hasPostAlterTouch = any (touchesExistingStep creating) postAlterLaws
      hasLateRowTouch = hasFilledExisting || hasDataSteps || hasPostCreateTouch || hasPostAlterTouch
      hasRemainingRowTouch = hasEarlyChecks || hasLateRowTouch
      tailDrops = map DropStored txDrops
      hasCreateStop = hasEmptyChildToExisting || hasExistingRls
      hasAlterStop = any stopsTrafficOp alters
      hasDropStop = any stopsTrafficOp tailDrops
      hasAnyStop = hasCreateStop || hasAlterStop || hasDropStop
      tailSegs = filter (not . null) (the (List (List (DdlChange ev))) (
        if null lateNotValidFks && not (hasAnyStop && hasRemainingRowTouch) then
          if null lateOnlineIndexes
            then [map (createChange creating) restInTx ++ alters ++ steps ++ tailDrops]
            else [ map (createChange creating) restInTx ++ (if hasLateRowTouch then [] else postCreateLaws)
                 , map (createChange creating) lateOnlineIndexes
                 , alters ++ (if hasLateRowTouch then steps else earlyChecks) ++ tailDrops ]
        else if null lateNotValidFks && not hasLateRowTouch then
          if null lateOnlineIndexes
            then [ earlyChecks
                 , map (createChange creating) restInTx ++ alters ++ postCreateLaws ++ tailDrops ]
            else [ earlyChecks
                 , map (createChange creating) restInTx ++ postCreateLaws
                 , map (createChange creating) lateOnlineIndexes
                 , alters ++ tailDrops ]
        else if not hasLateRowTouch then
          [ earlyChecks
          , map (createChangeOnlineFk creating creatingWritten) restInTx ++ postCreateLaws
          , map (createChange creating) lateOnlineIndexes ]
          ++ splitValidatesByTable (map (ValidateConstraint . ForeignKeyAdd) lateNotValidFks)
          ++ [ alters ++ tailDrops ]
        else if hasDataSteps then
          -- Partition reverse-topologically-sorted `txDrops` into `preStepDrops` (every traffic-stopping drop plus
          -- every drop that transitively depends on one, which runs in the pre-step catalog-only transaction after
          -- `restInTx` and `alters` so `dataSteps` always commits atomically in the final transaction) and
          -- `finalDrops` (non-blocking drops that share the final transaction with `dataSteps`).
          let preStepSet = foldr (\o, s =>
                if stopsTrafficOp (DropStored {ev} o) || any (\d => memberMap d s) o.deps
                  then insertMap o.key () s
                  else s) (the (TotalMap ObjKey ()) emptyMap) txDrops
              preStepSplit = partition (\o => memberMap o.key preStepSet) txDrops
              preStepDrops = map DropStored (fst preStepSplit)
              finalDrops = map DropStored (snd preStepSplit) in
          if not hasFilledExisting then
            if null lateNotValidFks && not hasCreateStop && not hasAlterStop then
              if null lateOnlineIndexes
                then [ map (createChange creating) restInTx ++ alters ++ preStepDrops
                     , dataSteps ++ lawSteps ++ finalDrops ]
                else [ map (createChange creating) restInTx
                     , map (createChange creating) lateOnlineIndexes
                     , alters ++ preStepDrops
                     , dataSteps ++ lawSteps ++ finalDrops ]
            else
              [ map (createChangeOnlineFk creating creatingWritten) restInTx ++ alters ++ preStepDrops
              , map (createChange creating) lateOnlineIndexes ]
              ++ splitValidatesByTable (map (ValidateConstraint . ForeignKeyAdd) lateNotValidFks)
              ++ [ dataSteps ++ lawSteps ++ finalDrops ]
          else
            let isDeferredFk = \o : DbObject ev => isLateNotValidFk o || isEmptyChildToExistingFk o
                (deferredObjs, mainCreates) = partition (\o => isDeferredFk o || isExistingRls creating o) restInTx
                deferredFks = the (List ForeignKeyObj) (concatMap (\o => case o of { DbForeignKey fk => if isDeferredFk o then [fk] else []; _ => [] }) deferredObjs)
                deferredRls = filter (isExistingRls creating) deferredObjs
                catalogGate = map (createChange creating) deferredRls ++ map (AddNotValid . ForeignKeyAdd) deferredFks ++ alters ++ preStepDrops in
            if null catalogGate && null lateOnlineIndexes then
              [ map (createChange creating) mainCreates ++ dataSteps ++ lawSteps ++ finalDrops ]
            else
              [ map (createChange creating) mainCreates
              , map (createChange creating) lateOnlineIndexes
              , catalogGate ]
              ++ splitValidatesByTable (map (ValidateConstraint . ForeignKeyAdd) deferredFks)
              ++ [ dataSteps ++ lawSteps ++ finalDrops ]
        else
          let isDeferredFk = \o : DbObject ev => isLateNotValidFk o || isEmptyChildToExistingFk o
              (deferredObjs, mainCreates) = partition (\o => isDeferredFk o || isExistingRls creating o) restInTx
              deferredFks = the (List ForeignKeyObj) (concatMap (\o => case o of { DbForeignKey fk => if isDeferredFk o then [fk] else []; _ => [] }) deferredObjs)
              deferredRls = filter (isExistingRls creating) deferredObjs
              alterAndDropSegs =
                if null postAlterLaws
                  then [alters ++ tailDrops]
                  else [alters, postAlterLaws, tailDrops] in
          if null deferredFks then
            let tailCatalog = map (createChange creating) deferredRls ++ alters in
            if null postAlterLaws
              then [ earlyChecks ++ map (createChange creating) mainCreates ++ postCreateLaws
                   , map (createChange creating) lateOnlineIndexes
                   , tailCatalog ++ tailDrops ]
              else [ earlyChecks ++ map (createChange creating) mainCreates ++ postCreateLaws
                   , map (createChange creating) lateOnlineIndexes
                   , tailCatalog
                   , postAlterLaws
                   , tailDrops ]
          else
            [ earlyChecks ++ map (createChange creating) mainCreates ++ postCreateLaws
            , map (createChange creating) lateOnlineIndexes
            , map (createChange creating) deferredRls ++ map (AddNotValid . ForeignKeyAdd) deferredFks ]
            ++ splitValidatesByTable (map (ValidateConstraint . ForeignKeyAdd) deferredFks)
            ++ alterAndDropSegs)) in
  case earlyFkSegs of
    [] => case tailSegs of
      [] => [onlinePrefix]
      (t :: ts) => (onlinePrefix ++ t) :: ts
    _ => onlinePrefix :: (earlyFkSegs ++ tailSegs)
  where
    splitOnlineDrops : List StoredObject -> (List (DdlChange ev), List StoredObject)
    splitOnlineDrops [] = ([], [])
    splitOnlineDrops (o :: os) =
      let (online, rest) = splitOnlineDrops os in
      case sameKind o.kind KIndex of
        Found isIndex => (DropIndexOnline o isIndex :: online, rest)
        Missing => (online, o :: rest)

-- Whether a dropped object is a schema/role/membership/type/database/usage object that belongs in `postAlterDrops`
-- (never blocking table alters or reshapes, and dropped only after tables release dependencies on old types/domains).
isPostAlterDropKind : StoredObject -> Bool
isPostAlterDropKind o = case o.kind of
  KSchema     => True
  KRole       => True
  KMembership => True
  KDomain     => True
  KComposite  => True
  KGrant      => case o.key of
    GrantObjKey (ConnectKey _)      => True
    GrantObjKey (UsageKey _ _)      => True
    GrantObjKey (PublicRevokeKey _) => True
    _ => False
  _ => False

-- Downward closure of `postSet` over dependencies inside reverse-topologically-sorted `txDrops` (dependents appear
-- before dependencies, so one left-to-right pass closes transitively in O((V + E) log V)), guaranteeing no object in
-- `postAlterDrops` ever depends on an object dropped earlier in `preAlterDrops`.
closePostDrops : List StoredObject -> TotalMap ObjKey () -> TotalMap ObjKey ()
closePostDrops txDrops seeds =
  let inDrops = mapFromList (map (\o => (o.key, ())) txDrops) in
  foldl (\m, o => if memberMap o.key m
                    then foldl (\m', d => if memberMap d inDrops then insertMap d () m' else m') m o.deps
                    else m) seeds txDrops

-- One created object paired with its precomputed key and dependency list (so `objDeps` is evaluated once per object,
-- never re-walking giant PL/pgSQL write-function ASTs during partitioning and closure passes).
KeyedCreate : (0 ev : Evidence) -> Type
KeyedCreate ev = (ObjKey, DbObject ev, List ObjKey)

-- Whether a created object is a prerequisite schema, role, membership, domain, composite, or table-free helper function
-- that can safely be created before table reshapes and alters in TX_PRE.
isPreAlterCreateCandidate : KeyedCreate ev -> Bool
isPreAlterCreateCandidate (_, DbSchema _, _)     = True
isPreAlterCreateCandidate (_, DbRole _, _)       = True
isPreAlterCreateCandidate (_, DbMembership _, _) = True
isPreAlterCreateCandidate (_, DbDomain _, _)     = True
isPreAlterCreateCandidate (_, DbComposite _, _)  = True
isPreAlterCreateCandidate (_, DbFunction _, ds)  = not (any isRelation ds)
isPreAlterCreateCandidate _                      = False

-- Partition topologically-sorted `creates` into prerequisite creates (`preAlterCreates`) and the remaining creates,
-- putting an object into `preAlterCreates` iff it is a candidate and every dependency of it in `creates` is already
-- in `preAlterCreates`.
partitionPreCreates : List (KeyedCreate ev) -> (List (KeyedCreate ev), List (KeyedCreate ev))
partitionPreCreates creates =
  let allKeys = mapFromList (map (\(k, _, _) => (k, ())) creates) in
  go allKeys emptyMap creates
  where
    go : TotalMap ObjKey () -> TotalMap ObjKey () -> List (KeyedCreate ev) -> (List (KeyedCreate ev), List (KeyedCreate ev))
    go _ _ [] = ([], [])
    go allKeys preSet (kc@(k, _, ds) :: os) =
      let ready = isPreAlterCreateCandidate kc
                    && all (\d => not (memberMap d allKeys) || memberMap d preSet) ds in
      if ready
        then let (pre, post) = go allKeys (insertMap k () preSet) os in (kc :: pre, post)
        else let (pre, post) = go allKeys preSet os in (pre, kc :: post)

-- Partition remaining creates into newly created `FilledBy` tables scanning existing tables (plus any created objects
-- depending on them, which run in Phase 6 beside `ValidateConstraint` and `RefillStored`) and catalog-only creates
-- (which run in Phase 5 `TX_POST_CAT`).
partitionFilledCreates : TotalMap ObjKey () -> List (KeyedCreate ev) -> (List (KeyedCreate ev), List (KeyedCreate ev))
partitionFilledCreates creating creates = go emptyMap creates
  where
    go : TotalMap ObjKey () -> List (KeyedCreate ev) -> (List (KeyedCreate ev), List (KeyedCreate ev))
    go _ [] = ([], [])
    go filledSet (kc@(k, o, ds) :: os) =
      let isFilled = isFilledExisting creating o || any (\d => memberMap d filledSet) ds in
      if isFilled
        then let (fs, cs) = go (insertMap k () filledSet) os in (kc :: fs, cs)
        else let (fs, cs) = go filledSet os in (fs, kc :: cs)

-- Whether a `postAlterCreates` object takes a table lock (`FirstStop`) and must run in `TX_POST_CAT`
-- (before `TX_FINAL`'s `ValidateConstraint` / `RefillStored` / `FilledBy` / `steps`).
isCatPostCreateSeed : DbObject ev -> Bool
isCatPostCreateSeed (DbTable _)      = True
isCatPostCreateSeed (DbForeignKey _) = True
isCatPostCreateSeed (DbIndex _)      = True
isCatPostCreateSeed (DbRlsEnable _)  = True
isCatPostCreateSeed (DbRlsPolicy _)  = True
isCatPostCreateSeed _                = False

-- Downward closure of `catSet` over cached `deps` inside topologically-sorted `objs` (dependencies appear before
-- dependents, so one right-to-left pass closes transitively in O((V + E) log V)), ensuring no `TX_POST_CAT` object
-- ever depends on a `quiet` object deferred to `TX_FINAL`.
closeCatPostCreates : List (KeyedCreate ev) -> TotalMap ObjKey () -> TotalMap ObjKey ()
closeCatPostCreates objs seeds =
  foldr (\(k, _, ds), s =>
    if memberMap k s
      then foldl (\m, d => insertMap d () m) s ds
      else s) seeds objs

isCatPostInPlace : DdlChange ev -> Bool
isCatPostInPlace (AlterPolicy _)      = True
isCatPostInPlace (AlterViewBarrier _) = True
isCatPostInPlace _                    = False

-- The next catalog's object an in-place alter of `inPlaceOthers` restates: what its statement reads is that object's
-- dependencies.
inPlaceGoal : DdlChange ev -> List (DbObject ev)
inPlaceGoal (ReplaceView v)         = [DbView v]
inPlaceGoal (TransferReplaceView v) = [DbView v]
inPlaceGoal (AlterViewBarrier v)    = [DbView v]
inPlaceGoal (ReplaceFunction fn)    = [DbFunction fn]
inPlaceGoal (ReplaceGrant {k} g)    = [DbGrant k g]
inPlaceGoal (AlterPolicy p)         = [DbRlsPolicy p]
inPlaceGoal (AlterLoginLimit r _)   = [DbRole r]
inPlaceGoal _                       = []

isCatPostDrop : StoredObject -> Bool
isCatPostDrop o = case o.kind of
  KTable      => True
  KView       => True
  KForeignKey => True
  KRlsEnable  => True
  KPolicy     => True
  KIndex      => True
  _           => False

orderRefillsAndFilled : TotalMap ObjKey () -> List (DdlChange ev) -> List (KeyedCreate ev) -> List (DdlChange ev)
orderRefillsAndFilled creating refills filledK =
  if null refills || (length refills == 1 && null filledK)
    then refills ++ map (createChange creating . fst . snd) filledK
    else
      let refillEntries = concatMap (\c => case c of
            RefillStored t _ _ => [(typeRelKey t.name, c, objDeps {ev} (DbTable t))]
            _ => []) refills
          filledEntries = map (\(k, o, ds) => (k, createChange creating o, ds)) filledK
          allEntries = refillEntries ++ filledEntries
          byKey = mapFromList (map (\(k, c, _) => (k, c)) allEntries)
          edges = concatMap (\(k, _, ds) => map (\d => (d, k)) (filter (\d => d /= k && memberMap d byKey) ds)) allEntries in
      case topoSort (graphFromEdges (map fst allEntries) edges) of
        Ordered ks => concatMap (\k => case lookupMap k byKey of { Found c => [c]; Missing => [] }) ks
        Cyclic _ => refills ++ map (createChange creating . fst . snd) filledK

-- Full online-safe multi-phase segment layout for migrations with in-place table/domain alters, `FilledBy` refills,
-- or guarded empty-table reshapes:
--   1. `TX_CLEAR` (`ClearStoredTable` for `FilledBy` tables holding a changed domain);
--   2. `NO_TX_PRE_DROP_IDX` (`DropIndexOnline` that must precede `TX_PRE` because the index depends on a `preAlterDrop`,
--      references a dropped column of `ap.tablePre`, or is a non-plain-btree index on a reshaped table);
--   3. `TX_PRE` (catalog-only + first-tx validated narrowing): `preAlterDrops` (dependent views/SRFs/FKs/policies/
--      functions/tables), `preAlterCreates` (new schemas/roles/memberships/domains/composites/helpers), `domainPre`,
--      `tablePre`, `tableReshapes` (`ReshapeEmptyTable`), and `domainPostTablePre` (validated enumeration narrowing
--      after any table drops/alters/reshapes that released the domain);
--   4. `NO_TX_IDX` (`uniqueBuild` + online standalone `CreateIndexOnline`, strictly followed by remaining
--      `DropIndexOnline` such as subsumed-index cleanup, so a covering index is always valid before the subsumed one
--      drops; each in its own `-- grizzle: no-transaction` file);
--   5. `TX_POST_CAT` (catalog-only `FirstStop`): `uniqueAttach`, `domainValidates`, `FirstStop` `catPostCreates`
--      (new Written tables, plain indexes, valid/NOT VALID FKs, RLS), `reboundFks` (`AddNotValid`), `AlterPolicy`;
--      when a `postAlterDrop` takes a catalog lock (`isCatPostDrop`), every in-place alter too, before those drops,
--      and with them here every create an in-place alter of this segment reads (`inPlaceGoal`'s dependencies);
--   6. `TX_FINAL` (all `NoStop` row-touching + `quiet` objects, committed atomically with generation history):
--      `checkValidates`, `ValidateConstraint` for `NOT VALID` FKs, `quiet` creates (functions, writeFunctions, views,
--      grants), `quiet` in-place alters (`ReplaceView`/`ReplaceFunction`/`ReplaceGrant`/`AlterLoginLimit`),
--      topologically ordered `refills` + new `FilledBy` tables, `steps`, and `quiet` `postAlterDrops`;
--   7. (Only when a dropped catalog-locking object such as a base table was an old dependency of a `RefillStored`
--      table): `TX_POST_REFILL_DROP` runs after `RefillStored` releases that old dependency, followed by `steps`.
onlineAlterSegments : TotalMap ObjKey () -> (drops : List StoredObject) -> (creates : List (KeyedCreate ev))
                   -> AlterPlan ev -> (steps : List (DdlChange ev)) -> List (List (DdlChange ev))
onlineAlterSegments creating drops creates ap steps =
  let gone = mapFromList (map (\o => (o.key, ())) (filter (\o => case o.kind of { KTable => True; _ => False }) drops))
      liveDrops = filter (not . ofDroppedTable gone) drops
      (onlineIndexDrops, txDrops) = splitOnlineDrops liveDrops
      refillProtectedSet = mapFromList (map (\k => (k, ())) ap.refillOldDeps)
      refillDropSeeds = mapFromList (concatMap (\o => if memberMap o.key refillProtectedSet then [(o.key, ())] else []) txDrops)
      refillDropSet = closePostDrops txDrops refillDropSeeds
      earlyTxDrops = filter (\o => not (memberMap o.key refillDropSet)) txDrops
      refillPostDrops = filter (\o => memberMap o.key refillDropSet) txDrops
      hasRefillCatPostDrop = any isCatPostDrop refillPostDrops
      protectedSet = mapFromList (map (\k => (k, ())) ap.protectedOldDeps)
      postSeeds = mapFromList (concatMap (\o => if isPostAlterDropKind o || memberMap o.key protectedSet then [(o.key, ())] else []) earlyTxDrops)
      postSet = closePostDrops earlyTxDrops postSeeds
      preAlterDrops = filter (\o => not (memberMap o.key postSet)) earlyTxDrops
      postAlterDrops = filter (\o => memberMap o.key postSet) earlyTxDrops
      preDropKeys = mapFromList (map (\o => (o.key, ())) preAlterDrops)
      preDropColMap = foldl (\m, c => case c of
        DropColumn t col _ _ => insertWithMap (++) (catalogQual t) [catalogName col] m
        _ => m) (the (TotalMap QualCatalog (List CatalogName)) emptyMap) ap.tablePre
      reshapedTables = mapFromList (concatMap (\c => case c of
        ReshapeEmptyTable _ t => [(typeRelKey t.name, ())]
        _ => []) ap.tableReshapes)
      needsPreAlterDrop = \o : StoredObject =>
        any (\d => memberMap d preDropKeys) o.deps
          || (case parseStoredBtreeIndex o of
                Just spec =>
                  let droppedCols = lookupList spec.table preDropColMap in
                  any (\kc => any (== kc.col) droppedCols) (neToList spec.keyCols)
                Nothing =>
                  case o.owner of
                    OwnedBy _ tk@(TypeRelKey q) =>
                      not (null (lookupList q preDropColMap)) || memberMap tk reshapedTables
                    _ => True)
      (preAlterIndexDrops, postCreateIndexDrops) = partition (\c => case c of
        DropIndexOnline o _ => needsPreAlterDrop o
        _ => True) onlineIndexDrops
      (preAlterCreatesK, restCreates0) = partitionPreCreates creates
      isOnlineCreateIdx = \kc : KeyedCreate ev => case fst (snd kc) of
        DbIndex i => not (memberMap (typeRelKey i.table) creating)
        _ => False
      (onlineIdxObjs, restCreates1) = partition isOnlineCreateIdx restCreates0
      onlineCreateIndexes = the (List IndexObj) (concatMap (\(_, o, _) => case o of { DbIndex i => [i]; _ => [] }) onlineIdxObjs)
      (newFilledAndDepsK, postAlterCreatesK) = partitionFilledCreates creating restCreates1
      hasCatPostDrop = any isCatPostDrop postAlterDrops
      (catInPlace, quietInPlace) =
        if hasCatPostDrop
          then (ap.inPlaceOthers, the (List (DdlChange ev)) [])
          else partition isCatPostInPlace ap.inPlaceOthers
      catInPlaceDeps = concatMap (\c => concatMap (objDeps {ev}) (inPlaceGoal c)) catInPlace
      catSeeds = foldl (\m, k => insertMap k () m)
                   (mapFromList (concatMap (\(k, o, _) => if isCatPostCreateSeed o then [(k, ())] else []) postAlterCreatesK))
                   catInPlaceDeps
      catSet = closeCatPostCreates postAlterCreatesK catSeeds
      (catPostCreatesK, quietPostCreatesK) = partition (\(k, _, _) => memberMap k catSet) postAlterCreatesK
      preAlterCreates = map (fst . snd) preAlterCreatesK
      catPostCreates = map (fst . snd) catPostCreatesK
      quietPostCreates = map (fst . snd) quietPostCreatesK
      orderedRefillsAndFilled = orderRefillsAndFilled creating ap.refills newFilledAndDepsK
      creatingWritten = mapFromList (concatMap writtenTableKey catPostCreates)
      isPostNotValidFk = \o : DbObject ev => case o of
        DbForeignKey fk =>
          not (memberMap (typeRelKey fk.table) creatingWritten)
            && not (memberMap (typeRelKey fk.table) creating && memberMap (typeRelKey fk.target) creating)
        _ => False
      postNotValidFks = the (List ForeignKeyObj) (concatMap (\o => case o of { DbForeignKey fk => if isPostNotValidFk o then [fk] else []; _ => [] }) catPostCreates)
      (catPostDrops, earlyQuietPostDrops) =
        if hasCatPostDrop
          then (postAlterDrops, the (List StoredObject) [])
          else (the (List StoredObject) [], postAlterDrops)
      quietPostDrops = if hasRefillCatPostDrop then earlyQuietPostDrops else earlyQuietPostDrops ++ refillPostDrops
      seg1Clear = ap.clearStored
      seg2DropIdx = preAlterIndexDrops
      seg3PreCat = map DropStored preAlterDrops
                     ++ map (createChange creating) preAlterCreates
                     ++ ap.domainPre
                     ++ ap.tablePre
                     ++ ap.indexRenames
                     ++ ap.tableReshapes
                     ++ ap.domainPostTablePre
      hasDomainPostGuard = any (isUnclearLiveDataGuard []) ap.domainPostTablePre
      rebuiltDropKeys = mapFromList (map (\o => (o.key, ())) ap.rebuiltDrops)
      reshapedPreDropSet =
        foldr (\o, s =>
          if memberMap o.key rebuiltDropKeys
               || any (\d => memberMap d reshapedTables || memberMap d s) o.deps
            then insertMap o.key () s
            else s) (the (TotalMap ObjKey ()) emptyMap) preAlterDrops
      (reshapedPreDrops, otherPreDrops) = partition (\o => memberMap o.key reshapedPreDropSet) preAlterDrops
      preCatSegs =
        if hasDomainPostGuard
          then [seg3PreCat]
          else if not (null ap.tableReshapes)
            then [ map DropStored reshapedPreDrops
                     ++ map (createChange creating) preAlterCreates
                     ++ ap.domainPre
                     ++ ap.tableReshapes
                 , map DropStored otherPreDrops
                 , ap.tablePre ++ ap.indexRenames ++ ap.domainPostTablePre ]
            else [ map DropStored preAlterDrops
                 , map (createChange creating) preAlterCreates ++ ap.domainPre
                 , ap.tablePre ++ ap.indexRenames ++ ap.domainPostTablePre ]
      seg4NoTx = ap.uniqueBuild ++ map CreateIndexOnline onlineCreateIndexes ++ postCreateIndexDrops
      domainValSegs = map (\c => [c]) ap.domainValidates
      seg5PostCat = ap.uniqueAttach
                      ++ map (createChangeOnlineFk creating creatingWritten) catPostCreates
                      ++ map (AddNotValid . ForeignKeyAdd) ap.reboundFks
                      ++ catInPlace
                      ++ map DropStored catPostDrops
      allTableValidates = ap.checkValidates
                            ++ map (ValidateConstraint . ForeignKeyAdd) (postNotValidFks ++ ap.reboundFks)
      validateSegs = splitValidatesByTable allTableValidates
      hasRowTouch = not (null allTableValidates && null ap.refills && null newFilledAndDepsK && null steps)
      seg6Prefix = map (createChange creating) quietPostCreates
                     ++ quietInPlace
                     ++ orderedRefillsAndFilled
      seg6Final = seg6Prefix
                    ++ steps
                    ++ map DropStored quietPostDrops
      tailSegs =
        if hasRefillCatPostDrop
          then [seg6Prefix ++ map DropStored quietPostDrops, map DropStored refillPostDrops, steps]
          else [seg6Final]
      canStaySingleTx = not hasRowTouch
                          && null seg4NoTx
                          && null ap.domainValidates
                          && null seg5PostCat
                          && null preAlterDrops
                          && null ap.tablePre
                          && null ap.indexRenames
                          && null ap.tableReshapes in
  if canStaySingleTx
    then [seg1Clear, seg2DropIdx, seg3PreCat ++ seg6Final]
    else [seg1Clear, seg2DropIdx] ++ preCatSegs ++ [seg4NoTx] ++ domainValSegs ++ [seg5PostCat] ++ validateSegs ++ tailSegs
  where
    splitOnlineDrops : List StoredObject -> (List (DdlChange ev), List StoredObject)
    splitOnlineDrops [] = ([], [])
    splitOnlineDrops (o :: os) =
      let (online, rest) = splitOnlineDrops os in
      case sameKind o.kind KIndex of
        Found isIndex => (DropIndexOnline o isIndex :: online, rest)
        Missing => (online, o :: rest)

-- Whether TX_PRE is the first transaction of the online plan of `ap` over `drops`: nothing is in the two segments
-- `onlineAlterSegments` puts before it (`TX_CLEAR` and `NO_TX_PRE_DROP_IDX`, which no create and no step enters).
txPreIsFirst : (drops : List StoredObject) -> AlterPlan ev -> Bool
txPreIsFirst drops ap = case onlineAlterSegments emptyMap drops [] ap [] of
  clear :: preDropIdx :: _ => null clear && null preDropIdx
  _ => False

-- The next snapshot at an ordinal, keeping this window, or the engine's own fault (a contract id or an object key given
-- twice, or a window the ordinal cannot hold).
snapshotAt : Nat -> Keeps -> List StoredObject -> Target ev -> Outcome Snapshot
snapshotAt n keeps objs t =
  case mkSnapshot t.root t.description t.adviceMode n t.contract keeps objs (recordGeneration t.locks) t.codebook of
    Built s => Done s
    DuplicateContract _ => Internal (MkIce InMigrateDraft (TwoWhereOne TwiceContract WholeInstallation))
    DuplicateObject k => Internal (MkIce InMigrateDraft (TwoWhereOne TwiceObject WholeInstallation))
    WindowUnheld _ _ => Internal (MkIce InMigrateDraft (Rejected WindowMisplaced WholeInstallation))

-- The committed snapshot's generation ordinal, kept when nothing changes: a fresh installation's first is 0.
committedOrdinal : History Snapshot -> Nat
committedOrdinal Fresh = 0
committedOrdinal (Installed s) = (snapshotGeneration s).ordinal

-- The committed snapshot's window as what it keeps: its previous contract(s) are the ones it accepts besides its own.
committedKeeps : Snapshot -> Outcome Keeps
committedKeeps s = case snapshotWindow s of
  WindowAlone why => Done (KeepsAlone why)
  WindowAdjacent d => case filter (\c => contractId c == d) (snapshotAccepted s) of
    c :: _ => Done (KeepsPrevious c)
    [] => Internal (MkIce InMigrateDraft (Rejected WindowMisplaced WholeInstallation))
  WindowRetained ds =>
    let kept = filter (\c => elem (contractId c) ds) (snapshotAccepted s) in
    if length kept == length ds && length kept >= 2
      then Done (KeepsRetained kept)
      else Internal (MkIce InMigrateDraft (Rejected WindowMisplaced WholeInstallation))
  WindowBreakingRetained n ds =>
    case filter (\c => elem (contractId c) ds) (snapshotAccepted s) of
      (c :: cs) =>
        if length (c :: cs) == length ds
          then Done (KeepsBreakingRetained n (c ::: cs))
          else Internal (MkIce InMigrateDraft (Rejected WindowMisplaced WholeInstallation))
      [] => Internal (MkIce InMigrateDraft (Rejected WindowMisplaced WholeInstallation))

-- Whether a snapshot holds an open compatibility window (one or more retained predecessor contracts).
isOpenWindow : SnapshotWindow -> Bool
isOpenWindow (WindowAdjacent _) = True
isOpenWindow (WindowRetained _) = True
isOpenWindow (WindowBreakingRetained _ _) = True
isOpenWindow (WindowAlone _) = False

-- The next snapshot: the committed one itself when the target changes nothing, the folder runs no data step, and no
-- open window contraction was requested (no new generation; it keeps its exact window), or the next generation's under
-- the window this draft decided, one ordinal past the committed one's (0 for a fresh installation's first folder).
data NextSnapshot = SnapshotUnchanged Snapshot | SnapshotAdvanced Snapshot

nextOf : NextSnapshot -> Snapshot
nextOf (SnapshotUnchanged s) = s
nextOf (SnapshotAdvanced s) = s

-- The target's snapshot at the committed ordinal and window is the committed snapshot when every canonical field matches
-- the committed one's (Ddl.Snapshot.sameSnapshot). Only a target serving the committed contract without contracting an
-- open window can be it: one serving another (back to the committed window's previous contract included, which the
-- committed window cannot hold beside itself) or explicitly contracting an open window advances.
nextSnapshot : History Snapshot -> Target ev -> List StoredObject -> Keeps -> (contract : Bool) -> (steps : List (DdlChange ev)) -> Outcome NextSnapshot
nextSnapshot Fresh t nextObjs keeps _ _ = mapOutcome SnapshotAdvanced (snapshotAt 0 keeps nextObjs t)
nextSnapshot prior@(Installed s) t nextObjs keeps contract steps =
  if contractId t.contract /= (snapshotGeneration s).contract || not (null steps) || (contract && isOpenWindow (snapshotWindow s))
    then mapOutcome SnapshotAdvanced (snapshotAt (S (committedOrdinal prior)) keeps nextObjs t) else
  andThen (committedKeeps s) (\kept =>
  andThen (snapshotAt (committedOrdinal prior) kept nextObjs t) (\same =>
    if sameSnapshotWithObjects (previousObjects prior) s same
      then Done (SnapshotUnchanged same)
      else mapOutcome SnapshotAdvanced (snapshotAt (S (committedOrdinal prior)) keeps nextObjs t)))

refusedOr : List Refusal -> Lazy (Outcome a) -> Outcome a
refusedOr [] o = o
refusedOr (r :: rs) _ = Refused (MkNonEmpty r rs)

-- What the gate refused, as the author's refusal: the change needs a statement this folder cannot run in one transaction.
lockRefusal : Unsafety -> Refusal
lockRefusal u = notYet (InDescription []) (StatementOutsideTransaction (unsafeStatement u))

-- The plan, a proposal of the installation's steps (its order is proved over every part's catalog at once by
-- Migrate.Coordinated), verified over the exact transactions it prints: the lock gate, the views' identity and the
-- roles. A lock refusal is the author's change needing a different transaction plan; a view or role refusal is the
-- drafter's own fault.
verified : (0 pg : Pg19Assumed) -> (prior : History Snapshot) -> (goal : Target ev)
        -> (nextObjs : List StoredObject) -> (0 nextEq : nextObjs = nextObjects prior goal)
        -> (0 _ : Admitted prior goal)
        -> (plan : NonEmpty (Transaction ev)) -> Snapshot
        -> Outcome (Draft prior goal)
verified pg prior goal nextObjs nextEq admitted plan next =
  case decideMigration (axiomHolds pg AxDdlLockTable) (previousObjects prior) nextObjs noRenames (neToList plan) of
    MigrationPasses ok => Done (Drafted {admitted} plan (rewrite sym nextEq in ok) next)
    LocksRejected (MkNonEmpty u us) => Refused (MkNonEmpty (lockRefusal u) (map lockRefusal us))
    ViewsRejected _ => Internal (MkIce InMigrateDraft (Rejected ViewIdentityLost WholeInstallation))
    RolesRejected _ => Internal (MkIce InMigrateDraft (Rejected RoleBroken WholeInstallation))

-- The previous snapshot names the target's installation.
sameRoot : History Snapshot -> Target ev -> Bool
sameRoot Fresh _ = True
sameRoot (Installed s) t = snapshotRoot s == t.root

-- A refusal of the installation's declared retirement (the configuration's `retirements` entry for its root, carried as
-- its request entry's retirePredecessor), at the installation: its message names the entry and the fix.
retireRefusal : RefusalKind -> Outcome a
retireRefusal k = Refused (MkNonEmpty (MkRefusal (InDescription []) k) [])

-- What checkAcross decides over the committed snapshot's recorded generation: its proof either way.
data Across : Snapshot -> Target ev -> Type where
  Together : (0 ok : RunsBeside (Installed s) t) -> Across s t
  Apart : (cs : NonEmpty ConflictReason) -> (0 ok : ApartFrom s t cs) -> Across s t

across : (s : Snapshot) -> (t : Target ev) -> Across s t
across s t with (checkAcross (snapshotRecorded s) t.locks) proof eq
  _ | RunsTogether = Together eq
  _ | Conflicts cs = Apart cs eq

-- Every contract in `cs` other than `own`, packaged into the exact `Keeps` arm its count states (so a revert to a
-- still-accepted contract never duplicates `own` or forms a 1-element `WindowRetained`).
keepsBesides : List InstallationContract -> InstallationContract -> AloneReason -> Keeps
keepsBesides cs own ifNone = case filter (\c => contractId c /= contractId own) cs of
  [] => KeepsAlone ifNone
  [c] => KeepsPrevious c
  (c1 :: c2 :: more) => KeepsRetained (c1 :: c2 :: more)

-- The window a draft keeps and why it may activate its generation, under the installation's declared retirement and
-- explicit contraction flag (`--contract`): a fresh installation's first generation alone; without `--contract`, every
-- contract the committed snapshot already accepts stays accepted (monotone expand-only: zero contractions during an
-- open window); with `--contract`, serving the committed contract closes the window (`AloneSame`) and serving a new
-- contract retires generations older than the committed one (`KeepsPrevious`); one that cannot serve beside the
-- committed generation runs alone, retiring it, only when the installation declares exactly that retirement.
-- A retirement naming another generation than the committed one is refused GZ1017 immediately in O(1), before
-- `checkAcross`, so a stale entry never pays cross-generation conflict analysis.
place : (prior : History Snapshot) -> (t : Target ev) -> MigrationAuth -> Outcome (Keeps, Admitted prior t)
place Fresh _ auth = case auth.retires of
  NoRetirement => Done (KeepsAlone AloneInitial, ServesFirst)
  RetiresPredecessor d => retireRefusal (RetireUnused d NoCommittedGeneration)
place (Installed s) t auth =
  let n = (snapshotGeneration s).ordinal
      same = contractId t.contract == (snapshotGeneration s).contract in
  case auth.retires of
    RetiresPredecessor d => if d /= n then retireRefusal (RetireStale d n) else declared n same
    NoRetirement => undeclared n same
  where
    declared : Nat -> Bool -> Outcome (Keeps, Admitted (Installed s) t)
    declared n True = retireRefusal (RetireUnused n ServesCommittedContract)
    declared n False = case schemaMoveConflicts s t.expanded (snapshotObjects s) of
      (m :: ms) =>
        case checkEqList (schemaMoveConflicts s t.expanded (snapshotObjects s)) (m :: ms) of
          Just moved => Done (KeepsAlone (AloneBreaking n), RetiresForSchemaMove (MkNonEmpty m ms) moved)
          Nothing => Internal (MkIce InMigrateDraft (Rejected WindowMisplaced WholeInstallation))
      [] => case columnRenameConflicts s t.objects auth (snapshotObjects s) of
        (c :: cs) => Done (KeepsAlone (AloneBreaking n), RetiresForColumnRename (MkNonEmpty c cs))
        [] => case across s t of
          Together _ => retireRefusal (RetireUnused n GenerationsRunTogether)
          Apart cs ok =>
            let admitted = RetiresCommitted cs ok in
            case survivingForBreaking (earlierRecordedOf t.committed) t.locks auth.contract s t.contract of
              [] => Done (KeepsAlone (AloneBreaking n), admitted)
              (c :: more) => Done (KeepsBreakingRetained n (c ::: more), admitted)
      where
        checkEqList : (a, b : List BesideConflict) -> Maybe (a = b)
        checkEqList [] [] = Just Refl
        checkEqList (BesideNotRobust x :: xs) (BesideNotRobust y :: ys) =
          case (decEq x y, checkEqList xs ys) of
            (Yes Refl, Just Refl) => Just Refl
            _ => Nothing
        checkEqList (BesideRowCycle (MkNonEmpty x xs) :: xr) (BesideRowCycle (MkNonEmpty y ys) :: yr) =
          case (decEq x y, decEq xs ys, checkEqList xr yr) of
            (Yes Refl, Yes Refl, Just Refl) => Just Refl
            _ => Nothing
        checkEqList (BesideSchemaMoved fx tx :: xs) (BesideSchemaMoved fy ty :: ys) =
          case (decEq fx fy, decEq tx ty, checkEqList xs ys) of
            (Yes Refl, Yes Refl, Just Refl) => Just Refl
            _ => Nothing
        checkEqList (BesideColumnRenamed rx fx tx :: xs) (BesideColumnRenamed ry fy ty :: ys) =
          case (decEq rx ry, decEq fx fy, decEq tx ty, checkEqList xs ys) of
            (Yes Refl, Yes Refl, Yes Refl, Just Refl) => Just Refl
            _ => Nothing
        checkEqList _ _ = Nothing
    undeclared : Nat -> Bool -> Outcome (Keeps, Admitted (Installed s) t)
    undeclared n same with (schemaMoveConflicts s t.expanded (snapshotObjects s)) proof mvEq
      undeclared n same | (m :: ms) = retireRefusal (RetireUndeclared n (MkNonEmpty m ms))
      undeclared n same | [] =
        let renConflicts = if same && length (snapshotAccepted s) <= 1
                             then the (List BesideConflict) []
                             else columnRenameConflicts s t.objects auth (snapshotObjects s) in
        case renConflicts of
          (c :: cs) => retireRefusal (RetireUndeclared n (MkNonEmpty c cs))
          [] => case across s t of
            Together ok =>
              let keeps = if auth.contract
                            then (if same then KeepsAlone AloneSame else KeepsPrevious (snapshotCurrent s))
                            else keepsBesides (snapshotAccepted s) t.contract AloneSame in
              Done (keeps, ServesBeside ok mvEq)
            Apart cs _ => retireRefusal (RetireUndeclared n (neMap besideConflict cs))

draftWithNextBody : (0 pg : Pg19Assumed) -> (previous : History Snapshot) -> (target : Target ev) -> MigrationAuth
                 -> (goalObjs : List (DbObject ev)) -> (keeps : Keeps) -> (keepDefault : Bool) -> (0 admitted : Admitted previous target)
                 -> (steps : List (DdlChange ev)) -> (nextObjs : List StoredObject)
                 -> (0 nextEq : nextObjs = nextObjects previous target)
                 -> Outcome (Draft previous target, Subset (List StoredObject) (\os => os = nextObjects previous target))
draftWithNextBody pg previous target auth goalObjs keeps keepDefault admitted steps nextObjs nextEq =
  andThen (nextSnapshot previous target nextObjs keeps auth.contract steps) (\decided =>
  let next = nextOf decided
      olds0 = previousObjects previous
      news = snapshotObjects next
      moves = detectSchemaMoves previous target.expanded olds0 news
      olds1 = applyForeignTableMoves target.foreignMoves olds0
      olds2 = applySchemaMoves moves olds1
      goalByKey0 = mapFromList (map (\o => (objKey o, o)) goalObjs)
      resolvedRens = resolveColumnRenames auth olds2 goalByKey0
      (olds, idxRens) = projectFksAndIndexes resolvedRens.colMaps olds2 news in
  case diffStoredWith (not (null moves)) olds news of
    Malformed _ => Internal (MkIce InMigrateDraft (Rejected SnapshotsDoNotDiff WholeInstallation))
    Diffed nominal content =>
      let createdKeys = mapFromList (map (\k => (k, ())) (concatMap (\c => case c of { Created n => [n.key]; _ => [] }) nominal))
          droppedAll = concatMap (\c => case c of { Dropped o => [o]; _ => [] }) nominal
          replaced = filter (\o => memberMap o.key createdKeys) droppedAll
          revoked = revokedFrom olds news
          dropped = filter (\o => not (memberMap o.key createdKeys)) droppedAll
          changed = concatMap (\c => case c of { Changed o _ => [o]; _ => [] }) nominal
          goalKeyMap = mapFromList (map (\o => (objKey o, ())) goalObjs)
          nextGoalStored = filter (\o => memberMap o.key goalKeyMap) news
          released = releasedFrom olds nextGoalStored target
          keptFromOld = filter (\o => not (memberMap o.key goalKeyMap)) news
          holders = if null dropped && null changed
                      then MkDropHolders goalKeyMap emptyMap emptyMap
                      else dropHoldersOf previous goalKeyMap nextGoalStored target
          retainedByDep = case dropped of
            [] => the (TotalMap ObjKey (List StoredObject)) emptyMap
            _ =>
              let contentNews = contentObjects news
                  contentNewsKeys = mapFromList (map (\o => (o.key, ())) contentNews)
                  retained = contentNews ++ filter (\o => isSourceView o && not (memberMap o.key contentNewsKeys)) news in
              indexByDep (\_ => True) retained
          -- The plan's drops before they are ordered, its alters rebuilding `rebuilt`.
          dropInputsOf = \rebuilt : List StoredObject => dedupByKey (.key) (dropped ++ released ++ revoked ++ rebuilt)
          txPreFirst = \alters : AlterPlan ev => null moves && (case ordered (.key) (.deps) (dropInputsOf (dedupByKey (.key) alters.rebuiltDrops)) of
            Done dropOrder => txPreIsFirst (reverse dropOrder) alters
            _ => False)
          ap0 = planAllAlters keepDefault auth resolvedRens.byTable txPreFirst holders olds news keptFromOld dropped goalObjs changed
          ap = { indexRenames $= (++ idxRens) } ap0
          installs = concatMap (\c => case c of { Install n => [(n.key, ())]; _ => [] }) content
          creating = unionMapWith (\a, _ => a) createdKeys (mapFromList installs)
          refusals = resolvedRens.refusals ++ ap.alterRefusals ++ map replacedRefusal replaced
                       ++ concatMap (retainedRefusals holders retainedByDep) dropped
                       ++ concatMap (dropRefusals auth.drops) dropped
                       ++ authorizationRefusals auth dropped ap.usedAttrDrops ap.usedFills ap.usedReshapes (resolvedRens.usedEntries ++ ap.usedRenames) in
      case refusals of
        (r :: rs) => Refused (MkNonEmpty r rs)
        [] =>
          let existingKeys = mapFromList (map (\o => (o.key, ())) olds)
              dedupRebuiltDrops = dedupByKey (.key) ap.rebuiltDrops
              dedupRebuiltCreates = dedupByKey objKey ap.rebuiltCreates
              dedupReboundFks = dedupByKey (\fk => objKey {ev} (DbForeignKey fk)) ap.reboundFks
              apDedup = { rebuiltDrops := dedupRebuiltDrops, rebuiltCreates := dedupRebuiltCreates, reboundFks := dedupReboundFks } ap
              allDropInputs = dropInputsOf dedupRebuiltDrops
              allCreateInputs = dedupByKey objKey (filter (\o => memberMap (objKey o) creating) goalObjs ++ dedupRebuiltCreates)
              keyedCreateInputs = map (\o => (objKey o, o, objDeps o)) allCreateInputs in
          andThen (ordered (.key) (.deps) allDropInputs) (\dropOrder =>
          andThen (ordered fst (\kc => snd (snd kc)) keyedCreateInputs) (\createOrderK =>
          let moveTargetSchemas = mapFromList (map (\m => (schemaKey m.newSchema, ())) moves)
              (moveSchemaCreatesK, postMoveCreatesK) =
                if null moves
                  then (the (List (KeyedCreate ev)) [], createOrderK)
                  else partition (\(k, o, _) => case o of
                         DbSchema _ => memberMap k moveTargetSchemas
                         _ => False) createOrderK
              movePrefix = map (createChange creating . fst . snd) moveSchemaCreatesK ++ map moveChangeOf moves
              createOrder = map (fst . snd) postMoveCreatesK
              emptyCreated = createdEmptyOf existingKeys createOrder steps
              lawSteps = map CheckLaw (newLaws previous olds (substMapOfMoves moves) emptyCreated target)
              alteredSet = mapFromList (map (\tk => (tk, ())) apDedup.alteredTableKeys)
              hasDroppedFkOnAltered = any (\o => case o.kind of
                KForeignKey => any (\tk => memberMap tk alteredSet) o.deps
                _ => False) dropped
              postMoveSegs =
                if isLegacyAltersOnly apDedup && not hasDroppedFkOnAltered
                  then changeSegments existingKeys creating (reverse dropOrder) createOrder (apDedup.inPlaceOthers ++ apDedup.tablePre) (steps ++ lawSteps)
                  else onlineAlterSegments creating (reverse dropOrder) postMoveCreatesK apDedup (steps ++ lawSteps)
              rawSegs = if null movePrefix then postMoveSegs else movePrefix :: postMoveSegs
              splitSegs = splitExclusiveSegments olds0 news (filter (not . null) rawSegs) in
          case splitSegs of
            [] => case sequenced {ev} (applyForeignTableMoves target.foreignMoves (previousObjects previous)) nextObjs [] of
              EffectsOutOfOrder _ => Internal (MkIce InMigrateDraft (Rejected PlanOutOfOrder WholeInstallation))
              EffectsInOrder settled =>
                let 0 settled' : OrdLaws ObjKey Prelude.compare -> Ordered {ev} (storedCatalog (applyForeignTableMoves target.foreignMoves (previousObjects previous))) [] (storedCatalog (nextObjects previous target))
                    settled' = rewrite sym nextEq in settled in
                Done (case decided of { SnapshotUnchanged _ => Unchanged {settled = settled'}; SnapshotAdvanced s => Restamped {admitted} {settled = settled'} s },
                      Element nextObjs nextEq)
            (firstSeg :: moreSegs) =>
              let ext = InstallExtensions (objExtensions goalObjs)
                  txs = segmentTransactions ((ext :: firstSeg) :: moreSegs) in
              case neFromList txs of
                EmptyList => Internal (MkIce InMigrateDraft (Rejected PlanOutOfOrder WholeInstallation))
                HasElements plan =>
                  mapOutcome (\d => (d, Element nextObjs nextEq))
                    (verified pg previous target nextObjs nextEq admitted plan next))))

||| An installation's next migration as it was placed: why it may activate its generation (the one decision `place`
||| makes, which `grizzle migrate new` drafts under and `grizzle plan` answers), its draft, and its precomputed
||| `nextObjects` (so `Migrate.Coordinated` never recomputes `storedOf` over every target object when verifying the
||| coordinated bundle).
public export
record Placed (0 previous : History Snapshot) (0 target : Target ev) where
  constructor MkPlaced
  admitted : Admitted previous target
  draft    : Draft previous target
  next     : Subset (List StoredObject) (\os => os = nextObjects previous target)

||| The next migration of an installation, placed (Placed).
export
draftWithNext : (0 pg : Pg19Assumed) -> (previous : History Snapshot) -> (target : Target ev) -> MigrationAuth
             -> Outcome (Placed previous target)
draftWithNext pg previous target auth =
  if not (sameRoot previous target) then Internal (MkIce InMigrateDraft (Rejected ForeignSnapshot WholeInstallation)) else
  if not (null (conflictingKeys target))
    then Internal (MkIce InMigrateDraft (TwoWhereOne TwiceObject WholeInstallation))
    else
  andThen (place previous target auth) (\(keeps, admitted) =>
  let keepDefault = case (verdictOf previous admitted, keeps) of
        (VerdictBeside _, _) => True
        (_, KeepsAlone _) => False
        _ => True
      Element (goalObjs, nextObjs) stateEq =
        the (Subset (List (DbObject ev), List StoredObject) (\s => s = planTargetState previous target))
            (Element (planTargetState previous target) Refl) in
  andThen (traverseO (stepCall target.description target.root goalObjs target.catalogue) auth.steps) (\steps =>
    mapOutcome (\(d, next) => MkPlaced admitted d next)
      (draftWithNextBody pg previous target auth goalObjs keeps keepDefault admitted steps nextObjs (cong snd stateEq))))

||| The next migration of an installation: its committed snapshot (or none) against the objects its accepted schema
||| installs, under the author's authorization, its data steps run after every creation and before every drop (a folder
||| running a step advances the generation even where nothing else changes). O((n + m) log (n + m)) in the previous and next objects, plus the
||| gate's.
export
draft : (0 pg : Pg19Assumed) -> (previous : History Snapshot) -> (target : Target ev) -> MigrationAuth
     -> Outcome (Draft previous target)
draft pg previous target auth = mapOutcome (.draft) (draftWithNext pg previous target auth)
