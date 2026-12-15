||| A watched relation's change table, as names: the table in the installation's internals schema, its transaction
||| column, its route columns (each with the watched relation's column it copies, so the DDL types it as that column),
||| and its primary key, on the transaction and then the route columns. A transaction appends a route once however many
||| of its statements change it (ON CONFLICT DO NOTHING under the key); writers of two transactions never contend on a
||| key, as their transactions differ. The round reads a range of the key by its leading transaction; gc deletes below
||| the installation's floor by it. A route column is a key column, so a route no key entry can hold is refused at its
||| watch (Check.Installation's changeKeysFit).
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
import Grizzle.Check.Installation
import Grizzle.Logical.Build

%default total

||| One route column of a change table: its name there, its NOT NULL's name, and the watched relation's column it copies.
public export
record RouteColumn (s : CheckedSchema) (r : Decl (envOf s) KRelation) where
  constructor MkRouteColumn
  name : SqlIdent
  notNull : SqlIdent
  copies : Column s r

||| A watched relation's change table, named.
public export
record ChangeTable (s : CheckedSchema) where
  constructor MkChangeTable
  relation : Decl (envOf s) KRelation
  table : QualIdent
  xidColumn : SqlIdent
  xidNotNull : SqlIdent
  route : List (RouteColumn s relation)
  key : SqlIdent

-- Each done, in order; else the first internal error or refusal.
each : (a -> Outcome b) -> List a -> Outcome (List b)
each _ [] = Done []
each f (x :: xs) = andThen (f x) (\y => mapOutcome (y ::) (each f xs))

-- An author's name the catalogue admitted (its declaration's check refuses any other).
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
admitted : String -> Outcome IdentName
admitted t = case identName t of
  IsIdentName u => Done u
  NotIdentName _ => Internal (MkIce InWatchTables (Unadmitted (AdmittedName WholeInstallation)))
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
admitted : String -> Outcome UserName
admitted t = case userName t of
  IsUserName u => Done u
  NotUserName _ _ => Internal (MkIce InWatchTables (Unadmitted (AdmittedName WholeInstallation)))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| The change table of a relation that carries one, in installation `root`'s internals schema.
export
changeTableOf : (s : CheckedSchema) -> RootName -> ChangeRelation s -> Outcome (ChangeTable s)
changeTableOf s root (MkChangeRelation r cols) =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
  andThen (admitted (declName (envOf s) r).schema.schemaText) (\layer => let rel = declIdent (envOf s) r in
    mapOutcome (\route => MkChangeTable r (spellIn (InternalsSchema root) (Grizzle.Name.ChangeTable layer rel)) (spell (Fixed XactColumn))
                            (spell (ChangeNotNull layer rel ChangeXactColumn)) route (spell (ChangeTableKey layer rel)))
      (each (\c => Done (MkRouteColumn (spell (UserColumn (columnName s c)))
                                       (spell (ChangeNotNull layer rel (ChangeRouteColumn (columnName s c)))) c)) cols))
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  andThen (admitted (declName (envOf s) r).schema.schemaText) (\layer => andThen (admitted (declName (envOf s) r).name) (\rel =>
    mapOutcome (\route => MkChangeTable r (spellIn (InternalsSchema root) (Grizzle.Name.ChangeTable layer rel)) (spell (Fixed XactColumn))
                            (spell (ChangeNotNull layer rel ChangeXactColumn)) route (spell (ChangeTableKey layer rel)))
      (each (\c => Done (MkRouteColumn (spell (UserColumn (columnName s c)))
                                       (spell (ChangeNotNull layer rel (ChangeRouteColumn (columnName s c)))) c)) cols)))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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

||| Where a write of a table appends its changes: its relation's change table, or nowhere (no watch scans it).
public export
data Sink = AppendsTo ChangeTarget | Unwatched

||| Every watched relation's change target, by the table its writes name (the catalogue's table of the relation):
||| minted only by watchedOf, from an installation's checked watches, so no planner states one of its own; every
||| statement printing a change of a table asks it (Plan.Dml.projectDml), so no change of a watched table is printed
||| without its appends.
export
record Watched where
  constructor MkWatched
  targets : List (QualIdent, ChangeTarget)

||| The installation's watched tables, `table` the catalogue's table of a relation (CatalogRender's catTable, the name
||| every change statement writes it by).
export
watchedOf : (c : CheckedInstallation) -> (table : QualName -> QualIdent) -> Outcome Watched
watchedOf c table = mapOutcome MkWatched (targetsOf (schemaOf (installationLogical c)) (watchedRelations (installationWatches c)))
  where
    targetsOf : (s : CheckedSchema) -> List (ChangeRelation s) -> Outcome (List (QualIdent, ChangeTarget))
    targetsOf s = each (\cr => mapOutcome (\t => (table (declName (envOf s) cr.changed), t)) (changeTargetOf s (schemaRoot (envOf s)) cr))

||| Where a change of `table` appends.
export
sinkOf : Watched -> QualIdent -> Sink
sinkOf w q = case findFirst (\(t, _) => t == q) w.targets of
  Found (_, ct) => AppendsTo ct
  Missing => Unwatched
