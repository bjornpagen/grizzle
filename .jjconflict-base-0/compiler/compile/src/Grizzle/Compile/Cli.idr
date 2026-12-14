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

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- The request

||| An installation's history: no folder `migrations/<root>/` yet, or the value of its committed `snapshot.json`
||| (the engine's own format, read by the pipeline).
public export
data History : Type where
  Fresh     : History
  Installed : (snapshot : Json) -> History

||| Who installs the project's databases, as its configuration states it: a bootstrap superuser (a local or self-hosted
||| PostgreSQL 19) or a managed service's administrator, which cannot revoke large-object writes from PUBLIC.
public export
data Installer = BootstrapSuperuser | ManagedAdministrator

||| The project's plan-advice switch, as its configuration states it: whether pg_plan_advice holds every plan.
public export
data PlanAdvice = PlanAdviceOff | PlanAdviceOn

||| One installation of a request, at its position in the request's sequence: its CompileInput as
||| Grizzle.Desc.Decode read it, the path of that input in the request line, its history, the project's installer and
||| its plan-advice switch, every request kind carrying all of them.
public export
record Installation where
  constructor MkInstallation
  ordinal : Nat
  inputAt : JsonPath
  input   : CompileInput
  history : History
  installer : Installer
  advice  : PlanAdvice

||| An installation of `migrateNew`: the installation and the folder its draft is written as (`<n>_<name>`).
public export
record Drafting where
  constructor MkDrafting
  installation : Installation
  folder       : String

||| What the author declares that no schema can state, request-wide, for `migrateNew` and `plan`: renames, drops and
||| fills (an attribute's value for the tuples a relation already holds; the value a Desc Value's canonical value).
||| Each a set in canonical order.
public export
record Authorization where
  constructor MkAuthorization
  renames : List (String, String)
  drops   : List String
  fills   : List (String, Json)

