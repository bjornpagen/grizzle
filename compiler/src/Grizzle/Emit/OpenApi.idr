||| A login's OpenAPI 3.2 document (`openapi/<root>/<login>.json`): every HTTP route the login's endpoints export
||| serves (`POST /<login>/<role>/<program>`), its request and response bodies as the JSON Schema 2020-12 objects the
||| edge validates against (Emit.Http), Clerk's bearer token as its one security scheme, and each status the edge can
||| answer for that route (packages/edge/src/errors.ts): a read never answers 409 or 500, a write may.
|||
||| Architecture section 2.15 keeps OpenAPI against GraphQL open; this document is OpenAPI's form of the same routes,
||| printed from the same proved endpoints, so it states nothing the routes do not.
module Grizzle.Emit.OpenApi

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Desc.Spec
import Grizzle.Json
import Grizzle.Encoding.Sha256
import Grizzle.Emit.TsAst
import Grizzle.Emit.Codecs
import Grizzle.Program
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Emit.Http

%default total

||| A closed object schema of the error body `errorJson` writes for one tag (packages/edge errors.ts): `_tag` a constant,
||| every other member required.
errorArm : String -> List (String, Json) -> Json
errorArm tag ms =
  JObject [ ("type", JString "object")
          , ("properties", JObject (("_tag", JObject [("const", JString tag)]) :: ms))
          , ("required", JArray (JString "_tag" :: map (JString . fst) ms)), ("additionalProperties", JBool False) ]

string : Json
string = JObject [("type", JString "string")]

oneOfString : List String -> Json
oneOfString vs = JObject [("enum", JArray (map JString vs))]

||| A request the edge refused before any program ran, of the given kinds (`RequestRefused`).
requestRefused : List String -> Json
requestRefused kinds = errorArm "RequestRefused" [("kind", oneOfString kinds), ("message", string)]

inputRefused : Json
inputRefused = errorArm "InputRefused" [("path", JObject [("type", JString "array"), ("items", string)]), ("fault", string)]

domainRefused : Json
domainRefused = errorArm "DomainRefused" [("schema", string), ("domain", string), ("constraint", string)]

refused : Json
refused =
  errorArm "Refused"
    [ ("constraint", string)
    , ("violating", JObject [("oneOf", JArray
        [ JObject [ ("type", JString "object")
                  , ("properties", JObject [ ("tag", JObject [("const", JString "Confirmed")])
                                           , ("keys", JObject [("type", JString "array"), ("items", string)]) ])
                  , ("required", JArray [JString "tag", JString "keys"]), ("additionalProperties", JBool False) ]
        , JObject [ ("type", JString "object"), ("properties", JObject [("tag", JObject [("const", JString "ConcurrentChange")])])
                  , ("required", JArray [JString "tag"]), ("additionalProperties", JBool False) ] ])]) ]

stale : Json
stale = errorArm "Stale" [("reason", oneOfString ["Behind", "Migrating", "Migrated", "Incompatible"])]

unavailable : Json
unavailable = errorArm "Unavailable" [("retry", JObject [("const", JString "safe")]), ("phase", string), ("detail", string)]

commitUnknown : Json
commitUnknown = errorArm "CommitUnknown" [("retry", JObject [("const", JString "never")]), ("phase", string)]

expectedRefusalArm : ExpectedArmSpec -> Json
expectedRefusalArm a = case a.origin of
  FromConstraint c _ =>
    errorArm "ExpectedRefusal"
      [ ("code", JObject [("const", JString (identNameText a.arm))])
      , ("constraint", JObject [("const", JString (identText c))]) ]
  FromOutcomeArm =>
    errorArm "OutcomeRefusal"
      [ ("code", JObject [("const", JString (identNameText a.arm))]) ]

anyOf : List Json -> Json
anyOf [x] = x
anyOf xs = JObject [("oneOf", JArray xs)]

jsonBody : Json -> Json
jsonBody schema = JObject [("application/json", JObject [("schema", schema)])]

response : String -> Json -> Json
response what schema = JObject [("description", JString what), ("content", jsonBody schema)]

