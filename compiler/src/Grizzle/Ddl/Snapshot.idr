module Grizzle.Ddl.Snapshot

-- The committed snapshot, `migrations/<root>/<folder>/snapshot.json`, describes the installation after that folder.
-- It holds the installation's root, the schema description it was compiled from (its canonical value, so a new
-- generation re-checks the one still serving from it; its digest is derived), the plan-advice
-- mode its plans were made under, its generation (the folder's ordinal and its installation contract), the installation
-- contracts it accepts (each its logins' members, its id their framed digest), and every installed object in its
-- stored form (Ddl.Codec), in key order, and its codebook (every enumeration's codes,
-- the history the next version's codes carry: Check.Codebook). It is canonical JSON: written by snapshotJson, read back strictly by
-- readSnapshot, which refuses any member it does not hold, any order but key order, and any repeated key, so one
-- snapshot has one text.

import Data.DPair
import Data.List
import Data.List.Elem
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Json
import Grizzle.Encoding.Sha256
import Grizzle.Encoding.Text
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Scalar.Sql
import Grizzle.Ddl.Key
import Grizzle.Ddl.Codec
import Grizzle.Ddl.CodecRead
import Grizzle.Desc.Ast
import Grizzle.Desc.Encode
import Grizzle.Desc.Decode
import Grizzle.Base.Bytes
import Grizzle.Scalar.Registry
import public Grizzle.Desc.History
import public Grizzle.Ddl.Function
import Grizzle.Check.Codebook
import Grizzle.Analysis.Index
import Grizzle.Analysis.Robust
import Data.List1
import Data.String

%default total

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
||| generation's contract (adjacent: its bindings still serve while this generation is installed), multiple retained
||| predecessors from an open window (retained: at least two in strictly increasing digest order), a breaking retirement
||| of generation `n` that keeps unaffected lock-compatible earlier contracts (at least one in strictly increasing digest
||| order), or none.
public export
data SnapshotWindow
  = WindowAdjacent Digest
  | WindowRetained (List Digest)
  | WindowBreakingRetained Nat (List Digest)
  | WindowAlone AloneReason

||| What a snapshot is built to keep beside its own contract: the preceding generation's contract, multiple retained
||| predecessors, a breaking retirement of generation `n` keeping at least one earlier contract (an empty surviving set
||| is unrepresentable here and must use `KeepsAlone (AloneBreaking n)`), or none and why.
public export
data Keeps
  = KeepsPrevious InstallationContract
  | KeepsRetained (List InstallationContract)
  | KeepsBreakingRetained Nat (List1 InstallationContract)
  | KeepsAlone AloneReason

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
  ||| The generation as its deployed write functions take their locks (Analysis.Robust.RecordedGeneration): what the
  ||| next generation is checked beside while this one is retained, never re-planned.
  recorded : RecordedGeneration
  codebook : Codebook

||| The installed generation's codebook: the codes every stored enumeration value holds.
export
snapshotCodebook : Snapshot -> Codebook
snapshotCodebook = codebook

export
snapshotRoot : Snapshot -> RootName
snapshotRoot = root

||| The schema description the installation was compiled from.
export
snapshotDesc : Snapshot -> SemanticDesc
snapshotDesc = description

||| The SHA-256 digest of the schema description the installation was compiled from (Desc.Encode.descDigest).
export
snapshotDescription : Snapshot -> Digest
snapshotDescription s = descDigest s.description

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

||| The window the snapshot's folder decided: what it accepts beside its own contract.
export
snapshotWindow : Snapshot -> SnapshotWindow
snapshotWindow = window

||| The generation as its deployed write functions take their locks.
export
snapshotRecorded : Snapshot -> RecordedGeneration
snapshotRecorded = recorded

||| Every installed object, in increasing key order.
export
snapshotObjects : Snapshot -> List StoredObject
snapshotObjects = objects

-- Building ----------------------------------------------------------------------------------------------------------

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
             [own] Refl (Serving own Here eq) (WindowAlone AloneSame) s.objects s.objectsOrdered s.recorded s.codebook

||| Whether a generation of this ordinal can hold this window: the first generation (0) alone as initial, every later
||| one adjacent, retained (at least two digests in strictly increasing order) or alone as same, and a breaking one
||| exactly the generation after the one it retires.
public export
windowFits : Nat -> SnapshotWindow -> Bool
windowFits n (WindowAlone AloneInitial) = n == 0
windowFits n (WindowAlone AloneSame) = n /= 0
windowFits n (WindowAlone (AloneBreaking k)) = n == S k
windowFits n (WindowAdjacent _) = n /= 0
windowFits n (WindowRetained ds) = n /= 0 && length ds >= 2 && increasing digestBelow ds
windowFits n (WindowBreakingRetained k ds) = n == S k && not (null ds) && increasing digestBelow ds

-- The contracts kept beside the generation's own.
keptContracts : Keeps -> List InstallationContract
keptContracts (KeepsPrevious c) = [c]
keptContracts (KeepsRetained cs) = cs
keptContracts (KeepsBreakingRetained _ cs) = forget cs
keptContracts (KeepsAlone _) = []

-- The window kept, as the snapshot states it.
keptWindow : Keeps -> SnapshotWindow
keptWindow (KeepsPrevious c) = WindowAdjacent (contractId c)
keptWindow (KeepsRetained cs) = WindowRetained (sortBy compareDigest (map contractId cs))
keptWindow (KeepsBreakingRetained n cs) = WindowBreakingRetained n (sortBy compareDigest (map contractId (forget cs)))
keptWindow (KeepsAlone why) = WindowAlone why

||| A snapshot of this generation (its ordinal, its own installation contract), what it keeps beside its own contract,
||| and these objects, each put in order; a repeat (the preceding contract equal to its own included) is refused, never
||| dropped.
isSortedByKey : List StoredObject -> Bool
isSortedByKey (a :: rest@(b :: _)) = case compare a.key b.key of
  GT => False
  _ => isSortedByKey rest
isSortedByKey _ = True

export
mkSnapshot : RootName -> SemanticDesc -> AdviceMode -> (ordinal : Nat) -> (own : InstallationContract)
          -> Keeps -> List StoredObject -> RecordedGeneration -> Codebook -> SnapshotBuild
mkSnapshot r d m n own keeps os rg cb =
  if not (windowFits n (keptWindow keeps)) then WindowUnheld n (keptWindow keeps) else
  let cs = sortBy (\a, b => compareDigest (contractId a) (contractId b)) (own :: keptContracts keeps) in
  case orderOf contractBelow cs of
    NotBelowNext c => DuplicateContract (contractId c)
    InOrder cp => case selectCurrent (contractId own) cs of
      Missing => DuplicateContract (contractId own)
      Found ga => case orderOf keyBelow (if isSortedByKey os then os else sortBy (\a, b => compare a.key b.key) os) of
        NotBelowNext o => DuplicateObject o.key
        InOrder op => Built (MkSnapshot r d m (MkFolderGeneration n (contractId own)) cs cp ga (keptWindow keeps) _ op rg cb)

-- Writing -----------------------------------------------------------------------------------------------------------

||| An installation contract as the snapshot holds it: its id and its members in login order.
export
contractJson : InstallationContract -> Json
contractJson c =
  JObject [ ("id", JString (digestHex (contractId c)))
          , ("members", JArray (map (\m => JObject [("login", JString (catalogText m.login)), ("member", JString (digestHex m.member))]) (forget c.members))) ]

||| The snapshot's members, one table: the writer states each of them, the reader holds exactly them.
public export
data SnapshotField = FAccepted | FAdviceMode | FCodebook | FDescription | FFormat | FGeneration | FObjects | FRecorded | FRoot | FVersion | FWindow

public export
fieldText : SnapshotField -> String
fieldText FAccepted = "accepted"
fieldText FAdviceMode = "adviceMode"
fieldText FCodebook = "codebook"
fieldText FDescription = "description"
fieldText FFormat = "format"
fieldText FGeneration = "generation"
fieldText FObjects = "objects"
fieldText FRecorded = "recorded"
fieldText FRoot = "root"
fieldText FVersion = "version"
fieldText FWindow = "window"

||| Every member, in name order.
public export
snapshotFields : List SnapshotField
snapshotFields = [FAccepted, FAdviceMode, FCodebook, FDescription, FFormat, FGeneration, FObjects, FRecorded, FRoot, FVersion, FWindow]

-- Every member is in the table, once each in name order (a member added to the sum and not the list fails to build).
0 fieldListed : (f : SnapshotField) -> Elem f Grizzle.Ddl.Snapshot.snapshotFields
fieldListed FAccepted = Here
fieldListed FAdviceMode = There Here
fieldListed FCodebook = There (There Here)
fieldListed FDescription = There (There (There Here))
fieldListed FFormat = There (There (There (There Here)))
fieldListed FGeneration = There (There (There (There (There Here))))
fieldListed FObjects = There (There (There (There (There (There Here)))))
fieldListed FRecorded = There (There (There (There (There (There (There Here))))))
fieldListed FRoot = There (There (There (There (There (There (There (There Here)))))))
fieldListed FVersion = There (There (There (There (There (There (There (There (There Here))))))))
fieldListed FWindow = There (There (There (There (There (There (There (There (There (There Here)))))))))

0 fieldsInNameOrder : map Grizzle.Ddl.Snapshot.fieldText Grizzle.Ddl.Snapshot.snapshotFields
                      = ["accepted", "adviceMode", "codebook", "description", "format", "generation", "objects", "recorded", "root", "version", "window"]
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

||| A window as the snapshot states it: `{"kind":"adjacent","previous":<64 hex>}`,
||| `{"kind":"retained","previous":[<64 hex>, ...]}`,
||| `{"kind":"breaking","previous":[<64 hex>, ...],"retires":<ordinal>}`, or `{"kind":"alone","why":...}` with why
||| `initial`, `same`, or `breaking` beside `"retires":<ordinal>` (members in name order).
export
windowJson : SnapshotWindow -> Json
windowJson (WindowAdjacent d) = JObject [("kind", JString "adjacent"), ("previous", JString (digestHex d))]
windowJson (WindowRetained ds) = JObject [("kind", JString "retained"), ("previous", JArray (map (JString . digestHex) ds))]
windowJson (WindowBreakingRetained n ds) =
  JObject [("kind", JString "breaking"), ("previous", JArray (map (JString . digestHex) ds)), ("retires", JInt (natToInteger n))]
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
fieldJson s FRecorded = recordedGenerationJson s.recorded
fieldJson s FRoot = JString (identNameText s.root)
fieldJson s FVersion = JInt snapshotVersion
fieldJson s FWindow = windowJson s.window

||| The snapshot as canonical JSON: every member of the table (in name order, as printJson prints them).
export
snapshotJson : Snapshot -> Json
snapshotJson s = JObject (map (\f => (fieldText f, fieldJson s f)) snapshotFields)

||| Whether two snapshots represent the exact same canonical snapshot, comparing `aObjs` against `b.objects` (used when
||| projecting a committed v1 internals object set to v2 across the v1 -> v2 format boundary).
export
sameSnapshotWithObjects : List StoredObject -> Snapshot -> Snapshot -> Bool
sameSnapshotWithObjects aObjs a b =
  a.root == b.root
    && adviceModeText a.adviceMode == adviceModeText b.adviceMode
    && a.generation.ordinal == b.generation.ordinal
    && a.generation.contract == b.generation.contract
    && windowJson a.window == windowJson b.window
    && a.codebook == b.codebook
    && sameAccepted a.accepted b.accepted
    && aObjs == b.objects
    && recordedGenerationJson a.recorded == recordedGenerationJson b.recorded
    && encodeDescJson a.description == encodeDescJson b.description
  where
    sameMember : Member -> Member -> Bool
    sameMember x y = x.login == y.login && x.member == y.member
    sameMembers : List Member -> List Member -> Bool
    sameMembers [] [] = True
    sameMembers (x :: xs) (y :: ys) = sameMember x y && sameMembers xs ys
    sameMembers _ _ = False
    sameAccepted : List InstallationContract -> List InstallationContract -> Bool
    sameAccepted [] [] = True
    sameAccepted (x :: xs) (y :: ys) = sameMembers (forget x.members) (forget y.members) && sameAccepted xs ys
    sameAccepted _ _ = False

||| Whether two snapshots represent the exact same canonical snapshot, compared field-by-field without serializing
||| their objects or descriptions to text.
export
sameSnapshot : Snapshot -> Snapshot -> Bool
sameSnapshot a b = sameSnapshotWithObjects a.objects a b

-- Reading -----------------------------------------------------------------------------------------------------------

||| A snapshot read back, or the first node that is not one (its path) and why.
public export
data SnapshotRead = SnapshotIs Snapshot | SnapshotUnreadable JsonPath String

readMode : List JsonSegment -> Json -> StoredRead AdviceMode
readMode = lookupText adviceModeOf "\"off\" or \"on\""

readRoot : List JsonSegment -> Json -> StoredRead RootName
readRoot rp v = bind (text rp v) (\t => case identName t of
  IsIdentName u => StoredIs u
  NotIdentName _ => refuse rp "a root name")

-- fromHex reads only lowercase digits, so a digest has one spelling.
readDigest : List JsonSegment -> Json -> StoredRead Digest
readDigest rp v = bind (text rp v) (\t => case fromHex t of
  ReadBytes bs => case digestFromBytes bs of
    DigestOf d => StoredIs d
    NotDigest _ => refuse rp "a SHA-256 digest of 64 lowercase hexadecimal digits"
  _ => refuse rp "a SHA-256 digest of 64 lowercase hexadecimal digits")

readVersion : List JsonSegment -> Json -> StoredRead ()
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

-- Legacy v5 snapshots recorded `psqlLogins` entries with `["connections", "name", "principals"]` before
-- `statementTimeoutMillis` became a required member. Carry those committed on-disk snapshots forward by supplying this
-- legacy carry-forward `statementTimeoutMillis` in canonical member order before strict decoding (live compile requests
-- bypass readDesc; live `g.psqlLogin` requires an explicit `statementTimeoutMillis`).
--
-- @limitKind provisional
-- @owner Grizzle.Ddl.Snapshot (v5 snapshot psqlLogin carry-forward)
-- @unit milliseconds
-- @scope one committed pre-v6 snapshot's psqlLogin entry read from disk by readSnapshot
-- @guards backward compatibility for committed version 5 snapshots predating explicit `statementTimeoutMillis`
-- @measure remove only when no committed installation holds a pre-v6 snapshot lacking `statementTimeoutMillis`
-- @origin SWAT MCP-READER v5 snapshot carry-forward (2026-12-17, matching packages/cli/src/snapshot.ts)
-- @recorded 2026-12-17
legacyPsqlStatementTimeoutMillis : Nat
legacyPsqlStatementTimeoutMillis = 30000

normalizeLegacyPsqlLogin : Json -> Json
normalizeLegacyPsqlLogin (JObject [("connections", c), ("name", n), ("principals", ps)]) =
  JObject [("connections", c), ("name", n), ("principals", ps), ("statementTimeoutMillis", JInt (natToInteger legacyPsqlStatementTimeoutMillis))]
normalizeLegacyPsqlLogin v = v

normalizeLegacyExpected : Json -> Json
normalizeLegacyExpected (JObject [("arm", a), ("constraint", c)]) =
  JObject [("arm", a), ("constraint", c), ("status", JString "200")]
normalizeLegacyExpected v = v

normalizeLegacyUpdateProgram : Json -> Json
normalizeLegacyUpdateProgram (JObject ms) = JObject (map patch ms)
  where
    patch : JsonMember -> JsonMember
    patch ("expected", JArray xs) = ("expected", JArray (map normalizeLegacyExpected xs))
    patch kv = kv
normalizeLegacyUpdateProgram v = v

defaultLegacyCache : Json -> Json
defaultLegacyCache (JString "GET") = JObject [("kind", JString "noCache")]
defaultLegacyCache _ = JObject [("kind", JString "noStore")]

normalizeLegacyRoute : Json -> Json
normalizeLegacyRoute (JObject [("method", m), ("path", pa), ("program", pr)]) =
  JObject [ ("cache", defaultLegacyCache m), ("ifMatch", JObject [("kind", JString "none")])
          , ("method", m), ("path", pa), ("program", pr), ("query", JArray []), ("status", JString "200") ]
normalizeLegacyRoute (JObject [("method", m), ("path", pa), ("program", pr), ("query", q), ("status", s)]) =
  JObject [ ("cache", defaultLegacyCache m), ("ifMatch", JObject [("kind", JString "none")])
          , ("method", m), ("path", pa), ("program", pr), ("query", q), ("status", s) ]
normalizeLegacyRoute v = v

normalizeLegacyEndpoint : Json -> Json
normalizeLegacyEndpoint (JObject ms) = JObject (map patch ms)
  where
    patch : JsonMember -> JsonMember
    patch ("routes", JArray rs) = ("routes", JArray (map normalizeLegacyRoute rs))
    patch kv = kv
normalizeLegacyEndpoint v = v

normalizeLegacySchema : Json -> Json
normalizeLegacySchema (JObject ms) = JObject (map patch ms)
  where
    patch : JsonMember -> JsonMember
    patch ("psqlLogins", JArray xs) = ("psqlLogins", JArray (map normalizeLegacyPsqlLogin xs))
    patch ("updatePrograms", JArray xs) = ("updatePrograms", JArray (map normalizeLegacyUpdateProgram xs))
    patch ("endpoints", JArray xs) = ("endpoints", JArray (map normalizeLegacyEndpoint xs))
    patch kv = kv
normalizeLegacySchema v = v

normalizeLegacyDesc : Json -> Json
normalizeLegacyDesc (JObject ms) = JObject (map patch ms)
  where
    patch : JsonMember -> JsonMember
    patch ("schemas", JArray xs) = ("schemas", JArray (map normalizeLegacySchema xs))
    patch kv = kv
normalizeLegacyDesc v = v

-- The description's own reader (Desc.Decode.decodeDescription) names its failing node below the member.
readDesc : List JsonSegment -> Json -> StoredRead SemanticDesc
readDesc rp v = case decodeDescription (normalizeLegacyDesc v) of
  Right d => StoredIs d
  Left (p, what) => refuse (reverse p ++ rp) what

-- The recorded generation's own reader (Analysis.Robust): a plan that is not its catalogue's is refused at the member.
readRecorded : List JsonSegment -> Json -> StoredRead RecordedGeneration
readRecorded rp v = case recordedGenerationFromJson v of
  Right g => StoredIs g
  Left NotRecorded => refuse rp "a recorded generation: its catalogue, holdings and lock points"
  Left (ProgramTwice p) => refuse rp ("a recorded generation stating program " ++ show p ++ " once")
  Left (NotItsPlan f) => refuse rp ("a recorded generation whose plan is its catalogue's: " ++ planFaultText f)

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

readObjects : List JsonSegment -> Json -> StoredRead (Subset (List StoredObject) KeysIncreasing)
readObjects rp v = bind (elements readStoredRev rp v) (\os => case orderOf keyBelow os of
  InOrder p => StoredIs (Element os p)
  NotBelowNext _ => refuse rp "objects in strictly increasing key order")

-- The window's own reader: exactly one of its arms, members in name order.
readWindow : List JsonSegment -> Json -> StoredRead SnapshotWindow
readWindow rp (JObject [("kind", JString "adjacent"), ("previous", p)]) =
  bind (readDigest (AtKey "previous" :: rp) p) (\d => StoredIs (WindowAdjacent d))
readWindow rp (JObject [("kind", JString "retained"), ("previous", ps)]) =
  bind (elements readDigest (AtKey "previous" :: rp) ps) (\ds =>
    if length ds >= 2 && increasing digestBelow ds
      then StoredIs (WindowRetained ds)
      else refuse (AtKey "previous" :: rp) "at least two SHA-256 digests in strictly increasing order")
readWindow rp (JObject [("kind", JString "breaking"), ("previous", ps), ("retires", r)]) =
  bind (elements readDigest (AtKey "previous" :: rp) ps) (\ds =>
    if not (null ds) && increasing digestBelow ds
      then bind (readOrdinal (AtKey "retires" :: rp) r) (\n => StoredIs (WindowBreakingRetained n ds))
      else refuse (AtKey "previous" :: rp) "at least one SHA-256 digest in strictly increasing order")
readWindow _ (JObject [("kind", JString "alone"), ("why", JString "initial")]) = StoredIs (WindowAlone AloneInitial)
readWindow _ (JObject [("kind", JString "alone"), ("why", JString "same")]) = StoredIs (WindowAlone AloneSame)
readWindow rp (JObject [("kind", JString "alone"), ("retires", r), ("why", JString "breaking")]) =
  bind (readOrdinal (AtKey "retires" :: rp) r) (\n => StoredIs (WindowAlone (AloneBreaking n)))
readWindow rp _ =
  refuse rp "a window: {kind: adjacent, previous}, {kind: retained, previous: [...]}, {kind: breaking, previous: [...], retires}, {kind: alone, why: initial or same}, or {kind: alone, retires, why: breaking}"

-- The window holds at the generation's ordinal and the accepted contracts are exactly the window's: the generation's
-- own alone, its own and the previous one, or its own and its retained/surviving predecessors.
windowAccepted : FolderGeneration -> SnapshotWindow -> List InstallationContract -> StoredRead ()
windowAccepted g w cs =
  if not (windowFits g.ordinal w)
    then refuse [AtKey "window"] "a window its generation's ordinal holds: alone initial at 0, adjacent, retained or alone same after it, breaking right after the generation it retires"
    else case w of
      WindowAdjacent d =>
        if length cs == 2 && d /= g.contract && any (\c => contractId c == d) cs then StoredIs ()
          else refuse [AtKey "accepted"] "exactly the generation's contract and the window's previous one"
      WindowRetained ds =>
        if length cs == S (length ds) && not (elem g.contract ds) && all (\d => any (\c => contractId c == d) cs) ds
          then StoredIs ()
          else refuse [AtKey "accepted"] "exactly the generation's contract and the window's retained predecessors"
      WindowBreakingRetained _ ds =>
        if length cs == S (length ds) && not (elem g.contract ds) && all (\d => any (\c => contractId c == d) cs) ds
          then StoredIs ()
          else refuse [AtKey "accepted"] "exactly the generation's contract and the window's surviving predecessors"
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
export
readSnapshot : Json -> SnapshotRead
readSnapshot v =
  let rp = the (List JsonSegment) [] in
  let read =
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
        bind (field rp ms (fieldText FRecorded) readRecorded) (\rg =>
        bind (field rp ms (fieldText FCodebook) readBook) (\cb =>
        bind (field rp ms (fieldText FRoot) readRoot) (\r => StoredIs (MkSnapshot r d m g cs cp ga w os op rg cb)))))))))))))))) in
  case read of
    StoredIs s => SnapshotIs s
    StoredUnreadable p msg => SnapshotUnreadable p msg

