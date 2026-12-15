module RankDdl

-- A rank index's DDL for the fixture table `Qti.entry` (kind text, updatedAt int8, ordinal int8, identifier text of at
-- most 400 bytes), ranked by (updatedAt, ordinal, identifier) within each kind: its node table with its fill, then its
-- Insert, Delete, Select of both directions and Apply, each statement ending `;` on a line of its own.

import Data.List
import Data.List1
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.Rank
import Grizzle.Check.Schema.KeySize
import Grizzle.Refusal
import Grizzle.Sql.Print
import Grizzle.Ddl.Role
import Grizzle.Ddl.Function
import Grizzle.Ddl.Object
import Grizzle.Ddl.Print
import Grizzle.Ddl.Rank
import Grizzle.Sql.RankName
import Grizzle.Sql.PlPgSql
import System

%default total

covering
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
user : String -> IdentName
user s = case identName s of
  IsIdentName u => u
  NotIdentName _ => user "Fallback"
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
user : String -> UserName
user s = case userName s of
  IsUserName u => u
  NotUserName _ _ => user "Fallback"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

covering
root : RootName
root = user "Qti"

covering
column : String -> SqlType -> Nat -> Align -> RankColumn
column n t b a = MkRankColumn (spell (UserColumn (user n))) t b a

covering
shape : RankShape
shape =
  rankShape root (spellIn (UserSchema root) (UserRelation (user "entry")))
    [column "kind" (TyBuiltin TText) 68 Align4]
    (column "updatedAt" (TyBuiltin TInt8) 8 Align8 ::: [column "ordinal" (TyBuiltin TInt8) 8 Align8, column "identifier" (TyBuiltin TText) 404 Align4])

-- An object's statements, each ending `;` on its own line.
statements : DbObject NoBodies -> List String
statements o = map (\s => Grizzle.Sql.Print.render s ++ "\n;") (neToList (ddlSql o))

covering
owner : RoleRef InternalsRole
owner = roleRef (MkRoleObj (spell (InternalsRole root)) InternalsRole ())

-- A rank function of the fixture, its parameters within FUNC_MAX_ARGS.
covering
fnOf : RankFn -> IO FunctionObj
fnOf f with ((length (rankParams shape f) + outColumns (rankResult shape f) <= 100)) proof p
  _ | True = pure (mintRank (rankFnName root shape f) shape f p owner [] AdviceOff)
  _ | False = do putStrLn "a rank function past FUNC_MAX_ARGS"; exitFailure

-- A rank whose identity is wider than PostgreSQL's 63-byte names, by its last order column: two of them differ only
-- past byte 63, and their names, digests of their identities, still differ.
covering
wideShape : String -> RankShape
wideShape last =
  rankShape root shape.table
    (map (\n => column n (TyBuiltin TInt8) 8 Align8) ["scope_column_number_one", "scope_column_number_two", "scope_column_number_three"])
    (column last (TyBuiltin TInt8) 8 Align8 ::: [])

-- Two ranks of one name would share a node table: a rank's names cover its relation, its scope and its order (the
-- scope's columns apart from the order's), so a rank differing in any one is another table; a direction is one index's
-- (ascending and descending read one node table), its Select its own function.
covering
nameFailures : List String
nameFailures =
  let unscoped = rankShape root shape.table [] (column "kind" (TyBuiltin TText) 68 Align4 ::: forget shape.order)
      other = rankShape root (spellIn (UserSchema root) (UserRelation (user "other"))) shape.scope shape.order
      reordered = rankShape root shape.table shape.scope (column "ordinal" (TyBuiltin TInt8) 8 Align8 ::: [column "updatedAt" (TyBuiltin TInt8) 8 Align8, column "identifier" (TyBuiltin TText) 404 Align4])
      tables = [shape.nodes, unscoped.nodes, other.nodes, reordered.nodes, (wideShape "order_column_a").nodes, (wideShape "order_column_b").nodes]
      selects = [rankFnName root shape (RankSelect SortAsc), rankFnName root shape (RankSelect SortDesc)]
  in (if length (nub (map printQual tables)) == length tables then [] else ["two ranks of another relation, scope or order share a node table"])
     ++ (if length (nub (map printQual selects)) == 2 then [] else ["a rank's two directions share a Select"])

covering
main : IO ()
main = do
  case nameFailures of
    [] => pure ()
    fs => do traverse_ putStrLn fs; exitFailure
  putStrLn ("-- caps: leaf " ++ show shape.caps.leaf ++ ", fan " ++ show shape.caps.fan ++ ", fillfactor " ++ show (nodeFillFactor shape))
  case rankTable shape of
    Done t => traverse_ putStrLn (statements (DbTable t))
    _ => do putStrLn "the node table refused"; exitFailure
  fs <- traverse fnOf [RankInsert, RankDelete, RankSelect SortAsc, RankSelect SortDesc, RankApply (rankFnName root shape RankInsert) (rankFnName root shape RankDelete)]
  traverse_ (\f => traverse_ putStrLn (statements (DbFunction f))) fs
