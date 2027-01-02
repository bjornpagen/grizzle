||| The engine's protocol (formats `grizzle.engine.request` and `grizzle.engine.answer`, version 2; its one statement is
||| packages/engine/src/protocol.ts): one request line read to a `Request`. The engine takes no argument; every request
||| is one canonical JSON text (Grizzle.Json.readCanonical).
|||
||| Reading is one pass, left to right in the order of the text, and names the first offending node by its JSON path
||| from the line's root: a line that is not the canonical text of one JSON value, or not exactly a request's shape, is
||| `NonCanonical` (GZ0001); an unknown `format` or `version` is `UnknownFormat` (GZ0002). A request's `kind` is read
||| before its other members, which it decides. Each installation's input is decoded by `Grizzle.Desc.Decode` where it
||| stands, after its root is held against the installation before it, so the pipeline decodes nothing.
module Grizzle.Compile.Cli

import Data.Buffer
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Base.Bytes
import Grizzle.Types
import Grizzle.Json
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Desc.Ast
import Grizzle.Desc.Decode
import Grizzle.Desc.Encode
import Grizzle.Ddl.Snapshot
import Grizzle.Ddl.Object
import Grizzle.Analysis.Robust
import Grizzle.Migrate.Crossing
import Grizzle.Migrate.Installation
import Grizzle.Migrate.Auth
import Grizzle.Check.ExternalCatalog
import Grizzle.Encoding.Sha256
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.UserName
import public Grizzle.Desc.History

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- The request


||| The head folder, alone for generation zero, otherwise with any earlier ancestor snapshots whose contracts remain
||| accepted in the open window and its immediate predecessor.
public export
data Folders = FirstFolder Json | AdjacentFolders (List Json) Json Json

||| Canonical history JSON bytes for `bundleDigest`: either a printed string (legacy `readRequest`) or a zero-copy
||| `(buf, off, len)` slice directly inside the validated canonical request `ByteBuf` (`readRequestBuf`).
public export
data HistoryBytes : Type where
  HistoryText  : String -> HistoryBytes
  HistorySlice : ByteBuf -> Int -> Int -> HistoryBytes

||| One installation of a request, at its position in the request's sequence: its CompileInput as
||| Grizzle.Desc.Decode read it, the path of that input in the request line, its history (its committed snapshot holds
||| the codebook every generated codec prints) and the project's plan-advice switch, stated, never defaulted.
public export
record Installation where
  constructor MkInstallation
  ordinal : Nat
  inputAt : JsonPath
  input   : CompileInput
  locateNodes : List JsonPath -> List (Lookup Nat)
  descriptionText : String
  emitText : String
  historyBytes : HistoryBytes
  history : History Folders
  installer : InstallerPrivilege
  advice  : AdviceMode
  ||| The installation's declared retirement of its committed generation (its entry's `retirePredecessor`, which
  ||| `migrateNew` and `plan` entries state and a `generate` entry never does: none there).
  retires : RetireDeclaration
  ||| The installation's data steps (its `migrateNew` and `plan` entry's `steps`; none for `generate`).
  steps : List DataStep

||| An installation of `migrateNew`: the installation and the folder its draft is written as (`<n>_<name>`).
public export
record Drafting where
  constructor MkDrafting
  installation : Installation
  folder       : String

||| What the author declares that no schema can state, request-wide, for `migrateNew` and `plan`: the request's
||| `authorization` member, its sets in canonical order (checked here), decoded once by Migrate.Auth.decodeAuthorization,
||| whose refusals stand at their paths in it.
public export
record Authorization where
  constructor MkAuthorization
  value : Json

||| A crossing of a v1 installation into Next (Migrate.Crossing): the installation's root, its committed snapshot (the
||| one its fresh install wrote) and the v1 source, read. The folder it is written as is the command line's choice.
public export
record CrossRequest where
  constructor MkCrossRequest
  root     : Name
  snapshot : Json
  source   : SourceRead

||| One external published catalog carried by a request (`grizzle.interface`, version 1): its decoded catalog and
||| canonical JSON text (hashed into `bundleDigest`).
public export
record ExternalCatalogEntry where
  constructor MkExternalCatalogEntry
  catalog : ExternalCatalog
  text    : String

