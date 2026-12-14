||| A reader's cross-installation reads, resolved against the ONE checked catalog of what each publisher publishes: the
||| checker alone mints the proof that an occurrence reads exactly a published projection (its relation, every attribute
||| with its exact domain, a key of the projection when it binds one, the reading principal among its recipients), so a
||| read of another installation's private relation, or of a projection whose shape changed, does not check.
module Grizzle.Check.Published

import Decidable.Equality
import Data.List
import Grizzle.Base.Prelude
import Grizzle.Types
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

||| The occurrence reads exactly the published relation. Minted only by resolveRead.
export
data ResolvesPublished : Occurrence -> PublishedRelation -> Type where
  MkResolvesPublished : ResolvesPublished o p

public export
record ResolvedRead where
  constructor MkResolvedRead
  occurrence : Occurrence
  published : PublishedRelation
  0 resolves : ResolvesPublished occurrence published

||| The dependency a resolved read states: derived from the proof's occurrence, never hand-authored.
export
readDependency : ResolvedRead -> ReadDependency
readDependency r = Reads r.occurrence.publisher r.published

public export
publishedName : PublishedRelation -> QualName
publishedName (Publish _ _ _ ref) = relRefName ref

public export
publishedTo : PublishedRelation -> (RootName, UserName)
publishedTo (Publish r p _ _) = (r, p)

public export
publishedAttributes : PublishedRelation -> List Attribute
publishedAttributes (Publish _ _ _ (MkRelRef _ hd _)) = hd.attributes

-- Every name found, or Missing.
public export
foundAll : List (Lookup String) -> Lookup (List String)
foundAll [] = Found []
foundAll (Found x :: rest) = case foundAll rest of { Found xs => Found (x :: xs); Missing => Missing }
foundAll (Missing :: _) = Missing

public export
publishedKeys : PublishedRelation -> List (List String)
publishedKeys (Publish _ _ _ (MkRelRef _ hd keys)) = concatMap keyNames (neToList keys)
  where
    -- A key's attribute names, or none when a position lies past the heading (a malformed key binds nothing).
    keyNames : NonEmpty Nat -> List (List String)
    keyNames k = case foundAll (map (\i => case drop i hd.attributes of { (a :: _) => Found a.attributeName; [] => Missing }) (neToList k)) of
      Found ns => [ns]
      Missing => []

public export
sameSet : List String -> List String -> Bool
sameSet a b = andB (all (\x => elem x b) a) (all (\x => elem x a) b)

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
                      Found b => if (b.attributeTy == a.attributeTy) then [] else [a.attributeName]
                      Missing => [a.attributeName]) (neToList o.attributes)
        in case wrong of
          (w :: ws) => Declined (neMap (\x => refuseAt at (PublishedDomainChanged reader publisher rel x)) (MkNonEmpty w ws))
          [] => if orB (null o.usedKey) (any (sameSet o.usedKey) (publishedKeys p))
                  then Accepted (MkResolvedRead o p MkResolvesPublished)
                  else declinedAt at (PublishedKeyUnused reader publisher rel)
