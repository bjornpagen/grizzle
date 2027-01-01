||| A principal's policies as typed authorization views (architecture 2.12; Rizvi et al., SIGMOD 2004). For each
||| principal and base relation, one view of rows, every operation's: its declared policy, a scope rule's bindings, or an
||| opened layer's every row. A policy states rows alone: which operations and attributes the principal's roles hold is
||| derived from the programs its logins serve (their proved touches, Ddl.Access), so no grant is dead and none is
||| missing. A relation no view reaches is no access (`NoRead`, `NoInsert`, ...), one encoding.
|||
||| The rows of a view are resolved here, once, into `(ViewRows r)`, so every consumer (the program proofs, Ddl.Access's
||| printed policies, Ddl.Reader's entries) reads one value and none walks a predicate again. The subset this cut decides
||| is deliberately small: every row (`all`), a non-empty conjunction of `attribute = claims.field` equalities and/or
||| `attribute = literal` constant equalities (including boolean shorthand `attribute` / `not attribute`) at types whose
||| equality pg_proc marks leakproof (AxLeakproofCatalog) and is value identity (never float or numeric), each claim the
||| value itself or, through a scope's mapping, the value its key gives, and/or one or more uncorrelated full-key
||| semijoins over stored base roster relations listed in the principal's `hiddenReads` (`RosterBound`), evaluated once
||| per statement via a PolicyReaderRole SECURITY DEFINER InitPlan. Any other predicate (bare boolean literals,
||| contradictory constants on one attribute, correlated or partial-key semijoins, antijoins, disjunctions, order
||| comparisons, functions) and a restricted policy on a derived relation are refused NotImplemented at the policy's node.
module Grizzle.Access.Views

import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Scalar.Registry
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Logical.Write
import Grizzle.Logical.Program
import Grizzle.Logical.Build
import Grizzle.Check.Access
import Grizzle.Check.Catalogue
import Grizzle.Schema.Env
import Grizzle.Logical.Definitions
import Grizzle.Analysis.Storage

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- Claim equalities, the one shape this cut decides (shared by the views, the read checks and the write pins)

||| A text fold a claim-bound equality applies to its claim (the claim's side only, so no row's value reaches it):
||| lowerAscii or lowercase, the folds a stored folded key is compared by.
public export
data ClaimFold = FoldLowerAscii | FoldLowercase

export
Eq ClaimFold where
  FoldLowerAscii == FoldLowerAscii = True
  FoldLowercase == FoldLowercase = True
  _ == _ = False

||| One conjunct `row.attribute = claims.field`: the attribute's row and position in a term's context, the claim (the
||| ClaimSpec the check minted from the principal's holding), and the type compared (its equality leakproof).
public export
record ClaimEq (0 r : Roster) where
  constructor MkClaimEq
  eqRow : Nat
  eqCol : Nat
  eqClaim : (ClaimSpec r)
  ||| The folds applied to the claim, outermost first (none: the claim itself).
  eqFolds : List ClaimFold
  eqTy : (ScalarTy r)

mutual
  conjunctsOf : Expr {r} ctx TyBool -> List (Expr ctx TyBool)
  conjunctsOf (EAnd a b bs) = conjunctsOf a ++ conjunctsOf b ++ conjuncts bs
  conjunctsOf e = [e]

  ||| A conjunction's conjuncts, nested `and`s flattened.
  export
  conjuncts : List (Expr {r} ctx TyBool) -> List (Expr ctx TyBool)
  conjuncts [] = []
  conjuncts (e :: rest) = conjunctsOf e ++ conjuncts rest

-- A claim equality compares at the claim's base where it compares at the claim's own refinement (claimEqOf below), so
-- no refinement's leakproofness is read here: one is decided leakproof only by its base, a built-in type.
isLeakproof : (ScalarFn r) -> Bool
isLeakproof f = case fnLeakproof (MkRefinementEq (\_ => False)) f of
  IsLeakproof => True
  NotLeakproof => False

||| The claim equality a conjunct states, if it is one: `=` at a leakproof type between a column and a claim (either
||| side), the claim itself or folded by lowerAscii or lowercase (Access.Views.ClaimFold). Any other conjunct states none.
public export
data ClaimEqOf : (0 r : Roster) -> Type where
  StatesClaimEq : (ClaimEq r) -> (ClaimEqOf r)
  NotClaimEq : (ClaimEqOf r)

-- An argument of a call, its type erased (only its shape is read).
data ArgTerm : List (Heading r) -> Type where
  MkArgTerm : {0 t : (ScalarTy r)} -> Expr {r} ctx t -> ArgTerm ctx

mutual
  -- A claim side of an equality: the claim, or a fold of one (its folds outermost first).
  claimSideOf : Expr {r} ctx u -> Lookup (List ClaimFold, ClaimSpec r)
  claimSideOf (EClaim k) = Found ([], k)
  claimSideOf (EApply (FnText LowerAscii) args) = foldingOf FoldLowerAscii args
  claimSideOf (EApply (FnText Lowercase) args) = foldingOf FoldLowercase args
  claimSideOf _ = Missing

  foldingOf : ClaimFold -> Args {r} ctx ts -> Lookup (List ClaimFold, ClaimSpec r)
  foldingOf f (ArgCons x ArgNil) = mapLookup (\(fs, k) => (f :: fs, k)) (claimSideOf x)
  foldingOf _ _ = Missing

export
claimEqOf : Expr {r} ctx TyBool -> (ClaimEqOf r)
claimEqOf (EApply (FnCompare CmpEq t) args) = case argTerms args of
    [MkArgTerm (ECol r c), MkArgTerm x] => side (rowPos r) (colPos c) x
    [MkArgTerm x, MkArgTerm (ECol r c)] => side (rowPos r) (colPos c) x
    _ => NotClaimEq
  where
    -- `=` at the claim's own type prints to its refinement's base operator (PostgreSQL compares a domain by its base
    -- type's), so its leakproofness is the base's; at any other type, that type's.
    leakproof : (ClaimSpec r) -> Bool
    leakproof k = isLeakproof (FnCompare CmpEq (if t == claimType k then claimBase k else t))
    stated : Nat -> Nat -> List ClaimFold -> (ClaimSpec r) -> (ClaimEqOf r)
    stated r c fs k = if leakproof k then StatesClaimEq (MkClaimEq r c k fs t) else NotClaimEq
    side : Nat -> Nat -> Expr {r} ctx u -> (ClaimEqOf r)
    side r c x = case claimSideOf x of
      Found (fs, k) => stated r c fs k
      Missing => NotClaimEq
    argTerms : Args {r} ctx ts -> List (ArgTerm ctx)
    argTerms ArgNil = []
    argTerms (ArgCons x xs) = MkArgTerm x :: argTerms xs
claimEqOf _ = NotClaimEq

||| Every claim equality among a selection's conjuncts.
export
claimEqs : List (Expr {r} ctx TyBool) -> List (ClaimEq r)
claimEqs sel = concatMap one (conjuncts sel)
  where
    one : Expr {r} ctx TyBool -> List (ClaimEq r)
    one e = case claimEqOf e of
      StatesClaimEq q => [q]
      NotClaimEq => []

-- ---------------------------------------------------------------------------------------------------------------
-- Constant equalities (row.attribute = literal, at leakproof non-float types)

||| Whether a scalar type is not floating-point (`-0.0 = 0.0` is not identity).
export
notFloatTy : ScalarTy r -> Bool
notFloatTy TyFloat4 = False
notFloatTy TyFloat8 = False
notFloatTy _ = True

||| Whether two scalar types compare the same constant literal value without conversion (same type, or `natural`/`int8`
||| relabel; never float or numeric).
export
constTyMatch : ScalarTy r -> ScalarTy r -> Bool
constTyMatch a b = notFloatTy a && notFloatTy b && (a == b || relabels a b || relabels b a)

||| Whether a literal can stand in a constant-equality row binding (never a decimal literal, whose `=` is not leakproof
||| and whose spelling is not canonical).
export
isConstLit : Literal -> Bool
isConstLit (LitDecimal _) = False
isConstLit _ = True

||| Whether a scalar type admits a constant-equality binding: non-float and leakproof `=`.
export
isConstBindableTy : RefinementEq r -> ScalarTy r -> Bool
isConstBindableTy eq t =
  notFloatTy t && (case fnLeakproof eq (FnCompare CmpEq t) of { IsLeakproof => True; NotLeakproof => False })

||| Exact value equality for constant-binding literals at compatible non-float leakproof types (canonical across typed
||| vs untyped spellings of bools, integers, texts and enumeration handles; false for decimals).
export
sameConstLit : Literal -> Literal -> Bool
sameConstLit (LitBool a) (LitBool b) = a == b
sameConstLit (LitBool True) (LitTyped "true") = True
sameConstLit (LitBool False) (LitTyped "false") = True
sameConstLit (LitTyped "true") (LitBool True) = True
sameConstLit (LitTyped "false") (LitBool False) = True
sameConstLit (LitInteger a) (LitInteger b) = a == b
sameConstLit (LitInteger a) (LitTyped s) = isIntegerText s && cast s == a
sameConstLit (LitTyped s) (LitInteger b) = isIntegerText s && cast s == b
sameConstLit (LitText a) (LitText b) = a == b
sameConstLit (LitText a) (LitTyped b) = a == b
sameConstLit (LitTyped a) (LitText b) = a == b
sameConstLit (LitTyped a) (LitTyped b) = a == b
sameConstLit (LitSet q1 a) (LitSet q2 b) = q1 == q2 && a == b
sameConstLit _ _ = False

||| One conjunct `row.attribute = literal`: the attribute's row and position in a term's context, the compared type
||| (leakproof, non-float), and the literal value.
public export
record ConstEq (0 r : Roster) where
  constructor MkConstEq
  constRow : Nat
  constCol : Nat
  constTy : (ScalarTy r)
  constValue : Literal

public export
data ConstEqOf : (0 r : Roster) -> Type where
  StatesConstEq : (ConstEq r) -> (ConstEqOf r)
  NotConstEq : (ConstEqOf r)

mutual
  -- A column side of a policy constant equality: bare column, or relabeled (`natural` <-> `int8`) without changing value.
  policyColOf : Expr {r} ctx u -> Lookup (Nat, Nat)
  policyColOf (ECol r c) = Found (rowPos r, colPos c)
  policyColOf (EApply (FnCast a b) args) =
    if a == b || relabels a b then policyColArg args else Missing
  policyColOf _ = Missing

  policyColArg : Args {r} ctx ts -> Lookup (Nat, Nat)
  policyColArg (ArgCons x ArgNil) = policyColOf x
  policyColArg _ = Missing

mutual
  -- A literal side of a policy constant equality: bare literal, or relabeled (`natural` <-> `int8`) without changing value.
  policyLitOf : Expr {r} ctx u -> Lookup Literal
  policyLitOf (ELit _ v) = if isConstLit v then Found v else Missing
  policyLitOf (EApply (FnCast a b) args) =
    if a == b || relabels a b then policyLitArg args else Missing
  policyLitOf _ = Missing

  policyLitArg : Args {r} ctx ts -> Lookup Literal
  policyLitArg (ArgCons x ArgNil) = policyLitOf x
  policyLitArg _ = Missing

||| The constant equality a policy conjunct states, if it is one: `=` at a leakproof non-float type between a column
||| (bare or relabeled) and a literal (either side), or a boolean column / negated boolean column (`r.active` ->
||| `r.active = true`, `not r.archived` -> `r.archived = false`, exact since every Grizzle column is NOT NULL).
export
policyConstEqOf : RefinementEq r -> (ScalarTy r -> Bool) -> Expr {r} ctx TyBool -> (ConstEqOf r)
policyConstEqOf _ _ (ECol r c) = StatesConstEq (MkConstEq (rowPos r) (colPos c) TyBool (LitBool True))
policyConstEqOf _ _ (ENot (ECol r c)) = StatesConstEq (MkConstEq (rowPos r) (colPos c) TyBool (LitBool False))
policyConstEqOf eq notFloatBase (EApply (FnCompare CmpEq t) args) =
  if not (isConstBindableTy eq t && notFloatBase t) then NotConstEq
  else case argTerms args of
    [MkArgTerm a, MkArgTerm b] => case side a b of
      StatesConstEq q => StatesConstEq q
      NotConstEq => side b a
    _ => NotConstEq
  where
    side : Expr {r} ctx u -> Expr {r} ctx v -> (ConstEqOf r)
    side lhs rhs = case (policyColOf lhs, policyLitOf rhs) of
      (Found (rw, cl), Found v) => StatesConstEq (MkConstEq rw cl t v)
      _ => NotConstEq
    argTerms : Args {r} ctx ts -> List (ArgTerm ctx)
    argTerms ArgNil = []
    argTerms (ArgCons x xs) = MkArgTerm x :: argTerms xs
policyConstEqOf _ _ _ = NotConstEq

-- ---------------------------------------------------------------------------------------------------------------
-- Views

||| One conjunct of a claim-bound view: the row's attribute (by name) equals the caller's claim, compared at `ty`,
||| through `via` (the claim itself, or the value a mapping relation gives for it).
public export
record ClaimBinding (0 r : Roster) where
  constructor MkClaimBinding
  attribute : AttrName
  ty : (ScalarTy r)
  claim : (ClaimSpec r)
  ||| The folds applied to the claim, outermost first (none: the claim itself).
  folds : List ClaimFold
  via : ClaimVia

||| One constant-equality conjunct of a view: the row's attribute (by name) equals the literal `value`, compared at `ty`
||| (a leakproof, non-float type).
public export
record ConstBinding (0 r : Roster) where
  constructor MkConstBinding
  attribute : AttrName
  ty : (ScalarTy r)
  value : Literal

||| One conjunct of a restricted view: either a claim equality or a constant literal equality.
public export
data RowBinding : (0 r : Roster) -> Type where
  ByClaim : ClaimBinding r -> RowBinding r
  ByConst : ConstBinding r -> RowBinding r

export
rowBindingAttr : RowBinding r -> AttrName
rowBindingAttr (ByClaim b) = b.attribute
rowBindingAttr (ByConst c) = c.attribute

||| Whether two claim bindings state the same attribute, type, claim, fold chain and mapping.
export
sameClaimBinding : ClaimBinding r -> ClaimBinding r -> Bool
sameClaimBinding a b =
  a.attribute == b.attribute && a.ty == b.ty && a.claim == b.claim && a.folds == b.folds && a.via == b.via

||| Whether two constant bindings state the same attribute and canonical value at compatible types.
export
sameConstBinding : ConstBinding r -> ConstBinding r -> Bool
sameConstBinding a b =
  a.attribute == b.attribute && constTyMatch a.ty b.ty && sameConstLit a.value b.value

||| One uncorrelated semijoin gate over a stored base roster relation `roster`: every binding equates an attribute of
||| `roster` (reading no attribute of the governed row) to a principal claim (possibly folded) or a leakproof non-float
||| constant literal, and the bound attributes cover `roster`'s entire primary key. Evaluated once per statement via a
||| PolicyReaderRole SECURITY DEFINER InitPlan.
public export
record RosterGate (0 r : Roster) where
  constructor MkRosterGate
  roster : QualName
  claims : NonEmpty (ClaimBinding r)
  consts : List (ConstBinding r)

||| Whether two roster gates check the same roster relation under equivalent sets of claim and constant bindings.
export
sameRosterGate : RosterGate r -> RosterGate r -> Bool
sameRosterGate a b =
  a.roster == b.roster
    && subsetOf sameClaimBinding (neToList a.claims) (neToList b.claims)
    && subsetOf sameClaimBinding (neToList b.claims) (neToList a.claims)
    && subsetOf sameConstBinding a.consts b.consts
    && subsetOf sameConstBinding b.consts a.consts
  where
    subsetOf : (x -> x -> Bool) -> List x -> List x -> Bool
    subsetOf eq xs ys = all (\x => any (eq x) ys) xs

export
dedupRosterGates : List (RosterGate r) -> List (RosterGate r)
dedupRosterGates [] = []
dedupRosterGates (x :: xs) = if any (sameRosterGate x) xs then dedupRosterGates xs else x :: dedupRosterGates xs

||| The rows a view holds: every row, claim-bound rows (optionally alongside constant equalities), constant-bound rows
||| alone (session-independent), or roster-gated rows (one or more uncorrelated full-PK semijoins over stored base
||| roster relations, optionally alongside claim and/or constant equalities on the governed row).
public export
data ViewRows : (0 r : Roster) -> Type where
  EveryRow : (ViewRows r)
  ClaimBound : NonEmpty (ClaimBinding r) -> List (ConstBinding r) -> (ViewRows r)
  ConstBound : NonEmpty (ConstBinding r) -> (ViewRows r)
  RosterBound : NonEmpty (RosterGate r) -> List (ClaimBinding r) -> List (ConstBinding r) -> (ViewRows r)

||| Every row-level binding a view requires of each admitted row of the governed relation (empty for `EveryRow` and for
||| a standalone `RosterBound` with no row-level equalities).
export
viewBindings : ViewRows r -> List (RowBinding r)
viewBindings EveryRow = []
viewBindings (ClaimBound bs cs) = map ByClaim (neToList bs) ++ map ByConst cs
viewBindings (ConstBound cs) = map ByConst (neToList cs)
viewBindings (RosterBound _ bs cs) = map ByClaim bs ++ map ByConst cs

||| Every uncorrelated roster gate a view requires (empty except for `RosterBound`).
export
rosterGates : ViewRows r -> List (RosterGate r)
rosterGates (RosterBound gs _ _) = neToList gs
rosterGates _ = []

||| What a principal reads of a relation. Its every attribute: a policy states rows alone.
public export
data ReadGrant : (0 r : Roster) -> Type where
  NoRead : (ReadGrant r)
  ||| A base relation's rows its policy, scope rule or opened layer reaches.
  ReadGranted : (ViewRows r) -> (ReadGrant r)
  ||| A derived relation's every row, read through its body: admitted only where the principal's base grants already
  ||| read everything the body reads (buildViews' `implied`), so it grants nothing of its own. Its SQL reads the body's
  ||| base relations under their grants; it is no table's, so Ddl.Access prints no object for it.
  ReadThroughBody : (ReadGrant r)
  ||| A derived relation's every row and every attribute, released to the principal (its declaration's `releases`), read
  ||| only through the reader owner's entry, which runs its body as the owner. It grants nothing of the base relations the
  ||| body reads, and no object of Ddl.Access's: what it declassifies is the derived relation's rows.
  ReadReleased : ReleaseKind -> (ReadGrant r)
  ||| An imported relation's every row, read through the principal's barrier view: granted by its publisher's offer,
  ||| which the bundle check holds the principal to (Check.Published), so no policy of this installation grants it and
  ||| Ddl.Access prints no object for it.
  ReadThroughImport : (ReadGrant r)

public export
data InsertGrant : (0 r : Roster) -> Type where
  NoInsert : (InsertGrant r)
  InsertGranted : (ViewRows r) -> (InsertGrant r)

||| An update's rows: the old image's (USING) and the new image's (WITH CHECK) are both these rows (PostgreSQL's implicit
||| WITH CHECK is never relied on).
public export
data UpdateGrant : (0 r : Roster) -> Type where
  NoUpdate : (UpdateGrant r)
  UpdateGranted : (ViewRows r) -> (UpdateGrant r)

public export
data DeleteGrant : (0 r : Roster) -> Type where
  NoDelete : (DeleteGrant r)
  DeleteGranted : (ViewRows r) -> (DeleteGrant r)

||| What one principal reaches of one relation: a base relation's rows (every operation's: which operations its roles
||| hold is the served programs' touches, Ddl.Access), a derived relation read through its body, or one released to it.
||| Built here alone.
export
data RelationPolicy : (0 r : Roster) -> Type where
  BaseRows : ViewRows r -> RelationPolicy r
  ThroughBody : RelationPolicy r
  ||| A non-stored derived relation read through its body under claim-bound rows derived from the principal's scopes:
  ||| every reader must state these bindings (`policyRead` answers `ReadGranted (ClaimBound bs)`), while no table or RLS
  ||| policy stands for it (`policyRows` answers `Missing`, its SQL reading its unfolded base tables under their own
  ||| policies).
  ThroughBodyScoped : NonEmpty (ClaimBinding r) -> RelationPolicy r
  ||| A stored derived relation's table (Analysis.Storage), read as its own: every row where the principal's grants of
  ||| everything its definition reads already reach every row, or the scope bindings (`ClaimBound`) under which its body
  ||| stays within the principal's grants (`storedRowsOf`), enforced by an RLS policy on the table (`policyRows`).
  StoredRows : ViewRows r -> RelationPolicy r
  ReleasedTo : ReleaseKind -> RelationPolicy r

||| A relation policy's grants, read (the installation's authority DDL prints them: Ddl.Access).
export
policyRead : (RelationPolicy r) -> (ReadGrant r)
policyRead (BaseRows rows) = ReadGranted rows
policyRead ThroughBody = ReadThroughBody
policyRead (ThroughBodyScoped bs) = ReadGranted (ClaimBound bs [])
policyRead (StoredRows rows) = ReadGranted rows
policyRead (ReleasedTo k) = ReadReleased k

||| A table-backed relation's rows (base or stored derived), the one condition every operation's policy prints (none for
||| an unfolded or released derived relation's read).
export
policyRows : (RelationPolicy r) -> Lookup (ViewRows r)
policyRows (BaseRows rows) = Found rows
policyRows ThroughBody = Missing
policyRows (ThroughBodyScoped _) = Missing
policyRows (StoredRows rows) = Found rows
policyRows (ReleasedTo _) = Missing

||| One principal's views: what it reaches by relation (only relations it reaches).
export
record PrincipalViews (0 r : Roster) where
  constructor MkPrincipalViews
  viewsPrincipal : DeclPath
  relations : TotalMap QualName (RelationPolicy r)
  ||| The installation's imported relations: every principal reads them through its own barrier view, never by a policy.
  imports : TotalMap QualName ()
  ||| The roster rows that must stand for any write of the principal to run: every one, read in each of its write
  ||| functions before the lock (Lower.Program). They reach no row of a relation, so no grant above reads them.
  writeAdmissions : List (RosterGate r)

||| Every declared principal's views, built only by `buildViews`.
export
record PolicyViews (0 r : Roster) where
  constructor MkPolicyViews
  principals : TotalMap DeclPath (PrincipalViews r)

||| One principal's views out of one catalogue's, decided to be that principal's (the key and the views' own principal
||| agree). Minted only by `viewsOf`, so a proof indexed by `views` and `p` was decided against `p`'s grants in exactly
||| those views: never another principal's, never another installation's.
export
data ViewsFor : (0 views : (PolicyViews r)) -> DeclPath -> Type where
  MkViewsFor : (PrincipalViews r) -> ViewsFor {r} views p

public export
data ViewsLookup : (0 views : (PolicyViews r)) -> DeclPath -> Type where
  ViewsFound : ViewsFor {r} views p -> ViewsLookup {r} views p
  ||| No views for a principal serving a program: the pipeline's bug (an ICE), never the author's.
  NoViews : ViewsLookup {r} views p

export
viewsOf : (views : (PolicyViews r)) -> (p : DeclPath) -> ViewsLookup {r} views p
viewsOf v p = case lookupMap p v.principals of
  Found pv => if pv.viewsPrincipal == p then ViewsFound (MkViewsFor pv) else NoViews
  Missing => NoViews

policyAt : ViewsFor {r} views p -> QualName -> Lookup (RelationPolicy r)
policyAt (MkViewsFor pv) rel = lookupMap rel pv.relations

||| A principal's read of a relation: by its policy, or, an import, through its barrier view.
grantIn : PrincipalViews r -> QualName -> (ReadGrant r)
grantIn pv rel = case lookupMap rel pv.relations of
  Found rp => policyRead rp
  Missing => if memberMap rel pv.imports then ReadThroughImport else NoRead

export
readGrant : ViewsFor {r} views p -> QualName -> (ReadGrant r)
readGrant (MkViewsFor pv) rel = grantIn pv rel

export
insertGrant : ViewsFor {r} views p -> QualName -> (InsertGrant r)
insertGrant v rel = case policyAt v rel of
  Found (BaseRows rows) => InsertGranted rows
  _ => NoInsert

export
updateGrant : ViewsFor {r} views p -> QualName -> (UpdateGrant r)
updateGrant v rel = case policyAt v rel of
  Found (BaseRows rows) => UpdateGranted rows
  _ => NoUpdate

export
deleteGrant : ViewsFor {r} views p -> QualName -> (DeleteGrant r)
deleteGrant v rel = case policyAt v rel of
  Found (BaseRows rows) => DeleteGranted rows
  _ => NoDelete

||| If principal `p` holds any roster-bound view referencing `roster`, returns the first governed relation so
||| Access.ReadWrite refuses any write by `p` to `roster` (compile-time non-escalation proof).
export
rosterGovernedBy : ViewsFor {r} views p -> QualName -> Lookup QualName
rosterGovernedBy (MkViewsFor pv) roster = go (mapToList pv.relations)
  where
    usesRoster : RelationPolicy r -> Bool
    usesRoster rp = case policyRows rp of
      Found vr => any (\g => g.roster == roster) (rosterGates vr)
      Missing => False
    go : List (QualName, RelationPolicy r) -> Lookup QualName
    go [] = Missing
    go ((gov, rp) :: rest) = if usesRoster rp then Found gov else go rest

||| Every principal's released relations (each a ReadReleased grant): the reader surface's owner-run entries, each a
||| planned read of the derived relation's every row.
export
releasedReads : (PolicyViews r) -> List (DeclPath, QualName)
releasedReads v = concatMap (\(p, pv) => concatMap (released p) (mapToList pv.relations)) (mapToList v.principals)
  where
    released : DeclPath -> (QualName, (RelationPolicy r)) -> List (DeclPath, QualName)
    released p (q, ReleasedTo _) = [(p, q)]
    released _ _ = []

isReleased : ReadGrant r -> Bool
isReleased (ReadReleased _) = True
isReleased _ = False

||| A principal's release of a derived relation, proved by the principal's own grant on it: minted only by
||| `provedReleases`, from the views the ReadReleased grant was filed in. A program proof never admits a release
||| (Access.Terms refuses one); this proof alone plans one, as the reader owner's entry (Plan.Catalogue's derived reads).
export
data Released : (0 views : PolicyViews r) -> Type where
  MkReleased : (principal : DeclPath) -> (relation : QualName) -> (v : ViewsFor {r} views principal)
            -> (0 granted : isReleased (readGrant v relation) = True) -> Released {r} views