||| A request: `generate` (every installation's input), `migrateNew` (each with its history and folder) or `plan`
||| (each with its history), the latter two with the request's authorization, plus any external published catalogs;
||| every installation of the project, ascending by root, each once.
public export
data Request : Type where
  Generate   : NonEmpty Installation -> List ExternalCatalogEntry -> Request
  MigrateNew : NonEmpty Drafting -> Authorization -> List ExternalCatalogEntry -> Request
  Plan       : NonEmpty Installation -> Authorization -> List ExternalCatalogEntry -> Request
  Cross      : CrossRequest -> Request

||| A request line read: the request, or the first reason it is no request of this version.
public export
data RequestRead : Type where
  ReadRequest       : Request -> RequestRead
  RequestUnreadable : Unreadable -> RequestRead

||| An installation's root, `input.description.root`: the installations are ascending by it, each root once. Read
||| from the decoded input, never stored beside it.
export
installationRoot : Installation -> Name
installationRoot i = (rootLayer i.input.description).name

positionAfter : History Snapshot -> Nat
positionAfter Fresh = Z
positionAfter (Installed s) = S (snapshotGeneration s).ordinal

-- Snapshot proves that the current digest occurs exactly once and that the accepted contracts are exactly its window's.
-- Every other accepted digest must come from the previous folder, even after a restamp, and the window links to that
-- folder: initial only first, same only serving its contract again, adjacent only to its contract, breaking only
-- retiring its generation while serving another contract (a changed singleton A->B stating alone, same is refused).
export
withinWindow : History Snapshot -> Snapshot -> Bool
withinWindow previous s = all allowed (snapshotAccepted s) && linked (snapshotWindow s) previous
  where
    current : Digest
    current = (snapshotGeneration s).contract
    prevAccepted : Snapshot -> List Digest
    prevAccepted p = map contractId (snapshotAccepted p)
    linked : SnapshotWindow -> History Snapshot -> Bool
    linked (WindowAlone AloneInitial) Fresh = True
    linked (WindowAlone AloneSame) (Installed p) = (snapshotGeneration p).contract == current
    linked (WindowAlone (AloneBreaking n)) (Installed p) =
      (snapshotGeneration p).ordinal == n && (snapshotGeneration p).contract /= current
    linked (WindowAdjacent d) (Installed p) =
      (snapshotGeneration p).contract == d
        || ((snapshotGeneration p).contract == current && elem d (prevAccepted p))
    linked (WindowRetained ds) (Installed p) =
      length ds >= 2
        && (elem (snapshotGeneration p).contract ds || (snapshotGeneration p).contract == current)
        && all (\d => elem d (prevAccepted p)) ds
    linked (WindowBreakingRetained n ds) (Installed p) =
      (snapshotGeneration p).ordinal == n
        && (snapshotGeneration p).contract /= current
        && not (null ds)
        && not (elem (snapshotGeneration p).contract ds)
        && all (\d => elem d (prevAccepted p)) ds
    linked _ _ = False
    allowed : InstallationContract -> Bool
    allowed c =
      let d = contractId c in d == current ||
        case previous of
          Fresh => False
          Installed p => elem d (prevAccepted p)

||| The head, its immediate predecessor, and any earlier ancestor snapshots carried for contracts still accepted in the
||| head's open window, under one root. The preceding contract is read from its own generation even when the current
||| folder has retired it.
export
record Chain where
  constructor Linked
  ancestors : List Snapshot
  previous : History Snapshot
  current : Snapshot
  0 adjacent : ((snapshotGeneration current).ordinal == positionAfter previous) = True
  0 retained : withinWindow previous current = True

export
chainCurrent : Chain -> Snapshot
chainCurrent = current

export
chainPrevious : Chain -> History Snapshot
chainPrevious = previous

export
chainAncestors : Chain -> List Snapshot
chainAncestors = ancestors

||| Recorded lock plans of every predecessor snapshot carried by this chain (`previous` and `ancestors`), keyed by each
||| snapshot's generation contract digest.
export
chainRecorded : Chain -> TotalMap Digest RecordedGeneration
chainRecorded chain =
  let fromAncestors = foldl (\m, s => insertMap (snapshotGeneration s).contract (snapshotRecorded s) m) emptyMap chain.ancestors in
  case chain.previous of
    Fresh => fromAncestors
    Installed p => insertMap (snapshotGeneration p).contract (snapshotRecorded p) fromAncestors

export
chainPredecessor : Chain -> Predecessor
chainPredecessor chain = case chain.previous of
  Fresh => Initial (snapshotRoot chain.current)
  Installed p => Following (MkVersion (snapshotRoot p) (snapshotGeneration p).ordinal (snapshotGeneration p).contract)

unreadableFolder : JsonPath -> String -> Outcome a
unreadableFolder p why = Refused (MkNonEmpty (MkRefusal (InSnapshot p) (SnapshotUnreadable why)) [])

readFolder : Name -> JsonPath -> Json -> Outcome Snapshot
readFolder root path raw = case readSnapshot raw of
  SnapshotUnreadable p why => unreadableFolder (path ++ p) why
  SnapshotIs s =>
    if identNameText (snapshotRoot s) /= root.text then unreadableFolder (path ++ [AtKey "root"]) "the requested installation root"
    else if (rootLayer (snapshotDesc s)).name /= root
      then unreadableFolder (path ++ [AtKey "description", AtKey "root"]) "the requested installation root"
      else Done s

readAncestors : Name -> Nat -> Nat -> List Json -> Outcome (List Snapshot)
readAncestors _ _ _ [] = Done []
readAncestors root prevOrd idx (raw :: rest) =
  let path = [AtKey "ancestors", AtIndex idx] in
  andThen (readFolder root path raw) (\a =>
    if (snapshotGeneration a).ordinal < prevOrd
      then mapOutcome (a ::) (readAncestors root prevOrd (S idx) rest)
      else unreadableFolder (path ++ [AtKey "generation", AtKey "ordinal"]) "an ancestor generation before the previous folder")

linkFolders : List Snapshot -> History Snapshot -> Snapshot -> Outcome (History Chain)
linkFolders ancs previous s = case checkBool ((snapshotGeneration s).ordinal == positionAfter previous) of
  IsFalse _ => unreadableFolder [AtKey "generation", AtKey "ordinal"] "generation zero or the generation immediately after the previous folder"
  IsTrue adjacent => case checkBool (withinWindow previous s) of
    IsFalse _ => unreadableFolder [AtKey "window"] "a window linked to the preceding folder: initial first, same serving its contract again, adjacent to its contract, breaking retiring its generation"
    IsTrue retained => Done (Installed (Linked ancs previous s adjacent retained))

||| Read the requested installation's own window once, before checking its description.
export
historyOf : Installation -> Outcome (History Chain)
historyOf i = case i.history of
  Fresh => Done Fresh
  Installed (FirstFolder raw) => andThen (readFolder (installationRoot i) [] raw) (linkFolders [] Fresh)
  Installed (AdjacentFolders rawAncs earlier raw) =>
    andThen (readFolder (installationRoot i) [AtKey "previous"] earlier) (\p =>
    andThen (readAncestors (installationRoot i) (snapshotGeneration p).ordinal 0 rawAncs) (\ancs =>
    andThen (readFolder (installationRoot i) [] raw) (linkFolders ancs (Installed p))))

||| The path of an installation's `input`, the prefix of every path into its CompileInput.
export
inputPath : Installation -> JsonPath
inputPath i = i.inputAt

-- One reading: a value, or the first unreadable node.
data Reading : Type -> Type where
  Ok   : a -> Reading a
  Stop : Unreadable -> Reading a

Functor Reading where
  map f (Ok x)   = Ok (f x)
  map _ (Stop u) = Stop u

Applicative Reading where
  pure = Ok
  Ok f   <*> r = map f r
  Stop u <*> _ = Stop u

Monad Reading where
  Ok x   >>= f = f x
  Stop u >>= _ = Stop u

nonCanonical : JsonPath -> String -> Reading a
nonCanonical at message = Stop (MkUnreadable NonCanonical at message)

unknownFormat : JsonPath -> String -> Reading a
unknownFormat at message = Stop (MkUnreadable UnknownFormat at message)

-- The member `name` of an object's members, or the node's path refused as missing it.
required : JsonPath -> String -> List (String, Json) -> Reading Json
required at name ms = case member name ms of
  Found v => Ok v
  Missing => nonCanonical at ("no member " ++ name)

joinNames : List String -> String
joinNames []        = ""
joinNames [n]       = n
joinNames (n :: ns) = n ++ ", " ++ joinNames ns

-- An object whose members are exactly `names` (sorted, as a canonical text writes them).
exactly : JsonPath -> List String -> List (String, Json) -> Reading ()
exactly at names ms =
  if map fst ms == names then Ok () else nonCanonical at ("not exactly the members " ++ joinNames names)

-- The envelope's `format` and `version`, read before its shape: a request of another format or version may have
-- other members, and is refused for its format (GZ0002). A `format` that is no string, or a `version` that is no
-- integer, is no request of any version (GZ0001).
envelope : List (String, Json) -> Reading ()
envelope ms = do
  format <- required [] "format" ms
  case format of
    JString "grizzle.engine.request" => Ok ()
    JString _ => unknownFormat [AtKey "format"] "not the format grizzle.engine.request"
    _ => nonCanonical [AtKey "format"] "not a string"
  version <- required [] "version" ms
  case version of
    JInt 2 => Ok ()
    JInt _ => unknownFormat [AtKey "version"] "not version 2 of grizzle.engine.request"
    _      => nonCanonical [AtKey "version"] "not an integer"

readHistory : JsonPath -> Json -> Reading (History Folders)
readHistory at (JObject ms) = do
  kind <- required at "kind" ms
  case (kind, ms) of
    (JString "fresh", [("kind", _)]) => Ok Fresh
    (JString "fresh", _) => nonCanonical at "not a fresh history: {kind}"
    (JString "installed", [("kind", _), ("snapshot", snapshot)]) => Ok (Installed (FirstFolder snapshot))
    (JString "installed", _) => nonCanonical at "not an installed history: {kind, snapshot}"
    (JString "following", [("kind", _), ("previous", earlier), ("snapshot", snapshot)]) =>
      Ok (Installed (AdjacentFolders [] earlier snapshot))
    (JString "following", [("ancestors", JArray (a :: as)), ("kind", _), ("previous", earlier), ("snapshot", snapshot)]) =>
      Ok (Installed (AdjacentFolders (a :: as) earlier snapshot))
    (JString "following", _) => nonCanonical at "not a following history: {kind, previous, snapshot} or {ancestors: [...], kind, previous, snapshot}"
    _ => nonCanonical (at ++ [AtKey "kind"]) "not a history kind (fresh, installed or following)"
readHistory at _ = nonCanonical at "not a history object"

readText : JsonPath -> Json -> Reading String
readText _  (JString s) = Ok s
readText at _           = nonCanonical at "not a string"

-- A name: a non-empty string.
readName : JsonPath -> Json -> Reading Name
readName at (JString s) = case mkName s of
  IsName n => Ok n
  EmptyName => nonCanonical at "an empty name"
readName at _ = nonCanonical at "not a string"

-- A set's elements, in one pass in the order of the text: each read by `one` at its path, then its canonical text
-- held after the one before it (a set is ascending by its elements' canonical texts, each once), so the first
-- offending node is named whether it is an element's own shape or its position.
setOf : JsonPath -> (JsonPath -> Json -> Reading a) -> Json -> Reading (List a)
setOf at _   (JArray [])        = Ok []
setOf at one (JArray (x :: xs)) = do
  v <- one (at ++ [AtIndex 0]) x
  each 1 (printJson x) xs [v]
  where
    each : Nat -> String -> List Json -> List a -> Reading (List a)
    each _ _      []        acc = Ok (reverse acc)
    each i before (y :: ys) acc = do
      v <- one (at ++ [AtIndex i]) y
      let here = printJson y
      if before < here then Ok () else nonCanonical (at ++ [AtIndex i]) "a set out of order or repeated"
      each (S i) here ys (v :: acc)
setOf at _ _ = nonCanonical at "not an array"

-- A set of canonical texts: its elements in ascending order of their canonical texts, each once.
canonicalSet : JsonPath -> Json -> Reading ()
canonicalSet at j = map (const ()) (setOf at (\_, _ => Ok ()) j)

authorization : JsonPath -> Json -> Reading Authorization
authorization at j@(JObject [("contract", c), ("drops", d), ("fills", f), ("renames", r), ("reshapes", sh)]) = do
  case c of
    JBool _ => Ok ()
    _ => nonCanonical (at ++ [AtKey "contract"]) "not a boolean"
  canonicalSet (at ++ [AtKey "drops"]) d
  canonicalSet (at ++ [AtKey "fills"]) f
  canonicalSet (at ++ [AtKey "renames"]) r
  canonicalSet (at ++ [AtKey "reshapes"]) sh
  Ok (MkAuthorization j)
authorization at j@(JObject [("contract", c), ("drops", d), ("fills", f), ("renames", r)]) = do
  case c of
    JBool _ => Ok ()
    _ => nonCanonical (at ++ [AtKey "contract"]) "not a boolean"
  canonicalSet (at ++ [AtKey "drops"]) d
  canonicalSet (at ++ [AtKey "fills"]) f
  canonicalSet (at ++ [AtKey "renames"]) r
  Ok (MkAuthorization j)
authorization at j@(JObject [("drops", d), ("fills", f), ("renames", r), ("reshapes", sh)]) = do
  canonicalSet (at ++ [AtKey "drops"]) d
  canonicalSet (at ++ [AtKey "fills"]) f
  canonicalSet (at ++ [AtKey "renames"]) r
  canonicalSet (at ++ [AtKey "reshapes"]) sh
  Ok (MkAuthorization j)
authorization at j@(JObject [("drops", d), ("fills", f), ("renames", r)]) = do
  canonicalSet (at ++ [AtKey "drops"]) d
  canonicalSet (at ++ [AtKey "fills"]) f
  canonicalSet (at ++ [AtKey "renames"]) r
  Ok (MkAuthorization j)
authorization at _ = nonCanonical at "not an authorization: {drops, fills, renames} with optional contract and reshapes"

-- Where the installations' order stands: before the first, no root to follow; after one, its root.
data After : Type where
  First   : After
  AfterOf : Name -> After

follows : After -> String -> Bool
follows First       _ = True
follows (AfterOf b) r = b.text < r


-- An input's root as its text stands (`input.description.root`), read before the input is decoded: the root is the
-- input's first node in the order of its text, so an installation out of order is named there, before any later node
-- of its input. A root that is no string is left to the decoder, which names it.
rawRoot : Json -> Lookup String
rawRoot (JObject ms) = case member descriptionMember ms of
  Found (JObject ds) => case member "root" ds of
    Found (JString r) => Found r
    _                 => Missing
  _ => Missing
rawRoot _ = Missing

-- An input at its path: its root held against the installation before it, then decoded where it stands.
readInput : After -> Nat -> JsonPath -> HistoryBytes -> History Folders -> InstallerPrivilege -> AdviceMode -> RetireDeclaration -> List DataStep -> Json
         -> Reading Installation
readInput after i at histBytes hist installer advice retires steps raw@(JObject ms) = do
  case rawRoot raw of
    Found r =>
      if follows after r then Ok ()
        else nonCanonical (at ++ [AtKey descriptionMember, AtKey "root"])
               "installations not ascending by root, each root once"
    Missing => Ok ()
  case decodeDesc raw of
    NotDecoded (MkUnreadable code path message) => Stop (MkUnreadable code (at ++ path) message)
    Decoded decoded => do
      src <- required at descriptionMember ms
      emitJson <- required at "emit" ms
      Ok (MkInstallation i at decoded (sourceNodes src) (printJson src) (printJson emitJson) histBytes hist installer advice retires steps)
readInput _ _ at _ _ _ _ _ _ _ = nonCanonical at "not a compile input: an object"

-- The elements of a request's sequence of installations, each read by `one` (given the order so far, its ordinal and
-- its path), each after the one before it by root.
sequenceOf : JsonPath -> (a -> Installation) -> (After -> Nat -> JsonPath -> Json -> Reading a) -> Json
          -> Reading (NonEmpty a)
sequenceOf at installationOf one (JArray (x :: xs)) = do
  first <- one First 0 (at ++ [AtIndex 0]) x
  rest <- more 1 (AfterOf (installationRoot (installationOf first))) xs
  Ok (MkNonEmpty first rest)
  where
    more : Nat -> After -> List Json -> Reading (List a)
    more _ _     []        = Ok []
    more i after (y :: ys) = do
      v <- one after i (at ++ [AtIndex i]) y
      vs <- more (S i) (AfterOf (installationRoot (installationOf v))) ys
      Ok (v :: vs)
sequenceOf at _ _ (JArray []) = nonCanonical at "no installation"
sequenceOf at _ _ _           = nonCanonical at "not an array"

-- The installer, as the configuration states it.
export
installerText : InstallerPrivilege -> String
installerText BootstrapSuperuser   = "bootstrapSuperuser"
installerText ManagedAdministrator = "managedAdministrator"

readInstaller : JsonPath -> Json -> Reading InstallerPrivilege
readInstaller _ (JString "bootstrapSuperuser")   = Ok BootstrapSuperuser
readInstaller _ (JString "managedAdministrator") = Ok ManagedAdministrator
readInstaller at _ = nonCanonical at "not an installer: \"bootstrapSuperuser\" or \"managedAdministrator\""

-- The plan-advice switch: "off" or "on".
readAdvice : JsonPath -> Json -> Reading AdviceMode
readAdvice _ (JString "off") = Ok AdviceOff
readAdvice _ (JString "on")  = Ok AdviceOn
readAdvice at _ = nonCanonical at "not a plan-advice switch: \"off\" or \"on\""

-- The installation's declared retirement: `{"kind":"none"}`, or `{"kind":"predecessor","ordinal":n}` naming the
-- committed generation it retires (n a whole number, 0 or more).
readRetires : JsonPath -> Json -> Reading RetireDeclaration
readRetires _ (JObject [("kind", JString "none")]) = Ok NoRetirement
readRetires at (JObject [("kind", JString "predecessor"), ("ordinal", JInt n)]) =
  if n >= 0 then Ok (RetiresPredecessor (integerToNat n))
    else nonCanonical (at ++ [AtKey "ordinal"]) "not a generation ordinal: a whole number, 0 or more"
readRetires at _ = nonCanonical at "not a retirePredecessor: {kind: \"none\"} or {kind: \"predecessor\", ordinal}"

-- A text PostgreSQL can hold, a step's claims or argument: no U+0000.
readPgText : JsonPath -> Json -> Reading PgText
readPgText at (JString s) = case textLit s of
  IsTextLit (LitText t) => Ok t
  _ => nonCanonical at "a text holding U+0000, which no PostgreSQL text holds"
readPgText at _ = nonCanonical at "not a string"

-- The elements of an array, each read by `one` at its index.
readEach : JsonPath -> (JsonPath -> Json -> Reading a) -> Json -> Reading (List a)
readEach at one (JArray xs) = go 0 xs
  where
    go : Nat -> List Json -> Reading (List a)
    go _ [] = Ok []
    go i (y :: ys) = do
      v <- one (at ++ [AtIndex i]) y
      vs <- go (S i) ys
      Ok (v :: vs)
readEach at _ _ = nonCanonical at "not an array"

-- A principal's name, as its role's name stands.
readPrincipal : JsonPath -> Json -> Reading IdentName
readPrincipal at (JString t) = case identName t of
  IsIdentName u => Ok u
  NotIdentName _ => nonCanonical at "not a principal's name"
readPrincipal at _ = nonCanonical at "not a string"

-- An installation's data steps (its entry's `steps`), in the author's order: each `{args, claims, principal, program}`,
-- its arguments each parameter's text input form, as `grizzle migrate new --step` encoded them by the program's codec.
readSteps : JsonPath -> Json -> Reading (List DataStep)
readSteps at = readEach at step
  where
    step : JsonPath -> Json -> Reading DataStep
    step p (JObject [("args", as), ("claims", c), ("principal", u), ("program", g)]) = do
      args <- readEach (p ++ [AtKey "args"]) readPgText as
      claims <- readPgText (p ++ [AtKey "claims"]) c
      principal <- readPrincipal (p ++ [AtKey "principal"]) u
      program <- readName (p ++ [AtKey "program"]) g
      Ok (MkDataStep program principal claims args)
    step p _ = nonCanonical p "not a data step: {args, claims, principal, program}"

