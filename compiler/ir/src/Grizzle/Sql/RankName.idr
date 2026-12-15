module Grizzle.Sql.RankName

-- A rank index's names (Sql.Rank): its node table and its functions, each content-named in the installation's
-- internals schema by the index it keeps (the table it ranks, its scope's and its order's columns with their types), so
-- the planner's page statement and the DDL that creates the index name one object.

import Data.List
import Data.List1
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.Print
import Grizzle.Sql.Rank

%default total

-- What names a rank index: the table it ranks and its columns, scope then order (by name: a column's SQL type is its
-- table's, Lower.Program.rankObjects reads it there).
identity : QualIdent -> List RankColumn -> List1 RankColumn -> String
identity t scope order =
  printQual t ++ "\n" ++ concatMap column scope ++ "|\n" ++ concatMap column (forget order)
  where
    column : RankColumn -> String
    column c = printIdent c.name ++ "\n"

||| A rank index of `table` in `order` within each `scope`: its node table content-named in the internals schema of
||| `root`, its caps from its columns' widths (Sql.Rank.rankCaps).
export
rankShape : RootName -> (table : QualIdent) -> List RankColumn -> List1 RankColumn -> RankShape
rankShape root t scope order =
  MkRankShape t (spellIn (InternalsSchema root) (Content RankTable (contentOf RankTable (bytesFromUtf8 ("rank\n" ++ identity t scope order)))))
    scope order (rankCaps scope order)

||| A rank function's name: its kind beside its index's identity, in the internals schema.
export
rankFnName : RootName -> RankShape -> RankFn -> QualIdent
rankFnName root sh f =
  spellIn (InternalsSchema root) (Content RankFunction (contentOf RankFunction (bytesFromUtf8 (word f ++ "\n" ++ identity sh.table sh.scope sh.order))))
  where
    word : RankFn -> String
    word RankInsert = "insert"
    word RankDelete = "delete"
    word (RankSelect SortAsc) = "select-asc"
    word (RankSelect SortDesc) = "select-desc"
    word (RankApply _ _) = "apply"

||| The node table's key's index name, content-named beside the table (a schema holds one index of a name).
export
rankKeyName : RankShape -> SqlIdent
rankKeyName sh = spell (Content RankTable (contentOf RankTable (bytesFromUtf8 ("rank-key\n" ++ identity sh.table sh.scope sh.order))))
