||| Roles are cluster-wide. Check the complete physical catalog at each end and resolve
||| every modeled role reference against the prefix that will have executed when it runs.
module Grizzle.Migrate.RoleCatalog

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Name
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
  | RoleStillUsed ObjKey
  -- An object stating its role uses while it already holds them (created twice, or replaced without its drop).
  | UsesStatedTwice ObjKey
  -- A dropped object whose stored role uses are not the ones the plan holds for it (unknown, or stale).
  | DroppedUsesDiffer ObjKey
  -- After the plan, an object's role uses are not the next catalog's (a grant or membership omitted, unexpected or lost).
  | FinalUsesDiffer ObjKey

-- Each role by its stored form, compared member by member (Eq StoredObject).
Roles : Type
Roles = TotalMap ObjKey StoredObject

declare : Roles -> StoredObject -> Either RoleFault Roles
declare rs obj = case obj.kind of
  KRole =>
    if memberMap obj.key rs then Left (DuplicateRole obj.key)
    else Right (insertMap obj.key obj rs)
  _ => Right rs

-- Store both directions. Removing an object discharges only its own uses. Removing
-- a role requires an empty inverse image even if no later statement mentions it.
record RoleTable where
  constructor MkRoleTable
  names : Roles
  outgoing : TotalMap ObjKey (List ObjKey)
  incoming : TotalMap ObjKey (TotalMap ObjKey ())

roleDeps : List ObjKey -> List ObjKey
roleDeps ks = sort (nub (filter isRole ks))

forget : ObjKey -> RoleTable -> RoleTable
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

attach : RoleTable -> ObjKey -> List ObjKey -> Either RoleFault RoleTable
attach sc owner deps = case roleDeps deps of
  [] => Right sc
  ks => do
    if memberMap owner sc.outgoing then Left (UsesStatedTwice owner) else Right ()
    refs <- foldlM add sc.incoming ks
    Right ({ outgoing := insertMap owner ks sc.outgoing, incoming := refs } sc)
  where
    add : TotalMap ObjKey (TotalMap ObjKey ()) -> ObjKey -> Either RoleFault (TotalMap ObjKey (TotalMap ObjKey ()))
    add refs k = if memberMap k sc.names
                    then Right (insertWithMap (\_, old => insertMap owner () old) k (insertMap owner () emptyMap) refs)
                    else Left (MissingRole k)

replaceUses : RoleTable -> DbObject ev -> Either RoleFault RoleTable
replaceUses sc o = attach (forget (objKey o) sc) (objKey o) (objRoleDeps o)

catalog : List StoredObject -> Either RoleFault RoleTable
catalog objs = do
  rs <- foldlM declare emptyMap objs
  foldlM (\sc, obj => attach sc obj.key obj.deps) (MkRoleTable rs emptyMap emptyMap) objs

relocateRoleTarget : QualCatalog -> QualCatalog -> ObjKey -> ObjKey
relocateRoleTarget oldQ newQ k = case k of
  PolicyKey q n => if q == oldQ then PolicyKey newQ n else k
  GrantObjKey (ColumnKey r p q c) => if q == oldQ then GrantObjKey (ColumnKey r p newQ c) else k
  GrantObjKey (DeleteKey r q) => if q == oldQ then GrantObjKey (DeleteKey r newQ) else k
  GrantObjKey (LockShareKey r q) => if q == oldQ then GrantObjKey (LockShareKey r newQ) else k
  _ => k

relocateTableRoles : QualIdent -> SqlIdent -> RoleTable -> RoleTable
relocateTableRoles t s sc =
  let oldQ = catalogQual t
      newQ = MkQualCatalog (catalogName s) (catalogName t.name)
      rekey = relocateRoleTarget oldQ newQ
      out' = mapFromList (map (\(k, v) => (rekey k, v)) (mapToList sc.outgoing))
      in' = mapValues (\users => mapFromList (map (\(k, v) => (rekey k, v)) (mapToList users))) sc.incoming in
  { outgoing := out', incoming := in' } sc

-- A retained role cannot be dropped and recreated with the same spelling. That would
-- silently change the identity on which existing sessions and memberships depend.
advanceRoles : Roles -> RoleTable -> DdlChange ev -> Either RoleFault RoleTable
advanceRoles _ sc (Create obj _) = case obj of
  DbRole _ => do
    rs <- declare sc.names (storedOf obj)
    Right ({names := rs} sc)
  _ => attach sc (objKey obj) (objRoleDeps obj)
advanceRoles destination sc (DropStored obj) = case obj.kind of
  KRole => if memberMap obj.key destination then Left (RetainedRoleDrop obj.key)
           else if memberMap obj.key sc.incoming then Left (RoleStillUsed obj.key)
           else if memberMap obj.key sc.names then Right ({names := deleteMap obj.key sc.names} sc)
           else Left (MissingRole obj.key)
  _ => case (roleDeps obj.deps, lookupMap obj.key sc.outgoing) of
    ([], Missing) => Right sc
    (ks, Found current) => if ks == current then Right (forget obj.key sc) else Left (DroppedUsesDiffer obj.key)
    (_ :: _, Missing) => Left (DroppedUsesDiffer obj.key)
advanceRoles _ sc (DropIndexOnline obj _) =
  case (roleDeps obj.deps, lookupMap obj.key sc.outgoing) of
    ([], Missing) => Right sc
    (ks, Found current) => if ks == current then Right (forget obj.key sc) else Left (DroppedUsesDiffer obj.key)
    (_ :: _, Missing) => Left (DroppedUsesDiffer obj.key)
