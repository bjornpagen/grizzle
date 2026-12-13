||| The MCP endpoints of a generated module and their catalogue: per MCP endpoint declaration its value in the login's
||| endpoints export (packages/edge/src/generated.ts: name, description, what its MCP Apps views may call, the most
||| bytes one JSON-RPC request may hold, its tools and views), and the login's catalogue document
||| (`mcp/<root>/<login>.json`), every tool with its JSON Schemas.
|||
||| A tool is an HTTP route of the same login (Emit.Http), so it is gated exactly as the route is, by the route's proof.
||| What the endpoint's apps may call is C-ACCESS's decision (`McpApps`): `apps: reads` is printed only with the erased
||| proof that every app-visible tool reads; a confirmation (MCP elicitation, 2026-07-28 only) is representable only on a
||| tool whose program writes.
module Grizzle.Emit.Mcp

import Data.List
import Data.List1
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Json
import Grizzle.Emit.TsAst
import Grizzle.Emit.Contract
import Grizzle.Emit.Codecs
import Grizzle.Emit.Http
import Grizzle.Access.Program
import Grizzle.Access.Endpoint

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- What an MCP endpoint holds

||| Who may call a tool shown in a view (MCP Apps `_meta.ui.visibility`).
public export
data Visibility : Type where
  ModelAndApp : Visibility
  AppOnly     : Visibility

||| How a tool shows its result: as content alone, or in the `ui://` view it names.
public export
data ToolUi : Type where
  Plain  : ToolUi
  InView : (resourceUri : String) -> Visibility -> ToolUi

