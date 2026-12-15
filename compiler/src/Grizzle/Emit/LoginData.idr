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
header tag p = [("tag", jstr tag), ("name", jstr (exportName p)), ("roles", JArray (map (\r => jstr r.userNameText) (mapKeys p.roles)))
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
programJson p@(MkProgramSpec _ _ _ _ _ _ _ (ReadCase card sp kids) _ g _) =
  JObject (header "Read" p ++ [("prepared", prepared sp), ("gate", gateJson g), ("cardinality", cardinalityJson card), ("children", JArray (childrenJson kids))])
programJson p@(MkProgramSpec _ _ _ _ _ _ _ (RoleReadCase card) calls g _) =
  JObject (header "RoleRead" p ++ [ ("calls", JObject (map (\(r, sp) => (r.userNameText, prepared sp)) (mapToList calls)))
                                  , ("gate", gateJson g), ("cardinality", cardinalityJson card) ])
<<<<<<< d7e78bdbbc9db9f10742799df54215fc4a60da62:compiler/src/Grizzle/Emit/LoginData.idr
<<<<<<< 37393afaa677886ae424005ae85143ba9222d181:compiler/src/Grizzle/Emit/LoginData.idr
programJson p@(MkProgramSpec _ _ _ _ _ _ _ (PageCase f) _ g _) = JObject (header "Page" p ++ [("form", formJson f), ("gate", gateJson g)])
<<<<<<< 1ee6c7d4ab3ad0341b433a7808104bc2b69cc3ba:compiler/src/Grizzle/Emit/LoginData.idr
=======
programJson p@(MkProgramSpec _ _ _ _ _ _ _ (PageCase f kids) _ g _) = JObject (header "Page" p ++ [("form", formJson f), ("gate", gateJson g), ("children", JArray (childrenJson kids))])
>>>>>>> 768857ba1df8a7f67d18b61f3a28735223d46206:compiler/lower/src/Grizzle/Emit/LoginData.idr
programJson p@(MkProgramSpec _ _ _ _ _ _ _ (WriteCase rs bs fp _) calls _ _) =
=======
programJson p@(MkProgramSpec _ _ _ _ _ _ _ (PageCase f) _ g) = JObject (header "Page" p ++ [("form", formJson f), ("gate", gateJson g)])
programJson p@(MkProgramSpec _ _ _ _ _ _ _ (WriteCase rs bs fp _) calls _) =
>>>>>>> a1762eb58b0cb7d69194d5d2fa06ab4b3ff399e7:compiler/lower/src/Grizzle/Emit/LoginData.idr
  JObject (header "Write" p ++ [ ("calls", JObject (map (\(r, sp) => (r, prepared sp)) (mapToList calls)))
=======
programJson p@(MkProgramSpec _ _ _ _ _ _ _ (WriteCase rs bs fp) calls _ _) =
  JObject (header "Write" p ++ [ ("calls", JObject (map (\(r, sp) => (r.userNameText, prepared sp)) (mapToList calls)))
>>>>>>> 825496a3f9e6726ccd969655f6c5d63584621c80:compiler/lower/src/Grizzle/Emit/LoginData.idr
                               , ("refusals", JArray (map refusalJson rs)), ("footprint", footprintJson p.input fp) ])
programJson p@(MkProgramSpec _ _ _ _ _ _ _ (LoadCase cs rs fp _) calls _ _) =
  JObject (header "Load" p ++ [ ("stagingTables", JArray (map stagingTableJson (forget cs)))
<<<<<<< bec9d6c5e96b11ab2cb531b94bc41daccdc210c0:compiler/src/Grizzle/Emit/LoginData.idr
                              , ("calls", JObject (map (\(r, a) => (r.userNameText, JObject [("statement", statementJson a.statement)])) (mapToList calls)))
=======
                              , ("calls", JObject (map (\(r, sp) => (r, prepared sp)) (mapToList calls)))
>>>>>>> 717fec33c33374124c23eb530ecb77b30380d7b1:compiler/lower/src/Grizzle/Emit/LoginData.idr
                              , ("refusals", JArray (map refusalJson rs)), ("footprint", footprintJson p.input fp) ])
programJson p@(MkProgramSpec _ _ _ _ _ _ _ (SnapshotCase bs) _ _ _) =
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