-- Scan an already-validated canonical JSON request bytevector for each installation's `"history"` value byte span:
-- returns a bytevector holding `count` (u32 BE) followed by `count` pairs of `(offset, length)` (u64 BE each).
%foreign "scheme:(lambda (bv lim) (letrec ((skip-str (lambda (p) (let lp ((i (fx+ p 1))) (if (fx>= i lim) lim (let ((b (bytevector-u8-ref bv i))) (cond ((fx= b 34) (fx+ i 1)) ((fx= b 92) (lp (fx+ i 2))) (else (lp (fx+ i 1))))))))) (skip-val (lambda (p) (if (fx>= p lim) lim (let ((b (bytevector-u8-ref bv p))) (cond ((fx= b 34) (skip-str p)) ((or (fx= b 123) (fx= b 91)) (let lp ((i (fx+ p 1)) (d 1)) (if (or (fx= d 0) (fx>= i lim)) i (let ((c (bytevector-u8-ref bv i))) (cond ((fx= c 34) (lp (skip-str i) d)) ((or (fx= c 123) (fx= c 91)) (lp (fx+ i 1) (fx+ d 1))) ((or (fx= c 125) (fx= c 93)) (lp (fx+ i 1) (fx- d 1))) (else (lp (fx+ i 1) d))))))) (else (let lp ((i p)) (if (fx>= i lim) lim (let ((c (bytevector-u8-ref bv i))) (if (or (fx= c 44) (fx= c 125) (fx= c 93)) i (lp (fx+ i 1)))))))))))) (key-eq? (lambda (p key-bv) (let* ((klen (bytevector-length key-bv)) (kend (fx+ p 1 klen))) (and (fx< kend lim) (fx= (bytevector-u8-ref bv p) 34) (fx= (bytevector-u8-ref bv kend) 34) (let lp ((j 0)) (if (fx= j klen) #t (and (fx= (bytevector-u8-ref bv (fx+ p 1 j)) (bytevector-u8-ref key-bv j)) (lp (fx+ j 1))))))))) (find-member (lambda (obj-pos key-bv) (if (or (fx>= obj-pos lim) (not (fx= (bytevector-u8-ref bv obj-pos) 123))) -1 (let lp ((i (fx+ obj-pos 1))) (if (or (fx>= i lim) (fx= (bytevector-u8-ref bv i) 125)) -1 (let* ((after-k (skip-str i)) (vstart (fx+ after-k 1))) (if (key-eq? i key-bv) vstart (let ((vend (skip-val vstart))) (if (and (fx< vend lim) (fx= (bytevector-u8-ref bv vend) 44)) (lp (fx+ vend 1)) -1)))))))))) (let* ((req-pos (find-member 0 (string->utf8 \"request\"))) (arr-pos (if (fx< req-pos 0) -1 (find-member req-pos (string->utf8 \"installations\")))) (hist-key (string->utf8 \"history\")) (spans (if (or (fx< arr-pos 0) (not (fx= (bytevector-u8-ref bv arr-pos) 91))) '() (let lp ((i (fx+ arr-pos 1)) (acc '())) (if (or (fx>= i lim) (fx= (bytevector-u8-ref bv i) 93)) (reverse acc) (let* ((hstart (find-member i hist-key)) (hend (if (fx< hstart 0) -1 (skip-val hstart))) (iend (skip-val i)) (next (if (and (fx< iend lim) (fx= (bytevector-u8-ref bv iend) 44)) (fx+ iend 1) iend))) (lp next (cons (cons hstart (if (fx< hstart 0) 0 (fx- hend hstart))) acc))))))) (n (length spans)) (out (make-bytevector (fx+ 4 (fx* n 16)) 0))) (bytevector-u32-set! out 0 n (endianness big)) (let fill ((idx 0) (xs spans)) (when (pair? xs) (bytevector-u64-set! out (fx+ 4 (fx* idx 16)) (caar xs) (endianness big)) (bytevector-u64-set! out (fx+ 12 (fx* idx 16)) (cdar xs) (endianness big)) (fill (fx+ idx 1) (cdr xs)))) out)))"
prim__findHistorySpans : Buffer -> Int -> Buffer

