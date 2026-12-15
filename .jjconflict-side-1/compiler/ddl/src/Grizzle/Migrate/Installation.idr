||| Every cross-installation read in a candidate database must resolve against that candidate's published relations.
||| A retained generation in a running database can never justify a missing column in a proposed migration.
module Grizzle.Migrate.Installation

import Data.DPair
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
<<<<<<< b2530a9e67db7efe8ee29c834ee5ea9a8d0bee79
=======
import Data.List
>>>>>>> 2767f5df7ada45c5318a690459a87c70343cfa4a
=======
import Data.List
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Data.List
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Data.List
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Data.List
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Data.List.Elem
import Data.List.Quantifiers
import Decidable.Equality
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Encoding.Sha256
import Grizzle.Types
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Grizzle.Json
import Grizzle.Name
import Grizzle.Logical.Rel
<<<<<<< b2530a9e67db7efe8ee29c834ee5ea9a8d0bee79
=======
import public Grizzle.Desc.Interface
>>>>>>> 2767f5df7ada45c5318a690459a87c70343cfa4a
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.TypeSpelling
import Grizzle.Json
import Grizzle.Name
import Grizzle.Logical.Rel
import public Grizzle.Desc.Interface
import public Grizzle.Check.Projection
import Grizzle.Ice
import Grizzle.Check.Published
import Grizzle.Check.Dependencies
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

%default total

||| The contract digest identifies the exact binding at this position in the owner's migration history.
public export
record Version where
  constructor MkVersion
  root : RootName
  ordinal : Nat
  contract : Digest

export
Eq Version where
  x == y = x.root == y.root && x.ordinal == y.ordinal && x.contract == y.contract

||| A successor takes its root and position from the exact version it follows.
public export
data Predecessor = Initial RootName | Following Version

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
<<<<<<< b2530a9e67db7efe8ee29c834ee5ea9a8d0bee79
||| A checked projection offered to one consumer principal. The digest identifies the definition and its policy.
||| RelRef carries the qualified heading and all ordered keys, primary key first.
public export
data PublishedRelation : Type where
  Publish : {0 h : Heading} -> (recipient : RootName) -> (principal : UserName) -> (definition : Digest)
         -> RelRef h -> PublishedRelation

public export
record ReadDependency where
  constructor Reads
  publisher : RootName
  required : PublishedRelation

=======
>>>>>>> 2767f5df7ada45c5318a690459a87c70343cfa4a
=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
public export
record Generation where
  constructor MkGeneration
  predecessor : Predecessor
  contract : Digest
  published : List PublishedRelation
  reads : List ReadDependency

export
versionOf : Generation -> Version
versionOf g = case g.predecessor of
  Initial r   => MkVersion r 0 g.contract
  Following v => MkVersion v.root (S v.ordinal) g.contract

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| Only a successful lookup supplies an edge with both versions and the projection the reader requested.
export
<<<<<<< b2530a9e67db7efe8ee29c834ee5ea9a8d0bee79
data ReadEdge = Matched Version Version PublishedRelation
=======
data ReadEdge = Matched Version Version ReadProjection
>>>>>>> 2767f5df7ada45c5318a690459a87c70343cfa4a

export
withReadEdge : ReadEdge -> ((consumer, publisher : Version) -> (principal : UserName) -> (heading : Heading)
                        -> (definition : Digest) -> a) -> a
<<<<<<< b2530a9e67db7efe8ee29c834ee5ea9a8d0bee79
withReadEdge (Matched c p (Publish _ who d (MkRelRef _ h _))) f = f c p who h d

||| Both installations can use this name in their own schemas. Reader generations which need the very same view
||| share a dependency until the last reader retires. The publisher's version qualifies every named scalar type.
export
publicationName : ReadEdge -> ContentName
publicationName (Matched c p (Publish _ who d (MkRelRef q h keys))) =
  contentNameOf $ jsonDigest (digestDomain "grizzle.installation.read.v1" Refl) $
    JArray [ JString (userNameText p.root), JInt (cast p.ordinal), JString (digestHex p.contract)
           , JString (userNameText c.root), JString (userNameText who), JString (digestHex d)
           , JString (qualNameKey q), JArray (map column h.attributes), JArray (map key (neToList keys)) ]
=======
withReadEdge (Matched c p (Requires _ who d h _ _)) f = f c p who h d
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
predecessorRoot : Predecessor -> RootName
predecessorRoot (Initial r) = r
predecessorRoot (Following v) = v.root

