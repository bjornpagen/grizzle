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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Grizzle.Desc.Ast
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Grizzle.Desc.Ast
import Grizzle.UserName
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.Desc.Ast
import Grizzle.UserName
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Desc.Ast
import Grizzle.UserName
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| A document's file, `<kind>/<root>/<name>.json`: its kind, its installation's root and its login.
=======
||| A document's file, `<kind>/<root>/<name>.json`: its kind, its installation's checked root and its login's declared
||| name.
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
||| A document's file, `<kind>/<root>/<name>.json`: its kind, its installation's checked root and its login's declared
||| name.
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
||| A document's file, `<kind>/<root>/<name>.json`: its kind, its installation's checked root and its login's declared
||| name.
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
public export
record DocumentKey where
  constructor MkDocumentKey
  kind : DocumentKind
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  root : String
  name : String
=======
  root : UserName
  name : UserName
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  root : UserName
  name : UserName
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  root : UserName
  name : UserName
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  modules   : TotalMap String ModulePair
=======
  modules   : TotalMap ProjectPath ModulePair
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
  ||| By file; each value the document, a JSON value printed canonically with its final newline.
  documents : TotalMap DocumentKey Json
  ||| By installation root: the text of `admin/<root>.ts`, the installation's deploy statements.
  admin     : TotalMap String String
  ||| By installation root and report name: the text of `reports/<root>/<name>`.
  reports   : TotalMap (String, String) String
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
  ||| By installation root, for an installation that publishes: the text of `publications/<root>.json`, each publication's
  ||| definition pin (the digest an importer states and GZ1110 compares), so an importer copies its pin from a file.
  publications : TotalMap String String
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  modules   : TotalMap ProjectPath ModulePair
  ||| By file; each value the document, a JSON value printed canonically with its final newline.
  documents : TotalMap DocumentKey Json
  ||| By installation root: the text of `admin/<root>.ts`, the installation's deploy statements.
  admin     : TotalMap UserName String
  ||| By installation root and report name: the text of `reports/<root>/<name>`.
  reports   : TotalMap (UserName, String) String
  ||| By installation root, for an installation that publishes: the text of `publications/<root>.json`, each publication's
  ||| definition pin (the digest an importer states and GZ1110 compares), so an importer copies its pin from a file.
  publications : TotalMap UserName String
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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

||| Where a refusal stands: a node of an installation's description, by its preorder index (the index of its `{` among
||| every object's in the description's canonical text); a node of an installation's history snapshot, by its path; or
||| an entry of the request's authorization, by its path, which belongs to the whole request.
public export
data AnswerAt : Type where
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  AtNode          : (root : String) -> (node : Nat) -> AnswerAt
  AtSnapshot      : (root : String) -> JsonPath -> AnswerAt
  AtAuthorization : JsonPath -> AnswerAt
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
  ||| A node of a crossing's v1 source, by its path under the request's `source`.
  AtSource : JsonPath -> AnswerAt
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  AtNode          : (root : Name) -> (node : Nat) -> AnswerAt
  AtSnapshot      : (root : Name) -> JsonPath -> AnswerAt
  AtAuthorization : JsonPath -> AnswerAt
  ||| A node of a crossing's v1 source, by its path under the request's `source`.
  AtSource : JsonPath -> AnswerAt
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
  AnswerMigrations : NonEmpty (String, Change) -> Answer
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  AnswerMigrations : NonEmpty (UserName, Change) -> Answer
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  AnswerMigrations : NonEmpty (UserName, Change) -> Answer
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  AnswerMigrations : NonEmpty (UserName, Change) -> Answer
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  AnswerRefused    : NonEmpty Located -> Answer
  AnswerUnreadable : Unreadable -> Answer
  AnswerIce        : Ice -> Answer

natJson : Nat -> Json
natJson n = JInt (natToInteger n)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
moduleJson : (String, ModulePair) -> Json
moduleJson (m, MkModulePair js dts) =
  JObject [("dts", JString dts), ("js", JString js), ("module", JString m)]
=======
moduleJson : (ProjectPath, ModulePair) -> Json
moduleJson (m, MkModulePair js dts) =
  JObject [("dts", JString dts), ("js", JString js), ("module", JString m.text)]
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
moduleJson : (ProjectPath, ModulePair) -> Json
moduleJson (m, MkModulePair js dts) =
  JObject [("dts", JString dts), ("js", JString js), ("module", JString m.text)]
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
moduleJson : (ProjectPath, ModulePair) -> Json
moduleJson (m, MkModulePair js dts) =
  JObject [("dts", JString dts), ("js", JString js), ("module", JString m.text)]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
moduleJson : (ProjectPath, ModulePair) -> Json
moduleJson (m, MkModulePair js dts) =
  JObject [("dts", JString dts), ("js", JString js), ("module", JString m.text)]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- A document's file text: its value's canonical text and the newline every generated file ends in.
documentJson : (DocumentKey, Json) -> Json
documentJson (MkDocumentKey k r n, d) =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  JObject [ ("kind", JString (documentKindName k)), ("name", JString n), ("root", JString r)
          , ("text", JString (printJson d ++ "\n")) ]

atJson : AnswerAt -> Json
atJson (AtNode r n)        = JObject [("kind", JString "node"), ("node", natJson n), ("root", JString r)]
atJson (AtSnapshot r p)    =
  JObject [("kind", JString "snapshot"), ("path", JString (printJsonPath p)), ("root", JString r)]
