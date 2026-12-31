||| The Idris API's access (the TypeScript API's access of program.ts): principals and their policies, login roles,
||| psql logins, watches, and the MCP and HTTP endpoints serving a principal's programs. Each names the layer it reads
||| (a policy its principal's, a watch its query's) and is placed in it. The engine proves every program a principal
||| names inside its policies; these constructors state them.
module Grizzle.Edsl.Access

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Edsl.Macro
import Grizzle.Edsl.Type
import Grizzle.Edsl.Expr
import Grizzle.Edsl.Schema
import Grizzle.Edsl.Rule
import Grizzle.Edsl.Query
import Grizzle.Edsl.Write

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- What a principal names

||| A declaration a principal, a tool or a route names, by its description name: a query, an update program, a
||| relation, a claims record.
public export
interface Named (0 a : Type) where
  nameOfDecl : a -> Outcome Name
  usesOfDecl : a -> Uses

public export
Named (Query sn ps h) where
  nameOfDecl = queryName
  usesOfDecl _ = neutral

public export
Named (UpdateProgram sn ps) where
  nameOfDecl = programName
  usesOfDecl _ = neutral

public export
Named (Relation m h) where
  nameOfDecl = relationName
  usesOfDecl r = MkUses [] [] [relationQual r]

public export
Named (Claims sn ch) where
  nameOfDecl = claimsName
  usesOfDecl _ = neutral

namespace Names
  ||| Declarations of any kinds `Named` takes, listed: `[Session, Staff]`, `[itemsByStandard, Item]`.
  public export
  data Names : Type where
    Nil : Names
    (::) : Named a => a -> Names -> Names

namesOf : Names -> List (Outcome Name)
namesOf [] = []
namesOf (x :: rest) = nameOfDecl x :: namesOf rest

namesUses : Names -> Uses
namesUses [] = neutral
namesUses (x :: rest) = usesOfDecl x <+> namesUses rest

||| A derived relation a principal may read beyond its policies' views: guarded or interactive.
public export
data Release : Type where
  MkRelease' : Relation Derived h -> ReleaseKind -> Release

||| `guarded R` (`g.guarded(R)`).
export
guarded : Relation Derived h -> Release
guarded r = MkRelease' r ReleaseGuarded

||| `interactive R` (`g.interactive(R)`).
export
interactive : Relation Derived h -> Release
interactive r = MkRelease' r ReleaseInteractive