-- Prior non-unique, non-partial B-tree indexes ------------------------------------------------------------------------

stripPrefixChars : List Char -> List Char -> Lookup (List Char)
stripPrefixChars [] ys = Found ys
stripPrefixChars (_ :: _) [] = Missing
stripPrefixChars (x :: xs) (y :: ys) = if x == y then stripPrefixChars xs ys else Missing

skipSpaces : List Char -> List Char
skipSpaces (' ' :: cs) = skipSpaces cs
skipSpaces cs = cs

parseQuotedIdent : List Char -> List Char -> Lookup (List Char, List Char)
parseQuotedIdent _ [] = Missing
parseQuotedIdent acc ('"' :: '"' :: cs) = parseQuotedIdent ('"' :: acc) cs
parseQuotedIdent acc ('"' :: cs) = Found (reverse acc, cs)
parseQuotedIdent acc (c :: cs) = parseQuotedIdent (c :: acc) cs

isBareIdentChar : Char -> Bool
isBareIdentChar c = c /= ' ' && c /= ',' && c /= ')' && c /= '(' && c /= '"' && c /= '.'

parseBareIdent : List Char -> List Char -> Lookup (List Char, List Char)
parseBareIdent acc [] = case acc of
  [] => Missing
  _ => Found (reverse acc, [])
