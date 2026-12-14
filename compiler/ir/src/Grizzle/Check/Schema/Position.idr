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
colAt : Heading -> Nat -> Lookup Attribute
colAt h p = indexList p (attributes h)

-- The position of a column by name.
posOf : Heading -> String -> Lookup Nat
posOf h n = go 0 (attributes h)
  where
    go : Nat -> List Attribute -> Lookup Nat
    go _ [] = Missing
    go i (a :: as) = if attributeName a == n then Found i else go (S i) as

||| The verdict of a position column (heading position `column`) of `relation`: `keys` its keys as heading positions,
||| the primary key first, then each declared key; `at` its `writing` node; `o` the order its owning constraint states,
||| at `orderAt` (that constraint's `writing` node).
export
checkPosition : (relation : QualName) -> (heading : Heading) -> (keys : NonEmpty (NonEmpty Nat)) -> (column : Nat)
             -> (at : JsonPath) -> (orderAt : JsonPath) -> PositionOrderDesc -> Verdict PositionAt
checkPosition relation heading keys column at orderAt o =
  let name = case colAt heading column of { Found a => attributeName a; Missing => show column }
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
    nameAt p = case colAt heading p of { Found a => attributeName a; Missing => show p }

------------------------------------------------------------------------------------------------------------------------
-- The stamp
------------------------------------------------------------------------------------------------------------------------

||| The greatest position a group holds before the statement, -1 for an empty group, as a one-row SELECT labelled
||| `label`: `SELECT COALESCE(max(position), -1) FROM table AS alias WHERE group1 = value1 AND ...`. `value` gives each
||| group column's value (the inserted row's). The primary key leads with the group and ends with the position, so
||| PostgreSQL answers the max by one backward probe of its index (MinMaxAggregate).
export
groupTop : CatalogRender -> (relation : QualName) -> (group : NonEmpty String) -> (position : String) -> (alias : SqlIdent)
        -> (label : SqlIdent) -> (value : String -> SqlExpr 0 NotNull) -> SelectStmt 0
groupTop cat relation group position alias label value =
  let col = \c => ECol alias (catAttribute cat c)
      eqs = neMap (\c => EBinOp OpEq (col c) (value c)) group
      top = ECoalesce (EAggNullable (AggUnary AggMax AggAll (col position) [])) (ECast (ELit (LitInt (-1))) (TyBuiltin TInt8)) in
  MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (singleton (SelectExpr top (Labelled label)))
      [FromTable (catTable cat relation) alias] (WhereExpr (conj eqs)) [] NoHaving)) [] NoLimit NoOffset
  where
    conj : NonEmpty (SqlExpr 0 NotNull) -> SqlExpr 0 NotNull
    conj (MkNonEmpty x xs) = foldl (EBinOp OpAnd) x xs

||| An inserted row's position: its group's top before the statement, plus one, plus its ordinal (from 0) among the
||| statement's rows of its group.
export
stamp : (top : SqlExpr 0 NotNull) -> (ordinal : SqlExpr 0 NotNull) -> SqlExpr 0 NotNull
stamp top ordinal = EBinOp OpAdd (EBinOp OpAdd top (ELit (LitInt 1))) ordinal
