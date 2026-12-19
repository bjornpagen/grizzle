module CrossingTest

import Data.List
import Data.String
import System
import Data.List.Quantifiers
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Name
import Grizzle.Check.Codebook
import Grizzle.Refusal
import Grizzle.Sql.Ast
import Grizzle.Sql.Print
import Grizzle.Ddl.Key
import Grizzle.Ddl.Codec
import Grizzle.Ddl.Law
import Grizzle.Ddl.Object
import Grizzle.Ddl.Snapshot
import Grizzle.Migrate.Crossing
import Grizzle.Json
import Grizzle.Desc.Ast

%default total

-- A supplied column is copied; a generated one recomputed (the positive controls of the blocks below).
copiedSupplied : V1Column -> Move (MkStoredColumn n t nn FillSupplied)
copiedSupplied c = Copied c Refl

recomputedGenerated : V1Column -> Move (MkStoredColumn n t nn (FillGenerated e))
recomputedGenerated c = Recomputed c ItIsGenerated

-- A generated column copied from v1 would overwrite what Next computes: unwritable.
failing "FillGenerated"
  copiedGenerated : V1Column -> Move (MkStoredColumn n t nn (FillGenerated e))
  copiedGenerated c = Copied c Refl

-- A supplied column "recomputed" would drop v1's values: unwritable.
failing "Mismatch between: FillGenerated ?e and FillSupplied"
  recomputedSupplied : V1Column -> Move (MkStoredColumn n t nn FillSupplied)
  recomputedSupplied c = Recomputed c ItIsGenerated

-- A column the database clock fills has no move at all.
failing "FillXact"
  copiedClock : V1Column -> Move (MkStoredColumn n t nn FillXact)
  copiedClock c = Copied c Refl

spellings : List (String, String)
spellings =
  [ ("urlDigest", "url_digest"), ("MediaAddress", "media_address"), ("HTTPRoute", "http_route")
  , ("contentName", "content_name"), ("s3NoSuchKey", "s_3_no_such_key"), ("version2Item", "version_2_item")
  , ("a", "a") ]

c4 : Json
c4 = JString "14:763fef4f100b2e18ced2bb2509e76bb1f41ac3090e48c2b217b1c67d4864f325"

h14 : Json
h14 = JString "14:863d47e543f2048983e64ab0cca07d2a8c2cf4e02e1837d188605b9e3dffa98b"

declared : List (Json, Bool)
declared =
  [ (JString "14:ba4b9a812d7619ee6027fa6b4f054d3c70463c41659d5330e7973ee3c6915e04", True)
  , (c4, True)
  , (h14, True)
  , (JString "14:863d47e543f2048983e64ab0cca07d2a8c2cf4e02e1837d188605b9e3dffa98a", False)
  , (JString "14:0000", False), (JInt 14, False) ]

isDeclared : V1Format -> Bool
isDeclared (FormatOf _) = True
isDeclared FormatUndeclared = False

layer : String -> String -> Json
layer n s = JObject [("name", JString n), ("schema", JString s)]

sourceWith : List Json -> List Json -> List Json -> String -> List (String, Json) -> Json
sourceWith derivedPairs emptyNext ls s extras =
  let stored = JObject [("base", JString "int4"), ("kind", JString "base")]
      col = JObject [("column", JString "id"), ("generation", JString "plain"), ("stored", stored)]
      rel = JObject ([("columns", JArray [col])] ++ extras ++
                     [("relation", JString "Item"), ("schema", JString s), ("table", JString "item")]) in
  JObject [ ("derivedPairs", JArray derivedPairs), ("emptyNext", JArray emptyNext), ("format", c4)
          , ("layers", JArray ls), ("logins", JArray []), ("relations", JArray [rel])
          , ("renames", JArray []), ("rosters", JArray []) ]

source : List Json -> String -> List (String, Json) -> Json
source = sourceWith [] []

-- Move the one table between both layers and internals. The other layer still owns its schema.
namespaces : String -> String -> Bool
namespaces s target =
  let ls = [layer "History" "qti_history", layer "Archive" "qti_archive"] in
  case (readSource (source ls s []), readCatalogName "fresh", readCatalogName target) of
    (Right src, Found fresh, Found n) =>
      case src.relations of
        [r] => boundCorrectly r.placement && conflicts (namespaceConflicts [fresh, n, n] src)
        _ => False
    _ => False
  where
    boundCorrectly : V1Placement -> Bool
    boundCorrectly InInternals = s == "__grizzle_qti"
    boundCorrectly (InLayer l) = (l.text == "History" && s == "qti_history") || (l.text == "Archive" && s == "qti_archive")
    conflicts : List Refusal -> Bool
    conflicts [] = not (elem target ["qti_history", "qti_archive", s])
    conflicts [r@(MkRefusal (InSource p) (CrossRefused (CrossSchemaOverlap n)))] =
      refusalCode r == "GZ1209" && n.text == target && case target of
        "qti_history" => p == [AtKey "layers", AtIndex 0, AtKey "schema"]
        "qti_archive" => p == [AtKey "layers", AtIndex 1, AtKey "schema"]
        _ => target == s && p == [AtKey "relations", AtIndex 0, AtKey "schema"]
    conflicts _ = False

