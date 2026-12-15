||| A principal's policies as typed authorization views (architecture 2.12; Rizvi et al., SIGMOD 2004). For each
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| principal and relation, one grant per operation: Read `π_cols σ_rows R`, Insert the new image's rows, Update its
||| columns with the old image's rows and the new image's, Delete the old image's. A relation with no grant of an
||| operation is no access to it (`NoRead`, `NoInsert`, ...), one encoding: the map holds only relations a principal
||| has some grant on.
|||
||| The rows of a view are resolved here, once, from the policy's predicate into `ViewRows`, so every consumer (the
||| program proofs, Ddl.Access's printed policies) reads one value and none walks a predicate again. The subset this
||| cut decides is deliberately small: every row (`all`), or a conjunction of `attribute = claims.field` equalities
||| (`ClaimBound`) at a type whose equality pg_proc marks leakproof (AxLeakproofCatalog), the tenant and owner keys
||| real schemas state. Any other predicate (another relation, a disjunction, an order comparison, a function) and a
||| Read policy on a derived relation are refused NotImplemented at the policy's node: no view states rows this cut
||| cannot reason about.
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| principal and base relation, one view of rows, every operation's: its declared policy, a scope rule's bindings, or an
||| opened layer's every row. A policy states rows alone: which operations and attributes the principal's roles hold is
||| derived from the programs its logins serve (their proved touches, Ddl.Access), so no grant is dead and none is
||| missing. A relation no view reaches is no access (`NoRead`, `NoInsert`, ...), one encoding.
|||
||| The rows of a view are resolved here, once, into `(ViewRows r)`, so every consumer (the program proofs, Ddl.Access's
||| printed policies) reads one value and none walks a predicate again. The subset this cut decides is deliberately
||| small: every row (`all`), or a conjunction of `attribute = claims.field` equalities (`ClaimBound`) at a type whose
||| equality pg_proc marks leakproof (AxLeakproofCatalog), each claim the value itself or, through a scope's mapping, the
||| value its key gives. Any other predicate (another relation, a disjunction, an order comparison, a function) and a
||| claim-bound policy on a derived relation are refused NotImplemented at the policy's node.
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
module Grizzle.Access.Views

import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Grizzle.Desc.Ast
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Grizzle.Desc.Ast
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.Desc.Ast
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Desc.Ast
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Scalar.Registry
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Logical.Write
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Grizzle.Logical.Build
import Grizzle.Check.Access
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Logical.Program
import Grizzle.Logical.Build
import Grizzle.Check.Access
import Grizzle.Check.Catalogue
import Grizzle.Schema.Env
import Grizzle.Logical.Definitions
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Grizzle.Analysis.Storage
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.Analysis.Storage
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Analysis.Storage
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- Claim equalities, the one shape this cut decides (shared by the views, the read checks and the write pins)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| One conjunct `row.attribute = claims.field`: the attribute's row and position in a term's context, the claims
||| declaration and field, and the type compared (its equality leakproof).
public export
record ClaimEq where
  constructor MkClaimEq
  eqRow : Nat
  eqCol : Nat
  eqClaims : String
  eqField : String
  eqTy : ScalarTy

mutual
  conjunctsOf : Expr ctx TyBool -> List (Expr ctx TyBool)
  conjunctsOf (EAnd a as) = conjunctsOf a ++ conjuncts as
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
  conjunctsOf e = [e]

  ||| A conjunction's conjuncts, nested `and`s flattened.
  export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  conjuncts : List (Expr ctx TyBool) -> List (Expr ctx TyBool)
  conjuncts [] = []
  conjuncts (e :: rest) = conjunctsOf e ++ conjuncts rest

isLeakproof : ScalarFn -> Bool
isLeakproof f = case fnLeakproof f of
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  conjuncts : List (Expr {r} ctx TyBool) -> List (Expr ctx TyBool)
  conjuncts [] = []
  conjuncts (e :: rest) = conjunctsOf e ++ conjuncts rest

-- A claim equality compares at the claim's base where it compares at the claim's own refinement (claimEqOf below), so
-- no refinement's leakproofness is read here: one is decided leakproof only by its base, a built-in type.
isLeakproof : (ScalarFn r) -> Bool
isLeakproof f = case fnLeakproof (MkRefinementEq (\_ => False)) f of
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
  IsLeakproof => True
  NotLeakproof => False