||| A production generation takes both lists from its own bundle. A raw candidate can be studied by the
||| transition algebra, but cannot supply the evidence of origin needed for a migration.
export
data SealedGeneration : (0 b : CheckedBundle) -> Type where
  SealGeneration : (p : Predecessor) -> Digest -> Dependencies b (predecessorRoot p) -> SealedGeneration b

export
sealedGeneration : (b : CheckedBundle) -> Predecessor -> Digest -> Either Ice (SealedGeneration b)
sealedGeneration b p d = map (SealGeneration p d) (dependencies b (predecessorRoot p))

export
generationOfBundle : SealedGeneration b -> Generation
generationOfBundle (SealGeneration p d deps) = MkGeneration p d (publicationsOf deps) (requirementsOf deps)

||| Only a successful lookup supplies an edge with both versions and the projection the reader requested.
export
data ReadEdge = Matched Version Version PublishedRelation

export
withReadEdge : ReadEdge -> ((consumer, publisher : Version) -> (principal : UserName) -> (relation : QualName) -> (columns : List PublishedColumn)
                        -> (definition : Digest) -> a) -> a
withReadEdge (Matched c p (Publish _ who d (MkPublishedRef q cs _))) f = f c p who q cs d
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| Both installations can use this name in their own schemas. Reader generations which need the very same view
||| share a dependency until the last reader retires. The name is the exact projection and nothing else: the provider,
||| the consumer, the principal, the transitive definition digest (domain semantics and policy included), the heading
||| and the keys. A publisher redeploy that changes none of them keeps the name; a change to any one renames it.
export
publicationName : ReadEdge -> ContentName
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
publicationName (Matched c p (Requires _ who d h primary others)) =
  contentNameOf $ jsonDigest (digestDomain "grizzle.installation.read.v2" Refl) $
    JArray [ JString (userNameText p.root)
           , JString (userNameText c.root), JString (userNameText who), JString (digestHex d)
           , JString (qualNameKey h.relation), JArray (map column h.attributes), JArray (keys primary) ]
>>>>>>> 2767f5df7ada45c5318a690459a87c70343cfa4a
  where
    column : Attribute -> Json
    column a = JArray [JString a.attributeName, JString (scalarTyKey a.attributeTy)]
=======
publicationName (Matched c p (Publish _ who d (MkPublishedRef q cs keys))) =
  contentNameOf $ jsonDigest (digestDomain "grizzle.installation.read.v3" Refl) $
    JArray [ JString (userNameText p.root)
           , JString (userNameText c.root), JString (userNameText who), JString (digestHex d)
           , JString (qualNameKey q), JArray (map column cs), JArray (map key (neToList keys)) ]
  where
    column : PublishedColumn -> Json
    column a = JArray [JString (attrNameText a.columnName), JString (spellingText a.columnType), JString (digestHex a.columnPin)]
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9

    key : NonEmpty Nat -> Json
    key k = JArray (map (JInt . cast) (neToList k))

<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
<<<<<<< b2530a9e67db7efe8ee29c834ee5ea9a8d0bee79
=======
    keys : Lookup (NonEmpty Nat) -> List Json
    keys (Found k) = key k :: map key others
    keys Missing = JArray [] :: map key others

>>>>>>> 2767f5df7ada45c5318a690459a87c70343cfa4a
public export
data Difference
  = MissingColumn String
  | ChangedType String ScalarTy ScalarTy
  | ChangedKeys
  | ChangedDefinition
  | WrongRecipient

=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
publicationName (Matched _ p rel) = readViewName p.root rel

>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
publicationName (Matched _ p rel) = readViewName p.root rel

>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
publicationName (Matched _ p rel) = readViewName p.root rel

>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
public export
data InstallationError
  = RepeatedRoot RootName
  | NotAdjacent Version Version
  | RepeatedPublication Version RootName UserName QualName
  | InvalidProjection Version QualName
  | LocalRead Version QualName
  | Unavailable Version ReadDependency
  | Incompatible Version Version QualName Difference
  | UnknownVersion Version
  | ImplicitRemoval RootName
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
<<<<<<< b2530a9e67db7efe8ee29c834ee5ea9a8d0bee79
=======
  | InstalledRootsDiffer (List RootName) (List RootName)
  | TargetRootsDiffer (List RootName) (List RootName)
