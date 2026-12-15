<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A position attribute (one past its group's greatest, stamped by the insert). Owner N-COMPUTED.
|||
||| Contract with Check.Schema: `checkPosition` is called for every base attribute written as a position, `at` its
||| `writing` node, with its relation's attributes and key; an Accepted PositionAttribute is stored in the checked
||| schema (Check.Schema.positionAttributes, by relation and attribute).
module Grizzle.Check.Schema.Position

=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| Position attributes (owner N-COMPUTED): a natural column the insert adding a tuple stamps one past its group's
||| greatest, numbering each group's tuples 0, 1, 2, ... in insertion order (Logical.Position's stamp).
|||
||| The position is the last column of its relation's primary key, after at least one column, its group: so the primary
||| key holds (group, position), no two tuples of one group share a position, and the group's greatest is one backward
||| probe of the key's index. A migration that adds a position to stored tuples numbers each group by its order:
||| `unordered`, where no group may hold two tuples, or by another column that, with the group, is a key, so each group's
||| tuples are distinct by it and their order total. `checkPosition` resolves the group and the order ONCE to heading
||| positions, reading the keys the catalogue gives it (the primary key first, then every declared key), never the
||| description's constraints; the catalogue mints its PositionSpec s r from the PositionAt.
module Grizzle.Check.Schema.Position

import Data.List
import Data.List1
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
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Check.Schema.Verdict
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c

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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Logical.Sql

%default total

||| How a migration numbers a group's stored tuples: none may share a group, or ascending by a column (its heading
||| position).
public export
data PositionOrderAt = UnorderedAt | OrderedAt Nat

||| A position's group (the heading positions of the primary key's columns before it, in key order) and its order.
public export
record PositionAt where
  constructor MkPositionAt
  group : NonEmpty Nat
  order : PositionOrderAt

-- A non-empty list's elements but its last, and its last.
initLast : NonEmpty a -> (List a, a)
initLast (MkNonEmpty x xs) = go x xs
  where
    go : a -> List a -> (List a, a)
    go x [] = ([], x)
    go x (y :: ys) = let (i, l) = go y ys in (x :: i, l)

-- The heading's column at a position: its name and type.
colAt : (Heading r) -> Nat -> Lookup (Attribute r)
colAt h p = indexList p (attributes h)

-- The position of a column by name.
posOf : (Heading r) -> String -> Lookup Nat
posOf h n = go 0 (attributes h)
  where
    go : Nat -> List (Attribute r) -> Lookup Nat
    go _ [] = Missing
    go i (a :: as) = if attrNameText (attributeName a) == n then Found i else go (S i) as

||| The verdict of a position column (heading position `column`) of `relation`: `keys` its keys as heading positions,
||| the primary key first, then each declared key; `at` its `writing` node; `o` the order its owning constraint states,
||| at `orderAt` (that constraint's `writing` node).
export
checkPosition : (relation : QualName) -> (heading : (Heading r)) -> (keys : NonEmpty (NonEmpty Nat)) -> (column : Nat)
             -> (at : JsonPath) -> (orderAt : JsonPath) -> PositionOrderDesc -> Verdict PositionAt
checkPosition relation heading keys column at orderAt o =
  let name = case colAt heading column of { Found a => attrNameText (attributeName a); Missing => show column }
      primary = neHead keys
      natural = case colAt heading column of { Found a => attributeTy a == TyNatural; Missing => False }
      refused = \rule => the (Verdict PositionAt) (declinedAt at (PositionRefused relation name rule))
      byAt = orderAt ++ [AtKey "order", AtKey "attribute"] in
  if not (elem column (neToList primary)) then refused PositionOutsideKey
  else case initLast primary of
    (group, lastCol) =>
      if lastCol /= column then refused PositionNotLast
      else if not natural then refused PositionNotNatural
      else case group of
        [] => refused PositionGroupless
        (g :: gs) => case o of
          PositionUnordered => Accepted (MkPositionAt (MkNonEmpty g gs) UnorderedAt)
          PositionBy b => case posOf heading b.text of
            Missing => declinedAt byAt (UnknownAttribute relation b.text NoNearest)
            Found bp =>
              if bp == column then declinedAt byAt (PositionRefused relation name PositionByItself)
              else let within = bp :: g :: gs in
                if any (\k => all (\kc => elem kc within) (neToList k)) (neToList keys)
                  then Accepted (MkPositionAt (MkNonEmpty g gs) (OrderedAt bp))
                  else declinedAt (orderAt ++ [AtKey "order"])
                         (PositionRefused relation name (PositionByUnkeyed (MkNonEmpty (nameAt g) (map nameAt gs ++ [b.text]))))
  where
    nameAt : Nat -> String
    nameAt p = case colAt heading p of { Found a => attrNameText (attributeName a); Missing => show p }

------------------------------------------------------------------------------------------------------------------------
-- The stamp
------------------------------------------------------------------------------------------------------------------------

||| An inserted row's position: its group's top before the statement, plus one, plus its ordinal (from 0) among the
||| statement's rows of its group.
export
stamp : (top : SqlExpr 0 NotNull) -> (ordinal : SqlExpr 0 NotNull) -> SqlExpr 0 NotNull
stamp top ordinal = EBinOp OpAdd (EBinOp OpAdd top (ELit (LitInt 1))) ordinal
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
