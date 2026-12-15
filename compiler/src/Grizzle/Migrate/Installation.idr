||| Every cross-installation read in a candidate database must resolve against that candidate's published relations.
||| A retained generation in a running database can never justify a missing column in a proposed migration.
module Grizzle.Migrate.Installation

import Data.DPair
import Data.List
import Data.List.Elem
import Data.List.Quantifiers
import Decidable.Equality
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Encoding.Sha256
import Grizzle.Types
import Grizzle.TypeSpelling
import Grizzle.Json
import Grizzle.Name
import Grizzle.Logical.Rel
import public Grizzle.Desc.Interface
import public Grizzle.Check.Projection
import Grizzle.Ice
import Grizzle.Check.Published
import Grizzle.Check.Dependencies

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
data ReadEdge = Matched Version Version PublishedRead

export
<<<<<<< 6a6147c95fbd4c09f43097c92ce6a4724fa50f91:compiler/src/Grizzle/Migrate/Installation.idr
withReadEdge : ReadEdge -> ((consumer, publisher : Version) -> (principal : IdentName) -> (relation : QualName) -> (columns : List PublishedColumn)
                        -> (definition : Digest) -> a) -> a
withReadEdge (Matched c p (Publish _ who d (MkPublishedRef q cs _))) f = f c p who q cs d
=======
withReadEdge : ReadEdge -> ((consumer, publisher : Version) -> (principal : UserName) -> (relation : QualName) -> (columns : List PublishedColumn)
                        -> a) -> a
withReadEdge (Matched c p (ReadOf _ who (MkPublishedRef q cs _))) f = f c p who q cs
>>>>>>> 7c349a95502641665525615285ceb87623872cd1:compiler/ddl/src/Grizzle/Migrate/Installation.idr

||| Both installations can use this name in their own schemas. Reader generations which need the very same view
||| share a dependency until the last reader retires. The name is the exact projection and nothing else: the provider,
||| the consumer, the principal, the publication, the columns at their pins and the keys (Check.Published.readViewName).
||| A publisher redeploy that changes none of them keeps the name; a change to any one renames it.
export
publicationName : ReadEdge -> ContentName
publicationName (Matched _ p rel) = readViewName p.root rel

public export
data InstallationError
  = RepeatedRoot RootName
  | NotAdjacent Version Version
  | RepeatedPublication Version RootName IdentName QualName
  | InvalidProjection Version QualName
  | LocalRead Version QualName
  | Unavailable Version ReadDependency
  | Incompatible Version Version QualName Difference
  ||| An installed reader generation (the committed one, whose reads cover every generation its window keeps) reads an
  ||| offer its publisher's next generation withdraws: the reader stops reading it, and migrates, first.
  | Withdrawn Version Version PublishedRead
  | UnknownVersion Version
  | ImplicitRemoval RootName
  | InstalledRootsDiffer (List RootName) (List RootName)
  | TargetRootsDiffer (List RootName) (List RootName)

-- Membership in the map is membership of a current declaration of this owner. No historical index is consulted.
Address : Type
Address = (RootName, RootName, IdentName, QualName)

record Offer (0 gs : List Generation) where
  constructor Offered
  owner : Generation
  declaration : PublishedRelation
  0 present : Elem owner gs
  0 grants : Elem declaration owner.published

Offers : List Generation -> Type
Offers gs = TotalMap Address (Offer gs)

Owners : Type
Owners = TotalMap RootName Generation

address : Version -> ReadDependency -> Address
address c (Reads p (ReadOf _ who ref)) = (p, c.root, who, ref.refName)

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
      q = ref.refName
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
        Right (insertMap v.root g roots, more)

recipientOf : PublishedRead -> RootName
recipientOf (ReadOf r _ _) = r

Need : Type
Need = (Version, ReadDependency)

demands : List Generation -> List Need
demands = concatMap (\g => map (versionOf g,) g.reads)

-- Every occurrence has a provider lookup and an ordered, typed projection. The indices tie the output edges
-- one for one to the input reads, including every read of owners other than the one being changed.
data Supported : Offers gs -> List Need -> List ReadEdge -> Type where
  End : Supported available [] []
  Use : {0 c : Version} -> {0 dep : ReadDependency} -> {0 pub : Offer gs} ->
        (0 foreignOwner : (c.root == dep.publisher) = False) ->
        (0 recipient : (recipientOf dep.required == c.root) = True) ->
        (0 found : lookupMap (address c dep) available = Found pub) ->
        (0 exact : Projection dep.required pub.declaration) ->
        (0 rest : Supported available rs es) ->
        Supported available ((c, dep) :: rs) (Matched c (versionOf pub.owner) dep.required :: es)

resolve : (available : Offers gs) -> (rs : List Need) ->
          Either InstallationError (Subset (List ReadEdge) (Supported available rs))
resolve _ [] = Right (Element [] End)
resolve m ((c, dep) :: rs) with (lookupMap (address c dep) m) proof found
  _ | Missing = Left (Unavailable c dep)
  _ | Found pub =
    let q = relationOf pub.declaration in
    case checkBool (c.root == dep.publisher) of
      IsTrue _ => Left (LocalRead c q)
      IsFalse apart => case checkBool (recipientOf dep.required == c.root) of
        IsFalse _ => Left (Incompatible c (versionOf pub.owner) q WrongRecipient)
        IsTrue to => case project dep.required pub.declaration of
          Differs why => Left (Incompatible c (versionOf pub.owner) q why)
          Fits exact => do
            Element es rest <- resolve m rs
            Right (Element (Matched c (versionOf pub.owner) dep.required :: es) (Use apart to found exact rest))

