||| A request's installations checked together: what each publishes, held once per publisher (TargetCatalog, keyed so
||| no two offers share a name and a recipient), and every import of every installation resolved against its
||| publisher's catalogue into its ImportContract. The checker alone mints the proof a read resolves a publication (its
||| relation, every attribute at its exact domain, a key of the publication when it binds one, the reading principal
||| among its recipients), so a read of another installation's private relation, or of a projection whose shape
||| changed, does not check; and an import from an installation the request does not hold is refused, never assumed.
module Grizzle.Check.Published

import Data.Fin
import Data.List
import Data.List.Elem
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Name
import Grizzle.Encoding.Sha256
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
import Grizzle.Json
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.Json
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Json
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Logical.Rel
import Grizzle.TypeSpelling
import Grizzle.Desc.Interface
import Grizzle.Desc.Ast
import Grizzle.Check.Schema.Verdict
import Grizzle.Roster
import Grizzle.Schema.Env
import Grizzle.Schema.Names
import Grizzle.Check.Catalogue
import Grizzle.Check.Installation
import Grizzle.Check.Projection

%default total

||| How a read binds a publication: by the attributes of one of its keys, or a scan binding none.
public export
data KeyBinding = UnkeyedScan | KeyedBy (NonEmpty PublishedColumn)

||| One read of another installation's relation in a bound query: the reading program and installation, the principal it
||| runs as, the publisher, the publication it names, each attribute it reads with the domain it reads it at, and how it
||| binds it.
public export
record Occurrence where
  constructor MkOccurrence
  reader : DeclPath
  readerRoot : RootName
  principal : UserName
  publisher : RootName
  relation : QualName
  attributes : NonEmpty PublishedColumn
  binding : KeyBinding

public export
publishedName : PublishedRelation -> QualName
publishedName (Publish _ _ _ ref) = ref.refName

public export
publishedAttributes : PublishedRelation -> List PublishedColumn
publishedAttributes (Publish _ _ _ ref) = ref.refColumns

public export
publishedDefinition : PublishedRelation -> Digest
publishedDefinition (Publish _ _ d _) = d

-- Every lookup found, or Missing.
public export
foundAll : List (Lookup a) -> Lookup (List a)
foundAll [] = Found []
foundAll (Found x :: rest) = case foundAll rest of { Found xs => Found (x :: xs); Missing => Missing }
foundAll (Missing :: _) = Missing

||| Each key of an offer as its attributes, in the key's order (a key whose position lies past the heading, malformed,
||| binds nothing).
public export
publishedKeys : PublishedRelation -> List (List PublishedColumn)
publishedKeys (Publish _ _ _ (MkPublishedRef _ hd keys)) = concatMap keyAttributes (neToList keys)
  where
    keyAttributes : NonEmpty Nat -> List (List PublishedColumn)
    keyAttributes k = case foundAll (map (\i => case drop i hd of { (a :: _) => Found a; [] => Missing }) (neToList k)) of
      Found as => [as]
      Missing => []

-- An offer's key in a catalog: the publication's qualified name, the recipient's root and principal.
offerKey : PublishedRelation -> (QualName, RootName, UserName)
offerKey p = let (r, u) = publishedTo p in (publishedName p, r, u)

||| What one publisher publishes, as checked: each offer once, by its publication and recipient, never a union of
||| versions. Built only by targetCatalog.
export
record TargetCatalog where
  constructor MkTargetCatalog
  publisher : RootName
  offers : TotalMap (QualName, RootName, UserName) PublishedRelation

||| A publisher's catalog from its offers, or the first offer named twice for one recipient (one installation's
||| publications are distinct by name and their recipients a set, so a checked installation's offers never repeat).
export
targetCatalog : RootName -> List PublishedRelation -> Either PublishedRelation TargetCatalog
targetCatalog root ps = go emptyMap ps
  where
    go : TotalMap (QualName, RootName, UserName) PublishedRelation -> List PublishedRelation -> Either PublishedRelation TargetCatalog
    go acc [] = Right (MkTargetCatalog root acc)
    go acc (p :: rest) = if memberMap (offerKey p) acc then Left p else go (insertMap (offerKey p) p acc) rest

