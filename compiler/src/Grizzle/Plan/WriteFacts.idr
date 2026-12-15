||| The facts a write's planned statements read off Analysis.Catalogue's catalogue (catalogueOf), named here so the
||| planner states each once: each change statement's lock-group bindings and whether it writes one row, and which
||| parts a write function holds. Kept apart from Plan.Catalogue so the catalogue's names (its Access, RelRef, Atom)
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

||| A write function's statement parts, as its catalogue states them: what each of its split reads feeds, in the
||| function's order (split read n is entry n), and its change statements' facts (in order).
public export
record WriteParts where
  constructor MkWriteParts
  splitFeeds : List SplitFeeds
  changes : List ChangeFact

||| The changes a write reads stored rows for by split reads of their own, each with its split read's number.
export
changeSplitsOf : WriteParts -> List (Nat, Nat)
changeSplitsOf p = concatMap (\(n, f) => case f of { FeedsChange i => [(i, n)]; FillsLet _ => [] }) (zip [0 .. length p.splitFeeds] p.splitFeeds)

||| Each let's split read's number, the first let first.
export
letSplitsOf : WriteParts -> List Nat
letSplitsOf p = concatMap (\(n, f) => case f of { FillsLet _ => [n]; FeedsChange _ => [] }) (zip [0 .. length p.splitFeeds] p.splitFeeds)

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

||| The parts of a write function in the catalogue, by its path; Missing for a path the catalogue holds no write of.
export
writePartsOf : Catalogue -> DeclPath -> Lookup WriteParts
writePartsOf cat path = case findFirst (\p => p.path == path) cat.programs of
  Found (MkProgramFacts _ (WriteBody strata closing)) =>
    let bodies = neToList strata
        all = concatMap (\b => neToList b.statements) bodies ++ closing
        changes = filter (\s => not (isProbe s) && isWrite s) all in
    Found (MkWriteParts (concatMap (\b => map (.feeds) b.splitReads) bodies) (map changeFact changes))
  _ => Missing

