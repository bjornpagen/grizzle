||| Watch.Append's statements, printed: an INSERT, an UPDATE and a DELETE of a watched relation `app."Tag"(item, tag)`
||| routed by `tag`, an INSERT returning its program's item, and an INSERT and an UPDATE of a relation no scan binds;
||| and the write's advice moved under the CTE it becomes. `appendStatements` are also what test/pg/watch/append runs
||| on PostgreSQL 19 (the watch test's `print-appends`), so the text checked here is the text executed there.
module WatchAppendCases

import Data.List
import Data.List1
import Data.Fin
import Data.String
import Grizzle.Name
import Grizzle.UserName
import Grizzle.Sql.Ast
import Grizzle.Sql.Advice
import Grizzle.Sql.Print
import Grizzle.Watch.Append

%default total

namesOf : AppendNames
namesOf = appendNamesFrom 90

src : SelectStmt 2
src = MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (SelectExpr (EParam 0) DerivedLabel ::: [SelectExpr (EParam 1) DerivedLabel]) [] NoWhere [] NoHaving)) [] NoLimit NoOffset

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
      insert : Write 2
      insert = WriteInsert [] table a (itemC ::: [tagC]) (InsertSelect src) (ConflictNothing (ConflictCols (itemC ::: []))) []
      insertBack : Write 2
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
      insertBack = WriteInsert [] table a (itemC ::: [tagC]) (InsertSelect src) (ConflictNothing (ConflictCols (itemC ::: []))) [ECol a itemC]
      update : Write 2
      update = WriteUpdate [] table a (MkSetAssign tagC (EParam 1) ::: []) [] (dmlHolds (EBinOp OpEq (ECol a tagC) (EParam 0))) []
      delete : Write 2
      delete = WriteDelete [] table a [] (dmlHolds (EBinOp OpEq (ECol a tagC) (EParam 0))) []
      printed : ChangeTarget -> Write 2 -> String
      printed = \ct, w => printSql (fst (appendChanges namesOf ct w noAdvice))
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      insertBack = WriteInsert [] table a (itemC ::: [tagC]) (InsertSelect src) (ConflictNothing (ConflictCols (itemC ::: []))) [(ECol a itemC, DerivedLabel)]
      update : Write 2
      update = WriteUpdate [] table a (MkSetAssign tagC (EParam 1) ::: []) [] (dmlHolds (EBinOp OpEq (ECol a tagC) (EParam 0))) NoItems
      delete : Write 2
      delete = WriteDelete [] table a [] (dmlHolds (EBinOp OpEq (ECol a tagC) (EParam 0))) []
      printed : ChangeTarget -> Write 2 -> String
      printed = \ct, w => printBody (fst (appendChanges namesOf ct w noAdvice))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      -- A keyed write as N-PLANAUTH plans it (planKeyed): its input as the CTE q_s (q__1), the write as the CTE q_t
      -- (q__2) returning its key and the route, and the append reading q_t, its names from appendNamesFrom 4.
      keyedNames = appendNamesFrom 4
      qs = spell (SubplanName 1)
      qt = spell (SubplanName 2)
      sa = spell (Alias 3)
      oldA = spell (LowerAlias 8)
      newA = spell (LowerAlias 9)
      input : Cte 2
      input = MkCte qs [] CteMaterialized (BodySelect (MkSelectStmt []
                (BodySingle (MkSelectCore SelectAll (SelectExpr (ECast (EParam 0) (TyBuiltin TInt8)) (Labelled (spell (FenceColumn 0)))
                   ::: [SelectExpr (ECast (EParam 1) (TyBuiltin TInt8)) (Labelled (spell (FenceColumn 1)))]) [] NoWhere [] NoHaving)) [] NoLimit NoOffset))
      byKey = dmlHolds (EBinOp OpEq (ECol a itemC) (ECol sa (spell (FenceColumn 0))))
      keyedOut = SelectExpr (ECol (spell (LowerAlias 10)) (spell (FenceColumn 0))) DerivedLabel ::: []
      keyed = \cte, w => printSql (StmtSelect (MkSelectStmt [input, MkCte qt [] CteDefault w, cte]
                (BodySingle (MkSelectCore SelectAll keyedOut [FromCte qt (spell (LowerAlias 10))] NoWhere [] NoHaving))
                [] NoLimit NoOffset))
      keyLabelled = SelectExpr (ECol a itemC) (Labelled (spell (FenceColumn 0)))
      keyedUpdate = \ct =>
        let (route, append) = appendReading keyedNames ct qt (OldAndNew oldA newA) 1
         in keyed append (BodyUpdate (MkUpdateStmt [] (Named table) a (MkSetAssign tagC (ECol sa (spell (FenceColumn 1))) ::: []) [FromCte qs sa] byKey
              (ReturningItems (CustomReturningAliases oldA newA) (keyLabelled ::: forget route))))
      keyedDelete = \ct =>
        let (route, append) = appendReading keyedNames ct qt (Changed a) 1
         in keyed append (BodyDelete (MkDeleteStmt [] (Named table) a [FromCte qs sa] byKey (ReturningRows (keyLabelled ::: forget route))))
      advised = MkAdvice [SeqScanItem (MkAdviceTarget a Outermost), NoGatherItem (MkAdviceTarget a (Subplan (spell (SubplanName 3))))]
   in ( [ ("insert", printed routed insert)
        , ("insertReturning", printed routed insertBack)
        , ("update", printed routed update)
        , ("delete", printed routed delete)
        , ("insertWhole", printed whole insert)
        , ("updateWhole", printed whole update)
        , ("keyedUpdate", keyedUpdate routed)
        , ("keyedDelete", keyedDelete routed)
        , ("keyedDeleteWhole", keyedDelete whole)
        , ("keyedUpdateWhole", keyedUpdate whole) ]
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
     "WITH q__90 AS (INSERT INTO \"app\".\"Tag\" AS g__1 (\"item\", \"tag\") SELECT $1, $2 ON CONFLICT (\"item\") DO NOTHING RETURNING g__1.\"tag\" AS c__0) INSERT INTO \"__grizzle__app\".\"Tag\" AS l__90 (__xact, \"tag\") SELECT DISTINCT pg_catalog.pg_current_xact_id(), l__91.c__0 FROM q__90 AS l__91")
  , ("an INSERT returning its program's items returns them first, by position, beside the append", statementOf "insertReturning",
     "WITH q__90 AS (INSERT INTO \"app\".\"Tag\" AS g__1 (\"item\", \"tag\") SELECT $1, $2 ON CONFLICT (\"item\") DO NOTHING RETURNING g__1.\"item\" AS c__0, g__1.\"tag\" AS c__1), q__91 AS (INSERT INTO \"__grizzle__app\".\"Tag\" AS l__90 (__xact, \"tag\") SELECT DISTINCT pg_catalog.pg_current_xact_id(), l__91.c__1 FROM q__90 AS l__91) SELECT l__91.c__0 FROM q__90 AS l__91")
  , ("an UPDATE appends the old and the new route tuples", statementOf "update", "WITH q__90 AS (UPDATE \"app\".\"Tag\" AS g__1 SET \"tag\" = $2 WHERE g__1.\"tag\" = $1 RETURNING WITH (OLD AS l__92, NEW AS l__93) l__92.\"tag\" AS c__0, l__93.\"tag\" AS c__1) INSERT INTO \"__grizzle__app\".\"Tag\" AS l__90 (__xact, \"tag\") SELECT DISTINCT pg_catalog.pg_current_xact_id(), l__91.c__0 FROM (SELECT l__91.c__0 AS c__0 FROM q__90 AS l__91 UNION ALL SELECT l__91.c__1 AS c__0 FROM q__90 AS l__91) AS l__91")
  , ("a DELETE appends its removed rows' route tuples", statementOf "delete", "WITH q__90 AS (DELETE FROM \"app\".\"Tag\" AS g__1 WHERE g__1.\"tag\" = $1 RETURNING g__1.\"tag\" AS c__0) INSERT INTO \"__grizzle__app\".\"Tag\" AS l__90 (__xact, \"tag\") SELECT DISTINCT pg_catalog.pg_current_xact_id(), l__91.c__0 FROM q__90 AS l__91")
  , ("a relation no scan binds appends one row when the write changed any", statementOf "insertWhole", "WITH q__90 AS (INSERT INTO \"app\".\"Tag\" AS g__1 (\"item\", \"tag\") SELECT $1, $2 ON CONFLICT (\"item\") DO NOTHING RETURNING true AS c__0) INSERT INTO \"__grizzle__app\".\"Tag\" AS l__90 (__xact) SELECT DISTINCT pg_catalog.pg_current_xact_id() FROM q__90 AS l__91")
  , ("a keyed UPDATE standing as its own CTE gains only the append reading it: its old and new route tuples", statementOf "keyedUpdate",
     "WITH q__1 AS MATERIALIZED (SELECT $1::int8 AS c__0, $2::int8 AS c__1), q__2 AS (UPDATE \"app\".\"Tag\" AS g__1 SET \"tag\" = g__3.c__1 FROM q__1 AS g__3 WHERE g__1.\"item\" = g__3.c__0 RETURNING WITH (OLD AS l__8, NEW AS l__9) g__1.\"item\" AS c__0, l__8.\"tag\" AS c__1, l__9.\"tag\" AS c__2), q__5 AS (INSERT INTO \"__grizzle__app\".\"Tag\" AS l__4 (__xact, \"tag\") SELECT DISTINCT pg_catalog.pg_current_xact_id(), l__5.c__0 FROM (SELECT l__5.c__1 AS c__0 FROM q__2 AS l__5 UNION ALL SELECT l__5.c__2 AS c__0 FROM q__2 AS l__5) AS l__5) SELECT l__10.c__0 FROM q__2 AS l__10")
  , ("a keyed DELETE standing as its own CTE gains only the append reading its removed rows' route tuples", statementOf "keyedDelete",
     "WITH q__1 AS MATERIALIZED (SELECT $1::int8 AS c__0, $2::int8 AS c__1), q__2 AS (DELETE FROM \"app\".\"Tag\" AS g__1 USING q__1 AS g__3 WHERE g__1.\"item\" = g__3.c__0 RETURNING g__1.\"item\" AS c__0, g__1.\"tag\" AS c__1), q__5 AS (INSERT INTO \"__grizzle__app\".\"Tag\" AS l__4 (__xact, \"tag\") SELECT DISTINCT pg_catalog.pg_current_xact_id(), l__5.c__1 FROM q__2 AS l__5) SELECT l__10.c__0 FROM q__2 AS l__10")
  , ("a keyed DELETE of a relation no scan binds appends one row when it removed any, its RETURNING one constant per removed row", statementOf "keyedDeleteWhole",
     "WITH q__1 AS MATERIALIZED (SELECT $1::int8 AS c__0, $2::int8 AS c__1), q__2 AS (DELETE FROM \"app\".\"Tag\" AS g__1 USING q__1 AS g__3 WHERE g__1.\"item\" = g__3.c__0 RETURNING g__1.\"item\" AS c__0, true AS c__1), q__5 AS (INSERT INTO \"__grizzle__app\".\"Tag\" AS l__4 (__xact) SELECT DISTINCT pg_catalog.pg_current_xact_id() FROM q__2 AS l__5) SELECT l__10.c__0 FROM q__2 AS l__10")
  , ("a keyed UPDATE of a relation no scan binds returns one constant per changed row and appends one row when it changed any", statementOf "keyedUpdateWhole",
     "WITH q__1 AS MATERIALIZED (SELECT $1::int8 AS c__0, $2::int8 AS c__1), q__2 AS (UPDATE \"app\".\"Tag\" AS g__1 SET \"tag\" = g__3.c__1 FROM q__1 AS g__3 WHERE g__1.\"item\" = g__3.c__0 RETURNING WITH (OLD AS l__8, NEW AS l__9) g__1.\"item\" AS c__0, true AS c__1), q__5 AS (INSERT INTO \"__grizzle__app\".\"Tag\" AS l__4 (__xact) SELECT DISTINCT pg_catalog.pg_current_xact_id() FROM q__2 AS l__5) SELECT l__10.c__0 FROM q__2 AS l__10")
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
     "WITH q__90 AS (INSERT INTO \"app\".\"Tag\" AS g__1 (\"item\", \"tag\") SELECT $1, $2 ON CONFLICT (\"item\") DO NOTHING RETURNING g__1.\"tag\" AS c__0) INSERT INTO \"__grizzle__app\".\"Tag\" AS l__90 (__xact, \"tag\") SELECT DISTINCT pg_catalog.pg_current_xact_id(), l__91.c__0 FROM q__90 AS l__91 ON CONFLICT DO NOTHING")
  , ("an INSERT returning its program's items returns them first, by position, beside the append", statementOf "insertReturning",
     "WITH q__90 AS (INSERT INTO \"app\".\"Tag\" AS g__1 (\"item\", \"tag\") SELECT $1, $2 ON CONFLICT (\"item\") DO NOTHING RETURNING g__1.\"item\" AS c__0, g__1.\"tag\" AS c__1), q__91 AS (INSERT INTO \"__grizzle__app\".\"Tag\" AS l__90 (__xact, \"tag\") SELECT DISTINCT pg_catalog.pg_current_xact_id(), l__91.c__1 FROM q__90 AS l__91 ON CONFLICT DO NOTHING) SELECT l__91.c__0 FROM q__90 AS l__91")
  , ("an UPDATE appends the old and the new route tuples", statementOf "update", "WITH q__90 AS (UPDATE \"app\".\"Tag\" AS g__1 SET \"tag\" = $2 WHERE g__1.\"tag\" = $1 RETURNING WITH (OLD AS l__92, NEW AS l__93) l__92.\"tag\" AS c__0, l__93.\"tag\" AS c__1) INSERT INTO \"__grizzle__app\".\"Tag\" AS l__90 (__xact, \"tag\") SELECT DISTINCT pg_catalog.pg_current_xact_id(), l__91.c__0 FROM (SELECT l__91.c__0 AS c__0 FROM q__90 AS l__91 UNION ALL SELECT l__91.c__1 AS c__0 FROM q__90 AS l__91) AS l__91 ON CONFLICT DO NOTHING")
  , ("a DELETE appends its removed rows' route tuples", statementOf "delete", "WITH q__90 AS (DELETE FROM \"app\".\"Tag\" AS g__1 WHERE g__1.\"tag\" = $1 RETURNING g__1.\"tag\" AS c__0) INSERT INTO \"__grizzle__app\".\"Tag\" AS l__90 (__xact, \"tag\") SELECT DISTINCT pg_catalog.pg_current_xact_id(), l__91.c__0 FROM q__90 AS l__91 ON CONFLICT DO NOTHING")
  , ("a relation no scan binds appends one row when the write changed any", statementOf "insertWhole", "WITH q__90 AS (INSERT INTO \"app\".\"Tag\" AS g__1 (\"item\", \"tag\") SELECT $1, $2 ON CONFLICT (\"item\") DO NOTHING RETURNING true AS c__0) INSERT INTO \"__grizzle__app\".\"Tag\" AS l__90 (__xact) SELECT DISTINCT pg_catalog.pg_current_xact_id() FROM q__90 AS l__91 ON CONFLICT DO NOTHING")
  , ("a keyed UPDATE standing as its own CTE gains only the append reading it: its old and new route tuples", statementOf "keyedUpdate",
     "WITH q__1 AS MATERIALIZED (SELECT $1::int8 AS c__0, $2::int8 AS c__1), q__2 AS (UPDATE \"app\".\"Tag\" AS g__1 SET \"tag\" = g__3.c__1 FROM q__1 AS g__3 WHERE g__1.\"item\" = g__3.c__0 RETURNING WITH (OLD AS l__8, NEW AS l__9) g__1.\"item\" AS c__0, l__8.\"tag\" AS c__1, l__9.\"tag\" AS c__2), q__5 AS (INSERT INTO \"__grizzle__app\".\"Tag\" AS l__4 (__xact, \"tag\") SELECT DISTINCT pg_catalog.pg_current_xact_id(), l__5.c__0 FROM (SELECT l__5.c__1 AS c__0 FROM q__2 AS l__5 UNION ALL SELECT l__5.c__2 AS c__0 FROM q__2 AS l__5) AS l__5 ON CONFLICT DO NOTHING) SELECT l__10.c__0 FROM q__2 AS l__10")
  , ("a keyed DELETE standing as its own CTE gains only the append reading its removed rows' route tuples", statementOf "keyedDelete",
     "WITH q__1 AS MATERIALIZED (SELECT $1::int8 AS c__0, $2::int8 AS c__1), q__2 AS (DELETE FROM \"app\".\"Tag\" AS g__1 USING q__1 AS g__3 WHERE g__1.\"item\" = g__3.c__0 RETURNING g__1.\"item\" AS c__0, g__1.\"tag\" AS c__1), q__5 AS (INSERT INTO \"__grizzle__app\".\"Tag\" AS l__4 (__xact, \"tag\") SELECT DISTINCT pg_catalog.pg_current_xact_id(), l__5.c__1 FROM q__2 AS l__5 ON CONFLICT DO NOTHING) SELECT l__10.c__0 FROM q__2 AS l__10")
  , ("a keyed DELETE of a relation no scan binds appends one row when it removed any, its RETURNING one constant per removed row", statementOf "keyedDeleteWhole",
     "WITH q__1 AS MATERIALIZED (SELECT $1::int8 AS c__0, $2::int8 AS c__1), q__2 AS (DELETE FROM \"app\".\"Tag\" AS g__1 USING q__1 AS g__3 WHERE g__1.\"item\" = g__3.c__0 RETURNING g__1.\"item\" AS c__0, true AS c__1), q__5 AS (INSERT INTO \"__grizzle__app\".\"Tag\" AS l__4 (__xact) SELECT DISTINCT pg_catalog.pg_current_xact_id() FROM q__2 AS l__5 ON CONFLICT DO NOTHING) SELECT l__10.c__0 FROM q__2 AS l__10")
  , ("a keyed UPDATE of a relation no scan binds returns one constant per changed row and appends one row when it changed any", statementOf "keyedUpdateWhole",
     "WITH q__1 AS MATERIALIZED (SELECT $1::int8 AS c__0, $2::int8 AS c__1), q__2 AS (UPDATE \"app\".\"Tag\" AS g__1 SET \"tag\" = g__3.c__1 FROM q__1 AS g__3 WHERE g__1.\"item\" = g__3.c__0 RETURNING WITH (OLD AS l__8, NEW AS l__9) g__1.\"item\" AS c__0, true AS c__1), q__5 AS (INSERT INTO \"__grizzle__app\".\"Tag\" AS l__4 (__xact) SELECT DISTINCT pg_catalog.pg_current_xact_id() FROM q__2 AS l__5 ON CONFLICT DO NOTHING) SELECT l__10.c__0 FROM q__2 AS l__10")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  , ("the write's outermost advice moves under its CTE; a subplan's stays", either id snd built,
     "SEQ_SCAN(g__1@q__90) NO_GATHER(g__1@q__3)") ]