export
catalogPublisher : TargetCatalog -> RootName
catalogPublisher = (.publisher)

||| All offers of this checked catalogue, once per recipient, in catalogue order.
export
catalogOffers : TargetCatalog -> List PublishedRelation
catalogOffers c = map snd (mapToList c.offers)

-- The catalog's offers of a publication, to any recipient.
offersOf : TargetCatalog -> QualName -> List PublishedRelation
offersOf c q = filter (\p => publishedName p == q) (catalogOffers c)

-- The attributes of `wanted` the offer does not hold at the domain wanted: its spelling and its pin.
changedDomains : PublishedRelation -> List PublishedColumn -> List PublishedColumn
changedDomains p wanted =
  concatMap (\a => case findFirst (\b => b.columnName == a.columnName) (publishedAttributes p) of
                     Found b => if b == a then [] else [a]
                     Missing => [a]) wanted

-- Whether a binding binds a key of the offer (a scan binds none, and needs none).
bindsKey : PublishedRelation -> KeyBinding -> Bool
bindsKey _ UnkeyedScan = True
bindsKey p (KeyedBy ks) = elem (neToList ks) (publishedKeys p)

||| A resolved read retains its exact lookup, requested domains and key.
export
record ResolvedRead where
  constructor MkResolvedRead
  occurrence : Occurrence
  published : PublishedRelation
  0 source : TargetCatalog
  0 owner : (source.publisher == occurrence.publisher) = True
  0 grant : lookupMap (occurrence.relation, occurrence.readerRoot, occurrence.principal) source.offers = Found published
  0 fields : changedDomains published (neToList occurrence.attributes) = []
  0 keyed : bindsKey published occurrence.binding = True

resolveOffer : JsonPath -> (c : TargetCatalog) -> (o : Occurrence) ->
               (0 owner : (c.publisher == o.publisher) = True) -> Verdict ResolvedRead
resolveOffer at c o owner with (lookupMap (o.relation, o.readerRoot, o.principal) c.offers) proof grant
  _ | Missing = declinedAt at (NotARecipient (userNameText o.readerRoot) (userNameText o.principal)
                                           (userNameText o.publisher) o.relation)
  _ | Found p with (changedDomains p (neToList o.attributes)) proof fields
    _ | (w :: ws) = Declined (neMap (\x => refuseAt at (PublishedDomainChanged (userNameText o.readerRoot)
                                   (userNameText o.publisher) o.relation (attrNameText x.columnName))) (MkNonEmpty w ws))
    _ | [] = case checkBool (bindsKey p o.binding) of
      IsTrue ok => Accepted (MkResolvedRead o p c owner grant fields ok)
      IsFalse _ => declinedAt at (PublishedKeyUnused (userNameText o.readerRoot) (userNameText o.publisher) o.relation)

export
resolveRead : JsonPath -> TargetCatalog -> Occurrence -> Verdict ResolvedRead
resolveRead at c o = case checkBool (c.publisher == o.publisher) of
  IsFalse _ => privateRead
  IsTrue owner => case offersOf c o.relation of
    [] => privateRead
    _ => resolveOffer at c o owner
  where
    privateRead : Verdict ResolvedRead
    privateRead = declinedAt at (PrivateAcrossInstallations (userNameText o.readerRoot) (userNameText o.publisher) o.relation)

--------------------------------------------------------------------------------
-- The bundle
--------------------------------------------------------------------------------

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
-- Both the proof and the exported dependency use the import's own column positions: what the import reads, never the
-- definition of the rest of the publication.
requirement : RootName -> UserName -> QualName -> (h : List PublishedColumn) ->
              NonEmpty (Fin (length h)) -> PublishedRead
requirement r u q h key = ReadOf r u (MkPublishedRef q h (neSingleton (neMap finToNat key)))

