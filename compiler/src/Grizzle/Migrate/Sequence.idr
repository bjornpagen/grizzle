||| The order of a migration's changes, proved against the catalog it walks (bug class B26: DDL in the wrong dependency
||| order, a drop under a live dependent, a plan that ends anywhere but at its next snapshot).
|||
||| A catalog is a canonical sorted association list (`Catalog`): each installed object's key, its owner (an index,
||| foreign key, policy, row security or grant lives and goes with its table or target, PostgreSQL's plain DROP removing
||| it with that object), its dependencies (sorted, each once, never itself), how many installed objects depend on it,
||| and the objects attached to it. Being canonical, two catalogs holding the same objects are one list, and every
||| function here reduces on concrete catalogs at compile time.
|||
||| Every change is one catalog effect (`effectOf`, exhaustive over the changes): it creates an object (each dependency
||| and the owner standing, the key free), drops one (standing, with nothing outside what it takes with it depending on
||| anything it takes), replaces one's dependencies, requires objects standing, or is not modelled yet and so is never
||| in order. `Sequenced c effects c'` holds exactly when each effect steps the catalog (`stepWith specStore`) and the
||| last step leaves `c'`. A plan is `Ordered` from the previous snapshot's catalog to the next one's.
|||
||| Every step is written once over a `Store` (find, put, remove; a key set's attach, detach and membership): over
||| sorted lists it is the specification above; over maps it is the decision the drafter runs, O(log n) per operation,
||| each object's dependencies counted once when it is created and once when it is dropped, so a plan of m changes over
||| v objects and e dependency edges is decided in O((v + e + m) log v).
module Grizzle.Migrate.Sequence

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Name
import Grizzle.Sql.PlPgSql
import Grizzle.Ddl.Function
import Grizzle.Ddl.Key
import Grizzle.Ddl.Object
import Grizzle.Ddl.Role
import Grizzle.Ddl.Graph
import Grizzle.Ddl.Codec
import Grizzle.Ddl.Alter
import Grizzle.Ddl.Law
import Grizzle.Migrate.Kinds
import Grizzle.Migrate.Gate

%default total

-- The catalog ----------------------------------------------------------------------------------------------------------

||| What an installed object lives with: itself, or the object it is attached to (and which takes it when dropped).
public export
data EntryOwner : Type -> Type where
  Freestanding : EntryOwner k
  AttachedTo   : k -> EntryOwner k

||| A set of keys: an ascending list of keys, each once.
public export
KeySet : Type -> Type
KeySet k = List (k, ())

||| One installed object: its owner, its dependencies, how many installed objects depend on it, and the keys of the
||| objects attached to it (a key set `a`: a sorted list in the specification, a map in the decision).
public export
record Entry (k : Type) (a : Type) where
  constructor MkEntry
  owner    : EntryOwner k
  deps     : KeySet k
  users    : Nat
  attached : a

||| An installation's catalog: its objects by key, ascending.
public export
Catalog : Type -> Type
Catalog k = List (k, Entry k (KeySet k))

||| What a change does to the catalog.
public export
data Effect : Type -> Type where
  ||| A new object, with its owner and dependencies.
  Creates  : (key : k) -> EntryOwner k -> (deps : List k) -> Effect k
  ||| An installed object dropped, by its plain DROP: it and every object attached to it.
  Drops    : (key : k) -> Effect k
  ||| An installed object's definition replaced, depending now on these.
  Redeps   : (key : k) -> (deps : List k) -> Effect k
  ||| A change to installed objects that leaves the catalog as it is.
  Requires : List k -> Effect k
  ||| Zero-copy schema relocation (`ALTER TABLE/DOMAIN/TYPE ... SET SCHEMA`): moves `from` to `to`, swaps
  ||| `oldSchema` for `newSchema` in `from`'s dependencies, moves every attached object via `relocateAttached`,
  ||| and updates every standing object's dependencies across all moved keys.
  Relocates : (from : k) -> (to : k) -> (oldSchema : k) -> (newSchema : k) -> (relocateAttached : k -> k) -> Effect k
  ||| Leaf attached object renamed in place (`ALTER INDEX <from> RENAME TO <to>`): moves `from` (attached to its
  ||| owner with zero users and nothing attached to it) to absent key `to` under the same owner and dependencies.
  RenameAttached : (from : k) -> (to : k) -> Effect k
  ||| A change whose effect on the catalog is not modelled yet: never in order.
  Unmodeled : DdlOpKind -> Effect k

||| Why an effect is not in order where it stands.
public export
data Misordered : Type -> Type where
  CreatedPresent   : (object : k) -> Misordered k
  DependencyAbsent : (object, dependency : k) -> Misordered k
  OwnerAbsent      : (object, owner : k) -> Misordered k
  OwnerAttached    : (object, owner : k) -> Misordered k
  DroppedAbsent    : (object : k) -> Misordered k
  ||| Something outside what the drop takes depends on what it takes.
  DroppedWhileUsed : (object : k) -> Misordered k
  AlteredAbsent    : (object : k) -> Misordered k
  RequiredAbsent   : (object : k) -> Misordered k
  UnmodeledChange  : DdlOpKind -> Misordered k

||| A step: the catalog after it, or why it is not in order.
public export
data Step : Type -> Type -> Type where
  Proceeds : s -> Step k s
  Halts    : Misordered k -> Step k s

public export
thenStep : Step k s -> (s -> Step k t) -> Step k t
thenStep (Proceeds s) f = f s
thenStep (Halts m) _ = Halts m

-- The store a step runs over ------------------------------------------------------------------------------------------

||| What a step needs of a catalog `s` whose entries hold their attached keys as `a`.
public export
record Store (k : Type) (s : Type) (a : Type) where
  constructor MkStore
  empty        : s
  find         : k -> s -> Lookup (Entry k a)
  put          : k -> Entry k a -> s -> s
  remove       : k -> s -> s
  entries      : s -> List (k, Entry k a)
  noneAttached : a
  attach       : k -> a -> a
  detach       : k -> a -> a
  isAttached   : k -> a -> Bool
  attachedKeys : a -> List k
  ||| An object's dependencies as a key set: each once, ascending, never the object itself.
  canon        : k -> List k -> KeySet k

-- The steps, written once over a store -----------------------------------------------------------------------------

mutual
  ||| Each key standing.
  public export
  requireAll : Store k s a -> List k -> s -> Step k s
  requireAll _ [] c = Proceeds c
  requireAll st (x :: xs) c = requireFound st x xs c (st.find x c)

  public export
  requireFound : Store k s a -> k -> List k -> s -> Lookup (Entry k a) -> Step k s
  requireFound st _ xs c (Found _) = requireAll st xs c
  requireFound _ x _ _ Missing = Halts (RequiredAbsent x)

mutual
  ||| Each dependency of an object standing, and one more object depending on it.
  public export
  bumpAll : Store k s a -> k -> List k -> s -> Step k s
  bumpAll _ _ [] c = Proceeds c
  bumpAll st x (d :: ds) c = bumpFound st x d ds c (st.find d c)

  public export
  bumpFound : Store k s a -> k -> k -> List k -> s -> Lookup (Entry k a) -> Step k s
  bumpFound st x d ds c (Found (MkEntry o dd u at)) = bumpAll st x ds (st.put d (MkEntry o dd (S u) at) c)
  bumpFound _ x d _ _ Missing = Halts (DependencyAbsent x d)

mutual
  ||| Each dependency of an object standing, and one object fewer depending on it.
  public export
  lowerAll : Store k s a -> k -> List k -> s -> Step k s
  lowerAll _ _ [] c = Proceeds c
  lowerAll st x (d :: ds) c = lowerFound st x d ds c (st.find d c)

  public export
  lowerFound : Store k s a -> k -> k -> List k -> s -> Lookup (Entry k a) -> Step k s
  lowerFound st x d ds c (Found (MkEntry o dd u at)) = lowerAll st x ds (st.put d (MkEntry o dd (minus u 1) at) c)
  lowerFound _ x d _ _ Missing = Halts (DependencyAbsent x d)

||| An attached object's owner: standing, not attached itself, the object attached to it.
public export
ownedOn : Store k s a -> k -> k -> s -> Lookup (Entry k a) -> Step k s
ownedOn st x p c (Found (MkEntry Freestanding dd u at)) = Proceeds (st.put p (MkEntry Freestanding dd u (st.attach x at)) c)
ownedOn _ x p _ (Found (MkEntry (AttachedTo _) _ _ _)) = Halts (OwnerAttached x p)
ownedOn _ x p _ Missing = Halts (OwnerAbsent x p)

||| An owner that is the object itself is no owner.
public export
ownCmp : Store k s a -> k -> k -> s -> Ordering -> Step k s
ownCmp _ x p _ EQ = Halts (OwnerAbsent x p)
ownCmp st x p c LT = ownedOn st x p c (st.find p c)
ownCmp st x p c GT = ownedOn st x p c (st.find p c)

public export
ownWith : Ord k => Store k s a -> k -> EntryOwner k -> s -> Step k s
ownWith _ _ Freestanding c = Proceeds c
ownWith st x (AttachedTo p) c = ownCmp st x p c (compare p x)

||| A new object: its key free, its owner standing, its dependencies standing.
public export
createOn : Ord k => Store k s a -> k -> EntryOwner k -> KeySet k -> s -> Lookup (Entry k a) -> Step k s
createOn _ x _ _ _ (Found _) = Halts (CreatedPresent x)
createOn st x o ds c Missing =
  thenStep (ownWith st x o c) (\c1 =>
  thenStep (bumpAll st x (map fst ds) c1) (\c2 =>
  Proceeds (st.put x (MkEntry o ds 0 st.noneAttached) c2)))

public export
countOn : Bool -> Nat -> Nat
countOn True n = S n
countOn False n = n

public export
outsideOn : Bool -> k -> List k -> List k
outsideOn True _ xs = xs
outsideOn False x xs = x :: xs

||| How many of a list's keys a predicate holds of.
public export
countWhere : (k -> Bool) -> List k -> Nat
countWhere _ [] = 0
countWhere p (x :: xs) = countOn (p x) (countWhere p xs)

||| The keys of a list a predicate does not hold of.
public export
outside : (k -> Bool) -> List k -> List k
outside _ [] = []
outside p (x :: xs) = outsideOn (p x) x (outside p xs)

mutual
  ||| Over the objects a drop takes: how many objects depend on them, and how many of those dependencies are theirs.
  public export
  tally : Store k s a -> (k -> Bool) -> List k -> s -> Nat -> Nat -> Step k (Nat, Nat)
  tally _ _ [] _ used internal = Proceeds (used, internal)
  tally st inR (r :: rs) c used internal = tallyFound st inR r rs c used internal (st.find r c)

  public export
  tallyFound : Store k s a -> (k -> Bool) -> k -> List k -> s -> Nat -> Nat -> Lookup (Entry k a) -> Step k (Nat, Nat)
  tallyFound st inR _ rs c used internal (Found (MkEntry _ ds u _)) =
    tally st inR rs c (u + used) (countWhere inR (map fst ds) + internal)
  tallyFound _ _ r _ _ _ _ Missing = Halts (DroppedAbsent r)

mutual
  ||| The objects a drop takes, removed, each of their dependencies outside the drop one dependent fewer.
  public export
  release : Store k s a -> (k -> Bool) -> List k -> s -> Step k s
  release _ _ [] c = Proceeds c
  release st inR (r :: rs) c = releaseFound st inR r rs c (st.find r c)

  public export
  releaseFound : Store k s a -> (k -> Bool) -> k -> List k -> s -> Lookup (Entry k a) -> Step k s
  releaseFound st inR r rs c (Found (MkEntry _ ds _ _)) =
    thenStep (lowerAll st r (outside inR (map fst ds)) c) (\c1 => release st inR rs (st.remove r c1))
  releaseFound _ _ r _ _ Missing = Halts (DroppedAbsent r)

||| A dropped attached object, detached from its owner.
public export
detachOn : Store k s a -> k -> k -> s -> Lookup (Entry k a) -> Step k s
detachOn st x p c (Found (MkEntry o dd u at)) = Proceeds (st.put p (MkEntry o dd u (st.detach x at)) c)
detachOn _ x p _ Missing = Halts (OwnerAbsent x p)

public export
detachWith : Store k s a -> k -> EntryOwner k -> s -> Step k s
detachWith _ _ Freestanding c = Proceeds c
detachWith st x (AttachedTo p) c = detachOn st x p c (st.find p c)

public export
takenOn : Store k s a -> a -> k -> Ordering -> Bool
takenOn _ _ _ EQ = True
takenOn st at d LT = st.isAttached d at
takenOn st at d GT = st.isAttached d at

||| Whether a key is one a drop of `x` takes: `x`, or an object attached to it.
public export
takenWith : Ord k => Store k s a -> k -> a -> k -> Bool
takenWith st x at d = takenOn st at d (compare d x)

||| A drop decided by its tally: nothing outside what it takes depends on what it takes.
public export
dropWhen : Store k s a -> k -> EntryOwner k -> (k -> Bool) -> List k -> s -> Bool -> Step k s
dropWhen st x o inR rs c True = thenStep (release st inR rs c) (\c1 => detachWith st x o c1)
dropWhen _ x _ _ _ _ False = Halts (DroppedWhileUsed x)

public export
afterTally : Store k s a -> k -> EntryOwner k -> (k -> Bool) -> List k -> s -> (Nat, Nat) -> Step k s
afterTally st x o inR rs c (used, internal) = dropWhen st x o inR rs c (used == internal)

||| An installed object dropped: it and its attached objects, with no object outside them depending on any of them.
public export
dropOn : Ord k => Store k s a -> k -> s -> Lookup (Entry k a) -> Step k s
dropOn _ x _ Missing = Halts (DroppedAbsent x)
dropOn st x c (Found (MkEntry o _ _ at)) =
  let inR = takenWith st x at
      rs = x :: st.attachedKeys at in
  thenStep (tally st inR rs c 0 0) (afterTally st x o inR rs c)

||| An installed object's dependencies replaced.
public export
redepOn : Store k s a -> k -> KeySet k -> s -> Lookup (Entry k a) -> Step k s
redepOn _ x _ _ Missing = Halts (AlteredAbsent x)
redepOn st x ds c (Found (MkEntry o old u at)) =
  thenStep (lowerAll st x (map fst old) c) (\c1 =>
  thenStep (bumpAll st x (map fst ds) c1) (\c2 =>
  Proceeds (st.put x (MkEntry o ds u at) c2)))

public export
ordEq : Ord k => k -> k -> Bool
ordEq a b = case compare a b of
  EQ => True
  _ => False

public export
inKeyList : Ord k => k -> List k -> Bool
inKeyList _ [] = False
inKeyList x (y :: ys) = if ordEq x y then True else inKeyList x ys

public export
distinctKeyList : Ord k => List k -> Bool
distinctKeyList [] = True
distinctKeyList (x :: xs) = if inKeyList x xs then False else distinctKeyList xs

public export
renameInPairs : Ord k => List (k, k) -> k -> k
renameInPairs [] x = x
renameInPairs ((src, dst) :: ps) x = if ordEq x src then dst else renameInPairs ps x

mutual
  public export
  checkAbsentAll : Store k s a -> List k -> s -> Step k ()
  checkAbsentAll _ [] _ = Proceeds ()
  checkAbsentAll st (t :: ts) c = checkAbsentFound st t ts c (st.find t c)

  public export
  checkAbsentFound : Store k s a -> k -> List k -> s -> Lookup (Entry k a) -> Step k ()
  checkAbsentFound st _ ts c Missing = checkAbsentAll st ts c
  checkAbsentFound _ t _ _ (Found _) = Halts (CreatedPresent t)

public export
buildAttached : Store k s a -> (k -> k) -> List k -> a -> a
buildAttached _ _ [] acc = acc
buildAttached st f (x :: xs) acc = buildAttached st f xs (st.attach (f x) acc)

public export
anyDepRelocated : Ord k => Store k s a -> k -> a -> KeySet k -> Bool
anyDepRelocated _ _ _ [] = False
anyDepRelocated st from fromAtt ((d, ()) :: ds) =
  if ordEq d from || st.isAttached d fromAtt then True else anyDepRelocated st from fromAtt ds

public export
renameRelocated : Ord k => Store k s a -> k -> k -> (k -> k) -> a -> k -> k
renameRelocated st from to relAtt fromAtt d =
  if ordEq d from then to
  else if st.isAttached d fromAtt then relAtt d
  else d

public export
relocateFromDep : Ord k => Store k s a -> k -> k -> k -> k -> (k -> k) -> a -> k -> k
relocateFromDep st from to oldSch newSch relAtt fromAtt d =
  if ordEq d oldSch then newSch else renameRelocated st from to relAtt fromAtt d

public export
relocateUserCount : Ord k => k -> k -> k -> Nat -> Nat
relocateUserCount oldSch newSch x u = if ordEq x oldSch then minus u 1 else if ordEq x newSch then S u else u

public export
relocateEntries : Ord k => Store k s a -> k -> k -> k -> k -> (k -> k) -> a -> List (k, Entry k a) -> s -> s
relocateEntries _ _ _ _ _ _ _ [] acc = acc
relocateEntries st from to oldSch newSch relAtt fromAtt ((k, MkEntry own deps u att) :: rest) acc =
  if ordEq k from then
    let ds' = st.canon to (map (relocateFromDep st from to oldSch newSch relAtt fromAtt) (map fst deps))
        att' = buildAttached st relAtt (st.attachedKeys fromAtt) st.noneAttached in
    relocateEntries st from to oldSch newSch relAtt fromAtt rest (st.put to (MkEntry Freestanding ds' u att') (st.remove from acc))
  else if st.isAttached k fromAtt then
    let k' = relAtt k
        ds' = st.canon k' (map (renameRelocated st from to relAtt fromAtt) (map fst deps)) in
    relocateEntries st from to oldSch newSch relAtt fromAtt rest (st.put k' (MkEntry (AttachedTo to) ds' u att) (st.remove k acc))
  else if anyDepRelocated st from fromAtt deps then
    let u' = relocateUserCount oldSch newSch k u
        ds' = st.canon k (map (renameRelocated st from to relAtt fromAtt) (map fst deps)) in
    relocateEntries st from to oldSch newSch relAtt fromAtt rest (st.put k (MkEntry own ds' u' att) acc)
  else if ordEq k oldSch || ordEq k newSch then
    let u' = relocateUserCount oldSch newSch k u in
    relocateEntries st from to oldSch newSch relAtt fromAtt rest (st.put k (MkEntry own deps u' att) acc)
  else
    relocateEntries st from to oldSch newSch relAtt fromAtt rest acc

public export
relocateOn : Ord k => Store k s a -> k -> k -> k -> k -> (k -> k) -> s -> Lookup (Entry k a) -> Step k s
relocateOn _ from _ _ _ _ _ Missing = Halts (AlteredAbsent from)
relocateOn _ from _ _ _ _ _ (Found (MkEntry (AttachedTo p) _ _ _)) = Halts (OwnerAttached from p)
relocateOn st from to oldSch newSch relAtt c (Found (MkEntry Freestanding fromDeps _ fromAtt)) =
  if ordEq from to || ordEq oldSch newSch then Halts (CreatedPresent to)
  else if not (inKeyList oldSch (map fst fromDeps)) then Halts (DependencyAbsent from oldSch)
  else
    let attKeys = st.attachedKeys fromAtt
        targets = to :: map relAtt attKeys in
    if not (distinctKeyList targets) then Halts (CreatedPresent to)
    else
      thenStep (requireAll st [oldSch, newSch] c) (\c1 =>
      thenStep (checkAbsentAll st targets c1) (\_ =>
      Proceeds (relocateEntries st from to oldSch newSch relAtt fromAtt (st.entries c1) c1)))

public export
renameAttachedParent : Store k s a -> (from, to, p : k) -> KeySet k -> s -> Lookup (Entry k a) -> Step k s
renameAttachedParent _ from _ p _ _ Missing = Halts (OwnerAbsent from p)
renameAttachedParent st from to p ds c (Found (MkEntry po pd pu pat)) =
  let c1 = st.put p (MkEntry po pd pu (st.attach to (st.detach from pat))) c
      c2 = st.remove from c1 in
  Proceeds (st.put to (MkEntry (AttachedTo p) ds 0 st.noneAttached) c2)

public export
renameAttachedFree : Store k s a -> (from, to, p : k) -> KeySet k -> s -> Lookup (Entry k a) -> Step k s
renameAttachedFree _ _ to _ _ _ (Found _) = Halts (CreatedPresent to)
renameAttachedFree st from to p ds c Missing =
  renameAttachedParent st from to p ds c (st.find p c)

public export
renameAttachedOn : Ord k => Store k s a -> (from, to : k) -> s -> Lookup (Entry k a) -> Step k s
renameAttachedOn _ from _ _ Missing = Halts (AlteredAbsent from)
renameAttachedOn _ from _ _ (Found (MkEntry Freestanding _ _ _)) = Halts (AlteredAbsent from)
renameAttachedOn st from to c (Found (MkEntry (AttachedTo p) ds u att)) =
  if ordEq from to then Halts (CreatedPresent to)
  else if u /= 0 || not (null (st.attachedKeys att)) then Halts (DroppedWhileUsed from)
  else renameAttachedFree st from to p ds c (st.find to c)

||| One effect's step.
public export
stepWith : Ord k => Store k s a -> Effect k -> s -> Step k s
stepWith st (Creates x o ds) c = createOn st x o (st.canon x ds) c (st.find x c)
stepWith st (Drops x) c = dropOn st x c (st.find x c)
stepWith st (Redeps x ds) c = redepOn st x (st.canon x ds) c (st.find x c)
stepWith st (Requires xs) c = requireAll st xs c
stepWith st (Relocates from to oldSch newSch relAtt) c = relocateOn st from to oldSch newSch relAtt c (st.find from c)
stepWith st (RenameAttached from to) c = renameAttachedOn st from to c (st.find from c)
stepWith _ (Unmodeled op) _ = Halts (UnmodeledChange op)

-- A catalog built from its objects ------------------------------------------------------------------------------------

||| An object as the catalog holds it: its key, owner and dependencies.
public export
record Described (k : Type) where
  constructor MkDescribed
  key   : k
  owner : EntryOwner k
  deps  : List k

-- Each object, depending on nothing yet.
public export
placeAll : Store k s a -> List (Described k) -> s -> s
placeAll _ [] c = c
placeAll st (MkDescribed x o ds :: os) c = placeAll st os (st.put x (MkEntry o (st.canon x ds) 0 st.noneAttached) c)

mutual
  -- One more dependent on each standing dependency.
  public export
  countAll : Store k s a -> List k -> s -> s
  countAll _ [] c = c
  countAll st (d :: ds) c = countFound st d ds c (st.find d c)

  public export
  countFound : Store k s a -> k -> List k -> s -> Lookup (Entry k a) -> s
  countFound st d ds c (Found (MkEntry o dd u at)) = countAll st ds (st.put d (MkEntry o dd (S u) at) c)
  countFound st _ ds c Missing = countAll st ds c

-- Each object's dependents counted, and each attached object attached to its standing owner.
public export
attachOn : Store k s a -> k -> k -> Lookup (Entry k a) -> s -> s
attachOn st x p (Found (MkEntry po pd pu pat)) c = st.put p (MkEntry po pd pu (st.attach x pat)) c
attachOn _ _ _ Missing c = c

public export
attachTo : Store k s a -> k -> EntryOwner k -> s -> s
attachTo _ _ Freestanding c = c
attachTo st x (AttachedTo p) c = attachOn st x p (st.find p c) c

public export
linkAll : Store k s a -> List (Described k) -> s -> s
linkAll _ [] c = c
linkAll st (MkDescribed x o ds :: os) c = linkAll st os (attachTo st x o (countAll st (map fst (st.canon x ds)) c))

||| The catalog of a set of objects (each key once).
public export
catalogWith : Store k s a -> List (Described k) -> s
catalogWith st os = linkAll st os (placeAll st os st.empty)

-- The specification -------------------------------------------------------------------------------------------------

||| A list of keys, each with the unit value: a key set's entries before they are sorted.
public export
unitKeys : List k -> List (k, ())
unitKeys [] = []
unitKeys (x :: xs) = (x, ()) :: unitKeys xs

||| An object's dependencies as a key set.
public export
canonKeys : Ord k => k -> List k -> KeySet k
canonKeys x ds = deleteEntry x (insertEntries [] (unitKeys ds))

||| The catalog as a sorted list: the specification every proof states.
public export
specStore : Ord k => Store k (Catalog k) (KeySet k)
specStore =
  MkStore [] lookupEntry (insertEntry const) deleteEntry id [] (\x, a => insertEntry const x () a) deleteEntry
    (\x, a => isFound (lookupEntry x a)) (map fst) canonKeys

||| A list of effects stepped by a step function, each in order where it stands, from one catalog to another.
public export
data Steps : (step : Effect k -> Catalog k -> Step k (Catalog k)) -> Catalog k -> List (Effect k) -> Catalog k -> Type where
  Settled : Steps step c [] c
  Applies : step e c = Proceeds c' -> Steps step c' es c'' -> Steps step c (e :: es) c''

||| A list of effects, each in order where it stands under the specification, from one catalog to another.
public export
Sequenced : Ord k => Catalog k -> List (Effect k) -> Catalog k -> Type
Sequenced = Steps (stepWith specStore)

||| A catalog of objects, as the specification holds it.
public export
catalogOf : Ord k => List (Described k) -> Catalog k
catalogOf = catalogWith specStore

-- The changes' effects -------------------------------------------------------------------------------------------------

public export
entryOwner : {0 ok : ObjKind} -> StoredOwner ok -> EntryOwner ObjKey
entryOwner (OwnObject _) = Freestanding
entryOwner (OwnedBy _ p) = AttachedTo p

-- CONNECT on the database lives on pg_database.datacl, not on pg_authid: DROP ROLE never cascades it (PG 2BP01).
entryOwnerFor : {0 ok : ObjKind} -> ObjKey -> StoredOwner ok -> EntryOwner ObjKey
entryOwnerFor (GrantObjKey (ConnectKey _)) _ = Freestanding
entryOwnerFor _ own = entryOwner own

||| A stored object, as the catalog holds it.
public export
describeStored : StoredObject -> Described ObjKey
describeStored o = MkDescribed o.key (entryOwnerFor o.key o.owner) o.deps

||| An object the plan creates, as the catalog holds it: what its stored form holds (Ddl.Codec storedOf).
export
describeObject : DbObject ev -> Described ObjKey
describeObject o = MkDescribed (objKey o) (entryOwnerFor (objKey o) (ownerOf o)) (objDeps o)

creates : Described ObjKey -> Effect ObjKey
creates (MkDescribed x o ds) = Creates x o ds

redeps : Described ObjKey -> Effect ObjKey
redeps (MkDescribed x _ ds) = Redeps x ds

||| Relocate an object key attached to a table moving from `oldTbl` to `newTbl` (index, FK, RLS, policy, table/column grant).
public export
relocateTableAttached : (oldTbl, newTbl : QualCatalog) -> ObjKey -> ObjKey
relocateTableAttached oldTbl newTbl k = case k of
  IndexKey (MkQualCatalog s n) => if s == oldTbl.schema then IndexKey (MkQualCatalog newTbl.schema n) else k
  ConstraintKey q n => if q == oldTbl then ConstraintKey newTbl n else k
  RlsEnableKey q => if q == oldTbl then RlsEnableKey newTbl else k
  PolicyKey q n => if q == oldTbl then PolicyKey newTbl n else k
  GrantObjKey (ColumnKey r p q c) => if q == oldTbl then GrantObjKey (ColumnKey r p newTbl c) else k
  GrantObjKey (DeleteKey r q) => if q == oldTbl then GrantObjKey (DeleteKey r newTbl) else k
  GrantObjKey (LockShareKey r q) => if q == oldTbl then GrantObjKey (LockShareKey r newTbl) else k
  _ => k

||| What each change does to the catalog. A constraint added or validated, a default dropped, a function's caller
||| revoked and a domain's CHECK added, dropped or validated change no catalog object (a CHECK, key or NOT NULL is part
||| of its table, an EXECUTE privilege of its function), so they require the objects they name standing. A replaced
||| view, function or policy depends on what its new definition reads; a table a column or constraint was dropped from, on
||| what the change says it is left depending on. A schema move relocates the table/domain/type, its schema dependency,
||| every attached object, and every standing dependent's reference (`Relocates`). A rename and a column added or dropped
||| with grants on it are never in order until their effect is modelled here.
public export
effectOf : {0 ev : Evidence} -> DdlChange ev -> Effect ObjKey
effectOf (Create o _)                          = creates (describeObject o)
effectOf (DropStored s)                        = Drops s.key
effectOf (DropIndexOnline s _)                 = Drops s.key
effectOf (AddNotValid (CheckAdd t _ _))        = Requires [typeRelKey t]
effectOf (AddNotValid (ForeignKeyAdd fk))      = creates (describeObject {ev} (DbForeignKey fk))
effectOf (AddNotValid (NotNullAdd t _ _))      = Requires [typeRelKey t]
effectOf (ValidateConstraint (CheckAdd t _ _)) = Requires [typeRelKey t]
effectOf (ValidateConstraint (ForeignKeyAdd fk)) = Requires [objKey {ev} (DbForeignKey fk)]
effectOf (ValidateConstraint (NotNullAdd t _ _)) = Requires [typeRelKey t]
effectOf (DropConstraint t _ after)            = Redeps (typeRelKey t) after
effectOf (AddUniqueUsingIndex t n)             = Drops (IndexKey (MkQualCatalog (catalogName t.schema) (catalogName n)))
effectOf (CreateIndexPlain i)                  = creates (describeObject {ev} (DbIndex i))
effectOf (CreateIndexOnline i)                 = creates (describeObject {ev} (DbIndex i))
effectOf (AddForeignKeyValid fk)               = creates (describeObject {ev} (DbForeignKey fk))
effectOf c@(AddColumn t _ ty _ _ g)            = case columnGrantsList g of
  [] => Requires (typeRelKey t :: objectRefs (typeRefs ty []))
  _  => Unmodeled (opKindOf c)
effectOf (DropDefault t _)                     = Requires [typeRelKey t]
effectOf c@(DropColumn t _ g after)            = case columnGrantsList g of
  [] => Redeps (typeRelKey t) after
  _  => Unmodeled (opKindOf c)
effectOf c@(RenameTable _ _)                   = Unmodeled (opKindOf c)
effectOf c@(RenameColumn t _ _ r g)            = case (columnGrantsList r, columnGrantsList g) of
  ([], []) => Requires [typeRelKey t]
  _        => Unmodeled (opKindOf c)
effectOf (RenameConstraint t _ _)              = Requires [typeRelKey t]
effectOf (RenameIndex idx to)                  =
  let oldQ = catalogQual idx
      newQ = MkQualCatalog oldQ.schema (catalogName to) in
  RenameAttached (IndexKey oldQ) (IndexKey newQ)
effectOf (MoveToSchema t s) =
  let oldQ = catalogQual t
      newQ = MkQualCatalog (catalogName s) (catalogName t.name) in
  Relocates (TypeRelKey oldQ) (TypeRelKey newQ) (SchemaKey oldQ.schema) (SchemaKey newQ.schema) (relocateTableAttached oldQ newQ)
effectOf (MoveDomainToSchema d s) =
  let oldQ = catalogQual d
      newQ = MkQualCatalog (catalogName s) (catalogName d.name) in
  Relocates (TypeRelKey oldQ) (TypeRelKey newQ) (SchemaKey oldQ.schema) (SchemaKey newQ.schema) id
effectOf (MoveTypeToSchema t s) =
  let oldQ = catalogQual t
      newQ = MkQualCatalog (catalogName s) (catalogName t.name) in
  Relocates (TypeRelKey oldQ) (TypeRelKey newQ) (SchemaKey oldQ.schema) (SchemaKey newQ.schema) id
effectOf (SetPageFill t _)                     = Requires [typeRelKey t]
effectOf (ReplaceView v)                       = redeps (describeObject {ev} (DbView v))
effectOf (TransferReplaceView v)               = redeps (describeObject {ev} (DbView v))
effectOf (AlterViewBarrier v)                  = Requires [typeRelKey v.name]
effectOf (ReplaceFunction f)                   = redeps (describeObject {ev} (DbFunction f))
effectOf (ReplaceGrant {k} g)                  = redeps (describeObject {ev} (DbGrant k g))
effectOf (RevokeExecute f _)                   = Requires [fnKey (fnName f)]
effectOf (AlterPolicy p)                       = redeps (describeObject {ev} (DbRlsPolicy p))
effectOf (AlterDomainAddNotValid d _)          = Requires [typeRelKey d]
effectOf (AlterDomainAddWidenedInComposite d _) = Requires [typeRelKey d]
effectOf (AlterDomainValidate d _)             = Requires [typeRelKey d]
effectOf (AlterDomainValidateWidened d _)      = Requires [typeRelKey d]
effectOf (AlterDomainValidateEmpty d _ hs)     = Requires (typeRelKey d :: map typeRelKey hs)
effectOf (AlterDomainAddValidated d _ hs)      = Requires (typeRelKey d :: map typeRelKey hs)
effectOf (AlterDomainDropCheck d _)            = Requires [typeRelKey d]
effectOf (ReshapeEmptyTable _ t)               = redeps (describeObject {ev} (DbTable t))
effectOf (ClearStoredTable t srcs)             = Requires (typeRelKey t :: map typeRelKey srcs)
effectOf (RefillStored t _ _)                  = redeps (describeObject {ev} (DbTable t))
effectOf (AlterLoginLimit r _)                 = Requires [roleKey r.name]
effectOf (InstallExtensions _)                 = Requires []
effectOf (CallProgram w _ _ ws rs)             = Requires (fnKey (writeSpec w).name :: roleKey (writeCaller w) :: map typeRelKey (ws ++ rs))
effectOf (CheckLaw l)                          = Requires (map typeRelKey (lawPhysicalTables l))

||| A plan in order from one catalog to another: each change's effect steps the catalog, and the last leaves `next`.
public export
Ordered : Catalog ObjKey -> List (DdlChange ev) -> Catalog ObjKey -> Type
Ordered previous plan next = Sequenced previous (map effectOf plan) next

||| The catalog of an installation's stored objects.
public export
storedCatalog : List StoredObject -> Catalog ObjKey
storedCatalog os = catalogOf (map describeStored os)
