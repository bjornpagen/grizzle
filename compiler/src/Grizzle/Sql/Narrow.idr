||| A derived table selects only what its statement reads of it. A subquery in FROM and a WITH entry's query pass
||| columns up under labels. PostgreSQL checks the role's SELECT privilege on every column a statement's text names of
||| a table, read afterwards or not (a column a subquery selects and nothing reads is named), and a materialized WITH
||| entry carries every column it selects in every row. So a column passed up and never read asks a privilege no term
||| uses and widens rows for nothing. narrowed drops each: a statement then names a table's column only where one of
||| its terms reads it, the columns Access grants (Access.Terms.occurrence).
|||
||| What is dropped: an item `alias.column AS label` of a derived table's select list, where
||| - the table is one block with no DISTINCT and no grouping, so its rows are the same without the item;
||| - no reference of the statement reads `label` of the table (Sql.Scope's uses: under its alias for a subquery, by
|||   the entry's name for a WITH entry naming no column list), no `*` stands over it, and no bare label of the
|||   statement is `label`.
||| A select list left empty selects the literal 1. The statement's own select list, a sublink's, an INSERT's source
||| and a set operation's blocks are the statement's result or read by position, and are never narrowed.
|||
||| Dropping an item removes the references it made, which may leave a column of a table below it unread, so a
||| statement is narrowed until it reads no less: one pass for each level of nesting, each O(n log n) in the
||| statement's size n.
module Grizzle.Sql.Narrow

import Data.List
import Data.List1
import Grizzle.Base.Collections
import Grizzle.Base.Prelude
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.Reparam
import Grizzle.Sql.Scope

%default total

||| What a statement reads of its derived tables.
record Demand where
  constructor MkDemand
  ||| `(alias, label)`: a column read of computed rows under their alias.
  aliased : TotalMap (SqlIdent, SqlIdent) ()
  ||| `(entry, label)`: a column read of a WITH entry.
  entered : TotalMap (SqlIdent, SqlIdent) ()
  ||| Aliases of computed rows read whole.
  wholeAliased : TotalMap SqlIdent ()
  ||| WITH entries read whole.
  wholeEntered : TotalMap SqlIdent ()
  ||| Labels read bare.
  bare : TotalMap SqlIdent ()

demandOf : List Use -> Demand
demandOf = foldl add (MkDemand emptyMap emptyMap emptyMap emptyMap emptyMap)
  where
    add : Demand -> Use -> Demand
    add d (ReadColumn _ (Entry e) c) = { entered $= insertMap (e, c) () } d
    add d (ReadColumn a Computed c) = { aliased $= insertMap (a, c) () } d
    add d (ReadColumn _ (Stored _) _) = d
    add d (ReadWhole _ (Entry e)) = { wholeEntered $= insertMap e () } d
    add d (ReadWhole a Computed) = { wholeAliased $= insertMap a () } d
    add d (ReadWhole _ (Stored _)) = d
    add d (ReadLabel l) = { bare $= insertMap l () } d

||| Whether an item stays in a derived table's select list, `isRead` saying which of its labels the statement reads.
stays : (SqlIdent -> Bool) -> SelectItem p -> Bool
stays isRead (SelectExpr (ECol _ _) (Labelled l)) = isRead l
stays _ _ = True

||| A derived table's query selecting only the labels read, where dropping an item leaves its rows the same.
selecting : (SqlIdent -> Bool) -> SelectStmt p -> SelectStmt p
selecting isRead (MkSelectStmt cs (BodySingle (MkSelectCore SelectAll (i ::: is) fr wh [] NoHaving)) os l o) =
  let items = case filter (stays isRead) (i :: is) of
        [] => SelectExpr (ELit (LitInt 1)) DerivedLabel ::: []
        (k :: ks) => k ::: ks
  in MkSelectStmt cs (BodySingle (MkSelectCore SelectAll items fr wh [] NoHaving)) os l o
selecting _ q = q

||| A subquery in FROM selecting what the demand `d` reads under its alias.
underAlias : Demand -> SqlIdent -> SelectStmt k -> SelectStmt k
underAlias d a = selecting (\l => memberMap (a, l) d.aliased || memberMap a d.wholeAliased || memberMap l d.bare)

||| A WITH entry's query selecting what the demand `d` reads by the entry's name.
byEntry : Demand -> SqlIdent -> SelectStmt k -> SelectStmt k
byEntry d e = selecting (\l => memberMap (e, l) d.entered || memberMap e d.wholeEntered || memberMap l d.bare)

||| One pass: each derived table selecting what the statement, making the uses `us`, reads of it. The demand is
||| built once a pass (a `let`, never a definition under `where`, which is built again at each label it is asked
||| of: one build an item is quadratic in the statement's size).
pass : List Use -> SelectStmt p -> SelectStmt p
pass us q = let d = demandOf us in mapDerived (underAlias d) (byEntry d) q

||| The statement with each derived table selecting only the columns the statement reads of it.
export
narrowed : SelectStmt p -> SelectStmt p
narrowed q = let us = usesOfSelect q in go (length us) us q
  where
    go : Nat -> List Use -> SelectStmt p -> SelectStmt p
    go Z _ s = s
    go (S fuel) us s =
      let s' = pass us s
          us' = usesOfSelect s'
      in if length us' < length us then go fuel us' s' else s'
