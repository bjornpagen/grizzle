||| A lock plan as the snapshot holds it (canonical JSON; embedded by Ddl.Snapshot as `locks`): every program's
||| held locks and lock point. Read back without proof terms: `Grizzle.Analysis.Robust.checkAcross` decides it.
module Grizzle.Analysis.LockPlanJson

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.SummaryGraph
import Grizzle.Analysis.Robust
import Grizzle.Json

%default total

-- ===========================================================================================================
-- Held locks
-- ===========================================================================================================

targetJson : LockTarget -> Json
targetJson (GroupAt g k) = tagged "group" [("group", groupIdJson g), ("key", keyJson k)]
targetJson (RelationLock r) = tagged "relation" [("relation", relJsonOf r)]

readTarget : Json -> Lookup LockTarget
readTarget j = readThen (kindOf j) pick
  where
    pick : String -> Lookup LockTarget
    pick "group" = readThen (field "group" readGroupId j) (\g => mapLookup (GroupAt g) (field "key" readKey j))
    pick "relation" = mapLookup RelationLock (field "relation" readRelOf j)
    pick _ = Missing

modeJson : LockMode -> Json
modeJson SharedLock = JString "shared"
modeJson ExclusiveLock = JString "exclusive"

readMode : Json -> Lookup LockMode
readMode (JString "shared") = Found SharedLock
readMode (JString "exclusive") = Found ExclusiveLock
readMode _ = Missing

heldJson : Held -> Json
heldJson x = JObject [("mode", modeJson x.heldMode), ("target", targetJson x.target)]

readHeld : Json -> Lookup Held
readHeld j = readThen (field "target" readTarget j) (\t => mapLookup (MkHeld t) (field "mode" readMode j))

||| The locks of every program (by its index in the snapshot's catalogue), as the snapshot holds them.
export
holdingsJson : Holdings -> Json
holdingsJson h =
  JArray (map (\(p, xs) => JObject [("locks", JArray (map heldJson xs)), ("program", natJson p)]) (mapToList h.held))

export
holdingsFromJson : Json -> Lookup Holdings
holdingsFromJson j = mapLookup (MkHoldings . foldl (\m, (p, xs) => insertMap p xs m) emptyMap) (readEach entry j)
  where
    entry : Json -> Lookup (Nat, List Held)
    entry e = readThen (field "program" readNat e) (\p => mapLookup (\xs => (p, xs)) (field "locks" (readEach readHeld) e))

-- ===========================================================================================================
-- The plan
-- ===========================================================================================================

||| A plan as the snapshot holds it (`locks`): every program's locks and lock point.
export
lockPlanJson : LockPlan -> Json
lockPlanJson plan = JObject
  [ ("holdings", holdingsJson (planHoldings plan))
  , ("points", JArray (map (\(p, n) => JObject [("point", natJson n), ("program", natJson p)]) (mapToList (planPoints plan)))) ]

||| The plan a snapshot holds, without proof terms (`checkAcross` decides it).
export
lockPlanFromJson : Json -> Lookup LockPlan
lockPlanFromJson j =
  readThen (field "holdings" holdingsFromJson j) (\h =>
  mapLookup (\ps => recordedPlan h (foldl (\m, (p, n) => insertMap p n m) emptyMap ps)) (field "points" (readEach point) j))
  where
    point : Json -> Lookup (Nat, Nat)
    point e = readThen (field "program" readNat e) (\p => mapLookup (\n => (p, n)) (field "point" readNat e))
