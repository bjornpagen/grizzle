||| A program's lock statement: the takes its plan gives it (lock groups at their ranks, in their modes), and the
||| proof that its SQL takes exactly them in ascending lock id (`orderLocks`), which lowering embeds.
module Grizzle.Analysis.LockId

import Data.List
import Data.Vect
import Grizzle.LockTable
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Base.Collections
import Grizzle.Encoding.Sha256
import Grizzle.Types
import Grizzle.TypeSpelling
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.SummaryGraph
import Grizzle.Analysis.Robust
import Grizzle.Refusal
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql

%default total

-- ===========================================================================================================
-- What lowering and the report read
-- ===========================================================================================================

||| A program of the catalogue at its path: minted only by `programIx` (and the report), so a lock statement's
||| proof names the program it was checked for and no index outside the catalogue exists.
export
data ProgramIx : (cat : Catalogue) -> (dp : DeclPath) -> Type where
  MkProgramIx : (programIndex : Nat) -> ProgramIx cat dp

export
programIndexOf : ProgramIx cat dp -> Nat
programIndexOf (MkProgramIx i) = i

export
programIx : {cat : Catalogue} -> RobustPlan cat -> (dp : DeclPath) -> Lookup (ProgramIx cat dp)
programIx _ dp =
  mapLookup MkProgramIx (indexWhere (\p => p.path == dp) cat.programs)

||| What one take locks: a whole relation (one lock, its id the relation's tag), or a keyed group at each key
||| the program binds it at (one lock per key; per row of a batch input where a key term is a batch field).
public export
data TakeTarget : Type where
  RelationTake : (rel : RelRef) -> TakeTarget
  GroupTake : (group : GroupId) -> (keys : NonEmpty (GroupKey)) -> TakeTarget

||| One take of a program's lock statement: one lock group at its rank, in one mode (exclusive where any of its
||| locks is held exclusively).
public export
record LockTake where
  constructor MkLockTake
  target : TakeTarget
  rank : Bits32
  mode : LockMode

export
takeGroup : LockTake -> LockGroupRef
takeGroup t = case t.target of
  RelationTake r => WholeRelation r
  GroupTake g _ => KeyedGroup g

modeOf : List Held -> LockMode
modeOf xs = if any (\y => y.heldMode == ExclusiveLock) xs then ExclusiveLock else SharedLock

-- One group's take of a program's holdings: a whole relation's lock, or a keyed group at every key the program binds it
-- at (each once), exclusive where any of its locks is held exclusively; none where the program holds nothing of it.
takeOf : List Held -> (Bits32, LockGroupRef) -> Lookup LockTake
takeOf held (rank, WholeRelation r) = case filter (\x => x.target == RelationLock r) held of
  [] => Missing
  (x :: xs) => Found (MkLockTake (RelationTake r) rank (modeOf (x :: xs)))
takeOf held (rank, KeyedGroup gid) = case keyedAt held of
  [] => Missing
  ((k, x) :: rest) =>
    Found (MkLockTake (GroupTake gid (MkNonEmpty k (nub (filter (/= k) (map fst rest))))) rank (modeOf (x :: map snd rest)))
  where
    keyedAt : List Held -> List (GroupKey, Held)
    keyedAt [] = []
    keyedAt (y :: ys) = case y.target of
      GroupAt g k => if g == gid then (k, y) :: keyedAt ys else keyedAt ys
      RelationLock _ => keyedAt ys

takesAt : RobustPlan cat -> Nat -> List LockTake
takesAt rp p =
  let held = holdingsOf (planHoldings rp.plan) p
   in filterMapLookup (takeOf held) (rankedGroups (planRanks rp.plan))

||| A program's lock statement, by ascending rank; empty for a program that takes no lock.
export
lockTakes : RobustPlan cat -> ProgramIx cat dp -> List LockTake
lockTakes rp ix = takesAt rp (programIndexOf ix)

