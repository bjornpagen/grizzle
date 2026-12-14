module Grizzle.Ddl.Snapshot

-- The committed snapshot, `migrations/<root>/snapshot.json`: what an installation holds after its last migration.
-- It holds the installation's root, the digest of the schema description it was compiled from, the plan-advice
-- mode its plans were made under, the contract ids (digests) of the bindings it serves, and every installed object in its
-- stored form (Ddl.Codec), in key order, with the program catalogue and the lock plan it was installed under (so a
-- new generation's locks are checked against the generation still serving). It is canonical JSON: written by snapshotJson, read back strictly by
-- readSnapshot, which refuses any member it does not hold, any order but key order, and any repeated key, so one
-- snapshot has one text.

import Data.DPair
import Data.List
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Json
import Grizzle.Encoding.Sha256
import Grizzle.Encoding.Text
import Grizzle.Name
import Grizzle.Ddl.Key
import Grizzle.Ddl.Codec
import Grizzle.Ddl.CodecRead
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.Robust
import Grizzle.Analysis.LockPlanJson

%default total

||| The plan-advice mode an installation's plans were made under: pg_plan_advice off (plans as PostgreSQL makes
||| them, the verifier checking each) or on (each statement's advice set).
public export
data AdviceMode = AdviceOff | AdviceOn

||| Whether each element is below the next, by `lt`.
public export
increasing : (a -> a -> Bool) -> List a -> Bool
increasing lt (x :: y :: ys) = if lt x y then increasing lt (y :: ys) else False
increasing _ _ = True

||| A list in strictly increasing order (its proof), or the first element not below its successor.
public export
data Order : {0 a : Type} -> (lt : a -> a -> Bool) -> List a -> Type where
  InOrder : {0 lt : a -> a -> Bool} -> {0 xs : List a} -> (0 ordered : increasing lt xs = True) -> Order lt xs
  NotBelowNext : {0 lt : a -> a -> Bool} -> {0 xs : List a} -> a -> Order lt xs

orderPair : (lt : a -> a -> Bool) -> (x, y : a) -> (ys : List a) -> (b : Bool) -> lt x y = b
         -> Order lt (y :: ys) -> Order lt (x :: y :: ys)
orderPair _ x _ _ False _ _ = NotBelowNext x
orderPair _ _ _ _ True below (InOrder rest) = InOrder (rewrite below in rest)
orderPair _ _ _ _ True _ (NotBelowNext z) = NotBelowNext z

export
orderOf : (lt : a -> a -> Bool) -> (xs : List a) -> Order lt xs
orderOf lt [] = InOrder Refl
orderOf lt [x] = InOrder Refl
orderOf lt (x :: rest@(y :: ys)) = orderPair lt x y ys (lt x y) Refl (orderOf lt rest)

public export
keyBelow : StoredObject -> StoredObject -> Bool
keyBelow a b = a.key < b.key

public export
digestBelow : Digest -> Digest -> Bool
digestBelow a b = compareDigest a b == LT

||| Contract ids in strictly increasing order.
public export
ContractsIncreasing : List Digest -> Type
ContractsIncreasing cs = increasing digestBelow cs = True

||| Objects in strictly increasing key order.
public export
KeysIncreasing : List StoredObject -> Type
KeysIncreasing os = increasing keyBelow os = True

||| A snapshot. Its contract ids and its objects' keys are strictly increasing, by proof, so one snapshot has one
||| text.
export
record Snapshot where
  constructor MkSnapshot
  root : RootName
  description : Digest
  adviceMode : AdviceMode
  contracts : List Digest
  0 contractsOrdered : ContractsIncreasing contracts
  objects : List StoredObject
  0 objectsOrdered : KeysIncreasing objects
  catalogue : Catalogue
  locks : LockPlan

||| The installed generation's program catalogue.
export
snapshotCatalogue : Snapshot -> Catalogue
snapshotCatalogue = catalogue

||| The installed generation's lock plan.
export
snapshotLocks : Snapshot -> LockPlan
snapshotLocks = locks

export
snapshotRoot : Snapshot -> RootName
snapshotRoot = root

||| The SHA-256 digest of the schema description the installation was compiled from.
export
snapshotDescription : Snapshot -> Digest
snapshotDescription = description

export
snapshotAdviceMode : Snapshot -> AdviceMode
snapshotAdviceMode = adviceMode

||| The contract ids of the bindings the installation serves (what a migration's last transaction sets as
||| `installation.contracts`), each the digest of the database interface and constraint set its binding relies on, in
||| increasing order.
export
snapshotContracts : Snapshot -> List Digest
snapshotContracts = contracts

||| Every installed object, in increasing key order.
export
snapshotObjects : Snapshot -> List StoredObject
snapshotObjects = objects

-- Building ----------------------------------------------------------------------------------------------------------

||| A snapshot, or the contract id or object key given twice.
public export
data SnapshotBuild = Built Snapshot | DuplicateContract Digest | DuplicateObject ObjKey

||| A snapshot of these contract ids and objects, each put in order; a repeat is refused, never dropped.
export
mkSnapshot : RootName -> Digest -> AdviceMode -> List Digest -> List StoredObject -> Catalogue -> LockPlan
          -> SnapshotBuild
mkSnapshot r d m cs os cat lp =
  case orderOf digestBelow (sortBy compareDigest cs) of
    NotBelowNext c => DuplicateContract c
    InOrder cp => case orderOf keyBelow (sortBy (\a, b => compare a.key b.key) os) of
      NotBelowNext o => DuplicateObject o.key
      InOrder op => Built (MkSnapshot r d m _ cp _ op cat lp)

-- Writing -----------------------------------------------------------------------------------------------------------

adviceModeText : AdviceMode -> String
adviceModeText AdviceOff = "off"
adviceModeText AdviceOn = "on"

||| The snapshot as canonical JSON (members in name order, as printJson prints them).
export
snapshotJson : Snapshot -> Json
snapshotJson s =
  JObject [ ("adviceMode", JString (adviceModeText s.adviceMode)), ("catalogue", catalogueJson s.catalogue)
          , ("contracts", JArray (map (JString . digestHex) s.contracts))
          , ("description", JString (digestHex s.description)), ("format", JString "grizzle.snapshot")
          , ("locks", lockPlanJson s.locks), ("objects", JArray (map storedJson s.objects)), ("root", JString (rootText s.root))
          , ("version", JInt 1) ]

-- Reading -----------------------------------------------------------------------------------------------------------

||| A snapshot read back, or the first node that is not one (its path) and why.
public export
data SnapshotRead = SnapshotIs Snapshot | SnapshotUnreadable JsonPath String

readMode : List JsonSegment -> Json -> StoredRead AdviceMode
readMode _ (JString "off") = StoredIs AdviceOff
readMode _ (JString "on") = StoredIs AdviceOn
readMode rp _ = refuse rp "\"off\" or \"on\""

readRoot : List JsonSegment -> Json -> StoredRead RootName
readRoot rp v = bind (text rp v) (\t => case userName t of
  IsUserName u => case rootName u of
    IsRootName r => StoredIs r
    RootTooLong _ => refuse rp "a root name of at most 49 bytes"
  NotUserName _ _ => refuse rp "a root name")

-- fromHex reads only lowercase digits, so a digest has one spelling.
readDigest : List JsonSegment -> Json -> StoredRead Digest
readDigest rp v = bind (text rp v) (\t => case fromHex t of
  ReadBytes bs => case digestFromBytes bs of
    DigestOf d => StoredIs d
    NotDigest _ => refuse rp "a SHA-256 digest of 64 lowercase hexadecimal digits"
  _ => refuse rp "a SHA-256 digest of 64 lowercase hexadecimal digits")

readVersion : List JsonSegment -> Json -> StoredRead ()
readVersion _ (JInt 1) = StoredIs ()
readVersion rp _ = refuse rp "1"

-- A member read by its owner's reader, which names no inner node: a refusal stands at the member.
readWhole : String -> (Json -> Lookup a) -> List JsonSegment -> Json -> StoredRead a
readWhole what read rp v = case read v of
  Found x => StoredIs x
  Missing => refuse rp what

readFormat : List JsonSegment -> Json -> StoredRead ()
readFormat _ (JString "grizzle.snapshot") = StoredIs ()
readFormat rp _ = refuse rp "\"grizzle.snapshot\""

readContracts : List JsonSegment -> Json -> StoredRead (Subset (List Digest) ContractsIncreasing)
readContracts rp v = bind (elements readDigest rp v) (\cs => case orderOf digestBelow cs of
  InOrder p => StoredIs (Element cs p)
  NotBelowNext _ => refuse rp "contract ids in strictly increasing order")

readObjects : List JsonSegment -> Json -> StoredRead (Subset (List StoredObject) KeysIncreasing)
readObjects rp v = bind (elements (\p, j => readStored (reverse p) j) rp v) (\os => case orderOf keyBelow os of
  InOrder p => StoredIs (Element os p)
  NotBelowNext _ => refuse rp "objects in strictly increasing key order")

||| Reads a committed snapshot strictly: exactly its members, its format and version, contract ids and objects in
||| strictly increasing order.
export
readSnapshot : Json -> SnapshotRead
readSnapshot v =
  let rp = the (List JsonSegment) [] in
  let read =
        bind (exactly rp ["adviceMode", "catalogue", "contracts", "description", "format", "locks", "objects", "root", "version"] v) (\ms =>
        bind (field rp ms "format" readFormat) (\_ =>
        bind (field rp ms "version" readVersion) (\_ =>
        bind (field rp ms "adviceMode" readMode) (\m =>
        bind (field rp ms "contracts" readContracts) (\(Element cs cp) =>
        bind (field rp ms "description" readDigest) (\d =>
        bind (field rp ms "objects" readObjects) (\(Element os op) =>
        bind (field rp ms "catalogue" (readWhole "a program catalogue" catalogueFromJson)) (\cat =>
        bind (field rp ms "locks" (readWhole "a lock plan" lockPlanFromJson)) (\lp =>
        bind (field rp ms "root" readRoot) (\r => StoredIs (MkSnapshot r d m cs cp os op cat lp))))))))))) in
  case read of
    StoredIs s => SnapshotIs s
    StoredUnreadable p msg => SnapshotUnreadable p msg
