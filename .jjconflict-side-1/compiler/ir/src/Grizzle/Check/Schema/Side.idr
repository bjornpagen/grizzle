||| A constraint side's selection (the side's `where`): which rows of its relation the side names. Owner N-CONSTR.
|||
||| Contract with Check.Schema: `checkSelection` is called for every side whose `where` holds a conjunct, after its
||| relation resolved and before its terms are read; an Accepted Selection rides on the side (SelectedRows) into the
||| constraint that holds it, and a side carrying one is never a native FOREIGN KEY side (Check.Schema routes it to
||| SetWise). Declined: the constraint is refused with exactly these refusals and its terms are not read.
module Grizzle.Check.Schema.Side

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Check.Schema.Verdict

%default total

||| An admitted selection: the conjuncts that pick the side's rows.
public export
record Selection where
  constructor MkSelection
  conjuncts : NonEmpty ExprDesc

||| A side's selection over its relation, `at` the side's `where` node.
export
checkSelection : (relation : QualName) -> RelationDesc -> (at : JsonPath) -> NonEmpty ExprDesc -> Verdict Selection
checkSelection _ _ at _ = declinedAt at (NotImplemented "a constraint side's selection")