-- Each reader is paired with its own offer. A witness for the first principal
-- cannot be reused for a second user, even if their headings coincide.
data Grants : (UserName -> PublishedRead) -> List PublishedRelation -> List UserName -> Type where
=======
-- Both the proof and the exported dependency use the import's own column positions.
requirement : RootName -> UserName -> Digest -> QualName -> (h : List PublishedColumn) ->
              NonEmpty (Fin (length h)) -> PublishedRelation
requirement r u pin q h key = Publish r u pin (MkPublishedRef q h (neSingleton (neMap finToNat key)))

-- Each reader is paired with its own offer. A witness for the first principal
-- cannot be reused for a second user, even if their headings coincide.
data Grants : (UserName -> PublishedRelation) -> List PublishedRelation -> List UserName -> Type where
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  NoneLeft : Grants need [] []
  Grant : (0 exact : Projection (need u) p) -> (0 rest : Grants need ps us) ->
          Grants need (p :: ps) (u :: us)

-- Eliminating a grant yields a particular offered relation and the projection
-- it licenses. Both the traversal and its result erase.
0 grantFor : Grants need ps us -> Elem u us ->
             (p : PublishedRelation ** (Elem p ps, Projection (need u) p))
grantFor (Grant {p} exact _) Here = (p ** (Here, exact))
grantFor (Grant _ rest) (There later) =
  let (p ** (member, exact)) = grantFor rest later in
  (p ** (There member, exact))

beneficiary : PublishedRelation -> UserName
beneficiary p = snd (publishedTo p)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
grants : (need : UserName -> PublishedRead) -> (ps : List PublishedRelation) ->
=======
grants : (need : UserName -> PublishedRelation) -> (ps : List PublishedRelation) ->
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
         Match (PublishedRelation, Difference) (Grants need ps (map Grizzle.Check.Published.beneficiary ps))
grants _ [] = Fits NoneLeft
grants need (p :: ps) = case project (need (beneficiary p)) p of
  Differs err => Differs (p, err)
  Fits exact => case grants need ps of
    Differs err => Differs err
    Fits rest => Fits (Grant exact rest)

||| One import resolved against its publisher's catalogue: the consumer and its imported relation, the publisher and
||| its publication, the digest of the definition it was checked against, the consumer's principals the publication is
||| offered to, the import's heading (each attribute at the publication's exact domain) and the publication's key it
||| binds. Minted only by checkBundle (Neon barrier-1 verdict Q1.5): its constructor is this module's.
export
record ImportContract where
  constructor MkImportContract
  consumer : RootName
  relation : QualName
  publisher : RootName
  publication : QualName
  projection : List PublishedColumn
  definition : Digest
  offeredTo : NonEmpty UserName
  binding : NonEmpty (Fin (length projection))
  0 offers : List PublishedRelation
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
  0 exact : Grants (\u => requirement consumer u publication projection binding) offers (neToList offeredTo)
=======
  0 exact : Grants (\u => requirement consumer u definition publication projection binding) offers (neToList offeredTo)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

export
contractConsumer : ImportContract -> RootName
contractConsumer = (.consumer)

export
contractRelation : ImportContract -> QualName
contractRelation = (.relation)

export
contractPublisher : ImportContract -> RootName
contractPublisher = (.publisher)

export
contractPublication : ImportContract -> QualName
contractPublication = (.publication)

export
contractDefinition : ImportContract -> Digest
contractDefinition = (.definition)

export
contractOfferedTo : ImportContract -> NonEmpty UserName
contractOfferedTo = (.offeredTo)

export
contractHeading : ImportContract -> List PublishedColumn
contractHeading = (.projection)

