||| One law no FOREIGN KEY checks (a set-wise inclusion, or a native one enforced at commit), as a statement that writes
||| rows outside the programs reads it: Lower.LawCheck derives one per law (the one derivation), and the crossing's
||| verification and `grizzle migrate` read it, so every writer of rows outside the programs holds a law alike.
module Grizzle.Ddl.Law

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.Print
import Grizzle.Ddl.Codec

%default total

||| How one side of a law check is stored and read by PostgreSQL:
||| - `PhysicalSide`: a physical table in the installation's catalog (a base relation or a `Stored` derived relation),
|||   read directly by its table name.
||| - `DerivedSide`: a derived relation with no physical table (`Computed` or `Elided`), whose query expands its logical
|||   definition over the physical base/stored tables `reads` it reads transitively.
||| Encoding physical vs derived sides directly in `LawSide` makes both `42P01` queries against non-existent derived
||| tables and silent dropping of derived law checks unrepresentable.
public export
data LawSide : Type where
  PhysicalSide : (table : QualIdent) -> LawSide
  DerivedSide  : (relation : QualIdent) -> (reads : List QualIdent) -> LawSide

||| The schema-qualified relation name of a law side, for diagnostics and refusal messages.
public export
sideLabel : LawSide -> QualIdent
sideLabel (PhysicalSide t)  = t
sideLabel (DerivedSide r _) = r

||| The physical tables in PostgreSQL's catalog that reading this side touches.
public export
sidePhysicalTables : LawSide -> List QualIdent
sidePhysicalTables (PhysicalSide t)   = [t]
sidePhysicalTables (DerivedSide _ ts) = ts

||| A monotone witness of when a law's violation query is proved to return zero rows from empty physical tables alone:
||| - `NeverVacuous`: at least one arm can emit a row without reading any non-empty physical table (an ungrouped
|||   aggregate without a grouping key, constant rows, a recursion, or an unanalyzed check).
||| - `VacuousTable t`: empty whenever physical table `t` holds zero rows.
||| - `VacuousVar i`: references binding `i` (0-based, innermost first) of an enclosing `VacuousLet`, preserving DAG
|||   sharing across derived relations bound once via `Let`.
||| - `VacuousLet bound body`: evaluates `bound` once to a boolean and binds it at index 0 for `body`.
||| - `VacuousEither a b`: empty whenever `a` is empty OR `b` is empty (conjunction / inner join / semijoin:
|||   `∅ ⋈ R = ∅` and `R ⋈ ∅ = ∅`).
||| - `VacuousBoth a b`: empty ONLY when BOTH `a` is empty AND `b` is empty (disjunction / union:
|||   `A ∪ B = ∅` iff `A = ∅ ∧ B = ∅`).
public export
data LawVacuity : Type where
  NeverVacuous  : LawVacuity
  VacuousTable  : QualIdent -> LawVacuity
  VacuousVar    : Nat -> LawVacuity
  VacuousLet    : LawVacuity -> LawVacuity -> LawVacuity
  VacuousEither : LawVacuity -> LawVacuity -> LawVacuity
  VacuousBoth   : LawVacuity -> LawVacuity -> LawVacuity

||| Empty when EITHER side is empty (conjunction: inner join, semijoin).
public export
vacuousEither : LawVacuity -> LawVacuity -> LawVacuity
vacuousEither NeverVacuous y = y
vacuousEither x NeverVacuous = x
vacuousEither x y = VacuousEither x y

||| Empty ONLY when BOTH sides are empty (disjunction: union).
public export
vacuousBoth : LawVacuity -> LawVacuity -> LawVacuity
vacuousBoth NeverVacuous _ = NeverVacuous
vacuousBoth _ NeverVacuous = NeverVacuous
vacuousBoth x y = VacuousBoth x y

||| Binds a shared subterm's vacuity once at de Bruijn index 0 for `body`.
public export
vacuousLet : LawVacuity -> LawVacuity -> LawVacuity
vacuousLet _ NeverVacuous = NeverVacuous
vacuousLet b body = VacuousLet b body

vacuousEval : (QualIdent -> Bool) -> List Bool -> LawVacuity -> Bool
vacuousEval _       _   NeverVacuous        = False
vacuousEval isEmpty _   (VacuousTable t)    = isEmpty t
vacuousEval _       env (VacuousVar i)      = lookupOr False (indexList i env)
vacuousEval isEmpty env (VacuousLet b body) =
  let bv = vacuousEval isEmpty env b in
  vacuousEval isEmpty (bv :: env) body
vacuousEval isEmpty env (VacuousEither a b) = vacuousEval isEmpty env a || vacuousEval isEmpty env b
vacuousEval isEmpty env (VacuousBoth a b)   = vacuousEval isEmpty env a && vacuousEval isEmpty env b

||| Whether a `LawVacuity` witness proves emptiness when every physical table satisfying `isEmpty` holds zero rows.
public export
vacuousWith : (QualIdent -> Bool) -> LawVacuity -> Bool
vacuousWith isEmpty = vacuousEval isEmpty []

||| A law: its name (the constraint its probe raises under), its child's and parent's sides (each either a physical
||| table or an expanded derived definition naming the physical tables it reads), whether any row breaks it (`exists`:
||| one EXISTS), the child rows that break it (`violations`, unlimited: the reader bounds it), (for a base-table
||| tuple law whose predicate matches a PostgreSQL table `RowCheck`) the exact `(table, StoredConstraint)` that
||| `Ddl.Objects` would store for that valid table CHECK — so a migration from a snapshot already enforcing that exact
||| valid table CHECK needs no redundant row scan (`CheckLaw`) — and `vacuity`, the relational-algebra witness of which
||| empty physical tables prove the violation query empty (`∅ ⋈ R = ∅`).
public export
record LawCheck where
  constructor MkLawCheck
  name : SqlIdent
  child : LawSide
  parent : LawSide
  exists : Sql
  violations : Sql
  equivalentCheck : Lookup (QualIdent, StoredConstraint)
  vacuity : LawVacuity

||| Whether this law's violation query is proved to return zero rows when every table satisfying `isEmpty` holds zero
||| rows (e.g., every union arm positively inner-joins at least one table created empty in the same migration folder).
public export
vacuousOver : (QualIdent -> Bool) -> LawCheck -> Bool
vacuousOver isEmpty l = vacuousWith isEmpty l.vacuity

||| Every physical table PostgreSQL reads when executing this law check, deduplicated: what Migrate.Sequence requires
||| standing, Migrate.Gate tracks under AccessShareLock, and Migrate.Crossing matches against carried and refilled tables.
public export
lawPhysicalTables : LawCheck -> List QualIdent
lawPhysicalTables l = nub (sidePhysicalTables l.child ++ sidePhysicalTables l.parent)