>>>>>>> 2767f5df7ada45c5318a690459a87c70343cfa4a
=======
  | InstalledRootsDiffer (List RootName) (List RootName)
  | TargetRootsDiffer (List RootName) (List RootName)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  | InstalledRootsDiffer (List RootName) (List RootName)
  | TargetRootsDiffer (List RootName) (List RootName)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  | InstalledRootsDiffer (List RootName) (List RootName)
  | TargetRootsDiffer (List RootName) (List RootName)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  | InstalledRootsDiffer (List RootName) (List RootName)
  | TargetRootsDiffer (List RootName) (List RootName)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- Membership in the map is membership of a current declaration of this owner. No historical index is consulted.
Address : Type
Address = (RootName, RootName, UserName, QualName)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
<<<<<<< b2530a9e67db7efe8ee29c834ee5ea9a8d0bee79
Offers : Type
Offers = TotalMap Address (Version, PublishedRelation)
=======
=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
record Offer (0 gs : List Generation) where
  constructor Offered
  owner : Generation
  declaration : PublishedRelation
  0 present : Elem owner gs
  0 grants : Elem declaration owner.published

Offers : List Generation -> Type
Offers gs = TotalMap Address (Offer gs)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
>>>>>>> 2767f5df7ada45c5318a690459a87c70343cfa4a
=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

Owners : Type
Owners = TotalMap RootName Generation

address : Version -> ReadDependency -> Address
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
<<<<<<< b2530a9e67db7efe8ee29c834ee5ea9a8d0bee79
address c (Reads p (Publish _ who _ ref)) = (p, c.root, who, relRefName ref)

-- Resolve each key by name in its own heading. Inserting a column before a key changes ordinals, never the key.
keyNames : PublishedRelation -> Lookup (List (List String))
keyNames (Publish _ _ _ (MkRelRef q h ks)) =
  if q == h.relation then collect names (neToList ks) else Missing
=======
address c (Reads p r) = (p, c.root, r.principal, r.heading.relation)

-- Resolve each key by name in its own heading. Inserting a column before a key changes ordinals, never the key.
namesIn : Heading -> List (NonEmpty Nat) -> Lookup (List (List String))
namesIn h ks = collect names ks
>>>>>>> 2767f5df7ada45c5318a690459a87c70343cfa4a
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
         then collect (\i => mapLookup attributeName (indexList i h.attributes)) ns
         else Missing

<<<<<<< b2530a9e67db7efe8ee29c834ee5ea9a8d0bee79
offer : Version -> Offers -> PublishedRelation -> Either InstallationError Offers
offer p m pub@(Publish recipient who _ ref) =
  let q = relRefName ref
      k = (p.root, recipient, who, q) in
    case keyNames pub of
      Missing => Left (InvalidProjection p q)
      Found _ => if memberMap k m
                    then Left (RepeatedPublication p recipient who q)
                    else Right (insertMap k (p, pub) m)

indexWorld : List Generation -> Either InstallationError (Owners, Offers)
indexWorld = foldlM insertOwner (emptyMap, emptyMap)
  where
    insertOwner : (Owners, Offers) -> Generation -> Either InstallationError (Owners, Offers)
    insertOwner (roots, m) g =
      let v = versionOf g in
      if memberMap v.root roots then Left (RepeatedRoot v.root) else do
        more <- foldlM (offer v) m g.published
=======
keyNames : PublishedRelation -> Lookup (List (List String))
keyNames (Publish _ _ _ (MkRelRef q h ks)) =
  if q == h.relation then namesIn h (neToList ks) else Missing
=======
address c (Reads p (Publish _ who _ ref)) = (p, c.root, who, ref.refName)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
address c (Reads p (Publish _ who _ ref)) = (p, c.root, who, ref.refName)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
address c (Reads p (Publish _ who _ ref)) = (p, c.root, who, ref.refName)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
address c (Reads p (Publish _ who _ ref)) = (p, c.root, who, ref.refName)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- Index a list without losing membership of its elements.
indexMembers : (xs : List a) -> (s -> (x : a) -> (0 pos : Elem x xs) -> Either InstallationError s) ->
               s -> Either InstallationError s
indexMembers xs f = go xs (\i => i)
  where
    go : (ys : List a) -> (0 weaken : {0 y : a} -> Elem y ys -> Elem y xs) -> s -> Either InstallationError s
    go [] _ state = Right state
    go (y :: ys) weaken state = do
      next <- f state y (weaken Here)
      go ys (\pos => weaken (There pos)) next

offer : (g : Generation) -> (0 pos : Elem g gs) -> Offers gs -> (pub : PublishedRelation) ->
        (0 grant : Elem pub g.published) -> Either InstallationError (Offers gs)