advanceRoles {ev} _ sc (ReplaceFunction f) = replaceUses {ev} sc (DbFunction f)
advanceRoles {ev} _ sc (ReplaceGrant {k} g) = replaceUses {ev} sc (DbGrant k g)
advanceRoles _ sc (RevokeExecute _ r) =
  if memberMap (roleKey r) sc.names then Right sc else Left (MissingRole (roleKey r))
advanceRoles {ev} _ sc (AlterPolicy p) = replaceUses {ev} sc (DbRlsPolicy p)
advanceRoles _ rs (AddNotValid _) = Right rs
advanceRoles _ rs (ValidateConstraint _) = Right rs
advanceRoles _ rs (DropConstraint _ _ _) = Right rs
advanceRoles _ rs (AddUniqueUsingIndex _ _) = Right rs
advanceRoles _ rs (CreateIndexPlain _) = Right rs
advanceRoles _ rs (CreateIndexOnline _) = Right rs
advanceRoles _ rs (AddForeignKeyValid _) = Right rs
advanceRoles _ rs (AddColumn _ _ _ _ _ _) = Right rs
advanceRoles _ rs (DropDefault _ _) = Right rs
advanceRoles _ rs (DropColumn _ _ _ _) = Right rs
advanceRoles _ rs (RenameTable _ _) = Right rs
advanceRoles _ rs (RenameColumn _ _ _ _ _) = Right rs
advanceRoles _ rs (RenameConstraint _ _ _) = Right rs
advanceRoles _ rs (RenameIndex _ _) = Right rs
advanceRoles _ rs (MoveToSchema t s) = Right (relocateTableRoles t s rs)
advanceRoles _ rs (MoveDomainToSchema _ _) = Right rs
advanceRoles _ rs (MoveTypeToSchema _ _) = Right rs
advanceRoles _ rs (SetPageFill _ _) = Right rs
advanceRoles {ev} _ sc (ReplaceView v) = replaceUses {ev} sc (DbView v)
advanceRoles {ev} _ sc (TransferReplaceView v) = replaceUses {ev} sc (DbView v)
advanceRoles _ rs (AlterViewBarrier _) = Right rs
advanceRoles _ rs (AlterDomainAddNotValid _ _) = Right rs
advanceRoles _ rs (AlterDomainAddWidenedInComposite _ _) = Right rs
advanceRoles _ rs (AlterDomainValidate _ _) = Right rs
advanceRoles _ rs (AlterDomainValidateWidened _ _) = Right rs
advanceRoles _ rs (AlterDomainValidateEmpty _ _ _) = Right rs
advanceRoles _ rs (AlterDomainAddValidated _ _ _) = Right rs
advanceRoles _ rs (AlterDomainDropCheck _ _) = Right rs
advanceRoles _ rs (ReshapeEmptyTable _ _) = Right rs
advanceRoles _ rs (ClearStoredTable _ _) = Right rs
advanceRoles _ rs (RefillStored _ _ _) = Right rs
-- A login altered in place: its stored form becomes the next one (its limit the new), under the role it already is.
advanceRoles {ev} _ sc (AlterLoginLimit r _) =
  let o = storedOf {ev} (DbRole r) in
  if memberMap o.key sc.names then Right ({names $= insertMap o.key o} sc) else Left (MissingRole o.key)
advanceRoles _ rs (InstallExtensions _) = Right rs
advanceRoles _ sc (CallProgram w _ _ _ _) =
  let caller = roleKey (writeCaller w) in
  if memberMap caller sc.names then Right sc else Left (MissingRole caller)
advanceRoles _ rs (CheckLaw _) = Right rs

-- Consume every expected definition exactly once. Anything left over was never retired.
matchRole : Roles -> (ObjKey, StoredObject) -> Either RoleFault Roles
matchRole rs (k, def) = case lookupMap k rs of
  Missing => Left (MissingRole k)
  Found actual => if actual == def then Right (deleteMap k rs) else Left (DifferentRole k)

resolve : List StoredObject -> List StoredObject -> List (Transaction ev) -> Either RoleFault ()
resolve previous destination txs = do
  start <- catalog previous
  end <- catalog destination
  final <- foldlM (\rs, tx => foldlM (advanceRoles end.names) rs (changesOf tx)) start txs
  extra <- foldlM matchRole final.names (mapToList end.names)
  case mapKeys extra of
    [] => case findFirst (\k => lookupMap k final.outgoing /= lookupMap k end.outgoing)
                         (mapKeys final.outgoing ++ mapKeys end.outgoing) of
      Missing => Right ()
      Found k => Left (FinalUsesDiffer k)
    k :: _ => Left (UnexpectedRole k)

export
data RolesSafe : List StoredObject -> List StoredObject -> List (Transaction ev) -> Type where
  Resolved : (0 checked : resolve previous destination txs = Right ()) -> RolesSafe previous destination txs

public export
data RoleDecision : List StoredObject -> List StoredObject -> List (Transaction ev) -> Type where
  RolesPass : (0 ev : RolesSafe previous destination txs) -> RoleDecision previous destination txs
  RolesFail : RoleFault -> RoleDecision previous destination txs

export
decideRoles : (previous, destination : List StoredObject) -> (txs : List (Transaction ev)) ->
              RoleDecision previous destination txs
decideRoles previous destination txs with (resolve previous destination txs) proof p
  _ | Right () = RolesPass (Resolved p)
  _ | Left err = RolesFail err
