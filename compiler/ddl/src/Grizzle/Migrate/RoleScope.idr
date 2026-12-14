||| Roles are cluster-wide. Check the complete physical catalog at each end and resolve
||| every modeled role reference against the prefix that will have executed when it runs.
module Grizzle.Migrate.RoleScope

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Grizzle.Ddl.Role
import Grizzle.Ddl.Function
import Grizzle.Ddl.Key
import Grizzle.Ddl.Object
import Grizzle.Ddl.Codec
import Grizzle.Ddl.Alter
import Grizzle.Ddl.Graph
import Grizzle.Migrate.Gate

%default total

public export
data RoleFault
  = MissingRole ObjKey
  | DuplicateRole ObjKey
  | RetainedRoleDrop ObjKey
  | UnexpectedRole ObjKey
  | DifferentRole ObjKey
  | InvalidRoleKey ObjKey
  | RoleStillUsed ObjKey
  | RoleEdgesDiffer

-- Canonical CREATE statements are already the physical definition in the stored graph.
Roles : Type
Roles = TotalMap ObjKey (List String)

declare : Roles -> StoredObject -> Either RoleFault Roles
declare rs obj = case (obj.kind, obj.key.objClass, obj.key.parts) of
  (KRole, KeyRole, [_]) =>
    if memberMap obj.key rs then Left (DuplicateRole obj.key)
    else Right (insertMap obj.key (neToList obj.statements) rs)
  (KRole, _, _) => Left (InvalidRoleKey obj.key)
  (_, KeyRole, _) => Left (InvalidRoleKey obj.key)
  _ => Right rs

-- Store both directions. Removing an object discharges only its own uses. Removing
-- a role requires an empty inverse image even if no later statement mentions it.
record Scope where
  constructor Scoped
  names : Roles
  outgoing : TotalMap ObjKey (List ObjKey)
  incoming : TotalMap ObjKey (TotalMap ObjKey ())

roleDeps : List ObjKey -> List ObjKey
roleDeps ks = sort (nub (filter isRole ks))
  where
    isRole : ObjKey -> Bool
    isRole k = case k.objClass of
      KeyRole => True
      _ => False

forget : ObjKey -> Scope -> Scope
forget owner sc = case lookupMap owner sc.outgoing of
  Missing => sc
  Found ks => { outgoing := deleteMap owner sc.outgoing,
                incoming := foldl removeUse sc.incoming ks } sc
  where
    removeUse : TotalMap ObjKey (TotalMap ObjKey ()) -> ObjKey -> TotalMap ObjKey (TotalMap ObjKey ())
    removeUse refs k = case lookupMap k refs of
      Missing => refs
      Found users =>
        let rest = deleteMap owner users in
        if mapSize rest == 0 then deleteMap k refs else insertMap k rest refs

attach : Scope -> ObjKey -> List ObjKey -> Either RoleFault Scope
attach sc owner deps = case roleDeps deps of
  [] => Right sc
  ks => do
    if memberMap owner sc.outgoing then Left RoleEdgesDiffer else Right ()
    refs <- foldlM add sc.incoming ks
    Right ({ outgoing := insertMap owner ks sc.outgoing, incoming := refs } sc)
  where
    add : TotalMap ObjKey (TotalMap ObjKey ()) -> ObjKey -> Either RoleFault (TotalMap ObjKey (TotalMap ObjKey ()))
    add refs k = if memberMap k sc.names
                    then Right (insertWithMap (\_, old => insertMap owner () old) k (insertMap owner () emptyMap) refs)
                    else Left (MissingRole k)

replaceUses : Scope -> DbObject lockEv -> Either RoleFault Scope
replaceUses sc o = attach (forget (objKey o) sc) (objKey o) (objDeps o)

catalog : List StoredObject -> Either RoleFault Scope
catalog objs = do
  rs <- foldlM declare emptyMap objs
  foldlM (\sc, obj => attach sc obj.key obj.deps) (Scoped rs emptyMap emptyMap) objs

-- A retained role cannot be dropped and recreated with the same spelling. That would
-- silently change the identity on which existing sessions and memberships depend.
stepRoles : Roles -> Scope -> DdlChange lockEv -> Either RoleFault Scope
stepRoles _ sc (Create obj _) = case obj of
  DbRole _ => do
    rs <- declare sc.names (storedOf obj)
    Right ({names := rs} sc)
  _ => attach sc (objKey obj) (objDeps obj)