||| The claim equality a conjunct states, if it is one: `=` at a leakproof type between a column and a claim (either
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| side). Any other conjunct states none.
public export
data ClaimEqOf : Type where
  StatesClaimEq : ClaimEq -> ClaimEqOf
  NotClaimEq : ClaimEqOf

-- An argument of a call, its type erased (only its shape is read).
data ArgTerm : List Heading -> Type where
  MkArgTerm : {0 t : ScalarTy} -> Expr ctx t -> ArgTerm ctx

export
claimEqOf : Expr ctx TyBool -> ClaimEqOf
claimEqOf (EApply (FnCompare CmpEq t) args) =
  if not (isLeakproof (FnCompare CmpEq t)) then NotClaimEq else case argTerms args of
    [MkArgTerm (ECol r c), MkArgTerm (EClaim k f _)] => StatesClaimEq (MkClaimEq (rowPos r) (colPos c) k f t)
    [MkArgTerm (EClaim k f _), MkArgTerm (ECol r c)] => StatesClaimEq (MkClaimEq (rowPos r) (colPos c) k f t)
    _ => NotClaimEq
  where
    argTerms : Args ctx ts -> List (ArgTerm ctx)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
    argTerms ArgNil = []
    argTerms (ArgCons x xs) = MkArgTerm x :: argTerms xs
claimEqOf _ = NotClaimEq

||| Every claim equality among a selection's conjuncts.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
claimEqs : List (Expr ctx TyBool) -> List ClaimEq
claimEqs sel = concatMap one (conjuncts sel)
  where
    one : Expr ctx TyBool -> List ClaimEq
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
claimEqs : List (Expr {r} ctx TyBool) -> List (ClaimEq r)
claimEqs sel = concatMap one (conjuncts sel)
  where
    one : Expr {r} ctx TyBool -> List (ClaimEq r)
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
    one e = case claimEqOf e of
      StatesClaimEq q => [q]
      NotClaimEq => []

-- ---------------------------------------------------------------------------------------------------------------
-- Views

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| One conjunct of a claim-bound view: the row's attribute (by name) equals the caller's claim `claims.field`,
||| compared at `ty`.
public export
record ClaimBinding where
  constructor MkClaimBinding
  attribute : String
  ty : ScalarTy
  claims : String
  field : String

||| The rows a view holds: every row, or those whose bound attributes equal the caller's claims.
public export
data ViewRows : Type where
  EveryRow : ViewRows
  ClaimBound : NonEmpty ClaimBinding -> ViewRows

public export
data ReadGrant : Type where
  NoRead : ReadGrant
  ReadGranted : (cols : List String) -> ViewRows -> ReadGrant

public export
data InsertGrant : Type where
  NoInsert : InsertGrant
  InsertGranted : ViewRows -> InsertGrant

||| An Update policy: the columns it may change, the old image's rows (USING) and the new image's (WITH CHECK), both
||| stated (PostgreSQL's implicit WITH CHECK is never relied on).
public export
record UpdateView where
  constructor MkUpdateView
  cols : List String
  oldRows : ViewRows
  newRows : ViewRows

public export
data UpdateGrant : Type where
  NoUpdate : UpdateGrant
  UpdateGranted : UpdateView -> UpdateGrant

public export
data DeleteGrant : Type where
  NoDelete : DeleteGrant
  DeleteGranted : ViewRows -> DeleteGrant

||| Every operation's grant on one relation for one principal. Built here alone.
export
record RelationPolicy where
  constructor MkRelationPolicy
  readGrantOf : ReadGrant
  insertGrantOf : InsertGrant
  updateGrantOf : UpdateGrant
  deleteGrantOf : DeleteGrant

||| One principal's views: its grants by relation (only relations it has some grant on). Built here alone.
export
record PrincipalViews where
  constructor MkPrincipalViews
  viewsPrincipal : DeclPath
  relations : TotalMap QualName RelationPolicy

||| Every declared principal's views, built only by `buildViews`.
export
record PolicyViews where
  constructor MkPolicyViews
  principals : TotalMap DeclPath PrincipalViews
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

||| The rows a view holds: every row, or those whose bound attributes equal the caller's claims.
public export
data ViewRows : (0 r : Roster) -> Type where
  EveryRow : (ViewRows r)
  ClaimBound : NonEmpty (ClaimBinding r) -> (ViewRows r)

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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
  ||| A stored derived relation's table (Analysis.Storage), read as its own: every row, which the principal's grants of
  ||| everything its definition reads already reach (storedRowsOf).
  StoredRows : ViewRows r -> RelationPolicy r
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  ||| A stored derived relation's table (Analysis.Storage), read as its own: every row, which the principal's grants of
  ||| everything its definition reads already reach (storedRowsOf).
  StoredRows : ViewRows r -> RelationPolicy r
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  ||| A stored derived relation's table (Analysis.Storage), read as its own: every row, which the principal's grants of
  ||| everything its definition reads already reach (storedRowsOf).
  StoredRows : ViewRows r -> RelationPolicy r
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ReleasedTo : ReleaseKind -> RelationPolicy r

||| A relation policy's grants, read (the installation's authority DDL prints them: Ddl.Access).
export
policyRead : (RelationPolicy r) -> (ReadGrant r)
policyRead (BaseRows rows) = ReadGranted rows
policyRead ThroughBody = ReadThroughBody
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
policyRead (StoredRows rows) = ReadGranted rows
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
policyRead (StoredRows rows) = ReadGranted rows
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
policyRead (StoredRows rows) = ReadGranted rows
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
policyRead (ReleasedTo k) = ReadReleased k

