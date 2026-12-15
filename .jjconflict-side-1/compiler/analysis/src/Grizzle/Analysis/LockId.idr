||| A program's lock statement: the takes its plan gives it (lock groups at their ranks, in their modes), and the
||| proof that its SQL takes exactly them in ascending lock id (`orderLocks`), which lowering embeds.
module Grizzle.Analysis.LockId

import Data.List
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.LockTable
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.TypeSpelling
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  GroupTake : (group : GroupId) -> (keys : NonEmpty (NonEmpty KeyTerm)) -> TakeTarget
=======
  GroupTake : (group : GroupId) -> (keys : NonEmpty (GroupKey)) -> TakeTarget
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  GroupTake : (group : GroupId) -> (keys : NonEmpty (GroupKey)) -> TakeTarget
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  GroupTake : (group : GroupId) -> (keys : NonEmpty (GroupKey)) -> TakeTarget
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  GroupTake : (group : GroupId) -> (keys : NonEmpty (GroupKey)) -> TakeTarget
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

takesAt : RobustPlan cat -> Nat -> List LockTake
takesAt rp p =
  let held = holdingsOf (planHoldings rp.plan) p
   in filterMapLookup (takeOf held) (rankedGroups (planRanks rp.plan))

||| A program's lock statement, by ascending rank; empty for a program that takes no lock.
export
lockTakes : RobustPlan cat -> ProgramIx cat dp -> List LockTake
lockTakes rp ix = takesAt rp (programIndexOf ix)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

    add : (Nat, List (Source, Nat)) -> LockTake -> Either LockGroupRef (Nat, List (Source, Nat))
    add (fixed, scaled) t = case t.target of
      RelationTake _ => Right (S fixed, scaled)
      -- a grain of finitely many values takes at most that many ids over its rows, whatever their count (the
      -- statement takes each id once): its row-drawn keys cost the domain once, its keys of one call one each
      GroupTake g@(GrainOf _ (FiniteGrain n)) ks =>
        let rowKeys = filter keyDrawsRows (neToList ks)
            callKeys = filter (not . keyDrawsRows) (neToList ks)
         in foldlM (addKey (KeyedGroup g)) (if isNil rowKeys then fixed else fixed + n, scaled) callKeys
      GroupTake g ks => foldlM (addKey (KeyedGroup g)) (fixed, scaled) (neToList ks)

    close : (Nat, List (Source, Nat)) -> ProgramFootprint
    close (fixed, scaled) = sourced fixed scaled

||| A footprint's entries whatever its sizes, and each source with the entries one of its rows adds.
export
footprintParts : ProgramFootprint -> (Nat, List (Source, Nat))
footprintParts fp = (fp.footprint.fixed, perSource fp)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- ===========================================================================================================
-- The lock statement's proof
-- ===========================================================================================================

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| Proof term: these lock keys are the program's lock statement under the plan: one per take, in its order
||| (strictly ascending rank), each in its take's mode and with the lock ids the lowering resolved for that take.
||| Minted only by `orderLocks`, which builds the keys itself.
export
data LockOrder : RobustPlan cat -> ProgramIx cat dp -> List LockKey -> Type where
  MkLockOrder : LockOrder rp ix ks
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| The lock ids of one take, as the lowering resolves its key terms inside the function (parameters, claims,
||| a batch input's rows), or why it cannot (an engine fault: the function lacks a term the plan binds).
public export
data TakeSql : Type where
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  TakeSelect : SelectStmt -> TakeSql
  TakeUnresolved : (reason : String) -> TakeSql

||| The installation's one lock proof term, `lockEv` of every write and apply function: the keys are the lock
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  TakeSelect : SelectStmt 0 -> TakeSql
  TakeUnresolved : (reason : Fault) -> TakeSql

||| The installation's one lock proof term, `ev.locks` of every write and apply function (Lower.Locks.installationEvidence): the keys are the lock
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| statement the plan gives the function's own program (its path).
export
data InstallationLocks : RobustPlan cat -> DeclPath -> List LockKey -> Type where
  ProgramLocks : {0 ix : ProgramIx cat dp} -> (0 ordered : LockOrder rp ix ks) -> InstallationLocks rp dp ks

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A bundle's lock proof term (Compile.Pipeline's coordinated migration): every write and apply function of the bundle's
||| installations, each ordered by its own installation's robust plan, so the bundle's objects stand in one transaction
||| while no function's lock statement loses the plan it was proved against.
public export
data BundleLocks : DeclPath -> List LockKey -> Type where
  OwnPlan : {0 cat : Catalogue} -> {0 rp : RobustPlan cat} -> (0 ordered : InstallationLocks rp dp ks) -> BundleLocks dp ks

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| What `orderLocks` gives: the lock statement's keys with their proof terms, or the take the lowering could
||| not resolve.
public export
data LockOrdering : (rp : RobustPlan cat) -> (dp : DeclPath) -> Type where
  LocksOrdered : (keys : List LockKey) -> (0 ordered : InstallationLocks rp dp keys) -> LockOrdering rp dp
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  LockUnresolved : (at : Nat) -> (reason : String) -> LockOrdering rp dp

