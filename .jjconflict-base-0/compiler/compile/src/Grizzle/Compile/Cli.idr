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
import Grizzle.Ddl.Snapshot
import Grizzle.Ddl.Object
import Grizzle.Migrate.Crossing
import Grizzle.Migrate.Installation
import Grizzle.Migrate.Auth
import Grizzle.Encoding.Sha256
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.UserName
import public Grizzle.Desc.History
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

-- ---------------------------------------------------------------------------------------------------------------
-- The request

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| An installation's history: no folder `migrations/<root>/` yet, or the value of its committed `snapshot.json`
||| (the engine's own format, read by the pipeline).
public export
data History : Type where
  Fresh     : History
  Installed : (snapshot : Json) -> History

||| One installation of a request, at its position in the request's sequence: its CompileInput as
||| Grizzle.Desc.Decode read it, and the path of that input in the request line.
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| The head folder, alone for generation zero, otherwise with its immediate predecessor.
public export
data Folders = FirstFolder Json | AdjacentFolders Json Json

||| One installation of a request, at its position in the request's sequence: its CompileInput as
||| Grizzle.Desc.Decode read it, the path of that input in the request line, its history (its committed snapshot holds
||| the codebook every generated codec prints) and the project's plan-advice switch, stated, never defaulted.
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
public export
record Installation where
  constructor MkInstallation
  ordinal : Nat
  inputAt : JsonPath
  input   : CompileInput
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c

||| An installation of `migrateNew`: its history and the folder its draft is written as (`<n>_<name>`).
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  locateNodes : List JsonPath -> List (Lookup Nat)
  history : History Folders
  installer : InstallerPrivilege
  advice  : AdviceMode
  ||| The installation's declared retirement of its committed generation (its entry's `retirePredecessor`, which
  ||| `migrateNew` and `plan` entries state and a `generate` entry never does: none there).
  retires : RetireDeclaration
  ||| The installation's data steps (its `migrateNew` entry's `steps`; none for `generate` and `plan`).
  steps : List DataStep

||| An installation of `migrateNew`: the installation and the folder its draft is written as (`<n>_<name>`).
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
public export
record Drafting where
  constructor MkDrafting
  installation : Installation
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  history      : History
  folder       : String

||| An installation of `plan`: its history.
public export
record Planning where
  constructor MkPlanning
  installation : Installation
  history      : History

||| What the author declares that no schema can state, request-wide, for `migrateNew` and `plan`: renames, drops and
||| fills (an attribute's value for the tuples a relation already holds; the value a Desc Value's canonical value).
||| Each a set in canonical order.
public export
record Authorization where
  constructor MkAuthorization
  renames : List (String, String)
  drops   : List String
  fills   : List (String, Json)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

