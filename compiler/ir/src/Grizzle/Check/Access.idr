||| The policy and binding checkers, over N-SCHEMA's one checked catalogue (Check.Catalogue). Each
||| policy of the one CheckedSchema s is checked once into a Policy s p r op, indexed by the principal it grants, the
||| relation it is over and the operation it answers; each principal is bound once to each admitted program it reads or
||| calls (one program, many bindings), the program's claims among the principal's; each endpoint is checked against
||| those bindings. The description's policy and endpoint nodes are read only here, at admission, with the Admission s
||| checkInstallation holds; nothing built here holds a node.
module Grizzle.Check.Access

import Data.List
import Data.List.Elem
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Check.Schema
import Grizzle.Check.Program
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

-- ---------------------------------------------------------------------------------------------------------------
-- Policies

||| A policy's row condition: every row, or a condition over the relation's row and the claims its principal p holds.
||| Its constructors are private: checkPolicies alone builds one, so the claims a CheckedRows s p r reads are HeldClaims
||| of that same p (each leaf resolved by Check.Claims.heldBy at admission), never another principal's.
export
data CheckedRows : (s : CheckedSchema) -> Decl s DeclPrincipal -> Decl s DeclRelation -> Type where
  EveryRow : CheckedRows s p r
  ||| STUB (its predicate's typing): held at its node with the claims it reads until N-CONSTR's Logical.Typing types it
  ||| here, once; Logical.Build types it today, reading exactly these claims (Check.Claims.heldTermClaims).
  RowsWhere : (at : JsonPath) -> ExprDesc -> List (HeldClaim s p) -> CheckedRows s p r

||| A CheckedRows as its readers take it apart (they cannot build one).
public export
data RowsView : (s : CheckedSchema) -> Decl s DeclPrincipal -> Type where
  AllOf : RowsView s p
  Restricted : (at : JsonPath) -> ExprDesc -> (claims : List (HeldClaim s p)) -> RowsView s p

export
rowsView : CheckedRows s p r -> RowsView s p
rowsView EveryRow = AllOf
rowsView (RowsWhere at e hs) = Restricted at e hs

||| A column of r its caller writes: minted only where the catalogue states the column ByCaller.
export
record CallerColumn (s : CheckedSchema) (r : Decl s DeclRelation) where
  constructor MkCallerColumn
  column : Column s r
  0 byCaller : columnRole column = ByCaller

export
callerColumn : CallerColumn s r -> Column s r
callerColumn = (.column)

-- The caller-written column, or Missing where the catalogue states another role.
asCallerColumn : (c : Column s r) -> Lookup (CallerColumn s r)
asCallerColumn c with (columnRole c) proof eq
  _ | ByCaller = Found (MkCallerColumn c eq)
  _ | _ = Missing

||| What a policy of p grants, indexed by the operation it answers.
public export
data PolicyRule : (s : CheckedSchema) -> Decl s DeclPrincipal -> Decl s DeclRelation -> Op -> Type where
  ReadRule : NonEmpty (Column s r) -> CheckedRows s p r -> PolicyRule s p r Read
  InsertRule : CheckedRows s p r -> PolicyRule s p r Insert
  UpdateRule : NonEmpty (CallerColumn s r) -> (visible : CheckedRows s p r) -> (check : CheckedRows s p r) -> PolicyRule s p r Update
  DeleteRule : CheckedRows s p r -> PolicyRule s p r Delete

||| One checked policy, indexed by its principal, relation and operation. Built by checkPolicies alone.
export
record Policy (s : CheckedSchema) (p : Decl s DeclPrincipal) (r : Decl s DeclRelation) (op : Op) where
  constructor MkPolicy
  rule : PolicyRule s p r op

export
policyRule : Policy s p r op -> PolicyRule s p r op
policyRule = (.rule)

||| A policy with its indices.
public export
record SomePolicy (s : CheckedSchema) where
  constructor MkSomePolicy
  principal : Decl s DeclPrincipal
  relation : Decl s DeclRelation
  op : Op
  policy : Policy s principal relation op

||| Every policy of s checked, at most one a (principal, relation, operation): a second is refused DeclaredTwice.
export
record CheckedPolicies (s : CheckedSchema) where
  constructor MkCheckedPolicies
  all : List (SomePolicy s)

export
policies : CheckedPolicies s -> List (SomePolicy s)
policies = (.all)

decEqOp : (a, b : Op) -> Dec (a = b)
decEqOp Read Read = Yes Refl
decEqOp Read Insert = No (\case Refl impossible)
decEqOp Read Update = No (\case Refl impossible)
decEqOp Read Delete = No (\case Refl impossible)
decEqOp Insert Read = No (\case Refl impossible)
decEqOp Insert Insert = Yes Refl
decEqOp Insert Update = No (\case Refl impossible)
decEqOp Insert Delete = No (\case Refl impossible)
decEqOp Update Read = No (\case Refl impossible)
decEqOp Update Insert = No (\case Refl impossible)
decEqOp Update Update = Yes Refl
decEqOp Update Delete = No (\case Refl impossible)
decEqOp Delete Read = No (\case Refl impossible)
decEqOp Delete Insert = No (\case Refl impossible)
decEqOp Delete Update = No (\case Refl impossible)
decEqOp Delete Delete = Yes Refl

||| The policy answering exactly (p, r, op), its type stating which.
export
policyFor : CheckedPolicies s -> (p : Decl s DeclPrincipal) -> (r : Decl s DeclRelation) -> (op : Op) -> Lookup (Policy s p r op)
policyFor cp p r op = go cp.all
  where
    go : List (SomePolicy s) -> Lookup (Policy s p r op)
    go [] = Missing
    go (MkSomePolicy p' r' op' pol :: rest) = case (decEqDecl p' p, decEqDecl r' r, decEqOp op' op) of
      (Yes Refl, Yes Refl, Yes Refl) => Found pol
      _ => go rest

opOf : PolicyRuleDesc -> Op
opOf (RuleRead _ _) = Read
opOf (RuleInsert _) = Insert
opOf (RuleUpdate _ _ _) = Update
opOf (RuleDelete _) = Delete

-- The columns a rule names, each declared; one not declared refused UnknownAttribute at its node.
columnsOf : (r : Decl s DeclRelation) -> JsonPath -> NonEmpty Name -> Outcome (NonEmpty (Column s r))
columnsOf r at (MkNonEmpty a as) =
  andThen (gatherAll one (zip [0 .. length as] (a :: as))) $ \cs => case cs of
    (c :: more) => Done (MkNonEmpty c more)
    [] => Internal (MkIce InCheckAccess (WasEmpty (EmptyOf MColumn) (SubjectRelation (declName r))))
  where
    one : (Nat, Name) -> Outcome (Column s r)
    one (j, n) = case column r n.text of
      Found c => Done c
      Missing => Refused (neSingleton (refuseAt (at ++ [AtIndex j]) (UnknownAttribute (declName r) n.text NoNearest)))

-- The caller-written columns an update names; another refused AttributeNotCallerWritten.
callerColumnsOf : (r : Decl s DeclRelation) -> JsonPath -> NonEmpty (Column s r) -> Outcome (NonEmpty (CallerColumn s r))
callerColumnsOf r at (MkNonEmpty c cs) =
  andThen (gatherAll one (zip [0 .. length cs] (c :: cs))) $ \xs => case xs of
    (x :: more) => Done (MkNonEmpty x more)
    [] => Internal (MkIce InCheckAccess (WasEmpty (EmptyOf MColumn) (SubjectRelation (declName r))))
  where
    one : (Nat, Column s r) -> Outcome (CallerColumn s r)
    one (j, col) = case asCallerColumn col of
      Found cc => Done cc
      Missing => Refused (neSingleton (refuseAt (at ++ [AtIndex j]) (AttributeNotCallerWritten (declName r) (columnName col))))

-- A rule's condition over r's row and the claims p holds: each claim leaf resolved to a HeldClaim of p (Check.Claims),
-- one not declared, not held or lacking its field refused at its node.
rowsOf : (s : CheckedSchema) -> (p : Decl s DeclPrincipal) -> (r : Decl s DeclRelation) -> JsonPath -> PolicyTuplesDesc
      -> Outcome (CheckedRows s p r)
rowsOf _ _ _ _ PolicyAll = Done EveryRow
rowsOf s p r at (PolicyWhere e) = let here = at ++ [AtKey "predicate"] in mapOutcome (RowsWhere here e) (heldBy p here e)

-- A rule checked at its operation, its relation's mode admitting it.
ruleOf : (s : CheckedSchema) -> (p : Decl s DeclPrincipal) -> (r : Decl s DeclRelation) -> JsonPath -> JsonPath
      -> (rule : PolicyRuleDesc) -> Outcome (PolicyRule s p r (opOf rule))
ruleOf s p r relAt at rule =
  let mutable = case definition r of { BaseMutable _ _ => True; _ => False }
      notMutable : {0 a : Type} -> Outcome a
      notMutable = Refused (neSingleton (refuseAt relAt (RelationNotMutable (declName r)))) in
  case definition r of
   -- an imported relation is written by its publisher alone, and read through the per-principal barrier views, which
   -- have not landed: a read policy over one is refused until they do
   ImportedFrom _ => case rule of
     RuleRead _ _ => Refused (neSingleton (refuseAt relAt (NotImplemented "a read of an imported relation")))
     _ => Refused (neSingleton (refuseAt relAt (ImportNotHeld (declName r) WrittenTo)))
   _ => case rule of
    RuleRead as u => andThen (columnsOf r (at ++ [AtKey "attributes"]) as) $ \cs =>
      mapOutcome (ReadRule cs) (rowsOf s p r (at ++ [AtKey "using"]) u)
    RuleInsert k => mapOutcome InsertRule (rowsOf s p r (at ++ [AtKey "check"]) k)
    RuleUpdate as u k => if not mutable then notMutable else
      andThen (columnsOf r (at ++ [AtKey "attributes"]) as) $ \cs =>
      andThen (callerColumnsOf r (at ++ [AtKey "attributes"]) cs) $ \ccs =>
      andThen (rowsOf s p r (at ++ [AtKey "using"]) u) $ \vis =>
      mapOutcome (UpdateRule ccs vis) (rowsOf s p r (at ++ [AtKey "check"]) k)
    RuleDelete u => if not mutable then notMutable else mapOutcome DeleteRule (rowsOf s p r (at ++ [AtKey "using"]) u)

-- One policy node checked: its principal and relation declared, its rule at its operation.
checkPolicy : (s : CheckedSchema) -> (JsonPath, PolicyDesc) -> Outcome (JsonPath, SomePolicy s)
checkPolicy s (at, pol) =
  case (lookupDecl s DeclPrincipal pol.principal.text, lookupDecl s DeclRelation pol.relation.text) of
    (Found p, Found r) =>
      mapOutcome (\rule => (at, MkSomePolicy p r (opOf pol.rule) (MkPolicy rule)))
        (ruleOf s p r (at ++ [AtKey "relation"]) (at ++ [AtKey "rule"]) pol.rule)
    (pl, rl) => Refused' ((case pl of
                   Missing => [refuseAt (at ++ [AtKey "principal"]) (UnknownDeclaration DeclPrincipal pol.principal.text NoNearest)]
                   Found _ => [])
                 ++ (case rl of
                   Missing => [refuseAt (at ++ [AtKey "relation"]) (UnknownDeclaration DeclRelation pol.relation.text NoNearest)]
                   Found _ => []))
  where
    Refused' : List Refusal -> Outcome a
    Refused' rs = refused rs (Internal (MkIce InCheckAccess (WasEmpty NoRefusal (SubjectNode at))))

