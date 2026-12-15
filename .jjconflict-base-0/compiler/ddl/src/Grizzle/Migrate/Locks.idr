||| PostgreSQL 19.0's table lock modes as a migration reasons about them: the conflict table (storage/lmgr/lock.c
||| `LockConflicts[]`), which modes cover which (`covers`, `lockJoin`, the upfront lock a transaction takes on a table),
||| which modes application traffic runs beside (`online`), and the vocabulary of one statement's effect on a table it locks
||| (subject, mode, cost) that the lock and rewrite table (Migrate.Axioms) is written in.
module Grizzle.Migrate.Locks

import Grizzle.Base.Prelude
import Grizzle.Sql.Ast

%default total

-- The lock modes (Sql.Ast's TableLockMode, PostgreSQL's eight) and their conflicts

||| A mode's number in storage/lockdefs.h.
public export
lockModeNumber : TableLockMode -> Bits8
lockModeNumber AccessShare          = 1
lockModeNumber RowShare             = 2
lockModeNumber RowExclusive         = 3
lockModeNumber ShareUpdateExclusive = 4
lockModeNumber Share                = 5
lockModeNumber ShareRowExclusive    = 6
lockModeNumber Exclusive            = 7
lockModeNumber AccessExclusive      = 8

||| Every mode, weakest number first.
public export
allLockModes : List TableLockMode
allLockModes =
  [ AccessShare, RowShare, RowExclusive, ShareUpdateExclusive
  , Share, ShareRowExclusive, Exclusive, AccessExclusive ]

||| The modes `m` conflicts with: storage/lmgr/lock.c `LockConflicts[]`, row for row.
public export
conflictSet : TableLockMode -> List TableLockMode
conflictSet AccessShare          = [AccessExclusive]
conflictSet RowShare             = [Exclusive, AccessExclusive]
conflictSet RowExclusive         = [Share, ShareRowExclusive, Exclusive, AccessExclusive]
conflictSet ShareUpdateExclusive = [ShareUpdateExclusive, Share, ShareRowExclusive, Exclusive, AccessExclusive]
conflictSet Share                = [RowExclusive, ShareUpdateExclusive, ShareRowExclusive, Exclusive, AccessExclusive]
conflictSet ShareRowExclusive    =
  [RowExclusive, ShareUpdateExclusive, Share, ShareRowExclusive, Exclusive, AccessExclusive]
conflictSet Exclusive            =
  [RowShare, RowExclusive, ShareUpdateExclusive, Share, ShareRowExclusive, Exclusive, AccessExclusive]
conflictSet AccessExclusive      = allLockModes

public export
memMode : TableLockMode -> List TableLockMode -> Bool
memMode _ []        = False
memMode m (x :: xs) = if lockModeNumber m == lockModeNumber x then True else memMode m xs

||| Whether a lock in mode `a` and one in mode `b` on one table cannot be granted together.
public export
conflicts : TableLockMode -> TableLockMode -> Bool
conflicts a b = memMode b (conflictSet a)

public export
allModes : (TableLockMode -> Bool) -> List TableLockMode -> Bool
allModes _ []        = True
allModes p (x :: xs) = if p x then allModes p xs else False

||| Whether holding `a` makes a later request of `b` on the same table wait for nothing new: every mode `b`
||| conflicts with, `a` conflicts with already. The order a migration's upfront table locks are taken in rests on it.
public export
covers : TableLockMode -> TableLockMode -> Bool
covers a b = allModes (\m => conflicts a m) (conflictSet b)

||| ACCESS EXCLUSIVE covers every mode (it conflicts with all of them).
export
0 accessExclusiveCoversAll : (m : TableLockMode) -> covers AccessExclusive m = True
accessExclusiveCoversAll AccessShare          = Refl
accessExclusiveCoversAll RowShare             = Refl
accessExclusiveCoversAll RowExclusive         = Refl
accessExclusiveCoversAll ShareUpdateExclusive = Refl
accessExclusiveCoversAll Share                = Refl
accessExclusiveCoversAll ShareRowExclusive    = Refl
accessExclusiveCoversAll Exclusive            = Refl
accessExclusiveCoversAll AccessExclusive      = Refl

public export
firstCovering : TableLockMode -> TableLockMode -> List TableLockMode -> TableLockMode
firstCovering _ _ []        = AccessExclusive
firstCovering a b (m :: ms) = if covers m a && covers m b then m else firstCovering a b ms

||| The weakest mode (by number) covering both `a` and `b`: what a transaction locks a table in upfront when it will
||| request both. It always exists, since ACCESS EXCLUSIVE covers every mode (`accessExclusiveCoversAll`).
public export
lockJoin : TableLockMode -> TableLockMode -> TableLockMode
lockJoin a b = firstCovering a b allLockModes