stepRoles destination sc (DropStored obj) = case obj.kind of
  KRole => if memberMap obj.key destination then Left (RetainedRoleDrop obj.key)
           else if memberMap obj.key sc.incoming then Left (RoleStillUsed obj.key)
           else if memberMap obj.key sc.names then Right ({names := deleteMap obj.key sc.names} sc)
           else Left (MissingRole obj.key)
  _ => case (roleDeps obj.deps, lookupMap obj.key sc.outgoing) of
    ([], Missing) => Right sc
    (ks, Found current) => if ks == current then Right (forget obj.key sc) else Left RoleEdgesDiffer
    _ => Left RoleEdgesDiffer
stepRoles {lockEv} _ sc (ReplaceFunction f) = replaceUses {lockEv} sc (DbFunction f)
stepRoles _ sc (RevokeExecute _ r) =
  if memberMap (roleKey r) sc.names then Right sc else Left (MissingRole (roleKey r))
stepRoles {lockEv} _ sc (AlterPolicy p) = replaceUses {lockEv} sc (DbRlsPolicy p)
stepRoles _ rs (AddNotValid _) = Right rs
stepRoles _ rs (ValidateConstraint _) = Right rs
stepRoles _ rs (DropConstraint _ _) = Right rs
stepRoles _ rs (CreateKeyIndex _ _ _ _) = Right rs
stepRoles _ rs (AddKeyUsingIndex _ _ _ _) = Right rs
stepRoles _ rs (CreateIndexConcurrently _) = Right rs
stepRoles _ rs (CreateIndexPlain _) = Right rs
stepRoles _ rs (AddForeignKeyValid _) = Right rs
stepRoles _ rs (AddColumn _ _ _ _ _) = Right rs
stepRoles _ rs (DropDefault _ _) = Right rs
stepRoles _ rs (DropColumn _ _) = Right rs
stepRoles _ rs (RenameTable _ _) = Right rs
stepRoles _ rs (RenameColumn _ _ _) = Right rs
stepRoles _ rs (MoveToSchema _ _) = Right rs
stepRoles _ rs (ReplaceView _) = Right rs
stepRoles _ rs (PublicationTables _ _) = Right rs
stepRoles _ rs (AlterDomainAddNotValid _ _) = Right rs
stepRoles _ rs (AlterDomainValidate _ _) = Right rs
stepRoles _ rs (AlterDomainDropCheck _ _) = Right rs

-- Consume every expected definition exactly once. Anything left over was never retired.
matchRole : Roles -> (ObjKey, List String) -> Either RoleFault Roles
matchRole rs (k, def) = case lookupMap k rs of
  Missing => Left (MissingRole k)
  Found actual => if actual == def then Right (deleteMap k rs) else Left (DifferentRole k)

resolve : List StoredObject -> List StoredObject -> List (Transaction lockEv) -> Either RoleFault ()
resolve previous destination txs = do
  start <- catalog previous
  end <- catalog destination
  final <- foldlM (\rs, tx => foldlM (stepRoles end.names) rs (changesOf tx)) start txs
  extra <- foldlM matchRole final.names (mapToList end.names)
  case mapKeys extra of
    [] => if mapToList final.outgoing == mapToList end.outgoing then Right () else Left RoleEdgesDiffer
    k :: _ => Left (UnexpectedRole k)

export
data RolesSafe : List StoredObject -> List StoredObject -> List (Transaction lockEv) -> Type where
  Resolved : (0 checked : resolve previous destination txs = Right ()) -> RolesSafe previous destination txs

public export
data RoleDecision : List StoredObject -> List StoredObject -> List (Transaction lockEv) -> Type where
  RolesPass : (0 ev : RolesSafe previous destination txs) -> RoleDecision previous destination txs
  RolesFail : RoleFault -> RoleDecision previous destination txs

export
decideRoles : (previous, destination : List StoredObject) -> (txs : List (Transaction lockEv)) ->
              RoleDecision previous destination txs
decideRoles previous destination txs with (resolve previous destination txs) proof p
  _ | Right () = RolesPass (Resolved p)
  _ | Left err = RolesFail err
