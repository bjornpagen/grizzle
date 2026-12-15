||| The MCP endpoints of a generated module and their catalogue: per MCP endpoint declaration its value in the login's
||| endpoints export (packages/edge/src/generated.ts: name, description, what its MCP Apps views may call, the most
||| bytes one JSON-RPC request may hold, its tools and resources), and the login's catalogue document
||| (`mcp/<root>/<login>.json`), every tool with its JSON Schemas.
|||
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A tool is an HTTP route of the same login (Emit.Http), so it is gated exactly as the route is, by the route's proof.
||| What the endpoint's apps may call is C-ACCESS's decision (`McpApps`): `apps: reads` is printed only with the erased
||| proof that every app-callable tool reads; a confirmation (MCP elicitation, 2026-07-28 only) is representable only
||| on a tool whose program writes.
module Grizzle.Emit.Mcp

import Data.List
import Data.List1
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Json
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Grizzle.Emit.TsAst
import Grizzle.Emit.Contract
import Grizzle.Emit.Codecs
import Grizzle.Emit.Http
import Grizzle.Access.Program
import Grizzle.Access.Endpoint
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Name
import Grizzle.Check.Schema.Keys
import Grizzle.Emit.TsAst
import Grizzle.Emit.Contract
import Grizzle.Emit.Codecs
import Grizzle.Program
import Grizzle.Emit.Http
import Grizzle.Access.Program
import Grizzle.Access.Endpoint
import Grizzle.Sql.Print
import Data.Nat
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

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- What an MCP endpoint holds (packages/edge/src/generated.ts McpEndpoint, McpTool, McpResource)

||| Who may call a tool: the model, apps (views), or both; never neither (edge `McpVisibility`).
public export
data Visibility : Type where
  ModelOnly   : Visibility
  AppOnly     : Visibility
  ModelAndApp : Visibility

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| How a tool meets MCP Apps: content alone (callable by the model and by apps); rendered in one of its MCP endpoint's
||| app resources, by name; or no view of its own, callable as its visibility says (edge `McpToolUi`).
public export
data ToolUi : Type where
  NoUi     : ToolUi
  AppUi    : (resource : String) -> Visibility -> ToolUi
  Viewless : Visibility -> ToolUi
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| How a tool meets MCP Apps, among its endpoint's `apps` app resources: content alone (callable by the model and by
||| apps); rendered in one of them, by position; or no view of its own, callable as its visibility says (edge
||| `McpToolUi`).
public export
data ToolUi : (0 apps : Nat) -> Type where
  NoUi     : ToolUi apps
  AppUi    : Fin apps -> Visibility -> ToolUi apps
  Viewless : Visibility -> ToolUi apps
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

||| One option of a choice field: the value it answers and its title.
public export
record ConfirmOption where
  constructor MkConfirmOption
  optionValue : String
  optionTitle : String

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A field a confirmation form asks, every one required (edge `McpConfirmField`).
public export
data ConfirmField : Type where
  YesNoField  : (fieldName, title, fieldDescription : String) -> ConfirmField
  TextField   : (fieldName, title, fieldDescription : String) -> ConfirmField
  ChoiceField : (fieldName, title, fieldDescription : String) -> List1 ConfirmOption -> ConfirmField

