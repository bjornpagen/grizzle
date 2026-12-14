||| A principal's policies as typed authorization views (architecture 2.12; Rizvi et al., SIGMOD 2004). For each
||| principal and relation, one grant per operation: Read `π_cols σ_rows R`, Insert the new image's rows, Update its
||| columns with the old image's rows and the new image's, Delete the old image's. A relation with no grant of an
||| operation is no access to it (`NoRead`, `NoInsert`, ...), one encoding: the map holds only relations a principal
||| has some grant on.
|||
||| The rows of a view are resolved here, once, from the policy's predicate into `(ViewRows r)`, so every consumer (the
||| program proofs, Ddl.Access's printed policies) reads one value and none walks a predicate again. The subset this
||| cut decides is deliberately small: every row (`all`), or a conjunction of `attribute = claims.field` equalities
||| (`ClaimBound`) at a type whose equality pg_proc marks leakproof (AxLeakproofCatalog), the tenant and owner keys
||| real schemas state. Any other predicate (another relation, a disjunction, an order comparison, a function) and a
||| Read policy on a derived relation are refused NotImplemented at the policy's node: no view states rows this cut
||| cannot reason about.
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
import Grizzle.Logical.Build
import Grizzle.Check.Access
import Grizzle.Check.Catalogue
import Grizzle.Schema.Env
import Grizzle.Logical.Definitions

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

isLeakproof : (ScalarFn r) -> Bool
isLeakproof f = case fnLeakproof f of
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
-- Views

||| One conjunct of a claim-bound view: the row's attribute (by name) equals the caller's claim, compared at `ty`.
public export
record ClaimBinding (0 r : Roster) where
  constructor MkClaimBinding
  attribute : AttrName
  ty : (ScalarTy r)
  claim : (ClaimSpec r)
  ||| The folds applied to the claim, outermost first (none: the claim itself).
  folds : List ClaimFold

||| The rows a view holds: every row, or those whose bound attributes equal the caller's claims.
public export
data ViewRows : (0 r : Roster) -> Type where
  EveryRow : (ViewRows r)
  ClaimBound : NonEmpty (ClaimBinding r) -> (ViewRows r)

public export
data ReadGrant : (0 r : Roster) -> Type where
  NoRead : (ReadGrant r)
  ReadGranted : (cols : List String) -> (ViewRows r) -> (ReadGrant r)
  ||| A derived relation's every row, its `cols` read through its body: admitted only where the principal's base grants
  ||| already read everything the body reads (buildViews' `implied`), so it grants nothing of its own. Its SQL reads the
  ||| body's base relations under their grants; it is no table's, so Ddl.Access prints no object for it.
  ReadThroughBody : (cols : List String) -> (ReadGrant r)
  ||| A derived relation's every row and every attribute, released to the principal (its declaration's `releases`), read
  ||| only through the reader owner's entry, which runs its body as the owner. It grants nothing of the base relations the
  ||| body reads, and no object of Ddl.Access's: what it declassifies is the derived relation's rows.
  ReadReleased : ReleaseKind -> (ReadGrant r)
  ||| An imported relation's every row, its `cols` read through the principal's barrier view: granted by its publisher's
  ||| offer, which the bundle check holds the principal to (Check.Published), so no policy of this installation grants
  ||| it and Ddl.Access prints no object for it.
  ReadThroughImport : (cols : List String) -> (ReadGrant r)

public export
data InsertGrant : (0 r : Roster) -> Type where
  NoInsert : (InsertGrant r)
  InsertGranted : (ViewRows r) -> (InsertGrant r)