||| One checked generation per installation in a single proposed database.
export
record Candidate where
  constructor Checked
  generations : List Generation
  owners : Owners
  edges : List ReadEdge
  0 available : Offers generations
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

||| An installation's declaration in this checked candidate, including its actual reads.
export
ownedBy : Candidate -> RootName -> Lookup Generation
ownedBy c root = lookupMap root c.owners

-- A migration cannot reuse the identity of a generation while changing a declaration.
Eq Predecessor where
  Initial a == Initial b = a == b
  Following a == Following b = a == b
  _ == _ = False

Eq PublishedRelation where
  Publish r a d (MkPublishedRef q h ks) == Publish s b e (MkPublishedRef p i ls) =
    r == s && a == b && d == e && q == p && h == i && ks == ls

export
Eq ReadDependency where
  Reads p a == Reads q b = p == q && a == b

export
Eq Generation where
  a == b = a.predecessor == b.predecessor && a.contract == b.contract &&
           a.published == b.published && a.reads == b.reads

data Link : Lookup Generation -> Generation -> Type where
  Fresh : (0 start : g.predecessor = Initial r) -> Link Missing g
  Same : (0 unchanged : (g == h) = True) -> Link (Found g) h
  Next : (0 follows : (h.predecessor == Following (versionOf g)) = True) -> Link (Found g) h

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

checkLinks : (a, b : Candidate) -> (0 kept : Retained a b) -> Either InstallationError Transition
checkLinks a b kept = case links a.owners b.generations of
  Differs e => Left e
  Fits prf => Right (Changed a b kept prf)

export
checkTransition : Candidate -> Candidate -> Either InstallationError Transition
checkTransition a b with (missingFrom (mapKeys a.owners) (mapKeys b.owners)) proof kept
  _ | [] = checkLinks a b (KeepAll kept)
  _ | (r :: _) = Left (ImplicitRemoval r)

||| Supplied independently of the candidate, from the database's installations and the declared additions.
public export
record Inventory where
  constructor MkInventory
  installed : List RootName
  fresh : List RootName

-- The index lists each name once in ascending order. Sorting the expected list preserves repeats, so a repeated
-- declaration or an installation also declared fresh cannot equal the index.
export
Roots : List RootName -> Candidate -> Type
Roots expected c = map identNameText (sort expected) = map identNameText (mapKeys c.owners)

export
checkRoots : (expected : List RootName) -> (c : Candidate) -> Dec (Roots expected c)
checkRoots expected c = decEq (map identNameText (sort expected)) (map identNameText (mapKeys c.owners))

||| Both sides of this transition account for exactly the given inventory.
export
data Complete : Inventory -> Type where
  Exact : (t : Transition) -> (0 source : Roots inv.installed (before t)) ->
          (0 target : Roots (inv.installed ++ inv.fresh) (after t)) -> Complete inv

export
checkedTransition : Complete expected -> Transition
checkedTransition (Exact t _ _) = t

-- The committed reads whose offer the incoming generations no longer make: a read of a publication withdrawn, or of a
-- grant narrowed past its principal. Every generation a reader's window keeps reads no more than its committed one
-- (Migrate.Coordinated's Covers, checked when the window was kept), so the committed candidate's edges are every
-- installed read. A publisher absent from the incoming generations leaves by `uninstall`, never here.
withdrawn : Candidate -> List Generation -> List ReadEdge
withdrawn prior incoming = filter gone prior.edges
  where
    offers : PublishedRead -> PublishedRelation -> Bool
    offers (ReadOf r who ref) (Publish s u _ pub) = r == s && who == u && ref.refName == pub.refName

    gone : ReadEdge -> Bool
    gone (Matched _ p read) = case findFirst (\g => (versionOf g).root == p.root) incoming of
      Found g => not (any (offers read) g.published)
      Missing => False

export
checkInventory : (expected : Inventory) -> Candidate -> List Generation -> Either InstallationError (Complete expected)
checkInventory expected prior incoming = do
  case withdrawn prior incoming of
    Matched c p read :: _ => Left (Withdrawn c p read)
    [] => Right ()
  target <- admit incoming
  t <- checkTransition prior target
  case checkRoots expected.installed (before t) of
    No _ => Left (InstalledRootsDiffer expected.installed (mapKeys (before t).owners))
    Yes src => case checkRoots (expected.installed ++ expected.fresh) (after t) of
      No _ => Left (TargetRootsDiffer (expected.installed ++ expected.fresh) (mapKeys (after t).owners))
      Yes dst => Right (Exact t src dst)

||| The retained installations' declared reads must still have providers after exactly this installation leaves.
export
uninstall : Version -> Candidate -> Either InstallationError Transition
uninstall v a = case lookupMap v.root a.owners of
  Missing => Left (UnknownVersion v)
  Found g => if versionOf g /= v then Left (UnknownVersion v) else do
    Element b removed <- admitExact (survivors a v)
    checkLinks a b (RemoveOne {v} removed)