-- A second policy of one (principal, relation, operation), refused at the later one.
twice : List (JsonPath, SomePolicy s) -> List Refusal
twice = go []
  where
    same : SomePolicy s -> SomePolicy s -> Bool
    same a b = decided (decEqDecl a.principal b.principal) && decided (decEqDecl a.relation b.relation) && decided (decEqOp a.op b.op)
    go : List (SomePolicy s) -> List (JsonPath, SomePolicy s) -> List Refusal
    go _ [] = []
    go seen ((at, x) :: rest) = case findFirst (same x) seen of
      Found first => refuseAt at (DeclaredTwice DeclPolicy (MkQualName (declName x.principal).schema
                                    ((declName x.principal).name ++ " on " ++ (declName x.relation).name))
                                    (declName first.principal).schema)
                     :: go seen rest
      Missing => go (x :: seen) rest

||| Every policy of s checked, or every refusal gathered (Admission s: only checkInstallation runs this).
export
checkPolicies : (s : CheckedSchema) -> Admission s -> Outcome (CheckedPolicies s)
checkPolicies s adm =
  andThen (gatherAll (checkPolicy s) (policyNodes adm)) $ \ps =>
  refused (twice ps) (Done (MkCheckedPolicies (map snd ps)))

-- ---------------------------------------------------------------------------------------------------------------
-- Bindings