export
releasedPrincipal : Released {r} views -> DeclPath
releasedPrincipal (MkReleased p _ _ _) = p

export
releasedRelation : Released {r} views -> QualName
releasedRelation (MkReleased _ q _ _) = q

||| Every release of the views, each proved by its principal's grant (`releasedReads`' pairs, in their order).
export
provedReleases : (views : PolicyViews r) -> Outcome (List (Released {r} views))
provedReleases views = gatherAll one (releasedReads views)
  where
    mint : (p : DeclPath) -> (q : QualName) -> ViewsFor {r} views p -> Outcome (Released {r} views)
    mint p q v with (isReleased (readGrant v q)) proof granted
      _ | True = Done (MkReleased p q v granted)
      _ | False = Internal (MkIce InAccessViews (Missed (LookupDecl (MkDeclPath DeclRelation q))))
    one : (DeclPath, QualName) -> Outcome (Released {r} views)
    one (p, q) = case viewsOf views p of
      ViewsFound v => mint p q v
      NoViews => Internal (MkIce InAccessViews (Missed (LookupDecl p)))

||| Every declared principal with every relation it reaches (Ddl.Access prints its policies from these).
export
principalPolicies : (PolicyViews r) -> List (DeclPath, List (QualName, (RelationPolicy r)))
principalPolicies v = map (\(p, pv) => (p, mapToList pv.relations)) (mapToList v.principals)

