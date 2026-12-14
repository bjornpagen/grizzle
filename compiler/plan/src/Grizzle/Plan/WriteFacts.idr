||| The facts a write's planned statements read off Analysis.Catalogue's catalogue (catalogueOf), named here so the
||| planner states each once: each change statement's lock-group bindings and whether it writes one row, and which
||| stages a write function holds. Kept apart from Plan.Catalogue so the catalogue's names (its Access, RelRef, Atom)
||| never meet the planner's.
module Grizzle.Plan.WriteFacts

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Analysis.Catalogue

%default total

||| One change statement's facts: the lock groups its target access binds, and whether it writes one row.
public export
record ChangeFact where
  constructor MkChangeFact
  binds : List GroupBinding
  oneRow : Bool

||| A write function's statement stages, as its catalogue states them: its split reads, its change statements' facts
||| (in order), whether it reads back, and how many commit-time probe statements it runs.
public export
record WriteStages where
  constructor MkWriteStages
  splitReads : Nat
  changes : List ChangeFact
  readsBack : Bool
  commitProbes : Nat

-- A statement's first access is its target: a change's write, or a probe's read.
isProbe : Statement -> Bool
isProbe (MkStatement (MkNonEmpty a _)) = case a.origin of
  CheckAccess _ _ => True
  ProgramAccess => False

isWrite : Statement -> Bool
isWrite (MkStatement (MkNonEmpty a _)) = opWrites a.op

changeFact : Statement -> ChangeFact
changeFact (MkStatement (MkNonEmpty a _)) = MkChangeFact a.binds (case a.op of
  Ins OneRow _ => True
  KeyUpd OneRow _ _ _ => True
  KeyDel OneRow => True
  _ => False)

||| The stages of a write function in the catalogue, by its path; Missing for a path the catalogue holds no write of.
export
writeStagesOf : Catalogue -> DeclPath -> Lookup WriteStages
writeStagesOf cat path = case findFirst (\p => p.path == path) cat.programs of
  Found (MkProgramFacts _ (WriteBody splits stmts)) =>
    let all = neToList stmts
        changes = filter (\s => not (isProbe s) && isWrite s) all
        probes = filter isProbe all
        backs = minus (length all) (length changes + length probes) in
    Found (MkWriteStages (length splits) (map changeFact changes) (backs > 0) (length probes))
  _ => Missing

||| A constraint's identity as the catalogue names it.
export
constraintRefFor : DeclPath -> ConstraintRef
constraintRefFor = constraintRefOf
