||| The MCP endpoints of a generated module and their catalogue: per MCP endpoint declaration its value in the login's
||| endpoints export (packages/edge/src/generated.ts: name, description, what its MCP Apps views may call, the most
||| bytes one JSON-RPC request may hold, its tools and resources), and the login's catalogue document
||| (`mcp/<root>/<login>.json`), every tool with its JSON Schemas.
|||
||| A tool is an HTTP route of the same login (Emit.Http), so it is gated exactly as the route is, by the route's proof.
||| What the endpoint's apps may call is C-ACCESS's decision (`McpApps`): `apps: reads` is printed only with the erased
||| proof that every app-callable tool reads; a confirmation (MCP elicitation, 2026-07-28 only) is representable only
||| on a tool whose program writes.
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
-- What an MCP endpoint holds (packages/edge/src/generated.ts McpEndpoint, McpTool, McpResource)

||| Who may call a tool: the model, apps (views), or both; never neither (edge `McpVisibility`).
public export
data Visibility : Type where
  ModelOnly   : Visibility
  AppOnly     : Visibility
  ModelAndApp : Visibility

||| How a tool meets MCP Apps: content alone (callable by the model and by apps); rendered in one of its MCP endpoint's
||| app resources, by name; or no view of its own, callable as its visibility says (edge `McpToolUi`).
public export
data ToolUi : Type where
  NoUi     : ToolUi
  AppUi    : (resource : String) -> Visibility -> ToolUi
  Viewless : Visibility -> ToolUi

||| One option of a choice field: the value it answers and its title.
public export
record ConfirmOption where
  constructor MkConfirmOption
  optionValue : String
  optionTitle : String

||| A field a confirmation form asks, every one required (edge `McpConfirmField`).
public export
data ConfirmField : Type where
  YesNoField  : (fieldName, title, fieldDescription : String) -> ConfirmField
  TextField   : (fieldName, title, fieldDescription : String) -> ConfirmField
  ChoiceField : (fieldName, title, fieldDescription : String) -> List1 ConfirmOption -> ConfirmField

||| A tool's confirmation before it runs: none, or a form elicitation, only on a route whose program writes (the index
||| is the route's case).
public export
data Confirm : CaseSpec k -> Type where
  NoConfirm : Confirm c
  Elicit    : (message : String) -> (fields : List ConfirmField) -> Confirm (WriteCase rs)

