||| A request's installations checked together: what each publishes, held once per publisher (TargetCatalog, keyed so
||| no two offers share a name and a recipient), and every import of every installation resolved against its
||| publisher's catalogue into its ImportContract. The checker alone mints the proof a read resolves a publication (its
||| relation, every attribute at its exact domain, a key of the publication when it binds one, the reading principal
||| among its recipients), so a read of another installation's private relation, or of a projection whose shape
||| changed, does not check; and an import from an installation the request does not hold is refused, never assumed.
module Grizzle.Check.Published

import Data.List
import Data.List.Elem
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Name
import Grizzle.Encoding.Sha256
import Grizzle.Logical.Rel
import Grizzle.Desc.Interface
import Grizzle.Desc.Ast
import Grizzle.Check.Schema.Verdict
import Grizzle.Roster
import Grizzle.Schema.Env
import Grizzle.Check.Catalogue
import Grizzle.Check.Installation

%default total

||| How a read binds a publication: by the attributes of one of its keys, or a scan binding none.
public export
data KeyBinding = UnkeyedScan | KeyedBy (NonEmpty Attribute)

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
  attributes : NonEmpty Attribute
  binding : KeyBinding

public export
publishedName : PublishedRelation -> QualName
publishedName (Publish _ _ _ ref) = relRefName ref

public export
publishedTo : PublishedRelation -> (RootName, UserName)
publishedTo (Publish r p _ _) = (r, p)

public export
publishedAttributes : PublishedRelation -> List Attribute
publishedAttributes (Publish _ _ _ (MkRelRef _ hd _ _)) = hd.attributes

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
publishedKeys : PublishedRelation -> List (List Attribute)
publishedKeys (Publish _ _ _ (MkRelRef _ hd keys _)) = concatMap keyAttributes (neToList keys)
  where
    keyAttributes : NonEmpty Nat -> List (List Attribute)
    keyAttributes k = case foundAll (map (\i => case drop i hd.attributes of { (a :: _) => Found a; [] => Missing }) (neToList k)) of
      Found as => [as]
      Missing => []

||| Two attribute lists naming the same attributes, in any order.
public export
sameSet : List Attribute -> List Attribute -> Bool
sameSet a b = andB (all (\x => any (\y => y.attributeName == x.attributeName) b) a)
                   (all (\x => any (\y => y.attributeName == x.attributeName) a) b)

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

-- The catalog's offers of a publication, to any recipient.
offersOf : TargetCatalog -> QualName -> List PublishedRelation
offersOf c q = filter (\p => publishedName p == q) (map snd (mapToList c.offers))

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

-- The attributes of `wanted` the offer does not hold at the domain wanted.
changedDomains : PublishedRelation -> List Attribute -> List Attribute
changedDomains p wanted =
  concatMap (\a => case findFirst (\b => b.attributeName == a.attributeName) (publishedAttributes p) of
                     Found b => if b.attributeTy == a.attributeTy then [] else [a]
                     Missing => [a]) wanted

-- Whether a binding binds a key of the offer (a scan binds none, and needs none).
bindsKey : PublishedRelation -> KeyBinding -> Bool
bindsKey _ UnkeyedScan = True
bindsKey p (KeyedBy ks) = any (sameSet (neToList ks)) (publishedKeys p)

||| Resolve one occurrence against the publisher's checked catalog, refused at `at` naming both installations.
public export
resolveRead : (at : JsonPath) -> TargetCatalog -> (o : Occurrence) -> Verdict ResolvedRead
resolveRead at c o =
  let rel = o.relation
      reader = userNameText o.readerRoot
      publisher = userNameText o.publisher
  in if not (c.publisher == o.publisher) then declinedAt at (PrivateAcrossInstallations reader publisher rel)
  else case offersOf c rel of
    [] => declinedAt at (PrivateAcrossInstallations reader publisher rel)
    _ => case lookupMap (rel, o.readerRoot, o.principal) c.offers of
      Missing => declinedAt at (NotARecipient reader (userNameText o.principal) publisher rel)
      Found p => case changedDomains p (neToList o.attributes) of
        (w :: ws) => Declined (neMap (\x => refuseAt at (PublishedDomainChanged reader publisher rel (userNameText x.attributeName))) (MkNonEmpty w ws))
        [] => if bindsKey p o.binding
                then Accepted (MkResolvedRead o p MkResolvesPublished)
                else declinedAt at (PublishedKeyUnused reader publisher rel)

