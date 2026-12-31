||| The engine's answer (format `grizzle.engine.answer`, version 2; its one statement is packages/engine/src/protocol.ts):
||| its data and its one printer. The generated modules, documents, admin modules and reports are maps by their keys,
||| so those sequences are ascending and each key once by construction; the refusals are a non-empty sequence in the pipeline's order (installations by root,
||| each installation's refusals in its passes' order), the same for the same request.
module Grizzle.Compile.Answer

import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Json
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Desc.Ast
import Grizzle.UserName
import Grizzle.Migrate.Auth
import Grizzle.Emit.Client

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

export
documentKindName : DocumentKind -> String
documentKindName Mcp     = "mcp"
documentKindName OpenApi = "openapi"

export
Eq DocumentKind where
  a == b = documentKindName a == documentKindName b

export
Ord DocumentKind where
  compare a b = compare (documentKindName a) (documentKindName b)

||| A document's file, `<kind>/<root>/<name>.json`: its kind, its installation's checked root and its login's declared
||| name.
public export
record DocumentKey where
  constructor MkDocumentKey
  kind : DocumentKind
  root : IdentName
  name : IdentName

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
  modules   : TotalMap ProjectPath ModulePair
  ||| By installation root and login: the browser-safe client module `clients/<root>/<login>.client.g.ts`.
  clients   : TotalMap (IdentName, IdentName) ClientModule
  ||| By file; each value the rendered document text (canonical JSON plus its final newline, rendered once).
  documents : TotalMap DocumentKey String
  ||| By installation root: the text of `admin/<root>.ts`, the installation's deploy statements.
  admin     : TotalMap IdentName String
  ||| By installation root and report name: the text of `reports/<root>/<name>`.
  reports   : TotalMap (IdentName, String) String
  ||| By installation root, for an installation that publishes: the text of `publications/<root>.json`, each publication's
  ||| definition pin (the digest an importer states and GZ1110 compares), so an importer copies its pin from a file.
  publications : TotalMap IdentName String

||| An installation's interface record after a folder: the `grizzle.interface` record's value, or none when it exports
||| nothing.
public export
data Published : Type where
  Exports   : (interfaceRecord : Json) -> Published
  NoExports : Published

||| One installation's draft: unchanged, or a new folder: its files by path (each one path segment, so the map holds each
||| once, ascending), the snapshot after it and its interface record.
public export
data Change : Type where
  Unchanged : Change
  Folder    : (files : TotalMap String String) -> (snapshot : Json) -> Published -> Change

||| Where a refusal stands: a node of an installation's description, by its preorder index (the index of its `{` among
||| every object's in the description's canonical text); a node of an installation's history snapshot, by its path; or
||| an entry of the request's authorization, by its path, which belongs to the whole request.
public export
data AnswerAt : Type where
  AtNode          : (root : Name) -> (node : Nat) -> AnswerAt
  AtSnapshot      : (root : Name) -> JsonPath -> AnswerAt
  AtAuthorization : JsonPath -> AnswerAt
  ||| A node of a crossing's v1 source, by its path under the request's `source`.
  AtSource : JsonPath -> AnswerAt

||| One of the author's mistakes, where it stands.
public export
record Located where
  constructor MkLocated
  at      : AnswerAt
  refusal : Refusal

||| The engine's answer to one request.
public export
data Answer : Type where
  AnswerGenerated  : Outputs -> Answer
  AnswerMigrations : NonEmpty (IdentName, Change) -> Answer
  AnswerPlans      : NonEmpty (IdentName, GenerationVerdict) -> Answer
  AnswerRefused    : NonEmpty Located -> Answer
  AnswerUnreadable : Unreadable -> Answer
  AnswerIce        : Ice -> Answer

natJson : Nat -> Json
natJson n = JInt (natToInteger n)

moduleJson : (ProjectPath, ModulePair) -> Json
moduleJson (m, MkModulePair js dts) =
  JObject [("dts", JString dts), ("js", JString js), ("module", JString m.text)]

||| A document's file text: its value's canonical JSON and the trailing newline every generated file ends in.
public export
documentText : Json -> String
documentText d = printJson d ++ "\n"

-- A document's answer entry: writes the already-rendered document text verbatim (same binding hashed into build.json).
documentJson : (DocumentKey, String) -> Json
documentJson (MkDocumentKey k r n, t) =
  JObject [ ("kind", JString (documentKindName k)), ("name", JString (identNameText n)), ("root", JString (identNameText r))
          , ("text", JString t) ]

atJson : AnswerAt -> Json
atJson (AtNode r n)        = JObject [("kind", JString "node"), ("node", natJson n), ("root", JString r.text)]
atJson (AtSnapshot r p)    =
  JObject [("kind", JString "snapshot"), ("path", JString (printJsonPath p)), ("root", JString r.text)]
atJson (AtAuthorization p) = JObject [("kind", JString "authorization"), ("path", JString (printJsonPath p))]
atJson (AtSource p) = JObject [("kind", JString "source"), ("path", JString (printJsonPath p))]