-- ===========================================================================================================
-- A program's lock footprint
-- ===========================================================================================================

||| What one key binding's lock ids are drawn from: nothing (one id a call), a relation input's rows, or a split read's
||| rows (one id a row of it). Lowering reads its rows from the same place (Lower.Locks).
public export
data KeyFrom = NoRows | RowsOf String | ReadOf Nat

export
Eq KeyFrom where
  NoRows == NoRows = True
  RowsOf a == RowsOf b = a == b
  ReadOf a == ReadOf b = a == b
  _ == _ = False

||| What one key term draws on.
export
termInput : KeyTerm t -> KeyFrom
termInput (KeyBatchField input _) = RowsOf input
termInput (KeyFromRead n _) = ReadOf n
termInput (KeyParam _) = NoRows
termInput (KeyClaim _) = NoRows
termInput (KeyConst _) = NoRows
termInput KeyTxUtcDate = NoRows

||| A key binding's one source, or the first two sources its terms mix: a lock id is one per row of one source, so a
||| key over two is no lock statement (Lower.Locks refuses it, KeyFromMixedSources).
public export
data KeySource = KeyAlong KeyFrom | KeyMixes KeyFrom KeyFrom

export
keySourceOf : GroupKey -> KeySource
keySourceOf k = foldl join (KeyAlong NoRows) (map (\(_ ** t) => termInput t) (keyTermsOf k.terms))
  where
    join : KeySource -> KeyFrom -> KeySource
    join (KeyMixes a b) _ = KeyMixes a b
    join (KeyAlong NoRows) f = KeyAlong f
    join (KeyAlong f) NoRows = KeyAlong f
    join (KeyAlong f) g = if f == g then KeyAlong f else KeyMixes f g

||| A source a program's lock footprint scales with: a relation input's rows (its caller knows them, and packs a batch
||| along them) or a split read's rows (known inside the call alone; the lock statement admits them, GZ005).
public export
data Source = InputRows String | ReadRows Nat

export
Eq Source where
  InputRows a == InputRows b = a == b
  ReadRows a == ReadRows b = a == b
  _ == _ = False

||| A program's lock footprint: its sources and, over them, the entries one call's transaction takes in the shared lock
||| table (Grizzle.LockTable.Footprint): its own entries (ownEntries), one a whole-relation take, one a key binding over
||| no rows, the domain's size once for a bulk group's grain of finitely many values bound over rows, and per row of
||| each source one a key binding drawing on it. Each binding counts once a row although two
||| may answer one id (the statement takes each id once), so the footprint bounds the entries from above.
public export
ProgramFootprint : Type
ProgramFootprint = Sourced Source

-- The entries per row of each source so far, each source once, in the order the takes first name them.
addAlong : Source -> List (Source, Nat) -> List (Source, Nat)
addAlong s [] = [(s, 1)]
addAlong s ((t, n) :: rest) = if s == t then (t, S n) :: rest else (t, n) :: addAlong s rest

