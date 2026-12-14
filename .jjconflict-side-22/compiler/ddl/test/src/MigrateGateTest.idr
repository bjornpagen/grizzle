module MigrateGateTest

-- Migrate.Gate's decisions, held at compile time for any table, constraint and expression: a CHECK added NOT VALID
-- and validated in one transaction keeps ACCESS EXCLUSIVE through the validating scan, so the plan fails; the same
-- two changes in two transactions pass; a statement that must run outside a transaction block fails inside one, and
-- one that must run inside one fails alone. The proofs reduce `planFailures`, so a gate that stops checking a
-- transaction over every lock it keeps fails to build here.

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Grizzle.Ddl.Object
import Grizzle.Ddl.Key
import Grizzle.Ddl.Codec
import Grizzle.Ddl.Alter
import Grizzle.Migrate.Locks
import Grizzle.Migrate.Kinds
import Grizzle.Migrate.Axioms
import Grizzle.Migrate.Gate

%default total

0 Ev : DeclPath -> List LockKey -> Type
Ev _ _ = ()

check : QualIdent -> SqlIdent -> SqlExpr NotNull -> NotValidAdd
check t n e = CheckAdd t (RowCheck n e) Refl

addCheck : QualIdent -> SqlIdent -> SqlExpr NotNull -> DdlChange Ev
addCheck t n e = AddNotValid (check t n e)

validate : QualIdent -> SqlIdent -> SqlExpr NotNull -> DdlChange Ev
validate t n e = ValidateConstraint (check t n e)

||| ADD CHECK NOT VALID then VALIDATE in one transaction: the scan runs under the ADD's ACCESS EXCLUSIVE.
export
0 combinedFails : (t : QualIdent) -> (n : SqlIdent) -> (e : SqlExpr NotNull)
               -> planFailures [] [] [InOne (MkNonEmpty (addCheck t n e) [validate t n e])]
                  = [StopsTrafficWhileTouchingRows]
combinedFails t n e = Refl

||| The same two changes, one transaction each: the scan runs under SHARE UPDATE EXCLUSIVE alone.
export
0 splitPasses : (t : QualIdent) -> (n : SqlIdent) -> (e : SqlExpr NotNull)
             -> planFailures [] [] [InOne (MkNonEmpty (addCheck t n e) []), InOne (MkNonEmpty (validate t n e) [])] = []
splitPasses t n e = Refl

||| A NOT VALID CHECK run outside a transaction block breaks its transaction mode (the runner writes its history row in the same transaction).
export
0 aloneFails : (t : QualIdent) -> (n : SqlIdent) -> (e : SqlExpr NotNull)
            -> planFailures [] [] [Alone (addCheck t n e)] = [WrongTxMode (AddCheck NotValid)]
aloneFails t n e = Refl

||| CREATE INDEX CONCURRENTLY inside a transaction block breaks its transaction mode; alone it passes.
export
0 concurrentlyInside : (i : IndexObj) -> planFailures {lockEv = Ev} [] [] [InOne (MkNonEmpty (CreateIndexConcurrently i) [])]
                                         = [WrongTxMode CreateIndexConcurrently]
concurrentlyInside i = Refl

export
0 concurrentlyAlone : (i : IndexObj) -> planFailures {lockEv = Ev} [] [] [Alone (CreateIndexConcurrently i)] = []
concurrentlyAlone i = Refl

||| A CHECK added NOT VALID and never validated leaves the plan; a VALIDATE of a constraint the plan never added refuses.
export
0 leftNotValid : (t : QualIdent) -> (n : SqlIdent) -> (e : SqlExpr NotNull)
              -> validationFailures [InOne (MkNonEmpty (addCheck t n e) [])] = [LeftNotValid (AddCheck NotValid)]
leftNotValid t n e = Refl

export
0 validatesUnadded : (t : QualIdent) -> (n : SqlIdent) -> (e : SqlExpr NotNull)
                  -> validationFailures [InOne (MkNonEmpty (validate t n e) [])] = [ValidatesUnadded ValidateCheck]
validatesUnadded t n e = Refl
