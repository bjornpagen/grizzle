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
  GroupTake : (group : GroupId) -> (keys : NonEmpty (NonEmpty KeyTerm)) -> TakeTarget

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

takeOf : List Held -> (Bits32, LockGroupRef) -> Lookup LockTake
takeOf held (rank, g) =
  case filter (\x => targetGroup x.target == g) held of
    [] => Missing
    (x :: xs) =>
      let mode = if any (\y => y.heldMode == ExclusiveLock) (x :: xs) then ExclusiveLock else SharedLock
       in mapLookup (\t => MkLockTake t rank mode) (targetOf g (x :: xs))
  where
    keyOf : Held -> List (NonEmpty KeyTerm)
    keyOf y = case y.target of
      GroupAt _ k => [k]
      RelationLock _ => []

    targetOf : LockGroupRef -> List Held -> Lookup TakeTarget
    targetOf (WholeRelation r) _ = Found (RelationTake r)
    targetOf (KeyedGroup gid) ys = case neFromList (nub (concatMap keyOf ys)) of
      HasElements ks => Found (GroupTake gid ks)
      EmptyList => Missing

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

batchesOf : NonEmpty KeyTerm -> List String
batchesOf k = sort (nub (concatMap batch (neToList k)))
  where
    batch : KeyTerm -> List String
    batch (KeyBatchField b _) = [b]
    batch (KeyParam _) = []
    batch (KeyClaim _) = []
    batch (KeyConst _ _) = []
    batch (KeyFromRead _ _) = []

addScaled : NonEmpty String -> List (NonEmpty String, Nat) -> List (NonEmpty String, Nat)
addScaled bs [] = [(bs, 1)]
addScaled bs ((cs, n) :: rest) = if bs == cs then (cs, S n) :: rest else (cs, n) :: addScaled bs rest

||| The count of what the lock statement takes, summed over its takes.
countTakes : List LockTake -> LockCount
countTakes ts = foldl add (MkLockCount 0 []) ts
  where
    addKey : LockCount -> NonEmpty KeyTerm -> LockCount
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

||| Proof term: these lock keys are the program's lock statement under the plan: one per take, in its order
||| (strictly ascending rank), each in its take's mode and with the lock ids the lowering resolved for that take.
||| Minted only by `orderLocks`, which builds the keys itself.
export
data LockOrder : RobustPlan cat -> ProgramIx cat dp -> List LockKey -> Type where
  MkLockOrder : LockOrder rp ix ks

||| The lock ids of one take, as the lowering resolves its key terms inside the function (parameters, claims,
||| a batch input's rows), or why it cannot (an engine fault: the function lacks a term the plan binds).
public export
data TakeSql : Type where
  TakeSelect : SelectStmt -> TakeSql
  TakeUnresolved : (reason : String) -> TakeSql

||| The installation's one lock proof term, `lockEv` of every write and apply function: the keys are the lock
||| statement the plan gives the function's own program (its path).
export
data InstallationLocks : RobustPlan cat -> DeclPath -> List LockKey -> Type where
  ProgramLocks : {0 ix : ProgramIx cat dp} -> (0 ordered : LockOrder rp ix ks) -> InstallationLocks rp dp ks

||| What `orderLocks` gives: the lock statement's keys with their proof terms, or the take the lowering could
||| not resolve.
public export
data LockOrdering : (rp : RobustPlan cat) -> (dp : DeclPath) -> Type where
  LocksOrdered : (keys : List LockKey) -> (0 ordered : InstallationLocks rp dp keys) -> LockOrdering rp dp
  LockUnresolved : (at : Nat) -> (reason : String) -> LockOrdering rp dp

advisoryMode : LockMode -> AdvisoryMode
advisoryMode ExclusiveLock = LockExclusive
advisoryMode SharedLock = LockShared

data Resolved : Type where
  AllResolved : List LockKey -> Resolved
  Unresolved : Nat -> String -> Resolved

resolveAll : (LockTake -> TakeSql) -> Nat -> List LockTake -> Resolved
resolveAll _ _ [] = AllResolved []
resolveAll f i (t :: ts) = case f t of
  TakeUnresolved why => Unresolved i why
  TakeSelect sel => case resolveAll f (S i) ts of
    Unresolved j why => Unresolved j why
    AllResolved ks => AllResolved (MkLockKey t.rank (advisoryMode t.mode) sel :: ks)

||| The program's lock statement: its takes in rank order, each resolved to its lock ids by the lowering, the
||| keys built here so they match the takes one for one in rank and mode. A program the plan gives no lock has
||| the empty statement, proved too (every write function's lock statement is mandatory).
export
orderLocks : (rp : RobustPlan cat) -> (ix : ProgramIx cat dp) -> (resolve : LockTake -> TakeSql)
          -> LockOrdering rp dp
orderLocks rp ix resolve = case resolveAll resolve 0 (lockTakes rp ix) of
  Unresolved i why => LockUnresolved i why
  AllResolved ks => LocksOrdered ks (ProgramLocks {ix} MkLockOrder)

||| Where a program's lock statement stands: before its first statement (0), or right after its split reads (the
||| length of `splitReadsOf`); never elsewhere.
export
lockPointOf : RobustPlan cat -> ProgramIx cat dp -> Nat
lockPointOf rp ix = lookupOr 0 (lookupMap (programIndexOf ix) (planPoints rp.plan))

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
