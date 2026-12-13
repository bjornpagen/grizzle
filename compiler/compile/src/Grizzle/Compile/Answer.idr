||| The engine's answer (docs/engine.md section 3, format `grizzle.engine.answer`, version 1): its data and its one
||| printer. The generated modules and the documents are maps by their keys, so those sequences are ascending and each
||| key once by construction; the refusals are a non-empty sequence in the pipeline's order (installations by root,
||| each installation's refusals in its passes' order), the same for the same request.
module Grizzle.Compile.Answer

import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Json
import Grizzle.Refusal
import Grizzle.Refusal.Format

%default total


||| A schema module's generated pair: the texts of `<m>.g.js` and `<m>.g.d.ts`, one member so half a pair cannot be
||| answered.
public export
record ModulePair where
  constructor MkModulePair
  js  : String
  dts : String

||| The two kinds of document, ordered as their names are ("mcp" before "openapi").
public export
data DocumentKind : Type where
  Mcp     : DocumentKind
  OpenApi : DocumentKind

documentKindName : DocumentKind -> String
documentKindName Mcp     = "mcp"
documentKindName OpenApi = "openapi"

export
Eq DocumentKind where
  a == b = documentKindName a == documentKindName b

export
Ord DocumentKind where
  compare a b = compare (documentKindName a) (documentKindName b)

||| A document's file, `<kind>/<root>/<name>.json`: its kind, its installation's root and its login.
public export
record DocumentKey where
  constructor MkDocumentKey
  kind : DocumentKind
  root : String
  name : String

export
Eq DocumentKey where
  a == b = a.kind == b.kind && a.root == b.root && a.name == b.name

export
Ord DocumentKey where
  compare a b = case compare a.kind b.kind of
    EQ => case compare a.root b.root of
      EQ => compare a.name b.name
      o  => o
    o => o

||| Every output of a run. Each is a map by its key, so the answer's lists are ascending, each key once, by
||| construction.
public export
record Outputs where
  constructor MkOutputs
  ||| By schema module, its path from the project root (`<m>.ts`).
  modules   : TotalMap String ModulePair
  ||| By file; each value the document, a JSON value printed canonically with its final newline.
  documents : TotalMap DocumentKey Json

||| One of the author's mistakes, at a node of an installation's description by its preorder index (docs/desc.md
||| section 1.10): docs/engine.md v1's `Refusal` (code, root, node, message).
public export
record Located where
  constructor MkLocated
  root    : String
  node    : Nat
  refusal : Refusal

||| The engine's answer to one request.
public export
data Answer : Type where
  AnswerGenerated  : Outputs -> Answer
  AnswerRefused    : NonEmpty Located -> Answer
  AnswerUnreadable : Unreadable -> Answer
  AnswerIce        : Ice -> Answer

natJson : Nat -> Json
natJson n = JInt (natToInteger n)

moduleJson : (String, ModulePair) -> Json
moduleJson (m, MkModulePair js dts) =
  JObject [("dts", JString dts), ("js", JString js), ("module", JString m)]

-- A document's file text: its value's canonical text and the newline every generated file ends in (section 3).
documentJson : (DocumentKey, Json) -> Json
documentJson (MkDocumentKey k r n, d) =
  JObject [ ("kind", JString (documentKindName k)), ("name", JString n), ("root", JString r)
          , ("text", JString (printJson d ++ "\n")) ]

locatedJson : Located -> Json
locatedJson (MkLocated root node refusal) =
  JObject [ ("code", JString (refusalCode refusal))
          , ("message", JString (formatRefusal refusal))
          , ("node", natJson node)
          , ("root", JString root) ]

answerJson : Answer -> Json
answerJson (AnswerGenerated (MkOutputs ms ds)) =
  JObject [ ("documents", JArray (map documentJson (mapToList ds)))
          , ("kind", JString "generated")
          , ("modules", JArray (map moduleJson (mapToList ms))) ]
answerJson (AnswerRefused (MkNonEmpty r rs)) =
  JObject [("kind", JString "refused"), ("refusals", JArray (map locatedJson (r :: rs)))]
answerJson (AnswerUnreadable (MkUnreadable code path message)) =
  JObject [ ("code", JString (readCodeText code))
          , ("kind", JString "unreadable")
          , ("message", JString message)
          , ("path", JString (printJsonPath path)) ]
answerJson (AnswerIce ice) =
  JObject [("kind", JString "ice"), ("message", JString (formatIce ice))]

||| The answer's line (without its newline): one canonical JSON text of `grizzle.engine.answer` version 1.
export
printAnswer : Answer -> String
printAnswer a = printJson (JObject [ ("answer", answerJson a)
                                   , ("format", JString "grizzle.engine.answer")
                                   , ("version", JInt 1) ])
