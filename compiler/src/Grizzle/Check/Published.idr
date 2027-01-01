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
import Grizzle.Json
import Grizzle.Scalar.Registry
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Logical.Build
import Grizzle.TypeSpelling
import Grizzle.Desc.Interface
import Grizzle.Desc.Ast
import Grizzle.Check.Schema.Verdict
import Grizzle.Roster
import Grizzle.Schema.Env
import Grizzle.Schema.Names
import Grizzle.Check.Schema.Derived
import Grizzle.Check.Catalogue
import Grizzle.Check.Installation
import Grizzle.Check.Projection
import public Grizzle.Check.ExternalCatalog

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
  principal : IdentName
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
offerKey : PublishedRelation -> (QualName, RootName, IdentName)
offerKey p = let (r, u) = publishedTo p in (publishedName p, r, u)

||| What one publisher publishes, as checked: each offer once, by its publication and recipient, never a union of
||| versions. Built only by targetCatalog.
export
record TargetCatalog where
  constructor MkTargetCatalog
  publisher : RootName
  offers : TotalMap (QualName, RootName, IdentName) PublishedRelation

||| A publisher's catalog from its offers, or the first offer named twice for one recipient (one installation's
||| publications are distinct by name and their recipients a set, so a checked installation's offers never repeat).
export
targetCatalog : RootName -> List PublishedRelation -> Either PublishedRelation TargetCatalog
targetCatalog root ps = go emptyMap ps
  where
    go : TotalMap (QualName, RootName, IdentName) PublishedRelation -> List PublishedRelation -> Either PublishedRelation TargetCatalog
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
  _ | Missing = declinedAt at (NotARecipient (identNameText o.readerRoot) (identNameText o.principal)
                                           (identNameText o.publisher) o.relation)
  _ | Found p with (changedDomains p (neToList o.attributes)) proof fields
    _ | (w :: ws) = Declined (neMap (\x => refuseAt at (PublishedDomainChanged (identNameText o.readerRoot)
                                   (identNameText o.publisher) o.relation (attrNameText x.columnName))) (MkNonEmpty w ws))
    _ | [] = case checkBool (bindsKey p o.binding) of
      IsTrue ok => Accepted (MkResolvedRead o p c owner grant fields ok)
      IsFalse _ => declinedAt at (PublishedKeyUnused (identNameText o.readerRoot) (identNameText o.publisher) o.relation)

export
resolveRead : JsonPath -> TargetCatalog -> Occurrence -> Verdict ResolvedRead
resolveRead at c o = case checkBool (c.publisher == o.publisher) of
  IsFalse _ => privateRead
  IsTrue owner => case offersOf c o.relation of
    [] => privateRead
    _ => resolveOffer at c o owner
  where
    privateRead : Verdict ResolvedRead
    privateRead = declinedAt at (PrivateAcrossInstallations (identNameText o.readerRoot) (identNameText o.publisher) o.relation)

--------------------------------------------------------------------------------
-- The bundle
--------------------------------------------------------------------------------

-- Both the proof and the exported dependency use the import's own column positions: what the import reads, never the
-- definition of the rest of the publication.
requirement : RootName -> IdentName -> QualName -> (h : List PublishedColumn) ->
              NonEmpty (Fin (length h)) -> PublishedRead
requirement r u q h key = ReadOf r u (MkPublishedRef q h (neSingleton (neMap finToNat key)))

-- Each reader is paired with its own offer. A witness for the first principal
-- cannot be reused for a second user, even if their headings coincide.
data Grants : (IdentName -> PublishedRead) -> List PublishedRelation -> List IdentName -> Type where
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

beneficiary : PublishedRelation -> IdentName
beneficiary p = snd (publishedTo p)

grants : (need : IdentName -> PublishedRead) -> (ps : List PublishedRelation) ->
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
  offeredTo : NonEmpty IdentName
  binding : NonEmpty (Fin (length projection))
  0 offers : List PublishedRelation
  0 exact : Grants (\u => requirement consumer u publication projection binding) offers (neToList offeredTo)
  lawView : Maybe QualIdent

export
contractLawView : ImportContract -> Maybe QualIdent
contractLawView = (.lawView)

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
contractOfferedTo : ImportContract -> NonEmpty IdentName
contractOfferedTo = (.offeredTo)

export
contractHeading : ImportContract -> List PublishedColumn
contractHeading = (.projection)

