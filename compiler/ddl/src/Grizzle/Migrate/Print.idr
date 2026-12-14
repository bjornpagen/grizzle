||| The one printer of migration SQL. A plan's text is printed only from the plan Migrate.Gate passed, whole and in its
||| order: `printPlan` takes the gate's `PlanSafe` over exactly the transactions it prints, so a plan whose gate failed, a
||| reordered plan or a part of a passed plan (whose ADD NOT VALID may lose its later VALIDATE) has no text. A change's
||| statements are private to this module; Ddl.Alter states only the changes.
module Grizzle.Migrate.Print

import Data.String
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Grizzle.Sql.Print
import Grizzle.Ddl.Role
import Grizzle.Ddl.Function
import Grizzle.Ddl.Object
import Grizzle.Ddl.Print
import Grizzle.Ddl.Codec
import Grizzle.Ddl.Key
import Grizzle.Ddl.Alter
import Grizzle.Migrate.Gate
import Grizzle.Encoding.Sha256

%default total

alterTable : QualIdent -> String -> String
alterTable t rest = "ALTER TABLE " ++ printQual t ++ " " ++ rest


||| A change's statements, in order, without terminators. Private: a statement leaves this module only inside a
||| plan's text (`printPlan`).
printChange : DdlChange lockEv -> NonEmpty String
printChange (Create o _)                = printDdl o
printChange (DropStored s)              = neSingleton s.drop
printChange (AddNotValid (CheckAdd t c _)) = neSingleton (alterTable t ("ADD " ++ printTableConstraint c ++ " NOT VALID"))
printChange (AddNotValid (ForeignKeyAdd fk)) = neSingleton (printForeignKey fk ++ " NOT VALID")
printChange (AddNotValid (NotNullAdd t n c)) =
  neSingleton (alterTable t ("ADD CONSTRAINT " ++ printIdent n ++ " NOT NULL " ++ printIdent c ++ " NOT VALID"))
printChange (ValidateConstraint a)      =
  neSingleton (alterTable (addedTable a) ("VALIDATE CONSTRAINT " ++ printIdent (addedName a)))
printChange (DropConstraint t n)        = neSingleton (alterTable t ("DROP CONSTRAINT " ++ printIdent n))
printChange (CreateKeyIndex t ix cs _)  =
  neSingleton ("CREATE UNIQUE INDEX CONCURRENTLY " ++ printIdent ix ++ " ON " ++ printQual t ++ " ("
    ++ joinBy ", " (map printIdent (neToList cs)) ++ ")")
printChange (AddKeyUsingIndex t n k ix) =
  neSingleton (alterTable t ("ADD CONSTRAINT " ++ printIdent n
    ++ (case k of { PrimaryKeyKind => " PRIMARY KEY USING INDEX "; UniqueKeyKind => " UNIQUE USING INDEX " }) ++ printIdent ix))
printChange (CreateIndexConcurrently i) = neSingleton (printIndexWith True i)
printChange (AddColumn t n ty nn d)     =
  neSingleton (alterTable t ("ADD COLUMN " ++ printColumnDef (StoredColumn n ty nn Supplied) ++ " DEFAULT " ++ printExpr (ELit d)))
printChange (DropDefault t c)           = neSingleton (alterTable t ("ALTER COLUMN " ++ printIdent c ++ " DROP DEFAULT"))
printChange (DropColumn t c)            = neSingleton (alterTable t ("DROP COLUMN " ++ printIdent c))
printChange (RenameTable t to)          = neSingleton (alterTable t ("RENAME TO " ++ printIdent to))
printChange (RenameColumn t from to)    = neSingleton (alterTable t ("RENAME COLUMN " ++ printIdent from ++ " TO " ++ printIdent to))
printChange (MoveToSchema t s)             = neSingleton (alterTable t ("SET SCHEMA " ++ printIdent s))
printChange (ReplaceView v)             = neSingleton (printViewWith True v)
printChange (ReplaceFunction f)         = printFunctionWith True f
printChange (RevokeExecute f r)         =
  neSingleton ("REVOKE EXECUTE ON FUNCTION " ++ signatureOf (fnName f) (fnParams f) ++ " FROM " ++ printIdent r)
printChange (AlterPolicy (MkRlsPolicyObj n t _ _ _ r cl)) =
  neSingleton ("ALTER POLICY " ++ printIdent n ++ " ON " ++ printQual t ++ " TO " ++ printIdent (roleIdent r) ++ " " ++ clauseWords cl)
printChange (PublicationTables p _)  =
  neSingleton ("ALTER PUBLICATION " ++ printIdent p.name ++ " SET TABLE " ++ joinBy ", " (map printQual (neToList p.tables)))
printChange (AlterDomainAddNotValid d c) = neSingleton ("ALTER DOMAIN " ++ printQual d ++ " ADD " ++ printDomainCheck c ++ " NOT VALID")
printChange (AlterDomainValidate d n)   = neSingleton ("ALTER DOMAIN " ++ printQual d ++ " VALIDATE CONSTRAINT " ++ printIdent n)
printChange (AlterDomainDropCheck d n)  = neSingleton ("ALTER DOMAIN " ++ printQual d ++ " DROP CONSTRAINT " ++ printIdent n)

||| What the runner executes as one, printed: a transaction's statements, or the statements of a change that runs outside
||| any transaction block, each alone.
public export
data MigrationTx : Type where
  InTx      : NonEmpty String -> MigrationTx
  OutsideTx : NonEmpty String -> MigrationTx
  ||| A transaction the runner starts only once it holds proof no writer of the image `old` remains.
  DrainThen : (old : Digest) -> NonEmpty String -> MigrationTx

||| A migration's text: one entry per transaction of the plan, in the plan's order, for the previous snapshot's foreign
||| keys `fks` and the domains `ds` its gate decided over. Opaque: made only by `printPlan`, so no text is forged,
||| sliced or reordered into one; `transactions` reads it whole.
export
data MigrationText : (0 fks : List StoredObject) -> (0 ds : List ObjKey) -> Type where
  MkMigrationText : List MigrationTx -> MigrationText fks ds

||| The text's transactions, in order.
export
transactions : MigrationText fks ds -> List MigrationTx
transactions (MkMigrationText ts) = ts

statementsOf : List (DdlChange lockEv) -> List String
statementsOf [] = []
statementsOf (c :: cs) = neToList (printChange c) ++ statementsOf cs

neAppend : NonEmpty a -> List a -> NonEmpty a
neAppend (MkNonEmpty x xs) ys = MkNonEmpty x (xs ++ ys)

txText : Transaction lockEv -> MigrationTx
txText (InOne (MkNonEmpty c cs)) = InTx (neAppend (printChange c) (statementsOf cs))
txText (Alone c) = OutsideTx (printChange c)
txText (Drained old (MkNonEmpty c cs)) = DrainThen old (neAppend (printChange c) (statementsOf cs))

||| The text of a whole plan the gate passed (`decidePlan`'s `PlanPasses`), transaction by transaction, indexed by the
||| foreign keys and domains the gate decided over, so its caller states the snapshot it read them from.
export
printPlan : {0 fks : List StoredObject} -> {0 ds : List ObjKey} -> (txs : List (Transaction lockEv))
         -> (0 safe : PlanSafe fks ds txs) -> MigrationText fks ds
printPlan txs _ = MkMigrationText (map txText txs)
