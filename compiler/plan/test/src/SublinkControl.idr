||| Compile-fail controls for bug class B10 (PLAN-FREEDOM): an EXISTS PostgreSQL could only run as a SubPlan per outer
||| row, with no advice to hold it, is not a program. pull_up_sublinks recurses only through AND, so an EXISTS stands only
||| as an AND-ed WHERE conjunct (Sql.Ast's Conjunct: Holds, ExistsIn, NotExistsIn), never inside an expression: under an
||| OR it is unwritable. The planner splits a disjunction of existence tests into disjoint arms instead (Plan.Rel). The
||| block must fail to type-check with the error it names, beside its control, the same program without the bug, which
||| elaborates; the Idris gate builds this module.
module SublinkControl

import Data.List1
import Grizzle.Sql.Ast

%default total

||| A WHERE holding a condition and an EXISTS, AND-ed: the form PostgreSQL pulls up into a semijoin.
public export
existsAnded : SqlExpr p NotNull -> SelectStmt p -> WhereClause p
existsAnded x q = WhereExpr (Holds x ::: [ExistsIn q])

-- bug B10 (control existsAnded): an EXISTS under an OR, which PostgreSQL leaves a SubPlan run per outer row with no advice
failing "Mismatch between: Conjunct p and SqlExpr p NotNull."
  existsUnderOr : SqlExpr p NotNull -> SelectStmt p -> WhereClause p
  existsUnderOr x q = WhereExpr (Holds (EBinOp OpOr x (ExistsIn q)) ::: [])