export
contractBinding : ImportContract -> NonEmpty PublishedColumn
contractBinding imp = neMap (index' imp.projection) imp.binding

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
demand : ImportContract -> UserName -> PublishedRead
demand imp u = requirement imp.consumer u imp.publication imp.projection imp.binding

<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| The barrier view B(u, I) (Neon barrier-1 verdicts Q1.1, Q5): the one relation principal `u` of the consumer reads
||| import `imp` by, in the consumer's imports schema, named by `u` and the imported relation. Minted only for a
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
||| A read edge's content name: the exact projection one consumer's principal reads of one publisher, and nothing else
||| (the publisher, the consumer, the principal, the publication, the columns it reads at their pins and the keys it
||| binds), the full SHA-256 in base32. It is the read dependency's own identity: never the consumer's local name for its
||| import, so renaming an import keeps the view, its grant and every previously generated statement that reads it; nor
||| the publication's definition digest, so a publisher change this read does not read (a column added, another
||| recipient, a column no read reads dropped) keeps it too, its source view replaced under it (Migrate.Coordinated
||| carries the view and its grants); a change to the read itself names another view.
export
readViewName : (publisher : RootName) -> PublishedRead -> ContentName
readViewName pub (ReadOf consumer who (MkPublishedRef q cs keys)) =
  contentNameOf $ jsonDigest (digestDomain "grizzle.installation.read.v4" Refl) $
    JArray [ JString (userNameText pub)
           , JString (userNameText consumer), JString (userNameText who)
=======
demand : ImportContract -> UserName -> PublishedRelation
demand imp u = requirement imp.consumer u imp.definition imp.publication imp.projection imp.binding

||| A read edge's content name: the exact projection one consumer's principal reads of one publisher, and nothing else
||| (the publisher, the consumer, the principal, the transitive definition digest, the publication, the heading and the
||| keys), the full SHA-256 in base32. It is the read dependency's own identity: never the consumer's local name for its
||| import, so renaming an import keeps the view, its grant and every previously generated statement that reads it,
||| while any change to the read itself names another view.
export
readViewName : (publisher : RootName) -> PublishedRelation -> ContentName
readViewName pub (Publish consumer who d (MkPublishedRef q cs keys)) =
  contentNameOf $ jsonDigest (digestDomain "grizzle.installation.read.v3" Refl) $
    JArray [ JString (userNameText pub)
           , JString (userNameText consumer), JString (userNameText who), JString (digestHex d)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
           , JString (qualNameKey q), JArray (map column cs), JArray (map key (neToList keys)) ]
  where
    column : PublishedColumn -> Json
    column a = JArray [JString (attrNameText a.columnName), JString (digestHex a.columnPin)]

    key : NonEmpty Nat -> Json
    key k = JArray (map (JInt . cast) (neToList k))

||| The barrier view B(u, I) (Neon barrier-1 verdicts Q1.1, Q5): the one relation principal `u` of the consumer reads
||| import `imp` by, in the consumer's imports schema, named by its read edge (readViewName of the read it licenses). Minted only for a
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| principal the publication is offered to (`offered`), so a read of an import by any other principal names no view.
export
data BarrierViewRef : (0 u : UserName) -> (0 imp : ImportContract) -> Type where
  MkBarrierViewRef : QualIdent ->
                     (0 licensed : (p : PublishedRelation ** (Elem p imp.offers, Projection (demand imp u) p))) ->
                     BarrierViewRef u imp

export
barrierViewName : BarrierViewRef u imp -> QualIdent
barrierViewName (MkBarrierViewRef q _) = q

-- The same dependency for a single view and for the whole installation. Grant selection erases.
licensedRead : (imp : ImportContract) -> (u : UserName) ->
               (0 grant : (p ** (Elem p imp.offers, Projection (demand imp u) p))) -> ReadDependency
licensedRead imp u _ = Reads imp.publisher (demand imp u)

0 licence : BarrierViewRef u imp -> (p ** (Elem p imp.offers, Projection (demand imp u) p))
licence (MkBarrierViewRef _ granted) = granted

||| A migration demands the import's columns and key positions, never every column the publisher offered.
||| The erased view binds the exact contract and the principal entitled to use it.
export
barrierRead : (imp : ImportContract) -> (u : UserName) -> (0 view : BarrierViewRef u imp) -> ReadDependency
barrierRead imp u view = licensedRead imp u (licence view)

||| Every principal in the checked grant spine contributes exactly its own read.
export
contractReads : ImportContract -> List ReadDependency
contractReads imp = go (neToList imp.offeredTo) (\p => p)
  where
    go : (xs : List UserName) ->
         (0 member : {0 u : UserName} -> Elem u xs -> Elem u (neToList imp.offeredTo)) ->
         List ReadDependency
    go [] _ = []
    go (u :: us) member =
      licensedRead imp u (grantFor imp.exact (member Here)) :: go us (\p => member (There p))

||| Every barrier view of an import, one per principal the publication is offered to. The imported relation's name is
||| an author's (the checker admitted it), so a name that is none is an internal error.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
barrierViews : (imp : ImportContract) -> Either Ice (List (u ** BarrierViewRef u imp))
barrierViews imp = case userName imp.relation.name of
  NotUserName _ _ => Left (MkIce InCheckPublished (Unadmitted (AdmittedName (SubjectRelation imp.relation))))
  IsUserName rel => Right (views rel (neToList (contractOfferedTo imp)) (\p => p))
  where
    views : UserName -> (xs : List UserName) ->
            (0 member : {0 u : UserName} -> Elem u xs -> Elem u (neToList (contractOfferedTo imp))) ->
            List (u ** BarrierViewRef u imp)
    views _ [] _ = []
    views rel (u :: us) member =
      (u ** MkBarrierViewRef (spellIn (ImportsSchema imp.consumer) (BarrierView u rel)) (grantFor imp.exact (member Here))) ::
      views rel us (\p => member (There p))
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
barrierViews : (imp : ImportContract) -> List (u ** BarrierViewRef u imp)
barrierViews imp = views (neToList (contractOfferedTo imp)) (\p => p)
  where
    views : (xs : List UserName) ->
            (0 member : {0 u : UserName} -> Elem u xs -> Elem u (neToList (contractOfferedTo imp))) ->
            List (u ** BarrierViewRef u imp)
    views [] _ = []
    views (u :: us) member =
      (u ** MkBarrierViewRef (spellIn (ImportsSchema imp.consumer) (Content BarrierContent (readViewName imp.publisher (demand imp u)))) (grantFor imp.exact (member Here))) ::
      views us (\p => member (There p))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395

||| An inclusion of a consumer's base relation into an import's key, laid as a foreign key onto its publisher's relation:
||| the consumer, its constraint (whose name the foreign key takes, on the child's table), the child relation, the
||| publisher's relation, and each child column with the publisher's key column it names. Minted only by checkBundle,
||| once the publisher's relation is proved a closed base relation (insert-only, no erasable group: no row it holds
||| ever leaves it) keyed by exactly those columns, so the foreign key lands on its primary key.
export
record BundleReference where
  constructor MkBundleReference
  consumer : RootName
  constraint : QualName
  child : QualName
  publisherRelation : QualName
  pairs : NonEmpty (UserName, UserName)

export
referenceConsumer : BundleReference -> RootName
referenceConsumer = (.consumer)

export
referenceConstraint : BundleReference -> QualName
referenceConstraint = (.constraint)

export
referenceChild : BundleReference -> QualName
referenceChild = (.child)

export
referenceTarget : BundleReference -> QualName
referenceTarget = (.publisherRelation)

export
referencePairs : BundleReference -> NonEmpty (UserName, UserName)
referencePairs = (.pairs)

||| A request's installations checked together: each installation once by its root, each publisher's catalog, every
||| import's contract, and every inclusion into an import's key as the foreign key it lays. Built only by checkBundle.
=======

||| A request's installations checked together: each installation once by its root, each publisher's catalog, and every
||| import's contract. Built only by checkBundle.
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export
record CheckedBundle where
  constructor MkCheckedBundle
  members : List (RootName, CheckedInstallation)
  catalogs : List TargetCatalog
  contracts : List ImportContract
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
  references : List BundleReference
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

export
bundleMembers : CheckedBundle -> List (RootName, CheckedInstallation)
bundleMembers = (.members)

export
bundleCatalogs : CheckedBundle -> List TargetCatalog
bundleCatalogs = (.catalogs)

export
bundleContracts : CheckedBundle -> List ImportContract
bundleContracts = (.contracts)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
export
bundleReferences : CheckedBundle -> List BundleReference
bundleReferences = (.references)

=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A refusal of one installation of the request, at a node of its description.
public export
record BundleRefusal where
  constructor MkBundleRefusal
  installation : RootName
  refusal : Refusal

||| A request's installations checked together, every import's refusals gathered across them.
public export
data BundleCheck : Type where
  Bundled : CheckedBundle -> BundleCheck
  BundleRefused : NonEmpty BundleRefusal -> BundleCheck
  BundleIce : Ice -> BundleCheck

-- The installation's root.
rootOf : CheckedInstallation -> RootName
rootOf i = schemaRoot (envOf (installationSchema i))

-- An installation's catalog of what it publishes.
catalogOf : CheckedInstallation -> Either Ice TargetCatalog
catalogOf i = case installationPublishes i of
  Done PublishesNothing => mapCatalog (targetCatalog (rootOf i) [])
  Done (Publishes ps) => mapCatalog (targetCatalog (rootOf i) (neToList ps))
  Refused _ => Left (MkIce InCheckPublished (Unadmitted (AdmittedName WholeInstallation)))
  Internal ice => Left ice
  where
    mapCatalog : Either PublishedRelation TargetCatalog -> Either Ice TargetCatalog
    mapCatalog (Right c) = Right c
    mapCatalog (Left p) = Left (MkIce InCheckPublished (TwoWhereOne TwiceContract (SubjectRelation (publishedName p))))

-- One import of `consumer` resolved against the request's catalogs: its contract, or its refusals at its nodes.
-- The import's own heading as published columns, and its key as their positions.
contractWith : List TargetCatalog -> (e : SchemaEnv) -> Decl e KRelation -> ImportSource
            -> (wanted : List PublishedColumn) -> NonEmpty (Fin (length wanted)) -> Either (NonEmpty Refusal) ImportContract
contractWith catalogs e r src wanted key =
  let consumer = schemaRoot e
      reader = MkSchemaName (userNameText consumer)
      publisher = MkSchemaName (userNameText src.installation)
      readerText = userNameText consumer
      publisherText = userNameText src.installation
      at = declAt e r ++ [AtKey "definition"]
      refused : JsonPath -> RefusalKind -> Either (NonEmpty Refusal) ImportContract
      refused p k = Left (neSingleton (refuseAt p k)) in
  case findFirst (\c => c.publisher == src.installation) catalogs of
    Missing => refused (at ++ [AtKey "source", AtKey "installation"]) (PublisherNotInRequest reader publisher)
    Found c => case filter (\p => fst (publishedTo p) == consumer) (offersOf c src.publication) of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
      [] => case offersOf c src.publication of
        [] => refused (at ++ [AtKey "source", AtKey "publication"]) (ReadOfUnpublished reader publisher src.publication)
        _ :: _ => refused (at ++ [AtKey "source", AtKey "publication"]) (PrivateAcrossInstallations readerText publisherText src.publication)
=======
      [] => refused (at ++ [AtKey "source", AtKey "publication"]) (PrivateAcrossInstallations readerText publisherText src.publication)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      (p :: ps) => case undeclared (p :: ps) of
        Found u => refused (at ++ [AtKey "source", AtKey "publication"])
                          (UnknownDeclaration DeclPrincipal (userNameText u) NoNearest)
        Missing =>
          let badColumn : String -> Either (NonEmpty Refusal) ImportContract
              badColumn name = refused (at ++ [AtKey "heading", AtIndex (positionOf name wanted)])
                                 (PublishedDomainChanged readerText publisherText src.publication name)
              -- The definition bound: the one the publisher's publication resolves to in this build (every offer of one
              -- publication carries its one definition), or the author's pin, which an offer of another definition
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
              -- refuses (GZ1110): a pin states the whole definition its import was released against, while the read
              -- itself is the projection the import reads (requirement).
