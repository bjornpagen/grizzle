||| The typed sum cell's unwritable programs (lane N-SUMS): each block states a sum bug and is refused by the type checker.
module SumCellUnwritable

import Grizzle.Base.Prelude
import Grizzle.Roster
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Sql.Ast
import Grizzle.Logical.SumCell

%default total

||| Control: a field read through an arm's slot, the only arm that holds fields.
export
fieldOfSlot : {0 r : Roster} -> SumCell r -> ArmSlot r -> SqlExpr 0 NotNull -> Outcome (SqlExpr 0 NotNull)
fieldOfSlot c s x = fieldSql c s x (const True)

-- bug S01 (control fieldOfSlot): v1's cell held an absent arm as NULLs, and a field read from it answered NULL; here a
-- fieldless arm has no slot, so a field read from one is not written.
failing "Mismatch between: ArmCell ?r and ArmSlot r"
  fieldOfFieldless : {0 r : Roster} -> SumCell r -> ArmTag -> SqlExpr 0 NotNull -> Outcome (SqlExpr 0 NotNull)
  fieldOfFieldless c t x = fieldSql c (Fieldless t) x (const True)
