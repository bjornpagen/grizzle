module Grizzle.Sql.RankName

-- A rank index's names (Sql.Rank): its node table and its functions, each content-named in the installation's
-- internals schema by the index it keeps (the table it ranks, its scope's and its order's columns, by name), so the
-- planner's page statement and the DDL that creates the index name one object. A name is the digest of its identity's
-- bytes, each part spelled by the SQL printer (printQual, printIdent), never a text of its own.

import Data.List
import Data.List1
import Data.String
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Name
import Grizzle.Sql.Advice
import Grizzle.Sql.Ast
import Grizzle.Sql.Print
import Grizzle.Sql.Rank

%default total

-- Bytes one after another.
joined : List Bytes -> Bytes
joined = foldr concatBytes (bytesFromUtf8 "")

-- A line's end.
newline : Bytes
newline = bytesFromUtf8 "\n"

-- A column of a rank index's identity: its name on a line of its own (a column's SQL type is its table's,
-- Lower.Program.rankObjects reads it there).
columnLine : RankColumn -> Bytes
columnLine c = concatBytes (bytesFromUtf8 (printIdent c.name)) newline

-- What names a rank index: the table it ranks and its columns, scope then order, the scope's apart from the order's.
identity : QualIdent -> List RankColumn -> List1 RankColumn -> Bytes
identity t scope order =
  joined ([bytesFromUtf8 (printQual t), newline] ++ map columnLine scope ++ [bytesFromUtf8 "|\n"] ++ map columnLine (forget order))

||| A rank index of `table` (identified logically by `logicalTable`, stable across `SET SCHEMA`) in `order` within each
||| `scope`: its node table content-named in the internals schema of `root` by its logical relation identity, its caps
||| from its columns' widths (Sql.Rank.rankCaps).
export
rankShape : RootName -> (logicalTable : QualIdent) -> (table : QualIdent) -> List RankColumn -> List1 RankColumn -> RankShape
rankShape root logical t scope order =
  MkRankShape logical t
    (spellIn (InternalsSchema root) (Content RankTable (contentOf RankTable (concatBytes (bytesFromUtf8 "rank\n") (identity logical scope order)))))
    scope order (rankCaps scope order)

-- A rank function's kind, as its name's digest reads it.
kindBytes : RankFn -> Bytes
kindBytes RankInsert = bytesFromUtf8 "insert"
kindBytes RankDelete = bytesFromUtf8 "delete"
kindBytes (RankSelect SortAsc) = bytesFromUtf8 "select-asc"
kindBytes (RankSelect SortDesc) = bytesFromUtf8 "select-desc"
kindBytes (RankApply _ _) = bytesFromUtf8 "apply"
kindBytes (RankCount Below) = bytesFromUtf8 "count-below"
kindBytes (RankCount AtOrBelow) = bytesFromUtf8 "count-at-or-below"

||| A rank function's name: its kind, advice mode, canonically deduplicated and sorted callers, and typed index
||| identity (plus Insert/Delete names for Apply), in the internals schema. Every field of its `FunctionObj`
||| (`definerConfig advice`, `rankParams`, `rankResult`, `rankSql`, `GRANT EXECUTE`, `deps`, `parts.callers`) is
||| covered by this digest.
export
rankFnName : RootName -> AdviceMode -> (callers : List SqlIdent) -> RankShape -> RankFn -> QualIdent
rankFnName root advice callers sh f =
  let sortedCallers = sortBy (\a, b => compare (identText a) (identText b)) (nub callers)
      callerLine = bytesFromUtf8 (joinBy "," (map identText sortedCallers))
      adviceLine = bytesFromUtf8 (adviceModeText advice)
      capsLine = bytesFromUtf8 (show sh.caps.leaf ++ "," ++ show sh.caps.fan)
      typedCol = \c => bytesFromUtf8 (printIdent c.name ++ ":" ++ printType c.type ++ "\n")
      typedId = joined ([bytesFromUtf8 (printQual sh.table), newline, bytesFromUtf8 (printQual sh.nodes), newline, capsLine, newline]
                        ++ map typedCol sh.scope ++ [bytesFromUtf8 "|\n"] ++ map typedCol (forget sh.order))
      calleeLines = case f of
        RankApply ins del => [bytesFromUtf8 (printQual ins), newline, bytesFromUtf8 (printQual del), newline]
        _ => []
  in spellIn (InternalsSchema root) (Content RankFunction (contentOf RankFunction
       (joined ([kindBytes f, newline, adviceLine, newline, callerLine, newline, typedId] ++ calleeLines))))

||| The node table's key's index name, content-named beside the table (a schema holds one index of a name), hashed from
||| the logical relation identity so `SET SCHEMA` keeps the node table's primary key name byte-identical.
export
rankKeyName : RankShape -> SqlIdent
rankKeyName sh = spell (Content RankTable (contentOf RankTable (concatBytes (bytesFromUtf8 "rank-key\n") (identity sh.logicalTable sh.scope sh.order))))
