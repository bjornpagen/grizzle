||| A relation's keys: its primary key and each key the schema declares beside it, decided once while the schema is
||| checked and stored as fields of the relation's entry in the one checked catalogue (Check.Catalogue: its KeyEntry,
||| KeyEnforcer and uniques instantiate these types with the catalogue's own columns and declarations). Owner N-KEYS.
|||
||| Nothing here reads a description after the check, and nothing downstream decides a key again: which index enforces a
||| key (`enforcersOf`), what an inclusion's target is (`targetKeyOf`) and which UNIQUE constraints a relation needs
||| (`uniquesOf`) are each decided here, once, and read from the catalogue by every later phase.
|||
||| A declared key is admitted on the same terms as a primary key (KeySize.keyCheck: within 32 columns and the btree
||| entry, no attribute twice, no float, no text of no byte bound), over a base relation, or over a derived one only
||| where it holds its relation's own key's attributes (a superkey, implied by that key). A declared key need not lead
||| with its relation's lock group's key: its writers meet at its value (Analysis.Catalogue's secondary unique key).
||| A key over selected rows (a partial unique index) or over overlap terms (an exclusion constraint) is declined until
||| its DDL is built: admitted, nothing would enforce it. So every admitted key holds over every row.
module Grizzle.Check.Schema.Keys

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Check.Schema.Verdict
import Grizzle.Check.Schema.Resolved
import Grizzle.Check.Schema.KeySize

%default total

||| Which index a duplicate of a key meets first, decided once: the primary key's own; a UNIQUE of the key's own; or,
||| for a key holding another key's columns, that key's (whose index was created first, so PostgreSQL reports it).
public export
data Enforcer d = PrimaryIndex | OwnUnique | ImpliedByPrimary | ImpliedBy d

||| A declared key as the checker admitted it: its declaration and its columns in the key's order.
public export
record Keyed c d where
  constructor MkKeyed
  decl : d
  columns : NonEmpty c

||| What an inclusion dependency's target is in its relation: exactly the primary key's or a declared key's columns (in
||| any order); a key's columns and more (a superkey: a native reference onto a UNIQUE on exactly its columns where that
||| index fits, else checked at commit by probing the held key's own index); or no key's.
public export
data TargetKey d = OntoPrimary | OntoDeclared d | HoldsPrimary | HoldsDeclared d | NoKey

||| Why a UNIQUE constraint beside the primary key exists: a declared key needing an index of its own, or a native
||| reference onto exactly its columns.
public export
data UniqueSource d = DeclaredUnique d | ReferencedUnique d

||| A UNIQUE constraint a relation needs beside its primary key: its columns in its first source's order, and every
||| source, declared keys first. It is named by its first source's declaration (`<T>__<decl>__key`).
public export
record UniqueEntry c d where
  constructor MkUniqueEntry
  columns : NonEmpty c
  sources : NonEmpty (UniqueSource d)

||| The declaration a UNIQUE constraint is named by: its first source's.
export
uniqueName : UniqueEntry c d -> d
uniqueName u = case u.sources.neHead of
  DeclaredUnique d => d
  ReferencedUnique d => d

-- Whether every column of the first is a column of the second.
within : Eq c => NonEmpty c -> NonEmpty c -> Bool
within a b = all (\x => elem x (neToList b)) (neToList a)

-- Whether two keys state one column set (in any order).
sameColumns : Eq c => NonEmpty c -> NonEmpty c -> Bool
sameColumns a b = andB (within a b) (within b a)

-- Whether no column repeats.
distinct : Eq c => List c -> Bool
distinct [] = True
distinct (x :: xs) = andB (not (elem x xs)) (distinct xs)

||| Each declared key with the index that enforces it, in declaration order. A key whose columns hold another key's
||| (the primary key, or an earlier declared key with an index of its own) is implied by the first such key, which
||| emits no index of its own: the implying key's unique index refuses every row it would, and an extra index costs every
||| write one more btree insert. A key whose columns are the primary key's set is implied by the primary key.
export
enforcersOf : Eq c => (primary : NonEmpty c) -> List (Keyed c d) -> List (Keyed c d, Enforcer d)
enforcersOf pk ks = go [] ks
  where
    -- a key properly inside another
    properlyInside : NonEmpty c -> NonEmpty c -> Bool
    properlyInside small k = andB (within small k) (not (within k small))

    -- the indexed declared keys so far, newest first
    go : List (Keyed c d) -> List (Keyed c d) -> List (Keyed c d, Enforcer d)
    go _ [] = []
    go own (k :: rest) =
      if within pk k.columns then (k, ImpliedByPrimary) :: go own rest
      else case findFirst (\o => within o.columns k.columns) (reverse own) of
        Found o => (k, ImpliedBy o.decl) :: go own rest
        -- a later key properly inside this one makes it implied too: the later key is indexed, and this one is not
        Missing => case findFirst (\o => properlyInside o.columns k.columns) rest of
          Found o => (k, ImpliedBy o.decl) :: go own rest
          Missing => (k, OwnUnique) :: go (k :: own) rest