rosterSource : Json -> Json -> Json
rosterSource f first =
  let live = JObject [("handle", JString "NetPay"), ("kind", JString "live")]
      roster = JObject [("name", JString "WireKind"), ("slots", JArray [first, live])] in
  JObject [ ("derivedPairs", JArray []), ("emptyNext", JArray []), ("format", f)
          , ("layers", JArray []), ("logins", JArray []), ("relations", JArray [])
          , ("renames", JArray []), ("rosters", JArray [roster]) ]

hole : Json
hole = JObject [("kind", JString "hole")]

holeRead : Bool
holeRead = case readSource (rosterSource h14 hole) of
  Right src => case src.rosters of
    [MkV1Roster _ [V1Hole, V1Live n]] => n.text == "NetPay"
    _ => False
  _ => False

-- Either duplicate makes placement ambiguous. Neither half of the former envelope is admissible.
malformed : List Json
malformed =
  let l = layer "History" "qti_history"
      old = JObject [("kind", JString "layer"), ("name", JString "History")] in
  [rosterSource c4 hole, rosterSource h14 (JObject [("handle", JString "old"), ("kind", JString "hole")]),
   rosterSource h14 (JObject [("handle", JString "old"), ("kind", JString "retired")])] ++
  [source [l, layer n s] "qti_history" [] | n <- ["History", "Archive"], s <- ["qti_history", "qti_archive"],
                                           n == "History" || s == "qti_history"] ++
  [source [JString "History"] "qti_history" [], source [l] "qti_history" [("placement", old)]]

-- Explicit emptyNext and derivedPairs round-trip cleanly through readSource.
declarationsRead : Bool
declarationsRead =
  let dp = JObject [ ("nextSchema", JString "qti_item_traits"), ("nextTable", JString "ItemTrait")
                   , ("v1Schema", JString "__grizzle_qti"), ("v1Table", JString "stored_b7lpi43anj") ]
      em = JObject [("layer", JString "qti"), ("relation", JString "MetadataObjective")]
      ls = [layer "History" "qti_history"] in
  case readSource (sourceWith [dp] [em] ls "qti_history" []) of
    Right src =>
      case (src.derivedPairs, src.emptyNext) of
        ([p], [e]) =>
          catalogText p.v1.schema == "__grizzle_qti"
          && catalogText p.v1.name == "stored_b7lpi43anj"
          && catalogText p.next.schema == "qti_item_traits"
          && catalogText p.next.name == "ItemTrait"
          && e.layer.text == "qti"
          && e.relation.text == "MetadataObjective"
        _ => False
    Left _ => False

-- A v1 relation of one key column `id` beside one column Next does not declare (`__pred_id`), of the given generation,
-- held against Next's relation of `id` alone: a generated column is skipped (its data the row's other columns
-- determine), a plain one refuses CrossColumnsDiffer whatever its name. Missing where a name does not read.
undeclared : V1Generation -> Lookup Bool
undeclared gen = case (readCatalogName "t", readCatalogName "s", readCatalogName "id", readCatalogName "__pred_id", textUserName "t") of
  (Found t, Found sc, Found idc, Found pred, Found tu) =>
    let int8 = V1Base (MkName "int8" Refl)
        nr = MkNextRelation (MkQualName (MkSchemaName "s") tu) (MkQualCatalog sc t) (MkNonEmpty (MkStoredColumn idc "int8" idc FillSupplied) [])
                            (MkNonEmpty idc [])
        vr = MkV1Relation [] (InLayer (MkName "L" Refl)) (MkName "T" Refl) (MkQualCatalog sc t)
                          [MkV1Column idc V1Plain int8, MkV1Column pred gen int8] [] in
    Found (either (const False) (const True) (columnsCheck [] nr vr (const Missing)))
  _ => Missing