||| An admitted program as a binding reaches it.
public export
data BoundProgram : (s : CheckedSchema) -> AdmittedPrograms s -> Type where
  BoundQuery : AdmittedQuery s -> BoundProgram s progs
  BoundWrite : AdmittedWrite s -> BoundProgram s progs

export
programClaimsOf : BoundProgram s progs -> List (Decl s DeclClaims)
programClaimsOf (BoundQuery q) = queryClaims q
programClaimsOf (BoundWrite w) = writeClaims w

export
principalClaimsOf : Decl s DeclPrincipal -> List (Decl s DeclClaims)
principalClaimsOf = principalClaims

||| Every claims declaration a program reads is one its principal holds.
public export
data ClaimsCovered : (program : List (Decl s DeclClaims)) -> (principal : List (Decl s DeclClaims)) -> Type where
  NoClaimsLeft : ClaimsCovered [] held
  ClaimHeld : Elem c held -> ClaimsCovered cs held -> ClaimsCovered (c :: cs) held

-- The program's claims covered, or the first one its principal lacks.
covered : (cs : List (Decl s DeclClaims)) -> (held : List (Decl s DeclClaims)) -> Either (Decl s DeclClaims) (ClaimsCovered cs held)
covered [] _ = Right NoClaimsLeft
covered (c :: cs) held = case elemOfClaims c held of
  Missing => Left c
  Found e => map (ClaimHeld e) (covered cs held)