parseBareIdent acc (c :: cs) =
  if isBareIdentChar c then parseBareIdent (c :: acc) cs
  else case acc of
    [] => Missing
    _ => Found (reverse acc, c :: cs)

parseSqlIdent : List Char -> Lookup (List Char, List Char)
parseSqlIdent ('"' :: cs) = parseQuotedIdent [] cs
parseSqlIdent cs = parseBareIdent [] cs

parseBtreeColItem : List Char -> Lookup ((IdentName, Bool), List Char)
parseBtreeColItem cs = case parseSqlIdent (skipSpaces cs) of
  Missing => Missing
  Found (colChars, afterCol) => case identName (pack colChars) of
    NotIdentName _ => Missing
    IsIdentName colIdent => case stripPrefixChars (unpack " DESC") afterCol of
      Found rest => Found ((colIdent, True), rest)
      Missing => Found ((colIdent, False), afterCol)

parseBtreeColList : Nat -> List Char -> Lookup (List (IdentName, Bool))
parseBtreeColList Z _ = Missing
parseBtreeColList (S k) cs = case parseBtreeColItem cs of
  Missing => Missing
  Found (item, afterItem) => case afterItem of
    [')'] => Found [item]
    ',' :: rest => mapLookup (item ::) (parseBtreeColList k rest)
    _ => Missing