%foreign "scheme:(lambda (bv) (bytevector-u32-ref bv 0 (endianness big)))"
prim__spanCount : Buffer -> Int

%foreign "scheme:(lambda (bv idx) (bytevector-u64-ref bv (fx+ 4 (fx* idx 16)) (endianness big)))"
prim__spanOff : Buffer -> Int -> Int

%foreign "scheme:(lambda (bv idx) (bytevector-u64-ref bv (fx+ 12 (fx* idx 16)) (endianness big)))"
prim__spanLen : Buffer -> Int -> Int

historySpanFor : Maybe (ByteBuf, Buffer) -> Nat -> Json -> HistoryBytes
historySpanFor (Just (buf, spans)) idx h =
  let i : Int = cast idx in
  if i < prim__spanCount spans
    then
      let off = prim__spanOff spans i
          len = prim__spanLen spans i in
      if off >= 0 && len > 0 then HistorySlice buf off len else HistoryText (printJson h)
    else HistoryText (printJson h)
historySpanFor Nothing _ h = HistoryText (printJson h)

-- An installation's members beside its input, each read at its path, then its input.
installedWith : Maybe (ByteBuf, Buffer) -> After -> Nat -> JsonPath -> Json -> Json -> Json -> Json -> RetireDeclaration -> List DataStep -> Reading Installation
installedWith rawSpans after i at h raw ins p retires steps = do
  hist <- readHistory (at ++ [AtKey "history"]) h
  installer <- readInstaller (at ++ [AtKey "installer"]) ins
  advice <- readAdvice (at ++ [AtKey "planAdvice"]) p
  readInput after i (at ++ [AtKey "input"]) (historySpanFor rawSpans i h) hist installer advice retires steps raw

