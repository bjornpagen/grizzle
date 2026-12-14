||| A write function's lock statement belongs to its own program (lane N-EMIT, Bjorn's correction to Lower.Write): its
||| proof is indexed by the installation's robust plan and the write's own path (Analysis.LockId's InstallationLocks), so
||| two writes of one principal and one shape lock as their own plan orders, and one's lock statement put in the other's
||| function does not type-check. Checked at compile time: this module builds only while the swap is ill-typed.
module LockSwapTest

import Grizzle.Types
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.Robust
import Grizzle.Analysis.LockId

%default total

addA : DeclPath
addA = MkDeclPath DeclUpdateProgram (MkQualName (MkSchemaName "Shop") "addProducts")

addB : DeclPath
addB = MkDeclPath DeclUpdateProgram (MkQualName (MkSchemaName "Shop") "addMoreProducts")

||| A lock statement of a write's own path is its function body's.
ownLock : {cat : Catalogue} -> (rp : RobustPlan cat) -> LockStatement (InstallationLocks rp) addA
       -> FnBody (InstallationLocks rp) addA
ownLock rp l = MkFnBody [] [] [] l [] [] ReturnsNothing

failing "Mismatch between: addA and addB"
  ||| Another write's lock statement in this write's function: refused by the type checker.
  swapped : {cat : Catalogue} -> (rp : RobustPlan cat) -> LockStatement (InstallationLocks rp) addA
         -> FnBody (InstallationLocks rp) addB
  swapped rp l = MkFnBody [] [] [] l [] [] ReturnsNothing

failing "Mismatch"
  ||| A lock statement of another robust plan's (another catalogue's) proof: refused too.
  otherPlan : {cat : Catalogue} -> (rp, rq : RobustPlan cat) -> LockStatement (InstallationLocks rq) addA
           -> FnBody (InstallationLocks rp) addA
  otherPlan rp rq l = MkFnBody [] [] [] l [] [] ReturnsNothing

main : IO ()
main = putStrLn "grizzle-lower-locks: a write's lock statement is its own program's (2 swaps refused at compile time)"