||| A base relation's rows, the one condition every operation's policy prints (none for a derived relation's read).
export
policyRows : (RelationPolicy r) -> Lookup (ViewRows r)
policyRows (BaseRows rows) = Found rows
policyRows ThroughBody = Missing
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
policyRows (StoredRows rows) = Found rows
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
policyRows (StoredRows rows) = Found rows
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
policyRows (StoredRows rows) = Found rows
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
policyRows (ReleasedTo _) = Missing

||| One principal's views: what it reaches by relation (only relations it reaches).
export
record PrincipalViews (0 r : Roster) where
  constructor MkPrincipalViews
  viewsPrincipal : DeclPath
  relations : TotalMap QualName (RelationPolicy r)
  ||| The installation's imported relations: every principal reads them through its own barrier view, never by a policy.
  imports : TotalMap QualName ()

||| Every declared principal's views, built only by `buildViews`.
export
record PolicyViews (0 r : Roster) where
  constructor MkPolicyViews
  principals : TotalMap DeclPath (PrincipalViews r)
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

||| One principal's views out of one catalogue's, decided to be that principal's (the key and the views' own principal
||| agree). Minted only by `viewsOf`, so a proof indexed by `views` and `p` was decided against `p`'s grants in exactly
||| those views: never another principal's, never another installation's.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
data ViewsFor : (0 views : PolicyViews) -> DeclPath -> Type where
  MkViewsFor : PrincipalViews -> ViewsFor views p

public export
data ViewsLookup : (0 views : PolicyViews) -> DeclPath -> Type where
  ViewsFound : ViewsFor views p -> ViewsLookup views p
  ||| No views for a principal serving a program: the pipeline's bug (an ICE), never the author's.
  NoViews : ViewsLookup views p

export
viewsOf : (views : PolicyViews) -> (p : DeclPath) -> ViewsLookup views p
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
data ViewsFor : (0 views : (PolicyViews r)) -> DeclPath -> Type where
  MkViewsFor : (PrincipalViews r) -> ViewsFor {r} views p

public export
data ViewsLookup : (0 views : (PolicyViews r)) -> DeclPath -> Type where
  ViewsFound : ViewsFor {r} views p -> ViewsLookup {r} views p
  ||| No views for a principal serving a program: the pipeline's bug (an ICE), never the author's.
  NoViews : ViewsLookup {r} views p

export
viewsOf : (views : (PolicyViews r)) -> (p : DeclPath) -> ViewsLookup {r} views p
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
viewsOf v p = case lookupMap p v.principals of
  Found pv => if pv.viewsPrincipal == p then ViewsFound (MkViewsFor pv) else NoViews
  Missing => NoViews

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
policyAt : ViewsFor views p -> QualName -> Lookup RelationPolicy
policyAt (MkViewsFor pv) rel = lookupMap rel pv.relations

export
readGrant : ViewsFor views p -> QualName -> ReadGrant
readGrant v rel = case policyAt v rel of
  Found rp => rp.readGrantOf
  Missing => NoRead

export
insertGrant : ViewsFor views p -> QualName -> InsertGrant
insertGrant v rel = case policyAt v rel of
  Found rp => rp.insertGrantOf
  Missing => NoInsert

