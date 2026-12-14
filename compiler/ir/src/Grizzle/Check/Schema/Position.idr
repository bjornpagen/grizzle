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
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Desc.Located
import Grizzle.Check.Schema.Verdict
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
||| at its place `orderAt` (in that constraint's `writing`).
export
checkPosition : (relation : QualName) -> (heading : (Heading r)) -> (keys : NonEmpty (NonEmpty Nat)) -> (column : Nat)
             -> (at : At w) -> (o : PositionOrderDesc) -> (orderAt : At o) -> Verdict PositionAt
checkPosition relation heading keys column at o orderAt =
  let name = case colAt heading column of { Found a => attrNameText (attributeName a); Missing => show column }
      primary = neHead keys
      natural = case colAt heading column of { Found a => attributeTy a == TyNatural; Missing => False }
      refused = \rule => the (Verdict PositionAt) (declinedAt at (PositionRefused relation name rule)) in
  if not (elem column (neToList primary)) then refused PositionOutsideKey
  else case initLast primary of
    (group, lastCol) =>
      if lastCol /= column then refused PositionNotLast
      else if not natural then refused PositionNotNatural
      else case group of
        [] => refused PositionGroupless
        (g :: gs) => ordered o orderAt name g gs
  where
    nameAt : Nat -> String
    nameAt p = case colAt heading p of { Found a => attrNameText (attributeName a); Missing => show p }

    ordered : (o' : PositionOrderDesc) -> At o' -> String -> Nat -> List Nat -> Verdict PositionAt
    ordered PositionUnordered _ _ g gs = Accepted (MkPositionAt (MkNonEmpty g gs) UnorderedAt)
    ordered (PositionBy b) oa name g gs = case posOf heading b.text of
      Missing => declinedAt (positionByAttribute oa) (UnknownAttribute relation b.text NoNearest)
      Found bp =>
        if bp == column then declinedAt (positionByAttribute oa) (PositionRefused relation name PositionByItself)
        else let within = bp :: g :: gs in
          if any (\k => all (\kc => elem kc within) (neToList k)) (neToList keys)
            then Accepted (MkPositionAt (MkNonEmpty g gs) (OrderedAt bp))
            else declinedAt oa
                   (PositionRefused relation name (PositionByUnkeyed (MkNonEmpty (nameAt g) (map nameAt gs ++ [b.text]))))
------------------------------------------------------------------------------------------------------------------------
-- The stamp
------------------------------------------------------------------------------------------------------------------------

||| An inserted row's position: its group's top before the statement, plus one, plus its ordinal (from 0) among the
||| statement's rows of its group.
export
stamp : (top : SqlExpr 0 NotNull) -> (ordinal : SqlExpr 0 NotNull) -> SqlExpr 0 NotNull
stamp top ordinal = EBinOp OpAdd (EBinOp OpAdd top (ELit (LitInt 1))) ordinal
