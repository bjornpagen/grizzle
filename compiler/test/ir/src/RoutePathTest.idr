||| A route's checked path (Check.Access CheckedPath) holds by type what Desc v7 states of it: a GET binds every parameter
||| of its program exactly once, and no path binds one twice. Each compile-fail block fails for its bug alone; its
||| control, the same path without it, elaborates beside it.
module RoutePathTest

import Data.Fin
import Data.List
import Data.String
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.PgAxiom
import Grizzle.Roster
import Grizzle.Types
import Grizzle.Json
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Desc.Ast
import Grizzle.Desc.Decode
import Grizzle.Desc.History
import Grizzle.Logical.Write
import Grizzle.Check.Access
import Grizzle.Check.Installation

%default total

params : {0 r : Roster} -> List (ParamSpec r)
params = [ScalarParam "id" TyInt8, ScalarParam "lang" TyText]

items : Name
items = MkName "items" Refl

-- Control: a GET binding each parameter once across path and query, `/items/{id}?lang=...`.
getEach : {0 r : Roster} -> CheckedPath (RoutePathTest.params {r})
getEach = GetPath (MkNonEmpty (PathText items) [PathBinds 0 IsScalarParam, PathBinds 1 IsScalarParam]) [] CheckedNoCache Refl Refl

langName : Name
langName = MkName "lang" Refl

stampName : Name
stampName = MkName "stamp" Refl

matchedName : Name
matchedName = MkName "matched" Refl

-- Control: a GET binding one parameter in path and one in query.
getPathAndQuery : {0 r : Roster} -> CheckedPath (RoutePathTest.params {r})
getPathAndQuery = GetPath (MkNonEmpty (PathText items) [PathBinds 0 IsScalarParam]) [MkCheckedQueryParam langName 1 IsScalarParam QueryRequired] CheckedNoCache Refl Refl

-- Control: a GET binding one parameter in path and one in If-None-Match validator header.
getWithValidator : {0 r : Roster} -> CheckedPath (RoutePathTest.params {r})
getWithValidator = GetPath (MkNonEmpty (PathText items) [PathBinds 0 IsScalarParam]) [] (CheckedValidator 1 IsScalarParam ValidatorRow stampName matchedName) Refl Refl

-- bug B21 (control getEach): a GET leaving a parameter unbound, which Check.Access accepted while it ignored the path.
failing "Mismatch between: True and False"
  getLeavesLang : {0 r : Roster} -> CheckedPath (RoutePathTest.params {r})
  getLeavesLang = GetPath (MkNonEmpty (PathText items) [PathBinds 0 IsScalarParam]) [] CheckedNoCache Refl Refl

-- Control: a POST binding one parameter by its path, the other by its body.
postOne : {0 r : Roster} -> CheckedPath (RoutePathTest.params {r})
postOne = BodyPath MPost (MkNonEmpty (PathText items) [PathBinds 0 IsScalarParam]) [] CheckedIfMatchNone Refl

-- Control: a PUT binding one parameter by its path and one by If-Match.
putWithIfMatch : {0 r : Roster} -> CheckedPath (RoutePathTest.params {r})
putWithIfMatch = BodyPath MPut (MkNonEmpty (PathText items) [PathBinds 0 IsScalarParam]) [] (CheckedIfMatchParam 1 IsScalarParam) Refl

-- bug B21 (control postOne): a path binding one parameter twice.
failing "Mismatch between: True and False"
  postTwice : {0 r : Roster} -> CheckedPath (RoutePathTest.params {r})
  postTwice = BodyPath MPost (MkNonEmpty (PathBinds 0 IsScalarParam) [PathBinds 0 IsScalarParam]) [] CheckedIfMatchNone Refl

-- A parameter bound in both path and query is refused by type.
failing "Mismatch between: True and False"
  pathAndQueryTwice : {0 r : Roster} -> CheckedPath (RoutePathTest.params {r})
  pathAndQueryTwice = BodyPath MPut (MkNonEmpty (PathText items) [PathBinds 1 IsScalarParam]) [MkCheckedQueryParam langName 1 IsScalarParam QueryRequired] CheckedIfMatchNone Refl

-- A parameter bound in both path and If-Match is refused by type.
failing "Mismatch between: True and False"
  pathAndIfMatchTwice : {0 r : Roster} -> CheckedPath (RoutePathTest.params {r})
  pathAndIfMatchTwice = BodyPath MPut (MkNonEmpty (PathText items) [PathBinds 1 IsScalarParam]) [] (CheckedIfMatchParam 1 IsScalarParam) Refl

-- ---------------------------------------------------------------------------------------------------------------
-- Runtime route-checking tests (run from CheckRun.main)

data RouteOutcome = RouteAdmitted | RouteRefused (List (String, JsonPath, String)) | RouteFailed String

checkRouteDesc : (0 pg : Pg19Assumed) -> Json -> RouteOutcome
checkRouteDesc pg doc = case decodeInputBytes (bytesFromUtf8 (printJson doc)) of
  NotDecoded u => RouteFailed ("decode: " ++ u.message ++ " at " ++ printJsonPath u.path)
  Decoded i => case checkInstallation pg Fresh authorsOnly i of
    Done _ => RouteAdmitted
    Refused rs => RouteRefused (map fmt (neToList rs))
    Internal e => RouteFailed ("ICE: " ++ renderDoc (iceDoc e))
  where
    fmt : Refusal -> (String, JsonPath, String)
    fmt r =
      let path = case r.at of { InDescription p => p; _ => [] } in
      (refusalCode r, path, renderDoc (refusalMessage r))

