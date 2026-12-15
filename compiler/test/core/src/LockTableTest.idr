||| Grizzle.LockTable: a call to the lock table is stated only with its proof that it fits its share, and a batch packs
||| into calls that each carry one. Building the module is the check: the facts below are equalities the checker
||| decides by evaluation, and the bug is a program it refuses.
module LockTableTest

import Data.Fin
import Data.Nat
import Data.Vect
import Grizzle.LockTable

%default total

-- The loader's shape of 13 December, at the gate's max_locks_per_transaction (64): a call holds 17 entries of its
-- own (2 transaction ids, 7 held while waiting or working, 8 catalogs at once) and 7 advisory locks per document
-- (documents cost 5 to 7 keys; the most is the bound).
loader : Axis
loader = MkAxis 17 7

-- Control: the most documents one call carries at share 64: 17 + 7 x 6 = 59 entries.
sixDocuments : Chunks 64 LockTableTest.loader 6
sixDocuments = Chunk 6 ItIsSucc (lteReflectsLTE _ _ Refl) NoChunk

-- bug B16 (control sixDocuments): v1 sent a loader call past its share and escalated it to its kind's exclusive lock
-- (__borrow_escalating), so every loader of the kind ran one at a time (13 Dec 2026: 6,295 s waited, a call up to
-- 10.1 s). A call is a chunk carrying its proof that it fits: seven documents (66 entries) cannot be written.
failing "Mismatch between: True and False"
  sevenDocuments : Chunks 64 LockTableTest.loader 7
  sevenDocuments = Chunk 7 ItIsSucc (lteReflectsLTE _ _ Refl) NoChunk

-- Twenty documents pack into calls of 6, 6, 6 and 2, in order.
0 twentyDocuments : chunkSizes (pack 64 LockTableTest.loader 20) = [6, 6, 6, 2]
twentyDocuments = Refl

-- A batch that fits whole is one call.
0 fiveDocuments : chunkSizes (pack 64 LockTableTest.loader 5) = [5]
fiveDocuments = Refl

-- An empty batch is no call.
0 noDocuments : chunkSizes (pack 64 LockTableTest.loader 0) = []
noDocuments = Refl

-- A row of 50 locks beside 17 of the call's own passes a share of 64: refused, never sent.
refusedRow : Pack 64 (MkAxis 17 50) 3 -> Bool
refusedRow (NoRowFits _) = True
refusedRow (Packs _) = False

0 oneRowCannotFit : refusedRow (pack 64 (MkAxis 17 50) 3) = True
oneRowCannotFit = Refl

-- A call's footprint over two sources (a relation input of 3 locks a row, a split read of 1 a row) is its axis along
-- either: along the input, with the read's 10 rows held, 17 + 10 + 3 k.
twoSources : Footprint 2
twoSources = MkFootprint 17 [3, 1]

0 axisAlongInput : axisOf FZ LockTableTest.twoSources [4, 10] = MkAxis 27 3
axisAlongInput = Refl

0 admittedAt : entries LockTableTest.twoSources [4, 10] = 39
admittedAt = Refl
