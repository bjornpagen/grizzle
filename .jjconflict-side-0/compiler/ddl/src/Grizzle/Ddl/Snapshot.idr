module Grizzle.Ddl.Snapshot

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
-- The committed snapshot, `migrations/<root>/snapshot.json`: what an installation holds after its last migration.
-- It holds the installation's root, the digest of the schema description it was compiled from, the plan-advice
-- mode its plans were made under, the contract ids (digests) of the bindings it serves, and every installed object in its
-- stored form (Ddl.Codec), in key order, with the program catalogue and the lock plan it was installed under (so a
-- new generation's locks are checked against the generation still serving). It is canonical JSON: written by snapshotJson, read back strictly by
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- The committed snapshot, `migrations/<root>/<folder>/snapshot.json`, describes the installation after that folder.
-- It holds the installation's root, the schema description it was compiled from (its canonical value, so a new
-- generation re-checks the one still serving from it; its digest is derived), the plan-advice
-- mode its plans were made under, its generation (the folder's ordinal and its installation contract), the installation
-- contracts it accepts (each its logins' members, its id their framed digest), and every installed object in its
-- stored form (Ddl.Codec), in key order, and its codebook (every enumeration's codes,
-- the history the next version's codes carry: Check.Codebook). It is canonical JSON: written by snapshotJson, read back strictly by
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
-- readSnapshot, which refuses any member it does not hold, any order but key order, and any repeated key, so one
-- snapshot has one text.

import Data.DPair
import Data.List
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Data.List.Elem
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Data.List.Elem
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Data.List.Elem
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Data.List.Elem
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Json
import Grizzle.Encoding.Sha256
import Grizzle.Encoding.Text
import Grizzle.Name
import Grizzle.Ddl.Key
import Grizzle.Ddl.Codec
import Grizzle.Ddl.CodecRead
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.Robust
import Grizzle.Analysis.LockPlanJson

%default total

||| The plan-advice mode an installation's plans were made under: pg_plan_advice off (plans as PostgreSQL makes
||| them, the verifier checking each) or on (each statement's advice set).
public export
data AdviceMode = AdviceOff | AdviceOn

=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Desc.Ast
import Grizzle.Desc.Encode
import Grizzle.Desc.Decode
import Grizzle.Base.Bytes
import Grizzle.Scalar.Registry
import public Grizzle.Desc.History
import public Grizzle.Ddl.Function
import Grizzle.Check.Codebook
import Data.List1

%default total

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
||| Whether each element is below the next, by `lt`.
public export
increasing : (a -> a -> Bool) -> List a -> Bool
increasing lt (x :: y :: ys) = if lt x y then increasing lt (y :: ys) else False
increasing _ _ = True

||| A list in strictly increasing order (its proof), or the first element not below its successor.
public export
data Order : {0 a : Type} -> (lt : a -> a -> Bool) -> List a -> Type where
  InOrder : {0 lt : a -> a -> Bool} -> {0 xs : List a} -> (0 ordered : increasing lt xs = True) -> Order lt xs
  NotBelowNext : {0 lt : a -> a -> Bool} -> {0 xs : List a} -> a -> Order lt xs

orderPair : (lt : a -> a -> Bool) -> (x, y : a) -> (ys : List a) -> (b : Bool) -> lt x y = b
         -> Order lt (y :: ys) -> Order lt (x :: y :: ys)
orderPair _ x _ _ False _ _ = NotBelowNext x
orderPair _ _ _ _ True below (InOrder rest) = InOrder (rewrite below in rest)
orderPair _ _ _ _ True _ (NotBelowNext z) = NotBelowNext z

export
orderOf : (lt : a -> a -> Bool) -> (xs : List a) -> Order lt xs
orderOf lt [] = InOrder Refl
orderOf lt [x] = InOrder Refl
orderOf lt (x :: rest@(y :: ys)) = orderPair lt x y ys (lt x y) Refl (orderOf lt rest)

public export
keyBelow : StoredObject -> StoredObject -> Bool
keyBelow a b = a.key < b.key

public export
digestBelow : Digest -> Digest -> Bool
digestBelow a b = compareDigest a b == LT

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| Contract ids in strictly increasing order.
public export
ContractsIncreasing : List Digest -> Type
ContractsIncreasing cs = increasing digestBelow cs = True
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| One member of an installation contract: a login (its role's name) and the login's own contract id, the digest of
||| the database interface and constraint set its binding relies on (Program.Login.contractId).
public export
record Member where
  constructor MkMember
  login  : CatalogName
  member : Digest

||| Members by their logins' UTF-8 bytes, the order PostgreSQL's C collation and the id's framing both use.
public export
loginBelow : Member -> Member -> Bool
loginBelow a b = compareBytes (bytesFromUtf8 (catalogText a.login)) (bytesFromUtf8 (catalogText b.login)) == LT

||| Members in strictly increasing login order: one member per login.
public export
MembersIncreasing : List Member -> Type
MembersIncreasing ms = increasing loginBelow ms = True

||| An installation contract: what one generation of an installation serves, every login's member, at least one, one
||| per login, in login order. Its id is derived from them (`contractId`), never stated beside them, so a contract's rows
||| cannot disagree with its id.
export
record InstallationContract where
  constructor MkInstallationContract
  members : List1 Member
  0 membersOrdered : MembersIncreasing (forget members)

||| An installation contract's id: FnFramedSha256's framing (Scalar.Registry.framedSha256) over its members in login
||| order, each its login's UTF-8 name then its member's 32 bytes.
export
contractId : InstallationContract -> Digest
contractId c = framedSha256 (concatMap (\m => [bytesFromUtf8 (catalogText m.login), digestBytes m.member]) (forget c.members))

export
contractMembers : InstallationContract -> List1 Member
contractMembers = members

||| The installation contract of one login's member.
export
singleContract : Member -> InstallationContract
singleContract m = MkInstallationContract (m ::: []) Refl

||| An installation contract of these members, put in login order, or the login given twice (never one dropped).
public export
data ContractBuild = ContractIs InstallationContract | RepeatedLogin CatalogName

export
mkContract : List1 Member -> ContractBuild
mkContract ms =
  case sortBy (\a, b => compareBytes (bytesFromUtf8 (catalogText a.login)) (bytesFromUtf8 (catalogText b.login))) (forget ms) of
    [] => RepeatedLogin (head ms).login
    (m :: rest) => case orderOf loginBelow (m :: rest) of
      InOrder p => ContractIs (MkInstallationContract (m ::: rest) p)
      NotBelowNext d => RepeatedLogin d.login

contractBelow : InstallationContract -> InstallationContract -> Bool
contractBelow a b = digestBelow (contractId a) (contractId b)

||| Installation contracts in strictly increasing id order.
public export
ContractsIncreasing : List InstallationContract -> Type
ContractsIncreasing cs = increasing contractBelow cs = True

||| The generation a folder installs: its ordinal (0 for a fresh installation's first folder, one more than the committed
||| snapshot's for every later one, a zero-file restamp included) and its installation contract's id, one the snapshot
||| accepts.
public export
record FolderGeneration where
  constructor MkFolderGeneration
  ordinal  : Nat
  contract : Digest

||| Why a generation is the only contract its snapshot accepts: the installation's first generation (ordinal 0), an
||| advance serving the committed contract again (the data-only A->B->B arm: its predecessor retires), or an advance
||| whose write functions cannot serve beside the committed ones, which retires the committed generation `n` its
||| installation declared (Migrate.Auth.RetiresPredecessor n; the generation is n + 1).
public export
data AloneReason = AloneInitial | AloneSame | AloneBreaking Nat

||| The contracts a snapshot accepts beside its own, as its folder decided them (Migrate.Draft): the preceding
||| generation's contract (adjacent: its bindings still serve while this generation is installed), or none.
public export
data SnapshotWindow = WindowAdjacent Digest | WindowAlone AloneReason

||| What a snapshot is built to keep beside its own contract: the preceding generation's contract, or none and why.
public export
data Keeps = KeepsPrevious InstallationContract | KeepsAlone AloneReason

-- The selected contract travels with both facts established when the snapshot
-- is read. Advancing the same contract needs neither a search nor a partial cast.
record Selected (0 digest : Digest) (0 contracts : List InstallationContract) where
  constructor Serving
  current : InstallationContract
  0 present : Elem current contracts
  0 matches : (contractId current == digest) = True

selectCurrent : (d : Digest) -> (cs : List InstallationContract) -> Lookup (Selected d cs)
selectCurrent _ [] = Missing
selectCurrent d (c :: cs) = case checkBool (contractId c == d) of
  IsTrue eq => Found (Serving c Here eq)
  IsFalse _ => case selectCurrent d cs of
    Missing => Missing
    Found (Serving x atSlot eq) => Found (Serving x (There atSlot) eq)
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

||| Objects in strictly increasing key order.
public export
KeysIncreasing : List StoredObject -> Type
KeysIncreasing os = increasing keyBelow os = True

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A snapshot. Its contract ids and its objects' keys are strictly increasing, by proof, so one snapshot has one
||| text.
=======
||| A snapshot. Its accepted contracts' ids and its objects' keys are strictly increasing, by proof, and its generation's
||| contract is one it accepts, so one snapshot has one text.
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
||| A snapshot. Its accepted contracts' ids and its objects' keys are strictly increasing, by proof, and its generation's
||| contract is one it accepts, so one snapshot has one text.
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
||| A snapshot. Its accepted contracts' ids and its objects' keys are strictly increasing, by proof, and its generation's
||| contract is one it accepts, so one snapshot has one text.
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
||| A snapshot. Its accepted contracts' ids and its objects' keys are strictly increasing, by proof, and its generation's
||| contract is one it accepts, so one snapshot has one text.
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export
record Snapshot where
  constructor MkSnapshot
  root : RootName
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  description : Digest
  adviceMode : AdviceMode
  contracts : List Digest
  0 contractsOrdered : ContractsIncreasing contracts
  objects : List StoredObject
  0 objectsOrdered : KeysIncreasing objects
  catalogue : Catalogue
  locks : LockPlan

||| The installed generation's program catalogue.
export
snapshotCatalogue : Snapshot -> Catalogue
snapshotCatalogue = catalogue

||| The installed generation's lock plan.
export
snapshotLocks : Snapshot -> LockPlan
snapshotLocks = locks
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  description : SemanticDesc
  adviceMode : AdviceMode
  generation : FolderGeneration
  accepted : List InstallationContract
  0 acceptedOrdered : ContractsIncreasing accepted
  selected : Selected generation.contract accepted
  ||| The window its accepted contracts are: exactly its own and, adjacent, the preceding generation's.
  window : SnapshotWindow
  objects : List StoredObject
  0 objectsOrdered : KeysIncreasing objects
  codebook : Codebook

||| The installed generation's codebook: the codes every stored enumeration value holds.
export
snapshotCodebook : Snapshot -> Codebook
snapshotCodebook = codebook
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

export
snapshotRoot : Snapshot -> RootName
snapshotRoot = root

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| The SHA-256 digest of the schema description the installation was compiled from.
export
snapshotDescription : Snapshot -> Digest
snapshotDescription = description
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The schema description the installation was compiled from.
export
snapshotDesc : Snapshot -> SemanticDesc
snapshotDesc = description

||| The SHA-256 digest of the schema description the installation was compiled from (Desc.Encode.descDigest).
export
snapshotDescription : Snapshot -> Digest
snapshotDescription s = descDigest s.description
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

export
snapshotAdviceMode : Snapshot -> AdviceMode
snapshotAdviceMode = adviceMode

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| The contract ids of the bindings the installation serves (what a migration's last transaction sets as
||| `installation.contracts`), each the digest of the database interface and constraint set its binding relies on, in
||| increasing order.
export
snapshotContracts : Snapshot -> List Digest
snapshotContracts = contracts
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The generation the snapshot's folder installs.
export
snapshotGeneration : Snapshot -> FolderGeneration
snapshotGeneration = generation

||| The installation contracts the installation accepts after the folder, in increasing id order: its generation's own and
||| the rollback-eligible ones it keeps.
export
snapshotAccepted : Snapshot -> List InstallationContract
snapshotAccepted = accepted

||| The window the snapshot's folder decided: what it accepts beside its own contract.
export
snapshotWindow : Snapshot -> SnapshotWindow
snapshotWindow = window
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

||| Every installed object, in increasing key order.
export
snapshotObjects : Snapshot -> List StoredObject
snapshotObjects = objects

-- Building ----------------------------------------------------------------------------------------------------------

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A snapshot, or the contract id or object key given twice.
public export
data SnapshotBuild = Built Snapshot | DuplicateContract Digest | DuplicateObject ObjKey

||| A snapshot of these contract ids and objects, each put in order; a repeat is refused, never dropped.
export
mkSnapshot : RootName -> Digest -> AdviceMode -> List Digest -> List StoredObject -> Catalogue -> LockPlan
          -> SnapshotBuild
mkSnapshot r d m cs os cat lp =
  case orderOf digestBelow (sortBy compareDigest cs) of
    NotBelowNext c => DuplicateContract c
    InOrder cp => case orderOf keyBelow (sortBy (\a, b => compare a.key b.key) os) of
      NotBelowNext o => DuplicateObject o.key
      InOrder op => Built (MkSnapshot r d m _ cp _ op cat lp)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A snapshot, or the contract id or object key given twice, or a window its ordinal cannot hold.
public export
data SnapshotBuild = Built Snapshot | DuplicateContract Digest | DuplicateObject ObjKey | WindowUnheld Nat SnapshotWindow

||| The current binding, independent of its position in digest order.
export
snapshotCurrent : Snapshot -> InstallationContract
snapshotCurrent s = s.selected.current

||| A data-only folder advances the ordinal. The previous generation and this one use the same contract, so the previous
||| generation's predecessor expires: the window is alone, why `same`.
export
nextOrdinal : Snapshot -> Snapshot
nextOrdinal s =
  let Serving own _ eq = s.selected in
  MkSnapshot s.root s.description s.adviceMode (MkFolderGeneration (S s.generation.ordinal) s.generation.contract)
             [own] Refl (Serving own Here eq) (WindowAlone AloneSame) s.objects s.objectsOrdered s.codebook

||| Whether a generation of this ordinal can hold this window: the first generation (0) alone as initial, every later
||| one adjacent or alone as same, and a breaking one exactly the generation after the one it retires.
public export
windowFits : Nat -> SnapshotWindow -> Bool
windowFits n (WindowAlone AloneInitial) = n == 0
windowFits n (WindowAlone AloneSame) = n /= 0
windowFits n (WindowAlone (AloneBreaking k)) = n == S k
windowFits n (WindowAdjacent _) = n /= 0

-- The contracts kept beside the generation's own.
keptContracts : Keeps -> List InstallationContract
keptContracts (KeepsPrevious c) = [c]
keptContracts (KeepsAlone _) = []

-- The window kept, as the snapshot states it.
keptWindow : Keeps -> SnapshotWindow
keptWindow (KeepsPrevious c) = WindowAdjacent (contractId c)
keptWindow (KeepsAlone why) = WindowAlone why

||| A snapshot of this generation (its ordinal, its own installation contract), what it keeps beside its own contract,
||| and these objects, each put in order; a repeat (the preceding contract equal to its own included) is refused, never
||| dropped.
export
mkSnapshot : RootName -> SemanticDesc -> AdviceMode -> (ordinal : Nat) -> (own : InstallationContract)
          -> Keeps -> List StoredObject -> Codebook -> SnapshotBuild
mkSnapshot r d m n own keeps os cb =
  if not (windowFits n (keptWindow keeps)) then WindowUnheld n (keptWindow keeps) else
  let cs = sortBy (\a, b => compareDigest (contractId a) (contractId b)) (own :: keptContracts keeps) in
  case orderOf contractBelow cs of
    NotBelowNext c => DuplicateContract (contractId c)
    InOrder cp => case selectCurrent (contractId own) cs of
      Missing => DuplicateContract (contractId own)
      Found ga => case orderOf keyBelow (sortBy (\a, b => compare a.key b.key) os) of
        NotBelowNext o => DuplicateObject o.key
        InOrder op => Built (MkSnapshot r d m (MkFolderGeneration n (contractId own)) cs cp ga (keptWindow keeps) _ op cb)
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

-- Writing -----------------------------------------------------------------------------------------------------------

adviceModeText : AdviceMode -> String
adviceModeText AdviceOff = "off"
adviceModeText AdviceOn = "on"

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| The snapshot as canonical JSON (members in name order, as printJson prints them).
export
snapshotJson : Snapshot -> Json
snapshotJson s =
  JObject [ ("adviceMode", JString (adviceModeText s.adviceMode)), ("catalogue", catalogueJson s.catalogue)
          , ("contracts", JArray (map (JString . digestHex) s.contracts))
          , ("description", JString (digestHex s.description)), ("format", JString "grizzle.snapshot")
          , ("locks", lockPlanJson s.locks), ("objects", JArray (map storedJson s.objects)), ("root", JString (userNameText s.root))
          , ("version", JInt 1) ]
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| An installation contract as the snapshot holds it: its id and its members in login order.
export
contractJson : InstallationContract -> Json
contractJson c =
  JObject [ ("id", JString (digestHex (contractId c)))
          , ("members", JArray (map (\m => JObject [("login", JString (catalogText m.login)), ("member", JString (digestHex m.member))]) (forget c.members))) ]

||| The snapshot's members, one table: the writer states each of them, the reader holds exactly them.
public export
data SnapshotField = FAccepted | FAdviceMode | FCodebook | FDescription | FFormat | FGeneration | FObjects | FRoot | FVersion | FWindow

public export
fieldText : SnapshotField -> String
fieldText FAccepted = "accepted"
fieldText FAdviceMode = "adviceMode"
fieldText FCodebook = "codebook"
fieldText FDescription = "description"
fieldText FFormat = "format"
fieldText FGeneration = "generation"
fieldText FObjects = "objects"
fieldText FRoot = "root"
fieldText FVersion = "version"
fieldText FWindow = "window"

||| Every member, in name order.
public export
snapshotFields : List SnapshotField
snapshotFields = [FAccepted, FAdviceMode, FCodebook, FDescription, FFormat, FGeneration, FObjects, FRoot, FVersion, FWindow]

-- Every member is in the table, once each in name order (a member added to the sum and not the list fails to build).
0 fieldListed : (f : SnapshotField) -> Elem f Grizzle.Ddl.Snapshot.snapshotFields
fieldListed FAccepted = Here
fieldListed FAdviceMode = There Here
fieldListed FCodebook = There (There Here)
fieldListed FDescription = There (There (There Here))
fieldListed FFormat = There (There (There (There Here)))
fieldListed FGeneration = There (There (There (There (There Here))))
fieldListed FObjects = There (There (There (There (There (There Here)))))
fieldListed FRoot = There (There (There (There (There (There (There Here))))))
fieldListed FVersion = There (There (There (There (There (There (There (There Here)))))))
fieldListed FWindow = There (There (There (There (There (There (There (There (There Here))))))))

0 fieldsInNameOrder : map Grizzle.Ddl.Snapshot.fieldText Grizzle.Ddl.Snapshot.snapshotFields
                      = ["accepted", "adviceMode", "codebook", "description", "format", "generation", "objects", "root", "version", "window"]
fieldsInNameOrder = Refl

||| The snapshot's format and version, as written and as read.
public export
snapshotFormat : Json
snapshotFormat = JString "grizzle.snapshot"

public export
snapshotVersion : Integer
snapshotVersion = 5

||| The advice mode's text read back, its inverse by match.
public export
adviceModeOf : String -> Lookup AdviceMode
adviceModeOf "off" = Found AdviceOff
adviceModeOf "on" = Found AdviceOn
adviceModeOf _ = Missing

0 adviceModeRoundTrip : (m : AdviceMode) -> adviceModeOf (adviceModeText m) = Found m
adviceModeRoundTrip AdviceOff = Refl
adviceModeRoundTrip AdviceOn = Refl

||| A window as the snapshot states it: `{"kind":"adjacent","previous":<64 hex>}`, or `{"kind":"alone","why":...}` with
||| why `initial`, `same`, or `breaking` beside `"retires":<ordinal>` (members in name order).
export
windowJson : SnapshotWindow -> Json
windowJson (WindowAdjacent d) = JObject [("kind", JString "adjacent"), ("previous", JString (digestHex d))]
windowJson (WindowAlone AloneInitial) = JObject [("kind", JString "alone"), ("why", JString "initial")]
windowJson (WindowAlone AloneSame) = JObject [("kind", JString "alone"), ("why", JString "same")]
windowJson (WindowAlone (AloneBreaking n)) =
  JObject [("kind", JString "alone"), ("retires", JInt (natToInteger n)), ("why", JString "breaking")]

fieldJson : Snapshot -> SnapshotField -> Json
fieldJson s FAccepted = JArray (map contractJson s.accepted)
fieldJson s FAdviceMode = JString (adviceModeText s.adviceMode)
fieldJson s FCodebook = codebookJson s.codebook
fieldJson s FDescription = encodeDescJson s.description
fieldJson s FFormat = snapshotFormat
fieldJson s FGeneration =
  JObject [("contract", JString (digestHex s.generation.contract)), ("ordinal", JInt (natToInteger s.generation.ordinal))]
fieldJson s FObjects = JArray (map storedJson s.objects)
fieldJson s FRoot = JString (userNameText s.root)
fieldJson s FVersion = JInt snapshotVersion
fieldJson s FWindow = windowJson s.window

||| The snapshot as canonical JSON: every member of the table (in name order, as printJson prints them).
export
snapshotJson : Snapshot -> Json
snapshotJson s = JObject (map (\f => (fieldText f, fieldJson s f)) snapshotFields)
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

-- Reading -----------------------------------------------------------------------------------------------------------

||| A snapshot read back, or the first node that is not one (its path) and why.
public export
data SnapshotRead = SnapshotIs Snapshot | SnapshotUnreadable JsonPath String

readMode : List JsonSegment -> Json -> StoredRead AdviceMode
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
readMode _ (JString "off") = StoredIs AdviceOff
readMode _ (JString "on") = StoredIs AdviceOn
readMode rp _ = refuse rp "\"off\" or \"on\""
=======
readMode = lookupText adviceModeOf "\"off\" or \"on\""
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
readMode = lookupText adviceModeOf "\"off\" or \"on\""
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
readMode = lookupText adviceModeOf "\"off\" or \"on\""
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
readMode = lookupText adviceModeOf "\"off\" or \"on\""
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

readRoot : List JsonSegment -> Json -> StoredRead RootName
readRoot rp v = bind (text rp v) (\t => case userName t of
  IsUserName u => StoredIs u
  NotUserName _ _ => refuse rp "a root name")

-- fromHex reads only lowercase digits, so a digest has one spelling.
readDigest : List JsonSegment -> Json -> StoredRead Digest
readDigest rp v = bind (text rp v) (\t => case fromHex t of
  ReadBytes bs => case digestFromBytes bs of
    DigestOf d => StoredIs d
    NotDigest _ => refuse rp "a SHA-256 digest of 64 lowercase hexadecimal digits"
  _ => refuse rp "a SHA-256 digest of 64 lowercase hexadecimal digits")

readVersion : List JsonSegment -> Json -> StoredRead ()
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
readVersion _ (JInt 1) = StoredIs ()
readVersion rp _ = refuse rp "1"

-- A member read by its owner's reader, which names no inner node: a refusal stands at the member.
readWhole : String -> (Json -> Lookup a) -> List JsonSegment -> Json -> StoredRead a
readWhole what read rp v = case read v of
  Found x => StoredIs x
  Missing => refuse rp what

readFormat : List JsonSegment -> Json -> StoredRead ()
readFormat _ (JString "grizzle.snapshot") = StoredIs ()
readFormat rp _ = refuse rp "\"grizzle.snapshot\""

readContracts : List JsonSegment -> Json -> StoredRead (Subset (List Digest) ContractsIncreasing)
readContracts rp v = bind (elements readDigest rp v) (\cs => case orderOf digestBelow cs of
  InOrder p => StoredIs (Element cs p)
  NotBelowNext _ => refuse rp "contract ids in strictly increasing order")
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
readVersion rp (JInt n) = if n == snapshotVersion then StoredIs () else older rp n
  where
    older : List JsonSegment -> Integer -> StoredRead ()
    older rp _ = refuse rp "5 (an older snapshot states no window, and a version 3 or older no login's CONNECTION LIMIT; no installation holding data holds one: purge and regenerate at the pin that wrote it)"
readVersion rp _ = refuse rp "5"

readOrdinal : List JsonSegment -> Json -> StoredRead Nat
readOrdinal rp (JInt n) = if n >= 0 then StoredIs (integerToNat n) else refuse rp "a generation ordinal, 0 or more"
readOrdinal rp _ = refuse rp "a generation ordinal, 0 or more"

readGeneration : List JsonSegment -> Json -> StoredRead FolderGeneration
readGeneration rp v =
  bind (exactly rp ["contract", "ordinal"] v) (\ms =>
  bind (field rp ms "contract" readDigest) (\c =>
  bind (field rp ms "ordinal" readOrdinal) (\o => StoredIs (MkFolderGeneration o c))))

readMember : List JsonSegment -> Json -> StoredRead Member
readMember rp v =
  bind (exactly rp ["login", "member"] v) (\ms =>
  bind (field rp ms "login" catalog) (\l =>
  bind (field rp ms "member" readDigest) (\m => StoredIs (MkMember l m))))

-- One contract: its members in strictly increasing login order, at least one, and its id exactly their digest.
readContract : List JsonSegment -> Json -> StoredRead InstallationContract
readContract rp v =
  bind (exactly rp ["id", "members"] v) (\ms =>
  bind (field rp ms "members" (elements readMember)) (\members =>
  bind (field rp ms "id" readDigest) (\i => case members of
    [] => refuse (AtKey "members" :: rp) "at least one member"
    (m :: rest) => case orderOf loginBelow (m :: rest) of
      NotBelowNext _ => refuse (AtKey "members" :: rp) "members in strictly increasing login order"
      InOrder p =>
        let c = MkInstallationContract (m ::: rest) p in
        if contractId c == i then StoredIs c else refuse (AtKey "id" :: rp) "the framed SHA-256 of its members")))

-- The description's own reader (Desc.Decode.decodeDescription) names its failing node below the member.
readDesc : List JsonSegment -> Json -> StoredRead SemanticDesc
readDesc rp v = case decodeDescription v of
  Right d => StoredIs d
  Left (p, what) => refuse (reverse p ++ rp) what

-- The codebook's own reader (Check.Codebook.readCodebook) names its failing node below the member.
readBook : List JsonSegment -> Json -> StoredRead Codebook
readBook rp v = case readCodebook v of
  Right cb => StoredIs cb
  Left (MkCodebookUnreadable p what) => refuse (reverse p ++ rp) what

readFormat : List JsonSegment -> Json -> StoredRead ()
readFormat rp v = case (v, snapshotFormat) of
  (JString given, JString format) => if given == format then StoredIs () else refuse rp "\"grizzle.snapshot\""
  _ => refuse rp "\"grizzle.snapshot\""

readContracts : List JsonSegment -> Json -> StoredRead (Subset (List InstallationContract) ContractsIncreasing)
readContracts rp v = bind (elements readContract rp v) (\cs => case orderOf contractBelow cs of
  InOrder p => StoredIs (Element cs p)
  NotBelowNext _ => refuse rp "contracts in strictly increasing id order")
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

readObjects : List JsonSegment -> Json -> StoredRead (Subset (List StoredObject) KeysIncreasing)
readObjects rp v = bind (elements (\p, j => readStored (reverse p) j) rp v) (\os => case orderOf keyBelow os of
  InOrder p => StoredIs (Element os p)
  NotBelowNext _ => refuse rp "objects in strictly increasing key order")

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| Reads a committed snapshot strictly: exactly its members, its format and version, contract ids and objects in
||| strictly increasing order.
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- The window's own reader: exactly one of its arms, members in name order.
readWindow : List JsonSegment -> Json -> StoredRead SnapshotWindow
readWindow rp (JObject [("kind", JString "adjacent"), ("previous", p)]) =
  bind (readDigest (AtKey "previous" :: rp) p) (\d => StoredIs (WindowAdjacent d))
readWindow _ (JObject [("kind", JString "alone"), ("why", JString "initial")]) = StoredIs (WindowAlone AloneInitial)
readWindow _ (JObject [("kind", JString "alone"), ("why", JString "same")]) = StoredIs (WindowAlone AloneSame)
readWindow rp (JObject [("kind", JString "alone"), ("retires", r), ("why", JString "breaking")]) =
  bind (readOrdinal (AtKey "retires" :: rp) r) (\n => StoredIs (WindowAlone (AloneBreaking n)))
readWindow rp _ =
  refuse rp "a window: {kind: adjacent, previous}, or {kind: alone, why: initial or same}, or {kind: alone, retires, why: breaking}"

-- The window holds at the generation's ordinal and the accepted contracts are exactly the window's: the generation's
-- own alone, or its own and the previous one.
windowAccepted : FolderGeneration -> SnapshotWindow -> List InstallationContract -> StoredRead ()
windowAccepted g w cs =
  if not (windowFits g.ordinal w)
    then refuse [AtKey "window"] "a window its generation's ordinal holds: alone initial at 0, adjacent or alone same after it, alone breaking right after the generation it retires"
    else case w of
      WindowAdjacent d =>
        if length cs == 2 && d /= g.contract && any (\c => contractId c == d) cs then StoredIs ()
          else refuse [AtKey "accepted"] "exactly the generation's contract and the window's previous one"
      WindowAlone _ =>
        if length cs == 1 then StoredIs () else refuse [AtKey "accepted"] "exactly the generation's contract: the window is alone"

-- The generation's contract among the accepted ones, or the refusal at `generation`.
generationAccepted : (g : FolderGeneration) -> (cs : List InstallationContract) -> StoredRead (Selected g.contract cs)
generationAccepted g cs = case selectCurrent g.contract cs of
  Found active => StoredIs active
  Missing => refuse [AtKey "generation"] "a generation whose contract the snapshot accepts"

-- The members of the snapshot's object, whatever they are: its format and version are read before its shape, so a
-- snapshot of another version, which holds other members, is refused for its version.
objectOf : Json -> StoredRead Members
objectOf (JObject ms) = StoredIs ms
objectOf _ = refuse [] "an object"

||| Reads a committed snapshot strictly: its format and version first, then exactly its members, contract ids and
||| objects in strictly increasing order.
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
export
readSnapshot : Json -> SnapshotRead
readSnapshot v =
  let rp = the (List JsonSegment) [] in
  let read =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
        bind (exactly rp ["adviceMode", "catalogue", "contracts", "description", "format", "locks", "objects", "root", "version"] v) (\ms =>
        bind (field rp ms "format" readFormat) (\_ =>
        bind (field rp ms "version" readVersion) (\_ =>
        bind (field rp ms "adviceMode" readMode) (\m =>
        bind (field rp ms "contracts" readContracts) (\(Element cs cp) =>
        bind (field rp ms "description" readDigest) (\d =>
        bind (field rp ms "objects" readObjects) (\(Element os op) =>
        bind (field rp ms "catalogue" (readWhole "a program catalogue" catalogueFromJson)) (\cat =>
        bind (field rp ms "locks" (readWhole "a lock plan" lockPlanFromJson)) (\lp =>
        bind (field rp ms "root" readRoot) (\r => StoredIs (MkSnapshot r d m cs cp os op cat lp))))))))))) in
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        bind (objectOf v) (\given =>
        bind (field rp given (fieldText FFormat) readFormat) (\_ =>
        bind (field rp given (fieldText FVersion) readVersion) (\_ =>
        bind (exactly rp (map fieldText snapshotFields) v) (\ms =>
        bind (field rp ms (fieldText FAdviceMode) readMode) (\m =>
        bind (field rp ms (fieldText FAccepted) readContracts) (\(Element cs cp) =>
        bind (field rp ms (fieldText FGeneration) readGeneration) (\g =>
        bind (generationAccepted g cs) (\ga =>
        bind (field rp ms (fieldText FWindow) readWindow) (\w =>
        bind (windowAccepted g w cs) (\_ =>
        bind (field rp ms (fieldText FDescription) readDesc) (\d =>
        bind (field rp ms (fieldText FObjects) readObjects) (\(Element os op) =>
        bind (field rp ms (fieldText FCodebook) readBook) (\cb =>
        bind (field rp ms (fieldText FRoot) readRoot) (\r => StoredIs (MkSnapshot r d m g cs cp ga w os op cb))))))))))))))) in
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
  case read of
    StoredIs s => SnapshotIs s
    StoredUnreadable p msg => SnapshotUnreadable p msg
