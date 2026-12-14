module Grizzle.Ddl.Snapshot

-- The committed snapshot, `migrations/<root>/snapshot.json`: what an installation holds after its last migration.
-- It holds the installation's root, the digest of the schema description it was compiled from, the plan-advice
-- mode its plans were made under, its generation (the folder's ordinal and its installation contract), the installation
-- contracts it accepts (each its logins' members, its id their framed digest), and every installed object in its
-- stored form (Ddl.Codec), in key order, with the program catalogue and the lock plan it was installed under (so a
-- new generation's locks are checked against the generation still serving), and its codebook (every enumeration's codes,
-- the history the next version's codes carry: Check.Codebook). It is canonical JSON: written by snapshotJson, read back strictly by
-- readSnapshot, which refuses any member it does not hold, any order but key order, and any repeated key, so one
-- snapshot has one text.

import Data.DPair
import Data.List
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Json
import Grizzle.Encoding.Sha256
import Grizzle.Encoding.Text
import Grizzle.Name
import Grizzle.Ddl.Key
import Grizzle.Ddl.Codec
import Grizzle.Ddl.CodecRead
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.Robust
import Grizzle.Analysis.LockPlanJson
import Grizzle.Base.Bytes
import Grizzle.Scalar.Registry
import public Grizzle.Desc.History
import Grizzle.Check.Codebook
import Data.List1

%default total

||| The plan-advice mode an installation's plans were made under: pg_plan_advice off (plans as PostgreSQL makes
||| them, the verifier checking each) or on (each statement's advice set).
public export
data AdviceMode = AdviceOff | AdviceOn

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

||| One member of an installation contract: a login (its role's name) and the login's own contract id, the digest of
||| the database interface and constraint set its binding relies on (Program.Login.contractId).
public export
record Member where
  constructor MkMember
  login  : String
  member : Digest

||| Members by their logins' UTF-8 bytes, the order PostgreSQL's C collation and the id's framing both use.
public export
loginBelow : Member -> Member -> Bool
loginBelow a b = compareBytes (bytesFromUtf8 a.login) (bytesFromUtf8 b.login) == LT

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
contractId c = framedSha256 (concatMap (\m => [bytesFromUtf8 m.login, digestBytes m.member]) (forget c.members))

export
contractMembers : InstallationContract -> List1 Member
contractMembers = members

||| The installation contract of one login's member.
export
singleContract : Member -> InstallationContract
singleContract m = MkInstallationContract (m ::: []) Refl

||| An installation contract of these members, put in login order, or the login given twice (never one dropped).
public export
data ContractBuild = ContractIs InstallationContract | RepeatedLogin String

export
mkContract : List1 Member -> ContractBuild
mkContract ms =
  case sortBy (\a, b => compareBytes (bytesFromUtf8 a.login) (bytesFromUtf8 b.login)) (forget ms) of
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

-- Whether the generation's contract is among the accepted ones.
holdsContract : Digest -> List InstallationContract -> Bool
holdsContract d cs = any (\c => contractId c == d) cs

||| Objects in strictly increasing key order.
public export
KeysIncreasing : List StoredObject -> Type
KeysIncreasing os = increasing keyBelow os = True

||| A snapshot. Its accepted contracts' ids and its objects' keys are strictly increasing, by proof, and its generation's
||| contract is one it accepts, so one snapshot has one text.
export
record Snapshot where
  constructor MkSnapshot
  root : RootName
  description : Digest
  adviceMode : AdviceMode
  generation : FolderGeneration
  accepted : List InstallationContract
  0 acceptedOrdered : ContractsIncreasing accepted
  0 generationAccepted : holdsContract generation.contract accepted = True
  objects : List StoredObject
  0 objectsOrdered : KeysIncreasing objects
  catalogue : Catalogue
  locks : LockPlan
  codebook : Codebook

||| The installed generation's program catalogue.
export
snapshotCatalogue : Snapshot -> Catalogue
snapshotCatalogue = catalogue

||| The installed generation's lock plan.
export
snapshotLocks : Snapshot -> LockPlan
snapshotLocks = locks

||| The installed generation's codebook: the codes every stored enumeration value holds.
export
snapshotCodebook : Snapshot -> Codebook
snapshotCodebook = codebook

export
snapshotRoot : Snapshot -> RootName
snapshotRoot = root

||| The SHA-256 digest of the schema description the installation was compiled from.
export
snapshotDescription : Snapshot -> Digest
snapshotDescription = description

export
snapshotAdviceMode : Snapshot -> AdviceMode
snapshotAdviceMode = adviceMode

||| The generation the snapshot's folder installs.
export
snapshotGeneration : Snapshot -> FolderGeneration
snapshotGeneration = generation

||| The installation contracts the installation accepts after the folder, in increasing id order: its generation's own and
||| the rollback-eligible ones it keeps.
export
snapshotAccepted : Snapshot -> List InstallationContract
snapshotAccepted = accepted

||| Every installed object, in increasing key order.
export
snapshotObjects : Snapshot -> List StoredObject
snapshotObjects = objects

-- Building ----------------------------------------------------------------------------------------------------------

||| A snapshot, or the contract id or object key given twice.
public export
data SnapshotBuild = Built Snapshot | DuplicateContract Digest | DuplicateObject ObjKey

-- The generation's contract is accepted: it is one of `own :: retained`, which the accepted list is a permutation of.
ownAccepted : (own : InstallationContract) -> (cs : List InstallationContract) -> Lookup (holdsContract (contractId own) cs = True)
ownAccepted own cs with (holdsContract (contractId own) cs) proof held
  _ | True = Found Refl
  _ | False = Missing

||| A snapshot of this generation (its ordinal, its own installation contract), the contracts it retains besides its own,
||| and these objects, each put in order; a repeat (the generation's own contract among the retained ones included) is
||| refused, never dropped.
export
mkSnapshot : RootName -> Digest -> AdviceMode -> (ordinal : Nat) -> (own : InstallationContract)
          -> (retained : List InstallationContract) -> List StoredObject -> Catalogue -> LockPlan -> Codebook -> SnapshotBuild
mkSnapshot r d m n own retained os cat lp cb =
  let cs = sortBy (\a, b => compareDigest (contractId a) (contractId b)) (own :: retained) in
  case orderOf contractBelow cs of
    NotBelowNext c => DuplicateContract (contractId c)
    InOrder cp => case ownAccepted own cs of
      Missing => DuplicateContract (contractId own)
      Found ga => case orderOf keyBelow (sortBy (\a, b => compare a.key b.key) os) of
        NotBelowNext o => DuplicateObject o.key
        InOrder op => Built (MkSnapshot r d m (MkFolderGeneration n (contractId own)) cs cp ga _ op cat lp cb)

-- Writing -----------------------------------------------------------------------------------------------------------

adviceModeText : AdviceMode -> String
adviceModeText AdviceOff = "off"
adviceModeText AdviceOn = "on"

||| An installation contract as the snapshot holds it: its id and its members in login order.
export
contractJson : InstallationContract -> Json
contractJson c =
  JObject [ ("id", JString (digestHex (contractId c)))
          , ("members", JArray (map (\m => JObject [("login", JString m.login), ("member", JString (digestHex m.member))]) (forget c.members))) ]

||| The snapshot as canonical JSON (members in name order, as printJson prints them).
export
snapshotJson : Snapshot -> Json
snapshotJson s =
  JObject [ ("accepted", JArray (map contractJson s.accepted)), ("adviceMode", JString (adviceModeText s.adviceMode))
          , ("catalogue", catalogueJson s.catalogue), ("codebook", codebookJson s.codebook)
          , ("description", JString (digestHex s.description)), ("format", JString "grizzle.snapshot")
          , ("generation", JObject [("contract", JString (digestHex s.generation.contract)), ("ordinal", JInt (natToInteger s.generation.ordinal))])
          , ("locks", lockPlanJson s.locks), ("objects", JArray (map storedJson s.objects)), ("root", JString (userNameText s.root))
          , ("version", JInt 3) ]

-- Reading -----------------------------------------------------------------------------------------------------------

||| A snapshot read back, or the first node that is not one (its path) and why.
public export
data SnapshotRead = SnapshotIs Snapshot | SnapshotUnreadable JsonPath String

readMode : List JsonSegment -> Json -> StoredRead AdviceMode
readMode _ (JString "off") = StoredIs AdviceOff
readMode _ (JString "on") = StoredIs AdviceOn
readMode rp _ = refuse rp "\"off\" or \"on\""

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
readVersion _ (JInt 3) = StoredIs ()
readVersion rp (JInt 2) = refuse rp "3 (a version 2 snapshot holds no codebook; no installation holding data holds one: uninstall it at its pin and regenerate)"
readVersion rp (JInt 1) = refuse rp "3 (a version 1 snapshot holds no generation, no contract members and no codebook; no next installation holds one: uninstall it at its pin and regenerate)"
readVersion rp _ = refuse rp "3"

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
  bind (field rp ms "login" text) (\l =>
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

-- A member read by its owner's reader, which names no inner node: a refusal stands at the member.
readWhole : String -> (Json -> Lookup a) -> List JsonSegment -> Json -> StoredRead a
readWhole what read rp v = case read v of
  Found x => StoredIs x
  Missing => refuse rp what

-- The codebook's own reader (Check.Codebook.readCodebook) names its failing node below the member.
readBook : List JsonSegment -> Json -> StoredRead Codebook
readBook rp v = case readCodebook v of
  Right cb => StoredIs cb
  Left (MkCodebookUnreadable p what) => refuse (reverse p ++ rp) what

readFormat : List JsonSegment -> Json -> StoredRead ()
readFormat _ (JString "grizzle.snapshot") = StoredIs ()
readFormat rp _ = refuse rp "\"grizzle.snapshot\""

readContracts : List JsonSegment -> Json -> StoredRead (Subset (List InstallationContract) ContractsIncreasing)
readContracts rp v = bind (elements readContract rp v) (\cs => case orderOf contractBelow cs of
  InOrder p => StoredIs (Element cs p)
  NotBelowNext _ => refuse rp "contracts in strictly increasing id order")

readObjects : List JsonSegment -> Json -> StoredRead (Subset (List StoredObject) KeysIncreasing)
readObjects rp v = bind (elements (\p, j => readStored (reverse p) j) rp v) (\os => case orderOf keyBelow os of
  InOrder p => StoredIs (Element os p)
  NotBelowNext _ => refuse rp "objects in strictly increasing key order")

-- The generation's contract among the accepted ones, or the refusal at `generation`.
generationAccepted : (g : FolderGeneration) -> (cs : List InstallationContract) -> StoredRead (holdsContract g.contract cs = True)
generationAccepted g cs with (holdsContract g.contract cs) proof held
  _ | True = StoredIs Refl
  _ | False = refuse [AtKey "generation"] "a generation whose contract the snapshot accepts"

-- The members of the snapshot's object, whatever they are: its format and version are read before its shape, so a
-- snapshot of another version, which holds other members, is refused for its version.
objectOf : Json -> StoredRead (List (String, Json))
objectOf (JObject ms) = StoredIs ms
objectOf _ = refuse [] "an object"

||| Reads a committed snapshot strictly: its format and version first, then exactly its members, contract ids and
||| objects in strictly increasing order.
export
readSnapshot : Json -> SnapshotRead
readSnapshot v =
  let rp = the (List JsonSegment) [] in
  let read =
        bind (objectOf v) (\given =>
        bind (field rp given "format" readFormat) (\_ =>
        bind (field rp given "version" readVersion) (\_ =>
        bind (exactly rp ["accepted", "adviceMode", "catalogue", "codebook", "description", "format", "generation", "locks", "objects", "root", "version"] v) (\ms =>
        bind (field rp ms "adviceMode" readMode) (\m =>
        bind (field rp ms "accepted" readContracts) (\(Element cs cp) =>
        bind (field rp ms "generation" readGeneration) (\g =>
        bind (generationAccepted g cs) (\ga =>
        bind (field rp ms "description" readDigest) (\d =>
        bind (field rp ms "objects" readObjects) (\(Element os op) =>
        bind (field rp ms "catalogue" (readWhole "a program catalogue" catalogueFromJson)) (\cat =>
        bind (field rp ms "locks" (readWhole "a lock plan" lockPlanFromJson)) (\lp =>
        bind (field rp ms "codebook" readBook) (\cb =>
        bind (field rp ms "root" readRoot) (\r => StoredIs (MkSnapshot r d m g cs cp ga os op cat lp cb))))))))))))))) in
  case read of
    StoredIs s => SnapshotIs s
    StoredUnreadable p msg => SnapshotUnreadable p msg