=======
              -- refuses (GZ1110).
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
              bound : Digest
              bound = case src.definition of
                SameBundle => publishedDefinition p
                PinnedDigest d => d
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
          in case findFirst (\o => publishedDefinition o /= bound) (p :: ps) of
           Found offer => refused (at ++ [AtKey "source", AtKey "definition"])
                            (PublishedDefinitionChanged reader publisher src.publication bound (publishedDefinition offer))
           Missing => case grants (\u => requirement consumer u src.publication wanted key) (p :: ps) of
=======
          in case grants (\u => requirement consumer u bound src.publication wanted key) (p :: ps) of
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
            Fits prf => Right (MkImportContract consumer (declName e r) src.installation
                                   src.publication wanted
                                   bound (MkNonEmpty (beneficiary p) (map beneficiary ps)) key (p :: ps) prf)
            Differs (_, MissingColumn name) => badColumn name
            Differs (_, ChangedType name _ _) => badColumn name
            Differs (_, ChangedKeys) => refused (at ++ [AtKey "key"]) (PublishedKeyUnused readerText publisherText src.publication)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
            Differs (_, OtherPublication) => refused (at ++ [AtKey "source", AtKey "publication"])
                                        (PrivateAcrossInstallations readerText publisherText src.publication)
=======
            Differs (offer, ChangedDefinition) => refused (at ++ [AtKey "source", AtKey "definition"])
                                          (PublishedDefinitionChanged reader publisher src.publication bound (publishedDefinition offer))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
            Differs (offer, WrongRecipient) => refused (at ++ [AtKey "source", AtKey "publication"])
                                        (NotARecipient readerText (userNameText (beneficiary offer)) publisherText src.publication)
  where
    -- An offer names a remote principal. Only the importing schema can resolve that name.
    undeclared : List PublishedRelation -> Lookup UserName
    undeclared [] = Missing
    undeclared (offer :: rest) =
      let u = beneficiary offer in
      if any (\d => (declName e d).name == userNameText u) (declarations e KPrincipal)
        then undeclared rest else Found u

    positionOf : String -> List PublishedColumn -> Nat
    positionOf x as = go 0 as
      where
        go : Nat -> List PublishedColumn -> Nat
        go k [] = k
        go k (a :: rest) = if attrNameText a.columnName == x then k else go (S k) rest