||| A program's lock footprint under the plan, from its lock statement's takes; or the lock group a key of which mixes
||| two sources (an engine fault: no lock statement takes it either).
export
footprintOf : RobustPlan cat -> ProgramIx cat dp -> Either LockGroupRef ProgramFootprint
footprintOf rp ix = map close (foldlM add (ownEntries, []) (lockTakes rp ix))
  where
    addKey : LockGroupRef -> (Nat, List (Source, Nat)) -> GroupKey -> Either LockGroupRef (Nat, List (Source, Nat))
    addKey ref (fixed, scaled) k = case keySourceOf k of
      KeyMixes _ _ => Left ref
      KeyAlong NoRows => Right (S fixed, scaled)
      KeyAlong (RowsOf input) => Right (fixed, addAlong (InputRows input) scaled)
      KeyAlong (ReadOf n) => Right (fixed, addAlong (ReadRows n) scaled)

    checkSource : LockGroupRef -> () -> GroupKey -> Either LockGroupRef ()
    checkSource ref () k = case keySourceOf k of
      KeyMixes _ _ => Left ref
      KeyAlong _ => Right ()

    add : (Nat, List (Source, Nat)) -> LockTake -> Either LockGroupRef (Nat, List (Source, Nat))
    add (fixed, scaled) t = case t.target of
      RelationTake _ => Right (S fixed, scaled)
      -- a grain of finitely many values takes at most that many ids over its rows, whatever their count (the
      -- statement takes each id once): its row-drawn keys cost the domain once (still checked for mixed sources),
      -- its keys of one call one each
      GroupTake g@(GrainOf _ (FiniteGrain n)) ks =>
        let rowKeys = filter keyDrawsRows (neToList ks)
            callKeys = filter (not . keyDrawsRows) (neToList ks)
         in foldlM (checkSource (KeyedGroup g)) () rowKeys
              >>= \_ => foldlM (addKey (KeyedGroup g)) (if isNil rowKeys then fixed else fixed + n, scaled) callKeys
      -- existing secondary-unique rows under a held Tier-1 declared lock group are read inside the database and
      -- admitted at runtime by GZ005 (like split-read rows, unknown to the caller's batch packer)
      GroupTake g@(UniqueExisting _ _ _) ks =>
        foldlM (checkSource (KeyedGroup g)) () (neToList ks) >>= \_ => Right (fixed, scaled)
      GroupTake g ks => foldlM (addKey (KeyedGroup g)) (fixed, scaled) (neToList ks)

    close : (Nat, List (Source, Nat)) -> ProgramFootprint
    close (fixed, scaled) = sourced fixed scaled

||| Admit a program's fixed lock footprint against a server's lock table (at least `minShare`, Grizzle.LockTable).
export
admitFixedFootprint : (table : LockTable) -> (fp : ProgramFootprint) -> Admission (shareOf table) (MkFootprint fp.footprint.fixed []) []
admitFixedFootprint table fp = admitFixed (shareOf table) fp.footprint.fixed

-- ===========================================================================================================
-- Canonical domain-separated advisory lock IDs (grizzle.lock.v1)
-- ===========================================================================================================

be32 : Bits32 -> Bytes
be32 x = bytesFromList
  [ cast (x `div` 16777216), cast ((x `div` 65536) `mod` 256), cast ((x `div` 256) `mod` 256), cast (x `mod` 256) ]

framedBytes : Bytes -> Bytes
framedBytes b = concatBytes (be32 (cast (byteLen b))) b

-- Domain-separated SHA-256 tag under `grizzle.lock.v1` over length-framed kind and identity parts.
domainTag : Bytes -> List Bytes -> Digest
domainTag kind parts =
  sha256Domain (digestDomain "grizzle.lock.v1" Refl)
    (concatBytesList (map framedBytes (kind :: parts)))

-- The frame a lock group's tag hashes: its kind, then its name's parts.
groupFrame : LockGroupRef -> (Bytes, List Bytes)
groupFrame (KeyedGroup (Declared (MkQualName (MkSchemaName s) n))) = (bytesFromUtf8 "group", map bytesFromUtf8 [s, n.userNameText])
groupFrame (KeyedGroup (ConstraintKey c)) = (bytesFromUtf8 "constraint", map bytesFromUtf8 [constraintId c])
groupFrame (KeyedGroup (GrainOf (MkQualName (MkSchemaName s) n) _)) = (bytesFromUtf8 "grain", map bytesFromUtf8 [s, n.userNameText])
groupFrame (KeyedGroup (StoredKey (MkQualName (MkSchemaName s) n))) = (bytesFromUtf8 "stored", map bytesFromUtf8 [s, n.userNameText])
groupFrame (KeyedGroup (UniqueKey c)) = (bytesFromUtf8 "unique", map bytesFromUtf8 [constraintId c])
groupFrame (KeyedGroup (UniqueExisting c _ _)) = (bytesFromUtf8 "unique", map bytesFromUtf8 [constraintId c])
groupFrame (WholeRelation (MkRelRef (MkQualName (MkSchemaName s) n))) = (bytesFromUtf8 "relation", map bytesFromUtf8 [s, n.userNameText])

||| The 32-byte canonical tag of a lock group: SHA-256 of a domain-separated frame of what it locks (a declared lock
||| group's qualified name, a constraint's key by the constraint's id, a bulk group's grain, a stored derived relation's
||| primary key, or a whole relation's name), the kind framed first, so no two lock groups ever share a tag.
export
groupTag : LockGroupRef -> Digest
groupTag ref = let (kind, parts) = groupFrame ref in domainTag kind parts

||| A digest's first 8 bytes, as the signed big-endian integer PostgreSQL's bytea-to-int8 cast reads.
export
firstInt8 : Digest -> Integer
firstInt8 d =
  let u = foldl (\acc, byte => acc * 256 + cast {to = Integer} byte) 0 (take 8 (bytesToList (digestBytes d)))
  in if u >= 9223372036854775808 then u - 18446744073709551616 else u

||| `substr(sha256(tag || parts), 1, 8)::int8` over framed binary key parts (Scalar.Sql.frameSql), canonical across
||| numeric scales (trim_scale), float zeros (+ 0.0), and every session setting. Shared by Lower.Locks and any planner
||| key-lock lowering so hashtextextended over ROW(...)::text is never used.
export
lockIdExpr : {0 p : Nat} -> Digest -> NonEmpty (SqlExpr p NotNull) -> SqlExpr p NotNull
lockIdExpr tag parts =
  ECast (EFnCall (Catalog FnSubstr)
           [ EFnCall (Catalog FnSha256) [foldl (EBinOp OpConcat) (ELit (LitBytes (digestBytes tag))) (neToList parts)]
           , ELit (LitInt 1), ELit (LitInt 8) ])
        (TyBuiltin TInt8)

-- ===========================================================================================================
-- Stored-derived maintenance proof witness
-- ===========================================================================================================

||| Whether program `i` in `cat` already includes a writing access on stored derived relation `rel` (emitted by
||| `Analysis.Catalogue.writeFacts` from `Analysis.Storage.maintenanceOf` before `planLocks`).
public export
hasMaintenanceAccess : Catalogue -> Nat -> QualName -> Bool
hasMaintenanceAccess cat i rel = case indexList i cat.programs of
  Missing => False
  Found p =>
    let accesses = concatMap (\st => neToList st.accesses) (neToList (programStatements p))
        target = MkRelRef rel in
    any (\a => andB (a.rel == target) (opWrites a.op)) accesses

||| Proof term: program `ix`'s entry in `cat` models maintenance writes on stored derived relation `rel`, so
||| `SummaryGraph`, `Confluence`, `RowOrder` and `RobustRC` saw `rel` before planning locks. Minted only by
||| `maintainedIn`, so `Plan.Catalogue` cannot construct `MaintainCall` for an unmodeled stored relation.
export
data MaintainedIn : (cat : Catalogue) -> (ix : ProgramIx cat dp) -> (rel : QualName) -> Type where
  MkMaintainedIn : (0 prf : hasMaintenanceAccess cat (programIndexOf ix) rel = True) -> MaintainedIn cat ix rel

||| Decide `MaintainedIn` for a program and stored derived relation against the catalogue.
export
maintainedIn : (cat : Catalogue) -> (ix : ProgramIx cat dp) -> (rel : QualName) -> Lookup (MaintainedIn cat ix rel)
maintainedIn cat ix rel with (hasMaintenanceAccess cat (programIndexOf ix) rel) proof prf
  _ | True = Found (MkMaintainedIn prf)
  _ | False = Missing

||| A footprint's entries whatever its sizes, and each source with the entries one of its rows adds.
export
footprintParts : ProgramFootprint -> (Nat, List (Source, Nat))
footprintParts fp = (fp.footprint.fixed, perSource fp)

||| One relation input's fields that feed a distinct lock group: each row of `input` yields the tuple of values
||| at `fields` (in lock-key slot order).
public export
record FootprintGroupSource where
  constructor MkFootprintGroupSource
  input : String
  fields : NonEmpty String

||| A group of relation-input key bindings sharing one LockGroupRef and the same call-constant key slots (so
||| PostgreSQL's `SELECT DISTINCT ON (__k.__id)` deduplicates their lock ids across all rows, sibling inputs,
||| and staged load documents).
public export
FootprintGroup : Type
FootprintGroup = NonEmpty FootprintGroupSource

data ConstSlotTerm : Type where
  ConstParam : String -> ConstSlotTerm
  ConstClaim : String -> ConstSlotTerm
  ConstLit   : String -> ConstSlotTerm
  ConstTxUtcDate : ConstSlotTerm

Eq ConstSlotTerm where
  ConstParam a == ConstParam b = a == b
  ConstClaim a == ConstClaim b = a == b
  ConstLit a == ConstLit b = a == b
  ConstTxUtcDate == ConstTxUtcDate = True
  _ == _ = False

extractBatchKey : GroupKey -> Maybe (List (Nat, ConstSlotTerm), FootprintGroupSource)
extractBatchKey k = go 0 Nothing [] [] (keyTermsOf k.terms)
  where
    go : Nat -> Maybe String -> List (Nat, ConstSlotTerm) -> List String -> List (t ** KeyTerm t)
      -> Maybe (List (Nat, ConstSlotTerm), FootprintGroupSource)
    go _ Nothing _ _ [] = Nothing
    go _ (Just inp) cs fs [] = case reverse fs of
      [] => Nothing
      (f :: restFs) => Just (reverse cs, MkFootprintGroupSource inp (MkNonEmpty f restFs))
    go idx mInp cs fs ((_ ** term) :: rest) = case term of
      KeyBatchField inp field => case mInp of
        Nothing => go (S idx) (Just inp) cs (field :: fs) rest
        Just prev => if prev == inp then go (S idx) mInp cs (field :: fs) rest else Nothing
      KeyParam p => go (S idx) mInp ((idx, ConstParam p) :: cs) fs rest
      KeyClaim c => go (S idx) mInp ((idx, ConstClaim c) :: cs) fs rest
      KeyConst lit => go (S idx) mInp ((idx, ConstLit lit.raw) :: cs) fs rest
      KeyTxUtcDate => go (S idx) mInp ((idx, ConstTxUtcDate) :: cs) fs rest
      KeyFromRead _ _ => Nothing

||| Distinct-key lock groups for a program's row-scaled relation-input lock takes, in lock-take order.
||| Mirrors `footprintOf`: whole-relation takes, finite grains (already bounded in `fixed`), constant keys, and
||| split-read keys contribute no group; every `RowsOf` key binding in a non-finite-grain `GroupTake` lands in
||| the group for its `(LockGroupRef, constant-slot signature)`, so the sum of source counts per relation input
||| equals its `perRow` entry in `footprintOf`.
export
footprintGroupsOf : RobustPlan cat -> ProgramIx cat dp -> Either LockGroupRef (List FootprintGroup)
footprintGroupsOf rp ix = map concat (traverse takeGroups (lockTakes rp ix))
  where
    addBucket : List (Nat, ConstSlotTerm) -> FootprintGroupSource
             -> List (List (Nat, ConstSlotTerm), List FootprintGroupSource)
             -> List (List (Nat, ConstSlotTerm), List FootprintGroupSource)
    addBucket cs src [] = [(cs, [src])]
    addBucket cs src ((k, srcs) :: rest) =
      if cs == k
        then (k, src :: srcs) :: rest
        else (k, srcs) :: addBucket cs src rest

    closeBuckets : List (List (Nat, ConstSlotTerm), List FootprintGroupSource) -> List FootprintGroup
    closeBuckets [] = []
    closeBuckets ((_, srcs) :: rest) = case reverse srcs of
      [] => closeBuckets rest
      (s :: ss) => MkNonEmpty s ss :: closeBuckets rest

    addKey : LockGroupRef
          -> List (List (Nat, ConstSlotTerm), List FootprintGroupSource)
          -> GroupKey
          -> Either LockGroupRef (List (List (Nat, ConstSlotTerm), List FootprintGroupSource))
    addKey ref acc k = case keySourceOf k of
      KeyMixes _ _ => Left ref
      KeyAlong NoRows => Right acc
      KeyAlong (ReadOf _) => Right acc
      KeyAlong (RowsOf _) => case extractBatchKey k of
        Just (cs, src) => Right (addBucket cs src acc)
        Nothing => Left ref

    checkSource : LockGroupRef -> () -> GroupKey -> Either LockGroupRef ()
    checkSource ref () k = case keySourceOf k of
      KeyMixes _ _ => Left ref
      KeyAlong _ => Right ()

    takeGroups : LockTake -> Either LockGroupRef (List FootprintGroup)
    takeGroups t = case t.target of
      RelationTake _ => Right []
      GroupTake g@(GrainOf _ (FiniteGrain _)) ks =>
        foldlM (checkSource (KeyedGroup g)) () (neToList ks) >>= \_ => Right []
      GroupTake g@(UniqueExisting _ _ _) ks =>
        foldlM (checkSource (KeyedGroup g)) () (neToList ks) >>= \_ => Right []
      GroupTake g ks =>
        map closeBuckets (foldlM (addKey (KeyedGroup g)) [] (neToList ks))

-- ===========================================================================================================
-- The lock statement's proof
-- ===========================================================================================================

||| The advisory lock mode of a lock mode.
public export
advisoryMode : LockMode -> AdvisoryMode
advisoryMode ExclusiveLock = LockExclusive
advisoryMode SharedLock = LockShared

||| The advisory lock tier of a take: Tier 2 `(int4, int4)` for `UniqueKey` / `UniqueExisting`, Tier 1 `int8` otherwise.
public export
takeTier : LockTake -> LockTier
takeTier t = case t.target of
  GroupTake g _ => if isUniqueTierGroup g then LockTierUnique else LockTierBase
  RelationTake _ => LockTierBase

||| The keys are the takes one for one, in their order: each key at its take's tier, rank and mode, its lock
||| ids whatever the lowering resolved for that take.
public export
data TakesMatchKeys : List LockTake -> List LockKey -> Type where
  NoTakes : TakesMatchKeys [] []
  TakeKey : (sel : SelectStmt 0) -> TakesMatchKeys ts ks
         -> TakesMatchKeys (t :: ts) (MkLockKey (takeTier t) t.rank (advisoryMode t.mode) sel :: ks)

||| Proof term: these lock keys are the program's lock statement under the plan: one per take, in its order
||| (strictly ascending rank), each in its take's mode and with the lock ids the lowering resolved for that take.
||| Minted only by `orderLocks`, from the keys `resolveAll` built against the takes.
export
data LockOrder : RobustPlan cat -> ProgramIx cat dp -> List LockKey -> Type where
  MkLockOrder : (0 matches : TakesMatchKeys (lockTakes rp ix) ks) -> LockOrder rp ix ks

||| The lock ids of one take, as the lowering resolves its key terms inside the function (parameters, claims,
||| a batch input's rows), or why it cannot (an engine fault: the function lacks a term the plan binds).
public export
data TakeSql : Type where
  TakeSelect : SelectStmt 0 -> TakeSql
  TakeUnresolved : (reason : Fault) -> TakeSql

||| The installation's one lock proof term, `ev.locks` of every write and apply function (Lower.Locks.installationEvidence): the keys are the lock
||| statement the plan gives the function's own program (its path).
export
data InstallationLocks : RobustPlan cat -> DeclPath -> List LockKey -> Type where
  ProgramLocks : {0 ix : ProgramIx cat dp} -> (0 ordered : LockOrder rp ix ks) -> InstallationLocks rp dp ks

||| A bundle's lock proof term (Compile.Pipeline's coordinated migration): every write and apply function of the bundle's
||| installations, each ordered by its own installation's robust plan, so the bundle's objects stand in one transaction
||| while no function's lock statement loses the plan it was proved against.
public export
data BundleLocks : DeclPath -> List LockKey -> Type where
  OwnPlan : {0 cat : Catalogue} -> {0 rp : RobustPlan cat} -> (0 ordered : InstallationLocks rp dp ks) -> BundleLocks dp ks

||| What `orderLocks` gives: the lock statement's keys with their proof terms, or the take the lowering could
||| not resolve.
public export
data LockOrdering : (rp : RobustPlan cat) -> (dp : DeclPath) -> Type where
  LocksOrdered : (keys : List LockKey) -> (0 ordered : InstallationLocks rp dp keys) -> LockOrdering rp dp
  LockUnresolved : (at : Nat) -> (reason : Fault) -> LockOrdering rp dp

data Resolved : List LockTake -> Type where
  AllResolved : (ks : List LockKey) -> (0 matches : TakesMatchKeys ts ks) -> Resolved ts
  Unresolved : Nat -> Fault -> Resolved ts

resolveAll : (LockTake -> TakeSql) -> Nat -> (ts : List LockTake) -> Resolved ts
resolveAll _ _ [] = AllResolved [] NoTakes
resolveAll f i (t :: ts) = case f t of
  TakeUnresolved why => Unresolved i why
  TakeSelect sel => case resolveAll f (S i) ts of
    Unresolved j why => Unresolved j why
    AllResolved ks m => AllResolved (MkLockKey (takeTier t) t.rank (advisoryMode t.mode) sel :: ks) (TakeKey sel m)

||| The program's lock statement: its takes in rank order, each resolved to its lock ids by the lowering, the
||| keys built here so they match the takes one for one in rank and mode. A program the plan gives no lock has
||| the empty statement, proved too (every write function's lock statement is mandatory).
export
orderLocks : (rp : RobustPlan cat) -> (ix : ProgramIx cat dp) -> (resolve : LockTake -> TakeSql)
          -> LockOrdering rp dp
orderLocks rp ix resolve = case resolveAll resolve 0 (lockTakes rp ix) of
  Unresolved i why => LockUnresolved i why
  AllResolved ks m => LocksOrdered ks (ProgramLocks {ix} (MkLockOrder m))

||| Where a program's lock statement stands, as its placement: before its first statement, or right after its split
||| reads (the plan's late points).
export
lockPlacementOf : RobustPlan cat -> ProgramIx cat dp -> LockPlacement
lockPlacementOf rp ix = placementOf (planPoints rp.plan) (programIndexOf ix)

||| Where a program's lock statement stands: before its first statement (0), or right after its split reads (the
||| length of `splitReadsOf`); never elsewhere.
export
lockPointOf : RobustPlan cat -> ProgramIx cat dp -> Nat
lockPointOf rp ix = pointOf (lockPlacementOf rp ix)

||| What each split read a program reads before its lock statement feeds (its lets, then its Changes, in order): split
||| read n is entry n of this list. Its length is the program's lock point where that point is late; at lock point 0 the
||| split reads still run, after the lock statement (the catalogue's statements, and so their positions, never
||| depend on the plan).
export
splitReadsOf : {cat : Catalogue} -> RobustPlan cat -> ProgramIx cat dp -> List SplitFeeds
splitReadsOf _ ix = case indexList (programIndexOf ix) cat.programs of
  Found p => case p.body of
    WriteBody strata _ => map (.feeds) (leadingSplitReads strata)
    SnapshotRead _ => []
  Missing => []