||| A principal's write admissions: the roster rows every one of its write functions requires before its lock.
export
writeAdmissionsOf : (PolicyViews r) -> DeclPath -> List (RosterGate r)
writeAdmissionsOf v p = case lookupMap p v.principals of
  Found pv => pv.writeAdmissions
  Missing => []

-- ---------------------------------------------------------------------------------------------------------------
-- Building

notYet : JsonPath -> Unimplemented -> Outcome a
notYet at what = Refused (MkNonEmpty (MkRefusal (InDescription at) (NotImplemented what)) [])

-- The attribute at a heading position.
attributeAt : List (Attribute r) -> Nat -> Lookup (Attribute r)
attributeAt [] _ = Missing
attributeAt (a :: _) Z = Found a
attributeAt (_ :: as) (S n) = attributeAt as n

||| A policy's rows resolved into a view: `all`; a predicate whose body is a chain of zero or more uncorrelated full-PK
||| semijoins over base roster relations in the principal's `hiddenReads` above a selection of claim and/or constant
||| equalities over the checked row (row 0 of its context) and nothing else (never bare boolean literals, contradictory
||| constants, correlated/partial-key semijoins, antijoins or disjunctions); or a scope rule's bindings.
resolveRows : {h : (Heading r)} -> RefinementEq r -> (ScalarTy r -> Bool)
           -> TotalMap QualName (NonEmpty AttrName) -> List QualName
           -> DeclPath -> QualName -> JsonPath -> PolicyRows {r} h -> Outcome (ViewRows r)
