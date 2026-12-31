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
import Grizzle.Roster
import Grizzle.Schema.Env
import Grizzle.Check.Resolve
import Grizzle.Check.Catalogue
import Grizzle.Regex.Are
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

||| Every policy, write admission, scope rule and opened layer of s checked: at most one policy and one admission a
||| (principal, relation) and one scope a (principal, refinement); no policy and no opened layer over a relation a scope
||| of its principal covers. An admission reaches no row of its relation, so it stands beside any of the others.
export
record CheckedPolicies (s : CheckedSchema) where
  constructor MkCheckedPolicies
  all : List (SomePolicy s)
  admissions : List (SomePolicy s)
  scopes : List (SomeScope s)
  opened : List (Opened s)

export
policies : CheckedPolicies s -> List (SomePolicy s)
policies = (.all)

||| Every principal's write admissions: the predicate each states names the row of its relation that must stand for any
||| write of the principal to run.
export
writeAdmissions : CheckedPolicies s -> List (SomePolicy s)
writeAdmissions = (.admissions)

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
rowsOf s nt p r at (PolicyAdmitsWrites e) = let here = at ++ [AtKey "predicate"] in mapOutcome (RowsWhere here e) (heldBy s nt p here e)
rowsOf _ _ _ _ _ PolicyAll = Done EveryRow
rowsOf s nt p r at (PolicyWhere e) = let here = at ++ [AtKey "predicate"] in mapOutcome (RowsWhere here e) (heldBy s nt p here e)

-- One policy node checked: its principal and relation declared, an imported relation refused (it is read through its
-- barrier views, never by a policy), its rows over the relation's row and the principal's claims.
checkPolicy : (s : CheckedSchema) -> NameTable (envOf s) -> (JsonPath, PolicyDesc) -> Outcome (SomePolicy s)
checkPolicy s nt (at, pol) =
  case (lookupName nt KPrincipal pol.principal, lookupName nt KRelation pol.relation) of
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

-- Whether a policy node states a write admission, no rows of its relation.
isAdmission : (JsonPath, PolicyDesc) -> Bool
isAdmission (_, pol) = case pol.rows of
  PolicyAdmitsWrites _ => True
  _ => False

-- A write admission of a principal that calls no update program admits nothing: refused at its node.
deadAdmission : (s : CheckedSchema) -> SomePolicy s -> List Refusal
deadAdmission s a = case principalUpdates s a.principal of
  [] => [refuseAt (policyAt a.policy) (PolicyRefused (declPath (envOf s) a.principal) (declName (envOf s) a.relation) AdmissionWithoutWrites)]
  _ :: _ => []