parsePlainBtreeIndex : CatalogName -> CatalogName -> List Char -> Lookup (List (IdentName, Bool))
parsePlainBtreeIndex tblSch tblName stmtChars =
  case stripPrefixChars (unpack "CREATE INDEX ") stmtChars of
    Missing => Missing
    Found cs1 => case parseSqlIdent cs1 of
      Missing => Missing
      Found (_, cs2) => case stripPrefixChars (unpack " ON ") cs2 of
        Missing => Missing
        Found cs3 => case parseSqlIdent cs3 of
          Missing => Missing
          Found (schChars, cs4) => case stripPrefixChars (unpack ".") cs4 of
            Missing => Missing
            Found cs5 => case parseSqlIdent cs5 of
              Missing => Missing
              Found (tblChars, cs6) =>
                if schChars /= unpack (catalogText tblSch) || tblChars /= unpack (catalogText tblName) then Missing
                else case stripPrefixChars (unpack " USING btree (") cs6 of
                  Missing => Missing
                  Found cs7 => parseBtreeColList (S (length cs7)) cs7

||| Extract a nominal non-unique, non-partial plain-column B-tree index (`CREATE INDEX ... USING btree (...)`)
||| from a stored object. Unique, partial, INCLUDE, expression, non-default opclass, and non-B-tree indexes return
||| `Missing`.
export
priorIndexOf : StoredObject -> Lookup PriorIndex
priorIndexOf (MkStoredObject _ KIndex _ (MkNonEmpty stmt []) _ _ (OwnedBy _ (TypeRelKey (MkQualCatalog tblSch tblName))) _ _) =
  case textUserName (catalogText tblName) of
    Missing => Missing
    Found uName =>
      mapLookup (MkPriorIndex (MkQualName (MkSchemaName (catalogText tblSch)) uName))
                (parsePlainBtreeIndex tblSch tblName (unpack stmt))
