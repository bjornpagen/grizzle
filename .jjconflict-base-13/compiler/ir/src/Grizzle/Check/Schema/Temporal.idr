||| A constraint side's temporal (overlap) terms. Owner N-TEMPORAL.
|||
||| Contract with Check.Schema: `checkTemporalTerms` is called for every side (its selection admitted, or none) whose
||| terms hold an overlap term, `at` the side's `terms` node; an Accepted TemporalSide's `sideColumns` are the side's
||| columns, in the side's order, and the side carries it (WithOverlap) into its constraint, which is never a native
||| FOREIGN KEY side (Check.Schema routes it to SetWise; a declared key receives it in Keys.declaredKey).
module Grizzle.Check.Schema.Temporal

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Check.Schema.Verdict

%default total

||| An admitted temporal side: its columns in the side's order, and the indices (in that order) of its overlap terms.
public export
record TemporalSide where
  constructor MkTemporalSide
  columns : NonEmpty SideColumn
  overlaps : NonEmpty Nat

||| The side's columns, as Check.Schema reads them.
export
sideColumns : TemporalSide -> NonEmpty SideColumn
sideColumns = (.columns)

export
checkTemporalTerms : (relation : QualName) -> RelationDesc -> (at : JsonPath) -> NonEmpty TermDesc -> Verdict TemporalSide
checkTemporalTerms _ _ at _ = declinedAt at (NotImplemented "a temporal (overlap) term")