-- An installation as `generate` carries it: its history, input, installer and plan-advice switch, no retirement.
installed : Maybe (ByteBuf, Buffer) -> After -> Nat -> JsonPath -> Json -> Reading Installation
installed rawSpans after i at (JObject [("history", h), ("input", raw), ("installer", ins), ("planAdvice", p)]) =
  installedWith rawSpans after i at h raw ins p NoRetirement []
installed _ _ _ at _ = nonCanonical at "not an installation: {history, input, installer, planAdvice}"

-- An installation as `plan` carries it: `generate`'s members, its declared retirement and its data steps.
planned : Maybe (ByteBuf, Buffer) -> After -> Nat -> JsonPath -> Json -> Reading Installation
planned rawSpans after i at (JObject [("history", h), ("input", raw), ("installer", ins), ("planAdvice", p), ("retirePredecessor", r), ("steps", st)]) = do
  retires <- readRetires (at ++ [AtKey "retirePredecessor"]) r
  steps <- readSteps (at ++ [AtKey "steps"]) st
  installedWith rawSpans after i at h raw ins p retires steps
planned _ _ _ at _ = nonCanonical at "not an installation: {history, input, installer, planAdvice, retirePredecessor, steps}"

drafting : Maybe (ByteBuf, Buffer) -> After -> Nat -> JsonPath -> Json -> Reading Drafting
drafting rawSpans after i at (JObject [("folder", f), ("history", h), ("input", raw), ("installer", ins), ("planAdvice", p), ("retirePredecessor", r), ("steps", st)]) = do
  folder <- readText (at ++ [AtKey "folder"]) f
  retires <- readRetires (at ++ [AtKey "retirePredecessor"]) r
  steps <- readSteps (at ++ [AtKey "steps"]) st
  inst <- installedWith rawSpans after i at h raw ins p retires steps
  Ok (MkDrafting inst folder)