||| An Update policy: the columns it may change, the old image's rows (USING) and the new image's (WITH CHECK), both
||| stated (PostgreSQL's implicit WITH CHECK is never relied on).
public export
record UpdateView (0 r : Roster) where
  constructor MkUpdateView
  cols : List String
  oldRows : (ViewRows r)
  newRows : (ViewRows r)

public export
data UpdateGrant : (0 r : Roster) -> Type where
  NoUpdate : (UpdateGrant r)
  UpdateGranted : (UpdateView r) -> (UpdateGrant r)

public export
data DeleteGrant : (0 r : Roster) -> Type where
  NoDelete : (DeleteGrant r)
  DeleteGranted : (ViewRows r) -> (DeleteGrant r)

||| Every operation's grant on one relation for one principal. Built here alone.
export
record RelationPolicy (0 r : Roster) where
  constructor MkRelationPolicy
  readGrantOf : (ReadGrant r)
  insertGrantOf : (InsertGrant r)
  updateGrantOf : (UpdateGrant r)
  deleteGrantOf : (DeleteGrant r)

||| A relation policy's grants, read (the installation's authority DDL prints them: Ddl.Access).
export
policyRead : (RelationPolicy r) -> (ReadGrant r)
policyRead = (.readGrantOf)

export
policyInsert : (RelationPolicy r) -> (InsertGrant r)
policyInsert = (.insertGrantOf)

export
policyUpdate : (RelationPolicy r) -> (UpdateGrant r)
policyUpdate = (.updateGrantOf)

export
policyDelete : (RelationPolicy r) -> (DeleteGrant r)
policyDelete = (.deleteGrantOf)

||| One principal's views: its grants by relation (only relations it has some grant on). Built here alone.
export
record PrincipalViews (0 r : Roster) where
  constructor MkPrincipalViews
  viewsPrincipal : DeclPath
  relations : TotalMap QualName (RelationPolicy r)
  ||| The installation's imported relations, each with its attributes: every principal reads them through its own barrier
  ||| view, never by a policy.
  imports : TotalMap QualName (List String)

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

export
readGrant : ViewsFor {r} views p -> QualName -> (ReadGrant r)
readGrant v@(MkViewsFor pv) rel = case policyAt v rel of
  Found rp => rp.readGrantOf
  Missing => case lookupMap rel pv.imports of
    Found cols => ReadThroughImport cols
    Missing => NoRead

export
insertGrant : ViewsFor {r} views p -> QualName -> (InsertGrant r)
insertGrant v rel = case policyAt v rel of
  Found rp => rp.insertGrantOf
  Missing => NoInsert

export
updateGrant : ViewsFor {r} views p -> QualName -> (UpdateGrant r)
updateGrant v rel = case policyAt v rel of
  Found rp => rp.updateGrantOf
  Missing => NoUpdate

export
deleteGrant : ViewsFor {r} views p -> QualName -> (DeleteGrant r)
deleteGrant v rel = case policyAt v rel of
  Found rp => rp.deleteGrantOf
  Missing => NoDelete

||| Every principal's released relations (each a ReadReleased grant): the reader surface's owner-run entries, each a
||| planned read of the derived relation's every row.
export
releasedReads : (PolicyViews r) -> List (DeclPath, QualName)
releasedReads v = concatMap (\(p, pv) => concatMap (released p) (mapToList pv.relations)) (mapToList v.principals)
  where
    released : DeclPath -> (QualName, (RelationPolicy r)) -> List (DeclPath, QualName)
    released p (q, rp) = case rp.readGrantOf of
      ReadReleased _ => [(p, q)]
      _ => []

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

||| Every declared principal with every relation it has a grant on (Ddl.Access prints its policies from these).
export
principalPolicies : (PolicyViews r) -> List (DeclPath, List (QualName, (RelationPolicy r)))
principalPolicies v = map (\(p, pv) => (p, mapToList pv.relations)) (mapToList v.principals)

-- ---------------------------------------------------------------------------------------------------------------
-- Building

notYet : JsonPath -> Unimplemented -> Outcome a
notYet at what = Refused (MkNonEmpty (MkRefusal (InDescription at) (NotImplemented what)) [])

-- The attribute at a heading position.
attributeAt : List (Attribute r) -> Nat -> Lookup (Attribute r)
attributeAt [] _ = Missing
attributeAt (a :: _) Z = Found a
attributeAt (_ :: as) (S n) = attributeAt as n

