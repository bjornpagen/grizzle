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
||| A key over selected rows of a base relation is admitted as a partial unique index (its relation's columns WHERE its
||| selection holds): it holds over the selected rows alone, so it is no key of the relation's every row and never stands
||| where one does (Check.Catalogue keeps it apart, PartialKeyOf). A key over overlap terms is an exclusion constraint.
module Grizzle.Check.Schema.Keys

import Grizzle.PgAxiom
import Data.List
import Data.List.Elem
import Decidable.Equality
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Desc.Located
import Grizzle.Check.Schema.Verdict
import Grizzle.Check.Schema.Resolved
import Grizzle.Check.Schema.Temporal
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

--------------------------------------------------------------------------------
-- Proofs: a key covered by a side, a side exactly an index's columns
--------------------------------------------------------------------------------

||| Every slot of the key is a slot of the side: one membership per key column, so a side covering a key is unique
||| wherever the key is (the side's relation is the key's: both are lists of one relation's columns).
public export
data Covers : (key : List c) -> (side : List c) -> Type where
  CoversNil : Covers [] side
  CoversCons : Elem k side -> Covers ks side -> Covers (k :: ks) side

||| No column twice.
public export
data Distinct : List c -> Type where
  DistinctNil : Distinct []
  DistinctCons : Not (Elem x xs) -> Distinct xs -> Distinct (x :: xs)

||| A side that is exactly an index's columns, in any order: no column twice, as many as the index has, each one of
||| the index's. By counting, the side is a bijection onto the index's columns, which is what PostgreSQL requires of
||| a FOREIGN KEY's referenced columns (42830 otherwise). An index on (a) never proves a side (a, b) exact.
public export
record ExactTarget (index : List c) (side : List c) where
  constructor MkExactTarget
  distinct : Distinct side
  sameLength : length side = length index
  into : Covers side index

||| Whether the key is covered by the side.
export
covers : DecEq c => (key : List c) -> (side : List c) -> Dec (Covers key side)
covers [] _ = Yes CoversNil
covers (k :: ks) side = case isElem k side of
  No no => No (\(CoversCons e _) => no e)
  Yes e => case covers ks side of
    Yes rest => Yes (CoversCons e rest)
    No no => No (\(CoversCons _ rest) => no rest)

||| Whether no column repeats.
export
distinctCols : DecEq c => (xs : List c) -> Dec (Distinct xs)
distinctCols [] = Yes DistinctNil
distinctCols (x :: xs) = case isElem x xs of
  Yes e => No (\(DistinctCons no _) => no e)
  No no => case distinctCols xs of
    Yes d => Yes (DistinctCons no d)
    No nd => No (\(DistinctCons _ d) => nd d)

||| Whether the side is exactly the index's columns.
export
exactTarget : DecEq c => (index : List c) -> (side : List c) -> Dec (ExactTarget index side)
exactTarget index side = case distinctCols side of
  No nd => No (\t => nd t.distinct)
  Yes d => case decEq (length side) (length index) of
    No nl => No (\t => nl t.sameLength)
    Yes l => case covers side index of
      No nc => No (\t => nc t.into)
      Yes c => Yes (MkExactTarget d l c)

||| What an inclusion dependency's target is among its relation's keys, with its proof: exactly the primary key's or
||| a declared key's columns (in any order); a key's columns and more (a superkey: a native reference where a UNIQUE on
||| exactly its columns exists, `nativeIndexOf`, else checked at commit by probing the held key's own index); or no
||| key's (GZ0401 where no index over it fits). A declared key is named by its membership in the relation's keys.
public export
data TargetKey : (primary : List c) -> (declared : List (Keyed c d)) -> (side : List c) -> Type where
  OntoPrimary : ExactTarget primary side -> TargetKey primary declared side
  OntoDeclared : (k : Keyed c d) -> Elem k declared -> ExactTarget (neToList k.columns) side -> TargetKey primary declared side
  HoldsPrimary : Covers primary side -> TargetKey primary declared side
  HoldsDeclared : (k : Keyed c d) -> Elem k declared -> Covers (neToList k.columns) side -> TargetKey primary declared side
  NoKey : TargetKey primary declared side

-- The first key of the list the predicate's proof holds for, with its membership.
firstWith : {0 p : Keyed c d -> Type} -> (ks : List (Keyed c d)) -> ((k : Keyed c d) -> Dec (p k))
         -> Lookup (k : Keyed c d ** (Elem k ks, p k))
firstWith [] _ = Missing
firstWith (k :: ks) f = case f k of
  Yes ev => Found (k ** (Here, ev))
  No _ => case firstWith ks f of
    Found (j ** (e, ev)) => Found (j ** (There e, ev))
    Missing => Missing

||| An inclusion dependency's target among its relation's keys, each answer with its proof. A side naming a column
||| twice is exactly no key and holds a key only as a set; it is never a native reference (`nativeIndexOf` refuses it).
export
targetKeyOf : DecEq c => (primary : NonEmpty c) -> (declared : List (Keyed c d)) -> (side : NonEmpty c)
           -> TargetKey (neToList primary) declared (neToList side)
targetKeyOf pk ks side =
  case exactTarget (neToList pk) (neToList side) of
    Yes t => OntoPrimary t
    No _ => case firstWith ks (\k => exactTarget (neToList k.columns) (neToList side)) of
      Found (k ** (e, t)) => OntoDeclared k e t
      Missing => case covers (neToList pk) (neToList side) of
        Yes c => HoldsPrimary c
        No _ => case firstWith ks (\k => covers (neToList k.columns) (neToList side)) of
          Found (k ** (e, c)) => HoldsDeclared k e c
          Missing => NoKey

-- Whether the first key's columns are all the second's (decided by `covers`, the one subset test).
within : DecEq c => NonEmpty c -> NonEmpty c -> Bool
within a b = case covers (neToList a) (neToList b) of { Yes _ => True; No _ => False }

-- Whether two keys state one column set.
sameColumns : DecEq c => NonEmpty c -> NonEmpty c -> Bool
sameColumns a b = andB (within a b) (within b a)

||| Each declared key with the index that enforces it, in declaration order. A key whose columns hold another key's
||| (the primary key, or an earlier declared key with an index of its own) is implied by the first such key, which
||| emits no index of its own: the implying key's unique index refuses every row it would, and an extra index costs every
||| write one more btree insert. A key whose columns are the primary key's set is implied by the primary key.
export
enforcersOf : DecEq c => (primary : NonEmpty c) -> List (Keyed c d) -> List (Keyed c d, Enforcer d)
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

||| A relation's UNIQUE constraints beside its primary key: each declared key `enforcersOf` gives an index of its own,
||| then each target a native reference names that no such constraint already holds (`references`: each native
||| reference onto the relation with its target columns in its pairs' order), merged by column set, none on the primary
||| key's set (its own constraint).
export
uniquesOf : DecEq c => (primary : NonEmpty c) -> List (Keyed c d, Enforcer d) -> (references : List (d, NonEmpty c))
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

||| The index a native FOREIGN KEY onto `side` references: the primary key's or a UNIQUE's of the relation whose
||| columns are exactly the side's (PostgreSQL references nothing else, 42830). Missing: no index enforces the reference,
||| so it is no native FOREIGN KEY, never a reference onto an index of fewer or more columns.
public export
data NativeIndex : (primary : List c) -> (uniques : List (UniqueEntry c d)) -> (side : List c) -> Type where
  ViaPrimary : ExactTarget primary side -> NativeIndex primary uniques side
  ViaUnique : (u : UniqueEntry c d) -> Elem u uniques -> ExactTarget (neToList u.columns) side -> NativeIndex primary uniques side

-- The first UNIQUE of the list exactly the side's columns, with its membership.
uniqueExactly : DecEq c => (us : List (UniqueEntry c d)) -> (side : List c)
             -> Lookup (u : UniqueEntry c d ** (Elem u us, ExactTarget (neToList u.columns) side))
uniqueExactly [] _ = Missing
uniqueExactly (u :: us) side = case exactTarget (neToList u.columns) side of
  Yes t => Found (u ** (Here, t))
  No _ => case uniqueExactly us side of
    Found (v ** (e, t)) => Found (v ** (There e, t))
    Missing => Missing

||| The enforcing index of a native reference onto `side`, with its proof.
export
nativeIndexOf : DecEq c => (primary : NonEmpty c) -> (uniques : List (UniqueEntry c d)) -> (side : NonEmpty c)
             -> Lookup (NativeIndex (neToList primary) uniques (neToList side))
nativeIndexOf pk us side = case exactTarget (neToList pk) (neToList side) of
  Yes t => Found (ViaPrimary t)
  No _ => case uniqueExactly us (neToList side) of
    Found (u ** (e, t)) => Found (ViaUnique u e t)
    Missing => Missing

-- Each column beside its term's place (a side has a column per term, in its order).
columnsAt : NonEmpty (t : TermDesc ** At t) -> NonEmpty SideColumn -> NonEmpty ((t : TermDesc ** At t), String, Lookup TypeDesc)
columnsAt (MkNonEmpty a as) (MkNonEmpty c cs) = MkNonEmpty (a, c.attribute, Found c.type) (zipWith (\x, y => (x, y.attribute, Found y.type)) as cs)

||| A declared key's check: its columns as the side resolved them, sized as a primary key is, or its refusals, each at its
||| place in the side (the side's own place, which it carries); `derivedKey` is the derived relation's own key's
||| attributes (Found), or Missing for a base relation.
export
declaredKey : (0 kl : KeyLimits) -> (refinements : List RefinementDesc) -> (derivedKey : Lookup (NonEmpty String))
           -> ResolvedSide -> Verdict (NonEmpty SideColumn)
declaredKey kl rs derivedKey side =
  let termsAt = sideTerms side.at
      termPlaces = withPlaces1 side.side.terms (places1 termsAt)
      names = map (.attribute) (neToList side.columns)
      sizing = (keyCheck kl rs side.relation termsAt (columnsAt termPlaces side.columns)).refusals
      rowsAndTerms = case (side.rows, side.terms) of
        (AllRows, AttributesOnly) => []
        -- a key over selected rows of a base relation: a partial unique index over its columns WHERE its selection holds
        -- (Ddl.Objects), unique among the selected rows alone. Over a derived relation, or beside an overlap or a
        -- predecessor term, no index states it yet
        (SelectedRows _, AttributesOnly) => case derivedKey of
          Missing => []
          Found _ => [refusePlaced (sideWhere side.at) (NotImplemented KeyOverSelectedRows)]
        (SelectedRows _, _) => [refusePlaced (sideWhere side.at) (NotImplemented KeyOverSelectedRows)]
        -- PostgreSQL holds one overlap term, last, after at least one equality column (WITHOUT OVERLAPS); its GiST index
        -- holds a non-range equality column by btree_gist's operator class, which every installation installs (Ddl.Alter
        -- InstallExtensions)
        (AllRows, WithOverlap t) => case (t.overlaps, length names) of
          (MkNonEmpty (o, (_ ** oa)) [], S (S n)) => if o == S n then []
            else [refusePlaced oa (NotImplemented KeyOverlapBeforeLast)]
          (MkNonEmpty _ [], _) => [refusePlaced termsAt (NotImplemented KeyOfOverlapAlone)]
          (MkNonEmpty _ ((_, (_ ** oa)) :: _), _) => [refusePlaced oa (NotImplemented KeyOfTwoOverlaps)]
        (AllRows, WithPredecessor _) => [refusePlaced termsAt (NotImplemented KeyOverPredecessors)]
      overDerived = case derivedKey of
        Found own => if all (\k => elem k names) (neToList own) then []
                     else [refusePlaced termsAt (NotImplemented DerivedKeyBeyondOwn)]
        Missing => []
  in case sizing ++ rowsAndTerms ++ overDerived of
       [] => Accepted side.columns
       (x :: xs) => Declined (MkNonEmpty x xs)