||| A tool's confirmation before it runs: none, or a form elicitation, only on a route whose program writes (the index
||| is the route's case).
public export
data Confirm : CaseSpec -> Type where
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  Elicit    : Grizzle.Emit.Mcp.Message -> (fields : List (ConfirmField k)) -> Confirm k (WriteCase rs bs fp)
=======
  Elicit    : Grizzle.Emit.Mcp.Message -> (fields : List (ConfirmField k)) -> Confirm k (WriteCase rs bs fp es)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  Elicit    : Grizzle.Emit.Mcp.Message -> (fields : List (ConfirmField k)) -> Confirm k (WriteCase rs bs fp es)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  Elicit    : Grizzle.Emit.Mcp.Message -> (fields : List (ConfirmField k)) -> Confirm k (WriteCase rs bs fp es)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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
  SettingSource : UserName -> CspSource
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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A plain-text resource of an MCP endpoint (edge `McpResource`'s `text`).
public export
record TextResource where
  constructor MkTextResource
  textName : UserName
  body : String

||| An MCP Apps view of an MCP endpoint (edge `McpResource`'s `app`).
public export
record AppResource where
  constructor MkAppResource
  appName : UserName
  html : String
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
ResourcesDistinct texts views = Distinct (map userNameText (map textName texts ++ map appName views))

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
  name : UserName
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
record McpEndpoint (0 login : UserName) where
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
mcpName m = (declName (provedEndpointPath m.proved)).name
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
-- Values for the endpoints export

appsText : McpApps e -> String
appsText (AppsReadsOnly _) = "reads"
appsText AppsReadsAndWrites = "readsAndWrites"

||| MCP Apps' `visibility` members, never empty.
visibilityValue : Visibility -> TsExpr
visibilityValue ModelOnly   = EArray [EString "model"]
visibilityValue AppOnly     = EArray [EString "app"]
visibilityValue ModelAndApp = EArray [EString "model", EString "app"]

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The role an MCP endpoint's tools run as: its principal's name.
mcpRole : McpEndpoint lg -> String
mcpRole m = (declName (provedEndpointPrincipal m.proved)).name

uiValue : (vs : List AppResource) -> ToolUi (length vs) -> TsExpr
uiValue _ NoUi = EObject [("kind", EString "none")]
uiValue vs (AppUi r vis) =
  EObject [("kind", EString "app"), ("resource", EString (userNameText (index' vs r).appName)), ("visibility", visibilityValue vis)]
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

toolValue : LoginSpec -> (m : McpEndpoint lg) -> Tool (length (views m)) -> TsExpr
toolValue l m t =
  EObject [ ("name", EString (toolName t)), ("title", EString t.title), ("call", toolCallValue l (mcpRole m) (call t))
          , ("ui", uiValue (views m) (ui t)), ("confirm", confirmValue (input (program (call t))) (confirm t)) ]

sourceValue : CspSource -> TsExpr
sourceValue (OriginSource o)  = EObject [("kind", EString "origin"), ("origin", EString o)]
sourceValue (SettingSource n) = EObject [("kind", EString "setting"), ("name", EString (userNameText n))]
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

borderText : Border -> String
borderText Visible    = "visible"
borderText NoBorder   = "none"
borderText HostBorder = "host"

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
resourceValue : Resource -> TsExpr
resourceValue (TextResource n d t) =
  EObject [("kind", EString "text"), ("name", EString n), ("description", EString d), ("text", EString t)]
resourceValue (AppResource n d h c p b) =
  EObject [ ("kind", EString "app"), ("name", EString n), ("description", EString d), ("html", EString h)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
textValue : TextResource -> TsExpr
textValue r =
  EObject [("kind", EString "text"), ("name", EString (userNameText r.textName)), ("text", EString r.body)]

appValue : AppResource -> TsExpr
appValue r =
  let c = r.csp
      p = r.permissions in
  EObject [ ("kind", EString "app"), ("name", EString (userNameText r.appName))
          , ("html", EString r.html)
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
          , ("csp", EObject [ ("connectDomains", EArray (map sourceValue (connectDomains c)))
                            , ("resourceDomains", EArray (map sourceValue (resourceDomains c)))
                            , ("frameDomains", EArray (map sourceValue (frameDomains c)))
                            , ("baseUriDomains", EArray (map sourceValue (baseUriDomains c))) ])
          , ("permissions", EObject [ ("camera", EBool (camera p)), ("microphone", EBool (microphone p))
                                    , ("geolocation", EBool (geolocation p)), ("clipboardWrite", EBool (clipboardWrite p)) ])
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
    then ice "an app-callable tool writes under apps: reads"
    else if not (all confirmOk (tools m)) then ice "a confirmation names no message or a field its input lacks"
    else if not (all resourceOk (tools m)) then ice "an app tool names no app resource of the endpoint"
    else if length (nub (map toolName (tools m))) /= length (tools m) then ice "two tools share a name"
    else if length (nub (map resourceNameOf (resources m))) /= length (resources m) then ice "two resources share a name"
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
      Elicits msg fs => msg /= "" && all (\f => elem (fieldNameOf f) (map fst (input (program (route t))))) fs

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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
                                ++ map (\q => cast (length (userNameText q.name)) + bodyBytesOf (program q.audit)) (sqlTools m))

||| An MCP endpoint's value in the login's endpoints export (Emit.Http's `endpointsDecls` takes the list): its text
||| resources, then its app views.
mcpValue : LoginSpec -> McpEndpoint lg -> TsExpr
mcpValue l m =
  EObject [ ("name", EString (mcpName m)), ("description", EString (description m))
          , ("appAccess", EString (appsText (apps m))), ("maxRequestBytes", EInteger (cast (maxRequestBytes m)))
          , ("tools", EArray (map (toolValue l m) (tools m)))
          , ("sqlTools", EArray (map sqlToolValue (sqlTools m)))
          , ("resources", EArray (map textValue (texts m) ++ map appValue (views m))) ]
  where
    -- A SQL tool: its name, its login role, its cursor function's call (one row per statement: its ordinal, columns,
    -- rows shown and rows left out), its budget, and its audit's call.
    sqlToolValue : McpSqlTool -> TsExpr
    sqlToolValue q =
      let out = \n => printIdent (spell (Variable n)) in
      EObject [ ("name", EString (userNameText q.name)), ("login", EString (identText q.loginRole))
              , ("call", EString ("SELECT " ++ out 0 ++ ", " ++ out 1 ++ ", " ++ out 2 ++ ", " ++ out 3
                                   ++ " FROM " ++ printQual q.function ++ "($1::text[])"))
              , ("budget", EInteger (natToInteger q.budget)), ("audit", toolCallValue l (mcpRole m) q.audit)
              , ("auditRows", EString (keyText q.auditRows)), ("auditStatement", EString (keyText q.auditStatement)) ]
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
-- The catalogue document

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| One tool as the catalogue states it: its name, its title, its input and output schemas (the
||| route's own, a page's request included) and whether it writes.
toolDoc : McpEndpoint lg -> Tool apps -> Json
toolDoc m t =
  let p = program (call t) in
  JObject [ ("name", JString (toolName t)), ("description", JString t.title)
          , ("inputSchema", inputSchemaOf p), ("outputSchema", outputSchemaOf p), ("writes", JBool (caseWrites (shape p))) ]

||| A login's MCP catalogue (`mcp/<root>/<login>.json`): each MCP endpoint, what its apps may call, its tools; none
||| when the login has no MCP endpoint. Where an endpoint is reached is its mount's declared protected resource (the
||| edge's mcpResources), never the catalogue's; resource URIs, MIME types and tool annotations are the edge's to derive.
export
mcpCatalogue : (l : LoginSpec) -> List (McpEndpoint l.login.declared) -> List Json
mcpCatalogue _ [] = []
mcpCatalogue l ms = [JObject [("login", JString (loginName l)), ("endpoints", JArray (map endpointDoc ms))]]
  where
    endpointDoc : McpEndpoint l.login.declared -> Json
    endpointDoc m =
      JObject [ ("name", JString (mcpName m)), ("description", JString (description m))
              , ("appAccess", JString (appsText (apps m)))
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
              , ("tools", JArray (map (toolDoc m) (tools m))) ]

-- ---------------------------------------------------------------------------------------------------------------
-- The login's endpoints export

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A login's endpoints export: its HTTP endpoints' declared routes (each path once, Emit.Http) and its MCP endpoints,
||| each tool holding its own call, so no tool is an HTTP route; nothing when the login has no endpoint.
export
endpointsOf : (l : LoginSpec) -> List (EndpointRoutes l.login.declared) -> List (McpEndpoint l.login.declared) -> Outcome (List TsDecl)
endpointsOf l es ms = endpointsDecls l es (map (mcpValue l) ms)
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