||| A policy's rows resolved into a view: `all`, or a predicate whose body reads no relation and whose selection is
||| one or more claim equalities over the checked row (row 0 of its context) and nothing else.
resolveRows : {h : (Heading r)} -> JsonPath -> PolicyRows {r} h -> Outcome (ViewRows r)
resolveRows _ AllRows = Done EveryRow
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
          Found a => Done (MkClaimBinding (attributeName a) q.eqTy q.eqClaim q.eqFolds)
          Missing => Internal (MkIce InAccessViews (PastItsEnd MColumn (SubjectNode at)))

||| One policy's arm resolved into the grant it adds.
data Arm : (0 r : Roster) -> Type where
  ArmRead : (ReadGrant r) -> (Arm r)
  ArmInsert : (ViewRows r) -> (Arm r)
  ArmUpdate : (UpdateView r) -> (Arm r)
  ArmDelete : (ViewRows r) -> (Arm r)

resolveArm : {h : (Heading r)} -> JsonPath -> PolicyArm {r} h -> Outcome (Arm r)
resolveArm at (ReadArm cs r) = mapOutcome (ArmRead . ReadGranted cs) (resolveRows at r)
resolveArm at (InsertArm r) = mapOutcome ArmInsert (resolveRows at r)
resolveArm at (UpdateArm cs o n) = mapOutcome (\(o', n') => ArmUpdate (MkUpdateView cs o' n')) (both (resolveRows at o) (resolveRows at n))
resolveArm at (DeleteArm r) = mapOutcome ArmDelete (resolveRows at r)

noGrants : (RelationPolicy r)
noGrants = MkRelationPolicy NoRead NoInsert NoUpdate NoDelete

twice : Outcome a
twice = Internal (MkIce InAccessViews (TwoWhereOne TwicePolicy WholeInstallation))

||| Adds one arm. Two arms of one operation are the checker's bug (Check.Access refuses them as DeclaredTwice), an
||| ICE: never silently overwritten.
withArm : (Arm r) -> (RelationPolicy r) -> Outcome (RelationPolicy r)
withArm (ArmRead g) rp = case rp.readGrantOf of
  NoRead => Done ({ readGrantOf := g } rp)
  _ => twice
withArm (ArmInsert r) rp = case rp.insertGrantOf of
  NoInsert => Done ({ insertGrantOf := InsertGranted r } rp)
  InsertGranted _ => twice
withArm (ArmUpdate u) rp = case rp.updateGrantOf of
  NoUpdate => Done ({ updateGrantOf := UpdateGranted u } rp)
  UpdateGranted _ => twice
withArm (ArmDelete r) rp = case rp.deleteGrantOf of
  NoDelete => Done ({ deleteGrantOf := DeleteGranted r } rp)
  DeleteGranted _ => twice

isReadArm : PolicyArm {r} h -> Bool
isReadArm (ReadArm _ _) = True
isReadArm _ = False

-- A resolved policy: a grant to file at once, or a Read of a derived relation, filed only once the base grants imply it.
data Resolved : (0 r : Roster) -> Type where
  BaseArm : (DeclPath, QualName, Arm r) -> Resolved r
  DerivedRead : DeclPath -> QualName -> JsonPath -> Arm r -> Resolved r

||| One built policy resolved. A Read policy on a derived relation reads every row of it (a claim-bound one is not in
||| this cut: its rows are the body's, which no claim of the derived relation's names); it waits for the base grants.
resolvePolicy : TotalMap QualName () -> BuiltPolicy r -> Outcome (Resolved r)
resolvePolicy derived bp =
  if andB (isReadArm bp.arm) (memberMap bp.policyRelation derived)
    then andThen (resolveArm bp.policyAt bp.arm) (\a => case a of
      ArmRead (ReadGranted cs EveryRow) => Done (DerivedRead bp.principal bp.policyRelation bp.policyAt (ArmRead (ReadThroughBody cs)))
      _ => notYet bp.policyAt ClaimBoundReadPolicyOnDerived)
    else mapOutcome (\a => BaseArm (bp.principal, bp.policyRelation, a)) (resolveArm bp.policyAt bp.arm)