export
updateGrant : ViewsFor views p -> QualName -> UpdateGrant
updateGrant v rel = case policyAt v rel of
  Found rp => rp.updateGrantOf
  Missing => NoUpdate

export
deleteGrant : ViewsFor views p -> QualName -> DeleteGrant
deleteGrant v rel = case policyAt v rel of
  Found rp => rp.deleteGrantOf
  Missing => NoDelete

||| Every declared principal with every relation it has a grant on (Ddl.Access prints its policies from these).
export
principalPolicies : PolicyViews -> List (DeclPath, List (QualName, RelationPolicy))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
policyAt : ViewsFor {r} views p -> QualName -> Lookup (RelationPolicy r)
policyAt (MkViewsFor pv) rel = lookupMap rel pv.relations

export
readGrant : ViewsFor {r} views p -> QualName -> (ReadGrant r)
readGrant v@(MkViewsFor pv) rel = case policyAt v rel of
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
policyAt : ViewsFor {r} views p -> QualName -> Lookup (RelationPolicy r)
policyAt (MkViewsFor pv) rel = lookupMap rel pv.relations

||| A principal's read of a relation: by its policy, or, an import, through its barrier view.
grantIn : PrincipalViews r -> QualName -> (ReadGrant r)
grantIn pv rel = case lookupMap rel pv.relations of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  Found rp => policyRead rp
  Missing => if memberMap rel pv.imports then ReadThroughImport else NoRead

export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
readGrant : ViewsFor {r} views p -> QualName -> (ReadGrant r)
readGrant (MkViewsFor pv) rel = grantIn pv rel

export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
principalPolicies v = map (\(p, pv) => (p, mapToList pv.relations)) (mapToList v.principals)

-- ---------------------------------------------------------------------------------------------------------------
-- Building

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
notYet : JsonPath -> String -> Outcome a
notYet at what = Refused (MkNonEmpty (MkRefusal (InDescription at) (NotImplemented what)) [])

outsideClaimEqualities : String
outsideClaimEqualities = "a policy predicate outside the claim equalities (each conjunct `attribute = claims.field`)"

-- The attribute at a heading position.
attributeAt : List Attribute -> Nat -> Lookup Attribute
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
notYet : JsonPath -> Unimplemented -> Outcome a
notYet at what = Refused (MkNonEmpty (MkRefusal (InDescription at) (NotImplemented what)) [])

-- The attribute at a heading position.
attributeAt : List (Attribute r) -> Nat -> Lookup (Attribute r)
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
attributeAt [] _ = Missing
attributeAt (a :: _) Z = Found a
attributeAt (_ :: as) (S n) = attributeAt as n

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A policy's rows resolved into a view: `all`, or a predicate whose body reads no relation and whose selection is
||| one or more claim equalities over the checked row (row 0 of its context) and nothing else.
resolveRows : JsonPath -> PolicyRows -> Outcome ViewRows
resolveRows _ AllRows = Done EveryRow
resolveRows at (RowsWhere (MkRowPred row _ body)) = case body of
  Join _ AtomsNil sel _ _ _ => case conjuncts sel of
    [] => notYet at outsideClaimEqualities
    (c :: cs) => mapOutcome (\(b, bs) => ClaimBound (MkNonEmpty b bs)) (both (binding c) (gatherAll binding cs))
  _ => notYet at outsideClaimEqualities
  where
    binding : Expr [row] TyBool -> Outcome ClaimBinding
    binding e = case claimEqOf e of
      NotClaimEq => notYet at outsideClaimEqualities
      StatesClaimEq q => if q.eqRow /= 0 then notYet at outsideClaimEqualities else
        case attributeAt (attributes row) q.eqCol of
          Found a => Done (MkClaimBinding (attributeName a) q.eqTy q.eqClaims q.eqField)
          Missing => Internal (MkIce "a policy predicate's column lies outside its checked row")

||| One policy's arm resolved into the grant it adds.
data Arm : Type where
  ArmRead : List String -> ViewRows -> Arm
  ArmInsert : ViewRows -> Arm
  ArmUpdate : UpdateView -> Arm
  ArmDelete : ViewRows -> Arm