export
contractBinding : ImportContract -> NonEmpty PublishedColumn
contractBinding imp = neMap (index' imp.projection) imp.binding

demand : ImportContract -> IdentName -> PublishedRead
demand imp u = requirement imp.consumer u imp.publication imp.projection imp.binding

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
    JArray [ JString (identNameText pub)
           , JString (identNameText consumer), JString (identNameText who)
           , JString (qualNameKey q), JArray (map column cs), JArray (map key (neToList keys)) ]
  where
    column : PublishedColumn -> Json
    column a = JArray [JString (attrNameText a.columnName), JString (digestHex a.columnPin)]

    key : NonEmpty Nat -> Json
    key k = JArray (map (JInt . cast) (neToList k))

||| A law read edge's content name: the exact imported projection a consumer's installation-level laws read of one
||| publisher (independent of any individual principal so adding or revoking a principal never moves a law judge or
||| migration LawCheck), the full SHA-256 in base32.
export
lawViewName : (publisher : RootName) -> (consumer : RootName) -> (publication : QualName)
           -> (projection : List PublishedColumn) -> NonEmpty (Fin (length projection)) -> ContentName
lawViewName pub consumer q cs key =
  contentNameOf $ jsonDigest (digestDomain "grizzle.installation.law.v1" Refl) $
    JArray [ JString (identNameText pub)
           , JString (identNameText consumer)
           , JString (qualNameKey q)
           , JArray (map column cs)
           , JArray [JArray (map (JInt . cast . finToNat) (neToList key))] ]
  where
    column : PublishedColumn -> Json
    column a = JArray [JString (attrNameText a.columnName), JString (digestHex a.columnPin)]

||| The source view the contract's barrier views read: its publisher's view at the definition it binds.
export
contractSource : ImportContract -> QualIdent
contractSource imp = spellIn (PublishedSchema imp.publisher) (Content SourceContent (sourceViewName imp.publisher imp.publication imp.definition))

||| The barrier view B(u, I) (Neon barrier-1 verdicts Q1.1, Q5): the one relation principal `u` of the consumer reads
||| import `imp` by, in the consumer's imports schema, named by its read edge (readViewName of the read it licenses). Minted only for a
||| principal the publication is offered to (`offered`), so a read of an import by any other principal names no view.
export
data BarrierViewRef : (0 u : IdentName) -> (0 imp : ImportContract) -> Type where
  MkBarrierViewRef : QualIdent ->
                     (0 licensed : (p : PublishedRelation ** (Elem p imp.offers, Projection (demand imp u) p))) ->
                     BarrierViewRef u imp

export
barrierViewName : BarrierViewRef u imp -> QualIdent
barrierViewName (MkBarrierViewRef q _) = q

-- The same dependency for a single view and for the whole installation. Grant selection erases.
licensedRead : (imp : ImportContract) -> (u : IdentName) ->
               (0 grant : (p ** (Elem p imp.offers, Projection (demand imp u) p))) -> ReadDependency
licensedRead imp u _ = Reads imp.publisher (demand imp u)

0 licence : BarrierViewRef u imp -> (p ** (Elem p imp.offers, Projection (demand imp u) p))
licence (MkBarrierViewRef _ granted) = granted

||| A migration demands the import's columns and key positions, never every column the publisher offered.
||| The erased view binds the exact contract and the principal entitled to use it.
export
barrierRead : (imp : ImportContract) -> (u : IdentName) -> (0 view : BarrierViewRef u imp) -> ReadDependency
barrierRead imp u view = licensedRead imp u (licence view)

||| Every principal in the checked grant spine contributes exactly its own read.
export
contractReads : ImportContract -> List ReadDependency
contractReads imp = go (neToList imp.offeredTo) (\p => p)
  where
    go : (xs : List IdentName) ->
         (0 member : {0 u : IdentName} -> Elem u xs -> Elem u (neToList imp.offeredTo)) ->
         List ReadDependency
    go [] _ = []
    go (u :: us) member =
      licensedRead imp u (grantFor imp.exact (member Here)) :: go us (\p => member (There p))

||| Every barrier view of an import, one per principal the publication is offered to. The imported relation's name is
||| an author's (the checker admitted it), so a name that is none is an internal error.
export
barrierViews : (imp : ImportContract) -> List (u ** BarrierViewRef u imp)
barrierViews imp = views (neToList (contractOfferedTo imp)) (\p => p)
  where
    views : (xs : List IdentName) ->
            (0 member : {0 u : IdentName} -> Elem u xs -> Elem u (neToList (contractOfferedTo imp))) ->
            List (u ** BarrierViewRef u imp)
    views [] _ = []
    views (u :: us) member =
      (u ** MkBarrierViewRef (spellIn (ImportsSchema imp.consumer) (Content BarrierContent (readViewName imp.publisher (demand imp u)))) (grantFor imp.exact (member Here))) ::
      views us (\p => member (There p))

||| An inclusion of a consumer's base relation into an import's key, laid as a foreign key onto its publisher's relation:
||| the consumer, its constraint (whose name the foreign key takes, on the child's table), the child relation, the
||| publisher's relation, and each child column with the publisher's key column it names. Minted only by checkBundle,
||| once the publisher's relation is proved a closed base relation (insert-only, no erasable group: no row it holds
||| ever leaves it) keyed by exactly those columns, so the foreign key lands on its primary key.
export
record BundleReference where
  constructor MkBundleReference
  consumer : RootName
  publisher : RootName
  constraint : QualName
  child : QualName
  publisherRelation : QualName
  pairs : NonEmpty (IdentName, IdentName)

export
referenceConsumer : BundleReference -> RootName
referenceConsumer = (.consumer)

export
referencePublisher : BundleReference -> RootName
referencePublisher = (.publisher)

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
referencePairs : BundleReference -> NonEmpty (IdentName, IdentName)
referencePairs = (.pairs)

||| A request's installations checked together: each installation once by its root, each external catalog pinned by the
||| request, each publisher's catalog, every import's contract, and every inclusion into an import's key as the foreign
||| key it lays. Built only by checkBundle / checkBundleWithExternal.
export
record CheckedBundle where
  constructor MkCheckedBundle
  members    : List (RootName, CheckedInstallation)
  externals  : List ExternalCatalog
  catalogs   : List TargetCatalog
  contracts  : List ImportContract
  references : List BundleReference

export
bundleMembers : CheckedBundle -> List (RootName, CheckedInstallation)
bundleMembers = (.members)

export
bundleExternals : CheckedBundle -> List ExternalCatalog
bundleExternals = (.externals)

export
bundleCatalogs : CheckedBundle -> List TargetCatalog
bundleCatalogs = (.catalogs)

export
bundleContracts : CheckedBundle -> List ImportContract
bundleContracts = (.contracts)

export
bundleReferences : CheckedBundle -> List BundleReference
bundleReferences = (.references)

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

-- An external catalog's TargetCatalog, failing with ICE on repeated offers for one recipient.
externalCatalogOf : ExternalCatalog -> Either Ice TargetCatalog
externalCatalogOf ext = case targetCatalog ext.root (externalOffers ext) of
  Right c => Right c
  Left p => Left (MkIce InCheckPublished (TwoWhereOne TwiceContract (SubjectRelation (publishedName p))))

-- One import of `consumer` resolved against the request's catalogs: its contract, or its refusals at its nodes.
-- The import's own heading as published columns, and its key as their positions.
-- External catalogs (those whose publisher is in `externalRoots`, not in the same bundle) require `g.pinnedDigest(...)`;
-- `g.sameBundle` against an external publisher is refused `GZ1109` (`PublisherNotInRequest`).
contractWith : List RootName -> List TargetCatalog -> (e : SchemaEnv) -> Decl e KRelation -> ImportSource
            -> (wanted : List PublishedColumn) -> NonEmpty (Fin (length wanted)) -> Either (NonEmpty Refusal) ImportContract
contractWith externalRoots catalogs e r src wanted key =
  let consumer = schemaRoot e
      reader = MkSchemaName (identNameText consumer)
      publisher = MkSchemaName (identNameText src.installation)
      readerText = identNameText consumer
      publisherText = identNameText src.installation
      at = declAt e r ++ [AtKey "definition"]
      refused : JsonPath -> RefusalKind -> Either (NonEmpty Refusal) ImportContract
      refused p k = Left (neSingleton (refuseAt p k)) in
  case findFirst (\c => c.publisher == src.installation) catalogs of
    Missing => refused (at ++ [AtKey "source", AtKey "installation"]) (PublisherNotInRequest reader publisher)
    Found c => case (elem src.installation externalRoots, src.definition) of
      (True, SameBundle) => refused (at ++ [AtKey "source", AtKey "definition"]) (PublisherNotInRequest reader publisher)
      _ => case filter (\p => fst (publishedTo p) == consumer) (offersOf c src.publication) of
       [] => case offersOf c src.publication of
         [] => refused (at ++ [AtKey "source", AtKey "publication"]) (ReadOfUnpublished reader publisher src.publication)
         _ :: _ => refused (at ++ [AtKey "source", AtKey "publication"]) (PrivateAcrossInstallations readerText publisherText src.publication)
       (p :: ps) => case undeclared (p :: ps) of
        Found u => refused (at ++ [AtKey "source", AtKey "publication"])
                          (UnknownDeclaration DeclPrincipal (identNameText u) NoNearest)
        Missing =>
          let badColumn : AttrName -> Either (NonEmpty Refusal) ImportContract
              badColumn name = refused (at ++ [AtKey "heading", AtIndex (positionOf name wanted)])
                                 (PublishedDomainChanged readerText publisherText src.publication (attrNameText name))
              -- The definition bound: the one the publisher's publication resolves to in this build (every offer of one
              -- publication carries its one definition), or the author's pin, which an offer of another definition
              -- refuses (GZ1110): a pin states the whole definition its import was released against, while the read
              -- itself is the projection the import reads (requirement).
              bound : Digest
              bound = case src.definition of
                SameBundle => publishedDefinition p
                PinnedDigest d => d
          in case findFirst (\o => publishedDefinition o /= bound) (p :: ps) of
           Found offer => refused (at ++ [AtKey "source", AtKey "definition"])
                            (PublishedDefinitionChanged reader publisher src.publication bound (publishedDefinition offer))
           Missing => case grants (\u => requirement consumer u src.publication wanted key) (p :: ps) of
            Fits prf => Right (MkImportContract consumer (declName e r) src.installation
                                   src.publication wanted
                                   bound (MkNonEmpty (beneficiary p) (map beneficiary ps)) key (p :: ps) prf Nothing)
            Differs (_, MissingColumn name) => badColumn name
            Differs (_, ChangedType name _ _) => badColumn name
            Differs (_, ChangedKeys) => refused (at ++ [AtKey "key"]) (PublishedKeyUnused readerText publisherText src.publication)
            Differs (_, OtherPublication) => refused (at ++ [AtKey "source", AtKey "publication"])
                                        (PrivateAcrossInstallations readerText publisherText src.publication)
            Differs (offer, WrongRecipient) => refused (at ++ [AtKey "source", AtKey "publication"])
                                        (NotARecipient readerText (identNameText (beneficiary offer)) publisherText src.publication)
  where
    -- An offer names a remote principal. Only the importing schema can resolve that name.
    undeclared : List PublishedRelation -> Lookup IdentName
    undeclared [] = Missing
    undeclared (offer :: rest) =
      let u = beneficiary offer in
      if any (\d => (declName e d).name == identUser u) (declarations e KPrincipal)
        then undeclared rest else Found u

    positionOf : AttrName -> List PublishedColumn -> Nat
    positionOf x as = go 0 as
      where
        go : Nat -> List PublishedColumn -> Nat
        go k [] = k
        go k (a :: rest) = if a.columnName == x then k else go (S k) rest

