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

||| The statements founding the keys of the rows a change added in its write-once group's founding table: `layer` and
||| `group` name the table (of the group `decl`), `columns` its key columns (Ddl.Objects.foundingKeyColumns), `added`
||| the arrays the change's added rows' lead columns are captured into, each beside its member column, in the group
||| key's order (one to one with `columns`). The founding insert, then the check refusing a key another transaction
||| founded.
export
<<<<<<< a76059a9bd4809c00233b3a36df8e8d6878aec07:compiler/src/Grizzle/Lower/Founding.idr
<<<<<<< 1ee6c7d4ab3ad0341b433a7808104bc2b69cc3ba:compiler/src/Grizzle/Lower/Founding.idr
foundingStmts : {0 cat : Catalogue} -> {0 rp : RobustPlan cat} -> {ar : Nat} -> (decl : QualName) -> RootName -> (layer, group : UserName) -> (columns : NonEmpty SqlIdent)
             -> (added : NonEmpty (SqlIdent, SqlIdent)) -> Either Ice (List (PlStmt (installationEvidence rp) ar))
foundingStmts q root l n columns added = do
  labelled <- labels (neToList added) (neToList columns)
=======
=======
>>>>>>> 80974e9f6c25ef7bfde492b5e5e32d3c6f16d2ed:compiler/lower/src/Grizzle/Lower/Founding.idr
foundingStmts : {0 cat : Catalogue} -> {0 rp : RobustPlan cat} -> {ar : Nat} -> RootName -> Signature r -> (decl : QualName) -> (layer, group : IdentName) -> (columns : NonEmpty SqlIdent)
             -> GroupKey -> Either Ice (List (PlStmt (installationEvidence rp) ar))
foundingStmts root sig q l n columns key@(MkGroupKey (MkNonEmpty k0 ks) (t0 :& rest)) = do
  let ref = KeyedGroup (Declared q)
      terms = (k0 ** t0) :: keyTermsOf rest
  from <- keyFromOf ref key
  values <- traverse (\(k ** t) => keyValueExpr ref sig k t) terms
  (items, filter) <- keyFromItems ref sig from
  labelled <- labels (values) (neToList columns)
>>>>>>> 825496a3f9e6726ccd969655f6c5d63584621c80:compiler/lower/src/Grizzle/Lower/Founding.idr
  let table = Internals root (Founding l n)
      founder = spell (Fixed XactColumn)
      f = spell (Alias 1)
      nw = spell (Alias 2)
      cols1 = toList1 columns
      items = [FromUnnest (map (EVar . fst) (toList1 added)) rowsAlias (FnCols (map snd (neToList added)))]
      -- the keys of the rows the change added, each once
      keys : SelectStmt ar
      keys = MkSelectStmt [] (BodySingle (MkSelectCore SelectDistinctAll labelled items NoWhere [] NoHaving)) [] NoLimit NoOffset
      found = MkInsertStmt [] table f (appendLast cols1 founder)
                (InsertSelect (MkSelectStmt [] (BodySingle (MkSelectCore SelectDistinctAll
                   (appendLast labelled (SelectExpr thisTransaction (Labelled founder))) items NoWhere [] NoHaving))
                   [] NoLimit NoOffset))
                (ConflictNothing (ConflictCols cols1)) NoRowsReturned
      violation = MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (map (\c => SelectExpr (ECol f c) (Labelled c)) cols1)
                    [FromTable table f, FromSubquery NonLateral keys nw]
                    (whereHolds (EBinOp OpAnd (keyJoin f nw columns) (EBinOp OpNeq (ECol f founder) thisTransaction))) [] NoHaving))
                    [] NoLimit NoOffset
  -- both read only the internals schema's founding table and the change's own captured arrays: no relation a plan
  -- could order, so each runs under no advice, decided over its body
  foundAdvice <- internalsOnly (BodyInsert found)
  checkAdvice <- internalsOnly (BodySelect violation)
  Right [ PlRun (BodyInsert found) foundAdvice NoCapture
        , PlCheck (MkCheckSpec KeyFoundedElsewhere (spell (FoundingKey l n)) cols1 violation checkAdvice) ]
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
