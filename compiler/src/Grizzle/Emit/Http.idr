||| The HTTP endpoints of a generated module: the `<login>Endpoints` export the edge serves
||| (packages/edge/src/generated.ts `Endpoints<S>`), one route per program an endpoint declaration serves, at its
||| declared method and path (an MCP tool's at `POST /<login>/<role>/<program>`), each with its JSON Schemas, its
||| body's byte bound and its `authorize`, the endpoint's whole typed path (the edge's `E.authorize.read | page |
||| write` over generated JSON codecs).
|||
||| An endpoint is printed only from an `EndpointRoutes`, which holds C-ACCESS's ProvedEndpoint for exactly the
||| programs it serves, one route each, so an endpoint without its proofs cannot be represented, let alone printed.
||| Loads are never endpoints: the route's program is a read, a page or a write by type (Hyperdrive serves no COPY).
module Grizzle.Emit.Http

import Data.List
import Data.List1
import Data.Fin
import Data.String
import Grizzle.Desc.Ast
import Grizzle.Desc.Spec
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Name
import Grizzle.Base.Collections
import Grizzle.Refusal
import Grizzle.Json
import Grizzle.Encoding.Sha256
import Grizzle.Emit.TsAst
import Grizzle.Emit.Contract
import Grizzle.Emit.Codecs
import Grizzle.Emit.Js
import Grizzle.Program
import Grizzle.Emit.Runtime
import Data.Vect
import Grizzle.Access.Program
import Grizzle.Access.Endpoint

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- JSON Schema 2020-12: the one schema of a wire type, for the routes, OpenAPI 3.2 (Emit.OpenApi) and the MCP
-- catalogue (Emit.Mcp)


||| An integer schema bounded by its PostgreSQL type's range.
intSchema : Integer -> Integer -> Json
intSchema lo hi = JObject [("type", JString "integer"), ("minimum", JInt lo), ("maximum", JInt hi)]

mutual
  ||| A wire type's JSON Schema, as the JSON codecs read and write it: exact integers and numerics as JSON numbers
  ||| written from their exact text, bytes and digests as base64 strings, a text's byte bound as `maxLength` (an upper
  ||| bound on its code points; the encoder checks the bytes), a refinement type's pattern as `pattern` (checked by
  ||| PostgreSQL's domain CHECK, stated here for clients), composites as closed objects with every member required,
  ||| sums as `oneOf` closed objects whose `tag` is a constant.
  export
  jsonSchema : Wire -> Json
  jsonSchema (Scalar WBool)      = JObject [("type", JString "boolean")]
  jsonSchema (Scalar WInt2)      = intSchema (-32768) 32767
  jsonSchema (Scalar WInt4)      = intSchema (-2147483648) 2147483647
  jsonSchema (Scalar WInt8)      = intSchema (-9223372036854775808) 9223372036854775807
  jsonSchema (Scalar WNatural)   = intSchema 0 9223372036854775807
  jsonSchema (Scalar WFloat4)    = JObject [("type", JString "number")]
  jsonSchema (Scalar WFloat8)    = JObject [("type", JString "number")]
  jsonSchema (Scalar (WNumeric NumericIntegral)) = JObject [("type", JString "integer")]
  jsonSchema (Scalar (WNumeric _)) = JObject [("type", JString "number")]
  jsonSchema (Scalar WTimestamp) = JObject [("type", JString "string"), ("description", JString "YYYY-MM-DD HH:MM:SS.ffffff, UTC")]
  jsonSchema (Scalar WInt4Range) =
    let endpoint = intSchema (-2147483648) 2147483647 in
    JObject [ ("type", JString "object"), ("properties", JObject [("start", endpoint), ("end", endpoint)])
            , ("required", JArray [JString "start", JString "end"]), ("additionalProperties", JBool False) ]
  jsonSchema (Scalar WInt8Range) =
    let endpoint = intSchema (-9223372036854775808) 9223372036854775807 in
    JObject [ ("type", JString "object"), ("properties", JObject [("start", endpoint), ("end", endpoint)])
            , ("required", JArray [JString "start", JString "end"]), ("additionalProperties", JBool False) ]
  jsonSchema (Scalar WDateRange) =
    let endpoint = JObject [("type", JString "string"), ("format", JString "date")] in
    JObject [ ("type", JString "object"), ("properties", JObject [("start", endpoint), ("end", endpoint)])
            , ("required", JArray [JString "start", JString "end"]), ("additionalProperties", JBool False) ]
  jsonSchema (Scalar WTstzRange) =
    let endpoint = JObject [("type", JString "string"), ("description", JString "YYYY-MM-DD HH:MM:SS.ffffff, UTC")] in
    JObject [ ("type", JString "object"), ("properties", JObject [("start", endpoint), ("end", endpoint)])
            , ("required", JArray [JString "start", JString "end"]), ("additionalProperties", JBool False) ]
  jsonSchema (Scalar WDate)      = JObject [("type", JString "string"), ("format", JString "date")]
  jsonSchema (Scalar WUuid)      = JObject [("type", JString "string"), ("format", JString "uuid")]
  jsonSchema (Scalar WInet)      = JObject [("type", JString "string")]
  jsonSchema (Scalar WCidr)      = JObject [("type", JString "string")]
  jsonSchema (Scalar WMoney)     = JObject [("type", JString "string")]
  jsonSchema (Scalar WSha256)    =
    JObject [("type", JString "string"), ("contentEncoding", JString "base64"), ("minLength", JInt 44), ("maxLength", JInt 44)]
  jsonSchema (Bytea bytes _)     =
    JObject [("type", JString "string"), ("contentEncoding", JString "base64"), ("maxLength", JInt (4 * ((cast bytes + 2) `div` 3)))]
  jsonSchema (Vector d _ _)      =
    JObject [ ("type", JString "array"), ("items", JObject [("type", JString "number")])
            , ("minItems", JInt (cast d)), ("maxItems", JInt (cast d)) ]
  jsonSchema (Text f)            = JObject [("type", JString "string"), ("maxLength", JInt (cast (maxBytes f)))]
  jsonSchema (Domain d w)        =
    let inner = withBounds d.bounds (jsonSchema w) in
    case pattern d of
      Pattern src => withPattern src inner
      NoPattern   => inner
  jsonSchema (Record fs)       = objectSchema fs
  jsonSchema (Array w)           = JObject [("type", JString "array"), ("items", jsonSchema w)]
  jsonSchema (Sum _ _ (a ::: as)) = JObject [("oneOf", JArray (armSchema a :: armSchemas as))]
  jsonSchema (EnumCodes _ [])       = JObject [("not", JObject [])]
  jsonSchema (EnumCodes _ hs@(_ :: _)) = JObject [("type", JString "string"), ("enum", JArray (map (JString . keyText . snd) hs))]
  jsonSchema (EnumSet _ []) =
    JObject [("type", JString "array"), ("items", JObject [("not", JObject [])]), ("maxItems", JInt 0), ("uniqueItems", JBool True)]
  jsonSchema (EnumSet _ hs@(_ :: _)) =
    JObject [ ("type", JString "array")
            , ("items", JObject [("type", JString "string"), ("enum", JArray (map (JString . keyText . snd) hs))])
            , ("uniqueItems", JBool True) ]

  ||| A closed object schema: every member required, no other member.
  export
  objectSchema : List (PropKey, Wire) -> Json
  objectSchema fs =
    JObject [ ("type", JString "object"), ("properties", JObject (propertySchemas fs))
        , ("required", JArray (map (JString . keyText . fst) fs)), ("additionalProperties", JBool False) ]

  propertySchemas : List (PropKey, Wire) -> List JsonMember
  propertySchemas [] = []
  propertySchemas ((k, w) :: rest) = (keyText k, jsonSchema w) :: propertySchemas rest

  armSchema : (PropKey, List (PropKey, Wire)) -> Json
  armSchema (tag, fs) = taggedSchema (keyText tag) (propertySchemas fs)

  ||| A closed object schema of a variant: its `tag` the constant given, then its members, every one required.
  taggedSchema : String -> List JsonMember -> Json
  taggedSchema tag ms =
    JObject [ ("type", JString "object"), ("properties", JObject (("tag", JObject [("const", JString tag)]) :: ms))
            , ("required", JArray (JString "tag" :: map (JString . fst) ms)), ("additionalProperties", JBool False) ]

  armSchemas : List (PropKey, List (PropKey, Wire)) -> List Json
  armSchemas [] = []
  armSchemas (a :: as) = armSchema a :: armSchemas as

  ||| A pattern refining a schema: both must hold (`allOf`), so a refinement type over another keeps both patterns.
  withPattern : String -> Json -> Json
  withPattern src inner = JObject [("allOf", JArray [inner, JObject [("pattern", JString src)]])]

  ||| Tightens a numeric schema with a refinement type's proven integer bounds, replacing the underlying type's wider
  ||| `minimum` / `maximum` so clients see the refinement's real range.
  withBounds : DomainBounds -> Json -> Json
  withBounds NoBounds inner = inner
  withBounds (AtLeastBound lo) (JObject ms) =
    JObject (filter (\(k, _) => k /= "minimum") ms ++ [("minimum", JInt lo)])
  withBounds (AtMostBound hi) (JObject ms) =
    JObject (filter (\(k, _) => k /= "maximum") ms ++ [("maximum", JInt hi)])
  withBounds (BetweenBounds lo hi) (JObject ms) =
    JObject (filter (\(k, _) => k /= "minimum" && k /= "maximum") ms ++ [("minimum", JInt lo), ("maximum", JInt hi)])
  withBounds _ inner = inner

-- ---------------------------------------------------------------------------------------------------------------
-- What an endpoint serves

||| The programs an endpoint may serve: the cases `QueryDb` runs, so a load is not a route by type.
public export
data RouteCase : CaseSpec ev k -> Type where
  RouteRead  : RouteCase (ReadCase c ps kids rs)
  RouteRoleRead : RouteCase (RoleReadCase c calls)
  RoutePage  : RouteCase (PageCase f kids rs)
  RouteWrite : RouteCase (WriteCase rs bs fp es cs calls)
  RouteSnapshot : RouteCase (SnapshotCase bs rs)
  RouteRoleSnapshot : RouteCase (RoleSnapshotCase sh calls)

||| A segment of a route's path over its program's input of `k` members: a literal, or a member the path binds, by
||| position, with its scalar wire (Check.Access proved it a scalar parameter of the program, bound once).
public export
data RouteSegment : Nat -> Type where
  SegLiteral : Name -> RouteSegment k
  SegMember  : Fin k -> ScalarWire -> RouteSegment k

||| A URL query parameter of a route over its program's input of `k` members: its URL key, the member position it
||| binds, its scalar wire, and its presence (`required` or `defaulted`).
public export
record RouteQueryParam (k : Nat) where
  constructor MkRouteQueryParam
  queryName : Name
  memberIdx : Fin k
  wire : ScalarWire
  presence : QueryPresenceDesc

||| How a route reads an HTTP request body: `BodyNone` (GET, ignores body), `BodyEmptyOrJson` (write whose parameters
||| are all bound outside the body: accepts 0 bytes as `{}` or a JSON object), or `BodyJson` (requires a JSON body).
public export
data RouteBodyMode = BodyNone | BodyEmptyOrJson | BodyJson

public export
Eq RouteBodyMode where
  BodyNone == BodyNone = True
  BodyEmptyOrJson == BodyEmptyOrJson = True
  BodyJson == BodyJson = True
  _ == _ = False

||| A route's lowered HTTP cache policy over its program's input of `k` members.
public export
data RouteCache : Nat -> Type where
  EmitNoStore : RouteCache k
  EmitNoCache : RouteCache k
  EmitPrivateMaxAge : PositiveInt -> RouteCache k
  EmitImmutable : RouteCache k
  EmitValidator : (ifNoneMatchMember : Fin k)
               -> (target : ValidatorTargetDesc)
               -> (stampField : Name)
               -> (matchedField : Name)
               -> RouteCache k

||| A route's lowered HTTP `If-Match` precondition binding over its program's input of `k` members.
public export
data RouteIfMatch : Nat -> Type where
  EmitIfMatchNone : RouteIfMatch k
  EmitIfMatchParam : (memberIdx : Fin k) -> (wire : ScalarWire) -> RouteIfMatch k

||| Where a route answers: its own path, query parameters, success status, cache policy and `If-Match` binding.
||| An MCP tool has no route: its call (ToolCall) is reached through its door alone, never at an HTTP path.
public export
data RouteAt : Nat -> Type where
  Declared : Method -> NonEmpty (RouteSegment k) -> List (RouteQueryParam k) -> SuccessStatus -> RouteCache k -> RouteIfMatch k -> RouteAt k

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
record EndpointRoutes (0 login : IdentName) where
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
roleOf : EndpointRoutes lg -> UserName
roleOf e = (declName (provedEndpointPrincipal e.proved)).name

-- ---------------------------------------------------------------------------------------------------------------
-- One route's value

||| A route's path, the one spelling the OpenAPI document reads too: its declared segments, each member `{<member>}`
||| (OpenAPI's path template).
export
routePath : LoginSpec -> Route -> String
routePath l r = case r.at of
  Declared _ segs _ _ _ _ => fastConcat (concatMap (\s => ["/", case s of { SegLiteral t => t.text; SegMember i _ => "{" ++ keyText (memberName (index' (input r.program) i)) ++ "}" }]) (neToList segs))

||| A route's method: its declared one.
export
routeMethod : Route -> Method
routeMethod r = case r.at of
  Declared m _ _ _ _ _ => m

||| A route's query parameters.
export
routeQuery : (r : Route) -> List (RouteQueryParam (length (input (program r))))
routeQuery r = case r.at of
  Declared _ _ qs _ _ _ => qs

||| A route's declared HTTP success status.
export
routeStatus : Route -> SuccessStatus
routeStatus r = case r.at of
  Declared _ _ _ s _ _ => s

||| A route's lowered cache policy.
export
routeCache : (r : Route) -> RouteCache (length (input (program r)))
routeCache r = case r.at of
  Declared _ _ _ _ c _ => c

||| A route's lowered If-Match binding.
export
routeIfMatch : (r : Route) -> RouteIfMatch (length (input (program r)))
routeIfMatch r = case r.at of
  Declared _ _ _ _ _ im => im

||| Every input member position bound outside the HTTP body (path segments, query parameters and HTTP headers).
export
routeBoundMembers : (r : Route) -> List (Fin (length (input (program r))))
routeBoundMembers r = case r.at of
  Declared _ segs qs _ c im => segMembers (neToList segs) ++ map (.memberIdx) qs ++ cacheMember c ++ ifMatchMember im
  where
    segMembers : List (RouteSegment k) -> List (Fin k)
    segMembers [] = []
    segMembers (SegLiteral _ :: rest) = segMembers rest
    segMembers (SegMember i _ :: rest) = i :: segMembers rest
    cacheMember : RouteCache k -> List (Fin k)
    cacheMember (EmitValidator i _ _ _) = [i]
    cacheMember _ = []
    ifMatchMember : RouteIfMatch k -> List (Fin k)
    ifMatchMember (EmitIfMatchParam j _) = [j]
    ifMatchMember EmitIfMatchNone = []

||| Whether every position below `k` is in `ns`.
allFinsBound : (k : Nat) -> List (Fin k) -> Bool
allFinsBound k ns = all (\i => elem i ns) (fins k)
  where
    fins : (n : Nat) -> List (Fin n)
    fins Z = []
    fins (S m) = Data.Fin.FZ :: map Data.Fin.FS (fins m)

||| Whether a route reads no body (`BodyNone`), accepts empty or JSON (`BodyEmptyOrJson`), or requires JSON (`BodyJson`).
export
routeBodyMode : Route -> RouteBodyMode
routeBodyMode r = case routeMethod r of
  MethodGet => BodyNone
  _ => case shape (program r) of
    PageCase _ _ _ => BodyJson
    _ => if allFinsBound (length (input (program r))) (routeBoundMembers r) then BodyEmptyOrJson else BodyJson


||| The JSON reader of a page request (`R.PageRequest<I, F>`): its input, its size, where it starts, under the input's
||| byte budget (`c.page` for keyset and positioned pages, `c.pageBidirectional` for bidirectional ones).
pageRequestDecoder : PageSpec ev k -> Bits64 -> List (PropKey, Wire) -> TsExpr
pageRequestDecoder form maxBytes fs =
  EArrow [param PJson]
    (ERun JsonDecode
       [ bits64Expr maxBytes
       , EKitArrow [] UsesKit []
           (EKit (reader form)
              [local PJson, EKitArrow [paramFor fs PElem] (kitUseFor fs) [] (EObject (jsonMembers ["input"] fs))]) ])
  where
    reader : PageSpec ev k -> Method JsonKit 2
    reader (BidirectionalSpec _ _ _ _ _) = JPageBidirectional
    reader _ = JPage

||| A page request envelope JSON Schema (`{ input, size, from }`) over the given input members.
pageEnvelopeSchema : PageSpec ev k -> List (PropKey, Wire) -> Json
pageEnvelopeSchema f fs =
  JObject [ ("type", JString "object")
      , ("properties", JObject [ ("input", objectSchema fs)
                           , ("size", JObject [("type", JString "integer"), ("minimum", JInt 1)])
                           , ("from", fromSchema f) ])
      , ("required", JArray [JString "input", JString "size", JString "from"])
      , ("additionalProperties", JBool False) ]
  where
    cursor : List JsonMember
    cursor = [("cursor", JObject [("type", JString "string")])]
    fromSchema : PageSpec ev k -> Json
    fromSchema (BidirectionalSpec _ _ _ _ _) =
      JObject [("oneOf", JArray [taggedSchema "First" [], taggedSchema "After" cursor, taggedSchema "Last" [], taggedSchema "Before" cursor])]
    fromSchema _ = JObject [("oneOf", JArray [taggedSchema "First" [], taggedSchema "After" cursor])]

||| A route's input JSON Schema: the program's input; a page's request around it.
export
inputSchemaOf : (ProgramSpec ev) -> Json
inputSchemaOf p = case shape p of
  PageCase f _ _ => pageEnvelopeSchema f (inputFields (input p))
  _ => objectSchema (inputFields (input p))

||| A nested read's row schema: its fields, then each child's, a Many child an array of its rows, a One child its row;
||| every member required, no other.
nestedSchema : List (PropKey, Wire) -> List (ChildSpec ev k) -> Json
nestedSchema fs [] = objectSchema fs
nestedSchema fs kids@(_ :: _) =
  JObject [ ("type", JString "object"), ("properties", JObject (propertySchemas fs ++ kidSchemas kids))
      , ("required", JArray (map (JString . keyText . fst) fs ++ kidNames kids)), ("additionalProperties", JBool False) ]
  where
    kidNames : List (ChildSpec ev k) -> List Json
    kidNames [] = []
    kidNames (MkChildSpec key _ _ _ _ :: rest) = JString (keyText key) :: kidNames rest
    kidSchemas : List (ChildSpec ev k) -> List JsonMember
    kidSchemas [] = []
    kidSchemas (MkChildSpec key One _ out grand :: rest) = (keyText key, nestedSchema out grand) :: kidSchemas rest
    kidSchemas (MkChildSpec key Many _ out grand :: rest) =
      (keyText key, JObject [("type", JString "array"), ("items", nestedSchema out grand)]) :: kidSchemas rest
    kidSchemas (MkChildSpec key AtLeastOne _ out grand :: rest) =
      (keyText key, JObject [("type", JString "array"), ("items", nestedSchema out grand)]) :: kidSchemas rest

nestedShapeSchema : List (PropKey, Wire) -> List ChildShape -> Json
nestedShapeSchema fs [] = objectSchema fs
nestedShapeSchema fs kids@(_ :: _) =
  JObject [ ("type", JString "object"), ("properties", JObject (propertySchemas fs ++ kidSchemas kids))
      , ("required", JArray (map (JString . keyText . fst) fs ++ kidNames kids)), ("additionalProperties", JBool False) ]
  where
    kidNames : List ChildShape -> List Json
    kidNames [] = []
    kidNames (MkChildShape key _ _ _ :: rest) = JString (keyText key) :: kidNames rest
    kidSchemas : List ChildShape -> List JsonMember
    kidSchemas [] = []
    kidSchemas (MkChildShape key One out grand :: rest) = (keyText key, nestedShapeSchema out grand) :: kidSchemas rest
    kidSchemas (MkChildShape key Many out grand :: rest) =
      (keyText key, JObject [("type", JString "array"), ("items", nestedShapeSchema out grand)]) :: kidSchemas rest
    kidSchemas (MkChildShape key AtLeastOne out grand :: rest) =
      (keyText key, JObject [("type", JString "array"), ("items", nestedShapeSchema out grand)]) :: kidSchemas rest

snapshotOutputSchema : List1 BodyShape -> Json
snapshotOutputSchema shapes =
  let bs = forget shapes in
  JObject [ ("type", JString "object")
          , ("properties", JObject (map bodyMember bs))
          , ("required", JArray (map (\b => JString (keyText b.bodyKey)) bs))
          , ("additionalProperties", JBool False) ]
  where
    bodyMember : BodyShape -> JsonMember
    bodyMember (MkBodyShape key One out kids) = (keyText key, nestedShapeSchema out kids)
    bodyMember (MkBodyShape key Many out kids) =
      (keyText key, JObject [("type", JString "array"), ("items", nestedShapeSchema out kids)])
    bodyMember (MkBodyShape key AtLeastOne out kids) =
      (keyText key, JObject [("type", JString "array"), ("items", nestedShapeSchema out kids)])

||| The distinct arm tag names of a write's expected conflicts, in declaration order.
uniqueArms : List ExpectedArmSpec -> List IdentName
uniqueArms = nub . map (.arm)

||| A route's output JSON Schema: a read's row or rows, a page of rows with its edges, a snapshot's closed body object,
||| or a write's read-back or tagged expected-conflict union.
export
outputSchemaOf : (ProgramSpec ev) -> Json
outputSchemaOf p = case shape p of
  ReadCase One _ kids _ => nestedSchema (output p) kids
  ReadCase Many _ kids _ => JObject [("type", JString "array"), ("items", nestedSchema (output p) kids)]
  ReadCase AtLeastOne _ kids _ => JObject [("type", JString "array"), ("items", nestedSchema (output p) kids)]
  RoleReadCase One _ => objectSchema (output p)
  RoleReadCase Many _ => JObject [("type", JString "array"), ("items", objectSchema (output p))]
  RoleReadCase AtLeastOne _ => JObject [("type", JString "array"), ("items", objectSchema (output p))]
  SnapshotCase bs _ => snapshotOutputSchema (map bodyShape bs)
  RoleSnapshotCase sh _ => snapshotOutputSchema sh
  PageCase _ kids _ =>
    JObject [ ("type", JString "object")
        , ("properties", JObject [ ("rows", JObject [("type", JString "array"), ("items", nestedSchema (output p) kids)])
                             , ("before", edgeSchema), ("after", edgeSchema) ])
        , ("required", JArray [JString "rows", JString "before", JString "after"])
        , ("additionalProperties", JBool False) ]
  WriteCase _ _ _ arms (ArmedCommit cs) _ =>
    let committed = map (\c => taggedSchema (identNameText c.arm) (propertySchemas c.output ++ [("row", objectSchema (output p))])) (forget cs)
        ok = map (\arm => taggedSchema (identNameText arm) []) (uniqueArms (filter (\a => a.status == ExpectedOk) arms)) in
    JObject [ ("type", JString "object")
            , ("oneOf", JArray (committed ++ ok))
            , ("discriminator", JObject [("propertyName", JString "tag")]) ]
  WriteCase _ _ _ arms@(_ :: _) PlainCommit _ =>
    let committed = taggedSchema "committed" [("row", objectSchema (output p))] in
    case uniqueArms (filter (\a => a.status == ExpectedOk) arms) of
      [] => committed
      ok@(_ :: _) =>
        JObject [ ("type", JString "object")
                , ("oneOf", JArray (committed :: map (\arm => taggedSchema (identNameText arm) []) ok)) ]
  _ => objectSchema (output p)
  where
    edgeSchema : Json
    edgeSchema = JObject [("oneOf", JArray [taggedSchema "End" [], taggedSchema "More"[("cursor", JObject [("type", JString "string")])]])]

-- ---------------------------------------------------------------------------------------------------------------
-- Cross-module ESM imports for endpoint program references

||| How module `from` reaches module `to`'s generated JavaScript file: the same module (no import needed), a POSIX
||| relative ESM specifier (`./...` or `../...`), or unreachable when `from` climbs past the project root further than
||| `to` does (so descending back into the project root would require ancestor directory names `ProjectPath` does not
||| carry).
public export
data RelativeModule : Type where
  SameModule      : RelativeModule
  RelativeSpec    : (specifier : String) -> RelativeModule
  UnreachablePath : RelativeModule

public export
Eq RelativeModule where
  SameModule == SameModule = True
  RelativeSpec a == RelativeSpec b = a == b
  UnreachablePath == UnreachablePath = True
  _ == _ = False

||| Keep a parent step distinct from a file or directory, including empty segments.
public export
data PathStep = Up | PathPart (List Char)

public export
Eq PathStep where
  Up == Up = True
  PathPart x == PathPart y = x == y
  _ == _ = False

public export
splitLeading : List PathStep -> (Nat, List PathStep)
splitLeading (Up :: rest) = let (n, ps) = splitLeading rest in (S n, ps)
splitLeading ps = (0, ps)

public export
dropCommon : Eq a => List a -> List a -> (List a, List a)
dropCommon (x :: xs) (y :: ys) = if x == y then dropCommon xs ys else (x :: xs, y :: ys)
dropCommon xs ys = (xs, ys)

public export
stepChars : PathStep -> List Char
stepChars Up = ['.', '.']
stepChars (PathPart cs) = cs

public export
joinSlash : List PathStep -> String
joinSlash ps = pack (join ps)
  where
    join : List PathStep -> List Char
    join [] = []
    join [x] = stepChars x
    join (x :: xs) = stepChars x ++ ('/' :: join xs)

public export
splitSlash : ProjectPath -> List1 PathStep
splitSlash s = go [] [] (unpack s.text)
  where
    step : List Char -> PathStep
    step ['.', '.'] = Up
    step cs = PathPart (reverse cs)

    go : List Char -> List PathStep -> List Char -> List1 PathStep
    go cur acc [] = case reverse (step cur :: acc) of
      (x :: xs) => x ::: xs
      []        => PathPart [] ::: []
    go cur acc ('/' :: rest) = go [] (step cur :: acc) rest
    go cur acc (c :: rest) = go (c :: cur) acc rest

||| Change a final .ts extension to .g.js, preserving the rest of the basename.
public export
generatedJsFile : PathStep -> PathStep
generatedJsFile base =
  case reverse (stepChars base) of
    ('s' :: 't' :: '.' :: rest) => PathPart (reverse rest ++ unpack ".g.js")
    _ => PathPart (stepChars base ++ unpack ".g.js")

public export
splitDirFile : List1 a -> (List a, a)
splitDirFile (x ::: xs) = go x xs
  where
    go : a -> List a -> (List a, a)
    go cur []        = ([], cur)
    go cur (y :: ys) = let (ds, f) = go y ys in (cur :: ds, f)

||| Repeat a parent-directory step `n` times (kept `public export` without `%transform` so compile-time `Refl` proofs
||| over `relativeGeneratedJs` reduce cleanly).
public export
repeatUp : Nat -> List PathStep
repeatUp Z = []
repeatUp (S n) = Up :: repeatUp n

||| The POSIX relative ESM specifier from schema module `from`'s generated `.g.js` file to `to`'s `.g.js` file.
public export
relativeGeneratedJs : (from : ProjectPath) -> (to : ProjectPath) -> RelativeModule
relativeGeneratedJs from to =
  if from.text == to.text then SameModule
  else
    let (fromDir, _) = splitDirFile (splitSlash from)
        (toDir, toBase) = splitDirFile (splitSlash to)
        (k1, p1) = splitLeading fromDir
        (k2, p2) = splitLeading toDir
        toFile = generatedJsFile toBase
    in case compare k1 k2 of
      GT => UnreachablePath
      EQ =>
        let (up, down) = dropCommon p1 p2 in
        case up of
          [] => RelativeSpec ("./" ++ joinSlash (down ++ [toFile]))
          _  => RelativeSpec (joinSlash (repeatUp (length up) ++ down ++ [toFile]))
      LT =>
        let upCount = length p1 + minus k2 k1 in
        RelativeSpec (joinSlash (repeatUp upCount ++ p2 ++ [toFile]))

||| Where the programs an endpoint serves live: all in the emitting module itself (single-module emit), or each in the
||| schema module `moduleOf` names (multi-module emit, relative to `current`), avoiding collisions with `taken`.
public export
data ProgramPlacement : Type where
  SameModulePrograms  : ProgramPlacement
  CrossModulePrograms : (current : ProjectPath)
                     -> (moduleOf : DeclPath -> Lookup ProjectPath)
                     -> (taken : List TsName)
                     -> ProgramPlacement

||| Adds local identifiers already claimed in the emitting module to a placement's collision-avoidance set.
public export
withTaken : List TsName -> ProgramPlacement -> ProgramPlacement
withTaken _ SameModulePrograms = SameModulePrograms
withTaken extra (CrossModulePrograms current moduleOf taken) =
  CrossModulePrograms current moduleOf (extra ++ taken)

||| What cross-module import resolution reads from a program referenced by an endpoint: its declaration path, its export
||| identifier in its defining module, and its input wires (whose pattern refinement types need guards in the emitting
||| module's JSON input decoders).
public export
record ProgramRefTarget where
  constructor MkProgramRefTarget
  path : DeclPath
  exported : String
  inputWires : List (PropKey, Wire)

public export
refTargetOf : ProgramSpec ev -> ProgramRefTarget
refTargetOf p = MkProgramRefTarget p.programPath (exportName p) (inputFields (input p))

||| Resolved local identifiers and cross-module declarations for the programs a module's endpoints serve.
public export
record ProgramRefs where
  constructor MkProgramRefs
  localNameOf : DeclPath -> (exported : String) -> TsName
  decls : List TsDecl

||| Identity resolution when every referenced program lives in the emitting module itself (zero cross-module imports).
public export
localProgramRefs : ProgramRefs
localProgramRefs = MkProgramRefs (\_, e => tsIdent e) []

||| Pattern refinement types referenced by cross-module programs' JSON input decoders: each needs its type alias (for
||| `.ts` type guards) and its local guard (`<Domain>$Guard`, called by `R.kit.narrow` in `jsonRead`).
crossPatternDecls : List ProgramRefTarget -> Outcome (List TsDecl)
crossPatternDecls targets =
  case gathered of
    NameShared => Internal (MkIce InEmitHttp (TwoWhereOne TwiceRefinementName WholeInstallation))
    Distinct m => mapOutcome concat (gatherAll declsOf (map snd (mapToList m)))
  where
    gathered : Refinements
    gathered = foldl (\acc, t => fieldRefinements acc t.inputWires) (Distinct emptyMap) targets

    textBase : Wire -> Bool
    textBase (Text _)     = True
    textBase (Domain _ b) = textBase b
    textBase _            = False

    declsOf : (DomainRef, Wire) -> Outcome (List TsDecl)
    declsOf (d, base) = case (pattern d, textBase base) of
      (Pattern src, True)  => Done [ DTypeAlias (tsIdent d.decl.name.userNameText) (TRun TyPattern [TLitString src])
                                   , DLocal (guardName d) (EGuard (domainType d)) ]
      (Pattern _,   False) => Internal (MkIce InEmitHttp (Mistyping (PatternNotText WholeInstallation)))
      (NoPattern,   _)     => Done []

||| A collision-free local binding name for an imported export `imp`, avoiding every name in `used`: `imp` itself when
||| free, else `<imp>$Import`, `<imp>$Import$1`, `<imp>$Import$2`, ... (declared names contain no `$`, and no other
||| derived name uses the `$Import` tag). Bounded by `S (length (mapToList used))` candidates: by pigeonhole over
||| `|used| + 1` distinct names, at least one is absent from `used`.
freshImportName : TotalMap TsName () -> TsName -> TsName
freshImportName used imp =
  if not (memberMap imp used) then imp
  else go (S (length (mapToList used))) 0
  where
    candidate : Nat -> TsName
    candidate Z     = tsIdent (tsNameText imp ++ "$Import")
    candidate (S k) = tsIdent (tsNameText imp ++ "$Import$" ++ show (S k))

    go : Nat -> Nat -> TsName
    go Z     n = candidate n
    go (S f) n =
      let c = candidate n in
      if not (memberMap c used) then c else go f (S n)

record CrossTarget where
  constructor MkCrossTarget
  specifier : String
  imported : TsName
  target : ProgramRefTarget

Eq CrossTarget where
  a == b = a.specifier == b.specifier && a.imported == b.imported && a.target.path == b.target.path

Ord CrossTarget where
  compare a b = case compare a.specifier b.specifier of
    EQ => case compare a.imported b.imported of
      EQ => compare a.target.path b.target.path
      o  => o
    o => o

record ImportAssign where
  constructor MkImportAssign
  used : TotalMap TsName ()
  byOrigin : TotalMap (String, TsName) TsName
  byPath : TotalMap DeclPath TsName
  grouped : TotalMap String (List ImportBinding)

||| Resolves cross-module program references for a module's endpoints: computes the exact relative `.schema.g.js`
||| specifier for each program defined in another module, assigns deterministic collision-free local identifiers, and
||| produces sorted, deduplicated `DImportValues` declarations plus any pattern refinement aliases and guards needed by
||| cross-module JSON input decoders. Emits nothing when all referenced programs live in the emitting module.
export
resolveProgramImports : ProgramPlacement -> List ProgramRefTarget -> Outcome ProgramRefs
resolveProgramImports SameModulePrograms _ = Done localProgramRefs
resolveProgramImports (CrossModulePrograms current moduleOf taken) targets =
  let uniqueTargets = map snd (mapToList (foldl (\m, t => insertWithMap (\_, old => old) t.path t m) emptyMap targets)) in
  andThen (gatherAll classify uniqueTargets) (\classified =>
    let cross = sort (concat classified) in
    case cross of
      [] => Done localProgramRefs
      _  =>
        andThen (crossPatternDecls (map (.target) cross)) (\patDecls =>
          let initialUsed = foldl (\m, n => insertMap n () m) emptyMap (taken ++ boundNames patDecls)
              assigned = foldl assign (MkImportAssign initialUsed emptyMap emptyMap emptyMap) cross
              importDecls = concatMap makeDecl (mapToList assigned.grouped)
              resolve = \dp : DeclPath, exported : String =>
                case lookupMap dp assigned.byPath of
                  Found loc => loc
                  Missing   => tsIdent exported in
          Done (MkProgramRefs resolve (importDecls ++ patDecls))))
  where
    classify : ProgramRefTarget -> Outcome (List CrossTarget)
    classify t = case moduleOf t.path of
      Missing => Internal (MkIce InEmitHttp (Missed (LookupDecl t.path)))
      Found targetMod => case relativeGeneratedJs current targetMod of
        SameModule      => Done []
        UnreachablePath => Internal (MkIce InEmitHttp (Unadmitted (AdmittedName (SubjectDecl t.path))))
        RelativeSpec s  => mapOutcome (\imp => [MkCrossTarget s imp t]) (exportedName t.exported)

    assign : ImportAssign -> CrossTarget -> ImportAssign
    assign st ct =
      let origin = (ct.specifier, ct.imported) in
      case lookupMap origin st.byOrigin of
        Found loc => { byPath $= insertMap ct.target.path loc } st
        Missing =>
          let loc = freshImportName st.used ct.imported
              b = MkImportBinding ct.imported loc in
          MkImportAssign
            (insertMap loc () st.used)
            (insertMap origin loc st.byOrigin)
            (insertMap ct.target.path loc st.byPath)
            (insertWithMap (\_, old => b :: old) ct.specifier [b] st.grouped)

    makeDecl : (String, List ImportBinding) -> List TsDecl
    makeDecl (spec, bs) = case nub (sort bs) of
      [] => []
      (x :: xs) => [DImportValues spec (x ::: xs)]

||| A route's `authorize`: the edge's typed helper for its case over the program, its role and its JSON codecs. The
||| case is the route's (`routable`), so a load or a watch has no clause.
authorizeOf : ProgramRefs -> LoginSpec -> UserName -> (p : (ProgramSpec ev)) -> (0 _ : RouteCase (shape p)) -> TsExpr
authorizeOf refs l role p routable = go (shape p) routable
  where
    prog : TsExpr
    prog = EName (refs.localNameOf p.programPath (exportName p))

    roleExpr : TsExpr
    roleExpr = EProp (EProp (EName (tsIdent (loginExport l))) "roles") (propKey role.userNameText)

    rowOut : TsExpr
    rowOut = jsonRecordEncoder (output p)

    ||| A read's row as JSON, its children nested.
    readOut : List (ChildSpec ev k) -> TsExpr
    readOut kids = nestedJsonEncoder (output p) kids

    ||| A write answering expected conflicts: `{ tag: "committed", row }` or `{ tag: "<arm>" }`, dispatched via `R.json.sumOf`.
    expectedOut : List IdentName -> TsExpr
    expectedOut arms =
      EArrow [param POut]
        (ERun JsonSumOf
           [ local POut
           , EObject
               ( ("committed", EArrow [paramFor (output p) PArm]
                   (ERun JsonObject [EArray [ EArray [EString "tag", EString "committed"]
                                            , EArray [EString "row", ERun JsonObject [EArray (jsonFields (output p) (EProp (local PArm) "row"))]] ]]))
               :: map (\arm => (propKey (identNameText arm),
                                EArrow [unread PArm]
                                  (ERun JsonObject [EArray [EArray [EString "tag", EString (identNameText arm)]]])))
                      arms ) ])

    ||| An armed write's output encoder: each committed arm (`{ tag, ...fields, row }`) and each expected non-committed arm
    ||| (`{ tag }`), dispatched exhaustively via `R.json.sumOf`.
    armedOut : List1 CommittedArmSpec -> List IdentName -> TsExpr
    armedOut cs arms =
      let committedEntry : CommittedArmSpec -> (PropKey, TsExpr)
          committedEntry c =
            ( propKey (identNameText c.arm)
            , EArrow [paramFor (c.output ++ output p) PArm]
                (ERun JsonObject [EArray (
                  EArray [EString "tag", EString (identNameText c.arm)]
                  :: jsonFields c.output (local PArm)
                  ++ [EArray [EString "row", ERun JsonObject [EArray (jsonFields (output p) (EProp (local PArm) "row"))]]]
                )]) )
          expectedEntry : IdentName -> (PropKey, TsExpr)
          expectedEntry arm =
            ( propKey (identNameText arm)
            , EArrow [unread PArm]
                (ERun JsonObject [EArray [EArray [EString "tag", EString (identNameText arm)]]]) ) in
      EArrow [param POut]
        (ERun JsonSumOf [local POut, EObject (map committedEntry (forget cs) ++ map expectedEntry arms)])

    go : (c : CaseSpec ev k) -> (0 _ : RouteCase c) -> TsExpr
    go (ReadCase One _ kids _) RouteRead =
      ERun AuthorizeRead [prog, roleExpr, jsonRecordDecoder (maxInputBytes p) (inputFields (input p)), readOut kids]
    go (ReadCase Many _ kids _) RouteRead =
      ERun AuthorizeRead
        [ prog, roleExpr, jsonRecordDecoder (maxInputBytes p) (inputFields (input p))
        , EArrow [param POut] (ERun JsonList [EMap (local POut) (readOut kids)]) ]
    go (ReadCase AtLeastOne _ kids _) RouteRead =
      ERun AuthorizeRead
        [ prog, roleExpr, jsonRecordDecoder (maxInputBytes p) (inputFields (input p))
        , EArrow [param POut] (ERun JsonList [EMap (local POut) (readOut kids)]) ]
    go (RoleReadCase One _) RouteRoleRead =
      ERun AuthorizeRead [prog, roleExpr, jsonRecordDecoder (maxInputBytes p) (inputFields (input p)), rowOut]
    go (RoleReadCase Many _) RouteRoleRead =
      ERun AuthorizeRead
        [ prog, roleExpr, jsonRecordDecoder (maxInputBytes p) (inputFields (input p))
        , EArrow [param POut] (ERun JsonList [EMap (local POut) rowOut]) ]
    go (RoleReadCase AtLeastOne _) RouteRoleRead =
      ERun AuthorizeRead
        [ prog, roleExpr, jsonRecordDecoder (maxInputBytes p) (inputFields (input p))
        , EArrow [param POut] (ERun JsonList [EMap (local POut) rowOut]) ]
    go (PageCase f kids _) RoutePage =
      ERun AuthorizePage
        [prog, roleExpr, pageRequestDecoder f (maxInputBytes p) (inputFields (input p)), ERun JsonPage [readOut kids]]
    go (WriteCase _ _ _ [] PlainCommit _) RouteWrite =
      ERun AuthorizeWrite [prog, roleExpr, jsonRecordDecoder (maxInputBytes p) (inputFields (input p)), rowOut]
    go (WriteCase _ _ _ arms@(_ :: _) PlainCommit _) RouteWrite =
      ERun AuthorizeWrite [prog, roleExpr, jsonRecordDecoder (maxInputBytes p) (inputFields (input p)), expectedOut (uniqueArms arms)]
    go (WriteCase _ _ _ arms (ArmedCommit cs) _) RouteWrite =
      ERun AuthorizeWrite [prog, roleExpr, jsonRecordDecoder (maxInputBytes p) (inputFields (input p)), armedOut cs (uniqueArms arms)]
    go (SnapshotCase bs _) RouteSnapshot =
      ERun AuthorizeSnapshot [prog, roleExpr, jsonRecordDecoder (maxInputBytes p) (inputFields (input p)), snapshotJsonEncoder (map bodyShape bs)]
    go (RoleSnapshotCase sh _) RouteRoleSnapshot =
      ERun AuthorizeSnapshot [prog, roleExpr, jsonRecordDecoder (maxInputBytes p) (inputFields (input p)), snapshotJsonEncoder sh]

||| The most bytes a route's JSON body may hold: its input within the encoder's budget at its worst-case JSON, a
||| page's request envelope around it (Codecs' `maxBodyBytes`), so the edge's 413 never refuses a body the encoder
||| admits.
export
bodyBytesOf : (ProgramSpec ev) -> Bits64
bodyBytesOf p = case shape p of
  PageCase f _ _ => maxBodyBytes (maxInputBytes p) (inputFields (input p)) (pageEnvelopeBytes (cursorOf f))
  _ => maxBodyBytes (maxInputBytes p) (inputFields (input p)) 0
  where
    cursorOf : PageSpec ev k -> List (PropKey, ScalarWire)
    cursorOf (KeysetSpec _ _ k) = forget k
    cursorOf (BidirectionalSpec _ _ _ _ k) = forget k
    -- a positioned page's cursor is its next position, one natural
    cursorOf (PositionedSpec _) = [("position", ScalarOf WNatural)]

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
-- Lower.Endpoints refuses vector and range URL/header bindings before any route reaches Emit.Http.
segmentJson (VectorOf _ _ _) = EString "string"
segmentJson (DomainOf _ w) = segmentJson w

||| A route's segments as the edge matches them: each a literal, or a member the path binds, with how its text reads.
segmentsValue : LoginSpec -> EndpointRoutes lg -> Route -> TsExpr
segmentsValue l e r = case r.at of
  Declared _ (MkNonEmpty s ss) _ _ _ _ => EArray (map segment (s :: ss))
  where
    segment : RouteSegment (length (input r.program)) -> TsExpr
    segment (SegLiteral t) = EObject [("kind", EString "literal"), ("text", EString t.text)]
    segment (SegMember i w) =
      EObject [("kind", EString "member"), ("name", EString (keyText (memberName (index' (input r.program) i)))), ("json", segmentJson w)]

||| A route's URL query parameters as the edge decodes them.
queryValue : Route -> TsExpr
queryValue r = EArray (map entry (routeQuery r))
  where
    presenceExpr : QueryPresenceDesc -> TsExpr
    presenceExpr QueryRequired = EObject [("kind", EString "required")]
    presenceExpr (QueryDefaulted v) = EObject [("kind", EString "defaulted"), ("value", EString v.raw)]
    entry : RouteQueryParam (length (input r.program)) -> TsExpr
    entry q =
      EObject [ ("name", EString q.queryName.text)
              , ("param", EString (keyText (memberName (index' (input r.program) q.memberIdx))))
              , ("json", segmentJson q.wire)
              , ("presence", presenceExpr q.presence) ]

bodyModeExpr : RouteBodyMode -> TsExpr
bodyModeExpr BodyNone = EString "none"
bodyModeExpr BodyEmptyOrJson = EString "emptyOrJson"
bodyModeExpr BodyJson = EString "json"

cacheValue : Route -> TsExpr
cacheValue r = case routeCache r of
  EmitNoStore => EObject [("kind", EString "noStore")]
  EmitNoCache => EObject [("kind", EString "noCache")]
  EmitPrivateMaxAge s => EObject [("kind", EString "privateMaxAge"), ("seconds", EInteger s.value)]
  EmitImmutable => EObject [("kind", EString "immutable")]
  EmitValidator i tgt sf mf =>
    let tgtExpr = case tgt of
          ValidatorRow => EObject [("kind", EString "row")]
          ValidatorBody bn => EObject [("kind", EString "body"), ("body", EString bn.text)] in
    EObject [ ("kind", EString "validator")
            , ("ifNoneMatchParam", EString (keyText (memberName (index' (input r.program) i))))
            , ("target", tgtExpr)
            , ("stampField", EString sf.text)
            , ("matchedField", EString mf.text) ]

ifMatchValue : Route -> TsExpr
ifMatchValue r = case routeIfMatch r of
  EmitIfMatchNone => EObject [("kind", EString "none")]
  EmitIfMatchParam j w =>
    EObject [ ("kind", EString "param")
            , ("name", EString (keyText (memberName (index' (input r.program) j))))
            , ("json", segmentJson w) ]

||| A call of a program as `role` (`ToolCall<S>`): its role, whether its role reads attested memberships, its program,
||| its JSON Schemas, its body's budget and its authorization, what an HTTP route and an MCP tool hold alike.
callMembers : ProgramRefs -> LoginSpec -> (role : UserName) -> (p : ProgramSpec ev) -> (0 ok : RouteCase (shape p)) -> List (PropKey, TsExpr)
callMembers refs l role p ok =
  [ ("role", EString role.userNameText), ("readsAttestation", EBool (loginRoleAttested l role))
  , ("program", EName (refs.localNameOf p.programPath (exportName p)))
  , ("inputSchema", jsonValue (inputSchemaOf p)), ("outputSchema", jsonValue (outputSchemaOf p))
  , ("maxBodyBytes", EInteger (cast (bodyBytesOf p))), ("authorize", authorizeOf refs l role p ok) ]

||| One route as the edge reads it (`HttpEndpoint<S>`): its method, path, segments, query parameters, success status,
||| body mode, cache policy and `If-Match` binding, then its call.
routeValue : ProgramRefs -> LoginSpec -> EndpointRoutes lg -> Route -> TsExpr
routeValue refs l e r =
  EObject ([ ("method", EString (wireWord methodWords (routeMethod r))), ("path", EString (routePath l r))
           , ("segments", segmentsValue l e r), ("query", queryValue r)
           , ("status", EInteger (natToInteger (statusCode (routeStatus r)))), ("body", bodyModeExpr (routeBodyMode r))
           , ("cache", cacheValue r), ("ifMatch", ifMatchValue r) ]
           ++ callMembers refs l (roleOf e) (program r) (routable r))

||| An MCP tool's call as the edge reads it (`ToolCall<S>`), run as `role`, using resolved program identifiers.
export
toolCallValueWith : ProgramRefs -> LoginSpec -> (role : UserName) -> ToolCall -> TsExpr
toolCallValueWith refs l role c = EObject (callMembers refs l role (program c) (callable c))

||| An MCP tool's call as the edge reads it (`ToolCall<S>`), run as `role` (same-module program identifiers).
export
toolCallValue : LoginSpec -> (role : UserName) -> ToolCall -> TsExpr
toolCallValue = toolCallValueWith localProgramRefs

-- ---------------------------------------------------------------------------------------------------------------
-- The endpoints export

||| The name of a login's endpoints export: `<login>Endpoints` (`web` -> `webEndpoints`), one per login, so a module
||| serving two logins exports two.
export
endpointsName : LoginSpec -> TsName
endpointsName l = tsIdent (pack (lowerFirst (unpack (loginExport l))) ++ "Endpoints")
  where
    lowerFirst : List Char -> List Char
    lowerFirst [] = []
    lowerFirst (c :: cs) = toLower c :: cs

||| A login's routes checked: each endpoint is the login's, each route's program names the endpoint's role among its
||| roles, and each path is printed once (the first endpoint's; one program run as one role by an HTTP and an MCP
||| endpoint is one route). Anything else is an ICE naming the endpoint.
export
checkedRoutes : (l : LoginSpec) -> List (EndpointRoutes l.login.declared) -> Outcome (List (EndpointRoutes l.login.declared, Route))
checkedRoutes l es = go emptyMap (concatMap (\e => map (\r => (e, r)) (routes e)) es)
  where
    go : TotalMap String () -> List (EndpointRoutes l.login.declared, Route) -> Outcome (List (EndpointRoutes l.login.declared, Route))
    go _ [] = Done []
    go seen ((e, r) :: rest) =
      let path = wireWord methodWords (routeMethod r) ++ " " ++ routePath l r in
      if not (elem (roleOf e) (roleNames (program r)))
          then Internal (MkIce InEmitHttp (Rejected ProgramRole (SubjectDecl (endpointOf e))))
          else case lookupMap path seen of
            Found () => go seen rest
            Missing  => mapOutcome ((e, r) ::) (go (insertMap path () seen) rest)

||| One login's `<login>Endpoints` value declaration, from its already-checked HTTP routes and MCP endpoint values
||| (each paired with whether its role reads attested memberships).
||| When `hasWakes` is True (at least one served HTTP endpoint, MCP tool, or MCP SQL tool audit wakes a den flow), the
||| export is typed `E.Endpoints<L, E.WakingQuery<L>, Attested>` so `gEdge.mount` statically requires a `DenQueue`.
export
endpointsConst : ProgramRefs -> (l : LoginSpec) -> (hasWakes : Bool) -> List (EndpointRoutes l.login.declared, Route) -> (mcpValues : List (Bool, TsExpr)) -> TsDecl
endpointsConst refs l hasWakes rs mcpValues =
  let attested = any (\(e, _) => loginRoleAttested l (roleOf e)) rs || any fst mcpValues
      queryTy = if hasWakes
                  then TRun TyWakingQuery [TLitString (loginName l)]
                  else TRun TyQuery [TLitString (loginName l)] in
  DConst (endpointsName l)
    (TRun TyEndpoints [TLitString (loginName l), queryTy, TLitBool attested])
    (frozen (EObject [ ("login", EName (tsIdent (loginExport l)))
                     , ("readsAttestation", EBool attested)
                     , ("http", EArray (map (\(e, r) => routeValue refs l e r) rs))
                     , ("mcp", EArray (map snd mcpValues)) ]))

||| A login's endpoints export with resolved program references: `{ login, readsAttestation, http, mcp }`, typed
||| `E.Endpoints<"<login>", E.Query<"<login>">, true | false>` (or `E.WakingQuery<"<login>">` when any served write
||| wakes a den flow), the edge import and any cross-module imports in `refs`, or nothing when the login has neither a
||| route nor an MCP endpoint.
export
endpointsDeclsWith : ProgramRefs -> (wakes : DeclPath -> List Name) -> (l : LoginSpec) -> List (EndpointRoutes l.login.declared) -> (mcpValues : List (Bool, TsExpr)) -> Outcome (List TsDecl)
endpointsDeclsWith refs wakes l es mcpValues =
  mapOutcome
    (\rs => case (rs, mcpValues) of
       ([], []) => []
       _ =>
         let hasWakes = any (\(_, r) => not (isNil (wakes (program r).programPath))) rs in
         DImport Edge :: refs.decls ++ [endpointsConst refs l hasWakes rs mcpValues])
    (checkedRoutes l es)

||| A login's endpoints export (same-module program identifiers): `{ login, readsAttestation, http, mcp }`, typed
||| `E.Endpoints<"<login>", E.Query<"<login>">, true | false>` (or `E.WakingQuery<"<login>">`), and the edge import, or
||| nothing when the login has neither a route nor an MCP endpoint. `http` holds its declared routes alone; `mcpValues`
||| are Emit.Mcp's MCP endpoint values for the same login, each tool holding its own call.
export
endpointsDecls : (wakes : DeclPath -> List Name) -> (l : LoginSpec) -> List (EndpointRoutes l.login.declared) -> (mcpValues : List (Bool, TsExpr)) -> Outcome (List TsDecl)
endpointsDecls = endpointsDeclsWith localProgramRefs

||| Where an OpenAPI parameter stands on the HTTP request.
public export
data OpenApiParamLocation = ParamInPath | ParamInQuery | ParamInHeader

||| One parameter of an OpenAPI operation: its wire name, location, whether it is required, and its JSON Schema.
public export
record OpenApiParam where
  constructor MkOpenApiParam
  paramKey : PropKey
  paramIn : OpenApiParamLocation
  paramRequired : Bool
  paramSchema : Json

||| Every route of a login with its JSON Schemas, parameters, body mode, status, conditional headers and path: what
||| Emit.OpenApi and Emit.Mcp's catalogue print.
public export
record RouteDoc where
  constructor MkRouteDoc
  docPath : String
  docMethod : Method
  docOperation : String
  docWrites : Bool
  docStatus : SuccessStatus
  docBodyMode : RouteBodyMode
  docHasValidator : Bool
  docHasIfMatch : Bool
  docParams : List OpenApiParam
  docBodySchema : Json
  docInput : Json
  docOutput : Json
  docMaxBodyBytes : Bits64
  docExpectedRefusals : List ExpectedArmSpec

||| A login's routes as documented: the checked routes, each once, or checkedRoutes' internal error.
export
routeDocs : (l : LoginSpec) -> List (EndpointRoutes l.login.declared) -> Outcome (List RouteDoc)
routeDocs l es = mapOutcome (map doc) (checkedRoutes l es)
  where
    expectedRefusalsOf : ProgramSpec ev -> List ExpectedArmSpec
    expectedRefusalsOf p = case shape p of
      WriteCase _ _ _ arms _ _ =>
        nubBy (\a, b => a.status == b.status && a.arm == b.arm && sameRefusalOrigin a.origin b.origin)
              (filter (\a => a.status /= ExpectedOk) arms)
      _ => []

    scalarSchema : ScalarWire -> Json
    scalarSchema w = jsonSchema (scalarWire w)

    routeParamsOf : (r : Route) -> List OpenApiParam
    routeParamsOf r = case r.at of
      Declared _ segs qs _ c im =>
        pathParams (neToList segs) ++ map queryParam qs ++ cacheHeader c ++ ifMatchHeader im
      where
        pathParams : List (RouteSegment (length (input (program r)))) -> List OpenApiParam
        pathParams [] = []
        pathParams (SegLiteral _ :: rest) = pathParams rest
        pathParams (SegMember i w :: rest) =
          MkOpenApiParam (memberName (index' (input (program r)) i)) ParamInPath True (scalarSchema w) :: pathParams rest
        parseIntDefault : List Char -> Maybe Integer
        parseIntDefault ['0'] = Just 0
        parseIntDefault ['-', '0'] = Just 0
        parseIntDefault ('-' :: cs@(c :: _)) =
          if '1' <= c && c <= '9' && all (\d => '0' <= d && d <= '9') cs
            then Just (negate (accDigits 0 cs))
            else Nothing
          where
            accDigits : Integer -> List Char -> Integer
            accDigits acc [] = acc
            accDigits acc (d :: ds) = accDigits (acc * 10 + cast (ord d - ord '0')) ds
        parseIntDefault cs@(c :: _) =
          if '1' <= c && c <= '9' && all (\d => '0' <= d && d <= '9') cs
            then Just (accDigits 0 cs)
            else Nothing
          where
            accDigits : Integer -> List Char -> Integer
            accDigits acc [] = acc
            accDigits acc (d :: ds) = accDigits (acc * 10 + cast (ord d - ord '0')) ds
        parseIntDefault [] = Nothing
        defaultJson : ScalarWire -> PgText -> Maybe Json
        defaultJson (ScalarOf WBool) v =
          if v.raw == "true" then Just (JBool True)
          else if v.raw == "false" then Just (JBool False)
          else Nothing
        defaultJson (ScalarOf WInt2) v = map JInt (parseIntDefault (unpack v.raw))
        defaultJson (ScalarOf WInt4) v = map JInt (parseIntDefault (unpack v.raw))
        defaultJson (ScalarOf WInt8) v = map JInt (parseIntDefault (unpack v.raw))
        defaultJson (ScalarOf WNatural) v = map JInt (parseIntDefault (unpack v.raw))
        defaultJson (ScalarOf WFloat4) v = map JInt (parseIntDefault (unpack v.raw))
        defaultJson (ScalarOf WFloat8) v = map JInt (parseIntDefault (unpack v.raw))
        defaultJson (ScalarOf (WNumeric _)) v = map JInt (parseIntDefault (unpack v.raw))
        defaultJson (DomainOf _ inner) v = defaultJson inner v
        defaultJson _ v = Just (JString v.raw)
        queryParam : RouteQueryParam (length (input (program r))) -> OpenApiParam
        queryParam q =
          let base = scalarSchema q.wire in
          case q.presence of
            QueryRequired => MkOpenApiParam (propKey q.queryName.text) ParamInQuery True base
            QueryDefaulted v =>
              let withDefault = case (base, defaultJson q.wire v) of
                    (JObject ms, Just dj) => JObject (ms ++ [("default", dj)])
                    _ => base in
              MkOpenApiParam (propKey q.queryName.text) ParamInQuery False withDefault
        cacheHeader : RouteCache k -> List OpenApiParam
        cacheHeader (EmitValidator _ _ _ _) =
          [MkOpenApiParam (propKey "If-None-Match") ParamInHeader False (JObject [("type", JString "string")])]
        cacheHeader _ = []
        ifMatchHeader : RouteIfMatch k -> List OpenApiParam
        ifMatchHeader (EmitIfMatchParam _ _) =
          [MkOpenApiParam (propKey "If-Match") ParamInHeader True (JObject [("type", JString "string")])]
        ifMatchHeader EmitIfMatchNone = []

    hasValidator : Route -> Bool
    hasValidator r = case routeCache r of
      EmitValidator _ _ _ _ => True
      _ => False

    hasIfMatch : Route -> Bool
    hasIfMatch r = case routeIfMatch r of
      EmitIfMatchParam _ _ => True
      EmitIfMatchNone => False

    bodyFieldsOf : (ms : List InputMember) -> List (Fin (length ms)) -> List (PropKey, Wire)
    bodyFieldsOf ms bound = go ms bound
      where
        go : (xs : List InputMember) -> List (Fin (length xs)) -> List (PropKey, Wire)
        go [] _ = []
        go (m :: rest) bs =
          let restBound = mapMaybe (\i => case i of { Data.Fin.FZ => Nothing; Data.Fin.FS j => Just j }) bs in
          if elem Data.Fin.FZ bs then go rest restBound
          else (memberName m, memberWire m) :: go rest restBound

    bodySchemaOf : Route -> Json
    bodySchemaOf r = case shape (program r) of
      PageCase f _ _ => pageEnvelopeSchema f (bodyFieldsOf (input (program r)) (routeBoundMembers r))
      _ => objectSchema (bodyFieldsOf (input (program r)) (routeBoundMembers r))

    doc : (EndpointRoutes l.login.declared, Route) -> RouteDoc
    doc (e, r) = let p = program r in
      MkRouteDoc (routePath l r) (routeMethod r) ((roleOf e).userNameText ++ "." ++ programName p) (caseWrites (shape p))
                 (routeStatus r) (routeBodyMode r) (hasValidator r) (hasIfMatch r) (routeParamsOf r) (bodySchemaOf r)
                 (inputSchemaOf p) (outputSchemaOf p) (bodyBytesOf p) (expectedRefusalsOf p)
