||| The Idris API's access declarations: claims declarations, policies (an authorization view of one relation for one
||| principal and operation), principals, login roles, and the HTTP and MCP endpoints that serve a principal's programs.
||| The engine proves every program a principal names inside its policies; these constructors only state them.
module Grizzle.Edsl.Access

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Edsl.Macro
import Grizzle.Edsl.Type
import Grizzle.Edsl.Expr
import Grizzle.Edsl.Schema
import Grizzle.Edsl.Query
import Grizzle.Edsl.Write

%default total

||| `claims SessionH Qti (refinementType UserId &&: NoTypes) (SourceToken AtPayload)`: a claims record whose attributes are the
||| heading's, typed.
export
claims :
  (ch : Heading) -> Layer (schema (headingRelation ch)) -> TypeSpecs (headingAttributes ch) -> ClaimsSourceDesc ->
  Claims (schema (headingRelation ch)) ch
claims ch _ types source =
  let q = headingRelation ch
      at = MkDeclPath DeclClaims q
      n = nameOf at "a claims declaration" (name q) in
  MkClaimsDecl n (lift2 (\nm, as => MkClaims nm as source) n (nonEmptyAttributes at "the attributes of a claims record" types))

-- ---------------------------------------------------------------------------------------------------------------
-- Principals and policies

||| A query a principal may run, or a relation it may read, of any layer the principal's layer reaches (the engine checks
||| the reach): its name, as the description names it.
public export
data Readable : Type where
  ReadsQuery : Query sn p h c -> Readable
  ReadsRelation : Relation sn wm su h -> Readable

readableName : Readable -> Outcome Name
readableName (ReadsQuery q) = queryName q
readableName (ReadsRelation r) = relationName r

||| A derived relation a principal may read beyond its policies' views, guarded or interactive.
public export
data Release : Type where
  ReleaseOf : Relation sn Derived su h -> ReleaseKind -> Release

releaseDesc : Release -> Outcome ReleaseDesc
releaseDesc (ReleaseOf r k) = mapOutcome (\n => MkRelease n k) (relationName r)

||| A claims record a principal reads (a principal reading none is anonymous).
public export
data PrincipalClaims : Type where
  ReadsClaims : Claims sn ch -> PrincipalClaims

principalClaimsName : PrincipalClaims -> Outcome Name
principalClaimsName (ReadsClaims c) = claimsName c

||| A principal of a layer.
public export
record Principal (0 sn : SchemaName) where
  constructor MkPrincipalDecl
  principalName : Outcome Name
  principalDesc : Outcome PrincipalDesc

||| An update program a principal may run.
public export
data Updates : Type where
  MkUpdates : UpdateProgram sn p -> Updates

||| `principal Qti "author" [ReadsClaims Session] [ReadsQuery itemsByStandard] [MkUpdates align] [] []`.
export
principal :
  {sn : SchemaName} -> Layer sn -> String -> List PrincipalClaims -> List Readable -> List Updates ->
  List Release -> List Readable -> Principal sn
principal _ s cl reads updates releases hidden =
  let at = MkDeclPath DeclPrincipal (MkQualName sn s)
      n = nameOf at "a principal" s in
  MkPrincipalDecl n
    (lift3 (\nm, c, (rs, (us, (rel, hid))) => MkPrincipal nm c rs us rel hid) n (gatherAll principalClaimsName cl)
      (both (gatherAll readableName reads)
        (both (gatherAll (\(MkUpdates u) => programName u) updates)
          (both (gatherAll releaseDesc releases) (gatherAll readableName hidden)))))

||| A policy's tuples: every tuple, or those meeting a predicate over the tuple and the principal's claims.
public export
data PolicyTuples : (0 h : Heading) -> Type where
  AllTuples : PolicyTuples h
  TuplesWhere : Expr (InPolicy h) TyBool -> PolicyTuples h

tuplesDesc : PolicyTuples h -> Outcome PolicyTuplesDesc
tuplesDesc AllTuples = Done PolicyAll
tuplesDesc (TuplesWhere e) = mapOutcome PolicyWhere (exprDesc e)

||| A policy of a layer: an authorization view of one relation for one principal and operation.
public export
record Policy (0 sn : SchemaName) where
  constructor MkPolicyDecl
  policyDesc : Outcome PolicyDesc

policy : Principal ps -> Relation rs wm su h -> Outcome PolicyRuleDesc -> Policy sn
policy p r rule = MkPolicyDecl (lift3 MkPolicy (principalName p) (relationName r) rule)

||| The tuples a principal may read, and which of their attributes; declared on layer `sn`, its principal and relation
||| of any layer `sn` reaches (the engine checks the reach).
export
readPolicy : Layer sn -> Principal ps -> Relation rs wm su h -> ColSet h names -> PolicyTuples h -> Policy sn
readPolicy _ p r attrs visible = policy p r (mapOutcome (RuleRead (colSetNames attrs)) (tuplesDesc visible))

||| The tuples a principal may insert (into a base relation).
export
insertPolicy : Layer sn -> Principal ps -> Relation rs wm su h -> (0 _ : Inserts wm) -> PolicyTuples h -> Policy sn
insertPolicy _ p r _ admitted = policy p r (mapOutcome RuleInsert (tuplesDesc admitted))

||| The tuples a principal may update (from `visible`, into `admitted`), and the attributes it may change.
export
updatePolicy :
  Layer sn -> Principal ps -> Relation rs Mutable su h -> ColSet h names -> PolicyTuples h -> PolicyTuples h -> Policy sn
updatePolicy _ p r attrs visible admitted = policy p r (lift2 (RuleUpdate (colSetNames attrs)) (tuplesDesc visible) (tuplesDesc admitted))