||| A request: `generate` (every installation's input), `migrateNew` (each with its history and folder) or `plan`
||| (each with its history), the latter two with the request's authorization; every installation of the project,
||| ascending by root, each once.
public export
data Request : Type where
  Generate   : NonEmpty Installation -> Request
  MigrateNew : NonEmpty Drafting -> Authorization -> Request
  Plan       : NonEmpty Installation -> Authorization -> Request

||| A request line read: the request, or the first reason it is no request of this version.
public export
data RequestRead : Type where
  ReadRequest       : Request -> RequestRead
  RequestUnreadable : Unreadable -> RequestRead

||| An installation's root, `input.description.root`: the installations are ascending by it, each root once. Read
||| from the decoded input, never stored beside it.
export
installationRoot : Installation -> String
installationRoot i = i.input.description.root.text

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

readHistory : JsonPath -> Json -> Reading History
readHistory at (JObject ms) = do
  kind <- required at "kind" ms
  case (kind, ms) of
    (JString "fresh", [("kind", _)]) => Ok Fresh
    (JString "fresh", _) => nonCanonical at "not a fresh history: {kind}"
    (JString "installed", [("kind", _), ("snapshot", snapshot)]) => Ok (Installed snapshot)
    (JString "installed", _) => nonCanonical at "not an installed history: {kind, snapshot}"
    _ => nonCanonical (at ++ [AtKey "kind"]) "not a history kind (fresh or installed)"
readHistory at _ = nonCanonical at "not a history: {kind: fresh} or {kind: installed, snapshot}"

readText : JsonPath -> Json -> Reading String
readText _  (JString s) = Ok s
readText at _           = nonCanonical at "not a string"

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
authorization at _ = nonCanonical at "not an authorization: {drops, fills, renames}"

-- Where the installations' order stands: before the first, no root to follow; after one, its root.
data After : Type where
  First   : After
  AfterOf : String -> After

follows : After -> String -> Bool
follows First       _ = True
follows (AfterOf b) r = b < r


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
readInput : After -> Nat -> JsonPath -> History -> Installer -> PlanAdvice -> Json -> Reading Installation
readInput after i at hist installer advice raw = do
  case rawRoot raw of
    Found r =>
      if follows after r then Ok ()
        else nonCanonical (at ++ [AtKey descriptionMember, AtKey "root"])
               "installations not ascending by root, each root once"
    Missing => Ok ()
  case decodeDesc raw of
    NotDecoded (MkUnreadable code path message) => Stop (MkUnreadable code (at ++ path) message)
    Decoded decoded => Ok (MkInstallation i at decoded hist installer advice)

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
readInstaller : JsonPath -> Json -> Reading Installer
readInstaller _ (JString "bootstrapSuperuser")   = Ok BootstrapSuperuser
readInstaller _ (JString "managedAdministrator") = Ok ManagedAdministrator
readInstaller at _ = nonCanonical at "not an installer: \"bootstrapSuperuser\" or \"managedAdministrator\""

-- The plan-advice switch: "off" or "on".
readAdvice : JsonPath -> Json -> Reading PlanAdvice
readAdvice _ (JString "off") = Ok PlanAdviceOff
readAdvice _ (JString "on")  = Ok PlanAdviceOn
readAdvice at _ = nonCanonical at "not a plan-advice switch: \"off\" or \"on\""

-- An installation's members beside its input, each read at its path, then its input.
installedWith : After -> Nat -> JsonPath -> Json -> Json -> Json -> Json -> Reading Installation
installedWith after i at h raw ins p = do
  hist <- readHistory (at ++ [AtKey "history"]) h
  installer <- readInstaller (at ++ [AtKey "installer"]) ins
  advice <- readAdvice (at ++ [AtKey "planAdvice"]) p
  readInput after i (at ++ [AtKey "input"]) hist installer advice raw

-- An installation as every request kind carries it: its history, input, installer and plan-advice switch.
installed : After -> Nat -> JsonPath -> Json -> Reading Installation
installed after i at (JObject [("history", h), ("input", raw), ("installer", ins), ("planAdvice", p)]) =
  installedWith after i at h raw ins p
installed _ _ at _ = nonCanonical at "not an installation: {history, input, installer, planAdvice}"

drafting : After -> Nat -> JsonPath -> Json -> Reading Drafting
drafting after i at (JObject [("folder", f), ("history", h), ("input", raw), ("installer", ins), ("planAdvice", p)]) = do
  folder <- readText (at ++ [AtKey "folder"]) f
  inst <- installedWith after i at h raw ins p
  Ok (MkDrafting inst folder)
drafting _ _ at _ = nonCanonical at "not an installation: {folder, history, input, installer, planAdvice}"

-- The request's body, by its kind (read first: it decides the body's other members).
body : Json -> Reading Request
body (JObject ms) = do
  let at = [AtKey "request"]
  kind <- required at "kind" ms
  case kind of
    JString "generate" => case ms of
      [("installations", is), ("kind", _)] =>
        map Generate (sequenceOf (at ++ [AtKey "installations"]) id installed is)
      _ => nonCanonical at "not a generate request: {installations, kind}"
    JString "migrateNew" => case ms of
      [("authorization", a), ("installations", is), ("kind", _)] => do
        auth <- authorization (at ++ [AtKey "authorization"]) a
        insts <- sequenceOf (at ++ [AtKey "installations"]) (.installation) drafting is
        Ok (MigrateNew insts auth)
      _ => nonCanonical at "not a migrateNew request: {authorization, installations, kind}"
    JString "plan" => case ms of
      [("authorization", a), ("installations", is), ("kind", _)] => do
        auth <- authorization (at ++ [AtKey "authorization"]) a
        insts <- sequenceOf (at ++ [AtKey "installations"]) id installed is
        Ok (Plan insts auth)
      _ => nonCanonical at "not a plan request: {authorization, installations, kind}"
    _ => nonCanonical (at ++ [AtKey "kind"]) "not a request kind (generate, migrateNew or plan)"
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
  NotCanonical u => RequestUnreadable u
  Canonical v => case request v of
    Ok r   => ReadRequest r
    Stop u => RequestUnreadable u
