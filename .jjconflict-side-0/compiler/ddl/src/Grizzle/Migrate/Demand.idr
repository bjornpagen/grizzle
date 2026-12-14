||| The lock demand of a migration's transaction: the objects it holds a lock-table entry for, counted from its
||| statements before any runs, so `grizzle migrate` refuses a transaction the server's lock table cannot hold
||| (PostgreSQL 19 sizes it once, at max_locks_per_transaction × (MaxBackends + max_prepared_transactions) objects for
||| every transaction at once, lock.c NLOCKENTS; one entry per locked object whatever its modes; a transaction past it
||| is refused with 53200 and rolls back).
|||
||| Every statement's footprint is an upper bound of what any of its paths locks and keeps (REL_19_0), carried as the
||| objects themselves, so a transaction's demand is the number of distinct objects of its statements:
|||
||| - the relation it creates, writes, rewrites, alters or drops; its row type and that type's array type where it
|||   creates or drops a table; its constraints (one NOT NULL per column among them) where it creates or drops the
|||   table or changes a column's type (dependency.c AcquireDeletionLock over each dropped constraint, re-added after);
||| - TOAST: a table with a column whose values may be stored out of line has a TOAST table and its index, which a
|||   create makes, a write that stores or deletes an out-of-line value keeps (toast_internals.c toast_save_datum,
|||   toast_delete_datum), a rewrite copies and a drop takes with it; every such statement on a TOAST-bearing table
|||   counts both, whatever rows it writes (the bound holds without knowing the rows' widths, so a domain or CHECK
|||   that widens or narrows a byte bound never changes it);
||| - indexes: every index of a table a statement updates, deletes from, rewrites, alters the type of a column of,
|||   or drops (the planner opens them, plancat.c get_relation_info; a rebuild or drop takes them);
||| - a rewrite's transient heap, its TOAST relations and row type (cluster.c make_new_heap, finish_heap_swap);
||| - the objects a written catalog row depends on (pg_depend.c recordMultipleDependencies locks each unpinned one),
|||   and the relations a body or query the statement analyses or runs reads (a SQL function's body, a view's query,
|||   a policy's expressions): the function-body reach;
||| - a system catalog's TOAST relation and its index where the statement stores or deletes a long datum (a function's
|||   body in pg_proc, a view's rule in pg_rewrite, an expression in pg_constraint, pg_attrdef or pg_policy).
module Grizzle.Migrate.Demand

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Sql.Ast
import Grizzle.Name
import Grizzle.Ddl.Key
import Grizzle.Ddl.Codec
import Grizzle.Migrate.Locks
import Grizzle.Migrate.Kinds
import Grizzle.Migrate.Axioms

%default total

||| Whether a table has a TOAST table: some column of it may be stored out of line (a varlena type of no typmod
||| bound, such as text, bytea, numeric, jsonb or an array; toasting.c needs_toast_table).
public export
data Toast = Toasted | Untoasted

||| A table as a statement's locks reach it: its name, its TOAST, how many indexes and constraints it has (its NOT NULL
||| constraints counted: PostgreSQL 19 stores one per column in pg_constraint).
public export
record TableFacts where
  constructor MkTableFacts
  name        : QualIdent
  toast       : Toast
  indexes     : Nat
  constraints : Nat

||| A system catalog whose TOAST relation a statement's long datum lands in.
public export
data Catalog = PgProc | PgRewrite | PgConstraint | PgAttrdef | PgPolicy | PgTrigger | PgStatistic

||| One object a transaction holds a lock-table entry for.
public export
data LockedObject : Type where
  Relation       : QualIdent -> LockedObject
  RowTypeOf      : QualIdent -> LockedObject
  ArrayTypeOf    : QualIdent -> LockedObject
  ConstraintOf   : QualIdent -> Nat -> LockedObject
  ToastOf        : QualIdent -> LockedObject
  ToastIndexOf   : QualIdent -> LockedObject
  IndexOf        : QualIdent -> Nat -> LockedObject
  TransientOf    : QualIdent -> LockedObject
  TransientToastOf      : QualIdent -> LockedObject
  TransientToastIndexOf : QualIdent -> LockedObject
  TransientRowTypeOf    : QualIdent -> LockedObject
  Dependency     : ObjKey -> LockedObject
  CatalogToast   : Catalog -> LockedObject
  CatalogToastIndex : Catalog -> LockedObject

public export
catalogNumber : Catalog -> Nat
catalogNumber PgProc = 0
catalogNumber PgRewrite = 1
catalogNumber PgConstraint = 2
catalogNumber PgAttrdef = 3
catalogNumber PgPolicy = 4
catalogNumber PgTrigger = 5
catalogNumber PgStatistic = 6

public export
qualKey : QualIdent -> List String
qualKey q = [identText q.schema, identText q.name]

||| A text key per object, so a transaction's objects are counted once each.
public export
objectKey : LockedObject -> List String
objectKey (Relation q) = "relation" :: qualKey q
objectKey (RowTypeOf q) = "rowtype" :: qualKey q
objectKey (ArrayTypeOf q) = "arraytype" :: qualKey q
objectKey (ConstraintOf q n) = "constraint" :: show n :: qualKey q
objectKey (ToastOf q) = "toast" :: qualKey q
objectKey (ToastIndexOf q) = "toastindex" :: qualKey q
objectKey (IndexOf q n) = "index" :: show n :: qualKey q
objectKey (TransientOf q) = "transient" :: qualKey q
objectKey (TransientToastOf q) = "transienttoast" :: qualKey q
objectKey (TransientToastIndexOf q) = "transienttoastindex" :: qualKey q
objectKey (TransientRowTypeOf q) = "transientrowtype" :: qualKey q
objectKey (Dependency k) = "dependency" :: show (objClassTag (objClass k)) :: keyParts k
objectKey (CatalogToast c) = ["catalogtoast", show (catalogNumber c)]
objectKey (CatalogToastIndex c) = ["catalogtoastindex", show (catalogNumber c)]

