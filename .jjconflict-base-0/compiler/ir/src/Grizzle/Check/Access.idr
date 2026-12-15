<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The policy and binding checkers, over N-SCHEMA's one checked catalogue (Check.Catalogue). Each
||| policy of the one CheckedSchema s is checked once into a Policy s p r, indexed by its principal and the relation whose
||| rows it states (rows alone: the operations are the served programs'), each scope rule into a Scope s p, each opened
||| layer into an Opened s; each principal is bound once to each admitted program it reads or
||| calls (one program, many bindings), the program's claims among the principal's; each endpoint is checked against
||| those bindings. The description's policy and endpoint nodes are read only here, at admission, with the Admission s
||| checkInstallation holds; nothing built here holds a node.
module Grizzle.Check.Access

import Data.List
import Data.List.Elem
import Decidable.Equality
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
import Grizzle.Desc.Ast
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Roster
import Grizzle.Schema.Env
import Grizzle.Check.Resolve
import Grizzle.Check.Catalogue
import Grizzle.Check.Schema
import Grizzle.Check.Program
import Grizzle.Logical.Write
import Grizzle.Logical.Program
import Grizzle.Logical.Claim
import Data.Fin
import public Grizzle.Check.Claims

%default total

-- Whether a decision is yes.
decided : Dec a -> Bool
decided (Yes _) = True
decided (No _) = False

refuseAt : JsonPath -> RefusalKind -> Refusal
refuseAt p k = MkRefusal (InDescription p) k

refused : List Refusal -> Outcome a -> Outcome a
refused [] o = o
refused (r :: rs) _ = Refused (MkNonEmpty r rs)

-- One NonEmpty's every element checked, every refusal gathered.
gatherNE : (a -> Outcome b) -> NonEmpty a -> Outcome (NonEmpty b)
gatherNE f (MkNonEmpty x xs) = mapOutcome (\(y, ys) => MkNonEmpty y ys) (both (f x) (gatherAll f xs))

-- Each element with its position.
numberedList : List x -> List (Nat, x)
numberedList ys = zip [0 .. length ys] ys

-- Each element with its position.
numbered : NonEmpty x -> NonEmpty (Nat, x)
numbered (MkNonEmpty y ys) = MkNonEmpty (0, y) (zip [1 .. length ys] ys)

-- ---------------------------------------------------------------------------------------------------------------
-- Policies

||| A policy's row condition: every row, or a condition over the relation's row and the claims its principal p holds.
||| Its constructors are private: checkPolicies alone builds one, so the claims a CheckedRows s p r reads are HeldClaims
||| of that same p (each leaf resolved by Check.Claims.heldBy at admission), never another principal's.
export
data CheckedRows : (s : CheckedSchema) -> Decl (envOf s) KPrincipal -> Decl (envOf s) KRelation -> Type where
  EveryRow : CheckedRows s p r
  ||| STUB (its predicate's typing): held at its node with the claims it reads until N-CONSTR's Logical.Typing types it
  ||| here, once; Logical.Build types it today, reading exactly these claims (Check.Claims.heldTermClaims).
  RowsWhere : (at : JsonPath) -> ExprDesc -> List (HeldClaim s p) -> CheckedRows s p r

||| A CheckedRows as its readers take it apart (they cannot build one).
public export
data RowsView : (s : CheckedSchema) -> Decl (envOf s) KPrincipal -> Type where
  AllOf : RowsView s p
  Restricted : (at : JsonPath) -> ExprDesc -> (claims : List (HeldClaim s p)) -> RowsView s p

export
rowsView : CheckedRows s p r -> RowsView s p
rowsView EveryRow = AllOf
rowsView (RowsWhere at e hs) = Restricted at e hs

||| One checked policy: the rows of r its principal p reaches, for every operation its programs make, at its node. It
||| states rows alone: the operations and attributes p's roles hold are derived from the programs p's logins serve.
||| Built by checkPolicies alone.
export
record Policy (s : CheckedSchema) (p : Decl (envOf s) KPrincipal) (r : Decl (envOf s) KRelation) where
  constructor MkPolicy
  rows : CheckedRows s p r
  at : JsonPath

export
policyRows : Policy s p r -> CheckedRows s p r
policyRows = (.rows)

||| The policy's node (a dead policy is refused there).
export
policyAt : Policy s p r -> JsonPath
policyAt = (.at)

||| A policy with its indices.
public export
record SomePolicy (s : CheckedSchema) where
  constructor MkSomePolicy
  principal : Decl (envOf s) KPrincipal
  relation : Decl (envOf s) KRelation
  policy : Policy s principal relation

||| How a checked scope's claim reaches its refinement's values: the claim is the value, or a mapping relation gives it,
||| its source column the mapping's whole key (proved, erased), so one claim reaches one value.
public export
data CheckedThrough : CheckedSchema -> Type where
  ClaimDirect : CheckedThrough s
  MappedBy : (m : Decl (envOf s) KRelation) -> (source : Column s m) -> (target : Column s m)
                -> (0 isKey : map Catalogue.columnPos (neToList (primaryKey s m)) = [columnPos source]) -> CheckedThrough s

||| One checked scope rule of p: every base relation with an attribute of `refinement` is reached only in its rows whose
||| every such attribute equals the claim (through the mapping, if any). Built by checkPolicies alone.
export
record Scope (s : CheckedSchema) (p : Decl (envOf s) KPrincipal) where
  constructor MkScope
  refinement : Decl (envOf s) KRefinement
  claim : HeldClaim s p
  through : CheckedThrough s
  at : JsonPath

export
scopeRefinement : Scope s p -> Decl (envOf s) KRefinement
scopeRefinement = (.refinement)

export
scopeClaim : Scope s p -> HeldClaim s p
scopeClaim = (.claim)

export
scopeThrough : Scope s p -> CheckedThrough s
scopeThrough = (.through)

export
scopeAt : Scope s p -> JsonPath
scopeAt = (.at)

public export
record SomeScope (s : CheckedSchema) where
  constructor MkSomeScope
  principal : Decl (envOf s) KPrincipal
  scope : Scope s principal

||| A layer a principal opens: a relation of it that p's programs touch, and no scope or policy of p covers, is reached
||| at every tuple.
public export
record Opened (s : CheckedSchema) where
  constructor MkOpened
  principal : Decl (envOf s) KPrincipal
  layer : SchemaName
  at : JsonPath

||| Every policy, scope rule and opened layer of s checked: at most one policy a (principal, relation) and one scope a
||| (principal, refinement); no policy and no opened layer over a relation a scope of its principal covers.
export
record CheckedPolicies (s : CheckedSchema) where
  constructor MkCheckedPolicies
  all : List (SomePolicy s)
  scopes : List (SomeScope s)
  opened : List (Opened s)

export
policies : CheckedPolicies s -> List (SomePolicy s)
policies = (.all)

export
scopeRules : CheckedPolicies s -> List (SomeScope s)
scopeRules = (.scopes)

export
openedLayers : CheckedPolicies s -> List (Opened s)
openedLayers = (.opened)

||| The policy of exactly (p, r), its type stating which.
export
policyFor : CheckedPolicies s -> (p : Decl (envOf s) KPrincipal) -> (r : Decl (envOf s) KRelation) -> Lookup (Policy s p r)
policyFor cp p r = go cp.all
  where
    go : List (SomePolicy s) -> Lookup (Policy s p r)
    go [] = Missing
    go (MkSomePolicy p' r' pol :: rest) = case (decEqDecl p' p, decEqDecl r' r) of
      (Yes Refl, Yes Refl) => Found pol
      _ => go rest

||| The columns of r whose type is the refinement n (nominal: by its declaration, never by a name).
export
columnsOfRefinement : (s : CheckedSchema) -> Decl (envOf s) KRefinement -> (r : Decl (envOf s) KRelation) -> List (Column s r)
columnsOfRefinement s n r = filter (\c => columnType s c == TyRefinement n.declSlot) (neToList (columns s r))

-- A rule's condition over r's row and the claims p holds: each claim leaf resolved to a HeldClaim of p (Check.Claims),
-- one not declared, not held or lacking its field refused at its node.
rowsOf : (s : CheckedSchema) -> NameTable (envOf s) -> (p : Decl (envOf s) KPrincipal) -> (r : Decl (envOf s) KRelation)
      -> JsonPath -> PolicyTuplesDesc -> Outcome (CheckedRows s p r)
rowsOf _ _ _ _ _ PolicyAll = Done EveryRow
rowsOf s nt p r at (PolicyWhere e) = let here = at ++ [AtKey "predicate"] in mapOutcome (RowsWhere here e) (heldBy s nt p here e)

-- One policy node checked: its principal and relation declared, an imported relation refused (it is read through its
-- barrier views, never by a policy), its rows over the relation's row and the principal's claims.
checkPolicy : (s : CheckedSchema) -> NameTable (envOf s) -> (JsonPath, PolicyDesc) -> Outcome (SomePolicy s)
checkPolicy s nt (at, pol) =
  case (lookupName nt KPrincipal pol.principal.text, lookupName nt KRelation pol.relation.text) of
    (Found p, Found r) => case definition s r of
      ImportedFrom _ => Refused (neSingleton (refuseAt (at ++ [AtKey "relation"]) (NotImplemented ReadOfImported)))
      _ => mapOutcome (\rows => MkSomePolicy p r (MkPolicy rows at)) (rowsOf s nt p r (at ++ [AtKey "rows"]) pol.rows)
    (Missing, Missing) => Refused (MkNonEmpty noPrincipal [noRelation])
    (Missing, Found _) => Refused (MkNonEmpty noPrincipal [])
    (Found _, Missing) => Refused (MkNonEmpty noRelation [])
  where
    noPrincipal : Refusal
    noPrincipal = refuseAt (at ++ [AtKey "principal"]) (UnknownDeclaration DeclPrincipal pol.principal.text NoNearest)
    noRelation : Refusal
    noRelation = refuseAt (at ++ [AtKey "relation"]) (UnknownDeclaration DeclRelation pol.relation.text NoNearest)

-- One scope rule of p checked: its refinement declared, its claim held by p; through a mapping, the mapping declared,
-- its source its whole key and of the claim's type, its target of the refinement; directly, the claim of the refinement.
checkScope : (s : CheckedSchema) -> NameTable (envOf s) -> (p : Decl (envOf s) KPrincipal) -> (JsonPath, ScopeDesc) -> Outcome (SomeScope s)
checkScope s nt p (at, sc) =
  case lookupName nt KRefinement sc.refinement.text of
    Missing => refuse (at ++ [AtKey "refinement"]) (UnknownDeclaration DeclRefinement sc.refinement.text NoNearest)
    Found n => case holdClaim s nt p sc.claims.text sc.attribute.text of
      Left k => refuse (at ++ [AtKey "claims"]) k
      Right h =>
        let claimTy = claimType (heldSpec s h) in
        mapOutcome (\t => MkSomeScope p (MkScope n h t at)) (through n claimTy sc.through)
  where
    refuse : JsonPath -> RefusalKind -> Outcome a
    refuse w k = Refused (neSingleton (refuseAt w k))
    mismatch : Decl (envOf s) KRefinement -> QualName -> ScopeValue -> Outcome a
    mismatch n rel what = refuse at (PolicyRefused (declPath (envOf s) p) rel (ScopeTypeMismatch (declName (envOf s) n) what))
    namedColumn : (m : Decl (envOf s) KRelation) -> JsonPath -> Name -> Outcome (Column s m)
    namedColumn m w a = case userName a.text of
      NotUserName _ _ => refuse w (UnknownAttribute (declName (envOf s) m) a.text NoNearest)
      IsUserName u => case column s m u of
        Found c => Done c
        Missing => refuse w (UnknownAttribute (declName (envOf s) m) a.text NoNearest)
    through : Decl (envOf s) KRefinement -> ScalarTy (rosterOf (envOf s)) -> ScopeThroughDesc -> Outcome (CheckedThrough s)
    through n claimTy ThroughClaim =
      if claimTy == TyRefinement n.declSlot then Done ClaimDirect
      else mismatch n (declName (envOf s) n) (ScopeClaim sc.claims sc.attribute)
    through n claimTy (ThroughMapping rel src tgt) = case lookupName nt KRelation rel.text of
      Missing => refuse (at ++ [AtKey "through", AtKey "relation"]) (UnknownDeclaration DeclRelation rel.text NoNearest)
      Found m =>
        andThen (namedColumn m (at ++ [AtKey "through", AtKey "source"]) src) $ \sc' =>
        andThen (namedColumn m (at ++ [AtKey "through", AtKey "target"]) tgt) $ \tc =>
        case decEq (map Catalogue.columnPos (neToList (primaryKey s m))) [columnPos sc'] of
          No _ => refuse (at ++ [AtKey "through", AtKey "source"])
                    (PolicyRefused (declPath (envOf s) p) (declName (envOf s) m) (ScopeSourceNotKey (declName (envOf s) m) src))
          Yes isKey =>
            if columnType s sc' /= claimTy then mismatch n (declName (envOf s) m) (ScopeSource src)
            else if columnType s tc /= TyRefinement n.declSlot then mismatch n (declName (envOf s) m) (ScopeTarget tgt)
            else Done (MappedBy m sc' tc isKey)

-- One opened layer of p checked: a layer of the installation.
checkOpen : (s : CheckedSchema) -> NameTable (envOf s) -> (p : Decl (envOf s) KPrincipal) -> (JsonPath, Name) -> Outcome (Opened s)
checkOpen s nt p (at, l) = case lookupName nt KLayer l.text of
  Found _ => Done (MkOpened p (MkSchemaName l.text) at)
  Missing => Refused (neSingleton (refuseAt at (UnknownDeclaration DeclSchema l.text NoNearest)))

-- A second policy of one (principal, relation), refused at the later one.
twice : (s : CheckedSchema) -> List (SomePolicy s) -> List Refusal
twice s = go []
  where
    same : SomePolicy s -> SomePolicy s -> Bool
    same a b = decided (decEqDecl a.principal b.principal) && decided (decEqDecl a.relation b.relation)
    go : List (SomePolicy s) -> List (SomePolicy s) -> List Refusal
    go _ [] = []
    go seen (x :: rest) = case findFirst (same x) seen of
      Found first => refuseAt (policyAt x.policy) (DeclaredTwice DeclPolicy (MkQualName (declName (envOf s) x.principal).schema
                                    ((declName (envOf s) x.principal).name ++ " on " ++ (declName (envOf s) x.relation).name))
                                    (declName (envOf s) first.principal).schema)
                     :: go seen rest
      Missing => go (x :: seen) rest

-- A second scope of one (principal, refinement), refused at the later one.
twiceScoped : (s : CheckedSchema) -> List (SomeScope s) -> List Refusal
twiceScoped s = go []
  where
    same : SomeScope s -> SomeScope s -> Bool
    same a b = decided (decEqDecl a.principal b.principal) && a.scope.refinement == b.scope.refinement
    go : List (SomeScope s) -> List (SomeScope s) -> List Refusal
    go _ [] = []
    go seen (x :: rest) = case findFirst (same x) seen of
      Found first => refuseAt (scopeAt x.scope) (DeclaredTwice DeclPolicy (MkQualName (declName (envOf s) x.principal).schema
                                    ((declName (envOf s) x.principal).name ++ " scoping " ++ (declName (envOf s) x.scope.refinement).name))
                                    (declName (envOf s) first.principal).schema)
                     :: go seen rest
      Missing => go (x :: seen) rest

-- A policy over a relation a scope of its principal covers (the relation holds an attribute of the scope's refinement),
-- refused at the policy: one rule reaches a relation's rows.
besideScope : (s : CheckedSchema) -> List (SomeScope s) -> SomePolicy s -> List Refusal
besideScope s scs pol = concatMap one scs
  where
    one : SomeScope s -> List Refusal
    one sc = if decided (decEqDecl sc.principal pol.principal) && not (null (columnsOfRefinement s sc.scope.refinement pol.relation))
      then [refuseAt (policyAt pol.policy) (PolicyRefused (declPath (envOf s) pol.principal) (declName (envOf s) pol.relation)
              (BesideScope (declName (envOf s) sc.scope.refinement)))]
      else []

-- An opened layer holding a relation a scope of its principal covers, refused at the open, naming each such relation.
openBesideScope : (s : CheckedSchema) -> List (SomeScope s) -> Opened s -> List Refusal
openBesideScope s scs o = concatMap one scs
  where
    inLayer : Decl (envOf s) KRelation -> Bool
    inLayer r = (declName (envOf s) r).schema == o.layer
    one : SomeScope s -> List Refusal
    one sc = if not (decided (decEqDecl sc.principal o.principal)) then [] else
      map (\r => refuseAt o.at (PolicyRefused (declPath (envOf s) o.principal) (declName (envOf s) r)
                   (OpenBesideScope o.layer (declName (envOf s) sc.scope.refinement))))
          (filter (\r => inLayer r && not (null (columnsOfRefinement s sc.scope.refinement r))) (declarations (envOf s) KRelation))

||| Every policy, scope rule and opened layer of s checked, or every refusal gathered (Admission s: only
||| checkInstallation runs this).
export
checkPolicies : (s : CheckedSchema) -> Admission s -> Outcome (CheckedPolicies s)
checkPolicies s adm =
  let nt = admissionNames adm
      ps = declarations (envOf s) KPrincipal
      scopeNodes = \p => let (at, d) = principalNode adm p in
                         map (\(j, x) => (p, (at ++ [AtKey "scopes", AtIndex j], x))) (numberedList d.scopes)
      openNodes = \p => let (at, d) = principalNode adm p in
                        map (\(j, x) => (p, (at ++ [AtKey "opens", AtIndex j], x))) (numberedList d.opens) in
  andThen (gatherAll (checkPolicy s nt) (policyNodes adm)) $ \pols =>
  andThen (gatherAll (\(p, n) => checkScope s nt p n) (concatMap scopeNodes ps)) $ \scs =>
  andThen (gatherAll (\(p, n) => checkOpen s nt p n) (concatMap openNodes ps)) $ \ops =>
  refused (twice s pols ++ twiceScoped s scs ++ concatMap (besideScope s scs) pols ++ concatMap (openBesideScope s scs) ops)
    (Done (MkCheckedPolicies pols scs ops))


-- ---------------------------------------------------------------------------------------------------------------
-- Bindings

||| An admitted program as a binding reaches it.
public export
data BoundProgram : (s : CheckedSchema) -> AdmittedPrograms s -> Type where
  BoundQuery : AdmittedQuery s -> BoundProgram s progs
  BoundWrite : AdmittedWrite s -> BoundProgram s progs

export
programClaimsOf : BoundProgram s progs -> List (Decl (envOf s) KClaims)
programClaimsOf (BoundQuery q) = queryClaims q
programClaimsOf (BoundWrite w) = writeClaims w

||| Every claims declaration a program reads is one its principal holds.
public export
data ClaimsCovered : (0 s : CheckedSchema) -> (program : List (Decl (envOf s) KClaims)) -> (principal : List (Decl (envOf s) KClaims)) -> Type where
  NoClaimsLeft : ClaimsCovered s [] held
  ClaimHeld : Elem c held -> ClaimsCovered s cs held -> ClaimsCovered s (c :: cs) held

-- The program's claims covered, or the first one its principal lacks.
covered : (cs : List (Decl (envOf s) KClaims)) -> (held : List (Decl (envOf s) KClaims)) -> Either (Decl (envOf s) KClaims) (ClaimsCovered s cs held)
covered [] _ = Right NoClaimsLeft
covered (c :: cs) held = case elemOfClaims c held of
  Missing => Left c
  Found e => map (ClaimHeld e) (covered cs held)

||| One principal serving one admitted program, the program's claims among the principal's. Built by checkBindings
||| alone: one admitted program has one binding per principal that reads or calls it.
export
record Binding (s : CheckedSchema) (pol : CheckedPolicies s) (progs : AdmittedPrograms s) where
  constructor MkBinding
  principal : Decl (envOf s) KPrincipal
  program : BoundProgram s progs
  claims : ClaimsCovered s (programClaimsOf program) (principalClaims s principal)

export
bindingPrincipal : Binding s pol progs -> Decl (envOf s) KPrincipal
bindingPrincipal = (.principal)

export
bindingProgram : Binding s pol progs -> BoundProgram s progs
bindingProgram = (.program)

export
bindingClaims : (b : Binding s pol progs) -> ClaimsCovered s (programClaimsOf (bindingProgram b)) (principalClaims s (bindingPrincipal b))
bindingClaims = (.claims)

||| How an endpoint reaches a program.
public export
data EndpointUse = RouteUse | AppTool | ModelTool

||| An endpoint's kind.
public export
data EndpointKind = HttpEndpoint | McpReadsOnly | McpReadsAndWrites

||| A program's parameters, as its admission built them (its read's or its write's IR), which a route's path binds.
export
boundParams : BoundProgram s progs -> List (ParamSpec (rosterOf (envOf s)))
boundParams (BoundQuery q) = (queryRead q).readParams
boundParams (BoundWrite w) = (writeOf w).params

||| A scalar parameter: what a path segment can bind (a rows parameter is a body's).
public export
data ScalarParamIs : (ParamSpec r) -> Type where
  IsScalarParam : ScalarParamIs (ScalarParam n t)

||| One segment of a route's path over its program's parameters `ps`: a literal, or a scalar parameter the path binds,
||| by its position, so a segment naming no parameter of the program, or a rows parameter, is not expressible.
public export
data PathSegment : List (ParamSpec r) -> Type where
  PathText  : Name -> PathSegment ps
  PathBinds : (i : Fin (length ps)) -> (0 scalar : ScalarParamIs (index' ps i)) -> PathSegment ps

||| The positions a path binds, in its order.
public export
boundBy : List (PathSegment ps) -> List (Fin (length ps))
boundBy [] = []
boundBy (PathText _ :: rest) = boundBy rest
boundBy (PathBinds i _ :: rest) = i :: boundBy rest

||| Whether no position is bound twice.
public export
bindsOnce : List (Fin k) -> Bool
bindsOnce [] = True
bindsOnce (n :: ns) = not (elem n ns) && bindsOnce ns

||| Every position below k, ascending.
public export
finsBelow : (k : Nat) -> List (Fin k)
finsBelow Z = []
finsBelow (S k) = FZ :: map FS (finsBelow k)

||| Whether every position of `want` is bound.
public export
bindsAll : List (Fin k) -> List (Fin k) -> Bool
bindsAll [] _ = True
bindsAll (w :: ws) ns = elem w ns && bindsAll ws ns

||| How a route binds its program's parameters by its path: a GET binds every one, each exactly once; a POST each it
||| names at most once, the rest by its body. Each a decided fact the path holds (erased).
public export
data CheckedPath : List (ParamSpec r) -> Type where
  GetPath  : (segments : NonEmpty (PathSegment ps))
          -> (0 once : bindsOnce (boundBy (neToList segments)) = True)
          -> (0 every : bindsAll (finsBelow (length ps)) (boundBy (neToList segments)) = True) -> CheckedPath ps
  PostPath : (segments : NonEmpty (PathSegment ps))
          -> (0 once : bindsOnce (boundBy (neToList segments)) = True) -> CheckedPath ps

||| A route of an HTTP endpoint: the binding it calls and its path over the binding's program's parameters.
public export
record CheckedRoute (s : CheckedSchema) (pol : CheckedPolicies s) (progs : AdmittedPrograms s) where
  constructor MkCheckedRoute
  binding : Binding s pol progs
  path : CheckedPath (boundParams binding.program)

||| Whether a program audits an SQL tool's calls: an update program whose one parameter is a relation of one
||| text attribute, which takes the call's statements.
public export
auditShaped : BoundProgram s progs -> Bool
auditShaped (BoundQuery _) = False
auditShaped (BoundWrite w) = case (writeOf w).params of
  [RowsParam _ h] => case h.attributes of
    [MkAttribute _ TyText] => True
    _ => False
  _ => False

||| Whether a login holds a principal.
public export
holdsPrincipal : (s : CheckedSchema) -> Decl (envOf s) KLogin -> Decl (envOf s) KPrincipal -> Bool
holdsPrincipal s l p = any (\q => q == p) (neToList (loginPrincipals s l))

||| One login an MCP tool runs on: the login, the binding of one of its principals to the tool's program, and the
||| proof that the login holds that principal. A door's call runs on the one its caller's claims select.
public export
record Served (s : CheckedSchema) (pol : CheckedPolicies s) (progs : AdmittedPrograms s) where
  constructor MkServed
  login : Decl (envOf s) KLogin
  binding : Binding s pol progs
  0 holds : holdsPrincipal s login (bindingPrincipal binding) = True

||| An MCP endpoint's read-only SQL tool, checked: the declared psql login its statements run under, whose name is the
||| tool's (no other tool's of its endpoint), its answer's budget in characters (positive by its type), and its audit,
||| an update program taking the call's statements (by its erased proof), served like a program tool on every login
||| whose principal serves it.
public export
record CheckedSqlTool (s : CheckedSchema) (pol : CheckedPolicies s) (progs : AdmittedPrograms s) where
  constructor MkCheckedSqlTool
  login : Decl (envOf s) KPsqlLogin
  budget : PositiveInt
  auditProgram : BoundProgram s progs
  0 audits : auditShaped auditProgram = True
  audit : NonEmpty (Served s pol progs)

||| A route's program's parameters, which its path binds.
public export
routeParams : CheckedRoute s pol progs -> List (ParamSpec (rosterOf (envOf s)))
routeParams r = boundParams r.binding.program

||| A route's checked path, over its program's parameters.
public export
routeCheckedPath : (r : CheckedRoute s pol progs) -> CheckedPath (routeParams r)
routeCheckedPath r = r.path

||| An endpoint node that is an MCP endpoint's.
public export
data IsMcp : EndpointDesc -> Type where
  ItIsMcp : IsMcp (EndpointMcp n t d a ts qs rs)

||| What an endpoint serves: an HTTP endpoint its routes; an MCP endpoint its node (its apps, description, tools' titles,
||| views and confirmations and its resources, as checked), its tools (each with how an app reaches it, in its node's
||| order) and its SQL tools.
||| One tool of an MCP door: how an app reaches it, and every login it runs on (each a principal serving its program,
||| at least one).
public export
record McpTool (s : CheckedSchema) (pol : CheckedPolicies s) (progs : AdmittedPrograms s) where
  constructor MkMcpTool
  use : EndpointUse
  served : NonEmpty (Served s pol progs)

public export
data EndpointBody : (s : CheckedSchema) -> (pol : CheckedPolicies s) -> (progs : AdmittedPrograms s) -> Type where
  ||| An HTTP endpoint's login (which holds its principal) and its routes, each one of its principal's bindings.
  HttpBody : Decl (envOf s) KLogin -> NonEmpty (CheckedRoute s pol progs) -> EndpointBody s pol progs
  ||| An MCP door: its node, its tools in its node's order, its SQL tools. It names no login of its own.
  McpBody  : (node : EndpointDesc) -> (0 mcp : IsMcp node) -> NonEmpty (McpTool s pol progs)
          -> List (CheckedSqlTool s pol progs) -> EndpointBody s pol progs

||| A checked endpoint: its declaration and what it serves.
export
record CheckedEndpoint (s : CheckedSchema) (pol : CheckedPolicies s) (progs : AdmittedPrograms s) where
  constructor MkCheckedEndpoint
  decl : Decl (envOf s) KEndpoint
  body : EndpointBody s pol progs

export
endpointDecl : CheckedEndpoint s pol progs -> Decl (envOf s) KEndpoint
endpointDecl = (.decl)

||| The logins an endpoint's calls run on: an HTTP endpoint's one; every login an MCP door's tools are served on.
export
endpointLogins : CheckedEndpoint s pol progs -> List (Decl (envOf s) KLogin)
endpointLogins e = case e.body of
  HttpBody l _ => [l]
  McpBody _ _ ts qs => nubBy (\a, b => decided (decEqDecl a b))
                             (concatMap (\t => map (.login) (neToList t.served)) (neToList ts)
                               ++ concatMap (\q => map (.login) (neToList q.audit)) qs)

export
endpointKind : CheckedEndpoint s pol progs -> EndpointKind
endpointKind e = case e.body of
  HttpBody _ _ => HttpEndpoint
  McpBody (EndpointMcp _ _ _ AppsReads _ _ _) _ _ _ => McpReadsOnly
  McpBody (EndpointMcp _ _ _ AppsReadsAndWrites _ _ _) _ _ _ => McpReadsAndWrites
  McpBody (EndpointHttp _ _ _ _) ItIsMcp _ _ impossible

||| Each member of an endpoint: a route's binding, or each binding a tool runs under with how an app reaches it (a
||| tool's every login's), then each SQL tool's audit's (the model's alone: no app calls it), each proved under its own
||| principal.
export
endpointMembers : CheckedEndpoint s pol progs -> NonEmpty (Binding s pol progs, EndpointUse)
endpointMembers e = case e.body of
  HttpBody _ rs => neMap (\r => (r.binding, RouteUse)) rs
  McpBody _ _ (MkNonEmpty t ts) qs =>
    let one = \x => neMap (\sv => (sv.binding, x.use)) x.served
        MkNonEmpty b bs = one t in
    MkNonEmpty b (bs ++ concatMap (neToList . one) ts ++ concatMap (\q => map (\sv => (sv.binding, ModelTool)) (neToList q.audit)) qs)

||| One login's part of an endpoint: the login, its principal, and that principal's members on it (its bindings in the
||| endpoint's order, each with how an app reaches it). An HTTP endpoint is one slice; an MCP door has one per
||| principal it serves on each login, each proved under its own principal.
public export
record EndpointSlice (s : CheckedSchema) (pol : CheckedPolicies s) (progs : AdmittedPrograms s) where
  constructor MkEndpointSlice
  login : Decl (envOf s) KLogin
  principal : Decl (envOf s) KPrincipal
  members : NonEmpty (Binding s pol progs, EndpointUse)

||| An endpoint's slices, in its members' order of first appearance.
export
endpointSlices : CheckedEndpoint s pol progs -> NonEmpty (EndpointSlice s pol progs)
endpointSlices e = case e.body of
  HttpBody l rs@(MkNonEmpty r _) => singleton (MkEndpointSlice l (bindingPrincipal r.binding) (neMap (\x => (x.binding, RouteUse)) rs))
  McpBody _ _ ts qs =>
    let all = concatMap (\t => map (\sv => (sv, t.use)) (neToList t.served)) (neToList ts)
                ++ concatMap (\q => map (\sv => (sv, ModelTool)) (neToList q.audit)) qs in
    case group all of
      (x :: xs) => MkNonEmpty x xs
      [] => let MkNonEmpty t _ = ts
                MkNonEmpty sv _ = t.served in
            singleton (MkEndpointSlice sv.login (bindingPrincipal sv.binding) (singleton (sv.binding, t.use)))
  where
    singleton : a -> NonEmpty a
    singleton x = MkNonEmpty x []
    same : Served s pol progs -> EndpointSlice s pol progs -> Bool
    same sv sl = decided (decEqDecl sv.login sl.login) && decided (decEqDecl (bindingPrincipal sv.binding) sl.principal)
    add : List (EndpointSlice s pol progs) -> (Served s pol progs, EndpointUse) -> List (EndpointSlice s pol progs)
    add [] (sv, u) = [MkEndpointSlice sv.login (bindingPrincipal sv.binding) (singleton (sv.binding, u))]
    add (sl :: rest) (sv, u) =
      if same sv sl then { members := let MkNonEmpty m ms = sl.members in MkNonEmpty m (ms ++ [(sv.binding, u)]) } sl :: rest
      else sl :: add rest (sv, u)
    group : List (Served s pol progs, EndpointUse) -> List (EndpointSlice s pol progs)
    group = foldl add []

||| An HTTP endpoint's routes, each with its checked path; an MCP endpoint has none.
export
endpointRoutes : CheckedEndpoint s pol progs -> List (CheckedRoute s pol progs)
endpointRoutes e = case e.body of
  HttpBody _ rs => neToList rs
  McpBody _ _ _ _ => []

||| An MCP endpoint's SQL tools; an HTTP endpoint has none.
export
endpointSqlTools : CheckedEndpoint s pol progs -> List (CheckedSqlTool s pol progs)
endpointSqlTools e = case e.body of
  HttpBody _ _ => []
  McpBody _ _ _ qs => qs

||| What an endpoint serves.
export
endpointBody : CheckedEndpoint s pol progs -> EndpointBody s pol progs
endpointBody = (.body)

||| Every binding and endpoint checked against s, pol and progs.
export
record CheckedBindings (s : CheckedSchema) (pol : CheckedPolicies s) (progs : AdmittedPrograms s) where
  constructor MkCheckedBindings
  all : List (Binding s pol progs)
  eps : List (CheckedEndpoint s pol progs)

export
bindings : CheckedBindings s pol progs -> List (Binding s pol progs)
bindings = (.all)

export
endpoints : CheckedBindings s pol progs -> List (CheckedEndpoint s pol progs)
endpoints = (.eps)

-- Whether two bound programs are one program.
sameProgram : BoundProgram s progs -> BoundProgram s progs -> Bool
sameProgram (BoundQuery a) (BoundQuery b) = decided (decEqDecl (queryDecl a) (queryDecl b))
sameProgram (BoundWrite a) (BoundWrite b) = decided (decEqDecl (writeDecl a) (writeDecl b))
sameProgram _ _ = False

||| Every binding of one admitted program, one per principal serving it.
export
bindingsOf : CheckedBindings s pol progs -> BoundProgram s progs -> List (Binding s pol progs)
bindingsOf cb p = filter (\b => sameProgram b.program p) cb.all

-- A principal's bindings: each program it reads or calls, admitted, its claims held.
principalBindings : (s : CheckedSchema) -> (pol : CheckedPolicies s) -> (progs : AdmittedPrograms s)
                 -> Decl (envOf s) KPrincipal -> Outcome (List (Binding s pol progs))
principalBindings s pol progs p =
  andThen (gatherAll query (concatMap queryOf (principalReads s p))) $ \qs =>
  mapOutcome (qs ++) (gatherAll write (principalUpdates s p))
  where
    bind : BoundProgram s progs -> Outcome (Binding s pol progs)
    bind bp = case covered (programClaimsOf bp) (principalClaims s p) of
      Right ok => Done (MkBinding p bp ok)
      Left c => Refused (neSingleton (refuseAt (declAt (envOf s) p) (ClaimsNotHeld (declPath (envOf s) p) (declName (envOf s) c))))
    -- a read of a relation is a policy's, no program's; a snapshot's bodies read no claim (a read's slice types none)
    queryOf : ReadTarget s -> List (Decl (envOf s) KQuery)
    queryOf (ReadsQuery q) = [q]
    queryOf (ReadsRelation _) = []
    queryOf (ReadsSnapshot _) = []
    query : Decl (envOf s) KQuery -> Outcome (Binding s pol progs)
    query d = case admittedQuery progs d of
      Found q => bind (BoundQuery q)
      Missing => Internal (MkIce InCheckAccess (Disagreed AdmissionAccess (SubjectDecl (declPath (envOf s) d))))
    write : Decl (envOf s) KUpdate -> Outcome (Binding s pol progs)
    write d = case admittedWrite progs d of
      Found w => bind (BoundWrite w)
      Missing => Internal (MkIce InCheckAccess (Disagreed AdmissionAccess (SubjectDecl (declPath (envOf s) d))))

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
-- A parameter's name, as the checker's name of its node (admission named it from one).
=======
||| A parameter's name, as the checker's name of its node (admission named it from one).
export
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
||| A parameter's name, as the checker's name of its node (admission named it from one).
export
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
||| A parameter's name, as the checker's name of its node (admission named it from one).
export
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
paramNameOf : (ParamSpec r) -> NameCheck
paramNameOf (ScalarParam n _) = mkName n
paramNameOf (RowsParam n _) = mkName n

-- Whether a parameter is the one a segment names.
paramNamed : Name -> (ParamSpec r) -> Bool
paramNamed n (ScalarParam m _) = m == n.text
paramNamed n (RowsParam m _) = m == n.text

-- A parameter by its name, by position.
paramAt : (ps : List (ParamSpec r)) -> Name -> Lookup (Fin (length ps))
paramAt [] _ = Missing
paramAt (p :: ps) n = if paramNamed n p then Found FZ else mapLookup FS (paramAt ps n)

-- Whether a parameter is scalar, with its proof.
data ScalarView : (ParamSpec r) -> Type where
  IsScalar : ScalarParamIs p -> ScalarView p
  IsRows : ScalarView p

scalarView : (p : (ParamSpec r)) -> ScalarView p
scalarView (ScalarParam _ _) = IsScalar IsScalarParam
scalarView (RowsParam _ _) = IsRows

-- Whether a path binds no position twice: the proof, or a position bound twice.
data OnceView : (k : Nat) -> List (Fin k) -> Type where
  Once : (0 once : bindsOnce ns = True) -> OnceView k ns
  BindsTwice : Fin k -> OnceView k ns

onceView : {k : Nat} -> (ns : List (Fin k)) -> OnceView k ns
onceView [] = Once Refl
onceView (n :: ns) with (elem n ns) proof here
  _ | True = BindsTwice n
  _ | False = case onceView ns of
    Once once => Once (rewrite here in once)
    BindsTwice m => BindsTwice m

-- Whether a path binds every position of `want`: the proof, or a position it leaves unbound.
data EveryView : (k : Nat) -> List (Fin k) -> List (Fin k) -> Type where
  Every : (0 every : bindsAll want ns = True) -> EveryView k want ns
  LeavesUnbound : Fin k -> EveryView k want ns

everyView : {k : Nat} -> (want, ns : List (Fin k)) -> EveryView k want ns
everyView [] _ = Every Refl
everyView (w :: ws) ns with (elem w ns) proof here
  _ | False = LeavesUnbound w
  _ | True = case everyView ws ns of
    Every every => Every (rewrite here in every)
    LeavesUnbound u => LeavesUnbound u

-- One endpoint checked: its login declared and holding its principal, each program one of the principal's bindings,
-- each HTTP route's path binding its program's parameters as its method demands.
checkEndpoint : (s : CheckedSchema) -> {0 pol : CheckedPolicies s} -> {0 progs : AdmittedPrograms s} -> Admission s
             -> List (Binding s pol progs) -> Decl (envOf s) KEndpoint
             -> Outcome (CheckedEndpoint s pol progs)
checkEndpoint s adm bs e =
  let (at, desc) = endpointNode adm e
      epath = declPath (envOf s) e in
  case desc of
    EndpointHttp _ login principal routes =>
      case (lookupName nt KPrincipal principal.text, lookupName nt KLogin login.text) of
        (Missing, _) => Refused (neSingleton (refuseAt (at ++ [AtKey "principal"]) (UnknownDeclaration DeclPrincipal principal.text NoNearest)))
        (_, Missing) => Refused (neSingleton (refuseAt (at ++ [AtKey "loginRole"]) (UnknownDeclaration DeclLoginRole login.text NoNearest)))
        (Found p, Found l) =>
          let ppath = declPath (envOf s) p
              held = if holdsPrincipal s l p then [] else [refuseAt (at ++ [AtKey "loginRole"]) (EndpointPrincipalNotInLogin epath ppath (declPath (envOf s) l))] in
          refused held $ mapOutcome (MkCheckedEndpoint e . HttpBody l) (gatherNE (route epath ppath p at) (numbered routes))
    EndpointMcp nm ttl dsc apps tools sqls rs =>
      andThen (both (gatherNE (\(j, t) => mapOutcome (MkMcpTool (toolUse t.ui)) (served epath (at ++ [AtKey "tools", AtIndex j, AtKey "program"]) t.program))
                              (numbered tools))
                    (gatherAll (sqlTool epath at (map (.program) (neToList tools)) (map (.login) sqls)) (zip [0 .. length sqls] sqls))) $ \(ts, qs) =>
        let body = McpBody (EndpointMcp nm ttl dsc apps tools sqls rs) ItIsMcp ts qs
            door = MkCheckedEndpoint e body in
        refused (twoLogins epath at door) (Done door)
  where
    nt : NameTable (envOf s)
    nt = admissionNames adm
    toolUse : ToolUiDesc -> EndpointUse
    toolUse UiNone = AppTool
    toolUse (UiApp _ VisibleModel) = ModelTool
    toolUse (UiApp _ _) = AppTool
    toolUse (UiViewless VisibleModel) = ModelTool
    toolUse (UiViewless _) = AppTool
    programPath : BoundProgram s progs -> DeclPath
    programPath (BoundQuery q) = declPath (envOf s) (queryDecl q)
    programPath (BoundWrite w) = declPath (envOf s) (writeDecl w)
    -- Whether a binding's program is the declaration a name resolved to.
    isDecl : Lookup (Decl (envOf s) k) -> Decl (envOf s) k -> Bool
    isDecl (Found d) d' = d == d'
    isDecl Missing _ = False
    -- A program an endpoint names: resolved by the name table, then found among the principal's bindings by its
    -- declaration.
    member : DeclPath -> DeclPath -> Decl (envOf s) KPrincipal -> (JsonPath, Name, EndpointUse) -> Outcome (Binding s pol progs, EndpointUse)
    member epath ppath p (mat, n, use) =
      let q = lookupName nt KQuery n.text
          u = lookupName nt KUpdate n.text
          mine = filter (\b => b.principal == p) bs
          named = \b => case b.program of
                    BoundQuery x => isDecl q (queryDecl x)
                    BoundWrite w => isDecl u (writeDecl w) in
      case findFirst named mine of
        Found b => Done (b, use)
        Missing => case (q, u) of
          (Missing, Missing) => Refused (neSingleton (refuseAt mat (UnknownDeclaration DeclQuery n.text NoNearest)))
          (Found d, _) => Refused (neSingleton (refuseAt mat (EndpointProgramOutsidePrincipal epath ppath (declPath (envOf s) d))))
          (_, Found d) => Refused (neSingleton (refuseAt mat (EndpointProgramOutsidePrincipal epath ppath (declPath (envOf s) d))))
    -- A route's path over its program's parameters: each segment a literal or one of its scalar parameters, a GET
    -- binding every parameter exactly once, a POST each it names at most once.
    pathOf : DeclPath -> DeclPath -> JsonPath -> Method -> (ps : List (ParamSpec r)) -> NonEmpty PathSegmentDesc
          -> Outcome (CheckedPath ps)
    pathOf epath prog pat m ps segs =
      andThen (gatherNE segment (numbered segs)) $ \checked =>
        case onceView (boundBy (neToList checked)) of
          BindsTwice i => named i PathParamTwice
          Once once => case m of
            MethodPost => Done (PostPath checked once)
            MethodGet => case everyView (finsBelow (length ps)) (boundBy (neToList checked)) of
              Every every => Done (GetPath checked once every)
              LeavesUnbound i => named i GetParamUnbound
      where
        refuse : JsonPath -> PathFault -> Outcome a
        refuse sat f = Refused (neSingleton (refuseAt sat (RoutePath epath prog f)))
        -- A fault naming a parameter by position, by the name admission gave it.
        named : Fin (length ps) -> (Name -> PathFault) -> Outcome a
        named i f = case paramNameOf (index' ps i) of
          IsName nm => refuse pat (f nm)
          EmptyName => Internal (MkIce InCheckAccess (Unadmitted (AdmittedName (SubjectDecl prog))))
        segment : (Nat, PathSegmentDesc) -> Outcome (PathSegment ps)
        segment (_, PathLiteral t) = Done (PathText t)
        segment (j, PathParam n) =
          let sat = pat ++ [AtIndex j] in
          case paramAt ps n of
            Missing => refuse sat (PathParamUnknown n)
            Found i => case scalarView (index' ps i) of
              IsScalar sc => Done (PathBinds i sc)
              IsRows => refuse sat (PathParamNotScalar n)
    route : DeclPath -> DeclPath -> Decl (envOf s) KPrincipal -> JsonPath -> (Nat, RouteDesc) -> Outcome (CheckedRoute s pol progs)
    route epath ppath p at (j, r) =
      let rat = at ++ [AtKey "routes", AtIndex j] in
      andThen (member epath ppath p (rat ++ [AtKey "program"], r.program, RouteUse)) $ \(b, _) =>
        mapOutcome (MkCheckedRoute b)
          (pathOf epath (programPath b.program) (rat ++ [AtKey "path"]) r.method (boundParams b.program) r.path)
    -- The bindings of a door's program: every principal serving it on every login that holds that principal.
    served : DeclPath -> JsonPath -> Name -> Outcome (NonEmpty (Served s pol progs))
    served epath mat n =
      let q = lookupName nt KQuery n.text
          u = lookupName nt KUpdate n.text
          named = \b => case b.program of
                    BoundQuery x => isDecl q (queryDecl x)
                    BoundWrite w => isDecl u (writeDecl w)
          on = \b => mapMaybe (\l => case decEq (holdsPrincipal s l (bindingPrincipal b)) True of
                                       Yes ok => Just (MkServed l b ok)
                                       No _ => Nothing) (declarations (envOf s) KLogin) in
      case concatMap on (filter named bs) of
        (x :: xs) => Done (MkNonEmpty x xs)
        [] => case (q, u) of
          (Missing, Missing) => Refused (neSingleton (refuseAt mat (UnknownDeclaration DeclQuery n.text NoNearest)))
          _ => Refused (neSingleton (refuseAt mat (McpRefused epath (ToolUnserved n))))
    -- A door's principal served under two of its logins: a caller's claims choose the principal, never the login.
    twoLogins : DeclPath -> JsonPath -> CheckedEndpoint s pol progs -> List Refusal
    twoLogins epath at door = go [] (concatMap (\(b, _) => [b]) (neToList (endpointMembers door))) (servedAll door)
      where
        servedAll : CheckedEndpoint s pol progs -> List (Served s pol progs)
        servedAll d = case d.body of
          McpBody _ _ ts qs => concatMap (\t => neToList t.served) (neToList ts) ++ concatMap (\q => neToList q.audit) qs
          HttpBody _ _ => []
        go : List (Decl (envOf s) KPrincipal, Decl (envOf s) KLogin) -> List (Binding s pol progs) -> List (Served s pol progs) -> List Refusal
        go _ _ [] = []
        go seen bsx (sv :: rest) =
          let p = bindingPrincipal sv.binding in
          case findFirst (\(q, l) => q == p && l /= sv.login) seen of
            Found (_, other) => [refuseAt (at ++ [AtKey "tools"]) (McpRefused epath (PrincipalTwoLogins (declPath (envOf s) p) (declPath (envOf s) other) (declPath (envOf s) sv.login)))]
            Missing => go ((p, sv.login) :: seen) bsx rest
    -- An SQL tool: its name, its login's, no other tool's (a program tool's, or another SQL tool's), its login a
    -- declared psql login, its audit an update program taking the call's statements, served as a tool is.
    sqlTool : DeclPath -> JsonPath -> List Name -> List Name -> (Nat, SqlToolDesc) -> Outcome (CheckedSqlTool s pol progs)
    sqlTool epath at programs others (j, q) =
      let qat = at ++ [AtKey "sqlTools", AtIndex j]
          twice = elem q.login programs || count (== q.login) others > 1 in
      if twice then Refused (neSingleton (refuseAt (qat ++ [AtKey "login"]) (SqlToolRefused epath q.login SqlToolNamedTwice)))
      else case lookupName nt KPsqlLogin q.login.text of
        Missing => Refused (neSingleton (refuseAt (qat ++ [AtKey "login"]) (UnknownDeclaration DeclPsqlLogin q.login.text NoNearest)))
        Found l => andThen (served epath (qat ++ [AtKey "audit"]) q.audit) $ \svs@(MkNonEmpty sv _) =>
          let prog = sv.binding.program in
          case decEq (auditShaped prog) True of
            Yes shaped => Done (MkCheckedSqlTool l q.budget prog shaped svs)
            No _ => Refused (neSingleton (refuseAt (qat ++ [AtKey "audit"])
                      (SqlToolRefused epath q.login (SqlToolAuditUnshaped (programPath prog)))))

-- Two confirmations alike: one message and one form, field by field.
sameConfirm : ConfirmDesc -> ConfirmDesc -> Bool
sameConfirm ConfirmNone ConfirmNone = True
sameConfirm (ConfirmElicit m fs) (ConfirmElicit n gs) = m == n && pairwise sameField fs gs
  where
    pairwise : (a -> a -> Bool) -> List a -> List a -> Bool
    pairwise _ [] [] = True
    pairwise f (x :: xs) (y :: ys) = f x y && pairwise f xs ys
    pairwise _ _ _ = False
    sameOption : ConfirmOptionDesc -> ConfirmOptionDesc -> Bool
    sameOption a b = a.value == b.value && a.title == b.title
    sameField : ConfirmFieldDesc -> ConfirmFieldDesc -> Bool
    sameField (FieldBoolean a t d) (FieldBoolean b u e) = a.text == b.text && t == u && d == e
    sameField (FieldText a t d) (FieldText b u e) = a.text == b.text && t == u && d == e
    sameField (FieldChoice a t d os) (FieldChoice b u e ps) =
      a.text == b.text && t == u && d == e && pairwise sameOption (neToList os) (neToList ps)
    sameField _ _ = False
sameConfirm _ _ = False

-- A confirmation (MCP elicitation) is its program's: a program some tool confirms is called by no HTTP route, where it
-- would run unconfirmed, and every tool serving it states that same confirmation, so no route of the installation runs
-- it without the form. Each refusal stands at the confirming tool.
confirmsOnly : (s : CheckedSchema) -> Admission s -> List Refusal
confirmsOnly s adm = concatMap confirmed tools
  where
    nodes : List (DeclPath, JsonPath, EndpointDesc)
    nodes = map (\e => let (at, d) = endpointNode adm e in (declPath (envOf s) e, at, d)) (declarations (envOf s) KEndpoint)
    tools : List (DeclPath, JsonPath, Nat, ToolDesc)
    tools = concatMap (\(e, at, d) => case d of
              EndpointMcp _ _ _ _ ts _ _ => map (\(j, t) => (e, at, j, t)) (neToList (numbered ts))
              EndpointHttp _ _ _ _ => []) nodes
    routes : List (DeclPath, Nat, Name)
    routes = concatMap (\(e, _, d) => case d of
               EndpointHttp _ _ _ rs => map (\(j, r) => (e, j, r.program)) (neToList (numbered rs))
               EndpointMcp _ _ _ _ _ _ _ => []) nodes
    confirmed : (DeclPath, JsonPath, Nat, ToolDesc) -> List Refusal
    confirmed (_, _, _, MkTool _ _ ConfirmNone _) = []
    confirmed (e, at, j, t) =
      let tat = at ++ [AtKey "tools", AtIndex j, AtKey "confirm"] in
      map (\(on, k, _) => refuseAt tat (McpRefused e (ConfirmedRouted t.program on k))) (filter (\(_, _, p) => p.text == t.program.text) routes)
      ++ map (\(on, _, _, _) => refuseAt tat (McpRefused e (ConfirmDiffers t.program on)))
           (filter (\(_, _, _, u) => u.program.text == t.program.text && not (sameConfirm u.confirm t.confirm)) tools)

||| Every principal bound to each admitted program it serves and every endpoint checked, or every refusal gathered
||| (Admission s: only checkInstallation runs this).
export
checkBindings : {s : CheckedSchema} -> Admission s -> (pol : CheckedPolicies s) -> (progs : AdmittedPrograms s)
             -> Outcome (CheckedBindings s pol progs)
checkBindings adm pol progs =
  andThen (mapOutcome concat (gatherAll (principalBindings s pol progs) (declarations (envOf s) KPrincipal))) $ \bs =>
  refused (confirmsOnly s adm) $
  mapOutcome (MkCheckedBindings bs) (gatherAll (checkEndpoint s adm bs) (declarations (envOf s) KEndpoint))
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