jStr : String -> Json
jStr = JString

jArr : List Json -> Json
jArr = JArray

jSet : List Json -> Json
jSet xs = JArray (sortBy compareCanonical xs)

jObj : List (String, Json) -> Json
jObj = JObject

wrapDesc : String -> List Json -> Json
wrapDesc root schemas =
  jObj [ ("description", jObj [("root", jStr root), ("schemas", jArr schemas)])
       , ("emit", jObj [("exports", jArr [])])
       , ("format", jStr "grizzle.desc")
       , ("spans", jObj [("files", jArr []), ("spans", jArr [])])
       , ("version", JInt formatVersion) ]

textType : Integer -> Json
textType n = jObj [("bytes", jObj [("bytes", JInt n), ("kind", jStr "atMost")]), ("kind", jStr "text"), ("patterns", jArr [])]

scalarParamJson : String -> Json -> Json
scalarParamJson nm ty = jObj [("name", jStr nm), ("type", jObj [("kind", jStr "scalar"), ("type", ty)])]

litSeg : String -> Json
litSeg t = jObj [("kind", jStr "literal"), ("text", jStr t)]

paramSeg : String -> Json
paramSeg n = jObj [("kind", jStr "param"), ("name", jStr n)]

itemRelJson : Json
itemRelJson =
  jObj [ ("definition", jObj
           [ ("attributes", jArr
               [ jObj [("name", jStr "id"), ("type", textType 64), ("writing", jObj [("kind", jStr "caller")])]
               , jObj [("name", jStr "seq"), ("type", jObj [("kind", jStr "int8")]), ("writing", jObj [("kind", jStr "caller")])] ])
           , ("key", jArr [jStr "id"])
           , ("kind", jStr "base")
           , ("writeMode", jObj [("clock", jObj [("kind", jStr "own")]), ("kind", jStr "insertOnly")]) ])
       , ("name", jStr "Item") ]

uniqueSeqConstraintJson : Json
uniqueSeqConstraintJson =
  jObj [ ("disclosure", jStr "hidden")
       , ("name", jStr "uniqueSeq")
       , ("rule", jObj
           [ ("kind", jStr "key")
           , ("side", jObj
               [ ("relation", jStr "Item")
               , ("terms", jArr [jObj [("attribute", jStr "seq"), ("kind", jStr "attribute")]])
               , ("where", jArr []) ]) ]) ]

writeExpectedDesc : String -> String -> String -> Json
writeExpectedDesc method routeStatus expectedStatus =
  let writeProg =
        jObj [ ("expected", jArr [jObj [("arm", jStr "duplicateSeq"), ("constraint", jStr "uniqueSeq"), ("status", jStr expectedStatus)]])
             , ("gates", jArr [])
             , ("mode", jStr "call")
             , ("name", jStr "createItem")
             , ("outcome", jArr [])
             , ("params", jArr [scalarParamJson "id" (textType 64), scalarParamJson "seq" (jObj [("kind", jStr "int8")])])
             , ("reads", jArr [])
             , ("strata", jArr [jObj
                 [ ("changes", jArr [jObj
                     [ ("branches", jArr [jObj
                         [ ("guards", jArr [])
                         , ("tuples", jObj
                             [ ("body", jObj
                                 [ ("arms", jArr [jObj
                                     [ ("atoms", jArr [])
                                     , ("projection", jArr
                                         [ jObj [("head", jObj [("kind", jStr "term"), ("value", jObj [("kind", jStr "param"), ("name", jStr "id")])]), ("name", jStr "id")]
                                         , jObj [("head", jObj [("kind", jStr "term"), ("value", jObj [("kind", jStr "param"), ("name", jStr "seq")])]), ("name", jStr "seq")] ])
                                     , ("selection", jArr []) ]])
                                 , ("kind", jStr "rules") ])
                             , ("kind", jStr "expr") ]) ]])
                     , ("op", jStr "insert")
                     , ("target", jObj [("kind", jStr "relation"), ("name", jStr "Item")]) ]])
                 , ("lets", jArr []) ]]) ]
      routeJson =
        jObj [ ("cache", jObj [("kind", jStr "noStore")])
             , ("ifMatch", jObj [("kind", jStr "none")])
             , ("method", jStr method)
             , ("path", jArr [litSeg "items"])
             , ("program", jStr "createItem")
             , ("query", jArr [])
             , ("status", jStr routeStatus) ]
      schema =
        jObj [ ("bases", jArr [])
             , ("claims", jArr [])
             , ("constraints", jArr [uniqueSeqConstraintJson])
             , ("endpoints", jArr [jObj
                 [ ("kind", jStr "http")
                 , ("loginRole", jStr "app")
                 , ("name", jStr "api")
                 , ("principal", jStr "editor")
                 , ("routes", jArr [routeJson]) ]])
             , ("enumerations", jArr [])
             , ("flows", jArr [])
             , ("functions", jArr [])
             , ("lockGroups", jArr [])
             , ("loginRoles", jArr [jObj [("connections", JInt 4), ("name", jStr "app"), ("principals", jArr [jStr "editor"]), ("slaMillis", JInt 5000)]])
             , ("name", jStr "Shop")
             , ("policies", jArr [jObj [("principal", jStr "editor"), ("relation", jStr "Item"), ("rows", jObj [("kind", jStr "all")])]])
             , ("principals", jArr [jObj [("claims", jArr []), ("hiddenReads", jArr []), ("name", jStr "editor"), ("opens", jArr []), ("reads", jArr []), ("releases", jArr []), ("requests", jArr []), ("scopes", jArr []), ("updates", jArr [jStr "createItem"])]])
             , ("psqlLogins", jArr [])
             , ("publications", jArr [])
             , ("queries", jArr [])
             , ("refinements", jArr [])
             , ("relations", jArr [itemRelJson])
             , ("snapshots", jArr [])
             , ("sums", jArr [])
             , ("updatePrograms", jArr [writeProg])
             , ("watches", jArr []) ] in
  wrapDesc "Shop" [schema]

