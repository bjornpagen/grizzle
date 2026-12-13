module Grizzle.Lower.Change

-- A write's changes as the statements of its function: each change of a call, in strata order, one statement over its
-- planned input (Lower.Input): insert, put, update and delete by key, each stated at `lowerChange`. Refused by name
-- (NotImplemented, GZ0090) at the program's node: loads, first-writer-wins, guards, read-backs, an assignment other
-- than a column-for-column copy of the input, a change setting a key attribute, and an update whose input is not
-- proved to hold at most one row per target key. Nothing is approximated: a refused form never reaches SQL.

import Data.List
import Data.List1
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Name
import Grizzle.Scalar.Sql
import Grizzle.Sql.Ast
import Grizzle.Sql.Advice
import Grizzle.Sql.PlPgSql
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Logical.Write
import Grizzle.Logical.Sql
import Grizzle.Analysis.Index
import Grizzle.Analysis.Bounds
import Grizzle.Analysis.Closure
import Grizzle.Plan.Select
import Grizzle.Plan.Project
import Grizzle.Plan.Rel
import Grizzle.Plan.Dml


import Grizzle.Lower.Input
%default total

------------------------------------------------------------------------------------------------------------------------
-- Assignments

||| Which operation an assignment is read for: an insert writes every attribute (a kept attribute has no stored row
||| to keep); an update keeps what it does not set.
data AssignFor = ForInsert | ForUpdate

-- Each written attribute (its name) with the input column it copies, in the target's order.
copies : AssignFor -> (fs : List Attribute) -> Assignment [hin] fs -> Either WriteFault (List (String, Nat))
copies _ [] AssignNil = Right []
copies for (f :: fs) (AssignFrom e rest) = do
  c <- case e of
    ECol _ c => Right (colPos c)
    _ => Left (Unsupported ("attribute " ++ attributeName f ++ " written from a computed term of the input"))
  cs <- copies for fs rest
  Right ((attributeName f, c) :: cs)
copies _ (f :: _) (AssignFilled _) = Left (Unsupported ("an attribute the database fills (" ++ attributeName f ++ ")"))
copies ForInsert (f :: _) (AssignKept _) = Left (Broken ("an insert keeping attribute " ++ attributeName f))
copies ForUpdate (_ :: fs) (AssignKept rest) = copies ForUpdate fs rest

-- Every input column copied exactly once, in the input's order: each written attribute (target name) paired with the
-- input attribute it copies (source name), sorted by input column, so an INSERT's column list matches its SELECT's
-- (which lists the input heading in order).
byInputColumn : (hin : Heading) -> List (String, Nat) -> Either WriteFault (List1 (String, String))
byInputColumn hin cs =
  let sorted = sortBy (\a, b => compare (snd a) (snd b)) cs in
  if map snd sorted == take (length sorted) [0 .. length (attributes hin)] && length sorted == length (attributes hin)
    then case zipWith (\w, a => (fst w, attributeName a)) sorted (attributes hin) of
           [] => Left (Unsupported "a change writing no attribute")
           (x :: xs) => Right (x ::: xs)
    else Left (Unsupported "a change whose input columns are not each written exactly once")

------------------------------------------------------------------------------------------------------------------------
-- Changes

dmlOut : DmlProjection -> Either WriteFault SqlBody
dmlOut (DmlProjected (StmtInsert i) a) = Right (BodyInsert i)
dmlOut (DmlProjected (StmtUpdate u) a) = Right (BodyUpdate u)
dmlOut (DmlProjected (StmtDelete d) a) = Right (BodyDelete d)
dmlOut (DmlProjected _ _) = Left (Broken "a change projected to a statement other than INSERT, UPDATE or DELETE")
dmlOut (DmlFailed _) = Left (Broken "a planned statement failed to project")

adviceOf : DmlProjection -> Advice
adviceOf (DmlProjected _ a) = a
adviceOf (DmlFailed _) = noAdvice

-- Each written attribute with its input column's position (the input lists its heading in order).
inputPositions : List (String, String) -> List (String, Nat)
inputPositions ws = zip (map fst ws) [0 .. length ws]

