||| A statement's rows are a set without DISTINCT (Plan.Node's SetRows) only under Analysis.Closure's proof that its
||| output holds a key of its region (RowsAreDistinct's UniqueOutput): a set a rule that aggregates binds, with no such
||| proof, is planned DedupedRows, its statement removing duplicates, so the aggregate counts each of its rows once.
module SetRowsUnwritable

import Grizzle.Types
import Grizzle.Logical.Rel
import Grizzle.Plan.Node

%default total

-- The control: a statement removing duplicates itself needs no proof.
deduped : RowsDistinct {r} q DedupedRows
deduped = RowsDeduped

-- A set without DISTINCT and no key proof.
failing "Mismatch between: DedupedRows and SetRows."
  unproved : RowsDistinct {r} q SetRows
  unproved = RowsDeduped
