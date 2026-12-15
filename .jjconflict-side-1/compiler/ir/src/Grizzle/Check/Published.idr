||| A reader's cross-installation reads, resolved against the ONE checked catalog of what each publisher publishes: the
||| checker alone mints the proof that an occurrence reads exactly a published projection (its relation, every attribute
||| with its exact domain, a key of the projection when it binds one, the reading principal among its recipients), so a
||| read of another installation's private relation, or of a projection whose shape changed, does not check.
module Grizzle.Check.Published

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Encoding.Sha256
import Grizzle.Refusal
import Grizzle.Name
import Grizzle.Logical.Rel
import Grizzle.Desc.Interface
import Grizzle.Check.Schema.Verdict

%default total

||| One read of another installation's relation in a bound query: the reading program and installation, the principal it
||| runs as, the publisher, the relation it names, each attribute it reads with the domain it reads it at, and the
||| attributes it binds by equality (empty: it binds none).
public export
record Occurrence where
  constructor MkOccurrence
  reader : DeclPath
  readerRoot : RootName
  principal : UserName
  publisher : RootName
  relation : QualName
  attributes : NonEmpty Attribute
  usedKey : List String

||| What one publisher publishes, as checked: never a union of versions.
public export
record TargetCatalog where
  constructor MkTargetCatalog
  publisher : RootName
  relations : List PublishedRelation

public export
targetCatalog : RootName -> List PublishedRelation -> TargetCatalog
targetCatalog = MkTargetCatalog

export
catalogPublisher : TargetCatalog -> RootName
catalogPublisher = (.publisher)

public export
publishedName : PublishedRelation -> QualName
publishedName (Publish _ _ _ ref) = relRefName ref

public export
publishedTo : PublishedRelation -> (RootName, UserName)
publishedTo (Publish r p _ _) = (r, p)

public export
publishedAttributes : PublishedRelation -> List Attribute
publishedAttributes (Publish _ _ _ (MkRelRef _ hd _)) = hd.attributes

-- The offer orders its keys. A caller can bind the same fields in any order.
projectRead : Occurrence -> PublishedRelation -> Lookup ReadProjection
projectRead o (Publish r who d (MkRelRef q full (MkNonEmpty pk rest))) =
  case mkHeading q (filter selected full.attributes) of
    AttributeTwice _ => Missing
    HeadingOk h => case o.usedKey of
      [] => Found (Requires r who d h Missing [])
      _ => case binds h pk of
        Found key => Found (Requires r who d h (Found key) [])
        Missing => mapLookup (\key => Requires r who d h Missing [key]) (alternate h rest)
  where
    selected : Attribute -> Bool
    selected a = elem a.attributeName o.usedKey || any (\x => x.attributeName == a.attributeName) (neToList o.attributes)

    position : String -> List Attribute -> Lookup Nat
    position _ [] = Missing
    position n (x :: xs) = if x.attributeName == n then Found 0 else mapLookup S (position n xs)

    rebase : Heading -> Nat -> Lookup Nat
    rebase h i = case indexList i full.attributes of
      Missing => Missing
      Found a => if elem a.attributeName o.usedKey then position a.attributeName h.attributes else Missing

    positions : Heading -> List Nat -> Lookup (List Nat)
    positions _ [] = Found []
    positions h (i :: is) = case rebase h i of
      Missing => Missing
      Found n => mapLookup (n ::) (positions h is)

    binds : Heading -> NonEmpty Nat -> Lookup (NonEmpty Nat)
    binds h (MkNonEmpty i is) =
      if length (nub o.usedKey) /= S (length is) then Missing
      else case rebase h i of
        Missing => Missing
        Found n => mapLookup (MkNonEmpty n) (positions h is)

    alternate : Heading -> List (NonEmpty Nat) -> Lookup (NonEmpty Nat)
    alternate _ [] = Missing
    alternate h (k :: ks) = case binds h k of
      Missing => alternate h ks
      Found key => Found key

||| The projection was computed from the occurrence and the one offer it resolved against.
export
data ResolvedRead : Type where
  CheckedRead : (o : Occurrence) -> (0 offer : PublishedRelation) -> (req : ReadProjection) ->
                (0 exact : projectRead o offer = Found req) -> ResolvedRead

export
readDependency : ResolvedRead -> ReadDependency
readDependency (CheckedRead o _ req _) = Reads o.publisher req

resolved : JsonPath -> (o : Occurrence) -> (p : PublishedRelation) -> Verdict ResolvedRead
resolved at o p with (projectRead o p) proof exact
  _ | Found req = Accepted (CheckedRead o p req exact)
  _ | Missing = declinedAt at (PublishedKeyUnused (userNameText o.readerRoot) (userNameText o.publisher) o.relation)

||| Resolve one occurrence against the publisher's checked catalog, refused at `at` naming both installations.
public export
resolveRead : (at : JsonPath) -> TargetCatalog -> (o : Occurrence) -> Verdict ResolvedRead
resolveRead at c o =
  let rel = o.relation
      reader = userNameText o.readerRoot
      publisher = userNameText o.publisher
  in if not (c.publisher == o.publisher) then declinedAt at (PrivateAcrossInstallations reader publisher rel)
  else case filter (\p => publishedName p == rel) c.relations of
    [] => declinedAt at (PrivateAcrossInstallations reader publisher rel)
    candidates => case filter (\p => publishedTo p == (o.readerRoot, o.principal)) candidates of
      [] => declinedAt at (NotARecipient reader (userNameText o.principal) publisher rel)
      (p :: _) =>
        let heading = publishedAttributes p
            wrong = concatMap (\a => case findFirst (\b => b.attributeName == a.attributeName) heading of
                      Found b => if eqScalarTy b.attributeTy a.attributeTy then [] else [a.attributeName]
                      Missing => [a.attributeName]) (neToList o.attributes)
        in case wrong of
          (w :: ws) => Declined (neMap (\x => refuseAt at (PublishedDomainChanged reader publisher rel x)) (MkNonEmpty w ws))
          [] => resolved at o p