||| A tool: its name, the route it calls (as the MCP endpoint's principal), how it meets MCP Apps, its confirmation.
public export
record Tool where
  constructor MkTool
  toolName : String
  route : Route
  ui : ToolUi
  confirm : Confirm (shape (program route))

||| One source of a CSP list: an origin as the schema wrote it, or a setting the mount binds at deploy.
public export
data CspSource : Type where
  OriginSource  : (origin : String) -> CspSource
  SettingSource : (setting : String) -> CspSource

||| An app's content security policy's four lists (MCP Apps `_meta.ui.csp`).
public export
record Csp where
  constructor MkCsp
  connectDomains : List CspSource
  resourceDomains : List CspSource
  frameDomains : List CspSource
  baseUriDomains : List CspSource

||| The device permissions an app asks, each asked or not.
public export
record Permissions where
  constructor MkPermissions
  camera : Bool
  microphone : Bool
  geolocation : Bool
  clipboardWrite : Bool

public export
data Border = Visible | NoBorder | HostBorder

||| A resource of an MCP endpoint, by name: plain text, or an MCP Apps view (edge `McpResource`).
public export
data Resource : Type where
  TextResource : (resourceName, resourceDescription, text : String) -> Resource
  AppResource  : (resourceName, resourceDescription, html : String) -> Csp -> Permissions -> Border -> Resource

resourceNameOf : Resource -> String
resourceNameOf (TextResource n _ _) = n
resourceNameOf (AppResource n _ _ _ _ _) = n

isApp : Resource -> Bool
isApp (AppResource _ _ _ _ _ _) = True
isApp (TextResource _ _ _) = False

||| An MCP endpoint declaration with its tools, its resources, its proof (indexed by exactly its tools' programs, as an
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
  resources : List Resource
  0 refs : List ProgramRef
  0 sameRefs : map Http.refOf (map Tool.route tools) = refs
  0 proved : EndpointProof endpoint principal refs
  apps : McpApps endpoint

-- ---------------------------------------------------------------------------------------------------------------
-- Values for the endpoints export

appsText : McpApps e -> String
appsText (AppsReadsOnly _) = "reads"
appsText AppsReadsAndWrites = "readsAndWrites"

||| MCP Apps' `visibility` members, never empty.
visibilityValue : Visibility -> TsExpr
visibilityValue ModelOnly   = EArray [EString "model"]
visibilityValue AppOnly     = EArray [EString "app"]
visibilityValue ModelAndApp = EArray [EString "model", EString "app"]

||| Whether a tool is app-callable: what `apps: reads` restricts to reads.
appCallable : ToolUi -> Bool
appCallable NoUi = True
appCallable (AppUi _ ModelOnly) = False
appCallable (AppUi _ _) = True
appCallable (Viewless ModelOnly) = False
appCallable (Viewless _) = True

||| The role an MCP endpoint's tools run as: its principal's name.
mcpRole : McpEndpoint -> String
mcpRole m = name (declName (principal m))

uiValue : ToolUi -> TsExpr
uiValue NoUi = EObject [("kind", EString "none")]
uiValue (AppUi r vis) = EObject [("kind", EString "app"), ("resource", EString r), ("visibility", visibilityValue vis)]
uiValue (Viewless vis) = EObject [("kind", EString "viewless"), ("visibility", visibilityValue vis)]

fieldValue : ConfirmField -> TsExpr
fieldValue (YesNoField n t d) =
  EObject [("kind", EString "boolean"), ("name", EString n), ("title", EString t), ("description", EString d)]
fieldValue (TextField n t d) =
  EObject [("kind", EString "text"), ("name", EString n), ("title", EString t), ("description", EString d)]
fieldValue (ChoiceField n t d opts) =
  EObject [ ("kind", EString "choice"), ("name", EString n), ("title", EString t), ("description", EString d)
          , ("options", EArray (map (\o => EObject [("value", EString (optionValue o)), ("title", EString (optionTitle o))]) (forget opts))) ]

fieldNameOf : ConfirmField -> String
fieldNameOf (YesNoField n _ _) = n
fieldNameOf (TextField n _ _) = n
fieldNameOf (ChoiceField n _ _ _) = n

||| A confirmation without its index: what a check reads.
data ConfirmView = Unconfirmed | Elicits String (List ConfirmField)

confirmView : Confirm c -> ConfirmView
confirmView NoConfirm = Unconfirmed
confirmView (Elicit msg fs) = Elicits msg fs

confirmValue : Confirm c -> TsExpr
confirmValue NoConfirm = EObject [("kind", EString "none")]
confirmValue (Elicit msg fs) =
  EObject [("kind", EString "elicit"), ("message", EString msg), ("fields", EArray (map fieldValue fs))]

toolValue : LoginSpec -> McpEndpoint -> Tool -> TsExpr
toolValue l m t =
  EObject [ ("name", EString (toolName t)), ("endpoint", EString (routePath l (mcpRole m) (program (route t))))
          , ("ui", uiValue (ui t)), ("confirm", confirmValue (confirm t)) ]

sourceValue : CspSource -> TsExpr
sourceValue (OriginSource o)  = EObject [("kind", EString "origin"), ("origin", EString o)]
sourceValue (SettingSource n) = EObject [("kind", EString "setting"), ("name", EString n)]

borderText : Border -> String
borderText Visible    = "visible"
borderText NoBorder   = "none"
borderText HostBorder = "host"

resourceValue : Resource -> TsExpr
resourceValue (TextResource n d t) =
  EObject [("kind", EString "text"), ("name", EString n), ("description", EString d), ("text", EString t)]
resourceValue (AppResource n d h c p b) =
  EObject [ ("kind", EString "app"), ("name", EString n), ("description", EString d), ("html", EString h)
          , ("csp", EObject [ ("connectDomains", EArray (map sourceValue (connectDomains c)))
                            , ("resourceDomains", EArray (map sourceValue (resourceDomains c)))
                            , ("frameDomains", EArray (map sourceValue (frameDomains c)))
                            , ("baseUriDomains", EArray (map sourceValue (baseUriDomains c))) ])
          , ("permissions", EObject [ ("camera", EBool (camera p)), ("microphone", EBool (microphone p))
                                    , ("geolocation", EBool (geolocation p)), ("clipboardWrite", EBool (clipboardWrite p)) ])
          , ("border", EString (borderText b)) ]

||| The most bytes one JSON-RPC request to the endpoint may hold: its largest tool body bound and the envelope around it
||| (`envelopeBytes`, the JSON-RPC wrapper's bound, which the edge enforces) with the longest tool name (tool names
||| are ASCII identifiers, Check.Schema's, so a character is a byte and needs no escape).
export
maxRequestBytes : (envelopeBytes : Bits64) -> McpEndpoint -> Bits64
maxRequestBytes envelopeBytes m =
  envelopeBytes + foldl max 0 (map (\t => cast (length (toolName t)) + bodyBytesOf (program (route t))) (tools m))

||| An MCP endpoint checked against what its value states: under `apps: reads` no app-callable tool writes (C-ACCESS's
||| decision, held again as the printed value's own invariant), each confirmation names a message and fields its
||| tool's input holds, each app tool names one of the endpoint's app resources, and tool and resource names are
||| distinct. Anything else is an ICE naming the endpoint.
checkMcp : McpEndpoint -> Outcome McpEndpoint
checkMcp m =
  if appsReadOnly (apps m) && any (\t => appCallable (ui t) && caseWrites (shape (program (route t)))) (tools m)
    then ice (Rejected AppToolWritesUnderReads endpointSubject)
    else if not (all confirmOk (tools m)) then ice (Rejected ConfirmationField endpointSubject)
    else if not (all resourceOk (tools m)) then ice (Rejected AppResourceMissing endpointSubject)
    else if length (nub (map toolName (tools m))) /= length (tools m) then ice (TwoWhereOne TwiceTool endpointSubject)
    else if length (nub (map resourceNameOf (resources m))) /= length (resources m) then ice (TwoWhereOne TwiceResource endpointSubject)
    else Done m
  where
    endpointSubject : Subject
    endpointSubject = SubjectDecl (endpoint m)

    ice : Fault -> Outcome McpEndpoint
    ice f = Internal (MkIce InEmitMcp f)

    appsReadOnly : McpApps e -> Bool
    appsReadOnly (AppsReadsOnly _) = True
    appsReadOnly AppsReadsAndWrites = False

    confirmOk : Tool -> Bool
    confirmOk t = case confirmView (confirm t) of
      Unconfirmed => True
      Elicits msg fs => msg /= "" && all (\f => elem (fieldNameOf f) (map memberName (input (program (route t))))) fs

    resourceOk : Tool -> Bool
    resourceOk t = case ui t of
      AppUi r _ => any (\x => isApp x && resourceNameOf x == r) (resources m)
      _ => True

||| An MCP endpoint's value in the login's endpoints export (Emit.Http's `endpointsDecls` takes the list).
mcpValue : (envelopeBytes : Bits64) -> LoginSpec -> McpEndpoint -> TsExpr
mcpValue envelopeBytes l m =
  EObject [ ("name", EString (mcpName m)), ("description", EString (description m))
          , ("appAccess", EString (appsText (apps m))), ("maxRequestBytes", EInteger (cast (maxRequestBytes envelopeBytes m)))
          , ("tools", EArray (map (toolValue l m) (tools m))), ("resources", EArray (map resourceValue (resources m))) ]

-- ---------------------------------------------------------------------------------------------------------------
-- The catalogue document

||| One tool as the catalogue states it: its name, its endpoint's description, its input and output schemas (the
||| route's own, a page's request included) and whether it writes.
toolDoc : McpEndpoint -> Tool -> Json
toolDoc m t =
  let p = program (route t) in
  JObject [ ("name", JString (toolName t)), ("description", JString (description m))
          , ("inputSchema", inputSchemaOf p), ("outputSchema", outputSchemaOf p), ("writes", JBool (caseWrites (shape p))) ]

||| A login's MCP catalogue (`mcp/<root>/<login>.json`): each MCP endpoint, what its apps may call, its tools; none
||| when the login has no MCP endpoint. Resource URIs, MIME types and tool annotations are the edge's to derive.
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
              , ("tools", JArray (map (toolDoc m) (tools m))) ]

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