drafting _ _ _ at _ = nonCanonical at "not an installation: {folder, history, input, installer, planAdvice, retirePredecessor, steps}"

-- External published catalogs (`externalCatalogs` array on generate, migrateNew or plan): each a `grizzle.interface`
-- v1 object, strictly ascending by root, each root once.
readExternalCatalogs : JsonPath -> Json -> Reading (List ExternalCatalogEntry)
readExternalCatalogs at (JArray xs) = go First 0 xs
  where
    go : After -> Nat -> List Json -> Reading (List ExternalCatalogEntry)
    go _ _ [] = Ok []
    go after i (raw :: rest) =
      let p = at ++ [AtIndex i] in
      case readExternalCatalog raw of
        Left (sub, msg) => nonCanonical (p ++ sub) msg
        Right cat =>
          let rText = identNameText cat.root in
          if follows after rText
            then case mkName rText of
              IsName rn => do
                more <- go (AfterOf rn) (S i) rest
                Ok (MkExternalCatalogEntry cat (printJson raw) :: more)
              EmptyName => nonCanonical (p ++ [AtKey "root"]) "an empty root name"
            else nonCanonical (p ++ [AtKey "root"]) "externalCatalogs not ascending by root, each root once"
readExternalCatalogs at _ = nonCanonical at "not an array of external catalogs"