locatedJson : Located -> Json
locatedJson (MkLocated at refusal) =
  JObject [ ("at", atJson at)
          , ("code", JString (refusalCode refusal))
          , ("message", JString (renderDoc (refusalMessage refusal))) ]

-- A file of one installation: its root and its text (`admin/<root>.ts`, `publications/<root>.json`).
rootTextJson : (IdentName, String) -> Json
rootTextJson (r, t) = JObject [("root", JString (identNameText r)), ("text", JString t)]

reportJson : ((IdentName, String), String) -> Json
reportJson ((r, n), t) = JObject [("name", JString n), ("root", JString (identNameText r)), ("text", JString t)]

clientJson : ((IdentName, IdentName), ClientModule) -> Json
clientJson ((r, l), c) = JObject [("login", JString (identNameText l)), ("root", JString (identNameText r)), ("text", JString c.source)]

publishedJson : Published -> Json
publishedJson (Exports r) = JObject [("kind", JString "exports"), ("record", r)]
publishedJson NoExports   = JObject [("kind", JString "none")]

changeJson : Change -> Json
changeJson Unchanged = JObject [("kind", JString "unchanged")]
changeJson (Folder fs snap pub) =
  JObject [ ("files", JArray (map (\(p, t) => JObject [("path", JString p), ("text", JString t)]) (mapToList fs)))
          , ("interface", publishedJson pub)
          , ("kind", JString "folder")
          , ("snapshot", snap) ]

-- A conflict between two generations: its facts, and the words every refusal naming it says.
conflictJson : BesideConflict -> Json
conflictJson c@(BesideNotRobust r) =
  JObject [("kind", JString "notRobust"), ("message", JString (renderDoc (besideDoc c))), ("relation", JString r)]
conflictJson c@(BesideRowCycle rs) =
  JObject [ ("kind", JString "rowCycle"), ("message", JString (renderDoc (besideDoc c)))
          , ("relations", JArray (map JString (neToList rs))) ]
conflictJson c@(BesideSchemaMoved f t) =
  JObject [ ("from", JString f), ("kind", JString "schemaMoved")
          , ("message", JString (renderDoc (besideDoc c))), ("to", JString t) ]
conflictJson c@(BesideColumnRenamed r f t) =
  JObject [ ("from", JString f), ("kind", JString "columnRenamed")
          , ("message", JString (renderDoc (besideDoc c))), ("relation", JString r), ("to", JString t) ]

verdictJson : GenerationVerdict -> Json
verdictJson VerdictFirst = JObject [("kind", JString "first")]
verdictJson (VerdictBeside n) = JObject [("committed", natJson n), ("kind", JString "beside")]
verdictJson (VerdictRetiring n cs) =
  JObject [ ("committed", natJson n), ("conflicts", JArray (map conflictJson (neToList cs)))
          , ("kind", JString "retiring") ]

answerJson : Answer -> Json
answerJson (AnswerGenerated (MkOutputs ms cs ds as rs ps)) =
  JObject [ ("admin", JArray (map rootTextJson (mapToList as)))
          , ("clients", JArray (map clientJson (mapToList cs)))
          , ("documents", JArray (map documentJson (mapToList ds)))
          , ("kind", JString "generated")
          , ("modules", JArray (map moduleJson (mapToList ms)))
          , ("publications", JArray (map rootTextJson (mapToList ps)))
          , ("reports", JArray (map reportJson (mapToList rs))) ]
answerJson (AnswerMigrations (MkNonEmpty m ms)) =
  JObject [ ("kind", JString "migrations")
          , ("migrations", JArray (map (\(r, c) => JObject [("change", changeJson c), ("root", JString (identNameText r))]) (m :: ms))) ]
answerJson (AnswerPlans (MkNonEmpty p ps)) =
  JObject [ ("kind", JString "plans")
          , ("plans", JArray (map (\(r, v) => JObject [("root", JString (identNameText r)), ("verdict", verdictJson v)]) (p :: ps))) ]
answerJson (AnswerRefused (MkNonEmpty r rs)) =
  JObject [("kind", JString "refused"), ("refusals", JArray (map locatedJson (r :: rs)))]
answerJson (AnswerUnreadable (MkUnreadable code path message)) =
  JObject [ ("code", JString (readCodeText code))
          , ("kind", JString "unreadable")
          , ("message", JString message)
          , ("path", JString (printJsonPath path)) ]
answerJson (AnswerIce ice) =
  JObject [("kind", JString "ice"), ("message", JString (renderDoc (iceDoc ice)))]

||| The answer's line (without its newline): one canonical JSON text of `grizzle.engine.answer` version 2.
export
printAnswer : Answer -> String
printAnswer a = printJson (JObject [ ("answer", answerJson a)
                                   , ("format", JString "grizzle.engine.answer")
                                   , ("version", JInt 2) ])
