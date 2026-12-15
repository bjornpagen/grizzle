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
data HeadingCol : (Heading r) -> Type where
  MkHeadingCol : (name : IdentName) -> (tp : (ScalarTy r)) -> ColIx {r} h tp -> HeadingCol h

colName : HeadingCol {r} h -> IdentName
colName (MkHeadingCol n _ _) = n

||| How a migration numbers a group's stored tuples: none may share a group, or ascending by a column.
public export
data ColumnOrder : (Heading r) -> Type where
  Unordered : ColumnOrder {r} h
  OrderedBy : HeadingCol {r} h -> ColumnOrder h

||| A relation's position: its column (a natural), its group's columns in key order, the order a migration numbers
||| stored tuples by, and its `writing` node. Built only by `positionColumn`.
export
record PositionColumn {0 r : Roster} (h : (Heading r)) where
  constructor MkPositionColumn
  positionName : IdentName
  positionCol : ColIx {r} h TyNatural
  groupCols : NonEmpty (HeadingCol {r} h)
  columnOrder : ColumnOrder {r} h
  positionAt : JsonPath

||| A base relation's position: none, or its one position column.
public export
data Positioning : (Heading r) -> Type where
  Unpositioned : Positioning {r} h
  Positioned : PositionColumn {r} h -> Positioning h

export
positionOf : PositionColumn {r} h -> ColIx h TyNatural
positionOf = (.positionCol)

export
groupOf : PositionColumn {r} h -> NonEmpty (HeadingCol h)
groupOf = (.groupCols)

export
orderOf : PositionColumn {r} h -> ColumnOrder h
orderOf = (.columnOrder)

-- A column of the heading by name, or the checker's own bug.
colNamed : (h : (Heading r)) -> IdentName -> Outcome (HeadingCol {r} h)
colNamed h n = case lookupColNamed h (Authored n) of
  ColFound tp c => Done (MkHeadingCol n tp c)
  ColMissing => Internal (MkIce InLogicalPosition (Missed (LookupMember MAttribute WholeInstallation)))

||| A position attribute the checker admitted, its columns found in the relation's heading: the position at natural,
||| its group and its order. A name the heading lacks, or a position of another type, is the checker's own bug.
export
positionColumn : (h : (Heading r)) -> (attribute : IdentName) -> (group : NonEmpty IdentName) -> (orderedBy : List IdentName)
              -> (at : JsonPath) -> Outcome (PositionColumn h)
positionColumn h attribute (MkNonEmpty g gs) orderedBy at =
  andThen (colNamed h attribute) (\(MkHeadingCol _ tp c) => case decEq tp TyNatural of
    Yes Refl =>
      andThen (both (colNamed h g) (gatherAll (colNamed h) gs)) (\(g', gs') =>
        mapOutcome (\o => MkPositionColumn attribute c (MkNonEmpty g' gs') o at) (order orderedBy))
    No _ => Internal (MkIce InLogicalPosition (Unadmitted (AdmittedRole MColumn WholeInstallation))))
  where
    order : List IdentName -> Outcome (ColumnOrder {r} h)
    order [] = Done Unordered
    order (b :: _) = mapOutcome OrderedBy (colNamed h b)

------------------------------------------------------------------------------------------------------------------------
-- The stamp
------------------------------------------------------------------------------------------------------------------------


||| An inserted row's position: its group's top before the statement, plus one, plus its ordinal (from 0) among the
||| statement's rows of its group.
export
stamp : (top : SqlExpr 0 NotNull) -> (ordinal : SqlExpr 0 NotNull) -> SqlExpr 0 NotNull
stamp top ordinal = EBinOp OpAdd (EBinOp OpAdd top (ELit (LitInt 1))) ordinal