releaseDesc : Release -> Outcome ReleaseDesc
releaseDesc (MkRelease' r k) = mapOutcome (\n => MkRelease n k) (relationName r)

-- ---------------------------------------------------------------------------------------------------------------
-- Principals and policies

||| A principal reading layer `sn`: the claims its callers bring and what it may call.
public export
record Principal (0 q : QualName) where
  constructor MkPrincipalDecl
  principalName : Outcome Name
  principalDecl : Declared

public export
Named (Principal q) where
  nameOfDecl = principalName
  usesOfDecl _ = neutral

||| `principal "author" Qti [Session, Staff] [itemsByStandard] [align] [] []` (`g.principal`): its claims records, what it
||| reads (queries and relations), its update programs, its releases and its hidden reads; its policies are `policy`
||| declarations, and it states no scope rule and opens no layer.
export
principal : {q : QualName} -> Layer (schema q) -> Names -> Names -> Names -> List Release -> Names -> Principal q
principal _ cl reads updates releases hidden =
  let at = pathOf DeclPrincipal q
      n = nameOf at BearsPrincipal (name q).userNameText in
  MkPrincipalDecl n
    (MkDecl at
      (Done (\nm, c, rs, us, rel, hid => NodePrincipal (MkPrincipal nm c rs us rel hid [] [] []))
        <**> n <**> gatherAll id (namesOf cl) <**> gatherAll id (namesOf reads) <**> gatherAll id (namesOf updates)
        <**> gatherAll releaseDesc releases <**> gatherAll id (namesOf hidden))
      (namesUses reads <+> namesUses hidden))

||| What a policy states of its relation: every tuple (`g.allTuples`), or those meeting a predicate over the tuple, its
||| joins and the claims (`g.tuplesWhere`); or that the principal's writes are admitted only while the relation holds the
||| tuple the predicate names (`g.admitsWrites`).
public export
data PolicyTuples : (0 h : RelHeading) -> Type where
  AllTuples : PolicyTuples h
  TuplesWhere : (Row (InPolicy h) h -> Expr (InPolicy h) EBool) -> PolicyTuples h
  AdmitsWrites : (Row (InPolicy h) h -> Expr (InPolicy h) EBool) -> PolicyTuples h

export
allTuples : PolicyTuples h
allTuples = AllTuples

export
tuplesWhere : (Row (InPolicy h) h -> Expr (InPolicy h) EBool) -> PolicyTuples h
tuplesWhere = TuplesWhere

||| `policy Staff StaffRoster (admitsWrites (\r => r.staffId = claim, r.active = true))`: every write of Staff is refused
||| (NotPermitted) before its lock and any statement unless that row stands.
export
admitsWrites : (Row (InPolicy h) h -> Expr (InPolicy h) EBool) -> PolicyTuples h
admitsWrites = AdmitsWrites

policyTuplesDesc : DeclPath -> PolicyTuples h -> Outcome PolicyTuplesDesc
policyTuplesDesc _ AllTuples = Done PolicyAll
policyTuplesDesc at (TuplesWhere p) = mapOutcome PolicyWhere (exprDesc at (p PolicyRow))
policyTuplesDesc at (AdmitsWrites p) = mapOutcome PolicyAdmitsWrites (exprDesc at (p PolicyRow))

policyTuplesUses : PolicyTuples h -> Uses
policyTuplesUses AllTuples = neutral
policyTuplesUses (TuplesWhere p) = uses (built (p PolicyRow))
policyTuplesUses (AdmitsWrites p) = uses (built (p PolicyRow))

||| A policy: the rows of one relation one principal reaches (`g.policy`), placed in its principal's layer.
public export
record Policy (0 sn : SchemaName) where
  constructor MkPolicyDecl
  policyDecl : Declared

||| `policy Author Item allTuples`: the rows of Item Author reaches, for every operation its programs make.
export
policy : {q : QualName} -> Principal q -> Relation m h -> PolicyTuples h -> Policy (schema q)
policy p r rows =
  let at = pathOf DeclPolicy q in
  MkPolicyDecl
    (MkDecl at (lift3 (\pn, rn, ru => NodePolicy (MkPolicy pn rn ru)) (principalName p) (relationName r) (policyTuplesDesc at rows))
      (MkUses [] [] [relationQual r] <+> policyTuplesUses rows))

-- ---------------------------------------------------------------------------------------------------------------
-- Logins and watches

||| A login role reading layer `sn`: the principals it serves, its most connections and its calls' deadline.
public export
record LoginRole (0 q : QualName) where
  constructor MkLoginRoleDecl
  loginRoleName : Outcome Name
  loginRoleDecl : Declared

principalNames : DeclPath -> Names -> Outcome (NonEmpty Name)
principalNames at ps = andThen (gatherAll id (namesOf ps)) (\ns => case ns of
  [] => refuseAt at (NothingGiven LoginPrincipals)
  (p :: rest) => Done (MkNonEmpty p rest))

||| `loginRole "web" Qti [author] 20 2000` (`g.loginRole`): its most connections and its calls' deadline in
||| milliseconds, each a positive safe integer by proof.
export
loginRole :
  {q : QualName} -> Layer (schema q) -> Names -> (connections, slaMillis : Integer) ->
  {auto 0 pool : isPositiveSafe connections = True} -> {auto 0 latency : isPositiveSafe slaMillis = True} -> LoginRole q
loginRole _ ps connections slaMillis {pool} {latency} =
  let at = pathOf DeclLoginRole q
      n = nameOf at BearsLoginRole (name q).userNameText in
  MkLoginRoleDecl n
    (MkDecl at
      (lift2 (\nm, pns => NodeLoginRole (MkLoginRole nm pns (MkPositiveInt connections pool) (MkPositiveInt slaMillis latency)))
        n (principalNames at ps))
      neutral)

||| A psql login reading layer `sn` (`g.psqlLogin`): a login for a person at a psql prompt (or an MCP endpoint's SQL
||| tool), reading as each principal, its most sessions at once a positive safe integer by proof.
public export
record PsqlLogin (0 q : QualName) where
  constructor MkPsqlLoginDecl
  psqlLoginName : Outcome Name
  psqlLoginDecl : Declared

export
psqlLogin : {q : QualName} -> Layer (schema q) -> Names -> (connections, statementTimeoutMillis : Integer)
         -> {auto 0 pool : isPositiveSafe connections = True} -> {auto 0 timeout : isPositiveSafe statementTimeoutMillis = True}
         -> PsqlLogin q
psqlLogin _ ps connections statementTimeoutMillis {pool} {timeout} =
  let at = pathOf DeclPsqlLogin q
      n = nameOf at BearsPsqlLogin (name q).userNameText in
  MkPsqlLoginDecl n
    (MkDecl at (lift2 (\nm, pns => NodePsqlLogin (MkPsqlLogin nm pns (MkPositiveInt connections pool) (MkPositiveInt statementTimeoutMillis timeout))) n (principalNames at ps))
      neutral)

||| A watch (`g.watch`): a query its readers re-read at most every `freshnessMillis` milliseconds, in its query's layer.
public export
record Watch (0 q : QualName) where
  constructor MkWatchDecl
  watchDecl : Declared

export
watch :
  {q : QualName} -> Query qq ps h -> {auto 0 placed : schema qq = schema q} -> (freshnessMillis : Integer) ->
  {auto 0 fresh : isPositiveSafe freshnessMillis = True} -> Watch q
watch qry freshnessMillis =
  let at = pathOf DeclWatch q in
  MkWatchDecl
    (MkDecl at
      (lift3 (\nm, qn, f => NodeWatch (MkWatch nm qn f)) (nameOf at BearsWatch (name q).userNameText) (queryName qry)
        (safeOf at LiteralWatchFreshness freshnessMillis))
      neutral)

-- ---------------------------------------------------------------------------------------------------------------
-- Endpoints

||| A program an endpoint runs: a query or an update program.
public export
data Program : Type where
  QueryProgram : Query sn ps h -> Program
  UpdateProgramOf : UpdateProgram sn ps -> Program

programNameOf : Program -> Outcome Name
programNameOf (QueryProgram q) = queryName q
programNameOf (UpdateProgramOf u) = programName u

||| What `tool` and `route` take as their program.
public export
interface IsProgram (0 a : Type) where
  programOf : a -> Program

public export
IsProgram (Query sn ps h) where
  programOf = QueryProgram

public export
IsProgram (UpdateProgram sn ps) where
  programOf = UpdateProgramOf

||| A field a confirmation form asks: a yes or no, a text, or one of its options.
public export
data ConfirmField : Type where
  BooleanField : (name : String) -> (title : String) -> {auto 0 titleOk : isWording title = True} -> (description : String)
              -> {auto 0 descriptionOk : isWording description = True} -> ConfirmField
  TextField : (name : String) -> (title : String) -> {auto 0 titleOk : isWording title = True} -> (description : String)
           -> {auto 0 descriptionOk : isWording description = True} -> ConfirmField
  ChoiceField : (name : String) -> (title : String) -> {auto 0 titleOk : isWording title = True} -> (description : String)
             -> {auto 0 descriptionOk : isWording description = True} -> NonEmpty ConfirmOptionDesc -> ConfirmField

||| Whether a person confirms each call of a tool: no (`g.unconfirmed`), or by a form (`g.elicit`), which only a
||| write's tool takes.
public export
data Confirm : Program -> Type where
  Unconfirmed : Confirm p
  Elicit : (message : String) -> {auto 0 messageOk : isWording message = True} -> List ConfirmField -> Confirm (UpdateProgramOf u)

confirmDesc : DeclPath -> Confirm p -> Outcome ConfirmDesc
confirmDesc _ Unconfirmed = Done ConfirmNone
confirmDesc at (Elicit m {messageOk} fs) =
  andThen (gatherAll field fs) (\ds =>
    mapOutcome (const (ConfirmElicit (MkWording m messageOk) ds)) (distinctAttributes at (map fieldName fs)))
  where
    fieldName : ConfirmField -> String
    fieldName (BooleanField n _ _) = n
    fieldName (TextField n _ _) = n
    fieldName (ChoiceField n _ _ _) = n
    field : ConfirmField -> Outcome ConfirmFieldDesc
    field (BooleanField n t {titleOk} d {descriptionOk}) =
      mapOutcome (\x => FieldBoolean x (MkWording t titleOk) (MkWording d descriptionOk)) (nameOf at BearsConfirmationField n)
    field (TextField n t {titleOk} d {descriptionOk}) =
      mapOutcome (\x => FieldText x (MkWording t titleOk) (MkWording d descriptionOk)) (nameOf at BearsConfirmationField n)
    field (ChoiceField n t {titleOk} d {descriptionOk} os) =
      lift2 (\x, _ => FieldChoice x (MkWording t titleOk) (MkWording d descriptionOk) os) (nameOf at BearsConfirmationField n)
        (distinctAttributes at (map (\o => o.value.raw) (neToList os)))

export
unconfirmed : Confirm p
unconfirmed = Unconfirmed

export
noView : ToolUiDesc
noView = UiNone

||| An MCP tool (`g.tool`): a program, its title, whether a person confirms each call, and the view it shows.
public export
data Tool : Type where
  MkTool' : (p : Program) -> (title : Wording) -> Confirm p -> ToolUiDesc -> Tool

export
tool : IsProgram a => (prog : a) -> (title : String) -> {auto 0 titleOk : isWording title = True} -> Confirm (programOf prog)
    -> ToolUiDesc -> Tool
tool prog title {titleOk} = MkTool' (programOf prog) (MkWording title titleOk)

||| A read-only SQL tool of an MCP endpoint (`g.sqlTool`), named by the psql login its statements run under, its
||| answer's budget in characters (a positive safe integer by proof), and the update program that audits each call first.
public export
data SqlTool : Type where
  MkSqlTool' : {0 q, sn : QualName} -> {0 ps : RelHeading} -> PsqlLogin q -> (budget : Integer) -> (0 positive : isPositiveSafe budget = True)
             -> UpdateProgram sn ps -> SqlTool

export
sqlTool : {0 q, sn : QualName} -> {0 ps : RelHeading} -> PsqlLogin q -> (budget : Integer) -> {auto 0 positive : isPositiveSafe budget = True}
       -> (audit : UpdateProgram sn ps) -> SqlTool
sqlTool l b {positive} a = MkSqlTool' l b positive a

||| What an MCP endpoint's apps may call (`g.appsRead`, `g.appsReadAndWrite`).
public export
appsRead : Apps
appsRead = AppsReads

public export
appsReadAndWrite : Apps
appsReadAndWrite = AppsReadsAndWrites

||| An endpoint reading layer `sn`.
public export
record Endpoint (0 q : QualName) where
  constructor MkEndpointDecl
  endpointDecl : Declared

||| `mcp "qti" Qti "QTI items" "..." appsReadAndWrite [tools] [sqlTools] []` (`g.mcp`): at least one tool, each run on
||| every login whose principal serves its program.
export
mcp :
  {q : QualName} -> Layer (schema q) -> (title : String) -> {auto 0 titleOk : isWording title = True} ->
  (description : String) -> {auto 0 descriptionOk : isWording description = True} -> Apps -> List Tool -> List SqlTool
  -> List McpResourceDesc -> Endpoint q
mcp _ title {titleOk} description {descriptionOk} apps tools sqlTools resources =
  let at = pathOf DeclEndpoint q
      sqlToolDesc = \(MkSqlTool' l b ok a) => lift2 (\ln, an => MkSqlTool ln (MkPositiveInt b ok) an) (psqlLoginName l) (programName a)
      toolDesc = \(MkTool' prog ti c ui) => lift2 (\pn, cd => MkTool pn ti cd ui) (programNameOf prog) (confirmDesc at c)
      built = case (tools, sqlTools) of
                ([], []) => refuseAt at (NothingGiven McpEndpointTools)
                _ => gatherAll toolDesc tools in
  MkEndpointDecl
    (MkDecl at
      (Done (\nm, ts, qs => NodeEndpoint (EndpointMcp nm (MkWording title titleOk) (MkWording description descriptionOk) apps ts qs resources))
        <**> nameOf at BearsEndpoint (name q).userNameText <**> built
        <**> gatherAll sqlToolDesc sqlTools)
      neutral)

||| An HTTP route: its path (its segments, each a literal or a parameter of the program by name), a GET running a
||| query, a POST any program (`g.route(g.GET, program, (p) => [...])`).
public export
data Route : Type where
  GetRoute : NonEmpty PathSegmentDesc -> Query sn ps h -> Route
  PostRoute : NonEmpty PathSegmentDesc -> Program -> Route

export
get : NonEmpty PathSegmentDesc -> Query sn ps h -> Route
get = GetRoute

export
post : IsProgram a => NonEmpty PathSegmentDesc -> a -> Route
post path prog = PostRoute path (programOf prog)

routeDesc : Route -> Outcome RouteDesc
routeDesc (GetRoute path q) = mapOutcome (\p => MkRoute CacheNoCache IfMatchNone MethodGet path p [] Status200) (queryName q)
routeDesc (PostRoute path prog) = mapOutcome (\p => MkRoute CacheNoStore IfMatchNone MethodPost path p [] Status200) (programNameOf prog)

||| `http "api" Shop Web Buyer [get "/orders" myOrders]` (`g.http`): at least one route.
export
http : {q : QualName} -> Layer (schema q) -> LoginRole lr -> Principal ps -> List Route -> Endpoint q
http _ lr p routes =
  let at = pathOf DeclEndpoint q
      built = case routes of
                [] => refuseAt at (NothingGiven HttpEndpointRoutes)
                (r :: rest) => gatherNE routeDesc (MkNonEmpty r rest) in
  MkEndpointDecl
    (MkDecl at
      (Done (\nm, l, pr, rs => NodeEndpoint (EndpointHttp nm l pr rs))
        <**> nameOf at BearsEndpoint (name q).userNameText <**> loginRoleName lr <**> principalName p <**> built)
      neutral)

-- ---------------------------------------------------------------------------------------------------------------
-- Readers

||| What names the layer it reads: a query, an update program, a principal, a policy, a login role, a psql login, a
||| watch, an endpoint. Its declaration's qualified name holds that layer.
public export
interface Reader (0 a : Type) where
  readerDecl : a -> Declared

public export
Reader (Query sn ps h) where
  readerDecl = queryDecl

public export
Reader (UpdateProgram sn ps) where
  readerDecl = programDecl

public export
Reader (Principal q) where
  readerDecl = principalDecl

public export
Reader (Policy sn) where
  readerDecl = policyDecl

public export
Reader (LoginRole q) where
  readerDecl = loginRoleDecl

public export
Reader (PsqlLogin q) where
  readerDecl = psqlLoginDecl

public export
Reader (Watch q) where
  readerDecl = watchDecl

public export
Reader (Endpoint q) where
  readerDecl = endpointDecl

namespace Readers
  ||| The readers an installation describes (the TypeScript API's exported programs and access): `[itemsByStandard,
  ||| align, Author]`.
  public export
  data Readers : Type where
    Nil : Readers
    (::) : Reader a => a -> Readers -> Readers

export
readerDecls : Readers -> List Declared
readerDecls [] = []
readerDecls (r :: rest) = readerDecl r :: readerDecls rest