contractOf : List TargetCatalog -> (s : CheckedSchema) -> Decl (envOf s) KRelation -> ImportSource -> Either (NonEmpty Refusal) ImportContract
contractOf catalogs s r src =
  contractWith catalogs (envOf s) r src (publishedColumns (spellerOf (rosterNames (envOf s))) (typePin s) (heading (envOf s) r))
    (neMap (columnAt (spellerOf (rosterNames (envOf s))) (typePin s) (heading (envOf s) r)) (equalityKeys (envOf s) r).neHead)

-- Every import of one installation resolved: its contracts, or every refusal tagged with its root.
importsOf : List TargetCatalog -> CheckedInstallation -> Either (List BundleRefusal) (List ImportContract)
importsOf catalogs i =
  let s = installationSchema i
      results = concatMap (\r => case definition s r of
                  ImportedFrom src => [contractOf catalogs s r src]
                  _ => []) (declarations (envOf s) KRelation)
      refusals = concatMap (\x => case x of { Left rs => map (MkBundleRefusal (schemaRoot (envOf s))) (neToList rs); Right _ => [] }) results
  in case refusals of
       [] => Right (concatMap (\x => case x of { Right c => [c]; Left _ => [] }) results)
       rs => Left rs

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
-- What one inclusion into an import's key comes to: its foreign key, or its refusal.
data Referenced = ReferenceLaid BundleReference | ReferenceRefused BundleRefusal | ReferenceBroken Ice

