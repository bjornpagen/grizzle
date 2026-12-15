module VerifiedTest

import System
import Data.List1
import Grizzle.Base.Prelude
import Grizzle.PgAxiom
import Grizzle.Types
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Grizzle.Ddl.Role
import Grizzle.Ddl.Object
import Grizzle.Ddl.Key
import Grizzle.Ddl.Codec
import Grizzle.Ddl.Alter
import Grizzle.Migrate.Locks
import Grizzle.Migrate.Graph
import Grizzle.Migrate.Gate
import Grizzle.Migrate.ViewIdentity
import Grizzle.Migrate.RoleCatalog
import Grizzle.Migrate.Verified

%default total

0 Ev : Evidence
Ev = NoBodies

stored : DbObject Ev -> StoredObject
stored = storedOf

-- Keep both endpoints fixed. Independently violate the identity of either object (a transaction's placement is its type).
route : (0 pg : Pg19Assumed) -> QualIdent -> QualIdent -> SqlIdent -> Bool -> Bool -> Bool
route pg a b r loseView loseRole =
  let item = SelectExpr (ELit (LitBool True)) (Labelled (spell (Alias 0)))
      body = MkSelectCore SelectAll (item ::: []) [] NoWhere [] NoHaving
      view = \n => MkViewObj n InvokerView InstallerOwns (MkSelectStmt [] (BodySingle body) [] NoLimit NoOffset)
      role = MkRoleObj r ReadRole ()
      reader = stored (DbRole role)
      before = stored (DbView (view a))
      rs = if a == b then noRenames else MkRenames [MkRelationRename a b] []
      repl = ReplaceView {ev = Ev} (view a)
      first = ownTransaction repl
      more = (if loseView then [DropStored before, Create (DbView (view a)) Refl] else []) ++
             (if loseRole then [DropStored reader, Create (DbRole role) Refl] else []) ++
             (if a == b then [] else [RenameTable a b.name])
      txs = first :: map ownTransaction more in
  case decideMigration (axiomHolds pg AxDdlLockTable)
         [before, reader] [stored (DbView (view b)), reader] rs txs of
    ViewsRejected (DroppedRetainedView k _) => loseView && k == before.key
    RolesRejected (RetainedRoleDrop k) => loseRole && k == reader.key
    MigrationPasses _ => not (loseView || loseRole)
    _ => False

-- The planner may not hide a previous foreign key or a domain at either endpoint.
catalogs : (0 pg : Pg19Assumed) -> QualIdent -> QualIdent -> Bool
catalogs pg a b =
  let col = spell (Alias 0)
      name = spell (Alias 1)
      fk = stored (DbForeignKey (MkForeignKeyObj name a b (PlainRef (MkNonEmpty (col, col) []) Refl NoAction)))
      domain = stored (DbDomain (MkDomainObj b (TyBuiltin TBool) []))
      add = AddColumn {ev = Ev} a col (TyNamed b) name (LitBool False) (grantsOnColumn a col []) in
  (case decideMigration {ev = Ev} (axiomHolds pg AxDdlLockTable) [fk] [] noRenames
          [ownTransaction (DropColumn a col (grantsOnColumn a col []))] of
     LocksRejected (MkNonEmpty (PreconditionNotHeld _ NoForeignKeyOnColumn) []) => True
     _ => False) &&
  all (\(old, new) => case decideMigration (axiomHolds pg AxDdlLockTable) old new noRenames
                          [ownTransaction add] of
    LocksRejected (MkNonEmpty (PreconditionNotHeld _ ConstantDefaultOfUnconstrainedType) []) => True
    _ => False) [([domain], []), ([], [domain])]

export
checkVerified : IO ()
checkVerified = do
  pg <- assumePg19
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
  case (identName "LiveOwner", identName "Analytics") of
    (IsIdentName live, IsIdentName root) =>
=======
  case (userName "LiveOwner", userName "Analytics") of
    (IsUserName live, IsUserName root) =>
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  case (userName "LiveOwner", userName "Analytics") of
    (IsUserName live, IsUserName root) =>
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      let a = spellIn (UserSchema root) (UserRelation live)
          b = spellIn (UserSchema root) (UserRelation root)
          r = spell (Grizzle.Name.ReadRole root live)
          bits = [False, True] in
      if not (all id [route pg a dst r y z | dst <- [a, b], y <- bits, z <- bits])
        then die "FAILED: a migration decision missed a transaction, view or role change"
        else if not (catalogs pg a b)
          then die "FAILED: the lock proof omitted a stored foreign key or domain"
          else putStrLn "grizzle-ddl: one transaction plan preserves locks, views and roles"
    _ => die "FAILED: bad migration names"

main : IO ()
main = checkVerified