-- Every attribute of every key of the target, by name.
keyAttributes : Heading -> NonEmpty (NonEmpty Nat) -> List String
keyAttributes h ks = concatMap (\k => concatMap nameAt (neToList k)) (neToList ks)
  where
    nameAt : Nat -> List String
    nameAt p = case indexList p (attributes h) of
      Found a => [attributeName a]
      Missing => []

||| What one change's statement does to its table, for the writer role's privileges (Ddl.Plan grants exactly this):
||| the columns it inserts, the key a put conflicts on and the columns it sets, the key an update or delete seeks and
||| the columns an update sets.
public export
data Writes : Type where
  Inserts : (cols : List1 SqlIdent) -> Writes
  Puts : (cols : List1 SqlIdent) -> (conflictKey : List1 SqlIdent) -> (sets : List SqlIdent) -> Writes
  Updates : (key : List1 SqlIdent) -> (sets : List1 SqlIdent) -> Writes
  Deletes : (key : List1 SqlIdent) -> Writes

||| What one change touches: the table it writes and how, and the tables its input reads (whole rows).
public export
record Footprint where
  constructor MkFootprint
  table : QualIdent
  writes : Writes
  reads : List QualIdent

||| One change lowered: its statement and its footprint.
public export
record LoweredChange where
  constructor MkLoweredChange
  statement : PlStmt
  footprint : Footprint

-- The tables a change's input reads.
inputTables : CatalogRender -> Rel [] [] h -> List QualIdent
inputTables cat (Join _ atoms _ _ _ _) = concatMap (\r => case r of { TableRead q _ => [catTable cat q]; _ => [] }) (atomReads atoms)
inputTables _ _ = []

-- The target's primary key, each attribute paired with the input attribute that gives it.
keyPairs : (String -> SqlIdent) -> List String -> List1 (String, String) -> Either WriteFault (List1 (SqlIdent, SqlIdent))
keyPairs attr pkNames written = do
  key <- traverse (\k => case lookupAssoc k (forget written) of
            Found src => Right (attr k, attr src)
            Missing => Left (Unsupported ("a change whose input does not give the key attribute " ++ k))) pkNames
  case key of
    [] => Left (Broken "a primary key of no attribute")
    (x :: xs) => Right (x ::: xs)

-- The planned seek of the target's primary key (Analysis.Index demands it for every keyed change).
keySeek : WriteEnv -> QualName -> NonEmpty Nat -> Either WriteFault FoundSeek
keySeek env rel pk = case findSeek env.demands env.planned.seeks rel (map toB32 (neToList pk)) of
  Found f => Right f
  Missing => Left (Broken ("no planned seek of " ++ relText rel ++ "'s key"))

-- An insert's statement: every attribute of the target from the input, the planned input as its SELECT, and the
-- key conflict `onConflict` makes of it.
-- An insert of every attribute from the planned input, its advice under `plan` (the statement itself, or the CTE a
-- co-write puts it in), and its columns.
insertOf : WriteEnv -> PlanOf -> QualIdent -> (th : Heading) -> (hin : Heading) -> Rel [] [] hin
        -> Assignment [hin] (attributes th) -> (List1 (String, String) -> Either WriteFault OnConflict)
        -> Either WriteFault (InsertStmt, Advice, List1 SqlIdent)
insertOf env plan target th hin input asg onConflict = do
  cols <- copies ForInsert (attributes th) asg >>= byInputColumn hin
  if length (forget cols) == length (attributes th) then Right ()
    else Left (Broken "an insert writing fewer attributes than its relation has")
  conflict <- onConflict cols
  pr <- planInput env 0 input
  let ic = map (catAttribute env.catalogue . fst) cols
  case (statementOf NoOffset pr.entry, adviceUnder plan pr.entry) of
    (Right q, Right items) =>
      Right (MkInsertStmt [] target (aliasIdent pr.nextFree) ic (InsertSelect q) conflict NoRowsReturned, MkAdvice items, ic)
    _ => Left (Broken "a planned insert failed to project")

