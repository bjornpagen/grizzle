||| The MCP endpoints of a generated module and their catalogue: per MCP endpoint declaration its value in the login's
||| endpoints export (packages/edge/src/generated.ts: name, description, what its MCP Apps views may call, the most
||| bytes one JSON-RPC request may hold, its tools and resources), and the login's catalogue document
||| (`mcp/<root>/<login>.json`), every tool with its JSON Schemas.
|||
||| A tool holds its own call (Emit.Http ToolCall), run as its MCP endpoint's principal under the endpoint's proof; no tool is
||| an HTTP route, so the door alone reaches it.
||| What the endpoint's apps may call is C-ACCESS's decision (`McpApps`): under `apps: reads` every tool an app may
||| call holds the erased proof that its program reads; a confirmation (MCP elicitation, 2026-07-28 only) is
||| representable only on a tool whose program writes, its fields positions of that program's input, its message never
||| empty; an app tool's view is a position among its endpoint's app resources; tool names are their programs', and
||| resource names are distinct by an erased proof. No endpoint value is checked again: one that breaks any of these is
||| not expressible.
module Grizzle.Emit.Mcp

import Data.Fin
import Data.List
import Data.List1
import Data.List.Quantifiers
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Json
import Grizzle.Name
import Grizzle.Check.Schema.Keys
import Grizzle.Emit.TsAst
import Grizzle.Emit.Runtime
import Grizzle.Emit.Contract
import Grizzle.Emit.Codecs
import Grizzle.Program
import Grizzle.Emit.Http
import Grizzle.Access.Program
import Grizzle.Access.Endpoint
import Grizzle.Sql.Print
import Grizzle.Base.Bytes
import Grizzle.Base.Ascii
import Grizzle.Encoding.Text
import Grizzle.Encoding.Sha256
import Data.Nat

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- What an MCP endpoint holds (packages/edge/src/generated.ts McpEndpoint, McpTool, McpResource)

||| Who may call a tool: the model, apps (views), or both; never neither (edge `McpVisibility`).
public export
data Visibility : Type where
  ModelOnly   : Visibility
  AppOnly     : Visibility
  ModelAndApp : Visibility

||| How a tool meets MCP Apps, among its endpoint's `apps` app resources: content alone (callable by the model and by
||| apps); rendered in one of them, by position; or no view of its own, callable as its visibility says (edge
||| `McpToolUi`).
public export
data ToolUi : (0 apps : Nat) -> Type where
  NoUi     : ToolUi apps
  AppUi    : Fin apps -> Visibility -> ToolUi apps
  Viewless : Visibility -> ToolUi apps

||| One option of a choice field: the value it answers and its title.
public export
record ConfirmOption where
  constructor MkConfirmOption
  optionValue : String
  optionTitle : String