file : TotalMap DeclPath (PrincipalViews r) -> (DeclPath, QualName, (Arm r)) -> Outcome (TotalMap DeclPath (PrincipalViews r))
file m (p, rel, arm) = case lookupMap p m of
  Missing => Internal (MkIce InAccessViews (Missed (LookupDecl p)))
  Found pv =>
    let rp = case lookupMap rel pv.relations of
               Found x => x
               Missing => noGrants in
    mapOutcome (\rp' => insertMap p ({ relations $= insertMap rel rp' } pv) m) (withArm arm rp)

fileAll : TotalMap DeclPath (PrincipalViews r) -> List (DeclPath, QualName, (Arm r)) -> Outcome (TotalMap DeclPath (PrincipalViews r))
fileAll m [] = Done m
fileAll m (x :: xs) = andThen (file m x) (\m' => fileAll m' xs)

||| Every declared principal's views, from the logical set itself (its policies and its derived relations, never a
||| caller's lists), every policy refusal gathered. One pass over the policies, each filed under its principal:
||| O(P log R + R log R) for P policies over R principals and relations.
export
buildViews : (ls : LogicalSet) -> (implied : DeclPath -> (QualName -> ReadGrant (SetRoster ls)) -> QualName -> JsonPath -> Outcome ())
          -> Outcome (PolicyViews (SetRoster ls))