insertStmt : WriteEnv -> QualIdent -> (th : Heading) -> (hin : Heading) -> Rel [] [] hin -> Assignment [hin] (attributes th)
          -> (List1 (String, String) -> Either WriteFault OnConflict) -> Either WriteFault (PlStmt, List1 SqlIdent)
insertStmt env target th hin input asg onConflict = do
  (ins, advice, cols) <- insertOf env Outermost target th hin input asg onConflict
  Right (PlRun advice (BodyInsert ins) NoCapture, cols)

||| A co-written group: the inserts into relations whose immediate inclusions form one strongly connected component
||| (a mirror), which no order of separate statements can write (each statement's foreign keys are checked at its own
||| end). One statement, each insert a data-modifying CTE `l_i` (its plan advised under that name), so PostgreSQL
||| checks every foreign key after all of them. Each insert as `lowerChange` states it; any other operation in a
||| co-written group is refused by name.
export
lowerCoWrite : WriteEnv -> List1 Change -> Either WriteFault (PlStmt, List1 Footprint)
lowerCoWrite env cs = do
  parts <- traverse part (zip [0 .. length (forget cs)] (forget cs))
  case parts of
    [] => Left (Broken "an empty co-written group")
    (p :: ps) =>
      let ctes = map (\(n, ins, _, _) => MkCte n [] CteDefault (BodyInsert ins)) (p :: ps)
          advice = MkAdvice (concatMap (\(_, _, MkAdvice items, _) => items) (p :: ps))
          one = MkSelectCore SelectAll (SelectExpr (ELit (LitInt 1)) DerivedLabel ::: []) [] NoWhere [] NoHaving
      in Right ( PlRun advice (BodySelect (MkSelectStmt False ctes (BodySingle one) [] NoLimit NoOffset NoRowLock)) NoCapture
               , map (\(_, _, _, f) => f) (p ::: ps) )
  where
    part : (Nat, Change) -> Either WriteFault (SqlIdent, InsertStmt, Advice, Footprint)
    part (i, MkChange (InsertOp RefuseConflict) th tref hin input [] asg) = do
      let name = spell (LowerAlias (toB32 i))
          target = catTable env.catalogue (relRefName tref)
      (ins, advice, cols) <- insertOf env (Subplan name) target th hin input asg (\_ => Right NoConflict)
      Right (name, ins, advice, MkFootprint target (Inserts cols) (inputTables env.catalogue input))
    part (_, MkChange (InsertOp RefuseConflict) _ _ _ _ (_ :: _) _) = Left (Unsupported "a guard on a change")
    part _ = Left (Unsupported "a co-written group (a mirror of inclusions) changing rows other than by insert")

