||| A call's lock footprint and the share of PostgreSQL 19.0's lock table it may take, in the type.
|||
||| What the table is (src/backend/storage/lmgr/lock.c, LockManagerShmemRequest): one shared hash of LOCK entries sized
||| NLOCKENTS = max_locks_per_transaction x (MaxBackends + max_prepared_transactions), fixed at start, where MaxBackends
||| = max_connections + autovacuum_worker_slots + max_worker_processes + max_wal_senders + 2. No transaction has a cap
||| of its own: one transaction may fill the whole table, and every other transaction that then needs an entry fails
||| with 53200 "out of shared memory" (measured on PostgreSQL 19.0 at max_locks_per_transaction 64, 76 backends: one
||| transaction takes 4,864 = 64 x 76 advisory locks and fails at 4,865; a 47-lock call beside a 4,850-lock one fails).
|||
||| What a call puts in it: each advisory lock its lock statement takes is one entry; a row lock is none (heapam.c
||| heap_lock_tuple keeps it in the tuple's header, xmax or a MultiXact; an entry exists only while a waiter queues
||| on it), and PostgreSQL never escalates row locks to a relation lock: 200,000 rows locked FOR UPDATE and 100,000
||| updated in one transaction hold the same five entries as one row (AxLockTableShared). The "escalation" of the
||| 13 December load was grizzle v1's own: its escalating borrow function took a kind's lock exclusive in place of
||| keys past a call's budget, so every loader of that kind ran one at a time (6,295 s waited). Here no call
||| escalates: a call's footprint is a linear function of its input sizes (`Footprint`), each call is admitted only
||| with the proof that it fits its share (`Fits`), and a batch is packed into calls that each carry that proof
||| (`pack`), or refused when one row alone cannot fit (`NoRowFits`).
|||
||| The share. A transaction's share is max_locks_per_transaction: if every backend holds at most its share, the table
||| never fills (`sharesFit`), so no call of any session meets 53200 whatever the others do. The bound is the table's
||| own, never a tuned number: a server read at the handshake answers it.
module Grizzle.LockTable

import Data.Fin
import Data.Nat
import Data.Vect
import Data.Vect.Quantifiers

%default total

------------------------------------------------------------------------------------------------------------------------
-- The table and its shares

||| The server's lock table, as the handshake reads it: max_locks_per_transaction, and the backends the table is
||| sized for (MaxBackends + max_prepared_transactions). PostgreSQL refuses a max_locks_per_transaction below 10
||| (guc_tables.c), so a share is never empty.
public export
record LockTable where
  constructor MkLockTable
  locksPerTransaction : Nat
  backends : Nat
  0 atLeastTen : LTE 10 locksPerTransaction

||| NLOCKENTS: the entries the table holds, every backend's together.
public export
capacity : LockTable -> Nat
capacity t = t.locksPerTransaction * t.backends

||| One transaction's share of the table.
public export
shareOf : LockTable -> Nat
shareOf t = t.locksPerTransaction

||| PostgreSQL's hard floor on max_locks_per_transaction (guc_tables.c).
public export
minShare : Nat
minShare = 10

