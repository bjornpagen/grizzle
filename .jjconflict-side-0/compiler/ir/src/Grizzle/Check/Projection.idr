||| One ordered projection decision for the importing checker and the migration planner.
module Grizzle.Check.Projection

import Data.List.Elem
import Data.List.Quantifiers
import Decidable.Equality
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Encoding.Sha256
import Grizzle.Types
import Grizzle.Name
import Grizzle.TypeSpelling
import Grizzle.Desc.Interface

%default total

public export
data Difference
  = MissingColumn String
  | ChangedType String TypeSpelling TypeSpelling
  | ChangedKeys
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
  | OtherPublication
  | WrongRecipient

-- Resolve each key by name in its own heading. Inserting a column before a key changes ordinals, never the key.
refKeyNames : PublishedRef -> Lookup (List (List String))
refKeyNames (MkPublishedRef _ h ks) =
=======
  | ChangedDefinition
  | WrongRecipient

-- Resolve each key by name in its own heading. Inserting a column before a key changes ordinals, never the key.
export
keyNames : PublishedRelation -> Lookup (List (List String))
keyNames (Publish _ _ _ (MkPublishedRef _ h ks)) =
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  collect names (neToList ks)
  where
    collect : (a -> Lookup b) -> List a -> Lookup (List b)
    collect f [] = Found []
    collect f (x :: xs) = case f x of
      Missing => Missing
      Found y => mapLookup (y ::) (collect f xs)

    names : NonEmpty Nat -> Lookup (List String)
    names k =
      let ns = neToList k in
      if mapSize (mapFromList (map (\n => (n, ())) ns)) == length ns
         then collect (\i => mapLookup (attrNameText . columnName) (indexList i h)) ns
         else Missing

-- A projection preserves attribute order and exact scalar types, including named refinements and their schema.
data Columns : List PublishedColumn -> List PublishedColumn -> Type where
  Done : Columns [] ys
  Keep : (0 same : (x == y) = True) -> (0 rest : Columns xs ys) -> Columns (x :: xs) (y :: ys)
  Skip : (0 rest : Columns xs ys) -> Columns xs (y :: ys)

public export
data Match : Type -> (0 claim : Type) -> Type where
  Fits : (0 prf : claim) -> Match err claim
  Differs : err -> Match err claim

columns : (xs, ys : List PublishedColumn) -> Match Difference (Columns xs ys)
columns [] _ = Fits Done
columns (x :: _) [] = Differs (MissingColumn (attrNameText x.columnName))
columns (x :: xs) (y :: ys) = case checkBool (x.columnName == y.columnName) of
  IsFalse _ => case columns (x :: xs) ys of
    Fits ok => Fits (Skip ok)
    Differs e => Differs e
  IsTrue _ => case checkBool (x == y) of
    IsFalse _ => Differs (ChangedType (attrNameText x.columnName) x.columnType y.columnType)
    IsTrue same => case columns xs ys of
      Fits ok => Fits (Keep same ok)
      Differs e => Differs e

-- The reader may choose any offered key. Order within that key is significant.
data Keys : Lookup (List (List String)) -> Lookup (List (List String)) -> Type where
  Preserved : (0 included : All (\k => Elem k ks) req) -> Keys (Found req) (Found ks)

keys : (want, held : Lookup (List (List String))) -> Match Difference (Keys want held)
keys (Found req) (Found ks) = case All.all (\k => isElem k ks) req of
  Yes included => Fits (Preserved included)
  No _ => Differs ChangedKeys
keys _ _ = Differs ChangedKeys

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
||| An offer's keys resolved by name in its heading.
export
keyNames : PublishedRelation -> Lookup (List (List String))
keyNames (Publish _ _ _ ref) = refKeyNames ref

=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export
relationOf : PublishedRelation -> QualName
relationOf (Publish _ _ _ ref) = ref.refName

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
||| The publication a read names.
export
readRelation : PublishedRead -> QualName
readRelation (ReadOf _ _ ref) = ref.refName

headingOf : PublishedRelation -> List PublishedColumn
headingOf (Publish _ _ _ ref) = ref.refColumns

readHeading : PublishedRead -> List PublishedColumn
readHeading (ReadOf _ _ ref) = ref.refColumns

readKeyNames : PublishedRead -> Lookup (List (List String))
readKeyNames (ReadOf _ _ ref) = refKeyNames ref
=======
headingOf : PublishedRelation -> List PublishedColumn
headingOf (Publish _ _ _ ref) = ref.refColumns

definitionOf : PublishedRelation -> Digest
definitionOf (Publish _ _ d _) = d
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

public export
publishedTo : PublishedRelation -> (RootName, UserName)
publishedTo (Publish r p _ _) = (r, p)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
||| The consumer root and principal a read is made for.
public export
readBy : PublishedRead -> (RootName, UserName)
readBy (ReadOf r p _) = (r, p)

||| A read is served by an offer: the offer is made to the read's consumer principal, under the publication the read names,
||| and it holds every column the read reads at its exact domain, in its order, and every key the read binds. The offer's
||| definition digest is no part of it: whatever else the publication changes, a read it still serves is the same read.
export
data Projection : PublishedRead -> PublishedRelation -> Type where
  Projects : (0 recipient : readBy req = publishedTo pub) ->
             (0 name : readRelation req = relationOf pub) ->
             (0 attrs : Columns (readHeading req) (headingOf pub)) ->
             (0 unique : Keys (readKeyNames req) (keyNames pub)) -> Projection req pub

export
project : (req : PublishedRead) -> (pub : PublishedRelation) -> Match Difference (Projection req pub)
project req pub = case decEq (readBy req) (publishedTo pub) of
  No _ => Differs WrongRecipient
  Yes grant => case decEq (readRelation req) (relationOf pub) of
    No _ => Differs OtherPublication
    Yes n => case columns (readHeading req) (headingOf pub) of
      Differs e => Differs e
      Fits attrs => case keys (readKeyNames req) (keyNames pub) of
        Differs e => Differs e
        Fits ks => Fits (Projects grant n attrs ks)

||| Two reads are one read: the same consumer principal, publication, columns at their pins, and keys.
export
Eq PublishedRead where
  ReadOf r a (MkPublishedRef q h ks) == ReadOf s b (MkPublishedRef p i ls) = r == s && a == b && q == p && h == i && ks == ls
=======
export
data Projection : PublishedRelation -> PublishedRelation -> Type where
  Projects : (0 recipient : publishedTo req = publishedTo pub) ->
             (0 name : relationOf req = relationOf pub) ->
             (0 policy : (definitionOf req == definitionOf pub) = True) ->
             (0 attrs : Columns (headingOf req) (headingOf pub)) ->
             (0 unique : Keys (keyNames req) (keyNames pub)) -> Projection req pub

export
project : (req, pub : PublishedRelation) -> Match Difference (Projection req pub)
project req pub = case decEq (publishedTo req) (publishedTo pub) of
  No _ => Differs WrongRecipient
  Yes grant => case decEq (relationOf req) (relationOf pub) of
    No _ => Differs ChangedDefinition
    Yes n => case checkBool (definitionOf req == definitionOf pub) of
      IsFalse _ => Differs ChangedDefinition
      IsTrue d => case columns (headingOf req) (headingOf pub) of
        Differs e => Differs e
        Fits attrs => case keys (keyNames req) (keyNames pub) of
          Differs e => Differs e
          Fits ks => Fits (Projects grant n d attrs ks)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