contractOf : List RootName -> List TargetCatalog -> (s : CheckedSchema) -> Decl (envOf s) KRelation -> ImportSource -> Either (NonEmpty Refusal) ImportContract
contractOf externalRoots catalogs s r src =
  contractWith externalRoots catalogs (envOf s) r src (publishedColumns (spellerOf (rosterNames (envOf s))) (typePin s) (heading (envOf s) r))
    (neMap (columnAt (spellerOf (rosterNames (envOf s))) (typePin s) (heading (envOf s) r)) (equalityKeys (envOf s) r).neHead)

-- Every import of one installation resolved: its contracts, or every refusal tagged with its root.
importsOf : List RootName -> List TargetCatalog -> CheckedInstallation -> Either (List BundleRefusal) (List ImportContract)
importsOf externalRoots catalogs i =
  let s = installationSchema i
      results = concatMap (\r => case definition s r of
                  ImportedFrom src => [contractOf externalRoots catalogs s r src]
                  _ => []) (declarations (envOf s) KRelation)
      refusals = concatMap (\x => case x of { Left rs => map (MkBundleRefusal (schemaRoot (envOf s))) (neToList rs); Right _ => [] }) results
  in case refusals of
       [] => Right (concatMap (\x => case x of { Right c => [c]; Left _ => [] }) results)
       rs => Left rs

