||| An installation's login data files: each login's data file, `<name>.json`, the data half of its generated module (its login
||| and its programs, the statements and refusals the runtime and the edge serve), printed from the one lowering's values
||| (Emit.Codecs' LoginSpec and ProgramSpec), never from a second program representation.
module Grizzle.Emit.LoginData

import Data.List
import Data.List1
import Data.Fin
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Json
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.Print
import Grizzle.Program
import Grizzle.Emit.Contract
import Grizzle.Emit.Codecs
import Grizzle.Emit.TsAst

%default total

jstr : String -> Json
jstr = JString

prepared : PreparedSpec ev k root -> Json
prepared sp = JObject [("statement", statementJson sp.statement)]

cardinalityJson : Cardinality -> Json
cardinalityJson One = jstr "One"
cardinalityJson Many = jstr "Many"
cardinalityJson AtLeastOne = jstr "AtLeastOne"

formJson : PageSpec ev k -> Json
formJson (KeysetSpec f a _) = JObject [("tag", jstr "Keyset"), ("first", prepared f), ("after", prepared a)]
formJson (BidirectionalSpec f a l b _) =
  JObject [("tag", jstr "Bidirectional"), ("first", prepared f), ("after", prepared a), ("last", prepared l), ("before", prepared b)]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
formJson (PositionedSpec at _ _ _) = JObject [("tag", jstr "Positioned"), ("at", prepared at)]
=======
formJson (PositionedSpec at) = JObject [("tag", jstr "Positioned"), ("at", prepared at)]
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
formJson (PositionedSpec at) = JObject [("tag", jstr "Positioned"), ("at", prepared at)]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
formJson (PositionedSpec at) = JObject [("tag", jstr "Positioned"), ("at", prepared at)]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

violatingJson : ViolatingSpec ev k -> Json
violatingJson ViolatingFromDetail = JObject [("tag", jstr "Detail")]
violatingJson (ViolatingFromRead sp) = JObject [("tag", jstr "Read"), ("prepared", prepared sp)]

refusalJson : RefusalSpec ev k -> Json
refusalJson r =
  JObject [ ("sqlstate", jstr (pack (sqlstateChars r.sqlstate))), ("constraint", jstr r.constraintName), ("id", jstr r.constraintId)
          , ("key", JArray (map (jstr . keyText . fst) (forget r.key))), ("violating", violatingJson r.violating) ]

stagingTableJson : CopySpec k -> Json
stagingTableJson c = JObject [("copy", jstr (copyText c.table)), ("columns", stagingTableColumnsJson c.table)]

||| A write's or load's lock footprint: `{ fixed, perRow: [{ input, entries }] }`, each relation input by its name.
footprintJson : (ms : List InputMember) -> CallFootprint (length ms) -> Json
footprintJson ms fp =
  JObject [ ("fixed", JInt (natToInteger fp.fixed))
          , ("perRow", JArray (map (\(i, n) => JObject [("input", jstr (keyText (memberName (index' ms i)))), ("entries", JInt (natToInteger n))]) fp.perRow)) ]

header : String -> (ProgramSpec ev) -> List (String, Json)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
header tag p = [("tag", jstr tag), ("name", jstr (exportName p)), ("roles", JArray (map (\r => jstr r.userNameText) (mapKeys p.roles)))
=======
header tag p = [("tag", jstr tag), ("name", jstr (exportName p)), ("roles", JArray (map jstr (mapKeys p.roles)))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
header tag p = [("tag", jstr tag), ("name", jstr (exportName p)), ("roles", JArray (map jstr (mapKeys p.roles)))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
               , ("patterns", JArray (map (\(c, path) => JObject [("constraint", jstr c), ("path", JArray (map jstr (forget path)))]) (inputPatterns p.input)))]

||| A program's JSON in its login's data file, by its case: a read's statement and cardinality, a page's statements, a write's calls (one a
||| role) and refusals, a load's staging tables, calls and refusals.
-- A read's or page's gate: none, or the statement its call runs after the prologue.
gateJson : CallGate ev -> Json
gateJson Ungated = JObject [("tag", JString "Ungated")]
gateJson (GatedBy s) = JObject [("tag", JString "Gated"), ("statement", statementJson s)]

-- A nested read's children as JSON, each its name, cardinality, statement and own children.
childrenJson : List (ChildSpec ev k) -> List Json
childrenJson [] = []
childrenJson (MkChildSpec key c csp _ grand :: rest) =
  JObject [ ("name", JString (keyText key)), ("cardinality", cardinalityJson c), ("prepared", prepared csp)
          , ("children", JArray (childrenJson grand)) ] :: childrenJson rest

export
programJson : (ProgramSpec ev) -> Json
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
programJson p@(MkProgramSpec _ _ _ _ _ _ _ (ReadCase card sp kids) _ g) =
  JObject (header "Read" p ++ [("prepared", prepared sp), ("gate", gateJson g), ("cardinality", cardinalityJson card), ("children", JArray (childrenJson kids))])
programJson p@(MkProgramSpec _ _ _ _ _ _ _ (RoleReadCase card) calls g) =
  JObject (header "RoleRead" p ++ [ ("calls", JObject (map (\(r, sp) => (r, prepared sp)) (mapToList calls)))
                                  , ("gate", gateJson g), ("cardinality", cardinalityJson card) ])
programJson p@(MkProgramSpec _ _ _ _ _ _ _ (PageCase f) _ g) = JObject (header "Page" p ++ [("form", formJson f), ("gate", gateJson g)])
programJson p@(MkProgramSpec _ _ _ _ _ _ _ (WriteCase rs bs fp) calls _) =
  JObject (header "Write" p ++ [ ("calls", JObject (map (\(r, sp) => (r, prepared sp)) (mapToList calls)))
                               , ("refusals", JArray (map refusalJson rs)), ("footprint", footprintJson p.input fp) ])
programJson p@(MkProgramSpec _ _ _ _ _ _ _ (LoadCase cs rs fp) calls _) =
  JObject (header "Load" p ++ [ ("stagingTables", JArray (map stagingTableJson (forget cs)))
                              , ("calls", JObject (map (\(r, a) => (r, JObject [("statement", statementJson a.statement)])) (mapToList calls)))
                              , ("refusals", JArray (map refusalJson rs)), ("footprint", footprintJson p.input fp) ])
programJson p@(MkProgramSpec _ _ _ _ _ _ _ (SnapshotCase bs) _ _) =
=======
programJson p@(MkProgramSpec _ _ _ _ _ _ _ (ReadCase card sp kids) _ g _) =
  JObject (header "Read" p ++ [("prepared", prepared sp), ("gate", gateJson g), ("cardinality", cardinalityJson card), ("children", JArray (childrenJson kids))])
programJson p@(MkProgramSpec _ _ _ _ _ _ _ (RoleReadCase card) calls g _) =
  JObject (header "RoleRead" p ++ [ ("calls", JObject (map (\(r, sp) => (r.userNameText, prepared sp)) (mapToList calls)))
                                  , ("gate", gateJson g), ("cardinality", cardinalityJson card) ])
programJson p@(MkProgramSpec _ _ _ _ _ _ _ (PageCase f) _ g _) = JObject (header "Page" p ++ [("form", formJson f), ("gate", gateJson g)])
<<<<<<< a76059a9bd4809c00233b3a36df8e8d6878aec07:.jjconflict-side-0/compiler/lower/src/Grizzle/Emit/LoginData.idr
programJson p@(MkProgramSpec _ _ _ _ _ _ _ (WriteCase rs bs fp _) calls _ _) =
  JObject (header "Write" p ++ [ ("calls", JObject (map (\(r, sp) => (r, prepared sp)) (mapToList calls)))
=======
programJson p@(MkProgramSpec _ _ _ _ _ _ _ (WriteCase rs bs fp) calls _ _) =
  JObject (header "Write" p ++ [ ("calls", JObject (map (\(r, sp) => (r.userNameText, prepared sp)) (mapToList calls)))
>>>>>>> 80974e9f6c25ef7bfde492b5e5e32d3c6f16d2ed:compiler/lower/src/Grizzle/Emit/LoginData.idr
                               , ("refusals", JArray (map refusalJson rs)), ("footprint", footprintJson p.input fp) ])
programJson p@(MkProgramSpec _ _ _ _ _ _ _ (LoadCase cs rs fp _) calls _ _) =
  JObject (header "Load" p ++ [ ("stagingTables", JArray (map stagingTableJson (forget cs)))
<<<<<<< a76059a9bd4809c00233b3a36df8e8d6878aec07:.jjconflict-side-0/compiler/lower/src/Grizzle/Emit/LoginData.idr
                              , ("calls", JObject (map (\(r, sp) => (r, prepared sp)) (mapToList calls)))
=======
                              , ("calls", JObject (map (\(r, a) => (r.userNameText, JObject [("statement", statementJson a.statement)])) (mapToList calls)))
>>>>>>> 80974e9f6c25ef7bfde492b5e5e32d3c6f16d2ed:compiler/lower/src/Grizzle/Emit/LoginData.idr
                              , ("refusals", JArray (map refusalJson rs)), ("footprint", footprintJson p.input fp) ])
programJson p@(MkProgramSpec _ _ _ _ _ _ _ (SnapshotCase bs) _ _ _) =
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
programJson p@(MkProgramSpec _ _ _ _ _ _ _ (ReadCase card sp kids) _ g _) =
  JObject (header "Read" p ++ [("prepared", prepared sp), ("gate", gateJson g), ("cardinality", cardinalityJson card), ("children", JArray (childrenJson kids))])
programJson p@(MkProgramSpec _ _ _ _ _ _ _ (RoleReadCase card) calls g _) =
  JObject (header "RoleRead" p ++ [ ("calls", JObject (map (\(r, sp) => (r, prepared sp)) (mapToList calls)))
                                  , ("gate", gateJson g), ("cardinality", cardinalityJson card) ])
programJson p@(MkProgramSpec _ _ _ _ _ _ _ (PageCase f) _ g _) = JObject (header "Page" p ++ [("form", formJson f), ("gate", gateJson g)])
programJson p@(MkProgramSpec _ _ _ _ _ _ _ (WriteCase rs bs fp _) calls _ _) =
  JObject (header "Write" p ++ [ ("calls", JObject (map (\(r, sp) => (r, prepared sp)) (mapToList calls)))
                               , ("refusals", JArray (map refusalJson rs)), ("footprint", footprintJson p.input fp) ])
programJson p@(MkProgramSpec _ _ _ _ _ _ _ (LoadCase cs rs fp) calls _ _) =
  JObject (header "Load" p ++ [ ("stagingTables", JArray (map stagingTableJson (forget cs)))
                              , ("calls", JObject (map (\(r, a) => (r, JObject [("statement", statementJson a.statement)])) (mapToList calls)))
                              , ("refusals", JArray (map refusalJson rs)), ("footprint", footprintJson p.input fp) ])
programJson p@(MkProgramSpec _ _ _ _ _ _ _ (SnapshotCase bs) _ _ _) =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  JObject (header "Snapshot" p ++ [("bodies", JArray (map body (forget bs)))])
  where
    body : BodySpec ev k -> Json
    body b = JObject [ ("name", JString (keyText b.bodyKey)), ("cardinality", cardinalityJson b.cardinality), ("children", JArray (childrenJson b.children))
                     , ("prepared", prepared b.prepared) ]

||| An installation's login data files, one a login: its declared name (its file `<name>.json`) and its JSON, its
||| login (Emit.Contract.loginJson, the members the module prints) and the programs it serves.
export
loginDataFiles : List (LoginSpec, List (ProgramSpec ev)) -> List (String, Json)
loginDataFiles = map (\(l, ps) => (loginExport l, JObject [("login", loginJson l.login), ("programs", JArray (map programJson ps))]))
