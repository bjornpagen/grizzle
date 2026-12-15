||| Compile-fail control for bug class B06 (FALLBACK: a lookup that answers a guess on a miss), its region-rows
||| instance: Plan.Rel's rowsIn looked each member of a region up by position (filterMapLookup over the closure's atoms,
||| then the correlated sets' visits) and dropped a member the lookup missed, so every relation an existence test adds,
||| which the closure does not hold, counted as one row, and the planner under-weighted every probe nested under a prefix
||| seek. A region at its width now holds one count for each of its relations (AtWidth's `counted`, a Vect of the
||| region's width, each a Counted naming how that member's rows are counted), and rowsIn reads a member's count by its
||| Fin: a region whose counts are fewer than its relations does not type-check. The block must fail with the error it
||| names, beside its control, the region with a count for every relation, which elaborates; the Idris gate builds this
||| module.
module CountControl

import Data.Vect
import Grizzle.Types
import Grizzle.Logical.Rel
import Grizzle.Analysis.Closure
import Grizzle.Check.Schema
import Grizzle.Analysis.Index
import Grizzle.Plan.Node
import Grizzle.Plan.Rel

%default total

||| The control: a region of `w` relations, each with its count.
countedRegion : {0 s : CheckedSchema} -> {0 ip : IndexPlan s} -> {0 q : SomeRel r} -> {0 at : RegionAt {r} q q}
              -> Vect w (RegionRel {r} ip fv w) -> Vect w (Counted {r} q at) -> AtWidth {r} ip fv (Counted {r} q at) w
countedRegion rels counts = MkAtWidth rels counts [] [] []

-- bug B06 (control countedRegion): a region member with no count (Plan.Rel rowsIn's filterMapLookup dropping a relation an existence test adds, so it counted as one row)
failing "Mismatch between: w and S w."
  uncounted : {0 s : CheckedSchema} -> {0 ip : IndexPlan s} -> {0 q : SomeRel r} -> {0 at : RegionAt {r} q q}
            -> Vect (S w) (RegionRel {r} ip fv (S w)) -> Vect w (Counted {r} q at) -> AtWidth {r} ip fv (Counted {r} q at) (S w)
  uncounted rels counts = MkAtWidth rels counts [] [] []
