module Grizzle.Ddl.Rank

-- A rank index's objects (Sql.Rank): its node table, filled in the transaction that creates it from every row of the
-- table it ranks, and its functions, each content-named in the installation's internals schema by the index it keeps.

import Data.List
import Data.List1
import Data.Nat
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.Print
import Grizzle.Sql.Rank
import Grizzle.Sql.RankName
import Grizzle.Ddl.Role
import Grizzle.Ddl.Function
import Grizzle.Ddl.Object

%default total

ice : Fault -> Outcome a
ice f = Internal (MkIce InDdlObjects f)

-- The node table's columns, in its order: the scope's, the level, the fence (the order's), the count.
nodeColumns : RankShape -> NonEmpty (SqlIdent, SqlType)
nodeColumns sh =
  let scope = map (\c => (c.name, c.type)) sh.scope
      fence = map (\c => (c.name, c.type)) (forget sh.order)
      level = (spell (Fixed RankLevel), TyBuiltin TInt2)
      count = (spell (Fixed RankCount), TyBuiltin TInt8)
  in case scope of
       [] => MkNonEmpty level (fence ++ [count])
       (s :: ss) => MkNonEmpty s (ss ++ [level] ++ fence ++ [count])

-- The node table's key: the scope's columns, the level, the fence.
nodeKey : RankShape -> NonEmpty SqlIdent
nodeKey sh =
  let level = spell (Fixed RankLevel)
      fence = map (.name) (forget sh.order)
  in case map (.name) sh.scope of
       [] => MkNonEmpty level fence
       (s :: ss) => MkNonEmpty s (ss ++ [level] ++ fence)

-- The fill: every row of the table, numbered within its scope in the order both ways (`a` from its first row, `d`
-- from its last), crossed with the fill's levels (Sql.Rank.fillLevels: each level's group and the rows a scope must
-- hold past for it to stand), a fence wherever a row starts a group of a level its scope stands at, counting the rows
-- left in its group.
fill : RankShape -> SelectStmt 0
fill sh =
  let rows = spell (Alias 0)
      levels = spell (Alias 1)
      tbl = spell (Alias 2)
      a = spell (FenceColumn 0)
      d = spell (FenceColumn 1)
      lv = spell (FenceColumn 2)
      grp = spell (FenceColumn 3)
      past = spell (FenceColumn 4)
      lvs = fillLevels sh.caps
      inner : SelectStmt 0 = MkSelectStmt []
                (BodySingle (MkSelectCore SelectAll
                  (SelectExpr (numbered tbl SortAsc) (Labelled a) ::: (SelectExpr (numbered tbl SortDesc) (Labelled d)
                     :: map (\c => SelectExpr (ECol tbl c.name) (Labelled c.name)) (sh.scope ++ forget sh.order)))
                  [FromTable (Named sh.table) tbl] NoWhere [] NoHaving))
                [] NoLimit NoOffset
      arrays : NonEmpty (SqlExpr 0 NotNull) = MkNonEmpty (EArray (TyBuiltin TInt2) (map (\(l, _, _) => ELit (LitInt (natToInteger l))) lvs))
                 [ EArray (TyBuiltin TInt8) (map (\(_, g, _) => ELit (LitInt g)) lvs)
                 , EArray (TyBuiltin TInt8) (map (\(_, _, p) => ELit (LitInt p)) lvs) ]
      count : SqlExpr 0 NotNull = ECase (singleton (EBinOp OpLt (ECol rows d) (ECol levels grp), ECol rows d)) (ECol levels grp)
      items : List (SelectItem 0) = map (\c => SelectExpr (ECol rows c.name) DerivedLabel) sh.scope
                ++ [SelectExpr (ECol levels lv) DerivedLabel]
                ++ map (\c => SelectExpr (ECol rows c.name) DerivedLabel) (forget sh.order)
                ++ [SelectExpr count DerivedLabel]
      starts : SqlExpr 0 NotNull = EBinOp OpEq (EBinOp OpMod (EBinOp OpSub (ECol rows a) (ELit (LitInt 1))) (ECol levels grp)) (ELit (LitInt 0))
      stands : SqlExpr 0 NotNull = EBinOp OpGt (EBinOp OpSub (EBinOp OpAdd (ECol rows a) (ECol rows d)) (ELit (LitInt 1))) (ECol levels past)
  in MkSelectStmt []
       (BodySingle (MkSelectCore SelectAll
         (case items of
            (i :: is) => i ::: is
            [] => singleton SelectStar)
         [FromSubquery NonLateral inner rows, FromUnnest (toList1 arrays) levels (FnCols [lv, grp, past])]
         (WhereExpr (Holds starts ::: [Holds stands])) [] NoHaving))
       [] NoLimit NoOffset
  where
    toList1 : NonEmpty x -> List1 x
    toList1 (MkNonEmpty h t) = h ::: t
    orderOn : SqlIdent -> SortDir -> List1 (OrderItem 0)
    orderOn al dr = map (\c => MkOrderItem (ECol al c.name) dr) sh.order
    numbered : SqlIdent -> SortDir -> SqlExpr 0 NotNull
    numbered al dr = ERunning RunCount (map (\c => ECol al c.name) sh.scope) (orderOn al dr)

-- The node table's fill of its pages: its fillfactor (Sql.Rank.nodeFillFactor), at least 10 and below 100 by its
-- construction (a row of at least one column takes some of the page).
pagesOf : Nat -> Outcome PageFill
pagesOf n = case (isLTE 10 n, isLTE (S n) 100) of
  (Yes least, Yes below) => Done (FillTo n least below)
  _ => ice (Unadmitted (AdmittedWidth MColumn WholeInstallation))

-- A node table's column, NOT NULL under its place's name.
nodeColumnObj : (Nat, (SqlIdent, SqlType)) -> ColumnObj
nodeColumnObj (i, (n, ty)) = StoredColumn n ty (spell (LowerAlias (cast i))) Supplied

||| A rank index's node table: every column NOT NULL (named by its place: the table is internal, no refusal names one),
||| keyed by its scope, level and fence, its pages filled to Sql.Rank.nodeFillFactor so a count's update is
||| heap-only, and filled from every row of the table it ranks in the transaction that creates it.
export
rankTable : RankShape -> Outcome TableObj
rankTable sh with ((neLength (nodeKey sh) <= 32)) proof p
  _ | True =
    let cols = nodeColumns sh
        MkNonEmpty c0 cs = cols
        numbered : List (Nat, (SqlIdent, SqlType)) = zip (placesBelow (S (length cs))) (c0 :: cs)
    in case map nodeColumnObj numbered of
         (o :: os) => mapOutcome (MkTableObj sh.nodes Logged (MkNonEmpty o os) (rankKeyName sh, PlainKey (nodeKey sh) p) []
                              (FilledBy [sh.table] (fill sh))) (pagesOf (nodeFillFactor sh))
         [] => ice (WasEmpty (EmptyOf MColumn) WholeInstallation)
  _ | False = ice (Unadmitted (AdmittedWidth MKey WholeInstallation))
