||| Position attributes (owner N-COMPUTED): an attribute the insert that adds a tuple stamps one past its group's
||| greatest, numbering each group's tuples 0, 1, 2, ... in insertion order. Check.Schema calls `checkPosition` for every
||| base attribute written as a position, with its relation's attributes, primary key and declared keys, and stores what
||| it accepts by relation and attribute.
|||
||| The position is the last attribute of its relation's primary key, after at least one attribute, its group: so the
||| primary key holds (group, position) and no two tuples of one group share a position, and the group's greatest is one
||| backward probe of the key's index. It is a natural. A migration that adds a position to stored tuples numbers each
||| group by its order: `unordered`, where no group may hold two tuples (the group is itself a key), or by another
||| attribute that, with the group, is a key, so each group's tuples are distinct by it and their order total.
module Grizzle.Check.Schema.Position

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Check.Schema.Verdict

%default total

||| How a migration numbers a group's stored tuples: none may share a group, or ascending by an attribute.
public export
data PositionOrder : Type where
  GroupUnordered : PositionOrder
  GroupOrderedBy : (attribute : String) -> PositionOrder

||| An admitted position attribute: its group (the primary key's attributes before it, in key order), its order, and
||| its `writing` node. Built only by checkPosition.
export
record PositionAttribute where
  constructor MkPositionAttribute
  group : NonEmpty String
  order : PositionOrder
  at : JsonPath

export
positionGroup : PositionAttribute -> NonEmpty String
positionGroup = (.group)

export
positionOrder : PositionAttribute -> PositionOrder
positionOrder = (.order)

export
positionAt : PositionAttribute -> JsonPath
positionAt = (.at)

||| The keys a layer's constraints declare over a relation, each its attributes: a key over all the relation's tuples (no
||| selection) of attribute terms alone (a key with an overlap term holds no two tuples at one instant only).
export
declaredKeysOn : List ConstraintDesc -> String -> List (NonEmpty String)
declaredKeysOn cs rel = concatMap one cs
  where
    attrs : List TermDesc -> Lookup (List String)
    attrs [] = Found []
    attrs (TermAttribute a :: ts) = mapLookup (a.text ::) (attrs ts)
    attrs (TermOverlap _ :: _) = Missing
    one : ConstraintDesc -> List (NonEmpty String)
    one c = case c.rule of
      RuleKey (MkSide r (MkNonEmpty t ts) []) => if r.text /= rel then [] else case attrs (t :: ts) of
        Found (a :: as) => [MkNonEmpty a as]
        _ => []
      _ => []

-- Whether some key lies within the given attributes.
keyWithin : List (NonEmpty String) -> List String -> Bool
keyWithin keys within = any (\k => all (\a => elem a within) (neToList k)) keys

||| The verdict of a base relation's position attribute: `attributes` every attribute the relation declares, `key` its
||| primary key, `declared` its declared keys' attributes, `at` the attribute's `writing` node.
export
checkPosition : (relation : QualName) -> (attribute : BaseAttributeDesc) -> (attributes : NonEmpty BaseAttributeDesc)
             -> (key : NonEmpty Name) -> (declared : List (NonEmpty String)) -> (at : JsonPath) -> PositionOrderDesc
             -> Verdict PositionAttribute
checkPosition rel attr attrs key declared at o =
  let refused : PositionRule -> Verdict PositionAttribute
      refused rule = declinedAt at (PositionRefused rel attr.name.text rule)
      name = attr.name.text
      keyNames = map (.text) (neToList key)
      group = takeWhile (/= name) keyNames
      keys = neMap (.text) key :: declared in
  if not (elem name keyNames) then refused PositionOutsideKey
  else if length group + 1 /= length keyNames then refused PositionNotLast
  else case attr.type of
    TypeScalar ScalarNatural => case group of
      [] => refused PositionGroupless
      (g :: gs) => case o of
        PositionUnordered => Accepted (MkPositionAttribute (MkNonEmpty g gs) GroupUnordered at)
        PositionBy b =>
          if b.text == name then declinedAt (at ++ [AtKey "order", AtKey "attribute"]) (PositionRefused rel name PositionByItself)
          else case findFirst (\a => a.name.text == b.text) (neToList attrs) of
            Missing => declinedAt (at ++ [AtKey "order", AtKey "attribute"]) (UnknownAttribute rel b.text NoNearest)
            Found _ => if keyWithin keys (b.text :: g :: gs)
                         then Accepted (MkPositionAttribute (MkNonEmpty g gs) (GroupOrderedBy b.text) at)
                         else declinedAt (at ++ [AtKey "order"]) (PositionRefused rel name (PositionByUnkeyed (MkNonEmpty g (gs ++ [b.text]))))
    _ => refused PositionNotNatural