||| Whether a publisher's relation is a closed insert-only base table (non-erasable `g.kept`): no row it holds can ever
||| leave or mutate, and it has a physical PostgreSQL primary key that a cross-installation `FOREIGN KEY` can target.
export
closedBasePublished : (ps : CheckedSchema) -> Decl (envOf ps) KRelation -> Bool
closedBasePublished ps r = case (definition ps r, erasableGroupOf ps r) of
  (BaseInsertOnly _, Missing) => True
  _ => False

-- Pure, row-local, immutable scalar terms over Logical.Expr (zero claims, zero clock, zero opaque SQL calls, zero
-- session-dependent STABLE casts): evaluating the term on an existing tuple yields the exact same value forever.
mutual
  pureExpr : {0 r : Roster} -> {0 ctx : List (Heading r)} -> {0 tp : ScalarTy r} -> Expr {r} ctx tp -> Bool
  pureExpr (ECol _ _) = True
  pureExpr (ELit _ _) = True
  pureExpr (EParam _ _) = False
  pureExpr (EClaim _) = False
  pureExpr ETransactionTime = False
  pureExpr (EStamp _ _ _) = False
  pureExpr (ECall _ _ _) = False
  pureExpr (EApply f args) = (case fnStability f of { IsImmutable => True; IsStable _ => False }) && pureArgs args
  pureExpr (EAnd a b cs) = pureExpr a && pureExpr b && pureExprList cs
  pureExpr (EOr a b cs) = pureExpr a && pureExpr b && pureExprList cs
  pureExpr (ENot a) = pureExpr a
  pureExpr (ECond p t f) = pureExpr p && pureExpr t && pureExpr f
  pureExpr (EIn a _ _) = pureExpr a
  pureExpr (ESumTag _ a) = pureExpr a
  pureExpr (ESumField a _ _ _) = pureExpr a
  pureExpr (ESumMake _ _ as) = pureNamedArgs as
  pureExpr (ECases s a as) = pureExpr s && pureCaseArm a && pureCaseArms as

  pureArgs : {0 r : Roster} -> {0 ctx : List (Heading r)} -> {0 ts : List (ScalarTy r)} -> Args {r} ctx ts -> Bool
  pureArgs ArgNil = True
  pureArgs (ArgCons e rest) = pureExpr e && pureArgs rest

  pureNamedArgs : {0 r : Roster} -> {0 ctx : List (Heading r)} -> NamedArgs {r} ctx -> Bool
  pureNamedArgs NamedNil = True
  pureNamedArgs (NamedCons _ _ e rest) = pureExpr e && pureNamedArgs rest

  pureCaseArm : {0 r : Roster} -> {0 ctx : List (Heading r)} -> {0 tp : ScalarTy r} -> CaseArm {r} ctx tp -> Bool
  pureCaseArm (MkCaseArm _ e) = pureExpr e

  pureCaseArms : {0 r : Roster} -> {0 ctx : List (Heading r)} -> {0 tp : ScalarTy r} -> List (CaseArm {r} ctx tp) -> Bool
  pureCaseArms [] = True
  pureCaseArms (a :: as) = pureCaseArm a && pureCaseArms as

  pureExprList : {0 r : Roster} -> {0 ctx : List (Heading r)} -> List (Expr {r} ctx TyBool) -> Bool
  pureExprList [] = True
  pureExprList (e :: es) = pureExpr e && pureExprList es