resolveRows _ _ _ _ _ _ _ AllRows = Done EveryRow
resolveRows _ _ _ _ _ _ _ (RowsScoped (MkNonEmpty b bs)) = Done (ClaimBound (MkNonEmpty (scoped b) (map scoped bs)) [])
  where
    scoped : ScopeBinding r -> ClaimBinding r
    scoped x = MkClaimBinding x.attribute x.ty x.claim [] x.via
resolveRows {h = row} eq notFloatBase basePKs hiddenReads principal policyRel at (RowsWhere (MkRowPred _ body)) =
  andThen (peelSemis body) $ \(rawGates, sel) =>
  andThen (gatherAll binding (conjuncts sel)) $ \rowBinds =>
  let gates = dedupRosterGates rawGates
      claims = concatMap claimOf rowBinds
      consts = dedupConsts (concatMap constOf rowBinds) in
  if hasContradiction consts
    then notYet at PolicyOutsideClaimEqualities
    else case (gates, claims, consts) of
      (g :: gs, bs, cs') => Done (RosterBound (MkNonEmpty g gs) bs cs')
      ([], b :: bs, cs') => Done (ClaimBound (MkNonEmpty b bs) cs')
      ([], [], c' :: cs') => Done (ConstBound (MkNonEmpty c' cs'))
      ([], [], []) => notYet at PolicyOutsideClaimEqualities
  where
    claimOf : RowBinding r -> List (ClaimBinding r)
    claimOf (ByClaim b) = [b]
    claimOf (ByConst _) = []
    constOf : RowBinding r -> List (ConstBinding r)
    constOf (ByConst c) = [c]
    constOf (ByClaim _) = []
    dedupConsts : List (ConstBinding r) -> List (ConstBinding r)
    dedupConsts [] = []
    dedupConsts (x :: xs) = if any (sameConstBinding x) xs then dedupConsts xs else x :: dedupConsts xs
    dedupClaims : List (ClaimBinding r) -> List (ClaimBinding r)
    dedupClaims [] = []
    dedupClaims (x :: xs) = if any (sameClaimBinding x) xs then dedupClaims xs else x :: dedupClaims xs
    hasContradiction : List (ConstBinding r) -> Bool
    hasContradiction [] = False
    hasContradiction (x :: xs) =
      any (\y => x.attribute == y.attribute && not (sameConstLit x.value y.value)) xs || hasContradiction xs
    binding : Expr {r} [row] TyBool -> Outcome (RowBinding r)
    binding e = case claimEqOf e of
      StatesClaimEq q => if q.eqRow /= 0 then notYet at PolicyOutsideClaimEqualities else
        case attributeAt (attributes row) q.eqCol of
          Found a => Done (ByClaim (MkClaimBinding (attributeName a) q.eqTy q.eqClaim q.eqFolds ViaClaim))
          Missing => Internal (MkIce InAccessViews (PastItsEnd MColumn (SubjectNode at)))
      NotClaimEq => case policyConstEqOf eq notFloatBase e of
        StatesConstEq q => if q.constRow /= 0 then notYet at PolicyOutsideClaimEqualities else
          case attributeAt (attributes row) q.constCol of
            Found a => Done (ByConst (MkConstBinding (attributeName a) q.constTy q.constValue))
            Missing => Internal (MkIce InAccessViews (PastItsEnd MColumn (SubjectNode at)))
        NotConstEq => notYet at PolicyOutsideClaimEqualities
    gateBinding : {0 ctx : List (Heading r)} -> (relHd : Heading r) -> Expr {r} ctx TyBool -> Outcome (RowBinding r)
    gateBinding relHd e = case claimEqOf e of
      StatesClaimEq q => if q.eqRow /= 0 || not (notFloatBase q.eqTy) then notYet at PolicyOutsideClaimEqualities else
        case attributeAt (attributes relHd) q.eqCol of
          Found a => Done (ByClaim (MkClaimBinding (attributeName a) q.eqTy q.eqClaim q.eqFolds ViaClaim))
          Missing => Internal (MkIce InAccessViews (PastItsEnd MColumn (SubjectNode at)))
      NotClaimEq => case policyConstEqOf eq notFloatBase e of
        StatesConstEq q => if q.constRow /= 0 then notYet at PolicyOutsideClaimEqualities else
          case attributeAt (attributes relHd) q.constCol of
            Found a => Done (ByConst (MkConstBinding (attributeName a) q.constTy q.constValue))
            Missing => Internal (MkIce InAccessViews (PastItsEnd MColumn (SubjectNode at)))
        NotConstEq => notYet at PolicyOutsideClaimEqualities
    rosterGateOf : {0 ph, rh : Heading r} -> Rel {r} [] (ph :: [row]) rh -> Outcome (RosterGate r)
    rosterGateOf (Join _ (AtomsSnoc AtomsNil (AtomRel (MkRelRef q relHd _ _))) innerSel _ _ _) =
      case lookupMap q basePKs of
        Missing => notYet at PolicyOutsideClaimEqualities
        Found pkAttrs => case conjuncts innerSel of
          [] => notYet at PolicyOutsideClaimEqualities
          (c :: cs) => andThen (both (gateBinding relHd c) (gatherAll (gateBinding relHd) cs)) $ \(first, rest) =>
            let allBinds = first :: rest
                claims = dedupClaims (concatMap claimOf allBinds)
                consts = dedupConsts (concatMap constOf allBinds) in
            if hasContradiction consts
              then notYet at PolicyOutsideClaimEqualities
              else case claims of
                [] => notYet at PolicyOutsideClaimEqualities
                (cl :: cls) =>
                  let boundAttrs = map (.attribute) (cl :: cls) ++ map (.attribute) consts in
                  if not (all (\pk => elem pk boundAttrs) (neToList pkAttrs))
                    then notYet at PolicyOutsideClaimEqualities
                    else if not (elem q hiddenReads)
                      then Refused (MkNonEmpty (MkRefusal (InDescription at) (PolicyRefused principal policyRel (RosterNotHiddenRead q))) [])
                      else Done (MkRosterGate q (MkNonEmpty cl cls) consts)
    rosterGateOf _ = notYet at PolicyOutsideClaimEqualities
    peelSemis : {0 ph : Heading r} -> Rel {r} [] [row] ph -> Outcome (List (RosterGate r), List (Expr {r} [row] TyBool))
    peelSemis (Join _ AtomsNil sel _ _ _) = Done ([], sel)
    peelSemis (DJoin DSemi left inner SemiOut _) =
      andThen (peelSemis left) $ \(gs, sel) =>
      mapOutcome (\g => (gs ++ [g], sel)) (rosterGateOf inner)
    peelSemis _ = notYet at PolicyOutsideClaimEqualities

