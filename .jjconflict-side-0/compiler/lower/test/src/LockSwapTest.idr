||| A write function's lock statement belongs to its own program (lane N-EMIT, Bjorn's correction to Lower.Write): its
||| proof is indexed by the installation's robust plan and the write's own path (Analysis.LockId's InstallationLocks), so
||| two writes of one principal and one shape lock as their own plan orders, and one's lock statement put in the other's
||| function does not type-check. Checked at compile time: this module builds only while the swap is ill-typed.
module LockSwapTest

import Grizzle.Lower.Locks
import Grizzle.Types
import Grizzle.TypeSpelling
import Grizzle.Base.Prelude
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.Robust
import Grizzle.Analysis.LockId

%default total

addA : DeclPath
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
addA = MkDeclPath DeclUpdateProgram (MkQualName (MkSchemaName "Shop") (userNameLit "addProducts"))

addB : DeclPath
addB = MkDeclPath DeclUpdateProgram (MkQualName (MkSchemaName "Shop") (userNameLit "addMoreProducts"))
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
addA = MkDeclPath DeclUpdateProgram (MkQualName (MkSchemaName "Shop") "addProducts")

addB : DeclPath
addB = MkDeclPath DeclUpdateProgram (MkQualName (MkSchemaName "Shop") "addMoreProducts")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| A lock statement of a write's own path is its function body's.
ownLock : {cat : Catalogue} -> (rp : RobustPlan cat) -> LockStatement (installationEvidence rp) addA
       -> FnBody (installationEvidence rp) addA 0
ownLock rp l = MkFnBody [] [] [] [] [] l [] [] (ReturnsOut [])

failing "Mismatch between: addA and addB"
  ||| Another write's lock statement in this write's function: refused by the type checker.
  swapped : {cat : Catalogue} -> (rp : RobustPlan cat) -> LockStatement (installationEvidence rp) addA
         -> FnBody (installationEvidence rp) addB 0
  swapped rp l = MkFnBody [] [] [] [] [] l [] [] (ReturnsOut [])

failing "Mismatch"
  ||| A lock statement of another robust plan's (another catalogue's) proof: refused too.
  otherPlan : {cat : Catalogue} -> (rp, rq : RobustPlan cat) -> LockStatement (installationEvidence rq) addA
           -> FnBody (installationEvidence rp) addA 0
  otherPlan rp rq l = MkFnBody [] [] [] [] [] l [] [] (ReturnsOut [])

-- A lock key is its group key's slot types and a term at each (Analysis.Catalogue's GroupKey over KeyTuple), so a key of
-- another arity than its slots (whose unframed fixed-width parts would hash into another lock id) is unwritable.
oneSlotKey : GroupKey
oneSlotKey = MkGroupKey (MkNonEmpty SpellInt8 []) (KeyParam "org" :& KNil)

-- bug B19 (control oneSlotKey): a lock key of two terms bound at a group key of one slot
failing "Mismatch between: [?t] and []."
  twoTermsOneSlot : GroupKey
  twoTermsOneSlot = MkGroupKey (MkNonEmpty SpellInt8 []) (KeyParam "org" :& KeyParam "team" :& KNil)

main : IO ()
main = putStrLn "grizzle-lower-locks: a write's lock statement is its own program's (2 swaps and a key of the wrong arity refused at compile time)"
