||| The access half of a publication (XINST): a publisher's relation offered to a consumer principal is read by that
||| consumer only through the publisher's own Read policy for the principal, decided here, once, from the publisher's
||| typed views (Access.Views). The proof is what Check.Schema's ResolvesPublished takes beside its domain and key
||| checks, and what the provider projection (Ddl.Access) is built from, so no projection exists for columns or rows the
||| publisher's policy does not grant.
|||
||| The rule: the principal's Read policy on the relation grants every published column at every row (ViewRows
||| EveryRow). A claim-bound policy is refused: the consumer's session carries the consumer installation's claims,
||| never the publisher's, so no publisher claim binding could hold of it. A relation with no Read policy for the
||| principal, or a published column outside its grant, is refused as the read it would be (NoReadPolicy,
||| ReadOutsideView).
module Grizzle.Access.Published

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Access.Views

%default total

||| Proof that the publisher's views let principal `holder` read the published heading `h` (every attribute of it, of
||| its relation `h.relation`) at every row. Indexed by the published heading itself, so the projection built from it
||| (Ddl.Access) reads exactly that relation's exactly those columns. Minted only by `publishedWithin`.
export
data PublishedWithin : (0 views : PolicyViews) -> (holder : DeclPath) -> (h : Heading) -> Type where
  MkPublishedWithin : PublishedWithin views holder h

refuse : JsonPath -> DeclPath -> QualName -> AccessReason -> Outcome a
refuse at holder rel why =
  Refused (MkNonEmpty (MkRefusal (InDescription at) (AccessRefused holder (MkDeclPath DeclRelation rel) why)) [])

||| Decides one publication's heading against the publisher's views, refused at `at` (the publication's node): the
||| proof, or the refusal its read would get.
export
publishedWithin : (views : PolicyViews) -> (at : JsonPath) -> (holder : DeclPath) -> (h : Heading)
               -> Outcome (PublishedWithin views holder h)
publishedWithin views at holder h = let rel = h.relation in case viewsOf views holder of
  NoViews => refuse at holder rel (NoReadPolicy rel)
  ViewsFound v => case readGrant v rel of
    NoRead => refuse at holder rel (NoReadPolicy rel)
    ReadGranted granted EveryRow => case filter (\c => not (elem c granted)) (map (.attributeName) h.attributes) of
      [] => Done MkPublishedWithin
      (c :: cs) => refuse at holder rel (ReadOutsideView rel (MissingAttributes (MkNonEmpty c cs)) 0)
    ReadGranted _ (ClaimBound _) =>
      Refused (MkNonEmpty (MkRefusal (InDescription at)
        (NotImplemented "a publication under a claim-bound read policy (the consumer's claims are not the publisher's)")) [])