-- crossingFiles emits: (a) HierarchyMembers `m."start" > 0` in 01-cross.sql (excluding root self-count), (b) empty
-- guards for emptyTargets, heads and foundings in 01-cross.sql, and (c) row-count guard, paired derivedChecks
-- verification and live pg_attribute attgenerated <> 's' check in 02-verify.sql.
emittedSqlChecks : Lookup Bool
emittedSqlChecks =
  withCat "ns" $ \ns =>
  withCat "outline" $ \outT =>
  withCat "v1s" $ \v1s =>
  withCat "v1_outline" $ \v1OutT =>
  withCat "start" $ \stC =>
  withCat "parent" $ \parC =>
  withCat "children" $ \cntC =>
  withCat "empty_rel" $ \empT =>
  withCat "derived_rel" $ \drvT =>
  withCat "v1_derived" $ \v1DrvT =>
  withCat "kh_c" $ \khT =>
  withCat "fd_g" $ \fdT =>
  withUser "Outline" $ \outU =>
  withUser "EmptyRel" $ \empU =>
  withUser "DerivedRel" $ \drvU =>
    let int8 = V1Base (MkName "int8" Refl)
        vSt = MkV1Column stC V1Plain int8
        vPar = MkV1Column parC V1Plain int8
        v1Out = MkV1Relation [] (InLayer (MkName "L" Refl)) (MkName "Outline" Refl) (MkQualCatalog v1s v1OutT) [vSt, vPar] []
        acc = MkAccumulating (MkQualCatalog v1s v1OutT) (Found (MkQualCatalog v1s v1OutT)) [(parC, stC)]
                (HierarchyMembers stC) FoldCount 0 (MkName "int8" Refl)
        carryOut = MkCarry (MkNextRelation (MkQualName (MkSchemaName "ns") outU) (MkQualCatalog ns outT)
                              (MkNonEmpty (MkStoredColumn stC "int8" stC FillSupplied)
                                          [MkStoredColumn parC "int8" parC FillSupplied, MkStoredColumn cntC "int8" cntC FillSupplied])
                              (MkNonEmpty stC []))
                           v1Out (Copied vSt Refl :: Copied vPar Refl :: Accumulated acc Refl :: Nil) []
        empRel = MkNextRelation (MkQualName (MkSchemaName "ns") empU) (MkQualCatalog ns empT)
                   (MkNonEmpty (MkStoredColumn stC "int8" stC FillSupplied) []) (MkNonEmpty stC [])
        drvV1 = MkV1Relation [] InInternals (MkName "DerivedRel" Refl) (MkQualCatalog v1s v1DrvT) [vSt] []
        drvCheck = MkCarry (MkNextRelation (MkQualName (MkSchemaName "ns") drvU) (MkQualCatalog ns drvT)
                              (MkNonEmpty (MkStoredColumn stC "int8" stC FillSupplied) []) (MkNonEmpty stC []))
                           drvV1 (Copied vSt Refl :: Nil) []
        headSeed = MkHeadSeed (MkQualCatalog ns khT) (MkNonEmpty stC []) []
        foundSeed = MkFoundSeed (MkQualCatalog ns fdT) (MkNonEmpty stC []) []
        cr = MkCrossing C4 [carryOut] [empRel] [drvCheck] [] [] [headSeed] [foundSeed] (MkRebuilt [] [] [] []) [] in
    case crossingFiles cr of
      [("01-cross.sql", crossSql), ("02-verify.sql", verifySql)] =>
        Found (isPrefixOf "-- grizzle-crossing-parallel: 1\n" crossSql
               && isPrefixOf "-- grizzle-crossing-parallel: 1\n" verifySql
               && isInfixOf "m.\"start\" > 0" crossSql
               && isInfixOf "\"ns\".\"empty_rel\"" crossSql
               && isInfixOf "\"ns\".\"kh_c\"" crossSql
               && isInfixOf "\"ns\".\"fd_g\"" crossSql
               && isInfixOf "a.attgenerated <> 's'" crossSql
               && isInfixOf "pg_catalog.count(*)::bigint" verifySql
               && isInfixOf "only in Next: ' || (SELECT pg_catalog.count(*)" verifySql
               && isInfixOf "only in v1: ' || (SELECT pg_catalog.count(*)" verifySql
               && not (isInfixOf "|| r::text" verifySql)
               && not (isInfixOf "pg_catalog.string_agg(r::text" verifySql)
               && isInfixOf "pg_catalog.bit_xor(pg_catalog.hashtextextended(r, 0))" verifySql
               && isInfixOf "pg_catalog.sum(pg_catalog.hashtextextended(r, 0))" verifySql
               && isInfixOf "pg_catalog.sum(pg_catalog.hashtextextended(r, 1))" verifySql
               && isInfixOf "ROW(\"start\"::int8, \"parent\"::int8, \"children\"::int8)::text AS r" verifySql
               && not (isInfixOf "FULL JOIN" verifySql)
               && isInfixOf "\"ns\".\"derived_rel\"" verifySql
               && isInfixOf "\"v1s\".\"v1_derived\"" verifySql
               && isInfixOf "a.attgenerated <> 's'" verifySql
               && isInfixOf "\"ns\".\"empty_rel\"" verifySql)
      _ => Found False
  where
    withCat : String -> (CatalogName -> Lookup a) -> Lookup a
    withCat s f = case readCatalogName s of
      Found x => f x
      Missing => Missing

    withUser : String -> (UserName -> Lookup a) -> Lookup a
    withUser s f = case textUserName s of
      Found x => f x
      Missing => Missing

-- F18a: CodeRecode emits bare `v::int2` ONLY when zero V1Retired entries exist and every live handle agrees;
-- a retired slot forces an explicit CASE mapping retired codes to NULL, and an all-retired roster yields NULL::int2.
recodeChecks : Lookup Bool
recodeChecks = case (readCatalogName "kind", textUserName "Status") of
  (Found col, Found u) =>
    let vCol = MkV1Column col V1Plain (V1Base (MkName "int2" Refl))
        liveOnly = MkV1Roster (MkName "Status" Refl) [V1Live (MkName "a" Refl), V1Live (MkName "b" Refl)]
        withRetiredTail = MkV1Roster (MkName "Status" Refl)
                            [V1Live (MkName "a" Refl), V1Live (MkName "b" Refl), V1Retired (MkName "old" Refl)]
        withGap = MkV1Roster (MkName "Status" Refl) [V1Hole, V1Live (MkName "b" Refl)]
        onlyGap = MkV1Roster (MkName "Status" Refl) [V1Hole]
        allRetired = MkV1Roster (MkName "Status" Refl) [V1Retired (MkName "old" Refl)]
        nextSame = MkEnumCodes (MkQualName (MkSchemaName "S") u) Ordered [Live "a", Live "b", Live "brand_new"]
        nextShifted = MkEnumCodes (MkQualName (MkSchemaName "S") u) Ordered [Live "b", Live "a"] in
    Found $ case (recodes (MkName "Status" Refl) liveOnly nextSame,
                  recodes (MkName "Status" Refl) withRetiredTail nextSame) of
      (Right CodeIdentity, Right rMap@(CodeMap _)) =>
        case (recodes (MkName "Status" Refl) liveOnly nextShifted,
              recodes (MkName "Status" Refl) allRetired nextSame) of
          (Right sMap@(CodeMap _), Right CodeNone) =>
            recodeExpr vCol CodeIdentity == "\"kind\"::int2"
            && recodeExpr vCol rMap == "(CASE \"kind\"::int2 WHEN 0 THEN 0 WHEN 1 THEN 1 END)::int2"
            && recodeExpr vCol sMap == "(CASE \"kind\"::int2 WHEN 0 THEN 1 WHEN 1 THEN 0 END)::int2"
            && recodeExpr vCol CodeNone == "NULL::int2"
            && (case (recodes (MkName "Status" Refl) withGap nextSame,
                      recodes (MkName "Status" Refl) onlyGap nextSame) of
                  (Right gMap@(CodeMap _), Right CodeNone) =>
                    recodeExpr vCol gMap == "(CASE \"kind\"::int2 WHEN 1 THEN 1 END)::int2"
                  _ => False)
          _ => False
      _ => False
  _ => Missing