priorIndexOf _ = Missing

||| Every nominal non-unique, non-partial plain-column B-tree index among stored objects.
export
priorIndexesOfObjects : List StoredObject -> List PriorIndex
priorIndexesOfObjects = concatMap (\o => case priorIndexOf o of { Found p => [p]; Missing => [] })

||| Every nominal non-unique, non-partial plain-column B-tree index recorded in a committed snapshot, remapping each
||| physical PostgreSQL schema back to the owning logical layer name from `desc` (the post-`expandFlows` description
||| when available so Den-flow tables map back to their declaring logical layer).
export
snapshotPriorIndexesWith : SemanticDesc -> Snapshot -> List PriorIndex
snapshotPriorIndexesWith desc s =
  let relLayer = foldl (\m, sc =>
        let pg = pgSchemaTextOf desc sc.name.text
            ln = MkSchemaName sc.name.text in
        foldl (\m', r => insertMap (pg, r.name.text) ln m') m sc.relations)
        (the (TotalMap (String, String) SchemaName) emptyMap) (neToList (layerList desc)) in
  map (remap relLayer) (priorIndexesOfObjects (snapshotObjects s))
  where
    remap : TotalMap (String, String) SchemaName -> PriorIndex -> PriorIndex
    remap relLayer (MkPriorIndex q cols) = case lookupMap (q.schema.schemaText, q.name.userNameText) relLayer of
      Found ln => MkPriorIndex (MkQualName ln q.name) cols
      Missing => MkPriorIndex q cols

