||| A feature checker's verdict on one construct of a description: accepted, carrying the construct's typed result, or
||| declined, carrying its refusals. Every feature module under Grizzle.Check.Schema answers in it, so Check.Schema
||| routes each construct to its module and stores what it accepts without reading the result's shape.
module Grizzle.Check.Schema.Verdict

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast

%default total

public export
data Verdict : Type -> Type where
  ||| The construct admitted, with what the checker resolved of it.
  Accepted : a -> Verdict a
  ||| The construct refused, each refusal at its node.
  Declined : NonEmpty Refusal -> Verdict a

||| A refusal at a node under `description`.
export
refuseAt : JsonPath -> RefusalKind -> Refusal
refuseAt p k = MkRefusal (InDescription p) k

||| A verdict of one refusal at the node.
export
declinedAt : JsonPath -> RefusalKind -> Verdict a
declinedAt p k = Declined (MkNonEmpty (refuseAt p k) [])

export
verdictRefusals : Verdict a -> List Refusal
verdictRefusals (Accepted _) = []
verdictRefusals (Declined rs) = neToList rs

export
acceptedOf : Verdict a -> List a
acceptedOf (Accepted x) = [x]
acceptedOf (Declined _) = []

||| Every verdict accepted, their results in order; else every refusal of those declined, in order.
export
allAccepted : NonEmpty (Verdict a) -> Verdict (NonEmpty a)
allAccepted (MkNonEmpty x xs) = go x xs
  where
    go : Verdict a -> List (Verdict a) -> Verdict (NonEmpty a)
    go (Accepted a) [] = Accepted (MkNonEmpty a [])
    go (Declined r) [] = Declined r
    go v (y :: ys) = case (v, go y ys) of
      (Accepted a, Accepted (MkNonEmpty b bs)) => Accepted (MkNonEmpty a (b :: bs))
      (Accepted _, Declined r) => Declined r
      (Declined r, Accepted _) => Declined r
      (Declined (MkNonEmpty r rs), Declined (MkNonEmpty q qs)) => Declined (MkNonEmpty r (rs ++ q :: qs))

||| One attribute a constraint side names: its name, its position in its relation's heading (columnNamesOf's order) and
||| its type.
public export
record SideColumn where
  constructor MkSideColumn
  attribute : String
  position : Bits32
  type : TypeDesc
