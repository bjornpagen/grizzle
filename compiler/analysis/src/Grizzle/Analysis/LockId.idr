||| A program's lock statement: the takes its plan gives it (lock groups at their ranks, in their modes), and the
||| proof that its SQL takes exactly them in ascending lock id (`orderLocks`), which lowering embeds.
module Grizzle.Analysis.LockId

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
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

||| The advisory locks one call takes: a fixed count, plus counts per row of a batch input (the product of the
||| named inputs' rows where a key draws on several).
public export
record LockCount where
  constructor MkLockCount
  fixedLocks : Nat
  perRows : List (NonEmpty String, Nat)

batchesOf : GroupKey -> List String
batchesOf k = sort (nub (concatMap (\(_ ** t) => batch t) (keyTermsOf k.terms)))
  where
    batch : KeyTerm t -> List String
    batch (KeyBatchField b _) = [b]
    batch (KeyParam _) = []
    batch (KeyClaim _) = []
    batch (KeyConst _) = []
    batch (KeyFromRead _ _) = []

addScaled : NonEmpty String -> List (NonEmpty String, Nat) -> List (NonEmpty String, Nat)
addScaled bs [] = [(bs, 1)]
addScaled bs ((cs, n) :: rest) = if bs == cs then (cs, S n) :: rest else (cs, n) :: addScaled bs rest

||| The count of what the lock statement takes, summed over its takes.
countTakes : List LockTake -> LockCount
countTakes ts = foldl add (MkLockCount 0 []) ts
  where
    addKey : LockCount -> GroupKey -> LockCount
    addKey c k = case batchesOf k of
      [] => { fixedLocks $= S } c
      (b :: bs) => { perRows $= addScaled (MkNonEmpty b bs) } c

    add : LockCount -> LockTake -> LockCount
    add c t = case t.target of
      RelationTake _ => { fixedLocks $= S } c
      GroupTake _ ks => foldl addKey c (neToList ks)

export
lockCountOf : RobustPlan cat -> ProgramIx cat dp -> LockCount
lockCountOf rp ix = countTakes (lockTakes rp ix)

||| One program's locks, as the lock report prints them.
public export
record ProgramLockReport where
  constructor MkProgramLockReport
  program : DeclPath
  takes : List LockTake
  count : LockCount

||| Every program's lock statement and lock count, in catalogue order; the global order is `rankedGroups`.
export
lockReport : {cat : Catalogue} -> RobustPlan cat -> List ProgramLockReport
lockReport rp = go 0 cat.programs
  where
    go : Nat -> List ProgramFacts -> List ProgramLockReport
    go _ [] = []
    go i (p :: ps) = let ts = takesAt rp i in MkProgramLockReport p.path ts (countTakes ts) :: go (S i) ps

-- ===========================================================================================================
-- The lock statement's proof
-- ===========================================================================================================

||| The advisory lock mode of a lock mode.
public export
advisoryMode : LockMode -> AdvisoryMode
advisoryMode ExclusiveLock = LockExclusive
advisoryMode SharedLock = LockShared

||| The keys are the takes one for one, in their order: each key at its take's rank and in its take's mode, its lock
||| ids whatever the lowering resolved for that take.
public export
data TakesMatchKeys : List LockTake -> List LockKey -> Type where
  NoTakes : TakesMatchKeys [] []
  TakeKey : (sel : SelectStmt 0) -> TakesMatchKeys ts ks
         -> TakesMatchKeys (t :: ts) (MkLockKey t.rank (advisoryMode t.mode) sel :: ks)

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
    AllResolved ks m => AllResolved (MkLockKey t.rank (advisoryMode t.mode) sel :: ks) (TakeKey sel m)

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

||| The Changes whose source queries a program reads before its lock statement, in Change order: split read n is
||| Change n of this list. Its length is the program's lock point where that point is late; at lock point 0 the
||| split reads still run, after the lock statement (the catalogue's statements, and so their positions, never
||| depend on the plan).
export
splitReadsOf : {cat : Catalogue} -> RobustPlan cat -> ProgramIx cat dp -> List Nat
splitReadsOf _ ix = case indexList (programIndexOf ix) cat.programs of
  Found p => case p.body of
    WriteBody rs _ => map (\r => r.change) rs
    SnapshotRead _ => []
  Missing => []