-- One scope rule of p checked: its refinement declared, its claim held by p; through a mapping, the mapping declared,
-- its source its whole key and of the claim's type, its target of the refinement; directly, the claim of the refinement.
checkScope : (s : CheckedSchema) -> NameTable (envOf s) -> (p : Decl (envOf s) KPrincipal) -> (JsonPath, ScopeDesc) -> Outcome (SomeScope s)
checkScope s nt p (at, sc) =
  case lookupName nt KRefinement sc.refinement of
    Missing => refuse (at ++ [AtKey "refinement"]) (UnknownDeclaration DeclRefinement sc.refinement.text NoNearest)
    Found n => case holdClaim s nt p sc.claims sc.attribute.text of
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
    namedColumn m w a = case identName a.text of
      NotIdentName _ => refuse w (UnknownAttribute (OfDecl (declName (envOf s) m)) a.text NoNearest)
      IsIdentName u => case column s m u of
        Found c => Done c
        Missing => refuse w (UnknownAttribute (OfDecl (declName (envOf s) m)) a.text NoNearest)
    through : Decl (envOf s) KRefinement -> ScalarTy (rosterOf (envOf s)) -> ScopeThroughDesc -> Outcome (CheckedThrough s)
    through n claimTy ThroughClaim =
      if claimTy == TyRefinement n.declSlot then Done ClaimDirect
      else mismatch n (declName (envOf s) n) (ScopeClaim sc.claims sc.attribute)
    through n claimTy (ThroughMapping rel src tgt) = case lookupName nt KRelation rel of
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
checkOpen s nt p (at, l) = case lookupName nt KLayer l of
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
      Found first => refuseAt (policyAt x.policy) (PolicyTwice (declName (envOf s) x.principal) CoversRelation (declName (envOf s) x.relation).name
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
      Found first => refuseAt (scopeAt x.scope) (PolicyTwice (declName (envOf s) x.principal) CoversScope (declName (envOf s) x.scope.refinement).name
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
  andThen (gatherAll (checkPolicy s nt) (filter (not . isAdmission) (policyNodes adm))) $ \pols =>
  andThen (gatherAll (checkPolicy s nt) (filter isAdmission (policyNodes adm))) $ \admits =>
  andThen (gatherAll (\(p, n) => checkScope s nt p n) (concatMap scopeNodes ps)) $ \scs =>
  andThen (gatherAll (\(p, n) => checkOpen s nt p n) (concatMap openNodes ps)) $ \ops =>
  refused (twice s pols ++ twice s admits ++ concatMap (deadAdmission s) admits ++ twiceScoped s scs ++ concatMap (besideScope s scs) pols ++ concatMap (openBesideScope s scs) ops)
    (Done (MkCheckedPolicies pols admits scs ops))


-- ---------------------------------------------------------------------------------------------------------------
-- Bindings

||| An admitted program as a binding reaches it.
public export
data BoundProgram : (s : CheckedSchema) -> AdmittedPrograms s -> Type where
  BoundQuery : AdmittedQuery s -> BoundProgram s progs
  BoundSnapshot : AdmittedSnapshot s -> BoundProgram s progs
  BoundWrite : AdmittedWrite s -> BoundProgram s progs

export
programClaimsOf : BoundProgram s progs -> List (Decl (envOf s) KClaims)
programClaimsOf (BoundQuery q) = queryClaims q
programClaimsOf (BoundSnapshot sn) = snapshotClaims sn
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
boundParams (BoundSnapshot sn) = snapshotParams sn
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

||| The HTTP methods that carry or admit a request body (every method other than GET).
public export
data BodyMethod = MPost | MPut | MPatch | MDelete

public export
bodyMethodOf : BodyMethod -> Method
bodyMethodOf MPost = MethodPost
bodyMethodOf MPut = MethodPut
bodyMethodOf MPatch = MethodPatch
bodyMethodOf MDelete = MethodDelete

||| A checked URL query parameter of a route over its program's parameters `ps`: its URL key, the scalar parameter
||| position it binds, and its presence (`required` or `defaulted`).
public export
record CheckedQueryParam (ps : List (ParamSpec r)) where
  constructor MkCheckedQueryParam
  queryName : Name
  paramIdx : Fin (length ps)
  0 scalar : ScalarParamIs (index' ps paramIdx)
  presence : QueryPresenceDesc

||| A checked HTTP cache policy of a GET route over its program's parameters `ps`: a validator binds its
||| `If-None-Match` scalar parameter by position.
public export
data CheckedCache : List (ParamSpec r) -> Type where
  CheckedNoStore : CheckedCache ps
  CheckedNoCache : CheckedCache ps
  CheckedPrivateMaxAge : PositiveInt -> CheckedCache ps
  CheckedImmutable : CheckedCache ps
  CheckedValidator : (ifNoneMatchIdx : Fin (length ps))
                  -> (0 scalar : ScalarParamIs (index' ps ifNoneMatchIdx))
                  -> (target : ValidatorTargetDesc)
                  -> (stampField : Name)
                  -> (matchedField : Name)
                  -> CheckedCache ps

||| A checked HTTP `If-Match` precondition binding of a write route over its program's parameters `ps`.
public export
data CheckedIfMatch : List (ParamSpec r) -> Type where
  CheckedIfMatchNone : CheckedIfMatch ps
  CheckedIfMatchParam : (paramIdx : Fin (length ps))
                     -> (0 scalar : ScalarParamIs (index' ps paramIdx))
                     -> CheckedIfMatch ps

||| Parameter positions bound by HTTP headers (`If-None-Match` on a validator GET, or `If-Match` on a write).
public export
boundByHeaders : CheckedCache ps -> CheckedIfMatch ps -> List (Fin (length ps))
boundByHeaders (CheckedValidator i _ _ _ _) CheckedIfMatchNone = [i]
boundByHeaders (CheckedValidator i _ _ _ _) (CheckedIfMatchParam j _) = [i, j]
boundByHeaders _ (CheckedIfMatchParam j _) = [j]
boundByHeaders _ CheckedIfMatchNone = []

||| All parameter positions bound by a route's path segments, URL query parameters, and HTTP headers.
public export
boundByRoute : List (PathSegment ps) -> List (CheckedQueryParam ps) -> CheckedCache ps -> CheckedIfMatch ps -> List (Fin (length ps))
boundByRoute segs qs cache im = boundBy segs ++ map (.paramIdx) qs ++ boundByHeaders cache im

||| How a route binds its program's parameters across its path, query and HTTP headers: a GET holds its cache policy
||| (never `If-Match`) and binds every parameter exactly once; a write method holds its `If-Match` binding (always
||| `noStore`) and binds each named parameter at most once, the rest by its body.
public export
data CheckedPath : List (ParamSpec r) -> Type where
  GetPath  : (segments : NonEmpty (PathSegment ps))
          -> (query : List (CheckedQueryParam ps))
          -> (cache : CheckedCache ps)
          -> (0 once : bindsOnce (boundByRoute (neToList segments) query cache CheckedIfMatchNone) = True)
          -> (0 every : bindsAll (finsBelow (length ps)) (boundByRoute (neToList segments) query cache CheckedIfMatchNone) = True)
          -> CheckedPath ps
  BodyPath : (method : BodyMethod)
          -> (segments : NonEmpty (PathSegment ps))
          -> (query : List (CheckedQueryParam ps))
          -> (ifMatch : CheckedIfMatch ps)
          -> (0 once : bindsOnce (boundByRoute (neToList segments) query CheckedNoStore ifMatch) = True)
          -> CheckedPath ps

||| A route of an HTTP endpoint: the binding it calls, its checked path and query bindings, and its declared HTTP
||| success status.
public export
record CheckedRoute (s : CheckedSchema) (pol : CheckedPolicies s) (progs : AdmittedPrograms s) where
  constructor MkCheckedRoute
  binding : Binding s pol progs
  path : CheckedPath (boundParams binding.program)
  status : SuccessStatus

||| Whether a program audits an SQL tool's calls: an update program whose one parameter is a relation of one
||| text attribute, which takes the call's statements.
public export
auditShaped : BoundProgram s progs -> Bool
auditShaped (BoundQuery _) = False
auditShaped (BoundSnapshot _) = False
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

||| A route's declared HTTP success status.
public export
routeCheckedStatus : CheckedRoute s pol progs -> SuccessStatus
routeCheckedStatus r = r.status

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
  ||| An MCP door: its node, its tools in its node's order, its SQL tools, and the proof that at least one of the two
  ||| is non-empty. It names no login of its own.
  McpBody  : (node : EndpointDesc) -> (0 mcp : IsMcp node) -> (tools : List (McpTool s pol progs))
          -> (sqlTools : List (CheckedSqlTool s pol progs))
          -> (0 nonEmpty : (isNil tools && isNil sqlTools) = False) -> EndpointBody s pol progs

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
  McpBody _ _ ts qs _ => nubBy (\a, b => decided (decEqDecl a b))
                               (concatMap (\t => map (.login) (neToList t.served)) ts
                                 ++ concatMap (\q => map (.login) (neToList q.audit)) qs)

export
endpointKind : CheckedEndpoint s pol progs -> EndpointKind
endpointKind e = case e.body of
  HttpBody _ _ => HttpEndpoint
  McpBody (EndpointMcp _ _ _ AppsReads _ _ _) _ _ _ _ => McpReadsOnly
  McpBody (EndpointMcp _ _ _ AppsReadsAndWrites _ _ _) _ _ _ _ => McpReadsAndWrites
  McpBody (EndpointHttp _ _ _ _) ItIsMcp _ _ _ impossible

||| Each member of an endpoint: a route's binding, or each binding a tool runs under with how an app reaches it (a
||| tool's every login's), then each SQL tool's audit's (the model's alone: no app calls it), each proved under its own
||| principal.
export
endpointMembers : CheckedEndpoint s pol progs -> NonEmpty (Binding s pol progs, EndpointUse)
endpointMembers e = case e.body of
  HttpBody _ rs => neMap (\r => (r.binding, RouteUse)) rs
  McpBody _ _ (t :: ts) qs _ =>
    let one = \x => neMap (\sv => (sv.binding, x.use)) x.served
        MkNonEmpty b bs = one t in
    MkNonEmpty b (bs ++ concatMap (neToList . one) ts ++ concatMap (\q => map (\sv => (sv.binding, ModelTool)) (neToList q.audit)) qs)
  McpBody _ _ [] (q :: qs) _ =>
    let one = \x => neMap (\sv => (sv.binding, ModelTool)) x.audit
        MkNonEmpty b bs = one q in
    MkNonEmpty b (bs ++ concatMap (neToList . one) qs)
  McpBody _ _ [] [] Refl impossible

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
  McpBody _ _ ts qs nonEmpty =>
    let all = concatMap (\t => map (\sv => (sv, t.use)) (neToList t.served)) ts
                ++ concatMap (\q => map (\sv => (sv, ModelTool)) (neToList q.audit)) qs in
    case group all of
      (x :: xs) => MkNonEmpty x xs
      [] => fallback ts qs nonEmpty
  where
    singleton : a -> NonEmpty a
    singleton x = MkNonEmpty x []
    fallback : (ts : List (McpTool s pol progs)) -> (qs : List (CheckedSqlTool s pol progs))
            -> (0 _ : (isNil ts && isNil qs) = False) -> NonEmpty (EndpointSlice s pol progs)
    fallback (t :: _) _ _ =
      let MkNonEmpty sv _ = t.served in
      singleton (MkEndpointSlice sv.login (bindingPrincipal sv.binding) (singleton (sv.binding, t.use)))
    fallback [] (q :: _) _ =
      let MkNonEmpty sv _ = q.audit in
      singleton (MkEndpointSlice sv.login (bindingPrincipal sv.binding) (singleton (sv.binding, ModelTool)))
    fallback [] [] Refl impossible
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
  McpBody _ _ _ _ _ => []

||| An MCP endpoint's SQL tools; an HTTP endpoint has none.
export
endpointSqlTools : CheckedEndpoint s pol progs -> List (CheckedSqlTool s pol progs)
endpointSqlTools e = case e.body of
  HttpBody _ _ => []
  McpBody _ _ _ qs _ => qs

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
sameProgram (BoundSnapshot a) (BoundSnapshot b) = decided (decEqDecl (snapshotDecl a) (snapshotDecl b))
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
  andThen (gatherAll snap (concatMap snapshotOf (principalReads s p))) $ \sns =>
  mapOutcome ((qs ++ sns) ++) (gatherAll write (principalUpdates s p))
  where
    bind : BoundProgram s progs -> Outcome (Binding s pol progs)
    bind bp = case covered (programClaimsOf bp) (principalClaims s p) of
      Right ok => Done (MkBinding p bp ok)
      Left c => Refused (neSingleton (refuseAt (declAt (envOf s) p) (ClaimsNotHeld (declPath (envOf s) p) (declName (envOf s) c))))
    -- a read of a relation is a policy's, no program's
    queryOf : ReadTarget s -> List (Decl (envOf s) KQuery)
    queryOf (ReadsQuery q) = [q]
    queryOf (ReadsRelation _) = []
    queryOf (ReadsSnapshot _) = []
    snapshotOf : ReadTarget s -> List (Decl (envOf s) KSnapshot)
    snapshotOf (ReadsSnapshot sn) = [sn]
    snapshotOf (ReadsQuery _) = []
    snapshotOf (ReadsRelation _) = []
    query : Decl (envOf s) KQuery -> Outcome (Binding s pol progs)
    query d = case admittedQuery progs d of
      Found q => bind (BoundQuery q)
      Missing => Internal (MkIce InCheckAccess (Disagreed AdmissionAccess (SubjectDecl (declPath (envOf s) d))))
    snap : Decl (envOf s) KSnapshot -> Outcome (Binding s pol progs)
    snap d = case admittedSnapshot progs d of
      Found sn => bind (BoundSnapshot sn)
      Missing => Internal (MkIce InCheckAccess (Disagreed AdmissionAccess (SubjectDecl (declPath (envOf s) d))))
    write : Decl (envOf s) KUpdate -> Outcome (Binding s pol progs)
    write d = case admittedWrite progs d of
      Found w => bind (BoundWrite w)
      Missing => Internal (MkIce InCheckAccess (Disagreed AdmissionAccess (SubjectDecl (declPath (envOf s) d))))

||| A parameter's name, as the checker's name of its node (admission named it from one).
export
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

scalarParamTy : (p : ParamSpec r) -> (0 _ : ScalarParamIs p) -> ScalarTy r
scalarParamTy (ScalarParam _ t) IsScalarParam = t
scalarParamTy (RowsParam _ _) IsScalarParam impossible

-- Parses an exact RFC 8259 integer (`-?(0|[1-9][0-9]*)`) without fraction or exponent.
parseIntChars : List Char -> Maybe Integer
parseIntChars ['0'] = Just 0
parseIntChars ['-', '0'] = Just 0
parseIntChars ('-' :: cs@(c :: _)) =
  if '1' <= c && c <= '9' && all isAsciiDigit cs
    then Just (negate (accDigits 0 cs))
    else Nothing
  where
    accDigits : Integer -> List Char -> Integer
    accDigits acc [] = acc
    accDigits acc (d :: ds) = accDigits (acc * 10 + cast (ord d - ord '0')) ds
parseIntChars cs@(c :: _) =
  if '1' <= c && c <= '9' && all isAsciiDigit cs
    then Just (accDigits 0 cs)
    else Nothing
  where
    accDigits : Integer -> List Char -> Integer
    accDigits acc [] = acc
    accDigits acc (d :: ds) = accDigits (acc * 10 + cast (ord d - ord '0')) ds
parseIntChars [] = Nothing

record Rfc8259Number where
  constructor MkRfc8259Number
  intDigits : List Char
  fracDigits : List Char
  expNeg : Bool
  expDigits : List Char

-- Exact RFC 8259 number grammar (`^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?$`), matching edge `scalarJson`.
parseRfc8259Number : List Char -> Maybe Rfc8259Number
parseRfc8259Number raw = case raw of
  ('-' :: cs) => intPart cs
  cs => intPart cs
  where
    expPart : List Char -> List Char -> List Char -> Maybe Rfc8259Number
    expPart ip fp [] = Just (MkRfc8259Number ip fp False [])
    expPart ip fp (e :: rest) =
      if e == 'e' || e == 'E' then
        let (neg, digits) = case rest of
              ('-' :: ds) => (True, ds)
              ('+' :: ds) => (False, ds)
              ds => (False, ds) in
        if not (isNil digits) && all isAsciiDigit digits
          then Just (MkRfc8259Number ip fp neg digits)
          else Nothing
      else Nothing

    fracPart : List Char -> List Char -> Maybe Rfc8259Number
    fracPart ip [] = Just (MkRfc8259Number ip [] False [])
    fracPart ip ('.' :: ds) =
      let (fDigits, afterFrac) = span isAsciiDigit ds in
      if isNil fDigits then Nothing else expPart ip fDigits afterFrac
    fracPart ip rest = expPart ip [] rest

    intPart : List Char -> Maybe Rfc8259Number
    intPart ('0' :: rest) = fracPart ['0'] rest
    intPart (c :: rest) =
      if '1' <= c && c <= '9' then
        let (more, afterInt) = span isAsciiDigit rest in
        fracPart (c :: more) afterInt
      else Nothing
    intPart [] = Nothing

clampBits32 : Integer -> Bits32
clampBits32 x =
  if x <= 0 then 0
  else if x >= 4294967295 then 4294967295
  else cast x

parseExpMag : Integer -> List Char -> Integer
parseExpMag acc [] = acc
parseExpMag acc (c :: cs) = parseExpMag (acc * 10 + cast (ord c - ord '0')) cs

-- Bounds an RFC 8259 numeric text the same way `Decimal.fromText` and PostgreSQL 19 `set_var_from_str` do:
-- exponent magnitude first (ignoring leading zeros), then post-exponent significant integer digits and display scale.
rfc8259NumericFault : Rfc8259Number -> Lookup LiteralFault
rfc8259NumericFault n =
  let expMag = parseExpMag 0 (dropWhile (== '0') n.expDigits) in
  case checkNumericExponent expMag of
    Found fault => Found fault
    Missing =>
      let exp : Integer = if n.expNeg then negate expMag else expMag
          (leadZeros, sigDigits) = span (== '0') (n.intDigits ++ n.fracDigits)
          isZero = isNil sigDigits
          sigPoint : Integer = cast (length n.intDigits) + exp - cast (length leadZeros)
          dscale : Integer = max 0 (cast (length n.fracDigits) - exp) in
      case (if not isZero && sigPoint > 0 then checkNumericLimit NumericIntegerDigits (clampBits32 sigPoint) else Missing) of
        Found fault => Found fault
        Missing => checkNumericLimit NumericFractionDigits (clampBits32 dscale)

-- Whether a range-checked RFC 8259 numeric text fits `numeric(pr, sc)` at its post-exponent display scale, matching
-- `packages/run/src/kit.ts` `fitsNumeric(Decimal.fromText(text), pr, sc)`.
fixedRfc8259Fits : Bits32 -> Int32 -> Rfc8259Number -> Bool
fixedRfc8259Fits pr sc n =
  let p : Integer = cast pr
      scI : Integer = cast sc
      expMag = parseExpMag 0 (dropWhile (== '0') n.expDigits)
      exp : Integer = if n.expNeg then negate expMag else expMag
      (leadZeros, sigDigits) = span (== '0') (n.intDigits ++ n.fracDigits)
      isZero = isNil sigDigits
      sigPoint : Integer = cast (length n.intDigits) + exp - cast (length leadZeros)
      dscale : Integer = max 0 (cast (length n.fracDigits) - exp) in
  if scI >= 0 then
    dscale <= scI && (isZero || sigPoint <= p - scI)
  else
    let trailing : Integer =
          cast (length (takeWhile (== '0') (reverse sigDigits)))
            + (sigPoint - cast (length sigDigits)) in
    dscale == 0 && (isZero || (trailing >= negate scI && sigPoint <= p - scI))

data QueryDefaultCheck : Type where
  DefaultAdmitted : QueryDefaultCheck
  DefaultInvalidSyntax : QueryDefaultCheck
  DefaultLiteralFault : LiteralFault -> QueryDefaultCheck

-- Whether a query parameter's default text fits its scalar wire type and PostgreSQL 19's numeric bounds (matching edge
-- `scalarJson` and runtime codecs). Out-of-range numeric defaults fail with `DefaultLiteralFault` (GZ0102); syntax
-- mismatches fail with `DefaultInvalidSyntax` (GZ0804).
checkQueryDefault : (s : CheckedSchema) -> ScalarTy (rosterOf (envOf s)) -> PgText -> QueryDefaultCheck
checkQueryDefault s ty v = go 2 ty
  where
    cs : List Char
    cs = unpack v.raw
    boolCheck : Bool -> QueryDefaultCheck
    boolCheck True = DefaultAdmitted
    boolCheck False = DefaultInvalidSyntax
    checkIntegral : List Char -> QueryDefaultCheck
    checkIntegral ['0'] = DefaultAdmitted
    checkIntegral ['-', '0'] = DefaultAdmitted
    checkIntegral ('-' :: ds@(c :: _)) =
      if '1' <= c && c <= '9' && all isAsciiDigit ds
        then case checkNumericLimit NumericIntegerDigits (clampBits32 (cast (length ds))) of
          Found fault => DefaultLiteralFault fault
          Missing => DefaultAdmitted
        else DefaultInvalidSyntax
    checkIntegral ds@(c :: _) =
      if '1' <= c && c <= '9' && all isAsciiDigit ds
        then case checkNumericLimit NumericIntegerDigits (clampBits32 (cast (length ds))) of
          Found fault => DefaultLiteralFault fault
          Missing => DefaultAdmitted
        else DefaultInvalidSyntax
    checkIntegral [] = DefaultInvalidSyntax
    go : Nat -> ScalarTy (rosterOf (envOf s)) -> QueryDefaultCheck
    go Z _ = DefaultInvalidSyntax
    go (S k) (TyRefinement sl) = go k (refinementBaseTy s (MkDecl sl))
    go (S _) TyBool = boolCheck (v.raw == "true" || v.raw == "false")
    go (S _) TyInt2 = boolCheck $ case parseIntChars cs of
      Just n => (-32768) <= n && n <= 32767
      Nothing => False
    go (S _) TyInt4 = boolCheck $ case parseIntChars cs of
      Just n => (-2147483648) <= n && n <= 2147483647
      Nothing => False
    go (S _) TyInt8 = boolCheck $ case parseIntChars cs of
      Just n => (-9223372036854775808) <= n && n <= 9223372036854775807
      Nothing => False
    go (S _) TyNatural = boolCheck $ case cs of
      ('-' :: _) => False
      _ => case parseIntChars cs of
        Just n => 0 <= n && n <= 9223372036854775807
        Nothing => False
    go (S _) (TyNumeric NumericIntegral) = checkIntegral cs
    go (S _) TyFloat4 = case parseRfc8259Number cs of
      Just _ => DefaultAdmitted
      Nothing => DefaultInvalidSyntax
    go (S _) TyFloat8 = case parseRfc8259Number cs of
      Just _ => DefaultAdmitted
      Nothing => DefaultInvalidSyntax
    go (S _) (TyNumeric NumericAny) = case parseRfc8259Number cs of
      Nothing => DefaultInvalidSyntax
      Just n => case rfc8259NumericFault n of
        Found fault => DefaultLiteralFault fault
        Missing => DefaultAdmitted
    go (S _) (TyNumeric (NumericFixed pr sc _)) = case parseRfc8259Number cs of
      Nothing => DefaultInvalidSyntax
      Just n => case rfc8259NumericFault n of
        Found fault => DefaultLiteralFault fault
        Missing =>
          if fixedRfc8259Fits pr sc n
            then DefaultAdmitted
            else DefaultLiteralFault (NumericOutsideFixedPrecision v.raw pr sc)
    go (S _) _ = DefaultAdmitted

-- Whether a validator `ifNoneMatchParam` type is plain text (or a text refinement with no CHECK predicate or pattern;
-- a byte bound alone admits `""`).
validatorParamUncheckedText : (s : CheckedSchema) -> ScalarTy (rosterOf (envOf s)) -> Bool
validatorParamUncheckedText _ TyText = True
validatorParamUncheckedText s (TyRefinement sl) =
  let d = MkDecl {e = envOf s} sl in
  case (refinementBaseTy s d, refinementCheck s d, refinementFacts s d) of
    (TyText, ValuesUnchecked, TextFacts ct) => isNil ct.patterns
    _ => False
validatorParamUncheckedText _ _ = False

-- RFC 3986 §2.3 unreserved character: A-Z, a-z, 0-9, '-', '.', '_', '~'.
isRfc3986Unreserved : Char -> Bool
isRfc3986Unreserved c =
  ('A' <= c && c <= 'Z')
  || ('a' <= c && c <= 'z')
  || ('0' <= c && c <= '9')
  || c == '-' || c == '.' || c == '_' || c == '~'

-- A route literal path segment holds only RFC 3986 unreserved characters and is neither '.' nor '..', so it has one
-- canonical spelling in URLs, OpenAPI documents, and generated clients.
isValidPathLiteral : Name -> Bool
isValidPathLiteral t = t.text /= "." && t.text /= ".." && all isRfc3986Unreserved (unpack t.text)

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

-- A bound program's declaration path.
boundProgramPath : (s : CheckedSchema) -> {0 progs : AdmittedPrograms s} -> BoundProgram s progs -> DeclPath
boundProgramPath s (BoundQuery q) = declPath (envOf s) (queryDecl q)
boundProgramPath s (BoundSnapshot sn) = declPath (envOf s) (snapshotDecl sn)
boundProgramPath s (BoundWrite w) = declPath (envOf s) (writeDecl w)

-- A checked path's HTTP method.
routeMethodOf : CheckedPath ps -> Method
routeMethodOf (GetPath _ _ _ _ _) = MethodGet
routeMethodOf (BodyPath m _ _ _ _) = bodyMethodOf m

-- A checked path's segments.
routeSegsOf : CheckedPath ps -> List (PathSegment ps)
routeSegsOf (GetPath segs _ _ _ _) = neToList segs
routeSegsOf (BodyPath _ segs _ _ _) = neToList segs

-- Whether two checked paths reach some URL path in common (heterogeneous in parameter lists).
segOverlap : List (PathSegment ps1) -> List (PathSegment ps2) -> Bool
segOverlap [] [] = True
segOverlap (PathText a :: as) (PathText b :: bs) = a.text == b.text && segOverlap as bs
segOverlap (_ :: as) (_ :: bs) = segOverlap as bs
segOverlap _ _ = False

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
      case (lookupName nt KPrincipal principal, lookupName nt KLogin login) of
        (Missing, _) => Refused (neSingleton (refuseAt (at ++ [AtKey "principal"]) (UnknownDeclaration DeclPrincipal principal.text NoNearest)))
        (_, Missing) => Refused (neSingleton (refuseAt (at ++ [AtKey "loginRole"]) (UnknownDeclaration DeclLoginRole login.text NoNearest)))
        (Found p, Found l) =>
          let ppath = declPath (envOf s) p
              held = if holdsPrincipal s l p then [] else [refuseAt (at ++ [AtKey "loginRole"]) (EndpointPrincipalNotInLogin epath ppath (declPath (envOf s) l))] in
          refused held $
            andThen (gatherNE (route epath ppath p at) (numbered routes)) $ \checked =>
              refused (overlaps epath at (neToList (numbered checked)))
                (Done (MkCheckedEndpoint e (HttpBody l checked)))
    EndpointMcp nm ttl dsc apps tools sqls rs =>
      case (tools, sqls) of
        ([], []) => Refused (neSingleton (refuseAt at (NothingGiven McpEndpointTools)))
        _ =>
          andThen (both (gatherAll (\(j, t) => mapOutcome (MkMcpTool (toolUse t.ui)) (served epath (at ++ [AtKey "tools", AtIndex j, AtKey "program"]) t.program))
                                   (numberedList tools))
                        (gatherAll (sqlTool epath at (map (.program) tools) (map (.login) sqls)) (numberedList sqls))) $ \(ts, qs) =>
            case decEq (isNil ts && isNil qs) False of
              Yes nonEmpty =>
                let body = McpBody (EndpointMcp nm ttl dsc apps tools sqls rs) ItIsMcp ts qs nonEmpty
                    door = MkCheckedEndpoint e body in
                refused (twoLogins epath at door) (Done door)
              No _ => Refused (neSingleton (refuseAt at (NothingGiven McpEndpointTools)))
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
    programPath (BoundSnapshot sn) = declPath (envOf s) (snapshotDecl sn)
    programPath (BoundWrite w) = declPath (envOf s) (writeDecl w)
    -- Whether a binding's program is the declaration a name resolved to.
    isDecl : Lookup (Decl (envOf s) k) -> Decl (envOf s) k -> Bool
    isDecl (Found d) d' = d == d'
    isDecl Missing _ = False
    -- A program an endpoint names: resolved by the name table, then found among the principal's bindings by its
    -- declaration.
    member : DeclPath -> DeclPath -> Decl (envOf s) KPrincipal -> (JsonPath, Name, EndpointUse) -> Outcome (Binding s pol progs, EndpointUse)
    member epath ppath p (mat, n, use) =
      let q = lookupName nt KQuery n
          sn = lookupName nt KSnapshot n
          u = lookupName nt KUpdate n
          mine = filter (\b => b.principal == p) bs
          named = \b => case b.program of
                    BoundQuery x => isDecl q (queryDecl x)
                    BoundSnapshot x => isDecl sn (snapshotDecl x)
                    BoundWrite w => isDecl u (writeDecl w) in
      case findFirst named mine of
        Found b => Done (b, use)
        Missing => case (q, sn, u) of
          (Missing, Missing, Missing) => Refused (neSingleton (refuseAt mat (UnknownDeclaration DeclQuery n.text NoNearest)))
          (Found d, _, _) => Refused (neSingleton (refuseAt mat (EndpointProgramOutsidePrincipal epath ppath (declPath (envOf s) d))))
          (_, Found d, _) => Refused (neSingleton (refuseAt mat (EndpointProgramOutsidePrincipal epath ppath (declPath (envOf s) d))))
          (_, _, Found d) => Refused (neSingleton (refuseAt mat (EndpointProgramOutsidePrincipal epath ppath (declPath (envOf s) d))))
    -- A route's path, query, cache and If-Match bindings over its program's parameters: each segment a literal or scalar
    -- parameter, each query parameter a distinct URL key binding a scalar parameter, no parameter bound twice across
    -- path, query and headers, GET binding every parameter once with no If-Match, write methods always noStore.
    pathOf : DeclPath -> DeclPath -> JsonPath -> Method -> (ps : List (ParamSpec (rosterOf (envOf s))))
          -> NonEmpty PathSegmentDesc -> List QueryParamDesc -> RouteCacheDesc -> IfMatchDesc -> Outcome (CheckedPath ps)
    pathOf epath prog rat m ps segs qs cacheDesc imDesc =
      let pat = rat ++ [AtKey "path"]
          qat = rat ++ [AtKey "query"]
          qDups = duplicateQueryNames qat (numberedList qs) in
      refused qDups $
      andThen (both (gatherNE (segment pat) (numbered segs)) (gatherAll (queryParam qat) (numberedList qs))) $ \(checkedSegs, checkedQs) =>
        case m of
          MethodGet =>
            let imErr = case imDesc of
                  IfMatchNone => []
                  IfMatchParam _ => [refuseAt (rat ++ [AtKey "ifMatch"]) (RoutePath epath prog IfMatchOnGet)] in
            refused imErr $
            andThen (checkGetCache (rat ++ [AtKey "cache"]) cacheDesc) $ \checkedCache =>
              case onceView (boundByRoute (neToList checkedSegs) checkedQs checkedCache CheckedIfMatchNone) of
                BindsTwice i => named pat i PathParamTwice
                Once once => case everyView (finsBelow (length ps)) (boundByRoute (neToList checkedSegs) checkedQs checkedCache CheckedIfMatchNone) of
                  Every every => Done (GetPath checkedSegs checkedQs checkedCache once every)
                  LeavesUnbound i => named pat i GetParamUnbound
          _ =>
            let cacheErr = case cacheDesc of
                  CacheNoStore => []
                  _ => [refuseAt (rat ++ [AtKey "cache"]) (RoutePath epath prog CacheNotAllowed)] in
            refused cacheErr $
            andThen (checkIfMatch (rat ++ [AtKey "ifMatch"]) imDesc) $ \checkedIm =>
              case onceView (boundByRoute (neToList checkedSegs) checkedQs CheckedNoStore checkedIm) of
                BindsTwice i => named pat i PathParamTwice
                Once once => case m of
                  MethodPost => Done (BodyPath MPost checkedSegs checkedQs checkedIm once)
                  MethodPut => Done (BodyPath MPut checkedSegs checkedQs checkedIm once)
                  MethodPatch => Done (BodyPath MPatch checkedSegs checkedQs checkedIm once)
                  MethodDelete => Done (BodyPath MDelete checkedSegs checkedQs checkedIm once)
                  MethodGet => Internal (MkIce InCheckAccess (Disagreed AdmissionAccess (SubjectDecl prog)))
      where
        refuse : JsonPath -> PathFault -> Outcome a
        refuse sat f = Refused (neSingleton (refuseAt sat (RoutePath epath prog f)))
        duplicateQueryNames : JsonPath -> List (Nat, QueryParamDesc) -> List Refusal
        duplicateQueryNames base = go []
          where
            go : List Name -> List (Nat, QueryParamDesc) -> List Refusal
            go _ [] = []
            go seen ((j, q) :: rest) =
              if any (\x => x.text == q.name.text) seen
                then refuseAt (base ++ [AtIndex j, AtKey "name"]) (RoutePath epath prog (QueryNameTwice q.name)) :: go seen rest
                else go (q.name :: seen) rest
        -- A fault naming a parameter by position, by the name admission gave it.
        named : JsonPath -> Fin (length ps) -> (Name -> PathFault) -> Outcome a
        named pat i f = case paramNameOf (index' ps i) of
          IsName nm => refuse pat (f nm)
          EmptyName => Internal (MkIce InCheckAccess (Unadmitted (AdmittedName (SubjectDecl prog))))
        segment : JsonPath -> (Nat, PathSegmentDesc) -> Outcome (PathSegment ps)
        segment pat (j, PathLiteral t) =
          if isValidPathLiteral t
            then Done (PathText t)
            else refuse (pat ++ [AtIndex j]) (PathLiteralInvalid t)
        segment pat (j, PathParam n) =
          let sat = pat ++ [AtIndex j] in
          case paramAt ps n of
            Missing => refuse sat (PathParamUnknown n)
            Found i => case scalarView (index' ps i) of
              IsScalar sc => Done (PathBinds i sc)
              IsRows => refuse sat (PathParamNotScalar n)
        queryParam : JsonPath -> (Nat, QueryParamDesc) -> Outcome (CheckedQueryParam ps)
        queryParam qat (j, q) =
          let sat = qat ++ [AtIndex j, AtKey "param"] in
          case paramAt ps q.param of
            Missing => refuse sat (PathParamUnknown q.param)
            Found i => case scalarView (index' ps i) of
              IsScalar sc => case q.presence of
                QueryRequired => Done (MkCheckedQueryParam q.name i sc QueryRequired)
                QueryDefaulted v =>
                  let vat = qat ++ [AtIndex j, AtKey "presence", AtKey "value"] in
                  case checkQueryDefault s (scalarParamTy (index' ps i) sc) v of
                    DefaultAdmitted => Done (MkCheckedQueryParam q.name i sc (QueryDefaulted v))
                    DefaultInvalidSyntax => refuse vat (QueryDefaultInvalid q.name v)
                    DefaultLiteralFault fault =>
                      Refused (neSingleton (refuseAt vat (InvalidLiteral (LiteralQueryDefault q.name) fault)))
              IsRows => refuse sat (PathParamNotScalar q.param)
        checkGetCache : JsonPath -> RouteCacheDesc -> Outcome (CheckedCache ps)
        checkGetCache _ CacheNoStore = Done CheckedNoStore
        checkGetCache _ CacheNoCache = Done CheckedNoCache
        checkGetCache _ (CachePrivateMaxAge s) = Done (CheckedPrivateMaxAge s)
        checkGetCache _ CacheImmutable = Done CheckedImmutable
        checkGetCache cat (CacheValidator pn tgt sf mf) =
          let sat = cat ++ [AtKey "ifNoneMatchParam"] in
          case paramAt ps pn of
            Missing => refuse sat (PathParamUnknown pn)
            Found i => case scalarView (index' ps i) of
              IsScalar sc =>
                let ty = scalarParamTy (index' ps i) sc in
                if validatorParamUncheckedText s ty
                  then Done (CheckedValidator i sc tgt sf mf)
                  else refuse sat (ValidatorParamNotPlainText pn (spellTy (envOf s) ty))
              IsRows => refuse sat (PathParamNotScalar pn)
        checkIfMatch : JsonPath -> IfMatchDesc -> Outcome (CheckedIfMatch ps)
        checkIfMatch _ IfMatchNone = Done CheckedIfMatchNone
        checkIfMatch iat (IfMatchParam pn) =
          let sat = iat ++ [AtKey "name"] in
          case paramAt ps pn of
            Missing => refuse sat (PathParamUnknown pn)
            Found i => case scalarView (index' ps i) of
              IsScalar sc => Done (CheckedIfMatchParam i sc)
              IsRows => refuse sat (PathParamNotScalar pn)
    methodAllowsProgram : DeclPath -> DeclPath -> JsonPath -> Method -> BoundProgram s progs -> List Refusal
    methodAllowsProgram epath prog rat m (BoundQuery _) = case m of
      MethodPut => [refuseAt (rat ++ [AtKey "method"]) (RoutePath epath prog (ReadServedByWriteMethod m))]
      MethodPatch => [refuseAt (rat ++ [AtKey "method"]) (RoutePath epath prog (ReadServedByWriteMethod m))]
      MethodDelete => [refuseAt (rat ++ [AtKey "method"]) (RoutePath epath prog (ReadServedByWriteMethod m))]
      _ => []
    methodAllowsProgram _ _ _ _ _ = []
    statusAllowed : DeclPath -> DeclPath -> JsonPath -> Method -> BoundProgram s progs -> SuccessStatus -> List Refusal
    statusAllowed _ _ _ _ _ Status200 = []
    statusAllowed epath prog rat m bp s =
      let bad = [refuseAt (rat ++ [AtKey "status"]) (RoutePath epath prog (StatusNotAllowed s))] in
      if m == MethodGet then bad
      else case (s, bp) of
        (Status201, BoundWrite aw) =>
          let w = writeOf aw in
          if all (\e => e.status /= ExpectedOk) w.expected && all (\a => preStateStatus a.preKind /= ExpectedOk) w.preState then [] else bad
        (Status202, BoundWrite aw) =>
          let w = writeOf aw in
          if all (\e => e.status /= ExpectedOk) w.expected && all (\a => preStateStatus a.preKind /= ExpectedOk) w.preState then [] else bad
        (Status204, BoundWrite aw) =>
          let w = writeOf aw in
          if isNil w.readBacks && isNil (answerArms w.outcome) && isNil w.expected && all (\a => preStateStatus a.preKind /= ExpectedOk) w.preState then [] else bad
        _ => bad
    overlaps : DeclPath -> JsonPath -> List (Nat, CheckedRoute s pol progs) -> List Refusal
    overlaps epath at = go []
      where
        go : List (CheckedRoute s pol progs) -> List (Nat, CheckedRoute s pol progs) -> List Refusal
        go _ [] = []
        go seen ((j, r) :: rest) =
          let m = routeMethodOf r.path in
          if any (\o => routeMethodOf o.path == m && segOverlap (routeSegsOf o.path) (routeSegsOf r.path)) seen
            then refuseAt (at ++ [AtKey "routes", AtIndex j]) (RoutePath epath (boundProgramPath s r.binding.program) (RouteOverlap m)) :: go seen rest
            else go (r :: seen) rest
    route : DeclPath -> DeclPath -> Decl (envOf s) KPrincipal -> JsonPath -> (Nat, RouteDesc) -> Outcome (CheckedRoute s pol progs)
    route epath ppath p at (j, r) =
      let rat = at ++ [AtKey "routes", AtIndex j] in
      andThen (member epath ppath p (rat ++ [AtKey "program"], r.program, RouteUse)) $ \(b, _) =>
        let prog = programPath b.program in
        refused (methodAllowsProgram epath prog rat r.method b.program ++ statusAllowed epath prog rat r.method b.program r.status) $
          mapOutcome (\cp => MkCheckedRoute b cp r.status)
            (pathOf epath prog rat r.method (boundParams b.program) r.path r.query r.cache r.ifMatch)
    -- The bindings of a door's program: every principal serving it on every login that holds that principal.
    served : DeclPath -> JsonPath -> Name -> Outcome (NonEmpty (Served s pol progs))
    served epath mat n =
      let q = lookupName nt KQuery n
          sn = lookupName nt KSnapshot n
          u = lookupName nt KUpdate n
          named = \b => case b.program of
                    BoundQuery x => isDecl q (queryDecl x)
                    BoundSnapshot x => isDecl sn (snapshotDecl x)
                    BoundWrite w => isDecl u (writeDecl w)
          on = \b => mapMaybe (\l => case decEq (holdsPrincipal s l (bindingPrincipal b)) True of
                                       Yes ok => Just (MkServed l b ok)
                                       No _ => Nothing) (declarations (envOf s) KLogin) in
      case concatMap on (filter named bs) of
        (x :: xs) => Done (MkNonEmpty x xs)
        [] => case (q, sn, u) of
          (Missing, Missing, Missing) => Refused (neSingleton (refuseAt mat (UnknownDeclaration DeclQuery n.text NoNearest)))
          _ => Refused (neSingleton (refuseAt mat (McpRefused epath (ToolUnserved n))))
    -- A door's principal served under two of its logins: a caller's claims choose the principal, never the login.
    twoLogins : DeclPath -> JsonPath -> CheckedEndpoint s pol progs -> List Refusal
    twoLogins epath at door = go [] (concatMap (\(b, _) => [b]) (neToList (endpointMembers door))) (servedAll door)
      where
        servedAll : CheckedEndpoint s pol progs -> List (Served s pol progs)
        servedAll d = case d.body of
          McpBody _ _ ts qs _ => concatMap (\t => neToList t.served) ts ++ concatMap (\q => neToList q.audit) qs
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
      else case lookupName nt KPsqlLogin q.login of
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
              EndpointMcp _ _ _ _ ts _ _ => map (\(j, t) => (e, at, j, t)) (numberedList ts)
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

-- Overlapping `(method, path)` across distinct HTTP endpoints belonging to one login, refused at the later endpoint's
-- route, naming the earlier endpoint. Two logins mounted together stay `tablesOf`'s to refuse.
loginRouteOverlaps : (s : CheckedSchema) -> {0 pol : CheckedPolicies s} -> {0 progs : AdmittedPrograms s}
                  -> List (CheckedEndpoint s pol progs) -> List Refusal
loginRouteOverlaps s = go []
  where
    go : List (Decl (envOf s) KLogin, DeclPath, CheckedRoute s pol progs) -> List (CheckedEndpoint s pol progs) -> List Refusal
    go _ [] = []
    go seen (e :: rest) = case e.body of
      McpBody _ _ _ _ _ => go seen rest
      HttpBody login rs =>
        let epath = declPath (envOf s) e.decl
            at = declAt (envOf s) e.decl
            numRs = neToList (numbered rs)
            clashes = concatMap (\(j, r) =>
              let m = routeMethodOf r.path in
              case findFirst (\(l', _, o) => l' == login && routeMethodOf o.path == m && segOverlap (routeSegsOf o.path) (routeSegsOf r.path)) seen of
                Found (_, otherEp, _) =>
                  [refuseAt (at ++ [AtKey "routes", AtIndex j]) (RoutePath epath (boundProgramPath s r.binding.program) (RouteOverlapEndpoint m otherEp))]
                Missing => []) numRs
            added = map (\(_, r) => (login, epath, r)) numRs in
        clashes ++ go (seen ++ added) rest

||| Every principal bound to each admitted program it serves and every endpoint checked, or every refusal gathered
||| (Admission s: only checkInstallation runs this).
export
checkBindings : {s : CheckedSchema} -> Admission s -> (pol : CheckedPolicies s) -> (progs : AdmittedPrograms s)
             -> Outcome (CheckedBindings s pol progs)
checkBindings adm pol progs =
  andThen (mapOutcome concat (gatherAll (principalBindings s pol progs) (declarations (envOf s) KPrincipal))) $ \bs =>
  refused (confirmsOnly s adm) $
  andThen (gatherAll (checkEndpoint s adm bs) (declarations (envOf s) KEndpoint)) $ \eps =>
  refused (loginRouteOverlaps s eps) (Done (MkCheckedBindings bs eps))
