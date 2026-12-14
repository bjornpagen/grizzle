||| Whether a database may be migrated as the installations bound to it: read from what the database holds, never
||| guessed. Each installation (root: one of the database's stable keys) claims the objects of the snapshot the migrate
||| is bound to; a root whose record the crossing wrote also owns the predecessor objects that record names (v1's objects
||| beside Next's, by name and kind: an ownership fact like any other, with no branch of its own); the platform's objects
||| (the server's own roles, extensions and schemas) are named by the caller. Ownership is never read from spelling.
|||
||| The database passes when every object it holds has exactly one owner, every root is either fresh (no record and
||| none of its objects present) or adopted (its record's baseline is the bound snapshot's and every object of that
||| snapshot is present), and every role holding replication and every replication slot is one a root declares. It
||| refuses, each as its own typed refusal: an object two owners claim or two claims of one root (GX001, ambiguous root);
||| an object no owner claims (GX002, unaccounted data); a root half present (GX003: some of its objects with no record,
||| or a record with some missing); a record bound to another baseline (GX004); a replication role or slot no root
||| declares (GX005); a record that could not be read (GX006). `Adoption` is made only by `decideAdoption`.
|||
||| What an object holds (its columns, rows, grants) is drift's to compare; this decides who owns what is there.
||| O((observed + claimed) log (observed + claimed)): one sort of each side and one merge.
module Grizzle.Migrate.Adopt

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Encoding.Sha256
import Grizzle.Ddl.Key

%default total

||| A root's record as the database holds it.
public export
data RootRecord : Type where
  ||| No installation record for the root: its private schema holds no history row (install or adoption not yet run).
  NoRecord : RootRecord
  ||| The record could not be read (a refused, failed or malformed read): never taken for `NoRecord`.
  Unreadable : (reason : String) -> RootRecord
  ||| Next's record: the snapshot it was installed or last migrated to, and the predecessor objects the crossing
  ||| recorded as the root's (empty for a root no crossing adopted).
  Recorded : (baseline : Digest) -> (predecessors : List ObjKey) -> RootRecord

||| One installation the migrate is bound to.
public export
record RootClaim where
  constructor MkRootClaim
  root        : String
  bound       : Digest
  objects     : List ObjKey
  ||| The roles its logins declare holding replication (a live login's), and its replication slots.
  replicators : List ObjKey
  slots       : List String
  installed   : RootRecord

||| What the database holds, as its reader read it: every object outside the server's system schemas, the roles that
||| hold replication (the attribute, or a platform replication role's membership), and the replication slots.
public export
record Observed where
  constructor MkObserved
  objects     : List ObjKey
  replicators : List ObjKey
  slots       : List String

public export
data Owner = RootOwner String | PlatformOwner

public export
Eq Owner where
  RootOwner a == RootOwner b = a == b
  PlatformOwner == PlatformOwner = True
  _ == _ = False

public export
data AdoptRefusal : Type where
  ||| GX001: an object two owners claim.
  AmbiguousOwner   : ObjKey -> (owners : List Owner) -> AdoptRefusal
  ||| GX001: one root bound twice.
  DuplicateRoot    : String -> AdoptRefusal
  ||| GX002: an object no root, record or the platform owns.
  Unaccounted      : ObjKey -> AdoptRefusal
  ||| GX003: a root with no record some of whose objects are present.
  PresentWithoutRecord : (root : String) -> (present : NonEmpty ObjKey) -> AdoptRefusal
  ||| GX003: a recorded root some of whose bound objects are missing.
  RecordedButMissing   : (root : String) -> (missing : NonEmpty ObjKey) -> AdoptRefusal
  ||| GX004: a root recorded at another baseline than the snapshot the migrate is bound to.
  BaselineMismatch : (root : String) -> (recorded, bound : Digest) -> AdoptRefusal
  ||| GX006: a root's record could not be read.
  RecordUnreadable : (root : String) -> (reason : String) -> AdoptRefusal
  ||| GX005: a role holding replication no root declares.
  ReplicatorUnaccounted : ObjKey -> AdoptRefusal
  ||| GX005: a replication slot no root declares.
  SlotUnaccounted  : String -> AdoptRefusal

||| A refusal's code.
public export
adoptCode : AdoptRefusal -> String
adoptCode (AmbiguousOwner _ _)         = "GX001"
adoptCode (DuplicateRoot _)            = "GX001"
adoptCode (Unaccounted _)              = "GX002"
adoptCode (PresentWithoutRecord _ _)   = "GX003"
adoptCode (RecordedButMissing _ _)     = "GX003"
adoptCode (BaselineMismatch _ _ _)     = "GX004"
adoptCode (RecordUnreadable _ _)       = "GX006"
adoptCode (ReplicatorUnaccounted _)    = "GX005"
adoptCode (SlotUnaccounted _)          = "GX005"

-- Ownership: one sort, one merge

||| Every claim of ownership: each root's bound objects and recorded predecessors, and the platform's.
public export
ownership : List RootClaim -> List ObjKey -> List (ObjKey, Owner)
ownership cs platform =
  concatMap (\c => map (\k => (k, RootOwner c.root)) (c.objects ++ predecessorsOf c.installed)) cs
  ++ map (\k => (k, PlatformOwner)) platform
  where
    predecessorsOf : RootRecord -> List ObjKey
    predecessorsOf NoRecord = []
    predecessorsOf (Unreadable _) = []
    predecessorsOf (Recorded _ ps) = ps

addOwner : Owner -> List Owner -> List Owner
addOwner o os = if any (== o) os then os else o :: os

||| Sorted claims grouped by key: each key once, with its distinct owners.
public export
grouped : List (ObjKey, Owner) -> List (ObjKey, List Owner)
grouped = go . sortBy (\a, b => compare (fst a) (fst b))
  where
    go : List (ObjKey, Owner) -> List (ObjKey, List Owner)
    go [] = []
    go ((k, o) :: rest) = case go rest of
      ((k', os) :: more) => if k == k' then (k, addOwner o os) :: more else (k, [o]) :: (k', os) :: more
      [] => [(k, [o])]

||| Merge the sorted observed keys with the sorted grouped claims: the observed keys no one claims, and the claimed
||| keys present (each with its owners).
public export
merge : List ObjKey -> List (ObjKey, List Owner) -> (List ObjKey, List (ObjKey, List Owner))
merge [] _ = ([], [])
merge os [] = (os, [])
merge (o :: os) ((k, ws) :: cs) = case compare o k of
  LT => let (u, p) = merge os ((k, ws) :: cs) in (o :: u, p)
  EQ => let (u, p) = merge os ((k, ws) :: cs) in (u, (k, ws) :: p)
  GT => merge (o :: os) cs

dedupSorted : List ObjKey -> List ObjKey
dedupSorted [] = []
dedupSorted (k :: ks) = case dedupSorted ks of
  (k' :: more) => if k == k' then k' :: more else k :: k' :: more
  [] => [k]

||| Split sorted keys into those the sorted observed keys hold and those they do not.
public export
presence : (seen : List ObjKey) -> List ObjKey -> (List ObjKey, List ObjKey)
presence _ [] = ([], [])
presence [] ks = ([], ks)
presence (o :: os) (k :: ks) = case compare o k of
  LT => presence os (k :: ks)
  EQ => let (p, m) = presence (o :: os) ks in (k :: p, m)
  GT => let (p, m) = presence (o :: os) ks in (p, k :: m)

-- Per root

nonEmpty : List a -> (NonEmpty a -> b) -> List b
nonEmpty [] _ = []
nonEmpty (x :: xs) f = [f (MkNonEmpty x xs)]

rootRefusals : (seen : List ObjKey) -> RootClaim -> List AdoptRefusal
rootRefusals seen c =
  let (present, missing) = presence seen (dedupSorted (sort c.objects)) in
  case c.installed of
    NoRecord => nonEmpty present (PresentWithoutRecord c.root)
    Unreadable why => [RecordUnreadable c.root why]
    Recorded b _ =>
      (if b == c.bound then [] else [BaselineMismatch c.root b c.bound])
      ++ nonEmpty missing (RecordedButMissing c.root)

duplicateRoots : List RootClaim -> List AdoptRefusal
duplicateRoots [] = []
duplicateRoots (c :: cs) = (if any (\d => d.root == c.root) cs then [DuplicateRoot c.root] else []) ++ duplicateRoots cs

||| Every refusal of a database's adoption, in a fixed order: roots, owners, unaccounted objects, each root, replication.
public export
adoptionRefusals : List RootClaim -> (platform : List ObjKey) -> Observed -> List AdoptRefusal
adoptionRefusals cs platform obs =
  let claims = grouped (ownership cs platform)
      seen = dedupSorted (sort obs.objects)
      (unclaimed, _) = merge seen claims
      replicators = dedupSorted (sort (concatMap (.replicators) cs))
      slots = sort (concatMap (.slots) cs) in
  duplicateRoots cs
  ++ map (\kw => AmbiguousOwner (fst kw) (snd kw)) (filter (\kw => length (snd kw) > 1) claims)
  ++ map Unaccounted unclaimed
  ++ concatMap (rootRefusals seen) cs
  ++ map ReplicatorUnaccounted (snd (presence replicators (dedupSorted (sort obs.replicators))))
  ++ map SlotUnaccounted (filter (\s => not (any (== s) slots)) obs.slots)

||| The proof term that a database may be migrated as its bound roots: no refusal. Made only by `decideAdoption`.
export
data Adoption : List RootClaim -> List ObjKey -> Observed -> Type where
  MkAdoption : (0 clean : adoptionRefusals cs platform obs = []) -> Adoption cs platform obs

public export
data AdoptDecision : List RootClaim -> List ObjKey -> Observed -> Type where
  ||| The proof. Each root is then fresh (`NoRecord`, none of its objects present) or adopted (`Recorded` at its bound
  ||| snapshot, all of them present), as its claim states.
  AdoptPasses  : (0 ev : Adoption cs platform obs) -> AdoptDecision cs platform obs
  AdoptRefused : NonEmpty AdoptRefusal -> AdoptDecision cs platform obs

export
decideAdoption : (cs : List RootClaim) -> (platform : List ObjKey) -> (obs : Observed) -> AdoptDecision cs platform obs
decideAdoption cs platform obs with (adoptionRefusals cs platform obs) proof p
  _ | []        = AdoptPasses (MkAdoption p)
  _ | (r :: rs) = AdoptRefused (MkNonEmpty r rs)