||| Every nominal non-unique, non-partial plain-column B-tree index recorded in a committed snapshot, remapping each
||| physical PostgreSQL schema back to the owning logical layer name from `snapshotDesc s`.
export
snapshotPriorIndexes : Snapshot -> List PriorIndex
snapshotPriorIndexes s = snapshotPriorIndexesWith (snapshotDesc s) s

-- Prior installed sum layouts -----------------------------------------------------------------------------------------

stripSuffixChars : List Char -> List Char -> Lookup (List Char)
stripSuffixChars suf xs = mapLookup reverse (stripPrefixChars (reverse suf) (reverse xs))

parseQualSqlIdent : List Char -> Lookup ((List Char, List Char), List Char)
parseQualSqlIdent cs = case parseSqlIdent (skipSpaces cs) of
  Missing => Missing
  Found (schChars, cs1) => case stripPrefixChars ['.'] cs1 of
    Missing => Missing
    Found cs2 => case parseSqlIdent cs2 of
      Missing => Missing
      Found (nameChars, rest) => Found ((schChars, nameChars), rest)

-- Split a comma-separated list of SQL composite fields at outer `, ` outside parens and double quotes.
splitCompositeFields : List Char -> List (List Char)
splitCompositeFields = go 0 False []
  where
    go : Nat -> Bool -> List Char -> List Char -> List (List Char)
    go _ _ cur [] = [reverse cur]
    go d True cur ('"' :: '"' :: xs) = go d True ('"' :: '"' :: cur) xs
    go d True cur ('"' :: xs) = go d False ('"' :: cur) xs
    go d False cur ('"' :: xs) = go d True ('"' :: cur) xs
    go d False cur ('(' :: xs) = go (S d) False ('(' :: cur) xs
    go (S d) False cur (')' :: xs) = go d False (')' :: cur) xs
    go Z False cur (',' :: ' ' :: xs) = reverse cur :: go Z False [] xs
    go d q cur (c :: xs) = go d q (c :: cur) xs

parseCompositeFields : List Char -> Lookup (List (List Char, List Char))
parseCompositeFields cs = case stripPrefixChars (unpack "CREATE TYPE ") cs of
  Missing => Missing
  Found cs1 => case parseQualSqlIdent cs1 of
    Missing => Missing
    Found (_, cs2) => case stripPrefixChars (unpack " AS (") cs2 of
      Missing => Missing
      Found cs3 => case stripSuffixChars [')'] cs3 of
        Missing => Missing
        Found inner => traverseField (splitCompositeFields inner)
  where
    oneField : List Char -> Lookup (List Char, List Char)
    oneField fc = case parseSqlIdent (skipSpaces fc) of
      Missing => Missing
      Found (colChars, rest) => case skipSpaces rest of
        [] => Missing
        tyChars => Found (colChars, tyChars)
    traverseField : List (List Char) -> Lookup (List (List Char, List Char))
    traverseField [] = Found []
    traverseField (x :: xs) = case (oneField x, traverseField xs) of
      (Found p, Found ps) => Found (p :: ps)
      _ => Missing

parseInternalsCompositeQual : List Char -> List Char -> Lookup QualIdent
parseInternalsCompositeQual sch nm = case (parse SchemaSpace (pack sch), parse InternalRelationSpace (pack nm)) of
  (Found s@(InternalsSchema _), Found o@(Content CompositeType _)) => Found (MkQualIdent (spell s) (spell o))
  _ => Missing

parseFenceSlotIdent : List Char -> Lookup SqlIdent
parseFenceSlotIdent s = case parse LocalSpace (pack s) of
  Found o@(FenceColumn _) => Found (spell o)
  _ => Missing

