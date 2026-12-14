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

0 Ev : DeclPath -> List LockKey -> Type
Ev _ _ = ()

stored : DbObject Ev -> StoredObject
stored = storedOf

-- Keep both endpoints fixed. Independently violate transaction placement and the identity of either object.
route : (0 pg : Pg19Assumed) -> QualIdent -> QualIdent -> SqlIdent -> Bool -> Bool -> Bool -> Bool
route pg a b r misplaced loseView loseRole =
  let item = SelectExpr (ELit (LitBool True)) (Labelled (spell (Alias 0)))
      body = MkSelectCore SelectAll (item ::: []) [] NoWhere [] NoHaving
      view = \n => MkViewObj n (MkSelectStmt False [] (BodySingle body) [] NoLimit NoOffset NoRowLock)
      role = MkRoleObj r ReadRole
      reader = stored (DbRole role)
      before = stored (DbView (view a))
      rs = if a == b then noRenames else MkRenames [MkRelationRename a b] []
      repl = ReplaceView {lockEv = Ev} (view a)
      first = if misplaced then Alone repl else InOne (neSingleton repl)
      more = (if loseView then [DropStored before, Create (DbView (view a)) Refl] else []) ++
             (if loseRole then [DropStored reader, Create (DbRole role) Refl] else []) ++
             (if a == b then [] else [RenameTable a b.name])
      txs = first :: map (InOne . neSingleton) more in
  case decideMigration (axiomHolds pg AxDdlLockTable)
         [before, reader] [stored (DbView (view b)), reader] rs txs of
    LocksRejected (MkNonEmpty (WrongTxMode _) []) => misplaced
    ViewsRejected (DroppedRetainedView k _) => loseView && k == before.key
    RolesRejected (RetainedRoleDrop k) => loseRole && k == reader.key
    MigrationPasses _ => not (misplaced || loseView || loseRole)
    _ => False

-- The planner may not hide a previous foreign key or a domain at either endpoint.
catalogs : (0 pg : Pg19Assumed) -> QualIdent -> QualIdent -> Bool
catalogs pg a b =
  let col = spell (Alias 0)
      name = spell (Alias 1)
      fk = stored (DbForeignKey (MkForeignKeyObj name a b (PlainRef (MkNonEmpty (col, col) []) Refl NoAction)))
      domain = stored (DbDomain (MkDomainObj b (TyBuiltin TBool) []))
      add = AddColumn {lockEv = Ev} a col (TyNamed b) name (LitBool False) (grantsOnColumn a col []) in
  (case decideMigration {lockEv = Ev} (axiomHolds pg AxDdlLockTable) [fk] [] noRenames
          [InOne (neSingleton (DropColumn a col (grantsOnColumn a col [])))] of
     LocksRejected (MkNonEmpty (PreconditionNotHeld _ NoForeignKeyOnColumn) []) => True
     _ => False) &&
  all (\(old, new) => case decideMigration (axiomHolds pg AxDdlLockTable) old new noRenames
                          [InOne (neSingleton add)] of
    LocksRejected (MkNonEmpty (PreconditionNotHeld _ ConstantDefaultOfUnconstrainedType) []) => True
    _ => False) [([domain], []), ([], [domain])]

export
checkVerified : IO ()
checkVerified = do
  pg <- assumePg19
  case (userName "LiveOwner", userName "Analytics") of
    (IsUserName live, IsUserName root) =>
      let a = spellIn (UserSchema root) (UserRelation live)
          b = spellIn (UserSchema root) (UserRelation root)
          r = spell (Grizzle.Name.ReadRole root live)
          bits = [False, True] in
      if not (all id [route pg a dst r x y z | dst <- [a, b], x <- bits, y <- bits, z <- bits])
        then die "FAILED: a migration decision missed a transaction, view or role change"
        else if not (catalogs pg a b)
          then die "FAILED: the lock proof omitted a stored foreign key or domain"
          else putStrLn "grizzle-ddl: one transaction plan preserves locks, views and roles"
    _ => die "FAILED: bad migration names"

main : IO ()
main = checkVerified