-- Every inclusion into an import's key of one installation, against its publisher's relation: the publication the
-- import's contract binds, whose relation must be a closed base relation (ReferencedOpen otherwise) whose primary key is
-- exactly the columns the inclusion names (ReferencedOffKey otherwise). Each import has its contract by now (checkBundle
-- runs this once every import resolved), so one missing is the engine's bug.
referencesOf : List (RootName, CheckedInstallation) -> List ImportContract -> CheckedInstallation -> List Referenced
referencesOf members contracts i =
  let s = installationSchema i
      root = rootOf i in
  map (one s root) (importReferences s)
  where
    one : (s : CheckedSchema) -> RootName -> ImportReference s -> Referenced
    one s root ref =
      let q = declName (envOf s) ref.parent
          at = declAt (envOf s) ref.constraint ++ [AtKey "rule", AtKey "to", AtKey "relation"]
          refused = \k => ReferenceRefused (MkBundleRefusal root (refuseAt at (ImportNotHeld q k)))
          named = map (\pr => (columnName s pr.childColumn, columnName s pr.parentColumn)) ref.pairs in
      case findFirst (\k => contractConsumer k == root && contractRelation k == q) contracts of
        Missing => ReferenceBroken (MkIce InCheckPublished (Missed (LookupDecl (MkDeclPath DeclRelation q))))
        Found k => case findFirst (\(r, _) => r == contractPublisher k) members of
          Missing => ReferenceBroken (MkIce InCheckPublished (Missed (LookupDecl (MkDeclPath DeclRelation q))))
          Found (_, pi) =>
            let ps = installationSchema pi in
            case findFirst (\p => declName (envOf ps) p == contractPublication k) (declarations (envOf ps) KPublication) of
              Missing => ReferenceBroken (MkIce InCheckPublished (Missed (LookupDecl (MkDeclPath DeclPublication (contractPublication k)))))
              Found p =>
                let r = publicationRelation ps p
                    closed = case (definition ps r, erasableGroupOf ps r) of
                               (BaseInsertOnly _, Missing) => True
                               _ => False
                    keyNames = map (userNameText . columnName ps) (neToList (primaryKey ps r))
                    namedKeys = map (userNameText . snd) (neToList named) in
                if not closed then refused ReferencedOpen
                else if not (andB (length keyNames == length namedKeys) (all (\c => elem c namedKeys) keyNames)) then refused ReferencedOffKey
                else ReferenceLaid (MkBundleReference root (declName (envOf s) ref.constraint) (declName (envOf s) ref.child) (declName (envOf ps) r) named)