||| One change as a body statement. Each statement numbers its own occurrences and fences from 0.
|||
||| - insert: `INSERT … SELECT`; a key conflict raises the key's 23505.
||| - put: the same with `ON CONFLICT (primary key) DO UPDATE SET` every non-key attribute from `excluded` (`DO
|||   NOTHING` when every attribute is the key's); two input rows of one key raise 21000 ("cannot affect row a second
|||   time"), never one silently applied. A relation with a key beside its primary key is refused: a put rewriting
|||   it row by row can fail on a permutation PostgreSQL checks per row.
||| - update: `UPDATE … FROM` the fenced input on the primary key's seek, only when the input is proved unique on that
|||   key (UPDATE … FROM applies one arbitrary row of a repeated key); no key attribute is set.
||| - delete: `DELETE … USING` the fenced input on the primary key's seek; the input gives exactly the key. A repeated
|||   key deletes once (deletion is idempotent). Referencing rows are PostgreSQL's: a native foreign key restricts
|||   (23503) or cascades as Ddl.Objects declared it.
export
lowerChange : WriteEnv -> Change -> Either WriteFault LoweredChange
lowerChange env (MkChange op th tref hin input guards asg) = do
  case guards of
    [] => Right ()
    _ => Left (Unsupported "a guard on a change")
  let target = catTable env.catalogue (relRefName tref)
      attr = catAttribute env.catalogue
      MkNonEmpty pk alternates = relRefKeys tref
      pkNames = keyAttributes th (MkNonEmpty pk [])
      done : PlStmt -> Writes -> Either WriteFault LoweredChange
      done st wr = Right (MkLoweredChange st (MkFootprint target wr (inputTables env.catalogue input)))
  case op of
    InsertOp RefuseConflict => do
      (st, cols) <- insertStmt env target th hin input asg (\_ => Right NoConflict)
      done st (Inserts cols)
    PutOp => do
      case alternates of
        [] => Right ()
        _ => Left (Unsupported "a put into a relation with a key beside its primary key")
      pkCols <- case map attr pkNames of
        [] => Left (Broken "a primary key of no attribute")
        (c :: cs) => Right (c ::: cs)
      let setsOf = \cols => filter (\n => not (elem n pkNames)) (map fst (forget cols))
      (st, cols) <- insertStmt env target th hin input asg (\cols =>
        Right (case setsOf cols of
          [] => ConflictNothing (ConflictCols pkCols)
          (n :: ns) => ConflictUpdate (ConflictCols pkCols)
                         (map (\m => MkSetAssign (attr m) (EExcluded (attr m))) (n ::: ns)) NoWhere))
      done st (Puts cols pkCols (filter (\c => not (elem c (forget pkCols))) (forget cols)))
    UpdateOp => do
      written <- copies ForUpdate (attributes th) asg >>= byInputColumn hin
      let keys = keyAttributes th (relRefKeys tref)
          fence = fenceIdent 0
      key <- keyPairs attr pkNames written
      sets <- traverse (\(n, c) => if elem n keys
                          then Left (Unsupported ("an update setting key attribute " ++ n))
                          else Right (MkSetAssign (attr n) (ECol fence (attr c))))
                       (filter (\nc => not (elem (fst nc) pkNames)) (forget written))
      sets1 <- case sets of
        [] => Left (Unsupported "an update setting no attribute")
        (x :: xs) => Right (x ::: xs)
      unique <- uniqueOn input (map snd (filter (\kc => elem (fst kc) pkNames) (inputPositions (forget written))))
      if unique then Right ()
        else Left (Unsupported "an update whose input may hold two rows of one key (a relation parameter proves no key)")
      pr <- planInput env 1 input
      MkFoundSeek ix _ _ seek <- keySeek env (relRefName tref) pk
      let dml = projectDml (DmlUpdate target pr.nextFree ix (env.indexIdent ix) seek key sets1 [] 0 NoReturning) pr.entry
      b <- dmlOut dml
      done (PlRun (adviceOf dml) b NoCapture) (Updates (map fst key) (map (\(MkSetAssign c _) => c) sets1))
    DeleteOp => do
      written <- copies ForUpdate (attributes th) asg >>= byInputColumn hin
      if sort (map fst (forget written)) == sort pkNames then Right ()
        else Left (Unsupported "a delete whose input is not exactly its relation's primary key")
      key <- keyPairs attr pkNames written
      pr <- planInput env 1 input
      MkFoundSeek ix _ _ seek <- keySeek env (relRefName tref) pk
      let dml = projectDml (DmlDelete target pr.nextFree ix (env.indexIdent ix) seek key [] 0 NoRowsReturned) pr.entry
      b <- dmlOut dml
      done (PlRun (adviceOf dml) b NoCapture) (Deletes (map fst key))
    InsertOp FirstWriterWins => Left (Unsupported "a first-writer-wins insert")

||| Every change of a program, in strata order.
export
lowerChanges : WriteEnv -> List Change -> Either WriteFault (List LoweredChange)
lowerChanges env = traverse (lowerChange env)

||| The forms a program must not hold for this slice to lower it, checked before any statement is planned.
export
admitWrite : WriteIR -> Either WriteFault ()
admitWrite ir = do
  case ir.mode of
    CallMode => Right ()
    LoadMode => Left (Unsupported "a load")
  case ir.readBacks of
    [] => Right ()
    _ => Left (Unsupported "a write's read-back")