resolveArm : JsonPath -> PolicyArm -> Outcome Arm
resolveArm at (ReadArm cs r) = mapOutcome (ArmRead cs) (resolveRows at r)
resolveArm at (InsertArm r) = mapOutcome ArmInsert (resolveRows at r)
resolveArm at (UpdateArm cs o n) = mapOutcome (\(o', n') => ArmUpdate (MkUpdateView cs o' n')) (both (resolveRows at o) (resolveRows at n))
resolveArm at (DeleteArm r) = mapOutcome ArmDelete (resolveRows at r)

noGrants : RelationPolicy
noGrants = MkRelationPolicy NoRead NoInsert NoUpdate NoDelete

twice : Outcome a
twice = Internal (MkIce "two policies of one (principal, relation, operation)")

||| Adds one arm. Two arms of one operation are the checker's bug (Check.Access refuses them as DeclaredTwice), an
||| ICE: never silently overwritten.
withArm : Arm -> RelationPolicy -> Outcome RelationPolicy
withArm (ArmRead cs r) rp = case rp.readGrantOf of
  NoRead => Done ({ readGrantOf := ReadGranted cs r } rp)
  ReadGranted _ _ => twice
withArm (ArmInsert r) rp = case rp.insertGrantOf of
  NoInsert => Done ({ insertGrantOf := InsertGranted r } rp)
  InsertGranted _ => twice
withArm (ArmUpdate u) rp = case rp.updateGrantOf of
  NoUpdate => Done ({ updateGrantOf := UpdateGranted u } rp)
  UpdateGranted _ => twice
withArm (ArmDelete r) rp = case rp.deleteGrantOf of
  NoDelete => Done ({ deleteGrantOf := DeleteGranted r } rp)
  DeleteGranted _ => twice

isReadArm : PolicyArm -> Bool
isReadArm (ReadArm _ _) = True
isReadArm _ = False

||| One built policy resolved, refused if it is a Read policy on a derived relation (its rows are not determined by
||| the principal's base views in this cut).
resolvePolicy : TotalMap QualName () -> BuiltPolicy -> Outcome (DeclPath, QualName, Arm)
resolvePolicy derived bp =
  if andB (isReadArm bp.arm) (memberMap bp.policyRelation derived)
    then notYet bp.policyAt "a Read policy on a derived relation"
    else mapOutcome (\a => (bp.principal, bp.policyRelation, a)) (resolveArm bp.policyAt bp.arm)

file : TotalMap DeclPath PrincipalViews -> (DeclPath, QualName, Arm) -> Outcome (TotalMap DeclPath PrincipalViews)
file m (p, rel, arm) = case lookupMap p m of
  Missing => Internal (MkIce "a policy's principal is not declared")
  Found pv =>
    let rp = case lookupMap rel pv.relations of
               Found x => x
               Missing => noGrants in
    mapOutcome (\rp' => insertMap p ({ relations $= insertMap rel rp' } pv) m) (withArm arm rp)

fileAll : TotalMap DeclPath PrincipalViews -> List (DeclPath, QualName, Arm) -> Outcome (TotalMap DeclPath PrincipalViews)
fileAll m [] = Done m
fileAll m (x :: xs) = andThen (file m x) (\m' => fileAll m' xs)

||| Every declared principal's views, from the logical set itself (its policies and its derived relations, never a
||| caller's lists), every policy refusal gathered. One pass over the policies, each filed under its principal:
||| O(P log R + R log R) for P policies over R principals and relations.
export
buildViews : CheckedPolicies -> LogicalSet -> Outcome PolicyViews
buildViews cp ls =
  let derived = mapFromList (map (\r => (relName r, ())) (derivedRelations ls))
      empty = mapFromList (map (\p => (p, MkPrincipalViews p emptyMap)) (policyRoles cp)) in
  andThen (gatherAll (resolvePolicy derived) (builtPolicies ls)) $ \arms =>
  mapOutcome MkPolicyViews (fileAll empty arms)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A policy's rows resolved into a view: `all`; a predicate whose body reads no relation and whose selection is one or
||| more claim equalities over the checked row (row 0 of its context) and nothing else; or a scope rule's bindings.
resolveRows : {h : (Heading r)} -> JsonPath -> PolicyRows {r} h -> Outcome (ViewRows r)
resolveRows _ AllRows = Done EveryRow
resolveRows _ (RowsScoped (MkNonEmpty b bs)) = Done (ClaimBound (MkNonEmpty (scoped b) (map scoped bs)))
  where
    scoped : ScopeBinding r -> ClaimBinding r
    scoped x = MkClaimBinding x.attribute x.ty x.claim [] x.via