||| One principal serving one admitted program, the program's claims among the principal's. Built by checkBindings
||| alone: one admitted program has one binding per principal that reads or calls it.
export
record Binding (s : CheckedSchema) (pol : CheckedPolicies s) (progs : AdmittedPrograms s) where
  constructor MkBinding
  principal : Decl s DeclPrincipal
  program : BoundProgram s progs
  claims : ClaimsCovered (programClaimsOf program) (principalClaimsOf principal)

export
bindingPrincipal : Binding s pol progs -> Decl s DeclPrincipal
bindingPrincipal = (.principal)

export
bindingProgram : Binding s pol progs -> BoundProgram s progs
bindingProgram = (.program)

export
bindingClaims : (b : Binding s pol progs) -> ClaimsCovered (programClaimsOf (bindingProgram b)) (principalClaimsOf (bindingPrincipal b))
bindingClaims = (.claims)

||| How an endpoint reaches a program.
public export
data EndpointUse = RouteUse | AppTool | ModelTool

||| An endpoint's kind.
public export
data EndpointKind = HttpEndpoint | McpReadsOnly | McpReadsAndWrites

||| A checked endpoint: its declaration, its login (which holds its principal) and each member one of its principal's
||| bindings.
export
record CheckedEndpoint (s : CheckedSchema) (pol : CheckedPolicies s) (progs : AdmittedPrograms s) where
  constructor MkCheckedEndpoint
  decl : Decl s DeclEndpoint
  login : Decl s DeclLoginRole
  kind : EndpointKind
  members : NonEmpty (Binding s pol progs, EndpointUse)

