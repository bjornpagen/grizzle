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
||| reads (queries and relations), its update programs, its releases and its hidden reads.
export
principal : {q : QualName} -> Layer (schema q) -> Names -> Names -> Names -> List Release -> Names -> Principal q
principal _ cl reads updates releases hidden =
  let at = pathOf DeclPrincipal q
      n = nameOf at "a principal" (name q) in
  MkPrincipalDecl n
    (MkDecl at
      (Done (\nm, c, rs, us, rel, hid => NodePrincipal (MkPrincipal nm c rs us rel hid))
        <**> n <**> gatherAll id (namesOf cl) <**> gatherAll id (namesOf reads) <**> gatherAll id (namesOf updates)
        <**> gatherAll releaseDesc releases <**> gatherAll id (namesOf hidden))
      (namesUses reads <+> namesUses hidden))

||| A policy's tuples: every tuple (`g.allTuples`), or those meeting a predicate over the tuple, its joins and the
||| claims (`g.tuplesWhere`).
public export
data PolicyTuples : (0 h : RelHeading) -> Type where
  AllTuples : PolicyTuples h
  TuplesWhere : (Row (InPolicy h) h -> Expr (InPolicy h) TyBool) -> PolicyTuples h

export
allTuples : PolicyTuples h
allTuples = AllTuples

export
tuplesWhere : (Row (InPolicy h) h -> Expr (InPolicy h) TyBool) -> PolicyTuples h
tuplesWhere = TuplesWhere

policyTuplesDesc : DeclPath -> PolicyTuples h -> Outcome PolicyTuplesDesc
policyTuplesDesc _ AllTuples = Done PolicyAll
policyTuplesDesc at (TuplesWhere p) = mapOutcome PolicyWhere (exprDesc at (p PolicyRow))

policyTuplesUses : PolicyTuples h -> Uses
policyTuplesUses AllTuples = neutral
policyTuplesUses (TuplesWhere p) = uses (built (p PolicyRow))

||| A policy: one principal's rule for one operation on one relation, placed in its principal's layer.
public export
record Policy (0 sn : SchemaName) where
  constructor MkPolicyDecl
  policyDecl : Declared

policyOf : {q : QualName} -> Principal q -> Relation m h -> Uses -> (DeclPath -> Outcome PolicyRuleDesc) -> Policy (schema q)
policyOf p r u rule =
  let at = pathOf DeclPolicy (MkQualName (schema q) "") in
  MkPolicyDecl
    (MkDecl at (lift3 (\pn, rn, ru => NodePolicy (MkPolicy pn rn ru)) (principalName p) (relationName r) (rule at))
      (MkUses [] [] [relationQual r] <+> u))

||| `readPolicy Author Item (\r => [col r "id", col r "title"]) allTuples` (`g.readPolicy`): the tuples a principal may
||| read, and which of their attributes.
export
readPolicy :
  {q : QualName} -> Principal q -> Relation m h -> (Row (InTuple h) h -> Cols h (k :: ks)) ->
  {auto 0 _ : Distinct (k :: ks)} -> PolicyTuples h -> Policy (schema q)
readPolicy p r attrs visible =
  policyOf p r (policyTuplesUses visible) (\at => mapOutcome (RuleRead (colsNamesNE (attrs TupleRow))) (policyTuplesDesc at visible))

||| The tuples a principal may insert, into a base relation (`g.insertPolicy`).
export
insertPolicy : {q : QualName} -> Principal q -> Relation m h -> {auto 0 _ : Written m} -> PolicyTuples h -> Policy (schema q)
insertPolicy p r check = policyOf p r (policyTuplesUses check) (\at => mapOutcome RuleInsert (policyTuplesDesc at check))

||| The tuples a principal may update, of a mutable relation, from `using` into `check`, changing `attrs`
||| (`g.updatePolicy`).
export
updatePolicy :
  {q : QualName} -> Principal q -> Relation Mutable h -> (Row (InTuple h) h -> Cols h (k :: ks)) ->
  {auto 0 _ : Distinct (k :: ks)} -> PolicyTuples h -> PolicyTuples h -> Policy (schema q)
updatePolicy p r attrs visible check =
  policyOf p r (policyTuplesUses visible <+> policyTuplesUses check)
    (\at => lift2 (RuleUpdate (colsNamesNE (attrs TupleRow))) (policyTuplesDesc at visible) (policyTuplesDesc at check))

||| The tuples a principal may delete, of a mutable relation (`g.deletePolicy`).
export
deletePolicy : {q : QualName} -> Principal q -> Relation Mutable h -> PolicyTuples h -> Policy (schema q)
deletePolicy p r visible = policyOf p r (policyTuplesUses visible) (\at => mapOutcome RuleDelete (policyTuplesDesc at visible))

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
  [] => refuseAt at (NothingGiven "the principals of a login")
  (p :: rest) => Done (MkNonEmpty p rest))

||| `loginRole "web" Qti [author] 20 2000` (`g.loginRole`): its most connections and its calls' deadline in
||| milliseconds, each a positive safe integer by proof.
export
loginRole :
  {q : QualName} -> Layer (schema q) -> Names -> (connections, slaMillis : Integer) ->
  {auto 0 pool : isPositiveSafe connections = True} -> {auto 0 latency : isPositiveSafe slaMillis = True} -> LoginRole q
