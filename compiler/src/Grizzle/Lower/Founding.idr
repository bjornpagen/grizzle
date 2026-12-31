||| A write-once lock group's founding (v1's sealed unit): every row of every member at a key is written by the
||| transaction that founded the key, and never changed. A write inserting member rows founds each key a row it adds
||| lies at, in the group's founding table (Ddl.Objects.foundingObjects): one statement right after the change inserts
||| the keys of the rows the change added (its RETURNING capture, the arrays its function appends the added rows' lead
||| columns to) under this transaction, ON CONFLICT DO NOTHING (a key another transaction founded keeps its founder; one
||| founded by a transaction still in flight is waited for, as a speculative insertion waits), and a check right after
||| it refuses the call where a key holds another transaction (23503, foreign_key_violation, under the founding table's
||| primary key, the keys in DETAIL): at READ COMMITTED that check's snapshot is taken after the insert's wait, so it
||| reads the founder the insert waited for. A row its conflict skipped (an exact replay's) is no row the change added,
||| so a replay founds nothing and is refused nothing; a row that differs from the stored one under its key is the
||| change's own conflict's to refuse. pg_current_xact_id() is the top-level transaction's id (xid8, never reused in a
||| cluster), so a call's statements and the same transaction's later calls found alike.
module Grizzle.Lower.Founding

import Data.List
import Data.List1
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.TypeSpelling
import Grizzle.Refusal
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.Advice
import Grizzle.Sql.PlPgSql
import Grizzle.Check.Catalogue
import Grizzle.Analysis.Catalogue
import Grizzle.Lower.Locks
import Grizzle.Analysis.Robust
import Grizzle.Analysis.LockId

%default total

-- `f.k = n.k`, column by column.
keyJoin : {p : Nat} -> SqlIdent -> SqlIdent -> NonEmpty SqlIdent -> SqlExpr p NotNull
keyJoin f n (MkNonEmpty k ks) = foldl (\acc, c => EBinOp OpAnd acc (eq c)) (eq k) ks
  where
    eq : SqlIdent -> SqlExpr p NotNull
    eq c = EBinOp OpEq (ECol f c) (ECol n c)

thisTransaction : {p : Nat} -> SqlExpr p NotNull
thisTransaction = EFnCall (Catalog FnPgCurrentXactId) []

toList1 : NonEmpty a -> List1 a
toList1 (MkNonEmpty x xs) = x ::: xs

||| The consolidated statements founding the keys of every row a write's changes added in one write-once group's founding
||| table (`batches`: one `(array, memberCol)` batch per change inserting into a member of the group): `layer` and `group`
||| name the table (of the group `decl`), `columns` its key columns (Ddl.Objects.foundingKeyColumns). All distinct keys
||| across the batches are unioned and sorted `ORDER BY <columns> OFFSET 0` before `INSERT ... ON CONFLICT DO NOTHING`,
||| so PostgreSQL never plans an unordered HashAggregate whose bucket-resize order flips across concurrent batch sizes
||| (40P01), and a multi-change write targeting one group runs one ordered founding insert rather than one per change.
export
consolidatedFoundingStmts : {0 cat : Catalogue} -> {0 rp : RobustPlan cat} -> {ar : Nat} -> (decl : QualName) -> RootName -> (layer, group : IdentName)
                         -> (columns : NonEmpty SqlIdent) -> (batches : NonEmpty (NonEmpty (SqlIdent, SqlIdent)))
                         -> Either Ice (List (PlStmt (installationEvidence rp) ar))