||| The modes application traffic takes on a table: ACCESS SHARE (a read), ROW SHARE (`FOR KEY SHARE` and `FOR UPDATE`
||| row locks, foreign key checks) and ROW EXCLUSIVE (INSERT, UPDATE, DELETE, a write function's statements).
public export
trafficModes : List TableLockMode
trafficModes = [AccessShare, RowShare, RowExclusive]

||| Whether a lock in mode `m` lets every read and write of application traffic run beside it: it conflicts with none of
||| `trafficModes`. Exactly ACCESS SHARE, ROW SHARE, ROW EXCLUSIVE and SHARE UPDATE EXCLUSIVE.
public export
online : TableLockMode -> Bool
online m = allModes (\t => not (conflicts m t)) trafficModes

-- Costs, transaction modes, subjects

||| What a statement does to the rows of a table it locks.
public export
data Cost : Type where
  ||| The catalog changes; no row is read or written (`relfilenode` unchanged).
  CatalogOnly : Cost
  ||| Every row is read once (a validation; a NOT NULL or CHECK verified in ALTER TABLE's phase 3).
  ScanRows : Cost
  ||| An index is built from every row (the table's `relfilenode` unchanged, the index's new).
  BuildIndex : Cost
  ||| The heap is rewritten: a new `relfilenode`, every index rebuilt.
  RewriteHeap : Cost
  ||| Rows are written by ordinary DML (a backfill's UPDATE or INSERT ... SELECT).
  WriteRows : Cost

public export
costNumber : Cost -> Bits8
costNumber CatalogOnly = 0
costNumber ScanRows    = 1
costNumber BuildIndex  = 2
costNumber RewriteHeap = 3
costNumber WriteRows   = 4

export
Eq Cost where
  a == b = costNumber a == costNumber b

||| Whether a statement may run inside a transaction block. `CREATE INDEX CONCURRENTLY` and `DROP INDEX CONCURRENTLY`
||| may not (`PreventInTransactionBlock`).
public export
data TxMode = InTransaction | OutsideTransaction

||| The table a lock of a statement is on, relative to the statement.
public export
data LockSubject : Type where
  ||| The table the statement names (for a statement on an index, a constraint, a trigger, a policy or a column:
  ||| the table it is on; for a view statement: the view).
  Target : LockSubject
  ||| The table a foreign key references.
  Referenced : LockSubject
  ||| Every table with a column of the domain the statement names.
  TablesUsingDomain : LockSubject
  ||| A table the statement reads rows from (a backfill's source, a view's base table).
  Source : LockSubject

public export
subjectNumber : LockSubject -> Bits8
subjectNumber Target            = 0
subjectNumber Referenced        = 1
subjectNumber TablesUsingDomain = 2
subjectNumber Source            = 3

public export
Eq LockSubject where
  a == b = subjectNumber a == subjectNumber b

||| One lock a statement takes, and what it costs on that table's rows.
public export
record Effect where
  constructor MkEffect
  subject : LockSubject
  mode    : TableLockMode
  cost    : Cost

||| A fact a row of the table relies on. Some fail loudly when false (PostgreSQL refuses the statement), others
||| silently change its cost (a scan or rewrite instead of a catalog change); so the scheduler states the ones it
||| established for each statement it emits, and the gate refuses a statement whose row needs one not stated.
public export
data Precondition : Type where
  ||| `ALTER TABLE ... ALTER COLUMN ... SET EXPRESSION` on a virtual generated column is refused for a table that is
  ||| part of a publication (tablecmds.c ATExecSetExpression).
  TableInNoPublication : Precondition
  ||| The index named by `ADD CONSTRAINT ... PRIMARY KEY USING INDEX` is valid and unique, and each of its columns
  ||| holds a validated NOT NULL (a NOT VALID one would be verified over every row), so no row is read.
  ValidUniqueIndexOnNotNullColumns : Precondition
  ||| The new column's default is a non-NULL constant (a literal cast to the column's type), the column is not
  ||| generated, its type has no domain constraint, and the ADD COLUMN states no inline constraint, so PostgreSQL
  ||| stores the value as the attribute's missing value and verifies nothing (tablecmds.c ATExecAddColumn).
  ConstantDefaultOfUnconstrainedType : Precondition
  ||| No valid CHECK constraint names the column: ALTER COLUMN TYPE re-adds every constraint over the column
  ||| (ATPostAlterTypeParse, AT_ReAddConstraint) and phase 3 verifies a valid one over every row. The scheduler drops
  ||| them first and adds them back NOT VALID, then validates them apart.
  NoValidCheckOnColumn : Precondition
  ||| No view reads the column: PostgreSQL refuses to change the type of a column a view uses. The scheduler drops
  ||| such views in the same transaction and creates them again.
  NoViewOnColumn : Precondition
  ||| No index has an expression or a predicate over the column: PostgreSQL keeps a plain index on a binary-coercible
  ||| change (TryReuseIndex) but rebuilds one whose expression or predicate reads the column, under ACCESS EXCLUSIVE.
  NoExpressionIndexOnColumn : Precondition
  ||| No foreign key, on the table or referencing it, has the column: PostgreSQL drops and re-adds such keys on a type
  ||| change (RememberAllDependentForRebuilding), taking ACCESS EXCLUSIVE on the other table too, and validates them
  ||| again when it cannot reuse them.
  NoForeignKeyOnColumn : Precondition
  ||| The added column is NULL-able when added (a virtual generated column added without NOT NULL), so no row is
  ||| verified; its NOT NULL is added NOT VALID and validated apart (`AddNotNull`, `ValidateNotNull`).
  AddedWithoutNotNull : Precondition

||| A distinct number per precondition.
public export
preconditionNumber : Precondition -> Bits8
preconditionNumber TableInNoPublication               = 0
preconditionNumber ValidUniqueIndexOnNotNullColumns   = 1
preconditionNumber ConstantDefaultOfUnconstrainedType = 2
preconditionNumber NoValidCheckOnColumn               = 3
preconditionNumber NoViewOnColumn                     = 4
preconditionNumber NoExpressionIndexOnColumn          = 5
preconditionNumber NoForeignKeyOnColumn               = 6
preconditionNumber AddedWithoutNotNull                = 7

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export
Eq Precondition where
  a == b = preconditionNumber a == preconditionNumber b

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
||| One row of the table: the locks and costs of a statement, whether it may run in a transaction, what the server
||| must hold for it to run, and where in PostgreSQL 19.0's source the facts are read.
public export
record DdlAxiom where
  constructor MkDdlAxiom
  effects       : List Effect
  txMode        : TxMode
  preconditions : List Precondition
  citation      : String

