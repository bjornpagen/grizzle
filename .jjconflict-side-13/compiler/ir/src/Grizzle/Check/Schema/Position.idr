||| A position attribute (one past its group's greatest, stamped by the insert). Owner N-COMPUTED.
|||
||| Contract with Check.Schema: `checkPosition` is called for every base attribute written as a position, `at` its
||| `writing` node, with its relation's attributes and key; an Accepted PositionAttribute is stored in the checked
||| schema (Check.Schema.positionAttributes, by relation and attribute).
module Grizzle.Check.Schema.Position

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Check.Schema.Verdict

%default total

||| An admitted position attribute and the order that numbers its group.
public export
record PositionAttribute where
  constructor MkPositionAttribute
  order : PositionOrderDesc

export
checkPosition : (relation : QualName) -> (attribute : BaseAttributeDesc) -> (attributes : NonEmpty BaseAttributeDesc)
             -> (key : NonEmpty Name) -> (at : JsonPath) -> PositionOrderDesc -> Verdict PositionAttribute
checkPosition _ _ _ _ at _ = declinedAt at (NotImplemented "a position attribute")