pureProj : {0 r : Roster} -> {0 ctx : List (Heading r)} -> {0 fs : List (Attribute r)} -> Proj {r} ctx fs -> Bool
pureProj ProjNil = True
pureProj (ProjCons e rest) = pureExpr e && pureProj rest

pureBuiltin : {0 r : Roster} -> {0 ctx : List (Heading r)} -> {0 f : BuiltinFn r} -> Builtin {r} ctx f -> Bool
pureBuiltin (BRest a b) = pureExpr a && pureExpr b
pureBuiltin (BSplit a _) = pureExpr a
pureBuiltin (BSplitLast a _) = pureExpr a
pureBuiltin (BTokens a) = pureExpr a
pureBuiltin (BSeries a b) = pureExpr a && pureExpr b
pureBuiltin (BSumArm _ c _ _ _ _) = pureExpr c

pureOrderKey : {0 r : Roster} -> {0 ctx : List (Heading r)} -> OrderKey {r} ctx -> Bool
pureOrderKey (MkOrderKey e _) = pureExpr e

pureOrderBy : {0 r : Roster} -> {0 ctx : List (Heading r)} -> OrderBy {r} ctx -> Bool
pureOrderBy (MkOrderBy k ks) = pureOrderKey k && all pureOrderKey ks

||| Whether a publisher's relation is closed (monotonically growing only — rows once present never vanish or change):
||| either a non-erasable insert-only base relation (`closedBasePublished`), or a gate-free positive-only derived
||| relation (`DerivedBody`) built exclusively from monotone relational operators (`Join`, `FacetUnion`, `Fix`, `Let`,
||| `DJoin DInner`, `DJoin DSemi`, unlimited `OrderLimit`) and pure immutable expressions over `closedPublished`
||| relations (zero antijoins, zero existence marks, zero aggregations, zero limits, zero clock/claim/SQL-function
||| reads, and zero mutable or erasable base relations).
export
closedPublished : (ls : LogicalSet) -> Decl (envOf (schemaOf ls)) KRelation -> Bool
closedPublished ls rel0 =
  closedRel (schemaOf ls) (relationsIR ls) (S (declarationCount (envOf (schemaOf ls)) KRelation)) rel0
  where
    mutual
      hasAccumulatedCol : (ps : CheckedSchema) -> Decl (envOf ps) KRelation -> Bool
      hasAccumulatedCol ps r =
        any (\c => case columnRole ps c of { Accumulated => True; _ => False }) (neToList (columns ps r))

      closedRel : (ps : CheckedSchema) -> List (RelationIR ps) -> Nat -> Decl (envOf ps) KRelation -> Bool
      closedRel _ _ Z _ = False
      closedRel ps rels (S f) r = case (definition ps r, erasableGroupOf ps r) of
        (BaseInsertOnly _, Missing) => not (hasAccumulatedCol ps r)
        (DerivedBody dr, Missing) =>
          null dr.gates && (case findFirst (\ir => ir.relDecl == r) rels of
            Found (MkRelationIR _ (Intensional body) _) => monotoneRel ps rels f body
            _ => False)
        _ => False

      monotoneAtom : (ps : CheckedSchema) -> List (RelationIR ps) -> Nat
                  -> {0 renv, cenv : List (Heading (rosterOf (envOf ps)))} -> {0 h : Heading (rosterOf (envOf ps))}
                  -> Atom {r = rosterOf (envOf ps)} renv cenv h -> Bool
      monotoneAtom ps rels f (AtomRel (MkRelRef q _ _ _)) = case relationNamed ps q of
        Found r' => closedRel ps rels f r'
        Missing => False
      monotoneAtom ps rels f (AtomDerived (MkDerivedRef q _ _)) = case relationNamed ps q of
        Found r' => closedRel ps rels f r'
        Missing => False
      monotoneAtom _ _ _ (AtomLet _ _) = True
      monotoneAtom _ _ _ (AtomValues _ _) = True
      monotoneAtom _ _ _ (AtomRows _ _) = False
      monotoneAtom _ _ _ (AtomCall _ _ _) = False

      monotoneAtoms : (ps : CheckedSchema) -> List (RelationIR ps) -> Nat
                   -> {0 renv, cenv, out : List (Heading (rosterOf (envOf ps)))}
                   -> Atoms {r = rosterOf (envOf ps)} renv cenv out -> Bool
      monotoneAtoms _ _ _ AtomsNil = True
      monotoneAtoms ps rels f (AtomsSnoc rest a) = monotoneAtoms ps rels f rest && monotoneAtom ps rels f a
      monotoneAtoms ps rels f (AtomsBuiltin rest b _) = monotoneAtoms ps rels f rest && pureBuiltin b

      monotoneRel : (ps : CheckedSchema) -> List (RelationIR ps) -> Nat
                 -> {0 renv, cenv : List (Heading (rosterOf (envOf ps)))} -> {0 h : Heading (rosterOf (envOf ps))}
                 -> Rel {r = rosterOf (envOf ps)} renv cenv h -> Bool
      monotoneRel ps rels f (Join _ atoms sel p _ _) =
        monotoneAtoms ps rels f atoms && pureExprList sel && pureProj p
      monotoneRel _ _ _ (GroupBy _ _ _ _) = False
      monotoneRel ps rels f (OrderLimit input (ExactOrder o Unlimited) _) =
        pureOrderBy o && monotoneRel ps rels f input
      monotoneRel _ _ _ (OrderLimit _ _ _) = False
      monotoneRel ps rels f (FacetUnion a b rest _) =
        monotoneRel ps rels f a && monotoneRel ps rels f b && monotoneRels ps rels f rest
      monotoneRel ps rels f (Fix base arm _) =
        monotoneRel ps rels f base && monotoneRel ps rels f arm
      monotoneRel ps rels f (Let bound body _) =
        monotoneRel ps rels f bound && monotoneRel ps rels f body
      monotoneRel ps rels f (DJoin DInner left right (InnerOut _ p) _) =
        monotoneRel ps rels f left && monotoneRel ps rels f right && pureProj p
      monotoneRel ps rels f (DJoin DSemi left right SemiOut _) =
        monotoneRel ps rels f left && monotoneRel ps rels f right
      monotoneRel _ _ _ (DJoin DAnti _ _ _ _) = False
      monotoneRel _ _ _ (DJoin DMark _ _ _ _) = False

      monotoneRels : (ps : CheckedSchema) -> List (RelationIR ps) -> Nat
                  -> {0 renv, cenv : List (Heading (rosterOf (envOf ps)))} -> {0 h : Heading (rosterOf (envOf ps))}
                  -> List (Rel {r = rosterOf (envOf ps)} renv cenv h) -> Bool
      monotoneRels _ _ _ [] = True
      monotoneRels ps rels f (x :: xs) = monotoneRel ps rels f x && monotoneRels ps rels f xs