||| A tool's confirmation before it runs: none, or an elicitation showing the exact arguments named, only on a
||| route whose program writes (the index is the route's case).
public export
data Confirm : CaseSpec -> Type where
  NoConfirm : Confirm c
  Elicit    : (message : String) -> (fields : List String) -> Confirm (WriteCase ps rs)

||| A tool: its name, the route it calls (as the MCP endpoint's principal), how it shows its result and its
||| confirmation.
public export
record Tool where
  constructor MkTool
  toolName : String
  route : Route
  ui : ToolUi
  confirm : Confirm (shape (program route))

||| An MCP Apps view: its `ui://` resource, its name, its one HTML5 document and its content security policy's origins.
public export
record View where
  constructor MkView
  uri : String
  viewName : String
  html : String
  connectDomains : List String
  resourceDomains : List String

||| An MCP endpoint declaration with its tools, its views, its proof (indexed by exactly its tools' programs, as an
||| HTTP endpoint's is) and C-ACCESS's decision of what its apps may call.
public export
record McpEndpoint where
  constructor MkMcpEndpoint
  endpoint : DeclPath
  principal : DeclPath
  login : String
  mcpName : String
  description : String
  tools : List Tool
  views : List View
  0 refs : List ProgramRef
  0 sameRefs : map Http.refOf (map Tool.route tools) = refs
  0 proved : EndpointProof endpoint principal refs
  apps : McpApps endpoint

-- ---------------------------------------------------------------------------------------------------------------
-- Values for the endpoints export

appsText : McpApps e -> String
appsText (AppsReadsOnly _) = "reads"
appsText AppsReadsAndWrites = "readsAndWrites"

||| MCP Apps' `visibility` members.
visibilityTexts : Visibility -> List String
visibilityTexts ModelAndApp = ["model", "app"]
visibilityTexts AppOnly     = ["app"]

||| The role an MCP endpoint's tools run as: its principal's name.
mcpRole : McpEndpoint -> String
mcpRole m = name (declName (principal m))

uiValue : ToolUi -> TsExpr
uiValue Plain = EObject [("kind", EString "plain")]
uiValue (InView uri vis) =
  EObject [("kind", EString "view"), ("resourceUri", EString uri), ("visibility", EArray (map EString (visibilityTexts vis)))]

||| A confirmation without its index: what a check reads.
data ConfirmView = Unconfirmed | Elicits String (List String)

confirmView : Confirm c -> ConfirmView
confirmView NoConfirm = Unconfirmed
confirmView (Elicit msg fs) = Elicits msg fs

confirmValue : Confirm c -> TsExpr
confirmValue NoConfirm = EObject [("kind", EString "none")]
confirmValue (Elicit msg fs) =
  EObject [("kind", EString "elicit"), ("message", EString msg), ("fields", EArray (map EString fs))]

toolValue : LoginSpec -> McpEndpoint -> Tool -> TsExpr
toolValue l m t =
  EObject [ ("name", EString (toolName t)), ("endpoint", EString (routePath l (mcpRole m) (program (route t))))
          , ("ui", uiValue (ui t)), ("confirm", confirmValue (confirm t)) ]

viewValue : View -> TsExpr
viewValue v =
  EObject [ ("uri", EString (uri v)), ("name", EString (viewName v)), ("html", EString (html v))
          , ("csp", EObject [ ("connectDomains", EArray (map EString (connectDomains v)))
                            , ("resourceDomains", EArray (map EString (resourceDomains v))) ]) ]

||| The most bytes one JSON-RPC request to the endpoint may hold: its largest tool body bound and the envelope around it
||| (`envelopeBytes`, the JSON-RPC wrapper's bound, which the edge enforces) with the longest tool name (tool names
||| are ASCII identifiers, Check.Schema's, so a character is a byte and needs no escape).
export
maxRequestBytes : (envelopeBytes : Bits64) -> McpEndpoint -> Bits64
maxRequestBytes envelopeBytes m =
  envelopeBytes + foldl max 0 (map (\t => cast (length (toolName t)) + bodyBytesOf (program (route t))) (tools m))

||| An MCP endpoint checked against what its value states: under `apps: reads` no tool writes (C-ACCESS's decision,
||| held again here as the printed value's own invariant), each confirmation names fields of its tool's input and a
||| message, each view a tool shows is one of the endpoint's `ui://` views, and tool names are distinct. Anything
||| else is an ICE naming the endpoint.
checkMcp : McpEndpoint -> Outcome McpEndpoint
checkMcp m =
  if appsReadOnly (apps m) && any (\t => caseWrites (shape (program (route t)))) (tools m)
    then ice "an app-callable tool writes under apps: reads"
    else if not (all confirmOk (tools m)) then ice "a confirmation names no message or a field its input lacks"
    else if not (all viewOk (tools m)) then ice "a tool shows a view that is no ui:// view of the endpoint"
    else if length (nub (map toolName (tools m))) /= length (tools m) then ice "two tools share a name"
    else Done m
  where
    ice : String -> Outcome McpEndpoint
    ice why = Internal (MkIce ("Emit.Mcp: MCP endpoint " ++ mcpName m ++ ": " ++ why))

    appsReadOnly : McpApps e -> Bool
    appsReadOnly (AppsReadsOnly _) = True
    appsReadOnly AppsReadsAndWrites = False

    confirmOk : Tool -> Bool
    confirmOk t = case confirmView (confirm t) of
      Unconfirmed => True
      Elicits msg fs => msg /= "" && all (\f => elem f (map fst (input (program (route t))))) fs

    viewOk : Tool -> Bool
    viewOk t = case ui t of
      Plain => True
      InView u _ => isPrefixOf (unpack "ui://") (unpack u) && elem u (map uri (views m))

||| An MCP endpoint's value in the login's endpoints export (Emit.Http's `endpointsDecls` takes the list).
mcpValue : (envelopeBytes : Bits64) -> LoginSpec -> McpEndpoint -> TsExpr
mcpValue envelopeBytes l m =
  EObject [ ("name", EString (mcpName m)), ("description", EString (description m))
          , ("appAccess", EString (appsText (apps m))), ("maxRequestBytes", EInteger (cast (maxRequestBytes envelopeBytes m)))
          , ("tools", EArray (map (toolValue l m) (tools m))), ("views", EArray (map viewValue (views m))) ]

-- ---------------------------------------------------------------------------------------------------------------
-- The catalogue document

||| One tool as MCP's `tools/list` describes it: its name, its endpoint's description, its input and output schemas
||| (the route's own, a page's request included), its annotations (`readOnlyHint` and, for a writing tool, the
||| conservative `destructiveHint`) and its view (`_meta.ui`).
toolDoc : McpEndpoint -> Tool -> Json
toolDoc m t =
  let p = program (route t)
      writes = caseWrites (shape p)
  in JObject ([ ("name", JString (toolName t)), ("description", JString (description m))
              , ("inputSchema", inputSchemaOf p), ("outputSchema", outputSchemaOf p)
              , ("annotations", JObject [("readOnlyHint", JBool (not writes)), ("destructiveHint", JBool writes)]) ]
              ++ uiMeta (ui t))
  where
    uiMeta : ToolUi -> List (String, Json)
    uiMeta Plain = []
    uiMeta (InView uri vis) =
      [("_meta", JObject [("ui", JObject [("resourceUri", JString uri), ("visibility", JArray (map JString (visibilityTexts vis)))])])]

viewDoc : View -> Json
viewDoc v =
  JObject [ ("uri", JString (uri v)), ("name", JString (viewName v)), ("mimeType", JString "text/html;profile=mcp-app")
          , ("_meta", JObject [("ui", JObject [("csp", JObject
              [ ("connectDomains", JArray (map JString (connectDomains v)))
              , ("resourceDomains", JArray (map JString (resourceDomains v))) ])])]) ]

||| A login's MCP catalogue (`mcp/<root>/<login>.json`): each MCP endpoint, what its apps may call, its tools and its
||| views; none when the login has no MCP endpoint.
export
mcpCatalogue : LoginSpec -> List McpEndpoint -> Outcome (List Json)
mcpCatalogue _ [] = Done []
mcpCatalogue l ms =
  mapOutcome (\checked => [JObject [("login", JString (loginName l)), ("endpoints", JArray (map endpointDoc checked))]])
    (gatherAll checkMcp ms)
  where
    endpointDoc : McpEndpoint -> Json
    endpointDoc m =
      JObject [ ("name", JString (mcpName m)), ("description", JString (description m))
              , ("path", JString ("/mcp/" ++ mcpName m)), ("appAccess", JString (appsText (apps m)))
              , ("tools", JArray (map (toolDoc m) (tools m))), ("resources", JArray (map viewDoc (views m))) ]

-- ---------------------------------------------------------------------------------------------------------------
-- The login's endpoints export

||| The routes an MCP endpoint's tools call, as an HTTP endpoint holding them under the same proof (the edge resolves a
||| tool's `endpoint` among the export's routes).
export
toolRoutes : McpEndpoint -> EndpointRoutes
toolRoutes m =
  MkEndpointRoutes (endpoint m) (principal m) (login m) (description m) (map route (tools m)) (refs m) (sameRefs m) (proved m)

||| A login's endpoints export: its HTTP endpoints' routes and its MCP endpoints' tool routes (each path once, Emit.Http)
||| and its MCP endpoints, each checked; nothing when the login has no endpoint.
export
endpointsOf : (envelopeBytes : Bits64) -> LoginSpec -> List EndpointRoutes -> List McpEndpoint -> Outcome (List TsDecl)
endpointsOf envelopeBytes l es ms =
  andThen (gatherAll checkMcp ms) (\checked =>
    endpointsDecls l (es ++ map toolRoutes checked) (map (mcpValue envelopeBytes l) checked))