offer g pos m (Publish recipient who d ref) grant =
  let p = versionOf g
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
      q = relRefName ref
=======
      q = ref.refName
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
      q = ref.refName
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      q = ref.refName
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      q = ref.refName
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      k = (p.root, recipient, who, q) in
    case keyNames (Publish recipient who d ref) of
      Missing => Left (InvalidProjection p q)
      Found _ => if memberMap k m
                    then Left (RepeatedPublication p recipient who q)
                    else Right (insertMap k (Offered g (Publish recipient who d ref) pos grant) m)

indexWorld : (gs : List Generation) -> Either InstallationError (Owners, Offers gs)
indexWorld gs = indexMembers gs insertOwner (emptyMap, emptyMap)
  where
    insertOwner : (Owners, Offers gs) -> (g : Generation) -> (0 pos : Elem g gs) ->
                  Either InstallationError (Owners, Offers gs)
    insertOwner (roots, m) g pos =
      let v = versionOf g in
      if memberMap v.root roots then Left (RepeatedRoot v.root) else do
        more <- indexMembers g.published (offer g pos) m
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
>>>>>>> 2767f5df7ada45c5318a690459a87c70343cfa4a
        Right (insertMap v.root g roots, more)

-- A projection preserves attribute order and exact scalar types, including named refinements and their schema.
data Columns : List Attribute -> List Attribute -> Type where
  Done : Columns [] ys
  Keep : (0 same : x = y) -> (0 rest : Columns xs ys) -> Columns (x :: xs) (y :: ys)
  Skip : (0 rest : Columns xs ys) -> Columns xs (y :: ys)

<<<<<<< b2530a9e67db7efe8ee29c834ee5ea9a8d0bee79
data Match : (0 claim : Type) -> Type where
  Fits : (0 prf : claim) -> Match claim
  Differs : Difference -> Match claim

columns : (xs, ys : List Attribute) -> Match (Columns xs ys)
=======
data Match : Type -> (0 claim : Type) -> Type where
  Fits : (0 prf : claim) -> Match err claim
  Differs : err -> Match err claim

columns : (xs, ys : List Attribute) -> Match Difference (Columns xs ys)
>>>>>>> 2767f5df7ada45c5318a690459a87c70343cfa4a
columns [] _ = Fits Done
columns (x :: _) [] = Differs (MissingColumn x.attributeName)
columns (MkAttribute n t :: xs) (MkAttribute m u :: ys) = case decEq n m of
  No _ => case columns (MkAttribute n t :: xs) ys of
    Fits ok => Fits (Skip ok)
    Differs e => Differs e
  Yes pn => case sameScalarTy t u of
    ScalarTysDiffer => Differs (ChangedType n t u)
    ScalarTysEqual pt => case columns xs ys of
      Fits ok => Fits (Keep (rewrite pn in rewrite pt in Refl) ok)
      Differs e => Differs e

<<<<<<< b2530a9e67db7efe8ee29c834ee5ea9a8d0bee79
-- Ordered key columns must agree. Additional unique keys on the provider impose no new demand on a reader.
data Keys : Lookup (List (List String)) -> Lookup (List (List String)) -> Type where
  Preserved : (0 same : primary = other) -> (0 rest : All (\k => Elem k ks) req) ->
              Keys (Found (primary :: req)) (Found (other :: ks))

keys : (want, held : Lookup (List (List String))) -> Match (Keys want held)
keys (Found (x :: xs)) (Found (y :: ys)) = case decEq x y of
=======
-- The primary key must stay primary when a read relies on it. A lookup by another unique key
-- needs that ordered key to remain unique. A scan makes no key demand.
data Keys : Lookup (NonEmpty Nat) -> Lookup (List (List String)) -> Lookup (List (List String)) -> Type where
  Preserved : (0 same : x = y) -> (0 rest : All (\k => Elem k ks) req) ->
              Keys (Found pos) (Found (x :: req)) (Found (y :: ks))
  Others : (0 held : All (\k => Elem k ks) req) -> Keys Missing (Found req) (Found ks)

keys : (pk : Lookup (NonEmpty Nat)) -> (want, held : Lookup (List (List String))) -> Match Difference (Keys pk want held)
keys (Found _) (Found (x :: xs)) (Found (y :: ys)) = case decEq x y of
>>>>>>> 2767f5df7ada45c5318a690459a87c70343cfa4a
  No _ => Differs ChangedKeys
  Yes prf => case All.all (\k => isElem k ys) xs of
    Yes rest => Fits (Preserved prf rest)
    No _ => Differs ChangedKeys