||| The statuses the edge answers for a route, in ascending order, each with the exact error bodies it can carry
||| (`refusalStatus`, `callStatus` and any 4xx expected refusals): a read never answers 409 or 500, a write may.
||| 413 states the route's bound whenever the route accepts a request body.
responses : RouteDoc -> Json
responses r =
  let refsFor : ExpectedStatus -> List Json
      refsFor st = map expectedRefusalArm (filter (\a => a.status == st) (docExpectedRefusals r))
      optStatus : ExpectedStatus -> List JsonMember
      optStatus st =
        let matching = filter (\a => a.status == st) (docExpectedRefusals r) in
        case matching of
          [] => []
          xs@(_ :: _) =>
            let desc = if all (isOutcomeArmOrigin . (.origin)) xs
                         then "A pre-state outcome arm refused the write."
                         else if all (isConstraintOrigin . (.origin)) xs
                           then "An expected constraint refused the write."
                           else "An expected constraint or pre-state outcome arm refused the write." in
            [(show (expectedStatusCode st), response desc (anyOf (map expectedRefusalArm xs)))]
      okResponse = case docStatus r of
        Status204 => (wireWord successStatusWords Status204, JObject [("description", JString "The write committed with no response body.")])
        s => (wireWord successStatusWords s, response "The program's output." (docOutput r)) in
  JObject ([ okResponse ]
           ++ (if docHasValidator r
                 then [("304", JObject [("description", JString "Not Modified (ETag matched in 1 DB round trip).")])]
                 else [])
           ++ [ ("400", response "The request input is invalid, or a refinement type's CHECK refused it."
                       (anyOf [requestRefused ["input"], inputRefused, domainRefused]))
           , ("401", response "No Clerk session token, or one that does not verify or has expired."
                       (requestRefused ["unauthenticated", "tokenExpired"]))
           , ("403", response "The session's claims are not the route's role's."
                       (anyOf (requestRefused ["forbidden"] :: refsFor ExpectedForbidden))) ]
           ++ optStatus ExpectedNotFound
           ++ (if docWrites r
                 then [("409", response "A constraint refused the write; its violating keys when the read confirmed them."
                                 (anyOf (refused :: refsFor ExpectedConflict)))]
                 else [])
           ++ optStatus ExpectedPreconditionFailed
           ++ (if docBodyMode r /= BodyNone
                 then [("413", response ("The body holds more than " ++ show (docMaxBodyBytes r) ++ " bytes.") (requestRefused ["inputTooLarge"]))]
                 else [])
           ++ optStatus ExpectedUnprocessable
           ++ (if docHasIfMatch r
                 then [("428", response "The required If-Match precondition header is missing." (requestRefused ["preconditionRequired"]))]
                 else [])
           ++ (if docWrites r
                 then [("500", response "The COMMIT was sent and its answer never came; it may have committed." commitUnknown)]
                 else [])
           ++ [("503", response
                 (if docWrites r
                    then "Nothing committed: the installation does not serve this binding, or the call reached no COMMIT. Safe to retry."
                    else "The installation does not serve this binding, or the read did not finish. Safe to retry.")
                 (anyOf [stale, unavailable]))])

paramJson : OpenApiParam -> Json
paramJson p =
  JObject [ ("name", JString (keyText p.paramKey))
          , ("in", JString (case p.paramIn of { ParamInPath => "path"; ParamInQuery => "query"; ParamInHeader => "header" }))
          , ("required", JBool p.paramRequired)
          , ("schema", p.paramSchema) ]

operation : RouteDoc -> Json
operation r =
  JObject ([ ("operationId", JString (docOperation r))
           , ("security", JArray [JObject [("clerk", JArray [])]]) ]
           ++ (if isNil r.docParams then [] else [("parameters", JArray (map paramJson r.docParams))])
           ++ (case r.docBodyMode of
                 BodyJson => [("requestBody", JObject [("required", JBool True), ("content", jsonBody r.docBodySchema)])]
                 BodyNone => []
                 BodyEmptyOrJson => [])
           ++ [("responses", responses r)])

||| The routes as OpenAPI's `paths`: each path once, its operations by their methods' keys, in first-route order (two
||| methods of one path are one path item).
pathsOf : List RouteDoc -> Json
pathsOf docs =
  JObject (map (\p => (p, JObject (map (\r => (case r.docMethod of
                                                  MethodGet => "get"
                                                  MethodPost => "post"
                                                  MethodPut => "put"
                                                  MethodPatch => "patch"
                                                  MethodDelete => "delete", operation r))
                                       (filter (\r => r.docPath == p) docs))))
               (nub (map (.docPath) docs)))

||| A login's OpenAPI document: its routes (each the login's own: Emit.Http builds them from its endpoints), versioned
||| by the login's contract id, so a document changes exactly when what the binding relies on does. A login with no
||| route has no document (`[]`).
export
openApiDocument : (l : LoginSpec) -> (contractId : Digest) -> List (EndpointRoutes l.login.declared) -> Outcome (List Json)
openApiDocument l contract es = mapOutcome document (routeDocs l es)
  where
    document : List RouteDoc -> List Json
    document [] = []
    document docs =
      [JObject
        [ ("openapi", JString "3.2.0")
        , ("info", JObject [("title", JString (loginName l)), ("version", JString (digestHex contract))])
        , ("jsonSchemaDialect", JString "https://json-schema.org/draft/2020-12/schema")
        , ("paths", pathsOf docs)
        , ("components", JObject
            [("securitySchemes", JObject [("clerk", JObject [ ("type", JString "http"), ("scheme", JString "bearer")
                                                             , ("bearerFormat", JString "JWT") ])])]) ]]