-- F6a + F6b + F18b + F27 + F32: crossingFiles emits:
-- - early loginsEnded in 01-cross.sql (including pg_prepared_xacts, pg_stat_activity, and REVOKE EXECUTE ON FUNCTION)
--   BEFORE INSERT INTO, and retained in 02-verify.sql;
-- - ANALYZE for carried base tables, seeded clock heads/foundings, and filled tables (with secondary index drop/rebuild);
-- - foundingHeld in 02-verify.sql for populated FoundSeed members;
-- - DerivedSide LawCheck in 02-verify.sql (never dropped).
emittedSwatChecks : Lookup Bool
emittedSwatChecks =
  withCat "ns" $ \ns =>
  withCat "tbl" $ \tbl =>
  withCat "v1s" $ \v1s =>
  withCat "v1_tbl" $ \v1Tbl =>
  withCat "id" $ \idC =>
  withCat "fd_u" $ \fdT =>
  withCat "drv" $ \drvT =>
  withCat "ix_drv" $ \ixDrv =>
  withCat "pk" $ \pkC =>
  withUser "Tbl" $ \tblU =>
    let int8 = V1Base (MkName "int8" Refl)
        vId = MkV1Column idC V1Plain int8
        v1Rel = MkV1Relation [] (InLayer (MkName "L" Refl)) (MkName "Tbl" Refl) (MkQualCatalog v1s v1Tbl) [vId] []
        carry = MkCarry (MkNextRelation (MkQualName (MkSchemaName "ns") tblU) (MkQualCatalog ns tbl)
                          (MkNonEmpty (MkStoredColumn idC "int8" idC FillSupplied) []) (MkNonEmpty idC []))
                        v1Rel (Copied vId Refl :: Nil) []
        foundSeed = MkFoundSeed (MkQualCatalog ns fdT) (MkNonEmpty idC []) [(MkQualCatalog ns tbl, MkNonEmpty idC [])]
        drvObj = MkStoredObject (TypeRelKey (MkQualCatalog ns drvT)) KTable []
                   (MkNonEmpty "CREATE TABLE \"ns\".\"drv\" (\"id\" int8)" [])
                   "DROP TABLE \"ns\".\"drv\""
                   (TableParts Logged (MkNonEmpty (MkStoredColumn idC "int8" idC FillSupplied) []) (MkStoredPart pkC "PRIMARY KEY (\"id\")") []
                               (TableFilled "INSERT INTO \"ns\".\"drv\" SELECT \"id\" FROM \"ns\".\"tbl\""))
                   (OwnObject StandaloneTable) AuthorNamed Refl
        drvIxObj = MkStoredObject (IndexKey (MkQualCatalog ns ixDrv)) KIndex [TypeRelKey (MkQualCatalog ns drvT)]
                     (MkNonEmpty "CREATE INDEX \"ix_drv\" ON \"ns\".\"drv\" (\"id\")" [])
                     "DROP INDEX \"ns\".\"ix_drv\""
                     (NoParts PartlessIndex)
                     (OwnedBy AttachedIndex (TypeRelKey (MkQualCatalog ns drvT)))
                     AuthorNamed Refl
        loginPair = MkRename [] (MkName "v1_writer" Refl) (MkName "l__root__writer" Refl)
        nsIdent = spell (UserSchema (identLit (userNameLit "ns")))
        tblQ = MkQualIdent nsIdent (spell (UserRelation (identLit (userNameLit "Tbl"))))
        drvQ = MkQualIdent nsIdent (spell (UserRelation (identLit (userNameLit "Drv"))))
        lawName = spell (UserColumn (identLit (userNameLit "drv_held")))
        derivedLaw = MkLawCheck lawName (DerivedSide drvQ [tblQ]) (PhysicalSide tblQ)
                       (kw KSelect <~> kw KFalse) (kw KSelect <~> kw KFalse) Missing (VacuousTable tblQ)
        cr = MkCrossing C4 [carry] [] [] [] [loginPair] [] [foundSeed]
               (MkRebuilt [] [] [] [[MkFilledTable drvObj [drvIxObj]]]) [derivedLaw] in
    case crossingFiles cr of
      [("01-cross.sql", crossSql), ("02-verify.sql", verifySql)] =>
        Found (isInfixOf "pg_catalog.pg_prepared_xacts" crossSql
               && isInfixOf "pg_catalog.pg_stat_activity" crossSql
               && isInfixOf "REVOKE EXECUTE ON FUNCTION %I.%I(%s) FROM %I;" crossSql
               && isInfixOf "REVOKE EXECUTE ON FUNCTION %I.%I(%s) FROM PUBLIC;" crossSql
               && isInfixOf "ANALYZE \"ns\".\"tbl\";" crossSql
               && isInfixOf "ANALYZE \"ns\".\"fd_u\";" crossSql
               && isInfixOf "-- grizzle-phase: refill-drop 0" crossSql
               && isInfixOf "DROP INDEX \"ns\".\"ix_drv\";" crossSql
               && isInfixOf "-- grizzle-phase: refill-copy 0" crossSql
               && isInfixOf "-- grizzle-phase: refill-indexes 0" crossSql
               && isInfixOf "CREATE INDEX \"ix_drv\" ON \"ns\".\"drv\" (\"id\");" crossSql
               && isInfixOf "-- grizzle-phase: refill-analyze 0" crossSql
               && isInfixOf "ANALYZE \"ns\".\"drv\";" crossSql
               && isInfixOf "the founding table \"ns\".\"fd_u\" does not hold exactly the carried write-once keys" verifySql
               && isInfixOf "OR EXISTS (SELECT FROM \"ns\".\"fd_u\" WHERE \"__xact\" IS NULL OR \"__xact\" > pg_catalog.pg_current_xact_id())" verifySql
               && not (isInfixOf "__xact\" = pg_catalog.pg_current_xact_id()" verifySql)
               && isInfixOf "drv_held" verifySql
               && isInfixOf "ALTER TABLE \"ns\".\"tbl\" SET (autovacuum_enabled = false);" crossSql
               && isInfixOf "ALTER TABLE \"ns\".\"drv\" SET (autovacuum_enabled = false);" crossSql
               && isInfixOf "ALTER TABLE \"ns\".\"tbl\" RESET (autovacuum_enabled);" verifySql
               && isInfixOf "ALTER TABLE \"ns\".\"drv\" RESET (autovacuum_enabled);" verifySql
               && isInfixOf "-- grizzle-phase: verify" verifySql
               && isInfixOf "-- grizzle-phase: finalize" verifySql
               && isInfixOf "pg_catalog.pg_prepared_xacts" verifySql)
      _ => Found False
  where
    withCat : String -> (CatalogName -> Lookup a) -> Lookup a
    withCat s f = case readCatalogName s of
      Found x => f x
      Missing => Missing
    withUser : String -> (UserName -> Lookup a) -> Lookup a
    withUser s f = case textUserName s of
      Found x => f x
      Missing => Missing

