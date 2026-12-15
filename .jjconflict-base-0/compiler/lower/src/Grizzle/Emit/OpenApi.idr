||| A login's OpenAPI 3.2 document (`openapi/<root>/<login>.json`): every HTTP route the login's endpoints export
||| serves (`POST /<login>/<role>/<program>`), its request and response bodies as the JSON Schema 2020-12 objects the
||| edge validates against (Emit.Http), Clerk's bearer token as its one security scheme, and each status the edge can
||| answer for that route (packages/edge/src/errors.ts): a read never answers 409 or 500, a write may.
|||
||| Architecture section 2.15 keeps OpenAPI against GraphQL open; this document is OpenAPI's form of the same routes,
||| printed from the same proved endpoints, so it states nothing the routes do not.
module Grizzle.Emit.OpenApi

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Grizzle.Base.Prelude
import Grizzle.Json
import Grizzle.Encoding.Sha256
import Grizzle.Emit.Codecs
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Data.List
import Grizzle.Base.Prelude
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Json
import Grizzle.Encoding.Sha256
import Grizzle.Emit.Codecs
import Grizzle.Program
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
domainRefused = errorArm "DomainRefused" [("domain", string)]
=======
domainRefused = errorArm "DomainRefused" [("schema", string), ("domain", string)]
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
domainRefused = errorArm "DomainRefused" [("schema", string), ("domain", string)]
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
domainRefused = errorArm "DomainRefused" [("schema", string), ("domain", string)]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
domainRefused = errorArm "DomainRefused" [("schema", string), ("domain", string)]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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

anyOf : List Json -> Json
anyOf [x] = x
anyOf xs = JObject [("oneOf", JArray xs)]

jsonBody : Json -> Json
jsonBody schema = JObject [("application/json", JObject [("schema", schema)])]

response : String -> Json -> Json
response what schema = JObject [("description", JString what), ("content", jsonBody schema)]

||| The statuses the edge answers for a route, in ascending order, each with the exact error bodies it can carry
||| (`refusalStatus` and `callStatus`): a read never answers 409 or 500, a write may. 413 states the route's bound.
responses : RouteDoc -> Json
responses r =
  JObject ([ ("200", response "The program's output." (docOutput r))
           , ("400", response "The body is not the program's input, or a refinement type's CHECK refused it."
                       (anyOf [requestRefused ["input"], inputRefused, domainRefused]))
           , ("401", response "No Clerk session token, or one that does not verify or has expired."
                       (requestRefused ["unauthenticated", "tokenExpired"]))
           , ("403", response "The session's claims are not the route's role's." (requestRefused ["forbidden"])) ]
           ++ (if docWrites r
                 then [("409", response "A constraint refused the write; its violating keys when the read confirmed them." refused)]
                 else [])
           ++ [ ("413", response ("The body holds more than " ++ show (docMaxBodyBytes r) ++ " bytes.") (requestRefused ["inputTooLarge"])) ]
           ++ (if docWrites r
                 then [("500", response "The COMMIT was sent and its answer never came; it may have committed." commitUnknown)]
                 else [])
           ++ [("503", response
                 (if docWrites r
                    then "Nothing committed: the installation does not serve this binding, or the call reached no COMMIT. Safe to retry."
                    else "The installation does not serve this binding, or the read did not finish. Safe to retry.")
                 (anyOf [stale, unavailable]))])

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
postOperation : RouteDoc -> Json
postOperation r =
  JObject [ ("operationId", JString (docOperation r)), ("description", JString (docDescription r))
=======
operation : RouteDoc -> Json
operation r =
  JObject [ ("operationId", JString (docOperation r))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
operation : RouteDoc -> Json
operation r =
  JObject [ ("operationId", JString (docOperation r))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
operation : RouteDoc -> Json
operation r =
  JObject [ ("operationId", JString (docOperation r))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
operation : RouteDoc -> Json
operation r =
  JObject [ ("operationId", JString (docOperation r))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
          , ("security", JArray [JObject [("clerk", JArray [])]])
          , ("requestBody", JObject [("required", JBool True), ("content", jsonBody (docInput r))])
          , ("responses", responses r) ]

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The routes as OpenAPI's `paths`: each path once, its operations by their methods' keys, in first-route order (two
||| methods of one path are one path item).
pathsOf : List RouteDoc -> Json
pathsOf docs =
  JObject (map (\p => (p, JObject (map (\r => (case r.docMethod of { MethodGet => "get"; MethodPost => "post" }, operation r))
                                       (filter (\r => r.docPath == p) docs))))
               (nub (map (.docPath) docs)))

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
||| A login's OpenAPI document: its routes (each the login's own: Emit.Http builds them from its endpoints), versioned
||| by the login's contract id, so a document changes exactly when what the binding relies on does. A login with no
||| route has no document (`[]`).
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
openApiDocument : LoginSpec -> (contractId : Digest) -> List EndpointRoutes -> List Json
openApiDocument l contract es = case routeDocs l es of
  [] => []
  docs =>
    [JObject
      [ ("openapi", JString "3.2.0")
      , ("info", JObject [("title", JString (loginName l)), ("version", JString (digestHex contract))])
      , ("jsonSchemaDialect", JString "https://json-schema.org/draft/2020-12/schema")
      , ("paths", JObject (map (\r => (docPath r, JObject [("post", postOperation r)])) docs))
      , ("components", JObject
          [("securitySchemes", JObject [("clerk", JObject [ ("type", JString "http"), ("scheme", JString "bearer")
                                                           , ("bearerFormat", JString "JWT") ])])]) ]]
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