<<<<<<< b2530a9e67db7efe8ee29c834ee5ea9a8d0bee79
keys _ _ = Differs ChangedKeys
=======
keys Missing (Found xs) (Found ys) = case All.all (\k => isElem k ys) xs of
  Yes ok => Fits (Others ok)
  No _ => Differs ChangedKeys
keys _ _ _ = Differs ChangedKeys

requestedKeys : ReadProjection -> Lookup (List (List String))
requestedKeys req = namesIn req.heading (lookupElim req.otherKeys (:: req.otherKeys) req.primary)
>>>>>>> 2767f5df7ada45c5318a690459a87c70343cfa4a

headingOf : PublishedRelation -> Heading
headingOf (Publish _ _ _ (MkRelRef _ h _)) = h

<<<<<<< b2530a9e67db7efe8ee29c834ee5ea9a8d0bee79
recipientOf : PublishedRelation -> RootName
recipientOf (Publish r _ _ _) = r

definitionOf : PublishedRelation -> Digest
definitionOf (Publish _ _ d _) = d

data Projection : PublishedRelation -> PublishedRelation -> Type where
  Projects : (0 name : (headingOf req).relation = (headingOf pub).relation) ->
             (0 policy : (definitionOf req == definitionOf pub) = True) ->
             (0 attrs : Columns (headingOf req).attributes (headingOf pub).attributes) ->
             (0 unique : Keys (keyNames req) (keyNames pub)) -> Projection req pub

project : (req, pub : PublishedRelation) -> Match (Projection req pub)
project req pub = case sameQualName (headingOf req).relation (headingOf pub).relation of
  QualNamesDiffer => Differs ChangedDefinition
  QualNamesEqual n => case checkBool (definitionOf req == definitionOf pub) of
    IsFalse _ => Differs ChangedDefinition
    IsTrue d => case columns (headingOf req).attributes (headingOf pub).attributes of
      Differs e => Differs e
      Fits attrs => case keys (keyNames req) (keyNames pub) of
=======
definitionOf : PublishedRelation -> Digest
definitionOf (Publish _ _ d _) = d

data Projection : ReadProjection -> PublishedRelation -> Type where
  Projects : (0 name : req.heading.relation = (headingOf pub).relation) ->
             (0 policy : (req.definition == definitionOf pub) = True) ->
             (0 attrs : Columns req.heading.attributes (headingOf pub).attributes) ->
             (0 unique : Keys req.primary (requestedKeys req) (keyNames pub)) -> Projection req pub

project : (req : ReadProjection) -> (pub : PublishedRelation) -> Match Difference (Projection req pub)
project req pub = case sameQualName req.heading.relation (headingOf pub).relation of
  QualNamesDiffer => Differs ChangedDefinition
  QualNamesEqual n => case checkBool (req.definition == definitionOf pub) of
    IsFalse _ => Differs ChangedDefinition
    IsTrue d => case columns req.heading.attributes (headingOf pub).attributes of
      Differs e => Differs e
      Fits attrs => case keys req.primary (requestedKeys req) (keyNames pub) of
>>>>>>> 2767f5df7ada45c5318a690459a87c70343cfa4a
        Differs e => Differs e
        Fits ks => Fits (Projects n d attrs ks)

=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        Right (insertMap v.root g roots, more)

recipientOf : PublishedRelation -> RootName
recipientOf (Publish r _ _ _) = r

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
Need : Type
Need = (Version, ReadDependency)

demands : List Generation -> List Need
demands = concatMap (\g => map (versionOf g,) g.reads)

-- Every occurrence has a provider lookup and an ordered, typed projection. The indices tie the output edges
-- one for one to the input reads, including every read of owners other than the one being changed.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
<<<<<<< b2530a9e67db7efe8ee29c834ee5ea9a8d0bee79
data Supported : Offers -> List Need -> List ReadEdge -> Type where
  End : Supported available [] []
  Use : {0 c, p : Version} -> {0 dep : ReadDependency} -> {0 pub : PublishedRelation} ->
        (0 foreignOwner : (c.root == dep.publisher) = False) ->
        (0 recipient : (recipientOf dep.required == c.root) = True) ->
        (0 found : lookupMap (address c dep) available = Found (p, pub)) ->
        (0 exact : Projection dep.required pub) ->
        (0 rest : Supported available rs es) ->
        Supported available ((c, dep) :: rs) (Matched c p dep.required :: es)