-- Check that substrings appear in strict left-to-right order in `hay`.
orderedIn : List String -> String -> Bool
orderedIn needles hay = go needles (unpack hay)
  where
    prefixOf : List Char -> List Char -> Lookup (List Char)
    prefixOf [] ys = Found ys
    prefixOf _ [] = Missing
    prefixOf (x :: xs) (y :: ys) = if x == y then prefixOf xs ys else Missing
    after : List Char -> List Char -> Lookup (List Char)
    after _ [] = Missing
    after pat cs@(_ :: rest) = case prefixOf pat cs of
      Found tail => Found tail
      Missing => after pat rest
    go : List String -> List Char -> Bool
    go [] _ = True
    go (n :: ns) cs = case after (unpack n) cs of
      Found rest => go ns rest
      Missing => False

-- Parallel bare-heap crossing checks:
-- - prepare disables autovacuum and drops FKs, secondary indexes, UNIQUEs, and PKs after fail-fast guards/logins/attrCheck
--   while leaving table CHECK/RefinementConstraints intact for parallel evaluation during copy;
-- - indexes creates UNIQUE INDEX for plain PK/UNIQUE (skipping temporal WITHOUT OVERLAPS) plus secondary indexes;
-- - attach-keys attaches plain PK/UNIQUE via USING INDEX and temporal PK/UNIQUE directly;
-- - attach-not-valid emits FKs NOT VALID; validate validates each FK via ConstraintKey;
-- - finalize resets autovacuum_enabled before commit;
-- - fillWaves partitions a diamond DAG into level-by-level waves (omitting empty wave phases) and refuses cycles.
parallelBareHeapChecks : Lookup Bool
parallelBareHeapChecks =
  withCat "ns" $ \ns =>
  withCat "tbl" $ \tbl =>
  withCat "span" $ \spanT =>
  withCat "v1s" $ \v1s =>
  withCat "v1_tbl" $ \v1Tbl =>
  withCat "v1_span" $ \v1Span =>
  withCat "id" $ \idC =>
  withCat "code" $ \codeC =>
  withCat "during" $ \durC =>
  withCat "pk_tbl" $ \pkTbl =>
  withCat "uq_tbl" $ \uqTbl =>
  withCat "ck_pos" $ \ckPos =>
  withCat "rf_id" $ \rfId =>
  withCat "pk_span" $ \pkSpan =>
  withCat "uq_span" $ \uqSpan =>
  withCat "ix_tbl" $ \ixTbl =>
  withCat "fk_ref" $ \fkRef =>
  withCat "w0a" $ \w0a =>
  withCat "w0b" $ \w0b =>
  withCat "w1c" $ \w1c =>
  withCat "w2d" $ \w2d =>
  withCat "ix_w0a" $ \ixW0a =>
  withCat "pk_w" $ \pkW =>
  withUser "Tbl" $ \tblU =>
  withUser "Span" $ \spanU =>
    let int8 = V1Base (MkName "int8" Refl)
        vId = MkV1Column idC V1Plain int8
        vCode = MkV1Column codeC V1Plain int8
        vDur = MkV1Column durC V1Plain (V1Base (MkName "tstzrange" Refl))
        carryTbl = MkCarry
          (MkNextRelation (MkQualName (MkSchemaName "ns") tblU) (MkQualCatalog ns tbl)
            (MkNonEmpty (MkStoredColumn idC "int8" idC FillSupplied) [MkStoredColumn codeC "int8" codeC FillSupplied])
            (MkNonEmpty idC []))
          (MkV1Relation [] (InLayer (MkName "L" Refl)) (MkName "Tbl" Refl) (MkQualCatalog v1s v1Tbl) [vId, vCode] [])
          (Copied vId Refl :: Copied vCode Refl :: Nil) []
        carrySpan = MkCarry
          (MkNextRelation (MkQualName (MkSchemaName "ns") spanU) (MkQualCatalog ns spanT)
            (MkNonEmpty (MkStoredColumn idC "int8" idC FillSupplied) [MkStoredColumn durC "tstzrange" durC FillSupplied])
            (MkNonEmpty idC [durC]))
          (MkV1Relation [] (InLayer (MkName "L" Refl)) (MkName "Span" Refl) (MkQualCatalog v1s v1Span) [vId, vDur] [])
          (Copied vId Refl :: Copied vDur Refl :: Nil) []
        tcTbl = MkTableConstraints (MkQualCatalog ns tbl)
          (MkStoredPart pkTbl "CONSTRAINT \"pk_tbl\" PRIMARY KEY (\"id\")")
          [ MkStoredConstraint UniqueConstraint (MkStoredPart uqTbl "CONSTRAINT \"uq_tbl\" UNIQUE (\"code\")")
          , MkStoredConstraint CheckConstraint (MkStoredPart ckPos "CONSTRAINT \"ck_pos\" CHECK (\"id\" > 0)")
          , MkStoredConstraint (RefinementConstraint idC) (MkStoredPart rfId "CONSTRAINT \"rf_id\" CHECK (\"id\" < 100)") ]
        tcSpan = MkTableConstraints (MkQualCatalog ns spanT)
          (MkStoredPart pkSpan "CONSTRAINT \"pk_span\" PRIMARY KEY (\"id\", \"during\" WITHOUT OVERLAPS)")
          [ MkStoredConstraint UniqueConstraint (MkStoredPart uqSpan "CONSTRAINT \"uq_span\" UNIQUE (\"id\", \"during\" WITHOUT OVERLAPS)") ]
        ixObj = MkStoredObject (IndexKey (MkQualCatalog ns ixTbl)) KIndex [TypeRelKey (MkQualCatalog ns tbl)]
          (MkNonEmpty "CREATE INDEX \"ix_tbl\" ON \"ns\".\"tbl\" USING btree (\"code\")" [])
          "DROP INDEX \"ns\".\"ix_tbl\""
          (NoParts PartlessIndex)
          (OwnedBy AttachedIndex (TypeRelKey (MkQualCatalog ns tbl)))
          AuthorNamed Refl
        fkObj = MkStoredObject (ConstraintKey (MkQualCatalog ns tbl) fkRef) KForeignKey
          [TypeRelKey (MkQualCatalog ns tbl), TypeRelKey (MkQualCatalog ns spanT)]
          (MkNonEmpty "ALTER TABLE \"ns\".\"tbl\" ADD CONSTRAINT \"fk_ref\" FOREIGN KEY (\"id\") REFERENCES \"ns\".\"span\" (\"id\")" [])
          "ALTER TABLE \"ns\".\"tbl\" DROP CONSTRAINT \"fk_ref\""
          (ForeignKeyParts (MkNonEmpty (idC, idC) []))
          (OwnedBy AttachedForeignKey (TypeRelKey (MkQualCatalog ns tbl)))
          AuthorNamed Refl
        mkFill : CatalogName -> List ObjKey -> StoredObject
        mkFill n deps = MkStoredObject (TypeRelKey (MkQualCatalog ns n)) KTable deps
          (MkNonEmpty ("CREATE TABLE \"ns\"." ++ "\"" ++ catalogText n ++ "\" (\"id\" int8)") [])
          ("DROP TABLE \"ns\"." ++ "\"" ++ catalogText n ++ "\"")
          (TableParts Logged (MkNonEmpty (MkStoredColumn idC "int8" idC FillSupplied) [])
                      (MkStoredPart pkW "CONSTRAINT \"pk_w\" PRIMARY KEY (\"id\")") []
                      (TableFilled ("INSERT INTO \"ns\".\"" ++ catalogText n ++ "\" SELECT \"id\" FROM \"ns\".\"tbl\"")))
          (OwnObject StandaloneTable) AuthorNamed Refl
        ftA = MkFilledTable (mkFill w0a [])
                [MkStoredObject (IndexKey (MkQualCatalog ns ixW0a)) KIndex [TypeRelKey (MkQualCatalog ns w0a)]
                  (MkNonEmpty "CREATE INDEX \"ix_w0a\" ON \"ns\".\"w0a\" (\"id\")" [])
                  "DROP INDEX \"ns\".\"ix_w0a\""
                  (NoParts PartlessIndex)
                  (OwnedBy AttachedIndex (TypeRelKey (MkQualCatalog ns w0a)))
                  AuthorNamed Refl]
        ftB = MkFilledTable (mkFill w0b []) []
        ftC = MkFilledTable (mkFill w1c [TypeRelKey (MkQualCatalog ns w0a), TypeRelKey (MkQualCatalog ns w0b)]) []
        ftD = MkFilledTable (mkFill w2d [TypeRelKey (MkQualCatalog ns w1c)]) []
        cycA = MkFilledTable (mkFill w0a [TypeRelKey (MkQualCatalog ns w0b)]) []
        cycB = MkFilledTable (mkFill w0b [TypeRelKey (MkQualCatalog ns w0a)]) []
        wavesRes = fillWaves [ftD, ftC, ftB, ftA]
        cycleRes = fillWaves [cycA, cycB]
        emptyRes = fillWaves [] in
    Found $ case (wavesRes, cycleRes, emptyRes) of
      (Right waves@[w0, w1, w2], Left [MkRefusal (InSnapshot [AtKey "objects"]) (SnapshotUnreadable _)], Right []) =>
        let waveKeys = \ws => map (\ft => ft.table.key) ws
            dagOk = waveKeys w0 == [TypeRelKey (MkQualCatalog ns w0a), TypeRelKey (MkQualCatalog ns w0b)]
                    && waveKeys w1 == [TypeRelKey (MkQualCatalog ns w1c)]
                    && waveKeys w2 == [TypeRelKey (MkQualCatalog ns w2d)]
            cr = MkCrossing C4 [carryTbl, carrySpan] [] [] [] [] [] []
                   (MkRebuilt [tcTbl, tcSpan] [ixObj] [fkObj] waves) [] in
        case crossingFiles cr of
          [("01-cross.sql", crossSql), ("02-verify.sql", verifySql)] =>
            dagOk
            && orderedIn
                 [ "-- grizzle-crossing-parallel: 1"
                 , "-- grizzle-phase: prepare"
                 , "a.attgenerated <> 's'"
                 , "ALTER TABLE \"ns\".\"tbl\" SET (autovacuum_enabled = false);"
                 , "ALTER TABLE \"ns\".\"span\" SET (autovacuum_enabled = false);"
                 , "ALTER TABLE \"ns\".\"w0a\" SET (autovacuum_enabled = false);"
                 , "ALTER TABLE \"ns\".\"tbl\" DROP CONSTRAINT \"fk_ref\";"
                 , "DROP INDEX \"ns\".\"ix_tbl\";"
                 , "ALTER TABLE \"ns\".\"tbl\" DROP CONSTRAINT \"uq_tbl\";"
                 , "ALTER TABLE \"ns\".\"tbl\" DROP CONSTRAINT \"pk_tbl\";"
                 , "ALTER TABLE \"ns\".\"span\" DROP CONSTRAINT \"uq_span\";"
                 , "ALTER TABLE \"ns\".\"span\" DROP CONSTRAINT \"pk_span\";"
                 , "-- grizzle-phase: copy"
                 , "INSERT INTO \"ns\".\"tbl\" (\"id\", \"code\") SELECT \"id\"::int8, \"code\"::int8 FROM \"v1s\".\"v1_tbl\";"
                 , "-- grizzle-phase: indexes"
                 , "CREATE UNIQUE INDEX \"pk_tbl\" ON \"ns\".\"tbl\" (\"id\");"
                 , "CREATE UNIQUE INDEX \"uq_tbl\" ON \"ns\".\"tbl\" (\"code\");"
                 , "CREATE INDEX \"ix_tbl\" ON \"ns\".\"tbl\" USING btree (\"code\");"
                 , "-- grizzle-phase: attach-keys"
                 , "ALTER TABLE \"ns\".\"tbl\" ADD CONSTRAINT \"pk_tbl\" PRIMARY KEY USING INDEX \"pk_tbl\";"
                 , "ALTER TABLE \"ns\".\"span\" ADD CONSTRAINT \"pk_span\" PRIMARY KEY (\"id\", \"during\" WITHOUT OVERLAPS);"
                 , "ALTER TABLE \"ns\".\"tbl\" ADD CONSTRAINT \"uq_tbl\" UNIQUE USING INDEX \"uq_tbl\";"
                 , "ALTER TABLE \"ns\".\"span\" ADD CONSTRAINT \"uq_span\" UNIQUE (\"id\", \"during\" WITHOUT OVERLAPS);"
                 , "-- grizzle-phase: analyze"
                 , "ANALYZE \"ns\".\"tbl\";"
                 , "-- grizzle-phase: attach-not-valid"
                 , "ALTER TABLE \"ns\".\"tbl\" ADD CONSTRAINT \"fk_ref\" FOREIGN KEY (\"id\") REFERENCES \"ns\".\"span\" (\"id\") NOT VALID;"
                 , "-- grizzle-phase: validate"
                 , "ALTER TABLE \"ns\".\"tbl\" VALIDATE CONSTRAINT \"fk_ref\";"
                 , "-- grizzle-phase: refill-drop 0"
                 , "DROP INDEX \"ns\".\"ix_w0a\";"
                 , "-- grizzle-phase: refill-copy 0"
                 , "INSERT INTO \"ns\".\"w0a\""
                 , "INSERT INTO \"ns\".\"w0b\""
                 , "-- grizzle-phase: refill-indexes 0"
                 , "CREATE INDEX \"ix_w0a\" ON \"ns\".\"w0a\" (\"id\");"
                 , "-- grizzle-phase: refill-analyze 0"
                 , "ANALYZE \"ns\".\"w0a\";"
                 , "ANALYZE \"ns\".\"w0b\";"
                 , "-- grizzle-phase: refill-copy 1"
                 , "INSERT INTO \"ns\".\"w1c\""
                 , "-- grizzle-phase: refill-analyze 1"
                 , "ANALYZE \"ns\".\"w1c\";"
                 , "-- grizzle-phase: refill-copy 2"
                 , "INSERT INTO \"ns\".\"w2d\""
                 , "-- grizzle-phase: refill-analyze 2"
                 , "ANALYZE \"ns\".\"w2d\";"
                 ] crossSql
            && not (isInfixOf "DROP CONSTRAINT \"ck_pos\"" crossSql)
            && not (isInfixOf "DROP CONSTRAINT \"rf_id\"" crossSql)
            && not (isInfixOf "VALIDATE CONSTRAINT \"ck_pos\"" crossSql)
            && not (isInfixOf "VALIDATE CONSTRAINT \"rf_id\"" crossSql)
            && not (isInfixOf "CREATE UNIQUE INDEX \"pk_span\"" crossSql)
            && not (isInfixOf "CREATE UNIQUE INDEX \"uq_span\"" crossSql)
            && not (isInfixOf "-- grizzle-phase: refill-drop 1" crossSql)
            && not (isInfixOf "-- grizzle-phase: refill-indexes 1" crossSql)
            && orderedIn
                 [ "-- grizzle-crossing-parallel: 1"
                 , "-- grizzle-phase: verify"
                 , "DO $grizzle$ DECLARE differs text; BEGIN"
                 , "pg_catalog.bit_xor(pg_catalog.hashtextextended(r, 0))"
                 , "pg_catalog.sum(pg_catalog.hashtextextended(r, 0))"
                 , "pg_catalog.sum(pg_catalog.hashtextextended(r, 1))"
                 , "END $grizzle$;"
                 , "DO $grizzle$ DECLARE differs text; BEGIN"
                 , "\"ns\".\"span\""
                 , "END $grizzle$;"
                 , "-- grizzle-phase: finalize"
                 , "ALTER TABLE \"ns\".\"tbl\" RESET (autovacuum_enabled);"
                 , "ALTER TABLE \"ns\".\"span\" RESET (autovacuum_enabled);"
                 , "ALTER TABLE \"ns\".\"w0a\" RESET (autovacuum_enabled);"
                 ] verifySql
          _ => False
      _ => False
  where
    withCat : String -> (CatalogName -> Lookup a) -> Lookup a
    withCat s f = case readCatalogName s of
      Found x => f x
      Missing => Missing
    withUser : String -> (UserName -> Lookup a) -> Lookup a
    withUser s f = case textUserName s of
      Found x => f x
      Missing => Missing