||| A request: `generate` (every installation's input), `migrateNew` (each with its history and folder) or `plan`
||| (each with its history), the latter two with the request's authorization; every installation of the project,
||| ascending by root, each once.
public export
data Request : Type where
  Generate   : NonEmpty Installation -> Request
  MigrateNew : NonEmpty Drafting -> Authorization -> Request
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  Plan       : NonEmpty Planning -> Authorization -> Request
=======
  Plan       : NonEmpty Installation -> Authorization -> Request
  Cross      : CrossRequest -> Request
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  Plan       : NonEmpty Installation -> Authorization -> Request
  Cross      : CrossRequest -> Request
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  Plan       : NonEmpty Installation -> Authorization -> Request
  Cross      : CrossRequest -> Request
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  Plan       : NonEmpty Installation -> Authorization -> Request
  Cross      : CrossRequest -> Request
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| A request line read: the request, or the first reason it is no request of this version.
public export
data RequestRead : Type where
  ReadRequest       : Request -> RequestRead
  RequestUnreadable : Unreadable -> RequestRead

||| An installation's root, `input.description.root`: the installations are ascending by it, each root once. Read
||| from the decoded input, never stored beside it.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
installationRoot : Installation -> String
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
installationRoot i = i.input.description.root.text
=======
installationRoot i = (rootLayer i.input.description).name.text
=======
installationRoot : Installation -> Name
installationRoot i = (rootLayer i.input.description).name
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
installationRoot : Installation -> Name
installationRoot i = (rootLayer i.input.description).name
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
installationRoot : Installation -> Name
installationRoot i = (rootLayer i.input.description).name
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

positionAfter : History Snapshot -> Nat
positionAfter Fresh = Z
positionAfter (Installed s) = S (snapshotGeneration s).ordinal

-- Snapshot proves that the current digest occurs exactly once and that the accepted contracts are exactly its window's.
-- Every other accepted digest must come from the previous folder, even after a restamp, and the window links to that
-- folder: initial only first, same only serving its contract again, adjacent only to its contract, breaking only
-- retiring its generation while serving another contract (a changed singleton A->B stating alone, same is refused).
withinWindow : History Snapshot -> Snapshot -> Bool
withinWindow previous s = all allowed (snapshotAccepted s) && linked (snapshotWindow s) previous
  where
    current : Digest
    current = (snapshotGeneration s).contract
    linked : SnapshotWindow -> History Snapshot -> Bool
    linked (WindowAlone AloneInitial) Fresh = True
    linked (WindowAlone AloneSame) (Installed p) = (snapshotGeneration p).contract == current
    linked (WindowAlone (AloneBreaking n)) (Installed p) =
      (snapshotGeneration p).ordinal == n && (snapshotGeneration p).contract /= current
    linked (WindowAdjacent d) (Installed p) = (snapshotGeneration p).contract == d
    linked _ _ = False
    allowed : InstallationContract -> Bool
    allowed c =
      let d = contractId c in d == (snapshotGeneration s).contract ||
        case previous of
          Fresh => False
          Installed p => d == (snapshotGeneration p).contract

||| The head and its immediate predecessor under one root. The preceding contract is read
||| from its own generation even when the current folder has retired it.
export
record Chain where
  constructor Linked
  previous : History Snapshot
  current : Snapshot
  0 adjacent : ((snapshotGeneration current).ordinal == positionAfter previous) = True
  0 retained : withinWindow previous current = True

export
chainCurrent : Chain -> Snapshot
chainCurrent = current

export
chainPredecessor : Chain -> Predecessor
chainPredecessor chain = case chain.previous of
  Fresh => Initial (snapshotRoot chain.current)
  Installed p => Following (MkVersion (snapshotRoot p) (snapshotGeneration p).ordinal (snapshotGeneration p).contract)

unreadableFolder : JsonPath -> String -> Outcome a
unreadableFolder p why = Refused (MkNonEmpty (MkRefusal (InSnapshot p) (SnapshotUnreadable why)) [])

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
readFolder : String -> JsonPath -> Json -> Outcome Snapshot
readFolder root path raw = case readSnapshot raw of
  SnapshotUnreadable p why => unreadableFolder (path ++ p) why
  SnapshotIs s =>
    if userNameText (snapshotRoot s) /= root then unreadableFolder (path ++ [AtKey "root"]) "the requested installation root"
    else if (rootLayer (snapshotDesc s)).name.text /= root
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
readFolder : Name -> JsonPath -> Json -> Outcome Snapshot
readFolder root path raw = case readSnapshot raw of
  SnapshotUnreadable p why => unreadableFolder (path ++ p) why
  SnapshotIs s =>
    if userNameText (snapshotRoot s) /= root.text then unreadableFolder (path ++ [AtKey "root"]) "the requested installation root"
    else if (rootLayer (snapshotDesc s)).name /= root
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      then unreadableFolder (path ++ [AtKey "description", AtKey "root"]) "the requested installation root"
      else Done s

linkFolders : History Snapshot -> Snapshot -> Outcome (History Chain)
linkFolders previous s = case checkBool ((snapshotGeneration s).ordinal == positionAfter previous) of
  IsFalse _ => unreadableFolder [AtKey "generation", AtKey "ordinal"] "generation zero or the generation immediately after the previous folder"
  IsTrue adjacent => case checkBool (withinWindow previous s) of
    IsFalse _ => unreadableFolder [AtKey "window"] "a window linked to the preceding folder: initial first, same serving its contract again, adjacent to its contract, breaking retiring its generation"
    IsTrue retained => Done (Installed (Linked previous s adjacent retained))

||| Read the requested installation's own window once, before checking its description.
export
historyOf : Installation -> Outcome (History Chain)
historyOf i = case i.history of
  Fresh => Done Fresh
  Installed (FirstFolder raw) => andThen (readFolder (installationRoot i) [] raw) (linkFolders Fresh)
  Installed (AdjacentFolders earlier raw) =>
    andThen (readFolder (installationRoot i) [AtKey "previous"] earlier) (\p =>
    andThen (readFolder (installationRoot i) [] raw) (linkFolders (Installed p)))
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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
readHistory : JsonPath -> Json -> Reading History
=======
readHistory : JsonPath -> Json -> Reading (History Folders)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
readHistory : JsonPath -> Json -> Reading (History Folders)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
readHistory : JsonPath -> Json -> Reading (History Folders)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
readHistory : JsonPath -> Json -> Reading (History Folders)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
readHistory at (JObject ms) = do
  kind <- required at "kind" ms
  case (kind, ms) of
    (JString "fresh", [("kind", _)]) => Ok Fresh
    (JString "fresh", _) => nonCanonical at "not a fresh history: {kind}"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    (JString "installed", [("kind", _), ("snapshot", snapshot)]) => Ok (Installed snapshot)
    (JString "installed", _) => nonCanonical at "not an installed history: {kind, snapshot}"
    _ => nonCanonical (at ++ [AtKey "kind"]) "not a history kind (fresh or installed)"
readHistory at _ = nonCanonical at "not a history: {kind: fresh} or {kind: installed, snapshot}"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    (JString "installed", [("kind", _), ("snapshot", snapshot)]) => Ok (Installed (FirstFolder snapshot))
    (JString "installed", _) => nonCanonical at "not an installed history: {kind, snapshot}"
    (JString "following", [("kind", _), ("previous", earlier), ("snapshot", snapshot)]) =>
      Ok (Installed (AdjacentFolders earlier snapshot))
    (JString "following", _) => nonCanonical at "not a following history: {kind, previous, snapshot}"
    _ => nonCanonical (at ++ [AtKey "kind"]) "not a history kind (fresh, installed or following)"
readHistory at _ = nonCanonical at "not a history object"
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

readText : JsonPath -> Json -> Reading String
readText _  (JString s) = Ok s
readText at _           = nonCanonical at "not a string"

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
-- A name: a non-empty string.
readName : JsonPath -> Json -> Reading Name
readName at (JString s) = case mkName s of
  IsName n => Ok n
  EmptyName => nonCanonical at "an empty name"
readName at _ = nonCanonical at "not a string"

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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
rename : JsonPath -> Json -> Reading (String, String)
rename at (JObject [("from", f), ("to", t)]) = do
  from <- readText (at ++ [AtKey "from"]) f
  to <- readText (at ++ [AtKey "to"]) t
  Ok (from, to)
rename at _ = nonCanonical at "not a rename: {from, to}"

fill : JsonPath -> Json -> Reading (String, Json)
fill at (JObject [("column", c), ("value", v)]) = do
  column <- readText (at ++ [AtKey "column"]) c
  Ok (column, v)
fill at _ = nonCanonical at "not a fill: {column, value}"

authorization : JsonPath -> Json -> Reading Authorization
authorization at (JObject [("drops", d), ("fills", f), ("renames", r)]) = do
  drops <- setOf (at ++ [AtKey "drops"]) readText d
  fills <- setOf (at ++ [AtKey "fills"]) fill f
  renames <- setOf (at ++ [AtKey "renames"]) rename r
  Ok (MkAuthorization renames drops fills)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- A set of canonical texts: its elements in ascending order of their canonical texts, each once.
canonicalSet : JsonPath -> Json -> Reading ()
canonicalSet at j = map (const ()) (setOf at (\_, _ => Ok ()) j)

authorization : JsonPath -> Json -> Reading Authorization
authorization at j@(JObject [("drops", d), ("fills", f), ("renames", r)]) = do
  canonicalSet (at ++ [AtKey "drops"]) d
  canonicalSet (at ++ [AtKey "fills"]) f
  canonicalSet (at ++ [AtKey "renames"]) r
  Ok (MkAuthorization j)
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
authorization at _ = nonCanonical at "not an authorization: {drops, fills, renames}"

-- Where the installations' order stands: before the first, no root to follow; after one, its root.
data After : Type where
  First   : After
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  AfterOf : String -> After

follows : After -> String -> Bool
follows First       _ = True
follows (AfterOf b) r = b < r
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  AfterOf : Name -> After

follows : After -> String -> Bool
follows First       _ = True
follows (AfterOf b) r = b.text < r
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162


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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
readInput : After -> Nat -> JsonPath -> Json -> Reading Installation
readInput after i at raw = do
=======
readInput : After -> Nat -> JsonPath -> History Folders -> InstallerPrivilege -> AdviceMode -> RetireDeclaration -> List DataStep -> Json
         -> Reading Installation
readInput after i at hist installer advice retires steps raw@(JObject ms) = do
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
readInput : After -> Nat -> JsonPath -> History Folders -> InstallerPrivilege -> AdviceMode -> RetireDeclaration -> List DataStep -> Json
         -> Reading Installation
readInput after i at hist installer advice retires steps raw@(JObject ms) = do
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
readInput : After -> Nat -> JsonPath -> History Folders -> InstallerPrivilege -> AdviceMode -> RetireDeclaration -> List DataStep -> Json
         -> Reading Installation
readInput after i at hist installer advice retires steps raw@(JObject ms) = do
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
readInput : After -> Nat -> JsonPath -> History Folders -> InstallerPrivilege -> AdviceMode -> RetireDeclaration -> List DataStep -> Json
         -> Reading Installation
readInput after i at hist installer advice retires steps raw@(JObject ms) = do
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  case rawRoot raw of
    Found r =>
      if follows after r then Ok ()
        else nonCanonical (at ++ [AtKey descriptionMember, AtKey "root"])
               "installations not ascending by root, each root once"
    Missing => Ok ()
  case decodeDesc raw of
    NotDecoded (MkUnreadable code path message) => Stop (MkUnreadable code (at ++ path) message)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    Decoded decoded => Ok (MkInstallation i at decoded)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    Decoded decoded => do
      src <- required at descriptionMember ms
      Ok (MkInstallation i at decoded (sourceNodes src) hist installer advice retires steps)
readInput _ _ at _ _ _ _ _ _ = nonCanonical at "not a compile input: an object"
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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
drafting : After -> Nat -> JsonPath -> Json -> Reading Drafting
drafting after i at (JObject [("folder", f), ("history", h), ("input", raw)]) = do
  folder <- readText (at ++ [AtKey "folder"]) f
  hist <- readHistory (at ++ [AtKey "history"]) h
  inst <- readInput after i (at ++ [AtKey "input"]) raw
  Ok (MkDrafting inst hist folder)
drafting _ _ at _ = nonCanonical at "not an installation: {folder, history, input}"

planning : After -> Nat -> JsonPath -> Json -> Reading Planning
planning after i at (JObject [("history", h), ("input", raw)]) = do
  hist <- readHistory (at ++ [AtKey "history"]) h
  inst <- readInput after i (at ++ [AtKey "input"]) raw
  Ok (MkPlanning inst hist)
planning _ _ at _ = nonCanonical at "not an installation: {history, input}"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- The installer, as the configuration states it.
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
readPrincipal : JsonPath -> Json -> Reading UserName
readPrincipal at (JString t) = case userName t of
  IsUserName u => Ok u
  NotUserName _ _ => nonCanonical at "not a principal's name"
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

-- An installation's members beside its input, each read at its path, then its input.
installedWith : After -> Nat -> JsonPath -> Json -> Json -> Json -> Json -> RetireDeclaration -> List DataStep -> Reading Installation
installedWith after i at h raw ins p retires steps = do
  hist <- readHistory (at ++ [AtKey "history"]) h
  installer <- readInstaller (at ++ [AtKey "installer"]) ins
  advice <- readAdvice (at ++ [AtKey "planAdvice"]) p
  readInput after i (at ++ [AtKey "input"]) hist installer advice retires steps raw

-- An installation as `generate` carries it: its history, input, installer and plan-advice switch, no retirement.
installed : After -> Nat -> JsonPath -> Json -> Reading Installation
installed after i at (JObject [("history", h), ("input", raw), ("installer", ins), ("planAdvice", p)]) =
  installedWith after i at h raw ins p NoRetirement []
installed _ _ at _ = nonCanonical at "not an installation: {history, input, installer, planAdvice}"

-- An installation as `plan` carries it: `generate`'s members and its declared retirement.
planned : After -> Nat -> JsonPath -> Json -> Reading Installation
planned after i at (JObject [("history", h), ("input", raw), ("installer", ins), ("planAdvice", p), ("retirePredecessor", r)]) = do
  retires <- readRetires (at ++ [AtKey "retirePredecessor"]) r
  installedWith after i at h raw ins p retires []
planned _ _ at _ = nonCanonical at "not an installation: {history, input, installer, planAdvice, retirePredecessor}"

drafting : After -> Nat -> JsonPath -> Json -> Reading Drafting
drafting after i at (JObject [("folder", f), ("history", h), ("input", raw), ("installer", ins), ("planAdvice", p), ("retirePredecessor", r), ("steps", st)]) = do
  folder <- readText (at ++ [AtKey "folder"]) f
  retires <- readRetires (at ++ [AtKey "retirePredecessor"]) r
  steps <- readSteps (at ++ [AtKey "steps"]) st
  inst <- installedWith after i at h raw ins p retires steps
  Ok (MkDrafting inst folder)
drafting _ _ at _ = nonCanonical at "not an installation: {folder, history, input, installer, planAdvice, retirePredecessor, steps}"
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

-- The request's body, by its kind (read first: it decides the body's other members).
body : Json -> Reading Request
body (JObject ms) = do
  let at = [AtKey "request"]
  kind <- required at "kind" ms
  case kind of
    JString "generate" => case ms of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
      [("inputs", is), ("kind", _)] =>
        map Generate (sequenceOf (at ++ [AtKey "inputs"]) id readInput is)
      _ => nonCanonical at "not a generate request: {inputs, kind}"