twice : Outcome a
twice = Internal (MkIce InAccessViews (TwoWhereOne TwicePolicy WholeInstallation))

-- A resolved policy: a base relation's rows to file at once, or a read of a derived relation (unscoped or claim-bound),
-- filed only once the base grants imply it.
data Resolved : (0 r : Roster) -> Type where
  BaseArm : (DeclPath, QualName, RelationPolicy r) -> Resolved r
  DerivedRead : DeclPath -> QualName -> JsonPath -> Resolved r
  DerivedReadScoped : DeclPath -> QualName -> JsonPath -> NonEmpty (ClaimBinding r) -> Resolved r

||| One built policy resolved. A policy on a derived relation reads every row of it, or claim-bound rows whose base
||| grants imply its body; it waits for the base grants.
resolvePolicy : RefinementEq r -> (ScalarTy r -> Bool) -> TotalMap QualName (NonEmpty AttrName)
             -> TotalMap DeclPath (List QualName) -> TotalMap QualName () -> BuiltPolicy r -> Outcome (Resolved r)
resolvePolicy eq notFloatBase basePKs hiddenByPrincipal derived bp =
  let hidden = case lookupMap bp.principal hiddenByPrincipal of { Found hs => hs; Missing => [] }
      resolved = resolveRows eq notFloatBase basePKs hidden bp.principal bp.policyRelation bp.policyAt bp.rows in
  if memberMap bp.policyRelation derived
    then andThen resolved (\rows => case rows of
      EveryRow => Done (DerivedRead bp.principal bp.policyRelation bp.policyAt)
      ClaimBound bs [] => Done (DerivedReadScoped bp.principal bp.policyRelation bp.policyAt bs)
      ClaimBound _ (_ :: _) => notYet bp.policyAt ClaimBoundReadPolicyOnDerived
      ConstBound _ => notYet bp.policyAt ClaimBoundReadPolicyOnDerived
      RosterBound _ _ _ => notYet bp.policyAt ClaimBoundReadPolicyOnDerived)
    else mapOutcome (\rows => BaseArm (bp.principal, bp.policyRelation, BaseRows rows)) resolved