twoEndpointsDesc : String -> String -> List Json -> String -> List Json -> Json
twoEndpointsDesc secondLogin method1 path1 method2 path2 =
  let listItemsQ =
        jObj [ ("body", jObj
                 [ ("arms", jArr [jObj
                     [ ("atoms", jArr [jObj [("bindings", jArr []), ("source", jObj [("kind", jStr "relation"), ("name", jStr "Item")])]])
                     , ("projection", jArr [jObj [("head", jObj [("kind", jStr "term"), ("value", jObj [("atom", JInt 0), ("attribute", jStr "id"), ("kind", jStr "attribute")])]), ("name", jStr "id")]])
                     , ("selection", jArr []) ]])
                 , ("kind", jStr "rules") ])
             , ("cardinality", jStr "many")
             , ("gates", jArr [])
             , ("name", jStr "listItems")
             , ("params", jArr [])
             , ("premise", jObj [("kind", jStr "none")])
             , ("scans", jArr [jStr "Item"]) ]
      itemBySeqQ =
        jObj [ ("body", jObj
                 [ ("arms", jArr [jObj
                     [ ("atoms", jArr [jObj [("bindings", jArr [jObj [("attribute", jStr "seq"), ("value", jObj [("kind", jStr "param"), ("name", jStr "id")])]]), ("source", jObj [("kind", jStr "relation"), ("name", jStr "Item")])]])
                     , ("projection", jArr [jObj [("head", jObj [("kind", jStr "term"), ("value", jObj [("atom", JInt 0), ("attribute", jStr "id"), ("kind", jStr "attribute")])]), ("name", jStr "id")]])
                     , ("selection", jArr []) ]])
                 , ("kind", jStr "rules") ])
             , ("cardinality", jStr "many")
             , ("gates", jArr [])
             , ("name", jStr "itemBySeq")
             , ("params", jArr [scalarParamJson "id" (jObj [("kind", jStr "int8")])])
             , ("premise", jObj [("kind", jStr "none")])
             , ("scans", jArr []) ]
      prog1 = if any (\s => s == paramSeg "id") path1 then "itemBySeq" else "listItems"
      prog2 = if any (\s => s == paramSeg "id") path2 then "itemBySeq" else "listItems"
      cacheFor = \m => if m == "GET" then jObj [("kind", jStr "noCache")] else jObj [("kind", jStr "noStore")]
      route1 =
        jObj [ ("cache", cacheFor method1)
             , ("ifMatch", jObj [("kind", jStr "none")])
             , ("method", jStr method1)
             , ("path", jArr path1)
             , ("program", jStr prog1)
             , ("query", jArr [])
             , ("status", jStr "200") ]
      route2 =
        jObj [ ("cache", cacheFor method2)
             , ("ifMatch", jObj [("kind", jStr "none")])
             , ("method", jStr method2)
             , ("path", jArr path2)
             , ("program", jStr prog2)
             , ("query", jArr [])
             , ("status", jStr "200") ]
      logins =
        if secondLogin == "app"
          then [jObj [("connections", JInt 4), ("name", jStr "app"), ("principals", jArr [jStr "student", jStr "teacher"]), ("slaMillis", JInt 5000)]]
          else [ jObj [("connections", JInt 4), ("name", jStr "app"), ("principals", jArr [jStr "student"]), ("slaMillis", JInt 5000)]
               , jObj [("connections", JInt 4), ("name", jStr secondLogin), ("principals", jArr [jStr "teacher"]), ("slaMillis", JInt 5000)] ]
      schema =
        jObj [ ("bases", jArr [])
             , ("claims", jArr [])
             , ("constraints", jArr [uniqueSeqConstraintJson])
             , ("endpoints", jSet
                 [ jObj [("kind", jStr "http"), ("loginRole", jStr "app"), ("name", jStr "studentApi"), ("principal", jStr "student"), ("routes", jArr [route1])]
                 , jObj [("kind", jStr "http"), ("loginRole", jStr secondLogin), ("name", jStr "teacherApi"), ("principal", jStr "teacher"), ("routes", jArr [route2])] ])
             , ("enumerations", jArr [])
             , ("flows", jArr [])
             , ("functions", jArr [])
             , ("lockGroups", jArr [])
             , ("loginRoles", jSet logins)
             , ("name", jStr "Shop")
             , ("policies", jSet
                 [ jObj [("principal", jStr "student"), ("relation", jStr "Item"), ("rows", jObj [("kind", jStr "all")])]
                 , jObj [("principal", jStr "teacher"), ("relation", jStr "Item"), ("rows", jObj [("kind", jStr "all")])] ])
             , ("principals", jSet
                 [ jObj [("claims", jArr []), ("hiddenReads", jArr []), ("name", jStr "student"), ("opens", jArr []), ("reads", jSet [jStr "itemBySeq", jStr "listItems"]), ("releases", jArr []), ("requests", jArr []), ("scopes", jArr []), ("updates", jArr [])]
                 , jObj [("claims", jArr []), ("hiddenReads", jArr []), ("name", jStr "teacher"), ("opens", jArr []), ("reads", jSet [jStr "itemBySeq", jStr "listItems"]), ("releases", jArr []), ("requests", jArr []), ("scopes", jArr []), ("updates", jArr [])] ])
             , ("psqlLogins", jArr [])
             , ("publications", jArr [])
             , ("queries", jSet [itemBySeqQ, listItemsQ])
             , ("refinements", jArr [])
             , ("relations", jArr [itemRelJson])
             , ("snapshots", jArr [])
             , ("sums", jArr [])
             , ("updatePrograms", jArr [])
             , ("watches", jArr []) ] in
  wrapDesc "Shop" [schema]