=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A request's installations checked together: each root once (two installations of one root is the request's bug,
||| an internal error), each installation's catalog of what it publishes, and every import's contract, its refusals
||| gathered across every installation.
export
checkBundle : NonEmpty CheckedInstallation -> BundleCheck
checkBundle is =
  let members = map (\i => (rootOf i, i)) (neToList is)
      roots = map (userNameText . fst) members in
  if length (nub roots) /= length roots then BundleIce (MkIce InCheckPublished (TwoWhereOne TwiceArtifact WholeInstallation))
  else case traverse catalogOf (neToList is) of
    Left ice => BundleIce ice
    Right catalogs =>
      let results = map (importsOf catalogs) (neToList is)
          refusals = concatMap (\x => case x of { Left rs => rs; Right _ => [] }) results
          contracts = concatMap (\x => case x of { Right cs => cs; Left _ => [] }) results in
      case refusals of
        (r :: rs) => BundleRefused (MkNonEmpty r rs)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
        [] =>
          let referenced = concatMap (referencesOf members contracts) (neToList is) in
          case findFirst (\x => case x of { ReferenceBroken _ => True; _ => False }) referenced of
            Found (ReferenceBroken ice) => BundleIce ice
            _ => case concatMap (\x => case x of { ReferenceRefused r => [r]; _ => [] }) referenced of
              (r :: rs) => BundleRefused (MkNonEmpty r rs)
              [] => Bundled (MkCheckedBundle members catalogs contracts
                               (concatMap (\x => case x of { ReferenceLaid b => [b]; _ => [] }) referenced))
=======
        [] => Bundled (MkCheckedBundle members catalogs contracts)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