||| One write admission resolved: a base relation's row named by claim and constant equalities covering its primary key,
||| at least one of them a claim's, so the caller's own row and no other decides. Any other predicate, and a derived
||| relation, is refused at the admission's node.
resolveWriteAdmission : RefinementEq r -> (ScalarTy r -> Bool) -> TotalMap QualName (NonEmpty AttrName) -> BuiltPolicy r
                     -> Outcome (DeclPath, RosterGate r)
resolveWriteAdmission eq notFloatBase basePKs bp =
  andThen (resolveRows eq notFloatBase basePKs [] bp.principal bp.policyRelation bp.policyAt bp.rows) $ \rows =>
  case (rows, lookupMap bp.policyRelation basePKs) of
    (ClaimBound cs ks, Found pk) =>
      let bound = map (.attribute) (neToList cs) ++ map (.attribute) ks in
      if all (\a => elem a bound) (neToList pk) && all (\c => notFloatBase c.ty) (neToList cs)
        then Done (bp.principal, MkRosterGate bp.policyRelation cs ks)
        else notYet bp.policyAt PolicyOutsideClaimEqualities
    _ => notYet bp.policyAt PolicyOutsideClaimEqualities

||| Files one write admission under its principal.
fileAdmission : TotalMap DeclPath (PrincipalViews r) -> (DeclPath, RosterGate r) -> Outcome (TotalMap DeclPath (PrincipalViews r))
fileAdmission m (p, g) = case lookupMap p m of
  Missing => Internal (MkIce InAccessViews (Missed (LookupDecl p)))
  Found pv => Done (insertMap p ({ writeAdmissions $= (++ [g]) } pv) m)

fileAdmissions : TotalMap DeclPath (PrincipalViews r) -> List (DeclPath, RosterGate r) -> Outcome (TotalMap DeclPath (PrincipalViews r))
fileAdmissions m [] = Done m
fileAdmissions m (x :: xs) = andThen (fileAdmission m x) (\m' => fileAdmissions m' xs)

||| Files one relation's policy. Two for one relation are the checker's bug (Check.Access refuses them as DeclaredTwice
||| or BesideScope, and an opened layer files only what nothing else reaches), an ICE: never silently overwritten.
file : TotalMap DeclPath (PrincipalViews r) -> (DeclPath, QualName, RelationPolicy r) -> Outcome (TotalMap DeclPath (PrincipalViews r))
file m (p, rel, rp) = case lookupMap p m of
  Missing => Internal (MkIce InAccessViews (Missed (LookupDecl p)))
  Found pv => case lookupMap rel pv.relations of
    Found _ => twice
    Missing => Done (insertMap p ({ relations $= insertMap rel rp } pv) m)

fileAll : TotalMap DeclPath (PrincipalViews r) -> List (DeclPath, QualName, RelationPolicy r) -> Outcome (TotalMap DeclPath (PrincipalViews r))
fileAll m [] = Done m
fileAll m (x :: xs) = andThen (file m x) (\m' => fileAll m' xs)

||| Every declared principal's views, from the logical set itself (its policies, scope rules, opened layers and derived
||| relations, never a caller's lists), every policy refusal gathered. One pass over the policies, each filed under its
||| principal: O(P log R + R log R) for P policies over R principals and relations.
export
buildViews : (ls : LogicalSet)
          -> (implied : DeclPath -> (QualName -> ReadGrant (SetRoster ls)) -> List (ClaimBinding (SetRoster ls)) -> QualName -> JsonPath -> Outcome ())
          -> Outcome (PolicyViews (SetRoster ls))
