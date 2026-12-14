||| What the checker's places need beside Grizzle.Desc.Located: a name of a sequence or a set (a key's attributes, a
||| principal's claims) is a leaf, encoded as its text, so `places` reaches each name's place (its own place stands at
||| the object holding the sequence, as every leaf's does).
module Grizzle.Check.Place

import Grizzle.Json
import Grizzle.Types
import Grizzle.Base.Prelude
import Grizzle.Refusal
import Grizzle.Desc.Ast
import public Grizzle.Desc.Located

%default total

export
Encoded Name where
  encoding n = JString n.text

||| An outcome over an expanded description, its refusals carried back to its author's nodes (Grizzle.Desc.Located's
||| `renumber`): one inside an inserted object to the author's node it stands for, any other past the objects inserted
||| before it.
export
carriedBack : List Insertion -> Outcome a -> Outcome a
carriedBack [] o = o
carriedBack ins (Refused rs) = Refused (neMap back rs)
  where
    back : Refusal -> Refusal
    back r = case r.at of
      InPlace p => { at := InPlace (renumber ins p) } r
      _ => r
carriedBack _ o = o

------------------------------------------------------------------------------------------------------------------------
-- Where a typed term stands: a node, or a term Check.Unfold spliced
------------------------------------------------------------------------------------------------------------------------

||| Where a term the typer reads stands: a node of the description, at its place; or a term of a program's rule after
||| Check.Unfold spliced its bound queries into it, at the path of the reader's node it was spliced into. A spliced term
||| is no node of the description (its leaves are renamed, its equalities made), so its refusals stand at that path
||| (InDescription) until ONE-WALK (R3) types each bound query once at its own declaration; every other term is a node.
-- R7: deleted at the cutover, after R3-UNFOLD step 5 (Spliced, step's segments and TermAt collapse to At).
public export
data TermAt : {0 a : Type} -> (0 x : a) -> Type where
  OnNode : At x -> TermAt x
  Spliced : JsonPath -> TermAt x

||| A refusal where a term stands.
export
refuseTerm : TermAt x -> RefusalKind -> Refusal
refuseTerm (OnNode a) k = refusePlaced a k
refuseTerm (Spliced p) k = MkRefusal (InDescription p) k

||| Where a term stands, as a path: an internal error's subject.
export
termPath : TermAt x -> JsonPath
termPath (OnNode a) = placedPath (placed a)
termPath (Spliced p) = p

||| A member of a term, by its step (a node's) and its member's name (a spliced term's).
export
step : (At x -> At y) -> List JsonSegment -> TermAt x -> TermAt y
step f _ (OnNode a) = OnNode (f a)
step _ segs (Spliced p) = Spliced (p ++ segs)

||| The places of a list's elements, wherever the list stands.
public export
data TermPlaces : List a -> Type where
  TNil : TermPlaces []
  TCons : TermAt x -> TermPlaces xs -> TermPlaces (x :: xs)

||| The places of a non-empty list's elements.
public export
data TermPlaces1 : Grizzle.Base.Prelude.NonEmpty a -> Type where
  TFirst : TermAt x -> TermPlaces xs -> TermPlaces1 (MkNonEmpty x xs)

fromPlaces : Places xs -> TermPlaces xs
fromPlaces PNil = TNil
fromPlaces (PCons a rest) = TCons (OnNode a) (fromPlaces rest)

splicedFrom : JsonPath -> Nat -> (xs : List a) -> TermPlaces xs
splicedFrom _ _ [] = TNil
splicedFrom p i (x :: xs) = TCons (Spliced (p ++ [AtIndex i])) (splicedFrom p (S i) xs)

||| The places of a list's elements.
export
termPlaces : Encoded a => {xs : List a} -> TermAt xs -> TermPlaces xs
termPlaces (OnNode a) = fromPlaces (places a)
termPlaces (Spliced p) = splicedFrom p 0 xs

||| The places of a non-empty list's elements.
export
termPlaces1 : Encoded a => {xs : Grizzle.Base.Prelude.NonEmpty a} -> TermAt xs -> TermPlaces1 xs
termPlaces1 {xs = MkNonEmpty y ys} (OnNode a) = case places1 a of
  PFirst p rest => TFirst (OnNode p) (fromPlaces rest)
termPlaces1 {xs = MkNonEmpty y ys} (Spliced p) = TFirst (Spliced (p ++ [AtIndex 0])) (splicedFrom p 1 ys)

||| A list's elements, each with where it stands.
export
withTermPlaces : (xs : List a) -> TermPlaces xs -> List (x : a ** TermAt x)
withTermPlaces [] TNil = []
withTermPlaces (x :: xs) (TCons a rest) = (x ** a) :: withTermPlaces xs rest

||| A non-empty list's elements, each with where it stands.
export
withTermPlaces1 : (xs : Grizzle.Base.Prelude.NonEmpty a) -> TermPlaces1 xs -> Grizzle.Base.Prelude.NonEmpty (x : a ** TermAt x)
withTermPlaces1 (MkNonEmpty x xs) (TFirst a rest) = MkNonEmpty (x ** a) (withTermPlaces xs rest)