atJson (AtAuthorization p) = JObject [("kind", JString "authorization"), ("path", JString (printJsonPath p))]
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
atJson (AtSource p) = JObject [("kind", JString "source"), ("path", JString (printJsonPath p))]
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  JObject [ ("kind", JString (documentKindName k)), ("name", JString (userNameText n)), ("root", JString (userNameText r))
          , ("text", JString (printJson d ++ "\n")) ]

atJson : AnswerAt -> Json
atJson (AtNode r n)        = JObject [("kind", JString "node"), ("node", natJson n), ("root", JString r.text)]
atJson (AtSnapshot r p)    =
  JObject [("kind", JString "snapshot"), ("path", JString (printJsonPath p)), ("root", JString r.text)]
atJson (AtAuthorization p) = JObject [("kind", JString "authorization"), ("path", JString (printJsonPath p))]
atJson (AtSource p) = JObject [("kind", JString "source"), ("path", JString (printJsonPath p))]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

locatedJson : Located -> Json
locatedJson (MkLocated at refusal) =
  JObject [ ("at", atJson at)
          , ("code", JString (refusalCode refusal))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
          , ("message", JString (formatRefusal refusal)) ]

adminJson : (String, String) -> Json
adminJson (r, t) = JObject [("root", JString r), ("text", JString t)]
=======
          , ("message", JString (renderDoc (refusalMessage refusal))) ]

-- A file of one installation: its root and its text (`admin/<root>.ts`, `publications/<root>.json`).
rootTextJson : (String, String) -> Json
rootTextJson (r, t) = JObject [("root", JString r), ("text", JString t)]
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9

reportJson : ((String, String), String) -> Json
reportJson ((r, n), t) = JObject [("name", JString n), ("root", JString r), ("text", JString t)]

<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
answerJson : Answer -> Json
answerJson (AnswerGenerated (MkOutputs ms ds as rs)) =
  JObject [ ("admin", JArray (map adminJson (mapToList as)))
          , ("documents", JArray (map documentJson (mapToList ds)))
          , ("kind", JString "generated")
          , ("modules", JArray (map moduleJson (mapToList ms)))
          , ("reports", JArray (map reportJson (mapToList rs))) ]
=======
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
          , ("message", JString (renderDoc (refusalMessage refusal))) ]

-- A file of one installation: its root and its text (`admin/<root>.ts`, `publications/<root>.json`).
rootTextJson : (UserName, String) -> Json
rootTextJson (r, t) = JObject [("root", JString (userNameText r)), ("text", JString t)]

reportJson : ((UserName, String), String) -> Json
reportJson ((r, n), t) = JObject [("name", JString n), ("root", JString (userNameText r)), ("text", JString t)]

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

answerJson : Answer -> Json
answerJson (AnswerGenerated (MkOutputs ms ds as rs ps)) =
  JObject [ ("admin", JArray (map rootTextJson (mapToList as)))
          , ("documents", JArray (map documentJson (mapToList ds)))
          , ("kind", JString "generated")
          , ("modules", JArray (map moduleJson (mapToList ms)))
          , ("publications", JArray (map rootTextJson (mapToList ps)))
          , ("reports", JArray (map reportJson (mapToList rs))) ]
answerJson (AnswerMigrations (MkNonEmpty m ms)) =
  JObject [ ("kind", JString "migrations")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
          , ("migrations", JArray (map (\(r, c) => JObject [("change", changeJson c), ("root", JString r)]) (m :: ms))) ]
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
          , ("migrations", JArray (map (\(r, c) => JObject [("change", changeJson c), ("root", JString (userNameText r))]) (m :: ms))) ]
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
          , ("migrations", JArray (map (\(r, c) => JObject [("change", changeJson c), ("root", JString (userNameText r))]) (m :: ms))) ]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
          , ("migrations", JArray (map (\(r, c) => JObject [("change", changeJson c), ("root", JString (userNameText r))]) (m :: ms))) ]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
answerJson (AnswerRefused (MkNonEmpty r rs)) =
  JObject [("kind", JString "refused"), ("refusals", JArray (map locatedJson (r :: rs)))]
answerJson (AnswerUnreadable (MkUnreadable code path message)) =
  JObject [ ("code", JString (readCodeText code))
          , ("kind", JString "unreadable")
          , ("message", JString message)
          , ("path", JString (printJsonPath path)) ]
answerJson (AnswerIce ice) =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  JObject [("kind", JString "ice"), ("message", JString (formatIce ice))]
=======
  JObject [("kind", JString "ice"), ("message", JString (renderDoc (iceDoc ice)))]
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  JObject [("kind", JString "ice"), ("message", JString (renderDoc (iceDoc ice)))]
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  JObject [("kind", JString "ice"), ("message", JString (renderDoc (iceDoc ice)))]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  JObject [("kind", JString "ice"), ("message", JString (renderDoc (iceDoc ice)))]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| The answer's line (without its newline): one canonical JSON text of `grizzle.engine.answer` version 2.
export
printAnswer : Answer -> String
printAnswer a = printJson (JObject [ ("answer", answerJson a)
                                   , ("format", JString "grizzle.engine.answer")
                                   , ("version", JInt 2) ])
