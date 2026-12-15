||| An existence test of the left row's own row collapses (Opt OwnRowTest) only under its evidence, OwnRow, whose
||| constructor takes the closure's proof that the test's atom is one row with an atom of the left region (SameRow: one
||| relation of distinct rows, a key's columns in one class); with no such proof the evidence is not written, so no
||| correlation short of a whole key, and no atom that may hold a row twice, collapses a test.
module OwnRowUnwritable

import Grizzle.Types
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Analysis.Closure
import Grizzle.Opt.Rewrite

%default total

-- The control: the evidence with the closure's proof.
ownRowWith : {0 q : SomeRel r} -> {0 at : RegionAt {r} q q} -> {0 x, y : AtomAt {r} q at}
          -> Proj {r} lc (attributes rh) -> (0 same : SameRow {r} q at x y) -> OwnRow {r} lc rh
ownRowWith row same = MkOwnRow row same

-- The evidence with no proof that the atom is the left row's own row.
failing "Mismatch between: (0 _ : SameRow ?q ?at ?x ?y) -> OwnRow lc ?rh and OwnRow lc rh."
  ownRowWithout : Proj {r} lc (attributes rh) -> OwnRow {r} lc rh
  ownRowWithout row = MkOwnRow row