-- The request's body, by its kind (read first: it decides the body's other members).
body : Maybe (ByteBuf, Buffer) -> Json -> Reading Request
body rawSpans (JObject ms) = do
  let at = [AtKey "request"]
  kind <- required at "kind" ms
  case kind of
    JString "generate" => case ms of
      [("installations", is), ("kind", _)] =>
        map (\insts => Generate insts []) (sequenceOf (at ++ [AtKey "installations"]) id (installed rawSpans) is)
      [("externalCatalogs", es), ("installations", is), ("kind", _)] => do
        exts <- readExternalCatalogs (at ++ [AtKey "externalCatalogs"]) es
        insts <- sequenceOf (at ++ [AtKey "installations"]) id (installed rawSpans) is
        Ok (Generate insts exts)
      _ => nonCanonical at "not a generate request: {installations, kind} with optional externalCatalogs"
    JString "migrateNew" => case ms of
      [("authorization", a), ("installations", is), ("kind", _)] => do
        auth <- authorization (at ++ [AtKey "authorization"]) a
        insts <- sequenceOf (at ++ [AtKey "installations"]) (.installation) (drafting rawSpans) is
        Ok (MigrateNew insts auth [])
      [("authorization", a), ("externalCatalogs", es), ("installations", is), ("kind", _)] => do
        auth <- authorization (at ++ [AtKey "authorization"]) a
        exts <- readExternalCatalogs (at ++ [AtKey "externalCatalogs"]) es
        insts <- sequenceOf (at ++ [AtKey "installations"]) (.installation) (drafting rawSpans) is
        Ok (MigrateNew insts auth exts)
      _ => nonCanonical at "not a migrateNew request: {authorization, installations, kind} with optional externalCatalogs"
    JString "plan" => case ms of
      [("authorization", a), ("installations", is), ("kind", _)] => do
        auth <- authorization (at ++ [AtKey "authorization"]) a
        insts <- sequenceOf (at ++ [AtKey "installations"]) id (planned rawSpans) is
        Ok (Plan insts auth [])
      [("authorization", a), ("externalCatalogs", es), ("installations", is), ("kind", _)] => do
        auth <- authorization (at ++ [AtKey "authorization"]) a
        exts <- readExternalCatalogs (at ++ [AtKey "externalCatalogs"]) es
        insts <- sequenceOf (at ++ [AtKey "installations"]) id (planned rawSpans) is
        Ok (Plan insts auth exts)
      _ => nonCanonical at "not a plan request: {authorization, installations, kind} with optional externalCatalogs"
    JString "cross" => case ms of
      [("kind", _), ("root", r), ("snapshot", snap), ("source", src)] => do
        root <- readName (at ++ [AtKey "root"]) r
        source <- case readSource src of
          Right x => Ok x
          Left u => nonCanonical (at ++ [AtKey "source"] ++ u.at) ("not " ++ u.expected)
        Ok (Cross (MkCrossRequest root snap source))
      _ => nonCanonical at "not a cross request: {kind, root, snapshot, source}"
    _ => nonCanonical (at ++ [AtKey "kind"]) "not a request kind (generate, migrateNew, plan or cross)"
