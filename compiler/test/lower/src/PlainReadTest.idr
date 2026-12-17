||| Plain-read classification of SELECT statements (Sql.PlPgSql's isPlainRead and plainCte): a split read's fill
||| (SplitFill) accepts read-only SELECTs with arbitrarily nested read-only CTEs, unions, subqueries and marks, and
||| refuses any row-locking CTE (MkLockCte) or data-changing CTE (INSERT, UPDATE, DELETE) at any nesting depth.
||| Checked at compile time by reduction and failing controls.
module PlainReadTest

import Data.Fin
import Data.List1
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.Advice
import Grizzle.Sql.PlPgSql

%default total

q1 : SqlIdent
q1 = spell (SubplanName 1)

q2 : SqlIdent
q2 = spell (SubplanName 2)

q3 : SqlIdent
q3 = spell (SubplanName 3)

a0 : SqlIdent
a0 = spell (Alias 0)

c0 : SqlIdent
c0 = spell (FenceColumn 0)

dummyTable : ObjRef
dummyTable = Named (MkQualIdent a0 c0)

oneLit : SelectItem 1
oneLit = SelectExpr (ELit (LitInt 1)) (Labelled c0)

plainLeaf : SelectStmt 1
plainLeaf =
  MkSelectStmt []
    (BodySingle (MkSelectCore SelectAll (oneLit ::: []) [FromTable dummyTable a0] NoWhere [] NoHaving))
    [] NoLimit NoOffset

lockCte : Cte 1
lockCte =
  MkLockCte q1 (oneLit ::: []) [FromTable dummyTable a0] NoWhere
    (MkOrderItem (ECol a0 c0) SortAsc ::: []) KeyShareRows a0

insertCte : Cte 1
insertCte =
  MkCte q1 [] CteDefault
    (BodyInsert (MkInsertStmt [] dummyTable a0 (c0 ::: []) (InsertSelect plainLeaf) NoConflict NoRowsReturned))

updateCte : Cte 1
updateCte =
  MkCte q1 [] CteDefault
    (BodyUpdate (MkUpdateStmt [] dummyTable a0 (MkSetAssign c0 (ELit (LitInt 1)) ::: []) [] DmlNoWhere NoReturning))

deleteCte : Cte 1
deleteCte =
  MkCte q1 [] CteDefault
    (BodyDelete (MkDeleteStmt [] dummyTable a0 [] DmlNoWhere NoRowsReturned))

||| A read-only SELECT whose CTE itself holds a nested read-only CTE (materialized statement fence hosting a shared test).
nestedReadCte : SelectStmt 1
nestedReadCte =
  let inner = MkSelectStmt [MkCte q1 [] CteMaterialized (BodySelect plainLeaf)]
                (BodySingle (MkSelectCore SelectAll (SelectExpr (ECol q1 c0) (Labelled c0) ::: [])
                  [FromCte q1 q1] (WhereExpr (ExistsIn plainLeaf ::: [])) [] NoHaving))
                [] NoLimit NoOffset
   in MkSelectStmt [MkCte q2 [c0] CteMaterialized (BodySelect inner)]
        (BodySingle (MkSelectCore SelectAll (SelectExpr (ECol q2 c0) (Labelled c0) ::: [])
          [FromCte q2 q2] NoWhere [] NoHaving))
        [] NoLimit NoOffset

||| A read-only SELECT with three-deep CTEs, a UNION body whose arms hold CTE-bearing subqueries, and a mark item.
deepUnionAndMark : SelectStmt 1
deepUnionAndMark =
  let armQuery = MkSelectStmt [MkCte q1 [] CteMaterialized (BodySelect plainLeaf)]
                   (BodySingle (MkSelectCore SelectAll
                     (SelectTerm (ItemMark plainLeaf) (Labelled c0) ::: [])
                     [FromCte q1 q1] NoWhere [] NoHaving))
                   [] NoLimit OffsetFence
      armCore = MkSelectCore SelectAll (SelectExpr (ECol q2 c0) (Labelled c0) ::: [])
                  [FromSubquery NonLateral armQuery q2] NoWhere [] NoHaving
      unionInner = MkSelectStmt [MkCte q1 [] CteMaterialized (BodySelect plainLeaf)]
                     (BodyUnion UnionDistinct armCore (armCore ::: []))
                     [] NoLimit NoOffset
   in MkSelectStmt [MkCte q3 [c0] CteMaterialized (BodySelect unionInner)]
        (BodySingle (MkSelectCore SelectAll (SelectExpr (ECol q3 c0) (Labelled c0) ::: [])
          [FromCte q3 q3] NoWhere [] NoHaving))
        [] NoLimit NoOffset

0 nestedReadIsPlain : isPlainRead PlainReadTest.nestedReadCte = True
nestedReadIsPlain = Refl

0 deepUnionAndMarkIsPlain : isPlainRead PlainReadTest.deepUnionAndMark = True
deepUnionAndMarkIsPlain = Refl

||| Control: a SplitFill built directly over a SELECT with nested read-only CTEs elaborates.
nestedSplitFill : SplitFill NoBodies 1
nestedSplitFill = MkSplitFill nestedReadCte (Planned noAdvice ()) Refl (FZ ::: [])

||| Control: a SplitFill built directly over a union + mark SELECT with nested read-only CTEs elaborates.
deepUnionSplitFill : SplitFill NoBodies 1
deepUnionSplitFill = MkSplitFill deepUnionAndMark (Planned noAdvice ()) Refl (FZ ::: [])

topLockStmt : SelectStmt 1
topLockStmt =
  MkSelectStmt [lockCte]
    (BodySingle (MkSelectCore SelectAll (oneLit ::: []) [FromCte q1 q1] NoWhere [] NoHaving))
    [] NoLimit NoOffset

nestedLockInCte : SelectStmt 1
nestedLockInCte =
  MkSelectStmt [MkCte q2 [] CteMaterialized (BodySelect topLockStmt)]
    (BodySingle (MkSelectCore SelectAll (oneLit ::: []) [FromCte q2 q2] NoWhere [] NoHaving))
    [] NoLimit NoOffset

nestedLockInSubquery : SelectStmt 1
nestedLockInSubquery =
  MkSelectStmt []
    (BodySingle (MkSelectCore SelectAll (oneLit ::: []) [FromSubquery NonLateral topLockStmt q2] NoWhere [] NoHaving))
    [] NoLimit NoOffset

nestedLockInExists : SelectStmt 1
nestedLockInExists =
  MkSelectStmt []
    (BodySingle (MkSelectCore SelectAll (oneLit ::: []) [FromTable dummyTable a0]
      (WhereExpr (ExistsIn topLockStmt ::: [])) [] NoHaving))
    [] NoLimit NoOffset

nestedLockInNotExists : SelectStmt 1
nestedLockInNotExists =
  MkSelectStmt []
    (BodySingle (MkSelectCore SelectAll (oneLit ::: []) [FromTable dummyTable a0]
      (WhereExpr (NotExistsIn topLockStmt ::: [])) [] NoHaving))
    [] NoLimit NoOffset

nestedLockInMark : SelectStmt 1
nestedLockInMark =
  MkSelectStmt []
    (BodySingle (MkSelectCore SelectAll (SelectTerm (ItemMark topLockStmt) (Labelled c0) ::: [])
      [FromTable dummyTable a0] NoWhere [] NoHaving))
    [] NoLimit NoOffset

nestedLockInArraySubquery : SelectStmt 1
nestedLockInArraySubquery =
  MkSelectStmt []
    (BodySingle (MkSelectCore SelectAll (SelectExpr (EArraySubquery topLockStmt) (Labelled c0) ::: [])
      [FromTable dummyTable a0] NoWhere [] NoHaving))
    [] NoLimit NoOffset

nestedInsertInCte : SelectStmt 1
nestedInsertInCte =
  let inner = MkSelectStmt [insertCte]
                (BodySingle (MkSelectCore SelectAll (oneLit ::: []) [FromCte q1 q1] NoWhere [] NoHaving))
                [] NoLimit NoOffset
   in MkSelectStmt [MkCte q2 [] CteMaterialized (BodySelect inner)]
        (BodySingle (MkSelectCore SelectAll (oneLit ::: []) [FromCte q2 q2] NoWhere [] NoHaving))
        [] NoLimit NoOffset

0 rejectsRowLocksAtEveryDepth :
  ( isPlainRead PlainReadTest.topLockStmt = False
  , isPlainRead PlainReadTest.nestedLockInCte = False
  , isPlainRead PlainReadTest.nestedLockInSubquery = False
  , isPlainRead PlainReadTest.nestedLockInExists = False
  , isPlainRead PlainReadTest.nestedLockInNotExists = False
  , isPlainRead PlainReadTest.nestedLockInMark = False
  , isPlainRead PlainReadTest.nestedLockInArraySubquery = False )
rejectsRowLocksAtEveryDepth = (Refl, Refl, Refl, Refl, Refl, Refl, Refl)

0 rejectsDmlCtes :
  ( plainCte PlainReadTest.insertCte = False
  , plainCte PlainReadTest.updateCte = False
  , plainCte PlainReadTest.deleteCte = False
  , isPlainRead PlainReadTest.nestedInsertInCte = False )
rejectsDmlCtes = (Refl, Refl, Refl, Refl)

failing "Mismatch between: True and False"
  lockCteInSplitFill : SplitFill NoBodies 1
  lockCteInSplitFill = MkSplitFill nestedLockInCte (Planned noAdvice ()) Refl (FZ ::: [])

failing "Mismatch between: True and False"
  lockSubqueryInSplitFill : SplitFill NoBodies 1
  lockSubqueryInSplitFill = MkSplitFill nestedLockInSubquery (Planned noAdvice ()) Refl (FZ ::: [])

failing "Mismatch between: True and False"
  dmlCteInSplitFill : SplitFill NoBodies 1
  dmlCteInSplitFill = MkSplitFill nestedInsertInCte (Planned noAdvice ()) Refl (FZ ::: [])