loginRole _ ps connections slaMillis {pool} {latency} =
  let at = pathOf DeclLoginRole q
      n = nameOf at "a login role" (name q) in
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
psqlLogin : {q : QualName} -> Layer (schema q) -> Names -> (connections : Integer) -> {auto 0 pool : isPositiveSafe connections = True}
         -> PsqlLogin q
psqlLogin _ ps connections {pool} =
  let at = pathOf DeclPsqlLogin q
      n = nameOf at "a psql login" (name q) in
  MkPsqlLoginDecl n
    (MkDecl at (lift2 (\nm, pns => NodePsqlLogin (MkPsqlLogin nm pns (MkPositiveInt connections pool))) n (principalNames at ps))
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
      (lift3 (\nm, qn, f => NodeWatch (MkWatch nm qn f)) (nameOf at "a watch" (name q)) (queryName qry)
        (safeOf at "the freshness of a watch" freshnessMillis))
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
  BooleanField : (name : String) -> (title : String) -> (description : String) -> ConfirmField
  TextField : (name : String) -> (title : String) -> (description : String) -> ConfirmField
  ChoiceField : (name : String) -> (title : String) -> (description : String) -> NonEmpty ConfirmOptionDesc -> ConfirmField

||| Whether a person confirms each call of a tool: no (`g.unconfirmed`), or by a form (`g.elicit`), which only a
||| write's tool takes.
public export
data Confirm : Program -> Type where
  Unconfirmed : Confirm p
  Elicit : (message : String) -> List ConfirmField -> Confirm (UpdateProgramOf u)

confirmDesc : DeclPath -> Confirm p -> Outcome ConfirmDesc
confirmDesc _ Unconfirmed = Done ConfirmNone
confirmDesc at (Elicit m fs) =
  andThen (gatherAll field fs) (\ds =>
    mapOutcome (const (ConfirmElicit m ds)) (distinctAttributes at (map fieldName fs)))
  where
    fieldName : ConfirmField -> String
    fieldName (BooleanField n _ _) = n
    fieldName (TextField n _ _) = n
    fieldName (ChoiceField n _ _ _) = n
    field : ConfirmField -> Outcome ConfirmFieldDesc
    field (BooleanField n t d) = mapOutcome (\x => FieldBoolean x t d) (nameOf at "a confirmation field" n)
    field (TextField n t d) = mapOutcome (\x => FieldText x t d) (nameOf at "a confirmation field" n)
    field (ChoiceField n t d os) =
      lift2 (\x, _ => FieldChoice x t d os) (nameOf at "a confirmation field" n)
        (distinctAttributes at (map value (neToList os)))

export
unconfirmed : Confirm p
unconfirmed = Unconfirmed

export
noView : ToolUiDesc
noView = UiNone

||| An MCP tool (`g.tool`): a program, its title, whether a person confirms each call, and the view it shows.
public export
data Tool : Type where
  MkTool' : (p : Program) -> (title : String) -> Confirm p -> ToolUiDesc -> Tool

export
tool : IsProgram a => (prog : a) -> (title : String) -> Confirm (programOf prog) -> ToolUiDesc -> Tool
tool prog = MkTool' (programOf prog)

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

||| `mcp "qti" Qti "QTI items" Web Author "..." appsReadAndWrite [tools] [sqlTools] []` (`g.mcp`): at least one tool.
export
mcp :
  {q : QualName} -> Layer (schema q) -> (title : String) -> LoginRole lr -> Principal ps ->
  (description : String) -> Apps -> List Tool -> List SqlTool -> List McpResourceDesc -> Endpoint q
mcp _ title lr p description apps tools sqlTools resources =
  let at = pathOf DeclEndpoint q
      sqlToolDesc = \(MkSqlTool' l b ok a) => lift2 (\ln, an => MkSqlTool ln (MkPositiveInt b ok) an) (psqlLoginName l) (programName a)
      toolDesc = \(MkTool' prog ti c ui) => lift2 (\pn, cd => MkTool pn ti cd ui) (programNameOf prog) (confirmDesc at c)
      built = case tools of
                [] => refuseAt at (NothingGiven "the tools of an MCP endpoint")
                (t :: rest) => gatherNE toolDesc (MkNonEmpty t rest) in
  MkEndpointDecl
    (MkDecl at
      (Done (\nm, l, pr, ts, qs => NodeEndpoint (EndpointMcp nm title l pr description apps ts qs resources))
        <**> nameOf at "an endpoint" (name q) <**> loginRoleName lr <**> principalName p <**> built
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
routeDesc (GetRoute path q) = mapOutcome (MkRoute MethodGet path) (queryName q)
routeDesc (PostRoute path prog) = mapOutcome (MkRoute MethodPost path) (programNameOf prog)

||| `http "api" Shop Web Buyer [get "/orders" myOrders]` (`g.http`): at least one route.
export
http : {q : QualName} -> Layer (schema q) -> LoginRole lr -> Principal ps -> List Route -> Endpoint q
http _ lr p routes =
  let at = pathOf DeclEndpoint q
      built = case routes of
                [] => refuseAt at (NothingGiven "the routes of an HTTP endpoint")
                (r :: rest) => gatherNE routeDesc (MkNonEmpty r rest) in
  MkEndpointDecl
    (MkDecl at
      (Done (\nm, l, pr, rs => NodeEndpoint (EndpointHttp nm l pr rs))
        <**> nameOf at "an endpoint" (name q) <**> loginRoleName lr <**> principalName p <**> built)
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