advisoryMode : LockMode -> AdvisoryMode
advisoryMode ExclusiveLock = LockExclusive
advisoryMode SharedLock = LockShared

data Resolved : Type where
  AllResolved : List LockKey -> Resolved
  Unresolved : Nat -> String -> Resolved

resolveAll : (LockTake -> TakeSql) -> Nat -> List LockTake -> Resolved
resolveAll _ _ [] = AllResolved []
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  LockUnresolved : (at : Nat) -> (reason : Fault) -> LockOrdering rp dp

data Resolved : List LockTake -> Type where
  AllResolved : (ks : List LockKey) -> (0 matches : TakesMatchKeys ts ks) -> Resolved ts
  Unresolved : Nat -> Fault -> Resolved ts

resolveAll : (LockTake -> TakeSql) -> Nat -> (ts : List LockTake) -> Resolved ts
resolveAll _ _ [] = AllResolved [] NoTakes
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
resolveAll f i (t :: ts) = case f t of
  TakeUnresolved why => Unresolved i why
  TakeSelect sel => case resolveAll f (S i) ts of
    Unresolved j why => Unresolved j why
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    AllResolved ks => AllResolved (MkLockKey t.rank (advisoryMode t.mode) sel :: ks)
=======
    AllResolved ks m => AllResolved (MkLockKey t.rank (advisoryMode t.mode) sel :: ks) (TakeKey sel m)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    AllResolved ks m => AllResolved (MkLockKey t.rank (advisoryMode t.mode) sel :: ks) (TakeKey sel m)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    AllResolved ks m => AllResolved (MkLockKey t.rank (advisoryMode t.mode) sel :: ks) (TakeKey sel m)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    AllResolved ks m => AllResolved (MkLockKey t.rank (advisoryMode t.mode) sel :: ks) (TakeKey sel m)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| The program's lock statement: its takes in rank order, each resolved to its lock ids by the lowering, the
||| keys built here so they match the takes one for one in rank and mode. A program the plan gives no lock has
||| the empty statement, proved too (every write function's lock statement is mandatory).
export
orderLocks : (rp : RobustPlan cat) -> (ix : ProgramIx cat dp) -> (resolve : LockTake -> TakeSql)
          -> LockOrdering rp dp
orderLocks rp ix resolve = case resolveAll resolve 0 (lockTakes rp ix) of
  Unresolved i why => LockUnresolved i why
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  AllResolved ks => LocksOrdered ks (ProgramLocks {ix} MkLockOrder)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  AllResolved ks m => LocksOrdered ks (ProgramLocks {ix} (MkLockOrder m))

||| Where a program's lock statement stands, as its placement: before its first statement, or right after its split
||| reads (the plan's late points).
export
lockPlacementOf : RobustPlan cat -> ProgramIx cat dp -> LockPlacement
lockPlacementOf rp ix = placementOf (planPoints rp.plan) (programIndexOf ix)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| Where a program's lock statement stands: before its first statement (0), or right after its split reads (the
||| length of `splitReadsOf`); never elsewhere.
export
lockPointOf : RobustPlan cat -> ProgramIx cat dp -> Nat
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
lockPointOf rp ix = pointOf (placementOf (planPoints rp.plan) (programIndexOf ix))

||| The Changes whose source queries a program reads before its lock statement, in Change order: split read n is
||| Change n of this list. Its length is the program's lock point where that point is late; at lock point 0 the
||| split reads still run, after the lock statement (the catalogue's statements, and so their positions, never
||| depend on the plan).
export
splitReadsOf : {cat : Catalogue} -> RobustPlan cat -> ProgramIx cat dp -> List Nat
splitReadsOf _ ix = case indexList (programIndexOf ix) cat.programs of
  Found p => case p.body of
    WriteBody rs _ => map (\r => r.change) rs
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    SnapshotRead _ => []
  Missing => []
