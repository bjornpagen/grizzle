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
import Grizzle.Check.Place
import Grizzle.Name
import Grizzle.Encoding.Sha256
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

-- A verdict of one refusal where a read stands (a program's reads are Check.Unfold's splices, Place.TermAt).
declinedTerm : TermAt x -> RefusalKind -> Verdict a
declinedTerm p k = Declined (neSingleton (refuseTerm p k))

resolveOffer : TermAt x -> (c : TargetCatalog) -> (o : Occurrence) ->
               (0 owner : (c.publisher == o.publisher) = True) -> Verdict ResolvedRead
resolveOffer at c o owner with (lookupMap (o.relation, o.readerRoot, o.principal) c.offers) proof grant
  _ | Missing = declinedTerm at (NotARecipient (userNameText o.readerRoot) (userNameText o.principal)
                                           (userNameText o.publisher) o.relation)
  _ | Found p with (changedDomains p (neToList o.attributes)) proof fields
    _ | (w :: ws) = Declined (neMap (\x => refuseTerm at (PublishedDomainChanged (userNameText o.readerRoot)
                                   (userNameText o.publisher) o.relation (attrNameText x.columnName))) (MkNonEmpty w ws))
    _ | [] = case checkBool (bindsKey p o.binding) of
      IsTrue ok => Accepted (MkResolvedRead o p c owner grant fields ok)
      IsFalse _ => declinedTerm at (PublishedKeyUnused (userNameText o.readerRoot) (userNameText o.publisher) o.relation)

export
resolveRead : TermAt x -> TargetCatalog -> Occurrence -> Verdict ResolvedRead
resolveRead at c o = case checkBool (c.publisher == o.publisher) of
  IsFalse _ => privateRead
  IsTrue owner => case offersOf c o.relation of
    [] => privateRead
    _ => resolveOffer at c o owner
  where
    privateRead : Verdict ResolvedRead
    privateRead = declinedTerm at (PrivateAcrossInstallations (userNameText o.readerRoot) (userNameText o.publisher) o.relation)

--------------------------------------------------------------------------------
-- The bundle
--------------------------------------------------------------------------------

-- Both the proof and the exported dependency use the import's own column positions.
requirement : RootName -> UserName -> Digest -> QualName -> (h : List PublishedColumn) ->
              NonEmpty (Fin (length h)) -> PublishedRelation
requirement r u pin q h key = Publish r u pin (MkPublishedRef q h (neSingleton (neMap finToNat key)))

-- Each reader is paired with its own offer. A witness for the first principal
-- cannot be reused for a second user, even if their headings coincide.
data Grants : (UserName -> PublishedRelation) -> List PublishedRelation -> List UserName -> Type where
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

grants : (need : UserName -> PublishedRelation) -> (ps : List PublishedRelation) ->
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
  0 exact : Grants (\u => requirement consumer u definition publication projection binding) offers (neToList offeredTo)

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

demand : ImportContract -> UserName -> PublishedRelation
demand imp u = requirement imp.consumer u imp.definition imp.publication imp.projection imp.binding

||| The barrier view B(u, I) (Neon barrier-1 verdicts Q1.1, Q5): the one relation principal `u` of the consumer reads
||| import `imp` by, in the consumer's imports schema, named by `u` and the imported relation. Minted only for a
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

||| A request's installations checked together: each installation once by its root, each publisher's catalog, and every
||| import's contract. Built only by checkBundle.
export
record CheckedBundle where
  constructor MkCheckedBundle
  members : List (RootName, CheckedInstallation)
  catalogs : List TargetCatalog
  contracts : List ImportContract

export
bundleMembers : CheckedBundle -> List (RootName, CheckedInstallation)
bundleMembers = (.members)

export
bundleCatalogs : CheckedBundle -> List TargetCatalog
bundleCatalogs = (.catalogs)

export
bundleContracts : CheckedBundle -> List ImportContract
bundleContracts = (.contracts)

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

-- Where an import's refusal stands: a member of its source, its key, or an attribute of its heading by name.
data ImportSite = SiteInstallation | SitePublication | SiteDefinition | SiteKey | SiteHeading String

-- A refusal of an imported relation at its site, from the relation's place.
importRefusal : DeclPlace KRelation -> ImportSite -> RefusalKind -> Refusal
importRefusal (MkDeclPlace rd ra) site k = on rd.definition (relationDefinition ra)
  where
    on : (df : DefinitionDesc) -> At df -> Refusal
    on (DefinitionImported key src hd) da = case site of
      SiteInstallation => refusePlaced (importSourceInstallation (definitionImportedSource da)) k
      SitePublication => refusePlaced (importSourcePublication (definitionImportedSource da)) k
      SiteDefinition => refusePlaced (importSourceDefinition (definitionImportedSource da)) k
      SiteKey => refusePlaced (definitionImportedKey da) k
      SiteHeading n => case findFirst (\(MkAttribute an _ ** _) => an.text == n) (neToList (withPlaces1 hd (places1 (definitionImportedHeading da)))) of
        Found (_ ** aa) => refusePlaced aa k
        Missing => refusePlaced (definitionImportedHeading da) k
    on _ da = refusePlaced da k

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
      refused : ImportSite -> RefusalKind -> Either (NonEmpty Refusal) ImportContract
      refused site k = Left (neSingleton (importRefusal (declPlace e r) site k)) in
  case findFirst (\c => c.publisher == src.installation) catalogs of
    Missing => refused SiteInstallation (PublisherNotInRequest reader publisher)
    Found c => case filter (\p => fst (publishedTo p) == consumer) (offersOf c src.publication) of
      [] => refused SitePublication (PrivateAcrossInstallations readerText publisherText src.publication)
      (p :: ps) => case undeclared (p :: ps) of
        Found u => refused SitePublication
                          (UnknownDeclaration DeclPrincipal (userNameText u) NoNearest)
        Missing =>
          let badColumn : String -> Either (NonEmpty Refusal) ImportContract
              badColumn name = refused (SiteHeading name)
                                 (PublishedDomainChanged readerText publisherText src.publication name)
          in case grants (\u => requirement consumer u src.definition src.publication wanted key) (p :: ps) of
            Fits prf => Right (MkImportContract consumer (declName e r) src.installation
                                   src.publication wanted
                                   src.definition (MkNonEmpty (beneficiary p) (map beneficiary ps)) key (p :: ps) prf)
            Differs (_, MissingColumn name) => badColumn name
            Differs (_, ChangedType name _ _) => badColumn name
            Differs (_, ChangedKeys) => refused SiteKey (PublishedKeyUnused readerText publisherText src.publication)
            Differs (offer, ChangedDefinition) => refused SiteDefinition
                                          (PublishedDefinitionChanged reader publisher src.publication src.definition (publishedDefinition offer))
            Differs (offer, WrongRecipient) => refused SitePublication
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
        [] => Bundled (MkCheckedBundle members catalogs contracts)