export
endpointDecl : CheckedEndpoint s pol progs -> Decl s DeclEndpoint
endpointDecl = (.decl)

export
endpointLogin : CheckedEndpoint s pol progs -> Decl s DeclLoginRole
endpointLogin = (.login)

export
endpointKind : CheckedEndpoint s pol progs -> EndpointKind
endpointKind = (.kind)

export
endpointMembers : CheckedEndpoint s pol progs -> NonEmpty (Binding s pol progs, EndpointUse)
endpointMembers = (.members)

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
                 -> Decl s DeclPrincipal -> Outcome (List (Binding s pol progs))
principalBindings s pol progs p =
  andThen (gatherAll query (concatMap queryOf (principalReads p))) $ \qs =>
  mapOutcome (qs ++) (gatherAll write (principalUpdates p))
  where
    bind : BoundProgram s progs -> DeclPath -> Outcome (Binding s pol progs)
    bind bp path = case covered (programClaimsOf bp) (principalClaimsOf p) of
      Right ok => Done (MkBinding p bp ok)
      Left c => Refused (neSingleton (refuseAt (declAt p) (ClaimsNotHeld (declPath p) (declName c))))
    -- a read of a relation is a policy's, no program's
    queryOf : ReadTarget s -> List (Decl s DeclQuery)
    queryOf (ReadsQuery q) = [q]
    queryOf (ReadsRelation _) = []
    query : Decl s DeclQuery -> Outcome (Binding s pol progs)
    query d = case admittedQuery progs d of
      Found q => bind (BoundQuery q) (MkDeclPath DeclQuery (declName d))
      Missing => Internal (MkIce InCheckAccess (Disagreed AdmissionAccess (SubjectDecl (MkDeclPath DeclQuery (declName d)))))
    write : Decl s DeclUpdateProgram -> Outcome (Binding s pol progs)
    write d = case admittedWrite progs d of
      Found w => bind (BoundWrite w) (MkDeclPath DeclUpdateProgram (declName d))
      Missing => Internal (MkIce InCheckAccess (Disagreed AdmissionAccess (SubjectDecl (MkDeclPath DeclUpdateProgram (declName d)))))

-- One endpoint checked: its login declared and holding its principal, each program one of the principal's bindings.
checkEndpoint : (s : CheckedSchema) -> {0 pol : CheckedPolicies s} -> {0 progs : AdmittedPrograms s} -> Admission s
             -> List (Binding s pol progs) -> Decl s DeclEndpoint
             -> Outcome (CheckedEndpoint s pol progs)