resolve : (available : Offers) -> (rs : List Need) ->
=======
=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
data Supported : Offers gs -> List Need -> List ReadEdge -> Type where
  End : Supported available [] []
  Use : {0 c : Version} -> {0 dep : ReadDependency} -> {0 pub : Offer gs} ->
        (0 foreignOwner : (c.root == dep.publisher) = False) ->
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
        (0 recipient : (dep.required.recipient == c.root) = True) ->
=======
        (0 recipient : (recipientOf dep.required == c.root) = True) ->
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
        (0 recipient : (recipientOf dep.required == c.root) = True) ->
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
        (0 recipient : (recipientOf dep.required == c.root) = True) ->
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
        (0 recipient : (recipientOf dep.required == c.root) = True) ->
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        (0 found : lookupMap (address c dep) available = Found pub) ->
        (0 exact : Projection dep.required pub.declaration) ->
        (0 rest : Supported available rs es) ->
        Supported available ((c, dep) :: rs) (Matched c (versionOf pub.owner) dep.required :: es)

resolve : (available : Offers gs) -> (rs : List Need) ->
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
>>>>>>> 2767f5df7ada45c5318a690459a87c70343cfa4a
=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
          Either InstallationError (Subset (List ReadEdge) (Supported available rs))
resolve _ [] = Right (Element [] End)
resolve m ((c, dep) :: rs) with (lookupMap (address c dep) m) proof found
  _ | Missing = Left (Unavailable c dep)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
<<<<<<< b2530a9e67db7efe8ee29c834ee5ea9a8d0bee79
  _ | Found (p, pub) =
    let q = (headingOf pub).relation in
    case checkBool (c.root == dep.publisher) of
      IsTrue _ => Left (LocalRead c q)
      IsFalse apart => case checkBool (recipientOf dep.required == c.root) of
        IsFalse _ => Left (Incompatible c p q WrongRecipient)
        IsTrue to => case project dep.required pub of
          Differs why => Left (Incompatible c p q why)
          Fits exact => do
            Element es rest <- resolve m rs
            Right (Element (Matched c p dep.required :: es) (Use apart to found exact rest))
=======
  _ | Found pub =
    let q = (headingOf pub.declaration).relation in
    case checkBool (c.root == dep.publisher) of
      IsTrue _ => Left (LocalRead c q)
      IsFalse apart => case checkBool (dep.required.recipient == c.root) of
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  _ | Found pub =
    let q = relationOf pub.declaration in
    case checkBool (c.root == dep.publisher) of
      IsTrue _ => Left (LocalRead c q)
      IsFalse apart => case checkBool (recipientOf dep.required == c.root) of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        IsFalse _ => Left (Incompatible c (versionOf pub.owner) q WrongRecipient)
        IsTrue to => case project dep.required pub.declaration of
          Differs why => Left (Incompatible c (versionOf pub.owner) q why)
          Fits exact => do
            Element es rest <- resolve m rs
            Right (Element (Matched c (versionOf pub.owner) dep.required :: es) (Use apart to found exact rest))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
>>>>>>> 2767f5df7ada45c5318a690459a87c70343cfa4a
=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| One checked generation per installation in a single proposed database.
export
record Candidate where
  constructor Checked
  generations : List Generation
  owners : Owners
  edges : List ReadEdge
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
<<<<<<< b2530a9e67db7efe8ee29c834ee5ea9a8d0bee79
  0 available : Offers
=======
  0 available : Offers generations
>>>>>>> 2767f5df7ada45c5318a690459a87c70343cfa4a
=======
  0 available : Offers generations
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  0 available : Offers generations
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  0 available : Offers generations
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  0 available : Offers generations
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  0 indexed : indexWorld generations = Right (owners, available)
  0 complete : Supported available (demands generations) edges

admitExact : (gs : List Generation) -> Either InstallationError (Subset Candidate (\c => c.generations = gs))
admitExact gs with (indexWorld gs) proof indexed
  _ | Left e = Left e
  _ | Right (roots, m) = do
    Element es all <- resolve m (demands gs)
    Right (Element (Checked gs roots es m indexed all) Refl)

export
admit : List Generation -> Either InstallationError Candidate
admit gs = do
  Element c _ <- admitExact gs
  Right c

export
readDependencies : Candidate -> List ReadEdge
readDependencies = edges

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| An installation's declaration in this checked candidate, including its actual reads.
export
ownedBy : Candidate -> RootName -> Lookup Generation
ownedBy c root = lookupMap root c.owners

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- A migration cannot reuse the identity of a generation while changing a declaration.
Eq Predecessor where
  Initial a == Initial b = a == b
  Following a == Following b = a == b
  _ == _ = False

