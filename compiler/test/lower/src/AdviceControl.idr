||| Compile-fail controls for bug class B10 at the lowered level (PLAN-FREEDOM: a statement prepared without the advice
||| of its plan, so PostgreSQL plans it freely): a prepared statement under the installation's evidence
||| (Lower.Locks.installationEvidence, the evidence every program leaving the compiler is typed by) holds its plan's
||| advice only, by the witness the planner's projection minted (Plan.Dml.PlanAdvised); and a statement typed by any
||| other evidence, one whose advice proof is trivial, is no statement of the installation's. Each block must fail to
||| type-check with the error it names, beside its control, the same program without the bug, which elaborates; the
||| Idris gate builds this module.
module AdviceControl

import Data.Vect
import Grizzle.Types
import Grizzle.Sql.Ast
import Grizzle.Sql.Advice
import Grizzle.Sql.PlPgSql
import Grizzle.Program
import Grizzle.Plan.Dml
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.Robust
import Grizzle.Lower.Locks

%default total

||| A read prepared from the SELECT its plan printed (Plan.Dml.projectSelect): its advice is that plan's.
advisedPrepared : {0 cat : Catalogue} -> {0 rp : RobustPlan cat} -> PrintedSelect 0 -> Stmt (installationEvidence rp)
advisedPrepared p = mkStmt p.statement (Planned p.advice p.advised) [] []

-- bug B10 (control advisedPrepared): a prepared statement of the installation given advice of no plan (here none), so PostgreSQL plans it freely
failing "Mismatch between: () and PlanAdvised"
  unadvisedPrepared : {0 cat : Catalogue} -> {0 rp : RobustPlan cat} -> SelectStmt 0 -> Stmt (installationEvidence rp)
  unadvisedPrepared q = mkStmt q (Planned noAdvice ()) [] []

||| Evidence whose every proof is trivial: what a caller would pick to pass free advice.
trivialEvidence : Evidence
trivialEvidence = MkEvidence (\_, _, _ => ()) (\_, _ => ())

||| A statement of the installation's evidence stays one.
installationStmt : {0 cat : Catalogue} -> {0 rp : RobustPlan cat} -> Stmt (installationEvidence rp) -> Stmt (installationEvidence rp)
installationStmt s = s

-- bug B10 (control installationStmt): a statement typed by trivial evidence passed where the installation's is due, so free advice would reach the runtime
failing "Mismatch between: () and PlanAdvised _ _."
  smuggled : {0 cat : Catalogue} -> {0 rp : RobustPlan cat} -> Stmt AdviceControl.trivialEvidence -> Stmt (installationEvidence rp)
  smuggled s = s
