||| A position attribute as the compiler holds it: the relation's natural attribute that the insert adding a tuple
||| stamps one past its group's greatest, the group being the primary key's attributes before it. Every column is
||| named by its index in the relation's heading and carries its type, so a stamp cannot read a column the heading
||| lacks. A relation has at most one: the position is its primary key's last attribute.
|||
||| The stamp of an inserted row is `top + 1 + ordinal`: `top` is the greatest position its group holds before the
||| statement, -1 for an empty group (`groupTop`, one backward probe of the primary key's index, since the key leads with
||| the group and ends with the position), and `ordinal` is the row's index, from 0, among the statement's rows of its
||| group. Two writers stamping one group must not read the same `top`. The insert that stamps takes its group's lock
||| before it reads `top`, and a writer that finds the group locked waits for its commit, so the second reads the first's
||| rows.
module Grizzle.Logical.Position

import Decidable.Equality
import Data.List
import Data.List1
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Sql.Ast
import Grizzle.Name
import Grizzle.Logical.Expr
import Grizzle.Logical.Sql

%default total

||| A column of a heading: its name, and its index at its type.
public export
data HeadingCol : Heading -> Type where
  MkHeadingCol : (name : String) -> (tp : ScalarTy) -> ColIx h tp -> HeadingCol h

colName : HeadingCol h -> String
colName (MkHeadingCol n _ _) = n

||| How a migration numbers a group's stored tuples: none may share a group, or ascending by a column.
public export
data ColumnOrder : Heading -> Type where
  Unordered : ColumnOrder h
  OrderedBy : HeadingCol h -> ColumnOrder h

||| A relation's position: its column (a natural), its group's columns in key order, the order a migration numbers
||| stored tuples by, and its `writing` node. Built only by `positionColumn`.
export
record PositionColumn (h : Heading) where
  constructor MkPositionColumn
  positionName : String
  positionCol : ColIx h TyNatural
  groupCols : NonEmpty (HeadingCol h)
  columnOrder : ColumnOrder h
  positionAt : JsonPath

||| A base relation's position: none, or its one position column.
public export
data Positioning : Heading -> Type where
  Unpositioned : Positioning h
  Positioned : PositionColumn h -> Positioning h

export
positionOf : PositionColumn h -> ColIx h TyNatural
positionOf = (.positionCol)

export
groupOf : PositionColumn h -> NonEmpty (HeadingCol h)
groupOf = (.groupCols)

export
orderOf : PositionColumn h -> ColumnOrder h
orderOf = (.columnOrder)

-- A column of the heading by name, or the checker's own bug.
colNamed : (h : Heading) -> String -> Outcome (HeadingCol h)
colNamed h n = case lookupColNamed h n of
  ColFound tp c => Done (MkHeadingCol n tp c)
  ColMissing => Internal (MkIce InLogicalPosition (Missed (LookupMember MAttribute (SubjectRelation h.relation))))

||| A position attribute the checker admitted, its columns found in the relation's heading: the position at natural,
||| its group and its order. A name the heading lacks, or a position of another type, is the checker's own bug.
export
positionColumn : (h : Heading) -> (attribute : String) -> (group : NonEmpty String) -> (orderedBy : List String)
              -> (at : JsonPath) -> Outcome (PositionColumn h)
positionColumn h attribute (MkNonEmpty g gs) orderedBy at =
  andThen (colNamed h attribute) (\(MkHeadingCol _ tp c) => case decEq tp TyNatural of
    Yes Refl =>
      andThen (both (colNamed h g) (gatherAll (colNamed h) gs)) (\(g', gs') =>
        mapOutcome (\o => MkPositionColumn attribute c (MkNonEmpty g' gs') o at) (order orderedBy))
    No _ => Internal (MkIce InLogicalPosition (Unadmitted (AdmittedRole MColumn (SubjectRelation h.relation)))))
  where
    order : List String -> Outcome (ColumnOrder h)
    order [] = Done Unordered
    order (b :: _) = mapOutcome OrderedBy (colNamed h b)

------------------------------------------------------------------------------------------------------------------------
-- The stamp
------------------------------------------------------------------------------------------------------------------------

||| The greatest position a group holds before the statement, -1 for an empty group, as a one-row SELECT labelled
||| `label`: `SELECT COALESCE(max(position), -1) FROM table AS alias WHERE group1 = value1 AND ...`. `value` gives
||| each group column's value (the inserted row's), by the column. The primary key leads with the group and ends with
||| the position, so PostgreSQL answers the max by one backward probe of its index (MinMaxAgg).
export
groupTop : CatalogRender -> (h : Heading) -> PositionColumn h -> (alias : SqlIdent) -> (label : SqlIdent)
        -> (value : HeadingCol h -> SqlExpr 0 NotNull) -> SelectStmt 0
groupTop cat h p alias label value =
  let col = \c => ECol alias (catAttribute cat (colName c))
      eqs = neMap (\c => EBinOp OpEq (col c) (value c)) p.groupCols
      top = ECoalesce (EAggNullable (AggUnary AggMax AggAll (ECol alias (catAttribute cat p.positionName)) []))
                      (ECast (ELit (LitInt (-1))) (TyBuiltin TInt8)) in
  MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (singleton (SelectExpr top (Labelled label)))
      [FromTable (catTable cat (relation h)) alias] (WhereExpr (conj eqs)) [] NoHaving)) [] NoLimit NoOffset
  where
    conj : NonEmpty (SqlExpr 0 NotNull) -> SqlExpr 0 NotNull
    conj (MkNonEmpty x xs) = foldl (EBinOp OpAnd) x xs

||| An inserted row's position: its group's top before the statement, plus one, plus its ordinal (from 0) among the
||| statement's rows of its group.
export
stamp : (top : SqlExpr 0 NotNull) -> (ordinal : SqlExpr 0 NotNull) -> SqlExpr 0 NotNull
stamp top ordinal = EBinOp OpAdd (EBinOp OpAdd top (ELit (LitInt 1))) ordinal