Eq PublishedRelation where
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  Publish r a d (MkRelRef q h ks) == Publish s b e (MkRelRef p i ls) =
    r == s && a == b && d == e && q == p && h == i && ks == ls

<<<<<<< b2530a9e67db7efe8ee29c834ee5ea9a8d0bee79
=======
Eq ReadProjection where
  a == b = a.recipient == b.recipient && a.principal == b.principal && a.definition == b.definition &&
           a.heading == b.heading && a.primary == b.primary && a.otherKeys == b.otherKeys

>>>>>>> 2767f5df7ada45c5318a690459a87c70343cfa4a
Eq ReadDependency where
  Reads p a == Reads q b = p == q && a == b

=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  Publish r a d (MkPublishedRef q h ks) == Publish s b e (MkPublishedRef p i ls) =
    r == s && a == b && d == e && q == p && h == i && ks == ls

export
Eq ReadDependency where
  Reads p a == Reads q b = p == q && a == b

export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
Eq Generation where
  a == b = a.predecessor == b.predecessor && a.contract == b.contract &&
           a.published == b.published && a.reads == b.reads

data Link : Lookup Generation -> Generation -> Type where
  Fresh : (0 start : g.predecessor = Initial r) -> Link Missing g
  Same : (0 unchanged : (g == h) = True) -> Link (Found g) h
  Next : (0 follows : (h.predecessor == Following (versionOf g)) = True) -> Link (Found g) h

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
<<<<<<< b2530a9e67db7efe8ee29c834ee5ea9a8d0bee79
data Links : Owners -> List Generation -> Type where
  NoMore : Links old []
  More : (0 link : Link (lookupMap (versionOf g).root old) g) ->
         (0 rest : Links old gs) -> Links old (g :: gs)

data HistoryCheck : (0 p : Type) -> Type where
  Linked : (0 prf : p) -> HistoryCheck p
  Broken : InstallationError -> HistoryCheck p

link : (prior : Lookup Generation) -> (g : Generation) -> HistoryCheck (Link prior g)
link Missing g with (g.predecessor) proof start
  _ | Initial r = Linked (Fresh start)
  _ | Following p = Broken (UnknownVersion p)
link (Found p) g = case checkBool (p == g) of
  IsTrue same => Linked (Same same)
  IsFalse _ => case checkBool (g.predecessor == Following (versionOf p)) of
    IsFalse _ => Broken (NotAdjacent (versionOf p) (versionOf g))
    IsTrue ok => Linked (Next ok)

links : (old : Owners) -> (gs : List Generation) -> HistoryCheck (Links old gs)
links old [] = Linked NoMore
links old (g :: gs) = case link (lookupMap (versionOf g).root old) g of
  Broken e => Broken e
  Linked ok => case links old gs of
    Broken e => Broken e
    Linked rest => Linked (More ok rest)
=======
=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
Links : Owners -> List Generation -> Type
Links old = All (\g => Link (lookupMap (versionOf g).root old) g)

link : (prior : Lookup Generation) -> (g : Generation) -> Match InstallationError (Link prior g)
link Missing g with (g.predecessor) proof start
  _ | Initial r = Fits (Fresh start)
  _ | Following p = Differs (UnknownVersion p)
link (Found p) g = case checkBool (p == g) of
  IsTrue same => Fits (Same same)
  IsFalse _ => case checkBool (g.predecessor == Following (versionOf p)) of
    IsFalse _ => Differs (NotAdjacent (versionOf p) (versionOf g))
    IsTrue ok => Fits (Next ok)

links : (old : Owners) -> (gs : List Generation) -> Match InstallationError (Links old gs)
links old [] = Fits []
links old (g :: gs) = case link (lookupMap (versionOf g).root old) g of
  Differs e => Differs e
  Fits ok => case links old gs of
    Differs e => Differs e
    Fits rest => Fits (ok :: rest)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
>>>>>>> 2767f5df7ada45c5318a690459a87c70343cfa4a
=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- A missing owner is an error in a proposed migration. Removal is a distinct operation naming one exact version.
survivors : Candidate -> Version -> List Generation
survivors a v = filter (\g => (versionOf g).root /= v.root) a.generations