-- Stamp the dedicated law barrier view onto an import contract once checkBundle proved the publisher's relation closed.
withLawView : ImportContract -> ImportContract
withLawView (MkImportContract c r p pub proj def off bnd offers ex _) =
  let lv = spellIn (ImportsSchema c) (Content BarrierContent (lawViewName p c pub proj bnd)) in
  MkImportContract c r p pub proj def off bnd offers ex (Just lv)

-- What one inclusion into an import's key comes to: its foreign key (with the consumer's local import name), or its refusal.
data Referenced = ReferenceLaid (RootName, QualName) BundleReference | ReferenceRefused BundleRefusal | ReferenceBroken Ice

-- Every inclusion into an import's key of one installation, against its publisher's relation (in `members` or
-- `externals`): the publication the import's contract binds, whose relation must be a closed base relation
-- (`closedBasePublished`, ReferencedOpen otherwise — PostgreSQL foreign keys require a base table) whose primary key is
-- exactly the columns the inclusion names (ReferencedOffKey otherwise).
referencesOf : List (RootName, CheckedInstallation) -> List ExternalCatalog -> List ImportContract -> CheckedInstallation -> List Referenced
referencesOf members externals contracts i =
  let s = installationSchema i
      root = rootOf i in
  map (one s root) (importReferences s)
  where
    checkBase : (s : CheckedSchema) -> RootName -> RootName -> ImportReference s -> QualName -> NonEmpty (IdentName, IdentName)
             -> Bool -> QualName -> List String -> Referenced
    checkBase s root pubRoot ref q named isClosedBase pubRel keyNames =
      let at = declAt (envOf s) ref.constraint ++ [AtKey "rule", AtKey "to", AtKey "relation"]
          refused = \k => ReferenceRefused (MkBundleRefusal root (refuseAt at (ImportNotHeld q k)))
          namedKeys = map (identNameText . snd) (neToList named) in
      if not isClosedBase then refused ReferencedOpen
      else if not (andB (length keyNames == length namedKeys) (all (\c => elem c namedKeys) keyNames)) then refused ReferencedOffKey
      else ReferenceLaid (root, q) (MkBundleReference root pubRoot (declName (envOf s) ref.constraint) (declName (envOf s) ref.child) pubRel named)

    one : (s : CheckedSchema) -> RootName -> ImportReference s -> Referenced
    one s root ref =
      let q = declName (envOf s) ref.parent
          named = neMap (\pr => (columnName s pr.childColumn, columnName s pr.parentColumn)) ref.pairs in
      case findFirst (\k => contractConsumer k == root && contractRelation k == q) contracts of
        Missing => ReferenceBroken (MkIce InCheckPublished (Missed (LookupDecl (MkDeclPath DeclRelation q))))
        Found k => case findFirst (\(r, _) => r == contractPublisher k) members of
          Found (pubRoot, pi) =>
            let ps = installationSchema pi in
            case findFirst (\p => declName (envOf ps) p == contractPublication k) (declarations (envOf ps) KPublication) of
              Missing => ReferenceBroken (MkIce InCheckPublished (Missed (LookupDecl (MkDeclPath DeclPublication (contractPublication k)))))
              Found p =>
                let r = publicationRelation ps p
                    keyNames = map (identNameText . columnName ps) (neToList (primaryKey ps r)) in
                checkBase s root pubRoot ref q named (closedBasePublished ps r) (declName (envOf ps) r) keyNames
          Missing => case findFirst (\ext => ext.root == contractPublisher k) externals of
            Missing => ReferenceBroken (MkIce InCheckPublished (Missed (LookupDecl (MkDeclPath DeclRelation q))))
            Found ext => case findExternalPublication (contractPublication k) ext of
              Missing => ReferenceBroken (MkIce InCheckPublished (Missed (LookupDecl (MkDeclPath DeclPublication (contractPublication k)))))
              Found pub => case pub.backing of
                ExtBase cb pubRel pk _ =>
                  checkBase s root ext.root ref q named cb pubRel (map identNameText (neToList pk))
                ExtDerived _ _ _ =>
                  let at = declAt (envOf s) ref.constraint ++ [AtKey "rule", AtKey "to", AtKey "relation"] in
                  ReferenceRefused (MkBundleRefusal root (refuseAt at (ImportNotHeld q ReferencedOpen)))

