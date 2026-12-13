||| A statement's plan and its printed form, each indexed by the term it plans: `selectPlan` alone makes a `PlanEntry`
||| (from the term's `Problem`, Plan.Rel's `problemOf`), and `projectPlan` alone makes a `Stmt` (from a `PlanEntry`), so
||| the text of a planned statement is always the projection of a plan chosen for that term. A statement's parameter
||| types come from its parameters and its columns from its heading, both derived where the problem was made.
module Grizzle.Plan.Entry

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.Advice
import Grizzle.Sql.Print
import Grizzle.Sql.Prepared
import Grizzle.Logical.Rel
import Grizzle.Logical.Write
import Grizzle.Plan.Node
import Grizzle.Plan.Select
import Grizzle.Plan.Rel
import Grizzle.Plan.Project
import Grizzle.Plan.Summary

%default total

||| The chosen plan of term `q` over parameters `ps`, its rows in order `ord`, a `rk`.
export
data PlanEntry : (0 ps : List ParamSpec) -> (0 q : Rel [] [] h) -> (0 ord : OrderReq h) -> (0 rk : RowsKind) -> Type where
  MkPlanEntry : {0 h : Heading} -> {0 ps : List ParamSpec} -> {0 q : Rel [] [] h} -> {0 ord : OrderReq h} -> {0 rk : RowsKind}
             -> (paramTypes : List SqlType) -> (columns : List Column) -> (chosen : ChosenPlan h) -> PlanEntry {h} ps q ord rk

||| The plan itself: its join plans, bound, order and cost.
export
entryChosen : {0 h : Heading} -> {0 ps : List ParamSpec} -> {0 q : Rel [] [] h} -> {0 ord : OrderReq h} -> {0 rk : RowsKind}
  -> PlanEntry {h} ps q ord rk -> ChosenPlan h
entryChosen (MkPlanEntry _ _ c) = c

||| Choose the plan of a problem: DPhyp's cheapest candidate per region, validated against its region
||| (Plan.Select.chooseStatement).
export
selectPlan : {0 h : Heading} -> {0 ps : List ParamSpec} -> {0 q : Rel [] [] h} -> {0 ord : OrderReq h} -> {0 rk : RowsKind}
  -> Problem {h} ps q ord rk -> Either PlanRefusal (PlanEntry {h} ps q ord rk)
selectPlan p =
  case chooseStatement (problemJoins p) (problemSql p) (rewrite problemKind p in problemDistinct p) of
    Left why => Left why
    Right e => Right (MkPlanEntry (problemParamTypes p) (problemColumns p) (replace {p = ChosenPlan} (problemOut p) e))

||| A planned statement of term `q`: its text and complete advice printed from one walk of its plan, its parameter
||| types and its columns. Made only by `projectPlan`.
export
data Stmt : (0 ps : List ParamSpec) -> (0 q : Rel [] [] h) -> (0 ord : OrderReq h) -> (0 rk : RowsKind) -> Type where
  MkStmt : {0 h : Heading} -> {0 ps : List ParamSpec} -> {0 q : Rel [] [] h} -> {0 ord : OrderReq h} -> {0 rk : RowsKind}
        -> Prepared -> PlanSummary -> Stmt {h} ps q ord rk

||| Print a plan as its statement. A fault here is an internal compiler error: the plan was validated against the
||| region it prints.
export
projectPlan : PlanEntry ps q ord rk -> Outcome (Stmt ps q ord rk)
projectPlan (MkPlanEntry ts cs e) = case projectChosen e of
  Right (s, a) => Done (MkStmt (MkPrepared (printSelect s) a ts cs) (planSummary e))
  Left (Refusing rs) => Refused rs
  Left (Failing ice) => Internal ice

||| The statement as the extended protocol sends it.
export
stmtPrepared : Stmt ps q ord rk -> Prepared
stmtPrepared (MkStmt p _) = p

||| The plan report of a statement: its plan, bound, order and cost.
export
stmtSummary : Stmt ps q ord rk -> PlanSummary
stmtSummary (MkStmt _ m) = m

||| The only text of a planned statement.
export
printStmt : Stmt ps q ord rk -> String
printStmt (MkStmt p _) = p.text

||| A plan's query and advice unprinted, for a statement that embeds it (a write function's body, a data-changing
||| statement): its parameters spelled by the problem's StatementSpelling.
export
entryQuery : PlanEntry ps q ord rk -> Outcome (SelectStmt, Advice)
entryQuery (MkPlanEntry _ _ e) = case projectChosen e of
  Right sa => Done sa
  Left (Refusing rs) => Refused rs
  Left (Failing ice) => Internal ice