=======
      [("installations", is), ("kind", _)] =>
        map Generate (sequenceOf (at ++ [AtKey "installations"]) id installed is)
      _ => nonCanonical at "not a generate request: {installations, kind}"
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
      [("installations", is), ("kind", _)] =>
        map Generate (sequenceOf (at ++ [AtKey "installations"]) id installed is)
      _ => nonCanonical at "not a generate request: {installations, kind}"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      [("installations", is), ("kind", _)] =>
        map Generate (sequenceOf (at ++ [AtKey "installations"]) id installed is)
      _ => nonCanonical at "not a generate request: {installations, kind}"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      [("installations", is), ("kind", _)] =>
        map Generate (sequenceOf (at ++ [AtKey "installations"]) id installed is)
      _ => nonCanonical at "not a generate request: {installations, kind}"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    JString "migrateNew" => case ms of
      [("authorization", a), ("installations", is), ("kind", _)] => do
        auth <- authorization (at ++ [AtKey "authorization"]) a
        insts <- sequenceOf (at ++ [AtKey "installations"]) (.installation) drafting is
        Ok (MigrateNew insts auth)
      _ => nonCanonical at "not a migrateNew request: {authorization, installations, kind}"
    JString "plan" => case ms of
      [("authorization", a), ("installations", is), ("kind", _)] => do
        auth <- authorization (at ++ [AtKey "authorization"]) a
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
        insts <- sequenceOf (at ++ [AtKey "installations"]) (.installation) planning is
        Ok (Plan insts auth)
      _ => nonCanonical at "not a plan request: {authorization, installations, kind}"
    _ => nonCanonical (at ++ [AtKey "kind"]) "not a request kind (generate, migrateNew or plan)"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        insts <- sequenceOf (at ++ [AtKey "installations"]) id planned is
        Ok (Plan insts auth)
      _ => nonCanonical at "not a plan request: {authorization, installations, kind}"
    JString "cross" => case ms of
      [("kind", _), ("root", r), ("snapshot", snap), ("source", src)] => do
        root <- readName (at ++ [AtKey "root"]) r
        source <- case readSource src of
          Right x => Ok x
          Left u => nonCanonical (at ++ [AtKey "source"] ++ u.at) ("not " ++ u.expected)
        Ok (Cross (MkCrossRequest root snap source))
      _ => nonCanonical at "not a cross request: {kind, root, snapshot, source}"
    _ => nonCanonical (at ++ [AtKey "kind"]) "not a request kind (generate, migrateNew, plan or cross)"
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
body _ = nonCanonical [AtKey "request"] "not an object"

request : Json -> Reading Request
request (JObject ms) = do
  envelope ms
  exactly [] ["format", "request", "version"] ms
  required [] "request" ms >>= body
request _ = nonCanonical [] "not an object"

||| Reads one request line, its bytes without the newline that ended it: the canonical text of one JSON value, read
||| by Grizzle.Json's one-pass canonical reader (the first node that is not canonical named by its path in text order),
||| then the request.
export
readRequest : Bytes -> RequestRead
readRequest line = case readCanonical line of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  NotCanonical u => RequestUnreadable u
=======
  NotCanonical p f => RequestUnreadable (MkUnreadable NonCanonical p (jsonFaultText f))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  NotCanonical p f => RequestUnreadable (MkUnreadable NonCanonical p (jsonFaultText f))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  NotCanonical p f => RequestUnreadable (MkUnreadable NonCanonical p (jsonFaultText f))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  NotCanonical p f => RequestUnreadable (MkUnreadable NonCanonical p (jsonFaultText f))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  Canonical v => case request v of
    Ok r   => ReadRequest r
    Stop u => RequestUnreadable u