||| An inclusion dependency's target among its relation's keys. A target naming a column twice is no key's. A held key
||| (HoldsPrimary, HoldsDeclared) is a native reference where a btree entry over exactly the target fits (at most 32
||| columns, KeySize.probeIndexFits), its UNIQUE built by `uniquesOf`; else it is checked at commit by probing the held
||| key's own index (at most one row) and comparing the rest. Only NoKey with no fitting probe index is refused GZ0401.
export
targetKeyOf : Eq c => (primary : NonEmpty c) -> List (Keyed c d) -> (target : NonEmpty c) -> TargetKey d
targetKeyOf pk ks t =
  if not (distinct (neToList t)) then NoKey
  else if sameColumns pk t then OntoPrimary
  else case findFirst (\k => sameColumns k.columns t) ks of
    Found k => OntoDeclared k.decl
    Missing => if within pk t then HoldsPrimary
               else case findFirst (\k => within k.columns t) ks of
                 Found k => HoldsDeclared k.decl
                 Missing => NoKey

||| A relation's UNIQUE constraints beside its primary key: each declared key `enforcersOf` gives an index of its own,
||| then each target a native reference names that no such constraint already holds (`references`: each native
||| reference onto the relation with its target columns in its pairs' order), merged by column set, none on the primary
||| key's set (its own constraint).
export
uniquesOf : Eq c => (primary : NonEmpty c) -> List (Keyed c d, Enforcer d) -> (references : List (d, NonEmpty c))
         -> List (UniqueEntry c d)
uniquesOf pk enforced references =
  foldl add [] (filter (\(cs, _) => not (sameColumns cs pk))
                  (concatMap own enforced ++ map (\(r, cs) => (cs, ReferencedUnique r)) references))
  where
    own : (Keyed c d, Enforcer d) -> List (NonEmpty c, UniqueSource d)
    own (k, OwnUnique) = [(k.columns, DeclaredUnique k.decl)]
    own _ = []

    add : List (UniqueEntry c d) -> (NonEmpty c, UniqueSource d) -> List (UniqueEntry c d)
    add [] (cs, s) = [MkUniqueEntry cs (MkNonEmpty s [])]
    add (u :: us) (cs, s) =
      if sameColumns u.columns cs
        then { sources := MkNonEmpty u.sources.neHead (u.sources.neTail ++ [s]) } u :: us
        else u :: add us (cs, s)

||| A declared key's check: its columns as the side resolved them, sized as a primary key is, or its refusals. `rule` is
||| the key rule's node (the side's terms at `rule ++ [side, terms]`); `derivedKey` is the derived relation's own key's
||| attributes (Found), or Missing for a base relation.
export
declaredKey : (refinements : List RefinementDesc) -> (rule : JsonPath) -> (derivedKey : Lookup (NonEmpty String))
           -> ResolvedSide -> Verdict (NonEmpty SideColumn)
declaredKey rs rule derivedKey side =
  let sideAt = rule ++ [AtKey "side"]
      termsAt = sideAt ++ [AtKey "terms"]
      names = map (.attribute) (neToList side.columns)
      sizing = (keyCheck rs side.relation termsAt (neMap (\c => (c.attribute, Found c.type)) side.columns)).refusals
      scope = case (side.rows, side.terms) of
        (AllRows, AttributesOnly) => []
        (SelectedRows _, _) => [refuseAt (sideAt ++ [AtKey "where"]) (NotImplemented "a key over selected rows (a partial unique index)")]
        (AllRows, WithOverlap _) => [refuseAt termsAt (NotImplemented "a key over overlap terms (an exclusion constraint)")]
      placed = case derivedKey of
        Found own => if all (\k => elem k names) (neToList own) then []
                     else [refuseAt termsAt (NotImplemented "a declared key over a derived relation, beyond its own key's attributes")]
        Missing => []
  in case sizing ++ scope ++ placed of
       [] => Accepted side.columns
       (x :: xs) => Declined (MkNonEmpty x xs)
