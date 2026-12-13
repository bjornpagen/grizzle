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

noPolicy : QualName -> RelationPolicy
noPolicy rel = MkRelationPolicy rel NoAccess NoAccess NoAccess NoAccess

||| Adds one arm; `PolicyWellFormed` holds at most one policy per (principal, relation, operation).
withArm : PolicyArm -> RelationPolicy -> RelationPolicy
withArm (ReadArm cs p) rp = { read := Granted (MkReadView cs p) } rp
withArm (InsertArm p) rp = { insert := Granted p } rp
withArm (UpdateArm cs o n) rp = { update := Granted (MkUpdateView cs o n) } rp
withArm (DeleteArm p) rp = { delete := Granted p } rp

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

||| A derived relation's access for one principal.
public export
data DerivedAccess : (role : DeclPath) -> (relation : QualName) -> Type where
  NoDerivedRead : DerivedAccess role relation
  DerivedWithinView : (0 ok : DerivedDetermined role relation) -> DerivedAccess role relation
  DerivedRelease : WriteProbeGuard -> DerivedAccess role relation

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

roleViewsOf : CheckedPolicies -> List BuiltPolicy -> DeclPath -> RoleViews
roleViewsOf cp built role = MkRoleViews role (go Collections.emptyMap built) Collections.emptyMap [] (hiddenReadsOf cp role)
  where
    go : TotalMap QualName RelationPolicy -> List BuiltPolicy -> TotalMap QualName RelationPolicy
    go m [] = m
    go m (bp :: bps) =
      if bp.principal == role
        then go (Collections.insertMap bp.policyRelation
                  (withArm bp.arm (lookupOr (noPolicy bp.policyRelation) (Collections.lookupMap bp.policyRelation m))) m) bps
        else go m bps

||| Every principal's views. In this slice no policy reads a relation beside the one it governs (each is `AllRows`),
||| so no principal has ACL relations, and no principal holds a Read policy on a derived relation.
export
buildViews : CheckedPolicies -> List BuiltPolicy -> (derivedRels : List QualName) -> Outcome PolicyViews
buildViews cp built derivedRels =
  mapOutcome (\ok => MkPolicyViews (Collections.mapFromList (map (\r => (r, roleViewsOf cp ok r)) (policyRoles cp))) [])
             (gatherAll (admit derivedRels) built)