queryDefaultDesc : Json -> String -> Json
queryDefaultDesc paramTy defaultVal =
  let q =
        jObj [ ("body", jObj
                 [ ("arms", jArr [jObj
                     [ ("atoms", jArr [jObj [("bindings", jArr []), ("source", jObj [("kind", jStr "relation"), ("name", jStr "Item")])]])
                     , ("projection", jArr
                         [ jObj [("head", jObj [("kind", jStr "term"), ("value", jObj [("atom", JInt 0), ("attribute", jStr "id"), ("kind", jStr "attribute")])]), ("name", jStr "id")]
                         , jObj [("head", jObj [("kind", jStr "term"), ("value", jObj [("kind", jStr "param"), ("name", jStr "val")])]), ("name", jStr "val")] ])
                     , ("selection", jArr []) ]])
                 , ("kind", jStr "rules") ])
             , ("cardinality", jStr "many")
             , ("gates", jArr [])
             , ("name", jStr "search")
             , ("params", jArr [scalarParamJson "val" paramTy])
             , ("premise", jObj [("kind", jStr "none")])
             , ("scans", jArr [jStr "Item"]) ]
      routeJson =
        jObj [ ("cache", jObj [("kind", jStr "noCache")])
             , ("ifMatch", jObj [("kind", jStr "none")])
             , ("method", jStr "GET")
             , ("path", jArr [litSeg "search"])
             , ("program", jStr "search")
             , ("query", jArr [jObj [("name", jStr "val"), ("param", jStr "val"), ("presence", jObj [("kind", jStr "defaulted"), ("value", jStr defaultVal)])]])
             , ("status", jStr "200") ]
      schema =
        jObj [ ("bases", jArr [])
             , ("claims", jArr [])
             , ("constraints", jArr [])
             , ("endpoints", jArr [jObj [("kind", jStr "http"), ("loginRole", jStr "app"), ("name", jStr "api"), ("principal", jStr "reader"), ("routes", jArr [routeJson])]])
             , ("enumerations", jArr [])
             , ("flows", jArr [])
             , ("functions", jArr [])
             , ("lockGroups", jArr [])
             , ("loginRoles", jArr [jObj [("connections", JInt 4), ("name", jStr "app"), ("principals", jArr [jStr "reader"]), ("slaMillis", JInt 5000)]])
             , ("name", jStr "Shop")
             , ("policies", jArr [jObj [("principal", jStr "reader"), ("relation", jStr "Item"), ("rows", jObj [("kind", jStr "all")])]])
             , ("principals", jArr [jObj [("claims", jArr []), ("hiddenReads", jArr []), ("name", jStr "reader"), ("opens", jArr []), ("reads", jArr [jStr "search"]), ("releases", jArr []), ("requests", jArr []), ("scopes", jArr []), ("updates", jArr [])]])
             , ("psqlLogins", jArr [])
             , ("publications", jArr [])
             , ("queries", jArr [q])
             , ("refinements", jArr [])
             , ("relations", jArr [itemRelJson])
             , ("snapshots", jArr [])
             , ("sums", jArr [])
             , ("updatePrograms", jArr [])
             , ("watches", jArr []) ] in
  wrapDesc "Shop" [schema]