||| What a confirmation field asks: a yes or no, a text, or one of its options (edge `McpConfirmField`'s kinds).
public export
data Ask : Type where
  AskYesNo  : Ask
  AskText   : Ask
  AskChoice : List1 ConfirmOption -> Ask

||| A field a confirmation form asks, every one required: a member of its tool's program's input (of `k`), by
||| position, so its name is that member's and a field of no member is not expressible.
public export
record ConfirmField (0 k : Nat) where
  constructor MkConfirmField
  member : Fin k
  title : String
  fieldDescription : String
  ask : Ask

||| A confirmation's message: a text that is not empty.
public export
record Message where
  constructor MkMessage
  text : String
  0 notEmpty : (text == "") = False

||| A tool's confirmation before it runs: none, or a form elicitation, only on a route whose program writes (the index
||| is the route's case), asking fields of that program's input.
public export
data Confirm : (k : Nat) -> CaseSpec ev k -> Type where
  NoConfirm : Confirm k c
  Elicit    : Grizzle.Emit.Mcp.Message -> (fields : List (ConfirmField k)) -> Confirm k (WriteCase rs bs fp es cs calls)

||| A tool of an endpoint holding `apps` app resources: the call it makes (as the MCP endpoint's principal; its name is
||| its program's), how it meets MCP Apps, its confirmation.
public export
record Tool (0 apps : Nat) where
  constructor MkTool
  call : ToolCall
  ||| What the tool tells its caller it does (Desc ToolDesc's title).
  title : String
  ui : ToolUi apps
  confirm : Confirm (length (input (program call))) (shape (program call))

||| A tool's name: its program's.
toolName : Tool apps -> String
toolName t = programName (program (call t))

||| One source of a CSP list: an origin as the schema wrote it, or a setting the mount binds at deploy, by its name.
public export
data CspSource : Type where
  OriginSource  : (origin : String) -> CspSource
  SettingSource : IdentName -> CspSource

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

||| A plain-text resource of an MCP endpoint (edge `McpResource`'s `text`).
public export
record TextResource where
  constructor MkTextResource
  textName : IdentName
  body : String

||| An MCP Apps view of an MCP endpoint (edge `McpResource`'s `app`).
public export
record AppResource where
  constructor MkAppResource
  appName : IdentName
  ||| Its HTML document's bytes, as its build wrote them (the description's Document: well-formed UTF-8, never
  ||| normalized), printed as their base64 beside their SHA-256.
  html : Bytes
  csp : Csp
  permissions : Permissions
  border : Border

||| Whether an app may call a tool under the endpoint's apps (C-ACCESS's decision): any tool when apps read and write;
||| under `apps: reads`, a tool only the model calls, or one whose program reads.
public export
data AppLegal : McpApps e -> ToolUi apps -> CaseSpec ev k -> Type where
  UnderReadsAndWrites : AppLegal AppsReadsAndWrites ui c
  ModelViewOnly       : AppLegal (AppsReadsOnly ok) (AppUi r ModelOnly) c
  ModelViewlessOnly   : AppLegal (AppsReadsOnly ok) (Viewless ModelOnly) c
  ReadsOnly           : (0 reads : caseWrites c = False) -> AppLegal (AppsReadsOnly ok) ui c

||| A tool legal under its endpoint's apps.
public export
ToolLegal : McpApps e -> Tool apps -> Type
ToolLegal a t = AppLegal a (ui t) (shape (program (call t)))

||| An endpoint's resources, its texts and its views, of distinct names.
public export
ResourcesDistinct : List TextResource -> List AppResource -> Type
ResourcesDistinct texts views = Distinct (map identNameText (map textName texts ++ map appName views))

||| Every tool of an endpoint legal under its apps.
public export
ToolsLegal : McpApps e -> List (Tool apps) -> Type
ToolsLegal a tools = All (ToolLegal a) tools

||| An MCP endpoint's read-only SQL tool as the export states it (edge `McpSqlTool`): its name (its psql login's), the
||| PostgreSQL login role its statements run under, its cursor function (Ddl.SqlTool), its answer's budget in characters
||| (positive by an erased proof), and the call of its audit, the endpoint principal's update program the edge commits
||| with the call's statements before the read.
public export
record McpSqlTool where
  constructor MkMcpSqlTool
  name : IdentName
  loginRole : SqlIdent
  function : QualIdent
  budget : Nat
  0 positive : IsSucc budget
  audit : ToolCall
  ||| The audit's one input member, a relation, and its rows' one attribute: where the edge puts the statements.
  auditRows : PropKey
  auditStatement : PropKey

||| An MCP endpoint declaration (its name is the declaration's) with what its apps may call, its resources (its text
||| resources and its app views, their names distinct), its tools (each legal under its apps, each app tool rendered in
||| one of its app views) and its proof (indexed by exactly its tools' programs, as an HTTP endpoint's is).
public export
record McpEndpoint (0 login : IdentName) where
  constructor MkMcpEndpoint
  proved : ProvedEndpoint
  description : String
  apps : McpApps (provedEndpointPath proved)
  texts : List TextResource
  views : List AppResource
  0 distinctResources : ResourcesDistinct texts views
  tools : List (Tool (length views))
  0 legal : ToolsLegal apps tools
  sqlTools : List McpSqlTool
  ||| Its proof's programs are its tools', then its SQL tools' audits.
  0 counted : length tools + length sqlTools = length (provedEndpointPrograms proved)

||| An MCP endpoint's name: its declaration's.
mcpName : McpEndpoint lg -> String
mcpName m = (declName (provedEndpointPath m.proved)).name.userNameText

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

||| The role an MCP endpoint's tools run as: its principal's name.
mcpRole : McpEndpoint lg -> UserName
mcpRole m = (declName (provedEndpointPrincipal m.proved)).name

uiValue : (vs : List AppResource) -> ToolUi (length vs) -> TsExpr
uiValue _ NoUi = EObject [("kind", EString "none")]
uiValue vs (AppUi r vis) =
  EObject [("kind", EString "app"), ("resource", EString (identNameText (index' vs r).appName)), ("visibility", visibilityValue vis)]
uiValue _ (Viewless vis) = EObject [("kind", EString "viewless"), ("visibility", visibilityValue vis)]

askKind : Ask -> TsExpr
askKind AskYesNo = EString "boolean"
askKind AskText = EString "text"
askKind (AskChoice _) = EString "choice"

askOptions : Ask -> List (PropKey, TsExpr)
askOptions (AskChoice opts) =
  [("options", EArray (map (\o => EObject [("value", EString (optionValue o)), ("title", EString (optionTitle o))]) (forget opts)))]
askOptions _ = []

fieldValue : (ms : List InputMember) -> ConfirmField (length ms) -> TsExpr
fieldValue ms f =
  EObject ([ ("kind", askKind f.ask), ("name", EString (keyText (memberName (index' ms f.member))))
           , ("title", EString f.title), ("description", EString f.fieldDescription) ] ++ askOptions f.ask)

confirmValue : (ms : List InputMember) -> {0 c : CaseSpec ev (length ms)} -> Confirm (length ms) c -> TsExpr
confirmValue _ NoConfirm = EObject [("kind", EString "none")]
confirmValue ms (Elicit msg fs) =
  EObject [("kind", EString "elicit"), ("message", EString msg.text), ("fields", EArray (map (fieldValue ms) fs))]

toolValueWith : ProgramRefs -> LoginSpec -> (m : McpEndpoint lg) -> Tool (length (views m)) -> TsExpr
toolValueWith refs l m t =
  EObject [ ("name", EString (toolName t)), ("title", EString t.title), ("call", toolCallValueWith refs l (mcpRole m) (call t))
          , ("ui", uiValue (views m) (ui t)), ("confirm", confirmValue (input (program (call t))) (confirm t)) ]

sourceValue : CspSource -> TsExpr
sourceValue (OriginSource o)  = EObject [("kind", EString "origin"), ("origin", EString o)]
sourceValue (SettingSource n) = EObject [("kind", EString "setting"), ("name", EString (identNameText n))]

borderText : Border -> String
borderText Visible    = "visible"
borderText NoBorder   = "none"
borderText HostBorder = "host"

textValue : TextResource -> TsExpr
textValue r =
  EObject [("kind", EString "text"), ("name", EString (identNameText r.textName)), ("text", EString r.body)]

appValue : AppResource -> TsExpr
appValue r =
  let c = r.csp
      p = r.permissions in
  EObject [ ("kind", EString "app"), ("name", EString (identNameText r.appName))
          , ("html", EObject [("base64", EString (pack (asciiChars (base64 r.html)))), ("sha256", EString (digestHex (sha256 r.html)))])
          , ("csp", EObject [ ("connectDomains", EArray (map sourceValue (connectDomains c)))
                            , ("resourceDomains", EArray (map sourceValue (resourceDomains c)))
                            , ("frameDomains", EArray (map sourceValue (frameDomains c)))
                            , ("baseUriDomains", EArray (map sourceValue (baseUriDomains c))) ])
          , ("permissions", EObject [ ("camera", EBool (camera p)), ("microphone", EBool (microphone p))
                                    , ("geolocation", EBool (geolocation p)), ("clipboardWrite", EBool (clipboardWrite p)) ])
          , ("border", EString (borderText r.border)) ]

||| The most bytes one JSON-RPC request's envelope may hold beside its tool's arguments: maxRequestBytes adds it to the
||| endpoint's largest tool input bound, and the edge refuses a body past the sum (413) before it parses it, since it
||| reads every MCP request, initialize and tools/list included, whole into a Worker's memory. The envelope is the
||| members MCP fixes (`jsonrpc`, `id`, `method`, `params`' `name`) and the client's `_meta` (its protocol
||| version and declared capabilities), which MCP 2026-07-28 and its Streamable HTTP transport bound nowhere, so no
||| published number states it.
|||
||| @limitKind provisional
||| @owner grizzle's engine (Emit.Mcp's maxRequestBytes), read by packages/edge's MCP route (mcp.ts requestJson)
||| @unit bytes
||| @scope one JSON-RPC request to one MCP endpoint, its tool's arguments excluded
||| @guards an authenticated caller's request body read into the edge's memory before any of it is checked: without a
|||   bound on the envelope a client's `_meta` (or an `id`) of any size is buffered whole, one request at a time per
|||   isolate, by every MCP endpoint the edge serves
||| @measure capture the initialize, tools/list and tools/call envelopes (the body less `params.arguments`) the MCP
|||   clients the doors serve send (Claude, ChatGPT's connectors, the MCP Inspector) in authorized traffic to a test
|||   deployment, and keep the largest seen with the headroom a client's capability growth states; or find a client's
|||   or the transport's published request bound and write it published
||| @origin written without evidence in lane R6e EMIT's 5f8ce73d (2026-12-14), where a caller-threaded parameter of no
|||   value became one constant
||| @recorded 2026-12-14
export
envelopeBytes : Bits64
envelopeBytes = 16384

||| The most bytes one JSON-RPC request to the endpoint may hold: its largest tool body bound and the envelope around it
||| (`envelopeBytes`, the JSON-RPC wrapper's bound, which the edge enforces) with the longest tool name (tool names
||| are programs' names, ASCII identifiers by Check.Schema, so a character is a byte and needs no escape).
export
maxRequestBytes : McpEndpoint lg -> Bits64
maxRequestBytes m =
  envelopeBytes + foldl max 0 (map (\t => cast (length (toolName t)) + bodyBytesOf (program (call t))) (tools m)
                                ++ map (\q => cast (length (identNameText q.name)) + bodyBytesOf (program q.audit)) (sqlTools m))

||| An MCP endpoint's value in the login's endpoints export (Emit.Http's `endpointsDecls` takes the list): its text
||| resources, then its app views.
mcpValueWith : ProgramRefs -> LoginSpec -> McpEndpoint lg -> TsExpr
mcpValueWith refs l m =
  EObject [ ("name", EString (mcpName m)), ("description", EString (description m))
          , ("appAccess", EString (appsText (apps m))), ("maxRequestBytes", EInteger (cast (maxRequestBytes m)))
          , ("tools", EArray (map (toolValueWith refs l m) (tools m)))
          , ("sqlTools", EArray (map sqlToolValue (sqlTools m)))
          , ("resources", EArray (map textValue (texts m) ++ map appValue (views m))) ]
  where
    -- A SQL tool: its name, its login role, its cursor function's call (one row per statement: its ordinal, columns,
    -- rows shown and rows left out), its budget, and its audit's call.
    sqlToolValue : McpSqlTool -> TsExpr
    sqlToolValue q =
      let out = \n => printIdent (spell (Variable n)) in
      EObject [ ("name", EString (identNameText q.name)), ("login", EString (identText q.loginRole))
              , ("call", EString ("SELECT " ++ out 0 ++ ", " ++ out 1 ++ ", " ++ out 2 ++ ", " ++ out 3
                                   ++ " FROM " ++ printQual q.function ++ "($1::text[])"))
              , ("budget", EInteger (natToInteger q.budget)), ("audit", toolCallValueWith refs l (mcpRole m) q.audit)
              , ("auditRows", EString (keyText q.auditRows)), ("auditStatement", EString (keyText q.auditStatement)) ]

-- ---------------------------------------------------------------------------------------------------------------
-- The catalogue document

||| One tool as the catalogue states it: its name, its title, its input and output schemas (the
||| route's own, a page's request included) and whether it writes.
toolDoc : McpEndpoint lg -> Tool apps -> Json
toolDoc m t =
  let p = program (call t) in
  JObject [ ("name", JString (toolName t)), ("description", JString t.title)
          , ("inputSchema", inputSchemaOf p), ("outputSchema", outputSchemaOf p), ("writes", JBool (caseWrites (shape p))) ]

||| A login's MCP catalogue (`mcp/<root>/<login>.json`): each MCP endpoint, what its apps may call, its tools; none
||| when the login has no MCP endpoint. Where an endpoint is reached is its mount's declared protected resource (the
||| edge's McpDoor), never the catalogue's; resource URIs, MIME types and tool annotations are the edge's to derive.
export
mcpCatalogue : (l : LoginSpec) -> List (McpEndpoint l.login.declared) -> List Json
mcpCatalogue _ [] = []
mcpCatalogue l ms = [JObject [("login", JString (loginName l)), ("endpoints", JArray (map endpointDoc ms))]]
  where
    endpointDoc : McpEndpoint l.login.declared -> Json
    endpointDoc m =
      JObject [ ("name", JString (mcpName m)), ("description", JString (description m))
              , ("appAccess", JString (appsText (apps m)))
              , ("tools", JArray (map (toolDoc m) (tools m))) ]

-- ---------------------------------------------------------------------------------------------------------------
-- The login's endpoints export

||| One login's endpoints for multi-module emission: the login, its HTTP endpoint routes and its MCP endpoints.
public export
record LoginEndpointBundle where
  constructor MkLoginEndpointBundle
  login : LoginSpec
  http : List (EndpointRoutes login.login.declared)
  mcp : List (McpEndpoint login.login.declared)

record CheckedBundleEndpoints where
  constructor MkCheckedBundleEndpoints
  login : LoginSpec
  routes : List (EndpointRoutes login.login.declared, Route)
  mcp : List (McpEndpoint login.login.declared)

mcpRefTargets : List (McpEndpoint lg) -> List ProgramRefTarget
mcpRefTargets = concatMap (\m => map (\t => refTargetOf (program (call t))) (tools m)
                              ++ map (\q => refTargetOf (program q.audit)) (sqlTools m))

||| Every login's endpoints export for one generated module, resolving cross-module program references once across all
||| logins of that module (so shared imports are deduplicated and any local identifier collision is aliased cleanly).
||| `wakesAny` reports whether a program wakes at least one den flow (so the login's export types as `E.WakingQuery`).
export
moduleEndpoints : ProgramPlacement -> (wakesAny : DeclPath -> Bool) -> List LoginEndpointBundle -> Outcome (List TsDecl)
moduleEndpoints placement wakesAny bundles =
  andThen (gatherAll checkOne bundles) (\checked =>
    let active = filter (\c => not (isNil c.routes && isNil c.mcp)) checked in
    case active of
      [] => Done []
      _  =>
        let targets = concatMap (\c => map (\(_, r) => refTargetOf (program r)) c.routes ++ mcpRefTargets c.mcp) active
            epNames = map (\c => endpointsName c.login) active
            bundleWakes = \c : CheckedBundleEndpoints =>
              any (\(_, r) => wakesAny (program r).programPath) c.routes
              || any (\t => wakesAny t.path) (mcpRefTargets c.mcp) in
        mapOutcome
          (\refs => DImport Edge :: refs.decls
                    ++ map (\c => endpointsConst refs c.login (bundleWakes c) c.routes
                                    (map (\m => ((not (isNil (tools m)) || not (isNil (sqlTools m))) && loginRoleAttested c.login (mcpRole m), mcpValueWith refs c.login m)) c.mcp)) active)
          (resolveProgramImports (withTaken epNames placement) targets))
  where
    checkOne : LoginEndpointBundle -> Outcome CheckedBundleEndpoints
    checkOne (MkLoginEndpointBundle l es ms) =
      mapOutcome (\rs => MkCheckedBundleEndpoints l rs ms) (checkedRoutes l es)

||| A login's endpoints export under a given program placement (single-module or multi-module).
export
endpointsOfIn : ProgramPlacement -> (wakesAny : DeclPath -> Bool) -> (l : LoginSpec) -> List (EndpointRoutes l.login.declared) -> List (McpEndpoint l.login.declared) -> Outcome (List TsDecl)
endpointsOfIn placement wakesAny l es ms = moduleEndpoints placement wakesAny [MkLoginEndpointBundle l es ms]

||| A login's endpoints export: its HTTP endpoints' declared routes (each path once, Emit.Http) and its MCP endpoints,
||| each tool holding its own call, so no tool is an HTTP route; nothing when the login has no endpoint.
export
endpointsOf : (wakesAny : DeclPath -> Bool) -> (l : LoginSpec) -> List (EndpointRoutes l.login.declared) -> List (McpEndpoint l.login.declared) -> Outcome (List TsDecl)
endpointsOf = endpointsOfIn SameModulePrograms
