||| The policy checker: each policy of a checked schema well formed, each principal's claims, reads and updates
||| declared, then each endpoint's bindings against the admitted programs; every refusal gathered at its node's path.
|||
||| A policy names a declared principal and relation, attributes its relation holds (an update's caller-written), an
||| operation its relation admits, at most one policy a (principal, relation, operation); a principal's claims are
||| declared, its reads name queries or relations and its updates update programs. A policy's predicate is resolved
||| into a view by Grizzle.Access.Views (which refuses one outside that subset at the policy's node), once the
||| predicate is logical IR. A release, a hidden read and an endpoint are refused NotImplemented at their nodes, so
||| PolicyWellFormed claims only what was decided. The access proofs of programs are Grizzle.Access's.
module Grizzle.Check.Access

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Check.Schema
import Grizzle.Check.Program

%default total

refuseAt : JsonPath -> RefusalKind -> Refusal
refuseAt p k = MkRefusal (InDescription p) k

notYet : JsonPath -> String -> List Refusal
notYet p what = [refuseAt p (NotImplemented what)]

indexed : List a -> List (Nat, a)
indexed = go 0
  where
    go : Nat -> List a -> List (Nat, a)
    go _ [] = []
    go n (x :: xs) = (n, x) :: go (S n) xs

layersOf : CheckedSchema -> List (Nat, SchemaDesc)
layersOf c = indexed (neToList (checkedDesc c).schemas)

allPrincipals : CheckedSchema -> List PrincipalDesc
allPrincipals c = concatMap (\(_, s) => s.principals) (layersOf c)

isPrincipal : CheckedSchema -> Name -> Bool
isPrincipal c n = isFound (findFirst (\p => p.name == n) (allPrincipals c))

isClaims : CheckedSchema -> Name -> Bool
isClaims c n = isFound (firstFound (\(_, s) => findFirst (\k => k.name == n) s.claims) (layersOf c))

opOf : PolicyRuleDesc -> Op
opOf (RuleRead _ _) = Read
opOf (RuleInsert _) = Insert
opOf (RuleUpdate _ _ _) = Update
opOf (RuleDelete _) = Delete

-- Which predicates a view admits is decided where it is logical IR (Grizzle.Access.Views).
tuplesRefusals : JsonPath -> PolicyTuplesDesc -> List Refusal
tuplesRefusals _ _ = []

attributesRefusals : QualName -> List String -> JsonPath -> List (Nat, Name) -> List Refusal
attributesRefusals rel heading p =
  concatMap (\(j, a) => if elem a.text heading then [] else [refuseAt (p ++ [AtIndex j]) (UnknownAttribute rel a.text NoNearest)])

policyRefusals : CheckedSchema -> JsonPath -> PolicyDesc -> List Refusal
policyRefusals c p pol =
  (if isPrincipal c pol.principal then []
   else [refuseAt (p ++ [AtKey "principal"]) (UnknownDeclaration DeclPrincipal pol.principal.text NoNearest)])
  ++ case relationNamed c pol.relation.text of
       Missing => [refuseAt (p ++ [AtKey "relation"]) (UnknownDeclaration DeclRelation pol.relation.text NoNearest)]
       Found (rel, r) =>
         let heading = map fst (headingOf r)
             rp = p ++ [AtKey "rule"]
             mutable = case r.definition of
               DefinitionBase (WriteMutable _) _ => True
               _ => False
             callerWritten = case r.definition of
               DefinitionBase _ attrs => map (.name.text) (filter (\a => case a.writing of { WritingCaller => True; _ => False }) (neToList attrs))
               DefinitionDerived _ _ => []
             notMutable = [refuseAt (p ++ [AtKey "relation"]) (RelationNotMutable rel)]
         in case pol.rule of
              RuleUpdate _ _ _ => if mutable then policyRule rel heading callerWritten rp pol.rule else notMutable
              RuleDelete _ => if mutable then policyRule rel heading callerWritten rp pol.rule else notMutable
              RuleInsert _ => case r.definition of
                DefinitionDerived _ _ => notMutable
                _ => policyRule rel heading callerWritten rp pol.rule
              RuleRead _ _ => policyRule rel heading callerWritten rp pol.rule
  where
    policyRule : QualName -> List String -> List String -> JsonPath -> PolicyRuleDesc -> List Refusal
    policyRule rel heading callerWritten rp rule =
            case rule of
              RuleRead as u => attributesRefusals rel heading (rp ++ [AtKey "attributes"]) (indexed (neToList as))
                               ++ tuplesRefusals (rp ++ [AtKey "using"]) u
              RuleInsert k => tuplesRefusals (rp ++ [AtKey "check"]) k
              RuleUpdate as u k => attributesRefusals rel heading (rp ++ [AtKey "attributes"]) (indexed (neToList as))
                                   ++ concatMap (\(j, a) => if andB (elem a.text heading) (not (elem a.text callerWritten))
                                                              then [refuseAt (rp ++ [AtKey "attributes", AtIndex j]) (AttributeNotCallerWritten rel a.text)]
                                                              else []) (indexed (neToList as))
                                   ++ tuplesRefusals (rp ++ [AtKey "using"]) u ++ tuplesRefusals (rp ++ [AtKey "check"]) k
              RuleDelete u => tuplesRefusals (rp ++ [AtKey "using"]) u

-- A second policy of one (principal, relation, operation), refused at the later one.
policyTwice : List (JsonPath, SchemaName, PolicyDesc) -> List Refusal
policyTwice ps = go [] ps
  where
    same : PolicyDesc -> PolicyDesc -> Bool
    same a b = andB (a.principal == b.principal) (andB (a.relation == b.relation) (opOf a.rule == opOf b.rule))

    go : List (JsonPath, SchemaName, PolicyDesc) -> List (JsonPath, SchemaName, PolicyDesc) -> List Refusal
    go _ [] = []
    go seen ((p, l, x) :: rest) = case findFirst (\(_, _, y) => same x y) seen of
      Found (_, first, _) =>
        refuseAt p (DeclaredTwice DeclPolicy (MkQualName l (x.principal.text ++ " on " ++ x.relation.text)) first)
          :: go seen rest
      Missing => go ((p, l, x) :: seen) rest

principalRefusals : CheckedSchema -> JsonPath -> PrincipalDesc -> List Refusal
principalRefusals c p pr =
  concatMap (\(j, n) => if isClaims c n then []
                        else [refuseAt (p ++ [AtKey "claims", AtIndex j]) (UnknownDeclaration DeclClaims n.text NoNearest)])
            (indexed pr.claims)
  ++ concatMap (\(j, n) => if orB (isDeclared c DeclQuery n.text) (isDeclared c DeclRelation n.text) then []
                           else [refuseAt (p ++ [AtKey "reads", AtIndex j]) (UnknownDeclaration DeclQuery n.text NoNearest)])
               (indexed pr.reads)
  ++ concatMap (\(j, n) => if isDeclared c DeclUpdateProgram n.text then []
                           else [refuseAt (p ++ [AtKey "updates", AtIndex j]) (UnknownDeclaration DeclUpdateProgram n.text NoNearest)])
               (indexed pr.updates)
  ++ (if null pr.releases then [] else notYet (p ++ [AtKey "releases"]) "a release")
  ++ (if null pr.hiddenReads then [] else notYet (p ++ [AtKey "hiddenReads"]) "a hidden read")

loginRefusals : CheckedSchema -> JsonPath -> LoginRoleDesc -> List Refusal
loginRefusals c p l =
  concatMap (\(j, n) => if isPrincipal c n then []
                        else [refuseAt (p ++ [AtKey "principals", AtIndex j]) (UnknownDeclaration DeclPrincipal n.text NoNearest)])
            (indexed (neToList l.principals))

||| Proof that every policy of the schema is well formed. Decided only by checkPolicies.
export
data PolicyWellFormed : SemanticDesc -> Type where
  MkPolicyWellFormed : PolicyWellFormed d

||| A schema whose policies, principals and login roles are decided well formed.
export
record CheckedPolicies where
  constructor MkCheckedPolicies
  schema : CheckedSchema
  0 wellFormed : PolicyWellFormed (checkedDesc schema)

layerPolicies : CheckedSchema -> List (JsonPath, SchemaName, PolicyDesc)
layerPolicies c = concatMap (\(i, s) => map (\(j, x) => ([AtKey "schemas", AtIndex i, AtKey "policies", AtIndex j], MkSchemaName s.name.text, x))
                                            (indexed s.policies)) (layersOf c)

||| Every policy refusal of the schema, or its checked policies. Reads the schema alone, so it runs beside
||| admitPrograms.
export
checkPolicies : CheckedSchema -> Outcome CheckedPolicies
checkPolicies c =
  let ps = layerPolicies c
      refusals =
        concatMap (\(p, _, x) => policyRefusals c p x) ps
        ++ policyTwice ps
        ++ concatMap (\(i, s) => concatMap (\(j, x) => principalRefusals c [AtKey "schemas", AtIndex i, AtKey "principals", AtIndex j] x)
                                           (indexed s.principals)) (layersOf c)
        ++ concatMap (\(i, s) => concatMap (\(j, x) => loginRefusals c [AtKey "schemas", AtIndex i, AtKey "loginRoles", AtIndex j] x)
                                           (indexed s.loginRoles)) (layersOf c)
  in case refusals of
       (x :: xs) => Refused (MkNonEmpty x xs)
       [] => Done (MkCheckedPolicies c MkPolicyWellFormed)

||| The principals the schema declares.
export
policyRoles : CheckedPolicies -> List DeclPath
policyRoles cp =
  concatMap (\(_, s) => map (\x => MkDeclPath DeclPrincipal (MkQualName (MkSchemaName s.name.text) x.name.text)) s.principals)
            (layersOf cp.schema)

||| Whether a constraint's refusals may disclose a tuple its caller cannot read, as its declaration states.
export
disclosureOf : CheckedPolicies -> DeclPath -> Disclosure
disclosureOf cp (MkDeclPath DeclConstraint q) =
  case firstFound (\(_, s) => if s.name.text == q.schema.schemaText
                                then findFirst (\k => k.name.text == q.name) s.constraints
                                else Missing) (layersOf cp.schema) of
    Found k => k.disclosure
    Missing => Hidden
disclosureOf _ _ = Hidden

-- ---------------------------------------------------------------------------------------------------------------
-- Endpoints

||| How an endpoint reaches a program: an HTTP route; an MCP tool its apps may call (a plain tool, or one whose view's
||| visibility holds `app`, as the edge reads it); an MCP tool only the model may call.
public export
data EndpointUse = RouteUse | AppTool | ModelTool

||| An endpoint's kind: HTTP routes, or MCP tools with what its apps may call.
public export
data EndpointKind : Type where
  HttpEndpoint : EndpointKind
  McpEndpoint : Apps -> EndpointKind

||| One program an endpoint serves, by the program's path, and how the endpoint reaches it.
public export
record EndpointMember where
  constructor MkEndpointMember
  memberProgram : DeclPath
  memberUse : EndpointUse

||| An endpoint whose bindings are decided: its principal is declared and held by its login role, and every program it
||| serves is one that principal serves. Built by checkBindings alone.
export
record CheckedEndpoint where
  constructor MkCheckedEndpoint
  endpointPath : DeclPath
  endpointAt : JsonPath
  endpointPrincipal : DeclPath
  endpointKind : EndpointKind
  endpointMembers : NonEmpty EndpointMember

export
checkedEndpointPath : CheckedEndpoint -> DeclPath
checkedEndpointPath = endpointPath

export
checkedEndpointAt : CheckedEndpoint -> JsonPath
checkedEndpointAt = endpointAt

export
checkedEndpointPrincipal : CheckedEndpoint -> DeclPath
checkedEndpointPrincipal = endpointPrincipal

export
checkedEndpointKind : CheckedEndpoint -> EndpointKind
checkedEndpointKind = endpointKind

export
checkedEndpointMembers : CheckedEndpoint -> NonEmpty EndpointMember
checkedEndpointMembers = endpointMembers

||| The endpoints' bindings decided against the admitted programs.
export
record CheckedBindings where
  constructor MkCheckedBindings
  policies : CheckedPolicies
  programs : AdmittedPrograms
  endpoints : List CheckedEndpoint

||| The checked endpoints.
export
bindingEndpoints : CheckedBindings -> List CheckedEndpoint
bindingEndpoints = endpoints

-- A program by name: a query or an update program of some layer, with its path.
programPathOf : CheckedSchema -> Name -> Lookup DeclPath
programPathOf c n =
  firstFound (\(_, s) =>
    let layer = MkSchemaName s.name.text in
    case findFirst (\q => q.name == n) s.queries of
      Found _ => Found (MkDeclPath DeclQuery (MkQualName layer n.text))
      Missing => case findFirst (\u => u.name == n) s.updatePrograms of
        Found _ => Found (MkDeclPath DeclUpdateProgram (MkQualName layer n.text))
        Missing => Missing) (layersOf c)

-- A principal by name, with its layer.
principalNamed : CheckedSchema -> Name -> Lookup (SchemaName, PrincipalDesc)
principalNamed c n =
  firstFound (\(_, s) => mapLookup (\pr => (MkSchemaName s.name.text, pr)) (findFirst (\p => p.name == n) s.principals))
             (layersOf c)

-- A login role by name, with its layer.
loginNamed : CheckedSchema -> Name -> Lookup (SchemaName, LoginRoleDesc)
loginNamed c n =
  firstFound (\(_, s) => mapLookup (\l => (MkSchemaName s.name.text, l)) (findFirst (\l => l.name == n) s.loginRoles))
             (layersOf c)

toolUse : ToolUiDesc -> EndpointUse
toolUse UiNone = AppTool
toolUse (UiApp _ VisibleModel) = ModelTool
toolUse (UiApp _ _) = AppTool
toolUse (UiViewless VisibleModel) = ModelTool
toolUse (UiViewless _) = AppTool

-- One endpoint checked, or its refusals: the principal declared and held by its login role, every program declared
-- and one the principal reads or updates.
checkEndpoint : CheckedSchema -> SchemaName -> JsonPath -> EndpointDesc -> Either (List Refusal) CheckedEndpoint
checkEndpoint c layer at e =
  let (name, loginRole, principal, kind, calls) = parts e
      epath = MkDeclPath DeclEndpoint (MkQualName layer name.text) in
  case principalNamed c principal of
    Missing => Left [refuseAt (at ++ [AtKey "principal"]) (UnknownDeclaration DeclPrincipal principal.text NoNearest)]
    Found (pl, pr) =>
      let ppath = MkDeclPath DeclPrincipal (MkQualName pl principal.text)
          loginRefusals = case loginNamed c loginRole of
            Missing => [refuseAt (at ++ [AtKey "loginRole"]) (UnknownDeclaration DeclLoginRole loginRole.text NoNearest)]
            Found (ll, l) => if any (\x => x == principal) (neToList l.principals) then []
                             else [refuseAt (at ++ [AtKey "loginRole"])
                                     (EndpointPrincipalNotInLogin epath ppath (MkDeclPath DeclLoginRole (MkQualName ll loginRole.text)))]
          callable = pr.reads ++ pr.updates
          member : (JsonPath, Name, EndpointUse) -> Either (List Refusal) EndpointMember
          member (p, n, use) = case programPathOf c n of
            Missing => Left [refuseAt p (UnknownDeclaration DeclQuery n.text NoNearest)]
            Found prog => if any (\x => x == n) callable then Right (MkEndpointMember prog use)
                          else Left [refuseAt p (EndpointProgramOutsidePrincipal epath ppath prog)]
          results = map member (neToList calls)
          bad = loginRefusals ++ concatMap (\r => case r of { Left rs => rs; Right _ => [] }) results
          good = concatMap (\r => case r of { Left _ => []; Right m => [m] }) results in
      case (bad, good) of
        ([], g :: gs) => Right (MkCheckedEndpoint epath at ppath kind (MkNonEmpty g gs))
        ([], []) => Left [refuseAt at (NotImplemented "an endpoint with no route or tool")]
        (b, _) => Left b
  where
    indexedNE : NonEmpty x -> NonEmpty (Nat, x)
    indexedNE (MkNonEmpty y ys) = MkNonEmpty (0, y) (indexed' 1 ys)
      where
        indexed' : Nat -> List x -> List (Nat, x)
        indexed' _ [] = []
        indexed' n (z :: zs) = (n, z) :: indexed' (S n) zs
    parts : EndpointDesc -> (Name, Name, Name, EndpointKind, NonEmpty (JsonPath, Name, EndpointUse))
    parts (EndpointHttp n lr pr routes) =
      (n, lr, pr, HttpEndpoint, neMap (\(j, r) => (at ++ [AtKey "routes", AtIndex j, AtKey "program"], r.program, RouteUse)) (indexedNE routes))
    parts (EndpointMcp n _ lr pr _ apps tools _) =
      (n, lr, pr, McpEndpoint apps, neMap (\(j, t) => (at ++ [AtKey "tools", AtIndex j, AtKey "program"], t.program, toolUse t.ui)) (indexedNE tools))

||| Every endpoint checked, or every binding refusal gathered.
export
checkBindings : CheckedPolicies -> AdmittedPrograms -> Outcome CheckedBindings
checkBindings cp ap =
  let results = concatMap (\(i, s) => map (\(j, e) => checkEndpoint cp.schema (MkSchemaName s.name.text)
                                                        [AtKey "schemas", AtIndex i, AtKey "endpoints", AtIndex j] e)
                                         (indexed s.endpoints)) (layersOf cp.schema)
      refusals = concatMap (\r => case r of { Left rs => rs; Right _ => [] }) results
      checked = concatMap (\r => case r of { Left _ => []; Right x => [x] }) results in
  case refusals of
       (x :: xs) => Refused (MkNonEmpty x xs)
       [] => Done (MkCheckedBindings cp ap checked)