validatorParamDesc : Json -> List Json -> List Json -> Json
validatorParamDesc stampParamTy refinements enums =
  let stampRel =
        jObj [ ("definition", jObj
                 [ ("attributes", jArr
                     [ jObj [("name", jStr "id"), ("type", textType 64), ("writing", jObj [("kind", jStr "caller")])]
                     , jObj [("name", jStr "stamp"), ("type", stampParamTy), ("writing", jObj [("kind", jStr "caller")])] ])
                 , ("key", jArr [jStr "id"])
                 , ("kind", jStr "base")
                 , ("writeMode", jObj [("clock", jObj [("kind", jStr "own")]), ("kind", jStr "insertOnly")]) ])
             , ("name", jStr "Stamp") ]
      screenQ =
        jObj [ ("body", jObj
                 [ ("arms", jArr [jObj
                     [ ("atoms", jArr [jObj [("bindings", jArr [jObj [("attribute", jStr "id"), ("value", jObj [("kind", jStr "param"), ("name", jStr "id")])]]), ("source", jObj [("kind", jStr "relation"), ("name", jStr "Stamp")])]])
                     , ("projection", jSet
                         [ jObj [("head", jObj [("kind", jStr "term"), ("value", jObj [("atom", JInt 0), ("attribute", jStr "stamp"), ("kind", jStr "attribute")])]), ("name", jStr "stamp")]
                         , jObj [("head", jObj [("kind", jStr "term"), ("value", jObj
                             [ ("kind", jStr "cond")
                             , ("pred", jObj [("kind", jStr "compare"), ("left", jObj [("atom", JInt 0), ("attribute", jStr "stamp"), ("kind", jStr "attribute")]), ("op", jStr "eq"), ("right", jObj [("kind", jStr "param"), ("name", jStr "ifNoneMatchStamp")])])
                             , ("whenFalse", jObj [("kind", jStr "literal"), ("value", jObj [("kind", jStr "typed"), ("text", jStr "false"), ("type", jObj [("kind", jStr "bool")])])])
                             , ("whenTrue", jObj [("kind", jStr "literal"), ("value", jObj [("kind", jStr "typed"), ("text", jStr "true"), ("type", jObj [("kind", jStr "bool")])])]) ])]), ("name", jStr "matched")] ])
                     , ("selection", jArr []) ]])
                 , ("kind", jStr "rules") ])
             , ("cardinality", jStr "many")
             , ("gates", jArr [])
             , ("name", jStr "screen")
             , ("params", jSet [scalarParamJson "id" (textType 64), scalarParamJson "ifNoneMatchStamp" stampParamTy])
             , ("premise", jObj [("kind", jStr "none")])
             , ("scans", jArr []) ]
      routeJson =
        jObj [ ("cache", jObj
                 [ ("ifNoneMatchParam", jStr "ifNoneMatchStamp")
                 , ("kind", jStr "validator")
                 , ("matchedField", jStr "matched")
                 , ("stampField", jStr "stamp")
                 , ("target", jObj [("kind", jStr "row")]) ])
             , ("ifMatch", jObj [("kind", jStr "none")])
             , ("method", jStr "GET")
             , ("path", jArr [litSeg "screen", paramSeg "id"])
             , ("program", jStr "screen")
             , ("query", jArr [])
             , ("status", jStr "200") ]
      schema =
        jObj [ ("bases", jArr [])
             , ("claims", jArr [])
             , ("constraints", jArr [])
             , ("endpoints", jArr [jObj [("kind", jStr "http"), ("loginRole", jStr "app"), ("name", jStr "api"), ("principal", jStr "reader"), ("routes", jArr [routeJson])]])
             , ("enumerations", jSet enums)
             , ("flows", jArr [])
             , ("functions", jArr [])
             , ("lockGroups", jArr [])
             , ("loginRoles", jArr [jObj [("connections", JInt 4), ("name", jStr "app"), ("principals", jArr [jStr "reader"]), ("slaMillis", JInt 5000)]])
             , ("name", jStr "Shop")
             , ("policies", jArr [jObj [("principal", jStr "reader"), ("relation", jStr "Stamp"), ("rows", jObj [("kind", jStr "all")])]])
             , ("principals", jArr [jObj [("claims", jArr []), ("hiddenReads", jArr []), ("name", jStr "reader"), ("opens", jArr []), ("reads", jArr [jStr "screen"]), ("releases", jArr []), ("requests", jArr []), ("scopes", jArr []), ("updates", jArr [])]])
             , ("psqlLogins", jArr [])
             , ("publications", jArr [])
             , ("queries", jArr [screenQ])
             , ("refinements", jSet refinements)
             , ("relations", jArr [stampRel])
             , ("snapshots", jArr [])
             , ("sums", jArr [])
             , ("updatePrograms", jArr [])
             , ("watches", jArr []) ] in
  wrapDesc "Shop" [schema]

pathLiteralDesc : String -> Json
pathLiteralDesc lit =
  let listQ =
        jObj [ ("body", jObj
                 [ ("arms", jArr [jObj
                     [ ("atoms", jArr [jObj [("bindings", jArr []), ("source", jObj [("kind", jStr "relation"), ("name", jStr "Item")])]])
                     , ("projection", jArr [jObj [("head", jObj [("kind", jStr "term"), ("value", jObj [("atom", JInt 0), ("attribute", jStr "id"), ("kind", jStr "attribute")])]), ("name", jStr "id")]])
                     , ("selection", jArr []) ]])
                 , ("kind", jStr "rules") ])
             , ("cardinality", jStr "many")
             , ("gates", jArr [])
             , ("name", jStr "listItems")
             , ("params", jArr [])
             , ("premise", jObj [("kind", jStr "none")])
             , ("scans", jArr [jStr "Item"]) ]
      routeJson =
        jObj [ ("cache", jObj [("kind", jStr "noCache")])
             , ("ifMatch", jObj [("kind", jStr "none")])
             , ("method", jStr "GET")
             , ("path", jArr [litSeg lit])
             , ("program", jStr "listItems")
             , ("query", jArr [])
             , ("status", jStr "200") ]
      schema =
        jObj [ ("bases", jArr [])
             , ("claims", jArr [])
             , ("constraints", jArr [])
             , ("endpoints", jArr [jObj [("kind", jStr "http"), ("loginRole", jStr "app"), ("name", jStr "api"), ("principal", jStr "reader"), ("routes", jArr [routeJson])]])
             , ("enumerations", jArr [])
             , ("flows", jArr [])
             , ("functions", jArr [])
             , ("lockGroups", jArr [])
             , ("loginRoles", jArr [jObj [("connections", JInt 4), ("name", jStr "app"), ("principals", jArr [jStr "reader"]), ("slaMillis", JInt 5000)]])
             , ("name", jStr "Shop")
             , ("policies", jArr [jObj [("principal", jStr "reader"), ("relation", jStr "Item"), ("rows", jObj [("kind", jStr "all")])]])
             , ("principals", jArr [jObj [("claims", jArr []), ("hiddenReads", jArr []), ("name", jStr "reader"), ("opens", jArr []), ("reads", jArr [jStr "listItems"]), ("releases", jArr []), ("requests", jArr []), ("scopes", jArr []), ("updates", jArr [])]])
             , ("psqlLogins", jArr [])
             , ("publications", jArr [])
             , ("queries", jArr [listQ])
             , ("refinements", jArr [])
             , ("relations", jArr [itemRelJson])
             , ("snapshots", jArr [])
             , ("sums", jArr [])
             , ("updatePrograms", jArr [])
             , ("watches", jArr []) ] in
  wrapDesc "Shop" [schema]

