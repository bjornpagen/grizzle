module MigrateAdoptTest

-- Migrate.Adopt on the shapes C3-INVENTORY found in the databases the cutover adopts (~/.cache/qti-service/cutover3,
-- read-only): the qti installation adopted in place with v1's objects recorded as its predecessors beside Next's own
-- (the 14 Dec ruling: v1's ledger relocated into __grizzle_qti), metis and analytics fresh in the same database. Each
-- refusal case is one inventory shape: schema names two owners claim (11 in the inventory), v1's ledger tables no
-- record names, a live login's role holding replication with its publication, the 494 views of whole-views schemas no
-- snapshot lists, a root half present, a record at another baseline, a root bound twice.

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Encoding.Sha256
import Grizzle.Ddl.Key
import Grizzle.Migrate.Adopt

%default total

digestOf : String -> Digest
digestOf s = sha256 (bytesFromUtf8 s)

schema : String -> ObjKey
schema s = MkObjKey KeySchema [s]

rel : String -> String -> ObjKey
rel s n = MkObjKey KeyTypeRel [s, n]

role : String -> ObjKey
role r = MkObjKey KeyRole [r]

publication : String -> ObjKey
publication p = MkObjKey KeyPublication [p]

qtiBound : Digest
qtiBound = digestOf "qti 2_f crossed"

||| Next's qti objects (a sample of each kind), its private schema, and v1's objects the crossing recorded.
qtiNext : List ObjKey
qtiNext =
  [ schema "__grizzle_qti", rel "__grizzle_qti" "installation", rel "__grizzle_qti" "migration_history"
  , schema "qti_qti", rel "qti_qti" "Item", schema "qti_timeback_lists", rel "qti_timeback_lists" "List"
  , role "qti_timeback_lists__timeback_reader_app" ]

qtiPredecessors : List ObjKey
qtiPredecessors =
  [ rel "__grizzle_qti" "__ledger", rel "__grizzle_qti" "__ledger_files", rel "__grizzle_qti" "__ledger_head"
  , rel "__grizzle_qti" "__ledger_run", schema "qti", rel "qti" "Item", schema "timeback_lists" ]

metisNext : List ObjKey
metisNext = [schema "__grizzle_metis", rel "__grizzle_metis" "installation", schema "metis_qti", rel "metis_qti" "Item"]

analyticsNext : List ObjKey
analyticsNext = [schema "__grizzle_analytics", rel "__grizzle_analytics" "installation", schema "analytics_warehouse"]

platform : List ObjKey
platform = [schema "public", role "rds_replication", role "rds_superuser"]

qti : RootRecord -> RootClaim
qti r = MkRootClaim "qti" qtiBound qtiNext [] [] r

metis : RootClaim
metis = MkRootClaim "metis" (digestOf "metis fresh") metisNext [] [] NoRecord

analytics : RootClaim
analytics = MkRootClaim "analytics" (digestOf "analytics fresh") analyticsNext [] [] NoRecord

adopted : RootClaim
adopted = qti (Recorded qtiBound qtiPredecessors)

||| The database after the crossing: qti's Next objects and v1's recorded ones, the platform's, nothing of metis or
||| analytics yet.
crossed : List ObjKey
crossed = qtiNext ++ qtiPredecessors ++ platform

codes : List RootClaim -> Observed -> List String
codes cs obs = map adoptCode (adoptionRefusals cs platform obs)

passes : List RootClaim -> Observed -> Bool
passes cs obs = case decideAdoption cs platform obs of
  AdoptPasses _ => True
  AdoptRefused _ => False

wholeViews : List ObjKey
wholeViews = map (\i => rel "__qti_zik7jovgsm" ("v" ++ show i)) (rangeFromTo 1 494)

export
adoptCases : List (String, Bool)
adoptCases =
  [ ( "qti adopted in place with v1's recorded objects beside Next's, metis and analytics fresh, passes"
    , passes [adopted, metis, analytics] (MkObserved crossed [] []) )
  , ( "a schema name both metis and qti's predecessors claim is an ambiguous root (GX001)"
    , codes [qti (Recorded qtiBound (schema "qti_traits" :: qtiPredecessors)), { objects $= (schema "qti_traits" ::) } metis, analytics]
        (MkObserved (schema "qti_traits" :: crossed) [] [])
      == ["GX001", "GX003"] )
  , ( "a root bound twice is an ambiguous root (GX001)"
    , codes [adopted, metis, { root := "metis" } analytics] (MkObserved crossed [] []) == ["GX001"] )
  , ( "v1's ledger tables no record names are unaccounted (GX002)"
    , codes [qti (Recorded qtiBound []), metis, analytics] (MkObserved crossed [] [])
      == replicate (length qtiPredecessors) "GX002" )
  , ( "the 494 views of a whole-views schema no snapshot lists are each unaccounted (GX002)"
    , codes [adopted, metis, analytics] (MkObserved (crossed ++ schema "__qti_zik7jovgsm" :: wholeViews) [] [])
      == replicate 495 "GX002" )
  , ( "metis's objects present with no record is half present (GX003)"
    , codes [adopted, metis, analytics] (MkObserved (schema "metis_qti" :: crossed) [] []) == ["GX003"] )
  , ( "qti recorded with one of its objects missing is half present (GX003)"
    , codes [adopted, metis, analytics] (MkObserved (filter (/= rel "qti_qti" "Item") crossed) [] []) == ["GX003"] )
  , ( "qti recorded at another baseline refuses (GX004)"
    , codes [qti (Recorded (digestOf "qti 1_init") qtiPredecessors), metis, analytics] (MkObserved crossed [] []) == ["GX004"] )
  , ( "a live login's role holding replication with its publication, no root declaring them, refuses (GX002, GX005)"
    , codes [adopted, metis, analytics]
        (MkObserved (role "__live_lxch3umxkh" :: publication "__live_lxch3umxkh" :: crossed) [role "__live_lxch3umxkh"] [])
      == ["GX002", "GX002", "GX005"] )
  , ( "a record that could not be read refuses, never read as no record (GX006)"
    , codes [qti (Unreadable "42501 permission denied for table installation"), metis, analytics] (MkObserved crossed [] [])
      == replicate (length qtiPredecessors) "GX002" ++ ["GX006"] )
  , ( "a replication slot no root declares refuses (GX005)"
    , codes [adopted, metis, analytics] (MkObserved crossed [] ["metis_live"]) == ["GX005"] )
  , ( "the slot and replicating role a root's live login declares pass"
    , passes [{ replicators := [role "metis__live"], slots := ["metis_live"] } metis, adopted, analytics]
        (MkObserved crossed [role "metis__live"] ["metis_live"]) )
  ]