buildViews ls implied =
  let eq = refinementEqOf (rosterOf (envOf (schemaOf ls)))
      basePKs = mapFromList (concatMap (\r => case definition (schemaOf ls) r of
                  BaseInsertOnly _ => [(declName (envOf (schemaOf ls)) r, neMap (Authored . columnName (schemaOf ls)) (primaryKey (schemaOf ls) r))]
                  BaseMutable _ _ => [(declName (envOf (schemaOf ls)) r, neMap (Authored . columnName (schemaOf ls)) (primaryKey (schemaOf ls) r))]
                  _ => []) (declarations (envOf (schemaOf ls)) KRelation))
      hiddenByPrincipal = mapFromList (map (\d => (declPath (envOf (schemaOf ls)) d, map (declName (envOf (schemaOf ls))) (principalHiddenReads (schemaOf ls) d)))
                                           (declarations (envOf (schemaOf ls)) KPrincipal))
      derived = mapFromList (map (\r => (relationName r, ())) (derivedRelations ls))
      imports = mapFromList (concatMap (\r => case definition (schemaOf ls) r of
                  ImportedFrom _ => [(declName (envOf (schemaOf ls)) r, ())]
                  _ => []) (declarations (envOf (schemaOf ls)) KRelation))
      empty = mapFromList (map (\d => (declPath (envOf (schemaOf ls)) d, MkPrincipalViews (declPath (envOf (schemaOf ls)) d) emptyMap imports []))
                               (declarations (envOf (schemaOf ls)) KPrincipal)) in
  andThen (gatherAll (resolvePolicy eq notFloatBase basePKs hiddenByPrincipal derived) (builtPolicies ls)) $ \rs =>
  andThen (gatherAll (resolveWriteAdmission eq notFloatBase basePKs) (builtWriteAdmissions ls)) $ \admits =>
  andThen (fileAdmissions empty admits) $ \admitted =>
  andThen (fileAll admitted (concatMap base rs)) $ \baseViews =>
  andThen (throughBodies (concatMap derivedRead rs) baseViews ordered) $ \read =>
  andThen (gatherAll (released read) releases) $ \rels =>
  mapOutcome MkPolicyViews (fileAll read rels)
  where
    notFloatBase : ScalarTy (SetRoster ls) -> Bool
    notFloatBase = go (S (declarationCount (envOf (schemaOf ls)) KRefinement))
      where
        go : Nat -> ScalarTy (SetRoster ls) -> Bool
        go Z (TyRefinement _) = False
        go (S k) (TyRefinement d) = go k (refinementBaseTy (schemaOf ls) (MkDecl d))
        go _ t = notFloatTy t
    base : Resolved (SetRoster ls) -> List (DeclPath, QualName, RelationPolicy (SetRoster ls))
    base (BaseArm a) = [a]
    base (DerivedRead _ _ _) = []
    base (DerivedReadScoped _ _ _ _) = []
    derivedRead : Resolved (SetRoster ls) -> List (DeclPath, QualName, JsonPath, Maybe (NonEmpty (ClaimBinding (SetRoster ls))))
    derivedRead (BaseArm _) = []
    derivedRead (DerivedRead p q at) = [(p, q, at, Nothing)]
    derivedRead (DerivedReadScoped p q at bs) = [(p, q, at, Just bs)]
    releases : List (DeclPath, JsonPath, QualName, ReleaseKind)
    releases = let s = schemaOf ls in
      concatMap (\d => map (\(r, k) => (declPath (envOf s) d, declAt (envOf s) d, declName (envOf s) r, k)) (principalReleases s d))
                (declarations (envOf s) KPrincipal)
    refuseRelease : DeclPath -> JsonPath -> QualName -> ReleaseFault -> Outcome a
    refuseRelease p at q f = Refused (MkNonEmpty (MkRefusal (InDescription at) (ReleaseRefused p q f)) [])
    -- the relations the write programs a principal serves change
    writtenBy : DeclPath -> List QualName
    writtenBy p = concatMap (\sp => case sp.servedProgram of
                    WriteLogical w => if elem p sp.servedBy then map (\c => relRefName (target c)) (writeChanges w) else []
                    ReadLogical _ => []) (servedPrograms ls)
    -- a principal's release of a derived relation, filed as its every-row read: a base relation is never released; a
    -- relation the principal's policy already reads is read by that policy (a release beside it is refused); a guarded
    -- release holds only where the principal's programs write nothing the body reads (the WriteProbeGuard)
    released : TotalMap DeclPath (PrincipalViews (SetRoster ls)) -> (DeclPath, JsonPath, QualName, ReleaseKind) -> Outcome (DeclPath, QualName, RelationPolicy (SetRoster ls))
    released vs (p, at, q, k) = case findFirst (\r => relationName r == q) (derivedRelations ls) of
      Missing => refuseRelease p at q ReleaseOfBase
      Found r =>
        let filed = Done (p, q, ReleasedTo k)
            guarded = case k of
              ReleaseInteractive => filed
              ReleaseGuarded => case relDefinition r of
                Intensional body =>
                  let reads = map fst (readsOf (definitionsOf ls) body) in
                  case findFirst (\w => elem w reads) (writtenBy p) of
                    Found w => refuseRelease p at q (GuardedReleaseWrites w)
                    Missing => filed
                Extensional _ _ => Internal (MkIce InAccessViews (Missed (LookupDecl (MkDeclPath DeclRelation q)))) in
        case lookupMap p vs of
          Found pv => case lookupMap q pv.relations of
            Found _ => refuseRelease p at q ReleaseBesidePolicy
            Missing => guarded
          Missing => guarded
    -- The derived relations, each after every derived relation its body reads directly (a stratified set has this
    -- order; Check refuses a cycle before views are built, so a relation left past the fuel keeps its place).
    ordered : List (RelationIR (schemaOf ls))
    ordered = place (length ds) [] ds
      where
        directReads : RelationIR (schemaOf ls) -> List QualName
        directReads r = case relDefinition r of
          Intensional body => filter (\n => elem n (map relationName (derivedRelations ls))) (map fst (readsOf emptyMap body))
          Extensional _ _ => []
        ds : List (RelationIR (schemaOf ls), List QualName)
        ds = map (\r => (r, directReads r)) (derivedRelations ls)
        place : Nat -> List (RelationIR (schemaOf ls)) -> List (RelationIR (schemaOf ls), List QualName)
             -> List (RelationIR (schemaOf ls))
        place _ done [] = reverse done
        place Z done rest = reverse done ++ map fst rest
        place (S k) done rest =
          let placed = map relationName done
              isReady = \(_, reads) => all (\n => elem n placed) reads in
          place k (reverse (map fst (filter isReady rest)) ++ done) (filter (not . isReady) rest)
    grantsOf : TotalMap DeclPath (PrincipalViews (SetRoster ls)) -> DeclPath -> QualName -> ReadGrant (SetRoster ls)
    grantsOf vs p r = case lookupMap p vs of
      Found pv => grantIn pv r
      Missing => NoRead
    releasedBy : DeclPath -> QualName -> Bool
    releasedBy p q = any (\(p', _, q', _) => p' == p && q' == q) releases
    -- A stored relation's rows for a principal: every row, where its grant of each relation the definition reads (readsOf
    -- reads a derived one through its own definition) is every row; or its scope bindings (`ClaimBound`), where every
    -- relation the definition reads holds a `ReadGranted` view whose bindings `implied` already proved follow from those
    -- output bindings. Any other (an import's barrier view included: a derived relation over an import is never stored,
    -- Analysis.Storage.Decide's ReadsImport) is the derived-read proof's bug, so the table is never read beyond a view.
    storedRowsOf : TotalMap DeclPath (PrincipalViews (SetRoster ls)) -> DeclPath -> RelationIR (schemaOf ls) -> JsonPath
                -> ViewRows (SetRoster ls) -> Outcome (ViewRows (SetRoster ls))
    storedRowsOf vs p r at rows = case relDefinition r of
      Intensional body =>
        let reads = readsOf (definitionsOf ls) body
            ok : ReadGrant (SetRoster ls) -> Bool
            ok g = case (rows, g) of
              (EveryRow, ReadGranted EveryRow) => True
              (EveryRow, ReadGranted (ConstBound _)) => True
              (EveryRow, ReadGranted (RosterBound _ _ _)) => True
              (ClaimBound _ _, ReadGranted _) => True
              _ => False
            readGates : ReadGrant (SetRoster ls) -> List (RosterGate (SetRoster ls))
            readGates (ReadGranted vr) = rosterGates vr
            readGates _ = []
            gates = dedupRosterGates (concatMap (\(b, _) => readGates (grantsOf vs p b)) reads) in
        if all (\(b, _) => ok (grantsOf vs p b)) reads
          then case (rows, gates) of
            (EveryRow, g :: gs) => Done (RosterBound (MkNonEmpty g gs) [] [])
            (ClaimBound bs cs, g :: gs) => Done (RosterBound (MkNonEmpty g gs) (neToList bs) cs)
            _ => Done rows
          else Internal (MkIce InAccessViews (Disagreed StoredBeyondGrants (SubjectNode at)))
      Extensional _ _ => Internal (MkIce InAccessViews (Missed (LookupDecl (MkDeclPath DeclRelation (relationName r)))))
    -- Scope bindings for a derived relation under principal `p`'s scope rules: every attribute of a scope's refinement
    -- (mirroring Logical.Build.scopePolicies on base relations).
    derivedScopeBindings : DeclPath -> RelationIR (schemaOf ls) -> List (ClaimBinding (SetRoster ls))
    derivedScopeBindings p r = concatMap one (scopeRules (policyCheckOf ls))
      where
        attr : {0 d : Decl (envOf (schemaOf ls)) KRelation} -> Column (schemaOf ls) d -> AttrName
        attr c = Authored (columnName (schemaOf ls) c)
        bind : {0 d : Decl (envOf (schemaOf ls)) KRelation} -> ClaimSpec (SetRoster ls) -> ClaimVia -> Column (schemaOf ls) d -> ClaimBinding (SetRoster ls)
        bind sp v c = MkClaimBinding (attr c) (columnType (schemaOf ls) c) sp [] v
        one : SomeScope (schemaOf ls) -> List (ClaimBinding (SetRoster ls))
        one (MkSomeScope pr sc) =
          if declPath (envOf (schemaOf ls)) pr /= p then []
          else
            let spec = heldSpec (schemaOf ls) (scopeClaim sc)
                via = case scopeThrough sc of
                        ClaimDirect => ViaClaim
                        MappedBy m src tgt _ => ViaMapping (declName (envOf (schemaOf ls)) m) (attr src) (attr tgt) in
            case scopeThrough sc of
              MappedBy m src _ _ =>
                if m == r.relDecl then [bind spec ViaClaim src]
                else map (bind spec via) (columnsOfRefinement (schemaOf ls) (scopeRefinement sc) r.relDecl)
              ClaimDirect => map (bind spec via) (columnsOfRefinement (schemaOf ls) (scopeRefinement sc) r.relDecl)
    -- Claim bindings inferred from a principal's explicit base-relation policies for a derived relation whose principal
    -- declared per-table claim-bound policies rather than `g.scope`: every `(attribute, ty)` of the derived heading
    -- matching a claim binding on a base relation its body reads (verified by `implied` before filing).
    derivedBaseClaimBindings : TotalMap DeclPath (PrincipalViews (SetRoster ls)) -> DeclPath -> RelationIR (schemaOf ls)
                            -> List (ClaimBinding (SetRoster ls))
    derivedBaseClaimBindings vs p r = case relDefinition r of
      Intensional body =>
        let reads = map fst (readsOf (definitionsOf ls) body)
            claimsOf : ReadGrant (SetRoster ls) -> List (ClaimBinding (SetRoster ls))
            claimsOf (ReadGranted (ClaimBound bs _)) = neToList bs
            claimsOf (ReadGranted (RosterBound _ bs _)) = bs
            claimsOf _ = []
            baseClaims = concatMap (claimsOf . grantsOf vs p) reads
            hdAttrs = attributes (relationHeading r)
            dedup : List (ClaimBinding (SetRoster ls)) -> List (ClaimBinding (SetRoster ls))
            dedup [] = []
            dedup (x :: xs) = if any (sameClaimBinding x) xs then dedup xs else x :: dedup xs
            matched = concatMap (\cb =>
              concatMap (\a =>
                if attributeName a == cb.attribute && attributeTy a == cb.ty
                  then [MkClaimBinding (attributeName a) (attributeTy a) cb.claim cb.folds cb.via]
                  else []) hdAttrs) baseClaims in
        dedup matched
      Extensional _ _ => []
    -- One derived relation's reads, for every principal, under the grants filed so far (its body's derived reads are
    -- filed first, by `ordered`): a declared read (unscoped or claim-bound) is filed when its body reads within the
    -- principal's grants and refused otherwise; an undeclared one is proved the same way, and when a derived relation
    -- carries attributes of a principal's scope refinement or explicit base claim bindings, it is filed under those
    -- bindings once its body stays inside the principal's grants under them (`StoredRows` when stored, with an RLS
    -- policy on its table, or `ThroughBodyScoped` when unfolded). A released relation is read by its release alone.
    throughOne : List (DeclPath, QualName, JsonPath, Maybe (NonEmpty (ClaimBinding (SetRoster ls))))
              -> TotalMap DeclPath (PrincipalViews (SetRoster ls))
              -> RelationIR (schemaOf ls) -> Outcome (List (DeclPath, QualName, RelationPolicy (SetRoster ls)))
    throughOne declared vs r =
      let q = relationName r
          at = declAt (envOf (schemaOf ls)) r.relDecl
          stored = isStored (storagePlanOf ls) q
          fileUnscoped : DeclPath -> JsonPath -> Outcome (List (DeclPath, QualName, RelationPolicy (SetRoster ls)))
          fileUnscoped p siteAt =
            if stored then mapOutcome (\rows => [(p, q, StoredRows rows)]) (storedRowsOf vs p r siteAt EveryRow)
                      else Done [(p, q, ThroughBody)]
          fileScoped : DeclPath -> JsonPath -> NonEmpty (ClaimBinding (SetRoster ls))
                    -> Outcome (List (DeclPath, QualName, RelationPolicy (SetRoster ls)))
          fileScoped p siteAt bs =
            if stored then mapOutcome (\rows => [(p, q, StoredRows rows)]) (storedRowsOf vs p r siteAt (ClaimBound bs []))
                      else Done [(p, q, ThroughBodyScoped bs)]
          tryScoped : DeclPath -> List (ClaimBinding (SetRoster ls))
                   -> Outcome (List (DeclPath, QualName, RelationPolicy (SetRoster ls)))
          tryScoped _ [] = Done []
          tryScoped p (b :: bs) = case implied p (grantsOf vs p) (b :: bs) q at of
            Done () => fileScoped p at (MkNonEmpty b bs)
            Refused _ => Done []
            Internal ice => Internal ice in
      mapOutcome concat (gatherAll (\p => case findFirst (\(p', q', _, _) => p' == p && q' == q) declared of
        Found (_, _, dat, Nothing) => andThen (implied p (grantsOf vs p) [] q dat) (\_ => fileUnscoped p dat)
        Found (_, _, dat, Just bs) => andThen (implied p (grantsOf vs p) (neToList bs) q dat) (\_ => fileScoped p dat bs)
        Missing => if releasedBy p q then Done [] else case implied p (grantsOf vs p) [] q at of
          Done () => fileUnscoped p at
          Refused _ => case derivedScopeBindings p r of
            [] => tryScoped p (derivedBaseClaimBindings vs p r)
            (b :: bs) => case implied p (grantsOf vs p) (b :: bs) q at of
              Done () => fileScoped p at (MkNonEmpty b bs)
              Refused _ => tryScoped p (derivedBaseClaimBindings vs p r)
              Internal ice => Internal ice
          Internal ice => Internal ice) (map fst (mapToList vs)))
    throughBodies : List (DeclPath, QualName, JsonPath, Maybe (NonEmpty (ClaimBinding (SetRoster ls))))
                 -> TotalMap DeclPath (PrincipalViews (SetRoster ls))
                 -> List (RelationIR (schemaOf ls)) -> Outcome (TotalMap DeclPath (PrincipalViews (SetRoster ls)))
    throughBodies _ vs [] = Done vs
    throughBodies declared vs (r :: rest) =
      andThen (throughOne declared vs r) $ \filed =>
      andThen (fileAll vs filed) $ \vs' => throughBodies declared vs' rest