isAdmitted : RouteOutcome -> Bool
isAdmitted RouteAdmitted = True
isAdmitted _ = False

hasRefusal : String -> String -> RouteOutcome -> Bool
hasRefusal code needle (RouteRefused rs) = any (\(c, _, msg) => c == code && isInfixOf needle msg) rs
hasRefusal _ _ _ = False

hasRefusalAt : String -> JsonPath -> String -> RouteOutcome -> Bool
hasRefusalAt code wantPath needle (RouteRefused rs) =
  any (\(c, p, msg) => c == code && p == wantPath && isInfixOf needle msg) rs
hasRefusalAt _ _ _ _ = False

showOutcome : RouteOutcome -> String
showOutcome RouteAdmitted = "Admitted"
showOutcome (RouteRefused rs) = "Refused: " ++ joinBy "; " (map (\(c, p, m) => c ++ " " ++ printJsonPath p ++ " " ++ m) rs)
showOutcome (RouteFailed s) = "Failed: " ++ s

export
routePathChecks : (0 pg : Pg19Assumed) -> IO Bool
routePathChecks pg = do
  let laterRouteAt : JsonPath
      laterRouteAt = [AtKey "schemas", AtIndex 0, AtKey "endpoints", AtIndex 1, AtKey "routes", AtIndex 0]
      cases : List (String, RouteOutcome, RouteOutcome -> Bool)
      cases =
        [ ( "status 201 on a write with a 200 expected arm is refused GZ0804"
          , checkRouteDesc pg (writeExpectedDesc "POST" "201" "200")
          , hasRefusal "GZ0804" "201 and 202 need every expected constraint to answer a 4xx status" )
        , ( "status 202 on a write with a 200 expected arm is refused GZ0804"
          , checkRouteDesc pg (writeExpectedDesc "PATCH" "202" "200")
          , hasRefusal "GZ0804" "201 and 202 need every expected constraint to answer a 4xx status" )
        , ( "status 201 on a write with only a 409 expectedRefusal arm is admitted"
          , checkRouteDesc pg (writeExpectedDesc "POST" "201" "409")
          , isAdmitted )
        , ( "status 200 on a write with a 200 expected arm is admitted"
          , checkRouteDesc pg (writeExpectedDesc "POST" "200" "200")
          , isAdmitted )
        , ( "two HTTP endpoints on one login answering GET /me are refused GZ0804 at the later route naming the first endpoint"
          , checkRouteDesc pg (twoEndpointsDesc "app" "GET" [litSeg "me"] "GET" [litSeg "me"])
          , hasRefusalAt "GZ0804" laterRouteAt "studentApi" )
        , ( "two HTTP endpoints on one login with overlapping param/literal segments (GET /items/{id} vs GET /items/featured) are refused GZ0804 naming the first endpoint"
          , checkRouteDesc pg (twoEndpointsDesc "app" "GET" [litSeg "items", paramSeg "id"] "GET" [litSeg "items", litSeg "featured"])
          , hasRefusalAt "GZ0804" laterRouteAt "studentApi" )
        , ( "two HTTP endpoints on one login serving different methods at one path (GET /items vs POST /items) are admitted"
          , checkRouteDesc pg (twoEndpointsDesc "app" "GET" [litSeg "items"] "POST" [litSeg "items"])
          , isAdmitted )
        , ( "two HTTP endpoints on different logins answering GET /me are admitted at compile time (tablesOf guards mounts)"
          , checkRouteDesc pg (twoEndpointsDesc "staffApp" "GET" [litSeg "me"] "GET" [litSeg "me"])
          , isAdmitted )
        , ( "query default \"abc\" on int4 parameter is refused GZ0804 naming parameter and text"
          , checkRouteDesc pg (queryDefaultDesc (jObj [("kind", jStr "int4")]) "abc")
          , hasRefusal "GZ0804" "abc" )
        , ( "query default \"1.5\" on int4 parameter is refused GZ0804"
          , checkRouteDesc pg (queryDefaultDesc (jObj [("kind", jStr "int4")]) "1.5")
          , hasRefusal "GZ0804" "1.5" )
        , ( "query default \"-1\" on natural parameter is refused GZ0804"
          , checkRouteDesc pg (queryDefaultDesc (jObj [("kind", jStr "natural")]) "-1")
          , hasRefusal "GZ0804" "-1" )
        , ( "query default \"yes\" on bool parameter is refused GZ0804 naming parameter and text"
          , checkRouteDesc pg (queryDefaultDesc (jObj [("kind", jStr "bool")]) "yes")
          , hasRefusal "GZ0804" "yes" )
        , ( "query default \"NaN\" on float8 parameter is refused GZ0804"
          , checkRouteDesc pg (queryDefaultDesc (jObj [("kind", jStr "float8")]) "NaN")
          , hasRefusal "GZ0804" "NaN" )
        , ( "query default \"25\" on int4 parameter is admitted"
          , checkRouteDesc pg (queryDefaultDesc (jObj [("kind", jStr "int4")]) "25")
          , isAdmitted )
        , ( "query default \"-9007199254740993\" on int8 parameter is admitted"
          , checkRouteDesc pg (queryDefaultDesc (jObj [("kind", jStr "int8")]) "-9007199254740993")
          , isAdmitted )
        , ( "query default \"0.5\" on float8 parameter is admitted"
          , checkRouteDesc pg (queryDefaultDesc (jObj [("kind", jStr "float8")]) "0.5")
          , isAdmitted )
        , ( "query default \"false\" on bool parameter is admitted"
          , checkRouteDesc pg (queryDefaultDesc (jObj [("kind", jStr "bool")]) "false")
          , isAdmitted )
        , ( "query default \"draft\" on text parameter is admitted"
          , checkRouteDesc pg (queryDefaultDesc (textType 32) "draft")
          , isAdmitted )
        , ( "query default \"1e00000000001\" on numeric parameter is admitted"
          , checkRouteDesc pg (queryDefaultDesc (jObj [("kind", jStr "numeric"), ("precision", jObj [("kind", jStr "any")])]) "1e00000000001")
          , isAdmitted )
        , ( "query default \"0e147456\" on numeric parameter is admitted"
          , checkRouteDesc pg (queryDefaultDesc (jObj [("kind", jStr "numeric"), ("precision", jObj [("kind", jStr "any")])]) "0e147456")
          , isAdmitted )
        , ( "query default \"0e1073741823\" on numeric parameter is admitted"
          , checkRouteDesc pg (queryDefaultDesc (jObj [("kind", jStr "numeric"), ("precision", jObj [("kind", jStr "any")])]) "0e1073741823")
          , isAdmitted )
        , ( "query default \"1e131072\" on numeric parameter is refused GZ0102 naming 131072"
          , checkRouteDesc pg (queryDefaultDesc (jObj [("kind", jStr "numeric"), ("precision", jObj [("kind", jStr "any")])]) "1e131072")
          , hasRefusal "GZ0102" "131072" )
        , ( "query default \"1e-16384\" on numeric parameter is refused GZ0102 naming 16383"
          , checkRouteDesc pg (queryDefaultDesc (jObj [("kind", jStr "numeric"), ("precision", jObj [("kind", jStr "any")])]) "1e-16384")
          , hasRefusal "GZ0102" "16383" )
        , ( "query default \"0e1073741824\" on numeric parameter is refused GZ0102 naming 1073741823"
          , checkRouteDesc pg (queryDefaultDesc (jObj [("kind", jStr "numeric"), ("precision", jObj [("kind", jStr "any")])]) "0e1073741824")
          , hasRefusal "GZ0102" "1073741823" )
        , ( "query default \"0.<16384 zeros>1e147456\" on numeric parameter is admitted"
          , checkRouteDesc pg (queryDefaultDesc (jObj [("kind", jStr "numeric"), ("precision", jObj [("kind", jStr "any")])]) ("0." ++ pack (replicate 16384 '0') ++ "1e147456"))
          , isAdmitted )
        , ( "query default \"0.<16384 zeros>1e147457\" on numeric parameter is refused GZ0102 naming 131072"
          , checkRouteDesc pg (queryDefaultDesc (jObj [("kind", jStr "numeric"), ("precision", jObj [("kind", jStr "any")])]) ("0." ++ pack (replicate 16384 '0') ++ "1e147457"))
          , hasRefusal "GZ0102" "131072" )
        , ( "query default 10^131072 on integral numeric parameter is refused GZ0102 naming 131072"
          , checkRouteDesc pg (queryDefaultDesc (jObj [("kind", jStr "numeric"), ("precision", jObj [("kind", jStr "integral")])]) ("1" ++ pack (replicate 131072 '0')))
          , hasRefusal "GZ0102" "131072" )
        , ( "query default \"15e-1\" on numeric(5, 2) parameter is admitted"
          , checkRouteDesc pg (queryDefaultDesc (jObj [("kind", jStr "numeric"), ("precision", jObj [("kind", jStr "fixed"), ("precision", JInt 5), ("scale", JInt 2)])]) "15e-1")
          , isAdmitted )
        , ( "query default \"1000\" on numeric(5, 2) parameter is refused GZ0102"
          , checkRouteDesc pg (queryDefaultDesc (jObj [("kind", jStr "numeric"), ("precision", jObj [("kind", jStr "fixed"), ("precision", JInt 5), ("scale", JInt 2)])]) "1000")
          , hasRefusal "GZ0102" "1000" )
        , ( "query default \"1.005\" on numeric(5, 2) parameter is refused GZ0102"
          , checkRouteDesc pg (queryDefaultDesc (jObj [("kind", jStr "numeric"), ("precision", jObj [("kind", jStr "fixed"), ("precision", JInt 5), ("scale", JInt 2)])]) "1.005")
          , hasRefusal "GZ0102" "1.005" )
        , ( "query default \"0.000\" on numeric(5, 2) parameter is refused GZ0102"
          , checkRouteDesc pg (queryDefaultDesc (jObj [("kind", jStr "numeric"), ("precision", jObj [("kind", jStr "fixed"), ("precision", JInt 5), ("scale", JInt 2)])]) "0.000")
          , hasRefusal "GZ0102" "0.000" )
        , ( "query default \"0.00\" on numeric(5, 2) parameter is admitted"
          , checkRouteDesc pg (queryDefaultDesc (jObj [("kind", jStr "numeric"), ("precision", jObj [("kind", jStr "fixed"), ("precision", JInt 5), ("scale", JInt 2)])]) "0.00")
          , isAdmitted )
        , ( "query default \"12345e2\" on numeric(5, -2) parameter is admitted"
          , checkRouteDesc pg (queryDefaultDesc (jObj [("kind", jStr "numeric"), ("precision", jObj [("kind", jStr "fixed"), ("precision", JInt 5), ("scale", JInt (-2))])]) "12345e2")
          , isAdmitted )
        , ( "query default \"123450\" on numeric(5, -2) parameter is refused GZ0102"
          , checkRouteDesc pg (queryDefaultDesc (jObj [("kind", jStr "numeric"), ("precision", jObj [("kind", jStr "fixed"), ("precision", JInt 5), ("scale", JInt (-2))])]) "123450")
          , hasRefusal "GZ0102" "123450" )
        , ( "query default \"abc\" on numeric parameter is refused GZ0804"
          , checkRouteDesc pg (queryDefaultDesc (jObj [("kind", jStr "numeric"), ("precision", jObj [("kind", jStr "any")])]) "abc")
          , hasRefusal "GZ0804" "abc" )
        , ( "query default \"1.5\" on integral numeric parameter is refused GZ0804"
          , checkRouteDesc pg (queryDefaultDesc (jObj [("kind", jStr "numeric"), ("precision", jObj [("kind", jStr "integral")])]) "1.5")
          , hasRefusal "GZ0804" "1.5" )
        , ( "validator param of checked predicate refinement is refused GZ0804 naming route and type"
          , let nonEmptyRef =
                  jObj [ ("base", textType 64)
                       , ("check", jObj [("kind", jStr "check"), ("predicate", jObj [("kind", jStr "compare"), ("left", jObj [("kind", jStr "value")]), ("op", jStr "ne"), ("right", jObj [("kind", jStr "literal"), ("value", jObj [("kind", jStr "text"), ("text", jStr "")])])])])
                       , ("name", jStr "NonEmptyStamp") ] in
            checkRouteDesc pg (validatorParamDesc (jObj [("kind", jStr "refinement"), ("name", jStr "NonEmptyStamp")]) [nonEmptyRef] [])
          , hasRefusal "GZ0804" "NonEmptyStamp" )
        , ( "validator param of pattern refinement is refused GZ0804 naming route and type"
          , let patBase = jObj [("bytes", jObj [("bytes", JInt 64), ("kind", jStr "atMost")]), ("kind", jStr "text"), ("patterns", jArr [jObj [("flags", jArr [jStr "s", jStr "u"]), ("source", jStr "^st_[0-9]+$")]])]
                patRef = jObj [("base", patBase), ("check", jObj [("kind", jStr "none")]), ("name", jStr "PrefixedStamp")] in
            checkRouteDesc pg (validatorParamDesc (jObj [("kind", jStr "refinement"), ("name", jStr "PrefixedStamp")]) [patRef] [])
          , hasRefusal "GZ0804" "PrefixedStamp" )
        , ( "validator param of enumeration type is refused GZ0804 naming route and type"
          , let enumDecl = jObj [("name", jStr "StampEnum"), ("values", jObj [("kind", jStr "ordered"), ("values", jArr [jStr "s1", jStr "s2"])])] in
            checkRouteDesc pg (validatorParamDesc (jObj [("kind", jStr "enum"), ("name", jStr "StampEnum"), ("only", jObj [("kind", jStr "every")])]) [] [enumDecl])
          , hasRefusal "GZ0804" "StampEnum" )
        , ( "validator param of plain byte-bounded text refinement without CHECK is admitted"
          , let plainRef = jObj [("base", textType 64), ("check", jObj [("kind", jStr "none")]), ("name", jStr "PlainStamp")] in
            checkRouteDesc pg (validatorParamDesc (jObj [("kind", jStr "refinement"), ("name", jStr "PlainStamp")]) [plainRef] [])
          , isAdmitted )
        , ( "validator param of plain text is admitted"
          , checkRouteDesc pg (validatorParamDesc (textType 64) [] [])
          , isAdmitted )
        , ( "literal path segment \"a?b\" is refused GZ0804 naming the segment"
          , checkRouteDesc pg (pathLiteralDesc "a?b")
          , hasRefusal "GZ0804" "a?b" )
        , ( "literal path segment \"a#b\" is refused GZ0804 naming the segment"
          , checkRouteDesc pg (pathLiteralDesc "a#b")
          , hasRefusal "GZ0804" "a#b" )
        , ( "literal path segment \"a%b\" is refused GZ0804 naming the segment"
          , checkRouteDesc pg (pathLiteralDesc "a%b")
          , hasRefusal "GZ0804" "a%b" )
        , ( "literal path segment \"a b\" is refused GZ0804 naming the segment"
          , checkRouteDesc pg (pathLiteralDesc "a b")
          , hasRefusal "GZ0804" "a b" )
        , ( "literal path segment \".\" is refused GZ0804"
          , checkRouteDesc pg (pathLiteralDesc ".")
          , hasRefusal "GZ0804" "\".\"" )
        , ( "literal path segment \"..\" is refused GZ0804"
          , checkRouteDesc pg (pathLiteralDesc "..")
          , hasRefusal "GZ0804" "\"..\"" )
        , ( "literal path segment \"v1.0\" is admitted"
          , checkRouteDesc pg (pathLiteralDesc "v1.0")
          , isAdmitted )
        , ( "literal path segment \"~user_1-a\" is admitted"
          , checkRouteDesc pg (pathLiteralDesc "~user_1-a")
          , isAdmitted ) ]
  results <- traverse (\(label, out, pred) => do
    let ok = pred out
    putStrLn ((if ok then "ok   " else "FAIL ") ++ label ++ (if ok then "" else " -> " ++ showOutcome out))
    pure ok) cases
  pure (all id results)
