module MigrateGateTest

-- Migrate.Gate's decisions, held at compile time for any table, constraint and expression: a CHECK added NOT VALID
-- and validated in one transaction keeps ACCESS EXCLUSIVE through the validating scan, so the plan fails; the same
-- two changes in two transactions pass; a statement that must run outside a transaction block cannot be placed in
-- one, nor one that must run inside one alone (Transaction states each change's transaction mode). The proofs reduce
-- `planFailures`, so a gate that stops checking a transaction over every lock it keeps fails to build here.

import Data.List.Quantifiers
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
combinedFails t n e = Refl

||| The same two changes, one transaction each: the scan runs under SHARE UPDATE EXCLUSIVE alone.
export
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
validatesUnadded t n e = Refl

-- Online concurrent index creation (`CreateIndexOnline`) is refused inside a transaction block (`InOne`) at the type
-- level, and admitted in its own `OutsideTx` execution unit on an already-existing table.
failing "Mismatch between: InTransaction and OutsideTransaction"
  onlineIndexInOne : (i : IndexObj) -> Transaction Ev
  onlineIndexInOne i = InOne (MkNonEmpty (CreateIndexOnline i) []) [Refl]

export
onlineIndexOutside : (i : IndexObj) -> Transaction Ev
onlineIndexOutside i = OutsideTx (CreateIndexOnline i) Refl

export
0 onlineIndexPasses : (i : IndexObj) -> planFailures {ev = Ev} [] [] [OutsideTx (CreateIndexOnline i) Refl] = []
onlineIndexPasses i = Refl

-- Online concurrent index drop (`DropIndexOnline`) is refused inside a transaction block (`InOne`) at the type
-- level, and admitted in its own `OutsideTx` execution unit on an already-existing table.
failing "Mismatch between: InTransaction and OutsideTransaction"
  onlineDropIndexInOne : (s : StoredObject) -> (0 isIndex : s.kind = KIndex) -> Transaction Ev
  onlineDropIndexInOne s isIndex = InOne (MkNonEmpty (DropIndexOnline s isIndex) []) [Refl]

export
onlineDropIndexOutside : (s : StoredObject) -> (0 isIndex : s.kind = KIndex) -> Transaction Ev
onlineDropIndexOutside s isIndex = OutsideTx (DropIndexOnline s isIndex) Refl

-- Compile-time Gate proof for isolated table VALIDATE segments: pairing any table's `VALIDATE CONSTRAINT`
-- with a non-VALIDATE statement fails `validateIsolationFailures` for every table, constraint and expression.
hasValNotIso : List Unsafety -> Bool
hasValNotIso [ValidateNotIsolated _ _] = True
hasValNotIso _ = False

||| A table's `VALIDATE CONSTRAINT` paired with a non-VALIDATE statement fails `validateIsolationFailures`.
export
0 validateWithOtherFails : (t : QualIdent) -> (n : SqlIdent) -> (e : SqlExpr 0 NotNull)
                        -> hasValNotIso (validateIsolationFailures [InOne (MkNonEmpty (validate t n e) [InstallExtensions []]) [Refl, Refl]]) = True
validateWithOtherFails t n e = Refl

||| A table's `VALIDATE CONSTRAINT` standing alone passes `validateIsolationFailures`.
export
0 singleValidatePasses : (t : QualIdent) -> (n : SqlIdent) -> (e : SqlExpr 0 NotNull)
                      -> validateIsolationFailures [InOne (MkNonEmpty (validate t n e) []) [Refl]] = []
singleValidatePasses t n e = Refl