buildViews ls implied =
  let derived = mapFromList (map (\r => (relationName r, ())) (derivedRelations ls))
      imports = mapFromList (concatMap (\r => case definition (schemaOf ls) r of
                  ImportedFrom _ => [(declName (envOf (schemaOf ls)) r,
                                      map (\c => userNameText (columnName (schemaOf ls) c)) (neToList (columns (schemaOf ls) r)))]
                  _ => []) (declarations (envOf (schemaOf ls)) KRelation))
      empty = mapFromList (map (\d => (declPath (envOf (schemaOf ls)) d, MkPrincipalViews (declPath (envOf (schemaOf ls)) d) emptyMap imports))
                               (declarations (envOf (schemaOf ls)) KPrincipal)) in
  andThen (gatherAll (resolvePolicy derived) (builtPolicies ls)) $ \rs =>
  andThen (fileAll empty (concatMap base rs)) $ \baseViews =>
  andThen (throughBodies (concatMap derivedRead rs) baseViews ordered) $ \read =>
  andThen (gatherAll (released read) releases) $ \rels =>
  mapOutcome MkPolicyViews (fileAll read rels)
  where
    base : Resolved (SetRoster ls) -> List (DeclPath, QualName, (Arm (SetRoster ls)))
    base (BaseArm a) = [a]
    base (DerivedRead _ _ _ _) = []
    derivedRead : Resolved (SetRoster ls) -> List (DeclPath, QualName, JsonPath, (Arm (SetRoster ls)))
    derivedRead (BaseArm _) = []
    derivedRead (DerivedRead p q at arm) = [(p, q, at, arm)]
    -- a derived relation's Read, filed where the principal's base grants read everything its body reads
    releases : List (DeclPath, JsonPath, QualName, ReleaseKind)
    releases = let s = schemaOf ls in
      concatMap (\d => map (\(r, k) => (declPath (envOf s) d, declAt (envOf s) d, declName (envOf s) r, k)) (principalReleases s d))
                (declarations (envOf s) KPrincipal)
    refuseRelease : DeclPath -> JsonPath -> QualName -> ReleaseFault -> Outcome a
    refuseRelease p at q f = Refused (MkNonEmpty (MkRefusal (InDescription at) (ReleaseRefused p q f)) [])
    -- the relations a principal writes (an insert, update or delete grant on it)
    writtenBy : TotalMap DeclPath (PrincipalViews (SetRoster ls)) -> DeclPath -> List QualName
    writtenBy vs p = case lookupMap p vs of
      Found pv => map fst (filter (\(_, rp) => writes rp) (mapToList pv.relations))
      Missing => []
      where
        writes : (RelationPolicy (SetRoster ls)) -> Bool
        writes rp = case (rp.insertGrantOf, rp.updateGrantOf, rp.deleteGrantOf) of
          (NoInsert, NoUpdate, NoDelete) => False
          _ => True
    -- a principal's release of a derived relation, filed as its every-row read: a base relation is never released; a
    -- relation the principal's policy already reads is read by that policy (a release beside it is refused); a guarded
    -- release holds only where the principal writes nothing the body reads (the WriteProbeGuard)
    released : TotalMap DeclPath (PrincipalViews (SetRoster ls)) -> (DeclPath, JsonPath, QualName, ReleaseKind) -> Outcome (DeclPath, QualName, (Arm (SetRoster ls)))
    released vs (p, at, q, k) = case findFirst (\r => relationName r == q) (derivedRelations ls) of
      Missing => refuseRelease p at q ReleaseOfBase
      Found r =>
        let filed = Done (p, q, ArmRead (ReadReleased k))
            guarded = case k of
              ReleaseInteractive => filed
              ReleaseGuarded => case relDefinition r of
                Intensional body =>
                  let reads = map fst (readsOf (definitionsOf ls) body) in
                  case findFirst (\w => elem w reads) (writtenBy vs p) of
                    Found w => refuseRelease p at q (GuardedReleaseWrites w)
                    Missing => filed
                Extensional _ _ => Internal (MkIce InAccessViews (Missed (LookupDecl (MkDeclPath DeclRelation q)))) in
        case lookupMap p vs of
          Found pv => case lookupMap q pv.relations of
            Found rp => case rp.readGrantOf of
              NoRead => guarded
              _ => refuseRelease p at q ReleaseBesidePolicy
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
      Found pv => case lookupMap r pv.relations of
        Found rp => rp.readGrantOf
        Missing => NoRead
      Missing => NoRead
    releasedBy : DeclPath -> QualName -> Bool
    releasedBy p q = any (\(p', _, q', _) => p' == p && q' == q) releases
    -- One derived relation's reads, for every principal, under the grants filed so far (its body's derived reads are
    -- filed first, by `ordered`): a declared Read is filed where its body reads within the principal's grants and
    -- refused otherwise; an undeclared one is the same read, proved the same way, so it is filed (every attribute,
    -- through the body, granting nothing the base grants do not) wherever that proof holds, and is no grant where it
    -- does not: a program reading it is then refused GZ0702. A released relation is read by its release alone.
    throughOne : List (DeclPath, QualName, JsonPath, Arm (SetRoster ls)) -> TotalMap DeclPath (PrincipalViews (SetRoster ls))
              -> RelationIR (schemaOf ls) -> Outcome (List (DeclPath, QualName, Arm (SetRoster ls)))
    throughOne declared vs r =
      let q = relationName r
          at = declAt (envOf (schemaOf ls)) r.relDecl
          every = map (attrNameText . attributeName) (attributes (relationHeading r)) in
      mapOutcome concat (gatherAll (\p => case findFirst (\(p', q', _, _) => p' == p && q' == q) declared of
        Found (_, _, dat, arm) => mapOutcome (const [(p, q, arm)]) (implied p (grantsOf vs p) q dat)
        Missing => if releasedBy p q then Done [] else case implied p (grantsOf vs p) q at of
          Done () => Done [(p, q, ArmRead (ReadThroughBody every))]
          Refused _ => Done []
          Internal ice => Internal ice) (map fst (mapToList vs)))
    throughBodies : List (DeclPath, QualName, JsonPath, Arm (SetRoster ls)) -> TotalMap DeclPath (PrincipalViews (SetRoster ls))
                 -> List (RelationIR (schemaOf ls)) -> Outcome (TotalMap DeclPath (PrincipalViews (SetRoster ls)))
    throughBodies _ vs [] = Done vs
    throughBodies declared vs (r :: rest) =
      andThen (throughOne declared vs r) $ \filed =>
      andThen (fileAll vs filed) $ \vs' => throughBodies declared vs' rest