data Retained : Candidate -> Candidate -> Type where
  KeepAll : (0 kept : missingFrom (mapKeys a.owners) (mapKeys b.owners) = []) -> Retained a b
  RemoveOne : {0 v : Version} -> (0 removed : b.generations = survivors a v) -> Retained a b

||| Both endpoints contain their own proofs for every reader. No declaration at the source can satisfy the target.
export
data Transition : Type where
  Changed : (a, b : Candidate) -> (0 retained : Retained a b) -> (0 linked : Links a.owners b.generations) -> Transition

export
before : Transition -> Candidate
before (Changed a _ _ _) = a

export
after : Transition -> Candidate
after (Changed _ b _ _) = b

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
<<<<<<< b2530a9e67db7efe8ee29c834ee5ea9a8d0bee79
checkLinks : (a, b : Candidate) -> (0 kept : Retained a b) -> Either InstallationError Transition
checkLinks a b kept = case links a.owners b.generations of
  Broken e => Left e
  Linked prf => Right (Changed a b kept prf)
=======
||| Every new installation and every linked successor writes a folder. A generation may
||| keep a binding digest, so only its position in the chain distinguishes a new step.
export
advancingRoots : Transition -> List RootName
advancingRoots (Changed a b _ _) = concatMap advances b.generations
  where
    advances : Generation -> List RootName
    advances g =
      let v = versionOf g in case lookupMap v.root a.owners of
        Missing => [v.root]
        Found p => if (versionOf p).ordinal == v.ordinal then [] else [v.root]

=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
checkLinks : (a, b : Candidate) -> (0 kept : Retained a b) -> Either InstallationError Transition
checkLinks a b kept = case links a.owners b.generations of
  Differs e => Left e
  Fits prf => Right (Changed a b kept prf)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
>>>>>>> 2767f5df7ada45c5318a690459a87c70343cfa4a
=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

export
checkTransition : Candidate -> Candidate -> Either InstallationError Transition
checkTransition a b with (missingFrom (mapKeys a.owners) (mapKeys b.owners)) proof kept
  _ | [] = checkLinks a b (KeepAll kept)
  _ | (r :: _) = Left (ImplicitRemoval r)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
<<<<<<< b2530a9e67db7efe8ee29c834ee5ea9a8d0bee79
=======
=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| Supplied independently of the candidate, from the database's installations and the declared additions.
public export
record Inventory where
  constructor MkInventory
  installed : List RootName
  fresh : List RootName

-- The index lists each name once in ascending order. Sorting the expected list preserves repeats, so a repeated
-- declaration or an installation also declared fresh cannot equal the index.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
Roots : List RootName -> Candidate -> Type
Roots expected c = map userNameText (sort expected) = map userNameText (mapKeys c.owners)

=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export
Roots : List RootName -> Candidate -> Type
Roots expected c = map userNameText (sort expected) = map userNameText (mapKeys c.owners)

export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
checkRoots : (expected : List RootName) -> (c : Candidate) -> Dec (Roots expected c)
checkRoots expected c = decEq (map userNameText (sort expected)) (map userNameText (mapKeys c.owners))

||| Both sides of this transition account for exactly the given inventory.
export
data Complete : Inventory -> Type where
  Exact : (t : Transition) -> (0 source : Roots inv.installed (before t)) ->
          (0 target : Roots (inv.installed ++ inv.fresh) (after t)) -> Complete inv

export
checkedTransition : Complete expected -> Transition
checkedTransition (Exact t _ _) = t

export
checkInventory : (expected : Inventory) -> Candidate -> List Generation -> Either InstallationError (Complete expected)
checkInventory expected prior incoming = do
  target <- admit incoming
  t <- checkTransition prior target
  case checkRoots expected.installed (before t) of
    No _ => Left (InstalledRootsDiffer expected.installed (mapKeys (before t).owners))
    Yes src => case checkRoots (expected.installed ++ expected.fresh) (after t) of
      No _ => Left (TargetRootsDiffer (expected.installed ++ expected.fresh) (mapKeys (after t).owners))
      Yes dst => Right (Exact t src dst)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
>>>>>>> 2767f5df7ada45c5318a690459a87c70343cfa4a
=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The retained installations' declared reads must still have providers after exactly this installation leaves.
export
uninstall : Version -> Candidate -> Either InstallationError Transition
uninstall v a = case lookupMap v.root a.owners of
  Missing => Left (UnknownVersion v)
  Found g => if versionOf g /= v then Left (UnknownVersion v) else do
    Element b removed <- admitExact (survivors a v)
    checkLinks a b (RemoveOne {v} removed)