resolveRows {h = row} at (RowsWhere (MkRowPred _ body)) = case body of
  Join _ AtomsNil sel _ _ _ => case conjuncts sel of
    [] => notYet at PolicyOutsideClaimEqualities
    (c :: cs) => mapOutcome (\(b, bs) => ClaimBound (MkNonEmpty b bs)) (both (binding c) (gatherAll binding cs))
  _ => notYet at PolicyOutsideClaimEqualities
  where
    binding : Expr {r} [row] TyBool -> Outcome (ClaimBinding r)
    binding e = case claimEqOf e of
      NotClaimEq => notYet at PolicyOutsideClaimEqualities
      StatesClaimEq q => if q.eqRow /= 0 then notYet at PolicyOutsideClaimEqualities else
        case attributeAt (attributes row) q.eqCol of
          Found a => Done (MkClaimBinding (attributeName a) q.eqTy q.eqClaim q.eqFolds ViaClaim)
          Missing => Internal (MkIce InAccessViews (PastItsEnd MColumn (SubjectNode at)))

twice : Outcome a
twice = Internal (MkIce InAccessViews (TwoWhereOne TwicePolicy WholeInstallation))

-- A resolved policy: a base relation's rows to file at once, or a read of a derived relation, filed only once the base
-- grants imply it.
data Resolved : (0 r : Roster) -> Type where
  BaseArm : (DeclPath, QualName, RelationPolicy r) -> Resolved r
  DerivedRead : DeclPath -> QualName -> JsonPath -> Resolved r

||| One built policy resolved. A policy on a derived relation reads every row of it (a claim-bound one is not in this
||| cut: its rows are the body's, which no claim of the derived relation's names); it waits for the base grants.
resolvePolicy : TotalMap QualName () -> BuiltPolicy r -> Outcome (Resolved r)
resolvePolicy derived bp =
  if memberMap bp.policyRelation derived
    then andThen (resolveRows bp.policyAt bp.rows) (\rows => case rows of
      EveryRow => Done (DerivedRead bp.principal bp.policyRelation bp.policyAt)
      ClaimBound _ => notYet bp.policyAt ClaimBoundReadPolicyOnDerived)
    else mapOutcome (\rows => BaseArm (bp.principal, bp.policyRelation, BaseRows rows)) (resolveRows bp.policyAt bp.rows)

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
buildViews : (ls : LogicalSet) -> (implied : DeclPath -> (QualName -> ReadGrant (SetRoster ls)) -> QualName -> JsonPath -> Outcome ())
          -> Outcome (PolicyViews (SetRoster ls))