main : IO ()
main = do
  let badSpell = filter (\(n, want) => v1Spelled n /= want) spellings
      badDecl = filter (\(f, want) => isDeclared (readFormat f) /= want) declared
      pairs = [(s, t) | s <- ["qti_history", "qti_archive", "__grizzle_qti"],
                        t <- ["History", "Archive", "qti_history", "qti_archive", "__grizzle_qti", "fresh"]]
      badPairs = filter (not . uncurry namespaces) pairs
      accepted = filter (either (const False) (const True) . readSource) malformed
      generation = (undeclared V1Generated, undeclared V1Plain)
      emitted = emittedSqlChecks
      recoded = recodeChecks
      swat = emittedSwatChecks
      parallel = parallelBareHeapChecks
      listsOk = null badSpell && null badDecl && null badPairs && null accepted
      checksOk = holeRead && declarationsRead && generation == (Found True, Found False) && emitted == Found True
                 && recoded == Found True && swat == Found True && parallel == Found True
  if listsOk && checksOk
    then
      putStrLn ("crossing: " ++ show (length spellings) ++ " spellings, " ++ show (length declared) ++ " formats, "
                ++ show (length pairs) ++ " namespaces, " ++ show (length malformed) ++ " malformed sources, "
                ++ "derivedPairs/emptyNext read, undeclared generated column skipped & plain refused, "
                ++ "hierarchy/empty-dest/derived-verify/attgenerated/recode/S1-SWAT/parallel-bare-heap SQL checked")
    else do
      traverse_ (\(n, want) => putStrLn ("v1Spelled " ++ n ++ " = " ++ v1Spelled n ++ ", not " ++ want)) badSpell
      traverse_ (\(f, _) => putStrLn ("readFormat " ++ printJson f ++ " decided wrong")) badDecl
      traverse_ (\p => putStrLn ("incorrect placement or conflict for " ++ show p)) badPairs
      traverse_ (\s => putStrLn ("read malformed source " ++ printJson s)) accepted
      if not holeRead then putStrLn "H14 hole lost its position" else pure ()
      if not declarationsRead then putStrLn "derivedPairs/emptyNext declaration parsing failed" else pure ()
      putStrLn ("undeclared v1 columns (generated carried past, plain refused): " ++ showLookup (fst generation) ++ " " ++ showLookup (snd generation))
      putStrLn ("emitted crossing SQL checks: " ++ showLookup emitted)
      putStrLn ("recode checks (F18a): " ++ showLookup recoded)
      putStrLn ("SWAT S1 emitted checks (F6a/F6b/F18b/F27/F32): " ++ showLookup swat)
      putStrLn ("parallel bare-heap / NOT VALID / fillWaves / 192-bit hash verify checks: " ++ showLookup parallel)
      exitFailure
  where
    showLookup : Lookup Bool -> String
    showLookup (Found b) = "Found " ++ show b
    showLookup Missing = "Missing"
