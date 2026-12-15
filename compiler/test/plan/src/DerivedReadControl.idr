||| Compile-fail control for bug class B40 (DERIVED-AS-TABLE: a read of a derived relation printed as a read of a table
||| no DDL creates, `FROM "Shop"."Reviewer"` with an index plan naming `Reviewer__pkey`). A derived relation's reference is
||| a DerivedRef and a table read holds a RelRef, so the planner cannot be given a derived relation as a table: it reads
||| one only through its definition (Check.Program places its definition's arms into the reading rule). The block must fail to
||| type-check with the error it names, beside its control, the same program without the bug, which elaborates; the
||| Idris gate builds this module.
module DerivedReadControl

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Roster
import Grizzle.Name
import Grizzle.Logical.Rel
import Grizzle.Plan.Rel

%default total

||| A table's reference read as a table.
tableAsTable : RelRef {r} h -> AtomRead r
tableAsTable ref = TableRead ref

-- bug B40 (control tableAsTable): a derived relation's reference read as a table's, so the statement reads a table no DDL creates
failing "Mismatch between: DerivedRef h and RelRef ?hd."
  derivedAsTable : DerivedRef {r} h -> AtomRead r
  derivedAsTable ref = TableRead ref