-- Split outer SQL text on a keyword separator (outside parens, nested CASE..END blocks, double quotes, and
-- single/E-quoted literals).
splitOuterSql : List Char -> List Char -> List (List Char)
splitOuterSql sep cs = go (S (length cs)) 0 0 False False False [] cs
  where
    isIdentCh : Char -> Bool
    isIdentCh c = (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '_'

    wordBoundary : List Char -> Bool
    wordBoundary [] = True
    wordBoundary (c :: _) = not (isIdentCh c)

    go : Nat -> Nat -> Nat -> Bool -> Bool -> Bool -> List Char -> List Char -> List (List Char)
    go Z _ _ _ _ _ cur xs = [reverse cur ++ xs]
    go _ _ _ _ _ _ cur [] = [reverse cur]
    go (S f) d cd True sq esq cur ('"' :: '"' :: xs) = go f d cd True sq esq ('"' :: '"' :: cur) xs
    go (S f) d cd True sq esq cur ('"' :: xs) = go f d cd False sq esq ('"' :: cur) xs
    go (S f) d cd True sq esq cur (c :: xs) = go f d cd True sq esq (c :: cur) xs
    go (S f) d cd False True True cur ('\\' :: c :: xs) = go f d cd False True True (c :: '\\' :: cur) xs
    go (S f) d cd False True esq cur ('\'' :: '\'' :: xs) = go f d cd False True esq ('\'' :: '\'' :: cur) xs
    go (S f) d cd False True _ cur ('\'' :: xs) = go f d cd False False False ('\'' :: cur) xs
    go (S f) d cd False True esq cur (c :: xs) = go f d cd False True esq (c :: cur) xs
    go (S f) d cd False False _ cur ('"' :: xs) = go f d cd True False False ('"' :: cur) xs
    go (S f) d cd False False _ cur ('E' :: '\'' :: xs) = go f d cd False True True ('\'' :: 'E' :: cur) xs
    go (S f) d cd False False _ cur ('\'' :: xs) = go f d cd False True False ('\'' :: cur) xs
    go (S f) d cd False False _ cur ('(' :: xs) = go f (S d) cd False False False ('(' :: cur) xs
    go (S f) (S d) cd False False _ cur (')' :: xs) = go f d cd False False False (')' :: cur) xs
    go (S f) Z Z False False _ cur xs@(c :: rest) =
      case stripPrefixChars sep xs of
        Found after => reverse cur :: go f Z Z False False False [] after
        Missing =>
          if wordBoundary cur then
            case stripPrefixChars (unpack "CASE ") xs of
              Found _ => go f Z 1 False False False (c :: cur) rest
              Missing => go f Z Z False False False (c :: cur) rest
          else go f Z Z False False False (c :: cur) rest
    go (S f) d cd False False _ cur xs@(c :: rest) =
      if wordBoundary cur then
        case stripPrefixChars (unpack "CASE ") xs of
          Found _ => go f d (S cd) False False False (c :: cur) rest
          Missing => case (cd, stripPrefixChars (unpack "END") xs) of
            (S cd', Found afterEnd) =>
              if wordBoundary afterEnd
                then go f d cd' False False False (c :: cur) rest
                else go f d cd False False False (c :: cur) rest
            _ => go f d cd False False False (c :: cur) rest
      else go f d cd False False False (c :: cur) rest

-- Split on the first occurrence of `sep` outside quotes/parens.
splitFirstSql : List Char -> List Char -> Lookup (List Char, List Char)
splitFirstSql sep cs = go (S (length cs)) 0 False False False [] cs
  where
    go : Nat -> Nat -> Bool -> Bool -> Bool -> List Char -> List Char -> Lookup (List Char, List Char)
    go Z _ _ _ _ _ _ = Missing
    go _ _ _ _ _ _ [] = Missing
    go (S f) d True sq esq cur ('"' :: '"' :: xs) = go f d True sq esq ('"' :: '"' :: cur) xs
    go (S f) d True sq esq cur ('"' :: xs) = go f d False sq esq ('"' :: cur) xs
    go (S f) d False True True cur ('\\' :: c :: xs) = go f d False True True (c :: '\\' :: cur) xs
    go (S f) d False True esq cur ('\'' :: '\'' :: xs) = go f d False True esq ('\'' :: '\'' :: cur) xs
    go (S f) d False True _ cur ('\'' :: xs) = go f d False False False ('\'' :: cur) xs
    go (S f) d False False _ cur ('"' :: xs) = go f d True False False ('"' :: cur) xs
    go (S f) d False False _ cur ('E' :: '\'' :: xs) = go f d False True True ('\'' :: 'E' :: cur) xs
    go (S f) d False False _ cur ('\'' :: xs) = go f d False True False ('\'' :: cur) xs
    go (S f) d False False _ cur ('(' :: xs) = go f (S d) False False False ('(' :: cur) xs
    go (S f) (S d) False False _ cur (')' :: xs) = go f d False False False (')' :: cur) xs
    go (S f) Z False False _ cur xs@(c :: rest) =
      case stripPrefixChars sep xs of
        Found after => Found (reverse cur, after)
        Missing => go f Z False False False (c :: cur) rest
    go (S f) d dq sq esq cur (c :: xs) = go f d dq sq esq (c :: cur) xs

-- Split a rendered sum domain `arms__check` definition into its pre-CASE prefix (e.g. `pg_catalog.num_nulls(...) = 0 AND `
-- or empty for a fieldless-only sum) and its ordered list of `(whenTagSql, thenBranchSql)` pairs. Returns `Missing` for
-- any constraint not of the canonical `CONSTRAINT ... CHECK (<prefix>CASE (VALUE).c__0 WHEN ... ELSE false END)` form.
export
parseSumArmsCheckParts : List Char -> Lookup (List Char, List (List Char, List Char))
parseSumArmsCheckParts def =
  case splitFirstSql (unpack "CHECK (") def of
    Missing => Missing
    Found (_, afterCheck) =>
      case stripSuffixChars (unpack " ELSE false END)") afterCheck of
        Missing => Missing
        Found body =>
          case splitFirstSql (unpack "CASE (VALUE).c__0 WHEN ") body of
            Missing => Missing
            Found (prefixChars, armsBody) =>
              let rawArms = splitOuterSql (unpack " WHEN ") armsBody in
              mapLookup (\arms => (prefixChars, arms)) (parseArms rawArms)
  where
    parseOneArm : List Char -> Lookup (List Char, List Char)
    parseOneArm cs = case splitFirstSql (unpack " THEN ") cs of
      Found (tagChars, branchChars) => Found (tagChars, branchChars)
      Missing => Missing

    parseArms : List (List Char) -> Lookup (List (List Char, List Char))
    parseArms [] = Found []
    parseArms (a :: as) = case (parseOneArm a, parseArms as) of
      (Found p, Found ps) => Found (p :: ps)
      _ => Missing

parseLeadingNat : List Char -> Lookup (Nat, List Char)
parseLeadingNat cs = go 0 False cs
  where
    go : Nat -> Bool -> List Char -> Lookup (Nat, List Char)
    go acc True [] = Found (acc, [])
    go _ False [] = Missing
    go acc seen (c :: rest) =
      if c >= '0' && c <= '9'
        then go (acc * 10 + cast (ord c - ord '0')) True rest
        else if seen then Found (acc, c :: rest) else Missing

parseSumArmCodeSlot : (List Char, List Char) -> Lookup (Nat, Maybe SqlIdent)
parseSumArmCodeSlot (tagChars, branchChars) =
  case parseLeadingNat tagChars of
    Missing => Missing
    Found (code, afterCode) => case stripPrefixChars (unpack "::") afterCode of
      Missing => Missing
      Found _ =>
        case stripPrefixChars (unpack "pg_catalog.cardinality((VALUE).") branchChars of
          Missing => Found (code, Nothing)
          Found afterCard => case parseSqlIdent afterCard of
            Missing => Missing
            Found (slotChars, afterSlot) => case stripPrefixChars (unpack ") = 1") afterSlot of
              Missing => Missing
              Found _ => mapLookup (\sl => (code, Just sl)) (parseFenceSlotIdent slotChars)

traverseLookup : (a -> Lookup b) -> List a -> Lookup (List b)
traverseLookup _ [] = Found []
traverseLookup f (x :: xs) = case (f x, traverseLookup f xs) of
  (Found y, Found ys) => Found (y :: ys)
  _ => Missing

||| Every installed sum domain's physical cell layout recorded in a snapshot's stored objects.
export
priorSumsOfObjects : List StoredObject -> TotalMap QualName PriorSumLayout
priorSumsOfObjects objs =
  let comps = foldl addComp (the (TotalMap (List Char, List Char) (List (List Char, List Char))) emptyMap) objs in
  foldl (addSum comps) emptyMap objs
  where
    addComp : TotalMap (List Char, List Char) (List (List Char, List Char)) -> StoredObject -> TotalMap (List Char, List Char) (List (List Char, List Char))
    addComp m (MkStoredObject (TypeRelKey q) KComposite _ (MkNonEmpty stmt []) _ _ _ _ _) =
      case parseCompositeFields (unpack stmt) of
        Found fs => insertMap (unpack (catalogText q.schema), unpack (catalogText q.name)) fs m
        Missing => m
    addComp m _ = m

    parseSlotDef : TotalMap (List Char, List Char) (List (List Char, List Char)) -> (List Char, List Char) -> Lookup PriorSumSlot
    parseSlotDef comps (colName, arrTy) =
      case (parseFenceSlotIdent colName, stripSuffixChars (unpack "[]") arrTy) of
        (Found slotIdent, Found elemChars) =>
          case parseQualSqlIdent elemChars of
            Found ((armSch, armNm), []) =>
              case (parseInternalsCompositeQual armSch armNm, lookupMap (armSch, armNm) comps) of
                (Found armQual, Found armFs) => Found (MkPriorSumSlot slotIdent armQual (map snd armFs))
                _ => Missing
            _ => Missing
        _ => Missing

    addSum : TotalMap (List Char, List Char) (List (List Char, List Char)) -> TotalMap QualName PriorSumLayout -> StoredObject -> TotalMap QualName PriorSumLayout
    addSum comps m (MkStoredObject (TypeRelKey q) KDomain _ _ _ (DomainParts baseStr checks) _ AuthorNamed _) =
      case (textUserName (catalogText q.name), parseQualSqlIdent (unpack baseStr)) of
        (Found uName, Found ((cellSch, cellNm), [])) =>
          case (parseInternalsCompositeQual cellSch cellNm, lookupMap (cellSch, cellNm) comps, findFirst (\p => catalogText p.name == "arms__check") checks) of
            (Found cellQual, Found ((['c', '_', '_', '0'], _) :: slotDefs), Found armsPart) =>
              case (traverseLookup (parseSlotDef comps) slotDefs, parseSumArmsCheckParts (unpack armsPart.definition)) of
                (Found pSlots, Found (_, rawArms)) =>
                  case traverseLookup parseSumArmCodeSlot rawArms of
                    Found armSlots =>
                      insertMap (MkQualName (MkSchemaName (catalogText q.schema)) uName)
                                (MkPriorSumLayout cellQual pSlots armSlots) m
                    Missing => m
                _ => m
            _ => m
        _ => m
    addSum _ m _ = m

||| Lookup an installed sum's physical cell composite and slot layout from a committed snapshot, routing each logical
||| layer through `desc`'s physical PostgreSQL schema mapping and normalizing physical slot field types back to their
||| logical layer names so previously-expanded sums holding moved enum/sum/set fields preserve their slots across
||| `SET SCHEMA`.
export
snapshotPriorSumsWith : SemanticDesc -> Snapshot -> QualName -> Lookup PriorSumLayout
snapshotPriorSumsWith desc s =
  let layouts = priorSumsOfObjects (snapshotObjects s)
      typeLayer = foldl (\m, sc =>
        let pg = pgSchemaTextOf desc sc.name.text
            ln = sc.name.text
            decls = map (.name.text) sc.enumerations ++ map (.name.text) sc.sums ++ map (.name.text) sc.refinements in
        foldl (\m', d => insertMap (pg, d) ln m') m decls)
        (the (TotalMap (String, String) String) emptyMap) (neToList (layerList desc)) in
  lookupWith desc layouts typeLayer
  where
    quoteSql : String -> List Char
    quoteSql str = '"' :: concatMap (\c => if c == '"' then ['"', '"'] else [c]) (unpack str) ++ ['"']

    remapType : TotalMap (String, String) String -> List Char -> List Char
    remapType typeLayer cs =
      let (base, suf) = case stripSuffixChars (unpack "[]") cs of
            Found b => (b, unpack "[]")
            Missing => (cs, []) in
      case parseQualSqlIdent base of
        Found ((sch, nm), []) => case lookupMap (pack sch, pack nm) typeLayer of
          Found ln => quoteSql ln ++ ('.' :: quoteSql (pack nm)) ++ suf
          Missing => cs
        _ => cs

    remapLayout : TotalMap (String, String) String -> PriorSumLayout -> PriorSumLayout
    remapLayout typeLayer l = { slots := map (\sl => { colTypes := map (remapType typeLayer) sl.colTypes } sl) l.slots } l

    lookupWith : SemanticDesc -> TotalMap QualName PriorSumLayout -> TotalMap (String, String) String -> QualName -> Lookup PriorSumLayout
    lookupWith d layouts typeLayer q =
      let pgQ = MkQualName (MkSchemaName (pgSchemaTextOf d q.schema.schemaText)) q.name in
      case lookupMap pgQ layouts of
        Found l => Found (remapLayout typeLayer l)
        Missing => mapLookup (remapLayout typeLayer) (lookupMap q layouts)

||| Lookup an installed sum's physical cell composite and slot layout from a committed snapshot, routing each logical
||| layer through `snapshotDesc s`'s physical PostgreSQL schema mapping.
export
snapshotPriorSums : Snapshot -> QualName -> Lookup PriorSumLayout
snapshotPriorSums s = snapshotPriorSumsWith (snapshotDesc s) s