--------------------------------------------------------------------------------
-- The bundle
--------------------------------------------------------------------------------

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
  definition : Digest
  offeredTo : NonEmpty UserName
  heading : List Attribute
  binding : NonEmpty Attribute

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
contractHeading : ImportContract -> List Attribute
contractHeading = (.heading)

export
contractBinding : ImportContract -> NonEmpty Attribute
contractBinding = (.binding)

||| The barrier view B(u, I) (Neon barrier-1 verdicts Q1.1, Q5): the one relation principal `u` of the consumer reads
||| import `imp` by, in the consumer's imports schema, named by `u` and the imported relation. Minted only for a
||| principal the publication is offered to (`offered`), so a read of an import by any other principal names no view.
export
data BarrierViewRef : (0 u : UserName) -> (0 imp : ImportContract) -> Type where
  MkBarrierViewRef : QualIdent -> (0 offered : Elem u (neToList (contractOfferedTo imp))) -> BarrierViewRef u imp

export
barrierViewName : BarrierViewRef u imp -> QualIdent
barrierViewName (MkBarrierViewRef q _) = q

-- Every element of a list with the proof it is one.
elemsOf : (xs : List a) -> List (x ** Elem x xs)
elemsOf [] = []
elemsOf (x :: xs) = (x ** Here) :: map (\(y ** p) => (y ** There p)) (elemsOf xs)

||| Every barrier view of an import, one per principal the publication is offered to. The imported relation's name is
||| an author's (the checker admitted it), so a name that is none is an internal error.
export
barrierViews : (imp : ImportContract) -> Either Ice (List (u ** BarrierViewRef u imp))
barrierViews imp = case userName imp.relation.name of
  NotUserName _ _ => Left (MkIce InCheckPublished (Unadmitted (AdmittedName (SubjectRelation imp.relation))))
  IsUserName rel =>
    Right (map (\(u ** offered) => (u ** MkBarrierViewRef (spellIn (ImportsSchema imp.consumer) (BarrierView u rel)) offered))
               (elemsOf (neToList imp.offeredTo)))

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

-- One import of `consumer` resolved against the request's catalogs: its contract, or its refusals at its nodes.
contractOf : List TargetCatalog -> (s : CheckedSchema) -> Decl (envOf s) KRelation -> ImportSource -> Either (NonEmpty Refusal) ImportContract
contractOf catalogs s r src =
  let consumer = schemaRoot (envOf s)
      reader = MkSchemaName (userNameText consumer)
      publisher = MkSchemaName (userNameText src.installation)
      readerText = userNameText consumer
      publisherText = userNameText src.installation
      at = declAt (envOf s) r ++ [AtKey "definition"]
      wanted = map (\c => MkAttribute (columnName s c) (columnType s c)) (neToList (columns s r))
      key = neMap (\c => MkAttribute (columnName s c) (columnType s c)) (primaryKey s r)
      refused : JsonPath -> RefusalKind -> Either (NonEmpty Refusal) ImportContract
      refused p k = Left (neSingleton (refuseAt p k)) in
  case findFirst (\c => c.publisher == src.installation) catalogs of
    Missing => refused (at ++ [AtKey "source", AtKey "installation"]) (PublisherNotInRequest reader publisher)
    Found c => case filter (\p => fst (publishedTo p) == consumer) (offersOf c src.publication) of
      [] => refused (at ++ [AtKey "source", AtKey "publication"]) (PrivateAcrossInstallations readerText publisherText src.publication)
      (p :: ps) => case changedDomains p wanted of
        (w :: ws) => Left (neMap (\x => refuseAt (at ++ [AtKey "heading", AtIndex (positionOf x wanted)])
                                              (PublishedDomainChanged readerText publisherText src.publication (userNameText x.attributeName))) (MkNonEmpty w ws))
        [] => if not (publishedDefinition p == src.definition)
                then refused (at ++ [AtKey "source", AtKey "definition"])
                       (PublishedDefinitionChanged reader publisher src.publication (publishedDefinition p))
              else if bindsKey p (KeyedBy key)
                then Right (MkImportContract consumer (declName (envOf s) r) src.installation src.publication (publishedDefinition p)
                              (neMap (snd . publishedTo) (MkNonEmpty p ps)) wanted key)
                else refused (declAt (envOf s) r ++ [AtKey "key"]) (PublishedKeyUnused readerText publisherText src.publication)
  where
    positionOf : Attribute -> List Attribute -> Nat
    positionOf x as = go 0 as
      where
        go : Nat -> List Attribute -> Nat
        go k [] = k
        go k (a :: rest) = if a.attributeName == x.attributeName then k else go (S k) rest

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
