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
user : String -> UserName
user s = case userName s of
  IsUserName u => u
  NotUserName _ _ => user "Fallback"

covering
root : RootName
root = user "Qti"

covering
column : String -> SqlType -> Nat -> DatumAlign -> RankColumn
column n t b a = MkRankColumn (spell (UserColumn (user n))) t b a

covering
shape : RankShape
shape =
  rankShape root (spellIn (UserSchema root) (UserRelation (user "entry")))
    [column "kind" (TyBuiltin TText) 68 DatumAlign4]
    (column "updatedAt" (TyBuiltin TInt8) 8 DatumAlign8 ::: [column "ordinal" (TyBuiltin TInt8) 8 DatumAlign8, column "identifier" (TyBuiltin TText) 404 DatumAlign4])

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

covering
main : IO ()
main = do
  putStrLn ("-- caps: leaf " ++ show shape.caps.leaf ++ ", fan " ++ show shape.caps.fan ++ ", fillfactor " ++ show (nodeFillFactor shape))
  case rankTable shape of
    Done t => traverse_ putStrLn (statements (DbTable t))
    _ => do putStrLn "the node table refused"; exitFailure
  fs <- traverse fnOf [RankInsert, RankDelete, RankSelect SortAsc, RankSelect SortDesc, RankApply (rankFnName root shape RankInsert) (rankFnName root shape RankDelete)]
  traverse_ (\f => traverse_ putStrLn (statements (DbFunction f))) fs
