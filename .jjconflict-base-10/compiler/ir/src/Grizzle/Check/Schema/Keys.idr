||| A declared key beside a relation's primary key. Owner N-KEYS. (KeySize sizes every key, and decides a key column
||| over a float, KeySize.floatKeyColumn, whose Accepted FloatKeyColumn the checked schema stores: floatKeyColumns.)
|||
||| Contract with Check.Schema:
||| - `declaredKey` is called for every key constraint whose side resolved, `rule` its rule's node; an Accepted
|||   DeclaredKey is stored in the checked schema (Check.Schema.declaredKeys) and
|||   given to Inclusion.inclusionTarget for every inclusion dependency of the description.
||| - Only `everywhereKey` turns a DeclaredKey into a ResolvedKey, the one type every functional dependency, key index and
|||   inclusion target reads (Check.Schema.resolvedKeys), so a key over selected rows can never be read as a key of
|||   its relation.
|||
||| A declared key is admitted on the same terms as a primary key (KeySize.keyCheck: within 32 columns and the btree
||| entry, no attribute twice, no float, no text of no byte bound), over a base relation, or over a derived one only
||| where it holds its relation's own key's attributes (a superkey, implied by that key). A declared key need not lead
||| with its relation's lock group's key: its writers meet at its value, which the concurrency analysis takes as the
||| key's own lock (Analysis.Catalogue: a secondary unique key, whose conflicts cross lock groups). A key over
||| selected rows (a partial unique index) or over overlap terms (an exclusion constraint) is declined until its DDL
||| is built: admitted, nothing would enforce it.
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

||| A key that holds over every row of its relation: its declaration (the relation's, for its primary key; the key
||| constraint's, for a declared key), its relation, and its attributes by position in the relation's declared
||| attribute order (columnNamesOf's), in the key's order.
public export
record ResolvedKey where
  constructor MkResolvedKey
  keyPath : DeclPath
  keyRelation : QualName
  keyColumns : NonEmpty Bits32

||| An admitted declared key: its constraint and its side.
public export
record DeclaredKey where
  constructor MkDeclaredKey
  path : DeclPath
  side : ResolvedSide

||| The declared key as a key of its relation: Found only when its side names every row by attributes alone.
export
everywhereKey : DeclaredKey -> Lookup ResolvedKey
everywhereKey k =
  if plainSide k.side then Found (MkResolvedKey k.path k.side.relation (neMap (.position) k.side.columns)) else Missing

-- Whether every column of the first is a column of the second.
within : NonEmpty Bits32 -> NonEmpty Bits32 -> Bool
within a b = all (\c => elem c (neToList b)) (neToList a)

||| Whether two keys state one column set (in any order).
export
sameColumns : NonEmpty Bits32 -> NonEmpty Bits32 -> Bool
sameColumns a b = andB (within a b) (within b a)

||| Whether the columns hold one of the keys' columns: a superkey of it (or that key itself), unique wherever it is.
export
holdsKeyOf : List (NonEmpty Bits32) -> NonEmpty Bits32 -> Bool
holdsKeyOf ks cols = any (\k => within k cols) ks

||| The keys of a relation, its primary key first, that PostgreSQL needs an index of their own for: the primary key, and
||| each later key whose columns hold no other key's columns and are not an earlier key's set. A key holding another's
||| columns is implied by it (the smaller key's unique index refuses every row the larger one would), so it emits no
||| index: an extra index costs every write one more btree insert, and enforces nothing new.
export
indexedKeys : NonEmpty (NonEmpty Bits32) -> NonEmpty (NonEmpty Bits32)
indexedKeys (MkNonEmpty pk rest) = MkNonEmpty pk (go [pk] rest)
  where
    -- a key properly inside k (its columns within k's, and fewer)
    properlyInside : NonEmpty Bits32 -> NonEmpty Bits32 -> Bool
    properlyInside small k = andB (within small k) (not (within k small))

    go : List (NonEmpty Bits32) -> List (NonEmpty Bits32) -> List (NonEmpty Bits32)
    go _ [] = []
    go seen (k :: ks) =
      if orB (any (\s => within s k) seen) (any (\o => properlyInside o k) (pk :: rest))
        then go seen ks
        else k :: go (k :: seen) ks

export
declaredKey : (constraint : DeclPath) -> (refinements : List RefinementDesc) -> (rule : JsonPath) -> ResolvedSide
           -> Verdict DeclaredKey
declaredKey path rs rule side =
  let sideAt = rule ++ [AtKey "side"]
      termsAt = sideAt ++ [AtKey "terms"]
      rel = side.relation
      names = map (.attribute) (neToList side.columns)
      sizing = (keyCheck rs rel termsAt (neMap (\c => (c.attribute, Found c.type)) side.columns)).refusals
      rowsAndTerms = case (side.rows, side.terms) of
        (AllRows, AttributesOnly) => []
        (SelectedRows _, _) => [refuseAt (sideAt ++ [AtKey "where"]) (NotImplemented "a key over selected rows (a partial unique index)")]
        (AllRows, WithOverlap _) => [refuseAt termsAt (NotImplemented "a key over overlap terms (an exclusion constraint)")]
      overDerived = case side.desc.definition of
        DefinitionDerived _ _ =>
          if all (\k => elem k.text names) (neToList side.desc.key) then []
          else [refuseAt termsAt (NotImplemented "a declared key over a derived relation, beyond its own key's attributes")]
        DefinitionBase _ _ => []
  in case sizing ++ rowsAndTerms ++ overDerived of
       [] => Accepted (MkDeclaredKey path side)
       (x :: xs) => Declined (MkNonEmpty x xs)
