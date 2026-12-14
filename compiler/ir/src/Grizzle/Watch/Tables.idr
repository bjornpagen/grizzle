||| A watched relation's change table, as names: the table in the installation's internals schema, its transaction
||| column, its route columns (each with the watched relation's column it copies, so the DDL types it as that column),
||| and its one index, on the transaction alone. The rows are insert-only and need no key: two statements of one
||| transaction may append the same route tuple, and a route column may be a text of no byte bound, which no index key
||| holds. The round reads a range of the index; gc deletes below the installation's floor by it.
module Grizzle.Watch.Tables

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Name
import Grizzle.Check.Catalogue
import Grizzle.Schema.Env
import Grizzle.Check.Watch
import Grizzle.Watch.Append

%default total

||| One route column of a change table: its name there, and the watched relation's column it copies.
public export
record RouteColumn (s : CheckedSchema) (r : Decl (envOf s) KRelation) where
  constructor MkRouteColumn
  name : SqlIdent
  copies : Column s r

||| A watched relation's change table, named.
public export
record ChangeTable (s : CheckedSchema) where
  constructor MkChangeTable
  relation : Decl (envOf s) KRelation
  table : QualIdent
  xidColumn : SqlIdent
  route : List (RouteColumn s relation)
  xidIndex : SqlIdent

-- Each done, in order; else the first internal error or refusal.
each : (a -> Outcome b) -> List a -> Outcome (List b)
each _ [] = Done []
each f (x :: xs) = andThen (f x) (\y => mapOutcome (y ::) (each f xs))

-- An author's name the catalogue admitted (its declaration's check refuses any other).
admitted : String -> Outcome UserName
admitted t = case userName t of
  IsUserName u => Done u
  NotUserName _ _ => Internal (MkIce InWatchTables (Unadmitted (AdmittedName WholeInstallation)))

||| The change table of a relation that carries one, in installation `root`'s internals schema.
export
changeTableOf : (s : CheckedSchema) -> RootName -> ChangeRelation s -> Outcome (ChangeTable s)
changeTableOf s root (MkChangeRelation r cols) =
  andThen (admitted (declName (envOf s) r).schema.schemaText) (\layer => andThen (admitted (declName (envOf s) r).name) (\rel =>
    mapOutcome (\route => MkChangeTable r (spellIn (InternalsSchema root) (Grizzle.Name.ChangeTable layer rel)) (spell (Fixed XactColumn))
                            route (spell (Grizzle.Name.ChangeTableIndex layer rel)))
      (each (\c => Done (MkRouteColumn (spell (UserColumn (columnName s c))) c)) cols)))

||| The installation's change tables, one per relation that carries one.
export
changeTablesOf : (s : CheckedSchema) -> RootName -> List (ChangeRelation s) -> Outcome (List (ChangeTable s))
changeTablesOf s root = each (changeTableOf s root)

||| Where a write of the relation appends: its change table, the transaction column and each route column with the
||| watched relation's column of the same name.
export
changeTargetOf : (s : CheckedSchema) -> RootName -> ChangeRelation s -> Outcome ChangeTarget
changeTargetOf s root cr =
  mapOutcome (\t => MkChangeTarget t.table t.xidColumn (map (\c => (c.name, c.name)) t.route)) (changeTableOf s root cr)
