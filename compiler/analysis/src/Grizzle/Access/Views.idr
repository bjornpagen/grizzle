||| A principal's policies as authorization views (architecture 2.12; Rizvi et al., SIGMOD 2004). For each principal
||| and relation, one view per operation: Read `π_cols σ_rows R`, Insert the new image's rows, Update its columns with
||| the old image's rows (USING) and the new image's (WITH CHECK), Delete the old image's. No policy is no access: each
||| operation is `Granted` or `NoAccess`.
|||
||| This first slice (E2E-SLICE.md) builds views of unrestricted policies only (`AllRows`): a restricted policy and a
||| Read policy on a derived relation are refused `NotImplemented` at the policy's node, so no view states rows this
||| slice cannot reason about.
module Grizzle.Access.Views

import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Logical.Write
import Grizzle.Logical.Build
import Grizzle.Check.Access

%default total

||| One operation's grant, one of two states (no policy is no access).
public export
data Grant : Type -> Type where
  Granted : a -> Grant a
  NoAccess : Grant a

||| A Read policy, `π_cols σ_rows R`.
public export
record ReadView where
  constructor MkReadView
  cols : List String
  rows : PolicyRows

||| An Update policy: the columns it may change, the old image's rows (USING) and the new image's (WITH CHECK), both
||| stated (PostgreSQL's implicit WITH CHECK is never relied on).
public export
record UpdateView where
  constructor MkUpdateView
  cols : List String
  oldRows : PolicyRows
  newRows : PolicyRows

||| Every operation's grant on one relation for one principal.
public export
record RelationPolicy where
  constructor MkRelationPolicy
  relation : QualName
  read : Grant ReadView
  insert : Grant PolicyRows
  update : Grant UpdateView
  delete : Grant PolicyRows

twice : Outcome a
twice = Internal (MkIce "two policies of one (principal, relation, operation)")

noPolicy : QualName -> RelationPolicy
noPolicy rel = MkRelationPolicy rel NoAccess NoAccess NoAccess NoAccess

||| Adds one arm; `PolicyWellFormed` holds at most one policy per (principal, relation, operation).
||| Adds one arm. Two arms of one operation are the checker's bug (`PolicyWellFormed` holds at most one), an ICE: never
||| silently overwritten.
withArm : PolicyArm -> RelationPolicy -> Outcome RelationPolicy
withArm (ReadArm cs p) rp = case rp.read of
  NoAccess => Done ({ read := Granted (MkReadView cs p) } rp)
  Granted _ => twice
withArm (InsertArm p) rp = case rp.insert of
  NoAccess => Done ({ insert := Granted p } rp)
  Granted _ => twice
withArm (UpdateArm cs o n) rp = case rp.update of
  NoAccess => Done ({ update := Granted (MkUpdateView cs o n) } rp)
  Granted _ => twice
withArm (DeleteArm p) rp = case rp.delete of
  NoAccess => Done ({ delete := Granted p } rp)
  Granted _ => twice

||| What makes a declared release of a derived relation safe against probing: the principal writes none of its
||| inputs, or the schema declares the release interactive.
public export
data WriteProbeGuard : Type where
  InputsUnwritable : WriteProbeGuard
  InteractiveRelease : WriteProbeGuard

||| A derived relation's Read policy determined by the principal's base views. Constructed here alone.
export
data DerivedDetermined : (role : DeclPath) -> (relation : QualName) -> Type where
  MkDerivedDetermined : DerivedDetermined role relation

||| A declared release of a derived relation checked against probing (its guard holds). Constructed here alone; this
||| slice constructs none (a Read policy on a derived relation is refused).
export
data ReleaseGuarded : (role : DeclPath) -> (relation : QualName) -> Type where
  MkReleaseGuarded : ReleaseGuarded role relation

||| A derived relation's access for one principal.
public export
data DerivedAccess : (role : DeclPath) -> (relation : QualName) -> Type where
  NoDerivedRead : DerivedAccess role relation
  DerivedWithinView : (0 ok : DerivedDetermined role relation) -> DerivedAccess role relation
  DerivedRelease : (0 ok : ReleaseGuarded role relation) -> WriteProbeGuard -> DerivedAccess role relation

public export
record DerivedEntry (role : DeclPath) where
  constructor MkDerivedEntry
  relation : QualName
  access : DerivedAccess role relation

||| One principal's views: its policies by relation, every derived relation's access, the relations its policies read
||| beside the relation they govern (ACL relations), and the relations it reads through `policy_reader` lookups.
public export
record RoleViews where
  constructor MkRoleViews
  role : DeclPath
  relations : TotalMap QualName RelationPolicy
  derived : TotalMap QualName (DerivedEntry role)
  aclRelations : List QualName
  hiddenReads : List QualName

||| Every principal's views, built only by `buildViews`.
export
record PolicyViews where
  constructor MkPolicyViews
  roles : TotalMap DeclPath RoleViews
  catalogAcl : List QualName

export
allRoleViews : PolicyViews -> List RoleViews
allRoleViews v = map snd (Collections.mapToList v.roles)

export
viewsOf : PolicyViews -> DeclPath -> Lookup RoleViews
viewsOf v role = Collections.lookupMap role v.roles

||| Every ACL relation of the catalogue (a write to one is a privilege write).
export
catalogAclRelations : PolicyViews -> List QualName
catalogAclRelations v = v.catalogAcl

export
policyOf : RoleViews -> QualName -> RelationPolicy
policyOf rv rel = lookupOr (noPolicy rel) (Collections.lookupMap rel rv.relations)

-- ---------------------------------------------------------------------------------------------------------------
-- Building (first slice: unrestricted policies)

notYet : JsonPath -> String -> Outcome a
notYet at what = Refused (MkNonEmpty (MkRefusal (InDescription at) (NotImplemented what)) [])

rowsAll : PolicyRows -> Bool
rowsAll AllRows = True
rowsAll (RowsWhere _) = False

armAll : PolicyArm -> Bool
armAll (ReadArm _ r) = rowsAll r
armAll (InsertArm r) = rowsAll r
armAll (UpdateArm _ o n) = andB (rowsAll o) (rowsAll n)
armAll (DeleteArm r) = rowsAll r

isRead : PolicyArm -> Bool
isRead (ReadArm _ _) = True
isRead _ = False

||| One built policy admitted by this slice: unrestricted, and no Read policy on a derived relation.
admit : List QualName -> BuiltPolicy -> Outcome BuiltPolicy
admit derivedRels bp =
  if not (armAll bp.arm) then notYet bp.policyAt "a restricted policy (a where clause)"
  else if andB (isRead bp.arm) (memberOf bp.policyRelation derivedRels)
         then notYet bp.policyAt "a Read policy on a derived relation"
         else Done bp

roleViewsOf : CheckedPolicies -> List BuiltPolicy -> DeclPath -> Outcome RoleViews
roleViewsOf cp built role =
  mapOutcome (\m => MkRoleViews role m Collections.emptyMap [] (hiddenReadsOf cp role)) (go Collections.emptyMap built)
  where
    go : TotalMap QualName RelationPolicy -> List BuiltPolicy -> Outcome (TotalMap QualName RelationPolicy)
    go m [] = Done m
    go m (bp :: bps) =
      if bp.principal == role
        then andThen (withArm bp.arm (lookupOr (noPolicy bp.policyRelation) (Collections.lookupMap bp.policyRelation m)))
               (\rp => go (Collections.insertMap bp.policyRelation rp m) bps)
        else go m bps

||| Every principal's views, from the logical set itself (its policies and its derived relations, never a caller's
||| lists). In this slice no policy reads a relation beside the one it governs (each is `AllRows`), so no principal has
||| ACL relations, and no principal holds a Read policy on a derived relation.
export
buildViews : CheckedPolicies -> LogicalSet -> Outcome PolicyViews
buildViews cp ls =
  let built = builtPolicies ls
      derivedRels = map relName (derivedRelations ls) in
  andThen (gatherAll (admit derivedRels) built) $ \ok =>
  mapOutcome (\rvs => MkPolicyViews (Collections.mapFromList (map (\rv => (rv.role, rv)) rvs)) [])
             (gatherAll (roleViewsOf cp ok) (policyRoles cp))
