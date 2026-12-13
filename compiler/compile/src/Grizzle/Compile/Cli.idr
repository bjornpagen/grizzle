||| The engine's protocol (docs/engine.md, formats `grizzle.engine.request` and `grizzle.engine.answer`, version 1):
||| one request line read to a `Request`, one `Answer` written as its line. The engine takes no argument; every request
||| is one canonical JSON text (docs/desc.md section 1) and every answer is one too.
|||
||| Reading is one pass, left to right in the order of the text, and names the first offending node by its JSON path
||| from the line's root: a line that is not the canonical text of one JSON value (Grizzle.Json's readCanonical: UTF-8,
||| NFC strings, ASCII member names in ascending order, no whitespace), or not exactly the request's shape, is
||| `NonCanonical` (GZ0001); an unknown `format` or `version` is `UnknownFormat` (GZ0002). Each installation
||| is read in its members' order, `history` then `input`, and its input is decoded by `Grizzle.Desc.Decode` where it
||| stands, so the installations' order by root is checked after each one is read and the pipeline decodes nothing.
module Grizzle.Compile.Cli

import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Base.Bytes
import Grizzle.Types
import Grizzle.Json
import Grizzle.Encoding.Nfc
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Desc.Ast
import Grizzle.Desc.Decode
import Grizzle.Desc.Encode

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- The request

||| An installation's history: no folder `migrations/<root>/` yet, or the value of its committed `snapshot.json`
||| (the engine's own format, read by the pipeline; its strings NFC and its member names ASCII, as the line's).
public export
data History : Type where
  Fresh     : History
  Installed : (snapshot : Json) -> History

||| One installation of a request, at its position in the request's sequence.
public export
record Installation where
  constructor MkInstallation
  ||| Its position in `request.installations`, the index of every path that names a node of it.
  ordinal : Nat
  history : History
  ||| Its CompileInput as Grizzle.Desc.Decode read it.
  input   : CompileInput

||| A request of the protocol. `generate` is its one kind: every installation the project declares, ascending by
||| root, each once.
public export
data Request : Type where
  Generate : NonEmpty Installation -> Request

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

installationPath : Nat -> JsonPath
installationPath i = [AtKey "request", AtKey "installations", AtIndex i]

||| The path of an installation's `input`, the prefix of every path into its CompileInput.
export
inputPath : Installation -> JsonPath
inputPath i = installationPath i.ordinal ++ [AtKey "input"]

||| The path of an installation's committed snapshot, under which a snapshot that does not read is named.
export
snapshotPath : Installation -> JsonPath
snapshotPath i = installationPath i.ordinal ++ [AtKey "history", AtKey "snapshot"]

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
-- other members, and is refused for its format (GZ0002). A `format` that is no NFC string, or a `version` that is no
-- integer, is no request of any version (GZ0001).
envelope : List (String, Json) -> Reading ()
envelope ms = do
  format <- required [] "format" ms
  case format of
    JString "grizzle.engine.request" => Ok ()
    JString f =>
      if isNfc f then unknownFormat [AtKey "format"] "not the format grizzle.engine.request"
                 else nonCanonical [AtKey "format"] "a string not in NFC"
    _ => nonCanonical [AtKey "format"] "not a string"
  version <- required [] "version" ms
  case version of
    JInt 1 => Ok ()
    JInt _ => unknownFormat [AtKey "version"] "not version 1 of grizzle.engine.request"
    _      => nonCanonical [AtKey "version"] "not an integer"

history : JsonPath -> Json -> Reading History
history at (JObject [("kind", JString "fresh")]) = Ok Fresh
history at (JObject [("kind", JString "installed"), ("snapshot", snapshot)]) = Ok (Installed snapshot)
history at (JObject (("kind", _) :: _)) =
  nonCanonical (at ++ [AtKey "kind"]) "not a history: {kind: fresh} or {kind: installed, snapshot}"
history at _ = nonCanonical at "not a history: {kind: fresh} or {kind: installed, snapshot}"

-- Where the installations' order stands: before the first, no root to follow; after one, its root.
data After : Type where
  First   : After
  AfterOf : String -> After

follows : After -> String -> Bool
follows First       _ = True
follows (AfterOf b) r = b < r

-- An input's root as its text stands (`input.description.root`), read before the input is decoded: the root is the
-- first node of the description, so an installation out of order is named there, before any later node of its input.
rawRoot : Json -> Lookup String
rawRoot (JObject ms) = case member descriptionMember ms of
  Found (JObject ds) => case member "root" ds of
    Found (JString r) => Found r
    _                 => Missing
  _ => Missing
rawRoot _ = Missing

-- An installation, its members in the order of the text: `history`, then `input`; the input's root is held against
-- the installation before it, then the input decoded where it stands.
installation : After -> Nat -> Json -> Reading Installation
installation after i (JObject ms) = do
  let at = installationPath i
  exactly at ["history", "input"] ms
  h <- required at "history" ms >>= history (at ++ [AtKey "history"])
  raw <- required at "input" ms
  case rawRoot raw of
    Found r =>
      if follows after r then Ok ()
        else nonCanonical (at ++ [AtKey "input", AtKey descriptionMember, AtKey "root"])
               "installations not ascending by root, each root once"
    Missing => Ok ()
  case decodeDesc raw of
    NotDecoded (MkUnreadable code path message) =>
      Stop (MkUnreadable code (at ++ [AtKey "input"] ++ path) message)
    Decoded input => Ok (MkInstallation i h input)
installation _ i _ = nonCanonical (installationPath i) "not an object"

-- The installations in the order of the text, each after the one before it by root, each root once.
installations : Nat -> After -> List Json -> Reading (List Installation)
installations _ _     []        = Ok []
installations i after (x :: xs) = do
  one <- installation after i x
  rest <- installations (S i) (AfterOf (installationRoot one)) xs
  Ok (one :: rest)

request : Json -> Reading Request
request (JObject ms) = do
  envelope ms
  exactly [] ["format", "request", "version"] ms
  r <- required [] "request" ms
  let at = [AtKey "request"]
  case r of
    JObject rs => do
      exactly at ["installations", "kind"] rs
      list <- required at "installations" rs
      let listAt = at ++ [AtKey "installations"]
      insts <- case list of
        JArray (x :: xs) => do
          first <- installation First 0 x
          rest <- installations 1 (AfterOf (installationRoot first)) xs
          Ok (MkNonEmpty first rest)
        JArray [] => nonCanonical listAt "no installation"
        _         => nonCanonical listAt "not an array"
      kind <- required at "kind" rs
      case kind of
        JString "generate" => Ok (Generate insts)
        _ => nonCanonical (at ++ [AtKey "kind"]) "not a request kind (generate)"
    _ => nonCanonical at "not an object"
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
