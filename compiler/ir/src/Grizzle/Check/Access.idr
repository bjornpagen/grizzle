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
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Check.Place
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
  RowsWhere : (e : ExprDesc) -> At e -> List (HeldClaim s p) -> CheckedRows s p r

||| A CheckedRows as its readers take it apart (they cannot build one).
public export
data RowsView : (s : CheckedSchema) -> Decl (envOf s) KPrincipal -> Type where
  AllOf : RowsView s p
  Restricted : (e : ExprDesc) -> At e -> (claims : List (HeldClaim s p)) -> RowsView s p

export
rowsView : CheckedRows s p r -> RowsView s p
rowsView EveryRow = AllOf
rowsView (RowsWhere e at hs) = Restricted e at hs

||| One checked policy: the rows of r its principal p reaches, for every operation its programs make, at its node. It
||| states rows alone: the operations and attributes p's roles hold are derived from the programs p's logins serve.
||| Built by checkPolicies alone.
export
record Policy (s : CheckedSchema) (p : Decl (envOf s) KPrincipal) (r : Decl (envOf s) KRelation) where
  constructor MkPolicy
  rows : CheckedRows s p r
  place : (d : PolicyDesc ** At d)

export
policyRows : Policy s p r -> CheckedRows s p r
policyRows = (.rows)

||| The policy's node (a dead policy is refused there).
export
policyPlace : Policy s p r -> (d : PolicyDesc ** At d)
policyPlace = (.place)

||| The policy's node as a path, for the packages that still refuse at paths.
export
policyAt : Policy s p r -> JsonPath
policyAt pol = placedPath (placed (snd pol.place))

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
  place : (d : ScopeDesc ** At d)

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
scopePlace : Scope s p -> (d : ScopeDesc ** At d)
scopePlace = (.place)

||| The scope rule's node as a path, for the packages that still refuse at paths.
export
scopeAt : Scope s p -> JsonPath
scopeAt sc = placedPath (placed (snd sc.place))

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
  layer : String
  place : (n : Name ** At n)

||| An opened layer's node as a path, for the packages that still refuse at paths.
export
openedAt : Opened s -> JsonPath
openedAt o = placedPath (placed (snd o.place))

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
      -> (u : PolicyTuplesDesc) -> At u -> Outcome (CheckedRows s p r)
rowsOf _ _ _ _ PolicyAll _ = Done EveryRow
rowsOf s nt p r (PolicyWhere e) ua = let here = policyWherePredicate ua in mapOutcome (RowsWhere e here) (heldBy s nt p e here)

-- One policy node checked: its principal and relation declared, an imported relation refused (it is read through its
-- barrier views, never by a policy), its rows over the relation's row and the principal's claims.
checkPolicy : (s : CheckedSchema) -> NameTable (envOf s) -> (p : PolicyDesc ** At p) -> Outcome (SomePolicy s)
checkPolicy s nt (pol ** at) =
  case (lookupName nt KPrincipal pol.principal.text, lookupName nt KRelation pol.relation.text) of
    (Found p, Found r) => case definition s r of
      ImportedFrom _ => Refused (neSingleton (refusePlaced (policyRelation at) (NotImplemented ReadOfImported)))
      _ => mapOutcome (\rows => MkSomePolicy p r (MkPolicy rows (pol ** at))) (rowsOf s nt p r pol.rows (policyRowsAt at))
    (Missing, Missing) => Refused (MkNonEmpty noPrincipal [noRelation])
    (Missing, Found _) => Refused (MkNonEmpty noPrincipal [])
    (Found _, Missing) => Refused (MkNonEmpty noRelation [])
  where
    noPrincipal : Refusal
    noPrincipal = refusePlaced (policyPrincipal at) (UnknownDeclaration DeclPrincipal pol.principal.text NoNearest)
    noRelation : Refusal
    noRelation = refusePlaced (policyRelation at) (UnknownDeclaration DeclRelation pol.relation.text NoNearest)