||| What a statement is about, for its footprint: its kind, the table of each subject its row locks (with that table's
||| facts), and what its catalog rows depend on and its bodies and queries read.
public export
record StatementFacts where
  constructor MkStatementFacts
  kind   : DdlOpKind
  tables : List (LockSubject, TableFacts)
  reach  : List ObjKey

public export
toastOf : TableFacts -> List LockedObject
toastOf t = case t.toast of
  Toasted   => [ToastOf t.name, ToastIndexOf t.name]
  Untoasted => []

public export
below : Nat -> List Nat
below Z = []
below (S n) = n :: below n

public export
indexesOf : TableFacts -> List LockedObject
indexesOf t = map (IndexOf t.name) (below t.indexes)

public export
constraintsOf : TableFacts -> List LockedObject
constraintsOf t = map (ConstraintOf t.name) (below t.constraints)

public export
transientOf : TableFacts -> List LockedObject
transientOf t = [TransientOf t.name, TransientRowTypeOf t.name]
  ++ (case t.toast of
        Toasted   => [TransientToastOf t.name, TransientToastIndexOf t.name]
        Untoasted => [])

public export
catalogDatum : Catalog -> List LockedObject
catalogDatum c = [CatalogToast c, CatalogToastIndex c]

||| How a statement reaches a table its row locks, by the statement's cost on it and its kind.
public export
reachOfTable : DdlOpKind -> Effect -> TableFacts -> List LockedObject
reachOfTable k e t =
  Relation t.name ::
  (case k of
     CreateTable => RowTypeOf t.name :: ArrayTypeOf t.name :: toastOf t ++ constraintsOf t
     DropTable   => RowTypeOf t.name :: ArrayTypeOf t.name :: toastOf t ++ indexesOf t ++ constraintsOf t
     AlterColumnType BinaryCoercible => indexesOf t ++ constraintsOf t
     AlterColumnType Rewritten => toastOf t ++ indexesOf t ++ constraintsOf t ++ transientOf t
     _ => case e.cost of
            CatalogOnly => []
            ScanRows    => []
            BuildIndex  => []
            WriteRows   => toastOf t ++ indexesOf t
            RewriteHeap => toastOf t ++ indexesOf t ++ transientOf t)

||| The catalogs whose TOAST a statement's long datum may land in or leave.
public export
catalogsOf : DdlOpKind -> List Catalog
catalogsOf CreateFunction        = [PgProc]
catalogsOf ReplaceFunction       = [PgProc]
catalogsOf DropFunction          = [PgProc]
catalogsOf CreateView            = [PgRewrite]
catalogsOf ReplaceView           = [PgRewrite]
catalogsOf DropView              = [PgRewrite]
catalogsOf (AddCheck _)          = [PgConstraint]
catalogsOf DropConstraint        = [PgConstraint]
catalogsOf (AddDomainCheck _)    = [PgConstraint]
catalogsOf DropDomainCheck       = [PgConstraint]
catalogsOf SetDefault            = [PgAttrdef]
catalogsOf DropDefault           = [PgAttrdef]
catalogsOf (AddColumn _)         = [PgAttrdef]
catalogsOf CreatePolicy          = [PgPolicy]
catalogsOf AlterPolicy           = [PgPolicy]
catalogsOf DropPolicy            = [PgPolicy]
catalogsOf CreateTable           = [PgConstraint, PgAttrdef]
catalogsOf DropTable             = [PgConstraint, PgAttrdef, PgPolicy, PgTrigger, PgStatistic]
catalogsOf DropColumn            = [PgAttrdef, PgStatistic]
catalogsOf (AlterColumnType _)   = [PgConstraint, PgAttrdef, PgStatistic]
catalogsOf CreateTrigger         = [PgTrigger]
catalogsOf DropTrigger           = [PgTrigger]
catalogsOf _                     = []

public export
lookupTable : LockSubject -> List (LockSubject, TableFacts) -> Lookup TableFacts
lookupTable _ [] = Missing
lookupTable x ((y, t) :: rest) = if x == y then Found t else lookupTable x rest

||| The objects a statement locks and keeps: an upper bound over all its paths.
public export
footprint : StatementFacts -> List LockedObject
footprint s =
  concatMap (\e => case lookupTable e.subject s.tables of
                     Found t => reachOfTable s.kind e t
                     Missing => [])
            (axiomOf s.kind).effects
  ++ map Dependency s.reach
  ++ concatMap catalogDatum (catalogsOf s.kind)

distinctBy : List (List String) -> List (List String)
distinctBy = nub

||| A transaction's demand: the distinct objects of all its statements' footprints, plus `own`, the objects the
||| migration runner's statements of the transaction lock (the migration history table, its key, the installation row).
export
transactionDemand : (own : List LockedObject) -> List StatementFacts -> Nat
transactionDemand own ss = length (distinctBy (map objectKey (own ++ concatMap footprint ss)))