body _ _ = nonCanonical [AtKey "request"] "not an object"

requestWith : Maybe (ByteBuf, Buffer) -> Json -> Reading Request
requestWith rawSpans (JObject ms) = do
  envelope ms
  exactly [] ["format", "request", "version"] ms
  required [] "request" ms >>= body rawSpans
requestWith _ _ = nonCanonical [] "not an object"

||| Reads one request line, its bytes without the newline that ended it: the canonical text of one JSON value, read
||| by Grizzle.Json's one-pass canonical reader (the first node that is not canonical named by its path in text order),
||| then the request.
export
readRequest : Bytes -> RequestRead
readRequest line = case readCanonical line of
  NotCanonical p f => RequestUnreadable (MkUnreadable NonCanonical p (jsonFaultText f))
  Canonical v => case requestWith Nothing v of
    Ok r   => ReadRequest r
    Stop u => RequestUnreadable u

||| Reads one request line directly from an immutable contiguous `ByteBuf` (the engine's stdin boundary).
export
readRequestBuf : ByteBuf -> RequestRead
readRequestBuf line = case readCanonicalBuf line of
  NotCanonical p f => RequestUnreadable (MkUnreadable NonCanonical p (jsonFaultText f))
  Canonical v =>
    let spans = withByteBuf line prim__findHistorySpans in
    case requestWith (Just (line, spans)) v of
      Ok r   => ReadRequest r
      Stop u => RequestUnreadable u