-- One scope rule of p checked: its refinement declared, its claim held by p; through a mapping, the mapping declared,
-- its source its whole key and of the claim's type, its target of the refinement; directly, the claim of the refinement.
checkScope : (s : CheckedSchema) -> NameTable (envOf s) -> (p : Decl (envOf s) KPrincipal) -> (sc : ScopeDesc ** At sc) -> Outcome (SomeScope s)
checkScope s nt p (sc ** at) =
  case lookupName nt KRefinement sc.refinement.text of
    Missing => refuse (Grizzle.Desc.Located.scopeRefinement at) (UnknownDeclaration DeclRefinement sc.refinement.text NoNearest)
    Found n => case holdClaim s nt p sc.claims.text sc.attribute.text of
      Left k => refuse (scopeClaims at) k
      Right h =>
        let claimTy = claimType (heldSpec s h) in
        mapOutcome (\t => MkSomeScope p (MkScope n h t (sc ** at))) (through n claimTy sc.through (Grizzle.Desc.Located.scopeThrough at))
  where
    refuse : At y -> RefusalKind -> Outcome a
    refuse w k = Refused (neSingleton (refusePlaced w k))
    mismatch : Decl (envOf s) KRefinement -> QualName -> String -> Outcome a
    mismatch n rel what = refuse at (PolicyRefused (declPath (envOf s) p) rel (ScopeTypeMismatch (declName (envOf s) n) what))
    namedColumn : (m : Decl (envOf s) KRelation) -> At y -> Name -> Outcome (Column s m)
    namedColumn m w a = case userName a.text of
      NotUserName _ _ => refuse w (UnknownAttribute (declName (envOf s) m) a.text NoNearest)
      IsUserName u => case column s m u of
        Found c => Done c
        Missing => refuse w (UnknownAttribute (declName (envOf s) m) a.text NoNearest)
    through : Decl (envOf s) KRefinement -> ScalarTy (rosterOf (envOf s)) -> (t : ScopeThroughDesc) -> At t -> Outcome (CheckedThrough s)
    through n claimTy ThroughClaim _ =
      if claimTy == TyRefinement n.declSlot then Done ClaimDirect
      else mismatch n (declName (envOf s) n) (sc.claims.text ++ "." ++ sc.attribute.text)
    through n claimTy (ThroughMapping rel src tgt) ta = case lookupName nt KRelation rel.text of
      Missing => refuse (throughRelation ta) (UnknownDeclaration DeclRelation rel.text NoNearest)
      Found m =>
        andThen (namedColumn m (throughSource ta) src) $ \sc' =>
        andThen (namedColumn m (throughTarget ta) tgt) $ \tc =>
        case decEq (map Catalogue.columnPos (neToList (primaryKey s m))) [columnPos sc'] of
          No _ => refuse (throughSource ta)
                    (PolicyRefused (declPath (envOf s) p) (declName (envOf s) m) (ScopeSourceNotKey (declName (envOf s) m) src.text))
          Yes isKey =>
            if columnType s sc' /= claimTy then mismatch n (declName (envOf s) m) src.text
            else if columnType s tc /= TyRefinement n.declSlot then mismatch n (declName (envOf s) m) tgt.text
            else Done (MappedBy m sc' tc isKey)

-- One opened layer of p checked: a layer of the installation.
checkOpen : (s : CheckedSchema) -> NameTable (envOf s) -> (p : Decl (envOf s) KPrincipal) -> (l : Name ** At l) -> Outcome (Opened s)
checkOpen s nt p (l ** at) = case lookupName nt KLayer l.text of
  Found _ => Done (MkOpened p l.text (l ** at))
  Missing => Refused (neSingleton (refusePlaced at (UnknownDeclaration DeclSchema l.text NoNearest)))

-- A second policy of one (principal, relation), refused at the later one.
twice : (s : CheckedSchema) -> List (SomePolicy s) -> List Refusal
twice s = go []
  where
    same : SomePolicy s -> SomePolicy s -> Bool
    same a b = decided (decEqDecl a.principal b.principal) && decided (decEqDecl a.relation b.relation)
    go : List (SomePolicy s) -> List (SomePolicy s) -> List Refusal
    go _ [] = []
    go seen (x :: rest) = case findFirst (same x) seen of
      Found first => refusePlaced (snd (policyPlace x.policy)) (DeclaredTwice DeclPolicy (MkQualName (declName (envOf s) x.principal).schema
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
      Found first => refusePlaced (snd (scopePlace x.scope)) (DeclaredTwice DeclPolicy (MkQualName (declName (envOf s) x.principal).schema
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
      then [refusePlaced (snd (policyPlace pol.policy)) (PolicyRefused (declPath (envOf s) pol.principal) (declName (envOf s) pol.relation)
              (BesideScope (declName (envOf s) sc.scope.refinement)))]
      else []

-- An opened layer holding a relation a scope of its principal covers, refused at the open, naming each such relation.
openBesideScope : (s : CheckedSchema) -> List (SomeScope s) -> Opened s -> List Refusal
openBesideScope s scs o = concatMap one scs
  where
    inLayer : Decl (envOf s) KRelation -> Bool
    inLayer r = (declName (envOf s) r).schema == MkSchemaName o.layer
    one : SomeScope s -> List Refusal
    one sc = if not (decided (decEqDecl sc.principal o.principal)) then [] else
      map (\r => refusePlaced (snd o.place) (PolicyRefused (declPath (envOf s) o.principal) (declName (envOf s) r)
                   (OpenBesideScope o.layer (declName (envOf s) sc.scope.refinement))))
          (filter (\r => inLayer r && not (null (columnsOfRefinement s sc.scope.refinement r))) (declarations (envOf s) KRelation))

||| Every policy, scope rule and opened layer of s checked, or every refusal gathered (Admission s: only
||| checkInstallation runs this).
export
checkPolicies : (s : CheckedSchema) -> Admission s -> Outcome (CheckedPolicies s)
checkPolicies s adm =
  let nt = admissionNames adm
      ps = declarations (envOf s) KPrincipal
      scopeNodes = \p => let (d ** da) = principalNode adm p in
                         map (\x => (p, x)) (withPlaces d.scopes (places (principalScopes da)))
      openNodes = \p => let (d ** da) = principalNode adm p in
                        map (\x => (p, x)) (withPlaces d.opens (places (principalOpens da))) in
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
      Left c => Refused (neSingleton (refusePlaced (declPlace (envOf s) p).at (ClaimsNotHeld (declPath (envOf s) p) (declName (envOf s) c))))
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

-- A parameter's name, as the checker's name of its node (admission named it from one).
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
  let (desc ** ea) = endpointNode adm e
      epath = declPath (envOf s) e in
  bodyOf epath desc ea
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
    member : DeclPath -> DeclPath -> Decl (envOf s) KPrincipal -> At x -> Name -> EndpointUse -> Outcome (Binding s pol progs, EndpointUse)
    member epath ppath p mat n use =
      let q = lookupName nt KQuery n.text
          u = lookupName nt KUpdate n.text
          mine = filter (\b => b.principal == p) bs
          named = \b => case b.program of
                    BoundQuery x => isDecl q (queryDecl x)
                    BoundWrite w => isDecl u (writeDecl w) in
      case findFirst named mine of
        Found b => Done (b, use)
        Missing => case (q, u) of
          (Missing, Missing) => Refused (neSingleton (refusePlaced mat (UnknownDeclaration DeclQuery n.text NoNearest)))
          (Found d, _) => Refused (neSingleton (refusePlaced mat (EndpointProgramOutsidePrincipal epath ppath (declPath (envOf s) d))))
          (_, Found d) => Refused (neSingleton (refusePlaced mat (EndpointProgramOutsidePrincipal epath ppath (declPath (envOf s) d))))
    -- A route's path over its program's parameters: each segment a literal or one of its scalar parameters, a GET
    -- binding every parameter exactly once, a POST each it names at most once.
    pathOf : DeclPath -> DeclPath -> Method -> (ps : List (ParamSpec r)) -> (segs : NonEmpty PathSegmentDesc) -> At segs
          -> Outcome (CheckedPath ps)
    pathOf epath prog m ps segs pat =
      andThen (gatherNE segment (withPlaces1 segs (places1 pat))) $ \checked =>
        case onceView (boundBy (neToList checked)) of
          BindsTwice i => named i PathParamTwice
          Once once => case m of
            MethodPost => Done (PostPath checked once)
            MethodGet => case everyView (finsBelow (length ps)) (boundBy (neToList checked)) of
              Every every => Done (GetPath checked once every)
              LeavesUnbound i => named i GetParamUnbound
      where
        refuse : At y -> PathFault -> Outcome a
        refuse sat f = Refused (neSingleton (refusePlaced sat (RoutePath epath prog f)))
        -- A fault naming a parameter by position, by the name admission gave it.
        named : Fin (length ps) -> (Name -> PathFault) -> Outcome a
        named i f = case paramNameOf (index' ps i) of
          IsName nm => refuse pat (f nm)
          EmptyName => Internal (MkIce InCheckAccess (Unadmitted (AdmittedName (SubjectDecl prog))))
        segment : (g : PathSegmentDesc ** At g) -> Outcome (PathSegment ps)
        segment (PathLiteral t ** _) = Done (PathText t)
        segment (PathParam n ** sat) =
          case paramAt ps n of
            Missing => refuse sat (PathParamUnknown n)
            Found i => case scalarView (index' ps i) of
              IsScalar sc => Done (PathBinds i sc)
              IsRows => refuse sat (PathParamNotScalar n)
    route : DeclPath -> DeclPath -> Decl (envOf s) KPrincipal -> (r : RouteDesc ** At r) -> Outcome (CheckedRoute s pol progs)
    route epath ppath p (r ** rat) =
      andThen (member epath ppath p (routeProgram rat) r.program RouteUse) $ \(b, _) =>
        mapOutcome (MkCheckedRoute b)
          (pathOf epath (programPath b.program) r.method (boundParams b.program) r.path (routePath rat))
    -- The bindings of a door's program: every principal serving it on every login that holds that principal.
    served : DeclPath -> At x -> Name -> Outcome (NonEmpty (Served s pol progs))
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
          (Missing, Missing) => Refused (neSingleton (refusePlaced mat (UnknownDeclaration DeclQuery n.text NoNearest)))
          _ => Refused (neSingleton (refusePlaced mat (McpRefused epath (ToolUnserved n))))
    -- A door's principal served under two of its logins: a caller's claims choose the principal, never the login.
    twoLogins : DeclPath -> At x -> CheckedEndpoint s pol progs -> List Refusal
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
            Found (_, other) => [refusePlaced at (McpRefused epath (PrincipalTwoLogins (declPath (envOf s) p) (declPath (envOf s) other) (declPath (envOf s) sv.login)))]
            Missing => go ((p, sv.login) :: seen) bsx rest
    -- An SQL tool: its name, its login's, no other tool's (a program tool's, or another SQL tool's), its login a
    -- declared psql login, its audit an update program taking the call's statements, served as a tool is.
    sqlTool : DeclPath -> List Name -> List Name -> (q : SqlToolDesc ** At q) -> Outcome (CheckedSqlTool s pol progs)
    sqlTool epath programs others (q ** qat) =
      let twice = elem q.login programs || count (== q.login) others > 1 in
      if twice then Refused (neSingleton (refusePlaced (sqlToolLogin qat) (SqlToolRefused epath q.login SqlToolNamedTwice)))
      else case lookupName nt KPsqlLogin q.login.text of
        Missing => Refused (neSingleton (refusePlaced (sqlToolLogin qat) (UnknownDeclaration DeclPsqlLogin q.login.text NoNearest)))
        Found l => andThen (served epath (sqlToolAudit qat) q.audit) $ \svs@(MkNonEmpty sv _) =>
          let prog = sv.binding.program in
          case decEq (auditShaped prog) True of
            Yes shaped => Done (MkCheckedSqlTool l q.budget prog shaped svs)
            No _ => Refused (neSingleton (refusePlaced (sqlToolAudit qat)
                      (SqlToolRefused epath q.login (SqlToolAuditUnshaped (programPath prog)))))
    bodyOf : DeclPath -> (desc : EndpointDesc) -> At desc -> Outcome (CheckedEndpoint s pol progs)
    bodyOf epath (EndpointHttp n login principal routes) ea =
      case (lookupName nt KPrincipal principal.text, lookupName nt KLogin login.text) of
        (Missing, _) => Refused (neSingleton (refusePlaced (endpointHttpPrincipal ea) (UnknownDeclaration DeclPrincipal principal.text NoNearest)))
        (_, Missing) => Refused (neSingleton (refusePlaced (endpointHttpLoginRole ea) (UnknownDeclaration DeclLoginRole login.text NoNearest)))
        (Found p, Found l) =>
          let ppath = declPath (envOf s) p
              held = if holdsPrincipal s l p then [] else [refusePlaced (endpointHttpLoginRole ea) (EndpointPrincipalNotInLogin epath ppath (declPath (envOf s) l))] in
          refused held $ mapOutcome (MkCheckedEndpoint e . HttpBody l) (gatherNE (route epath ppath p) (withPlaces1 routes (places1 (endpointHttpRoutes ea))))
    bodyOf epath (EndpointMcp nm ttl dsc apps tools sqls rs) ea =
      andThen (both (gatherNE (\(t ** ta) => mapOutcome (MkMcpTool (toolUse t.ui)) (served epath (toolProgram ta) t.program))
                              (withPlaces1 tools (places1 (endpointMcpTools ea))))
                    (gatherAll (sqlTool epath (map (.program) (neToList tools)) (map (.login) sqls)) (withPlaces sqls (places (endpointMcpSqlTools ea))))) $ \(ts, qs) =>
        let body = McpBody (EndpointMcp nm ttl dsc apps tools sqls rs) ItIsMcp ts qs
            door = MkCheckedEndpoint e body in
        refused (twoLogins epath (endpointMcpTools ea) door) (Done door)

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
    nodes : List (DeclPath, (d : EndpointDesc ** At d))
    nodes = map (\e => (declPath (envOf s) e, endpointNode adm e)) (declarations (envOf s) KEndpoint)
    tools : List (DeclPath, (t : ToolDesc ** At t))
    tools = concatMap toolsOf nodes
      where
        toolsOf : (DeclPath, (d : EndpointDesc ** At d)) -> List (DeclPath, (t : ToolDesc ** At t))
        toolsOf (e, (EndpointMcp _ _ _ _ ts _ _ ** at)) = map (\tp => (e, tp)) (neToList (withPlaces1 ts (places1 (endpointMcpTools at))))
        toolsOf (_, (EndpointHttp _ _ _ _ ** _)) = []
    routes : List (DeclPath, Nat, Name)
    routes = concatMap (\(e, (d ** _)) => case d of
               EndpointHttp _ _ _ rs => map (\(j, r) => (e, j, r.program)) (neToList (numbered rs))
               EndpointMcp _ _ _ _ _ _ _ => []) nodes
    confirmed : (DeclPath, (t : ToolDesc ** At t)) -> List Refusal
    confirmed (_, (MkTool _ _ ConfirmNone _ ** _)) = []
    confirmed (e, (t ** tat)) =
      map (\(on, k, _) => refusePlaced (toolConfirm tat) (McpRefused e (ConfirmedRouted t.program on k))) (filter (\(_, _, p) => p.text == t.program.text) routes)
      ++ map (\(on, _) => refusePlaced (toolConfirm tat) (McpRefused e (ConfirmDiffers t.program on)))
           (filter (\(_, (u ** _)) => u.program.text == t.program.text && not (sameConfirm u.confirm t.confirm)) tools)

||| Every principal bound to each admitted program it serves and every endpoint checked, or every refusal gathered
||| (Admission s: only checkInstallation runs this).
export
checkBindings : {s : CheckedSchema} -> Admission s -> (pol : CheckedPolicies s) -> (progs : AdmittedPrograms s)
             -> Outcome (CheckedBindings s pol progs)
checkBindings adm pol progs =
  andThen (mapOutcome concat (gatherAll (principalBindings s pol progs) (declarations (envOf s) KPrincipal))) $ \bs =>
  refused (confirmsOnly s adm) $
  mapOutcome (MkCheckedBindings bs) (gatherAll (checkEndpoint s adm bs) (declarations (envOf s) KEndpoint))
