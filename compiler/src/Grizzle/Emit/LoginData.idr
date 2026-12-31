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
formJson (PositionedSpec at) = JObject [("tag", jstr "Positioned"), ("at", prepared at)]

violatingJson : ViolatingSpec ev k -> Json
violatingJson (ViolatingColumn q) = JObject [("tag", jstr "Column"), ("schema", jstr q.schema.schemaText), ("table", jstr q.name.userNameText)]
violatingJson (ViolatingPeriod q) = JObject [("tag", jstr "Period"), ("schema", jstr q.schema.schemaText)]
violatingJson ViolatingFromDetail = JObject [("tag", jstr "Detail")]
violatingJson (ViolatingFromRead sp) = JObject [("tag", jstr "Read"), ("prepared", prepared sp)]

refusalJson : RefusalSpec ev k -> Json
refusalJson r =
  JObject [ ("sqlstate", jstr (pack (sqlstateChars r.sqlstate))), ("constraint", jstr r.constraintName), ("id", jstr r.constraintId)
          , ("key", JArray (map (jstr . keyText . fst) (forget r.key))), ("violating", violatingJson r.violating) ]

stagingTableJson : CopySpec k -> Json
stagingTableJson c = JObject [("copy", jstr (copyText c.table)), ("columns", stagingTableColumnsJson c.table)]

footprintGroupSourceJson : (ms : List InputMember) -> CallFootprintSource (length ms) -> Json
footprintGroupSourceJson ms s =
  JObject [ ("input", jstr (keyText (memberName (index' ms s.input))))
          , ("fields", JArray (map (jstr . keyText) (neToList s.fields))) ]

||| A write's or load's lock footprint: `{ fixed, perRow: [{ input, entries }], groups?: [[{ input, fields }]] }`, each relation input by its name.
footprintJson : (ms : List InputMember) -> CallFootprint (length ms) -> Json
footprintJson ms fp =
  JObject ( [ ("fixed", JInt (natToInteger fp.fixed))
            , ("perRow", JArray (map (\(i, n) => JObject [("input", jstr (keyText (memberName (index' ms i)))), ("entries", JInt (natToInteger n))]) fp.perRow)) ]
            ++ (if isNil fp.groups then []
                else [("groups", JArray (map (\g => JArray (map (footprintGroupSourceJson ms) (neToList g))) fp.groups))]) )

header : String -> (ProgramSpec ev) -> List (String, Json)
header tag p = [("tag", jstr tag), ("name", jstr (exportName p)), ("roles", JArray (map (\r => jstr r.userNameText) (roleNames p)))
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
programJson p = case p.shape of
  ReadCase card sp kids _ =>
    JObject (header "Read" p ++ [("prepared", prepared sp), ("gate", gateJson p.gate), ("cardinality", cardinalityJson card), ("children", JArray (childrenJson kids))])
  RoleReadCase card calls =>
    JObject (header "RoleRead" p ++ [ ("calls", JObject (map (\(r, sp) => (r.userNameText, prepared sp)) (mapToList calls)))
                                    , ("gate", gateJson p.gate), ("cardinality", cardinalityJson card) ])
  PageCase f kids _ =>
    JObject (header "Page" p ++ [("form", formJson f), ("gate", gateJson p.gate), ("children", JArray (childrenJson kids))])
  WriteCase rs bs fp _ _ calls =>
    JObject (header "Write" p ++ [ ("calls", JObject (map (\(r, sp) => (r.userNameText, prepared sp)) (mapToList calls)))
                                 , ("refusals", JArray (map refusalJson rs)), ("footprint", footprintJson p.input fp) ])
  LoadCase cs rs fp _ calls =>
    JObject (header "Load" p ++ [ ("stagingTables", JArray (map stagingTableJson (forget cs)))
                                , ("calls", JObject (map (\(r, sp) => (r.userNameText, prepared sp)) (mapToList calls)))
                                , ("refusals", JArray (map refusalJson rs)), ("footprint", footprintJson p.input fp) ])
  SnapshotCase bs _ =>
    JObject (header "Snapshot" p ++ [("bodies", JArray (map body (forget bs)))])
  RoleSnapshotCase _ calls =>
    JObject (header "RoleSnapshot" p ++ [("calls", JObject (map (\(r, bs) => (r.userNameText, JArray (map body (forget bs)))) (mapToList calls)))])
  where
    body : BodySpec ev k -> Json
    body b = JObject [ ("name", JString (keyText b.bodyKey)), ("cardinality", cardinalityJson b.cardinality), ("children", JArray (childrenJson b.children))
                     , ("prepared", prepared b.prepared) ]

||| An installation's login data files, one a login: its declared name (its file `<name>.json`) and its JSON, its
||| login (Emit.Contract.loginJson, the members the module prints) and the programs it serves.
export
loginDataFiles : List (LoginSpec, List (ProgramSpec ev)) -> List (String, Json)
loginDataFiles = map (\(l, ps) => (loginExport l, JObject [("login", loginJson l.login), ("programs", JArray (map programJson ps))]))