-- What one non-FK law reading an imported relation comes to: proved closed on its publisher, refused (ReferencedOpen),
-- or broken.
data LawChecked = LawImportClosed (RootName, QualName) | LawImportRefused BundleRefusal | LawImportBroken Ice

-- Every non-FK integrity law of one installation reading an imported relation (set-wise inclusion, denial constraint,
-- probed derived tuple constraint, or probed derived key): its publisher's relation must be closed (`closedPublished`:
-- non-erasable BaseInsertOnly or monotone DerivedBody), else refused ReferencedOpen (GZ1108) at the law's node.
lawClosedOf : List (RootName, CheckedInstallation) -> List ExternalCatalog -> List ImportContract -> CheckedInstallation -> List LawChecked
lawClosedOf members externals contracts i =
  let s = installationSchema i
      root = rootOf i in
  map (one s root) (lawImportReads s)
  where
    one : (s : CheckedSchema) -> RootName -> LawImportRead s -> LawChecked
    one s root lr =
      let q = declName (envOf s) lr.relation in
      case findFirst (\k => contractConsumer k == root && contractRelation k == q) contracts of
        Missing => LawImportBroken (MkIce InCheckPublished (Missed (LookupDecl (MkDeclPath DeclRelation q))))
        Found k => case findFirst (\(r, _) => r == contractPublisher k) members of
          Found (_, pi) =>
            let ls = installationLogical pi in
            case findFirst (\p => declName (envOf (schemaOf ls)) p == contractPublication k) (declarations (envOf (schemaOf ls)) KPublication) of
              Missing => LawImportBroken (MkIce InCheckPublished (Missed (LookupDecl (MkDeclPath DeclPublication (contractPublication k)))))
              Found p =>
                if closedPublished ls (publicationRelation (schemaOf ls) p)
                  then LawImportClosed (root, q)
                  else LawImportRefused (MkBundleRefusal root (refuseAt lr.at (ImportNotHeld q ReferencedOpen)))
          Missing => case findFirst (\ext => ext.root == contractPublisher k) externals of
            Missing => LawImportBroken (MkIce InCheckPublished (Missed (LookupDecl (MkDeclPath DeclRelation q))))
            Found ext => case findExternalPublication (contractPublication k) ext of
              Missing => LawImportBroken (MkIce InCheckPublished (Missed (LookupDecl (MkDeclPath DeclPublication (contractPublication k)))))
              Found pub =>
                if pub.closedLaw
                  then LawImportClosed (root, q)
                  else LawImportRefused (MkBundleRefusal root (refuseAt lr.at (ImportNotHeld q ReferencedOpen)))

