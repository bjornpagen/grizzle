||| Retiring an installation's previous interface generation (SPINE 16.1a b).
|||
||| `retire` closes a `Transition prev next` window to `Settled next` and drops `prev`'s views, and it takes a
||| `Discharged x prev`, which only `discharge` makes, from the four facts the switch transaction reads, under the locks
||| that serialize bindings, out of the rows this database holds where each fact arises:
|||
||| | Blocker | Recorded fact | Blocks while |
||| |---|---|---|
||| | readers | each consumer's snapshot (written by its migrate): the generations its imports name | it imports `prev` |
||| | den work | each den root and attempt, with the generation its flow was bound to | an unended one is bound to `prev` |
||| | leased images | binding_lease: each image's fingerprint and the generations it pins | a leased one pins `prev` |
||| | rollback | each installation's rollback-capable migration targets | a target's snapshot imports `prev` |
|||
||| Every consumer the export releases to must have its record read: a consumer, den installation or lease history
||| whose record is missing is a blocker of its own (`Unrecorded`), never "nothing blocks". PostgreSQL's
||| `DROP VIEW ... RESTRICT` stays the backstop, not the proof.
module Grizzle.Migrate.Retire

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Name
import Grizzle.Migrate.Generation

%default total

||| A generation of one installation, as recorded rows name it.
public export
record GenRef where
  constructor MkGenRef
  installation : InstallationKey
  number : Nat

isGen : InstallationKey -> Nat -> GenRef -> Bool
isGen x n r = andB (r.installation == x) (r.number == n)

||| One recorded fact as the switch transaction reads it, each outcome typed apart (CONTRACT-1 review point 4): its
||| rows; the relation read and holding none; the record missing (no relation, column or row where the fact must be
||| written); or unreadable (the switch's role is not granted it). Only the first two discharge anything.
public export
data Recorded a = Rows (NonEmpty a) | NoRows | Unrecorded String | Unreadable String

||| A den root or attempt, recorded with the generations its flow was bound to and whether it has ended.
public export
data DenState = Unended | Ended

public export
record DenBinding where
  constructor MkDenBinding
  item : String
  state : DenState
  bound : List GenRef

||| A program image in binding_lease: its fingerprint, whether its lease is live, the generations it pins.
public export
data LeaseState = Leased | Lapsed

public export
record ImageLease where
  constructor MkImageLease
  fingerprint : String
  lease : LeaseState
  pins : List GenRef

||| What the switch transaction reads. `consumers` are every installation the export releases to (from `prev`'s roles,
||| not from the snapshots: a consumer with no snapshot row is then seen missing), each with its recorded snapshot's
||| imports and its rollback targets' imports.
public export
record SwitchFacts where
  constructor MkSwitchFacts
  consumers : List (InstallationKey, Recorded GenRef, Recorded (String, List GenRef))
  den : Recorded DenBinding
  images : Recorded ImageLease

||| What holds `prev` live.
public export
data Blocker
  = Reader InstallationKey
  | DenWork String
  | LeasedImage String
  | RollbackTarget InstallationKey String
  | NoRecord String
  | NoGrant String

||| `prev` of installation `x` is held by nothing recorded. Made only by `discharge`.
export
data Discharged : InstallationKey -> Nat -> Type where
  MkDischarged : Discharged x n

public export
data Discharge : InstallationKey -> Nat -> Type where
  IsDischarged : Discharged x n -> Discharge x n
  Blocked : NonEmpty Blocker -> Discharge x n

recorded : String -> (List a -> List Blocker) -> Recorded a -> List Blocker
recorded _ f (Rows a) = f (neToList a)
recorded _ f NoRows = f []
recorded what _ (Unrecorded why) = [NoRecord (what ++ ": " ++ why)]
recorded what _ (Unreadable why) = [NoGrant (what ++ ": " ++ why)]

consumerBlockers : InstallationKey -> Nat
                -> (InstallationKey, Recorded GenRef, Recorded (String, List GenRef)) -> List Blocker
consumerBlockers x n (c, snap, targets) =
  recorded ("snapshot of " ++ installationKeyText c) (\is => if any (isGen x n) is then [Reader c] else []) snap
  ++ recorded ("rollback targets of " ++ installationKeyText c)
       (\ts => map (RollbackTarget c . fst) (filter (any (isGen x n) . snd) ts)) targets

||| Every blocker the recorded facts show for generation `n` of `x`, a missing record among them.
export
blockers : (x : InstallationKey) -> (n : Nat) -> SwitchFacts -> List Blocker
blockers x n f =
  concatMap (consumerBlockers x n) f.consumers
  ++ recorded "den roots and attempts"
       (\ds => map (DenWork . (.item)) (filter (\d => case d.state of
                                                         Unended => any (isGen x n) d.bound
                                                         Ended => False) ds)) f.den
  ++ recorded "lease history"
       (\ls => map (LeasedImage . (.fingerprint)) (filter (\l => case l.lease of
                                                                   Leased => any (isGen x n) l.pins
                                                                   Lapsed => False) ls)) f.images

||| The discharge of generation `n` of `x`: no blocker, or every one.
export
discharge : (x : InstallationKey) -> (n : Nat) -> SwitchFacts -> Discharge x n
discharge x n f = case neFromList (blockers x n f) of
  EmptyList => IsDischarged MkDischarged
  HasElements bs => Blocked bs

||| A retirement: the window it leaves and the previous generation's exports, whose views it drops (RESTRICT).
public export
record RetirePlan where
  constructor MkRetirePlan
  window : Window
  dropped : InterfaceGen

||| Close a transition: only with the discharge of its previous generation.
export
retire : (prev, next : InterfaceGen) -> (0 succ : next.number = S prev.number)
      -> (0 same : prev.installation = next.installation)
      -> Discharged prev.installation prev.number -> RetirePlan
retire prev next _ _ _ = MkRetirePlan (Settled next) prev
