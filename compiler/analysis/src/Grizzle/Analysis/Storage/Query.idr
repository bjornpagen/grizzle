||| The queries a write function runs for its maintenance and its checks, as closed relational terms the lowering
||| plans like any read: a stored relation's delta (`instantiate`), and a checked denial constraint's consolidated
||| violations (`consolidatedViolation`): every telescoped term of its delta, weights summed per row, the rows of
||| positive weight. A delta leaf reads the write's captured changes, `dp_<n>` (weight +1) and `dm_<n>` (weight -1), by
||| the write function's numbering of the relations it writes (`DeltaNumbering`).
|||
||| First run (research/NEXT/E2E-SLICE.md): storage decides no stored relation and Check.Schema refuses every
||| constraint checked on the delta, so no maintenance action or delta check reaches the lowering. Reaching either here
||| is the engine's bug, an internal error, never a silently missing check. The terms are built from the definitions'
||| `Rel` with the real decision, 15-16 Dec.
module Grizzle.Analysis.Storage.Query

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Logical.Rel
import Grizzle.Analysis.Delta.Shape
import Grizzle.Analysis.Delta.Term

%default total

||| A closed relational term (it reads no binding and no correlated row from outside) and its heading.
public export
record ClosedQuery where
  constructor MkClosedQuery
  heading : Heading
  query : Rel [] [] heading

||| The write function's numbering of the relations it writes or maintains: relation `n`'s captured changes are read
||| as `dp_<n>` and `dm_<n>`.
public export
record DeltaNumbering where
  constructor MkDeltaNumbering
  numbers : List (QualName, Bits32)

||| A stored relation's delta in one write: its terms instantiated over the write's captures, with a weight column.
export
instantiate : DeltaNumbering -> QualName -> MultiplicityRep -> OpShape -> Delta -> Either Ice ClosedQuery
instantiate _ rel _ _ _ =
  Left (MkIce ("maintenance of " ++ rel.name ++ " reached the lowering, but the first run's storage stores nothing"))

||| A checked denial constraint's violations in one write: its delta's terms, consolidated, the rows of positive weight.
export
consolidatedViolation : DeltaNumbering -> DeclPath -> OpShape -> Delta -> Either Ice ClosedQuery
consolidatedViolation _ constraint _ _ =
  Left (MkIce ("the delta check of " ++ constraint.declName.name
               ++ " reached the lowering, but the first run refuses every constraint checked on the delta"))
