||| Compile-fail control for bug class B06 (FALLBACK: a lookup that answers a guess on a miss), its row-term instance:
||| a computed key's spelling over an insert's written columns looked each stored column up by name and, for a name the
||| written columns did not hold, printed it as a bare unqualified column (`EUnqualCol n`), an SQL text naming whatever
||| relation PostgreSQL resolved it against. A row term's column speller now answers an Outcome
||| (Check.Schema.Computed.computedSqlOver, Logical.Tuple.rowTermSqlOver): the speller states its miss as the engine's
||| own error, and a speller that answers a bare expression, the guess, does not type-check. The block must fail with
||| the error it names, beside its control, the speller whose miss is an internal error, which elaborates; the Idris
||| gate builds this module.
module FallbackControl

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Ice
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Logical.Sql
import Grizzle.Check.Schema.Computed

%default total

||| The control: a speller whose miss is the engine's own error, never a spelling.
held : {0 r : Roster} -> {stored : Heading r} -> {0 t : ScalarTy r} -> CatalogRender r -> RowTerm {r} stored t -> Outcome (SqlExpr 0 NotNull)
held cat ct = computedSqlOver cat (\_ => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn WholeInstallation))) ct

-- bug B06 (control held): a computed key's column speller printing a name the written columns do not hold as a bare unqualified column (Plan.Catalogue's itemOf `Missing => EUnqualCol n`)
failing "Mismatch between: SqlExpr ?p NotNull and Outcome (SqlExpr 0 NotNull)."
  guessed : {0 r : Roster} -> {stored : Heading r} -> {0 t : ScalarTy r} -> CatalogRender r -> RowTerm {r} stored t -> Outcome (SqlExpr 0 NotNull)
  guessed cat ct = computedSqlOver cat (\n => EUnqualCol n) ct