||| The entries a write's transaction may hold beside its lock statement's advisory locks, whatever its sizes: its
||| transaction id's lock (lock.c XactLockTableInsert, held to its end once it writes), its virtual transaction id's
||| once another backend waits on it (moved out of its fast-path slot), and one held only while a statement runs, at
||| most one at a time (a tuple lock while it waits on a row, a speculative insertion's, a relation extension's). Its
||| relations' and indexes' weak locks take fast-path slots, not entries: PostgreSQL 19 sizes them from
||| max_locks_per_transaction (FastPathLockGroupsPerBackend groups of 16, keyed by the relation's oid), so a write
||| takes an entry for one only where more than 16 of its relations meet in one group.
public export
ownEntries : Nat
ownEntries = 3

||| The entries left in a transaction's share after reserving `reserved` fixed entries, with the proof their sum is the
||| share; or the proof `reserved` alone exceeds the share.
export
remainingShare : (share : Nat) -> (reserved : Nat) -> Either (LT share reserved) (rem : Nat ** reserved + rem = share)
remainingShare share reserved = case isLTE reserved share of
  Yes fits => Right (minus share reserved ** trans (plusCommutative reserved (minus share reserved)) (plusMinusLte reserved share fits))
  No over => Left (notLTEImpliesGT over)

||| The sum of a vector, by its own recursion (so `sharesFit` reduces by it).
public export
sum' : Vect k Nat -> Nat
sum' [] = 0
sum' (e :: es) = e + sum' es

||| Every backend at most at its share leaves the table room: the entries of k transactions, each at most b, are at
||| most k x b; at k = MaxBackends + max_prepared_transactions and b = max_locks_per_transaction that is NLOCKENTS.
export
0 sharesFit : (es : Vect k Nat) -> All (\e => LTE e b) es -> LTE (sum' es) (k * b)
sharesFit [] [] = LTEZero
sharesFit (e :: es) (p :: ps) = plusLteMonotone p (sharesFit es ps)

------------------------------------------------------------------------------------------------------------------------
-- A call's footprint

||| The entries one call's transaction takes, as a linear function of the sizes of what it scales with (its sized
||| sources: each relation input's rows, each split read's rows): `fixed` entries whatever its sizes (its own
||| transaction ids, the entries it holds while it waits or works, the catalogs a cache miss holds, its relations' and
||| indexes' locks, each whole-relation lock and each lock whose key is a scalar), and `perRow` entries per row of
||| each source.
public export
record Footprint (n : Nat) where
  constructor MkFootprint
  fixed : Nat
  perRow : Vect n Nat

||| A footprint over its sources, each named by an `s`: the i-th coefficient is per row of the i-th source.
public export
record Sourced (s : Type) where
  constructor MkSourced
  {sourceCount : Nat}
  sources : Vect sourceCount s
  footprint : Footprint sourceCount

||| A footprint of `fixed` entries and, per source, the entries one of its rows adds, in the list's order.
public export
sourced : (fixed : Nat) -> List (s, Nat) -> Sourced s
sourced fixed along = let (ss, per) = unzip (fromList along) in MkSourced ss (MkFootprint fixed per)

||| Each source with the entries one of its rows adds, in order.
public export
perSource : Sourced s -> List (s, Nat)
perSource sd = toList (zip sd.sources sd.footprint.perRow)

||| The dot product of the coefficients and the sizes.
public export
dot : Vect n Nat -> Vect n Nat -> Nat
dot [] [] = 0
dot (c :: cs) (r :: rs) = c * r + dot cs rs

||| A call's entries at its sources' sizes.
public export
entries : Footprint n -> Vect n Nat -> Nat
entries fp rows = fp.fixed + dot fp.perRow rows

||| Proof term: a call at these sizes fits its share. The only way to state a call to the lock table: minted by
||| `admit`, or by `pack` for each call of a batch.
public export
data Fits : (share : Nat) -> (fp : Footprint n) -> (rows : Vect n Nat) -> Type where
  MkFits : (0 within : LTE (entries fp rows) share) -> Fits share fp rows

||| A call admitted with its proof, or refused with what it would take: never sent to take more than its share.
public export
data Admission : (share : Nat) -> (fp : Footprint n) -> (rows : Vect n Nat) -> Type where
  Admitted : Fits share fp rows -> Admission share fp rows
  OverShare : (taking : Nat) -> (0 isEntries : taking = entries fp rows) -> (0 over : LT share taking)
           -> Admission share fp rows

||| Admit a call at its sizes, or refuse it.
export
admit : (share : Nat) -> (fp : Footprint n) -> (rows : Vect n Nat) -> Admission share fp rows
admit share fp rows = case isLTE (entries fp rows) share of
  Yes within => Admitted (MkFits within)
  No over => OverShare (entries fp rows) Refl (notLTEImpliesGT over)

||| Admit a call's fixed entries (before any row-scaled locks) against a share, or refuse it.
export
admitFixed : (share : Nat) -> (fixed : Nat) -> Admission share (MkFootprint fixed []) []
admitFixed share fixed = admit share (MkFootprint fixed []) []

------------------------------------------------------------------------------------------------------------------------
-- Packing a batch along one source

||| A footprint along the rows of one source, the others held at their sizes: `base` entries, `perRow` per row.
public export
record Axis where
  constructor MkAxis
  base : Nat
  perRow : Nat

||| The entries of a call of k rows along the axis.
public export
along : Axis -> Nat -> Nat
along a k = a.base + a.perRow * k

||| A batch of `rows` rows split into calls of at least one row each, every call within the share: the sizes of
||| its calls sum to the batch's by the index, so no row is lost or sent twice.
public export
data Chunks : (share : Nat) -> (a : Axis) -> (rows : Nat) -> Type where
  NoChunk : Chunks share a 0
  Chunk : (k : Nat) -> (0 nonEmpty : IsSucc k) -> (0 fits : LTE (along a k) share) -> Chunks share a rest
       -> Chunks share a (k + rest)

||| A batch packed to the share, or refused: one row alone takes more than the share, so no call can carry it.
public export
data Pack : (share : Nat) -> (a : Axis) -> (rows : Nat) -> Type where
  Packs : Chunks share a rows -> Pack share a rows
  NoRowFits : (0 over : LT share (along a 1)) -> Pack share a (S rows)

export
0 lteTrans : LTE a b -> LTE b c -> LTE a c
lteTrans LTEZero _ = LTEZero
lteTrans (LTESucc p) (LTESucc q) = LTESucc (lteTrans p q)

export
lteRefl : (n : Nat) -> LTE n n
lteRefl Z = LTEZero
lteRefl (S n) = LTESucc (lteRefl n)

export
0 minusLte : (c, r : Nat) -> LTE (minus r c) r
minusLte _ Z = LTEZero
minusLte Z (S r) = lteRefl (S r)
minusLte (S c) (S r) = lteSuccRight (minusLte c r)

export
0 multLteLeft : (c : Nat) -> LTE x y -> LTE (c * x) (c * y)
multLteLeft Z _ = LTEZero
multLteLeft (S c) p = plusLteMonotone p (multLteLeft c p)

||| Fewer rows take no more entries.
export
0 alongMonotone : (a : Axis) -> LTE j k -> LTE (along a j) (along a k)
alongMonotone a p = plusLteMonotoneLeft a.base (a.perRow * j) (a.perRow * k) (multLteLeft a.perRow p)

||| The most rows one call carries within the share: at least one, with its proof.
public export
data Cap : (a : Axis) -> (share : Nat) -> Type where
  MkCap : (cap : Nat) -> (0 nz : IsSucc cap) -> (0 fits : LTE (along a cap) share) -> Cap a share

-- The most rows (at least one, at most `k`) a call carries within the share, found by descending from `k`, given
-- that one row fits.
public export
capDown : (a : Axis) -> (share : Nat) -> (k : Nat) -> (0 one : LTE (along a 1) share) -> Cap a share
capDown a share Z one = MkCap 1 ItIsSucc one
capDown a share (S k) one = case isLTE (along a (S k)) share of
  Yes fits => MkCap (S k) ItIsSucc fits
  No _ => capDown a share k one

-- The calls of `r` rows at most `cap` each.
public export
chunksOf : (a : Axis) -> (share : Nat) -> (cap : Nat) -> (0 nz : IsSucc cap) -> (0 capFits : LTE (along a cap) share)
        -> (fuel : Nat) -> (r : Nat) -> (0 bounded : LTE r fuel) -> Chunks share a r
chunksOf _ _ _ _ _ _ Z _ = NoChunk
chunksOf _ _ _ _ _ Z (S _) LTEZero impossible
chunksOf a share cap nz capFits (S fuel) (S r) bounded = case isLTE (S r) cap of
  Yes small =>
    rewrite sym (plusZeroRightNeutral (S r)) in
      Chunk (S r) ItIsSucc (lteTrans (alongMonotone a small) capFits) NoChunk
  No big =>
    let 0 capLte = lteSuccLeft (notLTEImpliesGT big)
        0 split = trans (plusCommutative cap (minus (S r) cap)) (plusMinusLte cap (S r) capLte)
     in rewrite sym split in
          Chunk cap nz capFits (chunksOf a share cap nz capFits fuel (minus (S r) cap) (restBounded cap r fuel nz (fromLteSucc bounded)))
  where
    -- what is left after a call of `cap` rows, at least one, is at most `r` rows
    0 restBounded : (c : Nat) -> (r, f : Nat) -> IsSucc c -> LTE r f -> LTE (minus (S r) c) f
    restBounded (S c) r f ItIsSucc p = lteTrans (minusLte c r) p

||| Pack a batch along its axis: calls as large as the share allows, each with its proof, in input order; or the typed
||| refusal when one row cannot fit. Linear in the share at most (the largest call is found by descent from the least of
||| the batch and the share; a row costs at least one entry where it costs any).
public export
pack : (share : Nat) -> (a : Axis) -> (rows : Nat) -> Pack share a rows
pack share a Z = Packs NoChunk
pack share a (S r) = case isLTE (along a 1) share of
  No over => NoRowFits (notLTEImpliesGT over)
  Yes one =>
    let start = if a.perRow == 0 then S r else min (S r) share
     in case capDown a share start one of
          MkCap cap nz capFits => Packs (chunksOf a share cap nz capFits (S r) (S r) (lteRefl (S r)))

------------------------------------------------------------------------------------------------------------------------
-- From a footprint to its axis

||| The axis of a footprint along source `i`, the other sources at their sizes in `rows`.
public export
axisOf : (i : Fin n) -> Footprint n -> Vect n Nat -> Axis
axisOf i fp rows = MkAxis (entries fp (replaceAt i 0 rows)) (index i fp.perRow)

dotAlong : (i : Fin n) -> (cs, rows : Vect n Nat) -> (k : Nat)
        -> dot cs (replaceAt i k rows) = dot cs (replaceAt i 0 rows) + index i cs * k
dotAlong FZ (c :: cs) (_ :: rs) k =
  rewrite multZeroRightZero c in plusCommutative (c * k) (dot cs rs)
dotAlong (FS j) (c :: cs) (r :: rs) k =
  rewrite dotAlong j cs rs k in plusAssociative (c * r) (dot cs (replaceAt j 0 rs)) (index j cs * k)

||| A call of k rows of source `i` takes what its axis says.
export
0 entriesAlong : (i : Fin n) -> (fp : Footprint n) -> (rows : Vect n Nat) -> (k : Nat)
              -> entries fp (replaceAt i k rows) = along (axisOf i fp rows) k
entriesAlong i fp rows k =
  rewrite dotAlong i fp.perRow rows k in plusAssociative fp.fixed (dot fp.perRow (replaceAt i 0 rows)) (index i fp.perRow * k)

||| Each call of a packed batch as the call it is: source `i` at the call's rows, its proof that it fits its share.
export
calls : {i : Fin n} -> {fp : Footprint n} -> {rows : Vect n Nat} -> {share : Nat}
     -> Chunks share (axisOf i fp rows) r -> List (k : Nat ** Fits share fp (replaceAt i k rows))
calls NoChunk = []
calls (Chunk k _ fits rest) = (k ** fitsAt k fits) :: calls rest
  where
    fitsAt : (k : Nat) -> (0 _ : LTE (along (axisOf i fp rows) k) share) -> Fits share fp (replaceAt i k rows)
    fitsAt k p = MkFits (rewrite entriesAlong i fp rows k in p)

||| The rows of each call of a packed batch, in order; none where it was refused.
public export
chunkSizes : Pack share a rows -> List Nat
chunkSizes (Packs cs) = go cs
  where
    go : Chunks share a r -> List Nat
    go NoChunk = []
    go (Chunk k _ _ rest) = k :: go rest
chunkSizes (NoRowFits _) = []