buildViews ls implied =
  let derived = mapFromList (map (\r => (relationName r, ())) (derivedRelations ls))
      imports = mapFromList (concatMap (\r => case definition (schemaOf ls) r of
                  ImportedFrom _ => [(declName (envOf (schemaOf ls)) r, ())]
                  _ => []) (declarations (envOf (schemaOf ls)) KRelation))
      empty = mapFromList (map (\d => (declPath (envOf (schemaOf ls)) d, MkPrincipalViews (declPath (envOf (schemaOf ls)) d) emptyMap imports))
                               (declarations (envOf (schemaOf ls)) KPrincipal)) in
  andThen (gatherAll (resolvePolicy derived) (builtPolicies ls)) $ \rs =>
  andThen (fileAll empty (concatMap base rs)) $ \baseViews =>
  andThen (throughBodies (concatMap derivedRead rs) baseViews ordered) $ \read =>
  andThen (gatherAll (released read) releases) $ \rels =>
  mapOutcome MkPolicyViews (fileAll read rels)
  where
    base : Resolved (SetRoster ls) -> List (DeclPath, QualName, RelationPolicy (SetRoster ls))
    base (BaseArm a) = [a]
    base (DerivedRead _ _ _) = []
    derivedRead : Resolved (SetRoster ls) -> List (DeclPath, QualName, JsonPath)
    derivedRead (BaseArm _) = []
    derivedRead (DerivedRead p q at) = [(p, q, at)]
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
      Found pv => case lookupMap r pv.relations of
        Found rp => policyRead rp
        Missing => NoRead
      Missing => NoRead
    releasedBy : DeclPath -> QualName -> Bool
    releasedBy p q = any (\(p', _, q', _) => p' == p && q' == q) releases
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
    -- A stored relation's rows for a principal: every row, where its grant of each relation the definition reads (readsOf
    -- reads a derived one through its own definition) is every row; any other (an import's barrier view included: a
    -- derived relation's read of an import is refused at compile first, Check.Program's ReadOfImported) is the derived-read proof's bug (`implied` admits a body only within the principal's grants,
    -- and a body states no claim), so the table is never read whole beyond a view.
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      Found pv => grantIn pv r
      Missing => NoRead
    releasedBy : DeclPath -> QualName -> Bool
    releasedBy p q = any (\(p', _, q', _) => p' == p && q' == q) releases
    -- A stored relation's rows for a principal: every row, where its grant of each relation the definition reads (readsOf
    -- reads a derived one through its own definition) is every row; any other (an import's barrier view included: a
    -- derived relation over an import is never stored, Analysis.Storage.Decide's ReadsImport) is the derived-read
    -- proof's bug (`implied` admits a body only within the principal's grants, and a body states no claim), so the
    -- table is never read whole beyond a view.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    storedRowsOf : TotalMap DeclPath (PrincipalViews (SetRoster ls)) -> DeclPath -> RelationIR (schemaOf ls) -> JsonPath
                -> Outcome (ViewRows (SetRoster ls))
    storedRowsOf vs p r at = case relDefinition r of
      Intensional body =>
        if all (\(b, _) => case grantsOf vs p b of { ReadGranted EveryRow => True; _ => False }) (readsOf (definitionsOf ls) body)
          then Done EveryRow
          else Internal (MkIce InAccessViews (Disagreed StoredBeyondGrants (SubjectNode at)))
      Extensional _ _ => Internal (MkIce InAccessViews (Missed (LookupDecl (MkDeclPath DeclRelation (relationName r)))))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    -- One derived relation's reads, for every principal, under the grants filed so far (its body's derived reads are
    -- filed first, by `ordered`): a declared read is filed where its body reads within the principal's grants and
    -- refused otherwise; an undeclared one is the same read, proved the same way, so it is filed (through the body,
    -- granting nothing the base grants do not) wherever that proof holds, and is no grant where it does not: a program
    -- reading it is then refused GZ0702. A released relation is read by its release alone.
    throughOne : List (DeclPath, QualName, JsonPath) -> TotalMap DeclPath (PrincipalViews (SetRoster ls))
              -> RelationIR (schemaOf ls) -> Outcome (List (DeclPath, QualName, RelationPolicy (SetRoster ls)))
    throughOne declared vs r =
      let q = relationName r
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
          at = declAt (envOf (schemaOf ls)) r.relDecl in
      mapOutcome concat (gatherAll (\p => case findFirst (\(p', q', _) => p' == p && q' == q) declared of
        Found (_, _, dat) => mapOutcome (const [(p, q, ThroughBody)]) (implied p (grantsOf vs p) q dat)
        Missing => if releasedBy p q then Done [] else case implied p (grantsOf vs p) q at of
          Done () => Done [(p, q, ThroughBody)]
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
          at = declAt (envOf (schemaOf ls)) r.relDecl
          stored = isStored (storagePlanOf ls) q in
      mapOutcome concat (gatherAll (\p => case findFirst (\(p', q', _) => p' == p && q' == q) declared of
        Found (_, _, dat) => andThen (implied p (grantsOf vs p) q dat) (\_ =>
          if stored then mapOutcome (\rows => [(p, q, StoredRows rows)]) (storedRowsOf vs p r dat)
                    else Done [(p, q, ThroughBody)])
        Missing => if releasedBy p q then Done [] else case implied p (grantsOf vs p) q at of
          Done () => if stored then mapOutcome (\rows => [(p, q, StoredRows rows)]) (storedRowsOf vs p r at)
                     else Done [(p, q, ThroughBody)]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
          Refused _ => Done []
          Internal ice => Internal ice) (map fst (mapToList vs)))
    throughBodies : List (DeclPath, QualName, JsonPath) -> TotalMap DeclPath (PrincipalViews (SetRoster ls))
                 -> List (RelationIR (schemaOf ls)) -> Outcome (TotalMap DeclPath (PrincipalViews (SetRoster ls)))
    throughBodies _ vs [] = Done vs
    throughBodies declared vs (r :: rest) =
      andThen (throughOne declared vs r) $ \filed =>
      andThen (fileAll vs filed) $ \vs' => throughBodies declared vs' rest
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