consolidatedFoundingStmts q root l n columns batches = do
  let table = Internals root (Founding l n)
      founder = spell (Fixed XactColumn)
      f = spell (Alias 1)
      nw = spell (Alias 2)
      cols1 = toList1 columns
      keyOrder : List (OrderItem ar)
      keyOrder = map (\c => MkOrderItem (EUnqualCol c) SortAsc) (neToList columns)
  keyCore0 <- keyCore (neHead batches)
  keyCores <- traverse keyCore (neTail batches)
  foundCore0 <- foundCore (neHead batches)
  foundCores <- traverse foundCore (neTail batches)
  let keysBody : SelectBody ar
      keysBody = case keyCores of
        [] => BodySingle keyCore0
        (c :: cs) => BodyUnion UnionDistinct keyCore0 (c ::: cs)
      foundBody : SelectBody ar
      foundBody = case foundCores of
        [] => BodySingle foundCore0
        (c :: cs) => BodyUnion UnionDistinct foundCore0 (c ::: cs)
      -- the keys of the rows the changes added, each once
      keys : SelectStmt ar
      keys = MkSelectStmt [] keysBody [] NoLimit NoOffset
      -- sorted in ascending group-key order under OFFSET 0 (optimization fence) so concurrent founding batches lock
      -- keys in one global ascending order under plan_cache_mode = force_generic_plan
      orderedFound : SelectStmt ar
      orderedFound = MkSelectStmt [] foundBody keyOrder NoLimit OffsetFence
      found = MkInsertStmt [] table f (appendLast cols1 founder)
                (InsertSelect orderedFound)
                (ConflictNothing (ConflictCols cols1)) NoRowsReturned
      violation = MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (map (\c => SelectExpr (ECol f c) (Labelled c)) cols1)
                    [FromTable table f, FromSubquery NonLateral keys nw]
                    (whereHolds (EBinOp OpAnd (keyJoin f nw columns) (EBinOp OpNeq (ECol f founder) thisTransaction))) [] NoHaving))
                    [] NoLimit NoOffset
  -- both read only the internals schema's founding table and the changes' own captured arrays: no relation a plan
  -- could order, so each runs under no advice, decided over its body
  foundAdvice <- internalsOnly (BodyInsert found)
  checkAdvice <- internalsOnly (BodySelect violation)
  Right [ PlRun (BodyInsert found) foundAdvice NoCapture
        , PlCheck GuardDefault (MkCheckSpec KeyFoundedElsewhere (spell (FoundingKey l n)) cols1 violation checkAdvice) ]
  where
    internalsOnly : (b : SqlBody ar) -> Either Ice (Advised (installationEvidence rp) b)
    internalsOnly b with (relationsNamed b) proof none
      _ | [] = Right (Internal none)
      _ | (_ :: _) = Left (MkIce InLowerLocks (Unproduced ShapeNotProjecting (SubjectDecl (MkDeclPath DeclLockGroup q))))
    appendLast : List1 a -> a -> List1 a
    appendLast (x ::: xs) y = x ::: (xs ++ [y])
    unpaired : Either Ice (List1 (SelectItem ar))
    unpaired = Left (MkIce InLowerLocks (LengthsDiffer PairArguments (SubjectDecl (MkDeclPath DeclLockGroup q))))
    -- each added lead column under its founding column's name; the lead and the table's columns pair one to one
    labels : List (SqlIdent, SqlIdent) -> List SqlIdent -> Either Ice (List1 (SelectItem ar))
    labels ((_, m) :: ms) (c :: cs) =
      if length ms /= length cs then unpaired
      else Right (SelectExpr (ECol rowsAlias m) (Labelled c) ::: zipWith (\(_, m'), c' => SelectExpr (ECol rowsAlias m') (Labelled c')) ms cs)
    labels _ _ = unpaired
    batchItems : NonEmpty (SqlIdent, SqlIdent) -> List (FromItem ar)
    batchItems b = [FromUnnest (map (EVar . fst) (toList1 b)) rowsAlias (FnCols (map snd (neToList b)))]
    keyCore : NonEmpty (SqlIdent, SqlIdent) -> Either Ice (SelectCore ar)
    keyCore b = map (\labelled => MkSelectCore SelectDistinctAll labelled (batchItems b) NoWhere [] NoHaving)
                    (labels (neToList b) (neToList columns))
    foundCore : NonEmpty (SqlIdent, SqlIdent) -> Either Ice (SelectCore ar)
    foundCore b = map (\labelled => MkSelectCore SelectDistinctAll
                         (appendLast labelled (SelectExpr thisTransaction (Labelled (spell (Fixed XactColumn)))))
                         (batchItems b) NoWhere [] NoHaving)
                      (labels (neToList b) (neToList columns))

||| The statements founding the keys of the rows a change added in its write-once group's founding table: `layer` and
||| `group` name the table (of the group `decl`), `columns` its key columns (Ddl.Objects.foundingKeyColumns), `added`
||| the arrays the change's added rows' lead columns are captured into, each beside its member column, in the group
||| key's order (one to one with `columns`). The ordered founding insert (`ORDER BY <columns> OFFSET 0`), then the check
||| refusing a key another transaction founded.
export
foundingStmts : {0 cat : Catalogue} -> {0 rp : RobustPlan cat} -> {ar : Nat} -> (decl : QualName) -> RootName -> (layer, group : IdentName) -> (columns : NonEmpty SqlIdent)
             -> (added : NonEmpty (SqlIdent, SqlIdent)) -> Either Ice (List (PlStmt (installationEvidence rp) ar))
foundingStmts q root l n columns added = consolidatedFoundingStmts q root l n columns (MkNonEmpty added [])
