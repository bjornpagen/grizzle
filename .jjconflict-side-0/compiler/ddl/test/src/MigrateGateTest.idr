module MigrateGateTest

-- Migrate.Gate's decisions, held at compile time for any table, constraint and expression: a CHECK added NOT VALID
-- and validated in one transaction keeps ACCESS EXCLUSIVE through the validating scan, so the plan fails; the same
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
-- two changes in two transactions pass; a statement that must run outside a transaction block fails inside one, and
-- one that must run inside one fails alone. The proofs reduce `planFailures`, so a gate that stops checking a
-- transaction over every lock it keeps fails to build here.

=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- two changes in two transactions pass; a statement that must run outside a transaction block cannot be placed in
-- one, nor one that must run inside one alone (Transaction states each change's transaction mode). The proofs reduce
-- `planFailures`, so a gate that stops checking a transaction over every lock it keeps fails to build here.

import Data.List.Quantifiers
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
0 Ev : Evidence
Ev = NoBodies

check : QualIdent -> SqlIdent -> SqlExpr 0 NotNull -> NotValidAdd
check t n e = CheckAdd t (RowCheck n e) Refl

addCheck : QualIdent -> SqlIdent -> SqlExpr 0 NotNull -> DdlChange Ev
addCheck t n e = AddNotValid (check t n e)

validate : QualIdent -> SqlIdent -> SqlExpr 0 NotNull -> DdlChange Ev
validate t n e = ValidateConstraint (check t n e)

-- Exactly one failure: a traffic-stopping lock kept while rows are touched.
stopsWhileTouching : List Unsafety -> Bool
stopsWhileTouching [StopsTrafficWhileTouchingRows _ _] = True
stopsWhileTouching _ = False

||| ADD CHECK NOT VALID then VALIDATE in one transaction: the scan runs under the ADD's ACCESS EXCLUSIVE.
export
0 combinedFails : (t : QualIdent) -> (n : SqlIdent) -> (e : SqlExpr 0 NotNull)
               -> stopsWhileTouching (planFailures [] [] [InOne (MkNonEmpty (addCheck t n e) [validate t n e]) [Refl, Refl]])
                  = True
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
combinedFails t n e = Refl

||| The same two changes, one transaction each: the scan runs under SHARE UPDATE EXCLUSIVE alone.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
0 splitPasses : (t : QualIdent) -> (n : SqlIdent) -> (e : SqlExpr 0 NotNull)
             -> planFailures [] [] [InOne (MkNonEmpty (addCheck t n e) []) [Refl], InOne (MkNonEmpty (validate t n e) []) [Refl]] = []
splitPasses t n e = Refl

||| A NOT VALID CHECK in one transaction (its history row is written in the same one).
export
checkInOne : (t : QualIdent) -> (n : SqlIdent) -> (e : SqlExpr 0 NotNull) -> Transaction Ev
checkInOne t n e = InOne (MkNonEmpty (addCheck t n e) []) [Refl]

-- bug B28 (control checkInOne): a folder stated a statement PostgreSQL runs only outside a transaction block (CREATE or DROP INDEX CONCURRENTLY), so a migration dropping an index failed 25001 in its one transaction (N-CROSS, 2026-12-14)
failing "Mismatch between: DdlOpKind and IndexObj -> DdlChange"
  indexInOne : (i : IndexObj) -> Transaction Ev
  indexInOne i = InOne (MkNonEmpty (CreateIndexConcurrently i) []) [Refl]

||| A CHECK added NOT VALID and never validated leaves the plan; a VALIDATE of a constraint the plan never added refuses.
export
0 leftNotValid : (t : QualIdent) -> (n : SqlIdent) -> (e : SqlExpr 0 NotNull)
              -> validationFailures [InOne (MkNonEmpty (addCheck t n e) []) [Refl]] = [LeftNotValid (AddCheck NotValid)]
leftNotValid t n e = Refl

export
0 validatesUnadded : (t : QualIdent) -> (n : SqlIdent) -> (e : SqlExpr 0 NotNull)
                  -> validationFailures [InOne (MkNonEmpty (validate t n e) []) [Refl]] = [ValidatesUnadded ValidateCheck]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
validatesUnadded t n e = Refl
