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

||| A law: its name (the constraint its probe raises under), its child's and parent's sides (each either a physical
||| table or an expanded derived definition naming the physical tables it reads), whether any row breaks it (`exists`:
||| one EXISTS), the child rows that break it (`violations`, unlimited: the reader bounds it), and (for a base-table
||| tuple law whose predicate matches a PostgreSQL table `RowCheck`) the exact `(table, StoredConstraint)` that
||| `Ddl.Objects` would store for that valid table CHECK — so a migration from a snapshot already enforcing that exact
||| valid table CHECK needs no redundant row scan (`CheckLaw`).
public export
record LawCheck where
  constructor MkLawCheck
  name : SqlIdent
  child : LawSide
  parent : LawSide
  exists : Sql
  violations : Sql
  equivalentCheck : Lookup (QualIdent, StoredConstraint)

||| Every physical table PostgreSQL reads when executing this law check, deduplicated: what Migrate.Sequence requires
||| standing, Migrate.Gate tracks under AccessShareLock, and Migrate.Crossing matches against carried and refilled tables.
public export
lawPhysicalTables : LawCheck -> List QualIdent
lawPhysicalTables l = nub (sidePhysicalTables l.child ++ sidePhysicalTables l.parent)
