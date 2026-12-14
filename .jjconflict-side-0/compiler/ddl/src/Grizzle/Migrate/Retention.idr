||| Keep readers' physical objects until the last deployment or rollback that can use them retires.
||| This is downstream of admission. A retained object cannot justify a new read.
module Grizzle.Migrate.Retention

import Grizzle.Base.Collections
import Grizzle.Base.Prelude
import Grizzle.Json
import Grizzle.Types
import Grizzle.Name
import Grizzle.Sql.PlPgSql
import Grizzle.Ddl.Codec
import Grizzle.Ddl.Key
import Grizzle.Ddl.Object
import Grizzle.Ddl.Role
import Grizzle.Ddl.Snapshot
import Grizzle.Migrate.Graph
import Grizzle.Migrate.Published

%default total

public export
data HeldRead = Hold (RoleRef LoginRole) Binding

public export
data RetentionError = MissingObject ObjKey | Conflict ObjKey | InvalidDiff (NonEmpty GraphFault)

Objects : Type
Objects = TotalMap ObjKey (RootName, StoredObject)

same : StoredObject -> StoredObject -> Bool
same a b = printJson (storedJson a) == printJson (storedJson b)

-- A shared physical name has one owner and one definition, including its dependencies and teardown.
add : Objects -> (RootName, StoredObject) -> Either RetentionError Objects
add m (root, obj) = case lookupMap obj.key m of
  Missing => Right (insertMap obj.key (root, obj) m)
  Found (r, old) => if root == r && same obj old then Right m else Left (Conflict obj.key)

inventory : List Snapshot -> Either RetentionError Objects
inventory = foldlM (\m, s => foldlM (\acc, o => add acc (snapshotRoot s, o)) m (snapshotObjects s)) emptyMap

-- Grants point at views and roles. Traversing just the view's dependencies would lose column grants,
-- membership and schema access. The trusted source view must already exist in its publisher's snapshot.
pin : Objects -> Objects -> HeldRead -> Either RetentionError Objects
pin installed desired (Hold login b) = do
  let src = sourceName b
      dst = importName b
      reader = readerRole b
      k = typeRelKey src
  case lookupMap k installed of
    Missing => Left (MissingObject k)
    Found (root, o) => case o.kind of
      KView => do
        withSource <- if src.schema == spell (InternalsSchema root)
                         then add desired (root, o) else Left (Conflict k)
        published <- foldlM (keep src.schema) withSource
          (DbSchema src.schema :: map (DbGrant ReadRole) (neToList (sourceGrants b)))
        foldlM (keep dst.schema) published
          ([ DbSchema dst.schema, DbRole (MkRoleObj (roleIdent login) LoginRole)
          , DbGrant LoginRole (GrantConnect login), DbRole (MkRoleObj (roleIdent reader) ReadRole)
          , DbMembership (MkMembershipObj reader login), DbGrant ReadRole (GrantUsage dst.schema reader)
          , DbView (importView b) ] ++ map (DbGrant ReadRole) (neToList (importGrants b)))
      _ => Left (Conflict k)
  where
    keep : SqlIdent -> Objects -> DbObject (\_, _ => ()) -> Either RetentionError Objects
    keep schema m required =
      let o = storedOf required in
      case lookupMap o.key installed of
        Missing => Left (MissingObject o.key)
        Found (root, old) =>
          if schema == spell (InternalsSchema root) && same o old
            then add m (root, old) else Left (Conflict o.key)

-- Physical snapshots include still-installed generations. The proposal contains only new heads.
-- The caller supplies every pinned login + binding from its fenced lease and rollback set.
export
retainedDiff : List Snapshot -> List Snapshot -> List HeldRead -> Either RetentionError GraphDiff
retainedDiff physical proposed held = do
  installed <- inventory physical
  desired <- inventory proposed
  target <- foldlM (pin installed) desired held
  case diffStored (map (snd . snd) (mapToList installed)) (map (snd . snd) (mapToList target)) of
    Malformed faults => Left (InvalidDiff faults)
    changes => Right changes