checkEndpoint s adm bs e =
  let (at, desc) = endpointNode adm e
      (login, principal, kind, calls) = parts at desc
      epath = MkDeclPath DeclEndpoint (declName e) in
  case (lookupDecl s DeclPrincipal principal.text, lookupDecl s DeclLoginRole login.text) of
    (Missing, _) => Refused (neSingleton (refuseAt (at ++ [AtKey "principal"]) (UnknownDeclaration DeclPrincipal principal.text NoNearest)))
    (_, Missing) => Refused (neSingleton (refuseAt (at ++ [AtKey "loginRole"]) (UnknownDeclaration DeclLoginRole login.text NoNearest)))
    (Found p, Found l) =>
      let ppath = MkDeclPath DeclPrincipal (declName p)
          holds = any (\q => decided (decEqDecl q p)) (neToList (loginPrincipals l))
          held = if holds then [] else [refuseAt (at ++ [AtKey "loginRole"]) (EndpointPrincipalNotInLogin epath ppath (MkDeclPath DeclLoginRole (declName l)))] in
      refused held $
      andThen (gatherAll (member epath ppath p) (neToList calls)) $ \ms => case ms of
        (m :: more) => Done (MkCheckedEndpoint e l kind (MkNonEmpty m more))
        [] => Refused (neSingleton (refuseAt at (NotImplemented "an endpoint with no route or tool")))
  where
    numbered : NonEmpty x -> NonEmpty (Nat, x)
    numbered (MkNonEmpty y ys) = MkNonEmpty (0, y) (zip [1 .. length ys] ys)
    toolUse : ToolUiDesc -> EndpointUse
    toolUse UiNone = AppTool
    toolUse (UiApp _ VisibleModel) = ModelTool
    toolUse (UiApp _ _) = AppTool
    toolUse (UiViewless VisibleModel) = ModelTool
    toolUse (UiViewless _) = AppTool
    parts : JsonPath -> EndpointDesc -> (Name, Name, EndpointKind, NonEmpty (JsonPath, Name, EndpointUse))
    parts at (EndpointHttp _ lr pr routes) =
      (lr, pr, HttpEndpoint, neMap (\(j, r) => (at ++ [AtKey "routes", AtIndex j, AtKey "program"], r.program, RouteUse)) (numbered routes))
    parts at (EndpointMcp _ _ lr pr _ apps tools _) =
      (lr, pr, case apps of { AppsReads => McpReadsOnly; AppsReadsAndWrites => McpReadsAndWrites },
       neMap (\(j, t) => (at ++ [AtKey "tools", AtIndex j, AtKey "program"], t.program, toolUse t.ui)) (numbered tools))
    member : DeclPath -> DeclPath -> Decl s DeclPrincipal -> (JsonPath, Name, EndpointUse) -> Outcome (Binding s pol progs, EndpointUse)
    member epath ppath p (mat, n, use) =
      let mine = filter (\b => decided (decEqDecl b.principal p)) bs
          named = \b => case b.program of
                    BoundQuery q => (declName (queryDecl q)).name == n.text
                    BoundWrite w => (declName (writeDecl w)).name == n.text in
      case findFirst named mine of
        Found b => Done (b, use)
        Missing => case (lookupDecl s DeclQuery n.text, lookupDecl s DeclUpdateProgram n.text) of
          (Missing, Missing) => Refused (neSingleton (refuseAt mat (UnknownDeclaration DeclQuery n.text NoNearest)))
          (Found q, _) => Refused (neSingleton (refuseAt mat (EndpointProgramOutsidePrincipal epath ppath (MkDeclPath DeclQuery (declName q)))))
          (_, Found u) => Refused (neSingleton (refuseAt mat (EndpointProgramOutsidePrincipal epath ppath (MkDeclPath DeclUpdateProgram (declName u)))))

||| Every principal bound to each admitted program it serves and every endpoint checked, or every refusal gathered
||| (Admission s: only checkInstallation runs this).
export
checkBindings : {s : CheckedSchema} -> Admission s -> (pol : CheckedPolicies s) -> (progs : AdmittedPrograms s)
             -> Outcome (CheckedBindings s pol progs)
checkBindings adm pol progs =
  andThen (mapOutcome concat (gatherAll (principalBindings s pol progs) (declarations s DeclPrincipal))) $ \bs =>
  mapOutcome (MkCheckedBindings bs) (gatherAll (checkEndpoint s adm bs) (declarations s DeclEndpoint))

-- ---------------------------------------------------------------------------------------------------------------
-- Reads of the checked policies

||| The principals of s.
export
policyPrincipals : {s : CheckedSchema} -> CheckedPolicies s -> List (Decl s DeclPrincipal)
policyPrincipals {s} _ = declarations s DeclPrincipal

