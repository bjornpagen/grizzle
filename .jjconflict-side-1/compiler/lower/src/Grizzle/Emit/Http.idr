||| The HTTP endpoints of a generated module: the `<login>Endpoints` export the edge serves
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| (packages/edge/src/generated.ts `Endpoints<S>`), one `POST /<login>/<role>/<program>` per program an endpoint
||| declaration serves, each with its JSON Schemas, its body's byte bound and its `authorize`, the endpoint's whole
||| typed path (the edge's `E.authorize.read | page | write` over generated JSON codecs).
|||
||| An endpoint is printed only from an `EndpointRoutes`, which holds the access proof C-ACCESS decided for exactly the
||| programs it serves (`EndpointProof endpoint refs`, with `refs` equal to its routes' programs), so an
||| endpoint without its proofs cannot be represented, let alone printed. Loads are never endpoints: the route's
||| program is a read, a page or a write by type (Hyperdrive serves no COPY).
module Grizzle.Emit.Http

import Data.List1
import Grizzle.Base.Prelude
import Grizzle.Types
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| (packages/edge/src/generated.ts `Endpoints<S>`), one route per program an endpoint declaration serves, at its
||| declared method and path (an MCP tool's at `POST /<login>/<role>/<program>`), each with its JSON Schemas, its
||| body's byte bound and its `authorize`, the endpoint's whole typed path (the edge's `E.authorize.read | page |
||| write` over generated JSON codecs).
|||
||| An endpoint is printed only from an `EndpointRoutes`, which holds C-ACCESS's ProvedEndpoint for exactly the
||| programs it serves, one route each, so an endpoint without its proofs cannot be represented, let alone printed.
||| Loads are never endpoints: the route's program is a read, a page or a write by type (Hyperdrive serves no COPY).
module Grizzle.Emit.Http

import Data.List1
import Data.Fin
import Data.String
import Grizzle.Desc.Ast
import Grizzle.Desc.Spec
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Name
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
import Grizzle.Base.Collections
import Grizzle.Refusal
import Grizzle.Json
import Grizzle.Encoding.Sha256
import Grizzle.Emit.TsAst
import Grizzle.Emit.Contract
import Grizzle.Emit.Codecs
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Grizzle.Program
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Grizzle.Program
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.Program
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Program
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Emit.Runtime
import Data.Vect
import Grizzle.Access.Program
import Grizzle.Access.Endpoint

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- JSON Schema 2020-12: the one schema of a wire type, for the routes, OpenAPI 3.2 (Emit.OpenApi) and the MCP
-- catalogue (Emit.Mcp)

obj : List (String, Json) -> Json
obj = JObject

||| An integer schema bounded by its PostgreSQL type's range.
intSchema : Integer -> Integer -> Json
intSchema lo hi = obj [("type", JString "integer"), ("minimum", JInt lo), ("maximum", JInt hi)]

mutual
  ||| A wire type's JSON Schema, as the JSON codecs read and write it: exact integers and numerics as JSON numbers
  ||| written from their exact text, bytes and digests as base64 strings, a text's byte bound as `maxLength` (an upper
  ||| bound on its code points; the encoder checks the bytes), a refinement type's pattern as `pattern` (checked by
  ||| PostgreSQL's domain CHECK, stated here for clients), composites as closed objects with every member required,
  ||| sums as `oneOf` closed objects whose `tag` is a constant.
  export
  jsonSchema : Wire -> Json
  jsonSchema (Scalar WBool)      = obj [("type", JString "boolean")]
  jsonSchema (Scalar WInt2)      = intSchema (-32768) 32767
  jsonSchema (Scalar WInt4)      = intSchema (-2147483648) 2147483647
  jsonSchema (Scalar WInt8)      = intSchema (-9223372036854775808) 9223372036854775807
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
  jsonSchema (Scalar WNatural)   = intSchema 0 9223372036854775807
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  jsonSchema (Scalar WNatural)   = intSchema 0 9223372036854775807
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  jsonSchema (Scalar WNatural)   = intSchema 0 9223372036854775807
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  jsonSchema (Scalar WNatural)   = intSchema 0 9223372036854775807
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  jsonSchema (Scalar WFloat4)    = obj [("type", JString "number")]
  jsonSchema (Scalar WFloat8)    = obj [("type", JString "number")]
  jsonSchema (Scalar (WNumeric _)) = obj [("type", JString "number")]
  jsonSchema (Scalar WTimestamp) = obj [("type", JString "string"), ("description", JString "YYYY-MM-DD HH:MM:SS.ffffff, UTC")]
  jsonSchema (Scalar WDate)      = obj [("type", JString "string"), ("format", JString "date")]
  jsonSchema (Scalar WUuid)      = obj [("type", JString "string"), ("format", JString "uuid")]
  jsonSchema (Scalar WInet)      = obj [("type", JString "string")]
  jsonSchema (Scalar WCidr)      = obj [("type", JString "string")]
  jsonSchema (Scalar WMoney)     = obj [("type", JString "string")]
  jsonSchema (Scalar WSha256)    =
    obj [("type", JString "string"), ("contentEncoding", JString "base64"), ("minLength", JInt 44), ("maxLength", JInt 44)]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  jsonSchema (Bytea bytes)       =
=======
  jsonSchema (Bytea bytes _)     =
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  jsonSchema (Bytea bytes _)     =
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  jsonSchema (Bytea bytes _)     =
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  jsonSchema (Bytea bytes _)     =
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    obj [("type", JString "string"), ("contentEncoding", JString "base64"), ("maxLength", JInt (4 * ((cast bytes + 2) `div` 3)))]
  jsonSchema (Text f)            = obj [("type", JString "string"), ("maxLength", JInt (cast (maxBytes f)))]
  jsonSchema (Domain d w)        = case pattern d of
    Pattern src => withPattern src (jsonSchema w)
    NoPattern   => jsonSchema w
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  jsonSchema (Record _ fs)       = objectSchema fs
  jsonSchema (Array w)           = obj [("type", JString "array"), ("items", jsonSchema w)]
  jsonSchema (Sum (a ::: as)) = obj [("oneOf", JArray (armSchema a :: armSchemas as))]

  ||| A closed object schema: every member required, no other member.
  export
  objectSchema : List (String, Wire) -> Json
  objectSchema fs =
    obj [ ("type", JString "object"), ("properties", obj (propertySchemas fs))
        , ("required", JArray (map (JString . fst) fs)), ("additionalProperties", JBool False) ]

  propertySchemas : List (String, Wire) -> List (String, Json)
  propertySchemas [] = []
  propertySchemas ((k, w) :: rest) = (k, jsonSchema w) :: propertySchemas rest

  armSchema : (String, List (String, Wire)) -> Json
  armSchema (tag, fs) =
    obj [ ("type", JString "object")
        , ("properties", obj (("tag", obj [("const", JString tag)]) :: propertySchemas fs))
        , ("required", JArray (JString "tag" :: map (JString . fst) fs)), ("additionalProperties", JBool False) ]

  armSchemas : List (String, List (String, Wire)) -> List Json
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  jsonSchema (Record fs)       = objectSchema fs
  jsonSchema (Array w)           = obj [("type", JString "array"), ("items", jsonSchema w)]
  jsonSchema (Sum _ (a ::: as)) = obj [("oneOf", JArray (armSchema a :: armSchemas as))]
  jsonSchema (EnumCodes _ hs)       = obj [("type", JString "string"), ("enum", JArray (map (JString . keyText . snd) (forget hs)))]

  ||| A closed object schema: every member required, no other member.
  export
  objectSchema : List (PropKey, Wire) -> Json
  objectSchema fs =
    obj [ ("type", JString "object"), ("properties", obj (propertySchemas fs))
        , ("required", JArray (map (JString . keyText . fst) fs)), ("additionalProperties", JBool False) ]

  propertySchemas : List (PropKey, Wire) -> List (String, Json)
  propertySchemas [] = []
  propertySchemas ((k, w) :: rest) = (keyText k, jsonSchema w) :: propertySchemas rest

  armSchema : (PropKey, List (PropKey, Wire)) -> Json
  armSchema (tag, fs) =
    obj [ ("type", JString "object")
        , ("properties", obj (("tag", obj [("const", JString (keyText tag))]) :: propertySchemas fs))
        , ("required", JArray (JString "tag" :: map (JString . keyText . fst) fs)), ("additionalProperties", JBool False) ]

  armSchemas : List (PropKey, List (PropKey, Wire)) -> List Json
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
  armSchemas [] = []
  armSchemas (a :: as) = armSchema a :: armSchemas as

  ||| A pattern refining a schema: both must hold (`allOf`), so a refinement type over another keeps both patterns.
  withPattern : String -> Json -> Json
  withPattern src inner = obj [("allOf", JArray [inner, obj [("pattern", JString src)]])]

-- ---------------------------------------------------------------------------------------------------------------
-- What an endpoint serves

||| The programs an endpoint may serve: the cases `QueryDb` runs, so a load is not a route by type.
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
data RouteCase : CaseSpec -> Type where
  RouteRead  : RouteCase (ReadCase c ps)
  RoutePage  : RouteCase (PageCase f)
  RouteWrite : RouteCase (WriteCase rs)

||| One route: a program an endpoint serves, which is a read, a page or a write by type.
public export
record Route where
  constructor MkRoute
  program : ProgramSpec
  0 routable : RouteCase (shape program)

||| The proof index of a route: its program's declaration and IR digest. Erased: the digest is the IR's, which only
||| types mention (CompiledProgram's `0 irDigest`).
public export
0 refOf : Route -> ProgramRef
refOf r = MkProgramRef (programPath (program r)) (programDigest (program r))

||| An endpoint declaration of a login, with its routes, the principal (the role) they all run as, and its proof
||| (erased). `refs` equals the routes' programs, so the proof C-ACCESS decided for one set of programs cannot be held
||| beside another; the role every route runs as is the principal's, so it cannot differ from the proved one. The
||| policy review reads the proofs from AccessProofs (Emit.Report).
public export
record EndpointRoutes where
  constructor MkEndpointRoutes
  endpoint : DeclPath
  principal : DeclPath
  login : String
  description : String
  routes : List Route
  0 refs : List ProgramRef
  0 sameRefs : map Http.refOf routes = refs
  0 proved : EndpointProof endpoint principal refs

||| The role an endpoint's routes run as: its principal's name.
export
roleOf : EndpointRoutes -> String
roleOf e = name (declName (principal e))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
data RouteCase : CaseSpec ev k -> Type where
  RouteRead  : RouteCase (ReadCase c ps kids)
  RouteRoleRead : RouteCase (RoleReadCase c)
  RoutePage  : RouteCase (PageCase f)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  RouteWrite : RouteCase (WriteCase rs bs fp)
=======
  RouteWrite : RouteCase (WriteCase rs bs fp es)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  RouteWrite : RouteCase (WriteCase rs bs fp es)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  RouteWrite : RouteCase (WriteCase rs bs fp es)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| A segment of a route's path over its program's input of `k` members: a literal, or a member the path binds, by
||| position, with its scalar wire (Check.Access proved it a scalar parameter of the program, bound once).
public export
data RouteSegment : Nat -> Type where
  SegLiteral : Name -> RouteSegment k
  SegMember  : Fin k -> ScalarWire -> RouteSegment k

||| Where a route answers: its own path, as its endpoint declares it (Desc v7 RouteDesc: its method and segments).
||| An MCP tool has no route: its call (ToolCall) is reached through its door alone, never at an HTTP path.
public export
data RouteAt : Nat -> Type where
  Declared : Method -> NonEmpty (RouteSegment k) -> RouteAt k

||| One route: a program an endpoint serves, which is a read, a page or a write by type, and where it answers.
public export
record Route where
  constructor MkRoute
  program : (ProgramSpec ev)
  0 routable : RouteCase (shape program)
  at : RouteAt (length (input program))

||| An MCP tool's call: a program the tool runs, which is a read, a page or a write by type, with no HTTP address: the
||| login's endpoints export holds it inside its tool (or its SQL tool's audit), outside `http`, so no HTTP request reaches it.
public export
record ToolCall where
  constructor MkToolCall
  program : (ProgramSpec ev)
  0 callable : RouteCase (shape program)

||| An endpoint declaration of a login: its proof (C-ACCESS's ProvedEndpoint, which holds the endpoint, the principal
||| every route runs as and the programs it proved, in its members' order) and one route per proved program, by
||| position, so a route the proof does not cover, or a proved program left unrouted, is not expressible. The policy
||| review reads the proofs from AccessProofs (Emit.Report).
public export
record EndpointRoutes (0 login : UserName) where
  constructor MkEndpointRoutes
  proved : ProvedEndpoint
  routes : List Route
  0 counted : length routes = length (provedEndpointPrograms proved)

||| An endpoint's declaration.
export
endpointOf : EndpointRoutes lg -> DeclPath
endpointOf e = provedEndpointPath e.proved

||| The role an endpoint's routes run as: its principal's name.
export
roleOf : EndpointRoutes lg -> String
roleOf e = (declName (provedEndpointPrincipal e.proved)).name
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

-- ---------------------------------------------------------------------------------------------------------------
-- One route's value

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| `/<login>/<role>/<program>`: the one spelling of a route, which the OpenAPI document and MCP's tools read too.
export
routePath : LoginSpec -> String -> ProgramSpec -> String
routePath l role p = "/" ++ loginName l ++ "/" ++ role ++ "/" ++ programName p

||| The JSON reader of a page request (`R.PageRequest<I, F>`): its input, its size, where it starts, under the input's
||| byte budget (`c.page` for keyset and positioned pages, `c.pageBidirectional` for bidirectional ones).
pageRequestDecoder : PageSpec -> Bits64 -> List (String, Wire) -> TsExpr
pageRequestDecoder form maxBytes fs =
  EArrow [param "j"]
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A route's path, the one spelling the OpenAPI document reads too: its declared segments, each member `{<member>}`
||| (OpenAPI's path template).
export
routePath : LoginSpec -> (role : String) -> Route -> String
routePath l role r = case r.at of
  Declared _ segs => fastConcat (concatMap (\s => ["/", case s of { SegLiteral t => t.text; SegMember i _ => "{" ++ keyText (memberName (index' (input r.program) i)) ++ "}" }]) (neToList segs))

||| A route's method: its declared one.
export
routeMethod : Route -> Method
routeMethod r = case r.at of
  Declared m _ => m


||| The JSON reader of a page request (`R.PageRequest<I, F>`): its input, its size, where it starts, under the input's
||| byte budget (`c.page` for keyset and positioned pages, `c.pageBidirectional` for bidirectional ones).
pageRequestDecoder : PageSpec ev k -> Bits64 -> List (PropKey, Wire) -> TsExpr
pageRequestDecoder form maxBytes fs =
  EArrow [param PJson]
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
    (ERun JsonDecode
       [ bits64Expr maxBytes
       , EKitArrow [] UsesKit []
           (EKit (reader form)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
              [local "j", EKitArrow [paramFor fs "e"] (kitUseFor fs) [] (EObject (jsonMembers FromBody ["input"] fs))]) ])
  where
    reader : PageSpec -> Method JsonKit 2
=======
              [local PJson, EKitArrow [paramFor fs PElem] (kitUseFor fs) [] (EObject (jsonMembers ["input"] fs))]) ])
  where
    reader : PageSpec ev k -> Method JsonKit 2
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
              [local PJson, EKitArrow [paramFor fs PElem] (kitUseFor fs) [] (EObject (jsonMembers ["input"] fs))]) ])
  where
    reader : PageSpec ev k -> Method JsonKit 2
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
              [local PJson, EKitArrow [paramFor fs PElem] (kitUseFor fs) [] (EObject (jsonMembers ["input"] fs))]) ])
  where
    reader : PageSpec ev k -> Method JsonKit 2
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
              [local PJson, EKitArrow [paramFor fs PElem] (kitUseFor fs) [] (EObject (jsonMembers ["input"] fs))]) ])
  where
    reader : PageSpec ev k -> Method JsonKit 2
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    reader (BidirectionalSpec _ _ _ _ _) = JPageBidirectional
    reader _ = JPage

||| A route's input JSON Schema: the program's input; a page's request around it.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
inputSchemaOf : ProgramSpec -> Json
inputSchemaOf p = case shape p of
  PageCase f =>
    obj [ ("type", JString "object")
        , ("properties", obj [ ("input", objectSchema (input p))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
inputSchemaOf : (ProgramSpec ev) -> Json
inputSchemaOf p = case shape p of
  PageCase f =>
    obj [ ("type", JString "object")
        , ("properties", obj [ ("input", objectSchema (inputFields (input p)))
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
                             , ("size", obj [("type", JString "integer"), ("minimum", JInt 1)])
                             , ("from", fromSchema f) ])
        , ("required", JArray [JString "input", JString "size", JString "from"])
        , ("additionalProperties", JBool False) ]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  _ => objectSchema (input p)
=======
  _ => objectSchema (inputFields (input p))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  _ => objectSchema (inputFields (input p))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  _ => objectSchema (inputFields (input p))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  _ => objectSchema (inputFields (input p))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  where
    start : String -> List (String, Json) -> Json
    start tag ms =
      obj [ ("type", JString "object"), ("properties", obj (("tag", obj [("const", JString tag)]) :: ms))
          , ("required", JArray (JString "tag" :: map (JString . fst) ms)), ("additionalProperties", JBool False) ]
    cursor : List (String, Json)
    cursor = [("cursor", obj [("type", JString "string")])]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    fromSchema : PageSpec -> Json
=======
    fromSchema : PageSpec ev k -> Json
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    fromSchema : PageSpec ev k -> Json
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    fromSchema : PageSpec ev k -> Json
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    fromSchema : PageSpec ev k -> Json
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    fromSchema (BidirectionalSpec _ _ _ _ _) =
      obj [("oneOf", JArray [start "First" [], start "After" cursor, start "Last" [], start "Before" cursor])]
    fromSchema _ = obj [("oneOf", JArray [start "First" [], start "After" cursor])]

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A route's output JSON Schema: a read's row or rows, a page of rows with its edges, a write's read-back.
export
outputSchemaOf : ProgramSpec -> Json
outputSchemaOf p = case shape p of
  ReadCase One _  => objectSchema (output p)
  ReadCase Many _ => obj [("type", JString "array"), ("items", objectSchema (output p))]
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A nested read's row schema: its fields, then each child's, a Many child an array of its rows, a One child its row;
||| every member required, no other.
nestedSchema : List (PropKey, Wire) -> List (ChildSpec ev k) -> Json
nestedSchema fs [] = objectSchema fs
nestedSchema fs kids@(_ :: _) =
  obj [ ("type", JString "object"), ("properties", obj (propertySchemas fs ++ kidSchemas kids))
      , ("required", JArray (map (JString . keyText . fst) fs ++ kidNames kids)), ("additionalProperties", JBool False) ]
  where
    kidNames : List (ChildSpec ev k) -> List Json
    kidNames [] = []
    kidNames (MkChildSpec key _ _ _ _ :: rest) = JString (keyText key) :: kidNames rest
    kidSchemas : List (ChildSpec ev k) -> List (String, Json)
    kidSchemas [] = []
    kidSchemas (MkChildSpec key One _ out grand :: rest) = (keyText key, nestedSchema out grand) :: kidSchemas rest
    kidSchemas (MkChildSpec key Many _ out grand :: rest) =
      (keyText key, obj [("type", JString "array"), ("items", nestedSchema out grand)]) :: kidSchemas rest
    kidSchemas (MkChildSpec key AtLeastOne _ out grand :: rest) =
      (keyText key, obj [("type", JString "array"), ("items", nestedSchema out grand)]) :: kidSchemas rest

||| A route's output JSON Schema: a read's row or rows, a page of rows with its edges, a write's read-back.
export
outputSchemaOf : (ProgramSpec ev) -> Json
outputSchemaOf p = case shape p of
  ReadCase One _ kids  => nestedSchema (output p) kids
  ReadCase Many _ kids => obj [("type", JString "array"), ("items", nestedSchema (output p) kids)]
  ReadCase AtLeastOne _ kids => obj [("type", JString "array"), ("items", nestedSchema (output p) kids)]
  RoleReadCase One => objectSchema (output p)
  RoleReadCase Many => obj [("type", JString "array"), ("items", objectSchema (output p))]
  RoleReadCase AtLeastOne => obj [("type", JString "array"), ("items", objectSchema (output p))]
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
  PageCase _      =>
    obj [ ("type", JString "object")
        , ("properties", obj [ ("rows", obj [("type", JString "array"), ("items", objectSchema (output p))])
                             , ("before", edgeSchema), ("after", edgeSchema) ])
        , ("required", JArray [JString "rows", JString "before", JString "after"])
        , ("additionalProperties", JBool False) ]
  _ => objectSchema (output p)
  where
    edge : String -> List (String, Json) -> Json
    edge tag ms =
      obj [ ("type", JString "object"), ("properties", obj (("tag", obj [("const", JString tag)]) :: ms))
          , ("required", JArray (JString "tag" :: map (JString . fst) ms)), ("additionalProperties", JBool False) ]
    edgeSchema : Json
    edgeSchema = obj [("oneOf", JArray [edge "End" [], edge "More" [("cursor", obj [("type", JString "string")])]])]

||| A route's `authorize`: the edge's typed helper for its case over the program, its role and its JSON codecs. The
||| case is the route's (`routable`), so a load or a watch has no clause.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
authorizeOf : LoginSpec -> String -> (p : ProgramSpec) -> (0 _ : RouteCase (shape p)) -> TsExpr
=======
authorizeOf : LoginSpec -> String -> (p : (ProgramSpec ev)) -> (0 _ : RouteCase (shape p)) -> TsExpr
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
authorizeOf : LoginSpec -> String -> (p : (ProgramSpec ev)) -> (0 _ : RouteCase (shape p)) -> TsExpr
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
authorizeOf : LoginSpec -> String -> (p : (ProgramSpec ev)) -> (0 _ : RouteCase (shape p)) -> TsExpr
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
authorizeOf : LoginSpec -> String -> (p : (ProgramSpec ev)) -> (0 _ : RouteCase (shape p)) -> TsExpr
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
authorizeOf l role p routable = go (shape p) routable
  where
    prog : TsExpr
    prog = EName (tsIdent (exportName p))

    roleExpr : TsExpr
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    roleExpr = EProp (EProp (EName (tsIdent (loginExport l))) "roles") role
=======
    roleExpr = EProp (EProp (EName (tsIdent (loginExport l))) "roles") (propKey role)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    roleExpr = EProp (EProp (EName (tsIdent (loginExport l))) "roles") (propKey role)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    roleExpr = EProp (EProp (EName (tsIdent (loginExport l))) "roles") (propKey role)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    roleExpr = EProp (EProp (EName (tsIdent (loginExport l))) "roles") (propKey role)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

    rowOut : TsExpr
    rowOut = jsonRecordEncoder (output p)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    go : (c : CaseSpec) -> (0 _ : RouteCase c) -> TsExpr
    go (ReadCase One _) RouteRead =
      ERun AuthorizeRead [prog, roleExpr, jsonRecordDecoder (maxInputBytes p) (input p), rowOut]
    go (ReadCase Many _) RouteRead =
      ERun AuthorizeRead
        [ prog, roleExpr, jsonRecordDecoder (maxInputBytes p) (input p)
        , EArrow [param "o"] (ERun JsonList [ECall (EProp (local "o") "map") [rowOut]]) ]
    go (PageCase f) RoutePage =
      ERun AuthorizePage
        [prog, roleExpr, pageRequestDecoder f (maxInputBytes p) (input p), ERun JsonPage [rowOut]]
    go (WriteCase _) RouteWrite =
      ERun AuthorizeWrite [prog, roleExpr, jsonRecordDecoder (maxInputBytes p) (input p), rowOut]
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    ||| A read's row as JSON, its children nested.
    readOut : List (ChildSpec ev k) -> TsExpr
    readOut kids = nestedJsonEncoder (output p) kids

    go : (c : CaseSpec ev k) -> (0 _ : RouteCase c) -> TsExpr
    go (ReadCase One _ kids) RouteRead =
      ERun AuthorizeRead [prog, roleExpr, jsonRecordDecoder (maxInputBytes p) (inputFields (input p)), readOut kids]
    go (ReadCase Many _ kids) RouteRead =
      ERun AuthorizeRead
        [ prog, roleExpr, jsonRecordDecoder (maxInputBytes p) (inputFields (input p))
        , EArrow [param POut] (ERun JsonList [EMap (local POut) (readOut kids)]) ]
    go (ReadCase AtLeastOne _ kids) RouteRead =
      ERun AuthorizeRead
        [ prog, roleExpr, jsonRecordDecoder (maxInputBytes p) (inputFields (input p))
        , EArrow [param POut] (ERun JsonList [EMap (local POut) (readOut kids)]) ]
    go (RoleReadCase One) RouteRoleRead =
      ERun AuthorizeRead [prog, roleExpr, jsonRecordDecoder (maxInputBytes p) (inputFields (input p)), rowOut]
    go (RoleReadCase Many) RouteRoleRead =
      ERun AuthorizeRead
        [ prog, roleExpr, jsonRecordDecoder (maxInputBytes p) (inputFields (input p))
        , EArrow [param POut] (ERun JsonList [EMap (local POut) rowOut]) ]
    go (RoleReadCase AtLeastOne) RouteRoleRead =
      ERun AuthorizeRead
        [ prog, roleExpr, jsonRecordDecoder (maxInputBytes p) (inputFields (input p))
        , EArrow [param POut] (ERun JsonList [EMap (local POut) rowOut]) ]
    go (PageCase f) RoutePage =
      ERun AuthorizePage
        [prog, roleExpr, pageRequestDecoder f (maxInputBytes p) (inputFields (input p)), ERun JsonPage [rowOut]]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    go (WriteCase _ _ _) RouteWrite =
      ERun AuthorizeWrite [prog, roleExpr, jsonRecordDecoder (maxInputBytes p) (inputFields (input p)), rowOut]
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    go (WriteCase _ _ _ _) RouteWrite =
      ERun AuthorizeWrite [prog, roleExpr, jsonRecordDecoder (maxInputBytes p) (inputFields (input p)), rowOut]
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    go (WriteCase _ _ _ _) RouteWrite =
      ERun AuthorizeWrite [prog, roleExpr, jsonRecordDecoder (maxInputBytes p) (inputFields (input p)), rowOut]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    go (WriteCase _ _ _ _) RouteWrite =
      ERun AuthorizeWrite [prog, roleExpr, jsonRecordDecoder (maxInputBytes p) (inputFields (input p)), rowOut]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| The most bytes a route's JSON body may hold: its input within the encoder's budget at its worst-case JSON, a
||| page's request envelope around it (Codecs' `maxBodyBytes`), so the edge's 413 never refuses a body the encoder
||| admits.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
bodyBytesOf : ProgramSpec -> Bits64
bodyBytesOf p = case shape p of
  PageCase f => maxBodyBytes (maxInputBytes p) (input p) (pageEnvelopeBytes (cursorOf f))
  _ => maxBodyBytes (maxInputBytes p) (input p) 0
  where
    cursorOf : PageSpec -> List (String, ScalarWire)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
bodyBytesOf : (ProgramSpec ev) -> Bits64
bodyBytesOf p = case shape p of
  PageCase f => maxBodyBytes (maxInputBytes p) (inputFields (input p)) (pageEnvelopeBytes (cursorOf f))
  _ => maxBodyBytes (maxInputBytes p) (inputFields (input p)) 0
  where
    cursorOf : PageSpec ev k -> List (PropKey, ScalarWire)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
    cursorOf (KeysetSpec _ _ k) = forget k
    cursorOf (BidirectionalSpec _ _ _ _ k) = forget k
    cursorOf (PositionedSpec _ m w _) = [(m, w)]

<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| One route as the edge reads it (`HttpEndpoint<S>`).
routeValue : LoginSpec -> EndpointRoutes -> Route -> TsExpr
routeValue l e r =
  let p = program r
      role = roleOf e in
  EObject [ ("method", EString "POST"), ("path", EString (routePath l role p)), ("role", EString role)
          , ("program", EName (tsIdent (exportName p))), ("description", EString (description e))
          , ("inputSchema", jsonValue (inputSchemaOf p)), ("outputSchema", jsonValue (outputSchemaOf p))
          , ("maxBodyBytes", EInteger (cast (bodyBytesOf p))), ("authorize", authorizeOf l role (program r) (routable r)) ]
=======
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    cursorOf (KeysetSpec _ _ k) = forget k
    cursorOf (BidirectionalSpec _ _ _ _ k) = forget k
    -- a positioned page's cursor is its next position, one natural
    cursorOf (PositionedSpec _) = [("position", ScalarOf WNatural)]

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| How the edge reads a path segment's text as the member's JSON: a JSON number, a boolean, or a string (Emit.Http's
||| JSON Schema of the same wire).
segmentJson : ScalarWire -> TsExpr
segmentJson (ScalarOf WBool) = EString "boolean"
segmentJson (ScalarOf WInt2) = EString "number"
segmentJson (ScalarOf WInt4) = EString "number"
segmentJson (ScalarOf WInt8) = EString "number"
segmentJson (ScalarOf WNatural) = EString "number"
segmentJson (ScalarOf WFloat4) = EString "number"
segmentJson (ScalarOf WFloat8) = EString "number"
segmentJson (ScalarOf (WNumeric _)) = EString "number"
segmentJson (ScalarOf _) = EString "string"
segmentJson (TextOf _) = EString "string"
segmentJson (ByteaOf _ _) = EString "string"
segmentJson (DomainOf _ w) = segmentJson w

||| A route's segments as the edge matches them: each a literal, or a member the path binds, with how its text reads.
segmentsValue : LoginSpec -> EndpointRoutes lg -> Route -> TsExpr
segmentsValue l e r = case r.at of
  Declared _ (MkNonEmpty s ss) => EArray (map segment (s :: ss))
  where
    segment : RouteSegment (length (input r.program)) -> TsExpr
    segment (SegLiteral t) = EObject [("kind", EString "literal"), ("text", EString t.text)]
    segment (SegMember i w) =
      EObject [("kind", EString "member"), ("name", EString (keyText (memberName (index' (input r.program) i)))), ("json", segmentJson w)]

||| A call of a program as `role` (`ToolCall<S>`): its role, its program, its JSON Schemas, its body's budget and its
||| authorization, what an HTTP route and an MCP tool hold alike.
callMembers : LoginSpec -> (role : String) -> (p : ProgramSpec ev) -> (0 ok : RouteCase (shape p)) -> List (PropKey, TsExpr)
callMembers l role p ok =
  [ ("role", EString role), ("program", EName (tsIdent (exportName p)))
  , ("inputSchema", jsonValue (inputSchemaOf p)), ("outputSchema", jsonValue (outputSchemaOf p))
  , ("maxBodyBytes", EInteger (cast (bodyBytesOf p))), ("authorize", authorizeOf l role p ok) ]

||| One route as the edge reads it (`HttpEndpoint<S>`): its method, path and segments, then its call.
routeValue : LoginSpec -> EndpointRoutes lg -> Route -> TsExpr
routeValue l e r =
  EObject ([ ("method", EString (wireWord methodWords (routeMethod r))), ("path", EString (routePath l (roleOf e) r))
           , ("segments", segmentsValue l e r) ] ++ callMembers l (roleOf e) (program r) (routable r))

||| An MCP tool's call as the edge reads it (`ToolCall<S>`), run as `role`.
export
toolCallValue : LoginSpec -> (role : String) -> ToolCall -> TsExpr
toolCallValue l role c = EObject (callMembers l role (program c) (callable c))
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

-- ---------------------------------------------------------------------------------------------------------------
-- The endpoints export

||| The name of a login's endpoints export: `<login>Endpoints` (`web` -> `webEndpoints`), one per login, so a module
||| serving two logins exports two.
export
endpointsName : LoginSpec -> TsName
endpointsName l = tsIdent (lowerFirst (loginExport l) ++ "Endpoints")
  where
    lowerFirst : String -> String
    lowerFirst s = case unpack s of
      [] => ""
      (c :: cs) => pack (toLower c :: cs)

||| A login's routes checked: each endpoint is the login's, each route's program names the endpoint's role among its
||| roles, and each path is printed once (the first endpoint's; one program run as one role by an HTTP and an MCP
||| endpoint is one route). Anything else is an ICE naming the endpoint.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
checkedRoutes : LoginSpec -> List EndpointRoutes -> Outcome (List (EndpointRoutes, Route))
checkedRoutes l es = go emptyMap (concatMap (\e => map (\r => (e, r)) (routes e)) es)
  where
    go : TotalMap String () -> List (EndpointRoutes, Route) -> Outcome (List (EndpointRoutes, Route))
    go _ [] = Done []
    go seen ((e, r) :: rest) =
      let path = routePath l (roleOf e) (program r) in
      if login e /= loginName l
        then Internal (MkIce ("Emit.Http: endpoint " ++ name (declName (endpoint e)) ++ " is not login " ++ loginName l ++ "'s"))
        else if not (elem (roleOf e) (roleNames (program r)))
          then Internal (MkIce ("Emit.Http: program " ++ programName (program r) ++ " may not run as " ++ roleOf e))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
checkedRoutes : (l : LoginSpec) -> List (EndpointRoutes l.login.declared) -> Outcome (List (EndpointRoutes l.login.declared, Route))
checkedRoutes l es = go emptyMap (concatMap (\e => map (\r => (e, r)) (routes e)) es)
  where
    go : TotalMap String () -> List (EndpointRoutes l.login.declared, Route) -> Outcome (List (EndpointRoutes l.login.declared, Route))
    go _ [] = Done []
    go seen ((e, r) :: rest) =
      let path = wireWord methodWords (routeMethod r) ++ " " ++ routePath l (roleOf e) r in
      if not (elem (roleOf e) (roleNames (program r)))
          then Internal (MkIce InEmitHttp (Rejected ProgramRole (SubjectDecl (endpointOf e))))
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
          else case lookupMap path seen of
            Found () => go seen rest
            Missing  => mapOutcome ((e, r) ::) (go (insertMap path () seen) rest)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A login's endpoints export: `{ login, http, mcp }`, typed `E.Endpoints<R.QueryDb | R.Deadline>`, and the edge
||| import, or nothing when the login has no route. `mcpValues` are Emit.Mcp's MCP endpoint values for the same login
||| (each tool names one of these routes).
export
endpointsDecls : LoginSpec -> List EndpointRoutes -> (mcpValues : List TsExpr) -> Outcome (List TsDecl)
endpointsDecls l es mcpValues =
  mapOutcome
    (\rs => case rs of
       [] => []
       _ =>
         [ DImport Edge
         , DConst (endpointsName l)
             (TRun TyEndpoints [TUnion (TRun TyQueryDb [] ::: [TRun TyDeadline []])])
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A login's endpoints export: `{ login, http, mcp }`, typed `E.Endpoints<"<login>", E.Query<"<login>">>`, and the edge
||| import, or nothing when the login has neither a route nor an MCP endpoint. `http` holds its declared routes alone;
||| `mcpValues` are Emit.Mcp's MCP endpoint values for the same login, each tool holding its own call.
export
endpointsDecls : (l : LoginSpec) -> List (EndpointRoutes l.login.declared) -> (mcpValues : List TsExpr) -> Outcome (List TsDecl)
endpointsDecls l es mcpValues =
  mapOutcome
    (\rs => case (rs, mcpValues) of
       ([], []) => []
       _ =>
         [ DImport Edge
         , DConst (endpointsName l)
             (TRun TyEndpoints [TLitString (loginName l), TRun TyQuery [TLitString (loginName l)]])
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
             (frozen (EObject [ ("login", EName (tsIdent (loginExport l)))
                              , ("http", EArray (map (\(e, r) => routeValue l e r) rs))
                              , ("mcp", EArray mcpValues) ])) ])
    (checkedRoutes l es)

||| Every route of a login with its JSON Schemas and path: what Emit.OpenApi and Emit.Mcp's catalogue print.
public export
record RouteDoc where
  constructor MkRouteDoc
  docPath : String
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  docOperation : String
  docDescription : String
=======
  docMethod : Method
  docOperation : String
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  docMethod : Method
  docOperation : String
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  docMethod : Method
  docOperation : String
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  docMethod : Method
  docOperation : String
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  docWrites : Bool
  docInput : Json
  docOutput : Json
  docMaxBodyBytes : Bits64

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A login's routes as documented: the checked routes, each once (an ICE in checkedRoutes leaves no document).
export
routeDocs : LoginSpec -> List EndpointRoutes -> List RouteDoc
routeDocs l es = case checkedRoutes l es of
  Done rs => map doc rs
  _ => []
  where
    doc : (EndpointRoutes, Route) -> RouteDoc
    doc (e, r) = let p = program r in
      MkRouteDoc (routePath l (roleOf e) p) (roleOf e ++ "." ++ programName p) (description e) (caseWrites (shape p))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A login's routes as documented: the checked routes, each once, or checkedRoutes' internal error.
export
routeDocs : (l : LoginSpec) -> List (EndpointRoutes l.login.declared) -> Outcome (List RouteDoc)
routeDocs l es = mapOutcome (map doc) (checkedRoutes l es)
  where
    doc : (EndpointRoutes l.login.declared, Route) -> RouteDoc
    doc (e, r) = let p = program r in
      MkRouteDoc (routePath l (roleOf e) r) (routeMethod r) (roleOf e ++ "." ++ programName p) (caseWrites (shape p))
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
                 (inputSchemaOf p) (outputSchemaOf p) (bodyBytesOf p)