||| The tuples a principal may delete.
export
deletePolicy : Layer sn -> Principal ps -> Relation rs Mutable su h -> PolicyTuples h -> Policy sn
deletePolicy _ p r visible = policy p r (mapOutcome RuleDelete (tuplesDesc visible))

-- ---------------------------------------------------------------------------------------------------------------
-- Login roles and endpoints

||| A login role of a layer: the principals it may take, its connection budget and its calls' SLA.
public export
record LoginRole (0 sn : SchemaName) where
  constructor MkLoginRoleDecl
  loginRoleName : Outcome Name
  loginRoleDesc : Outcome LoginRoleDesc

||| A principal of any layer, for a login role's list.
public export
data AnyPrincipal : Type where
  MkAnyPrincipal : Principal ps -> AnyPrincipal

anyPrincipalName : AnyPrincipal -> Outcome Name
anyPrincipalName (MkAnyPrincipal p) = principalName p

export
loginRole : {sn : SchemaName} -> Layer sn -> String -> NonEmpty AnyPrincipal ->
            (connections, slaMillis : Integer) ->
            {auto 0 pool : isPositiveSafe connections = True} ->
            {auto 0 latency : isPositiveSafe slaMillis = True} -> LoginRole sn
loginRole _ s ps connections slaMillis {pool} {latency} =
  let n = nameOf (MkDeclPath DeclLoginRole (MkQualName sn s)) "a login role" s in
  MkLoginRoleDecl n (mapOutcome (\(nm, pns) => MkLoginRole nm pns
                       (MkPositiveInt connections pool) (MkPositiveInt slaMillis latency))
                       (both n (gatherNE anyPrincipalName ps)))

||| A program an endpoint runs: a query or an update program.
public export
data Program : Type where
  QueryProgram : Query sn p h c -> Program
  UpdateProgramOf : UpdateProgram sn p -> Program

programNameOf : Program -> Outcome Name
programNameOf (QueryProgram q) = queryName q
programNameOf (UpdateProgramOf u) = programName u

||| A field a confirmation form asks, by its name, title and description: a yes or no, a text, or one of its options.
public export
data ConfirmField : Type where
  BooleanField : (name : String) -> (title : String) -> (description : String) -> ConfirmField
  TextField : (name : String) -> (title : String) -> (description : String) -> ConfirmField
  ChoiceField : (name : String) -> (title : String) -> (description : String) -> NonEmpty ConfirmOptionDesc ->
                ConfirmField

||| Whether a person confirms each call of a tool: no, or by a form stating a message and asking its fields in order.
public export
data Confirm : Type where
  Unconfirmed : Confirm
  Elicit : (message : String) -> List ConfirmField -> Confirm

confirmDesc : DeclPath -> Confirm -> Outcome ConfirmDesc
confirmDesc _ Unconfirmed = Done ConfirmNone
confirmDesc at (Elicit m fs) = mapOutcome (ConfirmElicit m) (gatherAll field fs)
  where
    field : ConfirmField -> Outcome ConfirmFieldDesc
    field (BooleanField n t d) = mapOutcome (\x => FieldBoolean x t d) (nameOf at "a confirmation field" n)
    field (TextField n t d) = mapOutcome (\x => FieldText x t d) (nameOf at "a confirmation field" n)
    field (ChoiceField n t d os) = mapOutcome (\x => FieldChoice x t d os) (nameOf at "a confirmation field" n)

||| An MCP tool: a program, its title, whether a person confirms each call, and the view it shows.
public export
data Tool : Type where
  MkToolOf : Program -> (title : String) -> Confirm -> ToolUiDesc -> Tool

||| An HTTP route: a path and a program; a GET runs a query, a POST any program.
public export
data Route : Type where
  GetRoute : String -> Query sn p h c -> Route
  PostRoute : String -> Program -> Route

routeDesc : Route -> Outcome RouteDesc
routeDesc (GetRoute path q) = mapOutcome (MkRoute MethodGet path) (queryName q)
routeDesc (PostRoute path prog) = mapOutcome (MkRoute MethodPost path) (programNameOf prog)

||| An endpoint of a layer.
public export
record Endpoint (0 sn : SchemaName) where
  constructor MkEndpointDecl
  endpointDesc : Outcome EndpointDesc

||| An MCP endpoint serving `tools` (and `resources`) to `principal` through `loginRole`.
export
mcp :
  {sn : SchemaName} -> Layer sn -> String -> (title : String) -> LoginRole lr -> Principal ps -> (description : String) ->
  Apps -> NonEmpty Tool -> List McpResourceDesc -> Endpoint sn
mcp _ s title lr p description apps tools resources =
  let at = MkDeclPath DeclEndpoint (MkQualName sn s) in
  MkEndpointDecl
    (lift3 (\nm, (l, pr), ts => EndpointMcp nm title l pr description apps ts resources)
      (nameOf at "an endpoint" s) (both (loginRoleName lr) (principalName p))
      (gatherNE (\(MkToolOf prog ti c ui) => lift2 (\pn, cd => MkTool pn ti cd ui) (programNameOf prog) (confirmDesc at c)) tools))

||| An HTTP endpoint serving `routes` to `principal` through `loginRole`.
export
http :
  {sn : SchemaName} -> Layer sn -> String -> LoginRole lr -> Principal ps -> NonEmpty Route -> Endpoint sn
http _ s lr p routes =
  let at = MkDeclPath DeclEndpoint (MkQualName sn s) in
  MkEndpointDecl
    (lift3 (\nm, (l, pr), rs => EndpointHttp nm l pr rs)
      (nameOf at "an endpoint" s) (both (loginRoleName lr) (principalName p))
      (gatherNE routeDesc routes))
