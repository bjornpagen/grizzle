||| Watch.Append's statements, printed: an INSERT, an UPDATE and a DELETE of a watched relation `app."Tag"(item, tag)`
||| routed by `tag`, an INSERT returning its program's item, and an INSERT and an UPDATE of a relation no scan binds;
||| and the write's advice moved under the CTE it becomes. `appendStatements` are also what test/pg/watch/append runs
||| on PostgreSQL 19 (the watch test's `print-appends`), so the text checked here is the text executed there.
module WatchAppendCases

import Data.List
import Data.List1
import Data.String
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.Advice
import Grizzle.Sql.Print
import Grizzle.Watch.Append

%default total

namesOf : AppendNames
namesOf = MkAppendNames (spell (SubplanName 90)) (spell (SubplanName 91)) (spell (LowerAlias 90)) (spell (LowerAlias 91))
            (spell (LowerAlias 92)) (spell (LowerAlias 93)) (\n => spell (FenceColumn (cast n)))

src : SelectStmt
src = MkSelectStmt False [] (BodySingle (MkSelectCore SelectAll (SelectExpr (EParam 0) DerivedLabel ::: [SelectExpr (EParam 1) DerivedLabel]) [] NoWhere [] NoHaving)) [] NoLimit NoOffset NoRowLock

||| The statements, by name, over the given author names (app, Tag, tag, item), and the advice case.
build : UserName -> UserName -> UserName -> UserName -> (List (String, String), String)
build app tagRel tagCol itemCol =
  let table = spellIn (UserSchema app) (UserRelation tagRel)
      changes = spellIn (InternalsSchema app) (UserRelation tagRel)
      a = spell (Alias 1)
      tagC = spell (UserColumn tagCol)
      itemC = spell (UserColumn itemCol)
      xidC = spell (Fixed XactColumn)
      routed = MkChangeTarget changes xidC [(tagC, tagC)]
      whole = MkChangeTarget changes xidC []
      insert = WriteInsert [] table a (itemC ::: [tagC]) (InsertSelect src) (ConflictNothing (ConflictCols (itemC ::: []))) []
      insertBack = WriteInsert [] table a (itemC ::: [tagC]) (InsertSelect src) (ConflictNothing (ConflictCols (itemC ::: []))) [ECol a itemC]
      update = WriteUpdate [] table a (MkSetAssign tagC (EParam 1) ::: []) [] (DmlWhereExpr (EBinOp OpEq (ECol a tagC) (EParam 0))) []
      delete = WriteDelete [] table a [] (DmlWhereExpr (EBinOp OpEq (ECol a tagC) (EParam 0))) []
      printed = \ct, w => printSql (fst (appendChanges namesOf ct w noAdvice))
      advised = MkAdvice [SeqScanItem (MkAdviceTarget a Outermost), NoGatherItem (MkAdviceTarget a (Subplan (spell (SubplanName 3))))]
   in ( [ ("insert", printed routed insert)
        , ("insertReturning", printed routed insertBack)
        , ("update", printed routed update)
        , ("delete", printed routed delete)
        , ("insertWhole", printed whole insert)
        , ("updateWhole", printed whole update) ]
      , printAdvice (snd (appendChanges namesOf routed insert advised)) )

built : Either String (List (String, String), String)
built = case (userName "app", userName "Tag", userName "tag", userName "item") of
  (IsUserName app, IsUserName tagRel, IsUserName tagCol, IsUserName itemCol) => Right (build app tagRel tagCol itemCol)
  _ => Left "the test's names (app, Tag, tag, item) are authors' names"

||| The statements test/pg/watch/append runs, one `name<TAB>sql` line each.
export
appendStatements : Either String (List (String, String))
appendStatements = map fst built

statementOf : String -> String
statementOf n = case built of
  Left why => why
  Right (ss, _) => case lookup n ss of
    Just s => s
    Nothing => "no statement " ++ n

export
appendCases : List (String, String, String)
appendCases =
  [ ("an INSERT of a watched relation appends its new rows' distinct route tuples, its key's conflict skipped inside", statementOf "insert",
     "WITH q__90 AS (INSERT INTO \"app\".\"Tag\" AS g__1 (\"item\", \"tag\") SELECT $1, $2 ON CONFLICT (\"item\") DO NOTHING RETURNING g__1.\"tag\" AS c__0) INSERT INTO \"__grizzle__app\".\"Tag\" AS l__90 (__xact, \"tag\") SELECT DISTINCT pg_catalog.pg_current_xact_id(), l__91.c__0 FROM q__90 AS l__91")
  , ("an INSERT returning its program's items returns them first, by position, beside the append", statementOf "insertReturning",
     "WITH q__90 AS (INSERT INTO \"app\".\"Tag\" AS g__1 (\"item\", \"tag\") SELECT $1, $2 ON CONFLICT (\"item\") DO NOTHING RETURNING g__1.\"item\" AS c__0, g__1.\"tag\" AS c__1), q__91 AS (INSERT INTO \"__grizzle__app\".\"Tag\" AS l__90 (__xact, \"tag\") SELECT DISTINCT pg_catalog.pg_current_xact_id(), l__91.c__1 FROM q__90 AS l__91) SELECT l__91.c__0 FROM q__90 AS l__91")
  , ("an UPDATE appends the old and the new route tuples", statementOf "update", "WITH q__90 AS (UPDATE \"app\".\"Tag\" AS g__1 SET \"tag\" = $2 WHERE g__1.\"tag\" = $1 RETURNING WITH (OLD AS l__92, NEW AS l__93) l__92.\"tag\" AS c__0, l__93.\"tag\" AS c__1) INSERT INTO \"__grizzle__app\".\"Tag\" AS l__90 (__xact, \"tag\") SELECT DISTINCT pg_catalog.pg_current_xact_id(), l__91.c__0 FROM (SELECT l__91.c__0 AS c__0 FROM q__90 AS l__91 UNION ALL SELECT l__91.c__1 AS c__0 FROM q__90 AS l__91) AS l__91")
  , ("a DELETE appends its removed rows' route tuples", statementOf "delete", "WITH q__90 AS (DELETE FROM \"app\".\"Tag\" AS g__1 WHERE g__1.\"tag\" = $1 RETURNING g__1.\"tag\" AS c__0) INSERT INTO \"__grizzle__app\".\"Tag\" AS l__90 (__xact, \"tag\") SELECT DISTINCT pg_catalog.pg_current_xact_id(), l__91.c__0 FROM q__90 AS l__91")
  , ("a relation no scan binds appends one row when the write changed any", statementOf "insertWhole", "WITH q__90 AS (INSERT INTO \"app\".\"Tag\" AS g__1 (\"item\", \"tag\") SELECT $1, $2 ON CONFLICT (\"item\") DO NOTHING RETURNING true AS c__0) INSERT INTO \"__grizzle__app\".\"Tag\" AS l__90 (__xact) SELECT DISTINCT pg_catalog.pg_current_xact_id() FROM q__90 AS l__91")
  , ("the write's outermost advice moves under its CTE; a subplan's stays", either id snd built,
     "SEQ_SCAN(g__1@q__90) NO_GATHER(g__1@q__3)") ]
