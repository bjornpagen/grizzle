||| The policy checker: each policy of a checked schema well formed, each principal's claims, reads and updates
||| declared, then each endpoint's bindings against the admitted programs; every refusal gathered at its node's path.
|||
||| This is the first slice (the generate spine's): a policy admits every tuple (`all`) over attributes its relation
||| holds, at most one policy a (principal, relation, operation); a principal's reads name queries or relations and
||| its updates update programs. A policy predicate, a release, a hidden read and an endpoint are refused
||| NotImplemented at their nodes, so PolicyWellFormed claims only what was decided. The access proofs of programs
||| (reads within views, writes within policies) are Grizzle.Access's, not this module's.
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

tuplesRefusals : JsonPath -> PolicyTuplesDesc -> List Refusal
tuplesRefusals _ PolicyAll = []
tuplesRefusals p (PolicyWhere _) = notYet p "a policy predicate"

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
  (case pr.claims of
     ClaimsAnonymous => []
     ClaimsToken n => if isClaims c n then []
                      else [refuseAt (p ++ [AtKey "claims"]) (UnknownDeclaration DeclClaims n.text NoNearest)])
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

export
checkedPolicyList : CheckedPolicies -> List PolicyDesc
checkedPolicyList cp = map (\(_, _, x) => x) (layerPolicies cp.schema)

||| The principals the schema declares.
export
policyRoles : CheckedPolicies -> List DeclPath
policyRoles cp =
  concatMap (\(_, s) => map (\x => MkDeclPath DeclPrincipal (MkQualName (MkSchemaName s.name.text) x.name.text)) s.principals)
            (layersOf cp.schema)

||| The relations a principal's policies read outside its own read policies (none in this slice: refused).
export
hiddenReadsOf : CheckedPolicies -> DeclPath -> List QualName
hiddenReadsOf _ _ = []

||| A derived relation's release to a principal (none in this slice: a release is refused).
public export
data Release = NotReleased | Released | ReleasedInteractive

export
releaseOf : CheckedPolicies -> DeclPath -> QualName -> Release
releaseOf _ _ _ = NotReleased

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

||| The endpoints' bindings decided against the admitted programs.
export
record CheckedBindings where
  constructor MkCheckedBindings
  policies : CheckedPolicies
  programs : AdmittedPrograms

||| Every binding refusal: in this slice every endpoint is refused NotImplemented at its node.
export
checkBindings : CheckedPolicies -> AdmittedPrograms -> Outcome CheckedBindings
checkBindings cp ap =
  let refusals = concatMap (\(i, s) => concatMap (\(j, _) => notYet [AtKey "schemas", AtIndex i, AtKey "endpoints", AtIndex j] "an endpoint")
                                                 (indexed s.endpoints)) (layersOf cp.schema)
  in case refusals of
       (x :: xs) => Refused (MkNonEmpty x xs)
       [] => Done (MkCheckedBindings cp ap)

||| A tool's view of its program's result: none, or an MCP App view of a visibility.
public export
data ToolView = NoView | ViewOf Visibility

||| What an endpoint calls: a route's program, or a tool's program with its view.
public export
data EndpointUse : Type where
  RouteUse : (program : DeclPath) -> EndpointUse
  ToolUse : (program : DeclPath) -> (view : ToolView) -> EndpointUse

public export
data EndpointKind : Type where
  HttpEndpoint : EndpointKind
  McpEndpoint : (apps : Apps) -> EndpointKind

||| An endpoint whose bindings are decided.
public export
record CheckedEndpoint where
  constructor MkCheckedEndpoint
  endpointPath : DeclPath
  endpointAt : JsonPath
  endpointPrincipal : DeclPath
  endpointKind : EndpointKind
  endpointUses : List EndpointUse

||| The checked endpoints (none in this slice: checkBindings refuses every endpoint).
export
bindingEndpoints : CheckedBindings -> List CheckedEndpoint
bindingEndpoints _ = []