||| A request's installations checked together beside external published catalogs (`externals`, pinned by digest):
||| each root once across members and externals (a duplicate root is an internal error), each publisher's catalog, and
||| every import's contract, foreign-key reference and law barrier view.
export
checkBundleWithExternal : List ExternalCatalog -> NonEmpty CheckedInstallation -> BundleCheck
checkBundleWithExternal externals is =
  let members = map (\i => (rootOf i, i)) (neToList is)
      extRoots = map (.root) externals
      roots = map (identNameText . fst) members ++ map identNameText extRoots in
  if length (nub roots) /= length roots then BundleIce (MkIce InCheckPublished (TwoWhereOne TwiceArtifact WholeInstallation))
  else case (traverse catalogOf (neToList is), traverse externalCatalogOf externals) of
    (Left ice, _) => BundleIce ice
    (_, Left ice) => BundleIce ice
    (Right memberCatalogs, Right extCatalogs) =>
      let catalogs = memberCatalogs ++ extCatalogs
          results = map (importsOf extRoots catalogs) (neToList is)
          refusals = concatMap (\x => case x of { Left rs => rs; Right _ => [] }) results
          contracts = concatMap (\x => case x of { Right cs => cs; Left _ => [] }) results in
      case refusals of
        (r :: rs) => BundleRefused (MkNonEmpty r rs)
        [] =>
          let referenced = concatMap (referencesOf members externals contracts) (neToList is)
              lawChecked = concatMap (lawClosedOf members externals contracts) (neToList is)
              broken : List Ice
              broken = concatMap (\x => case x of { ReferenceBroken ice => [ice]; _ => [] }) referenced
                         ++ concatMap (\x => case x of { LawImportBroken ice => [ice]; _ => [] }) lawChecked
              lawRefusals : List BundleRefusal
              lawRefusals = concatMap (\x => case x of { ReferenceRefused r => [r]; _ => [] }) referenced
                              ++ concatMap (\x => case x of { LawImportRefused r => [r]; _ => [] }) lawChecked in
          case broken of
            (ice :: _) => BundleIce ice
            [] => case lawRefusals of
              (r :: rs) => BundleRefused (MkNonEmpty r rs)
              [] =>
                let lawTargets : List (RootName, QualName)
                    lawTargets = concatMap (\x => case x of { ReferenceLaid t _ => [t]; _ => [] }) referenced
                                   ++ concatMap (\x => case x of { LawImportClosed t => [t]; _ => [] }) lawChecked
                    sealed = map (\k => if elem (contractConsumer k, contractRelation k) lawTargets then withLawView k else k) contracts in
                Bundled (MkCheckedBundle members externals catalogs sealed
                           (concatMap (\x => case x of { ReferenceLaid _ b => [b]; _ => [] }) referenced))

||| A request's installations checked together with no external catalogs.
export
checkBundle : NonEmpty CheckedInstallation -> BundleCheck
checkBundle = checkBundleWithExternal []
